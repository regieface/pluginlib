import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../lprep/app.mjs', import.meta.url), 'utf8');
const begin = source.indexOf('\nlet saveRequest;');
const end = source.indexOf("\n$('#export-project').onclick", begin);
assert.ok(begin > 0 && end > begin, 'Gestionnaire de sauvegarde existant');
const snippet = source.slice(begin, end);
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function fixture() {
  const saveButton = { dataset: {}, setAttribute(name, value) { this[name] = value; } };
  const nodes = new Map([['#save-project', saveButton], ['#project-save-status', {}]]);
  const tasks = [], messages = [], remembered = [], listings = [], copies = [];
  const initialService = { name: 'initial' };
  let dirty = true;
  const controller = {
    service: initialService, lastRevisionId: null,
    get hasUnsavedChanges() { return dirty; },
    set hasUnsavedChanges(v) { dirty = v; },
    save() {
      const task = deferred(), service = this.service;
      tasks.push({ ...task, service });
      return task.promise.then(record => {
        if (this.service === service) this.lastRevisionId = record.revisionId;
        return record;
      });
    }
  };
  const context = { controller, $: selector => nodes.get(selector),
    updateAutosave: () => {}, projectVersionsDialog: { open: false },
    rememberRevision: revisionId => remembered.push(revisionId),
    notify: (text, error = false) => messages.push({ text, error }),
    renderSaved: () => listings.push('list'),
    saveRack2WorkspaceCopy: () => copies.push('copy') };
  runInNewContext('let rack2Workspace=null;\n' + snippet + '\n' +
    'globalThis.setWorkspace=value=>{rack2Workspace=value};\n' +
    'globalThis.pendingRequest=()=>saveRequest;', context);
  const click = () => saveButton.onclick();
  const finish = (index, revisionId) => tasks[index].resolve({ revisionId });
  return { click, finish, tasks, messages, remembered, listings, copies, controller,
    initialService, saveButton, setWorkspace: value => context.setWorkspace(value),
    pendingRequest: () => context.pendingRequest() };
}

test('32: saving a JSON project marks the button pending during the actual write', async () => {
  const f = fixture(); const pending = f.click();
  assert.equal(f.saveButton.disabled, true);
  assert.equal(f.saveButton.dataset.state, 'pending');
  f.finish(0, 'r1'); await pending;
});
test('32: two clicks during one save must not create two concurrent revisions', async () => {
  const f = fixture(); const first = f.click(); const duplicate = f.click();
  const count = f.tasks.length;
  for (let i = 0; i < count; i++) f.finish(i, `r${i + 1}`);
  await Promise.all([first, duplicate]);
  assert.equal(count, 1);
});
test('32: a current successful save remembers its revision and refreshes the list', async () => {
  const f = fixture(), task = f.click(); f.controller.hasUnsavedChanges = false;
  f.finish(0, 'r1'); await task;
  assert.deepEqual(f.remembered, ['r1']);
  assert.deepEqual(f.listings, ['list']);
  assert.match(f.messages[0].text, /sauvegardée localement/);
  assert.equal(f.saveButton.dataset.state, 'saved');
});
test('32: a save completed after a different project was opened cannot notify it', async () => {
  const f = fixture(), task = f.click();
  f.controller.service = { name: 'other' }; f.controller.lastRevisionId = null;
  f.finish(0, 'old'); await task;
  assert.deepEqual(f.messages, []); assert.deepEqual(f.remembered, []);
  assert.deepEqual(f.listings, []);
});
test('32: a save completed in native rack2 mode cannot notify the JSON project', async () => {
  const f = fixture(), task = f.click();
  f.setWorkspace({ dirty: true }); f.finish(0, 'old'); await task;
  assert.deepEqual(f.messages, []); assert.deepEqual(f.remembered, []);
  assert.deepEqual(f.listings, []);
  assert.equal(f.saveButton.dataset.state, 'dirty');
});
test('32: an old failed save does not display an error in a new project', async () => {
  const f = fixture(), task = f.click();
  f.controller.service = { name: 'other' }; f.tasks[0].reject(Error('old error'));
  await task; assert.deepEqual(f.messages, []);
});
test('32: a previous save completion does not overwrite a newer project save', async () => {
  const f = fixture(), old = f.click(); f.controller.service = { name: 'new' };
  const recent = f.click(); assert.equal(f.tasks.length, 2);
  f.finish(1, 'new'); await recent;
  f.finish(0, 'old'); await old;
  assert.deepEqual(f.remembered, ['new']); assert.equal(f.messages.length, 1);
});
test('32: a previous save failure cannot hide a successful recent save', async () => {
  const f = fixture(), old = f.click(); f.controller.service = { name: 'new' };
  const recent = f.click(); f.finish(1, 'new'); await recent;
  f.tasks[0].reject(Error('old failed')); await old;
  assert.equal(f.messages.length, 1); assert.equal(f.messages[0].error, false);
});
test('32: editing during a save keeps the dirty state and states the limit', async () => {
  const f = fixture(), task = f.click(); f.controller.hasUnsavedChanges = true;
  f.finish(0, 'r1'); await task;
  assert.match(f.messages[0].text, /modifications restent à sauvegarder/);
  assert.equal(f.saveButton.dataset.state, 'dirty');
});
test('32: an actual failure is reported for the active project', async () => {
  const f = fixture(), task = f.click();
  f.tasks[0].reject(Error('quota atteint')); await task;
  assert.deepEqual(f.messages, [{ text: 'quota atteint', error: true }]);
  assert.equal(f.saveButton.dataset.state, 'error');
});
test('32: the user can retry after an actual save error', async () => {
  const f = fixture(), old = f.click(); f.tasks[0].reject(Error('temporary')); await old;
  const retry = f.click(); assert.equal(f.tasks.length, 2);
  f.finish(1, 'r2'); await retry;
  assert.deepEqual(f.remembered, ['r2']);
});
test('32: native mode still downloads a copy rather than writing a JSON revision', async () => {
  const f = fixture(); f.setWorkspace({ dirty: true }); await f.click();
  assert.equal(f.tasks.length, 0); assert.deepEqual(f.copies, ['copy']);
});
test('32: service switch during an old save allows the new project to save', async () => {
  const f = fixture(), old = f.click(); f.controller.service = { name: 'new' };
  const recent = f.click(); assert.equal(f.tasks.length, 2);
  f.finish(0, 'old'); await old;
  assert.equal(f.saveButton.dataset.state, 'pending');
  f.finish(1, 'new'); await recent;
  assert.equal(f.saveButton.disabled, false);
});
