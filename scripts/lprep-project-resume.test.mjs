import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryRevisionStore } from '../lprep/lprep-persistence.mjs';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';

async function fixture() {
  const store = new MemoryRevisionStore();
  const saved = new LPrepUIController({ revisionStore: store });
  saved.createProject('Projet enregistré');
  const first = saved.activeSessionId;
  saved.createSession('Session récente');
  const recent = saved.activeSessionId;
  const base = await saved.save();
  return { store, saved, base, recent, first };
}

test('la reprise choisit une session mémorisée appartenant à la révision courante', async () => {
  const { store, base, recent, first } = await fixture();
  const reopened = new LPrepUIController({ revisionStore: store });
  await reopened.openRevision(base.revisionId, {
    requireCurrent: true,
    sessionForProject(projectId) {
      assert.equal(projectId, base.projectId);
      return recent;
    }
  });
  assert.equal(reopened.activeSessionId, recent);
  assert.equal(reopened.hasUnsavedChanges, false);
  await reopened.openRevision(base.revisionId, { requireCurrent: true, sessionForProject: () => 'supprimée' });
  assert.equal(reopened.activeSessionId, first);
  assert.equal((await store.listComplete()).length, 1);
});

test('une révision remplacée pendant la lecture laisse le projet courant et les deux versions intacts', async () => {
  const { store, saved, base } = await fixture();
  const reopened = new LPrepUIController({ revisionStore: store });
  reopened.createProject('Travail courant');
  const list = store.listComplete.bind(store);
  store.listComplete = async () => {
    store.listComplete = list;
    saved.renameProject('Écrit ailleurs');
    await saved.save();
    return list();
  };
  await assert.rejects(reopened.openRevision(base.revisionId, { requireCurrent: true }), { name: 'RevisionConflictError' });
  assert.equal(reopened.project.name, 'Travail courant');
  assert.equal((await list()).length, 2);
});

test('stockage indisponible, projet absent et révision corrompue ne basculent vers aucune autre version', async () => {
  const { store, base } = await fixture();
  const reopened = new LPrepUIController({ revisionStore: store });
  const list = store.listComplete.bind(store);
  store.listComplete = async () => { throw new Error('Stockage indisponible'); };
  await assert.rejects(reopened.openRevision(base.revisionId, { requireCurrent: true }), /indisponible/);
  store.listComplete = list;
  store.complete.get(base.revisionId).integrityHash = 'invalid';
  await assert.rejects(reopened.openRevision(base.revisionId, { requireCurrent: true }), /corrompue/);
  assert.equal((await list()).length, 1);
  await store.removeComplete(base.revisionId);
  await assert.rejects(reopened.openRevision(base.revisionId, { requireCurrent: true }), /introuvable/);
  assert.equal(reopened.project, null);
  assert.deepEqual(await store.listPending(), []);
});
