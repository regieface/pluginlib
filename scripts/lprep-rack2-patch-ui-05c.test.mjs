import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../lprep/app.mjs', import.meta.url), 'utf8');
const css = readFileSync(new URL('../lprep/styles.css', import.meta.url), 'utf8');
test('PATCH05C: clic hors du selecteur natif ferme sans modifier le routage', () => {
  const section = app.split('function openNativePatchEditor(chain, button) {')[1]
    .split('function renderNativePatchGrids() {')[0];
  assert.match(section, /event\.target !== patchEditDialog/);
  assert.match(section, /getBoundingClientRect\(\)/);
  assert.match(section, /patchEditDialog\.addEventListener\('click', onNativeBackdropClick\)/);
  assert.match(section, /patchEditDialog\.removeEventListener\('click', onNativeBackdropClick\)/);
  assert.match(section, /closeButton\.textContent = 'Fermer'/);
  assert.match(section, /closeButton\.textContent = formerCloseText/);
  assert.match(section, /rack2Workspace\.setHardwareLaneConnections\(/);
  assert.match(section, /event\.shiftKey \|\| event\.metaKey \|\| event\.ctrlKey/);
});
test('PATCH05C: presentations natives contenues et informations integrales accessibles', () => {
  assert.match(css, /PATCH-05C: Native/);
  assert.match(css, /\.editor\.rack2-workspace-active \.chain-patch \.patch-indicator-route/);
  assert.match(css, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /text-overflow: ellipsis/);
  const section = app.split('function nativePatchIndicator(chain) {')[1]
    .split('function nativePluginTile(plugin) {')[0];
  assert.match(section, /patchIndicator\(/);
  assert.match(section, /count <= 1/);
  assert.match(section, /\.routing-compact/);
  assert.match(section, /return indicator/);
});
