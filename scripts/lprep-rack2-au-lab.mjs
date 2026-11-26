#!/usr/bin/env node
/**
 * L-Prep — laboratory qualification of a genuine LiveProfessor AU before/after.
 * Not an authorization to insert a new plugin in L-Prep.
 * No changes to source files; a candidate is written only with --output,
 * through an exclusive, non-overwriting file creation.
 */
import { lstat, readFile, open, link, unlink, realpath } from 'node:fs/promises';
import { resolve, dirname, basename, extname, join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { inspectRack2NativeAUAppendEvidence, experimentGraftQualifiedAU } from '../lprep/lprep-rack2-plugin-donor.mjs';
import { readRack2Project } from '../lprep/lprep-rack2-reader.mjs';
import { NATIVE_INPUT, NATIVE_OUTPUT } from '../lprep/lprep-rack2-patch-adapter.mjs';
import { routedAUWitnessOptions } from '../lprep/lprep-rack2-au-attested.mjs';

const help = `L-Prep — qualification native AU (laboratoire, sans autorisation d'insertion)

Lecture seule :
  node scripts/lprep-rack2-au-lab.mjs --before AVANT.rack2 --after APRES.rack2
  node scripts/lprep-rack2-au-lab.mjs --before AVANT.rack2 --after APRES.rack2 \\
    --audit-routed-append "KICK RECETTE MONO"
  Ajouter --expect-before 1 ou 2 pour contrôler la position et exiger
  la conservation des chunks et presets des AU préexistants.

Copie expérimentale explicite :
  node scripts/lprep-rack2-au-lab.mjs --before AVANT.rack2 --after APRES.rack2 \\
    --target CIBLE.rack2 --chain SNARE --output CANDIDAT-NOUVEAU.rack2

Le prototype requiert une chaîne cible au nom unique. Il ne remplace JAMAIS
une session existante, et l'ouverture dans LiveProfessor est obligatoire.
`;
const digest = data => createHash('sha256').update(data).digest('hex');
function options(argv) {
  if (argv.includes('--help') || argv.includes('-h')) return { help: true };
  const allowed = new Set(['--before','--after','--target','--chain','--output','--audit-routed-append','--expect-before']);
  const opts = Object.create(null);
  for(let i = 0; i < argv.length; i += 2) {
    const key = argv[i], value = argv[i + 1];
    if (!allowed.has(key) || typeof value !== 'string' || value.startsWith('--') ||
        value.length < 1 || key in opts)
      throw new Error('Arguments incomplets, inconnus ou dupliqués. Voir --help.');
    opts[key] = value;
  }
  if (!opts['--before'] || !opts['--after'])
    throw new Error('Fichiers --before et --after obligatoires.');
  const candidate = ['--target','--chain','--output'].filter(key => key in opts);
  if ('--expect-before' in opts && (!opts['--audit-routed-append'] ||
    !['1','2'].includes(opts['--expect-before'])))
    throw new Error('--expect-before attend 1 ou 2 avec --audit-routed-append.');
  if ('--audit-routed-append' in opts && candidate.length)
    throw new Error('L’audit d’un empilement raccordé est réservé à la lecture seule.');
  if (candidate.length > 0 && candidate.length !== 3)
    throw new Error('Pour une copie, fournir ensemble --target, --chain et --output.');
  return opts;
}

export function auditRoutedAppend(project, resultProject, evidence, expectedChain, expectedCount = 1) {
  const matches = project.chains.filter(chain => chain.name === expectedChain);
  const [chain] = matches;
  const width = chain?.inputCount;
  const format = width === 1 ? 'mono' : 'stereo';
  if (matches.length !== 1 || chain.id !== evidence.chainId ||
      ![1,2].includes(width) || chain.outputCount !== width ||
      chain.inputFormat !== format || chain.outputFormat !== format ||
      chain.plugins.length !== expectedCount || chain.plugins.some(p=>p.format !== 'AU') ||
      evidence.insertedPosition !== expectedCount)
    throw new Error('L’audit attend un ajout terminal sur l’Insert mono ou stéréo sélectionné, après le nombre d’AU demandé.');
  const incoming = project.connections.filter(edge => edge.toId === chain.id);
  const outgoing = project.connections.filter(edge => edge.fromId === chain.id);
  const lanes = Array.from({length:width},(_,index)=>index+1);
  if (incoming.length !== width || outgoing.length !== width || lanes.some(lane=>
    !incoming.some(edge=>edge.fromId===NATIVE_INPUT && edge.toChannel===lane) ||
    !outgoing.some(edge=>edge.toId===NATIVE_OUTPUT && edge.fromChannel===lane)))
    throw new Error('Une liaison virtuelle IN et OUT est requise sur chaque voie.');
  const result = resultProject.chains.find(item => item.id === chain.id);
  const order = plugins => plugins.map(({id,typeId,format}) => ({id,typeId,format}));
  return {
    chainId: chain.id,
    pluginOrderBefore: order(chain.plugins),
    pluginOrderAfter: order(result.plugins),
    virtualPorts: width === 1 ? {input:incoming[0],output:outgoing[0]} :
      {input:incoming,output:outgoing},
    totalConnections: project.totalConnections,
    otherConnections: project.otherConnections,
    snapshotStateVerified: evidence.snapshotStateVerified,
    opaqueStateVerified: evidence.opaqueStateVerified,
    remainingNativeNodesPreservedWithinLabRules: evidence.otherNativeNodesPreserved,
    nativeDifferences: evidence.differences
  };
}
async function input(path) {
  const abs = resolve(path);
  if (extname(abs).toLowerCase() !== '.rack2')
    throw new Error(`Fichier .rack2 attendu : ${basename(abs)}`);
  const info = await lstat(abs);
  if (!info.isFile() || info.isSymbolicLink() || info.size < 32 || info.size > 32*1024*1024)
    throw new Error(`Fichier non ordinaire ou taille interdite : ${basename(abs)}`);
  const bytes = new Uint8Array(await readFile(abs));
  if (bytes.length !== info.size)
    throw new Error('Le fichier source a changé pendant sa lecture.');
  return { abs: await realpath(abs), bytes, sha256: digest(bytes) };
}
async function writeNew(path, bytes, inputPaths) {
  const out = resolve(path);
  if (extname(out).toLowerCase() !== '.rack2')
    throw new Error('Le prototype doit être un nouveau fichier .rack2.');
  const dir = await realpath(dirname(out));
  const dest = join(dir, basename(out));
  if (inputPaths.includes(dest))
    throw new Error('Refus de remplacer un fichier source ou cible.');
  const tmp = join(dir, `.${basename(out)}.${randomUUID()}.tmp`);
  let handle;
  try {
    handle = await open(tmp, 'wx', 0o600);
    await handle.writeFile(bytes);
    await handle.sync();
    await handle.close(); handle = undefined;
    // Hard link is atomic and fails when destination already exists (unlike rename).
    await link(tmp, dest);
  } finally {
    if (handle) await handle.close();
    await unlink(tmp).catch(() => {});
  }
  return dest;
}
export async function qualifyAU(argv, {log=console.log} = {}) {
  const args = options(argv);
  if (args.help) { log(help); return {help:true}; }
  const before = await input(args['--before']);
  const after = await input(args['--after']);
  if (before.abs === after.abs)
    throw new Error('Avant et après doivent être deux fichiers distincts.');
  const witnessOptions = routedAUWitnessOptions(before.sha256,after.sha256);
  const evidence = inspectRack2NativeAUAppendEvidence(before.bytes, after.bytes, {
    reportDifferences: '--audit-routed-append' in args,
    ...witnessOptions,
    snapshotMetadataOnly: '--expect-before' in args || witnessOptions.snapshotMetadataOnly
  });
  const report = {
    qualification: 'structure-native-au-lecture-seule',
    beforeSha256: before.sha256, afterSha256: after.sha256,
    appVersion: evidence.appVersion,
    donorChain: evidence.chainName,
    plugin: evidence.pluginName,
    pluginTypeId: evidence.pluginTypeId,
    format: evidence.hostFormat,
    inputCount: evidence.inputCount,
    outputCount: evidence.outputCount,
    previousPluginCount: evidence.insertedPosition,
    checkedNativeNodes: evidence.nativeNodesVerified,
    liveProfessorValidated: false,
    nativeWriteAuthorized: false
  };
  if ('--audit-routed-append' in args)
    report.routedAppend = auditRoutedAppend(readRack2Project(before.bytes),readRack2Project(after.bytes),
      evidence,args['--audit-routed-append'],Number(args['--expect-before'] ?? 1));
  if ('--target' in args) {
    const target = await input(args['--target']);
    if ([before.abs,after.abs].includes(target.abs))
      throw new Error('La session cible doit être un fichier distinct du donneur.');
    const project = readRack2Project(target.bytes);
    const chains = project.chains.filter(c => c.name === args['--chain']);
    if (chains.length !== 1)
      throw new Error('La chaîne cible doit avoir un nom présent une seule fois.');
    const result = experimentGraftQualifiedAU(target.bytes, before.bytes, after.bytes, chains[0].id);
    const parsed = readRack2Project(result);
    if (parsed.pluginCount !== project.pluginCount+1)
      throw new Error('Contrôle du résultat : nombre de plugins inattendu.');
    const dest = await writeNew(args['--output'], result,
      [before.abs, after.abs, target.abs]);
    Object.assign(report, {
      targetSha256: target.sha256, targetChain: chains[0].name,
      outputPath: dest, outputSha256: digest(result), outputSize: result.length,
      experimentalCopyOnly: true
    });
  }
  log(JSON.stringify(report,null,2));
  return report;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  qualifyAU(process.argv.slice(2)).catch(error => {
    console.error(`QUALIFICATION REFUSÉE : ${error.message}`);
    process.exitCode = 1;
  });
}
