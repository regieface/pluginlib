import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {LocalRack2DonorVault,prepareDonorRecord} from '../lprep/lprep-rack2-donor-vault.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;

const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const begin=app.indexOf('donorAUExperiment.onclick = async () => {');
const end=app.indexOf('// Diagnostic de comparaison LP',begin);
assert.ok(begin>0 && end>begin,'Gestionnaire expérimental AU présent');
const handler=app.slice(begin,end);
const chainId='0123456789abcdef';
async function fixture(){
  const initial=await prepareDonorRecord(new Uint8Array(100).fill(5),
    new Uint8Array(116).fill(9), {id:'au16',name:'AU modèle 16'},
    {chainId,chainName:'KICK',pluginName:'AU de test',pluginTypeId:'AudioUnit-Test16',hostFormat:'AU'});
  const record={...initial,qualificationStatus:'read-only-au'};
  let stored=structuredClone(record),reads=0,confirmation=()=>true,
    prepare=()=>{},selection=record.id;
  const downloads=[];
  const vault=new LocalRack2DonorVault({indexedDB:null});
  vault.run=async(mode,fn)=>{
    assert.equal(mode,'readonly','Le contrôle ne doit pas écrire dans le coffre');
    return fn({get:id=>{
      reads++;
      const request={result:stored?.id===id?structuredClone(stored):undefined};
      queueMicrotask(()=>request.onsuccess?.());
      return request;
    }});
  };
  const original=new Uint8Array(128).fill(1);
  const workspace={dirty:false,toRack2Copy:()=>original.slice()};
  const selected={value:record.id};
  const status={textContent:''};
  const ctx={
    rack2Workspace:workspace,rack2StagedAURecords:[record],rack2DonorRequest:0,
    rack2Native:{fileName:'Original.rack2'},donorAUSaved:selected,
    donorDialog:{open:true},donorAUExperiment:{disabled:false},donorStatus:status,
    donorVault:vault,nativeDonorSelectedChain:()=>chainId,
    planExperimentalAUCopy:async()=>{
      prepare();return {pluginName:'AU Test16',chainName:'KICK',bytes:new Uint8Array(140).fill(7)};
    },
    confirm:()=>confirmation(),copyRack2Name:name=>name,
    downloadRack2Copy:(name,bytes)=>downloads.push({name,bytes}),
    updateAUStagingControls:()=>{}
  };
  runInNewContext(handler,ctx);
  return {ctx,record,downloads,status,set:x=>{stored=x?structuredClone(x):undefined;},
    onConfirm:fn=>confirmation=fn,onPrepare:fn=>prepare=fn,
    select:id=>{selected.value=id;},readCount:()=>reads,
    run:async()=>ctx.donorAUExperiment.onclick()};
}
test('AU-16 : copie expérimentale possible uniquement avec donneur inchangé relu deux fois',async()=>{
  const f=await fixture();await f.run();
  assert.equal(f.downloads.length,1);assert.equal(f.readCount(),2);
  assert.match(f.downloads[0].name,/AU-EXPERIMENTAL-NON-VALIDE\.rack2$/);
  assert.match(f.status.textContent,/expérimentale téléchargée/);
});
test('AU-16 : suppression depuis un autre onglet pendant la préparation bloque le téléchargement',async()=>{
  const f=await fixture();f.onPrepare(()=>f.set(null));await f.run();
  assert.equal(f.downloads.length,0);assert.equal(f.readCount(),1);
  assert.match(f.status.textContent,/supprimé ou remplacé/);
});
test('AU-16 : remplacement des octets opaques sous le même identifiant bloque la copie',async()=>{
  const f=await fixture();f.onPrepare(()=>f.set({...f.record,donorBytes:new Uint8Array(116).fill(3)}));
  await f.run();assert.equal(f.downloads.length,0);
  assert.match(f.status.textContent,/supprimé ou remplacé/);
});
test('AU-16 : remplacement des métadonnées sous le même identifiant bloque la copie',async()=>{
  const f=await fixture();f.onPrepare(()=>f.set({...f.record,chainName:'OH'}));
  await f.run();assert.equal(f.downloads.length,0);
  assert.match(f.status.textContent,/supprimé ou remplacé/);
});
test('AU-16 : suppression au moment de la confirmation est refusée avant export',async()=>{
  const f=await fixture();f.onConfirm(()=>{f.set(null);return true;});
  await f.run();assert.equal(f.downloads.length,0);assert.equal(f.readCount(),2);
  assert.match(f.status.textContent,/supprimé ou remplacé/);
});
test('AU-16 : remplacement des métadonnées pendant confirmation est refusé',async()=>{
  const f=await fixture();f.onConfirm(()=>{f.set({...f.record,productName:'Autre fiche'});return true;});
  await f.run();assert.equal(f.downloads.length,0);assert.equal(f.readCount(),2);
  assert.match(f.status.textContent,/supprimé ou remplacé/);
});
test('AU-16 : changement de sélection pendant la préparation refuse sans accès coffre',async()=>{
  const f=await fixture();f.onPrepare(()=>f.select('un-autre-donneur'));
  await f.run();assert.equal(f.downloads.length,0);assert.equal(f.readCount(),0);
});
test('AU-16 : confirmation annulée conserve le coffre et ne télécharge pas',async()=>{
  const f=await fixture();f.onConfirm(()=>false);await f.run();
  assert.equal(f.downloads.length,0);assert.equal(f.readCount(),1);
});
test('AU-16 : disparition de la référence d’interface pendant confirmation bloque la copie',async()=>{
  const f=await fixture();f.onConfirm(()=>{f.ctx.rack2StagedAURecords=[];return true;});
  await f.run();assert.equal(f.downloads.length,0);assert.equal(f.readCount(),1);
  assert.match(f.status.textContent,/Sélection changée avant la relecture|Sélection AU modifiée/);
});
test('AU-16 : contrôle de même source et aucune autorisation implicite par export',()=>{
  assert.match(handler,/donorVault\.assertUnchanged\(record,\{canRead:canExport\}\)/);
  assert.equal((handler.match(/donorVault\.assertUnchanged/g)||[]).length,2);
  assert.ok(handler.indexOf('donorVault.assertUnchanged')<handler.indexOf('confirm(`Créer'));
  assert.ok(handler.lastIndexOf('donorVault.assertUnchanged')<handler.indexOf('downloadRack2Copy'));
  assert.doesNotMatch(handler,/auApprovalVault\.save|nativeWriteAuthorized\s*=\s*true/);
});
