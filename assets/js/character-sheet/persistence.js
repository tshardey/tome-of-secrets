import { safeGetJSON, safeRemoveJSON, safeSetJSON } from '../utils/storage.js';
import { LARGE_STATE_KEYS } from './storageKeys.js';
import { isSchemaWriteSafe, announceSchemaChangedElsewhere } from './dataValidator.js';

/**
 * IndexedDB-backed persistence for large state keys.
 *
 * Why this exists:
 * - `localStorage` is synchronous and has a small quota.
 * - IndexedDB is async and has a much larger quota.
 *
 * We route the "big" keys (quests, inventory, etc.) to IndexedDB, and keep
 * smaller, cross-page keys in localStorage for now (step-by-step migration).
 */

const DB_NAME = 'tomeOfSecrets';
const DB_VERSION = 1;
const STORE_NAME = 'state';

// The "big" keys routed to IndexedDB; defined beside the other storage keys (storage.js
// derives its event allowlist from them), re-exported here for existing importers.
export { LARGE_STATE_KEYS };

let dbPromise = null;

function isIndexedDBAvailable() {
    return typeof indexedDB !== 'undefined';
}

function openDB() {
    if (!isIndexedDBAvailable()) {
        return Promise.reject(new Error('IndexedDB is not available in this environment.'));
    }

    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME);
            }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB.'));
    });

    return dbPromise;
}

async function idbGet(key) {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error(`IndexedDB get failed for "${key}".`));
    });
}

async function idbSet(key, value) {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(value, key);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error || new Error(`IndexedDB put failed for "${key}".`));
    });
}

async function idbDelete(key) {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(key);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error || new Error(`IndexedDB delete failed for "${key}".`));
    });
}

/**
 * Schema write gate for every save write (see dataValidator.js). A tab whose save was changed
 * by another tab, or written by a newer build, must not write its stale RAM over it.
 * @returns {boolean} true when this tab may write save data
 */
export function canWriteSave() {
    if (isSchemaWriteSafe()) return true;
    announceSchemaChangedElsewhere();
    return false;
}

/**
 * Write a save key that lives only in localStorage (the character sheet form, the monthly
 * completed books, small character state keys written outside setStateKey), behind the
 * schema write gate.
 * @param {string} key - The storage key
 * @param {*} value - The value to store
 * @param {boolean} suppressEvents - If true, do not emit sync events (default: false)
 * @returns {boolean} True if written, false if refused or failed
 */
export function setSaveJSON(key, value, suppressEvents = false) {
    if (!canWriteSave()) return false;
    return safeSetJSON(key, value, suppressEvents);
}

/**
 * Load a persisted key.
 * - For LARGE_STATE_KEYS: prefer IndexedDB, fallback to localStorage (for pre-migration saves)
 * - For others: localStorage only (for now)
 */
export async function getStateKey(key, defaultValue = null) {
    if (LARGE_STATE_KEYS.has(key) && isIndexedDBAvailable()) {
        try {
            const value = await idbGet(key);
            if (value !== undefined) return value;
        } catch (error) {
            console.warn(`Failed to read "${key}" from IndexedDB, falling back to localStorage.`, error);
        }
    }

    return safeGetJSON(key, defaultValue);
}

/**
 * Persist a key.
 * - For LARGE_STATE_KEYS: write to IndexedDB, and remove legacy localStorage copy if successful
 * - For others: localStorage only (for now)
 * @param {string} key - The storage key
 * @param {*} value - The value to store
 * @param {boolean} suppressEvents - If true, do not emit sync events (default: false)
 * @returns {Promise<boolean>} True if successful, false otherwise
 */
export async function setStateKey(key, value, suppressEvents = false) {
    if (!canWriteSave()) return false;
    if (LARGE_STATE_KEYS.has(key) && isIndexedDBAvailable()) {
        try {
            await idbSet(key, value);
            // Keep localStorage from ballooning / hitting quota
            safeRemoveJSON(key);
            if (!suppressEvents) announceStateKey('indexedDB', key);
            return true;
        } catch (error) {
            console.error(`Failed to write "${key}" to IndexedDB, falling back to localStorage.`, error);
        }
    }

    // localStorage: small keys, or a large key with no (working) IndexedDB. Announced here
    // rather than by safeSetJSON's allowlist, which leaves the large keys to this function.
    const written = safeSetJSON(key, value, true);
    if (written && !suppressEvents) announceStateKey('localStorage', key);
    return written;
}

/** Every setStateKey write names its key, so the sync engine can tell which part changed. */
function announceStateKey(source, key) {
    window.dispatchEvent(new CustomEvent('tos:localStateChanged', { detail: { source, key } }));
}

/**
 * Read, change and write one or more LARGE_STATE_KEYS as one step, so a change another tab makes
 * at the same moment is never lost. With IndexedDB it is a single readwrite transaction: the
 * browser runs those one after another across tabs, and either every key is stored or none is.
 * Without it the keys go to localStorage in the order `update` lists them, stopping at the first
 * failure, so its caller decides what a half-finished write leaves.
 *
 * `update` must be synchronous: a transaction closes as soon as anything is awaited inside it.
 * @param {Object<string, *>} defaults - Each key to read, with its value when none is stored
 * @param {(values: Object<string, *>) => (Object<string, *>|null)} update - Given the stored
 *   values; returns only the keys to change, or null for no change. If it throws, nothing is written.
 * @param {boolean} suppressEvents - If true, do not emit sync events (default: false)
 * @returns {Promise<{ ok: boolean, values: Object<string, *>|null }>} `values` holds every key as
 *   now stored. When `ok` is false it is null.
 */
export async function updateStateKeys(defaults, update, suppressEvents = false) {
    const keys = Object.keys(defaults);
    let db = null;
    if (isIndexedDBAvailable()) {
        try {
            db = await openDB();
        } catch (error) {
            console.warn('IndexedDB is not available, falling back to localStorage.', error);
        }
    }

    let values = null;
    let changed = null;
    /** Run `update`, refusing any key it was not given or that does not belong in IndexedDB. */
    const applyUpdate = (found) => {
        // Checked here, just before the write: another tab may have changed the save's version
        // while the database opened or while this waited for that tab's transaction.
        if (!canWriteSave()) throw new Error('The save was changed by another version of the site.');
        values = found;
        changed = update(found) || {};
        if (typeof changed.then === 'function') throw new Error('updateStateKeys needs a synchronous update.');
        const refused = [...keys, ...Object.keys(changed)].find((key) => !LARGE_STATE_KEYS.has(key) || !keys.includes(key));
        if (refused !== undefined) throw new Error(`updateStateKeys cannot write "${refused}".`);
    };
    const announce = (source, key) => {
        if (!suppressEvents) announceStateKey(source, key);
    };

    try {
        if (db) {
            await updateInTransaction(db, defaults, applyUpdate, () => changed);
            Object.keys(changed).forEach((key) => {
                safeRemoveJSON(key); // a leftover copy from before IndexedDB
                announce('indexedDB', key);
            });
        } else {
            applyUpdate(Object.fromEntries(keys.map((key) => [key, safeGetJSON(key, defaults[key])])));
            for (const key of Object.keys(changed)) {
                if (!safeSetJSON(key, changed[key], true)) return { ok: false, values: null };
                announce('localStorage', key);
            }
        }
    } catch (error) {
        console.error('Failed to update the save.', error);
        return { ok: false, values: null };
    }
    return { ok: true, values: { ...values, ...changed } };
}

/**
 * The IndexedDB half of updateStateKeys. Everything between the reads and the writes happens in
 * the last read's callback, which keeps the transaction open. Resolves once it has committed.
 */
function updateInTransaction(db, defaults, applyUpdate, getChanged) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const keys = Object.keys(defaults);
        const found = {};
        let left = keys.length;
        let failure = null;
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(failure || tx.error || new Error('IndexedDB update failed.'));
        keys.forEach((key) => {
            const request = store.get(key);
            request.onsuccess = () => {
                found[key] = request.result === undefined ? safeGetJSON(key, defaults[key]) : request.result;
                left -= 1;
                if (left > 0) return;
                try {
                    applyUpdate(found);
                    Object.entries(getChanged()).forEach(([name, value]) => store.put(value, name));
                } catch (error) {
                    failure = error;
                    tx.abort(); // also undoes a put already made
                }
            };
        });
    });
}

export async function removeStateKey(key) {
    if (!canWriteSave()) return false;
    if (LARGE_STATE_KEYS.has(key) && isIndexedDBAvailable()) {
        try {
            await idbDelete(key);
        } catch (error) {
            console.warn(`Failed to delete "${key}" from IndexedDB.`, error);
        }
    }
    safeRemoveJSON(key);
    return true;
}

/**
 * Delete a key from every store it may have been written to: IndexedDB (whatever
 * LARGE_STATE_KEYS says today, since a retired key may have been IndexedDB-backed in an
 * older release) and localStorage. Used to clean up retired state keys.
 * @param {string} key - The storage key
 * @returns {Promise<void>}
 */
export async function purgeStateKey(key) {
    if (isIndexedDBAvailable()) {
        try {
            await idbDelete(key);
        } catch (error) {
            console.warn(`Failed to delete "${key}" from IndexedDB.`, error);
        }
    }
    safeRemoveJSON(key);
}

/**
 * Best-effort cleanup: after we successfully migrate a "large" key to IndexedDB,
 * we delete its localStorage copy to reclaim quota.
 */
export function cleanupLegacyLargeKeysInLocalStorage() {
    LARGE_STATE_KEYS.forEach(key => safeRemoveJSON(key));
}


