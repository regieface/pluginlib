import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nativeLaneResetStatus, nativeChoiceUsedElsewhere } from '../lprep/lprep-rack2-selector.mjs';
const IN = '0100000000000000';
const OUT = '0200000000000000';
const chains = [
  { id: 'kick', inputCount: 1, outputCount: 1 },
  { id: 'oh', inputCount: 2, outputCount: 2 },
  { id: 'bass', inputCount: 1, outputCount: 1 }
];
const edge = (fromId, fromChannel, toId, toChannel) => ({ fromId, fromChannel, toId, toChannel });
const edges = [edge(IN, 1, 'kick', 1), edge(IN, 2, 'oh', 1), edge(IN, 3, 'oh', 2),
  edge('kick', 1, OUT, 1), edge('kick', 1, 'oh', 2), edge('oh', 1, OUT, 2),
  edge('oh', 2, OUT, 3), edge('bass', 1, OUT, 1)];
const plan = (chainId, direction, lane, connections = edges, outputCount = 32) =>
  nativeLaneResetStatus({ chainId, direction, lane, chains, connections, outputCount });

test('UX09: reset IN cible uniquement son canal et accepte les liens connus', () => {
  assert.deepEqual(plan('oh', 'input', 2), { ok: true, hasConnections: true, reason: '' });
  assert.equal(plan('oh', 'input', 1).hasConnections, true);
  assert.equal(plan('bass', 'input', 1, []).hasConnections, false);
});
test('UX09: reset OUT avec une liaison mixte vers materiel et autre chaine', () => {
  assert.deepEqual(plan('kick', 'output', 1), { ok: true, hasConnections: true, reason: '' });
  assert.equal(plan('oh', 'output', 2).ok, true);
});
test('UX09: protections sur directions, ports, chaînes et liaisons inconnues', () => {
  assert.equal(plan('kick', 'sidechain', 1).ok, false);
  assert.equal(plan('kick', 'output', 2).ok, false);
  assert.equal(plan('missing', 'input', 1).ok, false);
  assert.equal(plan('kick', 'input', Number.NaN).ok, false);
  assert.match(plan('kick', 'input', 1, [edge('unknown', 1, 'kick', 1)]).reason, /inconnue/);
  assert.equal(plan('kick', 'input', 1, [edge('kick', 1, 'kick', 1)]).ok, false);
});
test('UX09: sorties 31/32 protegees en sortie quand 32 canaux', () => {
  assert.equal(plan('kick', 'output', 1, [edge('kick', 1, OUT, 31)]).ok, false);
  assert.equal(plan('kick', 'output', 1, [edge('kick', 1, OUT, 32)]).ok, false);
  assert.equal(plan('kick', 'output', 1, [edge('kick', 1, OUT, 31)], 24).ok, true);
});
test('UX09: ressource utilisee ailleurs detectee, mais pas le canal courant', () => {
  assert.equal(nativeChoiceUsedElsewhere({ direction: 'input', chainId: 'kick', lane: 1,
    resourceId: IN, channel: 1, connections: edges }), false);
  assert.equal(nativeChoiceUsedElsewhere({ direction: 'output', chainId: 'kick', lane: 1,
    resourceId: OUT, channel: 1, connections: edges }), true); // BASS also uses OUT01
  assert.equal(nativeChoiceUsedElsewhere({ direction: 'input', chainId: 'oh', lane: 1,
    resourceId: 'kick', channel: 1, connections: edges }), true); // KICK feeds OH02
  assert.equal(nativeChoiceUsedElsewhere({ direction: 'output', chainId: 'oh', lane: 2,
    resourceId: OUT, channel: 3, connections: edges }), false);
});
test('UX09: connexion de source partagee reste disponible et signalee', () => {
  const used = [...edges, edge(IN, 1, 'oh', 1)];
  assert.equal(nativeChoiceUsedElsewhere({ direction: 'input', chainId: 'kick', lane: 1,
    resourceId: IN, channel: 1, connections: used }), true);
  assert.equal(plan('kick', 'input', 1, used).ok, true);
});
test('UX09b: sorties de chaînes vers matériel seulement = pas de surlignage', () => {
  const routes = [edge('bass', 1, OUT, 4), edge('oh', 1, OUT, 2), edge('oh', 2, OUT, 3)];
  for (const [id, channel] of [['bass', 1], ['oh', 1], ['oh', 2]]) {
    assert.equal(nativeChoiceUsedElsewhere({ direction: 'input', chainId: 'kick', lane: 1,
      resourceId: id, channel, connections: routes, chains }), false);
  }
});
test('UX09b: vraie liaison entre chaînes signalée, même avec sortie matérielle', () => {
  const routes = [edge('bass', 1, OUT, 4), edge('bass', 1, 'oh', 2)];
  assert.equal(nativeChoiceUsedElsewhere({ direction: 'input', chainId: 'kick', lane: 1,
    resourceId: 'bass', channel: 1, connections: routes, chains }), true);
  assert.equal(nativeChoiceUsedElsewhere({ direction: 'input', chainId: 'oh', lane: 2,
    resourceId: 'bass', channel: 1, connections: routes, chains }), false);
});
test('UX09b: destinations inconnues ne déclenchent pas de surlignage et matériel reste inchangé', () => {
  const unknown = [edge('bass', 1, 'unknown', 1)];
  assert.equal(nativeChoiceUsedElsewhere({ direction: 'input', chainId: 'kick', lane: 1,
    resourceId: 'bass', channel: 1, connections: unknown, chains }), false);
  const shared = [edge(IN, 1, 'kick', 1), edge(IN, 1, 'bass', 1),
    edge('kick', 1, OUT, 1), edge('bass', 1, OUT, 1)];
  assert.equal(nativeChoiceUsedElsewhere({ direction: 'input', chainId: 'oh', lane: 1,
    resourceId: IN, channel: 1, connections: shared, chains }), true);
  assert.equal(nativeChoiceUsedElsewhere({ direction: 'output', chainId: 'kick', lane: 1,
    resourceId: OUT, channel: 1, connections: shared, chains }), true);
  assert.equal(nativeChoiceUsedElsewhere({ direction: 'output', chainId: 'oh', lane: 1,
    resourceId: 'kick', channel: 1, connections: [edge(IN, 1, 'kick', 1)], chains }), true);
});
test('UX09: les deux vues natives utilisent le même raccourci sans dialogue', () => {
  const app = readFileSync(new URL('../lprep/app.mjs', import.meta.url), 'utf8');
  assert.match(app, /function handleNativePatchSlotClick\(chain, button, event\)/);
  assert.match(app, /if \(!event\.altKey\) \{[\s\S]*?emptyHardwarePatchTargets\.some[\s\S]*?openNativePatchEditor\(chain, button\);/);
  assert.match(app, /setNativeLaneConnections\(chain\.chainId, direction, lane, \[\]\)/);
  assert.match(app, /if \(rack2Workspace\) bindNativePatchSlots\(body, chain\)/);
  assert.match(app, /bindNativePatchSlots\(patchRoot, nativeRow\.chain\)/);
  assert.match(app, /nativeChoiceUsedElsewhere\(/);
  assert.match(app, /connections: rack2Workspace\.connections,\s*chains: rack2Workspace\.chains/);
  assert.match(app, /control\.classList\.toggle\('rack2-native-choice-used', usedElsewhere\)/);
  assert.match(app, /nativeText\('span', 'rack2-native-peer-name', option\.peerName\)/);
});
test('UX09: boutons des autres chaines sur deux lignes et sans troncature', () => {
  const css = readFileSync(new URL('../lprep/styles.css', import.meta.url), 'utf8');
  const section = css.split('/* UX-09: chain names')[1].split('/* MULTI-01')[0];
  assert.match(section, /grid-column: span 2/);
  assert.match(section, /white-space: normal/);
  assert.match(section, /overflow-wrap: anywhere/);
  assert.match(section, /rack2-native-choice-used\[aria-pressed="false"\]/);
  assert.doesNotMatch(section, /text-overflow: ellipsis/);
});
