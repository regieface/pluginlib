import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const start=app.indexOf('// SESSION-OUVERTURE-24:');
const end=app.indexOf("$('#open-project').onclick",start);
assert.ok(start>0 && end>start,'Handler d’ouverture natif présent');
const excerpt=app.slice(start,end);
function pendingFile(name,marker,size=128){
  let resolve,reject;
  const promise=new Promise((ok,fail)=>{resolve=ok;reject=fail;});
  return {file:{name,size,arrayBuffer:()=>promise},
    resolve:()=>resolve(Uint8Array.of(marker,...new Uint8Array(127)).buffer),
    reject:()=>reject(new Error('Échec disque '+name))};
}
function fixture(){
  const nodes=new Map();
  function element(id){
    if(!nodes.has(id)) nodes.set(id,{textContent:'',open:false,children:[],
      replaceChildren(...children){this.children=[...children];},
      append(child){this.children.push(child);},
      showModal(){this.open=true;},close(){this.open=false;}});
    return nodes.get(id);
  }
  const logs=[], parsed=[];
  const env={Uint8Array,document:{createElement(name){return {tag:name,children:[],style:{},
      append(...values){this.children.push(...values);}};}},
    rack2Workspace:null,rack2NativeEditorSource:null,
    Rack2Workspace:class {constructor(source,fileName){this.source=source;this.fileName=fileName;}},
    confirmRack2Departure(_workspace,proceed){proceed();},
    activateRack2Workspace(candidate){element('#builder-view').candidate=candidate;},
    $:element,notify:(message,error)=>logs.push({message,error:!!error}),
    readRack2Project:bytes=>{
      parsed.push(bytes[0]);
      if(bytes[0]===99)throw new Error('Invalid native file');
      return {appVersion:'2026.1.0',chains:[],pluginCount:0,inputCount:1,outputCount:1,
        totalConnections:0,warnings:[]};
    }};
  runInNewContext(`let rack2Native=null;\n${excerpt}\nglobalThis.current=()=>rack2Native;`,env);
  const open=(file)=>{
    const target={files:file?[file]:[],value:'selected'};
    const completion=element('#open-rack2-file').onchange({target});
    assert.equal(target.value,'');
    return completion;
  };
  return {open,logs,parsed,element,get native(){return env.current();}};
}

test('24: second file resolves before first and remains the only active source',async()=>{
  const f=fixture();const first=pendingFile('ancien.rack2',1),second=pendingFile('nouveau.rack2',2);
  const a=f.open(first.file),b=f.open(second.file);
  second.resolve();await b; first.resolve();await a;
  assert.equal(f.native.fileName,'nouveau.rack2');
  assert.equal(f.native.source[0],2);
  assert.deepEqual(f.parsed,[2]);
  assert.equal(f.element('#builder-view').candidate.fileName,'nouveau.rack2');
  assert.equal(f.logs.length,1);
});
test('24: delayed first failure cannot erase successful second source',async()=>{
  const f=fixture();const first=pendingFile('ancien.rack2',1),second=pendingFile('bon.rack2',2);
  const a=f.open(first.file),b=f.open(second.file);second.resolve();await b;
  first.reject();await a;
  assert.equal(f.native.fileName,'bon.rack2');
  assert.equal(f.logs.filter(x=>x.error).length,0);
});
test('24: delayed stale success cannot erase newer invalid selection',async()=>{
  const f=fixture();const first=pendingFile('ancien.rack2',1),second=pendingFile('invalide.rack2',99);
  const a=f.open(first.file),b=f.open(second.file);second.resolve();await b;
  first.resolve();await a;
  assert.equal(f.native,null);assert.deepEqual(f.parsed,[99]);
  assert.equal(f.logs.filter(x=>x.error).length,1);
});
test('24: a new selection replaces the directly opened session only after validation',async()=>{
  const f=fixture(),first=pendingFile('ok.rack2',1),second=pendingFile('apres.rack2',2);
  const a=f.open(first.file);first.resolve();await a;
  assert.equal(f.element('#builder-view').candidate.fileName,'ok.rack2');
  const b=f.open(second.file);
  assert.equal(f.native,null);
  second.resolve();await b;
  assert.equal(f.native.fileName,'apres.rack2');
  assert.equal(f.element('#builder-view').candidate.fileName,'apres.rack2');
});
test('24: missing selection leaves the current session source untouched',async()=>{
  const f=fixture(),first=pendingFile('ok.rack2',1);
  const a=f.open(first.file);first.resolve();await a;
  await f.open(null);assert.equal(f.native.fileName,'ok.rack2');
});
test('24: invalid extension and oversize are refused before reading disk',async()=>{
  const f=fixture();
  for(const [name,size] of [['oops.txt',128],['massif.rack2',32*1024*1024+1],
    ['vide.rack2',31]]){
    const file={name,size,arrayBuffer:()=>{throw new Error('should not read');}};
    await f.open(file);assert.equal(f.native,null);
  }
  assert.equal(f.logs.filter(x=>x.error).length,3);
});
test('24: newer read in error preserves previous error context, not stale source',async()=>{
  const f=fixture(),first=pendingFile('ancien.rack2',1),second=pendingFile('nouveau.rack2',2);
  const a=f.open(first.file),b=f.open(second.file);
  first.reject();await a;
  assert.equal(f.logs.length,0);
  second.reject();await b;
  assert.equal(f.native,null);
  assert.equal(f.logs.filter(x=>x.error).length,1);
  assert.match(f.logs[0].message,/nouveau/);
});
test('24: reimport of identical filename is allowed and replaces bytes',async()=>{
  const f=fixture(),first=pendingFile('session.rack2',1),second=pendingFile('session.rack2',2);
  const a=f.open(first.file);first.resolve();await a;
  const b=f.open(second.file);second.resolve();await b;
  assert.equal(f.native.fileName,'session.rack2');
  assert.equal(f.native.source[0],2);
  assert.deepEqual(f.parsed,[1,2]);
});
