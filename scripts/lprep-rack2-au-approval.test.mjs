import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {confirmAUManualLPTest,matchingLocalAUApproval,validateLocalAUApproval,
  LocalAUApprovalVault,AU_LP_CONFIRMATION} from '../lprep/lprep-rack2-au-approval.mjs';
import {attestValidatedAUPair,planAttestedCrossSessionAUInsertion} from '../lprep/lprep-rack2-au-attested.mjs';
import {planStoredRack2DonorChoices} from '../lprep/lprep-rack2-donor-choices.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const h=x=>x.repeat(64),shaA=h('a'),shaB=h('b'),shaC=h('c'),shaD=h('d');
const chainId='5e42d70100000000',pluginId='7b78640200000000';
const sample=()=>({kind:'lprep-au-lp-manual-test-v1',id:`${shaA}|${shaB}`,
  beforeSha:shaA,afterSha:shaB,testedTargetSha:shaC,testedResultSha:shaD,
  chainId,pluginTypeId:'AudioUnit-Example-abc',pluginId,lpVersion:'2026.1.0',
  inputCount:1,outputCount:1,userConfirmedLPTest:true,userConfirmedReopening:true});
const evidence={pluginTypeId:'AudioUnit-Example-abc',pluginId,appVersion:'2026.1.0',
  inputCount:1,outputCount:1,nativeNodesVerified:4,opaqueStateVerified:true,
  snapshotStateVerified:true,hostFormat:'AU',insertedPosition:0,nativeWriteAuthorized:false};
const source=new Uint8Array(100).fill(1),donor=new Uint8Array(110).fill(2);
const readOnlyRecord={id:`${shaA}|p|AudioUnit-Example-abc`,sourceHash:shaA,donorHash:shaB,
  productId:'p',productName:'Example',pluginTypeId:'AudioUnit-Example-abc',
  pluginName:'Example',chainName:'KICK',chainId,hostFormat:'AU',
  qualificationStatus:'read-only-au',sourceBytes:source,donorBytes:donor};
test('AU-APPROVAL: schema versionné, pureté et copie défensive',()=>{
  const original=sample();const checked=validateLocalAUApproval(original);
  assert.deepEqual(checked,original);assert.notStrictEqual(checked,original);
  assert.ok(Object.isFrozen(checked));
  assert.equal(checked.userConfirmedLPTest,true);
  original.pluginTypeId='falsifié';assert.equal(checked.pluginTypeId,'AudioUnit-Example-abc');
});
test('AU-APPROVAL: refuse champs inconnus, absence de confirmation et faux formats',()=>{
  const bad=[{...sample(),kind:'other'}, {...sample(),newRight:true},
    {...sample(),userConfirmedLPTest:false}, {...sample(),userConfirmedReopening:false},
    {...sample(),id:'wrong'}, {...sample(),pluginId:'invalide'},
    {...sample(),lpVersion:'2027.0.0'}, {...sample(),beforeSha:'z'.repeat(64)},
    {...sample(),testedTargetSha:shaA}, {...sample(),testedTargetSha:shaD},
    {...sample(),inputCount:0}, {...sample(),outputCount:3},
    {...sample(),chainId:'KICK'}, {...sample(),pluginTypeId:'\nX'},
    {...sample(),inputCount:'1'}, {}, null];
  for(const invalid of bad)assert.throws(()=>validateLocalAUApproval(invalid));
});
test('AU-APPROVAL: paire SHA exacte et gardes natives strictes',()=>{
  assert.equal(matchingLocalAUApproval(sample(),shaA,shaB,evidence).pluginId,pluginId);
  for(const mismatch of [
    ()=>matchingLocalAUApproval(sample(),shaB,shaA,evidence),
    ()=>matchingLocalAUApproval(sample(),shaA,shaC,evidence),
    ()=>matchingLocalAUApproval(sample(),shaA,shaB,{...evidence,pluginId:chainId}),
    ()=>matchingLocalAUApproval(sample(),shaA,shaB,{...evidence,opaqueStateVerified:false}),
    ()=>matchingLocalAUApproval(sample(),shaA,shaB,{...evidence,snapshotStateVerified:false}),
    ()=>matchingLocalAUApproval(sample(),shaA,shaB,{...evidence,nativeNodesVerified:3}),
    ()=>matchingLocalAUApproval(sample(),shaA,shaB,{...evidence,hostFormat:'VST3'}),
    ()=>matchingLocalAUApproval(sample(),shaA,shaB,{...evidence,insertedPosition:1}),
    ()=>matchingLocalAUApproval(sample(),shaA,shaB,{...evidence,nativeWriteAuthorized:true})
  ])assert.throws(mismatch);
});
test('AU-APPROVAL: aucun retour LP ne suffit sans assertion explicite',async()=>{
  const raw=source.slice();
  await assert.rejects(confirmAUManualLPTest(source,readOnlyRecord,chainId,donor),/Confirmation explicite/);
  await assert.rejects(confirmAUManualLPTest(source,readOnlyRecord,chainId,donor,
    {confirmationPhrase:'oui'}),/Confirmation explicite/);
  await assert.rejects(confirmAUManualLPTest(source,readOnlyRecord,'KICK',donor,
    {confirmationPhrase:AU_LP_CONFIRMATION}));
  await assert.rejects(confirmAUManualLPTest(source,readOnlyRecord,chainId,donor,
    {confirmationPhrase:AU_LP_CONFIRMATION}));
  assert.deepEqual(source,raw);
});
test('AU-APPROVAL: candidat sans attestation reste en lecture seule dans le sélecteur',()=>{
  const result=planStoredRack2DonorChoices([readOnlyRecord],{sourceHash:shaC,targetChainId:chainId});
  assert.equal(result.targetCount,0);assert.equal(result.nativeWriteAuthorized,false);
});
test('AU-APPROVAL: ni paire non prouvée ni JSON forgé ne contournent le writer',async()=>{
  await assert.rejects(attestValidatedAUPair(source,donor,sample()));
  await assert.rejects(planAttestedCrossSessionAUInsertion(source,source,donor,chainId,sample()));
  assert.deepEqual(source,new Uint8Array(100).fill(1));
});
test('AU-APPROVAL: stockage séparé, lecture, idempotence, refus conflit et retrait',async()=>{
  const vault=new LocalAUApprovalVault({indexedDB:null});
  let stored=[];
  vault.run=async(mode,fn)=>{
    const request=v=>{const q={result:v};queueMicrotask(()=>q.onsuccess?.());return q;};
    return fn({getAll:()=>request(structuredClone(stored)),
      get:id=>request(structuredClone(stored.find(x=>x.id===id))),
      add:v=>{assert.equal(mode,'readwrite');stored.push(structuredClone(v));return request(undefined);},
      delete:id=>{stored=stored.filter(x=>x.id!==id);return request(undefined);}});
  };
  assert.deepEqual(await vault.list(),[]);
  assert.equal(await vault.save(sample()),true);
  assert.equal(await vault.save(sample()),false);
  assert.equal((await vault.list()).length,1);
  await assert.rejects(vault.save({...sample(),pluginTypeId:'AudioUnit-other'}));
  await assert.rejects(vault.delete('invalid'));
  await vault.delete(sample().id);
  assert.equal((await vault.list()).length,0);
});
test('AU-APPROVAL: registre corrompu/doublonné/volumineux refusé fermé',async()=>{
  const vault=new LocalAUApprovalVault({indexedDB:null});
  vault.run=async()=>[sample(),sample()];
  await assert.rejects(vault.list(),/dupliqué/);
  vault.run=async()=>Array(65).fill(sample());
  await assert.rejects(vault.list(),/anormal/);
  vault.run=async()=>[{...sample(),userConfirmedLPTest:false}];
  await assert.rejects(vault.list());
});
test('AU-APPROVAL: branchement UI, export copie et révocation sans accès licence',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  const html=readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
  const vault=readFileSync(new URL('../lprep/lprep-rack2-donor-vault.mjs',import.meta.url),'utf8');
  const ws=readFileSync(new URL('../lprep/lprep-rack2-workspace.mjs',import.meta.url),'utf8');
  assert.match(html,/id="rack2-donor-au-reopened-file"/);
  assert.match(html,/id="rack2-donor-au-lp-confirmed"/);
  assert.match(html,/id="rack2-donor-au-approve"/);
  assert.match(html,/id="rack2-donor-au-revoke"/);
  assert.match(app,/confirmAUManualLPTest\(/);
  assert.match(app,/auApprovalVault\.save\(approval,\{canWrite\}\)/);
  assert.match(app,/auApprovalVault\.delete\(approval\.id,\{canWrite,expectedApproval:approval\}\)/);
  assert.match(app,/auApprovalVault\.list\(\)/);
  assert.match(vault,/planAttestedCrossSessionAUInsertion\(/);
  assert.match(ws, /!unchanged\(\) \|\| !\(await canCommit\(\)\) \|\| !unchanged\(\)/);
  assert.match(app,/downloadRack2Copy\(filename,preview\.bytes\)/);
  assert.match(html,/export COPIE/);
});
