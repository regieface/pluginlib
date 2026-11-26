/** Public tests for AU laboratory CLI: no private rack2 files. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditRoutedAppend, qualifyAU } from './lprep-rack2-au-lab.mjs';
import { NATIVE_INPUT, NATIVE_OUTPUT } from '../lprep/lprep-rack2-patch-adapter.mjs';

const quiet = { log() {} };
const sandbox = () => mkdtempSync(join(tmpdir(),'lprep-au-lab-test-'));

test('AU-LAB: aide disponible sans fichier ni écriture', async () => {
  const result = await qualifyAU(['--help'], quiet);
  assert.equal(result.help,true);
});
test('AU-LAB: paramètres de paire obligatoires et non ambigus', async () => {
  for (const args of [[],['--before','a.rack2'],['--after','b.rack2'],
    ['--before','a.rack2','--before','b.rack2','--after','c.rack2'],
    ['--before','a.rack2','--after','b.rack2','--target','c.rack2'],
    ['--before','a.rack2','--after','b.rack2','--output','out.rack2'],
    ['--before','a.rack2','--after','b.rack2','--audit-routed-append','KICK',
      '--target','c.rack2','--chain','KICK','--output','out.rack2'],
    ['--before','a.rack2','--after','b.rack2','--audit-routed-append'],
    ['--before','a.rack2','--after','b.rack2','--expect-before','2'],
    ['--before','a.rack2','--after','b.rack2','--audit-routed-append','KICK','--expect-before','0'],
    ['--before','a.rack2','--after','b.rack2','--banana','x'],
    ['--before','a.rack2','--after','--target']]) {
    await assert.rejects(qualifyAU(args,quiet));
  }
});

test('AU-LAB : contrôle les deux voies stéréo et la position du troisième AU', () => {
  const evidence = {chainId:'insert', insertedPosition:2};
  const plugin = id => ({id,typeId:'AU-test',format:'AU'});
  const chain = {id:'insert',name:'BASS',inputFormat:'stereo',outputFormat:'stereo',
    inputCount:2,outputCount:2,plugins:[plugin('first'),plugin('second')]};
  const connections = [1,2].flatMap(lane=>[
    {fromId:NATIVE_INPUT,fromChannel:22+lane,toId:chain.id,toChannel:lane},
    {fromId:chain.id,fromChannel:lane,toId:NATIVE_OUTPUT,toChannel:22+lane}
  ]);
  const before = {chains:[chain],connections};
  const after = {chains:[{...chain,plugins:[...chain.plugins,plugin('third')]}]};
  const report = auditRoutedAppend(before,after,evidence,'BASS',2);
  assert.equal(report.virtualPorts.input.length,2);
  assert.deepEqual(report.pluginOrderAfter.map(p=>p.id),['first','second','third']);
  assert.throws(()=>auditRoutedAppend(before,after,evidence,'BASS',1),/nombre d’AU demandé/);
  assert.throws(()=>auditRoutedAppend({...before,connections:connections.slice(1)},after,evidence,'BASS',2),
    /sur chaque voie/);
  const duplicate = connections.map((edge,i)=>i===2 ? {...edge,toChannel:1} : edge);
  assert.throws(()=>auditRoutedAppend({...before,connections:duplicate},after,evidence,'BASS',2),
    /sur chaque voie/);
});
test('AU-LAB: refuse une entrée non rack2, absente ou tronquée', async () => {
  const dir = sandbox();
  try {
    const small = join(dir,'a.rack2');
    const wrong = join(dir,'b.bin');
    writeFileSync(small,Buffer.alloc(31));
    writeFileSync(wrong,Buffer.alloc(100));
    await assert.rejects(qualifyAU(['--before',small,'--after',wrong],quiet));
    await assert.rejects(qualifyAU(['--before',small,'--after',small],quiet));
    await assert.rejects(qualifyAU(['--before',small,'--after',join(dir,'missing.rack2')],quiet));
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
test('AU-LAB: un refus ne modifie aucun fichier source', async () => {
  const dir=sandbox();
  try {
    const a=join(dir,'a.rack2'),b=join(dir,'b.rack2'),out=join(dir,'new.rack2');
    const old=Buffer.alloc(1024,31);
    writeFileSync(a,old);writeFileSync(b,Buffer.alloc(1024,73));
    await assert.rejects(qualifyAU(['--before',a,'--after',b,'--target',a,
      '--chain','KICK','--output',out],quiet));
    await assert.rejects(qualifyAU(['--before',a,'--after',b,
      '--audit-routed-append','KICK'],quiet));
    assert.deepEqual(readFileSync(a),old);
    assert.deepEqual(readFileSync(b),Buffer.alloc(1024,73));
    assert.equal(existsSync(out),false);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
