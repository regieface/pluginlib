import test from 'node:test';
import assert from 'node:assert/strict';
import { DOCUMENTED_PLUGIN_VARIANTS, describeRack2PluginVariant,
  inventoryRack2PluginVariants } from '../lprep/lprep-rack2-plugin-variants.mjs';

const sample = (typeId, name) => ({ typeId, name, id: '1234' });
const f6m = 'AudioUnit-F6-RTA (m)-f8604374-5b426b63';
const f6s = 'AudioUnit-F6-RTA (s)-29d572e-5b426b7d';
const rcomp = 'AudioUnit-RCompressor (m)-371320d3-5f547263';

test('PATCH10K: trois variantes natives documentées restent distinctes', () => {
  assert.equal(DOCUMENTED_PLUGIN_VARIANTS.length, 3);
  assert.equal(new Set(DOCUMENTED_PLUGIN_VARIANTS.map(v => v.typeId)).size, 3);
  assert.ok(Object.isFrozen(DOCUMENTED_PLUGIN_VARIANTS));
});
test('PATCH10K: F6 mono AU identifié, sans autorisation implicite d’écriture', () => {
  const result = describeRack2PluginVariant(sample(f6m, 'F6-RTA (m)'), {appVersion:'2026.1.0'});
  assert.equal(result.hostFormat, 'AU');
  assert.equal(result.declaredBusVariant, 'mono');
  assert.equal(result.nativeEditionLabel, 'F6-RTA');
  assert.equal(result.identityStatus, 'exemple-documente');
  assert.equal(result.productId, null);
  assert.equal(result.nativeWriteAuthorized, false);
  assert.equal(result.installed, null);
  assert.equal(result.licensed, null);
});
test('PATCH10K: F6 stéréo et RCompressor mono restent deux identités natives distinctes', () => {
  const a = describeRack2PluginVariant(sample(f6s,'F6-RTA (s)'), {appVersion:'2026.1.0'});
  const b = describeRack2PluginVariant(sample(rcomp,'RCompressor (m)'), {appVersion:'2026.1.0'});
  assert.equal(a.declaredBusVariant,'stereo');
  assert.equal(b.declaredBusVariant,'mono');
  assert.notEqual(a.typeId,b.typeId);
  assert.equal(b.nativeEditionLabel,'RCompressor');
});
test('PATCH10K: une version LP différente perd la preuve de fixture', () => {
  const r = describeRack2PluginVariant(sample(f6m,'F6-RTA (m)'), {appVersion:'2027.1.0'});
  assert.equal(r.identityStatus,'declare-dans-fichier');
  assert.equal(r.evidence,null);
  assert.equal(r.nativeWriteAuthorized,false);
});
test('PATCH10K: identité AU nouvelle = déclarée, pas validée ni fusionnée', () => {
  const r = describeRack2PluginVariant(sample('AudioUnit-F6 (m)-00000001-00000002','F6 (m)'), {appVersion:'2026.1.0'});
  assert.equal(r.identityStatus,'declare-dans-fichier');
  assert.equal(r.nativeEditionLabel,'F6');
  assert.equal(r.productId,null);
  assert.equal(r.nativeWriteAuthorized,false);
});
test('PATCH10K: identité divergente = contradiction et pas d’édition déduite', () => {
  const r = describeRack2PluginVariant(sample(f6m,'F6-RTA (s)'), {appVersion:'2026.1.0'});
  assert.equal(r.identityStatus,'contradictoire');
  assert.equal(r.declaredBusVariant,null);
  assert.equal(r.nativeEditionLabel,null);
});
test('PATCH10K: VST3 est reconnu par préfixe, variante audio non présumée', () => {
  const r = describeRack2PluginVariant(sample('VST3-donnees-non-verifiees','Plugin (s)'), {appVersion:'2026.1.0'});
  assert.equal(r.hostFormat,'VST3');
  assert.equal(r.declaredBusVariant,null);
  assert.equal(r.identityStatus,'inconnu');
  assert.equal(r.nativeWriteAuthorized,false);
});
test('PATCH10K: absence d’identifiant ou entrée invalide ne produit jamais de fausse preuve', () => {
  assert.equal(describeRack2PluginVariant({ name:'F6-RTA (m)' }).identityStatus,'inconnu');
  assert.equal(describeRack2PluginVariant({name:'F6-RTA (m)'}).hostFormat,'inconnu');
  for(const bad of [undefined,null,[],42]) assert.throws(()=>describeRack2PluginVariant(bad));
});
test('PATCH10K: inventaire refuse les fichiers invalides sans les modifier', () => {
  const binary=Uint8Array.from([1,2,3,4]); const old=binary.slice();
  assert.throws(()=>inventoryRack2PluginVariants(binary));
  assert.deepEqual(binary,old);
  assert.throws(()=>inventoryRack2PluginVariants(null));
});
