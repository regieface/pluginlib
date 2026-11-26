/** PATCH-08 native format regression: synthetic and anonymized fixture only.
 * No original user session file included. LP real-file structural comparison
 * was done separately before delivery.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { rewriteRack2EmptyChain, rewriteRack2EmptyMonoChain } from '../lprep/lprep-rack2-patch-chains.mjs';
import { Rack2Workspace } from '../lprep/lprep-rack2-workspace.mjs';
import { readRack2Project } from '../lprep/lprep-rack2-reader.mjs';
const fixture = () => new Uint8Array(inflateSync(Buffer.from('eJztVc1y0zAQXtlJZwoc4A14gk5pZrgywS2lM02aIZ3yc1OsdbLU1Rr9NKQXXpSH4BEYyZabtDcuXOqLdz/tt1rtfrbO6RZnhiu0ls3M8Hcs3QeqEUS25V2hscQaxFAIAJBN0yPPhkeHR28P3hwcghiMvSKekKKP0qi1NAggxNmFwlsqwzYNGkdoQWSf8Icng+pMN97ZkPg1ACT0wrttGIqVJG1Dsmil9xXh+sIoNCEwxIk84nN0jvTSgnge/fFxsTTsmxQWwYJr9iYcoKqqajQqR3CMtdxMWGEKnEjtZd3CFsT+ALonZoi1F+y1S42JcFv8Y3ySKO+9LVhXtASRD4v7xZb4YHVOCrt6u4Rh/7H/ueNPvMNxVWHpbNwChMjjBMs42NSQgrWTpEPDMi1vEMTe8PJkfgmkQOzvvepOJ7KmZzrpQhhquahRgRDZYtNIa6Odk+U6Bohcxtn71qFQxGkcVWran3ccz/cQhRtSBCILr0QP9uXK+HiMQfCKldQaawsAN6yoIjQWRN7bJ319uTNS24ZtP8Wy5YYUyx6Ea9zcsUYQ+TVuvrHGrRS+adBM2cXoXwBQ8/oeiPSKahf6KFpjiwx921ttduOf1X4ZRdy6cy0bu2J3TtYBwGnNC1knsFfytuZftKLbmdSTvJ/k/d/lHf/6M+nKVVArp393plnhrly7UgPY7RMui3+gvgSAz2Qw3ACBOWWF8VtJ4DTKPJ8+yvNlxvFe+Q0AXzv7Liz8Bcct3So=', 'base64')));
const routedFixture = () => new Uint8Array(inflateSync(Buffer.from('eNrtVUtu2zAQJS07QD+L5gY9QZDGQLeFq6RpgMg2aiP97GiJstnSpMpPHGfTi/YQPUKHI1H+dZGsuok2mnmaGT7OPJHX4paPjS65tdqA8Z3n7oOQnNDOlnfDjRVaEdqjlBDCqqpFnvfOTs/enrw5OSW0O/CF0JkoxEdmihUznBBKr0YFvxV5WKbixgluofgn/tMLw4srVXlnQ+HXUDiiI++2YZIumFA2FEMrvm8EX41MwU0IDHE0QXzCnRNqDvkv0B+cp3OjfRXDEEy11N6EDZTw9Pt5n5xzydaZLngMzJjyTNYwVHvWJc2DFZB7qr1ysTEI1+QP8SymvPc21aoUc+DbSzcf68S9rxNR8IZvUzCsP/B3O37mHR+UJYzL4hLQoQQnmONgY0OgsINSoWEdxZawz6Pe9GIyJaKA3R0dN7ujnarNdMyFMK7YTHKIop3ZumLWop0IqyUG0ITh7H3tiEDiEkcVm/bnncb97aNkCXqBJcMrpgd7ujAet9ENHrRAKS5BA2SpC1EK0B80qLUvWn6JM0zZStt2inmdG0rMW5D84Ot7rcBPwPoG1lYJX4FSh9ph9C8Ilnq1ATC9FNKFPtLa2EombdtrbTbjH0s/RxHX7kSxyi60uxbWAXYp9YzJCLZK3tb8y1p0O5N6kveTvP+7vPHUHzOXL0JvdTy7OwqktivXhmoAmwObVlrgnOu04UFKjaf7iTiBTXSniUb4MNhmOAQg/y929PHs6KPYHT+UXTBiI+nDG/kKkM9wb4b7MGSGlfHkiOAQf/rkkNGXscZb9jfYXxv7Pnz4C/vKGec=', 'base64')));
const formatCases=[['mono','mono','mono'], ['stereo','stereo','stereo'], ['mono-stereo','mono','stereo']];
const bytesEqual=(left,right)=>assert.deepEqual(Buffer.from(left),Buffer.from(right));

test('PATCH08: 3 formats natifs, pas de regression, ajout/suppression reversibles',()=>{
 for(const [format,input,output] of formatCases){
  const original=fixture(),ws=new Rack2Workspace(original,'COPIE.rack2');
  const before=readRack2Project(original);const id=ws.addEmptyChain('VIDE '+format,format);
  const added=readRack2Project(ws.toRack2Copy());
  assert.equal(added.chains.length,before.chains.length+1);
  assert.equal(added.chains.at(-1).inputFormat,input);
  assert.equal(added.chains.at(-1).outputFormat,output);
  assert.equal(added.chains.at(-1).plugins.length,0);
  assert.deepEqual(added.connections,before.connections);
  assert.equal(ws.canRemoveEmptyChain(id),true);
  ws.removeEmptyChain(id);bytesEqual(ws.toRack2Copy(),original);
 }
});
test('PATCH08/09: formats successifs, retrait inverse, octets originaux intacts',()=>{
 const original=fixture(),ws=new Rack2Workspace(original,'COPIE.rack2');
 const mono=ws.addEmptyChain('M','mono'),stereo=ws.addEmptyChain('S','stereo');
 const mixed=ws.addEmptyChain('MS','mono-stereo');
 assert.equal(ws.chains.length,4);
 assert.equal(ws.canRemoveEmptyChain(mono),true);
 assert.equal(ws.canRemoveEmptyChain(stereo),true);
 assert.equal(ws.canRemoveEmptyChain(mixed),true);
 ws.removeEmptyChain(mixed);ws.removeEmptyChain(stereo);ws.removeEmptyChain(mono);
 bytesEqual(ws.toRack2Copy(),original);
 assert.equal(ws.dirty,false);
});
test('PATCH08: les 2 voies de sortie des nouveaux formats peuvent etre branchees puis debranchees',()=>{
 for(const [format,input,output] of formatCases){
  const original=routedFixture(),ws=new Rack2Workspace(original,'COPIE.rack2');
  const id=ws.addEmptyChain('PATCH '+format,format);
  ws.setHardwareLaneConnections(id,'input',1,[1]);
  ws.setHardwareLaneConnections(id,'output',1,[7]);
  if(output==='stereo')ws.setHardwareLaneConnections(id,'output',2,[8]);
  if(input==='stereo')ws.setHardwareLaneConnections(id,'input',2,[1]);
  const after=readRack2Project(ws.toRack2Copy());
  assert.equal(after.connections.length,readRack2Project(original).connections.length+
    (input==='stereo'?2:1)+(output==='stereo'?2:1));
  assert.equal(ws.canRemoveEmptyChain(id),false);
  assert.throws(()=>ws.removeEmptyChain(id),/vide et non patchée/);
  ws.setHardwareLaneConnections(id,'input',1,[]);
  ws.setHardwareLaneConnections(id,'output',1,[]);
  if(output==='stereo')ws.setHardwareLaneConnections(id,'output',2,[]);
  if(input==='stereo')ws.setHardwareLaneConnections(id,'input',2,[]);
  assert.equal(ws.canRemoveEmptyChain(id),true);
  ws.removeEmptyChain(id);bytesEqual(ws.toRack2Copy(),original);
 }
});
test('PATCH08: reroutage depuis un groupe vide demeure operationnel',()=>{
 const ws=new Rack2Workspace(routedFixture(),'COPIE.rack2');
 const id=ws.addEmptyChain('STEREO','stereo');
 ws.setHardwareLaneConnections(id,'output',2,[8]);
 ws.setHardwareLaneConnections(id,'output',2,[]);
 ws.setHardwareLaneConnections(id,'output',2,[9]);
 const edges=ws.connections.filter(e=>e.fromId===id);
 assert.equal(edges.length,1);assert.equal(edges[0].fromChannel,2);assert.equal(edges[0].toChannel,9);
});
test('PATCH08: format non documente, ID duplique, operations invalides refuses atomiquement',()=>{
 const original=fixture(),copy=fixture(),ws=new Rack2Workspace(original,'COPIE.rack2');
 for(const fmt of ['','4x4','stereo-mono','unknown',null])
  assert.throws(()=>ws.addEmptyChain('TEST',fmt),/Format|format|documenté/);
 assert.throws(()=>rewriteRack2EmptyChain(original,{kind:'add',name:'TEST',format:'4x4'}),/format/);
 assert.throws(()=>rewriteRack2EmptyChain(original,{kind:'add',name:'TEST',format:'stereo',id:'1100000000000000'}),/utilisé/);
 assert.throws(()=>rewriteRack2EmptyMonoChain(original,{kind:'add',name:'TEST',format:'stereo'}),/mono/);
 bytesEqual(ws.toRack2Copy(),copy);
});
test('PATCH08: format, couleur, noms, etats sans alteration lors de reset',()=>{
 const original=fixture(),ws=new Rack2Workspace(original,'COPIE.rack2');
 const id=ws.addEmptyChain('STÉRÉO-É','stereo');
 ws.rename(id,'RENOMMÉ');ws.recolor(id,'#b128ef');
 const exported=readRack2Project(ws.toRack2Copy());
 assert.equal(exported.chains.at(-1).color,'#b128ef');
 assert.equal(exported.chains.at(-1).inputFormat,'stereo');
 assert.equal(exported.chains.at(-1).outputFormat,'stereo');
 ws.reset();bytesEqual(ws.toRack2Copy(),original);assert.equal(ws.dirty,false);
});
test('PATCH08: version mono historique inchangée',()=>{
 const original=fixture();const id='a200000000000099';
 const older=rewriteRack2EmptyMonoChain(original,{kind:'add',name:'MONO',id});
 const modern=rewriteRack2EmptyChain(original,{kind:'add',name:'MONO',id,format:'mono'});
 bytesEqual(older,modern);
 bytesEqual(rewriteRack2EmptyMonoChain(older,{kind:'remove',id}),original);
});
test('PATCH08: le selecteur des trois formats preserve le bouton de creation et le dialogue de suppression',()=>{
 const html=readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
 const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
 assert.match(html,/rack2-workspace-add-format/);
 for(const fmt of ['mono','stereo','mono-stereo'])assert.match(html,new RegExp('value="'+fmt+'"'));
 assert.match(app,/rack2Workspace\.addEmptyChain\(name, format\)/);
 assert.match(app,/rack2Workspace\.removeEmptyChain\(chain.id\)/);
 assert.match(app,/if \(!confirm\(`/);
 assert.match(app,/downloadRack2Copy\(copyRack2Name/);
});

test('Modèle JSON natif : ordre, formats, patch explicite et conservation binaire', async () => {
 const { LPrepUIController } = await import('../lprep/lprep-ui-controller.mjs');
 const controller = new LPrepUIController();
 controller.createProject('Modèles');
 for (const [name,inputFormat,outputFormat,color] of [
   ['BASS 1','mono','stereo','#123456'],['KICK 1','mono','mono','#654321'],['LEAD 1','stereo','stereo','#ABCDEF']
 ]) assert.equal(controller.createChain({name,inputFormat,outputFormat,color}).status,'committed');
 const { chainOrder, chains, sessionId } = controller.activeSession;
 const bass = chains.find(chain => chain.name === 'BASS 1');
 const kick = chains.find(chain => chain.name === 'KICK 1');
 for (const [chain,direction] of [[bass,'output'],[kick,'input']]) {
   const portId = direction === 'input' ? chain.mainPath.inputBoundaryPortRef : chain.mainPath.outputBoundaryPortRef;
   assert.equal(controller.editPatch(chain.chainId,{direction,portId,lane:1},{kind:'virtual',id:`${sessionId}/virtual-${direction}:2`}).status,'committed');
 }
 const saved = controller.saveActiveChainsAsPreset([...chainOrder].reverse());
 assert.equal(saved.status,'created');
 const preset = saved.preset;
 const original = routedFixture();
 const workspace = new Rack2Workspace(original,'TEMOIN.rack2');
 const before = workspace.toRack2Copy();
 const previous = workspace.chains;
 const bassFace = preset.structure.interfaces.find(face => face.direction === 'outgoing');
 const kickFace = preset.structure.interfaces.find(face => face.direction === 'incoming');
 const choices = new Map([[bassFace.interfaceId,['7']],[kickFace.interfaceId,null]]);
 for (const invalid of [new Map(),new Map(choices).set(bassFace.interfaceId,['999']),new Map(choices).set(kickFace.interfaceId,[])]) {
   assert.throws(() => workspace.previewMultiChainPreset(preset,invalid),/choix|Choix|E\/S/);
   bytesEqual(workspace.toRack2Copy(),before);
 }
 const linked = structuredClone(preset);
 linked.structure.connections.push({ connectionId:'connection:peer', sourcePortId:bass.mainPath.outputBoundaryPortRef,
   destinationPortId:kick.mainPath.inputBoundaryPortRef });
 assert.throws(() => workspace.previewMultiChainPreset(linked,choices),/liaisons internes/);
 const withPlugin = structuredClone(preset);
 withPlugin.structure.instances.push({ instanceId:'instance:opaque', catalogRef:{ pluginId:'plug:test', fallback:{} },
   variantRef:{ variantId:'variant:test', revision:1, fallback:{} } });
 assert.throws(() => workspace.previewMultiChainPreset(withPlugin,choices),/donneur AU/);
 const collision = structuredClone(preset);
 const duplicate = { ...structuredClone(bassFace), interfaceId:'interface:collision' };
 collision.structure.interfaces.push(duplicate);
 assert.throws(() => workspace.previewMultiChainPreset(collision,
   new Map(choices).set(duplicate.interfaceId,['8'])),/même voie/);
 const complex = structuredClone(preset);
 complex.structure.interfaces.find(face => face.interfaceId === kickFace.interfaceId).routingRole = 'sidechain';
 assert.throws(() => workspace.previewMultiChainPreset(complex,choices),/hors du chemin principal/);
 bytesEqual(workspace.toRack2Copy(),before);
 const approved = structuredClone(preset);
 const sourcePortId = kick.mainPath.outputBoundaryPortRef;
 const lead = chains.find(chain => chain.name === 'LEAD 1');
 const destinationPortId = lead.mainPath.inputBoundaryPortRef;
 approved.structure.connections.push({ connectionId:'connection:approved', sourcePortId, destinationPortId,
   routingRole:'main', gain:null, polarity:'unknown', enabledState:'unknown',
   channelMap:[{ sourceChannel:1, destinationChannel:1 }] });
 const unsupported = structuredClone(approved);
 unsupported.structure.connections[0].channelMap[0].destinationChannel = 2;
 assert.throws(() => workspace.previewMultiChainPreset(unsupported,choices),/OUT 1 mono/);
 assert.throws(() => workspace.previewMultiChainPreset(approved,new Map(choices).set(kickFace.interfaceId,['1'])),/sans raccordement externe/);
 const approvedPlan = workspace.previewMultiChainPreset(approved,choices);
 bytesEqual(workspace.toRack2Copy(),before);
 approvedPlan.apply();
 const applied = new Rack2Workspace(workspace.toRack2Copy(),'COPIE-LIÉE.rack2');
 const linkedKick = applied.chains.find(chain => chain.name === 'KICK 1');
 const linkedLead = applied.chains.find(chain => chain.name === 'LEAD 1');
 assert.ok(applied.connections.some(edge => edge.fromId === linkedKick.id && edge.toId === linkedLead.id &&
   edge.fromChannel === 1 && edge.toChannel === 1));
 applied.setNativeLaneConnections(linkedKick.id,'output',1,[]);
 applied.setHardwareLaneConnections(applied.chains.find(chain => chain.name === 'BASS 1').id,'output',1,[]);
 for (const chain of applied.chains.slice(previous.length).reverse()) applied.removeEmptyChain(chain.id);
 bytesEqual(applied.toRack2Copy(),before);
 workspace.reset();
 const stale = workspace.previewMultiChainPreset(preset,choices);
 const plan = workspace.previewMultiChainPreset(preset,choices);
 bytesEqual(workspace.toRack2Copy(),before);
 assert.deepEqual(plan.routes[preset.structure.interfaces.indexOf(bassFace)],[{ lane:1,channel:7 }]);
 assert.equal(plan.routes[preset.structure.interfaces.indexOf(kickFace)],null);
 plan.apply();
 const after = workspace.toRack2Copy();
 assert.throws(() => stale.apply(),/périmé/);
 bytesEqual(workspace.toRack2Copy(),after);
 const reopened = new Rack2Workspace(after,'COPIE.rack2');
 assert.deepEqual(reopened.chains.slice(0,previous.length),previous);
 const added = reopened.chains.slice(previous.length);
 assert.deepEqual(added.map(chain => [chain.name,chain.inputFormat,chain.outputFormat,chain.color.toLowerCase()]),
   preset.structure.chains.map(chain => [chain.name,chain.inputFormat,chain.outputFormat,chain.color.toLowerCase()]));
 assert.equal(new Set(reopened.chains.map(chain => chain.id)).size,reopened.chains.length);
 assert.deepEqual(reopened.connections.filter(edge => edge.toId === added.find(chain => chain.name === 'KICK 1').id),[]);
 const source = added.find(chain => chain.name === 'KICK 1');
 const destination = added.find(chain => chain.name === 'LEAD 1');
 assert.throws(() => reopened.setNativeLaneConnections(source.id,'output',1,[{ id:destination.id,channel:1 }]),/groupe source vide/);
 bytesEqual(reopened.toRack2Copy(),after);
 reopened.setHardwareLaneConnections(added.find(chain => chain.name === 'BASS 1').id,'output',1,[]);
 for (const chain of added.slice().reverse()) reopened.removeEmptyChain(chain.id);
 bytesEqual(reopened.toRack2Copy(),before);
});
