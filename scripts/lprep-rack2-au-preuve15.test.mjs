import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LocalAUApprovalVault} from '../lprep/lprep-rack2-au-approval.mjs';
const before='a'.repeat(64),after='b'.repeat(64),target='c'.repeat(64),result='d'.repeat(64);
const approval=()=>({kind:'lprep-au-lp-manual-test-v1',
  id:`${before}|${after}`,beforeSha:before,afterSha:after,
  testedTargetSha:target,testedResultSha:result,chainId:'5e42d70100000000',
  pluginTypeId:'AudioUnit-Exemple15',pluginId:'7b78640200000000',
  lpVersion:'2026.1.0',inputCount:1,outputCount:1,
  userConfirmedLPTest:true,userConfirmedReopening:true});
function fixture(initial=[]){
  let saved=structuredClone(initial),writes=0,onGetAll=()=>{};
  const operations=[];
  const request=value=>{
    const q={result:structuredClone(value)};
    queueMicrotask(()=>q.onsuccess?.());return q;
  };
  const vault=new LocalAUApprovalVault({indexedDB:null});
  vault.run=async(mode,fn)=>{
    operations.push(mode);
    return fn({getAll:()=>{onGetAll();return request(saved);},
      add:x=>{writes++;saved.push(structuredClone(x));return request(undefined);}});
  };
  return {vault,beforeRead:fn=>onGetAll=fn,
    writes:()=>writes,values:()=>structuredClone(saved),operations};
}
test('AU-15 : attestation identique existante refuse une sélection périmée',async()=>{
  const f=fixture([approval()]);
  await assert.rejects(f.vault.save(approval(),{canWrite:()=>false}),/Contexte AU modifié/);
  assert.equal(f.writes(),0);assert.deepEqual(f.values(),[approval()]);
});
test('AU-15 : attestation existante refusée si sélection change pendant getAll',async()=>{
  const f=fixture([approval()]);let current=true;
  f.beforeRead(()=>current=false);
  await assert.rejects(f.vault.save(approval(),{canWrite:()=>current}),/Contexte AU modifié/);
  assert.equal(f.writes(),0);
});
test('AU-15 : attestation identique conservée idempotente si sélection stable',async()=>{
  const f=fixture([approval()]);
  assert.equal(await f.vault.save(approval(),{canWrite:()=>true}),false);
  assert.deepEqual(f.operations,['readwrite']);assert.equal(f.writes(),0);
});
test('AU-15 : nouvelle attestation refuse une sélection périmée',async()=>{
  const f=fixture();
  await assert.rejects(f.vault.save(approval(),{canWrite:()=>false}),/Contexte AU modifié/);
  assert.equal(f.writes(),0);
});
test('AU-15 : nouvelle attestation refuse un changement pendant la lecture IDB',async()=>{
  const f=fixture();let current=true;f.beforeRead(()=>current=false);
  await assert.rejects(f.vault.save(approval(),{canWrite:()=>current}),/Contexte AU modifié/);
  assert.equal(f.writes(),0);
});
test('AU-15 : attestation nouvelle est ajoutée une seule fois dans la transaction',async()=>{
  const f=fixture();
  assert.equal(await f.vault.save(approval(),{canWrite:()=>true}),true);
  assert.deepEqual(f.values(),[approval()]);assert.equal(f.writes(),1);
  assert.deepEqual(f.operations,['readwrite']);
});
test('AU-15 : confirmation LP relit le donneur exact avant archivage de preuve',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  const approvalHandler=app.slice(app.indexOf('donorAUApprove.onclick = async'),
    app.indexOf('donorAUProvenance.onclick = async'));
  const read=approvalHandler.indexOf('await donorVault.assertUnchanged(record,{canRead:canWrite})');
  const write=approvalHandler.indexOf('await auApprovalVault.save(approval,{canWrite})');
  assert.ok(read>0 && write>read,'relecture du donneur avant sauvegarde AU');
  assert.match(approvalHandler,/if\(!canWrite\(\)\)throw new Error\('Sélection changée depuis la relecture/);
});
test('AU-15 : la preuve dépend de la référence de donneur et du fichier réouvert',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  const handler=app.slice(app.indexOf('donorAUApprove.onclick = async'),
    app.indexOf('donorAUProvenance.onclick = async'));
  assert.match(handler,/donorAUReopenedFile\.files\?\.\[0\]===file &&\s*donorAUConfirmed\.checked && rack2StagedAURecords\.some\(item=>item===record\)/);
  assert.match(handler,/await donorVault\.assertUnchanged\(record,\{canRead:canWrite\}\)/);
});
