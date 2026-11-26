import { collectionStatus, normalizeCollection } from '../collection.mjs';
import { readCollectionStorage } from '../collection-storage.mjs';
import { validateILokCSVReview } from './lprep-ilok-csv-review.mjs';

const requiredHeaders = ['product name', 'publisher name', 'subtype', 'type', 'license status'];
const kinds = new Map([
  ['license', 'permanent'], ['subscription', 'subscription'],
  ['trial/demo', 'trial'], ['rental', 'rental']
]);
const statuses = new Map([
  ['active', 'active'], ['expired', 'expired'], ['subscription suspended', 'suspended']
]);

export function ilokDeclaredKind(value) {
  return kinds.get(value?.trim().toLowerCase()) || 'unknown';
}

// Les dates de l'export sont des dates locales sans indication de fuseau.
export function parseILokLocalDate(value) {
  if (!value) return { local: null, invalid: false };
  const parts = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/.exec(value);
  if (parts) {
    const [, day, month, year, hour, minute] = parts;
    const local = `${year}-${month}-${day}T${hour}:${minute}`;
    const time = Date.parse(local + ':00Z');
    if (Number(year) > 0 && Number.isFinite(time) && new Date(time).toISOString().slice(0, 16) === local)
      return { local, invalid: false };
  }
  return { local: null, invalid: true };
}

export function recognizeILokExport(delimiter, records) {
  const headerIndex = records.slice(0, 2).findIndex(record => {
    const names = record.map(cell => cell.trim().toLowerCase());
    return requiredHeaders.every(name => names.includes(name));
  });
  if (headerIndex < 0) return null;
  const header = records[headerIndex];
  const trailingEmpty = header.at(-1).trim() === '';
  const headers = (trailingEmpty ? header.slice(0, -1) : header).map(cell => cell.trim());
  const columns = new Map(headers.map((name, index) => [name.toLowerCase(), index]));
  if (headers.some(name => !name) || columns.size !== headers.length)
    throw new Error('En-têtes iLok vides ou en doublon.');
  const sourceRows = records.slice(headerIndex + 1);
  const rows = sourceRows.map(row => {
    if (row.length === headers.length) return row;
    if (trailingEmpty && row.length === header.length && row.at(-1).trim() === '') return row.slice(0, -1);
    throw new Error('CSV iLok irrégulier : colonnes manquantes ou supplémentaires.');
  });
  const rights = rows.map((row, rowIndex) => {
    const raw = name => row[columns.get(name)] ?? null;
    const value = name => raw(name)?.trim() || '';
    const subtype = value('subtype').toLowerCase();
    return {
      rowIndex, rawCells: sourceRows[rowIndex],
      declaration: {type:raw('type'), status:raw('license status'),
        expiration:raw('expiration date'), deposit:raw('deposit date')},
      product: value('product name'), publisher: value('publisher name'),
      scope: subtype === 'product' ? 'product' : subtype === 'locked group' ? 'group' : 'unknown',
      kind: ilokDeclaredKind(value('type')),
      status: statuses.get(value('license status').toLowerCase()) || 'unknown',
      expiration: parseILokLocalDate(value('expiration date')), deposit: parseILokLocalDate(value('deposit date')),
      reference: value('license reference #'), publisherLicenseId: value('publisher license id')
    };
  });
  const title = headerIndex === 1 && records[0].slice(1).every(cell => !cell.trim()) ?
    records[0][0].trim() : '';
  return { delimiter, headers, rows, rights, accountTitle: title, productColumn: columns.get('product name') };
}

export function previewILokRights(csv, { decisions = [], catalog, storage } = {}) {
  const reviewed = decisions.length ? validateILokCSVReview(csv, {
    productColumn: csv.productColumn, decisions
  }, catalog).reviewed : [];
  const associations = new Map(reviewed.map(entry => [entry.rowIndex, entry.productId]));
  const products = new Map(catalog?.plugins.map(plugin => [plugin?.id, plugin]));
  const collection = reviewed.length && storage &&
    normalizeCollection(readCollectionStorage(storage), catalog.plugins, catalog.plans);

  const references = new Map();
  for (const right of csv.rights) {
    if (!right.reference || right.scope === 'unknown') continue;
    const key = JSON.stringify([right.scope, right.reference]);
    if (!references.has(key)) references.set(key, []);
    references.get(key).push(right);
  }
  const issues = new Map();
  for (const entries of references.values()) {
    if (entries.length < 2) continue;
    const first = entries[0];
    const signature = JSON.stringify(csv.rows[first.rowIndex]);
    if (entries.some(right => JSON.stringify(csv.rows[right.rowIndex]) !== signature)) {
      for (const right of entries) issues.set(right.rowIndex, 'conflict');
    } else {
      for (const right of entries.slice(1)) issues.set(right.rowIndex, 'duplicate');
    }
  }

  const counts = { product: 0, group: 0, unknown: 0, missingReference: 0,
    pending: 0, addition: 0, existing: 0, change: 0, review: 0, duplicate: 0, conflict: 0 };
  const entries = csv.rights.map(right => {
    const { rowIndex, scope, kind, status } = right;
    counts[scope]++;
    if (!right.reference) counts.missingReference++;
    const issue = issues.get(rowIndex);
    const linkable = scope === 'product' && !!right.product && !issue;
    const productId = associations.get(rowIndex);
    if (productId && !linkable) throw new Error('Correspondance refusée pour une ligne hors rapprochement.');
    const currentStatus = productId && collection ?
      collectionStatus(products.get(productId), collection, catalog.plans) : null;
    let category = issue;
    if (!category && scope === 'product') {
      if (!linkable || !right.publisher || !right.reference || kind === 'unknown' || status === 'unknown' ||
          right.expiration.invalid || right.deposit.invalid) category = 'review';
      else if (!productId) category = 'pending';
      else if (currentStatus === null) category = 'review';
      else if (currentStatus === 'unknown') category = 'addition';
      else {
        const reportedStatus = status === 'active' ?
          ({ permanent: 'owned', subscription: 'subscription', trial: 'trial' })[kind] : 'former';
        category = currentStatus === reportedStatus ? 'existing' : 'change';
      }
    }
    if (category) counts[category]++;
    return { rowIndex, linkable, productId, currentStatus, category };
  });
  return { entries, counts };
}
