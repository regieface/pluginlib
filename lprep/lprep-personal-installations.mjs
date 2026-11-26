/**
 * LOT-BIB-02 — rapprochements manuels des observations locales avec les fiches
 * existantes de la bibliothèque. Aucune identité de plugin/variante, licence ou
 * autorisation d'écriture .rack2 n'est déduite d'un nom de bundle.
 *
 * Le relevé est stocké dans le navigateur pour reprendre la vérification ; il
 * reste distinct des droits historiques et ne crée PAS un second catalogue.
 */
import {searchLocalInstallations, validateLocalInstallationsExport} from './lprep-local-installations.mjs';

export const PERSONAL_INSTALLATIONS_KEY = 'lprep.personal-installations.v1';
const MAX_STORAGE_CHARS = 3_000_000;
const sane = s => typeof s === 'string' && s.length > 0 && s.length <= 512 &&
  s.trim() === s && !/[\u0000-\u001f\u007f]/.test(s);
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const only = (object, fields) => Object.keys(object).every(k => fields.includes(k));
const emptyState = () => ({schema:1,kind:'lprep-personal-installations',inventory:null,links:[]});

// Clés stables liées aux identités réellement observées, et non à des noms de produits.
export function evidenceUnitsForBundle(entry) {
  if (!plain(entry) || !['AU','VST3'].includes(entry.format) ||
      !['systeme','utilisateur','test'].includes(entry.scope) || !sane(entry.bundleName) ||
      !Array.isArray(entry.auComponents)) throw new TypeError('Bundle sans identité vérifiée.');
  const base = [entry.format,entry.scope,entry.bundleName,entry.bundleId ?? null];
  if (entry.format === 'VST3') return [{
    key:JSON.stringify(['bundle',...base]),kind:'bundle',format:'VST3',
    label:entry.reportedName || entry.bundleName,linkable:true
  }];
  if (!entry.auComponents.length) return [{
    key:JSON.stringify(['unresolved',...base]),kind:'unknown',format:'AU',
    label:entry.reportedName || entry.bundleName,linkable:false
  }];
  const units = entry.auComponents.map(c => {
    const stable = plain(c) && sane(c.type) && sane(c.subType) && sane(c.manufacturer);
    return {
      key:stable ? JSON.stringify(['component',...base,c.type,c.subType,c.manufacturer,c.name ?? null]) :
        JSON.stringify(['unresolved',...base,c?.type ?? null,c?.subType ?? null,c?.manufacturer ?? null,c?.name ?? null]),
      kind:stable?'au-component':'unknown',format:'AU',label:c?.name || entry.reportedName || entry.bundleName,
      linkable:!!stable
    };
  });
  const frequencies = new Map();
  for (const u of units) frequencies.set(u.key,(frequencies.get(u.key)||0)+1);
  return units.map(u => frequencies.get(u.key)>1 ? {...u,linkable:false,kind:'duplicate'} : u);
}

export function installationEvidenceUnits(report) {
  if (!report) return [];
  const validated=validateLocalInstallationsExport(report);
  // Les clés ambigües répétées dans le scan entier sont interdites au rapprochement.
  const units=validated.entries.flatMap(e => evidenceUnitsForBundle(e));
  const count=new Map();
  for(const u of units)count.set(u.key,(count.get(u.key)||0)+1);
  return units.map(u => count.get(u.key)>1 ? {...u,linkable:false,kind:'duplicate'} : u);
}

function validateEvidenceKey(key) {
  if (!sane(key) || key.length>2048) throw new Error('Référence d’observation invalide.');
  let fields;
  try { fields=JSON.parse(key); } catch { throw new Error('Référence d’observation invalide.'); }
  if (!Array.isArray(fields) || !['component','bundle'].includes(fields[0]) ||
      !['AU','VST3'].includes(fields[1]) || !['systeme','utilisateur','test'].includes(fields[2]) ||
      !sane(fields[3]) || (fields[4]!==null && !sane(fields[4])) ||
      ((fields[0]==='bundle') !== (fields[1]==='VST3')) ||
      (fields[0]==='bundle' && fields.length!==5) ||
      (fields[0]==='component' && (fields.length!==9 ||
        ![5,6,7].every(i=>sane(fields[i])) || (fields[8]!==null && !sane(fields[8])))) ||
      JSON.stringify(fields)!==key)
    throw new Error('Référence d’observation non canonique ou incohérente.');
  return key;
}

export function validatePersonalInstallationsState(input) {
  if (!plain(input) || input.schema!==1 || input.kind!=='lprep-personal-installations' ||
      !only(input,['schema','kind','inventory','links']) || !Array.isArray(input.links) ||
      input.links.length>50000)
    throw new Error('État de vérification locale incompatible.');
  const inventory=input.inventory===null ? null : validateLocalInstallationsExport(input.inventory);
  const keys=new Set();
  const links=input.links.map(link=>{
    if (!plain(link) || !only(link,['key','productId','confirmation']) ||
        link.confirmation!=='manual' || !sane(link.productId) || link.productId.length>180)
      throw new Error('Association locale invalide ou non confirmée.');
    const key=validateEvidenceKey(link.key);
    if (keys.has(key)) throw new Error('Une observation ne peut avoir plusieurs fiches.');
    keys.add(key);
    return {key,productId:link.productId,confirmation:'manual'};
  });
  return {schema:1,kind:'lprep-personal-installations',inventory,links};
}

export function readPersonalInstallations(storage) {
  const raw=storage?.getItem(PERSONAL_INSTALLATIONS_KEY);
  if (raw===null || raw===undefined) return emptyState();
  if (typeof raw!=='string' || raw.length>MAX_STORAGE_CHARS)
    throw new Error('Sauvegarde des observations trop volumineuse.');
  return validatePersonalInstallationsState(JSON.parse(raw));
}

export function writePersonalInstallations(storage,state) {
  if (!storage || typeof storage.setItem!=='function')
    throw new Error('Stockage du navigateur indisponible : aucune modification conservée.');
  const normalized=validatePersonalInstallationsState(state);
  const raw=JSON.stringify(normalized);
  if (raw.length>MAX_STORAGE_CHARS)
    throw new Error('Inventaire trop volumineux pour la sauvegarde locale. Aucun remplacement effectué.');
  // Une seule écriture atomique ; un quota dépassé ne remplace pas la précédente sauvegarde.
  storage.setItem(PERSONAL_INSTALLATIONS_KEY,raw);
  return normalized;
}

export function replacePersonalInstallationsScan(state,report) {
  const original=validatePersonalInstallationsState(state);
  const inventory=validateLocalInstallationsExport(report);
  // Conserver toutes les décisions historiques, y compris si un scan n'observe plus le bundle.
  return {...original,inventory};
}

function validProducts(catalog) {
  const products=Array.isArray(catalog)?catalog:catalog?.plugins;
  if (!Array.isArray(products)) throw new Error('Bibliothèque non chargée.');
  const byId=new Map();
  for(const p of products){
    if(!p || !sane(p.id) || byId.has(p.id)) throw new Error('Identifiants de fiches ambigus.');
    byId.set(p.id,p);
  }
  return byId;
}

export function confirmPersonalInstallationLink(state,key,productId,catalog) {
  const current=validatePersonalInstallationsState(state);
  if(!current.inventory)throw new Error('Importer un inventaire local avant toute association.');
  validateEvidenceKey(key);
  const evidence=installationEvidenceUnits(current.inventory).find(u=>u.key===key);
  if(!evidence?.linkable)throw new Error('Observation absente, ambiguë ou sans identifiant suffisant.');
  const product=validProducts(catalog).get(productId);
  if(!product || product.exclude===true || product.duplicateOf || product.recordType==='instrument')
    throw new Error('Fiche produit introuvable, exclue ou non éligible.');
  const previous=current.links.find(l=>l.key===key);
  if(previous && previous.productId!==productId)
    throw new Error('Association existante : la dissocier explicitement avant de choisir une autre fiche.');
  if(previous)return current;
  return {...current,links:[...current.links,{key,productId,confirmation:'manual'}]};
}

export function removePersonalInstallationLink(state,key) {
  const current=validatePersonalInstallationsState(state);
  validateEvidenceKey(key);
  return {...current,links:current.links.filter(x=>x.key!==key)};
}

const isPending = (unit, linked) => !unit.linkable || !linked.has(unit.key);

export function searchInstallationReview(state, { pendingOnly = true, ...criteria } = {}) {
  const current = validatePersonalInstallationsState(state);
  const linked = new Map(current.links.map(link => [link.key, link]));
  const inventory = current.inventory;
  if (!inventory) return { rows: [], matches: 0 };
  const unitsByBundle = new Map(inventory.entries.map(entry => [
    entry, evidenceUnitsForBundle(entry)
  ]));
  const entries = pendingOnly ? inventory.entries.filter(entry =>
    unitsByBundle.get(entry).some(unit => isPending(unit, linked))) : inventory.entries;
  const result = searchLocalInstallations({ ...inventory, entries }, criteria);
  const rows = result.entries.map(entry => {
    const units = unitsByBundle.get(entry);
    const pending = units.filter(unit => isPending(unit, linked));
    return { entry, units: pendingOnly ? pending : units, pending: pending.length,
      linked: units.filter(unit => !isPending(unit, linked)).map(unit => linked.get(unit.key)) };
  });
  return { rows, matches: result.matches };
}

export function personalInstallationSummary(state) {
  const current=validatePersonalInstallationsState(state);
  const units=installationEvidenceUnits(current.inventory);
  const byKey=new Map(current.links.map(l=>[l.key,l]));
  const observed=new Set(units.filter(u=>u.linkable).map(u=>u.key));
  return {
    unitCount:units.length,linkedCount:units.filter(u=>u.linkable&&byKey.has(u.key)).length,
    pendingCount:units.filter(u=>isPending(u, byKey)).length,
    ambiguousCount:units.filter(u=>!u.linkable).length,
    historicalLinks:current.links.filter(l=>!observed.has(l.key)).length,
    scanComplete:current.inventory?.complete??null,
    persistent:true,nativeWriteAuthorized:false,licenseAttested:false
  };
}

export function personalInstallationEvidenceIndex(state) {
  const current=validatePersonalInstallationsState(state);
  const observed=new Set(installationEvidenceUnits(current.inventory)
    .filter(u=>u.linkable).map(u=>u.key));
  const grouped=new Map();
  for(const link of current.links) {
    let data=grouped.get(link.productId);
    if(!data){ data={observed:[],historical:0,all:0};grouped.set(link.productId,data); }
    data.all++;
    if(observed.has(link.key)) data.observed.push(link.key);
    else data.historical++;
  }
  const result=new Map();
  for(const [productId,data] of grouped) {
    const au=data.observed.some(key=>JSON.parse(key)[0]==='component');
    result.set(productId, {
      status:au?'au-observe':data.observed.length?'bundle-vst3-observe':
        current.inventory?.complete===true?'non-observe-au-dernier-scan':'non-concluant',
      evidenceCount:data.observed.length,confirmedLinkCount:data.all,
      nativeWriteAuthorized:false,licenseAttested:false
    });
  }
  return result;
}

export function personalInstallationForProduct(state,productId) {
  if(!sane(productId))throw new TypeError('Identifiant de fiche requis.');
  return personalInstallationEvidenceIndex(state).get(productId) ||
    {status:'inconnu',evidenceCount:0,nativeWriteAuthorized:false,licenseAttested:false};
}
