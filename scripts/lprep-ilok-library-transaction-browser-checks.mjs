// À lancer uniquement dans le profil Chrome jetable de la recette.
import {createILokLibraryTransactions, CONFIRM_ILOK_IMPORT, CONFIRM_ILOK_ROLLBACK} from '../lprep/lprep-ilok-library-transactions.mjs';
import {ILOK_LIBRARY_DB, ILOK_LIBRARY_STORE, readExistingILokLibrary} from '../lprep/lprep-ilok-library-adapter.mjs';
import {readILokBackupFile} from '../lprep/lprep-ilok-backup-file.mjs';
import {parseILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';

export async function runILokLibraryTransactionChecks(check) {
  if (await readExistingILokLibrary()) throw new Error('Profil jetable avec registre vide requis.');
  let status = '{"test--eq":"owned"}';
  const storage = {getItem: key => key === 'pluginlib.status.v2' ? status : null};
  const writer = createILokLibraryTransactions({storage,allowWrites:true});
  const fixture = state => parseILokCSV(
    'Product Name,Publisher Name,Subtype,Type,License Status,License Reference #\n' +
    'EQ,Test,Product,License,' + state + ',FICTIF-1\nEQ,Test,Product,Subscription,Active,FICTIF-2'
  );
  const options = {scopeId:'compte-fictif', sourceDigest:'a'.repeat(64),
    decisions:[0,1].map(rowIndex=>({rowIndex,productId:'test--eq'})),
    catalog:{plugins:[{id:'test--eq',name:'EQ'}],plans:[]}};
  const phrase = 'phrase de la recette synthétique';
  const reject = async promise => {try {await promise; return false;} catch {return true;}};
  const preview = await writer.prepareImport(fixture('Active'),options);
  const apply = (plan, confirmedRows = [0,1], extra = {}) =>
    writer.apply(plan,{confirmation:CONFIRM_ILOK_IMPORT,confirmedRows,...extra});
  check(await reject(apply(preview)) && !(await indexedDB.databases()).some(db => db.name === ILOK_LIBRARY_DB),
    'aucun stockage ouvert sans sauvegarde vérifiée');
  const file = new File([await writer.exportBeforeWrite(preview,phrase)],'fictif.backup');
  const saved = await readILokBackupFile(file,phrase);
  check(saved.ledger.rights.length === 0 && saved.legacyEvidence['pluginlib.status.v2'] === status,
    'sauvegarde préalable autonome avec preuves agrégées');
  await writer.verifyExportedFile(preview,file,phrase);
  const waiting = apply(preview);
  check(await reject(apply(preview)) && (await waiting).revision === 1,
    'double clic sans écriture doublée');
  const installed = await readExistingILokLibrary();
  check(installed.ledger.rights.length === 2 && installed.receipts.length === 1 &&
    (await apply(preview,[1,0])).repeated, 'premier lot atomique puis rejeu idempotent');

  const nextOptions = {...options,sourceDigest:'b'.repeat(64)};
  const update = await writer.prepareImport(fixture('Expired'),nextOptions);
  const concurrent = await writer.prepareImport(fixture('Expired'),nextOptions);
  check(update.rows[0].before.status === 'active' && update.rows[0].after.status === 'expired' &&
    update.rows[1].action === 'existing', 'actualisation détaillée et conservation du droit indépendant');
  check(await reject(apply(update,[0],{signal:AbortSignal.abort()})) &&
    (await readExistingILokLibrary()).revision === 1,'interruption avant écriture');
  status = '{"test--eq":"former"}';
  check(await reject(apply(update,[0])) && (await readExistingILokLibrary()).revision === 1,
    'modification historique détectée avant écriture');
  status = '{"test--eq":"owned"}';
  const db = await new Promise((resolve,reject) => {
    const request = indexedDB.open(ILOK_LIBRARY_DB);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const forceCollision = add => new Promise((resolve,reject) => {
    const tx = db.transaction(ILOK_LIBRARY_STORE,'readwrite');
    const store = tx.objectStore(ILOK_LIBRARY_STORE);
    if (add) store.add(installed,'backup:1');
    else store.delete('backup:1');
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
  await forceCollision(true);
  check(await reject(apply(update,[0])) && (await readExistingILokLibrary()).revision === 1,
    'échec de stockage sans changement de droit');
  await forceCollision(false);
  db.close();
  const results = await Promise.allSettled([apply(update,[0]),apply(concurrent,[0])]);
  const latest = await readExistingILokLibrary();
  check(results.filter(result=>result.status === 'fulfilled').length === 1 &&
    latest.revision === 2 && latest.ledger.rights[1].id === installed.ledger.rights[1].id,
    'concurrence entre lots : un seul commit, droit voisin intact');
  const rollback = await writer.prepareRollback();
  check(await reject(writer.apply(rollback,{confirmation:CONFIRM_ILOK_IMPORT})),
    'restauration exige une confirmation distincte');
  await writer.apply(rollback,{confirmation:CONFIRM_ILOK_ROLLBACK});
  const previous = await readExistingILokLibrary();
  check(previous.revision === 3 && previous.ledger.rights[0].status === 'active' &&
    previous.ledger.rights[1].id === installed.ledger.rights[1].id && status === '{"test--eq":"owned"}',
    'restauration explicite, agrégats et droit voisin intacts');
  await new Promise((resolve,reject) => {
    const request = indexedDB.deleteDatabase(ILOK_LIBRARY_DB);
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
  });
}

export async function runILokFirstLicenseChecks(check) {
  const raw = '{"test--eq":"owned","test--other":"former"}';
  const storage = {getItem: key => key === 'pluginlib.status.v2' ? raw : null};
  const csv = parseILokCSV(
    'Product Name,Publisher Name,Subtype,Type,License Status,License Reference #\n' +
    'EQ,Test,Product,License,Active,UN\nEQ,Test,Product,Subscription,Active,DEUX'
  );
  const writer = createILokLibraryTransactions({storage,allowWrites:true,firstLicenseOnly:true});
  const preview = await writer.prepareImport(csv, {
    scopeId:'compte-fictif', reference:'UN', sourceDigest:'c'.repeat(64),
    decisions:[{rowIndex:0,productId:'test--eq'}],
    catalog:{plugins:[{id:'test--eq',name:'EQ',vendor:'Test'}],plans:[]}
  });
  const phrase = 'phrase de la recette synthétique';
  const backup = new File([await writer.exportBeforeWrite(preview,phrase)],'fictif.backup');
  await writer.verifyExportedFile(preview,backup,phrase);
  const apply = rows => writer.apply(preview,{confirmation:CONFIRM_ILOK_IMPORT,confirmedRows:rows});
  let blocked = false;
  try { await apply([0,1]); } catch { blocked = true; }
  check(blocked && !await readExistingILokLibrary(), 'deux licences refusées avec sauvegarde déjà vérifiée');
  await apply([0]);
  const reopened = await readExistingILokLibrary();
  check(reopened.ledger.rights.length === 1 && reopened.ledger.rights[0].externalReference === 'UN' &&
    (await apply([0])).repeated, 'rechargement du droit unique et rejeu sans doublon');
  const restore = await writer.prepareRollback();
  await writer.apply(restore,{confirmation:CONFIRM_ILOK_ROLLBACK});
  const prior = await readExistingILokLibrary();
  const decoded = await readILokBackupFile(backup,phrase);
  check(prior.ledger.rights.length === 0 && decoded.ledger.rights.length === 0 &&
    decoded.legacyEvidence['pluginlib.status.v2'] === raw && storage.getItem('pluginlib.status.v2') === raw,
    'restauration isolée et reconstruction exacte des valeurs historiques depuis le fichier');
}
