import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {LocalRack2DonorVault,prepareDonorRecord} from '../lprep/lprep-rack2-donor-vault.mjs';
if (!globalThis.crypto) globalThis.crypto = webcrypto;

const product = {id:'test-product',name:'Test Product'};
const summary={chainId:'0123456789abcdef',chainName:'KICK',
  pluginTypeId:'AudioUnit-Test-Donneur11',pluginName:'Test AU mono',hostFormat:'AU'};
async function donor(index=1, productId='test-product'){
  return prepareDonorRecord(new Uint8Array(100).fill(8),
    new Uint8Array(140).fill(index), {...product,id:productId}, summary);
}
function fixture(initial=[]){
  let records=structuredClone(initial), writeCount=0, readHook=()=>{},getHook=()=>{};
  const modes=[];
  const req=result=>{
    const q={result:structuredClone(result)};
    queueMicrotask(()=>q.onsuccess?.());return q;
  };
  const vault=new LocalRack2DonorVault({indexedDB:null});
  vault.run=async(mode, callback)=>{
    modes.push(mode);
    return callback({
      getAll:()=>{readHook();return req(records);},
      get:id=>{getHook();return req(records.find(x=>x.id===id));},
      add:item=>{
        if(records.some(x=>x.id===item.id))
          throw new Error('Indexé : ID déjà existant');
        writeCount++;records.push(structuredClone(item));return req(undefined);
      },
      put:item=>{
        writeCount++;const i=records.findIndex(x=>x.id===item.id);
        if(i<0) throw new Error('Modèle absent');
        records[i]=structuredClone(item);return req(undefined);
      },
      delete:id=>{
        writeCount++;records=records.filter(x=>x.id!==id);return req(undefined);
      }
    });
  };
  return {vault,modes,get:()=>structuredClone(records),writes:()=>writeCount,
    onRead:fn=>readHook=fn,onGet:fn=>getHook=fn};
}

test('DONNEUR-11 : contrôle et ajout sont une seule transaction readwrite',async()=>{
  const r=await donor(),f=fixture();
  assert.equal(await f.vault.save(r),true);
  assert.deepEqual(f.modes,['readwrite']);assert.equal(f.writes(),1);
  assert.deepEqual(f.get(),[r]);
});
test('DONNEUR-11 : sauvegarde répétée strictement identique reste sans mutation',async()=>{
  const r=await donor(),f=fixture([r]);
  assert.equal(await f.vault.save(r),false);assert.equal(f.writes(),0);
  assert.deepEqual(f.modes,['readwrite']);
});
test('DONNEUR-11 : une autre version du même identifiant est refusée dans la transaction',async()=>{
  const a=await donor(1),b=await donor(2),f=fixture([b]);
  await assert.rejects(f.vault.save(a),/Une autre version/);
  assert.equal(f.writes(),0);assert.deepEqual(f.get(),[b]);
});
test('DONNEUR-11 : archive au même SHA déclaré mais octets divergents refuse la sauvegarde',async()=>{
  const a=await donor(1),corrupt={...a,donorBytes:new Uint8Array(a.donorBytes).fill(44)};
  const f=fixture([corrupt]);
  await assert.rejects(f.vault.save(a),/Une autre version/);
  assert.equal(f.writes(),0);
});
test('DONNEUR-11 : migration explicite ajoute uniquement AVANT au modèle ancien',async()=>{
  const r=await donor(),legacy={...r};delete legacy.sourceBytes;
  const f=fixture([legacy]);
  assert.equal(await f.vault.save(r),true);assert.equal(f.writes(),1);
  assert.deepEqual(f.get()[0].sourceBytes,r.sourceBytes);
  assert.deepEqual(f.get()[0].donorBytes,legacy.donorBytes);
  assert.deepEqual(f.modes,['readwrite']);
});
test('DONNEUR-11 : migration d’un donneur modifié entre consultations refusée',async()=>{
  const r=await donor(),legacy={...r,chainName:'OH'};delete legacy.sourceBytes;
  const f=fixture([legacy]);
  await assert.rejects(f.vault.save(r),/Métadonnées/);
  assert.equal(f.writes(),0);
});
test('DONNEUR-11 : référence source déjà archivée divergente est refusée',async()=>{
  const r=await donor();
  const old={...r,sourceBytes:new Uint8Array(r.sourceBytes).fill(27)};
  const f=fixture([old]);
  await assert.rejects(f.vault.save(r),/Référence source archivée/);
  assert.equal(f.writes(),0);
});
test('DONNEUR-11 : limite par session vérifiée dans la transaction elle-même',async()=>{
  const r=await donor(1,'last');
  const full=Array.from({length:32},(_,i)=>({...r,
    id:`${r.sourceHash}|prod-${i}|${r.pluginTypeId}`,productId:`prod-${i}`}));
  const f=fixture(full);
  await assert.rejects(f.vault.save(r),/Limite de modèles/);
  assert.equal(f.writes(),0);assert.equal(f.get().length,32);
});
test('DONNEUR-11 : registre corrompu/dupliqué refuse l’ajout',async()=>{
  const r=await donor();
  for(const raw of [[{...r,hostFormat:'bad'}],[r,r]]){
    const f=fixture(raw);
    await assert.rejects(f.vault.save(await donor(2,'other')));
    assert.equal(f.writes(),0);
  }
});
test('DONNEUR-11 : suppression compare et retire le modèle exact en readwrite',async()=>{
  const r=await donor(),f=fixture([r]);
  assert.equal(await f.vault.delete(r.id,{expectedRecord:r}),true);
  assert.equal(f.writes(),1);assert.deepEqual(f.get(),[]);
  assert.deepEqual(f.modes,['readwrite']);
});
test('DONNEUR-11 : modèle changé avec le même ID => suppression refusée',async()=>{
  const r=await donor(),changed={...r,chainName:'OH'},f=fixture([changed]);
  await assert.rejects(f.vault.delete(r.id,{expectedRecord:r}),/remplacé ou retiré/);
  assert.deepEqual(f.get(),[changed]);assert.equal(f.writes(),0);
});
test('DONNEUR-11 : changement des octets opaques sans changement de hash déclaré => refus',async()=>{
  const r=await donor(),changed={...r,donorBytes:new Uint8Array(r.donorBytes).fill(16)};
  const f=fixture([changed]);
  await assert.rejects(f.vault.delete(r.id,{expectedRecord:r}),/remplacé ou retiré/);
  assert.equal(f.writes(),0);
});
test('DONNEUR-11 : sélection devenue invalide pendant la lecture bloque la suppression',async()=>{
  const r=await donor(),f=fixture([r]);let active=true;
  f.onGet(()=>active=false);
  await assert.rejects(f.vault.delete(r.id,{expectedRecord:r,canWrite:()=>active}),/Contexte/);
  assert.equal(f.writes(),0);assert.deepEqual(f.get(),[r]);
});
test('DONNEUR-11 : suppression absente idempotente, mais attendu absent refusé',async()=>{
  const r=await donor(),f=fixture();
  assert.equal(await f.vault.delete(r.id),false);
  await assert.rejects(f.vault.delete(r.id,{expectedRecord:r}),/remplacé ou retiré/);
  assert.equal(f.writes(),0);
});
test('DONNEUR-11 : précontrôle strict du contexte et de l’identifiant',async()=>{
  const r=await donor(),f=fixture([r]);
  await assert.rejects(f.vault.delete('invalide',{expectedRecord:r}));
  await assert.rejects(f.vault.delete(r.id,{expectedRecord:{...r,id:'other'}}));
  await assert.rejects(f.vault.delete(r.id,{canWrite:true}),/Garde/);
  assert.equal(f.writes(),0);assert.deepEqual(f.modes,[]);
});
test('DONNEUR-11 : interface passe la preuve attendue et recontrôle la sélection',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  assert.match(app,/donorVault\.delete\(record\.id,\{expectedRecord:record,canWrite:canDelete\}\)/);
  assert.match(app,/auApprovalVault\.delete\(localAUApproval\.id,[\s\S]{0,120}expectedApproval:localAUApproval,canWrite:canDelete/);
  assert.match(app,/const canDelete = \(\) => request === rack2DonorRequest/);
});

test('DONNEUR-11 : suppression partielle signale une révocation déjà effectuée',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  assert.match(app,/let approvalRevoked = false/);
  assert.match(app,/if\(localAUApproval\) approvalRevoked = await auApprovalVault\.delete/);
  assert.match(app,/l.attestation AU a déjà été révoquée/);
});
