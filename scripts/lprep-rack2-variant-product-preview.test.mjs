import test from 'node:test';
import assert from 'node:assert/strict';
import {previewRack2ProductVariants} from '../lprep/lprep-rack2-variant-product-preview.mjs';
import {describeRack2PluginVariant} from '../lprep/lprep-rack2-plugin-variants.mjs';

const M='AudioUnit-F6-RTA (m)-f8604374-5b426b63';
const S='AudioUnit-F6-RTA (s)-29d572e-5b426b7d';
const R='AudioUnit-RCompressor (m)-371320d3-5f547263';
const catalog={plugins:[{id:'waves--f6',name:'F6',vendor:'Waves'},
  {id:'waves--rcomp',name:'RCompressor',vendor:'Waves'},
  {id:'else--f6',name:'F6',vendor:'Example'},
  {id:'excluded',name:'F6',exclude:true}]};
const v=(id,name)=>({...describeRack2PluginVariant({typeId:id,name},{appVersion:'2026.1.0'}),
  instances:[{id:'instance1',chainId:'1',chainName:'KICK',order:0}]});
const m=v(M,'F6-RTA (m)'),s=v(S,'F6-RTA (s)'),r=v(R,'RCompressor (m)');
const inventory={appVersion:'2026.1.0',variants:[m,s,r],warnings:[]};
const confirm=(variant,productId)=>({typeId:variant.typeId,nativeName:variant.name,
  hostFormat:variant.hostFormat,declaredBusVariant:variant.declaredBusVariant,productId,confirmed:true});
const options=(overrides={})=>({inventory,catalog,confirmations:[],productId:'waves--f6',
  chainInputFormat:'mono',chainOutputFormat:'mono',...overrides});

test('PATCH10P : aucun lien par simple ressemblance avec la bibliothèque',()=>{
  const out=previewRack2ProductVariants(options());
  assert.equal(out.linkedCount,0);assert.equal(out.unresolvedCount,3);
  assert.deepEqual(out.variants,[]);
});
test('PATCH10P : une confirmation explicite donne une variante lisible mais non insérable',()=>{
  const out=previewRack2ProductVariants(options({confirmations:[confirm(m,'waves--f6')]}));
  assert.equal(out.linkedCount,1);assert.equal(out.variants[0].typeId,M);
  assert.equal(out.variants[0].blockedReason,'installation-non-confirmee');
  assert.equal(out.variants[0].selectable,false);
  assert.equal(out.executionPermitted,false); assert.equal(out.nativeWriteAuthorized,false);
});
test('PATCH10P : mono et stéréo identifiés sans preuve de compatibilité réelle',()=>{
  const linked=[confirm(m,'waves--f6'),confirm(s,'waves--f6')];
  const mono=previewRack2ProductVariants(options({confirmations:linked}));
  const stereo=previewRack2ProductVariants(options({confirmations:linked,
    chainInputFormat:'stereo',chainOutputFormat:'stereo'}));
  assert.deepEqual(mono.variants.map(x=>x.typeId),[M,S]);
  assert.deepEqual(stereo.variants.map(x=>x.typeId),[M,S]);
  assert.equal(mono.linkedCount,2);assert.equal(stereo.linkedCount,2);
  assert.ok(stereo.variants.every(x=>!x.selectable));
});
test('PATCH10P : préférences ne rendent aucune variante disponible',()=>{
  const result=previewRack2ProductVariants(options({confirmations:[confirm(s,'waves--f6')],
    preferences:{'waves--f6':{hostFormat:'AU',nativeEditionLabel:'F6-RTA'}}}));
  assert.equal(result.interaction,'indisponible');assert.equal(result.selectionRequired,false);
});
test('PATCH10P : refus de mutation et retour de données copiées',()=>{
  const args=options({confirmations:[confirm(m,'waves--f6')]});
  const old=structuredClone(args);
  const out=previewRack2ProductVariants(args);
  out.variants[0].nativeName='CORROMPU';
  assert.deepEqual(args,old);
});
test('PATCH10P : fiche de RCompressor distincte de F6, même sur une chaîne commune',()=>{
  const out=previewRack2ProductVariants(options({confirmations:[confirm(m,'waves--f6'),confirm(r,'waves--rcomp')],
    productId:'waves--rcomp'}));
  assert.deepEqual(out.variants.map(x=>x.typeId),[R]);
});
test('PATCH10P : décisions non confirmées ou changeant l’identité rejetées',()=>{
  const c=confirm(m,'waves--f6');
  for(const changed of [{...c,confirmed:false},{...c,hostFormat:'VST3'},
    {...c,typeId:'VST3-f6'},{...c,productId:'excluded'}]) {
    assert.throws(()=>previewRack2ProductVariants(options({confirmations:[changed]})));
  }
});
test('PATCH10P : refus des doublons, formats manquants et identifiants inconnus',()=>{
  const c=confirm(m,'waves--f6');
  assert.throws(()=>previewRack2ProductVariants(options({confirmations:[c,c]})));
  for(const bad of [{productId:''},{chainInputFormat:''},{chainOutputFormat:null},
    {catalog:null},{inventory:null},{confirmations:null}])
    assert.throws(()=>previewRack2ProductVariants(options(bad)));
});
test('PATCH10P : une identité documentée dans un fichier ne prouve pas son installation',()=>{
  const out=previewRack2ProductVariants(options({confirmations:[confirm(m,'waves--f6')]}));
  assert.equal(out.linkedCount,1);
  assert.equal(out.variants[0].blockedReason,'installation-non-confirmee');
  assert.equal(out.executionPermitted,false);
});
test('PATCH10P : consultation sans effet de bord sur inventaire et catalogue',()=>{
  const oldInventory=structuredClone(inventory), oldCatalog=structuredClone(catalog);
  previewRack2ProductVariants(options({confirmations:[confirm(m,'waves--f6')]}));
  assert.deepEqual(inventory,oldInventory);
  assert.deepEqual(catalog,oldCatalog);
});
