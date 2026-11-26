import { resolveRack2AUOccurrences, sameRack2Bytes } from './lprep-rack2-au-resolution.mjs';
/**
 * Session de travail native .rack2, conservée UNIQUEMENT en mémoire.
 * Les plugins, leur état, le patch, MIDI, snapshots et formats sont en lecture seule.
 * Le seul sérialiseur utilisé réécrit noms, couleurs et ordre dans une COPIE.
 */
import { projectRack2AUPreset, planRack2PresetBindings, reviewRack2MultiChainPreset } from './lprep-rack2-presets.mjs';
import { readRack2Project } from './lprep-rack2-reader.mjs';
import {isRoutedAUAppendTarget,planAttestedCrossSessionAUInsertion} from './lprep-rack2-au-attested.mjs';
import { planDocumentedRack2PluginInsertion, planDocumentedCrossSessionMonoF6Insertion, planDocumentedCrossSessionAppendInsertion } from './lprep-rack2-donor-plan.mjs';
import { planAtomicDocumentedMonoChain, planAtomicDocumentedMixedF6, planAtomicDocumentedTwinMonoF6, planAtomicGuardedPluginActions } from './lprep-rack2-chain-batch.mjs';
import { portDocumentedRack2DonorAfterMetadataEdits } from './lprep-rack2-donor-metadata-port.mjs';
import { rewriteRack2Metadata, rewriteRack2PatchDestinations } from './lprep-rack2-native.mjs';
import { rewriteRack2InputSources } from './lprep-rack2-patch-sources.mjs';
import { rewriteRack2OutputLinks } from './lprep-rack2-patch-links.mjs';
import { rewriteRack2FirstMonoPatch, rewriteRack2InputLinks } from './lprep-rack2-patch-input-links.mjs';

import { rewriteRack2ChainLinks, rewriteRack2FirstInsertLink } from './lprep-rack2-patch-chain-links.mjs';
import { rewriteRack2EmptyMonoChain, rewriteRack2EmptyChain } from './lprep-rack2-patch-chains.mjs';
const encoder = new TextEncoder();
const HEX = /^#[0-9a-fA-F]{6}$/;
const CONTROL = /[\x00-\x1f\x7f]/;
const OUT_ID = '0200000000000000';
const IN_ID = '0100000000000000';
const linkKey = edge => `${edge.fromId}/${edge.fromChannel}:${edge.toId}/${edge.toChannel}`;
function sameLinks(actual, expected) {
  if (actual.length !== expected.length) return false;
  const ordered = expected.map(linkKey).sort();
  return actual.map(linkKey).sort().every((key, index) => key === ordered[index]);
}
function checkName(value) {
  if (typeof value !== 'string' || !value.trim() || encoder.encode(value).length > 128 || CONTROL.test(value))
    throw new Error('Nom de chaîne vide, trop long (128 octets UTF-8 max.) ou invalide.');
  return value.trim();
}
export class Rack2Workspace {
  #originalSource;
  #source;
  #snapshot;
  #chains;
  #connections;
  #refs;
  constructor(source, fileName) {
    if (!/\.rack2$/i.test(fileName || '')) throw new Error('Fichier .rack2 attendu.');
    this.#source = source instanceof Uint8Array ? source.slice() :
      source instanceof ArrayBuffer ? new Uint8Array(source.slice(0)) : null;
    if (!this.#source) throw new Error('Fichier binaire attendu.');
    this.#originalSource = this.#source.slice();
    this.#snapshot = readRack2Project(this.#source);
    // Vérifie AVANT d'autoriser la moindre édition que les deux représentations
    // natives concordent et que la version LP est réécrivable.
    const verified = rewriteRack2Metadata(this.#source);
    if (verified.length !== this.#source.length || verified.some((byte, i) => byte !== this.#source[i]))
      throw new Error('La vérification native sans modification a échoué.');
    this.#chains = this.#snapshot.chains.map(chain => ({ ...chain,
      plugins: chain.plugins.map(plugin => ({ ...plugin })),
      inputs: [...chain.inputs], outputs: [...chain.outputs] }));
    this.#connections = this.#snapshot.connections.map(edge => ({ ...edge }));
    this.#refs = this.#snapshot.connections.map((edge, index) => index);
    this.fileName = fileName;
  }
  get summary() {
    const { appVersion, inputCount, outputCount, pluginCount, totalConnections, otherConnections, warnings } = this.#snapshot;
    return { appVersion, inputCount, outputCount, pluginCount,
      totalConnections: this.#connections.length,
      otherConnections: this.#connections.filter(e => !(e.fromId === IN_ID && this.#chains.some(c => c.id === e.toId)) &&
        !(e.toId === OUT_ID && this.#chains.some(c => c.id === e.fromId))).length, warnings: [...warnings] };
  }
  get chains() {
    return this.#chains.map((chain, order) => ({ ...chain, order, plugins: chain.plugins.map(p => ({ ...p })),
      inputs: [...chain.inputs], outputs: [...chain.outputs] }));
  }

  get connections() {
    return this.#connections.map(edge => ({ ...edge }));
  }

  #routingUpdates(edges = this.#connections, refs = this.#refs) {
    return edges.flatMap((edge, index) => {
      const originalIndex = refs[index];
      if (originalIndex === null) return [];
      const original = this.#snapshot.connections[originalIndex];
      if (edge.toId === original.toId && edge.toChannel === original.toChannel) return [];
      return [{ fromId: original.fromId, fromChannel: original.fromChannel,
        toId: original.toId, toChannel: original.toChannel,
        nextToId: edge.toId, nextToChannel: edge.toChannel }];
    });
  }
  #sourceUpdates(edges = this.#connections, refs = this.#refs) {
    return edges.flatMap((edge, index) => {
      const originalIndex = refs[index];
      if (originalIndex === null) return [];
      const original = this.#snapshot.connections[originalIndex];
      if (edge.fromId === original.fromId && edge.fromChannel === original.fromChannel) return [];
      return [{ fromId: original.fromId, fromChannel: original.fromChannel,
        toId: edge.toId, toChannel: edge.toChannel, nextFromChannel: edge.fromChannel }];
    });
  }
  #linkOperations(edges = this.#connections, refs = this.#refs) {
    const retained = new Set(refs.filter(ref => ref !== null));
    const removed = this.#snapshot.connections.flatMap((edge, index) =>
      retained.has(index) ? [] : [{ kind: 'remove', ...edge }]);
    const added = edges.flatMap((edge, index) =>
      refs[index] === null ? [{ kind: 'add', ...edge }] : []);
    return [...removed, ...added];
  }
  #renderConnections(source, edges = this.#connections, refs = this.#refs) {
    const dest = rewriteRack2PatchDestinations(source, this.#routingUpdates(edges, refs));
    const inputs = rewriteRack2InputSources(dest, this.#sourceUpdates(edges, refs));
    const ops = this.#linkOperations(edges, refs);
    const known = id => this.#chains.some(c => c.id === id);
    if (ops.some(op => !((op.toId === OUT_ID && known(op.fromId)) ||
        (op.fromId === IN_ID && known(op.toId)) ||
        (known(op.fromId) && known(op.toId) && op.fromId !== op.toId))))
      throw new Error('Ajout/retrait de liaison inconnue interdit.');
    const output = rewriteRack2OutputLinks(inputs, ops.filter(op => op.toId === OUT_ID));
    const hardware = rewriteRack2InputLinks(output, ops.filter(op => op.fromId === IN_ID));
    const result = rewriteRack2ChainLinks(hardware,
      ops.filter(op => known(op.fromId) && known(op.toId)));
    const actual = readRack2Project(result);
    if (!sameLinks(actual.connections, edges) || actual.pluginCount !== this.#snapshot.pluginCount ||
        actual.inputCount !== this.#snapshot.inputCount ||
        actual.outputCount !== this.#snapshot.outputCount)
      throw new Error('Le Patch natif genere ne correspond pas aux connexions en memoire.');
    return result;
  }
  rerouteInputChannel(index, nextFromChannel) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= this.#connections.length)
      throw new Error('Connexion native introuvable.');
    const edge = this.#connections[index];
    if (this.#refs[index] === null || edge.fromId !== '0100000000000000')
      throw new Error('Seule une source IN existante peut etre modifiee.');
    const candidate = this.#connections.map(edge => ({ ...edge }));
    candidate[index].fromChannel = nextFromChannel;
    this.#renderConnections(this.#source, candidate);
    this.#connections = candidate;
  }
  rerouteDestination(index, nextToId, nextToChannel) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= this.#connections.length)
      throw new Error('Connexion native introuvable.');
    const candidate = this.#connections.map(edge => ({ ...edge }));
    candidate[index] = { ...candidate[index], toId: nextToId, toChannel: nextToChannel };
    this.#renderConnections(this.#source, candidate);
    this.#connections = candidate;
  }
  addOutputConnection(chainId, fromChannel, toChannel) {
    const chain = this.#chains.find(chain => chain.id === chainId);
    if (!chain || !Number.isSafeInteger(fromChannel) || fromChannel < 1 ||
        fromChannel > chain.outputCount || !Number.isSafeInteger(toChannel) ||
        toChannel < 1 || toChannel > this.#snapshot.outputCount)
      throw new Error('Source ou destination OUT invalide.');
    const newEdge = { fromId: chainId, toId: OUT_ID, fromChannel, toChannel };
    if (this.#connections.some(edge => linkKey(edge) === linkKey(newEdge)))
      throw new Error('Cette connexion existe deja.');
    const candidate = [...this.#connections.map(edge => ({ ...edge })), newEdge];
    const refs = [...this.#refs, null];
    this.#renderConnections(this.#source, candidate, refs);
    this.#connections = candidate;
    this.#refs = refs;
  }
  removeOutputConnection(index) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= this.#connections.length)
      throw new Error('Connexion native introuvable.');
    const edge = this.#connections[index];
    if (edge.toId !== OUT_ID || !this.#chains.some(chain => chain.id === edge.fromId))
      throw new Error('Seule une connexion OUT materielle est retirable.');
    const candidate = this.#connections.map(edge => ({ ...edge }));
    const refs = [...this.#refs];
    candidate.splice(index, 1);
    refs.splice(index, 1);
    this.#renderConnections(this.#source, candidate, refs);
    this.#connections = candidate;
    this.#refs = refs;
  }
  addInputConnection(chainId, toChannel, fromChannel) {
    const chain = this.#chains.find(c => c.id === chainId);
    if (!chain || !Number.isSafeInteger(toChannel) || toChannel < 1 ||
        toChannel > chain.inputCount || !Number.isSafeInteger(fromChannel) ||
        fromChannel < 1 || fromChannel > this.#snapshot.inputCount)
      throw new Error('Entree ou destination de chaine invalide.');
    const edge = { fromId: IN_ID, toId: chainId, fromChannel, toChannel };
    if (this.#connections.some(e => linkKey(e) === linkKey(edge)))
      throw new Error('Cette connexion IN existe deja.');
    const candidate = [...this.#connections.map(e => ({ ...e })), edge];
    const refs = [...this.#refs, null];
    this.#renderConnections(this.#source, candidate, refs);
    this.#connections = candidate;
    this.#refs = refs;
  }
  removeInputConnection(index) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= this.#connections.length)
      throw new Error('Connexion native introuvable.');
    const edge = this.#connections[index];
    if (edge.fromId !== IN_ID || !this.#chains.some(c => c.id === edge.toId))
      throw new Error('Seule une entree materielle est retirable.');
    const candidate = this.#connections.map(e => ({ ...e }));
    const refs = [...this.#refs];
    candidate.splice(index, 1);
    refs.splice(index, 1);
    this.#renderConnections(this.#source, candidate, refs);
    this.#connections = candidate;
    this.#refs = refs;
  }
  /** LP-like unified source/destination selection. Hardware + known chain ports.
   * Each selection is { id, channel }; all changes to this lane are atomic.
   */
  setNativeLaneConnections(chainId, direction, lane, selection) {
    const chain = this.#chains.find(c => c.id === chainId);
    const input = direction === 'input';
    if (!chain || !['input', 'output'].includes(direction) ||
        !Number.isSafeInteger(lane) || lane < 1 ||
        lane > (input ? chain.inputCount : chain.outputCount) || !Array.isArray(selection))
      throw new Error('Port natif non reconnu.');
    const peers = new Map(this.#chains.map(c => [c.id, c]));
    const hardwareId = input ? IN_ID : OUT_ID;
    const keys = new Set();
    const wanted = [];
    for (const item of selection) {
      const peer = peers.get(item?.id);
      const maximum = item?.id === hardwareId
        ? (input ? this.#snapshot.inputCount : this.#snapshot.outputCount)
        : (input ? peer?.outputCount : peer?.inputCount);
      if (!item || !Number.isSafeInteger(item.channel) || item.channel < 1 ||
          !maximum || item.channel > maximum || item.id === chainId ||
          (!input && item.id === OUT_ID && this.#snapshot.outputCount >= 32 &&
            (item.channel === 31 || item.channel === 32)))
        throw new Error('Destination ou source non autorisee.');
      const key = `${item.id}/${item.channel}`;
      if (keys.has(key)) throw new Error('Connexion dupliquee.');
      keys.add(key);
      wanted.push(input
        ? { fromId: item.id, fromChannel: item.channel, toId: chainId, toChannel: lane }
        : { fromId: chainId, fromChannel: lane, toId: item.id, toChannel: item.channel });
    }
    const related = e => input
      ? e.toId === chainId && e.toChannel === lane
      : e.fromId === chainId && e.fromChannel === lane;
    if (this.#connections.some(e => related(e) &&
        !(e[input ? 'fromId' : 'toId'] === hardwareId || peers.has(e[input ? 'fromId' : 'toId']))))
      throw new Error('Connexion native inconnue : lecture seule.');
    const old = this.#connections.filter(related).map(linkKey).sort();
    const target = wanted.map(linkKey).sort();
    if (old.length === target.length && old.every((key, i) => key === target[i])) return false;
    const edges = [], refs = [];
    for (let i = 0; i < this.#connections.length; i++) {
      const edge = this.#connections[i];
      if (related(edge)) continue;
      edges.push({ ...edge }); refs.push(this.#refs[i]);
    }
    const originalKeys = new Map(this.#snapshot.connections.map((e, i) => [linkKey(e), i]));
    for (const edge of wanted) {
      edges.push(edge);
      refs.push(originalKeys.has(linkKey(edge)) ? originalKeys.get(linkKey(edge)) : null);
    }
    this.#renderConnections(this.#source, edges, refs);
    this.#connections = edges; this.#refs = refs;
    return true;
  }
  /** Change the complete selection for one documented hardware I/O lane atomically. */
  setHardwareLaneConnections(chainId, direction, lane, channels) {
    const chain = this.#chains.find(c => c.id === chainId);
    if (!chain || !['input', 'output'].includes(direction) ||
        !Number.isSafeInteger(lane) || lane < 1 ||
        lane > (direction === 'input' ? chain.inputCount : chain.outputCount) ||
        !Array.isArray(channels)) throw new Error('Port de chaine invalide.');
    const input = direction === 'input';
    const max = input ? this.#snapshot.inputCount : this.#snapshot.outputCount;
    if (channels.some(c => !Number.isSafeInteger(c) || c < 1 || c > max) ||
        new Set(channels).size !== channels.length)
      throw new Error('Selection de canaux invalide.');
    if (!input && max >= 32 && channels.some(c => c === 31 || c === 32))
      throw new Error('OUT31-32 reservees a la musique.');
    const laneEdge = e => input
      ? e.toId === chainId && e.toChannel === lane
      : e.fromId === chainId && e.fromChannel === lane;
    if (this.#connections.some(e => laneEdge(e) &&
        (input ? e.fromId !== IN_ID : e.toId !== OUT_ID)))
      throw new Error('Connexion complexe : port en lecture seule.');
    const hardwareEdge = e => laneEdge(e) && (input ? e.fromId === IN_ID : e.toId === OUT_ID);
    const prior = this.#connections.filter(hardwareEdge);
    if (!input && max >= 32 && prior.some(e => e.toChannel === 31 || e.toChannel === 32))
      throw new Error('Port avec sortie reservee : lecture seule.');
    const already = new Set(prior.map(e => input ? e.fromChannel : e.toChannel));
    const wanted = new Set(channels);
    if (wanted.size === already.size && [...wanted].every(n => already.has(n))) return false;
    const edges = [], refs = [];
    for (let i = 0; i < this.#connections.length; i++) {
      const e = this.#connections[i];
      const channel = input ? e.fromChannel : e.toChannel;
      if (hardwareEdge(e) && !wanted.has(channel)) continue;
      edges.push({ ...e }); refs.push(this.#refs[i]);
    }
    for (const channel of [...wanted].sort((a, b) => a - b)) {
      if (already.has(channel)) continue;
      edges.push(input
        ? { fromId: IN_ID, fromChannel: channel, toId: chainId, toChannel: lane }
        : { fromId: chainId, fromChannel: lane, toId: OUT_ID, toChannel: channel });
      refs.push(null);
    }
    // All validation happens BEFORE mutating this workspace.
    this.#renderConnections(this.#source, edges, refs);
    this.#connections = edges;
    this.#refs = refs;
    return true;
  }
  get dirty() {
    return this.#source.length !== this.#originalSource.length ||
      this.#source.some((byte, index) => byte !== this.#originalSource[index]) ||
      this.#linkOperations().length > 0 || this.#sourceUpdates().length > 0 || this.#routingUpdates().length > 0 || this.#chains.some((chain, order) => {
      const original = this.#snapshot.chains[order];
      return chain.id !== original.id || chain.name !== original.name || chain.color !== original.color;
    });
  }
  #find(id) {
    const chain = this.#chains.find(chain => chain.id === id);
    if (!chain) throw new Error('Chaîne native introuvable.');
    return chain;
  }
  rename(id, name) { this.#find(id).name = checkName(name); }
  recolor(id, color) {
    if (!HEX.test(color)) throw new Error('Couleur hexadécimale invalide.');
    this.#find(id).color = color.toLowerCase();
  }
  recolorMany(ids, color) {
    if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length || !HEX.test(color))
      throw new Error('Sélection ou couleur invalide.');
    // Toutes les chaînes sont validées avant la moindre mutation en mémoire.
    const chains = ids.map(id => this.#find(id));
    for (const chain of chains) chain.color = color.toLowerCase();
  }
  move(id, delta) {
    if (delta !== 1 && delta !== -1) throw new Error('Déplacement non autorisé.');
    const index = this.#chains.findIndex(c => c.id === id);
    if (index < 0) throw new Error('Chaîne native introuvable.');
    const target = index + delta;
    if (target < 0 || target >= this.#chains.length) return false;
    const [chain] = this.#chains.splice(index, 1);
    this.#chains.splice(target, 0, chain);
    return true;
  }
  // Même contrat que le glisser-déposer du constructeur : insérer avant une
  // autre chaîne, ou à la fin si beforeId vaut null. N'altère aucune donnée LP.
  moveBefore(id, beforeId = null) {
    const index = this.#chains.findIndex(chain => chain.id === id);
    if (index < 0) throw new Error('Chaîne native introuvable.');
    if (beforeId === id) return false;
    if (beforeId !== null && !this.#chains.some(chain => chain.id === beforeId))
      throw new Error('Chaîne cible native introuvable.');
    const result = this.#chains.filter(chain => chain.id !== id);
    const destination = beforeId === null ? result.length : result.findIndex(chain => chain.id === beforeId);
    result.splice(destination, 0, this.#chains[index]);
    if (result.every((chain, position) => chain.id === this.#chains[position].id)) return false;
    this.#chains = result;
    return true;
  }
  // PATCH-07: consume the current working COPY before a structural edit. The
  // result becomes the next in-memory baseline only after all validations pass.
  #adoptStructuralCopy(bytes) {
    const next = new Rack2Workspace(bytes, this.fileName);
    this.#source = next.#source;
    this.#snapshot = next.#snapshot;
    this.#chains = next.#chains;
    this.#connections = next.#connections;
    this.#refs = next.#refs;
  }
  /** Preview only: does not touch the current session or the donor. */
  previewDocumentedPluginDonor(donor) {
    if (this.dirty)
      throw new Error('Enregistrer une copie puis rouvrir une session non modifiée avant cette insertion expérimentale.');
    const plan = planDocumentedRack2PluginInsertion(this.#source, donor);
    // No writable bytes exposed from the workspace preview.
    const {bytes, ...description} = plan;
    return description;
  }
  /** Atomic in-memory insertion, restricted to LP-validated donor recipes. */
  insertDocumentedPluginDonor(donor) {
    if (this.dirty)
      throw new Error('Insertion expérimentale refusée : la session comporte déjà des modifications non exportées.');
    const plan = planDocumentedRack2PluginInsertion(this.#source, donor);
    // Reparse and validate the complete next workspace BEFORE adopting it.
    this.#adoptStructuralCopy(plan.bytes);
    const {bytes, ...description} = plan;
    return description;
  }
  /** INSERT-05: same chain IDs, routing, opaque data; ONLY native metadata edits. */
  previewDocumentedPluginDonorFromReference(referenceBefore, donor) {
    if (this.dirty)
      throw new Error('Exporter puis rouvrir la session avant une insertion native portable.');
    const plan = portDocumentedRack2DonorAfterMetadataEdits(referenceBefore, donor, this.#source);
    const {bytes, ...description} = plan;
    return description;
  }
  insertDocumentedPluginDonorFromReference(referenceBefore, donor) {
    if (this.dirty)
      throw new Error('Session modifiée : insertion native portable refusée.');
    const plan = portDocumentedRack2DonorAfterMetadataEdits(referenceBefore, donor, this.#source);
    this.#adoptStructuralCopy(plan.bytes);
    const {bytes, ...description} = plan;
    return description;
  }
  /** INSERT-11: verified independent mono session, explicit selected chain ID. */
  previewCrossSessionMonoF6(referenceBefore, donor, targetChainId = this.#chains[0]?.id) {
    if (this.dirty) throw new Error('Exporter et rouvrir une session non modifiée avant la greffe inter-session.');
    const {bytes, ...summary}=planDocumentedCrossSessionMonoF6Insertion(this.#source, referenceBefore, donor, targetChainId);
    return summary;
  }
  insertCrossSessionMonoF6(referenceBefore, donor, targetChainId = this.#chains[0]?.id) {
    if (this.dirty) throw new Error('Session modifiée : greffe inter-session refusée.');
    const {bytes, ...summary}=planDocumentedCrossSessionMonoF6Insertion(this.#source, referenceBefore, donor, targetChainId);
    this.#adoptStructuralCopy(bytes);
    return summary;
  }
  canPreviewRoutedNativeAU(chainId) {
    const chain = this.#chains.find(item => item.id === chainId);
    if (isRoutedAUAppendTarget(chain,this.#connections)) return true;
    if (!chain || chain.plugins.length || !['mono/mono','stereo/stereo'].includes(
      `${chain.inputFormat}/${chain.outputFormat}`)) return false;
    const incoming = this.#connections.filter(edge => edge.toId === chainId);
    const outgoing = this.#connections.filter(edge => edge.fromId === chainId);
    return incoming.length === chain.inputCount && outgoing.length === chain.outputCount &&
      incoming.every(edge => edge.fromId === IN_ID) && outgoing.every(edge => edge.toId === OUT_ID) &&
      Array.from({length:chain.inputCount}, (_,i) => i+1).every(lane => incoming.some(edge => edge.toChannel === lane)) &&
      Array.from({length:chain.outputCount}, (_,i) => i+1).every(lane => outgoing.some(edge => edge.fromChannel === lane));
  }
  async previewAttestedNativeAU(referenceBefore,donor,targetChainId,localApproval=null) {
    if (this.dirty && !this.canPreviewRoutedNativeAU(targetChainId))
      throw new Error('La copie modifiée exige un Insert entièrement raccordé aux E/S virtuelles et compatible avec la preuve AU.');
    const {bytes,...summary}=await planAttestedCrossSessionAUInsertion(
      this.toRack2Copy(),referenceBefore,donor,targetChainId,localApproval);
    return summary;
  }
  async insertAttestedNativeAU(referenceBefore,donor,targetChainId,localApproval=null,
    canCommit=()=>true) {
    if(typeof canCommit!=='function') throw new TypeError('Garde de transaction AU invalide.');
    if (this.dirty && !this.canPreviewRoutedNativeAU(targetChainId))
      throw new Error('La copie modifiée exige un Insert entièrement raccordé aux E/S virtuelles et compatible avec la preuve AU.');
    const startingBytes=this.toRack2Copy();
    const unchanged=()=>{
      const current=this.toRack2Copy();
      return current.length===startingBytes.length && current.every((byte,index)=>byte===startingBytes[index]);
    };
    const {bytes,...summary}=await planAttestedCrossSessionAUInsertion(
      startingBytes,referenceBefore,donor,targetChainId,localApproval);
    if(!unchanged() || !(await canCommit()) || !unchanged())
      throw new Error('Contexte AU changé avant validation finale : aucune modification.');
    this.#adoptStructuralCopy(bytes);
    return summary;
  }
  /** Empilement vérifié depuis un vrai couple LP F6 -> F6+F6/RCompressor.
   * La session de travail et ses états sont remplacés en mémoire seulement.
   */
  previewCrossSessionDocumentedAppend(referenceBefore, donor, targetChainId) {
    if (this.dirty) throw new Error('Exporter et rouvrir la session avant empilement inter-session.');
    const {bytes, ...summary}=planDocumentedCrossSessionAppendInsertion(this.#source,referenceBefore,donor,targetChainId);
    return summary;
  }
  insertCrossSessionDocumentedAppend(referenceBefore, donor, targetChainId) {
    if (this.dirty) throw new Error('Session modifiée : empilement inter-session refusé.');
    const {bytes, ...summary}=planDocumentedCrossSessionAppendInsertion(this.#source,referenceBefore,donor,targetChainId);
    this.#adoptStructuralCopy(bytes);
    return summary;
  }
  /** Prepare a complete two-plugin chain, with no intermediate workspace mutation. */
  previewAtomicDocumentedMonoChain(donors, targetChainId) {
    if (this.dirty) throw new Error('Exporter et rouvrir la session avant une chaîne atomique.');
    const {bytes,...summary}=planAtomicDocumentedMonoChain(this.#source,targetChainId,donors);
    return summary;
  }
  insertAtomicDocumentedMonoChain(donors, targetChainId) {
    if (this.dirty) throw new Error('Session modifiée : insertion atomique refusée.');
    const {bytes,...summary}=planAtomicDocumentedMonoChain(this.#source,targetChainId,donors);
    this.#adoptStructuralCopy(bytes);
    return summary;
  }
  /** MULTI-NATIVE-01: two target chains, F6 mono + F6 stereo; all or none. */
  previewAtomicDocumentedMixedF6(donors, targetChainIds) {
    if (this.dirty) throw new Error('Exporter et rouvrir la session avant une insertion multiple.');
    const {bytes,...summary}=planAtomicDocumentedMixedF6(this.#source,targetChainIds,donors);
    return summary;
  }
  insertAtomicDocumentedMixedF6(donors, targetChainIds) {
    if (this.dirty) throw new Error('Session modifiée : insertion multiple refusée.');
    const {bytes,...summary}=planAtomicDocumentedMixedF6(this.#source,targetChainIds,donors);
    this.#adoptStructuralCopy(bytes);
    return summary;
  }
  /** MULTI-MONO-02: exactly two separately LP-created mono F6 instance UIDs. */
  previewAtomicDocumentedTwinMonoF6(donors, targetChainIds) {
    if(this.dirty)throw new Error('Exporter et rouvrir avant une insertion multiple mono.');
    const {bytes,...summary}=planAtomicDocumentedTwinMonoF6(this.#source,targetChainIds,donors);
    return summary;
  }
  insertAtomicDocumentedTwinMonoF6(donors, targetChainIds) {
    if(this.dirty)throw new Error('Session modifiée : transaction multiple refusée.');
    const {bytes,...summary}=planAtomicDocumentedTwinMonoF6(this.#source,targetChainIds,donors);
    this.#adoptStructuralCopy(bytes);
    return summary;
  }
  /** Generic transaction envelope for only prevalidated AU donor operations.
   * No new plugin identities are authorized and no partial workspace commits.
   * The caller supplies every exact before/after donor pair for each stage.
   */
  previewAtomicGuardedPluginActions(actions) {
    if (this.dirty) throw new Error('Exporter et rouvrir la session avant un lot natif.');
    const {bytes,...summary}=planAtomicGuardedPluginActions(this.#source,actions);
    return summary;
  }
  insertAtomicGuardedPluginActions(actions) {
    if (this.dirty) throw new Error('Session modifiée : transaction native refusée.');
    const {bytes,...summary}=planAtomicGuardedPluginActions(this.#source,actions);
    this.#adoptStructuralCopy(bytes);
    return summary;
  }
  get emptyHardwarePatchTargets() {
    const connected = new Set(this.#connections.flatMap(edge => [edge.fromId, edge.toId]));
    return this.chains.filter(chain => !chain.plugins.length && !connected.has(chain.id) &&
      ['mono/mono','stereo/stereo','mono/stereo'].includes(`${chain.inputFormat}/${chain.outputFormat}`));
  }
  previewEmptyInsertHardwarePatch(edits) {
    if (!Array.isArray(edits) || !edits.length) throw new Error('Choisis au moins un raccordement.');
    const before = this.toRack2Copy();
    const ids = new Set(edits.map(edit => edit.chainId));
    const eligible = new Set(this.emptyHardwarePatchTargets.map(chain => chain.id));
    const lanes = new Set(edits.map(edit => `${edit.chainId}/${edit.direction}/${edit.lane}`));
    if (lanes.size !== edits.length || [...ids].some(id => !eligible.has(id)))
      throw new Error('Le lot exige des Inserts vides et entièrement non patchés, avec un choix par voie.');
    for (const id of ids) {
      // La suppression en mémoire vérifie le modèle Insert et refuse les références
      // inattendues, y compris celles qui ne figurent pas dans le Patch audio.
      rewriteRack2EmptyChain(before, {kind:'remove', id});
    }
    const startsEmpty = this.#connections.length === 0;
    if (startsEmpty && (edits.length !== 2 || ids.size !== 1 ||
        !edits.some(edit => edit.direction === 'input') || !edits.some(edit => edit.direction === 'output') ||
        edits.some(edit => edit.lane !== 1 || edit.channel !== 1)))
      throw new Error('Premier Patch attesté uniquement pour Virtual Input 1 → Insert mono → Virtual Output 1.');
    const candidate = new Rack2Workspace(startsEmpty ? rewriteRack2FirstMonoPatch(before, edits[0].chainId) : before,
      this.fileName);
    if (!startsEmpty) for (const {chainId,direction,lane,channel} of edits)
      candidate.setHardwareLaneConnections(chainId,direction,lane,[channel]);
    const after = candidate.toRack2Copy();
    const inverse = new Rack2Workspace(after, this.fileName);
    for (const {chainId,direction,lane} of edits)
      inverse.setHardwareLaneConnections(chainId,direction,lane,[]);
    const restored = inverse.toRack2Copy();
    if (restored.length !== before.length || restored.some((byte,index) => byte !== before[index]))
      throw new Error('Le raccordement ne préserve pas intégralement le contenu de la copie.');
    return {
      connections:candidate.connections,
      apply:() => {
        const current = this.toRack2Copy();
        if (current.length !== before.length || current.some((byte,index) => byte !== before[index]))
          throw new Error('La copie native a changé. Recalcule le lot de Patch.');
        this.#adoptStructuralCopy(after);
      }
    };
  }
  /** ClearPatch natif intégral : retire uniquement les points audio que les
   * lecteurs et sérialiseurs documentés savent relire. Le moindre point audio
   * non représentable fait refuser le lot entier par #renderConnections.
   */
  previewClearPatch() {
    const before = this.toRack2Copy();
    const snapshot = readRack2Project(before);
    if (!snapshot.connections.length) return { connections: [], apply: () => false };
    const candidate = new Rack2Workspace(before, this.fileName);
    const after = candidate.#renderConnections(candidate.#source, [], []);
    const cleared = readRack2Project(after);
    const withoutPatch = chains => chains.map(({ inputs: _inputs, outputs: _outputs, ...chain }) => chain);
    if (cleared.totalConnections !== 0 || cleared.connections.length !== 0 ||
        cleared.pluginCount !== snapshot.pluginCount ||
        cleared.inputCount !== snapshot.inputCount || cleared.outputCount !== snapshot.outputCount ||
        JSON.stringify(withoutPatch(cleared.chains)) !== JSON.stringify(withoutPatch(snapshot.chains)))
      throw new Error('ClearPatch natif refuse : la copie sans Patch ne respecte pas les invariants.');
    const connections = snapshot.connections.map(edge => ({ ...edge }));
    return {
      connections,
      apply: () => {
        const current = this.toRack2Copy();
        if (current.length !== before.length || current.some((byte, index) => byte !== before[index]))
          throw new Error('La copie native a changé. Recalcule ClearPatch.');
        this.#adoptStructuralCopy(after);
        return true;
      }
    };
  }
  previewEmptyChainBatch(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('Ajoute au moins une chaîne vide.');
    const formats = new Map([['mono/mono','mono'],['stereo/stereo','stereo'],['mono/stereo','mono-stereo']]);
    const requests = rows.map(row => {
      const format = formats.get(`${row.inputFormat}/${row.outputFormat}`);
      if (row.role !== 'insert' || row.presetRef || row.dlNumber !== null || !format)
        throw new Error('En natif, seuls les Inserts vides mono, stéréo ou mono → stéréo sont pris en charge.');
      if (!HEX.test(row.color)) throw new Error('Choisis une couleur explicite pour chaque chaîne native.');
      return { name:checkName(row.name), color:row.color, format };
    });
    const before = this.toRack2Copy();
    const candidate = new Rack2Workspace(before, this.fileName);
    const existing = candidate.chains;
    const connections = candidate.connections;
    for (const row of requests) {
      const id = candidate.addEmptyChain(row.name, row.format);
      candidate.recolor(id, row.color);
    }
    const after = candidate.toRack2Copy();
    const chains = readRack2Project(after).chains;
    if (chains.length !== existing.length + requests.length ||
        existing.some((chain, index) => JSON.stringify(chain) !== JSON.stringify(chains[index])) ||
        !sameLinks(candidate.connections, connections))
      throw new Error('L’aperçu natif ne conserve pas les chaînes ou les connexions existantes.');
    return {
      rows:chains.map(({name,inputFormat,outputFormat,color}, index) =>
        ({name,inputFormat,outputFormat,color,added:index >= existing.length})),
      apply:() => {
        const current = this.toRack2Copy();
        if (current.length !== before.length || current.some((byte,index) => byte !== before[index]))
          throw new Error('La copie native a changé. Recalcule l’aperçu.');
        this.#adoptStructuralCopy(after);
      }
    };
  }
  async previewAutomaticAU(occurrences, options, { preset = null, bindings } = {}) {
    const before = this.toRack2Copy();
    const current = () => (options.canUse?.() ?? true) && sameRack2Bytes(this.toRack2Copy(), before);
    const candidate = new Rack2Workspace(before, this.fileName);
    let routes = [];
    if (preset) {
      const projected = projectRack2AUPreset(preset);
      const plan = candidate.previewMultiChainPreset(projected.preset, bindings);
      routes = plan.routes;
      plan.apply();
      const added = candidate.chains.slice(this.chains.length);
      occurrences = projected.occurrences.map(item => ({ ...item, chainId: added[item.chainIndex].id }));
    }
    const prepared = await resolveRack2AUOccurrences(candidate.toRack2Copy(), occurrences, {
      ...options, canUse: current,
      legacy: (bytes, chainId, record, available, index) => {
        if (preset || this.dirty || index !== 0 || record.qualificationStatus === 'read-only-au') return null;
        const scratch = new Rack2Workspace(bytes, this.fileName);
        try {
          let summary;
          if (available.crossSessionIds.includes(record.id)) {
            const target = scratch.chains.find(chain => chain.id === chainId);
            summary = target?.plugins.length === 1
              ? scratch.insertCrossSessionDocumentedAppend(record.sourceBytes, record.donorBytes, chainId)
              : scratch.insertCrossSessionMonoF6(record.sourceBytes, record.donorBytes, chainId);
          } else if (record.chainId === chainId) {
            if (available.portableIds.includes(record.id))
              summary = scratch.insertDocumentedPluginDonorFromReference(record.sourceBytes, record.donorBytes);
            else if (record.sourceHash === available.sourceHash)
              summary = scratch.insertDocumentedPluginDonor(record.donorBytes);
          }
          return summary?.chainId === chainId ? { ...summary, bytes: scratch.toRack2Copy() } : null;
        } catch { return null; }
      },
      eligible: (bytes, chainId, index) => {
        if (!preset && !this.dirty && index === 0) return true;
        return new Rack2Workspace(bytes, this.fileName).canPreviewRoutedNativeAU(chainId);
      }
    });
    if (!current()) throw new Error('Cet aperçu est périmé.');
    return { routes, operations: prepared.operations, apply: async () => {
      if (!current()) throw new Error('Cet aperçu est périmé.');
      await prepared.revalidate();
      if (!current()) throw new Error('Cet aperçu est périmé.');
      this.#adoptStructuralCopy(prepared.bytes);
    } };
  }
  previewMultiChainPreset(preset, bindings) {
    const review = reviewRack2MultiChainPreset(this, preset);
    const { edits, routes } = planRack2PresetBindings(review, bindings);
    const before = this.toRack2Copy();
    const candidate = new Rack2Workspace(before, this.fileName);
    const start = candidate.chains.length;
    const batch = candidate.previewEmptyChainBatch(preset.structure.chains.map(chain => ({ ...chain, dlNumber: null })));
    batch.apply();
    const added = candidate.chains.slice(start);
    const inverse = new Rack2Workspace(candidate.toRack2Copy(), this.fileName);
    for (const { id } of added.slice().reverse()) inverse.removeEmptyChain(id);
    const restored = inverse.toRack2Copy();
    if (restored.length !== before.length || restored.some((byte, index) => byte !== before[index]))
      throw new Error('Le bloc ne préserve pas intégralement la copie native.');
    if (edits.length) {
      candidate.previewEmptyInsertHardwarePatch(edits.map(({ chainIndex, ...edit }) =>
        ({ ...edit, chainId: added[chainIndex].id }))).apply();
    }
    let after = candidate.toRack2Copy();
    const [internal] = review.internalRoutes;
    if (internal) after = rewriteRack2FirstInsertLink(after, added[internal.fromIndex].id, added[internal.toIndex].id);
    return {
      routes,
      apply: () => {
        const current = this.toRack2Copy();
        if (current.length !== before.length || current.some((byte, index) => byte !== before[index]))
          throw new Error('Cet aperçu est périmé : la copie native a changé.');
        this.#adoptStructuralCopy(after);
      }
    };
  }
  addEmptyMonoChain(name) { return this.addEmptyChain(name, 'mono'); }
  addEmptyChain(name, format = 'mono') {
    name = checkName(name);
    if (!['mono','stereo','mono-stereo'].includes(format))
      throw new Error('Format natif non documenté.');
    const ids = new Set(this.#chains.map(chain => chain.id));
    const nextBytes = rewriteRack2EmptyChain(this.toRack2Copy(), { kind: 'add', name, format });
    const after = readRack2Project(nextBytes);
    const created = after.chains.filter(chain => !ids.has(chain.id));
    const expectedIn = format === 'stereo' ? 'stereo' : 'mono';
    const expectedOut = format === 'mono' ? 'mono' : 'stereo';
    if (created.length !== 1 || created[0].name !== name || created[0].plugins.length ||
        created[0].inputFormat !== expectedIn || created[0].outputFormat !== expectedOut)
      throw new Error('Vérification de création native échouée.');
    this.#adoptStructuralCopy(nextBytes);
    return created[0].id;
  }
  canRemoveEmptyMonoChain(id) {
    const chain = this.#chains.at(-1);
    return Boolean(chain && chain.id === id && chain.inputFormat === 'mono' &&
      chain.outputFormat === 'mono' && this.canRemoveEmptyChain(id));
  }
  canRemoveEmptyChain(id) {
    const chain = this.#chains.find(item => item.id === id);
    const known = chain && ['mono/mono','stereo/stereo','mono/stereo'].includes(
      `${chain.inputFormat}/${chain.outputFormat}`);
    return Boolean(known && chain.plugins.length === 0 &&
      !this.#connections.some(edge => edge.fromId === id || edge.toId === id));
  }
  removeEmptyMonoChain(id) {
    if (!this.canRemoveEmptyMonoChain(id))
      throw new Error('Seule la dernière chaîne mono, vide et non patchée peut être supprimée.');
    return this.removeEmptyChain(id);
  }
  removeEmptyChain(id) {
    if (!this.canRemoveEmptyChain(id))
      throw new Error('La chaîne doit être vide et non patchée, de format natif documenté.');
    const nextBytes = rewriteRack2EmptyChain(this.toRack2Copy(), { kind: 'remove', id });
    const after = readRack2Project(nextBytes);
    if (after.chains.some(chain => chain.id === id))
      throw new Error('Vérification de suppression native échouée.');
    this.#adoptStructuralCopy(nextBytes);
    return true;
  }
  reset() {
    // Revenir au véritable fichier importé, y compris si des chaînes ont été ajoutées.
    this.#source = this.#originalSource.slice();
    this.#snapshot = readRack2Project(this.#source);
    this.#chains = this.#snapshot.chains.map(chain => ({ ...chain,
      plugins: chain.plugins.map(plugin => ({ ...plugin })),
      inputs: [...chain.inputs], outputs: [...chain.outputs] }));
    this.#connections = this.#snapshot.connections.map(edge => ({ ...edge }));
    this.#refs = this.#snapshot.connections.map((edge, index) => index);
  }
  toRack2Copy() {
    const withMetadata = rewriteRack2Metadata(this.#source, this.#chains.map((chain, order) => ({
      id: chain.id, name: chain.name, color: chain.color, order
    })));
    const result = this.#renderConnections(withMetadata);
    // Vérification croisée, sans jamais muter les octets chargés.
    const after = readRack2Project(result);
    if (after.chains.length !== this.#chains.length || after.chains.some((chain, order) =>
      chain.id !== this.#chains[order].id || chain.name !== this.#chains[order].name ||
      chain.color !== this.#chains[order].color)) throw new Error('La copie .rack2 n’a pas passé la vérification finale.');
    if (!sameLinks(after.connections, this.#connections))
      throw new Error('La copie .rack2 ne conserve pas les connexions attendues.');
    return result;
  }
}
