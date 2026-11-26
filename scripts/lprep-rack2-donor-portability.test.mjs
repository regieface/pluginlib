import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { LocalRack2DonorVault, prepareDonorRecord, validateDonorRecord, sha256Rack2 } from '../lprep/lprep-rack2-donor-vault.mjs';
import { planStoredRack2DonorChoices } from '../lprep/lprep-rack2-donor-choices.mjs';
import { portDocumentedRack2DonorAfterMetadataEdits } from '../lprep/lprep-rack2-donor-metadata-port.mjs';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const source=new Uint8Array(100).fill(1), donor=new Uint8Array(120).fill(2);
const product={id:'waves-f6',name:'Waves F6'};
const summary={chainId:'kick',chainName:'KICK',pluginTypeId:'AudioUnit-F6-RTA (m)-f8604374-5b426b63',pluginName:'F6-RTA (m)',hostFormat:'AU'};
test('INSERT05: conserve une copie indépendante des octets du fichier source pour NOUVEAUX modèles explicites', async () => {
 const ref=source.slice();const record=await prepareDonorRecord(source,donor,product,summary);
 assert.equal(record.sourceHash, await sha256Rack2(source));
 assert.equal(record.sourceBytes.length,source.length);
 source[0] ^= 42;
 assert.deepEqual(record.sourceBytes,ref);
 const clean=validateDonorRecord(record);
 clean.sourceBytes[0] ^= 42;
 assert.deepEqual(record.sourceBytes,ref);
 assert.throws(()=>validateDonorRecord({...record,sourceBytes:'raw'}));
 assert.throws(()=>validateDonorRecord({...record,sourceBytes:new Uint8Array(0)}));
});
test('INSERT05: anciens enregistrements restent valides uniquement pour source SHA identique', async () => {
 const record=await prepareDonorRecord(new Uint8Array(100).fill(1),donor,product,summary);
 const legacy={...record};delete legacy.sourceBytes;
 assert.doesNotThrow(()=>validateDonorRecord(legacy));
 const vault = new LocalRack2DonorVault();
 vault.run = async () => [legacy];
 const a=await vault.listReusableForSource(record.sourceBytes);
 assert.equal(a.records.length,1); assert.deepEqual(a.portableIds,[]);
 const changed=new Uint8Array(100).fill(9);
 const b=await vault.listReusableForSource(changed);
 assert.equal(b.records.length,0); assert.deepEqual(b.portableIds,[]);
});
test('INSERT05: donneur altéré ou référence invalide refuse la découverte portable', async () => {
 const record=await prepareDonorRecord(source,donor,product,summary);
 const vault = new LocalRack2DonorVault();
 vault.run=async()=>[{...record,sourceBytes:new Uint8Array(record.sourceBytes).fill(4)}];
 await assert.rejects(vault.listReusableForSource(new Uint8Array(100).fill(9)),/Intégrité/);
 vault.run=async()=>[{...record,donorBytes:new Uint8Array(record.donorBytes).fill(4)}];
 await assert.rejects(vault.listReusableForSource(new Uint8Array(100).fill(9)),/Intégrité/);
});
test('INSERT05: choix portable possible uniquement après preuve explicite validée et la chaîne reste protégée', () => {
 const sourceHash='a'.repeat(64), otherHash='b'.repeat(64), donorHash='c'.repeat(64);
 const r={id:`${otherHash}|waves-f6|${summary.pluginTypeId}`,sourceHash:otherHash,donorHash,
  productId:'waves-f6',productName:'Waves F6',pluginTypeId:summary.pluginTypeId,
  pluginName:summary.pluginName,chainId:'kick',chainName:'KICK',hostFormat:'AU',donorBytes:donor};
 const invisible=planStoredRack2DonorChoices([r],{sourceHash,targetChainId:'kick'});
 assert.equal(invisible.targetCount,0);
 const visible=planStoredRack2DonorChoices([r],{sourceHash,targetChainId:'kick',portableIds:[r.id]});
 assert.equal(visible.targetCount,1);assert.equal(visible.options[0].portable,true);
 assert.equal(visible.nativeWriteAuthorized,false);assert.equal(visible.requiresConfirmation,true);
 const otherChain=planStoredRack2DonorChoices([r],{sourceHash,targetChainId:'oh',portableIds:[r.id]});
 assert.equal(otherChain.targetCount,0);assert.equal(otherChain.options[0].targetMatches,false);
 assert.throws(()=>planStoredRack2DonorChoices([r],{sourceHash,targetChainId:'kick',portableIds:['fake']}));
});
test('INSERT05: portabilité native refuse une structure non démontrée sans muter les buffers',()=>{
 const a=new Uint8Array(300).fill(1),b=new Uint8Array(400).fill(2),c=new Uint8Array(300).fill(3);
 const old=[a.slice(),b.slice(),c.slice()];
 assert.throws(()=>portDocumentedRack2DonorAfterMetadataEdits(a,b,c));
 assert.deepEqual([a,b,c],old);
});

test('INSERT05: migration explicite ancien modèle complète sa référence sans écraser le donneur', async()=>{
 const record=await prepareDonorRecord(new Uint8Array(100).fill(1),donor,product,summary);
 const legacy={...record};delete legacy.sourceBytes;
 let saved=structuredClone(legacy);
 function request(value){const req={result:value,onsuccess:null,onerror:null};queueMicrotask(()=>req.onsuccess?.());return req;}
 const vault=new LocalRack2DonorVault();
 vault.run=async(_mode, operation)=>operation({
   getAll:()=>request([structuredClone(saved)]),
   put:value=>{saved=structuredClone(value);return request(undefined);},
   add:value=>{saved=structuredClone(value);return request(undefined);}
 });
 const changed=await vault.save(record);
 assert.equal(changed,true);
 assert.deepEqual(saved.donorBytes,legacy.donorBytes);
 assert.deepEqual(saved.sourceBytes,record.sourceBytes);
 assert.equal(await vault.save(record),false);
 const wrong={...record,sourceBytes:new Uint8Array(100).fill(9)};
 await assert.rejects(vault.save(wrong),/Intégrité/);
 assert.deepEqual(saved.donorBytes,legacy.donorBytes);
});


test('INSERT06: seul le changement d’ordre OH/KICK documenté est autorisé dans le moteur', () => {
 const native=readFileSync(new URL('../lprep/lprep-rack2-donor-metadata-port.mjs', import.meta.url),'utf8');
 assert.match(native, /\['KICK','OH','BASS','FX REV'\]/);
 assert.match(native, /\['OH','KICK','BASS','FX REV'\]/);
 assert.match(native, /reordered/);
 assert.match(native, /current\.name !== previous\.name \|\| current\.color !== previous\.color/);
 assert.match(native, /octet par octet|octets différents|réversibles/);
 assert.match(native, /portabilité validée uniquement pour le F6-RTA AU mono sur KICK/);
});
