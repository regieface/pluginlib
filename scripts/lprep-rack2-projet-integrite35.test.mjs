import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRevisionStore, ProjectRevisionEngine, RevisionError, RevisionConflictError } from '../lprep/lprep-persistence.mjs';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';
import { createSequentialIdFactory } from '../lprep/lprep-identifiers.mjs';

function fixture() {
  const c = new LPrepUIController();
  c.createProject('Projet integrity-35');
  return c.project;
}
function makeEngine(store, overrides={}) {
  return new ProjectRevisionEngine(store, {
    idFactory:createSequentialIdFactory('integrity35'),
    clock:()=> '2026-11-22T15:00:00.000Z',
    retention:{maxPerProject:10,recoveryCopies:3}, ...overrides,
  });
}
async function saved() {
  const store = new MemoryRevisionStore(), engine = makeEngine(store), project = fixture();
  const first = await engine.save(project);
  return {store,engine,project,first};
}

test('35: genuinely identical and intact revision stays unchanged without new writes', async () => {
  const {store,engine,project,first} = await saved();
  const unchanged = await engine.save(project,{parentRevisionId:first.revisionId});
  assert.equal(unchanged.revisionId,first.revisionId);
  assert.equal(unchanged.unchanged,true);
  assert.deepEqual(unchanged.prunedRevisionIds,[]);
  assert.equal(store.complete.size,1); assert.equal(store.pending.size,0);
});

test('35: corrupt saved bytes cannot be reported as an unchanged successful save', async () => {
  const {store,engine,project,first} = await saved();
  store.complete.get(first.revisionId).documentSnapshotRef.document = '{}';
  await assert.rejects(engine.save(project,{parentRevisionId:first.revisionId}), error =>
    error instanceof RevisionError && error.diagnostics?.[0]?.code==='revision.integrity');
  assert.equal(store.complete.size,1);assert.equal(store.pending.size,0);
});

test('35: an unreadable latest revision refuses an idempotent save instead of using metadata alone', async () => {
  const {store,engine,project,first} = await saved();
  store.read = async id => { if (id===first.revisionId) throw Object.assign(Error('I/O temporaire'),{code:'EIO'}); return null; };
  await assert.rejects(engine.save(project,{parentRevisionId:first.revisionId}),err=>err.code==='EIO');
  assert.equal(store.complete.size,1); assert.equal(store.pending.size,0);
});

test('35: a revision vanishing after listComplete refuses an idempotent save', async () => {
  const {store,engine,project,first} = await saved();
  store.read = async id => id===first.revisionId ? null : undefined;
  await assert.rejects(engine.save(project,{parentRevisionId:first.revisionId}),err=>
    err instanceof RevisionError && err.diagnostics?.[0]?.code==='revision.missing');
  assert.equal(store.complete.size,1); assert.equal(store.pending.size,0);
});

test('35: read is actually performed for an unchanged revision', async () => {
  const {store,engine,project,first} = await saved();
  let readCalls=0; const originalRead=store.read.bind(store);
  store.read=async id => {++readCalls;return originalRead(id);};
  await engine.save(project,{parentRevisionId:first.revisionId});
  assert.equal(readCalls,1);
});

test('35: invalid document with matching custom checksum is not deemed unchanged', async () => {
  const store = new MemoryRevisionStore(), engine = makeEngine(store,{hash:async()=> 'test-collision'});
  const project=fixture(), first=await engine.save(project);
  store.complete.get(first.revisionId).documentSnapshotRef.document = '{not-json';
  await assert.rejects(engine.save(project,{parentRevisionId:first.revisionId}),err=>
    err instanceof RevisionError && err.diagnostics?.[0]?.code==='revision.document-invalid');
  assert.equal(store.complete.size,1);
});

test('35: actual content change still produces a distinct revision', async () => {
  const {store,engine,project,first} = await saved();
  const second=await engine.save({...project,name:'Une modification réelle'},{parentRevisionId:first.revisionId});
  assert.notEqual(second.revisionId,first.revisionId); assert.equal(second.unchanged,false);
  assert.equal(store.complete.size,2);
});

test('35: unchanged path still enforces the expected parent before integrity checks', async () => {
  const {engine,project} = await saved();
  await assert.rejects(engine.save(project,{parentRevisionId:'wrong-parent'}),RevisionConflictError);
});

test('35: corrupted latest revision on unchanged project cannot delete older history', async () => {
  const {store,engine,project,first} = await saved();
  const second=await engine.save({...project,name:'Renommage'},{parentRevisionId:first.revisionId});
  const renamed={...project,name:'Renommage'};
  store.complete.get(second.revisionId).documentSnapshotRef.document='invalid';
  await assert.rejects(engine.save(renamed,{parentRevisionId:second.revisionId}),RevisionError);
  assert.equal(store.complete.size,2);assert.ok(store.complete.has(first.revisionId));
});
