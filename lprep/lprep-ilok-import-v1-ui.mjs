import {decodeILokCSV, parseILokCSV} from './lprep-ilok-csv-preview.mjs';
import {fingerprintILokExport} from './lprep-ilok-review-drafts.mjs';
import {prepareILokImportV1} from './lprep-ilok-import-v1.mjs';

const labels = {
  addition:'Ajout', change:'Modification', existing:'Conservée', review:'À vérifier',
  conflict:'Conflit', duplicate:'Doublon', 'out-of-scope':'Hors import'
};
const states = {active:'Active', expired:'Expirée', suspended:'Suspendue', unknown:'Statut inconnu'};
const types = {permanent:'Permanente déclarée', subscription:'Abonnement', trial:'Essai', rental:'Location', unknown:'Type inconnu'};

const reasons = {
  'identity-missing':'Identité source incomplète', bundle:'Bundle ou collection',
  'reference-missing':'Référence absente', 'kind-unknown':'Type de droit inconnu',
  'status-or-date':'Statut ou date à vérifier', ambiguous:'Plusieurs fiches possibles',
  'catalog-alias':'Alias du catalogue à confirmer', edition:'Édition ou version différente',
  publisher:'Éditeur différent', similar:'Nom proche à confirmer', missing:'Aucune fiche repérée',
  'verified-missing-effect':'Effet vérifié, fiche proposée',
  'represented-variant':'Variante d’un effet déjà représenté',
  'verified-edition':'Édition à confirmer', 'verified-instrument':'Instrument virtuel',
  'verified-standalone':'Application autonome', 'verified-component':'Composant ou ensemble',
  'documented-card-study':'Effet documenté, fiche indépendante à étudier',
  'documented-effect':'Effet documenté, identité de fiche à confirmer'
};
const bases = {'verified-product':'Nom confirmé par le fabricant', 'verified-publisher':'Éditeur vérifié', 'consistent-name':'Nom équivalent chez le même fabricant',
  manual:'Fiche choisie explicitement'};

export function bindILokImportV1({getCatalog, getStorage, renderContext, onImported}) {
  const el = name => document.getElementById('ilok-v1-' + name);
  const dialog = el('dialog');
  const overrides = new Map();
  let source = null;
  let plan = null;
  let receiptText = '';
  let request = 0;
  let busy = false;

  function clearRows() {
    for (const name of ['rows', 'review-rows', 'conserved-rows', 'observations-rows', 'cards-rows']) el(name).replaceChildren();
    for (const name of ['review', 'conserved', 'observations', 'cards']) {
      el(name).hidden = true;
      el(name).open = false;
    }
  }

  function render(plan) {
    const count = plan.summary;
    const pending = count.review + count.conflict;
    el('summary').textContent = `${count.addition} ajout(s), ${count.change} modification(s), ` +
      `${count.existing + count.retainedOutsideCSV} licence(s) conservée(s). ` +
      `${pending} ligne(s) laissée(s) en attente. ` +
      `${plan.proposedObservations} observation(s) historique(s) expirée(s), ${plan.proposedCards} fiche(s) à l’étude, ` +
      `${plan.pendingOther} autre(s) ligne(s) à vérifier et ${count.conflict} conflit(s) de référence. ` +
      `${count.duplicate} doublon(s) et ${count['out-of-scope']} ligne(s) hors import.`;
    clearRows();
    el('account').textContent = `Compte iLok : ${source.csv.accountTitle}`;
    const suggested = new Map();
    const groupKey = row => JSON.stringify([row.identityKey, row.candidates.map(product => product.id).sort()]);
    for (const row of plan.rows) {
      if (row.candidates?.length) {
        const key = groupKey(row);
        if (!suggested.has(key)) suggested.set(key, []);
        suggested.get(key).push(row);
      }
    }
    const shownCards = new Set();
    for (const row of plan.rows) {
      if (row.action === 'out-of-scope' || row.action === 'duplicate') continue;
      const item = document.createElement('li');
      const date = right => [states[right.status], right.expiration, right.deposit].filter(Boolean).join(' · ');
      item.textContent = `${labels[row.action]} · Ligne ${row.rowIndex + 1} · ${row.publisher} — ${row.product} · ` +
        `${types[row.kind]} · ${states[row.status]}` +
        (reasons[row.reason] ? ` · ${reasons[row.reason]}` : '') +
        (bases[row.basis] ? ` · ${bases[row.basis]}` : '') +
        (row.action === 'change' ? ` · ${date(row.before)} → ${date(row.after)}` : '');
      const group = row.candidates?.length ? suggested.get(groupKey(row)) : undefined;
      if (group?.[0] === row) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = group.length > 1 ? `Confirmer la fiche pour ${group.length} lignes` : 'Confirmer la fiche';
        button.onclick = () => {
          if (busy) return;
          const select = document.createElement('select');
          select.setAttribute('aria-label', `Fiche pour la ligne ${row.rowIndex + 1}`);
          select.add(new Option('Laisser en attente', ''));
          for (const product of row.candidates) select.add(new Option(`${product.vendor} · ${product.name}`, product.id));
          select.onchange = () => {
            if (busy) return;
            for (const item of group) {
              if (select.value) overrides.set(item.rowIndex, select.value);
            }
            prepare();
          };
          button.replaceWith(select);
          select.focus();
        };
        item.append(' ', button);
      }
      if (row.observation) {
        const declared = row.observation.declared;
        item.append(` · Disponibilité non vérifiée · Statut déclaré : ${declared.status ?? 'absent'} · ` +
          `Dépôt : ${declared.deposit || 'non renseigné'} · Expiration : ${declared.expiration || 'non renseignée'}`);
        el('observations').hidden = false;
        el('observations-rows').append(item);
      } else if (row.proposedCard) {
        if (shownCards.has(row.identityKey)) continue;
        shownCards.add(row.identityKey);
        const link = document.createElement('a');
        link.href = row.proposedCard.source;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Documentation fabricant';
        item.append(' ', link);
        el('cards').hidden = false;
        el('cards-rows').append(item);
      } else if (row.action === 'review' || row.action === 'conflict') {
        if (row.diagnostic) {
          if (row.diagnostic.detail && (!group || group[0] === row)) item.append(' · ', row.diagnostic.detail);
          const link = document.createElement('a');
          link.href = row.diagnostic.source;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = 'Documentation fabricant';
          item.append(' ',link);
        }
        el('review').hidden = false;
        el('review-rows').append(item);
      } else if (row.action === 'existing') {
        el('conserved').hidden = false;
        el('conserved-rows').append(item);
      } else el('rows').append(item);
    }
    el('backup').hidden = false;
    el('backup').open = !!plan.confirmable && plan.backupRequired;
    el('confirm').disabled = !plan.confirmable || plan.backupRequired;
    el('confirm').textContent = plan.confirmable ? `Confirmer l’importation (${plan.confirmable})` : 'Aucune modification à importer';
    el('status').textContent = receiptText || (plan.confirmable ?
      'Le lot confirmé exclut les lignes en attente. Une copie interne précède chaque écriture.' :
      'Aucune opération certaine à appliquer.');
    if (pending) el('status').append(' Le même CSV permet de retrouver les lignes en attente après fermeture.');
  }

  async function prepare() {
    const generation = ++request;
    plan = null;
    el('confirm').disabled = true;
    el('backup').hidden = true;
    el('summary').textContent = '';
    el('account').textContent = '';
    clearRows();
    if (!source) return;
    try {
      const catalog = getCatalog();
      if (!catalog) throw new Error('Chargement du catalogue. Réessaie une fois la bibliothèque affichée.');
      const result = await prepareILokImportV1(source.csv,{
        catalog, storage:getStorage(), sourceDigest:source.digest, overrides
      });
      if (!dialog.open || generation !== request) return;
      plan = result;
      render(plan);
    } catch (error) {
      if (generation === request) el('status').textContent = [receiptText, error.message].filter(Boolean).join(' ');
    }
  }

  el('open').onclick = () => {
    document.getElementById('secondary-menu').open = false;
    if (!dialog.open) dialog.showModal();
    renderContext();
  };
  el('close').onclick = () => dialog.close();
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  dialog.onclose = () => {
    if (dialog.open) return;
    ++request;
    source = plan = null;
    receiptText = '';
    overrides.clear();
    el('secret').value = '';
    el('backup-file').value = '';
    el('csv').value = '';
    el('status').textContent = '';
    el('summary').textContent = '';
    el('account').textContent = '';
    clearRows();
    el('backup').hidden = true;
    el('confirm').disabled = true;
  };
  el('csv').onchange = async event => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (busy || !file) return;
    const generation = ++request;
    source = plan = null;
    receiptText = '';
    overrides.clear();
    el('confirm').disabled = true;
    el('backup').hidden = true;
    el('secret').value = '';
    el('backup-file').value = '';
    el('summary').textContent = '';
    el('account').textContent = '';
    clearRows();
    el('status').textContent = 'Analyse du fichier…';
    try {
      if (!/\.csv$/i.test(file.name) || !file.size || file.size > 2_000_000)
        throw new Error('Choisir un fichier CSV de 2 Mo maximum.');
      const bytes = await file.arrayBuffer();
      const csv = parseILokCSV(decodeILokCSV(bytes));
      const digest = await fingerprintILokExport(bytes);
      if (generation !== request || !dialog.open) return;
      source = {csv,digest};
      await prepare();
    } catch (error) {
      if (generation === request) el('status').textContent = error.message;
    }
  };
  el('export').onclick = async () => {
    const current = plan;
    if (!current || busy) return;
    const phrase = el('secret').value;
    el('secret').value = '';
    if (current.backupRequired) el('confirm').disabled = true;
    try {
      const blob = await current.exportBackup(phrase);
      if (plan !== current) return;
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = 'lprep-sauvegarde-ilok.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url),1000);
      el('status').textContent = 'Conserve le fichier. Pour le vérifier, saisis la phrase puis rouvre-le.';
    } catch (error) {
      if (plan === current) el('status').textContent = error.message;
    }
  };
  el('backup-file').onchange = async event => {
    const current = plan;
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!current || !file || busy) return;
    const phrase = el('secret').value;
    el('secret').value = '';
    if (current.backupRequired) el('confirm').disabled = true;
    try {
      await current.verifyBackup(file,phrase);
      if (plan !== current) return;
      el('confirm').disabled = !current.confirmable;
      el('status').textContent = 'Sauvegarde indépendante vérifiée.';
    } catch (error) {
      if (plan === current) el('status').textContent = error.message;
    }
  };
  el('confirm').onclick = async () => {
    const current = plan;
    const button = el('confirm');
    if (!current || button.disabled || busy) return;
    busy = true;
    button.disabled = true;
    el('close').disabled = true;
    el('csv').disabled = true;
    try {
      const receipt = await current.confirm();
      onImported?.();
      receiptText = `Import enregistré · Révision ${receipt.revision} · ${current.confirmable} licence(s) · Reçu ${receipt.id}.`;
      await prepare();
    } catch (error) {
      el('status').textContent = error.message;
    } finally {
      busy = false;
      el('close').disabled = false;
      el('csv').disabled = false;
    }
  };
  return {refresh: () => {
    if (!dialog.open) return;
    renderContext();
    if (source && !busy) prepare();
  }};
}
