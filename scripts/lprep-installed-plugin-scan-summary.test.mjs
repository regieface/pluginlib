import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {scanInstalledMacAudioPlugins} from './lprep-scan/installed-plugins.mjs';
import {summarizeMacPluginScanReport} from './lprep-scan/scan-summary.mjs';
const fixture=async fn=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'lprep-scan-summary-'));
  try{return await fn(tmp);}finally{await rm(tmp,{recursive:true,force:true});}
};
const scan=async(root,format='AU',readInfo=async()=>null)=>scanInstalledMacAudioPlugins({
  roots:[{root,format,scope:'test'}],readInfo
});

test('PATCH10R : scan absent = zéro observation, sans déduire droits',async()=>{
  const result=summarizeMacPluginScanReport(await scan('/this-folder-should-not-exist-lprep-10r'));
  assert.equal(result.bundleCounts.total,0);
  assert.equal(result.roots.AU.absent,1);
  assert.equal(result.complete,true);
  assert.equal(result.provesLicense,false);
  assert.equal(result.nativeWriteAuthorized,false);
});
test('PATCH10R : AU, VST3 et totaux calculés sans perte',()=>fixture(async tmp=>{
  const au=path.join(tmp,'Components'),vst=path.join(tmp,'VST3');
  await mkdir(au);await mkdir(vst);await mkdir(path.join(au,'F6.component'));await mkdir(path.join(vst,'F6.vst3'));
  const full=await scanInstalledMacAudioPlugins({roots:[
    {root:au,format:'AU',scope:'systeme'},{root:vst,format:'VST3',scope:'utilisateur'}
  ],readInfo:async p=>({CFBundleIdentifier:'com.test.F6',AudioComponents:[{type:'aufx'}]})});
  const result=summarizeMacPluginScanReport(full);
  assert.deepEqual([result.bundleCounts.AU,result.bundleCounts.VST3,result.bundleCounts.total],[1,1,2]);
  assert.deepEqual([result.bundleCounts.system,result.bundleCounts.user],[1,1]);
  assert.equal(result.metadata.auDeclarations,1);
  assert.equal(result.warningCount,0);
}));
test('PATCH10R : aucun chemin, nom, fabricant, identifiant ou AU subType exposé',()=>fixture(async tmp=>{
  await mkdir(path.join(tmp,'VERYPRIVATE.component'));
  const raw=await scan(tmp,'AU',async()=>({CFBundleIdentifier:'com.private.secret',CFBundleName:'VERYPRIVATE',AudioComponents:[{name:'PRIVATEAU',subtype:'SECRET'}]}));
  const summary=JSON.stringify(summarizeMacPluginScanReport(raw));
  for(const secret of ['VERYPRIVATE','com.private.secret','PRIVATEAU','SECRET',tmp])assert.ok(!summary.includes(secret));
}));
test('PATCH10R : rapport partiel conserve le statut non-lisible',()=>fixture(async tmp=>{
  await mkdir(path.join(tmp,'Real.component'));
  const raw=await scanInstalledMacAudioPlugins({roots:[
    {root:tmp,format:'AU',scope:'test'},
    {root:path.join(tmp,'Real.component','missing'),format:'VST3',scope:'test'}
  ]});
  assert.equal(summarizeMacPluginScanReport(raw).complete,true);
}));
test('PATCH10R : répertoire non lisible = diagnostic incomplet',()=>fixture(async tmp=>{
  const {writeFile}=await import('node:fs/promises');
  const p=path.join(tmp,'file');await writeFile(p,'x');
  const raw=await scan(p);
  const result=summarizeMacPluginScanReport(raw);
  assert.equal(result.complete,false);
  assert.equal(result.scanStatus,'incomplet');
  assert.equal(result.roots.AU['non-lisible'],1);
}));
test('PATCH10R : refuse rapport invalide ou prétention de licence',()=>fixture(async tmp=>{
  const raw=await scan(tmp);
  for(const modification of [
    {schema:2},{platform:'linux'},{provesLicense:true},{provesHostCompatibility:true},
    {nativeWriteAuthorized:true},{complete:false},{warnings:null},{plugins:null}
  ])assert.throws(()=>summarizeMacPluginScanReport({...raw,...modification}));
}));
test('PATCH10R : refuse métadonnées de plugin interprétées comme droits',()=>fixture(async tmp=>{
  await mkdir(path.join(tmp,'Test.component'));
  const raw=await scan(tmp);
  for(const change of [
    {licenseStatus:'active'},{nativeTypeId:'AudioUnit-fake'},{nativeInsertAuthorized:true},
    {installationObserved:false},{liveProfessorLoadStatus:'ok'}
  ])assert.throws(()=>summarizeMacPluginScanReport({...raw,plugins:[{...raw.plugins[0],...change}]}));
}));
test('PATCH10R : refuse chemins non absolus, formats inconnus et doublons',()=>fixture(async tmp=>{
  await mkdir(path.join(tmp,'Test.component'));
  const raw=await scan(tmp);
  assert.throws(()=>summarizeMacPluginScanReport({...raw,roots:[{...raw.roots[0],root:'relative'}]}));
  assert.throws(()=>summarizeMacPluginScanReport({...raw,plugins:[{...raw.plugins[0],format:'AAX'}]}));
  assert.throws(()=>summarizeMacPluginScanReport({...raw,plugins:[raw.plugins[0],raw.plugins[0]]}));
}));
test('PATCH10R : refuse des déclarations AU sur une observation VST3',()=>fixture(async tmp=>{
  await mkdir(path.join(tmp,'Test.vst3'));
  const raw=await scan(tmp,'VST3');
  assert.throws(()=>summarizeMacPluginScanReport({...raw,plugins:[{...raw.plugins[0],auComponents:[{name:'fake'}]}]}));
}));
test('PATCH10R : le résumé n’effectue aucune écriture et laisse les données intactes',()=>fixture(async tmp=>{
  await mkdir(path.join(tmp,'Test.component'));
  const raw=await scan(tmp);
  const before=JSON.stringify(raw);
  const a=summarizeMacPluginScanReport(raw);
  const b=summarizeMacPluginScanReport(raw);
  assert.deepEqual(a,b);
  assert.equal(JSON.stringify(raw),before);
  assert.equal(a.identitiesIncluded,false);
  assert.equal(a.personalPathsIncluded,false);
}));
