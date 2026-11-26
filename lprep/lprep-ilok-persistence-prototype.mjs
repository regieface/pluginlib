// LIB-63. Prototype d'atelier sans branchement à l'application ni ouverture de
// base. L'appelant de test fournit une base jetable et son magasin.
import {validateILokBackupDocument} from './lprep-ilok-backup-file.mjs';
import {snapshotCollectionStorage} from '../collection-storage.mjs';
import {emptyILokSimulationLedger, prepareILokImportSimulation, simulateILokImport} from './lprep-ilok-import-simulation.mjs';

const plans = new WeakMap();
const currentKey = 'current';
const backupKey = revision => `backup:${revision}`;

export function emptyILokPersistenceDocument() {
  return {version: 1, revision: 0, ledger: emptyILokSimulationLedger(), legacyEvidence: null, receipts: []};
}

function prepare(kind, current, next, summary, extra = {}, details = {}) {
  const preview = Object.freeze({kind, revision: current.revision, summary: Object.freeze(summary), ...details});
  plans.set(preview, {
    id: crypto.randomUUID(), before: JSON.stringify(current), next: structuredClone(next), ...extra
  });
  return preview;
}

export function previewILokPersistenceImport(csv, current, options) {
  if (typeof options.scopeId !== 'string' || !options.scopeId.trim())
    throw new Error('Périmètre de compte explicite requis pour la simulation.');
  const baseline = structuredClone(current);
  const legacySnapshot = options.storage && JSON.stringify(snapshotCollectionStorage(options.storage));
  const plan = prepareILokImportSimulation(csv, {...options, ledger: baseline.ledger});
  const summary = { ...plan.counts, retainedOutsideCSV: plan.retainedOutsideCSV };
  const preview = Object.freeze({
    kind: 'import', revision: current.revision, summary: Object.freeze(summary),
    rows: Object.freeze(plan.entries.map(({rowIndex, action, previous, candidate}) => {
      const summarize = right => right ? Object.freeze({
        kind: right.kind, status: right.status, expiration: right.expiration, deposit: right.deposit
      }) : null;
      return Object.freeze({rowIndex, action, before: summarize(previous), after: summarize(candidate)});
    }))
  });
  plans.set(preview, {
    id: crypto.randomUUID(),
    before: JSON.stringify(current),
    validate: () => {
      if (options.storage && JSON.stringify(snapshotCollectionStorage(options.storage)) !== legacySnapshot)
        throw new Error('La collection historique a changé. Recalculer l’aperçu.');
    },
    project: confirmedRows => ({
      ledger: simulateILokImport(plan, {
        ledger: baseline.ledger, storage: options.storage, confirmedRows
      }),
      legacyEvidence: baseline.legacyEvidence
    })
  });
  return preview;
}

export function previewLegacyEvidenceCopy(current, storage) {
  const legacyEvidence = snapshotCollectionStorage(storage);
  for (const [key, value] of Object.entries(legacyEvidence)) {
    if (value === null) continue;
    const decoded = JSON.parse(value);
    const list = ['pluginlib.owned.v1', 'pluginlib.subscriptions.v1', 'pluginlib.unmatchedLicenses.v1'].includes(key);
    if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded) !== list)
      throw new Error('Données historiques illisibles. Aucune copie préparée.');
  }
  if (JSON.stringify(legacyEvidence) === JSON.stringify(current.legacyEvidence)) return null;
  return prepare('legacy-evidence', current, {ledger: current.ledger, legacyEvidence}, {
    fieldsCopied: Object.values(legacyEvidence).filter(value => value !== null).length,
    individualRightsCreated: 0
  }, {validate: () => {
    if (JSON.stringify(snapshotCollectionStorage(storage)) !== JSON.stringify(legacyEvidence))
      throw new Error('La collection historique a changé. Recalculer l’aperçu.');
  }});
}

export function previewILokPersistenceRestore(current, backup) {
  if (backup?.version !== 1 || !Number.isSafeInteger(backup.revision) || backup.revision >= current.revision)
    throw new Error('Sauvegarde incompatible.');
  return prepare('restore', current, {ledger: backup.ledger, legacyEvidence: backup.legacyEvidence}, {
    backupRevision: backup.revision,
    currentRights: current.ledger.rights.length,
    restoredRights: backup.ledger.rights.length
  }, {backupRevision: backup.revision, backup: JSON.stringify(backup)});
}

// Restauration additive : une sauvegarde étrangère ou ancienne ne peut pas
// remplacer silencieusement une licence ou une preuve déjà présente.
export function previewILokFileRestore(current, backup) {
  validateILokBackupDocument(current);
  validateILokBackupDocument(backup);
  const rights = new Map(current.ledger.rights.map(right => [right.id, right]));
  const referenceKey = right => right.externalReference &&
    JSON.stringify([right.origin.scopeId, right.externalReference]);
  const references = new Set(current.ledger.rights.map(referenceKey).filter(Boolean));
  const rows = backup.ledger.rights.map(right => {
    const previous = rights.get(right.id);
    const reference = referenceKey(right);
    let action = 'addition';
    if (previous) action = JSON.stringify(previous) === JSON.stringify(right) ? 'existing' : 'conflict';
    else if (reference && references.has(reference)) action = 'conflict';
    if (action === 'addition') rights.set(right.id, right);
    return Object.freeze({id: right.id, productId: right.productId, action});
  });
  const baselineEvidence = current.legacyEvidence ?? backup.legacyEvidence;
  const legacyEvidence = baselineEvidence ? {...baselineEvidence} : null;
  let legacyConflicts = 0;
  let legacyAdded = 0;
  for (const [key, value] of Object.entries(backup.legacyEvidence ?? {})) {
    if (value === null || current.legacyEvidence?.[key] === value) continue;
    if (current.legacyEvidence?.[key] != null) legacyConflicts++;
    else {
      legacyEvidence[key] = value;
      legacyAdded++;
    }
  }
  const receipts = new Map(current.receipts.map(receipt => [receipt.id, receipt]));
  let receiptConflicts = 0;
  for (const receipt of backup.receipts) {
    const previous = receipts.get(receipt.id);
    if (!previous) receipts.set(receipt.id, receipt);
    else if (JSON.stringify(previous) !== JSON.stringify(receipt)) receiptConflicts++;
  }
  const additions = rows.filter(row => row.action === 'addition').length;
  const conflicts = rows.filter(row => row.action === 'conflict').length + legacyConflicts + receiptConflicts;
  const summary = {
    additions, identical: rows.filter(row => row.action === 'existing').length,
    conflicts, legacyConflicts, receiptConflicts, legacyAdded, localRightsKept: current.ledger.rights.length
  };
  const canRestore = !conflicts && !!(additions || legacyAdded || receipts.size > current.receipts.length);
  const details = {rows: Object.freeze(rows), canRestore};
  if (!canRestore) return Object.freeze({
    kind: 'file-restore', revision: current.revision, summary: Object.freeze(summary), ...details
  });
  return prepare('file-restore', current, {
    ledger: {version: 2, revision: Math.max(current.ledger.revision, backup.ledger.revision),
      rights: [...rights.values()]},
    legacyEvidence, receipts: [...receipts.values()]
  }, summary, {revisionFloor: backup.revision}, details);
}

export function readILokPrototype(db, storeName, revision) {
  const key = revision === undefined ? currentKey : backupKey(revision);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const request = tx.objectStore(storeName).get(key);
    tx.oncomplete = () => resolve(request.result ?? (key === currentKey ? emptyILokPersistenceDocument() : null));
    tx.onabort = () => reject(tx.error ?? new Error('Lecture interrompue.'));
  });
}

// La sauvegarde et le nouvel état utilisent le même magasin et la même
// transaction. Aucun résultat de succès avant l'événement complete.
export async function commitILokPrototype(db, storeName, preview, {confirmed, confirmedRows = [], signal, validate} = {}) {
  const plan = plans.get(preview);
  if (!plan || confirmed !== true) throw new Error('Aperçu et confirmation explicite requis.');
  if (signal?.aborted) throw new Error('Opération annulée.');
  const selection = JSON.stringify([...confirmedRows].sort((a, b) => a - b));
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    let result;
    let failure;
    const cancel = () => {
      failure = new Error('Opération annulée.');
      try { tx.abort(); } catch { /* La transaction est déjà terminée. */ }
    };
    signal?.addEventListener('abort', cancel, {once: true});
    const finish = () => signal?.removeEventListener('abort', cancel);
    tx.oncomplete = () => { finish(); resolve(result); };
    tx.onabort = () => { finish(); reject(failure ?? tx.error ?? new Error('Transaction interrompue.')); };
    const fail = error => { failure = error; tx.abort(); };
    const read = store.get(currentKey);
    read.onsuccess = () => {
      try {
        const current = read.result ?? emptyILokPersistenceDocument();
        const receipt = current.receipts.find(item => item.id === plan.id);
        if (receipt) {
          if (receipt.selection !== selection) throw new Error('Cette confirmation a déjà été utilisée avec d’autres lignes.');
          result = {revision: receipt.revision, repeated: true};
          return;
        }
        if (JSON.stringify(current) !== plan.before)
          throw new Error('Le registre a changé. Préparer un nouvel aperçu.');

        const write = () => {
          validate?.();
          plan.validate?.();
          const next = plan.project ? plan.project(JSON.parse(selection)) : plan.next;
          const revision = Math.max(current.revision, plan.revisionFloor ?? 0) + 1;
          if (!Number.isSafeInteger(revision) || revision === Number.MAX_SAFE_INTEGER)
            throw new Error('Limite de révision atteinte.');
          store.add(current, backupKey(current.revision));
          const updated = {
            version: 1, revision, ...next,
            receipts: [...(next.receipts ?? current.receipts), {id: plan.id, selection, revision}]
          };
          validateILokBackupDocument(updated);
          const saved = store.put(updated, currentKey);
          if (validate || plan.validate) saved.onsuccess = () => {
            try {
              validate?.();
              plan.validate?.();
            } catch (error) { fail(error); }
          };
          result = {revision, repeated: false};
        };
        if (plan.backup === undefined) write();
        else {
          const backup = store.get(backupKey(plan.backupRevision));
          backup.onsuccess = () => {
            try {
              if (JSON.stringify(backup.result) !== plan.backup) throw new Error('La sauvegarde ne correspond plus à l’aperçu.');
              write();
            } catch (error) { fail(error); }
          };
        }
      } catch (error) { fail(error); }
    };
  });
}
