/**
 * @jest-environment jsdom
 *
 * The choosing screen drawn from a small made-up room: what each spot and thing says, which choice
 * is passed on, and what keeps its element and focus. e2e/place-panel.spec.js checks sizes,
 * scrolling and real keys.
 */
import { createPlacePanel } from '../assets/js/components/PlacePanel.js';

const NO_PICTURE = 'No picture yet. Its bonus still works.';
const PHONE = '(max-width: 768px)';

const spot = (id, kind, name) => ({ id, kind, name, holds: null, isWaiting: false });
const thing = (id, name, note, rest = {}) => ({ id, name, note, hasPicture: true, ...rest });

let root, panel, spots, things, openId, onOpen, onPick, scrolled;

/** What Task 7's controller will do, without a save: `things` by the kind of the open spot. */
function getView() {
    const open = spots.find(({ id }) => id === openId);
    return {
        spots: spots.map((each) => ({ ...each, isOpen: each.id === openId })),
        things: open ? things[open.kind].map((each) => {
            const at = spots.find(({ holds, isWaiting }) => holds === each.name && !isWaiting);
            return { ...each, isHere: at?.id === openId, elsewhere: at && at.id !== openId ? at.name : null };
        }) : []
    };
}

function place(spotId, pieceId) {
    const { name } = Object.values(things).flat().find(({ id }) => id === pieceId) ?? { name: null };
    spots = spots.map((each) => {
        if (each.id === spotId) return { ...each, holds: name, isWaiting: false };
        return name && each.holds === name ? { ...each, holds: null } : each;
    });
}

const change = (id, values) => {
    spots = spots.map((each) => (each.id === id ? { ...each, ...values } : each));
};
const $$ = (selector) => [...root.querySelectorAll(selector)];
const spotButton = (id) => root.querySelector(`[data-place-spot="${id}"] [aria-expanded]`);
const holds = (id) => spotButton(id).querySelector('[data-place="holds"]').textContent;
const list = () => root.querySelector('[data-place="list"]');
const choices = () => $$('[data-place="list"] button');
const choice = (name) => choices().find((el) => el.querySelector('[data-place="name"]').textContent === name);
const note = (name) => choice(name).querySelector('[data-place="note"]').textContent;
const live = () => root.querySelector('[aria-live="polite"]').textContent.trim();
const pressed = () => choices().filter((el) => el.getAttribute('aria-pressed') === 'true')
    .map((el) => el.querySelector('[data-place="name"]').textContent);
const press = (el, init) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    el.dispatchEvent(event);
    return event;
};
const tap = (el, { x = 0, y = 0 } = {}) =>
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: x, clientY: y }));

beforeEach(() => {
    jest.useFakeTimers();
    scrolled = [];
    Element.prototype.scrollIntoView = function record(options) { scrolled.push([this, options]); };
    document.body.innerHTML = '<form><button type="button" id="elsewhere"></button><section></section></form>';
    root = document.querySelector('section');
    openId = null;
    spots = [
        spot('floor-2', 'floor', 'By the hearth'),
        spot('wall-1', 'wall', 'Above the mantel'),
        spot('floor-3', 'floor', 'By the entrance'),
        spot('own-cat', 'own', "On the booth's blanket")
    ];
    const cat = thing('tome-bound-cat', 'Tome-Bound Cat', "In this room's slot");
    things = {
        floor: [cat, thing('mystical-moth', 'Mystical Moth', 'Equipped'),
            thing('soundscape', 'The Soundscape Spire', 'Soft music this month'),
            thing('new-owl', 'New Owl', 'Equipped', { hasPicture: false })],
        wall: [thing('gilded-painting', 'Gilded Painting', 'Equipped')],
        own: [cat]
    };
    onOpen = jest.fn((id) => { openId = id; });
    onPick = jest.fn(place);
    panel = createPlacePanel({ root, getView, onOpen, onPick });
    panel.render();
});

afterEach(() => {
    panel.destroy();
    jest.runAllTimers(); // the pointer guard ends
    jest.useRealTimers();
    delete Element.prototype.scrollIntoView;
    delete window.matchMedia;
});

describe('a thing that comes back by itself', () => {
    const COMES_BACK = 'It comes back on your next visit while its atmosphere is selected.';
    const row = (name) => $$('[data-place="thing"]').find((el) => el.textContent.includes(name));
    const noteOfSpire = () => row('The Soundscape Spire').querySelector('[data-place="note"]').textContent;

    test.each([
        ['emptied', 'Leave it empty', 'By the hearth: empty now.'],
        ['given to another', 'Mystical Moth', 'Mystical Moth now stands by the hearth.']
    ])('says so on its row and aloud when its spot is %s', (_name, other, said) => {
        const spire = things.floor.find(({ id }) => id === 'soundscape');
        Object.defineProperty(spire, 'comesBack', {
            enumerable: true, get: () => !spots.some(({ holds }) => holds === spire.name)
        });
        spotButton('floor-2').click();
        row('The Soundscape Spire').click();
        expect(noteOfSpire()).toBe('Soft music this month');
        row(other).click();
        expect(noteOfSpire()).toBe(COMES_BACK);
        expect(live()).toBe(`${said} The Soundscape Spire: ${COMES_BACK}`);
        row('Tome-Bound Cat').click(); // it was out already
        expect(live()).toBe('Tome-Bound Cat now stands by the hearth.');
    });
});

describe('The spots', () => {
    test('stand under three headings, in this order', () => {
        expect($$('h3, h4').map((el) => el.textContent))
            .toEqual(['What stands here', 'On the floor', 'On the wall', 'A place of its own']);
        expect($$('[data-place-kind]').map((el) => [...el.querySelectorAll('[data-place-spot]')].map((s) => s.dataset.placeSpot)))
            .toEqual([['floor-2', 'floor-3'], ['wall-1'], ['own-cat']]);
    });

    test('a heading without spots is hidden, and comes back in place', () => {
        const all = spots;
        spots = spots.filter(({ kind }) => kind !== 'own');
        panel.render();
        expect(root.querySelector('[data-place-kind="own"]').hidden).toBe(true);
        spots = all;
        panel.render();
        expect(root.querySelector('[data-place-kind="own"]').hidden).toBe(false);
        expect(spotButton('own-cat')).not.toBeNull();
    });

    test('say what they hold: a thing, nothing, or a thing that is not here now', () => {
        change('floor-2', { holds: 'Tome-Bound Cat' });
        change('floor-3', { holds: 'Mystical Moth', isWaiting: true });
        panel.render();
        expect(['floor-2', 'wall-1', 'floor-3'].map(holds)).toEqual(['Tome-Bound Cat', 'Empty', 'Mystical Moth, not here now']);
        expect(spotButton('floor-2').textContent).toMatch(/By the hearth\s+Tome-Bound Cat/);
    });
});

describe('Opening', () => {
    test('unfolds the list under its spot and closes the other; pressing again closes it', () => {
        expect(list()).toBeNull();
        spotButton('floor-2').click();
        expect(onOpen).toHaveBeenLastCalledWith('floor-2');
        expect(spotButton('floor-2').getAttribute('aria-expanded')).toBe('true');
        expect(spotButton('floor-2').nextElementSibling).toBe(list());
        expect(list().getAttribute('aria-label')).toBe('By the hearth');

        spotButton('wall-1').click();
        expect(onOpen).toHaveBeenLastCalledWith('wall-1');
        expect($$('[data-place="list"]')).toHaveLength(1);
        expect($$('[aria-expanded="true"]')).toEqual([spotButton('wall-1')]);
        expect(spotButton('wall-1').nextElementSibling).toBe(list());

        spotButton('wall-1').click();
        expect(onOpen).toHaveBeenLastCalledWith(null);
        expect(list()).toBeNull();
    });

    test('ignores the second tap of a double tap, wherever it lands, but not the keyboard', () => {
        tap(spotButton('floor-2'));
        tap(choice('Tome-Bound Cat'));
        tap(spotButton('floor-2'));
        expect(onPick).not.toHaveBeenCalled();
        expect(openId).toBe('floor-2');
        choice('Tome-Bound Cat').click(); // detail 0, as from Enter
        expect(onPick).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(600);
        tap(choice('Mystical Moth'));
        expect(onPick).toHaveBeenCalledTimes(2);
    });

    test('a held Enter presses once', () => {
        expect(press(spotButton('floor-2'), { key: 'Enter' }).defaultPrevented).toBe(false);
        expect(press(spotButton('floor-2'), { key: 'Enter', repeat: true }).defaultPrevented).toBe(true);
        spotButton('floor-2').click();
        expect(press(choice('Mystical Moth'), { key: 'Enter', repeat: true }).defaultPrevented).toBe(true);
        expect(press(choice('Mystical Moth'), { key: 'Tab', repeat: true }).defaultPrevented).toBe(false);
    });

    test('brings the spot to the top on the phone, and into sight on the desktop', () => {
        window.matchMedia = (query) => ({ matches: query === PHONE });
        spotButton('floor-2').click();
        expect(scrolled).toEqual([[spotButton('floor-2'), { block: 'start', behavior: 'smooth' }]]);
        window.matchMedia = () => ({ matches: true }); // and reduced motion
        spotButton('wall-1').click();
        expect(scrolled[1]).toEqual([spotButton('wall-1'), { block: 'start', behavior: 'auto' }]);
        window.matchMedia = () => ({ matches: false });
        spotButton('floor-3').click();
        expect(scrolled[2]).toEqual([spotButton('floor-3'), { block: 'nearest', behavior: 'smooth' }]);
        spotButton('floor-3').click(); // closing does not scroll
        expect(scrolled).toHaveLength(3);
    });
});

describe('The list', () => {
    test('has "Leave it empty" first, then each thing with its note', () => {
        change('floor-3', { holds: 'Mystical Moth' });
        spotButton('floor-2').click();
        expect(choices().map((el) => el.querySelector('[data-place="name"]').textContent))
            .toEqual(['Leave it empty', 'Tome-Bound Cat', 'Mystical Moth', 'The Soundscape Spire', 'New Owl']);
        expect(note('Tome-Bound Cat')).toBe("In this room's slot");
        expect(note('Mystical Moth')).toBe('Now by the entrance');
        expect(note('The Soundscape Spire')).toBe('Soft music this month');
        expect(pressed()).toEqual(['Leave it empty']);
    });

    test('presses what stands here, and nothing while a thing is waited for', () => {
        change('floor-2', { holds: 'Tome-Bound Cat' });
        spotButton('floor-2').click();
        expect(pressed()).toEqual(['Tome-Bound Cat']);
        change('floor-2', { holds: 'Pocket Dragon', isWaiting: true });
        panel.render();
        expect(pressed()).toEqual([]);
        choice('Leave it empty').click();
        expect(onPick).toHaveBeenCalledWith('floor-2', null);
    });

    test('a thing without a drawing cannot be chosen, and a press says why, each time', () => {
        spotButton('floor-2').click();
        expect(choice('New Owl').getAttribute('aria-disabled')).toBe('true');
        expect(choice('Mystical Moth').hasAttribute('aria-disabled')).toBe(false);
        expect(note('New Owl')).toBe(NO_PICTURE);
        choice('New Owl').click();
        expect(live()).toBe(NO_PICTURE);
        const first = root.querySelector('[aria-live]').textContent;
        choice('New Owl').click();
        expect(live()).toBe(NO_PICTURE);
        expect(root.querySelector('[aria-live]').textContent).not.toBe(first); // or it is not read again
        expect(onPick).not.toHaveBeenCalled();
    });

    test.each([
        ['floor-2', "Equip a familiar, or put one in this room's slot, and you can place it here. Some of the month's atmospheres can stand here too."],
        ['wall-1', "Equip an item, or put one in this room's slot, and you can place it here."],
        ['own-cat', "Only one thing fits here. Equip it, or put it in this room's slot, and you can place it here."]
    ])('with nothing to choose, %s says how to get something', (id, text) => {
        spotButton(id).click();
        const hint = root.querySelector('[data-place="nothing"]');
        expect(hint.hidden).toBe(true);
        things = { floor: [], wall: [], own: [] };
        panel.render();
        expect(hint.hidden).toBe(false);
        expect(hint.textContent).toBe(text);
    });

    test('a place of its own offers its one thing, and moves it there', () => {
        change('floor-3', { holds: 'Tome-Bound Cat' });
        spotButton('own-cat').click();
        expect(choices()).toHaveLength(2);
        expect(note('Tome-Bound Cat')).toBe('Now by the entrance');
        choice('Tome-Bound Cat').click();
        expect(holds('own-cat')).toBe('Tome-Bound Cat');
        expect(holds('floor-3')).toBe('Empty');
        expect(live()).toBe("Tome-Bound Cat is now on the booth's blanket.");
    });
});

describe('Choosing', () => {
    test('passes the choice on, keeps the list open and says where the thing is now', () => {
        spotButton('floor-2').click();
        choice('Tome-Bound Cat').click();
        expect(onPick).toHaveBeenCalledWith('floor-2', 'tome-bound-cat');
        expect(live()).toBe('Tome-Bound Cat now stands by the hearth.');
        expect(holds('floor-2')).toBe('Tome-Bound Cat');
        expect(pressed()).toEqual(['Tome-Bound Cat']);
        choice('Leave it empty').click();
        expect(live()).toBe('By the hearth: empty now.');
        spotButton('wall-1').click();
        choice('Gilded Painting').click();
        expect(live()).toBe('Gilded Painting now hangs above the mantel.');
    });

    test('says nothing of a choice that was refused', () => {
        spotButton('floor-2').click();
        choice('Tome-Bound Cat').click();
        onPick.mockImplementation(() => {});
        choice('Mystical Moth').click();
        expect(live()).toBe('');
        choice('Leave it empty').click();
        expect(live()).toBe('');
    });

    test('a double tap whose second tap lands on another thing chooses only the first', () => {
        spotButton('floor-2').click();
        jest.advanceTimersByTime(600);
        tap(choice('Tome-Bound Cat'), { x: 100, y: 300 });
        tap(choice('Mystical Moth'), { x: 104, y: 303 });
        expect(onPick).toHaveBeenCalledTimes(1);
        tap(choice('Mystical Moth'), { x: 100, y: 360 }); // another place: on purpose
        expect(onPick).toHaveBeenLastCalledWith('floor-2', 'mystical-moth');
    });

    test('a key right after a tap still chooses', () => {
        spotButton('floor-2').click();
        jest.advanceTimersByTime(600);
        tap(choice('Tome-Bound Cat'));
        choice('Mystical Moth').click(); // detail 0 and the same place, as from Enter
        expect(onPick).toHaveBeenLastCalledWith('floor-2', 'mystical-moth');
    });

    test('opening another spot takes the last news away', () => {
        spotButton('floor-2').click();
        choice('Tome-Bound Cat').click();
        spotButton('wall-1').click();
        expect(live()).toBe('');
    });
});

describe('Focus', () => {
    test('Escape closes the list and returns to its spot; with none open it is left to others', () => {
        const outside = jest.fn();
        document.body.addEventListener('keydown', outside);
        spotButton('floor-2').click();
        choice('Mystical Moth').focus();
        press(choice('Mystical Moth'), { key: 'Escape' });
        expect(onOpen).toHaveBeenLastCalledWith(null);
        expect(list()).toBeNull();
        expect(document.activeElement).toBe(spotButton('floor-2'));
        expect(outside).not.toHaveBeenCalled();
        press(spotButton('floor-2'), { key: 'Escape' });
        expect(outside).toHaveBeenCalledTimes(1);

        spotButton('floor-2').click();
        spotButton('wall-1').focus();
        press(spotButton('wall-1'), { key: 'Escape' });
        expect(document.activeElement).toBe(spotButton('floor-2')); // the one whose list was open
        document.body.removeEventListener('keydown', outside);
    });

    test('render() keeps every element and focus, also when the order changes', () => {
        spotButton('floor-2').click();
        const before = $$('button');
        choice('Mystical Moth').focus();
        const focused = document.activeElement;
        const observer = new MutationObserver(() => {});
        observer.observe(root, { childList: true, characterData: true, subtree: true });
        panel.render();
        expect(observer.takeRecords()).toEqual([]);
        observer.disconnect();
        expect($$('button')).toEqual(before);
        expect(document.activeElement).toBe(focused);
        things.floor = [...things.floor].reverse();
        panel.render();
        expect(choices()[0]).toBe(choice('Leave it empty'));
        expect(choices()[4]).toBe(choice('Tome-Bound Cat'));
        expect(new Set($$('button'))).toEqual(new Set(before));
        expect(document.activeElement).toBe(focused);
    });

    test('goes to the spot when the focused thing disappears, and the page may scroll to it', () => {
        spotButton('floor-2').click();
        choice('Mystical Moth').focus();
        things.floor = things.floor.filter(({ id }) => id !== 'mystical-moth');
        const focus = jest.spyOn(spotButton('floor-2'), 'focus');
        panel.render();
        expect(document.activeElement).toBe(spotButton('floor-2'));
        expect(focus).toHaveBeenCalledWith({ preventScroll: false });
    });

    test('goes to the heading when the spot itself disappears', () => {
        spotButton('own-cat').click();
        choice('Tome-Bound Cat').focus();
        spots = spots.filter(({ id }) => id !== 'own-cat');
        openId = null;
        panel.render();
        expect(document.activeElement).toBe(root.querySelector('h3'));
    });

    test('render() and close() take no focus from elsewhere', () => {
        spotButton('floor-2').click();
        const elsewhere = document.getElementById('elsewhere');
        elsewhere.focus();
        things.floor = [];
        panel.render();
        panel.close();
        expect(list()).toBeNull();
        expect(document.activeElement).toBe(elsewhere);
        onOpen.mockClear();
        panel.close();
        expect(onOpen).not.toHaveBeenCalled();
    });
});

test('no control has an id or a name, and every button has type="button"', () => {
    spotButton('floor-2').click();
    expect(root.querySelector('[id], [name]')).toBeNull();
    expect($$('button')).toHaveLength(4 + 5);
    $$('button').forEach((el) => expect(el.getAttribute('type')).toBe('button'));
});

test('names, notes and ids with markup and quotes are only text', () => {
    const nasty = '<img src=x onerror="alert(1)"> "O\'Neil"';
    spots = [{ ...spot(nasty, 'floor', nasty), holds: nasty, isWaiting: true }];
    things.floor = [thing(nasty, nasty, nasty)];
    openId = nasty;
    panel.render();
    expect(root.querySelector('img')).toBeNull();
    expect(note(nasty)).toBe(nasty);
    expect(list().getAttribute('aria-label')).toBe(nasty);
    choice(nasty).click();
    expect(onPick).toHaveBeenCalledWith(nasty, nasty);
    expect(root.querySelector('img')).toBeNull();
    expect(live()).toBe(`${nasty} now stands ${nasty}.`);
});

test('destroy() stops listening', () => {
    spotButton('floor-2').click();
    onOpen.mockClear();
    panel.destroy();
    press(choice('Mystical Moth'), { key: 'Escape' });
    spotButton('wall-1').click();
    expect(onOpen).not.toHaveBeenCalled();
});
