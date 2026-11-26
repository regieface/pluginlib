// LIB-72. Magasin synthétique fourni par les tests, sans raccordement à la collection.
import {ilokDeclaredKind, parseILokLocalDate} from './lprep-ilok-rights-preview.mjs';
import {missingILokEffect} from './lprep-ilok-evidence.mjs';

const plans = new WeakMap();
const canonical = value => String(value ?? '').normalize('NFC').trim().toLowerCase();
const cardIdentity = item => JSON.stringify([canonical(item.publisher ?? item.vendor),canonical(item.name)]);
const observationIdentity = item => JSON.stringify([item.provenance.scopeId,item.provenance.reference]);
export const emptyILokHistory = () => ({version:1, revision:0, observations:[], cards:[]});

export function prepareILokHistoryBatch(current, {kind, rows, catalog}) {
  if (current?.version !== 1 || !Number.isSafeInteger(current.revision) ||
      !Array.isArray(current.observations) || !Array.isArray(current.cards))
    throw new Error('Registre de simulation incompatible.');
  const next = structuredClone(current);
  let added = 0;
  let unchanged = 0;
  if (kind === 'observations') {
    const history = new Map(next.observations.map(item=>[observationIdentity(item),item]));
    const eligible = new Set(catalog.plugins.filter(product => product && !product.exclude &&
      !product.duplicateOf && product.recordType !== 'instrument').map(product=>product.id));
    for (const item of rows) {
      const source = item?.provenance;
      const declared = item?.declared;
      if (item?.kind !== 'unknown' || item.availability !== 'unverified' || !eligible.has(item.productId) ||
          source?.provider !== 'ilok' || !source.scopeId || !source.reference || !source.publisher || !source.product ||
          !/^[0-9a-f]{64}$/.test(source.sourceDigest) || !Number.isInteger(source.rowIndex) || source.rowIndex < 0 ||
          canonical(declared?.status) !== 'expired' ||
          [declared.type, declared.deposit, declared.expiration].some(value=>value !== null && typeof value !== 'string') ||
          ilokDeclaredKind(declared.type) !== 'unknown' ||
          [declared.deposit, declared.expiration].some(value=>parseILokLocalDate(value?.trim()).invalid))
        throw new Error('Observation historique non admissible.');
      const key = observationIdentity(item);
      const previous = history.get(key);
      const event = {sourceDigest:source.sourceDigest, rowIndex:source.rowIndex, declared:structuredClone(declared)};
      if (previous) {
        if (previous.productId !== item.productId || previous.provenance.publisher !== source.publisher ||
            previous.provenance.product !== source.product)
          throw new Error('Référence historique contradictoire.');
        const sameFile = previous.history.find(entry=>entry.sourceDigest === event.sourceDigest);
        if (sameFile) {
          if (JSON.stringify(sameFile) !== JSON.stringify(event))
            throw new Error('Observation contradictoire pour un même export.');
          unchanged++;
          continue;
        }
        previous.history.push(event);
      } else {
        const record = {productId:item.productId, kind:'unknown', availability:'unverified',
          provenance:{provider:'ilok',scopeId:source.scopeId,publisher:source.publisher,
            product:source.product,reference:source.reference}, history:[event]};
        history.set(key,record);
        next.observations.push(record);
      }
      added++;
    }
  } else if (kind === 'cards') {
    const known = new Set(catalog.plugins.filter(Boolean).map(cardIdentity));
    const cards = new Map(next.cards.map(card=>[cardIdentity(card),card]));
    for (const item of rows) {
      const verified = missingILokEffect(canonical(item?.vendor),canonical(item?.name));
      if (!verified || Object.keys(verified).some(key=>item[key] !== verified[key]))
        throw new Error('Fiche d’effet sans preuve ou édition divergente.');
      const key = cardIdentity(verified);
      if (known.has(key)) throw new Error('Une fiche catalogue existe déjà pour ce produit.');
      const previous = cards.get(key);
      if (previous) {
        if (previous.edition !== verified.edition || previous.source !== verified.source)
          throw new Error('Une fiche personnelle divergente existe déjà.');
        unchanged++;
        continue;
      }
      cards.set(key,verified);
      next.cards.push(verified);
      added++;
    }
  } else throw new Error('Lot de simulation inconnu.');
  const preview = Object.freeze({kind, revision:current.revision, added, unchanged});
  if (added) next.revision++;
  plans.set(preview,{before:JSON.stringify(current),next});
  return preview;
}

// Projection groupée dans le même magasin isolé. Le lot des droits certains
// reste piloté par son propre moteur et n'est jamais engagé par cette opération.
export function prepareILokIntakeBatch(current, {rows, catalog, include}) {
  const enabled = new Set(include);
  if (!enabled.size || [...enabled].some(kind => kind !== 'observations' && kind !== 'cards'))
    throw new Error('Sélection de catégories de simulation invalide.');
  let next = current;
  const counts = {};
  for (const kind of ['observations','cards']) {
    if (!enabled.has(kind)) continue;
    const proposals = kind === 'observations' ? rows.flatMap(row=>row.observation ? [row.observation] : []) :
      rows.flatMap(row=>row.proposedCard ? [row.proposedCard] : []);
    const part = prepareILokHistoryBatch(next,{kind,rows:proposals,catalog});
    counts[kind] = part.added;
    next = plans.get(part).next;
  }
  const added = Object.values(counts).reduce((sum,count)=>sum+count,0);
  const preview = Object.freeze({kind:'intake',revision:current.revision,added,counts:Object.freeze(counts)});
  next.revision = current.revision + Number(added > 0);
  plans.set(preview,{before:JSON.stringify(current),next});
  return preview;
}

export async function commitILokHistoryBatch(db, storeName, preview, {confirmed = false} = {}) {
  const plan = plans.get(preview);
  if (!plan || !confirmed) throw new Error('Confirmation du lot de simulation requise.');
  return new Promise((resolve,reject) => {
    const tx = db.transaction(storeName,'readwrite');
    const store = tx.objectStore(storeName);
    const request = store.get('current');
    let failure;
    request.onsuccess = () => {
      try {
        const current = request.result ?? emptyILokHistory();
        if (JSON.stringify(current) !== plan.before) throw new Error('Le registre de simulation a changé.');
        if (preview.added) {
          store.add(current,`backup:${current.revision}`);
          store.put(plan.next,'current');
        }
      } catch (error) { failure = error; tx.abort(); }
    };
    tx.oncomplete = () => resolve(preview.added);
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('Transaction de simulation annulée.'));
  });
}
