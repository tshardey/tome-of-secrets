/**
 * The pure rules of a reading sprint: time left, minutes, points, the balance and the clock text.
 */
import { count, formatClock, outcomeText, pointBalance, sprintPoints, sprintProgress } from '../assets/js/services/sprintRules.js';
import { GAME_CONFIG } from '../assets/js/config/gameConfig.js';

const START = Date.parse('2026-12-27T18:00:00.000Z');
const MINUTE = 60_000;
const running = (extra = {}) => ({
    id: 'r1', startedAt: new Date(START).toISOString(), plannedMinutes: 25, endedAt: null, ...extra
});
const endedAfter = (ms) => running({ endedAt: new Date(START + ms).toISOString() });

test('the lengths and rates the plan fixes', () => {
    expect(GAME_CONFIG.sprints).toEqual({
        lengths: [15, 25, 45, 60], defaultLength: 25, pointsPerMinute: 1, finishBonus: 5
    });
});

test.each([[25, true, 30], [60, true, 65], [24, false, 24], [1, false, 1], [0, false, 0], [0, true, 0]])(
    '%i minutes, finished %s: %i points',
    (minutes, finished, points) => expect(sprintPoints(minutes, finished)).toBe(points)
);

test('the balance adds up the points and skips anything that is not a number', () => {
    expect(pointBalance([{ points: 30 }, { points: 12 }, { points: 'x' }, {}, null])).toBe(42);
    expect(pointBalance([])).toBe(0);
    expect(pointBalance(undefined)).toBe(0);
});

test('the balance takes off the prices paid, and never shows below zero', () => {
    expect(pointBalance([{ points: 90 }], [{ price: 60 }, { price: 'x' }, {}, null])).toBe(30);
    expect(pointBalance([{ points: 60 }], [{ price: 60 }])).toBe(0);
    expect(pointBalance([{ points: 30 }], [{ price: 60 }])).toBe(0);
    expect(pointBalance([{ points: 30 }], undefined)).toBe(30);
    expect(pointBalance([{ points: 30 }], null)).toBe(30);
});

test.each([[1500, '25:00'], [9, '0:09'], [3600, '60:00'], [61, '1:01'], [0, '0:00']])(
    '%i seconds read %s', (seconds, text) => expect(formatClock(seconds)).toBe(text)
);

describe('sprintProgress', () => {
    test('time left rounds up, minutes round down', () => {
        expect(sprintProgress(running(), START)).toEqual({ ended: false, finished: false, minutes: 0, secondsLeft: 1500 });
        expect(sprintProgress(running(), START + 1)).toMatchObject({ secondsLeft: 1500 });
        expect(sprintProgress(running(), START + 1000)).toMatchObject({ secondsLeft: 1499 });
        expect(sprintProgress(running(), START + 2 * MINUTE - 1)).toMatchObject({ minutes: 1 });
        expect(sprintProgress(running(), START + 2 * MINUTE)).toMatchObject({ minutes: 2 });
    });

    test('it ends exactly at the planned length, not a millisecond before', () => {
        expect(sprintProgress(running(), START + 25 * MINUTE - 1))
            .toEqual({ ended: false, finished: false, minutes: 24, secondsLeft: 1 });
        expect(sprintProgress(running(), START + 25 * MINUTE))
            .toEqual({ ended: true, finished: true, minutes: 25, secondsLeft: 0 });
    });

    test('days later it is still only the planned length', () => {
        expect(sprintProgress(running(), START + 3 * 24 * 60 * MINUTE)).toMatchObject({ finished: true, minutes: 25, secondsLeft: 0 });
    });

    test('a clock set back shows the full time, never more, and earns nothing yet', () => {
        expect(sprintProgress(running(), START - 60 * MINUTE))
            .toEqual({ ended: false, finished: false, minutes: 0, secondsLeft: 1500 });
    });

    test('ended early: the minutes stop at endedAt, whatever the time is now', () => {
        expect(sprintProgress(endedAfter(10 * MINUTE), START + 60 * MINUTE))
            .toMatchObject({ ended: true, finished: false, minutes: 10 });
    });

    test('ended after the time was up: finished', () => {
        expect(sprintProgress(endedAfter(26 * MINUTE), START + 26 * MINUTE))
            .toMatchObject({ ended: true, finished: true, minutes: 25 });
    });
});

describe('the words', () => {
    test('one of a thing, or any other number', () => {
        expect([0, 1, 2].map((n) => count(n, 'point'))).toEqual(['0 points', '1 point', '2 points']);
    });

    test('under a minute a sprint ended; from one minute it finished', () => {
        expect([0, 1, 25].map((minutes) => outcomeText({ minutes }))).toEqual(['Sprint ended', 'Sprint finished', 'Sprint finished']);
    });
});
