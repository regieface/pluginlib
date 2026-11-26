import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL(p,import.meta.url),'utf8');
const app=read('../lprep/app.mjs');
const html=read('../lprep/index.html');
test('PATCH10O : inventaire consultatif accessible seulement avec une session native',()=>{
  assert.match(app,/if \(!rack2Workspace \|\| !rack2Native\) return;/);
  assert.match(app,/inventoryRack2PluginVariants\(rack2Native.source\)/);
  assert.match(app,/\$\('#rack2-workspace-variants'\)\.onclick = showRack2VariantInventory/);
  assert.match(html,/id="rack2-workspace-variants"/);
  assert.match(html,/id="rack2-variants-dialog"/);
});
test('PATCH10O : les informations sont échappées par construction de nœuds DOM, pas de HTML externe',()=>{
  const body=app.split('function showRack2VariantInventory() {')[1].split('function nativePluginTile')[0];
  assert.match(body,/nativeText\('strong'/);
  assert.match(body,/table\.replaceChildren\(\)/);
  assert.doesNotMatch(body,/innerHTML|insertAdjacentHTML|toRack2Copy|rewriteRack2/);
});
test('PATCH10O : les opérations natives restent strictement contrôlées',()=>{
  assert.match(app,/if \(rack2Workspace\) \{\s*openNativeDonorForLibraryProduct\(plugin\);/);
  assert.match(app,/workspace\.previewDocumentedPluginDonor\(record\.donorBytes\)/);
  assert.match(app,/rack2Workspace\.insertDocumentedPluginDonor\(rack2DonorSelection\.bytes\)/);
  assert.match(app,/\$\('#plugin-library'\)\.inert = open/);
  assert.match(app,/persistConfirmedRack2VariantPreference\(globalThis\.localStorage/);
  assert.match(app,/if \(nativeDonorSelectedChain\(\) !== selection\.summary\.chainId\)/);
});
