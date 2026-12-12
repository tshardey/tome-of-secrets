import { getStoredSchemaVersion, isSchemaWriteSafe } from '../character-sheet/dataValidator.js';
import { canonicalJSON, buildLocalSnapshot, schemaGate, writeSnapshotLocally } from './saveSnapshot.js';

// Moved to saveSnapshot.js; re-exported so existing importers keep working.
export { buildLocalSnapshot, schemaGate };

const SYNC_TABLE = 'tos_saves';
const SYNC_EVENTS_TABLE = 'tos_sync_events';
const SYNC_KEY_LAST_HASH = 'tos_cloud_lastSyncedHash';
const SYNC_KEY_LAST_AT = 'tos_cloud_lastSyncedAt';
const SYNC_KEY_LAST_SOURCE = 'tos_cloud_lastSyncedSource';

function hashString(str) {
  // djb2
  let hash = 5381;
  for (let i = 0; i < str.length; i += 1) {
    hash = ((hash << 5) + hash) ^ str.charCodeAt(i);
  }
  // Convert to unsigned base36
  return (hash >>> 0).toString(36);
}

const SCHEMA_BLOCKED_HINT = 'This save was made by a newer Tome of Secrets. Reload to update; cloud sync is paused until then.';
const SAVE_CHANGED_HINT = 'Your save changed in another tab. Reload this tab; cloud sync is paused until then.';

/**
 * The sync result when the schema gate or this tab's write gate is closed, else null.
 * Reads the local version from storage at call time, so it can be rechecked after a prompt.
 * @param {number|null} remoteVersion
 * @returns {{action: 'blocked', detail: string}|null}
 */
function schemaBlock(remoteVersion) {
  if (schemaGate(getStoredSchemaVersion(), remoteVersion) !== 'ok') {
    return { action: 'blocked', detail: SCHEMA_BLOCKED_HINT };
  }
  if (!isSchemaWriteSafe()) {
    return { action: 'blocked', detail: SAVE_CHANGED_HINT };
  }
  return null;
}

export function snapshotHash(snapshot) {
  return hashString(canonicalJSON(snapshot.data));
}

export async function buildUpsertPayload(userId) {
  const snapshot = await buildLocalSnapshot();
  const hash = snapshotHash(snapshot);
  return {
    user_id: userId,
    data: snapshot,
    snapshot_hash: hash,
    schema_version: snapshot.version,
    saved_at: new Date().toISOString()
  };
}

export async function applySnapshot(snapshot) {
  if (!snapshot || !snapshot.data) {
    throw new Error('Invalid snapshot.');
  }
  await writeSnapshotLocally(snapshot);
}

async function getRemoteSave(supabase) {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const session = sessionData?.session;
  if (!session) {
    throw new Error('Not signed in.');
  }
  const userId = session.user.id;

  const { data, error } = await supabase
    .from(SYNC_TABLE)
    .select('data, updated_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  return data || null;
}

async function upsertRemoteSave(supabase, snapshot) {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const session = sessionData?.session;
  if (!session) {
    throw new Error('Not signed in.');
  }
  const userId = session.user.id;
  const hash = snapshotHash(snapshot);

  const { error } = await supabase
    .from(SYNC_TABLE)
    .upsert({
      user_id: userId,
      data: snapshot,
      snapshot_hash: hash,
      schema_version: snapshot.version ?? null,
      saved_at: new Date().toISOString()
    }, { onConflict: 'user_id' });

  if (error) throw error;
}

function getLastSyncedHash() {
  return localStorage.getItem(SYNC_KEY_LAST_HASH) || '';
}

export function getLastSyncedAt() {
  return localStorage.getItem(SYNC_KEY_LAST_AT) || '';
}

export function getLastSyncedSource() {
  return localStorage.getItem(SYNC_KEY_LAST_SOURCE) || '';
}

function setLastSynced(hash, source = '') {
  localStorage.setItem(SYNC_KEY_LAST_HASH, hash);
  localStorage.setItem(SYNC_KEY_LAST_AT, new Date().toISOString());
  if (source) {
    localStorage.setItem(SYNC_KEY_LAST_SOURCE, source);
  }
}

function confirmChoice(message) {
  // Keep this dead-simple for now (solo-dev UX). We can replace with a modal later.
  return window.confirm(message);
}

/**
 * Fire-and-forget: log a sync event to tos_sync_events.
 * Failures are silently ignored so they never break sync.
 */
async function logSyncEvent(supabase, userId, eventType, { snapshotHash: hash, schemaVersion, detail } = {}) {
  try {
    await supabase.from(SYNC_EVENTS_TABLE).insert({
      user_id: userId,
      event_type: eventType,
      snapshot_hash: hash ?? null,
      schema_version: schemaVersion ?? null,
      detail: detail ?? null
    });
  } catch (_e) {
    // Intentionally swallowed — logging must never break sync
  }
}

/**
 * Before a deliberate change that shrinks the save (the library tidy, D10): is the cloud save
 * still the one this device last synced? Reads only; never writes.
 * - ok: the remote hash equals lastSyncedHash (or there is neither a remote save nor a hash);
 * - 'unsynced': the cloud changed since this device last synced ("Sync now" first);
 * - 'offline': the cloud could not be read;
 * - 'newer-schema': a newer build wrote the cloud or local save, or this tab's write gate is closed.
 * @param {Object} supabase
 * @returns {Promise<{ ok: true } | { ok: false, reason: 'unsynced'|'offline'|'newer-schema' }>}
 */
export async function checkReadyForDeliberateChange(supabase) {
  if (schemaBlock(null)) return { ok: false, reason: 'newer-schema' };
  let remoteSnapshot;
  try {
    const remoteRow = await getRemoteSave(supabase);
    remoteSnapshot = remoteRow?.data || null;
  } catch (_err) {
    return { ok: false, reason: 'offline' };
  }
  const remoteVersion = remoteSnapshot && Number.isInteger(remoteSnapshot.version) ? remoteSnapshot.version : null;
  if (schemaBlock(remoteVersion)) return { ok: false, reason: 'newer-schema' };
  const remoteHash = remoteSnapshot ? snapshotHash(remoteSnapshot) : '';
  return remoteHash === getLastSyncedHash() ? { ok: true } : { ok: false, reason: 'unsynced' };
}

/**
 * A manual-class push with an explicit declaration (D10): upload the local save only if the
 * cloud still equals lastSyncedHash, and log `push` with "<reason>: books <before>→<after>".
 * Never throws and never prompts; anything else is `manual_required` and the change uploads
 * with the next sync.
 * @param {Object} supabase
 * @param {{ reason: string, booksBefore: number, booksAfter: number }} declaration
 * @returns {Promise<{ action: 'push'|'manual_required', detail: string }>}
 */
export async function pushDeliberateChange(supabase, { reason, booksBefore, booksAfter } = {}) {
  const manual = (detail) => ({ action: 'manual_required', detail });
  let userId;
  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    userId = sessionData?.session?.user?.id;
  } catch (_err) {
    userId = null;
  }
  if (!userId) return manual('Not signed in.');

  let localSnapshot;
  let remoteSnapshot;
  try {
    localSnapshot = await buildLocalSnapshot();
    const remoteRow = await getRemoteSave(supabase);
    remoteSnapshot = remoteRow?.data || null;
  } catch (err) {
    await logSyncEvent(supabase, userId, 'error', { detail: `deliberate push read failed: ${err.message}` });
    return manual('Could not reach the cloud save.');
  }

  const remoteVersion = remoteSnapshot && Number.isInteger(remoteSnapshot.version) ? remoteSnapshot.version : null;
  const block = schemaBlock(remoteVersion);
  if (block) return manual(block.detail);
  const remoteHash = remoteSnapshot ? snapshotHash(remoteSnapshot) : '';
  if (remoteHash !== getLastSyncedHash()) return manual('The cloud save changed since the last sync.');

  const localHash = snapshotHash(localSnapshot);
  const schemaVersion = localSnapshot.version ?? null;
  try {
    await upsertRemoteSave(supabase, localSnapshot);
  } catch (err) {
    await logSyncEvent(supabase, userId, 'error', { snapshotHash: localHash, schemaVersion, detail: `deliberate push failed: ${err.message}` });
    return manual('Could not upload the cloud save.');
  }
  setLastSynced(localHash, 'manual');
  const detail = `${reason}: books ${booksBefore}→${booksAfter}`;
  await logSyncEvent(supabase, userId, 'push', { snapshotHash: localHash, schemaVersion, detail });
  return { action: 'push', detail };
}

/**
 * Sync algorithm (simple + safe for solo use):
 * - If this device hasn't changed since last sync (hash matches), and remote differs -> pull remote.
 * - If remote matches last sync and local differs -> push local.
 * - If both differ (conflict) -> prompt user.
 * - On first sync -> prompt user.
 */
export async function syncNow(supabase) {
  return await syncNowWithOptions(supabase, { mode: 'manual' });
}

/**
 * Auto-sync is intentionally conservative:
 * - It will auto-push only when remote has not changed since last sync.
 * - It will NOT auto-pull (to avoid surprising overwrites / reloads).
 * - It will NOT prompt; instead it returns a "manual required" result.
 */
export async function syncAuto(supabase) {
  return await syncNowWithOptions(supabase, { mode: 'auto' });
}

async function syncNowWithOptions(supabase, { mode }) {
  // Extract userId early for event logging.
  // getRemoteSave() also calls getSession internally — that's a local cache hit, not a network call.
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const session = sessionData?.session;
  if (!session) {
    throw new Error('Not signed in.');
  }
  const userId = session.user.id;

  let localSnapshot;
  try {
    localSnapshot = await buildLocalSnapshot();
  } catch (err) {
    await logSyncEvent(supabase, userId, 'error', { detail: `buildLocalSnapshot failed: ${err.message}` });
    throw err;
  }

  const localHash = snapshotHash(localSnapshot);
  const lastHash = getLastSyncedHash();
  const schemaVersion = localSnapshot.version ?? null;

  let remoteRow, remoteSnapshot, remoteHash;
  try {
    remoteRow = await getRemoteSave(supabase);
    remoteSnapshot = remoteRow?.data || null;
    remoteHash = remoteSnapshot ? snapshotHash(remoteSnapshot) : '';
  } catch (err) {
    await logSyncEvent(supabase, userId, 'error', {
      snapshotHash: localHash, schemaVersion, detail: `getRemoteSave failed: ${err.message}`
    });
    throw err;
  }

  // Forward compatibility: never push over, or pull from, a save made by a newer build, and
  // never sync from a tab whose save changed under it. Checked before any write or prompt.
  const remoteVersion = remoteSnapshot && Number.isInteger(remoteSnapshot.version) ? remoteSnapshot.version : null;
  const blockedBeforeSync = schemaBlock(remoteVersion);
  if (blockedBeforeSync) return blockedBeforeSync;

  // No remote save yet
  if (!remoteSnapshot) {
    if (mode === 'auto' && !lastHash) {
      return { action: 'manual_required', detail: 'Auto-sync needs an initial manual sync to establish a baseline.' };
    }
    await upsertRemoteSave(supabase, localSnapshot);
    setLastSynced(localHash, mode);
    const result = { action: 'push', detail: 'Created cloud save from local data.' };
    await logSyncEvent(supabase, userId, 'push', { snapshotHash: localHash, schemaVersion, detail: result.detail });
    return result;
  }

  // Exact match
  if (localHash === remoteHash) {
    setLastSynced(localHash, mode);
    const result = { action: 'noop', detail: 'Already in sync.' };
    await logSyncEvent(supabase, userId, 'noop', { snapshotHash: localHash, schemaVersion, detail: result.detail });
    return result;
  }

  // First-time sync (no lastHash) -> ask
  if (!lastHash) {
    if (mode === 'auto') {
      return { action: 'manual_required', detail: 'Cloud save exists. Click “Sync now” once to choose whether to pull or push.' };
    }
    const useRemote = confirmChoice(
      'A cloud save exists, but this device has never synced before.\n\n' +
      'Click OK to REPLACE local data with the cloud save.\n' +
      'Click Cancel to UPLOAD local data and overwrite the cloud save.'
    );

    // Another tab may have migrated or saved while the dialog was open.
    const blockedAfterPrompt = schemaBlock(remoteVersion);
    if (blockedAfterPrompt) return blockedAfterPrompt;

    if (useRemote) {
      await applySnapshot(remoteSnapshot);
      setLastSynced(remoteHash, mode);
      const result = { action: 'pull', detail: 'Replaced local data with cloud save (reload recommended).' };
      await logSyncEvent(supabase, userId, 'conflict_pull', { snapshotHash: remoteHash, schemaVersion, detail: result.detail });
      return result;
    }

    await upsertRemoteSave(supabase, localSnapshot);
    setLastSynced(localHash, mode);
    const result = { action: 'push', detail: 'Overwrote cloud save with local data.' };
    await logSyncEvent(supabase, userId, 'conflict_push', { snapshotHash: localHash, schemaVersion, detail: result.detail });
    return result;
  }

  const localUnchangedSinceLastSync = localHash === lastHash;
  const remoteUnchangedSinceLastSync = remoteHash === lastHash;

  // Local unchanged, remote changed -> pull
  if (localUnchangedSinceLastSync && !remoteUnchangedSinceLastSync) {
    await applySnapshot(remoteSnapshot);
    setLastSynced(remoteHash, mode);
    const result = { action: 'pull', detail: 'Pulled newer cloud save (reload recommended).' };
    await logSyncEvent(supabase, userId, 'pull', { snapshotHash: remoteHash, schemaVersion, detail: result.detail });
    return result;
  }

  // Remote unchanged, local changed -> push
  if (!localUnchangedSinceLastSync && remoteUnchangedSinceLastSync) {
    await upsertRemoteSave(supabase, localSnapshot);
    setLastSynced(localHash, mode);
    const result = { action: 'push', detail: 'Uploaded local changes to cloud save.' };
    await logSyncEvent(supabase, userId, 'push', { snapshotHash: localHash, schemaVersion, detail: result.detail });
    return result;
  }

  // Conflict -> prompt
  if (mode === 'auto') {
    return { action: 'manual_required', detail: 'Both local and cloud changed. Click “Sync now” to resolve.' };
  }
  const useRemote = confirmChoice(
    'Both local and cloud data have changed since the last sync.\n\n' +
    'Click OK to KEEP the cloud save (replace local).\n' +
    'Click Cancel to KEEP local data (overwrite cloud).'
  );

  // Another tab may have migrated or saved while the dialog was open.
  const blockedAfterPrompt = schemaBlock(remoteVersion);
  if (blockedAfterPrompt) return blockedAfterPrompt;

  if (useRemote) {
    await applySnapshot(remoteSnapshot);
    setLastSynced(remoteHash, mode);
    const result = { action: 'pull', detail: 'Conflict resolved in favor of cloud (reload recommended).' };
    await logSyncEvent(supabase, userId, 'conflict_pull', { snapshotHash: remoteHash, schemaVersion, detail: result.detail });
    return result;
  }

  await upsertRemoteSave(supabase, localSnapshot);
  setLastSynced(localHash, mode);
  const result = { action: 'push', detail: 'Conflict resolved in favor of local (cloud overwritten).' };
  await logSyncEvent(supabase, userId, 'conflict_push', { snapshotHash: localHash, schemaVersion, detail: result.detail });
  return result;
}


