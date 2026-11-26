import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {LocalRack2DonorVault,prepareDonorRecord} from '../lprep/lprep-rack2-donor-vault.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;

const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
function extract(start,end){
  const i=app.indexOf(start),j=app.indexOf(end,i+start.length);
  assert.ok(i>=0 && j>i,`Gestionnaire manquant : ${start}`);
  return app.slice(i,j);
}
const diagnostic=extract('donorAUDiagnose.onclick = async () => {','donorAUApprove.onclick = async () => {');
const provenance=extract('donorAUProvenance.onclick = async () => {','donorAURevoke.onclick = async () => {');
const chainId='0123456789abcdef';
async function fixture(kind){
  const before=new Uint8Array(100).fill(5),after=new Uint8Array(116).fill(9);
  const initial=await prepareDonorRecord(before,after,{id:'au17',name:'AU test17'},
    {chainId,chainName:'KICK',pluginName:'AU test',pluginTypeId:'AudioUnit-Test17',hostFormat:'AU'});
  const record={...initial,qualificationStatus:'read-only-au'};
  let stored=structuredClone(record),reads=0,reportCalled=0,approvalReads=0;
  let whileReporting=()=>{},whileReading=()=>{};
  const approval={id:`${record.sourceHash}|${record.donorHash}`,pluginTypeId:record.pluginTypeId};
  let currentApproval=structuredClone(approval),storedApproval=structuredClone(approval);
  const vault=new LocalRack2DonorVault({indexedDB:null});
  vault.run=async(mode,fn)=>{
    assert.equal(mode,'readonly','Une consultation ne doit jamais écrire.');
    return fn({get:id=>{
      reads++;whileReading();
      const request={result:stored?.id===id?structuredClone(stored):undefined};
      queueMicrotask(()=>request.onsuccess?.());return request;
    }});
  };
  const original=new Uint8Array(128).fill(1);
  const workspace={dirty:false,toRack2Copy:()=>original.slice()};
  const file={name:'test.rack2',size:128,arrayBuffer:async()=>original.buffer.slice(0)};
  const selected={value:record.id};
  const status={textContent:''};
  const ctx={
    rack2Workspace:workspace,rack2StagedAURecords:[record],rack2DonorRequest:0,
    donorAUSaved:selected,donorDialog:{open:true},donorStatus:status,
    donorAUReopenedFile:{files:[file]},donorAUDiagnose:{disabled:false},
    donorAUProvenance:{disabled:false},donorVault:vault,
    nativeDonorSelectedChain:()=>chainId,updateAUStagingControls:()=>{},
    planExperimentalAUCopy:async()=>({targetHash:'target-hash',bytes:new Uint8Array(140)}),
    diagnoseAUReopenedCopy:async()=>{reportCalled++;whileReporting();return {kind:'diagnostic'};},
    sha256Rack2:async()=> 'target-hash',
    formatAUDiagnosticSummary:()=> 'Diagnostic AU confirmé sur donneur présent',
    selectedAUApproval:()=>currentApproval,
    auApprovalVault:{list:async()=>{
      approvalReads++;return storedApproval?[structuredClone(storedApproval)]:[];
    }},
    inspectLocalAUApprovalProvenance:async()=>{
      reportCalled++;whileReporting();return {kind:'provenance'};
    },
    formatLocalAUApprovalProvenance:()=> 'Preuve AU conservée',
  };
  runInNewContext(kind==='diagnostic'?diagnostic:provenance,ctx);
  return {ctx,record,approval,status,
    run:()=>kind==='diagnostic'?ctx.donorAUDiagnose.onclick():ctx.donorAUProvenance.onclick(),
    setDonor:x=>{stored=x?structuredClone(x):undefined;},
    setApproval:x=>{currentApproval=x?structuredClone(x):null;},
    setArchivedApproval:x=>{storedApproval=x?structuredClone(x):null;},
    onReport:fn=>whileReporting=fn,onVaultRead:fn=>whileReading=fn,
    getReads:()=>reads,getApprovalReads:()=>approvalReads,getReports:()=>reportCalled,
    select:id=>{selected.value=id;}
  };
}

test('AU-17 diagnostic : résultat nominal seulement après relecture réelle du donneur',async()=>{
  const f=await fixture('diagnostic');await f.run();
  assert.equal(f.getReports(),1);assert.equal(f.getReads(),1);
  assert.match(f.status.textContent,/Diagnostic AU confirmé/);
});
test('AU-17 diagnostic : donneur supprimé depuis autre onglet, résultat refusé',async()=>{
  const f=await fixture('diagnostic');f.onReport(()=>f.setDonor(null));await f.run();
  assert.equal(f.getReads(),1);assert.match(f.status.textContent,/supprimé ou remplacé/);
  assert.doesNotMatch(f.status.textContent,/Diagnostic AU confirmé/);
});
test('AU-17 diagnostic : octets du donneur remplacés, résultat refusé',async()=>{
  const f=await fixture('diagnostic');
  f.onReport(()=>f.setDonor({...f.record,donorBytes:new Uint8Array(116).fill(7)}));
  await f.run();assert.match(f.status.textContent,/supprimé ou remplacé/);
});
test('AU-17 diagnostic : métadonnées modifiées, résultat refusé',async()=>{
  const f=await fixture('diagnostic');f.onReport(()=>f.setDonor({...f.record,productName:'Autre'}));
  await f.run();assert.match(f.status.textContent,/supprimé ou remplacé/);
});
test('AU-17 diagnostic : sélection modifiée pendant calcul, aucun résultat périmé',async()=>{
  const f=await fixture('diagnostic');f.onReport(()=>f.select('autre'));
  await f.run();assert.equal(f.getReads(),0);assert.equal(f.status.textContent,'');
});
test('AU-17 diagnostic : donneur retiré de la liste UI, aucun résultat périmé',async()=>{
  const f=await fixture('diagnostic');f.onReport(()=>{f.ctx.rack2StagedAURecords=[]});
  await f.run();assert.equal(f.getReads(),0);assert.equal(f.status.textContent,'');
});
test('AU-17 diagnostic : mutation pendant lecture IndexedDB, refus avant affichage',async()=>{
  const f=await fixture('diagnostic');f.onVaultRead(()=>f.select('autre'));
  await f.run();assert.match(f.status.textContent,/Sélection changée/);
});

test('AU-17 provenance : relecture donneur et double contrôle de l’attestation',async()=>{
  const f=await fixture('provenance');await f.run();
  assert.equal(f.getReads(),1);assert.equal(f.getApprovalReads(),2);
  assert.match(f.status.textContent,/Preuve AU conservée/);
});
test('AU-17 provenance : donneur supprimé pendant inspection, refus',async()=>{
  const f=await fixture('provenance');f.onReport(()=>f.setDonor(null));
  await f.run();assert.match(f.status.textContent,/supprimé ou remplacé/);
  assert.doesNotMatch(f.status.textContent,/Preuve AU conservée/);
});
test('AU-17 provenance : changement d’octets du donneur, refus',async()=>{
  const f=await fixture('provenance');
  f.onReport(()=>f.setDonor({...f.record,sourceBytes:new Uint8Array(100).fill(3)}));
  await f.run();assert.match(f.status.textContent,/supprimé ou remplacé/);
});
test('AU-17 provenance : attestation révoquée pendant inspection, refus',async()=>{
  const f=await fixture('provenance');f.onReport(()=>f.setApproval(null));
  await f.run();assert.doesNotMatch(f.status.textContent,/Preuve AU conservée/);
  assert.equal(f.getApprovalReads(),1);
});
test('AU-17 provenance : attestation retirée après le premier contrôle, refus',async()=>{
  const f=await fixture('provenance');f.onVaultRead(()=>f.setArchivedApproval(null));
  await f.run();assert.match(f.status.textContent,/Attestation locale retirée ou remplacée/);
  assert.equal(f.getApprovalReads(),2);
});
test('AU-17 provenance : sélection changée pendant inspection, aucun affichage',async()=>{
  const f=await fixture('provenance');f.onReport(()=>f.select('autre'));
  await f.run();assert.equal(f.getReads(),0);assert.equal(f.status.textContent,'');
});
test('AU-17 provenance : liste UI vidée pendant inspection, aucun affichage',async()=>{
  const f=await fixture('provenance');f.onReport(()=>{f.ctx.rack2StagedAURecords=[]});
  await f.run();assert.equal(f.getReads(),0);assert.equal(f.status.textContent,'');
});
test('AU-17 : aucune nouvelle autorisation ni écriture depuis ces consultations',()=>{
  for(const handler of [diagnostic,provenance]){
    assert.match(handler,/donorVault\.assertUnchanged\(record,\{canRead:/);
    assert.doesNotMatch(handler,/auApprovalVault\.save|auApprovalVault\.delete|donorVault\.save|downloadRack2Copy|insertAttestedNativeAU/);
  }
});
