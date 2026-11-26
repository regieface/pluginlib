/**
 * PATCH-10M — Présentation consultative des variantes d'une fiche pour une chaîne.
 *
 * Données fournies exclusivement par PATCH-10L (correspondances explicitement
 * confirmées) et par les formats de chaîne déclarés dans la session.
 * Aucun scan d'installation, aucune information de licence, aucune préselection,
 * aucune présomption de compatibilité effective avec le moteur LiveProfessor.
 * L'API NE CHOISIT PAS et n'active AUCUNE écriture native.
 */

const SIMPLE_BUS = new Set(['mono', 'stereo']);
const HOSTS = new Set(['AU', 'VST3']);
const STATUSES = new Set(['exemple-documente', 'declare-dans-fichier']);
const nonempty = s => typeof s === 'string' && s.length > 0 && s.trim() === s;

/**
 * @param {object} linked Aperçu previewRack2LibraryLinks(...) (PATCH-10L)
 * @param {{productId:string,chainInputFormat:string,chainOutputFormat:string}} options
 * @returns {object} Affichage neutre ; toute action sur le .rack2 reste interdite.
 */
export function previewRack2VariantChoices(linked, options) {
  if (!linked || !Array.isArray(linked.variants) || linked.persistent !== false ||
      linked.nativeWriteAuthorized !== false)
    throw new TypeError('Aperçu non persistant et en lecture seule PATCH-10L requis.');
  if (!options || !nonempty(options.productId) ||
      !nonempty(options.chainInputFormat) || !nonempty(options.chainOutputFormat))
    throw new TypeError('Fiche et formats de chaîne explicites requis.');

  const {productId,chainInputFormat,chainOutputFormat} = options;
  const knownBus = SIMPLE_BUS.has(chainInputFormat) &&
    SIMPLE_BUS.has(chainOutputFormat) && chainInputFormat === chainOutputFormat;
  const usedIds = new Set();
  const variants = [];
  for (const v of linked.variants) {
    if (!v || (v.productId !== null && !nonempty(v.productId)))
      throw new Error('Association produit invalide dans l’aperçu.');
    if (v.productId !== productId) continue;
    if (!nonempty(v.typeId) || usedIds.has(v.typeId) || !nonempty(v.nativeName) ||
        !HOSTS.has(v.hostFormat) || !STATUSES.has(v.identityStatus) ||
        v.resolutionStatus !== 'confirme' || !Array.isArray(v.instances) ||
        !(v.declaredBusVariant === null || SIMPLE_BUS.has(v.declaredBusVariant)) ||
        v.nativeWriteAuthorized !== false)
      throw new Error('Variante associée invalide ou non vérifiée.');
    usedIds.add(v.typeId);

    // Un libellé (m)/(s) est un indice documentaire, pas une preuve de bus réel.
    const channelIndication = !knownBus || v.declaredBusVariant === null ? 'indetermine' :
      v.declaredBusVariant === chainInputFormat ? 'libelle-correspond' : 'libelle-different';
    variants.push({
      typeId: v.typeId,
      nativeName: v.nativeName,
      hostFormat: v.hostFormat,
      declaredBusVariant: v.declaredBusVariant,
      nativeEditionLabel: v.nativeEditionLabel ?? null,
      identityStatus: v.identityStatus,
      channelIndication,
      instanceCount: v.instances.length,
      installed: null,
      licensed: null,
      nativeWriteAuthorized: false
    });
  }

  // L'ordre d'origine de l'inventaire est conservé. Aucune préférence, aucun tri
  // de « meilleure variante », aucune sélection automatique non validée.
  return {
    productId, chainInputFormat, chainOutputFormat,
    variants,
    variantCount: variants.length,
    suggestedTypeId: null,
    selectionRequired: variants.length > 0,
    sessionProvesInstallation: false,
    nativeWriteAuthorized: false,
    persistent: false
  };
}
