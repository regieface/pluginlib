import test from 'node:test';
import assert from 'node:assert/strict';
import {parseILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';
import {createILokLibraryTransactions} from '../lprep/lprep-ilok-library-transactions.mjs';
import {prepareILokFirstActivation} from '../lprep/lprep-ilok-first-activation.mjs';

const csv = parseILokCSV('Compte fictif,,,,,\nProduct Name,Publisher Name,Subtype,Type,License Status,License Reference #\nEQ,Test,Product,License,Active,REF-FICTIVE');
const options = {scopeId:csv.accountTitle, reference:csv.rights[0].reference, sourceDigest:'b'.repeat(64),
  decisions:[{rowIndex:0,productId:'test--eq'}],
  catalog:{plugins:[{id:'test--eq',name:'EQ',vendor:'Test'}],plans:[]}};

test('titre source lu sans aucune écriture ; un export hors pilote ne donne pas accès au bouton', async () => {
  assert.equal(csv.accountTitle,'Compte fictif');
  const unavailable = {getItem:()=>assert.fail('lecture inattendue')};
  assert.equal(await prepareILokFirstActivation(csv,{
    sourceDigest:options.sourceDigest, origin:'http://127.0.0.1:5500', brave:true, storage:unavailable
  }),null);
});

test('la sauvegarde existante peut être revérifiée après rechargement seulement sur le même état', async () => {
  let historical = '{"test--eq":"owned"}';
  const storage = {getItem:key=>key==='pluginlib.status.v2' ? historical : null};
  const indexed = {databases:async()=>[],open:()=>assert.fail('écriture inattendue')};
  const build = () => createILokLibraryTransactions({storage,indexed,firstLicenseOnly:true});
  const old = build();
  const oldPlan = await old.prepareImport(csv,options);
  const phrase = 'phrase fictive de recette uniquement';
  const previousFile = new File([await old.exportBeforeWrite(oldPlan,phrase)],'synthetique.json');
  const reloaded = build();
  const preview = await reloaded.prepareImport(csv,options);
  await assert.rejects(reloaded.verifyExportedFile(preview,previousFile,phrase),/précédemment exporté/);
  await reloaded.verifyExportedFile(preview,previousFile,phrase,{resume:true});
  historical = '{"test--eq":"former"}';
  const changed = await reloaded.prepareImport(csv,options);
  await assert.rejects(reloaded.verifyExportedFile(changed,previousFile,phrase,{resume:true}),/correspond pas/);
});
