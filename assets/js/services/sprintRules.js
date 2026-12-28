/**
 * sprintRules - the pure rules of a reading sprint: time, minutes, points and the clock text.
 *
 * The time always comes from the saved start and the clock, never from counting ticks. Points are
 * a flat timer rule and never become dollars, XP or blueprints, so they stay off the modifier
 * pipeline (ADR-003).
 */

import { GAME_CONFIG } from '../config/gameConfig.js';

const MINUTE_MS = 60_000;

/**
 * Where a sprint stands. The time read is kept between 0 and the planned length, so a clock set
 * back or a page left closed for days changes nothing.
 * @param {{ startedAt: string, plannedMinutes: number, endedAt: string|null }} running
 * @param {number} nowMs
 * @returns {{ ended: boolean, finished: boolean, minutes: number, secondsLeft: number }}
 *   `ended`: ended early or the time is up. `finished`: the full length passed.
 */
export function sprintProgress(running, nowMs) {
    const planned = running.plannedMinutes * MINUTE_MS;
    const until = running.endedAt ? Date.parse(running.endedAt) : nowMs;
    const elapsed = Math.min(planned, Math.max(0, until - Date.parse(running.startedAt)));
    const finished = elapsed >= planned;
    return {
        ended: finished || Boolean(running.endedAt),
        finished,
        minutes: Math.floor(elapsed / MINUTE_MS),
        secondsLeft: Math.ceil((planned - elapsed) / 1000)
    };
}

/** Points for a sprint of this many whole minutes; nothing under one minute. */
export function sprintPoints(minutes, finished) {
    if (minutes < 1) return 0;
    const { pointsPerMinute, finishBonus } = GAME_CONFIG.sprints;
    return minutes * pointsPerMinute + (finished ? finishBonus : 0);
}

/** The sum of one number field over a list; anything that is not a number counts as nothing. */
const sumOf = (list, field) => (Array.isArray(list) ? list : [])
    .reduce((sum, entry) => sum + (Number.isFinite(entry?.[field]) ? entry[field] : 0), 0);

/**
 * Points earned, less the prices paid at the time. More can be spent than earned when an older
 * backup is restored while another device buys: that shows as 0, and new points fill the gap.
 */
export function pointBalance(sprints, purchases = []) {
    return Math.max(0, sumOf(sprints, 'points') - sumOf(purchases, 'price'));
}

/** What became of a sprint, in the same words everywhere: under a minute nothing was finished. */
export function outcomeText({ minutes }) {
    return minutes < 1 ? 'Sprint ended' : 'Sprint finished';
}

/** 1, 'minute' → '1 minute'; 25, 'minute' → '25 minutes' */
export function count(n, noun) {
    return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

/** 1500 → '25:00'. Minutes are not turned into hours: a full hour is '60:00'. */
export function formatClock(seconds) {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
