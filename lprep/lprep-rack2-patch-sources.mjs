/** RACK2-PATCH-02a : remplacement sûr du numéro d'entrée matérielle.
 * Préserve longueur et octets opaques ; refuse tout groupe ambigu.
 * L'écriture ne concerne que LP 2026.1.0 et une connexion existante.
 */
import { readRack2Project } from './lprep-rack2-reader.mjs';

const INPUT_ID = '0100000000000000';
const VERSION = '2026.1.0';
const decoder = new TextDecoder('utf-8', { fatal: true });
const fail = message => { throw new Error(`Écriture .rack2 refusée : ${message}`); };
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

class Scanner {
  constructor(source) {
    this.bytes = source instanceof Uint8Array ? source : source instanceof ArrayBuffer ? new Uint8Array(source) : null;
    if (!this.bytes || !this.bytes.length || this.bytes.length > 32 * 1024 * 1024) fail('source invalide.');
    this.at = 0;
    this.nodes = 0;
    this.view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
  }
  need(n) {
    if (!Number.isSafeInteger(n) || n < 0 || n > this.bytes.length - this.at) fail('fichier tronqué.');
  }
  string() {
    const end = this.bytes.indexOf(0, this.at);
    if (end < this.at) fail('chaîne binaire non terminée.');
    const result = decoder.decode(this.bytes.subarray(this.at, end));
    this.at = end + 1;
    return result;
  }
  cint() {
    this.need(1);
    const h = this.bytes[this.at++], n = h & 127;
    if (n > 4) fail('entier compressé inconnu.');
    this.need(n);
    let value = 0;
    for (let i = 0; i < n; i++) value += this.bytes[this.at++] * (2 ** (8 * i));
    return h & 128 ? -value : value;
  }
  node(depth = 0) {
    if (depth > 96 || ++this.nodes > 100000) fail('arbre binaire trop profond.');
    const name = this.string();
    const count = this.cint();
    if (count < 0 || count > 20000) fail('nombre de propriétés invalide.');
    const props = new Map();
    for (let i = 0; i < count; i++) {
      const key = this.string();
      if (props.has(key)) fail('propriété répétée.');
      const size = this.cint();
      if (size < 1) fail('variant invalide.');
      this.need(size);
      const payload = this.at;
      props.set(key, { payload, size, kind: this.bytes[payload] });
      this.at += size;
    }
    const childrenCount = this.cint();
    if (childrenCount < 0 || childrenCount > 100000 - this.nodes) fail('trop de sous-nœuds.');
    const children = [];
    for (let i = 0; i < childrenCount; i++) children.push(this.node(depth + 1));
    return { name, props, children };
  }
  read() {
    const root = this.node();
    if (this.at !== this.bytes.length || root.name !== 'LiveProfessorProjectFile') fail('structure invalide.');
    if (this.integer(root, 'ProjectFileVersion') !== 1 || this.text(root, 'appVersion') !== VERSION)
      fail('version LiveProfessor non testée.');
    return root;
  }
  prop(node, key, kind, size) {
    const prop = node?.props.get(key);
    if (!prop || prop.kind !== kind || prop.size !== size) fail(`propriété « ${key} » inconnue.`);
    return prop;
  }
  integer(node, key) { return this.view.getInt32(this.prop(node, key, 1, 5).payload + 1, true); }
  id(node, key) {
    const p = this.prop(node, key, 6, 9);
    return hex(this.bytes.subarray(p.payload + 1, p.payload + 9));
  }
  text(node, key) {
    const p = node?.props.get(key);
    if (!p || p.kind !== 5 || p.size < 2 || this.bytes[p.payload + p.size - 1] !== 0)
      fail(`propriété texte « ${key} » invalide.`);
    return decoder.decode(this.bytes.subarray(p.payload + 1, p.payload + p.size - 1));
  }
}
const child = (node, name) => node?.children.find(node => node.name === name);
const key = edge => `${edge.fromId}:${edge.fromChannel}>${edge.toId}:${edge.toChannel}`;
const partsEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Ignorer l'ordre des propriétés : le lecteur officiel place `toId` avant `fromChannel`.
const connectionsEqual = (a, b) => a.length === b.length && a.every((edge, i) =>
  edge.fromId === b[i].fromId && edge.fromChannel === b[i].fromChannel &&
  edge.toId === b[i].toId && edge.toChannel === b[i].toChannel);
const chainWithoutRouting = ({ inputs: _i, outputs: _o, ...rest }) => rest;

/** @param {Array<{fromId:string,fromChannel:number,toId:string,toChannel:number,nextFromChannel:number}>} updates */
export function rewriteRack2InputSources(source, updates = []) {
  const scanner = new Scanner(source);
  const root = scanner.read();
  const before = readRack2Project(scanner.bytes);
  if (!Array.isArray(updates)) fail('modifications IN invalides.');
  if (!updates.length) return scanner.bytes.slice();
  if (updates.length > before.totalConnections) fail('nombre de modifications excessif.');
  const audio = child(child(root, 'GlobalSnapshot'), 'AudioPatch');
  if (!audio) fail('AudioPatch absent.');
  const edges = [];
  for (const group of audio.children.filter(n => n.name === 'outputs')) {
    for (const point of group.children.filter(n => n.name === 'point')) {
      const midi = point.props.get('isMidi');
      if (!midi || midi.size !== 1 || ![2, 3].includes(midi.kind)) fail('point audio/MIDI ambigu.');
      if (midi.kind === 2) continue;
      const edge = {
        fromId: scanner.id(point, 'outputNodeId'),
        fromChannel: scanner.integer(point, 'outputChannelId') + 1,
        toId: scanner.id(point, 'inputNodeId'),
        toChannel: scanner.integer(point, 'inputChannelId') + 1,
        group, point
      };
      const parentId = group.props.get('nodeId'), parentChannel = group.props.get('channelId');
      if (Boolean(parentId) !== Boolean(parentChannel)) fail('groupe source incomplet.');
      if (parentId && (scanner.id(group, 'nodeId') !== edge.fromId ||
         scanner.integer(group, 'channelId') + 1 !== edge.fromChannel))
        fail('groupe source incohérent.');
      edges.push(edge);
    }
  }
  if (edges.length !== before.totalConnections || new Set(edges.map(key)).size !== edges.length)
    fail('connexions natives ambiguës.');
  if (!connectionsEqual(edges, before.connections))
    fail('désaccord entre lecteurs natifs.');
  const wanted = new Map();
  const keys = ['fromId', 'fromChannel', 'toId', 'toChannel', 'nextFromChannel'];
  for (const update of updates) {
    if (!update || typeof update !== 'object' || Array.isArray(update) ||
        Object.keys(update).some(k => !keys.includes(k)) ||
        update.fromId !== INPUT_ID || !/^[0-9a-f]{16}$/.test(update.toId || '') ||
        ![update.fromChannel, update.toChannel, update.nextFromChannel].every(n => Number.isSafeInteger(n) && n >= 1))
      fail('modification IN mal formée.');
    if (update.nextFromChannel > before.inputCount) fail('entrée matérielle hors limites.');
    if (!before.chains.some(chain => chain.id === update.toId && update.toChannel <= chain.inputCount))
      fail('destination de chaîne invalide.');
    const edge = edges.find(e => key(e) === key(update));
    if (!edge || wanted.has(edge)) fail('connexion IN absente ou modifiée plusieurs fois.');
    // Un groupe peut contenir plusieurs destinations. Déplacer une seule source y serait ambigu.
    if (edge.group.children.length !== 1 || edge.group.children[0] !== edge.point)
      fail('groupe de source partagé : édition IN interdite.');
    wanted.set(edge, update.nextFromChannel);
  }
  const expected = edges.map(e => ({
    fromId: e.fromId, fromChannel: wanted.get(e) ?? e.fromChannel, toId: e.toId, toChannel: e.toChannel
  }));
  if (new Set(expected.map(key)).size !== expected.length) fail('connexions dupliquées.');
  const result = scanner.bytes.slice();
  const view = new DataView(result.buffer, result.byteOffset, result.byteLength);
  for (const [edge, next] of wanted) {
    if (next === edge.fromChannel) continue;
    const p = scanner.prop(edge.point, 'outputChannelId', 1, 5);
    view.setInt32(p.payload + 1, next - 1, true);
    if (edge.group.props.has('channelId')) {
      const gp = scanner.prop(edge.group, 'channelId', 1, 5);
      view.setInt32(gp.payload + 1, next - 1, true);
    }
  }
  const after = readRack2Project(result);
  if (!connectionsEqual(after.connections, expected) ||
      !partsEqual(before.chains.map(chainWithoutRouting), after.chains.map(chainWithoutRouting)) ||
      after.totalConnections !== before.totalConnections ||
      after.pluginCount !== before.pluginCount ||
      after.inputCount !== before.inputCount || after.outputCount !== before.outputCount)
    fail('la copie native ne préserve pas les données protégées.');
  // Vérifier également que les en-têtes de groupe sont cohérents après modification.
  const verify = new Scanner(result);
  const verifyRoot = verify.read();
  const verifyAudio = child(child(verifyRoot, 'GlobalSnapshot'), 'AudioPatch');
  for (const group of verifyAudio.children.filter(n => n.name === 'outputs')) {
    if (!group.props.has('nodeId')) continue;
    for (const point of group.children.filter(n => n.name === 'point')) {
      if (point.props.get('isMidi')?.kind === 2) continue;
      if (verify.id(group, 'nodeId') !== verify.id(point, 'outputNodeId') ||
          verify.integer(group, 'channelId') !== verify.integer(point, 'outputChannelId'))
        fail('en-tête de groupe incohérent après édition IN.');
    }
  }
  return result;
}
