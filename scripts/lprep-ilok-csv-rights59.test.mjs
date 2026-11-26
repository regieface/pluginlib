import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeILokCSV, parseILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';
import {previewILokRights} from '../lprep/lprep-ilok-rights-preview.mjs';

const header = ['Product Name', 'Publisher Name', 'Subtype', 'Type', 'License Status',
  'Expiration Date', 'Deposit Date', 'License Period', 'Activations', 'Activation Location',
  'Valid Locations', 'Publisher License ID', 'License Reference #', ''];
function sourceRow(product, reference, {scope = 'Product', kind = 'License',
  status = 'Active', expiration = ''} = {}) {
  return [product, 'Éditeur fictif', scope, kind, status, expiration, '29/02/2024 05:30',
    '', '', '', '', 'référence-éditeur-synthétique', reference, ''];
}
function exportCSV(rows) {
  const quote = cell => '"' + cell.replaceAll('"', '""') + '"';
  return ['"Compte fictif, sans données personnelles"', ...[header, ...rows].map(row => row.map(quote).join(','))]
    .join('\r\n');
}
const catalog = {plugins: [
  {id: 'test--eq', name: 'EQ'}, {id: 'test--comp', name: 'Compresseur'},
  {id: 'test--synth', name: 'Instrument', recordType: 'instrument'}
], plans: []};

test('export décalé, guillemets, cellules multiligne et encodages déterministes', () => {
  const row = sourceRow('EQ, "Wide"\nStereo', 'fictif-001', {expiration: '30/02/2026 12:00'});
  const source = exportCSV([row]);
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(source, 'utf16le')]);
  const be = Buffer.from(le).swap16();
  for (const bytes of [le, be, Buffer.from('\uFEFF' + source)]) {
    const csv = parseILokCSV(decodeILokCSV(bytes));
    assert.equal(csv.productColumn, 0);
    assert.equal(csv.headers.length, 13);
    assert.deepEqual(csv.rights[0].rawCells, row);
    assert.equal(csv.rights[0].product, row[0]);
    assert.deepEqual(csv.rights[0].expiration, {local: null, invalid: true});
    assert.deepEqual(csv.rights[0].deposit, {local: '2024-02-29T05:30', invalid: false});
  }
});

test('colonnes nommées dans un ordre différent et champ facultatif absent', () => {
  const source = 'Compte fictif\nType;License Status;Publisher Name;Subtype;Product Name;\n' +
    'License;Active;Test;Product;P';
  const csv = parseILokCSV(source);
  assert.equal(csv.productColumn, 4);
  assert.equal(csv.rights[0].reference, '');
  assert.equal(previewILokRights(csv).entries[0].category, 'review');
  assert.throws(() => parseILokCSV(source.replace('Product;P', 'Product;P;autre')), /irrégulier/);
  assert.throws(() => parseILokCSV(source.replace('Product Name;', 'Product Name;Type;')), /doublon/);
});

test('695 lignes synthétiques reproduisent les effectifs déclarés, sans fusion des droits', () => {
  const repeated = (value, count) => Array(count).fill(value);
  const kinds = [...repeated('Subscription', 352), ...repeated('License', 26), ...repeated('Trial/Demo', 11),
    'Rental', ...repeated('', 305)];
  const states = [...repeated('Active', 265), ...repeated('Expired', 236), ...repeated('Subscription suspended', 194)];
  const rows = kinds.map((kind, index) => sourceRow('Produit ' + index % 377, index < 679 ? 'synth-' + index : '', {
    kind, status: states[index], scope: index < 11 ? 'Locked Group' : 'Product'
  }));
  const csv = parseILokCSV(exportCSV(rows));
  const sum = key => Object.fromEntries(Map.groupBy(csv.rights, row => row[key]).entries()
    .map(([value, items]) => [value, items.length]));
  assert.equal(csv.rights.length, 695);
  assert.equal(new Set(csv.rights.map(row => JSON.stringify([row.publisher, row.product]))).size, 377);
  assert.deepEqual(sum('kind'), {subscription: 352, permanent: 26, trial: 11, rental: 1, unknown: 305});
  assert.deepEqual(sum('status'), {active: 265, expired: 236, suspended: 194});
  const {counts} = previewILokRights(csv);
  assert.equal(counts.product, 684);
  assert.equal(counts.group, 11);
  assert.equal(counts.missingReference, 16);
  assert.equal(counts.duplicate + counts.conflict, 0);
});

test('référence identique, doublon exact et conflit sont distincts des références absentes', () => {
  const a = sourceRow('EQ', 'A');
  const noRef = sourceRow('EQ', '');
  const csv = parseILokCSV(exportCSV([a, a, sourceRow('EQ', 'B'),
    sourceRow('EQ', 'B', {status: 'Expired'}), noRef, noRef,
    sourceRow('EQ', 'A', {scope: 'Locked Group'}), sourceRow('EQ', 'C')]));
  const plan = previewILokRights(csv);
  assert.deepEqual(plan.entries.map(row => row.category),
    ['pending', 'duplicate', 'conflict', 'conflict', 'review', 'review', undefined, 'pending']);
  assert.equal(plan.counts.missingReference, 2);
  for (const rowIndex of [1, 2, 6]) assert.throws(() => previewILokRights(csv, {
    catalog, decisions: [{rowIndex, productId: 'test--eq'}]
  }), /hors rapprochement/);
});

test('aperçu agrégé conditionné aux décisions explicites, sans mutation du stockage', () => {
  const csv = parseILokCSV(exportCSV([sourceRow('EQ', 'A'), sourceRow('EQ', 'B', {status: 'Expired'}),
    sourceRow('Compresseur', 'C', {kind: 'Rental'}), sourceRow('EQ', 'D', {kind: ''})]));
  const snapshot = JSON.stringify(csv);
  const storage = {
    getItem: key => key === 'pluginlib.status.v2' ? '{"test--eq":"owned"}' : null,
    setItem: () => assert.fail('Écriture inattendue')
  };
  const decisions = [0, 1, 2, 3].map(rowIndex => ({
    rowIndex, productId: rowIndex === 2 ? 'test--comp' : 'test--eq'
  }));
  assert.equal(previewILokRights(csv, {catalog, storage}).counts.existing, 0);
  const plan = previewILokRights(csv, {decisions, catalog, storage});
  assert.deepEqual(plan.entries.map(row => row.category), ['existing', 'change', 'addition', 'review']);
  assert.equal(plan.entries[1].currentStatus, 'owned');
  assert.equal(JSON.stringify(csv), snapshot);
  assert.throws(() => previewILokRights(csv, {
    catalog, storage, decisions: [{rowIndex: 0, productId: 'test--synth'}]
  }), /exclue/);
});
