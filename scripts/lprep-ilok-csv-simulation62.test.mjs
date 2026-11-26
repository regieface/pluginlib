import test from 'node:test';
import assert from 'node:assert/strict';
import {parseILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';
import {emptyILokSimulationLedger, prepareILokImportSimulation, simulateILokImport} from '../lprep/lprep-ilok-import-simulation.mjs';

const catalog = {plugins: [
  {id:'test--eq', name:'EQ'}, {id:'test--other', name:'Autre'}
], plans: []};
const fixture = (...rows) => parseILokCSV([
  'Compte fictif',
  'Product Name,Publisher Name,Subtype,Type,License Status,Expiration Date,License Reference #',
  ...rows
].join('\n'));
const permanent = 'EQ,Éditeur,Product,License,Active,,permanent';
const subscription = 'EQ,Éditeur,Product,Subscription,Active,20/12/2026 09:00,abonnement';
const baseline = fixture(permanent, subscription);
const choices = (...indexes) => indexes.map(rowIndex => ({rowIndex, productId:'test--eq'}));
const prepare = (csv, ledger, decisions, options = {}) => prepareILokImportSimulation(csv, {
  ledger, decisions, catalog, scopeId:'test-a', sourceDigest:'a'.repeat(64), ...options
});
const create = () => {
  const ledger = emptyILokSimulationLedger();
  const plan = prepare(baseline, ledger, choices(0, 1));
  let sequence = 0;
  return simulateILokImport(plan, {ledger, confirmedRows:[0, 1], createId:() => 'id-' + ++sequence});
};

test('deux droits indépendants et réimportation du même lot', () => {
  const ledger = create();
  assert.deepEqual(ledger.rights.map(right => [right.id, right.kind, right.productId]),
    [['id-1','permanent','test--eq'], ['id-2','subscription','test--eq']]);
  assert.equal(ledger.revision, 1);
  const repeat = prepare(baseline, ledger, choices(0, 1));
  assert.equal(repeat.counts.existing, 2);
  assert.equal(repeat.counts.addition + repeat.counts.change, 0);
  assert.throws(() => simulateILokImport(repeat, {ledger, confirmedRows:[1]}), /vérification/);
});

test('renouvellement sur même référence conserve identité, historique et droit absent', () => {
  const ledger = create();
  const renew = fixture(subscription.replace('20/12/2026', '20/01/2027'));
  const plan = prepare(renew, ledger, choices(0), {sourceDigest:'b'.repeat(64)});
  assert.equal(plan.counts.change, 1);
  assert.equal(plan.retainedOutsideCSV, 1);
  const renewed = simulateILokImport(plan, {ledger, confirmedRows:[0]});
  assert.equal(renewed.rights[1].id, ledger.rights[1].id);
  assert.equal(renewed.rights[1].expiration, '2027-01-20T09:00');
  assert.equal(renewed.rights[1].observations.length, 2);
  assert.deepEqual(renewed.rights[0], ledger.rights[0]);
  assert.equal(ledger.rights[1].observations.length, 1);
  assert.equal(prepare(baseline, renewed, choices(0, 1)).counts.change, 0);
  assert.equal(prepare(fixture(subscription.replace('abonnement', 'autre-réf')), renewed, choices(0)).counts.addition, 1);
});

test('transfert supposé, référence absente, répétition conflictuelle et groupes restent bloqués', () => {
  const ledger = create();
  const cases = fixture(
    permanent.replace('Éditeur','Autre éditeur'),
    'EQ,Éditeur,Product,License,Active,,',
    'Groupe,Éditeur,Locked Group,Subscription,Active,,g',
    'EQ,Éditeur,Product,,Active,,inconnue',
    subscription + '-nouveau',
    subscription.replace('Active','Expired') + '-nouveau'
  );
  const plan = prepare(cases, ledger, choices(0, 1, 3));
  assert.deepEqual(plan.entries.map(row => row.action),
    ['conflict','review','out-of-scope','review','conflict','conflict']);
  assert.equal(prepare(fixture(permanent), ledger, choices(0), {scopeId:'test-b'}).counts.conflict, 1);
  assert.equal(prepare(fixture(permanent), ledger, [{rowIndex:0, productId:'test--other'}]).counts.conflict, 1);
});

test('validation du lot entier avant projection, avec contrôle des changements concurrents', () => {
  let value = '{}';
  const storage = {getItem: key => key === 'pluginlib.status.v2' ? value : null,
    setItem: () => assert.fail('Écriture inattendue')};
  const ledger = emptyILokSimulationLedger();
  const csv = fixture(permanent, permanent.replace('permanent', ''));
  const plan = prepare(csv, ledger, choices(0, 1), {storage});
  assert.throws(() => simulateILokImport(plan, {ledger, storage, confirmedRows:[0, 1]}), /vérification/);
  assert.deepEqual(ledger.rights, []);
  const next = simulateILokImport(plan, {ledger, storage, confirmedRows:[0]});
  assert.equal(next.rights.length, 1);
  value = '{"test--eq":"owned"}';
  assert.throws(() => simulateILokImport(plan, {ledger, storage, confirmedRows:[0]}), /a changé/);
  value = '{}';
  assert.throws(() => simulateILokImport(plan, {ledger:next, storage, confirmedRows:[0]}), /a changé/);
});
