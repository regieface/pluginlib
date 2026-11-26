import { createStableId, isStableId } from './lprep-identifiers.mjs';
import { hasUnresolvedVariant, validateProject } from './lprep-project.mjs';
import { ProjectTransaction } from './lprep-transactions.mjs';
import { virtualChannelRefs } from './lprep-patch.mjs';
import { editPatch, virtualPatchOptions } from './lprep-patch-edit.mjs';
import { MAIN_AUDIO_FORMATS, legacyChainFormats } from './lprep-audio-graph.mjs';

const clone = value => structuredClone(value);
const err = (path, code, message, severity = 'error') => ({ severity, path, code, message });
const FORBIDDEN_KEYS = new Set(['opaqueStateRefs', 'hostBindingRef', 'externalResourceRef', 'externalResourceRefs',
  'installationRef', 'machineId', 'license', 'patchAssignments', 'reservations', 'musicRouting',
  'temporaryReplacements', 'originAssignmentId', 'artifactRef', 'rack2Ref', 'sessionId', 'graphId']);

function forbiddenData(value, path = 'preset', issues = []) {
  if (!value || typeof value !== 'object') return issues;
  for (const [key, child] of Object.entries(value)) {
    const at = `${path}.${key}`;
    if (FORBIDDEN_KEYS.has(key)) issues.push(err(at, 'preset.forbidden-field', `Champ interdit dans un preset : ${key}`));
    if (key === 'extensions' && child && Object.keys(child).length) issues.push(err(at, 'preset.extensions', 'Les extensions opaques sont interdites dans un preset.'));
    forbiddenData(child, at, issues);
  }
  return issues;
}

function pinnedVariant(ref) {
  return ref && isStableId(ref.variantId) && ((Number.isInteger(ref.revision) && ref.revision > 0) || isStableId(ref.revision)) && ref.fallback;
}

export function chainPresetFormats(chain) {
  return chain?.audioFormat === undefined ? chain : legacyChainFormats(chain.audioFormat);
}

export function validateChainPreset(preset, { path = 'preset' } = {}) {
  const issues = forbiddenData(preset, path);
  if (!isStableId(preset?.presetId)) issues.push(err(`${path}.presetId`, 'preset.id', 'Identifiant de preset requis.'));
  if (!Number.isInteger(preset?.revision) || preset.revision < 1) issues.push(err(`${path}.revision`, 'preset.revision', 'Révision positive requise.'));
  if (typeof preset?.name !== 'string' || !preset.name.trim()) issues.push(err(`${path}.name`, 'preset.name', 'Nom requis.'));
  if (![1, 2].includes(preset?.structureVersion)) issues.push(err(`${path}.structureVersion`, 'preset.structure-version', 'Version de structure inconnue.'));
  if (!['draft', 'valid'].includes(preset?.validationStatus)) issues.push(err(`${path}.validationStatus`, 'preset.validation-status', 'Statut invalide.'));
  const structure = preset?.structure;
  if (!structure || typeof structure !== 'object') return [...issues, err(`${path}.structure`, 'preset.structure', 'Structure requise.')];
  for (const field of ['instances', 'nodes', 'ports', 'connections', 'interfaces']) {
    if (!Array.isArray(structure[field]) || structure[field].some(item => !item || typeof item !== 'object')) {
      issues.push(err(`${path}.structure.${field}`, 'preset.structure', 'Liste d’objets requise.'));
    }
  }
  if (issues.some(issue => issue.code === 'preset.structure')) return issues;
  const instances = new Map(), nodes = new Map(), ports = new Map(), connections = new Map();
  for (const [index, instance] of structure.instances.entries()) {
    if (!isStableId(instance?.instanceId) || instances.has(instance.instanceId)) issues.push(err(`${path}.structure.instances[${index}]`, 'preset.instance-id', 'Identifiant local unique requis.'));
    instances.set(instance?.instanceId, instance);
    if (!isStableId(instance?.catalogRef?.pluginId) || !instance.catalogRef.fallback) issues.push(err(`${path}.structure.instances[${index}].catalogRef`, 'preset.catalog-ref', 'Référence catalogue avec fallback requise.'));
    if (!hasUnresolvedVariant(instance) && !pinnedVariant(instance?.variantRef)) issues.push(err(`${path}.structure.instances[${index}].variantRef`, 'preset.variant-ref', 'Variante épinglée avec fallback requise.'));
  }
  for (const [index, node] of structure.nodes.entries()) {
    if (!isStableId(node?.nodeId) || nodes.has(node.nodeId)) issues.push(err(`${path}.structure.nodes[${index}]`, 'preset.node-id', 'Identifiant local unique requis.'));
    nodes.set(node?.nodeId, node);
    if (node.type === 'plugin-instance' && !instances.has(node.instanceRef)) issues.push(err(`${path}.structure.nodes[${index}].instanceRef`, 'preset.node-instance', 'Instance locale introuvable.'));
  }
  for (const [index, port] of structure.ports.entries()) {
    if (!isStableId(port?.portId) || ports.has(port.portId)) issues.push(err(`${path}.structure.ports[${index}]`, 'preset.port-id', 'Identifiant local unique requis.'));
    ports.set(port?.portId, port);
    if (!nodes.has(port?.nodeId)) issues.push(err(`${path}.structure.ports[${index}].nodeId`, 'preset.port-node', 'Nœud local introuvable.'));
  }
  for (const [index, connection] of structure.connections.entries()) {
    if (!isStableId(connection?.connectionId) || connections.has(connection.connectionId)) issues.push(err(`${path}.structure.connections[${index}]`, 'preset.connection-id', 'Identifiant local unique requis.'));
    connections.set(connection?.connectionId, connection);
    if (!ports.has(connection?.sourcePortId) || !ports.has(connection?.destinationPortId)) issues.push(err(`${path}.structure.connections[${index}]`, 'preset.connection-port', 'Port interne introuvable.'));
  }
  const multi = preset.structureVersion === 2;
  const chains = multi ? structure.chains : [structure.chain];
  if (!Array.isArray(chains) || (multi && chains.length < 2)) {
    return [...issues, err(`${path}.structure.chains`, 'preset.chains', 'Au moins deux chaînes sont requises.')];
  }
  const chainIds = new Set();
  for (const [index, chain] of chains.entries()) {
    const chainPath = multi ? `${path}.structure.chains[${index}]` : `${path}.structure.chain`;
    if (multi && (!isStableId(chain?.chainId) || chainIds.has(chain.chainId))) {
      issues.push(err(chainPath, 'preset.chain-id', 'Identifiant local de chaîne unique requis.'));
    }
    chainIds.add(chain?.chainId);
    const formats = chainPresetFormats(chain);
    if (!MAIN_AUDIO_FORMATS.has(formats?.inputFormat) || !MAIN_AUDIO_FORMATS.has(formats?.outputFormat)) {
      issues.push(err(`${chainPath}`, 'preset.chain-formats', 'Formats principaux Mono ou Stéréo requis.'));
    }
    if (chain?.sidechainNodeRef !== undefined) {
      const scPorts = [...ports.values()].filter(port => port.nodeId === chain.sidechainNodeRef);
      if (nodes.get(chain.sidechainNodeRef)?.type !== 'bus' || !scPorts.length ||
        scPorts.some(port => port.direction !== 'input' || port.role !== 'sidechain' || port.channelCount !== 1)) {
        issues.push(err(`${chainPath}.sidechainNodeRef`, 'preset.sidechain-node', 'Bus SC local invalide.'));
      }
    }
    if (!chain || !Array.isArray(chain.pluginOrder) || chain.pluginOrder.some(id => !instances.has(id))) issues.push(err(`${chainPath}.pluginOrder`, 'preset.plugin-order', 'Ordre local invalide.'));
    if (!Array.isArray(chain?.presentationLinks) || chain.presentationLinks.some(id => !instances.has(id))) issues.push(err(`${chainPath}.presentationLinks`, 'preset.presentation-links', 'Lien de présentation local invalide.'));
    if (!ports.has(chain?.mainPath?.inputBoundaryPortRef) || !ports.has(chain?.mainPath?.outputBoundaryPortRef) ||
        !Array.isArray(chain?.mainPath?.connectionRefs) || chain.mainPath.connectionRefs.some(id => !connections.has(id))) issues.push(err(`${chainPath}.mainPath`, 'preset.main-path', 'Chemin principal invalide.'));
  }
  const interfaceIds = new Set();
  for (const [index, face] of structure.interfaces.entries()) {
    if (!isStableId(face?.interfaceId) || interfaceIds.has(face.interfaceId) || !ports.has(face?.internalPortRef) || !['incoming', 'outgoing'].includes(face?.direction) || face.resolutionStatus !== 'unresolved') issues.push(err(`${path}.structure.interfaces[${index}]`, 'preset.interface', 'Interface structurelle invalide.'));
    interfaceIds.add(face.interfaceId);
    if (multi && (!Array.isArray(face.lanes) || new Set(face.lanes).size !== face.lanes.length ||
      face.lanes.some(lane => !Number.isInteger(lane) || lane < 1 || lane > (ports.get(face.internalPortRef)?.channelCount || 0)))) {
      issues.push(err(`${path}.structure.interfaces[${index}]`, 'preset.interface-lanes', 'Voies d’interface invalides.'));
    }
  }
  return issues;
}

const sanitizeNode = node => ({ nodeId: node.nodeId, type: node.type, label: node.label || '', instanceRef: node.instanceRef || null,
  metadata: {}, extensions: {} });
const sanitizePort = port => ({ portId: port.portId, nodeId: port.nodeId, direction: port.direction, role: port.role,
  mediaType: port.mediaType, channelLayout: port.channelLayout, channelCount: port.channelCount, label: port.label || '',
  required: Boolean(port.required), fanInPolicy: port.fanInPolicy, extensions: {} });
const sanitizeConnection = connection => ({ connectionId: connection.connectionId, sourcePortId: connection.sourcePortId,
  destinationPortId: connection.destinationPortId, channelMap: clone(connection.channelMap), routingRole: connection.routingRole,
  gain: clone(connection.gain), polarity: connection.polarity, enabledState: connection.enabledState, provenance: null, extensions: {} });

export function createChainPresetFromSession(session, chainId, options = {}) {
  return capturePreset(session, [chainId], { ...options, multi: false });
}

export function createMultiChainPresetFromSession(session, chainIds, options = {}) {
  const selected = new Set(chainIds);
  const ordered = session?.chainOrder.filter(id => selected.has(id)) || [];
  if (selected.size < 2 || ordered.length !== selected.size) {
    return { status: 'invalid', diagnostics: [err('chainIds', 'preset.chains', 'Sélectionnez au moins deux chaînes de la session.')] };
  }
  return capturePreset(session, ordered, { ...options, multi: true });
}

function localInterfaceLanes(session, connection, local, peer, peerNode, outgoing) {
  const localChannel = outgoing ? 'sourceChannel' : 'destinationChannel';
  if (connection.channelMap?.length) {
    return [...new Set(connection.channelMap.map(pair => pair[localChannel]))].sort((a, b) => a - b);
  }
  if (local.channelCount === 1 && peer?.channelCount === 1) return [1];
  // AutoPatch records a full-width link without a channelMap. Recover only the
  // local lanes from a matching assignment, without retaining its resource IDs.
  const direction = outgoing ? 'output' : 'input';
  const assignment = session.patchAssignments?.find(item => item.assignmentId === connection.originAssignmentId);
  const mapped = virtualChannelRefs(peerNode, session.sessionId, direction);
  if (assignment?.direction !== direction || assignment.targetPortRefs.length !== 1 ||
    assignment.targetPortRefs[0] !== local.portId || assignment.connectionRefs.length !== 1 ||
    assignment.connectionRefs[0] !== connection.connectionId || local.channelCount !== peer?.channelCount ||
    mapped.length !== local.channelCount || assignment.resourceRefs.length !== mapped.length ||
    mapped.some(({ lane, number }, index) => lane !== index + 1 ||
      assignment.resourceRefs[index] !== `${session.sessionId}/virtual-${direction}:${number}`)) return [];
  return mapped.map(({ lane }) => lane);
}

function capturePreset(session, chainIds, { presetId = createStableId('preset'), revision = 1,
  name, description = '', includePresentationInstanceIds = [], includeNodeIds = [],
  multi, categoryForChain = chain => chain.metadata?.associatedCategory } = {}) {
  const chains = chainIds.map(id => session?.chains?.find(chain => chain.chainId === id));
  if (chains.some(chain => !chain)) return { status: 'error', diagnostics: [err('chainId', 'preset.chain-missing', 'Chaîne introuvable.')] };
  const memberIds = new Set([...chains.flatMap(chain => multi ? [...chain.pluginOrder, ...chain.presentationLinks] : chain.pluginOrder),
    ...includePresentationInstanceIds]);
  const instances = session.pluginInstances.filter(value => memberIds.has(value.instanceId)).map(value => ({
    instanceId: value.instanceId, catalogRef: clone(value.catalogRef), variantRef: clone(value.variantRef),
    displayName: value.displayName || '', resolutionStatus: value.resolutionStatus, metadata: {}, extensions: {}
  }));
  const nodeIds = new Set(session.audioGraph.nodes.filter(value =>
    value.type === 'plugin-instance' ? memberIds.has(value.instanceRef) : includeNodeIds.includes(value.nodeId)).map(value => value.nodeId));
  const { audioGraph } = session;
  const graphPorts = new Map(audioGraph.ports.map(port => [port.portId, port]));
  const graphNodes = new Map(audioGraph.nodes.map(node => [node.nodeId, node]));
  const pathEdges = new Map(audioGraph.connections.map(edge => [edge.connectionId, edge]));
  for (const chain of chains) {
    const localPorts = [chain.mainPath.inputBoundaryPortRef, chain.mainPath.outputBoundaryPortRef];
    if (multi) for (const id of chain.mainPath.connectionRefs) {
      const edge = pathEdges.get(id);
      localPorts.push(edge.sourcePortId, edge.destinationPortId);
    }
    for (const portId of localPorts) {
      const nodeId = graphPorts.get(portId)?.nodeId;
      if (nodeId) nodeIds.add(nodeId);
    }
    if (chain.sidechainNodeRef) nodeIds.add(chain.sidechainNodeRef);
  }
  const nodes = session.audioGraph.nodes.filter(value => nodeIds.has(value.nodeId)).map(sanitizeNode);
  const ports = session.audioGraph.ports.filter(value => nodeIds.has(value.nodeId)).map(sanitizePort);
  const portIds = new Set(ports.map(value => value.portId));
  const internal = [], interfaces = [], diagnostics = [];
  for (const connection of session.audioGraph.connections) {
    const sourceInside = portIds.has(connection.sourcePortId), destinationInside = portIds.has(connection.destinationPortId);
    if (sourceInside && destinationInside) internal.push(sanitizeConnection(connection));
    else if (sourceInside !== destinationInside) {
      const internalPortRef = sourceInside ? connection.sourcePortId : connection.destinationPortId;
      const local = graphPorts.get(internalPortRef);
      const peer = graphPorts.get(sourceInside ? connection.destinationPortId : connection.sourcePortId);
      const lanes = multi ? localInterfaceLanes(session, connection, local, peer, graphNodes.get(peer?.nodeId), sourceInside) : [];
      interfaces.push({ interfaceId: `interface:${interfaces.length + 1}`, internalPortRef,
        direction: sourceInside ? 'outgoing' : 'incoming', routingRole: connection.routingRole,
        channelMap: clone(connection.channelMap), resolutionStatus: 'unresolved', label: connection.routingRole, ...(multi ? { lanes } : {}) });
      if (connection.routingRole === 'sidechain') diagnostics.push(err(`connection:${connection.connectionId}`,
        'preset.external-sidechain', 'Sidechain externe conservé comme interface non résolue.', 'warning'));
    }
  }
  if (multi) for (const chain of chains) {
    for (const face of chain.interfaces || []) {
      if (!portIds.has(face.internalPortRef) || face.resolutionStatus !== 'unresolved') continue;
      interfaces.push({ interfaceId: `interface:${interfaces.length + 1}`,
        internalPortRef: face.internalPortRef, direction: face.direction, routingRole: face.routingRole,
        channelMap: clone(face.channelMap), resolutionStatus: 'unresolved', label: face.label,
        lanes: [...(face.lanes || [])] });
    }
  }
  const capturedChains = chains.map(chain => {
    const { inputFormat, outputFormat } = chainPresetFormats(chain);
    const category = multi ? categoryForChain(chain) : null;
    return { ...(multi ? { chainId: chain.chainId, ...(category ? { associatedCategory: category } : {}) } : {}),
      name: chain.name, role: chain.role, inputFormat, outputFormat, color: chain.color,
      ...(chain.sidechainNodeRef ? { sidechainNodeRef: chain.sidechainNodeRef } : {}),
      allocationEligibility: chain.allocationEligibility, pluginOrder: [...chain.pluginOrder],
      mainPath: clone(chain.mainPath), presentationLinks: chain.presentationLinks.filter(id => memberIds.has(id)) };
  });
  const structure = { ...(multi ? { chains: capturedChains } : { chain: capturedChains[0] }),
    instances, nodes, ports, connections: internal, interfaces };
  const preset = { presetId, revision, name: name || chains.map(chain => chain.name).join(' / '), description,
    structureVersion: multi ? 2 : 1, structure, metadata: multi ? {} : { sourceChainName: chains[0].name },
    validationStatus: 'valid' };
  const validation = validateChainPreset(preset);
  if (validation.some(value => value.severity === 'error')) return { status: 'invalid', diagnostics: [...diagnostics, ...validation] };
  return { status: 'created', preset, diagnostics };
}

function presetPortOwners(structure) {
  const ports = new Map(structure.ports.map(port => [port.portId, port]));
  const connections = new Map(structure.connections.map(edge => [edge.connectionId, edge]));
  const nodeOwners = new Map();
  const own = (nodeId, chain) => {
    if (!nodeId) return;
    if (!nodeOwners.has(nodeId)) nodeOwners.set(nodeId, []);
    const owners = nodeOwners.get(nodeId);
    if (!owners.includes(chain)) owners.push(chain);
  };
  for (const chain of structure.chains) {
    own(chain.sidechainNodeRef, chain);
    for (const ref of [chain.mainPath.inputBoundaryPortRef, chain.mainPath.outputBoundaryPortRef]) {
      own(ports.get(ref).nodeId, chain);
    }
    for (const ref of chain.mainPath.connectionRefs) {
      const edge = connections.get(ref);
      own(ports.get(edge.sourcePortId).nodeId, chain);
      own(ports.get(edge.destinationPortId).nodeId, chain);
    }
    for (const node of structure.nodes) {
      if (node.instanceRef && chain.presentationLinks.includes(node.instanceRef)) own(node.nodeId, chain);
    }
  }
  return { ports, nodeOwners };
}

function presetInterfaces(preset, indexes = presetPortOwners(preset.structure)) {
  const { ports, nodeOwners } = indexes;
  return preset.structure.interfaces.map(face => {
    const port = ports.get(face.internalPortRef);
    const incoming = face.direction === 'incoming';
    const virtualDirection = incoming ? 'input' : 'output';
    const boundaryMatch = chain => incoming ? chain.mainPath.inputBoundaryPortRef === port.portId :
      chain.mainPath.outputBoundaryPortRef === port.portId;
    const owners = nodeOwners.get(port.nodeId) || [];
    const targets = owners.filter(chain =>
      (face.routingRole === 'main' && boundaryMatch(chain)) ||
      (incoming && face.routingRole === 'sidechain' && chain.sidechainNodeRef === port.nodeId));
    const chain = targets[0] ?? owners[0] ?? preset.structure.chains[0];
    const compatible = targets.length === 1 && port.mediaType === 'audio' && port.direction === virtualDirection;
    return { face, chain, port, virtualDirection, compatible,
      direction: face.routingRole === 'sidechain' ? 'sidechain' : virtualDirection };
  });
}

export function reviewMultiChainPreset(session, preset) {
  const indexes = presetPortOwners(preset.structure);
  const options = new Map(['input', 'output'].map(direction => [direction,
    virtualPatchOptions(session, direction).filter(resource => ['free', 'used'].includes(resource.status))]));
  const labelPort = port => {
    const node = preset.structure.nodes.find(item => item.nodeId === port.nodeId);
    const names = indexes.nodeOwners.get(port.nodeId)?.map(chain => chain.name) || [];
    const parts = [...new Set([...names, node?.label, port.label].filter(Boolean))];
    return parts.join(' · ') || (port.direction === 'input' ? 'Entrée' : 'Sortie');
  };
  return {
    interfaces: presetInterfaces(preset, indexes).map(({ face, port, direction, virtualDirection, compatible }) => ({
      interfaceId: face.interfaceId, label: labelPort(port), direction, role: face.routingRole,
      lanes: compatible ? face.lanes : [], options: compatible ? options.get(virtualDirection) : []
    })),
    internalRoutes: preset.structure.connections.map(edge => ({ from: labelPort(indexes.ports.get(edge.sourcePortId)),
      to: labelPort(indexes.ports.get(edge.destinationPortId)), role: edge.routingRole, channelMap: clone(edge.channelMap) }))
  };
}

function applyPresetBindings(session, interfaces, bindings, ids, idFactory) {
  if (!(bindings instanceof Map) || bindings.size !== interfaces.length) {
    throw new Error('Confirmez un choix pour chaque interface externe.');
  }
  return interfaces.map(({ face, chain, port, direction, virtualDirection, compatible }) => {
    if (!bindings.has(face.interfaceId)) throw new Error('Choix de raccordement manquant.');
    const selected = bindings.get(face.interfaceId);
    if (selected === null) return null;
    if (!compatible || !face.lanes.length || !Array.isArray(selected) || selected.length !== face.lanes.length) {
      throw new Error(`Raccordement incompatible pour « ${chain.name} ».`);
    }
    const target = session.chains.find(item => item.chainId === ids.get(chain.chainId));
    const portId = ids.get(port.portId);
    const targetPort = session.audioGraph.ports.find(item => item.portId === portId);
    const resources = selected.map((id, index) => {
      const resource = virtualPatchOptions(session, virtualDirection).find(item => item.resourceId === id);
      if (!resource || !['free', 'used'].includes(resource.status)) {
        throw new Error(`Ressource indisponible ou incompatible pour « ${chain.name} ».`);
      }
      editPatch(session, target, { direction, portId, lane: face.lanes[index] }, { kind: 'virtual', id }, idFactory);
      // A model carries its own policy. Validate the completed graph with that policy.
      targetPort.fanInPolicy = port.fanInPolicy;
      return { lane: face.lanes[index], channel: resource.channelNumber };
    });
    target.interfaces = target.interfaces.filter(item => item.interfaceId !== ids.get(face.interfaceId));
    return resources;
  });
}

export function preparePresetInsertion(project, sessionId, preset, { idFactory = kind => createStableId(kind),
  compensationGroupId = null, bindings } = {}) {
  const diagnostics = validateChainPreset(preset);
  if (diagnostics.some(value => value.severity === 'error')) return { status: 'invalid', diagnostics };
  const candidate = clone(project), session = candidate.sessions.find(value => value.sessionId === sessionId);
  if (!session) return { status: 'invalid', diagnostics: [err('sessionId', 'preset.target-session', 'Session cible introuvable.')] };
  if (compensationGroupId && !session.compensationGroups.some(value => value.compensationGroupId === compensationGroupId)) {
    return { status: 'invalid', diagnostics: [err('compensationGroupId', 'preset.compensation-group', 'Groupe cible introuvable.')] };
  }
  const ids = new Map(), used = new Set();
  const existingInterfaces = new Set(candidate.sessions.flatMap(item =>
    item.chains.flatMap(chain => (chain.interfaces || []).map(face => face.interfaceId))));
  const freshId = (kind, oldId) => {
    const id = idFactory(kind, oldId);
    if (!isStableId(id) || used.has(id) || existingInterfaces.has(id)) throw new Error(`Collision d’identifiant : ${id}`);
    used.add(id);
    return id;
  };
  const assign = (kind, oldId) => {
    if (ids.has(oldId)) throw new Error(`Identifiant local dupliqué : ${oldId}`);
    ids.set(oldId, freshId(kind, oldId));
    return ids.get(oldId);
  };
  try {
    const structure = preset.structure;
    structure.instances.forEach(value => assign('instance', value.instanceId));
    structure.nodes.forEach(value => assign('node', value.nodeId));
    structure.ports.forEach(value => assign('port', value.portId));
    structure.connections.forEach(value => assign('connection', value.connectionId));
    const multi = preset.structureVersion === 2;
    const sourceChains = multi ? structure.chains : [structure.chain];
    const interfaces = multi ? presetInterfaces(preset) : [];
    if (multi) interfaces.forEach(({ face }) => assign('interface', face.interfaceId));
    const chainIds = sourceChains.map(chain => assign('chain', multi ? chain.chainId : `chain:${preset.presetId}`));
    const instances = structure.instances.map(value => ({ ...clone(value), instanceId: ids.get(value.instanceId), sessionId,
      opaqueStateRefs: [], midiProfileRef: null }));
    const nodes = structure.nodes.map(value => ({ ...clone(value), nodeId: ids.get(value.nodeId), graphId: session.audioGraph.graphId,
      instanceRef: value.instanceRef ? ids.get(value.instanceRef) : null, externalResourceRef: null, externalResourceRefs: [], hostBindingRef: null }));
    const ports = structure.ports.map(value => ({ ...clone(value), portId: ids.get(value.portId), nodeId: ids.get(value.nodeId), hostBindingRef: null }));
    const connections = structure.connections.map(value => ({ ...clone(value), connectionId: ids.get(value.connectionId),
      graphId: session.audioGraph.graphId, sourcePortId: ids.get(value.sourcePortId), destinationPortId: ids.get(value.destinationPortId),
      originAssignmentId: null, hostBindingRef: null }));
    const chains = sourceChains.map((source, index) => {
      const formats = chainPresetFormats(source);
      const faces = multi ? interfaces.filter(item => item.chain === source).map(item => item.face) : structure.interfaces;
      return { chainId: chainIds[index], sessionId, name: source.name, role: source.role,
        ...(source.sidechainNodeRef ? { sidechainNodeRef: ids.get(source.sidechainNodeRef) } : {}),
        inputFormat: formats.inputFormat, outputFormat: formats.outputFormat,
        color: source.color, compensationGroupId,
        pluginOrder: source.pluginOrder.map(id => ids.get(id)),
        mainPath: { inputBoundaryPortRef: ids.get(source.mainPath.inputBoundaryPortRef),
          outputBoundaryPortRef: ids.get(source.mainPath.outputBoundaryPortRef),
          connectionRefs: source.mainPath.connectionRefs.map(id => ids.get(id)) },
        presentationLinks: source.presentationLinks.map(id => ids.get(id)),
        interfaces: faces.map(face => ({ ...clone(face), ...(multi ? { interfaceId: ids.get(face.interfaceId) } : {}), internalPortRef: ids.get(face.internalPortRef) })),
        allocationEligibility: source.allocationEligibility,
        metadata: { presetRef: { presetId: preset.presetId, revision: preset.revision },
          ...(source.associatedCategory ? { associatedCategory: source.associatedCategory } : {}) }, extensions: {} };
    });
    session.pluginInstances.push(...instances); session.audioGraph.nodes.push(...nodes); session.audioGraph.ports.push(...ports);
    session.audioGraph.connections.push(...connections); session.chains.push(...chains); session.chainOrder.push(...chainIds);
    const routes = multi ? applyPresetBindings(session, interfaces, bindings, ids, freshId) : [];
    const errors = validateProject(candidate).filter(value => value.severity === 'error');
    if (errors.length) return { status: 'invalid', diagnostics: errors };
    return { status: 'prepared', project: candidate, sessionId, chainId: chainIds[0], chainIds, routes, createdIds: [...used], diagnostics: [] };
  } catch (cause) { return { status: 'invalid', diagnostics: [err('preset', 'preset.insertion', cause.message)] }; }
}

export function createPresetInsertionTransaction(project, sessionId, preset, { baseRevisionId, transactionId,
  idFactory, compensationGroupId = null, bindings } = {}) {
  const prepared = preparePresetInsertion(project, sessionId, preset, { idFactory, compensationGroupId, bindings });
  if (prepared.status !== 'prepared') return prepared;
  const snapshot = clone(prepared.project);
  return { status: 'prepared', insertion: prepared, transaction: new ProjectTransaction({ transactionId,
    baseRevisionId, description: `Insertion du preset ${preset.name}`, apply: () => clone(snapshot) }) };
}

export class MemoryPresetStore {
  constructor() { this.records = new Map(); }
  save(preset) { const issues = validateChainPreset(preset); if (issues.some(value => value.severity === 'error')) return { status: 'invalid', diagnostics: issues };
    const key = `${preset.presetId}@${preset.revision}`; if (this.records.has(key)) return { status: 'conflict', diagnostics: [err(key, 'preset.revision-exists', 'Cette révision existe déjà.')] };
    this.records.set(key, clone(preset)); return { status: 'saved', key }; }
  load(presetId, revision) { const value = this.records.get(`${presetId}@${revision}`); return value ? clone(value) : null; }
  list() { return [...this.records.values()].map(clone); }
}

// One key per revision keeps independent saves from replacing the entire list.
const PRESET_STORAGE_PREFIX = 'lprep.chain-preset.v1:';

export class LocalChainPresetStore {
  constructor(storage) { this.storage = storage; }

  save(preset) {
    try {
      const serialized = JSON.stringify(preset);
      const diagnostics = validateChainPreset(JSON.parse(serialized));
      if (diagnostics.some(issue => issue.severity === 'error')) return { status: 'invalid', diagnostics };
      const recordId = `${preset.presetId}@${preset.revision}`;
      const key = PRESET_STORAGE_PREFIX + recordId;
      if (this.storage.getItem(key) !== null) {
        return { status: 'conflict', diagnostics: [err(recordId, 'preset.revision-exists', 'Cette révision existe déjà.')] };
      }
      this.storage.setItem(key, serialized);
      return { status: 'saved', key: recordId };
    } catch {
      return { status: 'error', diagnostics: [err('preset', 'preset.storage', 'Impossible d’enregistrer le preset dans le stockage local.')] };
    }
  }

  #read(key) {
    try {
      const preset = JSON.parse(this.storage.getItem(key));
      if (key !== PRESET_STORAGE_PREFIX + `${preset?.presetId}@${preset?.revision}`) return null;
      return validateChainPreset(preset).some(issue => issue.severity === 'error') ? null : preset;
    } catch {
      return null;
    }
  }

  load(presetId, revision) {
    return this.#read(PRESET_STORAGE_PREFIX + `${presetId}@${revision}`);
  }

  list() {
    const presets = [];
    try {
      for (let index = 0; index < this.storage.length; index += 1) {
        const key = this.storage.key(index);
        if (!key?.startsWith(PRESET_STORAGE_PREFIX)) continue;
        const preset = this.#read(key);
        if (preset) presets.push(preset);
      }
    } catch { /* Le stockage local peut être indisponible. */ }
    return presets;
  }
}
