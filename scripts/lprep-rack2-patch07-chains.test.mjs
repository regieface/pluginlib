/** PATCH-07 regressions. The compact fixture is wholly SYNTHETIC: one empty
 * mono Chain, its snapshot, empty Patch groups, WireView and generic hardware.
 * No real show/session or user .rack2 file is distributed with this test.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {rewriteRack2EmptyMonoChain} from '../lprep/lprep-rack2-patch-chains.mjs';
import {Rack2Workspace} from '../lprep/lprep-rack2-workspace.mjs';
import {readRack2Project} from '../lprep/lprep-rack2-reader.mjs';
const fixture = () => new Uint8Array(inflateSync(Buffer.from('eJztVc1y0zAQXtlJZwoc4A14gk5pZrgywS2lM02aIZ3yc1OsdbLU1Rr9NKQXXpSH4BEYyZabtDcuXOqLdz/tt1rtfrbO6RZnhiu0ls3M8Hcs3QeqEUS25V2hscQaxFAIAJBN0yPPhkeHR28P3hwcghiMvSKekKKP0qi1NAggxNmFwlsqwzYNGkdoQWSf8Icng+pMN97ZkPg1ACT0wrttGIqVJG1Dsmil9xXh+sIoNCEwxIk84nN0jvTSgnge/fFxsTTsmxQWwYJr9iYcoKqqajQqR3CMtdxMWGEKnEjtZd3CFsT+ALonZoi1F+y1S42JcFv8Y3ySKO+9LVhXtASRD4v7xZb4YHVOCrt6u4Rh/7H/ueNPvMNxVWHpbNwChMjjBMs42NSQgrWTpEPDMi1vEMTe8PJkfgmkQOzvvepOJ7KmZzrpQhhquahRgRDZYtNIa6Odk+U6Bohcxtn71qFQxGkcVWran3ccz/cQhRtSBCILr0QP9uXK+HiMQfCKldQaawsAN6yoIjQWRN7bJ319uTNS24ZtP8Wy5YYUyx6Ea9zcsUYQ+TVuvrHGrRS+adBM2cXoXwBQ8/oeiPSKahf6KFpjiwx921ttduOf1X4ZRdy6cy0bu2J3TtYBwGnNC1knsFfytuZftKLbmdSTvJ/k/d/lHf/6M+nKVVArp393plnhrly7UgPY7RMui3+gvgSAz2Qw3ACBOWWF8VtJ4DTKPJ8+yvNlxvFe+Q0AXzv7Liz8Bcct3So=', 'base64')));

const id = 'a100000000000001';
test('PATCH07: fixture propre, ajout mono identifié, aucun changement de la source',()=>{
 const original=fixture(),copy=original.slice(),b=readRack2Project(original);
 const next=rewriteRack2EmptyMonoChain(original,{kind:'add',name:'TEST ♥',id});
 const a=readRack2Project(next);
 assert.equal(a.chains.length,b.chains.length+1);
 assert.deepEqual(a.connections,b.connections);
 assert.equal(a.pluginCount,b.pluginCount);
 const added=a.chains.find(c=>c.id===id);
 assert.ok(added);assert.equal(added.name,'TEST ♥');
 assert.equal(added.inputFormat,'mono'); assert.equal(added.outputFormat,'mono');
 assert.equal(added.plugins.length,0);assert.equal(added.order,1);
 assert.deepEqual(original,copy);
 assert.deepEqual(rewriteRack2EmptyMonoChain(next,{kind:'remove',id}),original);
});
test('PATCH07: workspace ajoute, renomme, recolore, exporte, supprime en préservant édition antérieure',()=>{
 const original=fixture(),ws=new Rack2Workspace(original,'GENERIC.rack2');
 const base=ws.chains[0];
 ws.rename(base.id,'ORIGINALE RENOMMÉE');
 const createdId=ws.addEmptyMonoChain('NOUVELLE');
 assert.equal(ws.dirty,true);
 assert.equal(ws.chains.length,2);
 assert.ok(ws.canRemoveEmptyMonoChain(createdId));
 assert.equal(ws.canRemoveEmptyMonoChain(base.id),false);
 ws.rename(createdId,'NOUVELLE 2');ws.recolor(createdId,'#20a3e0');
 let exported=readRack2Project(ws.toRack2Copy());
 assert.deepEqual(exported.chains.map(c=>c.name),['ORIGINALE RENOMMÉE','NOUVELLE 2']);
 assert.equal(exported.chains[1].color,'#20a3e0');
 assert.equal(ws.removeEmptyMonoChain(createdId),true);
 exported=readRack2Project(ws.toRack2Copy());
 assert.equal(exported.chains.length,1);
 assert.equal(exported.chains[0].name,'ORIGINALE RENOMMÉE');
 assert.equal(ws.dirty,true);
 ws.reset();
 assert.equal(ws.dirty,false);
 assert.deepEqual(ws.toRack2Copy(),original);
});
test('PATCH07: ajout répétable puis suppression dernier entré seulement',()=>{
 const original=fixture(),ws=new Rack2Workspace(original,'GENERIC.rack2');
 const first=ws.addEmptyMonoChain('ONE'),second=ws.addEmptyMonoChain('TWO');
 assert.equal(ws.chains.length,3);
 assert.equal(ws.canRemoveEmptyMonoChain(first),false);
 assert.equal(ws.canRemoveEmptyMonoChain(second),true);
 assert.throws(()=>ws.removeEmptyMonoChain(first),/dernière/);
 ws.removeEmptyMonoChain(second);ws.removeEmptyMonoChain(first);
 assert.deepEqual(ws.toRack2Copy(),original);
 assert.equal(ws.dirty,false);
});
test('PATCH07: refus atomique nom invalide et ID ambigu',()=>{
 const original=fixture(),ws=new Rack2Workspace(original,'GENERIC.rack2');
 const before=ws.toRack2Copy();
 for(const name of ['','  ','MAUVAIS\u0000NOM','x'.repeat(200)])
   assert.throws(()=>ws.addEmptyMonoChain(name),/invalide|vide|long/);
 assert.throws(()=>rewriteRack2EmptyMonoChain(original,{kind:'add',name:'Test',id:'1100000000000000'}),/utilisé/);
 assert.throws(()=>rewriteRack2EmptyMonoChain(original,{kind:'add',name:'Test',id:'azzzzzzzzzzzzzzz'}),/invalide|incorrect/);
 assert.deepEqual(ws.toRack2Copy(),before);
 assert.equal(ws.dirty,false);
});
test('PATCH07: suppression non documentée ou chaîne non trouvée refusée',()=>{
 const original=fixture(),ws=new Rack2Workspace(original,'GENERIC.rack2');
 assert.throws(()=>ws.removeEmptyMonoChain('ffffffffffffffff'),/dernière/);
 assert.throws(()=>rewriteRack2EmptyMonoChain(original,{kind:'remove',id:'ffffffffffffffff'}),/utilisée|non vide/);
 assert.deepEqual(ws.toRack2Copy(),original);
});
test('PATCH07: mutations de la copie de retour et entrée source ne contaminent pas workspace',()=>{
 const original=fixture(),ws=new Rack2Workspace(original,'GENERIC.rack2');
 const id=ws.addEmptyMonoChain('NOUVELLE');
 const copy=ws.toRack2Copy();copy[0]=0;original[0]=0;
 assert.equal(ws.chains.length,2);
 assert.equal(readRack2Project(ws.toRack2Copy()).chains[1].id,id);
 ws.reset();assert.equal(ws.chains.length,1);assert.equal(ws.dirty,false);
});
test('PATCH07: les fonctions UI gardent confirmation et export copie; jamais suppression aveugle',()=>{
 const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
 const html=readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
 assert.match(html,/rack2-workspace-add-mono/);
 assert.match(app,/rack2Workspace\.addEmptyMonoChain/);
 assert.match(app,/rack2Workspace\.canRemoveEmptyMonoChain/);
 assert.match(app,/if \(!confirm\(`Supprimer la chaîne mono vide/);
 assert.match(app,/resetChainSelection\(id\)/);
 assert.match(app,/downloadRack2Copy\(copyRack2Name/);
});
