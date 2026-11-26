import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {previewILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';
import {reviewILokCSVRows} from '../lprep/lprep-ilok-csv-review.mjs';
const app = readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const html = readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
const csv=previewILokCSV('Vendor,Product,Count\nWave,F6,2\nWave,F6,1\nOther,RCompressor,1\n');
const catalog={plugins:[{id:'p1',name:'F6',vendor:'Waves'},{id:'p2',name:'RCompressor',vendor:'Waves'},
 {id:'p3',name:'Synth',recordType:'instrument'},{id:'p4',name:'Bad',exclude:true},{id:'p5',name:'Alias',duplicateOf:'p1'}]};
const opt={productColumn:1,decisions:[{rowIndex:0,productId:'p1'},{rowIndex:1,productId:'p1'}]};
test('ILOK-55 : plusieurs lignes peuvent être rapprochées d une même fiche, sans fusion',()=>{
 const out=reviewILokCSVRows(csv,opt,catalog);
 assert.deepEqual(out.reviewed.map(x=>x.rowIndex),[0,1]);
 assert.deepEqual(out.reviewed.map(x=>x.productId),['p1','p1']);
 assert.equal(out.pendingInPreview,1);
 assert.equal(out.licenseRightsCreated,false);
 assert.equal(out.productMatchesPersisted,false);
 assert.equal(out.nativeWriteAuthorized,false);
});
test('ILOK-55 : aucune association automatique par ressemblance de nom',()=>{
 const out=reviewILokCSVRows(csv,{productColumn:1},catalog);
 assert.equal(out.reviewed.length,0);
});
test('ILOK-55 : colonne, lignes et IDs doivent être sélectionnés explicitement',()=>{
 for (const o of [{productColumn:-1},{productColumn:5},{productColumn:1,decisions:[{rowIndex:0,productId:'missing'}]},
 {productColumn:1,decisions:[{rowIndex:42,productId:'p1'}]},
 {productColumn:1,decisions:[{rowIndex:0,productId:'p1'},{rowIndex:0,productId:'p1'}]}])
  assert.throws(()=>reviewILokCSVRows(csv,o,catalog));
});
test('ILOK-55 : instruments, produits exclus et alias ne peuvent être choisis',()=>{
 for (const productId of ['p3','p4','p5'])
  assert.throws(()=>reviewILokCSVRows(csv,{productColumn:1,decisions:[{rowIndex:0,productId}]},catalog));
});
test('ILOK-55 : aucun effet de bord sur l aperçu ou le catalogue',()=>{
 const source=JSON.stringify(csv), products=JSON.stringify(catalog);
 const o=reviewILokCSVRows(csv,opt,catalog);o.reviewed[0].productName='tampered';
 assert.equal(JSON.stringify(csv),source);assert.equal(JSON.stringify(catalog),products);
});
test('ILOK-55 : aperçu limité, lignes restantes annoncées sans les associer',()=>{
 const limited=previewILokCSV('Vendor,Product\nA,Q\nB,Q\nC,Q\n',{maxPreviewRows:1});
 const out=reviewILokCSVRows(limited,{productColumn:1,decisions:[{rowIndex:0,productId:'p1'}]},catalog);
 assert.equal(out.outsidePreview,2);
 assert.equal(out.csvRowsTotal,3);
 assert.throws(()=>reviewILokCSVRows(limited,{productColumn:1,decisions:[{rowIndex:1,productId:'p1'}]},catalog));
});
test('ILOK-55 : toute nouvelle recherche de fichier ou fermeture efface les choix temporaires',()=>{
 assert.match(app,/function resetILokReview\(\)/);
 assert.match(app,/\+\+ilokCSVImportRequest;\s*resetILokReview\(\)/);
 assert.match(app,/function clearClosedILokCSV\(\) \{\s*resetILokReview\(\)/);
 assert.match(app,/ilokReviewDecisions = \[\];\s*\/\/ Une nouvelle interprétation/);
 assert.match(app,/showILokReview\(preview\)/);
});
test('ILOK-55 : UI uniquement lecture, aucun ajout de droits, fichiers rack2 ou stockage',()=>{
 for (const id of ['ilok-csv-review-controls','ilok-csv-review-column','ilok-csv-review-row',
 'ilok-csv-review-product','ilok-csv-review-apply','ilok-csv-review-clear'])
  assert.match(html,new RegExp(`id="${id}"`));
 const part=app.split('// LIB-55 :')[1].split('// LIB-54 :')[0];
 assert.doesNotMatch(part,/writeCollectionStorage|importCatalogRights|localStorage\.setItem|insertAttestedNativeAU|\.rack2|writePersonalInstallations/);
 assert.match(part,/reviewILokCSVRows\(/);
});
