/**
 * @jest-environment jsdom
 *
 * The Cursed Tome, room 4: its real data file, what is for sale in it, and the real RoomController
 * with it. What any room does is tested with the made-up room (rooms.test.js, roomControllerAnyRoom.test.js).
 */
import fs from 'fs';
import path from 'path';
import { cursedTomeRoom as room, displayPieces, heartRoom, restorationProjects } from '../assets/js/character-sheet/data.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { ORIGINAL } from '../assets/js/config/decorConfig.js';
import { RoomController } from '../assets/js/controllers/RoomController.js';
import { closedText, gateSaveOf, isRoomOpen } from '../assets/js/restoration/projectGate.js';
import { getRoom, projectsOfRoom, roomOfSection } from '../assets/js/restoration/rooms.js';
import { groupsOf, lookOf } from '../assets/js/services/decorRules.js';
import { availableThings } from '../assets/js/services/placeRules.js';
import { createSprintSession } from '../assets/js/services/sprintSession.js';
import { initializeTabs, switchToTab } from '../assets/js/tabs.js';
import { createAtmosphericBuffViewModel } from '../assets/js/viewModels/atmosphericBuffViewModel.js';
import { createRoomViewModel, layersAddedBy, visibleLayers } from '../assets/js/viewModels/roomViewModel.js';

const [SWEEP, MEND, VAULT] = ['declutter-cursed-tome', 'repair-cursed-tome', 'seal-cursed-vault'];
const [ANGEL, STAINED] = ['tome-statue-angel', 'tome-window-stained'];
const FURNITURE = ['bookcase', 'cabinet', 'chair', 'statue', 'window'];
const names = (layers) => [...layers].sort();

test('is registered under its key and section, with the three projects of room 4', () => {
    expect(getRoom('4')).toBe(room);
    expect(roomOfSection('cursed-tome')).toBe(room);
    expect(Object.keys(room.projects).sort()).toEqual(projectsOfRoom('4').map(({ id }) => id).sort());
});

describe('the pictures', () => {
    /** The exported files, without .webp: what is uploaded to the room's folder. A new picture is one more name. */
    const FILES = [
        'dark-ruined', 'dark-shell', 'dark-window', 'dark-cabinet', 'dark-bookcase', 'dark-statue', 'dark-chair', 'dark-vault',
        'dark-full', 'dark-window-stained', 'dark-statue-angel', 'dark-clutter', 'dark-glow', 'dark-glow-furniture',
        'stone-walls', 'stone-shell', 'stone-shell-ruined', 'stone-cabinet', 'stone-cabinet-ruined', 'stone-statue', 'stone-statue-ruined',
        'reader', 'reader-shadow', 'skin-deep', 'skin-umber', 'skin-brown', 'skin-tan', 'skin-honey', 'skin-fair',
        'brazier', 'brazier-shadow', 'gramophone', 'gramophone-shadow', 'candle', 'candle-shadow', 'tea', 'tea-shadow',
        'nature', 'nature-shadow'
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
    /** From the plan's table, "The eight mixes". */
    const MIXES = [
        [[], ['clutter']],
        [[SWEEP], ['shell']],
        [[MEND], [...FURNITURE, 'clutter']],
        [[VAULT], ['vault', 'clutter', 'glow']],
        [[SWEEP, MEND], ['shell', ...FURNITURE]],
        [[SWEEP, VAULT], ['shell', 'vault', 'glow']],
        [[MEND, VAULT], [...FURNITURE, 'vault', 'clutter', 'glow', 'glow-furniture']],
        [[SWEEP, MEND, VAULT], ['shell', ...FURNITURE, 'vault', 'full', 'glow', 'glow-furniture']]
    ];

    test.each(MIXES)('%j show exactly the layers in the plan\'s table, in either order', (repairs, extra) => {
        for (const ids of [repairs, [...repairs].reverse()]) {
            expect(names(visibleLayers(room, ids))).toEqual(names(['ruined', ...extra]));
        }
    });

    test('a bought statue and window show only after Repair', () => {
        const choices = { 'tome-statue': ANGEL, 'tome-window': STAINED };
        for (const [repairs, extra] of MIXES) {
            const bought = repairs.includes(MEND) ? ['statue-angel', 'window-stained'] : [];
            expect(names(visibleLayers(room, repairs, choices))).toEqual(names(['ruined', ...extra, ...bought]));
        }
    });

    test('Repair brings its five pieces, and the last step the finished picture', () => {
        expect(names(layersAddedBy(room, MEND, []))).toEqual(FURNITURE);
        expect(names(layersAddedBy(room, SWEEP, [MEND, VAULT]))).toEqual(['full', 'shell']);
    });
});

test('the candle and the cup stand on the table once it is mended, and on the floor before', () => {
    const atmospheres = ['the-candlight-study', 'the-herbalists-nook'];
    const objects = (...done) => [...createRoomViewModel(room, {
        completed: done, shown: done, blueprints: 0, activeQuests: [], itemNames: [], theme: 'dark', atmospheres
    }).objects].sort();
    expect(objects(SWEEP, VAULT)).toEqual(['candle-floor', 'tea-floor']);
    expect(objects(MEND)).toEqual(['candle', 'tea']);
});

test('the ivy has a fixed place under everything, so it takes no spot and is offered for none', () => {
    const NATURE = 'the-soaking-in-nature';
    expect(room.objects[0]).toEqual({ id: 'nature', files: ['nature-shadow', 'nature'], buff: NATURE });
    expect(displayPieces.pieces).not.toHaveProperty(NATURE);
    for (const any of [room, heartRoom]) {
        expect(availableThings(any, { activeBuffs: [NATURE] })).toEqual([]);
    }
    expect(availableThings(room, { activeBuffs: [NATURE, 'the-excavation'] }).map(({ id }) => id)).toEqual(['the-excavation']);
});

test('no glow, flame, steam or note reaches into the free space of a spot', () => {
    const toRoom = (n) => n * 3.2;
    const reach = [
        ...Object.entries(room.glows).map(([id, [x, y, r]]) => [id, x - r, y - r, x + r, y + r]),
        ...Object.entries(room.effects).flatMap(([id, { embers = [], steam, notes, scale = 1 }]) => [
            ...embers.map(([x, y, rx, ry]) => [id, x - rx, y - ry, x + rx, y + ry]),
            ...(steam ? [[id, steam[0] - 4, steam[1] - 27, steam[0] + 5, steam[1] + 2]] : []),
            ...(notes ? [[id, notes[0] - 19 * scale, notes[1] - 39 * scale, notes[0] + 15 * scale, notes[1] + 9 * scale]] : [])
        ])
    ].map(([id, ...box]) => [id, ...box.map(toRoom)]);
    expect(reach.length).toBeGreaterThan(5);
    const touching = room.spots.flatMap(({ id: spot, kind, foot: [x, y], free: [w, h] }) => {
        const top = kind === 'wall' ? y - h / 2 : y - h;
        return reach.filter(([, x1, y1, x2, y2]) => x1 < x + w / 2 && x2 > x - w / 2 && y1 < top + h && y2 > top)
            .map(([id]) => `${id} in ${spot}`);
    });
    expect(touching).toEqual([]);
});

describe('what is for sale', () => {
    const [walls, statue, glass] = groupsOf('4');

    test('four stones for 60 each, one statue and one window for 80 each', () => {
        expect(groupsOf('4').map(({ id, items }) => [id, items.map(({ price }) => price)]))
            .toEqual([['tome-walls', [60, 60, 60, 60]], ['tome-statue', [80]], ['tome-window', [80]]]);
    });

    test('the four colors give four different pairs of layers, with the masks of what is mended', () => {
        const paints = walls.items.map(({ id }) => {
            const look = lookOf('4', { inUse: { 'tome-walls': id }, ownedIds: [id], preview: null, repairedIds: [] });
            const { tints: [tint] } = createRoomViewModel(room, {
                completed: [SWEEP], shown: [SWEEP], blueprints: 0, activeQuests: [], itemNames: [], theme: 'dark', look
            });
            expect(tint.masks).toEqual(['stone-walls', 'stone-shell', 'stone-cabinet-ruined', 'stone-statue-ruined']);
            expect(tint.paint.map(({ blend }) => blend)).toEqual(['color-dodge', 'multiply']);
            return tint.paint.map(({ color }) => color).join();
        });
        expect(new Set(paints).size).toBe(4);
    });

    test('stone waits for nothing; the statue and the window wait for Repair alone', () => {
        const look = (repairedIds) => Object.values(lookOf('4', {
            inUse: { 'tome-walls': 'tome-walls-red', 'tome-statue': ANGEL, 'tome-window': STAINED },
            ownedIds: ['tome-walls-red', ANGEL, STAINED], preview: null, repairedIds
        })).map((item) => item?.id ?? null);
        expect(look([])).toEqual(['tome-walls-red', null, null]);
        expect(look([SWEEP, VAULT])).toEqual(['tome-walls-red', null, null]);
        expect(look([MEND])).toEqual(['tome-walls-red', ANGEL, STAINED]);
        expect([statue, glass].every(({ lockedText }) => !lockedText.includes('{'))).toBe(true);
    });
});

test("the vault's familiar has left the Heart's list and is in this one", () => {
    const save = { familiarSlots: [{ slotId: 'f', itemName: 'Raven Familiar', unlockedFrom: VAULT }] };
    expect(availableThings(heartRoom, save)).toEqual([]);
    expect(availableThings(room, save)).toEqual([expect.objectContaining({
        id: 'raven-familiar', from: 'slot', spots: ['floor-1', 'floor-2', 'floor-3', 'floor-4']
    })]);
});

describe('the palette', () => {
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    /** `share` of one color over another, as color-mix() and opacity do it. */
    const over = (top, under, share) => top.map((v, i) => v * share + under[i] * (1 - share));
    const luminance = (color) => {
        const [r, g, b] = color.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (one, other) => {
        const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a);
        return (light + 0.05) / (dark + 0.05);
    };
    const palette = Object.fromEntries(Object.entries(room.palette).map(([name, hex]) => [name, rgb(hex)]));
    const page = rgb('#3e352f'); // behind every panel
    const panel = over(palette.panel, page, 0.6);
    const chosen = over(palette.edge, panel, 0.22);
    const TEXTS = ['accent', 'text', 'bright', 'muted', 'heading-text'];

    test.each(TEXTS)('%s can be read on the page, a panel, what is chosen, and a list', (name) => {
        for (const background of [page, panel, chosen, palette.panel]) {
            expect(contrast(palette[name], background)).toBeGreaterThanOrEqual(4.5);
        }
    });

    test('both kinds of button can be read, also pointed at', () => {
        for (const face of ['button-face', 'button-end', 'button-hover']) {
            expect(contrast(palette['button-text'], palette[face])).toBeGreaterThanOrEqual(4.5);
        }
        for (const face of ['plain-face', 'plain-end']) expect(contrast(palette.text, palette[face])).toBeGreaterThanOrEqual(4.5);
        for (const face of ['plain-end', 'plain-hover']) expect(contrast(rgb('#f0e6d0'), palette[face])).toBeGreaterThanOrEqual(4.5);
    });

    test('the edge of what is chosen, and of focus, stands out from the page and the panel', () => {
        for (const background of [page, panel, palette.panel]) expect(contrast(palette.edge, background)).toBeGreaterThanOrEqual(3);
    });

    test('each color beyond the eight is a variable of the stylesheet', () => {
        const css = fs.readFileSync(path.join(__dirname, '../assets/css/heart-room.css'), 'utf8');
        const extra = Object.keys(room.palette).filter((name) => !Object.hasOwn(heartRoom.palette, name));
        expect(extra).toHaveLength(10);
        for (const name of extra) {
            expect(room.palette[name]).toMatch(/^#[0-9a-f]{6}$/);
            expect(css).toMatch(new RegExp(`^ {4}--room-${name}: `, 'm')); // its default, the site's
            expect(css).toContain(`var(--room-${name})`);
        }
    });
});

describe('in the real controller', () => {
    let stateAdapter, session, controller, scene;
    const panel = () => document.querySelector('[data-tab-panel="cursed-tome"]');
    const part = (name) => panel().querySelector(`[data-heart="${name}"]`);
    const group = (id) => panel().querySelector(`[data-decor-group="${id}"]`);
    const item = (id) => panel().querySelector(`[data-decor-item="${id}"]`);
    const inGroup = (id, name) => group(id).querySelector(`[data-decor="${name}"]`);
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const flush = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
    const shown = () => [...scene.show.mock.calls.at(-1)[0].layers];
    const camera = () => scene.lookAt.mock.calls.at(-1)[0];
    const finishAndShow = (...ids) => {
        ids.forEach((id) => stateAdapter.completeRestorationProject(id));
        stateAdapter.markRepairsShown(ids);
    };
    const own = (...ids) => {
        const list = ids.map((id) => ({ id, price: 80, boughtAt: '2026-12-27T10:00:00.000Z' }));
        stateAdapter.state[STORAGE_KEYS.ROOM_PURCHASES] = list;
        localStorage.setItem(STORAGE_KEYS.ROOM_PURCHASES, JSON.stringify(list));
    };
    const openDecorate = async () => {
        switchToTab('cursed-tome');
        await flush();
        jest.advanceTimersByTime(600);
        click(part('decorate-open'));
        await flush();
        jest.advanceTimersByTime(600);
    };

    beforeEach(() => {
        jest.useFakeTimers();
        localStorage.clear();
        history.replaceState(null, '', '#quests');
        document.body.innerHTML = `<form><div data-tab-panel="quests"></div>${resolveIncludes('{% include character-sheet/tabs/cursed-tome.html %}')}</form>`;
        stateAdapter = new StateAdapter({ ...createEmptyCharacterState(), [STORAGE_KEYS.DUSTY_BLUEPRINTS]: 100 });
        stateAdapter.addActiveQuests([{ type: '♠ Dungeon Crawl', roomNumber: '4', isEncounter: false, prompt: '' }]);
        session = createSprintSession({ stateAdapter, getForcedBuffIds: () => [] });
        initializeTabs();
        scene = null;
        controller = new RoomController(stateAdapter, document.querySelector('form'), {
            saveState: jest.fn(),
            sprintSession: session,
            ui: { buildAtmosphereRows: () => createAtmosphericBuffViewModel(stateAdapter.state, '', '') },
            isRoomOpen: (key) => isRoomOpen(key, gateSaveOf(stateAdapter)),
            closedText: (id) => closedText(id, gateSaveOf(stateAdapter)),
            createScene: () => {
                scene = { show: jest.fn(() => Promise.resolve()), hasLoaded: jest.fn(() => true), lookAt: jest.fn(), destroy: jest.fn() };
                return scene;
            },
            room
        });
        controller.initialize();
    });

    afterEach(() => {
        controller.destroy();
        session.destroy();
        jest.advanceTimersByTime(600);
        jest.useRealTimers();
    });

    test('before Repair the statue and the window say what they wait for, and a bought one stays out of sight', async () => {
        own(ANGEL, STAINED);
        stateAdapter.setDecorInUse('tome-statue', ANGEL);
        finishAndShow(SWEEP, VAULT);
        await openDecorate();
        for (const id of ['tome-statue', 'tome-window']) {
            expect(inGroup(id, 'open').hidden).toBe(true);
            expect(inGroup(id, 'locked').textContent).toBe(groupsOf('4').find((each) => each.id === id).lockedText);
        }
        expect(inGroup('tome-walls', 'open').hidden).toBe(false);
        expect(shown()).not.toContain('statue-angel');
    });

    test('after Repair both are tried, chosen and put back, each on its own', async () => {
        own(STAINED);
        finishAndShow(MEND);
        await openDecorate();
        expect(inGroup('tome-statue', 'locked').hidden).toBe(true);

        click(item(ANGEL)); // for sale: only tried
        await flush();
        expect(camera()).toBe('chamber');
        expect(shown()).toContain('statue-angel');
        expect(stateAdapter.getRoomDecor().inUse['tome-statue'] ?? ORIGINAL).toBe(ORIGINAL);
        click(inGroup('tome-statue', 'put-back'));
        await flush();
        expect(shown()).not.toContain('statue-angel');

        click(item(STAINED));
        await flush();
        expect(stateAdapter.getRoomDecor().inUse['tome-window']).toBe(STAINED);
        expect(shown()).toEqual(expect.arrayContaining(['window', 'window-stained', 'statue']));
        click(group('tome-window').querySelector('[data-decor-item="original"]'));
        await flush();
        expect(shown()).not.toContain('window-stained');
    });

    test('deleting the dungeon quest closes it for the next visit, unless a step has begun', async () => {
        const visit = async () => { switchToTab('quests'); switchToTab('cursed-tome'); await flush(); return part('locked').hidden; };
        expect(await visit()).toBe(true);
        stateAdapter.state[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = [];
        expect(await visit()).toBe(false);
        stateAdapter.completeRestorationProject(SWEEP);
        expect(await visit()).toBe(true);
    });

    test('the vault says that both encounters come first; the other two can start', async () => {
        switchToTab('cursed-tome');
        await flush();
        const row = (id) => panel().querySelector(`.heart-project[data-project-id="${id}"]`);
        expect([SWEEP, MEND, VAULT].map((id) => row(id).dataset.state)).toEqual(['ready', 'ready', 'closed']);
        expect(row(VAULT).textContent).toContain("Complete both of this room's encounters first.");
        expect(row(MEND).textContent).toContain(restorationProjects[MEND].name);
    });
});
