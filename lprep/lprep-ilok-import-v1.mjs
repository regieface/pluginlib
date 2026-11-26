import {suggestILokAssociations} from './lprep-ilok-matching.mjs';
export {suggestILokAssociations} from './lprep-ilok-matching.mjs';
import {createILokLibraryView, readExistingILokLibrary} from './lprep-ilok-library-adapter.mjs';
import {createILokLibraryTransactions, CONFIRM_ILOK_IMPORT} from './lprep-ilok-library-transactions.mjs';

export async function prepareILokImportV1(csv, {catalog, storage, sourceDigest, overrides, indexed}) {
  if (!csv.rights || !csv.accountTitle) throw new Error('Ouvrir un export iLok avec son titre de compte.');
  createILokLibraryView(storage);
  const {decisions, unresolved, reasons, basis, unknown, missingEffects, diagnostics} = suggestILokAssociations(csv, catalog, overrides);
  // Une seule capacité, conservée dans le dialogue jusqu’à la confirmation.
  const writer = createILokLibraryTransactions({storage, indexed, allowWrites:true});
  const preview = await writer.prepareImport(csv, {
    scopeId:csv.accountTitle, decisions, catalog, sourceDigest
  });
  const registry = unknown.size ? await readExistingILokLibrary(indexed) : null;
  const registered = new Set(registry?.ledger.rights.map(right => right.externalReference));
  const rows = preview.rows.map(row => {
    const right = csv.rights[row.rowIndex];
    const options = row.action === 'review' ? unresolved.get(row.rowIndex) : undefined;
    const productId = unknown.get(row.rowIndex);
    const observation = row.action === 'review' && right.status === 'expired' && productId && !registered.has(right.reference) ? {
      productId, kind:'unknown', availability:'unverified', declared:{...right.declaration},
      provenance:{provider:'ilok', scopeId:csv.accountTitle, publisher:right.publisher, product:right.product,
        reference:right.reference, sourceDigest, rowIndex:row.rowIndex}
    } : null;
    return {...row, observation, diagnostic:diagnostics.get(row.rowIndex), proposedCard:missingEffects.get(row.rowIndex), product:right.product, publisher:right.publisher, status:right.status, kind:right.kind,
      candidates:options, missingReference:!right.reference,
      reason: reasons.get(row.rowIndex), basis: basis.get(row.rowIndex),
      identityKey: JSON.stringify([right.publisher,right.product])};
  });
  const confirmable = rows.filter(row => row.action === 'addition' || row.action === 'change').map(row => row.rowIndex);
  const proposedObservations = rows.filter(row=>row.observation).length;
  const proposedCards = new Set(rows.filter(row=>row.proposedCard).map(row=>row.identityKey)).size;
  return {
    revision:preview.revision, summary:preview.summary, rows, confirmable:confirmable.length,
    proposedObservations, proposedCards,
    pendingOther:rows.filter(row=>row.action === 'review' && !row.observation && !row.proposedCard).length,
    backupRequired:writer.needsBackup(preview),
    exportBackup: passphrase => writer.exportBeforeWrite(preview, passphrase),
    verifyBackup: (file, passphrase) => writer.verifyExportedFile(preview,file,passphrase,{resume:true}),
    async confirm() {
      const result = await writer.apply(preview,{confirmation:CONFIRM_ILOK_IMPORT,confirmedRows:confirmable});
      const document = await readExistingILokLibrary(indexed);
      const receipt = document?.receipts.find(entry => entry.revision === result.revision &&
        entry.selection === JSON.stringify(confirmable));
      if (!receipt) throw new Error('Import terminé mais reçu non vérifiable. Rouvre le CSV avant de réessayer.');
      return {...result, id:receipt.id};
    }
  };
}
