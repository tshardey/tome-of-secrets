/**
 * @jest-environment jsdom
 *
 * An atmosphere's thing in a spot follows the atmosphere's button on the sprint screen, in every
 * room, like the objects with a fixed place. The save keeps its spot.
 */
import { RoomController } from '../assets/js/controllers/RoomController.js';
import { allItems } from '../assets/js/character-sheet/data.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { getRoom } from '../assets/js/restoration/rooms.js';
import { createSprintSession } from '../assets/js/services/sprintSession.js';
import { initializeTabs, switchToTab } from '../assets/js/tabs.js';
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
