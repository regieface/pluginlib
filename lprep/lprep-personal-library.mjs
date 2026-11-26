/**
 * BIB-03 — Projection consultative de la bibliothèque personnelle unifiée.
 * Sources des droits : collection historique et registre individuel iLok V1.
 * Source des installations : observations de scan persistées et liens manuels.
 * Les entrées locales non identifiées sont des fiches MINIMALES, non insérables.
 * Aucun rapprochement automatique de noms, aucune création de licence.
 */
import { readCollectionStorage } from '../collection-storage.mjs';
import { normalizeCollection, collectionStatus } from '../collection.mjs';
import { validateILokBackupDocument } from './lprep-ilok-backup-file.mjs';
import { installationEvidenceUnits, personalInstallationEvidenceIndex,
  validatePersonalInstallationsState } from './lprep-personal-installations.mjs';

const eligible = product => product && !product.exclude && !product.duplicateOf &&
  product.recordType !== 'instrument';
const active = status => status === 'owned' || status === 'subscription';
const knownKinds = new Set(['permanent', 'subscription', 'trial', 'rental']);

function indexILokRights(document) {
  const index = new Map();
  if (!document) return index;
  validateILokBackupDocument(document);
  for (const right of document.ledger.rights) {
    let status = 'review';
    if (right.externalReference && knownKinds.has(right.kind)) {
      if (right.status === 'expired' || right.status === 'suspended') status = right.status;
      // Les échéances V1 sont locales sans fuseau attesté. Ne pas les
      // comparer à l’horloge du navigateur en présumant le fuseau de l’export.
      if (right.status === 'active' && right.kind === 'permanent' && right.expiration === null)
        status = 'active';
    }
    if (!index.has(right.productId)) index.set(right.productId, new Set());
    index.get(right.productId).add(status);
  }
  return index;
}

/**
 * @param {object} catalog catalogue historique chargé, source d'IDs de fiche
 * @param {Storage|object} storage stockage existant de droits, lecture seule
 * @param {object} state inventaire + associations confirmées BIB-02
 * @param {{licenseActive?:boolean, installationPresent?:boolean, ilokDocument?:object}} filters
 * @returns {{rows:Array,counts:object}} éléments affichables ; rien n'est écrit
 */
export function projectPersonalLibrary(catalog, storage, state,
  { licenseActive = true, installationPresent = true, ilokDocument = null } = {}) {
  if (!Array.isArray(catalog?.plugins) || !Array.isArray(catalog?.plans))
    throw new TypeError('Catalogue existant requis.');
  if (typeof licenseActive !== 'boolean' || typeof installationPresent !== 'boolean')
    throw new TypeError('Filtres invalides.');
  const safe = validatePersonalInstallationsState(state);
  const collection = normalizeCollection(readCollectionStorage(storage),catalog.plugins,catalog.plans);
  const evidence = personalInstallationEvidenceIndex(safe);
  const ilokIndex = indexILokRights(ilokDocument);
  const products = new Map();
  const rows = [];
  for (const plugin of catalog.plugins) {
    if (!eligible(plugin)) continue;
    if (products.has(plugin.id)) throw new Error('ID de fiche catalogue dupliqué.');
    products.set(plugin.id,plugin);
    const licenseStatus = collectionStatus(plugin,collection,catalog.plans);
    const ilokStatuses = [...(ilokIndex.get(plugin.id) || [])].sort();
    const historicalActive = active(licenseStatus);
    const ilokActive = ilokStatuses.includes('active');
    const licenseDisagreement = historicalActive && (ilokStatuses.includes('expired') || ilokStatuses.includes('suspended')) ||
      ilokActive && ['former', 'not_owned'].includes(licenseStatus);
    const installed = ['au-observe','bundle-vst3-observe'].includes(evidence.get(plugin.id)?.status);
    const retained = licenseStatus !== 'unknown' || evidence.has(plugin.id) || ilokStatuses.length > 0;
    if (!retained) continue; // Ne pas réintroduire le catalogue général entier.
    const licensed = historicalActive || ilokActive;
    if (licenseActive && !licensed || installationPresent && !installed) continue;
    rows.push({plugin,source:'catalog',licensed,installed,licenseStatus,ilokStatuses,licenseDisagreement,
      nativeWriteAuthorized:false,licenseVerifiedByHost:false});
  }
  // Un scan ne prouve pas l'identité d'un produit : chaque unité non rapprochée
  // devient une fiche MINIMALE distincte (sans identité fabricant inventée).
  // La clé de l'observation, y compris son scope, préserve l'identité et l'historique.
  const linked = new Set(safe.links.map(item=>item.key));
  const unique = new Set();
  for (const unit of installationEvidenceUnits(safe.inventory)) {
    if (linked.has(unit.key) || unique.has(unit.key)) continue;
    // Audio Unit de type MusicDevice : instrument explicite, hors périmètre.
    // Une identité VST3 sans catégorie reste à vérifier, jamais déclarée effet.
    if (unit.kind === 'au-component' && JSON.parse(unit.key)[5] === 'aumu') continue;
    unique.add(unit.key);
    if (licenseActive) continue; // Aucune licence attestée par une observation.
    const localPlugin = {id:`local-observation:${unit.key}`,name:unit.label,
      vendor:'Fabricant et nature à vérifier',recordType:'unknown',catalogStatus:'unknown'};
    rows.push({plugin:localPlugin,source:'observation',licensed:false,installed:true,
      installationFormat:unit.format,linkable:unit.linkable,
      licenseStatus:'unknown',nativeWriteAuthorized:false,licenseVerifiedByHost:false});
  }
  return {rows,counts:{total:rows.length,existing:rows.filter(r=>r.source==='catalog').length,
    observations:rows.filter(r=>r.source==='observation').length},
    nativeWriteAuthorized:false};
}
