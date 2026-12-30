import { createRoomScene } from '../assets/js/components/RoomScene.js';
import { createRoomViewModel } from '../assets/js/viewModels/roomViewModel.js';
import { heartRoom } from '../assets/js/character-sheet/data.js';
import { RESTORATION_QUEST_TYPE } from '../assets/js/services/completionCore.js';

const [DOORS, DESK, NOOK, CATALOG, LIGHT] = ['restore-grand-entrance', 'repair-front-desk',
    'create-cozy-nooks', 'restore-main-catalog', 'polish-grand-chandelier'];
const ALL = [DOORS, DESK, NOOK, CATALOG, LIGHT];
const FLAMES = heartRoom.flames.map((_flame, i) => `flame${i}`);

let frame, scene, onSelect, onTint, decodes, decodePicture;

/** Colors by group → the items the view model takes. */
const itemsOf = (look) => look && Object.fromEntries(Object.entries(look).map(([group, tint]) => [group, tint && { tint }]));

/** What the controller passes in: the view model's output for these finished and shown repairs. */
const view = ({ repaired = [], theme = 'dark', cat = false, items = [], atmospheres, reader, look, skinTone, active = [], ...rest } = {}) => ({
    ...createRoomViewModel(heartRoom, {
        completed: repaired, shown: repaired, blueprints: 0, theme,
        activeQuests: active.map((projectId) => ({ type: RESTORATION_QUEST_TYPE, restorationData: { projectId } })),
        itemNames: cat ? ['Tome-Bound Cat', ...items] : items,
        atmospheres, reader, look: itemsOf(look), skinTone
    }),
    selectedId: null,
    ...rest
});
const allFive = (more = {}) => view({ repaired: ALL, ...more });

const all = (selector) => [...frame.querySelectorAll(selector)];
const cam = () => frame.querySelector('.heart-cam');
const themeEl = (name) => frame.querySelector(`.heart-theme[data-theme="${name}"]`);
const layer = (name, theme = 'dark') => themeEl(theme).querySelector(`[data-layer="${name}"]`);
const layersOn = (theme = 'dark') => [...themeEl(theme).querySelectorAll('img.on')].map((i) => i.dataset.layer).sort();
const outline = (id) => frame.querySelector(`[role="button"][data-project-id="${id}"]`);
const object = (file) => frame.querySelector(`.heart-object[data-object="${file}"]`);
const objectsOn = () => all('.heart-object.on').map((i) => i.dataset.object);
const effects = () => all('.heart-effect').map((el) => el.dataset.effect).sort();
const press = (el, key) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event;
};
const noArt = () => frame.classList.contains('heart-frame--no-art');
const failing = (...files) => {
    decodePicture = (img) => (files.some((file) => img.src.endsWith(`/${file}.webp`)) ? Promise.reject(new Error('404')) : Promise.resolve());
};
const flush = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
/** Whether a promise has resolved, without waiting for it. */
const track = (promise) => {
    const state = { done: false };
    promise.then(() => { state.done = true; });
    return state;
};
/** Pictures of one theme, or one file, stay pending until the returned function is called. */
const hold = (theme) => {
    const waiting = [];
    const before = decodePicture;
    decodePicture = (img) => (img.src.includes(/[-.]/.test(theme) ? theme : `${theme}-`)
        ? new Promise((resolve, reject) => waiting.push({ resolve, reject }))
        : before(img));
    return {
        release: () => waiting.splice(0).forEach((w) => w.resolve()),
        fail: () => waiting.splice(0).forEach((w) => w.reject(new Error('404')))
    };
};

beforeEach(() => {
    document.body.innerHTML = '<div id="frame"></div>';
    frame = document.getElementById('frame');
    onSelect = jest.fn();
    onTint = jest.fn();
    decodes = [];
    decodePicture = () => Promise.resolve();
    // jsdom loads no pictures and has no decode().
    HTMLImageElement.prototype.decode = function decode() {
        decodes.push(this.src);
        return decodePicture(this);
    };
    scene = createRoomScene({ room: heartRoom, frame, onSelect, onTint });
});

afterEach(() => {
    scene.destroy();
    jest.useRealTimers();
    delete HTMLImageElement.prototype.decode;
    delete window.matchMedia;
    delete window.__IMAGES_CDN_BASE;
});

describe('pictures', () => {
    test('loads only the chosen theme', async () => {
        await scene.show(view());
        const srcs = all('img').map((i) => i.src);
        expect(srcs.some((s) => s.includes('dark-rundown.webp'))).toBe(true);
        expect(srcs.some((s) => s.includes('light-'))).toBe(false);
        expect(all('.heart-theme')).toHaveLength(1);
    });

    test('every layer in the data is in the stack, floor and walls under the pieces', async () => {
        await scene.show(view());
        const order = [...themeEl('dark').children].map((i) => i.dataset.layer);
        expect([...order].sort()).toEqual(['rundown', 'full', ...Object.keys(heartRoom.layers), ...FLAMES].sort());
        expect(order).toEqual(heartRoom.stack);
        expect(order.slice(0, 3)).toEqual(['rundown', 'floor', 'walls']);
        expect(order[order.length - 1]).toBe('full');
        ['desk', 'nook', 'hearth'].forEach((piece) =>
            expect(order.indexOf(`${piece}clean`)).toBeGreaterThan(order.indexOf(piece)));
        expect(order.indexOf('unlit')).toBeLessThan(order.indexOf('flame0'));
        expect(order.indexOf('chandelier')).toBeGreaterThan(order.indexOf('flame14'));
        expect(order.filter((name) => name.startsWith('flame'))).toEqual(FLAMES);
    });

    test('pictures are placed from the data; rundown and full fill the frame', async () => {
        await scene.show(view());
        const box = ({ style }) => [style.left, style.top, style.width, style.height];
        expect(box(layer('desk'))).toEqual(heartRoom.layers.desk.map((n) => `${n}%`));
        expect(box(layer('flame3'))).toEqual(heartRoom.layers.chandelier.map((n) => `${n}%`));
        ['rundown', 'full'].forEach((name) => expect(box(layer(name))).toEqual(['0%', '0%', '100%', '100%']));
    });

    test('a flame is the chandelier picture seen through its own mask', async () => {
        await scene.show(view());
        expect(layer('flame0').src).toBe(layer('chandelier').src);
        const masks = FLAMES.map((name) => layer(name).style.webkitMaskImage);
        // Same sum as the mockup's themeSet(), for the first flame.
        const [, rx, ry, x, y] = masks[0].match(/^radial-gradient\(ellipse ([\d.]+)% ([\d.]+)% at ([\d.]+)% ([\d.]+)%, #000 35%, transparent\)$/).map(Number);
        expect([rx, ry, x, y].map((n) => n.toFixed(2))).toEqual(['9.22', '6.07', '11.45', '68.79']);
        expect(new Set(masks).size).toBe(15);
        expect(layer('flame0').style.maskImage).toBe(masks[0]);
        expect(layer('chandelier').style.webkitMaskImage).toBeFalsy();
    });

    test('pictures are decorative and come from the configured image host', async () => {
        scene.destroy();
        window.__IMAGES_CDN_BASE = 'https://cdn.example/images';
        scene = createRoomScene({ room: heartRoom, frame, onSelect });
        await scene.show(view({ cat: true }));
        expect(all('img').every((i) => i.getAttribute('alt') === '')).toBe(true);
        expect(layer('desk').src).toBe('https://cdn.example/images/heart/v1/dark-desk.webp');
        expect(object('cat-awake').src).toBe('');          // no nook, no cat
        await scene.show(view({ repaired: [NOOK], cat: true }));
        expect(all('.heart-object[src]').map((i) => i.src)).toEqual([
            'https://cdn.example/images/heart/v1/cat-awake-shadow.webp',
            'https://cdn.example/images/heart/v1/cat-awake.webp'
        ]);
    });

    test('visible layers carry .on and nothing else does', async () => {
        await scene.show(view({ repaired: [DESK] }));
        expect(layersOn()).toEqual(['desk', 'rundown']);
    });

    test('a repair only toggles classes: the pictures are the same elements', async () => {
        await scene.show(view());
        const before = all('img');
        const loads = decodes.length;
        await scene.show(view({ repaired: [DESK] }));
        expect(all('img')).toEqual(before);
        expect(decodes).toHaveLength(loads);
        await scene.show(view());
        expect(layersOn()).toEqual(['rundown']);
    });
});

describe('objects in the room', () => {
    const HEARTH = 'the-cozy-hearth';
    const TEA = 'the-herbalists-nook';
    const CANDLE = 'the-candlight-study';
    const MUSIC = 'the-soundscape-spire';

    test('shadows are painted before every picture, and pictures in data order', async () => {
        await scene.show(view());
        await scene.show(view({ theme: 'light' }));
        const files = heartRoom.objects.flatMap((o) => o.files ?? []);
        const isShadow = (file) => file.endsWith('-shadow');
        expect(all('.heart-object').map((i) => i.dataset.object))
            .toEqual([...files.filter(isShadow), ...files.filter((file) => !isShadow(file))]);
        // One flat list in the camera, over both themes and the colors, and under the outlines.
        expect([...cam().children].map((el) => el.classList[0] || el.tagName))
            .toEqual(['heart-theme', 'heart-theme', 'heart-tint', 'heart-tint', 'heart-tint', ...files.map(() => 'heart-object'), 'svg']);
    });

    test('objects are placed from the data', async () => {
        await scene.show(view());
        all('.heart-object').forEach(({ dataset, style }) =>
            expect([style.left, style.top, style.width, style.height]).toEqual(heartRoom.figures[dataset.object].map((n) => `${n}%`)));
    });

    test('an object is requested only once it is shown', async () => {
        await scene.show(view());
        expect(all('.heart-object[src]')).toEqual([]);
        await scene.show(view({ atmospheres: [HEARTH] }));
        expect(all('.heart-object[src]').map((i) => i.dataset.object)).toEqual(['fire']);
        expect(objectsOn()).toEqual(['fire']);
        await scene.show(view());
        expect(objectsOn()).toEqual([]);
        await scene.show(view({ atmospheres: [HEARTH] }));
        expect(decodes.filter((src) => src.endsWith('/fire.webp'))).toHaveLength(1);
        expect(objectsOn()).toEqual(['fire']);
    });

    test('three atmospheres, the reader and the sleeping cat show together', async () => {
        await scene.show(view({ repaired: [NOOK], cat: true, reader: 'reading', atmospheres: [HEARTH, TEA, CANDLE] }));
        expect(objectsOn()).toEqual(['candle-shadow', 'reader-shadow', 'cat-shadow', 'tea-shadow',
            'fire', 'candle', 'reader', 'skin-brown', 'cat', 'tea']);
        expect(effects()).toEqual(['candle', 'fire', 'tea']);
        await scene.show(view({ repaired: [NOOK], cat: true, reader: 'finished', atmospheres: [TEA] }));
        expect(objectsOn()).toEqual(['reader-shadow', 'cat-awake-shadow', 'tea-shadow',
            'reader', 'skin-brown', 'cat-awake', 'tea']);
        expect(effects()).toEqual(['tea']);
    });

    describe('one cat takes over from the other', () => {
        const save = (reader) => view({ repaired: [NOOK], cat: true, reader });
        const cats = () => objectsOn().filter((file) => file.startsWith('cat'));
        const AWAKE = ['cat-awake-shadow', 'cat-awake'];
        const ASLEEP = ['cat-shadow', 'cat'];

        test('the awake one stays until the sleeping one has loaded', async () => {
            await scene.show(save(null));
            const sleeping = hold('/cat.webp');
            await scene.show(save('reading'));
            await flush();
            expect(cats()).toEqual(AWAKE);
            sleeping.release();
            await flush();
            expect(cats()).toEqual(ASLEEP);
        });

        test('and for good if that picture fails', async () => {
            await scene.show(save(null));
            failing('cat');
            await scene.show(save('reading'));
            await flush();
            expect(cats()).toEqual(AWAKE);
            await scene.show(save('finished'));
            expect(cats()).toEqual(AWAKE);
        });

        test('the same the other way, after a page that opened mid-sprint', async () => {
            await scene.show(save('reading'));
            const awake = hold('/cat-awake.webp');
            await scene.show(save('finished'));
            await flush();
            expect(cats()).toEqual(ASLEEP);
            awake.release();
            await flush();
            expect(cats()).toEqual(AWAKE);
        });

        test('a page opened mid-sprint asks for the awake one only if the sleeping one fails', async () => {
            await scene.show(save('reading'));
            await flush();
            expect(cats()).toEqual(ASLEEP);
            expect(decodes.some((src) => src.includes('cat-awake'))).toBe(false);

            scene.destroy();
            scene = createRoomScene({ room: heartRoom, frame, onSelect });
            failing('cat');
            await scene.show(save('reading'));
            await flush();
            expect(cats()).toEqual(AWAKE);
        });

        test('with both failed there is no cat, and the asking stops', async () => {
            failing('cat', 'cat-awake');
            await scene.show(save('reading'));
            await flush();
            expect(cats()).toEqual([]);
            const asked = decodes.length;
            await flush();
            expect(decodes).toHaveLength(asked);
        });

        test('a sleeping cat that fails after it is no longer wanted asks for nothing', async () => {
            const sleeping = hold('/cat.webp');
            await scene.show(save('reading'));
            await scene.show(view({ repaired: [NOOK], reader: 'reading' }));
            sleeping.fail();
            await flush();
            expect(decodes.some((src) => src.includes('cat-awake'))).toBe(false);
        });

        test('no cat stays once neither is wanted', async () => {
            await scene.show(save(null));
            hold('/cat.webp');
            await scene.show(save('reading'));
            await scene.show(view({ repaired: [NOOK], reader: 'reading' }));
            expect(cats()).toEqual([]);
        });
    });

    test('a slow object does not hold up show(), and appears once it has loaded', async () => {
        const fire = hold('fire.webp');
        await scene.show(view({ atmospheres: [HEARTH] }));
        expect([objectsOn(), effects(), noArt()]).toEqual([[], [], false]);
        fire.release();
        await flush();
        expect([objectsOn(), effects()]).toEqual([['fire'], ['fire']]);
    });

    test('an object taken away while it loads stays away', async () => {
        const fire = hold('fire.webp');
        await scene.show(view({ atmospheres: [HEARTH] }));
        await scene.show(view());
        fire.release();
        await flush();
        expect([objectsOn(), effects()]).toEqual([[], []]);
    });

    test('a missing prop marks nothing, blocks nothing and is tried again', async () => {
        failing('tea');
        const withTea = () => view({ repaired: [DESK], atmospheres: [TEA] });
        await scene.show(withTea());
        await flush();
        expect(noArt()).toBe(false);
        expect(scene.hasLoaded(['desk'])).toBe(true);
        expect(object('tea').style.visibility).toBe('hidden');
        expect([objectsOn(), effects()]).toEqual([[], []]);  // nor a shadow without its teapot

        decodes = [];
        await scene.show(view({ repaired: [DESK] }));
        expect(decodes).toEqual([]);                         // nobody asked for it this time
        failing();
        await scene.show(withTea());
        await flush();
        expect(decodes.map((src) => src.split('/').pop())).toEqual(['tea.webp']);
        expect(object('tea').style.visibility).toBe('');
        expect([objectsOn(), effects()]).toEqual([['tea-shadow', 'tea'], ['tea']]);
    });

    test('a missing shadow does not hide its object', async () => {
        failing('tea-shadow');
        await scene.show(view({ atmospheres: [TEA] }));
        await flush();
        expect([objectsOn(), effects(), noArt()]).toEqual([['tea'], ['tea'], false]);
    });

    test('no toe without the reader', async () => {
        failing('reader');
        await scene.show(view({ reader: 'reading' }));
        await flush();
        expect(objectsOn()).toEqual([]);
        failing();
        await scene.show(view({ reader: 'reading' }));
        await flush();
        expect(objectsOn()).toEqual(['reader-shadow', 'reader', 'skin-brown', 'reader-toe']);
    });

    test('the toe waits for a reader that arrives late', async () => {
        const reader = hold('/reader.webp');
        await scene.show(view({ reader: 'reading' }));
        await flush();
        expect(objectsOn()).toEqual([]);
        reader.release();
        await flush();
        expect(objectsOn()).toEqual(['reader-shadow', 'reader', 'skin-brown', 'reader-toe']);
    });

    test('steam waits for the teapot', async () => {
        const teapot = hold('tea.webp');
        await scene.show(view({ atmospheres: [TEA] }));
        await flush();
        expect(effects()).toEqual([]);
        teapot.release();
        await flush();
        expect(effects()).toEqual(['tea']);
        await scene.show(view());
        expect(effects()).toEqual([]);
    });

    test('effects are placed from the data, under the outlines and hidden from screen readers', async () => {
        await scene.show(view({ repaired: [DESK], atmospheres: [HEARTH, CANDLE, TEA, MUSIC] }));
        const effect = (id) => frame.querySelector(`.heart-effect[data-effect="${id}"]`);
        const embers = (id) => [...effect(id).querySelectorAll('.heart-ember')]
            .map((el) => ['cx', 'cy', 'rx', 'ry'].map((key) => Number(el.getAttribute(key))));
        expect(embers('fire')).toEqual([[196, 368, 24, 24], [212, 392, 52, 24]]);
        expect(embers('candle')).toEqual([[295, 247, 20, 20], [344, 247, 20, 20]]);
        // The place is on a parent: the animation's own transform would replace it.
        const place = (id) => effect(id).querySelector('.heart-steam').parentElement.getAttribute('transform');
        expect(place('tea')).toBe('translate(318 376)');
        expect(place('music')).toBe('translate(377 338) scale(0.42)');
        all('.heart-steam').forEach((el) => expect(el.hasAttribute('transform')).toBe(false));

        all('.heart-effect').forEach((el) => {
            expect(el.getAttribute('aria-hidden')).toBe('true');
            expect(el.getAttribute('pointer-events')).toBe('none');
            ALL.forEach((id) => expect(el.compareDocumentPosition(outline(id))).toBe(Node.DOCUMENT_POSITION_FOLLOWING));
        });
        expect(frame.querySelector('defs #heart-ember-light-heart')).not.toBeNull();
    });

    test('an object arriving after destroy() is left alone', async () => {
        const fire = hold('fire.webp');
        await scene.show(view({ atmospheres: [HEARTH] }));
        const img = object('fire');
        scene.destroy();
        fire.release();
        await flush();
        expect(img.classList.contains('on')).toBe(false);
        expect(frame.childNodes).toHaveLength(0);
    });
});

describe('skin tones', () => {
    const reading = (skinTone) => view({ repaired: [NOOK], reader: 'reading', skinTone });
    const tones = () => objectsOn().filter((file) => file.startsWith('skin-'));

    test('only the chosen one is requested and shown', async () => {
        await scene.show(reading('tan'));
        await flush();
        expect(tones()).toEqual(['skin-tan']);
        expect(all('.heart-object[src]').map((i) => i.dataset.object)).toEqual(['reader-shadow', 'reader', 'skin-tan']);
        await scene.show(reading('deep'));
        await flush();
        expect(tones()).toEqual(['skin-deep']);
    });

    test('a skin tone that fails shows brown', async () => {
        failing('skin-tan');
        await scene.show(reading('tan'));
        await flush();
        expect([tones(), noArt()]).toEqual([['skin-brown'], false]);
    });

    test('no skin without the reader', async () => {
        failing('reader');
        await scene.show(reading('tan'));
        await flush();
        expect(objectsOn()).toEqual([]);
    });

    const READER = ['reader-shadow', 'reader'];
    const ruined = (skinTone) => view({ reader: 'reading', skinTone }); // with the toe

    test('the reader, shadow and toe wait for the chosen skin', async () => {
        const deep = hold('/skin-deep.webp');
        await scene.show(ruined('deep'));
        await flush();
        expect([objectsOn(), noArt()]).toEqual([[], false]);
        deep.release();
        await flush();
        expect(objectsOn()).toEqual([...READER, 'skin-deep', 'reader-toe']);
        expect(decodes.some((src) => src.includes('skin-brown'))).toBe(false);
    });

    test('a skin that fails: the reader waits for brown too', async () => {
        failing('skin-deep');
        const brown = hold('/skin-brown.webp');
        await scene.show(reading('deep'));
        await flush();
        expect(objectsOn()).toEqual([]);
        brown.release();
        await flush();
        expect(objectsOn()).toEqual([...READER, 'skin-brown']);
    });

    test('with every skin failed the reader shows without one, and stays while the next show() tries again', async () => {
        failing('skin-deep', 'skin-brown');
        await scene.show(ruined('deep'));
        await flush();
        expect(objectsOn()).toEqual([...READER, 'reader-toe']);
        failing();
        const deep = hold('/skin-deep.webp');
        await scene.show(ruined('deep'));
        await flush();
        expect(objectsOn()).toEqual([...READER, 'reader-toe']);
        deep.release();
        await flush();
        expect(objectsOn()).toEqual([...READER, 'skin-deep', 'reader-toe']);
    });

    test.each([['never loaded', 'deep'], ['loaded earlier', 'brown']])(
        'switching keeps the old tone until the new one has loaded, with brown %s', async (_name, first) => {
            await scene.show(reading(first));
            await scene.show(reading('deep'));
            await flush();
            const fair = hold('/skin-fair.webp');
            await scene.show(reading('fair'));
            await flush();
            expect(objectsOn()).toEqual([...READER, 'skin-deep']);
            fair.release();
            await flush();
            expect(objectsOn()).toEqual([...READER, 'skin-fair']);
        });

    test('switching to a tone that fails keeps the old one until brown has loaded', async () => {
        await scene.show(reading('deep'));
        await flush();
        failing('skin-fair');
        const brown = hold('/skin-brown.webp');
        await scene.show(reading('fair'));
        await flush();
        expect(tones()).toEqual(['skin-deep']);
        brown.release();
        await flush();
        expect(tones()).toEqual(['skin-brown']);
    });

    test('a reader who left waits for a new tone, not in the old one', async () => {
        await scene.show(reading('deep'));
        await scene.show(view({ repaired: [NOOK] }));
        await flush();
        expect(objectsOn()).toEqual([]);
        hold('/skin-fair.webp');
        await scene.show(reading('fair'));
        await flush();
        expect(objectsOn()).toEqual([]);
    });

    describe('that never answer', () => {
        beforeEach(() => jest.useFakeTimers());
        const wait = async (ms) => { jest.advanceTimersByTime(ms); await flush(); };

        test('count as failed after 8 s: brown, or no skin at all, and a late one still appears', async () => {
            const brown = hold('/skin-brown.webp');
            const deep = hold('/skin-deep.webp');
            await scene.show(reading('deep'));
            await wait(7999);
            expect(objectsOn()).toEqual([]);
            expect(decodes.some((src) => src.includes('skin-brown'))).toBe(false);
            await wait(1);
            expect(objectsOn()).toEqual([]);                    // brown has its own 8 s
            expect(decodes.some((src) => src.includes('skin-brown'))).toBe(true);
            await wait(8000);
            expect(objectsOn()).toEqual(READER);
            brown.release();
            await flush();
            expect(objectsOn()).toEqual([...READER, 'skin-brown']);
            deep.release();
            await flush();
            expect(objectsOn()).toEqual([...READER, 'skin-deep']);
            expect(jest.getTimerCount()).toBe(0);
        });

        test('a tone that gave up while nobody read still brings brown', async () => {
            hold('/skin-deep.webp');
            await scene.show(reading('deep'));
            await scene.show(view({ repaired: [NOOK] }));
            await wait(8000);
            expect(decodes.some((src) => src.includes('skin-brown'))).toBe(false);
            const asked = decodes.filter((src) => src.includes('skin-deep')).length;
            await scene.show(reading('deep'));
            await flush();
            expect(objectsOn()).toEqual([...READER, 'skin-brown']);
            expect(decodes.filter((src) => src.includes('skin-deep'))).toHaveLength(asked); // still on its way
        });

        test('destroy() leaves no timer', async () => {
            hold('/skin-deep.webp');
            await scene.show(reading('deep'));
            expect(jest.getTimerCount()).toBe(1);
            scene.destroy();
            expect(jest.getTimerCount()).toBe(0);
        });
    });
});

describe('tints', () => {
    const [RED, BLUE] = ['rgb(122, 36, 48)', 'rgb(40, 60, 110)'];
    const papered = ({ walls = RED, ...save } = {}) => view({ look: { walls, rug: null, booth: null }, ...save });
    const tint = (group = 'walls') => frame.querySelector(`.heart-tint[data-tint="${group}"]`);
    const isOn = (group) => tint(group).classList.contains('on');
    const filesOf = (group = 'walls') => [...(tint(group).style.maskImage || '').matchAll(/([^/]+)\.webp/g)].map(([, file]) => file);
    const RUINED = ['paper-walls', ...heartRoom.tints.walls.pieces.map((piece) => `paper-${piece}-ruined`)];
    const asked = (file) => decodes.filter((src) => src.endsWith(`/${file}.webp`)).length;

    test('a tint is above both themes and below the objects, also when the second theme loads later', async () => {
        await scene.show(papered());
        await scene.show(papered({ theme: 'light' }));
        const children = [...cam().children];
        const places = (selector) => all(selector).map((el) => children.indexOf(el));
        expect(places('.heart-tint')).toHaveLength(3);
        expect(places('.heart-theme')).toHaveLength(2);
        expect(Math.max(...places('.heart-theme'))).toBeLessThan(Math.min(...places('.heart-tint')));
        expect(Math.max(...places('.heart-tint'))).toBeLessThan(Math.min(...places('.heart-object')));
    });

    test('nothing is requested before it is wanted', async () => {
        const extras = () => decodes.map((src) => src.split('/').pop()).filter((file) => /^(paper|leather|tint|skin)-/.test(file)).sort();
        await scene.show(view());
        expect(extras()).toEqual([]);
        await scene.show(view({ look: { walls: null, rug: RED, booth: null } }));
        expect(extras()).toEqual(['tint-rug.webp']);
        await scene.show(papered());
        await scene.show(view());
        await scene.show(papered());
        await flush();
        expect(extras()).toEqual(['tint-rug.webp', ...RUINED.map((file) => `${file}.webp`)].sort()); // each once
    });

    test('a tint waits for all its masks, then says so', async () => {
        const last = hold('/paper-nook-ruined.webp');
        await scene.show(papered());                     // resolves without it
        await flush();
        expect([isOn(), noArt()]).toEqual([false, false]);
        expect(onTint).not.toHaveBeenCalled();
        last.release();
        await flush();
        expect(isOn()).toBe(true);
        expect(filesOf()).toEqual(RUINED);
        expect(tint().style.backgroundColor).toBe(RED);
        expect(onTint.mock.calls).toEqual([['walls', true]]);
        expect([isOn('rug'), isOn('booth')]).toEqual([false, false]);
    });

    test('each mask is placed from the data, a piece in the box of its layer', async () => {
        await scene.show(papered({ repaired: [DOORS] }));
        await flush();
        const { style } = tint();
        expect(filesOf()[1]).toBe('paper-doors');
        const pairs = (value) => value.split(', ').map((pair) => pair.split(' ').map(parseFloat));
        const boxes = [heartRoom.masks['paper-walls'], ...heartRoom.tints.walls.pieces.map((piece) => heartRoom.layers[piece])];
        expect(pairs(style.maskSize)).toEqual(boxes.map(([, , width, height]) => [width, height]));
        // Back from CSS: the mask covers `position` percent of the space it leaves free.
        pairs(style.maskPosition).forEach(([x, y], i) => {
            const [left, top, width, height] = boxes[i];
            expect((x / 100) * (100 - width)).toBeCloseTo(left, 6);
            expect((y / 100) * (100 - height)).toBeCloseTo(top, 6);
        });
        ['Image', 'Position', 'Size'].forEach((name) => expect(style[`webkitMask${name}`]).toBe(style[`mask${name}`]));
    });

    test('masks are asked for the way CSS asks, so the download is reused', async () => {
        const origins = {};
        decodePicture = (img) => { origins[img.src.split('/').pop()] = img.crossOrigin; return Promise.resolve(); };
        await scene.show(view({ look: { walls: null, rug: RED, booth: null } }));
        expect(origins['tint-rug.webp']).toBe('anonymous');
        expect(origins['dark-rundown.webp']).toBeFalsy();
    });

    test('a failed mask keeps the original look, says so, and is tried again by the next show', async () => {
        failing('paper-doors-ruined');
        await scene.show(papered());
        await flush();
        expect([isOn(), noArt(), scene.hasLoaded(['rundown'])]).toEqual([false, false, true]);
        expect(onTint.mock.calls).toEqual([['walls', false]]);

        failing();
        await scene.show(papered());
        await flush();
        expect(isOn()).toBe(true);
        expect(onTint.mock.calls).toEqual([['walls', false], ['walls', true]]);
        expect([asked('paper-doors-ruined'), asked('paper-walls')]).toEqual([2, 1]);
    });

    test('one group that fails leaves the others alone', async () => {
        failing('tint-rug');
        await scene.show(view({ look: { walls: RED, rug: RED, booth: RED } }));
        await flush();
        expect(['walls', 'rug', 'booth'].map(isOn)).toEqual([true, false, true]);
        expect(onTint.mock.calls).toHaveLength(3);
        expect(onTint).toHaveBeenCalledWith('rug', false);
    });

    test('changing masks keeps the old ones until the new have loaded', async () => {
        await scene.show(papered());
        await flush();
        const doors = hold('/paper-doors.webp');
        await scene.show(papered({ repaired: [DOORS] }));
        await flush();
        expect(isOn()).toBe(true);
        expect(filesOf()).toEqual(RUINED);
        doors.release();
        await flush();
        expect(isOn()).toBe(true);
        expect(filesOf()).toEqual(RUINED.map((file) => (file === 'paper-doors-ruined' ? 'paper-doors' : file)));
        expect(onTint.mock.calls).toEqual([['walls', true]]); // it was there all along
    });

    test('new masks that fail bring back the original look, not the old masks', async () => {
        await scene.show(papered());
        await flush();
        failing('paper-doors');
        await scene.show(papered({ repaired: [DOORS] }));
        await flush();
        expect([isOn(), noArt()]).toEqual([false, false]);
        expect(onTint).toHaveBeenLastCalledWith('walls', false);
    });

    test('a new color shows at once, also while new masks load', async () => {
        await scene.show(papered());
        await flush();
        void scene.show(papered({ walls: BLUE }));
        expect([isOn(), tint().style.backgroundColor]).toEqual([true, BLUE]);
        hold('/paper-doors.webp');
        void scene.show(papered({ walls: RED, repaired: [DOORS] }));
        expect([isOn(), tint().style.backgroundColor]).toEqual([true, RED]);
    });

    test('the original look returns at once, and masks that arrive later change nothing', async () => {
        const walls = hold('/paper-walls.webp');
        await scene.show(papered());
        await scene.show(view());
        walls.release();
        await flush();
        expect(isOn()).toBe(false);
        expect(onTint).not.toHaveBeenCalled();

        await scene.show(papered());
        expect(isOn()).toBe(true);
        void scene.show(view());
        expect(isOn()).toBe(false);
    });

    test('only the latest masks count, whichever load first', async () => {
        const doors = hold('/paper-doors.webp');
        await scene.show(papered({ repaired: [DOORS] }));
        await scene.show(papered());
        await flush();
        doors.release();
        await flush();
        expect(filesOf()).toEqual(RUINED);
        expect(onTint.mock.calls).toEqual([['walls', true]]);
    });

    test('a mask that has not answered after 8 s counts as failed, and still shows if it does arrive', async () => {
        jest.useFakeTimers();
        await scene.show(papered());
        await flush();
        onTint.mockClear();
        const doors = hold('/paper-doors.webp');
        await scene.show(papered({ repaired: [DOORS] }));
        jest.advanceTimersByTime(7999);
        await flush();
        expect([isOn(), onTint.mock.calls]).toEqual([true, []]);   // the old masks, for now
        jest.advanceTimersByTime(1);
        await flush();
        expect([isOn(), noArt(), onTint.mock.calls]).toEqual([false, false, [['walls', false]]]);

        await scene.show(papered({ repaired: [DOORS] }));           // answers at once, asks for nothing
        expect(onTint.mock.calls).toEqual([['walls', false], ['walls', false]]);
        expect(asked('paper-doors')).toBe(1);
        doors.release();
        await flush();
        expect(isOn()).toBe(true);
        expect(filesOf()).toContain('paper-doors');
        expect(onTint).toHaveBeenLastCalledWith('walls', true);
        expect(jest.getTimerCount()).toBe(0);
    });

    test('masks that arrive after destroy() are left alone', async () => {
        const walls = hold('/paper-walls.webp');
        await scene.show(papered());
        const el = tint();
        scene.destroy();
        walls.release();
        await flush();
        expect(el.classList.contains('on')).toBe(false);
        expect(onTint).not.toHaveBeenCalled();
    });

    test('a scene without onTint still shows its colors', async () => {
        scene.destroy();
        scene = createRoomScene({ room: heartRoom, frame, onSelect });
        await scene.show(papered());
        await flush();
        expect(isOn()).toBe(true);
    });
});

describe('themes', () => {
    test('a theme appears only once its pictures have settled', async () => {
        const light = hold('light');
        await scene.show(view());
        const showing = track(scene.show(view({ theme: 'light' })));
        await flush();
        expect(showing.done).toBe(false);
        expect(frame.querySelector('.heart-theme.on').dataset.theme).toBe('dark');
        expect([frame.dataset.theme, cam().classList.contains('sunny')]).toEqual(['dark', false]);

        light.release();
        await flush();
        expect(showing.done).toBe(true);
        expect(all('.heart-theme.on').map((el) => el.dataset.theme)).toEqual(['light']);
        expect([frame.dataset.theme, cam().classList.contains('sunny')]).toEqual(['light', true]);
    });

    test('the last theme chosen wins, whichever loads first', async () => {
        const held = hold('light');
        const light = scene.show(view({ theme: 'light' }));
        const dark = scene.show(view({ theme: 'dark' }));
        await dark;
        held.release();
        await Promise.all([light, dark]);
        await flush();
        expect(all('.heart-theme.on').map((el) => el.dataset.theme)).toEqual(['dark']);
        expect(cam().classList.contains('sunny')).toBe(false);
    });

    test('a replaced theme that fails late does not mark the frame', async () => {
        const held = hold('light');
        const light = scene.show(view({ theme: 'light' }));
        await scene.show(view());
        held.fail();
        await light;
        await flush();
        expect(noArt()).toBe(false);
    });

    test('a replaced request waits for the room, not for its own theme', async () => {
        const dark = hold('dark');
        const light = hold('light');
        const first = track(scene.show(view()));
        const last = track(scene.show(view({ theme: 'light' })));
        dark.release();
        await flush();
        expect([first.done, last.done]).toEqual([false, false]);  // nothing is visible yet
        light.release();
        await flush();
        expect([first.done, last.done]).toEqual([true, true]);
    });

    test('back and forth to a loaded theme reuses its pictures', async () => {
        await scene.show(view());
        await scene.show(view({ theme: 'light' }));
        const loads = decodes.length;
        await scene.show(view());
        expect(decodes).toHaveLength(loads);
        expect(all('.heart-theme.on').map((el) => el.dataset.theme)).toEqual(['dark']);
    });
});

describe('failed pictures', () => {
    test('a failed picture marks the frame and the outlines still work', async () => {
        decodePicture = () => Promise.reject(new Error('offline'));
        await scene.show(view());
        expect(noArt()).toBe(true);
        press(outline(DESK), 'Enter');
        expect(onSelect).toHaveBeenCalledWith(DESK);
    });

    test.each([
        ['only rundown', ['dark-rundown'], [], true],
        ['a visible layer', ['dark-desk'], [DESK], true],
        ['a layer that is not visible', ['dark-desk'], [], false],
        ['only the cat', ['cat-awake'], [NOOK], false]
    ])('%s failing', async (_name, files, repaired, marked) => {
        failing(...files);
        await scene.show(view({ repaired, cat: true }));
        expect(noArt()).toBe(marked);
    });

    test('a hidden failure counts once its layer is meant to be visible', async () => {
        failing('dark-desk');
        await scene.show(view());
        await scene.show(view({ repaired: [DESK] }));
        expect(noArt()).toBe(true);
    });

    test('the next show() tries failed pictures again and a success clears the mark', async () => {
        failing('dark-rundown');
        await scene.show(view());
        expect(noArt()).toBe(true);
        failing();
        decodes = [];
        await scene.show(view());
        expect(decodes.map((src) => src.split('/').pop())).toEqual(['dark-rundown.webp']);
        expect(noArt()).toBe(false);
    });

    test('a failed picture is hidden, so no broken-picture icon shows, until it loads', async () => {
        failing('dark-rundown');
        await scene.show(view());
        expect(layer('rundown').style.visibility).toBe('hidden');
        expect(layer('floor').style.visibility).toBe('');
        failing();
        await scene.show(view());
        expect(layer('rundown').style.visibility).toBe('');
    });

    test('a picture that loaded but would not decode still shows', async () => {
        failing('dark-rundown');
        Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => 2048 });
        try {
            await scene.show(view());
            expect(noArt()).toBe(false);
            expect(layer('rundown').style.visibility).toBe('');
            decodes = [];
            await scene.show(view());
            expect(decodes).toEqual([]); // nothing to try again
        } finally {
            delete HTMLImageElement.prototype.naturalWidth;
        }
    });

    test('a theme that loads clears the mark left by one that did not', async () => {
        failing('dark-rundown');
        await scene.show(view());
        await scene.show(view({ theme: 'light' }));
        expect(noArt()).toBe(false);
    });
});

describe('hasLoaded', () => {
    test('is true only when every named layer has its picture', async () => {
        failing('dark-desk');
        await scene.show(view());
        expect(scene.hasLoaded(['doors'])).toBe(true);
        expect(scene.hasLoaded(['doors', 'floor', 'unlit', 'full'])).toBe(true);
        expect(scene.hasLoaded(['desk'])).toBe(false);
        expect(scene.hasLoaded(['doors', 'desk'])).toBe(false);
        expect(scene.hasLoaded(['no-such-layer'])).toBe(false);
        expect(scene.hasLoaded([])).toBe(true);
    });

    test('flames depend on the chandelier picture', async () => {
        failing('dark-chandelier');
        await scene.show(view());
        expect(scene.hasLoaded(['flame3'])).toBe(false);
        expect(scene.hasLoaded(['unlit'])).toBe(true);
    });

    test('a picture still loading does not count, before the room shows or on a retry', async () => {
        const held = hold('dark-desk');
        const shown = scene.show(view());
        await flush();
        expect(scene.hasLoaded(['doors'])).toBe(false); // nothing is on screen yet
        held.fail();
        await shown;
        expect(scene.hasLoaded(['doors'])).toBe(true);
        const retry = scene.show(view());
        expect(scene.hasLoaded(['desk'])).toBe(false);
        held.release();
        await retry;
        expect(scene.hasLoaded(['desk'])).toBe(true);
    });

    test('it answers for the theme on screen, not one still loading', async () => {
        failing('light-desk');
        await scene.show(view());
        const light = hold('light-rundown');
        const showing = scene.show(view({ theme: 'light' }));
        await flush();
        expect(scene.hasLoaded(['desk'])).toBe(true);
        light.release();
        await showing;
        expect(scene.hasLoaded(['desk'])).toBe(false);
        expect(scene.hasLoaded(['doors'])).toBe(true);
    });
});

describe('pictures that never answer', () => {
    const LIMIT = 8000;
    const reduceMotion = () => { window.matchMedia = () => ({ matches: true }); };
    beforeEach(() => jest.useFakeTimers());

    test.each([['', () => {}], [' with reduced motion', reduceMotion]])('the room opens without them after 8 s%s', async (_name, setUp) => {
        setUp();
        const dark = hold('dark');
        const showing = track(scene.show(view()));
        jest.advanceTimersByTime(LIMIT - 1);
        await flush();
        expect([showing.done, themeEl('dark').classList.contains('on')]).toEqual([false, false]);
        jest.advanceTimersByTime(1);
        await flush();
        expect([showing.done, themeEl('dark').classList.contains('on'), noArt()]).toEqual([true, true, true]);

        dark.release();
        await flush();
        expect(noArt()).toBe(false);
        expect(jest.getTimerCount()).toBe(0);
    });

    test('a stalled picture nobody should see does not mark the frame', async () => {
        const desk = hold('dark-desk.webp');
        const showing = scene.show(view());
        await flush();
        jest.advanceTimersByTime(LIMIT);
        await showing;
        expect(noArt()).toBe(false);
        desk.release();
    });

    test('later repairs do not wait 8 s again for the same stalled pictures', async () => {
        hold('dark');
        const first = scene.show(view());
        jest.advanceTimersByTime(LIMIT);
        await first;
        const next = track(scene.show(view({ repaired: [DESK] })));
        jest.advanceTimersByTime(0);
        await flush();
        expect(next.done).toBe(true);
        expect(noArt()).toBe(true);
    });

    test('a replaced request cannot time out over the latest one', async () => {
        hold('light');
        const light = scene.show(view({ theme: 'light' }));
        await scene.show(view());
        await light;
        expect(jest.getTimerCount()).toBe(0);
        jest.advanceTimersByTime(LIMIT);
        await flush();
        expect([frame.dataset.theme, noArt()]).toEqual(['dark', false]);
    });

    test('destroy() leaves no timer', async () => {
        hold('dark');
        const showing = scene.show(view());
        expect(jest.getTimerCount()).toBe(1);
        scene.destroy();
        await showing;
        expect(jest.getTimerCount()).toBe(0);
    });
});

describe('outlines and pins', () => {
    test('outlines are focusable buttons named with their state', async () => {
        await scene.show(view({ repaired: [DOORS], active: [NOOK] }));
        const buttons = all('svg [role="button"]');
        expect(buttons.map((el) => el.dataset.projectId).sort()).toEqual([...ALL].sort());
        expect(buttons.every((el) => el.getAttribute('tabindex') === '0')).toBe(true);
        expect(outline(DESK).getAttribute('aria-label')).toBe('Repair the Front Desk, needs repair');
        expect(outline(NOOK).getAttribute('aria-label')).toMatch(/, in progress$/);
        expect(outline(DOORS).getAttribute('aria-label')).toMatch(/, repaired$/);
        const waiting = createRoomViewModel(heartRoom, { completed: [DESK], shown: [], blueprints: 0, activeQuests: [], itemNames: [], theme: 'dark' });
        await scene.show(waiting);
        expect(outline(DESK).getAttribute('aria-label')).toBe('Repair the Front Desk, finished');
        expect(outline(DESK).querySelector('.heart-pin')).not.toBeNull();   // the picture is still broken
        expect(outline(DESK).querySelector('polygon').getAttribute('points')).toBe(heartRoom.projects[DESK].outline);
        expect(frame.querySelector('svg').getAttribute('viewBox')).toBe('0 0 640 640');
    });

    test('click, Enter and Space select; other keys do not', async () => {
        await scene.show(view());
        outline(DOORS).querySelector('polygon').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(press(outline(DESK), 'Enter').defaultPrevented).toBe(true);
        expect(press(outline(NOOK), ' ').defaultPrevented).toBe(true);
        expect(press(outline(NOOK), 'Tab').defaultPrevented).toBe(false);
        expect(onSelect.mock.calls).toEqual([[DOORS], [DESK], [NOOK]]);
    });

    test('holding a key selects once and still does not scroll', async () => {
        await scene.show(view());
        ['Enter', ' '].forEach((key) => {
            const event = new KeyboardEvent('keydown', { key, repeat: true, bubbles: true, cancelable: true });
            outline(DESK).dispatchEvent(event);
            expect(event.defaultPrevented).toBe(true);
        });
        expect(onSelect).not.toHaveBeenCalled();
    });

    test('a pin sits on every project that is not repaired', async () => {
        const pinned = () => ALL.filter((id) => outline(id).querySelector('.heart-pin'));
        await scene.show(view({ active: [NOOK] }));
        expect(pinned()).toEqual(ALL);
        const pin = outline(DESK).querySelector('.heart-pin circle');
        expect([pin.getAttribute('cx'), pin.getAttribute('cy')].map(Number)).toEqual(heartRoom.projects[DESK].pin);
        await scene.show(view({ repaired: [DESK, LIGHT] }));
        expect(pinned()).toEqual([DOORS, NOOK, CATALOG]);
        await scene.show(allFive());
        expect(all('.heart-pin')).toHaveLength(0);
    });

    test('the selected outline is marked, and a redraw keeps keyboard focus', async () => {
        await scene.show(view());
        outline(DESK).focus();
        await scene.show(view({ repaired: [DESK], selectedId: DESK }));
        expect(document.activeElement).toBe(outline(DESK));
        expect(all('.heart-outline.selected')).toEqual([outline(DESK)]);
        expect(all('[aria-current="true"]')).toEqual([outline(DESK)]);
        await scene.show(view());
        expect(all('.heart-outline.selected')).toEqual([]);
        expect(all('[aria-current]')).toEqual([]);
    });

    test('selectable: false takes the outlines out of the tab order, and back', async () => {
        const state = () => ALL.map((id) => ['tabindex', 'aria-hidden', 'pointer-events'].map((name) => outline(id).getAttribute(name)));
        const inUse = ALL.map(() => ['0', null, null]);
        await scene.show(view());
        expect(state()).toEqual(inUse);
        await scene.show(view({ selectable: false }));
        expect(state()).toEqual(ALL.map(() => [null, 'true', 'none']));
        // An outline that still has focus, or a click sent by a script.
        press(outline(DESK), 'Enter');
        outline(DESK).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(onSelect).not.toHaveBeenCalled();
        await scene.show(view());
        expect(state()).toEqual(inUse);
        press(outline(DESK), 'Enter');
        expect(onSelect).toHaveBeenCalledTimes(1);
    });
});

describe('focus when outlines are turned off', () => {
    test('an outline with focus lets go of it; focus elsewhere stays', async () => {
        await scene.show(view());
        outline(DESK).focus();
        expect(document.activeElement).toBe(outline(DESK));
        await scene.show(view({ selectable: false }));
        expect(document.activeElement).toBe(document.body);

        document.body.insertAdjacentHTML('beforeend', '<button id="other"></button>');
        document.getElementById('other').focus();
        await scene.show(view({ selectable: false }));
        expect(document.activeElement.id).toBe('other');
    });
});

describe('light effects', () => {
    const glows = () => all('.heart-glow').map((el) => el.dataset.glow).sort();

    test('the desk glows once repaired and the chandelier once lit', async () => {
        await scene.show(view());
        expect(glows()).toEqual([]);
        await scene.show(view({ repaired: [DESK] }));
        expect(glows()).toEqual(['desk']);
        await scene.show(view({ repaired: [LIGHT] }));
        expect(glows()).toEqual(['chandelier']);
    });

    test('glows are placed from the data and hidden from screen readers', async () => {
        await scene.show(view({ repaired: [DESK, LIGHT] }));
        ['desk', 'chandelier'].forEach((name) => {
            const glow = frame.querySelector(`.heart-glow[data-glow="${name}"]`);
            const circle = glow.querySelector('circle');
            expect(['cx', 'cy', 'r'].map((key) => Number(circle.getAttribute(key)))).toEqual(heartRoom.glows[name]);
            expect(glow.getAttribute('aria-hidden')).toBe('true');
        });
        expect(frame.querySelector('defs').getAttribute('aria-hidden')).toBe('true');
    });
});

describe('camera', () => {
    test('lookAt sets the camera transform', () => {
        scene.lookAt('nook');
        expect(cam().style.transform).toBe('translate(-45.484%, -54.344%) scale(2.1)');
        expect(frame.classList.contains('heart-frame--close')).toBe(true);
    });

    test('starts on, and returns to, the whole room', () => {
        const wholeRoom = 'translate(0%, 0%) scale(1)';
        expect(cam().style.transform).toBe(wholeRoom);
        scene.lookAt('desk');
        scene.lookAt('room');
        expect(cam().style.transform).toBe(wholeRoom);
        expect(frame.classList.contains('heart-frame--close')).toBe(false);
    });

    test('an unknown camera is named in the error', () => {
        expect(() => scene.lookAt('attic')).toThrow('Heart of the Library has no camera "attic"');
    });

    test('the camera never shows past the edge of the picture', () => {
        scene.lookAt('entrance');   // its center is too near the left edge
        expect(cam().style.transform).toBe('translate(0%, -39.781%) scale(1.7)');
    });
});

describe('lighting the chandelier', () => {
    const delays = () => Object.fromEntries(all('.heart-theme img')
        .filter((i) => i.style.transitionDelay).map((i) => [i.dataset.layer, i.style.transitionDelay]));
    const cleared = () => all('img').every((i) => i.style.transitionDelay === '' && i.style.transitionDuration === '');
    const warming = () => all('.heart-glow--warming').map((el) => el.dataset.glow);

    beforeEach(async () => {
        jest.useFakeTimers();
        await scene.show(view({ repaired: [DOORS, DESK, NOOK, CATALOG] }));
    });

    test('candles catch one by one, and it ends at 5.6 s', async () => {
        const lighting = track(scene.show(allFive(), { lightChandelier: true }));
        expect(layersOn()).toEqual([...allFive().layers].sort());  // everything toggled in one pass
        expect(delays()).toEqual({
            ...Object.fromEntries(FLAMES.map((name, i) => [name, `${(1.1 + i * 0.2).toFixed(1)}s`])),
            chandelier: '4.3s', full: '4.3s'
        });
        expect(layer('flame0').style.transitionDuration).toBe('0.35s');
        expect(warming()).toEqual(['chandelier']);

        jest.advanceTimersByTime(5599);
        await flush();
        expect(lighting.done).toBe(false);
        jest.advanceTimersByTime(1);
        await flush();
        expect(lighting.done).toBe(true);
        expect(cleared()).toBe(true);
        expect(warming()).toEqual([]);
        expect(layersOn()).toContain('full');
    });

    test('with reduced motion the chandelier lights at once', async () => {
        window.matchMedia = jest.fn((query) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));
        await scene.show(allFive(), { lightChandelier: true });
        expect(layersOn()).toContain('flame14');
        expect(cleared()).toBe(true);
        expect(warming()).toEqual([]);
        expect(jest.getTimerCount()).toBe(0);
    });

    test('a later show() ends the lighting', async () => {
        const lighting = scene.show(allFive(), { lightChandelier: true });
        await scene.show(allFive());
        await lighting;                                   // resolved, no timers advanced
        expect(cleared()).toBe(true);
        expect(warming()).toEqual([]);
        expect(jest.getTimerCount()).toBe(0);
    });

    test.each([
        ['a later show()', () => scene.show(allFive())],
        ['a theme switch', () => scene.show(allFive({ theme: 'light' }))]
    ])('%s finishes the candles that have started, delays and all', async (_name, interrupt) => {
        // jsdom runs no transitions: each lit picture reports one, and whether its delay was cleared.
        const finished = [];
        HTMLImageElement.prototype.getAnimations = function getAnimations() {
            return [{ finish: () => finished.push([this.dataset.layer, this.style.transitionDelay]) }];
        };
        try {
            void scene.show(allFive(), { lightChandelier: true });
            await interrupt();
            const byLayer = Object.fromEntries(finished);
            [...FLAMES, 'chandelier', 'full'].forEach((name) => expect(byLayer[name]).toBe(''));
            finished.length = 0;
            await scene.show(allFive());
            expect(finished).toEqual([]); // an ordinary show() leaves fades alone
        } finally {
            delete HTMLImageElement.prototype.getAnimations;
        }
    });

    test('destroy() during the lighting resolves it and leaves no timer', async () => {
        const lighting = scene.show(allFive(), { lightChandelier: true });
        scene.destroy();
        await lighting;
        expect(jest.getTimerCount()).toBe(0);
        expect(frame.childNodes).toHaveLength(0);
    });
});

describe('destroy', () => {
    test('during a load it resolves the promise and stays empty when the pictures arrive', async () => {
        const held = hold('light');
        const loading = scene.show(view({ theme: 'light' }));
        scene.lookAt('desk');
        scene.destroy();
        await loading;
        held.fail();
        await flush();
        expect(frame.childNodes).toHaveLength(0);
        expect(frame.className).toBe('');
        expect(frame.dataset.theme).toBeUndefined();
    });

    test('afterwards show() does nothing and still resolves', async () => {
        scene.destroy();
        await scene.show(view());
        scene.destroy();
        expect(frame.childNodes).toHaveLength(0);
    });
});
