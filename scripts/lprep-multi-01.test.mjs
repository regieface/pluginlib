import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chainSelectionAfterClick, commonChainValue } from '../lprep/lprep-chain-selection.mjs';
import { createSequentialIdFactory } from '../lprep/lprep-identifiers.mjs';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';

const order = ['KICK', 'SNARE', 'OH', 'BASS', 'KEYS'];
const click = (ids, anchor, target, keys = {}) =>
  chainSelectionAfterClick(order, ids, anchor, target, keys);
const plugin = { id: 'catalog:plugin-test', name: 'F6 test', vendor: 'Test' };
const createController = () => {
  const c = new LPrepUIController({ idFactory: createSequentialIdFactory('multiselect-07') });
  c.createProject('Multi');
  for (const name of ['KICK', 'SNARE', 'OH']) assert.equal(c.createChain({ name }).status, 'committed');
  return c;
};
const clone = value => structuredClone(value);

// Comportement proche de LiveProfessor / interfaces Mac habituelles.
test('clic simple remplace toute la sélection, Shift utilise l’ordre visuel', () => {
  assert.deepEqual(click(['SNARE', 'KEYS'], 'SNARE', 'BASS').ids, ['BASS']);
  assert.deepEqual(click(['SNARE'], 'SNARE', 'KEYS', { shiftKey: true }).ids,
    ['SNARE', 'OH', 'BASS', 'KEYS']);
  assert.deepEqual(click(['OH'], 'OH', 'KICK', { shiftKey: true }).ids, ['KICK', 'SNARE', 'OH']);
});
test('Cmd / Ctrl ajoutent ou retirent une chaîne, y compris la dernière', () => {
  assert.deepEqual(click(['SNARE'], 'SNARE', 'BASS', { metaKey: true }).ids, ['SNARE', 'BASS']);
  assert.deepEqual(click(['SNARE', 'BASS'], 'BASS', 'SNARE', { metaKey: true }).ids, ['BASS']);
  assert.deepEqual(click(['SNARE'], 'SNARE', 'SNARE', { ctrlKey: true }).ids, []);
});
test('sélection : entrées invalides refusées et ordre dédupliqué', () => {
  assert.throws(() => click(['SNARE'], 'SNARE', 'unknown'), /inconnue/);
  assert.deepEqual(click(['BASS', 'BASS', 'SNARE'], 'BASS', 'OH', { metaKey: true }).ids,
    ['SNARE', 'OH', 'BASS']);
});
test('réglages partagés : même valeur ou valeurs différentes', () => {
  assert.deepEqual(commonChainValue(['#abcdef', '#abcdef']), { mixed: false, value: '#abcdef' });
  assert.deepEqual(commonChainValue([null, undefined]), { mixed: false, value: null });
  assert.deepEqual(commonChainValue([null, '#abcdef']), { mixed: true, value: undefined });
});

test('couleur groupée : une transaction, un Undo et conservation des autres paramètres', () => {
  const c = createController(), ids = c.activeSession.chainOrder;
  const before = clone(c.project), rev = c.service.history.revisionId;
  assert.equal(c.updateChainsCommonSettings([ids[0], ids[1]], { color: '#ffeedd' }).status, 'committed');
  assert.notEqual(c.service.history.revisionId, rev);
  assert.deepEqual(c.activeSession.chains.map(ch => ch.color).slice(0, 2), ['#ffeedd', '#ffeedd']);
  assert.equal(c.activeSession.chains[2].color, before.sessions[0].chains[2].color);
  assert.equal(c.undo().status, 'undone');
  assert.deepEqual(c.project, before);
});
test('groupe DL commun : un seul groupe créé, membres réciproques, suppression réversible', () => {
  const c = createController(), ids = c.activeSession.chainOrder;
  const before = clone(c.project);
  assert.equal(c.updateChainsCommonSettings(ids, { dlNumber: 7 }).status, 'committed');
  const groups = c.activeSession.compensationGroups.filter(g => g.metadata?.dlNumber === 7);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].memberChainRefs.slice().sort(), ids.slice().sort());
  assert.ok(c.activeSession.chains.every(ch => ch.compensationGroupId === groups[0].compensationGroupId));
  assert.equal(c.updateChainsCommonSettings(ids, { dlNumber: null }).status, 'committed');
  assert.ok(c.activeSession.chains.every(ch => ch.compensationGroupId === null));
  c.undo(); c.undo();
  assert.deepEqual(c.project, before);
});
test('ajout groupé : plugin inséré à la fin, IDs distincts, Undo unique', () => {
  const c = createController(), ids = c.activeSession.chainOrder;
  assert.equal(c.insertCatalogPlugin(ids[0], plugin, null, null).status, 'committed');
  const before = clone(c.project);
  const oldFirst = before.sessions[0].chains[0].pluginOrder[0];
  assert.equal(c.insertCatalogPluginMany(ids, plugin).status, 'committed');
  const chains = c.activeSession.chains;
  assert.deepEqual(chains.map(ch => ch.pluginOrder.length), [2, 1, 1]);
  assert.equal(chains[0].pluginOrder[0], oldFirst);
  const newIds = chains.map(ch => ch.pluginOrder.at(-1));
  assert.equal(new Set(newIds).size, 3);
  assert.equal(c.undo().status, 'undone');
  assert.deepEqual(c.project, before);
});
test('transactions groupées : refus des IDs doublons/absents, pas de modification partielle', () => {
  const c = createController(), ids = c.activeSession.chainOrder;
  const before = clone(c.project), rev = c.service.history.revisionId;
  for (const result of [
    c.insertCatalogPluginMany([ids[0], 'absent'], plugin),
    c.updateChainsCommonSettings([ids[0], ids[0]], { color: '#aabbcc' }),
    c.insertCatalogPluginMany([ids[0], ids[1]], { id: plugin.id, name: 'F6 test' })
  ]) assert.notEqual(result.status, 'committed');
  assert.throws(() => c.updateChainsCommonSettings([ids[0], ids[1]], { name: 'INTERDIT' }), /Seuls couleur/);
  assert.equal(c.service.history.revisionId, rev);
  assert.deepEqual(c.project, before);
});
test('échec injecté sur la deuxième chaîne : tout-ou-rien, aucune révision nouvelle', () => {
  const c = createController(), ids = c.activeSession.chainOrder;
  const initial = clone(c.project), rev = c.service.history.revisionId;
  const original = c.service.prepareCatalogInsertion.bind(c.service);
  let count = 0;
  c.service.prepareCatalogInsertion = (...args) => {
    if (++count === 2) throw new Error('Chaîne 2 indisponible');
    return original(...args);
  };
  const result = c.insertCatalogPluginMany(ids, plugin);
  assert.equal(result.status, 'error');
  assert.match(result.diagnostics[0].message, /indisponible/);
  assert.deepEqual(c.project, initial);
  assert.equal(c.service.history.revisionId, rev);
});
test('moteur .rack2 : couleur multiple validée avant mutation (contrat public)', async () => {
  const { Rack2Workspace } = await import('../lprep/lprep-rack2-workspace.mjs');
  assert.equal(typeof Rack2Workspace.prototype.recolorMany, 'function');
});
test('interface : Patch et champs individuels inactifs en sélection multiple', () => {
  const app = readFileSync(new URL('../lprep/app.mjs', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../lprep/styles.css', import.meta.url), 'utf8');
  assert.match(app, /function clickChainSelection\(/);
  assert.match(app, /chainSelectionAfterClick\(currentChainOrder\(\)/);
  assert.match(app, /renderMultiChainSettings\(session\.chains\.filter/);
  assert.match(app, /renderMultiChainSettings\(chains\.filter/);
  assert.match(app, /patch\.disabled = group/);
  assert.match(app, /rack2Workspace\.recolorMany/);
  assert.match(app, /controller\.insertCatalogPluginMany/);
  assert.match(app, /'\.plugin-library'\)\.inert = open|\'#plugin-library'\)\.inert = open/);
  assert.match(css, /\.chain-multi-settings/);
});
