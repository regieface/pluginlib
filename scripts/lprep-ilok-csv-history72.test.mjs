import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyILokHistory, prepareILokHistoryBatch} from '../lprep/lprep-ilok-history-prototype.mjs';
import {diagnoseMissingILokProduct, missingILokEffect} from '../lprep/lprep-ilok-evidence.mjs';

const catalog = {plugins:[{id:'test--effect',name:'Effet'}]};
const observed = {productId:'test--effect',kind:'unknown',availability:'unverified',
  declared:{type:'',status:' Expired ',expiration:'01/12/2026 12:00',deposit:null},
  provenance:{provider:'ilok',scopeId:'fictif',publisher:'Test',product:'Effet',
    reference:'test',sourceDigest:'a'.repeat(64),rowIndex:0}};
const cards = [
  missingILokEffect('sonible','pure:smooth'),
  missingILokEffect('softube','empirical labs lil freq'),
  missingILokEffect('softube','tube-tech classic channel mk ii')
];

test('des lot distincts valident les observations expirées et les trois identités logicielles', () => {
  const current = emptyILokHistory();
  const history=prepareILokHistoryBatch(current,{kind:'observations',rows:[observed],catalog});
  const created=prepareILokHistoryBatch(current,{kind:'cards',rows:[...cards,cards[0]],catalog});
  assert.equal(history.added,1);
  assert.equal(created.added,3);
  assert.equal(created.unchanged,1);
  assert.deepEqual(current,emptyILokHistory());
  assert.equal(cards[1].publisher,'Softube');
  assert.equal(cards[1].hardware,'Empirical Labs Lil FrEQ');
  assert.equal(cards[2].edition,'Mk II');
  assert.throws(()=>prepareILokHistoryBatch(current,{kind:'cards',rows:[{...cards[2],edition:'Mk I'}],catalog}),/édition/);
});

test('le prototype refuse un droit actif, un faux type inconnu, une mauvaise date ou une fiche en double', () => {
  const current = emptyILokHistory();
  for (const change of [{status:'Active'},{type:'License'},{deposit:'30/02/2026 10:00'}]) {
    assert.throws(()=>prepareILokHistoryBatch(current,{
      kind:'observations',rows:[{...observed,declared:{...observed.declared,...change}}],catalog
    }),/historique/);
  }
  assert.throws(()=>prepareILokHistoryBatch(current,{
    kind:'cards',rows:cards,catalog:{plugins:[{name:'pure:smooth',vendor:'sonible'}]}
  }),/existe déjà/);
});

test('diagnostic positif sur une variante représentée et exclusion d’un synthétiseur', () => {
  assert.equal(diagnoseMissingILokProduct('slate digital','ana 2',new Set()).reason,'verified-instrument');
  assert.equal(diagnoseMissingILokProduct('solid state logic','ssl x-valvecomp',
    new Set(['["solid state logic","ssl native x-valvecomp"]'])).reason,'represented-variant');
  assert.equal(diagnoseMissingILokProduct('solid state logic','ssl x-valvecomp',new Set()),null);
});

test('seuls les identifiants documentés peuvent servir de suggestions chez un distributeur différent', async () => {
  const {suggestILokAssociations} = await import('../lprep/lprep-ilok-matching.mjs');
  const {parseILokCSV} = await import('../lprep/lprep-ilok-csv-preview.mjs');
  const csv = parseILokCSV([
    'Compte fictif','Product Name,Publisher Name,Subtype,Type,License Status,License Reference #',
    'E2Deesser,Eiosis,Product,License,Active,A',
    'SSL Blitzer,Solid State Logic,Product,License,Active,B',
    'SSL X-ValveComp,Solid State Logic,Product,License,Active,C'
  ].join('\n'));
  const catalog = {plugins:[
    {id:'slate-digital--eiosis-e2-deesser',name:'Eiosis E2 Deesser',vendor:'Slate Digital'},
    {id:'test--blitzer',name:'Blitzer',vendor:'Solid State Logic'},
    {id:'test--valve',name:'SSL Native X-ValveComp',vendor:'Solid State Logic'}
  ]};
  const proposal = suggestILokAssociations(csv,catalog);
  assert.deepEqual(proposal.decisions,[{rowIndex:1,productId:'test--blitzer'}]);
  assert.deepEqual(proposal.unresolved.get(0).map(p=>p.id),['slate-digital--eiosis-e2-deesser']);
  assert.equal(proposal.reasons.get(2),'represented-variant');
  assert.equal(suggestILokAssociations(csv,catalog,new Map([[0,'test--valve']])).decisions.length,1);
});

test('LIB-74 distingue les produits officiels, les éditions et les composants même homonymes', async () => {
  const {suggestILokAssociations} = await import('../lprep/lprep-ilok-matching.mjs');
  const {parseILokCSV} = await import('../lprep/lprep-ilok-csv-preview.mjs');
  const products = [
    ['SSL Meter','Solid State Logic','Meter'],
    ['SSL Meter Pro','Solid State Logic','Meter Pro'],
    ['SSL 4K E','Solid State Logic','SSL 4K B Channel Strip Plug-in'],
    ['Harmonics Analog Saturation Processor','Softube','Harmonics'],
    ['TSAR-1R Reverb','Softube','TSAR-1 Reverb'],
    ['Amp Room','Softube','Amp Room'],
    ['Virtual Microphone System','Slate Digital','Virtual Microphone System']
  ];
  const csv = parseILokCSV([
    'Compte fictif','Product Name,Publisher Name,Subtype,Type,License Status,License Reference #',
    ...products.map(([product,publisher],i) => [product,publisher,'Product','License','Active',i].join(','))
  ].join('\n'));
  const catalog = {plugins:products.map(([,vendor,name],i)=>({
    id:i === 6 ? 'slate-digital--virtual-microphone-system-vms' : 'test--'+i, name, vendor
  }))};
  const result = suggestILokAssociations(csv,catalog,new Map([[5,'test--5']]));
  assert.deepEqual(result.decisions,[
    {rowIndex:0,productId:'test--0'},{rowIndex:1,productId:'test--1'},{rowIndex:3,productId:'test--3'}
  ]);
  assert.equal(result.diagnostics.get(4).reason,'documented-card-study');
  assert.equal(result.missingEffects.has(4),false);
  assert.equal(result.reasons.get(5),'verified-component');
  assert.equal(result.unresolved.get(6)[0].id,'slate-digital--virtual-microphone-system-vms');
  assert.match(result.diagnostics.get(6).detail,/modélisation/);
});

test('LIB-75 conserve la décision explicite pour Duende et protège les numéros d’édition', async () => {
  const {suggestILokAssociations} = await import('../lprep/lprep-ilok-matching.mjs');
  const {parseILokCSV} = await import('../lprep/lprep-ilok-csv-preview.mjs');
  const csv = parseILokCSV([
    'Compte fictif','Product Name,Publisher Name,Subtype,Type,License Status,License Reference #',
    'SSL X-Comp,Solid State Logic,Product,License,Active,A',
    'SSL X-Comp,Solid State Logic,Product,Subscription,Expired,B',
    'SSL X-EQ 2,Solid State Logic,Product,License,Active,C',
    'SSL X-EQ,Solid State Logic,Product,License,Active,D',
    'Brask Boost,Softube,Product,License,Active,E'
  ].join('\n'));
  const plugins = [
    {id:'ssl--comp',name:'SSL Native X-Comp',vendor:'Solid State Logic'},
    {id:'ssl--eq2',name:'SSL Native X-EQ 2',vendor:'Solid State Logic'},
    {id:'softube--brask',name:'Brask Boost',vendor:'Softube'}
  ];
  const preview = suggestILokAssociations(csv,{plugins});
  assert.deepEqual(preview.decisions,[{rowIndex:2,productId:'ssl--eq2'}]);
  for (const row of [0,1]) assert.deepEqual(preview.unresolved.get(row),[plugins[0]]);
  assert.equal(preview.reasons.get(4),'verified-component');
  const selected = new Map([[0,'ssl--comp'],[1,'ssl--comp'],[3,'ssl--eq2'],[4,'softube--brask']]);
  assert.deepEqual(suggestILokAssociations(csv,{plugins},selected).decisions,[
    {rowIndex:0,productId:'ssl--comp'}, {rowIndex:1,productId:'ssl--comp'}, {rowIndex:2,productId:'ssl--eq2'}
  ]);
  const duplicate = {...plugins[0],id:'ssl--comp-alt'};
  assert.deepEqual(suggestILokAssociations(csv,{plugins:[...plugins,duplicate]},selected).decisions,preview.decisions);
});

test('LIB-77 : les études sourcées restent distinctes des fiches proposées et des variantes', async () => {
  const {suggestILokAssociations} = await import('../lprep/lprep-ilok-matching.mjs');
  const {parseILokCSV} = await import('../lprep/lprep-ilok-csv-preview.mjs');
  const csv = parseILokCSV([
    'Compte fictif','Product Name,Publisher Name,Subtype,Type,License Status,License Reference #',
    'Limit Go,Softube,Product,License,Active,A',
    'Dimensions,Softube,Product,License,Active,B',
    'Drawmer 1976 Three Band Saturator,Softube,Product,License,Active,C',
    'SSL Drumstrip,Solid State Logic,Product,License,Active,D'
  ].join('\n'));
  const plugins = [
    {id:'core',name:'Core Dimensions',vendor:'Softube'},
    {id:'drawmer',name:'Drawmer 1973 Multi-Band Compressor',vendor:'Softube'},
    {id:'pro',name:'Limit Pro',vendor:'Softube'},
    {id:'drumstrip',name:'SSL Native Drumstrip',vendor:'Solid State Logic'}
  ];
  const result = suggestILokAssociations(csv,{plugins});
  assert.deepEqual(result.decisions,[]);
  assert.equal(result.missingEffects.size,0);
  assert.deepEqual([...result.reasons.values()],[
    'documented-card-study','verified-component','documented-card-study','represented-variant'
  ]);
  assert.deepEqual(result.unresolved.get(3),[plugins[3]]);
});

test('LIB-78 : les suggestions documentées excluent les modules et la fiche du distributeur', async () => {
  const {suggestILokAssociations} = await import('../lprep/lprep-ilok-matching.mjs');
  const {parseILokCSV} = await import('../lprep/lprep-ilok-csv-preview.mjs');
  const csv = parseILokCSV([
    'Compte fictif','Product Name,Publisher Name,Subtype,Type,License Status,License Reference #',
    'AirEQ Premium,Eiosis,Product,License,Active,A',
    'Harrison Vocal Intensity Processor,Solid State Logic,Product,License,Active,B',
    'Drawmer 1973 Multi-Band Compressor,Softube,Product,License,Active,C'
  ].join('\n'));
  const plugins = [
    {id:'slate-digital--eiosis-air-eq',name:'Eiosis Air EQ',vendor:'Slate Digital'},
    {id:'air-module',name:'AirEQ Air',vendor:'Slate Digital'},
    {id:'harrison--vocal-intensity-processor',name:'Vocal Intensity Processor',vendor:'Harrison'},
    {id:'ssl-distribution',name:'Harrison Vocal Intensity Processor',vendor:'Solid State Logic'},
    {id:'drawmer-s73',name:'Drawmer S73 Intelligent Master Processor',vendor:'Softube'}
  ];
  const result = suggestILokAssociations(csv,{plugins},new Map([[0,'air-module'],[1,'ssl-distribution'],[2,'drawmer-s73']]));
  assert.deepEqual(result.decisions,[]);
  assert.deepEqual(result.unresolved.get(0),[plugins[0]]);
  assert.deepEqual(result.unresolved.get(1),[plugins[2]]);
  assert.equal(result.reasons.get(2),'documented-card-study');
  assert.equal(result.missingEffects.size,0);
  const chosen = suggestILokAssociations(csv,{plugins},new Map([[0,plugins[0].id],[1,plugins[2].id]]));
  assert.deepEqual(chosen.decisions,[
    {rowIndex:0,productId:plugins[0].id},{rowIndex:1,productId:plugins[2].id}
  ]);
});
