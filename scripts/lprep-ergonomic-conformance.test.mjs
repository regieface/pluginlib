import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../lprep/index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../lprep/app.mjs', import.meta.url), 'utf8');
const css = readFileSync(new URL('../lprep/styles.css', import.meta.url), 'utf8');

test('ERGO-01 : la création native réutilise la fenêtre historique', () => {
  assert.match(app, /openSessionDraft\(\{ workspace: candidate, pendingNative: true,/);
  assert.match(app, /target\.workspace\.previewEmptyChainBatch/);
  assert.match(app, /target\?\.pendingNative \? 'Créer la session'/);
  assert.match(app, /!draftTarget\.pendingNative && !sessionDraft\.chains\.length/);
  assert.doesNotMatch(html, />＋ Chaîne vide</);
});

test('ERGO-01b : tous les champs validés restent visibles sans surpromesse native', () => {
  assert.match(html, /Nom de session<input name="sessionName"[^>]*required/);
  assert.match(html, /id="session-machine-field">Machine cible/);
  assert.match(html, />Profil audio<select name="environment"/);
  assert.match(html, />Fréquence<select name="sampleRate"><option value="48000">48 kHz<\/option><option value="96000">96 kHz<\/option>/);
  assert.match(html, /Inserts <input name="insertCount"[^>]*value="0"/);
  assert.match(html, /FX <input name="fxCount"[^>]*value="0"/);
  assert.match(html, /Monitoring <input name="monitoringCount"[^>]*value="0"/);
  assert.match(html, /<th>Type<\/th><th>Nom<\/th><th>Entrée<\/th><th>Sortie<\/th><th>Preset<\/th><th>Couleur<\/th><th>DLY<\/th>/);
  assert.match(app, /\$\('#session-machine-field'\)\.hidden = !!target\?\.pendingNative/);
  assert.match(app, /environmentSelect\.disabled = !!target\?\.pendingNative/);
  assert.match(app, /createSessionForm\.elements\.sampleRate\.disabled = !!target\?\.pendingNative/);
  assert.match(app, /createSessionForm\.elements\.fxCount\.disabled = !!target\?\.workspace/);
  assert.match(app, /createSessionForm\.elements\.monitoringCount\.disabled = !!target\?\.workspace/);
  assert.match(app, /seuls les Inserts sont exportables ; FX, Monitoring, presets, DLY et changement de fréquence restent indisponibles/);
  assert.match(app, /sorties 31–32 réservées à la musique/);
});

test('ERGO-01c : palette compacte et erreurs différées conservent les interactions', () => {
  assert.match(css, /\.session-chain-table \.session-draft-palette \{[\s\S]*?flex-wrap: nowrap;[\s\S]*?overflow-x: auto;/);
  assert.match(css, /\.session-draft-palette \.chain-color-swatch,[\s\S]*?flex: 0 0 17px;/);
  assert.match(app, /const touchedDraftPaths = new Set\(\)/);
  assert.match(app, /let revealAllDraftIssues = false/);
  assert.match(app, /const visible = issue => revealAllDraftIssues \|\| touchedDraftPaths\.has\(issue\.path\)/);
  assert.match(app, /touchedDraftPaths\.clear\(\);\s*revealAllDraftIssues = false;/);
  assert.match(app, /createSessionForm\.onsubmit = event => \{\s*event\.preventDefault\(\);\s*revealAllDraftIssues = true;/);
  assert.match(html, /<form id="create-session-form" novalidate>/);
});

test('ERGO-02 : le constructeur démarre horizontal, panneaux fermés', () => {
  assert.match(app, /settings: \{ open: false, width: 180/);
  assert.match(app, /library: \{ open: false, width: 320/);
  assert.match(app, /applyOrientation\(storage\?\.getItem\(orientationKey\)\)/);
  assert.match(app, /catch \{ applyOrientation\('horizontal'\); \}/);
});

test('ERGO-03 : ouverture directe et outils techniques absents du parcours V1', () => {
  assert.match(app, /activateRack2Workspace\(candidate\);\s*notify\(`Session ouverte/);
  assert.match(html, /id="rack2-workspace-donor"[^>]*hidden/);
  assert.match(html, /id="rack2-workspace-variants"[^>]*hidden/);
  assert.match(html, /id="rack2-preview-dialog" class="internal-tool"/);
  assert.match(html, /data-view="diagnostics" hidden/);
  assert.match(css, /\.internal-tool \{ display: none; \}/);
});

test('ERGO-04 : la bibliothèque conserve le double-clic direct', () => {
  assert.match(app, /row\.ondblclick = \(\) => \{[\s\S]*?addLibraryPlugin\(plugin\);/);
  assert.match(app, /void previewLibraryAUInsertion\(plugin\);/);
  assert.match(html, /Double-cliquez sur un plugin pour l’ajouter aux chaînes sélectionnées/);
});

test('ERGO-05 : les commandes techniques parallèles du Patch restent masquées', () => {
  assert.match(app, /const start = \$\('#native-patch-batch-start'\);\s*start\.hidden = true;/);
  assert.match(app, /emptyHardwarePatchTargets\.some\(item => item\.id === chain\.chainId\)/);
  assert.match(html, /id="native-patch-batch-apply"[^>]*>Confirmer le Patch</);
  assert.doesNotMatch(html, /Raccorder des Inserts vides/);
});
