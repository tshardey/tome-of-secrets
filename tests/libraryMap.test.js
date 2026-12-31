import { createLibraryMap } from '../assets/js/components/LibraryMap.js';
import { HALLS, SHAPES, WINGS, createLibraryMapView as view } from './fixtures/libraryMapView.js';

const FRAME_WIDTH = 400;
const HEART_LABEL = 'Heart of the Library, open to enter';
const STILL = { zooms: false };
const ZOOMS = { zooms: true };
const ROOMS = WINGS.flatMap(({ rooms }) => rooms);

let frame, map, news, requests, answer, width, resize, underFinger;

const all = (selector) => [...frame.querySelectorAll(selector)];
const stack = () => frame.querySelector('.library-map__stack');
const transform = () => stack().style.transform;
const heart = () => frame.querySelector('[data-map-heart]');
const wing = (id) => frame.querySelector(`[data-map-wing="${id}"]`);
const room = (number) => frame.querySelector(`[data-map-room="${number}"]`);
const lock = (number) => room(number).querySelector('.library-map__lock');
const buttons = () => all('svg [role="button"]').map(({ dataset }) =>
    ('mapHeart' in dataset ? 'heart' : dataset.mapWing ? `wing ${dataset.mapWing}` : dataset.mapRoom));
const fileOf = (src) => src.split('/').pop().replace('.webp', '');
const piece = (file) => all('img').find((img) => fileOf(img.src) === file);
const isOn = (file) => Boolean(piece(file)?.classList.contains('on'));
const isGray = (file) => piece(file).classList.contains('library-map__piece--locked');
const requested = (file) => requests.filter((name) => name === file).length;
const noArt = () => frame.classList.contains('library-map--no-art');

const flush = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); };
const click = (el) => el.querySelector('.library-map__hit').dispatchEvent(new MouseEvent('click', { bubbles: true }));
const key = (el, name, options = {}) => {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...options });
    el.dispatchEvent(event);
    return event;
};
const pointer = (el, type, pointerType = 'mouse') =>
    el.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true }), { pointerType }));
const arrive = (propertyName = 'transform', target = stack()) =>
    target.dispatchEvent(Object.assign(new Event('transitionend', { bubbles: true }), { propertyName }));
/** Whether a promise has resolved, and with what, without waiting for it. */
const track = (promise) => {
    const state = { value: undefined };
    promise.then((value) => { state.value = value; });
    return state;
};
/** Pictures whose file name contains `part` stay unanswered until told. */
const hold = (part) => {
    const waiting = [];
    const before = answer;
    answer = (img) => (fileOf(img.src).includes(part)
        ? new Promise((resolve, reject) => waiting.push({ resolve, reject }))
        : before(img));
    return {
        load: async () => { waiting.splice(0).forEach(({ resolve }) => resolve()); await flush(); },
        fail: async () => { waiting.splice(0).forEach(({ reject }) => reject(new Error('404'))); await flush(); }
    };
};
const failing = (part) => {
    const before = answer;
    answer = (img) => (fileOf(img.src).includes(part) ? Promise.reject(new Error('404')) : before(img));
};
const reduceMotion = () => { window.matchMedia = (query) => ({ matches: query.includes('reduced-motion') }); };

beforeEach(() => {
    jest.useFakeTimers();
    document.body.innerHTML = '<div id="frame"></div><h3 data-library="heading" tabindex="-1">The library</h3>';
    frame = document.getElementById('frame');
    width = FRAME_WIDTH;
    frame.getBoundingClientRect = () => ({ width, height: width * 0.75 }); // jsdom lays nothing out
    global.ResizeObserver = class {
        constructor(callback) { resize = callback; }
        observe() {}
        disconnect() { resize = null; }
    };
    underFinger = null;
    document.elementFromPoint = () => underFinger; // jsdom has none
    news = [];
    requests = [];
    answer = () => Promise.resolve();
    HTMLImageElement.prototype.decode = function decode() {
        requests.push(fileOf(this.src));
        return answer(this);
    };
    map = createLibraryMap({
        frame,
        onWing: (...args) => news.push(['wing', ...args]),
        onRoom: (...args) => news.push(['room', ...args]),
        onEnter: (key, ...args) => news.push(key === 'heart' ? ['heart', ...args] : ['enter', key, ...args]),
        onPoint: (label) => news.push(['point', label])
    });
});

afterEach(() => {
    map.destroy();
    jest.useRealTimers();
    delete HTMLImageElement.prototype.decode;
    delete global.ResizeObserver;
    delete window.matchMedia;
    delete document.elementFromPoint;
    delete window.__IMAGES_CDN_BASE;
});

const presses = () => news.filter(([kind]) => kind !== 'point');
const pointed = () => news.filter(([kind]) => kind === 'point').map(([, label]) => label);

describe('buttons', () => {
    test('still map: the Heart and 21 rooms are buttons, no wing is', () => {
        map.show(view(), STILL);
        expect(buttons()).toEqual(['heart', ...ROOMS]);
        expect(ROOMS).toHaveLength(21);
        expect(heart().getAttribute('aria-label')).toBe(HEART_LABEL);
        expect(room('17').getAttribute('aria-label')).toBe('The Laboratory, The Innovation Spire, in ruins');
        all('svg [role="button"]').forEach((el) => expect(el.getAttribute('tabindex')).toBe('0'));
    });

    test('zooming map: six buttons for the whole library, then only the zoomed wing’s rooms', () => {
        map.show(view(), ZOOMS);
        expect(buttons()).toEqual(['heart', 'wing 1', 'wing 2', 'wing 3', 'wing 4', 'wing 5']);
        expect(wing('1').getAttribute('aria-label')).toBe('The Scholarly Archives, locked, 0 of 4 rooms cleared');

        map.show(view({ wingId: '4' }), ZOOMS);
        expect(buttons()).toEqual(['2', '9', '20', '21']);
        expect(wing('4').hasAttribute('aria-hidden')).toBe(false);
        expect(wing('4').hasAttribute('pointer-events')).toBe(false);
        [heart(), wing('1'), wing('5')].forEach((el) => {
            expect(el.getAttribute('aria-hidden')).toBe('true');
            expect(el.getAttribute('pointer-events')).toBe('none');
            expect(el.hasAttribute('tabindex')).toBe(false);
        });

        map.show(view({ wingId: '6' }), ZOOMS);
        expect(buttons()).toEqual(['heart']);

        map.show(view(), ZOOMS);
        expect(buttons()).toHaveLength(6);
        expect(heart().hasAttribute('aria-hidden')).toBe(false);
        expect(heart().hasAttribute('pointer-events')).toBe(false);
    });

    test('each button reports itself once', () => {
        map.show(view(), STILL);
        click(heart());
        click(room('14'));
        expect(presses()).toEqual([['heart'], ['room', '14']]);

        news.length = 0;
        map.show(view(), ZOOMS);
        click(room('14')); // inside its wing, which is the button now
        expect(presses()).toEqual([['wing', '2']]);
    });

    test('Enter and Space press once, also when held', () => {
        map.show(view(), STILL);
        [['Enter', '9'], [' ', '20']].forEach(([name, number]) => {
            news.length = 0;
            expect(key(room(number), name).defaultPrevented).toBe(true);
            expect(key(room(number), name, { repeat: true }).defaultPrevented).toBe(true);
            expect(presses()).toEqual([['room', number]]);
        });
        news.length = 0;
        expect(key(room('9'), 'a').defaultPrevented).toBe(false);
        expect(presses()).toEqual([]);
    });

    test('the picked room is pressed; the rooms of a picked wing are marked only where the map stays still', () => {
        map.show(view({ wingId: '2', roomNumber: '14' }), STILL);
        expect(all('[aria-pressed="true"]')).toEqual([room('14')]);
        expect(all('.library-map__room.is-picked')).toEqual([room('14')]);
        expect(all('.library-map__wing.is-picked')).toEqual([wing('2')]);

        map.show(view({ wingId: '2', roomNumber: '14' }), ZOOMS);
        expect(all('[aria-pressed="true"]')).toEqual([room('14')]);
        expect(all('.library-map__wing.is-picked')).toEqual([]);

        map.show(view(), ZOOMS);
        expect(all('[aria-pressed], .is-picked')).toEqual([]);
    });

    test('Skip the map is the first tab stop, is no form control with an id, and goes to the heading', () => {
        map.show(view(), STILL);
        const first = frame.querySelector('button, [tabindex]');
        expect(first.textContent).toBe('Skip the map');
        expect(first.type).toBe('button');
        expect(all('[id]')).toEqual([]);
        first.click();
        expect(document.activeElement).toBe(document.querySelector('[data-library="heading"]'));
    });

    test('a redraw keeps the same elements, and focus', () => {
        map.show(view(), STILL);
        const before = all('svg *').filter((el) => !el.closest('[data-map-room="17"]'));
        room('17').focus();
        const el = room('17');
        map.show(view({ looks: { 17: 'restored' } }), STILL);
        expect(room('17')).toBe(el);
        expect(document.activeElement).toBe(el);
        expect(el.getAttribute('aria-label')).toBe('The Laboratory, The Innovation Spire, restored');
        expect(all('svg *').filter((node) => !node.closest('[data-map-room="17"]'))).toEqual(before);
    });

    test('a focused wing gives up focus when it stops being a button', () => {
        map.show(view(), ZOOMS);
        wing('3').focus();
        expect(document.activeElement).toBe(wing('3'));
        map.show(view({ wingId: '3' }), ZOOMS);
        expect(document.activeElement).toBe(document.body);
    });

    test('focusRoom focuses the Heart, without scrolling', () => {
        map.focusRoom('heart'); // nothing there yet
        map.show(view(), ZOOMS);
        const focus = jest.spyOn(heart(), 'focus');
        map.focusRoom('heart');
        expect(document.activeElement).toBe(heart());
        expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    });
});

describe('a room that may be entered', () => {
    const words = () => all('.library-map__enter').map((el) => el.closest('[role="button"]')?.dataset.mapRoom ?? 'heart');
    const OPEN = { looks: { 4: 'ruined' }, open: ['4'] };

    test('has the word Enter as long as it can be pressed, and one press enters it', () => {
        map.show(view(OPEN), ZOOMS);
        expect(words()).toEqual(['heart']); // a press picks the wing
        click(room('4'));
        map.show(view({ ...OPEN, wingId: '5' }), STILL);
        expect(words()).toEqual(['heart', '4']);
        click(room('4'));
        key(room('4'), 'Enter');
        key(room('4'), ' ');
        click(room('1')); // cannot be entered
        expect(presses()).toEqual([['wing', '5'], ['enter', '4'], ['enter', '4'], ['enter', '4'], ['room', '1']]);

        map.show(view(OPEN), STILL); // and in a still map without its wing being picked
        expect(words()).toEqual(['heart', '4']);
        map.show(view(), STILL); // it locked again
        expect(words()).toEqual(['heart']);
        expect(lock('4')).not.toBeNull();
    });

    test('is a button that leads somewhere, not one that stays pressed; picked in the list, its line is lit', () => {
        map.show(view({ ...OPEN, wingId: '5', roomNumber: '4' }), STILL);
        expect(room('4').hasAttribute('aria-pressed')).toBe(false);
        expect(room('4').classList.contains('is-picked')).toBe(true);
        expect(all('.library-map__room--open')).toEqual([room('4')]);
        expect(room('1').getAttribute('aria-pressed')).toBe('false');
    });

    test('wants the finger on it, as the Heart does', () => {
        map.show(view(OPEN), STILL);
        const hit = room('4').querySelector('.library-map__hit');
        const tap = (under) => {
            underFinger = under;
            ['pointerdown', 'click'].forEach((type) => hit.dispatchEvent(new MouseEvent(type, { bubbles: true, detail: 1 })));
        };
        tap(frame.querySelector('svg'));
        tap(room('1').querySelector('.library-map__hit'));
        expect(presses()).toEqual([]);
        tap(hit);
        expect(presses()).toEqual([['enter', '4']]);
    });

    test('is entered like the Heart, from a zoomed wing too, and has focus after', async () => {
        map.show(view({ ...OPEN, wingId: '5' }), ZOOMS);
        const wingPlace = transform();
        const entered = track(map.enterRoom('4'));
        expect(frame.classList.contains('library-map--entering')).toBe(true);
        expect(transform()).not.toBe(wingPlace);
        // Into this room, and not another: its middle is in the frame, and the frame is within its walls.
        const [x, y, scale] = transform().match(/-?[\d.]+/g).map(Number);
        const { center, box } = SHAPES[4];
        expect(x + center[0] * scale).toBeCloseTo(FRAME_WIDTH / 2, -1);
        expect(y + center[1] * scale).toBeGreaterThan(0);
        expect(y + center[1] * scale).toBeLessThan(FRAME_WIDTH * 0.75);
        expect(box[2] * scale).toBeGreaterThan(FRAME_WIDTH);
        arrive();
        await flush();
        expect(entered.value).toBe(true);
        map.reset();
        expect(transform()).toBe(wingPlace);
        expect(frame.classList.contains('library-map--entering')).toBe(false);
        map.focusRoom('4');
        expect(document.activeElement).toBe(room('4'));
    });
});

describe('a tap that the browser moved to a button near the finger', () => {
    const hit = (el) => el.querySelector('.library-map__hit');
    const send = (el, type, detail = 0) => hit(el).dispatchEvent(new MouseEvent(type, { bubbles: true, detail }));
    /** The finger goes down on `under`; the browser sends every event to `el`. */
    const tap = (el, under) => {
        underFinger = under;
        send(el, 'pointerdown');
        send(el, 'click', 1);
    };

    test('enters the Heart only when the finger went down on it', () => {
        map.show(view(), ZOOMS);
        tap(heart(), frame.querySelector('svg')); // a hallway
        tap(heart(), null); // outside the window
        tap(heart(), hit(wing('1')));
        expect(presses()).toEqual([]);
        tap(heart(), hit(heart()));
        expect(presses()).toEqual([['heart']]);
    });

    test('still presses a wing or a room', () => {
        map.show(view(), ZOOMS);
        tap(wing('5'), frame.querySelector('svg'));
        map.show(view(), STILL);
        tap(room('1'), frame.querySelector('svg'));
        expect(presses()).toEqual([['wing', '5'], ['room', '1']]);
    });

    test('is asked where it began at each press, and only of a finger or a mouse', () => {
        map.show(view(), STILL);
        const svg = frame.querySelector('svg');
        tap(heart(), svg);
        send(heart(), 'click', 1); // no pointerdown of its own: the one before is used up
        expect(presses()).toHaveLength(1);

        underFinger = svg;
        send(heart(), 'pointerdown');
        send(heart(), 'pointercancel');
        send(heart(), 'click', 1);
        expect(presses()).toHaveLength(2);

        send(heart(), 'pointerdown');
        send(heart(), 'click', 0); // a script or a screen reader
        expect(presses()).toHaveLength(3);

        send(heart(), 'pointerdown');
        key(heart(), 'Enter');
        key(heart(), ' ');
        expect(presses()).toHaveLength(5);
    });

    describe('on a busy page, which gets several presses before their clicks', () => {
        const at = (type, time, el = heart()) => {
            const event = new MouseEvent(type, { bubbles: true, detail: type === 'click' ? 1 : 0 });
            Object.defineProperty(event, 'timeStamp', { value: time });
            hit(el).dispatchEvent(event);
        };
        const down = (time, under, el) => {
            underFinger = under;
            at('pointerdown', time, el);
        };
        let hallway;
        beforeEach(() => {
            map.show(view(), STILL);
            hallway = frame.querySelector('svg');
        });

        test.each([2, 3, 20])('%i taps beside the Heart do not enter it', (count) => {
            const times = Array.from({ length: count }, (_none, i) => 5000 + i * 40);
            times.forEach((time) => down(time, hallway));
            times.forEach((time) => at('click', time + 10));
            expect(presses()).toEqual([]);
        });

        test('each click is judged by its own press', () => {
            down(5000, hallway);
            down(5100, hit(heart()));
            down(5200, hallway);
            at('click', 5010);
            expect(presses()).toEqual([]);
            at('click', 5110);
            expect(presses()).toEqual([['heart']]);
            at('click', 5210);
            expect(presses()).toEqual([['heart']]);
        });

        test('a press that never clicked is dropped with the next click, a cancelled one at once', () => {
            down(5000, hallway); // a long press
            down(5100, hit(heart()));
            at('click', 5110);
            at('click', 5120); // has no press, and must not find the first one
            expect(presses()).toHaveLength(2);

            down(5200, hit(heart()));
            down(5300, hallway);
            at('pointercancel', 5310); // the second began to scroll
            at('click', 5210);
            expect(presses()).toHaveLength(3);
        });

        test('presses that never click do not add up: only the last 20 are remembered', () => {
            for (let i = 0; i < 20; i += 1) down(5000 + i, hallway);
            at('click', 5000); // the first press is still known
            expect(presses()).toEqual([]);
            for (let i = 0; i < 21; i += 1) down(6000 + i, hallway);
            at('click', 6000); // forgotten, so this click counts as one without a press
            expect(presses()).toEqual([['heart']]);
        });

        test('a press during a movement counts for its own click only', () => {
            const clock = jest.spyOn(performance, 'now').mockReturnValue(5050);
            map.show(view(), ZOOMS);
            map.show(view({ wingId: '5' }), ZOOMS);
            down(5000, null, room('7'));
            arrive(); // still since 5050
            down(5100, null, room('1'));
            at('click', 5060, room('7'));
            expect(presses()).toEqual([]);
            at('click', 5110, room('1'));
            expect(presses()).toEqual([['room', '1']]);
            clock.mockRestore();
        });
    });
});

describe('pointing', () => {
    test('reports the button under the mouse, then the focused one, then nothing', () => {
        map.show(view(), STILL);
        room('9').focus();
        pointer(room('14').querySelector('.library-map__hit'), 'pointerover');
        pointer(room('14').querySelector('.library-map__hit'), 'pointerover');
        pointer(frame.querySelector('svg'), 'pointerover'); // a wall
        room('9').blur();
        expect(pointed()).toEqual([
            'The Endless Corridor, The Enchanted Realm, locked',
            'The Ballroom, Heart\'s Gallery, restored',
            'The Endless Corridor, The Enchanted Realm, locked',
            null
        ]);
    });

    test('leaving the map with the mouse reports nothing; touch does not point', () => {
        map.show(view(), STILL);
        pointer(room('14'), 'pointerover');
        pointer(frame.querySelector('svg'), 'pointerleave');
        pointer(room('14'), 'pointerover', 'touch');
        expect(pointed()).toEqual(['The Ballroom, Heart\'s Gallery, restored', null]);
    });

    test('a label that changes under the mouse is reported again, and one that goes away as null', () => {
        map.show(view(), ZOOMS);
        pointer(room('1'), 'pointerover');
        map.show(view({ looks: { 1: 'restored' } }), ZOOMS);
        map.show(view({ wingId: '2' }), ZOOMS);
        expect(pointed()).toEqual([
            'The Shadow Quarter, locked, 0 of 5 rooms cleared',
            'The Shadow Quarter, locked, 1 of 5 rooms cleared',
            null
        ]);
    });
});

describe('pictures', () => {
    test('nothing is requested before the first show', () => {
        map.open();
        expect(all('img')).toEqual([]);
        expect(requests).toEqual([]);
    });

    test('requests the base, ruined pieces for locked rooms, restored ones for restored rooms, one for each hallway, and no other', async () => {
        map.show(view(), STILL);
        await flush();
        const lockedRooms = ROOMS.filter((number) => !['3', '14', '15', '16', '6', '17'].includes(number));
        expect([...requests].sort()).toEqual([
            'map-base',
            ...lockedRooms.map((number) => `room-${number}-ruined`),
            ...['3', '14', '15', '16', '6'].map((number) => `room-${number}-restored`),
            'hall-east-restored', 'hall-north-ruined', 'hall-west-ruined'
        ].sort());
        expect(all('img.on')).toHaveLength(requests.length);
    });

    test('every picture comes from the configured image host', () => {
        window.__IMAGES_CDN_BASE = 'https://cdn.example/images';
        map.show(view(), STILL);
        const sources = all('img').map(({ src }) => src);
        expect(sources).toContain('https://cdn.example/images/library-map/v1/map-base.webp');
        expect(sources).toContain('https://cdn.example/images/library-map/v1/hall-north-ruined.webp');
        sources.forEach((src) => expect(src).toMatch(/^https:\/\/cdn\.example\/images\/library-map\/v1\/[\w-]+\.webp$/));
    });

    test('each piece lies in its box, in whole pixels of the map; only locked ones have the filter', () => {
        map.show(view(), STILL);
        const boxOf = ({ style }) => [style.left, style.top, style.width, style.height];
        const px = (box) => box.map((n) => `${n}px`);
        expect(boxOf(piece('map-base'))).toEqual(px([0, 0, 2048, 1536]));
        expect(boxOf(piece('room-9-ruined'))).toEqual(px(SHAPES[9].box));
        expect(boxOf(piece('hall-east-restored'))).toEqual(px(HALLS['hall-east']));
        all('img').forEach((img) => {
            const file = fileOf(img.src);
            expect(img.alt).toBe('');
            expect(isGray(file)).toBe(file.includes('-ruined') && file !== 'hall-west-ruined');
        });
    });

    test('hallways: pieces over the rooms, no lock, no button; a ruined one requests its ruined piece; a view without any works', async () => {
        map.show(view(), STILL);
        await flush();
        const order = all('img').map(({ src }) => fileOf(src));
        expect(order[0]).toBe('map-base');
        expect(order.slice(1, -3).every((file) => file.startsWith('room-'))).toBe(true);
        expect(order.slice(-3)).toEqual(['hall-north-ruined', 'hall-east-restored', 'hall-west-ruined']);
        expect(all('.library-map__lock')).toHaveLength(15); // the locked rooms only
        expect(frame.innerHTML).not.toMatch(/aria-label="[^"]*hall-/);

        map.destroy();
        requests.length = 0;
        map = createLibraryMap({ frame, onWing() {}, onRoom() {}, onEnter() {} });
        map.show(view({ halls: false }), STILL);
        expect(buttons()).toHaveLength(22);
        expect(requests.some((file) => file.startsWith('hall'))).toBe(false);
    });

    test('hallways keep the view’s order, whichever piece came first, and stay over the rooms', async () => {
        map.show(view(), STILL);
        await flush();
        map.show(view({ looks: { 'hall-north': 'restored', 'hall-east': 'ruined', 1: 'restored' } }), STILL);
        await flush();
        const order = all('img').map(({ src }) => fileOf(src));
        expect(order.slice(-5)).toEqual(['hall-north-ruined', 'hall-north-restored', 'hall-east-restored', 'hall-east-ruined', 'hall-west-ruined']);
    });

    test('a hallway goes from gray to ruined with the same piece, and to restored when the new one has loaded', async () => {
        map.show(view(), STILL);
        await flush();
        expect(isGray('hall-north-ruined')).toBe(true);
        map.show(view({ looks: { 'hall-north': 'ruined' } }), STILL);
        expect(isOn('hall-north-ruined')).toBe(true);
        expect(isGray('hall-north-ruined')).toBe(false);
        expect(requested('hall-north-ruined')).toBe(1);

        const held = hold('hall-north-restored');
        map.show(view(), STILL);
        map.show(view({ looks: { 'hall-north': 'restored' } }), STILL);
        expect(isOn('hall-north-ruined')).toBe(true);
        expect(isGray('hall-north-ruined')).toBe(true); // the old look, until the new one is there
        await held.load();
        expect(isOn('hall-north-restored')).toBe(true);
        expect(isOn('hall-north-ruined')).toBe(false);
        expect(isGray('hall-north-ruined')).toBe(true); // it fades out as it was
    });

    test('locks are there before any picture has loaded', () => {
        hold('');
        map.show(view(), STILL);
        expect(all('.library-map__lock')).toHaveLength(15);
        expect(lock('1')).not.toBeNull();
        [lock('17'), lock('14')].forEach((el) => expect(el).toBeNull());
        expect(lock('1').parentElement.getAttribute('transform')).toBe(`translate(${SHAPES[1].center.join(' ')})`);
        expect(lock('1').closest('[aria-hidden="true"][pointer-events="none"]')).not.toBeNull();
        expect(all('img.on')).toEqual([]);
    });

    test('a room that is unlocked loses its lock and its piece; one that is restored keeps its old look until the new piece loads', async () => {
        map.show(view(), STILL);
        await flush();
        expect(isOn('room-1-ruined')).toBe(true);
        map.show(view({ looks: { 1: 'ruined' } }), STILL);
        expect(isOn('room-1-ruined')).toBe(false);
        expect(isGray('room-1-ruined')).toBe(true); // it fades out as it was
        expect(lock('1')).toBeNull();

        const restored = hold('room-4-restored');
        map.show(view({ looks: { 1: 'ruined', 4: 'restored' } }), STILL);
        await flush();
        expect(isOn('room-4-ruined')).toBe(true);
        expect(lock('4')).not.toBeNull();
        await restored.load();
        expect(isOn('room-4-ruined')).toBe(false);
        expect(isOn('room-4-restored')).toBe(true);
        expect(lock('4')).toBeNull();

        // Locked again: the lock is there at once.
        map.show(view(), STILL);
        expect(lock('4')).not.toBeNull();
        expect(isOn('room-4-ruined')).toBe(true);
        expect(isOn('room-4-restored')).toBe(false);
        expect(requested('room-4-ruined')).toBe(1);
    });

    test.each([['fails', (held) => held.fail()], ['does not answer for 8 seconds', () => jest.advanceTimersByTime(8000)]])(
        'a restored room whose new piece %s shows the base, not its old lock', async (_how, end) => {
            map.show(view(), STILL);
            await flush();
            const held = hold('room-4-restored');
            map.show(view({ looks: { 4: 'restored' } }), STILL);
            await end(held);
            expect(isOn('room-4-ruined')).toBe(false);
            expect(lock('4')).toBeNull();
            await held.load(); // a late one still appears
            expect(isOn('room-4-restored')).toBe(_how !== 'fails');
        });

    test('a piece that arrives when its look has passed stays away', async () => {
        const held = hold('room-4-restored');
        map.show(view({ looks: { 4: 'restored' } }), STILL);
        map.show(view(), STILL);
        await held.load();
        expect(isOn('room-4-restored')).toBe(false);
        expect(isOn('room-4-ruined')).toBe(true);
    });

    test('a failed piece: the room still works, ten redraws ask no more, the next open() asks once', async () => {
        failing('room-9-ruined');
        map.show(view(), STILL);
        await flush();
        expect(isOn('room-9-ruined')).toBe(false);
        expect(noArt()).toBe(false);
        expect(lock('9')).not.toBeNull();
        click(room('9'));
        expect(presses()).toEqual([['room', '9']]);

        for (let i = 0; i < 10; i += 1) {
            map.show(view(), STILL);
            await flush();
        }
        expect(requested('room-9-ruined')).toBe(1);

        map.open();
        map.open();
        await flush();
        map.show(view(), STILL);
        expect(requested('room-9-ruined')).toBe(2);

        answer = () => Promise.resolve();
        map.open();
        await flush();
        expect(requested('room-9-ruined')).toBe(3);
        expect(isOn('room-9-ruined')).toBe(true);
        map.open();
        expect(requests.filter((file) => file !== 'room-9-ruined')).toHaveLength(new Set(requests).size - 1);
    });

    test('open() does not ask again for a picture still on its way', async () => {
        hold('map-base');
        map.show(view(), STILL);
        jest.advanceTimersByTime(8000);
        map.open();
        expect(requested('map-base')).toBe(1);
    });

    test('a base that fails: no-art, until an open() brings it', async () => {
        failing('map-base');
        map.show(view(), STILL);
        await flush();
        expect(noArt()).toBe(true);
        expect(frame.querySelector('.library-map__message').textContent)
            .toBe("The map's picture didn't load. The outlines and the list still work.");
        // A room whose own piece is there is not painted over.
        expect(room('9').classList.contains('has-art')).toBe(true);
        expect(room('17').classList.contains('has-art')).toBe(false);
        answer = () => Promise.resolve();
        map.show(view(), STILL);
        await flush();
        expect(noArt()).toBe(true);
        map.open();
        await flush();
        expect(noArt()).toBe(false);
        expect(isOn('map-base')).toBe(true);
    });

    test('a picture that loaded but could not be decoded still shows', async () => {
        const width0 = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'naturalWidth');
        Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => 2048 });
        failing('map-base');
        map.show(view(), STILL);
        await flush();
        Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', width0);
        expect(isOn('map-base')).toBe(true);
        expect(noArt()).toBe(false);
    });

    test('no answer for the base in 8 seconds: no-art; a late one clears it', async () => {
        const held = hold('map-base');
        map.show(view(), STILL);
        jest.advanceTimersByTime(7999);
        expect(noArt()).toBe(false);
        jest.advanceTimersByTime(1);
        expect(noArt()).toBe(true);
        await held.load();
        expect(noArt()).toBe(false);
        expect(isOn('map-base')).toBe(true);
    });
});

describe('moving', () => {
    const WHOLE = `translate(0px, 0px) scale(${FRAME_WIDTH / 2048})`;
    const zoomed = () => Number(transform().match(/scale\((.+)\)/)[1]) / (width / 2048);

    test('the first show is at its place at once; the next zooms', () => {
        map.show(view({ wingId: '5' }), ZOOMS);
        expect(map.isMoving()).toBe(false);
        expect(zoomed()).toBeCloseTo(2.26, 2);
        // Down to the map's lower edge, and no further.
        const y = Number(transform().match(/, (-[\d.]+)px/)[1]);
        expect(y).toBeCloseTo(FRAME_WIDTH * 0.75 * (1 - zoomed()), 3);

        map.show(view(), ZOOMS);
        expect(map.isMoving()).toBe(true);
        expect(frame.classList.contains('is-moving')).toBe(true);
        expect(transform()).toBe(WHOLE);
        arrive();
        expect(map.isMoving()).toBe(false);
        expect(frame.classList.contains('is-moving')).toBe(false);
    });

    test('a still map does not move, and animate: false is instant', () => {
        map.show(view(), STILL);
        map.show(view({ wingId: '5', roomNumber: '7' }), STILL);
        expect(map.isMoving()).toBe(false);
        expect(transform()).toBe(WHOLE);
        map.show(view({ wingId: '5' }), { zooms: true, animate: false });
        expect(map.isMoving()).toBe(false);
        expect(zoomed()).toBeCloseTo(2.26, 2);
    });

    test('the size of the locks changes together with the place, and not on the way into the Heart', async () => {
        const isClose = () => frame.classList.contains('library-map--close');
        const seen = [];
        const observer = new MutationObserver(() => {});
        observer.observe(frame, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
        /** The class came after .is-moving: before it, the locks would change size without a transition. */
        const cameWhileMoving = () => {
            seen.push(...observer.takeRecords().map(({ oldValue }) => oldValue));
            return seen.pop().includes('is-moving');
        };
        map.show(view(), ZOOMS);
        expect(isClose()).toBe(false);
        map.show(view({ wingId: '5' }), ZOOMS);
        expect(isClose()).toBe(true);
        expect(cameWhileMoving()).toBe(true);
        arrive();
        observer.takeRecords();
        map.show(view(), ZOOMS);
        expect(isClose()).toBe(false);
        expect(cameWhileMoving()).toBe(true);
        arrive();
        void map.enterRoom('heart');
        expect(isClose()).toBe(false);
        map.reset();
        map.show(view({ wingId: '5' }), STILL);
        expect(isClose()).toBe(false);
        observer.disconnect();
    });

    test('presses during a zoom do nothing', () => {
        map.show(view(), ZOOMS);
        map.show(view({ wingId: '5' }), ZOOMS);
        click(room('7'));
        expect(key(room('7'), 'Enter').defaultPrevented).toBe(true);
        expect(presses()).toEqual([]);
        arrive();
        click(room('7'));
        expect(presses()).toEqual([['room', '7']]);
    });

    test('a press made during a zoom but delivered after it does nothing', () => {
        jest.spyOn(performance, 'now').mockReturnValue(5000);
        map.show(view(), ZOOMS);
        map.show(view({ wingId: '5' }), ZOOMS);
        arrive();
        const clickAt = (time) => {
            const event = new MouseEvent('click', { bubbles: true });
            Object.defineProperty(event, 'timeStamp', { value: time });
            room('7').firstChild.dispatchEvent(event);
        };
        clickAt(4999);
        expect(presses()).toEqual([]);
        clickAt(5001);
        expect(presses()).toEqual([['room', '7']]);
        performance.now.mockRestore();
    });

    test('a press that goes down during a zoom and up after it does nothing; one that was cancelled is forgotten', () => {
        const clock = jest.spyOn(performance, 'now').mockReturnValue(5000);
        const send = (type, time, detail = 0) => {
            const event = new MouseEvent(type, { bubbles: true, detail });
            Object.defineProperty(event, 'timeStamp', { value: time });
            room('7').firstChild.dispatchEvent(event);
        };
        map.show(view(), ZOOMS);
        map.show(view({ wingId: '5' }), ZOOMS);
        send('pointerdown', 4900);
        arrive();
        send('click', 5200, 1);
        expect(presses()).toEqual([]);
        send('pointerdown', 5300);
        send('click', 5400, 1);
        expect(presses()).toEqual([['room', '7']]);

        // A finger that starts to scroll never clicks. A click without a pointerdown has only its own time.
        send('pointerdown', 4900);
        send('pointercancel', 4950);
        send('click', 5500, 1);
        expect(presses()).toHaveLength(2);
        // Neither has a click from a script or a screen reader.
        send('pointerdown', 4900);
        send('click', 5600, 0);
        expect(presses()).toHaveLength(3);
        clock.mockRestore();
    });

    test('only the end of the stack’s own transform ends a movement', () => {
        map.show(view(), ZOOMS);
        map.show(view({ wingId: '5' }), ZOOMS);
        arrive('--map-scale'); // the stack's own too: it runs beside the transform
        arrive('--map-lock-size');
        arrive('opacity');
        arrive('opacity', piece('map-base'));
        arrive('transform', room('7'));
        expect(map.isMoving()).toBe(true);
        // The end of an earlier movement, while this one runs.
        stack().getAnimations = () => [{ transitionProperty: 'transform', playState: 'running' }];
        arrive();
        expect(map.isMoving()).toBe(true);
        stack().getAnimations = () => [];
        arrive();
        expect(map.isMoving()).toBe(false);
    });

    test('without transitionend the movement ends after a second', () => {
        map.show(view(), ZOOMS);
        map.show(view({ wingId: '5' }), ZOOMS);
        jest.advanceTimersByTime(999);
        expect(map.isMoving()).toBe(true);
        jest.advanceTimersByTime(1);
        expect(map.isMoving()).toBe(false);
        expect(frame.classList.contains('is-moving')).toBe(false);
    });

    test('a redraw in the middle of a zoom does not stop or lengthen it; another place gets its own second', () => {
        map.show(view(), ZOOMS);
        map.show(view({ wingId: '5' }), ZOOMS);
        jest.advanceTimersByTime(600);
        map.show(view({ wingId: '5', looks: { 7: 'ruined' } }), { zooms: true, animate: false });
        expect(map.isMoving()).toBe(true);
        expect(lock('7')).toBeNull();
        jest.advanceTimersByTime(400);
        expect(map.isMoving()).toBe(false);

        map.show(view(), ZOOMS);
        jest.advanceTimersByTime(600);
        map.show(view({ wingId: '4' }), ZOOMS);
        jest.advanceTimersByTime(600);
        expect(map.isMoving()).toBe(true);
        jest.advanceTimersByTime(400);
        expect(map.isMoving()).toBe(false);
    });

    test('enterRoom moves in, goes dark, and resolves true at the end; no press counts until reset()', async () => {
        map.show(view(), ZOOMS);
        const entered = track(map.enterRoom('heart'));
        expect(map.isMoving()).toBe(true);
        expect(frame.classList.contains('library-map--entering')).toBe(true);
        expect(zoomed()).toBeCloseTo(4.86, 2);
        expect(stack().style.getPropertyValue('--map-scale')).toBe(String(FRAME_WIDTH / 2048)); // locks grow with it
        await flush();
        expect(entered.value).toBeUndefined();
        arrive();
        await flush();
        expect(entered.value).toBe(true);
        expect(map.isMoving()).toBe(false);
        expect(frame.classList.contains('library-map--entering')).toBe(true);
        click(heart());
        expect(presses()).toEqual([]);

        map.reset();
        expect(transform()).toBe(WHOLE);
        expect(map.isMoving()).toBe(false);
        expect(frame.classList.contains('library-map--entering')).toBe(false);
        click(heart());
        expect(presses()).toEqual([['heart']]);
    });

    test('reset() while entering resolves false and leaves no fade', async () => {
        map.show(view({ wingId: '6' }), ZOOMS);
        const before = transform();
        const entered = track(map.enterRoom('heart'));
        jest.advanceTimersByTime(200);
        map.reset();
        await flush();
        expect(entered.value).toBe(false);
        expect(map.isMoving()).toBe(false);
        expect(frame.className).not.toMatch(/entering|is-moving/);
        expect(transform()).toBe(before);
        jest.advanceTimersByTime(5000);
        expect(transform()).toBe(before);
        // And it can be entered again.
        const again = track(map.enterRoom('heart'));
        arrive();
        await flush();
        expect(again.value).toBe(true);
    });

    test('reset() during a zoom ends it at its place', () => {
        map.reset(); // before anything was shown
        map.show(view(), ZOOMS);
        map.show(view({ wingId: '5' }), ZOOMS);
        const target = transform();
        map.reset();
        expect(map.isMoving()).toBe(false);
        expect(transform()).toBe(target);
    });

    test('a show() while entering does not cancel it', async () => {
        map.show(view(), ZOOMS);
        const entered = track(map.enterRoom('heart'));
        const inside = transform();
        map.show(view({ wingId: '5', looks: { 7: 'ruined' } }), ZOOMS);
        await flush();
        expect(entered.value).toBeUndefined();
        expect(map.isMoving()).toBe(true);
        expect(transform()).toBe(inside);
        expect(lock('7')).toBeNull(); // but the looks are new
        arrive();
        await flush();
        expect(entered.value).toBe(true);
        map.show(view({ wingId: '5' }), ZOOMS); // nor afterwards, while it is dark
        expect(transform()).toBe(inside);
        map.reset();
        expect(zoomed()).toBeCloseTo(2.26, 2);
    });

    test('open() ends an entrance that has finished, not one under way', async () => {
        map.show(view(), ZOOMS);
        const entered = track(map.enterRoom('heart'));
        map.open();
        expect(map.isMoving()).toBe(true);
        expect(frame.classList.contains('library-map--entering')).toBe(true);
        arrive();
        await flush();
        expect(entered.value).toBe(true);
        map.open();
        expect(frame.classList.contains('library-map--entering')).toBe(false);
        expect(transform()).toBe(WHOLE);
        click(heart());
        expect(presses()).toEqual([['heart']]);
    });

    test('a frame that was scrolled goes back at once', () => {
        map.show(view(), STILL);
        frame.scrollLeft = 50;
        frame.scrollTop = 20;
        frame.dispatchEvent(new Event('scroll'));
        expect([frame.scrollLeft, frame.scrollTop]).toEqual([0, 0]);
    });

    test('a second enterRoom() is the first one', () => {
        map.show(view(), ZOOMS);
        expect(map.enterRoom('heart')).toBe(map.enterRoom('heart'));
    });

    test('enterRoom resolves false before the first show and when the map is destroyed', async () => {
        await expect(map.enterRoom('heart')).resolves.toBe(false);
        map.show(view(), ZOOMS);
        const entered = map.enterRoom('heart');
        map.destroy();
        await expect(entered).resolves.toBe(false);
        await expect(map.enterRoom('heart')).resolves.toBe(false);
    });

    test('with reduced motion everything is instant', async () => {
        reduceMotion();
        map.show(view(), ZOOMS);
        map.show(view({ wingId: '5' }), ZOOMS);
        expect(map.isMoving()).toBe(false);
        expect(zoomed()).toBeCloseTo(2.26, 2);
        const entered = track(map.enterRoom('heart'));
        expect(map.isMoving()).toBe(false);
        await flush();
        expect(entered.value).toBe(true);
    });

    test('follows the frame’s width, without a movement; a closed section keeps the last one', () => {
        map.show(view(), ZOOMS);
        expect(stack().style.getPropertyValue('--map-scale')).toBe(String(400 / 2048));
        width = 320;
        resize();
        expect(transform()).toBe(`translate(0px, 0px) scale(${320 / 2048})`);
        expect(stack().style.getPropertyValue('--map-scale')).toBe(String(320 / 2048));
        expect(map.isMoving()).toBe(false);
        width = 0;
        resize();
        expect(transform()).toBe(`translate(0px, 0px) scale(${320 / 2048})`);
        map.show(view({ wingId: '5' }), ZOOMS);
        expect(Number(transform().match(/scale\((.+)\)/)[1]) / (320 / 2048)).toBeCloseTo(2.26, 2);
    });

    test('works without a ResizeObserver', () => {
        map.destroy();
        delete global.ResizeObserver;
        map = createLibraryMap({ frame, onWing() {}, onRoom() {}, onEnter() {} });
        map.show(view(), STILL);
        expect(transform()).toBe(WHOLE);
    });
});

test('destroy leaves the frame empty, and later calls and pictures do nothing', async () => {
    const held = hold('map-base');
    map.show(view(), ZOOMS);
    map.destroy();
    expect(jest.getTimerCount()).toBe(0);
    map.destroy();
    map.show(view(), ZOOMS);
    map.open();
    await held.fail();
    jest.advanceTimersByTime(10000);
    expect(frame.children).toHaveLength(0);
    expect(frame.className).toBe('library-map-frame');
    expect(resize).toBeNull(); // no longer observed
});
