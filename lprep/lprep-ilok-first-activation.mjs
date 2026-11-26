import {snapshotCollectionStorage} from '../collection-storage.mjs';
import {createILokLibraryTransactions, CONFIRM_ILOK_IMPORT} from './lprep-ilok-library-transactions.mjs';
import {readExistingILokLibrary} from './lprep-ilok-library-adapter.mjs';
import {indexILokReviewProducts} from './lprep-ilok-csv-review.mjs';

const pilotOrigin = 'http://127.0.0.1:5500';
const pilotCollectionSize = 454;
// Empreinte du fichier intégral approuvé. Aucune référence de licence ni valeur de compte en clair.
const pilotDigest = 'b2ab9de47ec77e3ccdc598284bfdf05b1a4bbcefd010442bc9ba9d2b304135a3';
const rowIndex = 26;
export const PILOT_LABEL = 'Enregistrer 1 licence — Pulsar Audio Smasher';

export async function prepareILokFirstActivation(csv, {
  sourceDigest, catalog, storage, origin, brave, checkCollection, indexed = globalThis.indexedDB
}) {
  if (sourceDigest !== pilotDigest || origin !== pilotOrigin || !brave) return null;
  const right = csv.rights?.[rowIndex];
  if (!csv.accountTitle || right?.publisher !== 'Pulsar Audio' || right.product !== 'Smasher' ||
      right.scope !== 'product' || right.kind !== 'permanent' || right.status !== 'active' ||
      right.expiration.local || right.expiration.invalid || !right.reference)
    throw new Error('La ligne autorisée ne correspond plus au plan Smasher.');
  const matches = [...indexILokReviewProducts(catalog).values()]
    .filter(plugin => plugin.name === right.product && plugin.vendor === right.publisher);
  if (matches.length !== 1) throw new Error('Fiche Smasher absente ou ambiguë.');
  const productId = matches[0].id;
  const assertCollection = () => {
    const {size, owned} = checkCollection(productId);
    if (size !== pilotCollectionSize || !owned)
      throw new Error('Collection attendue introuvable : 454 fiches et Smasher avec le statut « Possédé » sont requis.');
  };
  assertCollection();
  const historical = JSON.stringify(snapshotCollectionStorage(storage));
  const matchesRight = item => item.origin.provider === 'ilok' && item.origin.scopeId === csv.accountTitle &&
    item.externalReference === right.reference && item.productId === productId &&
    item.publisher === right.publisher && item.product === right.product &&
    item.kind === 'permanent' && item.status === 'active' && item.expiration === null &&
    item.observations.some(event => event.sourceDigest === sourceDigest);

  async function readReceipt() {
    const registry = await readExistingILokLibrary(indexed);
    if (!registry) return null;
    const rights = registry.ledger.rights.filter(matchesRight);
    const receipt = registry.receipts.find(item => item.selection === '[26]' && item.revision === registry.revision);
    if (rights.length !== 1 || registry.ledger.rights.length !== 1 || !receipt) return null;
    assertCollection();
    if (historical !== JSON.stringify(snapshotCollectionStorage(storage)))
      throw new Error('Les valeurs historiques ont changé. Contrôle du reçu interrompu.');
    return {revision: receipt.revision, id: receipt.id};
  }

  const existing = await readReceipt();
  if (existing) return {receipt: existing};
  const writer = createILokLibraryTransactions({storage, indexed, allowWrites: true, firstLicenseOnly: true});
  const preview = await writer.prepareImport(csv, {
    sourceDigest, scopeId: csv.accountTitle, reference: right.reference,
    decisions: [{rowIndex, productId}], catalog
  });
  let ready = false;
  return {
    account: csv.accountTitle, reference: right.reference,
    async verify(file, passphrase) {
      ready = false;
      assertCollection();
      await writer.verifyExportedFile(preview, file, passphrase, {resume: true});
      ready = true;
    },
    async apply() {
      if (!ready) throw new Error('Rouvrir et vérifier la sauvegarde chiffrée.');
      assertCollection();
      await writer.apply(preview, {confirmation: CONFIRM_ILOK_IMPORT, confirmedRows: [rowIndex]});
      const receipt = await readReceipt();
      if (!receipt) throw new Error('Écriture terminée, mais reçu non vérifiable. Ne pas relancer.');
      return receipt;
    }
  };
}
