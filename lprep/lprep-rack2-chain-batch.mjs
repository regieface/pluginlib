/**
 * LOT-CHAINE-ATOME-01 — atomic, copy-only composition of TWO independently
 * documented LP 2026.1.0 native insertions.
 *
 * This is a transaction layer, NOT a new AU/VST3 format implementation.
 * Each stage delegates to a previously guarded donor-pair writer. We never
 * publish a partially modified workspace and never serialize an intermediate
 * .rack2. Other plugins/unknown stacks are still refused.
 */
import { readRack2Project } from './lprep-rack2-reader.mjs';
import { experimentGraftDistinctMonoF6FromSecondInstance } from './lprep-rack2-plugin-donor.mjs';
import {
  planDocumentedCrossSessionMonoF6Insertion,
  planDocumentedCrossSessionAppendInsertion,
  planGuardedCrossSessionF6Insertion
} from './lprep-rack2-donor-plan.mjs';

const ID = /^[a-f0-9]{16}$/;
const F6 = 'AudioUnit-F6-RTA (m)-f8604374-5b426b63';
const RCOMP = 'AudioUnit-RCompressor (m)-371320d3-5f547263';
const MAX = 32 * 1024 * 1024;
const byteCopy = b => b instanceof Uint8Array && b.length>=32 && b.length<=MAX ? b.slice() : null;
const sameBytes = (a,b) => a.length===b.length && a.every((x,i)=>x===b[i]);
const links = x=>JSON.stringify(x.connections);

/**
 * Builds F6(m) → F6(m) OR F6(m) → RCompressor(m) on the selected EMPTY mono
 * chain, from a cryptographically connected sequence of real LP donor pairs:
 *   beforeEmpty -> afterF6 === beforeForAppend -> afterStack.
 *
 * All four .rack2 arrays are provided by the caller and verified again by
 * the conservative native writers. The caller is responsible for SHA-256
 * verification against the locally archived records before calling this.
 */
export function planAtomicDocumentedMonoChain(targetBytes, targetChainId,
  { emptyBefore, f6After, appendBefore, stackAfter } = {}) {
  const source=byteCopy(targetBytes);
  const firstBefore=byteCopy(emptyBefore),firstAfter=byteCopy(f6After);
  const secondBefore=byteCopy(appendBefore),secondAfter=byteCopy(stackAfter);
  if (!source || !firstBefore || !firstAfter || !secondBefore || !secondAfter ||
      typeof targetChainId!=='string' || !ID.test(targetChainId))
    throw new Error('Chaîne atomique : cible, ID et quatre fichiers .rack2 natifs requis.');
  if (!sameBytes(firstAfter,secondBefore))
    throw new Error('Chaîne atomique : les deux exemples LP ne forment pas une séquence avant/après exacte.');
  const original=readRack2Project(source);
  const matching=original.chains.filter(c=>c.id===targetChainId);
  if (original.appVersion!=='2026.1.0' || matching.length!==1 ||
      matching[0].inputFormat!=='mono' || matching[0].outputFormat!=='mono' ||
      matching[0].inputCount!==1 || matching[0].outputCount!==1 ||
      matching[0].plugins.length!==0)
    throw new Error('Chaîne atomique : cible mono vide 1→1 obligatoire.');
  // No state leaks from the intermediate result; it is just a private buffer.
  const first=planDocumentedCrossSessionMonoF6Insertion(source,firstBefore,firstAfter,targetChainId);
  if (first.pluginTypeId!==F6 || first.hostFormat!=='AU')
    throw new Error('Chaîne atomique : première variante non documentée.');
  const mid=readRack2Project(first.bytes);
  const second=planDocumentedCrossSessionAppendInsertion(first.bytes,secondBefore,secondAfter,targetChainId);
  if (![F6,RCOMP].includes(second.pluginTypeId) || second.hostFormat!=='AU')
    throw new Error('Chaîne atomique : deuxième variante non documentée.');
  const complete=readRack2Project(second.bytes);
  const newTarget=complete.chains.find(c=>c.id===targetChainId);
  if (complete.chains.length!==original.chains.length ||
      complete.pluginCount!==original.pluginCount+2 ||
      mid.pluginCount!==original.pluginCount+1 ||
      complete.inputCount!==original.inputCount || complete.outputCount!==original.outputCount ||
      complete.totalConnections!==original.totalConnections ||
      complete.otherConnections!==original.otherConnections ||
      links(mid)!==links(original) || links(complete)!==links(original) ||
      !newTarget || newTarget.plugins.length!==2 ||
      newTarget.plugins[0].typeId!==F6 || newTarget.plugins[1].typeId!==second.pluginTypeId ||
      newTarget.plugins[0].id===newTarget.plugins[1].id ||
      original.chains.some((c,i)=>{
        const after=complete.chains[i];
        return !after || c.id!==after.id || c.name!==after.name ||
          c.order!==after.order || c.color!==after.color ||
          c.inputFormat!==after.inputFormat || c.outputFormat!==after.outputFormat ||
          c.inputCount!==after.inputCount || c.outputCount!==after.outputCount ||
          (c.id!==targetChainId && JSON.stringify(c.plugins)!==JSON.stringify(after.plugins));
      }))
    throw new Error('Chaîne atomique : états, ordre, chaînes ou connexions divergents.');
  return {
    chainId:targetChainId,chainName:newTarget.name,
    previousPluginCount:original.pluginCount,nextPluginCount:complete.pluginCount,
    addedPlugins:newTarget.plugins.map(p=>({id:p.id,name:p.name,typeId:p.typeId,format:p.format})),
    bytes:second.bytes
  };
}

/**
 * MULTI-NATIVE-01 — all-or-nothing native F6 on two selected, differently
 * sized audio chains. Two LP-produced, independently verified donor pairs
 * are required: mono AU and stereo AU, both from the EXACT same before file.
 *
 * Never clones a plugin's UID, invents its opaque state, or attempts two
 * instances of the same variant. All edits happen on temporary private bytes.
 * This is NOT generic multi-insertion for an arbitrary set of chains/plugins.
 */
export function planAtomicDocumentedMixedF6(targetBytes, selectedChainIds,
  {referenceBefore, monoAfter, stereoAfter} = {}) {
  const source=byteCopy(targetBytes), reference=byteCopy(referenceBefore);
  const mono=byteCopy(monoAfter), stereo=byteCopy(stereoAfter);
  if (!source || !reference || !mono || !stereo ||
      !Array.isArray(selectedChainIds) || selectedChainIds.length!==2 ||
      selectedChainIds.some(x=>typeof x!=='string' || !ID.test(x)) ||
      new Set(selectedChainIds).size!==2)
    throw new Error('MULTI natif : deux chaînes distinctes et trois fichiers LP requis.');
  const initial=readRack2Project(source), sample=readRack2Project(reference);
  if (initial.appVersion!=='2026.1.0' || sample.appVersion!==initial.appVersion ||
      initial.pluginCount>256 || initial.chains.length<2 || initial.chains.length>64)
    throw new Error('MULTI natif : session ou version non documentée.');
  const selected=selectedChainIds.map(id=>initial.chains.find(c=>c.id===id));
  if (selected.some(c=>!c || c.plugins.length || c.inputFormat!==c.outputFormat ||
      !['mono','stereo'].includes(c.inputFormat) ||
      c.inputCount!==(c.inputFormat==='mono'?1:2) ||
      c.outputCount!==(c.outputFormat==='mono'?1:2)) ||
      new Set(selected.map(c=>c.inputFormat)).size!==2)
    throw new Error('MULTI natif : exactement une chaîne mono et une stéréo, toutes deux vides.');
  const monoId=selected.find(c=>c.inputFormat==='mono').id;
  const stereoId=selected.find(c=>c.inputFormat==='stereo').id;
  // Each call re-checks its before/after pair, four native nodes, opaque
  // chunks, UID collisions, global snapshot and every untouched node.
  const one=planGuardedCrossSessionF6Insertion(source,reference,mono,monoId);
  const two=planGuardedCrossSessionF6Insertion(one.bytes,reference,stereo,stereoId);
  const final=readRack2Project(two.bytes);
  const monoOut=final.chains.find(c=>c.id===monoId)?.plugins;
  const stereoOut=final.chains.find(c=>c.id===stereoId)?.plugins;
  if (one.pluginTypeId!==F6 ||
      two.pluginTypeId!=='AudioUnit-F6-RTA (s)-29d572e-5b426b7d' ||
      one.hostFormat!=='AU' || two.hostFormat!=='AU' ||
      final.pluginCount!==initial.pluginCount+2 ||
      final.chains.length!==initial.chains.length ||
      final.totalConnections!==initial.totalConnections ||
      final.otherConnections!==initial.otherConnections ||
      final.inputCount!==initial.inputCount || final.outputCount!==initial.outputCount ||
      links(final)!==links(initial) ||
      monoOut?.length!==1 || stereoOut?.length!==1 ||
      monoOut[0].id===stereoOut[0].id ||
      monoOut[0].typeId!==F6 ||
      stereoOut[0].typeId!=='AudioUnit-F6-RTA (s)-29d572e-5b426b7d' ||
      initial.chains.some((chain,i)=>{
        const next=final.chains[i];
        return !next || next.id!==chain.id || next.name!==chain.name ||
          next.order!==chain.order || next.color!==chain.color ||
          next.inputFormat!==chain.inputFormat || next.outputFormat!==chain.outputFormat ||
          next.inputCount!==chain.inputCount || next.outputCount!==chain.outputCount ||
          (chain.id!==monoId && chain.id!==stereoId &&
            JSON.stringify(chain.plugins)!==JSON.stringify(next.plugins));
      }))
    throw new Error('MULTI natif : vérification finale des deux chaînes refusée.');
  return {chainIds:[monoId,stereoId],chainNames:[
    initial.chains.find(c=>c.id===monoId).name,
    initial.chains.find(c=>c.id===stereoId).name],
    previousPluginCount:initial.pluginCount,nextPluginCount:final.pluginCount,
    addedPlugins:[{chainId:monoId,...monoOut[0]}, {chainId:stereoId,...stereoOut[0]}],
    bytes:two.bytes};
}

/**
 * LOT-TRANSACTION-NATIVE-02: a reusable transaction envelope for a list of
 * ALREADY documented LP donor-pair operations. It is deliberately not an
 * AU/VST3 factory: each action delegates to the existing conservative native
 * validators and keeps their eligibility/opaque-state constraints.
 *
 * Important: all stages run on private byte copies. If stage N fails, no
 * preceding stage is published and the caller's buffers remain untouched.
 * No UUID may be invented or copied twice. This low-level API is deliberately
 * not exposed as a new user-facing multi-plugin workflow pending UX validation.
 *
 * Actions:
 * { kind:'insert-f6', chainId, referenceBefore, donorAfter }
 * { kind:'append-after-f6', chainId, referenceBefore, donorAfter }
 * { kind:'insert-second-mono-f6', chainId, referenceBefore, donorAfter }
 *    The last kind uses the genuine LP-created second UID from F6 -> 2x F6.
 *
 * A chain may receive F6 then RCompressor within the same transaction, as
 * long as the entire native sequence is evidenced by LP donor pairs.
 */
export function planAtomicGuardedPluginActions(targetBytes, actions) {
  const input=byteCopy(targetBytes);
  if (!input || !Array.isArray(actions) || actions.length<1 || actions.length>16)
    throw new Error('Lot natif : session binaire et 1 à 16 opérations documentées requis.');
  const initial=readRack2Project(input);
  if (initial.appVersion!=='2026.1.0' || initial.chains.length<1 || initial.chains.length>64 ||
      initial.pluginCount>256 || initial.totalConnections>2048)
    throw new Error('Lot natif : version ou taille de session non documentée.');
  let current=input;
  const summary=[];
  for (let index=0; index<actions.length; index++) {
    const action=actions[index];
    if (!action || typeof action!=='object' || Array.isArray(action) ||
        !['insert-f6','append-after-f6','insert-second-mono-f6'].includes(action.kind) ||
        typeof action.chainId!=='string' || !ID.test(action.chainId) ||
        !initial.chains.some(chain=>chain.id===action.chainId))
      throw new Error(`Lot natif : opération ${index+1} inconnue ou chaîne absente.`);
    const reference=byteCopy(action.referenceBefore), donor=byteCopy(action.donorAfter);
    if (!reference || !donor)
      throw new Error(`Lot natif : couple avant/après manquant pour l’opération ${index+1}.`);
    const before=readRack2Project(current);
    const prev=before.chains.find(c=>c.id===action.chainId);
    const result=action.kind==='insert-f6' ?
      planGuardedCrossSessionF6Insertion(current,reference,donor,action.chainId) :
      action.kind==='append-after-f6' ?
      planDocumentedCrossSessionAppendInsertion(current,reference,donor,action.chainId) :
      {bytes:experimentGraftDistinctMonoF6FromSecondInstance(
        current,reference,donor,action.chainId)};
    const updated=readRack2Project(result.bytes);
    const next=updated.chains.find(c=>c.id===action.chainId);
    const added=next?.plugins.at(-1);
    const known=new Set(before.chains.flatMap(chain=>chain.plugins.map(plugin=>plugin.id)));
    if (!prev || !next || !added || !added.id || known.has(added.id) ||
        next.plugins.length!==prev.plugins.length+1 ||
        next.plugins.slice(0,-1).some((p,j)=>p.id!==prev.plugins[j].id ||
          p.typeId!==prev.plugins[j].typeId || p.format!==prev.plugins[j].format) ||
        updated.pluginCount!==before.pluginCount+1 ||
        updated.chains.length!==before.chains.length ||
        updated.totalConnections!==before.totalConnections ||
        updated.otherConnections!==before.otherConnections ||
        updated.inputCount!==before.inputCount || updated.outputCount!==before.outputCount ||
        links(updated)!==links(before) ||
        before.chains.some((chain,j)=>{
          const newChain=updated.chains[j];
          return !newChain || chain.id!==newChain.id || chain.name!==newChain.name ||
            chain.order!==newChain.order || chain.color!==newChain.color ||
            chain.inputCount!==newChain.inputCount || chain.outputCount!==newChain.outputCount ||
            chain.inputFormat!==newChain.inputFormat || chain.outputFormat!==newChain.outputFormat ||
            (chain.id!==action.chainId &&
             JSON.stringify(chain.plugins)!==JSON.stringify(newChain.plugins));
        }))
      throw new Error(`Lot natif : invariants non respectés après l’opération ${index+1}.`);
    summary.push(Object.freeze({
      kind:action.kind,chainId:action.chainId,chainName:next.name,
      pluginId:added.id,pluginName:added.name,pluginTypeId:added.typeId,
      hostFormat:added.format,position:next.plugins.length-1
    }));
    current=result.bytes;
  }
  const complete=readRack2Project(current);
  const globalIds=complete.chains.flatMap(chain=>chain.plugins.map(plugin=>plugin.id));
  if (new Set(globalIds).size!==globalIds.length ||
      complete.pluginCount!==initial.pluginCount+summary.length ||
      complete.chains.length!==initial.chains.length ||
      complete.totalConnections!==initial.totalConnections ||
      complete.otherConnections!==initial.otherConnections ||
      complete.inputCount!==initial.inputCount || complete.outputCount!==initial.outputCount ||
      links(complete)!==links(initial) ||
      initial.chains.some((chain,j)=>{
        const next=complete.chains[j];
        return !next || next.id!==chain.id || next.name!==chain.name ||
          next.order!==chain.order || next.color!==chain.color ||
          next.inputCount!==chain.inputCount || next.outputCount!==chain.outputCount ||
          next.inputFormat!==chain.inputFormat || next.outputFormat!==chain.outputFormat ||
          chain.plugins.some((p,k)=>!next.plugins[k] || next.plugins[k].id!==p.id ||
            next.plugins[k].typeId!==p.typeId || next.plugins[k].format!==p.format);
      }))
    throw new Error('Lot natif : contrôle final de la session entière refusé.');
  return {
    previousPluginCount:initial.pluginCount,
    nextPluginCount:complete.pluginCount,
    operations:summary,
    bytes:current
  };
}

/**
 * MULTI-MONO-02 — two separately LP-issued F6-RTA(m) AU instances on TWO
 * selected empty mono chains. Requires a linked, exact byte-for-byte sequence
 *  empty -> F6(first UID) -> F6 + F6(second UID), produced by LP 2026.1.0.
 * The second instance is copied unmodified from LP, never synthesized/remapped.
 * A previous real LP session with two mono F6 chains was validated manually;
 * every new donor still goes through both structural validators and SHA vault.
 */
export function planAtomicDocumentedTwinMonoF6(targetBytes, selectedChainIds,
  {referenceBefore, monoAfter, appendBefore, secondAfter} = {}) {
  const source=byteCopy(targetBytes), empty=byteCopy(referenceBefore), first=byteCopy(monoAfter);
  const linked=byteCopy(appendBefore), second=byteCopy(secondAfter);
  if(!source || !empty || !first || !linked || !second ||
      !Array.isArray(selectedChainIds) || selectedChainIds.length!==2 ||
      selectedChainIds.some(id=>typeof id!=='string' || !ID.test(id)) ||
      new Set(selectedChainIds).size!==2)
    throw new Error('MULTI mono : deux chaînes distinctes et deux couples LP requis.');
  if(!sameBytes(first,linked))
    throw new Error('MULTI mono : deuxième modèle sans continuité exacte avec le premier.');
  const original=readRack2Project(source);
  if(original.appVersion!=='2026.1.0' || original.chains.length<2 ||
      original.chains.length>64 || original.pluginCount>256 ||
      original.totalConnections>2048)
    throw new Error('MULTI mono : version ou session non documentée.');
  const selected=selectedChainIds.map(id=>original.chains.find(c=>c.id===id));
  if(selected.some(c=>!c || c.plugins.length || c.inputFormat!=='mono' ||
      c.outputFormat!=='mono' || c.inputCount!==1 || c.outputCount!==1))
    throw new Error('MULTI mono : deux chaînes mono vides 1→1 obligatoires.');
  // Deterministic visual order, regardless of the order returned by the UI.
  const ordered=original.chains.filter(c=>selectedChainIds.includes(c.id));
  if(ordered.length!==2)throw new Error('MULTI mono : sélection ambiguë.');
  const firstResult=planGuardedCrossSessionF6Insertion(source,empty,first,ordered[0].id);
  if(firstResult.pluginTypeId!==F6 || firstResult.hostFormat!=='AU')
    throw new Error('MULTI mono : premier donneur non documenté.');
  const secondBytes=experimentGraftDistinctMonoF6FromSecondInstance(
    firstResult.bytes,linked,second,ordered[1].id);
  const done=readRack2Project(secondBytes);
  const plugins=ordered.map(c=>done.chains.find(d=>d.id===c.id)?.plugins);
  const ids=plugins.map(p=>p?.[0]?.id);
  if(plugins.some(p=>p?.length!==1 || p[0]?.typeId!==F6 || p[0]?.format!=='AU') ||
      ids.some(id=>!id || !ID.test(id)) || new Set(ids).size!==2 ||
      done.pluginCount!==original.pluginCount+2 ||
      done.chains.length!==original.chains.length ||
      done.totalConnections!==original.totalConnections ||
      done.otherConnections!==original.otherConnections ||
      done.inputCount!==original.inputCount || done.outputCount!==original.outputCount ||
      links(done)!==links(original) ||
      original.chains.some((c,i)=>{
        const n=done.chains[i];
        return !n || n.id!==c.id || n.name!==c.name || n.order!==c.order ||
          n.color!==c.color || n.inputFormat!==c.inputFormat ||
          n.outputFormat!==c.outputFormat || n.inputCount!==c.inputCount ||
          n.outputCount!==c.outputCount ||
          (selectedChainIds.includes(c.id) ? n.plugins.length!==1 :
            JSON.stringify(n.plugins)!==JSON.stringify(c.plugins));
      }))throw new Error('MULTI mono : état, chaînes ou routage altérés.');
  return {
    chainIds:ordered.map(c=>c.id),chainNames:ordered.map(c=>c.name),
    addedPlugins:plugins.map((p,i)=>({chainId:ordered[i].id,...p[0]})),
    previousPluginCount:original.pluginCount,nextPluginCount:done.pluginCount,
    bytes:secondBytes
  };
}
