import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { libraryMap } from '../assets/js/character-sheet/data.js';
import { HEART_WING_ID, isHeartProject } from '../assets/js/restoration/heartWing.js';
import { validateLibraryMap } from '../scripts/validateLibraryMap.js';

const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/data', name), 'utf8'));
const dungeonRooms = read('dungeonRooms.json');
const wings = read('wings.json');
const restorationProjects = read('restorationProjects.json');

const hall = (wing, left, top, right, bottom) => {
    const [x, y] = [Math.floor(left), Math.floor(top)];
    return {
        wing,
        outline: [[left, top], [right, top], [right, bottom], [left, bottom]],
        box: [x, y, Math.ceil(right) - x, Math.ceil(bottom) - y]
    };
};
/** Six pieces around the Heart that touch but do not overlap. */
const someHalls = () => ({
    'hall-north': hall('scholarly-archives', 625.7, 420.9, 1422.3, 500.7),
    'hall-east': hall('hearts-gallery', 1342.5, 500.7, 1422.3, 1014.8),
    'hall-west': hall('innovation-spire', 625.7, 500.7, 705.5, 1014.8),
    'hall-south-west': hall('enchanted-realm', 625.7, 1014.8, 963.6, 1094.7),
    'hall-south-east': hall('shadow-quarter', 1084.4, 1014.8, 1422.3, 1094.7),
    'hall-entrance': hall('heart-of-library', 963.6, 1014.8, 1084.4, 1463.3)
});
/** A shape in the night outside the building, where it overlaps nothing. */
const inTheNight = () => ({ outline: [[10, 10], [40, 10], [40, 40]], box: [5, 5, 40, 40], center: [35, 20] });

/** The messages for a copy of the real file with one thing broken. */
const problems = (breakIt = () => {}) => {
    const map = read('libraryMap.json');
    breakIt(map);
    return validateLibraryMap(map, { dungeonRooms, wings });
};
const problemsWithHalls = (breakIt = () => {}) => problems((map) => {
    map.halls = someHalls();
    breakIt(map);
});

describe('validateLibraryMap', () => {
    test('the real file is valid', () => {
        expect(problems()).toEqual([]);
    });

    test.each([
        ['a room missing', (map) => { delete map.rooms['7']; }, /room 7 is missing/],
        ['a room the game does not have', (map) => { map.rooms['22'] = inTheNight(); }, /no dungeon room 22/],
        ['no heart', (map) => { delete map.heart; }, /heart is missing/],
        ['no rooms', (map) => { delete map.rooms; }, /rooms is missing/],
        ['no hallways entry', (map) => { delete map.halls; }, /halls is missing/],
        ['an outline of two points', (map) => { map.rooms['7'].outline.splice(2); }, /outline of room 7 is not three or more points/],
        ['a word among the numbers', (map) => { map.rooms['7'].outline[0][0] = 'left'; }, /outline of room 7 is not three or more points/],
        ['a point with one number', (map) => { map.heart.outline[0].pop(); }, /outline of the Heart is not three or more points/],
        ['a box past the right edge', (map) => { map.rooms['3'].box[2] = 349; }, /box of room 3 is not whole px on the map/],
        ['a box past the lower edge', (map) => { map.rooms['3'].box[3] = 824; }, /box of room 3 is not whole px on the map/],
        ['a box that starts left of the map', (map) => { map.rooms['2'].box = [-1, 1107, 400, 388]; }, /box of room 2 is not whole px on the map/],
        ['a box that starts above the map', (map) => { map.rooms['10'].box[1] = -1; }, /box of room 10 is not whole px on the map/],
        ['a box without width', (map) => { map.rooms['3'].box[2] = 0; }, /box of room 3 is not whole px on the map/],
        ['a box without height', (map) => { map.rooms['3'].box[3] = 0; }, /box of room 3 is not whole px on the map/],
        ['a box with a number missing', (map) => { map.rooms['3'].box.pop(); }, /box of room 3 is not whole px on the map/],
        ['a box that is not whole px', (map) => { map.rooms['3'].box[0] = 1700.5; }, /box of room 3 is not whole px on the map/],
        ['an outline left of its box', (map) => { map.rooms['3'].box[0] += 20; }, /outline of room 3 leaves its box/],
        ['an outline above its box', (map) => { map.rooms['3'].box[1] += 20; }, /outline of room 3 leaves its box/],
        ['an outline right of its box', (map) => { map.rooms['3'].box[2] -= 20; }, /outline of room 3 leaves its box/],
        ['an outline below its box', (map) => { map.rooms['3'].box[3] -= 20; }, /outline of room 3 leaves its box/],
        ['a center outside its outline', (map) => { map.heart.center = [5, 5]; }, /center of the Heart is not inside its outline/],
        ['a room without a center', (map) => { delete map.rooms['3'].center; }, /center of room 3 is not inside its outline/],
        ['two rooms in one place', (map) => { map.rooms['5'] = map.rooms['8']; }, /room 5 and room 8 overlap/],
        ['a room in the Heart', (map) => { map.rooms['5'] = map.heart; }, /the Heart and room 5 overlap/],
        ['no imageBase', (map) => { delete map.imageBase; }, /imageBase is not a folder/],
        ['an imageBase without its slash', (map) => { map.imageBase = 'assets/images/library-map/v1'; }, /imageBase is not a folder/],
        ['no base', (map) => { delete map.base; }, /base is missing/],
        ['a base with its ending', (map) => { map.base = 'map-base.webp'; }, /base "map-base.webp" must not end in \.webp/],
        ['a size of one number', (map) => { map.size.pop(); }, /size is not a width and a height/]
    ])('%s is reported', (_name, breakIt, message) => {
        expect(problems(breakIt)).toEqual([expect.stringMatching(message)]);
    });

    test('hallway pieces that only touch are valid', () => {
        expect(problemsWithHalls()).toEqual([]);
    });

    test.each([
        ['a wing that does not exist', (map) => { map.halls['hall-attic'] = { ...inTheNight(), wing: 'attic' }; }, /hall-attic has unknown wing "attic"/],
        ['a wing named by its key', (map) => { map.halls['hall-attic'] = { ...inTheNight(), wing: '3' }; }, /hall-attic has unknown wing "3"/],
        ['a name with its ending', (map) => { map.halls['hall-attic.webp'] = { ...inTheNight(), wing: 'innovation-spire' }; }, /"hall-attic.webp" must not end in \.webp/],
        ['a box past the edge', (map) => { map.halls['hall-east'].box[2] = 2000; }, /box of hall-east is not whole px on the map/],
        ['an outline outside its box', (map) => { map.halls['hall-east'].box[2] = 40; }, /outline of hall-east leaves its box/],
        ['two that overlap', (map) => { map.halls['hall-west'] = hall('innovation-spire', 625.7, 480, 705.5, 1014.8); }, /hall-north and hall-west overlap/],
        ['one that reaches into a room', (map) => { map.halls['hall-west'] = hall('innovation-spire', 590, 500.7, 705.5, 1014.8); }, /room 17 and hall-west overlap/],
        ['one that reaches into the Heart', (map) => { map.halls['hall-east'] = hall('hearts-gallery', 1300, 500.7, 1422.3, 1014.8); }, /the Heart and hall-east overlap/],
        ['a wing without one', (map) => { delete map.halls['hall-east']; }, /wing "hearts-gallery" has no hallway/],
        ['the Heart without its entrance', (map) => { delete map.halls['hall-entrance']; }, /wing "heart-of-library" has no hallway/]
    ])('hallways: %s is reported', (_name, breakIt, message) => {
        const found = problemsWithHalls(breakIt);
        expect(found).toContainEqual(expect.stringMatching(message));
        // Room 18 lies below room 17 along the same hallway, so that one may be named as well.
        found.forEach((problem) => expect(problem).toMatch(/hall/));
    });
});

test.each([[null], ['ruined'], [7], [[[1, 1], [2, 1], [2, 2]]]])('a hallway that is %j is reported, not a crash', (hallway) => {
    expect(problemsWithHalls((map) => { map.halls['hall-attic'] = hallway; }))
        .toEqual([expect.stringMatching(/hall-attic is not an object/)]);
    expect(problems((map) => { map.halls = { 'hall-attic': hallway }; }))
        .toContainEqual(expect.stringMatching(/hall-attic is not an object/));
});

test('wings.json without the Heart is reported', () => {
    const { 6: _heart, ...others } = wings;
    expect(validateLibraryMap(read('libraryMap.json'), { dungeonRooms, wings: others }))
        .toEqual([
            expect.stringMatching(/no wing in wings\.json has the id "heart-of-library"/),
            expect.stringMatching(/hall-entrance has unknown wing "heart-of-library"/)
        ]);
});

test('without a Heart wing, no project is a Heart project', () => {
    jest.isolateModules(() => {
        jest.doMock('../assets/js/character-sheet/data.js', () => ({ wings: {}, restorationProjects }));
        const heartWing = require('../assets/js/restoration/heartWing.js');
        expect(heartWing.HEART_WING_ID).toBeUndefined();
        expect(heartWing.isHeartProject('paint-the-roof')).toBe(false);
        expect(heartWing.isHeartProject('repair-front-desk')).toBe(false);
    });
    jest.dontMock('../assets/js/character-sheet/data.js');
});

test('validate-data fails, naming the problem, when only the library map is broken', () => {
    const root = path.join(__dirname, '..');
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'library-map-data-'));
    try {
        // The real script, on a copy of the data.
        fs.writeFileSync(path.join(copy, 'package.json'), '{ "type": "module" }');
        fs.mkdirSync(path.join(copy, 'scripts'));
        fs.readdirSync(path.join(root, 'scripts')).filter((name) => name.endsWith('.js'))
            .forEach((name) => fs.copyFileSync(path.join(root, 'scripts', name), path.join(copy, 'scripts', name)));
        fs.mkdirSync(path.join(copy, 'assets/js/config'), { recursive: true });
        fs.copyFileSync(path.join(root, 'assets/js/config/decorConfig.js'), path.join(copy, 'assets/js/config/decorConfig.js'));
        fs.cpSync(path.join(root, 'assets/data'), path.join(copy, 'assets/data'), { recursive: true });
        const map = read('libraryMap.json');
        delete map.rooms['7'];
        fs.writeFileSync(path.join(copy, 'assets/data/libraryMap.json'), JSON.stringify(map));
        const { status, stdout } = spawnSync(process.execPath, [path.join(copy, 'scripts/validate-data.js')], { encoding: 'utf8' });
        expect(status).toBe(1);
        expect(stdout).toContain('libraryMap.json: room 7 is missing');
        expect(stdout).toContain('Errors (1)');
    } finally {
        fs.rmSync(copy, { recursive: true, force: true });
    }
});

// Nothing else notices two hallways with each other's wing, or a changed order: each piece fades out over
// the one before it, so another order moves the joints.
test('the six hallways, in the order of the art, each with its own wing', () => {
    expect(Object.entries(read('libraryMap.json').halls).map(([name, { wing }]) => [name, wing])).toEqual([
        ['hall-north', 'scholarly-archives'],
        ['hall-east', 'hearts-gallery'],
        ['hall-west', 'innovation-spire'],
        ['hall-south-west', 'enchanted-realm'],
        ['hall-south-east', 'shadow-quarter'],
        ['hall-entrance', 'heart-of-library']
    ]);
});

// A straight cut there shows as a line across the floor. Both pieces need the same tear, or it leaves a gap.
test.each([
    ['hall-north', 'hall-west'], ['hall-north', 'hall-east'], ['hall-west', 'hall-south-west'],
    ['hall-east', 'hall-south-east'], ['hall-south-west', 'hall-entrance'], ['hall-south-east', 'hall-entrance']
])('%s and %s meet in one torn line', (one, other) => {
    const { halls } = read('libraryMap.json');
    const [mine, theirs] = [one, other].map((name) => halls[name].outline.map(String));
    const tear = mine.filter((point) => theirs.includes(point));
    expect(tear.length).toBeGreaterThanOrEqual(10);
    // The same points one after another, in the opposite direction round the other piece.
    const at = (points, point) => points.indexOf(point);
    const step = (points) => tear.slice(1).map((point, i) => Math.abs(at(points, point) - at(points, tear[i])));
    [mine, theirs].forEach((points) => step(points).forEach((distance) => expect([1, points.length - 1]).toContain(distance)));
    // Across the line from wall to wall, the points lie on both sides of it.
    const [[x0, y0], ...rest] = tear.map((point) => point.split(',').map(Number));
    const [x1, y1] = rest.at(-1);
    const sides = rest.slice(0, -1).map(([x, y]) => ((x1 - x0) * (y - y0) - (y1 - y0) * (x - x0)) / Math.hypot(x1 - x0, y1 - y0));
    expect(Math.max(...sides) - Math.min(...sides)).toBeGreaterThan(15);
});

test('the page gets the file as it is', () => {
    expect(libraryMap).toEqual(read('libraryMap.json'));
});

test('the Heart is wing 6, and its five projects are the only Heart projects', () => {
    expect(HEART_WING_ID).toBe('6');
    expect(wings[HEART_WING_ID].id).toBe('heart-of-library');
    expect(Object.keys(restorationProjects).filter(isHeartProject).sort()).toEqual([
        'create-cozy-nooks', 'polish-grand-chandelier', 'repair-front-desk', 'restore-grand-entrance', 'restore-main-catalog'
    ]);
    expect(isHeartProject('paint-the-roof')).toBe(false);
});
