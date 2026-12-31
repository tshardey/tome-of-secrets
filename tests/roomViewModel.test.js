import * as roomViewModel from '../assets/js/viewModels/roomViewModel.js';
import { createRestorationQuest } from '../assets/js/page-renderers/libraryRenderer.js';
import { getRewardText } from '../assets/js/restoration/rewardText.js';
import { allItems, atmosphericBuffs, heartRoom, restorationProjects } from '../assets/js/character-sheet/data.js';

const [DOORS, DESK, NOOK, CATALOG, LIGHT] = ['restore-grand-entrance', 'repair-front-desk',
    'create-cozy-nooks', 'restore-main-catalog', 'polish-grand-chandelier'];
const ALL = [DOORS, DESK, NOOK, CATALOG, LIGHT];
const OTHER_WING = 'restore-card-catalog';

/** This file is about the Heart; rooms.test.js has another room. */
const visibleLayers = (...args) => roomViewModel.visibleLayers(heartRoom, ...args);
const layersAddedBy = (...args) => roomViewModel.layersAddedBy(heartRoom, ...args);
const pendingRepairs = (...args) => roomViewModel.pendingRepairs(heartRoom, ...args);

const layers = (...ids) => [...visibleLayers(ids)].sort();
const flames = Array.from({ length: 15 }, (_, i) => `flame${i}`);
const model = (save = {}) => roomViewModel.createRoomViewModel(heartRoom, {
    completed: [], shown: [], blueprints: 0, activeQuests: [], itemNames: [], theme: 'dark', ...save
});
/** Ids of the objects in the room, sorted. */
const objects = (save) => [...model(save).objects].sort();
const projectOf = (m, id) => m.projects.find((p) => p.id === id);
const stateOf = (m, id) => projectOf(m, id).state;
const questFor = (id) => createRestorationQuest(id, '6');

/** Where the cat, the gnome and the moth were before the player could place them. */
const ON_BLANKET = { 'own-cat': 'tome-bound-cat' };

/** Every subset of the five repairs, from none to all. */
const COMBINATIONS = Array.from({ length: 2 ** ALL.length }, (_, bits) =>
    ALL.filter((_id, i) => bits & (1 << i)));

/**
 * The layers for each mix of repairs, written down from the code before rooms were described in
 * data (2026-12-29). `flames` stands for flame0 to flame14.
 */
const LAYERS_BEFORE = [
    ['', 'rundown'],
    ['doors', 'doors rundown'],
    ['desk', 'desk rundown'],
    ['doors desk', 'desk deskclean doors floor rundown'],
    ['nook', 'hearth nook rundown'],
    ['doors nook', 'doors floor hearth hearthclean nook nookclean rundown'],
    ['desk nook', 'desk deskclean floor hearth hearthclean nook nookclean rundown'],
    ['doors desk nook', 'desk deskclean doors floor hearth hearthclean nook nookclean rundown walls'],
    ['catalog', 'catalog rundown'],
    ['doors catalog', 'catalog doors floor rundown'],
    ['desk catalog', 'catalog desk deskclean floor rundown'],
    ['doors desk catalog', 'catalog desk deskclean doors floor rundown walls'],
    ['nook catalog', 'catalog floor hearth hearthclean nook nookclean rundown'],
    ['doors nook catalog', 'catalog doors floor hearth hearthclean nook nookclean rundown walls'],
    ['desk nook catalog', 'catalog desk deskclean floor hearth hearthclean nook nookclean rundown walls'],
    ['doors desk nook catalog', 'bookcase catalog desk deskclean doors floor hearth hearthclean nook nookclean rundown walls'],
    ['light', 'chandelier flames rundown unlit'],
    ['doors light', 'chandelier doors flames floor rundown unlit'],
    ['desk light', 'chandelier desk deskclean flames floor rundown unlit'],
    ['doors desk light', 'chandelier desk deskclean doors flames floor rundown unlit walls'],
    ['nook light', 'chandelier flames floor hearth hearthclean nook nookclean rundown unlit'],
    ['doors nook light', 'chandelier doors flames floor hearth hearthclean nook nookclean rundown unlit walls'],
    ['desk nook light', 'chandelier desk deskclean flames floor hearth hearthclean nook nookclean rundown unlit walls'],
    ['doors desk nook light', 'bookcase chandelier desk deskclean doors flames floor hearth hearthclean nook nookclean rundown unlit walls'],
    ['catalog light', 'catalog chandelier flames floor rundown unlit'],
    ['doors catalog light', 'catalog chandelier doors flames floor rundown unlit walls'],
    ['desk catalog light', 'catalog chandelier desk deskclean flames floor rundown unlit walls'],
    ['doors desk catalog light', 'bookcase catalog chandelier desk deskclean doors flames floor rundown unlit walls'],
    ['nook catalog light', 'catalog chandelier flames floor hearth hearthclean nook nookclean rundown unlit walls'],
    ['doors nook catalog light', 'bookcase catalog chandelier doors flames floor hearth hearthclean nook nookclean rundown unlit walls'],
    ['desk nook catalog light', 'bookcase catalog chandelier desk deskclean flames floor hearth hearthclean nook nookclean rundown unlit walls'],
    ['doors desk nook catalog light', 'bookcase catalog chandelier desk deskclean doors flames floor full hearth hearthclean nook nookclean rundown unlit walls']
];

describe('visibleLayers', () => {
    test('the Heart shows the same layers as before for all 32 mixes of its repairs', () => {
        const names = { doors: DOORS, desk: DESK, nook: NOOK, catalog: CATALOG, light: LIGHT };
        const words = (text) => text.split(' ').filter(Boolean);
        expect(new Set(LAYERS_BEFORE.map(([repairs]) => repairs)).size).toBe(32);
        for (const [repairs, expected] of LAYERS_BEFORE) {
            const ids = words(repairs).map((name) => names[name]);
            const all = words(expected).flatMap((name) => (name === 'flames' ? flames : name)).sort();
            expect([repairs, layers(...ids)]).toEqual([repairs, all]);
            expect([repairs, layers(...ids.reverse())]).toEqual([repairs, all]);
        }
    });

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

describe('createRoomViewModel', () => {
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

    test('the cat lies on its blanket when it was put there, and the nook is repaired', () => {
        expect(objects({ places: ON_BLANKET })).toEqual([]);
        expect(objects({ completed: [NOOK], shown: [NOOK], itemNames: ['Tome-Bound Cat'] })).toEqual([]);
        expect(objects({ completed: [NOOK], shown: [], places: ON_BLANKET })).toEqual([]);
        expect(objects({ completed: [NOOK], shown: [NOOK], places: ON_BLANKET })).toEqual(['cat-awake']);
        expect(objects({ completed: [NOOK], shown: [NOOK], places: { 'floor-1': 'tome-bound-cat' } })).toEqual([]);
    });

    test('the cat sleeps while you read and wakes when it ends', () => {
        const cats = (reader, repairs = [NOOK]) => objects({
            completed: repairs, shown: repairs, places: ON_BLANKET, reader
        }).filter((id) => id.startsWith('cat'));
        expect(cats('reading')).toEqual(['cat']);
        expect(cats('finished')).toEqual(['cat-awake']);
        expect(cats(null)).toEqual(['cat-awake']);
        for (const reader of ['reading', 'finished', null]) expect(cats(reader, [])).toEqual([]);
        expect(objects({ completed: [NOOK], shown: [NOOK], reader: 'reading' })).toEqual(['reader', 'skin-brown']); // not placed, no cat
    });

    test('someone choosing leaves the cat awake', () => {
        expect(objects({ completed: [NOOK], shown: [NOOK], places: ON_BLANKET, reader: 'choosing' }))
            .toEqual(['cat-awake', 'reader', 'skin-brown']);
        expect(objects({ reader: 'choosing' })).toEqual(['reader', 'reader-toe', 'skin-brown']);
    });

    test('one skin tone at a time, only with the reader; an unknown one shows brown', () => {
        const tones = (save) => objects(save).filter((id) => id.startsWith('skin-'));
        for (const skinTone of ['deep', 'umber', 'brown', 'tan', 'honey', 'fair']) {
            for (const reader of ['reading', 'finished', 'choosing']) {
                expect(tones({ reader, skinTone })).toEqual([`skin-${skinTone}`]);
            }
            expect(tones({ skinTone })).toEqual([]);
        }
        for (const skinTone of ['green', null, undefined]) {
            expect(tones({ reader: 'reading', skinTone })).toEqual(['skin-brown']);
        }
    });

    describe('tints', () => {
        const RED = { tint: '#7a2430' };
        const flat = (color) => [{ blend: 'color', color }];
        const tints = (look, ...repairs) => model({ completed: repairs, shown: repairs, look }).tints;
        const walls = (...repairs) => {
            const [{ masks }] = tints({ walls: RED, rug: null, booth: null }, ...repairs);
            return [...masks].sort();
        };

        test('with the original look there are no tints', () => {
            expect(model({ completed: ALL, shown: ALL }).tints).toEqual([]);
            expect(tints({ walls: null, rug: null, booth: null }, ...ALL)).toEqual([]);
        });

        test('each group has its own color; the rug and the leather have one mask, whatever is repaired', () => {
            const look = { walls: null, rug: { tint: '#123456' }, booth: { tint: '#654321' } };
            const expected = [
                { group: 'rug', paint: flat('#123456'), masks: ['tint-rug'] },
                { group: 'booth', paint: flat('#654321'), masks: ['leather-booth'] }
            ];
            expect(tints(look)).toEqual(expected);
            expect(tints(look, ...ALL)).toEqual(expected);
            expect(tints({ ...look, walls: RED }, ...ALL).map(({ group, paint }) => [group, paint]))
                .toEqual([['walls', flat(RED.tint)], ['rug', flat('#123456')], ['booth', flat('#654321')]]);
        });

        test('wallpaper uses the ruined mask beside each piece not yet repaired', () => {
            expect(walls(DESK, NOOK, CATALOG)).toEqual(['paper-bookcase-ruined', 'paper-catalog', 'paper-chandelier-ruined',
                'paper-doors-ruined', 'paper-hearth', 'paper-nook', 'paper-walls']);
        });

        test('a finished repair not played yet keeps its ruined mask', () => {
            const [{ masks }] = model({ completed: [DOORS], shown: [], look: { walls: RED } }).tints;
            expect(masks).toContain('paper-doors-ruined');
            expect(masks).not.toContain('paper-doors');
        });

        test('at four repairs the bookcase mask changes, at five every mask is the repaired one', () => {
            expect(walls(DOORS, DESK, NOOK, CATALOG)).toEqual(['paper-bookcase', 'paper-catalog', 'paper-chandelier-ruined',
                'paper-doors', 'paper-hearth', 'paper-nook', 'paper-walls']);
            expect(walls(...ALL)).toEqual(['paper-bookcase', 'paper-catalog', 'paper-chandelier',
                'paper-doors', 'paper-hearth', 'paper-nook', 'paper-walls']);
        });
    });

    test('the reader comes with a sprint; the toe only before the nook is repaired', () => {
        expect(objects()).toEqual([]);
        for (const reader of ['reading', 'finished']) {
            expect(objects({ reader })).toEqual(['reader', 'reader-toe', 'skin-brown']);
            expect(objects({ reader, completed: [DESK], shown: [DESK] })).toEqual(['reader', 'reader-toe', 'skin-brown']);
            // Finished but not played yet: the picture still has the broken booth.
            expect(objects({ reader, completed: [NOOK], shown: [] })).toEqual(['reader', 'reader-toe', 'skin-brown']);
            expect(objects({ reader, completed: [NOOK], shown: [NOOK] })).toEqual(['reader', 'skin-brown']);
        }
    });

    test('a chosen atmosphere shows in the ruined room', () => {
        expect(objects({ atmospheres: ['the-cozy-hearth', 'the-herbalists-nook'] })).toEqual(['fire', 'tea']);
    });

    test.each([
        ['the-excavation', 'excavation'],
        ['the-cozy-hearth', 'fire'],
        ['the-candlight-study', 'candle'],
        ['the-herbalists-nook', 'tea'],
        ['head-in-the-clouds', 'clouds'],
        ['the-soaking-in-nature', 'nature']
    ])('%s is the %s, whatever is repaired', (buff, id) => {
        expect(objects({ atmospheres: [buff] })).toEqual([id]);
        expect(objects({ atmospheres: [buff], completed: ALL, shown: ALL })).toEqual([id]);
    });

    test('the gramophone and the suitcase have no fixed place: they show only where the player puts them', () => {
        expect(objects({ atmospheres: ['the-soundscape-spire', 'the-wanderers-path'] })).toEqual([]);
    });

    test('gnome and moth stand in their own places when put there, whatever is repaired', () => {
        const places = { 'own-gnome': 'garden-gnome', 'own-moth': 'mystical-moth' };
        expect(objects({ places })).toEqual(['gnome', 'moth']);
        expect(objects({ places, completed: ALL, shown: ALL })).toEqual(['gnome', 'moth']);
        expect(objects({ places: { 'own-gnome': 'garden-gnome' } })).toEqual(['gnome']);
        expect(objects({ itemNames: ['Garden Gnome', 'Mystical Moth'], completed: ALL, shown: ALL })).toEqual([]);
    });

    test('an unknown atmosphere id is ignored', () => {
        expect(objects({ atmospheres: ['the-old-one', undefined, 'the-cozy-hearth'] })).toEqual(['fire']);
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
    /** Its objects without the places for the player's things. */
    const pictures = heartRoom.objects.filter(({ spot }) => !spot);
    const inFrame = (n) => n >= 0 && n <= 100;

    test('every layer is painted once, and the reading view is the nook', () => {
        expect(new Set(heartRoom.stack).size).toBe(heartRoom.stack.length);
        expect(heartRoom.over).toEqual([]);
        expect(heartRoom.readingCamera).toBe('nook');
        expect(heartRoom.lights).toBe(LIGHT);
    });

    test('there are five places on the floor, four on the wall and three of their own', () => {
        const ids = (kind) => heartRoom.spots.filter((spot) => spot.kind === kind && !spot.object).map(({ id }) => id);
        expect(ids('floor').sort()).toEqual(['floor-1', 'floor-2', 'floor-3', 'floor-4', 'floor-5']);
        expect(ids('wall')).toEqual(['wall-1', 'wall-2', 'wall-3', 'wall-4']);
        expect(heartRoom.spots.filter(({ object }) => object).map(({ id, only, object, kind }) => [id, only, object, kind])).toEqual([
            ['own-cat', ['tome-bound-cat'], 'cat', 'floor'],
            ['own-gnome', ['garden-gnome'], 'gnome', 'floor'],
            ['own-moth', ['mystical-moth'], 'moth', 'floor']
        ]);
    });

    test('every spot is where the art worker measured it, on the pictures of the Heart', () => {
        // Foot (on a wall: the middle), scale, free width and height. The own places were read off their objects' boxes.
        expect(Object.fromEntries(heartRoom.spots.map(({ id, foot, scale, free }) => [id, [...foot, scale, ...free]]))).toEqual({
            'floor-1': [1185, 1288, 1, 165, 237],
            'floor-2': [716, 1348, 1, 156, 253],
            'floor-3': [530, 1652, 1, 187, 200],
            'floor-4': [1208, 1791, 1, 223, 243],
            'floor-5': [540, 1432, 1, 185, 200],
            'wall-1': [580, 566, 0.82, 180, 232],
            'wall-2': [597, 812, 0.8, 166, 232],
            'wall-3': [797, 578, 0.6, 135, 190],
            'wall-4': [797, 778, 0.6, 135, 190],
            'own-cat': [1124, 1060, 1, 100, 60],
            'own-gnome': [1029, 846, 1, 76, 136],
            'own-moth': [1265, 1344, 1, 90, 80]
        });
    });

    test('no firelight reaches the middle of a floor spot: it lies over the things and would wash them out', () => {
        const embers = Object.values(heartRoom.effects).flatMap((effect) => effect.embers ?? []).map((ember) => ember.map((n) => n * 3.2));
        for (const { id, foot: [x, y], free: [, height] } of heartRoom.spots.filter((spot) => spot.kind === 'floor' && !spot.object)) {
            const reaching = embers.filter(([cx, cy, rx, ry]) => Math.abs(cx - x) < rx && cy + ry > y - height && cy - ry < y);
            expect([id, reaching]).toEqual([id, []]);
        }
    });

    test('an own place is marked where its object is drawn', () => {
        for (const { id, object, foot, free: [width, height] } of heartRoom.spots.filter((spot) => spot.object)) {
            const [left, top, w, h] = heartRoom.figures[object].map((n) => n * 20.48);
            const [x, y] = foot;
            expect([id, x > left && x < left + w, y > top + h / 2 && y <= top + h]).toEqual([id, true, true]);
            expect([id, width >= w, height >= h]).toEqual([id, true, true]);
        }
    });

    test("every spot's name reads well inside a sentence", () => {
        // 'Tome-Bound Cat now stands ...' (PlacePanel.js)
        for (const { name } of heartRoom.spots) expect(name).toMatch(/^(Beside|Right of|In front of|By|Above|On|At) the /);
    });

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

    test('every buff has one object or is a piece, and every object a place', () => {
        const buffs = heartRoom.objects.map(({ buff }) => buff).filter(Boolean);
        expect([...buffs, 'the-soundscape-spire', 'the-wanderers-path'].sort())
            .toEqual(Object.values(atmosphericBuffs).map(({ id }) => id).sort());
        const items = heartRoom.objects.map(({ item }) => item).filter(Boolean);
        expect(new Set(items)).toEqual(new Set(['Garden Gnome', 'Tome-Bound Cat', 'Mystical Moth']));
        items.forEach((item) => expect(allItems).toHaveProperty([item]));
        // Every figure is used once, and nothing is drawn without a place.
        expect(pictures.flatMap(({ files }) => files).sort()).toEqual(Object.keys(heartRoom.figures).sort());
        // The scene waits for the picture named after the object.
        pictures.forEach(({ id, files }) => expect(files).toContain(id));
    });

    const TONES = ['deep', 'umber', 'brown', 'tan', 'honey', 'fair'];

    test('the skin tones and the toe need the reader, and nothing else needs another object', () => {
        expect(heartRoom.objects.filter(({ needs }) => needs).map(({ id, needs }) => [id, needs]))
            .toEqual([...TONES.map((tone) => `skin-${tone}`), 'reader-toe'].map((id) => [id, 'reader']));
    });

    test('every skin tone covers the same place', () => {
        expect(heartRoom.objects.filter(({ skin }) => skin).map(({ id, skin }) => [id, skin]))
            .toEqual(TONES.map((tone) => [`skin-${tone}`, tone]));
        TONES.forEach((tone) => expect(heartRoom.figures[`skin-${tone}`]).toEqual(heartRoom.figures['skin-brown']));
    });

    test('each mask has the box it was cut to; the leather has the nook', () => {
        expect(heartRoom.masks).toEqual({
            'paper-walls': [6.25, 7.1, 87.6, 65.6],
            'tint-rug': [28.906, 70.166, 38.721, 22.754],
            'leather-booth': heartRoom.layers.nook
        });
    });

    test('the two cats stand in for each other, and brown for every other skin tone', () => {
        expect(heartRoom.objects.filter(({ standIn }) => standIn).map(({ id, standIn }) => [id, standIn]))
            .toEqual([...TONES.filter((tone) => tone !== 'brown').map((tone) => [`skin-${tone}`, 'skin-brown']),
                ['cat', 'cat-awake'], ['cat-awake', 'cat']]);
    });

    test('the armchair is the turned one, 40 px to the right of where it first stood', () => {
        // Candidate D (scripts/heart-art/README.md). Moved for the gramophone on floor-2.
        expect(heartRoom.figures.clouds).toEqual([39.361, 57.924, 11.122, 16.051]);
        expect(heartRoom.figures['clouds-shadow']).toEqual([38.041, 56.254, 13.573, 19.148]);
    });

    test('the plants hang near the ceiling, above every floor spot', () => {
        const [, top, , height] = heartRoom.figures.nature.map((n) => n * 20.48);
        for (const { foot: [, y], free: [, tall] } of heartRoom.spots.filter(({ id }) => id.startsWith('floor-'))) {
            expect(y - tall).toBeGreaterThan(top + height);
        }
    });

    test('objects are listed back to front', () => {
        expect(pictures.map(({ id }) => id)).toEqual(['gnome', 'excavation', 'fire', 'candle',
            'reader', ...TONES.map((tone) => `skin-${tone}`), 'reader-toe', 'cat', 'cat-awake', 'tea', 'clouds', 'nature', 'moth']);
    });

    test('every spot but the own places is painted, with the armchair between floor-2 and floor-5', () => {
        const order = heartRoom.objects.map(({ id }) => id);
        expect(heartRoom.objects.filter(({ spot }) => spot).map(({ id }) => id).sort())
            .toEqual(heartRoom.spots.filter(({ object }) => !object).map(({ id }) => id).sort());
        const backToFront = ['floor-2', 'clouds', 'floor-5', 'floor-3', 'floor-4'];
        expect(order.filter((id) => backToFront.includes(id))).toEqual(backToFront);
    });

    test('every effect belongs to an object and lies in the 640-unit view', () => {
        expect(Object.keys(heartRoom.effects).sort()).toEqual(['candle', 'fire', 'tea']);
        const ids = heartRoom.objects.map(({ id }) => id);
        for (const [id, { embers = [], steam, notes }] of Object.entries(heartRoom.effects)) {
            expect(ids).toContain(id);
            const points = [...embers.map(([cx, cy]) => [cx, cy]), steam, notes].filter(Boolean);
            expect(points.length).toBeGreaterThan(0);
            expect(points.flat().every((n) => n > 0 && n < 640)).toBe(true);
            embers.forEach((ember) => expect(ember).toHaveLength(4));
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

    /** An object's picture in the 640-unit view: left, top, right, bottom. */
    const boxOf = (file) => {
        const [left, top, width, height] = heartRoom.figures[file].map((n) => n * 6.4);
        return [left, top, left + width, top + height];
    };

    test('no pin covers an atmosphere or an item', () => {
        const [radius, bob] = [13, 5]; // .heart-pin: drawn and animated by RoomScene and heart-room.css
        const files = heartRoom.objects.filter(({ buff, item }) => buff || item).map(({ id }) => id)
            .filter((id) => !id.startsWith('cat')) // the cat comes with the repaired booth, and so without its pin
            .filter((id) => id !== 'nature'); // six plants in one picture as wide as the room: most of its box is empty
        for (const { pin: [x, y] } of Object.values(heartRoom.projects)) {
            const covered = files.filter((file) => {
                const [left, top, right, bottom] = boxOf(file);
                return x + radius > left && x - radius < right && y + radius > top && y - radius - bob < bottom;
            });
            expect(covered).toEqual([]);
        }
    });

    test('steam comes from the teapot, the only tea thing that is there in the ruined room', () => {
        const [left, top, right, bottom] = boxOf('tea');
        const [x, y] = heartRoom.effects.tea.steam;
        expect(x > left && x < right && y > top && y < bottom).toBe(true);
    });

    test('the desk and chandelier glows lie in the 640-unit view', () => {
        expect(Object.keys(heartRoom.glows).sort()).toEqual(['chandelier', 'desk']);
        for (const [x, y, radius] of Object.values(heartRoom.glows)) {
            expect(radius).toBeGreaterThan(0);
            expect([x - radius, y - radius, x + radius, y + radius].every((n) => n >= 0 && n <= 640)).toBe(true);
        }
    });
});
