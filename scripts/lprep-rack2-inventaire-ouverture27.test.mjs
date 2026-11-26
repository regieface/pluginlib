import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const start=app.indexOf('// INVENTAIRE-OUVERTURE-27 :');
const fallback=app.indexOf("$('#local-installations-file').onchange = async event => {");
const end=app.indexOf('// Un précédent inventaire valide est repris sans réimport après redémarrage.',fallback);
assert.ok(fallback>0&&end>fallback);
const code=app.slice(start>=0&&start<fallback?start:fallback,end);

function delayed(name,content,size=32){
  let resolve,reject;
  const promise=new Promise((ok,fail)=>{resolve=ok;reject=fail;});
  return {file:{name,size,text:()=>promise},resolve:()=>resolve(JSON.stringify({id:content})),
    resolveRaw:value=>resolve(value),reject:()=>reject(Error('Lecture impossible'))};
}
function fixture(){
  const nodes=new Map(),commits=[],renderings=[];
  function $(id){
    if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',disabled:true,onchange:null});
    return nodes.get(id);
  }
  const storage={raw:'initial',getItem(){return this.raw;},setItem(_key,value){this.raw=value;}};
  let state={links:[{key:'original'}],inventory:{id:'initial'}};
  const env={$,storage,PERSONAL_INSTALLATIONS_KEY:'lprep.personal-installations.v1',
    personalLibraryState:state,personalLibraryLoadError:null,selectedInstallationBundle:{id:'old'},
    localLinkPanel:{hidden:false},
    validateLocalInstallationsExport:value=>{
      if(!value||typeof value.id!=='string')throw Error('Inventaire invalide');
      return value;
    },
    replacePersonalInstallationsScan:(previous,report)=>({...previous,inventory:report}),
    commitPersonalLibrary:next=>{
      commits.push(next.inventory.id);env.personalLibraryState=next;
      storage.setItem('lprep.personal-installations.v1',JSON.stringify(next));
    },
    refreshInstallationReview:()=>renderings.push('scan'),
    renderLibrary:()=>renderings.push('library')};
  runInNewContext(code,env);
  const open=file=>{
    const target={files:file?[file]:[],value:'selected'};
    return {target,result:$('#local-installations-file').onchange({target})};
  };
  return {open,$,storage,env,commits,renderings,
    localEdit:()=>{env.personalLibraryState={links:[{key:'changed'}],inventory:{id:'new'}};},
    externalEdit:()=>{storage.raw='modification externe';}};
}

test('27: latest scanned inventory wins when asynchronous reads finish in reverse order',async()=>{
  const f=fixture(),old=delayed('a.json','OLD'),latest=delayed('b.json','NEW');
  const a=f.open(old.file),b=f.open(latest.file);
  latest.resolve();await b.result;old.resolve();await a.result;
  assert.deepEqual(f.commits,['NEW']);
  assert.equal(f.env.personalLibraryState.inventory.id,'NEW');
});
test('27: delayed older read error cannot replace successful status',async()=>{
  const f=fixture(),old=delayed('a.json','OLD'),latest=delayed('b.json','NEW');
  const a=f.open(old.file),b=f.open(latest.file);
  latest.resolve();await b.result;old.reject();await a.result;
  assert.deepEqual(f.commits,['NEW']);
  assert.equal(f.$('#local-installations-status').textContent,'');
});
test('27: latest invalid inventory blocks earlier valid pending import',async()=>{
  const f=fixture(),old=delayed('a.json','OLD'),latest=delayed('b.json','NEW');
  const a=f.open(old.file),b=f.open(latest.file);
  latest.resolveRaw('{bad');await b.result;old.resolve();await a.result;
  assert.deepEqual(f.commits,[]);
  assert.match(f.$('#local-installations-status').textContent,/Import refusé/);
});
test('27: local association changes during reading prevent inventory import',async()=>{
  const f=fixture(),item=delayed('scan.json','NEW');const task=f.open(item.file);
  f.localEdit();item.resolve();await task.result;
  assert.deepEqual(f.commits,[]);
  assert.match(f.$('#local-installations-status').textContent,/bibliothèque locale a changé/);
});
test('27: changes from another tab prevent overwriting shared storage',async()=>{
  const f=fixture(),item=delayed('scan.json','NEW');const task=f.open(item.file);
  f.externalEdit();item.resolve();await task.result;
  assert.deepEqual(f.commits,[]);
  assert.equal(f.storage.raw,'modification externe');
});
test('27: stable valid import merges existing associations and refreshes interface',async()=>{
  const f=fixture(),item=delayed('scan.json','NEW');const task=f.open(item.file);
  item.resolve();await task.result;
  assert.deepEqual(f.commits,['NEW']);
  assert.equal(f.env.personalLibraryState.links[0].key,'original');
  assert.deepEqual(f.renderings,['scan','library']);
  assert.equal(f.$('#local-installations-search').disabled,false);
  assert.equal(f.$('#local-installations-format').disabled,false);
});
test('27: cancelled picker does not cancel pending scan',async()=>{
  const f=fixture(),item=delayed('scan.json','NEW');const task=f.open(item.file);
  await f.open(null).result;item.resolve();await task.result;
  assert.deepEqual(f.commits,['NEW']);
});
test('27: file input resets synchronously so same path may be selected again',async()=>{
  const f=fixture(),item=delayed('scan.json','NEW');const task=f.open(item.file);
  assert.equal(task.target.value,'');item.resolve();await task.result;
});
test('27: newer import of same filename invalidates older one',async()=>{
  const f=fixture(),old=delayed('scan.json','OLD'),latest=delayed('scan.json','NEW');
  const a=f.open(old.file),b=f.open(latest.file);
  latest.resolve();await b.result;old.resolve();await a.result;
  assert.deepEqual(f.commits,['NEW']);
});
test('27: oversized file is refused before file.text is invoked',async()=>{
  const f=fixture();let called=false;
  await f.open({name:'scan.json',size:21*1024*1024,text(){called=true;return Promise.resolve('{}');}}).result;
  assert.equal(called,false);assert.deepEqual(f.commits,[]);
  assert.match(f.$('#local-installations-status').textContent,/20 Mo maximum/);
});
test('27: stale validation failure is not shown after newer success',async()=>{
  const f=fixture(),old=delayed('a.json','OLD'),latest=delayed('b.json','NEW');
  const a=f.open(old.file),b=f.open(latest.file);
  latest.resolve();await b.result;old.resolveRaw('{bad');await a.result;
  assert.equal(f.$('#local-installations-status').textContent,'');
});
test('27: storage read failure prevents any library modification',async()=>{
  const f=fixture(),item=delayed('scan.json','NEW');
  f.storage.getItem=()=>{throw Error('Stockage inaccessible');};
  const task=f.open(item.file);item.resolve();await task.result;
  assert.deepEqual(f.commits,[]);
  assert.match(f.$('#local-installations-status').textContent,/Stockage inaccessible/);
});
test('27: invalid payload does not replace saved associations or inventory',async()=>{
  const f=fixture(),item=delayed('scan.json','NEW');const task=f.open(item.file);
  item.resolveRaw('{"missing":true}');await task.result;
  assert.deepEqual(f.commits,[]);
  assert.equal(f.env.personalLibraryState.inventory.id,'initial');
  assert.match(f.$('#local-installations-status').textContent,/Inventaire invalide/);
});
