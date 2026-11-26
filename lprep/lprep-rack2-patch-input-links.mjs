/**
 * PATCH-04: adding/removing a link from a dedicated hardware-input group.
 * Based on real LiveProfessor 2026.1.0 before/after examples.
 * No empty group creation, no shared hardware input edits, no silent rewriting
 * of plugin data, snapshots, MIDI or unknown routing.
 */
import { readRack2Project } from './lprep-rack2-reader.mjs';
import { rewriteRack2Metadata } from './lprep-rack2-native.mjs';

const IN = '0100000000000000';
const OUT = '0200000000000000';
// Audio point recorded in LPREP-PREMIER-PATCH-APRES.rack2, from Virtual IN 1.
const firstPointHex = '706f696e740001056f75747075744e6f646549640001090601000000000000006f75747075744368616e6e656c49640001050100000000696e7075744e6f6465496400010906e1cb1e9300000000696e7075744368616e6e656c4964000105010000000069734d6964690001010300';
const HEX_ID = /^[a-f0-9]{16}$/;
const fail = message => { throw new Error(`Patch IN .rack2 refuse : ${message}`); };
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const idBytes = id => Uint8Array.from(id.match(/../g).map(part => Number.parseInt(part, 16)));
const key = edge => `${edge.fromId}/${edge.fromChannel}:${edge.toId}/${edge.toChannel}`;
const stable = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const stripPatch = ({ inputs: _in, outputs: _out, ...rest }) => rest;
const join = (...chunks) => {
  const bytes = new Uint8Array(chunks.reduce((n,c)=>n+c.length,0));
  let i=0; for(const chunk of chunks) { bytes.set(chunk,i); i+=chunk.length; }
  return bytes;
};
const count = n => {
  if (!Number.isSafeInteger(n) || n < 0 || n > 127) fail('nombre de points non pris en charge');
  return n ? Uint8Array.of(1,n) : Uint8Array.of(0);
};

class Scanner {
  constructor(src) {
    this.bytes = src instanceof Uint8Array ? src : src instanceof ArrayBuffer ? new Uint8Array(src) : null;
    if (!this.bytes || !this.bytes.length || this.bytes.length > 32*1024*1024) fail('source binaire invalide');
    this.view = new DataView(this.bytes.buffer,this.bytes.byteOffset,this.bytes.byteLength);
    this.i=0;this.seen=0;
  }
  need(n) { if(!Number.isSafeInteger(n)||n<0||n>this.bytes.length-this.i) fail('fichier tronque'); }
  string() {
    const end=this.bytes.indexOf(0,this.i);
    if(end<0 || end-this.i>1000000) fail('texte non termine');
    const txt=new TextDecoder('utf-8',{fatal:true}).decode(this.bytes.subarray(this.i,end));
    this.i=end+1; return txt;
  }
  cint() {
    this.need(1);const tag=this.bytes[this.i++],n=tag&127;
    if(n>4) fail('entier inconnu');this.need(n);
    let v=0;for(let j=0;j<n;j++)v+=this.bytes[this.i++]*(2**(8*j));
    return tag&128?-v:v;
  }
  node(depth=0) {
    if(depth>96||++this.seen>100000) fail('arbre trop profond');
    const start=this.i,name=this.string(),pc=this.cint();
    if(pc<0||pc>20000) fail('proprietes invalides');
    const props=new Map();
    for(let j=0;j<pc;j++) {
      const k=this.string(),size=this.cint();
      if(size<1||props.has(k)) fail('propriete invalide');
      this.need(size);props.set(k,{payload:this.i,size,kind:this.bytes[this.i]});this.i+=size;
    }
    const childCountStart=this.i,cc=this.cint(),childCountEnd=this.i;
    if(cc<0 || cc>100000-this.seen) fail('enfants invalides');
    const children=Array.from({length:cc},()=>this.node(depth+1));
    return {start,end:this.i,name,props,children,childCountStart,childCountEnd};
  }
  scan() {
    const root=this.node();
    if(this.i!==this.bytes.length||root.name!=='LiveProfessorProjectFile') fail('racine non reconnue');
    if(this.integer(root,'ProjectFileVersion')!==1||this.text(root,'appVersion')!=='2026.1.0')
      fail('version LiveProfessor non testee');
    return root;
  }
  field(node,k,kind,size) {
    const p=node?.props.get(k);
    if(!p||p.kind!==kind||p.size!==size) fail(`champ non reconnu : ${k}`);
    return p;
  }
  integer(n,k) {return this.view.getInt32(this.field(n,k,1,5).payload+1,true);}
  id(n,k) {const p=this.field(n,k,6,9);return hex(this.bytes.subarray(p.payload+1,p.payload+9));}
  text(n,k) {
    const p=n?.props.get(k);
    if(!p||p.kind!==5||p.size<2||this.bytes[p.payload+p.size-1]!==0) fail(`texte inconnu : ${k}`);
    return new TextDecoder('utf-8',{fatal:true}).decode(this.bytes.subarray(p.payload+1,p.payload+p.size-1));
  }
}
const child=(node,name)=>node?.children.find(c=>c.name===name);
function checkedGroup(s,group) {
  if(group.name!=='outputs'||group.props.size!==2||
      [...group.props.keys()].sort().join('|')!=='channelId|nodeId'||
      s.id(group,'nodeId')!==IN) fail('groupe materiel ambigu');
  const channel=s.integer(group,'channelId')+1;
  if(channel<1) fail('numero de groupe invalide');
  if(group.children.length>126) fail('trop de destinations pour cette entree');
  for (const point of group.children) checkedPoint(s,point,channel);
  return channel;
}
function checkedPoint(s,point,channel) {
  if(point.name!=='point'||point.children.length!==0||point.props.size!==5||
      [...point.props.keys()].sort().join('|')!==
      'inputChannelId|inputNodeId|isMidi|outputChannelId|outputNodeId') fail('point non documente');
  s.field(point,'isMidi',3,1);
  if(s.id(point,'outputNodeId')!==IN||s.integer(point,'outputChannelId')+1!==channel)
    fail('groupe et point incoherents');
  return {fromId:IN,fromChannel:channel,toId:s.id(point,'inputNodeId'),
    toChannel:s.integer(point,'inputChannelId')+1};
}
function copyPoint(s,original,fromChannel,toId,toChannel,fromId=IN) {
  const out=Uint8Array.from(s.bytes.subarray(original.start,original.end)),dv=new DataView(out.buffer,out.byteOffset,out.byteLength);
  const updateInt=(k,v)=>{
    const p=s.field(original,k,1,5);dv.setInt32(p.payload+1-original.start,v-1,true);
  };
  const updateId=(k,id)=>{
    const p=s.field(original,k,6,9);out.set(idBytes(id),p.payload+1-original.start);
  };
  updateId('outputNodeId',fromId); updateInt('outputChannelId',fromChannel);
  updateId('inputNodeId',toId); updateInt('inputChannelId',toChannel);
  return out;
}

// Only the first, paired 1 → mono Insert → 1 route is qualified.
export function rewriteRack2FirstMonoPatch(source, chainId) {
  const s = new Scanner(source), root = s.scan();
  rewriteRack2Metadata(s.bytes);
  const before = readRack2Project(s.bytes);
  const [chain] = before.chains;
  if (before.chains.length !== 1 || before.totalConnections !== 0 || before.pluginCount !== 0 ||
      before.inputCount !== 32 || before.outputCount !== 32 ||
      chain.id !== chainId || chain.inputFormat !== 'mono' || chain.outputFormat !== 'mono')
    fail('premier Patch mono non attesté pour cette session');
  const patch = child(child(root,'GlobalSnapshot'),'AudioPatch');
  if (!patch || patch.children.length !== 51 ||
      patch.children.some(group => group.name !== 'outputs' || group.children.length))
    fail('groupes du premier Patch inconnus ou occupés');
  const sources = patch.children.filter(group => group.name === 'outputs' && group.props.has('nodeId') &&
    [IN, chainId].includes(s.id(group,'nodeId')) && s.integer(group,'channelId') === 0);
  if (sources.length !== 2 || new Set(sources.map(group => s.id(group,'nodeId'))).size !== 2 ||
      sources.some(group => group.children.length ||
        [...group.props.keys()].sort().join('|') !== 'channelId|nodeId'))
    fail('groupes du premier Patch ambigus ou occupés');
  const template = new Scanner(idBytes(firstPointHex));
  const point = template.node();
  checkedPoint(template, point, 1);
  let at = 0;
  const parts = [];
  for (const group of sources) {
    const fromId = s.id(group,'nodeId');
    parts.push(s.bytes.subarray(at,group.childCountStart), count(1),
      copyPoint(template,point,1,fromId === IN ? chainId : OUT,1,fromId));
    at = group.end;
  }
  const result = join(...parts,s.bytes.subarray(at));
  const after = readRack2Project(result);
  const expected = [key({fromId:IN,fromChannel:1,toId:chainId,toChannel:1}),
    key({fromId:chainId,fromChannel:1,toId:OUT,toChannel:1})];
  if (!stable(after.connections.map(key).sort(),expected.sort())) fail('premier Patch non conforme');
  return result;
}
/** operations: {kind:'add'|'remove', fromId:IN, fromChannel, toId, toChannel}. */
export function rewriteRack2InputLinks(source, operations=[]) {
  const s=new Scanner(source),root=s.scan();
  rewriteRack2Metadata(s.bytes); // Validates known snapshot/chain layout and LP version.
  const before=readRack2Project(s.bytes);
  if(!Array.isArray(operations)||operations.length>128) fail('trop d operations');
  if(!operations.length) return s.bytes.slice();
  const chains=new Map(before.chains.map(c=>[c.id,c]));
  const patch=child(child(root,'GlobalSnapshot'),'AudioPatch');
  if(!patch) fail('AudioPatch manquant');
  const groups=new Map();let template=null;
  for(const group of patch.children.filter(c=>c.name==='outputs')) {
    if(!group.props.has('nodeId')) continue;
    if(s.id(group,'nodeId')!==IN) continue;
    const ch=checkedGroup(s,group);
    if(groups.has(ch)) fail('groupes IN dupliques');
    groups.set(ch,group);
    if(!template&&group.children.length) template=group.children[0];
  }
  if(!template) fail('aucun point materiel valide pour servir de modele');
  const expected=new Set(before.connections.map(key));
  if(expected.size!==before.connections.length) fail('connexions dupliquees');
  const changes=new Map();
  for(const op of operations) {
    if(!op||typeof op!=='object'||Array.isArray(op)||
       Object.keys(op).sort().join('|')!=='fromChannel|fromId|kind|toChannel|toId'||
       !['add','remove'].includes(op.kind)||op.fromId!==IN||
       !HEX_ID.test(op.toId||'')||!Number.isSafeInteger(op.fromChannel)||
       !Number.isSafeInteger(op.toChannel)||op.fromChannel<1||
       op.fromChannel>before.inputCount||!chains.has(op.toId)||
       op.toChannel<1||op.toChannel>chains.get(op.toId).inputCount)
      fail('operation IN invalide');
    const group=groups.get(op.fromChannel);
    if(!group) fail('groupe IN absent');
    const k=key(op);
    if(op.kind==='add') {
      if(expected.has(k)) fail('connexion deja existante');
      expected.add(k);
    } else {
      if(!expected.delete(k)) fail('connexion IN absente');
    }
    if(!changes.has(group)) changes.set(group,[]);
    changes.get(group).push(op);
  }
  const replacements=[];
  for(const [group,ops] of changes) {
    const sourceChannel=s.integer(group,'channelId')+1;
    const originals=group.children.map(point=>checkedPoint(s,point,sourceChannel));
    const remove=new Set(ops.filter(op=>op.kind==='remove').map(key));
    const surviving=group.children.filter((point,index)=>!remove.has(key(originals[index])));
    const additions=ops.filter(op=>op.kind==='add').map(op=>
      copyPoint(s,template,op.fromChannel,op.toId,op.toChannel));
    const nextCount=surviving.length+additions.length;
    if(nextCount>127) fail('trop de destinations pour une entree');
    const data=join(count(nextCount),...surviving.map(point=>s.bytes.subarray(point.start,point.end)),...additions);
    replacements.push({start:group.childCountStart,end:group.end,data});
  }
  replacements.sort((a,b)=>a.start-b.start);
  const parts=[];let at=0;
  for(const r of replacements) {
    if(r.start<at) fail('chevauchement de zones binaires');
    parts.push(s.bytes.subarray(at,r.start),r.data);at=r.end;
  }
  parts.push(s.bytes.subarray(at));
  const result=join(...parts);
  if(result.length>32*1024*1024) fail('taille invalide');
  const after=readRack2Project(result);
  const expect=[...expected].sort(),actual=after.connections.map(key).sort();
    if(expect.length!==actual.length||!expect.every((k,i)=>k===actual[i])||
     after.pluginCount!==before.pluginCount||after.inputCount!==before.inputCount||
     after.outputCount!==before.outputCount||after.otherConnections!==before.otherConnections||
     !stable(after.chains.map(stripPatch),before.chains.map(stripPatch)))
    fail('invariants du projet non respectes');
  rewriteRack2Metadata(result);
  return result;
}
