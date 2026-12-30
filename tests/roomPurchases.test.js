/**
 * @jest-environment jsdom
 *
 * roomPurchases (schema v25): decorations bought with reading points. Covers the validator, the
 * migration, buying from one tab and from two, saveState / loadState and the cloud round trip.
 * jsdom has no IndexedDB, so these run updateStateKeys' localStorage path;
 * tests/e2e/room-purchases.spec.js proves the transaction in a real browser.
 */
import {
    STORAGE_KEYS, CHARACTER_STATE_KEYS, LARGE_STATE_KEYS, TRANSACTION_KEYS, createEmptyCharacterState
} from '../assets/js/character-sheet/storageKeys.js';
import {
    SCHEMA_VERSION, rememberLoadedSchemaVersion, resetSchemaWriteGateForTests, validateCharacterState, validateRoomPurchases
} from '../assets/js/character-sheet/dataValidator.js';
import { loadAndMigrateState, migrateState, migrateToVersion25 } from '../assets/js/character-sheet/dataMigrator.js';
import { characterState, loadState, saveState } from '../assets/js/character-sheet/state.js';
import { StateAdapter, STATE_EVENTS } from '../assets/js/character-sheet/stateAdapter.js';
import { snapshotToParts, partsToSnapshot } from '../assets/js/services/saveParts.js';
import { buildLocalSnapshot, writeSnapshotLocally } from '../assets/js/services/saveSnapshot.js';
import { PLAIN_LOOK } from './helpers/plainLook.js';

const VERSION_KEY = 'tomeOfSecrets_schemaVersion';
const BLUE = 'walls-midnight-blue'; // 60 each
const PLUM = 'walls-plum';
const NAVY = 'booth-navy'; // needs the nook
/** Enough repairs for wallpaper and rugs, but not for leather. */
const REPAIRS = ['restore-grand-entrance', 'repair-front-desk', 'restore-main-catalog'];
const NOW = '2026-12-27T20:00:00.000Z';
const PLAIN = { inUse: PLAIN_LOOK, skinTone: 'brown' };

const sprint = (id, points) => ({
    id, startedAt: '2026-12-27T18:00:00.000Z', plannedMinutes: 60, minutes: 60,
    finished: true, points, atmospheres: [], bookId: null, bookTitle: null
});
const bought = (id, price = 60) => ({ id, price, boughtAt: NOW });
const stored = (key = 'roomPurchases') => JSON.parse(localStorage.getItem(key));
const store = (key, value) => localStorage.setItem(key, JSON.stringify(value));

const memory = () => ({ ...createEmptyCharacterState(), completedRestorationProjects: stored('completedRestorationProjects') });

/** Finished repairs, and those of them the room has played back. */
function withRepairs(completed, shown = completed) {
    store('completedRestorationProjects', completed);
    store('roomDecor', { theme: 'dark', shownRepairs: shown, ...PLAIN });
}

/** A tab that has loaded the save: its own memory over the shared storage. */
async function openTab() {
    const tab = new StateAdapter(memory());
    await tab.reloadSprintData();
    return tab;
}

const withPoints = (points) => store('readingSprints', [sprint('s1', points)]);

beforeEach(() => {
    jest.useFakeTimers({ now: new Date(NOW), doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'setTimeout'] });
    localStorage.clear();
    resetSchemaWriteGateForTests();
    Object.assign(characterState, createEmptyCharacterState());
    withRepairs(REPAIRS);
});

afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
});

test('roomPurchases is a large character-state key written in transactions, empty by default', () => {
    expect(STORAGE_KEYS.ROOM_PURCHASES).toBe('roomPurchases');
    expect(CHARACTER_STATE_KEYS).toContain('roomPurchases');
    expect(LARGE_STATE_KEYS.has('roomPurchases')).toBe(true);
    expect([...TRANSACTION_KEYS].sort()).toEqual(['atmosphericBuffs', 'readingSprints', 'roomPurchases']);
    expect(createEmptyCharacterState().roomPurchases).toEqual([]);
});

describe('validateRoomPurchases', () => {
    test('good records are unchanged, also for an item no longer sold', () => {
        const list = [bought(BLUE), bought('walls-retired', 0), { ...bought(PLUM), boughtAt: null }];
        expect(validateRoomPurchases(list)).toEqual(list);
        expect(validateCharacterState({ roomPurchases: list }).roomPurchases).toEqual(list);
    });

    test('entries without an id go, and the first of two with one id stays', () => {
        expect(validateRoomPurchases([null, 'x', {}, bought(''), bought(' '), bought(7), bought(BLUE), bought(BLUE, 10)]))
            .toEqual([bought(BLUE)]);
    });

    test.each([[-60], [1.5], ['60'], [undefined], [NaN]])('a price of %p becomes 0', (price) => {
        expect(validateRoomPurchases([{ ...bought(BLUE), price, extra: 1 }])).toEqual([bought(BLUE, 0)]);
    });

    test.each([['yesterday'], [undefined], ['2026-02-30T18:00:00.000Z']])('a date of %p becomes null', (boughtAt) => {
        expect(validateRoomPurchases([{ ...bought(BLUE), boughtAt }])).toEqual([{ ...bought(BLUE), boughtAt: null }]);
    });

    test.each([[undefined], [null], [{}], ['x']])('%p gives an empty list', (raw) => {
        expect(validateRoomPurchases(raw)).toEqual([]);
    });
});

describe('buying', () => {
    test('buying records the price paid and lowers the balance', async () => {
        withPoints(90);
        const tab = await openTab();
        const onPurchases = jest.fn();
        expect(STATE_EVENTS.ROOM_PURCHASES_CHANGED).toBe('roomPurchasesChanged');
        tab.on(STATE_EVENTS.ROOM_PURCHASES_CHANGED, onPurchases);

        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: true, bought: true });
        expect(stored()).toEqual([bought(BLUE)]);
        expect(tab.getRoomPurchases()).toEqual([bought(BLUE)]);
        expect(tab.getPointBalance()).toBe(30);
        expect(onPurchases).toHaveBeenCalledWith([bought(BLUE)]);
        expect(stored('readingSprints')).toEqual([sprint('s1', 90)]);
    });

    test('buying the same item again costs nothing', async () => {
        withPoints(130);
        const tab = await openTab();
        await tab.buyDecoration(BLUE);
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: true, bought: false });
        expect(stored()).toEqual([bought(BLUE)]);
        expect(tab.getPointBalance()).toBe(70);
    });

    test('an owned item is not "short" when the points are gone', async () => {
        withPoints(60);
        const tab = await openTab();
        await tab.buyDecoration(BLUE);
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: true, bought: false });
    });

    test('two calls at once buy it once', async () => {
        withPoints(130);
        const tab = await openTab();
        const results = await Promise.all([tab.buyDecoration(BLUE), tab.buyDecoration(BLUE)]);
        expect(results.map((result) => result.bought).sort()).toEqual([false, true]);
        expect(stored()).toEqual([bought(BLUE)]);
    });

    test('59 points do not buy a 60-point item; 60 do, and leave 0', async () => {
        withPoints(59);
        let tab = await openTab();
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: false, reason: 'short' });
        expect(stored()).toBeNull();

        withPoints(60);
        tab = await openTab();
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: true, bought: true });
        expect(tab.getPointBalance()).toBe(0);
    });

    test('two tabs with 60 points buy different items at once: one succeeds, one is short', async () => {
        withPoints(60);
        const [a, b] = [await openTab(), await openTab()];
        const results = await Promise.all([a.buyDecoration(BLUE), b.buyDecoration(PLUM)]);
        expect(results).toEqual([{ ok: true, bought: true }, { ok: false, reason: 'short' }]);
        expect(stored()).toEqual([bought(BLUE)]);
        // The refused tab shows why.
        expect(b.getRoomPurchases()).toEqual([bought(BLUE)]);
        expect(b.getPointBalance()).toBe(0);
    });

    test('a later price change does not change what was paid', async () => {
        withPoints(90);
        store('roomPurchases', [bought(BLUE, 45)]); // 60 in the shop today
        expect((await openTab()).getPointBalance()).toBe(45);
    });

    test('an item no longer sold stays owned and its price stays spent', async () => {
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        withPoints(90);
        store('roomPurchases', [bought('walls-retired', 50)]);
        await loadState();
        const tab = new StateAdapter(characterState);
        expect(tab.getRoomPurchases()).toEqual([bought('walls-retired', 50)]);
        expect(tab.getPointBalance()).toBe(40);
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: false, reason: 'short' });
    });

    test.each([['original'], ['walls-retired'], [undefined]])('%p is not for sale', async (itemId) => {
        withPoints(500);
        expect(await (await openTab()).buyDecoration(itemId)).toEqual({ ok: false, reason: 'unknown' });
        expect(stored()).toBeNull();
    });

    test('stored values that are not lists count as empty', async () => {
        store('readingSprints', { broken: true });
        store('roomPurchases', 'broken');
        const tab = new StateAdapter(memory());
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: false, reason: 'short' });
        expect(tab.getRoomPurchases()).toEqual([]);
        expect(tab.getPointBalance()).toBe(0);
    });

    test('a write that fails, or a save another build has taken over, spends nothing', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        rememberLoadedSchemaVersion();
        withPoints(90);
        const tab = await openTab();
        const setItem = Storage.prototype.setItem;
        const failing = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (name, text) {
            if (name === 'roomPurchases') throw new Error('full');
            return setItem.call(this, name, text);
        });
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: false, reason: 'storage' });
        failing.mockRestore();

        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION + 1));
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: false, reason: 'storage' });
        expect(stored()).toBeNull();
        expect(tab.getRoomPurchases()).toEqual([]);
        expect(tab.getPointBalance()).toBe(90);
    });

    test('a listener that fails does not make a purchase look refused', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        withPoints(60);
        const tab = await openTab();
        jest.spyOn(tab, 'reloadSprintData').mockRejectedValueOnce(new Error('no'));
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: true, bought: true });
    });
});

describe('a locked group', () => {
    test.each([
        ['too few repairs', REPAIRS.slice(0, 2), undefined, BLUE],
        ['a finished repair the room has not shown yet', REPAIRS, REPAIRS.slice(0, 2), BLUE],
        ['a repair shown but not finished in this save', REPAIRS.slice(0, 2), REPAIRS, BLUE],
        ['no nook, whatever else is repaired', REPAIRS, undefined, NAVY]
    ])('%s: refused, and nothing is stored', async (_name, completed, shown, itemId) => {
        withRepairs(completed, shown);
        withPoints(200);
        const tab = await openTab();
        expect(await tab.buyDecoration(itemId)).toEqual({ ok: false, reason: 'locked' });
        expect(stored()).toBeNull();
        expect(tab.getPointBalance()).toBe(200);
    });

    test('locked is said before short', async () => {
        withPoints(10);
        expect(await (await openTab()).buyDecoration(NAVY)).toEqual({ ok: false, reason: 'locked' });
    });

    test('once the nook is repaired and shown, the leather can be bought', async () => {
        withRepairs(['create-cozy-nooks']);
        withPoints(50);
        expect(await (await openTab()).buyDecoration(NAVY)).toEqual({ ok: true, bought: true });
        expect(stored()).toEqual([bought(NAVY, 50)]);
    });

    test('a repair shown in another tab since this one drew its room counts', async () => {
        withRepairs(REPAIRS, REPAIRS.slice(0, 2));
        withPoints(60);
        const tab = await openTab();
        tab.getRoomDecor();
        withRepairs(REPAIRS);
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: true, bought: true });
    });

    test('an item already owned stays owned, and costs nothing again', async () => {
        withRepairs([]);
        withPoints(200);
        store('roomPurchases', [bought(BLUE)]);
        const tab = await openTab();
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: true, bought: false });
        expect(stored()).toEqual([bought(BLUE)]);
        expect(tab.getPointBalance()).toBe(140);
    });
});

describe('a save replaced under this tab', () => {
    test('a tab showing a save that was replaced buys nothing', async () => {
        withPoints(90);
        const tab = await openTab();
        store('readingSprints', [sprint('x1', 90)]); // another account's

        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: false, reason: 'changed' });
        expect(stored()).toBeNull();
        expect(tab.getReadingSprints()).toEqual([sprint('x1', 90)]);
        // Now the player has seen it, so the next press is a real choice.
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: true, bought: true });
    });

    test('a restored backup that lacks a purchase this tab shows buys nothing', async () => {
        withPoints(200);
        store('roomPurchases', [bought(PLUM)]);
        const tab = await openTab();
        store('roomPurchases', []);
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: false, reason: 'changed' });
        expect(stored()).toEqual([]);
    });

    test('a tab showing an empty save cannot spend the points of the save that replaced it', async () => {
        const tab = await openTab();
        withPoints(90);
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: false, reason: 'changed' });
        expect(stored()).toBeNull();
        expect(tab.getPointBalance()).toBe(90);
    });

    test('points another tab added to the same save do not stop a purchase', async () => {
        withPoints(90);
        const tab = await openTab();
        store('readingSprints', [sprint('s1', 90), sprint('s2', 65)]);
        expect(await tab.buyDecoration(BLUE)).toEqual({ ok: true, bought: true });
        expect(tab.getPointBalance()).toBe(95);
    });
});

describe('save and load', () => {
    const makeForm = () => {
        document.body.innerHTML = '<form id="character-sheet"><input id="level" value="5" /></form>';
        return document.getElementById('character-sheet');
    };

    /** Another tab stores `value` the moment this one writes the books, half-way through its load. */
    function storeDuringLoad(value) {
        const setItem = Storage.prototype.setItem;
        let done = false;
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (name, text) {
            if (name === 'books' && !done) {
                done = true;
                setItem.call(this, 'roomPurchases', JSON.stringify(value));
            }
            return setItem.call(this, name, text);
        });
        return () => done;
    }

    test('the bulk save never writes roomPurchases', async () => {
        store('roomPurchases', [bought(BLUE)]);
        characterState.roomPurchases = [];
        await saveState(makeForm());
        expect(stored()).toEqual([bought(BLUE)]);
    });

    test('loading keeps a purchase another tab made after this tab read its copy', async () => {
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        store('roomPurchases', [bought(BLUE)]);
        const happened = storeDuringLoad([bought(BLUE), bought(PLUM)]);
        await loadState();
        expect(happened()).toBe(true);
        expect(stored()).toEqual([bought(BLUE), bought(PLUM)]);
        expect(characterState.roomPurchases).toEqual([bought(BLUE), bought(PLUM)]);
    });

    test('loading writes back a repaired list', async () => {
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        store('roomPurchases', [bought(BLUE), { price: 60 }]);
        await loadState();
        expect(stored()).toEqual([bought(BLUE)]);
    });

    test('loading a version 24 save keeps its sprints, theme and repairs', async () => {
        localStorage.setItem(VERSION_KEY, '24');
        withPoints(90);
        store('roomDecor', { theme: 'light', shownRepairs: ['repair-front-desk'] });
        await loadState();
        expect(localStorage.getItem(VERSION_KEY)).toBe('26');
        expect(stored('roomDecor')).toEqual({ theme: 'light', shownRepairs: ['repair-front-desk'], ...PLAIN, placed: {} });
        expect(stored('readingSprints')).toEqual([sprint('s1', 90)]);
        expect(characterState.roomPurchases).toEqual([]);
    });
});

describe('version 25 migration', () => {
    const V24 = { readingSprints: [sprint('s1', 90)], roomDecor: { theme: 'light', shownRepairs: ['repair-front-desk'] } };

    test('a version 24 save gains the new fields and loses nothing; twice gives the same', () => {
        const before = JSON.parse(JSON.stringify(V24));
        const out = migrateToVersion25(V24);
        expect(out).toEqual({ readingSprints: V24.readingSprints, roomDecor: { ...V24.roomDecor, ...PLAIN }, roomPurchases: [] });
        expect(migrateToVersion25(out)).toEqual(out);
        expect(V24).toEqual(before);
    });

    test('values already there are kept, and a missing group is filled in', () => {
        const roomDecor = { theme: 'dark', shownRepairs: [], inUse: { rug: 'rug-emerald' }, skinTone: 'fair' };
        const out = migrateToVersion25({ roomDecor, roomPurchases: [bought(BLUE)] });
        expect(out.roomPurchases).toEqual([bought(BLUE)]);
        expect(out.roomDecor).toEqual({ ...roomDecor, inUse: { ...PLAIN.inUse, rug: 'rug-emerald' } });
    });

    test('an absent roomDecor stays absent (sync migrates parts on their own)', () => {
        expect(migrateToVersion25({})).toEqual({ roomPurchases: [] });
    });

    test('migrateState runs it for a version 24 save', () => {
        expect(migrateState(V24, { fromVersion: 24 })).toMatchObject({ roomDecor: PLAIN, roomPurchases: [] });
    });

    test('loadAndMigrateState reads the stored purchases, and defaults missing ones', () => {
        localStorage.setItem(VERSION_KEY, String(SCHEMA_VERSION));
        expect(loadAndMigrateState().roomPurchases).toEqual([]);
        store('roomPurchases', [bought(BLUE)]);
        expect(loadAndMigrateState().roomPurchases).toEqual([bought(BLUE)]);
    });
});

test('both keys survive a cloud round trip', async () => {
    const decor = { theme: 'light', shownRepairs: [], inUse: { ...PLAIN.inUse, walls: BLUE }, skinTone: 'deep', placed: {} };
    store('roomPurchases', [bought(BLUE)]);
    store('roomDecor', decor);
    const parts = snapshotToParts(await buildLocalSnapshot());
    expect(parts.get('state.roomPurchases')).toEqual([bought(BLUE)]);

    // Another device: nothing stored yet.
    localStorage.clear();
    resetSchemaWriteGateForTests();
    await writeSnapshotLocally(partsToSnapshot(new Map(JSON.parse(JSON.stringify([...parts]))), SCHEMA_VERSION));
    expect(stored()).toEqual([bought(BLUE)]);
    expect(stored('roomDecor')).toEqual(decor);
    expect(characterState.roomPurchases).toEqual([bought(BLUE)]);
    expect(characterState.roomDecor).toEqual(decor);
});
