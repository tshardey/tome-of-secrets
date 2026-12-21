/**
 * Effect cooldown cadences (ADR-003) and the period arithmetic behind them. Pure: no state, no DOM.
 *
 * A cooldown entry is what StateAdapter stores under effectCooldowns[<sourceType>:<sourceId>]:
 *   { month, year }                     monthly — used in that game month
 *   { month, year, cadence }            multi-month (e.g. every-2-months) — used in that game month
 *   { used: true }                      per-use — consumed
 *
 * "Period" is the game's Quest tracker month and year (e.g. "January" / "2027"), not the wall clock.
 */

/** Canonical cooldown ids an effect's `cooldown` field may use. */
export const COOLDOWNS = Object.freeze({
    MONTHLY: 'monthly',
    EVERY_2_MONTHS: 'every-2-months',
    PER_USE: 'per-use'
});

const VALID_COOLDOWNS = new Set(Object.values(COOLDOWNS));

/** How many game months a period-based cooldown spans. A use in month M is available again from M + span. */
const PERIOD_SPAN_MONTHS = Object.freeze({
    [COOLDOWNS.MONTHLY]: 1,
    [COOLDOWNS.EVERY_2_MONTHS]: 2
});

export const MONTH_NAMES = Object.freeze([
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
]);

/** Map the legacy `per_use` spelling to `per-use`; every other value passes through unchanged. */
export function normalizeCooldown(raw) {
    return raw === 'per_use' ? COOLDOWNS.PER_USE : raw;
}

/** True for a cooldown id the pipeline understands (after normalizing). */
export function isKnownCooldown(raw) {
    return VALID_COOLDOWNS.has(normalizeCooldown(raw));
}

/** True for a cadence measured in game months (monthly, every-2-months). */
export function isPeriodCooldown(raw) {
    return Object.prototype.hasOwnProperty.call(PERIOD_SPAN_MONTHS, normalizeCooldown(raw));
}

/** True for a cadence spanning more than one game month; these entries must survive End of Month. */
export function isMultiMonthCooldown(raw) {
    return (PERIOD_SPAN_MONTHS[normalizeCooldown(raw)] || 0) > 1;
}

function trimString(value) {
    return typeof value === 'string' ? value.trim() : '';
}

/** Month index since year 0 for a { month, year } period, or null if it can't be parsed. */
function periodIndex(period) {
    const monthIndex = MONTH_NAMES.indexOf(trimString(period?.month));
    const yearText = trimString(period?.year);
    if (monthIndex < 0 || !/^\d+$/.test(yearText)) return null;
    return Number(yearText) * 12 + monthIndex;
}

function periodFromIndex(index) {
    return { month: MONTH_NAMES[index % 12], year: String(Math.floor(index / 12)) };
}

/**
 * Whether a cooldown entry allows another use in `period`.
 * - per-use: available until consumed.
 * - monthly: available unless the entry is for this exact month and year.
 * - every-2-months: a use in month M blocks M and M+1 and is available from M+2 (December -> February).
 *   An entry stored with cadence every-2-months blocks that long whatever cadence asks (slot swaps).
 *   If the tracker has moved before the recorded use, or a month name can't be parsed, it falls back
 *   to the monthly rule (only the same month and year blocks), so a mistyped year never locks an ability.
 * A period cadence with no month/year set is unavailable (the caller must ask for the period).
 * @param {Object|null|undefined} entry
 * @param {string} cadence
 * @param {{ month?: string, year?: string }} [period]
 * @returns {boolean}
 */
export function isCooldownEntryAvailable(entry, cadence, period = {}) {
    const cd = normalizeCooldown(cadence);
    const hasEntry = !!entry && typeof entry === 'object' && !Array.isArray(entry);
    if (cd === COOLDOWNS.PER_USE) {
        return !hasEntry || entry.used !== true;
    }
    const month = trimString(period?.month);
    const year = trimString(period?.year);
    if (!month || !year) return false;
    if (!hasEntry) return true;

    // A stored multi-month cadence keeps its block even when asked under a shorter one, so moving
    // an item from its passive (every-2-months) slot to equipped (monthly) can't skip the block.
    const span = Math.max(PERIOD_SPAN_MONTHS[cd] || 1, PERIOD_SPAN_MONTHS[normalizeCooldown(entry.cadence)] || 1);
    if (span > 1) {
        const usedAt = periodIndex(entry);
        const now = periodIndex({ month, year });
        if (usedAt !== null && now !== null && now >= usedAt) {
            return now - usedAt >= span;
        }
    }
    return trimString(entry.month) !== month || trimString(entry.year) !== year;
}

/**
 * First game month a multi-month cooldown entry is available again, e.g. used January 2027 -> March 2027.
 * Null for per-use, monthly (it's always "next month") or an entry whose month can't be parsed.
 * @param {Object|null|undefined} entry
 * @param {string} cadence
 * @returns {{ month: string, year: string }|null}
 */
export function nextAvailablePeriod(entry, cadence) {
    const span = Math.max(
        PERIOD_SPAN_MONTHS[normalizeCooldown(cadence)] || 0,
        PERIOD_SPAN_MONTHS[normalizeCooldown(entry?.cadence)] || 0
    );
    if (span < 2 || !entry || typeof entry !== 'object') return null;
    const usedAt = periodIndex(entry);
    return usedAt === null ? null : periodFromIndex(usedAt + span);
}

/**
 * The entry to store when an effect is used in `period`. Monthly entries keep their historical
 * { month, year } shape; multi-month entries also record their cadence so End of Month keeps them.
 * @returns {Object|null} null when a period cadence has no month/year.
 */
export function buildCooldownEntry(cadence, period = {}) {
    const cd = normalizeCooldown(cadence);
    if (cd === COOLDOWNS.PER_USE) return { used: true };
    const month = trimString(period?.month);
    const year = trimString(period?.year);
    if (!month || !year) return null;
    return isMultiMonthCooldown(cd) ? { month, year, cadence: cd } : { month, year };
}

/**
 * The cooldown entries End of Month keeps: multi-month entries, whose block outlasts the month.
 * Everything else is cleared, as before (monthly and per-use reset each month).
 * @param {Object} entries - effectCooldowns
 * @returns {Object}
 */
export function cooldownsSurvivingMonthEnd(entries) {
    const kept = {};
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return kept;
    for (const [key, entry] of Object.entries(entries)) {
        if (entry && typeof entry === 'object' && isMultiMonthCooldown(entry.cadence)) {
            kept[key] = entry;
        }
    }
    return kept;
}

/** Player-facing label for a cooldown id. */
export function cooldownLabel(cadence) {
    const cd = normalizeCooldown(cadence);
    if (cd === COOLDOWNS.MONTHLY) return 'Monthly';
    if (cd === COOLDOWNS.EVERY_2_MONTHS) return 'Every 2 months';
    if (cd === COOLDOWNS.PER_USE) return 'Once';
    return 'No cooldown';
}
