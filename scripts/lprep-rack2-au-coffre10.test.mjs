import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LocalAUApprovalVault} from '../lprep/lprep-rack2-au-approval.mjs';
const a='a'.repeat(64),b='b'.repeat(64),c='c'.repeat(64),d='d'.repeat(64);
const receipt=(overrides={})=>({kind:'lprep-au-lp-manual-test-v1',
  id:`${a}|${b}`,beforeSha:a,afterSha:b,testedTargetSha:c,testedResultSha:d,
  chainId:'5e42d70100000000',pluginTypeId:'AudioUnit-Test-Coffre10',
  pluginId:'7b78640200000000',lpVersion:'2026.1.0',inputCount:1,outputCount:1,
  userConfirmedLPTest:true,userConfirmedReopening:true,...overrides});
function fixture(initial=[]){
  let saved=structuredClone(initial),writes=0;
  let onGetAll=()=>{},onGet=()=>{};
  const modes=[];
  const vault=new LocalAUApprovalVault({indexedDB:null});
  const request=result=>{
    const q={result:structuredClone(result)};
    queueMicrotask(()=>q.onsuccess?.());return q;
  };
  vault.run=async(mode,operation)=>{
    modes.push(mode);
    return operation({
      getAll:()=>{onGetAll();return request(saved);},
      get:id=>{onGet();return request(saved.find(x=>x.id===id));},
      add:value=>{writes++;saved.push(structuredClone(value));return request(undefined);},
      delete:id=>{writes++;saved=saved.filter(x=>x.id!==id);return request(undefined);}
    });
  };
  return {vault,get:()=>structuredClone(saved),writes:()=>writes,modes,
    beforeList:fn=>onGetAll=fn,beforeGet:fn=>onGet=fn};
}
test('AU-COFFRE-10 : lecture et ajout sont dans la même transaction readwrite',async()=>{
  const f=fixture();assert.equal(await f.vault.save(receipt()),true);
  assert.deepEqual(f.modes,['readwrite']);assert.equal(f.writes(),1);
  assert.deepEqual(f.get(),[receipt()]);
});
test('AU-COFFRE-10 : second enregistrement strictement identique reste idempotent',async()=>{
  const f=fixture([receipt()]);assert.equal(await f.vault.save(receipt()),false);
  assert.equal(f.writes(),0);assert.deepEqual(f.modes,['readwrite']);
});
test('AU-COFFRE-10 : changement de contenu même ID refusé sans écriture',async()=>{
  const f=fixture([receipt({pluginTypeId:'AudioUnit-Autre'})]);
  await assert.rejects(f.vault.save(receipt()),/Attestation différente/);
  assert.equal(f.writes(),0);assert.deepEqual(f.get(),[receipt({pluginTypeId:'AudioUnit-Autre'})]);
});
test('AU-COFFRE-10 : garde périmée après lecture interne au write bloque ajout',async()=>{
  const f=fixture();let valid=true;f.beforeList(()=>valid=false);
  await assert.rejects(f.vault.save(receipt(),{canWrite:()=>valid}),/Contexte AU modifié/);
  assert.equal(f.writes(),0);
});
test('AU-COFFRE-10 : registre corrompu ou trop plein refuse tout ajout',async()=>{
  for(const records of [[{...receipt(),userConfirmedLPTest:false}],
    Array.from({length:65},(_,i)=>receipt({id:`${i.toString(16).padStart(64,'0')}|${b}`,
      beforeSha:i.toString(16).padStart(64,'0')})),
    [receipt(),receipt()]]){
    const f=fixture(records);
    await assert.rejects(f.vault.save(receipt()));
    assert.equal(f.writes(),0);
  }
});
test('AU-COFFRE-10 : révocation compare la preuve exacte dans la même transaction',async()=>{
  const f=fixture([receipt()]);
  assert.equal(await f.vault.delete(receipt().id,{expectedApproval:receipt()}),true);
  assert.equal(f.writes(),1);assert.deepEqual(f.get(),[]);
  assert.deepEqual(f.modes,['readwrite']);
});
test('AU-COFFRE-10 : même ID mais attestation remplacée après affichage, refus',async()=>{
  const changed=receipt({pluginTypeId:'AudioUnit-Remplacée'});
  const f=fixture([changed]);
  await assert.rejects(f.vault.delete(receipt().id,{expectedApproval:receipt()}),/remplacée ou retirée/);
  assert.equal(f.writes(),0);assert.deepEqual(f.get(),[changed]);
});
test('AU-COFFRE-10 : révocation absente reste sans écriture ; preuve attendue absente refuse',async()=>{
  const f=fixture();assert.equal(await f.vault.delete(receipt().id),false);
  await assert.rejects(f.vault.delete(receipt().id,{expectedApproval:receipt()}),/remplacée ou retirée/);
  assert.equal(f.writes(),0);
});
test('AU-COFFRE-10 : garde de révocation invalidée pendant lecture, aucune suppression',async()=>{
  const f=fixture([receipt()]);let valid=true;f.beforeGet(()=>valid=false);
  await assert.rejects(f.vault.delete(receipt().id,{expectedApproval:receipt(),canWrite:()=>valid}),/Contexte AU modifié/);
  assert.equal(f.writes(),0);assert.equal(f.get().length,1);
});
test('AU-COFFRE-10 : preuve attendue doit avoir le même identifiant que le retrait',async()=>{
  const f=fixture([receipt()]);
  await assert.rejects(f.vault.delete(`${c}|${d}`,{expectedApproval:receipt()}),/différente/);
  assert.equal(f.modes.length,0);assert.equal(f.writes(),0);
});
test('AU-COFFRE-10 : les deux révocations UI passent leur attestation attendue',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  assert.match(app,/auApprovalVault\.delete\(approval\.id,\{canWrite,expectedApproval:approval\}\)/);
  assert.match(app,/auApprovalVault\.delete\(localAUApproval\.id,[\s\S]{0,120}expectedApproval:localAUApproval,canWrite:canDelete/);
  assert.doesNotMatch(app,/auApprovalVault\.delete\(approval\.id,\{canWrite\}\)/);
});
