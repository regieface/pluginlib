/**
 * PATCH-10K — Inventaire STRICTEMENT EN LECTURE des variantes de plugins
 * présentes dans un fichier LiveProfessor .rack2.
 *
 * Identité native != fiche de bibliothèque != licence/installation != autorisation
 * d'insertion. Aucune inspection des chunks AU/VST3, aucune écriture, aucun
 * rapprochement automatique entre « F6 » et « F6-RTA ».
 *
 * Les identités connues ci-dessous proviennent exclusivement des trois
 * références LP 2026.1.0 ayant fait l'objet de recettes spécifiques. Elles
 * n'autorisent PAS l'insertion hors des garde-fous du moteur donneur.
 */
import { readRack2Project } from './lprep-rack2-reader.mjs';

export const DOCUMENTED_PLUGIN_VARIANTS = Object.freeze([
  Object.freeze({
    typeId: 'AudioUnit-F6-RTA (m)-f8604374-5b426b63',
    name: 'F6-RTA (m)', hostFormat: 'AU', declaredBusVariant: 'mono',
    evidence: 'LP 2026.1.0 · KICK mono · PATCH-10A'
  }),
  Object.freeze({
    typeId: 'AudioUnit-F6-RTA (s)-29d572e-5b426b7d',
    name: 'F6-RTA (s)', hostFormat: 'AU', declaredBusVariant: 'stereo',
    evidence: 'LP 2026.1.0 · OH stéréo · PATCH-10C'
  }),
  Object.freeze({
    typeId: 'AudioUnit-RCompressor (m)-371320d3-5f547263',
    name: 'RCompressor (m)', hostFormat: 'AU', declaredBusVariant: 'mono',
    evidence: 'LP 2026.1.0 · KICK mono · PATCH-10G'
  })
]);

const documentedById = new Map(DOCUMENTED_PLUGIN_VARIANTS.map(entry => [entry.typeId, entry]));
const AU_ID = /^AudioUnit-(.+)-([0-9a-fA-F]{1,8})-([0-9a-fA-F]{8})$/;
const CHANNEL_TAG = / \(([ms])\)$/;

/**
 * @param {{typeId?:string|null,name?:string|null,id?:string|null}} plugin
 * @param {{appVersion?:string}} context  Provenance de la session (pas une preuve d'installation).
 * @returns {object} Métadonnées descriptives ; jamais une autorisation d'écriture.
 */
export function describeRack2PluginVariant(plugin, context = {}) {
  if (!plugin || typeof plugin !== 'object' || Array.isArray(plugin))
    throw new TypeError('Plugin natif attendu.');
  const typeId = typeof plugin.typeId === 'string' && plugin.typeId ? plugin.typeId : null;
  const name = typeof plugin.name === 'string' && plugin.name ? plugin.name : null;
  const hostFormat = typeId?.startsWith('AudioUnit-') ? 'AU' :
    typeId?.startsWith('VST3-') ? 'VST3' : 'inconnu';
  const parsedAU = hostFormat === 'AU' ? AU_ID.exec(typeId) : null;
  const embeddedName = parsedAU?.[1] ?? null;
  const identityConflict = embeddedName !== null && name !== null && embeddedName !== name;
  const matchingName = embeddedName !== null && name === embeddedName;
  const declaredChannel = matchingName ? CHANNEL_TAG.exec(embeddedName)?.[1] : null;
  const declaredBusVariant = declaredChannel === 'm' ? 'mono' :
    declaredChannel === 's' ? 'stereo' : null;
  const documented = documentedById.get(typeId);
  const documentedExample = context.appVersion === '2026.1.0' &&
    documented?.name === name && documented.declaredBusVariant === declaredBusVariant;
  return {
    typeId, name, hostFormat,
    declaredBusVariant, // Simple libellé de la variante AU ; pas une preuve de compatibilité bus.
    nativeEditionLabel: matchingName ? embeddedName.replace(CHANNEL_TAG, '') : null,
    identityStatus: identityConflict ? 'contradictoire' :
      documentedExample ? 'exemple-documente' : matchingName ? 'declare-dans-fichier' : 'inconnu',
    evidence: documentedExample ? documented.evidence : null,
    productId: null, // Le lien avec la fiche unique exige une correspondance validée séparément.
    installed: null, // Impossible à déduire d'un fichier de session.
    licensed: null, // Impossible à déduire d'un fichier de session.
    nativeWriteAuthorized: false // Le contrôle d'écriture dépend d'une recette et d'un donneur complets.
  };
}

/** Inventaire de session sans mutation du fichier ni de ses états opaques. */
export function inventoryRack2PluginVariants(source) {
  const project = readRack2Project(source);
  const groups = new Map();
  const warnings = [];
  const seenInstanceIds = new Set();
  project.chains.forEach((chain, chainIndex) => {
    chain.plugins.forEach((plugin, index) => {
      const descriptor = describeRack2PluginVariant(plugin, { appVersion: project.appVersion });
      const key = descriptor.typeId === null ? `missing:${chainIndex}:${index}` : `id:${descriptor.typeId}`;
      if (!groups.has(key)) groups.set(key, { ...descriptor, instances: [] });
      const group = groups.get(key);
      if (group.name !== descriptor.name || group.identityStatus !== descriptor.identityStatus)
        warnings.push(`Identité contradictoire pour le type natif : ${descriptor.typeId ?? 'absent'}`);
      if (descriptor.identityStatus === 'contradictoire')
        warnings.push(`Nom du plugin incompatible avec son identifiant sur ${chain.name}.`);
      if (plugin.id && seenInstanceIds.has(plugin.id))
        warnings.push(`Identifiant d'instance répété sur ${chain.name}.`);
      if (plugin.id) seenInstanceIds.add(plugin.id);
      group.instances.push({
        id: plugin.id ?? null,
        chainId: chain.id,
        chainName: chain.name,
        chainInputFormat: chain.inputFormat,
        chainOutputFormat: chain.outputFormat,
        order: index
      });
    });
  });
  return {
    appVersion: project.appVersion,
    projectFileVersion: project.projectFileVersion,
    pluginInstanceCount: project.pluginCount,
    variants: [...groups.values()],
    warnings
  };
}
