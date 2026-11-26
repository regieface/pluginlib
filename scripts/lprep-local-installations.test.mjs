import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createSafeLocalInstallationsExport} from './lprep-scan/export-safe.mjs';
import {validateLocalInstallationsExport, searchLocalInstallations} from '../lprep/lprep-local-installations.mjs';

const fixture = () => ({
  schema:1,platform:'darwin',scanType:'presence-de-bundles',complete:true,
  roots:[{format:'AU',scope:'systeme',root:'/Library/Audio/Plug-Ins/Components',status:'lu'},
    {format:'VST3',scope:'systeme',root:'/Library/Audio/Plug-Ins/VST3',status:'lu'}],
  plugins:[
    {format:'AU',scope:'systeme',bundleName:'Égaliseur.component',bundlePath:'/Library/Audio/Plug-Ins/Components/Égaliseur.component',
      bundleId:'fr.example.eq',reportedName:'Égaliseur',metadataStatus:'lu',
      auComponents:[{type:'aufx',subType:'ABCD',manufacturer:'EXMP',name:'Égaliseur dynamique'}],
      installationObserved:true,licenseStatus:'inconnu',liveProfessorLoadStatus:'inconnu',nativeTypeId:null,nativeInsertAuthorized:false},
    {format:'VST3',scope:'systeme',bundleName:'Compresseur.vst3',bundlePath:'/Library/Audio/Plug-Ins/VST3/Compresseur.vst3',
      bundleId:'fr.example.comp',reportedName:'Compresseur',metadataStatus:'lu',auComponents:[],
      installationObserved:true,licenseStatus:'inconnu',liveProfessorLoadStatus:'inconnu',nativeTypeId:null,nativeInsertAuthorized:false}
  ],warnings:[],provesLicense:false,provesHostCompatibility:false,provesNativeIdentity:false,nativeWriteAuthorized:false
});
const clone = value => JSON.parse(JSON.stringify(value));

test('LOT-BIB-01 : export local supprime chemins, refuse les droits et garde les variantes AU distinctes', () => {
  const src=fixture(), original=clone(src);
  const exportable=createSafeLocalInstallationsExport(src);
  const json=JSON.stringify(exportable);
  assert.deepEqual(src,original);
  assert.equal(exportable.counts.total,2);
  assert.deepEqual(exportable.counts,{AU:1,VST3:1,total:2});
  assert.equal(exportable.entries[0].auComponents[0].manufacturer,'EXMP');
  assert.equal(json.includes('/Library/'),false);
  assert.equal(json.includes('bundlePath'),false);
  assert.equal(json.includes('nativeTypeId'),false);
  assert.equal(exportable.provesLicense,false);
  assert.equal(exportable.nativeWriteAuthorized,false);
});
test('LOT-BIB-01 : inventaire réimporté et recherche sans rapprochement automatique',()=>{
  const data=createSafeLocalInstallationsExport(fixture());
  const report=validateLocalInstallationsExport(clone(data));
  assert.deepEqual(searchLocalInstallations(report,{query:'egaliseur'}).entries.map(e=>e.format),['AU']);
  assert.equal(searchLocalInstallations(report,{format:'VST3'}).matches,1);
  assert.equal(searchLocalInstallations(report,{query:'inconnu'}).matches,0);
  const result=searchLocalInstallations(report,{query:''});
  assert.equal(result.nativeWriteAuthorized,false);
  assert.equal(result.licenseAttested,false);
  assert.equal(result.identitiesLinked,false);
  assert.equal(report.entries[0].licenseStatus,'inconnu');
});
test('LOT-BIB-01 : dépassement du nombre de résultats reste paginé et signalé',()=>{
  const data=createSafeLocalInstallationsExport(fixture());
  const report=validateLocalInstallationsExport(data);
  const result=searchLocalInstallations(report,{limit:1});
  assert.equal(result.matches,2);
  assert.equal(result.entries.length,1);
  assert.equal(result.truncated,true);
});
test('LOT-BIB-01 : un scan incomplet ne devient pas une preuve d’absence',()=>{
  const raw=fixture();raw.roots[0].status='non-lisible';raw.complete=false;
  const data=createSafeLocalInstallationsExport(raw);
  assert.equal(data.complete,false);
  assert.equal(data.counts.total,2);
});
test('LOT-BIB-01 : le générateur refuse les faux droits et les contradictions de provenance',()=>{
  for(const modify of [r=>r.provesLicense=true,r=>r.plugins[0].licenseStatus='actif',
    r=>r.plugins[0].nativeInsertAuthorized=true,r=>r.complete=false,
    r=>r.plugins[0].bundlePath='relative']) {
    const raw=fixture();modify(raw);
    assert.throws(()=>createSafeLocalInstallationsExport(raw));
  }
});
test('LOT-BIB-01 : import rejette un manifeste qui déclare fausse licence ou insertion',()=>{
  const base=createSafeLocalInstallationsExport(fixture());
  for(const change of [r=>r.nativeWriteAuthorized=true,r=>r.provesLicense=true,
    r=>r.entries[0].licenseStatus='actif',r=>r.entries[0].nativeWriteAuthorized=true,
    r=>r.entries[0].bundlePath='/secret',r=>r.entries[0].nativeTypeId='AudioUnit-X',
    r=>r.entries[1].auComponents.push({type:null,subType:null,manufacturer:null,name:'FAUX'}),
    r=>r.entries[0].bundleName='\n',r=>r.entries[0].bundleId='id\n',
    r=>r.counts.total=3,r=>r.entries.push(clone(r.entries[0]))]) {
    const r=clone(base);change(r);
    assert.throws(()=>validateLocalInstallationsExport(r));
  }
});
test('LOT-BIB-01 : entrées et critères de recherche invalides refusés',()=>{
  const report=createSafeLocalInstallationsExport(fixture());
  for(const opts of [{format:'AAX'},{limit:0},{limit:501},{query:42},{query:'x'.repeat(257)}])
    assert.throws(()=>searchLocalInstallations(report,opts));
  assert.throws(()=>searchLocalInstallations(null));
});
test('LOT-BIB-01 : le navigateur reçoit une copie isolée du manifeste',()=>{
  const source=createSafeLocalInstallationsExport(fixture());
  const valid=validateLocalInstallationsExport(source);
  source.entries[0].bundleName='TROMPEUR';
  assert.equal(valid.entries[0].bundleName,'Égaliseur.component');
});
test('LOT-BIB-01 : UI sépare clairement import, recherche, et insertion interdite',async()=>{
  const html=await readFile(new URL('../lprep/index.html',import.meta.url),'utf8');
  const app=await readFile(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  assert.match(html,/id="open-local-installations"/);
  assert.match(html,/id="local-installations-file"/);
  assert.match(html,/id="local-installations-search"/);
  assert.match(html,/aucune insertion \.rack2/i);
  assert.match(app,/validateLocalInstallationsExport\(parsed\)/);
  assert.match(app,/searchInstallationReview\(personalLibraryState/);
  assert.match(app,/let localInstallations = personalLibraryState.inventory/);
  assert.match(app,/readPersonalInstallations\(storage\)/); // BIB-02 : l'ancien import volatile est repris en stockage local
  assert.doesNotMatch(app,/writeRack2LocalInstallations/);
});
test('LOT-BIB-01 : export CLI sans chemins et sans transfert réseau',async()=>{
  const cli=await readFile(new URL('./lprep-installed-plugin-export.mjs',import.meta.url),'utf8');
  const exporter=await readFile(new URL('./lprep-scan/export-safe.mjs',import.meta.url),'utf8');
  assert.match(cli,/createSafeLocalInstallationsExport/);
  assert.doesNotMatch(cli,/fetch\(|https?:|writeFile\(/);
  assert.doesNotMatch(exporter,/fetch\(|https?:/);
});
