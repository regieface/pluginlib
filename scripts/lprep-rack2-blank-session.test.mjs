import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { sha256Rack2 } from '../lprep/lprep-rack2-donor-vault.mjs';
import { Rack2Workspace } from '../lprep/lprep-rack2-workspace.mjs';

test('la base embarquée est qualifiée, vierge et réversible après le premier Insert', async () => {
  const base = new Uint8Array(await readFile(new URL('../lprep/assets/session-vierge.rack2', import.meta.url)));
  const app = await readFile(new URL('../lprep/app.mjs', import.meta.url), 'utf8');
  assert.ok(app.includes(await sha256Rack2(base)));
  for (const [format, input, output] of [
    ['mono', 'mono', 'mono'],
    ['stereo', 'stereo', 'stereo'],
    ['mono-stereo', 'mono', 'stereo']
  ]) {
    const workspace = new Rack2Workspace(base, 'Session.rack2');
    assert.deepEqual(workspace.toRack2Copy(), base);
    assert.equal(workspace.summary.inputCount, 32);
    assert.equal(workspace.summary.outputCount, 32);
    assert.equal(workspace.chains.length, 0);
    const id = workspace.addEmptyChain('Premier Insert', format);
    const reopened = new Rack2Workspace(workspace.toRack2Copy(), 'Copie.rack2');
    assert.equal(reopened.chains.length, 1);
    assert.equal(reopened.chains[0].id, id);
    assert.equal(reopened.chains[0].inputFormat, input);
    assert.equal(reopened.chains[0].outputFormat, output);
    assert.equal(reopened.summary.pluginCount, 0);
    assert.deepEqual(reopened.connections, []);
    reopened.removeEmptyChain(id);
    assert.deepEqual(reopened.toRack2Copy(), base);
  }
});

test('la création native refuse séparément FX, Monitoring, preset et DLY', async () => {
  const base = new Uint8Array(await readFile(new URL('../lprep/assets/session-vierge.rack2', import.meta.url)));
  const valid = { role:'insert', name:'INSERT', inputFormat:'mono', outputFormat:'mono',
    color:'#6574d8', presetRef:null, dlNumber:null };
  for (const row of [
    {...valid, role:'fx'},
    {...valid, role:'monitoring'},
    {...valid, presetRef:{presetId:'preset:test', revision:1}},
    {...valid, dlNumber:1}
  ]) {
    const workspace = new Rack2Workspace(base, 'Session.rack2');
    assert.throws(() => workspace.previewEmptyChainBatch([row]), /seuls les Inserts vides/);
    assert.deepEqual(workspace.toRack2Copy(), base);
  }
  const workspace = new Rack2Workspace(base, 'Session.rack2');
  const plan = workspace.previewEmptyChainBatch([
    valid,
    {...valid, name:'INSERT STÉRÉO', inputFormat:'stereo', outputFormat:'stereo'},
    {...valid, name:'INSERT 1 VERS 2', outputFormat:'stereo'}
  ]);
  assert.equal(plan.rows.filter(row => row.added).length, 3);
  assert.deepEqual(workspace.toRack2Copy(), base);
});

test('le premier Patch est atomique et limité au trajet Virtual In 1 → Insert mono → Virtual Out 1', async () => {
  const base = new Uint8Array(await readFile(new URL('../lprep/assets/session-vierge.rack2', import.meta.url)));
  const workspace = new Rack2Workspace(base, 'Session.rack2');
  const chainId = workspace.addEmptyChain('Premier Insert', 'mono');
  const before = workspace.toRack2Copy();
  const edits = ['input', 'output'].map(direction => ({ chainId, direction, lane: 1, channel: 1 }));
  assert.throws(() => workspace.previewEmptyInsertHardwarePatch(edits.map(edit => ({...edit, channel:21}))), /uniquement/);
  assert.throws(() => workspace.previewEmptyInsertHardwarePatch(edits.slice(0, 1)), /uniquement/);
  assert.throws(() => workspace.previewEmptyInsertHardwarePatch([...edits, edits[0]]), /un choix par voie/);
  assert.deepEqual(workspace.toRack2Copy(), before);
  const plan = workspace.previewEmptyInsertHardwarePatch(edits);
  assert.deepEqual(workspace.toRack2Copy(), before);
  plan.apply();
  const reopened = new Rack2Workspace(workspace.toRack2Copy(), 'Copie.rack2');
  assert.deepEqual(reopened.chains[0].inputs, [1]);
  assert.deepEqual(reopened.chains[0].outputs, [1]);
  assert.throws(() => plan.apply(), /Recalcule/);
  assert.throws(() => workspace.previewEmptyInsertHardwarePatch(edits), /entièrement non patchés/);
  for (const format of ['stereo','mono-stereo']) {
    const nonMono = new Rack2Workspace(base, 'Session.rack2');
    const id = nonMono.addEmptyChain('Insert non qualifié', format);
    assert.throws(() => nonMono.previewEmptyInsertHardwarePatch(edits.map(edit => ({...edit, chainId:id}))), /non attesté/);
    assert.deepEqual(nonMono.connections, []);
  }
});

test('le parcours V1 compose le premier mono puis les Inserts 2→2 et 1→2 sans extrapoler leur premier Patch', async () => {
  const base = new Uint8Array(await readFile(new URL('../lprep/assets/session-vierge.rack2', import.meta.url)));
  const workspace = new Rack2Workspace(base, 'Session.rack2');
  const mono = workspace.addEmptyChain('INSERT MONO', 'mono');
  workspace.previewEmptyInsertHardwarePatch([
    { chainId: mono, direction: 'input', lane: 1, channel: 1 },
    { chainId: mono, direction: 'output', lane: 1, channel: 1 }
  ]).apply();

  const stereo = workspace.addEmptyChain('INSERT STEREO', 'stereo');
  const monoStereo = workspace.addEmptyChain('INSERT MONO STEREO', 'mono-stereo');
  const following = [
    { chainId: stereo, direction: 'input', lane: 1, channel: 2 },
    { chainId: stereo, direction: 'input', lane: 2, channel: 3 },
    { chainId: stereo, direction: 'output', lane: 1, channel: 2 },
    { chainId: stereo, direction: 'output', lane: 2, channel: 3 },
    { chainId: monoStereo, direction: 'input', lane: 1, channel: 4 },
    { chainId: monoStereo, direction: 'output', lane: 1, channel: 4 },
    { chainId: monoStereo, direction: 'output', lane: 2, channel: 5 }
  ];
  const beforeFollowingPatch = workspace.toRack2Copy();
  const plan = workspace.previewEmptyInsertHardwarePatch(following);
  assert.deepEqual(workspace.toRack2Copy(), beforeFollowingPatch);
  plan.apply();

  const reopened = new Rack2Workspace(workspace.toRack2Copy(), 'Copie.rack2');
  assert.deepEqual(reopened.chains.map(chain => ({
    name: chain.name,
    format: `${chain.inputFormat}/${chain.outputFormat}`,
    inputs: chain.inputs,
    outputs: chain.outputs
  })), [
    { name: 'INSERT MONO', format: 'mono/mono', inputs: [1], outputs: [1] },
    { name: 'INSERT STEREO', format: 'stereo/stereo', inputs: [2, 3], outputs: [2, 3] },
    { name: 'INSERT MONO STEREO', format: 'mono/stereo', inputs: [4], outputs: [4, 5] }
  ]);
  assert.equal(reopened.connections.length, 9);
  assert.equal(reopened.summary.pluginCount, 0);

  for (const edit of [...following].reverse())
    reopened.setHardwareLaneConnections(edit.chainId, edit.direction, edit.lane, []);
  reopened.setHardwareLaneConnections(mono, 'output', 1, []);
  reopened.setHardwareLaneConnections(mono, 'input', 1, []);
  reopened.removeEmptyChain(monoStereo);
  reopened.removeEmptyChain(stereo);
  reopened.removeEmptyChain(mono);
  assert.deepEqual(reopened.toRack2Copy(), base);
});
