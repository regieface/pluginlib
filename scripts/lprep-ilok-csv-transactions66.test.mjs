import test from 'node:test';
import assert from 'node:assert/strict';
import {createILokLibraryTransactions, CONFIRM_ILOK_IMPORT} from '../lprep/lprep-ilok-library-transactions.mjs';
import {parseILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';

const csv = parseILokCSV('Product Name,Publisher Name,Subtype,Type,License Status,License Reference #\nEQ,Test,Product,License,Active,FICTIF');
const options = {scopeId:'compte-fictif', sourceDigest:'a'.repeat(64),
  decisions:[{rowIndex:0, productId:'test--eq'}],
  catalog:{plugins:[{id:'test--eq', name:'EQ'}],plans:[]}};
const storage = {getItem: key => key === 'pluginlib.status.v2' ? '{"test--eq":"owned"}' : null};
const indexed = {databases:async () => [], open:() => assert.fail('Aucune ouverture avant les préconditions')};

test('prévisualisation complète et écriture désactivée par défaut', async () => {
  const writer = createILokLibraryTransactions({storage,indexed});
  const preview = await writer.prepareImport(csv,options);
  assert.deepEqual(preview.rows[0], {rowIndex:0,action:'addition',before:null,after:{
    kind:'permanent',status:'active',expiration:null,deposit:null
  }});
  await assert.rejects(writer.apply(preview,{confirmation:CONFIRM_ILOK_IMPORT,confirmedRows:[0]}),/désactivée/);
});

test('aucune ouverture avant confirmation et fichier vérifié', async () => {
  const writer = createILokLibraryTransactions({storage,indexed,allowWrites:true});
  const preview = await writer.prepareImport(csv,options);
  await assert.rejects(writer.apply(preview,{confirmedRows:[0]}),/Confirmation/);
  await assert.rejects(writer.apply(preview,{confirmation:CONFIRM_ILOK_IMPORT,confirmedRows:[0]}),/sauvegarde/);
  await assert.rejects(writer.apply(preview,{confirmation:CONFIRM_ILOK_IMPORT,signal:AbortSignal.abort()}),/annulée/);
  const phrase = 'phrase fictive pour cette recette';
  const blob = await writer.exportBeforeWrite(preview,phrase);
  await assert.rejects(writer.verifyExportedFile(preview,blob,phrase),/Sélectionner/);
  const reopened = new File([blob],'fictif.backup');
  await writer.verifyExportedFile(preview,reopened,phrase);
  await assert.rejects(writer.apply(preview,{confirmation:CONFIRM_ILOK_IMPORT,confirmedRows:[99]}),/uniquement/);
});

test('la première préparation porte sur une seule référence vérifiée et une fiche unique', async () => {
  const writer = createILokLibraryTransactions({storage,indexed,firstLicenseOnly:true,allowWrites:true});
  const bound = {...options,reference:'FICTIF',
    catalog:{plugins:[{id:'test--eq',name:'EQ',vendor:'Test'}],plans:[]}};
  await assert.rejects(writer.prepareImport(csv,{...bound,reference:'Autre'}),/exactement/);
  await assert.rejects(writer.prepareImport(csv,{...bound,decisions:[...bound.decisions,...bound.decisions]}),/une licence/);
  await assert.rejects(writer.prepareImport(csv,{...bound,catalog:{
    plugins:[...bound.catalog.plugins,{id:'test--other',name:'EQ',vendor:'Test'}],plans:[]
  }}),/unique/);
  const preview = await writer.prepareImport(csv,bound);
  const phrase = 'phrase fictive pour cette recette';
  const file = new File([await writer.exportBeforeWrite(preview,phrase)],'fictif.backup');
  await writer.verifyExportedFile(preview,file,phrase);
  await assert.rejects(writer.apply(preview,{
    confirmation:CONFIRM_ILOK_IMPORT,confirmedRows:[0,1]
  }),/verrouillée/);
});
