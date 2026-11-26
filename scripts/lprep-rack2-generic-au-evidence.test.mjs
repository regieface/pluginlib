/** DONNEUR-GENERIQUE-01: zero private LP sessions or proprietary chunks in git.
 * LiveProfessor before/after proof tested against private fixtures separately. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectRack2NativeAUAppendEvidence,experimentGraftQualifiedAU} from '../lprep/lprep-rack2-plugin-donor.mjs';
const bytes=new Uint8Array(512).fill(42);
const absent=[null,undefined,{},'donneur',new Uint8Array(0),bytes];
const chain='16d20a0100000000';

test('GENERIC-AU: refuse tout couple absent, tronqué ou non natif',()=>{
  for(const bad of absent){
    assert.throws(()=>inspectRack2NativeAUAppendEvidence(bad,bytes));
    assert.throws(()=>inspectRack2NativeAUAppendEvidence(bytes,bad));
  }
});
test('GENERIC-AU: aucune écriture ni modification des entrées après refus',()=>{
  const a=bytes.slice(),b=bytes.slice().reverse();
  const aa=a.slice(),bb=b.slice();
  assert.throws(()=>inspectRack2NativeAUAppendEvidence(a,b));
  assert.throws(()=>experimentGraftQualifiedAU(a,a,b,chain));
  assert.deepEqual(a,aa);assert.deepEqual(b,bb);
});
test('GENERIC-AU: l’écriture expérimentale refuse les paramètres invalides',()=>{
  for(const bad of absent)
    assert.throws(()=>experimentGraftQualifiedAU(bad,bytes,bytes,chain));
  for(const bad of ['','xyz',null,{},'a'.repeat(16)])
    assert.throws(()=>experimentGraftQualifiedAU(bytes,bytes,bytes,bad));
});
test('GENERIC-AU: une qualification native reste une observation sans licence ni permission',()=>{
  const code=String(inspectRack2NativeAUAppendEvidence);
  assert.match(code,/nativeWriteAuthorized: false/);
  assert.match(code,/userLiveProfessorValidation: false/);
  assert.match(code,/nativeNodesVerified: 4/);
  assert.match(code,/sameTree\(a, ar, b, br/);
  assert.match(code,/pluginChunk\(b, nextGroups\[1\]/);
  assert.match(code,/!equal\(main\.data, snapshot\.data\)/);
  assert.match(code,/pluginTypeId: newPlugin\.typeId/);
});
test('GENERIC-AU: permutation WireView seulement si les nœuds binaires et les IDs sont rigoureusement identiques',()=>{
  const source=readFileSync(new URL('../lprep/lprep-rack2-plugin-donor.mjs',import.meta.url),'utf8');
  assert.match(source,/function sameWireViewNodes\(/);
  assert.match(source,/original\.has\(uid\)/);
  assert.match(source,/!equal\(original\.get\(uid\), bScan\.bytes\.subarray\(n\.start, n\.end\)\)/);
  assert.match(source,/before: one\(one\(ar, 'WireView'\), 'Nodes'\)/);
  assert.match(source,/after: one\(one\(br, 'WireView'\), 'Nodes'\)/);
  assert.match(source,/sameTree\(a, ar, b, br, additions, incidental, wireNodes, differences\)/);
  assert.doesNotMatch(source,/incidental\.set\([^\n]*WireView/);
});
test('GENERIC-AU: gardes collision UID et conservation binaire globale obligatoires',()=>{
  const code=String(experimentGraftQualifiedAU);
  assert.match(code,/inspectRack2NativeAUAppendEvidence\(/);
  assert.match(code,/new Set\(ids\)\.size !== ids\.length/);
  assert.match(code,/collision UID dans la session cible/);
  assert.match(code,/sameTree\(scan, root, resultScan, outputTree/);
  assert.match(code,/expérience AU : état binaire du donneur altéré/);
  assert.match(code,/JSON\.stringify\(after\.connections\) !== JSON\.stringify\(original\.connections\)/);
});
test('GENERIC-AU: UI affiche la preuve en lecture seule, sans activer Insérer',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  assert.match(app,/inspectRack2NativeAUAppendEvidence\(/);
  assert.match(app,/Quatre nœuds AU, chunks et snapshots vérifiés/);
  assert.match(app,/L’écriture native n’est PAS autorisée/);
  assert.match(app,/donorApply\.disabled = true/);
  assert.doesNotMatch(app,/experimentGraftQualifiedAU/);
  const vault=readFileSync(new URL('../lprep/lprep-rack2-donor-vault.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(vault,/experimentGraftQualifiedAU|inspectRack2NativeAUAppendEvidence/);
});
