/**
 * PATCH-10O — transport prudent des préférences de variante par fiche produit.
 * Ne lie pas une variante à un produit, n'atteste aucune licence/installation,
 * n'autorise aucune écriture .rack2. Le futur contrôleur ne doit sauvegarder
 * qu'APRÈS le retour confirmé d'une insertion validée.
 */
import { rememberRack2VariantPreference } from './lprep-rack2-variant-picker.mjs';

export const RACK2_VARIANT_PREF_KEY = 'lprep.rack2.variant-preferences.v1';
const HOSTS = new Set(['AU', 'VST3']);
const dangerous = new Set(['__proto__', 'constructor', 'prototype']);
const validText = v => typeof v === 'string' && v.length > 0 && v.length <= 256 && v.trim() === v;
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v) &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

export function verifyRack2VariantPreferences(value) {
  if (!plain(value) || Object.keys(value).length > 500) throw new Error('Préférences de variantes invalides.');
  const output = Object.create(null);
  for (const [productId, pref] of Object.entries(value)) {
    if (!validText(productId) || dangerous.has(productId) || !plain(pref) ||
      Object.keys(pref).some(key => !['hostFormat', 'nativeEditionLabel'].includes(key)) ||
      !Object.hasOwn(pref, 'hostFormat') || !Object.hasOwn(pref, 'nativeEditionLabel') ||
      !(pref.hostFormat === null || HOSTS.has(pref.hostFormat)) ||
      !(pref.nativeEditionLabel === null || validText(pref.nativeEditionLabel))) {
      throw new Error('Préférence de variante non reconnue : refus sans effacement.');
    }
    output[productId] = {hostFormat:pref.hostFormat, nativeEditionLabel:pref.nativeEditionLabel};
  }
  return output;
}

/** Si le stockage est cassé, ne jamais écraser son contenu illisible. */
export function readRack2VariantPreferences(storage) {
  if (!storage || typeof storage.getItem !== 'function')
    return {status:'indisponible', preferences:Object.create(null)};
  try {
    const raw = storage.getItem(RACK2_VARIANT_PREF_KEY);
    if (raw === null) return {status:'vide', preferences:Object.create(null)};
    const parsed = JSON.parse(raw);
    if (!plain(parsed) || parsed.schema !== 1 || !Object.hasOwn(parsed,'preferences'))
      throw new Error('Schéma inconnu.');
    return {status:'ok', preferences:verifyRack2VariantPreferences(parsed.preferences)};
  } catch {
    return {status:'lecture-refusee', preferences:Object.create(null)};
  }
}

/** Seule la confirmation effective de l'opération métier permet l'enregistrement. */
export function persistConfirmedRack2VariantPreference(storage, productId, choice, confirmation) {
  if (!confirmation || confirmation.status !== 'committed' || confirmation.nativeInsertionVerified !== true)
    throw new Error('Insertion native non confirmée : préférence non sauvegardée.');
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function')
    throw new Error('Stockage indisponible.');
  const current = readRack2VariantPreferences(storage);
  if (current.status !== 'ok' && current.status !== 'vide')
    throw new Error('Préférences existantes non lisibles : écriture refusée.');
  if (!validText(productId) || dangerous.has(productId))
    throw new Error('Identifiant de fiche invalide.');
  const next = rememberRack2VariantPreference(current.preferences, productId, choice);
  const checked = verifyRack2VariantPreferences(next);
  storage.setItem(RACK2_VARIANT_PREF_KEY, JSON.stringify({schema:1, preferences:checked}));
  return checked;
}
