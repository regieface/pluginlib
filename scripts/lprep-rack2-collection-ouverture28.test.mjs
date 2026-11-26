import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const app = readFileSync(new URL('../lprep/app.mjs', import.meta.url), 'utf8');
const start = app.indexOf('// COLLECTION-OUVERTURE-28 :');
const fallback = app.indexOf("if (window.location.protocol === 'lprep:') {");
const end = app.indexOf('function libraryFilterChanged()', fallback);
assert.ok(fallback > 0 && end > fallback);
const code = app.slice(start >= 0 && start < fallback ? start : fallback, end);

function deferred(name, data, size = 50) {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return {
    file: { name, size, text: () => promise },
    resolve: (value = data) => resolve(JSON.stringify(value)),
    resolveRaw: value => resolve(value),
    reject: () => reject(Error('Lecture interrompue'))
  };
}
function fixture() {
  let keys = new Map([
    ['pluginlib.status.v1', '{"a":"owned"}'],
    ['pluginlib.licenseDetails.v1', '{"a":{}}'],
    ['lprep.unrelated', 'keep']
  ]);
  const storage = {
    get length() { return keys.size; },
    key(index) { return [...keys.keys()][index] ?? null; },
    getItem(key) { return keys.get(key) ?? null; },
    setItem(key, value) { keys.set(key, value); }
  };
  const elements = [];
  const document = { createElement(tag) { const node = { tag, files: [], value: '',
    click() { this.clicked = true; } }; elements.push(node); return node; } };
  const notifications = [], imports = [], renders = [], invalidations = [];
  const catalog = { plugins: [{id:'a'}] };
  const env = {
    ilokCSVDocument: null, invalidateILokRightsPlan: () => invalidations.push(true),
    window: { location: { protocol: 'lprep:' } }, document, catalog, storage,
    isCollectionStorageKey: key => key.startsWith('pluginlib.'),
    importCatalogRights: (_catalog, _storage, data) => { imports.push(data.id); storage.setItem('pluginlib.status.v1', JSON.stringify(data)); },
    renderLibrary: options => renders.push(options.resetScroll),
    notify: (message, error) => notifications.push({message,error:!!error}),
    $: () => ({ after() {} })
  };
  runInNewContext(code, env);
  const picker = elements[0], button = elements[1];
  const open = file => {
    picker.files = file ? [file] : [];
    picker.value = 'selected';
    return picker.onchange();
  };
  return {env,storage,keys,notifications,imports,renders,invalidations,picker,button,open,
    changeRights: () => storage.setItem('pluginlib.status.v1', '{"b":"owned"}'),
    addRights: () => storage.setItem('pluginlib.owned.v1', '["b"]'),
    removeRights: () => keys.delete('pluginlib.licenseDetails.v1'),
    reorderKeys: () => { keys = new Map([...keys.entries()].reverse()); }};
}

test('28: latest rights import wins when files finish out of order', async () => {
  const f = fixture(), old = deferred('old.json', {id:'OLD'}), latest = deferred('latest.json', {id:'NEW'});
  const a = f.open(old.file), b = f.open(latest.file);
  latest.resolve(); await b;
  old.resolve(); await a;
  assert.deepEqual(f.imports, ['NEW']);
  assert.equal(f.notifications.at(-1).error, false);
});
test('28: older rejection cannot replace newer success notice', async () => {
  const f = fixture(), old = deferred('old.json', {id:'OLD'}), latest = deferred('latest.json', {id:'NEW'});
  const a = f.open(old.file), b = f.open(latest.file);
  latest.resolve(); await b;
  old.reject(); await a;
  assert.deepEqual(f.imports, ['NEW']);
  assert.equal(f.notifications.length, 1);
});
test('28: invalid latest JSON does not revive older pending import', async () => {
  const f = fixture(), old = deferred('old.json', {id:'OLD'}), latest = deferred('bad.json', {id:'BAD'});
  const a = f.open(old.file), b = f.open(latest.file);
  latest.resolveRaw('{'); await b;
  old.resolve(); await a;
  assert.deepEqual(f.imports, []);
  assert.equal(f.notifications.length, 1);
  assert.equal(f.notifications[0].error, true);
});
test('28: rights edited in another tab during file read prevent the write', async () => {
  const f = fixture(), item = deferred('rights.json', {id:'NEW'});
  const a = f.open(item.file); f.changeRights(); item.resolve(); await a;
  assert.deepEqual(f.imports, []);
  assert.match(f.notifications.at(-1).message, /droits ont changé/);
});
test('28: newly created rights key during file read is detected', async () => {
  const f = fixture(), item = deferred('rights.json', {id:'NEW'});
  const a = f.open(item.file); f.addRights(); item.resolve(); await a;
  assert.deepEqual(f.imports, []);
});
test('28: removed license detail key during read is detected', async () => {
  const f = fixture(), item = deferred('rights.json', {id:'NEW'});
  const a = f.open(item.file); f.removeRights(); item.resolve(); await a;
  assert.deepEqual(f.imports, []);
});
test('28: changed catalog identity during read prevents mixing catalog versions', async () => {
  const f = fixture(), item = deferred('rights.json', {id:'NEW'});
  const a = f.open(item.file); f.env.catalog = {plugins:[]}; item.resolve(); await a;
  assert.deepEqual(f.imports, []);
});
test('28: stable valid file imports exactly once and refreshes the library', async () => {
  const f = fixture(), item = deferred('rights.json', {id:'NEW'});
  const a = f.open(item.file); item.resolve(); await a;
  assert.deepEqual(f.imports, ['NEW']);
  assert.deepEqual(f.renders, [true]);
  assert.equal(f.notifications.at(-1).error, false);
});
test('28: unrelated storage changes or storage key iteration order do not reject valid import', async () => {
  const f = fixture(), item = deferred('rights.json', {id:'NEW'});
  const a = f.open(item.file);
  f.storage.setItem('lprep.unrelated', 'changed'); f.reorderKeys();
  item.resolve(); await a;
  assert.deepEqual(f.imports, ['NEW']);
});
test('28: cancelled picker does not invalidate a pending import', async () => {
  const f = fixture(), item = deferred('rights.json', {id:'NEW'});
  const a = f.open(item.file); await f.open(null); item.resolve(); await a;
  assert.deepEqual(f.imports, ['NEW']);
});
test('28: file field resets after selection and can reimport same filename', async () => {
  const f = fixture(), item = deferred('rights.json', {id:'ONE'});
  const a = f.open(item.file); assert.equal(f.picker.value, ''); item.resolve(); await a;
  const another = deferred('rights.json', {id:'TWO'});
  const b = f.open(another.file); another.resolve(); await b;
  assert.deepEqual(f.imports, ['ONE','TWO']);
});
test('28: oversized file refused before reading or writing', async () => {
  const f = fixture(), item = deferred('large.json', {id:'TOO_BIG'},20*1024*1024+1);
  const a = f.open(item.file); item.resolve(); await a;
  assert.deepEqual(f.imports, []);
  assert.match(f.notifications.at(-1).message,/volumineux/);
});
test('28: missing localStorage enumeration fails closed without import', async () => {
  const f = fixture(), item = deferred('rights.json', {id:'NEW'});
  f.env.storage = {getItem:()=>null, setItem:()=>{throw Error('should not write');}};
  const a = f.open(item.file); item.resolve(); await a;
  assert.deepEqual(f.imports, []);
  assert.match(f.notifications.at(-1).message,/indisponible/);
});
test('28: unavailable catalog refuses import before reading', async () => {
  const f = fixture(), item = deferred('rights.json', {id:'NEW'});
  f.env.catalog = undefined;
  const a = f.open(item.file); item.resolve(); await a;
  assert.deepEqual(f.imports, []);
  assert.match(f.notifications.at(-1).message,/Catalogue indisponible/);
});

test('28: an existing JSON import invalidates a concurrent iLok preview', async () => {
  const f = fixture();
  f.env.ilokCSVDocument = {rights: []};
  const file = deferred('collection.json', {id:'NEW'});
  const pending = f.open(file.file);
  file.resolve();
  await pending;
  assert.deepEqual(f.invalidations, [true]);
  assert.deepEqual(f.renders, [true]);
});
