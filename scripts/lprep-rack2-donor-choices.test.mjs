import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planStoredRack2DonorChoices} from '../lprep/lprep-rack2-donor-choices.mjs';
const H='a'.repeat(64), D='b'.repeat(64);
const donor = (typeId, pluginName, chainId, productId='waves-f6')=>({
  id:`${H}|${productId}|${typeId}`, sourceHash:H, donorHash:D,
  productId,productName:productId,pluginTypeId:typeId,pluginName,
  chainId,chainName:chainId==='kick'?'KICK':'OH',hostFormat:'AU',
  donorBytes:new Uint8Array(64).fill(1)
});
const f6m=donor('AudioUnit-F6-RTA (m)-f8604374-5b426b63','F6-RTA (m)','kick');
const f6s=donor('AudioUnit-F6-RTA (s)-29d572e-5b426b7d','F6-RTA (s)','oh');
const rcomp=donor('AudioUnit-RCompressor (m)-371320d3-5f547263','RCompressor (m)','kick','waves-rcomp');

test('INSERT04: sélection de KICK exclut donneur OH même avec préférence stéréo',()=>{
  const p=planStoredRack2DonorChoices([f6m,f6s],{sourceHash:H,productId:'waves-f6',
    targetChainId:'kick',preferences:{'waves-f6':{hostFormat:'AU',nativeEditionLabel:'F6-RTA'}}});
  assert.equal(p.targetCount,1);
  assert.equal(p.suggestedId,f6m.id);
  assert.equal(p.options.find(v=>v.id===f6s.id).targetMatches,false);
  assert.equal(p.nativeWriteAuthorized,false);
  assert.equal(p.requiresConfirmation,true);
});
test('INSERT04: session différente ou fiche non confirmée ne produit aucun modèle',()=>{
  assert.equal(planStoredRack2DonorChoices([f6m],{sourceHash:'c'.repeat(64),
    targetChainId:'kick'}).options.length,0);
  assert.equal(planStoredRack2DonorChoices([f6m],{sourceHash:H,productId:'wrong',
    targetChainId:'kick'}).options.length,0);
});
test('INSERT04: les deux éditions restent distinctes, ordre stable sans préférence',()=>{
  const alt=donor('AudioUnit-F6 (m)-00000000-00000000','F6 (m)','kick');
  const options=planStoredRack2DonorChoices([alt,f6m],{sourceHash:H,productId:'waves-f6',
    targetChainId:'kick'});
  assert.equal(options.targetCount,2);
  assert.equal(options.suggestedId,null);
  assert.equal(options.options[0].nativeEditionLabel,'F6');
  assert.equal(options.options[1].nativeEditionLabel,'F6-RTA');
  const preferred=planStoredRack2DonorChoices([alt,f6m],{sourceHash:H,productId:'waves-f6',
    targetChainId:'kick',preferences:{'waves-f6':{hostFormat:'AU',nativeEditionLabel:'F6-RTA'}}});
  assert.equal(preferred.options[0].nativeEditionLabel,'F6-RTA');
  assert.equal(preferred.suggestedId,f6m.id);
});
test('INSERT04: un autre produit ne peut être proposé pour F6',()=>{
  const options=planStoredRack2DonorChoices([f6m,rcomp],{sourceHash:H,
    productId:'waves-f6',targetChainId:'kick'});
  assert.equal(options.options.length,1);
});
test('INSERT04: sources non valides, identités et formats contradictoires refusés',()=>{
  assert.throws(()=>planStoredRack2DonorChoices([f6m],{sourceHash:H,targetChainId:''}));
  assert.throws(()=>planStoredRack2DonorChoices([{...f6m,hostFormat:'VST3'}],{
    sourceHash:H,targetChainId:'kick'}),/contradictoire/);
  assert.throws(()=>planStoredRack2DonorChoices([f6m,f6m],{
    sourceHash:H,targetChainId:'kick'}),/double/);
  assert.throws(()=>planStoredRack2DonorChoices([{...f6m,id:'tamper'}],{
    sourceHash:H,targetChainId:'kick'}));
});
test('INSERT04: l’application vérifie la chaîne AVANT l’écriture et mémorise seulement APRES',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  assert.match(app,/if \(nativeDonorSelectedChain\(\) !== selection\.summary\.chainId\)/);
  assert.match(app,/if \(nativeDonorSelectedChain\(\) !== summary\.chainId\)/);
  assert.match(app,/persistConfirmedRack2VariantPreference\(/);
  assert.ok(app.indexOf('rack2Workspace.insertDocumentedPluginDonor(rack2DonorSelection.bytes)') <
    app.indexOf('persistConfirmedRack2VariantPreference(globalThis.localStorage'));
  assert.match(app,/donorApply\.disabled = true/);
});
