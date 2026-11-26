// Recette exclusive sur IndexedDB jetable et données synthétiques.
import {commitILokHistoryBatch, emptyILokHistory, prepareILokHistoryBatch, prepareILokIntakeBatch} from '../lprep/lprep-ilok-history-prototype.mjs';
import {missingILokEffect} from '../lprep/lprep-ilok-evidence.mjs';

export async function runILokHistoryChecks(check) {
  const name = 'lprep-history-fixture-' + crypto.randomUUID();
  const store = 'simulation';
  const db = await new Promise((resolve,reject) => {
    const request = indexedDB.open(name,1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(store);
      request.result.createObjectStore('global');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const read = (key, name=store) => new Promise((resolve,reject) => {
    const request = db.transaction(name).objectStore(name).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const commit = preview => commitILokHistoryBatch(db,store,preview,{confirmed:true});
  const fails = async promise => {try {await promise;return false;} catch {return true;}};
  try {
    const catalog = {plugins:[{id:'test--eq',name:'Effet',vendor:'Test'}]};
    const row = {productId:'test--eq',kind:'unknown',availability:'unverified',
      declared:{type:'',status:' Expired ',deposit:null,expiration:'01/11/2026 12:00'},
      provenance:{provider:'ilok',scopeId:'test',publisher:'Test',product:'Effet',reference:'FICTIVE',
        sourceDigest:'a'.repeat(64),rowIndex:0}};
    const observe = (current,rows=[row]) => prepareILokHistoryBatch(current,{kind:'observations',rows,catalog});
    const cards = [
      missingILokEffect('sonible','pure:smooth'),
      missingILokEffect('softube','empirical labs lil freq'),
      missingILokEffect('softube','tube-tech classic channel mk ii')
    ];
    const batch = current => prepareILokHistoryBatch(current,{kind:'cards',rows:cards,catalog});
    const global = prepareILokIntakeBatch(emptyILokHistory(),{
      include:['observations','cards'],catalog,
      rows:[{observation:row},...cards.map(proposedCard=>({proposedCard}))]
    });
    await commitILokHistoryBatch(db,'global',global,{confirmed:true});
    const globalState = await read('current','global');
    check(globalState.revision === 1 && globalState.cards.length === 3 && globalState.observations.length === 1 &&
      JSON.stringify(await read('backup:0','global')) === JSON.stringify(emptyILokHistory()) &&
      !await read('current'), 'fiches et observations dans une révision commune, magasin voisin intact');
    const outdated = batch(emptyILokHistory());
    await commit(observe(emptyILokHistory()));
    const current = await read('current');
    check(current.observations.length === 1 && !current.cards.length && !('ledger' in current) &&
      current.observations[0].history[0].declared.status === ' Expired ', 'historique distinct des droits, statut exact');
    check(await commit(observe(current)) === 0 && (await read('current')).revision === current.revision,
      'rejeu sans création ni révision supplémentaire');
    check(await fails(commit(outdated)) && (await read('current')).cards.length === 0, 'concurrence des deux lots isolés');
    await commit(batch(current));
    const withCards = await read('current');
    check(withCards.cards.length === 3 && withCards.observations.length === 1 &&
      withCards.cards.every(card=>!('license' in card)) && await commit(batch(withCards)) === 0,
      'création groupée indépendante, sans droit et sans doublon');

    const event = {...row,provenance:{...row.provenance,sourceDigest:'b'.repeat(64)}};
    const append = observe(withCards,[event]);
    await new Promise((resolve,reject) => {
      const tx = db.transaction(store,'readwrite');
      tx.objectStore(store).add(withCards,`backup:${withCards.revision}`);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    check(await fails(commit(append)) && JSON.stringify(await read('current')) === JSON.stringify(withCards),
      'échec du stockage, transaction entière annulée');

    const intake = prepareILokIntakeBatch(withCards,{
      include:['observations','cards'],catalog,
      rows:[{observation:event},...cards.map(proposedCard=>({proposedCard}))]
    });
    check(intake.counts.observations === 1 && intake.counts.cards === 0 &&
      await fails(commit(intake)) && JSON.stringify(await read('current')) === JSON.stringify(withCards),
      'lot global isolé, échec sans projection partielle');

    await new Promise((resolve,reject) => {
      const tx = db.transaction(store,'readwrite');
      tx.objectStore(store).delete(`backup:${withCards.revision}`);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    await commit(intake);
    const final = await read('current');
    const prior = await read(`backup:${withCards.revision}`);
    check(final.revision === withCards.revision+1 && final.observations[0].history.length === 2 &&
      JSON.stringify(prior) === JSON.stringify(withCards), 'un seul commit et sauvegarde exacte du lot global');
    check(await commit(prepareILokIntakeBatch(final,{
      include:['observations','cards'],catalog,rows:[{observation:event},...cards.map(proposedCard=>({proposedCard}))]
    })) === 0, 'lot global rejoué sans doublon');
  } finally {
    db.close();
    indexedDB.deleteDatabase(name);
  }
}
