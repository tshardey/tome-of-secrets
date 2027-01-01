/**
 * The picture draws whatever room it is given. The made-up room of helpers/testRoom.js has what the
 * Heart lacks: a stone color, layers over the colors, bought pictures and spots, and no candles to
 * light. The Heart's own picture is tested in roomScene.test.js.
 */

import { createRoomScene } from '../assets/js/components/RoomScene.js';
import { createRoomViewModel } from '../assets/js/viewModels/roomViewModel.js';
import { cursedTomeRoom, heartRoom } from '../assets/js/character-sheet/data.js';
import { MEND, SEAL, SWEEP, TEST_GROUPS, testRoom, wideTestRoom } from './helpers/testRoom.js';

const RAVEN = { 'test-statue': 'test-statue-raven' };
const STAINED = { 'test-window': 'test-window-stained' };
const [RED] = TEST_GROUPS.find(({ id }) => id === 'test-walls').items;
const CANDLE = 'the-candlight-study';

/** Written out: these rooms may never move. */
const HEART_CAMERAS = {
    room: 'translate(0%, 0%) scale(1)',
    nook: 'translate(-45.484%, -54.344%) scale(2.1)',
    entrance: 'translate(0%, -39.781%) scale(1.7)',
    desk: 'translate(-98.5%, -109.5%) scale(2.2)',
    catalog: 'translate(-129.969%, -93.406%) scale(2.6)',
    chandelier: 'translate(-80%, -20.313%) scale(2)'
};
const TOME_CAMERAS = {
    room: 'translate(0%, 0%) scale(1)',
    reading: 'translate(-35%, -56.25%) scale(1.7)',
    chamber: 'translate(-15%, -27.187%) scale(1.3)',
    vault: 'translate(-60%, -29.75%) scale(2.2)'
};

let scenes, onTint, decodes, decodePicture;

/** A scene of its own in a frame of its own. */
function mount(room = testRoom) {
    const frame = document.createElement('div');
    document.body.append(frame);
    const scene = createRoomScene({ room, frame, onSelect: () => {}, onTint });
    scenes.push(scene);
    const all = (selector) => [...frame.querySelectorAll(selector)];
    return {
        frame, scene, all,
        show: ({ repaired = [], theme = 'dark', stone = false, choices, atmospheres, reader } = {}, options) => scene.show({
            ...createRoomViewModel(room, {
                completed: repaired, shown: repaired, blueprints: 0, activeQuests: [], itemNames: [], theme,
                look: stone ? { 'test-walls': RED } : {}, choices, atmospheres, reader
            }),
            selectedId: null
        }, options),
        layer: (name) => frame.querySelector(`img[data-layer="${name}"]`),
        layersOn: () => all('img[data-layer].on').map((img) => img.dataset.layer),
        objectsOn: () => all('.heart-object.on').map((img) => img.dataset.object),
        tints: () => all('.heart-tint'),
        noArt: () => frame.classList.contains('heart-frame--no-art')
    };
}

const flush = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
const asked = (file) => decodes.filter((src) => src.endsWith(`/${file}.webp`)).length;
const isFile = (img, files) => files.some((file) => img.src.endsWith(`/${file}.webp`));
const failing = (...files) => {
    decodePicture = (img) => (isFile(img, files) ? Promise.reject(new Error('404')) : Promise.resolve());
};
/** This picture stays on its way until the returned function is called. */
const hold = (file) => {
    let release;
    decodePicture = (img) => (isFile(img, [file]) ? new Promise((resolve) => { release = resolve; }) : Promise.resolve());
    return () => release();
};

beforeEach(() => {
    document.body.innerHTML = '';
    scenes = [];
    onTint = jest.fn();
    decodes = [];
    decodePicture = () => Promise.resolve();
    // jsdom loads no pictures and has no decode().
    HTMLImageElement.prototype.decode = function decode() {
        decodes.push(this.src);
        return decodePicture(this);
    };
});

afterEach(() => {
    scenes.forEach((scene) => scene.destroy());
    jest.useRealTimers();
    delete HTMLImageElement.prototype.decode;
});

test('draws the stack of the room it is given', async () => {
    const { show, all, layer, layersOn } = mount();
    await show({ repaired: [SWEEP] });
    expect(all('img[data-layer]').map((img) => img.dataset.layer)).toEqual([...testRoom.stack, ...testRoom.over]);
    expect(layersOn()).toEqual(['ruined', 'shell']);
    expect(layer('vault').src).toMatch(/\/assets\/images\/test-room\/v1\/dark-vault\.webp$/);
    const { left, top, width, height } = layer('vault').style;
    expect([left, top, width, height]).toEqual(testRoom.layers.vault.map((n) => `${n}%`));
});

describe('once the frame has a size', () => {
    let resize, observed;
    const realRatio = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    const setRatio = (value) => Object.defineProperty(window, 'devicePixelRatio', { value, configurable: true });

    beforeEach(() => {
        observed = [];
        window.ResizeObserver = class {
            constructor(callback) { resize = (width, height) => callback([{ contentRect: { width, height } }]); }
            observe(el) { observed.push(el); }
            disconnect() { observed.length = 0; }
        };
    });
    afterEach(() => {
        delete window.ResizeObserver;
        delete window.matchMedia;
        Object.defineProperty(window, 'devicePixelRatio', realRatio);
    });

    /** The box an element is drawn in, in px: its own, after its transform. A mirrored one starts at its right. */
    const drawn = ({ style }) => {
        expect([style.left, style.top, style.transformOrigin]).toEqual(['0px', '0px', '0 0']);
        const [x, y, scaleX, scaleY] = style.transform.match(/-?[\d.]+(e-?\d+)?/g).map(Number);
        return [x, y, parseFloat(style.width) * scaleX, parseFloat(style.height) * scaleY];
    };
    const inPx = ([left, top, width, height], w, h) => [left * w, top * h, width * w, height * h].map((n) => n / 100);
    const expectBox = (el, box, w, h) => {
        drawn(el).forEach((n, i) => expect(n).toBeCloseTo(inPx(box, w, h)[i], 6));
        // Whole px of the screen, so that there is nothing to round; and no fewer than it is drawn with, or it would be blurred.
        [[el.style.width, drawn(el)[2]], [el.style.height, drawn(el)[3]]].forEach(([own, seen]) => {
            const ratio = window.devicePixelRatio;
            expect(parseFloat(own) * ratio).toBeCloseTo(Math.ceil(Number((Math.abs(seen) * ratio).toFixed(6))), 6);
        });
    };

    test('layers, objects and masks get their exact place, and a new one at every size', async () => {
        const { show, layer, tints, frame } = mount();
        await show({ stone: true, repaired: [MEND], atmospheres: [CANDLE] });
        await flush();
        expect(observed).toEqual([frame.querySelector('.heart-cam')]);
        for (const [w, h] of [[617, 347], [331.6, 186.7]]) {
            resize(w, h);
            expectBox(layer('window'), testRoom.layers.window, w, h);
            expectBox(layer('ruined'), [0, 0, 100, 100], w, h);
            expectBox(frame.querySelector('[data-object="candle"]'), testRoom.figures.candle, w, h);
            expectBox(tints()[1].children[0], testRoom.masks['stone-walls'], w, h);
        }
    });

    test('what comes later is placed by the size known then; a hidden page changes nothing', async () => {
        const { show, layer, tints } = mount();
        resize(617, 347);
        resize(0, 0);
        await show({ stone: true, repaired: [MEND] });
        await flush();
        expectBox(layer('window'), testRoom.layers.window, 617, 347);
        expectBox(tints()[0].children[1], testRoom.layers.window, 617, 347);
    });

    test('another zoom or screen places everything again, each time; the end of the scene ends the watching', async () => {
        const asked = [];
        window.matchMedia = (query) => {
            const listeners = new Set();
            asked.push({ query, listeners });
            return { matches: false, addEventListener: (_, f) => listeners.add(f), removeEventListener: (_, f) => listeners.delete(f) };
        };
        const change = (ratio) => {
            setRatio(ratio);
            const { listeners } = asked.findLast(({ query }) => query.includes('resolution'));
            [...listeners].forEach((listener) => listener());
        };
        const watching = () => asked.flatMap(({ listeners }) => [...listeners]).length;
        const { show, layer, tints, scene } = mount();
        await show({ stone: true, repaired: [MEND] });
        await flush();
        change(1.25);
        expect(layer('window').style.width).toMatch(/%$/); // no size yet, so nothing to place exactly
        resize(617, 347);
        for (const ratio of [1.25, 2.625, 1.1]) {
            change(ratio);
            expectBox(layer('window'), testRoom.layers.window, 617, 347);
            expectBox(tints()[1].children[0], testRoom.masks['stone-walls'], 617, 347);
            expect(asked.at(-1).query).toBe(`(resolution: ${ratio}dppx)`);
            expect(watching()).toBe(1);
        }
        expect(observed).toHaveLength(1);
        scene.destroy();
        expect(observed).toHaveLength(0);
        expect(watching()).toBe(0);
    });
});

test('the picture is named after the room', () => {
    const names = [testRoom, heartRoom].map((room) => mount(room).frame.querySelector('svg').getAttribute('aria-label'));
    expect(names).toEqual(['The Test Chamber', 'Heart of the Library']);
});

describe("a room's own shape", () => {
    const viewBox = ({ frame }) => frame.querySelector('svg').getAttribute('viewBox');
    const lookThrough = ({ frame, scene }, camera) => {
        scene.lookAt(camera);
        return frame.querySelector('.heart-cam').style.transform;
    };

    test("the outlines use the room's own view", () => {
        const wide = mount(wideTestRoom);
        expect(viewBox(wide)).toBe('0 0 640 360');
        // The frame's border leaves a box that is not quite 16:9, which the pictures fill.
        expect(wide.frame.querySelector('svg').getAttribute('preserveAspectRatio')).toBe('none');
    });

    test('a camera in a wide room centers its own middle', () => {
        const wide = mount(wideTestRoom);
        expect(lookThrough(wide, 'room')).toBe('translate(0%, 0%) scale(1)');
        expect(lookThrough(wide, 'reading')).toBe('translate(-50%, -100%) scale(2)');
    });

    test("a spot's mark stands on its foot", async () => {
        const { scene, frame } = mount(wideTestRoom);
        const markOf = async (id) => {
            await scene.show({
                ...createRoomViewModel(wideTestRoom, {
                    completed: [], shown: [], blueprints: 0, activeQuests: [], itemNames: [], theme: 'dark', markedSpot: id
                }), selectedId: null
            });
            const { attributes } = frame.querySelector('.heart-spot-mark :last-child');
            return Object.fromEntries([...attributes].map(({ name, value }) => [name, Number(value)]));
        };
        const ring = await markOf('floor-1');
        expect([ring.cx * 4.25, ring.cy * 4.25, ring.rx * 2 * 4.25].map(Math.round)).toEqual([1360, 811, 208]);
        const { x, y, width, height } = await markOf('wall-1');
        expect([(x + width / 2) * 4.25, (y + height / 2) * 4.25, width * 4.25, height * 4.25].map(Math.round)).toEqual([2516, 535, 185, 260]);
    });

    test('steam and notes take their scale', async () => {
        const placeOf = async (effect) => {
            const { show, frame } = mount({ ...wideTestRoom, effects: { candle: effect } });
            await show({ repaired: [MEND], atmospheres: [CANDLE] });
            await flush();
            return frame.querySelector('.heart-effect [transform]').getAttribute('transform');
        };
        expect(await placeOf({ steam: [300, 200], scale: 0.7 })).toBe('translate(300 200) scale(0.7)');
        expect(await placeOf({ steam: [300, 200] })).toBe('translate(300 200)');
        expect(await placeOf({ notes: [300, 200], scale: 0.3 })).toBe('translate(300 200) scale(0.3)');
    });

    test.each([
        ['the Heart', heartRoom, HEART_CAMERAS],
        ['the Cursed Tome', cursedTomeRoom, TOME_CAMERAS]
    ])('%s is as square as it always was', (_name, room, expected) => {
        const square = mount(room);
        expect(viewBox(square)).toBe('0 0 640 640');
        expect(Object.fromEntries(Object.keys(room.cameras).map((name) => [name, lookThrough(square, name)]))).toEqual(expected);
    });
});

test('two scenes on one page have no id in common, and each uses its own', async () => {
    const rooms = [mount(testRoom), mount(heartRoom)];
    await Promise.all(rooms.map(({ show }) => show({ repaired: [MEND, 'repair-front-desk'], atmospheres: [CANDLE] })));
    await flush();
    const ids = [...document.querySelectorAll('[id]')].map(({ id }) => id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    rooms.forEach(({ all, frame }) => {
        const used = all('[fill]').map((el) => el.getAttribute('fill').match(/^url\(#(.+)\)$/)?.[1]).filter(Boolean);
        expect(used.length).toBeGreaterThan(0);
        used.forEach((id) => expect(frame.querySelector(`[id="${id}"]`)).not.toBeNull());
    });
});

describe('a stone tint', () => {
    const MASKS = ['stone-walls', 'stone-window-ruined', 'stone-vault-ruined'];
    const files = ({ children }) => [...children].map(({ style }) => style.maskImage.match(/([^/]+)\.webp/)[1]);
    const boxes = ({ children }) => [...children].map(({ style }) => [style.left, style.top, style.width, style.height]);
    const isOn = (el) => el.classList.contains('on');

    test('is two layers, color-dodge below multiply, with the same masks', async () => {
        const { show, tints } = mount();
        await show({ stone: true });
        await flush();
        expect(tints().map(({ dataset }) => [dataset.tint, dataset.blend]))
            .toEqual([['test-walls', 'color-dodge'], ['test-walls', 'multiply']]);
        expect(tints().map(({ style }) => style.color)).toEqual(['rgb(10, 0, 0)', 'rgb(255, 115, 100)']);
        expect(tints().every(isOn)).toBe(true);
        expect(tints().map(files)).toEqual([MASKS, MASKS]);
        const [dodge, multiply] = tints().map(boxes);
        expect(multiply).toEqual(dodge);
        MASKS.forEach((file) => expect(asked(file)).toBe(1));
        expect(onTint.mock.calls).toEqual([['test-walls', true]]);
    });

    test('has both layers before it is wanted, or the new one would appear without its fade', async () => {
        const { show, tints } = mount();
        await show();
        const before = tints();
        expect(before.map(({ dataset }) => dataset.blend)).toEqual(['color-dodge', 'multiply']);
        expect(before.some(isOn)).toBe(false);
        await show({ stone: true });
        await flush();
        expect(tints()).toEqual(before);
    });

    test("a piece's masks lie in the box of its layer, whatever the prefix", async () => {
        const { show, tints } = mount();
        await show({ stone: true, repaired: [MEND] });
        await flush();
        expect(files(tints()[0])).toEqual(['stone-walls', 'stone-window', 'stone-vault-ruined']);
        const { masks, layers } = testRoom;
        expect(boxes(tints()[0])).toEqual([masks['stone-walls'], layers.window, layers.vault].map((box) => box.map((n) => `${n}%`)));
    });

    test('goes, and fails, as one', async () => {
        const { show, tints } = mount();
        await show({ stone: true });
        await flush();
        void show();
        expect(tints().some(isOn)).toBe(false);
        failing('stone-window');
        await show({ stone: true });
        await flush();
        expect(tints().every(isOn)).toBe(true);
        await show({ stone: true, repaired: [MEND] });
        await flush();
        expect(tints().some(isOn)).toBe(false);
        expect(onTint).toHaveBeenLastCalledWith('test-walls', false);
    });
});

test('a layer in "over" lies above the tints and below the objects', async () => {
    const { show, frame, all, layer } = mount();
    await show({ stone: true, repaired: [MEND, SEAL] });
    const isBelow = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const [tints, objects] = [all('.heart-tint'), all('.heart-object')];
    expect([tints.length, objects.length]).toEqual([2, Object.keys(testRoom.figures).length]);
    testRoom.stack.forEach((name) => tints.forEach((tint) => expect(isBelow(layer(name), tint)).toBe(true)));
    testRoom.over.forEach((name) => {
        tints.forEach((tint) => expect(isBelow(tint, layer(name))).toBe(true));
        objects.forEach((object) => expect(isBelow(layer(name), object)).toBe(true));
        expect(layer(name).closest('.heart-theme.on')).not.toBeNull();
    });
    expect(layer('glow').classList.contains('on')).toBe(true);
    expect(frame.querySelector('.heart-cam').lastElementChild.tagName).toBe('svg');
});

test('a missing layer in "over" marks the frame like any other', async () => {
    failing('dark-clutter');
    const { show, scene, noArt } = mount();
    await show();
    expect([noArt(), scene.hasLoaded(['clutter'])]).toEqual([true, false]);
    await show({ repaired: [SWEEP] });
    expect(noArt()).toBe(false);
});

test('a room without colors, over layers, lights or objects still draws', async () => {
    const bare = { ...testRoom, tints: {}, masks: {}, over: [], objects: [], effects: {}, glows: {} };
    const { show, layersOn, all } = mount(bare);
    await show({ repaired: [SWEEP, MEND, SEAL] });
    expect(layersOn()).toContain('vault');
    expect(all('.heart-theme')).toHaveLength(1);
});

describe('a layer with "choice"', () => {
    test('is requested only when first shown', async () => {
        const { show, layersOn, scene } = mount();
        await show();
        const choices = ['dark-statue', 'dark-statue-raven', 'dark-window-stained'];
        expect(choices.map(asked)).toEqual([0, 0, 0]);
        await show({ repaired: [MEND], choices: RAVEN });
        await flush();
        expect(choices.map(asked)).toEqual([0, 1, 0]);
        expect(layersOn()).toEqual(['ruined', 'window', 'statue-raven', 'clutter']);
        await show({ repaired: [MEND], choices: { ...RAVEN, ...STAINED } });
        await flush();
        expect(choices.map(asked)).toEqual([0, 1, 1]);
        expect(layersOn()).toContain('window-stained');
        expect(scene.hasLoaded(['statue-raven', 'window-stained'])).toBe(true);
    });

    test('its failure does not mark the frame, shows nothing broken, and is tried again', async () => {
        failing('dark-window-stained');
        const { show, layer, layersOn, noArt } = mount();
        const bought = { repaired: [MEND], choices: STAINED };
        await show(bought);
        await flush();
        expect(noArt()).toBe(false);
        expect(layersOn()).not.toContain('window-stained');
        expect(layer('window-stained').style.visibility).toBe('hidden');
        failing();
        await show(bought);
        await flush();
        expect(asked('dark-window-stained')).toBe(2);
        expect(layersOn()).toContain('window-stained');
        expect(layer('window-stained').style.visibility).toBe('');
    });

    test('a slow one does not hold up the room, and changes nothing once it is no longer wanted', async () => {
        const release = hold('dark-window-stained');
        const { show, layersOn, noArt } = mount();
        await show({ repaired: [MEND], choices: STAINED });        // resolves without it
        expect([noArt(), layersOn().includes('window-stained')]).toEqual([false, false]);
        await show({ repaired: [MEND] });
        release();
        await flush();
        expect(layersOn()).not.toContain('window-stained');
    });

    test('never keeps a repair from being recorded: it cannot be here before it is shown', async () => {
        failing('dark-statue');
        const { show, scene } = mount();
        await show();
        expect(scene.hasLoaded(['window', 'statue'])).toBe(true); // what the repair would add
        await show({ repaired: [MEND] });
        await flush();
        expect(scene.hasLoaded(['window', 'statue'])).toBe(true);
    });

    test('the old picture stays until the new one has loaded, and for good if it fails', async () => {
        const { show, layersOn } = mount();
        const statues = () => layersOn().filter((name) => name.startsWith('statue'));
        await show({ repaired: [MEND] });
        await flush();
        expect(statues()).toEqual(['statue']);
        const release = hold('dark-statue-raven');
        await show({ repaired: [MEND], choices: RAVEN });
        await flush();
        expect(statues()).toEqual(['statue']);
        release();
        await flush();
        expect(statues()).toEqual(['statue-raven']);

        const other = mount();
        const otherStatues = () => other.layersOn().filter((name) => name.startsWith('statue'));
        await other.show({ repaired: [MEND] });
        failing('dark-statue-raven');
        await other.show({ repaired: [MEND], choices: RAVEN });
        await flush();
        expect(otherStatues()).toEqual(['statue']);
        await other.show();
        expect(otherStatues()).toEqual([]);
    });

    test('a window still on its way does not keep an old statue', async () => {
        const { show, layersOn } = mount();
        await show({ repaired: [MEND], choices: RAVEN });
        await flush();
        expect(layersOn()).toContain('statue-raven');
        hold('dark-window-stained');
        await show({ repaired: [MEND], choices: STAINED });        // back to the first statue, which loads
        await flush();
        expect(layersOn()).toEqual(['ruined', 'window', 'statue', 'clutter']);
    });

    test('is asked for in each theme it is shown in', async () => {
        const { show, frame } = mount({ ...testRoom, themes: ['dark', 'light'] });
        const bought = { repaired: [MEND], choices: STAINED };
        await show(bought);
        expect(asked('light-window-stained')).toBe(0);
        await show({ ...bought, theme: 'light' });
        await flush();
        expect(asked('light-window-stained')).toBe(1);
        expect(frame.querySelector('.heart-theme.on [data-layer="window-stained"]').classList.contains('on')).toBe(true);
    });
});

test('a room without lights ignores lightChandelier', async () => {
    jest.useFakeTimers();
    const { show, all, layersOn } = mount();
    await show({ repaired: [SWEEP, MEND] });
    await show({ repaired: [SWEEP, MEND, SEAL] }, { lightChandelier: true }); // an ordinary show(): no timer advanced
    expect(layersOn()).toContain('full');
    expect(all('img').every(({ style }) => !style.transitionDelay && !style.transitionDuration)).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
});

describe('objects', () => {
    test('a spot in the paint order draws nothing', async () => {
        const { show, all } = mount();
        await show({ reader: 'reading' });
        const files = testRoom.objects.flatMap((object) => object.files ?? []);
        expect(all('.heart-object').map((img) => img.dataset.object).sort()).toEqual([...files].sort());
    });

    test('one file can lie in two places', async () => {
        const { show, objectsOn, frame } = mount();
        const seen = () => objectsOn().map((name) => {
            const { src, style } = frame.querySelector(`[data-object="${name}"]`);
            return [src.split('/').pop(), style.left, style.top];
        });
        await show({ atmospheres: [CANDLE] });
        await flush();
        expect(seen()).toEqual([['candle.webp', '60%', '70%']]);   // on the floor
        await show({ repaired: [MEND], atmospheres: [CANDLE] });
        await flush();
        expect(seen()).toEqual([['candle.webp', '55%', '60%']]);   // on the table
        expect(decodes.some((src) => src.includes('candle-floor'))).toBe(false);
    });

    test('two objects can share one picture, named by "picture"', async () => {
        const shared = {
            ...testRoom,
            objects: testRoom.objects.map((object) =>
                (object.id === 'candle-floor' ? { ...object, picture: 'candle', files: ['candle'] } : object))
        };
        const { show, objectsOn, all } = mount(shared);
        await show({ atmospheres: [CANDLE] });
        await flush();
        expect(all('[data-object="candle"]')).toHaveLength(1);
        expect(objectsOn()).toEqual(['candle']);
        await show({ repaired: [MEND], atmospheres: [CANDLE] });
        expect(objectsOn()).toEqual(['candle']);
        await show({ repaired: [MEND] });
        expect(objectsOn()).toEqual([]);
    });
});
