/**
 * The pieces in a room's spots: what the player placed, drawn by RoomScene from displayPieces.json.
 * Which thing may stand where is tested in placeRules.test.js; the room is helpers/testRoom.js.
 */

import { createRoomScene } from '../assets/js/components/RoomScene.js';
import { createRoomViewModel } from '../assets/js/viewModels/roomViewModel.js';
import { cursedTomeRoom, displayPieces, heartRoom } from '../assets/js/character-sheet/data.js';
import { SEAL, testRoom, wideTestRoom } from './helpers/testRoom.js';

const [CAT, RAVEN, MOTH, GRAMOPHONE, CANDLE] = ['tome-bound-cat', 'raven-familiar', 'mystical-moth',
    'the-soundscape-spire', 'warding-candle'];

/** [left, top, width, height] in percent, written out: these may never move. */
const HEART_BOX = [54.375, 57.3242, 5.6641, 6.8359];
const TOME_BOX = [29.6777, 64.5703, 6.9336, 8.4961];

let scenes, decodes, held, failing;

/** A scene in a frame of its own; `places` is spot id → piece id, as shownPlaces gives it. */
function mount(room = testRoom) {
    const frame = document.createElement('div');
    document.body.append(frame);
    const scene = createRoomScene({ room, frame, onSelect: () => {} });
    scenes.push(scene);
    const all = (selector) => [...frame.querySelectorAll(selector)];
    return {
        frame, scene, all,
        show: (places = {}, { repaired = [], theme = 'dark', ...save } = {}) => scene.show({
            ...createRoomViewModel(room, {
                completed: repaired, shown: repaired, blueprints: 0, activeQuests: [], itemNames: [], theme, places, ...save
            }),
            selectedId: null
        }),
        /** [spot, file] of every piece picture that shows, shadows first. */
        standing: () => all('.heart-piece.on').map(({ dataset }) => [dataset.spot, dataset.piece]),
        /** The same without shadows, as an object. */
        things: () => Object.fromEntries(all('.heart-piece.on').map(({ dataset }) => [dataset.spot, dataset.piece])
            .filter(([, piece]) => !piece.endsWith('-shadow'))),
        picture: (file) => frame.querySelector(`.heart-piece[data-piece="${file}"]`),
        objectsOn: () => all('[data-object].on').map(({ dataset }) => dataset.object)
    };
}

const flush = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
const fileOf = (src) => src.split('/').pop().replace('.webp', '');
const asked = (file) => decodes.filter((src) => fileOf(src) === file).length;
/** These pictures stay on their way until release() or refuse(). */
const hold = (...files) => files.forEach((file) => held.set(file, []));
const settle = (file, how) => { const waiting = held.get(file); held.delete(file); waiting.forEach((entry) => entry[how]()); return flush(); };
const release = (file) => settle(file, 'resolve');
const refuse = (file) => settle(file, 'reject');

beforeEach(() => {
    document.body.innerHTML = '';
    scenes = [];
    decodes = [];
    held = new Map();
    failing = new Set();
    // jsdom loads no pictures and has no decode().
    HTMLImageElement.prototype.decode = function decode() {
        decodes.push(this.src);
        const file = fileOf(this.src);
        if (held.has(file)) return new Promise((resolve, reject) => held.get(file).push({ resolve, reject: () => reject(new Error('404')) }));
        return failing.has(file) ? Promise.reject(new Error('404')) : Promise.resolve();
    };
});

afterEach(() => {
    scenes.forEach((scene) => scene.destroy());
    jest.useRealTimers();
    delete HTMLImageElement.prototype.decode;
});

describe('where a piece stands', () => {
    test('a mirrored one starts at its right edge once the frame has a size, its shadow does not', async () => {
        let resize;
        window.ResizeObserver = class {
            constructor(callback) { resize = () => callback([{ contentRect: { width: 617, height: 617 } }]); }
            observe() {}
            disconnect() {}
        };
        try {
            const { show, picture } = mount();
            await show({ 'floor-2': MOTH });
            await flush();
            const [left, width] = ['left', 'width'].map((side) => (parseFloat(picture(MOTH).style[side]) / 100) * 617);
            resize();
            const [x, , scaleX] = picture(MOTH).style.transform.match(/-?[\d.]+/g).map(Number);
            expect(x).toBeCloseTo(left + width, 6);
            expect(scaleX * parseFloat(picture(MOTH).style.width)).toBeCloseTo(-width, 6);
            expect(picture(`${MOTH}-shadow`).style.transform).not.toMatch(/scale\(-/);
        } finally {
            delete window.ResizeObserver;
        }
    });

    /** Where a point of a piece's picture lies in the room, in px of a square room. */
    const at = ({ style }, [x, y], [width, height]) => [
        (parseFloat(style.left) + (x / width) * parseFloat(style.width)) * 20.48,
        (parseFloat(style.top) + (y / height) * parseFloat(style.height)) * 20.48
    ];
    const spotOf = (id) => testRoom.spots.find((spot) => spot.id === id);

    test('its foot is on the spot, at its own size', async () => {
        const { show, picture } = mount();
        await show({ 'floor-1': RAVEN });
        await flush();
        const { size, foot } = displayPieces.pieces[RAVEN];
        for (const file of [RAVEN, `${RAVEN}-shadow`]) {
            const [x, y] = at(picture(file), foot, size);
            expect(x).toBeCloseTo(spotOf('floor-1').foot[0], 1);
            expect(y).toBeCloseTo(spotOf('floor-1').foot[1], 1);
            expect(parseFloat(picture(file).style.width) * 20.48).toBeCloseTo(size[0], 1);
            expect(picture(file).style.transform).toBe('');
        }
        expect(picture(RAVEN).src).toMatch(/\/assets\/images\/pieces\/v1\/raven-familiar\.webp$/);
    });

    test('the scale of the spot shrinks it around its foot', async () => {
        const { show, picture } = mount();
        await show({ 'wall-1': CANDLE });
        await flush();
        const { size, foot } = displayPieces.pieces[CANDLE];
        const { style } = picture(CANDLE);
        expect(parseFloat(style.height) * 20.48).toBeCloseTo(size[1] * 0.9, 1);
        const [x, y] = at(picture(CANDLE), foot, size);
        expect([x, y].map(Math.round)).toEqual(spotOf('wall-1').foot);
    });

    test('flip mirrors a picture on the floor around its foot, and leaves the shadow as it falls', async () => {
        const { show, picture } = mount();
        await show({ 'floor-2': MOTH });
        await flush();
        const { size: [width, height], foot: [x, y] } = displayPieces.pieces[MOTH];
        expect(picture(MOTH).style.transform).toBe('scaleX(-1)');
        const shadow = picture(`${MOTH}-shadow`);
        expect(shadow.style.transform).toBe('');
        // Mirrored in its own box, the foot is as far from the right as it was from the left.
        expect(at(picture(MOTH), [width - x, y], [width, height])[0]).toBeCloseTo(spotOf('floor-2').foot[0], 1);
        expect(at(shadow, [x, y], [width, height])[0]).toBeCloseTo(spotOf('floor-2').foot[0], 1);
    });

    test('its effect is drawn at its foot and scale, on the mirrored side in a flipped spot, and goes with it', async () => {
        const { show, all } = mount();
        const notes = () => all('.heart-effect').map((el) => [el.dataset.effect,
            ...el.querySelector('[transform]').getAttribute('transform').match(/-?[\d.]+/g).map(Number)]);
        const { notes: [dx, dy], scale } = displayPieces.pieces[GRAMOPHONE].effect;
        const expected = (id, side) => {
            const [x, y] = spotOf(id).foot;
            return [[GRAMOPHONE, (x + side * dx) * 0.3125, (y + dy) * 0.3125, scale * 0.3125]
                .map((n) => (typeof n === 'number' ? expect.closeTo(n, 2) : n))];
        };
        hold(GRAMOPHONE);
        await show({ 'floor-1': GRAMOPHONE });
        expect(notes()).toEqual([]);                    // no notes without the gramophone
        await release(GRAMOPHONE);
        expect(notes()).toEqual(expected('floor-1', 1));
        await show({ 'floor-2': GRAMOPHONE });
        await flush();
        expect(notes()).toEqual(expected('floor-2', -1));
        await show({ 'floor-2': CAT });
        await flush();
        expect(notes()).toEqual([]);
    });

    test('a spot that shrinks its piece shrinks the effect and its distance from the foot', async () => {
        const spots = testRoom.spots.map((spot) => (spot.id === 'floor-1' ? { ...spot, scale: 0.5 } : spot));
        const { show, all } = mount({ ...testRoom, spots });
        await show({ 'floor-1': GRAMOPHONE });
        await flush();
        const [x, y] = spotOf('floor-1').foot;
        const { notes: [dx, dy], scale } = displayPieces.pieces[GRAMOPHONE].effect;
        const [left, top, size] = all('.heart-effect [transform]')[0].getAttribute('transform').match(/-?[\d.]+/g).map(Number);
        expect(left).toBeCloseTo((x + dx / 2) * 0.3125, 2);
        expect(top).toBeCloseTo((y + dy / 2) * 0.3125, 2);
        expect(size).toBeCloseTo((scale / 2) * 0.3125, 2);
    });

    describe('in a wide room', () => {
        const wideSpot = (id) => wideTestRoom.spots.find((spot) => spot.id === id);
        const px = ({ style }) => ({
            left: parseFloat(style.left) * 27.2, top: parseFloat(style.top) * 15.3,
            width: parseFloat(style.width) * 27.2, height: parseFloat(style.height) * 15.3
        });

        test('a piece in a wide room keeps its shape', async () => {
            const { show, picture } = mount(wideTestRoom);
            await show({ 'floor-1': RAVEN });
            await flush();
            const { size, foot } = displayPieces.pieces[RAVEN];
            const { foot: [x, y], scale } = wideSpot('floor-1');
            for (const file of [RAVEN, `${RAVEN}-shadow`]) {
                const { left, top, width, height } = px(picture(file));
                expect(width / height).toBeCloseTo(size[0] / size[1], 5);
                expect(width).toBeCloseTo(size[0] * scale, 5);
                expect(left + foot[0] * scale).toBeCloseTo(x, 5);
                expect(top + foot[1] * scale).toBeCloseTo(y, 5);
            }
        });

        test('a mirrored wall piece in a wide room hangs on its spot, at a scale other than 1', async () => {
            const { show, picture } = mount(wideTestRoom);
            await show({ 'wall-1': CANDLE });
            await flush();
            const { size: [width], foot } = displayPieces.pieces[CANDLE];
            const { foot: [x, y], scale } = wideSpot('wall-1');
            expect(scale).not.toBe(1);
            // Its shadow lies on the same slanted wall, so it leans the same way.
            for (const file of [CANDLE, `${CANDLE}-shadow`]) {
                expect(picture(file).style.transform).toBe('scaleX(-1)');
                const { left, top } = px(picture(file));
                expect(left + (width - foot[0]) * scale).toBeCloseTo(x, 5);
                expect(top + foot[1] * scale).toBeCloseTo(y, 5);
            }
        });

        test("the notes have the room's units and the spot's scale", async () => {
            const { show, all } = mount(wideTestRoom);
            await show({ 'floor-2': GRAMOPHONE });
            await flush();
            const { foot: [x, y], scale } = wideSpot('floor-2');
            const { notes: [dx, dy], scale: own } = displayPieces.pieces[GRAMOPHONE].effect;
            const [left, top, size] = all('.heart-effect [transform]')[0].getAttribute('transform').match(/-?[\d.]+/g).map(Number);
            expect(left).toBeCloseTo((x - dx * scale) / 4.25, 2); // mirrored
            expect(top).toBeCloseTo((y + dy * scale) / 4.25, 2);
            expect(size).toBeCloseTo((own * scale) / 4.25, 2);
        });
    });

    test.each([
        ['the Heart', heartRoom, 'floor-1', RAVEN, HEART_BOX],
        ['the Cursed Tome', cursedTomeRoom, 'floor-2', CAT, TOME_BOX]
    ])('%s: a piece stands where it always did', async (_name, room, spot, piece, expected) => {
        const { show, picture } = mount(room);
        await show({ [spot]: piece });
        await flush();
        const { left, top, width, height } = picture(piece).style;
        expect([left, top, width, height].map((side) => Number(parseFloat(side).toFixed(4)))).toEqual(expected);
    });

    test.each([
        ['the Heart', heartRoom],
        ['the Cursed Tome', cursedTomeRoom]
    ])('%s: a wall piece and its shadow hang unmirrored, as they always did', async (_name, room) => {
        const { show, picture } = mount(room);
        await show({ 'wall-1': CANDLE });
        await flush();
        expect([CANDLE, `${CANDLE}-shadow`].map((file) => picture(file).style.transform)).toEqual(['', '']);
    });

    test('no notes rise from another piece while the gramophone is on its way', async () => {
        const { show, things, all } = mount();
        await show({ 'floor-1': RAVEN });
        await flush();
        hold(GRAMOPHONE);
        await show({ 'floor-1': GRAMOPHONE });
        await flush();
        expect([things(), all('.heart-effect')]).toEqual([{ 'floor-1': RAVEN }, []]);
        await release(GRAMOPHONE);
        expect(all('.heart-effect')).toHaveLength(1);
    });

    test('the notes are as large as they were in the Heart, and rise from the horn', () => {
        const { notes, scale } = displayPieces.pieces[GRAMOPHONE].effect;
        expect(scale * 0.3125).toBeCloseTo(0.42, 2);
        const { foot, size } = displayPieces.pieces[GRAMOPHONE];
        expect(notes[0] + foot[0]).toBeGreaterThanOrEqual(0);
        expect(notes[1] + foot[1]).toBeLessThan(size[1] / 4); // from the horn
    });
});

describe('paint order', () => {
    /** Every object and piece by name, back to front; pieces as spot:file. */
    const order = (all) => all('.heart-object').map(({ dataset }) => (dataset.spot ? `${dataset.spot}:${dataset.piece}` : dataset.object));

    test('a piece in front is painted over the one behind, and a spot follows its place in the data', async () => {
        const { show, all } = mount();
        await show({ 'floor-1': RAVEN, 'floor-2': MOTH, 'floor-3': CAT, 'wall-1': CANDLE });
        await flush();
        const isShadow = (name) => name.endsWith('-shadow');
        expect(order(all).filter((name) => !isShadow(name))).toEqual([
            `wall-1:${CANDLE}`, `floor-2:${MOTH}`, 'reader', 'skin-brown', 'skin-tan', 'candle', 'candle-floor', 'raven',
            `floor-1:${RAVEN}`, `floor-3:${CAT}`
        ]);
        // No shadow may fall on another thing.
        expect(order(all).slice(0, 6).every(isShadow)).toBe(true);
        expect(order(all).slice(0, 6)).toEqual([`wall-1:${CANDLE}-shadow`, `floor-2:${MOTH}-shadow`, 'reader-shadow',
            'raven-shadow', `floor-1:${RAVEN}-shadow`, `floor-3:${CAT}-shadow`]);
    });

    test('a spot may lie behind an object and another in front of it: floor-2, armchair, floor-3', async () => {
        const between = ['floor-2', 'reader', 'floor-3', 'floor-1'];
        const room = { ...testRoom, objects: [
            ...between.map((id) => testRoom.objects.find((object) => object.id === id)),
            ...testRoom.objects.filter(({ id }) => !between.includes(id))
        ] };
        const { show, all } = mount(room);
        await show({ 'floor-3': CAT, 'floor-2': MOTH, 'floor-1': RAVEN });
        await flush();
        expect(order(all).filter((name) => !name.endsWith('-shadow')).slice(0, 4))
            .toEqual([`floor-2:${MOTH}`, 'reader', `floor-3:${CAT}`, `floor-1:${RAVEN}`]);
    });

    test('a spot that no object paints draws nothing', async () => {
        const { show, all } = mount({ ...testRoom, objects: testRoom.objects.filter(({ id }) => id !== 'floor-1') });
        await show({ 'floor-1': RAVEN });
        await flush();
        expect(all('.heart-piece')).toEqual([]);
        expect(decodes.some((src) => src.includes('/pieces/'))).toBe(false);
    });
});

describe('changing what stands in a spot', () => {
    test('without picks nothing is asked for; a pick asks for its own two files', async () => {
        const { show, standing } = mount();
        await show();
        expect(decodes.some((src) => src.includes('/pieces/'))).toBe(false);
        await show({ 'floor-1': RAVEN });
        await flush();
        expect(decodes.filter((src) => src.includes('/pieces/')).map(fileOf).sort()).toEqual([RAVEN, `${RAVEN}-shadow`]);
        expect(standing()).toEqual([['floor-1', `${RAVEN}-shadow`], ['floor-1', RAVEN]]);
        await show({ 'floor-1': RAVEN });
        expect([asked(RAVEN), asked(`${RAVEN}-shadow`)]).toEqual([1, 1]);
    });

    test('the old piece stays until the new one has loaded, and is then gone', async () => {
        const { show, standing, all } = mount();
        await show({ 'floor-1': RAVEN });
        await flush();
        hold(CAT);
        await show({ 'floor-1': CAT });
        await flush();
        expect(standing()).toEqual([['floor-1', `${RAVEN}-shadow`], ['floor-1', RAVEN]]);
        await release(CAT);
        expect(standing()).toEqual([['floor-1', `${CAT}-shadow`], ['floor-1', CAT]]);
        expect(all('.heart-piece')).toHaveLength(2); // one pair for each spot
    });

    test.each([
        [[CAT, RAVEN, MOTH]], [[CAT, MOTH, RAVEN]], [[RAVEN, CAT, MOTH]],
        [[RAVEN, MOTH, CAT]], [[MOTH, CAT, RAVEN]], [[MOTH, RAVEN, CAT]]
    ])('the last of three quick choices wins whatever order they load in: %s', async (order) => {
        const { show, things, all } = mount();
        const seen = new Set();
        await show({ 'floor-1': GRAMOPHONE });
        await flush();
        hold(CAT, RAVEN, MOTH);
        for (const id of [CAT, RAVEN, MOTH]) await show({ 'floor-1': id });
        for (const id of order) {
            await release(id);
            Object.values(things()).forEach((piece) => seen.add(piece));
            expect(all('.heart-piece.on').length).toBeLessThanOrEqual(2);
        }
        expect([...seen]).toEqual(order[0] === MOTH ? [MOTH] : [GRAMOPHONE, MOTH]); // the others never showed
        expect(things()).toEqual({ 'floor-1': MOTH });
    });

    test('back to a choice still on its way shows it when it arrives, asked for once', async () => {
        const { show, things } = mount();
        hold(CAT);
        await show({ 'floor-1': CAT });
        await show({ 'floor-1': RAVEN });
        await flush();
        await show({ 'floor-1': CAT });
        expect(things()).toEqual({ 'floor-1': RAVEN });
        await release(CAT);
        expect(things()).toEqual({ 'floor-1': CAT });
        expect(asked(CAT)).toBe(1);
    });

    test('an emptied spot empties at once, also while a new piece is on its way', async () => {
        const { show, standing } = mount();
        await show({ 'floor-1': RAVEN });
        await flush();
        hold(CAT);
        await show({ 'floor-1': CAT });
        void show({});
        expect(standing()).toEqual([]);
        await release(CAT);
        expect(standing()).toEqual([]);
        // Nor does the piece from before come back while the next one loads.
        hold(MOTH);
        await show({ 'floor-1': MOTH });
        await flush();
        expect(standing()).toEqual([]);
    });

    test('a piece that failed leaves the spot empty, shows nothing broken, and the next show() tries again', async () => {
        const { show, things, picture } = mount();
        await show({ 'floor-1': RAVEN });
        await flush();
        failing.add(CAT);
        await show({ 'floor-1': CAT });
        await flush();
        expect(things()).toEqual({});
        expect(picture(CAT)).toBeNull();
        failing.clear();
        await show({ 'floor-1': CAT });
        await flush();
        expect(asked(CAT)).toBe(2);
        expect(things()).toEqual({ 'floor-1': CAT });
        expect(picture(CAT).style.visibility).toBe('');
    });

    test('a missing shadow does not hide its piece; a shadow alone never shows', async () => {
        const { show, standing } = mount();
        failing.add(`${CAT}-shadow`).add(RAVEN);
        await show({ 'floor-1': CAT, 'floor-2': RAVEN });
        await flush();
        expect(standing()).toEqual([['floor-1', CAT]]);
    });

    test('a piece that has not answered after 8 s counts as failed, and still shows if it does arrive', async () => {
        const { show, things } = mount();
        await show({ 'floor-1': RAVEN });
        await flush();
        jest.useFakeTimers();
        hold(CAT);
        await show({ 'floor-1': CAT });
        await flush();
        jest.advanceTimersByTime(7999);
        expect(things()).toEqual({ 'floor-1': RAVEN });
        jest.advanceTimersByTime(1);
        expect(things()).toEqual({});
        await show({ 'floor-1': CAT });
        expect(asked(CAT)).toBe(1);
        await release(CAT);
        expect(things()).toEqual({ 'floor-1': CAT });
    });
});

describe('a thing stands in one place', () => {
    test('moving a piece never shows it twice', async () => {
        const { show, things } = mount();
        await show({ 'floor-1': RAVEN });
        await flush();
        hold(RAVEN); // the other spot has a picture of its own
        await show({ 'floor-3': RAVEN });
        await flush();
        expect(things()).toEqual({});
        await release(RAVEN);
        expect(things()).toEqual({ 'floor-3': RAVEN });
    });

    test('nor when two things change places and one is slow', async () => {
        const { show, things } = mount();
        await show({ 'floor-1': RAVEN, 'floor-3': CAT });
        await flush();
        hold(CAT);
        await show({ 'floor-1': CAT, 'floor-3': RAVEN });
        await flush();
        expect(things()).toEqual({ 'floor-3': RAVEN });
        await release(CAT);
        expect(things()).toEqual({ 'floor-1': CAT, 'floor-3': RAVEN });
    });

    test('nor when it goes to its own place while its old spot waits for another', async () => {
        const { show, things, objectsOn } = mount();
        const repaired = [SEAL];
        await show({ 'floor-1': RAVEN }, { repaired });
        await flush();
        expect([things(), objectsOn()]).toEqual([{ 'floor-1': RAVEN }, []]);
        hold(CAT);
        await show({ 'own-raven': RAVEN, 'floor-1': CAT }, { repaired });
        await flush();
        expect([things(), objectsOn()]).toEqual([{}, ['raven-shadow', 'raven']]);
        await release(CAT);
        expect(things()).toEqual({ 'floor-1': CAT });
    });
});

describe("a room's own place", () => {
    test("draws the room's object and no piece; elsewhere the piece and no object; nowhere neither", async () => {
        const { show, things, objectsOn } = mount();
        const save = { repaired: [SEAL], itemNames: ['Raven Familiar'] }; // equipped all along
        await show({ 'own-raven': RAVEN }, save);
        await flush();
        expect([things(), objectsOn()]).toEqual([{}, ['raven-shadow', 'raven']]);
        expect(decodes.some((src) => src.includes('/pieces/'))).toBe(false);
        await show({ 'floor-1': RAVEN }, save);
        await flush();
        expect([things(), objectsOn()]).toEqual([{ 'floor-1': RAVEN }, []]);
        await show({}, save);
        expect([things(), objectsOn()]).toEqual([{}, []]);
    });

    test('has no piece, even if the paint order lists the place', async () => {
        const { show, all, objectsOn } = mount({ ...testRoom, objects: [...testRoom.objects, { id: 'own-raven', spot: true }] });
        await show({ 'own-raven': RAVEN }, { repaired: [SEAL] });
        await flush();
        expect([all('.heart-piece'), objectsOn()]).toEqual([[], ['raven-shadow', 'raven']]);
    });

    test("the Heart's two cats still stand in for each other on their place", async () => {
        const ownCat = { id: 'own-cat', kind: 'floor', name: 'On the blanket', foot: [900, 1100], scale: 1, flip: false,
            free: [80, 50], only: [CAT], object: 'cat' };
        const { show, objectsOn } = mount({ ...heartRoom, spots: [...heartRoom.spots.filter(({ object }) => !object), ownCat] });
        const save = { repaired: ['create-cozy-nooks'] };
        failing.add('cat');
        await show({ 'own-cat': CAT }, { ...save, reader: 'reading' });
        await flush();
        expect(objectsOn()).toContain('cat-awake');
        await show({}, { ...save, reader: 'reading' });
        expect(objectsOn().filter((id) => id.startsWith('cat'))).toEqual([]);
    });
});

describe('the room does not wait for its pieces', () => {
    test('a piece never delays show() nor marks the frame, and does not count in hasLoaded()', async () => {
        const { show, scene, frame, things } = mount();
        hold(CAT);
        failing.add(MOTH);
        await show({ 'floor-1': CAT, 'floor-3': MOTH }); // resolves
        await flush();
        expect(frame.classList.contains('heart-frame--no-art')).toBe(false);
        expect(frame.dataset.theme).toBe('dark');
        expect(scene.hasLoaded(['ruined'])).toBe(true);
        await refuse(CAT);
        expect(frame.classList.contains('heart-frame--no-art')).toBe(false);
        expect(things()).toEqual({});
    });

    test('a theme changed while a piece loads: it appears in the new one, asked for once', async () => {
        const { show, frame, things } = mount({ ...testRoom, themes: ['dark', 'light'] });
        hold(CAT);
        await show({ 'floor-1': CAT });
        await show({ 'floor-1': CAT }, { theme: 'light' });
        await release(CAT);
        expect([frame.dataset.theme, things()]).toEqual(['light', { 'floor-1': CAT }]);
        expect(asked(CAT)).toBe(1);
    });

    test('a piece that arrives after destroy() is left alone, and no timer is left', async () => {
        jest.useFakeTimers();
        const { show, scene, frame } = mount();
        hold(CAT);
        void show({ 'floor-1': CAT });
        await flush();
        scene.destroy();
        expect(jest.getTimerCount()).toBe(0);
        await release(CAT);
        expect(frame.innerHTML).toBe('');
    });

    test('the light theme warms pieces as it does objects', async () => {
        const { show, frame, picture } = mount({ ...testRoom, themes: ['dark', 'light'] });
        await show({ 'floor-1': CAT }, { theme: 'light' });
        await flush();
        expect(frame.querySelector('.heart-cam.sunny')).not.toBeNull();
        expect(picture(CAT).matches('.sunny .heart-object')).toBe(true); // the rule in heart-room.css
    });
});

describe('the marked spot', () => {
    const marks = (all) => all('.heart-spot-mark').map(({ dataset }) => [dataset.spot, dataset.kind]);

    test('a ring on the floor, a frame on the wall, one at a time', async () => {
        const { show, all } = mount();
        await show();
        expect(marks(all)).toEqual([]);
        await show({}, { markedSpot: 'floor-1' });
        expect(marks(all)).toEqual([['floor-1', 'floor']]);
        const [ring] = all('.heart-spot-mark ellipse');
        expect(Number(ring.getAttribute('cx'))).toBeCloseTo(1264 * 0.3125, 2);
        expect(Number(ring.getAttribute('cy'))).toBeCloseTo(1518 * 0.3125, 2);
        expect(Number(ring.getAttribute('rx')) * 2).toBeCloseTo(208 * 0.3125, 2); // as wide as the spot is free
        await show({}, { markedSpot: 'wall-1' });
        expect(marks(all)).toEqual([['wall-1', 'wall']]);
        const [frame] = all('.heart-spot-mark rect');
        const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((name) => Number(frame.getAttribute(name)));
        expect([x + width / 2, y + height / 2].map((n) => Math.round(n / 0.3125))).toEqual([366, 717]);
        expect([width, height].map((n) => Math.round(n / 0.3125))).toEqual([201, 297]);
        await show();
        expect(marks(all)).toEqual([]);
    });

    test("is hidden from screen readers and lets clicks through; an own place has one too, an unknown spot none", async () => {
        const { show, all } = mount();
        await show({}, { markedSpot: 'own-raven' });
        const [mark] = all('.heart-spot-mark');
        expect(marks(all)).toEqual([['own-raven', 'floor']]);
        expect([mark.getAttribute('aria-hidden'), mark.getAttribute('pointer-events')]).toEqual(['true', 'none']);
        await show({}, { markedSpot: 'floor-1' });
        await show({}, { markedSpot: 'floor-9' });
        expect(marks(all)).toEqual([]);
    });

    test('lies over the lights and under the outlines with their pins', async () => {
        const { show, all } = mount();
        await show({ 'floor-1': GRAMOPHONE }, { markedSpot: 'floor-1' });
        await flush();
        const [mark] = all('.heart-spot-mark');
        const isBelow = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        expect(all('.heart-outline')).toHaveLength(3);
        all('.heart-outline').forEach((outline) => expect(isBelow(mark, outline)).toBe(true));
        all('.heart-effect').forEach((effect) => expect(isBelow(effect, mark)).toBe(true));
    });

    test('a redraw of the same spot leaves it in place', async () => {
        const { show, all } = mount();
        await show({}, { markedSpot: 'floor-1' });
        const [mark] = all('.heart-spot-mark');
        await show({ 'floor-1': CAT }, { markedSpot: 'floor-1' });
        expect(all('.heart-spot-mark')).toHaveLength(1);
        expect(all('.heart-spot-mark')[0]).toBe(mark);
    });
});
