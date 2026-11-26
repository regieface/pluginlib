/**
 * LOT-BIB-01 — import consultatif d'un inventaire local AU/VST3 sans chemins.
 * Contrat commun navigateur/Node, aucune déclaration de licence ni d'écriture native.
 * Le fichier importé reste en mémoire. Aucun nom ne devient une correspondance
 * de produit, de variante LiveProfessor ou une preuve de compatibilité.
 */
const FORMATS = new Set(['AU', 'VST3']);
const SCOPES = new Set(['systeme', 'utilisateur', 'test']);
const STATES = new Set(['lu', 'indisponible']);
const clean = x => typeof x === 'string' && x.length > 0 && x.length <= 512 && x.trim() === x &&
  !/[\u0000-\u001f\u007f]/.test(x);
const optional = x => x === null || clean(x);
const empty = x => x && typeof x === 'object' && !Array.isArray(x);
const safeComponent = c => empty(c) && ['type', 'subType', 'manufacturer', 'name'].every(k => optional(c[k]));

export function validateLocalInstallationsExport(value) {
  if (!empty(value) || value.schema !== 1 || value.kind !== 'lprep-local-installations' ||
      value.source !== 'macos-bundle-scan' || typeof value.complete !== 'boolean' ||
      value.provesLicense !== false || value.provesHostCompatibility !== false ||
      value.provesNativeIdentity !== false || value.nativeWriteAuthorized !== false ||
      !Array.isArray(value.entries) || value.entries.length > 50000 ||
      !empty(value.counts) || !Number.isSafeInteger(value.counts.AU) ||
      !Number.isSafeInteger(value.counts.VST3) || !Number.isSafeInteger(value.counts.total) ||
      value.counts.AU < 0 || value.counts.VST3 < 0 ||
      value.counts.AU + value.counts.VST3 !== value.counts.total ||
      value.entries.length !== value.counts.total)
    throw new Error('Inventaire local absent, incomplet ou incompatible avec le contrat sécurisé.');
  const observed = new Set();
  let au = 0, vst = 0;
  for (const entry of value.entries) {
    if (!empty(entry) || !FORMATS.has(entry.format) || !SCOPES.has(entry.scope) ||
        !clean(entry.bundleName) || !optional(entry.bundleId) ||
        !optional(entry.reportedName) || !STATES.has(entry.metadataStatus) ||
        entry.installationObserved !== true || entry.licenseStatus !== 'inconnu' ||
        entry.nativeWriteAuthorized !== false || !Array.isArray(entry.auComponents) ||
        entry.auComponents.length > 100 || !entry.auComponents.every(safeComponent) ||
        (entry.format === 'VST3' && entry.auComponents.length !== 0) ||
        Object.hasOwn(entry, 'bundlePath') || Object.hasOwn(entry, 'nativeTypeId'))
      throw new Error('Une observation contient des données invalides ou une conclusion interdite.');
    // Un même nom peut exister dans les dossiers système ET utilisateur, mais pas deux fois dans un même dossier.
    const key = JSON.stringify([entry.format, entry.scope, entry.bundleName]);
    if (observed.has(key)) throw new Error('Bundle répété dans la même origine.');
    observed.add(key);
    if (entry.format === 'AU') au++; else vst++;
  }
  if (au !== value.counts.AU || vst !== value.counts.VST3)
    throw new Error('Compteurs de formats contradictoires.');
  // Retour en profondeur sur une copie détachée : ne jamais conserver l'objet appelant.
  return {
    schema:1, kind:value.kind, source:value.source, complete:value.complete,
    counts:{AU:au,VST3:vst,total:au+vst},
    entries:value.entries.map(e => ({format:e.format,scope:e.scope,bundleName:e.bundleName,
      bundleId:e.bundleId,reportedName:e.reportedName,metadataStatus:e.metadataStatus,
      installationObserved:true,licenseStatus:'inconnu',nativeWriteAuthorized:false,
      auComponents:e.auComponents.map(c => ({type:c.type,subType:c.subType,
        manufacturer:c.manufacturer,name:c.name}))})),
    provesLicense:false,provesHostCompatibility:false,provesNativeIdentity:false,
    nativeWriteAuthorized:false
  };
}

function searchText(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fr');
}
export function searchLocalInstallations(report, {query = '', format = '', limit = 100, offset = 0} = {}) {
  if (!report || report.kind !== 'lprep-local-installations' || !Array.isArray(report.entries))
    throw new TypeError('Inventaire valide requis.');
  if (typeof query !== 'string' || query.length > 256 || !['', 'AU', 'VST3'].includes(format) ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 500 ||
      !Number.isSafeInteger(offset) || offset < 0)
    throw new TypeError('Critères de recherche invalides.');
  const needle = searchText(query.trim());
  let matches = 0;
  const entries = [];
  for (const e of report.entries) {
    if (format && e.format !== format) continue;
    if (needle && !searchText([e.bundleName,e.bundleId||'',e.reportedName||'',
      ...e.auComponents.flatMap(c => [c.name ?? '', c.manufacturer ?? '', c.subType ?? '', c.type ?? ''])].join(' ')).includes(needle)) continue;
    matches++;
    if (matches > offset && entries.length < limit) entries.push(e);
  }
  return {matches, entries, truncated:matches > offset + entries.length, nativeWriteAuthorized:false,
    licenseAttested:false, identitiesLinked:false};
}
