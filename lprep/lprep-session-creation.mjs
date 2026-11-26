import { dlGroupNumbers } from './lprep-constructor-services.mjs';
import { familyInsertionIndex, orderNewChainsByFamily, roleInsertionIndex, validateFamilyOrder } from './lprep-chain-colors.mjs';
import { machineSampleRates, projectMachines } from './lprep-audio-settings.mjs';
import { chainFormatPortProperties, createAudioGraph, createAudioNode, createAudioPort } from './lprep-audio-graph.mjs';
import { instantiateEnvironmentProfile } from './lprep-environment.mjs';
import { applyPatchProposal, proposeQuickPatch } from './lprep-patch.mjs';
import { chainPresetFormats, preparePresetInsertion } from './lprep-presets.mjs';
import { createChain, createCompensationGroup, createSession, validateProject } from './lprep-project.mjs';
import { validateSessionDraft } from './lprep-session-draft.mjs';
import { ProjectTransaction } from './lprep-transactions.mjs';

const clone = value => structuredClone(value);
function draftColorMetadata(chain) {
  return { ...(chain.automaticColor ? { automaticColor: true } : {}),
    ...(chain.associatedCategory ? { associatedCategory: chain.associatedCategory } : {}) };
}
const diagnostic = (path, code, message, severity = 'error') => ({ path, code, message, severity });

function appendBlankChain(session, draftChain, idFactory) {
  const graph = session.audioGraph;
  const nodeId = idFactory('node'), inputId = idFactory('port'), outputId = idFactory('port');
  const chainId = idFactory('chain');
  graph.nodes.push(createAudioNode({ nodeId, graphId: graph.graphId, type: 'bus', label: draftChain.name }));
  graph.ports.push(createAudioPort({ portId: inputId, nodeId, direction: 'input', role: 'main',
    ...chainFormatPortProperties(draftChain, 'input') }));
  graph.ports.push(createAudioPort({ portId: outputId, nodeId, direction: 'output', role: 'main',
    ...chainFormatPortProperties(draftChain, 'output') }));
  session.chains.push(createChain({ chainId, sessionId: session.sessionId, name: draftChain.name.trim(),
    role: draftChain.role, inputFormat: draftChain.inputFormat, outputFormat: draftChain.outputFormat,
    color: draftChain.color, metadata: draftColorMetadata(draftChain), mainPath: { inputBoundaryPortRef: inputId, outputBoundaryPortRef: outputId,
      connectionRefs: [] } }));
  session.chainOrder.push(chainId);
  return chainId;
}

function applyCompensationGroups(session, created, draft, idFactory) {
  const groups = new Map([...dlGroupNumbers(session.compensationGroups)].map(([id, number]) =>
    [number, session.compensationGroups.find(group => group.compensationGroupId === id)]));
  draft.chains.forEach((draftChain, index) => {
    if (draftChain.dlNumber === null) return;
    let group = groups.get(draftChain.dlNumber);
    if (!group) {
      group = createCompensationGroup({ compensationGroupId: idFactory('compensation-group'),
        sessionId: session.sessionId, name: `DL${draftChain.dlNumber}`,
        metadata: { dlNumber: draftChain.dlNumber } });
      groups.set(draftChain.dlNumber, group);
      session.compensationGroups.push(group);
    }
    const chain = session.chains.find(value => value.chainId === created[index]);
    chain.compensationGroupId = group.compensationGroupId;
    group.memberChainRefs.push(chain.chainId);
  });
}

function appendDraftChains(candidate, sessionId, draft, { presets, idFactory }) {
  const createdChainIds = [];

  for (const [index, draftChain] of draft.chains.entries()) {
    if (!draftChain.presetRef) {
      const current = candidate.sessions.find(value => value.sessionId === sessionId);
      createdChainIds.push(appendBlankChain(current, draftChain, idFactory));
      continue;
    }
    const preset = presets.find(value => value.presetId === draftChain.presetRef.presetId &&
      value.revision === draftChain.presetRef.revision);
    if (preset.structureVersion !== 1) {
      return { status: 'invalid', diagnostics: [diagnostic('chains', 'session-creation.preset-group',
        'Insérez le modèle multi-chaînes depuis le sélecteur de presets du constructeur.')] };
    }
    const formats = chainPresetFormats(preset.structure.chain);
    if (formats.inputFormat !== draftChain.inputFormat || formats.outputFormat !== draftChain.outputFormat) {
      return { status: 'invalid', diagnostics: [diagnostic(`chains.${draftChain.draftChainId}.presetRef`,
        'session-creation.preset-format',
        `Le preset « ${preset.name} » utilise ${formats.inputFormat} → ${formats.outputFormat}, incompatible avec ${draftChain.inputFormat} → ${draftChain.outputFormat}.`)] };
    }
    const inserted = preparePresetInsertion(candidate, sessionId, preset, { idFactory });
    if (inserted.status !== 'prepared') return { status: 'invalid', diagnostics: inserted.diagnostics };
    candidate = inserted.project;
    const insertedSession = candidate.sessions.find(value => value.sessionId === sessionId);
    const chain = insertedSession.chains.find(value => value.chainId === inserted.chainId);
    Object.assign(chain, { name: draftChain.name.trim(), role: draftChain.role, color: draftChain.color });
    if (draftChain.automaticColor) chain.metadata.automaticColor = true;
    else delete chain.metadata.automaticColor;
    Object.assign(chain.metadata, draftColorMetadata(draftChain));
    const node = insertedSession.audioGraph.nodes.find(value =>
      insertedSession.audioGraph.ports.some(port => port.nodeId === value.nodeId &&
        port.portId === chain.mainPath.inputBoundaryPortRef));
    if (node?.type === 'bus') node.label = chain.name;
    createdChainIds.push(chain.chainId);
  }

  return { project:candidate, createdChainIds };
}

export function prepareSessionCreation(project, draft, { profiles = [], presets = [], idFactory,
  baseRevisionId, familyOrder, aliases = [] } = {}) {
  if (typeof idFactory !== 'function') throw new TypeError('Fabrique d’identifiants requise.');
  const machines = projectMachines(project);
  const draftIssues = validateSessionDraft(draft, { machines, profiles, presets })
    .map(issue => ({ ...issue, severity: 'error' }));
  if (draftIssues.length) return { status: 'invalid', diagnostics: draftIssues };
  const profile = profiles.find(value => value.environmentProfileId === draft.environmentProfileId);
  const machine = draft.machineId === null ? null : machines.find(value => value.machineId === draft.machineId);
  const rates = machineSampleRates(machine);
  if (machine && rates.length && !rates.includes(draft.sampleRate)) {
    return { status: 'invalid', diagnostics: [diagnostic('sampleRate', 'session-creation.machine-rate',
      'La fréquence sélectionnée n’est pas déclarée pour la machine cible.')] };
  }

  let candidate = clone(project);
  const sessionId = idFactory('session');
  const environment = instantiateEnvironmentProfile(profile, sessionId);
  const session = createSession({ sessionId, projectId: candidate.projectId, name: draft.name.trim(),
    targetMachineRef: machine, audioGraph: createAudioGraph({ graphId: idFactory('graph'), sessionId,
      sampleRate: draft.sampleRate }), ...environment });
  candidate.sessions.push(session);
  const batch = appendDraftChains(candidate, sessionId, draft, { presets, idFactory });
  if (!batch.project) return batch;
  candidate = batch.project;
  const { createdChainIds } = batch;
  const completed = candidate.sessions.find(value => value.sessionId === sessionId);
  applyCompensationGroups(completed, createdChainIds, draft, idFactory);
  if (draft.manualChainOrder) {
    completed.chainOrder = [...createdChainIds];
  } else if (familyOrder) {
    const byId = new Map(completed.chains.map(chain => [chain.chainId, chain]));
    completed.chainOrder = orderNewChainsByFamily(completed.chainOrder.map(id => byId.get(id)),
      familyOrder, aliases).map(chain => chain.chainId);
  }
  const allocation = proposeQuickPatch(completed);
  if (allocation.status === 'error') {
    return { status: 'error', diagnostics: allocation.issues.length ? allocation.issues :
      [diagnostic('autopatch', 'session-creation.autopatch', 'AUTOPATCH a rencontré une erreur technique.')] };
  }
  if (allocation.status === 'complete' || allocation.status === 'partial') {
    candidate.sessions[candidate.sessions.findIndex(value => value.sessionId === sessionId)] =
      applyPatchProposal(completed, allocation).session;
  }
  const errors = validateProject(candidate).filter(value => value.severity === 'error');
  if (errors.length) return { status: 'invalid', diagnostics: errors };
  const allocationSummary = { status: allocation.status, issues: clone(allocation.issues),
    missingAssignments: clone(allocation.missingAssignments), diff: clone(allocation.diff) };
  return { status: 'prepared', sessionId, createdChainIds, allocation: allocationSummary,
    transaction: new ProjectTransaction({ baseRevisionId, description: `Création de la session ${draft.name.trim()}`,
      apply: () => clone(candidate) }) };
}

export function prepareChainAddition(project, sessionId, draft, { profiles, presets, idFactory,
  baseRevisionId, familyOrder, aliases } = {}) {
  const invalid = (code, message) => ({ status:'invalid', diagnostics:[diagnostic('chains', code, message)] });
  const target = project?.sessions.find(session => session.sessionId === sessionId);
  if (!target) return invalid('chain-addition.target', 'Session cible introuvable.');
  if (!draft.chains.length) return invalid('chain-addition.empty', 'Ajoute au moins une ligne au tableau.');
  const issues = validateSessionDraft(draft, { machines:projectMachines(project), profiles, presets });
  if (issues.length) return { status:'invalid', diagnostics:issues };
  const batch = appendDraftChains(clone(project), sessionId, draft, { presets, idFactory });
  if (!batch.project) return batch;
  const session = batch.project.sessions.find(item => item.sessionId === sessionId);
  const order = validateFamilyOrder(familyOrder);
  const byId = new Map(session.chains.map(chain => [chain.chainId, chain]));
  const previous = new Set(target.chainOrder);
  session.chainOrder = [...target.chainOrder];
  for (const id of batch.createdChainIds) {
    const chain = byId.get(id);
    const existing = session.chainOrder.map(chainId => byId.get(chainId));
    const index = familyInsertionIndex(existing, chain, order, aliases);
    if (index === null) return invalid('chain-addition.family-order',
      `L’ordre manuel existant empêche de placer « ${chain.name} » automatiquement.`);
    session.chainOrder.splice(index ?? roleInsertionIndex(existing, chain.role), 0, id);
  }
  applyCompensationGroups(session, batch.createdChainIds, draft, idFactory);
  const errors = validateProject(batch.project).filter(issue => issue.severity === 'error');
  if (errors.length) return { status:'invalid', diagnostics:errors };
  const rows = session.chainOrder.map(id => {
    const { name, inputFormat, outputFormat, color } = byId.get(id);
    return { name, inputFormat, outputFormat, color, added:!previous.has(id) };
  });
  return { status:'prepared', rows,
    transaction:new ProjectTransaction({ baseRevisionId, description:'Ajout groupé de chaînes',
      apply:() => clone(batch.project) }) };
}
