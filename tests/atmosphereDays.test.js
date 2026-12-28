import { logAtmosphereDay } from '../assets/js/services/atmosphereDays.js';

const DAY = '2026-12-27';

/** Freeze an entry and its dates, so any test that passes one also proves the input is not changed. */
function frozen(entry) {
    if (Array.isArray(entry.loggedOn)) Object.freeze(entry.loggedOn);
    return Object.freeze(entry);
}

describe('logAtmosphereDay', () => {
    test('the first sprint of a day adds one day and the date', () => {
        expect(logAtmosphereDay(frozen({ daysUsed: 4, isActive: true, loggedOn: ['2026-12-26'] }), DAY))
            .toEqual({ outcome: 'logged', entry: { daysUsed: 5, isActive: true, loggedOn: ['2026-12-26', DAY] } });
    });

    test('a second sprint the same day adds nothing', () => {
        const input = frozen({ daysUsed: 5, isActive: true, loggedOn: ['2026-12-26', DAY] });
        const result = logAtmosphereDay(input, DAY);
        expect(result).toEqual({ outcome: 'already', entry: input });
        // A copy: a caller that edits the result must not reach the saved entry.
        expect(result.entry).not.toBe(input);
        expect(result.entry.loggedOn).not.toBe(input.loggedOn);
    });

    test('＋ counts every tap but keeps the date once', () => {
        const once = logAtmosphereDay(frozen({ daysUsed: 2, isActive: true, loggedOn: [] }), DAY, { repeat: true });
        const twice = logAtmosphereDay(frozen(once.entry), DAY, { repeat: true });
        expect(once.outcome).toBe('logged');
        expect(twice).toEqual({ outcome: 'logged', entry: { daysUsed: 4, isActive: true, loggedOn: [DAY] } });
    });

    test('＋ then a sprint is one day', () => {
        const plus = logAtmosphereDay(undefined, DAY, { repeat: true });
        const sprint = logAtmosphereDay(frozen(plus.entry), DAY);
        expect(sprint.outcome).toBe('already');
        expect(sprint.entry.daysUsed).toBe(1);
    });

    test('a sprint credited late is still checked against its own date', () => {
        const input = frozen({ daysUsed: 2, isActive: true, loggedOn: ['2026-12-26', DAY] });
        expect(logAtmosphereDay(input, '2026-12-26')).toEqual({ outcome: 'already', entry: input });
    });

    test('a late sprint for a day not logged yet counts, and the dates stay in order', () => {
        expect(logAtmosphereDay(frozen({ daysUsed: 1, isActive: true, loggedOn: [DAY] }), '2026-12-25'))
            .toEqual({ outcome: 'logged', entry: { daysUsed: 2, isActive: true, loggedOn: ['2026-12-25', DAY] } });
    });

    test.each([false, true])('31 days is the most (repeat %s)', (repeat) => {
        const last = logAtmosphereDay(frozen({ daysUsed: 30, isActive: true, loggedOn: [] }), DAY, { repeat });
        expect(last).toEqual({ outcome: 'logged', entry: { daysUsed: 31, isActive: true, loggedOn: [DAY] } });

        expect(logAtmosphereDay(frozen({ daysUsed: 31, isActive: true, loggedOn: ['2026-12-26'] }), DAY, { repeat }))
            .toEqual({ outcome: 'full', entry: { daysUsed: 31, isActive: true, loggedOn: ['2026-12-26', DAY] } });
    });

    test('a full buff that already has the date: a sprint is told "already", ＋ is told "full"', () => {
        const input = frozen({ daysUsed: 31, isActive: true, loggedOn: [DAY] });
        expect(logAtmosphereDay(input, DAY)).toEqual({ outcome: 'already', entry: input });
        expect(logAtmosphereDay(input, DAY, { repeat: true })).toEqual({ outcome: 'full', entry: input });
    });

    test('a stored count above 31 comes back to 31, whatever the outcome', () => {
        const over = (loggedOn) => frozen({ daysUsed: 40, isActive: true, loggedOn });
        const full = logAtmosphereDay(over([]), DAY, { repeat: true });
        expect([full.outcome, full.entry.daysUsed]).toEqual(['full', 31]);
        const already = logAtmosphereDay(over([DAY]), DAY);
        expect([already.outcome, already.entry.daysUsed]).toEqual(['already', 31]);
    });

    test('a stored part of a day never takes the count past 31', () => {
        const { outcome, entry } = logAtmosphereDay(frozen({ daysUsed: 30.5, isActive: true, loggedOn: [] }), DAY);
        expect([outcome, entry.daysUsed]).toEqual(['logged', 31]);
    });

    describe('the 62 dates it keeps', () => {
        /** `count` dates in a row, the first on `start`. */
        const datesFrom = (start, count) => Array.from({ length: count }, (_, i) =>
            new Date(Date.parse(`${start}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10));

        test('the 62nd date drops nothing; the 63rd drops the oldest', () => {
            const dates = datesFrom('2026-10-01', 63);
            const log = (stored, date) =>
                logAtmosphereDay(frozen({ daysUsed: 0, isActive: true, loggedOn: stored }), date).entry.loggedOn;
            expect(log(dates.slice(0, 61), dates[61])).toEqual(dates.slice(0, 62));
            expect(log(dates.slice(0, 62), dates[62])).toEqual(dates.slice(1));
        });

        test('old dates stay while there is room', () => {
            const { entry } = logAtmosphereDay(frozen({ daysUsed: 0, isActive: true, loggedOn: ['2024-01-01'] }), DAY);
            expect(entry.loggedOn).toEqual(['2024-01-01', DAY]);
        });

        test('the date being logged is kept even when 62 later ones are stored', () => {
            const later = datesFrom('2027-01-01', 62);
            const first = logAtmosphereDay(frozen({ daysUsed: 1, isActive: true, loggedOn: later }), DAY);
            expect(first.entry.loggedOn).toEqual([DAY, ...later]);
            expect(logAtmosphereDay(frozen(first.entry), DAY).outcome).toBe('already');
        });

        test('one future date, from a clock that ran ahead, does not make real dates count twice', () => {
            let entry = { daysUsed: 1, isActive: true, loggedOn: ['2027-12-27'] };
            for (const date of ['2026-12-26', DAY]) {
                entry = logAtmosphereDay(frozen(entry), date, { repeat: true }).entry;
            }
            expect(entry.loggedOn).toEqual(['2026-12-26', DAY, '2027-12-27']);
            // A late sprint for either day.
            expect(logAtmosphereDay(frozen(entry), '2026-12-26').outcome).toBe('already');
            expect(logAtmosphereDay(frozen(entry), DAY).outcome).toBe('already');
        });
    });

    test.each([undefined, null, '', '12/27/2026'])('refuses %p as a date: it could not be remembered', (bad) => {
        expect(() => logAtmosphereDay({ daysUsed: 1, isActive: true, loggedOn: [DAY] }, bad)).toThrow(TypeError);
        expect(() => logAtmosphereDay(undefined, bad, { repeat: true })).toThrow(TypeError);
    });

    test('a buff with no entry starts from zero and stays inactive', () => {
        expect(logAtmosphereDay(undefined, DAY))
            .toEqual({ outcome: 'logged', entry: { daysUsed: 1, isActive: false, loggedOn: [DAY] } });
    });

    test('an entry from an older save, without dates, keeps its count and flag', () => {
        expect(logAtmosphereDay(frozen({ daysUsed: 7, isActive: true }), DAY))
            .toEqual({ outcome: 'logged', entry: { daysUsed: 8, isActive: true, loggedOn: [DAY] } });
    });

    test.each([false, true])('never changes isActive (%s)', (isActive) => {
        for (const daysUsed of [1, 31]) {
            for (const repeat of [false, true]) {
                expect(logAtmosphereDay(frozen({ daysUsed, isActive, loggedOn: [] }), DAY, { repeat }).entry.isActive)
                    .toBe(isActive);
            }
        }
        expect(logAtmosphereDay(frozen({ daysUsed: 1, isActive, loggedOn: [DAY] }), DAY).entry.isActive).toBe(isActive);
    });

    test('damaged values are cleaned; fields it does not know survive every outcome', () => {
        const log = (fields) => logAtmosphereDay(frozen({ isActive: true, note: 'keep me', ...fields }), DAY);
        expect(log({ daysUsed: NaN, loggedOn: ['x'] })).toEqual({
            outcome: 'logged', entry: { daysUsed: 1, isActive: true, loggedOn: [DAY], note: 'keep me' }
        });
        expect(log({ daysUsed: NaN, loggedOn: ['x', DAY] })).toEqual({
            outcome: 'already', entry: { daysUsed: 0, isActive: true, loggedOn: [DAY], note: 'keep me' }
        });
        expect(log({ daysUsed: 31, loggedOn: ['x'] })).toEqual({
            outcome: 'full', entry: { daysUsed: 31, isActive: true, loggedOn: [DAY], note: 'keep me' }
        });
        expect(logAtmosphereDay(frozen({ daysUsed: NaN, isActive: true, loggedOn: ['x', null, '2026-12-26', '2026-12-26'] }), DAY))
            .toEqual({ outcome: 'logged', entry: { daysUsed: 1, isActive: true, loggedOn: ['2026-12-26', DAY] } });
        expect(logAtmosphereDay(frozen({ daysUsed: 2, isActive: true, loggedOn: DAY }), DAY).entry)
            .toEqual({ daysUsed: 3, isActive: true, loggedOn: [DAY] });
    });
});
