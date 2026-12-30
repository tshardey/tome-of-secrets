/**
 * @jest-environment jsdom
 *
 * A reading sprint from start to credit. A "tab" is an adapter with its own memory plus a session;
 * tabs share localStorage, and a "reload" is a new tab over the same storage. jsdom has no
 * IndexedDB, so updateStateKeys runs its localStorage path here; tests/e2e/sprint-session.spec.js
 * covers the real transaction, real tabs and a real reload.
 */
import { createSprintSession } from '../assets/js/services/sprintSession.js';
import { clearSprintRecords, readRunningSprint, readSprintSetup } from '../assets/js/services/sprintStore.js';
import { StateAdapter, STATE_EVENTS } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { resetSchemaWriteGateForTests, validateReadingSprints } from '../assets/js/character-sheet/dataValidator.js';
import { EndOfMonthController } from '../assets/js/controllers/EndOfMonthController.js';
import { BuffController } from '../assets/js/controllers/BuffController.js';
import { buildLocalSnapshot } from '../assets/js/services/saveSnapshot.js';

const MINUTE = 60_000;
const HEARTH = 'the-cozy-hearth';
const CANDLES = 'the-candlight-study';
const NATURE = 'the-soaking-in-nature';
const BOOK = { id: 'b1', title: 'The Star Garden' };
const EVENING = new Date(2026, 11, 26, 20, 0); // local time, like the player's own day
const DAY = '2026-12-26';

const stored = (key) => JSON.parse(localStorage.getItem(key));
const put = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const active = (daysUsed = 0, loggedOn = []) => ({ daysUsed, isActive: true, loggedOn });

let sessions;
/** Open the sheet: memory read from storage, then the session. */
function openTab({ forced = [] } = {}) {
    const adapter = new StateAdapter({
        ...createEmptyCharacterState(),
        atmosphericBuffs: stored('atmosphericBuffs') || {},
        readingSprints: stored('readingSprints') || []
    });
    const session = createSprintSession({ stateAdapter: adapter, getForcedBuffIds: () => forced });
    sessions.push(session);
    return { adapter, session };
}
const begin = ({ session }, options = {}) =>
    session.start({ plannedMinutes: 25, atmospheres: [HEARTH], book: null, ...options });
const phase = ({ session }) => session.snapshot().phase;
/**
 * Let the clock run. Timers run for the last second only: 25 minutes of quarter-second checks take
 * Jest seconds, and a sprint reads the clock, never the number of checks.
 */
const advance = (ms) => {
    const last = Math.min(ms, 1000);
    jest.setSystemTime(Date.now() + ms - last);
    return jest.advanceTimersByTimeAsync(last);
};
/** Let promises settle without time passing. */
const settle = () => advance(0);
/** What a browser tells the other tabs after a write (jsdom has one window, so all tabs hear it). */
const announce = (key = 'runningSprint') => window.dispatchEvent(
    new StorageEvent('storage', { key, newValue: localStorage.getItem(key) })
);
/** Storage refuses these keys until the returned function is called. */
function refuseWrites(...keys) {
    const real = Storage.prototype.setItem;
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
        if (keys.includes(key)) throw new DOMException('full', 'QuotaExceededError');
        return real.call(this, key, value);
    });
    return () => spy.mockRestore();
}

beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(EVENING);
    localStorage.clear();
    resetSchemaWriteGateForTests();
    sessions = [];
    put('atmosphericBuffs', { [HEARTH]: active() });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    sessions.forEach((session) => session.destroy());
    jest.useRealTimers();
    jest.restoreAllMocks();
    document.body.innerHTML = '';
});

describe('start', () => {
    test("the day is the player's own, whatever zone the tests run in", async () => {
        // A player seven hours behind UTC, at 20:00 on December 26.
        const local = (date) => new Date(date.getTime() - 7 * 60 * MINUTE);
        jest.spyOn(Date.prototype, 'getFullYear').mockImplementation(function () { return local(this).getUTCFullYear(); });
        jest.spyOn(Date.prototype, 'getMonth').mockImplementation(function () { return local(this).getUTCMonth(); });
        jest.spyOn(Date.prototype, 'getDate').mockImplementation(function () { return local(this).getUTCDate(); });
        jest.setSystemTime(new Date('2026-12-27T03:00:00Z'));
        const tab = openTab();
        begin(tab);
        expect(readRunningSprint()).toMatchObject({ startedAt: '2026-12-27T03:00:00.000Z', date: '2026-12-26' });
        await advance(25 * MINUTE);
        expect(stored('atmosphericBuffs')[HEARTH].loggedOn).toEqual(['2026-12-26']);
    });

    test('stores the whole record and shows it running', () => {
        const tab = openTab();
        expect(tab.session.snapshot()).toEqual({
            phase: 'setup', running: null, secondsLeft: 0,
            setup: { plannedMinutes: 25, atmospheres: [], bookId: null }
        });
        expect(begin(tab, { atmospheres: [HEARTH, HEARTH, CANDLES], book: BOOK })).toEqual({ ok: true });

        const record = stored('runningSprint');
        expect(record).toEqual({
            id: expect.any(String), startedAt: EVENING.toISOString(), date: DAY, plannedMinutes: 25,
            atmospheres: [HEARTH, CANDLES], bookId: 'b1', bookTitle: 'The Star Garden', room: null, endedAt: null, result: null
        });
        expect(tab.session.snapshot()).toMatchObject({ phase: 'running', running: record, secondsLeft: 1500 });
    });

    test('remembers the room it started in, to its end', async () => {
        const tab = openTab();
        tab.session.start({ plannedMinutes: 25, atmospheres: [], room: '4' });
        expect(stored('runningSprint').room).toBe('4');
        await advance(25 * MINUTE);
        expect(tab.session.snapshot()).toMatchObject({ phase: 'finished', running: { room: '4' } });
    });

    test('a length that is not offered becomes 25 minutes', () => {
        const tab = openTab();
        begin(tab, { plannedMinutes: 7 });
        expect(stored('runningSprint').plannedMinutes).toBe(25);
    });

    test('a second tab cannot start while one runs, and shows the same sprint', () => {
        const [first, second] = [openTab(), openTab()];
        begin(first);
        const record = stored('runningSprint');
        // No storage event yet: start reads storage itself.
        expect(begin(second, { plannedMinutes: 60 })).toEqual({ ok: false, reason: 'running' });
        expect(stored('runningSprint')).toEqual(record);
        expect(second.session.snapshot()).toEqual(first.session.snapshot());
    });

    test('a finished sprint is replaced by the next', async () => {
        const tab = openTab();
        begin(tab);
        const { id } = stored('runningSprint');
        await advance(25 * MINUTE);
        expect(phase(tab)).toBe('finished');
        expect(begin(tab)).toEqual({ ok: true });
        expect(stored('runningSprint').id).not.toBe(id);
        expect(phase(tab)).toBe('running');
    });

    test('a refused start leaves the phase at setup', () => {
        const tab = openTab();
        const allow = refuseWrites('runningSprint');
        expect(begin(tab)).toEqual({ ok: false, reason: 'storage' });
        allow();
        expect(phase(tab)).toBe('setup');
        expect(localStorage.getItem('runningSprint')).toBeNull();
    });
});

describe('time', () => {
    test('a reload at 10 minutes shows 15:00 left', async () => {
        const first = openTab();
        begin(first);
        await advance(10 * MINUTE);
        first.session.destroy();
        const reloaded = openTab();
        expect(reloaded.session.snapshot()).toMatchObject({ phase: 'running', secondsLeft: 900 });
        // and its own timer finishes it
        await advance(15 * MINUTE);
        expect(phase(reloaded)).toBe('finished');
        expect(stored('readingSprints')).toHaveLength(1);
    });

    test('a clock set back shows the full time and credits nothing', async () => {
        const tab = openTab();
        begin(tab);
        jest.setSystemTime(EVENING.getTime() - 60 * MINUTE);
        await advance(1000);
        expect(tab.session.snapshot()).toMatchObject({ phase: 'running', secondsLeft: 1500 });
        expect(stored('readingSprints')).toBeNull();
    });

    test('listeners hear each new second once, the phase changes, and nothing after leaving', async () => {
        const tab = openTab();
        const seen = [];
        const leave = tab.session.subscribe(({ phase: name, secondsLeft }) => seen.push(`${name} ${secondsLeft}`));
        begin(tab);
        await jest.advanceTimersByTimeAsync(2000);
        expect(seen).toEqual(['running 1500', 'running 1499', 'running 1498']);
        await advance(25 * MINUTE - 2000);
        expect(seen.slice(-3)).toEqual(['running 1', 'saving 0', 'finished 0']);
        leave();
        tab.session.dismiss();
        expect(seen.at(-1)).toBe('finished 0');
    });

    test('a listener that throws stops neither the credit nor the other listeners', async () => {
        const tab = openTab();
        const other = jest.fn();
        tab.session.subscribe(() => { throw new Error('no'); });
        tab.session.subscribe(other);
        begin(tab);
        await advance(25 * MINUTE);
        expect(other).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'finished' }));
        expect(stored('readingSprints')).toHaveLength(1);
    });

    test('a destroyed session stops: no timer, no listener, no credit', async () => {
        const tab = openTab();
        begin(tab);
        tab.session.destroy();
        expect(jest.getTimerCount()).toBe(0);
        jest.setSystemTime(EVENING.getTime() + 30 * MINUTE);
        window.dispatchEvent(new Event('focus'));
        announce();
        await settle();
        expect(jest.getTimerCount()).toBe(0);
        expect(stored('readingSprints')).toBeNull();
    });
});

describe('the credit', () => {
    test('a full sprint: the saved record, 30 points, one day, and memory equal to storage', async () => {
        const tab = openTab();
        const events = [];
        tab.adapter.on(STATE_EVENTS.READING_SPRINTS_CHANGED, (list) => events.push(['sprints', list.length]));
        tab.adapter.on(STATE_EVENTS.ATMOSPHERIC_BUFFS_CHANGED, (buffs) => events.push(['days', buffs[HEARTH].daysUsed]));
        begin(tab, { book: BOOK });
        const { id } = stored('runningSprint');
        await advance(25 * MINUTE);

        const saved = [{
            id, startedAt: EVENING.toISOString(), plannedMinutes: 25, minutes: 25, finished: true, points: 30,
            atmospheres: [HEARTH], bookId: 'b1', bookTitle: 'The Star Garden'
        }];
        expect(stored('readingSprints')).toEqual(saved);
        expect(validateReadingSprints(saved)).toEqual(saved); // the next load keeps it
        expect(stored('atmosphericBuffs')).toEqual({ [HEARTH]: active(1, [DAY]) });
        expect(stored('runningSprint').result).toEqual({
            minutes: 25, finished: true, points: 30, logged: [HEARTH], already: [], full: [], inactive: []
        });
        // The re-read after the commit: without it this tab's next save puts the old days back.
        expect(tab.adapter.getReadingSprints()).toEqual(saved);
        expect(tab.adapter.getAtmosphericBuffs()).toEqual({ [HEARTH]: active(1, [DAY]) });
        expect(tab.adapter.getPointBalance()).toBe(30);
        expect(events).toEqual([['sprints', 1], ['days', 1]]);
    });

    test('ending at 0:59 earns, logs and saves nothing; at 1:00 it earns 1 and logs', async () => {
        const tab = openTab();
        begin(tab);
        await advance(MINUTE - 1000);
        await tab.session.endEarly();
        expect(tab.session.snapshot()).toMatchObject({
            phase: 'finished',
            running: { result: { minutes: 0, finished: false, points: 0, logged: [], already: [], full: [], inactive: [] } }
        });
        expect(stored('readingSprints')).toBeNull();
        expect(stored('atmosphericBuffs')).toEqual({ [HEARTH]: active() });
        expect(await tab.session.setBook(BOOK)).toBe(false); // there is no record to change

        begin(tab);
        await advance(MINUTE);
        await tab.session.endEarly();
        expect(stored('readingSprints')).toEqual([expect.objectContaining({ minutes: 1, finished: false, points: 1 })]);
        expect(stored('atmosphericBuffs')[HEARTH].daysUsed).toBe(1);
    });

    test('End early after the time is up counts as finished', async () => {
        const tab = openTab();
        begin(tab);
        jest.setSystemTime(EVENING.getTime() + 25 * MINUTE + 100); // before the next timer check
        await tab.session.endEarly();
        expect(stored('readingSprints')).toEqual([expect.objectContaining({ minutes: 25, finished: true, points: 30 })]);
    });

    test('a sprint that ended while the page was closed is credited in full, for its start date', async () => {
        const first = openTab();
        begin(first);
        first.session.destroy();
        jest.setSystemTime(new Date(2026, 11, 28, 9, 0));
        const later = openTab();
        expect(phase(later)).toBe('saving');
        await settle();
        expect(phase(later)).toBe('finished');
        expect(stored('readingSprints')).toEqual([expect.objectContaining({ minutes: 25, finished: true, points: 30 })]);
        expect(stored('atmosphericBuffs')[HEARTH]).toEqual(active(1, [DAY]));
    });

    test('started 23:50, finished 00:15: the day is the first one', async () => {
        jest.setSystemTime(new Date(2026, 11, 26, 23, 50));
        const tab = openTab();
        begin(tab);
        await advance(25 * MINUTE);
        expect(new Date().getDate()).toBe(27);
        expect(stored('atmosphericBuffs')[HEARTH].loggedOn).toEqual([DAY]);
    });

    test('a buff forced on by Grove Tender counts though its flag is off', async () => {
        put('atmosphericBuffs', { [NATURE]: { daysUsed: 0, isActive: false, loggedOn: [] } });
        const tab = openTab({ forced: [NATURE] });
        begin(tab, { atmospheres: [NATURE] });
        await advance(25 * MINUTE);
        expect(stored('runningSprint').result).toMatchObject({ logged: [NATURE], inactive: [] });
        expect(stored('atmosphericBuffs')[NATURE]).toEqual({ daysUsed: 1, isActive: false, loggedOn: [DAY] });
    });

    test('a forced buff with no saved entry counts, and one without loggedOn too', async () => {
        put('atmosphericBuffs', { [HEARTH]: { daysUsed: 3, isActive: true } });
        const tab = openTab({ forced: [NATURE] });
        begin(tab, { atmospheres: [HEARTH, NATURE] });
        await advance(25 * MINUTE);
        expect(stored('atmosphericBuffs')).toEqual({
            [HEARTH]: active(4, [DAY]), [NATURE]: { daysUsed: 1, isActive: false, loggedOn: [DAY] }
        });
    });

    test('a buff at 31 days is named in `full`; one never active in `inactive`', async () => {
        put('atmosphericBuffs', { [HEARTH]: active(31) });
        const tab = openTab();
        begin(tab, { atmospheres: [HEARTH, CANDLES] });
        await advance(25 * MINUTE);
        expect(stored('runningSprint').result).toMatchObject({ logged: [], already: [], full: [HEARTH], inactive: [CANDLES] });
        expect(stored('atmosphericBuffs')).toEqual({ [HEARTH]: active(31, [DAY]) }); // no entry for the other
    });

    test('＋ today, then a sprint: no second day, and `already` names the buff', async () => {
        const tab = openTab();
        const buffs = new BuffController(tab.adapter, document.createElement('form'), {});
        buffs.handleAtmosphericStep(HEARTH, 1);
        begin(tab);
        const written = [];
        const onWrite = (event) => written.push(event.detail.key);
        window.addEventListener('tos:localStateChanged', onWrite);
        await advance(25 * MINUTE);
        window.removeEventListener('tos:localStateChanged', onWrite);
        // No day or date changed: writing the days anyway could clash with another device's change.
        expect(written).toEqual(['readingSprints']);
        expect(stored('runningSprint').result).toMatchObject({ logged: [], already: [HEARTH] });
        expect(stored('atmosphericBuffs')[HEARTH]).toEqual(active(1, [DAY]));
        expect(tab.adapter.getPointBalance()).toBe(30); // the points are for reading
    });

    test('a second sprint the same day: more points, no second day', async () => {
        const tab = openTab();
        for (let i = 0; i < 2; i += 1) {
            begin(tab);
            await advance(25 * MINUTE);
        }
        expect(stored('readingSprints')).toHaveLength(2);
        expect(tab.adapter.getPointBalance()).toBe(60);
        expect(stored('atmosphericBuffs')[HEARTH].daysUsed).toBe(1);
    });

    test('End of Month in between: the day goes to the new count, and only for a buff still Active', async () => {
        put('atmosphericBuffs', { [HEARTH]: active(5), [CANDLES]: active(7) });
        document.body.innerHTML = `<form id="character-sheet"><input id="level" value="1" />
            <select id="keeperBackground"><option value=""></option></select>
            <select id="wizardSchool"><option value=""></option></select>
            <select id="librarySanctum"><option value=""></option></select>
            <button type="button" class="end-of-month-button"></button></form>`;
        jest.spyOn(window, 'confirm').mockReturnValue(false);
        const tab = openTab();
        const ui = Object.fromEntries(['renderAtmosphericBuffs', 'renderTemporaryBuffs', 'updateQuestBuffsDropdown',
            'renderQuestDrawHelpers', 'renderActivatedAbilities', 'renderShelfBooks'].map((name) => [name, jest.fn()]));
        const month = new EndOfMonthController(tab.adapter, document.getElementById('character-sheet'), { ui, saveState: jest.fn() });
        month.initialize(new Set(), jest.fn(), jest.fn());

        begin(tab, { atmospheres: [HEARTH, CANDLES] });
        document.querySelector('.end-of-month-button').click();
        tab.adapter.setAtmosphericBuffActive(HEARTH, true); // drawn again
        await advance(25 * MINUTE);
        month.destroy();

        expect(stored('runningSprint').result).toMatchObject({ logged: [HEARTH], inactive: [CANDLES], points: 30 });
        expect(stored('atmosphericBuffs')).toEqual({
            [HEARTH]: active(1, [DAY]), [CANDLES]: { daysUsed: 0, isActive: false, loggedOn: [] }
        });
    });

    test('a finished sprint changes no dollars, XP or blueprints, and no book', async () => {
        const tab = openTab();
        const before = JSON.parse(JSON.stringify(tab.adapter.state));
        const stateKeysBefore = Object.keys(localStorage).sort();
        begin(tab, { book: BOOK });
        await advance(25 * MINUTE);
        const { atmosphericBuffs: _a, readingSprints: _r, ...rest } = tab.adapter.state;
        const { atmosphericBuffs: _b, readingSprints: _s, ...restBefore } = before;
        expect(rest).toEqual(restBefore);
        // Nothing else was stored either: not the form (XP), the Fund or the books.
        expect(Object.keys(localStorage).sort())
            .toEqual([...stateKeysBefore, 'readingSprints', 'runningSprint', 'sprintSetup'].sort());
    });
});

describe('two tabs and reloads', () => {
    test('two tabs reach zero together: one sprint, 30 points, one day', async () => {
        const [first, second] = [openTab(), openTab()];
        begin(first);
        announce();
        await advance(25 * MINUTE);
        expect(stored('readingSprints')).toHaveLength(1);
        expect(stored('atmosphericBuffs')[HEARTH]).toEqual(active(1, [DAY]));
        for (const tab of [first, second]) {
            expect(phase(tab)).toBe('finished');
            expect(tab.adapter.getPointBalance()).toBe(30);
            expect(tab.adapter.getAtmosphericBuff(HEARTH)).toEqual(active(1, [DAY]));
        }
        // The lists of the tab that credited win, whichever wrote last.
        expect(stored('runningSprint').result.logged).toEqual([HEARTH]);
    });

    test('crediting a sprint already saved changes nothing and says so', async () => {
        const [first, second] = [openTab(), openTab()];
        begin(first);
        await advance(25 * MINUTE);
        const [sprint] = stored('readingSprints');
        put('atmosphericBuffs', { [HEARTH]: active(9) }); // no date: only the id can stop a second day
        const outcome = await second.adapter.creditSprint({ ...sprint, points: 99 }, { date: DAY, forcedBuffIds: [] });
        expect(outcome).toEqual({ ok: true, credited: false, logged: [], already: [], full: [], inactive: [] });
        expect(stored('readingSprints')).toEqual([sprint]);
        expect(stored('atmosphericBuffs')).toEqual({ [HEARTH]: active(9) });
        expect(second.adapter.getPointBalance()).toBe(30); // memory follows storage all the same
    });

    test('saved by a tab that closed before saying so: a result without lists, with what was saved', async () => {
        const first = openTab();
        begin(first);
        const record = stored('runningSprint');
        first.session.destroy();
        put('readingSprints', [{
            id: record.id, startedAt: record.startedAt, plannedMinutes: 25, minutes: 12, finished: false, points: 12,
            atmospheres: [HEARTH], bookId: null, bookTitle: null
        }]);
        jest.setSystemTime(EVENING.getTime() + 60 * MINUTE);
        const second = openTab();
        await settle();
        expect(second.session.snapshot().running.result).toEqual({
            minutes: 12, finished: false, points: 12, logged: null, already: null, full: null, inactive: null
        });
        expect(stored('atmosphericBuffs')).toEqual({ [HEARTH]: active() });
    });

    test('a tab told of a credit elsewhere takes the new days, so its next save keeps them', async () => {
        const [first, second] = [openTab(), openTab()];
        second.session.destroy(); // a tab that slept through the end
        begin(first);
        await advance(25 * MINUTE);
        expect(second.adapter.getAtmosphericBuff(HEARTH).daysUsed).toBe(0);

        const awake = createSprintSession({ stateAdapter: second.adapter, getForcedBuffIds: () => [] });
        sessions.push(awake);
        announce();
        await settle();
        expect(second.adapter.getAtmosphericBuff(HEARTH)).toEqual(active(1, [DAY]));
        expect(second.adapter.getPointBalance()).toBe(30);
        second.adapter.setAtmosphericBuffActive(CANDLES, true); // any write of its own
        expect(stored('atmosphericBuffs')[HEARTH]).toEqual(active(1, [DAY]));
    });

    test('a tab that was frozen and missed the news reads the credit when it comes back', async () => {
        const [first, second] = [openTab(), openTab()];
        begin(first);
        await advance(25 * MINUTE);
        expect(second.adapter.getPointBalance()).toBe(0);
        window.dispatchEvent(new Event('focus')); // no storage event
        await settle();
        expect(second.adapter.getPointBalance()).toBe(30);
        expect(second.adapter.getAtmosphericBuff(HEARTH)).toEqual(active(1, [DAY]));
    });

    test('a credit from another tab that could not be read is read on the next return', async () => {
        const [first, second] = [openTab(), openTab()];
        jest.spyOn(second.adapter, 'reloadSprintData').mockRejectedValueOnce(new Error('busy'));
        begin(first);
        await advance(25 * MINUTE);
        announce();
        await settle();
        expect(second.adapter.getPointBalance()).toBe(0);
        window.dispatchEvent(new Event('focus'));
        await settle();
        expect(second.adapter.getPointBalance()).toBe(30);
    });

    test('a finished sprint that is saved is not credited again on the next load', async () => {
        const first = openTab();
        begin(first);
        await advance(25 * MINUTE);
        first.session.destroy();
        const credit = jest.spyOn(StateAdapter.prototype, 'creditSprint');
        const next = openTab();
        await settle();
        expect(phase(next)).toBe('finished');
        expect(credit).not.toHaveBeenCalled();
    });

    test('a finished sprint missing from the save is credited again, once the save allows it', async () => {
        const first = openTab();
        begin(first, { book: BOOK });
        await advance(10 * MINUTE);
        await first.session.endEarly();
        const [saved] = stored('readingSprints');
        first.session.destroy();
        // The cloud's copy won a clash: no sprint, and the other device logged the day itself.
        put('readingSprints', []);
        put('atmosphericBuffs', { [HEARTH]: active(8, [DAY]) });
        jest.setSystemTime(new Date(2026, 11, 28, 9, 0));
        const allow = refuseWrites('readingSprints');
        const next = openTab();
        await settle();
        expect(stored('readingSprints')).toEqual([]);

        allow();
        window.dispatchEvent(new Event('focus'));
        await settle();
        expect(stored('readingSprints')).toEqual([saved]);
        expect(stored('atmosphericBuffs')[HEARTH]).toEqual(active(8, [DAY]));
        expect(next.adapter.getPointBalance()).toBe(10);
        expect(stored('runningSprint').result).toEqual({
            minutes: 10, finished: false, points: 10, logged: [], already: [HEARTH], full: [], inactive: []
        });
    });

    /** A finished sprint that a clash took out of the save; the next openTab() finds it missing. */
    async function finishedButMissing() {
        const first = openTab();
        begin(first);
        await advance(25 * MINUTE);
        first.session.destroy();
        put('readingSprints', []);
        put('atmosphericBuffs', { [HEARTH]: active() });
    }

    test('an account switched in another tab during the read: the sprint is not credited to it', async () => {
        await finishedButMissing();
        const { reloadSprintData } = StateAdapter.prototype;
        const reading = jest.spyOn(StateAdapter.prototype, 'reloadSprintData').mockImplementation(async function () {
            await reloadSprintData.call(this);
            clearSprintRecords();
            put('atmosphericBuffs', { [HEARTH]: active(2) }); // the other account's save
        });
        const tab = openTab();
        await settle();
        expect(reading).toHaveBeenCalled();
        expect(stored('readingSprints')).toEqual([]);
        expect(stored('atmosphericBuffs')).toEqual({ [HEARTH]: active(2) });
        expect(phase(tab)).toBe('setup');
    });

    test('a sprint closed elsewhere during the second credit does not come back', async () => {
        await finishedButMissing();
        const { creditSprint } = StateAdapter.prototype;
        jest.spyOn(StateAdapter.prototype, 'creditSprint').mockImplementation(async function (...args) {
            const outcome = await creditSprint.apply(this, args);
            clearSprintRecords();
            return outcome;
        });
        const tab = openTab();
        await settle();
        expect(stored('readingSprints')).toHaveLength(1); // it was credited again
        expect(localStorage.getItem('runningSprint')).toBeNull();
        expect(phase(tab)).toBe('setup');
    });

    test('a sprint under a minute is never credited later', async () => {
        const first = openTab();
        begin(first);
        await first.session.endEarly();
        first.session.destroy();
        const credit = jest.spyOn(StateAdapter.prototype, 'creditSprint');
        openTab();
        await settle();
        expect(credit).not.toHaveBeenCalled();
    });

    test('a book changed in one tab reaches the other tab\'s memory', async () => {
        const [first, second] = [openTab(), openTab()];
        begin(first);
        await advance(25 * MINUTE);
        announce();
        await settle();
        await first.session.setBook(BOOK);
        announce();
        await settle();
        expect(second.session.snapshot().running.bookTitle).toBe('The Star Garden');
        expect(second.adapter.getReadingSprints()[0].bookTitle).toBe('The Star Garden');
    });

    test('a sprint started elsewhere shows here and runs on this tab\'s own timer', async () => {
        const [first, second] = [openTab(), openTab()];
        begin(first);
        first.session.destroy();
        expect(jest.getTimerCount()).toBe(0);
        announce();
        await settle();
        expect(phase(second)).toBe('running');
        await advance(25 * MINUTE);
        expect(phase(second)).toBe('finished');
    });

    test('closing the finished screen closes it in the other tab, also after localStorage.clear()', async () => {
        const [first, second] = [openTab(), openTab()];
        begin(first);
        await advance(25 * MINUTE);
        const seen = jest.fn();
        second.session.subscribe(seen);
        first.session.dismiss();
        expect(localStorage.getItem('runningSprint')).toBeNull();
        window.dispatchEvent(new StorageEvent('storage', { key: null }));
        await settle();
        expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'setup' }));
    });

    test('a sprint closed elsewhere during the save does not come back', async () => {
        const tab = openTab();
        begin(tab);
        await advance(24 * MINUTE);
        const { creditSprint } = tab.adapter;
        tab.adapter.creditSprint = async (...args) => {
            const outcome = await creditSprint.apply(tab.adapter, args);
            clearSprintRecords();
            return outcome;
        };
        await advance(MINUTE);
        expect(localStorage.getItem('runningSprint')).toBeNull();
        expect(phase(tab)).toBe('setup');
    });

    test('a reload between End early and the save keeps the minutes', async () => {
        const first = openTab();
        first.adapter.creditSprint = () => new Promise(() => {}); // the page goes before it answers
        begin(first);
        await advance(10 * MINUTE);
        void first.session.endEarly();
        expect(stored('runningSprint')).toMatchObject({ endedAt: new Date().toISOString(), result: null });
        first.session.destroy();
        await advance(10 * MINUTE);

        openTab();
        await settle();
        expect(stored('readingSprints')).toEqual([expect.objectContaining({ minutes: 10, finished: false, points: 10 })]);
    });

    test('one attempt at a time: the timer does not credit again while a save is under way', async () => {
        const tab = openTab();
        let answer;
        tab.adapter.creditSprint = jest.fn(() => new Promise((resolve) => { answer = resolve; }));
        begin(tab);
        await advance(25 * MINUTE);
        window.dispatchEvent(new Event('focus'));
        void tab.session.retry();
        await advance(5000);
        expect(tab.adapter.creditSprint).toHaveBeenCalledTimes(1);
        expect(phase(tab)).toBe('saving');
        answer({ ok: false });
        await settle();
        expect(phase(tab)).toBe('unsaved');
    });
});

describe('answers that cross', () => {
    const EMPTY = { already: [], full: [], inactive: [] };
    const UNKNOWN = { logged: null, already: null, full: null, inactive: null };
    /** End a sprint whose credit answers only when told to. */
    async function saving() {
        const tab = openTab();
        let answer;
        tab.adapter.creditSprint = () => new Promise((resolve) => { answer = resolve; });
        begin(tab);
        await advance(25 * MINUTE);
        return { tab, answer: (outcome) => { answer(outcome); return settle(); } };
    }
    const otherTabSays = (lists) => put('runningSprint', {
        ...stored('runningSprint'), result: { minutes: 25, finished: true, points: 30, ...lists }
    });

    test('the lists of the tab that credited replace unknown ones', async () => {
        const { answer } = await saving();
        otherTabSays(UNKNOWN);
        await answer({ ok: true, credited: true, logged: [HEARTH], ...EMPTY });
        expect(stored('runningSprint').result.logged).toEqual([HEARTH]);
    });

    test('a tab told "already credited" leaves the lists that are there', async () => {
        const { answer } = await saving();
        otherTabSays({ logged: [HEARTH], ...EMPTY });
        await answer({ ok: true, credited: false, logged: [], ...EMPTY });
        expect(stored('runningSprint').result.logged).toEqual([HEARTH]);
    });

    test('a session destroyed during the save starts no timer when the answer comes', async () => {
        const { tab, answer } = await saving();
        tab.session.destroy();
        put('runningSprint', { ...stored('runningSprint'), id: 'next', startedAt: new Date().toISOString() });
        await answer({ ok: true, credited: true, logged: [], ...EMPTY });
        expect(jest.getTimerCount()).toBe(0);
    });
});

describe('storage that refuses', () => {
    test('End early pressed again after a failed save adds no minutes', async () => {
        const tab = openTab();
        begin(tab);
        await advance(10 * MINUTE);
        const allow = refuseWrites('atmosphericBuffs');
        await tab.session.endEarly();
        expect(phase(tab)).toBe('unsaved');
        await advance(10 * MINUTE);
        allow();
        await tab.session.endEarly();
        expect(stored('readingSprints')).toEqual([expect.objectContaining({ minutes: 10, points: 10 })]);
    });

    test('a refused save keeps the sprint and a retry credits it once', async () => {
        const tab = openTab();
        begin(tab);
        const allow = refuseWrites('atmosphericBuffs');
        await advance(25 * MINUTE);
        expect(phase(tab)).toBe('unsaved');
        expect(stored('runningSprint').result).toBeNull();
        await tab.session.retry();
        expect(phase(tab)).toBe('unsaved');

        allow();
        await advance(10_000); // the timer alone does not try again
        expect(stored('readingSprints')).toBeNull();
        await tab.session.retry();
        expect(phase(tab)).toBe('finished');
        await tab.session.retry();
        expect(stored('readingSprints')).toHaveLength(1);
        expect(stored('atmosphericBuffs')[HEARTH].daysUsed).toBe(1);
    });

    test('the days are written before the sprint, so a retry after half a write adds no second day', async () => {
        const tab = openTab();
        begin(tab);
        const allow = refuseWrites('readingSprints');
        await advance(25 * MINUTE);
        expect(phase(tab)).toBe('unsaved');
        // Half done: the day and its date, but no sprint.
        expect(stored('atmosphericBuffs')[HEARTH]).toEqual(active(1, [DAY]));
        expect(stored('readingSprints')).toBeNull();

        allow();
        await tab.session.retry();
        expect(phase(tab)).toBe('finished');
        expect(stored('readingSprints')).toEqual([expect.objectContaining({ points: 30 })]);
        expect(stored('atmosphericBuffs')[HEARTH]).toEqual(active(1, [DAY]));
    });

    test.each([
        ['focus', () => window.dispatchEvent(new Event('focus'))],
        ['pageshow', () => window.dispatchEvent(new Event('pageshow'))],
        ['visibilitychange', () => document.dispatchEvent(new Event('visibilitychange'))]
    ])('a return to the tab (%s) tries again', async (_name, comeBack) => {
        const tab = openTab();
        begin(tab);
        const allow = refuseWrites('atmosphericBuffs');
        await advance(25 * MINUTE);
        allow();
        comeBack();
        await settle();
        expect(phase(tab)).toBe('finished');
    });

    test('a tab going to the background does not try', async () => {
        const tab = openTab();
        begin(tab);
        const allow = refuseWrites('atmosphericBuffs');
        await advance(25 * MINUTE);
        allow();
        jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        document.dispatchEvent(new Event('visibilitychange'));
        await settle();
        expect(phase(tab)).toBe('unsaved');
    });

    test('the next visit tries again', async () => {
        const first = openTab();
        begin(first);
        const allow = refuseWrites('atmosphericBuffs');
        await advance(25 * MINUTE);
        first.session.destroy();
        allow();
        const next = openTab();
        await settle();
        expect(phase(next)).toBe('finished');
        expect(stored('readingSprints')).toHaveLength(1);
    });

    test('a result that cannot be stored still shows, without crediting every quarter second', async () => {
        const tab = openTab();
        const credit = jest.spyOn(tab.adapter, 'creditSprint');
        begin(tab);
        const allow = refuseWrites('runningSprint');
        await advance(26 * MINUTE);
        expect(tab.session.snapshot()).toMatchObject({ phase: 'finished', running: { result: { points: 30, logged: [HEARTH] } } });
        expect(credit).toHaveBeenCalledTimes(1);

        // After a reload the sprint is known by its id: finished again, credited once.
        allow();
        tab.session.destroy();
        const next = openTab();
        await settle();
        expect(next.session.snapshot().running.result).toMatchObject({ minutes: 25, points: 30, logged: null });
        expect(stored('readingSprints')).toHaveLength(1);
        next.session.dismiss();
        expect(phase(next)).toBe('setup');
    });

    test('End early works though its time cannot be stored', async () => {
        const tab = openTab();
        begin(tab);
        await advance(10 * MINUTE);
        const allow = refuseWrites('runningSprint');
        await tab.session.endEarly();
        allow();
        expect(phase(tab)).toBe('finished');
        expect(stored('readingSprints')).toEqual([expect.objectContaining({ minutes: 10, points: 10 })]);
    });

    test('a listener of the adapter that fails does not make a saved sprint look unsaved', async () => {
        const tab = openTab();
        tab.adapter.on(STATE_EVENTS.READING_SPRINTS_CHANGED, () => { throw new Error('no'); });
        begin(tab);
        await advance(25 * MINUTE);
        expect(phase(tab)).toBe('finished');
        expect(stored('runningSprint').result.logged).toEqual([HEARTH]);
    });
});

describe('reloadSprintData', () => {
    test('a + tap during the read is not undone in memory', async () => {
        const { adapter } = openTab();
        const reading = adapter.reloadSprintData();
        adapter.setAtmosphericBuffDaysUsed(HEARTH, 6);
        await reading;
        expect(adapter.getAtmosphericBuff(HEARTH).daysUsed).toBe(6);
        expect(stored('atmosphericBuffs')[HEARTH].daysUsed).toBe(6);
    });

    test('announces only what changed', async () => {
        const { adapter } = openTab();
        const said = [];
        ['ATMOSPHERIC_BUFFS_CHANGED', 'READING_SPRINTS_CHANGED', 'ROOM_PURCHASES_CHANGED']
            .forEach((name) => adapter.on(STATE_EVENTS[name], () => said.push(name)));
        const heard = async () => {
            said.length = 0;
            await adapter.reloadSprintData();
            return said;
        };
        await heard();
        expect(await heard()).toEqual([]);
        put('roomPurchases', [{ id: 'walls-plum', price: 60, boughtAt: null }]);
        expect(await heard()).toEqual(['ROOM_PURCHASES_CHANGED']);
        put('atmosphericBuffs', { [HEARTH]: { ...stored('atmosphericBuffs')[HEARTH], daysUsed: 9 } });
        expect(await heard()).toEqual(['ATMOSPHERIC_BUFFS_CHANGED']);
        expect(adapter.getAtmosphericBuff(HEARTH).daysUsed).toBe(9);
        put('readingSprints', [{ id: 'elsewhere', points: 5 }]);
        expect(await heard()).toEqual(['READING_SPRINTS_CHANGED']);
        expect(await heard()).toEqual([]);
    });

    test('nothing stored under a key keeps what memory has', async () => {
        const { adapter } = openTab();
        localStorage.removeItem('atmosphericBuffs');
        await adapter.reloadSprintData();
        expect(adapter.getAtmosphericBuffs()).toEqual({ [HEARTH]: active() });
        expect(adapter.getReadingSprints()).toEqual([]);
    });
});

describe('the book', () => {
    async function finished(book) {
        const tab = openTab();
        begin(tab, { book });
        await advance(25 * MINUTE);
        return tab;
    }

    test('changing the book on the finished sprint changes the saved record and no points', async () => {
        const tab = await finished(BOOK);
        const [before] = stored('readingSprints');
        put('readingSprints', [{ ...before, id: 'older' }, before]);

        expect(await tab.session.setBook({ id: 'b2', title: 'Piranesi' })).toBe(true);
        const changed = { ...before, bookId: 'b2', bookTitle: 'Piranesi' };
        expect(stored('readingSprints')).toEqual([{ ...before, id: 'older' }, changed]);
        expect(tab.adapter.getReadingSprints()[1]).toEqual(changed);
        expect(tab.session.snapshot()).toMatchObject({
            phase: 'finished',
            running: { bookId: 'b2', bookTitle: 'Piranesi', result: { points: 30, logged: [HEARTH] } },
            setup: { bookId: 'b2' }
        });

        expect(await tab.session.setBook(null)).toBe(true);
        expect(stored('readingSprints')[1]).toEqual({ ...before, bookId: null, bookTitle: null });
        expect(tab.session.snapshot().running.bookId).toBeNull();
    });

    test('only a finished, saved sprint can change its book', async () => {
        const tab = openTab();
        expect(await tab.session.setBook(BOOK)).toBe(false);
        begin(tab);
        expect(await tab.session.setBook(BOOK)).toBe(false);
        expect(stored('runningSprint').bookId).toBeNull();
        await advance(25 * MINUTE);
        put('readingSprints', []); // gone from the save
        expect(await tab.session.setBook(BOOK)).toBe(false);
        expect(stored('runningSprint').bookId).toBeNull();
    });

    test('a refused change says so and changes nothing', async () => {
        const tab = await finished(BOOK);
        const allow = refuseWrites('readingSprints');
        expect(await tab.session.setBook(null)).toBe(false);
        allow();
        expect(stored('readingSprints')[0].bookId).toBe('b1');
        expect(tab.session.snapshot().running.bookId).toBe('b1');
    });

    test('the title stays when the book is deleted later', async () => {
        const tab = openTab();
        const book = tab.adapter.addBook({ title: 'The Star Garden', author: 'A' });
        begin(tab, { book });
        tab.adapter.deleteBook(book.id);
        await advance(25 * MINUTE);
        expect(stored('readingSprints')[0]).toMatchObject({ bookId: book.id, bookTitle: 'The Star Garden' });
    });
});

describe('the records on this device', () => {
    const RECORD = {
        id: 'r1', startedAt: '2026-12-26T18:00:00.000Z', date: DAY, plannedMinutes: 25, atmospheres: [HEARTH],
        bookId: null, bookTitle: null, room: '4', endedAt: null, result: null
    };
    const RESULT = { minutes: 25, finished: true, points: 30, logged: null, already: [], full: [], inactive: [] };

    test('a whole record is read as it is', () => {
        put('runningSprint', RECORD);
        expect(readRunningSprint()).toEqual(RECORD);
        put('runningSprint', { ...RECORD, result: RESULT });
        expect(readRunningSprint().result).toEqual(RESULT);
    });

    test.each([
        ['without one, from before the update', { room: undefined }], ['with one that is no text', { room: 7 }], ['with an empty one', { room: ' ' }]
    ])('a record without a room still loads: %s', async (_name, room) => {
        put('runningSprint', { ...RECORD, ...room });
        expect(readRunningSprint()).toEqual({ ...RECORD, room: null });
        const tab = openTab(); // it ran out hours ago
        await settle();
        expect(phase(tab)).toBe('finished');
        expect(stored('readingSprints')).toHaveLength(1);
    });

    test.each(['2026-12-25', '2026-12-27'])('a local date one day from the UTC date is read: %s', (date) => {
        put('runningSprint', { ...RECORD, date });
        expect(readRunningSprint().date).toBe(date);
    });

    test.each([
        ['not JSON', '{'],
        ['a list', '[]'],
        ['null', 'null'],
        ['no id', { id: undefined }],
        ['no startedAt', { startedAt: undefined }],
        ['a startedAt in another form', { startedAt: '2026-12-26' }],
        ['no date', { date: undefined }],
        ['a date of the wrong shape', { date: '26-12-2026' }],
        ['a month that does not exist', { date: '2026-99-99' }],
        ['a day that does not exist', { date: '2026-02-30' }],
        ['a date two days after the start', { date: '2026-12-28' }],
        ['a date two days before the start', { date: '2026-12-24' }],
        ['a date years away', { date: '2099-01-01' }],
        ['no length', { plannedMinutes: 0 }],
        ['a length that is not offered', { plannedMinutes: 7 }],
        ['a huge length', { plannedMinutes: 1000000, startedAt: '2020-01-01T00:00:00.000Z', date: '2020-01-01' }],
        ['a result with more minutes than planned', { result: { ...RESULT, minutes: 26 } }],
        ['a result with more points than its minutes give', { result: { ...RESULT, points: 31 } }],
        ['no atmospheres', { atmospheres: undefined }],
        ['an endedAt that is no time', { endedAt: 'soon' }],
        ['a result without points', { result: { ...RESULT, points: undefined } }],
        ['a result without lists', { result: { ...RESULT, full: undefined } }]
    ])('a broken runningSprint record is ignored: %s', async (_name, broken) => {
        localStorage.setItem('runningSprint', typeof broken === 'string' ? broken : JSON.stringify({ ...RECORD, ...broken }));
        const tab = openTab(); // its start is hours ago: if it were read, it would be credited
        await settle();
        expect(readRunningSprint()).toBeNull();
        expect(phase(tab)).toBe('setup');
        expect(stored('readingSprints')).toBeNull();
        expect(begin(tab)).toEqual({ ok: true });
    });

    test('setup choices are remembered on this device and are in no cloud snapshot', async () => {
        const tab = openTab();
        const seen = jest.fn();
        tab.session.subscribe(seen);
        tab.session.saveSetup({ plannedMinutes: 45 });
        tab.session.saveSetup({ atmospheres: [HEARTH], bookId: 'b1' });
        const setup = { plannedMinutes: 45, atmospheres: [HEARTH], bookId: 'b1' };
        expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'setup', setup }));
        expect(openTab().session.snapshot().setup).toEqual(setup);

        begin(tab, { plannedMinutes: 15, atmospheres: [CANDLES], book: null });
        expect(readSprintSetup()).toEqual({ plannedMinutes: 15, atmospheres: [CANDLES], bookId: null });
        const snapshot = JSON.stringify(await buildLocalSnapshot());
        expect(snapshot).not.toContain('runningSprint');
        expect(snapshot).not.toContain('sprintSetup');
    });

    test('a broken setup falls back to the defaults, and one that cannot be stored lasts until a reload', () => {
        put('sprintSetup', { plannedMinutes: 7, atmospheres: 'x', bookId: 3 });
        const tab = openTab();
        const defaults = { plannedMinutes: 25, atmospheres: [], bookId: null };
        expect(tab.session.snapshot().setup).toEqual(defaults);
        refuseWrites('sprintSetup');
        tab.session.saveSetup({ plannedMinutes: 60 });
        expect(tab.session.snapshot().setup.plannedMinutes).toBe(60);
        expect(openTab().session.snapshot().setup).toEqual(defaults);
    });

    test('dismiss closes only a finished sprint', async () => {
        const tab = openTab();
        begin(tab);
        tab.session.dismiss();
        expect(phase(tab)).toBe('running');
        await advance(25 * MINUTE);
        tab.session.dismiss();
        expect(phase(tab)).toBe('setup');
        expect(stored('readingSprints')).toHaveLength(1);
    });
});
