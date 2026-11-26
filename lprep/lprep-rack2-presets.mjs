import { chainFormatPortProperties, validateChainMainPath } from './lprep-audio-graph.mjs';
import { validateChainPreset } from './lprep-presets.mjs';
import { NATIVE_INPUT, NATIVE_OUTPUT } from './lprep-rack2-patch-adapter.mjs';

// Project only standard serial plugin paths onto the already attested Insert
// structure. The AU writer supplies the actual native instances afterwards.
export function projectRack2AUPreset(preset) {
  if (preset?.structureVersion !== 2 || validateChainPreset(preset).some(issue => issue.severity === 'error'))
    throw new Error('Un modèle multi-chaînes JSON valide est requis.');
  const { chains, instances, nodes, ports, connections } = preset.structure;
  if (!instances.length) return { preset, occurrences: [] };
  const indexes = {
    nodes: new Map(nodes.map(node => [node.nodeId, node])),
    ports: new Map(ports.map(port => [port.portId, port])),
    connections: new Map(connections.map(edge => [edge.connectionId, edge]))
  };
  const pluginInstances = new Map(instances.map(instance => [instance.instanceId, instance]));
  const occurrences = [], owned = new Set(), removed = new Set(), projectedNodes = [], projectedPorts = [];
  for (const [chainIndex, chain] of chains.entries()) {
    if (chain.presentationLinks.length || chain.sidechainNodeRef ||
        validateChainMainPath(chain, preset.structure, indexes, pluginInstances, 'chain').some(issue => issue.severity === 'error'))
      throw new Error('Le chemin audio du modèle n’est pas attesté pour l’insertion AU.');
    const input = indexes.ports.get(chain.mainPath.inputBoundaryPortRef);
    const output = indexes.ports.get(chain.mainPath.outputBoundaryPortRef);
    const path = chain.mainPath.connectionRefs.map(id => indexes.connections.get(id));
    const pathPorts = [input, output, ...path.flatMap(edge => [
      indexes.ports.get(edge.sourcePortId), indexes.ports.get(edge.destinationPortId)
    ])];
    const pathNodes = [...new Set(pathPorts.map(port => port.nodeId))];
    const width = chain.inputFormat === 'mono' ? 1 : 2;
    if (pathNodes.some(id => owned.has(id)) ||
        ports.some(port => pathNodes.includes(port.nodeId) && !pathPorts.includes(port)) ||
        (chain.pluginOrder.length && pathPorts.some(port => port.mediaType !== 'audio' || port.role !== 'main' ||
          (port.channelCount != null && port.channelCount !== width))) ||
        path.some(edge => indexes.ports.get(edge.sourcePortId).direction !== 'output' ||
          indexes.ports.get(edge.destinationPortId).direction !== 'input' || edge.gain !== null || edge.polarity !== 'unknown' ||
          !['enabled', 'unknown'].includes(edge.enabledState) ||
          (edge.channelMap !== null && edge.channelMap !== undefined)))
      throw new Error('Le modèle contient un traitement ou un raccordement audio supplémentaire.');
    if (chain.pluginOrder.length && (chain.inputFormat !== chain.outputFormat ||
        !['mono','stereo'].includes(chain.inputFormat) ||
        pathNodes.length !== chain.pluginOrder.length + 2 ||
        indexes.nodes.get(input.nodeId)?.type !== 'bus' || indexes.nodes.get(output.nodeId)?.type !== 'bus' ||
        pathNodes.some(id => id !== input.nodeId && id !== output.nodeId && indexes.nodes.get(id)?.type !== 'plugin-instance')))
      throw new Error('La forme du chemin de plugins n’est pas attestée.');
    if (!chain.pluginOrder.length && (path.length || input.nodeId !== output.nodeId ||
        indexes.nodes.get(input.nodeId)?.type !== 'bus'))
      throw new Error('La chaîne vide contient une structure audio supplémentaire.');
    for (const id of pathNodes) owned.add(id);
    for (const edge of path) removed.add(edge.connectionId);
    for (const id of chain.pluginOrder) {
      const instance = pluginInstances.get(id);
      const variant = instance.variantRef?.fallback;
      const nativeTypeId = variant?.nativeTypeId ?? variant?.pluginTypeId;
      if ((instance.variantRef && (typeof nativeTypeId !== 'string' || !nativeTypeId.startsWith('AudioUnit-'))) ||
          (variant?.hostFormat && variant.hostFormat !== 'AU'))
        throw new Error(`« ${instance.displayName || instance.catalogRef.fallback.name} » : la variante AU du modèle ne peut pas être confirmée.`);
      occurrences.push({ chainIndex, productId: instance.catalogRef.pluginId, nativeTypeId,
        name: instance.displayName || instance.catalogRef.fallback.name || instance.catalogRef.pluginId });
    }
    projectedNodes.push(indexes.nodes.get(input.nodeId));
    projectedPorts.push(input, { ...output, nodeId: input.nodeId });
  }
  if (owned.size !== nodes.length || new Set(chains.flatMap(chain => chain.pluginOrder)).size !== instances.length ||
      occurrences.length !== instances.length)
    throw new Error('Le modèle contient des instances ou éléments audio hors des chemins principaux.');
  return { occurrences, preset: { ...preset, structure: { ...preset.structure,
    instances: [], nodes: projectedNodes, ports: projectedPorts,
    connections: connections.filter(edge => !removed.has(edge.connectionId)),
    chains: chains.map(chain => ({ ...chain, pluginOrder: [],
      mainPath: { ...chain.mainPath, connectionRefs: [] } }))
  } } };
}

export function reviewRack2MultiChainPreset(workspace, preset) {
  if (preset?.structureVersion !== 2 || validateChainPreset(preset).some(issue => issue.severity === 'error'))
    throw new Error('Un modèle multi-chaînes JSON valide est requis.');
  if (workspace.summary.appVersion !== '2026.1.0')
    throw new Error('Version LiveProfessor non attestée pour cet ajout.');
  const { chains, instances, nodes, ports, connections, interfaces } = preset.structure;
  if (instances.length) throw new Error('Ce modèle contient des plugins. Une référence JSON ne fournit pas de donneur AU attesté.');
  if (connections.length > 1) throw new Error('Une seule liaison interne entre Inserts neufs est attestée.');
  const boundaries = new Map(), buses = new Set();
  const portsById = new Map(ports.map(port => [port.portId, port]));
  const nodesById = new Map(nodes.map(node => [node.nodeId, node]));
  for (const [chainIndex, chain] of chains.entries()) {
    if (chain.role !== 'insert' || chain.sidechainNodeRef || chain.pluginOrder.length || chain.presentationLinks.length || chain.mainPath.connectionRefs.length ||
        !['mono/mono', 'stereo/stereo', 'mono/stereo'].includes(`${chain.inputFormat}/${chain.outputFormat}`))
      throw new Error('Seuls les Inserts vides 1→1, 2→2 et 1→2 sont attestés.');
    if (typeof chain.name !== 'string' || chain.name !== chain.name.trim() ||
        !/^#[0-9a-f]{6}$/i.test(chain.color || ''))
      throw new Error('Chaque Insert exige son nom et une couleur native explicite.');
    const input = portsById.get(chain.mainPath.inputBoundaryPortRef);
    const output = portsById.get(chain.mainPath.outputBoundaryPortRef);
    const node = nodesById.get(input.nodeId);
    if (node?.type !== 'bus' || node.instanceRef || node.nodeId !== output.nodeId || buses.has(node.nodeId))
      throw new Error('Structure de chaîne vide incompatible avec le modèle natif attesté.');
    buses.add(node.nodeId);
    for (const [direction, port] of [['input', input], ['output', output]]) {
      const { channelCount, channelLayout } = chainFormatPortProperties(chain, direction);
      if (port.direction !== direction || port.role !== 'main' || port.mediaType !== 'audio' ||
          port.channelCount !== channelCount || port.channelLayout !== channelLayout || boundaries.has(port.portId))
        throw new Error('Ports principaux incompatibles avec les formats explicites.');
      boundaries.set(port.portId, { chainIndex, direction, label: chain.name });
    }
  }
  if (boundaries.size !== ports.length || buses.size !== nodes.length)
    throw new Error('Le modèle contient une structure audio supplémentaire sans équivalent natif attesté.');
  const internalRoutes = connections.map(edge => {
    const from = boundaries.get(edge.sourcePortId), to = boundaries.get(edge.destinationPortId);
    const source = chains[from?.chainIndex], target = chains[to?.chainIndex];
    const lane = Array.isArray(edge.channelMap) && edge.channelMap.length === 1 ? edge.channelMap[0] : null;
    if (from?.direction !== 'output' || to?.direction !== 'input' || from.chainIndex === to.chainIndex ||
        source.inputFormat !== 'mono' || source.outputFormat !== 'mono' ||
        target.inputFormat !== 'stereo' || target.outputFormat !== 'stereo' ||
        edge.routingRole !== 'main' ||
        lane?.sourceChannel !== 1 || lane?.destinationChannel !== 1 ||
        edge.gain !== null || edge.polarity !== 'unknown' || !['enabled', 'unknown'].includes(edge.enabledState))
      throw new Error('Les liaisons internes sont limitées à un lien principal OUT 1 mono → IN 1 stéréo, sans réglage additionnel.');
    return { from: from.label, to: to.label, fromIndex: from.chainIndex, toIndex: to.chainIndex,
      role: edge.routingRole, channelMap: edge.channelMap };
  });
  const options = new Map(['input', 'output'].map(direction => {
    const input = direction === 'input';
    const count = input ? workspace.summary.inputCount : workspace.summary.outputCount;
    const used = new Set(workspace.connections.filter(edge => input ? edge.fromId === NATIVE_INPUT : edge.toId === NATIVE_OUTPUT)
      .map(edge => input ? edge.fromChannel : edge.toChannel));
    const channels = Array.from({ length: count }, (_, index) => index + 1)
      .filter(channel => input || count < 32 || ![31, 32].includes(channel));
    return [direction, channels.map(channelNumber => ({
      resourceId: String(channelNumber), channelNumber, status: used.has(channelNumber) ? 'used' : 'free'
    }))];
  }));
  return {
    interfaces: interfaces.map(face => {
      const boundary = boundaries.get(face.internalPortRef);
      if (!boundary || face.routingRole !== 'main' || (face.direction === 'incoming') !== (boundary.direction === 'input'))
        throw new Error('Le modèle contient une interface externe hors du chemin principal attesté.');
      return { ...boundary, interfaceId: face.interfaceId, lanes: [...face.lanes], options: options.get(boundary.direction) };
    }),
    internalRoutes
  };
}

export function planRack2PresetBindings(review, bindings) {
  if (!(bindings instanceof Map) || bindings.size !== review.interfaces.length)
    throw new Error('Confirmez un choix pour chaque interface externe.');
  const edits = [], occupied = new Set();
  const routes = review.interfaces.map(face => {
    if (!bindings.has(face.interfaceId)) throw new Error('Choix de raccordement manquant.');
    const selected = bindings.get(face.interfaceId);
    if (selected === null) return null;
    if (!face.lanes.length || !Array.isArray(selected) || selected.length !== face.lanes.length)
      throw new Error(`Choix incompatible pour « ${face.label} ».`);
    return face.lanes.map((lane, index) => {
      const resource = face.options.find(option => option.resourceId === selected[index]);
      const key = `${face.chainIndex}/${face.direction}/${lane}`;
      if (!resource || occupied.has(key))
        throw new Error(`E/S indisponible ou plusieurs raccordements choisis pour la même voie de « ${face.label} ».`);
      occupied.add(key);
      const channel = resource.channelNumber;
      edits.push({ chainIndex: face.chainIndex, direction: face.direction, lane, channel });
      return { lane, channel };
    });
  });
  if (review.internalRoutes.some(link => edits.some(edit =>
    edit.chainIndex === link.fromIndex || edit.chainIndex === link.toIndex)))
    throw new Error('La liaison interne attestée exige que ses deux Inserts restent sans raccordement externe.');
  return { edits, routes };
}
