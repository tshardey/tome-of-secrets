/**
 * @jest-environment jsdom
 *
 * The things the player places in the Heart: the first day, choosing on Decorate, and what happens
 * to a spot when its thing comes and goes. The rules by themselves are in placeRules.test.js, the
 * choosing screen in placePanel.test.js, the drawing in roomScenePieces.test.js.
 */
import { RoomController } from '../assets/js/controllers/RoomController.js';
import { allItems, displayPieces, heartRoom } from '../assets/js/character-sheet/data.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { createSprintSession } from '../assets/js/services/sprintSession.js';
import { initializeTabs, switchToTab } from '../assets/js/tabs.js';
import { toast } from '../assets/js/ui/toast.js';
import { createAtmosphericBuffViewModel } from '../assets/js/viewModels/atmosphericBuffViewModel.js';

const NOOK = 'create-cozy-nooks';
const NO_ROOM = 'repair-reading-desks'; // a project that belongs to no room
const [CAT, GNOME, MOTH, RAVEN, PAINTING] = ['tome-bound-cat', 'garden-gnome', 'mystical-moth', 'raven-familiar', 'gilded-painting'];
const [GRAMOPHONE, SUITCASE] = ['the-soundscape-spire', 'the-wanderers-path'];
const itemOf = (id) => Object.values(allItems).find((item) => item.id === id);
const equipped = (...ids) => ids.map(itemOf);
const active = (...ids) => Object.fromEntries(ids.map((id) => [id, { isActive: true, daysUsed: 0 }]));

let stateAdapter, controller, session, scene, pageHidden;

const part = (name) => document.querySelector(`[data-tab-panel="heart"] [data-heart="${name}"]`);
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
const flush = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
const advance = async (ms) => {
    await flush();
    for (let left = ms; left > 0; left -= 100) {
        jest.advanceTimersByTime(Math.min(100, left));
        await flush();
    }
};

const views = () => scene.show.mock.calls.map(([view]) => view);
const lastView = () => views().at(-1);
/** Spot → piece, as the picture last got it. */
const standing = (view = lastView()) => Object.fromEntries(view.places.map(({ spot, piece }) => [spot, piece]));
const placed = () => stateAdapter.getPlaced('heart');
const visit = async () => { switchToTab('heart'); await advance(600); };
const leave = () => switchToTab('restoration');
const setPageHidden = (hidden) => {
    pageHidden = hidden;
    document.dispatchEvent(new Event('visibilitychange'));
};

const spotEl = (id) => part('places').querySelector(`[data-place-spot="${id}"]`);
const toggle = (id) => spotEl(id).querySelector('[data-place="toggle"]');
const holds = (id) => toggle(id).querySelector('[data-place="holds"]').textContent;
const things = () => [...part('places').querySelectorAll('[data-place="thing"]')];
const labels = () => things().map((el) => [...el.querySelectorAll('span')].map((span) => span.textContent).filter(Boolean));
const thing = (name) => things().find((el) => el.textContent.includes(name));
const said = () => part('places').querySelector('[data-place="live"]').textContent.trim();
const decorate = async () => { click(part('decorate-open')); await advance(600); };
const openSpot = async (id) => { click(toggle(id)); await advance(600); };
/** The button's place in the page never moves in jsdom, so wait out the guard against double taps. */
const choose = async (name) => { click(thing(name)); await advance(600); };

/**
 * Load the page with this save. Without `placed` the Heart was never opened with spots before.
 * `selected`: the active atmospheres chosen on the sprint screen.
 */
function load({ things: ids = [], buffs = [], selected = buffs, completed = [], shown = completed, placed: picks, slots = {} } = {}) {
    controller?.destroy();
    session?.destroy();
    localStorage.clear();
    const state = {
        ...createEmptyCharacterState(),
        [STORAGE_KEYS.EQUIPPED_ITEMS]: equipped(...ids),
        [STORAGE_KEYS.ATMOSPHERIC_BUFFS]: active(...buffs),
        [STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS]: completed,
        ...slots
    };
    localStorage.setItem(STORAGE_KEYS.ROOM_DECOR, JSON.stringify({
        ...state[STORAGE_KEYS.ROOM_DECOR], shownRepairs: shown, ...(picks && { placed: { heart: picks } })
    }));
    stateAdapter = new StateAdapter(state);
    mount();
    session.saveSetup({ atmospheres: selected });
}

function mount() {
    session = createSprintSession({ stateAdapter, getForcedBuffIds: () => [] });
    controller = new RoomController(stateAdapter, document.querySelector('form'), {
        createScene: () => scene,
        saveState: jest.fn(),
        sprintSession: session,
        ui: { buildAtmosphereRows: () => createAtmosphericBuffViewModel(stateAdapter.state, '', '') },
        room: heartRoom
    });
    controller.initialize();
}

beforeEach(() => {
    jest.useFakeTimers();
    history.replaceState(null, '', '#restoration');
    loadHTML('_includes/character-sheet/tabs/heart.html');
    document.body.innerHTML = `<form><div data-tab-panel="restoration"></div>${document.body.innerHTML}</form>`;
    pageHidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => pageHidden });
    scene = {
        show: jest.fn(() => Promise.resolve()), hasLoaded: jest.fn(() => true), lookAt: jest.fn(), destroy: jest.fn()
    };
    initializeTabs();
});

afterEach(() => {
    controller.destroy();
    session.destroy();
    [controller, session] = [null, null];
    jest.advanceTimersByTime(600);
    jest.restoreAllMocks();
    jest.useRealTimers();
    delete document.hidden;
});

describe('the first day', () => {
    const SIX = { things: [CAT, GNOME, MOTH, PAINTING], buffs: [GRAMOPHONE, SUITCASE] };
    const IN_PLACE = {
        'own-cat': CAT, 'own-gnome': GNOME, 'own-moth': MOTH, 'floor-2': GRAMOPHONE, 'floor-4': SUITCASE, 'wall-1': PAINTING
    };

    test('all six old things stand in the very first picture, once, and are saved', async () => {
        load({ ...SIX, completed: [NOOK] });
        await visit();
        expect(views()).toHaveLength(1);
        expect(standing()).toEqual(IN_PLACE);
        for (const id of ['cat-awake', 'gnome', 'moth']) expect(lastView().objects.has(id)).toBe(true);
        expect(placed()).toEqual(IN_PLACE);
    });

    test.each([
        ['cat', { things: [CAT] }, { 'own-cat': CAT }],
        ['gnome', { things: [GNOME] }, { 'own-gnome': GNOME }],
        ['moth', { things: [MOTH] }, { 'own-moth': MOTH }],
        ['painting', { things: [PAINTING] }, { 'wall-1': PAINTING }],
        ['gramophone', { buffs: [GRAMOPHONE] }, { 'floor-2': GRAMOPHONE }],
        ['suitcase', { buffs: [SUITCASE] }, { 'floor-4': SUITCASE }]
    ])('the %s by itself', async (_name, save, expected) => {
        load({ ...save, completed: [NOOK] });
        await visit();
        expect(standing()).toEqual(expected);
    });

    test('an atmosphere that is not selected is placed too, and shows once it is', async () => {
        load({ buffs: [GRAMOPHONE], selected: [] });
        await visit();
        expect(placed()).toEqual({ 'floor-2': GRAMOPHONE });
        expect(standing()).toEqual({});
        session.saveSetup({ atmospheres: [GRAMOPHONE] });
        await flush();
        expect(standing()).toEqual({ 'floor-2': GRAMOPHONE });
    });

    test('a thing in a slot is placed too, of whatever project', async () => {
        const slot = (itemName, unlockedFrom) => [{ slotId: 's1', itemName, unlockedFrom }];
        load({ slots: {
            [STORAGE_KEYS.PASSIVE_ITEM_SLOTS]: slot('Garden Gnome', null),
            [STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS]: slot('Mystical Moth', NO_ROOM)
        } });
        await visit();
        expect(standing()).toEqual({ 'own-gnome': GNOME, 'own-moth': MOTH });
    });

    test('with nothing to place it is still the first day only once', async () => {
        load();
        await visit();
        expect(placed()).toEqual({});
        stateAdapter.addEquippedItem(itemOf(GNOME));
        await flush();
        leave();
        await visit();
        expect(standing()).toEqual({});
    });

    test('a spot emptied since stays empty', async () => {
        load({ things: [CAT, GNOME], completed: [NOOK], placed: { 'own-cat': CAT } });
        await visit();
        expect(standing()).toEqual({ 'own-cat': CAT });
    });

    test('before the nooks the cat stands on the floor', async () => {
        load({ things: [CAT] });
        await visit();
        expect(standing()).toEqual({ 'floor-1': CAT });
    });

    test('with the nooks waiting to play, the cat goes to its blanket and is there when they have played', async () => {
        load({ things: [CAT], completed: [NOOK], shown: [] });
        await visit();
        expect(placed()).toEqual({ 'own-cat': CAT });
        expect(standing()).toEqual({});
        await advance(10000);
        expect(standing()).toEqual({ 'own-cat': CAT });
        expect(lastView().objects.has('cat-awake')).toBe(true);
    });

    test('a visit during a running sprint places them too, with the cat asleep', async () => {
        load({ ...SIX, completed: [NOOK] });
        session.start({ plannedMinutes: 25, atmospheres: [GRAMOPHONE, SUITCASE] });
        await visit();
        expect(standing()).toEqual(IN_PLACE);
        expect(lastView().objects.has('cat')).toBe(true);
        expect(scene.lookAt).toHaveBeenLastCalledWith('nook');
    });

    test('in a hidden tab they are there when the page is seen', async () => {
        load({ things: [GNOME] });
        setPageHidden(true);
        await visit();
        expect(views()).toHaveLength(0);
        setPageHidden(false);
        await flush();
        expect(standing(views()[0])).toEqual({ 'own-gnome': GNOME });
    });

    test('when another tab has placed the room first, its picks count', async () => {
        load({ things: [GNOME, MOTH] });
        const decor = stateAdapter.getRoomDecor();
        localStorage.setItem(STORAGE_KEYS.ROOM_DECOR, JSON.stringify({ ...decor, placed: { heart: { 'floor-1': MOTH } } }));
        await visit();
        expect(standing()).toEqual({ 'floor-1': MOTH });
    });

    describe('when the save refuses', () => {
        const refuse = () => jest.spyOn(stateAdapter, 'placeOnce').mockReturnValue(null);

        test('they show for this visit, and the next one tries again', async () => {
            load({ things: [GNOME, MOTH] });
            const refused = refuse();
            await visit();
            expect(standing()).toEqual({ 'own-gnome': GNOME, 'own-moth': MOTH });
            expect(placed()).toBeNull();
            stateAdapter.removeEquippedItem(0);
            await flush();
            expect(standing()).toEqual({ 'own-moth': MOTH });
            leave();
            refused.mockRestore();
            await visit();
            expect(placed()).toEqual({ 'own-moth': MOTH });
        });

        test('the first pick saves the others with it', async () => {
            load({ things: [GNOME, MOTH] });
            const refused = refuse();
            await visit();
            refused.mockRestore();
            await decorate();
            await openSpot('floor-1');
            await choose('Garden Gnome');
            expect(placed()).toEqual({ 'floor-1': GNOME, 'own-moth': MOTH });
            expect(standing()).toEqual({ 'floor-1': GNOME, 'own-moth': MOTH });
        });

        test('a pick refused as well changes nothing and says so', async () => {
            load({ things: [GNOME, MOTH] });
            refuse();
            const error = jest.spyOn(toast, 'error').mockImplementation(() => {});
            await visit();
            await decorate();
            await openSpot('floor-1');
            await choose('Garden Gnome');
            expect(error).toHaveBeenCalledWith("The change couldn't be saved.");
            expect(standing()).toEqual({ 'own-gnome': GNOME, 'own-moth': MOTH });
            expect(placed()).toBeNull();
            expect(said()).toBe('');
        });
    });
});

describe('when the nooks are repaired, the cat takes its blanket', () => {
    const WAITING = { things: [CAT, GNOME], completed: [NOOK], shown: [], placed: { 'floor-1': CAT, 'own-gnome': GNOME } };
    const ON_BLANKET = { 'own-cat': CAT, 'own-gnome': GNOME };
    /** Every version of roomDecor that was written from here on. */
    const recordWrites = () => {
        const write = jest.spyOn(Storage.prototype, 'setItem');
        return () => write.mock.calls.filter(([key]) => key === STORAGE_KEYS.ROOM_DECOR).map(([, value]) => JSON.parse(value));
    };
    afterEach(() => jest.restoreAllMocks());

    test('from the floor, as the repair plays, in the write that records it, and only once', async () => {
        load(WAITING);
        const writes = recordWrites();
        await visit();
        expect(standing()).toEqual({ 'floor-1': CAT, 'own-gnome': GNOME });
        expect(writes()).toEqual([]);
        await advance(10000);
        expect(standing()).toEqual(ON_BLANKET);
        expect(lastView().objects.has('cat-awake')).toBe(true);
        leave();
        await visit();
        await advance(10000);
        // One write: a reload at any moment finds both or neither.
        expect(writes().map(({ shownRepairs, placed: { heart } }) => [shownRepairs, heart])).toEqual([[[NOOK], ON_BLANKET]]);
    });

    test('also from nowhere, and from a slot', async () => {
        load({ ...WAITING, placed: {} });
        await visit();
        await advance(10000);
        expect(placed()).toEqual({ 'own-cat': CAT });

        load({ completed: [NOOK], shown: [], placed: { 'floor-3': CAT },
            slots: { [STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS]: [{ slotId: 's1', itemName: 'Tome-Bound Cat', unlockedFrom: null }] } });
        await visit();
        await advance(10000);
        expect(placed()).toEqual({ 'own-cat': CAT });
    });

    test('with Skip, and with reduced motion', async () => {
        load(WAITING);
        await visit();
        click(part('skip'));
        await flush();
        expect(placed()).toEqual(ON_BLANKET);

        window.matchMedia = jest.fn(() => ({ matches: true }));
        load(WAITING);
        await visit();
        await advance(1000);
        delete window.matchMedia;
        expect(placed()).toEqual(ON_BLANKET);
    });

    test('not when it is not available then, and not by itself later', async () => {
        load({ ...WAITING, things: [GNOME] });
        await visit();
        await advance(10000);
        expect(stateAdapter.getRoomDecor().shownRepairs).toEqual([NOOK]);
        expect(placed()).toEqual(WAITING.placed);
        stateAdapter.state[STORAGE_KEYS.EQUIPPED_ITEMS] = equipped(CAT, GNOME);
        leave();
        await visit();
        await advance(10000);
        expect(standing()).toEqual(WAITING.placed);
    });

    test('it stays where it lies already, and where the player puts it afterwards', async () => {
        load({ ...WAITING, placed: ON_BLANKET });
        await visit();
        await advance(10000);
        expect(placed()).toEqual(ON_BLANKET);
        stateAdapter.setPlaced('heart', 'floor-3', CAT);
        leave();
        await visit();
        await advance(10000);
        expect(placed()).toEqual({ 'own-gnome': GNOME, 'floor-3': CAT });
    });

    test('an old save with the nooks repaired long ago is untouched', async () => {
        load({ ...WAITING, shown: [NOOK] });
        const writes = recordWrites();
        await visit();
        await advance(10000);
        expect(standing()).toEqual(WAITING.placed);
        expect(writes()).toEqual([]);
    });

    test('a later repair does not fetch it from the floor again', async () => {
        const DESK = 'repair-front-desk';
        load({ ...WAITING, completed: [NOOK, DESK], shown: [NOOK] });
        await visit();
        await advance(10000);
        expect(stateAdapter.getRoomDecor().shownRepairs).toEqual([NOOK, DESK]);
        expect(placed()).toEqual(WAITING.placed);
    });

    test('when another tab has played it meanwhile, what the player did there counts', async () => {
        load(WAITING);
        await visit();
        const there = { 'own-gnome': GNOME, 'floor-3': CAT };
        localStorage.setItem(STORAGE_KEYS.ROOM_DECOR, JSON.stringify({
            ...stateAdapter.getRoomDecor(), shownRepairs: [NOOK], placed: { heart: there }
        }));
        await advance(10000);
        expect(placed()).toEqual(there);
    });

    test('a refused write leaves it on the floor, and the next visit plays and tries again', async () => {
        load(WAITING);
        const refused = jest.spyOn(stateAdapter, 'markRepairsShown').mockReturnValue(null);
        await visit();
        await advance(10000);
        expect(standing()).toEqual(WAITING.placed);
        leave();
        refused.mockRestore();
        await visit();
        await advance(10000);
        expect(placed()).toEqual(ON_BLANKET);
    });

    test('after a refused first day, the first places are saved with it', async () => {
        load({ things: [CAT, GNOME] });
        jest.spyOn(stateAdapter, 'placeOnce').mockReturnValue(null);
        await visit();
        expect(standing()).toEqual({ 'floor-1': CAT, 'own-gnome': GNOME });
        stateAdapter.completeRestorationProject(NOOK);
        await advance(10000);
        expect(placed()).toEqual(ON_BLANKET);
        expect(standing()).toEqual(ON_BLANKET);
    });
});

describe('choosing on Decorate', () => {
    test('the list comes and goes with Decorate', async () => {
        load({ things: [CAT], completed: [NOOK] });
        await visit();
        expect(part('places').hidden).toBe(true);
        await decorate();
        expect(part('places').hidden).toBe(false);
        expect(part('decorate').nextElementSibling).toBe(part('places'));
        click(part('decorate').querySelector('[data-decor="done"]'));
        await advance(600);
        expect(part('places').hidden).toBe(true);
    });

    test('every spot is offered under its heading, own places too, and the blanket only after the nooks', async () => {
        load({ things: [CAT] });
        await visit();
        await decorate();
        const ofKind = (kind) => [...part('places').querySelectorAll(`[data-place-kind="${kind}"] [data-place-spot]`)].map((el) => el.dataset.placeSpot);
        expect(ofKind('floor')).toEqual(['floor-1', 'floor-2', 'floor-5', 'floor-3', 'floor-4']);
        expect(ofKind('wall')).toEqual(['wall-1', 'wall-2', 'wall-3', 'wall-4']);
        expect(ofKind('own')).toEqual(['own-gnome', 'own-moth']);
        stateAdapter.completeRestorationProject(NOOK);
        stateAdapter.markRepairsShown([NOOK]);
        await flush();
        expect(ofKind('own')).toEqual(['own-cat', 'own-gnome', 'own-moth']);
    });

    test('opening a spot marks it and shows the whole room; closing it, Done and leaving forget it', async () => {
        load({ things: [CAT], placed: {} });
        await visit();
        await decorate();
        click(part('decorate').querySelector('[data-decor-tone="tan"]'));
        expect(scene.lookAt).toHaveBeenLastCalledWith('nook');
        await advance(600);
        await openSpot('floor-3');
        expect(scene.lookAt).toHaveBeenLastCalledWith('room');
        expect(lastView().markedSpot).toBe('floor-3');
        await openSpot('floor-3');
        expect(lastView().markedSpot).toBeNull();
        await openSpot('floor-3');
        click(part('decorate').querySelector('[data-decor="done"]'));
        await advance(600);
        expect(lastView().markedSpot).toBeNull();
        await decorate();
        expect(things()).toEqual([]);
        await openSpot('floor-3');
        leave();
        await visit();
        expect(lastView().markedSpot).toBeNull();
    });

    test('a choice made from close up shows the whole room again', async () => {
        load({ things: [RAVEN], placed: {} });
        await visit();
        await decorate();
        await openSpot('floor-3');
        click(part('look'));
        expect(scene.lookAt).toHaveBeenLastCalledWith('nook');
        await advance(600);
        await choose('Raven Familiar');
        expect(scene.lookAt).toHaveBeenLastCalledWith('room');
    });

    test('a spot that goes away while its list is open is not marked any more', async () => {
        load({ things: [CAT], completed: [NOOK], placed: {} });
        await visit();
        await decorate();
        await openSpot('own-cat');
        expect(lastView().markedSpot).toBe('own-cat');
        // A cloud save from before the nooks, say.
        localStorage.setItem(STORAGE_KEYS.ROOM_DECOR, JSON.stringify({ ...stateAdapter.getRoomDecor(), shownRepairs: [] }));
        window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.ROOM_DECOR }));
        await flush();
        expect(spotEl('own-cat')).toBeNull();
        expect(lastView().markedSpot).toBeNull();
    });

    test('a destroyed room takes no more choices', async () => {
        load({ things: [RAVEN], placed: {} });
        await visit();
        await decorate();
        await openSpot('floor-1');
        controller.destroy();
        await choose('Raven Familiar');
        expect(placed()).toEqual({});
    });

    test('says where each thing comes from, or where it stands now', async () => {
        const slots = {
            [STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS]: [
                { slotId: 'a', itemName: 'Raven Familiar', unlockedFrom: 'polish-grand-chandelier' },
                { slotId: 'b', itemName: 'Pocket Dragon', unlockedFrom: NO_ROOM }
            ]
        };
        const undrawn = Object.values(allItems).find(({ id, type }) => type === 'Familiar' && !displayPieces.pieces[id]);
        load({ things: [undrawn.id, GNOME, MOTH], buffs: [GRAMOPHONE], selected: [], slots, placed: { 'own-gnome': GNOME, 'floor-1': RAVEN } });
        await visit();
        await decorate();
        await openSpot('floor-1');
        expect(labels()).toEqual([
            ['Leave it empty'],
            ['Raven Familiar', "In this room's slot"],
            ['Pocket Dragon', 'In another slot'],
            ['Garden Gnome', 'Now on the window sill'],
            ['Mystical Moth', 'Equipped'],
            ['The Soundscape Spire', 'Active this month'],
            [undrawn.name, 'No picture yet. Its bonus still works.']
        ]);
        expect(things().map((el) => el.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false', 'false', 'false', 'false', 'false']);
        await openSpot('own-moth');
        expect(labels()).toEqual([['Leave it empty'], ['Mystical Moth', 'Equipped']]);
    });

    test('a thing moves from its own place to the floor and back, and is never in both', async () => {
        load({ things: [CAT], completed: [NOOK] });
        await visit();
        await decorate();
        await openSpot('floor-1');
        await choose('Tome-Bound Cat');
        expect(standing()).toEqual({ 'floor-1': CAT });
        expect(lastView().objects.has('cat-awake')).toBe(false);
        expect(said()).toBe('Tome-Bound Cat now stands beside the tea table.');
        expect(part('live').textContent).toBe('');
        await openSpot('own-cat');
        await choose('Tome-Bound Cat');
        expect(standing()).toEqual({ 'own-cat': CAT });
        expect(lastView().objects.has('cat-awake')).toBe(true);
        await choose('Leave it empty');
        expect(standing()).toEqual({});
        expect(placed()).toEqual({});
    });

    test('a refused choice keeps the room as it is', async () => {
        load({ things: [GNOME] });
        await visit();
        await decorate();
        await openSpot('floor-1');
        jest.spyOn(stateAdapter, 'setPlaced').mockReturnValue(null);
        const error = jest.spyOn(toast, 'error').mockImplementation(() => {});
        await choose('Garden Gnome');
        expect(error).toHaveBeenCalledTimes(1);
        expect(standing()).toEqual({ 'own-gnome': GNOME });
        expect(said()).toBe('');
    });

    test('a sprint that starts closes the list and keeps the things', async () => {
        load({ things: [GNOME] });
        await visit();
        await decorate();
        await openSpot('floor-1');
        session.start({ plannedMinutes: 25, atmospheres: [] });
        await advance(600);
        expect(part('places').hidden).toBe(true);
        expect(lastView().markedSpot).toBeNull();
        expect(standing()).toEqual({ 'own-gnome': GNOME });
    });
});

describe('when a thing is not there any more', () => {
    test('unequipped, its spot is empty at once, nothing moves in, and it comes back', async () => {
        load({ things: [RAVEN, MOTH], placed: { 'floor-1': RAVEN, 'floor-3': MOTH } });
        await visit();
        await decorate();
        await openSpot('floor-1');
        const raven = stateAdapter.removeEquippedItem(0);
        await flush();
        expect(standing()).toEqual({ 'floor-3': MOTH });
        expect(holds('floor-1')).toBe('Raven Familiar, not here now');
        expect(thing('Raven Familiar')).toBeUndefined();
        stateAdapter.addEquippedItem(raven);
        await flush();
        expect(standing()).toEqual({ 'floor-1': RAVEN, 'floor-3': MOTH });
        expect(holds('floor-1')).toBe('Raven Familiar');
    });

    test('a prop leaves when its atmosphere is not active any more', async () => {
        load({ buffs: [GRAMOPHONE], placed: { 'floor-2': GRAMOPHONE } });
        await visit();
        expect(standing()).toEqual({ 'floor-2': GRAMOPHONE });
        stateAdapter.updateAtmosphericBuff(GRAMOPHONE, { isActive: false });
        await flush();
        expect(standing()).toEqual({});
        await decorate();
        expect(holds('floor-2')).toBe('The Soundscape Spire, not here now');
    });

    test('a pick this version does not know leaves the spot empty and is kept', async () => {
        load({ things: [GNOME], placed: { 'floor-1': 'paper-owl', 'attic-9': RAVEN } });
        await visit();
        await decorate();
        expect(holds('floor-1')).toBe('Empty');
        await openSpot('floor-3');
        await choose('Garden Gnome');
        expect(placed()).toEqual({ 'floor-1': 'paper-owl', 'attic-9': RAVEN, 'floor-3': GNOME });
    });
});

describe('another tab', () => {
    const chooseElsewhere = (picks) => {
        const decor = stateAdapter.getRoomDecor();
        localStorage.setItem(STORAGE_KEYS.ROOM_DECOR, JSON.stringify({ ...decor, placed: { heart: picks } }));
        window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.ROOM_DECOR }));
    };

    test("its choice is drawn here", async () => {
        load({ things: [RAVEN], placed: { 'floor-1': RAVEN } });
        await visit();
        chooseElsewhere({ 'floor-4': RAVEN });
        await flush();
        expect(standing()).toEqual({ 'floor-4': RAVEN });
    });

    test('another key in the storage draws nothing', async () => {
        load({ things: [RAVEN], placed: { 'floor-1': RAVEN } });
        await visit();
        const drawn = views().length;
        window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.BOOKS }));
        await flush();
        expect(views()).toHaveLength(drawn);
    });

    test('in a hidden page only once it can be seen, and then one time', async () => {
        load({ things: [RAVEN], placed: { 'floor-1': RAVEN } });
        await visit();
        setPageHidden(true);
        const drawn = views().length;
        chooseElsewhere({ 'floor-4': RAVEN });
        await flush();
        expect(views()).toHaveLength(drawn);
        setPageHidden(false);
        window.dispatchEvent(new Event('focus'));
        await flush();
        expect(views()).toHaveLength(drawn + 1);
        expect(standing()).toEqual({ 'floor-4': RAVEN });
    });
});
