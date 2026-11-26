import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const a=app.indexOf('async function refreshNativeDonors(workspace, request) {');
const b=app.indexOf('\nfunction openNativeDonorForLibraryProduct(',a);
assert.ok(a>=0 && b>a,'Actualisation des donneurs introuvable');
const handler=app.slice(a,b);
const digest=bytes=>[...bytes].join(':');

function fixture({selected=['KICK'],product='plugin-f6',stage='none'}={}) {
  const state={bytes:Uint8Array.from([1,2,3]),selected:[...selected],
    target:selected.length===1?selected[0]:null,product,dialogOpen:true,dirty:false,
    request:1,failAt:stage};
  let reads=0,views=0,hashCalls=0,afterHash=()=>{};
  let onVaultRead=()=>{};
  const seen=[];
  const workspace={dirty:false,toRack2Copy:()=>{reads++;return state.bytes.slice();}};
  const vaultCall=async (name,bytes)=>{
    seen.push({name,bytes});
    await Promise.resolve();
    onVaultRead(name);
    if(name==='reuse')return {sourceHash:digest(bytes),records:[{id:'donor'}],
      portableIds:[],crossSessionIds:[],attestedAUIds:[]};
    return [];
  };
  const ui={
    rack2Workspace:workspace,rack2DonorRequest:1,donorLibraryProductId:product,
    rack2DonorSourceHash:null,rack2DonorRecords:[],rack2PortableDonorIds:[],
    rack2CrossSessionDonorIds:[],rack2AttestedAUIds:[],rack2StagedAURecords:[],rack2AUApprovals:[],
    donorAtomicPairs:[],donorMultiPairs:[],donorTwinMonoPairs:[],
    donorAtomicChain:{disabled:true},donorMultiF6:{disabled:true},
    donorTwinMonoF6:{disabled:true},donorLoad:{disabled:true,click(){}},
    donorSaved:{value:''},donorStatus:{textContent:''},donorDialog:{get open(){return state.dialogOpen;}},
    donorAUSaved:{value:'',replaceChildren(){views++;}},
    nativeDonorSelectedChain:()=>state.target,chainSelectionIds:()=>state.selected,
    renderSavedDonors:()=>({targetCount:0,suggestedId:null,options:[]}),
    Option:class Option{constructor(label,value){this.label=label;this.value=value;}},
    sha256Rack2:async bytes=>{hashCalls++;const result=digest(bytes);
      await Promise.resolve();afterHash();return result;},
    auApprovalVault:{list:async()=>{await Promise.resolve();return []; }},
    donorVault:{listReusableForSource:(bytes)=>vaultCall('reuse',bytes),
      listAtomicMonoChainsForSource:(bytes)=>vaultCall('atomic',bytes),
      listAtomicMixedF6ForSource:(bytes)=>vaultCall('mixed',bytes),
      listAtomicTwinMonoF6ForSource:(bytes)=>vaultCall('twin',bytes),
      listStagedAUForTarget:(bytes)=>vaultCall('staged',bytes)}
  };
  runInNewContext(`${handler}\nglobalThis.refresh=refreshNativeDonors;`,ui);
  return {ui,state,workspace,seen,run:()=>ui.refresh(workspace,1),
    onRead:fn=>onVaultRead=fn,onHash:fn=>afterHash=fn,
    get views(){return views;},get reads(){return reads;},get hashCalls(){return hashCalls;},
    get published(){return Boolean(ui.rack2DonorSourceHash);}};
}

test('21 session stable : source publiée une fois, requêtes construites depuis une seule copie',async()=>{
  const f=fixture();await f.run();assert.equal(f.published,true);
  assert.equal(f.seen.length,3); // reuse, atomic, staged; mono-chain target
  assert.ok(f.seen.every(item=>item.bytes===f.seen[0].bytes));
  assert.equal(f.reads,2); // one snapshot, one terminal integrity check
  assert.equal(f.hashCalls,1);
});
test('21 double sélection : toutes les recherches groupées partagent les mêmes octets',async()=>{
  const f=fixture({selected:['KICK','SNARE']});await f.run();
  assert.equal(f.published,true);assert.deepEqual(f.seen.map(x=>x.name),['reuse','mixed','twin']);
  assert.ok(f.seen.every(item=>item.bytes===f.seen[0].bytes));
});
test('21 changement du contenu pendant une recherche : aucune liste périmée publiée',async()=>{
  const f=fixture();f.onRead(name=>{if(name==='reuse')f.state.bytes=Uint8Array.from([9,9,9]);});
  await f.run();assert.equal(f.published,false);assert.equal(f.ui.rack2DonorRecords.length,0);
});
test('21 modification en place du même tableau d’octets : comparaison finale obligatoire',async()=>{
  const f=fixture();f.onRead(name=>{if(name==='atomic')f.state.bytes[1]=55;});
  await f.run();assert.equal(f.published,false);
});
test('21 session devenue dirty pendant une attente : aucune publication',async()=>{
  const f=fixture();f.onRead(name=>{if(name==='reuse')f.workspace.dirty=true;});
  await f.run();assert.equal(f.published,false);
});
test('21 nouvelle sélection de chaîne : abandon de la liste précédente',async()=>{
  const f=fixture();f.onRead(name=>{if(name==='reuse')f.state.target='SNARE';});
  await f.run();assert.equal(f.published,false);
});
test('21 changement de sélection multiple : listes groupées invalidées',async()=>{
  const f=fixture({selected:['KICK','SNARE']});f.onRead(name=>{
    if(name==='mixed')f.state.selected=['KICK','BASS'];});
  await f.run();assert.equal(f.published,false);
});
test('21 changement de produit pendant les recherches : résultats rejetés',async()=>{
  const f=fixture();f.onRead(name=>{if(name==='reuse')f.ui.donorLibraryProductId='other';});
  await f.run();assert.equal(f.published,false);
});
test('21 changement de workspace sans fermer le dialogue : aucune publication',async()=>{
  const f=fixture();f.onRead(name=>{if(name==='reuse')f.ui.rack2Workspace={};});
  await f.run();assert.equal(f.published,false);
});
test('21 rafraîchissement concurrent : l’ancien résultat ne devient pas actif',async()=>{
  const f=fixture();f.onRead(name=>{if(name==='reuse')f.ui.rack2DonorRequest=2;});
  await f.run();assert.equal(f.published,false);
});
test('21 fermeture du dialogue : aucune publication',async()=>{
  const f=fixture();f.onRead(name=>{if(name==='reuse')f.state.dialogOpen=false;});
  await f.run();assert.equal(f.published,false);
});
test('21 contexte changé pendant le hachage final : refus après await',async()=>{
  const f=fixture();f.onHash(()=>{f.ui.rack2DonorRequest=2;});
  await f.run();assert.equal(f.published,false);
});
