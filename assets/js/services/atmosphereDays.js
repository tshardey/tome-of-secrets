/**
 * atmosphereDays - the one rule for logging a day of an atmospheric buff.
 *
 * The ＋ stepper (BuffController) and reading sprints both add days through logAtmosphereDay.
 * Each entry remembers the local dates it was logged on (`loggedOn`), so a sprint never adds a
 * second day for a date that ＋ or another sprint already counted.
 */

import { isIsoDate } from './FundLedgerService.js';
import { STEPPER_MIN, STEPPER_MAX } from '../ui/Stepper.js';

const KEEP_DAYS = 62;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Day number of a 'YYYY-MM-DD' calendar date. Built from the date's parts, so neither the
 * device's time zone nor a clock change can alter the distance between two dates.
 */
function dayNumber(isoDate) {
    const [year, month, day] = isoDate.split('-').map(Number);
    return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

/** Unique, valid dates, oldest first. */
function cleanDates(dates) {
    return [...new Set((Array.isArray(dates) ? dates : []).filter(isIsoDate))].sort();
}

/**
 * `dates` plus `date`, without those more than KEEP_DAYS older than the newest. `date` itself
 * always stays: after a device clock ran ahead it can be far older than the newest, and dropping
 * it would let the same day count again.
 */
function withDate(dates, date) {
    const all = cleanDates([...dates, date]);
    const newest = dayNumber(all[all.length - 1]);
    return all.filter((d) => d === date || newest - dayNumber(d) <= KEEP_DAYS);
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
    const daysUsed = Number.isFinite(entry?.daysUsed) ? Math.max(STEPPER_MIN, entry.daysUsed) : STEPPER_MIN;
    const loggedOn = cleanDates(entry?.loggedOn);
    const current = { ...entry, daysUsed, isActive: entry?.isActive === true, loggedOn };

    if (!repeat && loggedOn.includes(date)) return { entry: current, outcome: 'already' };

    const isFull = daysUsed >= STEPPER_MAX;
    return {
        entry: {
            ...current,
            daysUsed: isFull ? STEPPER_MAX : daysUsed + 1,
            loggedOn: withDate(loggedOn, date)
        },
        outcome: isFull ? 'full' : 'logged'
    };
}
