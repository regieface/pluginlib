/**
 * PATCH-10L — Aperçu de rapprochement entre variantes .rack2 et bibliothèque.
 *
 * Lecture seule, sans réseau, sans persistance, sans mutation des catalogues,
 * licences, instances ou états natifs. Un nom similaire n'est JAMAIS une preuve.
 * Toutes les décisions sont explicites et contrôlées par leur identité native.
 * Ce module n'est PAS un moteur d'insertion et n'autorise aucune écriture .rack2.
 */

const APPROVABLE = new Set(['exemple-documente', 'declare-dans-fichier']);
const HOST_FORMATS = new Set(['AU', 'VST3']);
const safeText = value => typeof value === 'string' && value.length > 0 && value.trim() === value;

/**
 * @typedef {{typeId:string, nativeName:string, hostFormat:string,
 *   declaredBusVariant:string|null, productId:string, confirmed:true}} ConfirmedLink
 */

/**
 * @param {object} inventory Résultat de inventoryRack2PluginVariants()
 * @param {object|Array} catalog Catalogue existant ou tableau de fiches
 * @param {ConfirmedLink[]} confirmations Décisions explicites en mémoire, non sauvegardées
 * @returns {object} Aperçu séparé des fichiers et de la bibliothèque.
 */
export function previewRack2LibraryLinks(inventory, catalog, confirmations = []) {
  if (!inventory || !Array.isArray(inventory.variants))
    throw new TypeError('Inventaire natif attendu.');
  const products = Array.isArray(catalog) ? catalog : catalog?.plugins;
  if (!Array.isArray(products) || !Array.isArray(confirmations))
    throw new TypeError('Catalogue et confirmations attendus.');

  const byProduct = new Map();
  for (const product of products) {
    if (!product || !safeText(product.id) || byProduct.has(product.id))
      throw new Error('Fiches de catalogue invalides ou identifiant produit répété.');
    byProduct.set(product.id, product);
  }
  const byNativeType = new Map();
  for (const variant of inventory.variants) {
    if (!variant || !Array.isArray(variant.instances))
      throw new Error('Variante native mal formée.');
    if (safeText(variant.typeId)) {
      if (byNativeType.has(variant.typeId))
        throw new Error('Identité native répétée dans l’inventaire.');
      byNativeType.set(variant.typeId, variant);
    }
  }

  const approved = new Map();
  for (const entry of confirmations) {
    if (!entry || entry.confirmed !== true || !safeText(entry.typeId) ||
        !safeText(entry.nativeName) || !safeText(entry.productId) ||
        !HOST_FORMATS.has(entry.hostFormat) ||
        !(entry.declaredBusVariant === null || ['mono', 'stereo'].includes(entry.declaredBusVariant)))
      throw new Error('Rapprochement non confirmé ou incomplet.');
    if (approved.has(entry.typeId))
      throw new Error('Plusieurs décisions pour une même variante native.');
    const variant = byNativeType.get(entry.typeId);
    if (!variant || !APPROVABLE.has(variant.identityStatus) ||
        !HOST_FORMATS.has(variant.hostFormat) ||
        variant.name !== entry.nativeName ||
        variant.hostFormat !== entry.hostFormat ||
        variant.declaredBusVariant !== entry.declaredBusVariant)
      throw new Error('La décision ne correspond pas à une variante native fiable.');
    const product = byProduct.get(entry.productId);
    if (!product || product.exclude === true || product.duplicateOf || product.recordType === 'instrument')
      throw new Error('Fiche produit absente, exclue, instrument ou doublon.');
    approved.set(entry.typeId, entry.productId);
  }

  const variants = inventory.variants.map(variant => {
    const productId = approved.get(variant.typeId) ?? null;
    return {
      typeId: variant.typeId ?? null,
      nativeName: variant.name ?? null,
      hostFormat: variant.hostFormat,
      declaredBusVariant: variant.declaredBusVariant ?? null,
      nativeEditionLabel: variant.nativeEditionLabel ?? null,
      identityStatus: variant.identityStatus,
      instances: variant.instances.map(instance => ({ ...instance })),
      productId,
      resolutionStatus: productId ? 'confirme' :
        variant.identityStatus === 'contradictoire' ? 'contradictoire' : 'a-verifier',
      installed: null, licensed: null, nativeWriteAuthorized: false
    };
  });
  return {
    appVersion: inventory.appVersion ?? null,
    variants,
    linkedCount: variants.filter(v => v.productId !== null).length,
    unresolvedCount: variants.filter(v => v.productId === null).length,
    warnings: [...(inventory.warnings || [])],
    persistent: false,
    nativeWriteAuthorized: false
  };
}
