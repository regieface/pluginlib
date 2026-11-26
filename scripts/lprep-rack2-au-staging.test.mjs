import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualifyUnapprovedAUPair,planExperimentalAUCopy} from '../lprep/lprep-rack2-au-staging.mjs';
import {validateDonorRecord,LocalRack2DonorVault} from '../lprep/lprep-rack2-donor-vault.mjs';
import {planStoredRack2DonorChoices} from '../lprep/lprep-rack2-donor-choices.mjs';
const bytes=new Uint8Array(48).fill(31);
const id='5e42d70100000000';
const hash='a'.repeat(64);
const record={id:`${hash}|plugin:sample|AudioUnit-Sample-0000`,sourceHash:hash,
 donorHash:'b'.repeat(64),productId:'plugin:sample',productName:'Sample',
 pluginTypeId:'AudioUnit-Sample-0000',pluginName:'Sample',chainId:id,chainName:'KICK',
 hostFormat:'AU',sourceBytes:bytes,donorBytes:bytes,qualificationStatus:'read-only-au'};

test('AU-STAGING : fichiers absents et chaîne invalide refusés sans effet',()=>{
  const a=bytes.slice(),b=bytes.slice();
  for(const bad of [null,'',{},new Uint8Array(0)]){
    assert.throws(()=>qualifyUnapprovedAUPair(bad,b,id));
    assert.throws(()=>qualifyUnapprovedAUPair(a,b,bad));
  }
  assert.deepEqual(a,bytes);assert.deepEqual(b,bytes);
});
test('AU-STAGING : aucune élévation de droits après simple qualification',()=>{
  const code=String(qualifyUnapprovedAUPair);
  assert.match(code,/nativeWriteAuthorized:false/);
  assert.match(code,/inspectRack2NativeAUAppendEvidence\(/);
  assert.match(code,/evidence\.chainId!==selectedChainId/);
});
test('AU-STAGING : archivage avec statut lecture seule et rejets du schéma',()=>{
  assert.equal(validateDonorRecord(record).qualificationStatus,'read-only-au');
  assert.throws(()=>validateDonorRecord({...record,qualificationStatus:'write-enabled'}));
  assert.equal(validateDonorRecord({...record,qualificationStatus:undefined}).qualificationStatus,undefined);
});
test('AU-STAGING : les donneurs en lecture seule sont exclus des propositions d’insertion',()=>{
  const plan=planStoredRack2DonorChoices([record],{sourceHash:hash,targetChainId:id});
  assert.equal(plan.targetCount,0);assert.equal(plan.suggestedId,null);
  assert.deepEqual(plan.options,[]);
  // A separately validated LP proof may later unlock this exact pair without
  // deleting and re-importing its read-only source. No proof => still blocked.
  const attested=planStoredRack2DonorChoices([record],{sourceHash:hash,
    targetChainId:id,crossSessionIds:[record.id]});
  assert.equal(attested.targetCount,1);
});
test('AU-STAGING : seuls les donneurs source distincte et au format AU sont proposés au laboratoire',async()=>{
  const vault=new LocalRack2DonorVault({indexedDB:null});
  vault.run=async()=>[];
  await assert.rejects(vault.listStagedAUForTarget(bytes,{targetChainId:id}));
});
test('AU-STAGING : prototype vérifié mais jamais appliqué à la session de travail',async()=>{
  const original=bytes.slice();
  await assert.rejects(planExperimentalAUCopy(bytes,record,id),/intégrité|Essai AU/);
  await assert.rejects(planExperimentalAUCopy(null,record,id));
  await assert.rejects(planExperimentalAUCopy(bytes,record,'KICK'));
  assert.deepEqual(original,bytes);
  const code=String(planExperimentalAUCopy);
  assert.match(code,/experimentGraftQualifiedAU\(/);
  assert.match(code,/nativeWriteAuthorized:false/);
  assert.match(code,/userLiveProfessorValidation:false/);
});
test('AU-STAGING : interface séparant archivage, export expérimental et insertion',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  const html=readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
  assert.match(html,/rack2-donor-au-archive/);
  assert.match(html,/rack2-donor-au-saved/);
  assert.match(html,/rack2-donor-au-experiment/);
  assert.match(app,/donorAUArchive\.onclick = async/);
  assert.match(app,/donorAUExperiment\.onclick = async/);
  assert.match(app,/qualificationStatus:'read-only-au'/);
  assert.match(app,/planExperimentalAUCopy\(/);
  assert.match(app,/downloadRack2Copy\(filename,preview\.bytes\)/);
  assert.match(app,/donorApply\.disabled = true/);
  assert.doesNotMatch(app,/experimentGraftQualifiedAU\(/);
  // Regression: the old catch block must not reference a try-scoped workspace.
  assert.match(app,/donorFile\.onchange = async event => \{\n  const request = \+\+rack2DonorRequest;\n  const workspace = rack2Workspace;/);
});
