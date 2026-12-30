/**
 * sprintStore - the two sprint records that stay on this device, in localStorage: the sprint in
 * progress and the last setup chosen. Neither is in a state list, so neither is ever synced.
 */

import { GAME_CONFIG } from '../config/gameConfig.js';
import { STORAGE_KEYS } from '../character-sheet/storageKeys.js';
import { isIsoTimestamp } from '../character-sheet/dataValidator.js';
import { safeGetJSON, safeRemoveJSON, safeSetJSON } from '../utils/storage.js';
import { isIsoDate } from './FundLedgerService.js';
import { sprintPoints } from './sprintRules.js';

/**
 * @typedef {Object} SprintResult
 * @property {number} minutes
 * @property {boolean} finished
 * @property {number} points
 * @property {string[]|null} logged - buff ids that got a day. All four lists are null when another
 *   tab credited the sprint and its lists are unknown.
 * @property {string[]|null} already - buff ids already logged that day
 * @property {string[]|null} full - buff ids at the most days
 * @property {string[]|null} inactive - buff ids no longer active
 */

/**
 * @typedef {Object} RunningSprint
 * @property {string} id
 * @property {string} startedAt - as toISOString() writes it
 * @property {string} date - local start date, 'YYYY-MM-DD'; fixed, so a time zone change cannot move it
 * @property {number} plannedMinutes
 * @property {string[]} atmospheres
 * @property {string|null} bookId
 * @property {string|null} bookTitle
 * @property {string|null} room - key of the room it started in (restoration/rooms.js), which may not
 *   be built in this version; null in a record from before rooms had one
 * @property {string|null} endedAt - set when it was ended early
 * @property {SprintResult|null} result - set once it is credited
 */

const DAY_MS = 86_400_000;

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const textOrNull = (value) => (isText(value) ? value : null);
const isWhole = (value) => Number.isInteger(value) && value >= 0;
/** A date that exists: the shape alone would let '2026-02-30' through. */
const isCalendarDate = (value) => isIsoDate(value) && isIsoTimestamp(`${value}T00:00:00.000Z`);
/** A local date is at most one day from the UTC date, in any time zone. */
const isWithinADay = (date, startedAt) => Math.abs(Date.parse(date) - Date.parse(startedAt.slice(0, 10))) <= DAY_MS;
const uniqueIds = (ids) => [...new Set((Array.isArray(ids) ? ids : []).filter(isText))];

/** The numbers are checked too: a sprint lost to a sync clash is credited again from its result. */
function isResult(result, plannedMinutes) {
    return isObject(result) && isWhole(result.minutes) && result.minutes <= plannedMinutes
        && isWhole(result.points) && result.points <= sprintPoints(result.minutes, true)
        && typeof result.finished === 'boolean'
        && ['logged', 'already', 'full', 'inactive'].every((name) => result[name] === null || Array.isArray(result[name]));
}

/** @returns {RunningSprint|null} null when there is none, or when it is unreadable or incomplete */
export function readRunningSprint() {
    const raw = safeGetJSON(STORAGE_KEYS.RUNNING_SPRINT, null);
    if (!isObject(raw)) return null;
    const { id, startedAt, date, plannedMinutes, atmospheres } = raw;
    const endedAt = raw.endedAt ?? null;
    const result = raw.result ?? null;
    if (!isText(id) || !isIsoTimestamp(startedAt) || !isCalendarDate(date)) return null;
    if (!isWithinADay(date, startedAt) || !Array.isArray(atmospheres)) return null;
    // If a length is ever removed from the config, a sprint of that length running then is dropped.
    if (!GAME_CONFIG.sprints.lengths.includes(plannedMinutes)) return null;
    if (endedAt !== null && !isIsoTimestamp(endedAt)) return null;
    if (result !== null && !isResult(result, plannedMinutes)) return null;
    return {
        id, startedAt, date, plannedMinutes,
        atmospheres: uniqueIds(atmospheres),
        bookId: textOrNull(raw.bookId),
        bookTitle: textOrNull(raw.bookTitle),
        room: textOrNull(raw.room),
        endedAt, result
    };
}

/** @returns {boolean} false when it could not be stored */
export function writeRunningSprint(running) {
    return safeSetJSON(STORAGE_KEYS.RUNNING_SPRINT, running);
}

export function clearRunningSprint() {
    safeRemoveJSON(STORAGE_KEYS.RUNNING_SPRINT);
}

/** A complete setup: anything missing or unknown gets its default. */
export function normalizeSprintSetup(raw) {
    const { lengths, defaultLength } = GAME_CONFIG.sprints;
    return {
        plannedMinutes: lengths.includes(raw?.plannedMinutes) ? raw.plannedMinutes : defaultLength,
        atmospheres: uniqueIds(raw?.atmospheres),
        bookId: textOrNull(raw?.bookId)
    };
}

/** @returns {{ plannedMinutes: number, atmospheres: string[], bookId: string|null }} */
export function readSprintSetup() {
    return normalizeSprintSetup(safeGetJSON(STORAGE_KEYS.SPRINT_SETUP, null));
}

/** @returns {boolean} false when it could not be stored */
export function writeSprintSetup(setup) {
    return safeSetJSON(STORAGE_KEYS.SPRINT_SETUP, setup);
}

/**
 * Forget both records. The sync engine calls this when another account's save replaces the local
 * one: the sprint, its book title and the choices belong to the previous account.
 * @returns {() => void} puts them back, for when the replacing failed
 */
export function clearSprintRecords() {
    const kept = [STORAGE_KEYS.RUNNING_SPRINT, STORAGE_KEYS.SPRINT_SETUP]
        .map((key) => [key, safeGetJSON(key, null)])
        .filter(([, value]) => value !== null);
    clearRunningSprint();
    safeRemoveJSON(STORAGE_KEYS.SPRINT_SETUP);
    return () => kept.forEach(([key, value]) => safeSetJSON(key, value));
}
