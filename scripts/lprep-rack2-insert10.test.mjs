import test from 'node:test';
import assert from 'node:assert/strict';
import { experimentCrossSessionFirstMonoF6, rewriteRack2CrossSessionFirstMonoF6 } from '../lprep/lprep-rack2-plugin-donor.mjs';
const bad=new Uint8Array(256).fill(31);
test('INSERT10: refuse les formats non rack2 sans mutation',()=>{
  const a=bad.slice(),b=bad.slice(),c=bad.slice();
  assert.throws(()=>experimentCrossSessionFirstMonoF6(a,b,c));
  assert.deepEqual([a,b,c],[bad,bad,bad]);
});
test('INSERT10: refuse les fichiers tronqués et les donneurs invalides',()=>{
  for(const x of [new Uint8Array(),bad,new Uint8Array(32*1024*1024+1)])
    assert.throws(()=>experimentCrossSessionFirstMonoF6(x,bad,bad));
});
test('INSERT10: limite la cible aux chaînes mono vides sans routage',()=>{
  const code=String(experimentCrossSessionFirstMonoF6);
  assert.match(code,/before\.pluginCount !== 0/);
  assert.match(code,/before\.totalConnections !== 0/);
  assert.match(code,/chain\.inputFormat !== 'mono'/);
  assert.match(code,/chain\.outputFormat !== 'mono'/);
  assert.match(code,/rewriteRack2EmptyChain\(stripped, \{ kind: 'remove', id: chain\.id \}\)/);
  assert.match(code,/equal\(reconstruction, source\)/);
});

import {readFileSync} from 'node:fs';
test('INSERT10: plan, banque et interface raccordés avec confirmation',()=>{
  const plan=readFileSync(new URL('../lprep/lprep-rack2-donor-plan.mjs',import.meta.url),'utf8');
  const vault=readFileSync(new URL('../lprep/lprep-rack2-donor-vault.mjs',import.meta.url),'utf8');
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  assert.match(plan,/rewriteRack2CrossSessionFirstMonoF6\(targetBytes,beforeBytes,donorBytes\)/);
  assert.match(vault,/planDocumentedCrossSessionMonoF6Insertion\(sourceBytes,record\.sourceBytes,record\.donorBytes,targetChainId\)/);
  assert.match(vault,/project\.chains\.length<=3/);
  assert.match(app,/workspace\.previewCrossSessionMonoF6\(record\.sourceBytes,record\.donorBytes,nativeDonorSelectedChain\(\)\)/);
  assert.match(app,/nativeDonorSelectedChain\(\) !== summary\.chainId/);
  assert.match(app,/donorApply\.onclick/);
  assert.match(app,/rack2Workspace\.insertCrossSessionMonoF6\(selection\.crossSessionBefore,selection\.bytes,selection\.summary\.chainId\)/);
  assert.equal(experimentCrossSessionFirstMonoF6,rewriteRack2CrossSessionFirstMonoF6);
});

test('INSERT10: limite explicite de trois chaînes et contrôle UID avant greffe',()=>{
  const code=String(rewriteRack2CrossSessionFirstMonoF6);
  assert.match(code,/before\.chains\.length > 3/);
  assert.match(code,/for\(const uid of insertedUids\)/);
  assert.match(code,/equal\(reconstruction, source\)/);
  assert.match(code,/after\.chains\.length !== before\.chains\.length/);
});
