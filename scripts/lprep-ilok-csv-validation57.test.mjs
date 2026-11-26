import test from 'node:test';
import assert from 'node:assert/strict';
import {parseILokCSV, previewILokCSVPage} from '../lprep/lprep-ilok-csv-preview.mjs';
import {validateILokCSVReview} from '../lprep/lprep-ilok-csv-review.mjs';

const csv = parseILokCSV([
  'Éditeur;Libellé;Note',
  ...Array.from({length: 25}, () => 'A;Égaliseur;inconnue'),
  ';;',
  'A;Égaliseur;historique'
].join('\n'));
const catalog = {plugins: [{id: 'eq', name: 'EQ'}]};
const first = {rowIndex: 0, productId: 'eq'};
const last = {rowIndex: 26, productId: 'eq'};

test('CSV ambigu entre deux séparateurs rectangulaires refusé', () => {
  assert.throws(() => parseILokCSV('A,B;C\nx,y;z'), /ambigu/);
  assert.equal(parseILokCSV('A,B;C\nx;y').delimiter, ';');
});

test('une ligne à cellules vides conserve son index et ne peut être rapprochée', () => {
  const page = previewILokCSVPage(csv, {rowOffset: 25});
  assert.deepEqual(page.sample[0], ['', '', '']);
  assert.equal(page.sample[1][1], 'Égaliseur');
  page.sample[1][1] = 'modifié';
  assert.equal(csv.rows[26][1], 'Égaliseur');
  assert.throws(() => validateILokCSVReview(csv, {
    productColumn: 1, decisions: [first, {rowIndex: 25, productId: 'eq'}]
  }, catalog), /Nom de produit CSV absent/);
});

test('le contrôle groupé garde les lignes indépendantes et compte les lignes en attente', () => {
  const result = validateILokCSVReview(csv, {productColumn: 1, decisions: [last, first]}, catalog);
  assert.deepEqual(result.reviewed.map(row => row.rowIndex), [0, 26]);
  assert.equal(result.pendingInPreview, 25);
  assert.equal(result.outsidePreview, 0);
  assert.equal(result.missingProductNames, 1);
  assert.equal(result.licenseRightsCreated, false);
  assert.equal(result.productMatchesPersisted, false);
  assert.equal(result.nativeWriteAuthorized, false);
});

test('toute décision périmée ou répétée rend le lot invalide', () => {
  for (const decisions of [[], [first, last, last], [first, {...last, productId: 'absent'}]]) {
    assert.throws(() => validateILokCSVReview(csv, {productColumn: 1, decisions}, catalog));
  }
  const ambiguous = {plugins: [{id: 'eq', name: 'Exclu', exclude: true}, ...catalog.plugins]};
  assert.throws(() => validateILokCSVReview(csv, {
    productColumn: 1, decisions: [first, last]
  }, ambiguous), /ambigu/);
});
