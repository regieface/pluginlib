import { L_PREP_SCHEMA_VERSION } from './lprep-project.mjs';
import { deserializeProject, serializeProject, LPrepValidationError } from './lprep-serialization.mjs';

const clone = value => structuredClone(value);
const newestFirst = records => [...records].sort((a, b) =>
  b.committedAt.localeCompare(a.committedAt) || b.revisionId.localeCompare(a.revisionId));

// A listing is only an index snapshot, not the canonical revision record.
// A conflicting list entry must never make a changed project look unchanged,
// affect recovery order, or supply false parent/transaction provenance.
function assertRevisionIndexMatches(indexEntry, persisted) {
  const fields = ['integrityHash', 'committedAt', 'parentRevisionId', 'schemaVersion', 'transactionId'];
  const different = fields.filter(field => indexEntry[field] !== persisted[field]);
  if (different.length) {
    throw new RevisionError('Index de révision incompatible avec la révision enregistrée.',
      [{ code: 'revision.index-mismatch', fields: different }]);
  }
}

export function assertRevisionParent(records, projectId, expectedParentRevisionId) {
  const latest = newestFirst(records.filter(record => record.projectId === projectId))[0] ?? null;
  const actualRevisionId = latest?.revisionId ?? null;
  if (actualRevisionId !== expectedParentRevisionId) {
    throw new RevisionConflictError(actualRevisionId, expectedParentRevisionId);
  }
  return latest;
}

export function assertRevisionWritable(canSave) {
  if (canSave && !canSave()) {
    throw new RevisionError('Sauvegarde annulée : le projet actif a changé.', [{ code: 'revision.stale' }]);
  }
}

export class RevisionEngine {
  constructor(store, { hash, idFactory, clock = () => new Date().toISOString(),
    retention = { maxPerProject: 50, recoveryCopies: 3 } } = {}) {
    if (typeof hash !== 'function' || typeof idFactory !== 'function') throw new TypeError('Hash et fabrique d’identifiants requis.');
    this.store = store; this.hash = hash; this.idFactory = idFactory; this.clock = clock; this.retention = retention;
  }
  async save(project, { parentRevisionId = null, transactionId, preserveHistory = false, canSave } = {}) {
    if (project?.schemaVersion > L_PREP_SCHEMA_VERSION) throw new RevisionError('Version future refusée en écriture.', [{ code: 'revision.future-schema' }]);
    const document = serializeProject(project), integrityHash = await this.hash(document);
    // PROJET-SCHÉMA-40: serialization can migrate an older input project.
    // The revision metadata describes the persisted JSON, not the caller's
    // original schema version.
    const persistedSchemaVersion = JSON.parse(document).schemaVersion;
    const latest = assertRevisionParent(await this.store.listComplete(), project.projectId, parentRevisionId);
    // PROJET-PARENT-36: a new child revision is no safer than an unchanged
    // save when its parent is damaged. Validate the actual parent document
    // before begin/commit (and before any possible retention cleanup), even
    // when the newly serialized project has different contents. A missing,
    // corrupt or unreadable parent must never be silently bypassed.
    if (latest) {
      const parent = await this.load(latest.revisionId);
      // PROJET-IDENTITÉ-37: a list entry alone cannot certify parent ownership.
      // The persisted record and its document must still belong to this project.
      if (parent.record.projectId !== project.projectId) {
        throw new RevisionError('La révision parente appartient à un autre projet.',
          [{ code: 'revision.identity-mismatch' }]);
      }
      // PROJET-INDEX-38: do not trust checksum, chronology or lineage from
      // listComplete until it agrees with the record actually read.
      assertRevisionIndexMatches(latest, parent.record);
    }
    assertRevisionWritable(canSave);
    if (latest?.integrityHash === integrityHash) {
      return { ...clone(latest), unchanged: true, prunedRevisionIds: [] };
    }
    const revisionId = this.idFactory('revision');
    const now = this.clock();
    const committedAt = latest && now <= latest.committedAt
      ? new Date(Date.parse(latest.committedAt) + 1).toISOString() : now;
    const record = { revisionId, parentRevisionId, transactionId, committedAt, schemaVersion: persistedSchemaVersion,
      projectId: project.projectId, documentSnapshotRef: { kind: 'embedded-json', document }, integrityHash };
    await this.store.begin(record, { canSave });
    try {
      assertRevisionWritable(canSave);
      await this.store.commit(revisionId, {
        projectId: project.projectId, expectedParentRevisionId: parentRevisionId, canSave
      });
    } catch (error) {
      if (canSave && (error instanceof RevisionConflictError || error.diagnostics?.some(issue => issue.code === 'revision.stale'))) {
        try { await this.store.removePending(revisionId); } catch { /* Écriture interrompue conservée pour diagnostic. */ }
      }
      throw error?.code === 'revision.conflict' ? new RevisionConflictError(error.actualRevisionId, parentRevisionId) : error;
    }
    // The commit has already published a complete revision. Retention is
    // subsequent housekeeping; its failure must not report a failed save,
    // otherwise callers keep an obsolete parent and their next save conflicts.
    let prunedRevisionIds = [], retentionWarning = null;
    try { if (!preserveHistory) prunedRevisionIds = await this.applyRetention(project.projectId, revisionId); }
    catch {
      retentionWarning = { code: 'revision.retention-deferred',
        message: 'Révision enregistrée ; nettoyage des anciennes révisions non terminé.' };
    }
    return { ...clone(record), unchanged: false, prunedRevisionIds, ...(retentionWarning ? { retentionWarning } : {}) };
  }
  async load(revisionId) {
    const record = await this.store.read(revisionId);
    if (!record) throw new RevisionError('Révision complète introuvable.', [{ code: 'revision.missing' }]);
    const document = record.documentSnapshotRef?.document;
    if (typeof document !== 'string' || await this.hash(document) !== record.integrityHash) {
      throw new RevisionError('Révision corrompue.', [{ code: 'revision.integrity' }]);
    }
    // A complete record can carry syntactically invalid or non-migratable JSON
    // even if its stored checksum matches. Classify these *document* failures
    // separately so recovery can skip them, without masking storage errors.
    let project;
    try { project = deserializeProject(document); }
    catch (error) {
      if (!(error instanceof SyntaxError || error instanceof LPrepValidationError)) throw error;
      throw new RevisionError('Document de révision invalide.', [{ code: 'revision.document-invalid' }]);
    }
    // The SHA-256 protects document bytes, not the surrounding record fields.
    // Never associate a valid document with a different project or revision id.
    if (record.revisionId !== revisionId || record.projectId !== project.projectId) {
      throw new RevisionError('Identité de révision incompatible avec le document.',
        [{ code: 'revision.identity-mismatch' }]);
    }
    // Compare with the raw stored JSON, not the migrated project returned by
    // deserializeProject: a valid v1 revision may legitimately load as v2.
    const originalSchemaVersion = JSON.parse(document).schemaVersion;
    if (record.schemaVersion !== originalSchemaVersion) {
      throw new RevisionError('Version du schéma de révision incompatible avec le document.',
        [{ code: 'revision.schema-mismatch' }]);
    }
    return { record: clone(record), project };
  }
  async loadCurrent(revisionId) {
    const loaded = await this.load(revisionId);
    const records = await this.store.listComplete();
    if (!records.some(record => record.revisionId === revisionId && record.projectId === loaded.project.projectId)) {
      throw new RevisionError('Révision complète introuvable.', [{ code: 'revision.missing' }]);
    }
    const latest = assertRevisionParent(records, loaded.project.projectId, revisionId);
    assertRevisionIndexMatches(latest, loaded.record);
    return loaded;
  }
  async recoverLatest(projectId = null) {
    const records = newestFirst((await this.store.listComplete()).filter(record => !projectId || record.projectId === projectId));
    const skippedCorruptRevisions = [];
    for (const record of records) {
      let loaded;
      try {
        loaded = await this.load(record.revisionId);
        // A changed index/list entry is not proof of document corruption:
        // fail instead of silently recovering a different or older project.
        if (loaded.record.projectId !== record.projectId ||
            (projectId !== null && loaded.record.projectId !== projectId)) {
          throw new RevisionError('Index de révision incompatible avec le projet.',
            [{ code: 'revision.identity-mismatch' }]);
        }
        assertRevisionIndexMatches(record, loaded.record);
      }
      catch (error) {
        // Only demonstrated corruption of revision *contents* permits fallback.
        // I/O failures, a vanished record, or an unavailable pending-write scan
        // must never silently select an older project revision.
        const corrupt = error instanceof RevisionError && error.diagnostics?.some(issue =>
          issue.code === 'revision.integrity' || issue.code === 'revision.document-invalid');
        if (!corrupt) throw error;
        skippedCorruptRevisions.push({ revisionId: record.revisionId, diagnostics: clone(error.diagnostics) });
        continue;
      }
      return { ...loaded, skippedCorruptRevisions,
        interruptedWrites: await this.interruptedWrites(projectId) };
    }
    throw new RevisionError('Aucune révision complète valide.', skippedCorruptRevisions);
  }
  async interruptedWrites(projectId = null) {
    if (typeof this.store.listPending !== 'function') return [];
    return (await this.store.listPending()).filter(record => !projectId || record.projectId === projectId).map(clone);
  }
  async cleanupInterrupted({ revisionIds, confirmed = false } = {}) {
    if (!confirmed) throw new RevisionError('Confirmation requise pour nettoyer les écritures interrompues.', [{ code: 'revision.cleanup-confirmation' }]);
    if (!Array.isArray(revisionIds) || typeof this.store.removePending !== 'function') return [];
    const pending = new Set((await this.store.listPending()).map(record => record.revisionId)), removed = [];
    for (const revisionId of revisionIds) if (pending.has(revisionId)) { await this.store.removePending(revisionId); removed.push(revisionId); }
    return removed;
  }
  async applyRetention(projectId, activeRevisionId) {
    const max = this.retention?.maxPerProject;
    if (!Number.isInteger(max) || max < 1 || typeof this.store.removeComplete !== 'function') return [];
    const records = newestFirst((await this.store.listComplete()).filter(record => record.projectId === projectId));
    if (records.length <= max) return [];
    const recoveryCopies = Math.max(1, this.retention.recoveryCopies || 1);
    const protectedIds = new Set([activeRevisionId]);
    let usableCopies = 0;
    // PROJET-COPIES-39: a retention slot is not a recovery copy unless its
    // revision is still readable and consistent with the indexed metadata.
    // Keep demonstrably corrupt entries for diagnosis, and seek older healthy
    // copies before pruning anything. A storage failure or index discrepancy
    // aborts pruning: save() then reports a nonfatal retention warning.
    for (const record of records) {
      if (usableCopies >= recoveryCopies) break;
      try {
        const loaded = await this.load(record.revisionId);
        if (loaded.record.projectId !== projectId) {
          throw new RevisionError('Révision de récupération associée à un autre projet.',
            [{ code: 'revision.identity-mismatch' }]);
        }
        assertRevisionIndexMatches(record, loaded.record);
        protectedIds.add(record.revisionId);
        usableCopies++;
      } catch (error) {
        const corrupt = error instanceof RevisionError && error.diagnostics?.some(issue =>
          issue.code === 'revision.integrity' || issue.code === 'revision.document-invalid');
        if (!corrupt) throw error;
        protectedIds.add(record.revisionId);
      }
    }
    const removable = records.slice(max).filter(record => !protectedIds.has(record.revisionId));
    for (const record of removable) await this.store.removeComplete(record.revisionId);
    return removable.map(record => record.revisionId);
  }
  async listProjects() {
    const latest = new Map();
    for (const record of newestFirst(await this.store.listComplete())) if (!latest.has(record.projectId)) latest.set(record.projectId, record);
    return [...latest.values()].map(clone);
  }
  async listProjectVersions(projectId) {
    return newestFirst((await this.store.listComplete()).filter(record => record.projectId === projectId))
      .map(({ revisionId, committedAt, documentSnapshotRef }) => {
        let name = '';
        try {
          const value = JSON.parse(documentSnapshotRef.document)?.name;
          if (typeof value === 'string') name = value;
        } catch { /* La restauration validera le document complet. */ }
        return { revisionId, committedAt, name };
      });
  }
}

export class RevisionError extends Error {
  constructor(message, diagnostics) { super(message); this.name = 'RevisionError'; this.diagnostics = clone(diagnostics); }
}
export class RevisionConflictError extends RevisionError {
  constructor(actualRevisionId, expectedRevisionId) {
    super('Une révision plus récente existe déjà.', [{ code: 'revision.conflict', actualRevisionId, expectedRevisionId }]);
    this.name = 'RevisionConflictError'; this.actualRevisionId = actualRevisionId; this.expectedRevisionId = expectedRevisionId;
  }
}
