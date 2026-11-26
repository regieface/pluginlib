import test from 'node:test';
import assert from 'node:assert/strict';
import {rewriteRack2OutputLinks} from '../lprep/lprep-rack2-patch-links.mjs';
import {Rack2Workspace} from '../lprep/lprep-rack2-workspace.mjs';
import {readFileSync} from 'node:fs';
import {readRack2Project} from '../lprep/lprep-rack2-reader.mjs';
const te=new TextEncoder();
const concat=(...parts)=>{const o=new Uint8Array(parts.reduce((a,p)=>a+p.length,0));let i=0;for(let p of parts){o.set(p,i);i+=p.length;}return o};
const str=x=>concat(te.encode(x),Uint8Array.of(0));
const ci=n=>!n?Uint8Array.of(0):Uint8Array.of(1,n);
const id=x=>({id:x});
function varnt(x){let payload;if(typeof x==='number') {payload=new Uint8Array(5);payload[0]=1;new DataView(payload.buffer).setInt32(1,x,true)}else if(typeof x==='string')payload=concat(Uint8Array.of(5),str(x));else if(typeof x==='boolean') payload=Uint8Array.of(x?2:3);else if(x&&x.id)payload=concat(Uint8Array.of(6),Uint8Array.from(x.id.match(/../g).map(h=>parseInt(h,16))));else throw Error('wrong');return concat(ci(payload.length),payload)}
const tree=(name,props={},children=[])=>concat(str(name),ci(Object.keys(props).length),...Object.entries(props).flatMap(([k,v])=>[str(k),varnt(v)]),ci(children.length),...children);
const a='1100000000000000',b='2200000000000000',hw='0100000000000000';
function fixture(grouped=true,multi=false){
  const chains=[a,b].map((x,i)=>tree('Chain',{ChainViewOrder:i},[tree('ChainSettings',{ChainColour:'ffff337b',ChainInputCount:2,ChainOutputCount:2,ChainMainInputBusConfig:'L R',ChainMainOutputBusConfig:'L R'},[tree('ProcessorSettingsContainer',{name:i?'OH':'KICK',id:id(x)})]),tree('ChainPlugins')]));
  const snaps=[a,b].map((x,i)=>tree('Chain',{ChainId:id(x),ChainColour:'ffff337b'},[tree('ProcessorSettingsContainer',{name:i?'OH':'KICK',id:id(x)})]));
  const points=[tree('point',{outputNodeId:id(hw),outputChannelId:0,inputNodeId:id(a),inputChannelId:0,isMidi:false})];
  if(multi)points.push(tree('point',{outputNodeId:id(hw),outputChannelId:0,inputNodeId:id(b),inputChannelId:0,isMidi:false}));
  const outputGroup = tree('outputs', {nodeId:id(a),channelId:0}, [tree('point',{outputNodeId:id(a),outputChannelId:0,inputNodeId:id('0200000000000000'),inputChannelId:0,isMidi:false})]);
  return tree('LiveProfessorProjectFile',{ProjectFileVersion:1,appVersion:'2026.1.0'},[tree('AudioMidiHardware',{},[tree('IOdeviceProperties',{RequiredInputs:32,RequiredOutputs:32})]),tree('Chains',{},chains),tree('GlobalSnapshot',{},[tree('Chains',{},snaps),tree('AudioPatch',{},[tree('outputs',grouped?{nodeId:id(hw),channelId:0}:{},points), outputGroup])])]);
}

const out='0200000000000000';
const change={kind:'add',fromId:a,fromChannel:1,toId:out,toChannel:7};
test('PATCH03: 1 vers 2 liaisons, memes autres connexions',()=>{
 const before=fixture();const intact=Uint8Array.from(before);
 const after=rewriteRack2OutputLinks(before,[change]);
 assert.equal(after.length, before.length+111);
 assert.equal(readRack2Project(after).totalConnections,readRack2Project(before).totalConnections+1);
 assert.deepEqual(readRack2Project(after).connections.filter(e=>e.fromId===a).map(e=>e.toChannel).sort((x,y)=>x-y),[1,7]);
 assert.deepEqual(before,intact);
});
test('PATCH03: retrait du point partage et aller-retour exact',()=>{
 const before=fixture();
 const after=rewriteRack2OutputLinks(before,[change]);
 const restored=rewriteRack2OutputLinks(after,[{...change,kind:'remove'}]);
 assert.deepEqual(restored,before);
});
test('PATCH05: doublon, source vide et OUT31-32',()=>{
 const before=fixture();const copy=Uint8Array.from(before);
 assert.throws(()=>rewriteRack2OutputLinks(before,[{...change,toChannel:1}]),/existant/);
  assert.equal(readRack2Project(rewriteRack2OutputLinks(before,[{...change,kind:'remove',toChannel:1}])).totalConnections,1);
 assert.throws(()=>rewriteRack2OutputLinks(before,[{...change,fromChannel:2}]),/absent/);
 assert.throws(()=>rewriteRack2OutputLinks(before,[{...change,toChannel:31}]),/reservees/);
 assert.deepEqual(before,copy);
});
test('PATCH03 workspace: ajout, retrait, reset, copie identique',()=>{
 const src=fixture(),ws=new Rack2Workspace(src,'ESSAI.rack2');
 ws.addOutputConnection(a,1,7);
 assert.equal(ws.dirty,true);
 assert.equal(ws.summary.totalConnections,readRack2Project(src).totalConnections+1);
 assert.equal(readRack2Project(ws.toRack2Copy()).connections.filter(e=>e.fromId===a).length,2);
 const index=ws.connections.findIndex(e=>e.fromId===a&&e.toChannel===7);
 ws.removeOutputConnection(index);
 assert.equal(ws.dirty,false);
 assert.deepEqual(ws.toRack2Copy(),src);
 ws.addOutputConnection(a,1,8);
 ws.reset();
 assert.deepEqual(ws.toRack2Copy(),src);
});
test('PATCH05 workspace: retire la derniere sortie',()=>{
 const src=fixture(),ws=new Rack2Workspace(src,'ESSAI.rack2');
 const original=ws.connections;
  ws.removeOutputConnection(1);
  assert.equal(ws.connections.length,original.length-1);
  assert.equal(readRack2Project(ws.toRack2Copy()).totalConnections,original.length-1);
});
test('PATCH05B: interface Patch rapide avec choix directs',()=>{
 const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
 assert.match(app,/nativeHardwareSelectionAfterClick\(/);
 assert.match(app,/rack2Workspace\.setHardwareLaneConnections\(/);
 assert.doesNotMatch(app,/function renderNativeRoutingControls\(/);
});
