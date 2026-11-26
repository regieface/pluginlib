/**
 * INSERT-05 experiment: port a previously validated donor insertion onto a
 * source that differs from the reference-before file ONLY through L-Prep's
 * validated native chain metadata writer. INSERT-06 allows the specifically
 * LP-verified swap OH / KICK, but no other reordering and no unvalidated
 * combination of a swap with a name/colour edit.
 *
 * Not cross-session reuse: the chain ids, routing, plugin states, other trees
 * and opaque data must be byte-identical once these metadata edits are undone.
 * No I/O, no automatic insertion, no source/donor mutation; caller must export
 * to a DISTINCT new file and validate the result in LiveProfessor.
 */
import { readRack2Project } from './lprep-rack2-reader.mjs';
import { rewriteRack2Metadata } from './lprep-rack2-native.mjs';
import { planDocumentedRack2PluginInsertion } from './lprep-rack2-donor-plan.mjs';

const fail = reason => { throw new Error(`INSERT-05 refuse : ${reason}`); };
const bytesOf = value => value instanceof Uint8Array ? value.slice() :
  value instanceof ArrayBuffer ? new Uint8Array(value.slice(0)) : fail('tampon binaire requis');
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const listById = project => new Map(project.chains.map(chain => [chain.id, chain]));
const sameConnections = (a,b) => JSON.stringify(a.connections) === JSON.stringify(b.connections);

export function portDocumentedRack2DonorAfterMetadataEdits(referenceBefore, referenceDonor, editedBefore) {
  const referenceBytes = bytesOf(referenceBefore);
  const donorBytes = bytesOf(referenceDonor);
  const editedBytes = bytesOf(editedBefore);
  for (const bytes of [referenceBytes, donorBytes, editedBytes])
    if (bytes.length < 32 || bytes.length > 32 * 1024 * 1024) fail('taille du fichier invalide');
  const ref = readRack2Project(referenceBytes);
  const candidate = readRack2Project(editedBytes);
  if (ref.appVersion !== '2026.1.0' || candidate.appVersion !== ref.appVersion ||
      ref.projectFileVersion !== candidate.projectFileVersion ||
      ref.inputCount !== candidate.inputCount || ref.outputCount !== candidate.outputCount ||
      ref.pluginCount !== candidate.pluginCount ||
      ref.totalConnections !== candidate.totalConnections ||
      ref.otherConnections !== candidate.otherConnections ||
      !sameConnections(ref, candidate) || ref.chains.length !== candidate.chains.length)
    fail('version, ports, plugins ou routages divergents');
  const byId = listById(candidate);
  if (byId.size !== ref.chains.length) fail('identifiants de chaînes ambigus');
  const changes = [];
  const reverse = [];
  for (const previous of ref.chains) {
    const current = byId.get(previous.id);
    if (!current) fail('chaîne absente ou identifiant différent');
    for (const field of ['inputFormat','outputFormat','inputCount','outputCount','inputs','outputs','plugins']) {
      if (JSON.stringify(previous[field]) !== JSON.stringify(current[field]))
        fail(`chaîne ${previous.name}: structure ${field} modifiée`);
    }
    if (previous.name !== current.name || previous.color !== current.color ||
        previous.order !== current.order) {
      changes.push({id:previous.id,name:current.name,color:current.color,order:current.order});
      reverse.push({id:previous.id,name:previous.name,color:previous.color,order:previous.order});
    }
  }
  // INSERT-06: the user opened, saved and reopened in LP the precise swap
  // KICK(0),OH(1) -> OH(0),KICK(1) in the four-chain fixture. This does
  // NOT authorize arbitrary permutations or a simultaneous untested rename.
  const referenceOrder = ref.chains.map(c => c.name);
  const targetOrder = candidate.chains.map(c => c.name);
  const reordered = ref.chains.some(previous => byId.get(previous.id).order !== previous.order);
  if (reordered) {
    if (JSON.stringify(referenceOrder) !== JSON.stringify(['KICK','OH','BASS','FX REV']) ||
        JSON.stringify(targetOrder) !== JSON.stringify(['OH','KICK','BASS','FX REV']) ||
        ref.chains.some(previous => {
          const current = byId.get(previous.id);
          return current.name !== previous.name || current.color !== previous.color;
        }))
      fail('seule l’inversion OH/KICK sans autre édition simultanée a été validée dans LP');
  }
  if (changes.length === 0) {
    if (!same(referenceBytes,editedBytes)) fail('octets différents sans changement de métadonnée autorisé');
  } else {
    // Exact-byte equality is the gate: reject ANY undisclosed project, routing,
    // snapshot, AU or opaque delta even if the high-level reader misses it.
    const independentlyRebuilt = rewriteRack2Metadata(referenceBytes, changes);
    if (!same(independentlyRebuilt,editedBytes))
      fail('la source modifiée ne correspond pas octet par octet aux seules éditions autorisées');
    const restored = rewriteRack2Metadata(editedBytes, reverse);
    if (!same(restored,referenceBytes)) fail('modifications de métadonnées non réversibles');
  }
  // Existing writer validates exact original before/donor and documented recipe.
  const insertion = planDocumentedRack2PluginInsertion(referenceBytes,donorBytes);
  if (insertion.previousPluginCount !== 0 || insertion.pluginName !== 'F6-RTA (m)' ||
      insertion.hostFormat !== 'AU' || insertion.chainName !== 'KICK' ||
      insertion.pluginTypeId !== 'AudioUnit-F6-RTA (m)-f8604374-5b426b63')
    fail('portabilité validée uniquement pour le F6-RTA AU mono sur KICK');
  const validatedOutput = insertion.bytes;
  const output = changes.length ? rewriteRack2Metadata(validatedOutput, changes) : validatedOutput;
  const final = readRack2Project(output);
  if (!sameConnections(candidate,final) ||
      final.pluginCount !== candidate.pluginCount+1 ||
      final.chains.length !== candidate.chains.length) fail('invariants après insertion non conservés');
  const finalById = listById(final);
  for (const chain of candidate.chains) {
    const updated = finalById.get(chain.id);
    if (!updated || updated.name !== chain.name || updated.color !== chain.color ||
        updated.order !== chain.order || updated.inputFormat !== chain.inputFormat ||
        updated.outputFormat !== chain.outputFormat || updated.inputCount !== chain.inputCount ||
        updated.outputCount !== chain.outputCount ||
        JSON.stringify(updated.inputs) !== JSON.stringify(chain.inputs) ||
        JSON.stringify(updated.outputs) !== JSON.stringify(chain.outputs))
      fail('la chaîne cible ou une chaîne voisine a changé');
  }
  if (changes.length) {
    const reverted = rewriteRack2Metadata(output,reverse);
    if (!same(reverted,validatedOutput)) fail('sortie non réversible octet par octet');
  } else if (!same(output,validatedOutput)) fail('sortie différente de la recette validée');
  const {bytes:ignored, ...description} = insertion;
  const target = finalById.get(insertion.chainId);
  if (!target) fail('chaîne cible du donneur absente après portabilité');
  return {...description,chainName:target.name,bytes:output,
    changes:changes.map(({id,name,color,order})=>({id,name,color,order})),
    sourceStructure:reordered ? 'identique sauf inversion OH/KICK validée' : 'identique sauf nom/couleur',
    lpValidationRequired:true};
}
