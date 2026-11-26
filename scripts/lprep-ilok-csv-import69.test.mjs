import test from 'node:test';
import assert from 'node:assert/strict';
import {parseILokCSV} from '../lprep/lprep-ilok-csv-preview.mjs';
import {prepareILokImportV1, suggestILokAssociations} from '../lprep/lprep-ilok-import-v1.mjs';

const csv = parseILokCSV([
  'Compte fictif', 'Product Name,Publisher Name,Subtype,Type,License Status,License Reference #',
  'EQ,Test,Product,License,Active,A', 'EQ,Test,Product,License,Active,A',
  'EQ,Test,Product,License,Active,B', 'EQ,Test,Product,License,Expired,B',
  'Comp,Test,Product,Subscription,Active,C', 'EQ,Autre,Product,License,Active,D',
  'EQ,Test,Product,License,Active,', 'EQ,Test,Locked Group,License,Active,G'
].join('\n'));
const catalog = {plugins:[
  {id:'test--eq',name:'EQ',vendor:'Test'},
  {id:'test--c1',name:'Comp',vendor:'Test'}, {id:'test--c2',name:'Comp',vendor:'Test'},
  {id:'test--instrument',name:'EQ',vendor:'Test',recordType:'instrument'}
], plans:[]};

test('seule une fiche exacte et unique est proposée automatiquement', () => {
  const {decisions,unresolved}=suggestILokAssociations(csv,catalog);
  assert.deepEqual(decisions,[{rowIndex:0,productId:'test--eq'}]);
  assert.deepEqual(unresolved.get(4).map(p=>p.id),['test--c1','test--c2']);
  assert.deepEqual(unresolved.get(5),[]);
  const resolved = suggestILokAssociations(csv,catalog,new Map([[4,'test--c2'],[5,'test--instrument']]));
  assert.deepEqual(resolved.decisions.map(d=>d.productId),['test--eq','test--c2']);
});

test('le plan groupé laisse intacts groupes, références absentes, doublons et conflits', async () => {
  const indexed = {databases:async()=>[],open:()=>assert.fail('aucune ouverture autorisée')};
  const plan = await prepareILokImportV1(csv,{
    catalog,indexed,storage:{getItem:()=>null},sourceDigest:'c'.repeat(64)
  });
  assert.equal(plan.confirmable,1);
  assert.equal(plan.backupRequired,true);
  assert.deepEqual(plan.rows.map(row=>row.action),
    ['addition','duplicate','conflict','conflict','review','review','review','out-of-scope']);
  assert.equal(plan.rows[6].missingReference,true);
  await assert.rejects(()=>plan.confirm(),/sauvegarde/);
});

test('équivalence juridique et typographie préservent édition, éditeur et bundles', () => {
  const input = parseILokCSV([
    'Compte fictif', 'Product Name,Publisher Name,Subtype,Type,License Status,License Reference #',
    'EXEMPLE ÉGALISEUR,Softube AB,Product,License,Active,A',
    'Exemple Égaliseur Native,Softube AB,Product,License,Active,B',
    'Exemple Égaliseur,Autre,Product,License,Active,C',
    'Exemple Collection,Softube AB,Product,Subscription,Active,D',
    'Ancien nom,Softube AB,Product,License,Active,E',
    'Exemple Égaliseur,Softube AB,Product,,Active,F',
    'Exemple Égaliseur,Softube AB,Product,License,Active,'
  ].join('\n'));
  const catalog = {plugins:[
    {id:'test--eq',name:'Exemple Égaliseur',vendor:'Softube',aliases:['Ancien nom','Exemple Égaliseur Native']},
    {id:'test--bundle',name:'Exemple Collection',vendor:'Softube'}
  ],plans:[]};
  const proposal = suggestILokAssociations(input,catalog);
  assert.deepEqual(proposal.decisions,[{rowIndex:0,productId:'test--eq'}]);
  assert.equal(proposal.basis.get(0),'verified-publisher');
  assert.deepEqual([...proposal.reasons.values()],
    ['edition','publisher','bundle','catalog-alias','kind-unknown','reference-missing']);
  assert.deepEqual(proposal.unresolved.get(1),[]);
  assert.equal(proposal.unresolved.get(4)[0].id,'test--eq');
  assert.equal(suggestILokAssociations(input,catalog,new Map([[4,'test--eq'],[3,'test--bundle']]))
    .decisions.length,2);
});
