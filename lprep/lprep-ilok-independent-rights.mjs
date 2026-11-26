import { previewILokRights } from './lprep-ilok-rights-preview.mjs';

// Un registre représente un périmètre iLok déjà identifié. Un import d'un autre
// périmètre doit rester distinct. La référence est opaque et sensible à la casse.
export function planIndependentILokRights(csv, { ledger, decisions, catalog }) {
  return compareIndependentILokRights(csv, previewILokRights(csv, { decisions, catalog }), ledger);
}

function compareIndependentILokRights(csv, plan, ledger) {
  if (ledger?.version !== 1 || !Array.isArray(ledger.rights))
    throw new TypeError('Registre individuel iLok v1 requis.');
  const existing = new Map();
  for (const right of ledger.rights) {
    if (right?.scope !== 'product' || typeof right.reference !== 'string' || !right.reference.trim()) continue;
    const reference = right.reference.trim();
    if (!existing.has(reference)) existing.set(reference, []);
    existing.get(reference).push(right);
  }

  return plan.entries.map(entry => {
    const row = csv.rights[entry.rowIndex];
    const { rowIndex, productId } = entry;
    const result = { rowIndex };
    if (entry.category === 'conflict' || entry.category === 'duplicate')
      return { ...result, action: entry.category };
    if (row.scope !== 'product') return { ...result, action: 'out-of-scope' };
    if (!productId || !row.reference || !row.publisher ||
        row.kind === 'unknown' || row.status === 'unknown' ||
        row.expiration.invalid || row.deposit.invalid) return { ...result, action: 'review' };

    const matches = existing.get(row.reference) || [];
    const prior = matches[0];
    if (matches.length > 1 || prior && (
      prior.productId !== productId || prior.publisher !== row.publisher ||
      prior.product !== row.product || prior.kind !== row.kind ||
      prior.deposit && row.deposit.local && prior.deposit !== row.deposit.local
    )) return { ...result, action: 'conflict' };

    const candidate = {
      scope: 'product', reference: row.reference, productId, publisher: row.publisher,
      product: row.product, kind: row.kind, status: row.status,
      expiration: row.expiration.local ?? prior?.expiration ?? null,
      deposit: row.deposit.local ?? prior?.deposit ?? null
    };
    const changed = prior && ['status', 'expiration', 'deposit'].some(
      field => (prior[field] ?? null) !== candidate[field]
    );
    return { ...result, action: !prior ? 'addition' : changed ? 'change' : 'existing',
      candidate, previousStatus: prior?.status ?? null,
      statusChanged: !!prior && prior.status !== candidate.status };
  });
}


// Le stockage réellement utilisé par la bibliothèque n'expose aucun registre
// individuel. Seul un registre explicite et du même périmètre peut identifier un droit.
export function previewILokCollectionComparison(csv, { decisions, catalog, storage, ledger = null } = {}) {
  const plan = previewILokRights(csv, { decisions, catalog, storage });
  const individual = compareIndependentILokRights(csv, plan, ledger ?? {version: 1, rights: []});
  const individualCounts = {};
  const entries = plan.entries.map((entry, index) => {
    const row = csv.rights[index];
    const result = individual[index];
    let identity = result.action;
    if (identity === 'review' && row.scope === 'product' && !row.reference) identity = 'missing-reference';
    if (identity === 'review' && entry.category === 'pending') identity = 'pending';
    if (identity === 'addition') identity = 'potential-addition';
    if (identity === 'existing') identity = 'identified';
    if (identity === 'change' && result.statusChanged) identity = 'status-difference';
    individualCounts[identity] = (individualCounts[identity] ?? 0) + 1;
    return { ...entry, identity, previousStatus: result.previousStatus ?? null };
  });
  return { ...plan, entries, individualCounts, hasIndividualLedger: ledger !== null };
}
