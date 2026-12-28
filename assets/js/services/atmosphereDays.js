/**
 * atmosphereDays - the one rule for logging a day of an atmospheric buff.
 *
 * The ＋ stepper (BuffController) and reading sprints both add days through logAtmosphereDay.
 * Each entry remembers the local dates it was logged on (`loggedOn`), so a sprint never adds a
 * second day for a date that ＋ or another sprint already counted.
 */

import { isIsoDate } from './FundLedgerService.js';
import { STEPPER_MIN, STEPPER_MAX } from '../ui/Stepper.js';

const KEEP_DATES = 62;

/** Unique, valid dates, oldest first. */
function cleanDates(dates) {
    return [...new Set((Array.isArray(dates) ? dates : []).filter(isIsoDate))].sort();
}

/**
 * `dates` plus `date`, limited to the most recent KEEP_DATES. The limit is a count, not an age, so
 * a wrong future date (a device clock that ran ahead) takes one place and drops no real date.
 * `date` itself always stays: without it the same day could count again.
 */
function withDate(dates, date) {
    const all = cleanDates([...dates, date]);
    const recent = all.slice(-KEEP_DATES);
    return recent.includes(date) ? recent : [date, ...recent];
}

/**
 * Log one day of an atmosphere. Pure: returns a new entry and never changes `isActive`.
 * @param {{ daysUsed?: number, isActive?: boolean, loggedOn?: string[] }} [entry] - Saved entry, if any
 * @param {string} date - Local calendar date, 'YYYY-MM-DD'
 * @param {{ repeat?: boolean }} [options] - `repeat`: count the day even if the date is already
 *   logged (the ＋ button, for catching up on missed days)
 * @returns {{ entry: { daysUsed: number, isActive: boolean, loggedOn: string[] },
 *   outcome: 'logged' | 'already' | 'full' }} `full`: at the most days already, so only the date
 *   was recorded
 */
export function logAtmosphereDay(entry, date, { repeat = false } = {}) {
    if (!isIsoDate(date)) throw new TypeError(`Not a YYYY-MM-DD date: ${date}`);

    const stored = Number.isFinite(entry?.daysUsed) ? entry.daysUsed : STEPPER_MIN;
    const daysUsed = Math.min(STEPPER_MAX, Math.max(STEPPER_MIN, stored));
    const loggedOn = cleanDates(entry?.loggedOn);
    const current = { ...entry, daysUsed, isActive: entry?.isActive === true, loggedOn };

    if (!repeat && loggedOn.includes(date)) return { entry: current, outcome: 'already' };

    const isFull = daysUsed >= STEPPER_MAX;
    return {
        entry: {
            ...current,
            daysUsed: Math.min(STEPPER_MAX, daysUsed + 1),
            loggedOn: withDate(loggedOn, date)
        },
        outcome: isFull ? 'full' : 'logged'
    };
}
