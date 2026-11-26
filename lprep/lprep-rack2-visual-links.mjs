/**
 * VISUELS-41 — Liaison d'ILLUSTRATION volontaire, valable uniquement tant que
 * le même constructeur .rack2 est ouvert. Aucune heuristique de nom, aucun
 * stockage, aucune incidence sur les droits, le moteur natif ou les chunks.
 */
import { previewRack2LibraryLinks } from './lprep-rack2-library-link.mjs';

/**
 * VISUELS-42 — registre documentaire STRICT, exclusivement pour des IDs AU
 * déjà attestés. Il ne sert JAMAIS à qualifier une insertion, une installation
 * ou une licence et ne modifie aucun fichier de session.
 * Le fabricant ET la désignation officielle doivent correspondre à une fiche
 * unique du catalogue. Pas de rapprochement flou ni de repli par simple nom.
 */
const DOCUMENTED_IMAGES = Object.freeze([
  {typeId:'AudioUnit-F6-RTA (m)-f8604374-5b426b63', nativeName:'F6-RTA (m)',
    vendor:['Waves'], names:['F6 Floating-Band Dynamic EQ','F6','Waves F6']},
  {typeId:'AudioUnit-F6-RTA (s)-29d572e-5b426b7d', nativeName:'F6-RTA (s)',
    vendor:['Waves'], names:['F6 Floating-Band Dynamic EQ','F6','Waves F6']},
  {typeId:'AudioUnit-RCompressor (m)-371320d3-5f547263', nativeName:'RCompressor (m)',
    vendor:['Waves'], names:['Renaissance Compressor','Waves Renaissance Compressor']},
  {typeId:'AudioUnit-ValhallaFreqEcho-b335815f-48404a7e', nativeName:'ValhallaFreqEcho',
    vendor:['Valhalla DSP','ValhallaDSP'],
    names:['ValhallaFreqEcho','Valhalla Freq Echo','Valhalla FreqEcho']}
]);
const nameKey = value => typeof value === 'string' ?
  value.normalize('NFKC').trim().toLowerCase().replace(/[\s\-]+/g,'') : '';
const validIllustration = product => product && !product.exclude &&
  !product.duplicateOf && product.recordType !== 'instrument' &&
  typeof product.image === 'string' && !!product.image.trim();

/** Un aperçu automatique est documenté mais NON CONFIRMÉ comme identité produit. */
export function previewDocumentedRack2Illustration(nativePlugin, catalogById) {
  if (!nativePlugin || nativePlugin.format !== 'AU' || !(catalogById instanceof Map)) return null;
  const documentation = DOCUMENTED_IMAGES.find(entry =>
    nativePlugin.typeId === entry.typeId && nativePlugin.name === entry.nativeName);
  if (!documentation) return null;
  const vendors = new Set(documentation.vendor.map(nameKey));
  const titles = new Set(documentation.names.map(nameKey));
  const candidates = [...catalogById.values()].filter(product =>
    product && !product.exclude && !product.duplicateOf && product.recordType !== 'instrument' &&
    vendors.has(nameKey(product.vendor)) && titles.has(nameKey(product.name)));
  // Plusieurs fiches sont une ambiguïté, pas un signal pour choisir la première.
  return candidates.length === 1 && validIllustration(candidates[0]) ? candidates[0] : null;
}

export function createRack2VisualLinks() {
  let workspace = null;
  let links = [];
  const active = current => current && current === workspace;
  return {
    begin(current) {
      if (!current || typeof current !== 'object') throw new TypeError('Constructeur natif absent.');
      workspace = current;
      links = [];
    },
    end() { workspace = null; links = []; },
    list(current) { return active(current) ? links.map(link => ({ ...link })) : []; },
    confirm(current, inventory, catalog, nativeTypeId, productId) {
      if (!active(current)) throw new Error('La session LiveProfessor a changé.');
      if (typeof nativeTypeId !== 'string' || !nativeTypeId ||
          typeof productId !== 'string' || !productId)
        throw new Error('Une variante et une fiche doivent être choisies.');
      const variant = inventory?.variants?.find(v => v.typeId === nativeTypeId);
      const product = catalog?.plugins?.find(p => p.id === productId);
      if (!variant || !product || !current.chains?.some(chain => chain.plugins?.some(plugin =>
        plugin.typeId === variant.typeId && plugin.name === variant.name &&
        plugin.format === variant.hostFormat)))
        throw new Error('Variante ou fiche absente de cette session.');
      const candidate = {typeId:variant.typeId, nativeName:variant.name,
        hostFormat:variant.hostFormat, declaredBusVariant:variant.declaredBusVariant,
        productId:product.id, confirmed:true};
      const next = [...links.filter(link => link.typeId !== candidate.typeId),candidate];
      // Validation métier avant mutation de la liaison visuelle. Un nom similaire
      // ne suffit jamais : identité native + confirmation explicite requises.
      previewRack2LibraryLinks(inventory,catalog,next);
      links = next;
      return { ...candidate };
    },
    hasLink(current, nativePlugin) {
      return !!(active(current) && nativePlugin && links.some(item =>
        item.typeId === nativePlugin.typeId && item.nativeName === nativePlugin.name &&
        item.hostFormat === nativePlugin.format));
    },
    autoForTile(current, nativePlugin, catalogById) {
      return active(current) ? previewDocumentedRack2Illustration(nativePlugin,catalogById) : null;
    },
    forTile(current, nativePlugin, catalogById) {
      if (!active(current) || !nativePlugin || !(catalogById instanceof Map)) return null;
      const link = links.find(item => item.typeId === nativePlugin.typeId &&
        item.nativeName === nativePlugin.name && item.hostFormat === nativePlugin.format);
      if (!link) return null;
      const product = catalogById.get(link.productId);
      return product && !product.exclude && !product.duplicateOf &&
        product.recordType !== 'instrument' && typeof product.image === 'string' &&
        product.image.trim() ? product : null;
    }
  };
}
