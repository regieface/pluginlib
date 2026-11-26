/** PATCH-09 regression: native deletion of an empty intermediate chain.
 * Embedded fixtures are synthetic/anonymised and contain no original session.
 * Native rendering is never written over the source.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { Rack2Workspace } from '../lprep/lprep-rack2-workspace.mjs';
import { readRack2Project } from '../lprep/lprep-rack2-reader.mjs';
import { rewriteRack2EmptyChain } from '../lprep/lprep-rack2-patch-chains.mjs';
const fixture = () => new Uint8Array(inflateSync(Buffer.from('eJztVc1y0zAQXtlJZwoc4A14gk5pZrgywS2lM02aIZ3yc1OsdbLU1Rr9NKQXXpSH4BEYyZabtDcuXOqLdz/tt1rtfrbO6RZnhiu0ls3M8Hcs3QeqEUS25V2hscQaxFAIAJBN0yPPhkeHR28P3hwcghiMvSKekKKP0qi1NAggxNmFwlsqwzYNGkdoQWSf8Icng+pMN97ZkPg1ACT0wrttGIqVJG1Dsmil9xXh+sIoNCEwxIk84nN0jvTSgnge/fFxsTTsmxQWwYJr9iYcoKqqajQqR3CMtdxMWGEKnEjtZd3CFsT+ALonZoi1F+y1S42JcFv8Y3ySKO+9LVhXtASRD4v7xZb4YHVOCrt6u4Rh/7H/ueNPvMNxVWHpbNwChMjjBMs42NSQgrWTpEPDMi1vEMTe8PJkfgmkQOzvvepOJ7KmZzrpQhhquahRgRDZYtNIa6Odk+U6Bohcxtn71qFQxGkcVWran3ccz/cQhRtSBCILr0QP9uXK+HiMQfCKldQaawsAN6yoIjQWRN7bJ319uTNS24ZtP8Wy5YYUyx6Ea9zcsUYQ+TVuvrHGrRS+adBM2cXoXwBQ8/oeiPSKahf6KFpjiwx921ttduOf1X4ZRdy6cy0bu2J3TtYBwGnNC1knsFfytuZftKLbmdSTvJ/k/d/lHf/6M+nKVVArp393plnhrly7UgPY7RMui3+gvgSAz2Qw3ACBOWWF8VtJ4DTKPJ8+yvNlxvFe+Q0AXzv7Liz8Bcct3So=', 'base64')));
const routedFixture = () => new Uint8Array(inflateSync(Buffer.from('eNrtVUtu2zAQJS07QD+L5gY9QZDGQLeFq6RpgMg2aiP97GiJstnSpMpPHGfTi/YQPUKHI1H+dZGsuok2mnmaGT7OPJHX4paPjS65tdqA8Z3n7oOQnNDOlnfDjRVaEdqjlBDCqqpFnvfOTs/enrw5OSW0O/CF0JkoxEdmihUznBBKr0YFvxV5WKbixgluofgn/tMLw4srVXlnQ+HXUDiiI++2YZIumFA2FEMrvm8EX41MwU0IDHE0QXzCnRNqDvkv0B+cp3OjfRXDEEy11N6EDZTw9Pt5n5xzydaZLngMzJjyTNYwVHvWJc2DFZB7qr1ysTEI1+QP8SymvPc21aoUc+DbSzcf68S9rxNR8IZvUzCsP/B3O37mHR+UJYzL4hLQoQQnmONgY0OgsINSoWEdxZawz6Pe9GIyJaKA3R0dN7ujnarNdMyFMK7YTHKIop3ZumLWop0IqyUG0ITh7H3tiEDiEkcVm/bnncb97aNkCXqBJcMrpgd7ujAet9ENHrRAKS5BA2SpC1EK0B80qLUvWn6JM0zZStt2inmdG0rMW5D84Ot7rcBPwPoG1lYJX4FSh9ph9C8Ilnq1ATC9FNKFPtLa2EombdtrbTbjH0s/RxHX7kSxyi60uxbWAXYp9YzJCLZK3tb8y1p0O5N6kveTvP+7vPHUHzOXL0JvdTy7OwqktivXhmoAmwObVlrgnOu04UFKjaf7iTiBTXSniUb4MNhmOAQg/y929PHs6KPYHT+UXTBiI+nDG/kKkM9wb4b7MGSGlfHkiOAQf/rkkNGXscZb9jfYXxv7Pnz4C/vKGec=', 'base64')));
const equalBytes = (a,b) => assert.deepEqual(Buffer.from(a),Buffer.from(b));

test('PATCH09: supprimer la chaîne stéréo du milieu réindexe sans modifier autres chaînes et routes', () => {
  const original = routedFixture(), untouched = original.slice();
  const ws = new Rack2Workspace(original, 'COPIE.rack2');
  const a = ws.addEmptyChain('A-MONO', 'mono');
  const b = ws.addEmptyChain('B-STEREO', 'stereo');
  const c = ws.addEmptyChain('C-MONO-STEREO', 'mono-stereo');
  ws.setHardwareLaneConnections(a, 'output', 1, [7]);
  ws.setHardwareLaneConnections(c, 'output', 2, [8]);
  const before = readRack2Project(ws.toRack2Copy());
  assert.equal(ws.canRemoveEmptyChain(b), true);
  assert.equal(ws.canRemoveEmptyChain(a), false);
  ws.removeEmptyChain(b);
  const after = readRack2Project(ws.toRack2Copy());
  assert.deepEqual(after.chains.map(x => x.id), before.chains.filter(x => x.id !== b).map(x => x.id));
  assert.deepEqual(after.chains.map(x => x.order), [0,1,2]);
  assert.deepEqual(after.connections, before.connections);
  assert.equal(after.totalConnections, before.totalConnections);
  assert.equal(after.pluginCount, before.pluginCount);
  for (const chain of before.chains.filter(x => x.id !== b)) {
    const next = after.chains.find(x => x.id === chain.id);
    assert.deepEqual({ ...next, order: 0 }, { ...chain, order: 0 });
  }
  equalBytes(original, untouched);
  ws.reset(); equalBytes(ws.toRack2Copy(), original);
});

test('PATCH09: suppression non terminale du premier nouvel insert et préservation des autres formats',()=>{
  const ws = new Rack2Workspace(fixture(),'COPIE.rack2');
  const a = ws.addEmptyChain('PREMIERE','mono-stereo');
  const b = ws.addEmptyChain('SUIVANTE','stereo');
  const c = ws.addEmptyChain('DERNIERE','mono');
  const before = readRack2Project(ws.toRack2Copy());
  assert.equal(ws.canRemoveEmptyChain(a),true);
  ws.removeEmptyChain(a);
  const after = readRack2Project(ws.toRack2Copy());
  assert.deepEqual(after.chains.map(x=>x.id),before.chains.filter(x=>x.id!==a).map(x=>x.id));
  assert.deepEqual(after.chains.map(x=>x.order),[0,1,2]);
  assert.equal(after.chains.find(x=>x.id===b).inputFormat,'stereo');
  assert.equal(after.chains.find(x=>x.id===c).outputFormat,'mono');
});

test('PATCH09: une chaîne patchée au milieu reste protégée et aucune mutation partielle',()=>{
  const ws=new Rack2Workspace(routedFixture(),'COPIE.rack2');
  const a=ws.addEmptyChain('A','mono');
  ws.addEmptyChain('B','stereo');
  ws.setHardwareLaneConnections(a,'output',1,[7]);
  const before=ws.toRack2Copy();
  assert.equal(ws.canRemoveEmptyChain(a),false);
  assert.throws(()=>ws.removeEmptyChain(a),/vide et non patchée/);
  assert.throws(()=>rewriteRack2EmptyChain(before,{kind:'remove',id:a}),/non vide|utilisée/);
  equalBytes(before,ws.toRack2Copy());
});

test('PATCH09: identifiant inconnu et options additionnelles refusés sans mutation',()=>{
  const original=fixture(),before=original.slice();
  const ws=new Rack2Workspace(original,'COPIE.rack2');
  const id=ws.addEmptyChain('A','stereo'); ws.addEmptyChain('B','mono');
  const exported=ws.toRack2Copy();
  assert.throws(()=>rewriteRack2EmptyChain(exported,{kind:'remove',id:'ffffffffffffffff'}),/non vide|utilisée/);
  assert.throws(()=>rewriteRack2EmptyChain(exported,{kind:'remove',id,force:true}),/invalide/);
  equalBytes(original,before);
});

test('PATCH09: le bouton de suppression peut viser une chaîne intermédiaire sans perdre la confirmation',()=>{
  const workspace=readFileSync(new URL('../lprep/lprep-rack2-workspace.mjs',import.meta.url),'utf8');
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  assert.match(workspace,/this\.#chains\.find\(item => item\.id === id\)/);
  assert.match(app,/remove\.disabled = !rack2Workspace\.canRemoveEmptyChain\(chain\.id\)/);
  assert.match(app,/if \(!confirm\(`/);
  assert.match(app,/rack2Workspace\.removeEmptyChain\(chain\.id\)/);
});

test('PATCH09: suppression après déplacement visuel et plusieurs suppressions successives',()=>{
  const original=fixture(),ws=new Rack2Workspace(original,'COPIE.rack2');
  const a=ws.addEmptyChain('A','mono');
  const b=ws.addEmptyChain('B','stereo');
  const c=ws.addEmptyChain('C','mono-stereo');
  assert.equal(ws.moveBefore(c,a),true);
  assert.deepEqual(ws.chains.map(x=>x.name).slice(1),['C','A','B']);
  assert.equal(ws.canRemoveEmptyChain(a),true);
  ws.removeEmptyChain(a);
  assert.deepEqual(ws.chains.map(x=>x.name).slice(1),['C','B']);
  assert.deepEqual(ws.chains.map(x=>x.order),[0,1,2]);
  ws.removeEmptyChain(c);
  assert.deepEqual(ws.chains.map(x=>x.name).slice(1),['B']);
  ws.removeEmptyChain(b);
  equalBytes(ws.toRack2Copy(),original);
});

test('lot natif : aperçu en fin de copie, formats explicites et refus sans mutation', () => {
  const original = routedFixture(), untouched = original.slice();
  const ws = new Rack2Workspace(original,'COPIE.rack2');
  const prefix = ws.chains;
  const routes = ws.connections;
  const rows = [
    {name:'BASS',inputFormat:'mono',outputFormat:'stereo',color:'#b96120',role:'insert',dlNumber:null},
    {name:'OH',inputFormat:'stereo',outputFormat:'stereo',color:'#123456',role:'insert',dlNumber:null}
  ];
  assert.throws(()=>ws.previewEmptyChainBatch([rows[0],{...rows[1],outputFormat:'mono'}]),/Inserts vides/);
  equalBytes(ws.toRack2Copy(),untouched);
  const plan = ws.previewEmptyChainBatch(rows);
  assert.deepEqual(plan.rows.filter(row=>row.added).map(row=>row.name),['BASS','OH']);
  equalBytes(ws.toRack2Copy(),untouched);
  plan.apply();
  assert.deepEqual(ws.chains.slice(0,prefix.length),prefix);
  assert.deepEqual(ws.connections,routes);
  assert.deepEqual(ws.chains.slice(-2).map(chain=>[chain.inputFormat,chain.outputFormat,chain.color]),[
    ['mono','stereo','#b96120'], ['stereo','stereo','#123456']
  ]);
  assert.throws(()=>plan.apply(),/copie native a changé/);
  equalBytes(original,untouched);
});

test('lot Insert : ajout, aperçu de neuf voies, export et réimport sans toucher les routes existantes', () => {
  const original = routedFixture(), untouched = original.slice();
  const ws = new Rack2Workspace(original,'COPIE.rack2');
  const originalRoutes = ws.connections;
  const rows = [['mono','mono'],['stereo','stereo'],['mono','stereo']].map(([inputFormat,outputFormat], i) =>
    ({name:'Insert '+i,inputFormat,outputFormat,color:'#123456',role:'insert',dlNumber:null}));
  ws.previewEmptyChainBatch(rows).apply();
  const created = ws.chains.slice(-3);
  const before = ws.toRack2Copy();
  const edits = created.flatMap((chain,index) => ['input','output'].flatMap(direction =>
    Array.from({length:chain[direction+'Count']}, (_,offset) =>
      ({chainId:chain.id,direction,lane:offset+1,channel:direction==='input' ? 1 : 7+index*2+offset}))));
  assert.equal(edits.length,9);
  assert.throws(()=>ws.previewEmptyInsertHardwarePatch([...edits.slice(0,-1),{...edits.at(-1),lane:3}]),/Port/);
  assert.throws(()=>ws.previewEmptyInsertHardwarePatch([...edits,edits[0]]),/un choix par voie/);
  assert.throws(()=>ws.previewEmptyInsertHardwarePatch([{...edits[0],direction:'output',channel:32}]),/reservees/);
  const plan = ws.previewEmptyInsertHardwarePatch(edits);
  assert.equal(plan.connections.length,originalRoutes.length+9);
  equalBytes(ws.toRack2Copy(),before);
  plan.apply();
  const reopened = new Rack2Workspace(ws.toRack2Copy(),'REIMPORT.rack2');
  const ids = new Set(created.map(chain=>chain.id));
  assert.deepEqual(reopened.connections.filter(route=>!ids.has(route.fromId)&&!ids.has(route.toId)),originalRoutes);
  assert.deepEqual(reopened.chains.slice(-3).map(chain=>[chain.inputFormat,chain.outputFormat]),rows.map(row=>[row.inputFormat,row.outputFormat]));
  assert.throws(()=>ws.previewEmptyInsertHardwarePatch(edits),/non patchés/);
  assert.throws(()=>plan.apply(),/copie native a changé/);
  equalBytes(original,untouched);
});
