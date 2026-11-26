import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateLocalInstallationsExport} from '../lprep/lprep-local-installations.mjs';
import {
  PERSONAL_INSTALLATIONS_KEY, evidenceUnitsForBundle, installationEvidenceUnits,
  validatePersonalInstallationsState, readPersonalInstallations, writePersonalInstallations,
  replacePersonalInstallationsScan, confirmPersonalInstallationLink,
  removePersonalInstallationLink, personalInstallationSummary,
  personalInstallationForProduct, searchInstallationReview
} from '../lprep/lprep-personal-installations.mjs';

const clone=x=>JSON.parse(JSON.stringify(x));
function report() {return validateLocalInstallationsExport({
  schema:1,kind:'lprep-local-installations',source:'macos-bundle-scan',complete:true,
  counts:{AU:2,VST3:1,total:3},entries:[
    {format:'AU',scope:'systeme',bundleName:'WaveShell.component',bundleId:'com.waves.shell',reportedName:'WaveShell',
      metadataStatus:'lu',installationObserved:true,licenseStatus:'inconnu',nativeWriteAuthorized:false,
      auComponents:[
        {type:'aufx',subType:'F6MO',manufacturer:'WAVS',name:'F6-RTA mono'},
        {type:'aufx',subType:'RCMO',manufacturer:'WAVS',name:'RCompressor mono'}
      ]},
    {format:'AU',scope:'utilisateur',bundleName:'Unknown.component',bundleId:null,reportedName:'Unknown',
      metadataStatus:'indisponible',installationObserved:true,licenseStatus:'inconnu',nativeWriteAuthorized:false,auComponents:[]},
    {format:'VST3',scope:'systeme',bundleName:'CompBundle.vst3',bundleId:'com.example.comp',reportedName:'CompBundle',
      metadataStatus:'lu',installationObserved:true,licenseStatus:'inconnu',nativeWriteAuthorized:false,auComponents:[]}
  ],provesLicense:false,provesHostCompatibility:false,provesNativeIdentity:false,nativeWriteAuthorized:false
});}
const products=[
  {id:'waves--f6',name:'F6',vendor:'Waves'},
  {id:'waves--rcomp',name:'RCompressor',vendor:'Waves'},
  {id:'test--comp',name:'Comp',vendor:'Test'},
  {id:'test--instrument',name:'Synth',recordType:'instrument'},
  {id:'test--excluded',exclude:true},
  {id:'test--duplicate',duplicateOf:'waves--f6'}
];
const storage=()=>{const m=new Map();return {
  getItem:k=>m.get(k)??null,setItem:(k,v)=>{m.set(k,v);},peek:()=>m,
};};
const base=()=>replacePersonalInstallationsScan({schema:1,kind:'lprep-personal-installations',inventory:null,links:[]},report());

test('BIB02: une shell AU multidéclaration fournit deux observations distinctes et non un produit implicite',()=>{
  const units=evidenceUnitsForBundle(report().entries[0]);
  assert.equal(units.length,2);
  assert.notEqual(units[0].key,units[1].key);
  assert.equal(units.every(x=>x.kind==='au-component'&&x.linkable),true);
  assert.deepEqual(personalInstallationSummary(base()).linkedCount,0);
  assert.equal(personalInstallationForProduct(base(),'waves--f6').status,'inconnu');
});
test('BIB02: une déclaration AU inconnue reste dans la file et ne peut être liée',()=>{
  const current=base();const unknown=evidenceUnitsForBundle(current.inventory.entries[1])[0];
  assert.equal(unknown.linkable,false);
  assert.throws(()=>confirmPersonalInstallationLink(current,unknown.key,'waves--f6',products));
  assert.equal(personalInstallationSummary(current).ambiguousCount,1);
});
test('BIB02: confirmer explicitement F6 AU ne confirme ni RCompressor ni licence',()=>{
  const initial=base();const [f6,rcomp]=evidenceUnitsForBundle(initial.inventory.entries[0]);
  const next=confirmPersonalInstallationLink(initial,f6.key,'waves--f6',products);
  assert.equal(personalInstallationForProduct(next,'waves--f6').status,'au-observe');
  assert.equal(personalInstallationForProduct(next,'waves--rcomp').status,'inconnu');
  assert.equal(personalInstallationForProduct(next,'waves--f6').licenseAttested,false);
  assert.equal(personalInstallationForProduct(next,'waves--f6').nativeWriteAuthorized,false);
  assert.equal(personalInstallationSummary(next).linkedCount,1);
  assert.equal(personalInstallationSummary(next).pendingCount,3);
  assert.equal(personalInstallationSummary(initial).linkedCount,0);
  assert.equal(rcomp.linkable,true);
});
test('BIB02: un bundle VST3 lié ne prouve pas la classe ni une compatibilité LP',()=>{
  const initial=base();const vst=evidenceUnitsForBundle(initial.inventory.entries[2])[0];
  const next=confirmPersonalInstallationLink(initial,vst.key,'test--comp',products);
  assert.equal(personalInstallationForProduct(next,'test--comp').status,'bundle-vst3-observe');
  assert.equal(personalInstallationForProduct(next,'test--comp').nativeWriteAuthorized,false);
});
test('BIB02: refus des fiches absentes, instruments, exclues, doublons',()=>{
  const current=base();const key=evidenceUnitsForBundle(current.inventory.entries[0])[0].key;
  for(const productId of ['unknown','test--instrument','test--excluded','test--duplicate'])
    assert.throws(()=>confirmPersonalInstallationLink(current,key,productId,products));
});
test('BIB02: aucune réassociation silencieuse, dissociation explicite',()=>{
  const initial=base();const key=evidenceUnitsForBundle(initial.inventory.entries[0])[0].key;
  const confirmed=confirmPersonalInstallationLink(initial,key,'waves--f6',products);
  assert.deepEqual(confirmPersonalInstallationLink(confirmed,key,'waves--f6',products),confirmed);
  assert.throws(()=>confirmPersonalInstallationLink(confirmed,key,'waves--rcomp',products));
  const removed=removePersonalInstallationLink(confirmed,key);
  assert.equal(removed.links.length,0);
  assert.equal(confirmed.links.length,1);
});
test('BIB02: scan complet sans unité précédente n’efface pas les liens historiques',()=>{
  const initial=base(),key=evidenceUnitsForBundle(initial.inventory.entries[0])[0].key;
  const linked=confirmPersonalInstallationLink(initial,key,'waves--f6',products);
  const empty=report();empty.entries=[];empty.counts={AU:0,VST3:0,total:0};
  const updated=replacePersonalInstallationsScan(linked,empty);
  assert.equal(updated.links.length,1);
  assert.equal(personalInstallationForProduct(updated,'waves--f6').status,'non-observe-au-dernier-scan');
  assert.equal(personalInstallationSummary(updated).historicalLinks,1);
});
test('BIB02: scan partiel sans unité ne prouve jamais une désinstallation',()=>{
  const initial=base(),key=evidenceUnitsForBundle(initial.inventory.entries[0])[0].key;
  const linked=confirmPersonalInstallationLink(initial,key,'waves--f6',products);
  const partial=report();partial.complete=false;partial.entries=[];partial.counts={AU:0,VST3:0,total:0};
  const updated=replacePersonalInstallationsScan(linked,partial);
  assert.equal(personalInstallationForProduct(updated,'waves--f6').status,'non-concluant');
});
test('BIB02: état persistant restauré après redémarrage sans supprimer les droits tiers',()=>{
  const s=storage(),original=base();const key=evidenceUnitsForBundle(original.inventory.entries[0])[0].key;
  const linked=confirmPersonalInstallationLink(original,key,'waves--f6',products);
  const written=writePersonalInstallations(s,linked);
  assert.deepEqual(readPersonalInstallations(s),written);
  assert.equal(s.peek().size,1);
  assert.equal(s.peek().has('pluginlib.status.v2'),false);
  assert.equal(s.peek().has('pluginlib.licenseDetails.v1'),false);
  assert.equal(s.peek().has(PERSONAL_INSTALLATIONS_KEY),true);
});
test('BIB02: une erreur de quota garde intégralement l’état précédent',()=>{
  const s=storage();const original=base();writePersonalInstallations(s,original);
  const before=s.getItem(PERSONAL_INSTALLATIONS_KEY);
  s.setItem=()=>{throw new Error('QuotaExceededError');};
  const key=evidenceUnitsForBundle(original.inventory.entries[0])[0].key;
  assert.throws(()=>writePersonalInstallations(s,confirmPersonalInstallationLink(original,key,'waves--f6',products)));
  assert.equal(s.getItem(PERSONAL_INSTALLATIONS_KEY),before);
});
test('BIB02: états inventés licence/native refusés par validation stricte',()=>{
  const state=base();
  for (const mutate of [s=>s.links.push({key:'bogus',productId:'x',confirmation:'manual'}),
    s=>s.links.push({key:JSON.stringify(['bundle','VST3','systeme','x.vst3',null]),productId:'p',confirmation:'auto'}),
    s=>s.licenseStatus='active',s=>s.inventory.nativeWriteAuthorized=true]) {
    const modified=clone(state);mutate(modified);
    assert.throws(()=>validatePersonalInstallationsState(modified));
  }
});
test('BIB02: répétition de déclaration AU ambigüe ne peut être associée',()=>{
  const r=report();r.entries[0].auComponents.push(clone(r.entries[0].auComponents[0]));
  const next=replacePersonalInstallationsScan(base(),r);
  const units=installationEvidenceUnits(next.inventory);
  assert.equal(units.filter(u=>u.label==='F6-RTA mono').every(u=>u.linkable===false),true);
  assert.throws(()=>confirmPersonalInstallationLink(next,units[0].key,'waves--f6',products));
});
test('BIB02: aucun lien tant que la fiche n’existe pas ; source de vérité catalogue existant',()=>{
  const state=base(); const key=evidenceUnitsForBundle(state.inventory.entries[0])[0].key;
  assert.throws(()=>confirmPersonalInstallationLink(state,key,'plugin-auto-genere',products));
  assert.equal(state.links.length,0);
});
test('BIB02: UI associe manuellement les observations et indique les limites',async()=>{
  const html=await readFile(new URL('../lprep/index.html',import.meta.url),'utf8');
  const app=await readFile(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  for (const id of ['local-installations-link-panel','local-installations-link-component',
    'local-installations-link-search','local-installations-link-product','local-installations-link-confirm'])
    assert.match(html,new RegExp(`id="${id}"`));
  assert.match(app,/confirmPersonalInstallationLink/);
  assert.match(app,/writePersonalInstallations/);
  assert.match(app,/personalInstallationEvidenceIndex/);
  assert.match(app,/catalogById/);
  assert.doesNotMatch(app,/rewriteRack2.*LocalInstallations/);
});
test('BIB02: lot local de 1252 bundles sauvegardé et réouvert sans liaison automatique',()=>{
  const entries=Array.from({length:1252},(_,i)=>({
    format:i<727?'AU':'VST3',scope:'systeme',bundleName:`plugin-${i}.${i<727?'component':'vst3'}`,
    bundleId:`org.example.${i}`,reportedName:`Plugin ${i}`,metadataStatus:'lu',
    installationObserved:true,licenseStatus:'inconnu',nativeWriteAuthorized:false,
    auComponents:i<727?[{type:'aufx',subType:`${i}`.padStart(4,'0'),manufacturer:'TEST',name:`Plugin ${i}`}]:[]
  }));
  const inventory=validateLocalInstallationsExport({schema:1,kind:'lprep-local-installations',
    source:'macos-bundle-scan',complete:true,counts:{AU:727,VST3:525,total:1252},
    entries,provesLicense:false,provesHostCompatibility:false,provesNativeIdentity:false,
    nativeWriteAuthorized:false});
  const next=replacePersonalInstallationsScan(base(),inventory);
  const s=storage();writePersonalInstallations(s,next);
  const restored=readPersonalInstallations(s);
  assert.equal(restored.inventory.counts.total,1252);
  assert.equal(restored.links.length,0);
  assert.equal(personalInstallationSummary(restored).pendingCount,1252);
  assert.equal(s.getItem(PERSONAL_INSTALLATIONS_KEY).length<3_000_000,true);
});
test('BIB02: un état navigateur corrompu est refusé, jamais remis à zéro silencieusement',()=>{
  const s=storage();s.setItem(PERSONAL_INSTALLATIONS_KEY,JSON.stringify({...base(),rightsVerified:true}));
  assert.throws(()=>readPersonalInstallations(s));
  assert.ok(s.getItem(PERSONAL_INSTALLATIONS_KEY).includes('rightsVerified'));
});


test('la revue pagine les bundles en attente après filtrage et reprend les associations locales',()=>{
  const initial=base();
  const [f6,rcomp]=evidenceUnitsForBundle(initial.inventory.entries[0]);
  const first=confirmPersonalInstallationLink(initial,f6.key,'waves--f6',products);
  assert.deepEqual(searchInstallationReview(first,{limit:1}).rows[0].units.map(unit=>unit.key),[rcomp.key]);
  assert.equal(searchInstallationReview(first,{limit:1,offset:1}).rows[0].entry.bundleName,'Unknown.component');
  assert.equal(searchInstallationReview(first,{format:'VST3'}).matches,1);
  assert.equal(searchInstallationReview(first,{query:'WAVS'}).matches,1);
  const completed=confirmPersonalInstallationLink(first,rcomp.key,'waves--rcomp',products);
  const profile=storage();
  writePersonalInstallations(profile,completed);
  const reloaded=readPersonalInstallations(profile);
  assert.equal(searchInstallationReview(reloaded).matches,2);
  assert.equal(searchInstallationReview(reloaded,{pendingOnly:false}).matches,3);
  assert.deepEqual(reloaded.links,completed.links);
  assert.equal(personalInstallationSummary(reloaded).pendingCount,2);
  assert.equal(initial.links.length,0);
});

test('une déclaration devenue ambiguë reste visible et ne réactive pas son association historique',()=>{
  const initial=base(), key=evidenceUnitsForBundle(initial.inventory.entries[0])[0].key;
  const linked=confirmPersonalInstallationLink(initial,key,'waves--f6',products);
  const updated=report();
  updated.entries[0].auComponents.push(clone(updated.entries[0].auComponents[0]));
  const rescanned=replacePersonalInstallationsScan(linked,updated);
  const row=searchInstallationReview(rescanned,{query:'WaveShell'}).rows[0];
  assert.deepEqual(row.units.filter(unit=>unit.key===key).map(unit=>unit.linkable),[false,false]);
  assert.deepEqual(row.linked,[]);
  assert.equal(personalInstallationSummary(rescanned).pendingCount,5);
  assert.equal(personalInstallationSummary(rescanned).historicalLinks,1);
  assert.equal(rescanned.links.length,1);
});
