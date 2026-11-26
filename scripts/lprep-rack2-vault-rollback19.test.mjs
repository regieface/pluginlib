import test from 'node:test';
import assert from 'node:assert/strict';
import {LocalRack2DonorVault} from '../lprep/lprep-rack2-donor-vault.mjs';
import {LocalAUApprovalVault} from '../lprep/lprep-rack2-au-approval.mjs';

/** Minimal deterministic IDB transaction with a *next-turn* auto-commit.
 * Testing the transaction boundary, not pretending to emulate all IndexedDB.
 */
function transactionFixture(vaultKind, {storeThrows=false,failCommit=false}={}) {
  const data=[];
  let abortCount=0,completeCount=0,errors=0;
  let tx;
  const store={put(value){tx.pending.push(value);return {result:value};}};
  tx={pending:[],readyState:'active',oncomplete:null,onabort:null,onerror:null,
    objectStore(name){
      assert.equal(name,vaultKind==='donor'?'donors':'approvals');
      if(storeThrows)throw new Error('Magasin indisponible');
      return store;
    },
    abort(){
      if(this.readyState!=='active')throw new Error('Transaction déjà terminée');
      this.readyState='aborted';abortCount++;
      queueMicrotask(()=>this.onabort?.());
    }
  };
  const db={transaction(name,mode){assert.equal(mode,'readwrite');
    assert.equal(name,vaultKind==='donor'?'donors':'approvals');
    setImmediate(()=>{
      if(tx.readyState!=='active')return;
      if(failCommit){tx.readyState='aborted';errors++;tx.onerror?.();return;}
      tx.readyState='done';data.push(...tx.pending);completeCount++;tx.oncomplete?.();
    });return tx;}};
  const vault=vaultKind==='donor'?new LocalRack2DonorVault({indexedDB:null}):
    new LocalAUApprovalVault({indexedDB:null});
  vault.connect=async()=>db;
  return {vault,tx,data,get abortCount(){return abortCount;},
    get completeCount(){return completeCount;},get errors(){return errors;}};
}
for(const type of ['donor','approval']) {
  test(`19 ${type} : erreur synchrone APRÈS mise en file d’écriture : abort, aucune écriture`,async()=>{
    const f=transactionFixture(type);
    await assert.rejects(f.vault.run('readwrite',store=>{
      store.put('ne-pas-commettre');throw new Error('Erreur de validation');
    }),/Erreur de validation/);
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(f.data,[]);assert.equal(f.abortCount,1);assert.equal(f.completeCount,0);
  });
  test(`19 ${type} : promesse rejetée APRÈS mise en file d’écriture : abort`,async()=>{
    const f=transactionFixture(type);
    await assert.rejects(f.vault.run('readwrite',async store=>{
      store.put('ne-pas-commettre');await Promise.resolve();
      throw new Error('Erreur asynchrone');
    }),/Erreur asynchrone/);
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(f.data,[]);assert.equal(f.abortCount,1);
  });
  test(`19 ${type} : erreur d’accès au magasin : abort sans erreur masquée`,async()=>{
    const f=transactionFixture(type,{storeThrows:true});
    await assert.rejects(f.vault.run('readwrite',()=>true),/Magasin indisponible/);
    assert.equal(f.abortCount,1);assert.deepEqual(f.data,[]);
  });
  test(`19 ${type} : succès validé seulement après oncomplete`,async()=>{
    const f=transactionFixture(type);
    const result=await f.vault.run('readwrite',store=>{store.put('valide');return 'OK';});
    assert.equal(result,'OK');assert.equal(f.completeCount,1);
    assert.deepEqual(f.data,['valide']);assert.equal(f.abortCount,0);
  });
  test(`19 ${type} : échec transaction après requête réussie est propagé`,async()=>{
    const f=transactionFixture(type,{failCommit:true});
    f.tx.error=new Error('Commit refusé');
    await assert.rejects(f.vault.run('readwrite',store=>{store.put('non');return true;}),/Commit refusé/);
    assert.deepEqual(f.data,[]);assert.equal(f.errors,1);
  });
}
