import {diagnoseMissingILokProduct, missingILokEffect, verifiedProductNames} from './lprep-ilok-evidence.mjs';
import {indexILokReviewProducts} from './lprep-ilok-csv-review.mjs';
import {previewILokRights} from './lprep-ilok-rights-preview.mjs';

const normalize = value => String(value ?? '').normalize('NFC').replace(/[®™]/g, '')
  .trim().replace(/\s+/gu, ' ').toLowerCase();
const bundle = /\b(?:bundle|collection|suite|complete access|all access|membership|plug-?in pack)\b/i;
const edition = /\s+(?:\(?\b(?:native|hd|aax|uad[x]?|ultimate|standard|advanced|elements|lite|le|pro|mk\s*[ivx\d]+|v?\d+(?:\.\d+)*|ii|iii|iv)\b\)?)+$/i;
const compact = name => normalize(name).replace(/[^\p{L}\p{N}]/gu, '');
const editionBase = name => normalize(name).replace(edition, '');
const sameEdition = (a, b) => (a.match(edition)?.[0] ?? '') === (b.match(edition)?.[0] ?? '');

// Correspondances univoques vérifiées sur les mentions légales officielles.
// Elles ne transfèrent jamais une licence entre deux marques du même groupe.
const publisherAliases = new Map([
  ['softube ab', 'softube'], // https://www.softube.com/terms-and-conditions
  ['sonible gmbh', 'sonible'], // https://www.sonible.com/de/impressum/
  ['sonnox ltd.', 'sonnox'], // https://sonnox.com/legal
  ['relab development aps', 'relab'], // https://relabdevelopment.com/about-bak/
  ['universal audio, inc.', 'universal audio'], // https://www.uaudio.com/pages/contact-us
  ['plugin alliance, llc', 'plugin alliance'], // https://www.plugin-alliance.com/policies/terms-of-service
  ['slate digital llc', 'slate digital'], // https://slatedigital.com/terms-of-service/
  ['mcdsp, llc', 'mcdsp'] // https://mcdsp.com/privacy-policy/
]);

function qualifiedName(name, vendor) {
  for (const separator of [' ', ': ']) {
    if (name.startsWith(vendor + separator)) return name.slice(vendor.length + separator.length);
  }
  return name;
}

export function suggestILokAssociations(csv, catalog, overrides = new Map()) {
  const products = indexILokReviewProducts(catalog);
  const catalogNames = new Set(catalog.plugins.filter(Boolean).map(plugin =>
    JSON.stringify([normalize(plugin.vendor),normalize(plugin.name)])));
  const byVendor = new Map();
  const byName = new Map();
  for (const plugin of products.values()) {
    const vendor = normalize(plugin.vendor);
    const name = normalize(plugin.name);
    const entry = {plugin, name, qualified:qualifiedName(name,vendor),
      aliases:(Array.isArray(plugin.aliases) ? plugin.aliases : [])
        .filter(alias => typeof alias === 'string').map(normalize)};
    if (!byVendor.has(vendor)) byVendor.set(vendor, []);
    byVendor.get(vendor).push(entry);
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(entry);
  }
  const decisions = [];
  const unresolved = new Map();
  const reasons = new Map();
  const basis = new Map();
  const unknown = new Map();
  const missingEffects = new Map();
  const diagnostics = new Map();
  const baseline = previewILokRights(csv);
  for (const right of csv.rights) {
    const {rowIndex} = right;
    const blocked = baseline.entries[rowIndex];
    if (right.scope !== 'product' || blocked.category === 'duplicate' || blocked.category === 'conflict') continue;
    const publisher = normalize(right.publisher);
    const vendor = publisherAliases.get(publisher) ?? publisher;
    const name = normalize(right.product);
    const qualified = qualifiedName(name,vendor);
    const group = byVendor.get(vendor) ?? [];
    const verified = verifiedProductNames.get(vendor)?.get(name);
    const exact = group.filter(entry => entry.name === name || entry.name === verified);
    const aliases = group.filter(entry => entry.aliases.includes(name));
    const editionRelated = group.filter(entry => name !== entry.name &&
      (editionBase(name) === editionBase(entry.name) || entry.aliases.includes(name) && !sameEdition(name,entry.name)));
    const similar = qualified.length >= 5 ? group.filter(entry => sameEdition(name,entry.name) &&
      compact(qualified) === compact(entry.qualified)) : [];
    const candidates = [...new Set([...exact, ...aliases, ...similar])];
    const diagnosis = diagnoseMissingILokProduct(vendor,name,catalogNames);
    const component = diagnosis?.reason === 'verified-component';
    const suggestions = candidates.filter(entry => sameEdition(name,entry.name) && !bundle.test(entry.plugin.name));
    const exactDestination = !component && !diagnosis?.targetId &&
      exact.length === 1 && candidates.length === 1 && !bundle.test(exact[0].plugin.name) ?
      exact[0].plugin : null;
    let reason;
    if (!right.product || !right.publisher) reason = 'identity-missing';
    else if (bundle.test(right.product)) reason = 'bundle';
    else if (!right.reference) reason = 'reference-missing';
    else if (right.kind === 'unknown') reason = 'kind-unknown';
    else if (right.status === 'unknown' || right.expiration.invalid || right.deposit.invalid) reason = 'status-or-date';
    if (reason) {
      if (reason === 'kind-unknown' && exactDestination && right.status !== 'unknown' &&
          !right.expiration.invalid && !right.deposit.invalid)
        unknown.set(rowIndex,exactDestination.id);
      reasons.set(rowIndex,reason);
      continue;
    }
    if (component) {
      diagnostics.set(rowIndex,diagnosis);
      reasons.set(rowIndex,diagnosis.reason);
      continue;
    }
    const documentedTarget = diagnosis?.targetId && products.get(diagnosis.targetId);
    const namedTargets = diagnosis?.targetName ?
      group.filter(entry => entry.name === diagnosis.targetName) : [];
    if (!exactDestination && !candidates.length && namedTargets.length === 1 &&
        !bundle.test(namedTargets[0].plugin.name)) suggestions.push(namedTargets[0]);
    const manualId = overrides.get(rowIndex);
    if (manualId && (diagnosis?.targetId ? documentedTarget?.id === manualId :
        suggestions.some(entry => entry.plugin.id === manualId))) {
      decisions.push({rowIndex, productId:manualId});
      basis.set(rowIndex,'manual');
    } else if (exactDestination) {
      const plugin = exactDestination;
      decisions.push({rowIndex,productId:plugin.id});
      basis.set(rowIndex, right.publisher === plugin.vendor && right.product === plugin.name ? 'exact' :
        verified && normalize(plugin.name) === verified ? 'verified-product' :
        publisher !== vendor ? 'verified-publisher' : 'consistent-name');
    } else {
      reason = candidates.length > 1 ? 'ambiguous' :
        aliases.some(entry => suggestions.includes(entry)) ? 'catalog-alias' :
        editionRelated.length ? 'edition' :
        byName.has(name) ? 'publisher' :
        similar.length ? 'similar' : 'missing';
      const documented = reason === 'missing' && missingILokEffect(vendor,name);
      const effect = documented && !catalogNames.has(JSON.stringify([vendor,normalize(documented.name)])) ?
        documented : null;
      if (effect) missingEffects.set(rowIndex,effect);
      const diagnostic = !effect && (diagnosis?.targetId || reason === 'missing') && diagnosis;
      if (diagnostic) diagnostics.set(rowIndex,diagnostic);
      reasons.set(rowIndex, effect ? 'verified-missing-effect' : diagnostic?.reason ?? reason);
      unresolved.set(rowIndex, diagnosis?.targetId ? (documentedTarget ? [documentedTarget] : []) :
        suggestions.map(entry=>entry.plugin));
    }
  }
  return {decisions, unresolved, reasons, basis, unknown, missingEffects, diagnostics};
}
