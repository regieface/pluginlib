import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = file => readFileSync(new URL(file, import.meta.url),'utf8');
const app=read('../lprep/app.mjs');
const html=read('../lprep/index.html');
const fn=app.split('function showRack2VariantInventory() {')[1]?.split("$('#rack2-workspace-variants').onclick")[0];

test('PATCH10P : le rapprochement consulte uniquement les variantes réellement importées',()=>{
  assert.ok(fn);
  assert.match(fn,/inventoryRack2PluginVariants\(rack2Native.source\)/);
  assert.match(fn,/previewRack2ProductVariants\(/);
  assert.match(fn,/readRack2VariantPreferences\(storage\)/);
});
test('PATCH10P : validation manuelle positive et temporaire, jamais de correspondance de nom automatique',()=>{
  assert.match(fn,/let confirmations = \[\]/);
  assert.match(fn,/confirm\.onclick = \(\) =>/);
  assert.match(fn,/confirmed:true/);
  assert.match(fn,/confirmations = next/);
  assert.doesNotMatch(fn,/localStorage\.setItem|storage\?\.setItem|persistConfirmedRack2VariantPreference|rewriteRack2|toRack2Copy|saveAs|insertLibraryPlugin/);
});
test('PATCH10P : recherche explicite, sélection utilisateur, aucun HTML externe',()=>{
  assert.match(fn,/query\.length < 2/);
  assert.match(fn,/\.slice\(0, 25\)/);
  assert.match(fn,/products\.value/);
  assert.match(fn,/new Option\(/);
  assert.match(fn,/nativeText\(/);
  assert.doesNotMatch(fn,/innerHTML|insertAdjacentHTML|eval\(/);
});
test('PATCH10P : liens temporaires et insertion native limitée aux donneurs confirmés',()=>{
  assert.match(fn,/const currentWorkspace = rack2Workspace/);
  assert.match(fn,/rack2Workspace === currentWorkspace && dialog\.open/);
  assert.match(app,/if \(rack2Workspace\) \{\s*openNativeDonorForLibraryProduct\(plugin\);/);
  assert.match(app,/workspace\.previewDocumentedPluginDonor\(record\.donorBytes\)/);
  assert.match(app,/rack2Workspace\.insertDocumentedPluginDonor\(rack2DonorSelection\.bytes\)/);
  assert.match(app,/\$\('#plugin-library'\)\.inert = open/);
});
test('PATCH10P : la fenêtre sépare bien variante, fiche et chaîne, sans bouton d’insertion',()=>{
  for(const id of ['rack2-variant-link-native','rack2-variant-link-search','rack2-variant-link-product',
    'rack2-variant-link-confirm','rack2-variant-link-chain','rack2-variant-link-results','rack2-variant-link-status'])
    assert.match(html,new RegExp('id="'+id+'"'));
  const section=html.split('<details class="rack2-variant-link-panel">')[1].split('</details>')[0];
  assert.doesNotMatch(section,/Insérer|Enregistrer|Sauvegarder/);
  assert.match(section,/aperçu temporaire/);
});
