import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRevisionStore, ProjectRevisionEngine, RevisionError } from '../lprep/lprep-persistence.mjs';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';
import { createSequentialIdFactory } from '../lprep/lprep-identifiers.mjs';

function makeProject(name='Schéma 40') {
  const ui=new LPrepUIController(); ui.createProject(name); return ui.project;
}
function fixture(options={}) {
  const store=new MemoryRevisionStore();
  const engine=new ProjectRevisionEngine(store, {
    idFactory:createSequentialIdFactory('schema40'),
    clock:(()=>{let t=0;return()=>new Date(Date.UTC(2026,10,22,18,0,t++)).toISOString();})(),
    retention:options.retention || {maxPerProject:50,recoveryCopies:3}
  });
  return { store, engine, project:makeProject() };
}
const mismatch=error=>error instanceof RevisionError &&
  error.diagnostics?.some(issue=>issue.code==='revision.schema-mismatch');
async function first(f, p=f.project){return f.engine.save(p);}
async function subsequent(f,r,p=f.project){return f.engine.save({...p,name:p.name+' changed'},{parentRevisionId:r.revisionId});}

// Regression: plain record fields are not included in the SHA of the JSON document.
test('40: healthy current-schema revision continues to load',async()=>{
  const f=fixture(),r=await first(f);
  const loaded=await f.engine.load(r.revisionId);
  assert.equal(loaded.record.schemaVersion,2);
  assert.equal(loaded.project.schemaVersion,2);
});
test('40: modified schema metadata is refused even when JSON hash remains correct',async()=>{
  const f=fixture(),r=await first(f);
  f.store.complete.get(r.revisionId).schemaVersion=99;
  await assert.rejects(f.engine.load(r.revisionId),mismatch);
});
test('40: string schema metadata cannot masquerade as a numeric schema version',async()=>{
  const f=fixture(),r=await first(f);
  f.store.complete.get(r.revisionId).schemaVersion='2';
  await assert.rejects(f.engine.load(r.revisionId),mismatch);
});
test('40: absent schema metadata is a mismatch and not an accepted revision',async()=>{
  const f=fixture(),r=await first(f);
  delete f.store.complete.get(r.revisionId).schemaVersion;
  await assert.rejects(f.engine.load(r.revisionId),mismatch);
});
test('40: changed child cannot be written on a parent with conflicting schema metadata',async()=>{
  const f=fixture(),r=await first(f);
  f.store.complete.get(r.revisionId).schemaVersion=1;
  let begins=0;const old=f.store.begin.bind(f.store);
  f.store.begin=async (...args)=>{begins++;return old(...args);};
  await assert.rejects(subsequent(f,r),mismatch);
  assert.equal(begins,0);assert.equal(f.store.complete.size,1);
});
test('40: unchanged save also rejects a false parent schema',async()=>{
  const f=fixture(),r=await first(f);
  f.store.complete.get(r.revisionId).schemaVersion=1;
  await assert.rejects(f.engine.save(f.project,{parentRevisionId:r.revisionId}),mismatch);
  assert.equal(f.store.complete.size,1);
});
test('40: recovery refuses a false schema of the newest revision rather than returning older data',async()=>{
  const f=fixture(),r=await first(f),next=await subsequent(f,r);
  f.store.complete.get(next.revisionId).schemaVersion=1;
  await assert.rejects(f.engine.recoverLatest(f.project.projectId),mismatch);
  assert.equal(f.store.complete.size,2);
});
test('40: schema discrepancy is not classified as document corruption eligible for fallback',async()=>{
  const f=fixture(),r=await first(f),next=await subsequent(f,r);
  f.store.complete.get(next.revisionId).schemaVersion=77;
  await assert.rejects(f.engine.recoverLatest(),error=>mismatch(error) &&
    !error.diagnostics.some(issue=>issue.code==='revision.document-invalid'));
});
test('40: retention defers pruning on inconsistent schema and preserves committed revision',async()=>{
  const f=fixture({retention:{maxPerProject:1,recoveryCopies:1}}),r=await first(f);
  // Apply retention independently with two already-persisted records: the
  // inconsistent newest one must not be counted as a valid recovery copy.
  const second={...r,revisionId:'revision:safe-second',parentRevisionId:r.revisionId,
    committedAt:'2026-11-22T19:00:00.000Z',schemaVersion:77};
  f.store.complete.set(second.revisionId,structuredClone(second));
  const recordsBefore=[...f.store.complete.keys()];
  await assert.rejects(f.engine.applyRetention(f.project.projectId,second.revisionId),mismatch);
  assert.deepEqual([...f.store.complete.keys()],recordsBefore);
});
test('40: genuine v1 stored document can migrate to v2 on read without metadata false positive',async()=>{
  const f=fixture(),r=await first(f);
  const legacy={...f.project,schemaVersion:1};
  const json=JSON.stringify(legacy);
  const record=f.store.complete.get(r.revisionId);
  record.documentSnapshotRef.document=json;record.integrityHash=await f.engine.hash(json);record.schemaVersion=1;
  const loaded=await f.engine.load(r.revisionId);
  assert.equal(loaded.record.schemaVersion,1);
  assert.equal(loaded.project.schemaVersion,2);
});
test('40: saving a legacy input writes schema of the serialized migrated document',async()=>{
  const f=fixture(),legacy={...f.project,schemaVersion:1};
  const saved=await f.engine.save(legacy);
  assert.equal(saved.schemaVersion,2);
  assert.equal(JSON.parse(saved.documentSnapshotRef.document).schemaVersion,2);
  assert.equal((await f.engine.load(saved.revisionId)).project.schemaVersion,2);
});
test('40: save of legacy input does not mutate its schema version',async()=>{
  const f=fixture(),legacy={...f.project,schemaVersion:1};
  await f.engine.save(legacy);
  assert.equal(legacy.schemaVersion,1);
});
test('40: ordinary save of a modified v2 project remains consistent',async()=>{
  const f=fixture(),r=await first(f),next=await subsequent(f,r);
  assert.equal(next.schemaVersion,2);
  assert.equal((await f.engine.load(next.revisionId)).record.schemaVersion,2);
});
test('40: an I/O read failure remains an I/O failure, not an invented schema corruption',async()=>{
  const f=fixture(),r=await first(f);
  f.store.read=async()=>{throw Object.assign(Error('read failed'),{code:'EIO'});};
  await assert.rejects(f.engine.load(r.revisionId),error=>error.code==='EIO');
});
test('40: invalid JSON retains document-invalid classification rather than schema-mismatch',async()=>{
  const f=fixture(),r=await first(f);
  const record=f.store.complete.get(r.revisionId);
  record.documentSnapshotRef.document='not json';record.integrityHash=await f.engine.hash('not json');
  await assert.rejects(f.engine.load(r.revisionId),error=>error instanceof RevisionError &&
    error.diagnostics?.some(issue=>issue.code==='revision.document-invalid'));
});
