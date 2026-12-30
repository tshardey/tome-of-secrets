/**
 * The rooms of the library: the registry (restoration/rooms.js), and what a room other than the
 * Heart shows (viewModels/roomViewModel.js), with the made-up room in helpers/testRoom.js.
 */
import { heartRoom, restorationProjects } from '../assets/js/character-sheet/data.js';
import { ORIGINAL } from '../assets/js/config/decorConfig.js';
import { builtRooms, getRoom, HEART, projectsOfRoom, roomOfProject, roomOfSection, sectionOrHeart } from '../assets/js/restoration/rooms.js';
import { isGroupUnlocked } from '../assets/js/services/decorRules.js';
import { createRoomViewModel, layersAddedBy, pendingRepairs, visibleLayers } from '../assets/js/viewModels/roomViewModel.js';
import { MEND, SEAL, SWEEP, TEST_GROUPS, testRoom } from './helpers/testRoom.js';

const HEART_PROJECTS = ['restore-grand-entrance', 'repair-front-desk', 'create-cozy-nooks',
    'restore-main-catalog', 'polish-grand-chandelier'];

describe('the registry', () => {
    test('getRoom gives a built room with its key, and null for any other', () => {
        expect(getRoom(HEART)).toBe(heartRoom);
        expect(getRoom(HEART).key).toBe('heart');
        for (const key of ['4', '99', '', 'constructor', null, undefined]) expect(getRoom(key)).toBeNull();
    });

    test('builtRooms starts with the Heart; the list handed out is a copy', () => {
        expect(builtRooms()[0].key).toBe(HEART);
        builtRooms().length = 0;
        expect(builtRooms().length).toBeGreaterThan(0);
    });

    test('sectionOrHeart: an unknown room, or none, falls back to the Heart', () => {
        for (const key of [HEART, '4', 'nowhere', '', null, undefined]) expect(sectionOrHeart(key)).toBe('heart');
    });

    test('roomOfSection finds a room by its hash', () => {
        expect(roomOfSection('heart')).toBe(heartRoom);
        for (const section of ['quests', 'test-room', '', undefined]) expect(roomOfSection(section)).toBeNull();
    });

    test('roomOfProject: the five Heart projects, 4, 11 and 1, and null for the rest', () => {
        const rooms = Object.fromEntries(Object.keys(restorationProjects).map((id) => [id, roomOfProject(id)]));
        const placed = Object.fromEntries(Object.entries(rooms).filter(([, room]) => room !== null));
        expect(placed).toEqual({
            ...Object.fromEntries(HEART_PROJECTS.map((id) => [id, 'heart'])),
            'seal-cursed-vault': '4', 'restore-protective-wards': '11', 'cleanse-darkened-halls': '1'
        });
        expect(Object.values(rooms).filter((room) => room === null)).toHaveLength(12);
        for (const id of ['paint-the-roof', 'constructor', '', undefined]) expect(roomOfProject(id)).toBeNull();
    });

    test('projectsOfRoom gives the projects in file order, and none for a room without any', () => {
        expect(projectsOfRoom(HEART).map(({ id }) => id)).toEqual(HEART_PROJECTS);
        expect(projectsOfRoom('4')).toEqual([restorationProjects['seal-cursed-vault']]);
        expect(projectsOfRoom('2')).toEqual([]);
        expect(projectsOfRoom(undefined)).toEqual([]); // twelve projects have no room
    });

    test('data without rooms or projects does not stop the page', () => {
        jest.isolateModules(() => {
            jest.doMock('../assets/js/character-sheet/data.js', () => ({}));
            const rooms = require('../assets/js/restoration/rooms.js');
            expect(rooms.builtRooms()).toEqual([]);
            expect(rooms.getRoom('heart')).toBeNull();
            expect(rooms.roomOfProject('repair-front-desk')).toBeNull();
            expect(rooms.projectsOfRoom('heart')).toEqual([]);
        });
        jest.dontMock('../assets/js/character-sheet/data.js');
    });
});

const layers = (ids, choices) => [...visibleLayers(testRoom, ids, choices)].sort();

describe('a room with three steps', () => {
    test.each([
        ['none', [], ['clutter', 'ruined']],
        ['swept', [SWEEP], ['ruined', 'shell']],
        ['mended', [MEND], ['clutter', 'ruined', 'statue', 'window']],
        ['sealed', [SEAL], ['clutter', 'ruined', 'vault']],
        ['swept and mended', [SWEEP, MEND], ['ruined', 'shell', 'statue', 'window']],
        ['swept and sealed', [SWEEP, SEAL], ['ruined', 'shell', 'vault']],
        ['mended and sealed', [MEND, SEAL], ['clutter', 'glow', 'ruined', 'statue', 'vault', 'window']],
        ['all', [SWEEP, MEND, SEAL], ['full', 'glow', 'ruined', 'shell', 'statue', 'vault', 'window']]
    ])('shows the right layers in all eight mixes, in any order: %s', (_name, ids, expected) => {
        expect(layers(ids)).toEqual(expected);
        expect(layers([...ids].reverse())).toEqual(expected);
        if (ids.length === 3) expect(layers([ids[1], ids[2], ids[0]])).toEqual(expected);
    });

    test('a layer with "choice" shows only for that item', () => {
        const statues = (choices, ids = [MEND]) => layers(ids, choices).filter((name) => name.startsWith('statue'));
        expect(statues({})).toEqual(['statue']);
        expect(statues({ 'test-statue': ORIGINAL })).toEqual(['statue']);
        expect(statues({ 'test-statue': 'test-statue-raven' })).toEqual(['statue-raven']);
        expect(statues({ 'test-window': 'test-window-stained' })).toEqual(['statue']);
        // Every part must hold: a bought statue waits for the repair.
        expect(statues({ 'test-statue': 'test-statue-raven' }, [SWEEP, SEAL])).toEqual([]);
        expect(layers([MEND], { 'test-window': 'test-window-stained' })).toContain('window-stained');
    });

    test('layersAddedBy counts what the choice puts there, and never a layer that goes away', () => {
        expect(layersAddedBy(testRoom, MEND, []).sort()).toEqual(['statue', 'window']);
        expect(layersAddedBy(testRoom, MEND, [SEAL], { 'test-statue': 'test-statue-raven' }).sort())
            .toEqual(['glow', 'statue-raven', 'window']);
        expect(layersAddedBy(testRoom, SWEEP, [])).toEqual(['shell']);
    });

    test('a rule with no parts always holds, like no rule', () => {
        const room = { ...testRoom, shows: { ...testRoom.shows, vault: {}, glow: undefined } };
        expect([...visibleLayers(room, [])].sort()).toEqual(['clutter', 'glow', 'ruined', 'vault']);
    });
});

describe('the view of a room', () => {
    const model = (save = {}) => createRoomViewModel(testRoom, {
        completed: [], shown: [], blueprints: 0, activeQuests: [], itemNames: [], theme: 'dark', ...save
    });
    const repaired = (...ids) => ({ completed: ids, shown: ids });

    test('says which room it is, and lists its own projects', () => {
        expect(model().room).toBe('4');
        expect(model().projects.map(({ id }) => id)).toEqual([SWEEP, MEND, SEAL]);
        expect(model().projects[2]).toMatchObject({ name: 'Seal the Cursed Vault', cost: 40, camera: 'vault', pin: [320, 220] });
    });

    test("another room's repairs do not count toward atLeast, nor unlock a group", () => {
        const all = [SWEEP, MEND, ...HEART_PROJECTS];
        expect(layers(all)).toEqual(layers([SWEEP, MEND]));
        expect(pendingRepairs(testRoom, all, [MEND])).toEqual([SWEEP]);
        expect(model(repaired(...all)).repairedCount).toBe(2);
        expect([...visibleLayers(heartRoom, [HEART_PROJECTS[0], SWEEP, MEND, SEAL])].sort()).toEqual(['doors', 'rundown']);
        expect(isGroupUnlocked('rug', [HEART_PROJECTS[0], SWEEP, MEND, SEAL])).toBe(false);
        expect(isGroupUnlocked('rug', HEART_PROJECTS.slice(0, 2))).toBe(true);
    });

    test('the choices reach the layers', () => {
        const { layers: shown } = model({ ...repaired(MEND), choices: { 'test-statue': 'test-statue-raven' } });
        expect(shown.has('statue-raven')).toBe(true);
        expect(shown.has('statue')).toBe(false);
    });

    test('a stone color is two layers, dodge below multiply, with the masks of its own prefix', () => {
        const [red] = TEST_GROUPS[0].items;
        expect(model({ ...repaired(SEAL), look: { 'test-walls': red } }).tints).toEqual([{
            group: 'test-walls',
            paint: [{ blend: 'color-dodge', color: '#0a0000' }, { blend: 'multiply', color: '#ff7364' }],
            masks: ['stone-walls', 'stone-window-ruined', 'stone-vault']
        }]);
        expect(model({ look: { 'test-walls': null } }).tints).toEqual([]);
        expect(model().tints).toEqual([]);
    });

    test('says what stands where, in the order of the spots, and which spot is marked', () => {
        expect([model().places, model().markedSpot]).toEqual([[], null]);
        const { places, markedSpot } = model({
            places: { 'wall-1': 'gilded-painting', 'floor-9': 'mystical-moth', 'floor-1': 'tome-bound-cat' }, markedSpot: 'floor-2'
        });
        expect(places).toEqual([{ spot: 'floor-1', piece: 'tome-bound-cat' }, { spot: 'wall-1', piece: 'gilded-painting' }]);
        expect(markedSpot).toBe('floor-2');
    });

    describe('an own place', () => {
        const itemNames = ['Raven Familiar'];
        const hasRaven = (save) => model({ ...repaired(SEAL), ...save }).objects.has('raven');

        test("shows the room's object when its thing stands there, equipped or not", () => {
            expect(hasRaven({ places: { 'own-raven': 'raven-familiar' } })).toBe(true);
            expect(hasRaven({ places: { 'own-raven': 'raven-familiar' }, itemNames })).toBe(true);
        });

        test('shows nothing when its thing stands elsewhere or nowhere, although it is equipped', () => {
            expect(hasRaven({ itemNames })).toBe(false);
            expect(hasRaven({ itemNames, places: { 'floor-1': 'raven-familiar' } })).toBe(false);
        });

        test("still waits for its object's rule", () => {
            const { objects } = model({ places: { 'own-raven': 'raven-familiar' } });
            expect(objects.has('raven')).toBe(false);
        });

        test("covers the Heart's two cats, whichever of them the place names", () => {
            const NOOKS = 'create-cozy-nooks';
            for (const object of ['cat', 'cat-awake']) {
                const room = { ...heartRoom, spots: [...heartRoom.spots.filter((spot) => !spot.object), { id: 'own-cat', kind: 'floor', only: ['tome-bound-cat'], object }] };
                const cats = (places, reader) => [...createRoomViewModel(room, {
                    completed: [NOOKS], shown: [NOOKS], blueprints: 0, activeQuests: [], theme: 'dark',
                    itemNames: ['Tome-Bound Cat', 'Garden Gnome'], places, reader
                }).objects].filter((id) => /cat|gnome/.test(id));
                expect(cats({ 'own-cat': 'tome-bound-cat' })).toEqual(['gnome', 'cat-awake']); // the gnome has no place here
                expect(cats({ 'own-cat': 'tome-bound-cat' }, 'reading')).toEqual(['gnome', 'cat']);
                expect(cats({ 'floor-1': 'tome-bound-cat' })).toEqual(['gnome']);
                expect(cats({}, 'reading')).toEqual(['gnome']);
            }
        });
    });

    test('a theme the room does not have becomes its first one', () => {
        expect(model({ theme: 'light' }).theme).toBe('dark');
    });

    test('an object follows its own rule, and a spot is not an object', () => {
        const objects = (save) => [...model(save).objects].sort();
        const atmospheres = ['the-candlight-study'];
        expect(objects({ atmospheres })).toEqual(['candle-floor']);
        expect(objects({ atmospheres, ...repaired(MEND) })).toEqual(['candle']);
        expect(objects({ reader: 'reading', skinTone: 'tan' })).toEqual(['reader', 'skin-tan']);
        expect(objects()).toEqual([]);
    });
});

describe('groups of decorations', () => {
    /** decorRules with the test room's groups for sale instead of the Heart's. */
    const withTestGroups = () => {
        let rules;
        jest.isolateModules(() => {
            jest.doMock('../assets/js/config/decorConfig.js', () => ({
                ...jest.requireActual('../assets/js/config/decorConfig.js'),
                DECOR_GROUPS: require('./helpers/testRoom.js').TEST_GROUPS
            }));
            rules = require('../assets/js/services/decorRules.js');
        });
        jest.dontMock('../assets/js/config/decorConfig.js');
        return rules;
    };

    test('a group without `needs` is always open; the others wait for a repair of their own room', () => {
        const rules = withTestGroups();
        expect(rules.isGroupUnlocked('test-walls', [])).toBe(true);
        expect(rules.isGroupUnlocked('test-walls', undefined)).toBe(true);
        expect(rules.isGroupUnlocked('test-statue', [])).toBe(false);
        expect(rules.isGroupUnlocked('test-statue', [MEND, ...HEART_PROJECTS])).toBe(false);
        expect(rules.isGroupUnlocked('test-statue', [SEAL])).toBe(true);
    });

    test('groupsOf and lookOf hold one room', () => {
        const rules = withTestGroups();
        expect(rules.groupsOf('4').map(({ id }) => id)).toEqual(['test-walls', 'test-statue', 'test-window']);
        expect(rules.groupsOf('heart')).toEqual([]);
        const options = { inUse: { 'test-walls': 'test-walls-red' }, ownedIds: ['test-walls-red'], preview: null, repairedIds: [] };
        expect(rules.lookOf('4', options)).toEqual({
            'test-walls': { group: 'test-walls', ...TEST_GROUPS[0].items[0] }, 'test-statue': null, 'test-window': null
        });
        expect(rules.lookOf('heart', options)).toEqual({});
    });

    test("a bought picture is in the look once its own room's repair is shown", () => {
        const { lookOf } = withTestGroups();
        const statue = (repairedIds) => lookOf('4', {
            inUse: { 'test-statue': 'test-statue-raven' }, ownedIds: ['test-statue-raven'], preview: null, repairedIds
        })['test-statue'];
        expect(statue([MEND])).toBeNull();
        expect(statue([SEAL])).toMatchObject({ group: 'test-statue', id: 'test-statue-raven' });
    });
});
