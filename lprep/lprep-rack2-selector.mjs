/** Native hardware patch choice behavior (LiveProfessor-like). */
export function nativeHardwareSelectionAfterClick(current, channel, additive = false) {
  if (!Array.isArray(current) || !Number.isSafeInteger(channel) || channel < 1 ||
      current.some(n => !Number.isSafeInteger(n) || n < 1))
    throw new Error('Selection de canal invalide.');
  const active = new Set(current);
  if (active.has(channel)) active.delete(channel);
  else if (additive) active.add(channel);
  else return [channel];
  return [...active].sort((a, b) => a - b);
}

/** UX-09: check whether a native slot can be cleared without touching peers. */
export function nativeLaneResetStatus({ chainId, direction, lane, chains, connections, outputCount }) {
  const chain = chains?.find(item => item.id === chainId);
  const width = direction === 'input' ? chain?.inputCount :
    direction === 'output' ? chain?.outputCount : 0;
  if (!['input', 'output'].includes(direction) || !Number.isSafeInteger(lane) ||
      lane < 1 || !Number.isSafeInteger(width) || lane > width)
    return { ok: false, hasConnections: false, reason: 'Port natif non reconnu : aucune modification.' };
  const related = connections.filter(edge => direction === 'input'
    ? edge.toId === chainId && edge.toChannel === lane
    : edge.fromId === chainId && edge.fromChannel === lane);
  const hardwareId = direction === 'input' ? '0100000000000000' : '0200000000000000';
  const peers = new Set(chains.filter(item => item.id !== chainId).map(item => item.id));
  if (related.some(edge => {
    const id = direction === 'input' ? edge.fromId : edge.toId;
    return id !== hardwareId && !peers.has(id);
  })) return { ok: false, hasConnections: true,
    reason: 'Connexion inconnue ou non documentée : retrait protégé.' };
  if (direction === 'output' && outputCount >= 32 &&
      related.some(edge => edge.toId === hardwareId && [31, 32].includes(edge.toChannel)))
    return { ok: false, hasConnections: true,
      reason: 'Sortie réservée à la musique : retrait protégé.' };
  return { ok: true, hasConnections: related.length > 0, reason: '' };
}

/** UX-09b: a peer chain output is "used elsewhere" only when feeding a chain input.
 * Connections to physical outputs are normal routing and must not tint peer choices.
 * Hardware resources and peer inputs keep their previous sharing indications.
 * The optional chains list ensures unknown destinations are never interpreted as peers.
 */
export function nativeChoiceUsedElsewhere({ direction, chainId, lane, resourceId, channel, connections, chains }) {
  if (direction === 'input') return connections.some(edge =>
    edge.fromId === resourceId && edge.fromChannel === channel &&
    (edge.toId !== chainId || edge.toChannel !== lane) &&
    (resourceId === '0100000000000000' || (Array.isArray(chains)
      ? chains.some(peer => peer.id === edge.toId)
      : edge.toId !== '0100000000000000' && edge.toId !== '0200000000000000')));
  if (direction === 'output') return connections.some(edge =>
    edge.toId === resourceId && edge.toChannel === channel &&
    (edge.fromId !== chainId || edge.fromChannel !== lane));
  return false;
}
