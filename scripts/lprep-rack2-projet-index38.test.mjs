import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRevisionStore, ProjectRevisionEngine, RevisionError } from '../lprep/lprep-persistence.mjs';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';
import { createSequentialIdFactory } from '../lprep/lprep-identifiers.mjs';
import { serializeProject } from '../lprep/lprep-serialization.mjs';

function project(name='Index 38') { const c=new LPrepUIController(); c.createProject(name); return c.project; }
const modified=(p,suffix=' modifié')=>({...p,name:p.name+suffix});
function engineFor(store) { return new ProjectRevisionEngine(store, {
  idFactory:createSequentialIdFactory('index38'),
  clock:(()=>{let tick=0;return ()=>new Date(Date.UTC(2026,10,22,16,0,tick++)).toISOString();})(),
  retention:{maxPerProject:20,recoveryCopies:3},
}); }
async function fixture(){const store=new MemoryRevisionStore(),engine=engineFor(store),p=project();const first=await engine.save(p);return {store,engine,p,first};}
const indexMismatch=error=>error instanceof RevisionError && error.diagnostics?.some(issue=>issue.code==='revision.index-mismatch');
function distortListing(store,revisionId,patch) {
  const list=store.listComplete.bind(store);
  store.listComplete=async()=> (await list()).map(record=>record.revisionId===revisionId?{...record,...patch}:record);
}
async function assertNoWrite(store,operation){
  let begins=0,commits=0;const begin=store.begin.bind(store),commit=store.commit.bind(store);
  store.begin=async (...args)=>{begins++;return begin(...args);};
  store.commit=async (...args)=>{commits++;return commit(...args);};
  await assert.rejects(operation,indexMismatch);
  assert.equal(begins,0);assert.equal(commits,0);assert.equal(store.pending.size,0);
}

test('38: index normal et parent intact autorisent une sauvegarde inchangée',async()=>{
  const {store,engine,p,first}=await fixture();
  const saved=await engine.save(p,{parentRevisionId:first.revisionId});
  assert.equal(saved.unchanged,true);assert.equal(store.complete.size,1);
});

test('38: index avec faux checksum égal au nouveau contenu ne peut déclarer unchanged',async()=>{
  const {store,engine,p,first}=await fixture();
  const altered=modified(p),document=serializeProject(altered);
  distortListing(store,first.revisionId,{integrityHash:await engine.hash(document)});
  await assertNoWrite(store,()=>engine.save(altered,{parentRevisionId:first.revisionId}));
  assert.equal(store.complete.size,1);
});

test('38: index avec faux checksum différent refuse même un projet inchangé',async()=>{
  const {store,engine,p,first}=await fixture();
  distortListing(store,first.revisionId,{integrityHash:'0'.repeat(64)});
  await assertNoWrite(store,()=>engine.save(p,{parentRevisionId:first.revisionId}));
  assert.equal(store.complete.size,1);
});

test('38: faux horodatage dans la liste ne modifie pas la chronologie des sauvegardes',async()=>{
  const {store,engine,p,first}=await fixture();
  distortListing(store,first.revisionId,{committedAt:'2028-01-01T00:00:00.000Z'});
  await assertNoWrite(store,()=>engine.save(modified(p),{parentRevisionId:first.revisionId}));
});

test('38: faux parent dans la liste ne permet pas de créer un descendant',async()=>{
  const {store,engine,p,first}=await fixture();
  distortListing(store,first.revisionId,{parentRevisionId:'revision-inconnue'});
  await assertNoWrite(store,()=>engine.save(modified(p),{parentRevisionId:first.revisionId}));
});

test('38: faux schéma dans la liste refuse une sauvegarde modifiée',async()=>{
  const {store,engine,p,first}=await fixture();
  distortListing(store,first.revisionId,{schemaVersion:99});
  await assertNoWrite(store,()=>engine.save(modified(p),{parentRevisionId:first.revisionId}));
});

test('38: fausse provenance de transaction dans la liste refuse une sauvegarde',async()=>{
  const {store,engine,p,first}=await fixture();
  distortListing(store,first.revisionId,{transactionId:'transaction-fictive'});
  await assertNoWrite(store,()=>engine.save(modified(p),{parentRevisionId:first.revisionId}));
});

test('38: récupération refuse une différence de checksum de liste sans repli silencieux',async()=>{
  const {store,engine,p,first}=await fixture();
  const second=await engine.save(modified(p),{parentRevisionId:first.revisionId});
  distortListing(store,second.revisionId,{integrityHash:'f'.repeat(64)});
  await assert.rejects(engine.recoverLatest(p.projectId),indexMismatch);
  assert.equal(store.complete.size,2);
});

test('38: récupération refuse un horodatage d’index incohérent',async()=>{
  const {store,engine,p,first}=await fixture();
  distortListing(store,first.revisionId,{committedAt:'2031-01-01T00:00:00.000Z'});
  await assert.rejects(engine.recoverLatest(p.projectId),indexMismatch);
});

test('38: récupération refuse un parent de liste incohérent',async()=>{
  const {store,engine,p,first}=await fixture();
  distortListing(store,first.revisionId,{parentRevisionId:'revision-inconnue'});
  await assert.rejects(engine.recoverLatest(p.projectId),indexMismatch);
});

test('38: récupération refuse une version de schéma différente de la fiche',async()=>{
  const {store,engine,p,first}=await fixture();
  distortListing(store,first.revisionId,{schemaVersion:999});
  await assert.rejects(engine.recoverLatest(p.projectId),indexMismatch);
});

test('38: récupération refuse une transaction fictive dans l’index',async()=>{
  const {store,engine,p,first}=await fixture();
  distortListing(store,first.revisionId,{transactionId:'transaction-fictive'});
  await assert.rejects(engine.recoverLatest(p.projectId),indexMismatch);
});

test('38: corruption démontrée permet toujours de récupérer la révision antérieure saine',async()=>{
  const {store,engine,p,first}=await fixture();
  const second=await engine.save(modified(p),{parentRevisionId:first.revisionId});
  store.complete.get(second.revisionId).documentSnapshotRef.document='corrompu';
  const recovered=await engine.recoverLatest(p.projectId);
  assert.equal(recovered.record.revisionId,first.revisionId);
  assert.deepEqual(recovered.skippedCorruptRevisions.map(item=>item.revisionId),[second.revisionId]);
});

test('38: erreur de stockage reste une erreur I/O et non une corruption d’index',async()=>{
  const {store,engine,p}=await fixture();
  store.read=async()=>{throw Object.assign(Error('Lecture indisponible'),{code:'EIO'});};
  await assert.rejects(engine.recoverLatest(p.projectId),error=>error.code==='EIO');
});

test('38: une entrée indexée d’un autre projet n’interrompt pas la sauvegarde courante',async()=>{
  const {store,engine,p,first}=await fixture();
  const other=project('Autre projet');const otherRevision=await engine.save(other);
  distortListing(store,otherRevision.revisionId,{integrityHash:'0'.repeat(64)});
  const next=await engine.save(modified(p),{parentRevisionId:first.revisionId});
  assert.equal(next.parentRevisionId,first.revisionId);
  assert.equal(store.complete.size,3);
});
