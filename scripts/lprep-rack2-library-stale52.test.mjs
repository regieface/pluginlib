import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const names=['donorAUArchive','donorAUExperiment','donorAUDiagnose','donorAUApprove',
'donorAUProvenance','donorAURevoke','donorTwinMonoF6','donorMultiF6',
'donorAtomicChain','donorUpgrade','donorForget'];
const section=name=>app.split(name+'.onclick = async () => {')[1]?.split('\n};')[0];
test('LIB-52R : les onze actions invalident selection et confirmation sans reference non definie',()=>{
 for(const name of names){const body=section(name);assert.ok(body,name);
   assert.match(body,/const request\s*=\s*\+\+rack2DonorRequest;\s*\/\/ LIB-52R[^\n]*\n\s*rack2DonorSelection = null;\s*if \(typeof donorApply !== 'undefined' && donorApply\) donorApply.disabled = true;/,name);
 }
});
test('LIB-52R : garde executee sans bouton dans un contexte isole',()=>{
 for(const name of names){const body=section(name);const lines=body.match(/rack2DonorSelection = null;\s*if \(typeof donorApply[^\n]+/);
   assert.ok(lines,name);
   const context={rack2DonorSelection:{id:'ancien'}};
   assert.doesNotThrow(()=>runInNewContext(lines[0],context),name);
   assert.equal(context.rack2DonorSelection,null,name);
 }
});
test('LIB-52R : bouton present desactive, jamais reactive par la garde',()=>{
 for(const name of names){const body=section(name);const lines=body.match(/rack2DonorSelection = null;\s*if \(typeof donorApply[^\n]+/);
   const button={disabled:false};const context={rack2DonorSelection:{id:'ancien'},donorApply:button};
   runInNewContext(lines[0],context);assert.equal(button.disabled,true,name);
   assert.doesNotMatch(body.slice(body.indexOf('LIB-52R')),/donorApply.disabled = false;/,name);
 }
});
test('LIB-52R : les controles natifs existants sont preserves',()=>{
 assert.match(app,/const canCommitAU = async \(\) =>/);
 assert.match(app,/await donorVault.assertUnchanged\(selectedDonor,\{canRead:canUseSelectedDonor\}\)/);
 assert.match(app,/insertAttestedNativeAU\(selection.validatedGenericBefore,/);
 assert.match(app,/const selection = rack2DonorSelection;\s*donorApply.disabled = true;/);
});
