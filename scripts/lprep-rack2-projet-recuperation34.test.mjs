import test from 'node:test';
import assert from 'node:assert/strict';
import { ProjectRevisionEngine, MemoryRevisionStore, RevisionError } from '../lprep/lprep-persistence.mjs';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';
import { createSequentialIdFactory } from '../lprep/lprep-identifiers.mjs';
import { integrityHash } from '../lprep/lprep-persistence.mjs';

function fixture() {
  const c = new LPrepUIController(); c.createProject('Recuperation de revision'); return c.project;
}
class RecoveryStore extends MemoryRevisionStore {
  failureRead = null; failPending = false; failComplete = false; reads = [];
  async read(id) {
    this.reads.push(id);
    if (id === this.failureRead) throw Object.assign(Error('Stockage temporairement inaccessible'), { code: 'EIO' });
    return super.read(id);
  }
  async listPending() {
    if (this.failPending) throw Object.assign(Error('Lecture des écritures interrompues impossible'), { code: 'EIO' });
    return super.listPending();
  }
  async listComplete() {
    if (this.failComplete) throw Object.assign(Error('Liste des révisions indisponible'), { code: 'EIO' });
    return super.listComplete();
  }
}
const createEngine = store => new ProjectRevisionEngine(store, {
  idFactory: createSequentialIdFactory('recover34'),
  clock: (() => { let i = 0; return () => new Date(Date.UTC(2026,10,22,10,0,i++)).toISOString(); })(),
  retention: { maxPerProject: 100, recoveryCopies: 3 },
});
async function savedTwo() {
  const store = new RecoveryStore(), engine = createEngine(store), project = fixture();
  const first = await engine.save(project);
  const second = await engine.save({ ...project, name: 'Révision récente' }, { parentRevisionId: first.revisionId });
  // PROJET-PARENT-36 now verifies the parent during fixture setup. Keep these
  // recovery tests focused on reads performed by recoverLatest itself.
  store.reads.length = 0;
  return { store, engine, project, first, second };
}

test('34: a valid latest revision remains the recovery target', async () => {
  const {engine, second, store} = await savedTwo();
  const recovered = await engine.recoverLatest();
  assert.equal(recovered.record.revisionId,second.revisionId);
  assert.deepEqual(recovered.skippedCorruptRevisions,[]);
  assert.deepEqual(store.reads,[second.revisionId]);
});
test('34: proven SHA corruption still falls back to last valid revision', async () => {
  const {engine, second, first, store} = await savedTwo();
  store.complete.get(second.revisionId).documentSnapshotRef.document = '{}';
  const recovered = await engine.recoverLatest();
  assert.equal(recovered.record.revisionId,first.revisionId);
  assert.equal(recovered.skippedCorruptRevisions[0].diagnostics[0].code,'revision.integrity');
});
test('34: malformed JSON with matching SHA is classified as invalid revision document', async () => {
  const {engine, second, first, store} = await savedTwo();
  const record = store.complete.get(second.revisionId);
  record.documentSnapshotRef.document = '{not-json';
  record.integrityHash = integrityHash(record.documentSnapshotRef.document);
  const recovered = await engine.recoverLatest();
  assert.equal(recovered.record.revisionId,first.revisionId);
  assert.equal(recovered.skippedCorruptRevisions[0].diagnostics[0].code,'revision.document-invalid');
});
test('34: structurally invalid JSON with matching SHA is classified as invalid revision document', async () => {
  const {engine, second, first, store} = await savedTwo();
  const record = store.complete.get(second.revisionId);
  record.documentSnapshotRef.document = '{}';
  record.integrityHash = integrityHash('{}');
  const recovered = await engine.recoverLatest();
  assert.equal(recovered.record.revisionId,first.revisionId);
  assert.equal(recovered.skippedCorruptRevisions[0].diagnostics[0].code,'revision.document-invalid');
});
test('34: transient I/O read error does not recover an older revision', async () => {
  const {engine, second, store} = await savedTwo();
  store.failureRead = second.revisionId;
  await assert.rejects(engine.recoverLatest(), err => err.code==='EIO');
  assert.deepEqual(store.reads,[second.revisionId]);
});
test('34: missing listed revision does not silently recover an older one', async () => {
  const {engine, second, store} = await savedTwo();
  const rawRead = store.read.bind(store);
  store.read = async id => id===second.revisionId ? null : rawRead(id);
  await assert.rejects(engine.recoverLatest(), err => err instanceof RevisionError &&
    err.diagnostics?.[0]?.code==='revision.missing');
  assert.deepEqual(store.reads, []);
});
test('34: pending-write scan failure does not invalidate a correctly loaded latest revision', async () => {
  const {engine, second, store} = await savedTwo();
  store.failPending = true;
  await assert.rejects(engine.recoverLatest(),err => err.code==='EIO');
  assert.deepEqual(store.reads,[second.revisionId]);
});
test('34: pending scan failure after skipping actual corruption never falls back farther', async () => {
  const {engine, first, second, store} = await savedTwo();
  store.complete.get(second.revisionId).documentSnapshotRef.document = '{}';
  store.failPending = true;
  await assert.rejects(engine.recoverLatest(), err => err.code==='EIO');
  assert.deepEqual(store.reads,[second.revisionId,first.revisionId]);
});
test('34: errors from listing revisions must propagate unchanged', async () => {
  const {engine, store} = await savedTwo();
  store.failComplete = true;
  await assert.rejects(engine.recoverLatest(),err => err.code==='EIO');
});
test('34: legitimate interrupted writes still appear on successful recovery', async () => {
  const {engine, second, store} = await savedTwo();
  await store.begin({ revisionId: 'pending:34', projectId: second.projectId });
  const recovered = await engine.recoverLatest(second.projectId);
  assert.equal(recovered.record.revisionId, second.revisionId);
  assert.deepEqual(recovered.interruptedWrites.map(x=>x.revisionId), ['pending:34']);
});
test('34: corrupt-only project remains an explicit error and never silently opens a different project', async () => {
  const {engine, second, store} = await savedTwo();
  const record = store.complete.get(second.revisionId);
  record.documentSnapshotRef.document = 'bad';
  const recovered = await engine.recoverLatest();
  assert.equal(recovered.skippedCorruptRevisions.length,1);
  for (const r of store.complete.values()) r.documentSnapshotRef.document='bad';
  await assert.rejects(engine.recoverLatest(),err => err instanceof RevisionError &&
    err.diagnostics?.length===2);
});
