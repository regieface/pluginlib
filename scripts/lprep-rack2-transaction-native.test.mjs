import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planAtomicGuardedPluginActions} from '../lprep/lprep-rack2-chain-batch.mjs';
import {Rack2Workspace} from '../lprep/lprep-rack2-workspace.mjs';
const invalid=new Uint8Array(400).fill(7);
const id='16d20a0100000000';
const valid={kind:'insert-f6',chainId:id,referenceBefore:invalid,donorAfter:invalid};

test('TRANSACTION-02: refuse absence de session, opérations inconnues et limites',()=>{
 for(const source of [null,undefined,{},'session',new Uint8Array(0),invalid])
   assert.throws(()=>planAtomicGuardedPluginActions(source,[valid]));
 for(const actions of [null,[],{},Array(17).fill(valid),[null],[{}],
   [{...valid,kind:'n’importe-quoi'}],[{...valid,chainId:'incorrect'}]])
   assert.throws(()=>planAtomicGuardedPluginActions(invalid,actions));
});
test('TRANSACTION-02: aucun tampon source ou donneur altéré après refus',()=>{
 const source=invalid.slice(),reference=invalid.slice(),after=invalid.slice();
 const before=[source,reference,after].map(x=>x.slice());
 assert.throws(()=>planAtomicGuardedPluginActions(source,[{
   kind:'insert-f6',chainId:id,referenceBefore:reference,donorAfter:after
 }]));
 [source,reference,after].forEach((x,i)=>assert.deepEqual(x,before[i]));
});
test('TRANSACTION-02: aucune écriture native nouvelle, trois recettes conservatrices seulement',()=>{
 const code=String(planAtomicGuardedPluginActions);
 assert.match(code,/planGuardedCrossSessionF6Insertion\(current,reference,donor,action\.chainId\)/);
 assert.match(code,/planDocumentedCrossSessionAppendInsertion\(current,reference,donor,action\.chainId\)/);
 assert.match(code,/experimentGraftDistinctMonoF6FromSecondInstance\(/);
 assert.match(code,/new Set\(globalIds\)\.size!==globalIds\.length/);
 assert.match(code,/links\(complete\)!==links\(initial\)/);
 assert.match(code,/summary\.length/);
});
test('TRANSACTION-02: interface bas niveau workspace preview/insert disponible, non exposée en UI',()=>{
 assert.equal(typeof Rack2Workspace.prototype.previewAtomicGuardedPluginActions,'function');
 assert.equal(typeof Rack2Workspace.prototype.insertAtomicGuardedPluginActions,'function');
 const src=readFileSync(new URL('../lprep/lprep-rack2-workspace.mjs',import.meta.url),'utf8');
 assert.match(src,/this\.dirty/);
 assert.match(src,/this\.#adoptStructuralCopy\(bytes\)/);
 const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(app,/insertAtomicGuardedPluginActions/);
});
