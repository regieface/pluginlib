import test from 'node:test';
import assert from 'node:assert/strict';
import {parseILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';
import {prepareILokImportV1} from '../lprep/lprep-ilok-import-v1.mjs';

test('les observations indéterminées préservent la déclaration et restent hors transaction', async () => {
  const csv = parseILokCSV([
    'Compte fictif','Product Name,Publisher Name,Subtype,Type,License Status,Expiration Date,Deposit Date,License Reference #',
    'EQ,Test,Product,, Expired ,01/01/2027 02:03,20/10/2026 12:00,A',
    'EQ,Test,Product,,Active,,,',
    'EQ,Test,Product,,Active,,,X','EQ,Test,Product,,Expired,,,X',
    'EQ,Test,Product,,Active,30/02/2026 12:00,,F',
    'pure:smooth,sonible GmbH,Product,License,Active,,,B',
    'pure:smooth,sonible GmbH,Product,License,Active,,,C',
    'pure:smooth Mk II,sonible GmbH,Product,License,Active,,,D',
    'Instrument fictif,Test,Product,License,Active,,,E'
  ].join('\n'));
  const catalog = {plugins:[{id:'test--eq',name:'EQ',vendor:'Test'},
    {id:'test--instrument',name:'Instrument fictif',vendor:'Test',recordType:'instrument'}],plans:[]};
  const plan = await prepareILokImportV1(csv,{
    catalog,storage:{getItem:()=>null},sourceDigest:'a'.repeat(64),indexed:{
      databases:async()=>[],open:()=>assert.fail('ouverture interdite')
    }
  });
  assert.equal(plan.confirmable,0);
  assert.equal(plan.proposedObservations,1);
  assert.deepEqual(plan.rows[0].observation,{
    productId:'test--eq',kind:'unknown',availability:'unverified',
    declared:{type:'',status:' Expired ',expiration:'01/01/2027 02:03',deposit:'20/10/2026 12:00'},
    provenance:{provider:'ilok',scopeId:'Compte fictif',publisher:'Test',product:'EQ',reference:'A',
      sourceDigest:'a'.repeat(64),rowIndex:0}
  });
  assert.ok(plan.rows.slice(1).every(row=>!row.observation));
  assert.equal(plan.proposedCards,1);
  assert.equal(plan.rows[5].proposedCard.recordType,'effect');
  assert.equal(plan.rows[7].proposedCard,undefined);
  assert.equal(plan.rows[8].proposedCard,undefined);
});
