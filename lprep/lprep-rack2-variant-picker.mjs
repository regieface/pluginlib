/**
 * PATCH-10N — Décision d'interface pour le choix d'une variante native.
 *
 * Ne modifie ni session, ni catalogue, ni préférences persistées. Ne prétend
 * PAS valider l'installation, la licence, le bus audio ou la recette .rack2.
 * Ces quatre attestations indépendantes sont obligatoires pour qu'une variante
 * apparaisse comme sélectionnable dans l'interface future. La mutation native
 * reste exclusivement du ressort d'un moteur d'écriture validé séparément.
 */

const HOSTS = new Set(['AU', 'VST3']);
const nonempty = value => typeof value === 'string' && value.length > 0 && value.trim() === value;
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const tri = value => value === null || typeof value === 'boolean';

function assertPreference(preference) {
  if (!plain(preference) ||
    !(preference.hostFormat === null || HOSTS.has(preference.hostFormat)) ||
    !(preference.nativeEditionLabel === null || nonempty(preference.nativeEditionLabel)))
    throw new TypeError('Préférence de format et d’édition explicite requise.');
}

/**
 * Transforme une préférence confirmée en une nouvelle collection par fiche.
 * L'appelant ne doit l'enregistrer qu'après une insertion réussie et explicite.
 * Cette fonction n'utilise aucun stockage et ne confirme aucune installation.
 */
export function rememberRack2VariantPreference(current, productId, choice) {
  if (!plain(current) || !nonempty(productId) || !plain(choice))
    throw new TypeError('Collection, fiche et choix explicites requis.');
  const preference = {
    hostFormat: choice.hostFormat,
    nativeEditionLabel: choice.nativeEditionLabel
  };
  assertPreference(preference);
  for (const value of Object.values(current)) assertPreference(value);
  return {...current, [productId]: preference};
}

/**
 * @param {object} preview Sortie STRICTE de PATCH-10M (lecture seule).
 * @param {{readiness?:Array, preferences?:object}} options
 * readiness : attestation externe, liée à une identité complète, jamais déduite
 * du nom ou de la simple présence d'un plugin dans une session.
 * @returns {object} Plan d'affichage uniquement, toujours sans droit d'écriture.
 */
export function planRack2VariantPicker(preview, {readiness = [], preferences = {}} = {}) {
  if (!plain(preview) || !nonempty(preview.productId) ||
      preview.persistent !== false || preview.nativeWriteAuthorized !== false ||
      preview.sessionProvesInstallation !== false || !Array.isArray(preview.variants))
    throw new TypeError('Aperçu PATCH-10M en lecture seule requis.');
  if (!Array.isArray(readiness) || !plain(preferences))
    throw new TypeError('Attestations et préférences invalides.');
  for (const p of Object.values(preferences)) assertPreference(p);
  const pref = preferences[preview.productId] ?? {hostFormat:null, nativeEditionLabel:null};
  const byId = new Map();
  for (const record of readiness) {
    if (!plain(record) || !nonempty(record.typeId) || !nonempty(record.productId) ||
      !HOSTS.has(record.hostFormat) ||
      !tri(record.installed) || !tri(record.licensed) ||
      !tri(record.busCompatible) || !tri(record.nativeRecipeValidated) ||
      byId.has(record.typeId))
      throw new TypeError('Attestation de variante ambiguë ou invalide.');
    byId.set(record.typeId, record);
  }
  const seen = new Set();
  const variants = preview.variants.map(variant => {
    if (!plain(variant) || !nonempty(variant.typeId) || seen.has(variant.typeId) ||
      !nonempty(variant.nativeName) || !HOSTS.has(variant.hostFormat) ||
      variant.nativeWriteAuthorized !== false ||
      !(variant.installed === null && variant.licensed === null) ||
      !['libelle-correspond','libelle-different','indetermine'].includes(variant.channelIndication) ||
      !(variant.nativeEditionLabel === null || nonempty(variant.nativeEditionLabel)))
      throw new TypeError('Variante issue de l’aperçu non sûre.');
    seen.add(variant.typeId);
    const proof = byId.get(variant.typeId);
    if (proof && (proof.productId !== preview.productId || proof.hostFormat !== variant.hostFormat))
      throw new Error('Attestation contradictoire : fiche ou format natif différents.');
    let blockedReason = null;
    if (!proof || proof.installed !== true) blockedReason = 'installation-non-confirmee';
    else if (proof.licensed !== true) blockedReason = 'licence-non-confirmee';
    else if (variant.channelIndication !== 'libelle-correspond' || proof.busCompatible !== true)
      blockedReason = 'bus-non-valide';
    else if (proof.nativeRecipeValidated !== true) blockedReason = 'insertion-native-non-validee';
    return {
      typeId: variant.typeId,
      nativeName: variant.nativeName,
      hostFormat: variant.hostFormat,
      nativeEditionLabel: variant.nativeEditionLabel,
      declaredBusVariant: variant.declaredBusVariant,
      channelIndication: variant.channelIndication,
      selectable: blockedReason === null,
      blockedReason
    };
  });
  // Une attestation inconnue ne doit pas être introduite comme une nouvelle
  // variante de catalogue par simple déclaration externe.
  for (const id of byId.keys()) {
    if (!seen.has(id)) throw new Error('Attestation pour une variante absente de l’aperçu.');
  }
  const eligible = variants.filter(v => v.selectable);
  const rank = v => Number(pref.hostFormat !== null && v.hostFormat === pref.hostFormat) +
    Number(pref.nativeEditionLabel !== null && v.nativeEditionLabel === pref.nativeEditionLabel);
  const ranked = eligible.map((v,i)=>({v,i,score:rank(v)}))
    .sort((a,b)=>b.score-a.score || a.i-b.i);
  const winner = ranked[0];
  const uniquePreference = winner && winner.score > 0 &&
    (ranked.length === 1 || winner.score > ranked[1].score);
  // Avec plusieurs variantes, même une préférence univoque ne supprime jamais
  // le sélecteur : le choix explicite reste possible.
  return {
    productId: preview.productId,
    variants,
    availableCount: eligible.length,
    interaction: eligible.length === 0 ? 'indisponible' :
      eligible.length === 1 ? 'insertion-directe-a-confirmer' : 'ouvrir-selecteur',
    suggestedTypeId: eligible.length === 1 ? eligible[0].typeId :
      uniquePreference ? winner.v.typeId : null,
    selectionRequired: eligible.length > 1,
    nativeWriteAuthorized: false,
    executionPermitted: false,
    persistent: false
  };
}
