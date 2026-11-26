import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const start=app.indexOf('// PROJET-DEMO-30 :')>=0 ? app.indexOf('// PROJET-DEMO-30 :') :
  app.indexOf("$('#demo-project').onclick = async () => {");
const end=app.indexOf('const renameFields = [',start);
assert.ok(start>0 && end>start,'Gestionnaire de démo présent');
const snippet=app.slice(start,end);
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
function fixture({dirty=false}={}){
  const nodes=new Map(),pending=[],openCalls=[],messages=[],notices=[],views=[],renders=[];
  const $=id=>{if(!nodes.has(id))nodes.set(id,{open:true});return nodes.get(id);};
  let confirmFn=()=>true;
  const initialService={history:{revisionId:'r0'}};
  const controller={service:initialService,activeSessionId:'KICK',
    openDemo(project,options={}){
      openCalls.push({project,options});
      if(dirty && !options.replaceCurrent) return {status:'confirmation-required'};
      controller.service={history:{revisionId:'new-demo'}};
      return {status:'opened'};
    }};
  const env={controller,$,fetch:()=>{
    const item=deferred();pending.push(item);return item.promise;
  },prepareDemoProject:data=>({prepared:data}),
  notify:(message,error)=>messages.push({message,error}),
  resultNotice:(result,message)=>notices.push({status:result.status,message}),
  showView:view=>views.push(view),showJsonWorkspace:()=>views.push('builder'),render:()=>renders.push('render'),
  confirm:message=>confirmFn(message)};
  runInNewContext('let rack2Workspace=null;let selectedChainId="KICK";\n'+snippet+
    '\nglobalThis.__setWorkspace=value=>{rack2Workspace=value;};\n'+
    'globalThis.__getSelection=()=>selectedChainId;',env);
  const startDemo=()=>$('#demo-project').onclick();
  const respond=(index, {ok=true, json}={})=>{
    const response={ok,json:()=>json?.promise??Promise.resolve({name:`demo-${index}`})};
    pending[index].resolve(response);return response;
  };
  return {startDemo,respond,pending,controller,initialService,openCalls,messages,notices,views,renders,$,
    setConfirm(fn){confirmFn=fn;},setWorkspace(value){env.__setWorkspace(value);},selection(){return env.__getSelection();}};
}

test('30: newer demo request wins even if previous fetch completes later',async()=>{
  const f=fixture(),first=f.startDemo(),second=f.startDemo();
  f.respond(1);await second;f.respond(0);await first;
  assert.deepEqual(f.openCalls.map(x=>x.project.prepared.name),['demo-1']);
  assert.equal(f.notices.length,1);
});
test('30: an older fetch failure cannot overwrite the latest notification',async()=>{
  const f=fixture(),a=f.startDemo(),b=f.startDemo();
  f.respond(1);await b;f.pending[0].reject(Error('réseau ancien'));await a;
  assert.equal(f.messages.length,0);assert.equal(f.notices.length,1);
});
test('30: old successful fetch does not override newer fetch error',async()=>{
  const f=fixture(),a=f.startDemo(),b=f.startDemo();
  f.pending[1].reject(Error('réseau récent'));await b;f.respond(0);await a;
  assert.equal(f.openCalls.length,0);assert.equal(f.messages.length,1);
  assert.match(f.messages[0].message,/réseau récent/);
});
test('30: service changed while fetch pending cannot be overwritten',async()=>{
  const f=fixture(),task=f.startDemo();
  f.controller.service={history:{revisionId:'r0'}};f.respond(0);await task;
  assert.equal(f.openCalls.length,0);assert.match(f.messages[0].message,/Projet ou session modifiés/);
});
test('30: current project revision changed during fetch is protected',async()=>{
  const f=fixture(),task=f.startDemo();
  f.controller.service.history.revisionId='r1';f.respond(0);await task;
  assert.equal(f.openCalls.length,0);
});
test('30: active session changed while loading demo cannot be overwritten',async()=>{
  const f=fixture(),task=f.startDemo();
  f.controller.activeSessionId='BASS';f.respond(0);await task;
  assert.equal(f.openCalls.length,0);
});
test('30: native rack2 workspace blocks an in-flight demo',async()=>{
  const f=fixture(),task=f.startDemo();
  f.setWorkspace({native:true});f.respond(0);await task;
  assert.equal(f.openCalls.length,0);
});
test('30: fetch pending then response.json waiting respects newer demo',async()=>{
  const f=fixture(),data=deferred(),first=f.startDemo();
  f.respond(0,{json:data});await Promise.resolve();
  const second=f.startDemo();f.respond(1);await second;
  data.resolve({name:'old-json'});await first;
  assert.deepEqual(f.openCalls.map(x=>x.project.prepared.name),['demo-1']);
});
test('30: data read ends after a project edit: no demo',async()=>{
  const f=fixture(),data=deferred(),task=f.startDemo();
  f.respond(0,{json:data});await Promise.resolve();
  f.controller.service.history.revisionId='r2';data.resolve({name:'old-json'});await task;
  assert.equal(f.openCalls.length,0);
});
test('30: dirty project confirmation edits revision: refuse replacement',async()=>{
  const f=fixture({dirty:true}),task=f.startDemo();
  f.setConfirm(()=>{f.controller.service.history.revisionId='r9';return true;});
  f.respond(0);await task;
  assert.equal(f.openCalls.length,1);assert.equal(f.openCalls[0].options.replaceCurrent,undefined);
  assert.match(f.messages[0].message,/confirmation/);
});
test('30: dirty project refuses without confirmation, leaves project unchanged',async()=>{
  const f=fixture({dirty:true}),task=f.startDemo();
  f.setConfirm(()=>false);f.respond(0);await task;
  assert.equal(f.openCalls.length,1);assert.equal(f.notices.length,0);
  assert.equal(f.controller.service,f.initialService);
});
test('30: valid dirty project confirmation opens demo with explicit replacement',async()=>{
  const f=fixture({dirty:true}),task=f.startDemo();f.respond(0);await task;
  assert.equal(f.openCalls.length,2);
  assert.equal(f.openCalls[1].options.replaceCurrent,true);
  assert.equal(f.notices.length,1);
});
test('30: ordinary demo opens and resets UI once',async()=>{
  const f=fixture(),task=f.startDemo();f.respond(0);await task;
  assert.equal(f.openCalls.length,1);assert.equal(f.selection(),null);
  assert.equal(f.$('.project-menu').open,false);
  assert.equal(f.notices.length,1);
});
test('30: failed HTTP response does not mutate current project',async()=>{
  const f=fixture(),task=f.startDemo();f.respond(0,{ok:false});await task;
  assert.equal(f.openCalls.length,0);assert.match(f.messages[0].message,/indisponible/);
});
test('30: rejected latest fetch reports exactly one error',async()=>{
  const f=fixture(),task=f.startDemo();f.pending[0].reject(Error('réseau interrompu'));await task;
  assert.equal(f.openCalls.length,0);assert.equal(f.messages.length,1);
});
