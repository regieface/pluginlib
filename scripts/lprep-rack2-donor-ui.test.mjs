import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root = new URL('../lprep/', import.meta.url);
const app=readFileSync(new URL('app.mjs',root),'utf8');
const html=readFileSync(new URL('index.html',root),'utf8');
const workspace=readFileSync(new URL('lprep-rack2-workspace.mjs',root),'utf8');

test('INSERT01: UI visible uniquement dans constructeur natif',()=>{
  assert.match(html,/id="rack2-workspace-donor"/);
  assert.match(html,/id="rack2-donor-dialog"/);
  assert.match(html,/id="rack2-donor-file"[^>]*type="file"/);
  assert.match(app, /rack2DonorSelection = null/);
  assert.match(app,/workspace\.previewDocumentedPluginDonor\(bytes\)/);
  assert.match(app,/rack2Workspace\.insertDocumentedPluginDonor\(rack2DonorSelection\.bytes\)/);
  assert.match(html,/Toute autre opération est refusée/);
  assert.match(html,/Le fichier importé et le donneur ne sont jamais écrasés/);
});
test('INSERT01: refus des entrées invalides et consentement avant mutation',()=>{
  assert.match(html,/id="rack2-donor-apply"[^>]*disabled/);
  assert.match(app,/if \(!\/\\\.rack2\$\/i\.test\(file\.name\)/);
  assert.match(app,/file\.size > 32 \* 1024 \* 1024/);
  assert.match(app,/rack2Workspace !== workspace \|\| !donorDialog\.open/);
  assert.match(app,/if \(!rack2DonorSelection \|\| rack2Workspace !== rack2DonorSelection\.workspace\)/);
  assert.match(workspace,/if \(this\.dirty\)/);
  assert.match(workspace,/planDocumentedRack2PluginInsertion\(this\.#source, donor\)/);
  assert.match(workspace,/this\.#adoptStructuralCopy\(plan\.bytes\)/);
});
test('INSERT01: aucun automatisme d’écriture disque ou persistance utilisateur',()=>{
  assert.doesNotMatch(app,/showSaveFilePicker\(|createWritable\(|writeFileSync\(/);
  assert.doesNotMatch(workspace,/writeFileSync\(|createWritable\(/);
  assert.match(app,/copyRack2Name\(rack2Workspace\.fileName\)/);
});
