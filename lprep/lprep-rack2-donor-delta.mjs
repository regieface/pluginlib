/**
 * LOT-CHAINE-ATOME-01 — read-only, product-agnostic before/after inventory.
 *
 * Recognition is NEVER authorization. This only observes a single appended
 * plugin in two LP project summaries and reports its EXACT native identity.
 * It does NOT compare or restore opaque plugin chunks or snapshots; those
 * require the conservative native recipe before any writing may be enabled.
 */
import {readRack2Project} from './lprep-rack2-reader.mjs';
const MAX=32*1024*1024;
const copy=x=>x instanceof Uint8Array && x.length>=32 && x.length<=MAX?x.slice():null;
const fail=reason=>{throw new Error('Analyse du donneur refusée : '+reason);};
const withoutPlugins=x=>({...x,plugins:[]});

export function inspectRack2SinglePluginDelta(beforeBytes,afterBytes){
  const base=copy(beforeBytes),after=copy(afterBytes);
  if(!base || !after)fail('deux fichiers binaires .rack2 requis');
  const old=readRack2Project(base),now=readRack2Project(after);
  if(old.appVersion!=='2026.1.0' || now.appVersion!==old.appVersion ||
     old.projectFileVersion!==now.projectFileVersion ||
     now.pluginCount!==old.pluginCount+1 ||
     old.chains.length!==now.chains.length ||
     old.inputCount!==now.inputCount || old.outputCount!==now.outputCount ||
     old.totalConnections!==now.totalConnections ||
     old.otherConnections!==now.otherConnections ||
     JSON.stringify(old.connections)!==JSON.stringify(now.connections))
    fail('versions, nombre de plugins, chaînes ou connexions différents');
  const changed=[];
  for(let i=0;i<old.chains.length;i++){
    const a=old.chains[i],b=now.chains[i];
    if(JSON.stringify(withoutPlugins(a))!==JSON.stringify(withoutPlugins(b)))
      fail('propriétés ou ordre des chaînes modifiés');
    if(b.plugins.length===a.plugins.length){
      if(JSON.stringify(b.plugins)!==JSON.stringify(a.plugins))
        fail('plugin existant remplacé ou déplacé');
      continue;
    }
    if(b.plugins.length!==a.plugins.length+1 ||
       JSON.stringify(b.plugins.slice(0,-1))!==JSON.stringify(a.plugins))
      fail('le nouveau plugin doit être ajouté en fin de chaîne');
    changed.push({chain:a,plugin:b.plugins.at(-1),position:a.plugins.length});
  }
  if(changed.length!==1)fail('une seule chaîne doit recevoir un seul plugin');
  const {chain,plugin,position}=changed[0];
  if(!plugin?.id || !/^[a-f0-9]{16}$/.test(plugin.id) ||
     typeof plugin.typeId!=='string' || !plugin.typeId.trim() ||
     !['AU','VST3'].includes(plugin.format) ||
     old.chains.some(c=>c.plugins.some(p=>p.id===plugin.id)))
    fail('identité native nouvelle, unique et cohérente requise');
  return Object.freeze({
    status:'observed-only',appVersion:now.appVersion,
    chainId:chain.id,chainName:chain.name,chainInputFormat:chain.inputFormat,
    chainOutputFormat:chain.outputFormat,position,
    pluginName:plugin.name,pluginTypeId:plugin.typeId,hostFormat:plugin.format,
    previousPluginCount:old.pluginCount,nextPluginCount:now.pluginCount,
    connectionsPreserved:true,
    nativeWriteAuthorized:false,opaqueStateVerified:false,snapshotStateVerified:false
  });
}
