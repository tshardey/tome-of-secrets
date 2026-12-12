/**
 * Pure helpers for the save split into parts (cloud save sync, Stage 2).
 *
 * A part is one value of the snapshot, keyed exactly as the server's tos_split_save does:
 *   form.<fieldId>       one per key of data.formData (when it is an object)
 *   state.<storageKey>   one per key of data.characterState (when it is an object)
 *   monthlyCompletedBooks  data.monthlyCompletedBooks, only when data has that key
 * The cases in tests/fixtures/save-parts-cases.json are checked against both this module and
 * the SQL function, so the two splits can't drift apart.
 */
import { canonicalJSON, isDataUri } from './saveSnapshot.js';

/** The server's part-key pattern (tos_apply_change_set), copied exactly. */
export const PART_KEY_RE = /^(state\.|form\.)[^.]+$|^monthlyCompletedBooks$/;

const FORM_PREFIX = 'form.';
const STATE_PREFIX = 'state.';
const MONTHLY_KEY = 'monthlyCompletedBooks';

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** obj[key] = value as an own property, even for a key like "__proto__". */
function setOwn(obj, key, value) {
  Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
}

/**
 * Snapshot -> parts. Mirrors tos_split_save. A key whose value is `undefined` is skipped, as
 * JSON (and so the server) never sees it; JSON null, "", 0, false, [] and {} are all values.
 * @param {{data?: Object}} snapshot
 * @returns {Map<string, *>}
 */
export function snapshotToParts(snapshot) {
  const parts = new Map();
  const data = snapshot && snapshot.data;
  if (!isPlainObject(data)) return parts;

  if (isPlainObject(data.formData)) {
    for (const [key, value] of Object.entries(data.formData)) {
      if (value !== undefined) parts.set(FORM_PREFIX + key, value);
    }
  }
  if (isPlainObject(data.characterState)) {
    for (const [key, value] of Object.entries(data.characterState)) {
      if (value !== undefined) parts.set(STATE_PREFIX + key, value);
    }
  }
  if (Object.prototype.hasOwnProperty.call(data, MONTHLY_KEY) && data[MONTHLY_KEY] !== undefined) {
    parts.set(MONTHLY_KEY, data[MONTHLY_KEY]);
  }
  return parts;
}

/**
 * Parts -> snapshot. Mirrors tos_assemble_save: missing groups become {}, {} and [].
 * @param {Map<string, *>} parts live parts only (no tombstones)
 * @param {number|null} version
 * @returns {{version: number|null, updatedAt: string, data: Object}}
 */
export function partsToSnapshot(parts, version) {
  const formData = {};
  const characterState = {};
  let monthlyCompletedBooks = [];
  for (const [key, value] of parts) {
    if (key.startsWith(FORM_PREFIX)) {
      setOwn(formData, key.slice(FORM_PREFIX.length), value);
    } else if (key.startsWith(STATE_PREFIX)) {
      setOwn(characterState, key.slice(STATE_PREFIX.length), value);
    } else if (key === MONTHLY_KEY) {
      monthlyCompletedBooks = value;
    }
  }
  return {
    version: Number.isInteger(version) ? version : null,
    updatedAt: new Date().toISOString(),
    data: { formData, characterState, monthlyCompletedBooks }
  };
}

/**
 * Equal part values, ignoring object key order. `undefined` (no part) equals only `undefined`.
 * @param {*} a
 * @param {*} b
 * @returns {boolean}
 */
export function partsEqual(a, b) {
  if (a === undefined || b === undefined) return a === b;
  return canonicalJSON(a) === canonicalJSON(b);
}

/**
 * What differs between the current parts and the expected ones.
 * @param {Map<string, *>} current
 * @param {Map<string, *>} expected
 * @returns {{changed: string[], deleted: string[]}} both sorted; `changed` includes new keys,
 *   `deleted` the keys expected but no longer present
 */
export function diffParts(current, expected) {
  const changed = [];
  const deleted = [];
  for (const [key, value] of current) {
    if (!partsEqual(value, expected.get(key))) changed.push(key);
  }
  for (const key of expected.keys()) {
    if (!current.has(key)) deleted.push(key);
  }
  changed.sort();
  deleted.sort();
  return { changed, deleted };
}

/**
 * True when the server would accept this part key. A form field id containing a "." can't be
 * sent (the server refuses the whole change set as invalid), so it stays local only.
 * @param {string} key
 * @returns {boolean}
 */
export function isSendablePartKey(key) {
  return typeof key === 'string' && PART_KEY_RE.test(key);
}

const QUEST_LIST_PARTS = new Set(['state.activeAssignments', 'state.completedQuests', 'state.discardedQuests']);

/**
 * An incoming (cloud) part value with this device's inline covers kept. Covers are stripped
 * to null on upload, so a `null` incoming cover where the local copy of the same book or quest
 * has a `data:` cover keeps the local one. Anything else comes back as `incoming`.
 * @param {string} partKey
 * @param {*} incoming
 * @param {*} local
 * @returns {*}
 */
export function keepLocalCovers(partKey, incoming, local) {
  if (partKey === 'state.books') {
    if (!isPlainObject(incoming) || !isPlainObject(local)) return incoming;
    let out = incoming;
    for (const [id, book] of Object.entries(incoming)) {
      const localBook = local[id];
      if (isPlainObject(book) && book.cover === null && isPlainObject(localBook) && isDataUri(localBook.cover)) {
        if (out === incoming) out = { ...incoming };
        setOwn(out, id, { ...book, cover: localBook.cover });
      }
    }
    return out;
  }

  if (QUEST_LIST_PARTS.has(partKey)) {
    if (!Array.isArray(incoming) || !Array.isArray(local)) return incoming;
    // By quest id; with duplicate local ids the last data: cover wins (any of them is this device's).
    const localCovers = new Map();
    for (const quest of local) {
      if (isPlainObject(quest) && quest.id !== undefined && quest.id !== null && isDataUri(quest.coverUrl)) {
        localCovers.set(quest.id, quest.coverUrl);
      }
    }
    if (localCovers.size === 0) return incoming;
    let changed = false;
    const out = incoming.map((quest) => {
      if (isPlainObject(quest) && quest.coverUrl === null && localCovers.has(quest.id)) {
        changed = true;
        return { ...quest, coverUrl: localCovers.get(quest.id) };
      }
      return quest;
    });
    return changed ? out : incoming;
  }

  return incoming;
}
