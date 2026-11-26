/** L-Prep : adaptation de connexions natives aux cellules du Patch rapide existant.
 * Sans mutation des chaînes ni du moteur .rack2. Une connexion = un identifiant stable d'index.
 */
export const NATIVE_INPUT = '0100000000000000';
export const NATIVE_OUTPUT = '0200000000000000';

export function rack2QuickPatchRows(chains, connections) {
  const known = new Map(chains.map(chain => [chain.id, chain]));
  const width = (count, format) => Number.isSafeInteger(count) && count > 0 ? count : format === 'stereo' ? 2 : 1;
  const makeSide = (chain, direction) => {
    const size = width(direction === 'input' ? chain.inputCount : chain.outputCount,
      direction === 'input' ? chain.inputFormat : chain.outputFormat);
    const cells = connections.flatMap((edge, index) => {
      const isInput = direction === 'input' && edge.toId === chain.id &&
        (edge.fromId === NATIVE_INPUT || known.has(edge.fromId));
      const isOutput = direction === 'output' && edge.fromId === chain.id &&
        (edge.toId === NATIVE_OUTPUT || known.has(edge.toId));
      if (!isInput && !isOutput) return [];
      const lane = direction === 'input' ? edge.toChannel : edge.fromChannel;
      const external = direction === 'input' ? edge.fromChannel : edge.toChannel;
      const direct = direction === 'input' ? edge.fromId === NATIVE_INPUT : edge.toId === NATIVE_OUTPUT;
      return [{ lane: Number.isSafeInteger(lane) && lane > 0 ? lane : null,
        number: direct ? external : null,
        ...(direct ? {} : { peer: known.get(direction === 'input' ? edge.fromId : edge.toId)?.name || 'Chaîne inconnue', peerLane: external }),
        connectionIds: [String(index)],
      }];
    });
    const occupied = new Set(cells.map(cell => cell.lane));
    for (let lane = 1; lane <= size; lane++) {
      if (!occupied.has(lane)) cells.push({ lane, number: null, connectionIds: [] });
    }
    cells.sort((a, b) => (a.lane ?? Infinity) - (b.lane ?? Infinity));
    return { portId: `native:${chain.id}:${direction}`, width: size,
      externalLayout: false, cells,
      connectionIds: [...new Set(cells.flatMap(cell => cell.connectionIds))] };
  };
  return chains.map(chain => ({
    chain: { chainId: chain.id, name: chain.name, color: chain.color, role: 'insert',
      inputFormat: chain.inputFormat, outputFormat: chain.outputFormat },
    input: makeSide(chain, 'input'), output: makeSide(chain, 'output'),
    sidechains: [], details: [], independent: []
  }));
}
