/**
 * @jest-environment jsdom
 *
 * An atmosphere's thing in a spot follows the atmosphere's button on the sprint screen, in every
 * room, like the objects with a fixed place. The save keeps its spot. Selecting one without a spot
 * puts it in the first free one, and so does coming into a room with it selected.
 */
import { RoomController } from '../assets/js/controllers/RoomController.js';
import { allItems } from '../assets/js/character-sheet/data.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { getRoom } from '../assets/js/restoration/rooms.js';
import { createSprintSession } from '../assets/js/services/sprintSession.js';
import { initializeTabs, switchToTab } from '../assets/js/tabs.js';
import { toast } from '../assets/js/ui/toast.js';
import { createAtmosphericBuffViewModel } from '../assets/js/viewModels/atmosphericBuffViewModel.js';

const [GRAMOPHONE, SUITCASE, BROOM, TEA] = ['the-soundscape-spire', 'the-wanderers-path', 'the-excavation', 'the-herbalists-nook'];
const [RAVEN, PAINTING] = ['raven-familiar', 'gilded-painting'];
const itemOf = (id) => Object.values(allItems).find((item) => item.id === id);

let stateAdapter, controller, session, scene, room;

const part = (name) => document.querySelector(`[data-tab-panel="${room.section}"] [data-heart="${name}"]`);
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
const flush = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
const advance = async (ms) => {
    await flush();
    for (let left = ms; left > 0; left -= 100) {
        jest.advanceTimersByTime(100);
        await flush();
    }
};
const standing = () => Object.fromEntries(scene.show.mock.calls.at(-1)[0].places.map(({ spot, piece }) => [spot, piece]));
const objects = () => scene.show.mock.calls.at(-1)[0].objects;
const press = async (id) => { click(part('sprint').querySelector(`[data-sprint-atmosphere="${id}"]`)); await advance(600); };
const pressDone = async () => { controller.closeDecorate(); await advance(600); };

async function visit(key, { buffs, selected = [], picks, things = [] }) {
    room = getRoom(key);
    loadHTML('_includes/character-sheet/tabs/heart.html');
    document.body.innerHTML = `<form><div data-tab-panel="restoration"></div>${document.body.innerHTML}</form>`;
    document.querySelector('[data-tab-panel="heart"]').dataset.tabPanel = room.section;
    history.replaceState(null, '', '#restoration');
    initializeTabs();
    const state = {
        ...createEmptyCharacterState(),
        [STORAGE_KEYS.EQUIPPED_ITEMS]: things.map(itemOf),
        [STORAGE_KEYS.ATMOSPHERIC_BUFFS]: Object.fromEntries(buffs.map((id) => [id, { isActive: true, daysUsed: 0, loggedOn: [] }]))
    };
    localStorage.setItem(STORAGE_KEYS.ROOM_DECOR, JSON.stringify({ ...state[STORAGE_KEYS.ROOM_DECOR], placed: { [key]: picks } }));
    stateAdapter = new StateAdapter(state);
    session = createSprintSession({ stateAdapter, getForcedBuffIds: () => [] });
    session.saveSetup({ atmospheres: selected });
    scene = { show: jest.fn(() => Promise.resolve()), hasLoaded: jest.fn(() => true), lookAt: jest.fn(), destroy: jest.fn() };
    controller = new RoomController(stateAdapter, document.querySelector('form'), {
        createScene: () => scene,
        saveState: jest.fn(),
        sprintSession: session,
        ui: { buildAtmosphereRows: () => createAtmosphericBuffViewModel(stateAdapter.state, '', '') },
        room
    });
    controller.initialize();
    switchToTab(room.section);
    await advance(600);
}

beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
});
afterEach(() => {
    controller.destroy();
    session.destroy();
    jest.advanceTimersByTime(600);
    jest.restoreAllMocks();
    jest.useRealTimers();
});

test.each([
    ['the gramophone in the Heart', 'heart', GRAMOPHONE],
    ['the suitcase in the Heart', 'heart', SUITCASE],
    ['the suitcase in the Cursed Tome', '4', SUITCASE],
    ['the broom in the Cursed Tome', '4', BROOM],
    ['the gramophone in the Hall of Whispers', '1', GRAMOPHONE],
    ['the suitcase in the Hall of Whispers', '1', SUITCASE],
    ['the broom in the Hall of Whispers', '1', BROOM]
])('%s goes and comes back with its button, and keeps its spot', async (_name, key, id) => {
    const picks = { 'floor-2': id };
    await visit(key, { buffs: [id, TEA], selected: [id, TEA], picks });
    expect(standing()).toEqual(picks);
    await press(id);
    expect(standing()).toEqual({});
    expect(objects().size).toBeGreaterThan(0); // the tea, still selected
    expect(stateAdapter.getPlaced(key)).toEqual(picks);
    await press(id);
    expect(standing()).toEqual(picks);
});

const placed = () => stateAdapter.getPlaced(room.key);

test.each([
    ['the gramophone in the Heart', 'heart', GRAMOPHONE, 'floor-1'],
    ['the suitcase in the Heart', 'heart', SUITCASE, 'floor-1'],
    ['the suitcase in the Cursed Tome', '4', SUITCASE, 'floor-1'],
    ['the broom in the Cursed Tome', '4', BROOM, 'floor-1'],
    ['the gramophone in the Hall of Whispers', '1', GRAMOPHONE, 'floor-1'],
    ['the suitcase in the Hall of Whispers', '1', SUITCASE, 'floor-1'],
    ['the broom in the Hall of Whispers', '1', BROOM, 'floor-1']
])('%s is placed when selected, and has the same spot after being deselected', async (_name, key, id, spot) => {
    await visit(key, { buffs: [id, TEA], picks: {} });
    await press(TEA);
    expect(placed()).toEqual({});
    await press(id);
    expect(standing()).toEqual({ [spot]: id });
    expect(placed()).toEqual({ [spot]: id });
    await press(id);
    expect(standing()).toEqual({});
    expect(placed()).toEqual({ [spot]: id });
    await press(id);
    expect(standing()).toEqual({ [spot]: id });
});

test.each([['the broom in the Heart', 'heart', BROOM], ['the gramophone in the Cursed Tome', '4', GRAMOPHONE]])(
    '%s has a fixed place and takes no spot', async (_name, key, id) => {
        await visit(key, { buffs: [id], picks: {} });
        await press(id);
        expect(objects().size).toBe(1);
        expect(placed()).toEqual({});
    });

test('a second one does not take the spot that a deselected one will come back to', async () => {
    await visit('heart', { buffs: [GRAMOPHONE, SUITCASE], picks: {} });
    await press(GRAMOPHONE);
    await press(GRAMOPHONE);
    await press(SUITCASE);
    expect(placed()).toEqual({ 'floor-1': GRAMOPHONE, 'floor-2': SUITCASE });
    await press(GRAMOPHONE);
    expect(standing()).toEqual({ 'floor-1': GRAMOPHONE, 'floor-2': SUITCASE });
});

describe('without a free floor spot', () => {
    const HINT = 'No free spot in this room. Make room on Decorate.';
    const FULL = { 'floor-1': RAVEN, 'floor-2': 'tome-bound-cat', 'floor-3': 'garden-gnome', 'floor-4': 'mystical-moth', 'floor-5': 'pocket-dragon' };
    const button = (id) => part('sprint').querySelector(`[data-sprint-atmosphere="${id}"]`);

    test('it is selected, nothing is moved, and its button says so until it is deselected', async () => {
        await visit('heart', { buffs: [GRAMOPHONE, TEA], picks: FULL });
        await press(TEA);
        expect(part('sprint').textContent).not.toContain(HINT);
        await press(GRAMOPHONE);
        expect(session.snapshot().setup.atmospheres).toEqual([TEA, GRAMOPHONE]);
        expect(placed()).toEqual(FULL);
        expect(button(GRAMOPHONE).textContent).toContain(HINT);
        expect(button(TEA).textContent).not.toContain(HINT);
        expect(part('live').textContent).toBe(HINT);
        await press(GRAMOPHONE);
        expect(part('sprint').textContent).not.toContain(HINT);
    });

    test('the button says so on arrival too, and no more once there is room', async () => {
        await visit('heart', { buffs: [GRAMOPHONE], selected: [GRAMOPHONE], picks: FULL });
        expect(placed()).toEqual(FULL);
        expect(button(GRAMOPHONE).textContent).toContain(HINT);
        stateAdapter.setPlaced('heart', 'floor-3', null);
        await flush();
        expect(button(GRAMOPHONE).textContent).not.toContain(HINT);
    });

    test('making room on Decorate places it with Done, as the hint says', async () => {
        await visit('heart', { buffs: [GRAMOPHONE], selected: [GRAMOPHONE], picks: FULL });
        click(part('decorate-open'));
        await advance(600);
        stateAdapter.setPlaced('heart', 'floor-3', null);
        await pressDone();
        expect(placed()).toEqual({ ...FULL, 'floor-3': GRAMOPHONE });
        expect(standing()).toMatchObject({ 'floor-3': GRAMOPHONE });
    });
});

test('one that the player takes out of its spot on Decorate does not come back with Done', async () => {
    await visit('heart', { buffs: [GRAMOPHONE], selected: [GRAMOPHONE], picks: { 'floor-3': GRAMOPHONE } });
    click(part('decorate-open'));
    await advance(600);
    stateAdapter.setPlaced('heart', 'floor-3', null);
    await pressDone();
    expect(placed()).toEqual({});
});

describe('already selected on arrival', () => {
    test.each([['heart', [GRAMOPHONE, SUITCASE]], ['4', [SUITCASE, BROOM]], ['1', [GRAMOPHONE, SUITCASE, BROOM]]])(
        'in room %s each is placed, in the first picture', async (key, ids) => {
            await visit(key, { buffs: ids, selected: ids, picks: {} });
            const expected = Object.fromEntries(ids.map((id, i) => [`floor-${[1, 2, key === 'heart' ? 5 : 3][i]}`, id]));
            expect(standing()).toEqual(expected);
            expect(placed()).toEqual(expected);
            expect(scene.show).toHaveBeenCalledTimes(1);
        });

    test('one that is not selected is not placed', async () => {
        await visit('1', { buffs: [GRAMOPHONE], picks: {} });
        expect(placed()).toEqual({});
    });

    test('during a sprint, those of the sprint are placed', async () => {
        await visit('1', { buffs: [GRAMOPHONE, SUITCASE], picks: {} });
        switchToTab('restoration');
        session.start({ plannedMinutes: 25, atmospheres: [SUITCASE], room: 'heart' });
        session.saveSetup({ atmospheres: [GRAMOPHONE] }); // for the next one
        switchToTab(room.section);
        await advance(600);
        expect(standing()).toEqual({ 'floor-1': SUITCASE });
    });

    test('a spot emptied during the visit stays empty until the next one', async () => {
        await visit('1', { buffs: [GRAMOPHONE], selected: [GRAMOPHONE], picks: { 'floor-3': GRAMOPHONE } });
        stateAdapter.setPlaced('1', 'floor-3', null);
        await flush();
        expect(placed()).toEqual({});
        switchToTab('restoration');
        switchToTab(room.section);
        await advance(600);
        expect(placed()).toEqual({ 'floor-1': GRAMOPHONE });
    });
});

test('when the save refuses, the player is told and the atmosphere stays selected', async () => {
    await visit('heart', { buffs: [GRAMOPHONE], picks: {} });
    jest.spyOn(stateAdapter, 'setPlaced').mockReturnValue(null);
    const error = jest.spyOn(toast, 'error').mockImplementation(() => {});
    await press(GRAMOPHONE);
    expect(error).toHaveBeenCalledTimes(1);
    expect(session.snapshot().setup.atmospheres).toEqual([GRAMOPHONE]);
    expect(standing()).toEqual({});
});

test('familiars and items in spots do not follow any button', async () => {
    const picks = { 'floor-1': RAVEN, 'wall-1': PAINTING };
    await visit('heart', { buffs: [GRAMOPHONE], things: [RAVEN, PAINTING], picks: { ...picks, 'floor-2': GRAMOPHONE } });
    expect(standing()).toEqual(picks);
});

test('Decorate shows what is not selected too, so it can be arranged; Done follows the buttons again', async () => {
    await visit('heart', { buffs: [GRAMOPHONE], picks: { 'floor-2': GRAMOPHONE } });
    expect(standing()).toEqual({});
    click(part('decorate-open'));
    await advance(600);
    expect(standing()).toEqual({ 'floor-2': GRAMOPHONE });
    expect(part('places').querySelector('[data-place-spot="floor-2"] [data-place="holds"]').textContent).toBe('The Soundscape Spire');
    await pressDone();
    expect(standing()).toEqual({});
});

test('a sprint shows those it was started with', async () => {
    await visit('heart', { buffs: [GRAMOPHONE, SUITCASE], selected: [SUITCASE], picks: { 'floor-2': GRAMOPHONE, 'floor-4': SUITCASE } });
    session.start({ plannedMinutes: 25, atmospheres: [SUITCASE], room: 'heart' });
    session.saveSetup({ atmospheres: [GRAMOPHONE] }); // for the next one
    await advance(600);
    expect(standing()).toEqual({ 'floor-4': SUITCASE });
    await session.endEarly();
    await advance(600);
    expect(session.snapshot().phase).toBe('finished');
    expect(standing()).toEqual({ 'floor-4': SUITCASE });
    session.dismiss();
    await advance(600);
    expect(standing()).toEqual({ 'floor-2': GRAMOPHONE });
});
