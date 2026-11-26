/**
 * LOT-INSERT-04 — choix conservateur d'un modèle natif déjà vérifié pour la
 * session exacte. Le libellé de variante est documentaire, jamais une preuve
 * d'installation, de licence ni une nouvelle autorisation d'écriture.
 */
import { eligibleDonorsForSource } from './lprep-rack2-donor-vault.mjs';
import { describeRack2PluginVariant } from './lprep-rack2-plugin-variants.mjs';

const valid = s => typeof s === 'string' && s.length > 0 && s.trim() === s;
const plain = x => x && typeof x === 'object' && !Array.isArray(x);

export function planStoredRack2DonorChoices(records, {sourceHash, productId = null,
  targetChainId, preferences = {}, portableIds = [], crossSessionIds = []} = {}) {
  if (!valid(sourceHash) || !valid(targetChainId) || (productId !== null && !valid(productId)) ||
      !plain(preferences) || !Array.isArray(records) || !Array.isArray(portableIds) ||
      !Array.isArray(crossSessionIds) || crossSessionIds.some(id=>typeof id!=='string') ||
      portableIds.some(id => typeof id !== 'string'))
    throw new TypeError('Session, sélection de chaîne et préférences explicites requises.');
  const exact = eligibleDonorsForSource(records.filter(r => r.sourceHash === sourceHash), sourceHash);
  const portable = new Set(portableIds);
  const cross = new Set(crossSessionIds);
  if ([...cross].some(id=>portable.has(id))) throw new Error('Candidat portable et inter-session ambigu.');
  const selected = records.filter(r => r.sourceHash !== sourceHash && (portable.has(r.id) || cross.has(r.id)));
  const recordIds = new Set(records.map(r=>r.id));
  const exactIds = new Set(exact.map(r=>r.id));
  const externalIds = new Set([...portable,...cross].filter(id=>!exactIds.has(id)));
  // A verified AU attestation may also apply to the original before-file.
  // Such an exact-source record must not be counted twice as a second donor.
  if (recordIds.size !== records.length ||
      [...portable,...cross].some(id=>!recordIds.has(id)) ||
      selected.length !== externalIds.size)
    throw new Error('Candidats portables ou inter-session ambigus.');
  // A candidate stored for LAB use cannot be suggested as insertable.
  const all = [...exact, ...selected].filter(r=>
    r.qualificationStatus!=='read-only-au' || cross.has(r.id));
  const planned = all.filter(r => productId === null || r.productId === productId).map((r,index) => {
    const descriptor = describeRack2PluginVariant({typeId:r.pluginTypeId, name:r.pluginName},
      {appVersion:'2026.1.0'});
    if (descriptor.hostFormat !== r.hostFormat || descriptor.identityStatus === 'contradictoire')
      throw new Error('Format ou identité du modèle natif contradictoire.');
    const pref = preferences[r.productId];
    const score = (pref?.hostFormat === r.hostFormat ? 1 : 0) +
      (descriptor.nativeEditionLabel !== null &&
       pref?.nativeEditionLabel === descriptor.nativeEditionLabel ? 1 : 0);
    return {
      id:r.id, productId:r.productId, pluginName:r.pluginName,
      hostFormat:r.hostFormat, nativeEditionLabel:descriptor.nativeEditionLabel,
      declaredBusVariant:descriptor.declaredBusVariant, chainName:r.chainName,
      chainId:r.chainId, targetMatches:r.chainId === targetChainId || cross.has(r.id),
      portable:portable.has(r.id), crossSession:cross.has(r.id),
      exact:r.sourceHash === sourceHash,
      score, index, // préférence : ordre d'affichage seulement, jamais droit d'écriture
      description:`${r.pluginName} · ${r.hostFormat} → ${r.chainName}` +
        (cross.has(r.id) ? ' · autre session · greffe structurale contrôlée' :
          portable.has(r.id) ? ' · métadonnées vérifiées' : '')
    };
  });
  planned.sort((a,b)=>Number(b.targetMatches)-Number(a.targetMatches) ||
    Number(b.exact)-Number(a.exact) || b.score-a.score || a.index-b.index);
  const matched = planned.filter(r => r.targetMatches);
  const first = matched[0];
  const uniquePreferred = first && first.score > 0 &&
    (matched.length === 1 || first.score > matched[1].score);
  return {
    options:planned,
    targetCount:matched.length,
    suggestedId: matched.length === 1 ? matched[0].id : uniquePreferred ? first.id : null,
    // Aucun choix ne vaut confirmation ni licence et le moteur natif demeure juge.
    requiresConfirmation:true,
    nativeWriteAuthorized:false
  };
}
