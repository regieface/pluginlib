/** INSERT-11: no LiveProfessor fixture binaries are shipped with the installer. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planDocumentedCrossSessionMonoF6Insertion} from '../lprep/lprep-rack2-donor-plan.mjs';
import {rewriteRack2CrossSessionSelectedMonoF6,experimentCrossSessionSelectedMonoF6} from '../lprep/lprep-rack2-plugin-donor.mjs';
import {Rack2Workspace} from '../lprep/lprep-rack2-workspace.mjs';
const load = name => readFileSync(new URL('../lprep/'+name,import.meta.url),'utf8');
const invalid = new Uint8Array(512).fill(12);
test('INSERT11: moteur natif exporté et alias identique',()=>{
  assert.equal(rewriteRack2CrossSessionSelectedMonoF6,experimentCrossSessionSelectedMonoF6);
  assert.match(String(rewriteRack2CrossSessionSelectedMonoF6),/orig\.chains\.length>3/);
  assert.match(String(rewriteRack2CrossSessionSelectedMonoF6),/orig\.totalConnections!==0/);
  assert.match(String(rewriteRack2CrossSessionSelectedMonoF6),/orig\.pluginCount!==0/);
  assert.match(String(rewriteRack2CrossSessionSelectedMonoF6),/targetId/);
  assert.match(String(rewriteRack2CrossSessionSelectedMonoF6),/sameTree\(/);
  assert.match(String(rewriteRack2CrossSessionSelectedMonoF6),/collision d’identifiant AU/);
});
test('INSERT11: fichiers invalides ou id cible invalide refusés sans effet',()=>{
  const src=invalid.slice(),ref=invalid.slice(),donor=invalid.slice();
  const prior=[src.slice(),ref.slice(),donor.slice()];
  for(const id of [undefined,null,'', 'not-id', 'a'.repeat(16)])
    assert.throws(()=>rewriteRack2CrossSessionSelectedMonoF6(src,ref,donor,id));
  assert.deepEqual([src,ref,donor],prior);
});
test('INSERT11: plan vérifie explicitement et préserve la cible',()=>{
  const s=load('lprep-rack2-donor-plan.mjs');
  assert.match(s,/targetChainId = null/);
  assert.match(s,/selectedIndex !== 0/);
  assert.match(s,/rewriteRack2CrossSessionSelectedMonoF6\(targetBytes,beforeBytes,donorBytes,selectedId\)/);
  assert.match(s,/after\.chains\.some\(\(c,i\)=>c\.plugins\.length!==\(i===selectedIndex\?1:0\)\)/);
  assert.throws(()=>planDocumentedCrossSessionMonoF6Insertion(invalid,invalid,invalid,'a'.repeat(16)));
});
test('INSERT11: coffre ne propose que la chaîne demandée et app revalide la sélection',()=>{
  const vault=load('lprep-rack2-donor-vault.mjs');
  const app=load('app.mjs');
  assert.match(vault,/listReusableForSource\(sourceBytes, \{targetChainId = null, auApprovals = \[\]\} = \{\}\)/);
  assert.match(vault,/planDocumentedCrossSessionMonoF6Insertion\(sourceBytes,record\.sourceBytes,record\.donorBytes,targetChainId\)/);
  assert.match(app,/targetAtStart = nativeDonorSelectedChain\(\)/);
  assert.match(app,/nativeDonorSelectedChain\(\) === targetAtStart/);
  assert.match(app,/liveHash !== sourceHash/);
  assert.match(app,/previewCrossSessionMonoF6\(record\.sourceBytes,record\.donorBytes,nativeDonorSelectedChain\(\)\)/);
  assert.match(app,/nativeDonorSelectedChain\(\) !== summary\.chainId/);
  assert.match(app,/nativeDonorSelectedChain\(\) !== selection\.summary\.chainId/);
  assert.match(app,/insertCrossSessionMonoF6\(selection\.crossSessionBefore,selection\.bytes,selection\.summary\.chainId\)/);
  assert.match(app,/donorApply\.onclick/);
});
test('INSERT11: workspace conserve la mutation en mémoire et reparse',()=>{
  const source=load('lprep-rack2-workspace.mjs');
  assert.match(source,/targetChainId = this\.#chains\[0\]\?\.id/);
  assert.match(source,/planDocumentedCrossSessionMonoF6Insertion\(this\.#source, referenceBefore, donor, targetChainId\)/);
  assert.match(source,/this\.#adoptStructuralCopy\(bytes\)/);
  assert.throws(()=>new Rack2Workspace(invalid,'test.rack2'));
});
