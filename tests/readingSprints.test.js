/**
 * @jest-environment jsdom
 *
 * Schema v24: readingSprints and the atmosphere days' loggedOn dates, and updateStateKeys, the
 * write that changes several keys at once. jsdom has no IndexedDB, so these run its localStorage
 * path; tests/e2e/sprint-save.spec.js covers the IndexedDB transaction in a real browser.
 */
import {
    STORAGE_KEYS,
    CHARACTER_STATE_KEYS,
    LARGE_STATE_KEYS,
    createEmptyCharacterState
} from '../assets/js/character-sheet/storageKeys.js';
import {
    SCHEMA_VERSION,
    resetSchemaWriteGateForTests,
    rememberLoadedSchemaVersion,
    validateCharacterState,
    validateReadingSprints
} from '../assets/js/character-sheet/dataValidator.js';
import { loadAndMigrateState, migrateState, migrateToVersion24 } from '../assets/js/character-sheet/dataMigrator.js';
import { characterState, loadState, saveState } from '../assets/js/character-sheet/state.js';
import { updateStateKeys } from '../assets/js/character-sheet/persistence.js';
import { snapshotToParts, partsToSnapshot } from '../assets/js/services/saveParts.js';
import { buildLocalSnapshot, writeSnapshotLocally } from '../assets/js/services/saveSnapshot.js';
import { createSyncEngine } from '../assets/js/services/syncEngine.js';
import { __setSyncStoreBackendForTests } from '../assets/js/services/syncStore.js';
import { createFakeSyncServer } from './helpers/fakeSyncServer.js';

const VERSION_KEY = 'tomeOfSecrets_schemaVersion';
const HEARTH = 'the-cozy-hearth';
const SPRINT = {
    id: 's1', startedAt: '2026-12-27T18:00:00.000Z', plannedMinutes: 25, minutes: 25,
    finished: true, points: 30, atmospheres: [HEARTH], bookId: 'b1', bookTitle: 'The Star Garden'
};
const SECOND = { ...SPRINT, id: 's2', startedAt: '2026-12-27T20:00:00.000Z' };
const BUFFS = { [HEARTH]: { daysUsed: 3, isActive: true, loggedOn: ['2026-12-26', '2026-12-27'] } };

const stored = (key = 'readingSprints') => JSON.parse(localStorage.getItem(key));
const store = (key, value) => localStorage.setItem(key, JSON.stringify(value));

/** The keys named by tos:localStateChanged while the test runs. */
let announced;
const onChange = (event) => announced.push(event.detail.key);

beforeEach(() => {
    localStorage.clear();
    resetSchemaWriteGateForTests();
    Object.assign(characterState, createEmptyCharacterState());
    announced = [];
    window.addEventListener('tos:localStateChanged', onChange);
});

afterEach(() => {
    window.removeEventListener('tos:localStateChanged', onChange);
    jest.restoreAllMocks();
});

describe('keys', () => {
    test('readingSprints is a large character-state key, empty by default', () => {
        expect(STORAGE_KEYS.READING_SPRINTS).toBe('readingSprints');
        expect(CHARACTER_STATE_KEYS).toContain('readingSprints');
        expect(LARGE_STATE_KEYS.has('readingSprints')).toBe(true);
        expect(createEmptyCharacterState().readingSprints).toEqual([]);
    });

    test('the running sprint and the setup choices stay on this device', async () => {
        expect(STORAGE_KEYS.RUNNING_SPRINT).toBe('runningSprint');
        expect(STORAGE_KEYS.SPRINT_SETUP).toBe('sprintSetup');
        store('runningSprint', { id: 'r1' });
        store('sprintSetup', { plannedMinutes: 45 });

        const { characterState: synced } = (await buildLocalSnapshot()).data;
        for (const key of ['runningSprint', 'sprintSetup']) {
            expect(CHARACTER_STATE_KEYS).not.toContain(key);
            expect(LARGE_STATE_KEYS.has(key)).toBe(false);
            expect(synced).not.toHaveProperty(key);
        }
    });
});

describe('validateReadingSprints', () => {
    test('a good sprint is unchanged, also with no book or a deleted one', () => {
        const list = [SPRINT, { ...SPRINT, id: 's2', bookId: null, bookTitle: null }, { ...SPRINT, id: 's3', bookId: 'gone' }];
        expect(validateReadingSprints(list)).toEqual(list);
    });

    test('the shortest and an early-ended sprint are kept', () => {
        const list = [
            { ...SPRINT, id: 'a', minutes: 1, finished: false, points: 1 },
            { ...SPRINT, id: 'b', minutes: 24, finished: false, points: 0 },
            { ...SPRINT, id: 'c', atmospheres: [] }
        ];
        expect(validateReadingSprints(list)).toEqual(list);
    });

    test('bad entries are dropped and good ones kept', () => {
        expect(validateReadingSprints([SPRINT, null, { ...SPRINT }, { ...SPRINT, id: 'x', startedAt: 'soon' },
            { ...SPRINT, id: 'y', minutes: 0 }, { ...SPRINT, id: 'z', minutes: 26 }])).toEqual([SPRINT]);
        expect(validateReadingSprints('no')).toEqual([]);
        expect(validateReadingSprints(undefined)).toEqual([]);
    });

    test.each([
        ['no id', { id: undefined }],
        ['a blank id', { id: ' ' }],
        ['no start', { startedAt: undefined }],
        ['a start that is only a number', { startedAt: '7' }],
        ['an impossible start', { startedAt: '2026-13-45T00:00:00.000Z' }],
        ['a start on a day that does not exist', { startedAt: '2026-02-30T18:00:00.000Z' }],
        ['a start with no seconds or zone', { startedAt: '2026-12-27T18:00' }],
        ['a start with no zone', { startedAt: '2026-12-27T18:00:00.000' }],
        ['a start in another zone form', { startedAt: '2026-12-27T18:00:00.000+01:00' }],
        ['a part minute', { minutes: 1.5 }],
        ['minutes as text', { minutes: '25' }],
        ['a planned length of 0', { plannedMinutes: 0, minutes: 0 }],
        ['a planned length that is not whole', { plannedMinutes: 25.5 }]
    ])('an entry with %s is dropped', (_name, change) => {
        expect(validateReadingSprints([{ ...SPRINT, ...change }, SECOND])).toEqual([SECOND]);
    });

    test('of two entries with one id the first is kept', () => {
        expect(validateReadingSprints([SPRINT, { ...SPRINT, points: 99 }])).toEqual([SPRINT]);
    });

    test('smaller faults are repaired without losing the sprint', () => {
        expect(validateReadingSprints([{
            ...SPRINT, finished: 'yes', points: -4, atmospheres: [HEARTH, HEARTH, 7, '', 'not-a-buff'], bookId: 3, bookTitle: {}, extra: 1
        }])).toEqual([{
            ...SPRINT, finished: false, points: 0, atmospheres: [HEARTH, 'not-a-buff'], bookId: null, bookTitle: null
        }]);
        expect(validateReadingSprints([{ ...SPRINT, atmospheres: 'all' }])[0].atmospheres).toEqual([]);
    });

    test('validateCharacterState keeps saved sprints', () => {
        expect(validateCharacterState({ readingSprints: [SPRINT] }).readingSprints).toEqual([SPRINT]);
        expect(validateCharacterState({}).readingSprints).toEqual([]);
    });
});

describe('loggedOn', () => {
    test('loggedOn survives validation; bad and repeated dates go', () => {
        const buffs = { [HEARTH]: { daysUsed: 3, isActive: true, loggedOn: ['2026-12-27', 'x', '2026-12-26', '2026-12-27'] } };
        expect(validateCharacterState({ atmosphericBuffs: buffs }).atmosphericBuffs[HEARTH])
            .toEqual({ daysUsed: 3, isActive: true, loggedOn: ['2026-12-26', '2026-12-27'] });
    });

    test.each([[undefined], [null], ['2026-12-27']])('%p becomes an empty list', (loggedOn) => {
        const buffs = { [HEARTH]: { daysUsed: 3, isActive: true, loggedOn } };
        expect(validateCharacterState({ atmosphericBuffs: buffs }).atmosphericBuffs[HEARTH].loggedOn).toEqual([]);
    });
});

describe('version 24 migration', () => {
    const V23 = {
        atmosphericBuffs: { a: { daysUsed: 4, isActive: true } },
        roomDecor: { theme: 'light', shownRepairs: ['repair-front-desk'] }
    };

    test('a version 23 save gains both fields and loses nothing', () => {
        const before = JSON.parse(JSON.stringify(V23));
        const out = migrateToVersion24(V23);
        expect(out).toEqual({
            atmosphericBuffs: { a: { daysUsed: 4, isActive: true, loggedOn: [] } },
            roomDecor: V23.roomDecor,
            readingSprints: []
        });
        expect(migrateToVersion24(out)).toEqual(out);
        expect(V23).toEqual(before); // the input is copied, not changed
    });

    test('sprints and dates already there are kept', () => {
        const state = { atmosphericBuffs: BUFFS, readingSprints: [SPRINT] };
        expect(migrateToVersion24(state)).toEqual(state);
    });

    test('a save with no buffs stays without them (sync migrates parts on their own)', () => {
        expect(migrateToVersion24({})).toEqual({ readingSprints: [] });
    });

    test('migrateState runs it for a version 23 save', () => {
        expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(24);
        const out = migrateState(V23, { fromVersion: 23 });
        expect(out.readingSprints).toEqual([]);
        expect(out.atmosphericBuffs.a.loggedOn).toEqual([]);
    });

    test('loadAndMigrateState reads the stored sprints, and defaults missing ones', () => {
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        expect(loadAndMigrateState().readingSprints).toEqual([]);
        store('readingSprints', [SPRINT]);
        expect(loadAndMigrateState().readingSprints).toEqual([SPRINT]);
    });
});

test('both survive a cloud round trip', async () => {
    store('readingSprints', [SPRINT]);
    store('atmosphericBuffs', BUFFS);
    const parts = snapshotToParts(await buildLocalSnapshot());
    expect(parts.get('state.readingSprints')).toEqual([SPRINT]);

    // Another device: nothing stored yet.
    localStorage.clear();
    resetSchemaWriteGateForTests();
    await writeSnapshotLocally(partsToSnapshot(new Map(JSON.parse(JSON.stringify([...parts]))), SCHEMA_VERSION));
    expect(stored()).toEqual([SPRINT]);
    expect(stored('atmosphericBuffs')).toEqual(BUFFS);
    expect(characterState.readingSprints).toEqual([SPRINT]);
    expect(characterState.atmosphericBuffs).toEqual(BUFFS);
});

describe('save and load', () => {
    const makeForm = () => {
        document.body.innerHTML = '<form id="character-sheet"><input id="level" value="5" /></form>';
        return document.getElementById('character-sheet');
    };

    /** Store a value the moment the page writes `key`: another tab, half-way through this one's load. */
    function storeWhenWriting(key, otherKey, value) {
        const setItem = Storage.prototype.setItem;
        let done = false;
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (name, text) {
            if (name === key && !done) {
                done = true;
                setItem.call(this, otherKey, JSON.stringify(value));
            }
            return setItem.call(this, name, text);
        });
        return () => done;
    }

    test('the bulk save never writes readingSprints', async () => {
        store('readingSprints', [SPRINT]);
        characterState.readingSprints = [];
        await saveState(makeForm());
        expect(stored()).toEqual([SPRINT]);
    });

    test('a reload keeps the sprints and dates, and announces no change to them', async () => {
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        store('readingSprints', [SPRINT]);
        store('atmosphericBuffs', BUFFS);
        await loadState();
        expect(characterState.readingSprints).toEqual([SPRINT]);
        expect(characterState.atmosphericBuffs).toEqual(BUFFS);
        expect(stored()).toEqual([SPRINT]);
        expect(announced).not.toContain('readingSprints');
    });

    test('loading keeps a sprint stored after this tab read its copy', async () => {
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        store('readingSprints', [SPRINT]);
        const happened = storeWhenWriting('books', 'readingSprints', [SPRINT, SECOND]);
        await loadState();
        expect(happened()).toBe(true);
        expect(stored()).toEqual([SPRINT, SECOND]);
        expect(characterState.readingSprints).toEqual([SPRINT, SECOND]);
    });

    test('loading a version 23 save keeps a sprint another tab stored meanwhile', async () => {
        localStorage.setItem(VERSION_KEY, '23');
        store('atmosphericBuffs', { [HEARTH]: { daysUsed: 4, isActive: true } });
        const happened = storeWhenWriting('books', 'readingSprints', [SPRINT]);
        await loadState();
        expect(happened()).toBe(true);
        expect(stored()).toEqual([SPRINT]);
        expect(characterState.readingSprints).toEqual([SPRINT]);
        expect(stored('atmosphericBuffs')).toEqual({ [HEARTH]: { daysUsed: 4, isActive: true, loggedOn: [] } });
        expect(localStorage.getItem(VERSION_KEY)).toBe(String(SCHEMA_VERSION));
    });

    test('loading keeps an atmosphere day another tab stored meanwhile', async () => {
        const days = (daysUsed) => ({ [HEARTH]: { daysUsed, isActive: true, loggedOn: [] } });
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        store('atmosphericBuffs', days(3));
        const happened = storeWhenWriting('learnedAbilities', 'atmosphericBuffs', days(4));
        await loadState();
        expect(happened()).toBe(true);
        expect(stored('atmosphericBuffs')).toEqual(days(4));
        expect(characterState.atmosphericBuffs).toEqual(days(4));
    });

    test('loading an old save stores its migrated atmospheres, not what was stored', async () => {
        localStorage.setItem(VERSION_KEY, '14'); // v15 renames them from display name to id
        store('atmosphericBuffs', { 'The Candlight Study': { daysUsed: 3, isActive: true } });
        await loadState();
        const migrated = { 'the-candlight-study': { daysUsed: 3, isActive: true, loggedOn: [] } };
        expect(stored('atmosphericBuffs')).toEqual(migrated);
        expect(characterState.atmosphericBuffs).toEqual(migrated);
    });

    test('loading writes back repaired atmospheres', async () => {
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        store('atmosphericBuffs', { [HEARTH]: { daysUsed: -2, isActive: true, loggedOn: ['x'] } });
        await loadState();
        const repaired = { [HEARTH]: { daysUsed: 0, isActive: true, loggedOn: [] } };
        expect(stored('atmosphericBuffs')).toEqual(repaired);
        expect(characterState.atmosphericBuffs).toEqual(repaired);
    });

    test('loading writes back a repaired list', async () => {
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        store('readingSprints', [SPRINT, { id: 'broken' }]);
        await loadState();
        expect(stored()).toEqual([SPRINT]);
        expect(characterState.readingSprints).toEqual([SPRINT]);
    });
});

describe('updateStateKeys', () => {
    const DEFAULTS = { atmosphericBuffs: {}, readingSprints: [] };

    test('updateStateKeys changes several keys, announces each and returns the new values', async () => {
        store('readingSprints', [SPRINT]);
        const seen = jest.fn();
        const result = await updateStateKeys(DEFAULTS, (values) => {
            seen(JSON.parse(JSON.stringify(values)));
            return { atmosphericBuffs: BUFFS, readingSprints: [...values.readingSprints, SECOND] };
        });

        // The stored value where there is one, the default where there is none.
        expect(seen.mock.calls).toEqual([[{ atmosphericBuffs: {}, readingSprints: [SPRINT] }]]);
        expect(result).toEqual({ ok: true, values: { atmosphericBuffs: BUFFS, readingSprints: [SPRINT, SECOND] } });
        expect(stored()).toEqual([SPRINT, SECOND]);
        expect(stored('atmosphericBuffs')).toEqual(BUFFS);
        expect(announced).toEqual(['atmosphericBuffs', 'readingSprints']);
    });

    test('a key the update leaves out is not written or announced, but is returned', async () => {
        store('atmosphericBuffs', BUFFS);
        const result = await updateStateKeys(DEFAULTS, () => ({ readingSprints: [SPRINT] }));
        expect(result).toEqual({ ok: true, values: { atmosphericBuffs: BUFFS, readingSprints: [SPRINT] } });
        expect(announced).toEqual(['readingSprints']);
    });

    test('suppressEvents writes without announcing', async () => {
        expect((await updateStateKeys(DEFAULTS, () => ({ readingSprints: [SPRINT] }), true)).ok).toBe(true);
        expect(stored()).toEqual([SPRINT]);
        expect(announced).toEqual([]);
    });

    test('updateStateKeys writes nothing when update returns null', async () => {
        store('readingSprints', [SPRINT]);
        expect(await updateStateKeys(DEFAULTS, () => null))
            .toEqual({ ok: true, values: { atmosphericBuffs: {}, readingSprints: [SPRINT] } });
        expect(stored()).toEqual([SPRINT]);
        expect(localStorage.getItem('atmosphericBuffs')).toBeNull();
        expect(announced).toEqual([]);
    });

    test('updateStateKeys writes nothing when the schema gate is closed', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        rememberLoadedSchemaVersion();
        store('readingSprints', [SPRINT]);
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION + 1)); // a newer build in another tab

        const update = jest.fn(() => ({ readingSprints: [] }));
        expect(await updateStateKeys(DEFAULTS, update)).toEqual({ ok: false, values: null });
        expect(update).not.toHaveBeenCalled();
        expect(stored()).toEqual([SPRINT]);
        expect(announced).toEqual([]);
    });

    test('an update that throws writes nothing and gives ok: false', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        store('readingSprints', [SPRINT]);
        expect(await updateStateKeys(DEFAULTS, () => { throw new Error('no'); })).toEqual({ ok: false, values: null });
        expect(stored()).toEqual([SPRINT]);
        expect(announced).toEqual([]);
    });

    test('an async update is refused, not taken for "no change"', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        expect(await updateStateKeys(DEFAULTS, async () => ({ readingSprints: [SPRINT] }))).toEqual({ ok: false, values: null });
        expect(stored()).toBeNull();
        expect(announced).toEqual([]);
    });

    test('a write that fails stops there: earlier keys in the update stay, later ones are not written', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        const setItem = Storage.prototype.setItem;
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (name, text) {
            if (name === 'readingSprints') throw new Error('full');
            return setItem.call(this, name, text);
        });
        const update = () => ({ atmosphericBuffs: BUFFS, readingSprints: [SPRINT] });
        expect(await updateStateKeys({ readingSprints: [], atmosphericBuffs: {} }, update)).toEqual({ ok: false, values: null });
        expect(stored('atmosphericBuffs')).toEqual(BUFFS);
        expect(stored()).toBeNull();
        expect(announced).toEqual(['atmosphericBuffs']); // what was stored is announced, so sync sees it
    });

    test('a key that does not live in IndexedDB, or was not asked for, is refused', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        store('dustyBlueprints', 42);
        expect(await updateStateKeys({ dustyBlueprints: 0 }, () => ({ dustyBlueprints: 0 }))).toEqual({ ok: false, values: null });
        expect(await updateStateKeys(DEFAULTS, () => ({ readingSprints: [SPRINT], dustyBlueprints: 0 }))).toEqual({ ok: false, values: null });
        expect(stored('dustyBlueprints')).toBe(42);
        expect(stored()).toBeNull();
    });
});

describe('a cloud sync while a sprint is credited', () => {
    const OLD_DAYS = { [HEARTH]: { daysUsed: 2, isActive: true, loggedOn: ['2026-12-26'] } };

    let engine;

    beforeEach(() => {
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        __setSyncStoreBackendForTests(null);
        jest.spyOn(console, 'error').mockImplementation(() => {});
        store('characterSheet', { level: '3' });
        store('readingSprints', [SECOND]);
        store('atmosphericBuffs', OLD_DAYS);
        store('dustyBlueprints', 1);
        Object.assign(characterState, { readingSprints: [SECOND], atmosphericBuffs: OLD_DAYS });
    });

    afterEach(() => engine.stop());

    /** The cloud holds this device's save, plus `changes` from another device. */
    async function cloudWith(changes) {
        const { client, server } = createFakeSyncServer({ schemaVersion: SCHEMA_VERSION });
        server.otherDevice(Object.fromEntries(snapshotToParts(await buildLocalSnapshot())));
        engine = createSyncEngine({ supabase: client, userId: 'u1', reload: jest.fn() });
        return { server, change: () => server.otherDevice(changes) };
    }

    /** Credit SPRINT and its day the moment the sync writes `key` (by default the first state key). */
    function creditDuringWrite(key = 'learnedAbilities') {
        const setItem = Storage.prototype.setItem;
        let credit = null;
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (name, text) {
            if (name === key && credit === null) {
                credit = updateStateKeys({ atmosphericBuffs: {}, readingSprints: [] }, ({ readingSprints }) => ({
                    atmosphericBuffs: BUFFS, readingSprints: [...readingSprints, SPRINT]
                }), true);
            }
            return setItem.call(this, name, text);
        });
        return async () => (await credit)?.ok;
    }

    function expectCredited() {
        expect(stored()).toEqual([SECOND, SPRINT]);
        expect(stored('atmosphericBuffs')).toEqual(BUFFS);
        // In memory too, or this tab's next bulk save would put the old day count back.
        expect(characterState.readingSprints).toEqual([SECOND, SPRINT]);
        expect(characterState.atmosphericBuffs).toEqual(BUFFS);
        expect(stored('dustyBlueprints')).toBe(9); // the cloud's change did arrive
    }

    // learnedAbilities is written before atmosphericBuffs has its turn, books after it.
    test.each(['learnedAbilities', 'books'])('a pull of an unrelated part keeps a sprint and day credited while %s is written', async (key) => {
        const { change } = await cloudWith({ 'state.dustyBlueprints': 9 });
        await engine.pull();
        change();
        const credited = creditDuringWrite(key);
        expect(await engine.pull()).toEqual({ status: 'ok', changedLocal: true });
        expect(await credited()).toBe(true);
        expectCredited();
    });

    test('a first sync that takes an unrelated part keeps them too', async () => {
        const { change } = await cloudWith({ 'state.dustyBlueprints': 9 });
        change();
        const credited = creditDuringWrite();
        await engine.start();
        expect(await credited()).toBe(true);
        expectCredited();
    });

    test('a pull that brings sprints and days writes them', async () => {
        const { change } = await cloudWith({ 'state.readingSprints': [SPRINT], 'state.atmosphericBuffs': BUFFS });
        await engine.pull();
        change();
        expect(await engine.pull()).toEqual({ status: 'ok', changedLocal: true });
        expect(stored()).toEqual([SPRINT]);
        expect(stored('atmosphericBuffs')).toEqual(BUFFS);
        expect(characterState.readingSprints).toEqual([SPRINT]);
        expect(characterState.atmosphericBuffs).toEqual(BUFFS);
    });
});
