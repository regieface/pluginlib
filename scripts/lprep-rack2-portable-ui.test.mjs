import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = url => readFileSync(new URL(url,import.meta.url),'utf8');
test('INSERT05: aucune insertion native portable sans référence et sans confirmation',()=>{
  const app=read('../lprep/app.mjs');const work=read('../lprep/lprep-rack2-workspace.mjs');
  assert.match(app,/const sourceAtStart = workspace\.toRack2Copy\(\)/);
  assert.match(app,/listReusableForSource\(sourceAtStart,\s*\{targetChainId:targetAtStart,auApprovals\}\)/);
  assert.match(app,/liveHash !== sourceHash/);
  assert.match(app,/workspace\.previewDocumentedPluginDonorFromReference\(record\.sourceBytes,record\.donorBytes\)/);
  assert.match(app,/await sha256Rack2\(record\.sourceBytes\) !== record\.sourceHash/);
  assert.match(app,/rack2Workspace\.insertDocumentedPluginDonorFromReference\(selection\.referenceBefore,selection\.bytes\)/);
  assert.match(work,/if \(this\.dirty\)/);
  assert.match(work,/portDocumentedRack2DonorAfterMetadataEdits\(referenceBefore, donor, this\.#source\)/);
  assert.match(app,/donorApply\.disabled = true/);
});
