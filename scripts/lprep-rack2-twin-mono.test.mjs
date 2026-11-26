import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {planAtomicDocumentedTwinMonoF6} from '../lprep/lprep-rack2-chain-batch.mjs';
import {Rack2Workspace} from '../lprep/lprep-rack2-workspace.mjs';
import {LocalRack2DonorVault,prepareDonorRecord} from '../lprep/lprep-rack2-donor-vault.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const bad=new Uint8Array(400).fill(19);
const a='16d20a0100000000',b='0022334455667788';
const sample={referenceBefore:bad,monoAfter:bad,appendBefore:bad,secondAfter:bad};
const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const html=readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
const vaultCode=readFileSync(new URL('../lprep/lprep-rack2-donor-vault.mjs',import.meta.url),'utf8');
const f6='AudioUnit-F6-RTA (m)-f8604374-5b426b63';
function fakeVault(records){
 const vault=new LocalRack2DonorVault({indexedDB:{}});
 vault.run=async(_mode,callback)=>callback({getAll:()=>{
   const request={result:records};queueMicrotask(()=>request.onsuccess?.());return request;
 }});
 return vault;
}
async function records(){
 const src=bad.slice(),first=bad.slice(),second=bad.slice();
 first[30]=1;second[30]=2;
 const product={id:'waves-f6',name:'F6'};
 const summary={chainId:a,chainName:'KICK',pluginTypeId:f6,pluginName:'F6-RTA (m)',hostFormat:'AU'};
 const firstRecord=await prepareDonorRecord(src,first,product,summary);
 const secondRecord=await prepareDonorRecord(first,second,product,summary);
 return {firstRecord,secondRecord};
}
test('MULTI-MONO : sélection unique de deux chaînes et paire LP exacte exigées',()=>{
 for(const ids of [null,[],[a],[a,a],[a,'zzzzzzzzzzzzzzzz'],[a,b,a]])
  assert.throws(()=>planAtomicDocumentedTwinMonoF6(bad,ids,sample));
 const disconnected=bad.slice();disconnected[15]^=1;
 assert.throws(()=>planAtomicDocumentedTwinMonoF6(bad,[a,b],{
  ...sample,appendBefore:disconnected}),/continuité exacte/);
});
test('MULTI-MONO : aucun tampon modifié après un refus',()=>{
 const inputs=Array.from({length:5},()=>bad.slice());
 const clones=inputs.map(x=>x.slice());
 assert.throws(()=>planAtomicDocumentedTwinMonoF6(inputs[0],[a,b],{
  referenceBefore:inputs[1],monoAfter:inputs[2],appendBefore:inputs[3],secondAfter:inputs[4]}));
 inputs.forEach((x,i)=>assert.deepEqual(x,clones[i]));
});
test('MULTI-MONO : deux greffes natives vérifiées, aucun UID créé',()=>{
 const code=String(planAtomicDocumentedTwinMonoF6);
 assert.match(code,/planGuardedCrossSessionF6Insertion\(source,empty,first,ordered\[0\]\.id\)/);
 assert.match(code,/experimentGraftDistinctMonoF6FromSecondInstance\(/);
 assert.match(code,/new Set\(ids\)\.size!==2/);
 assert.match(code,/sameBytes\(first,linked\)/);
 assert.match(code,/links\(done\)!==links\(original\)/);
});
test('MULTI-MONO : aucune option active sans deux donneurs valides et liés',async()=>{
 const {firstRecord,secondRecord}=await records();
 const found=await fakeVault([firstRecord,secondRecord]).listAtomicTwinMonoF6ForSource(bad,{
  targetChainIds:[a,b],productId:'waves-f6'});
 assert.deepEqual(found,[]); // fake .rack2 cannot pass the native writers
 const unlinked=await fakeVault([firstRecord]).listAtomicTwinMonoF6ForSource(bad,{
  targetChainIds:[a,b]});
 assert.deepEqual(unlinked,[]);
});
test('MULTI-MONO : donneur altéré, doublon et sélection erronée sont bloqués',async()=>{
 const {firstRecord,secondRecord}=await records();
 const corrupt={...secondRecord,donorBytes:secondRecord.donorBytes.slice()};
 corrupt.donorBytes[12]^=8;
 const vault=fakeVault([firstRecord,corrupt]);
 await assert.rejects(vault.listAtomicTwinMonoF6ForSource(bad,{targetChainIds:[a,b]}),/intégrité/);
 const duplicate=fakeVault([firstRecord,firstRecord]);
 await assert.rejects(duplicate.listAtomicTwinMonoF6ForSource(bad,{targetChainIds:[a,b]}),/dupliqués/);
 await assert.rejects(duplicate.listAtomicTwinMonoF6ForSource(bad,{targetChainIds:[a,a]}),/deux chaînes/);
});
test('MULTI-MONO : dialogue, confirmation unique, adoption et export copie',()=>{
 assert.match(html,/id="rack2-donor-multi-mono"[^>]+disabled/);
 assert.match(app,/donorTwinMonoF6\.disabled = twinMonoPairs\.length !== 1/);
 assert.match(app,/previewAtomicDocumentedTwinMonoF6\(donors,selectedAtStart\)/);
 assert.match(app,/insertAtomicDocumentedTwinMonoF6\(donors,selectedAtStart\)/);
 assert.match(app,/new Set\(preview\.addedPlugins\.map\(p=>p\.id\)\)\.size!==2/);
 assert.match(app,/Exporter ensuite une NOUVELLE COPIE \.rack2/);
 assert.match(app,/JSON\.stringify\(chainSelectionIds\(\)\)!==JSON\.stringify\(selectedAtStart\)/);
 assert.match(vaultCode,/first\.donorHash!==second\.sourceHash/);
 assert.equal(typeof Rack2Workspace.prototype.previewAtomicDocumentedTwinMonoF6,'function');
 assert.equal(typeof Rack2Workspace.prototype.insertAtomicDocumentedTwinMonoF6,'function');
});
