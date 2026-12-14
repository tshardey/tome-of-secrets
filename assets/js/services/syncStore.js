/**
 * Per-user sync record for the change-set engine (cloud save sync, Stage 2), plus this
 * browser's device id and the last account it synced with.
 *
 * SyncRecord = {
 *   userId,
 *   knownRevision: number,          // the cloud save revision this device has caught up to
 *   schemaVersion: number|null,     // the cloud save's schema version, as last seen
 *   base: { [partKey]: { revision, value, deleted?: true } },  // the cloud value last seen
 *   outbox: ChangeSet[],            // change sets not yet accepted, oldest first
 *   replaced?: { [partKey]: [{ revision, value }] }  // local values an engine write overwrote,
 *                                   // newest last, at most 3 (absent means {}): written back
 *                                   // by a stale page, they go up on that old revision
 *   pendingBackups?: [{ snapshot, createdAt }]  // this account's unsynced work from before
 *                                   // another account took over this browser; uploaded as
 *                                   // `account_switch` backups when it next starts here
 * }
 * ChangeSet = {
 *   id, createdAt,
 *   parts: { [partKey]: { base_revision?: number, after?: string, value?: any, deleted?: true,
 *                         by?: string } }  // by: the tab whose page wrote the value
 *                                          // (never sent to the server)
 * }
 *
 * Records live in their own IndexedDB database (`tomeOfSecretsSync`), so the save database's
 * version is untouched. Without IndexedDB (jsdom), an in-memory map stands in.
 * Records are shared by every tab: callers read-modify-write them only inside
 * runExclusiveSync (syncLock.js), re-reading first.
 */

const DB_NAME = 'tomeOfSecretsSync';
const DB_VERSION = 1;
const STORE_NAME = 'users';
const DEVICE_ID_KEY = 'tos_sync_deviceId';
const LAST_USER_KEY = 'tos_sync_lastUserId';

function clone(value) {
  if (value === undefined) return undefined;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch (_e) {
      // fall through to a JSON copy
    }
  }
  return JSON.parse(JSON.stringify(value));
}

function createMemoryBackend() {
  const records = new Map();
  return {
    async get(userId) {
      return clone(records.get(userId));
    },
    async put(record) {
      records.set(record.userId, clone(record));
    }
  };
}

function createIndexedDBBackend() {
  let dbPromise = null;
  const open = () => {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'userId' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        // Let a future version upgrade in another tab proceed; reopen on next use.
        db.onversionchange = () => { db.close(); dbPromise = null; };
        db.onclose = () => { dbPromise = null; };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        reject(request.error || new Error('Failed to open the sync database.'));
      };
    });
    return dbPromise;
  };
  const run = async (mode, fn) => {
    const db = await open();
    return await new Promise((resolve, reject) => {
      let tx;
      try {
        tx = db.transaction(STORE_NAME, mode);
      } catch (err) {
        dbPromise = null; // a closed connection: reopen next time
        reject(err);
        return;
      }
      const req = fn(tx.objectStore(STORE_NAME));
      let result;
      req.onsuccess = () => { result = req.result; };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || req.error || new Error('Sync database request failed.'));
      tx.onabort = () => reject(tx.error || new Error('Sync database transaction aborted.'));
    });
  };
  return {
    async get(userId) {
      return await run('readonly', store => store.get(userId));
    },
    async put(record) {
      await run('readwrite', store => store.put(record));
    }
  };
}

let backend = null;

function hasIndexedDB() {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch (_e) {
    return false; // e.g. a SecurityError in a sandboxed frame
  }
}

function getBackend() {
  if (!backend) {
    backend = hasIndexedDB() ? createIndexedDBBackend() : createMemoryBackend();
  }
  return backend;
}

/**
 * For tests: use this backend ({ get(userId), put(record) }), or null to go back to the
 * default (a fresh in-memory store when IndexedDB is missing).
 * @param {{get: Function, put: Function}|null} next
 */
export function __setSyncStoreBackendForTests(next) {
  backend = next || null;
}

/**
 * This user's sync record. A user with none gets an empty record flagged `isNew: true`.
 * @param {string} userId
 * @returns {Promise<Object>} SyncRecord (a copy: changes are kept only by saveSyncRecord)
 */
export async function loadSyncRecord(userId) {
  const stored = await getBackend().get(userId);
  if (stored) {
    return {
      userId,
      knownRevision: Number.isInteger(stored.knownRevision) ? stored.knownRevision : 0,
      schemaVersion: Number.isInteger(stored.schemaVersion) ? stored.schemaVersion : null,
      base: stored.base && typeof stored.base === 'object' && !Array.isArray(stored.base) ? stored.base : {},
      outbox: Array.isArray(stored.outbox) ? stored.outbox : [],
      ...(stored.replaced && typeof stored.replaced === 'object' && !Array.isArray(stored.replaced)
        ? { replaced: stored.replaced }
        : {}),
      ...(Array.isArray(stored.pendingBackups) && stored.pendingBackups.length > 0
        ? { pendingBackups: stored.pendingBackups }
        : {})
    };
  }
  return { userId, knownRevision: 0, schemaVersion: null, base: {}, outbox: [], isNew: true };
}

/**
 * Store a sync record (`isNew` is not stored).
 * @param {Object} record SyncRecord
 * @returns {Promise<void>}
 */
export async function saveSyncRecord(record) {
  const { isNew: _isNew, ...rest } = record;
  await getBackend().put(clone(rest));
}

let pageDeviceId = null;

function newId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch (_e) {
    // fall through
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * This browser's device id, created once and kept in localStorage.
 * @returns {string}
 */
export function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = newId();
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch (_e) {
    // Storage unavailable: one id for this page.
    if (!pageDeviceId) pageDeviceId = newId();
    return pageDeviceId;
  }
}

/** A fresh id for a change set or a tab. */
export function newSyncId() {
  return newId();
}

/**
 * The account this browser's local save last synced with, or null.
 * @returns {string|null}
 */
export function getLastSyncedUserId() {
  try {
    return localStorage.getItem(LAST_USER_KEY) || null;
  } catch (_e) {
    return null;
  }
}

/**
 * @param {string} userId
 */
export function setLastSyncedUserId(userId) {
  try {
    localStorage.setItem(LAST_USER_KEY, userId);
  } catch (_e) {
    // Storage unavailable: nothing to remember.
  }
}
