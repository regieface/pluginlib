/**
 * LIB-54 — Lecteur CSV de droits iLok à prévisualiser AVANT toute importation.
 * Compatible avec les colonnes variables : leur signification n'est jamais devinée.
 * Ne crée ni fiche, ni licence, ni correspondance native.
 */
import { recognizeILokExport } from './lprep-ilok-rights-preview.mjs';

const MAX_CHARS = 2_000_000;
const MAX_ROWS = 20_000;
const MAX_COLS = 100;
const DELIMITERS = [',', ';', '\t'];

function tokenize(text, delimiter) {
  const rows = [];
  let row = [], value = '', quoted = false, afterQuote = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { value += '"'; i++; }
        else { quoted = false; afterQuote = true; }
      } else value += ch;
    } else if (afterQuote) {
      if (ch === delimiter) { row.push(value); value = ''; afterQuote = false; }
      else if (ch === '\n' || ch === '\r') {
        row.push(value); rows.push(row); row = []; value = ''; afterQuote = false;
        if (ch === '\r' && text[i + 1] === '\n') i++;
      } else if (ch !== ' ' && ch !== '\t') throw new Error('Caractère inattendu après guillemet fermant.');
    } else if (ch === '"') {
      if (value.trim()) throw new Error('Guillemet inattendu dans une cellule.');
      value = ''; quoted = true;
    } else if (ch === delimiter) { row.push(value); value = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (row.length || value.trim()) { row.push(value); rows.push(row); }
      row = []; value = '';
      if (ch === '\r' && text[i + 1] === '\n') i++;
    } else value += ch;
    if (row.length > MAX_COLS || rows.length > MAX_ROWS)
      throw new Error('CSV trop volumineux : colonnes ou lignes au-delà de la limite.');
  }
  if (quoted) throw new Error('Cellule CSV avec guillemet non fermé.');
  if (row.length || value.trim() || afterQuote) { row.push(value); rows.push(row); }
  if (rows.length > MAX_ROWS) throw new Error('CSV trop volumineux : trop de lignes.');
  return rows;
}

export function decodeILokCSV(bytes) {
  try {
    const prefix = new Uint8Array(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, Math.min(bytes.byteLength, 2));
    const encoding = prefix[0] === 0xFF && prefix[1] === 0xFE ? 'utf-16le' :
      prefix[0] === 0xFE && prefix[1] === 0xFF ? 'utf-16be' : 'utf-8';
    return new TextDecoder(encoding, {fatal: true}).decode(bytes);
  } catch {
    throw new Error('Encodage CSV illisible. Utiliser UTF-8 ou UTF-16 avec BOM.');
  }
}

/** Seules les données CSV sont retournées, sans déduction de licence ou produit. */
export function parseILokCSV(text) {
  if (typeof text !== 'string' || text.length === 0 || text.length > MAX_CHARS)
    throw new TypeError('CSV absent ou trop volumineux (2 millions de caractères maximum).');
  const clean = text.replace(/^\uFEFF/, '');
  if (clean.includes('\0')) throw new Error('CSV binaire refusé.');
  const firstRecord = delimiter => {
    const rows = tokenize(clean, delimiter);
    const headers = rows[0] || [];
    return { rows, headers };
  };
  const candidates = DELIMITERS.flatMap(delimiter => {
    try { return [{delimiter, ...firstRecord(delimiter)}]; }
    catch { return []; } // Un autre séparateur peut être le véritable format CSV.
  });
  if (!candidates.length) throw new Error('CSV malformé : guillemets ou séparateurs invalides.');
  const exports = candidates.map(({delimiter, rows}) => recognizeILokExport(delimiter, rows)).filter(Boolean);
  if (exports.length > 1) throw new Error('Séparateur CSV iLok ambigu.');
  if (exports.length === 1) {
    if (exports[0].headers.length > MAX_COLS) throw new Error('Trop de colonnes CSV iLok.');
    return exports[0];
  }
  const rectangular = candidates.filter(({headers, rows}) =>
    headers.length >= 2 && headers.length <= MAX_COLS && rows.every(row => row.length === headers.length));
  if (rectangular.length > 1) throw new Error('Séparateur CSV ambigu.');
  if (!rectangular.length) throw new Error('CSV irrégulier ou en-tête de moins de deux colonnes.');
  const selected = rectangular[0];
  const headers = selected.headers.map(cell => cell.trim());
  if (headers.some(cell => !cell)) throw new Error('En-tête CSV avec une colonne sans nom.');
  if (new Set(headers.map(cell => cell.toLocaleLowerCase())).size !== headers.length)
    throw new Error('En-têtes CSV en doublon : vérification manuelle requise.');
  return { delimiter: selected.delimiter, headers, rows: selected.rows.slice(1) };
}

export function previewILokCSVPage({ delimiter, headers, rows },
  { maxPreviewRows = 25, rowOffset = 0 } = {}) {
  if (!Number.isInteger(maxPreviewRows) || maxPreviewRows < 0 || maxPreviewRows > 100)
    throw new TypeError('Nombre de lignes d’aperçu invalide.');
  if (!Number.isInteger(rowOffset) || rowOffset < 0)
    throw new TypeError('Index de page CSV invalide.');
  if (rowOffset >= rows.length && (rowOffset !== 0 || rows.length !== 0))
    throw new RangeError('Page CSV en dehors du fichier.');
  return {
    delimiter, headers: [...headers], rowCount: rows.length, rowOffset,
    sample: rows.slice(rowOffset, rowOffset + maxPreviewRows).map(r => [...r]),
    previewOnly: true, licenseRightsCreated: false, productMatchesCreated: false,
    nativeWriteAuthorized: false, status: 'a-verifier'
  };
}

export function previewILokCSV(text, options) {
  return previewILokCSVPage(parseILokCSV(text), options);
}
