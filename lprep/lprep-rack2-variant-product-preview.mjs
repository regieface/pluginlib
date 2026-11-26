/**
 * PATCH-10P — rapprochement consultatif entre variantes d'un fichier LP et
 * fiches de bibliothèque, sur confirmation explicite et non persistante.
 *
 * IMPORTANT : les noms semblables n'ont aucune valeur de preuve. Les attestations
 * d'installation, de licence, de bus et de recette native ne sont pas accessibles
 * à ce composant. Aucune insertion n'est donc jamais autorisée par ce module.
 */
import {previewRack2LibraryLinks} from './lprep-rack2-library-link.mjs';
import {previewRack2VariantChoices} from './lprep-rack2-variant-choices.mjs';
import {planRack2VariantPicker} from './lprep-rack2-variant-picker.mjs';

const nonempty = value => typeof value === 'string' && value.length > 0 && value.trim() === value;

/**
 * @param {{inventory:object,catalog:object|Array,confirmations:Array,
 * productId:string,chainInputFormat:string,chainOutputFormat:string,
 * preferences?:object}} args
 */
export function previewRack2ProductVariants({
  inventory, catalog, confirmations = [], productId,
  chainInputFormat, chainOutputFormat, preferences = {}
} = {}) {
  if (!nonempty(productId) || !nonempty(chainInputFormat) || !nonempty(chainOutputFormat))
    throw new TypeError('Fiche de bibliothèque et formats explicites requis.');
  // La validation de l'identité native + de la fiche vient de PATCH-10L.
  const linked = previewRack2LibraryLinks(inventory, catalog, confirmations);
  // PATCH-10M conserve les variantes distinctes ; le suffixe de canal reste un indice.
  const choices = previewRack2VariantChoices(linked, {
    productId, chainInputFormat, chainOutputFormat
  });
  // Nous ne disposons d'AUCUNE preuve indépendante d'installation, licence,
  // bus ou recette. Ne jamais fabriquer une attestation à partir du catalogue,
  // de la présence dans la session ou des préférences de l'utilisateur.
  const plan = planRack2VariantPicker(choices, {readiness:[], preferences});
  if (plan.executionPermitted !== false || plan.nativeWriteAuthorized !== false ||
      plan.availableCount !== 0 || plan.interaction !== 'indisponible')
    throw new Error('Un aperçu consultatif ne peut autoriser une insertion native.');
  return {
    productId,
    variants: plan.variants.map(variant => ({...variant})),
    linkedCount: choices.variantCount,
    unresolvedCount: linked.unresolvedCount,
    warnings: [...linked.warnings],
    chainInputFormat, chainOutputFormat,
    selectionRequired: false,
    interaction: 'indisponible',
    nativeWriteAuthorized: false,
    executionPermitted: false,
    persistent: false
  };
}
