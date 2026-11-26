import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const body=app.split('donorApply.onclick = async () => {')[1]?.split('function showRack2VariantInventory()')[0];
const failure=body?.split('  } catch (error) {').at(-1);
test('LIB-51 : confirmation refusée invalide son aperçu',()=>{
  assert.ok(failure);
  assert.match(failure,/rack2DonorSelection = null;/);
  assert.match(failure,/donorApply\.disabled = true;/);
  assert.doesNotMatch(failure,/donorApply\.disabled = false;/);
});
test('LIB-51 : une ancienne erreur ne perturbe pas la sélection plus récente',()=>{
  assert.match(failure,/donorDialog\.open/);
  assert.match(failure,/rack2Workspace === selection\.workspace/);
  assert.match(failure,/rack2DonorSelection === selection/);
  assert.match(failure,/rack2DonorRequest === selection\.request/);
});
test('LIB-51 : une nouvelle prévisualisation reste nécessaire',()=>{
  assert.match(failure,/Rechoisir le modèle ou réimporter le donneur/);
  assert.match(body,/await assertSourceAtPreview\(\)/);
  assert.match(body,/await donorVault\.assertUnchanged\(selectedDonor/);
});
