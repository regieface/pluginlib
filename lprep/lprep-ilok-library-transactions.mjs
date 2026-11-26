// L’écriture reste désactivée par défaut. LIB-68 expose uniquement le cas pilote.
import {snapshotCollectionStorage} from '../collection-storage.mjs';
import {exportILokBackupFile, readILokBackupFile, validateILokBackupDocument} from './lprep-ilok-backup-file.mjs';
import {indexILokReviewProducts} from './lprep-ilok-csv-review.mjs';
import {fingerprintILokExport} from './lprep-ilok-review-drafts.mjs';
import {ILOK_LIBRARY_DB, ILOK_LIBRARY_STORE, readExistingILokLibrary} from './lprep-ilok-library-adapter.mjs';
import {commitILokPrototype, emptyILokPersistenceDocument, previewILokPersistenceImport,
  previewILokPersistenceRestore, readILokPrototype} from './lprep-ilok-persistence-prototype.mjs';

export const CONFIRM_ILOK_IMPORT = 'Appliquer les licences confirmées';
export const CONFIRM_ILOK_ROLLBACK = 'Restaurer la révision précédente';

function openRegistry(indexed, create = false) {
  return new Promise((resolve, reject) => {
    const request = indexed.open(ILOK_LIBRARY_DB);
    request.onupgradeneeded = () => {
      if (create) request.result.createObjectStore(ILOK_LIBRARY_STORE);
      else request.transaction.abort();
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Registre iLok indisponible.'));
  });
}

export function createILokLibraryTransactions({storage, indexed = globalThis.indexedDB, allowWrites = false, firstLicenseOnly = false} = {}) {
  const plans = new WeakMap();
  const capture = () => snapshotCollectionStorage(storage);
  const current = async () => (await readExistingILokLibrary(indexed)) ?? emptyILokPersistenceDocument();

  function assertHistorical(before) {
    if (JSON.stringify(capture()) !== JSON.stringify(before))
      throw new Error('La collection historique a changé. Préparer un nouvel aperçu.');
  }

  function remember(preview, baseline, historical) {
    plans.set(preview, {baseline, historical, backupRequired: !baseline.ledger.rights.length,
      exportDigest: null, backupVerified: false, busy: false});
    return preview;
  }

  async function prepareImport(csv, options) {
    const baseline = await current();
    validateILokBackupDocument(baseline);
    let lockedRow = null;
    if (firstLicenseOnly) {
      if (baseline.revision !== 0 || baseline.ledger.rights.length)
        throw new Error('La préparation initiale exige un registre individuel vide.');
      if (options.decisions?.length !== 1) throw new Error('Sélectionner exactement une licence.');
      const {rowIndex, productId} = options.decisions[0];
      const right = csv.rights?.[rowIndex];
      if (!right?.reference || right.reference !== options.reference)
        throw new Error('La référence iLok doit correspondre exactement à la ligne choisie.');
      const eligible = [...indexILokReviewProducts(options.catalog).values()]
        .filter(plugin => plugin.name === right.product && plugin.vendor === right.publisher);
      if (eligible.length !== 1 || eligible[0].id !== productId)
        throw new Error('Le premier cas exige une fiche éligible et un couple éditeur/produit unique.');
      lockedRow = rowIndex;
    }
    const historical = capture();
    const preview = previewILokPersistenceImport(csv, baseline, {...options, storage});
    assertHistorical(historical);
    if (lockedRow !== null && preview.rows[lockedRow]?.action !== 'addition')
      throw new Error('Cette ligne ne constitue pas une création individuelle sans ambiguïté.');
    remember(preview, baseline, historical);
    plans.get(preview).lockedRow = lockedRow;
    return preview;
  }

  async function prepareRollback() {
    const baseline = await current();
    validateILokBackupDocument(baseline);
    if (!baseline.revision) throw new Error('Aucune révision précédente.');
    const db = await openRegistry(indexed);
    try {
      const backup = await readILokPrototype(db, ILOK_LIBRARY_STORE, baseline.revision - 1);
      validateILokBackupDocument(backup);
      return remember(previewILokPersistenceRestore(baseline, backup), baseline, capture());
    } finally { db.close(); }
  }

  function backupDocument(plan) {
    return {...plan.baseline, legacyEvidence: Object.fromEntries(Object.entries(plan.historical).map(([key, value]) => {
      const archived = plan.baseline.legacyEvidence?.[key];
      if (archived != null && value != null && archived !== value)
        throw new Error('Les preuves historiques divergent. Préserver séparément les deux états avant la première écriture.');
      return [key, value ?? archived ?? null];
    }))};
  }

  async function exportBeforeWrite(preview, passphrase) {
    const plan = plans.get(preview);
    if (!plan) throw new Error('Aperçu de transaction requis.');
    assertHistorical(plan.historical);
    plan.backupVerified = false;
    plan.exportDigest = null;
    const file = await exportILokBackupFile(backupDocument(plan), passphrase);
    plan.exportDigest = await fingerprintILokExport(await file.arrayBuffer());
    return file;
  }

  async function verifyExportedFile(preview, file, passphrase, {resume = false} = {}) {
    const plan = plans.get(preview);
    if (!plan || (!plan.exportDigest && !resume) || !(file instanceof File))
      throw new Error('Sélectionner le fichier de sauvegarde précédemment exporté.');
    plan.backupVerified = false;
    const digest = plan.exportDigest;
    const restored = await readILokBackupFile(file, passphrase);
    if ((digest && await fingerprintILokExport(await file.arrayBuffer()) !== digest) ||
        plan.exportDigest !== digest || JSON.stringify(restored) !== JSON.stringify(backupDocument(plan)))
      throw new Error('La sauvegarde ne correspond pas à cet aperçu.');
    assertHistorical(plan.historical);
    plan.backupVerified = true;
  }

  async function apply(preview, {confirmation, confirmedRows = [], signal} = {}) {
    if (allowWrites !== true) throw new Error('Écriture iLok désactivée dans cette session.');
    const plan = plans.get(preview);
    const expected = preview?.kind === 'restore' ? CONFIRM_ILOK_ROLLBACK : CONFIRM_ILOK_IMPORT;
    if (!plan || confirmation !== expected) throw new Error('Confirmation explicite de ce lot requise.');
    if (plan.busy) throw new Error('Ce lot est déjà en cours.');
    if (signal?.aborted) throw new Error('Opération annulée.');
    if (plan.backupRequired && !plan.backupVerified)
      throw new Error('Exporter puis rouvrir et vérifier la sauvegarde chiffrée avant la première écriture.');
    const selected = [...confirmedRows];
    if (plan.lockedRow != null && (selected.length !== 1 || selected[0] !== plan.lockedRow))
      throw new Error('Seule la licence verrouillée dans cet aperçu peut être appliquée.');
    if (preview.kind === 'import' && (!selected.length || new Set(selected).size !== selected.length ||
        selected.some(index => !['addition', 'change'].includes(preview.rows[index]?.action))))
      throw new Error('Confirmer uniquement les créations et actualisations de l’aperçu.');
    if (preview.kind === 'restore' && selected.length) throw new Error('La restauration porte sur la révision entière.');
    assertHistorical(plan.historical);

    plan.busy = true;
    let db;
    try {
      db = await openRegistry(indexed, plan.baseline.revision === 0);
      return await commitILokPrototype(db, ILOK_LIBRARY_STORE, preview, {
        confirmed: true, confirmedRows: selected, signal,
        validate: () => assertHistorical(plan.historical)
      });
    } finally {
      db?.close();
      plan.busy = false;
    }
  }

  return {prepareImport, prepareRollback, exportBeforeWrite, verifyExportedFile, apply,
    needsBackup: preview => plans.get(preview)?.backupRequired === true};
}
