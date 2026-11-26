const databaseName = 'lprep-ilok-review';
const storeName = 'drafts';

export async function fingerprintILokExport(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}

function openDraftDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function draftTransaction(key, change) {
  const db = await openDraftDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, change ? 'readwrite' : 'readonly');
      const store = tx.objectStore(storeName);
      const request = store.get(key);
      let result;
      let failure;
      request.onsuccess = () => {
        try {
          const current = request.result ?? { revision: 0, decisions: [] };
          result = change ? change(current) : current;
          if (change) store.put(result, key);
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('Transaction de revue interrompue.'));
    });
  } finally {
    db.close();
  }
}

export function readILokReviewDraft(key) {
  return draftTransaction(key);
}

export function nextILokReviewDraft(current, expectedRevision, decisions) {
  if (current.revision !== expectedRevision)
    throw new Error('La revue a changé ailleurs. Rouvrir le même CSV pour reprendre la version enregistrée.');
  return {
    revision: current.revision + 1,
    decisions: decisions.map(({ rowIndex, productId }) => ({ rowIndex, productId }))
  };
}

export function saveILokReviewDraft(key, expectedRevision, decisions) {
  return draftTransaction(key, current => nextILokReviewDraft(current, expectedRevision, decisions));
}
