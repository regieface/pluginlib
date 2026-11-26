/**
 * PATCH-03 : ajouter / retirer une destination de sortie materielle, sans
 * recreer l'arbre LiveProfessor ni toucher aux donnees opaques.
 * PATCH-08: accepte aussi un groupe audio existant mais encore vide,
 * en clonant un point audio verifie depuis le meme fichier LP 2026.1.0.
 */
import { readRack2Project } from './lprep-rack2-reader.mjs';
import { rewriteRack2Metadata } from './lprep-rack2-native.mjs';

const INPUT = '0100000000000000';
const OUTPUT = '0200000000000000';
const ID = /^[a-f0-9]{16}$/;
const fail = message => { throw new Error(`Modification du Patch .rack2 refusee : ${message}`); };
const hex = data => [...data].map(n => n.toString(16).padStart(2, '0')).join('');
const join = (...blocks) => {
  const out = new Uint8Array(blocks.reduce((sum, block) => sum + block.length, 0));
  let at = 0;
  for (const block of blocks) { out.set(block, at); at += block.length; }
  return out;
};
const compact = n => {
  if (!Number.isSafeInteger(n) || n < 0 || n > 100000) fail('nombre de points invalide');
  if (!n) return Uint8Array.of(0);
  const parts = [];
  for (; n; n = Math.floor(n / 256)) parts.push(n & 255);
  return Uint8Array.of(parts.length, ...parts);
};
const edgeKey = e => `${e.fromId}/${e.fromChannel}:${e.toId}/${e.toChannel}`;
const eqLinks = (a, b) => {
  if (a.length !== b.length) return false;
  const sortedB = b.map(edgeKey).sort();
  return a.map(edgeKey).sort().every((key, i) => key === sortedB[i]);
};
const stripPatch = ({ inputs: _inputs, outputs: _outputs, ...rest }) => rest;
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

class Scanner {
  constructor(bytes) {
    this.bytes = bytes instanceof Uint8Array ? bytes : bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : null;
    if (!this.bytes || !this.bytes.length || this.bytes.length > 32 * 1024 * 1024) fail('fichier binaire invalide');
    this.view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
    this.i = 0;
    this.count = 0;
  }
  need(n) { if (!Number.isSafeInteger(n) || n < 0 || n > this.bytes.length - this.i) fail('fichier tronque'); }
  string() {
    const end = this.bytes.indexOf(0, this.i);
    if (end < 0 || end - this.i > 1000000) fail('texte binaire non termine');
    const value = new TextDecoder('utf-8', { fatal: true }).decode(this.bytes.subarray(this.i, end));
    this.i = end + 1;
    return value;
  }
  cint() {
    this.need(1);
    const tag = this.bytes[this.i++], n = tag & 127;
    if (n > 4) fail('entier compresse inconnu');
    this.need(n);
    let value = 0;
    for (let i = 0; i < n; i++) value += this.bytes[this.i++] * (2 ** (8 * i));
    return tag & 128 ? -value : value;
  }
  node(depth = 0) {
    if (depth > 96 || ++this.count > 100000) fail('arbre invalide');
    const start = this.i, name = this.string();
    const n = this.cint();
    if (n < 0 || n > 20000) fail('nombre de proprietes invalide');
    const props = new Map();
    for (let i = 0; i < n; i++) {
      const key = this.string(), size = this.cint();
      if (size < 1 || props.has(key)) fail('propriete inconnue');
      this.need(size);
      const payload = this.i;
      props.set(key, { payload, size, kind: this.bytes[payload] });
      this.i += size;
    }
    const childCountStart = this.i;
    const childCount = this.cint();
    const childCountEnd = this.i;
    if (childCount < 0 || childCount > 100000 - this.count) fail('nombre de sous-noeuds invalide');
    const children = Array.from({ length: childCount }, () => this.node(depth + 1));
    return { start, end: this.i, name, props, children, childCountStart, childCountEnd };
  }
  scan() {
    const root = this.node();
    if (this.i !== this.bytes.length || root.name !== 'LiveProfessorProjectFile') fail('fichier non reconnu');
    if (this.integer(root, 'ProjectFileVersion') !== 1 || this.text(root, 'appVersion') !== '2026.1.0')
      fail('version de LiveProfessor non prise en charge');
    return root;
  }
  field(node, key, kind, size) {
    const p = node?.props.get(key);
    if (!p || p.kind !== kind || p.size !== size) fail(`propriete ${key} non reconnue`);
    return p;
  }
  integer(node, key) { return this.view.getInt32(this.field(node, key, 1, 5).payload + 1, true); }
  id(node, key) {
    const p = this.field(node, key, 6, 9);
    return hex(this.bytes.subarray(p.payload + 1, p.payload + 9));
  }
  text(node, key) {
    const p = node?.props.get(key);
    if (!p || p.kind !== 5 || p.size < 2 || this.bytes[p.payload + p.size - 1] !== 0) fail(`texte ${key} non reconnu`);
    return new TextDecoder('utf-8', { fatal: true }).decode(this.bytes.subarray(p.payload + 1, p.payload + p.size - 1));
  }
}
const child = (node, name) => node?.children.find(c => c.name === name);

function scanOutputGroups(scanner, root, targets) {
  const patch = child(child(root, 'GlobalSnapshot'), 'AudioPatch');
  if (!patch) fail('AudioPatch manquant');
  const result = new Map();
  for (const group of patch.children.filter(c => c.name === 'outputs')) {
    if (!group.props.has('nodeId') || !group.props.has('channelId')) continue;
    const id = scanner.id(group, 'nodeId');
    const channel = scanner.integer(group, 'channelId') + 1;
    const source = `${id}/${channel}`;
    if (!targets.has(source)) continue;
    // Ne valider strictement que les groupes que nous allons modifier.
    if (group.children.some(n => n.name !== 'point')) fail('groupe complexe non pris en charge');
    if (result.has(source)) fail('groupe de source duplique');
    for (const point of group.children) {
      if (scanner.id(point, 'outputNodeId') !== id || scanner.integer(point, 'outputChannelId') + 1 !== channel)
        fail('groupe de source incoherent');
    }
    result.set(source, group);
  }
  return result;
}
function checkedPoint(scanner, point, source, outputCount, chains) {
  if (point.name !== 'point' || point.children.length !== 0 || point.props.size !== 5 ||
      [...point.props.keys()].sort().join('|') !== 'inputChannelId|inputNodeId|isMidi|outputChannelId|outputNodeId')
    fail('schema de connexion non documente');
  scanner.field(point, 'isMidi', 3, 1);
  if (scanner.id(point, 'outputNodeId') !== source.fromId ||
      scanner.integer(point, 'outputChannelId') + 1 !== source.fromChannel)
    fail('connexion hors du groupe attendu');
  const toId = scanner.id(point, 'inputNodeId');
  const out = scanner.integer(point, 'inputChannelId') + 1;
  const maximum = toId === OUTPUT ? outputCount : chains.get(toId)?.inputCount;
  if (!maximum || out < 1 || out > maximum || toId === source.fromId)
    fail('groupe a destination non documentee');
  return { fromId: source.fromId, fromChannel: source.fromChannel, toId, toChannel: out };
}
// A documented audio point is a 5-field leaf, with isMidi=false and fixed
// channel/id representations. Reject exotic points rather than guessing.
function isAudioTemplate(scanner, point) {
  if (point.name!=='point' || point.children.length || point.props.size!==5 ||
      [...point.props.keys()].sort().join('|')!==
      'inputChannelId|inputNodeId|isMidi|outputChannelId|outputNodeId') return false;
  try {
    scanner.field(point,'isMidi',3,1);
    scanner.field(point,'outputNodeId',6,9);scanner.field(point,'inputNodeId',6,9);
    scanner.field(point,'outputChannelId',1,5);scanner.field(point,'inputChannelId',1,5);
    return true;
  } catch { return false; }
}
function clonePoint(scanner, point, outputChannel, fromId, fromChannel) {
  if (!isAudioTemplate(scanner,point)) fail('modele de connexion audio inconnu');
  const data = Uint8Array.from(scanner.bytes.subarray(point.start, point.end));
  const view = new DataView(data.buffer,data.byteOffset,data.byteLength);
  const patchInt = (key,value) => {
    const field=scanner.field(point,key,1,5);
    view.setInt32(field.payload+1-point.start,value-1,true);
  };
  const patchId = (key,value) => {
    const field=scanner.field(point,key,6,9);
    data.set(Uint8Array.from(value.match(/../g).map(h=>Number.parseInt(h,16))),field.payload+1-point.start);
  };
  patchInt('outputChannelId',fromChannel);
  patchInt('inputChannelId',outputChannel);
  patchId('outputNodeId',fromId);
  patchId('inputNodeId',OUTPUT);
  return data;
}
/**
 * @param {Uint8Array|ArrayBuffer} source original ou copie de travail
 * @param {Array<{kind:'add'|'remove',fromId:string,fromChannel:number,toId:string,toChannel:number}>} operations
 */
export function rewriteRack2OutputLinks(source, operations = []) {
  const scanner = new Scanner(source), root = scanner.scan();
  rewriteRack2Metadata(scanner.bytes); // Valide aussi les representions de chaines et snapshots.
  const before = readRack2Project(scanner.bytes);
  if (!Array.isArray(operations) || operations.length > 128) fail('trop de modifications');
  if (!operations.length) return scanner.bytes.slice();
  const chains = new Map(before.chains.map(c => [c.id, c]));
  const groups = scanOutputGroups(scanner, root, new Set(operations.map(op => `${op?.fromId}/${op?.fromChannel}`)));
  const audioPatch = child(child(root,'GlobalSnapshot'),'AudioPatch');
  const fallbackTemplate = audioPatch?.children.filter(group=>group.name==='outputs')
    .flatMap(group=>group.children).find(point=>isAudioTemplate(scanner,point));
  const changes = new Map(), known = new Set(before.connections.map(edgeKey));
  if (known.size !== before.connections.length) fail('connexions dupliquees dans le fichier');
  const expected = new Set(known);
  for (const op of operations) {
    if (!op || typeof op !== 'object' || Array.isArray(op) ||
        Object.keys(op).sort().join('|') !== 'fromChannel|fromId|kind|toChannel|toId' ||
        !['add','remove'].includes(op.kind) || !ID.test(op.fromId || '') ||
        op.toId !== OUTPUT || !Number.isSafeInteger(op.fromChannel) ||
        !Number.isSafeInteger(op.toChannel) || op.fromChannel < 1 || op.toChannel < 1 ||
        !chains.has(op.fromId) || op.fromChannel > chains.get(op.fromId).outputCount ||
        op.toChannel > before.outputCount)
      fail('operation de sortie invalide');
    if (op.kind === 'add' && before.outputCount >= 32 && [31, 32].includes(op.toChannel))
      fail('OUT31-32 reservees a la musique');
    const group = groups.get(`${op.fromId}/${op.fromChannel}`);
    if (!group) fail('groupe de sortie absent ou non documente');
    const key = edgeKey(op);
    if (op.kind === 'add') {
      if (expected.has(key)) fail('connexion deja existante');
      expected.add(key);
    } else {
      if (!expected.has(key)) fail('connexion a retirer introuvable');
      expected.delete(key);
    }
    if (!changes.has(group)) changes.set(group, []);
    changes.get(group).push(op);
  }
  const patches = [];
  for (const [group, ops] of changes) {
    const fromId = ops[0].fromId, fromChannel = ops[0].fromChannel;
    const points = group.children;
    const originals = points.map(point => checkedPoint(scanner, point, { fromId, fromChannel }, before.outputCount, chains));
    // Conserver le groupe existant vide : zero point, aucun noeud supprime.
    const remove = new Set(ops.filter(op => op.kind === 'remove').map(edgeKey));
    const surviving = points.filter((p, i) => !remove.has(edgeKey(originals[i])));
    // For a new empty chain (or last OUT removed), the group exists but has no
    // point to clone. A verified audio point elsewhere in the file is the model.
    const template = points[0] || fallbackTemplate;
    if (ops.some(op=>op.kind==='add') && !template) fail('aucun modele audio verifie dans le fichier');
    const added = ops.filter(op => op.kind === 'add').map(op =>
      clonePoint(scanner, template, op.toChannel,fromId,fromChannel));
    const count = surviving.length + added.length;
    const output = join(compact(count), ...added, ...surviving.map(p => scanner.bytes.subarray(p.start,p.end)));
    patches.push({ start: group.childCountStart, end: group.end, bytes: output });
  }
  patches.sort((a,b)=>a.start-b.start);
  const parts = [];
  let at = 0;
  for (const p of patches) {
    if (p.start < at) fail('editions binaires chevauchantes');
    parts.push(scanner.bytes.subarray(at,p.start),p.bytes);
    at = p.end;
  }
  parts.push(scanner.bytes.subarray(at));
  const result = join(...parts);
  if (result.length > 32 * 1024 * 1024) fail('taille fichier excessive');
  const after = readRack2Project(result);
  if (after.totalConnections !== expected.size ||
      !eqLinks(after.connections, [...expected].map(k => {
        const [source, dest] = k.split(':');
        const [fromId, fromChannel] = source.split('/');
        const [toId, toChannel] = dest.split('/');
        return { fromId, fromChannel: +fromChannel, toId, toChannel: +toChannel };
      })) ||
      after.pluginCount !== before.pluginCount || after.inputCount !== before.inputCount ||
      after.outputCount !== before.outputCount || after.otherConnections !== before.otherConnections ||
      !sameJson(after.chains.map(stripPatch), before.chains.map(stripPatch)))
    fail('le projet genere ne respecte pas les invariants');
  rewriteRack2Metadata(result);
  return result;
}
