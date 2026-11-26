import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join,dirname} from 'node:path';

const root=join(dirname(fileURLToPath(import.meta.url)),'..','lprep');
const css=readFileSync(join(root,'styles.css'),'utf8');
const html=readFileSync(join(root,'index.html'),'utf8');
const originalAudioDialog=css.match(/\.audio-dialog\s*\{[^}]+\}/)?.[0]||'';
function declarationBlock(selector) {
 const position=css.indexOf(selector+' {');
 return position<0?'':css.slice(position,css.indexOf('}',position)+1);
}
const both=declarationBlock('#rack2-donor-dialog, #rack2-variants-dialog');
const donor=css.match(/^#rack2-donor-dialog \{[^}]+\}/m)?.[0]||'';
const variants=css.match(/^#rack2-variants-dialog \{[^}]+\}/m)?.[0]||'';

test('UI-43: insertion dialog grows past 320px and remains viewport constrained',()=>{
 assert.match(donor,/width:\s*min\(720px,\s*calc\(100vw\s*-\s*32px\)\)/);
 assert.match(both,/max-width:\s*calc\(100vw\s*-\s*32px\)/);
});
test('UI-43: variants dialog is wider, but separately constrained',()=>{
 assert.match(variants,/width:\s*min\(620px,\s*calc\(100vw\s*-\s*32px\)\)/);
});
test('UI-43: both dialogs scroll vertically within the viewport, never horizontally',()=>{
 assert.match(both,/max-height:\s*calc\(100dvh\s*-\s*32px\)/);
 assert.match(both,/overflow-x:\s*hidden/);
 assert.match(both,/overflow-y:\s*auto/);
});
test('UI-43: both dialogs use border-box sizing to avoid viewport overflow',()=>{
 assert.match(both,/box-sizing:\s*border-box/);
});
test('UI-43: native fieldsets can shrink in a dialog',()=>{
 assert.match(css,/#rack2-donor-dialog fieldset, #rack2-variants-dialog fieldset\s*\{\s*min-inline-size:\s*0/);
});
test('UI-43: file, search and select controls are allowed to shrink',()=>{
 assert.match(css,/#rack2-donor-dialog :is\(input\[type="file"\], input\[type="search"\], select\),/);
 assert.match(css,/box-sizing:\s*border-box;\s*min-width:\s*0;\s*max-width:\s*100%/);
});
test('UI-43: native model and product labels stack rather than truncate select',()=>{
 assert.match(css,/#rack2-donor-dialog fieldset label:has\(> select\)/);
 assert.match(css,/display:\s*grid;\s*gap:\s*4px/);
});
test('UI-43: action rows wrap rather than push buttons outside the viewport',()=>{
 assert.match(css,/#rack2-donor-dialog \.proposal-actions,\s*#rack2-variants-dialog \.proposal-actions\s*\{\s*flex-wrap:\s*wrap/);
});
test('UI-43: long controls and descriptions can wrap',()=>{
 assert.match(css,/#rack2-donor-dialog :is\(h2, p, legend, summary, label\)/);
 assert.match(css,/white-space:\s*normal;\s*overflow-wrap:\s*anywhere/);
});
test('UI-43: mobile widths have their own viewport and action sizing',()=>{
 assert.match(css,/@media\s*\(max-width:\s*540px\)/);
 assert.match(css,/width:\s*calc\(100vw\s*-\s*20px\)/);
 assert.match(css,/flex:\s*1 1 180px/);
});
test('UI-43: existing donor validation and explicit confirmation controls remain intact',()=>{
 for (const id of ['rack2-donor-file','rack2-donor-saved','rack2-donor-status','rack2-donor-apply','rack2-donor-close','rack2-variants-dialog'])
   assert.match(html,new RegExp(`id="${id}"`));
});
test('UI-43: common small audio dialogs retain their original narrow width',()=>{
 assert.match(originalAudioDialog,/width:\s*min\(320px,/);
 assert.match(css,/#rack2-donor-dialog, #rack2-variants-dialog/);
});
