/** PATCH-06: add/remove documented chain-output -> chain-input points in LP .rack2.
 * Only rewrites a validated AudioPatch group. Never touches opaque plugin data.
 */
import { readRack2Project } from './lprep-rack2-reader.mjs';
import { rewriteRack2EmptyChain } from './lprep-rack2-patch-chains.mjs';
import { rewriteRack2Metadata } from './lprep-rack2-native.mjs';

const IN = '0100000000000000';
const OUT = '0200000000000000';
const ID = /^[0-9a-f]{16}$/;
const fail = reason => { throw new Error(`PATCH-06 refuse : ${reason}`); };
const link = e => `${e.fromId}/${e.fromChannel}->${e.toId}/${e.toChannel}`;
const encodeId = id => Uint8Array.from(id.match(/../g).map(v => Number.parseInt(v, 16)));
const hex = a => [...a].map(v => v.toString(16).padStart(2, '0')).join('');
const pack = (...parts) => { const b = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { b.set(p, i); i += p.length; } return b; };
function count(n) {
  if (!Number.isSafeInteger(n) || n < 0 || n > 127) fail('groupe trop grand');
  return n ? Uint8Array.of(1, n) : Uint8Array.of(0);
}
class Scanner {
  constructor(bytes) {
    this.bytes = bytes instanceof Uint8Array ? bytes : bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : null;
    if (!this.bytes || this.bytes.length < 32 || this.bytes.length > 32 * 1024 * 1024) fail('fichier invalide');
    this.dv = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
    this.at = 0; this.nodes = 0;
  }
  need(n) { if (!Number.isSafeInteger(n) || n < 0 || n > this.bytes.length - this.at) fail('fichier tronque'); }
  string() { const end = this.bytes.indexOf(0, this.at); if (end < 0 || end - this.at > 1000000) fail('texte corrompu');
    const str = new TextDecoder('utf-8', { fatal: true }).decode(this.bytes.subarray(this.at, end)); this.at = end + 1; return str; }
  integerVar() { this.need(1); const tag = this.bytes[this.at++], length = tag & 127;
    if (length > 4) fail('entier inconnu'); this.need(length); let n = 0; for (let i = 0; i < length; i++) n += this.bytes[this.at++] * 2 ** (8 * i); return tag & 128 ? -n : n; }
  tree(depth = 0) {
    if (depth > 96 || ++this.nodes > 100000) fail('arbre invalide');
    const start = this.at, name = this.string(), count = this.integerVar(); if (count < 0 || count > 20000) fail('proprietes');
    const props = new Map();
    for (let k = 0; k < count; k++) { const name = this.string(), n = this.integerVar(); this.need(n);
      if (n < 1 || props.has(name)) fail('propriete corrompue'); props.set(name, { at: this.at, n, type: this.bytes[this.at] }); this.at += n; }
    const head = this.at, childCount = this.integerVar(); if (childCount < 0 || childCount > 100000 - this.nodes) fail('enfants');
    const children = []; for (let k = 0; k < childCount; k++) children.push(this.tree(depth + 1));
    return { name, start, end: this.at, head, props, children };
  }
  read() {
    const root = this.tree(); if (this.at !== this.bytes.length || root.name !== 'LiveProfessorProjectFile') fail('racine');
    if (this.int(root, 'ProjectFileVersion') !== 1 || this.text(root, 'appVersion') !== '2026.1.0') fail('version LP non testee');
    return root;
  }
  prop(node, name, type, n) {
    const p = node?.props.get(name); if (!p || p.type !== type || p.n !== n) fail(`champ ${name} non reconnu`); return p;
  }
  int(node, name) { return this.dv.getInt32(this.prop(node, name, 1, 5).at + 1, true); }
  id(node, name) { const p = this.prop(node, name, 6, 9); return hex(this.bytes.subarray(p.at + 1, p.at + 9)); }
  text(node, name) { const p = node?.props.get(name); if (!p || p.type !== 5 || p.n < 2 || this.bytes[p.at + p.n - 1] !== 0) fail('champ texte');
    return new TextDecoder('utf-8', { fatal: true }).decode(this.bytes.subarray(p.at + 1, p.at + p.n - 1)); }
}
const child = (root, name) => root?.children.find(x => x.name === name);
function checkedPoint(s, p, fromId, fromChannel, chains, outputCount) {
  if (p.name !== 'point' || p.children.length !== 0 || p.props.size !== 5 ||
      [...p.props.keys()].sort().join('|') !== 'inputChannelId|inputNodeId|isMidi|outputChannelId|outputNodeId') fail('point non documente');
  s.prop(p, 'isMidi', 3, 1);
  if (s.id(p, 'outputNodeId') !== fromId || s.int(p, 'outputChannelId') + 1 !== fromChannel)
    fail('source du point incoherente');
  const toId = s.id(p, 'inputNodeId'), toChannel = s.int(p, 'inputChannelId') + 1;
  const max = toId === OUT ? outputCount : chains.get(toId)?.inputCount;
  if (!max || toChannel < 1 || toChannel > max || toId === fromId) fail('destination de point inconnue');
  return { fromId, fromChannel, toId, toChannel };
}
function clone(s, p, op, rewriteSource = false) {
  const b = Uint8Array.from(s.bytes.subarray(p.start, p.end)), view = new DataView(b.buffer);
  const targetId = s.prop(p, 'inputNodeId', 6, 9);
  const targetChannel = s.prop(p, 'inputChannelId', 1, 5);
  b.set(encodeId(op.toId), targetId.at + 1 - p.start);
  view.setInt32(targetChannel.at + 1 - p.start, op.toChannel - 1, true);
  if (rewriteSource) {
    const sourceId = s.prop(p, 'outputNodeId', 6, 9);
    b.set(encodeId(op.fromId), sourceId.at + 1 - p.start);
  }
  return b;
}
function cycles(edges, chains) {
  const graph = new Map([...chains.keys()].map(id => [id, new Set()]));
  for (const e of edges) if (chains.has(e.fromId) && chains.has(e.toId)) graph.get(e.fromId).add(e.toId);
  const visiting = new Set(), visited = new Set();
  const visit = id => { if (visiting.has(id)) return true; if (visited.has(id)) return false;
    visiting.add(id); for (const next of graph.get(id)) if (visit(next)) return true;
    visiting.delete(id); visited.add(id); return false; };
  return [...graph.keys()].some(visit);
}
// Audio point observed in MODELE-3-INSERTS-LIENS-APRES.rack2. Both channel
// fields are zero (lane 1); the two IDs are replaced with destination IDs.
const firstPoint = Uint8Array.from((
  '706f696e740001056f75747075744e6f64654964000109060336487900000000' +
  '6f75747075744368616e6e656c49640001050100000000696e7075744e6f6465496400010906442e13a900000000' +
  '696e7075744368616e6e656c4964000105010000000069734d6964690001010300'
).match(/../g).map(byte => Number.parseInt(byte, 16)));

export function rewriteRack2FirstInsertLink(source, fromId, toId) {
  const before = readRack2Project(source);
  const from = before.chains.find(chain => chain.id === fromId);
  const to = before.chains.find(chain => chain.id === toId);
  if (!from || !to || fromId === toId || from.inputCount !== 1 || from.outputCount !== 1 ||
      to.inputCount !== 2 || to.outputCount !== 2 ||
      before.connections.some(edge => [fromId, toId].some(id => edge.fromId === id || edge.toId === id)))
    fail('la première liaison exige un Insert mono et un Insert stéréo distincts et non raccordés');
  for (const id of [fromId, toId]) rewriteRack2EmptyChain(source, { kind: 'remove', id });
  const link = { kind: 'add', fromId, fromChannel: 1, toId, toChannel: 1 };
  const bytes = rewriteChainLinks(source, [link], true);
  const restored = rewriteRack2ChainLinks(bytes, [{ ...link, kind: 'remove' }]);
  const original = source instanceof Uint8Array ? source : new Uint8Array(source);
  if (restored.length !== original.length || restored.some((byte, i) => byte !== original[i]))
    fail('la première liaison ne restitue pas la copie après retrait');
  return bytes;
}

/** operations: {kind:'add'|'remove',fromId,fromChannel,toId,toChannel}. */
export function rewriteRack2ChainLinks(source, operations = []) {
  return rewriteChainLinks(source, operations);
}

function rewriteChainLinks(source, operations, firstInsertLink = false) {
  const s = new Scanner(source), root = s.read();
  rewriteRack2Metadata(s.bytes); // Validate opaque snapshots and chain representation.
  const before = readRack2Project(s.bytes);
  if (!Array.isArray(operations) || operations.length > 128) fail('operations invalides');
  if (!operations.length) return s.bytes.slice();
  const chains = new Map(before.chains.map(c => [c.id, c]));
  const expected = new Map(before.connections.map(e => [link(e), e]));
  if (expected.size !== before.connections.length) fail('doublons existants');
  const patch = child(child(root, 'GlobalSnapshot'), 'AudioPatch'); if (!patch) fail('AudioPatch absent');
  const groups = new Map();
  for (const group of patch.children) {
    if (group.name !== 'outputs' || !group.props.has('nodeId')) continue;
    const id = s.id(group, 'nodeId'); if (!chains.has(id)) continue;
    const lane = s.int(group, 'channelId') + 1, key = `${id}/${lane}`;
    if (groups.has(key)) fail('source de chaine dupliquee');
    groups.set(key, group);
  }
  const changes = new Map();
  for (const op of operations) {
    if (!op || Array.isArray(op) || typeof op !== 'object' ||
        Object.keys(op).sort().join('|') !== 'fromChannel|fromId|kind|toChannel|toId' ||
        !['add', 'remove'].includes(op.kind) || !ID.test(op.fromId || '') || !ID.test(op.toId || '') ||
        op.fromId === op.toId || !chains.has(op.fromId) || !chains.has(op.toId) ||
        !Number.isSafeInteger(op.fromChannel) || op.fromChannel < 1 ||
        op.fromChannel > chains.get(op.fromId).outputCount || !Number.isSafeInteger(op.toChannel) ||
        op.toChannel < 1 || op.toChannel > chains.get(op.toId).inputCount) fail('raccordement invalide');
    const group = groups.get(`${op.fromId}/${op.fromChannel}`); if (!group) fail('source de chaine non documentee');
    const k = link(op);
    if (op.kind === 'add') { if (expected.has(k)) fail('connexion existante'); expected.set(k, op); }
    else { if (!expected.delete(k)) fail('connexion absente'); }
    if (!changes.has(group)) changes.set(group, []); changes.get(group).push(op);
  }
  if (cycles([...expected.values()], chains)) fail('boucle entre chaines');
  const patches = [];
  for (const [group, ops] of changes) {
    if (group.props.size !== 2 || [...group.props.keys()].sort().join('|') !== 'channelId|nodeId') fail('groupe de chaine complexe');
    const fromId = s.id(group, 'nodeId'), fromChannel = s.int(group, 'channelId') + 1;
    const points = group.children, parsed = points.map(p => checkedPoint(s, p, fromId, fromChannel, chains, before.outputCount));
    const removed = new Set(ops.filter(op => op.kind === 'remove').map(link));
    const remain = points.filter((p, i) => !removed.has(link(parsed[i])));
    const add = ops.filter(op => op.kind === 'add');
    if (add.length && !points.length && !firstInsertLink) fail('groupe source vide : modele absent');
    if (firstInsertLink && points.length) fail('le groupe de sortie doit être vide');
    const chunks = add.map(op => {
      if (!firstInsertLink) return clone(s, points[0], op);
      const template = new Scanner(firstPoint);
      return clone(template, template.tree(), op, true);
    });
    const replacement = pack(count(remain.length + chunks.length), ...chunks,
      ...remain.map(p => s.bytes.subarray(p.start, p.end)));
    patches.push({ start: group.head, end: group.end, replacement });
  }
  patches.sort((a, b) => a.start - b.start);
  const parts = []; let at = 0;
  for (const p of patches) { if (p.start < at) fail('zones chevauchantes');
    parts.push(s.bytes.subarray(at, p.start), p.replacement); at = p.end; }
  parts.push(s.bytes.subarray(at));
  const result = pack(...parts); if (result.length > 32 * 1024 * 1024) fail('taille excessive');
  const after = readRack2Project(result);
  const wanted = [...expected.keys()].sort(), actual = after.connections.map(link).sort();
  const strip = ({ inputs: _i, outputs: _o, ...other }) => other;
  if (actual.length !== wanted.length || !actual.every((k, i) => k === wanted[i]) ||
      after.pluginCount !== before.pluginCount || after.inputCount !== before.inputCount ||
      after.outputCount !== before.outputCount ||
      JSON.stringify(after.chains.map(strip)) !== JSON.stringify(before.chains.map(strip))) fail('invariants non respectes');
  rewriteRack2Metadata(result);
  return result;
}
