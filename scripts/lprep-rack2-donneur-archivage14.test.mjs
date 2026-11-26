import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {LocalRack2DonorVault,prepareDonorRecord} from '../lprep/lprep-rack2-donor-vault.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const product={id:'donneur-14',name:'Test donneur 14'};
const meta={chainId:'0123456789abcdef',chainName:'KICK',pluginName:'AU de test',
  pluginTypeId:'AudioUnit-Fictionnel14',hostFormat:'AU'};
async function record(){return prepareDonorRecord(new Uint8Array(110).fill(8),
  new Uint8Array(116).fill(9),product,meta);}
function fixture(initial=[]){
  let records=structuredClone(initial),writes=0,intercept=()=>{};
  const requests=[];
  const request=val=>{const q={result:structuredClone(val)};
    queueMicrotask(()=>q.onsuccess?.());return q;};
  const vault=new LocalRack2DonorVault({indexedDB:null});
  vault.run=async(mode,fn)=>{
    requests.push(mode);
    return fn({
      getAll:()=>{intercept();return request(records);},
      add:x=>{writes++;records.push(structuredClone(x));return request(undefined);},
      put:x=>{writes++;records=records.map(v=>v.id===x.id?structuredClone(x):v);
        return request(undefined);}
    });
  };
  return {vault,writes:()=>writes,records:()=>structuredClone(records),requests,
    beforeRead:fn=>intercept=fn};
}
test('DONNEUR-14 : ajout refusé si confirmation déjà périmée',async()=>{
  const f=fixture();await assert.rejects(f.vault.save(await record(),{canWrite:()=>false}),
    /Contexte ou sélection modifiée/);
  assert.equal(f.writes(),0);assert.deepEqual(f.records(),[]);
});
test('DONNEUR-14 : ajout refusé si sélection change pendant lecture IndexedDB',async()=>{
  let valid=true;const f=fixture();f.beforeRead(()=>valid=false);
  await assert.rejects(f.vault.save(await record(),{canWrite:()=>valid}),/sélection modifiée/);
  assert.equal(f.writes(),0);
});
test('DONNEUR-14 : ajout autorisé si la garde reste vraie',async()=>{
  const f=fixture();assert.equal(await f.vault.save(await record(),{canWrite:()=>true}),true);
  assert.equal(f.writes(),1);assert.deepEqual(f.requests,['readwrite']);
});
test('DONNEUR-14 : migration AVANT refusée si sélection a changé pendant lecture',async()=>{
  const full=await record(),legacy={...full};delete legacy.sourceBytes;
  let valid=true;const f=fixture([legacy]);f.beforeRead(()=>valid=false);
  await assert.rejects(f.vault.save(full,{canWrite:()=>valid}),/sélection modifiée/);
  assert.equal(f.writes(),0);assert.deepEqual(f.records(),[legacy]);
});
test('DONNEUR-14 : migration AVANT autorisée si contexte toujours valide',async()=>{
  const full=await record(),legacy={...full};delete legacy.sourceBytes;
  const f=fixture([legacy]);assert.equal(await f.vault.save(full,{canWrite:()=>true}),true);
  assert.equal(f.writes(),1);assert.deepEqual(f.records()[0].sourceBytes,full.sourceBytes);
});
test('DONNEUR-14 : doublon idempotent ne donne pas une réussite si sélection a changé',async()=>{
  const full=await record(),f=fixture([full]);
  await assert.rejects(f.vault.save(full,{canWrite:()=>false}),/sélection modifiée/);
  assert.equal(f.writes(),0);
});
test('DONNEUR-14 : doublon idempotent conservé si contexte vrai',async()=>{
  const full=await record(),f=fixture([full]);
  assert.equal(await f.vault.save(full,{canWrite:()=>true}),false);
  assert.equal(f.writes(),0);
});
test('DONNEUR-14 : garde non fonction est refusée sans ouverture de transaction',async()=>{
  const f=fixture();
  await assert.rejects(f.vault.save(await record(),{canWrite:true}),/Garde d’archivage/);
  assert.equal(f.requests.length,0);
});
test('DONNEUR-14 : archivage AU reçoit une garde recontrôlant session, donneur et produit',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  assert.match(app,/const canArchive = \(\) =>[\s\S]{0,350}rack2UnapprovedAU===candidate && donorProduct\.value===product\.id/);
  assert.match(app,/donorVault\.save\(\{\.\.\.record,qualificationStatus:'read-only-au'\},\s*\{canWrite:canArchive\}\)/);
});
test('DONNEUR-14 : migration AVANT reçoit une garde de sélection et d’archive exacte',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  assert.match(app,/const canUpgrade = \(\) =>[\s\S]{0,390}rack2DonorRecords\.some\(item=>item===record\)/);
  assert.match(app,/donorVault\.save\(\{\.\.\.record,sourceBytes:source\},\{canWrite:canUpgrade\}\)/);
});
