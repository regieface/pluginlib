/**
 * PATCH-10R — Résumé minimal du scanner local PATCH-10Q.
 * Lecture seule. Ne révèle pas les chemins ni les identités des bundles dans
 * le résumé ; ne classe aucune fiche ; n'affirme aucune licence / compatibilité.
 * Le rapport brut reste uniquement en mémoire pendant ce calcul.
 */
const formats = new Set(['AU','VST3']);
const scopes = new Set(['systeme','utilisateur','test']);
const statuses = new Set(['lu','absent','non-lisible']);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);

export function summarizeMacPluginScanReport(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report) ||
      report.schema !== 1 || report.platform !== 'darwin' ||
      report.scanType !== 'presence-de-bundles' ||
      !Array.isArray(report.roots) || !Array.isArray(report.plugins) ||
      !Array.isArray(report.warnings) || typeof report.complete !== 'boolean' ||
      report.provesLicense !== false || report.provesHostCompatibility !== false ||
      report.provesNativeIdentity !== false || report.nativeWriteAuthorized !== false)
    throw new TypeError('Rapport de scan PATCH-10Q non reconnu ou non sûr.');
  if (report.roots.length > 16 || report.plugins.length > 50000 || report.warnings.length > 50000)
    throw new Error('Rapport de scan anormalement volumineux.');
  const roots={AU:{lu:0,absent:0,'non-lisible':0},VST3:{lu:0,absent:0,'non-lisible':0}};
  for(const r of report.roots){
    if(!r || !formats.has(r.format) || !scopes.has(r.scope) || !statuses.has(r.status) ||
       typeof r.root !== 'string' || !r.root.startsWith('/'))
      throw new Error('Dossier de scan mal formé.');
    roots[r.format][r.status]++;
  }
  if (report.complete !== report.roots.every(r=>r.status!=='non-lisible'))
    throw new Error('Indicateur de complétude contradictoire.');
  const byFormat={AU:0,VST3:0};
  let metadataRead=0, metadataUnavailable=0, declaredAuComponents=0;
  let systemBundles=0, userBundles=0, testBundles=0;
  const observed=new Set();
  for (const p of report.plugins) {
    if (!p || !formats.has(p.format) || !scopes.has(p.scope) ||
        typeof p.bundleName !== 'string' || !p.bundleName ||
        typeof p.bundlePath !== 'string' || !p.bundlePath.startsWith('/') ||
        !Array.isArray(p.auComponents) ||
        !['lu','indisponible'].includes(p.metadataStatus) ||
        p.installationObserved !== true || p.licenseStatus !== 'inconnu' ||
        p.liveProfessorLoadStatus !== 'inconnu' || p.nativeTypeId !== null ||
        p.nativeInsertAuthorized !== false)
      throw new Error('Observation incompatible avec le contrat PATCH-10Q.');
    if (p.format==='VST3' && p.auComponents.length)
      throw new Error('Déclaration Audio Unit inattendue pour VST3.');
    const key=`${p.format}:${p.bundlePath}`;
    if(observed.has(key)) throw new Error('Bundle répété dans le même format.');
    observed.add(key);
    byFormat[p.format]++;
    if(p.scope==='systeme')systemBundles++;
    if(p.scope==='utilisateur')userBundles++;
    if(p.scope==='test')testBundles++;
    if(p.metadataStatus==='lu')metadataRead++; else metadataUnavailable++;
    declaredAuComponents+=p.auComponents.length;
  }
  if (!report.warnings.every(x=>typeof x==='string'))
    throw new Error('Avertissement de scan invalide.');
  // Aucun nom, identifiant, chemin ou texte libre provenant du Mac ne sort du résumé.
  return {
    schema:1, kind:'lprep-local-plugin-scan-summary', complete:report.complete,
    scanStatus:report.complete?'termine':'incomplet',
    roots,
    bundleCounts:{...byFormat,total:report.plugins.length,
      system:systemBundles,user:userBundles,test:testBundles},
    metadata:{read:metadataRead,unavailable:metadataUnavailable,
      auDeclarations:declaredAuComponents},
    warningCount:report.warnings.length,
    personalPathsIncluded:false, identitiesIncluded:false,
    provesLicense:false, provesHostCompatibility:false,
    provesNativeIdentity:false, nativeWriteAuthorized:false,
    conclusion:report.complete?'bundles-observes':'observations-partielles'
  };
}
