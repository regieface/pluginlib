import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LocalAUApprovalVault} from '../lprep/lprep-rack2-au-approval.mjs';
const a='a'.repeat(64),b='b'.repeat(64),c='c'.repeat(64),d='d'.repeat(64);
const receipt=()=>({kind:'lprep-au-lp-manual-test-v1',id:`${a}|${b}`,
  beforeSha:a,afterSha:b,testedTargetSha:c,testedResultSha:d,
  chainId:'5e42d70100000000',pluginTypeId:'AU-test-08',pluginId:'7b78640200000000',
  lpVersion:'2026.1.0',inputCount:1,outputCount:1,
  userConfirmedLPTest:true,userConfirmedReopening:true});
function fixture(initial=[]){
  let saved=structuredClone(initial);
  let onRead=()=>{};
  let onWrite=()=>{};
  let writes=0;
  const vault=new LocalAUApprovalVault({indexedDB:null});
  vault.run=async(mode,fn)=>{
    if(mode==='readonly') onRead();else onWrite();
    const request=result=>{
      const q={result};queueMicrotask(()=>q.onsuccess?.());return q;
    };
    return fn({
      getAll:()=>{onRead();return request(structuredClone(saved));},
      get:id=>request(structuredClone(saved.find(x=>x.id===id))),
      add:value=>{writes++;saved.push(structuredClone(value));return request(undefined);},
      delete:id=>{writes++;saved=saved.filter(x=>x.id!==id);return request(undefined);}
    });
  };
  return {vault, get:()=>structuredClone(saved),writes:()=>writes,
    changeOnRead:fn=>onRead=fn,changeOnWrite:fn=>onWrite=fn};
}
test('AU-CONTEXTE-08 : sauvegarde possible avec garde valide',async()=>{
  const f=fixture();assert.equal(await f.vault.save(receipt(),{canWrite:()=>true}),true);
  assert.equal(f.writes(),1);assert.equal(f.get().length,1);
});
test('AU-CONTEXTE-08 : sauvegarde refusée si sélection change pendant la lecture',async()=>{
  const f=fixture();let allowed=true;f.changeOnRead(()=>{allowed=false;});
  await assert.rejects(f.vault.save(receipt(),{canWrite:()=>allowed}),/Contexte AU modifié/);
  assert.equal(f.writes(),0);assert.equal(f.get().length,0);
});
test('AU-CONTEXTE-08 : sauvegarde refusée si sélection change à la transaction',async()=>{
  const f=fixture();let allowed=true;f.changeOnWrite(()=>{allowed=false;});
  await assert.rejects(f.vault.save(receipt(),{canWrite:()=>allowed}),/Contexte AU modifié/);
  assert.equal(f.writes(),0);
});
test('AU-CONTEXTE-08 : révocation possible avec garde valide',async()=>{
  const f=fixture([receipt()]);await f.vault.delete(receipt().id,{canWrite:()=>true});
  assert.deepEqual(f.get(),[]);assert.equal(f.writes(),1);
});
test('AU-CONTEXTE-08 : révocation refusée si sélection change avant transaction',async()=>{
  const f=fixture([receipt()]);let allowed=true;f.changeOnWrite(()=>{allowed=false;});
  await assert.rejects(f.vault.delete(receipt().id,{canWrite:()=>allowed}),/Contexte AU modifié/);
  assert.equal(f.writes(),0);assert.equal(f.get().length,1);
});
test('AU-CONTEXTE-08 : garde non fonctionnelle refusée',async()=>{
  const f=fixture([receipt()]);
  for(const wrong of [null,true,{},'yes']){
    await assert.rejects(f.vault.save(receipt(),{canWrite:wrong}),/Garde/);
    await assert.rejects(f.vault.delete(receipt().id,{canWrite:wrong}),/Garde/);
  }
  assert.equal(f.writes(),0);assert.equal(f.get().length,1);
});
test('AU-CONTEXTE-08 : compatibilité avec l’API historique sans garde',async()=>{
  const f=fixture();assert.equal(await f.vault.save(receipt()),true);
  await f.vault.delete(receipt().id);assert.equal(f.get().length,0);
});
const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const segment=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end));
test('AU-CONTEXTE-08 : prototype vérifie la sélection avant confirmation et téléchargement',()=>{
  const s=segment('donorAUExperiment.onclick','donorAUDiagnose.onclick');
  assert.ok((s.match(/donorAUSaved\.value!==record\.id/g)||[]).length>=2);
  assert.match(s,/request!==rack2DonorRequest/);
  assert.ok(s.indexOf('donorAUSaved.value!==record.id')<s.indexOf('confirm(`Créer'));
  assert.ok(s.lastIndexOf('donorAUSaved.value!==record.id')<s.indexOf('downloadRack2Copy('));
});
test('AU-CONTEXTE-08 : diagnostic ne publie pas un résultat pour un autre fichier',()=>{
  const s=segment('donorAUDiagnose.onclick','donorAUApprove.onclick');
  assert.match(s,/donorAUReopenedFile\.files\?\.\[0\]!==file/);
  assert.ok(s.indexOf('donorAUReopenedFile.files?.[0]!==file')<s.indexOf('formatAUDiagnosticSummary'));
});
test('AU-CONTEXTE-08 : attestation contrôlée dans le vault à la transaction',()=>{
  const s=segment('donorAUApprove.onclick','donorAUProvenance.onclick');
  assert.match(s,/const canWrite = \(\) =>/);
  assert.match(s,/donorAUReopenedFile\.files\?\.\[0\]===file/);
  assert.match(s,/donorAUConfirmed\.checked/);
  assert.match(s,/auApprovalVault\.save\(approval,\{canWrite\}\)/);
});
test('AU-CONTEXTE-08 : provenance ne publie pas une preuve si sélection modifiée',()=>{
  const s=segment('donorAUProvenance.onclick','donorAURevoke.onclick');
  assert.match(s,/JSON\.stringify\(selectedAUApproval\(\)\)!==JSON\.stringify\(approval\)/);
});
test('AU-CONTEXTE-08 : révocation précise, recroise le coffre et garde la transaction',()=>{
  const s=segment('donorAURevoke.onclick','donorTwinMonoF6.onclick');
  assert.match(s,/approval\.pluginTypeId/);
  assert.match(s,/const current=\(await auApprovalVault\.list\(\)\)/);
  assert.match(s,/JSON\.stringify\(current\)!==JSON\.stringify\(approval\)/);
  assert.match(s,/auApprovalVault\.delete\(approval\.id,\{canWrite,expectedApproval:approval\}\)/);
});
