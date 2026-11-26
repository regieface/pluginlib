import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {PERSONAL_INSTALLATIONS_KEY, readPersonalInstallations,
  writePersonalInstallations, confirmPersonalInstallationLink,
  removePersonalInstallationLink, evidenceUnitsForBundle} from '../lprep/lprep-personal-installations.mjs';

const source=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const start=source.indexOf('let personalLibraryLoadError = null;');
const end=source.indexOf('function updateInstallationAssociationEditor()',start);
const first=source.slice(start,end);
const buttons=source.slice(source.indexOf('localLinkConfirm.onclick = () => {',end),
  source.indexOf('// INVENTAIRE-OUVERTURE-27 :',end));
assert.ok(start>0 && end>start && buttons.includes('localLinkRemove.onclick'));

const item={format:'VST3',scope:'systeme',bundleName:'Demo.vst3',bundleId:'com.demo',
  reportedName:'Demo',metadataStatus:'lu',installationObserved:true,licenseStatus:'inconnu',
  nativeWriteAuthorized:false,auComponents:[]};
const inventory={schema:1,kind:'lprep-local-installations',source:'macos-bundle-scan',complete:true,
  counts:{AU:0,VST3:1,total:1},entries:[item],provesLicense:false,
  provesHostCompatibility:false,provesNativeIdentity:false,nativeWriteAuthorized:false};
const key=evidenceUnitsForBundle(item)[0].key;
const catalog={plugins:[{id:'demo',name:'Demo',vendor:'Demo'}]};
const blank=()=>({schema:1,kind:'lprep-personal-installations',inventory,links:[]});
const linked=()=>confirmPersonalInstallationLink(blank(),key,'demo',catalog);
const clone=x=>JSON.parse(JSON.stringify(x));
function fixture(startState=blank(),{empty=false,readMutate=false}={}){
  const store=new Map();
  if(!empty)store.set(PERSONAL_INSTALLATIONS_KEY,JSON.stringify(startState));
  let writes=0,reads=0,failWrite=false,failRead=false;
  const storage={
    getItem(k){if(failRead)throw Error('Lecture stockage refusée');reads++;
      if(readMutate && reads===3)store.set(PERSONAL_INSTALLATIONS_KEY,JSON.stringify(linked()));
      return store.get(k)??null;},
    setItem(k,v){if(failWrite)throw Error('QuotaExceededError');writes++;store.set(k,v);}
  };
  const nodes=new Map();
  const $=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',disabled:false,hidden:false});return nodes.get(id);};
  const env={storage,PERSONAL_INSTALLATIONS_KEY,readPersonalInstallations,
    writePersonalInstallations,confirmPersonalInstallationLink,removePersonalInstallationLink,
    catalog,$,confirm:()=>true,renderLocalInstallations:()=>{},renderLibrary:()=>{},
    updateInstallationAssociationEditor:()=>{}};
  runInNewContext(first+'\n'+buttons+'\nglobalThis.__getLibraryState = () => personalLibraryState;\n' +
    'globalThis.__getLibraryError = () => personalLibraryLoadError;',env);
  $('#local-installations-link-component').value=key;
  $('#local-installations-link-product').value='demo';
  return {env,storage,store,$,get writes(){return writes;},get reads(){return reads;},
    failWrite:()=>{failWrite=true;},resumeWrite:()=>{failWrite=false;},
    failRead:()=>{failRead=true;},
    external:value=>{if(value===null)store.delete(PERSONAL_INSTALLATIONS_KEY);
      else store.set(PERSONAL_INSTALLATIONS_KEY,JSON.stringify(value));},
    state:()=>clone(env.__getLibraryState()),
    raw:()=>storage.getItem(PERSONAL_INSTALLATIONS_KEY),
    clickLink:()=>$('#local-installations-link-confirm').onclick(),
    clickUnlink:()=>$('#local-installations-link-remove').onclick()};
}

test('29: association refuses external linked data drift before the write',()=>{
  const f=fixture(),external=linked();f.external(external);
  f.clickLink();assert.equal(f.writes,0);assert.deepEqual(JSON.parse(f.raw()),external);
  assert.equal(f.state().links.length,0);
  assert.match(f.$('#local-installations-link-info').textContent,/autre onglet/);
});
test('29: unlink refuses external changes and does not erase them',()=>{
  const f=fixture(linked());f.external(blank());f.clickUnlink();
  assert.equal(f.writes,0);assert.deepEqual(JSON.parse(f.raw()),blank());
  assert.equal(f.state().links.length,1);
});
test('29: stable link persists exactly once and updates local memory',()=>{
  const f=fixture();f.clickLink();assert.equal(f.writes,1);
  assert.equal(f.state().links[0].productId,'demo');
  assert.deepEqual(JSON.parse(f.raw()),f.state());
});
test('29: own successful link can be followed by a valid unlink',()=>{
  const f=fixture();f.clickLink();f.clickUnlink();
  assert.equal(f.writes,2);assert.deepEqual(f.state().links,[]);
});
test('29: changing an unrelated storage key does not block association',()=>{
  const f=fixture();f.storage.setItem('lprep.some-other-key','changed');f.clickLink();
  assert.equal(f.writes,2);assert.equal(f.state().links.length,1);
});
test('29: write quota failure keeps memory and baseline intact for retry',()=>{
  const f=fixture();const before=f.raw();f.failWrite();f.clickLink();
  assert.equal(f.writes,0);assert.equal(f.raw(),before);assert.equal(f.state().links.length,0);
  assert.match(f.$('#local-installations-link-info').textContent,/QuotaExceededError/);
  f.resumeWrite();f.clickLink();assert.equal(f.writes,1);
});
test('29: storage unavailable at commit fails closed',()=>{
  const f=fixture();f.failRead();f.clickLink();assert.equal(f.writes,0);
  assert.equal(f.state().links.length,0);
});
test('29: external deletion of a saved state blocks association',()=>{
  const f=fixture();f.external(null);f.clickLink();assert.equal(f.writes,0);
});
test('29: an externally created state is not replaced by an older empty load',()=>{
  const f=fixture(undefined,{empty:true});f.external(blank());
  assert.throws(()=>f.env.commitPersonalLibrary(blank()),/autre onglet/);
  assert.equal(f.writes,0);
});
test('29: initial storage mutation during first read disables all writes',()=>{
  const f=fixture(blank(),{readMutate:true});
  assert.match(f.env.__getLibraryError(),/changé pendant son ouverture/);
  f.clickLink();assert.equal(f.writes,0);
});
test('29: initial corrupted data cannot be overwritten',()=>{
  const f=fixture(blank());f.external({rightsVerified:true});f.clickLink();
  assert.equal(f.writes,0);
});
test('29: failed validation cannot advance the persisted baseline',()=>{
  const f=fixture();const before=f.raw();
  assert.throws(()=>f.env.commitPersonalLibrary({broken:true}));
  assert.equal(f.raw(),before);f.clickLink();assert.equal(f.writes,1);
});
test('29: a valid empty initial vault can persist a first state',()=>{
  const f=fixture(undefined,{empty:true});const state=blank();
  f.env.commitPersonalLibrary(state);assert.deepEqual(JSON.parse(f.raw()),state);
});
test('29: confirmation carries no license or native insertion permission',()=>{
  const f=fixture();f.clickLink();assert.equal(f.state().links[0].confirmation,'manual');
  assert.equal(f.state().nativeWriteAuthorized,undefined);
  assert.equal(f.state().licenseAttested,undefined);
});
