import test from 'node:test';
import assert from 'node:assert/strict';
import {planDocumentedRack2PluginInsertion} from '../lprep/lprep-rack2-donor-plan.mjs';

const broken = Uint8Array.from({length: 60}, (_, i) => i);

test('INSERT01: refuse les entrées non binaires ou vides', () => {
  for (const bad of [undefined, null, '', {}, [], new Uint8Array(0)]) {
    assert.throws(()=>planDocumentedRack2PluginInsertion(bad,broken));
    assert.throws(()=>planDocumentedRack2PluginInsertion(broken,bad));
  }
});
test('INSERT01: refuse les fichiers tronqués et surdimensionnés',()=>{
  assert.throws(()=>planDocumentedRack2PluginInsertion(broken,broken));
  assert.throws(()=>planDocumentedRack2PluginInsertion(new Uint8Array(32*1024*1024+1),broken),/32 Mo/);
  assert.throws(()=>planDocumentedRack2PluginInsertion(broken,new Uint8Array(32*1024*1024+1)),/32 Mo/);
});
test('INSERT01: aucun octet d’origine modifié en cas de refus',()=>{
  const source=broken.slice(),donor=broken.slice().reverse();
  const a=source.slice(),b=donor.slice();
  assert.throws(()=>planDocumentedRack2PluginInsertion(source,donor));
  assert.deepEqual(source,a);assert.deepEqual(donor,b);
});
test('INSERT01: un ArrayBuffer partiel ne provoque aucune écriture',()=>{
  const a=broken.buffer.slice(5,40),b=broken.buffer.slice(0,30);
  const copies=[a.slice(0),b.slice(0)];
  assert.throws(()=>planDocumentedRack2PluginInsertion(a,b));
  assert.deepEqual(new Uint8Array(a),new Uint8Array(copies[0]));
  assert.deepEqual(new Uint8Array(b),new Uint8Array(copies[1]));
});
