import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const start=app.indexOf("$('#open-project').onclick = () => $('#open-file').click();");
const marker=app.indexOf('// PROJET-OUVERTURE-26:');
const end=app.indexOf("const fullLibrary = $('#full-library-view');",start);
assert.ok(start>0 && end>start);
const code=app.slice(marker>0 && marker<start?marker:start,end);

function pendingFile(name,content){
  let resolve,reject;
  const promise=new Promise((ok,fail)=>{resolve=ok;reject=fail;});
  return {file:{name,text:()=>promise},resolve:()=>resolve(content),
    reject:()=>reject(Error('Lecture impossible : '+name))};
}
function fixture(){
  const nodes=new Map(),imports=[],notifications=[],notices=[],remembered=[];
  function $(id){
    if(!nodes.has(id))nodes.set(id,{open:false,value:'',onclick:null,onchange:null,click(){this.clicked=(this.clicked||0)+1;}});
    return nodes.get(id);
  }
  let ask=()=>true;
  const service={history:{revisionId:'r0'}};
  const controller={service,importJSON(source,options={}){
    imports.push({source,replaceCurrent:!!options.replaceCurrent});
    if(source==='SAME' && !options.replaceCurrent) return {status:'confirmation-required'};
    controller.service={history:{revisionId:'open-'+imports.length}};
    return {status:'opened'};
  }};
  const env={controller,$,showJsonWorkspace:()=>{},notify:(message,error)=>notifications.push({message,error}),
    resultNotice:(result,message)=>notices.push({status:result.status,message}),
    rememberRevision:value=>remembered.push(value),
    confirm:message=>ask(message)};
  runInNewContext('let rack2Workspace=null;let selectedChainId="KICK";\n'+code+
    '\nglobalThis.setWorkspace=value=>{rack2Workspace=value;};',env);
  const open=file=>{
    const event={target:{files:file?[file]:[],value:'selected'}};
    const result=$('#open-file').onchange(event);
    return result;
  };
  return {open,controller,imports,notifications,notices,remembered,$,
    setAsk:fn=>{ask=fn;},setWorkspace:value=>env.setWorkspace(value)};
}

test('26: newer import finishes first, old import cannot replace it',async()=>{
  const f=fixture(),a=pendingFile('ancien.json','OLD'),b=pendingFile('nouveau.json','NEW');
  const ta=f.open(a.file),tb=f.open(b.file);
  b.resolve();await tb;a.resolve();await ta;
  assert.deepEqual(f.imports.map(i=>i.source),['NEW']);
  assert.equal(f.notices.length,1);
});
test('26: delayed older read error does not overwrite successful import notification',async()=>{
  const f=fixture(),a=pendingFile('a.json','OLD'),b=pendingFile('b.json','NEW');
  const ta=f.open(a.file),tb=f.open(b.file);
  b.resolve();await tb;a.reject();await ta;
  assert.deepEqual(f.imports.map(i=>i.source),['NEW']);
  assert.equal(f.notifications.length,0);
});
test('26: delayed old success does not override newer invalid JSON',async()=>{
  const f=fixture(),a=pendingFile('a.json','OLD'),b=pendingFile('b.json','BROKEN');
  f.controller.importJSON=source=>{
    if(source==='BROKEN') throw Error('JSON invalide');
    f.imports.push({source});return {status:'opened'};
  };
  const ta=f.open(a.file),tb=f.open(b.file);
  b.resolve();await tb;a.resolve();await ta;
  assert.equal(f.imports.length,0);
  assert.equal(f.notifications.length,1);
  assert.match(f.notifications[0].message,/JSON invalide/);
});
test('26: project revision changed while reading prevents import',async()=>{
  const f=fixture(),a=pendingFile('new.json','NEW');
  const task=f.open(a.file);
  f.controller.service.history.revisionId='r1';
  a.resolve();await task;
  assert.equal(f.imports.length,0);
  assert.match(f.notifications[0].message,/projet a changé/);
});
test('26: project service replaced while reading prevents import',async()=>{
  const f=fixture(),a=pendingFile('new.json','NEW');
  const task=f.open(a.file);
  f.controller.service={history:{revisionId:'r0'}};
  a.resolve();await task;
  assert.equal(f.imports.length,0);
});
test('26: native rack2 workspace opened while reading prevents JSON import',async()=>{
  const f=fixture(),a=pendingFile('new.json','NEW');
  const task=f.open(a.file);f.setWorkspace({native:true});
  a.resolve();await task;
  assert.equal(f.imports.length,0);
  assert.match(f.notifications[0].message,/import annulé/);
});
test('26: confirmation changing project revision prevents replaceCurrent',async()=>{
  const f=fixture(),a=pendingFile('same.json','SAME');
  f.setAsk(()=>{f.controller.service.history.revisionId='r1';return true;});
  const task=f.open(a.file);a.resolve();await task;
  assert.equal(f.imports.length,1);
  assert.equal(f.imports[0].replaceCurrent,false);
  assert.match(f.notifications[0].message,/confirmation/);
});
test('26: confirmation refused preserves project without replacing',async()=>{
  const f=fixture(),a=pendingFile('same.json','SAME');
  f.setAsk(()=>false);
  const task=f.open(a.file);a.resolve();await task;
  assert.equal(f.imports.length,1);
  assert.equal(f.notices.length,0);
  assert.equal(f.notifications.length,0);
});
test('26: confirmation accepted replaces same project and clears UI correctly',async()=>{
  const f=fixture(),a=pendingFile('same.json','SAME');
  const task=f.open(a.file);a.resolve();await task;
  assert.deepEqual(f.imports.map(i=>i.replaceCurrent),[false,true]);
  assert.equal(f.notices.length,1);
  assert.deepEqual(f.remembered,[null]);
  assert.equal(f.$('.project-menu').open,false);
});
test('26: cancelled file picker does not invalidate pending import',async()=>{
  const f=fixture(),a=pendingFile('a.json','OK');
  const task=f.open(a.file);await f.open(null);a.resolve();await task;
  assert.deepEqual(f.imports.map(i=>i.source),['OK']);
});
test('26: selecting same file twice during pending read uses only newest selection',async()=>{
  const f=fixture(),a=pendingFile('same.json','A'),b=pendingFile('same.json','B');
  const ta=f.open(a.file),tb=f.open(b.file);
  b.resolve();await tb;a.resolve();await ta;
  assert.deepEqual(f.imports.map(i=>i.source),['B']);
});
test('26: file input is reset synchronously, even while reading',async()=>{
  const f=fixture(),a=pendingFile('same.json','OK');
  const target={files:[a.file],value:'selected'};
  const task=f.$('#open-file').onchange({target});
  assert.equal(target.value,'');
  a.resolve();await task;
});
test('26: opening JSON file command still invokes picker',()=>{
  const f=fixture();f.$('#open-project').onclick();
  assert.equal(f.$('#open-file').clicked,1);
});
