import assert from 'node:assert/strict';
import test from 'node:test';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';
import { LocalChainPresetStore, createMultiChainPresetFromSession,
  preparePresetInsertion, reviewMultiChainPreset } from '../lprep/lprep-presets.mjs';
import { validateProject } from '../lprep/lprep-project.mjs';
import { loadReferencePatchFixture } from './fixtures/lprep-patch-fixture.mjs';

function localStorageFixture() {
  const values = new Map();
  return {
    get length() { return values.size; },
    key: index => [...values.keys()][index] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
}

async function setup() {
  const project = await loadReferencePatchFixture();
  const session = project.sessions[0];
  session.chainOrder = ['chain:instrus', 'chain:fx', 'chain:bass', 'chain:drum'];
  const bass = session.chains.find(chain => chain.chainId === 'chain:bass');
  bass.metadata.associatedCategory = 'synth-bass';
  const storage = localStorageFixture();
  const controller = new LPrepUIController({ presetStore: new LocalChainPresetStore(storage) });
  assert.equal(controller.openProject(project).status, 'opened');
  const saved = controller.saveActiveChainsAsPreset(['chain:bass', 'chain:instrus'], { name: 'Groupe de test' });
  assert.equal(saved.status, 'created');
  return { project, controller, preset: saved.preset, storage };
}

const leaveAll = preset => new Map(preset.structure.interfaces.map(face => [face.interfaceId, null]));

test('la capture multi-chaînes suit l’ordre visuel et se recharge avec ses liens internes et interfaces', async () => {
  const { project, controller, preset, storage } = await setup();
  const session = project.sessions[0];
  assert.deepEqual(controller.activeSession, session);
  const reloaded = new LPrepUIController({ presetStore: new LocalChainPresetStore(storage) });
  assert.deepEqual(reloaded.presets.list(), [preset]);
  assert.equal(reloaded.openProject(project).status, 'opened');
  const { structure } = reloaded.presets.load(preset.presetId, preset.revision);
  assert.deepEqual(structure.chains.map(chain => chain.chainId), ['chain:instrus', 'chain:bass']);
  assert.deepEqual(structure.chains.map(({ name, color, inputFormat, outputFormat }) =>
    [name, color, inputFormat, outputFormat]), [['INSTRUS', '#6574D8', 'stereo', 'stereo'], ['BASS', '#D8A23C', 'mono', 'mono']]);
  assert.equal(structure.chains[1].associatedCategory, 'synth-bass');
  assert.ok(structure.instances.some(instance => instance.instanceId === 'instance:independent'));
  assert.ok(structure.connections.some(edge => edge.connectionId === 'connection:bass-sidechain'));
  assert.ok(!structure.interfaces.some(face => face.internalPortRef === 'port:bass-out' && face.routingRole === 'sidechain'));
  assert.ok(structure.interfaces.some(face => face.internalPortRef === 'port:bass-in'));
  const serialized = JSON.stringify(structure);
  for (const word of ['externalResourceRef', 'opaqueStateRefs', 'hostBindingRef', 'patchAssignments', 'virtual-input:']) {
    assert.ok(!serialized.includes(word), word);
  }
  assert.equal(controller.saveActiveChainAsPreset('chain:bass').status, 'created');
  assert.deepEqual(reloaded.presets.list().map(item => item.structureVersion), [2, 1]);
});

test('deux applications ajoutent le bloc en fin, restaurent ses liens et protègent toute la session cible', async () => {
  const { project, controller, preset } = await setup();
  const before = structuredClone(controller.project);
  const session = before.sessions[0];
  const face = preset.structure.interfaces.find(item => item.internalPortRef === 'port:bass-in');
  const review = reviewMultiChainPreset(session, preset);
  const option = review.interfaces.find(item => item.interfaceId === face.interfaceId).options.find(item => item.channelNumber === 21);
  const left = leaveAll(preset);
  const connected = new Map(left).set(face.interfaceId, [option.resourceId]);
  const first = controller.previewMultiChainPreset(preset, connected);
  assert.equal(first.status, 'prepared', first.diagnostics?.[0]?.message);
  assert.deepEqual(controller.project, before);
  assert.equal(controller.commit(first.transaction).status, 'committed');
  const second = controller.previewMultiChainPreset(preset, left);
  assert.equal(second.status, 'prepared');
  assert.equal(controller.commit(second.transaction).status, 'committed');

  const target = controller.activeSession;
  assert.deepEqual(target.chainOrder.slice(0, session.chainOrder.length), session.chainOrder);
  assert.deepEqual(target.chainOrder.slice(session.chainOrder.length),
    [...first.insertion.chainIds, ...second.insertion.chainIds]);
  assert.deepEqual(target.chains.slice(session.chains.length).map(chain => chain.name), ['INSTRUS', 'BASS', 'INSTRUS', 'BASS']);
  assert.equal(target.chains.at(-1).metadata.associatedCategory, 'synth-bass');
  const links = target.audioGraph.connections.slice(session.audioGraph.connections.length);
  for (const insertion of [first.insertion, second.insertion]) {
    const [instrusId, bassId] = insertion.chainIds;
    const [instrus, bass] = [instrusId, bassId].map(id => target.chains.find(chain => chain.chainId === id));
    const bassSource = session.chains.find(chain => chain.chainId === 'chain:bass');
    const instance = id => target.pluginInstances.find(item => item.instanceId === id);
    assert.deepEqual(bass.pluginOrder.map(id => instance(id).variantRef), bassSource.pluginOrder.map(id => instance(id).variantRef));
    assert.ok(bass.pluginOrder.every(id => instance(id).opaqueStateRefs.length === 0));
    const linked = links.find(edge => edge.routingRole === 'sidechain' && edge.sourcePortId === bass.mainPath.outputBoundaryPortRef);
    const sidechainPort = target.audioGraph.ports.find(port => port.portId === linked.destinationPortId);
    assert.equal(sidechainPort.direction, 'input');
    assert.ok(instrus.presentationLinks.includes(target.audioGraph.nodes.find(node => node.nodeId === sidechainPort.nodeId).instanceRef));
    assert.deepEqual(linked.channelMap, session.audioGraph.connections.find(edge => edge.connectionId === 'connection:bass-sidechain').channelMap);
    assert.ok(bass.interfaces.some(item => item.direction === 'outgoing' && item.resolutionStatus === 'unresolved'));
    assert.equal(bass.interfaces.some(item => item.internalPortRef === bass.mainPath.inputBoundaryPortRef), insertion === second.insertion);
  }
  assert.equal(target.patchAssignments.at(-1).resourceRefs[0], option.resourceId);
  assert.equal(target.patchAssignments.length, session.patchAssignments.length + 1);
  const ids = [...first.insertion.createdIds, ...second.insertion.createdIds];
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(links.map(edge => edge.connectionId)).size, links.length);
  const original = structuredClone(controller.project);
  const copy = original.sessions[0];
  for (const key of ['chainOrder', 'chains', 'pluginInstances', 'patchAssignments']) copy[key].splice(session[key].length);
  for (const key of ['nodes', 'ports', 'connections']) copy.audioGraph[key].splice(session.audioGraph[key].length);
  assert.deepEqual(original, before);
  assert.deepEqual(validateProject(controller.project).filter(issue => issue.severity === 'error'), []);
  assert.equal(controller.undo().status, 'undone');
  assert.equal(controller.undo().status, 'undone');
  assert.deepEqual(controller.project, before);
  assert.deepEqual(project, before);
});

test('un choix absent, incompatible ou devenu périmé refuse tout le lot', async () => {
  const { controller, preset } = await setup();
  const before = structuredClone(controller.project);
  const input = preset.structure.interfaces.find(face => face.internalPortRef === 'port:bass-in');
  const output = preset.structure.interfaces.find(face => face.internalPortRef === 'port:bass-out' && face.routingRole === 'main');
  assert.ok(input && output);
  const sessionId = controller.activeSessionId;
  const binding = leaveAll(preset).set(input.interfaceId, [`${sessionId}/virtual-input:21`]);
  for (const invalid of [new Map(), new Map(binding).set(output.interfaceId, [`${sessionId}/virtual-output:31`]),
    new Map(binding).set(output.interfaceId, [`${sessionId}/virtual-input:21`]),
    new Map(binding).set(output.interfaceId, []),
    new Map(binding).set(output.interfaceId, [`${sessionId}/virtual-output:999`])]) {
    assert.equal(controller.previewMultiChainPreset(preset, invalid).status, 'invalid');
    assert.deepEqual(controller.project, before);
  }
  assert.equal(controller.insertPreset(preset.presetId, preset.revision).status, 'invalid');
  assert.equal(preparePresetInsertion(before, sessionId, preset, { bindings: binding, idFactory: () => 'collision' }).status, 'invalid');
  assert.equal(createMultiChainPresetFromSession(controller.activeSession, ['chain:bass', 'chain:missing']).status, 'invalid');

  const preview = controller.previewMultiChainPreset(preset, binding);
  assert.equal(preview.status, 'prepared');
  assert.deepEqual(controller.project, before);
  assert.equal(controller.createChain({ name: 'KICK témoin' }).status, 'committed');
  const afterChange = structuredClone(controller.project);
  assert.equal(controller.commit(preview.transaction).status, 'conflict');
  assert.deepEqual(controller.project, afterChange);
});

test('une interface stéréo exige une ressource explicite par voie et les interfaces libres restent dans un nouveau modèle', async () => {
  const { controller } = await setup();
  const saved = controller.saveActiveChainsAsPreset(['chain:drum', 'chain:bass']);
  assert.equal(saved.status, 'created');
  const { preset } = saved;
  const stereo = preset.structure.interfaces.find(face => face.internalPortRef === 'port:drum-a-in');
  assert.deepEqual(stereo.lanes, [1, 2]);
  const choices = leaveAll(preset);
  const input = channel => `${controller.activeSessionId}/virtual-input:${channel}`;
  assert.equal(controller.previewMultiChainPreset(preset, new Map(choices).set(stereo.interfaceId, [input(21)])).status, 'invalid');
  choices.set(stereo.interfaceId, [input(21), input(22)]);
  const plan = controller.previewMultiChainPreset(preset, choices);
  assert.equal(plan.status, 'prepared', plan.diagnostics?.[0]?.message);
  assert.deepEqual(plan.insertion.routes[preset.structure.interfaces.indexOf(stereo)], [{ lane: 1, channel: 21 }, { lane: 2, channel: 22 }]);
  assert.equal(controller.commit(plan.transaction).status, 'committed');
  const resaved = controller.saveActiveChainsAsPreset(plan.insertion.chainIds);
  assert.equal(resaved.status, 'created', resaved.diagnostics?.[0]?.message);
  assert.equal(resaved.preset.structure.interfaces.length, preset.structure.interfaces.length + 1);
  assert.ok(resaved.preset.structure.interfaces.some(face => face.routingRole === 'secondary' && face.direction === 'outgoing'));
  assert.ok(!JSON.stringify(resaved.preset.structure).includes(input(21)));
});
