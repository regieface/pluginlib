import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const begin=app.indexOf('// DONNEUR-SOURCE-23:');
const archiveStart=app.indexOf('donorAUArchive.onclick = async () => {');
const archiveEnd=app.indexOf('\ndonorAUExperiment.onclick = async () => {',archiveStart);
const upgradeStart=app.indexOf('donorUpgrade.onclick = async () => {');
const upgradeEnd=app.indexOf('\ndonorForget.onclick = async () => {',upgradeStart);
assert.ok(begin>0 && archiveStart>begin && archiveEnd>archiveStart && upgradeStart>archiveEnd);
const helperAndArchive=app.slice(begin,archiveEnd);
const upgrade=app.slice(upgradeStart,upgradeEnd);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const original=()=>Uint8Array.from({length:64},(_,i)=>i+1);
const after=()=>Uint8Array.from({length:64},(_,i)=>255-i);

function archiveFixture(){
  const state={live:original(),writes:0,requests:1,chain:'a'.repeat(16),
    product:'f6',donorOpen:true,confirmAccepted:true,refreshes:0,status:''};
  const candidate={workspace:null,sourceBytes:original(),donorBytes:after(),
    chainId:state.chain,summary:{pluginName:'Un AU',chainId:state.chain}};
  const workspace={dirty:false,toRack2Copy:()=>state.live.slice()};
  candidate.workspace=workspace;
  let afterPrepare=()=>{},afterConfirm=()=>{},duringSave=()=>{};
  const sandbox={Uint8Array, rack2UnapprovedAU:candidate,rack2Workspace:workspace,
    donorDialog:{get open(){return state.donorOpen;}},rack2DonorRequest:1,
    nativeDonorSelectedChain:()=>state.chain,
    donorProduct:{get value(){return state.product;}},
    donorAUArchive:{disabled:false},donorStatus:{textContent:''},
    catalog:{plugins:[{id:'f6',name:'F6',recordType:'effect'}]},
    qualifyUnapprovedAUPair:(_src,_donor,chainId)=>({pluginName:'Un AU',chainId}),
    prepareDonorRecord:async()=>{await Promise.resolve();afterPrepare();return {id:'record'};},
    confirm:()=>{afterConfirm();return state.confirmAccepted;},
    donorVault:{save:async(_record,{canWrite})=>{
      await Promise.resolve();duringSave();
      if(!canWrite())throw new Error('Source ou sélection modifiée');
      state.writes++;return true;
    }},
    refreshNativeDonors:async()=>{state.refreshes++;},
    updateAUStagingControls:()=>{},
  };
  runInNewContext(`${helperAndArchive}\nglobalThis.archive = donorAUArchive.onclick;`,sandbox);
  return {state,sandbox,workspace,candidate,run:()=>sandbox.archive(),
    onPrepare:cb=>afterPrepare=cb,onConfirm:cb=>afterConfirm=cb,
    onSave:cb=>duringSave=cb,get status(){return sandbox.donorStatus.textContent;}};
}
function upgradeFixture(){
  const state={live:original(),writes:0,chain:'a'.repeat(16),donorOpen:true,
    confirmAccepted:true,sourceHash:sha(original()),recordId:'test-record',refreshes:0};
  const record={id:state.recordId,sourceHash:state.sourceHash,
    donorHash:sha(after()),donorBytes:after(),productId:'f6',
    pluginTypeId:'AU-test',hostFormat:'AU',chainId:state.chain};
  const workspace={dirty:false,toRack2Copy:()=>state.live.slice(),
    previewDocumentedPluginDonor:()=>({chainId:state.chain,pluginTypeId:'AU-test',hostFormat:'AU'})};
  let afterHash=()=>{},afterConfirm=()=>{},duringSave=()=>{};
  const sandbox={Uint8Array,rack2Workspace:workspace,rack2DonorRequest:1,
    rack2DonorRecords:[record],rack2DonorSourceHash:state.sourceHash,
    donorSaved:{get value(){return state.recordId;}},
    donorUpgrade:{disabled:false},donorStatus:{textContent:''},
    donorDialog:{get open(){return state.donorOpen;}},
    nativeDonorSelectedChain:()=>state.chain,
    sha256Rack2:async(bytes)=>{const h=sha(bytes);await Promise.resolve();afterHash();return h;},
    confirm:()=>{afterConfirm();return state.confirmAccepted;},
    donorVault:{save:async(_record,{canWrite})=>{await Promise.resolve();duringSave();
      if(!canWrite())throw new Error('Source ou sélection modifiée');
      state.writes++;return true;
    }},
    refreshNativeDonors:async()=>{state.refreshes++;},renderSavedDonors:()=>{},
  };
  runInNewContext(`${app.slice(begin,archiveStart)}\n${upgrade}\nglobalThis.upgrade = donorUpgrade.onclick;`,sandbox);
  return {state,sandbox,workspace,record,run:()=>sandbox.upgrade(),
    onHash:cb=>afterHash=cb,onConfirm:cb=>afterConfirm=cb,onSave:cb=>duringSave=cb,
    get status(){return sandbox.donorStatus.textContent;}};
}

function corrupt(f,index=5){f.state.live[index]^=64;}

// Confirmed stable cases must remain working.
test('23 : AU archivage stable autorisé uniquement en lecture seule',async()=>{
  const f=archiveFixture();await f.run();assert.equal(f.state.writes,1);assert.equal(f.state.refreshes,1);
});
test('23 : source AU remplacée à octets identiques reste valable',async()=>{
  const f=archiveFixture();f.onConfirm(()=>{f.state.live=original();});
  await f.run();assert.equal(f.state.writes,1);
});
test('23 : AU refuse une mutation pendant préparation asynchrone',async()=>{
  const f=archiveFixture();f.onPrepare(()=>corrupt(f));await f.run();
  assert.equal(f.state.writes,0);
});
test('23 : AU refuse une mutation pendant confirmation',async()=>{
  const f=archiveFixture();f.onConfirm(()=>corrupt(f));await f.run();
  assert.equal(f.state.writes,0);
});
test('23 : AU refuse une mutation juste avant le canWrite IndexedDB',async()=>{
  const f=archiveFixture();f.onSave(()=>corrupt(f));await f.run();
  assert.equal(f.state.writes,0);
});
test('23 : AU refuse la sélection produit changée pendant confirmation',async()=>{
  const f=archiveFixture();f.onConfirm(()=>{f.state.product='autre';});
  await f.run();assert.equal(f.state.writes,0);
});
test('23 : AU confirmation annulée ne crée aucune entrée',async()=>{
  const f=archiveFixture();f.state.confirmAccepted=false;await f.run();
  assert.equal(f.state.writes,0);
});
test('23 : AU change request pendant transaction => aucune archive',async()=>{
  const f=archiveFixture();f.onSave(()=>{f.sandbox.rack2DonorRequest++;});await f.run();
  assert.equal(f.state.writes,0);
});

test('23 : migration ancienne référence stable fonctionne',async()=>{
  const f=upgradeFixture();await f.run();assert.equal(f.state.writes,1);assert.equal(f.state.refreshes,1);
});
test('23 : migration référence accepte source réallouée identique',async()=>{
  const f=upgradeFixture();f.onConfirm(()=>{f.state.live=original();});
  await f.run();assert.equal(f.state.writes,1);
});
test('23 : migration refuse mutation session pendant confirmation',async()=>{
  const f=upgradeFixture();f.onConfirm(()=>corrupt(f));await f.run();
  assert.equal(f.state.writes,0);
});
test('23 : migration refuse mutation source entre confirmation et canWrite',async()=>{
  const f=upgradeFixture();f.onSave(()=>corrupt(f));await f.run();
  assert.equal(f.state.writes,0);
});
test('23 : migration refuse sélection d’autre donneur',async()=>{
  const f=upgradeFixture();f.onConfirm(()=>{f.state.recordId='autre';});await f.run();
  assert.equal(f.state.writes,0);
});
test('23 : migration annulée ne déclenche aucune écriture',async()=>{
  const f=upgradeFixture();f.state.confirmAccepted=false;await f.run();
  assert.equal(f.state.writes,0);
});
