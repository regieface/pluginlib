import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {createRack2VisualLinks, previewDocumentedRack2Illustration} from '../lprep/lprep-rack2-visual-links.mjs';

const F6={typeId:'AudioUnit-F6-RTA (m)-f8604374-5b426b63',name:'F6-RTA (m)',format:'AU'};
const F6S={typeId:'AudioUnit-F6-RTA (s)-29d572e-5b426b7d',name:'F6-RTA (s)',format:'AU'};
const RC={typeId:'AudioUnit-RCompressor (m)-371320d3-5f547263',name:'RCompressor (m)',format:'AU'};
const VF={typeId:'AudioUnit-ValhallaFreqEcho-b335815f-48404a7e',name:'ValhallaFreqEcho',format:'AU'};
const product=(id,name,vendor,image=`/images/${id}.png`)=>({id,name,vendor,image});
const F6P=product('waves-f6','F6 Floating-Band Dynamic EQ','Waves');
const RCP=product('waves-rcomp','Renaissance Compressor','Waves');
const VFP=product('val-freq','ValhallaFreqEcho','Valhalla DSP');
const catalog=()=>new Map([F6P,RCP,VFP].map(p=>[p.id,p]));
const session=()=>({chains:[{id:'kick',plugins:[{...F6},{...RC},{...VF}]}]});
const ready=()=>{const links=createRack2VisualLinks(),workspace=session();links.begin(workspace);return {links,workspace};};

test('42: exact validated F6 mono AU identity retrieves single official Waves image',()=>{
 const {links,workspace}=ready();assert.equal(links.autoForTile(workspace,F6,catalog()),F6P);
 assert.deepEqual(links.list(workspace),[]);
});
test('42: F6 stereo documented identity supports the same official image',()=>{
 const {links,workspace}=ready();assert.equal(links.autoForTile(workspace,F6S,catalog()),F6P);
});
test('42: Renaissance Compressor AU is found via curated official title, not RCompressor fuzzy match',()=>{
 const {links,workspace}=ready();assert.equal(links.autoForTile(workspace,RC,catalog()),RCP);
});
test('42: attested ValhallaFreqEcho type gets original image if one matching official catalog card exists',()=>{
 const {links,workspace}=ready();assert.equal(links.autoForTile(workspace,VF,catalog()),VFP);
});
test('42: unknown native type cannot inherit image merely by matching visible plugin name',()=>{
 const {links,workspace}=ready();assert.equal(links.autoForTile(workspace,{...RC,typeId:'AudioUnit-RCompressor (m)-00000000-00000000'},catalog()),null);
});
test('42: altered AU native label blocks even a valid documented typeId',()=>{
 const {links,workspace}=ready();assert.equal(links.autoForTile(workspace,{...VF,name:'Different'},catalog()),null);
});
test('42: VST3 is never inferred from an AU type, even if the label matches',()=>{
 const {links,workspace}=ready();assert.equal(links.autoForTile(workspace,{...F6,format:'VST3'},catalog()),null);
});
test('42: a catalog entry from another manufacturer does not count',()=>{
 const fake=product('fake','Renaissance Compressor','Not Waves');
 const {links,workspace}=ready();assert.equal(links.autoForTile(workspace,RC,new Map([[fake.id,fake]])),null);
});
test('42: a different product title from the same manufacturer is not enough',()=>{
 const fake=product('fake','Renaissance Bass','Waves');
 const {links,workspace}=ready();assert.equal(links.autoForTile(workspace,RC,new Map([[fake.id,fake]])),null);
});
test('42: multiple matching official catalog entries block automatic image (no first-result guess)',()=>{
 const duplicate={...F6P,id:'duplicate'};
 const {links,workspace}=ready();const map=catalog();map.set(duplicate.id,duplicate);
 assert.equal(links.autoForTile(workspace,F6,map),null);
});
test('42: if matching official entry has no image, do not invent a thumbnail',()=>{
 const {links,workspace}=ready();assert.equal(links.autoForTile(workspace,F6,new Map([['f6',{...F6P,image:null}]])),null);
});
test('42: excluded, instrument or duplicate canonical product are disqualified',()=>{
 const {links,workspace}=ready();for (const change of [{exclude:true},{recordType:'instrument'},{duplicateOf:'other'}]) {
   assert.equal(links.autoForTile(workspace,F6,new Map([['f6',{...F6P,...change}]])),null);
 }
});
test('42: images require matching active workspace object',()=>{
 const {links,workspace}=ready();assert.equal(links.autoForTile({...workspace},F6,catalog()),null);
 links.end();assert.equal(links.autoForTile(workspace,F6,catalog()),null);
});
test('42: auto preview does not mutate session, persistence or grant plugin permissions',()=>{
 const {links,workspace}=ready();const before=structuredClone(workspace);const c=catalog();
 assert.equal(links.autoForTile(workspace,F6,c),F6P);
 assert.deepEqual(workspace,before);assert.deepEqual(links.list(workspace),[]);
 assert.equal(F6P.nativeWriteAuthorized,undefined);
});
test('42: confirmed manual illustration remains higher priority, even if auto candidate exists',()=>{
 const {links,workspace}=ready();const alternate=product('my-cover','Custom image','Waves');
 const m=catalog();m.set(alternate.id,alternate);
 const v={typeId:F6.typeId,name:F6.name,hostFormat:'AU',declaredBusVariant:'mono',identityStatus:'exemple-documente',instances:[{id:'1'}]};
 links.confirm(workspace,{variants:[v]},{plugins:[...m.values()]},F6.typeId,alternate.id);
 assert.equal(links.hasLink(workspace,F6),true);
 assert.equal(links.forTile(workspace,F6,m),alternate);
 assert.equal(links.autoForTile(workspace,F6,m),F6P);
});
test('42: UI integrates manual-first then documented auto only as display, maintaining read-only click',()=>{
 const src=readFileSync(fileURLToPath(new URL('../lprep/app.mjs',import.meta.url)),'utf8');
 const start=src.indexOf('function nativePluginTile(plugin) {');
 const stop=src.indexOf('\nfunction renderRack2Workspace()',start);
 assert.ok(start>=0&&stop>start);
 const code=src.slice(start,stop);
 const {links,workspace}=ready();let opened=null;const generated=[];
 const element=tag=>({tag,children:[],append(...nodes){this.children.push(...nodes);}});
 const ctx={rack2VisualPrefillTypeId:null,document:{createElement:element},rack2VisualLinks:links,rack2Workspace:workspace,
  catalogById:catalog(),thumbnails:{create(p){generated.push(p);return {tag:'img',product:p};}},
  nativeText:(tag,cls,text)=>({tag,text}),showRack2VariantInventory(){opened=ctx.rack2VisualPrefillTypeId;}};
 const draw=vm.runInNewContext(`${code}\nnativePluginTile`,ctx);
 const f6tile=draw(F6), rctile=draw(RC);
 assert.equal(f6tile.children[0].product,F6P);
 assert.equal(rctile.children[0].product,RCP);
 assert.match(f6tile.title,/proposée automatiquement/);
 f6tile.onclick();assert.equal(opened,F6.typeId);
 assert.ok(!('draggable' in f6tile));
});
test('42: catalog loading re-renders native constructor without modifying its session',()=>{
 const src=readFileSync(fileURLToPath(new URL('../lprep/app.mjs',import.meta.url)),'utf8');
 assert.match(src,/loadCatalog\(\)\.then\(data => \{[\s\S]*?catalogById = new Map\(data\.plugins\.map\(plugin => \[plugin\.id, plugin\]\)\);\s*renderChains\(\);/);
 assert.match(src,/function renderChains\(\) \{\s*if \(rack2Workspace\) \{ renderRack2Workspace\(\); return; \}/);
});
test('42: UI says automatic images are non-authorizing, retains manual controls and separate-copy export',()=>{
 const src=readFileSync(fileURLToPath(new URL('../lprep/app.mjs',import.meta.url)),'utf8');
 const html=readFileSync(fileURLToPath(new URL('../lprep/index.html',import.meta.url)),'utf8');
 assert.match(html,/identifiants AU déjà attestés/);
 assert.match(html,/Aucun fichier, licence ou droit d’insertion n’est modifié/);
 assert.match(src,/function saveRack2WorkspaceCopy\(\)/);
 assert.match(src,/rack2VisualLinks\.confirm\(/);
});
