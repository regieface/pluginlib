import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import {readFileSync} from 'node:fs';
import {sha256Rack2,prepareDonorRecord,validateDonorRecord,eligibleDonorsForSource} from '../lprep/lprep-rack2-donor-vault.mjs';
const oldCrypto=globalThis.crypto;
if (!globalThis.crypto) globalThis.crypto=webcrypto;
const source=new Uint8Array(256).fill(1), donor=new Uint8Array(512).fill(2);
const summary={chainId:'abc',chainName:'KICK',pluginTypeId:'AudioUnit-Test',pluginName:'Waves F6-RTA (m)',hostFormat:'AU'};
const product={id:'waves-f6',name:'Waves F6'};

test('INSERT02: empreinte SHA-256 stable et originale intacte',async()=>{
  const before=source.slice();const a=await sha256Rack2(source);const b=await sha256Rack2(source);
  assert.match(a,/^[0-9a-f]{64}$/);assert.equal(a,b);assert.deepEqual(source,before);
  await assert.rejects(sha256Rack2(new Uint8Array(0)));
});
test('INSERT02: préparation uniquement avec association explicite et identités natives',async()=>{
  const item=await prepareDonorRecord(source,donor,product,summary);
  assert.equal(item.productId,product.id);assert.equal(item.pluginTypeId,summary.pluginTypeId);
  assert.notStrictEqual(item.donorBytes,donor);
  assert.deepEqual(eligibleDonorsForSource([item],item.sourceHash).map(x=>x.id),[item.id]);
  await assert.rejects(prepareDonorRecord(source,donor,null,summary));
  await assert.rejects(prepareDonorRecord(source,donor,product,{...summary,hostFormat:'UNKNOWN'}));
});
test('INSERT02: aucune autre session, faux index, doublon ou état altéré accepté',async()=>{
  const item=await prepareDonorRecord(source,donor,product,summary);
  assert.equal(eligibleDonorsForSource([item],'a'.repeat(64)).length,0);
  assert.throws(()=>eligibleDonorsForSource([item,item],item.sourceHash),/double/);
  assert.throws(()=>validateDonorRecord({...item,id:'faux'}));
  assert.throws(()=>validateDonorRecord({...item,donorBytes:'brut'}));
  assert.throws(()=>validateDonorRecord({...item,sourceHash:'??'}));
});
test('INSERT02: donnée de bibliothèque, licence et session .rack2 non mutées',async()=>{
  const productCopy={...product};const summaryCopy={...summary};const a=source.slice(),b=donor.slice();
  await prepareDonorRecord(source,donor,product,summary);
  assert.deepEqual(product,productCopy);assert.deepEqual(summary,summaryCopy);
  assert.deepEqual(source,a);assert.deepEqual(donor,b);
});
test('INSERT02: interface native liée à la banque locale avec confirmation explicite',()=>{
  const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
  const html=readFileSync(new URL('../lprep/index.html',import.meta.url),'utf8');
  assert.match(app,/LocalRack2DonorVault/);
  assert.match(app,/prepareDonorRecord\(/);
  assert.match(app,/workspace\.previewDocumentedPluginDonor\(record\.donorBytes\)/);
  assert.match(html,/id="rack2-donor-saved"/);
  assert.match(html,/id="rack2-donor-save"/);
  assert.match(html,/id="rack2-donor-forget"/);
  assert.match(app,/rack2Workspace\.insertDocumentedPluginDonor\(rack2DonorSelection\.bytes\)/);
});
