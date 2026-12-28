import fs from 'fs';
import path from 'path';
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
