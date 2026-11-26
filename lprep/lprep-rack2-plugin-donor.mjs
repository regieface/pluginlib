/**
 * PATCH-10J — Experimental, conservative donor-based native AU insertion and append.
 *
 * This is intentionally NOT a general plugin factory. It accepts a before/after
 * pair from the SAME LiveProfessor 2026.1.0 session, where the only functional
 * difference is a documented AU F6 or RCompressor instance inserted into a
 * strictly supported chain and plugin layout.
 * Incidental LP window/Workspace metadata changes are checked but NOT copied.
 *
 * No filesystem access: returns a fresh byte array; caller MUST export as a
 * distinct new .rack2 file. Existing files and opaque AU states are untouched.
 */
import { readRack2Project } from './lprep-rack2-reader.mjs';
import { rewriteRack2Metadata } from './lprep-rack2-native.mjs';
import { rewriteRack2EmptyChain } from './lprep-rack2-patch-chains.mjs';

const VERSION = '2026.1.0';
// Each LP donor fixture documents exactly one native plugin variant and chain.
// Do not extrapolate to other F6 editions, VST3, other chains, or other projects.
const TESTED_VARIANTS = new Map([
  ['AudioUnit-F6-RTA (m)-f8604374-5b426b63', Object.freeze({ name: 'KICK', format: 'mono' })],
  ['AudioUnit-F6-RTA (s)-29d572e-5b426b7d', Object.freeze({ name: 'OH', format: 'stereo' })]
]);
const decoder = new TextDecoder('utf-8', { fatal: true });
const fail = reason => { throw new Error(`PATCH-10B refuse : ${reason}`); };
const hex = bytes => Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('');
const equal = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const bytesOf = input => input instanceof Uint8Array ? input :
  input instanceof ArrayBuffer ? new Uint8Array(input) : fail('données binaires attendues');
const combine = parts => {
  const n = parts.reduce((sum, p) => sum + p.length, 0);
  if (n > 32 * 1024 * 1024) fail('fichier produit trop volumineux');
  const out = new Uint8Array(n); let i = 0;
  for (const part of parts) { out.set(part, i); i += part.length; }
  return out;
};
const compact = n => {
  if (!Number.isSafeInteger(n) || n < 0 || n > 100000) fail('nombre d’enfants invalide');
  if (!n) return Uint8Array.of(0);
  const bytes = []; for (; n; n = Math.floor(n / 256)) bytes.push(n % 256);
  return Uint8Array.of(bytes.length, ...bytes);
};

class Scan {
  constructor(source) {
    this.bytes = bytesOf(source);
    if (this.bytes.length < 32 || this.bytes.length > 32 * 1024 * 1024) fail('taille invalide');
    this.at = 0; this.count = 0;
    this.view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
  }
  need(n) {
    if (!Number.isSafeInteger(n) || n < 0 || n > this.bytes.length - this.at) fail('fichier tronqué');
  }
  str() {
    const end = this.bytes.indexOf(0, this.at);
    if (end < this.at || end - this.at > 1_000_000) fail('texte natif invalide');
    const s = decoder.decode(this.bytes.subarray(this.at, end)); this.at = end + 1; return s;
  }
  int() {
    this.need(1); const tag = this.bytes[this.at++], n = tag & 127;
    if (n > 4) fail('entier compressé non reconnu');
    this.need(n); let value = 0;
    for (let i = 0; i < n; i++) value += this.bytes[this.at++] * 2 ** (8 * i);
    return tag & 128 ? -value : value;
  }
  tree(depth = 0) {
    if (depth > 96 || ++this.count > 100000) fail('structure trop profonde');
    const start = this.at, name = this.str(), np = this.int(), props = new Map();
    if (np < 0 || np > 20000) fail('trop de propriétés');
    for (let i = 0; i < np; i++) {
      const key = this.str(), begin = this.at, size = this.int();
      if (size < 1 || props.has(key)) fail('propriété invalide');
      this.need(size); const kind = this.bytes[this.at]; this.at += size;
      props.set(key, { begin, end: this.at, kind, size, at: this.at - size });
    }
    const head = this.at, nk = this.int(), content = this.at;
    if (nk < 0 || nk > 100000 - this.count) fail('trop d’enfants');
    const children = Array.from({ length: nk }, () => this.tree(depth + 1));
    return { start, end: this.at, name, props, children, head, content };
  }
  value(node, name, kind, size) {
    const p = node?.props.get(name);
    if (!p || p.kind !== kind || (size !== undefined && p.size !== size)) fail(`champ non documenté : ${name}`);
    return p;
  }
  id(node, name) { const p = this.value(node, name, 6, 9);
    return hex(this.bytes.subarray(p.at + 1, p.end)); }
  text(node, name) { const p = this.value(node, name, 5);
    if (p.size < 2 || this.bytes[p.end - 1] !== 0) fail('texte non terminé');
    return decoder.decode(this.bytes.subarray(p.at + 1, p.end - 1)); }
  number(node, name) { const p = this.value(node, name, 1, 5);
    return this.view.getInt32(p.at + 1, true); }
  parse() {
    const root = this.tree();
    if (root.name !== 'LiveProfessorProjectFile' || this.at !== this.bytes.length) fail('racine inconnue');
    if (this.number(root, 'ProjectFileVersion') !== 1 || this.text(root, 'appVersion') !== VERSION)
      fail('version LiveProfessor non validée');
    return root;
  }
}

const one = (node, name) => {
  const matches = node?.children.filter(x => x.name === name) || [];
  if (matches.length !== 1) fail(`section absente ou dupliquée : ${name}`);
  return matches[0];
};
const all = (node, name) => node?.children.filter(x => x.name === name) || [];
function buildTargets(scan, root, targetId) {
  const chains = all(one(root, 'Chains'), 'Chain');
  const matches = chains.filter(c => scan.id(one(one(c, 'ChainSettings'), 'ProcessorSettingsContainer'), 'id') === targetId);
  if (matches.length !== 1) fail('chaîne cible manquante ou dupliquée');
  const main = matches[0];
  const snap = one(root, 'GlobalSnapshot');
  const snapshots = all(one(snap, 'Chains'), 'Chain').filter(c => scan.id(c, 'ChainId') === targetId);
  if (snapshots.length !== 1) fail('snapshot de chaîne cible manquant ou dupliqué');
  return {
    mainOrder: one(one(main, 'ChainSettings'), 'ProcessorOrder'),
    mainPlugins: one(main, 'ChainPlugins'),
    snapshotOrder: one(snapshots[0], 'ProcessorOrder'),
    snapshotPlugins: one(snap, 'Plugins'),
    global: snap,
    workspace: one(snap, 'Workspace'),
    window: one(root, 'WindowManager'),
    workspaceViewItems: one(one(one(snap, 'Workspace'), 'storedViewSet'), 'storedViewSetItems'),
    windowViewItems: one(one(one(root, 'WindowManager'), 'ViewSet'), 'storedViewSetItems')
  };
}
function pluginChunk(scan, plugin) {
  const internal = one(plugin, 'Plugin');
  const ss = one(internal, 'PluginSnapshot');
  const tag = scan.id(ss, 'SnapshotIdTag');
  const blob = scan.value(ss, 'chunkData', 8);
  if (blob.size < 2) fail('état AU opaque absent');
  return { tag, type: scan.text(ss, 'pluginTypeId'), data: scan.bytes.subarray(blob.begin, blob.end) };
}
function checkedInsertions(scan, nodes, targetId, expectedType) {
  const groups = [nodes.mainOrder, nodes.mainPlugins, nodes.snapshotOrder, nodes.snapshotPlugins];
  const kinds = ['plug', 'Plugin', 'plug', 'Plugin'];
  for (let i = 0; i < groups.length; i++) {
    if (groups[i].children.length !== 1 || groups[i].children[0].name !== kinds[i])
      fail('donneur : une seule instance native attendue dans chaque représentation');
  }
  const id = scan.id(groups[0].children[0], 'id');
  if (id === targetId || id === '0000000000000000' ||
      scan.id(groups[2].children[0], 'id') !== id ||
      scan.id(groups[1].children[0], 'pluginUid') !== id ||
      scan.id(groups[3].children[0], 'PluginId') !== id) fail('identifiants de plugin incohérents');
  if (scan.text(groups[1].children[0], 'pluginTypeId') !== expectedType)
    fail('identité Audio Unit du donneur différente de la variante documentée');
  const mainBlob = pluginChunk(scan, groups[1].children[0]);
  const snapBlob = pluginChunk(scan, groups[3].children[0]);
  if (mainBlob.tag !== id || snapBlob.tag !== id ||
      mainBlob.type !== expectedType || snapBlob.type !== expectedType ||
      !equal(mainBlob.data, snapBlob.data)) fail('états AU non concordants');
  return { id, groups, nodes: groups.map(n => n.children[0]) };
}

// LiveProfessor may reorder the *existing* WireViewNode array after AU insertion.
// Accept only a true permutation of the EXACT original binary nodes, keyed by
// their unique native NodeId. No position, ID, count or other property may change.
// This special case applies solely to WireView.Nodes chosen by the caller.
function sameWireViewNodes(aScan, a, bScan, b) {
  if (a.name !== 'Nodes' || b.name !== 'Nodes' ||
      a.children.length !== b.children.length || a.children.length > 4096 ||
      [...a.children, ...b.children].some(n => n.name !== 'WireViewNode'))
    fail('qualification générique : WireView modifié hors permutation exacte');
  const original = new Map();
  for (const n of a.children) {
    const uid = aScan.id(n, 'NodeId');
    if (original.has(uid)) fail('qualification générique : doublon WireView.NodeId');
    original.set(uid, aScan.bytes.subarray(n.start, n.end));
  }
  const seen = new Set();
  for (const n of b.children) {
    const uid = bScan.id(n, 'NodeId');
    if (seen.has(uid) || !original.has(uid) ||
        !equal(original.get(uid), bScan.bytes.subarray(n.start, n.end)))
      fail('qualification générique : WireView diffère au-delà de l’ordre');
    seen.add(uid);
  }
}
function sameTree(aScan, a, bScan, b, addMap, propExceptions = new Map(), wireNodes = null,
  observations = null, path = a.name) {
  if (a.name !== b.name || a.props.size !== b.props.size) fail(`nœud divergent : ${a.name}`);
  for (const [key, prop] of a.props) {
    const other = b.props.get(key);
    // JUCE stores the two boolean values as distinct type tags.
    if (key === 'storedViewSetItemWindowHidden' && propExceptions.get(a)?.has(key) &&
        prop.kind === 3 && other?.kind === 2 && prop.size === 1 && other.size === 1) {
      observations?.push({kind:'tolerated-property-change', path:`${path}.${key}`});
      continue;
    }
    if (!other || prop.kind !== other.kind) fail(`propriété divergente : ${a.name}.${key}`);
    if (equal(aScan.bytes.subarray(prop.begin, prop.end), bScan.bytes.subarray(other.begin, other.end)))
      continue;
    if (!propExceptions.get(a)?.has(key)) fail(`propriété divergente : ${a.name}.${key}`);
    observations?.push({kind:'tolerated-property-change', path:`${path}.${key}`});
  }
  if (wireNodes && a === wireNodes.before && b === wireNodes.after) {
    sameWireViewNodes(aScan, a, bScan, b);
    if (observations && a.children.some((node, i) =>
      aScan.id(node, 'NodeId') !== bScan.id(b.children[i], 'NodeId')))
      observations.push({kind:'wire-view-permutation', path});
    return;
  }
  const expected = addMap.get(a);
  if (b.children.length !== a.children.length + (expected ? 1 : 0))
    fail(`nombre d'enfants différent : ${a.name}`);
  for (let i = 0; i < a.children.length; i++)
    sameTree(aScan, a.children[i], bScan, b.children[i], addMap, propExceptions, wireNodes,
      observations, observations ? `${path}/${a.children[i].name}[${i}]` : undefined);
  if (expected && b.children.at(-1).name !== expected) fail(`type d'ajout inconnu : ${a.name}`);
  if (expected) observations?.push({kind:'added-node', path:`${path}/${expected}`});
}

/**
 * @returns {Uint8Array} Fresh output bytes; never modifies the two input buffers.
 * Current compatibility: F6-RTA (m) AU in KICK mono OR F6-RTA (s) AU in OH stereo,
 * SAME four-chain session, empty target chain and single global snapshot, with a
 * validated LP 2026.1.0 donor created from that SAME session. Refuses all other
 * plugin identities, channels, plugin stacks and foreign projects.
 */
export function rewriteRack2AddDonorF6(source, donor) {
  const base = new Scan(source), donorScan = new Scan(donor);
  const a = base.parse(), b = donorScan.parse();
  rewriteRack2Metadata(base.bytes); rewriteRack2Metadata(donorScan.bytes);
  const before = readRack2Project(base.bytes), afterDonor = readRack2Project(donorScan.bytes);
  if (before.pluginCount !== 0 || afterDonor.pluginCount !== 1 || before.chains.length !== 4 ||
      afterDonor.chains.length !== 4 || before.totalConnections !== afterDonor.totalConnections ||
      JSON.stringify(before.connections) !== JSON.stringify(afterDonor.connections) ||
      before.inputCount !== afterDonor.inputCount || before.outputCount !== afterDonor.outputCount)
    fail('sessions incompatibles ou présence de plugins préexistants');
  const sourceChains = before.chains.map(c => ({ ...c, plugins: [] }));
  const donorChains = afterDonor.chains.map(c => ({ ...c, plugins: [] }));
  if (JSON.stringify(sourceChains) !== JSON.stringify(donorChains))
    fail('structure des chaînes modifiée hors insertion');
  const filled = afterDonor.chains.filter(c => c.plugins.length);
  const variant = filled.length === 1 && filled[0].plugins.length === 1
    ? TESTED_VARIANTS.get(filled[0].plugins[0].typeId) : undefined;
  if (!variant || filled[0].name !== variant.name ||
      filled[0].inputFormat !== variant.format ||
      filled[0].outputFormat !== variant.format)
    fail('insertion F6 AU, édition, chaîne ou format non documentés');
  const targetId = filled[0].id, target = buildTargets(base, a, targetId), sample = buildTargets(donorScan, b, targetId);
  const insertion = checkedInsertions(donorScan, sample, targetId, filled[0].plugins[0].typeId);
  // Reject UID collision even in opaque/external sections, conservatively.
  const idBytes = Uint8Array.from(insertion.id.match(/../g).map(x => Number.parseInt(x, 16)));
  for (let i = 0; i <= base.bytes.length - idBytes.length; i++) {
    if (base.bytes[i] === idBytes[0] && equal(base.bytes.subarray(i, i + idBytes.length), idBytes))
      fail('identifiant de plugin déjà présent dans le fichier source');
  }
  const addNodes = new Map([
    [target.mainOrder, 'plug'], [target.mainPlugins, 'Plugin'],
    [target.snapshotOrder, 'plug'], [target.snapshotPlugins, 'Plugin'],
    [target.workspaceViewItems, 'storedViewSetItem'], [target.windowViewItems, 'storedViewSetItem']
  ]);
  const incidental = new Map([
    [target.global, new Set(['GSid', 'GSupdateTime'])],
    [target.workspace, new Set(['WorkspaceId'])],
    [target.window, new Set(['navigatorOpenness'])]
  ]);
  sameTree(base, a, donorScan, b, addNodes, incidental);
  for (const group of [target.mainOrder, target.mainPlugins, target.snapshotOrder, target.snapshotPlugins])
    if (group.children.length !== 0) fail('chaîne ou snapshot déjà occupé');
  const groups = [target.mainOrder, target.mainPlugins, target.snapshotOrder, target.snapshotPlugins];
  const changes = groups.flatMap((group, i) => [
    { from: group.head, to: group.content, add: compact(1) },
    { from: group.end, to: group.end,
      add: donorScan.bytes.subarray(insertion.nodes[i].start, insertion.nodes[i].end) }
  ]).sort((x, y) => x.from - y.from || x.to - y.to);
  const parts = []; let pos = 0;
  for (const c of changes) {
    if (c.from < pos || c.to < c.from) fail('modifications chevauchantes');
    parts.push(base.bytes.subarray(pos, c.from), c.add); pos = c.to;
  }
  parts.push(base.bytes.subarray(pos));
  const output = combine(parts);
  rewriteRack2Metadata(output);
  const verify = readRack2Project(output);
  if (verify.pluginCount !== 1 || verify.chains.length !== before.chains.length ||
      verify.chains.find(c => c.id === targetId)?.plugins[0]?.id !== insertion.id ||
      JSON.stringify(verify.connections) !== JSON.stringify(before.connections) ||
      verify.totalConnections !== before.totalConnections)
    fail('invariants du fichier généré non satisfaits');
  // Stronger than high-level invariants: EVERY preexisting node/property byte
  // preserved; only the four validated insertions differ.
  const rescan = new Scan(output), updated = rescan.parse(), newTarget = buildTargets(rescan, updated, targetId);
  const outputAddMap = new Map([
    [target.mainOrder, 'plug'], [target.mainPlugins, 'Plugin'],
    [target.snapshotOrder, 'plug'], [target.snapshotPlugins, 'Plugin']
  ]);
  sameTree(base, a, rescan, updated, outputAddMap);
  for (const [oldNode, newNode] of [
    [target.mainOrder, newTarget.mainOrder], [target.mainPlugins, newTarget.mainPlugins],
    [target.snapshotOrder, newTarget.snapshotOrder], [target.snapshotPlugins, newTarget.snapshotPlugins]
  ]) {
    const src = groups.indexOf(oldNode);
    if (src < 0 || !equal(output.subarray(newNode.children[0].start, newNode.children[0].end),
                            donorScan.bytes.subarray(insertion.nodes[src].start, insertion.nodes[src].end)))
      fail('état du plugin non copié intégralement');
  }
  return output;
}


/**
 * PATCH-10J — Same binary append implementation for the TWO LP-validated
 * recipes below. The recipe controls only a documented target type, never a
 * general plugin factory. The source and donor must still pass all opaque
 * tree, snapshot, version, UID and session invariants before a new copy exists.
 *
 * This centralizes a formerly duplicated implementation without broadening
 * support beyond (F6 -> F6) and (F6 -> RCompressor) on KICK in the four-chain
 * LP 2026.1.0 fixture. No UI activation or original file modification.
 */
const F6_MONO = 'AudioUnit-F6-RTA (m)-f8604374-5b426b63';
const APPEND_RECIPES = Object.freeze({
  f6: Object.freeze({ id: 'f6', typeId: F6_MONO, name: 'F6-RTA (m)' }),
  rcomp: Object.freeze({ id: 'rcomp', typeId: 'AudioUnit-RCompressor (m)-371320d3-5f547263', name: 'RCompressor (m)' })
});
function appendDocumentedDonor(source, donor, recipe) {
  if (recipe !== APPEND_RECIPES.f6 && recipe !== APPEND_RECIPES.rcomp)
    fail('empilement : recette non documentée');
  const base = new Scan(source), donorScan = new Scan(donor);
  const a = base.parse(), b = donorScan.parse();
  rewriteRack2Metadata(base.bytes); rewriteRack2Metadata(donorScan.bytes);
  const before = readRack2Project(base.bytes), after = readRack2Project(donorScan.bytes);
  const type = recipe.typeId;
  if (before.pluginCount !== 1 || after.pluginCount !== 2 ||
      before.chains.length !== 4 || after.chains.length !== 4 ||
      before.totalConnections !== 12 || after.totalConnections !== before.totalConnections ||
      JSON.stringify(before.connections) !== JSON.stringify(after.connections) ||
      before.inputCount !== after.inputCount || before.outputCount !== after.outputCount)
    fail('empilement : sessions/routages non documentés ou plugins additionnels');
  const withoutPlugins = chains => chains.map(c => ({ ...c, plugins: [] }));
  if (JSON.stringify(withoutPlugins(before.chains)) !== JSON.stringify(withoutPlugins(after.chains)) ||
      JSON.stringify(before.chains.map(c => c.name)) !== JSON.stringify(['KICK', 'OH', 'BASS', 'FX REV']))
    fail('empilement : autres chaînes ou propriétés modifiées');
  const kick = before.chains[0], kickAfter = after.chains[0];
  if (kick.name !== 'KICK' || kickAfter.id !== kick.id ||
      kick.inputFormat !== 'mono' || kick.outputFormat !== 'mono' ||
      kick.plugins.length !== 1 || kickAfter.plugins.length !== 2 ||
      before.chains.slice(1).some(c => c.plugins.length) ||
      after.chains.slice(1).some(c => c.plugins.length) ||
      kick.plugins[0].typeId !== F6_MONO ||
      kickAfter.plugins[0].typeId !== F6_MONO ||
      kickAfter.plugins[1].typeId !== type ||
      kickAfter.plugins[1].name !== recipe.name ||
      kick.plugins[0].id !== kickAfter.plugins[0].id ||
      !kickAfter.plugins[1].id || kickAfter.plugins[1].id === kick.plugins[0].id)
    fail('empilement : chaîne KICK mono ou identité AU non documentée');
  const target = buildTargets(base, a, kick.id), sample = buildTargets(donorScan, b, kick.id);
  const groups = [target.mainOrder, target.mainPlugins, target.snapshotOrder, target.snapshotPlugins];
  const donorGroups = [sample.mainOrder, sample.mainPlugins, sample.snapshotOrder, sample.snapshotPlugins];
  const kinds = ['plug', 'Plugin', 'plug', 'Plugin'];
  const uidField = ['id', 'pluginUid', 'id', 'PluginId'];
  for (let slot = 0; slot < 4; slot++) {
    if (groups[slot].children.length !== 1 || donorGroups[slot].children.length !== 2 ||
        groups[slot].children[0].name !== kinds[slot] ||
        donorGroups[slot].children.some(n => n.name !== kinds[slot]) ||
        base.id(groups[slot].children[0], uidField[slot]) !== kick.plugins[0].id ||
        donorScan.id(donorGroups[slot].children[0], uidField[slot]) !== kick.plugins[0].id ||
        donorScan.id(donorGroups[slot].children[1], uidField[slot]) !== kickAfter.plugins[1].id)
      fail('empilement : ordre/UID des quatre représentations incohérents');
  }
  if (base.text(groups[1].children[0], 'pluginTypeId') !== F6_MONO ||
      donorScan.text(donorGroups[1].children[0], 'pluginTypeId') !== F6_MONO ||
      donorScan.text(donorGroups[1].children[1], 'pluginTypeId') !== type)
    fail('empilement : identité AU divergente');
  for (const [scan, gs, index, expectedId] of [
    [base, groups, 0, kick.plugins[0].id],
    [donorScan, donorGroups, 0, kick.plugins[0].id],
    [donorScan, donorGroups, 1, kickAfter.plugins[1].id]
  ]) {
    const main = pluginChunk(scan, gs[1].children[index]);
    const snap = pluginChunk(scan, gs[3].children[index]);
    const expectedType = index === 0 ? F6_MONO : type;
    if (main.tag !== expectedId || snap.tag !== expectedId ||
        main.type !== expectedType || snap.type !== expectedType)
      fail('empilement : snapshot/plugin interne incohérent');
    // The preexisting F6 can have independent opaque main/snapshot data.
    // The *new* plugin must match in both representations byte-for-byte.
    if (index === 1 && !equal(main.data, snap.data))
      fail('empilement : deux états AU du nouveau plugin divergents');
  }
  const newId = kickAfter.plugins[1].id;
  const uid = Uint8Array.from(newId.match(/../g).map(x => Number.parseInt(x, 16)));
  for (let i = 0; i <= base.bytes.length - uid.length; i++) {
    if (base.bytes[i] === uid[0] && equal(base.bytes.subarray(i, i + uid.length), uid))
      fail('empilement : collision UID');
  }
  const added = new Map([
    [target.mainOrder, 'plug'], [target.mainPlugins, 'Plugin'],
    [target.snapshotOrder, 'plug'], [target.snapshotPlugins, 'Plugin'],
    [target.workspaceViewItems, 'storedViewSetItem'],
    [target.windowViewItems, 'storedViewSetItem']
  ]);
  const allowOldState = new Set(['uId', 'updateTime', 'loadedPreset', 'chunkData']);
  const priorMain = one(one(groups[1].children[0], 'Plugin'), 'PluginSnapshot');
  const priorSnap = one(one(groups[3].children[0], 'Plugin'), 'PluginSnapshot');
  const incidental = new Map([
    [target.global, new Set(['GSid', 'GSupdateTime'])],
    [target.workspace, new Set(['WorkspaceId'])],
    [target.window, new Set(['navigatorOpenness'])],
    [priorMain, allowOldState], [priorSnap, allowOldState]
  ]);
  // This allows only the known old F6 state and incidental LP UI metadata
  // differences in the donor. The generated file preserves them from source.
  sameTree(base, a, donorScan, b, added, incidental);
  const changes = groups.flatMap((group, index) => [
    { from: group.head, to: group.content, add: compact(2) },
    { from: group.end, to: group.end,
      add: donorScan.bytes.subarray(donorGroups[index].children[1].start, donorGroups[index].children[1].end) }
  ]).sort((x, y) => x.from - y.from || x.to - y.to);
  const parts = []; let pos = 0;
  for (const c of changes) {
    if (c.from < pos || c.to < c.from) fail('empilement : changements chevauchants');
    parts.push(base.bytes.subarray(pos, c.from), c.add); pos = c.to;
  }
  parts.push(base.bytes.subarray(pos));
  const output = combine(parts);
  rewriteRack2Metadata(output);
  const parsed = readRack2Project(output);
  if (parsed.pluginCount !== 2 ||
      parsed.chains[0].plugins[0].id !== kick.plugins[0].id ||
      parsed.chains[0].plugins[1].id !== newId ||
      JSON.stringify(parsed.chains.slice(1)) !== JSON.stringify(before.chains.slice(1)) ||
      JSON.stringify(parsed.connections) !== JSON.stringify(before.connections) ||
      parsed.totalConnections !== before.totalConnections)
    fail('empilement : invariants du fichier exporté non conformes');
  const rescan = new Scan(output), updated = rescan.parse();
  const updatedTarget = buildTargets(rescan, updated, kick.id);
  const structural = new Map([
    [target.mainOrder, 'plug'], [target.mainPlugins, 'Plugin'],
    [target.snapshotOrder, 'plug'], [target.snapshotPlugins, 'Plugin']
  ]);
  sameTree(base, a, rescan, updated, structural);
  const newGroups = [updatedTarget.mainOrder, updatedTarget.mainPlugins,
    updatedTarget.snapshotOrder, updatedTarget.snapshotPlugins];
  for (let slot = 0; slot < 4; slot++) {
    const written = newGroups[slot].children[1], donated = donorGroups[slot].children[1];
    if (!written || !equal(output.subarray(written.start, written.end),
                           donorScan.bytes.subarray(donated.start, donated.end)))
      fail('empilement : greffe AU/snapshot altérée');
  }
  return output;
}

/** Explicit backward-compatible recipes, no change in their supported scope. */
export function rewriteRack2AppendDonorF6(source, donor) {
  return appendDocumentedDonor(source, donor, APPEND_RECIPES.f6);
}
export function rewriteRack2AppendDonorRCompressor(source, donor) {
  return appendDocumentedDonor(source, donor, APPEND_RECIPES.rcomp);
}

/**
 * Selects only a PREVIOUSLY VALIDATED recipe for this exact LP fixture.
 * A recognized variant does not imply that it is installed on the local Mac,
 * nor that any other session or Audio Unit can be written safely.
 */
export function rewriteRack2AppendDocumentedDonor(source, donor) {
  const scan = new Scan(donor);
  const tree = scan.parse();
  rewriteRack2Metadata(scan.bytes);
  const parsed = readRack2Project(scan.bytes);
  const added = parsed.chains[0]?.plugins[1];
  const recipe = Object.values(APPEND_RECIPES).find(x => x.typeId === added?.typeId && x.name === added?.name);
  if (!recipe) fail('empilement : variante hors recettes validées');
  return appendDocumentedDonor(source, donor, recipe);
}

/**
 * PATCH-10I — Compose two separately documented AU F6 insertions, on distinct
 * empty chains of the SAME LP 2026.1.0 source session.
 *
 * Inputs: original no-plugin session; LP-produced mono KICK donor; LP-produced
 * stereo OH donor. Both donors are first independently checked by the fully
 * conservative PATCH-10B/C primitive. Nothing is fabricated and no original
 * file, opaque plugin state, or existing ValueTree property is modified.
 *
 * Compatible only with the validated KICK F6-RTA (m) + OH F6-RTA (s) fixture
 * topology. Does not permit arbitrary plugin types, arbitrary chains or VST3.
 * Returns bytes for explicit export under a DIFFERENT filename; no I/O here.
 */
export function rewriteRack2ComposeTwoDonorF6(source, monoDonor, stereoDonor) {
  // These independent operations reject foreign sessions, plugin variants,
  // unknown ValueTree changes, stale snapshots and inconsistent AU blobs.
  const mono = rewriteRack2AddDonorF6(source, monoDonor);
  const stereo = rewriteRack2AddDonorF6(source, stereoDonor);
  const base = new Scan(source), monoScan = new Scan(mono), stereoScan = new Scan(stereo);
  const a = base.parse(), m = monoScan.parse(), s = stereoScan.parse();
  const original = readRack2Project(base.bytes);
  const monoParsed = readRack2Project(mono), stereoParsed = readRack2Project(stereo);
  if (original.chains.length !== 4 || original.pluginCount !== 0 ||
      original.totalConnections !== 12 || monoParsed.pluginCount !== 1 ||
      stereoParsed.pluginCount !== 1 ||
      original.chains.map(c => c.name).join('|') !== 'KICK|OH|BASS|FX REV')
    fail('composition : session source non documentée');
  const kick = original.chains[0], oh = original.chains[1];
  const monoPlugin = monoParsed.chains[0]?.plugins[0];
  const stereoPlugin = stereoParsed.chains[1]?.plugins[0];
  if (monoParsed.chains.some((c, i) => c.plugins.length !== (i === 0 ? 1 : 0)) ||
      stereoParsed.chains.some((c, i) => c.plugins.length !== (i === 1 ? 1 : 0)) ||
      monoPlugin?.typeId !== 'AudioUnit-F6-RTA (m)-f8604374-5b426b63' ||
      stereoPlugin?.typeId !== 'AudioUnit-F6-RTA (s)-29d572e-5b426b7d' ||
      !monoPlugin?.id || !stereoPlugin?.id || monoPlugin.id === stereoPlugin.id)
    fail('composition : identifiants ou variantes incompatibles');

  const kickBase = buildTargets(base, a, kick.id);
  const ohBase = buildTargets(base, a, oh.id);
  const kickMade = buildTargets(monoScan, m, kick.id);
  const ohMade = buildTargets(stereoScan, s, oh.id);
  const slots = ['mainOrder', 'mainPlugins', 'snapshotOrder'];
  const nodeNames = ['plug', 'Plugin', 'plug'];
  const changes = [];
  const added = new Map();
  const copied = [];
  function append(old, generated, scan, expectedName) {
    if (old.children.length !== 0 || generated.children.length !== 1 ||
        generated.children[0].name !== expectedName)
      fail('composition : ordre ou groupe déjà occupé');
    const n = generated.children[0];
    const data = scan.bytes.subarray(n.start, n.end);
    changes.push({ from: old.head, to: old.content, add: compact(1) },
      { from: old.end, to: old.end, add: data });
    added.set(old, [expectedName]);
    copied.push({ old, data });
  }
  for (let slot = 0; slot < slots.length; slot++) {
    append(kickBase[slots[slot]], kickMade[slots[slot]], monoScan, nodeNames[slot]);
    append(ohBase[slots[slot]], ohMade[slots[slot]], stereoScan, nodeNames[slot]);
  }
  const shared = kickBase.snapshotPlugins;
  if (shared !== ohBase.snapshotPlugins || shared.children.length !== 0 ||
      kickMade.snapshotPlugins.children.length !== 1 ||
      ohMade.snapshotPlugins.children.length !== 1)
    fail('composition : snapshot global inattendu');
  const monoNode = kickMade.snapshotPlugins.children[0];
  const stereoNode = ohMade.snapshotPlugins.children[0];
  if (monoNode.name !== 'Plugin' || stereoNode.name !== 'Plugin' ||
      monoScan.id(monoNode, 'PluginId') !== monoPlugin.id ||
      stereoScan.id(stereoNode, 'PluginId') !== stereoPlugin.id)
    fail('composition : UIDs du snapshot global incohérents');
  const sharedBytes = combine([
    monoScan.bytes.subarray(monoNode.start, monoNode.end),
    stereoScan.bytes.subarray(stereoNode.start, stereoNode.end)
  ]);
  changes.push({ from: shared.head, to: shared.content, add: compact(2) },
    { from: shared.end, to: shared.end, add: sharedBytes });
  added.set(shared, ['Plugin', 'Plugin']);

  changes.sort((x, y) => x.from - y.from || x.to - y.to);
  const parts = []; let pos = 0;
  for (const change of changes) {
    if (change.from < pos || change.to < change.from)
      fail('composition : régions d’écriture chevauchantes');
    parts.push(base.bytes.subarray(pos, change.from), change.add);
    pos = change.to;
  }
  parts.push(base.bytes.subarray(pos));
  const output = combine(parts);
  rewriteRack2Metadata(output);
  const result = readRack2Project(output);
  if (result.pluginCount !== 2 || result.chains.length !== 4 ||
      result.chains[0].plugins.length !== 1 || result.chains[1].plugins.length !== 1 ||
      result.chains[0].plugins[0].id !== monoPlugin.id ||
      result.chains[1].plugins[0].id !== stereoPlugin.id ||
      result.chains.slice(2).some(c => c.plugins.length) ||
      JSON.stringify(result.connections) !== JSON.stringify(original.connections) ||
      result.totalConnections !== 12)
    fail('composition : invariants audio/chaînes non conservés');

  // Enforce identical raw bytes for every old node and every old property;
  // only the seven strictly documented child lists may gain new children.
  const again = new Scan(output), rebuilt = again.parse();
  function unchanged(old, fresh) {
    if (old.name !== fresh.name || old.props.size !== fresh.props.size)
      fail('composition : nœud préexistant modifié');
    for (const [key, oldProp] of old.props) {
      const newProp = fresh.props.get(key);
      if (!newProp || !equal(base.bytes.subarray(oldProp.begin, oldProp.end),
                             output.subarray(newProp.begin, newProp.end)))
        fail(`composition : propriété préexistante modifiée (${old.name}.${key})`);
    }
    const additions = added.get(old) || [];
    if (fresh.children.length !== old.children.length + additions.length)
      fail('composition : nombre de nœuds inattendu');
    for (let i = 0; i < old.children.length; i++) unchanged(old.children[i], fresh.children[i]);
    for (let i = 0; i < additions.length; i++) {
      if (fresh.children[old.children.length + i].name !== additions[i])
        fail('composition : ordre natif des inserts incorrect');
    }
  }
  unchanged(a, rebuilt);
  const madeKick = buildTargets(again, rebuilt, kick.id);
  const madeOh = buildTargets(again, rebuilt, oh.id);
  for (const { old, data } of copied) {
    const key = slots.find(x => kickBase[x] === old || ohBase[x] === old);
    if (!key) fail('composition : groupe écrit inconnu');
    const dest = (slots.some(x => kickBase[x] === old) ? madeKick : madeOh)[key].children[0];
    if (!dest || !equal(output.subarray(dest.start, dest.end), data))
      fail('composition : données AU nouvellement insérées altérées');
  }
  const newSnapshot = madeKick.snapshotPlugins;
  if (newSnapshot.children.length !== 2 ||
      !equal(output.subarray(newSnapshot.children[0].start, newSnapshot.children[1].end), sharedBytes))
    fail('composition : états du snapshot global altérés');
  return output;
}

/**
 * INSERT-07 — Strictly documented cross-session insertion.
 *
 * The *separate* LP 2026.1.0 target must consist of ONE empty 1→1 mono
 * KICK or SNARE mono chain (both LP-validated), with one global snapshot and no audio links. The donor pair
 * must first pass the existing (same-session) F6-RTA(m) AU native validator.
 * Only the four validated AU nodes are appended; no target UID is replaced,
 * no other property or opaque state is changed. The validated LP prototype
 * was produced from these same constraints, not from arbitrary sessions.
 *
 * This is NOT a generic plugin importer, and it does not grant a licence.
 */
export function rewriteRack2CrossSessionMonoF6(targetBytes, referenceBytes, donorBytes) {
  const targetScan = new Scan(targetBytes);
  const referenceScan = new Scan(referenceBytes);
  const donorScan = new Scan(donorBytes);
  const targetRoot = targetScan.parse(), refRoot = referenceScan.parse(), donorRoot = donorScan.parse();
  // Prove that this really is the same exact kind of F6 created by LP from
  // the supplied reference, not a modified or unrelated after-file.
  rewriteRack2AddDonorF6(referenceScan.bytes, donorScan.bytes);
  const beforeRef = readRack2Project(referenceScan.bytes);
  const afterRef = readRack2Project(donorScan.bytes);
  const before = readRack2Project(targetScan.bytes);
  const f6 = afterRef.chains[0]?.plugins[0];
  if (beforeRef.chains.length !== 4 || beforeRef.pluginCount !== 0 ||
      afterRef.pluginCount !== 1 || afterRef.chains[0]?.name !== 'KICK' ||
      f6?.typeId !== F6_MONO || f6?.name !== 'F6-RTA (m)' || f6?.format !== 'AU' ||
      afterRef.chains.slice(1).some(c => c.plugins.length) ||
      before.chains.length !== 1 || before.pluginCount !== 0 ||
      !['KICK','SNARE'].includes(before.chains[0].name) ||
      before.chains[0].inputFormat !== 'mono' || before.chains[0].outputFormat !== 'mono' ||
      before.chains[0].inputCount !== 1 || before.chains[0].outputCount !== 1 ||
      before.totalConnections !== 0 || before.connections.length !== 0 ||
      before.inputCount !== beforeRef.inputCount || before.outputCount !== beforeRef.outputCount)
    fail('inter-session : cible mono KICK/SNARE vide ou donneur F6 AU non documenté');
  const uid = before.chains[0].id;
  if (uid === beforeRef.chains[0].id || !uid || uid === f6.id)
    fail('inter-session : identifiants de session non indépendants');
  if (all(one(targetRoot, 'Chains'),'Chain').length !== 1 ||
      all(one(one(targetRoot,'GlobalSnapshot'),'Chains'),'Chain').length !== 1 ||
      one(targetRoot,'GlobalSnapshots').children.length !== 2 ||
      one(targetRoot,'Plugins').children.length !== 0)
    fail('inter-session : structure globale ou snapshots inattendus');
  const targetChain = one(targetRoot,'Chains').children[0];
  const chainSettings = one(targetChain,'ChainSettings');
  if (targetScan.number(chainSettings,'ChainInputCount') !== 1 ||
      targetScan.number(chainSettings,'ChainOutputCount') !== 1 ||
      targetScan.text(chainSettings,'ChainMainInputBusConfig') !== 'C' ||
      targetScan.text(chainSettings,'ChainMainOutputBusConfig') !== 'C' ||
      one(targetChain,'ChainSnapshotList').children.length !== 0)
    fail('inter-session : bus ou snapshot de chaîne non documenté');
  const target = buildTargets(targetScan,targetRoot,uid);
  const donorTarget = buildTargets(donorScan,donorRoot,beforeRef.chains[0].id);
  const donorInserts = checkedInsertions(donorScan,donorTarget,beforeRef.chains[0].id,F6_MONO);
  const groups = [target.mainOrder,target.mainPlugins,target.snapshotOrder,target.snapshotPlugins];
  if (groups.some(g=>g.children.length !== 0))
    fail('inter-session : chaîne cible déjà pourvue de traitements');
  // Scan EVERY UID-property inside the donated ValueTree; reject collisions
  // in the target even if they occur in an otherwise opaque section.
  const knownIds = new Set();
  const inspect = node => {
    for (const [key,prop] of node.props) {
      if (prop.kind === 6 && prop.size === 9) knownIds.add(donorScan.id(node,key));
    }
    for (const child of node.children) inspect(child);
  };
  for (const n of donorInserts.nodes) {
    inspect(n);
    const bytes = donorScan.bytes.subarray(n.start,n.end);
    const old = beforeRef.chains[0].id;
    const oldBytes = Uint8Array.from(old.match(/../g).map(hex=>parseInt(hex,16)));
    const checkContains = (haystack,needle) => {
      for(let i=0;i<=haystack.length-needle.length;i++)
        if (haystack[i]===needle[0] && equal(haystack.subarray(i,i+needle.length),needle)) return true;
      return false;
    };
    if (checkContains(bytes,oldBytes) || checkContains(bytes,new TextEncoder().encode(old)))
      fail('inter-session : référence à l’ancienne chaîne détectée');
  }
  for (const id of knownIds) {
    const raw = Uint8Array.from(id.match(/../g).map(hex=>parseInt(hex,16)));
    const str = new TextEncoder().encode(id);
    const contains = needle => {
      for(let i=0;i<=targetScan.bytes.length-needle.length;i++)
        if (targetScan.bytes[i]===needle[0] &&
            equal(targetScan.bytes.subarray(i,i+needle.length),needle)) return true;
      return false;
    };
    if (contains(raw) || contains(str)) fail('inter-session : collision d’identifiant');
  }
  const additionNames=['plug','Plugin','plug','Plugin'];
  const changes=groups.flatMap((group,i)=>[
    {from:group.head,to:group.content,add:compact(1)},
    {from:group.end,to:group.end,add:donorScan.bytes.subarray(donorInserts.nodes[i].start,donorInserts.nodes[i].end)}
  ]).sort((a,b)=>a.from-b.from||a.to-b.to);
  const pieces=[];let position=0;
  for(const edit of changes) {
    if (edit.from<position||edit.to<edit.from) fail('inter-session : écritures chevauchantes');
    pieces.push(targetScan.bytes.subarray(position,edit.from),edit.add);
    position=edit.to;
  }
  pieces.push(targetScan.bytes.subarray(position));
  const output=combine(pieces);
  rewriteRack2Metadata(output);
  const parsed=readRack2Project(output);
  if (parsed.chains.length !== 1 || parsed.pluginCount !== 1 ||
      parsed.chains[0].id !== uid || parsed.chains[0].plugins[0]?.id !== f6.id ||
      parsed.chains[0].plugins[0]?.typeId !== F6_MONO ||
      parsed.totalConnections !== 0 || parsed.inputCount !== before.inputCount ||
      parsed.outputCount !== before.outputCount)
    fail('inter-session : invariants de sortie non respectés');
  const rescanned = new Scan(output), outRoot=rescanned.parse();
  const additions = new Map(groups.map((g,i)=>[g,additionNames[i]]));
  sameTree(targetScan,targetRoot,rescanned,outRoot,additions);
  const outTarget=buildTargets(rescanned,outRoot,uid);
  const updated=[outTarget.mainOrder,outTarget.mainPlugins,outTarget.snapshotOrder,outTarget.snapshotPlugins];
  for(let i=0;i<4;i++) {
    const a=updated[i].children[0], b=donorInserts.nodes[i];
    if(!a||!equal(output.subarray(a.start,a.end),donorScan.bytes.subarray(b.start,b.end)))
      fail('inter-session : état AU différent du donneur');
  }
  return output;
}

/**
 * INSERT-09 — two-chain KICK/SNARE composition validated in LP 2026.1.0.
 *
 * This is NOT a general cross-session insertion. It only accepts the exact
 * two-chain topology from the prototype: an independent empty KICK mono and
 * a *documented* empty SNARE mono created with the fixed test UID below.
 *
 * Instead of fabricating plugins or changing native identities, prove the
 * second empty chain can be removed/re-added byte-for-byte, use the already
 * validated one-chain F6 insertion, and add the same SNARE back. The output
 * must remain reversible and must not change pre-existing audio connections.
 */
const INSERT09_SNARE_ID='d1e2f30405060708';
export function rewriteRack2CrossSessionTwoMonoF6(targetBytes,referenceBytes,donorBytes) {
  const source=bytesOf(targetBytes);
  const before=readRack2Project(source);
  if (before.appVersion!==VERSION || before.chains.length!==2 ||
      before.pluginCount!==0 || before.totalConnections!==0 ||
      before.connections.length!==0 ||
      before.chains[0]?.name!=='KICK' || before.chains[0]?.order!==0 ||
      before.chains[1]?.name!=='SNARE' || before.chains[1]?.order!==1 ||
      before.chains[1]?.id!==INSERT09_SNARE_ID ||
      before.chains.some(c=>c.inputFormat!=='mono' || c.outputFormat!=='mono' ||
        c.inputCount!==1 || c.outputCount!==1 || c.plugins.length))
    fail('INSERT-09 : seules KICK et SNARE mono vides documentées sont autorisées');
  const action={kind:'add',name:'SNARE',format:'mono',id:INSERT09_SNARE_ID};
  // The delete and the add already have dedicated conservative guards. Any
  // opaque difference in the extra chain must cause a lossless-roundtrip fail.
  const single=rewriteRack2EmptyChain(source,{kind:'remove',id:INSERT09_SNARE_ID});
  if (!equal(rewriteRack2EmptyChain(single,action),source))
    fail('INSERT-09 : seconde chaîne non réversible octet par octet');
  const withPlugin=rewriteRack2CrossSessionMonoF6(single,referenceBytes,donorBytes);
  const out=rewriteRack2EmptyChain(withPlugin,action);
  const result=readRack2Project(out);
  if (result.chains.length!==2 || result.pluginCount!==1 ||
      result.chains[0].id!==before.chains[0].id ||
      result.chains[1].id!==before.chains[1].id ||
      result.chains[0].plugins.length!==1 ||
      result.chains[0].plugins[0].typeId!==F6_MONO ||
      result.chains[1].plugins.length!==0 ||
      result.totalConnections!==0 || result.connections.length!==0 ||
      result.inputCount!==before.inputCount || result.outputCount!==before.outputCount ||
      !equal(rewriteRack2EmptyChain(out,{kind:'remove',id:INSERT09_SNARE_ID}),withPlugin))
    fail('INSERT-09 : invariants ou réversibilité après insertion non conformes');
  return out;
}

/**
 * INSERT-10 — compositional F6 AU on FIRST empty mono chain.
 * LP-validated up to three empty mono chains in the documented fixtures.
 * No claim of compatibility with arbitrary LP projects.
 *
 * No raw bytes of any existing tree node are edited except the two reversible
 * name properties (if the first chain is not KICK/SNARE), and the four native
 * AU insertion nodes documented by INSERT-07. Every other empty chain must
 * round-trip through PATCH-09 byte-for-byte before and after insertion.
 */
export function rewriteRack2CrossSessionFirstMonoF6(targetBytes, referenceBytes, donorBytes) {
  const source = bytesOf(targetBytes);
  const before = readRack2Project(source);
  if (before.appVersion !== VERSION || before.chains.length < 1 || before.chains.length > 3 ||
      before.pluginCount !== 0 || before.totalConnections !== 0 || before.connections.length !== 0 ||
      before.chains.some((chain, i) => chain.order !== i ||
        chain.inputFormat !== 'mono' || chain.outputFormat !== 'mono' ||
        chain.inputCount !== 1 || chain.outputCount !== 1 || chain.plugins.length !== 0))
    fail('INSERT-10 : uniquement chaînes mono vides sans routage, ordre normalisé');
  const extra = before.chains.slice(1);
  let stripped = source;
  for (const chain of [...extra].reverse())
    stripped = rewriteRack2EmptyChain(stripped, { kind: 'remove', id: chain.id });
  let reconstruction = stripped;
  for (const chain of extra)
    reconstruction = rewriteRack2EmptyChain(reconstruction, {
      kind: 'add', id: chain.id, name: chain.name, color: chain.color, format: 'mono'
    });
  if (!equal(reconstruction, source))
    fail('INSERT-10 : chaîne(s) supplémentaires non réversibles');
  const first = before.chains[0];
  // The one-chain validator checks collisions only against the STRIPPED
  // target. Therefore inspect ALL UIDs within the four transplanted nodes
  // against the ORIGINAL target (including the temporarily removed chains).
  const donorScan=new Scan(donorBytes);
  const donorRoot=donorScan.parse();
  const referenceProject=readRack2Project(bytesOf(referenceBytes));
  const donorTargets=buildTargets(donorScan,donorRoot,referenceProject.chains[0]?.id);
  const insertedNodes=checkedInsertions(donorScan,donorTargets,referenceProject.chains[0]?.id,F6_MONO).nodes;
  const insertedUids=new Set();
  const visit=node=>{
    for(const [key,prop] of node.props)
      if(prop.kind===6 && prop.size===9) insertedUids.add(donorScan.id(node,key));
    for(const child of node.children) visit(child);
  };
  for(const node of insertedNodes) visit(node);
  const collision = needle => {
    for(let i=0;i<=source.length-needle.length;i++)
      if(source[i]===needle[0] && equal(source.subarray(i,i+needle.length),needle)) return true;
    return false;
  };
  for(const uid of insertedUids){
    if(!/^[a-f0-9]{16}$/.test(uid))
      fail('INSERT-10 : identifiant AU non documenté');
    const uidRaw=Uint8Array.from(uid.match(/../g).map(x=>parseInt(x,16)));
    const uidText=new TextEncoder().encode(uid);
    if(collision(uidRaw) || collision(uidText))
      fail('INSERT-10 : collision d’identifiant AU dans la session source');
  }
  // Name is metadata, never an authorization to transplant an unknown plugin.
  const renameNeeded = !['KICK', 'SNARE'].includes(first.name);
  const normalized = renameNeeded ? rewriteRack2Metadata(stripped, [{id: first.id, name: 'KICK'}]) : stripped;
  if (renameNeeded && !equal(rewriteRack2Metadata(normalized, [{id: first.id, name:first.name}]), stripped))
    fail('INSERT-10 : renommage de référence non réversible');
  const insertedNormalized = rewriteRack2CrossSessionMonoF6(normalized, referenceBytes, donorBytes);
  let result = renameNeeded ? rewriteRack2Metadata(insertedNormalized,[{id:first.id,name:first.name}]) : insertedNormalized;
  if (renameNeeded && !equal(rewriteRack2Metadata(result,[{id:first.id,name:'KICK'}]), insertedNormalized))
    fail('INSERT-10 : restauration du nom non réversible');
  for (const chain of extra)
    result = rewriteRack2EmptyChain(result, {
      kind: 'add', id: chain.id, name: chain.name, color: chain.color, format: 'mono'
    });
  const after = readRack2Project(result);
  if (after.chains.length !== before.chains.length || after.pluginCount !== 1 ||
      after.totalConnections !== 0 || after.connections.length !== 0 ||
      after.inputCount !== before.inputCount || after.outputCount !== before.outputCount ||
      after.chains.some((chain,i)=>chain.id!==before.chains[i].id ||
        chain.order!==before.chains[i].order || chain.name!==before.chains[i].name ||
        chain.color!==before.chains[i].color || chain.plugins.length!==(i===0?1:0)) ||
      after.chains[0].plugins[0].typeId !== F6_MONO)
    fail('INSERT-10 : conservation des chaînes et des snapshots non démontrée');
  let strippedOutput = result;
  for (const chain of [...extra].reverse())
    strippedOutput = rewriteRack2EmptyChain(strippedOutput, {kind:'remove',id:chain.id});
  if (!equal(strippedOutput, renameNeeded
    ? rewriteRack2Metadata(insertedNormalized,[{id:first.id,name:first.name}])
    : insertedNormalized))
    fail('INSERT-10 : état du plugin altéré par reconstruction');
  return result;
}

// Existing experimental tests and fixtures remain as a compatibility alias;
// the writable UI path uses the explicitly named, guarded implementation.
export const experimentCrossSessionFirstMonoF6 = rewriteRack2CrossSessionFirstMonoF6;

/**
 * INSERT-11 — LP-validated prototype; guarded native insertion. Append the previously LP-validated mono AU
 * F6 donor to any selected EMPTY 1→1 mono chain of an independent 1–3 chain
 * LP 2026.1.0 session. No patching, existing plugins, parallel snapshots,
 * or other formats. Directly adds the four native nodes without rearranging
 * any original chain. Authorised via the validated plan, explicit target ID and user confirmation.
 */
export function rewriteRack2CrossSessionSelectedMonoF6(targetBytes, referenceBytes, donorBytes, targetId) {
  const src=bytesOf(targetBytes), base=new Scan(src), ref=new Scan(referenceBytes), afterDonor=new Scan(donorBytes);
  const root=base.parse(), refRoot=ref.parse(), donorRoot=afterDonor.parse();
  if (typeof targetId!=='string'||!/^[0-9a-f]{16}$/.test(targetId))
    fail('INSERT-11 : identifiant cible invalide');
  // Re-validate the complete LP before/after donor delta: the transferred AU
  // states are opaque and must never be re-synthesized from plugin metadata.
  rewriteRack2AddDonorF6(ref.bytes,afterDonor.bytes);
  const orig=readRack2Project(src), before=readRack2Project(ref.bytes), donor=readRack2Project(afterDonor.bytes);
  const f6=donor.chains[0]?.plugins[0];
  if (orig.appVersion!==VERSION || orig.chains.length<1 || orig.chains.length>3 ||
      orig.pluginCount!==0 || orig.totalConnections!==0 || orig.connections.length!==0 ||
      orig.otherConnections!==0 || orig.chains.filter(x=>x.id===targetId).length!==1 ||
      orig.chains.some((ch,i)=>ch.order!==i || ch.inputFormat!=='mono' ||
        ch.outputFormat!=='mono' || ch.inputCount!==1 || ch.outputCount!==1 || ch.plugins.length!==0) ||
      before.chains.length!==4 || before.pluginCount!==0 || donor.pluginCount!==1 ||
      donor.chains[0].name!=='KICK' || donor.chains.slice(1).some(ch=>ch.plugins.length) ||
      f6?.typeId!==F6_MONO || f6?.format!=='AU' || f6?.name!=='F6-RTA (m)' ||
      orig.inputCount!==before.inputCount || orig.outputCount!==before.outputCount ||
      orig.chains.some(ch=>ch.id===before.chains[0].id || ch.id===f6.id))
    fail('INSERT-11 : session cible ou donneur F6 mono non documenté');
  // All chain-level snapshots and buses must be the exact known empty model.
  if (all(one(root,'Chains'),'Chain').length!==orig.chains.length ||
      all(one(one(root,'GlobalSnapshot'),'Chains'),'Chain').length!==orig.chains.length ||
      one(root,'GlobalSnapshots').children.length!==2 || one(root,'Plugins').children.length!==0)
    fail('INSERT-11 : snapshots ou structure globale incompatibles');
  for (const chain of orig.chains) {
    const raw=all(one(root,'Chains'),'Chain').find(node=>
      base.id(one(one(node,'ChainSettings'),'ProcessorSettingsContainer'),'id')===chain.id);
    if(!raw) fail('INSERT-11 : chaîne native introuvable');
    const settings=one(raw,'ChainSettings');
    if (base.number(settings,'ChainInputCount')!==1 ||
        base.number(settings,'ChainOutputCount')!==1 ||
        base.text(settings,'ChainMainInputBusConfig')!=='C' ||
        base.text(settings,'ChainMainOutputBusConfig')!=='C' ||
        one(raw,'ChainSnapshotList').children.length!==0)
      fail('INSERT-11 : chaîne native complexe');
    const sl=buildTargets(base,root,chain.id);
    if ([sl.mainOrder,sl.mainPlugins,sl.snapshotOrder,sl.snapshotPlugins].some(g=>g.children.length!==0))
      fail('INSERT-11 : traitement ou snapshot préexistant');
  }
  const target=buildTargets(base,root,targetId);
  const refTarget=buildTargets(afterDonor,donorRoot,before.chains[0].id);
  const insertion=checkedInsertions(afterDonor,refTarget,before.chains[0].id,F6_MONO);
  const groups=[target.mainOrder,target.mainPlugins,target.snapshotOrder,target.snapshotPlugins];
  const knownIds=new Set();
  const inspect=node=>{
    for(const [key,p] of node.props) if(p.kind===6 && p.size===9)knownIds.add(afterDonor.id(node,key));
    for(const child of node.children)inspect(child);
  };
  const findBytes=(hay,needle)=>{
    for(let i=0;i<=hay.length-needle.length;i++)
      if(hay[i]===needle[0]&&equal(hay.subarray(i,i+needle.length),needle))return true;
    return false;
  };
  const idBytes=id=>Uint8Array.from(id.match(/../g).map(v=>Number.parseInt(v,16)));
  for(const n of insertion.nodes){
    inspect(n);
    const raw=afterDonor.bytes.subarray(n.start,n.end), old=before.chains[0].id;
    if(findBytes(raw,idBytes(old))||findBytes(raw,new TextEncoder().encode(old)))
      fail('INSERT-11 : donneur lié à la chaîne d’origine');
  }
  for(const id of knownIds)
    if(findBytes(src,idBytes(id))||findBytes(src,new TextEncoder().encode(id)))
      fail('INSERT-11 : collision d’identifiant AU');
  const additions=['plug','Plugin','plug','Plugin'];
  const changes=groups.flatMap((g,i)=>[
    {from:g.head,to:g.content,add:compact(1)},
    {from:g.end,to:g.end,add:afterDonor.bytes.subarray(insertion.nodes[i].start,insertion.nodes[i].end)}
  ]).sort((a,b)=>a.from-b.from||a.to-b.to);
  const pieces=[];let position=0;
  for(const edit of changes){
    if(edit.from<position||edit.to<edit.from)fail('INSERT-11 : modifications chevauchantes');
    pieces.push(src.subarray(position,edit.from),edit.add);position=edit.to;
  }
  pieces.push(src.subarray(position));
  const out=combine(pieces);
  rewriteRack2Metadata(out);
  const result=readRack2Project(out);
  if(result.chains.length!==orig.chains.length||result.pluginCount!==1 ||
     result.totalConnections!==0||result.connections.length!==0||
     result.inputCount!==orig.inputCount||result.outputCount!==orig.outputCount||
     result.chains.some((c,i)=>c.id!==orig.chains[i].id || c.name!==orig.chains[i].name ||
       c.order!==orig.chains[i].order ||c.color!==orig.chains[i].color ||
       c.plugins.length!==(c.id===targetId?1:0)) ||
     result.chains.find(c=>c.id===targetId)?.plugins[0]?.id!==f6.id ||
     result.chains.find(c=>c.id===targetId)?.plugins[0]?.typeId!==F6_MONO)
    fail('INSERT-11 : invariants des chaînes et du routage altérés');
  const ver=new Scan(out), outRoot=ver.parse();
  sameTree(base,root,ver,outRoot,new Map(groups.map((g,i)=>[g,additions[i]])));
  const newSlots=buildTargets(ver,outRoot,targetId);
  const newGroups=[newSlots.mainOrder,newSlots.mainPlugins,newSlots.snapshotOrder,newSlots.snapshotPlugins];
  for(let i=0;i<4;i++){
    const n=newGroups[i].children[0], d=insertion.nodes[i];
    if(!n || !equal(out.subarray(n.start,n.end),afterDonor.bytes.subarray(d.start,d.end)))
      fail('INSERT-11 : état AU du donneur non préservé');
  }
  return out;
}

export const experimentCrossSessionSelectedMonoF6 = rewriteRack2CrossSessionSelectedMonoF6;
/**
 * LOT-GREFFE-ROUTAGE — general structural graft for the TWO real LP-validated
 * donor variants (F6-RTA AU mono / stereo). No synthesised plugin state.
 *
 * Unlike the old 1–3 mono writers, this operation does not create/delete or
 * rename chains. It appends the four opaque donor nodes to an explicitly
 * selected EMPTY chain and preserves every pre-existing native node/property,
 * including audio/MIDI patch, global snapshots, and other chains' plugins.
 *
 * This is a guarded file-structure capability, NOT evidence that arbitrary
 * third-party plugins, host formats, bus widths or LP versions work.
 */
export function rewriteRack2CrossSessionGuardedF6(targetBytes, referenceBytes, donorBytes, targetChainId) {
  const target = new Scan(targetBytes), reference = new Scan(referenceBytes), donor = new Scan(donorBytes);
  const root = target.parse(), refRoot = reference.parse(), donorRoot = donor.parse();
  if (typeof targetChainId !== 'string' || !/^[0-9a-f]{16}$/.test(targetChainId))
    fail('greffe groupée : identifiant de chaîne cible invalide');
  // The before/after pair must FIRST pass the independently established LP
  // delta validator. This is the actual authorisation of the opaque plugin.
  rewriteRack2AddDonorF6(reference.bytes, donor.bytes);
  const orig = readRack2Project(target.bytes), before = readRack2Project(reference.bytes);
  const sample = readRack2Project(donor.bytes);
  const loaded = sample.chains.flatMap(c => c.plugins.map(p => ({...p, chain:c})));
  if (loaded.length !== 1 || !TESTED_VARIANTS.has(loaded[0].typeId))
    fail('greffe groupée : un seul donneur F6 mono/stéréo AU documenté requis');
  const variant = loaded[0];
  const receiving = orig.chains.filter(c => c.id === targetChainId);
  if (orig.appVersion !== VERSION || receiving.length !== 1 ||
      orig.chains.length < 1 || orig.chains.length > 64 ||
      orig.chains.some((c,i) => c.order !== i) ||
      orig.inputCount !== before.inputCount || orig.outputCount !== before.outputCount ||
      receiving[0].inputFormat !== variant.chain.inputFormat ||
      receiving[0].outputFormat !== variant.chain.outputFormat ||
      !['mono','stereo'].includes(receiving[0].inputFormat) ||
      receiving[0].plugins.length !== 0 ||
      orig.pluginCount > 256 || orig.totalConnections > 2048)
    fail('greffe groupée : chaîne sélectionnée, bus ou session incompatibles');
  if (all(one(root,'Chains'),'Chain').length !== orig.chains.length ||
      all(one(one(root,'GlobalSnapshot'),'Chains'),'Chain').length !== orig.chains.length ||
      one(root,'GlobalSnapshots').children.length !== 2 ||
      one(root,'Plugins').children.length !== 0)
    fail('greffe groupée : snapshots ou conteneurs globaux non documentés');
  for (const chain of orig.chains) {
    const raw = all(one(root,'Chains'),'Chain').filter(c =>
      target.id(one(one(c,'ChainSettings'),'ProcessorSettingsContainer'),'id') === chain.id);
    if (raw.length !== 1 || one(raw[0],'ChainSnapshotList').children.length !== 0)
      fail('greffe groupée : chaîne native ou snapshot additionnel non documenté');
    const settings = one(raw[0],'ChainSettings');
    if (target.number(settings,'ChainInputCount') !== chain.inputCount ||
        target.number(settings,'ChainOutputCount') !== chain.outputCount ||
        target.text(settings,'ChainMainInputBusConfig') !== (chain.inputFormat==='mono'?'C':'L R') ||
        target.text(settings,'ChainMainOutputBusConfig') !== (chain.outputFormat==='mono'?'C':'L R'))
      fail('greffe groupée : configuration de bus inconnue');
    const slots = buildTargets(target,root,chain.id);
    if (slots.mainOrder.children.length !== chain.plugins.length ||
        slots.mainPlugins.children.length !== chain.plugins.length ||
        slots.snapshotOrder.children.length !== chain.plugins.length)
      fail('greffe groupée : ordre de plugins natifs incohérent');
    for (let i=0; i<chain.plugins.length; i++) {
      const id=chain.plugins[i].id;
      if (!id || target.id(slots.mainOrder.children[i],'id') !== id ||
          target.id(slots.mainPlugins.children[i],'pluginUid') !== id ||
          target.id(slots.snapshotOrder.children[i],'id') !== id)
        fail('greffe groupée : identifiant d’un plugin préexistant incohérent');
    }
  }
  const dst = buildTargets(target,root,targetChainId);
  const pair = buildTargets(donor,donorRoot,variant.chain.id);
  const insert = checkedInsertions(donor,pair,variant.chain.id,variant.typeId);
  const buckets = [dst.mainOrder,dst.mainPlugins,dst.snapshotOrder,dst.snapshotPlugins];
  if (buckets.some((g,i)=> i!==3 && g.children.length !== 0) ||
      dst.snapshotPlugins.children.length !== orig.pluginCount)
    fail('greffe groupée : cible occupée ou snapshot global incohérent');
  const snapshotIds = dst.snapshotPlugins.children.map(n => target.id(n,'PluginId'));
  const allCurrent = orig.chains.flatMap(c=>c.plugins.map(p=>p.id));
  if (snapshotIds.length !== new Set(snapshotIds).size ||
      snapshotIds.length !== allCurrent.length ||
      snapshotIds.some(id=>!allCurrent.includes(id)))
    fail('greffe groupée : plugins préexistants absents du snapshot global');
  const transplantedIds = new Set();
  const collect=node=>{
    for (const [key,prop] of node.props)
      if (prop.kind===6 && prop.size===9) transplantedIds.add(donor.id(node,key));
    for (const child of node.children) collect(child);
  };
  const rawId=id=>Uint8Array.from(id.match(/../g).map(x=>Number.parseInt(x,16)));
  const contains=(hay,needle)=>{
    for(let i=0;i<=hay.length-needle.length;i++)
      if(hay[i]===needle[0] && equal(hay.subarray(i,i+needle.length),needle)) return true;
    return false;
  };
  for(const node of insert.nodes){
    collect(node);
    const bytes=donor.bytes.subarray(node.start,node.end);
    if(contains(bytes,rawId(variant.chain.id)) ||
       contains(bytes,new TextEncoder().encode(variant.chain.id)))
      fail('greffe groupée : donneur dépendant de sa chaîne d’origine');
  }
  for (const id of transplantedIds) {
    if (contains(target.bytes,rawId(id)) || contains(target.bytes,new TextEncoder().encode(id)))
      fail('greffe groupée : collision d’identifiant dans la session cible');
  }
  const additions=['plug','Plugin','plug','Plugin'];
  const edits=buckets.flatMap((bucket,i)=>[
    {from:bucket.head,to:bucket.content,add:compact(bucket.children.length+1)},
    {from:bucket.end,to:bucket.end,add:donor.bytes.subarray(insert.nodes[i].start,insert.nodes[i].end)}
  ]).sort((a,b)=>a.from-b.from || a.to-b.to);
  const parts=[];let at=0;
  for(const edit of edits){
    if(edit.from<at||edit.to<edit.from)fail('greffe groupée : écritures chevauchantes');
    parts.push(target.bytes.subarray(at,edit.from),edit.add);at=edit.to;
  }
  parts.push(target.bytes.subarray(at));
  const output=combine(parts);
  rewriteRack2Metadata(output);
  const result=readRack2Project(output), newTarget=result.chains.find(c=>c.id===targetChainId);
  if (result.chains.length !== orig.chains.length ||
      result.pluginCount !== orig.pluginCount+1 ||
      result.inputCount !== orig.inputCount || result.outputCount !== orig.outputCount ||
      result.totalConnections !== orig.totalConnections ||
      result.otherConnections !== orig.otherConnections ||
      JSON.stringify(result.connections) !== JSON.stringify(orig.connections) ||
      orig.chains.some((chain,i)=>{
        const created=result.chains[i], expected=chain.id===targetChainId ? [...chain.plugins,variant] : chain.plugins;
        return created.id!==chain.id || created.name!==chain.name ||
          created.order!==chain.order || created.color!==chain.color ||
          created.inputFormat!==chain.inputFormat || created.outputFormat!==chain.outputFormat ||
          created.inputCount!==chain.inputCount || created.outputCount!==chain.outputCount ||
          created.plugins.length!==expected.length ||
          created.plugins.some((p,j)=>p.id!==expected[j].id || p.typeId!==expected[j].typeId);
      }) || newTarget?.plugins.at(-1)?.id!==insert.id)
    fail('greffe groupée : chaînes, états ou connexions modifiés');
  const check=new Scan(output), changed=check.parse();
  sameTree(target,root,check,changed,new Map(buckets.map((n,i)=>[n,additions[i]])));
  const now=buildTargets(check,changed,targetChainId);
  const present=[now.mainOrder,now.mainPlugins,now.snapshotOrder,now.snapshotPlugins];
  for(let i=0;i<4;i++){
    const inserted=present[i].children.at(-1), sampleNode=insert.nodes[i];
    if(!inserted || !equal(output.subarray(inserted.start,inserted.end),
        donor.bytes.subarray(sampleNode.start,sampleNode.end)))
      fail('greffe groupée : état binaire du donneur altéré');
  }
  return output;
}

/**
 * LOT-EMPILEMENT — experimental native append to an already occupied chain.
 *
 * A *real LP before/after pair* (one F6 (m) AU -> same F6 plus a documented
 * F6 (m) or RCompressor (m) AU) must independently pass the original strict
 * PATCH-10J delta verifier. The receiving target may be a different session,
 * but must already contain exactly one F6 (m) AU on the selected mono chain.
 * The original plugin/snapshots/routing remain byte-for-byte unchanged.
 *
 * This method is intentionally not a factory for arbitrary AU, stereo,
 * reordering, or inserting into a chain containing unknown plugin states.
 * No input is mutated, no persistent file is written.
 */
export function rewriteRack2CrossSessionGuardedAppend(targetBytes, referenceBeforeBytes, donorAfterBytes, selectedChainId) {
  const target = new Scan(targetBytes), reference = new Scan(referenceBeforeBytes), donor = new Scan(donorAfterBytes);
  const root = target.parse(), refRoot = reference.parse(), donorRoot = donor.parse();
  if (typeof selectedChainId !== 'string' || !/^[a-f0-9]{16}$/.test(selectedChainId))
    fail('empilement inter-session : chaîne cible explicite obligatoire');
  // Never infer authorization from a plugin name or the mere presence of a UID.
  // PATCH-10J checks both opaque states and the same-session native delta.
  rewriteRack2AppendDocumentedDonor(reference.bytes, donor.bytes);
  const before = readRack2Project(target.bytes);
  const proof = readRack2Project(reference.bytes);
  const afterDonor = readRack2Project(donor.bytes);
  const selected = before.chains.filter(c=>c.id===selectedChainId);
  const addedSample = afterDonor.chains[0]?.plugins[1];
  if (before.appVersion!==VERSION || before.chains.length<1 || before.chains.length>64 ||
      selected.length!==1 || before.pluginCount>256 || before.totalConnections>2048 ||
      before.chains.some((c,i)=>c.order!==i) ||
      selected[0].inputFormat!=='mono' || selected[0].outputFormat!=='mono' ||
      selected[0].inputCount!==1 || selected[0].outputCount!==1 ||
      selected[0].plugins.length!==1 || selected[0].plugins[0].typeId!==F6_MONO ||
      proof.chains[0]?.plugins.length!==1 || proof.chains[0].plugins[0].typeId!==F6_MONO ||
      !addedSample || !Object.values(APPEND_RECIPES).some(r=>r.typeId===addedSample.typeId && r.name===addedSample.name) ||
      before.inputCount!==proof.inputCount || before.outputCount!==proof.outputCount)
    fail('empilement inter-session : session, chaîne ou recette non documentée');
  if (all(one(root,'Chains'),'Chain').length!==before.chains.length ||
      all(one(one(root,'GlobalSnapshot'),'Chains'),'Chain').length!==before.chains.length ||
      one(root,'GlobalSnapshots').children.length!==2 ||
      one(root,'Plugins').children.length!==0)
    fail('empilement inter-session : structure de snapshot non documentée');
  const snapshotIds=[];
  for (const chain of before.chains) {
    const raw=all(one(root,'Chains'),'Chain').filter(c=>
      target.id(one(one(c,'ChainSettings'),'ProcessorSettingsContainer'),'id')===chain.id);
    if (raw.length!==1 || one(raw[0],'ChainSnapshotList').children.length!==0)
      fail('empilement inter-session : chaîne ou snapshots additionnels non documentés');
    const slots=buildTargets(target,root,chain.id);
    if (slots.mainOrder.children.length!==chain.plugins.length ||
        slots.mainPlugins.children.length!==chain.plugins.length ||
        slots.snapshotOrder.children.length!==chain.plugins.length)
      fail('empilement inter-session : ordre natif incohérent');
    for(let j=0;j<chain.plugins.length;j++){
      const id=chain.plugins[j].id;
      if (!id || target.id(slots.mainOrder.children[j],'id')!==id ||
          target.id(slots.mainPlugins.children[j],'pluginUid')!==id ||
          target.id(slots.snapshotOrder.children[j],'id')!==id)
        fail('empilement inter-session : identité d’un plugin antérieur incohérente');
      snapshotIds.push(id);
    }
  }
  const dst=buildTargets(target,root,selectedChainId);
  if (dst.snapshotPlugins.children.length!==snapshotIds.length ||
      new Set(snapshotIds).size!==snapshotIds.length ||
      new Set(dst.snapshotPlugins.children.map(n=>target.id(n,'PluginId'))).size!==snapshotIds.length ||
      dst.snapshotPlugins.children.some(n=>!snapshotIds.includes(target.id(n,'PluginId'))))
    fail('empilement inter-session : snapshot global ne correspond pas aux plugins');
  const sampleSlots=buildTargets(donor,donorRoot,afterDonor.chains[0].id);
  const dstGroups=[dst.mainOrder,dst.mainPlugins,dst.snapshotOrder,dst.snapshotPlugins];
  const donorGroups=[sampleSlots.mainOrder,sampleSlots.mainPlugins,sampleSlots.snapshotOrder,sampleSlots.snapshotPlugins];
  const expectedNames=['plug','Plugin','plug','Plugin'];
  const idFields=['id','pluginUid','id','PluginId'];
  if (dstGroups.slice(0,3).some(g=>g.children.length!==1) ||
      donorGroups.some(g=>g.children.length!==2))
    fail('empilement inter-session : conteneurs natifs non documentés');
  const insertedNodes=donorGroups.map((g,i)=>{
    const item=g.children[1];
    if(g.children.some(n=>n.name!==expectedNames[i]) ||
       donor.id(item,idFields[i])!==addedSample.id)
      fail('empilement inter-session : identité du donneur incohérente');
    return item;
  });
  if (dstGroups.slice(0,3).some((g,i)=>target.id(g.children[0],idFields[i])!==selected[0].plugins[0].id) ||
      donor.text(insertedNodes[1],'pluginTypeId')!==addedSample.typeId)
    fail('empilement inter-session : plugin existant ou donneur incohérent');
  for (const node of [insertedNodes[1],insertedNodes[3]]) {
    const chunk=pluginChunk(donor,node);
    if(chunk.tag!==addedSample.id || chunk.type!==addedSample.typeId)
      fail('empilement inter-session : chunk du donneur incompatible');
  }
  const mainChunk=pluginChunk(donor,insertedNodes[1]);
  const snapshotChunk=pluginChunk(donor,insertedNodes[3]);
  if(!equal(mainChunk.data,snapshotChunk.data))
    fail('empilement inter-session : état AU principal/snapshot différent');
  const ids=new Set();
  const collect=node=>{
    for(const [key,prop] of node.props)
      if(prop.kind===6 && prop.size===9) ids.add(donor.id(node,key));
    for(const child of node.children) collect(child);
  };
  const contains=(hay,needle)=>{
    for(let i=0;i<=hay.length-needle.length;i++)
      if(hay[i]===needle[0] && equal(hay.subarray(i,i+needle.length),needle)) return true;
    return false;
  };
  for(const node of insertedNodes) collect(node);
  for(const id of ids){
    if(!/^[a-f0-9]{16}$/.test(id)) fail('empilement inter-session : UID invalide');
    const raw=Uint8Array.from(id.match(/../g).map(x=>parseInt(x,16)));
    if(contains(target.bytes,raw) || contains(target.bytes,new TextEncoder().encode(id)))
      fail('empilement inter-session : collision UID');
  }
  const donorUid=Uint8Array.from(afterDonor.chains[0].id.match(/../g).map(x=>parseInt(x,16)));
  for(const node of insertedNodes){
    const data=donor.bytes.subarray(node.start,node.end);
    if(contains(data,donorUid) || contains(data,new TextEncoder().encode(afterDonor.chains[0].id)))
      fail('empilement inter-session : plugin dépendant de la chaîne du donneur');
  }
  const changes=dstGroups.flatMap((group,i)=>[
    {from:group.head,to:group.content,add:compact(group.children.length+1)},
    {from:group.end,to:group.end,add:donor.bytes.subarray(insertedNodes[i].start,insertedNodes[i].end)}
  ]).sort((a,b)=>a.from-b.from||a.to-b.to);
  const parts=[];let pos=0;
  for(const change of changes){
    if(change.from<pos || change.to<change.from) fail('empilement inter-session : écritures chevauchantes');
    parts.push(target.bytes.subarray(pos,change.from),change.add);pos=change.to;
  }
  parts.push(target.bytes.subarray(pos));
  const output=combine(parts);
  rewriteRack2Metadata(output);
  const result=readRack2Project(output), afterSelected=result.chains.find(c=>c.id===selectedChainId);
  if(result.chains.length!==before.chains.length || result.pluginCount!==before.pluginCount+1 ||
     result.inputCount!==before.inputCount || result.outputCount!==before.outputCount ||
     result.totalConnections!==before.totalConnections || result.otherConnections!==before.otherConnections ||
     JSON.stringify(result.connections)!==JSON.stringify(before.connections) ||
     before.chains.some((c,i)=>{
       const next=result.chains[i];
       return next.id!==c.id || next.name!==c.name || next.color!==c.color || next.order!==c.order ||
         next.inputFormat!==c.inputFormat || next.outputFormat!==c.outputFormat ||
         next.inputCount!==c.inputCount || next.outputCount!==c.outputCount ||
         next.plugins.length!==c.plugins.length+(c.id===selectedChainId?1:0) ||
         c.plugins.some((p,j)=>next.plugins[j].id!==p.id || next.plugins[j].typeId!==p.typeId);
     }) || afterSelected?.plugins.at(-1)?.id!==addedSample.id ||
     afterSelected?.plugins.at(-1)?.typeId!==addedSample.typeId)
    fail('empilement inter-session : invariants de sortie non respectés');
  const outputScan=new Scan(output), outputRoot=outputScan.parse();
  sameTree(target,root,outputScan,outputRoot,
    new Map(dstGroups.map((n,i)=>[n,expectedNames[i]])));
  const outDst=buildTargets(outputScan,outputRoot,selectedChainId);
  const groupsOut=[outDst.mainOrder,outDst.mainPlugins,outDst.snapshotOrder,outDst.snapshotPlugins];
  for(let i=0;i<4;i++){
    const node=groupsOut[i].children.at(-1), src=insertedNodes[i];
    if(!node || !equal(output.subarray(node.start,node.end),donor.bytes.subarray(src.start,src.end)))
      fail('empilement inter-session : état binaire du donneur altéré');
  }
  return output;
}

/**
 * EXPERIMENTAL DISTINCT MONO — reuse a SECOND LiveProfessor-created F6 mono
 * instance as a first plugin on a DIFFERENT empty mono chain.
 *
 * The reference pair is precisely F6 -> F6+F6 from LP 2026.1.0. Both
 * donor instances retain their LP-issued IDs. Never duplicate/rewrite a UID,
 * touch an opaque AU chunk, or expose this experimental path through UI
 * until the independent two-mono result has been validated in LiveProfessor.
 */
export function experimentGraftDistinctMonoF6FromSecondInstance(targetBytes,
  referenceWithFirstF6, donorWithTwoF6, targetChainId) {
  if(typeof targetChainId!=='string' || !/^[a-f0-9]{16}$/.test(targetChainId))
    fail('F6 distinct expérimental : chaîne cible explicite requise');
  const target=new Scan(targetBytes),reference=new Scan(referenceWithFirstF6),donor=new Scan(donorWithTwoF6);
  const root=target.parse(),refRoot=reference.parse(),donorRoot=donor.parse();
  const outputOfKnownAppend=rewriteRack2AppendDocumentedDonor(reference.bytes,donor.bytes);
  const referenceState=readRack2Project(reference.bytes), donorState=readRack2Project(donor.bytes);
  const original=readRack2Project(target.bytes);
  const sampleFirst=donorState.chains[0]?.plugins[0],sampleSecond=donorState.chains[0]?.plugins[1];
  if (referenceState.appVersion!==VERSION || original.appVersion!==VERSION ||
      referenceState.chains[0]?.plugins.length!==1 ||
      referenceState.chains[0].plugins[0].typeId!==F6_MONO ||
      donorState.pluginCount!==2 || donorState.chains[0]?.plugins.length!==2 ||
      sampleFirst?.id===sampleSecond?.id || sampleSecond?.typeId!==F6_MONO ||
      sampleSecond?.format!=='AU' || sampleSecond?.name!=='F6-RTA (m)' ||
      outputOfKnownAppend.length===0 ||
      original.chains.length<1 || original.chains.length>64 ||
      original.pluginCount>256 || original.totalConnections>2048 ||
      original.chains.some((c,i)=>c.order!==i) ||
      original.inputCount!==referenceState.inputCount ||
      original.outputCount!==referenceState.outputCount)
    fail('F6 distinct expérimental : preuve LP ou session cible incompatible');
  const selected=original.chains.filter(chain=>chain.id===targetChainId);
  if (selected.length!==1 || selected[0].plugins.length ||
      selected[0].inputFormat!=='mono' || selected[0].outputFormat!=='mono' ||
      selected[0].inputCount!==1 || selected[0].outputCount!==1)
    fail('F6 distinct expérimental : chaîne cible mono vide 1→1 requise');
  if (all(one(root,'Chains'),'Chain').length!==original.chains.length ||
      all(one(one(root,'GlobalSnapshot'),'Chains'),'Chain').length!==original.chains.length ||
      one(root,'GlobalSnapshots').children.length!==2 ||
      one(root,'Plugins').children.length!==0)
    fail('F6 distinct expérimental : topologie des snapshots inconnue');
  const existingIds=[];
  for(const chain of original.chains){
    const sections=all(one(root,'Chains'),'Chain').filter(c=>
      target.id(one(one(c,'ChainSettings'),'ProcessorSettingsContainer'),'id')===chain.id);
    if(sections.length!==1 || one(sections[0],'ChainSnapshotList').children.length!==0)
      fail('F6 distinct expérimental : snapshot de chaîne supplémentaire');
    const slots=buildTargets(target,root,chain.id);
    if (slots.mainOrder.children.length!==chain.plugins.length ||
        slots.mainPlugins.children.length!==chain.plugins.length ||
        slots.snapshotOrder.children.length!==chain.plugins.length)
      fail('F6 distinct expérimental : ordre natif incomplet');
    for(let i=0;i<chain.plugins.length;i++){
      const id=chain.plugins[i].id;
      if(!id || target.id(slots.mainOrder.children[i],'id')!==id ||
          target.id(slots.mainPlugins.children[i],'pluginUid')!==id ||
          target.id(slots.snapshotOrder.children[i],'id')!==id)
        fail('F6 distinct expérimental : identifiant antérieur incohérent');
      existingIds.push(id);
    }
  }
  const dst=buildTargets(target,root,targetChainId);
  if(dst.mainOrder.children.length || dst.mainPlugins.children.length || dst.snapshotOrder.children.length ||
     dst.snapshotPlugins.children.length!==existingIds.length ||
     new Set(existingIds).size!==existingIds.length ||
     new Set(dst.snapshotPlugins.children.map(n=>target.id(n,'PluginId'))).size!==existingIds.length ||
     dst.snapshotPlugins.children.some(n=>!existingIds.includes(target.id(n,'PluginId'))))
    fail('F6 distinct expérimental : cibles ou snapshot global incohérents');
  const donorSlots=buildTargets(donor,donorRoot,donorState.chains[0].id);
  const groups=[dst.mainOrder,dst.mainPlugins,dst.snapshotOrder,dst.snapshotPlugins];
  const samples=[donorSlots.mainOrder,donorSlots.mainPlugins,donorSlots.snapshotOrder,donorSlots.snapshotPlugins];
  const names=['plug','Plugin','plug','Plugin'];
  const idKeys=['id','pluginUid','id','PluginId'];
  const nodes=samples.map((g,i)=>{
    if(g.children.length!==2 || g.children.some(node=>node.name!==names[i]) ||
       donor.id(g.children[0],idKeys[i])!==sampleFirst.id ||
       donor.id(g.children[1],idKeys[i])!==sampleSecond.id)
      fail('F6 distinct expérimental : représentations des deux F6 incohérentes');
    return g.children[1];
  });
  if(donor.text(nodes[1],'pluginTypeId')!==F6_MONO)
    fail('F6 distinct expérimental : type AU inconnu');
  const chunk=pluginChunk(donor,nodes[1]),snapshotChunk=pluginChunk(donor,nodes[3]);
  if(chunk.tag!==sampleSecond.id || snapshotChunk.tag!==sampleSecond.id ||
     chunk.type!==F6_MONO || snapshotChunk.type!==F6_MONO ||
     !equal(chunk.data,snapshotChunk.data))
    fail('F6 distinct expérimental : états opaques du donneur différents');
  // Check all known native UID properties in the four nodes against the whole
  // recipient, including its opaque sections. Do not invent any replacement.
  const uidSet=new Set();
  const scanIds=node=>{
    for(const [key,prop] of node.props)
      if(prop.kind===6 && prop.size===9)uidSet.add(donor.id(node,key));
    for(const child of node.children)scanIds(child);
  };
  for(const node of nodes)scanIds(node);
  const contains=(hay,needle)=>{
    for(let i=0;i<=hay.length-needle.length;i++)
      if(hay[i]===needle[0] && equal(hay.subarray(i,i+needle.length),needle))return true;
    return false;
  };
  const rawId=id=>Uint8Array.from(id.match(/../g).map(x=>parseInt(x,16)));
  for(const uid of uidSet){
    if(!/^[a-f0-9]{16}$/.test(uid) || contains(target.bytes,rawId(uid)) ||
       contains(target.bytes,new TextEncoder().encode(uid)))
      fail('F6 distinct expérimental : collision UID dans session cible');
  }
  for(const node of nodes){
    const bytes=donor.bytes.subarray(node.start,node.end);
    for(const forbidden of [sampleFirst.id,donorState.chains[0].id])
      if(contains(bytes,rawId(forbidden)) || contains(bytes,new TextEncoder().encode(forbidden)))
        fail('F6 distinct expérimental : dépendance à l’instance/chaîne du donneur');
  }
  const changes=groups.flatMap((group,i)=>[
    {from:group.head,to:group.content,add:compact(group.children.length+1)},
    {from:group.end,to:group.end,add:donor.bytes.subarray(nodes[i].start,nodes[i].end)}
  ]).sort((a,b)=>a.from-b.from||a.to-b.to);
  const parts=[];let pos=0;
  for(const change of changes){
    if(change.from<pos || change.to<change.from)fail('F6 distinct expérimental : éditions chevauchantes');
    parts.push(target.bytes.subarray(pos,change.from),change.add);pos=change.to;
  }
  parts.push(target.bytes.subarray(pos));
  const output=combine(parts);
  rewriteRack2Metadata(output);
  const after=readRack2Project(output);
  if(after.pluginCount!==original.pluginCount+1 ||
     after.chains.length!==original.chains.length ||
     after.totalConnections!==original.totalConnections ||
     after.otherConnections!==original.otherConnections ||
     after.inputCount!==original.inputCount || after.outputCount!==original.outputCount ||
     JSON.stringify(after.connections)!==JSON.stringify(original.connections) ||
     after.chains.find(c=>c.id===targetChainId)?.plugins[0]?.id!==sampleSecond.id ||
     original.chains.some((c,i)=>{
       const next=after.chains[i];
       return next.id!==c.id || next.name!==c.name || next.color!==c.color ||
         next.order!==c.order || next.inputCount!==c.inputCount ||
         next.outputCount!==c.outputCount || next.inputFormat!==c.inputFormat ||
         next.outputFormat!==c.outputFormat ||
         next.plugins.length!==c.plugins.length+(c.id===targetChainId?1:0) ||
         c.plugins.some((p,j)=>p.id!==next.plugins[j].id || p.typeId!==next.plugins[j].typeId);
     }))fail('F6 distinct expérimental : invariants natifs de sortie violés');
  const rescan=new Scan(output),outRoot=rescan.parse();
  sameTree(target,root,rescan,outRoot,new Map(groups.map((g,i)=>[g,names[i]])));
  const out=buildTargets(rescan,outRoot,targetChainId);
  const outGroups=[out.mainOrder,out.mainPlugins,out.snapshotOrder,out.snapshotPlugins];
  for(let i=0;i<4;i++){
    const node=outGroups[i].children.at(-1);
    if(!node || !equal(output.subarray(node.start,node.end),
                         donor.bytes.subarray(nodes[i].start,nodes[i].end)))
      fail('F6 distinct expérimental : état donneur altéré');
  }
  return output;
}

/**
 * DONNEUR-GENERIQUE-01 — native AU evidence, read-only by design.
 *
 * It learns a native FOUR-NODE append from a genuine before/after LP pair;
 * it does NOT recognize products from names or grant insertion rights.
 * A failure means that the pair cannot be certified as an isolated append,
 * not that its plugin is bad or unsupported by LiveProfessor itself.
 */
export function inspectRack2NativeAUAppendEvidence(beforeBytes, afterBytes,
  { reportDifferences = false, snapshotMetadataOnly = false, revealSecondStoredWindow = false } = {}) {
  const a = new Scan(beforeBytes), b = new Scan(afterBytes);
  const ar = a.parse(), br = b.parse();
  const old = readRack2Project(a.bytes), now = readRack2Project(b.bytes);
  if (old.pluginCount + 1 !== now.pluginCount ||
      old.chains.length !== now.chains.length || old.chains.length < 1 ||
      old.chains.length > 64 || old.inputCount !== now.inputCount ||
      old.outputCount !== now.outputCount ||
      old.totalConnections !== now.totalConnections ||
      old.otherConnections !== now.otherConnections ||
      JSON.stringify(old.connections) !== JSON.stringify(now.connections))
    fail('qualification générique : versions, chaînes ou connexions divergentes');
  const index = old.chains.findIndex((chain, i) =>
    now.chains[i]?.plugins.length === chain.plugins.length + 1);
  if (index < 0 || now.chains.some((c, i) => {
    const prev = old.chains[i];
    return c.id !== prev.id || c.name !== prev.name || c.order !== prev.order ||
      c.color !== prev.color || c.inputFormat !== prev.inputFormat ||
      c.outputFormat !== prev.outputFormat || c.inputCount !== prev.inputCount ||
      c.outputCount !== prev.outputCount ||
      c.plugins.length !== prev.plugins.length + (i === index ? 1 : 0) ||
      prev.plugins.some((p, j) => p.id !== c.plugins[j]?.id ||
        p.typeId !== c.plugins[j]?.typeId || p.format !== c.plugins[j]?.format);
  })) fail('qualification générique : modification d’un plugin ou d’une chaîne préexistante');
  const beforeChain = old.chains[index], afterChain = now.chains[index];
  const newPlugin = afterChain.plugins.at(-1);
  if (!newPlugin?.id || !/^[0-9a-f]{16}$/.test(newPlugin.id) ||
      newPlugin.format !== 'AU' ||
      !/^AudioUnit-[^\u0000-\u001f]+$/.test(newPlugin.typeId) ||
      old.chains.some(c => c.plugins.some(p => p.id === newPlugin.id)))
    fail('qualification générique : AU ajouté absent ou identité incohérente');
  if (all(one(ar, 'Chains'), 'Chain').length !== old.chains.length ||
      all(one(br, 'Chains'), 'Chain').length !== old.chains.length ||
      one(ar, 'GlobalSnapshots').children.length !== 2 ||
      one(br, 'GlobalSnapshots').children.length !== 2 ||
      one(ar, 'Plugins').children.length !== 0 ||
      one(br, 'Plugins').children.length !== 0)
    fail('qualification générique : structure globale ou snapshots inconnus');
  const first = buildTargets(a, ar, beforeChain.id);
  const second = buildTargets(b, br, beforeChain.id);
  const oldGroups = [first.mainOrder, first.mainPlugins, first.snapshotOrder, first.snapshotPlugins];
  const nextGroups = [second.mainOrder, second.mainPlugins, second.snapshotOrder, second.snapshotPlugins];
  const names = ['plug', 'Plugin', 'plug', 'Plugin'];
  const uidKeys = ['id', 'pluginUid', 'id', 'PluginId'];
  if (oldGroups.some((g, i) => g.children.length !== (i === 3 ? old.pluginCount : beforeChain.plugins.length)) ||
      nextGroups.some((g, i) => g.children.length !== oldGroups[i].children.length + 1))
    fail('qualification générique : ordre et snapshots non concordants');
  for (let i = 0; i < 4; i++) {
    if (nextGroups[i].children.some(n => n.name !== names[i]))
      fail('qualification générique : nom des nœuds natifs non documenté');
    const newNode = nextGroups[i].children.at(-1);
    if (b.id(newNode, uidKeys[i]) !== newPlugin.id)
      fail('qualification générique : identifiant des quatre représentations incompatible');
  }
  // All other properties/nodes (including routing, other plugins, and
  // global snapshots) must agree byte for byte except LP's documented
  // incidental window, viewset, and global-snapshot metadata changes.
  const additions = new Map(oldGroups.map((g, i) => [g, names[i]]));
  additions.set(first.workspaceViewItems, 'storedViewSetItem');
  additions.set(first.windowViewItems, 'storedViewSetItem');
  const incidental = new Map([
    [first.global, new Set(['GSid', 'GSupdateTime'])],
    [first.workspace, new Set(['WorkspaceId'])],
    [first.window, new Set(['navigatorOpenness'])]
  ]);
  if (revealSecondStoredWindow) {
    for (const group of [first.workspaceViewItems, first.windowViewItems]) {
      const item = group.children[1];
      if (item?.name !== 'storedViewSetItem') fail('deuxième fenêtre native absente');
      incidental.set(item, new Set(['storedViewSetItemWindowHidden']));
    }
  }
  // LP may refresh the *already existing* plugin snapshots when adding a
  // second processor. This is not proof of state equality. We compare the
  // native structure and all other properties; the experimental writer keeps
  // the receiving session's own preexisting plugin states, not these updates.
  const oldStateFields = new Set(snapshotMetadataOnly ? ['uId', 'updateTime'] :
    ['uId', 'updateTime', 'loadedPreset', 'chunkData']);
  for (const chain of snapshotMetadataOnly ? old.chains : [beforeChain]) {
    if (!chain.plugins.length) continue;
    const sections = chain === beforeChain ? first : buildTargets(a, ar, chain.id);
    for (const [i, plugin] of chain.plugins.entries()) {
      const priorMain = sections.mainPlugins.children[i];
      const priorSnapshot = sections.snapshotPlugins.children.find(n => a.id(n, 'PluginId') === plugin.id);
      if (!priorMain || a.id(priorMain, 'pluginUid') !== plugin.id || !priorSnapshot)
        fail('qualification générique : ancien snapshot absent ou incohérent');
      for (const node of [priorMain, priorSnapshot])
        incidental.set(one(one(node, 'Plugin'), 'PluginSnapshot'), oldStateFields);
    }
  }
  const wireNodes = {
    before: one(one(ar, 'WireView'), 'Nodes'),
    after: one(one(br, 'WireView'), 'Nodes')
  };
  const differences = reportDifferences ? [] : null;
  sameTree(a, ar, b, br, additions, incidental, wireNodes, differences);
  const main = pluginChunk(b, nextGroups[1].children.at(-1));
  const snapshot = pluginChunk(b, nextGroups[3].children.at(-1));
  if (main.tag !== newPlugin.id || snapshot.tag !== newPlugin.id ||
      main.type !== newPlugin.typeId || snapshot.type !== newPlugin.typeId ||
      !equal(main.data, snapshot.data))
    fail('qualification générique : chunks AU/snapshot différents');
  const rawId = id => Uint8Array.from(id.match(/../g).map(x => parseInt(x, 16)));
  const contains = (hay, needle) => {
    for (let i = 0; i <= hay.length - needle.length; i++)
      if (hay[i] === needle[0] && equal(hay.subarray(i, i + needle.length), needle)) return true;
    return false;
  };
  const uidSet = new Set();
  const collect = node => {
    for (const [key, prop] of node.props)
      if (prop.kind === 6 && prop.size === 9) uidSet.add(b.id(node, key));
    for (const child of node.children) collect(child);
  };
  const inserted = nextGroups.map(g => g.children.at(-1));
  for (const node of inserted) collect(node);
  for (const uid of uidSet) {
    if (!/^[a-f0-9]{16}$/.test(uid) ||
        contains(a.bytes, rawId(uid)) ||
        contains(a.bytes, new TextEncoder().encode(uid)))
      fail('qualification générique : identifiant préexistant ou collision native');
  }
  const otherIds = [beforeChain.id, ...beforeChain.plugins.map(p => p.id)];
  for (const node of inserted) {
    const data = b.bytes.subarray(node.start, node.end);
    for (const uid of otherIds)
      if (contains(data, rawId(uid)) || contains(data, new TextEncoder().encode(uid)))
        fail('qualification générique : dépendance à la chaîne ou aux plugins antérieurs');
  }
  return Object.freeze({ status: 'native-au-evidence-read-only',
    appVersion: now.appVersion, chainId: beforeChain.id,
    chainName: beforeChain.name, inputFormat: beforeChain.inputFormat,
    outputFormat: beforeChain.outputFormat,
    inputCount: beforeChain.inputCount, outputCount: beforeChain.outputCount,
    previousPluginTypes: Object.freeze(beforeChain.plugins.map(p => p.typeId)),
    insertedPosition: beforeChain.plugins.length,
    pluginName: newPlugin.name, pluginTypeId: newPlugin.typeId,
    pluginId: newPlugin.id, hostFormat: 'AU',
    nativeNodesVerified: 4, opaqueStateVerified: true,
    snapshotStateVerified: true, otherNativeNodesPreserved: true,
    connectionsPreserved: true, referencesToDonorChainAbsent: true,
    nativeWriteAuthorized: false, userLiveProfessorValidation: false,
    ...(differences && { differences:Object.freeze(differences.map(entry => Object.freeze(entry))) })
  });
}

/**
 * EXPERIMENT ONLY: a structural AU transplant, NOT exposed by L-Prep UI.
 * Requires a separately qualified LP before/after pair for every AU identity.
 * This proves preservation/structure but NEVER asserts LP compatibility for
 * arbitrary AU plugins. Product-independent and no synthetic IDs/chunks.
 */
export function experimentGraftQualifiedAU(targetBytes, referenceBeforeBytes,
  donorAfterBytes, targetChainId, evidenceOptions) {
  const evidence = inspectRack2NativeAUAppendEvidence(referenceBeforeBytes, donorAfterBytes, evidenceOptions);
  if (typeof targetChainId !== 'string' || !/^[a-f0-9]{16}$/.test(targetChainId))
    fail('expérience AU : sélection explicite requise');
  const scan = new Scan(targetBytes), donor = new Scan(donorAfterBytes);
  const root = scan.parse(), donorRoot = donor.parse();
  const original = readRack2Project(scan.bytes);
  const selected = original.chains.filter(c => c.id === targetChainId);
  if (original.appVersion !== VERSION || original.chains.length < 1 ||
      original.chains.length > 64 || original.chains.some((c, i) => c.order !== i) ||
      original.pluginCount > 256 || original.totalConnections > 2048 ||
      selected.length !== 1 || selected[0].inputFormat !== evidence.inputFormat ||
      selected[0].outputFormat !== evidence.outputFormat ||
      selected[0].inputCount !== evidence.inputCount ||
      selected[0].outputCount !== evidence.outputCount ||
      selected[0].plugins.length !== evidence.insertedPosition ||
      selected[0].plugins.some((p, i) => p.typeId !== evidence.previousPluginTypes[i]))
    fail('expérience AU : version, chaîne ou traitements antérieurs incompatibles');
  if (all(one(root, 'Chains'), 'Chain').length !== original.chains.length ||
      all(one(one(root, 'GlobalSnapshot'), 'Chains'), 'Chain').length !== original.chains.length ||
      one(root, 'GlobalSnapshots').children.length !== 2 ||
      one(root, 'Plugins').children.length !== 0)
    fail('expérience AU : topologie de snapshots inconnue');
  const ids = [];
  for (const chain of original.chains) {
    const raw = all(one(root, 'Chains'), 'Chain').filter(c =>
      scan.id(one(one(c, 'ChainSettings'), 'ProcessorSettingsContainer'), 'id') === chain.id);
    if (raw.length !== 1 || one(raw[0], 'ChainSnapshotList').children.length !== 0)
      fail('expérience AU : snapshot additionnel ou chaîne native inconnue');
    const sections = buildTargets(scan, root, chain.id);
    if ([sections.mainOrder, sections.mainPlugins, sections.snapshotOrder]
        .some(g => g.children.length !== chain.plugins.length))
      fail('expérience AU : ordre des plugins existants incohérent');
    for (let i = 0; i < chain.plugins.length; i++) {
      const id = chain.plugins[i].id;
      if (!id || scan.id(sections.mainOrder.children[i], 'id') !== id ||
          scan.id(sections.mainPlugins.children[i], 'pluginUid') !== id ||
          scan.id(sections.snapshotOrder.children[i], 'id') !== id)
        fail('expérience AU : identifiant de plugin existant incohérent');
      ids.push(id);
    }
  }
  const dst = buildTargets(scan, root, targetChainId);
  if (dst.snapshotPlugins.children.length !== ids.length ||
      new Set(ids).size !== ids.length ||
      new Set(dst.snapshotPlugins.children.map(n => scan.id(n, 'PluginId'))).size !== ids.length ||
      dst.snapshotPlugins.children.some(n => !ids.includes(scan.id(n, 'PluginId'))))
    fail('expérience AU : instantané global incohérent');
  const sample = buildTargets(donor, donorRoot, evidence.chainId);
  const targetGroups = [dst.mainOrder, dst.mainPlugins, dst.snapshotOrder, dst.snapshotPlugins];
  const from = [sample.mainOrder, sample.mainPlugins, sample.snapshotOrder, sample.snapshotPlugins];
  const names = ['plug', 'Plugin', 'plug', 'Plugin'];
  const idFields = ['id', 'pluginUid', 'id', 'PluginId'];
  const insert = from.map((g, i) => {
    const n = g.children.at(-1);
    if (!n || n.name !== names[i] || donor.id(n, idFields[i]) !== evidence.pluginId)
      fail('expérience AU : donneur natif incohérent');
    return n;
  });
  const contains = (hay, needle) => {
    for (let i = 0; i <= hay.length - needle.length; i++)
      if (hay[i] === needle[0] && equal(hay.subarray(i, i + needle.length), needle)) return true;
    return false;
  };
  const uidSet = new Set();
  const collect = node => {
    for (const [key, prop] of node.props)
      if (prop.kind === 6 && prop.size === 9) uidSet.add(donor.id(node, key));
    for (const child of node.children) collect(child);
  };
  for (const n of insert) collect(n);
  for (const id of uidSet) {
    const bytes = Uint8Array.from(id.match(/../g).map(x => parseInt(x, 16)));
    if (contains(scan.bytes, bytes) || contains(scan.bytes, new TextEncoder().encode(id)))
      fail('expérience AU : collision UID dans la session cible');
  }
  for (const node of insert) {
    const bytes = donor.bytes.subarray(node.start, node.end);
    const donorChain = evidence.chainId;
    if (contains(bytes, Uint8Array.from(donorChain.match(/../g).map(x=>parseInt(x,16)))) ||
        contains(bytes, new TextEncoder().encode(donorChain)))
      fail('expérience AU : dépendance à la chaîne donneuse');
  }
  const changes = targetGroups.flatMap((group, i) => [
    {from: group.head, to: group.content, add: compact(group.children.length + 1)},
    {from: group.end, to: group.end, add: donor.bytes.subarray(insert[i].start, insert[i].end)}
  ]).sort((a, b) => a.from - b.from || a.to - b.to);
  const parts = []; let at = 0;
  for (const change of changes) {
    if (change.from < at || change.to < change.from)
      fail('expérience AU : plages d’écriture chevauchantes');
    parts.push(scan.bytes.subarray(at, change.from), change.add); at = change.to;
  }
  parts.push(scan.bytes.subarray(at));
  const output = combine(parts);
  rewriteRack2Metadata(output);
  const after = readRack2Project(output);
  if (after.pluginCount !== original.pluginCount + 1 ||
      after.chains.length !== original.chains.length ||
      after.inputCount !== original.inputCount || after.outputCount !== original.outputCount ||
      after.totalConnections !== original.totalConnections ||
      after.otherConnections !== original.otherConnections ||
      JSON.stringify(after.connections) !== JSON.stringify(original.connections) ||
      original.chains.some((c, i) => {
        const updated = after.chains[i];
        return updated.id !== c.id || updated.name !== c.name || updated.color !== c.color ||
          updated.order !== c.order || updated.inputFormat !== c.inputFormat ||
          updated.outputFormat !== c.outputFormat ||
          updated.plugins.length !== c.plugins.length + (c.id === targetChainId ? 1 : 0) ||
          c.plugins.some((p, j) => p.id !== updated.plugins[j]?.id ||
            p.typeId !== updated.plugins[j]?.typeId);
      }) || after.chains.find(c => c.id === targetChainId)?.plugins.at(-1)?.id !== evidence.pluginId)
    fail('expérience AU : les invariants de sortie sont violés');
  const resultScan = new Scan(output), outputTree = resultScan.parse();
  sameTree(scan, root, resultScan, outputTree,
    new Map(targetGroups.map((g, i) => [g, names[i]])));
  const resultTarget = buildTargets(resultScan, outputTree, targetChainId);
  const resultGroups = [resultTarget.mainOrder, resultTarget.mainPlugins,
    resultTarget.snapshotOrder, resultTarget.snapshotPlugins];
  for (let i = 0; i < 4; i++) {
    const n = resultGroups[i].children.at(-1);
    if (!n || !equal(output.subarray(n.start, n.end),
         donor.bytes.subarray(insert[i].start, insert[i].end)))
      fail('expérience AU : état binaire du donneur altéré');
  }
  return output;
}
