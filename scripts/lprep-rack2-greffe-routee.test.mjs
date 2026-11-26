/** LOT-GREFFE-ROUTAGE — no private LP sessions or proprietary AU state in Git. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rewriteRack2CrossSessionGuardedF6} from '../lprep/lprep-rack2-plugin-donor.mjs';
import {planGuardedCrossSessionF6Insertion} from '../lprep/lprep-rack2-donor-plan.mjs';
import {Rack2Workspace} from '../lprep/lprep-rack2-workspace.mjs';
const bad = Uint8Array.from({length:300},(_,i)=>i%251);
const code=n=>readFileSync(new URL('../lprep/'+n,import.meta.url),'utf8');
test('GREFFE: refuse documents absents, tronqués, non binaires, et surdimensionnés',()=>{
 for(const wrong of [null,undefined,'x',{},new Uint8Array(),bad,new Uint8Array(32*1024*1024+1)]) {
   assert.throws(()=>rewriteRack2CrossSessionGuardedF6(wrong,bad,bad,'a'.repeat(16)));
   assert.throws(()=>rewriteRack2CrossSessionGuardedF6(bad,wrong,bad,'a'.repeat(16)));
   assert.throws(()=>rewriteRack2CrossSessionGuardedF6(bad,bad,wrong,'a'.repeat(16)));
 }
});
test('GREFFE: refuse sélection implicite et UID invalide',()=>{
 for(const id of [undefined,null,'','a','not hex', 'G'.repeat(16)])
   assert.throws(()=>planGuardedCrossSessionF6Insertion(bad,bad,bad,id));
});
test('GREFFE: source, avant LP et donneur inchangés en cas de rejet',()=>{
 const a=bad.slice(),b=bad.slice(),c=bad.slice();const originals=[a.slice(),b.slice(),c.slice()];
 assert.throws(()=>rewriteRack2CrossSessionGuardedF6(a,b,c,'a'.repeat(16)));
 assert.deepEqual([a,b,c],originals);
});
test('GREFFE: garde la double attestation LP, mono/stéréo uniquement, aucune conversion implicite',()=>{
 const s=String(rewriteRack2CrossSessionGuardedF6);
 assert.match(s,/rewriteRack2AddDonorF6\(reference\.bytes, donor\.bytes\)/);
 assert.match(s,/TESTED_VARIANTS\.has\(loaded\[0\]\.typeId\)/);
 assert.match(s,/receiving\[0\]\.inputFormat !== variant\.chain\.inputFormat/);
 assert.match(s,/receiving\[0\]\.outputFormat !== variant\.chain\.outputFormat/);
 assert.match(s,/checkedInsertions\(/);
 assert.match(s,/sameTree\(/);
});
test('GREFFE: ne retouche jamais les propriétés anciennes ni le patch audio/MIDI',()=>{
 const s=String(rewriteRack2CrossSessionGuardedF6);
 assert.match(s,/JSON\.stringify\(result\.connections\) !== JSON\.stringify\(orig\.connections\)/);
 assert.match(s,/result\.otherConnections !== orig\.otherConnections/);
 assert.match(s,/snapshotIds\.some\(id=>!allCurrent\.includes\(id\)\)/);
 assert.match(s,/contains\(target\.bytes,rawId\(id\)\)/);
 assert.match(s,/output\.subarray\(inserted\.start,inserted\.end\)/);
});
test('GREFFE: banque vérifie toute réutilisation et conserve confirmation obligatoire',()=>{
 const vault=code('lprep-rack2-donor-vault.mjs'); const choices=code('lprep-rack2-donor-choices.mjs');
 const app=code('app.mjs');const plan=code('lprep-rack2-donor-plan.mjs');
 assert.match(vault,/await sha256Rack2\(record\.sourceBytes\) !== record\.sourceHash/);
 assert.match(vault,/await sha256Rack2\(record\.donorBytes\) !== record\.donorHash/);
 assert.match(vault,/planDocumentedCrossSessionMonoF6Insertion\(sourceBytes,record\.sourceBytes,record\.donorBytes,targetChainId\)/);
 assert.match(vault,/project\.chains\.length<=64/);
 assert.match(plan,/planGuardedCrossSessionF6Insertion\(targetBytes,beforeBytes,donorBytes,selectedForGraft\)/);
 assert.match(choices,/requiresConfirmation:true/);
 assert.match(choices,/nativeWriteAuthorized:false/);
 assert.match(app,/nativeDonorSelectedChain\(\) !== selection\.summary\.chainId/);
 assert.doesNotMatch(app,/showSaveFilePicker\(|createWritable\(/);
});
test('GREFFE: l’import live reste strictement en mémoire, sans fichier écrasé',()=>{
 const w=code('lprep-rack2-workspace.mjs');
 assert.match(w,/this\.#adoptStructuralCopy\(bytes\)/);
 assert.match(w,/if \(this\.dirty\)/);
 assert.throws(()=>new Rack2Workspace(bad,'invalide.rack2'));
});
