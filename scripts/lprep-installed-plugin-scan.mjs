#!/usr/bin/env node
/** PATCH-10Q — Inventaire local macOS AU/VST3 pour diagnostic, sortie JSON seule. */
import {scanInstalledMacAudioPlugins} from './lprep-scan/installed-plugins.mjs';
if (process.argv.length!==2 && !(process.argv.length===3 && process.argv[2]==='--json')) {
  process.stderr.write('Usage : node scripts/lprep-installed-plugin-scan.mjs [--json]\n');
  process.exitCode=2;
} else if (process.platform!=='darwin') {
  process.stderr.write('Ce diagnostic est réservé à macOS.\n');
  process.exitCode=2;
} else {
  try {
    const report=await scanInstalledMacAudioPlugins();
    process.stdout.write(JSON.stringify(report,null,2)+'\n');
    if (!report.complete) process.exitCode=1;
  } catch(error) {
    process.stderr.write('Scan refusé : '+error.message+'\n');
    process.exitCode=1;
  }
}
