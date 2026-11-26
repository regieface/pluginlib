/**
 * L-Prep — AU native qualification workflow (STAGING ONLY).
 * Read-only archive of an exact LP before/after pair; optionally download a
 * separate experimental .rack2 candidate for a human LP test. No privileges,
 * plugin installation claims, licence changes, or workspace mutations.
 */
import {inspectRack2NativeAUAppendEvidence, experimentGraftQualifiedAU} from './lprep-rack2-plugin-donor.mjs';
import {readRack2Project} from './lprep-rack2-reader.mjs';
import {sha256Rack2,validateDonorRecord} from './lprep-rack2-donor-vault.mjs';
const ID=/^[0-9a-f]{16}$/;

/** Strict, product-independent native qualification of an imported AU pair. */
export function qualifyUnapprovedAUPair(beforeBytes, afterBytes, selectedChainId) {
  if(!(beforeBytes instanceof Uint8Array) || !(afterBytes instanceof Uint8Array) ||
     typeof selectedChainId!=='string' || !ID.test(selectedChainId))
    throw new Error('Qualification AU : fichiers natifs et chaîne sélectionnée requis.');
  const evidence=inspectRack2NativeAUAppendEvidence(beforeBytes,afterBytes);
  if(evidence.chainId!==selectedChainId || evidence.nativeNodesVerified!==4 ||
     !evidence.opaqueStateVerified || !evidence.snapshotStateVerified ||
     evidence.hostFormat!=='AU' || evidence.nativeWriteAuthorized!==false)
    throw new Error('Qualification AU : sélection ou preuve native contradictoire.');
  return Object.freeze({chainId:evidence.chainId,chainName:evidence.chainName,
    pluginName:evidence.pluginName,pluginTypeId:evidence.pluginTypeId,
    hostFormat:'AU',inputCount:evidence.inputCount,outputCount:evidence.outputCount,
    status:'qualification-en-lecture-seule',nativeWriteAuthorized:false});
}

/** A new experiment is NOT a workspace insertion or a LP authorization. */
export async function planExperimentalAUCopy(targetBytes, rawRecord, selectedChainId){
  if(!(targetBytes instanceof Uint8Array) || typeof selectedChainId!=='string' ||
      !ID.test(selectedChainId))
    throw new Error('Essai AU : session cible et chaîne explicite requises.');
  const record=validateDonorRecord(rawRecord);
  if(!record.sourceBytes || record.hostFormat!=='AU')
    throw new Error('Essai AU : donneur AU avec session AVANT archivée requis.');
  const [sourceHash,afterHash,targetHash]=await Promise.all([
    sha256Rack2(record.sourceBytes),sha256Rack2(record.donorBytes),sha256Rack2(targetBytes)
  ]);
  if(sourceHash!==record.sourceHash || afterHash!==record.donorHash ||
      targetHash===sourceHash || targetHash===afterHash)
    throw new Error('Essai AU : intégrité ou indépendance des sessions non conforme.');
  const evidence=inspectRack2NativeAUAppendEvidence(record.sourceBytes,record.donorBytes);
  if(evidence.pluginTypeId!==record.pluginTypeId || evidence.pluginName!==record.pluginName ||
      evidence.chainId!==record.chainId || evidence.chainName!==record.chainName ||
      evidence.hostFormat!==record.hostFormat ||
      evidence.nativeWriteAuthorized!==false)
    throw new Error('Essai AU : identité du modèle archivé contradictoire.');
  const original=readRack2Project(targetBytes);
  if(original.chains.filter(c=>c.id===selectedChainId).length!==1 ||
      original.appVersion!==evidence.appVersion)
    throw new Error('Essai AU : chaîne ou version LP cible incompatible.');
  const result=experimentGraftQualifiedAU(targetBytes,record.sourceBytes,
    record.donorBytes,selectedChainId);
  const after=readRack2Project(result);
  const target=after.chains.find(c=>c.id===selectedChainId);
  const newPlugin=target?.plugins.at(-1);
  if(after.pluginCount!==original.pluginCount+1 ||
     JSON.stringify(after.connections)!==JSON.stringify(original.connections) ||
     newPlugin?.id!==evidence.pluginId || newPlugin.typeId!==record.pluginTypeId ||
     original.chains.length!==after.chains.length)
    throw new Error('Essai AU : résultat binaire incompatible, aucune sortie.');
  return Object.freeze({status:'prototype-experimental-non-valide',
    nativeWriteAuthorized:false,userLiveProfessorValidation:false,
    chainId:selectedChainId,chainName:target.name,pluginName:newPlugin.name,
    pluginTypeId:newPlugin.typeId,inputCount:evidence.inputCount,
    outputCount:evidence.outputCount,sourceHash,donorHash:afterHash,targetHash,
    bytes:result});
}
