import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const app=readFileSync(new URL('../lprep/app.mjs', import.meta.url),'utf8');
const start=app.indexOf('donorApply.onclick = async () => {');
const end=app.indexOf('\nfunction showRack2VariantInventory()',start);
assert.ok(start>0 && end>start);
const handler=app.slice(start,end);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const source=()=>Uint8Array.from([1,2,3,4,5]);

function fixture({fromVault=false,au=false,other='direct'}={}){
  const state={bytes:source(),chain:'a'.repeat(16),request:1,updates:0,
    sent:0,dialogs:0,status:'', product:'f6',dirty:false};
  const donorBytes=Uint8Array.from([9,8,7]);
  const record={id:'donor1',sourceHash:sha(source()),donorHash:sha(donorBytes),productId:'f6'};
  const approval={id:'approval1',pluginTypeId:'AU-F6'};
  const workspace={dirty:false,toRack2Copy:()=>state.bytes.slice(),
    insertDocumentedPluginDonor:()=>insert(),
    insertDocumentedPluginDonorFromReference:()=>insert(),
    insertCrossSessionMonoF6:()=>insert(),
    insertCrossSessionDocumentedAppend:()=>insert(),
    insertAttestedNativeAU:async(_before,_after,_chain,_approval,canCommit)=>{
      if(!await canCommit())throw new Error('Vérification AU finale refusée.');
      return insert();
    }};
  function insert(){state.updates++;return {pluginName:'F6',chainName:'KICK'};}
  const selection={workspace,bytes:donorBytes,summary:{chainId:state.chain,pluginName:'F6',
      pluginTypeId:'AudioUnit-F6-RTA (m)-f8604374-5b426b63',hostFormat:'AU',chainName:'KICK'},
    request:1,sourceHashAtPreview:sha(state.bytes),fromVault,
    donorId:record.id,vaultRecord:record,localApproval:au?approval:null,
    validatedGenericBefore:au?source():null,
    crossSessionBefore:other==='cross'?source():null,
    referenceBefore:other==='portable'?source():null};
  let onHash=()=>{};
  let onDonor=()=>{};
  let onApproval=()=>{};
  const sandbox={
    rack2DonorSelection:selection,rack2Workspace:workspace,rack2DonorRequest:1,
    donorDialog:{open:true,close(){this.open=false;state.dialogs++;}},
    donorApply:{disabled:false},donorStatus:{textContent:''},
    rack2DonorRecords:[record],rack2DonorSourceHash:sha(state.bytes),
    donorSaved:{value:record.id},donorSave:{checked:false},donorProduct:{value:'f6'},
    donorLibraryProductId:'f6',catalog:{plugins:[{id:'f6',name:'F6'}]},
    nativeDonorSelectedChain:()=>state.chain,
    sha256Rack2:async bytes=>{const result=sha(bytes);await Promise.resolve();onHash();return result;},
    donorVault:{assertUnchanged:async()=>{await Promise.resolve();onDonor();}},
    auApprovalVault:{list:async()=>{await Promise.resolve();onApproval();return [approval];}},
    confirm:()=>true,
    notify:()=>{},renderRack2Workspace:()=>{},
    describeRack2PluginVariant:()=>({nativeEditionLabel:'mono'}),
    persistConfirmedRack2VariantPreference:()=>{},
    globalThis:{localStorage:{}},
    prepareDonorRecord:async()=>record,
  };
  runInNewContext(`${handler}\nglobalThis.runDonorApply = donorApply.onclick;`,sandbox);
  // Global inside runInNewContext refers to sandbox.globalThis, not sandbox itself.
  return {state,record,selection,workspace,sandbox,
    run:()=>sandbox.globalThis.runDonorApply(),
    duringHash:callback=>onHash=callback,
    duringDonor:callback=>onDonor=callback,
    duringApproval:callback=>onApproval=callback,
    get error(){return sandbox.donorStatus.textContent;}}
}

// A changed source must NOT reach a native writer, even if the selected
// chain, workspace object and dirty flag have remained unchanged.
test('22 : donneur manuel stable : greffe native inchangée',async()=>{
  const f=fixture();await f.run();assert.equal(f.state.updates,1);assert.equal(f.state.dialogs,1);
});
test('22 : donneur sauvegardé stable : greffe native inchangée',async()=>{
  const f=fixture({fromVault:true,other:'cross'});await f.run();assert.equal(f.state.updates,1);
});
test('22 : source modifiée après aperçu mais avant validation : refus',async()=>{
  const f=fixture();f.state.bytes[1]=33;await f.run();assert.equal(f.state.updates,0);
  assert.match(f.error,/Session modifiée/);
});
test('22 : source remplacée par mêmes octets : acceptation',async()=>{
  const f=fixture({fromVault:true});f.state.bytes=source();await f.run();assert.equal(f.state.updates,1);
});
test('22 : mutation au cours du hash avant insertion : refus',async()=>{
  const f=fixture();let count=0;f.duringHash(()=>{if(++count===1)f.state.bytes[1]=42;});
  await f.run();assert.equal(f.state.updates,0);
});
test('22 : donneur changé après relecture IndexedDB : refus sur greffe cross-session',async()=>{
  const f=fixture({fromVault:true,other:'cross'});
  f.duringDonor(()=>{f.state.bytes[2]=22;});await f.run();assert.equal(f.state.updates,0);
});
test('22 : mutation durant la vérification finale : refus sur greffe portable',async()=>{
  const f=fixture({fromVault:true,other:'portable'});
  f.duringDonor(()=>{f.state.bytes[0]=43;});await f.run();assert.equal(f.state.updates,0);
});
test('22 : mutation pendant relecture AU avant adoption : refus',async()=>{
  const f=fixture({fromVault:true,au:true});
  f.duringApproval(()=>{f.state.bytes[1]=21;});await f.run();assert.equal(f.state.updates,0);
});
test('22 : session et sélection identiques : AU validée conserve le fonctionnement',async()=>{
  const f=fixture({fromVault:true,au:true});await f.run();assert.equal(f.state.updates,1);
});
test('22 : modification du compteur pendant attente : aucune insertion manuelle',async()=>{
  const f=fixture();f.duringHash(()=>{f.sandbox.rack2DonorRequest=2;});await f.run();
  assert.equal(f.state.updates,0);
});
test('22 : changement de chaîne en cours de vérification : aucune insertion',async()=>{
  const f=fixture();f.duringHash(()=>{f.state.chain='b'.repeat(16);});await f.run();
  assert.equal(f.state.updates,0);
});
test('22 : aperçus manuel, laboratoire AU et coffre portent une empreinte source',()=>{
  assert.match(app,/rack2DonorSelection = \{workspace, bytes, summary, request, sourceHashAtPreview\}/);
  assert.match(app,/summary,request,sourceHashAtPreview,validatedGenericBefore:current/);
  assert.match(app,/fromVault:true,donorId:record\.id,request,sourceHashAtPreview/);
  assert.match(handler,/await assertSourceAtPreview\(\)/);
  assert.match(handler,/await assertSourceAtPreview\(\);\s*return canUseSelectedDonor\(\)/);
});
