import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryRevisionStore, integrityHash } from '../lprep/lprep-persistence.mjs';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';

async function fixture() {
  const store = new MemoryRevisionStore();
  const controller = new LPrepUIController({ revisionStore: store });
  controller.createProject('Initial');
  const initial = await controller.save();
  controller.renameProject('Intermédiaire');
  const middle = await controller.save();
  controller.renameProject('Travail local');
  controller.revisions.retention = { maxPerProject: 2, recoveryCopies: 1 };
  return { store, controller, initial, middle };
}

test('restaurer publie un nouvel état, garde tout l’historique et permet de revenir au travail local', async () => {
  const { store, controller, initial, middle } = await fixture();
  const result = await controller.restoreProjectVersion(initial.revisionId);
  assert.equal(result.status, 'restored');
  assert.equal(controller.project.name, 'Initial');
  assert.equal(controller.hasUnsavedChanges, false);
  const reopened = new LPrepUIController({ revisionStore: store });
  const [latest] = await reopened.listSavedProjects();
  await reopened.openRevision(latest.revisionId);
  const versions = await reopened.listProjectVersions();
  assert.equal(versions.length, 4);
  assert.deepEqual(versions.slice(2).map(version => version.revisionId), [middle.revisionId, initial.revisionId]);
  assert.equal((await store.read(versions[0].revisionId)).parentRevisionId, versions[1].revisionId);
  await reopened.restoreProjectVersion(versions[1].revisionId);
  assert.equal(reopened.project.name, 'Travail local');
});

test('révision absente, invalide ou d’un autre projet : aucun point de retour écrit', async () => {
  const { store, controller, initial, middle } = await fixture();
  const other = new LPrepUIController({ revisionStore: store });
  other.createProject('Autre projet');
  const foreign = await other.save();
  const broken = store.complete.get(initial.revisionId);
  broken.documentSnapshotRef.document = '{}';
  broken.integrityHash = integrityHash('{}');
  await assert.rejects(controller.restoreProjectVersion('missing'), /introuvable/);
  await assert.rejects(controller.restoreProjectVersion(initial.revisionId), /invalide/);
  await assert.rejects(controller.restoreProjectVersion(foreign.revisionId), /autre projet/);
  assert.equal(controller.lastRevisionId, middle.revisionId);
  assert.equal(controller.project.name, 'Travail local');
  assert.equal(controller.hasUnsavedChanges, true);
  assert.equal((await store.listComplete()).length, 3);
});

test('un échec de publication conserve le projet courant et son point de retour si déjà écrit', async () => {
  for (const failAt of [1, 2]) {
    const { store, controller, initial, middle } = await fixture();
    const commit = store.commit.bind(store);
    let attempt = 0;
    store.commit = (...args) => {
      if (++attempt === failAt) throw new Error('Écriture refusée');
      return commit(...args);
    };
    await assert.rejects(controller.restoreProjectVersion(initial.revisionId), /Écriture refusée/);
    assert.equal(controller.project.name, 'Travail local');
    assert.equal(controller.hasUnsavedChanges, failAt === 1);
    assert.equal(controller.lastRevisionId === middle.revisionId, failAt === 1);
    assert.equal((await store.listComplete()).length, failAt + 1);
  }
});

test('un changement de contexte pendant la lecture ne déclenche aucune écriture', async () => {
  const { store, controller, initial } = await fixture();
  const read = store.read.bind(store);
  store.read = async revisionId => {
    controller.renameProject('Édition pendant la lecture');
    return read(revisionId);
  };
  assert.deepEqual(await controller.restoreProjectVersion(initial.revisionId), { status: 'stale' });
  assert.equal(controller.project.name, 'Édition pendant la lecture');
  assert.equal((await store.listComplete()).length, 2);
});

test('une révision concurrente bloque la restauration sans écraser la version de l’autre onglet', async () => {
  const { store, controller, initial, middle } = await fixture();
  const other = new LPrepUIController({ revisionStore: store });
  await other.openRevision(middle.revisionId);
  other.renameProject('Sauvegarde concurrente');
  const concurrent = await other.save();
  await assert.rejects(controller.restoreProjectVersion(initial.revisionId), { name: 'RevisionConflictError' });
  assert.equal(controller.project.name, 'Travail local');
  assert.equal(controller.hasUnsavedChanges, true);
  assert.equal((await controller.listSavedProjects())[0].revisionId, concurrent.revisionId);
  assert.equal((await store.listComplete()).length, 3);
});
