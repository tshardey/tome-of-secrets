import {
    createHeartRoomViewModel,
    layersAddedBy,
    pendingRepairs,
    visibleLayers
} from '../assets/js/viewModels/heartRoomViewModel.js';
import { createRestorationQuest } from '../assets/js/page-renderers/libraryRenderer.js';
import { getRewardText } from '../assets/js/restoration/rewardText.js';
import { getEquippedOrDisplayedItemNames } from '../assets/js/services/RoomVisualizationService.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { heartRoom, restorationProjects } from '../assets/js/character-sheet/data.js';

const [DOORS, DESK, NOOK, CATALOG, LIGHT] = ['restore-grand-entrance', 'repair-front-desk',
    'create-cozy-nooks', 'restore-main-catalog', 'polish-grand-chandelier'];
const ALL = [DOORS, DESK, NOOK, CATALOG, LIGHT];
const OTHER_WING = 'restore-card-catalog';

const layers = (...ids) => [...visibleLayers(ids)].sort();
const flames = Array.from({ length: 15 }, (_, i) => `flame${i}`);
const model = (save = {}) => createHeartRoomViewModel({
    completed: [], shown: [], blueprints: 0, activeQuests: [], itemNames: [], theme: 'dark', ...save
});
const projectOf = (m, id) => m.projects.find((p) => p.id === id);
const stateOf = (m, id) => projectOf(m, id).state;
const questFor = (id) => createRestorationQuest(id, '6');

/** Every subset of the five repairs, from none to all. */
const COMBINATIONS = Array.from({ length: 2 ** ALL.length }, (_, bits) =>
    ALL.filter((_id, i) => bits & (1 << i)));

describe('visibleLayers', () => {
    test.each([
        ['nothing', [], ['rundown']],
        ['one repair leaves the floor dirty', [DESK], ['desk', 'rundown']],
        ['the nook brings the fireplace', [NOOK], ['hearth', 'nook', 'rundown']],
        ['two repairs clean the floor', [DESK, NOOK],
            ['desk', 'deskclean', 'floor', 'hearth', 'hearthclean', 'nook', 'nookclean', 'rundown']],
        ['three clean the walls', [DOORS, DESK, CATALOG],
            ['catalog', 'desk', 'deskclean', 'doors', 'floor', 'rundown', 'walls']],
        ['the chandelier alone', [LIGHT], ['chandelier', 'rundown', 'unlit', ...flames].sort()]
    ])('%s', (_name, ids, expected) => expect(layers(...ids)).toEqual(expected));

    test('four repairs restore the bookcase; five show the finished room', () => {
        expect(visibleLayers([DOORS, DESK, NOOK, CATALOG]).has('bookcase')).toBe(true);
        expect(visibleLayers([DOORS, DESK, NOOK, CATALOG]).has('full')).toBe(false);
        expect(visibleLayers([DOORS, DESK, NOOK, CATALOG, LIGHT]).has('full')).toBe(true);
    });

    test('there are 32 different combinations of repairs', () => {
        expect(new Set(COMBINATIONS.map((ids) => ids.join())).size).toBe(32);
    });

    test.each(COMBINATIONS.map((ids) => [ids.length, ids.join(' + ') || 'none', ids]))(
        '%i repaired: %s', (count, _name, ids) => {
            const on = visibleLayers(ids);
            const has = (id) => ids.includes(id);
            const expected = {
                rundown: true,
                // The rest of the room improves with the number of repairs.
                floor: count >= 2,
                walls: count >= 3,
                bookcase: count >= 4,
                full: count === 5,
                // Each repair shows its own piece, and the clean version once the floor is clean.
                doors: has(DOORS),
                catalog: has(CATALOG),
                desk: has(DESK),
                deskclean: has(DESK) && count >= 2,
                nook: has(NOOK),
                nookclean: has(NOOK) && count >= 2,
                hearth: has(NOOK),
                hearthclean: has(NOOK) && count >= 2,
                unlit: has(LIGHT),
                chandelier: has(LIGHT),
                ...Object.fromEntries(flames.map((name) => [name, has(LIGHT)]))
            };
            expect([...on].sort()).toEqual(Object.keys(expected).filter((name) => expected[name]).sort());
        }
    );

    test('repeated ids and other wings do not count as repairs', () => {
        expect(layers(DESK, DESK, OTHER_WING)).toEqual(['desk', 'rundown']);
    });
});

describe('layersAddedBy', () => {
    test('is what the repair changes in the room, given those already done', () => {
        expect(layersAddedBy(DESK, [])).toEqual(['desk']);
        expect(layersAddedBy(DESK, [DOORS]).sort()).toEqual(['desk', 'deskclean', 'floor']);
        expect(layersAddedBy(DOORS, [DESK]).sort()).toEqual(['deskclean', 'doors', 'floor']);
        expect(layersAddedBy(DESK, [DESK])).toEqual([]);
    });
});

describe('pendingRepairs', () => {
    test('pending keeps completion order and ignores other wings', () => {
        expect(pendingRepairs([LIGHT, OTHER_WING, DOORS, DESK], [DOORS])).toEqual([LIGHT, DESK]);
    });

    test('a project completed twice is pending once', () => {
        expect(pendingRepairs([DESK, DESK], [])).toEqual([DESK]);
    });
});

describe('createHeartRoomViewModel', () => {
    test('a repair the save no longer has is not shown', () => {
        const m = model({ completed: [], shown: [DESK] });
        expect(m.repairedCount).toBe(0);
        expect([...m.layers]).toEqual(['rundown']);
    });

    test('the room and the count follow what has been shown, and the rest is pending', () => {
        const m = model({ completed: [NOOK, OTHER_WING, DESK], shown: [NOOK] });
        expect(m.repairedCount).toBe(1);
        expect([...m.layers].sort()).toEqual(['hearth', 'nook', 'rundown']);
        expect(m.pending).toEqual([DESK]);
        expect(stateOf(m, NOOK)).toBe('repaired');
        expect(stateOf(m, DESK)).toBe('waiting');
    });

    test('project states', () => {
        // 22 blueprints; the desk (25) already has an active restoration quest
        const m = model({ blueprints: 22, activeQuests: [questFor(DESK)] });
        expect(stateOf(m, DOORS)).toBe('ready');                    // costs 20
        expect(stateOf(m, DESK)).toBe('in-progress');
        expect(projectOf(m, NOOK)).toMatchObject({ state: 'short', missingBlueprints: 8 });
    });

    test('exactly enough blueprints is ready, and only a short project is missing any', () => {
        const m = model({ blueprints: 20, completed: [LIGHT], shown: [LIGHT], activeQuests: [questFor(DESK)] });
        expect(projectOf(m, DOORS)).toMatchObject({ state: 'ready', missingBlueprints: 0 });
        expect(projectOf(m, DESK)).toMatchObject({ state: 'in-progress', missingBlueprints: 0 });
        expect(projectOf(m, LIGHT)).toMatchObject({ state: 'repaired', missingBlueprints: 0 });
    });

    test('a finished repair that has not been shown is waiting, never startable', () => {
        expect(stateOf(model({ completed: [DOORS], shown: [], blueprints: 0 }), DOORS)).toBe('waiting');
        expect(stateOf(model({ completed: [DOORS], shown: [], blueprints: 99 }), DOORS)).toBe('waiting');
    });

    test('a finished repair is waiting even if its quest is still active', () => {
        const m = model({ completed: [DOORS], shown: [], activeQuests: [questFor(DOORS)] });
        expect(stateOf(m, DOORS)).toBe('waiting');
    });

    test('only a restoration quest puts a project in progress', () => {
        const otherQuest = { ...questFor(DOORS), type: '♣ Side Quest' };
        expect(stateOf(model({ blueprints: 20, activeQuests: [otherQuest] }), DOORS)).toBe('ready');
        expect(stateOf(model({ blueprints: 19, activeQuests: [otherQuest] }), DOORS)).toBe('short');
    });

    test('the cat needs the Tome-Bound Cat and the nook', () => {
        expect(model({ itemNames: ['Tome-Bound Cat'] }).catAwake).toBe(false);
        expect(model({ completed: [NOOK], shown: [NOOK] }).catAwake).toBe(false);
        expect(model({ completed: [NOOK], shown: [], itemNames: ['Tome-Bound Cat'] }).catAwake).toBe(false);
        expect(model({ completed: [NOOK], shown: [NOOK], itemNames: ['Tome-Bound Cat'] }).catAwake).toBe(true);
    });

    test.each([
        ['equipped', { [STORAGE_KEYS.EQUIPPED_ITEMS]: [{ name: 'Tome-Bound Cat' }] }],
        ['in a display slot', { [STORAGE_KEYS.PASSIVE_ITEM_SLOTS]: [{ itemName: 'Tome-Bound Cat' }] }],
        ['in an adoption slot', { [STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS]: [{ itemName: 'Tome-Bound Cat' }] }]
    ])('the cat appears when it is %s', (_where, save) => {
        const itemNames = getEquippedOrDisplayedItemNames(save);
        expect(model({ completed: [NOOK], shown: [NOOK], itemNames }).catAwake).toBe(true);
    });

    test('projects carry their catalog text, reward words and place in the picture', () => {
        const m = model();
        expect(m.projects.map((p) => p.id)).toEqual(ALL);
        const { name, description, cost, completionPrompt } = restorationProjects[LIGHT];
        expect(projectOf(m, LIGHT)).toEqual({
            id: LIGHT, name, description, cost, completionPrompt,
            rewardText: 'Unlock an adoption slot',
            state: 'short', missingBlueprints: cost,
            ...heartRoom.projects[LIGHT]
        });
    });

    test('the theme is passed through', () => {
        expect(model({ theme: 'light' }).theme).toBe('light');
        expect(model({ theme: 'dark' }).theme).toBe('dark');
    });
});

describe('getRewardText', () => {
    test.each([
        ['a display slot', { type: 'passiveItemSlot' }, 'Unlock a display slot'],
        ['an adoption slot', { type: 'passiveFamiliarSlot' }, 'Unlock an adoption slot'],
        ['a described special', { type: 'special', description: 'A key' }, 'A key'],
        ['a bare special', { type: 'special' }, 'Special reward'],
        ['another type', { type: 'title' }, 'Unlock title'],
        ['no type', {}, 'Special reward'],
        ['no reward', undefined, 'Unknown reward']
    ])('%s', (_name, reward, expected) => expect(getRewardText(reward)).toBe(expected));
});

describe('heartRoom.json', () => {
    const inFrame = (n) => n >= 0 && n <= 100;

    test('every Heart project in wings data has room data', () => {
        const heartIds = Object.values(restorationProjects).filter((p) => p.wingId === '6').map((p) => p.id);
        expect(Object.keys(heartRoom.projects).sort()).toEqual(heartIds.sort());
    });

    test('every layer has a place, and every place is used', () => {
        const names = new Set(COMBINATIONS.flatMap((ids) => [...visibleLayers(ids)]));
        const placed = [...names].filter((n) => n !== 'rundown' && n !== 'full' && !/^flame\d+$/.test(n));
        expect(Object.keys(heartRoom.layers).sort()).toEqual(placed.sort());
        expect(heartRoom.flames).toHaveLength(15);
    });

    test('pictures and flames lie inside the frame', () => {
        for (const [left, top, width, height] of [...Object.values(heartRoom.layers), ...Object.values(heartRoom.figures)]) {
            expect([left, top, left + width, top + height].every(inFrame)).toBe(true);
        }
        const [left, top, width, height] = heartRoom.layers.chandelier;
        for (const [x, y] of heartRoom.flames) {
            expect(x > left && x < left + width && y > top && y < top + height).toBe(true);
        }
    });

    test('every project has a real camera, and a pin and outline in the 640-unit view', () => {
        const inView = (n) => Number.isFinite(n) && n >= 0 && n <= 640;
        for (const { camera, pin, outline } of Object.values(heartRoom.projects)) {
            expect(heartRoom.cameras[camera]).toHaveLength(3);
            expect(pin).toHaveLength(2);
            expect(pin.every(inView)).toBe(true);
            const points = outline.split(' ').map((p) => p.split(',').map(Number));
            expect(points.length).toBeGreaterThan(2);
            expect(points.every((p) => p.length === 2 && p.every(inView))).toBe(true);
        }
    });

    test('the desk and chandelier glows lie in the 640-unit view', () => {
        expect(Object.keys(heartRoom.glows).sort()).toEqual(['chandelier', 'desk']);
        for (const [x, y, radius] of Object.values(heartRoom.glows)) {
            expect(radius).toBeGreaterThan(0);
            expect([x - radius, y - radius, x + radius, y + radius].every((n) => n >= 0 && n <= 640)).toBe(true);
        }
    });
});
