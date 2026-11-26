import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {previewILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';
const app = readFileSync(new URL('../lprep/app.mjs', import.meta.url),'utf8');
const html = readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
test('ILOK-54 : CSV à virgules et guillemets, caractères non-ASCII',()=>{
 const d=previewILokCSV('\uFEFFPublisher,Product,Details\r\nA,"EQ, Mono","réverb \"\"large\"\""\r\nB,Comp,Ok\r\n');
 assert.deepEqual(d.headers,['Publisher','Product','Details']);
 assert.deepEqual(d.sample,[['A','EQ, Mono','réverb "large"'],['B','Comp','Ok']]);
 assert.equal(d.rowCount,2);
 assert.equal(d.delimiter,',');
});
test('ILOK-54 : CSV point-virgule et retour ligne cité, aucune mutation',()=>{
 const s='Publisher;Product;Note\nA;"EQ\nStereo";OK\n';
 const before=s;const d=previewILokCSV(s);
 assert.equal(d.delimiter,';');assert.equal(d.sample[0][1],'EQ\nStereo');
 assert.equal(s,before);assert.equal(d.licenseRightsCreated,false);
 assert.equal(d.productMatchesCreated,false);assert.equal(d.nativeWriteAuthorized,false);
 assert.equal(d.previewOnly,true);
});
test('ILOK-54 : CSV avec tabulations, quantités inconnues non déduites',()=>{
 const d=previewILokCSV('Name\tQuantity\nF6\t2\n');
 assert.equal(d.rowCount,1);assert.equal(d.status,'a-verifier');
 assert.equal(d.sample[0][1],'2');
});
test('ILOK-54 : CSV irrégulier, guillemets, entêtes vides et doublons refusés',()=>{
 for(const s of ['Name,Type\nA\n','Name,Name\nA,B\n','Name,\nA,B\n',
  'Name,Type\n"foo,B\n', 'Name,Type\nA,B,Extra\n', 'Name,Type\nA,"B"x\n',
  'Name,Type\nA,hi\0\n']) assert.throws(()=>previewILokCSV(s),s);
});
test('ILOK-54 : limites de volume et options de prévisualisation',()=>{
 assert.throws(()=>previewILokCSV('x'.repeat(2_000_001)));
 assert.throws(()=>previewILokCSV('A,B\nC,D\n',{maxPreviewRows:101}));
 const d=previewILokCSV('A,B\nC,D\nE,F\n',{maxPreviewRows:1});
 assert.equal(d.rowCount,2);assert.equal(d.sample.length,1);
});
test('ILOK-54 : accès manuel et fermeture invalident les lectures précédentes',()=>{
 for(const id of ['open-ilok-csv-preview','ilok-csv-preview-dialog','ilok-csv-preview-file',
  'ilok-csv-preview-status','ilok-csv-preview-results','ilok-csv-preview-close'])
  assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(app,/const request = \+\+ilokCSVImportRequest;/);
 assert.match(app,/request !== ilokCSVImportRequest \|\| !dialog.open/);
 assert.match(app,/parseILokCSV\(decodeILokCSV\(bytes\)\)/);
 assert.match(app,/item.textContent = .*row.join/);
 assert.doesNotMatch(app.split("$('#ilok-csv-preview-file').onchange = async")[1].split('const escapeHtml')[0],
  /writeCollectionStorage|mergeCollection|insertAttestedNativeAU|donorVault\.save|localStorage\.setItem/);
});
