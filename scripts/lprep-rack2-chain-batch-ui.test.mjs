import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {LocalRack2DonorVault,prepareDonorRecord} from '../lprep/lprep-rack2-donor-vault.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const html=readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
const auF6='AudioUnit-F6-RTA (m)-f8604374-5b426b63';
const auRc='AudioUnit-RCompressor (m)-371320d3-5f547263';
const r=()=>new Uint8Array(400).fill(3);
function fakeVault(records){
 const vault=new LocalRack2DonorVault({indexedDB:{}});
 vault.run=async (_mode,callback)=>callback({getAll:()=>{
   const request={result:records};queueMicrotask(()=>request.onsuccess?.());return request;
 }});
 return vault;
}
async function dummyPair(){
 const a=r(),b=r(),c=r();b[100]=2;c[100]=4;
 const first=await prepareDonorRecord(a,b,{id:'f6',name:'F6'},{
  chainId:'0011223344556677',chainName:'KICK',pluginTypeId:auF6,pluginName:'F6-RTA (m)',hostFormat:'AU'});
 const second=await prepareDonorRecord(b,c,{id:'rcomp',name:'RCompressor'},{
  chainId:'0011223344556677',chainName:'KICK',pluginTypeId:auRc,pluginName:'RCompressor (m)',hostFormat:'AU'});
 return {first,second};
}
test('CHAINE-ATOME UI : commande visible mais désactivée par défaut',()=>{
 assert.match(html,/id="rack2-donor-chain-atomic"[^>]+disabled/);
 assert.match(app,/donorAtomicChain\.disabled = atomicPairs\.length !== 1/);
 assert.match(app,/listAtomicMonoChainsForSource\(/);
 assert.match(app,/previewAtomicDocumentedMonoChain\(donors,targetChainId\)/);
 assert.match(app,/insertAtomicDocumentedMonoChain\(donors,targetChainId\)/);
 assert.match(app,/confirm\(`Créer F6 → RCompressor/);
 assert.match(app,/rack2Workspace!==workspace \|\| nativeDonorSelectedChain\(\)!==targetChainId/);
});
test('CHAINE-ATOME coffre : références enchaînées mais faux rack2 refusés sans mutation',async()=>{
 const {first,second}=await dummyPair();
 const vault=fakeVault([first,second]);
 const before=first.donorBytes.slice();
 const found=await vault.listAtomicMonoChainsForSource(r(),{targetChainId:'5e42d70100000000'});
 assert.deepEqual(found,[]);
 assert.deepEqual(first.donorBytes,before);
});
test('CHAINE-ATOME coffre : altération SHA bloquée même dans candidat non autorisé',async()=>{
 const {first,second}=await dummyPair();
 const forged={...second,donorBytes:second.donorBytes.slice()};forged.donorBytes[8]^=100;
 const vault=fakeVault([first,forged]);
 await assert.rejects(vault.listAtomicMonoChainsForSource(r(),{targetChainId:'5e42d70100000000'}),/altéré/);
});
test('CHAINE-ATOME coffre : doublons et mauvaise sélection bloqués',async()=>{
 const {first,second}=await dummyPair();
 const vault=fakeVault([first,second,second]);
 await assert.rejects(vault.listAtomicMonoChainsForSource(r(),{targetChainId:'5e42d70100000000'}),/dupliqués/);
 await assert.rejects(vault.listAtomicMonoChainsForSource(r(),{targetChainId:'non valide'}),/explicites/);
});

test('MULTI-NATIVE : UI unique, deux donneurs distincts, confirmation et copie',()=>{
 assert.match(html,/id="rack2-donor-multi-f6"[^>]+disabled/);
 assert.match(app,/donorMultiF6\.disabled = mixedPairs\.length !== 1/);
 assert.match(app,/listAtomicMixedF6ForSource\(/);
 assert.match(app,/previewAtomicDocumentedMixedF6\(donors,selectedAtStart\)/);
 assert.match(app,/insertAtomicDocumentedMixedF6\(donors,selectedAtStart\)/);
 assert.match(app,/confirm\(`Insérer F6 mono/);
 assert.match(app,/JSON\.stringify\(chainSelectionIds\(\)\)!==JSON\.stringify\(selectedAtStart\)/);
});
test('MULTI-NATIVE : deux donneurs invalides ne deviennent jamais compatibles',async()=>{
 const {first}=await dummyPair();
 const vault=fakeVault([first]);
 const result=await vault.listAtomicMixedF6ForSource(r(),{
   targetChainIds:['5e42d70100000000','0011223344556677']});
 assert.deepEqual(result,[]);
});
test('MULTI-NATIVE : doublon et sélection invalide refusés dans le coffre',async()=>{
 const {first}=await dummyPair();
 const vault=fakeVault([first,first]);
 await assert.rejects(vault.listAtomicMixedF6ForSource(r(),{
   targetChainIds:['5e42d70100000000','0011223344556677']}),/dupliqués/);
 await assert.rejects(vault.listAtomicMixedF6ForSource(r(),{
   targetChainIds:['5e42d70100000000','5e42d70100000000']}),/deux chaînes/);
});
