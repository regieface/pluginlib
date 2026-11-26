/**
 * PATCH-10Q — Inventaire macOS local AU/VST3, en lecture seule.
 *
 * Une présence sur disque NE valide PAS une licence, le chargement dans LP,
 * l'identité native pluginTypeId du .rack2 ou la compatibilité bus.
 * Aucune écriture sur le système, les bundles, le catalogue ni les .rack2.
 * Module Node exclusif : ne pas importer dans l'application web.
 */
import {readdir, lstat, access} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const execFileAsync = promisify(execFile);
const SUPPORTED = Object.freeze({AU:'.component', VST3:'.vst3'});
const own = (object, key) => Object.prototype.hasOwnProperty.call(object,key);
const safeText = value => typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= 512;

export function defaultMacPluginRoots(home = homedir()) {
  if (!path.isAbsolute(home)) throw new TypeError('Chemin HOME absolu requis.');
  return [
    {format:'AU', root:'/Library/Audio/Plug-Ins/Components', scope:'systeme'},
    {format:'AU', root:path.join(home,'Library/Audio/Plug-Ins/Components'), scope:'utilisateur'},
    {format:'VST3', root:'/Library/Audio/Plug-Ins/VST3', scope:'systeme'},
    {format:'VST3', root:path.join(home,'Library/Audio/Plug-Ins/VST3'), scope:'utilisateur'}
  ];
}

function assertRoots(roots) {
  if (!Array.isArray(roots) || roots.length > 16) throw new TypeError('Racines invalides.');
  const seen=new Set();
  for (const r of roots) {
    if (!r || !own(SUPPORTED,r.format) || !['systeme','utilisateur','test'].includes(r.scope) ||
      !safeText(r.root) || !path.isAbsolute(r.root) || seen.has(`${r.format}:${path.resolve(r.root)}`))
      throw new TypeError('Racine AU/VST3 ambiguë ou invalide.');
    seen.add(`${r.format}:${path.resolve(r.root)}`);
  }
}

/** Lecture facultative de Info.plist par l'outil macOS plutil : aucune exécution de plugin. */
export async function readMacPluginBundleInfo(bundlePath) {
  const plist=path.join(bundlePath,'Contents','Info.plist');
  try {
    await access(plist);
    const {stdout}=await execFileAsync('/usr/bin/plutil',['-convert','json','-o','-',plist],{
      timeout:5000,maxBuffer:2*1024*1024,encoding:'utf8'
    });
    const parsed=JSON.parse(stdout);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed;
  } catch { return null; }
}

function extractMetadata(info, format) {
  if (!info || typeof info !== 'object' || Array.isArray(info))
    return {bundleId:null, reportedName:null, auComponents:[], metadataStatus:'indisponible'};
  const bundleId=safeText(info.CFBundleIdentifier) ? info.CFBundleIdentifier : null;
  const reportedName=safeText(info.CFBundleName) ? info.CFBundleName : null;
  // AUComponents est une déclaration du bundle, pas un test de chargement audio.
  const auComponents = format==='AU' && Array.isArray(info.AudioComponents) ?
    info.AudioComponents.slice(0,100).filter(entry => entry && typeof entry==='object' && !Array.isArray(entry))
      .map(entry=>({
        type:safeText(entry.type)?entry.type:null,
        subType:safeText(entry.subtype)?entry.subtype:null,
        manufacturer:safeText(entry.manufacturer)?entry.manufacturer:null,
        name:safeText(entry.name)?entry.name:null
      })) : [];
  return {bundleId,reportedName,auComponents,metadataStatus:'lu'};
}

/**
 * @param {{roots?:Array,readInfo?:(path:string)=>Promise<object|null>}} options
 * Retour brut de présence de bundles. N'infère JAMAIS le typeId LiveProfessor.
 * Les dossiers non accessibles sont signalés ; l'état n'est pas interprété comme absence.
 */
export async function scanInstalledMacAudioPlugins({roots=defaultMacPluginRoots(),readInfo=readMacPluginBundleInfo}={}) {
  assertRoots(roots);
  if (typeof readInfo !== 'function') throw new TypeError('Lecteur de métadonnées invalide.');
  const plugins=[], warnings=[];
  const rootResults=[];
  for (const {format,root,scope} of roots) {
    let entries;
    try {
      entries=await readdir(root,{withFileTypes:true});
    } catch (error) {
      const missing=error?.code==='ENOENT';
      rootResults.push({format,root,scope,status:missing?'absent':'non-lisible'});
      if (!missing) warnings.push(`Dossier non lisible : ${format} ${scope} (${error?.code||'erreur'}).`);
      continue;
    }
    rootResults.push({format,root,scope,status:'lu'});
    const ext=SUPPORTED[format];
    for (const entry of entries.sort((a,b)=>a.name.localeCompare(b.name,'en'))) {
      if (!entry.name.toLowerCase().endsWith(ext)) continue;
      const fullPath=path.join(root,entry.name);
      let isDir=entry.isDirectory();
      if (!isDir && entry.isSymbolicLink()) {
        // Résolution volontairement refusée : un alias peut viser un dossier
        // externe ou non disponible, il ne prouve pas une installation exploitable.
        warnings.push(`Alias non suivi : ${format} ${entry.name}.`);
        continue;
      }
      if (!isDir) continue;
      try { isDir=(await lstat(fullPath)).isDirectory(); }
      catch { warnings.push(`Bundle devenu inaccessible : ${format} ${entry.name}.`);continue; }
      if (!isDir) continue;
      let info=null;
      try { info=await readInfo(fullPath); }
      catch { warnings.push(`Métadonnées indisponibles : ${format} ${entry.name}.`); }
      const metadata=extractMetadata(info,format);
      plugins.push({
        format, scope, bundleName:entry.name,
        bundlePath:fullPath, ...metadata,
        installationObserved:true,
        licenseStatus:'inconnu',
        liveProfessorLoadStatus:'inconnu',
        nativeTypeId:null,
        nativeInsertAuthorized:false
      });
    }
  }
  plugins.sort((a,b)=>a.format.localeCompare(b.format)||a.bundleName.localeCompare(b.bundleName,'en')||a.bundlePath.localeCompare(b.bundlePath));
  return {
    schema:1, platform:'darwin', scanType:'presence-de-bundles',
    roots:rootResults, plugins, warnings,
    complete:rootResults.every(item=>item.status!=='non-lisible'),
    // Même un scan « complet » n'est pas une preuve que chaque AU/VST3 se charge.
    provesLicense:false, provesHostCompatibility:false, provesNativeIdentity:false,
    nativeWriteAuthorized:false
  };
}
