/** INSERT-07 — Synthetic safety tests only; do not ship private .rack2 AU chunks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rewriteRack2CrossSessionMonoF6, rewriteRack2CrossSessionTwoMonoF6 } from '../lprep/lprep-rack2-plugin-donor.mjs';
import { planDocumentedCrossSessionMonoF6Insertion } from '../lprep/lprep-rack2-donor-plan.mjs';
import { Rack2Workspace } from '../lprep/lprep-rack2-workspace.mjs';
import { planStoredRack2DonorChoices } from '../lprep/lprep-rack2-donor-choices.mjs';
const bad=new Uint8Array(256).fill(31);

test('INSERT07: refuse tous les arguments binaires incomplets ou non valides',()=>{
  for (const invalid of [null,undefined,{},'',new Uint8Array(0),bad]) {
    assert.throws(()=>rewriteRack2CrossSessionMonoF6(invalid,bad,bad));
    assert.throws(()=>rewriteRack2CrossSessionMonoF6(bad,invalid,bad));
    assert.throws(()=>rewriteRack2CrossSessionMonoF6(bad,bad,invalid));
  }
});
test('INSERT07: refus atomique, aucune mutation des entrées',()=>{
  const a=bad.slice(),b=bad.slice(),c=bad.slice();const copies=[a.slice(),b.slice(),c.slice()];
  assert.throws(()=>rewriteRack2CrossSessionMonoF6(a,b,c));
  assert.deepEqual([a,b,c],copies);
});
test('INSERT07: fichier trop grand et données tronquées refusés',()=>{
  assert.throws(()=>rewriteRack2CrossSessionMonoF6(new Uint8Array(32*1024*1024+1),bad,bad));
  assert.throws(()=>planDocumentedCrossSessionMonoF6Insertion(bad,bad,new Uint8Array(0)));
});
test('INSERT07: le plan et le workspace ne changent rien en cas de refus',()=>{
  assert.throws(()=>planDocumentedCrossSessionMonoF6Insertion(bad,bad,bad));
  assert.throws(()=>new Rack2Workspace(bad,'test.rack2'));
});
test('INSERT07: une nouvelle chaîne ne peut employer un donneur portable non vérifié',()=>{
  const sourceHash='a'.repeat(64),other='b'.repeat(64);
  const record={id:'donor1',sourceHash:other,productId:'waves-f6',pluginName:'F6-RTA (m)',
    pluginTypeId:'AudioUnit-F6-RTA (m)-f8604374-5b426b63',hostFormat:'AU',
    chainName:'KICK',chainId:'oldkick'};
  const none=planStoredRack2DonorChoices([],{sourceHash,targetChainId:'newkick'});
  assert.equal(none.targetCount,0);
  assert.throws(()=>planStoredRack2DonorChoices([record],{sourceHash,targetChainId:'newkick',
    crossSessionIds:['absent']}));
  const plan=planStoredRack2DonorChoices([record],{sourceHash,targetChainId:'newkick',
    crossSessionIds:[record.id],productId:'waves-f6'});
  assert.equal(plan.targetCount,1);
  assert.equal(plan.options[0].crossSession,true);
  assert.equal(plan.options[0].targetMatches,true);
  assert.equal(plan.options[0].nativeWriteAuthorized,undefined);
  assert.equal(plan.nativeWriteAuthorized,false);
  assert.equal(plan.requiresConfirmation,true);
  assert.throws(()=>planStoredRack2DonorChoices([record],{sourceHash,targetChainId:'newkick',
    portableIds:[record.id],crossSessionIds:[record.id]}));
});
test('INSERT07: interface verrouillée derrière contrôle SHA, aperçu et confirmation',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  const vault=readFileSync(new URL('../lprep/lprep-rack2-donor-vault.mjs',import.meta.url),'utf8');
  const workspace=readFileSync(new URL('../lprep/lprep-rack2-workspace.mjs',import.meta.url),'utf8');
  assert.match(vault,/planDocumentedCrossSessionMonoF6Insertion\(sourceBytes,record\.sourceBytes,record\.donorBytes,targetChainId\)/);
  assert.match(app,/workspace\.previewCrossSessionMonoF6\(record\.sourceBytes,record\.donorBytes,nativeDonorSelectedChain\(\)\)/);
  assert.match(app,/rack2Workspace\.insertCrossSessionMonoF6\(selection\.crossSessionBefore,selection\.bytes,selection\.summary\.chainId\)/);
  assert.match(app,/await sha256Rack2\(record\.sourceBytes\) !== record\.sourceHash/);
  assert.match(app,/nativeDonorSelectedChain\(\) !== selection\.summary\.chainId/);
  assert.match(workspace,/this\.#adoptStructuralCopy\(bytes\)/);
  assert.doesNotMatch(app,/showSaveFilePicker\(|createWritable\(/);
});


test('INSERT08: les anciens donneurs KICK restent strictement validés par le moteur, pas leur seul nom',()=>{
  const engine=readFileSync(new URL('../lprep/lprep-rack2-plugin-donor.mjs',import.meta.url),'utf8');
  const vault=readFileSync(new URL('../lprep/lprep-rack2-donor-vault.mjs',import.meta.url),'utf8');
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  assert.match(engine,/\['KICK','SNARE'\]\.includes\(before\.chains\[0\]\.name\)/);
  assert.match(vault,/project\.chains\.length<=3/);
  assert.doesNotMatch(app,/record\.chainName !== 'KICK'/);
  assert.match(app,/summary\.pluginTypeId !== record\.pluginTypeId/);
  assert.match(app,/nativeDonorSelectedChain\(\) !== summary\.chainId/);
  assert.match(app,/rack2Workspace\.insertCrossSessionMonoF6\(selection\.crossSessionBefore,selection\.bytes,selection\.summary\.chainId\)/);
  assert.doesNotMatch(app,/showSaveFilePicker\(|createWritable\(/);
});

test('INSERT08: aucun nouveau droit pour VST3, d’autres traitements ou une autre topologie',()=>{
  const engine=readFileSync(new URL('../lprep/lprep-rack2-plugin-donor.mjs',import.meta.url),'utf8');
  const vault=readFileSync(new URL('../lprep/lprep-rack2-donor-vault.mjs',import.meta.url),'utf8');
  assert.match(engine,/f6\?\.typeId !== F6_MONO/);
  assert.match(engine,/before\.chains\.length !== 1/);
  assert.match(engine,/before\.totalConnections !== 0/);
  assert.match(engine,/all\(one\(targetRoot, 'Chains'\),'Chain'\)\.length !== 1/);
  assert.match(vault,/record\.hostFormat !== 'AU'/);
  // Subsequent validated F6-RTA AU stereo donors are deliberately allowed;
  // exact reference/donor bytes and target bus widths remain mandatory.
  assert.match(vault,/AudioUnit-F6-RTA \(s\)-29d572e-5b426b7d/);
  assert.match(vault,/record\.hostFormat !== 'AU'/);
});


test('INSERT09: composition à deux chaînes strictement limitée et réversible',()=>{
  const engine=readFileSync(new URL('../lprep/lprep-rack2-plugin-donor.mjs',import.meta.url),'utf8');
  const vault=readFileSync(new URL('../lprep/lprep-rack2-donor-vault.mjs',import.meta.url),'utf8');
  const plan=readFileSync(new URL('../lprep/lprep-rack2-donor-plan.mjs',import.meta.url),'utf8');
  assert.match(engine,/INSERT09_SNARE_ID='d1e2f30405060708'/);
  assert.match(engine,/rewriteRack2EmptyChain\(source,\{kind:'remove',id:INSERT09_SNARE_ID\}\)/);
  assert.match(engine,/equal\(rewriteRack2EmptyChain\(single,action\),source\)/);
  assert.match(engine,/rewriteRack2CrossSessionMonoF6\(single,referenceBytes,donorBytes\)/);
  assert.match(engine,/rewriteRack2EmptyChain\(withPlugin,action\)/);
  assert.match(vault,/documentedPair=project.chains.length===2/);
  assert.match(plan,/rewriteRack2CrossSessionTwoMonoF6\(targetBytes,beforeBytes,donorBytes\)/);
  assert.throws(()=>rewriteRack2CrossSessionTwoMonoF6(bad,bad,bad));
});

test('INSERT09: aucun effet partiel et donneur invalide refusé',()=>{
  const inputs=[bad.slice(),bad.slice(),bad.slice()];
  const originals=inputs.map(x=>x.slice());
  assert.throws(()=>rewriteRack2CrossSessionTwoMonoF6(...inputs));
  assert.deepEqual(inputs,originals);
});
