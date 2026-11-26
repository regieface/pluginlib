import assert from 'node:assert/strict';
import test from 'node:test';
import { createProjectAutosave } from '../lprep/lprep-autosave.mjs';
import { MemoryRevisionStore } from '../lprep/lprep-persistence.mjs';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';

test('un délai de cinq secondes repart pour chaque édition, sans être repoussé par un rendu identique', () => {
  const tasks = [];
  const calls = [];
  const service = {};
  const update = createProjectAutosave((...args) => calls.push(args), {
    schedule(callback, delay) { tasks.push({ callback, delay }); return tasks.length - 1; },
    cancel(index) { tasks[index].cancelled = true; }
  });
  update(service, 'r1');
  update(service, 'r1');
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].delay, 5000);
  update(service, 'r2');
  assert.equal(tasks[0].cancelled, true);
  tasks[0].callback();
  assert.deepEqual(calls, []);
  tasks[1].callback();
  assert.deepEqual(calls, [[service, 'r2']]);
  update(service, 'r3');
  update(null);
  tasks[2].callback();
  assert.equal(calls.length, 1);
  const nextService = {};
  update(nextService, 'r3');
  tasks[3].callback();
  assert.deepEqual(calls.at(-1), [nextService, 'r3']);
});

test('un changement de projet pendant une écriture annule la publication et nettoie sa propre entrée en attente', async () => {
  const store = new MemoryRevisionStore();
  const controller = new LPrepUIController({ revisionStore: store });
  controller.createProject('A');
  await controller.save();
  controller.renameProject('Brouillon de A');
  const service = controller.service;
  const begin = store.begin.bind(store);
  store.begin = async record => {
    await begin(record);
    controller.createProject('B');
  };
  await assert.rejects(controller.save({ canSave: () => controller.service === service }), /projet actif a changé/);
  assert.equal(controller.project.name, 'B');
  assert.equal(controller.lastRevisionId, null);
  assert.equal((await store.listComplete()).length, 1);
  assert.equal((await store.listPending()).length, 0);
});

test('un échec de sauvegarde préserve le travail et permet un nouvel enregistrement', async () => {
  const store = new MemoryRevisionStore();
  const controller = new LPrepUIController({ revisionStore: store });
  controller.createProject('Initial');
  const base = await controller.save();
  controller.renameProject('Saisie après échec');
  const commit = store.commit.bind(store);
  store.commit = () => { throw new Error('Écriture indisponible'); };
  await assert.rejects(controller.save({ canSave: () => true }), /indisponible/);
  assert.equal(controller.lastRevisionId, base.revisionId);
  assert.equal(controller.hasUnsavedChanges, true);
  assert.equal(controller.project.name, 'Saisie après échec');
  store.commit = commit;
  await controller.save({ canSave: () => true });
  assert.equal(controller.hasUnsavedChanges, false);
  assert.equal((await store.listComplete()).length, 2);
});

test('un import JSON valide d’un autre projet exige une confirmation si le travail courant est modifié', () => {
  const controller = new LPrepUIController();
  const other = new LPrepUIController();
  other.createProject('Autre');
  controller.createProject('Initial');
  controller.renameProject('Travail courant');
  assert.equal(controller.importJSON(other.exportJSON()).status, 'confirmation-required');
  assert.equal(controller.project.name, 'Travail courant');
  assert.equal(controller.importJSON(other.exportJSON(), { replaceCurrent: true }).status, 'opened');
  assert.equal(controller.project.name, 'Autre');
});
