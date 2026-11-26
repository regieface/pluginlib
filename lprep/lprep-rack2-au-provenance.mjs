/**
 * AU-PROVENANCE-07 — inspection locale et non habilitante d'une attestation.
 * L'attestation est une déclaration manuelle ; le fichier n'authentifie PAS
 * une ouverture dans LiveProfessor. Aucune importation ou nouveau droit.
 */
import {inspectRack2NativeAUAppendEvidence} from './lprep-rack2-plugin-donor.mjs';
import {matchingLocalAUApproval,validateLocalAUApproval} from './lprep-rack2-au-approval.mjs';
import {sha256Rack2,validateDonorRecord} from './lprep-rack2-donor-vault.mjs';

/** Re-vérifie les deux fichiers locaux, les empreintes et les quatre nœuds natifs. */
export async function inspectLocalAUApprovalProvenance(rawDonor,rawApproval){
  const donor=validateDonorRecord(rawDonor);
  const approval=validateLocalAUApproval(rawApproval);
  if(donor.qualificationStatus!=='read-only-au' || donor.hostFormat!=='AU' ||
     !donor.sourceBytes)
    throw new Error('Provenance AU : référence qualifiée AU complète requise.');
  const [beforeSha,afterSha]=await Promise.all([
    sha256Rack2(donor.sourceBytes),sha256Rack2(donor.donorBytes)
  ]);
  if(beforeSha!==donor.sourceHash || afterSha!==donor.donorHash ||
     approval.beforeSha!==beforeSha || approval.afterSha!==afterSha)
    throw new Error('Provenance AU : empreintes de la paire incompatibles.');
  const native=inspectRack2NativeAUAppendEvidence(donor.sourceBytes,donor.donorBytes);
  if(native.chainId!==donor.chainId || native.chainName!==donor.chainName ||
     native.pluginName!==donor.pluginName || native.pluginTypeId!==donor.pluginTypeId ||
     native.hostFormat!==donor.hostFormat)
    throw new Error('Provenance AU : identité native contradictoire.');
  matchingLocalAUApproval(approval,beforeSha,afterSha,native);
  return Object.freeze({kind:'lprep-au-provenance-read-only-v1',
    productName:donor.productName,pluginName:donor.pluginName,
    pluginTypeId:native.pluginTypeId,pluginId:native.pluginId,
    beforeSha,afterSha,testedTargetSha:approval.testedTargetSha,
    testedResultSha:approval.testedResultSha,lpVersion:approval.lpVersion,
    testedChainId:approval.chainId,inputs:approval.inputCount,
    outputs:approval.outputCount,opaqueStateVerified:true,
    snapshotStateVerified:true,userDeclaredLPTest:true,
    lpTestCryptographicallyAuthenticated:false,licenceVerified:false,
    newAuthorizationGranted:false,originalModified:false
  });
}

/** Synthèse de provenance : pas d'octets de plugin, pas de clefs de licence. */
export function formatLocalAUApprovalProvenance(report){
  if(!report || report.kind!=='lprep-au-provenance-read-only-v1' ||
     report.newAuthorizationGranted!==false || report.licenceVerified!==false ||
     report.lpTestCryptographicallyAuthenticated!==false ||
     report.userDeclaredLPTest!==true ||
     ![report.beforeSha,report.afterSha,report.testedTargetSha,
       report.testedResultSha].every(x=>typeof x==='string' && /^[a-f0-9]{64}$/.test(x)))
    throw new TypeError('Provenance AU absente ou invalide.');
  return `Attestation locale : ${report.pluginName} (${report.productName}), `+
    `${report.inputs} entrée(s) / ${report.outputs} sortie(s), LP ${report.lpVersion}. `+
    `Paire AVANT ${report.beforeSha} ; APRÈS ${report.afterSha}. `+
    `Session testée ${report.testedTargetSha} ; copie réouverte ${report.testedResultSha}. `+
    `Chaîne testée (UID) ${report.testedChainId}. `+
    'Empreintes et nœuds natifs du donneur recontrôlés. Test LP : déclaration manuelle, ' +
    'non authentifiée par LiveProfessor. Aucune licence attestée, aucune nouvelle autorisation, ' +
    'aucune modification de session.';
}
