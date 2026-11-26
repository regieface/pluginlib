/** Conversion locale d'un scan brut en inventaire exportable : aucun chemin. */
import {summarizeMacPluginScanReport} from './scan-summary.mjs';
import {validateLocalInstallationsExport} from '../../lprep/lprep-local-installations.mjs';
export function createSafeLocalInstallationsExport(raw) {
  // Valide les invariants du scanner ET ses compteurs avant de retirer les chemins.
  const summary = summarizeMacPluginScanReport(raw);
  const result = {
    schema:1,kind:'lprep-local-installations',source:'macos-bundle-scan',
    complete:summary.complete,
    counts:{...summary.bundleCounts, total:summary.bundleCounts.total},
    entries:raw.plugins.map(p => ({format:p.format,scope:p.scope,
      bundleName:p.bundleName,bundleId:p.bundleId,reportedName:p.reportedName,
      metadataStatus:p.metadataStatus,
      auComponents:p.auComponents.map(c => ({type:c.type,subType:c.subType,
        manufacturer:c.manufacturer,name:c.name})),
      installationObserved:true,licenseStatus:'inconnu',nativeWriteAuthorized:false})),
    provesLicense:false, provesHostCompatibility:false, provesNativeIdentity:false,
    nativeWriteAuthorized:false
  };
  // Le navigateur valide la même structure que le générateur Node.
  return validateLocalInstallationsExport(result);
}
