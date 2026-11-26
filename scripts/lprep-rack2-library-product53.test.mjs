import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const app = readFileSync(new URL('../lprep/app.mjs',import.meta.url), 'utf8');
const helper = app.split('function invalidateDonorPreviewAfterLibraryContextChange() {')[1]?.split('\n}',1)[0];
const searchHandler = app.split('donorProductSearch.oninput = () => {')[1]?.split('\n};',1)[0];
const productHandler = app.split('donorProduct.onchange = () => {')[1]?.split('\n};',1)[0];
function ctx(open=true) {
  return {rack2DonorRequest:4,rack2DonorSelection:{id:'preview'},rack2UnapprovedAU:null,
    donorApply:{disabled:false},
    donorDialog:{open},donorStatus:{textContent:''},staging:0,options:0,
    donorProduct:{value:'valhalla-dsp--valhalla-freq-echo'},donorLibraryProductId:null,
    updateAUStagingControls(){this.staging++},updateDonorProductOptions(){this.options++}};
}
function execute(body, context) { runInNewContext(body,context); }
test('LIB-53 : changement de fiche invalide un aperçu provenant du coffre',()=>{
  assert.ok(helper && productHandler);
  const context=ctx();
  context.rack2DonorSelection.fromVault=true;
  execute('function invalidateDonorPreviewAfterLibraryContextChange(){'+helper+'\n}\n'
    +'function updateAUStagingControls(){ staging++ }\n'+productHandler,context);
  assert.equal(context.rack2DonorRequest,5);
  assert.equal(context.rack2DonorSelection,null);
  assert.equal(context.donorApply.disabled,true);
  assert.equal(context.staging,1);
  assert.equal(context.donorLibraryProductId,'valhalla-dsp--valhalla-freq-echo');
  assert.match(context.donorStatus.textContent,/vérifier de nouveau/);
});
test('LIB-53 : une fiche documentaire conserve le donneur manuel déjà vérifié',()=>{
  assert.ok(helper && productHandler);
  const context=ctx();
  execute('function invalidateDonorPreviewAfterLibraryContextChange(){'+helper+'\n}\n'
    +'function updateAUStagingControls(){ staging++ }\n'+productHandler,context);
  assert.equal(context.rack2DonorRequest,4);
  assert.equal(context.rack2DonorSelection.id,'preview');
  assert.equal(context.donorApply.disabled,false);
  assert.equal(context.staging,1);
  assert.equal(context.donorLibraryProductId,'valhalla-dsp--valhalla-freq-echo');
  assert.equal(context.donorStatus.textContent,'');
});
test('LIB-53 : une fiche documentaire conserve aussi la preuve AU à archiver',()=>{
  assert.ok(helper && productHandler);
  const context=ctx();
  context.rack2DonorSelection=null;
  context.rack2UnapprovedAU={summary:{pluginName:'AU'}};
  execute('function invalidateDonorPreviewAfterLibraryContextChange(){'+helper+'\n}\n'
    +'function updateAUStagingControls(){ staging++ }\n'+productHandler,context);
  assert.equal(context.rack2DonorRequest,4);
  assert.equal(context.rack2UnapprovedAU.summary.pluginName,'AU');
  assert.equal(context.staging,1);
});
test('LIB-53 : recherche changeant un choix du coffre invalide aussi l aperçu',()=>{
  assert.ok(helper && searchHandler);
  const context=ctx();
  context.rack2DonorSelection.fromVault=true;
  execute('function invalidateDonorPreviewAfterLibraryContextChange(){'+helper+'\n}\n'
    +'function updateDonorProductOptions(){options++}\n'
    +'function updateAUStagingControls(){staging++}\n'+searchHandler,context);
  assert.equal(context.options,1);
  assert.equal(context.staging,1);
  assert.equal(context.rack2DonorSelection,null);
  assert.equal(context.donorApply.disabled,true);
});
test('LIB-53 : rechercher la fiche conserve le donneur manuel relu',()=>{
  assert.ok(helper && searchHandler);
  const context=ctx();
  execute('function invalidateDonorPreviewAfterLibraryContextChange(){'+helper+'\n}\n'
    +'function updateDonorProductOptions(){options++}\n'
    +'function updateAUStagingControls(){staging++}\n'+searchHandler,context);
  assert.equal(context.options,1);
  assert.equal(context.staging,1);
  assert.equal(context.rack2DonorRequest,4);
  assert.equal(context.rack2DonorSelection.id,'preview');
  assert.equal(context.donorApply.disabled,false);
});
test('LIB-53 : contexte isolé sans bouton et dialogue fermé',()=>{
  const context=ctx(false);
  delete context.donorApply;
  execute('function invalidateDonorPreviewAfterLibraryContextChange(){'+helper+'\n}\ninvalidateDonorPreviewAfterLibraryContextChange();',context);
  assert.equal(context.rack2DonorSelection,null);
  assert.equal(context.rack2DonorRequest,5);
  assert.equal(context.donorStatus.textContent,'');
});
test('LIB-53 : les droits natifs, le coffre et les paramètres .rack2 restent inchangés',()=>{
  const b=app.split('donorApply.onclick = async () => {')[1]?.split('function showRack2VariantInventory()')[0];
  assert.match(b,/await assertSourceAtPreview\(\)/);
  assert.match(b,/await donorVault\.assertUnchanged\(selectedDonor/);
  assert.match(b,/await rack2Workspace\.insertAttestedNativeAU\(/);
  assert.match(b,/donorSave\.checked && !selection\.fromVault/);
  assert.doesNotMatch(helper,/insertAttestedNativeAU|localStorage|donorVault\.save\(/i);
});

const auHandler = app.split('donorAUSaved.onchange = () => {')[1]?.split('\n};',1)[0];
test('LIB-53 : changement de référence AU révoque l aperçu et les confirmations du laboratoire',()=>{
  assert.ok(helper && auHandler);
  const context=ctx();
  context.donorAUReopenedFile={value:'reopened.rack2'};
  context.donorAUConfirmed={checked:true};
  execute('function invalidateDonorPreviewAfterLibraryContextChange(){'+helper+'\n}\n'+
    'function updateAUStagingControls(){staging++}\n'+auHandler,context);
  assert.equal(context.rack2DonorRequest,5);
  assert.equal(context.rack2DonorSelection,null);
  assert.equal(context.donorApply.disabled,true);
  assert.equal(context.donorAUReopenedFile.value,'');
  assert.equal(context.donorAUConfirmed.checked,false);
  assert.equal(context.staging,1);
});
