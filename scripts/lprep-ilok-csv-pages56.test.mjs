import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {previewILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';
import {reviewILokCSVRows} from '../lprep/lprep-ilok-csv-review.mjs';
const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const html=readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
const source=['Maker,Product',...Array.from({length:62},(_,i)=>`Waves,Plugin${i+1}`)].join('\n')+'\n';
const catalog={plugins:[{id:'f6',name:'F6',vendor:'Waves'}]};
test('ILOK-56 : pages 25+25+12, positions stables et copie des lignes',()=>{
 const first=previewILokCSV(source),second=previewILokCSV(source,{rowOffset:25}),third=previewILokCSV(source,{rowOffset:50});
 assert.deepEqual([first.sample.length,second.sample.length,third.sample.length],[25,25,12]);
 assert.deepEqual([first.rowOffset,second.rowOffset,third.rowOffset],[0,25,50]);
 assert.equal(second.sample[0][1],'Plugin26');
 assert.equal(third.sample[11][1],'Plugin62');
 assert.equal(first.rowCount,62);
});
test('ILOK-56 : la ligne de la page 2 est identifiée par son index absolu',()=>{
 const page=previewILokCSV(source,{rowOffset:25});
 const out=reviewILokCSVRows(page,{productColumn:1,decisions:[{rowIndex:25,productId:'f6'},{rowIndex:49,productId:'f6'}]},catalog);
 assert.deepEqual(out.reviewed.map(d=>d.rowIndex),[25,49]);
 assert.equal(out.pendingInPreview,23);
 assert.equal(out.licenseRightsCreated,false);
});
test('ILOK-56 : aucun index de page étrangère ou invalide n est accepté',()=>{
 const page=previewILokCSV(source,{rowOffset:25});
 for(const index of [0,24,50,62,-1]) assert.throws(()=>reviewILokCSVRows(page,{productColumn:1,decisions:[{rowIndex:index,productId:'f6'}]},catalog));
 for(const offset of [-1,62,100,1.5,NaN,'25']) assert.throws(()=>previewILokCSV(source,{rowOffset:offset}));
});
test('ILOK-56 : l ancien aperçu sans rowOffset reste compatible',()=>{
 const page=previewILokCSV('Maker,Product\nWaves,F6\n');
 const legacy={...page};delete legacy.rowOffset;
 assert.equal(reviewILokCSVRows(legacy,{productColumn:1,decisions:[{rowIndex:0,productId:'f6'}]},catalog).reviewed.length,1);
});
test('ILOK-56 : boutons de pages et compteur visibles sans écriture',()=>{
 for(const id of ['ilok-csv-page-controls','ilok-csv-page-prev','ilok-csv-page-next','ilok-csv-page-status']) assert.match(html,new RegExp(`id="${id}"`));
 assert.match(app,/const ILOK_CSV_PAGE_SIZE = 25;/);
 assert.match(app,/showILokCSVPage\(ilokCSVPageOffset \+ ILOK_CSV_PAGE_SIZE\)/);
 assert.match(app,/const previousColumn = column.value/);
 assert.match(app,/const pageDecisions = ilokReviewDecisions.filter/);
});
test('ILOK-56 : changement de fichier et fermeture libèrent le document CSV en mémoire',()=>{
 assert.match(app,/function clearClosedILokCSV\(\) \{\s*resetILokReview\(\);\s*ilokCSVDocument = null;/);
 assert.match(app,/results.replaceChildren\(\);\s*resetILokReview\(\);\s*ilokCSVDocument = null;/);
 assert.doesNotMatch(app.split('// LIB-56 :')[1].split('const escapeHtml')[0],/localStorage\.setItem|writePersonalInstallations|importCatalogRights|\.rack2/);
});
