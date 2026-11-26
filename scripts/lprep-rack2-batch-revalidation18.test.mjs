import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {LocalRack2DonorVault,prepareDonorRecord} from '../lprep/lprep-rack2-donor-vault.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;

const source=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
function excerpt(begin,end){
  const a=source.indexOf(begin),b=source.indexOf(end,a+begin.length);
  assert.ok(a>=0&&b>a,`Gestionnaire introuvable : ${begin}`);
  return source.slice(a,b);
}
const handlers={
  twin:excerpt('donorTwinMonoF6.onclick = async () => {','donorMultiF6.onclick = async () => {'),
  mixed:excerpt('donorMultiF6.onclick = async () => {','donorAtomicChain.onclick = async () => {'),
  mono:excerpt('donorAtomicChain.onclick = async () => {','donorLoad.onclick = async () => {')
};
const chain='0123456789abcdef';
const other='fedcba9876543210';
async function records(){
  const before=new Uint8Array(100).fill(11);
  const first=await prepareDonorRecord(before,new Uint8Array(128).fill(21),
    {id:'batch18',name:'F6'},
    {chainId:chain,chainName:'KICK',pluginTypeId:'AudioUnit-F6-1',pluginName:'F6',hostFormat:'AU'});
  const second=await prepareDonorRecord(before,new Uint8Array(140).fill(31),
    {id:'batch18',name:'RCompressor'},
    {chainId:other,chainName:'SNARE',pluginTypeId:'AudioUnit-F6-2',pluginName:'F6',hostFormat:'AU'});
  return [first,second];
}
function fakeVault(pairs){
  let archived=new Map(pairs.map(p=>[p.id,structuredClone(p)]));
  let reads=0,transactions=0,changeOnRead=()=>{};
  const vault=new LocalRack2DonorVault({indexedDB:null});
  vault.run=async(mode,fn)=>{
    assert.equal(mode,'readonly','Aucune écriture dans la vérification groupée');
    transactions++;
    return fn({get:id=>{
      reads++;
      const request={result:structuredClone(archived.get(id))};
      queueMicrotask(()=>{changeOnRead();request.onsuccess?.();});
      return request;
    }});
  };
  return {vault,get reads(){return reads;},get transactions(){return transactions;},
    setRecord:(record)=>{if(record)archived.set(record.id,structuredClone(record));},
    remove:id=>archived.delete(id),onRead:fn=>changeOnRead=fn};
}

test('18 coffre : deux références exactes, un seul snapshot readonly',async()=>{
  const pair=await records(),f=fakeVault(pair);
  assert.equal(await f.vault.assertUnchangedPair(pair),true);
  assert.equal(f.transactions,1);assert.equal(f.reads,2);
});
test('18 coffre : suppression de la seconde référence refusée',async()=>{
  const pair=await records(),f=fakeVault(pair);f.remove(pair[1].id);
  await assert.rejects(f.vault.assertUnchangedPair(pair),/supprimé ou remplacé/);
});
test('18 coffre : changement des métadonnées du premier refusé',async()=>{
  const pair=await records(),f=fakeVault(pair);
  f.setRecord({...pair[0],productName:'Autre fiche'});
  await assert.rejects(f.vault.assertUnchangedPair(pair),/supprimé ou remplacé/);
});
test('18 coffre : modification des octets du second refusée',async()=>{
  const pair=await records(),f=fakeVault(pair);
  f.setRecord({...pair[1],donorBytes:new Uint8Array(pair[1].donorBytes).fill(42)});
  await assert.rejects(f.vault.assertUnchangedPair(pair),/supprimé ou remplacé/);
});
test('18 coffre : doublon de fiche dans le couple interdit',async()=>{
  const pair=await records(),f=fakeVault(pair);
  await assert.rejects(f.vault.assertUnchangedPair([pair[0],pair[0]]),/distincts/);
  assert.equal(f.transactions,0);
});
test('18 coffre : garde devenue fausse pendant lecture refusée',async()=>{
  const pair=await records(),f=fakeVault(pair);let active=true;
  f.onRead(()=>{active=false;});
  await assert.rejects(f.vault.assertUnchangedPair(pair,{canRead:()=>active}),/Sélection groupée/);
  assert.equal(f.transactions,1);
});
test('18 coffre : empreinte d’un donneur mémorisé altérée refusée avant IDB',async()=>{
  const pair=await records(),f=fakeVault(pair);
  await assert.rejects(f.vault.assertUnchangedPair([pair[0],{...pair[1],sourceBytes:new Uint8Array(100).fill(7)}]),/Empreinte/);
  assert.equal(f.transactions,0);
});

async function uiFixture(kind){
  const pair=await records(),f=fakeVault(pair);
  const target=new Uint8Array(160).fill(55);
  const workspace={dirty:false,toRack2Copy:()=>target.slice(),
    previewAtomicDocumentedTwinMonoF6:()=>({addedPlugins:[{id:'p1'},{id:'p2'}],chainNames:['KICK','SNARE']}),
    previewAtomicDocumentedMixedF6:()=>({addedPlugins:[{id:'p1'},{id:'p2'}],chainNames:['KICK','SNARE']}),
    previewAtomicDocumentedMonoChain:()=>({addedPlugins:[{id:'p1'},{id:'p2'}],chainName:'KICK'})};
  let inserts=0;const calls=[];
  for(const suffix of ['TwinMonoF6','MixedF6','MonoChain']){
    workspace[`insertAtomicDocumented${suffix}`]=()=>{
      inserts++;return {chainNames:['KICK','SNARE'],chainName:'KICK'};
    };
  }
  const selection=kind==='mono'?[chain]:[chain,other];
  const candidate={first:pair[0],second:pair[1],mono:pair[0],stereo:pair[1]};
  const selectedPairs=[candidate];
  f.vault.listAtomicTwinMonoF6ForSource=async()=>selectedPairs;
  f.vault.listAtomicMixedF6ForSource=async()=>selectedPairs;
  f.vault.listAtomicMonoChainsForSource=async()=>selectedPairs;
  let actionOnConfirm=()=>{};
  const ctx={
    rack2Workspace:workspace,donorDialog:{open:true,close(){this.open=false;}},
    donorTwinMonoF6:{disabled:false},donorMultiF6:{disabled:false},donorAtomicChain:{disabled:false},
    donorTwinMonoPairs:selectedPairs,donorMultiPairs:selectedPairs,donorAtomicPairs:selectedPairs,
    donorLibraryProductId:'batch18',rack2DonorRequest:0,donorVault:f.vault,
    chainSelectionIds:()=>selection.slice(),nativeDonorSelectedChain:()=>selection[0]||null,
    donorStatus:{textContent:''},confirm:()=>{actionOnConfirm();return true;},
    renderRack2Workspace:()=>{},notify:(msg)=>calls.push(msg)
  };
  runInNewContext(handlers[kind],ctx);
  const run=()=>kind==='twin'?ctx.donorTwinMonoF6.onclick():
    kind==='mixed'?ctx.donorMultiF6.onclick():ctx.donorAtomicChain.onclick();
  return {pair,f,ctx,workspace,selection,run,whenConfirm:fn=>actionOnConfirm=fn,
    get inserts(){return inserts;},get calls(){return calls;}};
}
for(const kind of ['twin','mixed','mono']){
  test(`18 UI ${kind} : duo confirmé et présent, insertion unique`,async()=>{
    const f=await uiFixture(kind);await f.run();
    assert.equal(f.inserts,1);assert.equal(f.f.transactions,1);assert.equal(f.f.reads,2);
    assert.equal(f.ctx.donorDialog.open,false);
  });
  test(`18 UI ${kind} : second donneur supprimé après confirmation, aucune insertion`,async()=>{
    const f=await uiFixture(kind);f.whenConfirm(()=>f.f.remove(f.pair[1].id));
    await f.run();assert.equal(f.inserts,0);
    assert.match(f.ctx.donorStatus.textContent,/supprimé ou remplacé/);
    assert.equal(f.ctx.donorDialog.open,true);
  });
  test(`18 UI ${kind} : changement de sélection pendant confirmation, aucune insertion`,async()=>{
    const f=await uiFixture(kind);f.whenConfirm(()=>{f.selection[0]='9999999999999999';});
    await f.run();assert.equal(f.inserts,0);
    assert.equal(f.f.transactions,0);
    assert.match(f.ctx.donorStatus.textContent,/modifiée/);
  });
  test(`18 UI ${kind} : session devenue modifiée pendant confirmation, aucune insertion`,async()=>{
    const f=await uiFixture(kind);f.whenConfirm(()=>{f.workspace.dirty=true;});
    await f.run();assert.equal(f.inserts,0);assert.equal(f.f.transactions,0);
  });
}
