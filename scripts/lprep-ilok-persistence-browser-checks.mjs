// Recette du prototype avec un magasin IndexedDB jetable et des licences fictives.
import {exportILokBackupFile, readILokBackupFile} from '../lprep/lprep-ilok-backup-file.mjs';
import {parseILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';
import {
  previewILokPersistenceImport, previewLegacyEvidenceCopy, previewILokPersistenceRestore, previewILokFileRestore,
  readILokPrototype, commitILokPrototype
} from '../lprep/lprep-ilok-persistence-prototype.mjs';

export async function runILokPersistenceBrowserChecks(check) {
  const name = 'lprep-synthetic-check-' + crypto.randomUUID();
  const store = 'fixture';
  const open = () => new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  let db = await open();
  const remove = () => new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
  });
  const read = revision => readILokPrototype(db, store, revision);
  const commit = (preview, options = {}) => commitILokPrototype(db, store, preview, {confirmed:true,...options});
  const rejection = async promise => {
    try { await promise; return false; } catch { return true; }
  };
  try {
    let status = '{"test--eq":"owned"}';
    const storage = {getItem: key => key === 'pluginlib.status.v2' ? status : null};
    const initial = await read();
    const copy = previewLegacyEvidenceCopy(initial, storage);
    status = '{"test--eq":"former"}';
    check(await rejection(commit(copy)) && (await read()).revision === 0, 'copie historique périmée refusée');
    status = '{"test--eq":"owned"}';
    await commit(copy);
    const current = await read();
    check(current.ledger.rights.length === 0 && current.legacyEvidence['pluginlib.status.v2'] === status &&
      previewLegacyEvidenceCopy(current,storage) === null, 'copie historique indépendante et idempotente');

    const csv = parseILokCSV([
      'Compte fictif', 'Product Name,Publisher Name,Subtype,Type,License Status,License Reference #',
      'EQ,Test,Product,License,Active,SYNTH-1', 'EQ,Test,Product,Subscription,Active,SYNTH-2'
    ].join('\n'));
    const options = {scopeId:'synthétique', sourceDigest:'a'.repeat(64), storage,
      decisions:[0,1].map(rowIndex => ({rowIndex,productId:'test--eq'})),
      catalog:{plugins:[{id:'test--eq',name:'EQ'}],plans:[]}};
    const plan = previewILokPersistenceImport(csv,current,options);
    const stale = previewILokPersistenceImport(csv,current,options);
    const confirmedRows = [0,1];

    // Annuler après acceptation de la sauvegarde par IndexedDB, avant COMMIT.
    const cancel = new AbortController();
    const intercepted = {transaction(...args) {
      const tx = db.transaction(...args);
      return {
        objectStore(key) {
          const objectStore = tx.objectStore(key);
          return {get: objectStore.get.bind(objectStore), put: objectStore.put.bind(objectStore),
            add(value, id) {
              const request = objectStore.add(value,id);
              request.addEventListener('success', () => cancel.abort());
              return request;
            }};
        },
        abort: tx.abort.bind(tx), get error() { return tx.error; },
        set oncomplete(callback) { tx.oncomplete = callback; },
        set onabort(callback) { tx.onabort = callback; }
      };
    }};
    check(await rejection(commitILokPrototype(intercepted,store,plan,{confirmed:true,confirmedRows,signal:cancel.signal})) &&
      (await read()).revision === 1 && !await read(1), 'annulation en transaction sans sauvegarde ni projection partielle');

    const simultaneous = await Promise.allSettled([commit(plan,{confirmedRows}), commit(stale,{confirmedRows})]);
    const committed = await read();
    check(simultaneous.filter(result => result.status === 'fulfilled').length === 1 &&
      committed.ledger.rights.length === 2 && committed.revision === 2, 'concurrence IndexedDB sérialisée');
    check((await commit(plan,{confirmedRows:[1,0]})).repeated &&
      await rejection(commit(plan,{confirmedRows:[0]})) && (await read()).revision === 2,
      'rejeu du reçu sans double écriture');
    check(previewILokPersistenceImport(csv,committed,options).summary.existing === 2,
      'réimport du CSV déjà observé');
    const backup = await read(1);
    const restore = previewILokPersistenceRestore(committed,backup);
    const corrupted = previewILokPersistenceRestore(committed,{...backup, legacyEvidence:null});
    check(await rejection(commit(corrupted)) && (await read()).revision === 2, 'restauration liée à une sauvegarde réelle');
    await commit(restore);
    const restored = await read();
    check(restored.revision === 3 && restored.ledger.rights.length === 0 && (await read(2)).ledger.rights.length === 2,
      'restauration transactionnelle avec sauvegarde de l’état remplacé');
    check((await commit(plan,{confirmedRows})).repeated && (await read()).ledger.rights.length === 0,
      'un lot ancien ne réapplique pas les droits restaurés');

    // La collision sur la sauvegarde fait échouer IndexedDB après mise en file du nouvel état.
    await new Promise((resolve,reject) => {
      const tx = db.transaction(store,'readwrite');
      tx.objectStore(store).add(restored,'backup:3');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    const next = previewILokPersistenceImport(csv,restored,options);
    check(await rejection(commit(next,{confirmedRows})) &&
      JSON.stringify(await read()) === JSON.stringify(restored), 'échec de stockage sans effet partiel');

    const passphrase = 'sauvegarde synthétique jetable';
    const independent = new File([await exportILokBackupFile(committed, passphrase)], 'synthese.backup');
    check(!(await independent.text()).includes('SYNTH-1'), 'fichier indépendant sans référence en clair');
    db.close();
    await remove();
    db = await open();
    const lost = await read();
    check(lost.revision === 0 && lost.ledger.rights.length === 0 && !await read(1), 'perte totale du magasin');
    const decoded = await readILokBackupFile(independent, passphrase);
    const external = previewILokFileRestore(lost, decoded);
    check(external.canRestore && external.summary.additions === 2 && external.summary.legacyAdded === 1,
      'aperçu de reconstruction depuis le fichier seul');
    const competing = previewILokFileRestore(lost, decoded);

    // Contraindre IndexedDB à annuler la restauration avant de répéter la recette.
    const alterBackup0 = action => new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      const records = tx.objectStore(store);
      if (action === 'add') records.add(lost, 'backup:0');
      else records.delete('backup:0');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    await alterBackup0('add');
    check(await rejection(commit(external)) && (await read()).revision === 0, 'erreur de stockage sur restauration indépendante');
    await alterBackup0('delete');

    const races = await Promise.allSettled([commit(external), commit(competing)]);
    const recovered = await read();
    check(races[0].status === 'fulfilled' && races[1].status === 'rejected' &&
      JSON.stringify(recovered.ledger.rights) === JSON.stringify(committed.ledger.rights) &&
      JSON.stringify(recovered.legacyEvidence) === JSON.stringify(committed.legacyEvidence),
      'restaurations concurrentes et récupération intégrale');
    check((await commit(external)).repeated && !previewILokFileRestore(recovered, decoded).canRestore &&
      (await read()).revision === recovered.revision, 'rejeu et nouvel import du même fichier sans effet');
    const laterCsv = parseILokCSV([
      'Compte fictif', 'Product Name,Publisher Name,Subtype,Type,License Status,License Reference #',
      'EQ,Test,Product,License,Expired,SYNTH-1'
    ].join('\n'));
    const update = previewILokPersistenceImport(laterCsv,recovered,{
      ...options, sourceDigest:'b'.repeat(64), decisions:[options.decisions[0]]
    });
    await commit(update,{confirmedRows:[0]});
    const later = await read();
    const outdated = previewILokFileRestore(later,decoded);
    check(outdated.summary.conflicts === 1 && !outdated.canRestore && await rejection(commit(outdated)) &&
      (await read()).ledger.rights[0].status === 'expired', 'un fichier ancien ne remplace pas un droit plus récent');
  } finally {
    db.close();
    await remove();
  }
}
