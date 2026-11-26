import { planAttestedCrossSessionAUInsertion } from './lprep-rack2-au-attested.mjs';

export function sameRack2Bytes(left, right) {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

export async function resolveRack2AUOccurrences(bytes, occurrences, { vault, approvalVault, eligible, legacy, canUse = () => true }) {
  if (!occurrences.length || occurrences.length > 16)
    throw new Error('Le lot doit contenir entre un et seize plugins.');
  let candidate = bytes;
  const used = [], approvals = await approvalVault.list(), operations = [];
  for (const [index, occurrence] of occurrences.entries()) {
    if (!canUse()) throw new Error('L’aperçu a été annulé ou la session a changé.');
    const { chainId, productId, nativeTypeId, name } = occurrence;
    if (!eligible(candidate, chainId, index)) {
      throw new Error(`« ${name} » : format, ordre ou raccordement de la chaîne incompatible.`);
    }
    const available = await vault.listReusableForSource(candidate, { targetChainId: chainId, auApprovals: approvals });
    const choices = available.records.filter(record =>
      record.hostFormat === 'AU' && record.productId === productId &&
      (!nativeTypeId || nativeTypeId === record.pluginTypeId));
    // Identical native results prove equivalence, including opaque states and UID.
    // ASCII lexical order of the archived record IDs breaks only equivalent ties.
    choices.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    let selected;
    for (const record of choices) {
      const attested = available.attestedAUIds.includes(record.id);
      const approval = attested ? approvals.find(item => item.id === `${record.sourceHash}|${record.donorHash}`) ?? null : null;
      const result = attested ? await planAttestedCrossSessionAUInsertion(
        candidate, record.sourceBytes, record.donorBytes, chainId, approval) :
        legacy?.(candidate, chainId, record, available, index);
      if (!result) continue;
      const { bytes: next, ...summary } = result;
      if (summary.chainId !== chainId || summary.pluginTypeId !== record.pluginTypeId || summary.hostFormat !== 'AU')
        throw new Error(`« ${name} » : l’identité ou la destination de la variante a changé.`);
      if (selected && !sameRack2Bytes(selected.next, next))
        throw new Error(`« ${name} » : plusieurs insertions vérifiées produisent des résultats différents.`);
      selected ??= { record, approval, summary, next };
    }
    if (!selected) {
      throw new Error(`« ${name} » : aucune insertion vérifiée à cet emplacement. Le format, le raccordement ou une instance déjà utilisée peut en être la cause.`);
    }
    candidate = selected.next;
    used.push(selected);
    operations.push(selected.summary);
  }
  return {
    bytes: candidate, operations,
    revalidate: async () => {
      try { await vault.assertUnchangedGroup(used.map(item => item.record), { canRead: canUse }); }
      catch { throw new Error('Une insertion n’est plus disponible. Recalculez l’aperçu.'); }
      if (!used.some(item => item.approval)) return;
      const active = await approvalVault.list();
      for (const { approval } of used) {
        if (approval && !active.some(item => item.id === approval.id && JSON.stringify(item) === JSON.stringify(approval)))
          throw new Error('Une preuve d’insertion n’est plus disponible. Recalculez l’aperçu.');
      }
    }
  };
}
