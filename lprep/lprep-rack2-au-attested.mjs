/**
 * L-Prep — AU attestation registry.
 * This is a narrow user-confirmed LiveProfessor 2026.1.0 experimental case,
 * not a licence, product catalog, or generic entitlement. No LP binary stored.
 * Enrollment requires exact SHA-256 of BOTH real before/after files;
 * EVERY application reruns strict native evidence + writer checks.
 */
import {inspectRack2NativeAUAppendEvidence, experimentGraftQualifiedAU, rewriteRack2CrossSessionGuardedAppend} from './lprep-rack2-plugin-donor.mjs';
import {readRack2Project} from './lprep-rack2-reader.mjs';
import {matchingLocalAUApproval} from './lprep-rack2-au-approval.mjs';
import {NATIVE_INPUT,NATIVE_OUTPUT} from './lprep-rack2-patch-adapter.mjs';
const SHA=/^[0-9a-f]{64}$/;
const VALHALLA='AudioUnit-ValhallaFreqEcho-b335815f-48404a7e';
const F6_MONO='AudioUnit-F6-RTA (m)-f8604374-5b426b63';
const VALHALLA_APPEND_PROOFS=Object.freeze([
  Object.freeze({
    label:'ValhallaFreqEcho AU mono — deuxième instance',
    beforeHash:'f936db9efc8ad3ee41ca88a474ab33dd9ec6070f8645e6afd17d96ba749aa62c',
    afterHash:'0f6a48acc540423da45edb6b4e01c94813eb7376a0c7f87544b21f067035f0a5',
    pluginId:'4037170000000000', width:1, position:1
  }),
  Object.freeze({
    label:'ValhallaFreqEcho AU stéréo — deuxième instance',
    beforeHash:'235fdf68911932ef84d6836a186e68504f505b92faec12e7dc8aef867d96ed94',
    afterHash:'b31e7d1695819312011984d1ad7af20ffe9fb2208c3504bc5280e0d5fc430f47',
    pluginId:'747c400000000000', width:2, position:1
  }),
  Object.freeze({
    label:'ValhallaFreqEcho AU mono — troisième instance',
    beforeHash:'b31e7d1695819312011984d1ad7af20ffe9fb2208c3504bc5280e0d5fc430f47',
    afterHash:'060e9ec396f027bfb2ce04553c33e494aaaced7e2cc6ee8638e044cb1e96b405',
    pluginId:'b8c93f0000000000', width:1, position:2, revealSecondStoredWindow:true
  })
]);
const DISTINCT_MONO_PROOFS = Object.freeze([
  Object.freeze({
    label:'ValhallaFreqEcho AU mono — première instance sur un second Insert mono raccordé',
    beforeSha:'7eb391b7fc875b9e0b5227f5b098a7d4dc42ec65fda24395adaa992457bf784f',
    afterSha:'c6292aecfb09b92239b1975ea7df5903bc7b2ad49920a13717aa4bfdbf817cc5',
    pluginId:'ccda690000000000', prerequisiteUIDs:Object.freeze(['7b78640200000000']),
    pluginTypeId:VALHALLA, lpVersion:'2026.1.0', inputCount:1, outputCount:1
  }),
  Object.freeze({
    label:'ValhallaFreqEcho AU mono — première instance sur un troisième Insert mono raccordé',
    beforeSha:'1f3867cc23c9388b4ca1334b85eaedec40ede54eb4ec2a8cff9ad70c1534b0e2',
    afterSha:'f50825e21dbfddd92b4029cd33a65d9d2d1d0d82bec84a322bf7de466b5cbb51',
    pluginId:'f523790000000000', prerequisiteUIDs:Object.freeze(['7b78640200000000','ccda690000000000']),
    pluginTypeId:VALHALLA, lpVersion:'2026.1.0', inputCount:1, outputCount:1
  })
]);
function distinctMonoProof(beforeHash, afterHash) {
  return DISTINCT_MONO_PROOFS.find(proof => beforeHash === proof.beforeSha && afterHash === proof.afterSha);
}
function valhallaAppendProof(beforeHash,afterHash) {
  return VALHALLA_APPEND_PROOFS.find(proof=>proof.beforeHash===beforeHash && proof.afterHash===afterHash);
}
export function routedAUWitnessOptions(beforeHash,afterHash) {
  const proof=valhallaAppendProof(beforeHash,afterHash);
  return {snapshotMetadataOnly:!!proof || !!distinctMonoProof(beforeHash,afterHash),revealSecondStoredWindow:proof?.revealSecondStoredWindow===true};
}
const F6_APPEND_PROOFS=Object.freeze([
  Object.freeze({
    label:'F6-RTA mono AU suivi d’une deuxième instance F6-RTA mono AU',
    afterHash:'e11a1cb056415bcbc59d2fb6faaefe189aa8e0d21b17e1b6b3d90b76ca60135e',
    pluginTypeId:F6_MONO, pluginId:'1642030100000000'
  }),
  Object.freeze({
    label:'F6-RTA mono AU suivi de RCompressor mono AU',
    afterHash:'021ed94a8f94964d52a23aad71e08c0b02bd4c6296cdeb04fa01d81a169248ea',
    pluginTypeId:'AudioUnit-RCompressor (m)-371320d3-5f547263', pluginId:'2956270100000000'
  })
]);
const F6_APPEND_BEFORE='a384b30373145b3f356eba603c7dc027c787b41d28073a0d0b7a2fe3776b5444';
export function isRoutedAUAppendTarget(chain,connections) {
  if (!chain || ![1,2].includes(chain.inputCount) || chain.inputCount!==chain.outputCount ||
      chain.inputFormat!==(chain.inputCount===1 ? 'mono' : 'stereo') ||
      chain.outputFormat!==chain.inputFormat) return false;
  const width=chain.inputCount;
  const position=chain.plugins.length;
  const firstType=chain.plugins[0]?.typeId;
  const supported=(width===1 && position===1 && firstType===F6_MONO) ||
    (firstType===VALHALLA && VALHALLA_APPEND_PROOFS.some(proof=>proof.width===width && proof.position===position));
  if (!supported || chain.plugins.some(p=>p.format!=='AU' || p.typeId!==firstType)) return false;
  return hasCompleteVirtualPatch(chain, connections);
}

function hasCompleteVirtualPatch(chain, connections) {
  const width = chain.inputCount;
  const incoming=connections.filter(edge=>edge.toId===chain.id);
  const outgoing=connections.filter(edge=>edge.fromId===chain.id);
  const lanes=Array.from({length:width},(_,i)=>i+1);
  return incoming.length===width && outgoing.length===width && lanes.every(lane=>
    incoming.some(edge=>edge.fromId===NATIVE_INPUT && edge.toChannel===lane) &&
    outgoing.some(edge=>edge.toId===NATIVE_OUTPUT && edge.fromChannel===lane));
}
function isDistinctMonoTarget(project, target, proof) {
  const isMono = chain => chain.inputFormat === 'mono' && chain.outputFormat === 'mono' &&
    chain.inputCount === 1 && chain.outputCount === 1;
  const previous = project.chains.filter(chain => chain.order < target.order && isMono(chain) &&
    chain.plugins.length === 1 && chain.plugins[0].format === 'AU' &&
    chain.plugins[0].typeId === proof.pluginTypeId && proof.prerequisiteUIDs.includes(chain.plugins[0].id) &&
    hasCompleteVirtualPatch(chain, project.connections));
  return isMono(target) && target.plugins.length === 0 &&
    hasCompleteVirtualPatch(target, project.connections) && previous.length === proof.prerequisiteUIDs.length &&
    previous.every((chain, index) => chain.plugins[0].id === proof.prerequisiteUIDs[index]);
}
const LP_PROOFS=Object.freeze([Object.freeze({
  label:'ValhallaFreqEcho AU mono — essai LP inter-session validé 2026-11-22',
  beforeSha:'a7f752bdc532e7300e5130a4ccc52a7de18763456991477254c5ef3e6d22ef49',
  afterSha:'3e19f1c24471807d017d24562d6f0ba578854c0429968cb4f6d518ec306dace1',
  pluginTypeId:'AudioUnit-ValhallaFreqEcho-b335815f-48404a7e',
  pluginId:'7b78640200000000',
  lpVersion:'2026.1.0', inputCount:1, outputCount:1,
  // This is only the LP-tested *reference target*; other targets are guarded,
  // not falsely declared separately manually validated.
  testedOutputSha:'9744093927fbc8a4f4f5ee797ecb27cf7abecb2baa773520ab2a0706e7522aa5'
}), Object.freeze({
  // STEREO-48: independently verified exact LiveProfessor 2026.1.0 2->2 donor pair.
  // This is not a licence or generic authorization to other AU configurations.
  label:'ValhallaFreqEcho AU stéréo 2→2 — essai LP validé 2026-11-22',
  beforeSha:'74f8075c3eb9a7a271b252a494be8a8eea13a8dc4736411e1e82ab6156e237cb',
  afterSha:'49e5ede01ef2daa994be959f4d0e5121111836917b8a095e8301440d177b1a57',
  pluginTypeId:'AudioUnit-ValhallaFreqEcho-b335815f-48404a7e',
  pluginId:'7374070000000000',
  lpVersion:'2026.1.0', inputCount:2, outputCount:2,
  // SHA-256 of LP-opened experimental output; no routed-audio test implied.
  testedOutputSha:'7f770ef96a16150da6a1fd99c180675e94ecc87450b32a965c691ab86e7567da'
})]);
async function digest(bytes){
  if (!(bytes instanceof Uint8Array) || bytes.length<32 || bytes.length>32*1024*1024 ||
      !globalThis.crypto?.subtle?.digest)
    throw new Error('SHA-256 indisponible ou fichiers .rack2 invalides.');
  const h=await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(h),v=>v.toString(16).padStart(2,'0')).join('');
}
export async function attestValidatedAUPair(referenceBefore, donorAfter, localApproval=null){
  const [a,b]=await Promise.all([digest(referenceBefore),digest(donorAfter)]);
  if(!SHA.test(a)||!SHA.test(b)) throw new Error('Empreinte AU invalide.');
  const valhallaProof=valhallaAppendProof(a,b);
  const evidenceOptions=routedAUWitnessOptions(a,b);
  const f6Proof=a===F6_APPEND_BEFORE ? F6_APPEND_PROOFS.find(x=>x.afterHash===b) : null;
  const append=valhallaProof ? {
    ...valhallaProof, previousType:VALHALLA, pluginTypeId:VALHALLA, lpVersion:'2026.1.0',
    inputCount:valhallaProof.width, outputCount:valhallaProof.width
  } : f6Proof && {
    ...f6Proof, previousType:F6_MONO, position:1, lpVersion:'2026.1.0', inputCount:1, outputCount:1
  };
  const fixed=append || distinctMonoProof(a,b) || LP_PROOFS.find(x=>x.beforeSha===a && x.afterSha===b);
  if(!fixed && localApproval===null)
    throw new Error('Couple AU non validé dans LiveProfessor : seule la qualification en lecture seule est permise.');
  const evidence=inspectRack2NativeAUAppendEvidence(referenceBefore,donorAfter,evidenceOptions);
  // A local assertion is accepted only after the same exact native evidence,
  // never by plugin name, licence, installation, or a lone digest.
  const verified= fixed ? null : matchingLocalAUApproval(localApproval,a,b,evidence);
  const proof=fixed || {label:'Test LiveProfessor déclaré localement — même couple AU vérifié',
    pluginTypeId:verified.pluginTypeId,pluginId:verified.pluginId,
    lpVersion:verified.lpVersion,inputCount:verified.inputCount,
    outputCount:verified.outputCount,testedOutputSha:verified.testedResultSha};
  if(evidence.appVersion!==proof.lpVersion || evidence.pluginTypeId!==proof.pluginTypeId ||
      evidence.pluginId!==proof.pluginId || evidence.hostFormat!=='AU' ||
      evidence.inputCount!==proof.inputCount || evidence.outputCount!==proof.outputCount ||
     evidence.insertedPosition!==(append?.position ?? 0) ||
     (append && evidence.previousPluginTypes.some(type=>type!==append.previousType)) || evidence.nativeNodesVerified!==4 ||
      !evidence.opaqueStateVerified || !evidence.snapshotStateVerified)
    throw new Error('Preuve AU ou identité native contradictoire : aucune écriture.');
  if (proof.prerequisiteUIDs) {
    const reference = readRack2Project(referenceBefore);
    if (!isDistinctMonoTarget(reference, reference.chains.find(chain => chain.id === evidence.chainId), proof))
      throw new Error('Destination du témoin AU mono distinct incompatible.');
  }
  return Object.freeze({prerequisiteUIDs:proof.prerequisiteUIDs, proofLabel:proof.label,sourceHash:a,donorHash:b,
    pluginId:evidence.pluginId,pluginTypeId:evidence.pluginTypeId,
    testedOutputSha:proof.testedOutputSha, previousType:append?.previousType, position:append?.position,
    width:append?.inputCount, evidenceOptions:Object.freeze(evidenceOptions),
    testedTargetSha:verified?.testedTargetSha ?? null,proofKind:fixed?'validated-fixed':'user-confirmed-local'});
}
export async function planAttestedCrossSessionAUInsertion(targetBytes,referenceBefore,donorAfter,targetChainId,localApproval=null){
  if(!(targetBytes instanceof Uint8Array) || typeof targetChainId!=='string' ||
     !/^[0-9a-f]{16}$/.test(targetChainId))
    throw new Error('Session cible binaire et chaîne sélectionnée requises.');
  const proof=await attestValidatedAUPair(referenceBefore,donorAfter,localApproval);
  const original=readRack2Project(targetBytes);
  if(original.appVersion!=='2026.1.0' ||
     original.chains.filter(c=>c.id===targetChainId).length!==1)
    throw new Error('Session ou chaîne cible non documentée.');
  const target=original.chains.find(c=>c.id===targetChainId);
  if (proof.prerequisiteUIDs && !isDistinctMonoTarget(original, target, proof))
    throw new Error('Cette occurrence exige les instances précédentes attestées, dans l’ordre, sur des Inserts mono distincts et entièrement raccordés.');
  if (proof.previousType && (!isRoutedAUAppendTarget(target,original.connections) ||
    target.inputCount!==proof.width || target.plugins.length!==proof.position ||
    target.plugins[0].typeId!==proof.previousType))
    throw new Error('L’empilement AU exige un Insert raccordé au format et à la position de la recette.');
  const result=proof.previousType===F6_MONO ?
    rewriteRack2CrossSessionGuardedAppend(targetBytes,referenceBefore,donorAfter,targetChainId) :
    experimentGraftQualifiedAU(targetBytes,referenceBefore,donorAfter,targetChainId,proof.evidenceOptions);
  if(proof.testedTargetSha && await digest(targetBytes)===proof.testedTargetSha &&
     await digest(result)!==proof.testedOutputSha)
    throw new Error('Le résultat sur la cible testée LP diffère du résultat attesté.');
  const next=readRack2Project(result);
  const dst=next.chains.find(c=>c.id===targetChainId);
  const added=dst?.plugins.at(-1);
  if(!added || added.id!==proof.pluginId || added.typeId!==proof.pluginTypeId ||
     next.pluginCount!==original.pluginCount+1 ||
     next.chains.length!==original.chains.length ||
     JSON.stringify(next.connections)!==JSON.stringify(original.connections) ||
     original.chains.some((c,i)=>{
       const n=next.chains[i];
       return c.id!==n.id || c.name!==n.name || c.color!==n.color ||
         c.inputCount!==n.inputCount || c.outputCount!==n.outputCount ||
         c.inputFormat!==n.inputFormat || c.outputFormat!==n.outputFormat ||
         n.plugins.length!==c.plugins.length+(c.id===targetChainId?1:0) ||
         c.plugins.some((p,j)=>p.id!==n.plugins[j].id || p.typeId!==n.plugins[j].typeId);
     })) throw new Error('Greffe AU attestée : vérification finale de conservation refusée.');
  return {chainId:targetChainId,chainName:dst.name,pluginName:added.name,
    pluginTypeId:added.typeId,hostFormat:added.format,
    previousPluginCount:original.pluginCount,nextPluginCount:next.pluginCount,
    proofLabel:proof.proofLabel,proofKind:proof.proofKind,bytes:result};
}
