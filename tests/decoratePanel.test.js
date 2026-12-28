/**
 * @jest-environment jsdom
 *
 * The Decorate screen drawn from hand-made views: what each shows, which choice each control passes
 * on, and what keeps its element, its row and focus. heartRoomController.test.js runs the panel
 * with the real save.
 */
import { createDecoratePanel, shortText } from '../assets/js/components/DecoratePanel.js';

const item = (id, name, price, state, isShown = false) => ({ id, name, swatch: '#123456', price, state, isShown });
const GROUPS = () => [
    {
        id: 'walls', name: 'Wallpaper', lockedText: null, tintFailed: false, trying: null, message: null,
        items: [item('original', 'Original green', 0, 'owned'), item('walls-plum', 'Plum', 60, 'in-use', true),
            item('walls-burgundy', 'Burgundy', 60, 'for-sale')]
    },
    {
        id: 'rug', name: 'Rug', lockedText: null, tintFailed: false, trying: null, message: null,
        items: [item('original', 'Persian red', 0, 'in-use', true), item('rug-emerald', 'Emerald', 1, 'for-sale')]
    },
    {
        id: 'booth', name: 'Booth leather', lockedText: 'Restore the nooks.', tintFailed: false, trying: null, message: null,
        items: [item('original', 'Original', 0, 'in-use', true), item('booth-navy', 'Navy', 50, 'for-sale')]
    }
];

const HINT = 'Tap one to try it in the room.';
const TINT_FAILED = "The color can't be shown right now.";
const CAN_BUY = `${TINT_FAILED} You can still buy and use it.`;
const CAN_USE = `${TINT_FAILED} You can still use it.`;

let root, panel, view, calls;

const $ = (name) => root.querySelector(`[data-decor="${name}"]`);
const group = (id) => root.querySelector(`[data-decor-group="${id}"]`);
const inGroup = (id, name) => group(id).querySelector(`[data-decor="${name}"]`);
const itemButton = (groupId, id) => group(groupId).querySelector(`[data-decor-item="${id}"]`);
const tone = (id) => root.querySelector(`[data-decor-tone="${id}"]`);
const isVisible = (el) => !el.closest('[hidden]');
const text = (id) => inGroup(id, 'text').textContent;

/** Change one group of the view and draw it. */
function draw(id, change, rest = {}) {
    view = { ...view, ...rest, groups: view.groups.map((g) => (g.id === id ? { ...g, ...change } : g)) };
    panel.render();
}
const trying = (missingPoints = 0, isRefusedAsLocked = false) => ({
    trying: { itemId: 'walls-burgundy', name: 'Burgundy', price: 60, missingPoints, isRefusedAsLocked }
});

beforeEach(() => {
    document.body.innerHTML = '<form><button type="button" id="elsewhere"></button><section></section></form>';
    root = document.querySelector('section');
    view = { balance: 90, skinTone: 'brown', buying: false, groups: GROUPS() };
    calls = Object.fromEntries(['onTone', 'onPick', 'onBuy', 'onPutBack', 'onClose'].map((name) => [name, jest.fn()]));
    panel = createDecoratePanel({ root, getView: () => view, ...calls });
    panel.render();
});

afterEach(() => panel.destroy());

test('no control has an id, and every button has type="button"', () => {
    draw('walls', trying());
    expect(root.querySelector('[id], [name]')).toBeNull();
    const buttons = [...root.querySelectorAll('button')];
    expect(buttons).toHaveLength(1 + 6 + 7 + 6); // Done, tones, items, Buy and Put it back
    buttons.forEach((button) => expect(button.getAttribute('type')).toBe('button'));
});

test('the points, singular as well', () => {
    expect($('balance').textContent).toBe('90 points');
    draw('walls', {}, { balance: 1 });
    expect($('balance').textContent).toBe('1 point');
});

test('six tones by name, the chosen one pressed and named in text', () => {
    const names = [...root.querySelectorAll('[data-decor-tone]')].map((el) => el.getAttribute('aria-label'));
    expect(names).toEqual(['Deep', 'Umber', 'Brown', 'Tan', 'Honey', 'Fair']);
    expect(tone('brown').getAttribute('aria-pressed')).toBe('true');
    expect($('tone-name').textContent).toBe('Brown');
    draw('walls', {}, { skinTone: 'fair' });
    expect(root.querySelectorAll('[data-decor-tone][aria-pressed="true"]')).toHaveLength(1);
    expect(tone('fair').getAttribute('aria-pressed')).toBe('true');
    expect($('tone-name').textContent).toBe('Fair');
});

test('each item says whether it is in use, owned or for sale; the one on show is pressed', () => {
    const status = (groupId, id) => itemButton(groupId, id).querySelector('[data-decor="status"]').textContent;
    expect(['original', 'walls-plum', 'walls-burgundy'].map((id) => status('walls', id))).toEqual(['Owned', 'In use', '60 points']);
    expect(status('rug', 'rug-emerald')).toBe('1 point');
    expect(itemButton('walls', 'walls-plum').getAttribute('aria-pressed')).toBe('true');
    expect(itemButton('walls', 'original').getAttribute('aria-pressed')).toBe('false');
    expect(text('walls')).toBe(HINT);
    expect(isVisible(inGroup('walls', 'actions'))).toBe(false);
});

describe('quick taps, after the panel scrolled under them', () => {
    const tap = (el, { x = 100, y = 500, at = 0, detail = 1 } = {}) => {
        const event = new MouseEvent('click', { bubbles: true, cancelable: true, detail, clientX: x, clientY: y });
        Object.defineProperty(event, 'timeStamp', { value: at });
        el.dispatchEvent(event);
    };
    const burgundy = () => itemButton('walls', 'walls-burgundy');
    beforeEach(() => draw('walls', trying()));

    const buy = () => inGroup('walls', 'buy');

    test('a double tap presses no other button', () => {
        tap(burgundy());
        tap(inGroup('walls', 'put-back'), { at: 250, y: 505 });
        tap(itemButton('rug', 'rug-emerald'), { at: 400 });
        expect(calls.onPutBack).not.toHaveBeenCalled();
        expect(calls.onPick.mock.calls).toEqual([['walls', 'walls-burgundy']]);
    });

    test.each([
        ['somewhere else', { at: 250, y: 560 }],
        ['later', { at: 501 }],
        ['from the keyboard', { at: 250, detail: 0 }]
    ])('but Put it back pressed %s counts', (_name, press) => {
        tap(burgundy());
        tap(inGroup('walls', 'put-back'), press);
        expect(calls.onPutBack).toHaveBeenCalledTimes(1);
    });

    test.each([
        ['in the same place', { at: 250 }],
        ['somewhere else', { at: 250, x: 20, y: 700 }],
        ['just before 800 ms', { at: 799, y: 700 }]
    ])('Buy pressed %s is ignored', (_name, press) => {
        tap(burgundy());
        tap(buy(), press);
        expect(calls.onBuy).not.toHaveBeenCalled();
    });

    test.each([
        ['after 800 ms', { at: 800 }],
        ['at once from the keyboard, in the same place', { at: 250, detail: 0 }]
    ])('Buy pressed %s counts', (_name, press) => {
        tap(burgundy());
        tap(buy(), press);
        expect(calls.onBuy).toHaveBeenCalledTimes(1);
    });

    test('each press in the panel meanwhile starts the time again: on Buy, an item or nothing', () => {
        tap(burgundy());
        tap(buy(), { at: 700 });
        tap(itemButton('walls', 'walls-plum'), { at: 1400, y: 300 });
        tap(buy(), { at: 2100 });
        tap(root, { at: 2800, y: 700 });
        tap(buy(), { at: 3599 });
        expect(calls.onBuy).not.toHaveBeenCalled();
        tap(buy(), { at: 4399 });
        expect(calls.onBuy).toHaveBeenCalledTimes(1);
    });

    test('an item chosen with the keyboard does not hold up a press on Buy', () => {
        tap(burgundy(), { detail: 0 });
        tap(buy(), { at: 100 });
        expect(calls.onBuy).toHaveBeenCalledTimes(1);
    });

    test('the same item tapped twice is passed on twice', () => {
        tap(burgundy());
        tap(burgundy(), { at: 250 });
        expect(calls.onPick).toHaveBeenCalledTimes(2);
    });
});

test('trying an item replaces no element and changes no row count', () => {
    const nodes = () => [...root.querySelectorAll('*')];
    const rows = () => [...root.querySelectorAll('[data-decor="row"]')].filter(isVisible).length;
    const before = nodes();
    expect(rows()).toBe(2);
    for (const change of [trying(), trying(12), { trying: null, message: 'Burgundy is yours.' }, { tintFailed: true }]) {
        draw('walls', change);
        const after = nodes();
        expect(after).toHaveLength(before.length);
        after.forEach((el, i) => expect(el).toBe(before[i]));
        expect(rows()).toBe(2);
    }
});

test('a locked group says what it needs and offers nothing, and opens in place', () => {
    expect(inGroup('booth', 'locked').textContent).toBe('Restore the nooks.');
    expect(isVisible(inGroup('booth', 'locked'))).toBe(true);
    expect([...group('booth').querySelectorAll('button')].filter(isVisible)).toEqual([]);
    expect(isVisible(inGroup('walls', 'locked'))).toBe(false);
    draw('booth', { message: 'Navy is not unlocked yet.' });
    expect(inGroup('booth', 'locked').textContent).toBe('Navy is not unlocked yet. Restore the nooks.');
    draw('booth', { lockedText: null, message: null });
    expect([...group('booth').querySelectorAll('[data-decor-item]')].every(isVisible)).toBe(true);
    expect(isVisible(inGroup('booth', 'locked'))).toBe(false);
});

test('trying with enough points: Buy names the item and the price', () => {
    draw('walls', trying());
    expect(inGroup('walls', 'buy').textContent).toBe('Buy Burgundy for 60 points');
    expect(isVisible(inGroup('walls', 'buy'))).toBe(true);
    expect(isVisible(inGroup('walls', 'put-back'))).toBe(true);
    expect(text('walls')).toBe('');
    expect(isVisible(inGroup('rug', 'actions'))).toBe(false);
});

test('too few points: the number missing, and no Buy button', () => {
    draw('walls', trying(12));
    expect(text('walls')).toBe('Burgundy needs 12 more points.');
    expect(isVisible(inGroup('walls', 'buy'))).toBe(false);
    expect(isVisible(inGroup('walls', 'put-back'))).toBe(true);
    draw('walls', trying(1));
    expect(text('walls')).toBe('Burgundy needs 1 more point.');
    expect(isVisible(inGroup('walls', 'buy'))).toBe(false);
    expect(shortText('Plum', 1)).toBe('Plum needs 1 more point.');
});

test('a message shows with Buy still there, and otherwise in place of the hint', () => {
    draw('walls', { ...trying(), message: 'Check your points.' });
    expect(text('walls')).toBe('Check your points.');
    expect(isVisible(inGroup('walls', 'buy'))).toBe(true);
    draw('walls', { trying: null, message: 'Burgundy is yours.' });
    expect(text('walls')).toBe('Burgundy is yours.');
});

test('a color that cannot be shown adds its line, with only what the player can still do', () => {
    draw('walls', { ...trying(), tintFailed: true });
    expect(text('walls')).toBe(CAN_BUY);
    draw('walls', trying(12));
    expect(text('walls')).toBe(`Burgundy needs 12 more points. ${TINT_FAILED}`);
    draw('walls', { trying: null, message: 'Burgundy is yours.' });
    expect(text('walls')).toBe(`Burgundy is yours. ${CAN_USE}`);
    draw('walls', { message: null });
    expect(text('walls')).toBe(CAN_USE);
    draw('walls', { ...trying(0, true), message: 'Burgundy is not unlocked yet.' });
    expect(text('walls')).toBe(`Burgundy is not unlocked yet. ${TINT_FAILED}`);
    // Two lines long already: three are the most the row holds.
    draw('walls', { ...trying(), message: 'Check your points.' });
    expect(text('walls')).toBe('Check your points.');
    draw('walls', { ...trying(12), message: 'Check your points.' });
    expect(text('walls')).toBe('Check your points. Burgundy needs 12 more points.');
});

test('each control passes on its choice', () => {
    draw('walls', trying());
    tone('honey').click();
    expect(calls.onTone).toHaveBeenCalledWith('honey');
    itemButton('rug', 'original').querySelector('span').click();
    expect(calls.onPick).toHaveBeenLastCalledWith('rug', 'original');
    itemButton('walls', 'walls-plum').click();
    expect(calls.onPick).toHaveBeenLastCalledWith('walls', 'walls-plum');
    inGroup('walls', 'buy').click();
    inGroup('walls', 'put-back').click();
    $('done').click();
    ['onTone', 'onBuy', 'onPutBack', 'onClose'].forEach((name) => expect(calls[name]).toHaveBeenCalledTimes(1));
    expect(calls.onPick).toHaveBeenCalledTimes(2);
});

test('while buying, Buy says so and keeps focus', () => {
    draw('walls', trying());
    const buy = inGroup('walls', 'buy');
    expect(buy.getAttribute('aria-disabled')).toBe('false');
    buy.focus();
    draw('walls', {}, { buying: true });
    expect(buy.getAttribute('aria-disabled')).toBe('true');
    expect(buy.disabled).toBe(false);
    expect(document.activeElement).toBe(buy);
});

test('focus on a button that goes away moves to the look on show, or to the heading', () => {
    draw('walls', trying());
    inGroup('walls', 'put-back').focus();
    draw('walls', { trying: null });
    expect(document.activeElement).toBe(itemButton('walls', 'walls-plum'));

    draw('walls', trying());
    inGroup('walls', 'buy').focus();
    draw('walls', trying(12));
    expect(document.activeElement).toBe(itemButton('walls', 'walls-plum'));

    draw('walls', { lockedText: 'Not now.' });
    expect(document.activeElement).toBe($('heading'));

    document.getElementById('elsewhere').focus();
    draw('walls', { lockedText: null, trying: null });
    expect(document.activeElement.id).toBe('elsewhere');
});

test('so does focus the browser drops the moment the button is hidden, as Chrome does', () => {
    draw('walls', trying());
    const buy = inGroup('walls', 'buy');
    Object.defineProperty(buy, 'hidden', {
        get: () => buy.hasAttribute('hidden'),
        set: (isHidden) => {
            buy.toggleAttribute('hidden', isHidden);
            if (isHidden) buy.blur();
        }
    });
    buy.focus();
    draw('walls', trying(12));
    expect(document.activeElement).toBe(itemButton('walls', 'walls-plum'));
});

test('nothing from the view is read as markup', () => {
    document.body.innerHTML = '<section></section>';
    root = document.querySelector('section');
    const evil = '<img src=x onerror=alert(1)>';
    view.groups[0] = { ...view.groups[0], name: evil, message: evil, items: [item('original', evil, 0, 'in-use', true)] };
    const other = createDecoratePanel({ root, getView: () => view, ...calls });
    other.render();
    expect(root.querySelector('img')).toBeNull();
    expect(text('walls')).toBe(evil);
    other.destroy();
});

test('destroy() stops listening', () => {
    panel.destroy();
    $('done').click();
    expect(calls.onClose).not.toHaveBeenCalled();
});
