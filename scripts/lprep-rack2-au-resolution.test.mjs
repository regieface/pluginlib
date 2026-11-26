import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Rack2Workspace } from '../lprep/lprep-rack2-workspace.mjs';
import { LocalRack2DonorVault, prepareDonorRecord } from '../lprep/lprep-rack2-donor-vault.mjs';
import { attestValidatedAUPair } from '../lprep/lprep-rack2-au-attested.mjs';
import { resolveRack2AUOccurrences } from '../lprep/lprep-rack2-au-resolution.mjs';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';

const downloads = process.env.LPREP_F6_APPEND_FIXTURES;
const recipes = process.env.LPREP_ROUTED_AU_FIXTURES;
const product = { id:'valhalla-dsp--valhalla-freq-echo', name:'Valhalla Freq Echo', vendor:'Valhalla DSP' };

async function witnesses() {
  const definitions = [
    [downloads,'NOUVELLE-SESSION-KICK','new kick test'],
    [downloads,'AVANT','APRÈS'],
    [recipes,'AU-STEREO-3AU-AVANT','AU-STEREO-3AU-ETAPE1']
  ];
  return Promise.all(definitions.map(async ([root,before,after]) => {
    const pair = await Promise.all([before,after].map(name => readFile(join(root,name+'.rack2'))));
    const proof = await attestValidatedAUPair(...pair);
    return prepareDonorRecord(...pair, product, {
      chainId:'0336487900000000', chainName:'Témoin', pluginTypeId:proof.pluginTypeId, pluginName:product.name,
      hostFormat:'AU'
    });
  }));
}

function localOptions(records, canUse = () => true) {
  const vault = new LocalRack2DonorVault({});
  const request = result => {
    const value = { result };
    queueMicrotask(() => value.onsuccess?.());
    return value;
  };
  vault.run = async (_mode, operation) => operation({
    getAll:() => request(records),
    get:id => request(records.find(record => record.id === id))
  });
  return { vault, approvalVault:{ list:async () => [] }, canUse };
}

test('les résultats différents bloquent et les résultats équivalents ont une priorité stable', async () => {
  const records = ['z','a'].map(id => ({ id, productId:product.id, hostFormat:'AU', pluginTypeId:'native:au' }));
  const choices = [];
  const options = {
    vault:{
      listReusableForSource:async () => ({ records, attestedAUIds:[] }),
      assertUnchangedGroup:async selected => choices.push(selected[0].id)
    },
    approvalVault:{ list:async () => [] }, eligible:() => true,
    legacy:(_bytes, chainId, record) => ({ bytes:Uint8Array.of(1), chainId,
      pluginTypeId:record.pluginTypeId, hostFormat:'AU' })
  };
  const requests = [{ chainId:'chain:test', productId:product.id, name:product.name }];
  const plan = await resolveRack2AUOccurrences(Uint8Array.of(0),requests,options);
  await plan.revalidate();
  assert.deepEqual(choices,['a']);
  const legacy = (...args) => ({ ...options.legacy(...args), bytes:Uint8Array.of(args[2].id === 'a' ? 1 : 2) });
  await assert.rejects(resolveRack2AUOccurrences(Uint8Array.of(0),requests,{ ...options,legacy }),/résultats différents/);
});

test('bibliothèque : aperçu unitaire, annulation, archive disparue et occurrence répétée', {skip:!downloads||!recipes}, async () => {
  const records = await witnesses();
  const workspace = new Rack2Workspace(await readFile(join(downloads,'APRES-F6-STEREO-OH.rack2')),'AUDIT.rack2');
  const a = workspace.addEmptyChain('A','mono'), b = workspace.addEmptyChain('B','mono');
  workspace.previewEmptyInsertHardwarePatch([a,b].flatMap(chainId => ['input','output'].map(direction =>
    ({chainId,direction,lane:1,channel:21})))).apply();
  const occurrence = chainId => ({ chainId,productId:product.id,name:product.name });
  const before = workspace.toRack2Copy();
  let active = true;
  const options = localOptions(records,() => active);
  const abandoned = await workspace.previewAutomaticAU([occurrence(a)],options);
  active = false;
  await assert.rejects(abandoned.apply(),/périmé/);
  active = true;
  assert.deepEqual(workspace.toRack2Copy(),before);
  await assert.rejects(workspace.previewAutomaticAU([occurrence(a),occurrence(b)],options),/aucune insertion vérifiée/);
  assert.deepEqual(workspace.toRack2Copy(),before);
  const preview = await workspace.previewAutomaticAU([occurrence(a)],options);
  const [removed] = records.splice(0,1);
  await assert.rejects(preview.apply(),/plus disponible/);
  assert.deepEqual(workspace.toRack2Copy(),before);
  records.unshift(removed);
  await preview.apply();
  assert.deepEqual(workspace.chains.find(chain => chain.id === a).plugins.map(plugin => plugin.id),['7b78640200000000']);
  assert.equal(workspace.chains.find(chain => chain.id === b).plugins.length,0);
  const accepted = workspace.toRack2Copy();
  const nativeMono = records.find(record => record.sourceHash.startsWith('a7f752bd'));
  await assert.rejects(workspace.insertAttestedNativeAU(nativeMono.sourceBytes,nativeMono.donorBytes,b),/collision UID/);
  await assert.rejects(workspace.previewAutomaticAU([occurrence(b)],options),/aucune insertion vérifiée/);
  assert.deepEqual(workspace.toRack2Copy(),accepted);
});

test('modèle : résolution successive mono, stéréo et deuxième stéréo sur une seule copie', {skip:!downloads||!recipes}, async () => {
  const controller = new LPrepUIController();
  controller.createProject('AU');
  for (const [name,format,count] of [['KICK','mono',1],['LEAD','stereo',2]]) {
    const created = controller.createChain({name,inputFormat:format,outputFormat:format,color:'#123456'});
    assert.equal(created.status,'committed');
    const { sessionId, chains } = controller.activeSession;
    const target = chains.find(chain => chain.name === name);
    for (let index=0;index<count;index++)
      assert.equal(controller.appendCatalogPlugin(target.chainId,product).status,'committed');
    const updated = controller.activeSession.chains.find(chain => chain.chainId === target.chainId);
    for (const [direction,portId] of [['input',updated.mainPath.inputBoundaryPortRef],['output',updated.mainPath.outputBoundaryPortRef]]) {
      for (let lane=1;lane<=count;lane++)
        assert.equal(controller.editPatch(target.chainId,{direction,portId,lane},
          {kind:'virtual',id:`${sessionId}/virtual-${direction}:${20+lane}`}).status,'committed');
    }
  }
  for (const [name, format] of [['KICK LIEN','mono'],['LEAD LIEN','stereo']])
    assert.equal(controller.createChain({name,inputFormat:format,outputFormat:format,color:'#654321'}).status,'committed');
  const source = controller.activeSession.chains.find(chain => chain.name === 'KICK LIEN');
  const target = controller.activeSession.chains.find(chain => chain.name === 'LEAD LIEN');
  assert.equal(controller.editPatch(source.chainId,
    {direction:'output',portId:source.mainPath.outputBoundaryPortRef,lane:1},
    {kind:'chain',id:target.chainId,lane:1}).status,'committed');
  const { preset } = controller.saveActiveChainsAsPreset(controller.activeSession.chainOrder);
  const bindings = new Map(preset.structure.interfaces.map(face => [face.interfaceId,face.lanes.map(lane=>String(20+lane))]));
  const workspace = new Rack2Workspace(await readFile(join(downloads,'APRES-F6-STEREO-OH.rack2')),'AUDIT.rack2');
  const existing = workspace.chains;
  const initialLinks = workspace.connections;
  const before = workspace.toRack2Copy();
  const records = await witnesses();
  const plan = await workspace.previewAutomaticAU([],localOptions(records),{preset,bindings});
  assert.deepEqual(workspace.toRack2Copy(),before);
  assert.deepEqual(plan.operations.map(operation=>operation.chainName),['KICK','LEAD','LEAD']);
  await plan.apply();
  assert.deepEqual(workspace.chains.slice(0,existing.length),existing);
  assert.deepEqual(workspace.chains.filter(chain=>['KICK','LEAD'].includes(chain.name)).slice(-2).map(chain=>chain.plugins.map(plugin=>plugin.id)),
    [['7b78640200000000'],['7374070000000000','747c400000000000']]);
  assert.ok(initialLinks.every(edge => workspace.connections.some(next => JSON.stringify(edge) === JSON.stringify(next))));
  const linked = workspace.chains.slice(-2);
  assert.ok(workspace.connections.some(edge => edge.fromId === linked[0].id && edge.fromChannel === 1 &&
    edge.toId === linked[1].id && edge.toChannel === 1));
  assert.equal(workspace.connections.length,initialLinks.length+7);
  const reopened = new Rack2Workspace(workspace.toRack2Copy(),'COPIE.rack2');
  assert.deepEqual(reopened.chains,workspace.chains);
});

test('parcours V1 vierge : chaînes, Patch facultatif puis Valhalla mono et stéréo attestés',
  {skip:!downloads||!recipes}, async () => {
  const base = new Uint8Array(await readFile(new URL('../lprep/assets/session-vierge.rack2', import.meta.url)));
  const workspace = new Rack2Workspace(base, 'NOUVELLE-SESSION.rack2');
  const mono = workspace.addEmptyChain('INSERT MONO V1', 'mono');
  workspace.previewEmptyInsertHardwarePatch([
    {chainId:mono,direction:'input',lane:1,channel:1},
    {chainId:mono,direction:'output',lane:1,channel:1}
  ]).apply();
  const stereo = workspace.addEmptyChain('INSERT STEREO V1', 'stereo');
  const monoStereo = workspace.addEmptyChain('INSERT MONO STEREO V1', 'mono-stereo');
  workspace.previewEmptyInsertHardwarePatch([
    {chainId:stereo,direction:'input',lane:1,channel:2},
    {chainId:stereo,direction:'input',lane:2,channel:3},
    {chainId:stereo,direction:'output',lane:1,channel:2},
    {chainId:stereo,direction:'output',lane:2,channel:3},
    {chainId:monoStereo,direction:'input',lane:1,channel:4},
    {chainId:monoStereo,direction:'output',lane:1,channel:4},
    {chainId:monoStereo,direction:'output',lane:2,channel:5}
  ]).apply();
  const routed = workspace.toRack2Copy();
  const links = workspace.connections;
  const occurrences = [mono,stereo].map(chainId => ({chainId,productId:product.id,name:product.name}));
  const preview = await workspace.previewAutomaticAU(occurrences,localOptions(await witnesses()));
  assert.deepEqual(workspace.toRack2Copy(),routed);
  assert.deepEqual(preview.operations.map(item => [item.chainId,item.pluginTypeId]),[
    [mono,'AudioUnit-ValhallaFreqEcho-b335815f-48404a7e'],
    [stereo,'AudioUnit-ValhallaFreqEcho-b335815f-48404a7e']
  ]);
  await preview.apply();
  const reopened = new Rack2Workspace(workspace.toRack2Copy(),'COPIE.rack2');
  assert.deepEqual(reopened.chains.map(chain => chain.plugins.map(plugin => plugin.id)),[
    ['7b78640200000000'],['7374070000000000'],[]
  ]);
  assert.deepEqual(reopened.connections,links);
  assert.equal(reopened.connections.length,9);
  assert.equal(reopened.summary.pluginCount,2);
  await assert.rejects(workspace.previewAutomaticAU([
    {chainId:monoStereo,productId:product.id,name:product.name}
  ],localOptions(await witnesses())),/format, ordre ou raccordement|aucune insertion vérifiée/);
});

test('coffre incomplet : mono initial et deuxième stéréo ne remplacent pas le stéréo initial',
  {skip:!downloads||!recipes}, async () => {
  const base = new Uint8Array(await readFile(new URL('../lprep/assets/session-vierge.rack2', import.meta.url)));
  const workspace = new Rack2Workspace(base, 'NOUVELLE-SESSION.rack2');
  const mono = workspace.addEmptyChain('INSERT MONO V1', 'mono');
  workspace.previewEmptyInsertHardwarePatch([
    {chainId:mono,direction:'input',lane:1,channel:1},
    {chainId:mono,direction:'output',lane:1,channel:1}
  ]).apply();
  const stereo = workspace.addEmptyChain('INSERT STEREO V1', 'stereo');
  workspace.previewEmptyInsertHardwarePatch([
    {chainId:stereo,direction:'input',lane:1,channel:2},
    {chainId:stereo,direction:'input',lane:2,channel:3},
    {chainId:stereo,direction:'output',lane:1,channel:2},
    {chainId:stereo,direction:'output',lane:2,channel:3}
  ]).apply();
  const all = await witnesses();
  const recordsActuallyArchived = [all[0], all[2]];
  const request = chainId => ({chainId,productId:product.id,name:product.name});
  const before = workspace.toRack2Copy();
  await assert.rejects(workspace.previewAutomaticAU(
    [request(mono),request(stereo)],localOptions(recordsActuallyArchived)),
  /aucune insertion vérifiée/);
  assert.deepEqual(workspace.toRack2Copy(),before);
});


test('deux premières occurrences Valhalla mono se résolvent avec les deux UID attestés', {skip:!downloads||!recipes||!process.env.LPREP_DISTINCT_AU_FIXTURES}, async () => {
  const {planAttestedCrossSessionAUInsertion} = await import('../lprep/lprep-rack2-au-attested.mjs');
  const root = process.env.LPREP_DISTINCT_AU_FIXTURES;
  const pair = await Promise.all(['AVANT','APRES'].map(name => readFile(join(root,`AU-MONO-DISTINCT-${name}.rack2`))));
  const proof = await attestValidatedAUPair(...pair);
  assert.equal(proof.pluginId,'ccda690000000000');
  assert.deepEqual(proof.prerequisiteUIDs,['7b78640200000000']);
  const edited = Buffer.from(pair[1]);
  edited[edited.length-1] ^= 1;
  await assert.rejects(attestValidatedAUPair(pair[0],edited),/Couple AU non validé/);
  const archive = await prepareDonorRecord(...pair,product,{
    chainId:'728248ce00000000', chainName:'KICK AU BIS', pluginTypeId:proof.pluginTypeId,
    pluginName:product.name,hostFormat:'AU'
  });
  const records = [archive,...await witnesses()];
  const workspace = new Rack2Workspace(await readFile(join(downloads,'APRES-F6-STEREO-OH.rack2')),'AUDIT.rack2');
  const ids = ['A','B','C'].map(name=>workspace.addEmptyChain(name,'mono'));
  workspace.previewEmptyInsertHardwarePatch(ids.flatMap((chainId,index)=>['input','output'].map(direction=>
    ({chainId,direction,lane:1,channel:21+index})))).apply();
  const before = workspace.toRack2Copy(), chains = workspace.chains, links = workspace.connections;
  const request = chainId => ({chainId,productId:product.id,name:product.name});
  await assert.rejects(planAttestedCrossSessionAUInsertion(before,...pair,ids[0]),/instances précédentes attestées/);
  let active = true;
  const options = localOptions(records,()=>active);
  await assert.rejects(workspace.previewAutomaticAU(ids.map(request),options),/aucune insertion vérifiée/);
  assert.deepEqual(workspace.toRack2Copy(),before);
  const preview = await workspace.previewAutomaticAU(ids.slice(0,2).map(request),options);
  active = false;
  await assert.rejects(preview.apply(),/périmé/);
  assert.deepEqual(workspace.toRack2Copy(),before);
  active = true;
  await preview.apply();
  const exported = workspace.toRack2Copy();
  const reopened = new Rack2Workspace(exported,'COPIE.rack2');
  assert.deepEqual(reopened.chains.slice(-3).map(chain=>chain.plugins.map(plugin=>plugin.id)),
    [['7b78640200000000'],['ccda690000000000'],[]]);
  assert.deepEqual(reopened.chains.slice(0,-3),chains.slice(0,-3));
  assert.deepEqual(reopened.connections,links);
  await assert.rejects(workspace.previewAutomaticAU([request(ids[2])],options),/aucune insertion vérifiée/);
  assert.deepEqual(workspace.toRack2Copy(),exported);

  const appendWitness = await Promise.all(['ETAPE1','ETAPE2'].map(stage =>
    readFile(join(recipes,`AU-STEREO-3AU-${stage}.rack2`))));
  await assert.rejects(planAttestedCrossSessionAUInsertion(exported,...appendWitness,ids[2]),/position de la recette/);
  assert.deepEqual(workspace.toRack2Copy(),exported);

  const mixed = new Rack2Workspace(before,'MIXTE.rack2');
  const stereo = mixed.addEmptyChain('S','stereo');
  mixed.previewEmptyInsertHardwarePatch(['input','output'].flatMap(direction => [1,2].map(lane =>
    ({chainId:stereo,direction,lane,channel:24+lane})))).apply();
  const mixedBefore = mixed.toRack2Copy();
  const mixedLinks = mixed.connections;
  const mixedPlan = await mixed.previewAutomaticAU([ids[0],ids[1],stereo].map(request),options);
  assert.deepEqual(mixed.toRack2Copy(),mixedBefore);
  await mixedPlan.apply();
  const result = new Rack2Workspace(mixed.toRack2Copy(),'MIXTE-COPIE.rack2');
  const instanceIds = [ids[0],ids[1],stereo].map(id => result.chains.find(chain=>chain.id===id).plugins[0].id);
  assert.deepEqual(instanceIds,['7b78640200000000','ccda690000000000','7374070000000000']);
  assert.deepEqual(result.connections,mixedLinks);
  assert.deepEqual(result.chains.slice(0,-4),chains.slice(0,-3));
});

test('trois Valhalla mono sur trois Inserts distincts, avec refus atomique du quatrième',
  {skip:!downloads||!recipes||!process.env.LPREP_THIRD_AU_FIXTURES}, async () => {
  const {planAttestedCrossSessionAUInsertion} = await import('../lprep/lprep-rack2-au-attested.mjs');
  const root = process.env.LPREP_THIRD_AU_FIXTURES;
  async function archive(stem, chainId) {
    const pair = await Promise.all(['AVANT','APRES'].map(stage => readFile(join(root,`${stem}-${stage}.rack2`))));
    const proof = await attestValidatedAUPair(...pair);
    const record = await prepareDonorRecord(...pair,product,{
      chainId,chainName:stem,pluginTypeId:proof.pluginTypeId,pluginName:product.name,hostFormat:'AU'
    });
    return {pair,proof,record};
  }
  const second = await archive('AU-MONO-DISTINCT','728248ce00000000');
  const third = await archive('AU-MONO-TROIS','ff647ad600000000');
  assert.deepEqual(third.proof.prerequisiteUIDs,['7b78640200000000','ccda690000000000']);
  assert.equal(third.proof.pluginId,'f523790000000000');
  const records = [third.record,second.record,...await witnesses()];
  const workspace = new Rack2Workspace(await readFile(join(downloads,'APRES-F6-STEREO-OH.rack2')),'AUDIT.rack2');
  const ids = ['A','B','C','D'].map(name => workspace.addEmptyChain(name,'mono'));
  workspace.previewEmptyInsertHardwarePatch(ids.flatMap((chainId,index) => ['input','output'].map(direction =>
    ({chainId,direction,lane:1,channel:21+index})))).apply();
  const before = workspace.toRack2Copy(), chains = workspace.chains, links = workspace.connections;
  const request = chainId => ({chainId,productId:product.id,name:product.name});
  await assert.rejects(planAttestedCrossSessionAUInsertion(before,...third.pair,ids[2]),/instances précédentes attestées/);
  let active = true;
  const options = localOptions(records,()=>active);
  await assert.rejects(workspace.previewAutomaticAU(ids.map(request),options),/aucune insertion vérifiée/);
  assert.deepEqual(workspace.toRack2Copy(),before);
  const plan = await workspace.previewAutomaticAU(ids.slice(0,3).map(request),options);
  assert.deepEqual(plan.operations.map(operation=>operation.chainId),ids.slice(0,3));
  active = false;
  await assert.rejects(plan.apply(),/périmé/);
  assert.deepEqual(workspace.toRack2Copy(),before);
  active = true;
  await plan.apply();
  const exported = workspace.toRack2Copy();
  const reopened = new Rack2Workspace(exported,'COPIE.rack2');
  assert.deepEqual(reopened.chains.slice(-4).map(chain=>chain.plugins.map(plugin=>plugin.id)),
    [['7b78640200000000'],['ccda690000000000'],['f523790000000000'],[]]);
  assert.deepEqual(reopened.chains.slice(0,-4),chains.slice(0,-4));
  assert.deepEqual(reopened.connections,links);
  await assert.rejects(workspace.previewAutomaticAU([request(ids[3])],options),/aucune insertion vérifiée/);
  assert.deepEqual(workspace.toRack2Copy(),exported);
});
