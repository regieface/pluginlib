/**
 * AU-DIAGNOSTIC-06 — diagnostic binaire, en lecture seule.
 * Ne qualifie jamais un AU, n'atteste aucun test LP et n'autorise aucun export.
 * Les octets privés des plugins et des sessions ne sont ni conservés ni affichés.
 */
import {sha256Rack2} from './lprep-rack2-donor-vault.mjs';

const DEFAULT_MAX_SPANS=8;
const MAX_SPANS=32;

/** Compare two complete .rack2 byte arrays, including their unequal-length tails.
 * Offsets are zero-based, end offsets exclusive. Only lengths/hashes/offsets
 * are returned — never the content of the private AU state.
 */
export async function diagnoseAUReopenedCopy(experimentalBytes,reopenedBytes,
  {maxSpans=DEFAULT_MAX_SPANS}={}) {
  if(!Number.isSafeInteger(maxSpans) || maxSpans<1 || maxSpans>MAX_SPANS)
    throw new TypeError('Diagnostic AU : nombre de plages invalide.');
  // sha256Rack2 deliberately checks both Uint8Array and file size (32 MiB max).
  const [expectedSha256,reopenedSha256]=await Promise.all([
    sha256Rack2(experimentalBytes),sha256Rack2(reopenedBytes)
  ]);
  const expectedSize=experimentalBytes.length, reopenedSize=reopenedBytes.length;
  const longest=Math.max(expectedSize,reopenedSize);
  const spans=[];
  let changedBytes=0, changedSpans=0, start=-1;
  function closeSpan(end){
    if(start<0)return;
    changedSpans++;
    if(spans.length<maxSpans)spans.push(Object.freeze({start,endExclusive:end,
      length:end-start}));
    start=-1;
  }
  for(let index=0;index<longest;index++){
    const different=index>=expectedSize || index>=reopenedSize ||
      experimentalBytes[index]!==reopenedBytes[index];
    if(different){
      changedBytes++;
      if(start<0)start=index;
    } else closeSpan(index);
  }
  closeSpan(longest);
  const identical=changedBytes===0 && expectedSha256===reopenedSha256;
  return Object.freeze({
    identical,expectedSize,reopenedSize,expectedSha256,reopenedSha256,
    changedBytes,changedSpans,spans:Object.freeze(spans),
    omittedSpans:Math.max(0,changedSpans-spans.length),
    authorizationGranted:false,manualLPTestConfirmed:false
  });
}

/** No raw bytes or AU states included in the presentation. */
export function formatAUDiagnosticSummary(report){
  if(!report || report.authorizationGranted!==false ||
    report.manualLPTestConfirmed!==false || !Array.isArray(report.spans))
    throw new TypeError('Diagnostic AU absent ou incompatible.');
  if(report.identical){
    return `Diagnostic AU : les deux copies sont strictement identiques `+
      `(${report.expectedSize} octets, SHA-256 ${report.expectedSha256}). `+
      'Cette comparaison ne prouve ni ouverture dans LP, ni licence, ni autorisation.';
  }
  const ranges=report.spans.map(s=>`[${s.start},${s.endExclusive}[`).join(', ');
  return `Diagnostic AU : copie LP DIFFÉRENTE — ${report.expectedSize} → `+
    `${report.reopenedSize} octets, ${report.changedBytes} octet(s) différent(s), `+
    `${report.changedSpans} plage(s). Premières plages (offsets décimaux, fin exclue) : `+
    `${ranges}${report.omittedSpans?` (+${report.omittedSpans} autres)` : ''}. `+
    `SHA expérimental : ${report.expectedSha256} ; SHA réouvert : ${report.reopenedSha256}. `+
    'Attestation toujours REFUSÉE ; aucune différence normalisée automatiquement.';
}
