import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRack2VisualLinks} from '../lprep/lprep-rack2-visual-links.mjs';
import vm from 'node:vm';

const native = {typeId:'AudioUnit-F6-RTA (m)-f8604374-5b426b63',name:'F6-RTA (m)',format:'AU'};
const variant = {typeId:native.typeId,name:native.name,hostFormat:'AU',
  declaredBusVariant:'mono',identityStatus:'exemple-documente',instances:[{id:'1'}]};
const product = {id:'waves-f6',name:'Waves F6',vendor:'Waves',image:'/images/waves-f6.webp'};
const catalog = {plugins:[product,{id:'other-f6',name:'Waves F6',image:'/images/other.webp'}]};
const inventory = {variants:[variant]};
const createWorkspace = () => ({chains:[{id:'chain1',plugins:[{...native}]}]});
const state = () => {const links=createRack2VisualLinks(),workspace=createWorkspace();links.begin(workspace);
  return {links,workspace};};
const map = new Map(catalog.plugins.map(p=>[p.id,p]));

// Aucune recherche par nom/alias : la sélection explicite est obligatoire.
test('41: no thumbnail is deduced from matching product names',()=>{
  const {links,workspace}=state();
  assert.equal(links.forTile(workspace,native,map),null);
  assert.deepEqual(links.list(workspace),[]);
});
test('41: explicit user choice associates only the exact native type',()=>{
  const {links,workspace}=state();
  links.confirm(workspace,inventory,catalog,native.typeId,product.id);
  assert.equal(links.forTile(workspace,native,map),product);
  assert.equal(links.forTile(workspace,{...native,typeId:'another-native-AU-id'},map),null);
  assert.equal(links.forTile(workspace,{...native,name:'different variant'},map),null);
  assert.equal(links.forTile(workspace,{...native,format:'VST3'},map),null);
});
test('41: a selected catalog card has no effect on install/licence/write permissions',()=>{
  const {links,workspace}=state();
  const before=structuredClone(workspace);
  const selected=links.confirm(workspace,inventory,catalog,native.typeId,product.id);
  assert.deepEqual(workspace,before);
  assert.deepEqual(Object.keys(selected).sort(),[
    'confirmed','declaredBusVariant','hostFormat','nativeName','productId','typeId'].sort());
  assert.equal(selected.nativeWriteAuthorized,undefined);
});
test('41: visual links are scoped to the specific workspace object',()=>{
  const {links,workspace}=state();
  links.confirm(workspace,inventory,catalog,native.typeId,product.id);
  const newer=createWorkspace();
  assert.equal(links.forTile(newer,native,map),null);
  assert.deepEqual(links.list(newer),[]);
  assert.throws(()=>links.confirm(newer,inventory,catalog,native.typeId,product.id),/changé/);
});
test('41: opening another .rack2 clears previous visual choices',()=>{
  const {links,workspace}=state();
  links.confirm(workspace,inventory,catalog,native.typeId,product.id);
  const next=createWorkspace();links.begin(next);
  assert.equal(links.forTile(next,native,map),null);
  assert.equal(links.forTile(workspace,native,map),null);
});
test('41: leaving native mode clears all temporary visual choices',()=>{
  const {links,workspace}=state();
  links.confirm(workspace,inventory,catalog,native.typeId,product.id);
  links.end();
  assert.equal(links.forTile(workspace,native,map),null);
  assert.deepEqual(links.list(workspace),[]);
});
test('41: unknown native identity is refused rather than linked by name',()=>{
  const {links,workspace}=state();
  assert.throws(()=>links.confirm(workspace,inventory,catalog,'different-id',product.id),/absente/);
  assert.deepEqual(links.list(workspace),[]);
});
test('41: unknown catalog card is refused',()=>{
  const {links,workspace}=state();
  assert.throws(()=>links.confirm(workspace,inventory,catalog,native.typeId,'missing'),/absente/);
  assert.deepEqual(links.list(workspace),[]);
});
test('41: an excluded catalog entry is refused',()=>{
  const {links,workspace}=state();
  const blocked={plugins:[{...product,exclude:true}]};
  assert.throws(()=>links.confirm(workspace,inventory,blocked,native.typeId,product.id),/exclue|invalid|exclu/i);
  assert.deepEqual(links.list(workspace),[]);
});
test('41: unknown or contradictory AU variant cannot receive a visual association',()=>{
  const {links,workspace}=state();
  const bad={variants:[{...variant,identityStatus:'contradictoire'}]};
  assert.throws(()=>links.confirm(workspace,bad,catalog,native.typeId,product.id),/contradictoire|fiable|invalid|confirm/i);
  assert.deepEqual(links.list(workspace),[]);
});
test('41: catalog product without actual image continues using preservation placeholder',()=>{
  const {links,workspace}=state();
  const noImage={...product,image:null};
  const noArt={plugins:[noImage]};
  links.confirm(workspace,inventory,noArt,native.typeId,product.id);
  assert.equal(links.forTile(workspace,native,new Map([[product.id,noImage]])),null);
});
test('41: replacing explicit visual link changes only that one native variant',()=>{
  const {links,workspace}=state();
  links.confirm(workspace,inventory,catalog,native.typeId,product.id);
  links.confirm(workspace,inventory,catalog,native.typeId,'other-f6');
  assert.equal(links.forTile(workspace,native,map).id,'other-f6');
  assert.equal(links.list(workspace).length,1);
});
test('41: list() returns an isolated copy that cannot mutate permissions or links',()=>{
  const {links,workspace}=state();
  links.confirm(workspace,inventory,catalog,native.typeId,product.id);
  const exposed=links.list(workspace);exposed[0].productId='other-f6';exposed[0].nativeName='fake';
  assert.equal(links.forTile(workspace,native,map),product);
});
test('41: an unknown AU needs an explicit link, with native bytes untouched',()=>{
  const src=readFileSync(fileURLToPath(new URL('../lprep/app.mjs',import.meta.url)),'utf8');
  const start=src.indexOf('function nativePluginTile(plugin) {');
  const stop=src.indexOf('\nfunction renderRack2Workspace()',start);
  assert.ok(start>=0 && stop>start);
  const code=src.slice(start,stop);
  const {links,workspace}=state();
  let opened=null;
  const created=[];
  const element=tag=>({tag,children:[],append(...items){this.children.push(...items);}});
  const thumbnails={create(p){created.push(p);return {tag:'art',product:p}}};
  const ctx={rack2VisualPrefillTypeId:null,document:{createElement:element},rack2VisualLinks:links,rack2Workspace:workspace,catalogById:map,
    thumbnails,nativeText:(tag,cls,text)=>({tag,text}),showRack2VariantInventory:()=>{opened=ctx.rack2VisualPrefillTypeId}};
  const draw=vm.runInNewContext(`${code}\nnativePluginTile`,ctx);
  const unknown={...native,typeId:'AudioUnit-unknown-00000000-00000000'};
  const first=draw(unknown);
  assert.equal(created.length,0);
  assert.equal(first.children[0].className,'plugin-art');
  first.onclick();assert.equal(opened,unknown.typeId);
  opened=null;first.onkeydown({key:'Enter',preventDefault(){}});assert.equal(opened,unknown.typeId);
  links.confirm(workspace,inventory,catalog,native.typeId,product.id);
  const second=draw(native);
  assert.equal(created.length,1);
  assert.equal(created[0],product);
  assert.equal(second.children[0].product,product);
  assert.ok(!('draggable' in second));
});
test('41: the actual page exposes direct visual choices while preserving .rack2 export',()=>{
  const src=readFileSync(fileURLToPath(new URL('../lprep/app.mjs',import.meta.url)),'utf8');
  const html=readFileSync(fileURLToPath(new URL('../lprep/index.html',import.meta.url)),'utf8');
  assert.match(html,/<details class="rack2-variant-link-panel">/);
  assert.match(html,/Associer cette illustration à la variante/);
  assert.match(src,/rack2VisualLinks\.confirm\(currentWorkspace,inventory,catalog,variant\.typeId,product\.id\)/);
  assert.match(src,/rack2VisualLinks\.begin\(candidate\)/);
  assert.match(src,/rack2VisualLinks\.end\(\)/);
  assert.match(src,/function saveRack2WorkspaceCopy\(\)/);
});
