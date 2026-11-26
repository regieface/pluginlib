import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';

const source = readFileSync(new URL('../lprep/app.mjs', import.meta.url), 'utf8');
const marker = source.indexOf('// PROJET-REVISIONS-31 :');
const start = marker >= 0 ? marker : source.indexOf('async function renderSaved() {');
const end = source.indexOf('\nfunction render() {', start);
assert.ok(start > 0 && end > start, 'Gestionnaire des révisions enregistré présent');
const snippet = source.slice(start, end);

function deferred() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}
const saved = (revisionId, name = revisionId) => ({
  revisionId, projectId: revisionId, committedAt: '2026-11-22T12:00:00.000Z',
  documentSnapshotRef: { document: JSON.stringify({ name }) }
});

function fixture() {
  const nodes = new Map(), lists = [], pending = [], openCalls = [], remembered = [],
    messages = [], renders = [];
  let currentButtons = [];
  function $(selector) {
    if (!nodes.has(selector)) {
      const node = { open: true, value: '', _html: '', addEventListener() {} };
      Object.defineProperty(node, 'innerHTML', {
        get() { return this._html; },
        set(html) {
          this._html = html;
          if (selector === '#saved-projects') currentButtons = [...String(html).matchAll(/data-revision="([^"]+)"/g)]
            .map(match => ({ dataset: { revision: match[1] }, onclick: null }));
        }
      });
      nodes.set(selector, node);
    }
    return nodes.get(selector);
  }
  function $$(selector) { return selector === '#saved-projects [data-revision]' ? currentButtons : []; }
  const initialService = { history: { revisionId: 'r0' } };
  const controller = {
    service: initialService, activeSessionId: 'KICK',
    listSavedProjects() { const call = deferred(); lists.push(call); return call.promise; },
    openRevision(id, { canOpen } = {}) {
      const call = deferred(); pending.push(call); openCalls.push({ id, call });
      return call.promise.then(() => {
        if (canOpen && !canOpen()) return { status: 'stale' };
        controller.service = { history: { revisionId: 'r-open' } };
        return { project: { name: 'loaded' } };
      });
    }
  };
  const ctx = { $, $$, controller, escapeHtml: value => String(value),
    notify: (message, error = false) => messages.push({ message, error }),
    rememberRevision: id => remembered.push(id), recentSessionForProject: () => null, showJsonWorkspace: () => {},
    render: () => renders.push('render') };
  runInNewContext('let rack2Workspace=null;let selectedChainId="KICK";\n' + snippet +
    '\nglobalThis.setWorkspace=value=>{rack2Workspace=value};\n' +
    'globalThis.selection=()=>selectedChainId;', ctx);
  return { $, controller, initialService, lists, pending, openCalls, remembered, messages, renders,
    renderSaved: () => ctx.renderSaved(), buttons: () => currentButtons,
    setWorkspace: value => ctx.setWorkspace(value), selection: () => ctx.selection() };
}

async function show(f, records = [saved('r1')]) {
  const result = f.renderSaved();
  f.lists.at(-1).resolve(records);
  await result;
  return f.buttons();
}

test('31: most recent saved-project list wins even if older query returns later', async () => {
  const f = fixture(), first = f.renderSaved(), second = f.renderSaved();
  f.lists[1].resolve([saved('new', 'Récent')]); await second;
  f.lists[0].resolve([saved('old', 'Ancien')]); await first;
  assert.deepEqual(f.buttons().map(button => button.dataset.revision), ['new']);
});
test('31: older failed listing does not overwrite latest successful list', async () => {
  const f = fixture(), first = f.renderSaved(), second = f.renderSaved();
  f.lists[1].resolve([saved('new')]); await second;
  f.lists[0].reject(Error('ancienne erreur')); await first;
  assert.deepEqual(f.buttons().map(button => button.dataset.revision), ['new']);
});
test('31: successful listing is not published in native rack2 workspace', async () => {
  const f = fixture(), task = f.renderSaved();
  f.setWorkspace({ native: true }); f.lists[0].resolve([saved('old')]); await task;
  assert.equal(f.$('#saved-projects').innerHTML, '');
});
test('31: earlier revision cannot reopen after a newer revision opened', async () => {
  const f = fixture(), buttons = await show(f, [saved('old'), saved('new')]);
  const a = buttons[0].onclick(), b = buttons[1].onclick();
  f.pending[1].resolve(); await b; f.pending[0].resolve(); await a;
  assert.deepEqual(f.remembered, ['new']);
  assert.equal(f.messages.length, 1);
  assert.equal(f.renders.length, 1);
});
test('31: revision changed during load must reject stale result without mutation', async () => {
  const f = fixture(), [button] = await show(f);
  const task = button.onclick(); f.initialService.history.revisionId = 'r1';
  f.pending[0].resolve(); await task;
  assert.equal(f.controller.service, f.initialService);
  assert.equal(f.remembered.length, 0);
});
test('31: project service replaced during revision load cannot be overwritten', async () => {
  const f = fixture(), [button] = await show(f);
  const task = button.onclick(); f.controller.service = { history: { revisionId: 'other' } };
  f.pending[0].resolve(); await task;
  assert.equal(f.controller.service.history.revisionId, 'other');
  assert.equal(f.renders.length, 0);
});
test('31: changing active session blocks stale revision load', async () => {
  const f = fixture(), [button] = await show(f);
  const task = button.onclick(); f.controller.activeSessionId = 'BASS';
  f.pending[0].resolve(); await task;
  assert.equal(f.controller.service, f.initialService);
});
test('31: entering native workspace while revision is loading blocks project swap', async () => {
  const f = fixture(), [button] = await show(f);
  const task = button.onclick(); f.setWorkspace({ rack2: true });
  f.pending[0].resolve(); await task;
  assert.equal(f.controller.service, f.initialService);
});
test('31: older revision-load failure cannot mask newer successful choice', async () => {
  const f = fixture(), buttons = await show(f, [saved('old'), saved('new')]);
  const a = buttons[0].onclick(), b = buttons[1].onclick();
  f.pending[1].resolve(); await b; f.pending[0].reject(Error('ancienne erreur')); await a;
  assert.deepEqual(f.remembered, ['new']);
  assert.equal(f.messages.length, 1);
});
test('31: valid revision opens once and retains normal menu/selection behavior', async () => {
  const f = fixture(), [button] = await show(f, [saved('rev-42')]);
  const task = button.onclick(); f.pending[0].resolve(); await task;
  assert.deepEqual(f.remembered, ['rev-42']);
  assert.equal(f.selection(), null);
  assert.equal(f.$('.project-menu').open, false);
  assert.equal(f.renders.length, 1);
});
test('31: latest revision load error remains visible to user', async () => {
  const f = fixture(), [button] = await show(f);
  const task = button.onclick(); f.pending[0].reject(Error('Révision absente')); await task;
  assert.match(f.messages.at(-1).message, /Révision absente/);
  assert.equal(f.renders.length, 0);
});
test('31: saved revision guarded at controller commit boundary', async () => {
  const c = new LPrepUIController(); c.createProject();
  const before = c.service, initial = before.history.revisionId;
  const loaded = deferred(), target = structuredClone(c.project);
  target.name = 'Projet sauvegardé';
  c.revisions = { load: () => loaded.promise };
  const task = c.openRevision('rev-1', { canOpen: () => c.service === before &&
    c.service.history.revisionId === initial });
  c.renameProject('Projet modifié');
  loaded.resolve({ project: target });
  const result = await task;
  assert.equal(result.status, 'stale');
  assert.equal(c.project.name, 'Projet modifié');
});
test('31: controller opens valid revision and startup call without guard still works', async () => {
  const c = new LPrepUIController(); c.createProject();
  const target = structuredClone(c.project); target.name = 'Projet sauvegardé';
  c.revisions = { load: async () => ({ project: target }) };
  const result = await c.openRevision('rev-1');
  assert.equal(result.project.name, target.name);
  assert.equal(c.project.name, target.name);
  assert.equal(c.lastRevisionId, 'rev-1');
});
