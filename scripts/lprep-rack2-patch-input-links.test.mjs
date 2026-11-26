import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rewriteRack2InputLinks } from '../lprep/lprep-rack2-patch-input-links.mjs';
import { readRack2Project } from '../lprep/lprep-rack2-reader.mjs';
import { Rack2Workspace } from '../lprep/lprep-rack2-workspace.mjs';
const enc = new TextEncoder();
const bytes = (...blocks) => { const o=new Uint8Array(blocks.reduce((n,b)=>n+b.length,0));let i=0;for(const b of blocks){o.set(b,i);i+=b.length;}return o; };
const str = s => bytes(enc.encode(s),Uint8Array.of(0));
const ci = n => n===0 ? Uint8Array.of(0) : Uint8Array.of(1,n);
const id = x => ({id:x});
function variant(v) {
  let payload;
  if(typeof v==='number') {payload=new Uint8Array(5);payload[0]=1;new DataView(payload.buffer).setInt32(1,v,true);}
  else if(typeof v==='boolean') payload=Uint8Array.of(v?2:3);
  else if(typeof v==='string') payload=bytes(Uint8Array.of(5),str(v));
  else if(v?.id) payload=bytes(Uint8Array.of(6),Uint8Array.from(v.id.match(/../g).map(x=>parseInt(x,16))));
  else throw Error('bad variant');
  return bytes(ci(payload.length),payload);
}
const node=(name,props={},children=[])=>bytes(str(name),ci(Object.keys(props).length),...Object.entries(props).flatMap(([k,v])=>[str(k),variant(v)]),ci(children.length),...children);
const IN='0100000000000000',OUT='0200000000000000',KICK='1100000000000000';
const point=(source,fromChannel,dest,toChannel)=>node('point',{
  outputNodeId:id(source),outputChannelId:fromChannel-1,
  inputNodeId:id(dest),inputChannelId:toChannel-1,isMidi:false
});
function fixture() {
  const chain=node('Chain',{ChainViewOrder:0},[
    node('ChainSettings',{ChainColour:'ffff337b',ChainInputCount:1,ChainOutputCount:1,
      ChainMainInputBusConfig:'L',ChainMainOutputBusConfig:'L'},[
      node('ProcessorSettingsContainer',{name:'KICK',id:id(KICK)})]),node('ChainPlugins')]);
  const snap=node('Chain',{ChainId:id(KICK),ChainColour:'ffff337b'},[node('ProcessorSettingsContainer',{name:'KICK',id:id(KICK)})]);
  return node('LiveProfessorProjectFile',{ProjectFileVersion:1,appVersion:'2026.1.0'},[
    node('AudioMidiHardware',{},[node('IOdeviceProperties',{RequiredInputs:32,RequiredOutputs:32})]),
    node('Chains',{},[chain]),
    node('GlobalSnapshot',{},[node('Chains',{},[snap]),node('AudioPatch',{},[
      node('outputs',{nodeId:id(IN),channelId:0},[point(IN,1,KICK,1)]),
      node('outputs',{nodeId:id(IN),channelId:6},[]),
      node('outputs',{nodeId:id(KICK),channelId:0},[point(KICK,1,OUT,1)])
    ])])]);
}
const op={kind:'add',fromId:IN,fromChannel:7,toId:KICK,toChannel:1};

test('PATCH04: ajoute IN07 a KICK sans retirer IN01, +112 octets',()=>{
  const original=fixture(),copy=Uint8Array.from(original);
  const result=rewriteRack2InputLinks(original,[op]);
  assert.equal(result.length-original.length,112);
  assert.deepEqual(readRack2Project(result).connections.filter(e=>e.fromId===IN).map(e=>e.fromChannel).sort((a,b)=>a-b),[1,7]);
  assert.deepEqual(original,copy);
});
test('PATCH04: retrait restaure rigoureusement les octets',()=>{
  const original=fixture();
  const added=rewriteRack2InputLinks(original,[op]);
  const restored=rewriteRack2InputLinks(added,[{...op,kind:'remove'}]);
  assert.deepEqual(restored,original);
});
test('PATCH04: refuse source utilisee, doublon et destination incorrecte',()=>{
  const original=fixture(),copy=Uint8Array.from(original);
  assert.throws(()=>rewriteRack2InputLinks(original,[{...op,fromChannel:1}]),/existant/);
  assert.throws(()=>rewriteRack2InputLinks(original,[{...op,fromChannel:8}]),/absent/);
  assert.throws(()=>rewriteRack2InputLinks(original,[{...op,toId:OUT}]),/invalide/);
  assert.throws(()=>rewriteRack2InputLinks(original,[{...op,toChannel:2}]),/invalide/);
  assert.throws(()=>rewriteRack2InputLinks(original,[{...op,kind:'remove'}]),/absente/);
  assert.deepEqual(original,copy);
});
test('PATCH04: refuse toute version inconnue sans modifier la source',()=>{
  const original=fixture(),copy=Uint8Array.from(original);
  const marker=enc.encode('2026.1.0'),idx=original.findIndex((_,i)=>marker.every((b,j)=>original[i+j]===b));
  assert.ok(idx>0);original[idx]=50; // '2' remains; version becomes '2026.1.0'? modify last char
  original.set(enc.encode('2027.1.0'),idx);
  assert.throws(()=>rewriteRack2InputLinks(original,[op]),/version/);
  assert.deepEqual(original,Uint8Array.from(original));
  assert.notDeepEqual(original,copy);
});
test('PATCH04: workspace cumul IN + OUT puis reset',()=>{
  const original=fixture(),ws=new Rack2Workspace(original,'TEST.rack2');
  ws.addInputConnection(KICK,1,7);
  assert.equal(ws.dirty,true);
  assert.deepEqual(ws.connections.filter(e=>e.fromId===IN).map(e=>e.fromChannel).sort((a,b)=>a-b),[1,7]);
  ws.addOutputConnection(KICK,1,7);
  assert.equal(readRack2Project(ws.toRack2Copy()).connections.length,4);
  const index=ws.connections.findIndex(e=>e.fromId===IN&&e.fromChannel===7);
  ws.removeInputConnection(index);
  assert.equal(readRack2Project(ws.toRack2Copy()).connections.length,3);
  ws.reset();
  assert.equal(ws.dirty,false);
  assert.deepEqual(ws.toRack2Copy(),original);
});
test('PATCH05: workspace permet de vider la derniere entree',()=>{
  const ws=new Rack2Workspace(fixture(),'TEST.rack2');
  const before=ws.connections;
  ws.removeInputConnection(0);
  assert.equal(ws.connections.length,before.length-1);
  assert.equal(readRack2Project(ws.toRack2Copy()).totalConnections,before.length-1);
});
test('PATCH05B: interface Patch rapide avec choix directs',()=>{
 const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
 assert.match(app,/nativeHardwareSelectionAfterClick\(/);
 assert.match(app,/rack2Workspace\.setHardwareLaneConnections\(/);
 assert.doesNotMatch(app,/function renderNativeRoutingControls\(/);
});
