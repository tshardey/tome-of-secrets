import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DECOR_GROUPS, SKIN_TONES } from '../assets/js/config/decorConfig.js';
import { validateDisplayPieces, validateProjectRooms, validateRoom } from '../scripts/validateRoom.js';
import { SWEEP, TEST_CATALOG, TEST_GROUPS, testRoom, wideTestRoom } from './helpers/testRoom.js';
import { copyPageFiles } from './helpers/validateData.js';

const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/data', name), 'utf8'));
const catalogs = {
    items: read('allItems.json'),
    atmosphericBuffs: read('atmosphericBuffs.json'),
    restorationProjects: read('restorationProjects.json'),
    decorGroups: DECOR_GROUPS,
    pieces: read('displayPieces.json').pieces
};
/** The messages for a copy of the real file with one thing broken. */
const problems = (breakIt = () => {}, decorGroups = DECOR_GROUPS) => {
    const room = read('heartRoom.json');
    breakIt(room);
    return validateRoom(room, { ...catalogs, decorGroups });
};
/** The same for the test room. */
const testRoomProblems = (breakIt = () => {}, decorGroups = TEST_GROUPS) => {
    const room = JSON.parse(JSON.stringify(testRoom));
    breakIt(room);
    return validateRoom(room, { ...catalogs, restorationProjects: TEST_CATALOG, decorGroups });
};
const objectOf = (room, id) => room.objects.find((object) => object.id === id);

describe('validateRoom', () => {
    test('the real files and the test room are valid', () => {
        expect(problems()).toEqual([]);
        for (const name of ['cursedTomeRoom.json', 'hallOfWhispersRoom.json']) expect(validateRoom(read(name), catalogs)).toEqual([]);
        expect(testRoomProblems()).toEqual([]);
    });

    test.each([
        ['an object file without a figure', (room) => { objectOf(room, 'tea').files.push('tea-spoon'); }, /"tea" uses "tea-spoon"/],
        ['an unknown buff', (room) => { objectOf(room, 'fire').buff = 'the-cold-hearth'; }, /"fire" has unknown atmospheric buff "the-cold-hearth"/, 2],
        ['an unknown item', (room) => { objectOf(room, 'gnome').item = 'Garden Troll'; }, /"gnome" has unknown item "Garden Troll"/, 2],
        ['an unknown project', (room) => { room.projects['paint-the-roof'] = { ...room.projects['repair-front-desk'] }; }, /unknown restoration project "paint-the-roof"/],
        ["another room's project", (room) => { room.projects['seal-cursed-vault'] = { ...room.projects['repair-front-desk'] }; }, /project "seal-cursed-vault" belongs to room "4"/],
        ['a layer missing from the stack', (room) => { room.stack.splice(room.stack.indexOf('desk'), 1); }, /layer "desk" is in neither stack nor over/],
        ['a stray layer in the stack', (room) => { room.stack.push('dsek'); }, /layer "dsek" has neither a box in layers nor a rule in shows/],
        ['a stray layer over the colors', (room) => { room.over.push('dsek'); }, /layer "dsek" has neither/],
        ['a rule that is null', (room) => { room.shows.full = null; }, /shows\.full has a rule that is not an object/],
        ["an object's rule that is null", (room) => { objectOf(room, 'cat').shows = null; }, /object "cat" has a rule that is not an object/],
        ['a tint of no group', (room) => { room.tints.ceiling = { ...room.tints.rug }; }, /tint "ceiling" is no group of this room/],
        ['colors the items do not have', (room) => { room.tints.rug.blend = 'stone'; },
            /^item "rug-emerald" lacks the colors that the blend "stone"/, 2],
        ['a project without a pin', (room) => { delete room.projects['repair-front-desk'].pin; }, /project "repair-front-desk" has no pin or no outline/],
        ['a project without an outline', (room) => { delete room.projects['repair-front-desk'].outline; }, /project "repair-front-desk" has no pin or no outline/],
        ['lights without flames', (room) => { delete room.flames; }, /lights has no flames/],
        ['an unknown theme', (room) => { room.themes.push('drak'); }, /unknown theme "drak"/],
        ['a folder without its last slash', (room) => { room.imageBase = 'assets/images/heart/v3'; }, /imageBase does not end with a slash/],
        ['a spot without a name', (room) => { delete room.spots[0].name; }, /spot "floor-1" has no name/],
        ['a spot without its flip', (room) => { delete room.spots[0].flip; }, /spot "floor-1" does not say whether to flip/],
        ['a spot called like an object', (room) => { room.objects.find(({ id }) => id === 'floor-1').id = 'tea'; room.spots[0].id = 'tea'; }, /more than one object is called "tea"/, 2],
        ['a layer painted twice', (room) => { room.stack.push('desk'); }, /layer "desk" is painted more than once/],
        ['a layer both below and above the colors', (room) => { room.over.push('desk'); }, /layer "desk" is painted more than once/],
        ['an unknown project in `shows`', (room) => { room.shows.desk.all = ['paint-the-roof']; }, /shows\.desk names "paint-the-roof", which is no project of this room/],
        ["another room's project in `shows`", (room) => { room.shows.desk = { none: ['seal-cursed-vault'] }; }, /shows\.desk names "seal-cursed-vault"/],
        ['more repairs than the room has', (room) => { room.shows.full.atLeast = 6; }, /shows\.full has atLeast 6, not a number from 1 to 5/],
        ['a misspelled part of a rule', (room) => { room.shows.full = { atleast: 5 }; }, /shows\.full has unknown part "atleast"/],
        ["an object's rule with an unknown project", (room) => { objectOf(room, 'cat').shows.all = ['nook']; }, /object "cat" names "nook"/],
        ['an unknown group in `shows`', (room) => { room.shows.desk.choice = ['ceiling', 'original']; }, /shows\.desk has a choice of "ceiling"/],
        ['a choice of a group that lays a color', (room) => { room.shows.desk.choice = ['rug', 'rug-emerald']; }, /shows\.desk has a choice of "rug"/],
        ['an unknown blend', (room) => { room.tints.rug.blend = 'multiply'; }, /tint "rug" has unknown blend "multiply"/],
        ['pieces without a prefix', (room) => { delete room.tints.walls.maskPrefix; }, /tint "walls" has pieces but no maskPrefix/],
        ['a reading camera that does not exist', (room) => { room.readingCamera = 'attic'; }, /unknown reading camera "attic"/],
        ['a room without its whole view', (room) => { delete room.cameras.room; }, /camera "room" is missing/],
        ['lights of an unknown project', (room) => { room.lights = 'paint-the-roof'; }, /lights names "paint-the-roof"/],
        ['a room without a theme', (room) => { room.themes = []; }, /themes is not a list/],
        ['a spot whose space leaves the room', (room) => { room.spots[0].foot = [60, 1288]; }, /spot "floor-1" is not inside the room/],
        ['a spot below the room', (room) => { room.spots[0].foot = [1185, 2049]; }, /spot "floor-1" is not inside the room/],
        ['a wall spot too near the top', (room) => { room.spots.find(({ id }) => id === 'wall-1').foot = [590, 100]; }, /spot "wall-1" is not inside the room/],
        ['a spot with half a foot', (room) => { room.spots[0].foot = [1185]; }, /spot "floor-1" is not inside the room/],
        ['two spots with one id', (room) => { room.spots.push({ ...room.spots[0] }); }, /more than one spot is called "floor-1"/],
        ['a spot of an unknown kind', (room) => { room.spots[0].kind = 'ceiling'; }, /spot "floor-1" is neither floor nor wall/],
        ['a display place on the wall', (room) => { room.spots.find(({ id }) => id === 'wall-1').display = true; }, /spot "wall-1" has display/],
        ['a display place that is not true', (room) => { room.spots[0].display = 'yes'; }, /spot "floor-1" has display/],
        ['a spot without a size', (room) => { room.spots[0].scale = 0; }, /spot "floor-1" has no scale/],
        ['a painted spot that does not exist', (room) => { room.objects.push({ id: 'floor-9', spot: true }); }, /object "floor-9" is no spot of this room/],
        ['a spot that no object paints', (room) => { room.objects = room.objects.filter(({ id }) => id !== 'floor-3'); }, /spot "floor-3" is painted nowhere/],
        ['an unknown atmosphere left out', (room) => { room.without = ['the-cold-hearth']; }, /without names unknown atmospheric buff "the-cold-hearth"/],
        ['a color missing from the palette', (room) => { delete room.palette.accent; }, /palette\.accent is not a full hex color/],
        ['a palette without the edge color', (room) => { delete room.palette.edge; }, /palette\.edge is not a full hex color/],
        ['a shared file for a figure that is not there', (room) => { room.sameFile = { 'tea-floor': 'tea' }; }, /sameFile\.tea-floor has no place in figures/],
        ['a shared file that is not there', (room) => { room.sameFile = { tea: 'tae' }; }, /sameFile\.tea names "tae", which is no figure with a file of its own/],
        ['a shared file that is itself shared', (room) => { room.sameFile = { tea: 'candle', candle: 'fire' }; }, /sameFile\.tea names "candle", which is no figure/],
        ['`needs` without its object', (room) => { objectOf(room, 'reader-toe').needs = 'writer'; }, /"reader-toe" needs unknown object "writer"/],
        ['`standIn` without its object', (room) => { objectOf(room, 'skin-tan').standIn = 'skin-green'; }, /"skin-tan" has unknown stand-in "skin-green"/],
        ['a tint piece without a layer', (room) => { room.tints.walls.pieces.push('ceiling'); }, /"walls" has piece "ceiling"/],
        ['a tint file without a box', (room) => { delete room.masks['tint-rug']; }, /"rug" uses "tint-rug"/],
        ['a mask no tint uses', (room) => { room.masks['tint-rgu'] = [1, 1, 1, 1]; }, /masks\.tint-rgu is used by no tint/],
        ['a picture that is not among the files', (room) => { objectOf(room, 'tea').picture = 'cup'; }, /"tea" has no file of its own name, "cup"/],
        ['a second object with the same id', (room) => { room.objects.push({ ...objectOf(room, 'tea') }); }, /more than one object is called "tea"/],
        ['an object without a file of its own name', (room) => { objectOf(room, 'moth').files = ['moth-shadow']; }, /"moth" has no file of its own name/],
        ['an effect without its object', (room) => { room.effects.teapot = { steam: [1, 1] }; }, /effect "teapot" belongs to no object/],
        ['a camera with two numbers', (room) => { room.cameras.desk.pop(); }, /camera "desk" is not three numbers/],
        ['a camera with a word in it', (room) => { room.cameras.desk[2] = 'close'; }, /camera "desk" is not three numbers/],
        ['a file without tints', (room) => { delete room.tints; }, /tints is missing/],
        ['a file without objects', (room) => { delete room.objects; }, /objects is missing/],
        ['an unknown camera', (room) => { room.projects['repair-front-desk'].camera = 'attic'; }, /"repair-front-desk" has unknown camera "attic"/],
        ['a layer that starts left of the room', (room) => { room.layers.desk[0] = -1; }, /layers\.desk is not a box/],
        ['a figure that starts above the room', (room) => { room.figures.tea[1] = -1; }, /figures\.tea is not a box/],
        ['a mask wider than the space left', (room) => { room.masks['paper-walls'] = [50, 0, 50.1, 10]; }, /masks\.paper-walls is not a box/],
        ['a mask taller than the space left', (room) => { room.masks['paper-walls'] = [0, 50, 10, 50.1]; }, /masks\.paper-walls is not a box/],
        ['a box without width', (room) => { room.masks['tint-rug'][2] = 0; }, /masks\.tint-rug is not a box/],
        ['a box without height', (room) => { room.masks['tint-rug'][3] = 0; }, /masks\.tint-rug is not a box/],
        ['a box with a number missing', (room) => { room.masks['tint-rug'].pop(); }, /masks\.tint-rug is not a box/]
    ])('%s is reported', (_name, breakIt, message, more = 1) => {
        const found = problems(breakIt);
        expect(found[0]).toMatch(message);
        expect(found).toHaveLength(more);
    });

    test('an own place needs no paint order of its own: it draws its object', () => {
        const paints = (id) => testRoom.objects.some((object) => object.spot && object.id === id);
        expect([paints('floor-1'), paints('own-raven')]).toEqual([true, false]);
        expect(testRoomProblems((room) => { room.objects = room.objects.filter(({ id }) => id !== 'wall-1'); }))
            .toEqual([expect.stringMatching(/spot "wall-1" is painted nowhere/)]);
    });

    test('a project of the room that its file forgets is reported', () => {
        expect(problems((room) => { delete room.projects['repair-front-desk']; delete room.shows.desk; delete room.shows.deskclean; room.shows.full.atLeast = 4; }))
            .toEqual([expect.stringMatching(/project "repair-front-desk" of this room is missing/)]);
    });

    test('a choice of an item its group does not sell is reported; `original` is an item', () => {
        const raven = (item) => testRoomProblems((room) => { room.shows['statue-raven'].choice[1] = item; });
        expect(raven('original')).toEqual([]);
        expect(raven('test-window-stained')).toEqual([expect.stringMatching(/shows\.statue-raven has unknown choice "test-window-stained"/)]);
    });

    test("a choice of another room's group is reported", () => {
        const elsewhere = TEST_GROUPS.map((group) => (group.id === 'test-window' ? { ...group, room: '5' } : group));
        expect(testRoomProblems(undefined, elsewhere))
            .toEqual([expect.stringMatching(/shows\.window-stained has a choice of "test-window", which is no group of this room/)]);
    });

    test('a group that could never open is reported', () => {
        const walls = (needs) => problems(undefined, DECOR_GROUPS.map((group) => (group.id === 'walls' ? { ...group, needs } : group)));
        expect(walls({ project: 'seal-cursed-vault' })).toEqual([expect.stringMatching(/group "walls" needs "seal-cursed-vault"/)]);
        expect(walls({ repairs: 6 })).toEqual([expect.stringMatching(/group "walls" needs 6 repairs/)]);
        expect(walls(undefined)).toEqual([]);
    });

    test('a room without projects or rules in the wrong shape is reported, not a crash', () => {
        expect(problems((room) => { room.shows.desk.all = 'repair-front-desk'; })).toEqual([expect.stringMatching(/shows\.desk has an "all" that is not a list/)]);
        expect(problems((room) => { room.shows.desk.choice = 'rug'; })).toEqual([expect.stringMatching(/shows\.desk has a choice that is not/)]);
    });

    test('a `room` in restorationProjects.json is the heart or a dungeon room', () => {
        const dungeonRooms = read('dungeonRooms.json');
        const rooms = (room) => validateProjectRooms({ 'paint-the-roof': { room } }, dungeonRooms);
        expect(validateProjectRooms(catalogs.restorationProjects, dungeonRooms)).toEqual([]);
        for (const room of ['heart', '4', undefined]) expect(rooms(room)).toEqual([]);
        for (const room of ['99', 'attic', 4, null, 'constructor']) {
            expect(rooms(room)).toEqual([expect.stringMatching(/"paint-the-roof" has unknown room/)]);
        }
    });

    test('a box may fill the room exactly', () => {
        expect(problems((room) => { room.masks['paper-walls'] = [0, 0, 100, 100]; })).toEqual([]);
    });
});

describe("a room's own places", () => {
    const broken = (breakIt) => testRoomProblems((room) => breakIt(room.spots.find(({ id }) => id === 'own-raven')));

    test.each([
        ['an object without its things', (spot) => { delete spot.only; }, /"own-raven" needs both an object and a list/],
        ['things without their object', (spot) => { delete spot.object; }, /"own-raven" needs both/],
        ['no things at all', (spot) => { spot.only = []; }, /"own-raven" needs both/],
        ['an unknown object', (spot) => { spot.object = 'crow'; }, /draws "crow", which is no object of this room with an item/],
        ['an object without an item', (spot) => { spot.object = 'candle'; }, /draws "candle", which is no object of this room with an item/],
        ['a thing that is no piece', (spot) => { spot.only.push('no-such-piece'); }, /is for "no-such-piece", which is no piece/],
        ["another thing than its object's", (spot) => { spot.only = ['tome-bound-cat']; }, /is for "tome-bound-cat", but draws the Raven Familiar/],
        ['a spot of the wrong kind', (spot) => { spot.kind = 'wall'; }, /is on the wall, but "raven-familiar" is not/]
    ])('%s is reported', (_name, breakIt, message) => {
        expect(broken(breakIt)).toEqual([expect.stringMatching(message)]);
    });
});

describe("a room's own size", () => {
    const wideProblems = (breakIt = () => {}) => {
        const room = JSON.parse(JSON.stringify(wideTestRoom));
        breakIt(room);
        return validateRoom(room, { ...catalogs, restorationProjects: TEST_CATALOG, decorGroups: TEST_GROUPS });
    };
    const standAt = (foot) => (room) => { room.spots[0].foot = foot; };

    test('the wide test room is valid', () => {
        expect(wideProblems()).toEqual([]);
    });

    test('a spot is checked on both axes with that size', () => {
        const outside = [expect.stringMatching(/spot "floor-1" is not inside the room/)];
        expect(wideProblems(standAt([1360, 1600]))).toEqual(outside);
        expect(testRoomProblems(standAt([1360, 1600]))).toEqual([]);
        expect(testRoomProblems(standAt([2500, 1000]))).toEqual(outside);
        expect(wideProblems(standAt([2500, 1000]))).toEqual([]);
    });

    test("cameras, pins and outlines lie inside the room's own view", () => {
        const look = (at) => (room) => { room.cameras.left = at; };
        const pin = (at) => (room) => { room.projects[SWEEP].pin = at; };
        const outline = (corners) => (room) => { room.projects[SWEEP].outline = corners; };
        const cases = [
            // In a square room 640 units are the height too; the wide one has 360.
            [look([320, 500, 2]), [], ['camera "left" looks past the room\'s edge']],
            [pin([90, 500]), [], [`the pin of project "${SWEEP}" is outside the room`]],
            [outline('100,250 540,250 540,600'), [], [`the outline of project "${SWEEP}" is not inside the room`]],
            // The edge itself is inside.
            [look([640, 360, 2]), [], []], [pin([0, 360]), [], []], [outline('0,0 640,0 640,360'), [], []]
        ];
        for (const [breakIt, inSquare, inWide] of cases) {
            expect(testRoomProblems(breakIt)).toEqual(inSquare);
            expect(wideProblems(breakIt)).toEqual(inWide);
        }
        for (const at of [[641, 10, 2], [-1, 10, 2], [10, -1, 2]]) {
            expect(testRoomProblems(look(at))).toEqual([expect.stringMatching(/looks past the room's edge/)]);
        }
        for (const corners of ['100,250 540,250', '100,250 540,250 540', '100,250 540,x 5,5', '30, 5,5 6,6 7,7', '1,2,3 5,5 6,6 7,7', ',5 5,5 6,6 7,7']) {
            expect(wideProblems(outline(corners))).toEqual([`the outline of project "${SWEEP}" is not a list of at least three points`]);
        }
    });

    test('a camera zooms from 1, the whole room, to 5 times', () => {
        const zoomTo = (zoom) => (room) => { room.cameras.left[2] = zoom; };
        for (const zoom of [1, 2.5, 5]) expect(wideProblems(zoomTo(zoom))).toEqual([]);
        for (const zoom of [0, 0.5, -2, 5.1, 22]) {
            expect(wideProblems(zoomTo(zoom))).toEqual([`camera "left" zooms ${zoom} times, not from 1 to 5`]);
        }
    });

    test("validate-data names an unknown camera of a spot", () => {
        const lookFrom = (camera) => (room) => { room.spots[0].camera = camera; };
        expect(wideProblems(lookFrom('left'))).toEqual([]);
        for (const camera of ['attic', 'constructor', null, ['left']]) {
            expect(wideProblems(lookFrom(camera))).toEqual([`spot "floor-1" has unknown camera ${JSON.stringify(camera)}`]);
        }
    });

    test.each([
        [[2720]], [[2720, 1530, 1]], [[2720, 0]], [[-2720, 1530]], [[2720.5, 1530]], [['2720', '1530']], [2720], [null]
    ])('%j is not a size', (size) => {
        expect(wideProblems((room) => { room.size = size; })).toEqual(['size is not two positive whole numbers (width, height)']);
    });
});

test('an atmosphere a room has neither a place for nor leaves out is reported, unless it has a piece', () => {
    expect(testRoomProblems((room) => { room.without.shift(); })).toEqual([expect.stringMatching(/"head-in-the-clouds" has no fixed place here and no piece/)]);
    const { 'the-wanderers-path': _suitcase, ...pieces } = catalogs.pieces;
    expect(validateRoom(read('heartRoom.json'), { ...catalogs, pieces, decorGroups: DECOR_GROUPS }))
        .toEqual([expect.stringMatching(/"the-wanderers-path" has no fixed place here and no piece/)]);
});

describe('validateDisplayPieces', () => {
    /** The messages for a copy of the real file with one thing broken; `change` may also break the items. */
    const pieceProblems = (breakIt = () => {}) => {
        const file = read('displayPieces.json');
        const items = read('allItems.json');
        breakIt(file, items);
        return validateDisplayPieces(file, { ...catalogs, items });
    };

    test('the real file is valid', () => {
        expect(pieceProblems()).toEqual([]);
    });

    test.each([
        ['an unknown item', ({ pieces }) => { pieces['garden-gnome'].item = 'Garden Troll'; }, /"garden-gnome" has unknown item "Garden Troll"/],
        ['an unknown atmosphere', ({ pieces }) => { pieces['the-wanderers-path'].buff = 'the-cold-hearth'; }, /has unknown atmospheric buff "the-cold-hearth"/, 2],
        ['both an item and an atmosphere', ({ pieces }) => { pieces['garden-gnome'].buff = 'the-cozy-hearth'; }, /"garden-gnome" does not name one/],
        ['neither', ({ pieces }) => { delete pieces['garden-gnome'].item; }, /"garden-gnome" does not name one/],
        ["another thing's id", ({ pieces }) => { pieces.gnome = pieces['garden-gnome']; }, /"gnome" does not have the id of what it draws/],
        ['a familiar on the wall', ({ pieces }) => { pieces['garden-gnome'].kind = 'wall'; }, /"garden-gnome" belongs on the floor/],
        ['an item on the floor', ({ pieces }) => { pieces['gilded-painting'].kind = 'floor'; }, /"gilded-painting" belongs on the wall/],
        ['no size', ({ pieces }) => { pieces['garden-gnome'].size = [91]; }, /"garden-gnome" has no size/],
        ['a foot outside its size', ({ pieces }) => { pieces['garden-gnome'].foot = [40, 153]; }, /"garden-gnome" has no foot inside its size/],
        ['an effect without its place', ({ pieces }) => { delete pieces['the-soundscape-spire'].effect.notes; }, /has an effect without notes or scale/],
        ['a folder without its last slash', (file) => { file.imageBase = 'assets/images/pieces/v1'; }, /imageBase does not end with a slash/],
        ['no pieces', (file) => { delete file.pieces; }, /pieces is missing/],
        ['an item with the id of an atmosphere', (_file, items) => { items['Golden Pen'].id = 'the-cozy-hearth'; }, /"the-cozy-hearth" is the id of both/]
    ])('%s is reported', (_name, breakIt, message, more = 1) => {
        const found = pieceProblems(breakIt);
        expect(found[0]).toMatch(message);
        expect(found).toHaveLength(more);
    });
});

describe('the room and the shop (decorConfig.js) agree', () => {
    const room = read('heartRoom.json');
    const sorted = (ids) => [...ids].sort();

    test.each(['heartRoom.json', 'cursedTomeRoom.json', 'hallOfWhispersRoom.json'])('%s: every group for sale has its tint or its pictures, and every tint its group', (name) => {
        const { key, tints, shows } = read(name);
        const groups = DECOR_GROUPS.filter((group) => group.room === key);
        expect(sorted(Object.keys(tints))).toEqual(sorted(groups.filter(({ swaps }) => !swaps).map(({ id }) => id)));
        const swapped = Object.values(shows).filter(({ choice }) => choice).map(({ choice }) => choice.join());
        for (const { id, items } of groups.filter(({ swaps }) => swaps)) {
            items.forEach((item) => expect(swapped).toContain(`${id},${item.id}`));
        }
    });

    test("the stylesheet's own colors are the Heart's palette", () => {
        const css = fs.readFileSync(path.join(__dirname, '../assets/css/heart-room.css'), 'utf8');
        const defaults = [...css.matchAll(/^ {4}--room-(\w+): (#[0-9a-f]{6});/gm)].map(([, name, color]) => [name, color]);
        expect(Object.fromEntries(defaults)).toEqual(room.palette);
    });

    test('every other rule takes those colors from the variables', () => {
        const css = fs.readFileSync(path.join(__dirname, '../assets/css/heart-room.css'), 'utf8');
        const uses = Object.entries(room.palette).filter(([name, color]) =>
            css.replace(`--room-${name}: ${color};`, '').includes(color)).map(([name]) => name);
        expect(uses).toEqual(['panel']); // the site's dark text on a brass button
        expect(css.match(/color: #2a231d;/g)).toHaveLength(1);
    });

    test.each(['heartRoom.json', 'cursedTomeRoom.json', 'hallOfWhispersRoom.json'])('%s: every skin tone has its picture, and every such picture its tone', (name) => {
        const tones = read(name).objects.filter(({ skin }) => skin).map(({ skin }) => skin);
        expect(sorted(tones)).toEqual(sorted(SKIN_TONES.map(([id]) => id)));
    });
});

describe('validate-data', () => {
    let copy;
    beforeEach(() => { copy = fs.mkdtempSync(path.join(os.tmpdir(), 'heart-room-data-')); });
    afterEach(() => fs.rmSync(copy, { recursive: true, force: true }));

    /** Run the real script on a copy of the data. */
    const run = (breakIt = () => {}) => {
        const root = path.join(__dirname, '..');
        fs.writeFileSync(path.join(copy, 'package.json'), '{ "type": "module" }');
        fs.mkdirSync(path.join(copy, 'scripts'), { recursive: true });
        fs.readdirSync(path.join(root, 'scripts')).filter((name) => name.endsWith('.js'))
            .forEach((name) => fs.copyFileSync(path.join(root, 'scripts', name), path.join(copy, 'scripts', name)));
        copyPageFiles(copy);
        fs.cpSync(path.join(root, 'assets/data'), path.join(copy, 'assets/data'), { recursive: true });
        const room = read('heartRoom.json');
        breakIt(room);
        fs.writeFileSync(path.join(copy, 'assets/data/heartRoom.json'), JSON.stringify(room));
        return spawnSync(process.execPath, [path.join(copy, 'scripts/validate-data.js')], { encoding: 'utf8' });
    };

    test('fails, naming the problem, when only the Heart room is broken', () => {
        expect(run().status).toBe(0);
        const broken = run((room) => { room.cameras.desk.pop(); });
        expect(broken.status).toBe(1);
        expect(broken.stdout).toContain('camera "desk" is not three numbers');
    });

    test('checks every room file it finds, and the rooms of the projects', () => {
        run();
        const write = (name, data) => fs.writeFileSync(path.join(copy, 'assets/data', name), JSON.stringify(data));
        write('atticRoom.json', { ...read('heartRoom.json'), readingCamera: 'attic' });
        const projects = read('restorationProjects.json');
        projects['restore-card-catalog'].room = '99';
        write('restorationProjects.json', projects);
        const { status, stdout } = spawnSync(process.execPath, [path.join(copy, 'scripts/validate-data.js')], { encoding: 'utf8' });
        expect(status).toBe(1);
        expect(stdout).toContain('atticRoom.json: unknown reading camera "attic"');
        expect(stdout).toContain('"restore-card-catalog" has unknown room "99"');
    });

    test('checks the pieces, and that every item id is unique', () => {
        run();
        const write = (name, data) => fs.writeFileSync(path.join(copy, 'assets/data', name), JSON.stringify(data));
        const file = read('displayPieces.json');
        file.pieces['garden-gnome'].kind = 'wall';
        write('displayPieces.json', file);
        const items = read('allItems.json');
        items['Golden Pen'].id = 'garden-gnome';
        write('allItems.json', items);
        const { status, stdout } = spawnSync(process.execPath, [path.join(copy, 'scripts/validate-data.js')], { encoding: 'utf8' });
        expect(status).toBe(1);
        expect(stdout).toContain('displayPieces.json: piece "garden-gnome" belongs on the floor');
        expect(stdout).toContain('Duplicate item ID: "garden-gnome"');
    });

    test('says which part is missing instead of crashing', () => {
        const broken = run((room) => { delete room.objects; delete room.tints; });
        expect(broken.status).toBe(1);
        expect(broken.stdout).toContain('objects is missing');
        expect(broken.stdout).toContain('tints is missing');
        expect(broken.stderr).not.toContain('TypeError');
    });
});
