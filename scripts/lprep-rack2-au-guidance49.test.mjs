import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
test('UX49: file input remains .rack2-only in donor dialog',()=>{
  assert.match(html, /id="rack2-donor-file" type="file" accept="\.rack2,application\/octet-stream"/);
});
test('UX49: accessible AVANT/APRÈS flow is explicitly described',()=>{
  assert.match(html, /aria-describedby="rack2-donor-pair-help"/);
  assert.match(html, /id="rack2-donor-pair-help"/);
  for(const term of ['AVANT','APRÈS','déjà attestée','nouvelle copie','modèles locaux'])
    assert.ok(html.includes(term),term);
});
test('UX49: no new AU rights or auto-writing in dialog help',()=>{
  assert.match(html, /un AU inconnu reste en lecture seule/);
  assert.match(html, /reconnaissance exige les deux fichiers exacts/);
});
test('UX49: verified AU UI path remains explicit',()=>{
  assert.match(app, /previewAttestedNativeAU\(/);
  assert.match(app, /insertAttestedNativeAU\(/);
  assert.match(app, /donorApply\.disabled = true/);
});
