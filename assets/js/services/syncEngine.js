/**
 * Change-set cloud sync engine: the only cloud sync (Stage 3 retired the whole-save engine).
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
import {
  buildLocalSnapshot, writeSnapshotLocally, canonicalJSON, snapshotHash, getLastSyncedHash, LAST_SYNCED_HASH_KEY
} from './saveSnapshot.js';
import {
  snapshotToParts,
  partsToSnapshot,
  partsEqual,
  diffParts,
  isSendablePartKey,
  keepLocalCovers
} from './saveParts.js';
import {
  loadSyncRecord,
  saveSyncRecord,
  getDeviceId,
  newSyncId,
  getLastSyncedUserId,
  setLastSyncedUserId
} from './syncStore.js';
import { isInitialPullPending } from './syncBoot.js';
import { clearSprintRecords } from './sprintStore.js';
import { logSyncEvent } from './syncEvents.js';
import { SCHEMA_VERSION, isSchemaWriteSafe, getStoredSchemaVersion } from '../character-sheet/dataValidator.js';
import { migrateState, isRetiredFormField, stripRetiredFormFields } from '../character-sheet/dataMigrator.js';
import { healTidyStatus } from './LibraryTidyService.js';
import { STORAGE_KEYS, TRANSACTION_KEYS, createEmptyCharacterState } from '../character-sheet/storageKeys.js';
import { safeGetJSON } from '../utils/storage.js';

const MAX_REBASES = 3;
/** Overwritten values remembered per part (record.replaced), newest last. */
const REPLACED_CAP = 3;

/**
 * Remember a local value an engine write is about to overwrite, with the base revision it was
 * based on. A stale page (or the next load) may write it back later; queueLocked then sends it
 * on that old revision, so the server's revision check turns it into a collision with a
 * backup, never a silent revert of the newer value. Only unstamped writes are checked this way
 * (see the write stamps below): a stamped write carries the revision its page saw.
 * @param {Object} record SyncRecord (its optional `replaced` is created as needed)
 * @param {string} key
 * @param {*} value the local value as it would be uploaded (covers stripped); undefined: none
 * @param {number} revision
 */
function noteReplaced(record, key, value, revision) {
  if (value === undefined) return;
  if (!record.replaced || typeof record.replaced !== 'object') record.replaced = {};
  const list = (Array.isArray(record.replaced[key]) ? record.replaced[key] : [])
    .filter(entry => !partsEqual(entry.value, value));
  list.push({ revision, value });
  record.replaced[key] = list.slice(-REPLACED_CAP);
}

/** The revision of a remembered overwritten value equal to `value`, or null. */
function replacedRevision(record, key, value) {
  const list = record.replaced && Array.isArray(record.replaced[key]) ? record.replaced[key] : [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (partsEqual(list[i].value, value)) return list[i].revision;
  }
  return null;
}

function forgetReplaced(record, key) {
  if (record.replaced && record.replaced[key]) delete record.replaced[key];
}

/**
 * Write stamps (Stage 3): `localStorage['tos_sync_writeStamps']` =
 * `{ [partKey]: { tabId, userId, revision, n } }`. When a page sees its own
 * `tos:localStateChanged` it stamps the parts it wrote, synchronously, with the revision its
 * view of each part was based on (its page revision). Whichever tab queues the value later
 * bases it on the stamp: a stale tab's whole-key write (even with an edit on top) goes up on
 * that tab's old revision and can only clash. A write with no stamp (an older cached build)
 * falls back to the `replaced` check. `n` tells a re-stamp from the stamp a queue read.
 */
const WRITE_STAMPS_KEY = 'tos_sync_writeStamps';

function readWriteStamps() {
  try {
    const stamps = JSON.parse(localStorage.getItem(WRITE_STAMPS_KEY));
    return stamps && typeof stamps === 'object' && !Array.isArray(stamps) ? stamps : {};
  } catch (_e) {
    return {};
  }
}

function writeWriteStamps(stamps) {
  try {
    if (Object.keys(stamps).length === 0) localStorage.removeItem(WRITE_STAMPS_KEY);
    else localStorage.setItem(WRITE_STAMPS_KEY, JSON.stringify(stamps));
  } catch (_e) {
    // Storage unavailable: unstamped writes fall back to the replaced check.
  }
}

/** A stamp is usable when it is well-formed and this user's. */
function validStamp(stamp, userId) {
  return stamp && typeof stamp === 'object' && typeof stamp.tabId === 'string'
    && stamp.userId === userId && Number.isInteger(stamp.revision) ? stamp : null;
}

/**
 * The part keys a `tos:localStateChanged` event wrote, or [] when it names no known part.
 * Storage keys are part names: `characterSheet` (or source 'form') is the whole form, which
 * names no field, so it covers every form field the page knows of (`formKeys`);
 * `monthlyCompletedBooks` is its own part; any other key is `state.<key>`.
 * @param {*} detail the event's detail
 * @param {() => string[]} formKeys
 * @returns {string[]}
 */
function writtenPartKeys(detail, formKeys) {
  if (!detail || typeof detail !== 'object') return [];
  if (detail.source === 'form' || detail.key === STORAGE_KEYS.CHARACTER_SHEET_FORM) return formKeys();
  if (typeof detail.key !== 'string' || detail.key === '') return [];
  if (detail.key === STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS) return [detail.key];
  return [`state.${detail.key}`];
}

/** Pending account-switch backups kept per account (newest last). */
const PENDING_BACKUPS_CAP = 3;

/** An empty save as parts: what an account with no cloud save starts from. */
function emptySaveParts() {
  return snapshotToParts({
    data: { formData: {}, characterState: createEmptyCharacterState(), monthlyCompletedBooks: [] }
  });
}

/**
 * Take the parts written in transactions (TRANSACTION_KEYS) that the cloud did not change out of a
 * merge over the local save, so writeSnapshotLocally leaves them as stored: a sprint credited, or
 * a decoration bought, since `local` was read stays.
 * Only for merges that start from the local save. An account switch or a restore replaces the
 * whole save and must write every part, or the old save's sprints and purchases would stay in the
 * new one.
 * @param {Map<string, *>} merged changed in place
 * @param {Map<string, *>} local the parts the merge started from
 */
function leaveUnchangedTransactions(merged, local) {
  for (const key of TRANSACTION_KEYS.map(k => `state.${k}`)) {
    if (partsEqual(merged.get(key), local.get(key))) merged.delete(key);
  }
}

/** Quiet time before a deferred reload: longer than the form autosave's 500 ms debounce. */
const RELOAD_QUIET_MS = 750;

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

/**
 * A part the engine never syncs: a form field no build saves any more (a retired field, or a
 * stepper output that older builds saved by mistake). Devices on an older cached build may
 * still upload them; this engine neither applies nor deletes them, so they can't cause
 * reloads or collisions. Local saves never hold them (stripRetiredFormFields).
 * @param {string} key
 * @returns {boolean}
 */
function isIgnoredPart(key) {
  return typeof key === 'string' && key.startsWith('form.') && isRetiredFormField(key.slice(5));
}

/** tos_get_changes without the parts this engine ignores. */
async function getChanges(supabase, since) {
  const answer = await callRpc(supabase, 'tos_get_changes', { p_since: since });
  if (answer.data && Array.isArray(answer.data.parts)) {
    answer.data = { ...answer.data, parts: answer.data.parts.filter(part => !isIgnoredPart(part.part_key)) };
  }
  return answer;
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
 * @param {number} [options.restoreReloadMs] how long a restore's result shows before the reload
 */
export function createSyncEngine({
  supabase,
  userId,
  reload = () => location.reload(),
  debounceMs = 2000,
  pollMs = 180000,
  restoreReloadMs = 1500
}) {
  const deviceId = getDeviceId();
  /** This page's id: its write stamps and the change sets it queues carry it. */
  const tabId = newSyncId();
  /** Part revisions this page loaded with ({ [partKey]: revision }); null until captured. */
  let pageRevisions = null;
  let stampSeq = 0;
  const warnedUnsendable = new Set();

  let state = 'synced';
  let waiting = 0;
  /** Local changes seen but not yet queued (debounce window). */
  let dirty = false;
  /** The local save isn't at this build's schema yet (see localSaveNotMigrated). */
  let waitingForMigration = false;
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
    if (shown === 'synced' && (waiting > 0 || dirty || waitingForMigration)) shown = 'saving';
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
    logOutcome(next);
  }

  /**
   * Client-only outcomes the server never sees, logged best effort to `tos_sync_events`
   * once per change of state: an engine that stays offline (retrying, so passing through
   * `saving`) logs one `offline`; once it is synced again, the next outcome is logged anew.
   */
  const LOGGED_OUTCOMES = { offline: 'offline', blocked: 'blocked', 'action-needed': 'action_needed', error: 'error' };
  let lastLoggedOutcome = null;
  function logOutcome(next) {
    if (next === 'synced') lastLoggedOutcome = null;
    const eventType = LOGGED_OUTCOMES[next];
    if (!eventType || eventType === lastLoggedOutcome) return;
    lastLoggedOutcome = eventType;
    void logSyncEvent(supabase, userId, eventType, {
      schemaVersion: SCHEMA_VERSION,
      detail: waiting > 0 ? `${waiting} waiting` : null
    });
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
      if (!entry.deleted && !isIgnoredPart(key)) expected.set(key, entry.value);
    }
    for (const set of record.outbox) {
      for (const [key, entry] of Object.entries(set.parts)) {
        if (isIgnoredPart(key)) continue;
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

  /**
   * The local save isn't at this build's schema yet (no version, or older): loadState migrates
   * it once the gate opens. Until then the engine reads, writes and sends nothing, so old-shape
   * local values are never merged, relabelled or uploaded; the first local change after the
   * migration runs a full sync.
   */
  function localSaveNotMigrated(record) {
    if (getStoredSchemaVersion() === SCHEMA_VERSION) {
      waitingForMigration = false;
      return false;
    }
    waitingForMigration = true;
    setState('saving', record);
    return true;
  }

  /**
   * The snapshot to write locally from merged parts (local parts at this build's schema,
   * overlaid by incoming cloud parts). Incoming state parts from an older cloud schema are
   * migrated on their own, from the cloud's version; local parts never are again.
   * @param {Map<string, *>} merged
   * @param {string[]} incomingKeys part keys whose value came from the cloud
   * @param {number|null} cloudVersion
   */
  function snapshotForWrite(merged, incomingKeys, cloudVersion) {
    const snapshot = partsToSnapshot(merged, SCHEMA_VERSION);
    const stateKeys = incomingKeys.filter(k => k.startsWith('state.')).map(k => k.slice(6));
    if (Number.isInteger(cloudVersion) && cloudVersion < SCHEMA_VERSION && stateKeys.length > 0) {
      const incoming = {};
      for (const key of stateKeys) {
        if (key in snapshot.data.characterState) incoming[key] = snapshot.data.characterState[key];
      }
      const migrated = migrateState(incoming, { fromVersion: cloudVersion });
      for (const key of Object.keys(incoming)) {
        if (key in migrated) snapshot.data.characterState[key] = migrated[key];
      }
    }
    return snapshot;
  }

  // ---------------------------------------------------------------- queue

  /**
   * Stamp the parts this page just wrote (its own `tos:localStateChanged`) with the revision
   * its view of each was based on. Synchronous, so the stamp lands before any queue can read
   * the write. Events are per window: another tab's write is never stamped as this one's.
   */
  function stampOwnWrite(detail) {
    if (pageRevisions === null) return;
    const formKeys = () => {
      const keys = new Set(Object.keys(pageRevisions).filter(k => k.startsWith('form.')));
      const form = safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {});
      if (form && typeof form === 'object') Object.keys(form).forEach(field => keys.add(`form.${field}`));
      return [...keys].filter(k => !isIgnoredPart(k));
    };
    const keys = writtenPartKeys(detail, formKeys);
    if (keys.length === 0) return;
    const stamps = readWriteStamps();
    for (const key of keys) {
      stamps[key] = { tabId, userId, revision: pageRevisions[key] ?? 0, n: ++stampSeq };
    }
    writeWriteStamps(stamps);
  }

  const sameStamp = (a, b) => Boolean(a && b && a.tabId === b.tabId && a.n === b.n);

  /**
   * The stamps a queue may use for its snapshot of the save, read before and after it.
   * - `use` / `spent`: a stamp unchanged across the snapshot; its write is in the snapshot, so
   *   the value is based on it and the queue spends it.
   * - `unsettled`: keys stamped (or re-stamped) while the snapshot was read. The snapshot may
   *   hold the write or the one before it, so neither stamp can vouch for the value: the key
   *   waits for the next queue, and its stamp stays.
   */
  function stampsForSnapshot(before, after) {
    const use = {};
    const spent = {};
    const unsettled = new Set();
    for (const key of Object.keys(after)) {
      if (sameStamp(before[key], after[key])) {
        spent[key] = after[key];
        const stamp = validStamp(after[key], userId);
        if (stamp) use[key] = stamp;
      } else if (validStamp(after[key], userId)) {
        unsettled.add(key);
      }
    }
    return { use, spent, unsettled };
  }

  /** Drop the stamps a queue spent (unless re-stamped since), and any other account's stamps. */
  function removeUsedStamps(spentStamps) {
    const stamps = readWriteStamps();
    let changed = false;
    for (const [key, stamp] of Object.entries(stamps)) {
      if (sameStamp(stamp, spentStamps[key]) || !stamp || stamp.userId !== userId) {
        delete stamps[key];
        changed = true;
      }
    }
    if (changed) writeWriteStamps(stamps);
  }

  /** The base revision of the outbox's first set touching `key` (the run later sets go after). */
  function chainBaseRevision(record, key) {
    for (const set of record.outbox) {
      const entry = set.parts[key];
      if (entry) return Number.isInteger(entry.base_revision) ? entry.base_revision : 0;
    }
    return 0;
  }

  /** Inside the lock. Diffs local against expected; appends one change set if anything differs. */
  async function queueLocked() {
    if (belongsToAnotherAccount()) return null; // the local save isn't this account's yet
    const record = await loadSyncRecord(userId);
    if (pageRevisions === null) capturePageRevisions(record);
    // No record yet: the first run (start / syncNow) decides what goes up, not a blind diff.
    if (record.isNew) return null;
    if (writeGateClosed(record) || localSaveNotMigrated(record)) return null;
    dirty = false;

    // Stamps are read on both sides of the save: a stamp lands right after its write, so every
    // stamped write in `current` has its stamp in the second read, and one already in the first
    // read is fully accounted for (see stampsForSnapshot).
    const stampsBefore = readWriteStamps();
    const current = snapshotToParts(await buildLocalSnapshot());
    const { use: stamps, spent: spentStamps, unsettled } = stampsForSnapshot(stampsBefore, readWriteStamps());
    const { changed, deleted } = diffParts(current, expectedParts(record));
    const keys = [...changed, ...deleted].filter((key) => {
      if (unsettled.has(key)) {
        dirty = true; // written during this queue: the next queue takes it
        return false;
      }
      if (isSendablePartKey(key)) return true;
      if (!warnedUnsendable.has(key)) {
        warnedUnsendable.add(key);
        console.warn(`Cloud sync: "${key}" can't be synced (its name contains a "."); it stays on this device only.`);
      }
      return false;
    }).sort();
    if (keys.length === 0) {
      removeUsedStamps(spentStamps);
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
      const stamp = stamps[key] || null;
      const onPageRevision = () => (after ? { after } : { base_revision: pageRevisions[key] ?? 0 });
      let entry;
      if (stamp && stamp.tabId !== tabId) {
        // Another tab wrote it (maybe one that has closed): based on what that tab saw. On top
        // of a queued run only if that tab saw at least what the run is based on.
        forgetReplaced(record, key);
        entry = after && stamp.revision >= chainBaseRevision(record, key)
          ? { after }
          : { base_revision: stamp.revision };
      } else if (stamp && !pendingReload && !reloaded) {
        // This page wrote it, and shows the save as its revisions say.
        forgetReplaced(record, key);
        entry = onPageRevision();
      } else {
        // Unstamped (an older cached build), or this page is waiting to reload: a value an
        // engine write overwrote coming back goes up on the revision it was based on, so it
        // can only clash.
        const staleRevision = deletedSet.has(key) ? null : replacedRevision(record, key, current.get(key));
        if (staleRevision !== null) {
          entry = { base_revision: staleRevision };
        } else {
          forgetReplaced(record, key); // a new value: no longer a stale one
          entry = onPageRevision();
        }
      }
      // The tab whose page holds the value: only that page may count itself current for the
      // part once it is accepted, whichever tab flushes it. (Unstamped: the queueing page.)
      entry.by = stamp ? stamp.tabId : tabId;
      if (deletedSet.has(key)) entry.deleted = true;
      else entry.value = current.get(key);
      parts[key] = entry;
    }
    const changeSet = { id: newSyncId(), createdAt: new Date().toISOString(), parts };
    record.outbox.push(changeSet);
    await saveSyncRecord(record);
    removeUsedStamps(spentStamps);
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
    if (await notThisAccount()) return { status: 'offline', changedLocal: false };
    let record = await loadSyncRecord(userId);
    // Before anything is applied: what this page loaded with (a pull that writes new values
    // must not make the page look current, its form still shows the old ones).
    if (pageRevisions === null) capturePageRevisions(record);
    if (writeGateClosed(record)) return { status: 'blocked', changedLocal: false };
    if (localSaveNotMigrated(record)) return { status: 'ok', changedLocal: false };

    const since = record.knownRevision;
    const res = await getChanges(supabase, since);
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
    const uploadable = snapshotToParts(await buildLocalSnapshot());
    if (!record.isNew) {
      const unqueued = diffParts(uploadable, expectedParts(record));
      [...unqueued.changed, ...unqueued.deleted].forEach(key => touched.add(key));
    }
    // A reset renumbers the cloud: old revisions (base, remembered values) mean nothing there.
    const priorBase = changes.reset ? {} : record.base;
    if (changes.reset) {
      record.base = {};
      record.replaced = {};
    }
    const local = snapshotToParts(await buildLocalSnapshot({ stripImages: false }));
    const merged = new Map(local);
    const incomingKeys = [];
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
        incomingKeys.push(key);
        noteReplaced(record, key, uploadable.get(key), priorBase[key] ? priorBase[key].revision : 0);
        if (incoming === undefined) merged.delete(key);
        else merged.set(key, incoming);
      }
      record.base[key] = part.deleted
        ? { revision: part.revision, value: null, deleted: true }
        : { revision: part.revision, value: part.value };
    }

    if (differs) {
      leaveUnchangedTransactions(merged, local);
      try {
        await writeSnapshotLocally(snapshotForWrite(merged, incomingKeys, changes.schema_version));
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
    const full = await getChanges(supabase, 0);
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
    const uploadable = snapshotToParts(snapshot); // equal to local now (checked above)
    const priorBase = record.base;
    record.base = {};
    for (const part of Array.isArray(cloud.parts) ? cloud.parts : []) {
      // Also a cloud tombstone over a part this device still has (noteReplaced skips absent ones).
      if (!partsEqual(part.deleted ? undefined : part.value, uploadable.get(part.part_key))) {
        noteReplaced(record, part.part_key, uploadable.get(part.part_key),
          priorBase[part.part_key] ? priorBase[part.part_key].revision : 0);
      }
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
      await writeSnapshotLocally(snapshotForWrite(
        merged, (Array.isArray(cloud.parts) ? cloud.parts : []).filter(p => !p.deleted).map(p => p.part_key),
        cloud.schema_version));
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

  /**
   * A change entry whose value is on this page (entries queued before Stage 3 have no `by`:
   * taken as the flushing page's, as then). Flushing another tab's write must not make this
   * page look current for the part, or its next save of the part from memory would revert it.
   */
  function isOwnEntry(entry) {
    return entry.by === undefined || entry.by === tabId;
  }

  /** A conflicting part whose cloud value equals the one we send. */
  function sameAsCloud(entry, conflict) {
    // A junk part (queued before this build ignored them) never makes a collision.
    if (isIgnoredPart(conflict.part_key)) return true;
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
    if (await notThisAccount()) return { status: 'offline' };
    let record = await loadSyncRecord(userId);
    if (record.outbox.length === 0) {
      // Nothing to send. A pull's error stays until a pull succeeds; a refused set is gone.
      setState(state === 'saving' || (state === 'error' && flushRefused) ? 'synced' : state, record);
      flushRefused = false;
      return { status: 'idle' };
    }
    if (writeGateClosed(record)) return { status: 'blocked' };
    if (localSaveNotMigrated(record)) return { status: 'idle' };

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
          if (pageRevisions && isOwnEntry(entry)) pageRevisions[key] = revision;
          forgetReplaced(record, key); // our own value is the cloud's now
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
            if (pageRevisions && isOwnEntry(entry)) pageRevisions[c.part_key] = c.revision;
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
    let changedLocal = false;
    if (result.needPull) {
      await queueLocked();
      changedLocal = (await pullLocked()).changedLocal;
    }
    return { status: result.status, changedLocal };
  }

  // ---------------------------------------------------------------- first run

  /**
   * How a legacy device's local save stands against the cloud, from the whole-save hash the
   * old engine stored when it last synced (`tos_cloud_lastSyncedHash`):
   * - 'behind': local == last synced != cloud (only the cloud changed since);
   * - 'ahead': cloud == last synced (only this device changed since, or nothing did);
   * - 'unknown': both changed, or there is no hash.
   * The cloud's hash is taken over its assembled parts. A hash from before #216 (stepper
   * outputs in the form) matches neither side, so it is 'unknown': the backup path.
   * The old hash names no account. 'behind' also needs the cloud to know every part this
   * device has (live or deleted): a part the cloud never had means the local save isn't a past
   * version of this account's (say, another account last synced this browser), so it takes the
   * backup path rather than being merged in silently.
   * @param {Object} snapshot the local snapshot, as uploaded
   * @param {Map<string, *>} cloudLive the cloud's live parts
   * @param {Set<string>} cloudKeys every part key the cloud has, deleted ones included
   * @returns {'behind'|'ahead'|'unknown'}
   */
  function classifyLegacyFirstRun(snapshot, cloudLive, cloudKeys) {
    const lastHash = getLastSyncedHash();
    if (!lastHash) return 'unknown';
    const cloudHash = snapshotHash(partsToSnapshot(cloudLive, null));
    if (cloudHash === lastHash) return 'ahead';
    if (snapshotHash(snapshot) !== lastHash) return 'unknown';
    const unknownToCloud = [...snapshotToParts(snapshot).keys()]
      .some(key => isSendablePartKey(key) && !cloudKeys.has(key));
    return unknownToCloud ? 'unknown' : 'behind';
  }

  /**
   * Inside the lock, for a user with no sync record on this device. A browser the old engine
   * synced is classified by its last-synced hash (classifyLegacyFirstRun):
   * - ahead: upload the parts that differ from the cloud, on the cloud's revisions; no backup;
   * - behind: take the cloud for every part it has; no backup;
   * - otherwise (Stage 2's rule): if any local part differs from the cloud's, back the local
   *   save up first; then take the cloud for every part it has.
   * When taking the cloud, the parts only this device has are uploaded.
   * The record is saved only once all of that succeeded, so a failed first run is retried
   * from scratch.
   * @returns {Promise<string>} the engine status afterwards
   */
  async function firstRunLocked() {
    // Another account's local save is never adopted: syncLocked switches accounts first.
    if (belongsToAnotherAccount()) return await syncLocked();
    let record = await loadSyncRecord(userId);
    if (pageRevisions === null) capturePageRevisions(record);
    if (writeGateClosed(record)) return 'blocked';
    if (localSaveNotMigrated(record)) return getStatus().state;

    const res = await getChanges(supabase, 0);
    record = await loadSyncRecord(userId);
    if (!record.isNew) return await syncLocked(); // finished meanwhile (can't happen under the lock)
    if (res.offline) {
      setState('offline', record);
      return 'offline';
    }
    if (res.error) {
      console.error('Cloud sync: fetching the cloud save failed.', res.error);
      setState('error', record);
      return 'error';
    }
    const cloud = res.data || {};
    if (Number.isInteger(cloud.schema_version) && cloud.schema_version > SCHEMA_VERSION) {
      setState('blocked', record);
      return 'blocked';
    }

    const cloudParts = Array.isArray(cloud.parts) ? cloud.parts : [];
    const cloudLive = new Map(cloudParts.filter(p => !p.deleted).map(p => [p.part_key, p.value]));
    const cloudRevision = new Map(cloudParts.map(p => [p.part_key, p.revision]));
    const snapshot = await buildLocalSnapshot();
    const localParts = snapshotToParts(snapshot);
    const differs = [...localParts].some(([key, value]) => cloudLive.has(key) && !partsEqual(value, cloudLive.get(key)));
    const standing = classifyLegacyFirstRun(snapshot, cloudLive, new Set(cloudRevision.keys()));

    let backupId = null;
    if (differs && standing === 'unknown') {
      const backup = await callRpc(supabase, 'tos_create_backup', {
        p_snapshot: snapshot, p_reason: 'collision', p_device: deviceId
      });
      if (backup.offline || backup.error || backup.data === null || backup.data === undefined) {
        console.error('Cloud sync: backing up this device\'s save failed; nothing was changed.', backup.error);
        setState(backup.offline ? 'offline' : 'error', record);
        return backup.offline ? 'offline' : 'error';
      }
      if (canonicalJSON((await buildLocalSnapshot()).data) !== canonicalJSON(snapshot.data)) {
        console.error('Cloud sync: the save changed during the first-run backup; trying again next time.');
        setState('error', record);
        return 'error';
      }
      backupId = backup.data;
    }

    const recordCloudBase = () => {
      record.base = {};
      for (const part of cloudParts) {
        record.base[part.part_key] = part.deleted
          ? { revision: part.revision, value: null, deleted: true }
          : { revision: part.revision, value: part.value };
      }
      record.knownRevision = Number(cloud.revision) || 0;
      record.schemaVersion = Number.isInteger(cloud.schema_version) ? cloud.schema_version : null;
    };
    const warnUnsendable = (key) => {
      if (warnedUnsendable.has(key)) return;
      warnedUnsendable.add(key);
      console.warn(`Cloud sync: "${key}" can't be synced (its name contains a "."); it stays on this device only.`);
    };
    const finish = async ({ uploads, wrote }) => {
      record.outbox = Object.keys(uploads).length > 0
        ? [{ id: newSyncId(), createdAt: new Date().toISOString(), parts: uploads }]
        : [];
      if (wrote) {
        try {
          await writeSnapshotLocally(snapshotForWrite(wrote.merged, [...cloudLive.keys()], cloud.schema_version));
        } catch (err) {
          console.error('Cloud sync: could not write the cloud save locally.', err);
          setState('blocked', record);
          return 'blocked';
        }
      }
      await saveSyncRecord(record);
      // This browser's save now belongs to this account (another account won't start on it).
      setLastSyncedUserId(userId);
      setState('synced', record);
      if (backupId !== null) notice({ kind: 'collision', backupId });
      if (wrote) hooks.onLocalChanged({ reason: 'first-run' });
      await flushThenCatchUpLocked();
      return getStatus().state;
    };

    if (standing === 'ahead') {
      // Only this device changed since the last sync: what differs goes up on the cloud's
      // revisions (a part the cloud has and this device cleared goes up deleted).
      const uploads = {};
      for (const [key, value] of localParts) {
        if (cloudLive.has(key) && partsEqual(value, cloudLive.get(key))) {
          pageRevisions[key] = cloudRevision.get(key);
          continue;
        }
        if (!isSendablePartKey(key)) { warnUnsendable(key); continue; }
        uploads[key] = { base_revision: cloudRevision.get(key) ?? 0, value };
      }
      for (const key of cloudLive.keys()) {
        if (!localParts.has(key) && isSendablePartKey(key)) {
          uploads[key] = { base_revision: cloudRevision.get(key), deleted: true };
        }
      }
      recordCloudBase();
      return await finish({ uploads, wrote: null });
    }

    // Take the cloud for every part it has (keeping this device's inline covers).
    const local = snapshotToParts(await buildLocalSnapshot({ stripImages: false }));
    const merged = new Map(local);
    let wrote = false;
    for (const [key, value] of cloudLive) {
      const incoming = keepLocalCovers(key, value, local.get(key));
      if (partsEqual(incoming, local.get(key))) {
        // This page already shows the cloud's value: it is current for this part.
        pageRevisions[key] = cloudRevision.get(key);
      } else {
        wrote = true;
        // Never synced, so based on nothing: written back, it can only clash.
        noteReplaced(record, key, localParts.get(key), 0);
      }
      merged.set(key, incoming);
    }
    recordCloudBase();

    // Upload what only this device has. Behind (this device unchanged since the last sync), a
    // part the cloud holds only as a tombstone was deleted elsewhere since: it goes here too.
    // Otherwise a tombstone counts as local-only: its value comes back (based on the
    // tombstone's revision), no notice.
    const uploads = {};
    for (const [key, value] of localParts) {
      if (cloudLive.has(key)) continue;
      if (standing === 'behind' && cloudRevision.has(key)) {
        merged.delete(key);
        wrote = true;
        continue;
      }
      if (!isSendablePartKey(key)) { warnUnsendable(key); continue; }
      uploads[key] = { base_revision: cloudRevision.get(key) ?? 0, value };
    }
    leaveUnchangedTransactions(merged, local);
    return await finish({ uploads, wrote: wrote ? { merged } : null });
  }

  // ---------------------------------------------------------------- accounts

  /**
   * This browser's local save last synced with another account. Until switchAccountLocked has
   * replaced it, nothing of it is read into, or sent to, this account.
   */
  function belongsToAnotherAccount() {
    const last = getLastSyncedUserId();
    return Boolean(last && last !== userId);
  }

  /**
   * Nothing may be read into, or sent for, this account right now: the local save belongs to
   * another account, or the shared client is signed in as another one (another tab signed in
   * and this tab hasn't stopped its engine yet; every RPC would act for that account).
   */
  async function notThisAccount() {
    return belongsToAnotherAccount() || !(await isSessionUser());
  }

  /** The signed-in account is this engine's (a tab whose engine missed a sign-out must not act). */
  async function isSessionUser() {
    try {
      const { data } = await supabase.auth.getSession();
      return data?.session?.user?.id === userId;
    } catch (_e) {
      return false;
    }
  }

  /**
   * Inside the lock: the local save belongs to `previousUserId`; this account takes over.
   * 1. The previous account's unsynced work (queued, or saved but not queued) is kept on its
   *    own record as a pending backup, uploaded when it next starts here.
   * 2. This account's cloud save (or an empty save) replaces the local save.
   * 3. This browser's last account becomes this one.
   * The cloud save is fetched first: offline, or a save from a newer build, changes nothing.
   * The local save is only replaced before the sheet renders (inside the pre-render gate). A
   * page already showing the previous account's save would write it back (its form autosave),
   * so it reloads instead, and the reloaded page switches before it renders.
   * Known gap: a page that dies between writing the new save and recording the new account
   * leaves the new account's save looking like the previous one's (a pending backup of it).
   * @returns {Promise<'switched'|'reload'|'offline'|'error'|'blocked'>}
   */
  async function switchAccountLocked(previousUserId) {
    if (!(await isSessionUser())) return 'error';
    const res = await getChanges(supabase, 0);
    if (res.offline) {
      setState('offline');
      return 'offline';
    }
    if (res.error) {
      console.error('Cloud sync: fetching this account\'s cloud save failed.', res.error);
      setState('error');
      return 'error';
    }
    const cloud = res.data || {};
    if (Number.isInteger(cloud.schema_version) && cloud.schema_version > SCHEMA_VERSION) {
      setState('blocked');
      return 'blocked';
    }
    if (!isSchemaWriteSafe()) {
      setState('blocked');
      return 'blocked';
    }
    if (!isInitialPullPending()) {
      setState('saving');
      requestRefresh();
      return 'reload';
    }

    // 1. The previous account's unsynced work stays its own.
    const previous = await loadSyncRecord(previousUserId);
    const localSnapshot = await buildLocalSnapshot();
    const localParts = snapshotToParts(localSnapshot);
    const unqueued = diffParts(localParts, expectedParts(previous));
    const unsynced = previous.isNew || previous.outbox.length > 0
      || [...unqueued.changed, ...unqueued.deleted].some(isSendablePartKey);
    if (unsynced) {
      const pending = Array.isArray(previous.pendingBackups) ? previous.pendingBackups : [];
      const newest = pending[pending.length - 1];
      // A retried switch (the last one failed after this step) adds no copy of the same save.
      if (!newest || canonicalJSON(newest.snapshot.data) !== canonicalJSON(localSnapshot.data)) {
        previous.pendingBackups = [...pending, { snapshot: localSnapshot, createdAt: new Date().toISOString() }]
          .slice(-PENDING_BACKUPS_CAP);
      }
    }
    if (unsynced || !previous.isNew) {
      // Its queued work is in the pending backup now; the next switch back rebuilds the rest.
      previous.outbox = [];
      previous.replaced = {};
      await saveSyncRecord(previous);
    }

    // 2. This account's save replaces the local one (nothing of the previous one is kept).
    const cloudParts = Array.isArray(cloud.parts) ? cloud.parts : [];
    const merged = emptySaveParts();
    const incomingKeys = [];
    for (const part of cloudParts) {
      if (part.deleted) continue;
      merged.set(part.part_key, part.value);
      incomingKeys.push(part.part_key);
    }
    // A save made (by another tab) since the pending backup isn't in it: try again next sync.
    if (canonicalJSON((await buildLocalSnapshot()).data) !== canonicalJSON(localSnapshot.data)) {
      console.error('Cloud sync: the save changed while switching accounts; trying again next time.');
      setState('error');
      return 'error';
    }
    // A sprint in progress and its setup live outside the save. They go before the write: another
    // tab's timer could otherwise credit the previous account's sprint to this account's save.
    const putSprintBack = clearSprintRecords();
    try {
      await writeSnapshotLocally(snapshotForWrite(merged, incomingKeys, cloud.schema_version));
    } catch (err) {
      putSprintBack();
      console.error('Cloud sync: could not write this account\'s save locally.', err);
      setState('blocked');
      return 'blocked';
    }
    // 3. The local save is this account's now (recorded at once, before anything else).
    setLastSyncedUserId(userId);
    try {
      localStorage.removeItem(LAST_SYNCED_HASH_KEY); // the old engine's hash was the previous save's
    } catch (_e) {
      // Storage unavailable: nothing to forget.
    }

    const record = await loadSyncRecord(userId);
    record.base = {};
    for (const part of cloudParts) {
      record.base[part.part_key] = part.deleted
        ? { revision: part.revision, value: null, deleted: true }
        : { revision: part.revision, value: part.value };
    }
    record.knownRevision = Number(cloud.revision) || 0;
    record.schemaVersion = Number.isInteger(cloud.schema_version) ? cloud.schema_version : null;
    record.outbox = [];
    record.replaced = {};
    await saveSyncRecord(record);
    capturePageRevisions(record); // the sheet hasn't rendered: it will show this save
    setState('synced', record);
    hooks.onLocalChanged({ reason: 'account-switch' });
    return 'switched';
  }

  /**
   * Inside the lock: upload this account's pending backups (its unsynced work from before
   * another account took over this browser), oldest first, with reason `account_switch`.
   * A failure keeps the rest for the next sync; it doesn't stop this one.
   */
  async function uploadPendingBackupsLocked() {
    const pending = (await loadSyncRecord(userId)).pendingBackups;
    if (!Array.isArray(pending) || pending.length === 0) return;
    const uploaded = new Set();
    for (const entry of pending) {
      const res = await callRpc(supabase, 'tos_create_backup', {
        p_snapshot: entry.snapshot, p_reason: 'account_switch', p_device: deviceId
      });
      if (res.offline) break; // the rest wait too
      if (res.error || res.data === null || res.data === undefined) {
        // Kept for the next sync; a refused one doesn't hold back the others.
        console.error('Cloud sync: backing up the work from before the account switch failed; it is kept for the next sync.', res.error);
        continue;
      }
      uploaded.add(entry.createdAt);
    }
    if (uploaded.size === 0) return;
    const record = await loadSyncRecord(userId);
    const rest = (record.pendingBackups || []).filter(entry => !uploaded.has(entry.createdAt));
    if (rest.length > 0) record.pendingBackups = rest;
    else delete record.pendingBackups;
    await saveSyncRecord(record);
  }

  /**
   * Inside the lock: the full sync. Pending account-switch backups go up first; a local save
   * that belongs to another account is switched over; then the first run for a new record,
   * else queue, pull, flush.
   */
  async function syncLocked() {
    // Another tab signed another account in: this engine is about to stop. Send nothing.
    if (!(await isSessionUser())) return getStatus().state;
    await uploadPendingBackupsLocked();
    if (belongsToAnotherAccount()) {
      const switched = await switchAccountLocked(getLastSyncedUserId());
      if (switched !== 'switched') return getStatus().state;
    }
    const record = await loadSyncRecord(userId);
    if (record.isNew) return await firstRunLocked();
    await queueLocked();
    await pullLocked();
    await flushThenCatchUpLocked();
    return getStatus().state;
  }

  // ---------------------------------------------------------------- restore

  /**
   * A backup's save as parts at this build's schema, or null when it is from a newer build.
   * State from an older build is migrated from the backup's version (as a cloud snapshot's
   * would be), retired form fields are dropped, and the review is healed like any applied save.
   * @param {{version: number|null, data: Object}} snapshot
   * @returns {Map<string, *>|null}
   */
  function backupToParts(snapshot) {
    const version = Number.isInteger(snapshot.version) ? snapshot.version : null;
    if (version !== null && version > SCHEMA_VERSION) return null;
    const data = snapshot.data && typeof snapshot.data === 'object' ? snapshot.data : {};
    const state = data.characterState && typeof data.characterState === 'object' ? data.characterState : {};
    // Over an empty save: a state key the backup lacks is reset (locally and in the cloud) rather
    // than left as it is here, where the next queue would send it back up.
    const parts = emptySaveParts();
    for (const [key, value] of snapshotToParts({
      data: {
        formData: stripRetiredFormFields(data.formData && typeof data.formData === 'object' ? data.formData : {}),
        characterState: healTidyStatus(migrateState(state, version !== null ? { fromVersion: version } : {})),
        monthlyCompletedBooks: Array.isArray(data.monthlyCompletedBooks) ? data.monthlyCompletedBooks : []
      }
    })) {
      parts.set(key, value);
    }
    return parts;
  }

  /**
   * Inside the lock: restore backup `backupId` (see restoreBackup). Every failure leaves the
   * local save and the cloud as they were, apart from the `before_restore` backup.
   * Known limit: the server keeps the newest 5 backups, so the `before_restore` backup can
   * push out the oldest one. Restoring that one still works (it was fetched first), but if the
   * restore then fails it can't be tried again.
   * @returns {Promise<{status: 'restored'|'offline'|'blocked'|'reload'|'error'}>}
   */
  async function restoreLocked(backupId) {
    if (await notThisAccount()) return { status: 'error' };
    // 1. What waits goes up first, so the backup below holds it and nothing sent later clashes.
    await queueLocked();
    const flushed = await flushThenCatchUpLocked();
    if (flushed.status === 'offline') return { status: 'offline' };
    if (flushed.status === 'blocked') return { status: 'blocked' };
    // A clash (backed up, the cloud taken), a catch-up pull that changed this save, or a set
    // still waiting: this page is about to reload or isn't current. Nothing is restored.
    // A clash (backed up, the cloud taken) or a set still waiting: nothing is restored.
    if ((flushed.status !== 'idle' && flushed.status !== 'applied')
      || (await loadSyncRecord(userId)).outbox.length > 0) {
      return { status: 'error' };
    }
    // This page shows a save older than the local one: it has to reload before a restore.
    if (pendingReload || reloaded) return { status: 'reload' };
    if (!isSchemaWriteSafe()) return { status: 'blocked' };

    // The backup, refused before anything is written if this build can't read it.
    const fetched = await callRpc(supabase, 'tos_get_backup', { p_id: backupId });
    if (fetched.offline) return { status: 'offline' };
    if (fetched.error || !fetched.data || typeof fetched.data !== 'object') {
      console.error('Cloud sync: fetching the backup failed.', fetched.error);
      return { status: 'error' };
    }
    const restored = backupToParts(fetched.data);
    if (restored === null) return { status: 'blocked' };

    // 2. The current save, kept.
    const current = await buildLocalSnapshot();
    const kept = await callRpc(supabase, 'tos_create_backup', {
      p_snapshot: current, p_reason: 'before_restore', p_device: deviceId
    });
    if (kept.offline) return { status: 'offline' };
    if (kept.error || kept.data === null || kept.data === undefined) {
      console.error('Cloud sync: backing up the current save before the restore failed.', kept.error);
      return { status: 'error' };
    }

    // 3-5. The backup's differences from the cloud, as one change set on the cloud's revisions.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const res = await getChanges(supabase, 0);
      if (res.offline) return { status: 'offline' };
      if (res.error) {
        console.error('Cloud sync: fetching the cloud save for the restore failed.', res.error);
        return { status: 'error' };
      }
      const cloud = res.data || {};
      if (Number.isInteger(cloud.schema_version) && cloud.schema_version > SCHEMA_VERSION) return { status: 'blocked' };
      const cloudParts = Array.isArray(cloud.parts) ? cloud.parts : [];
      const cloudLive = new Map(cloudParts.filter(p => !p.deleted).map(p => [p.part_key, p.value]));
      const cloudRevision = new Map(cloudParts.map(p => [p.part_key, p.revision]));
      const changes = [];
      for (const [key, value] of restored) {
        if (!isSendablePartKey(key) || (cloudLive.has(key) && partsEqual(value, cloudLive.get(key)))) continue;
        changes.push({ part_key: key, base_revision: cloudRevision.get(key) ?? 0, value });
      }
      for (const key of cloudLive.keys()) {
        if (!restored.has(key)) changes.push({ part_key: key, base_revision: cloudRevision.get(key), deleted: true });
      }
      changes.sort((a, b) => (a.part_key < b.part_key ? -1 : a.part_key > b.part_key ? 1 : 0));

      let revision = Number(cloud.revision) || 0;
      if (changes.length > 0) {
        const applied = await callRpc(supabase, 'tos_apply_change_set', {
          p_changes: changes, p_device: deviceId, p_client_schema: SCHEMA_VERSION
        });
        if (applied.offline) return { status: 'offline' };
        if (applied.error) {
          console.error('Cloud sync: uploading the restored save failed.', applied.error);
          return { status: 'error' };
        }
        const result = applied.data || {};
        if (result.status === 'conflict') continue; // another device wrote in between: once more
        if (result.status === 'schema_blocked') return { status: 'blocked' };
        if (result.status !== 'applied') {
          console.error(`Cloud sync: the cloud refused the restored save (${result.status}).`);
          return { status: 'error' };
        }
        revision = Number(result.revision);
      }

      // 6. The cloud holds the backup now: write it here, then reload.
      const record = await loadSyncRecord(userId);
      record.base = {};
      for (const part of cloudParts) {
        record.base[part.part_key] = part.deleted
          ? { revision: part.revision, value: null, deleted: true }
          : { revision: part.revision, value: part.value };
      }
      for (const change of changes) {
        record.base[change.part_key] = change.deleted
          ? { revision, value: null, deleted: true }
          : { revision, value: change.value };
      }
      // Our set landed right after the cloud we read: caught up. Otherwise the next pull is.
      record.knownRevision = changes.length === 0 || revision === (Number(cloud.revision) || 0) + 1
        ? revision
        : Number(cloud.revision) || 0;
      record.schemaVersion = Math.max(Number.isInteger(cloud.schema_version) ? cloud.schema_version : 0, SCHEMA_VERSION);
      record.outbox = [];
      record.replaced = {};
      const restoredInCloud = () => {
        // The reloaded page's sync brings the restore here: its pull writes every part newer
        // than the old record's base, and an edit made meanwhile goes up as an edit (or, if it
        // clashes, into a backup).
        broadcastChanged();
        reloadAfterRestore();
        return { status: 'restored' };
      };
      if (canonicalJSON((await buildLocalSnapshot()).data) !== canonicalJSON(current.data)) {
        // Saved here while the restore was out: never overwritten unseen.
        return restoredInCloud();
      }
      const local = snapshotToParts(await buildLocalSnapshot({ stripImages: false }));
      const merged = new Map();
      for (const [key, value] of restored) merged.set(key, keepLocalCovers(key, value, local.get(key)));
      for (const [key, value] of local) {
        if (!isSendablePartKey(key)) merged.set(key, value);
      }
      try {
        await writeSnapshotLocally(snapshotForWrite(merged, [], SCHEMA_VERSION));
      } catch (err) {
        console.error('Cloud sync: could not write the restored save here; the reloaded page brings it from the cloud.', err);
        return restoredInCloud();
      }
      await saveSyncRecord(record);
      flushRefused = false;
      setState('synced', record);
      broadcastChanged();
      reloadAfterRestore();
      return { status: 'restored' };
    }
    console.error('Cloud sync: the restore clashed twice with another device\'s changes; nothing was restored.');
    return { status: 'error' };
  }

  // ---------------------------------------------------------------- lifecycle

  let started = false;
  let stopped = false;
  let pendingReload = false;
  let reloaded = false;
  let pendingNoticeSent = false;
  let debounceTimer = null;
  let quietTimer = null;
  let pollTimer = null;
  let channel = null;
  const listeners = [];

  function listen(target, type, handler) {
    target.addEventListener(type, handler);
    listeners.push(() => target.removeEventListener(type, handler));
  }

  /** Run a locked operation from a trigger: never throws, never runs after stop(). */
  function runFromTrigger(fn) {
    // A page that is reloading syncs as it starts again, not now.
    if (stopped || reloaded) return Promise.resolve();
    return runExclusiveSync(async () => {
      if (stopped || reloaded) return;
      await fn();
    }).catch((err) => {
      console.error('Cloud sync failed.', err);
      setState('error');
    });
  }

  const TEXT_INPUT_TYPES = new Set(['', 'text', 'search', 'email', 'number', 'tel', 'url', 'password',
    'date', 'datetime-local', 'month', 'time', 'week']);

  /** A focused text-type field, or an open sheet: a reload now would throw the player's edit away. */
  function isMidEdit() {
    const active = document.activeElement;
    if (active && active !== document.body) {
      const tag = active.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (tag === 'INPUT' && TEXT_INPUT_TYPES.has((active.getAttribute('type') || '').toLowerCase())) return true;
      if (active.closest && active.closest('[contenteditable]:not([contenteditable="false"])')) return true;
    }
    return Boolean(document.querySelector('.sheet[role="dialog"]:not([hidden])'));
  }

  function doReload() {
    if (reloaded) return;
    reloaded = true;
    pendingReload = false;
    setState('reloading'); // the pill says so just before the page goes
    reload();
  }

  const canReloadNow = () => pendingReload && !stopped && !reloaded
    && document.visibilityState !== 'hidden' && !isMidEdit();

  /**
   * The edit is over (focus left, a click, the tab came back): once the page has been quiet
   * for RELOAD_QUIET_MS (longer than the form autosave's debounce), queue whatever this stale
   * page saved, still with its old page revisions, and only then reload. Otherwise the
   * reloaded page would diff those stale writes against the newer revisions and apply them.
   */
  function scheduleDeferredReload() {
    if (!pendingReload || stopped || reloaded) return;
    if (document.visibilityState !== 'hidden' && isMidEdit() && !pendingNoticeSent) {
      pendingNoticeSent = true;
      notice({ kind: 'remote-update-pending' });
    }
    if (quietTimer !== null) clearTimeout(quietTimer);
    quietTimer = setTimeout(async () => {
      quietTimer = null;
      if (!canReloadNow()) return;
      let queued = false;
      await runFromTrigger(async () => { await queueLocked(); queued = true; });
      // If queueing failed, stay (stale but safe); the next edit's end or trigger tries again.
      if (queued && canReloadNow()) doReload();
    }, RELOAD_QUIET_MS);
  }

  /** Something was typed or saved: a waiting reload waits for quiet again. */
  function deferPendingReload() {
    if (quietTimer !== null) scheduleDeferredReload();
  }

  /** Local storage changed under this page (this engine's pull, or another tab). */
  function requestRefresh() {
    if (stopped || reloaded) return;
    // Before the first render the sheet will load the new save itself.
    if (isInitialPullPending()) return;
    if (document.visibilityState === 'hidden') {
      pendingReload = true;
      return;
    }
    if (isMidEdit()) {
      pendingReload = true;
      if (!pendingNoticeSent) {
        pendingNoticeSent = true;
        notice({ kind: 'remote-update-pending' });
      }
      return;
    }
    // Not mid-edit, inside the lock: any unqueued local edit was kept out of this pull
    // (pullLocked's `touched`) with its old base, so the reloaded page queues it as a clash.
    doReload();
  }

  function broadcastChanged() {
    if (!channel) return;
    try {
      channel.postMessage({ type: 'changed', userId, tabId });
    } catch (_e) {
      // A closed channel: nothing to tell.
    }
  }

  /**
   * A restore asked for by the player reloads even mid-edit (they're in the Cloud sheet), once
   * its result has shown for a moment.
   */
  function reloadAfterRestore() {
    pendingReload = true;
    setTimeout(() => {
      if (!stopped) doReload();
    }, restoreReloadMs);
  }

  hooks.onLocalChanged = () => {
    broadcastChanged();
    requestRefresh();
  };
  hooks.onPushed = () => {
    broadcastChanged();
  };

  function installTriggers() {
    listen(window, 'tos:localStateChanged', (event) => {
      stampOwnWrite(event && event.detail);
      dirty = true;
      emitStatus();
      deferPendingReload();
      if (debounceTimer !== null) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void runFromTrigger(async () => {
          if (waitingForMigration) {
            // The sheet just migrated the save: now catch up in full.
            if (!pendingReload) await syncLocked();
            return;
          }
          const record = await loadSyncRecord(userId);
          if (record.isNew) {
            // No first run yet (it failed offline): run it now rather than wait for the poll.
            if (!pendingReload) await firstRunLocked();
            return;
          }
          await queueLocked();
          // A page waiting to reload is stale: its sets wait (with its old base revisions)
          // for the reloaded page's flush, so they end up as one backup at worst.
          if (!pendingReload) await flushThenCatchUpLocked();
        });
      }, debounceMs);
    });
    listen(document, 'visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        void runFromTrigger(() => queueLocked());
      } else if (pendingReload) {
        // No sync first: the reloaded page syncs as it starts.
        scheduleDeferredReload();
      } else {
        void runFromTrigger(() => syncLocked());
      }
    });
    listen(window, 'pagehide', () => {
      void runFromTrigger(() => queueLocked());
    });
    listen(window, 'online', () => {
      if (!pendingReload) void runFromTrigger(() => flushThenCatchUpLocked());
    });
    const onEditMaybeOver = () => {
      if (pendingReload) scheduleDeferredReload();
    };
    listen(document, 'focusout', onEditMaybeOver);
    listen(document, 'click', onEditMaybeOver);
    listen(document, 'input', deferPendingReload);
    pollTimer = setInterval(() => {
      if (!pendingReload) void runFromTrigger(() => syncLocked());
    }, pollMs);

    if (typeof BroadcastChannel === 'function') {
      try {
        channel = new BroadcastChannel('tos-sync');
        channel.onmessage = (event) => {
          const msg = event && event.data;
          if (msg && msg.type === 'changed' && msg.userId === userId && msg.tabId !== tabId) requestRefresh();
        };
      } catch (_e) {
        channel = null;
      }
    }
  }

  // ---------------------------------------------------------------- public

  const engine = {
    /**
     * Start syncing this user's save: sync once (pending account-switch backups, the account
     * switch, the first run for a new record), capture the page's revisions, then install the
     * triggers.
     * @returns {Promise<'ready'|'offline'|'blocked'|'action-needed'>}
     */
    async start() {
      if (started) return toStartResult(getStatus().state);
      started = true;
      stopped = false;
      await runFromTrigger(() => syncLocked());
      await runFromTrigger(async () => {
        const record = await loadSyncRecord(userId);
        // The sheet hasn't loaded yet, so it will show the save as it is now.
        if (isInitialPullPending()) capturePageRevisions(record);
        // A record from before the last account was remembered: this account's save. (Never
        // while the local save still belongs to another account: the switch didn't happen.)
        if (!record.isNew && !getLastSyncedUserId()) setLastSyncedUserId(userId);
      });
      if (!stopped) installTriggers();
      return toStartResult(getStatus().state);
    },
    /** Remove every listener, timer and channel. */
    stop() {
      stopped = true;
      started = false; // a later start() on this engine starts again
      if (debounceTimer !== null) clearTimeout(debounceTimer);
      debounceTimer = null;
      if (quietTimer !== null) clearTimeout(quietTimer);
      quietTimer = null;
      if (pollTimer !== null) clearInterval(pollTimer);
      pollTimer = null;
      listeners.splice(0).forEach(off => off());
      if (channel) {
        try { channel.close(); } catch (_e) { /* already closed */ }
        channel = null;
      }
    },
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
      return runExclusiveSync(async () => ({ status: (await flushThenCatchUpLocked()).status }));
    },
    /** Queue, then pull, then flush (the first run for a new record), in one turn of the lock. */
    syncNow() {
      return runExclusiveSync(async () => {
        await syncLocked();
        return getStatus();
      });
    },
    /**
     * Restore backup `backupId`: flush, back up the current save (`before_restore`), send the
     * backup's differences from the cloud as one change set on the cloud's revisions (once more
     * on a conflict), write it here and reload.
     * @param {number} backupId
     * @returns {Promise<{status: 'restored'|'offline'|'blocked'|'error'}>}
     */
    restoreBackup(backupId) {
      return runExclusiveSync(() => restoreLocked(backupId)).catch((err) => {
        console.error('Cloud sync: the restore failed.', err);
        return { status: 'error' };
      });
    },
    /**
     * This account's backups, newest first.
     * @returns {Promise<{status: 'ok', backups: Array<{id, created_at, reason, device_id, bytes}>}|{status: 'offline'|'error'}>}
     */
    async listBackups() {
      const res = await callRpc(supabase, 'tos_list_backups', {});
      if (res.offline) return { status: 'offline' };
      if (res.error) {
        console.error('Cloud sync: listing the backups failed.', res.error);
        return { status: 'error' };
      }
      const backups = (Array.isArray(res.data) ? res.data : [])
        .map(({ id, created_at, reason, device_id, bytes }) => ({ id, created_at, reason, device_id, bytes }))
        .sort((a, b) => b.id - a.id);
      return { status: 'ok', backups };
    },
    /**
     * Before a deliberate change that shrinks the save (the library tidy): is this device's
     * save the cloud's, with nothing waiting? Queues, flushes and pulls; ok only when nothing
     * waits to go up, the pull wrote nothing, no reload is pending and the write gate is open.
     * Call only while holding the sync lock (applyTidy does): it doesn't take it again.
     * @returns {Promise<{ok: true}|{ok: false, reason: 'offline'|'unsynced'|'newer-schema'}>}
     */
    async prepareDeliberateChange() {
      const no = (reason) => ({ ok: false, reason });
      try {
        if (await notThisAccount()) return no('unsynced');
        if (!isSchemaWriteSafe()) return no('newer-schema');
        if ((await loadSyncRecord(userId)).isNew) return no('unsynced');
        await queueLocked();
        const flushed = await flushThenCatchUpLocked();
        if (flushed.status === 'offline') return no('offline');
        if (flushed.status === 'blocked') return no('newer-schema');
        if (flushed.status === 'collision' || flushed.changedLocal) return no('unsynced');
        const pulled = await pullLocked();
        if (pulled.status === 'offline') return no('offline');
        if (pulled.status === 'blocked') return no('newer-schema');
        if (pulled.changedLocal) return no('unsynced');
        if ((await loadSyncRecord(userId)).outbox.length > 0) return no(state === 'offline' ? 'offline' : 'unsynced');
        if (pendingReload || reloaded) return no('unsynced');
        if (!isSchemaWriteSafe()) return no('newer-schema');
        return { ok: true };
      } catch (err) {
        console.error('Cloud sync: the check before a deliberate change failed.', err);
        return no('offline');
      }
    },
    /**
     * Upload a deliberate change (the library tidy wrote it locally): queue and flush. True
     * only when its change set applied; then the declaration is logged (best effort) as a
     * `push` event, "<reason>: books <before>→<after>". Otherwise it stays queued for the
     * next sync. Call only while holding the sync lock (applyTidy does).
     * @param {{ reason: string, booksBefore: number, booksAfter: number }} declaration
     * @returns {Promise<boolean>}
     */
    async pushDeliberateChange({ reason, booksBefore, booksAfter } = {}) {
      try {
        if (await notThisAccount()) return false;
        await queueLocked();
        const flushed = await flushThenCatchUpLocked();
        if (flushed.status !== 'applied' || (await loadSyncRecord(userId)).outbox.length > 0) return false;
        await logSyncEvent(supabase, userId, 'push', {
          schemaVersion: SCHEMA_VERSION,
          detail: `${reason}: books ${booksBefore}→${booksAfter}`
        });
        return true;
      } catch (err) {
        console.error('Cloud sync: uploading a deliberate change failed.', err);
        return false;
      }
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
      stampOwnWrite,
      tabId,
      options: { reload, debounceMs, pollMs, deviceId }
    }
  };
  return engine;
}

function toStartResult(state) {
  if (state === 'action-needed' || state === 'blocked') return state;
  if (state === 'offline' || state === 'error') return 'offline';
  return 'ready';
}
