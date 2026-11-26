import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planAtomicDocumentedMonoChain, planAtomicDocumentedMixedF6 } from '../lprep/lprep-rack2-chain-batch.mjs';
import { Rack2Workspace } from '../lprep/lprep-rack2-workspace.mjs';
const invalid = new Uint8Array(400).fill(13);
const id='5e42d70100000000';
const donors={emptyBefore:invalid,f6After:invalid,appendBefore:invalid,stackAfter:invalid};
test('CHAINE-ATOME refuse IDs, buffers, exemples incomplets',()=>{
 for(const x of [null,undefined,'',{},invalid,new Uint8Array(0)])
  assert.throws(()=>planAtomicDocumentedMonoChain(x,id,donors));
 for(const x of [null,'','INVALID','9'.repeat(17)])
  assert.throws(()=>planAtomicDocumentedMonoChain(invalid,x,donors));
 for(const key of ['emptyBefore','f6After','appendBefore','stackAfter'])
  assert.throws(()=>planAtomicDocumentedMonoChain(invalid,id,{...donors,[key]:null}));
});
test('CHAINE-ATOME refuse une jonction de donneurs non identiques',()=>{
 const different=invalid.slice();different[20]=42;
 assert.throws(()=>planAtomicDocumentedMonoChain(invalid,id,{...donors,appendBefore:different}),/séquence avant\/après exacte/);
});
test('CHAINE-ATOME ne modifie jamais les buffers entrants après rejet',()=>{
 const one=invalid.slice(),two=invalid.slice(),three=invalid.slice(),four=invalid.slice(),five=invalid.slice();
 const initial=[one,two,three,four,five].map(a=>a.slice());
 assert.throws(()=>planAtomicDocumentedMonoChain(one,id,{
  emptyBefore:two,f6After:three,appendBefore:four,stackAfter:five
 }));
 [one,two,three,four,five].forEach((a,i)=>assert.deepEqual(a,initial[i]));
});
test('CHAINE-ATOME exige les deux moteurs natifs conservateurs',()=>{
 const js=String(planAtomicDocumentedMonoChain);
 assert.match(js,/planDocumentedCrossSessionMonoF6Insertion\(source,firstBefore,firstAfter,targetChainId\)/);
 assert.match(js,/planDocumentedCrossSessionAppendInsertion\(first\.bytes,secondBefore,secondAfter,targetChainId\)/);
 assert.match(js,/sameBytes\(firstAfter,secondBefore\)/);
 assert.match(js,/complete\.totalConnections!==original\.totalConnections/);
 assert.match(js,/newTarget\.plugins\[0\]\.id===newTarget\.plugins\[1\]\.id/);
});
test('CHAINE-ATOME aperçu en mémoire et adoption atomique, sortie distincte',()=>{
 const src=readFileSync(new URL('../lprep/lprep-rack2-workspace.mjs',import.meta.url),'utf8');
 assert.match(src,/previewAtomicDocumentedMonoChain\(/);
 assert.match(src,/insertAtomicDocumentedMonoChain\(/);
 assert.match(src,/this\.#adoptStructuralCopy\(bytes\)/);
 assert.match(src,/this\.dirty/);
 assert.throws(()=>new Rack2Workspace(invalid,'invalid.rack2'));
});


test('MULTI-NATIVE : exige deux chaînes distinctes et deux variantes',()=>{
  const bytes=invalid.slice();
  for(const ids of [null,[],[id],[id,id],['zzzzzzzzzzzzzzzz',id]])
    assert.throws(()=>planAtomicDocumentedMixedF6(bytes,ids,{
      referenceBefore:bytes,monoAfter:bytes,stereoAfter:bytes}));
  assert.throws(()=>planAtomicDocumentedMixedF6(bytes,[id,'0011223344556677'],{
    referenceBefore:bytes,monoAfter:null,stereoAfter:bytes}));
});
test('MULTI-NATIVE : échec binaire atomique sans mutation des 4 buffers',()=>{
  const arrays=Array.from({length:4},()=>invalid.slice());
  const originals=arrays.map(x=>x.slice());
  assert.throws(()=>planAtomicDocumentedMixedF6(arrays[0],[id,'0011223344556677'],{
    referenceBefore:arrays[1],monoAfter:arrays[2],stereoAfter:arrays[3]}));
  arrays.forEach((x,i)=>assert.deepEqual(x,originals[i]));
});
test('MULTI-NATIVE : les deux moteurs de greffe éprouvés restent les seules écritures',()=>{
  const src=String(planAtomicDocumentedMixedF6);
  assert.match(src,/planGuardedCrossSessionF6Insertion\(source,reference,mono,monoId\)/);
  assert.match(src,/planGuardedCrossSessionF6Insertion\(one\.bytes,reference,stereo,stereoId\)/);
  assert.match(src,/new Set\(selectedChainIds\)\.size!==2/);
  assert.match(src,/monoOut\[0\]\.id===stereoOut\[0\]\.id/);
});
