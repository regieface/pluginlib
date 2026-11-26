import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {LocalRack2DonorVault,prepareDonorRecord} from '../lprep/lprep-rack2-donor-vault.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const product={id:'fiche-test',name:'Produit original'};
const summary={chainId:'0123456789abcdef',chainName:'KICK',
  pluginTypeId:'AudioUnit-Test13',pluginName:'Plugin original',hostFormat:'AU'};
const source=new Uint8Array(100).fill(21);
async function make(){return prepareDonorRecord(source,new Uint8Array(120).fill(9),product,summary);}
function fixture(initial=[]){
  let records=structuredClone(initial),writes=0;
  const vault=new LocalRack2DonorVault({indexedDB:null});
  const request=value=>{const r={result:structuredClone(value)};
    queueMicrotask(()=>r.onsuccess?.());return r;};
  vault.run=async(mode,fn)=>fn({
    getAll:()=>request(records),
    add:value=>{writes++;records.push(structuredClone(value));return request(undefined);},
    put:value=>{writes++;records=records.map(r=>r.id===value.id?structuredClone(value):r);
      return request(undefined);}
  });
  return {vault,writes:()=>writes,records:()=>structuredClone(records)};
}
test('DONNEUR-13 : relance du même enregistrement est idempotente',async()=>{
  const r=await make(),f=fixture([r]);assert.equal(await f.vault.save(r),false);
  assert.equal(f.writes(),0);
});
for(const [field,value] of [
  ['productName','Produit changé'],['pluginName','Plugin changé'],
  ['chainId','abcdef0123456789'],['chainName','SNARE'],
  ['hostFormat','VST3'],['qualificationStatus','read-only-au']
]){
  test(`DONNEUR-13 : doublon aux métadonnées contradictoires (${field}) est refusé`,async()=>{
    const r=await make(),stored={...r,[field]:value},f=fixture([stored]);
    await assert.rejects(f.vault.save(r),/Métadonnées du donneur enregistré contradictoires/);
    assert.equal(f.writes(),0);assert.deepEqual(f.records(),[stored]);
  });
}
test('DONNEUR-13 : migration d’ancienne référence intacte reste autorisée',async()=>{
  const r=await make(),legacy={...r};delete legacy.sourceBytes;
  const f=fixture([legacy]);assert.equal(await f.vault.save(r),true);
  assert.deepEqual(f.records()[0].sourceBytes,r.sourceBytes);
  assert.equal(f.writes(),1);
});
test('DONNEUR-13 : inventaire exact source intact reste visible en lecture seule',async()=>{
  const r=await make(),f=fixture([r]);
  const list=await f.vault.listReusableForSource(source);
  assert.equal(list.records.length,1);assert.equal(list.records[0].id,r.id);
  assert.deepEqual(list.crossSessionIds,[]);
  assert.equal(f.writes(),0);
});
test('DONNEUR-13 : inventaire exact source refuse un donneur aux octets corrompus',async()=>{
  const r=await make(),altered={...r,donorBytes:new Uint8Array(r.donorBytes).fill(11)},f=fixture([altered]);
  await assert.rejects(f.vault.listReusableForSource(source),/Intégrité du donneur de cette session altérée/);
  assert.equal(f.writes(),0);
});
test('DONNEUR-13 : inventaire exact source refuse une référence AVANT corrompue',async()=>{
  const r=await make(),altered={...r,sourceBytes:new Uint8Array(r.sourceBytes).fill(16)},f=fixture([altered]);
  await assert.rejects(f.vault.listReusableForSource(source),/Intégrité du donneur de cette session altérée/);
  assert.equal(f.writes(),0);
});
test('DONNEUR-13 : ancien donneur sans AVANT ne masque pas une altération binaire',async()=>{
  const r=await make(),altered={...r,donorBytes:new Uint8Array(r.donorBytes).fill(8)};
  delete altered.sourceBytes;const f=fixture([altered]);
  await assert.rejects(f.vault.listReusableForSource(source),/Intégrité du donneur de cette session altérée/);
  assert.equal(f.writes(),0);
});
