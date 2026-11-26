import test from 'node:test';
import assert from 'node:assert/strict';
import {planRack2VariantPicker,rememberRack2VariantPreference} from '../lprep/lprep-rack2-variant-picker.mjs';

const M = 'AudioUnit-F6-RTA (m)-f8604374-5b426b63';
const S = 'AudioUnit-F6-RTA (s)-29d572e-5b426b7d';
const VST = 'VST3-F6-X';
const entry = (typeId, hostFormat, bus, edition='F6-RTA') => ({
  typeId, nativeName: edition + (bus==='libelle-correspond'?' (s)':' (m)'),
  hostFormat, declaredBusVariant: bus === 'libelle-correspond'?'stereo':'mono',
  nativeEditionLabel:edition, channelIndication:bus, installed:null,licensed:null,
  nativeWriteAuthorized:false
});
const preview = (variants=[entry(M,'AU','libelle-different'),entry(S,'AU','libelle-correspond')]) => ({
  productId:'waves--f6', variants, nativeWriteAuthorized:false,persistent:false,
  sessionProvesInstallation:false
});
const proof = (v, values={}) => ({typeId:v.typeId,productId:'waves--f6',hostFormat:v.hostFormat,
  installed:true,licensed:true,busCompatible:true,nativeRecipeValidated:true,...values});
const call=(v=preview(),readiness=[],preferences={})=>planRack2VariantPicker(v,{readiness,preferences});

test('PATCH10N: aucune attestation = aucune sélection automatique',()=>{
  const out=call(); assert.equal(out.interaction,'indisponible');
  assert.equal(out.suggestedTypeId,null);assert.equal(out.availableCount,0);
  assert.ok(out.variants.every(v=>v.blockedReason==='installation-non-confirmee'));
  assert.equal(out.nativeWriteAuthorized,false);assert.equal(out.executionPermitted,false);
});
test('PATCH10N: un seul choix réellement attesté propose le flux direct',()=>{
  const v=preview(); const out=call(v,[proof(v.variants[1])]);
  assert.equal(out.interaction,'insertion-directe-a-confirmer');
  assert.equal(out.suggestedTypeId,S);assert.equal(out.selectionRequired,false);
  assert.equal(out.executionPermitted,false);
});
test('PATCH10N: deux choix attestés ouvrent le sélecteur même avec préférence',()=>{
  const v=preview([entry(S,'AU','libelle-correspond'),entry(VST,'VST3','libelle-correspond')]);
  const out=call(v,v.variants.map(x=>proof(x)),{'waves--f6':{hostFormat:'VST3',nativeEditionLabel:null}});
  assert.equal(out.interaction,'ouvrir-selecteur'); assert.equal(out.selectionRequired,true);
  assert.equal(out.suggestedTypeId,VST);assert.equal(out.executionPermitted,false);
});
test('PATCH10N: édition préférée et format préféré peuvent désigner une variante',()=>{
  const v=preview([entry(S,'AU','libelle-correspond'),entry(VST,'VST3','libelle-correspond','F6')]);
  const out=call(v,v.variants.map(x=>proof(x)),{'waves--f6':{hostFormat:'VST3',nativeEditionLabel:'F6'}});
  assert.equal(out.suggestedTypeId,VST);
});
test('PATCH10N: aucune préférence et plusieurs variantes => pas de choix arbitraire',()=>{
  const v=preview([entry(S,'AU','libelle-correspond'),entry(VST,'VST3','libelle-correspond')]);
  const out=call(v,v.variants.map(x=>proof(x)));
  assert.equal(out.suggestedTypeId,null);
});
test('PATCH10N: préfère une seule variante si score préférentiel unique',()=>{
  const v=preview([entry(S,'AU','libelle-correspond'),entry(VST,'VST3','libelle-correspond')]);
  assert.equal(call(v,v.variants.map(x=>proof(x)),{'waves--f6':{hostFormat:'AU',nativeEditionLabel:null}}).suggestedTypeId,S);
});
test('PATCH10N: un bus inconnu/mixte ne devient pas compatible sur simple attestation',()=>{
  const v=preview([entry(S,'AU','indetermine')]);
  const out=call(v,[proof(v.variants[0])]);
  assert.equal(out.interaction,'indisponible');assert.equal(out.variants[0].blockedReason,'bus-non-valide');
});
test('PATCH10N: la variante mono est écartée pour une chaîne stéréo',()=>{
  const v=preview();const out=call(v,v.variants.map(x=>proof(x)));
  assert.equal(out.variants[0].blockedReason,'bus-non-valide');
  assert.equal(out.suggestedTypeId,S);
});
test('PATCH10N: droits, installation, compatibilité et moteur doivent être confirmés',()=>{
  const v=preview([entry(S,'AU','libelle-correspond')]);
  const cases=[['installed','installation-non-confirmee'],['licensed','licence-non-confirmee'],
    ['busCompatible','bus-non-valide'],['nativeRecipeValidated','insertion-native-non-validee']];
  for(const [field,reason] of cases){
    assert.equal(call(v,[proof(v.variants[0],{[field]:null})]).variants[0].blockedReason,reason);
  }
});
test('PATCH10N: refuse attestation d’identité ou format contradictoires',()=>{
  const v=preview([entry(S,'AU','libelle-correspond')]);
  assert.throws(()=>call(v,[proof(v.variants[0],{productId:'autre'})]));
  assert.throws(()=>call(v,[proof(v.variants[0],{hostFormat:'VST3'})]));
  assert.throws(()=>call(v,[proof(v.variants[0]),proof(v.variants[0])]));
  assert.throws(()=>call(v,[proof(entry(VST,'VST3','libelle-correspond'))]));
});
test('PATCH10N: refuse données fausses et aperçu mutable sans provenance',()=>{
  assert.throws(()=>call({...preview(),nativeWriteAuthorized:true}));
  assert.throws(()=>call({...preview(),sessionProvesInstallation:true}));
  assert.throws(()=>call(preview([{...entry(S,'AU','libelle-correspond'),installed:true}])));
  assert.throws(()=>call(preview([entry(S,'AU','libelle-correspond'),entry(S,'AU','libelle-correspond')])));
  assert.throws(()=>call(preview(),[{typeId:S,productId:'waves--f6',hostFormat:'AU',installed:'oui'}]));
});
test('PATCH10N: mémorisation par fiche, sans mutation et sans persistance automatique',()=>{
  const before={'other':{hostFormat:'VST3',nativeEditionLabel:'Other'}};
  const result=rememberRack2VariantPreference(before,'waves--f6',{hostFormat:'AU',nativeEditionLabel:'F6-RTA'});
  assert.deepEqual(before,{'other':{hostFormat:'VST3',nativeEditionLabel:'Other'}});
  assert.deepEqual(result['waves--f6'],{hostFormat:'AU',nativeEditionLabel:'F6-RTA'});
  assert.throws(()=>rememberRack2VariantPreference(before,'waves--f6',{hostFormat:'AAX',nativeEditionLabel:'F6'}));
});
test('PATCH10N: l’aperçu et les attestations restent intacts après le plan',()=>{
  const v=preview([entry(S,'AU','libelle-correspond')]);const proofs=[proof(v.variants[0])];
  const orig=structuredClone(v);const originalProof=structuredClone(proofs);
  const out=call(v,proofs);out.variants[0].nativeName='modifié';
  assert.deepEqual(v,orig);assert.deepEqual(proofs,originalProof);
});
