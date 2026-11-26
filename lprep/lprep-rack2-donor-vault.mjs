/**
 * INSERT-02 — bibliothèque locale de donneurs LiveProfessor EXPLICITEMENT
 * enregistrés. Chaque donneur complet est attaché au SHA-256 exact du .rack2
 * source. Aucun catalogue global, aucune conversion de plugin et aucune licence
 * ne sont déduits de cette archive. Les données restent dans l'IndexedDB locale.
 */
const DIGEST = /^[0-9a-f]{64}$/;
const MAX_BYTES = 32 * 1024 * 1024;
const MAX_PER_SOURCE = 32;
import { planDocumentedCrossSessionMonoF6Insertion, planDocumentedCrossSessionAppendInsertion } from './lprep-rack2-donor-plan.mjs';
import { readRack2Project } from './lprep-rack2-reader.mjs';
import {planAttestedCrossSessionAUInsertion} from './lprep-rack2-au-attested.mjs';
import { planAtomicDocumentedMonoChain, planAtomicDocumentedMixedF6, planAtomicDocumentedTwinMonoF6 } from './lprep-rack2-chain-batch.mjs';
import { portDocumentedRack2DonorAfterMetadataEdits } from './lprep-rack2-donor-metadata-port.mjs';
const text = value => typeof value === 'string' && value.length > 0 &&
  value.length <= 256 && !/[\u0000-\u001f\u007f]/.test(value) && value.trim() === value;

export async function sha256Rack2(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 32 || bytes.length > MAX_BYTES)
    throw new TypeError('Session .rack2 binaire invalide.');
  if (!globalThis.crypto?.subtle?.digest)
    throw new Error('SHA-256 local indisponible : aucun modèle ne peut être enregistré.');
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, '0')).join('');
}

export function validateDonorRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record) ||
    !DIGEST.test(record.sourceHash) || !DIGEST.test(record.donorHash) ||
    !text(record.productId) || !text(record.productName) ||
    !text(record.pluginTypeId) || !text(record.pluginName) ||
    !text(record.chainId) || !text(record.chainName) ||
    !['AU','VST3'].includes(record.hostFormat) ||
    !(record.donorBytes instanceof Uint8Array) ||
    record.donorBytes.length < 32 || record.donorBytes.length > MAX_BYTES ||
    (record.sourceBytes !== undefined &&
      (!(record.sourceBytes instanceof Uint8Array) || record.sourceBytes.length < 32 ||
        record.sourceBytes.length > MAX_BYTES)) ||
    (record.qualificationStatus !== undefined &&
      record.qualificationStatus !== 'read-only-au') ||
    record.id !== `${record.sourceHash}|${record.productId}|${record.pluginTypeId}`)
    throw new TypeError('Modèle LP local incomplet ou invalide.');
  return {...record, donorBytes:record.donorBytes.slice(),
    ...(record.sourceBytes ? {sourceBytes:record.sourceBytes.slice()} : {})};
}

export async function prepareDonorRecord(source, donor, product, summary) {
  if (!(source instanceof Uint8Array) || !(donor instanceof Uint8Array) ||
    !product || !summary || typeof summary !== 'object')
    throw new TypeError('Session, donneur et association explicite requis.');
  const [sourceHash, donorHash] = await Promise.all([sha256Rack2(source), sha256Rack2(donor)]);
  return validateDonorRecord({
    id:`${sourceHash}|${product.id}|${summary.pluginTypeId}`,
    sourceHash, donorHash, productId:product.id, productName:product.name,
    pluginTypeId:summary.pluginTypeId, pluginName:summary.pluginName,
    chainId:summary.chainId, chainName:summary.chainName,
    hostFormat:summary.hostFormat, donorBytes:donor.slice(),sourceBytes:source.slice()
  });
}

export function eligibleDonorsForSource(records, sourceHash) {
  if (!DIGEST.test(sourceHash) || !Array.isArray(records))
    throw new TypeError('Empreinte du projet ou inventaire invalide.');
  const ids = new Set();
  const filtered = records.map(validateDonorRecord).filter(record => {
    if (record.sourceHash !== sourceHash) return false;
    if (ids.has(record.id)) throw new Error('Modèles en double pour la même variante.');
    ids.add(record.id);
    return true;
  });
  if (filtered.length > MAX_PER_SOURCE) throw new Error('Nombre anormal de modèles pour une session.');
  return filtered;
}

// Choix depuis une fiche de la bibliothèque : exactitude du SHA source et
// de l'identité produit confirmée, sans comparaison approximative des noms.
export function documentedDonorsForProduct(records, sourceHash, productId) {
  if (!text(productId)) throw new TypeError('Fiche de produit invalide.');
  return eligibleDonorsForSource(records,sourceHash).filter(item => item.productId === productId);
}

function idbRequest(request) {
  return new Promise((resolve,reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB : lecture impossible.'));
  });
}

/** Exact byte comparison; no hash calculation may suspend an IDB transaction. */
function sameDonorBytes(a, b) {
  return a instanceof Uint8Array && b instanceof Uint8Array &&
    a.length === b.length && a.every((value, index) => value === b[index]);
}
/** Compare the confirmed record to the current one, including opaque bytes. */
function sameDonorRecord(a, b) {
  const aKeys = Object.keys(a).sort(), bKeys = Object.keys(b).sort();
  if (aKeys.length !== bKeys.length || aKeys.some((key, i) => key !== bKeys[i]))
    return false;
  return aKeys.every(key => a[key] instanceof Uint8Array || b[key] instanceof Uint8Array
    ? sameDonorBytes(a[key], b[key]) : Object.is(a[key], b[key]));
}

export class LocalRack2DonorVault {
  constructor({ databaseName = 'lprep-donneurs-rack2-v1', indexedDB = globalThis.indexedDB } = {}) {
    this.databaseName = databaseName;
    this.indexedDB = indexedDB;
    this.connection = null;
  }
  async connect() {
    if (!this.indexedDB) throw new Error('Stockage local IndexedDB indisponible.');
    if (!this.connection) {
      const request = this.indexedDB.open(this.databaseName, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('donors'))
          request.result.createObjectStore('donors', {keyPath:'id'});
      };
      this.connection = idbRequest(request).then(db => {
        db.onversionchange = () => { db.close(); this.connection = null; };
        return db;
      }).catch(error => { this.connection = null; throw error; });
    }
    return this.connection;
  }
  async run(mode, operation) {
    const db = await this.connect();
    const tx = db.transaction('donors', mode);
    // Install transaction listeners BEFORE running user code: that callback can
    // throw synchronously after enqueueing a write. If it rejects while the
    // transaction is active, abort explicitly rather than silently committing.
    const completion = new Promise((resolve,reject)=>{
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error('Erreur IndexedDB.'));
      tx.onabort = () => reject(tx.error || new Error('Transaction IndexedDB annulée.'));
    });
    const guarded = (async () => {
      try { return await operation(tx.objectStore('donors')); }
      catch (error) {
        try { tx.abort(); } catch { /* Already completed/aborted: cannot undo a commit. */ }
        throw error;
      }
    })();
    // Attach to BOTH promises immediately to handle early transaction errors.
    const [value] = await Promise.all([guarded,completion]);
    return value;
  }
  async listForSource(sourceHash) {
    if (!DIGEST.test(sourceHash)) throw new TypeError('Empreinte source invalide.');
    const all = await this.run('readonly', store => idbRequest(store.getAll()));
    return eligibleDonorsForSource(all,sourceHash);
  }

  /**
   * INSERT-05: exact records remain valid without their old before-file.
   * Only newer records that explicitly store a SHA-verified reference before
   * may be considered for metadata-only portability. Full native verification
   * is performed BEFORE a record is shown as compatible. No writing here.
   */
  async listReusableForSource(sourceBytes, {targetChainId = null, auApprovals = []} = {}) {
    if(!Array.isArray(auApprovals) || auApprovals.length>64)
      throw new Error('Attestations AU locales invalides.');
    const sourceHash = await sha256Rack2(sourceBytes);
    const all = await this.run('readonly', store => idbRequest(store.getAll()));
    if (all.length > 2048)
      throw new Error('Trop de modèles locaux pour vérifier leur intégrité sans risque.');
    const records = [], portableIds = [], crossSessionIds = [], attestedAUIds = [];
    // Enumerate only candidate empty mono topologies (up to three chains).
    // Matching names never authorize a native insertion; the complete guarded
    // writer is run against each eligible donor before exposing it in the UI.
    let independentMono=false;
    try {
      const project=readRack2Project(sourceBytes);
      // This candidate set is scoped to the selected native chain, not a guessed name.
      if (targetChainId !== null && !project.chains.some(c=>c.id===targetChainId))
        throw new Error('Chaîne sélectionnée absente de la session.');
      const single=project.chains.length===1 && ['KICK','SNARE'].includes(project.chains[0].name);
      const documentedPair=project.chains.length===2 &&
        project.chains[0].name==='KICK' && project.chains[0].order===0 &&
        project.chains[1].name==='SNARE' && project.chains[1].order===1 &&
        project.chains[1].id==='d1e2f30405060708';
      independentMono=project.appVersion==='2026.1.0' &&
        project.chains.length>=1 && project.chains.length<=3 &&
        project.chains.every((c,i)=>c.order===i && c.inputFormat==='mono' &&
          c.outputFormat==='mono' && c.inputCount===1 && c.outputCount===1 &&
          c.plugins.length===0) && project.pluginCount===0 &&
        project.totalConnections===0 && project.connections.length===0;
      // Legacy single/pair prototypes remain guarded in the planner.
      void single; void documentedPair;
    } catch { /* source may be unsupported; original exact-SHA behavior remains */ }
    const ids = new Set();
    for (const raw of all) {
      const record = validateDonorRecord(raw);
      if (ids.has(record.id)) throw new Error('Modèles locaux dupliqués.');
      ids.add(record.id);
      const localAUApproval=auApprovals.find(a=>a?.id===`${record.sourceHash}|${record.donorHash}`) || null;
      if (record.sourceHash === sourceHash) {
        // DONNEUR-INTEGRITE-13: matching the declared source SHA is not a
        // certificate that the archived donor bytes still match their SHA.
        // Refuse a corrupted same-session record before exposing it in the UI,
        // including the legacy path with no archived BEFORE reference.
        if (await sha256Rack2(record.donorBytes) !== record.donorHash ||
            (record.sourceBytes &&
              await sha256Rack2(record.sourceBytes) !== record.sourceHash))
          throw new Error('Intégrité du donneur de cette session altérée : aucune sélection.');
        // A known AU attestation remains usable for its original before-file.
        // Recheck hashes and the complete writer instead of falling back to
        // an old F6-only preview when the donor is opened from its own source.
        if (record.sourceBytes && targetChainId && record.hostFormat==='AU') {
          if (await sha256Rack2(record.sourceBytes)!==record.sourceHash ||
              await sha256Rack2(record.donorBytes)!==record.donorHash)
            throw new Error('Intégrité de la référence ou du donneur local non conforme.');
          try {
            const preview=await planAttestedCrossSessionAUInsertion(
              sourceBytes,record.sourceBytes,record.donorBytes,targetChainId,localAUApproval);
            if(preview.pluginTypeId===record.pluginTypeId){
              attestedAUIds.push(record.id);crossSessionIds.push(record.id);
            }
          }catch{ /* other AU variants remain read-only */ }
        }
        records.push(record);
        continue;
      }
      if (!record.sourceBytes) continue; // Legacy donors stay exact-SHA only.
      if (await sha256Rack2(record.sourceBytes) !== record.sourceHash ||
          await sha256Rack2(record.donorBytes) !== record.donorHash)
        throw new Error('Intégrité de la référence ou du donneur local non conforme.');
      try {
        portDocumentedRack2DonorAfterMetadataEdits(record.sourceBytes, record.donorBytes, sourceBytes);
        records.push(record);
        portableIds.push(record.id);
        continue;
      } catch { /* compare the distinct-session case below, never guess */ }
      // Only an independently LP-tested exact AU pair is permitted through
      // the product-independent transplant. Other AUs remain read-only.
      if(targetChainId && record.hostFormat==='AU') {
        try {
          const prepared=await planAttestedCrossSessionAUInsertion(
            sourceBytes,record.sourceBytes,record.donorBytes,targetChainId,localAUApproval);
          if(prepared.pluginTypeId===record.pluginTypeId) {
            records.push(record); crossSessionIds.push(record.id);
            attestedAUIds.push(record.id); continue;
          }
        } catch { /* not an authorized exact LP proof or incompatible target */ }
      }
      let guardedGraft = false, guardedAppend = false;
      try {
        const project=readRack2Project(sourceBytes);
        const selected=project.chains.find(c=>c.id===(targetChainId || project.chains[0]?.id));
        guardedAppend=project.appVersion==='2026.1.0' && project.chains.length>=1 &&
          project.chains.length<=64 && selected?.inputFormat==='mono' &&
          selected?.outputFormat==='mono' && selected?.plugins.length===1 &&
          selected.plugins[0].typeId==='AudioUnit-F6-RTA (m)-f8604374-5b426b63';
        guardedGraft=project.appVersion==='2026.1.0' && project.chains.length>=1 &&
          project.chains.length<=64 && selected?.plugins.length===0 &&
          (selected?.inputFormat==='mono' && selected?.outputFormat==='mono' ||
           selected?.inputFormat==='stereo' && selected?.outputFormat==='stereo');
      } catch { /* Donor verification below remains the final authority. */ }
      if ((!independentMono && !guardedGraft && !guardedAppend) ||
          !['AudioUnit-F6-RTA (m)-f8604374-5b426b63',
            'AudioUnit-F6-RTA (s)-29d572e-5b426b7d',
            'AudioUnit-RCompressor (m)-371320d3-5f547263'].includes(record.pluginTypeId) ||
          record.hostFormat !== 'AU') continue;
      try {
        if (guardedAppend)
          planDocumentedCrossSessionAppendInsertion(sourceBytes,record.sourceBytes,record.donorBytes,targetChainId);
        else
          planDocumentedCrossSessionMonoF6Insertion(sourceBytes,record.sourceBytes,record.donorBytes,targetChainId);
      } catch { continue; }
      records.push(record);
      crossSessionIds.push(record.id);
    }
    if (records.length > MAX_PER_SOURCE)
      throw new Error('Trop de modèles candidats : aucune sélection automatique autorisée.');
    return {sourceHash, records, portableIds, crossSessionIds, attestedAUIds};
  }
  /** AU candidate vault is deliberately disjoint from the native insertion
   * list. The pair's LP provenance is SHA-verified; a separate native writer
   * must pass before an explicit experimental COPY can be downloaded.
   */
  async listStagedAUForTarget(targetBytes, {targetChainId,productId=null}={}) {
    if (!(targetBytes instanceof Uint8Array) ||
        typeof targetChainId!=='string' || !/^[a-f0-9]{16}$/.test(targetChainId) ||
        (productId!==null && !text(productId)))
      throw new Error('Laboratoire AU : cible et chaîne sélectionnée requises.');
    const target=readRack2Project(targetBytes);
    if(target.chains.filter(c=>c.id===targetChainId).length!==1)
      throw new Error('Laboratoire AU : chaîne cible introuvable.');
    const hash=await sha256Rack2(targetBytes);
    const all=await this.run('readonly',store=>idbRequest(store.getAll()));
    if(all.length>2048)throw new Error('Laboratoire AU : coffre trop volumineux.');
    const ids=new Set(), records=[];
    for(const raw of all){
      const record=validateDonorRecord(raw);
      if(ids.has(record.id))throw new Error('Laboratoire AU : donneurs dupliqués.');
      ids.add(record.id);
      if(record.qualificationStatus!=='read-only-au' || !record.sourceBytes ||
         record.hostFormat!=='AU' || record.sourceHash===hash || record.donorHash===hash ||
         (productId!==null && record.productId!==productId)) continue;
      if(await sha256Rack2(record.sourceBytes)!==record.sourceHash ||
         await sha256Rack2(record.donorBytes)!==record.donorHash)
        throw new Error('Laboratoire AU : donneur archivé altéré.');
      records.push(record);
      if(records.length>64)throw new Error('Laboratoire AU : trop de candidats.');
    }
    return records;
  }
  /** One-click atomic chain candidates, never guessed from names or licenses.
   * All four private LP files must be present in the local vault with exact
   * before/after linkage, SHA-256 verified, and pass both native writers.
   * Zero pairs => no action, multiple pairs => UI must ask rather than guess.
   */
  async listAtomicMonoChainsForSource(targetBytes, {targetChainId} = {}) {
    if (!(targetBytes instanceof Uint8Array) ||
        typeof targetChainId!=='string' || !/^[a-f0-9]{16}$/.test(targetChainId))
      throw new Error('Chaîne atomique : source et sélection explicites requises.');
    const all=await this.run('readonly',store=>idbRequest(store.getAll()));
    if (all.length>2048) throw new Error('Trop de donneurs locaux pour une qualification sûre.');
    const records=all.map(validateDonorRecord);
    if (new Set(records.map(r=>r.id)).size!==records.length)
      throw new Error('Donneurs locaux dupliqués : refus de qualification.');
    const f6Type='AudioUnit-F6-RTA (m)-f8604374-5b426b63';
    const rcompType='AudioUnit-RCompressor (m)-371320d3-5f547263';
    const firsts=records.filter(r=>r.sourceBytes && r.hostFormat==='AU' && r.pluginTypeId===f6Type);
    const seconds=records.filter(r=>r.sourceBytes && r.hostFormat==='AU' && r.pluginTypeId===rcompType);
    const pairs=[];
    for(const first of firsts){
      for(const second of seconds){
        if(first.donorHash!==second.sourceHash) continue;
        // SHA-256 is checked immediately before any native recognition and
        // again at insertion. A source reference is never inferred by name.
        if(await sha256Rack2(first.sourceBytes)!==first.sourceHash ||
           await sha256Rack2(first.donorBytes)!==first.donorHash ||
           await sha256Rack2(second.sourceBytes)!==second.sourceHash ||
           await sha256Rack2(second.donorBytes)!==second.donorHash)
          throw new Error('Chaîne atomique : exemple LP archivé altéré.');
        try {
          const native=planAtomicDocumentedMonoChain(targetBytes,targetChainId,{
            emptyBefore:first.sourceBytes,f6After:first.donorBytes,
            appendBefore:second.sourceBytes,stackAfter:second.donorBytes
          });
          if(native.addedPlugins.length!==2 || native.addedPlugins[1].typeId!==rcompType)
            continue;
          pairs.push({first,second,summary:{chainId:native.chainId,
            chainName:native.chainName,plugins:native.addedPlugins.map(p=>p.name)}});
          if(pairs.length>16) throw new Error('Trop de chaînes modèles compatibles : sélection manuelle nécessaire.');
        } catch(error) {
          if (/Trop de chaînes modèles compatibles/.test(error.message)) throw error;
          // Non-applicable verified recipes are not offered. The underlying
          // writers are the sole authority for each candidate pairing.
        }
      }
    }
    return pairs;
  }
  /** MULTI-NATIVE-01: qualify exactly one linked mono/stereo F6 AU pair,
   * from the SAME LP before-file, for two explicitly selected empty chains.
   * Only known, separately validated native writers can authorize the offer.
   */
  async listAtomicMixedF6ForSource(targetBytes, {targetChainIds, productId = null} = {}) {
    if (!(targetBytes instanceof Uint8Array) ||
        !Array.isArray(targetChainIds) || targetChainIds.length!==2 ||
        targetChainIds.some(x=>typeof x!=='string' || !/^[a-f0-9]{16}$/.test(x)) ||
        new Set(targetChainIds).size!==2 ||
        (productId!==null && !text(productId)))
      throw new Error('MULTI natif : deux chaînes explicites et session source requises.');
    const all=await this.run('readonly',store=>idbRequest(store.getAll()));
    if (all.length>2048) throw new Error('MULTI natif : coffre trop volumineux.');
    const records=all.map(validateDonorRecord);
    if (new Set(records.map(r=>r.id)).size!==records.length)
      throw new Error('MULTI natif : modèles locaux dupliqués.');
    const f6Mono='AudioUnit-F6-RTA (m)-f8604374-5b426b63';
    const f6Stereo='AudioUnit-F6-RTA (s)-29d572e-5b426b7d';
    const mono=records.filter(r=>r.sourceBytes && r.hostFormat==='AU' &&
      r.pluginTypeId===f6Mono && (productId===null || r.productId===productId));
    const stereo=records.filter(r=>r.sourceBytes && r.hostFormat==='AU' &&
      r.pluginTypeId===f6Stereo && (productId===null || r.productId===productId));
    if (mono.length>32 || stereo.length>32)
      throw new Error('MULTI natif : trop de variantes possibles.');
    const pairs=[];
    for(const m of mono){
      for(const s of stereo){
        if(m.productId!==s.productId || m.sourceHash!==s.sourceHash ||
           m.donorHash===s.donorHash) continue;
        // Both native records are checked again at insertion, not just here.
        if(await sha256Rack2(m.sourceBytes)!==m.sourceHash ||
           await sha256Rack2(s.sourceBytes)!==s.sourceHash ||
           await sha256Rack2(m.donorBytes)!==m.donorHash ||
           await sha256Rack2(s.donorBytes)!==s.donorHash)
          throw new Error('MULTI natif : donneur local altéré.');
        if(m.sourceBytes.length!==s.sourceBytes.length ||
           !m.sourceBytes.every((v,i)=>v===s.sourceBytes[i])) continue;
        try{
          const check=planAtomicDocumentedMixedF6(targetBytes,targetChainIds,{
            referenceBefore:m.sourceBytes,monoAfter:m.donorBytes,stereoAfter:s.donorBytes
          });
          if(check.addedPlugins.length!==2) continue;
          pairs.push({mono:m,stereo:s,summary:{chainIds:check.chainIds,
            chainNames:check.chainNames,productId:m.productId}});
          if(pairs.length>16)
            throw new Error('MULTI natif : plusieurs couples applicables, sélection explicite nécessaire.');
        }catch(error){
          if(/plusieurs couples applicables/.test(error.message)) throw error;
          // Unsupported pairs must never become UI insertable.
        }
      }
    }
    return pairs;
  }
  /** Two separate mono F6 UIDs from an EXACT LP-linked donor sequence.
   * Candidate discovery never authorizes writing without both native passes.
   */
  async listAtomicTwinMonoF6ForSource(targetBytes, {targetChainIds, productId=null} = {}) {
    if(!(targetBytes instanceof Uint8Array) || !Array.isArray(targetChainIds) ||
        targetChainIds.length!==2 || new Set(targetChainIds).size!==2 ||
        targetChainIds.some(id=>typeof id!=='string' || !/^[a-f0-9]{16}$/.test(id)) ||
        (productId!==null && !text(productId)))
      throw new Error('MULTI mono : deux chaînes explicites requises.');
    const all=await this.run('readonly',store=>idbRequest(store.getAll()));
    if(all.length>2048)throw new Error('MULTI mono : coffre trop volumineux.');
    const records=all.map(validateDonorRecord);
    if(new Set(records.map(r=>r.id)).size!==records.length)
      throw new Error('MULTI mono : donneurs dupliqués.');
    const f6='AudioUnit-F6-RTA (m)-f8604374-5b426b63';
    const mono=records.filter(r=>r.sourceBytes && r.hostFormat==='AU' &&
      r.pluginTypeId===f6 && (productId===null || r.productId===productId));
    if(mono.length>64)throw new Error('MULTI mono : trop de donneurs possibles.');
    const results=[];
    for(const first of mono)for(const second of mono){
      if(first.id===second.id || first.productId!==second.productId ||
          first.donorHash!==second.sourceHash)continue;
      // Crypto proof BEFORE attempting any native write. Do not swallow corruption.
      if(await sha256Rack2(first.sourceBytes)!==first.sourceHash ||
         await sha256Rack2(first.donorBytes)!==first.donorHash ||
         await sha256Rack2(second.sourceBytes)!==second.sourceHash ||
         await sha256Rack2(second.donorBytes)!==second.donorHash)
        throw new Error('MULTI mono : intégrité d’un modèle LP altérée.');
      try{
        const output=planAtomicDocumentedTwinMonoF6(targetBytes,targetChainIds,{
          referenceBefore:first.sourceBytes,monoAfter:first.donorBytes,
          appendBefore:second.sourceBytes,secondAfter:second.donorBytes
        });
        if(output.addedPlugins.length!==2)continue;
        results.push({first,second,summary:{chainIds:output.chainIds,
          chainNames:output.chainNames,productId:first.productId}});
        if(results.length>16)
          throw new Error('MULTI mono : plusieurs modèles possibles, choix manuel requis.');
      }catch(error){
        if(/plusieurs modèles possibles/.test(error.message))throw error;
        // Inapplicable native pairs are intentionally not offered.
      }
    }
    return results;
  }
  /**
   * DONNEUR-REVÉRIFICATION-12 — compare the exact donor selected in the UI
   * with its current IndexedDB record. No read from a cached UI collection
   * can replace this check. It is read-only, never authorizes a native writer,
   * and cannot infer a licence, host installation or LiveProfessor validation.
   */
  async assertUnchanged(expectedRecord, {canRead = () => true} = {}) {
    if (typeof canRead !== 'function')
      throw new TypeError('Garde de sélection de donneur invalide.');
    const expected = validateDonorRecord(expectedRecord);
    if (await sha256Rack2(expected.donorBytes) !== expected.donorHash ||
        (expected.sourceBytes &&
          await sha256Rack2(expected.sourceBytes) !== expected.sourceHash))
      throw new Error('Empreinte de la référence ou du donneur sélectionné non conforme.');
    if (!canRead())
      throw new Error('Sélection changée avant la relecture du donneur.');
    return this.run('readonly', async store => {
      const actual = await idbRequest(store.get(expected.id));
      if (!sameDonorRecord(actual || {}, expected))
        throw new Error('Donneur local supprimé ou remplacé depuis sa sélection : actualiser le laboratoire.');
      if (!canRead())
        throw new Error('Sélection changée pendant la relecture du donneur.');
      return true;
    });
  }
  /**
   * BATCH-REVALIDATION-18: re-read BOTH confirmed donors in one IndexedDB
   * readonly transaction. This is a point-in-time check, not a persistent
   * cross-tab lock; the native writer still owns its independent safeguards.
   * Only pre-validated bytes are hashed, outside the transaction.
   */
  async assertUnchangedPair(records, {canRead = () => true} = {}) {
    if (typeof canRead !== 'function')
      throw new TypeError('Garde de sélection groupée invalide.');
    if (!Array.isArray(records) || records.length !== 2)
      throw new TypeError('Deux donneurs distincts sont nécessaires.');
    return this.assertUnchangedGroup(records, { canRead });
  }
  async assertUnchangedGroup(records, {canRead = () => true} = {}) {
    if (!Array.isArray(records) || !records.length || records.length > 16 || typeof canRead !== 'function')
      throw new TypeError('Groupe de donneurs invalide.');
    const expected = records.map(validateDonorRecord);
    if (new Set(expected.map(record => record.id)).size !== expected.length)
      throw new Error('Des donneurs distincts sont nécessaires.');
    for (const record of expected) {
      if (await sha256Rack2(record.donorBytes) !== record.donorHash ||
          (record.sourceBytes &&
            await sha256Rack2(record.sourceBytes) !== record.sourceHash))
        throw new Error('Empreinte de donneur groupé non conforme.');
    }
    if (!canRead()) throw new Error('Sélection groupée modifiée avant relecture.');
    return this.run('readonly', async store => {
      // Both gets are queued synchronously inside the same IDB transaction.
      const results = await Promise.all(expected.map(record=>idbRequest(store.get(record.id))));
      if (results.some((actual,index)=>
          !sameDonorRecord(actual || {},expected[index])))
        throw new Error('Donneur groupé supprimé ou remplacé : insertion refusée.');
      if (!canRead()) throw new Error('Sélection groupée modifiée pendant relecture.');
      return true;
    });
  }
  async save(record, {canWrite = () => true} = {}) {
    if (typeof canWrite !== 'function')
      throw new TypeError('Garde d’archivage du donneur invalide.');
    const safe = validateDonorRecord(record);
    if (await sha256Rack2(safe.donorBytes) !== safe.donorHash ||
        (safe.sourceBytes && await sha256Rack2(safe.sourceBytes) !== safe.sourceHash))
      throw new Error('Intégrité du donneur ou de la référence source non conforme.');
    // DONNEUR-TRANSACTION-11: the capacity/duplicate check and the write MUST
    // share the same IDB readwrite transaction. This prevents two tabs racing
    // through an earlier readonly inventory and exceeding the per-source limit.
    // Crypto is checked BEFORE starting the transaction, so no non-IDB await
    // can let IndexedDB automatically commit the live transaction.
    return this.run('readwrite', async store => {
      const all = await idbRequest(store.getAll());
      if (!Array.isArray(all) || all.length > 2048)
        throw new Error('Registre des donneurs anormal : enregistrement refusé.');
      const existing = eligibleDonorsForSource(all, safe.sourceHash);
      // DONNEUR-ARCHIVAGE-14: the UI selection must still be current after
      // the asynchronous IDB read and before any add/put/idempotent result.
      // No non-IDB await is introduced in this live readwrite transaction.
      if (!canWrite())
        throw new Error('Contexte ou sélection modifiée : donneur non archivé.');
      const conflict = existing.find(item => item.id === safe.id);
      if (conflict) {
        // DONNEUR-INTEGRITE-13: identical SHA and opaque bytes do not make
        // contradictory metadata a harmless duplicate. The saved identity,
        // host variant and qualification must remain exact even for a retry.
        // A user must explicitly remove and qualify a changed record.
        if (conflict.productName !== safe.productName ||
            conflict.pluginName !== safe.pluginName ||
            conflict.chainId !== safe.chainId ||
            conflict.chainName !== safe.chainName ||
            conflict.hostFormat !== safe.hostFormat ||
            conflict.qualificationStatus !== safe.qualificationStatus)
          throw new Error('Métadonnées du donneur enregistré contradictoires : aucune réécriture implicite.');
        if (conflict.donorHash !== safe.donorHash ||
            !sameDonorBytes(conflict.donorBytes, safe.donorBytes))
          throw new Error('Une autre version est déjà enregistrée : la supprimer explicitement avant de la remplacer.');
        if (conflict.sourceBytes && safe.sourceBytes &&
            !sameDonorBytes(conflict.sourceBytes, safe.sourceBytes))
          throw new Error('Référence source archivée contradictoire : aucune migration.');
        if (!conflict.sourceBytes && safe.sourceBytes) {
          // Migration may only add the missing exact BEFORE bytes; do not
          // rewrite an independently edited donor or its product metadata.
          if (conflict.chainId !== safe.chainId || conflict.pluginName !== safe.pluginName ||
              conflict.chainName !== safe.chainName || conflict.hostFormat !== safe.hostFormat ||
              conflict.productId !== safe.productId || conflict.productName !== safe.productName ||
              conflict.qualificationStatus !== safe.qualificationStatus)
            throw new Error('Métadonnées du modèle enregistré différentes : refus de migration.');
          await idbRequest(store.put({...conflict, sourceBytes:safe.sourceBytes.slice()}));
          return true;
        }
        return false;
      }
      if (existing.length >= MAX_PER_SOURCE)
        throw new Error('Limite de modèles locaux atteinte.');
      await idbRequest(store.add(safe));
      return true;
    });
  }
  async delete(id, {expectedRecord = null, canWrite = () => true} = {}) {
    if (typeof id !== 'string' || id.length < 8 || id.length > 1000 ||
        /[\u0000-\u001f\u007f]/.test(id))
      throw new TypeError('Identifiant de modèle invalide.');
    if (typeof canWrite !== 'function')
      throw new TypeError('Garde de suppression du donneur invalide.');
    const expected = expectedRecord === null ? null : validateDonorRecord(expectedRecord);
    if (expected && expected.id !== id)
      throw new Error('Le modèle attendu diffère de celui à supprimer.');
    // Compare-and-delete: the target cannot be replaced between the read and
    // the delete, even when another L-Prep tab writes to this same database.
    return this.run('readwrite', async store => {
      const raw = await idbRequest(store.get(id));
      if (!canWrite()) throw new Error('Contexte ou sélection modifiée : donneur conservé.');
      if (expected && (!raw || !sameDonorRecord(validateDonorRecord(raw), expected)))
        throw new Error('Modèle remplacé ou retiré depuis la confirmation : suppression refusée.');
      if (!raw) return false;
      validateDonorRecord(raw);
      await idbRequest(store.delete(id));
      return true;
    });
  }
}
