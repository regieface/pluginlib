import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRevisionStore, ProjectRevisionEngine, RevisionError } from '../lprep/lprep-persistence.mjs';
import { LPrepUIController } from '../lprep/lprep-ui-controller.mjs';
import { createSequentialIdFactory } from '../lprep/lprep-identifiers.mjs';

const engineFor = store => new ProjectRevisionEngine(store, {
  idFactory:createSequentialIdFactory('identity37'),
  clock:(()=>{ let tick=0;return ()=>new Date(Date.UTC(2026,10,22,15,30,tick++)).toISOString(); })(),
  retention:{maxPerProject:20,recoveryCopies:3},
});
function project(name='Projet A') {
  const c=new LPrepUIController();c.createProject(name);return c.project;
}
const mismatch = error=>error instanceof RevisionError &&
  error.diagnostics?.some(issue=>issue.code==='revision.identity-mismatch');
const changed = p=>({...p,name:p.name+' modifié'});
async function fixture(){
  const store=new MemoryRevisionStore(),engine=engineFor(store),p=project();
  const first=await engine.save(p);return {store,engine,p,first};
}

test('37: une révision saine et identifiée continue de se charger', async()=>{
  const {engine,p,first}=await fixture();
  const loaded=await engine.load(first.revisionId);
  assert.equal(loaded.record.projectId,p.projectId);
  assert.equal(loaded.project.projectId,p.projectId);
});

test('37: une fiche rattachée à un autre projet est refusée malgré son SHA valide',async()=>{
  const {store,engine,first}=await fixture();
  store.complete.get(first.revisionId).projectId=project('Projet B').projectId;
  await assert.rejects(engine.load(first.revisionId),mismatch);
});

test('37: un identifiant de révision contradictoire est refusé malgré son SHA valide',async()=>{
  const {store,engine,first}=await fixture();
  store.complete.get(first.revisionId).revisionId='revision-mensongere';
  await assert.rejects(engine.load(first.revisionId),mismatch);
});

test('37: la récupération ne remplace pas une révision dont les métadonnées sont contradictoires',async()=>{
  const {store,engine,p,first}=await fixture();
  const second=await engine.save(changed(p),{parentRevisionId:first.revisionId});
  store.complete.get(second.revisionId).projectId=project('Autre').projectId;
  await assert.rejects(engine.recoverLatest(),mismatch);
  assert.equal(store.complete.size,2);
});

test('37: récupération ciblée refuse une révision déclarée au mauvais projet',async()=>{
  const {store,engine,p,first}=await fixture();
  const other=project('Projet B');
  const second=await engine.save(other);
  const originalList=store.listComplete.bind(store);
  store.listComplete=async()=> (await originalList()).map(record=>record.revisionId===second.revisionId?
    {...record,projectId:p.projectId}:record);
  await assert.rejects(engine.recoverLatest(p.projectId),mismatch);
  assert.equal(store.complete.size,2);
  assert.equal((await engine.load(first.revisionId)).project.projectId,p.projectId);
});

test('37: récupération ciblée refuse un index incohérent sur une révision saine',async()=>{
  const {store,engine,p,first}=await fixture();
  const originalList=store.listComplete.bind(store);
  store.listComplete=async()=> (await originalList()).map(record=>({...record,projectId:'project-absent'}));
  await assert.rejects(engine.recoverLatest('project-absent'),mismatch);
  assert.equal((await engine.load(first.revisionId)).project.projectId,p.projectId);
});

test('37: une sauvegarde inchangée refuse une fiche parent rattachée à un autre projet',async()=>{
  const {store,engine,p,first}=await fixture();
  store.complete.get(first.revisionId).projectId=project('Autre').projectId;
  const originalList=store.listComplete.bind(store);
  store.listComplete=async()=> (await originalList()).map(record=>({...record,projectId:p.projectId}));
  await assert.rejects(engine.save(p,{parentRevisionId:first.revisionId}),mismatch);
  assert.equal(store.complete.size,1);assert.equal(store.pending.size,0);
});

test('37: une sauvegarde modifiée refuse la fiche parent d’un autre projet sans begin',async()=>{
  const {store,engine,p,first}=await fixture();
  store.complete.get(first.revisionId).projectId=project('Autre').projectId;
  const originalList=store.listComplete.bind(store);
  store.listComplete=async()=> (await originalList()).map(record=>({...record,projectId:p.projectId}));
  let begins=0;const realBegin=store.begin.bind(store);
  store.begin=async record=>{begins++;return realBegin(record);};
  await assert.rejects(engine.save(changed(p),{parentRevisionId:first.revisionId}),mismatch);
  assert.equal(begins,0);assert.equal(store.complete.size,1);
});

test('37: sauvegarde refusée si liste annonce projet A mais lecture rend une révision B cohérente',async()=>{
  const {store,engine,p,first}=await fixture();
  const other=project('Projet B');
  const second=await engine.save(other);
  const oldList=store.listComplete.bind(store);
  store.listComplete=async()=> (await oldList()).map(record=>record.revisionId===second.revisionId?
    {...record,projectId:p.projectId,committedAt:'2027-01-01T00:00:00.000Z'}:record);
  await assert.rejects(engine.save(changed(p),{parentRevisionId:second.revisionId}),mismatch);
  assert.equal(store.complete.size,2);assert.equal(store.pending.size,0);
  assert.ok(store.complete.has(first.revisionId));
});

test('37: le projet intact continue à être sauvegardé normalement',async()=>{
  const {store,engine,p,first}=await fixture();
  const second=await engine.save(changed(p),{parentRevisionId:first.revisionId});
  assert.equal(second.parentRevisionId,first.revisionId);
  assert.equal(store.complete.size,2);
  const recovered=await engine.recoverLatest(p.projectId);
  assert.equal(recovered.record.revisionId,second.revisionId);
});

test('37: une première sauvegarde sans parent conserve son comportement',async()=>{
  const store=new MemoryRevisionStore(),engine=engineFor(store),p=project();
  const first=await engine.save(p);
  assert.equal((await engine.load(first.revisionId)).project.projectId,p.projectId);
  assert.equal(store.pending.size,0);
});

test('37: l’erreur d’accès au stockage ne devient pas une erreur d’identité',async()=>{
  const {store,engine,first}=await fixture();
  store.read=async()=>{ throw Object.assign(Error('Panne de stockage'),{code:'EIO'}); };
  await assert.rejects(engine.load(first.revisionId),error=>error.code==='EIO');
});
