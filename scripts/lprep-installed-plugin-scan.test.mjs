import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,symlink} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {defaultMacPluginRoots,scanInstalledMacAudioPlugins} from './lprep-scan/installed-plugins.mjs';

const fixture=async fn=>{
  const tmp=await mkdtemp(path.join(tmpdir(),'lprep-installscan-'));
  try {return await fn(tmp);} finally {await rm(tmp,{recursive:true,force:true});}
};
const root=(p,format='AU')=>[{root:p,format,scope:'test'}];

// Pas de vrai plugin exécuté ; tests avec dossiers temporaires uniquement.
test('PATCH10Q : chemins standards AU et VST3 macOS, système et utilisateur',()=>{
  const roots=defaultMacPluginRoots('/Users/essai');
  assert.equal(roots.length,4);
  assert.deepEqual(roots.map(x=>x.format),['AU','AU','VST3','VST3']);
  assert.match(roots[1].root,/\/Users\/essai\/Library\/Audio\/Plug-Ins\/Components$/);
  assert.throws(()=>defaultMacPluginRoots('relatif'));
});
test('PATCH10Q : présence de bundle AU vérifiée sans charger le plugin',()=>fixture(async tmp=>{
  await mkdir(path.join(tmp,'F6.component'));
  await mkdir(path.join(tmp,'Autre.component'));
  await writeFile(path.join(tmp,'fichier.component'),'non-plugin');
  const used=[];
  const scan=await scanInstalledMacAudioPlugins({roots:root(tmp),readInfo:async p=>{
    used.push(p);return {CFBundleIdentifier:'com.waves.F6',CFBundleName:'F6',AudioComponents:[{type:'aufx',subtype:'F6aa',manufacturer:'WvSA',name:'F6-RTA'}]};
  }});
  assert.equal(scan.plugins.length,2);
  assert.equal(used.length,2);
  assert.equal(scan.plugins[0].format,'AU');
  assert.equal(scan.plugins[0].installationObserved,true);
  assert.equal(scan.plugins[0].bundleId,'com.waves.F6');
  assert.equal(scan.plugins[0].auComponents[0].manufacturer,'WvSA');
  assert.equal(scan.complete,true);
}));
test('PATCH10Q : présence seule ne prouve ni licence, ni chargement, ni identité native',()=>fixture(async tmp=>{
  await mkdir(path.join(tmp,'F6.vst3'));
  const scan=await scanInstalledMacAudioPlugins({roots:root(tmp,'VST3'),readInfo:async()=>({CFBundleIdentifier:'example.F6',AudioComponents:[{name:'fake'}]})});
  assert.equal(scan.plugins.length,1);
  assert.equal(scan.plugins[0].bundleId,'example.F6');
  assert.deepEqual(scan.plugins[0].auComponents,[]);
  assert.equal(scan.plugins[0].licenseStatus,'inconnu');
  assert.equal(scan.plugins[0].liveProfessorLoadStatus,'inconnu');
  assert.equal(scan.plugins[0].nativeTypeId,null);
  assert.equal(scan.plugins[0].nativeInsertAuthorized,false);
  assert.equal(scan.provesLicense,false);
  assert.equal(scan.provesNativeIdentity,false);
  assert.equal(scan.provesHostCompatibility,false);
  assert.equal(scan.nativeWriteAuthorized,false);
}));
test('PATCH10Q : scan de dossiers absents ne déduit pas une licence inactive',async()=>{
  const scan=await scanInstalledMacAudioPlugins({roots:root('/this-is-not-a-real-plugin-folder-in-lprep')});
  assert.equal(scan.complete,true);
  assert.equal(scan.roots[0].status,'absent');
  assert.equal(scan.plugins.length,0);
  assert.equal(scan.provesLicense,false);
});
test('PATCH10Q : une racine non lisible provoque un résultat incomplet',()=>fixture(async tmp=>{
  const nonDir=path.join(tmp,'regular');await writeFile(nonDir,'x');
  const scan=await scanInstalledMacAudioPlugins({roots:root(nonDir)});
  assert.equal(scan.complete,false);
  assert.equal(scan.roots[0].status,'non-lisible');
  assert.ok(scan.warnings.length);
}));
test('PATCH10Q : les alias symboliques ne sont pas suivis',()=>fixture(async tmp=>{
  const target=path.join(tmp,'Real.component');await mkdir(target);
  await symlink(target,path.join(tmp,'Alias.component'));
  const scan=await scanInstalledMacAudioPlugins({roots:root(tmp),readInfo:async()=>null});
  assert.equal(scan.plugins.length,1);
  assert.equal(scan.plugins[0].bundleName,'Real.component');
  assert.ok(scan.warnings.some(x=>x.includes('Alias')));
}));
test('PATCH10Q : Info.plist absent ou illisible laisse une fiche technique inconnue',()=>fixture(async tmp=>{
  await mkdir(path.join(tmp,'Unknown.component'));
  const scan=await scanInstalledMacAudioPlugins({roots:root(tmp),readInfo:async()=>null});
  assert.equal(scan.plugins[0].metadataStatus,'indisponible');
  assert.equal(scan.plugins[0].bundleId,null);
  assert.deepEqual(scan.plugins[0].auComponents,[]);
}));
test('PATCH10Q : les informations AU trompeuses ne sont pas assimilées à des preuves',()=>fixture(async tmp=>{
  await mkdir(path.join(tmp,'Test.component'));
  const scan=await scanInstalledMacAudioPlugins({roots:root(tmp),readInfo:async()=>({CFBundleIdentifier:'bad id\n',AudioComponents:[null,{type:33,subtype:'VALID',manufacturer:'X'}]})});
  assert.equal(scan.plugins[0].bundleId,null);
  assert.equal(scan.plugins[0].auComponents.length,1);
  assert.equal(scan.plugins[0].auComponents[0].type,null);
  assert.equal(scan.plugins[0].auComponents[0].subType,'VALID');
}));
test('PATCH10Q : toutes les racines invalides / dupliquées sont refusées',async()=>{
  for(const roots of [null,{},[null],[{root:'relative',format:'AU',scope:'test'}],
    [{root:'/tmp',format:'VST2',scope:'test'}],
    [{root:'/tmp',format:'AU',scope:'test'},{root:'/tmp',format:'AU',scope:'test'}]])
    await assert.rejects(()=>scanInstalledMacAudioPlugins({roots}));
});
test('PATCH10Q : ne modifie pas les bundles et ne crée pas de manifest sur disque',()=>fixture(async tmp=>{
  await mkdir(path.join(tmp,'F6.component'));
  const marker=path.join(tmp,'F6.component','state');await writeFile(marker,'SENSITIVE');
  const before=(await import('node:fs/promises')).readFile(marker,'utf8');
  const scan=await scanInstalledMacAudioPlugins({roots:root(tmp),readInfo:async()=>null});
  assert.equal(scan.plugins.length,1);
  assert.equal(await before,'SENSITIVE');
  assert.equal(await (await import('node:fs/promises')).readFile(marker,'utf8'),'SENSITIVE');
}));
