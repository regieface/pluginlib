export const PLUGIN_INCIDENT_PREFIX = 'lprep.plugin-incidents.v1:';

export function readPluginIncidents(storage, pluginId) {
  if (!storage) throw new Error('Stockage local indisponible.');
  const raw = storage.getItem(PLUGIN_INCIDENT_PREFIX + pluginId);
  const incidents = raw === null ? [] : JSON.parse(raw);
  if (!Array.isArray(incidents) || incidents.some(incident =>
    !incident || typeof incident.symptom !== 'string' || typeof incident.context !== 'string' ||
    (incident.retest !== null && typeof incident.retest !== 'string'))) {
    throw new Error('Historique des incidents illisible.');
  }
  return { raw, incidents };
}

export function savePluginIncident(storage, pluginId, expectedRaw, { symptom, context, retestIndex }) {
  const { raw, incidents } = readPluginIncidents(storage, pluginId);
  if (raw !== expectedRaw) throw new Error('Historique actualisé ailleurs. Recharge la fiche avant de poursuivre.');
  context = context.trim();
  if (!context) throw new Error('Indique l’hôte, la version et les conditions observées.');
  if (retestIndex === undefined) {
    symptom = symptom.trim();
    if (!symptom) throw new Error('Décris le symptôme observé.');
    incidents.push({ symptom, context, retest: null });
  } else {
    const incident = incidents[retestIndex];
    if (!incident || incident.retest !== null) throw new Error('Incident indisponible pour ce retest.');
    incident.retest = context;
  }
  storage.setItem(PLUGIN_INCIDENT_PREFIX + pluginId, JSON.stringify(incidents));
}

const PLUGIN_NOTES_PREFIX = 'lprep.plugin-notes.v1:';

export function readPluginNotes(storage, pluginId) {
  if (!storage) throw new Error('Stockage local indisponible.');
  const raw = storage.getItem(PLUGIN_NOTES_PREFIX + pluginId);
  if (raw === null) return { raw, notes: '', tags: '' };
  const value = JSON.parse(raw);
  if (typeof value?.notes !== 'string' || typeof value.tags !== 'string') {
    throw new Error('Notes personnelles illisibles.');
  }
  return { raw, notes: value.notes, tags: value.tags };
}

export function savePluginNotes(storage, pluginId, expectedRaw, { notes, tags }) {
  const { raw } = readPluginNotes(storage, pluginId);
  if (raw !== expectedRaw) throw new Error('Notes modifiées ailleurs. Recharge la fiche avant de poursuivre.');
  storage.setItem(PLUGIN_NOTES_PREFIX + pluginId, JSON.stringify({ notes, tags }));
}
