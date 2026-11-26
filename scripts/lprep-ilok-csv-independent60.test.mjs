import test from 'node:test';
import assert from 'node:assert/strict';
import { parseILokCSV } from '../lprep/lprep-ilok-csv-preview.mjs';
import { planIndependentILokRights } from '../lprep/lprep-ilok-independent-rights.mjs';
import { fingerprintILokExport, nextILokReviewDraft } from '../lprep/lprep-ilok-review-drafts.mjs';

const input = parseILokCSV([
  'Compte de test',
  'Product Name,Publisher Name,Subtype,Type,License Status,Expiration Date,License Reference #',
  'EQ,Éditeur,Product,License,Active,,p',
  'EQ,Éditeur,Product,Subscription,Expired,30/09/2026 12:00,s',
  'EQ,Éditeur,Product,Trial/Demo,Active,,t',
  'EQ,Éditeur,Product,Trial/Demo,Active,,t',
  'EQ,Éditeur,Product,,Active,,u',
  'EQ,Éditeur,Locked Group,License,Active,,p',
  'EQ,Éditeur,Product,License,Active,,',
  'EQ,Éditeur,Product,License,Active,,x'
].join('\n'));
const catalog = {plugins: [{id: 'vendor--eq', name: 'EQ'}], plans: []};
const decisions = [0, 1, 2, 4, 6, 7].map(rowIndex => ({rowIndex, productId: 'vendor--eq'}));
const permanent = {scope: 'product', reference: 'p', productId: 'vendor--eq',
  publisher: 'Éditeur', product: 'EQ', kind: 'permanent', status: 'active',
  deposit: null, expiration: null};
const subscription = {...permanent, reference: 's', kind: 'subscription',
  expiration: '2026-09-30T12:00'};

test('compare les droits distincts sans modifier les droits existants ou absents du CSV', () => {
  const ledger = {version: 1, rights: [
    permanent, subscription, {...permanent, reference: 'absente'},
    {...permanent, reference: 'x', productId: 'autre--eq'}
  ]};
  const before = JSON.stringify(ledger);
  const plan = planIndependentILokRights(input, {ledger, decisions, catalog});
  assert.deepEqual(plan.map(row => row.action),
    ['existing', 'change', 'addition', 'duplicate', 'review', 'out-of-scope', 'review', 'conflict']);
  assert.equal(plan[1].candidate.status, 'expired');
  assert.equal(plan[2].candidate.kind, 'trial');
  assert.equal(JSON.stringify(ledger), before);
});

test('une référence locale ambiguë est bloquée et une date absente ne remplace aucune date', () => {
  const prior = {...permanent, deposit: '2023-05-10T19:20'};
  const run = rights => planIndependentILokRights(input, {
    ledger: {version: 1, rights}, catalog, decisions
  });
  assert.equal(run([prior, prior])[0].action, 'conflict');
  assert.equal(run([prior])[0].candidate.deposit, prior.deposit);
  assert.equal(run([prior])[0].action, 'existing');
});

test('la reprise porte sur les mêmes octets et un enregistrement périmé est refusé', async () => {
  const encode = value => new TextEncoder().encode(value);
  const original = await fingerprintILokExport(encode('CSV fictif'));
  assert.equal(await fingerprintILokExport(encode('CSV fictif')), original);
  assert.notEqual(await fingerprintILokExport(encode('CSV fictif\n')), original);
  const saved = nextILokReviewDraft({revision: 0}, 0, [
    {...decisions[0], reference: 'ne doit pas être sauvegardée'}
  ]);
  assert.deepEqual(saved, {revision: 1, decisions: [decisions[0]]});
  assert.throws(() => nextILokReviewDraft(saved, 0, []), /changé ailleurs/);
  assert.deepEqual(nextILokReviewDraft(saved, 1, []), {revision: 2, decisions: []});
});
