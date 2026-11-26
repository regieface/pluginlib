/** PATCH-10C: conservative guards, no private .rack2 or proprietary AU blob in git.
 * Integration against the user's before/after LP fixture is run separately and
 * must not be confused with a synthetic test or generalized compatibility. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { rewriteRack2AddDonorF6, rewriteRack2AppendDonorF6, rewriteRack2AppendDonorRCompressor, rewriteRack2AppendDocumentedDonor, rewriteRack2ComposeTwoDonorF6 } from '../lprep/lprep-rack2-plugin-donor.mjs';

const nothing = new Uint8Array(0);
const unknown = Uint8Array.from({length: 512}, (_, i) => i % 256);

test('PATCH10B: refuse les sources absentes, tronquées et non binaires', () => {
  for (const source of [null, undefined, {}, 'fichier.rack2', nothing, unknown]) {
    assert.throws(() => rewriteRack2AddDonorF6(source, unknown));
  }
});
test('PATCH10B: refuse les donneurs absents, tronqués ou non binaires', () => {
  for (const donor of [null, undefined, {}, 'donneur.rack2', nothing, unknown]) {
    assert.throws(() => rewriteRack2AddDonorF6(unknown, donor));
  }
});
test('PATCH10B: ne modifie jamais les tampons source en cas de refus', () => {
  const source = unknown.slice(), donor = unknown.slice();
  assert.throws(() => rewriteRack2AddDonorF6(source, donor));
  assert.deepEqual(source, unknown);
  assert.deepEqual(donor, unknown);
});
test('PATCH10B: refuse explicitement les fichiers dépassant la limite native', () => {
  assert.throws(() => rewriteRack2AddDonorF6(new Uint8Array(32 * 1024 * 1024 + 1), unknown), /taille/);
});

// No proprietary AU chunks or user sessions are bundled in these tests.
// Real mono/stereo donor integrations are exercised separately on user-supplied fixtures.
test('PATCH10C: source ArrayBuffer incomplet et donneur incohérent sont refusés', () => {
  const source = unknown.buffer.slice(0, 128);
  const donor = unknown.buffer.slice(0, 256);
  assert.throws(() => rewriteRack2AddDonorF6(source, donor));
});
test('PATCH10C: refus ne modifie jamais les tableaux de données', () => {
  const source = unknown.slice(), donor = unknown.slice().reverse();
  const beforeSource = source.slice(), beforeDonor = donor.slice();
  assert.throws(() => rewriteRack2AddDonorF6(source, donor));
  assert.deepEqual(source, beforeSource);
  assert.deepEqual(donor, beforeDonor);
});


test('PATCH10F: empilement refuse un fichier invalide ou absent', () => {
  for (const x of [null, undefined, {}, '', nothing, unknown]) {
    assert.throws(() => rewriteRack2AppendDonorF6(x, unknown));
    assert.throws(() => rewriteRack2AppendDonorF6(unknown, x));
  }
});
test('PATCH10F: refus empilement ne modifie ni la source ni le donneur', () => {
  const source = unknown.slice(), donor = unknown.slice().reverse();
  const a = source.slice(), b = donor.slice();
  assert.throws(() => rewriteRack2AppendDonorF6(source, donor));
  assert.deepEqual(source, a);
  assert.deepEqual(donor, b);
});
test('PATCH10F: empilement refuse fichiers incomplets ou surdimensionnés', () => {
  assert.throws(() => rewriteRack2AppendDonorF6(unknown.buffer.slice(0, 100), unknown));
  assert.throws(() => rewriteRack2AppendDonorF6(new Uint8Array(32*1024*1024+1), unknown));
});

// PATCH-10H: dedicated real-fixture integrations run separately outside Git.
// These synthetic safety checks ship without private .rack2 data or AU chunks.
test('PATCH10H: RCompressor refuse les sources/donneurs non binaires', () => {
  for (const invalid of [null, undefined, {}, 'chemin.rack2', nothing, unknown]) {
    assert.throws(() => rewriteRack2AppendDonorRCompressor(invalid, unknown));
    assert.throws(() => rewriteRack2AppendDonorRCompressor(unknown, invalid));
  }
});
test('PATCH10H: les refus du RCompressor conservent les tampons', () => {
  const source = unknown.slice(), donor = unknown.slice().reverse();
  const oldSource = source.slice(), oldDonor = donor.slice();
  assert.throws(() => rewriteRack2AppendDonorRCompressor(source, donor));
  assert.deepEqual(source, oldSource); assert.deepEqual(donor, oldDonor);
});
test('PATCH10H: refuse un donneur tronqué et un fichier surdimensionné', () => {
  assert.throws(() => rewriteRack2AppendDonorRCompressor(unknown.buffer.slice(0, 100), unknown));
  assert.throws(() => rewriteRack2AppendDonorRCompressor(new Uint8Array(32*1024*1024+1), unknown));
});


// PATCH-10I: real fixture pair + byte-identical PATCH-10D comparison is run
// separately, without shipping proprietary AU states or user sessions to Git.
test('PATCH10I: composition refuse tout argument absent ou non binaire', () => {
  for (const bad of [null, undefined, {}, '', nothing, unknown]) {
    assert.throws(() => rewriteRack2ComposeTwoDonorF6(bad, unknown, unknown));
    assert.throws(() => rewriteRack2ComposeTwoDonorF6(unknown, bad, unknown));
    assert.throws(() => rewriteRack2ComposeTwoDonorF6(unknown, unknown, bad));
  }
});
test('PATCH10I: composition refuse les tableaux tronqués ou les fichiers trop volumineux', () => {
  assert.throws(() => rewriteRack2ComposeTwoDonorF6(unknown.buffer.slice(0, 80), unknown, unknown));
  assert.throws(() => rewriteRack2ComposeTwoDonorF6(new Uint8Array(32*1024*1024+1), unknown, unknown));
});
test('PATCH10I: un refus ne modifie aucun des trois tableaux en entrée', () => {
  const a = unknown.slice(), b = unknown.slice().reverse(), c = unknown.slice();
  const copies = [a.slice(), b.slice(), c.slice()];
  assert.throws(() => rewriteRack2ComposeTwoDonorF6(a, b, c));
  assert.deepEqual([a, b, c], copies);
});

// PATCH-10J keeps two explicit documented recipes, no general AU/VST3 factory.
test('PATCH10J: sélection automatique refuse tout fichier invalide', () => {
  for (const bad of [null, undefined, {}, '', nothing, unknown]) {
    assert.throws(() => rewriteRack2AppendDocumentedDonor(unknown, bad));
    assert.throws(() => rewriteRack2AppendDocumentedDonor(bad, unknown));
  }
});
test('PATCH10J: sélection automatique refuse un projet tronqué ou trop grand', () => {
  assert.throws(() => rewriteRack2AppendDocumentedDonor(unknown, unknown.buffer.slice(0, 50)));
  assert.throws(() => rewriteRack2AppendDocumentedDonor(unknown, new Uint8Array(32*1024*1024+1)));
});
test('PATCH10J: refus ne modifie aucun tampon', () => {
  const a=unknown.slice(), b=unknown.slice().reverse();
  const copies=[a.slice(),b.slice()];
  assert.throws(() => rewriteRack2AppendDocumentedDonor(a,b));
  assert.deepEqual([a,b],copies);
});
