import test from 'node:test';
import assert from 'node:assert/strict';
import { readRack2VariantPreferences, persistConfirmedRack2VariantPreference,
  verifyRack2VariantPreferences, RACK2_VARIANT_PREF_KEY } from '../lprep/lprep-rack2-variant-preferences.mjs';

function storage() {
  const map = new Map();
  return { getItem:k=>map.get(k)??null, setItem:(k,v)=>map.set(k,v), raw:map };
}
const verified={status:'committed',nativeInsertionVerified:true};
const choice={hostFormat:'AU',nativeEditionLabel:'F6-RTA'};
test('PATCH10O: aucune préférence n’est inventée',()=>{
  const out=readRack2VariantPreferences(storage());
  assert.equal(out.status,'vide');assert.equal(Object.keys(out.preferences).length,0);
});
test('PATCH10O: mémorise par fiche seulement après validation native',()=>{
  const s=storage();
  assert.throws(()=>persistConfirmedRack2VariantPreference(s,'waves-f6',choice,{status:'pending'}));
  assert.equal(s.raw.size,0);
  const first=persistConfirmedRack2VariantPreference(s,'waves-f6',choice,verified);
  assert.equal(first['waves-f6'].hostFormat,'AU');
  persistConfirmedRack2VariantPreference(s,'waves-rcomp',{hostFormat:'VST3',nativeEditionLabel:null},verified);
  assert.equal(readRack2VariantPreferences(s).preferences['waves-f6'].nativeEditionLabel,'F6-RTA');
  assert.equal(readRack2VariantPreferences(s).preferences['waves-rcomp'].hostFormat,'VST3');
});
test('PATCH10O: refus d’écraser une préférence illisible',()=>{
  const s=storage();s.setItem(RACK2_VARIANT_PREF_KEY, '{cassé');
  assert.equal(readRack2VariantPreferences(s).status,'lecture-refusee');
  assert.throws(()=>persistConfirmedRack2VariantPreference(s,'waves-f6',choice,verified));
  assert.equal(s.getItem(RACK2_VARIANT_PREF_KEY),'{cassé');
});
test('PATCH10O: schémas inconnus conservés intacts',()=>{
  const s=storage();const data=JSON.stringify({schema:2,preferences:{}});
  s.setItem(RACK2_VARIANT_PREF_KEY,data);
  assert.throws(()=>persistConfirmedRack2VariantPreference(s,'waves-f6',choice,verified));
  assert.equal(s.getItem(RACK2_VARIANT_PREF_KEY),data);
});
test('PATCH10O: refuse la pollution de prototype et les préférences douteuses',()=>{
  const s=storage();
  assert.throws(()=>persistConfirmedRack2VariantPreference(s,'__proto__',choice,verified));
  assert.throws(()=>persistConfirmedRack2VariantPreference(s,'waves-f6',{hostFormat:'AAX',nativeEditionLabel:'F6'},verified));
  assert.throws(()=>verifyRack2VariantPreferences(JSON.parse('{"__proto__":{"hostFormat":"AU","nativeEditionLabel":null}}')));
  assert.equal(s.raw.size,0);
});
test('PATCH10O: ne mutile pas les préférences fournies et refuse les champs inattendus',()=>{
  const original={'waves-f6':{hostFormat:'AU',nativeEditionLabel:'F6'}};
  const out=verifyRack2VariantPreferences(original);out['waves-f6'].hostFormat='VST3';
  assert.equal(original['waves-f6'].hostFormat,'AU');
  assert.throws(()=>verifyRack2VariantPreferences({'f6':{hostFormat:'AU',nativeEditionLabel:null,licensed:true}}));
});
test('PATCH10O: pas d’écriture quand le stockage est indisponible',()=>{
  assert.equal(readRack2VariantPreferences(null).status,'indisponible');
  assert.throws(()=>persistConfirmedRack2VariantPreference(null,'f6',choice,verified));
});
test('PATCH10O: deux formats distincts restent distincts dans le stockage',()=>{
  const s=storage();
  persistConfirmedRack2VariantPreference(s,'f6',{hostFormat:'AU',nativeEditionLabel:'F6-RTA'},verified);
  persistConfirmedRack2VariantPreference(s,'f6',{hostFormat:'VST3',nativeEditionLabel:'F6'},verified);
  assert.deepEqual({...readRack2VariantPreferences(s).preferences.f6},
    {hostFormat:'VST3',nativeEditionLabel:'F6'});
});
