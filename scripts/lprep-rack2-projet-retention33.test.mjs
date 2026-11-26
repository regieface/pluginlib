import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { ProjectRevisionEngine, MemoryRevisionStore, RevisionConflictError } from '../lprep/lprep-persistence.mjs';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';
import { createSequentialIdFactory } from '../lprep/lprep-identifiers.mjs';

const projectFixture = async () => { const c = new LPrepUIController(); c.createProject('Projet test rétention'); return c.project; };
class FaultyRetentionStore extends MemoryRevisionStore {
  failDelete = false;
  failListAfterCommit = false;
  failBegin = false;
  failCommit = false;
  async removeComplete(revisionId) {
    if (this.failDelete) throw Error('Simulation échec suppression ancienne révision');
    return super.removeComplete(revisionId);
  }
  async listComplete() {
    if (this.failListAfterCommit && this.complete.size > 0) throw Error('Simulation échec liste');
    return super.listComplete();
  }
  async begin(record) {
    if (this.failBegin) throw Error('Simulation begin impossible');
    return super.begin(record);
  }
  async commit(id, context) {
    if (this.failCommit) throw Error('Simulation commit impossible');
    return super.commit(id, context);
  }
}
function engine(store, retention = { maxPerProject: 1, recoveryCopies: 1 }) {
  return new ProjectRevisionEngine(store, { idFactory: createSequentialIdFactory('retention33'),
    retention, clock: (() => { let i = 0; return () => new Date(Date.UTC(2026, 10, 22, 12, 0, i++)).toISOString(); })() });
}

test('33: an expired revision removal failure does not turn a completed save into a rejection', async () => {
  const store = new FaultyRetentionStore(), e = engine(store), p = await projectFixture();
  const first = await e.save(p); store.failDelete = true;
  const second = await e.save({ ...p, name: 'Version deux' }, { parentRevisionId: first.revisionId });
  assert.equal(second.parentRevisionId, first.revisionId);
  assert.equal(second.retentionWarning?.code, 'revision.retention-deferred');
  assert.equal((await e.load(second.revisionId)).record.revisionId, second.revisionId);
  assert.equal(store.complete.size, 2);
});
test('33: a successful retention deletes old revisions without a warning', async () => {
  const store = new FaultyRetentionStore(), e = engine(store), p = await projectFixture();
  const first = await e.save(p), second = await e.save({ ...p, name: 'v2' }, { parentRevisionId: first.revisionId });
  assert.equal(second.retentionWarning, undefined);
  assert.deepEqual(second.prunedRevisionIds, [first.revisionId]);
  assert.equal(store.complete.size, 1);
});
test('33: a post-commit retention list error does not invalidate the just-written revision', async () => {
  const store = new FaultyRetentionStore(), e = engine(store), p = await projectFixture();
  store.failListAfterCommit = true;
  const committed = await e.save(p);
  assert.equal(committed.retentionWarning?.code, 'revision.retention-deferred');
  assert.equal((await e.load(committed.revisionId)).record.revisionId, committed.revisionId);
});
test('33: the warning is informational and is not written into the immutable revision', async () => {
  const store = new FaultyRetentionStore(), e = engine(store), p = await projectFixture();
  store.failListAfterCommit = true;
  const saved = await e.save(p), read = await e.load(saved.revisionId);
  assert.equal(saved.retentionWarning?.code, 'revision.retention-deferred');
  assert.equal('retentionWarning' in read.record, false);
});
test('33: begin failure still rejects and does not publish a revision', async () => {
  const store = new FaultyRetentionStore(), e = engine(store);
  store.failBegin = true;
  await assert.rejects(e.save(await projectFixture()), /begin impossible/);
  assert.equal(store.complete.size, 0);
});
test('33: commit failure still rejects rather than being treated as housekeeping', async () => {
  const store = new FaultyRetentionStore(), e = engine(store);
  store.failCommit = true;
  await assert.rejects(e.save(await projectFixture()), /commit impossible/);
  assert.equal(store.complete.size, 0);
});
test('33: conflict still rejects and cannot overwrite a saved parent', async () => {
  const store = new FaultyRetentionStore(), e = engine(store), p = await projectFixture();
  const first = await e.save(p);
  await assert.rejects(e.save({ ...p, name: 'v2' }, { parentRevisionId: 'revision:nonexistent' }), RevisionConflictError);
  assert.equal(store.complete.size, 1);
  assert.equal((await store.read(first.revisionId)).revisionId, first.revisionId);
});
test('33: controller advances its saved parent even when cleanup fails', async () => {
  const store = new FaultyRetentionStore(), c = new LPrepUIController({ revisionStore: store });
  c.revisions.retention = { maxPerProject: 1, recoveryCopies: 1 };
  c.openProject(await projectFixture()); const first = await c.save();
  store.failDelete = true;
  c.renameProject('Next'); const second = await c.save();
  assert.equal(second.retentionWarning?.code, 'revision.retention-deferred');
  assert.equal(c.lastRevisionId, second.revisionId);
  assert.equal(c.hasUnsavedChanges, false);
  assert.equal(second.parentRevisionId, first.revisionId);
});
test('33: the next controller save uses the new parent after a retention failure', async () => {
  const store = new FaultyRetentionStore(), c = new LPrepUIController({ revisionStore: store });
  c.revisions.retention = { maxPerProject: 1, recoveryCopies: 1 };
  c.openProject(await projectFixture()); await c.save();
  store.failDelete = true; c.renameProject('Second'); const second = await c.save();
  store.failDelete = false; c.renameProject('Third'); const third = await c.save();
  assert.equal(third.parentRevisionId, second.revisionId);
  assert.equal(third.retentionWarning, undefined);
  assert.equal(c.hasUnsavedChanges, false);
});
test('33: a real controller commit failure preserves the previous revision reference', async () => {
  const store = new FaultyRetentionStore(), c = new LPrepUIController({ revisionStore: store });
  c.openProject(await projectFixture()); const first = await c.save();
  c.renameProject('will fail');store.failCommit = true;
  await assert.rejects(c.save(), /commit impossible/);
  assert.equal(c.lastRevisionId, first.revisionId);
  assert.equal(c.hasUnsavedChanges, true);
});

const app = readFileSync(new URL('../lprep/app.mjs', import.meta.url), 'utf8');
const start = app.indexOf('\nlet saveRequest;');
const end = app.indexOf("\n$('#export-project').onclick", start);
assert.ok(start >= 0 && end > start, 'GUI save handler found');
function guiFixture() {
  const messages = [], references = [], button = { dataset: {}, setAttribute() {} };
  const controller = { service: {}, lastRevisionId: 'previous', hasUnsavedChanges: false,
    async save() { const record = { revisionId: 'saved', retentionWarning: { code: 'revision.retention-deferred',
      message: 'Révision enregistrée ; nettoyage des anciennes révisions non terminé.' } }; this.lastRevisionId = record.revisionId; return record; } };
  const scope = { controller, $: () => button, notify: (message, error = false) => messages.push({ message, error }),
    updateAutosave: () => {}, projectVersionsDialog: { open: false },
    rememberRevision: r => references.push(r), renderSaved: () => {} };
  runInNewContext('let rack2Workspace = null;' + app.slice(start,end), scope);
  return { button, controller, messages, references };
}
test('33: GUI explains that the revision was saved despite deferred retention', async () => {
  const f = guiFixture(); await f.button.onclick();
  assert.equal(f.messages.length, 1);
  assert.match(f.messages[0].message, /nettoyage des anciennes révisions/);
  assert.equal(f.messages[0].error, false);
  assert.deepEqual(f.references, ['saved']);
  assert.equal(f.button.dataset.state, 'saved');
});
test('33: GUI warns about retention and still reports subsequent unsaved changes', async () => {
  const f = guiFixture(); f.controller.hasUnsavedChanges = true;await f.button.onclick();
  assert.match(f.messages[0].message, /modifications restent à sauvegarder/);
  assert.match(f.messages[0].message, /nettoyage des anciennes révisions/);
  assert.equal(f.button.dataset.state, 'dirty');
});
