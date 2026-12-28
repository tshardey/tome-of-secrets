import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DECOR_GROUPS, SKIN_TONES } from '../assets/js/config/decorConfig.js';
import { validateHeartRoom } from '../scripts/validateHeartRoom.js';

const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/data', name), 'utf8'));
const catalogs = {
    items: read('allItems.json'),
    atmosphericBuffs: read('atmosphericBuffs.json'),
    restorationProjects: read('restorationProjects.json')
};
/** The messages for a copy of the real file with one thing broken. */
const problems = (breakIt = () => {}) => {
    const room = read('heartRoom.json');
    breakIt(room);
    return validateHeartRoom(room, catalogs);
};
const objectOf = (room, id) => room.objects.find((object) => object.id === id);

describe('validateHeartRoom', () => {
    test('the real file is valid', () => {
        expect(problems()).toEqual([]);
    });

    test.each([
        ['an object file without a figure', (room) => { objectOf(room, 'tea').files.push('tea-spoon'); }, /"tea" uses "tea-spoon"/],
        ['an unknown buff', (room) => { objectOf(room, 'fire').buff = 'the-cold-hearth'; }, /"fire" has unknown atmospheric buff "the-cold-hearth"/],
        ['an unknown item', (room) => { objectOf(room, 'gnome').item = 'Garden Troll'; }, /"gnome" has unknown item "Garden Troll"/],
        ['an unknown project', (room) => { room.projects['paint-the-roof'] = { ...room.projects['repair-front-desk'] }; }, /unknown restoration project "paint-the-roof"/],
        ['`needs` without its object', (room) => { objectOf(room, 'reader-toe').needs = 'writer'; }, /"reader-toe" needs unknown object "writer"/],
        ['`standIn` without its object', (room) => { objectOf(room, 'skin-tan').standIn = 'skin-green'; }, /"skin-tan" has unknown stand-in "skin-green"/],
        ['a tint piece without a layer', (room) => { room.tints.walls.pieces.push('ceiling'); }, /"walls" has piece "ceiling"/],
        ['a tint file without a box', (room) => { delete room.masks['tint-rug']; }, /"rug" uses "tint-rug"/],
        ['a mask no tint uses', (room) => { room.masks['tint-rgu'] = [1, 1, 1, 1]; }, /masks\.tint-rgu is used by no tint/],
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
    ])('%s is reported', (_name, breakIt, message) => {
        expect(problems(breakIt)).toEqual([expect.stringMatching(message)]);
    });

    test('a box may fill the room exactly', () => {
        expect(problems((room) => { room.masks['paper-walls'] = [0, 0, 100, 100]; })).toEqual([]);
    });
});

describe('the room and the shop (decorConfig.js) agree', () => {
    const room = read('heartRoom.json');
    const sorted = (ids) => [...ids].sort();

    test('every group for sale has its tint, and every tint its group', () => {
        expect(sorted(Object.keys(room.tints))).toEqual(sorted(DECOR_GROUPS.map(({ id }) => id)));
    });

    test('every skin tone has its picture, and every such picture its tone', () => {
        const tones = room.objects.filter(({ skin }) => skin).map(({ skin }) => skin);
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

    test('says which part is missing instead of crashing', () => {
        const broken = run((room) => { delete room.objects; delete room.tints; });
        expect(broken.status).toBe(1);
        expect(broken.stdout).toContain('objects is missing');
        expect(broken.stdout).toContain('tints is missing');
        expect(broken.stderr).not.toContain('TypeError');
    });
});
