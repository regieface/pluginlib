/**
 * LIB-55 : plan de rapprochement CSV iLok -> fiches EXISTANTES.
 * Le résultat est une liste de décisions manuelles transitoires, jamais un droit.
 * Les lignes individuelles ne sont pas dédupliquées : plusieurs licences possibles.
 */
export function indexILokReviewProducts(catalog) {
  if (!Array.isArray(catalog?.plugins)) throw new TypeError('Catalogue requis.');
  const products = new Map();
  const productIds = new Set();
  for (const plugin of catalog.plugins) {
    if (typeof plugin?.id !== 'string' || !plugin.id.trim()) continue;
    if (productIds.has(plugin.id)) throw new Error('Identifiants de fiches ambigus.');
    productIds.add(plugin.id);
    if (typeof plugin.name !== 'string' || !plugin.name.trim() ||
        plugin.exclude || plugin.duplicateOf || plugin.recordType === 'instrument') continue;
    products.set(plugin.id, plugin);
  }
  return products;
}

export function reviewILokCSVRows(preview, { productColumn, decisions = [] } = {}, catalog) {
  if (!preview || preview.previewOnly !== true || !Array.isArray(preview.headers) ||
      !Array.isArray(preview.sample) || !Number.isInteger(preview.rowCount) ||
      !Array.isArray(catalog?.plugins)) throw new TypeError('Aperçu CSV et catalogue requis.');
  if (!Number.isInteger(productColumn) || productColumn < 0 || productColumn >= preview.headers.length)
    throw new TypeError('Colonne produit non sélectionnée.');
  if (!Array.isArray(decisions) || decisions.length > preview.sample.length)
    throw new TypeError('Décisions invalides.');
  const products = indexILokReviewProducts(catalog);
  const offset = preview.rowOffset ?? 0;
  if (!Number.isInteger(offset) || offset < 0 || offset + preview.sample.length > preview.rowCount)
    throw new TypeError('Page CSV incohérente.');
  const used = new Set();
  const reviewed = [];
  for (const decision of decisions) {
    const index = decision?.rowIndex;
    const productId = decision?.productId;
    if (!Number.isInteger(index) || index < offset || index >= offset + preview.sample.length ||
        used.has(index) || typeof productId !== 'string' || !products.has(productId))
      throw new TypeError('Ligne ou fiche absente, dupliquée ou exclue.');
    const raw = preview.sample[index - offset];
    if (!Array.isArray(raw) || raw.length !== preview.headers.length ||
        typeof raw[productColumn] !== 'string' || !raw[productColumn].trim())
      throw new TypeError('Nom de produit CSV absent.');
    used.add(index);
    const plugin = products.get(productId);
    reviewed.push({ rowIndex: index, csvProductName: raw[productColumn],
      productId: plugin.id, productName: plugin.name, vendor: plugin.vendor || '',
      manuallyConfirmed: true, licenseStatus: 'a-verifier' });
  }
  reviewed.sort((a,b) => a.rowIndex-b.rowIndex);
  return { reviewed, pendingInPreview: preview.sample.length-reviewed.length,
    outsidePreview: preview.rowCount-preview.sample.length,
    csvRowsTotal: preview.rowCount, manualOnly: true, previewOnly: true,
    licenseRightsCreated: false, productMatchesPersisted: false,
    nativeWriteAuthorized: false };
}

/** Vérifie en bloc les choix provisoires à partir de toutes les lignes du CSV analysé. */
export function validateILokCSVReview({ headers, rows }, { productColumn, decisions }, catalog) {
  const result = reviewILokCSVRows({
    previewOnly: true, headers, sample: rows, rowCount: rows.length
  }, { productColumn, decisions }, catalog);
  if (!result.reviewed.length) throw new Error('Choisir au moins une correspondance.');
  let missingProductNames = 0;
  for (const row of rows) {
    if (!row[productColumn].trim()) missingProductNames++;
  }
  return { ...result, missingProductNames };
}
