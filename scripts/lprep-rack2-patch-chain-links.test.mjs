import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rewriteRack2ChainLinks } from '../lprep/lprep-rack2-patch-chain-links.mjs';
import { rewriteRack2OutputLinks } from '../lprep/lprep-rack2-patch-links.mjs';
import { Rack2Workspace } from '../lprep/lprep-rack2-workspace.mjs';
import { readRack2Project } from '../lprep/lprep-rack2-reader.mjs';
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

const route={kind:'add',fromId:KICK,fromChannel:1,toId:OH,toChannel:2};
const identity=e=>`${e.fromId}/${e.fromChannel}->${e.toId}/${e.toChannel}`;
test('PATCH06: ajouter une liaison entre chaines sans debrancher le materiel',()=>{
 const before=fixture(),old=Uint8Array.from(before);
 const newFile=rewriteRack2ChainLinks(before,[route]);
 const after=readRack2Project(newFile);
 assert.equal(newFile.length,before.length+111);
 assert.equal(after.totalConnections,readRack2Project(before).totalConnections+1);
 assert.ok(after.connections.some(e=>identity(e)===identity(route)));
 assert.ok(after.connections.some(e=>e.fromId===KICK&&e.toId===OUT&&e.toChannel===1));
 assert.deepEqual(before,old);
});
test('PATCH06: retrait de la liaison et retour binaire exact',()=>{
 const orig=fixture();
 const added=rewriteRack2ChainLinks(orig,[route]);
 assert.deepEqual(rewriteRack2ChainLinks(added,[{...route,kind:'remove'}]),orig);
});
test('PATCH06: doublon, boucle, destination hors limites, auto-liaison proteges',()=>{
 const orig=fixture();
 assert.throws(()=>rewriteRack2ChainLinks(orig,[{...route,toChannel:3}]),/invalide/);
 assert.throws(()=>rewriteRack2ChainLinks(orig,[{...route,toId:KICK}]),/invalide/);
 assert.throws(()=>rewriteRack2ChainLinks(orig,[{...route,fromId:'9999999999999999'}]),/invalide/);
 const added=rewriteRack2ChainLinks(orig,[route]);
 assert.throws(()=>rewriteRack2ChainLinks(added,[route]),/existante/);
 assert.throws(()=>rewriteRack2ChainLinks(added,[{kind:'add',fromId:OH,fromChannel:1,toId:KICK,toChannel:1}]),/boucle/);
 assert.deepEqual(rewriteRack2ChainLinks(orig,[]),orig);
});
test('PATCH06: selection unifiee en sortie et retour exact',()=>{
 const original=fixture(),ws=new Rack2Workspace(original,'TEST.rack2');
 assert.equal(ws.setNativeLaneConnections(KICK,'output',1,[{id:OUT,channel:1},{id:OH,channel:2}]),true);
 assert.equal(ws.summary.otherConnections,1);
 assert.equal(readRack2Project(ws.toRack2Copy()).totalConnections,7);
 assert.equal(ws.setNativeLaneConnections(KICK,'output',1,[{id:OUT,channel:1}]),true);
 assert.deepEqual(ws.toRack2Copy(),original);
 assert.equal(ws.dirty,false);
});
test('PATCH06: selection par entree de la chaine cible conserve IN existante',()=>{
 const original=fixture(),ws=new Rack2Workspace(original,'TEST.rack2');
 ws.setNativeLaneConnections(OH,'input',2,[{id:IN,channel:3},{id:KICK,channel:1}]);
 const links=readRack2Project(ws.toRack2Copy()).connections;
 assert.ok(links.some(e=>e.fromId===IN && e.fromChannel===3 && e.toId===OH && e.toChannel===2));
 assert.ok(links.some(e=>identity(e)===identity(route)));
 ws.setNativeLaneConnections(OH,'input',2,[{id:IN,channel:3}]);
 assert.deepEqual(ws.toRack2Copy(),original);
});
test('PATCH06: mix chaines/materiel remplaçables dans un groupe deja complexe',()=>{
 const original=fixture(),withLink=rewriteRack2ChainLinks(original,[route]);
 const ws=new Rack2Workspace(withLink,'TEST.rack2');
 ws.setNativeLaneConnections(KICK,'output',1,[{id:OH,channel:2},{id:OUT,channel:7}]);
 let connections=readRack2Project(ws.toRack2Copy()).connections;
 assert.ok(connections.some(e=>identity(e)===identity(route)));
 assert.ok(connections.some(e=>e.fromId===KICK && e.toId===OUT && e.toChannel===7));
 ws.setNativeLaneConnections(KICK,'output',1,[{id:OH,channel:2},{id:OUT,channel:1}]);
 assert.deepEqual(ws.toRack2Copy(),withLink);
});
test('PATCH06: une boucle refuse toute modification et reset restaure la source',()=>{
 const original=fixture(),ws=new Rack2Workspace(original,'TEST.rack2');
 ws.setNativeLaneConnections(KICK,'output',1,[{id:OUT,channel:1},{id:OH,channel:2}]);
 const before=ws.connections;
 assert.throws(()=>ws.setNativeLaneConnections(OH,'output',1,[{id:KICK,channel:1}]),/boucle/);
 assert.deepEqual(ws.connections,before);
 ws.reset();assert.deepEqual(ws.toRack2Copy(),original);
});
test('PATCH06: aucune liaison inconnue ou canal reserve par la selection unifiee',()=>{
 const ws=new Rack2Workspace(fixture(),'TEST.rack2');
 const before=ws.connections;
 assert.throws(()=>ws.setNativeLaneConnections(KICK,'output',1,[{id:OUT,channel:31}]),/autorisee/);
 assert.throws(()=>ws.setNativeLaneConnections(KICK,'output',1,[{id:'9999999999999999',channel:1}]),/autorisee/);
 assert.throws(()=>ws.setNativeLaneConnections(KICK,'output',1,[{id:OH,channel:3}]),/autorisee/);
 assert.deepEqual(ws.connections,before);
});
test('PATCH06: UI conserve le selecteur existant et les raccourcis Maj/Cmd',()=>{
 const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
 const section=app.split('function openNativePatchEditor(chain, button) {')[1].split('function nativePatchIndicator(chain) {')[0];
 assert.match(section,/otherChains/);
 assert.match(section,/setNativeLaneConnections/);
 assert.match(section,/setHardwareLaneConnections/);
 assert.match(section,/event\.shiftKey \|\| event\.metaKey \|\| event\.ctrlKey/);
 assert.match(section,/onNativeBackdropClick/);
 assert.match(section,/closeButton\.textContent = 'Fermer'/);
});
