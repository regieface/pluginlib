import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {documentedDonorsForProduct,validateDonorRecord} from '../lprep/lprep-rack2-donor-vault.mjs';
const src = readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const html = readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
const css = readFileSync(new URL('../lprep/styles.css',import.meta.url),'utf8');
const hash='0'.repeat(64), donorHash='1'.repeat(64);
const bytes=new Uint8Array(100).fill(2);
const record=(productId, pluginTypeId='AudioUnit-F6')=>validateDonorRecord({
  id:`${hash}|${productId}|${pluginTypeId}`,sourceHash:hash,donorHash,
  productId,productName:productId,pluginTypeId,pluginName:'F6',
  chainId:'kick',chainName:'KICK',hostFormat:'AU',donorBytes:bytes
});
test('INSERT03: filtre exact par identité produit et SHA de source',()=>{
  const records=[record('waves-f6'),record('waves-rcomp','AudioUnit-RComp')];
  assert.deepEqual(documentedDonorsForProduct(records,hash,'waves-f6').map(r=>r.productId),['waves-f6']);
  assert.equal(documentedDonorsForProduct(records,'2'.repeat(64),'waves-f6').length,0);
  assert.equal(documentedDonorsForProduct(records,hash,'unmatched').length,0);
  assert.throws(()=>documentedDonorsForProduct(records,hash,''),/invalide/);
  assert.throws(()=>documentedDonorsForProduct([{...records[0],id:'tampered'}],hash,'waves-f6'));
});
test('INSERT03: le clic natif ouvre un aperçu d’insertion résolu automatiquement',()=>{
  assert.match(src,/if \(rack2Workspace\) \{\s*openNativeDonorForLibraryProduct\(plugin\);/);
  assert.match(src,/function openNativeDonorForLibraryProduct\(plugin\)/);
  assert.match(src,/workspace\.previewAutomaticAU\(chainIds\.map/);
  assert.match(src,/planStoredRack2DonorChoices\(rack2DonorRecords/);
  assert.match(src,/summary\.pluginTypeId !== record\.pluginTypeId/);
  assert.match(src,/rack2Workspace\.insertDocumentedPluginDonor\(rack2DonorSelection\.bytes\)/);
  assert.match(src,/donorLoad\.click\(\)/);
});
test('INSERT03: glisser-déposer natif interdit, confirmation et export séparés',()=>{
  assert.match(src,/if \(rack2Workspace\) \{ event\.preventDefault\(\); event\.stopImmediatePropagation\(\); \}/);
  assert.match(src,/if \(!rack2Workspace\) startDrag\(row/);
  assert.match(src,/donorApply\.disabled = true/);
  assert.match(src,/if \(rack2Workspace !== selection\.workspace \|\| !donorDialog\.open\)/);
  assert.match(html,/id="rack2-donor-apply"[^>]*disabled/);
  assert.match(html,/id="native-library-help"/);
  assert.match(css,/#native-library-help \{ display:none; \}/);
});
