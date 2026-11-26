import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRevisionStore, ProjectRevisionEngine, RevisionError } from '../lprep/lprep-persistence.mjs';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';
import { createSequentialIdFactory } from '../lprep/lprep-identifiers.mjs';

const policy = { maxPerProject: 3, recoveryCopies: 3 };
function fixture(name='Copies 39') {
  const controller=new LPrepUIController(); controller.createProject(name);
  const store=new MemoryRevisionStore();
  const engine=new ProjectRevisionEngine(store, {
    idFactory:createSequentialIdFactory('copies39'),
    clock:(()=>{let i=0;return ()=>new Date(Date.UTC(2026,10,22,17,0,i++)).toISOString();})(),
    retention:{maxPerProject:100,recoveryCopies:3},
  });
  return { project:controller.project, store, engine };
}
async function fill(f, number=4) {
  const records=[];let parent=null;
  for(let i=0;i<number;i++) {
    const record=await f.engine.save({...f.project,name:`Version ${i}`},{parentRevisionId:parent});
    records.push(record);parent=record.revisionId;
  }
  return records;
}
async function fifth(f,records){
  f.engine.retention=policy;
  return f.engine.save({...f.project,name:'Version finale'},{parentRevisionId:records.at(-1).revisionId});
}
function corrupt(f, record) { f.store.complete.get(record.revisionId).documentSnapshotRef.document='document corrompu'; }
function surviving(f){return [...f.store.complete.keys()];}

test('39: trois dernières copies intègres suivent la politique de rétention normale',async()=>{
  const f=fixture(),r=await fill(f);
  const end=await fifth(f,r);
  assert.deepEqual(end.prunedRevisionIds,[r[1].revisionId,r[0].revisionId]);
  assert.deepEqual(surviving(f),[r[2].revisionId,r[3].revisionId,end.revisionId]);
  assert.equal(end.retentionWarning,undefined);
});

test('39: une copie récente corrompue ne compte plus comme copie récupérable',async()=>{
  const f=fixture(),r=await fill(f);
  corrupt(f,r[2]);
  const end=await fifth(f,r);
  assert.equal(end.retentionWarning,undefined);
  assert.deepEqual(end.prunedRevisionIds,[r[0].revisionId]);
  assert.ok(surviving(f).includes(r[1].revisionId),'sauvegarde saine plus ancienne préservée');
  assert.ok(surviving(f).includes(r[2].revisionId),'copie suspecte conservée pour diagnostic');
  const recovered=await f.engine.recoverLatest(f.project.projectId);
  assert.equal(recovered.record.revisionId,end.revisionId);
});

test('39: plusieurs copies récentes corrompues laissent intacte la plus vieille version saine',async()=>{
  const f=fixture(),r=await fill(f);
  corrupt(f,r[1]); corrupt(f,r[2]);
  const end=await fifth(f,r);
  assert.equal(end.retentionWarning,undefined);
  assert.equal(end.prunedRevisionIds.length,0);
  assert.deepEqual(surviving(f),[...r.map(x=>x.revisionId),end.revisionId]);
});

test('39: une copie document-invalid est conservée sans compter pour la récupération',async()=>{
  const f=fixture(),r=await fill(f);
  const document='{}';
  f.store.complete.get(r[2].revisionId).documentSnapshotRef.document=document;
  f.store.complete.get(r[2].revisionId).integrityHash=await f.engine.hash(document);
  const end=await fifth(f,r);
  assert.equal(end.prunedRevisionIds.includes(r[1].revisionId),false);
  assert.equal(end.prunedRevisionIds.includes(r[2].revisionId),false);
});

test('39: la corruption d’une révision trop ancienne ne change pas la rétention des copies récentes saines',async()=>{
  const f=fixture(),r=await fill(f); corrupt(f,r[0]);
  const end=await fifth(f,r);
  assert.deepEqual(end.prunedRevisionIds,[r[1].revisionId,r[0].revisionId]);
  assert.equal(surviving(f).length,3);
});

test('39: panne de lecture pendant la rétention diffère tout le nettoyage sans invalider le commit',async()=>{
  const f=fixture(),r=await fill(f);
  const original=f.store.read.bind(f.store);
  f.store.read=async id=>id===r[2].revisionId?Promise.reject(Object.assign(new Error('Stockage indisponible'),{code:'EIO'})):original(id);
  const end=await fifth(f,r);
  assert.equal(end.retentionWarning?.code,'revision.retention-deferred');
  assert.equal(end.prunedRevisionIds.length,0);
  assert.equal(surviving(f).length,5);
  assert.equal((await original(end.revisionId)).revisionId,end.revisionId);
});

test('39: révision manquante pendant la rétention ne permet pas de supprimer les plus anciennes',async()=>{
  const f=fixture(),r=await fill(f);
  const original=f.store.read.bind(f.store);
  f.store.read=async id=>id===r[2].revisionId?null:original(id);
  const end=await fifth(f,r);
  assert.equal(end.retentionWarning?.code,'revision.retention-deferred');
  assert.deepEqual(end.prunedRevisionIds,[]);
  assert.equal(surviving(f).length,5);
});

test('39: incohérence entre index et fiche stoppe le nettoyage, sans annuler la sauvegarde',async()=>{
  const f=fixture(),r=await fill(f);
  const original=f.store.listComplete.bind(f.store);
  f.store.listComplete=async()=> (await original()).map(row=>row.revisionId===r[2].revisionId?{...row,integrityHash:'0'.repeat(64)}:row);
  const end=await fifth(f,r);
  assert.equal(end.retentionWarning?.code,'revision.retention-deferred');
  assert.equal(end.prunedRevisionIds.length,0);
  assert.equal(surviving(f).length,5);
});

test('39: la vérification ne doit pas compter des révisions d’un autre projet',async()=>{
  const f=fixture(),r=await fill(f);
  const other=fixture('Un autre projet');
  const otherRecord=await f.engine.save(other.project);
  corrupt(f,r[2]);
  const end=await fifth(f,r);
  assert.ok(surviving(f).includes(r[1].revisionId));
  assert.ok(surviving(f).includes(otherRecord.revisionId));
  assert.equal(end.retentionWarning,undefined);
});

test('39: aucun nettoyage ne survient quand le nombre de révisions est sous le quota',async()=>{
  const f=fixture();const r=await fill(f,2);
  f.engine.retention=policy;
  let reads=0;const original=f.store.read.bind(f.store);
  f.store.read=async id=>{reads++;return original(id);};
  const end=await f.engine.applyRetention(f.project.projectId,r[1].revisionId);
  assert.deepEqual(end,[]); assert.equal(reads,0);
});

test('39: sauvegarde inchangée ne relance pas la rétention après corruption ancienne',async()=>{
  const f=fixture(),r=await fill(f);
  corrupt(f,r[1]);
  f.engine.retention=policy;
  const unchanged=await f.engine.save({...f.project,name:'Version 3'},{parentRevisionId:r[3].revisionId});
  assert.equal(unchanged.unchanged,true);assert.equal(surviving(f).length,4);
});
