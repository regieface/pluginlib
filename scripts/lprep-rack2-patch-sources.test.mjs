import test from 'node:test';
import assert from 'node:assert/strict';
import {rewriteRack2InputSources} from '../lprep/lprep-rack2-patch-sources.mjs';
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
const patch={fromId:hw,fromChannel:1,toId:a,toChannel:1,nextFromChannel:7};
test('source simple et groupe préservé, aller-retour octets',()=>{const s=fixture();const v=rewriteRack2InputSources(s,[patch]);assert.equal(readRack2Project(v).connections[0].fromChannel,7);const r=rewriteRack2InputSources(v,[{...patch,fromChannel:7,nextFromChannel:1}]);assert.deepEqual(r,s);});
test('groupe non étiqueté simple autorisé',()=>{const s=fixture(false);assert.equal(readRack2Project(rewriteRack2InputSources(s,[patch])).connections[0].fromChannel,7);});
test('groupe partagé refusé sans mutation',()=>{const s=fixture(true,true),copy=s.slice();assert.throws(()=>rewriteRack2InputSources(s,[patch]),/partagé/);assert.deepEqual(s,copy);});
test('limites, version, doublons et zéro',()=>{const s=fixture();assert.throws(()=>rewriteRack2InputSources(s,[{...patch,nextFromChannel:33}]),/limites/);assert.throws(()=>rewriteRack2InputSources(s,[patch,patch]),/plusieurs|excessif/);assert.deepEqual(rewriteRack2InputSources(s),s)});

import { Rack2Workspace } from '../lprep/lprep-rack2-workspace.mjs';
test('workspace : IN07 et OUT07, métadonnées et retour exact', () => {
 const source=fixture(),ws=new Rack2Workspace(source,'ESSAI.rack2');
 assert.deepEqual(ws.toRack2Copy(),source);
 ws.rename(a,'KICK TEST');
 ws.rerouteDestination(1,'0200000000000000',7);
 ws.rerouteInputChannel(0,7);
 assert.equal(ws.dirty,true);
 const result=readRack2Project(ws.toRack2Copy());
 assert.equal(result.connections[0].fromChannel,7);
 assert.equal(result.connections[1].toChannel,7);
 assert.equal(result.chains[0].name,'KICK TEST');
 ws.reset();
 assert.equal(ws.dirty,false);
 assert.deepEqual(ws.toRack2Copy(),source);
});
test('workspace : refus des sources partagées sans mutation', () => {
 const ws=new Rack2Workspace(fixture(true,true),'ESSAI.rack2');
 const before=ws.connections;
 assert.throws(()=>ws.rerouteInputChannel(0,8),/partagé/);
 assert.deepEqual(ws.connections,before);
 assert.equal(ws.dirty,false);
});
