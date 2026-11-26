/** LOT-EMPILEMENT — structural regression tests without proprietary LP donor bytes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rewriteRack2CrossSessionGuardedAppend} from '../lprep/lprep-rack2-plugin-donor.mjs';
import {planDocumentedCrossSessionAppendInsertion} from '../lprep/lprep-rack2-donor-plan.mjs';
import {Rack2Workspace} from '../lprep/lprep-rack2-workspace.mjs';
const code = n=>readFileSync(new URL('../lprep/'+n,import.meta.url),'utf8');
const bad=new Uint8Array(512).fill(25);
const ref='a'.repeat(16);
test('EMPILEMENT : refus données invalides et mauvais identifiants',()=>{
 for(const target of [undefined,null,{},'text',new Uint8Array(),bad])
   assert.throws(()=>rewriteRack2CrossSessionGuardedAppend(target,bad,bad,ref));
 for(const chainId of [undefined,null,'','unknown','G'.repeat(16),ref])
   assert.throws(()=>rewriteRack2CrossSessionGuardedAppend(bad,bad,bad,chainId));
 for(const chainId of [undefined,null,'invalid',ref])
   assert.throws(()=>planDocumentedCrossSessionAppendInsertion(bad,bad,bad,chainId));
});
test('EMPILEMENT : rejet ne touche jamais aux trois buffers entrants',()=>{
 const a=bad.slice(),b=bad.slice(),c=bad.slice(),previous=[a.slice(),b.slice(),c.slice()];
 assert.throws(()=>rewriteRack2CrossSessionGuardedAppend(a,b,c,ref));
 assert.deepEqual([a,b,c],previous);
});
test('EMPILEMENT : exige véritable couple LP F6 -> F6/RCompressor',()=>{
 const s=String(rewriteRack2CrossSessionGuardedAppend);
 assert.match(s,/rewriteRack2AppendDocumentedDonor\(reference\.bytes, donor\.bytes\)/);
 assert.match(s,/selected\[0\]\.plugins\.length!==1/);
 assert.match(s,/selected\[0\]\.plugins\[0\]\.typeId!==F6_MONO/);
 assert.match(s,/APPEND_RECIPES/);
 assert.match(s,/checked.*|pluginChunk\(/);
});
test('EMPILEMENT : aucune mutation des anciens plugins, patch ni snapshot',()=>{
 const s=String(rewriteRack2CrossSessionGuardedAppend);
 assert.match(s,/JSON\.stringify\(result\.connections\)!==JSON\.stringify\(before\.connections\)/);
 assert.match(s,/result\.otherConnections!==before\.otherConnections/);
 assert.match(s,/sameTree\(target,root,outputScan,outputRoot/);
 assert.match(s,/collision UID/);
 assert.match(s,/snapshotIds/);
 assert.match(s,/donor\.bytes\.subarray\(src\.start,src\.end\)/);
});
test('EMPILEMENT : plan retourne un résumé mais non des droits de licence',()=>{
 const s=String(planDocumentedCrossSessionAppendInsertion);
 assert.match(s,/rewriteRack2CrossSessionGuardedAppend\(source,reference,sample,targetChainId\)/);
 assert.match(s,/previousPluginCount:original\.pluginCount/);
 assert.doesNotMatch(s,/(licen[cs]e|installationObserved)/i);
});
test('EMPILEMENT : coffre vérifie les SHA et qualifie RCompressor AU',()=>{
 const s=code('lprep-rack2-donor-vault.mjs');
 assert.match(s,/sha256Rack2\(record\.sourceBytes\) !== record\.sourceHash/);
 assert.match(s,/sha256Rack2\(record\.donorBytes\) !== record\.donorHash/);
 assert.match(s,/planDocumentedCrossSessionAppendInsertion\(sourceBytes,record\.sourceBytes,record\.donorBytes,targetChainId\)/);
 assert.match(s,/AudioUnit-RCompressor \(m\)-371320d3-5f547263/);
});
test('EMPILEMENT : interface exige confirmation et revérifie la cible choisie',()=>{
 const s=code('app.mjs'),choices=code('lprep-rack2-donor-choices.mjs');
 assert.match(s,/previewCrossSessionDocumentedAppend\(record\.sourceBytes,record\.donorBytes,nativeDonorSelectedChain\(\)\)/);
 assert.match(s,/insertCrossSessionDocumentedAppend\(selection\.crossSessionBefore,selection\.bytes,selection\.summary\.chainId\)/);
 assert.match(s,/nativeDonorSelectedChain\(\) !== selection\.summary\.chainId/);
 assert.match(choices,/requiresConfirmation:true/);
 assert.match(choices,/nativeWriteAuthorized:false/);
 assert.doesNotMatch(s,/showSaveFilePicker\(|createWritable\(/);
});
test('EMPILEMENT : travail en mémoire, aucune source persistante remplacée',()=>{
 const source=code('lprep-rack2-workspace.mjs');
 assert.match(source,/previewCrossSessionDocumentedAppend\(/);
 assert.match(source,/insertCrossSessionDocumentedAppend\(/);
 assert.match(source,/this\.#adoptStructuralCopy\(bytes\)/);
 assert.throws(()=>new Rack2Workspace(bad,'broken.rack2'));
});
