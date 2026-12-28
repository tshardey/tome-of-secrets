/**
 * The whole local save as one snapshot: build it from storage, and write one back.
 *
 * Used by the change-set sync engine (syncEngine.js).
 * Snapshot shape (unchanged, read by the server's projections):
 *   { version: int|null, updatedAt: iso, data: { formData: {}, characterState: {}, monthlyCompletedBooks: [] } }
 */
import { safeGetJSON, safeSetJSON } from '../utils/storage.js';
import { STORAGE_KEYS, CHARACTER_STATE_KEYS, TRANSACTION_KEYS, createEmptyCharacterState } from '../character-sheet/storageKeys.js';
import { getStateKey, setStateKey } from '../character-sheet/persistence.js';
import { characterState } from '../character-sheet/state.js';
import { migrateState, stripRetiredFormFields, purgeRetiredStateKeys } from '../character-sheet/dataMigrator.js';
import { saveSchemaVersion, getStoredSchemaVersion, isSchemaWriteSafe, SCHEMA_VERSION } from '../character-sheet/dataValidator.js';
import { healTidyStatus } from './LibraryTidyService.js';

/**
 * Canonical JSON: object keys sorted recursively, so equal values give equal strings
 * whatever order the keys arrived in (Postgres jsonb may return them in a different order).
 * @param {*} value
 * @returns {string}
 */
export function canonicalJSON(value) {
  const canonicalize = (v) => {
    if (v === null || v === undefined) return v;
    if (Array.isArray(v)) return v.map(canonicalize);
    if (typeof v === 'object') {
      const out = {};
      Object.keys(v).sort().forEach((k) => {
        out[k] = canonicalize(v[k]);
      });
      return out;
    }
    return v;
  };

  return JSON.stringify(canonicalize(value));
}

/** Where the old (v1) engine kept the hash of the save it last synced, per browser. */
export const LAST_SYNCED_HASH_KEY = 'tos_cloud_lastSyncedHash';

function hashString(str) {
  // djb2
  let hash = 5381;
  for (let i = 0; i < str.length; i += 1) {
    hash = ((hash << 5) + hash) ^ str.charCodeAt(i);
  }
  // Convert to unsigned base36
  return (hash >>> 0).toString(36);
}

/**
 * The whole-save hash the old engine compared (and stored as the last-synced hash).
 * @param {{data: Object}} snapshot
 * @returns {string}
 */
export function snapshotHash(snapshot) {
  return hashString(canonicalJSON(snapshot.data));
}

/** The hash of the save this browser last synced with the old engine, or ''. */
export function getLastSyncedHash() {
  try {
    return localStorage.getItem(LAST_SYNCED_HASH_KEY) || '';
  } catch (_e) {
    return '';
  }
}

/**
 * Returns true if a string is a base64 data URI (e.g. "data:image/jpeg;base64,...").
 * These can be multi-MB and must not be included in cloud snapshots.
 */
export function isDataUri(value) {
  return typeof value === 'string' && value.startsWith('data:');
}

/**
 * Strip base64 data-URI cover images from the snapshot to keep payload size manageable.
 * HTTP/HTTPS URLs are preserved (they're small and useful for cross-device restore).
 */
export function stripInlineImages(stateData) {
  // Books: { [id]: { cover, ... } }
  if (stateData.books && typeof stateData.books === 'object') {
    const cleaned = {};
    for (const [id, book] of Object.entries(stateData.books)) {
      if (book && isDataUri(book.cover)) {
        cleaned[id] = { ...book, cover: null };
      } else {
        cleaned[id] = book;
      }
    }
    stateData.books = cleaned;
  }

  // Completed/active/discarded quests: [{ coverUrl, ... }]
  for (const key of ['completedQuests', 'activeAssignments', 'discardedQuests']) {
    if (Array.isArray(stateData[key])) {
      stateData[key] = stateData[key].map(quest =>
        quest && isDataUri(quest.coverUrl)
          ? { ...quest, coverUrl: null }
          : quest
      );
    }
  }

  return stateData;
}

/**
 * The local save as a snapshot.
 * @param {{ stripImages?: boolean }} [options] stripImages (default true) replaces local
 *   `data:` covers with null, as uploaded; false keeps them (the engine merges with them).
 * @returns {Promise<{version: number|null, updatedAt: string, data: Object}>}
 */
export async function buildLocalSnapshot({ stripImages = true } = {}) {
  const empty = createEmptyCharacterState();

  const stateData = {};
  for (const key of CHARACTER_STATE_KEYS) {
    stateData[key] = await getStateKey(key, empty[key]);
  }

  // Form data is still in localStorage (small and used by many pages)
  // Retired fields and stepper outputs never leave the device, even before loadState cleans the blob.
  const formData = stripRetiredFormFields(safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {}));
  const monthlyCompletedBooks = safeGetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, []);
  const schemaVersion = localStorage.getItem('tomeOfSecrets_schemaVersion') || null;
  // Note: we intentionally do NOT sync activeCharacterTab. It's UI-only state and can cause
  // confusing "cloud has newer changes" prompts when multiple windows are open.

  // Strip base64 data-URI images from covers to prevent multi-MB payloads.
  // Local state retains the images; only the cloud snapshot is trimmed.
  const syncSafeState = stripImages ? stripInlineImages(stateData) : stateData;

  return {
    version: schemaVersion ? parseInt(schemaVersion, 10) : null,
    updatedAt: new Date().toISOString(),
    data: {
      formData,
      characterState: syncSafeState,
      monthlyCompletedBooks
    }
  };
}

/**
 * Compare the local and cloud save versions with this build's schema.
 * @param {number|null} localVersion - version stored on this device
 * @param {number|null} remoteVersion - version of the cloud snapshot
 * @returns {'ok'|'local-newer'|'remote-newer'}
 */
export function schemaGate(localVersion, remoteVersion) {
  if (Number.isInteger(localVersion) && localVersion > SCHEMA_VERSION) return 'local-newer';
  if (Number.isInteger(remoteVersion) && remoteVersion > SCHEMA_VERSION) return 'remote-newer';
  return 'ok';
}

/**
 * Deep-clone a snapshot value into live character state (plain JSON shapes only).
 * Avoids sharing references with the snapshot object and supports environments
 * without structuredClone (e.g. some test runners).
 */
function cloneStateValue(value) {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch (_e) {
      // Non-cloneable values fall through to JSON round-trip
    }
  }
  return JSON.parse(JSON.stringify(value));
}

/**
 * Write a whole snapshot over the local save, with sync events suppressed.
 * Throws `newer_schema` (writing nothing) when the snapshot or the local save is from a newer
 * build, or this tab's schema write gate is closed.
 * @param {{version: number|null, data: Object}} snapshot
 * @returns {Promise<void>}
 */
export async function writeSnapshotLocally(snapshot) {
  const { data } = snapshot;
  const snapshotVersion = Number.isInteger(snapshot.version) ? snapshot.version : null;

  // Second guard behind the sync gate: never apply a save this build cannot read, nor
  // overwrite a local save from a newer build or one another tab changed under this tab.
  if (schemaGate(getStoredSchemaVersion(), snapshotVersion) !== 'ok' || !isSchemaWriteSafe()) {
    throw new Error('newer_schema');
  }

  // Back-compat: older cloud saves may include activeCharacterTab; ignore it.

  // Suppress events when applying cloud snapshots to prevent sync loops.
  // Retired form fields (Ink Drops, Paper Scraps, journaling) are dropped on the way in.
  safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, stripRetiredFormFields(data.formData || {}), true);
  safeSetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, Array.isArray(data.monthlyCompletedBooks) ? data.monthlyCompletedBooks : [], true);

  // Bring the snapshot's state up to the current schema from the snapshot's own version
  // (e.g. a v17 snapshot loses its retired keys and starts the Fund at $0). A snapshot with
  // no version falls back to the locally stored one, as before.
  // The review can never be hidden by an older snapshot (D9): an Unsorted book keeps it pending.
  const state = healTidyStatus(migrateState(
    data.characterState || {},
    snapshotVersion !== null ? { fromVersion: snapshotVersion } : {}
  ));
  if (snapshotVersion !== null) {
    // The applied state is now at the current schema; record that so the next load does not
    // migrate it a second time from the snapshot's older version.
    saveSchemaVersion();
  }
  await purgeRetiredStateKeys();

  for (const key of CHARACTER_STATE_KEYS) {
    if (key in state && state[key] !== undefined) {
      await setStateKey(key, state[key], true); // suppressEvents = true
      // Keep in-memory characterState aligned with persistence. Otherwise the next
      // saveState() (or any full persist) can overwrite IndexedDB / localStorage
      // with stale RAM — e.g. book box subscription definitions after a cloud pull.
      characterState[key] = cloneStateValue(state[key]);
    }
  }
  // Left as stored (see the sync engine's leaveUnchangedTransactions), but memory still has to match.
  // Read last: a sprint can be credited, or a decoration bought, while any key above is written.
  for (const key of TRANSACTION_KEYS) {
    if (state[key] === undefined) characterState[key] = await getStateKey(key, characterState[key]);
  }
}
