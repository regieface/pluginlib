import test from 'node:test';
import assert from 'node:assert/strict';
import {rack2QuickPatchRows,NATIVE_INPUT,NATIVE_OUTPUT} from '../lprep/lprep-rack2-patch-adapter.mjs';
const chains=[{id:'a',name:'KICK',inputCount:1,outputCount:1,inputFormat:'mono',outputFormat:'mono',color:'#ef0000'},
{id:'b',name:'OH',inputCount:2,outputCount:2,inputFormat:'stereo',outputFormat:'stereo',color:'#de0000'}];
const connections=[{fromId:NATIVE_INPUT,fromChannel:1,toId:'a',toChannel:1},
{fromId:'a',fromChannel:1,toId:NATIVE_OUTPUT,toChannel:1},
{fromId:NATIVE_INPUT,fromChannel:2,toId:'b',toChannel:1},
{fromId:NATIVE_INPUT,fromChannel:3,toId:'b',toChannel:2},
{fromId:'b',fromChannel:1,toId:NATIVE_OUTPUT,toChannel:2},
{fromId:'b',fromChannel:2,toId:NATIVE_OUTPUT,toChannel:3}];
test('canaux, identifiants d origine et ordre de chaînes',()=>{
 const rows=rack2QuickPatchRows(chains,connections);
 assert.equal(rows.length,2);
 assert.deepEqual(rows.map(r=>r.chain.name),['KICK','OH']);
 assert.deepEqual(rows[0].input.cells.map(c=>c.number),[1]);
 assert.deepEqual(rows[1].output.cells.map(c=>c.number),[2,3]);
 assert.deepEqual(rows[1].output.cells.map(c=>c.connectionIds),[['4'],['5']]);
});
test('canaux manquants rendus nA sans inventer de connexion',()=>{
 const rows=rack2QuickPatchRows(chains,connections.slice(0,2));
 assert.deepEqual(rows[1].input.cells.map(c=>c.number),[null,null]);
 assert.deepEqual(rows[1].output.connectionIds,[]);
});
test('sources chaîne-vers-chaîne visibles et entrée non éditée',()=>{
 const r=rack2QuickPatchRows(chains,[{fromId:'a',fromChannel:1,toId:'b',toChannel:2}]);
 assert.equal(r[1].input.cells.find(c=>c.lane===2).peer,'KICK');
 assert.equal(r[0].output.cells[0].peer,'OH');
});

import {readFileSync} from 'node:fs';
test('RACK2-PATCH-01 : interface unifiée sans verrou native', () => {
  const app = readFileSync(new URL('../lprep/app.mjs', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../lprep/styles.css', import.meta.url), 'utf8');
  assert.match(app, /rack2QuickPatchRows\(rack2Workspace\.chains, rack2Workspace\.connections\)/);
  assert.match(app, /rack2Workspace\.setHardwareLaneConnections\(chain\.chainId, direction, lane, (?:next|hardwareNext)\)/);
  assert.match(app, /nativeHardwareSelectionAfterClick\(/);
  assert.match(app, /renderNativePatchGrids\(\)/);
  assert.doesNotMatch(css, /rack2-workspace-active #patch-view \{ display: none/);
});
