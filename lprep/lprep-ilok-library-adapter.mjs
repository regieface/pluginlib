// LIB-65. L'adaptateur ne possède aucune opération d'écriture.
import {snapshotCollectionStorage} from '../collection-storage.mjs';
import {validateILokBackupDocument} from './lprep-ilok-backup-file.mjs';
import {previewILokCollectionComparison} from './lprep-ilok-independent-rights.mjs';
import {previewILokPersistenceImport} from './lprep-ilok-persistence-prototype.mjs';

export const ILOK_LIBRARY_DB = 'lprep-ilok-library';
export const ILOK_LIBRARY_STORE = 'registry';

export async function readExistingILokLibrary(indexed = globalThis.indexedDB) {
  if (!indexed?.databases || !(await indexed.databases()).some(db => db.name === ILOK_LIBRARY_DB)) return null;
  const db = await new Promise((resolve, reject) => {
    const request = indexed.open(ILOK_LIBRARY_DB);
    // Une suppression concurrente ne doit jamais créer une nouvelle base.
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Registre individuel indisponible en lecture.'));
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(ILOK_LIBRARY_STORE, 'readonly');
      const request = transaction.objectStore(ILOK_LIBRARY_STORE).get('current');
      transaction.oncomplete = () => resolve(request.result ?? null);
      transaction.onabort = () => reject(new Error('Lecture du registre individuel interrompue.'));
    });
  } finally { db.close(); }
}

export function createILokLibraryView(storage, document = null) {
  const snapshot = storage && snapshotCollectionStorage(storage);
  if (snapshot) {
    for (const [key, value] of Object.entries(snapshot)) {
      if (value === null) continue;
      try {
        const decoded = typeof value === 'string' ? JSON.parse(value) : null;
        const dictionary = key === 'pluginlib.status.v2' || key === 'pluginlib.licenseDetails.v1';
        if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded) === dictionary) throw new Error();
      } catch { throw new Error('La collection historique contient une valeur illisible.'); }
    }
  }
  if (document) validateILokBackupDocument(document);
  const scopes = [...new Set(document?.ledger.rights.map(right => right.origin.scopeId))].sort();
  return {
    scopes,
    compare(csv, {scopeId, decisions, catalog, sourceDigest}) {
      if (scopeId && !scopes.includes(scopeId)) throw new Error('Périmètre source absent du registre actif.');
      const ledger = scopeId ? {version: 1, rights: document.ledger.rights
        .filter(right => right.origin.scopeId === scopeId)
        .map(right => ({...right, scope: 'product', reference: right.externalReference}))} : null;
      const preview = previewILokCollectionComparison(csv, {
        decisions, catalog, ledger,
        storage: snapshot ? {getItem: key => snapshot[key] ?? null} : undefined
      });
      if (!scopeId || !sourceDigest) return preview;
      // Pas de confirmation disponible dans l'application : seules les lignes et
      // le résumé sont exposés. Le protocole de révision reste celui de LIB-63.
      const transaction = previewILokPersistenceImport(csv, document, {
        scopeId, decisions, catalog, storage: snapshot ? {getItem: key => snapshot[key] ?? null} : undefined, sourceDigest
      });
      return {...preview, transaction: {revision: transaction.revision, rows: transaction.rows, summary: transaction.summary}};
    }
  };
}
