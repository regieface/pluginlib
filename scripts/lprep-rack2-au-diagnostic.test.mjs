import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {diagnoseAUReopenedCopy,formatAUDiagnosticSummary} from '../lprep/lprep-rack2-au-diagnostic.mjs';
import {confirmAUManualLPTest,AU_LP_CONFIRMATION} from '../lprep/lprep-rack2-au-approval.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const sample=()=>new Uint8Array(80).fill(37);

test('AU-DIAG-06: égalité binaire, hash et aucune attestation induite',async()=>{
  const bytes=sample(),again=bytes.slice();
  const r=await diagnoseAUReopenedCopy(bytes,again);
  assert.equal(r.identical,true);
  assert.equal(r.expectedSha256,r.reopenedSha256);
  assert.equal(r.changedBytes,0);assert.equal(r.changedSpans,0);
  assert.deepEqual(r.spans,[]);
  assert.equal(r.authorizationGranted,false);
  assert.equal(r.manualLPTestConfirmed,false);
  assert.ok(Object.isFrozen(r));assert.ok(Object.isFrozen(r.spans));
  assert.match(formatAUDiagnosticSummary(r),/ne prouve ni ouverture/);
  assert.deepEqual(bytes,sample());
});
test('AU-DIAG-06: plage de différence interne, aucune divulgation des valeurs',async()=>{
  const a=sample(),b=a.slice(); b.set([2,3,4],10);
  const r=await diagnoseAUReopenedCopy(a,b);
  assert.equal(r.identical,false);assert.equal(r.changedBytes,3);
  assert.equal(r.changedSpans,1);
  assert.deepEqual(r.spans,[{start:10,endExclusive:13,length:3}]);
  assert.equal(r.expectedSize,80);assert.equal(r.reopenedSize,80);
  assert.notEqual(r.expectedSha256,r.reopenedSha256);
  assert.equal(formatAUDiagnosticSummary(r).includes('37,37,37'),false);
  assert.deepEqual(a,sample());
});
test('AU-DIAG-06: segments disjoints limités et absence de perte du compteur',async()=>{
  const a=sample(),b=a.slice();for(let i=0;i<80;i+=2)b[i]=0;
  const r=await diagnoseAUReopenedCopy(a,b,{maxSpans:3});
  assert.equal(r.changedSpans,40);assert.equal(r.spans.length,3);
  assert.equal(r.changedBytes,40);assert.equal(r.omittedSpans,37);
  assert.match(formatAUDiagnosticSummary(r),/\+37 autres/);
});
test('AU-DIAG-06: ajout terminal compté jusqu’au dernier octet',async()=>{
  const a=sample(),b=new Uint8Array(83).fill(37);
  const r=await diagnoseAUReopenedCopy(a,b);
  assert.deepEqual(r.spans,[{start:80,endExclusive:83,length:3}]);
  assert.equal(r.changedBytes,3);assert.equal(r.reopenedSize,83);
});
test('AU-DIAG-06: suppression terminale et taille refusée',async()=>{
  const a=sample(),b=a.slice(0,71);
  const r=await diagnoseAUReopenedCopy(a,b);
  assert.deepEqual(r.spans,[{start:71,endExclusive:80,length:9}]);
  assert.equal(r.changedBytes,9);
});
test('AU-DIAG-06: validation de type, taille et limites de plages fermée',async()=>{
  for(const [a,b,opts] of [
    [new Uint8Array(31),sample(),{}],[sample(),new Uint8Array(31),{}],
    [null,sample(),{}],[sample(),'texte',{}],
    [sample(),sample(),{maxSpans:0}],[sample(),sample(),{maxSpans:33}],
    [sample(),sample(),{maxSpans:'8'}],[sample(),sample(),{maxSpans:1.5}],
  ])await assert.rejects(diagnoseAUReopenedCopy(a,b,opts));
  assert.throws(()=>formatAUDiagnosticSummary({authorizationGranted:true,spans:[]}));
});
test('AU-DIAG-06: aucun raccourci vers la confirmation LP existante',async()=>{
  const a=sample();
  const d=await diagnoseAUReopenedCopy(a,a.slice());
  assert.equal(d.identical,true);
  await assert.rejects(confirmAUManualLPTest(a,null,'5e42d70100000000',a.slice()),
    /Confirmation explicite/);
  await assert.rejects(confirmAUManualLPTest(a,null,'5e42d70100000000',a.slice(),
    {confirmationPhrase:AU_LP_CONFIRMATION}));
});
test('AU-DIAG-06: branchement UI séparé et chemin d’autorisation inchangé',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  const html=readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
  assert.match(html,/id="rack2-donor-au-diagnose"/);
  assert.match(app,/donorAUDiagnose\.onclick = async/);
  assert.match(app,/diagnoseAUReopenedCopy\(preview\.bytes,returned\)/);
  assert.match(app,/formatAUDiagnosticSummary\(report\)/);
  assert.match(app,/confirmAUManualLPTest\(target,record,chainId,returned/);
  assert.match(app,/auApprovalVault\.save\(approval,\{canWrite\}\)/);
  assert.match(html,/Cette comparaison n’autorise jamais l’insertion/);
});
