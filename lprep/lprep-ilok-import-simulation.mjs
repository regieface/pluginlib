import {readCollectionStorage} from '../collection-storage.mjs';
import {planIndependentILokRights} from './lprep-ilok-independent-rights.mjs';

export function emptyILokSimulationLedger() {
  return {version: 2, revision: 0, rights: []};
}

export function prepareILokImportSimulation(csv, {ledger, sourceDigest, scopeId, decisions, catalog, storage}) {
  if (ledger?.version !== 2 || !Number.isSafeInteger(ledger.revision) || !Array.isArray(ledger.rights) ||
      typeof scopeId !== 'string' || !scopeId.trim() || !/^[a-f0-9]{64}$/.test(sourceDigest))
    throw new TypeError('Source ou registre de simulation invalide.');

  const byReference = new Map();
  const otherReferences = new Set();
  const ids = new Set();
  const scoped = [];
  for (const right of ledger.rights) {
    if (typeof right?.id !== 'string' || !right.id || ids.has(right.id) || !right.origin ||
        !Array.isArray(right.observations)) throw new TypeError('Licence simulée incohérente.');
    ids.add(right.id);
    if (right.origin.provider !== 'ilok' || !right.externalReference) continue;
    if (right.origin.scopeId !== scopeId) {
      otherReferences.add(right.externalReference);
      continue;
    }
    scoped.push({...right, scope: 'product', reference: right.externalReference});
    byReference.set(right.externalReference, right);
  }
  const comparison = planIndependentILokRights(csv, {ledger: {version: 1, rights: scoped}, decisions, catalog});
  const present = new Set();
  const entries = comparison.map(row => {
    const candidate = row.candidate;
    const source = csv.rights[row.rowIndex];
    const prior = source.scope === 'product' && byReference.get(source.reference);
    if (prior) present.add(prior.id);
    let action = row.action;
    if (action === 'addition' && otherReferences.has(source.reference)) action = 'conflict';
    if (action === 'change' && prior.observations.some(event => event.sourceDigest === sourceDigest))
      action = 'existing';
    return {rowIndex: row.rowIndex, action, id: prior?.id,
      previous: prior || undefined,
      candidate: action === 'addition' || action === 'change' ? candidate : undefined};
  });
  const counts = Object.fromEntries(['addition', 'change', 'existing', 'conflict', 'review', 'duplicate', 'out-of-scope']
    .map(action => [action, entries.filter(row => row.action === action).length]));
  return {
    entries, counts, retainedOutsideCSV: ledger.rights.filter(right => !present.has(right.id)).length,
    scopeId, sourceDigest, ledgerSnapshot: JSON.stringify(ledger),
    collectionSnapshot: JSON.stringify(readCollectionStorage(storage))
  };
}

export function simulateILokImport(plan, {ledger, storage, confirmedRows, createId = () => crypto.randomUUID()}) {
  if (JSON.stringify(ledger) !== plan.ledgerSnapshot ||
      JSON.stringify(readCollectionStorage(storage)) !== plan.collectionSnapshot)
    throw new Error('La collection ou le registre simulé a changé. Recalculer l’aperçu.');
  const confirmed = new Set(confirmedRows);
  if (confirmed.size !== confirmedRows.length || !confirmed.size)
    throw new Error('Confirmer au moins une ligne distincte.');
  const actions = plan.entries.filter(row => confirmed.has(row.rowIndex) && row.candidate);
  if (actions.length !== confirmed.size)
    throw new Error('Une ligne confirmée demande encore une vérification.');

  const rights = new Map(ledger.rights.map(right => [right.id, right]));
  for (const {action, id: priorId, candidate} of actions) {
    const id = action === 'change' ? priorId : createId();
    if (typeof id !== 'string' || !id || action === 'addition' && rights.has(id))
      throw new Error('Identifiant interne de licence invalide ou déjà utilisé.');
    const {reference, productId, publisher, product, kind, status, expiration, deposit} = candidate;
    const previous = rights.get(id);
    rights.set(id, {
      id, origin: {provider: 'ilok', scopeId: plan.scopeId}, externalReference: reference,
      productId, publisher, product, kind, status, expiration, deposit,
      observations: [...(previous?.observations ?? []), {
        sourceDigest: plan.sourceDigest, kind, status, expiration, deposit
      }]
    });
  }
  return {version: 2, revision: ledger.revision + 1, rights: [...rights.values()]};
}
