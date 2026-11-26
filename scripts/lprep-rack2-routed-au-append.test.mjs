import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {isRoutedAUAppendTarget, planAttestedCrossSessionAUInsertion} from '../lprep/lprep-rack2-au-attested.mjs';
import {NATIVE_INPUT, NATIVE_OUTPUT} from '../lprep/lprep-rack2-patch-adapter.mjs';
import {readRack2Project} from '../lprep/lprep-rack2-reader.mjs';
import {Rack2Workspace} from '../lprep/lprep-rack2-workspace.mjs';
import {planDocumentedCrossSessionAppendInsertion} from '../lprep/lprep-rack2-donor-plan.mjs';
import {LocalRack2DonorVault, prepareDonorRecord} from '../lprep/lprep-rack2-donor-vault.mjs';

const au = {format:'AU', typeId:'AudioUnit-ValhallaFreqEcho-b335815f-48404a7e'};
const f6 = {format:'AU', typeId:'AudioUnit-F6-RTA (m)-f8604374-5b426b63'};
const chain = {id:'8b7ce29c00000000', inputFormat:'mono', outputFormat:'mono',
  inputCount:1, outputCount:1, plugins:[au]};
const input = {fromId:NATIVE_INPUT, fromChannel:21, toId:chain.id, toChannel:1};
const output = {fromId:chain.id, fromChannel:1, toId:NATIVE_OUTPUT, toChannel:21};

test('Second AU : destination mono avec un ValhallaFreqEcho ou F6 mono et un IN/OUT virtuel', () => {
  assert.equal(isRoutedAUAppendTarget(chain,[input,output]),true);
  assert.equal(isRoutedAUAppendTarget({...chain,plugins:[f6]},[input,output]),true);
  assert.equal(isRoutedAUAppendTarget({...chain,plugins:[au,au]},[input,output]),true);
  for (const plugins of [[],[au,f6],[au,au,au],[{...au,format:'VST3'}],[{...au,typeId:'AudioUnit-autre'}]])
    assert.equal(isRoutedAUAppendTarget({...chain,plugins},[input,output]),false);
  assert.equal(isRoutedAUAppendTarget({...chain,outputFormat:'stereo',outputCount:2},[input,output]),false);
  for (const edges of [[input],[input,output,output],[{...input,toChannel:2},output],
    [input,{...output,toId:'autre-chaîne'}]])
    assert.equal(isRoutedAUAppendTarget(chain,edges),false);
});

const fixtures = process.env.LPREP_ROUTED_AU_FIXTURES;
test('Second AU : témoins privés, conservation, collision et intégrité de la transaction',
  {skip:!fixtures}, async () => {
    const read = name => readFile(join(fixtures,name+'.rack2'));
    const [base,before,after] = await Promise.all([
      read('APRES-INSERTIONS-AU'),read('KICK-2AU-AVANT'),read('KICK-2AU-APRES')
    ]);
    const ws = new Rack2Workspace(base,'COPIE.rack2');
    const id = ws.chains.find(c=>c.name==='KICK RECETTE MONO').id;
    ws.recolor(id,'#123456');
    const snapshot = ws.toRack2Copy();
    await assert.rejects(ws.insertAttestedNativeAU(before,after,id,null,()=>false),/Contexte AU/);
    assert.deepEqual(ws.toRack2Copy(),snapshot);
    await ws.insertAttestedNativeAU(before,after,id);
    const original = readRack2Project(snapshot);
    const result = readRack2Project(ws.toRack2Copy());
    assert.deepEqual(result.connections,original.connections);
    const withAppend = result.chains.find(c=>c.id===id);
    assert.equal(withAppend.plugins.at(-1).id,'4037170000000000');
    withAppend.plugins.pop();
    assert.deepEqual(result.chains,original.chains);
    const changedDonor = Buffer.from(after);
    changedDonor[changedDonor.length-1] ^= 1;
    await assert.rejects(planAttestedCrossSessionAUInsertion(base,before,changedDonor,id),/Couple AU non validé/);
    const collided = Buffer.from(base);
    const gsId = collided.indexOf(Buffer.from('GSid\0'));
    assert.notEqual(gsId,-1);
    assert.equal(collided[gsId+7],6);
    Buffer.from('4037170000000000','hex').copy(collided,gsId+8);
    await assert.rejects(planAttestedCrossSessionAUInsertion(collided,before,after,id),/collision UID/);
  });

test('Valhalla : deux ajouts attestés sur une copie, positions et empreintes strictes',
  {skip:!fixtures}, async () => {
    const read = suffix => readFile(join(fixtures,'AU-STEREO-3AU-'+suffix+'.rack2'));
    const [base,before,step1,step2] = await Promise.all(['BASE','AVANT','ETAPE1','ETAPE2'].map(read));
    const ws = new Rack2Workspace(base,'COPIE.rack2');
    const kick = ws.chains.find(c=>c.name==='KICK RECETTE MONO').id;
    const bass = ws.chains.find(c=>c.name==='BASS RECETTE STEREO').id;
    await assert.rejects(ws.previewAttestedNativeAU(before,step1,kick),/format et à la position/);
    await ws.insertAttestedNativeAU(before,step1,bass);
    await assert.rejects(ws.previewAttestedNativeAU(step1,step2,bass),/preuve AU/);
    await ws.insertAttestedNativeAU(step1,step2,kick);
    const result = readRack2Project(ws.toRack2Copy());
    assert.deepEqual(result.chains.find(c=>c.id===bass).plugins.map(p=>p.id),
      ['7374070000000000','747c400000000000']);
    assert.deepEqual(result.chains.find(c=>c.id===kick).plugins.map(p=>p.id),
      ['7b78640200000000','4037170000000000','b8c93f0000000000']);
    assert.deepEqual(result.connections,readRack2Project(base).connections);
    const changed = Buffer.from(step2);
    changed[changed.length-1] ^= 1;
    await assert.rejects(planAttestedCrossSessionAUInsertion(base,step1,changed,kick),/Couple AU non validé/);
  });

const f6Fixtures = process.env.LPREP_F6_APPEND_FIXTURES;
test('Second F6 ou RCompressor : couple exact et greffe historique préservés après une édition',
  {skip:!f6Fixtures}, async () => {
    const read = name => readFile(join(f6Fixtures,name+'.rack2'));
    const before = await read('APRES-PLUGIN-KICK');
    const cases = [
      ['APRES-2-F6-KICK','1642030100000000'],
      ['APRES-F6-PLUS-RCOMP-KICK','2956270100000000']
    ];
    for (const [name,addedId] of cases) {
      const donor = await read(name);
      const ws = new Rack2Workspace(before,'COPIE.rack2');
      const id = ws.chains.find(c=>c.name==='KICK').id;
      ws.recolor(id,'#123456');
      const base = ws.toRack2Copy();
      assert.equal(ws.canPreviewRoutedNativeAU(id),true);
      const {bytes,...summary} = planDocumentedCrossSessionAppendInsertion(base,before,donor,id);
      const record = await prepareDonorRecord(before,donor,{id:addedId,name:summary.pluginName},summary);
      const vault = new LocalRack2DonorVault();
      vault.run = async (_mode, query) => query({getAll:()=>{
        const request = {result:[record]};
        queueMicrotask(()=>request.onsuccess());
        return request;
      }});
      assert.deepEqual((await vault.listReusableForSource(base,{targetChainId:id})).attestedAUIds,[record.id]);
      await ws.insertAttestedNativeAU(before,donor,id);
      assert.deepEqual(ws.toRack2Copy(),bytes);
      assert.deepEqual(ws.connections,readRack2Project(base).connections);
      assert.equal(ws.chains.find(c=>c.id===id).plugins.at(-1).id,addedId);
      await assert.rejects(ws.insertAttestedNativeAU(before,donor,id),/compatible avec la preuve AU/);
      const altered = Buffer.from(donor);
      altered[altered.length-1] ^= 1;
      await assert.rejects(planAttestedCrossSessionAUInsertion(base,before,altered,id),/Couple AU non validé/);
    }
  });
