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

    test('a stored count above 31 comes back to 31, as the stepper always did', () => {
        const { outcome, entry } = logAtmosphereDay(frozen({ daysUsed: 40, isActive: true, loggedOn: [] }), DAY, { repeat: true });
        expect([outcome, entry.daysUsed]).toEqual(['full', 31]);
    });

    test('dates older than 62 days before the newest are dropped', () => {
        // October 26 is exactly 62 days before December 27; October 25 is 63.
        const { entry } = logAtmosphereDay(
            frozen({ daysUsed: 3, isActive: true, loggedOn: ['2025-12-27', '2026-10-25', '2026-10-26', '2026-12-01'] }), DAY
        );
        expect(entry.loggedOn).toEqual(['2026-10-26', '2026-12-01', DAY]);
        expect(entry.daysUsed).toBe(4);
    });

    test.each([
        // Exactly 62 days: January 1 to March 3 over a leap day; February 1 to April 4 without one.
        ['a leap day', '2027-12-31', '2028-01-01', '2028-03-03'],
        ['a short February', '2026-01-31', '2026-02-01', '2026-04-04']
    ])('the 62 days are calendar days, over %s', (_, tooOld, oldest, date) => {
        const { entry } = logAtmosphereDay(frozen({ daysUsed: 0, isActive: true, loggedOn: [tooOld, oldest] }), date);
        expect(entry.loggedOn).toEqual([oldest, date]);
    });

    test('the date being logged is kept even beside a far later one, so it cannot count twice', () => {
        // The device clock was once a year ahead when ＋ was tapped.
        const ahead = { daysUsed: 1, isActive: true, loggedOn: ['2027-12-27'] };
        const first = logAtmosphereDay(frozen(ahead), DAY);
        expect(first.entry.loggedOn).toEqual([DAY, '2027-12-27']);
        expect(logAtmosphereDay(frozen(first.entry), DAY).outcome).toBe('already');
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

    test('damaged values are cleaned rather than spread', () => {
        expect(logAtmosphereDay(frozen({ daysUsed: NaN, isActive: true, loggedOn: ['x', null, '2026-12-26', '2026-12-26'] }), DAY))
            .toEqual({ outcome: 'logged', entry: { daysUsed: 1, isActive: true, loggedOn: ['2026-12-26', DAY] } });
        expect(logAtmosphereDay(frozen({ daysUsed: 2, isActive: true, loggedOn: DAY }), DAY).entry)
            .toEqual({ daysUsed: 3, isActive: true, loggedOn: [DAY] });
    });
});
