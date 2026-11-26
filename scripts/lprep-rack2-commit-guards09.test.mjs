/** RACK2-TRANSACTION-09 : exercices d'exécution isolés des garde-fous.
 * Aucun donneur réel, licence, fichier .rack2 ou droit AU n'est fabriqué. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../lprep/lprep-rack2-workspace.mjs',import.meta.url),'utf8');
const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
function extract(begin,end){
  const start=source.indexOf(begin),finish=source.indexOf(end,start+begin.length);
  assert.ok(start>=0 && finish>start,`Section absente ${begin}`);
  return source.slice(start,finish);
}
const append=extract('  previewCrossSessionDocumentedAppend(', '  /** Prepare a complete two-plugin chain');
const auInsert=extract('  async insertAttestedNativeAU(', '  /** Empilement vérifié');
function appendFixture(){
  const calls=[];
  const planned={bytes:new Uint8Array([9,3]),chainId:'1234',pluginName:'Fake'};
  const planner=(...args)=>{calls.push(args);return planned;};
  const Stub=new Function('planDocumentedCrossSessionAppendInsertion',
    `return class {
      #source=new Uint8Array([3,8]);
      dirty=false; adopted=null;
      #adoptStructuralCopy(bytes){this.adopted=bytes;}
      ${append}
    };`)(planner);
  return {ws:new Stub(),calls,planned};
}
function auFixture(planner=async()=>({bytes:new Uint8Array([2,5]),chainId:'abc'})){
  const calls=[];
  const Stub=new Function('planAttestedCrossSessionAUInsertion',
    `return class {
      #source=new Uint8Array([3,8]);
      dirty=false; adopted=null; commits=0;
      changeSource(bytes){this.#source=bytes;}
      toRack2Copy(){return this.#source.slice();}
      canPreviewRoutedNativeAU(id){return id==='routed';}
      #adoptStructuralCopy(bytes){this.adopted=bytes;this.commits++;this.#source=bytes;}
      ${auInsert}
    };`)((...args)=>{calls.push(args);return planner(...args);});
  return {ws:new Stub(),calls};
}

test('TRANSACTION-09 : prévisualisation empilement F6 exécute réellement le moteur à 4 paramètres',()=>{
  const {ws,calls}=appendFixture();
  const x=new Uint8Array([1]),y=new Uint8Array([2]);
  const view=ws.previewCrossSessionDocumentedAppend(x,y,'1234');
  assert.deepEqual(view,{chainId:'1234',pluginName:'Fake'});
  assert.equal(calls.length,1);assert.equal(calls[0].length,4);
  assert.equal(calls[0][1],x);assert.equal(calls[0][2],y);
  assert.equal(ws.adopted,null);
});
test('TRANSACTION-09 : insertion empilement F6 adopte le résultat en mémoire',()=>{
  const {ws,calls,planned}=appendFixture();
  const summary=ws.insertCrossSessionDocumentedAppend(new Uint8Array(1),new Uint8Array(1),'1234');
  assert.equal(summary.pluginName,'Fake');assert.equal(ws.adopted,planned.bytes);
  assert.equal(calls[0].length,4);
});
test('TRANSACTION-09 : empilement sur session modifiée refuse avant le moteur',()=>{
  const {ws,calls}=appendFixture();ws.dirty=true;
  assert.throws(()=>ws.previewCrossSessionDocumentedAppend(null,null,'1234'),/Exporter/);
  assert.throws(()=>ws.insertCrossSessionDocumentedAppend(null,null,'1234'),/Session modifiée/);
  assert.equal(calls.length,0);assert.equal(ws.adopted,null);
});
test('TRANSACTION-09 : AU refuse une garde invalide avant toute greffe',async()=>{
  const {ws,calls}=auFixture();
  await assert.rejects(ws.insertAttestedNativeAU(null,null,'abc',null,null),/Garde/);
  assert.equal(calls.length,0);assert.equal(ws.commits,0);
});
test('TRANSACTION-09 : AU refuse après plan si la confirmation a été invalidée',async()=>{
  const {ws,calls}=auFixture();
  await assert.rejects(ws.insertAttestedNativeAU(null,null,'abc',null,async()=>false),/Contexte AU/);
  assert.equal(calls.length,1);assert.equal(ws.commits,0);
});
test('TRANSACTION-09 : AU réexamine le source après une garde asynchrone',async()=>{
  const {ws}=auFixture();
  await assert.rejects(ws.insertAttestedNativeAU(null,null,'abc',null,async()=>{
    ws.changeSource(new Uint8Array([7,2]));return true;
  }),/Contexte AU/);
  assert.equal(ws.commits,0);
});
test('TRANSACTION-09 : AU peut adopter après un plan et une garde favorables',async()=>{
  const {ws,calls}=auFixture();
  const result=await ws.insertAttestedNativeAU(null,null,'abc',null,async()=>true);
  assert.equal(result.chainId,'abc');assert.equal(ws.commits,1);
  assert.equal(ws.adopted[0],2);assert.equal(calls.length,1);
});
test('TRANSACTION-09 : AU ne commet pas si le plan natif est refusé',async()=>{
  const {ws}=auFixture(async()=>{throw new Error('Preuve native invalide');});
  await assert.rejects(ws.insertAttestedNativeAU(null,null,'abc'),/Preuve native invalide/);
  assert.equal(ws.commits,0);
});
test('TRANSACTION-09 : changer le donneur enregistré invalide son ancien aperçu',()=>{
  const block=app.slice(app.indexOf('donorSaved.onchange = () => {'),app.indexOf('async function refreshNativeDonors'));
  assert.match(block,/\+\+rack2DonorRequest/);
  assert.match(block,/rack2DonorSelection\s*=\s*null/);
  assert.match(block,/donorApply\.disabled\s*=\s*true/);
  const load=app.slice(app.indexOf('donorLoad.onclick ='),app.indexOf('donorUpgrade.onclick ='));
  assert.match(load,/donorId:record\.id/);
});
test('TRANSACTION-09 : l’insertion refuse une fiche archivée remplacée',()=>{
  const block=app.slice(app.indexOf('donorApply.onclick ='),app.indexOf('function showRack2VariantInventory'));
  assert.match(block,/selectedDonor\.id!==selection\.donorId/);
  assert.match(block,/selectedDonor\.donorHash!==await sha256Rack2\(selection\.bytes\)/);
});
test('TRANSACTION-09 : AU relit la preuve et recontrôle la sélection après le plan',()=>{
  const block=app.slice(app.indexOf('donorApply.onclick ='),app.indexOf('function showRack2VariantInventory'));
  assert.match(block,/const canCommitAU = async \(\) =>/);
  // RACK2-12: the same session/selection guard is shared with the fresh
  // IndexedDB donor revalidation, rather than duplicated in the AU callback.
  assert.match(block,/rack2DonorSelection\s*===\s*selection/);
  assert.match(block,/const stillSelected = canUseSelectedDonor\(\)/);
  assert.match(block,/donorVault\.assertUnchanged\(selectedDonor,\{canRead:canUseSelectedDonor\}\)/);
  assert.match(block,/\(await auApprovalVault\.list\(\)\)\.find\(/);
  assert.match(block,/selection\.localApproval,canCommitAU\)/);
  assert.match(auInsert, /!unchanged\(\) \|\| !\(await canCommit\(\)\) \|\| !unchanged\(\)/);
});


test('TRANSACTION-09 : une copie modifiée exige une cible routée et conserve la garde binaire',async()=>{
  const {ws,calls}=auFixture();
  ws.dirty=true;
  await assert.rejects(ws.insertAttestedNativeAU(null,null,'abc'),/entièrement raccordé/);
  assert.equal(calls.length,0);
  await assert.rejects(ws.insertAttestedNativeAU(null,null,'routed',null,async()=>{
    ws.changeSource(new Uint8Array([4,8])); return true;
  }),/Contexte AU/);
  assert.equal(ws.commits,0);
});
