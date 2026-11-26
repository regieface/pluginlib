// Preuves documentaires consultées hors exécution. Aucune requête web dans L-Prep.
// Les noms de fiches indépendantes et les variantes d'un même produit restent distincts.
export const verifiedProductNames = new Map([
  // https://support.solidstatelogic.com/hc/en-gb/articles/4849510029085-SSL-Plug-in-Downloads
  ['solid state logic', new Map([
    ['ssl acoustifier', 'acoustifier'],
    ['ssl autodyn', 'autodyn'], ['ssl autoeq', 'autoeq'], ['ssl autobus', 'autobus'],
    ['ssl fusion stereo image', 'ssl fusion stereo image plug-in'],
    ['ssl fusion violet eq', 'ssl fusion violet eq plug-in'],
    ['ssl blitzer','blitzer'], ['ssl digicrush','digicrush'], ['ssl module8','module8'],
    ['ssl sourcerer','sourcerer'], ['ssl springverb','springverb'], ['ssl plateverb','plateverb'],
    ['ssl g3 multibuscomp','g3 multibuscomp'],
    ['ssl 4k b','ssl 4k b channel strip plug-in'],
    ['ssl 4k e','ssl 4k e channel strip plug-in'],
    ['ssl 4k g','ssl 4k g channel strip'],
    ['ssl fusion hf compressor','ssl fusion hf compressor plug-in'],
    ['ssl fusion transformer','ssl fusion transformer plug-in'],
    ['ssl fusion vintage drive','ssl fusion vintage drive plug-in'],
    ['ssl x-dyneq','x-dyneq'],
    // Le catalogue SSL actuel et les notes Native v6 identifient ces produits.
    // https://support.solidstatelogic.com/hc/en-gb/articles/4408132057489-SSL-Native-v6-5-and-earlier-Release-Notes
    ['ssl flexverb','ssl native flexverb'],
    ['ssl x-eq 2','ssl native x-eq 2'],
    ['ssl x-phase','ssl native x-phase'],
    ['ssl x-echo','ssl native x-echo'],
    ['ssl x-saturator','ssl native x-saturator'],
    ['ssl vocalstrip 2','ssl native vocalstrip 2'],
    // https://support.solidstatelogic.com/hc/en-gb/articles/4405885683613-Channel-Strip-2-Bus-Compressor-2-FAQ
    ['ssl channel strip 2','ssl native channel strip 2'],
    ['ssl bus compressor 2','ssl native bus compressor 2'],
    // Les deux produits sont distingués par la comparaison officielle SSL.
    // https://support.solidstatelogic.com/hc/en-gb/articles/27311342089117-What-are-the-differences-between-Meter-Pro-and-Meter-plug-ins
    ['ssl meter','meter'], ['ssl meter pro','meter pro']
  ])],
  // https://www.softube.com/user-manuals/harmonics-analog-saturation-processor
  ['softube', new Map([['harmonics analog saturation processor','harmonics']])]
]);

const verifiedEffects = new Map([
  ['sonible', new Map([
    ['pure:smooth', {name:'pure:smooth', vendor:'sonible', softwareDeveloper:'sonible', publisher:'sonible', edition:null, hardware:null, source:'https://www.sonible.com/products/puresmooth/'}]
  ])],
  ['softube', new Map([
    ['empirical labs lil freq', {name:'Empirical Labs Lil FrEQ', vendor:'Softube', softwareDeveloper:'Softube', publisher:'Softube',
      edition:'Softube native', hardware:'Empirical Labs Lil FrEQ',
      source:'https://www.softube.com/plug-ins/empirical-labs-lil-freq'}],
    ['tube-tech classic channel mk ii', {name:'Tube-Tech Classic Channel Mk II', vendor:'Softube', softwareDeveloper:'Softube', publisher:'Softube',
      edition:'Mk II', hardware:'Tube-Tech (Lydkraft ApS)',
      source:'https://www.softube.com/uk/user-manuals/tube-tech-classic-channel-and-classic-channel-mk-ii'}]
  ])]
]);

export function missingILokEffect(vendor, name) {
  const effect = verifiedEffects.get(vendor)?.get(name);
  return effect ? {...effect, recordType:'effect'} : null;
}

// Même nom dans les générations Duende et SSL Native. Suggestion manuelle uniquement.
const sslCatalogueNames = new Map([
  ['ssl x-valvecomp','ssl native x-valvecomp'],
  ['ssl x-comp','ssl native x-comp'],
  ['ssl drumstrip','ssl native drumstrip']
]);
const notes = new Map();
function mark(vendor, names, reason, source) {
  for (const name of names) notes.set(JSON.stringify([vendor,name]), {reason,source});
}
mark('slate digital',['ana 2'],'verified-instrument','https://www.sonicacademy.com/products/ana-2');
mark('slate digital',['virtu desktop'],'verified-standalone','https://docs.slatedigital.com/Virtu/Virtu.html');
mark('slate digital',['virtual microphone system'],'documented-effect','https://support.slatedigital.com/hc/en-us/article_attachments/40844556580499');
mark('slate digital',['overloud th-u'],'verified-edition','https://www.overloud.com/products/unlock-th-u-premium-models-th-u-slate');
mark('mcdsp',['mc2000 native v7','spc2000 hd v7'],'verified-edition','https://mcdsp.com/downloads/plugin-downloads/');
mark('sonnox',['oxford transmod nat g5','oxford inflator nat g5'],'verified-edition','https://support.sonnox.com/hc/en-us/articles/33981014288274-Can-I-Get-a-Discount-on-UAD-Sonnox-Plugins');
mark('softube',['jet town','trollegater','filbyter fuzz'],'verified-component','https://www.softube.com/au/plug-ins/amp-room-vintage-suite');
mark('softube',['fix flanger and doubler','passive-active pack'],'verified-component','https://www.softube.com/uk/support/system-requirements/which-plug-ins-support-aax-dsp');
mark('softube',['equalizers','dimensions'],'verified-component','https://www.softube.com/flow-index');
mark('apogee electronics corp.',["apogee clearmountain's phases"],'documented-card-study','https://knowledge.apogeedigital.com/clearmountains-phases-faqs');
mark('eiosis',['e2deesser'],'documented-effect','https://downloads.eiosis.com/E2Deesser/Eiosis_E2Deesser_User_Guide.pdf');
mark('eiosis',['aireq premium'],'documented-effect','https://docs.slatedigital.com/AirEQ_Premium/AirEQ_Premium.html');

mark('solid state logic',['ssl meter','ssl meter pro'],'documented-effect',
  'https://support.solidstatelogic.com/hc/en-gb/articles/27311342089117-What-are-the-differences-between-Meter-Pro-and-Meter-plug-ins');
mark('solid state logic',['harrison vocal intensity processor'],'documented-effect',
  'https://store.solidstatelogic.com/plug-ins/vocal-intensity-processor');
mark('softube',['kleen 22','jjb chorus','integrated preamplifier','core vintage equalizers',
  'tube-tech equalizers mk ii','drawmer s73 intelligent master processor',
  'harmonics analog saturation processor'],'documented-effect',
  'https://www.softube.com/flow-index');
mark('softube',['tape echoes','atlantis dual chambers','widener','chandler limited germanium compressor',
  'tsar-1r reverb'],'documented-effect','https://www.softube.com/plug-ins/mixing');
mark('softube',['eden wt800'],'documented-effect','https://www.softube.com/eu/user-manuals');
mark('softube',['tonelux tilt and tilt live'],'verified-component','https://www.softube.com/uk/support/system-requirements/which-plug-ins-support-aax-dsp');
mark('softube',['odr','wild boar','rokstenen superstortion','eqnas'],'verified-component',
  'https://www.softube.com/eu/user-manuals/amp-room-metal-suite');
mark('softube',['bass octave','rms63','wahstena'],'verified-component',
  'https://www.softube.com/us/user-manuals/amp-room-bass-suite');
mark('softube',['marshall guvnor'],'verified-component','https://www.softube.com/flow-index');
mark('softube',['amp room'],'verified-component','https://www.softube.com/user-manuals/amp-room');
mark('softube',['core vintage equalizers','tube-tech equalizers mk ii'],'verified-component','https://www.softube.com/flow-index');
mark('softube',['kleen 22','integrated preamplifier','jjb chorus'],'verified-edition','https://www.softube.com/flow-index');

// Études de fiches en lecture seule, hors du prototype de création.
mark('softube',['drawmer 1976 three band saturator'],'documented-card-study',
  'https://www.softube.com/user-manuals/drawmer-1976-three-band-saturator');
mark('softube',['drawmer 1973 multi-band compressor'],'documented-card-study',
  'https://www.softube.com/plug-ins/drawmer-1973-multi-band-compressor');
mark('softube',['limit go'],'documented-card-study','https://www.softube.com/eu/plug-ins/limit-go');
mark('softube',['acoustic feedback','empirical labs mike-e comp','drawmer s73 intelligent master processor'],
  'documented-card-study','https://www.softube.com/user-manuals');
mark('softube',['brask boost'],'verified-component','https://www.softube.com/user-manuals/amp-room-vintage-suite');
mark('softube',['tape echoes','widener'],'documented-card-study','https://www.softube.com/plug-ins/mixing/delay-modulation');
mark('softube',['atlantis dual chambers'],'documented-card-study','https://www.softube.com/eu/plug-ins/atlantis-dual-chambers');
mark('softube',['chandler limited germanium compressor'],'documented-card-study',
  'https://www.softube.com/us/plug-ins/chandler-limited-germanium-compressor');
mark('softube',['tsar-1r reverb'],'documented-card-study','https://www.softube.com/plug-ins/tsar-1r-reverb');
mark('softube',['eden wt800'],'verified-edition','https://www.softube.com/plug-ins/eden-wt800');

const documentedTargets = new Map([
  ['["eiosis","e2deesser"]', {targetId:'slate-digital--eiosis-e2-deesser',
    source:'https://slatedigital.com/eiosis-e2deesser-deesser-plugin/',
    detail:'Le CSV indique Eiosis. Confirmer que la fiche distribuée par Slate Digital désigne la même édition logicielle.'}],
  ['["eiosis","aireq premium"]', {targetId:'slate-digital--eiosis-air-eq',
    source:'https://docs.slatedigital.com/AirEQ_Premium/AirEQ_Premium.html',
    detail:'Confirmer le plug-in Eiosis AirEQ Premium complet. Les modules AirEQ Air et AirEQ Earth de Virtual Mix Rack sont distincts.'}],
  ['["solid state logic","harrison vocal intensity processor"]', {targetId:'harrison--vocal-intensity-processor',
    source:'https://store.solidstatelogic.com/plug-ins/vocal-intensity-processor',
    detail:'SSL distribue le plug-in Harrison. Confirmer la fiche du fabricant Harrison ; le catalogue comporte aussi une fiche côté distributeur.'}],
  ['["slate digital","virtual microphone system"]', {targetId:'slate-digital--virtual-microphone-system-vms',
    source:'https://support.slatedigital.com/hc/en-us/articles/42666391815315-Virtual-Microphone-System-Perpetual-License-FAQ',
    detail:'Confirmer que cette ligne désigne le plug-in de modélisation, distinct des extensions. Son utilisation exige un microphone Slate compatible.'}]
]);

export function diagnoseMissingILokProduct(vendor, name, catalogueNames) {
  const target = vendor === 'solid state logic' && sslCatalogueNames.get(name);
  if (target && catalogueNames.has(JSON.stringify([vendor,target]))) return {
    reason:'represented-variant',
    source:'https://support.solidstatelogic.com/hc/en-gb/articles/6755393431709-Will-DAW-Projects-Open-With-SSL-Duende-Native-V5-and-V6-Plug-Ins',
    targetName:target,
    detail:'Les versions Duende V5 et SSL Native V6 peuvent partager une licence iLok. Confirmer la fiche de l’édition concernée.'
  };
  const key = JSON.stringify([vendor,name]);
  const note = notes.get(key);
  return note ? {...note,...documentedTargets.get(key)} : null;
}
