/** PATCH-07/08/09: conservative native empty chain addition/removal.
 * Formats experimentally matched to LP 2026.1.0: 1->1, 2->2, 1->2.
 * Rewrites only five known sections, preserving every other byte and opaque node.
 */
import { readRack2Project } from './lprep-rack2-reader.mjs';
import { rewriteRack2Metadata } from './lprep-rack2-native.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const fail = reason => { throw new Error(`PATCH-07 refuse : ${reason}`); };
const concat = (...parts) => {
  const len = parts.reduce((n, x) => n + x.length, 0);
  const out = new Uint8Array(len); let p = 0;
  for (const x of parts) { out.set(x, p); p += x.length; }
  return out;
};
const cint = n => {
  if (!Number.isSafeInteger(n) || n < 0 || n > 0x7fffffff) fail('entier non pris en charge');
  if (n === 0) return Uint8Array.of(0);
  const parts = [];
  for (; n > 0; n = Math.floor(n / 256)) parts.push(n & 255);
  return Uint8Array.of(parts.length, ...parts);
};
const str = s => concat(encoder.encode(s), Uint8Array.of(0));
const idBytes = id => {
  if (!/^[0-9a-f]{16}$/.test(id)) fail('identifiant incorrect');
  return Uint8Array.from(id.match(/../g).map(v => Number.parseInt(v, 16)));
};
const bytesHex = b => [...b].map(v => v.toString(16).padStart(2, '0')).join('');
const variant = (kind, value) => {
  let payload;
  if (kind === 'int') { payload = new Uint8Array(4); new DataView(payload.buffer).setInt32(0, value, true); kind = 1; }
  else if (kind === 'double') { payload = new Uint8Array(8); new DataView(payload.buffer).setFloat64(0, value, true); kind = 4; }
  else if (kind === 'bool') { payload = new Uint8Array(0); kind = value ? 2 : 3; }
  else if (kind === 'text') { payload = str(value); kind = 5; }
  else if (kind === 'id') { payload = idBytes(value); kind = 6; }
  else fail('type de variante inconnu');
  return concat(cint(payload.length + 1), Uint8Array.of(kind), payload);
};
const prop = (key, kind, value) => concat(str(key), variant(kind, value));
const node = (name, props = [], kids = []) => concat(str(name), cint(props.length),
  ...props.map(([k, t, v]) => prop(k, t, v)), cint(kids.length), ...kids);
const p = (...specs) => specs;
function processor(name, id, withOrder) {
  const settings = node('processorState', p(['enabled','bool',true], ['bypassed','bool',false],
    ['isolate','bool',false], ['audioMute','bool',false], ['inputGain','double',1], ['outputGain','double',1]));
  const midi = node('midi', p(['midiMute','bool',false], ['midiThru','bool',false]), [
    node('midiChannels'),
    node('modifiers', p(['modifiersEnabled','bool',false], ['transpose','int',0], ['channelChange','int',0])),
    node('keyzone', p(['keyZoneEnabled','bool',false], ['upperNote','int',127], ['lowerNote','int',0])),
    node('filter', p(['filterEnabled','bool',false]))
  ]);
  return node('ProcessorSettingsContainer', p(['name','text',name], ['id','id',id]),
    withOrder ? [settings,midi] : [settings,midi]);
}
const NATIVE_EMPTY_FORMATS = Object.freeze({
  mono: Object.freeze({ inputCount: 1, outputCount: 1, inputBus: 'C', outputBus: 'C' }),
  stereo: Object.freeze({ inputCount: 2, outputCount: 2, inputBus: 'L R', outputBus: 'L R' }),
  'mono-stereo': Object.freeze({ inputCount: 1, outputCount: 2, inputBus: 'C', outputBus: 'L R' })
});
const nativeFormat = format => {
  if (!Object.hasOwn(NATIVE_EMPTY_FORMATS, format)) fail('format de chaîne non démontré');
  return NATIVE_EMPTY_FORMATS[format];
};
const observedFormat = chain => {
  if (chain.inputFormat === 'mono' && chain.outputFormat === 'mono') return 'mono';
  if (chain.inputFormat === 'stereo' && chain.outputFormat === 'stereo') return 'stereo';
  if (chain.inputFormat === 'mono' && chain.outputFormat === 'stereo') return 'mono-stereo';
  return null;
};
const chainAttrs = (color, fmt) => p(
  ['ChainADCgroup','int',0], ['ChainColour','text',color], ['DelayMode','int',0],
  ['ManualDelayMs','double',0], ['ChainInputCount','int',fmt.inputCount], ['ChainOutputCount','int',fmt.outputCount],
  ['ChainMainInputBusConfig','text',fmt.inputBus], ['ChainMainOutputBusConfig','text',fmt.outputBus],
  ['SideChainCount','int',0], ['AuxCount','int',0], ['MuteAffectsInput','bool',false]
);
function makeNativeNodes({ name, id, color, order, y, format = 'mono' }) {
  const fmt = nativeFormat(format);
  const attrs = chainAttrs(color, fmt);
  const main = node('Chain', p(['ChainViewOrder','int',order]), [
    node('ChainSettings', attrs, [processor(name, id, true), node('ProcessorOrder')]),
    node('ChainPlugins'), node('ChainSnapshotList')
  ]);
  const snapshot = node('Chain', p(['ChainId','id',id],...attrs), [
    processor(name, id, false), node('ProcessorOrder')
  ]);
  // LP creates one audio output group PER OUTPUT CHANNEL, including when unconnected.
  const audio = Array.from({ length: fmt.outputCount }, (_, channel) =>
    node('outputs', p(['nodeId','id',id], ['channelId','int',channel])));
  const midi = node('outputs', p(['nodeId','id',id], ['channelId','int',4096]));
  const wire = node('WireViewNode', p(['NodeId','id',id], ['XPos','int',220], ['YPos','int',y]));
  return { main: [main], snapshot: [snapshot], audio, midi: [midi], wire: [wire] };
}
class Scanner {
  constructor(bytes) { this.bytes = bytes instanceof Uint8Array ? bytes : bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : null;
    if (!this.bytes || this.bytes.length < 64 || this.bytes.length > 32 * 1024 * 1024) fail('fichier invalide');
    this.dv = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength); this.at = 0; this.nodes = 0;
  }
  need(n) { if (!Number.isSafeInteger(n) || n < 0 || n > this.bytes.length-this.at) fail('données tronquées'); }
  string() { const i=this.bytes.indexOf(0,this.at); if(i < this.at || i-this.at>1000000) fail('chaîne de texte invalide');
    const s=decoder.decode(this.bytes.subarray(this.at,i)); this.at=i+1; return s; }
  integer() { this.need(1); const lead=this.bytes[this.at++], n=lead&127;
    if (n>4) fail('entier compressé non reconnu'); this.need(n); let v=0;
    for(let i=0;i<n;i++) v+=this.bytes[this.at++]*2**(i*8);
    return lead&128?-v:v;
  }
  tree(depth=0) {
    if(depth>96 || ++this.nodes>100000) fail('arbre trop profond');
    const start=this.at, name=this.string(), cnt=this.integer();
    if(cnt<0||cnt>20000) fail('propriétés incohérentes');
    const props=new Map();
    for(let i=0;i<cnt;i++) {const key=this.string(); const varstart=this.at, n=this.integer(); this.need(n);
      if(n<1||props.has(key)) fail('propriété malformée'); const at=this.at, kind=this.bytes[at]; this.at+=n;
      props.set(key,{start:varstart,at,end:this.at,kind,n}); }
    const header=this.at, childCount=this.integer(), content=this.at;
    if(childCount<0||childCount>100000-this.nodes) fail('enfants incohérents');
    const children=[]; for(let i=0;i<childCount;i++) children.push(this.tree(depth+1));
    return {name,start,end:this.at,header,content,children,props};
  }
  parse() { const root=this.tree(); if(this.at!==this.bytes.length||root.name!=='LiveProfessorProjectFile') fail('format inconnu');
    if(this.getInt(root,'ProjectFileVersion')!==1||this.getText(root,'appVersion')!=='2026.1.0') fail('version LP non prise en charge');
    return root; }
  get(node,key,kind,n) { const x=node?.props.get(key);
    if(!x||x.kind!==kind||(n!==undefined&&x.n!==n)) fail('propriété attendue absente : '+key); return x; }
  getInt(n,k){return this.dv.getInt32(this.get(n,k,1,5).at+1,true);}
  getId(n,k){const x=this.get(n,k,6,9);return bytesHex(this.bytes.subarray(x.at+1,x.end));}
  getText(n,k){const x=this.get(n,k,5);if(this.bytes[x.end-1]!==0)fail('texte non terminé');return decoder.decode(this.bytes.subarray(x.at+1,x.end-1));}
}
const one = (n, name) => { const match=n?.children.filter(x=>x.name===name)||[];
  if(match.length!==1) fail('section absente ou dupliquée : '+name); return match[0]; };
function sections(s,root) {
  const snap=one(root,'GlobalSnapshot'); const audio=one(snap,'AudioPatch'),midi=one(snap,'MidiPatch');
  return {main:one(root,'Chains'), snapshot:one(snap,'Chains'), audio, midi, wire:one(one(root,'WireView'),'Nodes')};
}
const same = (x,y) => JSON.stringify(x)===JSON.stringify(y);
function verifyProject(source) { rewriteRack2Metadata(source); return readRack2Project(source); }
function applyPatches(bytes, patches) {
  patches.sort((a,b)=>a.start-b.start||a.end-b.end);
  let prev=0;const parts=[];
  for(const q of patches){if(q.start<prev||q.start<0||q.end>bytes.length)fail('patchs qui se chevauchent');
    parts.push(bytes.subarray(prev,q.start),q.data);prev=q.end;}
  parts.push(bytes.subarray(prev));const result=concat(...parts);
  if(result.length>32*1024*1024)fail('fichier trop grand');return result;
}
function collectionPatch(s, section, remove, append=[]) {
  const contents=section.children.filter(x=>!remove.has(x));
  const patches=[{start:section.header,end:section.content,data:cint(contents.length+append.length)}];
  for(const r of remove) patches.push({start:r.start,end:r.end,data:new Uint8Array(0)});
  for(const b of append) patches.push({start:section.end,end:section.end,data:b});
  return patches;
}
function verifyParts(before,after,change,id) {
  const expected=change==='add'?before.chains.length+1:before.chains.length-1;
  if(after.chains.length!==expected||after.pluginCount!==before.pluginCount||
    after.totalConnections!==before.totalConnections||after.inputCount!==before.inputCount||
    after.outputCount!==before.outputCount||!same(after.connections,before.connections))fail('invariants de projet non tenus');
  for(const chain of before.chains) {
    if(change==='remove'&&chain.id===id)continue;
    const next=after.chains.find(c=>c.id===chain.id);if(!next)fail('ancienne chaîne manquante');
    const copy=c=>({ ...c,order:0 });
    if(!same(copy(chain),copy(next)))fail('ancienne chaîne modifiée');
  }
}
const colorOf = input => {
  if(input===undefined)return 'ffff33c3';
  if(typeof input!=='string'||!/^#[0-9a-fA-F]{6}$/.test(input))fail('couleur invalide');
  return 'ff'+input.slice(1).toLowerCase();
};
function idOccurrences(root,s) {
  const found=new Map();const inspect=n=>{for(const x of n.props.values()) {
    if(x.kind===6&&x.n===9) {
      const id=bytesHex(s.bytes.subarray(x.at+1,x.end));
      if(!found.has(id))found.set(id,[]);
      found.get(id).push(n);
    }
  } for(const c of n.children)inspect(c);};inspect(root);return found;
}
function usedIds(root,s) { return new Set(idOccurrences(root,s).keys()); }

function freshId(existing) {
  if(!globalThis.crypto?.getRandomValues)fail('générateur aléatoire sécurisé indisponible');
  for(let tries=0;tries<64;tries++) {const data=new Uint8Array(8);
    globalThis.crypto.getRandomValues(data);const x=bytesHex(data);
    if(x!=='0000000000000000'&&!existing.has(x))return x;}
  fail('impossible d’attribuer un identifiant unique');
}
function prepare(source){const s=new Scanner(source),root=s.parse(),before=verifyProject(s.bytes);
  return {s,root,before,sections:sections(s,root)}; }
/** Native empty chain changes are in-memory only; no source file is touched. */
export function rewriteRack2EmptyChain(source, action) {
  const {s,root,before,sections:groups}=prepare(source);
  if(!action||typeof action!=='object'||Array.isArray(action)||!['add','remove'].includes(action.kind))fail('opération inconnue');
  if(action.kind==='add') {
    if(Object.keys(action).some(k=>!['kind','name','color','id','format'].includes(k)))fail('paramètre inattendu');
    const format = action.format ?? 'mono';
    nativeFormat(format);
    if(typeof action.name!=='string'||!action.name.trim()||encoder.encode(action.name).length>128||/[\x00-\x1f\x7f]/.test(action.name))fail('nom invalide');
    const order=before.chains.length;
    if(new Set(before.chains.map(c=>c.order)).size!==order||before.chains.some(c=>c.order<0||c.order>=order))fail('ordre non normalisé');
    const used=usedIds(root,s), id=action.id===undefined?freshId(used):action.id;
    if(!/^[0-9a-f]{16}$/.test(id)||used.has(id)||id==='0000000000000000')fail('id déjà utilisé ou invalide');
    const prev=groups.wire.children.filter(n=>s.getId(n,'NodeId')===before.chains.at(-1)?.id);
    const y=prev.length?s.getInt(prev[0],'YPos')+117:122;
    if(y>2147483500)fail('position du nœud impossible');
    const newNodes=makeNativeNodes({id,name:action.name,color:colorOf(action.color),order,y,format});
    const patches=Object.entries(groups).flatMap(([key,section])=>collectionPatch(s,section,new Set(),newNodes[key]));
    const out=applyPatches(s.bytes,patches),after=verifyProject(out);
    verifyParts(before,after,'add',id);
    const created=after.chains.find(c=>c.id===id);
    if(!created||created.name!==action.name||created.inputFormat!==(nativeFormat(format).inputCount===1?'mono':'stereo')||
      created.outputFormat!==(nativeFormat(format).outputCount===1?'mono':'stereo')||
      created.plugins.length||created.order!==order)fail('chaîne créée non conforme');
    return out;
  }
  if(Object.keys(action).sort().join('|')!=='id|kind'||!/^[0-9a-f]{16}$/.test(action.id||''))fail('suppression invalide');
  const target=before.chains.find(c=>c.id===action.id);
  const format=target && observedFormat(target);
  if(!format||target.plugins.length||
    before.connections.some(c=>c.fromId===action.id||c.toId===action.id))fail('chaîne utilisée, format inconnu ou non vide');
  const nodes={main:[],snapshot:[],audio:[],midi:[],wire:[]};
  for(const item of groups.main.children) {
    const settings=one(item,'ChainSettings'),proc=one(settings,'ProcessorSettingsContainer');
    if(s.getId(proc,'id')===action.id)nodes.main.push(item);
  }
  for(const item of groups.snapshot.children) if(s.getId(item,'ChainId')===action.id)nodes.snapshot.push(item);
  for(const item of groups.audio.children)if(s.getId(item,'nodeId')===action.id)nodes.audio.push(item);
  for(const item of groups.midi.children)if(s.getId(item,'nodeId')===action.id)nodes.midi.push(item);
  for(const item of groups.wire.children)if(s.getId(item,'NodeId')===action.id)nodes.wire.push(item);
  if(Object.entries(nodes).some(([key, arr]) => arr.length !== (key==='audio'?nativeFormat(format).outputCount:1)))
    fail('occurrences de chaîne non documentées');
  if(nodes.audio.some(group=>group.children.length)||nodes.midi[0].children.length||
    nodes.main[0].children.length!==3||one(nodes.main[0],'ChainPlugins').children.length||
    one(nodes.main[0],'ChainSnapshotList').children.length||
    nodes.snapshot[0].children.length!==2)fail('chaîne trop complexe pour suppression');
  // Reject ANY references not accounted for, including opaque snapshots and MIDI mappings.
  const processorMain=one(one(nodes.main[0],'ChainSettings'),'ProcessorSettingsContainer');
  const processorSnap=one(nodes.snapshot[0],'ProcessorSettingsContainer');
  const expectedOccurrences=new Set([
    processorMain,nodes.snapshot[0],processorSnap,...nodes.audio,nodes.midi[0],nodes.wire[0]
  ]);
  const occurrences=idOccurrences(root,s).get(action.id)||[];
  if(occurrences.length!==expectedOccurrences.size||occurrences.some(n=>!expectedOccurrences.has(n)))
    fail('références à la chaîne hors des cinq sections connues');
  // Strictly remove only a documented empty-chain structure. If any unknown
  // property, opaque state, group, or automation differs, refuse deletion.
  const recordedColor=s.getText(one(nodes.main[0],'ChainSettings'),'ChainColour');
  const documented=makeNativeNodes({id:action.id,name:target.name,color:recordedColor,
    order:target.order,y:s.getInt(nodes.wire[0],'YPos'),format});
  for(const [key,entries] of Object.entries(nodes)) {
    for(let i=0;i<entries.length;i++) {
      const raw=s.bytes.subarray(entries[i].start,entries[i].end);
      if(!same([...raw],[...documented[key][i]]))fail('données natives supplémentaires à préserver');
    }
  }
  // PATCH-09: only documented ChainViewOrder int32 values may change on
  // surviving chains. The complete remaining Chain nodes (plugins, snapshots,
  // opaque content) are kept byte-for-byte apart from these four bytes.
  const expectedOrders = new Set(before.chains.map(chain => chain.order));
  if(expectedOrders.size !== before.chains.length ||
    before.chains.some(chain => chain.order < 0 || chain.order >= before.chains.length))
    fail('ordre des chaînes non normalisé');
  const patches=Object.entries(groups).flatMap(([key,section])=>collectionPatch(s,section,new Set(nodes[key])));
  const remainingIds = new Set(before.chains.filter(chain => chain.id !== action.id).map(chain => chain.id));
  const inspectedIds = new Set();
  for(const item of groups.main.children) {
    const proc=one(one(item,'ChainSettings'),'ProcessorSettingsContainer');
    const id=s.getId(proc,'id');
    if(id===action.id)continue;
    if(!remainingIds.has(id)||inspectedIds.has(id))fail('chaînes principales incohérentes');
    inspectedIds.add(id);
    const original=before.chains.find(chain=>chain.id===id);
    const actualOrder=s.getInt(item,'ChainViewOrder');
    if(actualOrder!==original.order)fail('ordre natif inattendu');
    if(actualOrder<=target.order)continue;
    const property=s.get(item,'ChainViewOrder',1,5);
    const updated=new Uint8Array(4);
    new DataView(updated.buffer).setInt32(0,actualOrder-1,true);
    patches.push({start:property.at+1,end:property.at+5,data:updated});
  }
  if(inspectedIds.size!==remainingIds.size)fail('chaînes restantes non identifiées');
  const out=applyPatches(s.bytes,patches),after=verifyProject(out);
  verifyParts(before,after,'remove',action.id);
  if(after.chains.some(c=>c.id===action.id)||after.chains.some((chain,index)=>chain.order!==index))
    fail('suppression ou réindexation incomplète');
  return out;
}

// Backward-compatible strict PATCH-07 entry point: does NOT silently permit new formats.
export function rewriteRack2EmptyMonoChain(source, action) {
  if (action?.kind==='add' && action.format !== undefined && action.format !== 'mono')
    fail('ancienne opération mono : format non autorisé');
  if (action?.kind==='remove') {
    const chain = readRack2Project(source).chains.find(c=>c.id===action.id);
    if (chain && observedFormat(chain)!=='mono') fail('ancienne opération mono : suppression non mono');
  }
  return rewriteRack2EmptyChain(source, action);
}
