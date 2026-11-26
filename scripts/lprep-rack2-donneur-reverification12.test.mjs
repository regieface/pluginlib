import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {LocalRack2DonorVault,prepareDonorRecord} from '../lprep/lprep-rack2-donor-vault.mjs';
if (!globalThis.crypto) globalThis.crypto=webcrypto;

const plugin={id:'source-de-test',name:'Donneur de test'};
const summary={chainId:'0123456789abcdef',chainName:'KICK',
  pluginTypeId:'AudioUnit-Test12',pluginName:'AU exemple',hostFormat:'AU'};
async function sample(index=1){
  return prepareDonorRecord(new Uint8Array(100).fill(3),new Uint8Array(115).fill(index),plugin,summary);
}
function fixture(initial){
  let value=initial?structuredClone(initial):undefined, reads=0;
  let beforeRead=()=>{};const modes=[];
  const vault=new LocalRack2DonorVault({indexedDB:null});
  vault.run=async(mode,callback)=>{
    modes.push(mode);
    return callback({
      get:id=>{
        reads++;beforeRead();
        const request={result:value?.id===id?structuredClone(value):undefined};
        queueMicrotask(()=>request.onsuccess?.());
        return request;
      }
    });
  };
  return {vault,modes,readCount:()=>reads,set:x=>value=x?structuredClone(x):undefined,
    onRead:callback=>beforeRead=callback};
}

test('DONNEUR-12 : modèle exact présent est accepté par une lecture sans écriture',async()=>{
  const a=await sample();const f=fixture(a);
  assert.equal(await f.vault.assertUnchanged(a),true);
  assert.deepEqual(f.modes,['readonly']);assert.equal(f.readCount(),1);
});
test('DONNEUR-12 : suppression dans un autre onglet bloque la copie périmée',async()=>{
  const a=await sample();const f=fixture();
  await assert.rejects(f.vault.assertUnchanged(a),/supprimé ou remplacé/);
  assert.deepEqual(f.modes,['readonly']);
});
test('DONNEUR-12 : même identifiant mais nouvel octet opaque est refusé',async()=>{
  const a=await sample(),b={...a,donorBytes:new Uint8Array(a.donorBytes).fill(42)};
  const f=fixture(b);
  await assert.rejects(f.vault.assertUnchanged(a),/supprimé ou remplacé/);
});
test('DONNEUR-12 : métadonnées modifiées sous le même ID sont refusées',async()=>{
  const a=await sample(),b={...a,chainName:'OH'},f=fixture(b);
  await assert.rejects(f.vault.assertUnchanged(a),/supprimé ou remplacé/);
});
test('DONNEUR-12 : référence AVANT modifiée sous le même ID est refusée',async()=>{
  const a=await sample(),b={...a,sourceBytes:new Uint8Array(a.sourceBytes).fill(56)},f=fixture(b);
  await assert.rejects(f.vault.assertUnchanged(a),/supprimé ou remplacé/);
});
test('DONNEUR-12 : corruption du donneur attendu bloque avant IndexedDB',async()=>{
  const a=await sample(),b={...a,donorBytes:new Uint8Array(a.donorBytes).fill(91)},f=fixture(a);
  await assert.rejects(f.vault.assertUnchanged(b),/Empreinte/);
  assert.deepEqual(f.modes,[]);
});
test('DONNEUR-12 : corruption de la référence attendue bloque avant IndexedDB',async()=>{
  const a=await sample(),b={...a,sourceBytes:new Uint8Array(a.sourceBytes).fill(91)},f=fixture(a);
  await assert.rejects(f.vault.assertUnchanged(b),/Empreinte/);
  assert.deepEqual(f.modes,[]);
});
test('DONNEUR-12 : invalidation de la sélection pendant la transaction => refus',async()=>{
  const a=await sample(),f=fixture(a);let active=true;
  f.onRead(()=>{active=false;});
  await assert.rejects(f.vault.assertUnchanged(a,{canRead:()=>active}),/Sélection changée/);
});
test('DONNEUR-12 : sélection déjà invalide ne lance pas de transaction',async()=>{
  const a=await sample(),f=fixture(a);
  await assert.rejects(f.vault.assertUnchanged(a,{canRead:()=>false}),/Sélection changée/);
  assert.deepEqual(f.modes,[]);
});
test('DONNEUR-12 : validation ancienne sans référence reste exactement vérifiée',async()=>{
  const a=await sample(),legacy={...a};delete legacy.sourceBytes;
  const f=fixture(legacy);
  assert.equal(await f.vault.assertUnchanged(legacy),true);
});
test('DONNEUR-12 : argument invalide et garde non exécutable sont refusés',async()=>{
  const a=await sample(),f=fixture(a);
  await assert.rejects(f.vault.assertUnchanged({...a,id:'faux'}),/invalide/);
  await assert.rejects(f.vault.assertUnchanged(a,{canRead:true}),/Garde/);
  assert.deepEqual(f.modes,[]);
});
test('DONNEUR-12 : UI contrôle le registre avant écriture ET avant adoption AU',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  const begin=app.indexOf('donorApply.onclick = async () => {');
  const end=app.indexOf('\nfunction showRack2VariantInventory()',begin);
  assert.ok(begin>0 && end>begin);
  const handler=app.slice(begin,end);
  assert.match(handler,/rack2DonorRequest === selection\.request/);
  assert.match(handler,/rack2DonorRecords\.includes\(selectedDonor\)/);
  assert.match(handler,/const selectedDonor = selection\.fromVault \? selection\.vaultRecord : null/);
  assert.equal((handler.match(/donorVault\.assertUnchanged\(selectedDonor/g)||[]).length,2);
  assert.ok(handler.indexOf('donorVault.assertUnchanged(selectedDonor')<
    handler.indexOf('const result = selection.validatedGenericBefore'));
  assert.match(app,/fromVault:true,donorId:record\.id,request,sourceHashAtPreview,vaultRecord:record/);
});
