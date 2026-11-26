import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeILokCSV, parseILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';
import {indexILokReviewProducts} from '../lprep/lprep-ilok-csv-review.mjs';

test('le décodage accepte le BOM UTF-8 et refuse les octets illisibles', () => {
  const encoder = new TextEncoder();
  const csv = parseILokCSV(decodeILokCSV(encoder.encode('\uFEFFA,B\nÉgaliseur,2')));
  assert.deepEqual(csv.rows, [['Égaliseur', '2']]);
  assert.throws(() => decodeILokCSV(Uint8Array.of(0xC3, 0x28)), /UTF-8/);
});

test('une cellule vide citée sur une ligne irrégulière reste détectable', () => {
  for (const suffix of ['', '\n', '\r\n']) {
    assert.throws(() => parseILokCSV('A,B\nC,D\n""' + suffix), /irrégulier/);
  }
  assert.deepEqual(parseILokCSV('A,B\n \n"",\n').rows, [['', '']]);
});

test('le sélecteur et le contrôle partagent les mêmes fiches éligibles', () => {
  const eq = {id: 'eq', name: 'EQ'};
  const catalog = {plugins: [
    eq, {id: 'instrument', name: 'Synth', recordType: 'instrument'},
    {id: 'alias', name: 'Alias', duplicateOf: 'eq'}, {id: 'empty', name: ''},
    {id: 'hidden', name: 'Exclu', exclude: true}
  ]};
  assert.deepEqual([...indexILokReviewProducts(catalog)], [['eq', eq]]);
  assert.throws(() => indexILokReviewProducts({plugins: [{id: 'eq'}, eq]}), /ambigu/);
});
