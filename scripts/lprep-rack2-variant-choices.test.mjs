import test from 'node:test';
import assert from 'node:assert/strict';
import {previewRack2VariantChoices} from '../lprep/lprep-rack2-variant-choices.mjs';
import {previewRack2LibraryLinks} from '../lprep/lprep-rack2-library-link.mjs';
import {describeRack2PluginVariant, inventoryRack2PluginVariants} from '../lprep/lprep-rack2-plugin-variants.mjs';

const M='AudioUnit-F6-RTA (m)-f8604374-5b426b63';
const S='AudioUnit-F6-RTA (s)-29d572e-5b426b7d';
const R='AudioUnit-RCompressor (m)-371320d3-5f547263';
const catalog=[{id:'waves--f6',name:'F6'}, {id:'waves--rcomp',name:'RCompressor'}];
const make=(typeId,name,id) => ({
  ...describeRack2PluginVariant({typeId,name,id}, {appVersion:'2026.1.0'}),
  instances:[{id,chainName:'KICK',order:0}]
});
const m=make(M,'F6-RTA (m)','1'), s=make(S,'F6-RTA (s)','2'), r=make(R,'RCompressor (m)','3');
const confirm=(v,productId)=>({typeId:v.typeId,nativeName:v.name,
  hostFormat:v.hostFormat,declaredBusVariant:v.declaredBusVariant,productId,confirmed:true});
function linked(variants=[m,s,r], approved=[confirm(m,'waves--f6'),confirm(s,'waves--f6'),confirm(r,'waves--rcomp')]) {
  return previewRack2LibraryLinks({appVersion:'2026.1.0',variants,warnings:[]},catalog,approved);
}
const choose=(data=linked(), options={productId:'waves--f6',chainInputFormat:'stereo',chainOutputFormat:'stereo'}) =>
  previewRack2VariantChoices(data,options);

test('PATCH10M: deux variantes confirmées regroupées sans les fusionner',()=>{
  const out=choose();
  assert.equal(out.variantCount,2);
  assert.deepEqual(out.variants.map(v=>v.typeId),[M,S]);
  assert.deepEqual(out.variants.map(v=>v.nativeEditionLabel),['F6-RTA','F6-RTA']);
  assert.ok(out.variants.every(v=>v.hostFormat==='AU'));
});
test('PATCH10M: indices des canaux stéréo, pas preuve de compatibilité',()=>{
  const out=choose();
  assert.deepEqual(out.variants.map(v=>v.channelIndication),['libelle-different','libelle-correspond']);
  assert.equal(out.suggestedTypeId,null);
  assert.equal(out.nativeWriteAuthorized,false);
  assert.ok(out.variants.every(v=>!v.nativeWriteAuthorized));
});
test('PATCH10M: indices des canaux mono sans sélection automatique',()=>{
  const out=choose(linked(),{productId:'waves--f6',chainInputFormat:'mono',chainOutputFormat:'mono'});
  assert.deepEqual(out.variants.map(v=>v.channelIndication),['libelle-correspond','libelle-different']);
  assert.equal(out.suggestedTypeId,null);
});
test('PATCH10M: chaîne mono vers stéréo ne permet pas de déduire un bus compatible',()=>{
  const out=choose(linked(),{productId:'waves--f6',chainInputFormat:'mono',chainOutputFormat:'stereo'});
  assert.deepEqual(out.variants.map(v=>v.channelIndication),['indetermine','indetermine']);
});
test('PATCH10M: format multicanal inconnu ne peut être considéré compatible',()=>{
  const out=choose(linked(),{productId:'waves--f6',chainInputFormat:'multicanal (4)',chainOutputFormat:'multicanal (4)'});
  assert.deepEqual(out.variants.map(v=>v.channelIndication),['indetermine','indetermine']);
});
test('PATCH10M: liens non confirmés invisibles et pas de fusion par libellé',()=>{
  const out=choose(linked([m,s,r],[confirm(m,'waves--f6')]));
  assert.equal(out.variantCount,1);
  assert.equal(out.variants[0].typeId,M);
});
test('PATCH10M: fiche sans variante liée est vide sans association automatique',()=>{
  const out=choose(linked(),{productId:'other--f6',chainInputFormat:'stereo',chainOutputFormat:'stereo'});
  assert.equal(out.variantCount,0);
  assert.equal(out.selectionRequired,false);
});
test('PATCH10M: édition et format natifs conservés distincts sans conversion AU/VST3',()=>{
  const vst=make('VST3-unknown','F6-RTA (s)','4');
  const extra=linked([m,s,vst],[confirm(m,'waves--f6'),confirm(s,'waves--f6')]);
  const out=choose(extra);
  assert.equal(out.variantCount,2);
  assert.ok(!out.variants.some(v=>v.hostFormat==='VST3'));
});
test('PATCH10M: pas de licence ni installation déduites d’un .rack2',()=>{
  const out=choose();
  assert.equal(out.sessionProvesInstallation,false);
  assert.equal(out.persistent,false);
  assert.ok(out.variants.every(v=>v.installed===null&&v.licensed===null));
});
test('PATCH10M: refuse données contradictoires, lien manquant, doublons',()=>{
  assert.throws(()=>choose({...linked(),nativeWriteAuthorized:true}));
  assert.throws(()=>choose({...linked(),persistent:true}));
  assert.throws(()=>choose({...linked(),variants:[{...linked().variants[0],resolutionStatus:'a-verifier',productId:'waves--f6'}]}));
  assert.throws(()=>choose({...linked(),variants:[linked().variants[0],linked().variants[0]]}));
  assert.throws(()=>choose(null));
  assert.throws(()=>choose(linked(),{productId:'waves--f6',chainInputFormat:'',chainOutputFormat:'mono'}));
});
test('PATCH10M: aperçu sans effet de bord, modifications de sortie isolées',()=>{
  const data=linked(), options={productId:'waves--f6',chainInputFormat:'mono',chainOutputFormat:'mono'};
  const saved=structuredClone(data), opts=structuredClone(options);
  const out=choose(data,options); out.variants[0].nativeName='modifié';
  assert.deepEqual(data,saved); assert.deepEqual(options,opts);
});
test('PATCH10M: RCompressor reste sur sa propre fiche',()=>{
  const out=choose(linked(),{productId:'waves--rcomp',chainInputFormat:'mono',chainOutputFormat:'mono'});
  assert.deepEqual(out.variants.map(v=>v.typeId),[R]);
});
