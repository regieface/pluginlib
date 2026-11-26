import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {inspectLocalAUApprovalProvenance,formatLocalAUApprovalProvenance} from
  '../lprep/lprep-rack2-au-provenance.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const a='a'.repeat(64),b='b'.repeat(64),c='c'.repeat(64),d='d'.repeat(64);
const donor=()=>({id:`${a}|product|AU-example`,sourceHash:a,donorHash:b,
  productId:'product',productName:'Exemple',pluginTypeId:'AU-example',
  pluginName:'Plugin Exemple',chainId:'5e42d70100000000',chainName:'KICK',
  hostFormat:'AU',qualificationStatus:'read-only-au',
  sourceBytes:new Uint8Array(96).fill(1),donorBytes:new Uint8Array(128).fill(2)});
const receipt=()=>({kind:'lprep-au-lp-manual-test-v1',id:`${a}|${b}`,
  beforeSha:a,afterSha:b,testedTargetSha:c,testedResultSha:d,
  chainId:'5e42d70100000000',pluginTypeId:'AU-example',
  pluginId:'7b78640200000000',lpVersion:'2026.1.0',
  inputCount:1,outputCount:1,userConfirmedLPTest:true,userConfirmedReopening:true});
const sampleReport=()=>({kind:'lprep-au-provenance-read-only-v1',
  productName:'Exemple',pluginName:'Plugin Exemple',
  inputCount:1,inputs:1,outputs:1,lpVersion:'2026.1.0',
  beforeSha:a,afterSha:b,testedTargetSha:c,testedResultSha:d,
  testedChainId:'5e42d70100000000',userDeclaredLPTest:true,
  lpTestCryptographicallyAuthenticated:false,licenceVerified:false,
  newAuthorizationGranted:false});
test('AU-PROVENANCE-07: attestation manquante refusée',async()=>{
  await assert.rejects(inspectLocalAUApprovalProvenance(donor(),null));
});
test('AU-PROVENANCE-07: donneur incomplet ou non AU rejeté',async()=>{
  await assert.rejects(inspectLocalAUApprovalProvenance(null,receipt()));
  await assert.rejects(inspectLocalAUApprovalProvenance({...donor(),hostFormat:'VST3'},receipt()));
  await assert.rejects(inspectLocalAUApprovalProvenance({...donor(),qualificationStatus:undefined},receipt()));
  await assert.rejects(inspectLocalAUApprovalProvenance({...donor(),sourceBytes:undefined},receipt()));
});
test('AU-PROVENANCE-07: empreintes inventées rejetées avant preuve native',async()=>{
  await assert.rejects(inspectLocalAUApprovalProvenance(donor(),receipt()),/empreintes/);
});
test('AU-PROVENANCE-07: identité de paire divergente rejetée',async()=>{
  await assert.rejects(inspectLocalAUApprovalProvenance(donor(),{...receipt(),afterSha:c,id:`${a}|${c}`}));
});
test('AU-PROVENANCE-07: aucun contournement par déclaration LP incomplète',async()=>{
  await assert.rejects(inspectLocalAUApprovalProvenance(donor(),{...receipt(),userConfirmedReopening:false}));
  await assert.rejects(inspectLocalAUApprovalProvenance(donor(),{...receipt(),userConfirmedLPTest:false}));
});
test('AU-PROVENANCE-07: sortie ne révèle pas de contenus privés',()=>{
  const text=formatLocalAUApprovalProvenance(sampleReport());
  assert.match(text,/Attestation locale/);assert.match(text,/non authentifiée/);
  assert.match(text,/Aucune licence attestée, aucune nouvelle autorisation/);
  assert.ok(text.includes(a));assert.ok(text.includes(b));
  assert.doesNotMatch(text,/Uint8Array|sourceBytes|donorBytes|pluginState/);
});
test('AU-PROVENANCE-07: rapport forgé en droit ou licence refuse',()=>{
  for(const invalid of [
    {...sampleReport(),newAuthorizationGranted:true},
    {...sampleReport(),licenceVerified:true},
    {...sampleReport(),lpTestCryptographicallyAuthenticated:true},
    {...sampleReport(),userDeclaredLPTest:false},
    {...sampleReport(),beforeSha:'invalide'},
    {...sampleReport(),kind:'other'},null])
    assert.throws(()=>formatLocalAUApprovalProvenance(invalid));
});
test('AU-PROVENANCE-07: vue reliée à une relecture du coffre puis preuve native',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  const html=readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
  assert.match(html,/id="rack2-donor-au-provenance"/);
  assert.match(app,/donorAUProvenance\.onclick = async/);
  assert.match(app,/const current=\(await auApprovalVault\.list\(\)\)\.find/);
  assert.match(app,/inspectLocalAUApprovalProvenance\(record,current\)/);
  assert.match(app,/formatLocalAUApprovalProvenance\(report\)/);
  assert.match(app,/donorAUProvenance\.disabled = !selectedAUApproval\(\)/);
  assert.doesNotMatch(app.slice(app.indexOf('donorAUProvenance.onclick'),app.indexOf('donorAURevoke.onclick')),/\.save\(|insertAttestedNativeAU\(/);
});
test('AU-PROVENANCE-07: confirmation ne sauvegarde plus après changement de sélection',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  const approval=app.slice(app.indexOf('donorAUApprove.onclick'),app.indexOf('donorAUProvenance.onclick'));
  assert.match(approval,/await sha256Rack2\(workspace\.toRack2Copy\(\)\)/);
  assert.match(approval,/donorAUReopenedFile\.files\?\.\[0\]!==file/);
  assert.match(approval,/donorAUSaved\.value!==record\.id/);
  assert.match(approval,/request!==rack2DonorRequest/);
  const beforeSave=approval.slice(0,approval.indexOf('auApprovalVault.save(approval,{canWrite})'));
  assert.match(beforeSave.slice(beforeSave.indexOf('const canWrite')),/request===rack2DonorRequest/);
});
