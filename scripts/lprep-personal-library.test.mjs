import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {projectPersonalLibrary} from '../lprep/lprep-personal-library.mjs';
import {evidenceUnitsForBundle} from '../lprep/lprep-personal-installations.mjs';

const storage = input => ({getItem:key=>input[key] ?? null});
const statuses = status => storage({'pluginlib.status.v2':JSON.stringify(status)});
const plugin = (id,name,extra={}) => ({id,name,vendor:'Waves',...extra});
const plugins = [plugin('waves--f6','F6'),plugin('waves--legacy','Ancien'),
  plugin('waves--unknown','Inconnu'),plugin('waves--wish','Souhait'),
  plugin('waves--instrument','Synth',{recordType:'instrument'}),
  plugin('waves--excluded','Exclu',{exclude:true})];
const catalog = {plugins,plans:[]};
const component = {type:'aufx',subType:'F6rt',manufacturer:'Wavs',name:'F6 mono'};
const au = {format:'AU',scope:'utilisateur',bundleName:'Waves.component',bundleId:'waves.bundle',
  reportedName:'Waves Shell',metadataStatus:'lu',installationObserved:true,
  licenseStatus:'inconnu',nativeWriteAuthorized:false,auComponents:[component]};
const vst = {format:'VST3',scope:'systeme',bundleName:'Another.vst3',bundleId:'another.bundle',
  reportedName:'Another FX',metadataStatus:'lu',installationObserved:true,
  licenseStatus:'inconnu',nativeWriteAuthorized:false,auComponents:[]};
const inventory = {schema:1,kind:'lprep-local-installations',source:'macos-bundle-scan',complete:true,
  counts:{AU:1,VST3:1,total:2},entries:[au,vst],provesLicense:false,
  provesHostCompatibility:false,provesNativeIdentity:false,nativeWriteAuthorized:false};
const key=evidenceUnitsForBundle(au)[0].key;
const personal = {schema:1,kind:'lprep-personal-installations',inventory,
  links:[{key,productId:'waves--f6',confirmation:'manual'}]};
const profile = statuses({'waves--f6':'owned','waves--legacy':'former',
  'waves--wish':'wishlist','waves--instrument':'owned','waves--excluded':'owned'});
const list = (filters,state=personal,rights=profile) => projectPersonalLibrary(catalog,rights,state,filters).rows;

test('BIB03 : deux cases cochées = intersection entre droit actif et observation confirmée',()=>{
  const rows=list({licenseActive:true,installationPresent:true});
  assert.deepEqual(rows.map(r=>r.plugin.name),['F6']);
  assert.equal(rows[0].source,'catalog');
  assert.equal(rows[0].installed,true);
  assert.equal(rows[0].licensed,true);
  assert.equal(rows[0].nativeWriteAuthorized,false);
});

test('BIB03 : licence active seule = droits déclarés sans supposer installation',()=>{
  const rows=list({licenseActive:true,installationPresent:false});
  assert.deepEqual(rows.map(r=>r.plugin.name),['F6']);
  assert.equal(rows[0].licenseVerifiedByHost,false);
});

test('BIB03 : installation seule = fiche liée + observation VST3 sans association/identité inventée',()=>{
  const rows=list({licenseActive:false,installationPresent:true});
  assert.deepEqual(rows.map(r=>r.plugin.name),['F6','Another FX']);
  assert.equal(rows[1].source,'observation');
  assert.equal(rows[1].installationFormat,'VST3');
  assert.equal(rows[1].licensed,false);
  assert.equal(rows[1].nativeWriteAuthorized,false);
});

test('BIB03 : deux cases décochées = historique personnel et observations, jamais catalogue global',()=>{
  const rows=list({licenseActive:false,installationPresent:false});
  assert.deepEqual(rows.map(r=>r.plugin.name),['F6','Ancien','Souhait','Another FX']);
  assert.ok(!rows.some(r=>r.plugin.name==='Inconnu'));
  assert.ok(!rows.some(r=>r.plugin.name==='Exclu'));
  assert.ok(!rows.some(r=>r.plugin.name==='Synth'));
});

test('BIB03 : inventaire absent préserve les droits et bloque le filtre installation',()=>{
  const state={schema:1,kind:'lprep-personal-installations',inventory:null,links:[]};
  assert.equal(list({licenseActive:true,installationPresent:true},state).length,0);
  assert.deepEqual(list({licenseActive:true,installationPresent:false},state)
    .map(r=>r.plugin.name),['F6']);
});

test('BIB03 : scan partiel conserve ses observations, sans conclure à la disparition des droits',()=>{
  const incomplete={...inventory,complete:false};
  const rows=list({licenseActive:false,installationPresent:false},{...personal,inventory:incomplete});
  assert.equal(rows.length,4);
});

test('BIB03 : aucun lien automatique sur ressemblances de noms',()=>{
  const state={...personal,links:[]};
  const rows=list({licenseActive:false,installationPresent:true},state);
  assert.equal(rows.some(r=>r.source==='catalog'),false);
  assert.equal(rows.filter(r=>r.source==='observation').length,2);
  assert.ok(rows[0].plugin.id.startsWith('local-observation:'));
});

test('BIB03 : aucune mutation des droits, du catalogue et des associations',()=>{
  const before=JSON.stringify({catalog,personal});
  const snapshot=JSON.stringify({'pluginlib.status.v2':profile.getItem('pluginlib.status.v2')});
  list({licenseActive:false,installationPresent:false});
  assert.equal(JSON.stringify({catalog,personal}),before);
  assert.equal(JSON.stringify({'pluginlib.status.v2':profile.getItem('pluginlib.status.v2')}),snapshot);
});

test('BIB03 : données incohérentes refusées au lieu de corriger un lien inconnu',()=>{
  assert.throws(()=>list({}, {...personal,links:[{...personal.links[0],confirmation:'automatic'}]}),/invalide|confirmée|incompatible/i);
  assert.throws(()=>projectPersonalLibrary(catalog,profile,personal,{licenseActive:'yes'}),/Filtres invalides/);
  assert.throws(()=>projectPersonalLibrary({...catalog,plugins:[...plugins,plugins[0]]},profile,personal),/dupliqué/);
});

test('BIB03 : interface contient uniquement les deux contrôles de la bibliothèque personnelle',()=>{
  const html=readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  assert.match(html,/id="library-license-active" checked/);
  assert.match(html,/id="library-installation-present" checked/);
  assert.doesNotMatch(html,/data-scope="all"/);
  assert.match(app,/projectPersonalLibrary\(catalog, storage, personalLibraryState/);
  assert.match(app,/if \(localOnly\)/);
  assert.match(app,/observation locale à identifier/);
});


test('BIB03 : instruments AU de type MusicDevice exclus des fiches minimales',()=>{
  const synth={...au,bundleName:'Synth.component',auComponents:[{type:'aumu',subType:'syn1',manufacturer:'Wavs',name:'Synth'}]};
  const scan={...inventory,entries:[...inventory.entries,synth],counts:{AU:2,VST3:1,total:3}};
  const state={...personal,inventory:scan};
  const rows=list({licenseActive:false,installationPresent:true},state);
  assert.deepEqual(rows.map(r=>r.plugin.name),['F6','Another FX']);
});

test('LIB-74 : une observation iLok expirée ne donne aucun droit utilisable', async () => {
  const {emptyILokHistory,prepareILokHistoryBatch} = await import('../lprep/lprep-ilok-history-prototype.mjs');
  const rows = ['waves--legacy','waves--f6'].map((productId,rowIndex)=>({
    productId,kind:'unknown',availability:'unverified',
    declared:{type:'',status:'Expired',expiration:null,deposit:null},
    provenance:{provider:'ilok',scopeId:'fictif',publisher:'Waves',product:catalog.plugins[rowIndex === 0 ? 1 : 0].name,
      reference:'fictive-'+rowIndex,sourceDigest:'a'.repeat(64),rowIndex}
  }));
  assert.equal(prepareILokHistoryBatch(emptyILokHistory(),{kind:'observations',rows,catalog}).added,2);
  assert.deepEqual(list({licenseActive:true,installationPresent:false}).map(row=>row.plugin.id),['waves--f6']);
  assert.equal(list({licenseActive:false,installationPresent:false})
    .find(row=>row.plugin.id==='waves--legacy').licensed,false);
});

function ilokRight(id, productId, fields = {}) {
  const state = {kind:'permanent',status:'active',expiration:null,deposit:null,...fields};
  return {id,origin:{provider:'ilok',scopeId:'test'},externalReference:id,productId,
    publisher:'Waves',product:'Fixture',...state,observations:[{sourceDigest:'a'.repeat(64),...state}]};
}

const ilokDocument = rights => ({
  version:1,revision:1,legacyEvidence:null,receipts:[],ledger:{version:2,revision:1,rights}
});

test('Licence active : une perpétuelle iLok sans échéance rend admissible une fiche unique',()=>{
  const doc=ilokDocument([
    ilokRight('a','waves--unknown'),ilokRight('b','waves--unknown',{status:'expired'}),
    ilokRight('c','waves--f6')
  ]);
  const rows=list({licenseActive:true,installationPresent:false,ilokDocument:doc});
  assert.deepEqual(rows.map(r=>r.plugin.id),['waves--f6','waves--unknown']);
  assert.equal(rows[0].licenseStatus,'owned');
  assert.deepEqual(rows[0].ilokStatuses,['active']);
  assert.deepEqual(rows[1].ilokStatuses,['active','expired']);
  assert.ok(rows.every(row=>!row.licenseVerifiedByHost&&!row.nativeWriteAuthorized));
  assert.deepEqual(list({ilokDocument:doc}).map(r=>r.plugin.id),['waves--f6']);
});

test('Licence active : échéances iLok locales sans fuseau et droits incomplets restent à vérifier',()=>{
  const unidentified=ilokRight('no-ref','waves--unknown');
  unidentified.externalReference=null;
  const doc=ilokDocument([
    ilokRight('a','waves--unknown',{kind:'subscription',expiration:'2099-01-01T12:00'}),
    ilokRight('b','waves--unknown',{kind:'trial'}),
    ilokRight('c','waves--unknown',{status:'unknown'}),
    ilokRight('d','waves--unknown',{kind:'rental',expiration:'2000-01-01T00:00'}),
    ilokRight('e','waves--unknown',{expiration:'2099-01-01T12:00'}),unidentified
  ]);
  const empty=statuses({});
  assert.equal(list({licenseActive:true,installationPresent:false,ilokDocument:doc},personal,empty).length,0);
  const row=list({licenseActive:false,installationPresent:false,ilokDocument:doc},personal,empty)
    .find(r=>r.plugin.id==='waves--unknown');
  assert.deepEqual(row.ilokStatuses,['review']);
  assert.equal(row.licensed,false);
});

test('Licence active : une source inactive ne révoque pas un droit indépendant',()=>{
  const doc=ilokDocument([
    ilokRight('a','waves--f6',{status:'expired'}),
    ilokRight('b','waves--f6',{status:'suspended'}),
    ilokRight('c','waves--legacy'),
    ilokRight('d','waves--unknown',{status:'suspended'})
  ]);
  const rows=list({licenseActive:true,installationPresent:false,ilokDocument:doc});
  assert.deepEqual(rows.map(r=>r.plugin.id),['waves--f6','waves--legacy']);
  assert.ok(rows.every(row=>row.licenseDisagreement));
  assert.deepEqual(rows[0].ilokStatuses,['expired','suspended']);
  assert.equal(rows[1].licenseStatus,'former');
  assert.deepEqual(rows[1].ilokStatuses,['active']);
});
