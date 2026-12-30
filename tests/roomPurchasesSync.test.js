/**
 * @jest-environment jsdom
 *
 * Buying a decoration while the cloud save changes: pulls, clashes, restores and account
 * switches. Whatever happens, an item is owned and paid for, or not owned and its points are
 * back. Real engine and adapter, against the fake sync server.
 */
import { createSyncEngine } from '../assets/js/services/syncEngine.js';
import { __resetInitialPullGateForTests, beginInitialPullGate } from '../assets/js/services/syncBoot.js';
import { __setSyncStoreBackendForTests } from '../assets/js/services/syncStore.js';
import { buildLocalSnapshot } from '../assets/js/services/saveSnapshot.js';
import { snapshotToParts } from '../assets/js/services/saveParts.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { characterState, loadState, resetStateLoadedForTests } from '../assets/js/character-sheet/state.js';
import { createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { SCHEMA_VERSION, resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';
import { createFakeSyncServer } from './helpers/fakeSyncServer.js';
import { PLAIN_LOOK } from './helpers/plainLook.js';

const NOW = new Date(2026, 11, 27, 20, 0);
const BLUE = 'walls-midnight-blue'; // 60
const PLUM = 'walls-plum'; // 60
const RUG = 'rug-emerald'; // 40
/** Enough for wallpaper and rugs. */
const REPAIRS = ['restore-grand-entrance', 'repair-front-desk', 'restore-main-catalog'];
const sprint = (id, points) => ({
    id, startedAt: '2026-12-27T18:00:00.000Z', plannedMinutes: 60, minutes: 60,
    finished: true, points, atmospheres: [], bookId: null, bookTitle: null
});
const bought = (id, price = 60) => ({ id, price, boughtAt: '2026-12-27T19:00:00.000Z' });

const stored = (key) => JSON.parse(localStorage.getItem(key));
const store = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const ids = (list) => list.map(({ id }) => id);
const run = (ms = 5000) => jest.advanceTimersByTimeAsync(ms);

/** The repairs are finished, and the room has shown them. */
function storeRepairs() {
    store('completedRestorationProjects', REPAIRS);
    store('roomDecor', { ...createEmptyCharacterState().roomDecor, shownRepairs: REPAIRS });
}

let page;

/** Open the sheet as main.js does: the first sync, then the save. */
async function open({ client }, userId = 'user-1') {
    page?.engine.stop();
    const reload = jest.fn();
    const engine = createSyncEngine({ supabase: client, userId, reload });
    const gate = beginInitialPullGate(60_000);
    const started = await engine.start();
    gate.settle();
    resetStateLoadedForTests();
    await loadState();
    page = { engine, reload, adapter: new StateAdapter(characterState), started, client, userId };
}

/** Let the page sync, and reload it as often as its engine asks. */
async function letItSync() {
    await run();
    for (let i = 0; i < 5 && page.reload.mock.calls.length > 0; i += 1) {
        await open(page, page.userId);
        await run();
    }
    expect(page.reload).not.toHaveBeenCalled();
}

/** The cloud, this device's storage and the page agree on what is owned and what is left. */
function expectEverywhere(server, { owned, balance }) {
    expect(ids(server.liveParts()['state.roomPurchases'])).toEqual(owned);
    expect(stored('roomPurchases')).toEqual(server.liveParts()['state.roomPurchases']);
    expect(stored('readingSprints')).toEqual(server.liveParts()['state.readingSprints']);
    expect(page.adapter.getRoomPurchases()).toEqual(stored('roomPurchases'));
    expect(page.adapter.getPointBalance()).toBe(balance);
}

const goOffline = (cloud) => cloud.server.setOffline(true);
function goOnline(cloud) {
    cloud.server.setOffline(false);
    window.dispatchEvent(new Event('online'));
}

let cloud;

/** This device and the cloud both hold one sprint worth `points`, and these purchases. */
async function begin(points, purchases = []) {
    localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
    store('readingSprints', [sprint('s1', points)]);
    store('roomPurchases', purchases);
    store('dustyBlueprints', 1);
    storeRepairs();
    cloud = createFakeSyncServer({ userId: 'user-1' });
    await open(cloud);
    await letItSync();
    expect(cloud.server.liveParts()['state.readingSprints']).toEqual([sprint('s1', points)]);
}

beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
    localStorage.clear();
    resetSchemaWriteGateForTests();
    __setSyncStoreBackendForTests(null);
    __resetInitialPullGateForTests();
    Object.assign(characterState, createEmptyCharacterState());
    ['error', 'warn', 'log'].forEach((name) => jest.spyOn(console, name).mockImplementation(() => {}));
});

afterEach(() => {
    page?.engine.stop();
    page = null;
    __resetInitialPullGateForTests();
    jest.useRealTimers();
    jest.restoreAllMocks();
});

/** Another tab buys the moment this page's sync writes `key`. */
function buyDuringWrite(key, itemId) {
    const setItem = Storage.prototype.setItem;
    let buying = null;
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (name, text) {
        if (name === key && buying === null) {
            const otherTab = new StateAdapter({
                ...createEmptyCharacterState(), readingSprints: stored('readingSprints'), completedRestorationProjects: REPAIRS
            });
            buying = otherTab.buyDecoration(itemId);
        }
        return setItem.call(this, name, text);
    });
    return () => buying;
}

// learnedAbilities is written before the purchases have their turn, bookTidy just before.
test.each(['learnedAbilities', 'bookTidy'])('a purchase made while a pull writes %s is kept', async (key) => {
    await begin(60);
    cloud.server.otherDevice({ 'state.dustyBlueprints': 9 });
    const purchase = buyDuringWrite(key, BLUE);
    expect(await page.engine.pull()).toEqual({ status: 'ok', changedLocal: true });
    expect(await purchase()).toEqual({ ok: true, bought: true });

    expect(stored('dustyBlueprints')).toBe(9); // the cloud's change did arrive
    expect(ids(stored('roomPurchases'))).toEqual([BLUE]);
    expect(ids(characterState.roomPurchases)).toEqual([BLUE]);
    await letItSync();
    await page.engine.syncNow();
    expectEverywhere(cloud.server, { owned: [BLUE], balance: 0 });
});

test('a first sync that takes an unrelated part keeps a purchase made meanwhile', async () => {
    localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
    store('readingSprints', [sprint('s1', 60)]);
    store('roomPurchases', []);
    storeRepairs();
    cloud = createFakeSyncServer({ userId: 'user-1' });
    cloud.server.otherDevice({ ...Object.fromEntries(snapshotToParts(await buildLocalSnapshot())), 'state.dustyBlueprints': 9 });
    const purchase = buyDuringWrite('learnedAbilities', BLUE);
    await open(cloud);
    expect(await purchase()).toEqual({ ok: true, bought: true });
    expect(stored('dustyBlueprints')).toBe(9);
    expect(ids(stored('roomPurchases'))).toEqual([BLUE]);
    expect(page.adapter.getPointBalance()).toBe(0);
});

test('two devices buy with the same 60 points: one item, balance 0, a collision backup with the other', async () => {
    await begin(60);
    goOffline(cloud);
    expect(await page.adapter.buyDecoration(BLUE)).toEqual({ ok: true, bought: true });
    await run();
    cloud.server.otherDevice({ 'state.roomPurchases': [bought(PLUM)] });
    goOnline(cloud);
    await letItSync();

    expect(cloud.server.backups.map(({ reason }) => reason)).toEqual(['collision']);
    expect(ids(cloud.server.backups[0].snapshot.data.characterState.roomPurchases)).toEqual([BLUE]);
    expectEverywhere(cloud.server, { owned: [PLUM], balance: 0 });
});

test('the losing item of a clash gives its points back', async () => {
    await begin(100);
    goOffline(cloud);
    await page.adapter.buyDecoration(BLUE);
    await run();
    cloud.server.otherDevice({ 'state.roomPurchases': [bought(RUG, 40)] });
    goOnline(cloud);
    await letItSync();
    expectEverywhere(cloud.server, { owned: [RUG], balance: 60 });
    expect(await page.adapter.buyDecoration(BLUE)).toEqual({ ok: true, bought: true });
    await letItSync();
    expectEverywhere(cloud.server, { owned: [RUG, BLUE], balance: 0 });
});

test('a sprint on one device and a purchase on the other both survive', async () => {
    await begin(60);
    goOffline(cloud);
    await page.adapter.buyDecoration(BLUE);
    await run();
    cloud.server.otherDevice({ 'state.readingSprints': [sprint('s1', 60), sprint('s2', 30)] });
    goOnline(cloud);
    await run(3 * 60_000);
    await letItSync();
    expect(cloud.server.backups).toEqual([]);
    expectEverywhere(cloud.server, { owned: [BLUE], balance: 30 });
});

/** A backup from when the save held these sprints and purchases. */
async function backupOf(readingSprints, roomPurchases) {
    const { data } = await cloud.client.rpc('tos_create_backup', {
        p_snapshot: { version: SCHEMA_VERSION, data: {
            formData: {}, monthlyCompletedBooks: [],
            characterState: { ...createEmptyCharacterState(), readingSprints, roomPurchases }
        } },
        p_reason: 'before_restore', p_device: 'phone'
    });
    return data;
}

test('after an older backup is restored, purchases and points are both the backup’s', async () => {
    await begin(200, [bought(PLUM)]);
    const backupId = await backupOf([sprint('s0', 90)], [bought(RUG, 40)]);
    await page.adapter.buyDecoration(BLUE);
    await letItSync();
    expectEverywhere(cloud.server, { owned: [PLUM, BLUE], balance: 80 });

    // A second tab still shows the save from before.
    const oldTab = new StateAdapter(JSON.parse(JSON.stringify(characterState)));
    expect(await page.engine.restoreBackup(backupId)).toEqual({ status: 'restored' });
    expect(await oldTab.buyDecoration(RUG)).toEqual({ ok: false, reason: 'changed' });
    await letItSync();
    expectEverywhere(cloud.server, { owned: [RUG], balance: 50 });
});

test('restored on one device, bought offline on the other: the balance shows 0 and the item is kept', async () => {
    await begin(60);
    goOffline(cloud);
    await page.adapter.buyDecoration(BLUE);
    await run();
    // The other device restored a backup with fewer points: the purchases were empty before and after.
    cloud.server.otherDevice({ 'state.readingSprints': [sprint('s0', 30)] });
    goOnline(cloud);
    await run(3 * 60_000);
    await letItSync();
    expectEverywhere(cloud.server, { owned: [BLUE], balance: 0 });
    // New points cover the gap of 30 first.
    await page.adapter.creditSprint(sprint('s2', 65), { date: '2026-12-27', forcedBuffIds: [] });
    expect(page.adapter.getPointBalance()).toBe(35);
});

test('after an account switch the first account’s purchases are not in the second save', async () => {
    await begin(200, [bought(PLUM)]);
    const oldTab = new StateAdapter(JSON.parse(JSON.stringify(characterState)));
    const other = createFakeSyncServer({ userId: 'user-2' });
    other.server.otherDevice(Object.fromEntries(snapshotToParts({ data: {
        formData: {}, monthlyCompletedBooks: [],
        characterState: { ...createEmptyCharacterState(), readingSprints: [sprint('x1', 90)] }
    } })));

    await open(other, 'user-2');
    expect(page.started).toBe('ready');
    expect(stored('roomPurchases')).toEqual([]);
    expect(await oldTab.buyDecoration(BLUE)).toEqual({ ok: false, reason: 'changed' });
    await letItSync();
    expectEverywhere(other.server, { owned: [], balance: 90 });
    expect(JSON.stringify(other.server.calls)).not.toContain(PLUM);
});

test('an account with no cloud save starts with no purchases and no points', async () => {
    await begin(200, [bought(PLUM)]);
    const other = createFakeSyncServer({ userId: 'user-2' });
    await open(other, 'user-2');
    expect(stored('roomPurchases')).toEqual([]);
    expect(page.adapter.getPointBalance()).toBe(0);
});

test('a cloud save from version 24 keeps a local purchase, and its room gains the new fields', async () => {
    await begin(60);
    await page.adapter.buyDecoration(BLUE);
    await letItSync();
    cloud.server.schemaVersion = 24;
    cloud.server.otherDevice({ 'state.roomDecor': { theme: 'light', shownRepairs: [] } });
    await run(3 * 60_000);
    await letItSync();
    expect(stored('roomDecor')).toEqual({
        theme: 'light', shownRepairs: [], inUse: PLAIN_LOOK, skinTone: 'brown', placed: {}
    });
    expectEverywhere(cloud.server, { owned: [BLUE], balance: 0 });
});
