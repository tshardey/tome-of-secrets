/**
 * @jest-environment jsdom
 *
 * The Hall of Whispers, room 1: its real data file, what is for sale in it, and what a save holds of
 * it. What any room does is tested with the made-up room, also a wide one (roomSceneAnyRoom.test.js,
 * roomControllerAnyRoom.test.js); its three projects in hallOfWhispersProjects.test.js. Places and
 * sizes are read from the data, so that new art needs no change here.
 */
import fs from 'fs';
import path from 'path';
import {
    atmosphericBuffs, cursedTomeRoom, displayPieces, hallOfWhispersRoom as room, heartRoom
} from '../assets/js/character-sheet/data.js';
import { SCHEMA_VERSION, resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';
import { characterState, loadState, saveState } from '../assets/js/character-sheet/state.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { ORIGINAL } from '../assets/js/config/decorConfig.js';
import { getRoom, projectsOfRoom, roomOfSection } from '../assets/js/restoration/rooms.js';
import { roomShape } from '../assets/js/restoration/roomShape.js';
import { groupsOf, lookOf } from '../assets/js/services/decorRules.js';
import { availableThings } from '../assets/js/services/placeRules.js';
import { createRoomViewModel, layersAddedBy, visibleLayers } from '../assets/js/viewModels/roomViewModel.js';

const [CLEAN, REPAIR, FUSE] = ['declutter-hall-of-whispers', 'repair-hall-of-whispers', 'fuse-shattered-glass'];
const [WALLS, MIRRORS, BENCHES] = ['whispers-walls', 'whispers-mirrors', 'whispers-benches'];
const [THORNS, MOONS, STONE, IRON] = ['mirrors-thorns', 'mirrors-moons', 'benches-stone', 'benches-iron'];
const FURNISHINGS = ['doors', 'statues', 'benches'];
const names = (list) => [...list].sort();

/** From the plan's table, "The eight mixes": what shows beside the ruined hall. */
const MIXES = [
    [[], ['clutter']],
    [[CLEAN], ['shell']],
    [[REPAIR], [...FURNISHINGS, 'clutter']],
    [[FUSE], ['mirrors', 'clutter', 'glow']],
    [[CLEAN, REPAIR], ['shell', ...FURNISHINGS]],
    [[CLEAN, FUSE], ['shell', 'mirrors', 'glow']],
    [[REPAIR, FUSE], [...FURNISHINGS, 'mirrors', 'clutter', 'glow', 'glow-altar']],
    [[CLEAN, REPAIR, FUSE], ['shell', ...FURNISHINGS, 'mirrors', 'glow', 'glow-altar']]
];

const shape = roomShape(room);
/** [left, top, right, bottom] in the room's px, from a box in percent. */
const boxInPx = ([left, top, width, height]) => [
    (left * shape.width) / 100, (top * shape.height) / 100, ((left + width) * shape.width) / 100, ((top + height) * shape.height) / 100
];
const inView = (corners) => corners.map((px) => px * shape.unit);
const cornersOf = (outline) => outline.split(' ').map((corner) => corner.split(',').map(Number));
const spotsOf = (kind) => room.spots.filter((spot) => spot.kind === kind);
const piecesOf = (kind) => Object.entries(displayPieces.pieces).filter(([, piece]) => piece.kind === kind);

/** The free space of a spot, in the room's px: a wall spot's foot is its middle. */
const freeOf = ({ kind, foot: [x, y], free: [width, height] }) => {
    const top = kind === 'wall' ? y - height / 2 : y - height;
    return [x - width / 2, top, x + width / 2, top + height];
};
/** Whether a camera shows the whole of a box in the room's px. */
const isInSight = (camera, box) => {
    const [x, y, zoom] = room.cameras[camera];
    const [halfWidth, halfHeight] = [shape.viewWidth / zoom / 2, shape.viewHeight / zoom / 2];
    const [left, top, right, bottom] = inView(box);
    return left >= x - halfWidth && right <= x + halfWidth && top >= y - halfHeight && bottom <= y + halfHeight;
};
const spotOf = (id) => room.spots.find((spot) => spot.id === id);

const view = (done, more = {}) => createRoomViewModel(room, {
    completed: done, shown: done, blueprints: 0, activeQuests: [], itemNames: [], theme: 'dark', ...more
});

test('is registered under its key and section, with the three projects of room 1', () => {
    expect(getRoom('1')).toBe(room);
    expect(roomOfSection('hall-of-whispers')).toBe(room);
    expect(names(Object.keys(room.projects))).toEqual(names(projectsOfRoom('1').map(({ id }) => id)));
    expect([shape.viewWidth, shape.viewHeight]).toEqual([640, 360]);
});

test("its page has the room's own name for a title", () => {
    const page = fs.readFileSync(path.join(__dirname, '../_includes/character-sheet/tabs/hall-of-whispers.html'), 'utf8');
    expect(page).toContain(` section="${room.section}" `);
    expect(page.match(/ title="\W*([^"]+)"/)[1]).toBe(room.name); // after a picture character
});

describe('the pictures', () => {
    /** The exported files, without .webp: what is uploaded to the room's folder. A new picture is one more name. */
    const FILES = [
        'dark-ruined', 'dark-shell', 'dark-doors', 'dark-statues', 'dark-benches', 'dark-mirrors',
        'dark-mirrors-thorns', 'dark-mirrors-thorns-wall', 'dark-mirrors-moons', 'dark-mirrors-moons-wall',
        'dark-benches-stone', 'dark-benches-iron', 'dark-clutter', 'dark-glow', 'dark-glow-altar',
        'stone-walls', 'stone-shell', 'stone-shell-ruined',
        'stone-mirrors-thorns-wall', 'stone-mirrors-thorns-wall-ruined', 'stone-mirrors-moons-wall', 'stone-mirrors-moons-wall-ruined',
        'reader', 'reader-shadow', 'skin-deep', 'skin-umber', 'skin-brown', 'skin-tan', 'skin-honey', 'skin-fair',
        'brazier', 'brazier-shadow', 'candle', 'candle-shadow', 'tea', 'tea-shadow', 'nature', 'nature-shadow'
    ];

    test('the room asks for exactly the exported files', () => {
        const layers = room.themes.flatMap((theme) => [...room.stack, ...room.over].map((layer) => `${theme}-${layer}`));
        const masks = Object.values(room.tints).flatMap(({ always, maskPrefix, pieces }) =>
            [always, ...pieces.flatMap((piece) => [`${maskPrefix}${piece}`, `${maskPrefix}${piece}-ruined`])]);
        const figures = Object.keys(room.figures).map((name) => room.sameFile[name] ?? name);
        expect(names(new Set([...layers, ...masks, ...figures]))).toEqual(names(FILES));
    });

    test.each(Object.entries(room.sameFile))('%s is as large as %s, whose file it shows', (name, file) => {
        expect(room.figures[name].slice(2)).toEqual(room.figures[file].slice(2));
    });
});

describe('the eight mixes', () => {
    test.each(MIXES)('%j show exactly the layers in the plan\'s table, in either order', (repairs, extra) => {
        for (const ids of [repairs, [...repairs].reverse()]) {
            expect(names(visibleLayers(room, ids))).toEqual(names(['ruined', ...extra]));
        }
    });

    test.each([
        [{ [MIRRORS]: 'whispers-mirrors-thorns', [BENCHES]: 'whispers-benches-stone' }, [THORNS, `${THORNS}-wall`], STONE],
        [{ [MIRRORS]: 'whispers-mirrors-moons', [BENCHES]: 'whispers-benches-iron' }, [MOONS, `${MOONS}-wall`], IRON]
    ])('bought mirrors show only after Fuse, bought benches only after Repair: %j', (choices, mirrors, bench) => {
        for (const [repairs, extra] of MIXES) {
            const bought = [...(repairs.includes(FUSE) ? mirrors : []), ...(repairs.includes(REPAIR) ? [bench] : [])];
            expect(names(visibleLayers(room, repairs, choices))).toEqual(names(['ruined', ...extra, ...bought]));
        }
    });

    test('lie over each other as in the plan\'s table: what is bought over what it replaces, the light over everything', () => {
        const bottomToTop = [
            'ruined', 'shell', ...FURNISHINGS, 'mirrors',
            THORNS, MOONS, STONE, IRON, 'clutter', 'glow', 'glow-altar'
        ];
        const painted = [...room.stack, ...room.over].filter((layer) => !layer.endsWith('-wall')); // these have their own test
        expect(painted).toEqual(bottomToTop);
    });

    test('a bought frame lies over the wall color, and the wall painted beside it under the color', () => {
        for (const frame of [THORNS, MOONS]) {
            expect(room.over).toContain(frame);
            expect(room.stack.indexOf(`${frame}-wall`)).toBeGreaterThan(room.stack.indexOf('mirrors'));
            expect(room.tints[WALLS].pieces).toContain(`${frame}-wall`);
        }
    });

    test('Repair brings the furnishings, and the altar\'s light comes with the later of Repair and Fuse', () => {
        expect(names(layersAddedBy(room, REPAIR, []))).toEqual(names(FURNISHINGS));
        expect(names(layersAddedBy(room, REPAIR, [FUSE]))).toEqual(names([...FURNISHINGS, 'glow-altar']));
        expect(names(layersAddedBy(room, FUSE, [REPAIR]))).toEqual(names(['mirrors', 'glow', 'glow-altar']));
    });
});

describe('the reader', () => {
    const [CANDLE, CUP] = ['the-candlight-study', 'the-herbalists-nook'];

    test('has a seat in all eight mixes: the left bench, broken, mended or bought', () => {
        const [left, , right, bottom] = boxInPx(room.figures.reader);
        const seats = ['benches', STONE, IRON].map((layer) => boxInPx(room.layers[layer]));
        for (const [benchLeft, benchTop, benchRight, benchBottom] of seats) {
            expect(left).toBeGreaterThan(benchLeft);
            expect(right).toBeLessThan((benchLeft + benchRight) / 2);
            expect(bottom).toBeGreaterThan(benchTop); // the feet reach the floor in front of the bench
            expect(bottom).toBeLessThanOrEqual(benchBottom);
        }
        for (const [repairs] of MIXES) {
            const { objects } = view(repairs, { reader: 'reading', skinTone: 'tan', atmospheres: [CANDLE, CUP] });
            const beside = repairs.includes(REPAIR) ? ['candle', 'tea'] : ['candle-floor', 'tea-floor'];
            expect(names(objects)).toEqual(names(['reader', 'skin-tan', ...beside]));
        }
    });

    test('has candle and cup on the bench beside them once it is mended, and on the floor before', () => {
        const [readerLeft, , readerRight, readerBottom] = boxInPx(room.figures.reader);
        for (const id of ['candle', 'tea']) {
            const [left, , right, bottom] = boxInPx(room.figures[id]);
            const [, floorTop, floorRight, floorBottom] = boxInPx(room.figures[`${id}-floor`]);
            expect((left + right) / 2).toBeGreaterThan(readerRight); // the boxes have empty edges
            expect(bottom).toBeLessThan(readerBottom); // the seat is higher than the floor
            expect(floorBottom).toBeGreaterThan(bottom);
            expect(floorTop).toBeGreaterThan(boxInPx(room.layers.benches)[1]);
            expect(floorRight).toBeLessThan(readerLeft + (readerRight - readerLeft) / 2);
        }
    });
});

test('each skin tone is painted over the reader', () => {
    const order = room.objects.map(({ id }) => id);
    const tones = room.objects.filter(({ skin }) => skin);
    expect(tones).toHaveLength(6);
    for (const { id } of tones) expect([id, order.indexOf(id) > order.indexOf('reader')]).toEqual([id, true]);
});

describe('the fixed atmospheres', () => {
    test.each([
        ['the-cozy-hearth', 'brazier', 'brazier'],
        ['the-candlight-study', 'candle', 'candle-floor'],
        ['the-herbalists-nook', 'tea', 'tea-floor'],
        ['the-soaking-in-nature', 'nature', 'nature']
    ])('%s brings its own thing: %s, and before Repair %s', (buff, after, before) => {
        const shown = (done) => view(done, { reader: 'reading', skinTone: 'tan', atmospheres: [buff] }).objects;
        expect(names(shown([REPAIR]))).toEqual(names(['reader', 'skin-tan', after]));
        expect(names(shown([]))).toEqual(names(['reader', 'skin-tan', before]));
    });

    test('fire burns and steam rises at the top of the thing it belongs to', () => {
        const places = ['brazier', 'candle', 'candle-floor'].map((id) => [id, room.effects[id]?.embers?.[0]]);
        places.push(...['tea', 'tea-floor'].map((id) => [id, room.effects[id]?.steam]));
        for (const [id, at] of places) {
            expect([id, at]).toEqual([id, expect.any(Array)]);
            const [left, top, right, bottom] = inView(boxInPx(room.figures[id]));
            expect([id, Math.abs(at[0] - (left + right) / 2) < (right - left) / 6]).toEqual([id, true]); // over its middle
            expect([id, at[1] >= top && at[1] <= (top + bottom) / 2]).toEqual([id, true]);
        }
    });
});

test('every fixed atmosphere keeps to its place, and the hall offers the others for its spots', () => {
    const buffs = Object.values(atmosphericBuffs).map(({ id }) => id);
    const offered = availableThings(room, { activeBuffs: buffs }).filter(({ hasPicture }) => hasPicture).map(({ id }) => id);
    expect(names(offered)).toEqual(['the-excavation', 'the-soundscape-spire', 'the-wanderers-path']);
});

describe('cameras and outlines', () => {
    test.each(Object.entries(room.cameras))('camera %s stays inside the room', (_name, [x, y, zoom]) => {
        const [halfWidth, halfHeight] = [shape.viewWidth / zoom / 2, shape.viewHeight / zoom / 2];
        expect(x - halfWidth).toBeGreaterThanOrEqual(0);
        expect(y - halfHeight).toBeGreaterThanOrEqual(0);
        expect(x + halfWidth).toBeLessThanOrEqual(shape.viewWidth);
        expect(y + halfHeight).toBeLessThanOrEqual(shape.viewHeight);
    });

    test("every spot is chosen through a camera that shows all of its free space", () => {
        for (const spot of room.spots) expect([spot.id, isInSight(spot.camera, freeOf(spot))]).toEqual([spot.id, true]);
    });

    test('the altar, each end of the hall, each end wall and each end of the benches has a camera of its own', () => {
        const together = Object.values(Object.groupBy(room.spots, ({ camera }) => camera)).map((spots) => names(spots.map(({ id }) => id)).join());
        expect(names(together)).toEqual([
            'altar', 'bench-1', 'bench-2,bench-3', 'bench-4', 'floor-1,floor-3', 'floor-2,floor-4', 'wall-1,wall-2', 'wall-3,wall-4'
        ]);
        const [middle] = room.cameras.room;
        for (const { id, foot: [x], camera } of room.spots) {
            const isAtAnEnd = !['altar', 'bench-2', 'bench-3'].includes(id);
            expect([id, Math.sign(room.cameras[camera][0] - middle)]).toEqual([id, isAtAnEnd ? Math.sign(x * shape.unit - middle) : 0]);
        }
    });

    test('a sprint looks at the left bench: the reader, the fire and the altar, but not the right bench\'s end or the end walls', () => {
        for (const figure of ['reader', 'candle', 'tea', 'candle-floor', 'tea-floor']) {
            expect([figure, isInSight(room.readingCamera, boxInPx(room.figures[figure]))]).toEqual([figure, true]);
        }
        const [x, y, rx, ry] = room.effects.brazier.embers[0];
        const fire = [x - rx, y - ry, x + rx, y + ry].map((units) => units / shape.unit);
        for (const box of [fire, freeOf(spotOf('altar'))]) expect(isInSight(room.readingCamera, box)).toBe(true);
        for (const spot of [spotOf('bench-4'), ...spotsOf('wall')]) {
            expect([spot.id, isInSight(room.readingCamera, freeOf(spot))]).toEqual([spot.id, false]);
        }
    });

    test('Fuse and the mirrors for sale are seen at one camera, close and whole; the benches for sale at theirs', () => {
        const [, mirrors, benches] = groupsOf('1');
        expect(room.projects[FUSE].camera).toBe(mirrors.camera);
        for (const [camera, layers] of [[mirrors.camera, ['mirrors', THORNS, MOONS]], [benches.camera, [STONE, IRON]]]) {
            for (const layer of layers) expect([layer, isInSight(camera, boxInPx(room.layers[layer]))]).toEqual([layer, true]);
            expect(room.cameras[camera][2]).toBeGreaterThan(room.cameras[room.projects[REPAIR].camera][2]); // that one shows both ends
        }
    });

    test('no outline is smaller than 44 px at 320 px width', () => {
        const pictureWidth = 320 - 58; // --heart-frame-size on a phone, in heart-room.css
        for (const { outline } of Object.values(room.projects)) {
            for (const axis of [0, 1]) {
                const along = cornersOf(outline).map((corner) => corner[axis]);
                const px = ((Math.max(...along) - Math.min(...along)) * pictureWidth) / shape.viewWidth;
                expect(px).toBeGreaterThanOrEqual(44);
            }
        }
    });

    test("a pin lies in its own project's outline and in no other", () => {
        const isInside = ([x, y], corners) => corners.reduce((inside, [x1, y1], i) => {
            const [x2, y2] = corners[(i + 1) % corners.length];
            return (y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !inside : inside;
        }, false);
        for (const [id, { pin }] of Object.entries(room.projects)) {
            const hit = Object.keys(room.projects).filter((other) => isInside(pin, cornersOf(room.projects[other].outline)));
            expect(hit).toEqual([id]);
        }
    });

    test('no pin covers another pin, a spot, the reader or a thing of an atmosphere', () => {
        const radius = 14; // createPin() in RoomScene.js, with its edge
        const pins = Object.entries(room.projects).map(([id, { pin: [x, y] }]) => [id, x, y]);
        const things = room.spots.map((spot) => [spot.id, ...inView(freeOf(spot))]);
        // The roses are one picture across the whole hall: its box says nothing about where they are.
        const drawn = room.objects.flatMap(({ files = [] }) => files).filter((name) => !name.startsWith('nature'));
        things.push(...drawn.map((name) => [name, ...inView(boxInPx(room.figures[name]))]));
        const covered = pins.flatMap(([pin, x, y], i) => [
            ...pins.slice(i + 1).filter(([, x2, y2]) => Math.hypot(x - x2, y - y2) < 2 * radius),
            ...things.filter(([, left, top, right, bottom]) => (
                Math.hypot(Math.max(left - x, x - right, 0), Math.max(top - y, y - bottom, 0)) < radius
            ))
        ].map(([other]) => `${pin} on ${other}`));
        expect(covered).toEqual([]);
    });
});

describe('the spots', () => {
    /** Where a piece's picture lies, as RoomScene's createPiece() places it. */
    const pictureOf = ({ size: [width, height], foot: [footX, footY] }, { foot: [x, y], scale, flip }) => {
        const [left, top] = [x - (flip ? width - footX : footX) * scale, y - footY * scale];
        return [left, top, left + width * scale, top + height * scale];
    };

    test('are nine on the floor and four on the wall', () => {
        expect([spotsOf('floor').length, spotsOf('wall').length]).toEqual([9, 4]);
        expect(new Set(room.spots.map(({ name }) => name)).size).toBe(13);
    });

    test('are named after where they are', () => {
        const middle = shape.width / 2;
        const fromMiddle = ({ foot: [x] }) => Math.abs(x - middle);
        const called = (...words) => {
            const found = room.spots.filter(({ name }) => words.every((word) => name.toLowerCase().includes(word)));
            expect([words, found.length]).toEqual([words, 1]);
            return found[0];
        };
        for (const [side, sign] of [['left', -1], ['right', 1]]) {
            const [outside, byCorner] = [called(`${side} wall`, 'outside'), called(`${side} wall`, 'by the corner')];
            const [outer, inner] = [called(`${side} bench`, 'outer end'), called(`${side} bench`, 'inner end')];
            const [door, corner] = [called(`by the ${side} door`), called(`in the ${side} corner`)];
            for (const { id, foot: [x] } of [outside, byCorner, outer, inner, door, corner]) expect([id, Math.sign(x - middle)]).toEqual([id, sign]);
            expect([outside.kind, byCorner.kind]).toEqual(['wall', 'wall']);
            expect(fromMiddle(outside)).toBeGreaterThan(fromMiddle(byCorner)); // the corner with the back wall
            expect(fromMiddle(outer)).toBeGreaterThan(fromMiddle(inner));
            expect(corner.foot[1]).toBeGreaterThan(door.foot[1]); // nearer to the player
        }
        expect(called('altar').id).toBe('altar');
    });

    test('the pieces with their scale lie inside the room at every spot', () => {
        for (const spot of room.spots) {
            const outside = piecesOf(spot.kind).filter(([, piece]) => {
                const [left, top, right, bottom] = pictureOf(piece, spot);
                return left < 0 || top < 0 || right > shape.width || bottom > shape.height;
            });
            expect([spot.id, outside.map(([id]) => id)]).toEqual([spot.id, []]);
        }
    });

    test('every wall piece fits the free space of all four wall spots', () => {
        expect(piecesOf('wall').length).toBeGreaterThanOrEqual(10);
        for (const { id: spotId, free, scale } of spotsOf('wall')) {
            for (const [id, { size, foot }] of piecesOf('wall')) {
                // The foot is the middle of what is seen; the rest of the picture is its shadow.
                const fits = [0, 1].every((axis) => 2 * Math.min(foot[axis], size[axis] - foot[axis]) * scale <= free[axis]);
                expect([spotId, id, fits]).toEqual([spotId, id, true]);
            }
        }
    });

    test('wall-3 and wall-4 are mirrored, wall-1 and wall-2 are not', () => {
        expect(spotsOf('wall').map(({ id, flip }) => [id, flip])).toEqual([['wall-1', false], ['wall-2', false], ['wall-3', true], ['wall-4', true]]);
    });

    test('no light, steam or note reaches what stands in them', () => {
        expect(room.glows).toEqual({});
        for (const { id, kind, foot: [x, y], free: [width, height] } of room.spots) {
            const middle = kind === 'wall' ? y : y - height / 2;
            const [cx, cy, halfWidth, halfHeight] = inView([x, middle, width / 2, height / 2]);
            const gap = (at, center, half) => Math.max(Math.abs(at - center) - half, 0);
            for (const [effect, { embers = [], steam, notes, scale = 1 }] of Object.entries(room.effects)) {
                expect(notes).toBeUndefined();
                // 0 in the middle of the firelight, 1 at its edge, where it has faded out. A spot beside the brazier
                // may lie in the outer third, where the light is less than 15% opaque.
                const nearest = embers.map(([ex, ey, rx, ry]) => Math.hypot(gap(ex, cx, halfWidth) / rx, gap(ey, cy, halfHeight) / ry));
                expect([id, effect, nearest.every((far) => far > 2 / 3)]).toEqual([id, effect, true]);
                if (!steam) continue;
                const [sx, sy] = steam; // it rises 27 units
                const isClear = gap(sx, cx, halfWidth) > 5 * scale || gap(sy - 13 * scale, cy, halfHeight) > 14 * scale;
                expect([id, effect, isClear]).toEqual([id, effect, true]);
            }
        }
    });

    test('no two of them share space, and none lies on the reader', () => {
        const spaces = room.spots.map((spot) => [spot.id, ...freeOf(spot)]);
        spaces.push(['reader', ...boxInPx(room.figures.reader)]);
        const touching = spaces.flatMap(([one, l1, t1, r1, b1], i) => spaces.slice(i + 1)
            .filter(([, l2, t2, r2, b2]) => l1 < r2 && l2 < r1 && t1 < b2 && t2 < b1).map(([other]) => `${one} and ${other}`));
        expect(touching).toEqual([]);
    });
});

describe('what is for sale', () => {
    test('four stones for 60 each, two mirrors and two benches for 80 each', () => {
        expect(groupsOf('1').map(({ id, items }) => [id, items.map(({ price }) => price)]))
            .toEqual([[WALLS, [60, 60, 60, 60]], [MIRRORS, [80, 80]], [BENCHES, [80, 80]]]);
    });

    test('every stone has the color it is named after', () => {
        const colors = Object.fromEntries(groupsOf('1')[0].items.map(({ name, swatch }) => {
            const [r, g, b] = swatch.match(/[0-9a-f]{2}/g).map((channel) => parseInt(channel, 16));
            return [name, { light: r + g + b, redness: r / Math.max(g, b) }];
        }));
        expect(names(Object.keys(colors))).toEqual(['Dark grey', 'Light grey', 'Red', 'Wine']);
        expect(colors['Light grey'].light).toBeGreaterThan(colors['Dark grey'].light);
        expect(colors.Red.light).toBeGreaterThan(colors.Wine.light);
        for (const red of ['Red', 'Wine']) {
            for (const grey of ['Light grey', 'Dark grey']) expect(colors[red].redness).toBeGreaterThan(colors[grey].redness * 1.2);
        }
    });

    test('stone waits for nothing, the mirrors for Fuse alone, the benches for Repair alone', () => {
        const ids = { [WALLS]: 'whispers-walls-red', [MIRRORS]: 'whispers-mirrors-moons', [BENCHES]: 'whispers-benches-iron' };
        const look = (repairedIds) => Object.values(lookOf('1', { inUse: ids, ownedIds: Object.values(ids), preview: null, repairedIds }))
            .map((item) => item?.id ?? null);
        expect(look([])).toEqual([ids[WALLS], null, null]);
        expect(look([CLEAN, REPAIR])).toEqual([ids[WALLS], null, ids[BENCHES]]);
        expect(look([CLEAN, FUSE])).toEqual([ids[WALLS], ids[MIRRORS], null]);
        expect(groupsOf('1').slice(1).every(({ lockedText }) => !lockedText.includes('{'))).toBe(true);
    });

    test('the four colors give four different pairs of layers, also on the wall beside a bought frame', () => {
        const paints = groupsOf('1')[0].items.map(({ id }) => {
            const choices = { [MIRRORS]: 'whispers-mirrors-thorns' };
            const look = lookOf('1', { inUse: { [WALLS]: id }, ownedIds: [id], preview: null, repairedIds: [] });
            const { tints: [tint] } = view([CLEAN, FUSE], { look, choices });
            expect(tint.masks).toEqual(['stone-walls', 'stone-shell', 'stone-mirrors-thorns-wall', 'stone-mirrors-moons-wall-ruined']);
            expect(tint.paint.map(({ blend }) => blend)).toEqual(['color-dodge', 'multiply']);
            return tint.paint.map(({ color }) => color).join();
        });
        expect(new Set(paints).size).toBe(4);
    });

    test("the palette is the Cursed Tome's, whose contrasts cursedTome.test.js checks", () => {
        expect(room.palette).toEqual(cursedTomeRoom.palette);
    });
});

describe('a save', () => {
    const ITEM = "Detective's Magnifying Glass";
    const WALL_SPOTS = ['wall-1', 'wall-2', 'wall-3', 'wall-4'];

    beforeEach(() => {
        localStorage.clear();
        resetSchemaWriteGateForTests();
        Object.assign(characterState, createEmptyCharacterState());
    });

    test('the schema version is 26', () => {
        expect(SCHEMA_VERSION).toBe(26);
    });

    test('a room, a spot and a group this code does not know survive a load, a change and a save', async () => {
        const newer = {
            theme: 'dark', skinTone: 'tan', shownRepairs: ['a-new-project', CLEAN],
            inUse: { [WALLS]: ORIGINAL, 'a-new-group': 'a-new-item' },
            placed: { 'a-new-room': { 'floor-1': 'raven-familiar' }, 1: { 'a-new-spot': 'raven-familiar' } }
        };
        const purchases = [{ id: 'a-new-item', price: 80, boughtAt: '2026-12-31T10:00:00.000Z' }];
        localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
        localStorage.setItem('roomDecor', JSON.stringify(newer));
        localStorage.setItem('roomPurchases', JSON.stringify(purchases));
        localStorage.setItem('completedRestorationProjects', JSON.stringify(['a-new-project', CLEAN]));
        const stored = (key) => JSON.parse(localStorage.getItem(key));

        await loadState();
        const adapter = new StateAdapter(characterState);
        adapter.setPlaced('1', 'altar', 'tome-bound-cat');
        adapter.setDecorInUse(WALLS, 'whispers-walls-red');
        adapter.markRepairsShown([REPAIR]);
        await saveState(document.createElement('form'));

        const { inUse, placed, shownRepairs } = stored('roomDecor');
        expect(placed).toEqual({ ...newer.placed, 1: { ...newer.placed[1], altar: 'tome-bound-cat' } });
        expect(inUse).toMatchObject({ [WALLS]: 'whispers-walls-red', 'a-new-group': 'a-new-item' });
        expect(shownRepairs).toEqual(['a-new-project', CLEAN, REPAIR]);
        expect(stored('completedRestorationProjects')).toEqual(['a-new-project', CLEAN]);
        await loadState();
        expect(characterState.roomDecor).toEqual(stored('roomDecor'));
        expect(new StateAdapter(characterState).getRoomPurchases().map(({ id }) => id)).toEqual(['a-new-item']);
    });

    test('a slot from Fuse shows its item in the hall, not in the Heart', () => {
        const save = { itemSlots: [{ slotId: 'i', itemName: ITEM, unlockedFrom: FUSE }] };
        expect(availableThings(heartRoom, save)).toEqual([]);
        expect(availableThings(room, save)).toEqual([expect.objectContaining({ name: ITEM, from: 'slot', spots: WALL_SPOTS })]);
    });
});
