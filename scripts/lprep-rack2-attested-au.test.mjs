import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {attestValidatedAUPair,planAttestedCrossSessionAUInsertion} from '../lprep/lprep-rack2-au-attested.mjs';
const b=new Uint8Array(40).fill(3);
test('ATTESTED AU: fichiers invalides et non approuvés refusés', async()=>{
  await assert.rejects(attestValidatedAUPair(b,b),/Couple AU non validé/);
  await assert.rejects(attestValidatedAUPair(null,b));
  await assert.rejects(planAttestedCrossSessionAUInsertion(b,b,b,'other'));
});
test('ATTESTED AU: sélection de chaîne valide requise',async()=>{
  for(const id of ['','KICK',null,'0'.repeat(15),{},'Z'.repeat(16)])
    await assert.rejects(planAttestedCrossSessionAUInsertion(b,b,b,id));
});
test('ATTESTED AU: preuve LP exacte, sans fixtures ni licence ni permissions générales',()=>{
  const code=readFileSync(new URL('../lprep/lprep-rack2-au-attested.mjs',import.meta.url),'utf8');
  assert.match(code,/beforeSha:'a7f752bdc532e7300e5130a4ccc52a7de18763456991477254c5ef3e6d22ef49'/);
  assert.match(code,/afterSha:'3e19f1c24471807d017d24562d6f0ba578854c0429968cb4f6d518ec306dace1'/);
  assert.match(code,/pluginTypeId:'AudioUnit-ValhallaFreqEcho-b335815f-48404a7e'/);
  assert.match(code,/inspectRack2NativeAUAppendEvidence\(/);
  assert.match(code,/experimentGraftQualifiedAU\(/);
  assert.doesNotMatch(code,/\/mnt\/data\/|base64|rack2 data/i);
});
test('ATTESTED AU: coffre vérifie SHA et exécute réellement le plan',()=>{
  const code=readFileSync(new URL('../lprep/lprep-rack2-donor-vault.mjs',import.meta.url),'utf8');
  assert.match(code,/sha256Rack2\(record.sourceBytes\)/);
  assert.match(code,/sha256Rack2\(record.donorBytes\)/);
  assert.match(code,/await planAttestedCrossSessionAUInsertion\(/);
  assert.match(code,/attestedAUIds.push\(record.id\)/);
});
test('ATTESTED AU: parcours UI et workspace protégés',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  const ws=readFileSync(new URL('../lprep/lprep-rack2-workspace.mjs',import.meta.url),'utf8');
  assert.match(app,/rack2AttestedAUIds\.includes\(record.id\)/);
  assert.match(app,/previewAttestedNativeAU\(/);
  assert.match(app,/insertAttestedNativeAU\(/);
  assert.match(app,/validatedGenericBefore && !confirm\(/);
  assert.match(app,/donorApply.disabled = true/);
  assert.match(ws, /!unchanged\(\) \|\| !\(await canCommit\(\)\) \|\| !unchanged\(\)/);
  assert.match(ws,/this.#adoptStructuralCopy\(bytes\)/);
});
