import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const editorStart=app.indexOf("$('#rack2-native-cancel').onclick");
const editorStart25=app.indexOf('// SESSION-EDITION-25:');
const editorEnd=app.indexOf('// SESSION-OUVERTURE-24:',editorStart);
const openingEnd=app.indexOf("$('#open-project').onclick",editorEnd);
assert.ok(editorStart>0 && editorEnd>editorStart && openingEnd>editorEnd);
const editor=app.slice(editorStart25>=0 && editorStart25<editorStart ? editorStart25:editorStart, editorEnd);
const opener=app.slice(editorEnd,openingEnd);

function makeNode(tag='div') {
  return {
    tag,children:[],dataset:{},style:{},open:false,textContent:'',value:'',
    setAttribute(name,value){this[name]=String(value);},
    append(...nodes){this.children.push(...nodes);},
    replaceChildren(...nodes){this.children=[...nodes];},
    showModal(){this.open=true;},close(){this.open=false;},
    querySelector(selector){
      const wanted=selector.startsWith('.')?selector.slice(1):selector;
      const stack=[...this.children];
      while(stack.length){
        const item=stack.shift();
        if(item.className===wanted || item.className?.split(' ').includes(wanted)) return item;
        stack.unshift(...(item.children??[]));
      }
      return null;
    }
  };
}
function pending(name,byte,size=128){
  let resolve,reject;
  const promise=new Promise((ok,fail)=>{resolve=ok;reject=fail;});
  return {file:{name,size,arrayBuffer:()=>promise},
    resolve(){resolve(Uint8Array.of(byte,...new Uint8Array(127)).buffer);},
    reject(){reject(new Error('lecture impossible '+name));}};
}
function fixture(){
  const nodes=new Map(),writes=[],downloads=[],logs=[];
  function $(id){if(!nodes.has(id))nodes.set(id,makeNode());return nodes.get(id);}
  const env={Uint8Array,document:{createElement:makeNode},$,
    rack2Workspace:null,rack2NativeEditorSource:null,
    Rack2Workspace:class {constructor(source,fileName){this.source=source;this.fileName=fileName;}},
    confirmRack2Departure(_workspace,proceed){proceed();},
    activateRack2Workspace(candidate){$('#builder-view').candidate=candidate;},
    notify:(message,error)=>logs.push({message,error:!!error}),
    rewriteRack2Metadata:(bytes,updates)=>{writes.push({byte:bytes[0],updates});return Uint8Array.of(bytes[0],42);},
    downloadRack2Copy:(name,bytes)=>downloads.push({name,byte:bytes[0]}),
    copyRack2Name:name=>name+'-COPIE.rack2',
    readRack2Project:bytes=>{
      if(bytes[0]===99)throw Error('Fichier invalide');
      return {appVersion:'2026.1',chains:[{id:'c'+bytes[0],name:'Chain'+bytes[0],
        color:'#6574d8',inputFormat:'mono',outputFormat:'mono',plugins:[],inputs:[],outputs:[]}],
        pluginCount:0,inputCount:1,outputCount:1,totalConnections:0,warnings:[]};
    }};
  runInNewContext(`let rack2Native=null;\n${editor}\n${opener}\nglobalThis.current=()=>rack2Native;`,env);
  const open=file=>{
    const target={files:file?[file]:[],value:'ready'};
    const output=$('#open-rack2-file').onchange({target});
    assert.equal(target.value,'');return output;
  };
  const edit=()=>$('#edit-rack2-native').onclick();
  const save=()=>$('#rack2-native-download').onclick();
  return {$,open,edit,save,writes,downloads,logs,get current(){return env.current();}};
}

const opened=async(f,name='avant.rack2',byte=1)=>{
  const p=pending(name,byte),task=f.open(p.file);p.resolve();await task;return p;
};

test('25: current metadata editor can export its own validated source',async()=>{
  const f=fixture();await opened(f);f.edit();
  assert.equal(f.$('#rack2-native-dialog').open,true);
  f.$('#rack2-native-rows').children[0].querySelector('.rack2-native-name').value='Nouveau nom';
  f.save();assert.equal(f.writes.length,1);assert.equal(f.writes[0].byte,1);
  assert.equal(f.writes[0].updates[0].name,'Nouveau nom');
  assert.equal(f.downloads[0].byte,1);
});
test('25: newer pending selection closes metadata editor immediately',async()=>{
  const f=fixture();await opened(f);f.edit();
  const next=pending('autre.rack2',2);const task=f.open(next.file);
  assert.equal(f.$('#rack2-native-dialog').open,false);
  f.save();assert.equal(f.downloads.length,0);assert.equal(f.writes.length,0);
  next.resolve();await task;
});
test('25: old form cannot write another successfully imported source',async()=>{
  const f=fixture();await opened(f);f.edit();
  await opened(f,'autre.rack2',2);f.save();
  assert.equal(f.downloads.length,0);assert.equal(f.writes.length,0);
  assert.ok(f.logs.some(x=>x.error && /périmée/.test(x.message)));
});
test('25: failed replacement cannot resuscitate old editor',async()=>{
  const f=fixture();await opened(f);f.edit();
  const invalid=pending('erreur.rack2',99);const task=f.open(invalid.file);
  invalid.resolve();await task;f.save();
  assert.equal(f.current,null);assert.equal(f.downloads.length,0);
});
test('25: canceling metadata editor disables a stale programmatic export',async()=>{
  const f=fixture();await opened(f);f.edit();
  f.$('#rack2-native-cancel').onclick();assert.equal(f.$('#rack2-native-dialog').open,false);
  f.save();assert.equal(f.downloads.length,0);
});
test('25: file picker cancellation preserves the active editor',async()=>{
  const f=fixture();await opened(f);f.edit();await f.open(null);
  assert.equal(f.$('#rack2-native-dialog').open,true);
  f.save();assert.equal(f.downloads.length,1);
});
test('25: same filename with changed bytes requires a fresh metadata editor',async()=>{
  const f=fixture();await opened(f,'same.rack2',1);f.edit();
  await opened(f,'same.rack2',2);
  f.save();assert.equal(f.downloads.length,0);
  f.edit();f.save();assert.equal(f.downloads.length,1);assert.equal(f.downloads[0].byte,2);
});
test('25: no metadata export without opening the editor',async()=>{
  const f=fixture();await opened(f);f.save();
  assert.equal(f.downloads.length,0);assert.equal(f.writes.length,0);
});
test('25: older delayed selection cannot restore an editor after newer selection',async()=>{
  const f=fixture();await opened(f);f.edit();
  const a=pending('attente.rack2',2),b=pending('dernier.rack2',3);
  const ta=f.open(a.file),tb=f.open(b.file);
  b.resolve();await tb;a.resolve();await ta;
  f.save();assert.equal(f.downloads.length,0);
  f.edit();f.save();assert.equal(f.writes.length,1);assert.equal(f.writes[0].byte,3);
});
test('25: invalid replacement extension also invalidates previous metadata editing',async()=>{
  const f=fixture();await opened(f);f.edit();
  await f.open({name:'invalide.txt',size:128,arrayBuffer:()=>{throw Error('should not read');}});
  assert.equal(f.$('#rack2-native-dialog').open,false);
  f.save();assert.equal(f.writes.length,0);
});
