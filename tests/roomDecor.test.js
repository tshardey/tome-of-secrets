/**
 * @jest-environment jsdom
 *
 * roomDecor (schema v23): the Heart room's theme and the repairs it has already played back, and
 * since v25 the decorations in use and the reader's skin tone. Covers the validator, StateAdapter,
 * two tabs over one save, saveState / loadState, the v23 migration, and the cloud save round trip.
 */
import {
    STORAGE_KEYS,
    CHARACTER_STATE_KEYS,
    LARGE_STATE_KEYS,
    createDefaultRoomDecor,
    createEmptyCharacterState
} from '../assets/js/character-sheet/storageKeys.js';
import {
    SCHEMA_VERSION,
    resetSchemaWriteGateForTests,
    validateCharacterState,
    validateRoomDecor
} from '../assets/js/character-sheet/dataValidator.js';
import { loadAndMigrateState, migrateState, migrateToVersion23 } from '../assets/js/character-sheet/dataMigrator.js';
import { StateAdapter, STATE_EVENTS } from '../assets/js/character-sheet/stateAdapter.js';
import { characterState, loadState, saveState } from '../assets/js/character-sheet/state.js';
import { snapshotToParts, partsToSnapshot } from '../assets/js/services/saveParts.js';
import { buildLocalSnapshot, writeSnapshotLocally } from '../assets/js/services/saveSnapshot.js';
import { PLAIN_LOOK } from './helpers/plainLook.js';

const VERSION_KEY = 'tomeOfSecrets_schemaVersion';
const DESK = 'repair-front-desk';
const LAMPS = 'repair-lamps';
/** The v25 and v26 fields of a room nothing was chosen for. */
const PLAIN = { inUse: PLAIN_LOOK, skinTone: 'brown', placed: {} };
const DEFAULT = { theme: 'dark', shownRepairs: [], ...PLAIN };
const LIGHT_WITH_DESK = { theme: 'light', shownRepairs: [DESK], ...PLAIN };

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

describe('key and defaults', () => {
    test('roomDecor is a small character-state key', () => {
        expect(STORAGE_KEYS.ROOM_DECOR).toBe('roomDecor');
        expect(CHARACTER_STATE_KEYS).toContain('roomDecor');
        expect(LARGE_STATE_KEYS.has('roomDecor')).toBe(false);
        expect(createEmptyCharacterState().roomDecor).toEqual(DEFAULT);
    });

    test('defaults: dark, nothing shown', () => {
        expect(tabA.getRoomDecor()).toEqual(DEFAULT);
    });

    test('each default is its own object', () => {
        const one = createDefaultRoomDecor();
        one.shownRepairs.push(DESK);
        one.inUse.rug = 'rug-emerald';
        expect(createDefaultRoomDecor()).toEqual(DEFAULT);
    });
});

describe('validateRoomDecor', () => {
    test('bad values fall back without losing good ones', () => {
        expect(validateRoomDecor({ theme: 'pink', shownRepairs: ['a', 'a', 7, 'b'] }))
            .toEqual({ theme: 'dark', shownRepairs: ['a', 'b'], ...PLAIN });
        expect(validateRoomDecor({ theme: 'light', shownRepairs: 'a' }))
            .toEqual({ theme: 'light', shownRepairs: [], ...PLAIN });
    });

    test('a chosen look and skin tone are kept', () => {
        const chosen = { ...LIGHT_WITH_DESK, inUse: { ...PLAIN.inUse, walls: 'walls-plum', rug: 'rug-emerald', booth: 'booth-navy' }, skinTone: 'deep', placed: {} };
        expect(validateRoomDecor(chosen)).toEqual(chosen);
    });

    test.each([
        ['unknown', { walls: 'walls-gold', rug: 7, booth: null }],
        ['from another group', { walls: 'rug-emerald', rug: 'booth-navy', booth: 'walls-plum' }],
        ['not an object', 'walls-plum'],
        ['null', null]
    ])('an item in use that is %s becomes the original', (_name, inUse) => {
        expect(validateRoomDecor({ ...LIGHT_WITH_DESK, inUse })).toEqual(LIGHT_WITH_DESK);
    });

    test.each([['green'], [undefined], [3]])('skin tone %p becomes brown', (skinTone) => {
        expect(validateRoomDecor({ ...LIGHT_WITH_DESK, skinTone }).skinTone).toBe('brown');
    });

    test.each([[undefined], [null], ['light'], [[]]])('%p gives the default', (raw) => {
        expect(validateRoomDecor(raw)).toEqual(DEFAULT);
    });

    test('validateCharacterState keeps a saved roomDecor', () => {
        const out = validateCharacterState({ ...createEmptyCharacterState(), roomDecor: LIGHT_WITH_DESK });
        expect(out.roomDecor).toEqual(LIGHT_WITH_DESK);
    });
});

describe('StateAdapter', () => {
    test('setRoomTheme stores the theme, returns the record and emits it', () => {
        const onChange = jest.fn();
        expect(STATE_EVENTS.ROOM_DECOR_CHANGED).toBe('roomDecorChanged');
        tabA.on(STATE_EVENTS.ROOM_DECOR_CHANGED, onChange);

        expect(tabA.setRoomTheme('light')).toEqual({ theme: 'light', shownRepairs: [], ...PLAIN });
        expect(stored()).toEqual({ theme: 'light', shownRepairs: [], ...PLAIN });
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange).toHaveBeenCalledWith({ theme: 'light', shownRepairs: [], ...PLAIN });
    });

    test('markRepairsShown takes the places the repairs changed into the same write, and keeps the other rooms', () => {
        const adapter = new StateAdapter(createEmptyCharacterState());
        adapter.placeOnce('4', { 'floor-1': 'raven-familiar' });
        adapter.placeOnce('heart', { 'floor-1': 'tome-bound-cat' });
        const write = jest.spyOn(Storage.prototype, 'setItem');
        adapter.markRepairsShown(['create-cozy-nooks'], { heart: { 'own-cat': 'tome-bound-cat' } });
        expect(write.mock.calls.filter(([key]) => key === STORAGE_KEYS.ROOM_DECOR)).toHaveLength(1);
        write.mockRestore();
        expect(adapter.getRoomDecor()).toMatchObject({
            shownRepairs: ['create-cozy-nooks'],
            placed: { 4: { 'floor-1': 'raven-familiar' }, heart: { 'own-cat': 'tome-bound-cat' } }
        });
        expect(adapter.getPlaced('heart')).toEqual({ 'own-cat': 'tome-bound-cat' });
    });

    test('markRepairsShown adds to the list, once per id, and emits', () => {
        tabA.setRoomTheme('light');
        tabA.markRepairsShown([DESK]);
        const onChange = jest.fn();
        tabA.on(STATE_EVENTS.ROOM_DECOR_CHANGED, onChange);

        const expected = { theme: 'light', shownRepairs: [DESK, LAMPS], ...PLAIN };
        expect(tabA.markRepairsShown([DESK, LAMPS, LAMPS])).toEqual(expected);
        expect(stored()).toEqual(expected);
        expect(onChange).toHaveBeenCalledWith(expected);
    });

    test.each([[[]], [undefined]])('markRepairsShown(%p) changes nothing', (ids) => {
        store(LIGHT_WITH_DESK);
        expect(tabA.markRepairsShown(ids)).toEqual(LIGHT_WITH_DESK);
        expect(stored()).toEqual(LIGHT_WITH_DESK);
    });

    test('a refused write returns null and leaves storage, RAM and listeners alone', () => {
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        store(LIGHT_WITH_DESK);
        resetSchemaWriteGateForTests();
        tabA.setRoomTheme('light'); // this tab now remembers the current version
        const onChange = jest.fn();
        tabA.on(STATE_EVENTS.ROOM_DECOR_CHANGED, onChange);

        // A newer build in another tab moves the save on.
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION + 1));

        expect(tabA.setRoomTheme('dark')).toBeNull();
        expect(tabA.markRepairsShown([LAMPS])).toBeNull();
        expect(tabA.setDecorInUse('rug', 'rug-emerald')).toBeNull();
        expect(tabA.setSkinTone('deep')).toBeNull();
        expect(stored()).toEqual(LIGHT_WITH_DESK);
        expect(tabA.state.roomDecor).toEqual(LIGHT_WITH_DESK);
        expect(onChange).not.toHaveBeenCalled();
    });

    test('setDecorInUse changes one group, stores it and emits it; original takes it off', () => {
        store({ ...LIGHT_WITH_DESK, inUse: { ...PLAIN.inUse, booth: 'booth-navy' } });
        const onChange = jest.fn();
        tabA.on(STATE_EVENTS.ROOM_DECOR_CHANGED, onChange);

        const expected = { ...LIGHT_WITH_DESK, inUse: { ...PLAIN.inUse, rug: 'rug-emerald', booth: 'booth-navy' } };
        expect(tabA.setDecorInUse('rug', 'rug-emerald')).toEqual(expected);
        expect(stored()).toEqual(expected);
        expect(onChange).toHaveBeenCalledWith(expected);
        expect(tabA.setDecorInUse('rug', 'original').inUse.rug).toBe('original');
    });

    test('an unknown item or group changes no other group', () => {
        store({ ...DEFAULT, inUse: { ...PLAIN.inUse, booth: 'booth-navy' } });
        expect(tabA.setDecorInUse('walls', 'booth-navy').inUse).toEqual({ ...PLAIN.inUse, booth: 'booth-navy' });
        expect(tabA.setDecorInUse('ceiling', 'booth-navy').inUse).toEqual({ ...PLAIN.inUse, booth: 'booth-navy' });
    });

    test('setSkinTone stores the tone', () => {
        expect(tabA.setSkinTone('honey')).toEqual({ ...DEFAULT, skinTone: 'honey' });
        expect(stored().skinTone).toBe('honey');
    });

    test.each([
        ['setRoomTheme', ['light']],
        ['markRepairsShown', [[DESK]]],
        ['setDecorInUse', ['rug', 'rug-emerald']],
        ['setSkinTone', ['deep']]
    ])('%s writes nothing, so nothing goes to the cloud, when the value is already stored', (method, args) => {
        store({ ...LIGHT_WITH_DESK, inUse: { ...PLAIN.inUse, rug: 'rug-emerald' }, skinTone: 'deep' });
        const onWrite = jest.fn();
        const onChange = jest.fn();
        window.addEventListener('tos:localStateChanged', onWrite);
        tabA.on(STATE_EVENTS.ROOM_DECOR_CHANGED, onChange);
        expect(tabA[method](...args)).toEqual(stored());
        window.removeEventListener('tos:localStateChanged', onWrite);
        expect(onWrite).not.toHaveBeenCalled();
        // Another tab may have stored it: this tab still has to draw it.
        expect(onChange).toHaveBeenCalledTimes(1);
    });
});

describe('two tabs over one save', () => {
    test('an old tab changing the theme keeps repairs another tab has shown', () => {
        tabB.getRoomDecor();
        tabA.markRepairsShown([DESK]);
        // Tab B really is stale: its RAM has not seen the repair.
        expect(tabB.state.roomDecor.shownRepairs).toEqual([]);

        tabB.setRoomTheme('light');

        expect(stored()).toEqual(LIGHT_WITH_DESK);
        expect(tabA.getRoomDecor()).toEqual(LIGHT_WITH_DESK);
        expect(tabB.getRoomDecor()).toEqual(LIGHT_WITH_DESK);
    });

    test('an old tab marking a repair keeps the other tab\'s theme and repairs', () => {
        tabB.getRoomDecor();
        tabA.markRepairsShown([DESK]);
        tabA.setRoomTheme('light');

        tabB.markRepairsShown([LAMPS]);

        expect(stored()).toEqual({ theme: 'light', shownRepairs: [DESK, LAMPS], ...PLAIN });
    });

    test('all four setters keep each other\'s fields', () => {
        tabB.getRoomDecor();
        tabA.setDecorInUse('walls', 'walls-plum');
        tabB.setSkinTone('fair');
        tabA.setRoomTheme('light');
        tabB.markRepairsShown([DESK]);
        tabA.setDecorInUse('rug', 'rug-sapphire');
        expect(stored()).toEqual({
            theme: 'light', shownRepairs: [DESK], skinTone: 'fair',
            inUse: { ...PLAIN.inUse, walls: 'walls-plum', rug: 'rug-sapphire' }, placed: {}
        });
    });
});

describe('save and load', () => {
    const makeForm = () => {
        document.body.innerHTML = '<form id="character-sheet"><input id="level" value="5" /></form>';
        return document.getElementById('character-sheet');
    };

    test('the bulk save never writes roomDecor', async () => {
        tabA.markRepairsShown([DESK]);
        characterState[STORAGE_KEYS.ROOM_DECOR] = createDefaultRoomDecor();
        await saveState(makeForm());
        expect(stored().shownRepairs).toEqual([DESK]);
    });

    test('a reload keeps the theme and the shown repairs', async () => {
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        store(LIGHT_WITH_DESK);
        await loadState();
        expect(stored()).toEqual(LIGHT_WITH_DESK);
        expect(characterState.roomDecor).toEqual(LIGHT_WITH_DESK);
    });

    test('loading a version 22 save stores the default and the current version', async () => {
        localStorage.setItem(VERSION_KEY, '22');
        localStorage.setItem('completedRestorationProjects', JSON.stringify([DESK]));
        await loadState();
        expect(stored()).toEqual(DEFAULT);
        expect(characterState.completedRestorationProjects).toEqual([DESK]);
        expect(localStorage.getItem(VERSION_KEY)).toBe(String(SCHEMA_VERSION));
    });
});

describe('version 23 migration', () => {
    test('a version 22 save gains the default and keeps its repairs', () => {
        const out = migrateToVersion23({ completedRestorationProjects: [DESK] });
        expect(out.roomDecor).toMatchObject({ theme: 'dark', shownRepairs: [] });
        expect(out.completedRestorationProjects).toEqual([DESK]);
    });

    test('a roomDecor already there is kept', () => {
        expect(migrateToVersion23({ roomDecor: LIGHT_WITH_DESK }).roomDecor).toEqual(LIGHT_WITH_DESK);
    });

    test('migrateState runs it for a version 22 save', () => {
        expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(23);
        expect(migrateState({}, { fromVersion: 22 }).roomDecor).toEqual(DEFAULT);
    });

    test('loadAndMigrateState reads the stored roomDecor, and defaults a missing one', () => {
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        expect(loadAndMigrateState().roomDecor).toEqual(DEFAULT);
        store(LIGHT_WITH_DESK);
        expect(loadAndMigrateState().roomDecor).toEqual(LIGHT_WITH_DESK);
    });
});

test('it survives a cloud round trip', async () => {
    store(LIGHT_WITH_DESK);
    const parts = snapshotToParts(await buildLocalSnapshot());
    expect(parts.get('state.roomDecor')).toEqual(LIGHT_WITH_DESK);

    // Another device: nothing stored yet.
    localStorage.clear();
    resetSchemaWriteGateForTests();
    const back = partsToSnapshot(new Map(JSON.parse(JSON.stringify([...parts]))), SCHEMA_VERSION);
    expect(back.data.characterState.roomDecor).toEqual(LIGHT_WITH_DESK);
    await writeSnapshotLocally(back);
    expect(stored()).toEqual(LIGHT_WITH_DESK);
    expect(characterState.roomDecor).toEqual(LIGHT_WITH_DESK);
});
