import {snapshotCollectionStorage} from '../collection-storage.mjs';

const format = 'L-Prep/iLok-backup';
const version = 1;
const iterations = 600_000;
const maxBytes = 16 * 1024 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true});
const envelopeFields = ['format', 'version', 'salt', 'iv', 'ciphertext'];
const plaintextFields = ['version', 'revision', 'ledger', 'legacyEvidence', 'receipts'];
const sourceFields = ['sourceDigest', 'kind', 'status', 'expiration', 'deposit'];
const kinds = new Set(['permanent', 'subscription', 'trial', 'rental', 'unknown']);
const statuses = new Set(['active', 'expired', 'suspended', 'unknown']);
const legacyKeys = Object.keys(snapshotCollectionStorage({getItem: () => null}));

const record = value => value && typeof value === 'object' && !Array.isArray(value);
const fields = (value, names) => record(value) && Object.keys(value).length === names.length &&
  names.every(name => Object.hasOwn(value, name));
const text = value => typeof value === 'string' && !!value.trim() && value === value.trim();
const counter = value => Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER;
const validDate = value => {
  if (value === null) return true;
  if (typeof value !== 'string' || !/^(?!0000)\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return false;
  const time = Date.parse(value + ':00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 16) === value;
};
const validObservation = value => kinds.has(value.kind) && statuses.has(value.status) &&
  validDate(value.expiration) && validDate(value.deposit);

function parseJSON(value, message) {
  try { return JSON.parse(value); }
  catch { throw new Error(message); }
}

export function validateILokBackupDocument(document) {
  if (!fields(document, plaintextFields) || document.version !== 1 || !counter(document.revision) ||
      !fields(document.ledger, ['version', 'revision', 'rights']) || document.ledger.version !== 2 ||
      !counter(document.ledger.revision) || document.ledger.revision > document.revision ||
      !Array.isArray(document.ledger.rights) || !Array.isArray(document.receipts))
    throw new Error('Structure ou version de registre incompatible.');

  const ids = new Set();
  const references = new Set();
  for (const right of document.ledger.rights) {
    if (!fields(right, ['id', 'origin', 'externalReference', 'productId', 'publisher', 'product',
      'kind', 'status', 'expiration', 'deposit', 'observations']) ||
        !fields(right.origin, ['provider', 'scopeId']) || right.origin.provider !== 'ilok' ||
        ![right.id, right.origin.scopeId, right.productId, right.publisher, right.product].every(text) ||
        !(right.externalReference === null || text(right.externalReference)) || !validObservation(right) ||
        !Array.isArray(right.observations) || !right.observations.length)
      throw new Error('Droit sauvegardé incohérent.');
    const observations = new Set();
    for (const item of right.observations) {
      if (!fields(item, sourceFields) || typeof item.sourceDigest !== 'string' ||
          !/^[0-9a-f]{64}$/.test(item.sourceDigest) || observations.has(item.sourceDigest) ||
          !validObservation(item) || item.kind !== right.kind)
        throw new Error('Historique de licence incohérent.');
      observations.add(item.sourceDigest);
    }
    const last = right.observations.at(-1);
    if (sourceFields.slice(1).some(field => last[field] !== right[field]))
      throw new Error('Le dernier état ne correspond pas à son historique.');
    const reference = right.externalReference && JSON.stringify([right.origin.scopeId, right.externalReference]);
    if (ids.has(right.id) || reference && references.has(reference))
      throw new Error('Identité ou référence de licence ambiguë.');
    ids.add(right.id);
    if (reference) references.add(reference);
  }
  const receipts = new Set();
  for (const receipt of document.receipts) {
    if (!fields(receipt, ['id', 'selection', 'revision']) || !text(receipt.id) || receipts.has(receipt.id) ||
        !counter(receipt.revision) || receipt.revision < 1 || receipt.revision > document.revision ||
        typeof receipt.selection !== 'string') throw new Error('Reçu de transaction incohérent.');
    const selection = parseJSON(receipt.selection, 'Sélection de transaction incohérente.');
    if (!Array.isArray(selection) || selection.some((row, i) => !counter(row) || i > 0 && row <= selection[i - 1]))
      throw new Error('Sélection de transaction incohérente.');
    receipts.add(receipt.id);
  }
  if (document.legacyEvidence !== null) {
    if (!fields(document.legacyEvidence, legacyKeys)) throw new Error('Preuves historiques incompatibles.');
    for (const [key, raw] of Object.entries(document.legacyEvidence)) {
      if (raw === null) continue;
      if (typeof raw !== 'string') throw new Error('Preuve historique incohérente.');
      const value = parseJSON(raw, 'Preuve historique incohérente.');
      const dictionary = ['pluginlib.status.v2', 'pluginlib.licenseDetails.v1'].includes(key);
      if (dictionary ? !record(value) : !Array.isArray(value)) throw new Error('Preuve historique incohérente.');
    }
  }
}

function base64(bytes) {
  let raw = '';
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(raw);
}

function unbase64(value) {
  if (typeof value !== 'string') throw new Error('Enveloppe illisible.');
  const bytes = Uint8Array.from(atob(value), ch => ch.charCodeAt(0));
  if (base64(bytes) !== value) throw new Error('Encodage de sauvegarde non canonique.');
  return bytes;
}

async function passwordKey(passphrase, salt) {
  if (typeof passphrase !== 'string' || passphrase.length > 1024 ||
      Array.from(passphrase).length < 16 || !passphrase.isWellFormed())
    throw new Error('Phrase secrète invalide : utiliser au moins 16 caractères, avec une taille bornée.');
  const bytes = encoder.encode(passphrase);
  try {
    const material = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey']);
    return await crypto.subtle.deriveKey({name: 'PBKDF2', hash: 'SHA-256', salt, iterations}, material,
      {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']);
  } finally { bytes.fill(0); }
}

const cipherParameters = iv => ({name: 'AES-GCM', iv, additionalData: encoder.encode(format + '/' + version), tagLength: 128});

export async function exportILokBackupFile(document, passphrase) {
  validateILokBackupDocument(document);
  const plaintext = encoder.encode(JSON.stringify(document));
  try {
    if (plaintext.length > Math.floor(maxBytes * 0.7)) throw new Error('Registre trop volumineux pour ce format.');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await passwordKey(passphrase, salt);
    const ciphertext = await crypto.subtle.encrypt(cipherParameters(iv), key, plaintext);
    return new Blob([JSON.stringify({format, version, salt: base64(salt), iv: base64(iv),
      ciphertext: base64(new Uint8Array(ciphertext))})], {type: 'application/json'});
  } finally { plaintext.fill(0); }
}

export async function readILokBackupFile(file, passphrase) {
  if (!(file instanceof Blob) || file.size === 0 || file.size > maxBytes)
    throw new Error('Fichier de sauvegarde absent ou trop volumineux.');
  const encoded = decoder.decode(await file.arrayBuffer());
  const envelope = parseJSON(encoded, 'Enveloppe de sauvegarde illisible.');
  if (JSON.stringify(envelope) !== encoded) throw new Error('Enveloppe de sauvegarde non canonique.');
  if (!fields(envelope, envelopeFields) || envelope.format !== format || envelope.version !== version)
    throw new Error('Format ou version de sauvegarde incompatible.');
  if (typeof envelope.salt !== 'string' || envelope.salt.length !== 24 ||
      typeof envelope.iv !== 'string' || envelope.iv.length !== 16)
    throw new Error('Paramètres de chiffrement incompatibles.');
  const salt = unbase64(envelope.salt);
  const iv = unbase64(envelope.iv);
  const ciphertext = unbase64(envelope.ciphertext);
  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length <= 16)
    throw new Error('Enveloppe de sauvegarde incohérente.');
  const key = await passwordKey(passphrase, salt);
  let plaintext;
  try {
    plaintext = await crypto.subtle.decrypt(cipherParameters(iv), key, ciphertext);
  } catch {
    throw new Error('Sauvegarde altérée ou phrase secrète incorrecte.');
  }
  try {
    const decoded = decoder.decode(plaintext);
    const document = parseJSON(decoded, 'Registre sauvegardé illisible.');
    if (JSON.stringify(document) !== decoded) throw new Error('Registre sauvegardé non canonique.');
    validateILokBackupDocument(document);
    return document;
  } finally { new Uint8Array(plaintext).fill(0); }
}
