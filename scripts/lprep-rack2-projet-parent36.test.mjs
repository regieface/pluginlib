import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRevisionStore, ProjectRevisionEngine, RevisionError, RevisionConflictError } from '../lprep/lprep-persistence.mjs';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';
import { createSequentialIdFactory } from '../lprep/lprep-identifiers.mjs';

function fixture() {
  const controller = new LPrepUIController();
  controller.createProject('Historique 36');
  return controller.project;
}
function engineFor(store, options={}) {
  return new ProjectRevisionEngine(store, {
    idFactory:createSequentialIdFactory('parent36'),
    clock:()=> '2026-11-22T15:10:00.000Z',
    retention:{maxPerProject:2,recoveryCopies:2}, ...options,
  });
}
async function saved() {
  const store=new MemoryRevisionStore(), engine=engineFor(store), project=fixture();
  const first=await engine.save(project);
  return { store,engine,project,first };
}
const changed=project=>({...project,name:'Projet réellement modifié'});

test('36: changed project checks real persisted parent before publishing a child',async()=>{
  const {store,engine,project,first}=await saved();
  let reads=0;const read=store.read.bind(store);
  store.read=async id=>{reads++;return read(id);};
  const next=await engine.save(changed(project),{parentRevisionId:first.revisionId});
  assert.equal(reads,1);
  assert.equal(store.complete.size,2);
  assert.equal(next.parentRevisionId,first.revisionId);
});

test('36: changed project refuses corrupt parent bytes without creating pending or complete child',async()=>{
  const {store,engine,project,first}=await saved();
  store.complete.get(first.revisionId).documentSnapshotRef.document='{}';
  await assert.rejects(engine.save(changed(project),{parentRevisionId:first.revisionId}),e=>
    e instanceof RevisionError && e.diagnostics?.[0]?.code==='revision.integrity');
  assert.equal(store.complete.size,1);assert.equal(store.pending.size,0);
});

test('36: changed project refuses a parent record that vanishes after listing',async()=>{
  const {store,engine,project,first}=await saved();
  store.read=async()=>null;
  await assert.rejects(engine.save(changed(project),{parentRevisionId:first.revisionId}),e=>
    e instanceof RevisionError && e.diagnostics?.[0]?.code==='revision.missing');
  assert.equal(store.complete.size,1);assert.equal(store.pending.size,0);
});

test('36: changed project refuses transient I/O failure reading its parent',async()=>{
  const {store,engine,project,first}=await saved();
  store.read=async()=>{throw Object.assign(new Error('Index indisponible'),{code:'EIO'});};
  await assert.rejects(engine.save(changed(project),{parentRevisionId:first.revisionId}),e=>e.code==='EIO');
  assert.equal(store.complete.size,1);assert.equal(store.pending.size,0);
});

test('36: changed project refuses syntactically broken parent even with artificial checksum collision',async()=>{
  const store=new MemoryRevisionStore(),engine=engineFor(store,{hash:async()=> 'collision'}),project=fixture();
  const first=await engine.save(project);
  store.complete.get(first.revisionId).documentSnapshotRef.document='{bad-json';
  await assert.rejects(engine.save(changed(project),{parentRevisionId:first.revisionId}),e=>
    e instanceof RevisionError && e.diagnostics?.[0]?.code==='revision.document-invalid');
  assert.equal(store.complete.size,1);assert.equal(store.pending.size,0);
});

test('36: changed project never begins transaction after parent read failure',async()=>{
  const {store,engine,project,first}=await saved();
  let begins=0, commits=0;
  store.begin=async()=>{begins++;};store.commit=async()=>{commits++;};
  store.read=async()=>{throw Error('Panne');};
  await assert.rejects(engine.save(changed(project),{parentRevisionId:first.revisionId}),/Panne/);
  assert.equal(begins,0);assert.equal(commits,0);
});

test('36: changed project can retry after transient read failure without losing history',async()=>{
  const {store,engine,project,first}=await saved();
  const read=store.read.bind(store);
  store.read=async()=>{throw Error('Temporary');};
  await assert.rejects(engine.save(changed(project),{parentRevisionId:first.revisionId}),/Temporary/);
  store.read=read;
  const next=await engine.save(changed(project),{parentRevisionId:first.revisionId});
  assert.equal(next.parentRevisionId,first.revisionId);
  assert.equal(store.complete.size,2);
});

test('36: first save has no parent to read and succeeds normally',async()=>{
  const store=new MemoryRevisionStore(),engine=engineFor(store);
  store.read=async()=>{throw Error('Should not read non-existent parent');};
  const first=await engine.save(fixture());
  assert.equal(first.parentRevisionId,null);
  assert.equal(store.complete.size,1);
});

test('36: unchanged project still checks parent exactly once',async()=>{
  const {store,engine,project,first}=await saved();
  const read=store.read.bind(store);let calls=0;
  store.read=async id=>{calls++;return read(id);};
  const same=await engine.save(project,{parentRevisionId:first.revisionId});
  assert.equal(same.unchanged,true);assert.equal(calls,1);
  assert.equal(store.complete.size,1);
});

test('36: wrong expected parent conflicts before any read',async()=>{
  const {store,engine,project}=await saved();
  store.read=async()=>{throw Error('Should never read on conflict');};
  await assert.rejects(engine.save(changed(project),{parentRevisionId:'wrong-parent'}),RevisionConflictError);
  assert.equal(store.complete.size,1);
});

test('36: corrupted latest parent cannot cause retention to prune older intact revision',async()=>{
  const {store,engine,project,first}=await saved();
  const second=await engine.save(changed(project),{parentRevisionId:first.revisionId});
  store.complete.get(second.revisionId).documentSnapshotRef.document='tampered';
  await assert.rejects(engine.save({...project,name:'Troisième état'},
    {parentRevisionId:second.revisionId}),e=>e instanceof RevisionError);
  assert.equal(store.complete.size,2);
  assert.ok(store.complete.has(first.revisionId));
  assert.ok(store.complete.has(second.revisionId));
  assert.equal(store.pending.size,0);
});

test('36: intact parent permits a second save with retention policy unchanged',async()=>{
  const {store,engine,project,first}=await saved();
  const second=await engine.save(changed(project),{parentRevisionId:first.revisionId});
  const third=await engine.save({...project,name:'Troisième état'}, {parentRevisionId:second.revisionId});
  assert.equal(third.parentRevisionId,second.revisionId);
  assert.equal(store.complete.size,2);
  assert.deepEqual(third.prunedRevisionIds,[first.revisionId]);
});
