import test from 'node:test';
import assert from 'node:assert/strict';
import { PLUGIN_INCIDENT_PREFIX, readPluginIncidents, readPluginNotes, savePluginIncident, savePluginNotes } from '../lprep/lprep-plugin-observations.mjs';

test('un retest ciblé conserve les incidents de la fiche et les observations des autres produits', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const read = (id = 'a') => readPluginIncidents(storage, id);
  const save = (data, id = 'a', raw = read(id).raw) => savePluginIncident(storage, id, raw, data);
  save({ symptom: 'Craquement', context: 'LiveProfessor, v1, 48 kHz' });
  const old = read().raw;
  save({ symptom: 'Gel', context: 'LiveProfessor, v2, 96 kHz' });
  save({ symptom: 'Autre', context: 'LiveProfessor, v1, 48 kHz' }, 'b');
  assert.throws(() => save({ retestIndex: 0, context: 'Retest réussi' }, 'a', old), /actualisé/);
  assert.throws(() => save({ retestIndex: 0, context: ' ' }), /conditions/);
  save({ retestIndex: 0, context: 'LiveProfessor, v2, 48 kHz' });
  assert.deepEqual(read().incidents, [
    { symptom: 'Craquement', context: 'LiveProfessor, v1, 48 kHz', retest: 'LiveProfessor, v2, 48 kHz' },
    { symptom: 'Gel', context: 'LiveProfessor, v2, 96 kHz', retest: null }
  ]);
  assert.equal(read('b').incidents[0].retest, null);
  const key = PLUGIN_INCIDENT_PREFIX + 'a';
  values.set(key, '{}');
  assert.throws(() => savePluginIncident(storage, 'a', '{}', { symptom: 'Nouveau', context: 'Tests' }), /illisible/);
  assert.equal(values.get(key), '{}');
});

test('les notes et étiquettes libres sont indépendantes des incidents et des autres fiches', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const observation = { notes: 'Deux lignes\nRéglage favori', tags: 'voix, live' };
  savePluginNotes(storage, 'a', null, observation);
  const stored = readPluginNotes(storage, 'a');
  assert.deepEqual({ notes: stored.notes, tags: stored.tags }, observation);
  assert.throws(() => savePluginNotes(storage, 'a', null, { notes: '', tags: '' }), /modifiées ailleurs/);
  assert.deepEqual(readPluginNotes(storage, 'b'), { raw: null, notes: '', tags: '' });
  assert.deepEqual(readPluginIncidents(storage, 'a').incidents, []);
});
