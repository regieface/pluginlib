#!/usr/bin/env node
/** PATCH-10R — Diagnostic synthétique sans chemins individuels, lecture seule. */
import {scanInstalledMacAudioPlugins} from './lprep-scan/installed-plugins.mjs';
import {summarizeMacPluginScanReport} from './lprep-scan/scan-summary.mjs';

if (process.argv.length>3 || (process.argv.length===3 && process.argv[2]!=='--json')) {
  process.stderr.write('Usage : node scripts/lprep-installed-plugin-scan-summary.mjs [--json]\n');
  process.exitCode=2;
} else if (process.platform!=='darwin') {
  process.stderr.write('Diagnostic réservé à macOS.\n');
  process.exitCode=2;
} else {
  try {
    const summary=summarizeMacPluginScanReport(await scanInstalledMacAudioPlugins());
    if (process.argv[2]==='--json') process.stdout.write(JSON.stringify(summary,null,2)+'\n');
    else {
      const {roots,bundleCounts:c,metadata:m}=summary;
      process.stdout.write([
        'L-Prep — diagnostic local AU/VST3 (lecture seule)',
        `Scan : ${summary.scanStatus}`,
        `Bundles AU : ${c.AU} | VST3 : ${c.VST3} | Total : ${c.total}`,
        `Dossiers AU (lus/absents/inaccessibles) : ${roots.AU.lu}/${roots.AU.absent}/${roots.AU['non-lisible']}`,
        `Dossiers VST3 (lus/absents/inaccessibles) : ${roots.VST3.lu}/${roots.VST3.absent}/${roots.VST3['non-lisible']}`,
        `Métadonnées lues : ${m.read} | indisponibles : ${m.unavailable} | Déclarations AU : ${m.auDeclarations}`,
        `Avertissements : ${summary.warningCount}`,
        'Noms et chemins personnels masqués. Aucune licence, identité LP ou compatibilité attestée.'
      ].join('\n')+'\n');
    }
    if (!summary.complete)process.exitCode=1;
  } catch (error) {
    process.stderr.write('Résumé refusé : '+error.message+'\n');
    process.exitCode=1;
  }
}
