import test from 'node:test';
import assert from 'node:assert/strict';
import { previewRack2LibraryLinks } from '../lprep/lprep-rack2-library-link.mjs';
import { describeRack2PluginVariant } from '../lprep/lprep-rack2-plugin-variants.mjs';

const M = 'AudioUnit-F6-RTA (m)-f8604374-5b426b63';
const S = 'AudioUnit-F6-RTA (s)-29d572e-5b426b7d';
const R = 'AudioUnit-RCompressor (m)-371320d3-5f547263';
const catalog = { plugins: [
  { id: 'waves--f6', vendor: 'Waves', name: 'F6-RTA' },
  { id: 'waves--rcomp', vendor: 'Waves', name: 'RCompressor' },
  { id: 'other--f6', vendor: 'Test', name: 'F6-RTA' },
  { id: 'excluded', name: 'Autre', exclude: true },
  { id: 'instrument', name: 'Synthé', recordType: 'instrument' },
  { id: 'duplicate', name: 'Double', duplicateOf: 'waves--f6' }
] };
function variant(id, name, appVersion='2026.1.0') {
  const descriptor = describeRack2PluginVariant({typeId:id,name,id:'inst1'}, {appVersion});
  return {...descriptor, instances:[{id:'inst1',chainName:'KICK',order:0}]};
}
const inv = variants => ({ appVersion:'2026.1.0', variants, warnings:[] });
const confirm = (v, productId) => ({
  typeId:v.typeId, nativeName:v.name, hostFormat:v.hostFormat,
  declaredBusVariant:v.declaredBusVariant, productId, confirmed:true
});

test('PATCH10L: aucun rapprochement automatique par le nom, même identique', () => {
  const native = variant(M,'F6-RTA (m)');
  const preview=previewRack2LibraryLinks(inv([native]),catalog);
  assert.equal(preview.variants[0].productId,null);
  assert.equal(preview.unresolvedCount,1);
  assert.equal(preview.nativeWriteAuthorized,false);
  assert.equal(preview.persistent,false);
});
test('PATCH10L: confirmation explicite d’une identité native exacte', () => {
  const native = variant(M,'F6-RTA (m)');
  const result=previewRack2LibraryLinks(inv([native]),catalog,[confirm(native,'waves--f6')]);
  assert.equal(result.linkedCount,1);
  assert.equal(result.variants[0].productId,'waves--f6');
  assert.equal(result.variants[0].resolutionStatus,'confirme');
  assert.equal(result.variants[0].installed,null);
  assert.equal(result.variants[0].licensed,null);
  assert.equal(result.variants[0].nativeWriteAuthorized,false);
});
test('PATCH10L: plusieurs variantes même produit uniquement par deux décisions distinctes', () => {
  const m=variant(M,'F6-RTA (m)'), s=variant(S,'F6-RTA (s)');
  const one=previewRack2LibraryLinks(inv([m,s]),catalog,[confirm(m,'waves--f6')]);
  assert.deepEqual(one.variants.map(v=>v.productId),['waves--f6',null]);
  const both=previewRack2LibraryLinks(inv([m,s]),catalog,[confirm(m,'waves--f6'),confirm(s,'waves--f6')]);
  assert.deepEqual(both.variants.map(v=>v.productId),['waves--f6','waves--f6']);
});
test('PATCH10L: pas de fusion implicite F6 et F6-RTA ni de RCompressor', () => {
  const f6plain=variant('AudioUnit-F6 (m)-00000001-00000002','F6 (m)');
  const rcomp=variant(R,'RCompressor (m)');
  const out=previewRack2LibraryLinks(inv([f6plain,rcomp]),catalog,[confirm(rcomp,'waves--rcomp')]);
  assert.deepEqual(out.variants.map(v=>v.productId),[null,'waves--rcomp']);
});
test('PATCH10L: pas de décision possible sans confirmation complète', () => {
  const native=variant(M,'F6-RTA (m)'), c=confirm(native,'waves--f6');
  for(const changed of [{...c,confirmed:false},{...c,nativeName:'F6-RTA (s)'},
    {...c,declaredBusVariant:'stereo'}, {...c,hostFormat:'VST3'},
    {...c,productId:'absent'}, {...c,typeId:'AudioUnit-unconnu'}, {...c,productId:''}])
    assert.throws(()=>previewRack2LibraryLinks(inv([native]),catalog,[changed]));
});
test('PATCH10L: rejette décisions en double et doublons du catalogue', () => {
  const native=variant(M,'F6-RTA (m)'), c=confirm(native,'waves--f6');
  assert.throws(()=>previewRack2LibraryLinks(inv([native]),catalog,[c,c]));
  assert.throws(()=>previewRack2LibraryLinks(inv([native]),[...catalog.plugins,catalog.plugins[0]],[c]));
  assert.throws(()=>previewRack2LibraryLinks(inv([native,native]),catalog,[c]));
});
test('PATCH10L: refuse une fiche instrument, exclue ou doublon', () => {
  const native=variant(M,'F6-RTA (m)');
  for(const id of ['excluded','instrument','duplicate'])
    assert.throws(()=>previewRack2LibraryLinks(inv([native]),catalog,[confirm(native,id)]));
});
test('PATCH10L: identité contradictoire ou inconnue : pas de rapprochement', () => {
  const contradictory=variant(M,'F6-RTA (s)');
  const vst=variant('VST3-no-verified-id','F6-RTA (s)');
  const preview=previewRack2LibraryLinks(inv([contradictory,vst]),catalog);
  assert.deepEqual(preview.variants.map(v=>v.productId),[null,null]);
  assert.equal(preview.variants[0].resolutionStatus,'contradictoire');
  for(const native of [contradictory,vst])
    assert.throws(()=>previewRack2LibraryLinks(inv([native]),catalog,[confirm(native,'waves--f6')]));
});
test('PATCH10L: ne modifie ni inventaire ni fiches ni décisions', () => {
  const native=variant(M,'F6-RTA (m)');
  const inventory=inv([native]), before=structuredClone(inventory);
  const cats=structuredClone(catalog), decisions=[confirm(native,'waves--f6')];
  const decisionCopy=structuredClone(decisions);
  const out=previewRack2LibraryLinks(inventory,catalog,decisions);
  out.variants[0].instances[0].chainName='MODIFIÉ';
  assert.deepEqual(inventory,before);
  assert.deepEqual(catalog,cats);
  assert.deepEqual(decisions,decisionCopy);
});
test('PATCH10L: états d’erreur à entrée invalide', () => {
  for(const bad of [null,{},[],{variants:{} }])
    assert.throws(()=>previewRack2LibraryLinks(bad,catalog));
  assert.throws(()=>previewRack2LibraryLinks(inv([]),null));
  assert.throws(()=>previewRack2LibraryLinks(inv([]),catalog,null));
});
