/**
 * @jest-environment jsdom
 *
 * Two rooms on one page: the Heart and the made-up test room, each with a RoomController of its own,
 * one sprint session and the small clock. roomController.test.js covers the Heart by itself.
 */
import { RoomController } from '../assets/js/controllers/RoomController.js';
import { heartRoom } from '../assets/js/character-sheet/data.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { createSprintClock } from '../assets/js/components/SprintClock.js';
import { createSprintSession } from '../assets/js/services/sprintSession.js';
import { readRunningSprint } from '../assets/js/services/sprintStore.js';
import { initializeTabs, switchToTab } from '../assets/js/tabs.js';
import { createAtmosphericBuffViewModel } from '../assets/js/viewModels/atmosphericBuffViewModel.js';
import { MEND, SEAL, SWEEP, testRoom, wideTestRoom } from './helpers/testRoom.js';

jest.mock('../assets/js/config/decorConfig.js', () => {
    const real = jest.requireActual('../assets/js/config/decorConfig.js');
    return {
        __esModule: true,
        ...real,
        // Read late: testRoom.js itself imports this file.
        get DECOR_GROUPS() { return [...real.DECOR_GROUPS, ...require('./helpers/testRoom.js').TEST_GROUPS]; }
    };
});
jest.mock('../assets/js/restoration/rooms.js', () => {
    const real = jest.requireActual('../assets/js/restoration/rooms.js');
    const rooms = () => [...real.builtRooms(), require('./helpers/testRoom.js').testRoom];
    const getRoom = (key) => rooms().find((room) => room.key === key) ?? null;
    return {
        __esModule: true,
        ...real,
        builtRooms: rooms,
        getRoom,
        roomOfProject: (id) => require('./helpers/testRoom.js').testRoomOf(id) ?? real.roomOfProject(id),
        roomOfSection: (section) => rooms().find((room) => room.section === section) ?? null,
        sectionOrHeart: (key) => (getRoom(key) ?? getRoom(real.HEART)).section
    };
});

const [DOORS, DESK] = ['restore-grand-entrance', 'repair-front-desk'];
const RED = 'test-walls-red';
const STATUE = 'test-statue-raven';
const KEY = testRoom.key;

let stateAdapter, session, clock, controllers, scenes, created, gate, closed;

const panel = (section) => document.querySelector(`[data-tab-panel="${section}"]`);
const part = (section, name) => panel(section).querySelector(`[data-heart="${name}"]`);
const inTest = (selector) => panel('test-room').querySelector(selector);
const sprintPart = (section, name) => part(section, 'sprint').querySelector(`[data-sprint="${name}"]`);
const heading = (section) => sprintPart(section, 'heading').textContent;
const clockLink = () => document.querySelector('[data-sprint-clock-link]');
const isVisible = (el) => !el.closest('[hidden]');
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
const lastView = (key) => scenes[key].show.mock.calls.at(-1)[0];
const phase = () => session.snapshot().phase;

const flush = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
const advance = async (ms) => {
    await flush();
    for (let left = ms; left > 0; left -= 100) {
        jest.advanceTimersByTime(Math.min(100, left));
        await flush();
    }
};
const readFor = async (minutes) => {
    jest.setSystemTime(Date.now() + minutes * 60_000);
    await advance(300);
};
const goTo = async (section) => { switchToTab(section); await advance(600); };

const complete = (...ids) => ids.forEach((id) => stateAdapter.completeRestorationProject(id));
const finishAndShow = (...ids) => { complete(...ids); stateAdapter.markRepairsShown(ids); };
const own = (...ids) => {
    const list = ids.map((id) => ({ id, price: 60, boughtAt: '2026-12-27T10:00:00.000Z' }));
    stateAdapter.state[STORAGE_KEYS.ROOM_PURCHASES] = list;
    localStorage.setItem(STORAGE_KEYS.ROOM_PURCHASES, JSON.stringify(list));
};

function fakeScene(room) {
    return {
        show: jest.fn(() => Promise.resolve()),
        hasLoaded: jest.fn(() => true),
        lookAt: jest.fn(),
        destroy: jest.fn(),
        room
    };
}

function mount(rooms = [heartRoom, testRoom], dependencies = {}) {
    controllers.forEach((controller) => controller.destroy());
    controllers = rooms.map((room) => new RoomController(stateAdapter, document.querySelector('form'), {
        saveState: jest.fn(),
        sprintSession: session,
        ui: { buildAtmosphereRows: () => createAtmosphericBuffViewModel(stateAdapter.state, '', '') },
        createScene: ({ room: drawn }) => {
            created.push(drawn.key);
            scenes[drawn.key] = fakeScene(drawn);
            return scenes[drawn.key];
        },
        ...dependencies,
        room
    }));
    controllers.forEach((controller) => controller.initialize());
}
/** The test room with the rules plan B will bring. */
const mountGated = () => mount([heartRoom, testRoom], {
    isRoomOpen: jest.fn((key) => gate[key] ?? true),
    closedText: jest.fn((id) => closed[id] ?? null)
});

beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 29, 12, 0));
    localStorage.clear();
    history.replaceState(null, '', '#quests');
    document.body.innerHTML = `<form><div data-tab-panel="quests"></div>${resolveIncludes(
        '{% include character-sheet/tabs/heart.html %}'
        + '{% include character-sheet/room.html section="test-room" title_id="test-room-title" title="The Test Chamber" back="Back to the map" %}'
    )}</form>${resolveIncludes('{% include character-sheet/sprint-clock.html %}')}`;
    [controllers, scenes, created, gate, closed] = [[], {}, [], {}, {}];
    stateAdapter = new StateAdapter({ ...createEmptyCharacterState(), [STORAGE_KEYS.DUSTY_BLUEPRINTS]: 100 });
    session = createSprintSession({ stateAdapter, getForcedBuffIds: () => [] });
    clock = createSprintClock({ root: document.querySelector('[data-sprint-clock]'), session });
    initializeTabs();
    mount();
});

afterEach(() => {
    controllers.forEach((controller) => controller.destroy());
    clock.destroy();
    session.destroy();
    jest.advanceTimersByTime(600);
    jest.restoreAllMocks();
    jest.useRealTimers();
});

describe('two rooms', () => {
    test('a controller only listens to its own section', async () => {
        await goTo('test-room');
        expect(created).toEqual([KEY]);
        expect(lastView(KEY).room).toBe(KEY);
        await goTo('heart');
        expect(created).toEqual([KEY, 'heart']);
        const calls = scenes[KEY].show.mock.calls.length;
        stateAdapter.addDustyBlueprints(5);
        await flush();
        expect(scenes[KEY].show).toHaveBeenCalledTimes(calls);
        expect(lastView('heart').room).toBe('heart');
    });

    test('each panel carries the key of its room, its own title and its own projects', async () => {
        expect(panel('heart').dataset.room).toBe('heart');
        expect(panel('test-room').dataset.room).toBe(KEY);
        for (const [section, name] of [['heart', 'Heart of the Library'], ['test-room', 'The Test Chamber']]) {
            const title = document.getElementById(panel(section).getAttribute('aria-labelledby'));
            expect(panel(section).contains(title)).toBe(true);
            expect(title.textContent).toContain(name);
        }
        await goTo('test-room');
        expect([...panel('test-room').querySelectorAll('.heart-project')].map(({ dataset }) => dataset.projectId)).toEqual([SWEEP, MEND, SEAL]);
        const ids = [...document.querySelectorAll('[id]')].map(({ id }) => id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    test('the way back has the words the room asks for, or the usual ones', () => {
        const back = (section) => panel(section).querySelector('.heart-room__bar a');
        expect(back('heart').textContent).toBe('Back to Restoration');
        expect(back('test-room').textContent).toBe('Back to the map');
        for (const section of ['heart', 'test-room']) expect(back(section).getAttribute('href')).toMatch(/#restoration$/);
    });

    test('one room plays its own repairs only, and looks closer with its own camera', async () => {
        complete(DOORS, SEAL);
        await goTo('test-room');
        await advance(30000);
        expect(stateAdapter.getRoomDecor().shownRepairs).toEqual([SEAL]);
        expect(part('test-room', 'progress').textContent).toBe('1 of 3 projects repaired');
        // It has no candles to light.
        expect(scenes[KEY].show.mock.calls.filter(([, options]) => options?.lightChandelier)).toEqual([]);
        click(part('test-room', 'look'));
        expect(scenes[KEY].lookAt).toHaveBeenLastCalledWith('reading');
        await goTo('heart');
        await advance(30000);
        expect(stateAdapter.getRoomDecor().shownRepairs).toEqual([SEAL, DOORS]);
    });

    test('the theme button is absent for a room with one theme, and roomDecor.theme does not change', async () => {
        stateAdapter.setRoomTheme('light');
        mount();
        await goTo('test-room');
        expect(part('test-room', 'theme')).toBeNull();
        expect(lastView(KEY).theme).toBe('dark');
        stateAdapter.setSkinTone('tan');
        await goTo('heart');
        expect(stateAdapter.getRoomDecor().theme).toBe('light');
        expect(isVisible(part('heart', 'theme'))).toBe(true);
        expect(lastView('heart').theme).toBe('light');
    });

    test("the panel carries the room's ratio", () => {
        const ratioOf = (section) => panel(section).style.getPropertyValue('--room-ratio');
        expect([ratioOf('heart'), ratioOf('test-room')]).toEqual(['1', '1']);
        controllers.find(({ room }) => room.key === KEY).room = { ...testRoom, size: [2720, 1530] };
        controllers.find(({ room }) => room.key === KEY).dressPanel();
        expect(Number(ratioOf('test-room'))).toBeCloseTo(16 / 9, 5);
    });

    test('palette sets the variables on the room only', () => {
        for (const [section, { palette }] of [['heart', heartRoom], ['test-room', testRoom]]) {
            expect(Object.keys(palette)).toHaveLength(8);
            for (const [name, color] of Object.entries(palette)) {
                expect(panel(section).style.getPropertyValue(`--room-${name}`)).toBe(color);
            }
        }
        for (const el of [document.documentElement, document.body, document.querySelector('form'), panel('quests')]) {
            expect(el.getAttribute('style') ?? '').not.toContain('--room-');
        }
    });

    test('a room without a panel on the page does nothing', () => {
        panel('test-room').remove();
        expect(() => { mount(); switchToTab('heart'); }).not.toThrow();
        expect(created).toEqual(['heart']);
    });
});

describe('things in two rooms', () => {
    const RAVEN = { name: 'Raven Familiar', type: 'Familiar' };
    const places = (key) => lastView(key).places.map(({ spot, piece }) => [spot, piece]);

    beforeEach(() => {
        stateAdapter.state[STORAGE_KEYS.EQUIPPED_ITEMS] = [RAVEN];
        mount();
    });

    test('a room other than the Heart starts with nothing, and that is saved on the first visit only', async () => {
        await goTo('test-room');
        expect(places(KEY)).toEqual([]);
        expect(stateAdapter.getPlaced(KEY)).toEqual({});
        expect(stateAdapter.getPlaced('heart')).toBeNull();
    });

    test('an equipped thing can stand in both, and each room keeps its own picks', async () => {
        stateAdapter.setPlaced(KEY, 'floor-1', 'raven-familiar');
        stateAdapter.setPlaced('heart', 'floor-3', 'raven-familiar');
        await goTo('test-room');
        expect(places(KEY)).toEqual([['floor-1', 'raven-familiar']]);
        await goTo('heart');
        expect(places('heart')).toEqual([['floor-3', 'raven-familiar']]);
    });

    test("a repair that opens a room's own place brings its thing there", async () => {
        stateAdapter.setPlaced(KEY, 'floor-1', 'raven-familiar');
        complete(SEAL);
        await goTo('test-room');
        await advance(30000);
        expect(places(KEY)).toEqual([['own-raven', 'raven-familiar']]);
    });

    test('an object of a thing without an own place shows with the thing', async () => {
        finishAndShow(SEAL);
        const spots = testRoom.spots.filter(({ object }) => !object);
        mount([heartRoom, { ...testRoom, spots }]);
        await goTo('test-room');
        expect(lastView(KEY).objects.has('raven')).toBe(true);
    });

    test('an own place can wait for a bought look', async () => {
        finishAndShow(SEAL, MEND);
        const objects = testRoom.objects.map((object) => (object.id === 'raven' ? { ...object, shows: { choice: ['test-statue', STATUE] } } : object));
        mount([heartRoom, { ...testRoom, objects }]);
        stateAdapter.setPlaced(KEY, 'own-raven', 'raven-familiar');
        await goTo('test-room');
        click(part('test-room', 'decorate-open'));
        await advance(600);
        expect(places(KEY)).toEqual([]);
        expect(inTest('[data-place-spot="own-raven"]')).toBeNull();
        own(STATUE);
        stateAdapter.setDecorInUse('test-statue', STATUE);
        await advance(600);
        expect(places(KEY)).toEqual([['own-raven', 'raven-familiar']]);
        expect(inTest('[data-place-spot="own-raven"]')).not.toBeNull();
    });

    test('a room opened by its gate while the player stands before it is placed then', async () => {
        gate[KEY] = false;
        mountGated();
        await goTo('test-room');
        expect(stateAdapter.getPlaced(KEY)).toBeNull();
        gate[KEY] = true;
        complete(DOORS);
        await advance(600);
        expect(stateAdapter.getPlaced(KEY)).toEqual({});
    });
});

describe('a sprint and its room', () => {
    const start = async (section) => { await goTo(section); click(sprintPart(section, 'start')); await advance(600); };

    test('a sprint started in one room shows in the other, and is credited once', async () => {
        const credit = jest.spyOn(stateAdapter, 'creditSprint');
        await start('test-room');
        expect(readRunningSprint().room).toBe(KEY);
        expect(scenes[KEY].lookAt).toHaveBeenLastCalledWith('reading');
        await goTo('heart');
        expect(heading('heart')).toBe('Reading');
        expect(scenes.heart.lookAt).toHaveBeenLastCalledWith('nook');
        await readFor(26);
        expect(phase()).toBe('finished');
        for (const section of ['heart', 'test-room']) expect(heading(section)).toBe('You read for 25 minutes');
        expect(credit).toHaveBeenCalledTimes(1);
        expect(stateAdapter.getReadingSprints()).toHaveLength(1);
    });

    test('one that ends on the way from one room to the other is seen in the second', async () => {
        await start('test-room');
        jest.setSystemTime(Date.now() + 26 * 60_000);
        switchToTab('heart'); // nobody has noticed yet that the time is up
        await advance(600);
        expect(phase()).toBe('finished');
        expect(heading('heart')).toBe('You read for 25 minutes');
        expect(stateAdapter.getPointBalance()).toBe(30);
    });

    test.each([
        ['heart', 'test-room', [heartRoom, testRoom]], ['test-room', 'heart', [heartRoom, testRoom]],
        ['heart', 'test-room', [testRoom, heartRoom]], ['test-room', 'heart', [testRoom, heartRoom]]
    ])('leaving a finished sprint in %s for %s closes it, whichever controller is older', async (from, to, rooms) => {
        mount(rooms);
        const other = panel(to).dataset.room;
        await start(from);
        await readFor(26);
        expect(phase()).toBe('finished');
        await goTo(to);
        expect(phase()).toBe('setup');
        expect(heading(to)).toBe('Read here');
        // The room entered never drew the sprint that was being closed.
        expect(scenes[other].show.mock.calls.filter(([view]) => view.objects.has('reader'))).toEqual([]);
    });

    test('the small clock leads to the room the sprint started in, and is hidden in every room', async () => {
        await start('test-room');
        for (const section of ['test-room', 'heart']) {
            await goTo(section);
            expect(clockLink().hidden).toBe(true);
        }
        await goTo('quests');
        expect(clockLink().hidden).toBe(false);
        expect(clockLink().dataset.navSection).toBe('test-room');
        expect(clockLink().getAttribute('href')).toMatch(/character-sheet\.html#test-room$/);
        click(clockLink());
        expect(panel('test-room').classList.contains('active')).toBe(true);
        expect(heading('test-room')).toBe('Reading');
    });
});

describe('decorating another room', () => {
    const openDecorate = async (...repairs) => {
        finishAndShow(...repairs);
        await goTo('test-room');
        click(part('test-room', 'decorate-open'));
        await advance(600);
    };
    const item = (groupId, id) => inTest(`[data-decor-group="${groupId}"] [data-decor-item="${id}"]`);
    const layers = () => [...lastView(KEY).layers];
    const camera = () => scenes[KEY].lookAt.mock.calls.at(-1)?.[0] ?? 'room';

    test('offers its own groups, and says in its own words what is locked', async () => {
        await openDecorate(MEND);
        expect([...panel('test-room').querySelectorAll('[data-decor-group]')].map(({ dataset }) => dataset.decorGroup))
            .toEqual(['test-walls', 'test-statue', 'test-window']);
        const locked = (id) => inTest(`[data-decor-group="${id}"] [data-decor="locked"]`);
        expect(isVisible(locked('test-walls'))).toBe(false);
        expect(locked('test-statue').textContent).toBe('Seal the vault to choose the statue.');
        expect(locked('test-window').textContent).toBe('Finish 1 repair to choose the window. You have 1.');
    });

    test('a color is laid over the walls; the camera shows the whole room', async () => {
        await openDecorate(MEND);
        click(item('test-walls', RED));
        await flush();
        expect(lastView(KEY).tints[0].paint.map(({ blend }) => blend)).toEqual(['color-dodge', 'multiply']);
        expect(camera()).toBe('room');
    });

    test('a group that swaps pictures passes its item on as a choice, tried or bought', async () => {
        await openDecorate(MEND, SEAL);
        expect(layers()).toContain('statue');
        click(item('test-statue', STATUE));
        await flush();
        expect(camera()).toBe('vault'); // the group's own
        expect(layers()).toContain('statue-raven');
        expect(layers()).not.toContain('statue');
        expect(lastView(KEY).tints).toEqual([]);

        own(STATUE);
        click(item('test-statue', 'original'));
        click(item('test-statue', STATUE));
        await flush();
        expect(stateAdapter.getRoomDecor().inUse['test-statue']).toBe(STATUE);
        click(inTest('[data-decor="done"]'));
        await flush();
        expect(layers()).toContain('statue-raven');
    });

    test('playback asks for the pictures of the choice in use, not of the original', async () => {
        finishAndShow(SEAL);
        own(STATUE);
        stateAdapter.setDecorInUse('test-statue', STATUE);
        complete(MEND);
        await goTo('test-room');
        await advance(30000);
        const asked = scenes[KEY].hasLoaded.mock.calls.flat(2);
        expect(asked).toContain('statue-raven');
        expect(asked).not.toContain('statue');
    });

    test('the reader is seen up close with the reading camera of the room', async () => {
        await openDecorate();
        click(inTest('[data-decor-tone="tan"]'));
        expect(camera()).toBe('reading');
    });
});

describe('a wide room', () => {
    const [NEAR, NEAR_CAMERA] = ['floor-2', 'left'];
    const [FAR, OWN] = ['floor-1', 'own-raven']; // without a camera; own-raven waits for SEAL
    const camera = () => scenes[KEY].lookAt.mock.calls.at(-1)?.[0] ?? 'room';
    const toggle = (id) => inTest(`[data-place-spot="${id}"] [data-place="toggle"]`);
    const openSpot = async (id) => { click(toggle(id)); await advance(600); };
    const openDecorate = async () => {
        click(part('test-room', 'decorate-open'));
        await advance(600);
    };
    const enter = async (room = wideTestRoom) => {
        stateAdapter.state[STORAGE_KEYS.EQUIPPED_ITEMS] = [{ name: 'Raven Familiar', type: 'Familiar' }];
        finishAndShow(SEAL);
        mount([heartRoom, room]);
        await goTo('test-room');
        await openDecorate();
    };

    test('is marked on its panel; one that is nearly square is not', () => {
        const shapeOf = (size) => {
            delete panel('test-room').dataset.shape;
            mount([heartRoom, { ...testRoom, size }]);
            return panel('test-room').dataset.shape;
        };
        expect(shapeOf([2720, 1530])).toBe('wide');
        for (const size of [undefined, [2400, 2000], [1530, 2720]]) expect(shapeOf(size)).toBeUndefined();
        expect(panel('heart').dataset.shape).toBeUndefined();
    });

    test('its two buttons stand after the frame, those of a square room in it', () => {
        mount([heartRoom, wideTestRoom]);
        for (const name of ['look', 'skip']) {
            expect(part('heart', 'frame').contains(part('heart', name))).toBe(true);
            expect(part('test-room', 'frame').contains(part('test-room', name))).toBe(false);
            expect(part('test-room', 'frame').nextElementSibling.contains(part('test-room', name))).toBe(true);
        }
    });

    test("a spot with a camera is looked at through it, one without through the room's", async () => {
        await enter();
        await openSpot(NEAR);
        expect(camera()).toBe(NEAR_CAMERA);
        expect(part('test-room', 'look').textContent).toBe('Whole room');
        await openSpot(FAR);
        expect(camera()).toBe('room');
        await openSpot(NEAR);
        click(part('test-room', 'look'));
        expect(camera()).toBe('room');
        await advance(600);

        // Choosing for it looks at it again.
        const choose = async (index) => {
            click(inTest('[data-place="list"]').querySelectorAll('[data-place="thing"]')[index]);
            await advance(600);
        };
        await choose(1);
        expect(stateAdapter.getPlaced(KEY)).toEqual({ [NEAR]: 'raven-familiar' });
        expect(camera()).toBe(NEAR_CAMERA);
        await openSpot(FAR);
        click(part('test-room', 'look'));
        expect(camera()).toBe('reading');
        await advance(600);
        await choose(1);
        expect(camera()).toBe('room');
    });

    test('closing the spot shows the whole room again', async () => {
        await enter();
        await openSpot(NEAR);
        await openSpot(NEAR);
        expect(camera()).toBe('room');

        await openSpot(NEAR);
        toggle(NEAR).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        expect(toggle(NEAR).getAttribute('aria-expanded')).toBe('false');
        expect(camera()).toBe('room');
        await advance(600);

        await openSpot(NEAR);
        click(part('test-room', 'decorate').querySelector('[data-decor="done"]'));
        await advance(600);
        expect(camera()).toBe('room');
    });

    test('closing it keeps another view the player asked for since', async () => {
        await enter();
        await openSpot(NEAR);
        click(part('test-room', 'decorate').querySelector('[data-decor-tone="tan"]'));
        expect(camera()).toBe('reading');
        await advance(600);
        await openSpot(NEAR);
        expect(camera()).toBe('reading');
    });

    test('a spot that goes away while it is looked at leaves the whole room', async () => {
        await enter({ ...wideTestRoom, spots: wideTestRoom.spots.map((spot) => (spot.id === OWN ? { ...spot, camera: 'left' } : spot)) });
        await openSpot(OWN);
        expect(camera()).toBe('left');
        stateAdapter.state[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = [];
        stateAdapter.setSkinTone('tan');
        await flush();
        expect(toggle(OWN)).toBeNull();
        expect(lastView(KEY).markedSpot).toBeNull();
        expect(camera()).toBe('room');
    });

    test('a sprint that starts with a spot open looks at the reading place', async () => {
        await enter();
        await openSpot(NEAR);
        session.start({ plannedMinutes: 25, atmospheres: [], room: KEY });
        await flush();
        expect(camera()).toBe('reading');
    });
});

describe('a room that is still locked', () => {
    const controls = () => ['frame', 'sprint', 'decorate', 'decorate-open', 'projects', 'progress', 'look'];

    beforeEach(() => {
        gate[KEY] = false;
        mountGated();
    });

    test('shows its name, a message and the way back, and requests no picture', async () => {
        complete(MEND);
        await goTo('test-room');
        await advance(30000);
        const locked = part('test-room', 'locked');
        expect(isVisible(locked)).toBe(true);
        expect(locked.textContent).toContain('The Test Chamber');
        expect(locked.textContent).toContain('This room is still locked.');
        expect(isVisible(inTest('a[data-nav-section="restoration"]'))).toBe(true);
        for (const name of controls()) expect([name, isVisible(part('test-room', name))]).toEqual([name, false]);
        [...panel('test-room').querySelectorAll('button')].forEach((button) => expect(isVisible(button)).toBe(false));
        expect(created).toEqual([]);
        expect(stateAdapter.getRoomDecor().shownRepairs).toEqual([]);
    });

    test('hides the theme button of a room with two themes as well', async () => {
        gate.heart = false;
        await goTo('heart');
        expect(isVisible(part('heart', 'theme'))).toBe(false);
        expect(created).toEqual([]);
    });

    test.each([
        ['a quest is added', () => stateAdapter.addActiveQuests([{ type: 'x' }])],
        ['a quest is finished', () => stateAdapter.emit('completedQuestsChanged', [])]
    ])('opens by itself when %s, and then plays what waits', async (_name, happen) => {
        complete(MEND);
        await goTo('test-room');
        gate[KEY] = true;
        expect(created).toEqual([]);
        happen();
        await flush();
        expect(isVisible(part('test-room', 'locked'))).toBe(false);
        for (const name of ['frame', 'sprint', 'decorate-open', 'projects']) expect(isVisible(part('test-room', name))).toBe(true);
        expect(created).toEqual([KEY]);
        await advance(30000);
        expect(stateAdapter.getRoomDecor().shownRepairs).toEqual([MEND]);
    });

    test('while the player is in it, an open room is not locked again; the next visit asks anew', async () => {
        gate[KEY] = true;
        await goTo('test-room');
        gate[KEY] = false; // a quest between two lists, as when it is being finished
        stateAdapter.addDustyBlueprints(1);
        expect(isVisible(part('test-room', 'frame'))).toBe(true);
        await goTo('quests');
        await goTo('test-room');
        expect(isVisible(part('test-room', 'locked'))).toBe(true);
    });

    test('a sprint that finished elsewhere is not closed by looking into it', async () => {
        session.start({ plannedMinutes: 25, atmospheres: [], room: 'heart' });
        await readFor(26);
        await goTo('test-room');
        await goTo('quests');
        expect(phase()).toBe('finished');
        await goTo('heart');
        expect(heading('heart')).toBe('You read for 25 minutes');
    });

    describe('with a sprint', () => {
        const ended = async () => { click(sprintPart('test-room', 'end')); await advance(600); };
        /** Start one in the room while it is open, and leave; then it is locked. */
        const startThenLock = async () => {
            gate[KEY] = true;
            await goTo('test-room');
            click(sprintPart('test-room', 'start'));
            await advance(600);
            await goTo('quests');
            gate[KEY] = false;
        };

        test('that started in it, the clock leads to it, and it can be ended and closed there', async () => {
            await startThenLock();
            await readFor(2);
            click(clockLink());
            await advance(600);
            expect(isVisible(part('test-room', 'locked'))).toBe(false);
            expect(isVisible(sprintPart('test-room', 'end'))).toBe(true);
            await ended();
            expect(heading('test-room')).toBe('You read for 2 minutes');
            click(sprintPart('test-room', 'again'));
            await advance(600);
            expect(phase()).toBe('setup');
            // Closed: the next visit finds it locked.
            await goTo('quests');
            expect(clockLink().hidden).toBe(true);
            await goTo('test-room');
            expect(isVisible(part('test-room', 'locked'))).toBe(true);
        });

        test('that finished elsewhere, it shows the result, and leaving closes it', async () => {
            await startThenLock();
            await readFor(26);
            click(clockLink());
            await advance(600);
            expect(heading('test-room')).toBe('You read for 25 minutes');
            expect(isVisible(sprintPart('test-room', 'heading'))).toBe(true);
            await goTo('quests');
            expect(phase()).toBe('setup');
            expect(clockLink().hidden).toBe(true);
        });

        test('that is running when the page loads on it, it opens', async () => {
            await startThenLock();
            controllers.forEach((controller) => controller.destroy());
            switchToTab('test-room');
            mountGated();
            await advance(600);
            expect(isVisible(sprintPart('test-room', 'end'))).toBe(true);
        });

        test('that starts and ends in another room, it draws nothing and asks for no picture', async () => {
            await goTo('test-room');
            session.start({ plannedMinutes: 25, atmospheres: [], room: 'heart' });
            await advance(600);
            await readFor(26);
            expect(phase()).toBe('finished');
            session.dismiss();
            await advance(600);
            expect(created).toEqual([]);
            expect(isVisible(part('test-room', 'locked'))).toBe(true);
        });

        test('that another tab starts in it, it opens where the player stands', async () => {
            await goTo('test-room');
            session.start({ plannedMinutes: 25, atmospheres: [], room: KEY });
            await advance(600);
            expect(isVisible(sprintPart('test-room', 'end'))).toBe(true);
            expect(created).toEqual([KEY]);
            expect(scenes[KEY].lookAt).toHaveBeenLastCalledWith('reading');
        });
    });

    test('opened without an event overnight, it is drawn when the player is back', async () => {
        await goTo('test-room');
        gate[KEY] = true;
        jest.setSystemTime(new Date(2026, 11, 30, 9, 0));
        window.dispatchEvent(new Event('focus'));
        await flush();
        expect(isVisible(part('test-room', 'frame'))).toBe(true);
        expect(created).toEqual([KEY]);
    });

    test('marks the panel, so that ＋ leads to a room with a sprint in it', async () => {
        await goTo('test-room');
        expect('roomLocked' in panel('test-room').dataset).toBe(true);
        gate[KEY] = true;
        stateAdapter.addActiveQuests([{ type: 'x' }]);
        expect('roomLocked' in panel('test-room').dataset).toBe(false);
    });
});

describe('a project that may not start yet', () => {
    const TEXT = 'Complete both of this room\u2019s <b>encounters</b> first.';
    const row = (id) => inTest(`.heart-project[data-project-id="${id}"]`);
    const openRow = (id) => click(row(id).querySelector('[aria-expanded]'));

    beforeEach(async () => {
        closed[SEAL] = TEXT;
        closed[MEND] = TEXT;
        mountGated();
        await goTo('test-room');
    });

    test('has the state "closed", no start button, and its text', () => {
        openRow(SEAL);
        expect(row(SEAL).dataset.state).toBe('closed');
        expect(row(SEAL).querySelector('[data-heart-start]')).toBeNull();
        expect(row(SEAL).querySelector('.heart-project__detail').textContent).toContain(TEXT);
        expect(row(SEAL).querySelector('.heart-project__detail b')).toBeNull();
        expect(row(SEAL).querySelector('.heart-project__status').textContent).toBe('Not open yet');
        openRow(SWEEP);
        expect(row(SWEEP).querySelector('[data-heart-start]')).not.toBeNull();
    });

    test('opens with the next event, and a new text replaces the old', () => {
        openRow(SEAL);
        closed[SEAL] = 'One encounter left.';
        stateAdapter.emit('completedQuestsChanged', []);
        expect(row(SEAL).textContent).toContain('One encounter left.');
        delete closed[SEAL];
        stateAdapter.emit('completedQuestsChanged', []);
        expect(row(SEAL).dataset.state).toBe('ready');
        expect(row(SEAL).querySelector('[data-heart-start]')).not.toBeNull();
    });

    test('what is done, or under way, stays as it is', async () => {
        finishAndShow(MEND);
        await flush();
        expect(row(MEND).dataset.state).toBe('repaired');
        complete(SEAL);
        expect(row(SEAL).dataset.state).toBe('waiting');
    });

    test('one whose quest has been started is in progress, not closed', () => {
        // Starting asks the real gate too, and SEAL is a real project: it waits for room 4's encounters.
        stateAdapter.state[STORAGE_KEYS.COMPLETED_QUESTS] = ['Zombies', 'Banshee'].map((encounterName) => (
            { type: '♠ Dungeon Crawl', roomNumber: '4', isEncounter: true, encounterName, prompt: '' }));
        delete closed[SEAL];
        stateAdapter.emit('completedQuestsChanged', []);
        openRow(SEAL);
        click(row(SEAL).querySelector('[data-heart-start]'));
        closed[SEAL] = TEXT;
        stateAdapter.emit('completedQuestsChanged', []);
        expect(row(SEAL).dataset.state).toBe('in-progress');
        expect(row(SEAL).textContent).not.toContain(TEXT);
    });

    test('says why it is closed, not that blueprints are missing', () => {
        openRow(SEAL);
        stateAdapter.spendDustyBlueprints(100);
        expect(row(SEAL).dataset.state).toBe('closed');
        expect(row(SEAL).textContent).toContain(TEXT);
        expect(row(SEAL).textContent).not.toContain('more Dusty Blueprint');
        delete closed[SEAL];
        stateAdapter.emit('completedQuestsChanged', []);
        expect(row(SEAL).dataset.state).toBe('short');
    });

    test('the Heart has the same rule', async () => {
        closed[DESK] = 'Not today.';
        await goTo('heart');
        expect(panel('heart').querySelector(`[data-project-id="${DESK}"]`).dataset.state).toBe('closed');
    });
});
