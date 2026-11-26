import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const app=readFileSync(new URL('../lprep/app.mjs',import.meta.url),'utf8');
const start='donorForget.onclick = async () => {';
const stop='donorApply.onclick = async () => {';
const i=app.indexOf(start), j=app.indexOf(stop,i+start.length);
assert.ok(i>=0 && j>i,'Gestionnaire de suppression introuvable');
const handler=app.slice(i,j);

const record={id:'donor-20',sourceHash:'a'.repeat(64),donorHash:'b'.repeat(64),
  productName:'Essai',pluginName:'AU test',chainId:'0123456789abcdef'};
const approvalId=`${record.sourceHash}|${record.donorHash}`;
const proof=(name='A')=>({id:approvalId,pluginTypeId:`AU-${name}`});

function fixture({cache=[],live=[],confirm=true,deleteFailure=false}={}) {
  let approvals=structuredClone(live), donorPresent=true;
  let confirmationCount=0, listCount=0, deletionCount=0, donorDeletes=0;
  let beforeDelete=()=>{}, beforeList=()=>{}, afterProofDelete=()=>{};
  let selectedId=record.id;
  const ui={donorSaved:{get value(){return selectedId;},set value(v){selectedId=v;}},
    donorDialog:{open:true},donorStatus:{textContent:''},donorForget:{},
    rack2Workspace:{},rack2DonorRequest:0,rack2DonorRecords:[record],
    rack2AUApprovals:cache,nativeDonorSelectedChain:()=>record.chainId,
    confirm:()=>{confirmationCount++;return confirm;},
    refreshNativeDonors:async()=>{},
    auApprovalVault:{
      list:async()=>{listCount++;await Promise.resolve();beforeList();return structuredClone(approvals);},
      delete:async(id,{expectedApproval=null,canWrite}={})=>{
        deletionCount++;await Promise.resolve();beforeDelete();
        if(!canWrite())throw new Error('Sélection changée');
        const current=approvals.find(x=>x.id===id);
        if(expectedApproval && JSON.stringify(current)!==JSON.stringify(expectedApproval))
          throw new Error('Preuve remplacée depuis la lecture');
        if(current) approvals=approvals.filter(x=>x.id!==id);
        afterProofDelete();
        return Boolean(current);
      }
    },
    donorVault:{delete:async(id,{expectedRecord,canWrite}={})=>{
      donorDeletes++;
      if(!canWrite())throw new Error('Sélection modifiée avant retrait');
      assert.equal(id,record.id);assert.equal(expectedRecord,record);
      if(deleteFailure)throw new Error('Suppression donneur échouée');
      donorPresent=false;return true;
    }}
  };
  runInNewContext(handler,ui);
  return {run:()=>ui.donorForget.onclick(),ui,
    setApproval:(x)=>{approvals=x?structuredClone([x]):[];},
    onDelete:(fn)=>{beforeDelete=fn;},onList:(fn)=>{beforeList=fn;},
    afterDelete:(fn)=>{afterProofDelete=fn;},
    select:(id)=>{selectedId=id;},
    get approvals(){return approvals;},get donorPresent(){return donorPresent;},
    get listCount(){return listCount;},get deletionCount(){return deletionCount;},
    get donorDeletes(){return donorDeletes;},get confirmationCount(){return confirmationCount;}
  };
}

test('20 suppression : une attestation absente du cache mais présente en base est révoquée',async()=>{
  const f=fixture({cache:[],live:[proof()]});await f.run();
  assert.equal(f.listCount,1);assert.equal(f.deletionCount,1);
  assert.deepEqual(f.approvals,[]);assert.equal(f.donorPresent,false);
});
test('20 suppression : attestation cachée périmée, seule la preuve actuellement archivée est retirée',async()=>{
  const f=fixture({cache:[proof('ancienne')],live:[proof('actuelle')]});await f.run();
  assert.deepEqual(f.approvals,[]);assert.equal(f.donorPresent,false);
});
test('20 suppression : cache contient une preuve déjà révoquée, suppression du donneur reste possible',async()=>{
  const f=fixture({cache:[proof()],live:[]});await f.run();
  assert.equal(f.donorPresent,false);assert.equal(f.deletionCount,1);
});
test('20 suppression : preuve enregistrée entre la liste et la transaction delete est révoquée',async()=>{
  const f=fixture();f.onDelete(()=>f.setApproval(proof('simultanée')));await f.run();
  assert.deepEqual(f.approvals,[]);assert.equal(f.donorPresent,false);
});
test('20 suppression : remplacement de preuve après lecture refuse la suppression du donneur',async()=>{
  const f=fixture({live:[proof('initiale')]});
  f.onDelete(()=>f.setApproval(proof('remplacée')));
  await f.run();assert.equal(f.donorPresent,true);
  assert.deepEqual(f.approvals,[proof('remplacée')]);
  assert.equal(f.donorDeletes,0);assert.match(f.ui.donorStatus.textContent,/Preuve remplacée/);
});
test('20 suppression : sélection changée pendant lecture, aucune suppression',async()=>{
  const f=fixture({live:[proof()]});f.onList(()=>f.select('nouvelle-sélection'));await f.run();
  assert.equal(f.donorPresent,true);assert.deepEqual(f.approvals,[proof()]);
  assert.equal(f.deletionCount,0);assert.equal(f.donorDeletes,0);
});
test('20 suppression : échec de révocation bloque le retrait du donneur',async()=>{
  const f=fixture();f.onDelete(()=>{throw new Error('Coffre AU indisponible')});await f.run();
  assert.equal(f.donorPresent,true);assert.equal(f.donorDeletes,0);
  assert.match(f.ui.donorStatus.textContent,/Coffre AU indisponible/);
});
test('20 suppression : erreur après révocation, avertissement de l’état partiel',async()=>{
  const f=fixture({live:[proof()],deleteFailure:true});await f.run();
  assert.equal(f.donorPresent,true);assert.deepEqual(f.approvals,[]);
  assert.match(f.ui.donorStatus.textContent,/attestation AU a déjà été révoquée/);
});
test('20 suppression : annulation utilisateur sans accès ni écriture',async()=>{
  const f=fixture({live:[proof()],confirm:false});await f.run();
  assert.equal(f.confirmationCount,1);assert.equal(f.listCount,0);
  assert.equal(f.deletionCount,0);assert.equal(f.donorDeletes,0);
});
test('20 suppression : la lecture du coffre AU précède la suppression du donneur',()=>{
  assert.match(handler,/auApprovalVault\.list\(\)/);
  assert.match(handler,/auApprovalVault\.delete\(approvalId,\{canWrite:canDelete\}\)/);
  assert.match(handler,/donorVault\.delete\(record\.id,\{expectedRecord:record,canWrite:canDelete\}\)/);
  assert.doesNotMatch(handler,/rack2AUApprovals\.find/);
});
