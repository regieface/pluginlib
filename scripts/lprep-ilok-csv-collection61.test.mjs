import test from 'node:test';
import assert from 'node:assert/strict';
import {parseILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';
import {previewILokCollectionComparison} from '../lprep/lprep-ilok-independent-rights.mjs';

const csv = parseILokCSV([
  'Compte fictif',
  'Product Name,Publisher Name,Subtype,Type,License Status,License Reference #',
  'EQ,Éditeur,Product,License,Active,synth-1',
  'EQ,Éditeur,Product,Subscription,Expired,synth-2',
  'EQ,Éditeur,Product,License,Active,synth-3',
  'EQ,Éditeur,Product,License,Active,',
  'EQ,Éditeur,Product,License,Active,synth-4'
].join('\n'));
const plugin = {id:'test--eq', name:'EQ', vendor:'Éditeur'};
const catalog = {plugins:[plugin], plans:[]};
const decisions = csv.rights.map(({rowIndex}) => ({rowIndex, productId:plugin.id}));
const storage = {
  getItem(key) {
    if (key === 'pluginlib.status.v2') return '{"test--eq":"owned"}';
    if (key === 'pluginlib.licenseDetails.v1')
      return '{"test--eq":{"status":"owned","reference":"synth-1"}}';
    return null;
  },
  setItem: () => assert.fail('écriture de droits')
};

test('le statut et les détails historiques par fiche ne fournissent aucune identité de droit', () => {
  const preview = previewILokCollectionComparison(csv, {catalog, storage, decisions});
  assert.equal(preview.hasIndividualLedger, false);
  assert.deepEqual(preview.entries.map(row => row.currentStatus), Array(5).fill('owned'));
  assert.deepEqual(preview.entries.map(row => row.identity), [
    'potential-addition', 'potential-addition', 'potential-addition', 'missing-reference', 'potential-addition'
  ]);
  assert.equal(preview.individualCounts.identified, undefined);
  assert.equal(preview.individualCounts['status-difference'], undefined);
  assert.equal(previewILokCollectionComparison(csv, {catalog, storage}).entries[0].identity, 'pending');
});

test('un registre explicite distingue identification, écart individuel et référence conflictuelle', () => {
  const owned = {scope:'product', reference:'synth-1', productId:plugin.id,
    publisher:plugin.vendor, product:plugin.name, kind:'permanent', status:'active'};
  const ledger = {version:1, rights:[
    owned, {...owned, reference:'synth-2', kind:'subscription'},
    {...owned, reference:'synth-4', publisher:'Autre éditeur'}
  ]};
  const preview = previewILokCollectionComparison(csv, {catalog, storage, decisions, ledger});
  assert.deepEqual(preview.entries.map(row => row.identity), [
    'identified', 'status-difference', 'potential-addition', 'missing-reference', 'conflict'
  ]);
  assert.equal(preview.entries[1].previousStatus, 'active');
  assert.equal(preview.entries[1].currentStatus, 'owned');
  assert.equal(previewILokCollectionComparison(csv, {catalog, storage, ledger}).entries[0].identity, 'pending');
});
