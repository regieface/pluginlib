import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {exportILokBackupFile, readILokBackupFile, validateILokBackupDocument} from '../lprep/lprep-ilok-backup-file.mjs';
import {emptyILokPersistenceDocument, previewILokFileRestore} from '../lprep/lprep-ilok-persistence-prototype.mjs';

const passphrase = 'phrase fictive de test hors ligne';
const event = {sourceDigest:'a'.repeat(64),kind:'subscription',status:'active',expiration:'2026-12-01T12:00',deposit:null};
const right = {id:'id-fictif',origin:{provider:'ilok',scopeId:'compte-fictif'},externalReference:'REF-FICTIVE',
  productId:'test--eq',publisher:'Test',product:'EQ',kind:event.kind,status:event.status,
  expiration:event.expiration,deposit:null,observations:[event]};
const document = {...emptyILokPersistenceDocument(),revision:1,ledger:{version:2,revision:1,rights:[right]}};

test('export d’un fichier indépendant et chiffré, rejet de clé erronée et d’intégrité invalide', async () => {
  const directory = await mkdtemp(join(tmpdir(),'lprep-backup-test-'));
  try {
    const file = await exportILokBackupFile(document,passphrase);
    const path = join(directory,'fixture.backup');
    await writeFile(path,new Uint8Array(await file.arrayBuffer()));
    const reopened = new Blob([await readFile(path)]);
    const encoded = await reopened.text();
    assert.doesNotMatch(encoded,/REF-FICTIVE|compte-fictif|test--eq|2026-12/);
    assert.deepEqual(await readILokBackupFile(reopened,passphrase),document);
    await assert.rejects(() => readILokBackupFile(reopened,'phrase incorrecte de test'),/altérée/);
    const envelope = JSON.parse(encoded);
    envelope.ciphertext = (envelope.ciphertext[0] === 'A' ? 'B' : 'A') + envelope.ciphertext.slice(1);
    await assert.rejects(() => readILokBackupFile(new Blob([JSON.stringify(envelope)]),passphrase),/altérée/);
    envelope.version++;
    await assert.rejects(() => readILokBackupFile(new Blob([JSON.stringify(envelope)]),passphrase),/version/);
    await assert.rejects(() => readILokBackupFile(new Blob([encoded.replace('"version":1','"version":2,"version":1')]),passphrase),/canonique/);
  } finally {
    await rm(directory,{recursive:true,force:true});
  }
});

test('validation des identités, dates et cohérence du dernier état', () => {
  assert.doesNotThrow(() => validateILokBackupDocument(document));
  const withRights = (...rights) => ({...document,ledger:{...document.ledger,rights}});
  assert.throws(() => validateILokBackupDocument(withRights(right,{...right,id:'autre'})),/ambiguë/);
  assert.throws(() => validateILokBackupDocument(withRights({...right,status:'expired'})),/historique/);
  assert.throws(() => validateILokBackupDocument(withRights({...right,expiration:'2026-02-30T12:00'})),/incohérent/);
  assert.doesNotThrow(() => validateILokBackupDocument(withRights(
    {...right,externalReference:null},{...right,id:'autre',externalReference:null}
  )));
});

test('aperçu additif, répétition sans effet et refus des versions de droit divergentes', () => {
  assert.equal(previewILokFileRestore(emptyILokPersistenceDocument(),document).summary.additions,1);
  assert.equal(previewILokFileRestore(document,document).canRestore,false);
  const expired = {...event,sourceDigest:'b'.repeat(64),status:'expired'};
  const newer = {...document,revision:2,ledger:{...document.ledger,rights:[
    {...right,status:'expired',observations:[event,expired]}
  ]}};
  const blocked = previewILokFileRestore(newer,document);
  assert.equal(blocked.summary.conflicts,1);
  assert.equal(blocked.canRestore,false);
  assert.equal(newer.ledger.rights[0].status,'expired');
});
