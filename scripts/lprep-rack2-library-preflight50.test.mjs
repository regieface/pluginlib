import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const scope=src.split('function openNativeDonorForLibraryProduct(plugin) {')[1]?.split('function openNativeDonorDialog(plugin = null) {')[0];
const refresh=src.split('async function refreshNativeDonors(workspace, request) {')[1]?.split('function openNativeDonorForLibraryProduct(plugin) {')[0];
const chooser=src.split('function renderSavedDonors() {')[1]?.split('async function refreshNativeDonors(workspace, request) {')[0];
test('LIB-50 : aucun choix natif de destination implicite sans chaîne',()=>{
  assert.ok(scope);
  assert.match(scope,/if \(chainSelectionIds\(\)\.length === 0\)/);
  assert.ok(scope.indexOf('chainSelectionIds().length === 0') < scope.indexOf('previewLibraryAUInsertion(plugin)'));
});
test('LIB-50 : la sélection multiple attestée reste autorisée',()=>{
  assert.doesNotMatch(scope,/chainSelectionIds\(\)\.length !== 1|chainSelectionIds\(\)\.length > 1/);
  assert.match(scope,/previewLibraryAUInsertion\(plugin\)/);
});
test('LIB-50 : filtrage produit et session non contournés',()=>{
  assert.match(scope,/plugin\.exclude \|\| plugin\.duplicateOf \|\| plugin\.recordType === 'instrument'/);
  assert.match(scope,/workspace\.previewAutomaticAU/);
  assert.match(chooser,/planStoredRack2DonorChoices\(rack2DonorRecords/);
  assert.match(chooser,/productId:donorLibraryProductId/);
  assert.match(refresh,/donorLoad\.click\(\)/);
});
test('LIB-50 : absence de recette annoncée sans déduire une licence',()=>{
  assert.match(refresh,/Aucun modèle LiveProfessor vérifié et compatible pour cette fiche/);
  assert.match(refresh,/La présence d’une installation ou licence ne prouve pas une recette d’insertion/);
  assert.doesNotMatch(scope,/insertAttestedNativeAU|\.insertDocumentedPluginDonor\(/);
});
