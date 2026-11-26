import test from 'node:test';
import assert from 'node:assert/strict';
import {parseILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';
import {
  emptyILokPersistenceDocument, previewLegacyEvidenceCopy, previewILokPersistenceImport,
  previewILokPersistenceRestore, commitILokPrototype
} from '../lprep/lprep-ilok-persistence-prototype.mjs';

const current = emptyILokPersistenceDocument();
const storage = {getItem: key => key === 'pluginlib.status.v2' ? '{"test--eq":"owned"}' : null};
const csv = parseILokCSV([
  'Compte fictif', 'Product Name,Publisher Name,Subtype,Type,License Status,License Reference #',
  'EQ,Test,Product,License,Active,SYNTH-01', 'EQ,Test,Product,License,Active,SYNTH-01',
  'EQ,Test,Product,License,Active,'
].join('\n'));
const options = {scopeId:'compte-fictif', sourceDigest:'a'.repeat(64), storage,
  decisions:[{rowIndex:0, productId:'test--eq'}, {rowIndex:2, productId:'test--eq'}],
  catalog:{plugins:[{id:'test--eq',name:'EQ'}],plans:[]}};

test('aperçu de persistance sans identifiants ni mutation, doublon et référence absente séparés', () => {
  const preview = previewILokPersistenceImport(csv, current, options);
  assert.deepEqual(preview.rows.map(row => row.action), ['addition','duplicate','review']);
  assert.equal(preview.summary.addition, 1);
  assert.doesNotMatch(JSON.stringify(preview), /SYNTH-01|test--eq|compte-fictif/);
  assert.equal(Object.isFrozen(preview.rows[0]), true);
  assert.equal(current.ledger.rights.length, 0);
  assert.throws(() => previewILokPersistenceImport(csv,current,{...options,scopeId:''}), /Périmètre/);
});

test('les statuts historiques sont copiables comme preuves agrégées et une lecture douteuse bloque le plan', () => {
  const copy = previewLegacyEvidenceCopy(current, storage);
  assert.deepEqual(copy.summary, {fieldsCopied:1, individualRightsCreated:0});
  assert.equal(current.legacyEvidence, null);
  assert.throws(() => previewLegacyEvidenceCopy(current, {getItem:() => '['}), SyntaxError);
  assert.throws(() => previewLegacyEvidenceCopy(current, {getItem:() => '[]'}), /illisibles/);
  assert.throws(() => previewLegacyEvidenceCopy(current, {getItem:() => {throw new Error('refus');}}), /refus/);
  assert.throws(() => previewILokPersistenceRestore(current, current), /incompatible/);
});

test('une confirmation manquante ou une annulation ne touche pas au stockage', async () => {
  const preview = previewLegacyEvidenceCopy(current, storage);
  const db = {transaction: () => assert.fail('Transaction inattendue')};
  await assert.rejects(() => commitILokPrototype(db,'fixture',preview), /confirmation/);
  await assert.rejects(() => commitILokPrototype(db,'fixture',preview,{confirmed:true,signal:AbortSignal.abort()}), /annulée/);
  await assert.rejects(() => commitILokPrototype(db,'fixture',{...preview},{confirmed:true}), /confirmation/);
});
