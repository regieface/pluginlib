import test from 'node:test';
import assert from 'node:assert/strict';
import {parseILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';
import {createILokLibraryView, readExistingILokLibrary} from '../lprep/lprep-ilok-library-adapter.mjs';
import {emptyILokPersistenceDocument} from '../lprep/lprep-ilok-persistence-prototype.mjs';
import {exportILokBackupFile, readILokBackupFile} from '../lprep/lprep-ilok-backup-file.mjs';

const csv = parseILokCSV('Compte fictif\nProduct Name,Publisher Name,Subtype,Type,License Status,License Reference #\nEQ,Test,Product,License,Expired,REF');
const options = {scopeId:'scope-a', sourceDigest:'b'.repeat(64),
  decisions:[{rowIndex:0,productId:'test--eq'}],
  catalog:{plugins:[{id:'test--eq',name:'EQ'}],plans:[]}};
const document = emptyILokPersistenceDocument();
const right = {id:'individu-fictif',origin:{provider:'ilok',scopeId:'scope-a'},externalReference:'REF',
  productId:'test--eq',publisher:'Test',product:'EQ',kind:'permanent',status:'active',expiration:null,deposit:null,
  observations:[{sourceDigest:'a'.repeat(64),kind:'permanent',status:'active',expiration:null,deposit:null}]};
const registered = {...document,revision:3,ledger:{version:2,revision:1,rights:[right]}};
const syntheticStorage = {getItem: key => key === 'pluginlib.status.v2' ? '{"test--eq":"owned"}' : null,
  setItem:()=>assert.fail('Tentative d’écriture réelle')};

test('périmètre explicite pour l’identité, comparaison et aperçu sans capacité d’écriture', () => {
  const view = createILokLibraryView(syntheticStorage,registered);
  const aggregate = view.compare(csv,{...options,scopeId:''});
  assert.equal(aggregate.entries[0].currentStatus,'owned');
  assert.equal(aggregate.entries[0].identity,'potential-addition');
  assert.equal(aggregate.transaction,undefined);
  const preview = view.compare(csv,options);
  assert.equal(preview.entries[0].identity,'status-difference');
  assert.equal(preview.entries[0].currentStatus,'owned');
  assert.equal(preview.transaction.revision,3);
  assert.equal(preview.transaction.summary.change,1);
  assert.throws(() => view.compare(csv,{...options,scopeId:'autre'}),/absent/);
  assert.throws(() => createILokLibraryView({getItem:()=>'{'}),/illisible/);
});

test('la lecture active n’ouvre aucune base absente', async () => {
  assert.equal(await readExistingILokLibrary({
    databases:async()=>[{name:'autre'}],
    open:()=>assert.fail('Une base absente ne doit pas être ouverte')
  }),null);
});

test('paramètres, décodage et entrées secrètes invalides sont refusés', async () => {
  const testPassphrase = 'phrase fictive à usage de recette';
  const file = await exportILokBackupFile(document,testPassphrase);
  const second = await exportILokBackupFile(document,testPassphrase);
  const firstEnvelope = JSON.parse(await file.text());
  const secondEnvelope = JSON.parse(await second.text());
  assert.notEqual(firstEnvelope.salt,secondEnvelope.salt);
  assert.notEqual(firstEnvelope.iv,secondEnvelope.iv);
  await assert.rejects(() => readILokBackupFile(new Blob(['\uFEFF',file]),testPassphrase),/illisible/);
  await assert.rejects(() => readILokBackupFile(new Blob([JSON.stringify({...firstEnvelope,iv:'A'.repeat(256)})]),testPassphrase),/incompatibles/);
  await assert.rejects(() => exportILokBackupFile(document,'X'.repeat(2048)),/invalide/);
  await assert.rejects(() => exportILokBackupFile(document,testPassphrase+'\uD800'),/invalide/);
});
