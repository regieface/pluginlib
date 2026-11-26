import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { rewriteRack2InputLinks } from '../lprep/lprep-rack2-patch-input-links.mjs';
import { rewriteRack2OutputLinks } from '../lprep/lprep-rack2-patch-links.mjs';
import { rewriteRack2ChainLinks } from '../lprep/lprep-rack2-patch-chain-links.mjs';
import { readRack2Project } from '../lprep/lprep-rack2-reader.mjs';
import { Rack2Workspace } from '../lprep/lprep-rack2-workspace.mjs';
import { nativeHardwareSelectionAfterClick } from '../lprep/lprep-rack2-selector.mjs';
const enc=new TextEncoder();
const cat=(...parts)=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const part of parts){out.set(part,at);at+=part.length;}return out;};
const str=value=>cat(enc.encode(value),Uint8Array.of(0));
const ci=n=>n?Uint8Array.of(1,n):Uint8Array.of(0);
const id=x=>({id:x});
function variant(value){
  let payload;
  if(typeof value==='number'){payload=Uint8Array.of(1,0,0,0,0);new DataView(payload.buffer).setInt32(1,value,true);}
  else if(typeof value==='boolean')payload=Uint8Array.of(value?2:3);
  else if(typeof value==='string')payload=cat(Uint8Array.of(5),str(value));
  else if(value?.id)payload=cat(Uint8Array.of(6),Uint8Array.from(value.id.match(/../g).map(x=>parseInt(x,16))));
  else throw Error('invalid test value');
  return cat(ci(payload.length),payload);
}
const node=(name,props={},children=[])=>cat(str(name),ci(Object.keys(props).length),
  ...Object.entries(props).flatMap(([k,v])=>[str(k),variant(v)]),ci(children.length),...children);
const IN='0100000000000000',OUT='0200000000000000',KICK='1100000000000000',OH='1200000000000000';
const point=(source,fromChannel,dest,toChannel)=>node('point',{
  outputNodeId:id(source),outputChannelId:fromChannel-1,
  inputNodeId:id(dest),inputChannelId:toChannel-1,isMidi:false});
function fixture(){
  const chain=(name,idValue,order,channels,color)=>node('Chain',{ChainViewOrder:order},[
    node('ChainSettings',{ChainColour:color,ChainInputCount:channels,ChainOutputCount:channels,
      ChainMainInputBusConfig:channels===2?'LR':'L',ChainMainOutputBusConfig:channels===2?'LR':'L'},[
      node('ProcessorSettingsContainer',{name,id:id(idValue)})]),node('ChainPlugins')]);
  const snap=(name,idValue,color)=>node('Chain',{ChainId:id(idValue),ChainColour:color},[
    node('ProcessorSettingsContainer',{name,id:id(idValue)})]);
  return node('LiveProfessorProjectFile',{ProjectFileVersion:1,appVersion:'2026.1.0'},[
    node('AudioMidiHardware',{},[node('IOdeviceProperties',{RequiredInputs:32,RequiredOutputs:32})]),
    node('Chains',{},[chain('KICK',KICK,0,1,'ffff337b'),chain('OH',OH,1,2,'ffff3388')]),
    node('GlobalSnapshot',{},[node('Chains',{},[snap('KICK',KICK,'ffff337b'),snap('OH',OH,'ffff3388')]),
      node('AudioPatch',{},[
        node('outputs',{nodeId:id(IN),channelId:0},[point(IN,1,KICK,1)]),
        node('outputs',{nodeId:id(IN),channelId:1},[point(IN,2,OH,1)]),
        node('outputs',{nodeId:id(IN),channelId:2},[point(IN,3,OH,2)]),
        node('outputs',{nodeId:id(IN),channelId:6},[]),
        node('outputs',{nodeId:id(KICK),channelId:0},[point(KICK,1,OUT,1)]),
        node('outputs',{nodeId:id(OH),channelId:0},[point(OH,1,OUT,2)]),
        node('outputs',{nodeId:id(OH),channelId:1},[point(OH,2,OUT,3)]),
      ])])]);
}
const key=e=>`${e.fromId}/${e.fromChannel}->${e.toId}/${e.toChannel}`;
test('partager IN01 sans debrancher KICK, puis retour binaire exact',()=>{
 const original=fixture();
 const op={kind:'add',fromId:IN,fromChannel:1,toId:OH,toChannel:1};
 const updated=rewriteRack2InputLinks(original,[op]);
 const a=readRack2Project(updated);
 assert.equal(a.connections.filter(e=>e.fromId===IN&&e.fromChannel===1).length,2);
 assert.ok(a.connections.some(e=>key(e)===`${IN}/1->${KICK}/1`));
 assert.ok(a.connections.some(e=>key(e)===`${IN}/1->${OH}/1`));
 assert.deepEqual(rewriteRack2InputLinks(updated,[{...op,kind:'remove'}]),original);
});
test('retirer derniere IN et OUT conserve les groupes, les autres connexions et reset',()=>{
 const original=fixture(),ws=new Rack2Workspace(original,'TEST.rack2');
 ws.removeInputConnection(ws.connections.findIndex(e=>e.fromId===IN&&e.toId===KICK));
 ws.removeOutputConnection(ws.connections.findIndex(e=>e.fromId===KICK&&e.toId===OUT));
 const a=readRack2Project(ws.toRack2Copy());
 assert.equal(a.totalConnections,4);
 assert.ok(!a.connections.some(e=>e.fromId===IN&&e.toId===KICK));
 assert.ok(!a.connections.some(e=>e.fromId===KICK&&e.toId===OUT));
 assert.ok(a.connections.some(e=>e.fromId===IN&&e.toId===OH));
 ws.reset();assert.equal(ws.dirty,false);assert.deepEqual(ws.toRack2Copy(),original);
});
test('ClearPatch natif retire atomiquement toutes les connexions audio documentées',()=>{
 const original=fixture(), ws=new Rack2Workspace(original,'TEST.rack2');
 const before=readRack2Project(original), plan=ws.previewClearPatch();
 assert.equal(plan.connections.length,before.totalConnections);
 assert.equal(ws.dirty,false,'l aperçu ne modifie pas la copie');
 assert.equal(plan.apply(),true);
 const after=readRack2Project(ws.toRack2Copy());
 assert.equal(after.totalConnections,0);
 assert.equal(after.pluginCount,before.pluginCount);
 assert.deepEqual(after.chains.map(({inputs,outputs,...chain})=>chain),
   before.chains.map(({inputs,outputs,...chain})=>chain));
 assert.equal(ws.previewClearPatch().apply(),false,'une session déjà vide reste inchangée');
});
test('ClearPatch natif refuse un aperçu périmé sans suppression partielle',()=>{
 const ws=new Rack2Workspace(fixture(),'TEST.rack2'), plan=ws.previewClearPatch();
 ws.rename(KICK,'KICK MODIFIE');
 assert.throws(()=>plan.apply(),/changé/);
 assert.equal(ws.connections.length,6);
});
test('ClearPatch natif retire aussi une liaison interne documentée',()=>{
 const routed=rewriteRack2ChainLinks(fixture(),[{kind:'add',fromId:KICK,fromChannel:1,toId:OH,toChannel:1}]);
 const ws=new Rack2Workspace(routed,'TEST.rack2'), plan=ws.previewClearPatch();
 assert.equal(plan.connections.length,7);
 plan.apply();
 assert.equal(readRack2Project(ws.toRack2Copy()).totalConnections,0);
});
test('une cellule IN locale vide accepte une nouvelle source deja utilisee ailleurs',()=>{
 const ws=new Rack2Workspace(fixture(),'TEST.rack2');
 ws.removeInputConnection(ws.connections.findIndex(e=>e.fromId===IN&&e.fromChannel===2));
 ws.addInputConnection(OH,1,1);
 const a=readRack2Project(ws.toRack2Copy());
 assert.ok(a.connections.some(e=>e.fromId===IN&&e.fromChannel===1&&e.toId===OH));
 assert.ok(a.connections.some(e=>e.fromId===IN&&e.fromChannel===1&&e.toId===KICK));
});
test('une destination OUT finale peut etre retiree, sans alteration du fichier source',()=>{
 const original=fixture(),before=Uint8Array.from(original);
 const updated=rewriteRack2OutputLinks(original,[{kind:'remove',fromId:KICK,fromChannel:1,toId:OUT,toChannel:1}]);
 assert.equal(readRack2Project(updated).connections.length,5);
 assert.deepEqual(original,before);
});
test('doublons IN et OUT reservees restent bloques',()=>{
 const ws=new Rack2Workspace(fixture(),'TEST.rack2');
 assert.throws(()=>ws.addInputConnection(KICK,1,1),/existe deja/);
 assert.throws(()=>ws.addOutputConnection(KICK,1,31),/reservee/);
});
test('interface native: choix directs sans listes Ajouter/Retirer',()=>{
 const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
 assert.match(app,/nativeHardwareSelectionAfterClick\(/);
 assert.match(app,/rack2Workspace\.setHardwareLaneConnections\(/);
 assert.match(app,/event\.shiftKey \|\| event\.metaKey \|\| event\.ctrlKey/);
 assert.doesNotMatch(app,/function renderNativeRoutingControls\(/);
});

test('selection LP: clic simple, Maj et Cmd, deseletion et routage vide',()=>{
 assert.deepEqual(nativeHardwareSelectionAfterClick([1],7,false),[7]);
 assert.deepEqual(nativeHardwareSelectionAfterClick([1],7,true),[1,7]);
 assert.deepEqual(nativeHardwareSelectionAfterClick([1,7],7,true),[1]);
 assert.deepEqual(nativeHardwareSelectionAfterClick([1],1,false),[]);
 assert.deepEqual(nativeHardwareSelectionAfterClick([1,7],1,false),[7]);
 assert.throws(()=>nativeHardwareSelectionAfterClick([1],0,true),/invalide/);
});
test('selection atomique IN: partage, ajout, retrait et retour exact',()=>{
 const original=fixture();
 const ws=new Rack2Workspace(original,'TEST.rack2');
 assert.equal(ws.setHardwareLaneConnections(OH,'input',1,[1,2]),true);
 const data=readRack2Project(ws.toRack2Copy());
 assert.ok(data.connections.some(e=>e.fromId===IN&&e.fromChannel===1&&e.toId===OH));
 assert.ok(data.connections.some(e=>e.fromId===IN&&e.fromChannel===1&&e.toId===KICK));
 assert.equal(ws.setHardwareLaneConnections(OH,'input',1,[2]),true);
 assert.deepEqual(ws.toRack2Copy(),original);
});
test('selection atomique OUT: ajout, routage vide, retour exact',()=>{
 const original=fixture();
 const ws=new Rack2Workspace(original,'TEST.rack2');
 ws.setHardwareLaneConnections(KICK,'output',1,[1,7]);
 assert.deepEqual(readRack2Project(ws.toRack2Copy()).connections.filter(e=>e.fromId===KICK).map(e=>e.toChannel).sort((a,b)=>a-b),[1,7]);
 ws.setHardwareLaneConnections(KICK,'output',1,[]);
 assert.equal(readRack2Project(ws.toRack2Copy()).connections.filter(e=>e.fromId===KICK).length,0);
 ws.setHardwareLaneConnections(KICK,'output',1,[1]);
 assert.deepEqual(ws.toRack2Copy(),original);
});
test('selection atomique refuse canal reserve et preserves autres connexions',()=>{
 const original=fixture();
 const ws=new Rack2Workspace(original,'TEST.rack2');
 const before=ws.connections;
 assert.throws(()=>ws.setHardwareLaneConnections(KICK,'output',1,[31]),/reservees/);
 assert.throws(()=>ws.setHardwareLaneConnections(KICK,'input',1,[0]),/invalide/);
 assert.deepEqual(ws.connections,before);
 assert.deepEqual(ws.toRack2Copy(),original);
});
