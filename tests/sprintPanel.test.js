/**
 * @jest-environment jsdom
 *
 * The sprint's screens, drawn from a hand-made session: what each shows, what each control asks the
 * session for, and what keeps its element and focus. roomController.test.js runs the panel
 * with the real session.
 */
import { chosenAtmospheres, createSprintPanel } from '../assets/js/components/SprintPanel.js';
import { toast } from '../assets/js/ui/toast.js';

const HEARTH = { id: 'the-cozy-hearth', name: 'The Cozy Hearth', description: 'Sit by a fire.', loggedToday: false };
const TEA = { id: 'the-herbalists-nook', name: "The Herbalist's Nook", description: 'Brew a cup of tea.', loggedToday: true };
const GARDEN = { id: 'b1', title: 'The Star Garden', onQuest: true };
const MOTH = { id: 'b2', title: 'Moth Hour', onQuest: false };

const NOW = new Date(2026, 11, 26, 20, 0); // local time
const running = (more = {}) => ({
    id: 's1', startedAt: NOW.toISOString(), date: '2026-12-26', plannedMinutes: 25, atmospheres: [HEARTH.id],
    bookId: null, bookTitle: null, endedAt: null, result: null, ...more
});
const result = (more = {}) => ({
    minutes: 25, finished: true, points: 30, logged: [], already: [], full: [], inactive: [], ...more
});

let root, panel, session, state, listeners, atmospheres, books, balance, getAtmospheres, onSelect, onSpend;

const $ = (name) => root.querySelector(`[data-sprint="${name}"]`);
const lengthButton = (minutes) => root.querySelector(`[data-sprint-length="${minutes}"]`);
const buffButton = (id) => root.querySelector(`[data-sprint-atmosphere="${id}"]`);
const pressed = (selector) => [...root.querySelectorAll(selector)].filter((b) => b.getAttribute('aria-pressed') === 'true');
const text = () => root.textContent.replace(/\s+/g, ' ').trim();
const choose = (value) => {
    $('book').value = value;
    $('book').dispatchEvent(new Event('change', { bubbles: true }));
};
const publish = (change) => {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener(state));
};
const finish = (resultChange, runningChange) =>
    publish({ phase: 'finished', secondsLeft: 0, running: running({ result: result(resultChange), ...runningChange }) });

function mount(change = {}) {
    state = { ...state, ...change };
    panel = createSprintPanel({
        root, session, room: 'heart', getAtmospheres, getBooks: () => books, getBalance: () => balance, onSelect, onSpend
    });
    panel.render();
}

beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    document.body.innerHTML = '<form><button type="button" id="elsewhere"></button><section></section></form>';
    root = document.querySelector('section');
    listeners = new Set();
    atmospheres = [HEARTH, TEA];
    getAtmospheres = jest.fn(() => atmospheres);
    books = [MOTH, GARDEN];
    balance = 120;
    onSelect = jest.fn();
    onSpend = jest.fn();
    state = {
        phase: 'setup', running: null, secondsLeft: 0,
        setup: { plannedMinutes: 25, atmospheres: [], bookId: null }
    };
    session = {
        snapshot: () => state,
        subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
        saveSetup: jest.fn((partial) => publish({ setup: { ...state.setup, ...partial } })),
        start: jest.fn(() => { publish({ phase: 'running', running: running(), secondsLeft: 1500 }); return { ok: true }; }),
        endEarly: jest.fn(async () => finish({ minutes: 4, finished: false, points: 4 })),
        retry: jest.fn(async () => publish({ phase: 'saving' })),
        dismiss: jest.fn(() => publish({ phase: 'setup', running: null })),
        setBook: jest.fn(async () => true)
    };
});

afterEach(() => {
    panel?.destroy();
    jest.restoreAllMocks();
    jest.useRealTimers();
});

describe('setting up', () => {
    test('four lengths, this month\'s atmospheres, the books and the points', () => {
        mount();
        expect($('heading').textContent).toBe('Read here');
        expect([...root.querySelectorAll('[data-sprint-length]')].map((b) => b.textContent)).toEqual(['15 min', '25 min', '45 min', '60 min']);
        expect(pressed('[data-sprint-length]')).toEqual([lengthButton(25)]);
        expect(buffButton(HEARTH.id).textContent).toContain('Sit by a fire.');
        expect(buffButton(TEA.id).textContent).toContain('Already logged today');
        expect(buffButton(TEA.id).textContent).not.toContain('Brew a cup of tea.');
        expect(pressed('[data-sprint-atmosphere]')).toEqual([]); // nothing is chosen for you
        expect($('balance').textContent).toBe('120 points saved');
    });

    test('one point is singular', () => {
        balance = 1;
        mount();
        expect($('balance').textContent).toBe('1 point saved');
    });

    test('choosing keeps the pressed element, and goes to the session', () => {
        mount();
        const fifteen = lengthButton(15);
        fifteen.focus();
        fifteen.click();
        expect(session.saveSetup).toHaveBeenLastCalledWith({ plannedMinutes: 15 });
        expect(pressed('[data-sprint-length]')).toEqual([fifteen]);
        expect(document.activeElement).toBe(fifteen);

        const hearth = buffButton(HEARTH.id);
        hearth.click();
        buffButton(TEA.id).click();
        expect(session.saveSetup).toHaveBeenLastCalledWith({ atmospheres: [HEARTH.id, TEA.id] });
        expect(pressed('[data-sprint-atmosphere]')).toEqual([hearth, buffButton(TEA.id)]);
        hearth.click();
        expect(session.saveSetup).toHaveBeenLastCalledWith({ atmospheres: [TEA.id] });
        expect(pressed('[data-sprint-atmosphere]')).toEqual([buffButton(TEA.id)]);
    });

    test('tells which atmosphere was selected, after the session has it, and not which was deselected', () => {
        mount();
        onSelect.mockImplementation((id) => expect(state.setup.atmospheres).toContain(id));
        buffButton(TEA.id).click();
        expect(onSelect.mock.calls).toEqual([[TEA.id]]);
        buffButton(TEA.id).click();
        expect(onSelect).toHaveBeenCalledTimes(1);
    });

    test('a hint is one more line on its button, as text', () => {
        atmospheres = [HEARTH, { ...TEA, hint: 'No <b>room</b>.' }];
        mount();
        expect(buffButton(TEA.id).querySelector('.heart-sprint__hint').textContent).toBe('No <b>room</b>.');
        expect(buffButton(TEA.id).textContent).toContain('Already logged today');
        expect(buffButton(HEARTH.id).querySelector('.heart-sprint__hint')).toBeNull();
    });

    test('Start hands over the length, the atmospheres and the book', () => {
        mount();
        lengthButton(45).click();
        buffButton(HEARTH.id).click();
        choose('b1');
        $('start').click();
        expect(session.start).toHaveBeenCalledWith({
            plannedMinutes: 45, atmospheres: [HEARTH.id], book: { id: 'b1', title: 'The Star Garden' }, room: 'heart'
        });
    });

    test('remembered choices drop a buff no longer active and a finished book', () => {
        mount({ setup: { plannedMinutes: 60, atmospheres: ['the-excavation', HEARTH.id], bookId: 'finished-long-ago' } });
        expect(pressed('[data-sprint-length]')).toEqual([lengthButton(60)]);
        expect(pressed('[data-sprint-atmosphere]')).toEqual([buffButton(HEARTH.id)]);
        expect($('book').value).toBe('');
        expect($('book').selectedOptions[0].textContent).toBe('No book');
        $('start').click();
        expect(session.start).toHaveBeenCalledWith({ plannedMinutes: 60, atmospheres: [HEARTH.id], book: null, room: 'heart' });
    });

    test('the last book returns while it is unfinished', () => {
        mount({ setup: { ...state.setup, bookId: 'b2' } });
        expect($('book').value).toBe('b2');
    });

    test('None active: a link to the decks, and Start still works', () => {
        atmospheres = [];
        mount({ setup: { ...state.setup, atmospheres: [HEARTH.id] } });
        expect(text()).toContain('No atmospheres active this month.');
        const link = root.querySelector('a');
        expect([link.textContent, link.getAttribute('href'), link.dataset.quickAction]).toEqual(['Draw a card ›', '#quests', 'draw-quest']);
        $('start').click();
        expect(session.start).toHaveBeenCalledWith(expect.objectContaining({ atmospheres: [] }));
    });

    test('books are grouped, No book first', () => {
        mount();
        const labels = [...$('book').children].map((el) => el.label || el.textContent);
        expect(labels).toEqual(['No book', 'On a quest', 'Other unfinished books']);
        expect([...$('book').querySelectorAll('optgroup')].map((g) => g.textContent)).toEqual(['The Star Garden', 'Moth Hour']);
        expect($('book').closest('label').textContent).toContain('What are you reading?');
    });

    test('an empty group is left out', () => {
        books = [MOTH];
        mount();
        expect([...$('book').querySelectorAll('optgroup')].map((g) => g.label)).toEqual(['Other unfinished books']);
    });

    test('no unfinished books hides the book choice', () => {
        books = [];
        mount();
        expect($('book')).toBeNull();
        expect(text()).not.toContain('What are you reading?');
        expect($('start')).not.toBeNull();
    });

    test('titles and names with markup stay text', () => {
        books = [{ id: 'x"y', title: '<b>Bold</b> & "quoted"', onQuest: false }];
        atmospheres = [{ ...HEARTH, name: '<i>Hearth</i>', description: '<img src=x>' }];
        mount();
        expect(root.querySelector('b, i, img')).toBeNull();
        choose('x"y');
        expect($('book').selectedOptions[0].textContent).toBe('<b>Bold</b> & "quoted"');
        expect(buffButton(HEARTH.id).textContent).toContain('<img src=x>');
        finish({}, { bookId: 'gone', bookTitle: '<b>Gone</b>' });
        expect(root.querySelector('b')).toBeNull();
        expect($('book').selectedOptions[0].textContent).toBe('<b>Gone</b>');
    });

    test('a list that changes is drawn again and focus stays on the same choice', () => {
        mount();
        buffButton(TEA.id).focus();
        atmospheres = [TEA];
        panel.render();
        expect(buffButton(HEARTH.id)).toBeNull();
        expect(document.activeElement).toBe(buffButton(TEA.id));
        // The focused one itself goes.
        atmospheres = [HEARTH];
        panel.render();
        expect(document.activeElement).toBe($('heading'));
    });

    test('drawing again with nothing new replaces no element', () => {
        mount();
        const before = [...root.querySelectorAll('*')];
        balance = 130;
        panel.render();
        expect([...root.querySelectorAll('*')]).toEqual(before);
        expect($('balance').textContent).toBe('130 points saved');
    });

    test('a start that cannot be stored says so and stays here', () => {
        const error = jest.spyOn(toast, 'error').mockImplementation(() => {});
        session.start.mockReturnValue({ ok: false, reason: 'storage' });
        mount();
        $('start').click();
        expect(error).toHaveBeenCalledWith("The sprint couldn't start: this browser's storage is full.");
        expect($('start')).not.toBeNull();
    });

    test('a start refused because one is running shows that one, without an error', () => {
        const error = jest.spyOn(toast, 'error').mockImplementation(() => {});
        session.start.mockImplementation(() => {
            publish({ phase: 'running', running: running({ id: 'other' }), secondsLeft: 600 });
            return { ok: false, reason: 'running' };
        });
        mount();
        $('start').click();
        expect(error).not.toHaveBeenCalled();
        expect($('clock').textContent).toBe('10:00');
    });
});

describe('running', () => {
    test('shows the clock and End early, and nothing to set up', () => {
        mount({ phase: 'running', running: running(), secondsLeft: 1500 });
        expect($('clock').textContent).toBe('25:00');
        expect($('clock').getAttribute('role')).toBe('timer');
        expect($('clock').getAttribute('aria-live')).toBe('off');
        expect(text()).toContain('Enjoy your book.');
        expect([...root.querySelectorAll('button')]).toEqual([$('end')]);
        expect($('end').textContent).toBe('End early');
        expect(root.querySelector('select, a')).toBeNull();
    });

    test('a tick changes the clock text and replaces no element', () => {
        mount({ phase: 'running', running: running(), secondsLeft: 1500 });
        const before = [...root.querySelectorAll('*')];
        $('end').focus();
        getAtmospheres.mockClear();
        publish({ secondsLeft: 1499 });
        expect($('clock').textContent).toBe('24:59');
        expect([...root.querySelectorAll('*')]).toEqual(before);
        expect(document.activeElement).toBe($('end'));
        expect(getAtmospheres).not.toHaveBeenCalled(); // it reads the whole sheet
    });
});

describe('finished', () => {
    test('minutes, points, each non-empty list, the book and the balance', () => {
        mount({ phase: 'running', running: running(), secondsLeft: 1 });
        balance = 150;
        finish(
            { logged: [HEARTH.id, 'the-excavation'], already: [TEA.id], full: ['the-wanderers-path'], inactive: ['the-candlight-study'] },
            { bookId: 'b1', bookTitle: 'The Star Garden' }
        );
        expect($('heading').textContent).toBe('You read for 25 minutes');
        expect($('points').textContent).toBe('+30 points');
        expect(text()).toContain('25 for time, 5 for finishing.');
        // Names, also of buffs that are not on this month's list.
        expect([...root.querySelectorAll('[data-sprint-list]')].map((p) => p.textContent)).toEqual([
            'Logged for today: The Cozy Hearth, The Excavation',
            "Already logged today: The Herbalist's Nook",
            "Already at 31 days: The Wanderer's Path",
            'No longer active: The Candlight Study'
        ]);
        expect($('book').value).toBe('b1');
        expect($('balance').textContent).toBe('150 points saved');
        expect($('again').textContent).toBe('Read again');
    });

    test('empty lists are left out', () => {
        mount();
        finish({ logged: [HEARTH.id] });
        expect(root.querySelectorAll('[data-sprint-list]')).toHaveLength(1);
        finish({}, { id: 's2' });
        expect(root.querySelectorAll('[data-sprint-list]')).toHaveLength(0);
    });

    test('credited by another tab: no lists', () => {
        mount();
        finish({ logged: null, already: null, full: null, inactive: null });
        expect($('points').textContent).toBe('+30 points');
        expect(root.querySelectorAll('[data-sprint-list]')).toHaveLength(0);
    });

    test('a sprint of another day names it', () => {
        jest.setSystemTime(new Date(2026, 11, 27, 0, 14));
        mount();
        finish({ logged: [HEARTH.id], already: [TEA.id] });
        expect([...root.querySelectorAll('[data-sprint-list]')].map((p) => p.textContent)).toEqual([
            'Logged for Dec 26: The Cozy Hearth',
            "Already logged that day: The Herbalist's Nook"
        ]);
    });

    test('ended early: one point for each minute', () => {
        mount();
        finish({ minutes: 12, finished: false, points: 12 });
        expect($('heading').textContent).toBe('You read for 12 minutes');
        expect($('points').textContent).toBe('+12 points');
        expect(text()).toContain('One for each minute.');
        expect(text()).not.toContain('for finishing');
    });

    test('one minute, one point: both singular', () => {
        mount();
        finish({ minutes: 1, finished: false, points: 1 });
        expect($('heading').textContent).toBe('You read for 1 minute');
        expect($('points').textContent).toBe('+1 point');
    });

    test('under a minute: nothing was logged, and no book to choose', () => {
        mount();
        finish({ minutes: 0, finished: false, points: 0 });
        expect($('heading').textContent).toBe('Sprint ended');
        expect(text()).toContain('Less than a minute, so nothing was logged.');
        expect($('points')).toBeNull();
        expect($('book')).toBeNull();
        expect($('again')).not.toBeNull();
        expect($('balance').textContent).toBe('120 points saved');
    });

    test('changing the book asks the session; No book clears it', () => {
        mount();
        finish();
        expect($('book').value).toBe('');
        choose('b2');
        expect(session.setBook).toHaveBeenLastCalledWith({ id: 'b2', title: 'Moth Hour' });
        choose('');
        expect(session.setBook).toHaveBeenLastCalledWith(null);
        expect(session.saveSetup).not.toHaveBeenCalled(); // setBook remembers it
    });

    test.each([
        ['refused', async () => false],
        ['failed', async () => { throw new Error('full'); }]
    ])('a book change that is %s says so and shows the saved book again', async (_how, setBook) => {
        const error = jest.spyOn(toast, 'error').mockImplementation(() => {});
        session.setBook.mockImplementation(setBook);
        mount();
        finish({}, { bookId: 'b1', bookTitle: 'The Star Garden' });
        choose('b2');
        await jest.advanceTimersByTimeAsync(0);
        expect(error).toHaveBeenCalledWith("The book couldn't be saved.");
        expect($('book').value).toBe('b1');
    });

    test('a book finished or deleted meanwhile is still named', () => {
        books = [];
        mount();
        finish({}, { bookId: 'b9', bookTitle: 'Gone Now' });
        expect($('book').selectedOptions[0].textContent).toBe('Gone Now');
    });

    test('with no books and none read, there is no choice', () => {
        books = [];
        mount();
        finish();
        expect($('book')).toBeNull();
    });

    test('Read again dismisses the sprint', () => {
        mount();
        finish();
        $('again').click();
        expect(session.dismiss).toHaveBeenCalledTimes(1);
        expect($('heading').textContent).toBe('Read here');
    });
});

describe('Spend points', () => {
    test.each([['a sprint', 25], ['one under a minute', 0]])('the finished screen of %s offers it after Read again', (_name, minutes) => {
        mount();
        finish({ minutes, points: minutes });
        expect([...root.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Read again', 'Spend points']);
        $('spend').click();
        expect(onSpend).toHaveBeenCalledTimes(1);
        expect(session.dismiss).not.toHaveBeenCalled(); // the controller does, once Decorate has the room
    });

    test('once Decorate has taken the panel\u2019s place, the heading leaves focus where it is', () => {
        mount();
        finish();
        const elsewhere = document.getElementById('elsewhere');
        onSpend.mockImplementation(() => {
            session.dismiss();
            root.hidden = true;
            elsewhere.focus();
        });
        $('spend').click();
        expect(document.activeElement).toBe(elsewhere);
    });
});

describe('saving', () => {
    test('while the credit is under way there is nothing to press', () => {
        mount({ phase: 'saving', running: running() });
        expect(text()).toBe('Saving your sprint…');
        expect(root.querySelector('button')).toBeNull();
    });

    test('a failed credit offers Try again', () => {
        mount({ phase: 'unsaved', running: running() });
        expect(text()).toContain('Your sprint is finished but could not be saved yet.');
        expect($('retry').textContent).toBe('Try again');
        $('retry').click();
        expect(session.retry).toHaveBeenCalledTimes(1);
        expect(document.activeElement).toBe($('heading'));
    });
});

describe('focus', () => {
    test('each press that changes the screen moves focus to the heading, never to a button', async () => {
        mount();
        const heading = $('heading');
        expect(heading.getAttribute('tabindex')).toBe('-1');
        // Not focused first: Safari does not focus a clicked button.
        $('start').click();
        expect(document.activeElement).toBe(heading);
        document.activeElement.blur();
        $('end').click();
        await jest.advanceTimersByTimeAsync(0);
        expect(document.activeElement).toBe(heading);
        document.activeElement.blur();
        $('again').click();
        expect(document.activeElement).toBe(heading);
        expect($('heading')).toBe(heading); // one element for every screen
    });

    test('when the time runs out, focus moves only if it was in the panel', () => {
        mount({ phase: 'running', running: running(), secondsLeft: 1 });
        const elsewhere = document.getElementById('elsewhere');
        elsewhere.focus();
        finish();
        expect(document.activeElement).toBe(elsewhere);

        publish({ phase: 'running', running: running({ id: 's2' }), secondsLeft: 1 });
        $('end').focus();
        finish({}, { id: 's2' });
        expect(document.activeElement).toBe($('heading'));
    });

    test('closed in another tab, focus goes to the heading, not to the next screen\u2019s book list', () => {
        mount();
        finish();
        $('book').focus();
        publish({ phase: 'setup', running: null });
        expect($('book')).not.toBeNull();
        expect(document.activeElement).toBe($('heading'));
    });

    test('a refused start leaves focus on Start', () => {
        jest.spyOn(toast, 'error').mockImplementation(() => {});
        session.start.mockReturnValue({ ok: false, reason: 'storage' });
        mount();
        $('start').focus();
        $('start').click();
        expect(document.activeElement).toBe($('start'));
    });
});

test('no control has an id or a name, and every button has type="button"', () => {
    mount();
    const check = (selector) => {
        expect(root.querySelector(selector)).not.toBeNull();
        expect(root.querySelector('[id], [name]')).toBeNull();
        root.querySelectorAll('button').forEach((button) => expect(button.getAttribute('type')).toBe('button'));
    };
    check('[data-sprint="start"]');
    publish({ phase: 'running', running: running(), secondsLeft: 1500 });
    check('[data-sprint="end"]');
    publish({ phase: 'saving' });
    check('[data-sprint="heading"]');
    publish({ phase: 'unsaved' });
    check('[data-sprint="retry"]');
    finish();
    check('[data-sprint="again"]');
});

test('destroy() stops listening to the session and to clicks', () => {
    mount();
    panel.destroy();
    $('start').click();
    expect(session.start).not.toHaveBeenCalled();
    publish({ phase: 'running', running: running(), secondsLeft: 1500 });
    expect($('clock')).toBeNull();
});

test('chosenAtmospheres keeps the chosen ones that are active, in the order chosen', () => {
    expect(chosenAtmospheres({ atmospheres: [TEA.id, 'gone', HEARTH.id] }, [HEARTH, TEA])).toEqual([TEA.id, HEARTH.id]);
});
