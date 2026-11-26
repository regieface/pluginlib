#!/usr/bin/env node
/** Inventaire local exportable, JSON sans chemins, jamais envoyé sur Internet. */
import {scanInstalledMacAudioPlugins} from './lprep-scan/installed-plugins.mjs';
import {createSafeLocalInstallationsExport} from './lprep-scan/export-safe.mjs';
if (process.argv.length !== 2 || process.platform !== 'darwin') {
  process.stderr.write('Usage sur macOS : node scripts/lprep-installed-plugin-export.mjs > inventaire.json\n');
  process.exitCode=2;
} else {
  try {
    const report = createSafeLocalInstallationsExport(await scanInstalledMacAudioPlugins());
    process.stdout.write(JSON.stringify(report,null,2)+'\n');
    if (!report.complete) process.exitCode=1;
  } catch(error) {
    process.stderr.write('Export local refusé : '+error.message+'\n');
    process.exitCode=1;
  }
}
