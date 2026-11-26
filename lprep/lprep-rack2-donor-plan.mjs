/**
 * LOT-INSERT-01 — documented native plugin insertion pilot, memory-only.
 *
 * A donor must be a LiveProfessor 2026.1.0 after-file produced from the
 * exact before-file that is open. The underlying binary writers refuse
 * unknown sessions, plugin types, changes and snapshots. No repository
 * fixtures, plugin binaries, filesystem writes or licence assumptions.
 */
import { readRack2Project } from './lprep-rack2-reader.mjs';
import { rewriteRack2AddDonorF6,
  rewriteRack2AppendDocumentedDonor, rewriteRack2CrossSessionMonoF6,
  rewriteRack2CrossSessionTwoMonoF6,
  rewriteRack2CrossSessionFirstMonoF6, rewriteRack2CrossSessionSelectedMonoF6,
  rewriteRack2CrossSessionGuardedF6, rewriteRack2CrossSessionGuardedAppend } from './lprep-rack2-plugin-donor.mjs';

const asBytes = input => input instanceof Uint8Array ? input.slice() :
  input instanceof ArrayBuffer ? new Uint8Array(input.slice(0)) : null;

export function planDocumentedRack2PluginInsertion(source, donor) {
  const beforeBytes = asBytes(source);
  const donorBytes = asBytes(donor);
  if (!beforeBytes || !donorBytes || !beforeBytes.length || !donorBytes.length ||
      beforeBytes.length > 32 * 1024 * 1024 || donorBytes.length > 32 * 1024 * 1024)
    throw new Error('Fichiers .rack2 binaires valides (32 Mo maximum) requis.');
  const before = readRack2Project(beforeBytes);
  const afterDonor = readRack2Project(donorBytes);
  if (afterDonor.pluginCount !== before.pluginCount + 1)
    throw new Error('Le donneur doit contenir exactement un plugin de plus.');
  let result;
  if (before.pluginCount === 0) {
    result = rewriteRack2AddDonorF6(beforeBytes, donorBytes);
  } else if (before.pluginCount === 1) {
    result = rewriteRack2AppendDocumentedDonor(beforeBytes, donorBytes);
  } else {
    throw new Error('Empilement de plus de deux plugins non validé.');
  }
  const after = readRack2Project(result);
  const priorIds = new Set(before.chains.flatMap(chain => chain.plugins.map(p => p.id)));
  const added = after.chains.flatMap(chain => chain.plugins
    .filter(p => !priorIds.has(p.id))
    .map(plugin => ({chainId:chain.id,chainName:chain.name,
      pluginName:plugin.name,pluginTypeId:plugin.typeId,hostFormat:plugin.format})));
  const old = before.chains.flatMap(chain => chain.plugins.map(p => ({id:p.id,typeId:p.typeId})));
  const still = after.chains.flatMap(chain => chain.plugins.map(p => ({id:p.id,typeId:p.typeId})));
  if (added.length !== 1 || old.some(p => !still.some(x => x.id === p.id && x.typeId === p.typeId)) ||
      after.pluginCount !== before.pluginCount + 1 ||
      after.chains.length !== before.chains.length ||
      JSON.stringify(after.connections) !== JSON.stringify(before.connections))
    throw new Error('Contrôle final de la greffe native non conforme.');
  return { ...added[0], previousPluginCount:before.pluginCount,
    nextPluginCount:after.pluginCount, bytes:result };
}

/** INSERT-11: documented independent mono session, selected target, F6-RTA(m) AU only. */
export function planDocumentedCrossSessionMonoF6Insertion(target, referenceBefore, donor, targetChainId = null) {
  const targetBytes=asBytes(target), beforeBytes=asBytes(referenceBefore), donorBytes=asBytes(donor);
  if (!targetBytes || !beforeBytes || !donorBytes)
    throw new Error('Trois fichiers .rack2 binaires requis : cible, source de référence et donneur LP.');
  const before=readRack2Project(targetBytes);
  const selectedForGraft = targetChainId === null ? before.chains[0]?.id : targetChainId;
  const legacyMonoOnly = before.chains.length <= 3 && before.pluginCount === 0 &&
    before.totalConnections === 0 && before.connections.length === 0 &&
    before.chains.every(c=>c.inputFormat==='mono' && c.outputFormat==='mono' &&
      c.inputCount===1 && c.outputCount===1 && c.plugins.length===0);
  // The existing mono paths stay unchanged for already LP-validated fixtures.
  // All more complex compatible sources use one append-only, byte-verified writer.
  if (!legacyMonoOnly)
    return planGuardedCrossSessionF6Insertion(targetBytes,beforeBytes,donorBytes,selectedForGraft);
  // Existing callers default to the first chain; UI passes the explicit selected ID.
  const selectedId = targetChainId === null ? before.chains[0]?.id : targetChainId;
  const selectedIndex = before.chains.findIndex(chain => chain.id === selectedId);
  if (typeof selectedId !== 'string' || !/^[0-9a-f]{16}$/.test(selectedId) ||
      selectedIndex < 0) throw new Error('Chaîne cible inter-session absente ou invalide.');
  const documentedPair = before.chains.length===2 &&
    before.chains[0]?.name==='KICK' && before.chains[1]?.name==='SNARE' &&
    before.chains[1]?.id==='d1e2f30405060708';
  // Preserve existing validated entry points; the compositional writer is
  // used only for other reversible 1–3 mono-chain topologies.
  const output = selectedIndex !== 0 ?
    rewriteRack2CrossSessionSelectedMonoF6(targetBytes,beforeBytes,donorBytes,selectedId) :
    documentedPair ?
    rewriteRack2CrossSessionTwoMonoF6(targetBytes,beforeBytes,donorBytes) :
    before.chains.length===1 && ['KICK','SNARE'].includes(before.chains[0]?.name) ?
      rewriteRack2CrossSessionMonoF6(targetBytes,beforeBytes,donorBytes) :
      rewriteRack2CrossSessionFirstMonoF6(targetBytes,beforeBytes,donorBytes);
  const after=readRack2Project(output);
  const plugin=after.chains[selectedIndex]?.plugins[0];
  if (before.pluginCount!==0 || after.pluginCount!==1 ||
      before.chains.length<1 || before.chains.length>3 ||
      after.chains.length!==before.chains.length ||
      before.chains.some((c,i)=>c.id!==after.chains[i].id) ||
      after.chains.some((c,i)=>c.plugins.length!==(i===selectedIndex?1:0)) ||
      after.chains[selectedIndex].id!==selectedId ||
      plugin?.typeId!=='AudioUnit-F6-RTA (m)-f8604374-5b426b63' ||
      JSON.stringify(before.connections)!==JSON.stringify(after.connections))
    throw new Error('Inter-session : contrôles finaux du F6 non conformes.');
  return {chainId:after.chains[selectedIndex].id, chainName:after.chains[selectedIndex].name,
    pluginName:plugin.name, pluginTypeId:plugin.typeId, hostFormat:plugin.format,
    previousPluginCount:0,nextPluginCount:1,bytes:output};
}

/** Cross-session route / mono-stereo / nonempty-other-chain guarded planner.
 * Retains historical F6-only authorisation, consent, and copy-only contract.
 */
export function planGuardedCrossSessionF6Insertion(target, referenceBefore, donor, targetChainId) {
  const source=asBytes(target),reference=asBytes(referenceBefore),afterSample=asBytes(donor);
  if (!source || !reference || !afterSample ||
      typeof targetChainId!=='string' || !/^[a-f0-9]{16}$/.test(targetChainId))
    throw new Error('Greffe structurale : source, référence, donneur et chaîne cible obligatoires.');
  const original=readRack2Project(source), sample=readRack2Project(afterSample);
  const output=rewriteRack2CrossSessionGuardedF6(source,reference,afterSample,targetChainId);
  const updated=readRack2Project(output);
  const dst=updated.chains.find(c=>c.id===targetChainId);
  const added=dst?.plugins.at(-1);
  const knownTypes=new Set([
    'AudioUnit-F6-RTA (m)-f8604374-5b426b63',
    'AudioUnit-F6-RTA (s)-29d572e-5b426b7d'
  ]);
  if (!added || !knownTypes.has(added.typeId) || updated.pluginCount!==original.pluginCount+1 ||
      updated.chains.length!==original.chains.length ||
      JSON.stringify(updated.connections)!==JSON.stringify(original.connections) ||
      original.chains.some((c,i)=>{
        const next=updated.chains[i];
        if(c.id!==next.id || c.name!==next.name || c.color!==next.color ||
           c.inputFormat!==next.inputFormat || c.outputFormat!==next.outputFormat) return true;
        const before=c.plugins,after=next.plugins;
        return after.length!==before.length+(c.id===targetChainId?1:0) ||
          before.some((p,j)=>p.id!==after[j].id || p.typeId!==after[j].typeId);
      }) || !sample.chains.some(c=>c.plugins.some(p=>p.id===added.id && p.typeId===added.typeId)))
    throw new Error('Greffe structurale : invariants de sortie non conformes.');
  return {chainId:targetChainId, chainName:dst.name,pluginName:added.name,
    pluginTypeId:added.typeId,hostFormat:added.format,
    previousPluginCount:original.pluginCount,nextPluginCount:updated.pluginCount,bytes:output};
}


/** LOT-EMPILEMENT: native append to the explicitly selected chain already
 * containing one F6 AU mono. Accepts only the two LP-documented append recipes
 * and requires the *complete* before/after LP pair. Memory-only copy.
 */
export function planDocumentedCrossSessionAppendInsertion(target, referenceBefore, donor, targetChainId) {
  const source=asBytes(target), reference=asBytes(referenceBefore), sample=asBytes(donor);
  if(!source || !reference || !sample || typeof targetChainId!=='string' ||
      !/^[a-f0-9]{16}$/.test(targetChainId))
    throw new Error('Empilement inter-session : trois fichiers binaires et chaîne sélectionnée requis.');
  const original=readRack2Project(source);
  const output=rewriteRack2CrossSessionGuardedAppend(source,reference,sample,targetChainId);
  const updated=readRack2Project(output);
  const dst=updated.chains.find(c=>c.id===targetChainId);
  const added=dst?.plugins.at(-1);
  const allowed=new Set([
    'AudioUnit-F6-RTA (m)-f8604374-5b426b63',
    'AudioUnit-RCompressor (m)-371320d3-5f547263'
  ]);
  if(!added || !allowed.has(added.typeId) || updated.pluginCount!==original.pluginCount+1 ||
     updated.chains.length!==original.chains.length ||
     updated.totalConnections!==original.totalConnections ||
     JSON.stringify(updated.connections)!==JSON.stringify(original.connections) ||
     original.chains.some((c,i)=>{
       const n=updated.chains[i];
       return c.id!==n.id || c.name!==n.name || c.color!==n.color ||
         c.inputFormat!==n.inputFormat || c.outputFormat!==n.outputFormat ||
         n.plugins.length!==c.plugins.length+(c.id===targetChainId?1:0) ||
         c.plugins.some((p,j)=>p.id!==n.plugins[j].id || p.typeId!==n.plugins[j].typeId);
     })) throw new Error('Empilement inter-session : vérification finale non conforme.');
  return {chainId:targetChainId,chainName:dst.name,pluginName:added.name,
    pluginTypeId:added.typeId,hostFormat:added.format,
    previousPluginCount:original.pluginCount,nextPluginCount:updated.pluginCount,bytes:output};
}
