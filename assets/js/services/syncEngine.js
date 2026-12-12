/**
 * Change-set cloud sync engine (cloud save sync, Stage 2; on only behind `tos_sync_v2`).
 *
 * The save is split into parts (saveParts.js), each with the cloud revision that last wrote
 * it. Local edits are found by diffing the local save against the expected values (the cloud
 * value last seen, overlaid by unsent change sets), queued as change sets in a durable outbox
 * (syncStore.js), and pushed one at a time with tos_apply_change_set, which applies a set only
 * if every part is still at its base revision.
 *
 * Rules (see docs/superpowers/plans/2026-12-12-cloud-save-sync-redesign.md, Stage 2):
 * - Every read-modify-write of the sync record happens inside runExclusiveSync (the cross-tab
 *   Web Lock) and re-reads the record first, because every tab shares it.
 * - The engine writes local storage only through writeSnapshotLocally (events suppressed).
 * - Page-scoped revisions: a change set's base revisions come from the revisions this page
 *   loaded with, so a stale page can never overwrite a part changed since.
 * - A conflict whose cloud value equals ours is rebased (at most 3 times); any other is a
 *   collision: back the local save up on the server, and only then take the cloud. If the
 *   backup fails the outbox stays as it is.
 * - A pull never overwrites a part the outbox touches; the flush turns it into a conflict.
 */
import { runExclusiveSync } from './syncLock.js';
import { buildLocalSnapshot, writeSnapshotLocally, canonicalJSON } from './saveSnapshot.js';
import {
  snapshotToParts,
  partsToSnapshot,
  partsEqual,
  diffParts,
  isSendablePartKey,
  keepLocalCovers
} from './saveParts.js';
import { loadSyncRecord, saveSyncRecord, getDeviceId, newSyncId } from './syncStore.js';
import { SCHEMA_VERSION, isSchemaWriteSafe } from '../character-sheet/dataValidator.js';

const MAX_REBASES = 3;

/** True for a fetch that never reached the server (thrown, or returned as a supabase error). */
export function isNetworkError(err) {
  if (!err) return false;
  if (err instanceof TypeError) return true;
  const message = String(err.message || err);
  return /Failed to fetch|NetworkError|Load failed|Network request failed|The Internet connection appears to be offline/i.test(message);
}

/** Call an RPC: { data } on success, { offline: true } or { error } otherwise. Never throws. */
async function callRpc(supabase, name, args) {
  try {
    const { data, error } = await supabase.rpc(name, args);
    if (error) return isNetworkError(error) ? { offline: true, error } : { error };
    return { data };
  } catch (err) {
    return isNetworkError(err) ? { offline: true, error: err } : { error: err };
  }
}

/** The value a part's base or change entry stands for: undefined when deleted. */
function entryValue(entry) {
  return entry.deleted ? undefined : entry.value;
}

/**
 * @param {Object} options
 * @param {Object} options.supabase a Supabase client
 * @param {string} options.userId the signed-in user
 * @param {() => void} [options.reload]
 * @param {number} [options.debounceMs]
 * @param {number} [options.pollMs]
 */
export function createSyncEngine({
  supabase,
  userId,
  reload = () => location.reload(),
  debounceMs = 2000,
  pollMs = 180000
}) {
  const deviceId = getDeviceId();
  /** Part revisions this page loaded with ({ [partKey]: revision }); null until captured. */
  let pageRevisions = null;
  const warnedUnsendable = new Set();

  let state = 'synced';
  let waiting = 0;
  /** Local changes seen but not yet queued (debounce window). */
  let dirty = false;
  let lastEmitted = '';
  /** The cloud refused the outbox's first set (too_large, invalid, endless conflicts). */
  let flushRefused = false;

  /** After a successful pull: a passing offline/blocked/error clears, a refused set doesn't. */
  function recoveredState() {
    if (state === 'offline' || state === 'blocked') return 'synced';
    if (state === 'error' && !flushRefused) return 'synced';
    return state;
  }

  const hooks = {
    /** Called (inside the lock) after this engine changed local storage. */
    onLocalChanged: () => {},
    /** Called after this engine's change set was accepted. */
    onPushed: () => {}
  };

  function getStatus() {
    let shown = state;
    // Never "synced" while changes wait to go up.
    if (shown === 'synced' && (waiting > 0 || dirty)) shown = 'saving';
    return { state: shown, waiting };
  }

  function emitStatus() {
    const status = getStatus();
    const key = `${status.state}:${status.waiting}`;
    if (key === lastEmitted) return;
    lastEmitted = key;
    window.dispatchEvent(new CustomEvent('tos:syncStatus', { detail: status }));
  }

  function setState(next, record) {
    if (record) waiting = record.outbox.length;
    state = next;
    emitStatus();
  }

  function notice(detail) {
    window.dispatchEvent(new CustomEvent('tos:syncNotice', { detail }));
  }

  function capturePageRevisions(record) {
    pageRevisions = {};
    for (const [key, entry] of Object.entries(record.base)) {
      pageRevisions[key] = entry.revision;
    }
  }

  /** Expected parts: the base values overlaid, in order, by the outbox's change sets. */
  function expectedParts(record) {
    const expected = new Map();
    for (const [key, entry] of Object.entries(record.base)) {
      if (!entry.deleted) expected.set(key, entry.value);
    }
    for (const set of record.outbox) {
      for (const [key, entry] of Object.entries(set.parts)) {
        if (entry.deleted) expected.delete(key);
        else expected.set(key, entry.value);
      }
    }
    return expected;
  }

  function outboxKeys(record) {
    const keys = new Set();
    for (const set of record.outbox) Object.keys(set.parts).forEach(k => keys.add(k));
    return keys;
  }

  function writeGateClosed(record) {
    if (isSchemaWriteSafe()) return false;
    setState('blocked', record);
    return true;
  }

  // ---------------------------------------------------------------- queue

  /** Inside the lock. Diffs local against expected; appends one change set if anything differs. */
  async function queueLocked() {
    const record = await loadSyncRecord(userId);
    if (pageRevisions === null) capturePageRevisions(record);
    dirty = false;
    if (writeGateClosed(record)) return null;

    const current = snapshotToParts(await buildLocalSnapshot());
    const { changed, deleted } = diffParts(current, expectedParts(record));
    const keys = [...changed, ...deleted].filter((key) => {
      if (isSendablePartKey(key)) return true;
      if (!warnedUnsendable.has(key)) {
        warnedUnsendable.add(key);
        console.warn(`Cloud sync: "${key}" can't be synced (its name contains a "."); it stays on this device only.`);
      }
      return false;
    }).sort();
    if (keys.length === 0) {
      setState(state, record);
      return null;
    }

    const deletedSet = new Set(deleted);
    const parts = {};
    for (const key of keys) {
      // The latest earlier set touching this part, if any: this one goes up after it.
      let after = null;
      for (const set of record.outbox) {
        if (Object.prototype.hasOwnProperty.call(set.parts, key)) after = set.id;
      }
      const entry = after ? { after } : { base_revision: pageRevisions[key] ?? 0 };
      if (deletedSet.has(key)) entry.deleted = true;
      else entry.value = current.get(key);
      parts[key] = entry;
    }
    const changeSet = { id: newSyncId(), createdAt: new Date().toISOString(), parts };
    record.outbox.push(changeSet);
    await saveSyncRecord(record);
    setState(state === 'synced' ? 'saving' : state, record);
    return changeSet;
  }

  // ---------------------------------------------------------------- pull

  /**
   * Inside the lock. Fetch what changed since the known revision and write it locally, except
   * parts the outbox touches and parts no newer than their base.
   * @returns {Promise<{status: 'ok'|'offline'|'blocked', changedLocal: boolean}>}
   */
  async function pullLocked() {
    let record = await loadSyncRecord(userId);
    // Before anything is applied: what this page loaded with (a pull that writes new values
    // must not make the page look current, its form still shows the old ones).
    if (pageRevisions === null) capturePageRevisions(record);
    if (writeGateClosed(record)) return { status: 'blocked', changedLocal: false };

    const since = record.knownRevision;
    const res = await callRpc(supabase, 'tos_get_changes', { p_since: since });
    // Re-read: the answer may be long late (a frozen tab), and the record is shared.
    record = await loadSyncRecord(userId);
    if (!res.offline && !res.error && record.knownRevision !== since) {
      // The record moved on while this request was out: its answer is stale. The next sync asks again.
      setState(state, record);
      return { status: 'ok', changedLocal: false };
    }
    if (res.offline) {
      setState('offline', record);
      return { status: 'offline', changedLocal: false };
    }
    if (res.error) {
      console.error('Cloud sync: fetching changes failed.', res.error);
      setState('error', record);
      // pull's result has no 'error'; the engine status says it.
      return { status: 'offline', changedLocal: false };
    }
    const changes = res.data || {};
    const revision = Number(changes.revision) || 0;

    // An answer older than what this device already knows changes nothing.
    if (revision < record.knownRevision && !changes.reset) {
      setState(recoveredState(), record);
      return { status: 'ok', changedLocal: false };
    }
    if (Number.isInteger(changes.schema_version) && changes.schema_version > SCHEMA_VERSION) {
      setState('blocked', record);
      return { status: 'blocked', changedLocal: false };
    }
    if (writeGateClosed(record)) return { status: 'blocked', changedLocal: false };

    // Never overwrite a local change: parts the outbox touches, and parts edited locally but not
    // queued yet (an edit made while this request was out, or inside the debounce). Both stay
    // for the flush, where the revision check turns a clash into a collision with a backup.
    // (A record with no history yet has nothing to compare with; start() handles first runs.)
    const touched = outboxKeys(record);
    if (!record.isNew) {
      const unqueued = diffParts(snapshotToParts(await buildLocalSnapshot()), expectedParts(record));
      [...unqueued.changed, ...unqueued.deleted].forEach(key => touched.add(key));
    }
    if (changes.reset) record.base = {};
    const local = snapshotToParts(await buildLocalSnapshot({ stripImages: false }));
    const merged = new Map(local);
    let differs = false;

    for (const part of Array.isArray(changes.parts) ? changes.parts : []) {
      const key = part.part_key;
      if (touched.has(key)) continue;
      const base = record.base[key];
      if (base && part.revision <= base.revision) continue;

      const incoming = part.deleted ? undefined : keepLocalCovers(key, part.value, local.get(key));
      if (partsEqual(incoming, local.get(key))) {
        // This page already shows the cloud's value: it is current for this part.
        if (pageRevisions) pageRevisions[key] = part.revision;
      } else {
        differs = true;
        if (incoming === undefined) merged.delete(key);
        else merged.set(key, incoming);
      }
      record.base[key] = part.deleted
        ? { revision: part.revision, value: null, deleted: true }
        : { revision: part.revision, value: part.value };
    }

    if (differs) {
      try {
        await writeSnapshotLocally(partsToSnapshot(merged, changes.schema_version ?? SCHEMA_VERSION));
      } catch (err) {
        console.error('Cloud sync: could not write the cloud changes locally.', err);
        setState('blocked', record);
        return { status: 'blocked', changedLocal: false };
      }
    }
    record.knownRevision = revision;
    if (Number.isInteger(changes.schema_version)) record.schemaVersion = changes.schema_version;
    await saveSyncRecord(record);
    setState(recoveredState(), record);
    if (differs) hooks.onLocalChanged({ reason: 'pull' });
    return { status: 'ok', changedLocal: differs };
  }

  // ---------------------------------------------------------------- collision

  /**
   * Inside the lock. Back up the local save, and only once that succeeded drop the outbox and
   * take the whole cloud save.
   * @returns {Promise<{status: 'collision'|'offline'|'blocked'|'error'}>}
   */
  async function collisionLocked() {
    let record = await loadSyncRecord(userId);
    const full = await callRpc(supabase, 'tos_get_changes', { p_since: 0 });
    if (full.offline) {
      setState('offline', record);
      return { status: 'offline' };
    }
    if (full.error) {
      console.error('Cloud sync: fetching the cloud save failed.', full.error);
      setState('error', record);
      return { status: 'error' };
    }
    const cloud = full.data || {};
    if (Number.isInteger(cloud.schema_version) && cloud.schema_version > SCHEMA_VERSION) {
      setState('blocked', record);
      return { status: 'blocked' };
    }
    if (writeGateClosed(record)) return { status: 'blocked' };

    // The whole losing run, as this device holds it, kept on the server first.
    const snapshot = await buildLocalSnapshot();
    const backup = await callRpc(supabase, 'tos_create_backup', {
      p_snapshot: snapshot, p_reason: 'collision', p_device: deviceId
    });
    record = await loadSyncRecord(userId);
    if (backup.offline || backup.error || backup.data === null || backup.data === undefined) {
      console.error('Cloud sync: backing up the clashing changes failed; they stay queued.', backup.error);
      setState(backup.offline ? 'offline' : 'error', record);
      return { status: backup.offline ? 'offline' : 'error' };
    }
    // An edit made while the backup call was out isn't in it: keep everything queued, and the
    // next flush collides again and backs up the save as it is then.
    if (canonicalJSON((await buildLocalSnapshot()).data) !== canonicalJSON(snapshot.data)) {
      console.error('Cloud sync: the save changed during the clash backup; it stays queued and is backed up again next time.');
      setState('error', record);
      return { status: 'error' };
    }

    // Take the cloud. Local-only parts the server can't hold (unsendable keys) are kept.
    const local = snapshotToParts(await buildLocalSnapshot({ stripImages: false }));
    const merged = new Map();
    record.base = {};
    for (const part of Array.isArray(cloud.parts) ? cloud.parts : []) {
      record.base[part.part_key] = part.deleted
        ? { revision: part.revision, value: null, deleted: true }
        : { revision: part.revision, value: part.value };
      if (!part.deleted) merged.set(part.part_key, keepLocalCovers(part.part_key, part.value, local.get(part.part_key)));
    }
    for (const [key, value] of local) {
      if (!isSendablePartKey(key)) merged.set(key, value);
    }
    record.outbox = [];
    record.knownRevision = Number(cloud.revision) || 0;
    if (Number.isInteger(cloud.schema_version)) record.schemaVersion = cloud.schema_version;
    try {
      await writeSnapshotLocally(partsToSnapshot(merged, cloud.schema_version ?? SCHEMA_VERSION));
    } catch (err) {
      // The backup holds the local save; the record stays as it was, so nothing is dropped.
      console.error('Cloud sync: could not write the cloud save locally.', err);
      setState('blocked');
      return { status: 'blocked' };
    }
    await saveSyncRecord(record);
    flushRefused = false;
    setState('synced', record);
    notice({ kind: 'collision', backupId: backup.data });
    hooks.onLocalChanged({ reason: 'collision' });
    return { status: 'collision' };
  }

  // ---------------------------------------------------------------- flush

  /** A conflicting part whose cloud value equals the one we send. */
  function sameAsCloud(entry, conflict) {
    const cloudAbsent = conflict.deleted || (conflict.revision === 0 && conflict.value === null);
    if (entry.deleted) return cloudAbsent;
    if (cloudAbsent) return false;
    return partsEqual(entry.value, conflict.value);
  }

  /**
   * Inside the lock. Push the outbox in order, one set at a time.
   * @returns {Promise<{status: 'idle'|'applied'|'offline'|'collision'|'blocked'|'error', needPull?: boolean}>}
   */
  async function flushLocked() {
    let record = await loadSyncRecord(userId);
    if (record.outbox.length === 0) {
      flushRefused = false;
      setState(state === 'saving' || state === 'error' ? 'synced' : state, record);
      return { status: 'idle' };
    }
    if (writeGateClosed(record)) return { status: 'blocked' };

    let appliedAny = false;
    let needPull = false;
    let rebases = 0;
    while (record.outbox.length > 0) {
      const set = record.outbox[0];
      const keys = Object.keys(set.parts).sort();
      const p_changes = keys.map((key) => {
        const entry = set.parts[key];
        // An `after` whose set is gone can't happen (a collision drops the whole run); 0 is
        // the safe fallback: it can only conflict, never overwrite.
        const change = { part_key: key, base_revision: Number.isInteger(entry.base_revision) ? entry.base_revision : 0 };
        if (entry.deleted) change.deleted = true;
        else change.value = entry.value;
        return change;
      });

      setState('saving', record);
      const res = await callRpc(supabase, 'tos_apply_change_set', {
        p_changes, p_device: deviceId, p_client_schema: SCHEMA_VERSION
      });
      record = await loadSyncRecord(userId);
      if (record.outbox.length === 0 || record.outbox[0].id !== set.id) {
        // Not ours any more (can't happen under the lock); stop and let the next sync look again.
        setState('saving', record);
        return { status: 'error', needPull };
      }
      if (res.offline) {
        setState('offline', record);
        return { status: 'offline', needPull };
      }
      if (res.error) {
        console.error('Cloud sync: uploading a change set failed.', res.error);
        setState('error', record);
        return { status: 'error', needPull };
      }
      const result = res.data || {};

      if (result.status === 'applied') {
        const revision = Number(result.revision);
        for (const key of keys) {
          const entry = set.parts[key];
          record.base[key] = entry.deleted
            ? { revision, value: null, deleted: true }
            : { revision, value: entry.value };
          if (pageRevisions) pageRevisions[key] = revision;
        }
        record.outbox.shift();
        for (const later of record.outbox) {
          for (const entry of Object.values(later.parts)) {
            if (entry.after === set.id) {
              delete entry.after;
              entry.base_revision = revision;
            }
          }
        }
        if (revision === record.knownRevision + 1) record.knownRevision = revision;
        else needPull = true; // someone else wrote in between: fetch their changes
        record.schemaVersion = Math.max(record.schemaVersion ?? SCHEMA_VERSION, SCHEMA_VERSION);
        await saveSyncRecord(record);
        appliedAny = true;
        rebases = 0;
        flushRefused = false;
        hooks.onPushed();
        continue;
      }

      if (result.status === 'conflict') {
        const conflicts = Array.isArray(result.conflicts) ? result.conflicts : [];
        const allSame = conflicts.length > 0
          && conflicts.every(c => set.parts[c.part_key] && sameAsCloud(set.parts[c.part_key], c));
        if (allSame && rebases < MAX_REBASES) {
          rebases += 1;
          for (const c of conflicts) {
            const entry = set.parts[c.part_key];
            delete entry.after;
            entry.base_revision = c.revision;
            record.base[c.part_key] = c.deleted
              ? { revision: c.revision, value: null, deleted: true }
              : { revision: c.revision, value: c.value };
            if (pageRevisions) pageRevisions[c.part_key] = c.revision;
          }
          record.outbox[0] = set;
          await saveSyncRecord(record);
          continue;
        }
        if (allSame) {
          console.error('Cloud sync: a change set kept conflicting after rebasing; it stays queued.');
          flushRefused = true;
          setState('error', record);
          return { status: 'error', needPull };
        }
        const collided = await collisionLocked();
        return { status: collided.status, needPull: false };
      }

      if (result.status === 'schema_blocked') {
        if (Number.isInteger(result.schema_version)) {
          record.schemaVersion = result.schema_version;
          await saveSyncRecord(record);
        }
        setState('blocked', record);
        return { status: 'blocked', needPull };
      }

      // too_large, invalid, or anything unknown: keep the outbox, say so.
      console.error(`Cloud sync: the cloud refused a change set (${result.status}); it stays queued.`);
      flushRefused = true;
      setState('error', record);
      return { status: 'error', needPull };
    }

    setState('synced', record);
    return { status: appliedAny ? 'applied' : 'idle', needPull };
  }

  /** Inside the lock: flush, then catch up if another writer slipped in between. */
  async function flushThenCatchUpLocked() {
    const result = await flushLocked();
    if (result.needPull) {
      await queueLocked();
      await pullLocked();
    }
    return { status: result.status };
  }

  // ---------------------------------------------------------------- public

  const engine = {
    /** @returns {Promise<Object|null>} the new ChangeSet, or null when nothing differs */
    queueLocalChanges() {
      return runExclusiveSync(() => queueLocked());
    },
    /** @returns {Promise<{status: 'ok'|'offline'|'blocked', changedLocal: boolean}>} */
    pull() {
      return runExclusiveSync(() => pullLocked());
    },
    /** @returns {Promise<{status: 'idle'|'applied'|'offline'|'collision'|'blocked'|'error'}>} */
    flush() {
      return runExclusiveSync(() => flushThenCatchUpLocked());
    },
    /** Queue, then pull, then flush, in one turn of the lock. */
    syncNow() {
      return runExclusiveSync(async () => {
        await queueLocked();
        const pulled = await pullLocked();
        const flushed = await flushThenCatchUpLocked();
        return { pull: pulled, flush: flushed, status: getStatus() };
      });
    },
    getStatus,
    /** @internal for the lifecycle in this module and tests */
    _internal: {
      hooks,
      get pageRevisions() { return pageRevisions; },
      capturePageRevisions,
      queueLocked,
      pullLocked,
      flushThenCatchUpLocked,
      setState,
      markDirty() { dirty = true; emitStatus(); },
      options: { reload, debounceMs, pollMs, deviceId }
    }
  };
  return engine;
}
