import { basicSortOptions, rankResults } from '../result-sorting.mjs';
import { isCollectionStorageKey, readCollectionStorage } from '../collection-storage.mjs';
import { CATALOG_STATUSES, PLATFORMS } from '../catalog.mjs';
import { cleanPublisherDescription } from '../descriptions.mjs';
import { dlGroupNumbers } from './lprep-constructor-services.mjs';
import { MACHINE_SAMPLE_RATES, machineSampleRates, projectMachines } from './lprep-audio-settings.mjs';
import { IndexedDBRevisionStore } from './lprep-browser-persistence.mjs';
import { createProjectAutosave } from './lprep-autosave.mjs';
import { catalogEntries, existingVariants, filterCatalog, importCatalogRights, instancePluginDetail, loadCatalog, sessionLatency, sessionRows } from './lprep-catalog-view.mjs';
import { bindBuilderDrag, bindContextMenu } from './lprep-builder-interactions.mjs';
import { createThumbnailView } from './lprep-thumbnails.mjs';
import { classifiedTreatments, factStateLabel, navigationFacets, sharedClassificationDetails, treatmentDetails, TREATMENT_OPTIONS } from '../treatment-navigation.mjs';
import { chainFormatKey, chainSidechainPorts } from './lprep-audio-graph.mjs';
import { graphPatchChannels } from './lprep-patch.mjs';
import { virtualPatchOptions } from './lprep-patch-edit.mjs';
import { patchChannelName as channelName, patchDisplayCells, patchRows } from './lprep-patch-view.mjs';
import { editableFormatPorts, editableAutomaticPatchFormatPorts } from './lprep-chain-edits.mjs';
import { CHAIN_ROLES } from './lprep-project.mjs';
import { readRack2Project } from './lprep-rack2-reader.mjs';
import { inventoryRack2PluginVariants, describeRack2PluginVariant } from './lprep-rack2-plugin-variants.mjs';
import { createRack2VisualLinks } from './lprep-rack2-visual-links.mjs';
import { previewRack2ProductVariants } from './lprep-rack2-variant-product-preview.mjs';
import { readRack2VariantPreferences, persistConfirmedRack2VariantPreference } from './lprep-rack2-variant-preferences.mjs';
import {validateLocalInstallationsExport} from './lprep-local-installations.mjs';
import {projectPersonalLibrary} from './lprep-personal-library.mjs';
import {PLUGIN_INCIDENT_PREFIX, readPluginIncidents, readPluginNotes, savePluginIncident,
  savePluginNotes} from './lprep-plugin-observations.mjs';
import {decodeILokCSV, parseILokCSV, previewILokCSVPage} from './lprep-ilok-csv-preview.mjs';
import {fingerprintILokExport, readILokReviewDraft, saveILokReviewDraft} from './lprep-ilok-review-drafts.mjs';
import {emptyILokSimulationLedger, prepareILokImportSimulation, simulateILokImport} from './lprep-ilok-import-simulation.mjs';
import {bindILokImportV1} from './lprep-ilok-import-v1-ui.mjs';
import {prepareILokFirstActivation} from './lprep-ilok-first-activation.mjs';
import {createILokLibraryTransactions} from './lprep-ilok-library-transactions.mjs';
import {createILokLibraryView, readExistingILokLibrary} from './lprep-ilok-library-adapter.mjs';
import {previewILokCollectionComparison} from './lprep-ilok-independent-rights.mjs';
import {previewILokRights} from './lprep-ilok-rights-preview.mjs';
import {indexILokReviewProducts, reviewILokCSVRows, validateILokCSVReview} from './lprep-ilok-csv-review.mjs';
import {PERSONAL_INSTALLATIONS_KEY, readPersonalInstallations, writePersonalInstallations, replacePersonalInstallationsScan, searchInstallationReview,
  confirmPersonalInstallationLink, removePersonalInstallationLink, personalInstallationSummary,
  personalInstallationEvidenceIndex} from './lprep-personal-installations.mjs';
import { rewriteRack2Metadata } from './lprep-rack2-native.mjs';
import { Rack2Workspace } from './lprep-rack2-workspace.mjs';
import { inspectRack2SinglePluginDelta } from './lprep-rack2-donor-delta.mjs';
import { inspectRack2NativeAUAppendEvidence } from './lprep-rack2-plugin-donor.mjs';
import {qualifyUnapprovedAUPair,planExperimentalAUCopy} from './lprep-rack2-au-staging.mjs';
import {LocalAUApprovalVault,confirmAUManualLPTest,AU_LP_CONFIRMATION} from './lprep-rack2-au-approval.mjs';
import {diagnoseAUReopenedCopy,formatAUDiagnosticSummary} from './lprep-rack2-au-diagnostic.mjs';
import {inspectLocalAUApprovalProvenance,formatLocalAUApprovalProvenance} from './lprep-rack2-au-provenance.mjs';
import { LocalRack2DonorVault, sha256Rack2, prepareDonorRecord } from './lprep-rack2-donor-vault.mjs';
import { planStoredRack2DonorChoices } from './lprep-rack2-donor-choices.mjs';
import { rack2QuickPatchRows, NATIVE_INPUT, NATIVE_OUTPUT } from './lprep-rack2-patch-adapter.mjs';
import { nativeHardwareSelectionAfterClick, nativeLaneResetStatus, nativeChoiceUsedElsewhere } from './lprep-rack2-selector.mjs';
import { chainSelectionAfterClick, commonChainValue } from './lprep-chain-selection.mjs';
import { prepareDemoProject } from './lprep-demo.mjs';
import { createDefaultEnvironmentProfile, virtualResourceId } from './lprep-environment.mjs';
import { applySessionChainCount, createSessionDraft, planSessionChainCount, sessionDraftCapacity,
  sessionDraftNeeds, validateSessionDraft } from './lprep-session-draft.mjs';
import { LPrepUIController } from './lprep-ui-controller.mjs';
import { CHAIN_COLOR_PRESETS, COLOR_CATEGORIES, DEFAULT_FAMILY_ORDER, categoryForColor, colorForCategory,
  orderNewChainsByFamily, recognizeChainCategory, suggestChainColor, validateColorAliases, validateFamilyOrder } from './lprep-chain-colors.mjs';

import { projectRack2AUPreset, reviewRack2MultiChainPreset } from './lprep-rack2-presets.mjs';
import { chainPresetFormats, LocalChainPresetStore, reviewMultiChainPreset } from './lprep-presets.mjs';

let storage;
try { storage = window.localStorage; } catch { /* Le stockage peut être désactivé. */ }
const controller = new LPrepUIController({ revisionStore: new IndexedDBRevisionStore(),
  presetStore: new LocalChainPresetStore(storage) });
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

// LIB-55 : les choix CSV -> fiche sont manuels, éphémères et sans effet sur les licences.
let ilokReviewPreview = null;
let ilokReviewDecisions = [];
let ilokCSVDocument = null;
let ilokRightsBaseline = null;
let ilokRightsPlan = null;
let ilokValidationRequest = 0;
let ilokFirstPreparation = null;
let ilokFirstRequest = 0;
let ilokPilot = null;
let ilokPilotRequest = 0;
const ilokAccount = $('#ilok-csv-source-account');
const ilokAccountField = $('#ilok-csv-source-account-field');
let ilokSimulationLedger = emptyILokSimulationLedger();
let ilokSimulationPlan = null;
let ilokSimulationDigest = null;
const ilokSimulationConfirmed = new Set();
const ilokSimulationScope = 'session-iLok';
const ilokSimulationSection = $('#ilok-csv-simulation');
const ilokSimulationSummary = $('#ilok-csv-simulation-summary');
const ilokSimulationStatus = $('#ilok-csv-simulation-status');
const ilokSimulationApply = $('#ilok-csv-simulate');
const ilokSimulationLabels = {addition: 'Créer', change: 'Actualiser', existing: 'Conserver',
  conflict: 'Conflit à résoudre', review: 'À vérifier'};
let ilokDraft = null;
const ilokDraftButton = $('#ilok-csv-save-draft');
const ilokDraftStatus = $('#ilok-csv-draft-status');
const ilokRightKinds = {permanent: 'Permanente déclarée', subscription: 'Abonnement',
  trial: 'Essai', rental: 'Location', unknown: 'Type inconnu'};
const ilokIdentityLabels = {
  pending: 'À rapprocher', 'potential-addition': 'Licence potentiellement nouvelle',
  identified: 'Licence identifiée', 'status-difference': 'Différence de statut individuel',
  change: 'Écart de dates', review: 'À vérifier', 'missing-reference': 'Référence absente',
  duplicate: 'Doublon', conflict: 'Conflit ou ambiguïté de référence'
};
const ilokDeclaredStatuses = {active: 'Actif', expired: 'Expiré', suspended: 'Abonnement suspendu',
  unknown: 'Statut inconnu'};
const ilokCollectionStatuses = {owned: 'Possédé', subscription: 'Abonnement', former: 'Ancien droit',
  trial: 'Essai', wishlist: 'Liste de souhaits', not_owned: 'Non possédé', unknown: 'Inconnu'};
let ilokCSVPageOffset = 0;
const ILOK_CSV_PAGE_SIZE = 25;
const ilokValidationStatus = $('#ilok-csv-review-validation');
function selectedILokProductColumn() {
  const value = $('#ilok-csv-review-column').value;
  return value === '' ? NaN : Number(value);
}
function resetILokReview() {
  ilokReviewPreview = null;
  ilokReviewDecisions = [];
  $('#ilok-csv-review-controls').hidden = true;
  for (const id of ['column', 'row', 'product'])
    $(`#ilok-csv-review-${id}`).replaceChildren();
  $('#ilok-csv-page-status').textContent = '';
  $('#ilok-csv-review-summary').textContent = '';
  ilokValidationStatus.textContent = '';
  ilokRightsBaseline = null;
  ilokRightsPlan = null;
  ilokAccount.replaceChildren(new Option('Compte source non renseigné', ''));
  ilokAccountField.hidden = true;
  resetILokSimulationPlan();
  resetILokFirstPreparation(true);
  resetILokPilot();
  ilokSimulationDigest = null;
  ilokDraft = null;
  ilokDraftButton.hidden = true;
  ilokDraftStatus.textContent = '';
  $('#ilok-csv-rights-summary').textContent = '';
  $('#ilok-csv-transaction-summary').textContent = '';
  $('#ilok-csv-review-decisions').replaceChildren();
}
function refreshILokReview() {
  const column = selectedILokProductColumn();
  const summary = $('#ilok-csv-review-summary');
  const list = $('#ilok-csv-review-decisions');
  list.replaceChildren();
  summary.textContent = '';
  $('#ilok-csv-review-validate').disabled = !ilokReviewDecisions.length;
  $('#ilok-csv-review-clear').disabled = !ilokReviewDecisions.length;
  ilokDraftButton.disabled = !ilokDraft?.ready || ilokDraft.saving ||
    (!ilokReviewDecisions.length && !ilokDraft.hasDecisions);
  const rowValue = $('#ilok-csv-review-row').value;
  const product = $('#ilok-csv-review-product');
  const productName = rowValue === '' ? '' :
    ilokReviewPreview?.sample[Number(rowValue) - ilokCSVPageOffset]?.[column];
  const right = ilokRightsBaseline?.entries[Number(rowValue)];
  product.disabled = !productName?.trim() || right?.linkable === false || product.options.length < 2;
  $('#ilok-csv-review-apply').disabled = product.disabled || !product.value;
  if (!ilokReviewPreview) return;
  if (!catalog) {
    summary.textContent = catalogError ? `Catalogue indisponible : ${catalogError}` : 'Chargement du catalogue…';
    return;
  }
  if (!Number.isInteger(column)) {
    summary.textContent = 'Choisis la colonne avec les noms de produits pour activer le choix de la fiche.';
    return;
  }
  try {
    const pageDecisions = ilokReviewDecisions.filter(d =>
      d.rowIndex >= ilokCSVPageOffset && d.rowIndex < ilokCSVPageOffset + ilokReviewPreview.sample.length);
    const result = reviewILokCSVRows(ilokReviewPreview, {productColumn: column,
      decisions: pageDecisions}, catalog);
    summary.textContent = `${ilokReviewDecisions.length} correspondance(s) manuelle(s) au total, ` +
      `${result.pendingInPreview} ligne(s) à vérifier sur cette page. ` +
      (rowValue !== '' && !productName?.trim() ? 'La ligne sélectionnée est sans nom de produit.' : '');
    for (const entry of result.reviewed) {
      const item = document.createElement('li');
      item.textContent = `Ligne ${entry.rowIndex + 1} : ${entry.csvProductName} → ${entry.productName} (${entry.vendor}) · à vérifier`;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Retirer';
      remove.setAttribute('aria-label', `Retirer la correspondance de la ligne ${entry.rowIndex + 1}`);
      remove.onclick = () => {
        ilokReviewDecisions = ilokReviewDecisions.filter(d => d.rowIndex !== entry.rowIndex);
        markILokReviewEdited();
        syncILokReviewSelection();
      };
      item.append(' ', remove);
      list.append(item);
    }
  } catch (error) { summary.textContent = `Rapprochement refusé : ${error.message}`; }
}
$('#ilok-csv-review-column').onchange = () => {
  ilokReviewDecisions = [];  // Une nouvelle interprétation invalide toutes les décisions.
  ilokValidationStatus.textContent = '';
  renderILokReviewRows();
  syncILokReviewSelection();
};
function syncILokReviewSelection() {
  const value = $('#ilok-csv-review-row').value;
  const existing = ilokReviewDecisions.find(d => String(d.rowIndex) === value);
  $('#ilok-csv-review-product').value = existing?.productId || '';
  refreshILokReview();
}
$('#ilok-csv-review-row').onchange = () => {
  resetILokFirstPreparation();
  syncILokReviewSelection();
};
$('#ilok-csv-review-product').onchange = refreshILokReview;
$('#ilok-csv-review-apply').onclick = () => {
  if (!ilokReviewPreview || !catalog) return;
  const column = selectedILokProductColumn();
  const rowValue = $('#ilok-csv-review-row').value;
  if (rowValue === '') return;
  const index = Number(rowValue);
  const productId = $('#ilok-csv-review-product').value;
  const next = [...ilokReviewDecisions.filter(d => d.rowIndex !== index),
    {rowIndex:index,productId}];
  try {
    reviewILokCSVRows(ilokReviewPreview,{productColumn:column,decisions:next.filter(d =>
      d.rowIndex >= ilokCSVPageOffset && d.rowIndex < ilokCSVPageOffset + ilokReviewPreview.sample.length)},catalog);
    if (ilokRightsBaseline?.entries[index].linkable === false)
      throw new Error('Cette ligne ne peut pas être associée à une fiche.');
    ilokReviewDecisions = next;
    markILokReviewEdited();
    refreshILokReview();
  } catch (error) { $('#ilok-csv-review-summary').textContent = `Choix refusé : ${error.message}`; }
};
$('#ilok-csv-review-clear').onclick = () => {
  ilokReviewDecisions = [];
  markILokReviewEdited();
  syncILokReviewSelection();
};
ilokAccount.onchange = () => invalidateILokRightsPlan();
$('#ilok-csv-review-validate').onclick = async () => {
  if (!ilokCSVDocument || !catalog) return;
  const document = ilokCSVDocument;
  const decisions = ilokReviewDecisions;
  const scopeId = ilokAccount.value;
  const request = ++ilokValidationRequest;
  const isCurrent = () => request === ilokValidationRequest && document === ilokCSVDocument && decisions === ilokReviewDecisions &&
    scopeId === ilokAccount.value && $('#ilok-csv-preview-dialog').open;
  try {
    const result = validateILokCSVReview(ilokCSVDocument, {
      productColumn: selectedILokProductColumn(), decisions: ilokReviewDecisions
    }, catalog);
    if (ilokRightsBaseline) {
      const registry = scopeId ? await readExistingILokLibrary() : null;
      if (!isCurrent()) return;
      ilokRightsPlan = createILokLibraryView(storage, registry).compare(document, {
        scopeId, decisions, catalog, sourceDigest: ilokSimulationDigest
      });
      if (ilokSimulationDigest) buildILokSimulation();
      renderILokCSVResults(ilokReviewPreview);
    }
    ilokValidationStatus.textContent = `${result.reviewed.length} correspondance(s) vérifiée(s) sur ` +
      `${result.csvRowsTotal} ligne(s). ${result.pendingInPreview} ligne(s) sans correspondance, ` +
      `dont ${result.missingProductNames} sans nom de produit. Aucun droit importé.`;
  } catch (error) {
    if (!isCurrent()) return;
    invalidateILokRightsPlan();
    ilokValidationStatus.textContent = `Contrôle refusé : ${error.message}`;
  }
};
function markILokReviewEdited() {
  invalidateILokRightsPlan();
  if (ilokDraft?.ready) ilokDraftStatus.textContent = 'Changements à enregistrer pour les reprendre plus tard.';
}

function restoreILokDraft() {
  if (!ilokDraft || ilokDraft.ready || !catalog) return;
  try {
    if (ilokDraft.decisions.length) {
      previewILokRights(ilokCSVDocument, {decisions: ilokDraft.decisions, catalog});
      ilokReviewDecisions = ilokDraft.decisions;
      ilokDraftStatus.textContent = `${ilokReviewDecisions.length} correspondance(s) reprise(s).`;
    }
    ilokDraft.ready = true;
  } catch {
    ilokDraftStatus.textContent =
      'Des fiches de cette revue ont changé. Les choix enregistrés sont conservés et la sauvegarde est suspendue.';
  }
}

ilokDraftButton.onclick = async () => {
  const draft = ilokDraft;
  if (!draft?.ready || draft.saving || !catalog) return;
  const decisions = ilokReviewDecisions;
  draft.saving = true;
  refreshILokReview();
  try {
    previewILokRights(ilokCSVDocument, {decisions, catalog});
    const saved = await saveILokReviewDraft(draft.key, draft.revision, decisions);
    if (draft !== ilokDraft) return;
    draft.revision = saved.revision;
    draft.hasDecisions = !!saved.decisions.length;
    ilokDraftStatus.textContent = decisions === ilokReviewDecisions ?
      'Correspondances enregistrées pour reprendre avec ce même fichier.' :
      'Version précédente enregistrée. Les changements récents sont à enregistrer.';
  } catch (error) {
    if (draft === ilokDraft) ilokDraftStatus.textContent = `Enregistrement refusé : ${error.message}`;
  } finally {
    draft.saving = false;
    if (draft === ilokDraft) refreshILokReview();
  }
};

function renderILokReviewRows() {
  const row = $('#ilok-csv-review-row');
  const selected = row.value;
  row.replaceChildren(new Option('Choisir une ligne…', ''));
  const column = selectedILokProductColumn();
  row.disabled = !ilokReviewPreview?.sample.length;
  if (row.disabled) return;
  ilokReviewPreview.sample.forEach((cells, index) => {
    const rowIndex = ilokCSVPageOffset + index;
    const label = Number.isInteger(column) ? cells[column].trim() || '(nom de produit absent)' :
      cells.slice(0, 3).join(' · ').slice(0, 96);
    const option = new Option(`Ligne ${rowIndex + 1} — ${label}`, String(rowIndex));
    if (ilokRightsBaseline?.entries[rowIndex].linkable === false) option.disabled = true;
    row.add(option);
  });
  if ([...row.options].some(option => option.value === selected && !option.disabled)) row.value = selected;
}
function renderILokReviewProducts() {
  const product = $('#ilok-csv-review-product');
  product.replaceChildren(new Option('Choisir une fiche…', ''));
  if (!catalog) return;
  try {
    for (const p of indexILokReviewProducts(catalog).values())
      product.add(new Option(`${p.vendor || '?'} · ${p.name}`, p.id));
  } catch (error) {
    $('#ilok-csv-review-summary').textContent = error.message;
  }
}
function showILokReview(preview) {
  ilokReviewPreview = preview;
  const column = $('#ilok-csv-review-column');
  const previousColumn = column.value;
  column.replaceChildren(new Option('Choisir la colonne contenant le produit…', ''));
  preview.headers.forEach((name, index) => column.add(new Option(name, String(index))));
  column.disabled = !!ilokRightsBaseline;
  column.value = ilokRightsBaseline ? String(ilokCSVDocument.productColumn) : previousColumn;
  $('#ilok-csv-review-instructions').textContent = ilokRightsBaseline ?
    'Colonne produit détectée. Choisis la ligne, puis la fiche, puis clique sur Ajouter ou remplacer la correspondance.' :
    'CSV générique. Tu peux choisir une ligne tout de suite. Indique aussi la colonne qui contient les noms de produits, puis choisis la fiche.';
  renderILokReviewRows();
  $('#ilok-csv-review-controls').hidden = !preview.rowCount;
  $('#ilok-csv-first').hidden = !ilokCSVDocument?.rights || !preview.rowCount;
  syncILokReviewSelection();
}
function resetILokPilot() {
  ++ilokPilotRequest;
  ilokPilot = null;
  $('#ilok-csv-pilot').hidden = true;
  $('#ilok-csv-pilot-backup').hidden = true;
  $('#ilok-csv-pilot-apply').hidden = true;
  $('#ilok-csv-pilot-secret').value = '';
  $('#ilok-csv-pilot-file').value = '';
  $('#ilok-csv-pilot-details').textContent = '';
  $('#ilok-csv-pilot-status').textContent = '';
}

function showILokPilotReceipt(receipt) {
  $('#ilok-csv-pilot-backup').hidden = true;
  $('#ilok-csv-pilot-apply').hidden = true;
  $('#ilok-csv-pilot-status').textContent =
    `Licence relue dans le registre. Reçu ${receipt.id}, révision ${receipt.revision}. ` +
    'Une seule licence individuelle et statut historique « Possédé » conservé.';
}

async function refreshILokPilot() {
  if (!ilokCSVDocument?.rights || !catalog || !ilokSimulationDigest) return;
  resetILokPilot();
  const request = ilokPilotRequest;
  const csv = ilokCSVDocument;
  const sourceDigest = ilokSimulationDigest;
  try {
    const brave = await navigator.brave?.isBrave();
    if (request !== ilokPilotRequest) return;
    const pilot = await prepareILokFirstActivation(csv, {
      sourceDigest, catalog, storage, origin: location.origin, brave,
      checkCollection(productId) {
        const projection = projectPersonalLibrary(catalog, storage, personalLibraryState, {
          licenseActive: false, installationPresent: false
        });
        return {size: projection.counts.total,
          owned: projection.rows.some(row => row.plugin.id === productId && row.licenseStatus === 'owned')};
      }
    });
    if (!pilot || request !== ilokPilotRequest) return;
    ilokPilot = pilot;
    $('#ilok-csv-pilot').hidden = false;
    if (pilot.receipt) {
      showILokPilotReceipt(pilot.receipt);
      return;
    }
    $('#ilok-csv-pilot-details').textContent =
      `Ligne 27 · Pulsar Audio Smasher · Compte : ${pilot.account} · Référence : ${pilot.reference}. ` +
      'Licence permanente déclarée, active, sans expiration renseignée. Vérifie le compte et la référence avant de confirmer.';
    $('#ilok-csv-pilot-backup').hidden = false;
    $('#ilok-csv-pilot-status').textContent = 'Saisis ta phrase secrète et rouvre la sauvegarde déjà téléchargée.';
  } catch (error) {
    if (request !== ilokPilotRequest) return;
    $('#ilok-csv-pilot').hidden = false;
    $('#ilok-csv-pilot-status').textContent = error.message;
  }
}

$('#ilok-csv-pilot-file').onchange = async event => {
  const pilot = ilokPilot;
  const input = event.currentTarget;
  const file = input.files?.[0];
  input.value = '';
  if (!pilot || !file || input.disabled) return;
  const secret = $('#ilok-csv-pilot-secret');
  const passphrase = secret.value;
  secret.value = '';
  input.disabled = true;
  $('#ilok-csv-pilot-apply').hidden = true;
  try {
    await pilot.verify(file, passphrase);
    if (pilot !== ilokPilot) return;
    $('#ilok-csv-pilot-apply').hidden = false;
    $('#ilok-csv-pilot-apply').disabled = false;
    $('#ilok-csv-pilot-status').textContent = 'Sauvegarde vérifiée. Le bouton confirme le compte, la référence et cette seule licence.';
  } catch (error) {
    if (pilot === ilokPilot) $('#ilok-csv-pilot-status').textContent = error.message;
  } finally {
    input.disabled = false;
  }
};

$('#ilok-csv-pilot-apply').onclick = async event => {
  const pilot = ilokPilot;
  const button = event.currentTarget;
  if (!pilot || button.disabled || button.hidden) return;
  button.disabled = true;
  $('#ilok-csv-pilot-file').disabled = true;
  try {
    const receipt = await pilot.apply();
    if (pilot === ilokPilot) showILokPilotReceipt(receipt);
  } catch (error) {
    if (pilot === ilokPilot) $('#ilok-csv-pilot-status').textContent = error.message;
  } finally {
    button.hidden = true;
    $('#ilok-csv-pilot-file').disabled = false;
  }
};

function resetILokFirstPreparation(clearInputs = false) {
  ++ilokFirstRequest;
  ilokFirstPreparation = null;
  $('#ilok-csv-first-backup').hidden = true;
  $('#ilok-csv-first-summary').textContent = '';
  $('#ilok-csv-first-status').textContent = '';
  $('#ilok-csv-first-secret').value = '';
  $('#ilok-csv-first-file').value = '';
  if (clearInputs) {
    $('#ilok-csv-first').hidden = true;
    $('#ilok-csv-first-account').value = '';
    $('#ilok-csv-first-reference').value = '';
  }
}

for (const field of ['account', 'reference'])
  $(`#ilok-csv-first-${field}`).oninput = () => resetILokFirstPreparation();

$('#ilok-csv-first-prepare').onclick = async () => {
  resetILokFirstPreparation();
  const request = ilokFirstRequest;
  const row = $('#ilok-csv-review-row').value;
  const choice = ilokReviewDecisions.find(entry => String(entry.rowIndex) === row);
  const status = $('#ilok-csv-first-status');
  if (!choice || !ilokCSVDocument?.rights || !ilokSimulationDigest) {
    status.textContent = 'Sélectionner une ligne déjà associée manuellement.';
    return;
  }
  const source = ilokCSVDocument.rights[choice.rowIndex];
  const writer = createILokLibraryTransactions({storage, firstLicenseOnly: true});
  try {
    const preview = await writer.prepareImport(ilokCSVDocument, {
      scopeId: $('#ilok-csv-first-account').value.trim(),
      reference: $('#ilok-csv-first-reference').value.trim(),
      decisions: [choice], catalog, sourceDigest: ilokSimulationDigest
    });
    if (request !== ilokFirstRequest) return;
    ilokFirstPreparation = {writer, preview};
    const {after} = preview.rows[choice.rowIndex];
    $('#ilok-csv-first-summary').textContent =
      `Ligne ${choice.rowIndex + 1}, ${source.publisher} · ${source.product}. ` +
      `Avant : aucun droit individuel. Après : ${ilokRightKinds[after.kind]}, ${ilokDeclaredStatuses[after.status]}, ` +
      (after.expiration ? `expiration ${after.expiration}.` : 'expiration non renseignée.');
    $('#ilok-csv-first-backup').hidden = false;
    status.textContent = 'Une licence verrouillée pour la préparation. Aucune écriture disponible.';
  } catch (error) {
    if (request === ilokFirstRequest) status.textContent = error.message;
  }
};

$('#ilok-csv-first-export').onclick = async () => {
  const preparation = ilokFirstPreparation;
  if (!preparation) return;
  const secret = $('#ilok-csv-first-secret');
  const passphrase = secret.value;
  secret.value = '';
  try {
    const blob = await preparation.writer.exportBeforeWrite(preparation.preview, passphrase);
    if (preparation !== ilokFirstPreparation) return;
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = 'lprep-sauvegarde-ilok.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('#ilok-csv-first-status').textContent = 'Conserver le fichier exporté, puis le rouvrir avec la même phrase secrète.';
  } catch (error) {
    if (preparation === ilokFirstPreparation) $('#ilok-csv-first-status').textContent = error.message;
  }
};

$('#ilok-csv-first-file').onchange = async event => {
  const preparation = ilokFirstPreparation;
  const input = event.currentTarget;
  const file = input.files?.[0];
  input.value = '';
  if (!preparation || !file) return;
  const secret = $('#ilok-csv-first-secret');
  const passphrase = secret.value;
  secret.value = '';
  try {
    await preparation.writer.verifyExportedFile(preparation.preview, file, passphrase);
    if (preparation === ilokFirstPreparation)
      $('#ilok-csv-first-status').textContent = 'Sauvegarde rouverte et vérifiée. Écriture désactivée.';
  } catch (error) {
    if (preparation === ilokFirstPreparation) $('#ilok-csv-first-status').textContent = error.message;
  }
};

function resetILokSimulationPlan() {
  ilokSimulationPlan = null;
  ilokSimulationConfirmed.clear();
  ilokSimulationSection.hidden = true;
  ilokSimulationSummary.textContent = '';
  ilokSimulationStatus.textContent = '';
}

function buildILokSimulation() {
  resetILokSimulationPlan();
  ilokSimulationPlan = prepareILokImportSimulation(ilokCSVDocument, {
    ledger: ilokSimulationLedger, sourceDigest: ilokSimulationDigest, scopeId: ilokSimulationScope,
    decisions: ilokReviewDecisions, catalog, storage
  });
  ilokSimulationSection.hidden = false;
  refreshILokSimulationSummary();
}

function refreshILokSimulationSummary() {
  const {counts, retainedOutsideCSV} = ilokSimulationPlan;
  ilokSimulationSummary.textContent =
    `${counts.addition} à créer, ${counts.change} à actualiser, ${counts.existing} à conserver, ` +
    `${retainedOutsideCSV} droit(s) hors CSV conservé(s), ${counts.conflict} conflit(s), ` +
    `${counts.review} ligne(s) à vérifier, ${ilokSimulationConfirmed.size} action(s) confirmée(s).`;
  ilokSimulationApply.disabled = !ilokSimulationConfirmed.size;
}

ilokSimulationApply.onclick = () => {
  if (!ilokSimulationPlan || !ilokSimulationConfirmed.size) return;
  const confirmedRows = [...ilokSimulationConfirmed];
  try {
    ilokSimulationLedger = simulateILokImport(ilokSimulationPlan, {
      ledger: ilokSimulationLedger, storage, confirmedRows
    });
    buildILokSimulation();
    renderILokCSVResults(ilokReviewPreview);
    ilokSimulationStatus.textContent =
      `${confirmedRows.length} action(s) simulée(s). ${ilokSimulationLedger.rights.length} licence(s) dans le registre temporaire.`;
  } catch (error) {
    invalidateILokRightsPlan();
    ilokValidationStatus.textContent = error.message;
  }
};

function invalidateILokRightsPlan() {
  ++ilokValidationRequest;
  resetILokFirstPreparation();
  resetILokSimulationPlan();
  ilokValidationStatus.textContent = '';
  if (!ilokRightsPlan) return;
  ilokRightsPlan = null;
  renderILokCSVResults(ilokReviewPreview);
}
function renderILokCSVResults(preview) {
  const results = $('#ilok-csv-preview-results');
  results.replaceChildren();
  const plan = ilokRightsPlan || ilokRightsBaseline;
  const transaction = ilokRightsPlan?.transaction;
  const head = document.createElement('li');
  head.className = 'ilok-csv-row';
  head.textContent = plan ? 'Produit ou groupe · éditeur · type · statut déclaré' :
    `Colonnes : ${preview.headers.join(' | ')}`;
  results.append(head);
  for (const [index, row] of preview.sample.entries()) {
    const rowIndex = preview.rowOffset + index;
    const item = document.createElement('li');
    item.className = 'ilok-csv-row';
    item.textContent = `${rowIndex + 1}. ${row.join(' | ')}`;
    if (plan) {
      const right = ilokCSVDocument.rights[rowIndex];
      const entry = plan.entries[rowIndex];
      const scope = {group: 'Groupe verrouillé', unknown: 'Sous-type inconnu'}[right.scope];
      const status = ilokDeclaredStatuses[right.status];
      item.textContent = [`${rowIndex + 1}. ${right.product || 'Nom manquant'}`,
        right.publisher, scope, ilokRightKinds[right.kind], status,
        right.expiration.local ? `Expiration ${right.expiration.local.replace('T', ' ')}` : '',
        ilokIdentityLabels[entry.identity],
        entry.previousStatus ? `Statut individuel local : ${ilokDeclaredStatuses[entry.previousStatus] || entry.previousStatus}` : '',
        entry.currentStatus ? `Statut de la fiche : ${ilokCollectionStatuses[entry.currentStatus]}` : ''
      ].filter(Boolean).join(' · ');
    }
    const planned = transaction?.rows[rowIndex];
    const plannedLabel = planned && ilokSimulationLabels[planned.action];
    if (plannedLabel) {
      item.append(` · Plan en lecture seule : ${plannedLabel}`);
      if (planned.action === 'change' && planned.before && planned.after) {
        const describe = right => [ilokDeclaredStatuses[right.status], right.expiration || 'expiration non renseignée',
          right.deposit ? `dépôt ${right.deposit}` : 'dépôt non renseigné'].join(', ');
        item.append(` (${describe(planned.before)} → ${describe(planned.after)})`);
      }
    }
    const action = ilokSimulationPlan?.entries[rowIndex];
    const label = action && ilokSimulationLabels[action.action];
    if (label) item.append(` · Simulation : ${label}`);
    if (action?.candidate) {
      const confirmation = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = ilokSimulationConfirmed.has(rowIndex);
      checkbox.onchange = () => {
        if (checkbox.checked) ilokSimulationConfirmed.add(rowIndex);
        else ilokSimulationConfirmed.delete(rowIndex);
        refreshILokSimulationSummary();
      };
      confirmation.append(checkbox, ` Confirmer ${label.toLowerCase()} pour la ligne ${rowIndex + 1}`);
      item.append(' ', confirmation);
    }
    results.append(item);
  }
  $('#ilok-csv-transaction-summary').textContent = transaction ?
    `Plan sur la révision ${transaction.revision} · ${transaction.summary.addition} ajout(s), ` +
      `${transaction.summary.change} actualisation(s), ${transaction.summary.conflict} conflit(s), ` +
      `${transaction.summary.existing + transaction.summary.retainedOutsideCSV} droit(s) à conserver. ` +
      'Écriture inactive.' : '';
  if (plan) {
    const {product, group, unknown, missingReference, duplicate, conflict} = plan.counts;
    const identities = plan.individualCounts;
    const comparison = ilokRightsPlan ?
      ` ${identities.identified ?? 0} licence(s) identifiée(s), ` +
      `${identities['potential-addition'] ?? 0} potentiellement nouvelle(s), ` +
      `${identities['status-difference'] ?? 0} différence(s) de statut individuel. ` +
      (plan.hasIndividualLedger ? '' : 'La collection active fournit des statuts par fiche. ' +
        'Sans registre de licences individuelles, un statut concordant ne confirme aucune référence.') :
      ' Vérifier les correspondances pour comparer avec la collection.';
    $('#ilok-csv-rights-summary').textContent =
      `${product} ligne(s) produit, ${group} groupe(s), ${unknown} sous-type(s) inconnu(s). ` +
      `${missingReference} sans référence, ${duplicate} doublon(s), ${conflict} ligne(s) en conflit.` + comparison;
  }
}
// LIB-56 : parcourir l'ensemble du CSV sans importer ni stocker les licences.
function showILokCSVPage(offset) {
  if (!ilokCSVDocument || !$('#ilok-csv-preview-dialog').open) return;
  const preview = previewILokCSVPage(ilokCSVDocument, {maxPreviewRows: ILOK_CSV_PAGE_SIZE, rowOffset: offset});
  ilokCSVPageOffset = offset;
  renderILokCSVResults(preview);
  $('#ilok-csv-page-controls').hidden = preview.rowCount <= ILOK_CSV_PAGE_SIZE;
  $('#ilok-csv-page-prev').disabled = offset === 0;
  $('#ilok-csv-page-next').disabled = offset + preview.sample.length >= preview.rowCount;
  $('#ilok-csv-page-status').textContent = preview.rowCount
    ? `Lignes ${offset + 1} à ${offset + preview.sample.length} sur ${preview.rowCount}`
    : 'Aucune ligne de données';
  showILokReview(preview);
}
$('#ilok-csv-page-prev').onclick = () => {
  if (ilokCSVPageOffset > 0) showILokCSVPage(Math.max(0, ilokCSVPageOffset - ILOK_CSV_PAGE_SIZE));
};
$('#ilok-csv-page-next').onclick = () => {
  if (ilokReviewPreview && ilokCSVPageOffset + ILOK_CSV_PAGE_SIZE < ilokReviewPreview.rowCount)
    showILokCSVPage(ilokCSVPageOffset + ILOK_CSV_PAGE_SIZE);
};
// LIB-54 : inspection volontaire de CSV iLok, en mémoire et lecture seule.
// Aucun champ CSV n'est interprété comme une preuve de licence à ce stade.
let ilokCSVImportRequest = 0;
const ilokImportV1 = bindILokImportV1({
  getCatalog: () => catalog, getStorage: () => storage, renderContext: renderPersonalLibraryContext,
  onImported: () => renderLibrary()
});
$('#open-ilok-csv-preview').onclick = () => {
  if ($('#ilok-v1-dialog').open) $('#ilok-v1-dialog').close();
  ++ilokCSVImportRequest;
  resetILokReview();
  ilokSimulationLedger = emptyILokSimulationLedger();
  ilokCSVDocument = null;
  ilokCSVPageOffset = 0;
  $('#ilok-csv-page-controls').hidden = true;
  const dialog = $('#ilok-csv-preview-dialog');
  $('#ilok-csv-preview-file').value = '';
  $('#ilok-csv-preview-status').textContent = 'Choisir un export CSV iLok local.';
  $('#ilok-csv-preview-results').replaceChildren();
  if (!dialog.open) dialog.showModal();
  renderPersonalLibraryContext();
};
$('#ilok-csv-open-library').onclick = () => {
  closeILokCSV();
  showView('builder');
  if ($('#plugin-library').hidden) $('#toggle-library').click();
  $('#plugin-search').focus();
};
const ilokCSVDialog = $('#ilok-csv-preview-dialog');
function clearClosedILokCSV() {
  resetILokReview();
  ilokCSVDocument = null;
  ilokSimulationLedger = emptyILokSimulationLedger();
  ilokCSVPageOffset = 0;
  $('#ilok-csv-page-controls').hidden = true;
  ++ilokCSVImportRequest;
  $('#ilok-csv-preview-results').replaceChildren();
  $('#ilok-csv-preview-file').value = '';
  $('#ilok-csv-preview-status').textContent = 'Choisir un export CSV iLok local.';
}
function closeILokCSV() {
  clearClosedILokCSV();
  ilokCSVDialog.close();
}
$('#ilok-csv-preview-close').onclick = closeILokCSV;
ilokCSVDialog.oncancel = event => {
  event.preventDefault();
  closeILokCSV();
};
ilokCSVDialog.onclose = () => {
  if (!ilokCSVDialog.open) clearClosedILokCSV();
};
$('#ilok-csv-preview-file').onchange = async event => {
  const request = ++ilokCSVImportRequest;
  const input = event.currentTarget;
  const file = input.files?.[0];
  input.value = '';
  const dialog = $('#ilok-csv-preview-dialog');
  const results = $('#ilok-csv-preview-results');
  const status = $('#ilok-csv-preview-status');
  results.replaceChildren();
  resetILokReview();
  ilokCSVDocument = null;
  ilokCSVPageOffset = 0;
  $('#ilok-csv-page-controls').hidden = true;
  if (!file) {
    status.textContent = 'Choisir un export CSV iLok local.';
    return;
  }
  if (!/\.csv$/i.test(file.name) || file.size === 0 || file.size > 2_000_000) {
    status.textContent = 'Fichier CSV invalide ou supérieur à 2 Mo.';
    return;
  }
  status.textContent = 'Lecture du CSV en cours…';
  try {
    const bytes = await file.arrayBuffer();
    if (request !== ilokCSVImportRequest || !dialog.open) return;
    const csv = parseILokCSV(decodeILokCSV(bytes));
    status.textContent = (csv.rights ? 'Export iLok reconnu · ' : '') +
      `${csv.rows.length} ligne(s) · ${csv.headers.length} colonne(s) · lecture seule.`;
    let savedDraft;
    let draftKey;
    let scopes = [];
    if (csv.rights) {
      try {
        draftKey = await fingerprintILokExport(bytes);
        savedDraft = await readILokReviewDraft(draftKey);
      } catch {
        if (request === ilokCSVImportRequest && dialog.open)
          ilokDraftStatus.textContent = 'Reprise locale indisponible dans ce navigateur.';
      }
      try {
        const registry = await readExistingILokLibrary();
        if (registry) scopes = createILokLibraryView(null, registry).scopes;
      } catch {
        if (request === ilokCSVImportRequest && dialog.open)
          status.textContent += ' Registre individuel indisponible.';
      }
    }
    if (request !== ilokCSVImportRequest || !dialog.open) return;
    for (const scope of scopes) ilokAccount.add(new Option(scope, scope));
    ilokAccountField.hidden = !scopes.length;
    ilokRightsBaseline = csv.rights ? previewILokCollectionComparison(csv) : null;
    ilokSimulationDigest = draftKey;
    ilokCSVDocument = csv;
    if (savedDraft) {
      ilokDraft = {key: draftKey, ...savedDraft, hasDecisions: !!savedDraft.decisions.length};
      ilokDraftButton.hidden = false;
      restoreILokDraft();
    }
    renderILokReviewProducts();
    showILokCSVPage(0);
    refreshILokPilot();

  } catch (error) {
    if (request === ilokCSVImportRequest && dialog.open)
      status.textContent = `CSV refusé : ${error.message}`;
  }
};

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const chainAudioFormat = chain => chainFormatKey(chain.inputFormat, chain.outputFormat);

const roleLabels = { insert: 'Insert', fx: 'FX', monitoring: 'Monitoring' };
const formatLabels = { mono: 'Mono', stereo: 'Stéréo', 'mono-to-stereo': 'Mono vers Stéréo',
  'stereo-to-mono': 'Stéréo vers Mono', multichannel: 'Multicanal', unknown: 'Inconnu' };
const chainPalette = [
  ['Corail', '#e25d3a'], ['Ocre', '#d8a23c'], ['Turquoise', '#35a8a3'], ['Indigo', '#6574d8'],
  ['Vert', '#52cb69'], ['Bleu', '#3887c7'], ['Prune', '#9564b4'], ['Rose FX', '#f95ad8']
];
const chainColorPresets = [...CHAIN_COLOR_PRESETS, ...chainPalette.filter(([, color]) =>
  !CHAIN_COLOR_PRESETS.some(([, candidate]) => candidate.toLowerCase() === color.toLowerCase()))];
// Gestion locale des noms appris ; un copier-coller JSON permet de synchroniser navigateur et Alpha.
function renderColorRules() {
  const list = $('#color-rules-list');
  list.replaceChildren();
  for (const rule of colorAliases) {
    const entry = COLOR_CATEGORIES.find(item => item.key === rule.category);
    const line = document.createElement('div');
    line.className = 'color-rule-entry';
    const swatch = document.createElement('span');
    swatch.className = 'color-rule-chip';
    swatch.style.background = entry.color;
    const text = document.createElement('span');
    text.textContent = `${rule.alias} → ${entry.label}`;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Retirer';
    remove.setAttribute('aria-label', `Oublier ${rule.alias}`);
    remove.onclick = () => {
      try {
        saveColorAliases(colorAliases.filter(item => item.alias !== rule.alias));
        colorRulesStatus(`« ${rule.alias} » retiré.`);
      } catch (error) { colorRulesStatus(error.message, true); }
    };
    line.append(swatch, text, remove);
    list.append(line);
  }
  if (!colorAliases.length) list.textContent = 'Aucune correspondance personnalisée.';
}
function colorRulesStatus(message, error = false) {
  const status = $('#color-rules-status');
  status.textContent = message;
  status.classList.toggle('error', error);
}
function openColorRules({ name = '', color = '' } = {}) {
  const dialog = $('#color-rules-dialog');
  const form = $('#color-rules-form');
  form.elements.alias.value = name;
  form.elements.category.value = categoryForColor(color) || '';
  $('#color-rules-json').value = '';
  colorRulesStatus('');
  renderColorRules();
  renderFamilyOrder();
  if (!dialog.open) dialog.showModal();
  form.elements.alias.focus();
}
const colorRuleSelect = $('#color-rules-form').elements.category;
colorRuleSelect.append(new Option('Choisir une sous-famille', ''));
for (const item of COLOR_CATEGORIES) {
  colorRuleSelect.append(new Option(`${item.family} · ${item.label}`, item.key));
}
$('#open-color-rules').onclick = () => openColorRules();
$('#close-color-rules').onclick = () => $('#color-rules-dialog').close();
$('#color-rules-form').onsubmit = event => {
  event.preventDefault();
  const fields = event.currentTarget.elements;
  try {
    const rule = validateColorAliases([{ alias: fields.alias.value, category: fields.category.value }])[0];
    saveColorAliases([...colorAliases.filter(item => item.alias !== rule.alias), rule]);
    colorRulesStatus(`« ${rule.alias} » mémorisé.`);
  } catch (error) { colorRulesStatus(error.message, true); }
};
$('#export-color-rules').onclick = () => {
  const text = $('#color-rules-json');
  text.value = JSON.stringify(colorAliases, null, 2);
  text.focus();
  text.select();
  colorRulesStatus('Copie ce JSON pour l’importer dans l’autre version de L-Prep.');
};
$('#import-color-rules').onclick = () => {
  try {
    const rules = validateColorAliases(JSON.parse($('#color-rules-json').value));
    // Fusionne les règles, sans effacer les correspondances existantes.
    saveColorAliases([...colorAliases.filter(item => !rules.some(r => r.alias === item.alias)), ...rules]);
    colorRulesStatus('Correspondances importées.');
  } catch (error) { colorRulesStatus(`Import refusé : ${error.message}`, true); }
};
const thumbnails = createThumbnailView(new URL('../', import.meta.url));
const revisionKey = 'lprep.last-opened-revision';
const recentSessionPrefix = 'lprep.recent-session:';
const orientationKey = 'lprep.builder-orientation';
const panelsKey = 'lprep.builder-panels';
const colorAliasesKey = 'lprep.color-aliases.v1';
let colorAliases = [];
let colorAliasesSaved;
try {
  const saved = storage?.getItem(colorAliasesKey);
  colorAliases = validateColorAliases(JSON.parse(saved ?? '[]'));
  colorAliasesSaved = saved;
}
catch { colorAliases = []; }
const familyOrderKey = 'lprep.chain-family-order.v1';
let familyOrder = [...DEFAULT_FAMILY_ORDER];
try {
  const saved = storage?.getItem(familyOrderKey);
  if (saved) familyOrder = validateFamilyOrder(JSON.parse(saved));
} catch { /* Le référentiel reste disponible si la préférence est illisible. */ }
function renderFamilyOrder() {
  $('#chain-family-order').replaceChildren(...familyOrder.map((family, index) => {
    const item = document.createElement('li');
    item.textContent = family + ' ';
    for (const [offset, label] of [[-1, 'Monter'], [1, 'Descendre']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.setAttribute('aria-label', `${label} ${family}`);
      const next = index + offset;
      button.disabled = next < 0 || next >= familyOrder.length;
      button.onclick = () => {
        const order = [...familyOrder];
        [order[index], order[next]] = [order[next], order[index]];
        if (!saveFamilyOrder(order)) return;
        const controls = $('#chain-family-order').children[next].querySelectorAll('button');
        const sameDirection = controls[offset < 0 ? 0 : 1];
        (sameDirection.disabled ? controls[offset < 0 ? 1 : 0] : sameDirection).focus({preventScroll:true});
      };
      item.append(button);
    }
    return item;
  }));
}
function saveFamilyOrder(order) {
  try {
    if (!storage) throw new Error('Stockage indisponible.');
    storage.setItem(familyOrderKey, JSON.stringify(order));
  } catch { colorRulesStatus('Ordre non enregistré dans le navigateur.', true); return false; }
  familyOrder = order;
  renderFamilyOrder();
  return true;
}
$('#reset-chain-family-order').onclick = () => saveFamilyOrder([...DEFAULT_FAMILY_ORDER]);

function suggestColor(name, role) { return suggestChainColor(name, role, colorAliases); }
function saveColorAliases(candidate) {
  const next = validateColorAliases(candidate);
  if (!storage || colorAliasesSaved === undefined)
    throw new Error('Dictionnaire local indisponible ou illisible. Aucune correspondance modifiée.');
  const saved = JSON.stringify(next);
  if (storage.getItem(colorAliasesKey) !== colorAliasesSaved)
    throw new Error('Dictionnaire modifié dans un autre onglet. Recharger L-Prep avant de réessayer.');
  storage.setItem(colorAliasesKey, saved);
  colorAliasesSaved = saved;
  colorAliases = next;
  renderColorRules();
}

let catalog, catalogError, catalogById = new Map();
let selectedChainId = null, patchFocus = null;
const selectedChainIds = new Set();
let selectionAnchorId = null;
let selectedSessionKey = null;
let rack2Workspace = null; // Le vrai .rack2 demeure en mémoire ; aucun passage par JSON.
let jsonWorkspaceVisible = false;
let rack2VisualPrefillTypeId = null; // Clic volontaire sur une vignette native.
const rack2VisualLinks = createRack2VisualLinks(); // Illustrations confirmées, mémoire de cette ouverture uniquement.
let libraryLimit = 40;
const librarySort = $('#plugin-sort');
const librarySortKey = 'lprep.library-sort';
let librarySortPreference = 'name';
try { librarySortPreference = storage?.getItem(librarySortKey) || 'name'; } catch { /* Préférence de session. */ }


const orientationButton = $('#builder-orientation');
const editor = $('.editor');
let routingFrame;
function scheduleRoutingHeight() {
  cancelAnimationFrame(routingFrame);
  routingFrame = requestAnimationFrame(() => {
    if (editor.dataset.orientation !== 'vertical') return;
    const center = $('.center').getBoundingClientRect();
    const routing = $('.chain-scroll').getBoundingClientRect();
    editor.style.setProperty('--routing-line-top', `${Math.max(0, routing.top - center.top)}px`);
    let height = 34;
    for (const button of $$('.chain-patch')) {
      const bounds = button.getBoundingClientRect();
      if (!bounds.width) continue;
      const bottom = Math.max(...[...button.children].map(child => child.getBoundingClientRect().bottom));
      const style = getComputedStyle(button);
      height = Math.max(height, Math.ceil(bottom - bounds.top + button.scrollTop +
        parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth)));
    }
    editor.style.setProperty('--routing-line-height', `${Math.min(96, height)}px`);
  });
}
window.addEventListener('resize', scheduleRoutingHeight);
let savedPanels;
try { savedPanels = JSON.parse(storage?.getItem(panelsKey) || '{}'); }
catch { savedPanels = {}; }
const panelPreferences = {
  settings: { open: false, width: 180, min: 125, max: 420, direction: 1 },
  library: { open: false, width: 320, min: 180, max: 560, direction: -1 }
};
for (const [id, preferences] of Object.entries(panelPreferences)) {
  const saved = savedPanels?.[id];
  if (Number.isFinite(saved?.width) && (saved.explicitWidth ||
      (saved.width !== (id === 'settings' ? 135 : 240) &&
       saved.width !== (id === 'settings' ? 180 : 320)))) {
    preferences.explicitWidth = true;
    preferences.width = Math.min(preferences.max, Math.max(preferences.min, saved.width));
  }
}
function rememberPanels() {
  const values = Object.fromEntries(Object.entries(panelPreferences).map(([id, { open, width, explicitWidth }]) => [id, { open, width, explicitWidth }]));
  try { storage?.setItem(panelsKey, JSON.stringify(values)); }
  catch { /* Les panneaux restent utilisables dans l’onglet. */ }
}

function applyOrientation(value) {
  const orientation = value === 'vertical' ? 'vertical' : 'horizontal';
  const next = orientation === 'vertical' ? 'horizontale' : 'verticale';
  orientationButton.textContent = orientation === 'vertical' ? '▥' : '☰';
  orientationButton.title = `Passer en vue ${next}`;
  orientationButton.setAttribute('aria-label', orientationButton.title);
  editor.dataset.orientation = orientation;
  $('.chain-scroll').scrollTo(0, 0);
  if (orientation === 'vertical') scheduleRoutingHeight();
}
try { applyOrientation(storage?.getItem(orientationKey)); }
catch { applyOrientation('horizontal'); }
orientationButton.onclick = () => {
  const orientation = editor.dataset.orientation === 'vertical' ? 'horizontal' : 'vertical';
  applyOrientation(orientation);
  try { storage?.setItem(orientationKey, orientation); }
  catch { /* L’orientation reste active dans cet onglet. */ }
};

function rememberRevision(revisionId) {
  try {
    if (revisionId) storage?.setItem(revisionKey, revisionId);
    else storage?.removeItem(revisionKey);
  } catch { /* La liste IndexedDB reste accessible. */ }
  if (revisionId) {
    rememberRecentSession();
    $('#project-resume-status').hidden = true;
  }
}

function rememberRecentSession() {
  if (!controller.project || !controller.activeSessionId) return;
  try { storage?.setItem(recentSessionPrefix + controller.project.projectId, controller.activeSessionId); }
  catch { /* Le projet reste ouvrable sans préférence de session. */ }
}

function recentSessionForProject(projectId) {
  try { return storage?.getItem(recentSessionPrefix + projectId); }
  catch { return null; }
}

function notify(message, error = false) {
  const node = $('#notice'); node.textContent = message; node.classList.add('show'); node.classList.toggle('error', error);
  clearTimeout(notify.timer); notify.timer = setTimeout(() => node.classList.remove('show'), 3500);
}

function resultNotice(result, success) {
  if (['committed', 'opened', 'saved', 'created', 'undone', 'redone'].includes(result?.status)) notify(success);
  else notify(result?.diagnostics?.[0]?.message || result?.diagnostics?.[0]?.code || 'Opération refusée.', true);
  render();
}

function renderSessions() {
  const select = $('#session-list');
  select.replaceChildren(...controller.project.sessions.map(session => new Option(session.name, session.sessionId)));
  select.value = controller.activeSessionId || '';
  const name = controller.activeSession?.name || 'Session';
  $('#header-session-name').textContent = name;
  $('#header-session-name').title = name;
  $('#duplicate-session').disabled = !controller.activeSession;
}

// Même sélection pour le constructeur JSON et pour le workspace .rack2.
function currentChainOrder() {
  return rack2Workspace ? rack2Workspace.chains.map(chain => chain.id) :
    (controller.activeSession?.chainOrder || []);
}
function resetChainSelection(id = null) {
  selectedChainIds.clear();
  if (id) selectedChainIds.add(id);
  selectedChainId = id;
  selectionAnchorId = id;
}
function syncChainSelection(order, sessionKey) {
  if (selectedSessionKey !== sessionKey) {
    selectedSessionKey = sessionKey;
    resetChainSelection(order[0] || null);
  }
  // Les commandes préexistantes qui choisissent une nouvelle chaîne restent prioritaires.
  if (selectedChainId && order.includes(selectedChainId) && !selectedChainIds.has(selectedChainId))
    resetChainSelection(selectedChainId);
  for (const id of [...selectedChainIds]) if (!order.includes(id)) selectedChainIds.delete(id);
  if (selectedChainId && !order.includes(selectedChainId)) selectedChainId = null;
  if (!selectedChainIds.size && selectedChainId && order.includes(selectedChainId)) selectedChainIds.add(selectedChainId);
  if (!selectedChainIds.has(selectedChainId)) selectedChainId = order.find(id => selectedChainIds.has(id)) || null;
  if (!order.includes(selectionAnchorId)) selectionAnchorId = selectedChainId;
}
function chainSelectionIds() {
  return currentChainOrder().filter(id => selectedChainIds.has(id));
}
function clickChainSelection(chainId, event = {}) {
  const next = chainSelectionAfterClick(currentChainOrder(), chainSelectionIds(), selectionAnchorId,
    chainId, event);
  resetChainSelection();
  for (const id of next.ids) selectedChainIds.add(id);
  selectedChainId = next.primary;
  selectionAnchorId = next.anchor;
  renderSelection();
}
function decorateChainSelection() {
  const group = selectedChainIds.size > 1;
  for (const row of $$('#chain-list .chain-row')) {
    const active = selectedChainIds.has(row.dataset.chain);
    row.classList.toggle('selected', active);
    row.querySelector('.chain-label button')?.setAttribute('aria-pressed', String(active));
    const patch = row.querySelector('.chain-patch');
    if (patch) {
      if (!patch.dataset.originalPatchTitle) patch.dataset.originalPatchTitle = patch.title;
      patch.disabled = group;
      patch.title = group ? 'Patch indisponible : plusieurs chaînes sélectionnées' : patch.dataset.originalPatchTitle;
    }
  }
}
function commonColors(root, chains, change, { allowUnset = true } = {}) {
  const { mixed, value } = commonChainValue(chains.map(chain => chain.color));
  root.replaceChildren();
  const legend = document.createElement('legend');
  legend.textContent = 'Couleur commune';
  root.append(legend);
  const state = document.createElement('p');
  state.className = 'chain-multi-state';
  state.textContent = mixed ? 'Valeurs différentes' : value ? 'Couleur identique' : 'Sans couleur';
  root.append(state);
  const options = document.createElement('div');
  options.className = 'chain-color-options';
  for (const [label, color] of [...(allowUnset ? [['Sans couleur', null]] : []), ...chainColorPresets]) {
    if (color && !/^#[0-9a-f]{6}$/i.test(color)) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chain-color-swatch';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', String(!mixed && (color || null) === (value || null)));
    if (color) button.style.setProperty('--swatch', color);
    else button.textContent = '∕';
    button.onclick = () => change(color);
    options.append(button);
  }
  const custom = document.createElement('label');
  custom.className = 'chain-color-custom';
  custom.title = 'Couleur personnalisée';
  const input = document.createElement('input');
  input.type = 'color';
  input.setAttribute('aria-label', 'Couleur personnalisée commune');
  input.value = /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#6574d8';
  input.onchange = () => change(input.value);
  custom.append(nativeText('span', '', '＋'), input);
  options.append(custom);
  root.append(options);
}
function renderMultiChainSettings(chains, native = false) {
  const root = $('#settings-content');
  const numbers = native ? null : dlGroupNumbers(controller.activeSession.compensationGroups);
  const values = numbers ? chains.map(chain => numbers.get(chain.compensationGroupId) ?? null) : [];
  const dl = commonChainValue(values);
  root.innerHTML = `<section class="chain-multi-settings">
    <h3>${chains.length} chaînes sélectionnées</h3>
    <p class="chain-multi-help">Maj : plage · Cmd : ajouter ou retirer une chaîne.</p>
    <fieldset class="chain-colors"></fieldset>
    <label>Groupe de compensation DL
      <input class="chain-multi-dl" type="number" min="1" step="1" inputmode="numeric"
        ${native ? 'disabled' : ''} placeholder="${native ? 'Non disponible dans ce .rack2' : dl.mixed ? 'Valeurs différentes' : 'Sans DL'}"
        ${native || dl.mixed || dl.value === null ? '' : `value="${dl.value}"`}>
    </label>
    ${native ? '<small>Groupes DL et insertion de plugins : lecture seule dans les fichiers .rack2 tant que leur structure native n’est pas validée.</small>' : '<small>Un numéro DL commun s’applique aux chaînes sélectionnées. Champ vide : aucun groupe.</small>'}
    ${native ? '' : '<label>Nom du modèle <input id="multi-preset-name" type="text" autocomplete="off"></label><button id="save-preset" type="button">Enregistrer la sélection comme modèle</button>'}
    <div class="chain-multi-unavailable" aria-disabled="true">
      Patch, label et formats : indisponibles en sélection multiple.
    </div>
  </section>`;
  commonColors(root.querySelector('.chain-colors'), chains, color => {
    if (native) nativeApplyChange(() => rack2Workspace.recolorMany(chains.map(chain => chain.id), color));
    else {
      const result = controller.updateChainsCommonSettings(chains.map(chain => chain.chainId), { color });
      resultNotice(result, `Couleur appliquée à ${chains.length} chaînes.`);
    }
  }, { allowUnset: !native });
  if (!native) {
    const selected = new Set(chains.map(chain => chain.chainId));
    const ordered = controller.activeSession.chainOrder.filter(id => selected.has(id));
    const names = new Map(chains.map(chain => [chain.chainId, chain.name]));
    const name = $('#multi-preset-name');
    name.value = ordered.map(id => names.get(id)).join(' / ');
    $('#save-preset').onclick = () => resultNotice(controller.saveActiveChainsAsPreset(ordered, {
      name: name.value.trim(),
      categoryForChain: chain => chain.metadata?.associatedCategory ?? recognizeChainCategory(chain.name, colorAliases)
    }), 'Modèle multi-chaînes enregistré localement.');
  }
  if (!native) root.querySelector('.chain-multi-dl').onchange = event => {
    const raw = event.target.value.trim();
    if (raw && (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) < 1)) {
      notify('Saisissez un numéro DL positif ou laissez vide.', true);
      return;
    }
    resultNotice(controller.updateChainsCommonSettings(chains.map(chain => chain.chainId),
      { dlNumber: raw ? Number(raw) : null }), `Groupe DL appliqué à ${chains.length} chaînes.`);
  };
}
const contextMenu = bindContextMenu($('#builder-context-menu'));
// Empêche un catalogue resté draggable de contourner les protections natives.
$('#plugin-library').addEventListener('dragstart', event => {
  if (rack2Workspace) { event.preventDefault(); event.stopImmediatePropagation(); }
}, true);
const startDrag = bindBuilderDrag({
  list: $('#chain-list'),
  orientation: () => editor.dataset.orientation,
  revision: () => rack2Workspace
    ? `rack2/${rack2Workspace.fileName}/${rack2Workspace.chains.map(chain => `${chain.id}:${chain.name}:${chain.color}`).join('/')}`
    : `${controller.activeSessionId}/${controller.service?.history.revisionId}`,
  moveChain(chainId, beforeId) {
    if (rack2Workspace) {
      nativeApplyChange(() => rack2Workspace.moveBefore(chainId, beforeId));
      return;
    }
    const order = controller.activeSession.chainOrder;
    if (beforeId === chainId || beforeId === (order[order.indexOf(chainId) + 1] ?? null)) return;
    resultNotice(controller.moveChain(chainId, beforeId), 'Chaîne déplacée.');
  },
  movePlugin(chainId, instanceId, beforeId, targetChainId) {
    if (rack2Workspace) return;
    if (chainId === targetChainId) {
      const order = controller.activeSession.chains.find(chain => chain.chainId === chainId).pluginOrder;
      if (beforeId === instanceId || beforeId === (order[order.indexOf(instanceId) + 1] ?? null)) return;
    }
    const result = controller.movePlugin(chainId, instanceId, beforeId, targetChainId);
    if (result.status === 'committed') selectedChainId = targetChainId;
    resultNotice(result, 'Plugin déplacé.');
  },
  insertPlugin(...args) { if (!rack2Workspace) addLibraryPlugin(...args); },
  removePlugin(chainId, instanceId) {
    if (rack2Workspace) return;
    resultNotice(
      controller.removePlugin(chainId, instanceId),
      'Plugin retiré de la chaîne.'
    );
  }
});

function validateChainName(chain, changes, notice) {
  reviewChainName(chain.name, changes, reviewed =>
    resultNotice(controller.updateChainSettings(chain.chainId, reviewed, colorAliases), notice));
}

function reviewChainName(previousName, changes, commit) {
  const name = changes.name.trim();
  if (!name || name === previousName || recognizeChainCategory(name, colorAliases)) {
    commit(changes);
    return;
  }
  const dialog = $('#chain-label-review');
  const correction = $('#chain-label-correction');
  const category = $('#chain-label-category');
  $('#chain-label-unknown').textContent = name;
  correction.value = name;
  category.replaceChildren(new Option('Choisir une famille ou sous-famille', ''),
    ...COLOR_CATEGORIES.map(entry => new Option(`${entry.family} · ${entry.label}`, entry.key)));
  const associate = $('#chain-label-associate');
  associate.disabled = true;
  category.onchange = () => { associate.disabled = !category.value; };
  $('#chain-label-correct').onclick = () => {
    const corrected = correction.value.trim();
    if (!corrected || corrected === name) {
      correction.setCustomValidity('Saisis un nom corrigé.');
      correction.reportValidity();
      return;
    }
    dialog.close();
    reviewChainName(previousName, {...changes, name: corrected}, commit);
  };
  correction.setCustomValidity('');
  correction.oninput = () => correction.setCustomValidity('');
  correction.onkeydown = event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    $('#chain-label-correct').click();
  };
  associate.onclick = () => {
    dialog.close();
    commit({...changes, associatedCategory: category.value});
  };
  $('#chain-label-ignore').onclick = () => {
    dialog.close();
    commit(changes);
  };
  dialog.showModal();
}

function editChainName(button, chain) {
  if (selectedChainIds.size > 1) {
    notify('Renommage indisponible lorsque plusieurs chaînes sont sélectionnées.', true);
    return;
  }
  const label = button.parentElement;
  if (label.querySelector('input')) return;
  const field = document.createElement('input');
  field.type = 'text';
  field.className = 'chain-name-editor';
  field.setAttribute('aria-label', 'Nom de la chaîne');
  field.value = chain.name;
  button.inert = true;
  label.append(field);
  function finish(save) {
    const name = field.value.trim();
    field.onblur = null;
    field.remove();
    button.inert = false;
    if (save && name && name !== chain.name) {
      if (rack2Workspace) {
        // Le renommage natif utilise le même éditeur inline, mais jamais le contrôleur JSON.
        nativeApplyChange(() => rack2Workspace.rename(chain.id, name));
      } else {
        validateChainName(chain, { name }, 'Chaîne renommée.');
      }
    } else if (button.isConnected) button.focus({ preventScroll: true });
  }
  field.onblur = () => finish(true);
  field.onkeydown = event => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    finish(event.key === 'Enter');
  };
  field.onclick = event => event.stopPropagation();
  field.focus();
  field.select();
}

function pluginTile(plugin, chain, independent = false) {
  const tile = document.createElement('figure');
  tile.className = independent ? 'plugin-tile independent' : 'plugin-tile';
  tile.title = [plugin.name, independent && 'Indépendant', plugin.unresolved && 'Variante à résoudre', plugin.bypassed && 'Bypass']
    .filter(Boolean).join(' · ');
  const label = document.createElement('figcaption');
  label.textContent = plugin.unresolved ? `${plugin.name} *` : plugin.name;
  if (plugin.unresolved) label.setAttribute('aria-label', `${plugin.name}, variante à résoudre`);
  const art = thumbnails.create(plugin);
  if (plugin.bypassed) {
    tile.classList.add('bypassed');
    const marker = document.createElement('span');
    marker.className = 'bypass-mark';
    marker.textContent = '⊘ Bypass';
    tile.append(marker);
  }
  tile.append(art, label);
  tile.tabIndex = 0;
  let dragged = false;
  const openDetails = () => {
    const instance = controller.activeSession?.pluginInstances.find(item => item.instanceId === plugin.id);
    if (!instance) return;
    const { plugin: details, instanceRows } = instancePluginDetail(instance, catalogById.get(instance.catalogRef?.pluginId));
    openPluginDetails(details, tile, instanceRows);
  };
  tile.addEventListener('pointerdown', () => { dragged = false; });
  art.addEventListener('dragstart', () => { dragged = true; });
  tile.onclick = event => {
    if (!dragged && !event.defaultPrevented && event.button === 0) openDetails();
  };
  tile.onkeydown = event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openDetails();
    }
  };
  contextMenu(tile, 'Supprimer le plugin', () =>
    resultNotice(controller.removePlugin(chain.chainId, plugin.id), 'Plugin retiré de la chaîne.'));
  if (!independent) {
    tile.dataset.pathPlugin = plugin.id;
    startDrag(art, { kind: 'plugin', chainId: chain.chainId, instanceId: plugin.id, label: plugin.name });
  }
  return tile;
}

function renderChainColors(root, chain) {
  const context = document.createElement('canvas').getContext('2d');
  if (context && chain.color && CSS.supports('color', chain.color)) context.fillStyle = chain.color;
  const current = chain.color ? context?.fillStyle : null;
  const custom = Boolean(chain.color && !chainColorPresets.some(([, color]) => color === current));
  root.innerHTML = `<legend>Couleur</legend><div class="chain-color-options">
    ${[['Sans couleur', null], ...chainColorPresets].map(([name, color]) => `
      <button type="button" class="chain-color-swatch" title="${name}" aria-label="${name}"
        aria-pressed="${color === current}" value="${color || ''}"
        ${color ? `style="--swatch:${color}"` : ''}>${color ? '' : '∕'}</button>`).join('')}
    <label class="chain-color-custom${custom ? ' current' : ''}" title="Couleur personnalisée">
      <span aria-hidden="true">＋</span>
      <input type="color" aria-label="Couleur personnalisée${custom ? ' (actuelle)' : ''}"
        value="${/^#[0-9a-f]{6}$/i.test(current || '') ? current : '#6574d8'}">
    </label></div>`;
  if (custom && CSS.supports('color', chain.color)) {
    root.querySelector('.chain-color-custom').style.setProperty('--swatch', chain.color);
  }
  function apply(color) {
    if (color === current && !chain.metadata?.automaticColor) return;
    const result = controller.updateChainSettings(chain.chainId, { color });
    if (result.status !== 'committed') {
      resultNotice(result, 'Couleur mise à jour.');
      return;
    }
    const band = $('.chain-row.selected .chain-label button');
    if (color) band?.style.setProperty('--chain-color', color);
    else band?.style.removeProperty('--chain-color');
    if (color) band?.closest('.chain-row').style.setProperty('--chain-color', color);
    else band?.closest('.chain-row').style.removeProperty('--chain-color');
    renderChainColors(root, { ...chain, color });
    root.querySelector('[aria-pressed="true"], .current input')?.focus({ preventScroll: true });
  }
  for (const button of root.querySelectorAll('button')) button.onclick = () => apply(button.value || null);
  root.querySelector('input').onchange = event => apply(event.target.value);
  const learnButton = document.createElement('button');
  learnButton.type = 'button';
  learnButton.className = 'color-rule-open';
  learnButton.textContent = 'Mémoriser ce nom…';
  learnButton.title = 'Apprendre un synonyme de famille musicale';
  learnButton.onclick = () => openColorRules({ name: chain.name, color: chain.color });
  root.append(learnButton);
}

function renderSelection() {
  if (rack2Workspace) { renderNativeSelection(); return; }
  const session = controller.activeSession;
  const chain = session?.chains.find(value => value.chainId === selectedChainId);
  const content = $('#settings-content');
  decorateChainSelection();
  if (selectedChainIds.size > 1) {
    renderMultiChainSettings(session.chains.filter(value => selectedChainIds.has(value.chainId)));
    return;
  }
  if (!chain) {
    content.textContent = 'Sélectionnez une chaîne.';
    return;
  }
  const editFormat = Boolean(editableFormatPorts(session, chain) || editableAutomaticPatchFormatPorts(session, chain));
  const options = (entries, selected) => entries.map(([value, text]) =>
    `<option value="${escapeHtml(value)}"${value === selected ? ' selected' : ''}>${escapeHtml(text)}</option>`).join('');
  const mainFormats = [['mono', 'Mono'], ['stereo', 'Stéréo']];
  content.innerHTML = `<form class="chain-settings-form">
      <label>Nom<input name="name" value="${escapeHtml(chain.name)}" required></label>
      <label>Type<select name="role">${options(Object.entries(roleLabels), chain.role)}</select></label>
      <label>Format d’entrée<select name="inputFormat"${editFormat ? '' : ' disabled'}>${options(mainFormats, chain.inputFormat)}</select></label>
      <label>Format de sortie<select name="outputFormat"${editFormat ? '' : ' disabled'}>${options(mainFormats, chain.outputFormat)}</select></label>
      ${editFormat ? '' : '<small>Modifiable sur une chaîne vide, sans routing personnalisé ou verrouillé.</small>'}
      <label>Entrées Sidechain (SC)<input type="number" name="sidechainCount" min="0" max="32" step="1" required
        value="${chainSidechainPorts(session.audioGraph, chain).length}"></label>
      <fieldset class="chain-colors"></fieldset>
      <label>Groupe DL<input type="number" name="dlNumber" min="1" step="1" inputmode="numeric"
        placeholder="Sans DL" value="${dlGroupNumbers(session.compensationGroups).get(chain.compensationGroupId) ?? ''}"></label>
      <label class="settings-check"><input type="checkbox" name="allocationEligibility"${chain.allocationEligibility === false ? '' : ' checked'}> Inclure dans le Patch rapide</label>
      <fieldset class="chain-settings-patch"><legend>Patch de la chaîne</legend>
        <div class="settings-patch-sides"></div>
        <small>Cliquer sur un canal IN/OUT pour modifier sa liaison. Effet immédiat.</small>
      </fieldset>
      <button type="submit" class="primary">Appliquer</button>
    </form>
    <button type="button" id="save-preset">Créer un preset</button>`;
  const form = content.querySelector('form');
  renderChainColors(form.querySelector('.chain-colors'), chain);
  const patchRow = patchRows(session).find(row => row.chain.chainId === chain.chainId);
  const patchRoot = form.querySelector('.settings-patch-sides');
  if (patchRow) {
    patchRoot.innerHTML = `<section><b>IN</b>${patchSide(patchRow.input, 'input')}${patchSidechains(patchRow.sidechains)}</section>
      <section><b>OUT</b>${patchSide(patchRow.output, 'output')}</section>`;
    for (const button of patchRoot.querySelectorAll('.patch-slot')) {
      button.onclick = () => openPatchEditor(chain, button);
    }
  }
  form.onsubmit = event => {
    event.preventDefault();
    const fields = form.elements;
    validateChainName(chain, {
      name: fields.name.value, role: fields.role.value, sidechainCount: fields.sidechainCount.valueAsNumber,
      inputFormat: fields.inputFormat.value, outputFormat: fields.outputFormat.value,
      dlNumber: fields.dlNumber.value === '' ? null : fields.dlNumber.valueAsNumber,
      allocationEligibility: fields.allocationEligibility.checked
    }, 'Réglages de chaîne mis à jour.');
  };
  $('#save-preset').onclick = () => resultNotice(controller.saveActiveChainAsPreset(chain.chainId), 'Preset structurel enregistré localement. Les états natifs restent dans leurs fichiers source.');
}

const patchNumber = number => String(number).padStart(2, '0');
const patchPortLabel = ({ position, side }) => `${patchNumber(position)}${side ? ` (${side})` : ''}`;
const sidechainName = label => `SC${patchNumber(label.slice(2))}`;
const channelLabel = (channels, direction) => channels?.length
  ? channels.map(channel => channelName(direction, channel)).join(', ') : channelName(direction, null);

const routeLabel = (direction, route) => route.peer || channelName(direction, route.number);
const scSourceLabel = port => port.sources.map(source => source.inputs.length
  ? channelLabel(source.inputs, 'input') : source.label || 'Source inconnue').join(' + ') || channelName('input', null);

function patchLanes(side, direction) {
  const groups = new Map();
  for (const cell of patchDisplayCells(side)) {
    const key = cell.ambiguous ? Symbol() : cell.position;
    if (!groups.has(key)) groups.set(key, { ...cell, routes: [] });
    if (cell.connectionIds.length) groups.get(key).routes.push(cell);
  }
  return [...groups.values()].map(cell => ({ ...cell,
    label: cell.routes.map(route => routeLabel(direction, route)).join(' + ') || channelName(direction, null)
  }));
}

function patchIndicator(chain, row) {
  const entry = document.createElement('button');
  entry.type = 'button';
  entry.className = 'chain-patch';
  const sides = ['input', 'output'].map(direction => patchLanes(row[direction], direction).map(cell => ({
    port: patchPortLabel(cell), compactPort: patchNumber(cell.position), ambiguous: cell.ambiguous,
    compactResource: cell.label.replace(/^(IN|OUT)(?=\d)/, ''), resource: cell.label
  })));
  const labels = sides.map(channels => channels.map(({ port, resource, ambiguous }) => `${port} — ${escapeHtml(resource)}${ambiguous ? ' (position indicative)' : ''}`).join(', '));
  entry.innerHTML = `<span class="patch-indicator-sides">${sides.map((channels, index) =>
    `<span><b>${index ? 'OUT' : 'IN'}</b>${channels.map(({ port, compactPort, compactResource, resource, ambiguous }) => `<span class="patch-indicator-route" title="${escapeHtml(`${port} — ${resource}${ambiguous ? ' (ordre indicatif)' : ''}`)}">
      <span class="routing-full">${port} — ${escapeHtml(resource)}${ambiguous ? '*' : ''}</span><span class="routing-compact">${compactPort}·${escapeHtml(compactResource)}${ambiguous ? '*' : ''}</span></span>`).join('')}
    ${!index ? row.sidechains.map(port =>
      `<span class="patch-indicator-sc">${sidechainName(port.label)}<span class="routing-full"> —</span> ${escapeHtml(scSourceLabel(port))}</span>`).join('') : ''}</span>`).join('')}</span>
    ${sides.some(channels => channels.some(cell => cell.ambiguous)) ? '<small>* Ordre indicatif</small>' : ''}`;
  entry.setAttribute('aria-controls', 'patch-view');
  const scLabels = row.sidechains.map(port => `${sidechainName(port.label)} — ${scSourceLabel(port)}`);
  entry.title = [`IN · ${labels[0]}`, `OUT · ${labels[1]}`, ...scLabels].join(' / ');
  entry.setAttribute('aria-label', `Patch de ${chain.name}. ${entry.title}`);
  entry.onclick = event => {
    event.stopPropagation();
    selectPatchChain(chain.chainId);
    showView('patch');
    const target = $('.patch-chain-row.focused') || $('#return-builder');
    const workspace = $('.patch-workspace');
    const frame = workspace.getBoundingClientRect(), bounds = target.getBoundingClientRect();
    if (bounds.top < frame.top || bounds.bottom > frame.bottom) {
      workspace.scrollTop += bounds.top - frame.top;
    }
    target.focus({ preventScroll: true });
  };
  return entry;
}

function renderChains() {
  if (rack2Workspace) { renderRack2Workspace(); return; }
  const session = controller.activeSession;
  const rows = sessionRows(session, catalogById);
  const dlNumbers = dlGroupNumbers(session?.compensationGroups || []);
  const patch = new Map(patchRows(session).map(row => [row.chain.chainId, row]));
  const list = $('#chain-list');
  syncChainSelection(rows.map(({ chain }) => chain.chainId), `json/${controller.project?.projectId}/${controller.activeSessionId}`);
  thumbnails.clear(list);
  list.replaceChildren();
  $('#add-chain-menu').hidden = !controller.activeSession;
  for (const { chain, plugins, independent } of rows) {
    const row = document.createElement('article');
    row.className = 'chain-row';
    row.dataset.chain = chain.chainId;
    if (CSS.supports('color', chain.color)) row.style.setProperty('--chain-color', chain.color);
    const label = document.createElement('div');
    label.className = 'chain-label';
    const select = document.createElement('button');
    select.type = 'button';
    if (CSS.supports('color', chain.color)) select.style.setProperty('--chain-color', chain.color);
    const scCount = chainSidechainPorts(session.audioGraph, chain).length;
    select.innerHTML = `<strong>${escapeHtml(chain.name)}</strong>
      <small>${escapeHtml(formatLabels[chainAudioFormat(chain)])} · ${scCount} SC</small>
      <small>${escapeHtml(roleLabels[chain.role])}</small>`;
    select.title = `${chain.name} · Glisser pour déplacer · Double-clic pour renommer`;
    startDrag(select, { kind: 'chain', chainId: chain.chainId, label: chain.name });
    select.ondblclick = () => editChainName(select, chain);
    select.onkeydown = event => {
      if (event.key === 'F2') { event.preventDefault(); editChainName(select, chain); }
    };
    contextMenu(label, 'Supprimer la chaîne', () => {
      if (confirm(`Supprimer la chaîne « ${chain.name} » et ses plugins ?`)) {
        resultNotice(controller.removeChain(chain.chainId), 'Chaîne supprimée.');
      }
    });
    label.append(select);
    const dl = document.createElement('select');
    dl.className = 'chain-dl';
    dl.setAttribute('aria-label', `DL de ${chain.name}`);
    dl.append(new Option('Sans DL', ''), ...session.compensationGroups.map(group =>
      new Option(`DL${dlNumbers.get(group.compensationGroupId)}`, group.compensationGroupId)));
    dl.value = chain.compensationGroupId || '';
    row.dataset.dl = dl.value;
    dl.onclick = event => event.stopPropagation();
    dl.onchange = () => resultNotice(controller.updateChainSettings(chain.chainId, { compensationGroupId: dl.value || null }), 'DL mis à jour.');
    function highlight(active) {
      for (const item of $$('.chain-row')) {
        if (dl.value && item.dataset.dl === dl.value) item.classList.toggle('dl-highlight', active);
      }
    }
    dl.onpointerenter = () => highlight(true);
    dl.onpointerleave = () => highlight(false);
    dl.onfocus = () => highlight(true);
    dl.onblur = () => highlight(false);
    const dlBadge = document.createElement('div');
    dlBadge.className = 'chain-dl-badge';
    if (dl.value) {
      const index = dlNumbers.get(dl.value) - 1;
      dlBadge.style.setProperty('--dl-color', chainPalette[index % chainPalette.length][1]);
    }
    dlBadge.append(dl);
    label.append(dlBadge);
    if (list.childElementCount === 0) label.append(bandResize);
    const strip = document.createElement('div');
    strip.className = 'plugin-strip';
    strip.append(...plugins.map(plugin => pluginTile(plugin, chain)), ...independent.map(plugin => pluginTile(plugin, chain, true)));
    if (!strip.childElementCount) strip.textContent = 'Aucun plugin';
    const heading = document.createElement('div');
    heading.className = 'chain-heading';
    heading.append(patchIndicator(chain, patch.get(chain.chainId)), label);
    row.append(heading, strip);
    row.onclick = event => {
      if (event.target.closest('.chain-patch, .plugin-tile, .chain-dl')) return;
      clickChainSelection(chain.chainId, event);
    };
    list.append(row);
  }
  scheduleRoutingHeight();
  if (!rows.length) list.textContent = controller.activeSession ? 'Aucune chaîne' : 'Aucune session';
  renderPresetSelector();
  renderSelection();
}

function renderPresetSelector() {
  const workspace = rack2Workspace;
  const presets = controller.presets.list().filter(preset => !workspace || preset.structureVersion === 2);
  const presetList = $('#preset-list');
  presetList.replaceChildren(new Option(workspace ? 'Appliquer un modèle à la copie…' : 'Insérer un preset…', ''),
    ...presets.map((preset, index) => new Option(preset.name, index)));
  presetList.hidden = !presets.length || (!workspace && !controller.activeSession);
  presetList.onchange = () => {
    const preset = presets[presetList.value];
    if (!preset || rack2Workspace !== workspace) return;
    presetList.value = '';
    if (preset.structureVersion === 2) {
      try { openMultiChainPreset(preset); }
      catch (error) { notify(error.message, true); }
      return;
    }
    const pendingLinks = preset.structure.interfaces.length;
    resultNotice(controller.insertPreset(preset.presetId, preset.revision),
      pendingLinks ? 'Chaîne ajoutée. Ses liaisons externes restent à raccorder.' : 'Chaîne ajoutée depuis le preset.');
  };
}

function addLibraryPlugin(plugin, chainId = undefined, beforeId = null) {
  if (rack2Workspace) {
    openNativeDonorForLibraryProduct(plugin);
    return;
  }
  const targets = chainId === undefined ? chainSelectionIds() : [chainId];
  if (!targets.length) {
    notify('Sélectionnez une chaîne avant d’ajouter un plugin.', true);
    return;
  }
  const variants = existingVariants(controller.project, plugin.id);
  if (variants.length) {
    const dialog = $('#plugin-variant-dialog');
    if (dialog.open) return;
    const form = dialog.querySelector('form');
    const revision = controller.service.history.revisionId;
    const activeSessionId = controller.activeSessionId;
    const service = controller.service;
    $('#plugin-variant-title').textContent = `${plugin.name} · ${targets.length} chaîne(s)`;
    form.elements.variant.replaceChildren(new Option('Variante à résoudre', ''),
      ...variants.map((ref, index) => new Option(`${ref.fallback.name} · ${ref.variantId} · rév. ${ref.revision}`, String(index))));
    form.onsubmit = event => {
      event.preventDefault();
      dialog.close();
      if (service !== controller.service || revision !== service.history.revisionId || activeSessionId !== controller.activeSessionId ||
          (chainId === undefined && JSON.stringify(targets) !== JSON.stringify(chainSelectionIds()))) {
        notify('Le projet ou la sélection a changé. Recommencez l’ajout.', true);
        return;
      }
      insertLibraryPlugin(plugin, targets, beforeId, variants[form.elements.variant.value] || null);
    };
    $('#cancel-plugin-variant').onclick = () => dialog.close();
    dialog.showModal();
    return;
  }
  insertLibraryPlugin(plugin, targets, beforeId, null);
}

function insertLibraryPlugin(plugin, chainIds, beforeId, variantRef) {
  try {
    const result = chainIds.length === 1
      ? controller.insertCatalogPlugin(chainIds[0], plugin, beforeId, variantRef)
      : controller.insertCatalogPluginMany(chainIds, plugin, variantRef);
    if (result.status === 'committed' && chainIds.length === 1) resetChainSelection(chainIds[0]);
    resultNotice(result, result.status === 'committed' && chainIds.length > 1
      ? `${plugin.name} ajouté en fin de ${chainIds.length} chaînes.`
      : variantRef ? `${plugin.name} ajouté.` : `${plugin.name} ajouté · variante à résoudre.`);
  } catch (error) { notify(error.message, true); }
}

const treatmentFilter = $('#plugin-treatment');
const familyFilter = $('#plugin-family');
const familyOptions = navigationFacets([]).treatmentFamily.options;
treatmentFilter.append(...TREATMENT_OPTIONS.map(([value, label]) => new Option(label, value)));

function refreshFamilies() {
  const treatment = treatmentFilter.value;
  const options = familyOptions.filter(([value]) => !treatment || value.startsWith(`${treatment}/`));
  familyFilter.replaceChildren(new Option('Toutes les familles', ''),
    ...options.map(([value, label]) => new Option(treatment ? label.split(' · ')[0] : label, value)));
  familyFilter.disabled = options.length === 0;
}
refreshFamilies();

const pluginDetailsDialog = $('#plugin-details');

function setPluginDetailZoom(button, expanded) {
  pluginDetailsDialog.classList.toggle('image-expanded', expanded);
  button.setAttribute('aria-pressed', String(expanded));
  button.title = expanded ? 'Réduire l’image' : 'Agrandir l’image';
  button.setAttribute('aria-label', button.title);
  pluginDetailsDialog.scrollTop = 0;
}

pluginDetailsDialog.addEventListener('cancel', event => {
  if (!pluginDetailsDialog.classList.contains('image-expanded')) return;
  event.preventDefault();
  setPluginDetailZoom(pluginDetailsDialog.querySelector('.plugin-detail-zoom'), false);
});

$('#plugin-details').addEventListener('click', event => {
  if (event.target !== event.currentTarget) return;
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
    event.currentTarget.close();
  }
});

function renderPluginIncidents(section, pluginId) {
  section.innerHTML = '<h3>Incidents live</h3>';
  let record;
  try { record = readPluginIncidents(storage, pluginId); }
  catch (error) { section.append(error.message); return; }
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  for (const [index, incident] of record.incidents.entries()) {
    const item = document.createElement('p');
    item.textContent = [incident.symptom, incident.context,
      incident.retest === null ? 'À éviter en live' : `Retest confirmé · ${incident.retest}`].join(' · ');
    section.append(item);
    if (incident.retest === null) section.append(incidentForm(index));
  }
  section.append(incidentForm(), status);

  function incidentForm(retestIndex) {
    const recording = retestIndex === undefined;
    const form = document.createElement('form');
    form.innerHTML = (recording ? '<label>Symptôme <input name="symptom" required></label> ' : '') +
      '<label>Hôte, version et conditions <input name="context" required></label> ' +
      `<button type="submit">${recording ? 'Enregistrer l’incident' : 'Confirmer le retest réussi'}</button>`;
    form.onsubmit = event => {
      event.preventDefault();
      try {
        savePluginIncident(storage, pluginId, record.raw, {
          symptom: form.elements.symptom?.value, context: form.elements.context.value, retestIndex
        });
      } catch (error) { status.textContent = error.message; return; }
      renderPluginIncidents(section, pluginId);
      void renderLibrary();
    };
    return form;
  }
}

window.addEventListener('storage', event => {
  if (event.key?.startsWith(PLUGIN_INCIDENT_PREFIX)) void renderLibrary();
});

function pluginNotesForm(pluginId) {
  const section = document.createElement('section');
  section.innerHTML = '<h3>Notes personnelles</h3>';
  let record;
  try { record = readPluginNotes(storage, pluginId); }
  catch (error) { section.append(error.message); return section; }
  const form = document.createElement('form');
  form.innerHTML = '<label>Notes <textarea name="notes" rows="3"></textarea></label> ' +
    '<label>Étiquettes libres <input name="tags"></label> ' +
    '<button type="submit">Enregistrer les notes</button><p role="status"></p>';
  const { notes, tags } = form.elements;
  const status = form.querySelector('[role="status"]');
  notes.value = record.notes;
  tags.value = record.tags;
  form.onsubmit = event => {
    event.preventDefault();
    try {
      savePluginNotes(storage, pluginId, record.raw, { notes: notes.value, tags: tags.value });
      record = readPluginNotes(storage, pluginId);
      status.textContent = 'Notes enregistrées.';
    } catch (error) { status.textContent = error.message; }
  };
  section.append(form);
  return section;
}

function openPluginDetails(plugin, trigger, instanceRows = []) {
  const dialog = pluginDetailsDialog;
  if (dialog.open) return;
  dialog.classList.remove('image-expanded');
  const body = $('#plugin-details-content');
  thumbnails.clear(body);
  $('#plugin-details-title').textContent = plugin.name;
  const { label, detail } = sessionLatency(plugin, controller.activeSession?.audioGraph.sampleRate);
  const facts = [...classifiedTreatments(plugin).flatMap(treatment =>
    [TREATMENT_OPTIONS.find(([id]) => id === treatment.type)?.[1] || treatment.type,
      ...treatmentDetails(plugin, treatment).map(({ label, value, fact }) => `${label} · ${value || factStateLabel(fact)}`)]),
    ...sharedClassificationDetails(plugin).map(({ label, value, fact }) => `${label} · ${value || factStateLabel(fact)}`)];
  const rows = [['Fabricant', plugin.vendor], ['Catégorie', plugin.category], ['Sous-type', plugin.subcategory],
    ['Latence de la session', [label, detail].filter(Boolean).join(' · ')],
    ...[48, 96].map(rate => [`Latence à ${rate} kHz`, sessionLatency(plugin, rate * 1000).label]), ['Plateformes', plugin.platforms?.map(id => PLATFORMS[id]).filter(Boolean).join(', ')],
    ['Statut', CATALOG_STATUSES[plugin.catalogStatus]], ['Caractéristiques', facts.join(' · ')], ...instanceRows];
  body.innerHTML = `<dl>${rows.filter(([, value]) => typeof value === 'string' && value.trim()).map(([key, value]) =>
    `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd>`).join('')}</dl>`;
  const zoom = document.createElement('button');
  zoom.type = 'button';
  zoom.className = 'plugin-detail-zoom';
  zoom.disabled = true;
  const art = thumbnails.create(plugin, { onReady: () => { zoom.disabled = false; } });
  if (art.dataset.thumbnail) {
    setPluginDetailZoom(zoom, false);
    zoom.onclick = () => setPluginDetailZoom(zoom, !dialog.classList.contains('image-expanded'));
    zoom.append(art);
    body.prepend(zoom);
  } else body.prepend(art);
  const summary = plugin.presentation?.kind === 'summary' ? plugin.presentation.text : plugin.description;
  if (typeof summary === 'string' && summary.trim()) {
    const description = document.createElement('p');
    description.textContent = cleanPublisherDescription(summary);
    body.append(description);
  }
  if (/^https?:\/\//i.test(plugin.url || '')) {
    const link = document.createElement('a');
    link.href = plugin.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Fiche constructeur ↗';
    body.append(link);
  }
  if (catalogById.has(plugin.id)) {
    const incidents = document.createElement('section');
    renderPluginIncidents(incidents, plugin.id);
    body.append(incidents, pluginNotesForm(plugin.id));
  }
  dialog.onclose = () => {
    if (trigger.isConnected) trigger.focus();
    else [...$('#library-results').querySelectorAll('[data-plugin-id]')]
      .find(row => row.dataset.pluginId === plugin.id)?.focus();
  };
  dialog.showModal();
}

let personalLibraryContextRevision = 0;
function readLibraryILokDocument() {
  return readExistingILokLibrary().then(document => {
    if (document) createILokLibraryView(null, document);
    return document;
  });
}

function renderPersonalLibraryContext(ilokRead) {
  const revision = ++personalLibraryContextRevision;
  const origin = window.location.origin === 'null' ? 'application locale' : window.location.origin;
  let message;
  if (!catalog) {
    message = catalogError ? 'Collection non vérifiable : catalogue indisponible.' : 'Chargement de la collection…';
  } else if (!storage) {
    message = 'Stockage du navigateur inaccessible. La collection ne peut pas être vérifiée.';
  } else {
    try {
      createILokLibraryView(storage);
      const historical = readCollectionStorage(storage);
      const rightsPresent = Object.values(historical).some(value => Object.keys(value).length);
      const {counts} = projectPersonalLibrary(catalog, storage, personalLibraryState, {
        licenseActive: false, installationPresent: false
      });
      const total = `${counts.total} fiche(s) issues de la collection historique ou du scan, tous filtres confondus.`;
      message = rightsPresent ? `Collection historique chargée. ${total}` :
        `Aucune donnée de collection historique trouvée dans ce contexte. ${total} ` +
        'Si tu attendais ta collection habituelle, vérifie le navigateur, le profil et l’adresse.';
    } catch {
      message = 'Collection illisible dans ce contexte. Vérifie le navigateur, le profil et l’adresse.';
    }
  }
  const description = `${message} Contexte : ${origin}.`;
  const contexts = ['#personal-library-context', '#ilok-csv-collection-context', '#ilok-v1-context'];
  for (const selector of contexts) $(selector).textContent = description;
  if (!catalog || !storage) return;
  void (ilokRead ?? readLibraryILokDocument()).then(document => {
    if (revision !== personalLibraryContextRevision || !document) return;
    const rights = document.ledger.rights;
    const count = rights.length;
    const declaredActive = rights.filter(right => right.status === 'active').length;
    const summary = ` Registre iLok V1 : ${count} droit(s) individuel(s) enregistré(s). ` +
      `${declaredActive} déclaré(s) actif(s) dans les exports. Activation locale non vérifiée. ` +
      'Le filtre Licence active retient les déclarations historiques actives et les droits iLok admissibles.';
    for (const selector of contexts) $(selector).textContent = description + summary;
  }).catch(() => {
    if (revision !== personalLibraryContextRevision) return;
    for (const selector of contexts)
      $(selector).textContent = description + ' Registre iLok V1 indisponible en lecture.';
  });
}

let libraryRenderRevision = 0;
const historicalLicenseLabels = {owned:'possédée', subscription:'abonnement actif', former:'ancienne licence',
  not_owned:'non possédée', trial:'essai', wishlist:'souhait'};
const ilokLicenseLabels = {active:'actif selon l’export', expired:'expiré selon l’export',
  suspended:'suspendu selon l’export', review:'À vérifier'};
async function renderLibrary({ resetScroll = false } = {}) {
  const revision = ++libraryRenderRevision;
  const visible = !$('#plugin-library').hidden;
  const showContext = visible || $('#ilok-csv-preview-dialog').open || $('#ilok-v1-dialog').open;
  const ilokRead = showContext && catalog && storage ? readLibraryILokDocument() : null;
  if (showContext) renderPersonalLibraryContext(ilokRead);
  if (!visible) return;
  const ilokDocument = ilokRead ? await ilokRead.catch(() => null) : null;
  if (revision !== libraryRenderRevision || $('#plugin-library').hidden) return;
  const review = $('#library-review-installations');
  const pending = personalLibraryState.inventory ? personalInstallationSummary(personalLibraryState).pendingCount : 0;
  review.hidden = !pending || !!personalLibraryLoadError;
  if (pending) review.textContent = `Vérifier les observations locales (${pending})`;
  const results = $('#library-results');
  const previousScroll = resetScroll ? 0 : results.scrollTop;
  thumbnails.clear(results);
  results.replaceChildren();
  if (!catalog) {
    results.textContent = catalogError || 'Chargement du catalogue…';
    return;
  }
  // Une seule bibliothèque personnelle : droits existants + observations locales
  // non rapprochées. Le catalogue mondial n'est jamais injecté en bloc.
  let projection;
  try {
    projection = projectPersonalLibrary(catalog, storage, personalLibraryState, {
      licenseActive: $('#library-license-active').checked,
      installationPresent: $('#library-installation-present').checked,
      ilokDocument
    });
  } catch (error) {
    results.textContent = `Bibliothèque personnelle indisponible : ${error.message}`;
    return; // État local invalide : ne pas effacer/reconstruire des droits.
  }
  $('#personal-library-summary').textContent = `${projection.counts.existing} fiche(s) reconnue(s), ` +
    `${projection.counts.observations} observation(s) locale(s) non rapprochée(s) avec les filtres actuels.`;
  const filtered = projection.rows.filter(({plugin}) => filterCatalog([plugin], {
    query: $('#plugin-search').value, treatment: treatmentFilter.value, family: familyFilter.value
  }).length > 0);
  const entries = filtered.map(({plugin}) => plugin);
  const byId = new Map(filtered.map(row=>[row.plugin.id,row]));
  if (!entries.length) results.textContent = 'Aucun résultat avec ces critères. Désactive un filtre pour voir les autres fiches et observations conservées.';
  const rate = rack2Workspace ? null : controller.activeSession?.audioGraph.sampleRate;
  const rateKHz = Number.isFinite(rate) && rate > 0 ? rate / 1000 : null;
  const sortOptions = basicSortOptions(entries, rateKHz);
  if (!sortOptions.some(([key]) => key === librarySortPreference)) librarySortPreference = 'name';
  librarySort.replaceChildren(...sortOptions.map(([key, label]) => new Option(label, key)));
  librarySort.value = librarySortPreference;
  const ranked = rankResults(entries, librarySortPreference, 1, null, undefined, rateKHz);
  const installationByProduct = personalInstallationEvidenceIndex(personalLibraryState);
  for (const { plugin } of ranked.slice(0, libraryLimit)) {
    const personal = byId.get(plugin.id);
    const localOnly = personal.source === 'observation';
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'catalog-entry';
    row.dataset.pluginId = plugin.id;
    const identity = document.createElement('span');
    identity.className = 'catalog-identity';
    const name = document.createElement('strong');
    name.textContent = plugin.name;
    const vendor = document.createElement('small');
    vendor.textContent = plugin.vendor;
    const latency = document.createElement('small');
    const { label, detail } = sessionLatency(plugin, rate);
    latency.className = 'catalog-latency';
    latency.textContent = label;
    latency.title = detail;
    identity.append(name, vendor, latency);
    if (!localOnly) {
      try {
        if (readPluginIncidents(storage, plugin.id).incidents.some(incident => incident.retest === null)) {
          const warning = document.createElement('small');
          warning.className = 'catalog-installation';
          warning.textContent = 'À éviter en live';
          identity.append(warning);
        }
      } catch { /* L’historique illisible est signalé dans la fiche. */ }
    }
    const licenseLabels = [];
    if (historicalLicenseLabels[personal.licenseStatus])
      licenseLabels.push(`Collection historique · ${historicalLicenseLabels[personal.licenseStatus]}`);
    if (personal.ilokStatuses?.length)
      licenseLabels.push(`iLok V1 · ${personal.ilokStatuses.map(status => ilokLicenseLabels[status]).join(' / ')} · activation locale non vérifiée`);
    if (personal.licenseDisagreement) licenseLabels.push('Déclarations divergentes entre les sources');
    for (const label of licenseLabels) {
      const note = document.createElement('small');
      note.className = 'catalog-installation';
      note.textContent = label;
      identity.append(note);
    }
    // BIB-02 : indication documentaire fondée uniquement sur une liaison
    // confirmée par l'utilisateur. Jamais une licence ni une recette d'insertion.
    const installation = installationByProduct.get(plugin.id) || {status:'inconnu'};
    const observedLabel = installation.status === 'au-observe' ? 'Déclaration AU liée · présente' :
      installation.status === 'bundle-vst3-observe' ? 'Bundle VST3 lié · présent' :
      installation.status === 'non-observe-au-dernier-scan' ? 'Association historique · non observée' :
      installation.status === 'non-concluant' ? 'Association historique · scan non concluant' : null;
    if (observedLabel) {
      const note=document.createElement('small');
      note.className='catalog-installation';
      note.textContent=observedLabel;
      note.title='Rapprochement manuel de présence uniquement · licence et compatibilité LiveProfessor non vérifiées.';
      identity.append(note);
    }
    if (localOnly) {
      const marker = document.createElement('small');
      marker.className = 'catalog-installation';
      marker.textContent = `${personal.installationFormat} · observation locale à identifier`;
      identity.append(marker);
      const art = document.createElement('span');
      art.className = 'plugin-art local-observation-art';
      art.textContent = personal.installationFormat;
      row.classList.add('local-observation');
      row.title = 'Fiche minimale issue du scan. Aucune identité de produit, licence ou insertion confirmée.';
      row.append(art,identity);
      row.onclick = () => notify('Observation à rapprocher explicitement dans ⋯ → Installations locales AU/VST3… ; insertion non disponible.');
    } else {
      row.title = [plugin.name, plugin.vendor, label, detail, rack2Workspace
        ? 'Double-clic : prévisualiser une insertion AU vérifiée'
        : 'Double-clic pour ajouter dans le projet JSON'].filter(Boolean).join(' · ');
      const art = thumbnails.create(plugin);
      art.title = 'Consulter la fiche technique';
      row.append(art, identity);
      if (!rack2Workspace) startDrag(row, { kind: 'catalog', plugin, label: plugin.name });
      let pendingDetails;
      art.onclick = () => {
        clearTimeout(pendingDetails);
        pendingDetails = setTimeout(() => {
          if (row.isConnected) openPluginDetails(plugin, row);
        }, 280);
      };
      row.addEventListener('dragstart', () => clearTimeout(pendingDetails));
      row.ondblclick = () => {
        clearTimeout(pendingDetails);
        addLibraryPlugin(plugin);
      };
      row.onkeydown = event => {
        if (event.repeat || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        if (event.key === ' ' || event.shiftKey) openPluginDetails(plugin, row);
        else addLibraryPlugin(plugin);
      };
    }
    results.append(row);
  }
  if (entries.length > libraryLimit) {
    const more = document.createElement('button');
    more.textContent = 'Afficher la suite';
    more.onclick = () => { libraryLimit += 40; renderLibrary(); };
    results.append(more);
  }
  results.scrollTop = previousScroll;
}

function bindResize(handle, { property, initial, min, max, direction = 1, onResizeEnd }) {
  let width = initial;
  function resize(value) {
    width = Math.min(max, Math.max(min, value));
    editor.style.setProperty(property, `${width}px`);
    handle.setAttribute('aria-valuenow', width);
  }
  handle.setAttribute('aria-valuemin', min);
  handle.setAttribute('aria-valuemax', max);
  resize(initial);
  handle.onpointerdown = event => {
    if (event.button !== 0) return;
    handle.setPointerCapture(event.pointerId);
    const start = event.clientX, original = width;
    handle.onpointermove = move => resize(original + direction * (move.clientX - start));
    handle.onlostpointercapture = () => {
      handle.onpointermove = null;
      if (width !== original) onResizeEnd?.(width);
    };
  };
  handle.onkeydown = event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    resize(width + direction * (event.key === 'ArrowLeft' ? -10 : 10));
    onResizeEnd?.(width);
  };
  handle.onclick = event => event.stopPropagation();
}

const bandResize = document.createElement('div');
bandResize.className = 'resize-handle right-edge';
bandResize.tabIndex = 0;
bandResize.setAttribute('role', 'separator');
bandResize.setAttribute('aria-orientation', 'vertical');
bandResize.setAttribute('aria-label', 'Largeur des bandeaux');
bindResize(bandResize, { property: '--chain-label', initial: 100, min: 72, max: 250 });
for (const [id, preferences] of Object.entries(panelPreferences)) {
  const { width: initial, min, max, direction } = preferences;
  bindResize($(`[data-resize=${id}]`), { property: `--${id}-width`, initial, min, max, direction,
    onResizeEnd(width) {
      preferences.width = width;
      preferences.explicitWidth = true;
      rememberPanels();
    }
  });
}

function assignmentsByResource(session) {
  const result = new Map();
  for (const assignment of session?.patchAssignments || []) for (const ref of assignment.resourceRefs) result.set(ref, assignment);
  return result;
}

function patchSide(side, direction) {
  const { portId, connectionIds, externalLayout } = side;
  const cells = patchLanes(side, direction);
  return `<div class="patch-slots" data-port-id="${escapeHtml(portId)}" data-direction="${direction}" data-external-layout="${externalLayout}">
    ${cells.map(cell => `<button type="button" class="patch-slot" data-slot="${cell.position}"
      data-lane="${cell.lane ?? ''}" data-channel="${cell.number ?? ''}" data-ambiguous="${cell.ambiguous}"
      data-routes="${escapeHtml(JSON.stringify(cell.routes))}" data-local-lane="${cell.localLane ?? cell.lane ?? cell.position}">
      <strong>${patchPortLabel(cell)}</strong><span>${escapeHtml(cell.label)}</span>
    </button>`).join('')}
    ${cells.some(cell => cell.ambiguous) ? '<small title="Les numéros IN/OUT sont connus, mais le projet ne précise pas explicitement quel canal est gauche ou droit.">* L/R supposés</small>' : ''}
    ${connectionIds.length > 1 ? `<small>${connectionIds.length} liaisons</small>` : ''}
  </div>`;
}

function patchSidechains(sidechains) {
  if (!sidechains.length) return '';
  return `<div class="patch-sidechains" data-direction="sidechain"><small>Sidechain</small>
    ${sidechains.map(({ portId, label, sources }) => `<button type="button" class="patch-slot" data-port-id="${escapeHtml(portId)}"
      data-local-lane="1" data-routes="${escapeHtml(JSON.stringify(sources.flatMap(source => (source.inputs.length
        ? source.inputs.map(number => ({ number }))
        : [...new Set(source.channelMap?.map(pair => pair.sourceChannel) || [null])]
          .map(peerLane => ({ number: null, peer: source.label, peerLane }))
      ).map(route => ({ ...route, connectionIds: [source.connectionId], ambiguous: !source.channelMap })))))}">
      <strong>${sidechainName(label)}</strong><span>${sources.length ? '← ' : ''}${escapeHtml(scSourceLabel({ sources }))}</span>
    </button>`).join('')}
  </div>`;
}

const patchPortLabels = { send: 'Départ', return: 'Retour', sidechain: 'Sidechain', auxiliary: 'Auxiliaire' };

function patchDetail({ connection, source, destination, internal, inputs, outputs }) {
  const session = controller.activeSession;
  const endpoint = ({ node, port }) => [session.chains.find(chain => port && [
    chain.mainPath.inputBoundaryPortRef, chain.mainPath.outputBoundaryPortRef
  ].includes(port.portId))?.name || node?.label || node?.nodeId, port?.label || patchPortLabels[port?.role]]
    .filter(Boolean).join(' · ');
  const roles = [patchPortLabels[source.port?.role], patchPortLabels[destination.port?.role]].filter(Boolean);
  if (internal) roles.unshift('Interne');
  if (connection.routingRole === 'sidechain') roles.unshift('Sidechain');
  else if (connection.routingRole === 'secondary') roles.push('Secondaire');
  else if (connection.routingRole === 'auxiliary') roles.push('Auxiliaire');
  if (roles.length === 0) roles.push(connection.routingRole === 'main' ? 'Principale' : 'Type non précisé');
  const virtual = [inputs.length && channelLabel(inputs, 'input'), outputs.length && channelLabel(outputs, 'output')].filter(Boolean);
  const status = connection.enabledState === 'disabled' ? ' · Désactivée' : '';
  return `<li data-connection-id="${escapeHtml(connection.connectionId)}">
    <strong>${[...new Set(roles)].join(' · ')}</strong>
    <span>${escapeHtml(endpoint(source))} → ${escapeHtml(endpoint(destination))}${virtual.length ? ` · ${virtual.join(' / ')}` : ''}${status}</span>
  </li>`;
}

const patchEditDialog = $('#patch-edit-dialog');
const patchEditForm = patchEditDialog.querySelector('form');
let patchEdit;
const resourceStates = { free: 'Libre', used: 'Utilisée', reserved: 'Réservée', locked: 'Verrouillée', unavailable: 'Indisponible' };

function openPatchEditor(chain, button) {
  patchEditForm.elements.choice.disabled = false;
  patchEditDialog.querySelector('button[type="submit"]').disabled = false;
  const session = controller.activeSession;
  const holder = button.closest('[data-direction]');
  const direction = holder.dataset.direction;
  const portId = button.dataset.portId || holder.dataset.portId;
  const routes = JSON.parse(button.dataset.routes);
  const ambiguous = button.dataset.ambiguous === 'true';
  const options = patchEditForm.elements.choice;
  options.replaceChildren(new Option('Choisir une action…', ''));
  const choices = new Map();
  function add(group, label, choice, target = {}, disabled = false) {
    const value = String(choices.size + 1);
    const option = new Option(label, value);
    option.disabled = disabled;
    group.append(option);
    choices.set(value, { choice, target });
  }
  const virtualDirection = direction === 'output' ? 'output' : 'input';
  const removals = document.createElement('optgroup');
  removals.label = 'Connexions existantes';
  for (const route of routes) for (const id of route.connectionIds) {
    const edge = session.audioGraph.connections.find(item => item.connectionId === id);
    const locked = edge?.hostBindingRef || session.patchAssignments?.some(assignment =>
      assignment.assignmentId === edge?.originAssignmentId && (assignment.locked || assignment.purpose === 'music'));
    const label = routeLabel(virtualDirection, route) + (route.peerLane ? ` · canal ${route.peerLane}` : '');
    add(removals, `Retirer ${label}`, null, { connectionIds: [id], channel: route.number,
      lane: route.lane ?? null, peerLane: route.peerLane, externalLayout: holder.dataset.externalLayout === 'true' },
    Boolean(locked || route.ambiguous));
  }
  if (removals.children.length) options.append(removals);
  const resources = document.createElement('optgroup');
  resources.label = 'Ajouter une ressource virtuelle';
  for (const item of virtualPatchOptions(session, virtualDirection)) {
    const sources = virtualDirection === 'output' ? session.chains.filter(chain => item.edges.some(edge =>
      edge.sourcePortId === chain.mainPath.outputBoundaryPortRef)).map(chain => chain.name) : [];
    add(resources, `${channelName(virtualDirection, item.channelNumber)} · ${resourceStates[item.status]}${sources.length ? ` · ${sources.join(' + ')}` : ''}`,
      { kind: 'virtual', id: item.resourceId }, {}, !['free', 'used'].includes(item.status));
  }
  options.append(resources);
  const peers = document.createElement('optgroup');
  peers.label = direction === 'output' ? 'Ajouter une destination' : 'Ajouter une source';
  for (const source of session.chains) {
    if (source.chainId === chain.chainId) continue;
    const peerId = direction === 'output' ? source.mainPath.inputBoundaryPortRef : source.mainPath.outputBoundaryPortRef;
    const port = session.audioGraph.ports.find(value => value.portId === peerId);
    if (!port || port.mediaType !== 'audio' || !port.channelCount) continue;
    for (let lane = 1; lane <= port.channelCount; lane++) {
      const label = port.channelCount === 1 ? source.name : `${source.name} · ${port.channelCount === 2 ? (lane === 1 ? 'L' : 'R') : lane}`;
      add(peers, label, { kind: 'chain', id: source.chainId, lane });
    }
  }
  if (peers.children.length) options.append(peers);
  patchEdit = { chainId: chain.chainId, service: controller.service, sessionId: session.sessionId,
    revision: controller.service.history.revisionId, choices, target: {
      direction, portId, lane: Number(button.dataset.localLane) || 1, connectionIds: []
    } };
  const portLabel = button.querySelector('strong').textContent;
  $('#patch-edit-title').textContent = `${chain.name} · ${direction === 'sidechain' ? portLabel : `${virtualDirection === 'input' ? 'IN' : 'OUT'} ${portLabel}`}`;
  $('#patch-edit-note').textContent = ambiguous ? 'La correspondance technique de la liaison existante est inconnue. Son retrait individuel est protégé.' :
    'Les nouvelles connexions s’ajoutent aux connexions existantes.';
  patchEditDialog.showModal();
}
$('#cancel-patch-edit').onclick = () => patchEditDialog.close();
patchEditForm.onsubmit = event => {
  event.preventDefault();
  if (rack2Workspace) return;
  const { chainId, target, choices, service, sessionId, revision } = patchEdit;
  if (controller.service !== service || controller.activeSessionId !== sessionId || service.history.revisionId !== revision) {
    patchEditDialog.close();
    notify('Le projet a changé. Rouvrez le sélecteur.', true);
    return;
  }
  const action = choices.get(patchEditForm.elements.choice.value);
  if (!action || patchEditForm.elements.choice.selectedOptions[0]?.disabled) return;
  if (!action.choice && !confirm('Retirer cette liaison ?')) return;
  const result = controller.editPatch(chainId, { ...target, ...action.target, confirmed: true }, action.choice);
  if (result.status === 'committed') {
    patchEditDialog.close();
    resultNotice(result, 'Patch mis à jour.');
  } else $('#patch-edit-note').textContent = result.diagnostics?.[0]?.message || 'Affectation refusée.';
};

function selectPatchChain(chainId) {
  if (rack2Workspace) {
    resetChainSelection(chainId);
    patchFocus = { sessionId: 'rack2', chainId };
    renderNativeSelection();
    return;
  }
  const changed = selectedChainId !== chainId;
  resetChainSelection(chainId);
  patchFocus = { sessionId: controller.activeSessionId, chainId };
  if (changed) renderSelection();
}

const patchInfo = $('#patch-info');
$('#close-patch-info').onclick = () => patchInfo.close();
function showPatchInfo(chain, details, independent) {
  $('#patch-info-title').textContent = `Connexions de ${chain.name}`;
  $('#patch-info-content').innerHTML = `
    ${!details.length && !independent.length ? '<p>Aucune connexion avancée.</p>' : ''}
    ${details.length ? `<ul>${details.map(patchDetail).join('')}</ul>` : ''}
    ${independent.length ? `<div class="patch-independent"><strong>Plugins indépendants</strong>
      <ul>${independent.map(instance => `<li>${escapeHtml(instance.displayName || instance.catalogRef.fallback.name)}</li>`).join('')}</ul>
    </div>` : ''}`;
  patchInfo.showModal();
}

function showNativePatchInfo(chain) {
  const names = new Map(rack2Workspace.chains.map(item => [item.id, item.name]));
  const label = id => id === '0100000000000000' ? 'Entrées virtuelles' :
    id === NATIVE_OUTPUT ? 'Sorties virtuelles' : names.get(id) || 'Nœud inconnu';
  const edges = rack2Workspace.connections.filter(edge =>
    edge.toId === chain.chainId || edge.fromId === chain.chainId);
  $('#patch-info-title').textContent = `Connexions de ${chain.name}`;
  const content = $('#patch-info-content');
  content.replaceChildren();
  for (const edge of edges) {
    const line = document.createElement('p');
    line.textContent = `${label(edge.fromId)} ${edge.fromChannel} → ${label(edge.toId)} ${edge.toChannel}`;
    content.append(line);
  }
  if (!edges.length) content.textContent = 'Aucune liaison existante.';
  patchInfo.showModal();
}
let nativePatchBatch = null;
function currentNativePatchBatch() {
  return nativePatchBatch?.workspace === rack2Workspace ? nativePatchBatch : null;
}
function nativePatchConnections() {
  return currentNativePatchBatch()?.plan?.connections ?? rack2Workspace.connections;
}
function renderNativePatchBatchControls() {
  const batch = currentNativePatchBatch();
  const start = $('#native-patch-batch-start');
  start.hidden = true;
  start.disabled = !rack2Workspace?.emptyHardwarePatchTargets.length;
  $('#native-patch-batch-apply').hidden = !batch;
  $('#native-patch-batch-apply').disabled = !batch?.plan;
  $('#native-patch-batch-cancel').hidden = !batch;
  const status = $('#native-patch-batch-status');
  status.hidden = !batch;
  status.textContent = batch?.firstPatch ?
    `${batch.edits.size}/2 · Choisissez l’entrée 1 et la sortie 1.` :
    batch ? `${batch.edits.size} raccordement(s) préparé(s). Choisissez les entrées et sorties.` : '';
}
function assertNativePatchBatchCurrent(batch) {
  const current = batch.workspace.toRack2Copy();
  if (current.length !== batch.baseline.length || current.some((byte,index) => byte !== batch.baseline[index]))
    throw new Error('La session a changé. Annulez et recommencez le Patch.');
}
function stageNativePatchLane(batch, chainId, direction, lane, channel) {
  assertNativePatchBatchCurrent(batch);
  const key = `${chainId}/${direction}/${lane}`;
  const edits = new Map(batch.edits);
  if (channel === null || edits.get(key)?.channel === channel) edits.delete(key);
  else edits.set(key, {chainId,direction,lane,channel});
  if (batch.firstPatch && [...edits.values()].some(edit => edit.channel !== 1))
    throw new Error('Le premier Patch mono exige le canal virtuel 1 en entrée et en sortie.');
  const ready = batch.firstPatch ? edits.size === 2 : edits.size > 0;
  batch.plan = ready ? batch.workspace.previewEmptyInsertHardwarePatch([...edits.values()]) : null;
  batch.edits = edits;
}
$('#native-patch-batch-start').onclick = () => {
  if (!rack2Workspace || currentNativePatchBatch()) return;
  try {
    nativePatchBatch = {workspace:rack2Workspace, baseline:rack2Workspace.toRack2Copy(),
      firstPatch:rack2Workspace.summary.totalConnections === 0,
      eligible:new Set(rack2Workspace.emptyHardwarePatchTargets.map(chain => chain.id)), edits:new Map(), plan:null};
    renderPatch();
  } catch (error) { notify(error.message, true); }
};
$('#native-patch-batch-cancel').onclick = () => { nativePatchBatch = null; renderPatch(); };
$('#native-patch-batch-apply').onclick = () => {
  const batch = currentNativePatchBatch();
  if (!batch?.plan) return;
  nativeApplyChange(() => {
    assertNativePatchBatchCurrent(batch);
    batch.plan.apply();
    nativePatchBatch = null;
    notify('Patch appliqué à la copie.');
  });
};

function openNativePatchEditor(chain, button) {
  const direction = button.closest('[data-direction]')?.dataset.direction;
  const lane = Number(button.dataset.localLane);
  const currentChain = rack2Workspace.chains.find(item => item.id === chain.chainId);
  const batch = currentNativePatchBatch();
  const otherChains = batch ? [] : rack2Workspace.chains.filter(item => item.id !== chain.chainId);
  const maxLane = direction === 'input' ? currentChain?.inputCount : currentChain?.outputCount;
  const total = direction === 'input' ? rack2Workspace.summary.inputCount : rack2Workspace.summary.outputCount;
  const hardwareId = direction === 'input' ? NATIVE_INPUT : NATIVE_OUTPUT;
  const connections = nativePatchConnections();
  const laneEdges = connections.filter(edge => direction === 'input'
    ? edge.toId === chain.chainId && edge.toChannel === lane
    : edge.fromId === chain.chainId && edge.fromChannel === lane);
  const peers = new Map(rack2Workspace.chains.map(item => [item.id, item]));
  const unknown = laneEdges.some(edge => {
    const id = direction === 'input' ? edge.fromId : edge.toId;
    return id !== hardwareId && !peers.has(id);
  });
  const reserved = direction === 'output' && total >= 32 &&
    laneEdges.some(edge => edge.toId === NATIVE_OUTPUT && [31, 32].includes(edge.toChannel));
  const editable = ['input', 'output'].includes(direction) &&
    Number.isSafeInteger(lane) && lane >= 1 && lane <= maxLane && !unknown && !reserved &&
    (!batch || batch.eligible.has(chain.chainId));
  const token = (id, channel) => `${id}:${channel}`;
  let selected = new Set(laneEdges.map(edge => direction === 'input'
    ? token(edge.fromId, edge.fromChannel) : token(edge.toId, edge.toChannel)));
  const staged = batch?.edits.get(`${chain.chainId}/${direction}/${lane}`);
  if (batch?.firstPatch && staged) selected.add(token(hardwareId, staged.channel));
  const options = [];
  for (let channel = 1; channel <= (batch?.firstPatch ? Math.min(1, total) : total); channel++) {
    options.push({ id: hardwareId, channel,
      label: `${direction === 'input' ? 'IN' : 'OUT'}${String(channel).padStart(2, '0')}`,
      group: 'hardware' });
  }
  for (const peer of otherChains) {
    const count = direction === 'input' ? peer.outputCount : peer.inputCount;
    for (let channel = 1; channel <= count; channel++) {
      const port = `${direction === 'input' ? 'OUT' : 'IN'}${String(channel).padStart(2, '0')}`;
      options.push({ id: peer.id, channel, group: 'chain', peerName: peer.name, port,
        label: `${peer.name} ${port}` });
    }
  }

  const select = patchEditForm.elements.choice;
  const resourceLabel = select.closest('label');
  const submit = patchEditForm.querySelector('button[type="submit"]');
  const oldLabelDisplay = resourceLabel.style.display;
  const oldSubmitDisplay = submit.style.display;
  resourceLabel.style.display = 'none';
  submit.style.display = 'none';
  const picker = document.createElement('div');
  picker.className = 'rack2-native-channel-picker';
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', 'Sources et destinations du Patch natif');
  resourceLabel.after(picker);
  // Immediate apply: closing is never an undo.
  const closeButton = $('#cancel-patch-edit');
  const formerCloseText = closeButton.textContent;
  closeButton.textContent = 'Fermer';
  const onNativeBackdropClick = event => {
    if (event.target !== patchEditDialog) return;
    const { left, right, top, bottom } = patchEditDialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right ||
        event.clientY < top || event.clientY > bottom) patchEditDialog.close();
  };
  patchEditDialog.addEventListener('click', onNativeBackdropClick);
  patchEditDialog.addEventListener('close', () => {
    patchEditDialog.removeEventListener('click', onNativeBackdropClick);
    closeButton.textContent = formerCloseText;
    picker.remove();
    resourceLabel.style.display = oldLabelDisplay;
    submit.style.display = oldSubmitDisplay;
  }, { once: true });
  patchEdit = { nativeWorkspace: rack2Workspace, nativeChoices: new Map(),
    signature: JSON.stringify(connections) };
  $('#patch-edit-title').textContent =
    `${chain.name} · ${direction === 'input' ? 'IN' : 'OUT'} ${String(lane).padStart(2, '0')}`;
  const note = $('#patch-edit-note');
  note.textContent = batch && editable ? 'Choisissez une liaison pour cette voie, puis confirmez le Patch.' : editable
    ? 'Clic : remplacer ou retirer. Maj / Cmd / Ctrl + clic : cumuler. Fond clair : canal utilisé ailleurs.'
    : 'Lecture seule : liaison inconnue, sortie reservee ou port non reconnu.';

  function paint() {
    picker.replaceChildren();
    for (const option of options) {
      if (option.group === 'hardware' && option.channel === 1 ||
          option.group === 'chain' && options.findIndex(o => o.group === 'chain') === options.indexOf(option)) {
        const caption = document.createElement('div');
        caption.className = 'rack2-native-channel-heading';
        caption.textContent = option.group === 'hardware'
          ? (direction === 'input' ? 'Entrees materielles' : 'Sorties materielles')
          : (direction === 'input' ? 'Sorties des autres chaines' : 'Entrees des autres chaines');
        picker.append(caption);
      }
      const key = token(option.id, option.channel);
      const control = document.createElement('button');
      control.type = 'button';
      control.className = 'rack2-native-channel-choice';
      if (option.group === 'chain') {
        control.classList.add('rack2-native-chain-choice');
        control.append(nativeText('span', 'rack2-native-peer-name', option.peerName),
          nativeText('span', 'rack2-native-peer-port', option.port));
      } else control.textContent = option.label;
      const usedElsewhere = nativeChoiceUsedElsewhere({ direction, chainId: chain.chainId,
        lane, resourceId: option.id, channel: option.channel,
        connections: rack2Workspace.connections, chains: rack2Workspace.chains });
      control.classList.toggle('rack2-native-choice-used', usedElsewhere);
      control.title = option.label + (usedElsewhere ? ' · déjà utilisé ailleurs' : '');
      control.setAttribute('aria-pressed', selected.has(key) ? 'true' : 'false');
      control.setAttribute('aria-label', `${option.label} ${selected.has(key) ? 'connecté' : 'non connecté'}${usedElsewhere ? ', utilisé ailleurs' : ''}`);
      const unavailable = direction === 'output' && option.id === NATIVE_OUTPUT &&
        total >= 32 && [31, 32].includes(option.channel);
      control.disabled = !editable || unavailable;
      if (unavailable) control.title = 'Reserve a la musique';
      control.onclick = event => {
        if (patchEdit?.nativeWorkspace !== rack2Workspace ||
            JSON.stringify(nativePatchConnections()) !== patchEdit.signature) {
          patchEditDialog.close();
          notify('Le Patch a change. Rouvrez le selecteur.', true);
          return;
        }
        if (batch) {
          try {
            stageNativePatchLane(batch, chain.chainId, direction, lane, option.channel);
            patchEditDialog.close();
            renderPatch();
          } catch (error) { note.textContent = error.message; }
          return;
        }
        const additive = event.shiftKey || event.metaKey || event.ctrlKey;
        const next = new Set(selected);
        if (next.has(key)) next.delete(key);
        else if (additive) next.add(key);
        else { next.clear(); next.add(key); }
        const choices = [...next].map(value => {
          const index = value.lastIndexOf(':');
          return { id: value.slice(0, index), channel: Number(value.slice(index + 1)) };
        });
        try {
          // Keep the validated hardware engine path in strictly hardware-only cases.
          if (choices.every(item => item.id === hardwareId) &&
              [...selected].every(value => value.startsWith(`${hardwareId}:`))) {
            const hardwareNext = nativeHardwareSelectionAfterClick(
              [...selected].map(value => Number(value.slice(value.lastIndexOf(':') + 1))), option.channel, additive);
            if (option.id === hardwareId)
              rack2Workspace.setHardwareLaneConnections(chain.chainId, direction, lane, hardwareNext);
            else rack2Workspace.setNativeLaneConnections(chain.chainId, direction, lane, choices);
          } else {
            rack2Workspace.setNativeLaneConnections(chain.chainId, direction, lane, choices);
          }
          selected = next;
          patchEdit.signature = JSON.stringify(rack2Workspace.connections);
          renderRack2Workspace();
          note.textContent = next.size ? `${next.size} connexion(s) selectionnee(s).` : 'Routage vide.';
          paint();
          if (!additive) patchEditDialog.close();
        } catch (error) { note.textContent = error.message; }
      };
      picker.append(control);
    }
  }
  paint();
  patchEditDialog.showModal();
}
/** UX-09: Option + clic sur un canal natif = retrait de ce canal uniquement.
 * Aucun dialogue; les ressources inconnues / réservées restent en lecture seule.
 */
function handleNativePatchSlotClick(chain, button, event) {
  if (!event.altKey) {
    if (!currentNativePatchBatch() && rack2Workspace?.emptyHardwarePatchTargets.some(item => item.id === chain.chainId)) {
      nativePatchBatch = {workspace:rack2Workspace, baseline:rack2Workspace.toRack2Copy(),
        firstPatch:rack2Workspace.summary.totalConnections === 0,
        eligible:new Set(rack2Workspace.emptyHardwarePatchTargets.map(item => item.id)), edits:new Map(), plan:null};
      renderNativePatchBatchControls();
    }
    openNativePatchEditor(chain, button);
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  if (!rack2Workspace) return;
  const direction = button.closest('[data-direction]')?.dataset.direction;
  const lane = Number(button.dataset.localLane);
  const batch = currentNativePatchBatch();
  if (batch) {
    try { stageNativePatchLane(batch, chain.chainId, direction, lane, null); renderPatch(); }
    catch (error) { notify(error.message, true); }
    return;
  }
  const plan = nativeLaneResetStatus({ chainId: chain.chainId, direction, lane,
    chains: rack2Workspace.chains, connections: rack2Workspace.connections,
    outputCount: rack2Workspace.summary.outputCount });
  if (!plan.ok) { notify(plan.reason, true); return; }
  if (!plan.hasConnections) return;
  nativeApplyChange(() => rack2Workspace.setNativeLaneConnections(chain.chainId, direction, lane, []));
}
function bindNativePatchSlots(root, chain) {
  for (const button of root.querySelectorAll('.patch-slot')) {
    button.title = 'Clic : choisir le routage · Option + clic : vider ce canal';
    button.onclick = event => handleNativePatchSlotClick(chain, button, event);
  }
}
function renderNativePatchGrids() {
  const chains = rack2Workspace.chains;
  const summary = rack2Workspace.summary;
  const rows = rack2QuickPatchRows(chains, rack2Workspace.connections);
  for (const direction of ['input', 'output']) {
    const byChannel = new Map();
    for (const row of rows) {
      for (const cell of row[direction].cells) {
        if (cell.number === null) continue;
        if (!byChannel.has(cell.number)) byChannel.set(cell.number, []);
        byChannel.get(cell.number).push(row.chain.name);
      }
    }
    const selected = rows.find(row => row.chain.chainId === selectedChainId);
    const active = new Set((selected?.[direction].cells || []).map(cell => cell.number).filter(n => n !== null));
    const count = direction === 'input' ? summary.inputCount : summary.outputCount;
    $(`#${direction}-grid`).innerHTML = Array.from({ length: count }, (_, index) => {
      const number = index + 1, owners = byChannel.get(number);
      return `<div class="channel ${owners ? 'assigned' : ''} ${active.has(number) ? 'patch-channel-focus' : ''}"><strong>${channelName(direction, number)}</strong><br>${escapeHtml(owners?.join(', ') || 'Libre')}</div>`;
    }).join('');
  }
}
function renderPatchTable(session, focus) {
  const table = $('.patch-table');
  for (const body of [...table.tBodies]) body.remove();
  const rows = rack2Workspace ? rack2QuickPatchRows(rack2Workspace.chains, nativePatchConnections()) : patchRows(session);
  if (!rows.length) {
    table.insertAdjacentHTML('beforeend', '<tbody><tr><td colspan="3">Aucune chaîne dans cette session.</td></tr></tbody>');
    return;
  }
  for (const { chain, input, output, sidechains, details, independent } of rows) {
    const body = table.createTBody();
    body.dataset.chainId = chain.chainId;
    if (CSS.supports('color', chain.color)) body.style.setProperty('--patch-chain-color', chain.color);
    const selected = focus?.chainId === chain.chainId;
    body.innerHTML = `<tr tabindex="-1" class="patch-chain-row${selected ? ' focused' : ''}">
      <td>${patchSide(input, 'input')}${patchSidechains(sidechains)}</td>
      <th scope="row" class="patch-chain-info">
        <button type="button" class="patch-chain-select" aria-pressed="${selected}">${escapeHtml(chain.name)}</button>
        <small>${escapeHtml(rack2Workspace ? 'LiveProfessor' : roleLabels[chain.role])} · ${escapeHtml(formatLabels[chainAudioFormat(chain)])}</small>
        <button type="button" class="patch-info-button" aria-label="Informations techniques de ${escapeHtml(chain.name)}" title="Informations techniques">ⓘ</button>
      </th>
      <td>${patchSide(output, 'output')}</td>
    </tr>`;
    if (rack2Workspace) bindNativePatchSlots(body, chain);
    else for (const button of body.querySelectorAll('.patch-slot'))
      button.onclick = () => openPatchEditor(chain, button);
    body.querySelector('.patch-info-button').onclick = event => {
      event.stopPropagation();
      if (rack2Workspace) showNativePatchInfo(chain);
      else showPatchInfo(chain, details, independent);
    };
    // Run before the slot or info button opens its dialog without replacing the event target.
    body.querySelector('.patch-chain-row').addEventListener('click', () => {
      if (rack2Workspace) {
        if (selectedChainId !== chain.chainId) {
          selectedChainId = chain.chainId;
          renderNativeSelection();
          renderPatch({ preserveRows: true });
        }
        return;
      }
      if (patchFocus?.sessionId === session.sessionId && patchFocus.chainId === chain.chainId &&
        selectedChainId === chain.chainId) return;
      selectPatchChain(chain.chainId);
      renderPatch({ preserveRows: true });
    }, { capture: true });
  }
}

function renderPatch({ preserveRows = false } = {}) {
  renderNativePatchBatchControls();
  if (rack2Workspace) {
    renderPatchTable(null, { chainId: selectedChainId });
    renderNativePatchGrids();
    $('#patch-proposal').replaceChildren();
    $('#propose-patch').disabled = true;
    $('#clear-patch').disabled = rack2Workspace.connections.length === 0;
    return;
  }
  $('#propose-patch').disabled = false;
  $('#clear-patch').disabled = false;
  const session = controller.activeSession, assignments = assignmentsByResource(session);
  const reserved = new Set((session?.environmentConfiguration?.reservations || []).flatMap(value => value.resourceRefs));
  const focus = patchFocus?.sessionId === session?.sessionId &&
    session?.chains.find(chain => chain.chainId === patchFocus.chainId);
  const byChain = session ? graphPatchChannels(session) : new Map();
  const graphChannels = focus && byChain.get(focus.chainId);
  if (preserveRows) {
    for (const row of $$('.patch-chain-row')) {
      const selected = row.parentElement.dataset.chainId === focus?.chainId;
      row.classList.toggle('focused', selected);
      row.querySelector('.patch-chain-select').setAttribute('aria-pressed', String(selected));
    }
  } else renderPatchTable(session, focus);
  for (const direction of ['input', 'output']) {
    const root = $(`#${direction}-grid`);
    const active = new Set(graphChannels?.[direction] || []);
    const channelOwners = new Map();
    for (const chain of session?.chains || []) {
      for (const channel of byChain.get(chain.chainId)?.[direction] || []) {
        if (!channelOwners.has(channel)) channelOwners.set(channel, []);
        channelOwners.get(channel).push(chain.name);
      }
    }
    const numbers = [...new Set([...Array.from({ length: 32 }, (_, index) => index + 1), ...channelOwners.keys()])].sort((a, b) => a - b);
    root.innerHTML = numbers.map(channel => {
      const ref = session && virtualResourceId(session.sessionId, `virtual-${direction}`, channel);
      const assignment = assignments.get(ref);
      const online = channelOwners.get(channel);
      const name = reserved.has(ref) ? 'Musique' : online?.join(', ');
      return `<div class="channel ${online ? 'assigned' : ''} ${active.has(channel) ? 'patch-channel-focus' : ''} ${reserved.has(ref) ? 'reserved' : ''} ${assignment?.locked ? 'locked' : ''}"><strong>${channelName(direction, channel)}</strong><br>${escapeHtml(name || 'Libre')}</div>`;
    }).join('');
  }
  const proposal = controller.patchProposal, root = $('#patch-proposal');
  if (!proposal) root.innerHTML = '';
  else if (!proposal.valid) root.innerHTML = `<div class="proposal error"><strong>Proposition impossible</strong><div>${proposal.issues.map(value => escapeHtml(value.message)).join('<br>')}</div><div class="proposal-actions"><button id="cancel-proposal">Fermer</button></div></div>`;
  else root.innerHTML = `<div class="proposal"><strong>${proposal.status === 'partial' ? 'Proposition partielle' : 'Proposition prête'}</strong><div>${proposal.diff.addedAssignmentRefs.length} nouvelles affectations, ${(proposal.diff.reallocatedAssignments || []).length} réaffectations proposées.</div>${(proposal.diff.reallocatedAssignments || []).length ? `<details><summary>Voir les nouvelles affectations</summary><ul>${proposal.diff.reallocatedAssignments.map(change => `<li>${escapeHtml(change.chainName)} — ${change.direction === 'input' ? 'IN' : 'OUT'} : ${escapeHtml(change.before.map(ref => ref.split(':').at(-1)).join('/'))} → ${escapeHtml(change.after.map(ref => ref.split(':').at(-1)).join('/'))}</li>`).join('')}</ul></details>` : ''}${proposal.missingAssignments.length ? `<div>${proposal.issues.filter(value => value.code === 'patch.capacity').map(value => escapeHtml(value.message)).join('<br>')}</div>` : ''}<div class="proposal-actions"><button id="apply-proposal" class="primary">Confirmer l’application</button><button id="cancel-proposal">Annuler</button></div></div>`;
  $('#apply-proposal')?.addEventListener('click', () => resultNotice(controller.applyPatch(), 'Patch appliqué atomiquement.'));
  $('#cancel-proposal')?.addEventListener('click', () => { controller.cancelPatch(); renderPatch(); });
}

function renderDiagnostics() {
  const diagnostics = controller.diagnostics(); $('#diagnostic-count').textContent = diagnostics.length;
  $('#diagnostic-list').innerHTML = diagnostics.length ? diagnostics.map(value => `<article class="diagnostic ${value.severity === 'error' ? 'error' : ''}"><strong>${escapeHtml(value.code)}</strong><div>${escapeHtml(value.message)}</div><small>${escapeHtml(value.path)}</small></article>`).join('') : '<div class="empty">Aucun diagnostic structurel.</div>';
}

// PROJET-REVISIONS-31 : une réponse IndexedDB ancienne n'a pas le droit de
// remplacer une sélection ou une révision plus récente. Lecture seule avant
// une ouverture explicite, sans modification du stockage des révisions.
let savedListRequest = 0;
let savedOpenRequest = 0;
async function renderSaved() {
  $('#project-versions').disabled = !controller.lastRevisionId;
  const listRequest = ++savedListRequest;
  try {
    const records = await controller.listSavedProjects();
    if (listRequest !== savedListRequest || rack2Workspace) return;
    $('#saved-projects').innerHTML = records.length ? records.map(value => {
      let name = value.projectId;
      try { name = JSON.parse(value.documentSnapshotRef.document).name || name; }
      catch { /* Une révision endommagée reste identifiable. */ }
      return `<button data-revision="${escapeHtml(value.revisionId)}">${escapeHtml(name)}<br><small>${new Date(value.committedAt).toLocaleString('fr-FR')}</small></button>`;
    }).join('') : '<span class="tag">Aucun</span>';
    $$('#saved-projects [data-revision]').forEach(button => button.onclick = async () => {
      if (controller.hasUnsavedChanges &&
          !confirm('Ouvrir le projet enregistré et abandonner les modifications non sauvegardées ?')) return;
      const openRequest = ++savedOpenRequest;
      const serviceAtStart = controller.service;
      const revisionAtStart = serviceAtStart?.history?.revisionId;
      const sessionAtStart = controller.activeSessionId;
      const revisionToOpen = button.dataset.revision;
      const currentContext = () => openRequest === savedOpenRequest && !rack2Workspace &&
        controller.service === serviceAtStart &&
        controller.service?.history?.revisionId === revisionAtStart &&
        controller.activeSessionId === sessionAtStart;
      try {
        if (!currentContext()) return;
        const loaded = await controller.openRevision(revisionToOpen, {
          canOpen: currentContext, requireCurrent: true, sessionForProject: recentSessionForProject
        });
        if (loaded?.status === 'stale' || openRequest !== savedOpenRequest) return;
        rememberRevision(revisionToOpen);
        selectedChainId = null;
        $('.project-menu').open = false;
        showJsonWorkspace();
        notify('Projet rechargé.');
        render();
      } catch (error) {
        if (currentContext()) {
          notify(error.message, true);
          if (error.name === 'RevisionConflictError' ||
              error.diagnostics?.some(issue => issue.code === 'revision.missing')) void renderSaved();
        }
      }
    });
  } catch (error) {
    if (listRequest === savedListRequest && !rack2Workspace)
      $('#saved-projects').innerHTML = `<span>${escapeHtml(error.message)}</span>`;
  }
}

$('.project-menu').addEventListener('toggle', event => {
  if (event.currentTarget.open && !rack2Workspace) void renderSaved();
});

const projectVersionsDialog = $('#project-versions-dialog');
const projectVersionsForm = $('#project-versions-form');
let projectVersionContext = null;
let projectVersionBusy = false;
$('#project-versions').onclick = async () => {
  if (rack2Workspace || !controller.lastRevisionId || saveRequest?.state === 'pending') return;
  const service = controller.service;
  const historyRevisionId = service.history.revisionId;
  const parent = controller.lastRevisionId;
  const context = () => !rack2Workspace && controller.service === service &&
    service.history.revisionId === historyRevisionId;
  const select = projectVersionsForm.elements.revision;
  select.replaceChildren(new Option('Choisir une version', ''));
  select.disabled = true;
  projectVersionsForm.querySelector('[type="submit"]').disabled = true;
  const status = $('#project-versions-status');
  status.textContent = 'Lecture des versions…';
  projectVersionContext = context;
  $('.project-menu').open = false;
  projectVersionsDialog.showModal();
  renderSaveStatus();
  try {
    const versions = await controller.listProjectVersions();
    if (!projectVersionsDialog.open || projectVersionContext !== context) return;
    if (!context() || versions[0]?.revisionId !== parent) {
      status.textContent = 'Le projet a changé. Rouvre sa dernière version avant de restaurer.';
      return;
    }
    for (const version of versions.slice(1)) {
      select.add(new Option([version.name, new Date(version.committedAt).toLocaleString('fr-FR'),
        version.revisionId.slice(-8)].filter(Boolean).join(' · '), version.revisionId));
    }
    select.disabled = versions.length < 2;
    projectVersionsForm.querySelector('[type="submit"]').disabled = select.disabled;
    status.textContent = select.disabled ? 'Aucune version précédente enregistrée.' : '';
  } catch (error) {
    if (projectVersionContext === context) status.textContent = error.message;
  }
};
$('#project-versions-cancel').onclick = () => projectVersionsDialog.close();
projectVersionsDialog.oncancel = event => { if (projectVersionBusy) event.preventDefault(); };
projectVersionsDialog.onclose = () => renderSaveStatus();
projectVersionsForm.onsubmit = async event => {
  event.preventDefault();
  if (projectVersionBusy || !projectVersionContext?.()) return;
  const select = projectVersionsForm.elements.revision;
  if (!select.value) return;
  const controls = [...projectVersionsForm.elements];
  controls.forEach(control => { control.disabled = true; });
  projectVersionBusy = true;
  const status = $('#project-versions-status');
  status.textContent = 'Restauration en cours…';
  const context = projectVersionContext;
  const parentBeforeRestore = controller.lastRevisionId;
  try {
    const result = await controller.restoreProjectVersion(select.value, { canRestore: context });
    if (result.status !== 'restored') {
      status.textContent = 'Projet modifié. Rouvre la liste des versions.';
      return;
    }
    rememberRevision(result.revisionId);
    selectedChainId = null;
    projectVersionsDialog.close();
    render();
    notify('Version restaurée. L’état précédent reste accessible dans les versions.');
  } catch (error) {
    if (context()) rememberRevision(controller.lastRevisionId);
    status.textContent = context() && controller.lastRevisionId !== parentBeforeRestore ?
      `${error.message} L’état actuel a été sauvegardé ; la version demandée n’a pas été appliquée.` : error.message;
  } finally {
    projectVersionBusy = false;
    controls.forEach(control => { control.disabled = false; });
    renderSaveStatus();
    void renderSaved();
  }
};

function render() {
  if (rack2Workspace) { renderRack2Workspace(); return; }
  const project = controller.project, session = controller.activeSession;
  $('#project-name').textContent = project?.name || 'Projet';
  $('#project-name').title = project?.name || 'Projet';
  $('#project-versions').disabled = !controller.lastRevisionId;
  $('#session-name').textContent = session?.name || '—';
  const machine = session?.targetMachineRef?.fallback?.name || 'Machine non définie';
  $('#target-machine').textContent = machine;
  $('#target-machine').title = `Choisir la machine cible · ${machine}`;
  $('#sample-rate').textContent = session?.audioGraph.sampleRate ? `${(session.audioGraph.sampleRate / 1000).toLocaleString('fr-FR')} kHz` : '— kHz';
  $('#sample-rate').title = 'Choisir la fréquence audio de la session';
  $('#target-machine').disabled = !session;
  $('#sample-rate').disabled = !session;
  const patched = session ? [...graphPatchChannels(session).values()].filter(value => value.input.length || value.output.length).length : 0;
  $('#routing-status').textContent = `Patch ${patched}/${session?.chains.length || 0}`;
  $('#routing-status').title = 'Chaînes avec au moins une liaison virtuelle';
  renderSaveStatus();
  $('#session-meta').textContent = session ? `${session.targetMachineRef?.fallback?.name || 'Machine non définie'} · ${session.environmentSourceRef?.fallback?.name || 'Environnement non défini'}` : '—';
  const creation = controller.lastSessionCreation;
  const warning = $('#session-creation-warning');
  const allocation = creation?.sessionId === session?.sessionId ? creation.allocation : null;
  const incompletePatch = allocation && ['partial', 'impossible'].includes(allocation.status);
  warning.hidden = !incompletePatch;
  warning.textContent = incompletePatch ? (allocation.status === 'partial' ?
    `Patch automatique partiel : ${allocation.missingAssignments.length} affectation(s) restent à compléter dans Patch rapide.` :
    `Aucune affectation automatique possible : complétez le routing dans Patch rapide.`) : '';
  renderSessions(); renderChains(); renderLibrary(); renderPatch(); renderDiagnostics(); renderSaved();
}

function download(name, content) { const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([content], { type: 'application/json' })); link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000); }

const headerMenus = $$('.topbar .project-menu');
$('#resume-json-project').onclick = () => {
  $('.project-menu').open = false;
  showJsonWorkspace();
};
document.addEventListener('click', event => {
  for (const menu of headerMenus) if (!menu.contains(event.target)) menu.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const menu = headerMenus.find(item => item.open);
  if (!menu) return;
  menu.open = false;
  menu.querySelector('summary').focus();
});

const createDocumentDialog = $('#create-document-dialog');
const createDocumentForm = createDocumentDialog.querySelector('form');
const createDocumentError = $('#create-document-error');
let creatingProject;
function requestDocumentName(project) {
  creatingProject = project;
  createDocumentForm.reset();
  const { name, replace } = createDocumentForm.elements;
  const mustConfirm = project && controller.hasUnsavedChanges;
  $('#replace-unsaved-project').hidden = !mustConfirm;
  replace.required = mustConfirm;
  name.value = project ? 'Nouveau projet' : 'Nouvelle session';
  $('#create-document-title').textContent = name.value;
  createDocumentError.hidden = true;
  for (const menu of headerMenus) menu.open = false;
  createDocumentDialog.showModal();
  name.select();
}
$('#new-project').onclick = () => requestDocumentName(true);
$('#cancel-create-document').onclick = () => createDocumentDialog.close();
createDocumentForm.onsubmit = event => {
  event.preventDefault();
  const name = createDocumentForm.elements.name.value.trim();
  try {
    if (!name) throw new Error('Saisissez un nom.');
    if (creatingProject) {
      controller.createProject(name);
      patchFocus = null;
      showJsonWorkspace();
    } else {
      const result = controller.createSession(name);
      if (result.status !== 'committed') throw new Error(result.diagnostics?.[0]?.message || 'Création de la session impossible.');
    }
    selectedChainId = null;
    createDocumentDialog.close();
    notify(creatingProject ? 'Projet créé.' : 'Session créée et ouverte.');
    render();
  } catch (error) {
    createDocumentError.textContent = error.message;
    createDocumentError.hidden = false;
  }
};

const createSessionDialog = $('#create-session-dialog');
const createSessionForm = $('#create-session-form');
const sessionDraftRows = $('#session-draft-rows');
const sessionEnvironmentProfiles = [createDefaultEnvironmentProfile()];
let sessionDraft;
const manualDraftColors = new Set();
const touchedDraftPaths = new Set();
let revealAllDraftIssues = false;
let draftTarget = null;

function sessionDraftContext() {
  return { machines: projectMachines(controller.project), profiles: sessionEnvironmentProfiles,
    presets: controller.presets.list() };
}

function selectedSessionProfile() {
  return sessionEnvironmentProfiles.find(profile => profile.environmentProfileId === sessionDraft.environmentProfileId) || null;
}

function updateSessionDraftStatus() {
  const context = sessionDraftContext();
  const issues = validateSessionDraft(sessionDraft, context);
  const profile = selectedSessionProfile();
  const capacity = sessionDraftCapacity(profile), needs = sessionDraftNeeds(sessionDraft);
  const exceeded = needs.inputs > capacity.inputs || needs.outputs > capacity.outputs;
  const summary = $('#session-resource-summary');
  summary.textContent = `Entrées : ${needs.inputs}/${capacity.inputs} · Sorties : ${needs.outputs}/${capacity.outputs}` +
    (draftTarget?.pendingNative ? ' · sorties 31–32 réservées à la musique' : '') +
    (exceeded ? ' — capacité dépassée, certaines connexions resteront non affectées.' : '');
  summary.classList.toggle('warning', exceeded);
  const visible = issue => revealAllDraftIssues || touchedDraftPaths.has(issue.path);
  const general = issues.filter(issue => !issue.path.startsWith('chains.') && visible(issue));
  $('#session-draft-general-errors').textContent = general.map(issue => issue.message).join(' ');
  for (const row of sessionDraftRows.rows) {
    const prefix = `chains.${row.dataset.draftChainId}.`;
    const rowIssues = issues.filter(issue => issue.path.startsWith(prefix) && visible(issue));
    const name = row.querySelector('[name="name"]').value.trim();
    row.querySelector('.row-error').textContent = rowIssues.map(issue => issue.message).join(' ') ||
      (name && !recognizeChainCategory(name, colorAliases) ? 'Nom à vérifier.' : '');
    for (const field of row.querySelectorAll('[name]')) {
      field.classList.toggle('invalid', rowIssues.some(issue => issue.path === `${prefix}${field.name}`));
    }
  }
  createSessionForm.elements.sessionName.classList.toggle('invalid', issues.some(issue => issue.path === 'name' && visible(issue)));
  const blockingWithoutRequiredNames = issues.filter(issue =>
    issue.path !== 'name' && !(issue.path.startsWith('chains.') && issue.path.endsWith('.name')));
  $('#prepare-session').disabled = blockingWithoutRequiredNames.length > 0 ||
    (!!draftTarget && !draftTarget.pendingNative && !sessionDraft.chains.length);
  return { issues, capacity, needs, exceeded };
}

function draftColorHtml(chain) {
  const current = chain.color || '';
  const custom = Boolean(current && !chainColorPresets.some(([, color]) => color === current));
  return `<div class="chain-color-options session-draft-palette" role="group" aria-label="Couleur ${escapeHtml(chain.name || roleLabels[chain.role])}">
    ${[['Sans couleur', null], ...chainColorPresets].map(([label, color]) => `
      <button type="button" class="chain-color-swatch" title="${label}" aria-label="${label}"
        aria-pressed="${(color || '') === current}" value="${color || ''}"
        ${color ? `style="--swatch:${color}"` : ''}>${color ? '' : '∕'}</button>`).join('')}
    <label class="chain-color-custom${custom ? ' current' : ''}" title="Choisir une couleur personnalisée">
      <span aria-hidden="true">＋</span>
      <input type="color" aria-label="Roue de couleur" value="${/^#[0-9a-f]{6}$/i.test(current) ? current : '#6574d8'}">
    </label></div>`;
}
function refreshDraftColor(row, chain) {
  const color = chain.color || '';
  for (const button of row.querySelectorAll('.session-draft-palette button')) {
    button.setAttribute('aria-pressed', String(button.value === color));
  }
  const label = row.querySelector('.session-draft-palette .chain-color-custom');
  const custom = Boolean(color && !chainColorPresets.some(([, value]) => value === color));
  label.classList.toggle('current', custom);
  if (custom) label.style.setProperty('--swatch', color);
  else label.style.removeProperty('--swatch');
  const picker = label.querySelector('input[type="color"]');
  if (/^#[0-9a-f]{6}$/i.test(color)) picker.value = color;
}

function renderSessionDraftRows() {
  const presets = controller.presets.list().filter(preset => preset.structureVersion === 1);
  const presetOptions = ['<option value="">Aucun</option>', ...presets.map(preset => {
    const key = `${preset.presetId}@${preset.revision}`;
    return `<option value="${escapeHtml(key)}">${escapeHtml(preset.name)}</option>`;
  })].join('');
  sessionDraftRows.innerHTML = sessionDraft.chains.map(chain => {
    const selectedPreset = chain.presetRef ? `${chain.presetRef.presetId}@${chain.presetRef.revision}` : '';
    const options = presetOptions.replace(`value="${escapeHtml(selectedPreset)}"`, `value="${escapeHtml(selectedPreset)}" selected`);
    return `<tr data-draft-chain-id="${escapeHtml(chain.draftChainId)}"><td>${escapeHtml(roleLabels[chain.role])}</td>
      <td><input name="name" value="${escapeHtml(chain.name)}" aria-label="Nom ${escapeHtml(roleLabels[chain.role])}"><div class="row-error"></div></td>
      <td><select name="inputFormat"><option value="mono"${chain.inputFormat === 'mono' ? ' selected' : ''}>Mono</option><option value="stereo"${chain.inputFormat === 'stereo' ? ' selected' : ''}>Stéréo</option></select></td>
      <td><select name="outputFormat"><option value="mono"${chain.outputFormat === 'mono' ? ' selected' : ''}>Mono</option><option value="stereo"${chain.outputFormat === 'stereo' ? ' selected' : ''}>Stéréo</option></select></td>
      <td><select name="presetRef">${options}</select></td>
      <td>${draftColorHtml(chain)}</td>
      <td><input name="dlNumber" type="number" min="1" step="1" value="${chain.dlNumber ?? ''}" placeholder="—" aria-label="Groupe DLY"></td></tr>`;
  }).join('');
  $('#session-draft-empty').hidden = sessionDraft.chains.length > 0;
  for (const row of sessionDraftRows.rows) {
    const handle = row.cells[0];
    handle.draggable = true;
    handle.title = 'Glisser pour déplacer la ligne';
    handle.ondragstart = event => {
      event.dataTransfer.setData('application/x-lprep-draft-chain', row.dataset.draftChainId);
      event.dataTransfer.effectAllowed = 'move';
    };
    row.ondragover = event => {
      if (event.dataTransfer.types.includes('application/x-lprep-draft-chain')) event.preventDefault();
    };
    row.ondrop = event => {
      const id = event.dataTransfer.getData('application/x-lprep-draft-chain');
      const from = sessionDraft.chains.findIndex(item => item.draftChainId === id);
      const to = sessionDraft.chains.findIndex(item => item.draftChainId === row.dataset.draftChainId);
      if (from < 0 || to < 0 || from === to) return;
      event.preventDefault();
      const [moved] = sessionDraft.chains.splice(from, 1);
      sessionDraft.chains.splice(to, 0, moved);
      sessionDraft.manualChainOrder = true;
      renderSessionDraftRows();
    };
    const chain = sessionDraft.chains.find(value => value.draftChainId === row.dataset.draftChainId);
    if (draftTarget?.workspace) {
      row.querySelector('[name="presetRef"]').disabled = true;
      row.querySelector('[name="dlNumber"]').disabled = true;
    }
    for (const field of row.querySelectorAll('[name]')) field.oninput = () => {
      touchedDraftPaths.add(`chains.${chain.draftChainId}.${field.name}`);
      if (field.name === 'presetRef') {
        const preset = presets.find(value => `${value.presetId}@${value.revision}` === field.value);
        chain.presetRef = preset ? { presetId: preset.presetId, revision: preset.revision } : null;
        if (preset) {
          const { name, color } = preset.structure.chain;
          const { inputFormat, outputFormat } = chainPresetFormats(preset.structure.chain);
          Object.assign(chain, { name, color, inputFormat, outputFormat });
          delete chain.automaticColor;
          delete chain.associatedCategory;
          manualDraftColors.add(chain.draftChainId);
          const rowIndex = row.sectionRowIndex;
          renderSessionDraftRows();
          sessionDraftRows.rows[rowIndex]?.querySelector('[name="presetRef"]').focus();
          return;
        }
      } else if (field.name === 'dlNumber') chain.dlNumber = field.value === '' ? null : field.valueAsNumber;
      else chain[field.name] = field.value;
      if (field.name === 'name' && !manualDraftColors.has(chain.draftChainId)) {
        chain.color = suggestColor(field.value, chain.role);
        chain.automaticColor = true;
        refreshDraftColor(row, chain);
      }
      updateSessionDraftStatus();
    };
    for (const button of row.querySelectorAll('.session-draft-palette button')) {
      button.onclick = () => {
        chain.color = button.value || null;
        delete chain.automaticColor;
        manualDraftColors.add(chain.draftChainId);
        refreshDraftColor(row, chain);
        updateSessionDraftStatus();
      };
    }
    row.querySelector('.session-draft-palette input[type="color"]').oninput = event => {
      chain.color = event.target.value;
      delete chain.automaticColor;
      manualDraftColors.add(chain.draftChainId);
      refreshDraftColor(row, chain);
      updateSessionDraftStatus();
    };
  }
  updateSessionDraftStatus();
}

// La touche Tab parcourt une même colonne de la table de préparation.
sessionDraftRows.addEventListener('keydown', event => {
  if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
  const field = event.target.closest('[name]');
  const row = field?.closest('tr');
  if (!row || !['name', 'inputFormat', 'outputFormat', 'presetRef', 'dlNumber'].includes(field.name)) return;
  const targetRow = event.shiftKey ? row.previousElementSibling : row.nextElementSibling;
  const next = targetRow?.querySelector(`[name="${field.name}"]`);
  if (!next) return;
  event.preventDefault();
  next.focus();
  if (next instanceof HTMLInputElement && next.type === 'text') next.select();
});

function openSessionDraft(target = null) {
  draftTarget = target;
  manualDraftColors.clear();
  touchedDraftPaths.clear();
  revealAllDraftIssues = false;
  const machines = projectMachines(controller.project);
  const current = controller.activeSession;
  const machineId = current?.targetMachineRef?.machineId || machines[0]?.machineId || null;
  const sampleRate = [48000, 96000].includes(current?.audioGraph?.sampleRate) ? current.audioGraph.sampleRate : 48000;
  sessionDraft = createSessionDraft({ idFactory: controller.idFactory, machineId,
    environmentProfileId: sessionEnvironmentProfiles[0].environmentProfileId, sampleRate });
  createSessionForm.reset();
  if (target && !target.pendingNative) sessionDraft.name = current?.name || 'Copie native';
  $('#create-session-title').textContent = target?.pendingNative ? 'Nouvelle session' : target ? 'Ajouter des chaînes' : 'Nouvelle session';
  $('#session-draft-description').textContent = target?.pendingNative ?
    'Préparez la session et ses chaînes. Une session sans chaîne reste valide.' : target?.workspace ?
    'Ajoutez les chaînes à la fin de la session.' :
    target ? 'Prépare les nouvelles chaînes de la session active. Les liaisons externes des presets restent à raccorder.' : 'Préparez la session et ses chaînes.';
  createSessionForm.querySelector('.session-draft-fields').hidden = !!target && !target.pendingNative;
  $('#session-machine-field').hidden = !!target?.pendingNative;
  $('#session-resource-summary').hidden = !!target && !target.pendingNative;
  for (const name of ['fxCount','monitoringCount'])
    createSessionForm.elements[name].closest('label').hidden = false;
  const nativeLimits = $('#session-native-limits');
  nativeLimits.hidden = !target?.pendingNative;
  nativeLimits.textContent = target?.pendingNative ?
    'Cette base native utilise 32 entrées et 32 sorties. Pour le moment, seuls les Inserts sont exportables ; FX, Monitoring, presets, DLY et changement de fréquence restent indisponibles.' : '';
  $('#session-draft-operation').textContent = target ? 'Les chaînes seront ajoutées en une seule opération.' :
    'La session, ses presets et son patch seront enregistrés en une seule opération.';
  $('#prepare-session').textContent = target?.pendingNative ? 'Créer la session' : target ? 'Ajouter les chaînes' : 'Créer la session';
  const machineSelect = createSessionForm.elements.machine;
  machineSelect.replaceChildren(new Option('Non définie', ''), ...machines.map(machine =>
    new Option(machine.fallback.name, machine.machineId, false, machine.machineId === machineId)));
  const environmentSelect = createSessionForm.elements.environment;
  environmentSelect.replaceChildren(...sessionEnvironmentProfiles.map(profile =>
    new Option(profile.name, profile.environmentProfileId, false, profile.environmentProfileId === sessionDraft.environmentProfileId)));
  createSessionForm.elements.sampleRate.value = String(sampleRate);
  environmentSelect.disabled = !!target?.pendingNative;
  createSessionForm.elements.sampleRate.disabled = !!target?.pendingNative;
  createSessionForm.elements.fxCount.disabled = !!target?.workspace;
  createSessionForm.elements.monitoringCount.disabled = !!target?.workspace;
  for (const menu of headerMenus) menu.open = false;
  renderSessionDraftRows();
  createSessionDialog.showModal();
  (target?.pendingNative ? createSessionForm.elements.sessionName :
    target ? createSessionForm.elements.insertCount : createSessionForm.elements.sessionName).focus();
}

$('#add-session').onclick = () => openSessionDraft();
$('#add-chain-batch').onclick = () => {
  if (!controller.activeSession || rack2Workspace) return;
  $('#add-chain-menu').open = false;
  openSessionDraft({sessionId:controller.activeSessionId, service:controller.service});
};
$('#rack2-workspace-add-batch').onclick = () => {
  if (rack2Workspace) openSessionDraft({workspace:rack2Workspace});
};
$('#cancel-create-session').onclick = () => createSessionDialog.close();
const sessionCountRoles = new Map([['insertCount', 'insert'], ['fxCount', 'fx'], ['monitoringCount', 'monitoring']]);
function updateSessionChainCount(field) {
  const role = sessionCountRoles.get(field.name);
  const count = field.valueAsNumber;
  if (!role || !Number.isSafeInteger(count) || count < 0 || count === sessionDraft.counts[role]) return false;
  const previous = sessionDraft.counts[role];
  const plan = planSessionChainCount(sessionDraft, role, count, controller.idFactory,
    { manualColorIds: manualDraftColors });
  if (plan.confirmationRequired && !confirm('Supprimer les chaînes renseignées situées à la fin de ce groupe ?')) {
    field.value = String(previous);
    return false;
  }
  sessionDraft = applySessionChainCount(sessionDraft, plan);
  if (draftTarget?.workspace) for (const chain of sessionDraft.chains) chain.dlNumber = null;
  renderSessionDraftRows();
  return true;
}
createSessionForm.addEventListener('input', event => updateSessionChainCount(event.target));
createSessionForm.addEventListener('change', event => updateSessionChainCount(event.target));
for (const field of ['sessionName', 'machine', 'environment', 'sampleRate']) {
  createSessionForm.elements[field].oninput = event => {
    const key = { sessionName: 'name', machine: 'machineId', environment: 'environmentProfileId' }[field] || field;
    touchedDraftPaths.add(key);
    sessionDraft[key] = field === 'sampleRate' ? Number(event.target.value) : event.target.value || null;
    updateSessionDraftStatus();
  };
}
createSessionForm.onsubmit = event => {
  event.preventDefault();
  revealAllDraftIssues = true;
  for (const fieldName of sessionCountRoles.keys()) updateSessionChainCount(createSessionForm.elements[fieldName]);
  const { issues } = updateSessionDraftStatus();
  if (issues.length) return;
  const unknown = sessionDraft.chains.filter(chain => !recognizeChainCategory(chain.name, colorAliases));
  if (unknown.length) reviewDraftLabels(unknown);
  else commitSessionDraft(sessionDraft);
};

function reviewDraftLabels(unknown) {
  const dialog = $('#batch-label-review');
  const form = $('#batch-label-form');
  const rows = unknown.map(chain => {
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = chain.name;
    const name = document.createElement('input');
    name.value = chain.name;
    name.required = true;
    const choice = document.createElement('select');
    choice.required = true;
    choice.add(new Option('Choisir une action', ''));
    choice.add(new Option('Conserver le nom et la couleur', 'keep'));
    choice.add(new Option('Corriger le nom', 'correct'));
    for (const entry of COLOR_CATEGORIES)
      choice.add(new Option(`Associer ${entry.family} · ${entry.label}`, entry.key));
    name.disabled = true;
    choice.onchange = () => {
      name.disabled = choice.value !== 'correct';
      name.setCustomValidity('');
    };
    name.oninput = () => name.setCustomValidity('');
    for (const [text, field] of [['Action', choice], ['Nom corrigé', name]]) {
      const label = document.createElement('label');
      label.append(text, field);
      fieldset.append(label);
    }
    fieldset.prepend(legend);
    return {chain, fieldset, name, choice};
  });
  $('#batch-label-rows').replaceChildren(...rows.map(row => row.fieldset));
  form.onsubmit = event => {
    event.preventDefault();
    const edits = new Map();
    for (const {chain, name, choice} of rows) {
      const decision = choice.value;
      if (!decision) return;
      if (decision === 'correct' && !recognizeChainCategory(name.value, colorAliases)) {
        name.setCustomValidity('Le nom corrigé doit contenir un label reconnu.');
        name.reportValidity();
        return;
      }
      if (decision === 'keep') continue;
      const manual = manualDraftColors.has(chain.draftChainId);
      const changed = {...chain};
      if (decision === 'correct') {
        changed.name = name.value.trim();
        if (!manual) changed.color = suggestColor(changed.name, changed.role);
      } else {
        changed.associatedCategory = decision;
        if (!manual) {
          changed.color = colorForCategory(decision);
          changed.automaticColor = true;
        }
      }
      edits.set(chain.draftChainId, changed);
    }
    dialog.close();
    commitSessionDraft({...sessionDraft,
      chains:sessionDraft.chains.map(chain => edits.get(chain.draftChainId) ?? chain)});
  };
  $('#batch-label-cancel').onclick = () => dialog.close();
  dialog.showModal();
}

function commitSessionDraft(draft) {
  if (draftTarget?.workspace) {
    try {
      const target = draftTarget;
      if (target.canUse && !target.canUse()) throw new Error('La session a changé. Recommencez la création.');
      if (draft.chains.length) {
        const plan = target.workspace.previewEmptyChainBatch(
          orderNewChainsByFamily(draft.chains, familyOrder, colorAliases));
        if (!plan.rows) throw new Error(plan.diagnostics?.[0]?.message || 'Ajout impossible.');
        plan.apply();
      }
      createSessionDialog.close();
      if (target.pendingNative) {
        const sessionName = draft.name.trim();
        target.workspace.fileName = sessionName.replace(/[^a-zA-Z0-9À-ÿ._-]+/g, '_').slice(0, 100) + '.rack2';
        rack2Native = { source: target.source, snapshot: readRack2Project(target.source), fileName: target.fileName };
        rack2Native.fileName = target.workspace.fileName;
        rack2NativeEditorSource = null;
        activateRack2Workspace(target.workspace);
        notify('Nouvelle session créée. Enregistrez-la manuellement dans une nouvelle copie .rack2.');
      } else {
        renderRack2Workspace();
        notify(`${draft.chains.length} chaîne(s) ajoutée(s).`);
      }
    } catch (error) {
      $('#session-draft-general-errors').textContent = error.message;
      notify(error.message, true);
    }
    return;
  }
  if (draftTarget) { previewChainBatch(draft); return; }
  const result = controller.createSessionFromDraft(draft, {
    profiles: sessionEnvironmentProfiles, familyOrder, aliases: colorAliases
  });
  if (result.status !== 'committed') {
    const message = result.diagnostics?.[0]?.message || result.diagnostics?.[0]?.code || 'Création impossible.';
    $('#session-draft-general-errors').textContent = message;
    notify(message, true);
    return;
  }
  createSessionDialog.close(); selectedChainId = null; showView('builder'); render();
  const allocation = result.allocation;
  if (allocation.status === 'partial') notify(`Session créée · patch partiel, ${allocation.missingAssignments.length} affectation(s) à compléter.`);
  else if (allocation.status === 'impossible') notify('Session créée · routing automatique impossible, Patch rapide reste disponible.');
  else notify('Session créée et patchée automatiquement.');
}
function renderChainBatchOrder(rows) {
  $('#chain-batch-order').replaceChildren(...rows.map(row => {
    const item = document.createElement('li');
    item.textContent = `${row.added ? 'Ajout : ' : ''}${row.name} · ${row.inputFormat} → ${row.outputFormat}` +
      (row.added && row.color ? ` · ${row.color}` : '');
    return item;
  }));
}

let multiPresetReview = 0;
function openMultiChainPreset(preset) {
  const reviewId = ++multiPresetReview;
  const workspace = rack2Workspace;
  const baseline = workspace?.toRack2Copy();
  const service = controller.service, session = controller.activeSession;
  const revision = service?.history.revisionId;
  const targetName = workspace ? workspace.fileName : session.name;
  const matches = () => {
    if (workspace !== rack2Workspace) return false;
    if (!workspace) return service === controller.service &&
      session.sessionId === controller.activeSessionId && revision === service.history.revisionId;
    const current = workspace.toRack2Copy();
    return current.length === baseline.length && current.every((byte, index) => byte === baseline[index]);
  };
  const projected = workspace ? projectRack2AUPreset(preset) : null;
  const review = workspace ? reviewRack2MultiChainPreset(workspace, projected.preset) : reviewMultiChainPreset(session, preset);
  const dialog = $('#chain-batch-preview');
  const canUse = () => dialog.open && reviewId === multiPresetReview && matches();
  const plugins = $('#chain-batch-plugins');
  const apply = $('#chain-batch-apply'), back = $('#chain-batch-back'), cancel = $('#chain-batch-cancel');
  cancel.hidden = false;
  cancel.onclick = () => dialog.close();
  const summary = $('#chain-batch-summary'), status = $('#chain-batch-routing-status');
  const external = $('#chain-batch-external');
  function routeRow(face, content) {
    const row = document.createElement('tr');
    const label = document.createElement('th');
    label.scope = 'row';
    label.textContent = `${face.label} · ${face.direction === 'sidechain' ? 'Sidechain' :
      face.direction === 'input' ? 'Entrée' : 'Sortie'}`;
    const cell = document.createElement('td');
    cell.append(content);
    row.append(label, cell);
    return row;
  }

  $('#chain-batch-routing').hidden = false;
  renderChainBatchOrder(preset.structure.chains.map(chain => ({ ...chain, added: true })));
  $('#chain-batch-internal').replaceChildren(...(review.internalRoutes.length ? review.internalRoutes.map(edge => {
    const channels = edge.channelMap?.map(pair => `${pair.sourceChannel}→${pair.destinationChannel}`).join(', ');
    return nativeText('li', '', `${edge.from} → ${edge.to} · ${edge.role}${channels ? ` · ${channels}` : ''}`);
  }) : [nativeText('li', '', 'Aucune connexion interne enregistrée.')]));
  const controls = review.interfaces.map(face => {
    const content = document.createElement('div');
    const choice = document.createElement('select');
    choice.setAttribute('aria-label', `Raccordement de ${face.label}`);
    choice.append(new Option('Choisir…', ''), new Option('Laisser non raccordée', 'leave'));
    if (face.lanes.length && face.options.length) choice.append(new Option('Affecter une E/S virtuelle', 'bind'));
    const lanes = document.createElement('div');
    lanes.hidden = true;
    const resources = face.lanes.map(lane => {
      const label = nativeText('label', '', `Voie ${lane} `);
      const select = document.createElement('select');
      select.append(new Option('Sélectionner…', ''), ...face.options.map(resource =>
        new Option(`${face.direction === 'output' ? 'OUT' : 'IN'} ${resource.channelNumber}${resource.status === 'used' ? ' · utilisée' : ''}`, resource.resourceId)));
      select.onchange = updateReview;
      label.append(select);
      lanes.append(label);
      return select;
    });
    choice.onchange = () => { lanes.hidden = choice.value !== 'bind'; updateReview(); };
    content.append(choice, lanes);
    if (!face.lanes.length || !face.options.length) {
      content.append(nativeText('small', '', ' Aucune E/S compatible proposée.'));
    }
    return { face, choice, resources, row: routeRow(face, content) };
  });

  function updateReview() {
    status.textContent = '';
    apply.disabled = controls.some(({ choice, resources }) =>
      !choice.value || (choice.value === 'bind' && resources.some(select => !select.value)));
  }

  function showReview() {
    back.disabled = false;
    external.inert = false;
    plugins.replaceChildren();
    plugins.hidden = true;
    summary.textContent = `« ${preset.name} » · ${targetName}. Le bloc sera ajouté en fin de session.`;
    external.replaceChildren(...(controls.length ? controls.map(item => item.row) : [routeRow(
      { label: 'Aucune interface externe', direction: 'input' }, '—')]));
    updateReview();
    back.hidden = true;
    apply.textContent = 'Prévisualiser les raccordements';
    apply.onclick = async () => {
      try {
        if (!canUse()) throw new Error('La session a changé. Rouvrez le modèle.');
        apply.disabled = true;
        external.inert = true;
        const bindings = new Map(controls.map(({ face, choice, resources }) =>
          [face.interfaceId, choice.value === 'leave' ? null : resources.map(select => select.value)]));
        if (workspace) {
          const plan = projected.occurrences.length
            ? await workspace.previewAutomaticAU([], { vault: donorVault, approvalVault: auApprovalVault, canUse }, { preset, bindings })
            : workspace.previewMultiChainPreset(preset, bindings);
          if (canUse()) showConfirmation(plan.routes, plan.apply, plan.operations);
        } else {
          const plan = controller.previewMultiChainPreset(preset, bindings);
          if (plan.status !== 'prepared') throw new Error(plan.diagnostics[0]?.message || 'Ajout refusé.');
          showConfirmation(plan.insertion.routes, () => {
            const result = controller.commit(plan.transaction);
            if (result.status !== 'committed') throw new Error(result.diagnostics?.[0]?.message || 'Ajout refusé.');
          });
        }
      } catch (error) {
        if (reviewId !== multiPresetReview || !dialog.open) return;
        external.inert = false;
        updateReview();
        status.textContent = error.message;
      }
    };
  }

  function showConfirmation(routing, commit, operations = []) {
    plugins.hidden = !operations.length;
    plugins.replaceChildren(...operations.map(operation => nativeText('li', '',
      `${operation.chainName} · ${operation.pluginName} (AU)`)));
    apply.disabled = false;
    summary.textContent = `« ${preset.name} » · ${targetName}. Vérifiez le bloc et ses raccordements avant application.`;
    if (controls.length) external.replaceChildren(...controls.map(({ face }, index) => {
      const routes = routing[index];
      const description = routes ? routes.map(({ lane, channel }) =>
        `Voie ${lane} → ${face.direction === 'output' ? 'OUT' : 'IN'} ${channel}`).join(' · ') : 'Laisser non raccordée';
      return routeRow(face, description);
    }));
    status.textContent = '';
    back.hidden = false;
    back.textContent = 'Modifier les raccordements';
    back.onclick = showReview;
    apply.textContent = 'Ajouter le modèle';
    apply.onclick = async () => {
      try {
        if (!canUse()) throw new Error('Cet aperçu est périmé. Fermez-le et rouvrez le modèle.');
        apply.disabled = true;
        back.disabled = true;
        await commit();
      } catch (error) {
        if (reviewId === multiPresetReview && dialog.open) {
          status.textContent = error.message;
          back.disabled = false;
        }
        return;
      }
      back.disabled = false;
      dialog.close();
      render();
      notify(workspace ? 'Modèle ajouté à la copie native.' : 'Modèle multi-chaînes ajouté.');
    };
  }

  showReview();
  dialog.showModal();
}

function previewChainBatch(draft) {
  const target = draftTarget;
  const matches = () => target.workspace ? rack2Workspace === target.workspace :
    !rack2Workspace && controller.service === target.service && controller.activeSessionId === target.sessionId;
  const fail = message => {
    $('#session-draft-general-errors').textContent = message;
    notify(message, true);
  };
  if (!matches()) { fail('La session cible a changé. Rouvre le tableau.'); return; }
  let plan;
  try {
    plan = target.workspace ? target.workspace.previewEmptyChainBatch(
      orderNewChainsByFamily(draft.chains, familyOrder, colorAliases)) :
      controller.previewChainAddition(draft, {profiles:sessionEnvironmentProfiles, familyOrder, aliases:colorAliases});
  } catch (error) { fail(error.message); return; }
  if (!plan.rows) { fail(plan.diagnostics?.[0]?.message || 'Ajout impossible.'); return; }
  const dialog = $('#chain-batch-preview');
  $('#chain-batch-summary').textContent = target.workspace ?
    'Ajout en fin de copie .rack2. L’ordre des familles s’applique uniquement aux nouvelles chaînes.' :
    draft.chains.some(chain => chain.presetRef) ?
      'Le routage existant est conservé. Les liaisons externes des presets restent à raccorder.' :
      'Le routage existant est conservé. Aucun AutoPatch n’est lancé par cet ajout.';
  $('#chain-batch-routing').hidden = true;
  $('#chain-batch-plugins').hidden = true;
  $('#chain-batch-cancel').hidden = true;
  $('#chain-batch-back').hidden = false;
  $('#chain-batch-back').textContent = 'Retour au tableau';
  $('#chain-batch-apply').textContent = 'Ajouter les chaînes';
  $('#chain-batch-apply').disabled = false;
  renderChainBatchOrder(plan.rows);
  $('#chain-batch-back').onclick = () => dialog.close();
  $('#chain-batch-apply').onclick = () => {
    dialog.close();
    if (!matches()) { fail('La session cible a changé. Rouvre le tableau.'); return; }
    try {
      if (target.workspace) plan.apply();
      else {
        const result = controller.commit(plan.transaction);
        if (result.status !== 'committed') throw new Error(result.diagnostics?.[0]?.message ||
          'Le projet a changé ou l’ajout a été refusé. Recommencez l’opération.');
      }
    } catch (error) { fail(error.message); return; }
    createSessionDialog.close();
    render();
    notify('Chaînes ajoutées.');
  };
  dialog.showModal();
}
// PROJET-DEMO-30 : le téléchargement d'une démo ne doit jamais remplacer
// un projet changé pendant fetch()/json(), ni un choix de démo plus récent.
// Pas de synchronisation avec LiveProfessor et pas de mutation .rack2.
let demoOpenRequest = 0;
$('#demo-project').onclick = async () => {
  const request = ++demoOpenRequest;
  const serviceAtStart = controller.service;
  const revisionAtStart = serviceAtStart?.history?.revisionId;
  const sessionAtStart = controller.activeSessionId;
  const currentContext = () => request === demoOpenRequest && !rack2Workspace &&
    controller.service === serviceAtStart &&
    controller.service?.history?.revisionId === revisionAtStart &&
    controller.activeSessionId === sessionAtStart;
  try {
    if (!currentContext()) throw new Error('Constructeur natif actif : démo refusée.');
    const response = await fetch('../scripts/fixtures/lprep-project-v1.json');
    if (request !== demoOpenRequest) return;
    if (!currentContext()) throw new Error('Projet ou session modifiés pendant le chargement de la démo.');
    if (!response.ok) throw new Error('Démo indisponible.');
    const data = await response.json();
    if (request !== demoOpenRequest) return;
    if (!currentContext()) throw new Error('Projet ou session modifiés pendant le chargement de la démo.');
    const project = prepareDemoProject(data);
    if (!currentContext()) throw new Error('Projet ou session modifiés pendant la préparation de la démo.');
    let result = controller.openDemo(project);
    if (result.status === 'confirmation-required') {
      if (!confirm('Charger la démo à la place du projet courant ? Les modifications non sauvegardées seront perdues.')) return;
      if (!currentContext())
        throw new Error('Projet ou session modifiés pendant la confirmation : démo annulée.');
      result = controller.openDemo(project, { replaceCurrent: true });
    }
    if (result.status === 'opened') {
      selectedChainId = null;
      $('.project-menu').open = false;
      showJsonWorkspace();
    }
    resultNotice(result, 'Démo DRUM/BASS/FX/INSTRUS chargée.');
  } catch (error) {
    // Un chargement devenu ancien n'a pas le droit de masquer le dernier état.
    if (request === demoOpenRequest) notify(error.message, true);
  }
};
const renameFields = [
  { name: '#project-name', action: '#rename-project', commit: name => controller.renameProject(name), message: 'Projet renommé.' },
  { name: '#header-session-name', action: '#rename-session', commit: name => controller.renameActiveSession(name), message: 'Session renommée.' }
];
for (const { name, action, commit, message } of renameFields) {
  const label = $(name);
  function startRename() {
    if (rack2Workspace) { notify('Revenez au projet L-Prep pour le modifier. Le .rack2 natif reste indépendant.', true); return; }
    const menu = label.closest('details');
    const summary = label.parentElement;
    if (summary.querySelector('input')) return;
    menu.open = false;
    const field = document.createElement('input');
    field.className = 'header-name-editor';
    field.setAttribute('aria-label', name === '#project-name' ? 'Nom du projet' : 'Nom de la session');
    const original = label.textContent;
    field.value = original;
    label.hidden = true;
    summary.append(field);
    const stop = () => {
      field.onblur = null;
      field.remove();
      label.hidden = false;
    };
    field.onclick = event => event.stopPropagation();
    field.onblur = stop;
    field.onkeydown = event => {
      if (!['Escape', 'Enter'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const next = field.value.trim();
      if (event.key === 'Enter' && !next) return;
      stop();
      if (event.key === 'Enter' && next !== original) resultNotice(commit(next), message);
      summary.focus({ preventScroll: true });
    };
    field.focus();
    field.select();
  }
  label.ondblclick = event => { event.preventDefault(); startRename(); };
  $(action).onclick = startRename;
}
$('#open-presets').onclick = () => {
  $('#secondary-menu').open = false;
  showView('builder');
  const presets = $('#preset-list');
  if (!presets.hidden) presets.focus();
  else if (rack2Workspace) notify('Enregistrez d’abord un modèle multi-chaînes dans une session JSON.');
  else if (!$('#save-preset')) notify('Sélectionnez une chaîne pour créer un preset.');
  else {
    const toggle = $('#toggle-settings');
    if (toggle.getAttribute('aria-expanded') === 'false') toggle.click();
    $('#save-preset').focus();
  }
};
$('#duplicate-session').onclick = () => resultNotice(controller.duplicateActiveSession(), 'Session dupliquée.');
$('#session-list').onchange = event => {
  if (!rack2Workspace && controller.selectSession(event.target.value)) rememberRecentSession();
  render();
};
const createChainForm = $('#add-chain-menu .chain-create-menu');
createChainForm.elements.role.append(...[...CHAIN_ROLES].map(role => new Option(roleLabels[role], role)));
createChainForm.onsubmit = event => {
  event.preventDefault();
  const { name, role, inputFormat, outputFormat } = createChainForm.elements;
  const sessionId = controller.activeSessionId;
  const value = name.value.trim();
  if (!value) { name.focus(); return; }
  reviewChainName('', { name: value, role: role.value, inputFormat: inputFormat.value, outputFormat: outputFormat.value },
    changes => {
      if (controller.activeSessionId !== sessionId || rack2Workspace) return;
      const previousChainIds = new Set(controller.activeSession.chainOrder);
      const result = controller.createChain({...changes, familyOrder, aliases: colorAliases});
      if (result.status === 'committed') {
        selectedChainId = controller.activeSession.chainOrder.find(id => !previousChainIds.has(id));
        name.value = '';
        $('#add-chain-menu').open = false;
      }
      resultNotice(result, 'Chaîne créée.');
    });
};
for (const button of $$('.panel-tab')) {
  const panel = document.getElementById(button.getAttribute('aria-controls'));
  const preferences = panelPreferences[button.id === 'toggle-settings' ? 'settings' : 'library'];
  function setPanel() {
    panel.hidden = !preferences.open;
    button.setAttribute('aria-expanded', String(preferences.open));
  }
  setPanel();
  button.onclick = () => {
    preferences.open = !preferences.open;
    setPanel();
    rememberPanels();
    renderLibrary();
  };
}
// Les deux filtres de la Vision sont indépendants, cochés initialement.
// Ne pas conserver les anciens onglets du catalogue général dans ce panneau.
for (const control of ['#library-license-active','#library-installation-present']) {
  $(control).onchange = () => { libraryLimit = 40; renderLibrary({ resetScroll:true }); };
}
// COLLECTION-OUVERTURE-28 : l'import explicite de droits ne doit pas écraser
// une sélection plus récente ni des droits modifiés pendant File.text().
// Il n'établit aucune preuve de licence/installation et n'autorise aucun AU.
let collectionImportRequest = 0;
function collectionStorageSnapshot() {
  if (!storage || typeof storage.key !== 'function' ||
      !Number.isSafeInteger(storage.length) || storage.length < 0) {
    throw new Error('Stockage des droits de collection indisponible.');
  }
  const entries = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (typeof key === 'string' && isCollectionStorageKey(key)) {
      entries.push([key, storage.getItem(key)]);
    }
  }
  // localStorage ne garantit pas l'ordre d'énumération des clés.
  entries.sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
  return JSON.stringify(entries);
}
if (window.location.protocol === 'lprep:') {
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = '.json,application/json';
  picker.hidden = true;
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'import-catalog-rights';
  button.textContent = 'Importer ma collection PluginLib';
  button.title = 'Importer les droits depuis un export JSON PluginLib';
  button.onclick = () => picker.click();
  $('#plugin-library .library-filters-status').after(button, picker);
  picker.onchange = async () => {
    const file = picker.files?.[0];
    if (!file) return; // Une annulation ne remplace pas l'import déjà engagé.
    picker.value = ''; // Permet de sélectionner de nouveau le même fichier.
    const request = ++collectionImportRequest;
    try {
      if (!catalog) throw new Error('Catalogue indisponible.');
      if (file.size > 20 * 1024 * 1024) {
        throw new Error('Fichier trop volumineux (20 Mo maximum).');
      }
      const selectedCatalog = catalog;
      const selectedRights = collectionStorageSnapshot();
      const data = JSON.parse(await file.text());
      if (request !== collectionImportRequest) return;
      if (catalog !== selectedCatalog || collectionStorageSnapshot() !== selectedRights) {
        throw new Error('Le catalogue ou les droits ont changé pendant la lecture : import annulé.');
      }
      importCatalogRights(selectedCatalog, storage, data);
      if (ilokCSVDocument?.rights) invalidateILokRightsPlan();
      renderLibrary({resetScroll:true});
      notify('Droits de collection importés.');
    } catch (error) {
      if (request === collectionImportRequest) notify(error.message, true);
    }
  };
}

function libraryFilterChanged() {
  libraryLimit = 40;
  renderLibrary({ resetScroll: true });
}
librarySort.onchange = () => {
  librarySortPreference = librarySort.value;
  try { storage?.setItem(librarySortKey, librarySortPreference); } catch { /* Préférence de session. */ }
  libraryFilterChanged();
};
$('#plugin-search').oninput = libraryFilterChanged;
treatmentFilter.onchange = () => { refreshFamilies(); libraryFilterChanged(); };
familyFilter.onchange = libraryFilterChanged;
window.addEventListener('storage', event => {
  if (isCollectionStorageKey(event.key)) {
    resetILokPilot();
    ilokImportV1.refresh();
    if (ilokCSVDocument?.rights) {
      invalidateILokRightsPlan();
      refreshILokPilot();
    }
    renderLibrary();
  }
});
window.addEventListener('online', () => { renderChains(); renderLibrary(); });
window.addEventListener('focus', () => {
  if (!$('#plugin-library').hidden || $('#ilok-v1-dialog').open || $('#ilok-csv-preview-dialog').open)
    renderLibrary();
});
$('#clear-patch').onclick = () => {
  if (rack2Workspace) {
    try {
      const workspace = rack2Workspace;
      const plan = workspace.previewClearPatch();
      if (!plan.connections.length) return;
      if (!confirm(`CLEAR PATCH retirera les ${plan.connections.length} connexions audio de cette copie.\n\nLes chaînes, plugins, états et métadonnées restent conservés. Continuer ?`)) return;
      nativeApplyChange(() => {
        if (rack2Workspace !== workspace) throw new Error('La session a changé. Recalcule ClearPatch.');
        plan.apply();
        nativePatchBatch = null;
        notify(`${plan.connections.length} connexion(s) audio retirée(s). La session non raccordée peut être exportée.`);
      });
    } catch (error) { notify(error.message, true); }
    return;
  }
  const plan = controller.previewClearPatch();
  const kept = plan.kept.map(({ label, reason }) => `• ${label} — ${reason}`).join('\n');
  if (!plan.removable.length) {
    if (kept) alert(`Aucune liaison modifiable. Liaisons conservées :\n${kept}`);
    else notify('Aucune affectation modifiable dans cette session.');
    return;
  }
  const connections = plan.removable.map(({ label }) => `• ${label}`).join('\n');
  if (!confirm(`Retirer les affectations suivantes ?\n\n${connections}${kept ? `\n\nLiaisons conservées :\n${kept}` : ''}`)) return;
  resultNotice(controller.clearPatch(plan.removable.map(item => item.id)),
    `${plan.removable.length} liaison(s) retirée(s). ${plan.kept.length} liaison(s) protégée(s) conservée(s).`);
};
$('#propose-patch').onclick = () => { controller.proposePatch(); renderPatch(); };
$('#undo').onclick = () => resultNotice(controller.undo(), 'Modification annulée.'); $('#redo').onclick = () => resultNotice(controller.redo(), 'Modification rétablie.');
// L-Prep : navigation globale des chaînes (V2.2)
// Les flèches fonctionnent dans le constructeur, quel que soit le dernier clic.
// On les laisse au navigateur dans les champs, menus et fenêtres de dialogue.
document.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) ||
      event.defaultPrevented || event.isComposing || event.ctrlKey ||
      event.metaKey || event.altKey || event.shiftKey ||
      !$('#builder-view').classList.contains('active') ||
      $('.center').classList.contains('patch-open') ||
      !$('#full-library-view').hidden ||
      document.querySelector('dialog[open]') ||
      document.querySelector('.topbar details[open]')) return;

  if (event.target instanceof Element && event.target.closest(
    'input, textarea, select, [contenteditable], [role="separator"], ' +
    '[role="slider"], [role="spinbutton"], [role="combobox"], ' +
    '[role="listbox"], [role="menu"]'
  )) return;

  const order = rack2Workspace ? rack2Workspace.chains.map(chain => chain.id) :
    (controller.activeSession?.chainOrder || []);
  const index = order.indexOf(selectedChainId);
  if (index < 0) return;
  const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
  const nextId = order[index + delta];
  if (!nextId) return;

  event.preventDefault();
  const headerHadFocus = document.activeElement?.matches('.chain-label button');
  resetChainSelection(nextId);
  renderSelection();
  const nextButton = [...document.querySelectorAll('.chain-row')]
    .find(row => row.dataset.chain === nextId)?.querySelector('.chain-label button');
  if (headerHadFocus) nextButton?.focus({ preventScroll: true });
  nextButton?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
});

// V3 : raccourcis Undo / Redo sur Mac, hors champs de saisie.
document.addEventListener('keydown', event => {
  if (!event.metaKey || event.ctrlKey || event.altKey ||
      event.key.toLowerCase() !== 'z' || event.defaultPrevented ||
      event.isComposing) return;

  if (!$('#builder-view').classList.contains('active') || rack2Workspace ||
      document.querySelector('dialog[open]')) return;

  if (event.target instanceof Element &&
      event.target.closest('input, textarea, select, [contenteditable]')) return;

  event.preventDefault();
  (event.shiftKey ? $('#redo') : $('#undo')).click();
});

const updateAutosave = createProjectAutosave((service, revisionId) => saveProject({ service, revisionId }));
let saveRequest;
function renderSaveStatus() {
  const button = $('#save-project');
  const indicator = $('#project-save-status');
  if (rack2Workspace) {
    updateAutosave(null);
    indicator.hidden = true;
    button.disabled = false;
    button.dataset.state = rack2Workspace.dirty ? 'dirty' : 'saved';
    button.title = 'Télécharger une nouvelle copie native .rack2 (original intact)';
    button.setAttribute('aria-label', button.title);
    return;
  }
  indicator.hidden = false;
  const request = saveRequest?.service === controller.service ? saveRequest : null;
  const revisionId = controller.service?.history?.revisionId;
  const currentRequest = request?.state === 'pending' || request?.revisionId === revisionId ? request : null;
  const state = currentRequest?.state || (!controller.lastRevisionId || controller.hasUnsavedChanges ? 'dirty' : 'saved');
  const descriptions = { dirty: 'Modifications non enregistrées', saved: 'Travail enregistré dans L-Prep',
    pending: 'Enregistrement…', error: 'Échec de sauvegarde' };
  if (indicator.textContent !== descriptions[state]) indicator.textContent = descriptions[state];
  const eligible = state === 'dirty' && controller.hasUnsavedChanges && !projectVersionsDialog.open;
  updateAutosave(eligible ? controller.service : null, revisionId);
  button.dataset.state = state;
  button.title = descriptions[state];
  button.setAttribute('aria-label', `Sauvegarder. ${descriptions[state]}`);
  button.disabled = state === 'pending';
}
// PROJET-SAUVEGARDE-32 : une sauvegarde peut finir après une autre ouverture.
// Les écritures restent celles du moteur de révisions ; seule la notification
// et la référence de la session courante sont conditionnées au contexte.
$('#save-project').onclick = () => saveProject();
async function saveProject(automatic = null) {
  if (automatic && (rack2Workspace || projectVersionsDialog.open ||
      automatic.service !== controller.service || automatic.revisionId !== controller.service.history.revisionId ||
      !controller.hasUnsavedChanges)) return;
  if (rack2Workspace) { saveRack2WorkspaceCopy(); return; }
  if (saveRequest?.service === controller.service && saveRequest.state === 'pending') return;
  const request = { service: controller.service, revisionId: controller.service.history?.revisionId, state: 'pending' };
  saveRequest = request;
  const currentContext = () => saveRequest === request && !rack2Workspace &&
    controller.service === request.service;
  renderSaveStatus();
  try {
    const record = await controller.save({ canSave: () => currentContext() &&
      (!automatic || automatic.revisionId === controller.service.history.revisionId) });
    if (!currentContext()) return;
    if (controller.lastRevisionId === record.revisionId) rememberRevision(record.revisionId);
    const savedButDirty = controller.hasUnsavedChanges;
    const message = savedButDirty ?
      'Révision enregistrée ; de nouvelles modifications restent à sauvegarder.' :
      'Révision sauvegardée localement.';
    // Do not label a committed revision as a failed save if retention alone
    // could not finish. The next save must use the newly committed parent.
    if (!automatic || record.retentionWarning)
      notify(record.retentionWarning ? `${message} ${record.retentionWarning.message}` : message);
    renderSaved();
  } catch (error) {
    if (!currentContext()) return;
    if (error.diagnostics?.some(issue => issue.code === 'revision.stale')) return;
    request.state = 'error';
    notify(error.message, true);
  } finally {
    if (saveRequest === request && request.state !== 'error') saveRequest = null;
    renderSaveStatus();
  }
}
$('#export-project').onclick = () => download(`${controller.project.name.replace(/\W+/g, '-')}.lprep.json`, controller.exportJSON());
// L-Prep / LiveProfessor : inspection binaire indépendante du modèle éditable.
// Les fichiers sont lus localement, sans modifier une session ni sauvegarder de données.
$('#inspect-rack2').onclick = () => {
  $('.project-menu[open]')?.removeAttribute('open');
  $('#open-rack2-file').click();
};
$('#close-rack2-preview').onclick = () => $('#rack2-preview-dialog').close();
let rack2Native = null; // Session source en mémoire uniquement : jamais dans le stockage L-Prep.
function copyRack2Name(sourceName) {
  const now = new Date();
  const stamp = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')].join('') + '-' +
    [now.getHours(), now.getMinutes(), now.getSeconds()].map(n => String(n).padStart(2, '0')).join('');
  const unique = String(now.getMilliseconds()).padStart(3, '0') + '-' +
    (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().slice(0, 6) : String(Math.random()).slice(2, 8));
  return sourceName.replace(/\.rack2$/i, '').replace(/[^a-zA-Z0-9À-ÿ._-]+/g, '_').slice(0, 100) +
    '-LPrep-COPIE-' + stamp + '-' + unique + '.rack2';
}
function downloadRack2Copy(name, bytes) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// Mode constructeur natif .rack2 : n'utilise JAMAIS le contrôleur JSON de L-Prep.
// Les opérations non prises en charge sont inertes plutôt que simulées.
function rack2NativeChrome(open) {
  // Les deux moteurs de données partagent désormais le constructeur original.
  // Ce mode interdit les opérations qui pourraient modifier le projet JSON ou un état LP opaque.
  editor.classList.toggle('rack2-workspace-active', open);
  $('#builder-content').hidden = false;
  $('#patch-view').hidden = false;
  $('#patch-view').inert = true;
  $('#rack2-workspace').hidden = !open;
  $('#session-menu').inert = open;
  $('#saved-projects').inert = open;
  $('#project-versions').inert = open;
  $('#secondary-menu').inert = open;
  $('#plugin-library').inert = open;
  $('#plugin-library').setAttribute('aria-disabled', String(open));
  // INSERT-03 : la bibliothèque est consultable en natif, mais seul le dialogue
  // de donneurs permet l'ajout. Les dépôts du catalogue restent interdits.
  if (open) {
    $('#plugin-library').inert = false;
    $('#plugin-library').setAttribute('aria-disabled', 'false');
  }
  renderLibrary();
  for (const id of ['new-project', 'rename-project', 'open-project', 'export-project',
    'demo-project', 'target-machine', 'sample-rate', 'undo', 'redo']) {
    const node = document.getElementById(id);
    if (node) node.disabled = open;
  }
  $('#add-chain-menu').hidden = open;
  $('#preset-list').hidden = open || !controller.activeSession || !controller.presets.list().length;
  $('#session-creation-warning').hidden = open;
  if (!open) {
    $('#target-machine').disabled = !controller.activeSession;
    $('#sample-rate').disabled = !controller.activeSession;
    $('#patch-view').inert = true;
  }
}
const rack2DepartureDialog = $('#rack2-departure-dialog');
function confirmRack2Departure(workspace, proceed) {
  if (!workspace?.dirty) { proceed(); return; }
  if (rack2DepartureDialog.open) return;
  const status = $('#rack2-departure-status');
  const save = $('#rack2-departure-save');
  const discard = $('#rack2-departure-discard');
  const continueButton = $('#rack2-departure-continue');
  status.textContent = 'Enregistrer les modifications dans une nouvelle copie .rack2 ?';
  save.hidden = discard.hidden = false;
  continueButton.hidden = true;
  const leave = () => {
    rack2DepartureDialog.close();
    if (rack2Workspace === workspace) proceed();
  };
  save.onclick = () => {
    if (rack2Workspace !== workspace) { rack2DepartureDialog.close(); return; }
    const fileName = saveRack2WorkspaceCopy();
    if (!fileName) {
      status.textContent = "L’export a échoué. La session est toujours ouverte.";
      return;
    }
    status.textContent = `Vérifie que le téléchargement de « ${fileName} » est terminé avant de continuer.`;
    save.hidden = discard.hidden = true;
    continueButton.hidden = false;
    continueButton.focus();
  };
  discard.onclick = leave;
  continueButton.onclick = leave;
  $('#rack2-departure-cancel').onclick = () => rack2DepartureDialog.close();
  rack2DepartureDialog.showModal();
}

window.addEventListener('beforeunload', event => {
  if (!rack2Workspace?.dirty) return;
  event.preventDefault();
  event.returnValue = '';
});

function showRack2Workspace() {
  if (!rack2Native) return;
  try {
    // Prévalidation binaire intégrale : refus avant toute modification visuelle.
    const pending = rack2Native;
    const candidate = new Rack2Workspace(rack2Native.source, rack2Native.fileName);
    confirmRack2Departure(rack2Workspace, () => {
      if (rack2Native === pending) activateRack2Workspace(candidate);
    });
  } catch (error) { notify(`Ouverture dans le constructeur refusée : ${error.message}`, true); }
}
function activateRack2Workspace(candidate) {
  rack2Workspace = candidate;
  document.body.dataset.workspaceMode = 'native';
  $('#rack2-export-status').textContent = '';
  rack2VisualLinks.begin(candidate);
  selectedSessionKey = null;
  resetChainSelection(candidate.chains[0]?.id || null);
  $('#rack2-preview-dialog').close();
  $('#rack2-native-dialog').close();
  showView('builder');
  if (!$('#full-library-view').hidden) setFullLibraryOpen(false);
  for (const menu of headerMenus) menu.open = false;
  rack2NativeChrome(true);
  renderRack2Workspace();
}
$('#new-rack2-session').onclick = async () => {
  const request = ++rack2OpenRequest;
  const workspace = rack2Workspace;
  const service = controller.service;
  const revision = service?.history.revisionId;
  const mode = document.body.dataset.workspaceMode;
  const current = () => request === rack2OpenRequest && workspace === rack2Workspace &&
    service === controller.service && revision === service?.history.revisionId &&
    mode === document.body.dataset.workspaceMode;
  try {
    const response = await fetch(new URL('./assets/session-vierge.rack2', import.meta.url));
    if (!response.ok) throw new Error('Base native indisponible.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (await sha256Rack2(bytes) !== '4c398d2277de25c90a55d37b54d154ee27cf69a891bc9235f46d239a753baca7')
      throw new Error('L’empreinte de la base native ne correspond pas.');
    if (!current()) return;
    const candidate = new Rack2Workspace(bytes, 'Nouvelle-session.rack2');
    if (candidate.chains.length || candidate.summary.pluginCount || candidate.connections.length)
      throw new Error('La base de création native doit être vierge.');
    confirmRack2Departure(workspace, () => {
      if (!current()) return;
      openSessionDraft({ workspace: candidate, pendingNative: true,
        source: bytes, fileName: candidate.fileName, canUse: current });
    });
  } catch (error) {
    if (current()) notify(`Nouvelle session .rack2 refusée : ${error.message}`, true);
  }
};
function closeRack2Workspace() {
  if (!rack2Workspace) return;
  confirmRack2Departure(rack2Workspace, leaveRack2Workspace);
}
function leaveRack2Workspace() {
  rack2Workspace = null;
  nativePatchBatch = null;
  rack2VisualLinks.end();
  selectedSessionKey = null;
  resetChainSelection();
  rack2NativeChrome(false);
  document.body.dataset.workspaceMode = jsonWorkspaceVisible ? 'json' : 'home';
  showView(jsonWorkspaceVisible ? 'builder' : 'welcome');
  render();
}
function saveRack2WorkspaceCopy() {
  if (!rack2Workspace) return;
  try {
    const bytes = rack2Workspace.toRack2Copy();
    const fileName = copyRack2Name(rack2Workspace.fileName);
    downloadRack2Copy(fileName, bytes);
    const status = $('#rack2-export-status');
    status.textContent = 'Copie .rack2 exportée';
    status.title = fileName;
    $('#rack2-workspace-error').textContent = '';
    notify('Nouvelle copie native .rack2 téléchargée. Original intact ; à vérifier dans LiveProfessor.');
    return fileName;
  } catch (error) {
    $('#rack2-workspace-error').textContent = error.message;
    notify(error.message, true);
  }
}
function nativeText(tag, className, value) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.textContent = value;
  return el;
}
function nativeApplyChange(action) {
  try { action(); renderRack2Workspace(); }
  catch (error) { notify(error.message, true); renderNativeSelection(); }
}
function nativeColorOptions(root, chain) {
  root.replaceChildren();
  const legend = nativeText('legend', '', 'Couleur');
  const options = document.createElement('div');
  options.className = 'chain-color-options';
  for (const [title, color] of chainColorPresets) {
    if (!/^#[0-9a-f]{6}$/i.test(color)) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chain-color-swatch';
    button.title = title;
    button.setAttribute('aria-label', title);
    button.setAttribute('aria-pressed', String(color.toLowerCase() === chain.color?.toLowerCase()));
    button.style.setProperty('--swatch', color);
    button.onclick = () => nativeApplyChange(() => rack2Workspace.recolor(chain.id, color));
    options.append(button);
  }
  const custom = document.createElement('label');
  custom.className = 'chain-color-custom';
  custom.title = 'Couleur personnalisée';
  const input = document.createElement('input');
  input.type = 'color';
  input.setAttribute('aria-label', 'Couleur personnalisée');
  input.value = /^#[0-9a-f]{6}$/i.test(chain.color || '') ? chain.color : '#6574d8';
  input.onchange = () => nativeApplyChange(() => rack2Workspace.recolor(chain.id, input.value));
  custom.append(nativeText('span', '', '＋'), input);
  if (!chainColorPresets.some(([, color]) => color.toLowerCase() === chain.color?.toLowerCase())) {
    custom.classList.add('current');
    custom.style.setProperty('--swatch', input.value);
  }
  options.append(custom);
  root.append(legend, options);
}
const RACK2_INPUT_ID = '0100000000000000';
const RACK2_OUTPUT_ID = '0200000000000000';

function nativeHardwarePorts(chain) {
  const edges = rack2Workspace.connections;
  const sorted = v => [...new Set(v)].sort((a, b) => a - b);
  return {
    inputs: sorted(edges.filter(e =>
      e.fromId === RACK2_INPUT_ID && e.toId === chain.id
    ).map(e => e.fromChannel)),
    outputs: sorted(edges.filter(e =>
      e.fromId === chain.id && e.toId === RACK2_OUTPUT_ID
    ).map(e => e.toChannel))
  };
}

function renderNativeSelection() {
  if (!rack2Workspace) return;
  const chains = rack2Workspace.chains;
  const chain = chains.find(value => value.id === selectedChainId);
  decorateChainSelection();
  const container = $('#settings-content');
  if (selectedChainIds.size > 1) {
    renderMultiChainSettings(chains.filter(value => selectedChainIds.has(value.id)), true);
    return;
  }
  if (!chain) { container.textContent = 'Sélectionnez une chaîne.'; return; }
  const ports = nativeHardwarePorts(chain);
  // Le panneau standard des réglages conserve sa place et sa largeur d'origine.
  // Noms, couleurs, ordre et destinations utilisent le moteur natif.
  container.innerHTML = `<form class="chain-settings-form rack2-native-settings">
    <label>Nom<input name="name" type="text" value="${escapeHtml(chain.name)}" required maxlength="128"></label>
    <label>Format d’entrée<input value="${escapeHtml(chain.inputFormat)}" disabled></label>
    <label>Format de sortie<input value="${escapeHtml(chain.outputFormat)}" disabled></label>
    <fieldset class="chain-colors"></fieldset>
    <fieldset class="chain-settings-patch"><legend>Patch de la chaîne</legend>
      <div class="settings-patch-sides"></div>
      <small>Clic : choisir le routage. Option + clic : vider uniquement le canal IN/OUT visé.</small>
    </fieldset>
    <div class="rack2-native-reorder" role="group" aria-label="Ordre de la chaîne">
      <button type="button" data-direction="-1"${chain.order === 0 ? ' disabled' : ''}>↑ Monter</button>
      <button type="button" data-direction="1"${chain.order === chains.length - 1 ? ' disabled' : ''}>↓ Descendre</button>
    </div>
    <button type="submit" class="primary">Appliquer le nom</button>
    <small>Plugins, formats et snapshots préservés. Destinations audio limitées ; export vers une copie distincte.</small>
  </form>`;
  const form = container.querySelector('form');
  nativeColorOptions(form.querySelector('.chain-colors'), chain);
  const nativeRow = rack2QuickPatchRows(chains, rack2Workspace.connections).find(row => row.chain.chainId === chain.id);
  const patchRoot = form.querySelector('.settings-patch-sides');
  if (nativeRow) {
    patchRoot.innerHTML = `<section><b>IN</b>${patchSide(nativeRow.input, 'input')}</section>
      <section><b>OUT</b>${patchSide(nativeRow.output, 'output')}</section>`;
    bindNativePatchSlots(patchRoot, nativeRow.chain);
  }
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'rack2-remove-empty-chain';
  remove.textContent = 'Supprimer cette chaîne vide';
  remove.disabled = !rack2Workspace.canRemoveEmptyChain(chain.id);
  remove.title = remove.disabled ? 'Disponible uniquement sur une chaîne au format documenté, vide et non patchée.' :
    'Supprimer la chaîne native vide dans la copie de travail';
  remove.onclick = () => nativeRemoveEmptyMonoChain(chain);
  form.append(remove);
  form.onsubmit = event => {
    event.preventDefault();
    nativeApplyChange(() => rack2Workspace.rename(chain.id, form.elements.name.value));
  };
  for (const button of form.querySelectorAll('[data-direction]')) {
    button.onclick = () => nativeApplyChange(() => rack2Workspace.move(chain.id, Number(button.dataset.direction)));
  }
}
function nativePatchIndicator(chain) {
  const data = rack2QuickPatchRows(rack2Workspace.chains, rack2Workspace.connections)
    .find(row => row.chain.chainId === chain.id);
  const indicator = patchIndicator({ chainId: chain.id, name: chain.name }, data);
  // Narrow vertical strips show connection counts; full routing stays in title/Patch.
  const sides = indicator.querySelectorAll('.patch-indicator-sides > span');
  for (const [index, direction] of ['input', 'output'].entries()) {
    const routes = sides[index]?.querySelectorAll('.patch-indicator-route') || [];
    const lanes = patchLanes(data[direction], direction);
    routes.forEach((route, laneIndex) => {
      const count = lanes[laneIndex]?.routes?.length || 0;
      if (count <= 1) return;
      const compact = route.querySelector('.routing-compact');
      if (compact) compact.textContent = `${patchNumber(lanes[laneIndex].position)}\u00b7\u00d7${count}`;
    });
  }
  return indicator;
}
// LOT-BIB-02 : observations AU/VST3 conservées dans le navigateur et
// rapprochées uniquement après confirmation explicite d'une fiche existante.
// Aucun état de licence/instance LP n'est modifié, aucun deuxième catalogue.
// INVENTAIRE-ASSOCIATIONS-29 : keep the exact persisted source revision.
// Linking/unlinking from stale memory must never silently replace changes
// saved by another L-Prep tab (localStorage has no cross-tab CAS operation).
let personalLibraryLoadError = null;
let personalLibraryState;
let personalLibraryPersistedRaw = null;
loadPersonalInstallations();
function loadPersonalInstallations() {
  try {
    const before = storage?.getItem(PERSONAL_INSTALLATIONS_KEY);
    personalLibraryState = readPersonalInstallations(storage);
    const after = storage?.getItem(PERSONAL_INSTALLATIONS_KEY);
    if (before !== after) throw new Error('La bibliothèque a changé pendant son ouverture. Recharger L-Prep.');
    personalLibraryPersistedRaw = after;
    personalLibraryLoadError = null;
  } catch (error) {
    personalLibraryLoadError = error.message;
    personalLibraryState = {schema:1,kind:'lprep-personal-installations',inventory:null,links:[]};
  }
}
let localInstallations = personalLibraryState.inventory;
let selectedInstallationUnits = [];
let localInstallationPendingOnly = false;
let localInstallationOffset = 0;
const LOCAL_INSTALLATION_PAGE_SIZE = 100;

function closeInstallationLinkEditor() {
  selectedInstallationUnits = [];
  localLinkPanel.hidden = true;
}

const localLinkPanel = $('#local-installations-link-panel');
const localLinkComponent = $('#local-installations-link-component');
const localLinkProduct = $('#local-installations-link-product');
const localLinkSearch = $('#local-installations-link-search');
const localLinkInfo = $('#local-installations-link-info');
const localLinkConfirm = $('#local-installations-link-confirm');
const localLinkRemove = $('#local-installations-link-remove');

function commitPersonalLibrary(next) {
  if (personalLibraryLoadError) throw new Error(
    `Sauvegarde existante illisible (${personalLibraryLoadError}) : aucune donnée écrasée.`);
  // A single-key localStorage write is atomic, but comparing the old content
  // and writing the new one is NOT a cross-tab transaction. Refuse known drift.
  if (!storage || typeof storage.getItem !== 'function')
    throw new Error('Stockage local indisponible : aucune association enregistrée.');
  const currentRaw = storage.getItem(PERSONAL_INSTALLATIONS_KEY);
  if (currentRaw !== personalLibraryPersistedRaw)
    throw new Error('La bibliothèque a changé dans un autre onglet : recharger L-Prep avant toute modification.');
  // Validation et écriture unique avant de changer les données en mémoire.
  const saved = writePersonalInstallations(storage, next);
  personalLibraryPersistedRaw = JSON.stringify(saved);
  personalLibraryState = saved;
  localInstallations = saved.inventory;
  return saved;
}
function updateInstallationAssociationEditor() {
  const unitKey = localLinkComponent.value;
  const link = personalLibraryState.links.find(x => x.key === unitKey);
  const selectedUnit = selectedInstallationUnits.find(x => x.key === unitKey && x.linkable);
  localLinkConfirm.disabled = !selectedUnit || !catalog || !localLinkProduct.value || !!link;
  localLinkRemove.disabled = !link;
  localLinkInfo.textContent = link
    ? `Déjà associée à ${catalogById.get(link.productId)?.name || link.productId}. Dissocier explicitement avant de changer de fiche.`
    : selectedUnit ? 'Confirmer l’association à la fiche choisie. Ce choix ne confirme aucune licence.'
      : 'Choisir une déclaration AU identifiée ou un bundle VST3.';
}
function updateInstallationProducts() {
  const needle = localLinkSearch.value.trim().normalize('NFD')
    .replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('fr');
  localLinkProduct.replaceChildren(new Option('Choisir une fiche existante…',''));
  if (catalog && needle.length >= 2) {
    const candidates = catalog.plugins.filter(p => p && !p.exclude && !p.duplicateOf &&
      p.recordType !== 'instrument' &&
      [p.name,p.vendor,...(p.aliases||[])].some(value => typeof value === 'string' &&
        value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('fr').includes(needle)));
    for (const p of candidates.slice(0,80))
      localLinkProduct.add(new Option(`${p.vendor || 'Fabricant inconnu'} · ${p.name}`,p.id));
  }
  updateInstallationAssociationEditor();
}
function openInstallationLinkEditor(units) {
  selectedInstallationUnits = units;
  localLinkPanel.hidden = false;
  localLinkComponent.replaceChildren(new Option('Choisir une déclaration…',''));
  for (const unit of units) {
    const option = new Option(`${unit.format} · ${unit.label}${unit.linkable ? '' : ' (identité ambiguë)'}`,unit.key);
    option.disabled = !unit.linkable;
    localLinkComponent.add(option);
  }
  localLinkComponent.value = '';
  localLinkSearch.value = '';
  updateInstallationProducts();
  localLinkComponent.focus();
}
function renderLocalInstallations() {
  const status = $('#local-installations-status');
  const list = $('#local-installations-results');
  const review = $('#local-installations-review');
  const pages = $('#local-installations-pages');
  list.replaceChildren();
  review.hidden = true;
  pages.hidden = true;
  if (personalLibraryLoadError) {
    status.textContent = `Données conservées mais non chargeables : ${personalLibraryLoadError}. Aucun remplacement automatique.`;
    return;
  }
  if (!localInstallations) { status.textContent = 'Aucun inventaire chargé ou sauvegardé.'; return; }
  const criteria = {
    query:$('#local-installations-search').value,
    format:$('#local-installations-format').value,
    limit: LOCAL_INSTALLATION_PAGE_SIZE,
    pendingOnly: localInstallationPendingOnly
  };
  let result = searchInstallationReview(personalLibraryState, { ...criteria, offset: localInstallationOffset });
  if (localInstallationOffset > 0 && localInstallationOffset >= result.matches) {
    localInstallationOffset = Math.max(0, Math.floor((result.matches - 1) / LOCAL_INSTALLATION_PAGE_SIZE) * LOCAL_INSTALLATION_PAGE_SIZE);
    result = searchInstallationReview(personalLibraryState, { ...criteria, offset: localInstallationOffset });
  }
  const counts = localInstallations.counts;
  const summary = personalInstallationSummary(personalLibraryState);
  review.hidden = !summary.pendingCount && !localInstallationPendingOnly;
  review.textContent = localInstallationPendingOnly ? 'Voir tout l’inventaire' : 'Voir les observations à vérifier';
  status.textContent = `${counts.AU} AU · ${counts.VST3} VST3 · ${counts.total} bundles. ` +
    `${summary.linkedCount} observation(s) associée(s), ${summary.pendingCount} à vérifier, ` +
    `${summary.historicalLinks} association(s) historique(s) non observée(s). ` +
    `${result.matches} résultat(s). ` +
    `${localInstallations.complete ? 'Scan terminé.' : 'Scan partiel : absence non concluante.'} ` +
    'Aucune licence ni compatibilité attestée.';
  pages.hidden = result.matches <= LOCAL_INSTALLATION_PAGE_SIZE;
  $('#local-installations-prev').disabled = localInstallationOffset === 0;
  $('#local-installations-next').disabled = localInstallationOffset + result.rows.length >= result.matches;
  $('#local-installations-page').textContent = `${localInstallationOffset + 1}–${localInstallationOffset + result.rows.length} sur ${result.matches}`;
  for (const { entry, units, pending, linked } of result.rows) {
    const li = document.createElement('li');
    li.append(nativeText('strong','',entry.reportedName || entry.bundleName));
    li.append(nativeText('small','',`${entry.format} · ${entry.bundleName}` +
      (entry.bundleId ? ` · ${entry.bundleId}` : '') +
      ` · ${pending} observation(s) à vérifier`));
    if (linked.length) li.append(nativeText('small','',`Associé manuellement : ` + linked.map(link =>
      catalogById.get(link.productId)?.name || link.productId).join(', ')));
    if (units.some(unit=>!unit.linkable)) li.append(nativeText('small','', 'Déclaration ambiguë ou incomplète. Association indisponible.'));
    if (units.some(unit=>unit.linkable)) {
      const action = nativeText('button','','Examiner les déclarations…');
      action.type = 'button';
      action.onclick = () => openInstallationLinkEditor(units);
      li.append(action);
    }
    list.append(li);
  }
  if (!result.rows.length) list.append(nativeText('li','',localInstallationPendingOnly ?
    'Aucune observation à vérifier avec ces critères.' : 'Aucun bundle ne correspond à ces critères.'));
}

function openLocalInstallations(pendingOnly) {
  const dialog = $('#local-installations-dialog');
  localInstallationPendingOnly = pendingOnly;
  localInstallationOffset = 0;
  if (pendingOnly) {
    $('#local-installations-search').value = '';
    $('#local-installations-format').value = '';
  }
  renderLocalInstallations();
  if (!dialog.open) dialog.showModal();
}
$('#open-local-installations').onclick = () => openLocalInstallations(false);
$('#library-review-installations').onclick = () => openLocalInstallations(true);
$('#local-installations-close').onclick = () => $('#local-installations-dialog').close();
$('#local-installations-dialog').onclose = closeInstallationLinkEditor;
function refreshInstallationReview() {
  localInstallationOffset = 0;
  closeInstallationLinkEditor();
  renderLocalInstallations();
}
$('#local-installations-review').onclick = () => {
  localInstallationPendingOnly = !localInstallationPendingOnly;
  refreshInstallationReview();
};
$('#local-installations-search').oninput = refreshInstallationReview;
$('#local-installations-format').onchange = refreshInstallationReview;
$('#local-installations-prev').onclick = () => {
  localInstallationOffset -= LOCAL_INSTALLATION_PAGE_SIZE;
  closeInstallationLinkEditor();
  renderLocalInstallations();
};
$('#local-installations-next').onclick = () => {
  localInstallationOffset += LOCAL_INSTALLATION_PAGE_SIZE;
  closeInstallationLinkEditor();
  renderLocalInstallations();
};
localLinkComponent.onchange = updateInstallationAssociationEditor;
localLinkSearch.oninput = updateInstallationProducts;
localLinkProduct.onchange = updateInstallationAssociationEditor;
$('#local-installations-link-cancel').onclick = closeInstallationLinkEditor;
localLinkConfirm.onclick = () => {
  try {
    const next = confirmPersonalInstallationLink(personalLibraryState,localLinkComponent.value,
      localLinkProduct.value,catalog);
    commitPersonalLibrary(next);
    closeInstallationLinkEditor();
    renderLocalInstallations();
    renderLibrary();
  } catch (error) { localLinkInfo.textContent = `Association refusée : ${error.message}`; }
};
localLinkRemove.onclick = () => {
  if(!localLinkComponent.value || !confirm('Dissocier cette observation de la fiche ? Les droits de licence ne seront pas modifiés.'))return;
  try {
    commitPersonalLibrary(removePersonalInstallationLink(personalLibraryState,localLinkComponent.value));
    updateInstallationAssociationEditor();
    renderLocalInstallations();
    renderLibrary();
  } catch (error) {localLinkInfo.textContent=`Dissociation refusée : ${error.message}`;}
};
// INVENTAIRE-OUVERTURE-27 : une lecture différée ne doit jamais remplacer un
// inventaire plus récent ni une association modifiée pendant la sélection.
let installationImportRequest = 0;
$('#local-installations-file').onchange = async event => {
  const file = event.target.files?.[0];
  if (!file) return; // Annuler le sélecteur ne révoque pas l'import en cours.
  event.target.value = ''; // Même fichier à nouveau sélectionnable avant toute attente.
  const request = ++installationImportRequest;
  const stateAtSelection = personalLibraryState;
  let rawAtSelection;
  try {
    rawAtSelection = storage?.getItem(PERSONAL_INSTALLATIONS_KEY);
    if (file.size > 20 * 1024 * 1024) throw new Error('Fichier trop volumineux (20 Mo maximum).');
    const parsed = JSON.parse(await file.text());
    if (request !== installationImportRequest) return;
    const accepted = validateLocalInstallationsExport(parsed);
    // Le stockage est partagé entre onglets, alors que l'état UI peut être en
    // mémoire : comparer les deux avant toute écriture, sans écraser un scan
    // ou une association enregistrés pendant la lecture.
    if (personalLibraryState !== stateAtSelection ||
        storage?.getItem(PERSONAL_INSTALLATIONS_KEY) !== rawAtSelection)
      throw new Error('La bibliothèque locale a changé pendant la lecture : import annulé.');
    commitPersonalLibrary(replacePersonalInstallationsScan(personalLibraryState,accepted));
    $('#local-installations-search').disabled = false;
    $('#local-installations-format').disabled = false;
    $('#local-installations-search').value = '';
    $('#local-installations-format').value = '';
    refreshInstallationReview();
    renderLibrary();
  } catch (error) {
    if (request === installationImportRequest)
      $('#local-installations-status').textContent = `Import refusé : ${error.message}`;
  }
};
// Un précédent inventaire valide est repris sans réimport après redémarrage.
function updateInstallationSearchAvailability() {
  const disabled = !localInstallations || !!personalLibraryLoadError;
  $('#local-installations-search').disabled = disabled;
  $('#local-installations-format').disabled = disabled;
}
updateInstallationSearchAvailability();
window.addEventListener('storage', event => {
  if (event.key !== null && event.key !== PERSONAL_INSTALLATIONS_KEY) return;
  const interrupted = !localLinkPanel.hidden;
  loadPersonalInstallations();
  localInstallations = personalLibraryState.inventory;
  updateInstallationSearchAvailability();
  refreshInstallationReview();
  if (interrupted && !personalLibraryLoadError)
    $('#local-installations-status').append(' Inventaire actualisé depuis un autre onglet. Reprendre l’association.');
  renderLibrary();
});

// LOT-INSERT-02 — recette enregistrée uniquement sur ce navigateur et POUR
// l'empreinte exacte de la session .rack2 source ; le moteur 10J reste seul juge.
// Les donneurs sont des fichiers entiers contenant des états privés de session.
const donorVault = new LocalRack2DonorVault();
const auApprovalVault = new LocalAUApprovalVault();
let donorLibraryProductId = null; // Uniquement le choix explicite de la fiche cliquée.
let rack2DonorSelection = null;
let rack2DonorRequest = 0;
let rack2DonorRecords = [];
let rack2DonorSourceHash = null;
let rack2PortableDonorIds = [];
let rack2CrossSessionDonorIds = [];
const donorDialog = $('#rack2-donor-dialog');
const donorFile = $('#rack2-donor-file');
const donorStatus = $('#rack2-donor-status');
const donorApply = $('#rack2-donor-apply');
const donorSaved = $('#rack2-donor-saved');
const donorSave = $('#rack2-donor-save');
const donorProductSearch = $('#rack2-donor-product-search');
const donorProduct = $('#rack2-donor-product');
const donorLoad = $('#rack2-donor-load');
const donorForget = $('#rack2-donor-forget');
const donorUpgrade = $('#rack2-donor-upgrade');
const donorAUArchive = $('#rack2-donor-au-archive');
const donorAUExperiment = $('#rack2-donor-au-experiment');
const donorAUReopenedFile = $('#rack2-donor-au-reopened-file');
const donorAUConfirmed = $('#rack2-donor-au-lp-confirmed');
const donorAUApprove = $('#rack2-donor-au-approve');
const donorAUDiagnose = $('#rack2-donor-au-diagnose');
const donorAUProvenance = $('#rack2-donor-au-provenance');
const donorAURevoke = $('#rack2-donor-au-revoke');
const donorAUSaved = $('#rack2-donor-au-saved');
const donorAtomicChain = $('#rack2-donor-chain-atomic');
const donorMultiF6 = $('#rack2-donor-multi-f6');
const donorTwinMonoF6 = $('#rack2-donor-multi-mono');
let donorAtomicPairs = [];
let donorMultiPairs = [];
let donorTwinMonoPairs = [];
let rack2AttestedAUIds = [];
let rack2UnapprovedAU = null;
let rack2StagedAURecords = [];
let rack2AUApprovals = [];
function updateDonorProductOptions() {
  const query = donorProductSearch.value.trim().toLocaleLowerCase();
  const products = query.length < 2 ? [] : (catalog?.plugins || [])
    .filter(p => p?.id && p.name && !p.exclude && !p.duplicateOf && p.recordType !== 'instrument' &&
      `${p.name} ${p.vendor || ''}`.toLocaleLowerCase().includes(query))
    .slice(0, 30);
  donorProduct.replaceChildren(new Option(query.length < 2 ? 'Rechercher au moins 2 caractères…' :
    'Choisir une fiche existante…',''),...products.map(p => new Option(`${p.name} · ${p.vendor || 'fabricant inconnu'}`,p.id)));
}
// LIB-53 : toute modification de la fiche annule les aperçus en cours.
// La fiche choisie ne peut pas changer silencieusement avant un archivage.
function invalidateDonorPreviewAfterLibraryContextChange() {
  ++rack2DonorRequest;
  rack2DonorSelection = null;
  if (typeof donorApply !== 'undefined' && donorApply) donorApply.disabled = true;
  if (donorDialog.open) donorStatus.textContent =
    'Sélection modifiée : vérifier de nouveau le donneur avant insertion.';
}
donorProductSearch.oninput = () => {
  updateDonorProductOptions();
  const keepManualEvidence =
    (rack2DonorSelection && !rack2DonorSelection.fromVault) || rack2UnapprovedAU;
  if (!keepManualEvidence) invalidateDonorPreviewAfterLibraryContextChange();
  updateAUStagingControls();
};
function nativeDonorSelectedChain() {
  return selectedChainIds.size === 1 ? selectedChainId : null;
}
function donorPreferences() {
  try {
    const stored = readRack2VariantPreferences(globalThis.localStorage);
    return stored.status === 'ok' ? stored.preferences : Object.create(null);
  } catch { return Object.create(null); }
}
function selectedAUApproval(){
  const record=rack2StagedAURecords.find(r=>r.id===donorAUSaved.value);
  return record ? rack2AUApprovals.find(a=>a.id===`${record.sourceHash}|${record.donorHash}`) || null : null;
}
function updateAUStagingControls(){
  donorAUArchive.disabled = !rack2UnapprovedAU ||
    !catalog?.plugins?.some(p=>p.id===donorProduct.value && !p.exclude &&
      !p.duplicateOf && p.recordType!=='instrument');
  const selected = rack2StagedAURecords.find(r=>r.id===donorAUSaved.value);
  donorAUExperiment.disabled = !rack2Workspace || rack2Workspace.dirty ||
    !nativeDonorSelectedChain() || !selected || !selected.sourceBytes ||
    selected.hostFormat!=='AU' || selected.sourceHash===rack2DonorSourceHash;
  donorAUDiagnose.disabled = donorAUExperiment.disabled || !donorAUReopenedFile.files?.[0];
  donorAUApprove.disabled = donorAUExperiment.disabled || !donorAUConfirmed.checked ||
    !donorAUReopenedFile.files?.[0] || !!selectedAUApproval();
  donorAURevoke.disabled = !selectedAUApproval();
  donorAUProvenance.disabled = !selectedAUApproval();
}
donorProduct.onchange = () => {
  // La fiche est une association documentaire requise pour l'archivage ; elle
  // ne change ni les octets ni la preuve d'un fichier donneur déjà relu. Garder
  // cet aperçu manuel exact, tout en invalidant les choix issus du coffre dont
  // l'identité produit fait partie de la sélection.
  const keepManualEvidence =
    (rack2DonorSelection && !rack2DonorSelection.fromVault) || rack2UnapprovedAU;
  if (!keepManualEvidence) invalidateDonorPreviewAfterLibraryContextChange();
  // Le choix explicite effectué dans le coffre doit aussi piloter la
  // résolution des modèles déjà archivés. Il ne crée ni droit de collection,
  // ni preuve d'installation : seule l'identité catalogue choisie est reprise.
  donorLibraryProductId = donorProduct.value || null;
  updateAUStagingControls();
  if (!keepManualEvidence && donorDialog.open &&
      typeof rack2Workspace !== 'undefined' && rack2Workspace)
    void refreshNativeDonors(rack2Workspace, rack2DonorRequest);
};
donorAUSaved.onchange = () => {
  donorAUReopenedFile.value='';donorAUConfirmed.checked=false;
  invalidateDonorPreviewAfterLibraryContextChange();
  updateAUStagingControls();
};
donorAUReopenedFile.onchange = updateAUStagingControls;
donorAUConfirmed.onchange = updateAUStagingControls;
function renderSavedDonors() {
  const targetChainId = nativeDonorSelectedChain();
  const plan = rack2DonorSourceHash && targetChainId
    ? planStoredRack2DonorChoices(rack2DonorRecords, {
        sourceHash:rack2DonorSourceHash, productId:donorLibraryProductId,
        targetChainId, preferences:donorPreferences(),portableIds:rack2PortableDonorIds,
        crossSessionIds:rack2CrossSessionDonorIds
      }) : {options:[],suggestedId:null,targetCount:0};
  donorSaved.replaceChildren(new Option('Sélectionner une variante enregistrée…',''),
    ...plan.options.map(choice => {
      const option = new Option(`${choice.description}${choice.score ? ' · préférence' : ''}`,
        choice.id);
      option.disabled = !choice.targetMatches;
      return option;
    }));
  if (plan.suggestedId) donorSaved.value = plan.suggestedId;
  donorLoad.disabled = !donorSaved.value;
  donorForget.disabled = !donorSaved.value;
  const selectedRecord = rack2DonorRecords.find(r => r.id === donorSaved.value);
  donorUpgrade.disabled = !selectedRecord || !!selectedRecord.sourceBytes ||
    selectedRecord.sourceHash !== rack2DonorSourceHash;
  updateAUStagingControls();
  return plan;
}
donorSaved.onchange = () => {
  // A cached preview must never survive a switch to another stored donor.
  ++rack2DonorRequest;
  rack2DonorSelection = null;
  donorApply.disabled = true;
  donorLoad.disabled = !donorSaved.value;
  donorForget.disabled = !donorSaved.value;
  const selectedRecord = rack2DonorRecords.find(r => r.id === donorSaved.value);
  donorUpgrade.disabled = !selectedRecord || !!selectedRecord.sourceBytes ||
    selectedRecord.sourceHash !== rack2DonorSourceHash;
  updateAUStagingControls();
};
async function refreshNativeDonors(workspace, request) {
  rack2DonorRecords = [];
  rack2DonorSourceHash = null;
  rack2PortableDonorIds = [];
  rack2CrossSessionDonorIds = [];
  rack2AttestedAUIds = [];
  rack2StagedAURecords = [];
  rack2AUApprovals = [];
  donorAUSaved.replaceChildren(new Option('Aucun donneur AU qualifié',''));
  donorAtomicPairs = [];
  donorAtomicChain.disabled = true;
  donorMultiPairs = [];
  donorMultiF6.disabled = true;
  donorTwinMonoPairs = [];
  donorTwinMonoF6.disabled = true;
  renderSavedDonors();
  const routedAUOnly = workspace.dirty;
  if (routedAUOnly && !workspace.canPreviewRoutedNativeAU(nativeDonorSelectedChain())) {
    donorStatus.textContent = 'Session déjà modifiée : exporter une copie puis la rouvrir pour insérer un plugin.';
    return;
  }
  try {
    const targetAtStart = nativeDonorSelectedChain();
    const selectedAtStart = chainSelectionIds();
    const productAtStart = donorLibraryProductId;
    // SESSION-COHERENCE-21: all asynchronous vault queries refer to ONE
    // immutable session snapshot, never to a succession of moving copies.
    const sourceAtStart = workspace.toRack2Copy();
    const auApprovals=await auApprovalVault.list();
    const {sourceHash,records,portableIds,crossSessionIds,attestedAUIds} =
      await donorVault.listReusableForSource(sourceAtStart,
        {targetChainId:targetAtStart,auApprovals});
    const atomicPairs=!routedAUOnly && targetAtStart ? await donorVault.listAtomicMonoChainsForSource(
      sourceAtStart,{targetChainId:targetAtStart}) : [];
    const mixedPairs=!routedAUOnly && selectedAtStart.length===2 ?
      await donorVault.listAtomicMixedF6ForSource(sourceAtStart,{
        targetChainIds:selectedAtStart,productId:donorLibraryProductId}) : [];
    const twinMonoPairs=!routedAUOnly && selectedAtStart.length===2 ?
      await donorVault.listAtomicTwinMonoF6ForSource(sourceAtStart,{
        targetChainIds:selectedAtStart,productId:donorLibraryProductId}) : [];
    const stagedAU=!routedAUOnly && targetAtStart ? await donorVault.listStagedAUForTarget(
      sourceAtStart,{targetChainId:targetAtStart,productId:donorLibraryProductId}) : [];
    const stillCurrent = () => request === rack2DonorRequest &&
      workspace === rack2Workspace && workspace.dirty === routedAUOnly && donorDialog.open &&
      donorLibraryProductId === productAtStart &&
      nativeDonorSelectedChain() === targetAtStart &&
      JSON.stringify(chainSelectionIds()) === JSON.stringify(selectedAtStart);
    if (!stillCurrent()) return;
    // A session may have changed in place without replacing the workspace
    // object. Rehash AFTER the asynchronous queries, before publishing any UI.
    const liveHash = await sha256Rack2(workspace.toRack2Copy());
    if (!stillCurrent() || liveHash !== sourceHash) return;
    rack2DonorSourceHash = sourceHash;
    rack2DonorRecords = routedAUOnly ? records.filter(record => attestedAUIds.includes(record.id)) : records;
    rack2PortableDonorIds = portableIds;
    rack2CrossSessionDonorIds = crossSessionIds;
    rack2AttestedAUIds = attestedAUIds;
    rack2StagedAURecords = stagedAU;
    rack2AUApprovals = auApprovals;
    donorAUSaved.replaceChildren(new Option('Choisir une référence AU pour le laboratoire…',''),
      ...stagedAU.map(r=>new Option(`${r.pluginName} · ${r.productName} · `+
        (auApprovals.some(a=>a.id===`${r.sourceHash}|${r.donorHash}`) ?
          'ATTESTATION LP MANUELLE' : 'NON VALIDÉ'),r.id)));
    donorAtomicPairs = atomicPairs;
    donorAtomicChain.disabled = atomicPairs.length !== 1;
    donorMultiPairs = mixedPairs;
    donorMultiF6.disabled = mixedPairs.length !== 1;
    donorTwinMonoPairs = twinMonoPairs;
    donorTwinMonoF6.disabled = twinMonoPairs.length !== 1;
    donorTwinMonoF6.title = twinMonoPairs.length===1 ?
      'Deux identifiants F6 mono créés par LP, donneurs liés et vérifiés SHA-256' :
      'Nécessite deux chaînes mono vides et les donneurs LP exacts F6 puis F6+F6 archivés';
    donorMultiF6.title = mixedPairs.length===1 ?
      'F6 mono et stéréo vérifiés : une seule confirmation, export copie' :
      'Nécessite deux chaînes (mono + stéréo) et deux donneurs F6 AU distincts, même source LP';
    donorAtomicChain.title = atomicPairs.length === 1 ? 'Deux donneurs LP liés et vérifiés, confirmation requise' :
      atomicPairs.length ? 'Plusieurs couples LP : aucune sélection automatique' :
      'Nécessite les modèles F6 et RCompressor avant/après mémorisés';
    const plan = renderSavedDonors();
    donorStatus.textContent = selectedAtStart.length>1 ?
      mixedPairs.length===1 ?
        'Deux chaînes mono/stéréo sélectionnées : greffe groupée F6 vérifiée. ' +
        'Confirmation unique et export COPIE obligatoires.' :
      twinMonoPairs.length===1 ?
        'Deux chaînes mono sélectionnées : deux F6 d’identifiants LP distincts vérifiés. ' +
        'Confirmation unique et export COPIE obligatoires.' :
        'Sélection multiple : nécessite deux donneurs compatibles (mono + stéréo), ou ' +
        'deux F6 mono distincts issus d’une séquence LP F6 puis F6+F6 vérifiée.' :
      plan.targetCount ?
      `${plan.targetCount} variante(s) enregistrée(s) pour la chaîne sélectionnée (dont `+
        `${plan.options.filter(v=>v.portable && v.targetMatches).length} après éditions visuelles et `+
        `${plan.options.filter(v=>v.crossSession && v.targetMatches).length} depuis une autre session (greffe vérifiée)). `+
        'Choisir et vérifier le modèle ; confirmation d’insertion obligatoire.' :
      (donorLibraryProductId ?
        'Aucun modèle LiveProfessor vérifié et compatible pour cette fiche dans la sélection actuelle. ' :
        'Aucun modèle applicable à la chaîne sélectionnée pour cette session. ') +
        'Sélectionner une chaîne compatible ou importer un exemple LP AVANT/APRÈS. ' +
        'La présence d’une installation ou licence ne prouve pas une recette d’insertion.';
    if (donorLibraryProductId && plan.targetCount === 1 && plan.suggestedId) {
      donorSaved.value = plan.suggestedId;
      donorLoad.disabled = false;
      donorLoad.click(); // Vérifie le modèle ; aucune mutation.
    }
  } catch (error) {
    if (request === rack2DonorRequest && donorDialog.open)
      donorStatus.textContent = `Stockage des donneurs indisponible : ${error.message}. `+
        'L’import manuel d’un exemple LP reste possible.';
  }
}
function openNativeDonorForLibraryProduct(plugin) {
  if (!rack2Workspace || !plugin?.id || plugin.exclude || plugin.duplicateOf || plugin.recordType === 'instrument') {
    notify('Aucune insertion native autorisée pour cette fiche.', true);
    return;
  }
  if (chainSelectionIds().length === 0) {
    notify('Sélectionner une chaîne destinataire avant de choisir un plugin de la bibliothèque.', true);
    return;
  }
  void previewLibraryAUInsertion(plugin);
}

async function previewLibraryAUInsertion(plugin) {
  const workspace = rack2Workspace;
  const selected = new Set(chainSelectionIds());
  const chainIds = workspace.chains.filter(chain => selected.has(chain.id)).map(chain => chain.id);
  const request = ++rack2DonorRequest;
  const canUse = () => workspace === rack2Workspace && request === rack2DonorRequest &&
    chainSelectionIds().length === selected.size && chainSelectionIds().every(id => selected.has(id));
  try {
    const plan = await workspace.previewAutomaticAU(chainIds.map(chainId =>
      ({ chainId, productId: plugin.id, name: plugin.name })),
      { vault: donorVault, approvalVault: auApprovalVault, canUse });
    if (!canUse() || !confirm('Appliquer à la copie .rack2 ?\n\n' + plan.operations.map(operation =>
      `${operation.chainName} · ${operation.pluginName} (AU)`).join('\n'))) return;
    await plan.apply();
    renderRack2Workspace();
    notify('Insertion AU appliquée à la copie.');
  } catch (error) {
    if (canUse()) notify(error.message, true);
  }
}
// Les modèles ne sont jamais recherchés dans une autre session.
function openNativeDonorDialog(plugin = null) {
  const workspace = rack2Workspace;
  if (!workspace) return;
  const request = ++rack2DonorRequest;
  rack2DonorSelection = null;
  rack2UnapprovedAU = null;
  donorAUArchive.disabled = true;
  donorAUExperiment.disabled = true;
  donorAUApprove.disabled = true;donorAURevoke.disabled=true;donorAUProvenance.disabled=true;
  donorAUReopenedFile.value='';donorAUConfirmed.checked=false;
  donorLibraryProductId = plugin?.id || null;
  donorFile.value = '';
  donorSave.checked = false;
  donorProductSearch.value = plugin?.name || '';
  updateDonorProductOptions();
  if (plugin && [...donorProduct.options].some(option => option.value === plugin.id))
    donorProduct.value = plugin.id;
  donorApply.disabled = true;
  donorUpgrade.disabled = true;
  donorStatus.textContent = 'Vérification de la session…';
  if (!donorDialog.open) donorDialog.showModal();
  void refreshNativeDonors(workspace,request);
}
$('#rack2-workspace-donor').onclick = () => openNativeDonorDialog();
$('#rack2-donor-close').onclick = () => donorDialog.close();
donorDialog.onclose = () => {
  rack2DonorRequest++;
  rack2DonorSelection = null;
  rack2UnapprovedAU = null;
  donorAUArchive.disabled = true;
  donorAUExperiment.disabled = true;
  donorAUApprove.disabled = true;donorAURevoke.disabled=true;donorAUProvenance.disabled=true;
  donorAUReopenedFile.value='';donorAUConfirmed.checked=false;
  rack2DonorRecords = [];
  rack2DonorSourceHash = null;
  rack2PortableDonorIds = [];
  rack2CrossSessionDonorIds = [];
  rack2AttestedAUIds = [];
  rack2StagedAURecords = [];
  rack2AUApprovals = [];
  donorAUSaved.replaceChildren(new Option('Aucun donneur AU qualifié',''));
  donorAtomicPairs = [];
  donorAtomicChain.disabled = true;
  donorMultiPairs = [];
  donorMultiF6.disabled = true;
  donorTwinMonoPairs = [];
  donorTwinMonoF6.disabled = true;
  donorLibraryProductId = null;
  donorFile.value = '';
  donorApply.disabled = true;
  donorUpgrade.disabled = true;
};
donorFile.onchange = async event => {
  const request = ++rack2DonorRequest;
  const workspace = rack2Workspace;
  const selectedAtStart = nativeDonorSelectedChain();
  rack2DonorSelection = null;
  rack2UnapprovedAU = null;
  donorAUArchive.disabled = true;
  donorApply.disabled = true;
  const file = event.target.files?.[0];
  if (!file) return;
  let donorBytesForReadOnlyInventory = null;
  try {
    if (!/\.rack2$/i.test(file.name) || file.size < 32 || file.size > 32 * 1024 * 1024)
      throw new Error('Donneur .rack2 invalide ou supérieur à 32 Mo.');
    if (!workspace) throw new Error('Aucune session native ouverte.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    donorBytesForReadOnlyInventory = bytes;
    if (rack2Workspace !== workspace || !donorDialog.open || request !== rack2DonorRequest ||
        selectedAtStart !== nativeDonorSelectedChain())
      throw new Error('Session ou sélection modifiée pendant la lecture du donneur.');
    // INSERTION-SOURCE-22: bind the preview to the precise opened session,
    // including changes that do not toggle the workspace dirty flag.
    const sourceAtPreview = workspace.toRack2Copy();
    const sourceHashAtPreview = await sha256Rack2(sourceAtPreview);
    if (request !== rack2DonorRequest || rack2Workspace !== workspace ||
        !donorDialog.open || selectedAtStart !== nativeDonorSelectedChain() ||
        await sha256Rack2(workspace.toRack2Copy()) !== sourceHashAtPreview)
      throw new Error('Session modifiée avant aperçu : réimporter le donneur.');
    const summary = workspace.previewDocumentedPluginDonor(bytes);
    if (nativeDonorSelectedChain() !== summary.chainId)
      throw new Error(`Le donneur cible « ${summary.chainName} », pas la chaîne sélectionnée. ` +
        'Sélectionner la chaîne du donneur avant insertion.');
    rack2DonorSelection = {workspace, bytes, summary, request, sourceHashAtPreview};
    donorStatus.textContent = `Insertion vérifiée : ${summary.pluginName} (${summary.hostFormat}) sur ${summary.chainName}, ` +
      `${summary.previousPluginCount} → ${summary.nextPluginCount} plugin(s). Confirmation requise.`;
    donorApply.disabled = false;
  } catch (error) {
    if (request === rack2DonorRequest && donorDialog.open) {
      // Exact user-validated Valhalla AU before/after pair. A generic structural
      // observation cannot enter this path; both file SHA-256 are mandatory.
      if (donorBytesForReadOnlyInventory && rack2Workspace) {
        try {
          const current=rack2Workspace.toRack2Copy();
          const target=nativeDonorSelectedChain();
          const summary=await rack2Workspace.previewAttestedNativeAU(
            current,donorBytesForReadOnlyInventory,target);
          const sourceHashAtPreview = await sha256Rack2(current);
          if(request!==rack2DonorRequest || !donorDialog.open ||
             rack2Workspace!==workspace || nativeDonorSelectedChain()!==target ||
             workspace.dirty ||
             await sha256Rack2(workspace.toRack2Copy())!==sourceHashAtPreview) return;
          rack2DonorSelection={workspace,bytes:donorBytesForReadOnlyInventory,
            summary,request,sourceHashAtPreview,validatedGenericBefore:current};
          donorStatus.textContent=`Preuve LP validée : ${summary.pluginName} AU sur ${summary.chainName}. `+
            'Confirmation requise ; exporter une NOUVELLE COPIE .rack2.';
          donorApply.disabled=false; return;
        } catch { /* other AUs stay strictly read-only */ }
      }
      // A recognizable before/after pair may belong to an as-yet unsupported
      // plugin. Inventory it without ever enabling the native-write button.
      let observed=null, nativeEvidence=null;
      try {
        if(donorBytesForReadOnlyInventory && rack2Workspace) {
          const original=rack2Workspace.toRack2Copy();
          observed=inspectRack2SinglePluginDelta(original,donorBytesForReadOnlyInventory);
          // Stronger read-only qualification: FOUR native AU nodes, their
          // opaque chunks/snapshots and every unrelated ValueTree node.
          // NEVER treat this as permission to activate the insert button.
          if(observed.hostFormat==='AU') {
            try { nativeEvidence=inspectRack2NativeAUAppendEvidence(
              original,donorBytesForReadOnlyInventory); }
            catch { /* weaker observation only; never silently authorize */ }
          }
        }
      } catch { /* genuinely incompatible or unrelated donor */ }
      if(nativeEvidence && workspace && selectedAtStart===nativeDonorSelectedChain() &&
          nativeEvidence.chainId===selectedAtStart && !workspace.dirty){
        try {
          const current=workspace.toRack2Copy();
          const summary=qualifyUnapprovedAUPair(current,donorBytesForReadOnlyInventory,selectedAtStart);
          rack2UnapprovedAU={workspace,sourceBytes:current,donorBytes:donorBytesForReadOnlyInventory.slice(),
            summary,chainId:selectedAtStart};
        }catch{ /* qualification fails closed */ }
      }
      updateAUStagingControls();
      donorStatus.textContent = observed ?
        nativeEvidence ?
          `Ajout observé (lecture seule) : ${nativeEvidence.pluginName} (${nativeEvidence.hostFormat}) `+
          `sur ${nativeEvidence.chainName}. Quatre nœuds AU, chunks et snapshots vérifiés, `+
          `mais L’écriture native n’est PAS autorisée : recette LP inter-session encore à valider. `+
          error.message :
          `Ajout observé (lecture seule) : ${observed.pluginName} (${observed.hostFormat}) `+
          `sur ${observed.chainName}. L’écriture native n’est PAS autorisée : `+
          `états opaques et snapshots à qualifier. ${error.message}` :
        `Insertion refusée : ${error.message}`;
      donorApply.disabled = true;
    }
  }
};
// DONNEUR-SOURCE-23: a valid opening SHA does not freeze the in-memory
// workspace across awaits or a confirmation dialog. Check its EXACT bytes
// synchronously at the IndexedDB canWrite boundary (no crypto await inside
// an active transaction). No .rack2 mutation and no new permission.
function sameOpenNativeSource(workspace, capturedBytes) {
  const now = workspace.toRack2Copy();
  return capturedBytes instanceof Uint8Array && now instanceof Uint8Array &&
    now.length === capturedBytes.length &&
    now.every((value, index) => value === capturedBytes[index]);
}
donorAUArchive.onclick = async () => {
  const candidate=rack2UnapprovedAU;
  const workspace=rack2Workspace;
  if(!candidate || candidate.workspace!==workspace || workspace.dirty ||
     !donorDialog.open || nativeDonorSelectedChain()!==candidate.chainId) return;
  const product=catalog?.plugins?.find(p=>p.id===donorProduct.value &&
    !p.exclude && !p.duplicateOf && p.recordType!=='instrument');
  if(!product) {donorStatus.textContent='Choisir explicitement une fiche de plugin.';return;}
  const request=++rack2DonorRequest;
  // LIB-52R : même dans les consultations isolées, sans bouton disponible.
  rack2DonorSelection = null;
  if (typeof donorApply !== 'undefined' && donorApply) donorApply.disabled = true;
  donorAUArchive.disabled=true;
  try{
    const source=workspace.toRack2Copy();
    if(source.length!==candidate.sourceBytes.length ||
       !source.every((v,i)=>v===candidate.sourceBytes[i]))
      throw new Error('La session source a changé depuis la qualification.');
    const summary=qualifyUnapprovedAUPair(source,candidate.donorBytes,candidate.chainId);
    const record=await prepareDonorRecord(source,candidate.donorBytes,product,summary);
    if(request!==rack2DonorRequest || rack2Workspace!==workspace || !donorDialog.open ||
       nativeDonorSelectedChain()!==candidate.chainId) return;
    if(!confirm(`Archiver uniquement le couple AU ${summary.pluginName} avant/après ?\n`+
      'Les deux fichiers privés resteront dans ce navigateur. Ce modèle reste NON AUTORISÉ ' +
      'à l’insertion. Il pourra seulement servir à créer une copie expérimentale.')) return;
    // Recheck at the precise IDB transaction boundary; a prior confirm() is
    // not proof that this same source/product/selection is still displayed.
    const canArchive = () => request===rack2DonorRequest && rack2Workspace===workspace &&
      !workspace.dirty && donorDialog.open && nativeDonorSelectedChain()===candidate.chainId &&
      rack2UnapprovedAU===candidate && donorProduct.value===product.id &&
      sameOpenNativeSource(workspace, source);
    await donorVault.save({...record,qualificationStatus:'read-only-au'},
      {canWrite:canArchive});
    if(request!==rack2DonorRequest || rack2Workspace!==workspace || !donorDialog.open) return;
    rack2UnapprovedAU=null;
    await refreshNativeDonors(workspace,request);
    donorStatus.textContent='Donneur AU qualifié archivé en lecture seule, sans insertion ni licence déduite. ' +
      'Ouvrir une autre session pour générer une copie expérimentale.';
  }catch(error){
    if(request===rack2DonorRequest && donorDialog.open)
      donorStatus.textContent=`Archivage AU refusé : ${error.message}`;
  }finally { if(request===rack2DonorRequest && donorDialog.open)updateAUStagingControls(); }
};
donorAUExperiment.onclick = async () => {
  const workspace=rack2Workspace;
  const chainId=nativeDonorSelectedChain();
  const record=rack2StagedAURecords.find(r=>r.id===donorAUSaved.value);
  if(!workspace || workspace.dirty || !record?.sourceBytes || !chainId ||
     record.hostFormat!=='AU' || !donorDialog.open) return;
  const request=++rack2DonorRequest;
  // LIB-52R : même dans les consultations isolées, sans bouton disponible.
  rack2DonorSelection = null;
  if (typeof donorApply !== 'undefined' && donorApply) donorApply.disabled = true;
  donorAUExperiment.disabled=true;
  try{
    const original=workspace.toRack2Copy();
    const preview=await planExperimentalAUCopy(original,record,chainId);
    if(request!==rack2DonorRequest || rack2Workspace!==workspace ||
       !donorDialog.open || nativeDonorSelectedChain()!==chainId ||
       donorAUSaved.value!==record.id || workspace.dirty) return;
    // DONNEUR-EXPERIENCE-16: the candidate cached in the UI must still be
    // the EXACT donor in IndexedDB. A second tab may have removed or replaced
    // it while the experimental binary plan was being prepared. This is a
    // read-only check; it never promotes the AU to an insertable variant.
    const canExport=()=>request===rack2DonorRequest && rack2Workspace===workspace &&
      !workspace.dirty && donorDialog.open && nativeDonorSelectedChain()===chainId &&
      donorAUSaved.value===record.id && rack2StagedAURecords.includes(record);
    if(!canExport()) return;
    await donorVault.assertUnchanged(record,{canRead:canExport});
    if(!canExport()) throw new Error('Sélection AU modifiée avant la confirmation.');
    if(!confirm(`Créer une COPIE EXPÉRIMENTALE de ${preview.pluginName} sur ${preview.chainName} ?\n`+
      'Ce fichier n’est PAS validé pour LiveProfessor. Il doit être testé hors spectacle, ' +
      'puis enregistré sous un autre nom et rouvert. Aucune insertion dans L-Prep.'))return;
    if(request!==rack2DonorRequest || rack2Workspace!==workspace || workspace.dirty ||
       !donorDialog.open || nativeDonorSelectedChain()!==chainId ||
       donorAUSaved.value!==record.id)
      throw new Error('Session ou sélection AU modifiée pendant la confirmation.');
    // A human confirmation may leave the second browser tab free to edit the
    // vault. Re-read after confirmation, immediately before download.
    await donorVault.assertUnchanged(record,{canRead:canExport});
    if(!canExport())throw new Error('Sélection AU modifiée avant le téléchargement.');
    const fresh=workspace.toRack2Copy();
    if(fresh.length!==original.length || !fresh.every((v,i)=>v===original[i]))
      throw new Error('Session modifiée pendant la confirmation.');
    const filename=copyRack2Name(rack2Native?.fileName || 'Session.rack2')
      .replace(/\.rack2$/i,'-AU-EXPERIMENTAL-NON-VALIDE.rack2');
    downloadRack2Copy(filename,preview.bytes);
    donorStatus.textContent='Copie AU expérimentale téléchargée. La session ouverte dans L-Prep est inchangée. ' +
      'Tester et rouvrir uniquement dans LiveProfessor hors spectacle.';
  }catch(error){
    if(request===rack2DonorRequest && donorDialog.open)
      donorStatus.textContent=`Prototype AU refusé : ${error.message}`;
  }finally { if(request===rack2DonorRequest && donorDialog.open)updateAUStagingControls(); }
};
// Diagnostic de comparaison LP — strictement informatif, sans archive ni écriture.
donorAUDiagnose.onclick = async () => {
  const workspace=rack2Workspace;
  const chainId=nativeDonorSelectedChain();
  const record=rack2StagedAURecords.find(r=>r.id===donorAUSaved.value);
  const file=donorAUReopenedFile.files?.[0];
  if(!workspace || workspace.dirty || !record?.sourceBytes || !chainId || !file ||
     record.hostFormat!=='AU' || !donorDialog.open) return;
  const request=++rack2DonorRequest;
  // LIB-52R : même dans les consultations isolées, sans bouton disponible.
  rack2DonorSelection = null;
  if (typeof donorApply !== 'undefined' && donorApply) donorApply.disabled = true;
  donorAUDiagnose.disabled=true;
  try {
    if(!/\.rack2$/i.test(file.name) || file.size<32 || file.size>32*1024*1024)
      throw new Error('Choisir un fichier .rack2 (32 Mo maximum).');
    const source=workspace.toRack2Copy();
    const preview=await planExperimentalAUCopy(source,record,chainId);
    const returned=new Uint8Array(await file.arrayBuffer());
    const report=await diagnoseAUReopenedCopy(preview.bytes,returned);
    // AU-LECTURES-17: read-only diagnostics must describe a donor that still
    // exists EXACTLY as selected in the local vault, not a stale UI cache.
    const canDiagnose=()=>request===rack2DonorRequest && rack2Workspace===workspace &&
      !workspace.dirty && donorDialog.open && nativeDonorSelectedChain()===chainId &&
      donorAUSaved.value===record.id && donorAUReopenedFile.files?.[0]===file &&
      rack2StagedAURecords.includes(record);
    if(!canDiagnose())return;
    await donorVault.assertUnchanged(record,{canRead:canDiagnose});
    if(!canDiagnose())return;
    if(request!==rack2DonorRequest || rack2Workspace!==workspace ||
       nativeDonorSelectedChain()!==chainId || !donorDialog.open ||
       donorAUSaved.value!==record.id || workspace.dirty ||
       donorAUReopenedFile.files?.[0]!==file ||
       await sha256Rack2(workspace.toRack2Copy())!==preview.targetHash) return;
    donorStatus.textContent=formatAUDiagnosticSummary(report);
  } catch(error) {
    if(request===rack2DonorRequest && donorDialog.open)
      donorStatus.textContent=`Diagnostic AU indisponible : ${error.message}`;
  } finally {
    if(request===rack2DonorRequest && donorDialog.open) updateAUStagingControls();
  }
};
donorAUApprove.onclick = async () => {
  const workspace=rack2Workspace;
  const chainId=nativeDonorSelectedChain();
  const record=rack2StagedAURecords.find(r=>r.id===donorAUSaved.value);
  const file=donorAUReopenedFile.files?.[0];
  if(!workspace || workspace.dirty || !record || !chainId || !file ||
     !donorAUConfirmed.checked || !donorDialog.open || selectedAUApproval()) return;
  const request=++rack2DonorRequest;
  // LIB-52R : même dans les consultations isolées, sans bouton disponible.
  rack2DonorSelection = null;
  if (typeof donorApply !== 'undefined' && donorApply) donorApply.disabled = true;
  donorAUApprove.disabled=true;
  try {
    if(!/\.rack2$/i.test(file.name) || file.size<32 || file.size>32*1024*1024)
      throw new Error('Choisir une copie .rack2 réouverte valide (32 Mo maximum).');
    const target=workspace.toRack2Copy();
    const returned=new Uint8Array(await file.arrayBuffer());
    if(request!==rack2DonorRequest || rack2Workspace!==workspace || !donorDialog.open ||
       nativeDonorSelectedChain()!==chainId || !donorAUConfirmed.checked ||
       donorAUSaved.value!==record.id) return;
    // No automatic test claim: the user explicitly asserts LP open/save/reopen.
    const approval=await confirmAUManualLPTest(target,record,chainId,returned,
      {confirmationPhrase:AU_LP_CONFIRMATION});
    if(request!==rack2DonorRequest || rack2Workspace!==workspace || !donorDialog.open ||
       nativeDonorSelectedChain()!==chainId || donorAUSaved.value!==record.id ||
       !donorAUConfirmed.checked) return;
    if(!confirm(`Autoriser cette paire AU ${record.pluginName} après ton test LiveProfessor ?\n`+
       'La copie réouverte est strictement identique à la copie expérimentale. ' +
       'La déclaration LP est manuelle et ne prouve aucune licence. ' +
       'La greffe sur d’autres sessions sera contrôlée et exigera confirmation puis export COPIE.')) return;
    if(rack2Workspace!==workspace || workspace.dirty ||
       await sha256Rack2(workspace.toRack2Copy())!==approval.testedTargetSha)
      throw new Error('Session modifiée depuis le test LP : attestation refusée.');
    if(request!==rack2DonorRequest || !donorDialog.open ||
       nativeDonorSelectedChain()!==chainId || donorAUSaved.value!==record.id ||
       donorAUReopenedFile.files?.[0]!==file || !donorAUConfirmed.checked)
      throw new Error('Sélection ou confirmation changée : attestation non enregistrée.');
    // The vault checks the current dialog selection at the transaction boundary,
    // not only before awaiting its own asynchronous IndexedDB operations.
    const canWrite = () => request===rack2DonorRequest && rack2Workspace===workspace &&
      !workspace.dirty && donorDialog.open && nativeDonorSelectedChain()===chainId &&
      donorAUSaved.value===record.id && donorAUReopenedFile.files?.[0]===file &&
      donorAUConfirmed.checked && rack2StagedAURecords.some(item=>item===record);
    // AU-PREUVE-15: the donor must still exist in IndexedDB with EXACTLY the
    // selected content. A stale in-memory donor cannot create an orphan LP
    // attestation after being deleted or replaced in another L-Prep tab.
    // This is a read-only recheck; the two vaults are separate databases, so
    // it cannot falsely promise a cross-database atomic transaction.
    await donorVault.assertUnchanged(record,{canRead:canWrite});
    if(!canWrite())throw new Error('Sélection changée depuis la relecture du donneur.');
    await auApprovalVault.save(approval,{canWrite});
    if(request!==rack2DonorRequest || rack2Workspace!==workspace || !donorDialog.open) return;
    donorAUConfirmed.checked=false;donorAUReopenedFile.value='';
    await refreshNativeDonors(workspace,request);
    donorStatus.textContent='Validation manuelle LP archivée localement pour cette paire AU exacte. ' +
      'Les nouvelles sessions restent soumises au moteur natif, à une confirmation et à un export COPIE.';
  } catch(error){
    if(request===rack2DonorRequest && donorDialog.open)
      donorStatus.textContent=`Attestation AU refusée : ${error.message}`;
  } finally {if(request===rack2DonorRequest && donorDialog.open)updateAUStagingControls();}
};
// Audit volontaire en lecture seule : ne recharge aucune preuve externe et ne crée aucun droit.
donorAUProvenance.onclick = async () => {
  const workspace=rack2Workspace;
  const chainId=nativeDonorSelectedChain();
  const record=rack2StagedAURecords.find(r=>r.id===donorAUSaved.value);
  const approval=selectedAUApproval();
  if(!workspace || !record || !approval || !donorDialog.open)return;
  const request=++rack2DonorRequest;
  // LIB-52R : même dans les consultations isolées, sans bouton disponible.
  rack2DonorSelection = null;
  if (typeof donorApply !== 'undefined' && donorApply) donorApply.disabled = true;
  donorAUProvenance.disabled=true;
  try {
    const current=(await auApprovalVault.list()).find(a=>a.id===approval.id);
    if(!current || JSON.stringify(current)!==JSON.stringify(approval))
      throw new Error('Attestation locale retirée ou remplacée.');
    const report=await inspectLocalAUApprovalProvenance(record,current);
    // AU-LECTURES-17: an archived proof cannot be reported as current if
    // another tab has removed/replaced its donor or revoked the attestation.
    const canInspect=()=>request===rack2DonorRequest && rack2Workspace===workspace &&
      donorDialog.open && nativeDonorSelectedChain()===chainId &&
      donorAUSaved.value===record.id && rack2StagedAURecords.includes(record) &&
      JSON.stringify(selectedAUApproval())===JSON.stringify(approval);
    if(!canInspect())return;
    await donorVault.assertUnchanged(record,{canRead:canInspect});
    if(!canInspect())return;
    const fresh=(await auApprovalVault.list()).find(a=>a.id===approval.id);
    if(!fresh || JSON.stringify(fresh)!==JSON.stringify(approval))
      throw new Error('Attestation locale retirée ou remplacée pendant la consultation.');
    if(request!==rack2DonorRequest || rack2Workspace!==workspace ||
       !donorDialog.open || nativeDonorSelectedChain()!==chainId ||
       donorAUSaved.value!==record.id ||
       JSON.stringify(selectedAUApproval())!==JSON.stringify(approval)) return;
    donorStatus.textContent=formatLocalAUApprovalProvenance(report);
  }catch(error){
    if(request===rack2DonorRequest && donorDialog.open)
      donorStatus.textContent=`Consultation de provenance refusée : ${error.message}`;
  }finally{
    if(request===rack2DonorRequest && donorDialog.open)updateAUStagingControls();
  }
};
donorAURevoke.onclick = async () => {
  const workspace=rack2Workspace;
  const approval=selectedAUApproval();
  const chainId=nativeDonorSelectedChain();
  const donorId=donorAUSaved.value;
  if(!workspace || !approval || !donorDialog.open ||
     !confirm(`Révoquer l'autorisation AU ${approval.pluginTypeId} ?\n`+
       'Aucun donneur ou fichier .rack2 ne sera supprimé.'))return;
  const request=++rack2DonorRequest;
  // LIB-52R : même dans les consultations isolées, sans bouton disponible.
  rack2DonorSelection = null;
  if (typeof donorApply !== 'undefined' && donorApply) donorApply.disabled = true;
  donorAURevoke.disabled=true;
  const canWrite=()=>request===rack2DonorRequest && rack2Workspace===workspace &&
    donorDialog.open && nativeDonorSelectedChain()===chainId &&
    donorAUSaved.value===donorId &&
    JSON.stringify(selectedAUApproval())===JSON.stringify(approval);
  try {
    const current=(await auApprovalVault.list()).find(item=>item.id===approval.id);
    if(!current || JSON.stringify(current)!==JSON.stringify(approval) || !canWrite())
      throw new Error('Autorisation AU remplacée, retirée ou sélection modifiée.');
    await auApprovalVault.delete(approval.id,{canWrite,expectedApproval:approval});
    if(request!==rack2DonorRequest || rack2Workspace!==workspace || !donorDialog.open)return;
    await refreshNativeDonors(workspace,request);
    donorStatus.textContent='Autorisation AU locale révoquée. Le donneur reste au laboratoire en lecture seule.';
  }catch(error){
    if(request===rack2DonorRequest && donorDialog.open)
      donorStatus.textContent=`Révocation AU refusée : ${error.message}`;
  }finally{if(request===rack2DonorRequest && donorDialog.open)updateAUStagingControls();}
};
donorTwinMonoF6.onclick = async () => {
  const workspace=rack2Workspace;
  const productAtStart=donorLibraryProductId;
  const sourceAtStart=workspace && !workspace.dirty ? workspace.toRack2Copy() : null;
  const selectedAtStart=chainSelectionIds();
  if(!workspace || workspace.dirty || selectedAtStart.length!==2 ||
     !donorDialog.open || donorTwinMonoPairs.length!==1) return;
  const request=++rack2DonorRequest;
  // LIB-52R : même dans les consultations isolées, sans bouton disponible.
  rack2DonorSelection = null;
  if (typeof donorApply !== 'undefined' && donorApply) donorApply.disabled = true;
  donorTwinMonoF6.disabled=true;
  try {
    // Re-evaluate archived before/after pair SHA and native guards at click.
    const candidates=await donorVault.listAtomicTwinMonoF6ForSource(
      sourceAtStart,{
        targetChainIds:selectedAtStart,productId:donorLibraryProductId});
    if(request!==rack2DonorRequest || rack2Workspace!==workspace ||
       !donorDialog.open ||
       JSON.stringify(chainSelectionIds())!==JSON.stringify(selectedAtStart)) return;
    if(candidates.length!==1 ||
        candidates[0].first.id!==donorTwinMonoPairs[0].first.id ||
        candidates[0].second.id!==donorTwinMonoPairs[0].second.id)
      throw new Error('Donneurs ou sélection modifiés : insertion annulée.');
    const {first,second}=candidates[0];
    const donors={referenceBefore:first.sourceBytes,monoAfter:first.donorBytes,
      appendBefore:second.sourceBytes,secondAfter:second.donorBytes};
    const preview=workspace.previewAtomicDocumentedTwinMonoF6(donors,selectedAtStart);
    if(preview.addedPlugins.length!==2 ||
       new Set(preview.addedPlugins.map(p=>p.id)).size!==2 ||
       !confirm(`Insérer deux F6 mono distincts sur ${preview.chainNames.join(' et ')} ?\n`+
         'Deux instances créées par LiveProfessor, vérifiées et liées, seront greffées ensemble. '+
         'Si l’une échoue, aucune ne sera appliquée. '+
         'Exporter ensuite une NOUVELLE COPIE .rack2.')) {
      donorStatus.textContent='Insertion multiple mono annulée sans modification.';
      return;
    }
    if(rack2Workspace!==workspace ||
       JSON.stringify(chainSelectionIds())!==JSON.stringify(selectedAtStart))
      throw new Error('Sélection modifiée avant confirmation.');
    // AU/Donor batch-18: the initial inventory is not a final approval.
    // Check both donor records in one readonly IDB transaction after the human
    // confirmation, then reject changes to the session or selected target.
    const canCommit=()=>request===rack2DonorRequest && rack2Workspace===workspace &&
      !workspace.dirty && donorDialog.open && donorLibraryProductId===productAtStart &&
      JSON.stringify(chainSelectionIds())===JSON.stringify(selectedAtStart) && (()=>{
        const current=workspace.toRack2Copy();
        return current.length===sourceAtStart.length &&
          current.every((value,index)=>value===sourceAtStart[index]);
      })();
    await donorVault.assertUnchangedPair([first,second],{canRead:canCommit});
    if(!canCommit())throw new Error('Sélection ou session groupée modifiée avant la greffe.');
    const result=workspace.insertAtomicDocumentedTwinMonoF6(donors,selectedAtStart);
    donorDialog.close();
    renderRack2Workspace();
    notify(`Deux F6 mono distincts insérés sur ${result.chainNames.join(' et ')}. `+
      'Exporter une copie et vérifier dans LiveProfessor.');
  }catch(error){
    if(request===rack2DonorRequest && donorDialog.open)
      donorStatus.textContent=`Insertion double mono refusée : ${error.message}`;
  }finally{
    if(request===rack2DonorRequest && donorDialog.open)
      donorTwinMonoF6.disabled=donorTwinMonoPairs.length!==1;
  }
};
donorMultiF6.onclick = async () => {
  const workspace=rack2Workspace;
  const productAtStart=donorLibraryProductId;
  const sourceAtStart=workspace && !workspace.dirty ? workspace.toRack2Copy() : null;
  const selectedAtStart=chainSelectionIds();
  if (!workspace || workspace.dirty || selectedAtStart.length!==2 ||
      !donorDialog.open || donorMultiPairs.length!==1) return;
  const request=++rack2DonorRequest;
  // LIB-52R : même dans les consultations isolées, sans bouton disponible.
  rack2DonorSelection = null;
  if (typeof donorApply !== 'undefined' && donorApply) donorApply.disabled = true;
  donorMultiF6.disabled=true;
  try {
    // Re-enumerate and verify both SHA-256 donors and the full native writers.
    const candidates=await donorVault.listAtomicMixedF6ForSource(
      sourceAtStart,{
        targetChainIds:selectedAtStart,productId:donorLibraryProductId});
    if (request!==rack2DonorRequest || rack2Workspace!==workspace ||
        !donorDialog.open ||
        JSON.stringify(chainSelectionIds())!==JSON.stringify(selectedAtStart)) return;
    if (candidates.length!==1 ||
        candidates[0].mono.id!==donorMultiPairs[0].mono.id ||
        candidates[0].stereo.id!==donorMultiPairs[0].stereo.id)
      throw new Error('Modèles ou sélection modifiés : insertion annulée.');
    const {mono,stereo}=candidates[0];
    const donors={referenceBefore:mono.sourceBytes,
      monoAfter:mono.donorBytes,stereoAfter:stereo.donorBytes};
    const preview=workspace.previewAtomicDocumentedMixedF6(donors,selectedAtStart);
    if (preview.addedPlugins.length!==2 ||
        !confirm(`Insérer F6 mono sur ${preview.chainNames[0]} et F6 stéréo `+
          `sur ${preview.chainNames[1]} ?\n`+
          'Deux modèles Audio Unit LiveProfessor validés seront insérés ensemble. '+
          'Si une greffe échoue, aucune ne sera appliquée. '+
          'Exporter une NOUVELLE COPIE .rack2.')) {
      donorStatus.textContent='Insertion multiple annulée sans modification.';
      return;
    }
    if (rack2Workspace!==workspace ||
        JSON.stringify(chainSelectionIds())!==JSON.stringify(selectedAtStart))
      throw new Error('Sélection modifiée avant la confirmation.');
    // AU/Donor batch-18: the initial inventory is not a final approval.
    // Check both donor records in one readonly IDB transaction after the human
    // confirmation, then reject changes to the session or selected target.
    const canCommit=()=>request===rack2DonorRequest && rack2Workspace===workspace &&
      !workspace.dirty && donorDialog.open && donorLibraryProductId===productAtStart &&
      JSON.stringify(chainSelectionIds())===JSON.stringify(selectedAtStart) && (()=>{
        const current=workspace.toRack2Copy();
        return current.length===sourceAtStart.length &&
          current.every((value,index)=>value===sourceAtStart[index]);
      })();
    await donorVault.assertUnchangedPair([mono,stereo],{canRead:canCommit});
    if(!canCommit())throw new Error('Sélection ou session groupée modifiée avant la greffe.');
    const result=workspace.insertAtomicDocumentedMixedF6(donors,selectedAtStart);
    donorDialog.close();
    renderRack2Workspace();
    notify(`F6 mono/stéréo insérés ensemble sur ${result.chainNames.join(' et ')}. `+
      'Exporter une copie puis vérifier dans LiveProfessor.');
  } catch(error) {
    if(request===rack2DonorRequest && donorDialog.open)
      donorStatus.textContent=`Insertion multiple refusée : ${error.message}`;
  } finally {
    if(request===rack2DonorRequest && donorDialog.open)
      donorMultiF6.disabled=donorMultiPairs.length!==1;
  }
};
donorAtomicChain.onclick = async () => {
  const workspace=rack2Workspace;
  const productAtStart=donorLibraryProductId;
  const sourceAtStart=workspace && !workspace.dirty ? workspace.toRack2Copy() : null;
  const targetChainId=nativeDonorSelectedChain();
  if(!workspace || workspace.dirty || !targetChainId || !donorDialog.open ||
     donorAtomicPairs.length!==1) return;
  donorAtomicChain.disabled=true;
  const request=++rack2DonorRequest;
  // LIB-52R : même dans les consultations isolées, sans bouton disponible.
  rack2DonorSelection = null;
  if (typeof donorApply !== 'undefined' && donorApply) donorApply.disabled = true;
  try {
    // All private references, SHA and native byte proofs rechecked at click.
    const candidates=await donorVault.listAtomicMonoChainsForSource(
      sourceAtStart,{targetChainId});
    if(request!==rack2DonorRequest || rack2Workspace!==workspace ||
       nativeDonorSelectedChain()!==targetChainId || !donorDialog.open) return;
    if(candidates.length!==1 ||
       candidates[0].first.id!==donorAtomicPairs[0].first.id ||
       candidates[0].second.id!==donorAtomicPairs[0].second.id)
      throw new Error('Choix de modèles modifié : aucune insertion.');
    const {first,second}=candidates[0];
    const donors={emptyBefore:first.sourceBytes,f6After:first.donorBytes,
      appendBefore:second.sourceBytes,stackAfter:second.donorBytes};
    const preview=workspace.previewAtomicDocumentedMonoChain(donors,targetChainId);
    if(preview.addedPlugins.length!==2 ||
       !confirm(`Créer F6 → RCompressor sur ${preview.chainName} ?\n`+
         'Deux couples LiveProfessor vérifiés seront combinés en mémoire. '+
         'Les connexions et les autres chaînes restent inchangées. '+
         'Exporter ensuite une NOUVELLE COPIE .rack2.')) {
      donorStatus.textContent='Insertion atomique annulée sans modification.';
      return;
    }
    if(rack2Workspace!==workspace || nativeDonorSelectedChain()!==targetChainId)
      throw new Error('Session ou chaîne modifiée avant la confirmation.');
    // AU/Donor batch-18: the initial inventory is not a final approval.
    // Check both donor records in one readonly IDB transaction after the human
    // confirmation, then reject changes to the session or selected target.
    const canCommit=()=>request===rack2DonorRequest && rack2Workspace===workspace &&
      !workspace.dirty && donorDialog.open && donorLibraryProductId===productAtStart &&
      nativeDonorSelectedChain()===targetChainId && (()=>{
        const current=workspace.toRack2Copy();
        return current.length===sourceAtStart.length &&
          current.every((value,index)=>value===sourceAtStart[index]);
      })();
    await donorVault.assertUnchangedPair([first,second],{canRead:canCommit});
    if(!canCommit())throw new Error('Sélection ou session groupée modifiée avant la greffe.');
    const result=workspace.insertAtomicDocumentedMonoChain(donors,targetChainId);
    donorDialog.close();
    renderRack2Workspace();
    notify(`Chaîne F6 → RCompressor ajoutée sur ${result.chainName} en une opération. `+
      'Exporter une nouvelle copie puis vérifier dans LiveProfessor.');
  } catch(error) {
    if(request===rack2DonorRequest && donorDialog.open)
      donorStatus.textContent=`Insertion atomique refusée : ${error.message}`;
  } finally {
    if(request===rack2DonorRequest && donorDialog.open)
      donorAtomicChain.disabled=donorAtomicPairs.length!==1;
  }
};
donorLoad.onclick = async () => {
  const record = rack2DonorRecords.find(r => r.id === donorSaved.value);
  if (!record || (donorLibraryProductId && record.productId !== donorLibraryProductId) ||
      !rack2Workspace || (rack2Workspace.dirty && !rack2AttestedAUIds.includes(record.id))) return;
  const crossSession = rack2CrossSessionDonorIds.includes(record.id);
  if (!crossSession && nativeDonorSelectedChain() !== record.chainId) {
    donorStatus.textContent = `Modèle réservé à ${record.chainName} : sélectionner cette chaîne avant insertion.`;
    donorApply.disabled = true;
    return;
  }
  const workspace = rack2Workspace;
  const request = ++rack2DonorRequest;
  rack2DonorSelection = null;
  donorApply.disabled = true;
  try {
    const sourceAtPreview = workspace.toRack2Copy();
    const sourceHashAtPreview = await sha256Rack2(sourceAtPreview);
    const portable = rack2PortableDonorIds.includes(record.id);
    if (await sha256Rack2(record.donorBytes) !== record.donorHash ||
        (!portable && !crossSession && await sha256Rack2(workspace.toRack2Copy()) !== record.sourceHash) ||
        ((portable || crossSession) && (!record.sourceBytes ||
          await sha256Rack2(record.sourceBytes) !== record.sourceHash)))
      throw new Error('Empreinte source/référence/donneur non conforme.');
    const selectedForAppend = workspace.chains.find(c=>c.id===nativeDonorSelectedChain());
    const crossSessionAppend = crossSession && selectedForAppend?.plugins.length===1;
    const attestedAU = rack2AttestedAUIds.includes(record.id);
    const localApproval=rack2AUApprovals.find(a=>a.id===`${record.sourceHash}|${record.donorHash}`) || null;
    const summary = attestedAU ?
      await workspace.previewAttestedNativeAU(record.sourceBytes,record.donorBytes,nativeDonorSelectedChain(),localApproval) :
      crossSession ?
      crossSessionAppend ? workspace.previewCrossSessionDocumentedAppend(record.sourceBytes,record.donorBytes,nativeDonorSelectedChain()) :
      workspace.previewCrossSessionMonoF6(record.sourceBytes,record.donorBytes,nativeDonorSelectedChain()) :
      portable ? workspace.previewDocumentedPluginDonorFromReference(record.sourceBytes,record.donorBytes) :
      workspace.previewDocumentedPluginDonor(record.donorBytes);
    if (request !== rack2DonorRequest || rack2Workspace !== workspace ||
        !donorDialog.open || (workspace.dirty && !attestedAU)) return;
    if (await sha256Rack2(workspace.toRack2Copy()) !== sourceHashAtPreview)
      throw new Error('Session modifiée depuis le début de l’aperçu enregistré.');
    if (request !== rack2DonorRequest || rack2Workspace !== workspace ||
        !donorDialog.open || (workspace.dirty && !attestedAU)) return;
    if (nativeDonorSelectedChain() !== summary.chainId)
      throw new Error('La chaîne sélectionnée diffère de la cible native du donneur.');
    if (summary.pluginTypeId !== record.pluginTypeId ||
        (!crossSession && summary.chainId !== record.chainId) ||
        summary.hostFormat !== record.hostFormat)
      throw new Error('La variante ou la chaîne diffère du modèle enregistré.');
    rack2DonorSelection = {workspace, bytes:record.donorBytes.slice(), summary,
      fromVault:true,donorId:record.id,request,sourceHashAtPreview,vaultRecord:record,
      referenceBefore:portable ? record.sourceBytes.slice() : null,
      validatedGenericBefore:attestedAU ? record.sourceBytes.slice() : null,
      localApproval:attestedAU ? localApproval : null,
      crossSessionAppend,
      crossSessionBefore:crossSession ? record.sourceBytes.slice() : null};
    donorSave.checked = false;
    donorStatus.textContent = `Exemple enregistré : ${record.productName} · ${summary.pluginName} sur `+
      `${summary.chainName}. ${attestedAU ? 'AU : attestation du couple et greffe native contrôlées ; ' :
         crossSession ? `Chaîne mono ${summary.chainName} vérifiée dans une session de 1 à 3 chaînes vides ; ` :
         portable ? 'Source initiale et éditions visuelles vérifiées ; ' : ''}`+
        'Une confirmation reste nécessaire avant toute insertion.';
    donorApply.disabled = false;
  } catch (error) {
    if (request === rack2DonorRequest && donorDialog.open)
      donorStatus.textContent = `Modèle enregistré refusé : ${error.message}`;
  }
};
// Une ancienne entrée IndexedDB n'a pas de beforeBytes : ajout EXPLICITE et
// uniquement depuis son fichier source exact déjà vérifié. Aucun .rack2 modifié.
donorUpgrade.onclick = async () => {
  const record = rack2DonorRecords.find(r => r.id === donorSaved.value);
  const workspace = rack2Workspace;
  if (!record || !workspace || workspace.dirty || record.sourceBytes ||
      record.sourceHash !== rack2DonorSourceHash) return;
  donorUpgrade.disabled = true;
  const request = ++rack2DonorRequest;
  // LIB-52R : même dans les consultations isolées, sans bouton disponible.
  rack2DonorSelection = null;
  if (typeof donorApply !== 'undefined' && donorApply) donorApply.disabled = true;
  try {
    const source = workspace.toRack2Copy();
    if (await sha256Rack2(source) !== record.sourceHash ||
        await sha256Rack2(record.donorBytes) !== record.donorHash)
      throw new Error('Empreinte du modèle ancien ou de sa source invalide.');
    const summary = workspace.previewDocumentedPluginDonor(record.donorBytes);
    if (summary.chainId !== record.chainId || summary.pluginTypeId !== record.pluginTypeId ||
        summary.hostFormat !== record.hostFormat || nativeDonorSelectedChain() !== record.chainId)
      throw new Error('Chaîne ou variante du modèle ancien différente.');
    if (rack2Workspace !== workspace || !donorDialog.open || request !== rack2DonorRequest) return;
    if (!confirm('Conserver également les octets de la session AVANT dans ce navigateur ? '+
      'Cela permettra seulement la réutilisation après renommage ou recoloration vérifiés '+
      'du F6 mono sur KICK. Aucune session ne sera modifiée.')) return;
    // A second tab or an in-dialog selection switch must not confirm a
    // migration with a stale donor/source after the asynchronous read.
    const canUpgrade = () => request===rack2DonorRequest && rack2Workspace===workspace &&
      !workspace.dirty && donorDialog.open && nativeDonorSelectedChain()===record.chainId &&
      donorSaved.value===record.id && rack2DonorSourceHash===record.sourceHash &&
      rack2DonorRecords.some(item=>item===record) &&
      sameOpenNativeSource(workspace, source);
    await donorVault.save({...record,sourceBytes:source},{canWrite:canUpgrade});
    if (request !== rack2DonorRequest || rack2Workspace !== workspace || !donorDialog.open) return;
    await refreshNativeDonors(workspace,request);
    donorStatus.textContent = 'Référence du modèle ancien conservée localement après vérification SHA-256. '+
      'Aucune licence, session ou insertion modifiée.';
  } catch (error) {
    if (request === rack2DonorRequest && donorDialog.open)
      donorStatus.textContent = `Ajout de référence refusé : ${error.message}`;
  } finally {
    if (request === rack2DonorRequest && donorDialog.open) renderSavedDonors();
  }
};
donorForget.onclick = async () => {
  const record = rack2DonorRecords.find(r => r.id === donorSaved.value);
  if (!record || !confirm(`Effacer le donneur local « ${record.productName} · ${record.pluginName} » ?`)) return;
  const workspace = rack2Workspace;
  const selectedChain = nativeDonorSelectedChain();
  const request = ++rack2DonorRequest;
  // LIB-52R : même dans les consultations isolées, sans bouton disponible.
  rack2DonorSelection = null;
  if (typeof donorApply !== 'undefined' && donorApply) donorApply.disabled = true;
  const canDelete = () => request === rack2DonorRequest && donorDialog.open &&
    rack2Workspace === workspace && nativeDonorSelectedChain() === selectedChain &&
    donorSaved.value === record.id;
  let approvalRevoked = false;
  try {
    // DONNEUR-RETRAIT-20: never trust rack2AUApprovals, a UI snapshot which
    // may predate a proof created in another tab. Read the CURRENT approval
    // vault, then revoke the exact receipt before removing its donor.
    // If the list found no proof, still perform an idempotent transactional
    // delete: a second tab may have created the proof since the list read.
    const approvalId=`${record.sourceHash}|${record.donorHash}`;
    const localAUApproval=(await auApprovalVault.list()).find(a=>a.id===approvalId) || null;
    if (!canDelete()) throw new Error('Sélection modifiée depuis la confirmation : donneur conservé.');
    // The two vaults live in distinct IndexedDB databases: this is safe
    // ordering, NOT an atomic cross-database deletion or an inter-tab lock.
    if(localAUApproval) approvalRevoked = await auApprovalVault.delete(localAUApproval.id,
      {expectedApproval:localAUApproval,canWrite:canDelete});
    else approvalRevoked = await auApprovalVault.delete(approvalId,{canWrite:canDelete});
    await donorVault.delete(record.id,{expectedRecord:record,canWrite:canDelete});
    if (request !== rack2DonorRequest || rack2Workspace !== workspace || !donorDialog.open) return;
    await refreshNativeDonors(workspace,request);
    donorStatus.textContent = 'Donneur local supprimé. Aucune session .rack2 modifiée.';
  } catch (error) {
    if (request === rack2DonorRequest && donorDialog.open)
      donorStatus.textContent = `Suppression locale impossible : ${error.message}`+
        (approvalRevoked ? ' Attention : l’attestation AU a déjà été révoquée ; '+
          'le donneur reste archivé. Réouvrir ce dialogue pour actualiser l’état.' : '');
  }
};
donorApply.onclick = async () => {
  if (!rack2DonorSelection || rack2Workspace !== rack2DonorSelection.workspace) {
    donorStatus.textContent = 'La session a changé : choisir de nouveau un donneur.';
    donorApply.disabled = true;
    return;
  }
  const selection = rack2DonorSelection;
  donorApply.disabled = true;
  let record = null;
  try {
    if (donorSave.checked && !selection.fromVault) {
      const product = catalog?.plugins?.find(p => p.id === donorProduct.value);
      if (!product || product.exclude || product.duplicateOf || product.recordType === 'instrument')
        throw new Error('Choisir explicitement une fiche de plugin existante avant de conserver ce modèle.');
      record = await prepareDonorRecord(selection.workspace.toRack2Copy(),selection.bytes,
        product,selection.summary);
      if (rack2DonorSourceHash !== null && record.sourceHash !== rack2DonorSourceHash)
        throw new Error('La session a changé pendant le rapprochement.');
    }
    if (rack2Workspace !== selection.workspace || !donorDialog.open)
      throw new Error('Session changée avant insertion : aucune modification.');
    if (nativeDonorSelectedChain() !== selection.summary.chainId)
      throw new Error('La chaîne sélectionnée a changé : aucune insertion autorisée.');
    // UI cache is only a preview. A donor removed or replaced in another tab
    // must be rejected by a fresh IndexedDB read before every insertion.
    const selectedDonor = selection.fromVault ? selection.vaultRecord : null;
    const canUseSelectedDonor = () => rack2Workspace === selection.workspace &&
      (!selection.workspace.dirty || !!selection.validatedGenericBefore) && donorDialog.open &&
      rack2DonorSelection === selection &&
      rack2DonorRequest === selection.request &&
      nativeDonorSelectedChain() === selection.summary.chainId &&
      (!selection.fromVault || (donorSaved.value === selection.donorId &&
        rack2DonorRecords.includes(selectedDonor)));
    // The donor, product and native writer may be valid but the session itself
    // can still change while the UI awaits IndexedDB or a user confirmation.
    const assertSourceAtPreview = async () => {
      if (!canUseSelectedDonor() || !selection.sourceHashAtPreview)
        throw new Error('Aperçu d’insertion périmé : reprendre la sélection.');
      const actualHash = await sha256Rack2(selection.workspace.toRack2Copy());
      if (!canUseSelectedDonor() || actualHash !== selection.sourceHashAtPreview)
        throw new Error('Session modifiée depuis l’aperçu : insertion refusée.');
    };
    await assertSourceAtPreview();
    if(selection.fromVault && (!selectedDonor || !canUseSelectedDonor() ||
       selectedDonor.id!==selection.donorId ||
       selectedDonor.donorHash!==await sha256Rack2(selection.bytes)))
      throw new Error('Donneur archivé remplacé ou sélection modifiée : aucune insertion.');
    const chosenProductId = selectedDonor?.productId || record?.productId ||
      donorLibraryProductId;
    // Revocation in another tab must be observed before every native write.
    if(selection.localApproval){
      const current=(await auApprovalVault.list()).find(a=>a.id===selection.localApproval.id);
      if(!current || JSON.stringify(current)!==JSON.stringify(selection.localApproval))
        throw new Error('Attestation AU locale retirée ou modifiée depuis la sélection.');
    }
    if(selection.validatedGenericBefore && !confirm(
       `Insérer ${selection.summary.pluginName} AU sur ${selection.summary.chainName} ?\n`+
       'Donneur LP attesté, SHA-256 contrôlés. Exporter uniquement une NOUVELLE COPIE .rack2.'))
      throw new Error('Insertion annulée par l’utilisateur.');
    // Exact read-only revalidation at the last awaited step before the native
    // writer. The stored donor may have been removed in a second browser tab.
    if (selection.fromVault)
      await donorVault.assertUnchanged(selectedDonor,{canRead:canUseSelectedDonor});
    await assertSourceAtPreview();
    // For AU, repeat checks AFTER the awaited binary plan and IndexedDB
    // re-read, immediately before the workspace adopts its prepared result.
    const canCommitAU = async () => {
      const stillSelected = canUseSelectedDonor();
      if(!stillSelected)return false;
      // The AU binary plan may await SHA/IndexedDB. Recheck the exact donor
      // after that preparation, before the workspace adopts its result.
      if(selection.fromVault)
        await donorVault.assertUnchanged(selectedDonor,{canRead:canUseSelectedDonor});
      if(selection.localApproval){
        const fresh=(await auApprovalVault.list()).find(a=>a.id===selection.localApproval.id);
        if(!fresh || JSON.stringify(fresh)!==JSON.stringify(selection.localApproval))
          return false;
      }
      await assertSourceAtPreview();
      return canUseSelectedDonor();
    };
    const result = selection.validatedGenericBefore ?
      await rack2Workspace.insertAttestedNativeAU(selection.validatedGenericBefore,
        selection.bytes,selection.summary.chainId,selection.localApproval,canCommitAU) :
      selection.crossSessionBefore ?
      selection.crossSessionAppend ?
        rack2Workspace.insertCrossSessionDocumentedAppend(selection.crossSessionBefore,selection.bytes,selection.summary.chainId) :
        rack2Workspace.insertCrossSessionMonoF6(selection.crossSessionBefore,selection.bytes,selection.summary.chainId) :
      selection.referenceBefore ?
        rack2Workspace.insertDocumentedPluginDonorFromReference(selection.referenceBefore,selection.bytes) :
        rack2Workspace.insertDocumentedPluginDonor(rack2DonorSelection.bytes);
    donorDialog.close();
    renderRack2Workspace();
    notify(`${result.pluginName} ajouté sur ${result.chainName} dans la session en mémoire. ` +
      'Exporter une nouvelle copie .rack2 et la vérifier dans LiveProfessor.');
    // Mémoriser uniquement le choix de variante associé à une fiche explicitement
    // confirmée, APRES réussite de l'opération native, jamais à l'ouverture.
    if (chosenProductId) {
      try {
        const variant = describeRack2PluginVariant({
          typeId:selection.summary.pluginTypeId, name:selection.summary.pluginName
        },{appVersion:'2026.1.0'});
        persistConfirmedRack2VariantPreference(globalThis.localStorage,chosenProductId,{
          hostFormat:selection.summary.hostFormat,
          nativeEditionLabel:variant.nativeEditionLabel
        },{status:'committed',nativeInsertionVerified:true});
      } catch (error) {
        notify(`Insertion conservée, préférence non sauvegardée : ${error.message}`,true);
      }
    }
    if (record) {
      try {
        await donorVault.save(record);
        notify('Donneur enregistré localement pour cette session exacte, sans preuve de licence ajoutée.');
      } catch (error) {
        notify(`Insertion conservée mais enregistrement local du donneur impossible : ${error.message}`,true);
      }
    }
  } catch (error) {
    // LIB-51 : une erreur peut survenir après une attente IndexedDB/SHA.
    // Un aperçu refusé ne redevient jamais validé par simple nouveau clic.
    // Ne jamais modifier l'état d'un dialogue fermé ou d'une sélection plus récente.
    if (donorDialog.open && rack2Workspace === selection.workspace &&
        rack2DonorSelection === selection && rack2DonorRequest === selection.request) {
      rack2DonorSelection = null;
      donorApply.disabled = true;
      donorStatus.textContent = `Insertion refusée sans modification : ${error.message}. ` +
        'Rechoisir le modèle ou réimporter le donneur pour refaire la vérification.';
    }
  }
};

function showRack2VariantInventory() {
  const selectedNativeTypeId = typeof rack2VisualPrefillTypeId === 'string' ? rack2VisualPrefillTypeId : null;
  if (typeof rack2VisualPrefillTypeId !== 'undefined') rack2VisualPrefillTypeId = null;
  if (!rack2Workspace || !rack2Native) return;
  const dialog = $('#rack2-variants-dialog');
  const table = $('#rack2-variants-list');
  try {
    const currentWorkspace = rack2Workspace;
    // L'inventaire du fichier est une source de DESCRIPTION, jamais de droits.
    const inventory = inventoryRack2PluginVariants(rack2Native.source);
    table.replaceChildren();
    for (const variant of inventory.variants) {
      const item = document.createElement('li');
      const label = nativeText('strong', '', variant.name || 'Plugin sans nom vérifié');
      const detail = nativeText('small', '',
        `${variant.hostFormat} · ${variant.declaredBusVariant === 'mono' ? 'libellé mono' :
        variant.declaredBusVariant === 'stereo' ? 'libellé stéréo' : 'canaux indéterminés'} ·
        ${variant.instances.length} instance(s) · ${variant.identityStatus}`);
      item.append(label, detail);
      table.append(item);
    }
    if (!inventory.variants.length)
      table.append(nativeText('li', '', 'Aucune variante de plugin dans ce fichier.'));
    $('#rack2-variants-description').textContent =
      `Lecture seule · ${inventory.pluginInstanceCount} instance(s), ${inventory.variants.length} variante(s). ` +
      'Présence dans ce fichier ≠ installation, licence ou insertion autorisée.';

    // VISUELS-41 : association volontaire de documentation visuelle valable
    // pour cette ouverture .rack2 seulement. Aucune preuve de licence / insertion.
    const source = $('#rack2-variant-link-native');
    const search = $('#rack2-variant-link-search');
    const products = $('#rack2-variant-link-product');
    const chains = $('#rack2-variant-link-chain');
    const confirm = $('#rack2-variant-link-confirm');
    const status = $('#rack2-variant-link-status');
    const results = $('#rack2-variant-link-results');
    const validVariants = inventory.variants.filter(v => v.typeId &&
      ['exemple-documente', 'declare-dans-fichier'].includes(v.identityStatus));
    source.replaceChildren(new Option('Choisir une variante…', ''),
      ...validVariants.map(v => new Option(`${v.name} · ${v.hostFormat}`, v.typeId)));
    chains.replaceChildren(new Option('Choisir une chaîne…', ''),
      ...currentWorkspace.chains.map(c => new Option(`${c.name} · ${c.inputFormat} → ${c.outputFormat}`, c.id)));
    search.value = '';
    products.replaceChildren(new Option('Rechercher une fiche par nom…', ''));
    confirm.disabled = true;
    results.replaceChildren();
    const catalogReady = catalog && Array.isArray(catalog.plugins);
    const preferences = readRack2VariantPreferences(storage);
    let confirmations = []; // Choix explicitement confirmés, jamais écrits dans un .rack2.
    confirmations = rack2VisualLinks.list(currentWorkspace); // Valables pour cette ouverture uniquement.
    const live = () => rack2Workspace === currentWorkspace && dialog.open;
    function renderMatches() {
      products.replaceChildren(new Option('Choisir une fiche…', ''));
      const query = search.value.trim().toLocaleLowerCase('fr');
      if (!catalogReady || query.length < 2) { confirm.disabled = true; return; }
      for (const product of catalog.plugins.filter(p => p && typeof p.id === 'string' &&
        typeof p.name === 'string' && !p.exclude && !p.duplicateOf &&
        p.recordType !== 'instrument' &&
        `${p.name} ${p.vendor || ''} ${p.id}`.toLocaleLowerCase('fr').includes(query)).slice(0, 25)) {
        products.append(new Option(`${product.name} · ${product.vendor || 'Fabricant inconnu'}`, product.id));
      }
      confirm.disabled = !source.value || !products.value;
    }
    function renderLinked() {
      results.replaceChildren();
      if (!confirmations.length) {
        status.textContent = catalogReady ? 'Aucune association confirmée pour cette consultation.' :
          'Bibliothèque indisponible : aucun rapprochement possible.';
        return;
      }
      const chain = currentWorkspace.chains.find(c => c.id === chains.value);
      if (!chain) {
        status.textContent = `${confirmations.length} association(s) temporaire(s). Choisis une chaîne pour consulter les variantes.`;
        return;
      }
      const linkedIds = [...new Set(confirmations.map(c => c.productId))];
      status.textContent = `${confirmations.length} association(s) temporaire(s). Aucune installation, licence ou recette native attestée.`;
      for (const productId of linkedIds) {
        const plan = previewRack2ProductVariants({inventory, catalog, confirmations, productId,
          chainInputFormat:chain.inputFormat, chainOutputFormat:chain.outputFormat,
          preferences:preferences.status === 'ok' ? preferences.preferences : {}});
        const product = catalog.plugins.find(p => p.id === productId);
        const li = document.createElement('li');
        li.append(nativeText('strong', '', `${product?.name || productId} · ${plan.linkedCount} variante(s)`));
        for (const variant of plan.variants) {
          const channelLabel = variant.channelIndication === 'libelle-correspond' ? 'libellé de canaux concordant' :
            variant.channelIndication === 'libelle-different' ? 'libellé de canaux différent' :
            'canaux non établis';
          li.append(nativeText('small', '', `${variant.nativeName} · ${variant.hostFormat} · ${channelLabel} · ` +
            'insertion bloquée (installation/licence/compatibilité/recette non attestées)'));
        }
        results.append(li);
      }
    }
    search.oninput = () => { if (live()) renderMatches(); };
    source.onchange = () => { if (live()) renderMatches(); };
    products.onchange = () => { if (live()) confirm.disabled = !source.value || !products.value; };
    chains.onchange = () => { if (live()) renderLinked(); };
    confirm.onclick = () => {
      if (!live() || !catalogReady || !source.value || !products.value) return;
      const variant = validVariants.find(v => v.typeId === source.value);
      const product = catalog.plugins.find(p => p.id === products.value);
      if (!variant || !product) return;
      const candidate = {typeId:variant.typeId, nativeName:variant.name,
        hostFormat:variant.hostFormat, declaredBusVariant:variant.declaredBusVariant,
        productId:product.id, confirmed:true};
      const next = [...confirmations.filter(x => x.typeId !== candidate.typeId), candidate];
      try {
        // Contrôle complet AVANT de retenir une association, même temporaire.
        previewRack2ProductVariants({inventory, catalog, confirmations:next,
          productId:product.id, chainInputFormat:'mono', chainOutputFormat:'mono'});
        rack2VisualLinks.confirm(currentWorkspace,inventory,catalog,variant.typeId,product.id);
        confirmations = next;
        renderLinked();
        renderRack2Workspace();
      } catch (error) { status.textContent = `Association refusée : ${error.message}`; }
    };
    // Un clic sur une vignette native ouvre directement le choix documentaire.
    // Il ne présélectionne JAMAIS une fiche sur la seule base du nom du plugin.
    if (typeof selectedNativeTypeId === 'string' &&
        validVariants.some(v => v.typeId === selectedNativeTypeId)) {
      source.value = selectedNativeTypeId;
      const selected = validVariants.find(v => v.typeId === selectedNativeTypeId);
      search.value = (selected?.name || '').replace(/ \([ms]\)$/, '');
      renderMatches();
      document.querySelector('.rack2-variant-link-panel').open = true;
    }
    renderLinked();
    if (!dialog.open) dialog.showModal();
  } catch (error) {
    notify(`Inventaire des variantes refusé : ${error.message}`, true);
  }
}
$('#rack2-workspace-variants').onclick = showRack2VariantInventory;
$('#rack2-variants-close').onclick = () => $('#rack2-variants-dialog').close();
function nativePluginTile(plugin) {
  // Même structure visuelle que les plugins du constructeur, jamais d'événement
  // d'édition/drag tant que les états AU/VST3 ne peuvent pas être traités sans perte.
  const tile = document.createElement('figure');
  tile.className = 'plugin-tile rack2-native-plugin-tile';
  const explicitlyLinked = rack2VisualLinks.hasLink(rack2Workspace,plugin);
  const manual = rack2VisualLinks.forTile(rack2Workspace,plugin,catalogById);
  const automatic = explicitlyLinked ? null : rack2VisualLinks.autoForTile(rack2Workspace,plugin,catalogById);
  const illustrated = manual || automatic;
  tile.title = `${plugin.name} · ${plugin.format} · état préservé (lecture seule) · ` +
    (manual ? 'illustration documentaire choisie manuellement, sans preuve de licence' :
      automatic ? 'illustration documentaire proposée automatiquement pour cet identifiant attesté, sans preuve de licence' :
      'clic pour choisir volontairement une illustration');
  const art = illustrated ? thumbnails.create(illustrated) : document.createElement('div');
  if (!illustrated) {
    art.className = 'plugin-art';
    art.append(nativeText('span', '', `${plugin.format}\npréservé`));
  }
  const caption = nativeText('figcaption', '', plugin.name);
  tile.append(art, caption);
  tile.tabIndex = 0;
  tile.onclick = () => { rack2VisualPrefillTypeId = plugin.typeId; showRack2VariantInventory(); };
  tile.onkeydown = event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    rack2VisualPrefillTypeId = plugin.typeId;
    showRack2VariantInventory();
  };
  return tile;
}
function renderRack2Workspace() {
  if (!rack2Workspace) return;
  const chains = rack2Workspace.chains;
  const info = rack2Workspace.summary;
  syncChainSelection(chains.map(chain => chain.id), `rack2/${rack2Workspace.fileName}`);
  $('#project-name').textContent = rack2Workspace.fileName;
  $('#project-name').title = rack2Workspace.fileName;
  $('#header-session-name').textContent = 'LiveProfessor (.rack2)';
  $('#target-machine').textContent = 'Projet natif';
  $('#sample-rate').textContent = '— kHz';
  $('#routing-status').textContent = `Patch ${info.totalConnections} liaisons`;
  $('#session-name').textContent = rack2Workspace.fileName;
  $('#session-meta').textContent = `LiveProfessor ${info.appVersion} · ${chains.length} chaînes · ${info.pluginCount} plugin(s) · ${info.inputCount} IN / ${info.outputCount} OUT`;
  $('#rack2-workspace-title').textContent = 'Édition native .rack2 · lecture/écriture limitée';
  $('#rack2-workspace-summary').textContent = rack2Workspace.dirty ?
    'Copie de travail modifiée · export vers un nouveau fichier uniquement' :
    'Fichier source intact · export vers un nouveau fichier uniquement';
  const list = $('#chain-list'); // EXACTEMENT la zone du constructeur L-Prep classique.
  thumbnails.clear(list);
  list.replaceChildren();
  for (const chain of chains) {
    const row = document.createElement('article');
    row.className = 'chain-row';
    row.dataset.chain = chain.id;
    if (chain.color && CSS.supports('color', chain.color)) row.style.setProperty('--chain-color', chain.color);
    const heading = document.createElement('div');
    heading.className = 'chain-heading';
    const label = document.createElement('div');
    label.className = 'chain-label';
    const select = document.createElement('button');
    select.type = 'button';
    if (chain.color && CSS.supports('color', chain.color)) select.style.setProperty('--chain-color', chain.color);
    select.innerHTML = `<strong>${escapeHtml(chain.name)}</strong><small>${escapeHtml(formatLabels[chain.inputFormat === chain.outputFormat ? chain.inputFormat : `${chain.inputFormat}-to-${chain.outputFormat}`] || `${chain.inputFormat} → ${chain.outputFormat}`)}</small><small>LiveProfessor · natif</small>`;
    select.title = `${chain.name} · Glisser pour déplacer · Double-clic pour renommer`;
    startDrag(select, { kind: 'chain', chainId: chain.id, label: chain.name });
    select.ondblclick = () => editChainName(select, chain);
    select.onkeydown = event => {
      if (event.key === 'F2') { event.preventDefault(); editChainName(select, chain); }
    };
    if (rack2Workspace.canRemoveEmptyChain(chain.id))
      contextMenu(label, 'Supprimer cette chaîne vide', () => nativeRemoveEmptyMonoChain(chain));
    label.append(select);
    heading.append(nativePatchIndicator(chain), label);
    const strip = document.createElement('div');
    strip.className = 'plugin-strip';
    if (!chain.plugins.length) strip.textContent = 'Aucun plugin';
    else strip.append(...chain.plugins.map(nativePluginTile));
    row.append(heading, strip);
    row.onclick = event => {
      if (event.target.closest('.chain-patch, .rack2-native-plugin-tile')) return;
      clickChainSelection(chain.id, event);
    };
    list.append(row);
  }
  if (!chains.length) list.textContent = 'Aucune chaîne';
  $('#add-chain-menu').hidden = true;
  renderPresetSelector();
  $('#rack2-workspace-error').textContent = info.otherConnections ?
    `Attention : ${info.otherConnections} liaison(s) complexes préservées ; seules les connexions de la chaîne sélectionnée sont affichées.` : '';
  $('#rack2-workspace-reset').disabled = !rack2Workspace.dirty;
  renderNativeSelection();
  if ($('.center').classList.contains('patch-open')) renderPatch();
  renderSaveStatus();
  scheduleRoutingHeight();
}
function nativeRemoveEmptyMonoChain(chain) {
  if (!rack2Workspace || !rack2Workspace.canRemoveEmptyChain(chain.id)) return;
  if (rack2Workspace.canRemoveEmptyMonoChain(chain.id)) {
    if (!confirm(`Supprimer la chaîne mono vide « ${chain.name} » de la copie de travail ?`)) return;
  } else if (!confirm(`Supprimer la chaîne vide « ${chain.name} » de la copie de travail ?`)) return;
  nativeApplyChange(() => {
    rack2Workspace.removeEmptyChain(chain.id);
    resetChainSelection(rack2Workspace.chains.at(-1)?.id || null);
  });
}
$('#rack2-workspace-add-mono').onclick = () => {
  if (!rack2Workspace) return;
  const format = $('#rack2-workspace-add-format').value;
  if (!['mono','stereo','mono-stereo'].includes(format)) return;
  const name = prompt('Nom de la chaîne Insert vide', 'Nouvelle chaîne');
  if (name === null) return;
  nativeApplyChange(() => {
    const id = format === 'mono' ? rack2Workspace.addEmptyMonoChain(name) :
      rack2Workspace.addEmptyChain(name, format);
    resetChainSelection(id);
  });
};
$('#open-rack2-workspace').onclick = showRack2Workspace;
$('#rack2-workspace-close').onclick = closeRack2Workspace;
$('#rack2-workspace-download').onclick = saveRack2WorkspaceCopy;
$('#rack2-workspace-reset').onclick = () => {
  if (!rack2Workspace?.dirty) return;
  if (!confirm('Annuler tous les changements, y compris les destinations audio non exportées ?')) return;
  rack2Workspace.reset();
  renderRack2Workspace();
};

// SESSION-EDITION-25: bind metadata editor to the specific imported source.
// A newer selection must never receive edits prepared for a previous .rack2.
let rack2NativeEditorSource = null;
$('#rack2-native-cancel').onclick = () => {
  rack2NativeEditorSource = null;
  $('#rack2-native-dialog').close();
};
$('#edit-rack2-native').onclick = () => {
  if (!rack2Native) return;
  const container = $('#rack2-native-rows');
  container.replaceChildren();
  const { snapshot, fileName } = rack2Native;
  $('#rack2-native-source').textContent = `Source : ${fileName} · ${snapshot.chains.length} chaînes · ${snapshot.pluginCount} plugin(s)`;
  $('#rack2-native-error').textContent = '';
  for (const chain of snapshot.chains) {
    const line = document.createElement('div');
    line.className = 'rack2-native-row';
    line.dataset.chainId = chain.id;
    const movement = document.createElement('div');
    movement.className = 'rack2-native-movement';
    for (const [title, direction] of [['Monter', -1], ['Descendre', 1]]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = direction === -1 ? '↑' : '↓';
      button.setAttribute('aria-label', `${title} ${chain.name}`);
      button.onclick = () => {
        const sibling = direction === -1 ? line.previousElementSibling : line.nextElementSibling;
        if (sibling) { if (direction === -1) sibling.before(line); else sibling.after(line); }
      };
      movement.append(button);
    }
    const nameLabel = document.createElement('label');
    nameLabel.textContent = 'Nom';
    const name = document.createElement('input');
    name.className = 'rack2-native-name';
    name.type = 'text'; name.maxLength = 128; name.required = true; name.value = chain.name;
    nameLabel.append(name);
    const colorLabel = document.createElement('label');
    colorLabel.textContent = 'Couleur';
    const color = document.createElement('input');
    color.className = 'rack2-native-color';
    color.type = 'color'; color.value = chain.color || '#6574d8';
    colorLabel.append(color);
    const detail = document.createElement('small');
    detail.textContent = `${chain.inputFormat} → ${chain.outputFormat} · ${chain.plugins.length} plugin(s)`;
    line.append(movement, nameLabel, colorLabel, detail);
    container.append(line);
  }
  $('#rack2-preview-dialog').close();
  rack2NativeEditorSource = rack2Native;
  $('#rack2-native-dialog').showModal();
};
$('#rack2-native-download').onclick = () => {
  if (!rack2Native || rack2NativeEditorSource !== rack2Native ||
      !$('#rack2-native-dialog').open) {
    notify('Édition .rack2 périmée : rouvrir la session à modifier.', true);
    return;
  }
  try {
    const updates = [...$('#rack2-native-rows').children].map((line, order) => ({
      id: line.dataset.chainId,
      name: line.querySelector('.rack2-native-name').value.trim(),
      color: line.querySelector('.rack2-native-color').value,
      order
    }));
    const bytes = rewriteRack2Metadata(rack2Native.source, updates);
    downloadRack2Copy(copyRack2Name(rack2Native.fileName), bytes);
    $('#rack2-native-error').textContent = '';
    notify('Copie .rack2 téléchargée. Original intact ; vérifier la copie dans LiveProfessor.');
  } catch (error) {
    $('#rack2-native-error').textContent = error.message;
    notify(error.message, true);
  }
};
// SESSION-OUVERTURE-24: a previous File.arrayBuffer() can resolve after a
// newer selection. Only the latest request may publish the native preview or
// clear a successful result. No original file or open workspace is mutated.
let rack2OpenRequest = 0;
$('#open-rack2-file').onchange = async event => {
  const file = event.target.files?.[0];
  event.target.value = ''; // permet de rouvrir le même fichier.
  if (!file) return;
  const request = ++rack2OpenRequest;
  // Fail closed while the newer file is pending; an older preview must not be
  // usable as a source for an accidental constructor opening.
  rack2Native = null;
  // Close and invalidate any metadata editor tied to the previous source.
  rack2NativeEditorSource = null;
  const editorDialog = $('#rack2-native-dialog');
  if (editorDialog.open) editorDialog.close();
  const previewDialog = $('#rack2-preview-dialog');
  if (previewDialog.open) previewDialog.close();
  try {
    if (!/\.rack2$/i.test(file.name) || file.size < 32 ||
        file.size > 32 * 1024 * 1024)
      throw new Error('Fichier .rack2 invalide ou supérieur à 32 Mo.');
    const source = new Uint8Array(await file.arrayBuffer());
    if (request !== rack2OpenRequest) return;
    const project = readRack2Project(source);
    if (request !== rack2OpenRequest) return;
    const pending = { source, snapshot: project, fileName: file.name };
    const candidate = new Rack2Workspace(source, file.name);
    confirmRack2Departure(rack2Workspace, () => {
      if (request !== rack2OpenRequest) return;
      rack2Native = pending;
      activateRack2Workspace(candidate);
      notify(`Session ouverte : ${project.chains.length} chaîne(s).`);
    });
    return;
    $('#rack2-preview-name').textContent = file.name;
    $('#rack2-preview-summary').textContent =
      `LiveProfessor ${project.appVersion} · ${project.chains.length} chaînes · ` +
      `${project.pluginCount} plugin(s) · ${project.inputCount} IN / ${project.outputCount} OUT virtuels · ` +
      `${project.totalConnections} connexions audio`;
    const body = $('#rack2-preview-body');
    body.replaceChildren();
    for (const chain of project.chains) {
      const row = document.createElement('tr');
      const nameCell = document.createElement('td');
      const nameRow = document.createElement('span');
      nameRow.className = 'rack2-preview-chain';
      const swatch = document.createElement('i');
      swatch.className = 'rack2-preview-color';
      swatch.style.backgroundColor = chain.color || '#d5dde6';
      const name = document.createElement('strong');
      name.textContent = chain.name;
      nameRow.append(swatch, name);
      nameCell.append(nameRow);
      row.append(nameCell);
      for (const value of [
        chain.inputFormat, chain.outputFormat,
        chain.inputs.length ? chain.inputs.join(', ') : '—',
        chain.outputs.length ? chain.outputs.join(', ') : '—',
        chain.plugins.length ? chain.plugins.map(p => `${p.name} (${p.format})`).join(' · ') : '—'
      ]) {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      }
      body.append(row);
    }
    if (!project.chains.length) {
      const row = document.createElement('tr');
      const empty = document.createElement('td');
      empty.colSpan = 6;
      empty.textContent = 'Aucune chaîne dans ce projet.';
      row.append(empty);
      body.append(row);
    }
    const warnings = $('#rack2-preview-warnings');
    warnings.replaceChildren();
    for (const warning of project.warnings) {
      const paragraph = document.createElement('p');
      paragraph.textContent = `Attention : ${warning}`;
      warnings.append(paragraph);
    }
    const dialog = $('#rack2-preview-dialog');
    if (!dialog.open) dialog.showModal();
    notify(`Projet .rack2 analysé en lecture seule : ${project.chains.length} chaînes.`);
  } catch (error) {
    // An older failed read must never erase a newer successful preview.
    if (request !== rack2OpenRequest) return;
    rack2Native = null;
    notify(`Lecture .rack2 impossible : ${error.message}`, true);
  }
};
// PROJET-OUVERTURE-26: seul le dernier import JSON demandé peut remplacer le
// projet courant. Une édition en cours ou l'ouverture d'un workspace natif
// invalide également une lecture asynchrone devenue périmée.
let projectOpenRequest = 0;
$('#open-project').onclick = () => $('#open-file').click();
$('#open-file').onchange = async event => {
  const file = event.target.files?.[0];
  if (!file) return; // Annulation du sélecteur : ne retire pas l'import en cours.
  event.target.value = ''; // Réautoriser immédiatement la sélection du même fichier.
  const request = ++projectOpenRequest;
  const serviceAtSelection = controller.service;
  const revisionAtSelection = serviceAtSelection?.history?.revisionId;
  const currentContext = () => request === projectOpenRequest &&
    controller.service === serviceAtSelection &&
    controller.service?.history?.revisionId === revisionAtSelection && !rack2Workspace;
  try {
    const source = await file.text();
    if (request !== projectOpenRequest) return; // Une sélection plus récente prévaut.
    if (!currentContext())
      throw new Error('Le projet a changé pendant la lecture : import annulé.');
    let result = controller.importJSON(source);
    if (result.status === 'confirmation-required') {
      const message = controller.hasUnsavedChanges ?
        'Importer ce projet et abandonner les modifications non enregistrées ?' :
        'Ce projet est déjà ouvert. Le remplacer explicitement ?';
      if (!confirm(message)) return;
      if (!currentContext())
        throw new Error('Le projet a changé pendant la confirmation : import annulé.');
      result = controller.importJSON(source, { replaceCurrent: true });
    }
    if (result.status === 'opened') {
      rememberRevision(null);
      selectedChainId = null;
      $('.project-menu').open = false;
      showJsonWorkspace();
    }
    resultNotice(result, 'Projet ouvert.');
  } catch (error) {
    if (request === projectOpenRequest) notify(error.message, true);
  }
};
const fullLibrary = $('#full-library-view');
const fullLibraryFrame = $('#full-library-frame');
const openFullLibrary = $('#open-full-library');
function setFullLibraryOpen(open) {
  fullLibrary.hidden = !open;
  $('#builder-view').inert = open;
  openFullLibrary.setAttribute('aria-expanded', String(open));
  if (open) {
    if (!$('#builder-view').classList.contains('active')) showView('builder');
    if (!fullLibraryFrame.hasAttribute('src')) fullLibraryFrame.src = '../index.html?embed=lprep';
    $('#close-full-library').focus({ preventScroll: true });
  } else {
    renderLibrary();
    $('#secondary-menu summary').focus({ preventScroll: true });
  }
}
openFullLibrary.onclick = () => {
  $('#secondary-menu').open = false;
  setFullLibraryOpen(fullLibrary.hidden);
};
$('#close-full-library').onclick = () => setFullLibraryOpen(false);

$('#return-builder').onclick = () => {
  showView('builder');
  const trigger = [...$$('.chain-row')].find(row => row.dataset.chain === patchFocus?.chainId)?.querySelector('.chain-patch');
  trigger?.focus({ preventScroll: true });
};
function showView(view) {
  if (view === 'diagnostics' && !fullLibrary.hidden) setFullLibraryOpen(false);
  const patchOpen = view === 'patch';
  $('#builder-content').inert = patchOpen;
  $('#patch-view').inert = !patchOpen;
  $('.center').classList.toggle('patch-open', patchOpen);
  const mainView = view === 'patch' ? 'builder' : view;
  for (const tab of $$('#secondary-menu [data-view]')) {
    const active = tab.dataset.view === mainView;
    tab.classList.toggle('active', active);
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  for (const section of $$('.view')) section.classList.toggle('active', section.id === `${mainView}-view`);
  if (view === 'patch') renderPatch();
}
function showJsonWorkspace() {
  if (rack2Workspace) return;
  jsonWorkspaceVisible = true;
  document.body.dataset.workspaceMode = 'json';
  showView('builder');
}
$$('#secondary-menu [data-view]').forEach(button => button.onclick = () => {
  patchFocus = null;
  $('#secondary-menu').open = false;
  const landing = rack2Workspace || jsonWorkspaceVisible ? 'builder' : 'welcome';
  showView($('#diagnostics-view').classList.contains('active') ? landing : button.dataset.view);
});

function formatRate(rate) {
  return `${(rate / 1000).toLocaleString('fr-FR')} kHz`;
}

const machineDialog = $('#machine-dialog');
const rateDialog = $('#rate-dialog');
const machineForm = machineDialog.querySelector('form');
const rateForm = rateDialog.querySelector('form');
let audioContext;
for (const dialog of [machineDialog, rateDialog]) {
  dialog.querySelector('[data-close-audio]').onclick = () => dialog.close();
}
function captureAudioContext() {
  audioContext = { service: controller.service, sessionId: controller.activeSessionId,
    revision: controller.service.history.revisionId };
}
function currentAudioContext() {
  return audioContext?.service === controller.service && audioContext.sessionId === controller.activeSessionId &&
    audioContext.revision === controller.service.history.revisionId;
}
function refreshMachineDefinition() {
  const id = machineForm.elements.machine.value;
  const isNew = id === 'new';
  const machine = projectMachines(controller.project).find(item => item.machineId === id);
  const rates = machineSampleRates(machine);
  const editing = isNew || Boolean(machine && machineForm.elements.editRates.checked);
  $('#machine-rates-toggle').hidden = !machine;
  $('#machine-definition').hidden = !editing;
  $('#machine-new-name').hidden = !isNew;
  machineForm.elements.machineName.required = isNew;
  $('#machine-rates').replaceChildren(...[...new Set([...MACHINE_SAMPLE_RATES, ...rates])].sort((a, b) => a - b).map(rate => {
    const label = document.createElement('label');
    label.className = 'settings-check';
    const field = document.createElement('input');
    field.type = 'checkbox';
    field.name = 'machineRate';
    field.value = rate;
    field.checked = rates.includes(rate);
    label.append(field, formatRate(rate));
    return label;
  }));
  const current = controller.activeSession.audioGraph.sampleRate;
  $('#machine-note').textContent = machine && !editing
    ? rates.length ? current !== null && !rates.includes(current)
      ? `La fréquence actuelle (${formatRate(current)}) est incompatible.`
      : `Fréquences déclarées : ${rates.map(formatRate).join(', ')}.`
      : 'Fréquences prises en charge non renseignées.' : '';
}

$('#target-machine').onclick = () => {
  if (!controller.activeSession) return;
  captureAudioContext();
  machineForm.reset();
  machineForm.elements.machine.replaceChildren(new Option('Machine non définie', ''),
    ...projectMachines(controller.project).map(item => new Option(item.fallback.name, item.machineId)),
    new Option('Définir une machine…', 'new'));
  machineForm.elements.machine.value = controller.activeSession.targetMachineRef?.machineId || '';
  refreshMachineDefinition();
  machineDialog.showModal();
};
machineForm.elements.machine.onchange = () => { machineForm.elements.editRates.checked = false; refreshMachineDefinition(); };
machineForm.elements.editRates.onchange = refreshMachineDefinition;
machineForm.onsubmit = event => {
  event.preventDefault();
  if (!currentAudioContext()) { machineDialog.close(); notify('La session a changé.', true); return; }
  const id = machineForm.elements.machine.value;
  const existing = projectMachines(controller.project).find(item => item.machineId === id);
  const definition = !$('#machine-definition').hidden ? {
    name: id === 'new' ? machineForm.elements.machineName.value : existing.fallback.name,
    rates: [...machineForm.querySelectorAll('[name=machineRate]:checked')].map(field => Number(field.value))
  } : null;
  if (!definition && id === (controller.activeSession.targetMachineRef?.machineId || '')) { machineDialog.close(); return; }
  if (!confirm('Mettre à jour la machine cible ou ses fréquences déclarées ?')) return;
  const result = controller.chooseTargetMachine(id && id !== 'new' ? id : null, definition);
  if (result.status === 'committed') { machineDialog.close(); resultNotice(result, 'Machine cible mise à jour.'); }
  else $('#machine-note').textContent = result.diagnostics[0]?.message || 'Machine incompatible.';
};

$('#sample-rate').onclick = () => {
  if (!controller.activeSession) return;
  captureAudioContext();
  const session = controller.activeSession;
  const machine = projectMachines(controller.project).find(ref => ref.machineId === session.targetMachineRef?.machineId);
  const rates = machineSampleRates(machine);
  const current = session.audioGraph.sampleRate;
  rateForm.elements.rate.replaceChildren(new Option('Non définie', ''),
    ...rates.map(rate => new Option(formatRate(rate), rate)));
  if (current !== null && !rates.includes(current)) {
    rateForm.elements.rate.add(new Option(`${formatRate(current)} · fréquence actuelle non vérifiée`, current));
  }
  rateForm.elements.rate.value = current ?? '';
  $('#rate-note').textContent = rates.length
    ? 'Fréquences déclarées pour la machine cible. La compatibilité individuelle des plugins reste à vérifier.'
    : 'Renseignez les fréquences prises en charge dans le sélecteur de machine.';
  rateDialog.showModal();
};
rateForm.onsubmit = event => {
  event.preventDefault();
  if (!currentAudioContext()) { rateDialog.close(); notify('La session a changé.', true); return; }
  const rate = rateForm.elements.rate.value ? Number(rateForm.elements.rate.value) : null;
  if (rate === controller.activeSession.audioGraph.sampleRate) { rateDialog.close(); return; }
  if (!confirm('Modifier la fréquence de la session ? Les latences affichées seront recalculées.')) return;
  const result = controller.chooseSampleRate(rate);
  if (result.status === 'committed') { rateDialog.close(); resultNotice(result, 'Fréquence mise à jour.'); }
  else $('#rate-note').textContent = result.diagnostics[0]?.message || 'Fréquence incompatible.';
};

const startupService = controller.service;
try {
  if (!storage) throw new Error('Stockage des préférences indisponible.');
  const revisionId = storage.getItem(revisionKey);
  if (revisionId) {
    const loaded = await controller.openRevision(revisionId, {
      requireCurrent: true, sessionForProject: recentSessionForProject,
      canOpen: () => !rack2Workspace && controller.service === startupService &&
        storage.getItem(revisionKey) === revisionId
    });
    if (loaded.status === 'stale' && !controller.service && !rack2Workspace)
      throw new Error('La sélection mémorisée a changé pendant la lecture.');
  }
} catch (error) {
  if (controller.service === startupService && !rack2Workspace) {
    const status = $('#project-resume-status');
    status.textContent = `Reprise du travail L-Prep indisponible. ${error.message} Les projets enregistrés restent accessibles dans le menu Projets JSON.`;
    status.hidden = false;
  }
}
if (!controller.project) controller.createProject('Mon premier projet');
render();

loadCatalog().then(data => {
  catalog = data;
  catalogById = new Map(data.plugins.map(plugin => [plugin.id, plugin]));
  renderChains();
}).catch(error => { catalogError = error.message; }).finally(() => {
  ilokImportV1.refresh();
  if (ilokReviewPreview && $('#ilok-csv-preview-dialog').open) {
    renderILokReviewProducts();
    restoreILokDraft();
    syncILokReviewSelection();
    if (!ilokPilot) refreshILokPilot();
  }
  renderLibrary();
});
