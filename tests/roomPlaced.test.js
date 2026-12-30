/**
 * @jest-environment jsdom
 *
 * roomDecor.placed (schema v26): what stands in each room's spots. Covers the migration, the
 * validator, the three StateAdapter methods, two tabs over one save, and the ways a save comes in.
 */
import { STORAGE_KEYS, createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { SCHEMA_VERSION, resetSchemaWriteGateForTests, validateRoomDecor } from '../assets/js/character-sheet/dataValidator.js';
import { migrateState, migrateToVersion26 } from '../assets/js/character-sheet/dataMigrator.js';
import { StateAdapter, STATE_EVENTS } from '../assets/js/character-sheet/stateAdapter.js';
import { characterState, loadState } from '../assets/js/character-sheet/state.js';
import { partsToSnapshot, snapshotToParts } from '../assets/js/services/saveParts.js';
import { buildLocalSnapshot, writeSnapshotLocally } from '../assets/js/services/saveSnapshot.js';
import { PLAIN_LOOK } from './helpers/plainLook.js';

const VERSION_KEY = 'tomeOfSecrets_schemaVersion';
const [CAT, RAVEN, PAINTING] = ['tome-bound-cat', 'raven-familiar', 'gilded-painting'];
/** A roomDecor as version 25 stored it, with a choice in every field. */
const V25 = {
    theme: 'light', shownRepairs: ['repair-front-desk'],
    inUse: { ...PLAIN_LOOK, walls: 'walls-plum', rug: 'rug-emerald' }, skinTone: 'deep'
};
/** A choice made by a newer version, in a room this one does not have. */
const NEWER = { ...V25, inUse: { ...V25.inUse, 'a-new-group': 'a-new-item' }, placed: { 'a-new-room': { 'floor-9': 'a-new-piece' } } };

const stored = () => JSON.parse(localStorage.getItem('roomDecor'));
const store = (value) => localStorage.setItem('roomDecor', JSON.stringify(value));

/** Two tabs: separate RAM, one shared localStorage. */
let tabA;
let tabB;

beforeEach(() => {
    localStorage.clear();
    resetSchemaWriteGateForTests();
    Object.assign(characterState, createEmptyCharacterState());
    tabA = new StateAdapter(createEmptyCharacterState());
    tabB = new StateAdapter(createEmptyCharacterState());
});

/** Counts writes to the save while `run` runs. */
const writesDuring = (run) => {
    const onWrite = jest.fn();
    window.addEventListener('tos:localStateChanged', onWrite);
    run();
    window.removeEventListener('tos:localStateChanged', onWrite);
    return onWrite.mock.calls.length;
};

describe('version 26 migration', () => {
    test('migrates 25 to 26, keeping theme, repairs, inUse and tone; the migration places nothing', () => {
        const before = JSON.parse(JSON.stringify(V25));
        expect(migrateToVersion26({ roomDecor: V25, books: { a: 1 } })).toEqual({ roomDecor: { ...V25, placed: {} }, books: { a: 1 } });
        expect(migrateState({ roomDecor: V25 }, { fromVersion: 25 }).roomDecor).toEqual({ ...V25, placed: {} });
        expect(V25).toEqual(before);
    });

    test('a missing roomDecor stays missing', () => {
        expect(migrateToVersion26({})).toEqual({});
        expect(migrateState({}, { fromVersion: 25 })).toEqual({});
    });

    test('running it twice changes nothing, and picks already there stay', () => {
        const once = migrateToVersion26({ roomDecor: V25 });
        expect(migrateToVersion26(once)).toEqual(once);
        expect(migrateToVersion26({ roomDecor: NEWER })).toEqual({ roomDecor: NEWER });
    });

    test('loading a version 25 save stores it whole, as not placed yet', async () => {
        localStorage.setItem(VERSION_KEY, '25');
        store(V25);
        await loadState();
        expect(localStorage.getItem(VERSION_KEY)).toBe(String(SCHEMA_VERSION));
        expect(stored()).toEqual({ ...V25, placed: {} });
        expect(new StateAdapter(characterState).getPlaced('heart')).toBeNull();
    });

    test('a version 25 save from a file or the cloud loses nothing', async () => {
        store(V25);
        const parts = snapshotToParts(await buildLocalSnapshot());
        parts.set('state.roomDecor', V25);
        localStorage.clear();
        resetSchemaWriteGateForTests();
        await writeSnapshotLocally(partsToSnapshot(new Map(JSON.parse(JSON.stringify([...parts]))), 25));
        expect(stored()).toEqual({ ...V25, placed: {} });
    });
});

describe('validateRoomDecor keeps what it does not know', () => {
    test('rooms, spots, pieces and groups of a newer version stay', () => {
        expect(validateRoomDecor(NEWER)).toEqual(NEWER);
    });

    test('a known group is still checked, and an unknown one needs an item id', () => {
        const inUse = { walls: 'walls-gold', 'a-new-group': 7, ceiling: '', floor: 'floor-oak' };
        expect(validateRoomDecor({ ...V25, inUse }).inUse).toEqual({ ...PLAIN_LOOK, floor: 'floor-oak' });
        expect(Object.keys(validateRoomDecor({ ...V25, inUse: ['a', 'b'] }).inUse)).toEqual(Object.keys(PLAIN_LOOK));
    });

    test.each([[undefined], [null], [7], ['heart'], [[]], [[{ 'floor-1': CAT }]], [{ heart: 7 }], [{ heart: null }], [{ heart: ['a'] }], [{ '': {} }]])(
        'placed %j becomes {}', (placed) => {
            expect(validateRoomDecor({ ...V25, placed })).toEqual({ ...V25, placed: {} });
        });

    test('nested junk goes, the good picks beside it stay, and an emptied room stays emptied', () => {
        const placed = { heart: { 'floor-1': CAT, 'floor-2': { id: RAVEN }, 'floor-3': 3, 'floor-4': ' ', '': RAVEN }, 4: {} };
        expect(validateRoomDecor({ ...V25, placed }).placed).toEqual({ heart: { 'floor-1': CAT }, 4: {} });
    });

    test('keys named like parts of every object are only keys', () => {
        const placed = JSON.parse('{ "__proto__": { "floor-1": "x" }, "constructor": { "floor-1": "y" } }');
        const out = validateRoomDecor({ ...V25, placed }).placed;
        expect(Object.keys(out).sort()).toEqual(['__proto__', 'constructor']);
        expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
        expect({}['floor-1']).toBeUndefined();
        expect(tabA.getPlaced('constructor')).toBeNull();
        expect(tabA.getPlaced('toString')).toBeNull();
    });

    test('ten thousand entries are kept, and a pick is still made', () => {
        const heart = Object.fromEntries(Array.from({ length: 10000 }, (_, i) => [`spot-${i}`, `piece-${i}`]));
        store({ ...V25, placed: { heart } });
        expect(tabA.setPlaced('heart', 'floor-1', CAT).placed.heart).toEqual({ ...heart, 'floor-1': CAT });
    });
});

describe('setPlaced', () => {
    test('stores, returns and emits the pick; the thing moves; null empties', () => {
        store(V25);
        const onChange = jest.fn();
        tabA.on(STATE_EVENTS.ROOM_DECOR_CHANGED, onChange);
        const decor = tabA.setPlaced('heart', 'floor-1', CAT);
        expect(decor).toEqual({ ...V25, placed: { heart: { 'floor-1': CAT } } });
        expect(stored()).toEqual(decor);
        expect(onChange).toHaveBeenCalledWith(decor);
        tabA.setPlaced('heart', 'wall-1', PAINTING);
        tabA.setPlaced('heart', 'floor-2', CAT);
        expect(tabA.getPlaced('heart')).toEqual({ 'floor-2': CAT, 'wall-1': PAINTING });
        tabA.setPlaced('heart', 'floor-2', null);
        tabA.setPlaced('heart', 'wall-1', null);
        expect(tabA.getPlaced('heart')).toEqual({}); // emptied, which is not "never placed"
        expect(stored().placed).toEqual({ heart: {} });
    });

    test('unknown rooms and groups survive a write', () => {
        store(NEWER);
        tabA.setPlaced('heart', 'floor-1', CAT);
        tabA.setRoomTheme('dark');
        tabA.setDecorInUse('rug', 'original');
        expect(stored()).toEqual({
            ...NEWER, theme: 'dark', inUse: { ...NEWER.inUse, rug: 'original' }, placed: { ...NEWER.placed, heart: { 'floor-1': CAT } }
        });
    });

    test.each([
        ['the same thing again', ['heart', 'floor-1', CAT]], ['an empty spot emptied', ['heart', 'floor-2', null]],
        ['a familiar on the wall', ['heart', 'wall-1', RAVEN]], ['an unknown spot', ['heart', 'floor-9', RAVEN]],
        ['a room that is not built', ['99', 'floor-1', RAVEN]]
    ])('writes nothing when nothing changes: %s', (_name, args) => {
        store({ ...V25, placed: { heart: { 'floor-1': CAT } } });
        const before = stored();
        expect(writesDuring(() => expect(tabA.setPlaced(...args)).toEqual(before))).toBe(0);
        expect(stored()).toEqual(before);
    });

    test('a thing that may not stand there does not make a room "placed"', () => {
        store(V25);
        tabA.setPlaced('heart', 'wall-1', CAT);
        expect(tabA.getPlaced('heart')).toBeNull();
    });

    test('an old tab keeps what another tab has placed', () => {
        tabB.getRoomDecor();
        tabA.setPlaced('heart', 'floor-1', CAT);
        tabB.setPlaced('heart', 'floor-2', RAVEN);
        expect(stored().placed).toEqual({ heart: { 'floor-1': CAT, 'floor-2': RAVEN } });
    });
});

describe('placeOnce', () => {
    test('places a room that never was, also with nothing', () => {
        expect(tabA.getPlaced('heart')).toBeNull();
        expect(tabA.placeOnce('heart', { 'floor-1': CAT }).placed).toEqual({ heart: { 'floor-1': CAT } });
        tabA.placeOnce('4', {});
        expect(stored().placed).toEqual({ heart: { 'floor-1': CAT }, 4: {} });
        expect(tabA.getPlaced('4')).toEqual({});
    });

    test('does nothing when another tab has placed, even if the player emptied the room since', () => {
        tabB.getRoomDecor();
        tabA.placeOnce('heart', { 'floor-1': CAT });
        tabA.setPlaced('heart', 'floor-1', null);
        expect(tabB.state[STORAGE_KEYS.ROOM_DECOR].placed).toEqual({}); // tab B really is stale
        const onChange = jest.fn();
        tabB.on(STATE_EVENTS.ROOM_DECOR_CHANGED, onChange);

        expect(writesDuring(() => expect(tabB.placeOnce('heart', { 'floor-1': RAVEN })).toEqual(stored()))).toBe(0);

        expect(stored().placed).toEqual({ heart: {} });
        expect(tabB.getPlaced('heart')).toEqual({});
        expect(onChange).not.toHaveBeenCalled();
    });
});

test('a refused write leaves RAM as it was', () => {
    localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
    resetSchemaWriteGateForTests();
    tabA.setPlaced('heart', 'floor-1', CAT); // this tab now remembers the current version
    const before = stored();
    const onChange = jest.fn();
    tabA.on(STATE_EVENTS.ROOM_DECOR_CHANGED, onChange);
    localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION + 1)); // a newer build in another tab

    expect(tabA.setPlaced('heart', 'floor-2', RAVEN)).toBeNull();
    expect(tabA.placeOnce('4', {})).toBeNull();
    expect(stored()).toEqual(before);
    expect(tabA.state.roomDecor).toEqual(before);
    expect(onChange).not.toHaveBeenCalled();
});

test('picks survive a cloud round trip', async () => {
    const decor = { ...NEWER, placed: { ...NEWER.placed, heart: { 'floor-1': CAT } } };
    store(decor);
    const parts = snapshotToParts(await buildLocalSnapshot());
    localStorage.clear();
    resetSchemaWriteGateForTests();
    await writeSnapshotLocally(partsToSnapshot(new Map(JSON.parse(JSON.stringify([...parts]))), SCHEMA_VERSION));
    expect(stored()).toEqual(decor);
    expect(characterState.roomDecor).toEqual(decor);
});
