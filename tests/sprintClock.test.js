/**
 * @jest-environment jsdom
 *
 * The small clock, the page title and the announcements. Most tests drive a fake session, so each
 * snapshot is exact; the last group uses the real one.
 */
import fs from 'fs';
import path from 'path';
import { createSprintClock } from '../assets/js/components/SprintClock.js';
import { createSprintSession } from '../assets/js/services/sprintSession.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';

const TITLE = "Keeper's Character Sheet | Tome of Secrets";
const MARKUP = fs.readFileSync(path.resolve(__dirname, '../_includes/character-sheet/sprint-clock.html'), 'utf8')
    .replace(/\{%-?[\s\S]*?-?%\}/g, '').replace(/\{\{[\s\S]*?\}\}/g, '');

const setup = { phase: 'setup', running: null, secondsLeft: 0 };
const running = (secondsLeft, id = 's1', plannedMinutes = 25) =>
    ({ phase: 'running', running: { id, plannedMinutes, result: null }, secondsLeft });
const saving = (id = 's1') => ({ phase: 'saving', running: { id, plannedMinutes: 25, result: null }, secondsLeft: 0 });
const unsaved = (id = 's1') => ({ ...saving(id), phase: 'unsaved' });
const finished = (minutes = 25, points = 30, id = 's1') =>
    ({ phase: 'finished', running: { id, plannedMinutes: 25, result: { minutes, points } }, secondsLeft: 0 });

let clocks;
let said;
let visibility;

const root = () => document.querySelector('[data-sprint-clock]');
const link = () => root().querySelector('a');
const live = () => root().querySelector('[aria-live]');

function goTo(section) {
    document.querySelectorAll('[data-tab-panel]').forEach((panel) => {
        panel.classList.toggle('active', panel.dataset.tabPanel === section);
    });
    window.dispatchEvent(new CustomEvent('tos:tabChanged', { detail: { tabId: section } }));
}

/** A session that says what it is told to. */
function fakeSession(initial) {
    const listeners = new Set();
    let current = initial;
    return {
        snapshot: () => current,
        subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
        listeners,
        say(next) { current = next; listeners.forEach((listener) => listener(next)); }
    };
}

function open(initial = setup) {
    const session = fakeSession(initial);
    const clock = createSprintClock({ root: root(), session });
    clocks.push(clock);
    return { session, clock };
}

/** Leave the tab, or come back to it. */
function see(state) {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
}

/** Everything the live region was given, one entry per write (an empty write is a clearing). */
async function heard() {
    await Promise.resolve(); // MutationObserver callbacks
    return said.filter(Boolean);
}

beforeEach(() => {
    localStorage.clear();
    clocks = [];
    said = [];
    visibility = 'visible';
    jest.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    document.title = TITLE;
    document.body.className = '';
    document.body.innerHTML = `
        <div data-tab-panel="today" class="active"></div><div data-tab-panel="quests"></div>
        <div data-tab-panel="heart"><button type="button">Start reading</button></div>${MARKUP}`;
    new MutationObserver((changes) => changes.forEach(({ addedNodes }) => {
        said.push(addedNodes[0]?.textContent || '');
    })).observe(live(), { childList: true });
});

afterEach(() => {
    clocks.forEach((clock) => clock.destroy());
    jest.useRealTimers();
    jest.restoreAllMocks();
    document.body.innerHTML = '';
});

describe('the small clock', () => {
    test('hidden in setup and in the room; shown on other sections while running', () => {
        const { session } = open();
        expect(link().hidden).toBe(true);
        expect(document.body.classList.contains('has-sprint-clock')).toBe(false);

        session.say(running(754));
        expect(link().hidden).toBe(false);
        expect(link().textContent).toContain('12:34');
        expect(document.body.classList.contains('has-sprint-clock')).toBe(true);

        goTo('heart');
        expect(link().hidden).toBe(true);
        expect(document.body.classList.contains('has-sprint-clock')).toBe(false);
        session.say(running(753));
        expect(link().hidden).toBe(true);

        goTo('quests');
        expect(link().hidden).toBe(false);
        expect(link().textContent).toContain('12:33');

        session.say(setup);
        expect(link().hidden).toBe(true);
    });

    test('a page opened mid-sprint shows the clock at once, but not when it opens on the room', () => {
        open(running(600));
        expect(link().hidden).toBe(false);
        expect(link().textContent).toContain('10:00');
        clocks.pop().destroy();

        goTo('heart');
        open(running(600));
        expect(link().hidden).toBe(true);
    });

    test('says what became of the sprint', () => {
        const { session } = open(running(1));
        session.say(saving());
        expect(link().textContent).toContain('Saving sprint');
        session.say(unsaved());
        expect(link().textContent).toContain('Sprint not saved');
        expect(link().getAttribute('aria-label')).toBe('Sprint not saved. Go to the room');
        session.say(finished());
        expect(link().textContent).toContain('Sprint finished');
        expect(link().getAttribute('aria-label')).toBe('Sprint finished. Go to the room');
    });

    test('a sprint under a minute has ended, not finished, as the room says', () => {
        const { session } = open(running(1490));
        session.say(finished(0, 0));
        expect(link().textContent).toContain('Sprint ended');
        expect(link().getAttribute('aria-label')).toBe('Sprint ended. Go to the room');
        expect(document.title).toBe('Sprint ended');
        session.say(finished(1, 1));
        expect(link().textContent).toContain('Sprint finished');
        expect(document.title).toBe('Sprint finished');
    });

    test('the accessible name changes once a minute', async () => {
        const { session } = open(running(780));
        const names = [];
        const observer = new MutationObserver((changes) => changes.forEach(() => names.push(link().getAttribute('aria-label'))));
        observer.observe(link(), { attributes: true, attributeFilter: ['aria-label'] });
        expect(link().getAttribute('aria-label')).toBe('Reading sprint, 13 minutes left. Go to the room');

        for (let left = 779; left > 720; left -= 1) session.say(running(left));
        await Promise.resolve();
        expect(names).toEqual([]);
        expect(link().textContent).toContain('12:01');

        session.say(running(720));
        await Promise.resolve();
        expect(names).toEqual(['Reading sprint, 12 minutes left. Go to the room']);
        session.say(running(60));
        expect(link().getAttribute('aria-label')).toBe('Reading sprint, 1 minute left. Go to the room');
        observer.disconnect();
    });

    test('is a link to the room, and nothing in it has an id', () => {
        expect(link().dataset.navSection).toBe('heart');
        expect(link().getAttribute('href')).toMatch(/#heart$/);
        expect(root().querySelectorAll('[id]')).toHaveLength(0);
        // Outside the form, and only on the character sheet: the Rules pages do not run the game.
        const page = fs.readFileSync(path.resolve(__dirname, '../character-sheet.md'), 'utf8');
        expect(page.indexOf('sprint-clock.html')).toBeGreaterThan(page.indexOf('</form>'));
        const layout = fs.readFileSync(path.resolve(__dirname, '../_layouts/default.html'), 'utf8');
        expect(layout).not.toContain('sprint-clock.html');
        expect(layout).toContain('/assets/css/sprint-clock.css');
    });

    test.each([
        ['the Heart', 'heart'], ['a room that is not built', '99'], ['no room, from before the update', null], ['nothing at all', undefined]
    ])('a sprint from %s leads to the Heart', (_name, room) => {
        const { session } = open();
        link().dataset.navSection = 'elsewhere';
        link().setAttribute('href', '/character-sheet.html#elsewhere');
        const now = running(600);
        session.say({ ...now, running: { ...now.running, room } });
        expect(link().dataset.navSection).toBe('heart');
        expect(link().getAttribute('href')).toBe('/character-sheet.html#heart');
    });

    test('the second tap of a double tap presses nothing in the room; the keyboard still works', () => {
        jest.useFakeTimers();
        open(running(600));
        const pressed = jest.fn();
        const button = document.querySelector('[data-tab-panel="heart"] button');
        button.addEventListener('click', pressed);
        const click = (target, detail) => target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }));

        link().addEventListener('click', (event) => event.preventDefault()); // jsdom cannot navigate
        click(link(), 1);
        click(button, 2);
        expect(pressed).not.toHaveBeenCalled();
        click(button, 0);
        expect(pressed).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(600);
        click(button, 1);
        expect(pressed).toHaveBeenCalledTimes(2);
    });
});

describe('the page title', () => {
    test('follows the sprint and comes back exactly', () => {
        const { session } = open();
        expect(document.title).toBe(TITLE);
        session.say(running(754));
        expect(document.title).toBe('12:34 · Reading');
        goTo('heart'); // in the room too
        session.say(running(753));
        expect(document.title).toBe('12:33 · Reading');
        session.say(finished());
        expect(document.title).toBe('Sprint finished');
        goTo('quests');
        expect(document.title).toBe('Sprint finished');
        session.say(setup);
        expect(document.title).toBe(TITLE);
    });

    test('a page opened on a finished sprint also gets its own title back', () => {
        const { session } = open(finished());
        expect(document.title).toBe('Sprint finished');
        session.say(setup);
        expect(document.title).toBe(TITLE);
    });

    test('says when the sprint is not saved, and destroy puts everything back', () => {
        const { session, clock } = open(unsaved());
        expect(document.title).toBe('Sprint not saved');
        clock.destroy();
        expect(document.title).toBe(TITLE);
        expect(link().hidden).toBe(true);
        expect(session.listeners.size).toBe(0);
        goTo('quests');
        expect(link().hidden).toBe(true);
        expect(document.body.classList.contains('has-sprint-clock')).toBe(false);
    });
});

describe('announcements', () => {
    test('announces the start and the end once, not each second, and not after a reload', async () => {
        const { session } = open();
        session.say(running(1500));
        for (let left = 1499; left > 1430; left -= 1) session.say(running(left));
        expect(await heard()).toEqual(['Reading sprint started, 25 minutes.']);

        goTo('heart'); // the room has no live region of its own for sprints
        session.say(saving());
        session.say(finished());
        session.say(finished()); // a changed book publishes again
        goTo('quests');
        expect(await heard()).toEqual([
            'Reading sprint started, 25 minutes.', 'Sprint finished. 25 minutes read, 30 points.'
        ]);

        clocks.pop().destroy();
        said = [];
        open(finished()).session.say(finished());
        open(running(600)).session.say(running(599));
        expect(await heard()).toEqual([]);
    });

    test('a sprint that ends after a reload is still announced', async () => {
        const { session } = open(running(2));
        session.say(saving());
        session.say(finished());
        expect(await heard()).toEqual(['Sprint finished. 25 minutes read, 30 points.']);
    });

    test('one of a kind, and nothing earned', async () => {
        const { session } = open(running(1450));
        session.say(finished(1, 1));
        session.say(running(900, 's2', 15));
        session.say(finished(0, 0, 's2'));
        expect(await heard()).toEqual([
            'Sprint finished. 1 minute read, 1 point.',
            'Reading sprint started, 15 minutes.',
            'Sprint ended. Less than a minute, so nothing was logged.'
        ]);
    });

    test('a failed save is announced once, then the sprint when a retry works', async () => {
        const { session } = open(running(1));
        [saving(), unsaved(), saving(), unsaved(), saving(), finished()].forEach(session.say);
        expect(await heard()).toEqual([
            'Your sprint is finished but could not be saved yet.',
            'Sprint finished. 25 minutes read, 30 points.'
        ]);
    });

    test('a sprint that ends in a hidden tab is announced once, when the tab is seen again', async () => {
        const { session } = open(running(1500));
        see('hidden');
        [saving(), finished(), finished()].forEach(session.say);
        expect(await heard()).toEqual([]);

        see('visible');
        expect(await heard()).toEqual(['Sprint finished. 25 minutes read, 30 points.']);
        see('hidden');
        see('visible');
        session.say(finished());
        expect(await heard()).toEqual(['Sprint finished. 25 minutes read, 30 points.']);
    });

    test('a failed save in a hidden tab is announced on return too', async () => {
        const { session } = open(running(1));
        see('hidden');
        [saving(), unsaved()].forEach(session.say);
        see('visible');
        expect(await heard()).toEqual(['Your sprint is finished but could not be saved yet.']);
    });

    test('a start missed while hidden stays unsaid; the next one is news', async () => {
        const { session } = open();
        see('hidden');
        session.say(running(1500));
        see('visible');
        session.say(running(1400));
        expect(await heard()).toEqual([]);
        session.say(finished());
        session.say(running(1500, 's2'));
        expect(await heard()).toEqual([
            'Sprint finished. 25 minutes read, 30 points.', 'Reading sprint started, 25 minutes.'
        ]);
    });

    test('a sprint closed before the tab is seen again is not announced', async () => {
        const { session } = open(running(1));
        see('hidden');
        session.say(finished());
        session.say(setup);
        see('visible');
        expect(await heard()).toEqual([]);
    });

    test('two visible windows each say it once', async () => {
        const second = root().cloneNode(true);
        document.body.append(second);
        const spoken = [];
        new MutationObserver((changes) => changes.forEach(({ addedNodes }) => spoken.push(addedNodes[0]?.textContent)))
            .observe(second.querySelector('[aria-live]'), { childList: true });
        const { session } = open(running(1));
        const other = fakeSession(running(1));
        clocks.push(createSprintClock({ root: second, session: other }));

        [session, other].forEach((each) => { each.say(finished()); each.say(finished()); });
        see('visible'); // focus moving between them changes nothing
        const once = ['Sprint finished. 25 minutes read, 30 points.'];
        expect(await heard()).toEqual(once);
        expect(spoken).toEqual(once);
    });

    test('after destroy a return to the tab says nothing', async () => {
        const { session, clock } = open(running(1));
        see('hidden');
        session.say(finished());
        clock.destroy();
        see('visible');
        expect(await heard()).toEqual([]);
    });

    test('closing the sprint empties the region, so the same words are news next time', async () => {
        const { session } = open();
        session.say(running(1500));
        session.say(setup);
        expect(live().textContent).toBe('');
        session.say(running(1500, 's2'));
        expect(await heard()).toEqual(['Reading sprint started, 25 minutes.', 'Reading sprint started, 25 minutes.']);
    });
});

describe('with the real session', () => {
    const START = new Date(2026, 11, 26, 20, 0);
    let session;

    beforeEach(() => {
        jest.useFakeTimers();
        jest.setSystemTime(START);
        resetSchemaWriteGateForTests();
        const stateAdapter = new StateAdapter(createEmptyCharacterState());
        session = createSprintSession({ stateAdapter, getForcedBuffIds: () => [] });
        clocks.push(createSprintClock({ root: root(), session }), session);
    });

    test('a sprint credited in another tab reads finished here', async () => {
        session.start({ plannedMinutes: 25, atmospheres: [], book: null });
        expect(link().textContent).toContain('25:00');
        const record = JSON.parse(localStorage.getItem('runningSprint'));
        const { id, startedAt, plannedMinutes, atmospheres, bookId, bookTitle } = record;
        const result = { minutes: 10, finished: false, points: 10, logged: [], already: [], full: [], inactive: [] };
        jest.setSystemTime(START.getTime() + 600_000);
        localStorage.setItem('readingSprints', JSON.stringify([
            { id, startedAt, plannedMinutes, minutes: 10, finished: false, points: 10, atmospheres, bookId, bookTitle }
        ]));
        localStorage.setItem('runningSprint', JSON.stringify({ ...record, endedAt: new Date().toISOString(), result }));
        window.dispatchEvent(new StorageEvent('storage', { key: 'runningSprint' }));
        await jest.advanceTimersByTimeAsync(0);

        expect(link().textContent).toContain('Sprint finished');
        expect(document.title).toBe('Sprint finished');
    });

    test.each([
        ['its timers ran on', () => jest.advanceTimersByTimeAsync(1000)],
        ['the page was frozen', async () => {}]
    ])('a sprint that ended while the tab was hidden is announced once on return: %s', async (_name, whileHidden) => {
        session.start({ plannedMinutes: 25, atmospheres: [], book: null });
        await heard();
        said = [];
        see('hidden');
        jest.setSystemTime(START.getTime() + 25 * 60_000);
        await whileHidden();
        expect(await heard()).toEqual([]);

        see('visible');
        await jest.advanceTimersByTimeAsync(1000);
        see('hidden');
        see('visible');
        await jest.advanceTimersByTimeAsync(1000);
        expect(await heard()).toEqual(['Sprint finished. 25 minutes read, 30 points.']);
    });

    test('after the phone was locked the clock reads the time, it did not count', () => {
        session.start({ plannedMinutes: 25, atmospheres: [], book: null });
        jest.setSystemTime(START.getTime() + 20 * 60_000); // no timer ran meanwhile
        document.dispatchEvent(new Event('visibilitychange'));
        expect(link().textContent).toContain('5:00');
        expect(document.title).toBe('5:00 · Reading');
    });
});
