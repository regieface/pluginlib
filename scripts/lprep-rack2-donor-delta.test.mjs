import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectRack2SinglePluginDelta} from '../lprep/lprep-rack2-donor-delta.mjs';
const invalid=new Uint8Array(300).fill(12);
test('DONOR-DELTA : deux fichiers LP requis et buffers invariants',()=>{
 for(const input of [null,undefined,'text',{},new Uint8Array(),invalid])
   assert.throws(()=>inspectRack2SinglePluginDelta(input,invalid));
 const a=invalid.slice(),b=invalid.slice();
 assert.throws(()=>inspectRack2SinglePluginDelta(a,b));
 assert.deepEqual(a,invalid);assert.deepEqual(b,invalid);
});
test('DONOR-DELTA : l’analyse de variantes n’autorise jamais une écriture native',()=>{
 const code=String(inspectRack2SinglePluginDelta);
 assert.match(code,/nativeWriteAuthorized:false/);
 assert.match(code,/opaqueStateVerified:false/);
 assert.match(code,/snapshotStateVerified:false/);
 assert.match(code,/pluginTypeId:plugin\.typeId/);
 assert.match(code,/JSON\.stringify\(old\.connections\)/);
 assert.match(code,/JSON\.stringify\(b\.plugins\.slice\(0,-1\)\)/);
});
test('DONOR-DELTA : UI affiche observation seule et garde le bouton refusé',()=>{
 const js=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
 assert.match(js,/inspectRack2SinglePluginDelta\(/);
 assert.match(js,/Ajout observé \(lecture seule\)/);
 assert.match(js,/L’écriture native n’est PAS autorisée/);
 assert.match(js,/donorApply\.disabled = true/);
});
