/**
 * @jest-environment jsdom
 *
 * Write stamps (cloud save sync, Stage 3 Task 2).
 *
 * Tabs share one local save, so the tab that queues a value is not always the tab that wrote
 * it. When a page sees its own `tos:localStateChanged`, it stamps the parts it wrote with the
 * revision its view was based on (`localStorage['tos_sync_writeStamps']`). Whichever tab
 * queues the value later sends it on that revision:
 * - a stale tab's whole-key write (even with a new edit on top) clashes, never overwrites;
 * - a stale write landing inside a fresh page's debounce (#218's race) clashes;
 * - a closed tab's leftover write clashes when the next page queues it.
 * A write with no stamp (an older cached build) falls back to the `replaced` check.
 *
 * Every engine here shares one jsdom window, so a real event would reach all of them. A tab's
 * own write is modelled as the write (events suppressed) plus that tab's stamp.
 */
import { createSyncEngine } from '../assets/js/services/syncEngine.js';
import { __resetInitialPullGateForTests } from '../assets/js/services/syncBoot.js';
import { buildLocalSnapshot } from '../assets/js/services/saveSnapshot.js';
import { snapshotToParts } from '../assets/js/services/saveParts.js';
import { loadSyncRecord, __setSyncStoreBackendForTests } from '../assets/js/services/syncStore.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { safeGetJSON, safeSetJSON } from '../assets/js/utils/storage.js';
import { SCHEMA_VERSION, resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';
import { createFakeSyncServer } from './helpers/fakeSyncServer.js';

const STAMPS = 'tos_sync_writeStamps';
const LIST = 'state.activeAssignments';
const FORM = { keeperName: 'Keeper', level: '3' };
const QUEST = { name: 'Organize the Stacks', month: 'December', year: '2026', status: 'active' };
const OTHER_QUEST = { name: 'Dust the Atlas', month: 'December', year: '2026', status: 'active' };

const list = () => safeGetJSON(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, []);
const form = () => safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {});
const stamps = () => JSON.parse(localStorage.getItem(STAMPS) || '{}');

/**
 * `page` writes a save key itself: the write, then the stamp its own event leaves. (Before
 * stamps existed, the event itself, which every engine in this window hears.)
 */
function writeAs(page, storageKey, value) {
    safeSetJSON(storageKey, value, true);
    const detail = storageKey === STORAGE_KEYS.CHARACTER_SHEET_FORM
        ? { source: 'form' }
        : { source: 'localStorage', key: storageKey };
    if (typeof page.engine._internal.stampOwnWrite === 'function') page.engine._internal.stampOwnWrite(detail);
    else window.dispatchEvent(new CustomEvent('tos:localStateChanged', { detail }));
}

/** A write with no stamp: an older cached build, or a tab that never heard its event. */
function writeUnstamped(storageKey, value) {
    safeSetJSON(storageKey, value, true);
}

let engines;
function makeEngine(client) {
    const reload = jest.fn();
    const engine = createSyncEngine({ supabase: client, userId: 'u1', reload });
    engines.push(engine);
    return { engine, reload };
}

async function openPage(client) {
    const page = makeEngine(client);
    expect(await page.engine.start()).toBe('ready');
    return page;
}

/** A device that synced the save at r1 earlier (record present, cloud = local). */
async function syncedDevice() {
    localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
    safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, FORM, true);
    safeSetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, [], true);
    safeSetJSON(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [], true);
    const { client, server } = createFakeSyncServer();
    server.otherDevice(Object.fromEntries(snapshotToParts(await buildLocalSnapshot())));
    const first = makeEngine(client);
    expect(await first.engine.start()).toBe('ready');
    first.engine.stop();
    return { client, server };
}

/** Another device writes the list (r2), and a page pulls it into the local save and goes away. */
async function cloudMovesOnAndIsPulled(client, server, value = [QUEST]) {
    server.otherDevice({ [LIST]: value });
    const puller = await openPage(client);
    puller.engine.stop();
    expect(list()).toEqual(value);
}

const applyCalls = (server) => server.calls.filter(c => c.name === 'tos_apply_change_set');

beforeEach(() => {
    localStorage.clear();
    resetSchemaWriteGateForTests();
    __setSyncStoreBackendForTests(null);
    __resetInitialPullGateForTests();
    engines = [];
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
    engines.forEach(e => e.stop());
    __resetInitialPullGateForTests();
    jest.restoreAllMocks();
});

describe('a stale tab\'s write clashes, whichever tab queues it', () => {
    test('stale_tab_whole_key_write_with_edit_goes_up_on_its_old_base', async () => {
        const { client, server } = await syncedDevice();
        const stale = await openPage(client); // tab S: loaded at r1
        await cloudMovesOnAndIsPulled(client, server); // the cloud and the local save are at r2
        const fresh = await openPage(client); // tab F: current at r2

        // S writes the whole list from its memory (r1: empty), with a new quest on top.
        writeAs(stale, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [OTHER_QUEST]);
        const set = await fresh.engine.queueLocalChanges(); // F's trigger fires first
        expect(set.parts[LIST].base_revision).toBe(1);

        expect((await fresh.engine.flush()).status).toBe('collision');
        expect(server.liveParts()[LIST]).toEqual([QUEST]);
        expect(server.backups).toHaveLength(1);
        expect(server.backups[0].snapshot.data.characterState.activeAssignments).toEqual([OTHER_QUEST]);
        expect(list()).toEqual([QUEST]);
    });

    test('stale_write_inside_fresh_pages_debounce_clashes', async () => {
        const { client, server } = await syncedDevice();
        const stale = await openPage(client); // tab S: loaded at r1 (an empty list)
        await cloudMovesOnAndIsPulled(client, server); // r2; [] is remembered as overwritten
        const fresh = await openPage(client);

        // F's own edit, then, inside F's debounce, S writes its stale list back.
        writeAs(fresh, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [QUEST, OTHER_QUEST]);
        writeAs(stale, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, []);
        await fresh.engine.queueLocalChanges();

        expect((await fresh.engine.flush()).status).toBe('collision');
        expect(server.liveParts()[LIST]).toEqual([QUEST]);
        expect(server.backups).toHaveLength(1);
    });

    test('closed_tab_leftover_stamp_still_clashes', async () => {
        const { client, server } = await syncedDevice();
        const stale = await openPage(client);
        await cloudMovesOnAndIsPulled(client, server);

        writeAs(stale, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [OTHER_QUEST]);
        stale.engine.stop(); // closed inside its debounce: nothing queued

        const next = await openPage(client); // queues what was left as it starts
        expect(applyCalls(server).some(c => c.args.p_changes.some(p => p.part_key === LIST && p.base_revision === 1))).toBe(true);
        expect(server.liveParts()[LIST]).toEqual([QUEST]);
        expect(server.backups).toHaveLength(1);
        expect(list()).toEqual([QUEST]);
        expect(next.reload).toHaveBeenCalledTimes(1);
    });

    test('a stale tab\'s form autosave stamps every form field with its old revisions', async () => {
        const { client, server } = await syncedDevice();
        const stale = await openPage(client);
        server.otherDevice({ 'form.level': '9' }); // r2
        const puller = await openPage(client);
        puller.engine.stop();
        const fresh = await openPage(client);

        writeAs(stale, STORAGE_KEYS.CHARACTER_SHEET_FORM, { ...FORM, keeperName: 'Renamed' }); // level 3 again
        expect(stamps()['form.level']).toMatchObject({ tabId: stale.engine._internal.tabId, revision: 1 });
        expect(stamps()['form.keeperName']).toMatchObject({ revision: 1 });

        await fresh.engine.queueLocalChanges();
        expect((await fresh.engine.flush()).status).toBe('collision');
        expect(server.liveParts()['form.level']).toBe('9');
        expect(form().level).toBe('9');
    });

    test('flushing_another_tabs_set_does_not_make_this_page_current_for_it', async () => {
        const { client, server } = await syncedDevice();
        const writer = await openPage(client); // tab T
        const other = await openPage(client); // tab P: its memory holds the empty list

        writeAs(writer, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [QUEST]);
        await other.engine.queueLocalChanges(); // P's poll queues and pushes T's write
        expect((await other.engine.flush()).status).toBe('applied');
        expect(server.liveParts()[LIST]).toEqual([QUEST]);

        // P then saves the list from its memory, with its own edit: it never showed T's quest.
        writeAs(other, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [OTHER_QUEST]);
        await other.engine.queueLocalChanges();
        expect((await other.engine.flush()).status).toBe('collision');
        expect(server.liveParts()[LIST]).toEqual([QUEST]);
        expect(server.backups).toHaveLength(1);
    });
});

describe('a current page\'s own writes apply', () => {
    test('own_edit_uses_page_revision', async () => {
        const { client, server } = await syncedDevice();
        await cloudMovesOnAndIsPulled(client, server);
        const page = await openPage(client);

        writeAs(page, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [QUEST, OTHER_QUEST]);
        const set = await page.engine.queueLocalChanges();
        expect(set.parts[LIST].base_revision).toBe(2);
        expect((await page.engine.flush()).status).toBe('applied');
        expect(server.liveParts()[LIST]).toEqual([QUEST, OTHER_QUEST]);
        expect(server.backups).toHaveLength(0);
    });

    test('redo_after_collision_still_applies', async () => {
        const { client, server } = await syncedDevice();
        const page = await openPage(client);
        server.otherDevice({ [LIST]: [QUEST] }); // r2, not pulled by this page
        writeAs(page, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [OTHER_QUEST]);
        await page.engine.syncNow(); // collision: backed up, the cloud taken
        expect(server.backups).toHaveLength(1);
        expect(page.reload).toHaveBeenCalledTimes(1);
        page.engine.stop();

        const reloaded = await openPage(client);
        writeAs(reloaded, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [OTHER_QUEST]); // the player redoes it
        await reloaded.engine.queueLocalChanges();
        expect((await reloaded.engine.flush()).status).toBe('applied');
        expect(server.liveParts()[LIST]).toEqual([OTHER_QUEST]);
        expect(server.backups).toHaveLength(1);
    });

    test('a later write by the same tab goes up after its own queued set', async () => {
        const { client, server } = await syncedDevice();
        const writer = await openPage(client);
        const queuer = await openPage(client);
        server.setOffline(true);

        writeAs(writer, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [QUEST]);
        await writer.engine.queueLocalChanges();
        writeAs(writer, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [QUEST, OTHER_QUEST]);
        const second = await queuer.engine.queueLocalChanges(); // another tab queues the second
        expect(second.parts[LIST].after).toBeDefined();

        server.setOffline(false);
        expect((await queuer.engine.flush()).status).toBe('applied');
        expect(server.liveParts()[LIST]).toEqual([QUEST, OTHER_QUEST]);
        expect(server.backups).toHaveLength(0);
    });
});

describe('which page counts as current after a flush', () => {
    test('a_set_one_tab_queued_and_another_flushed_leaves_the_flusher_stale', async () => {
        const { client, server } = await syncedDevice();
        const writer = await openPage(client); // tab A
        const other = await openPage(client); // tab B: its memory holds the empty list
        server.setOffline(true);

        writeAs(writer, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [QUEST]);
        await writer.engine.queueLocalChanges(); // A queues its own write; the push fails
        server.setOffline(false);
        expect((await other.engine.flush()).status).toBe('applied'); // B's 'online' flushes it
        expect(server.liveParts()[LIST]).toEqual([QUEST]);

        writeAs(other, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [OTHER_QUEST]); // B saves from memory
        await other.engine.queueLocalChanges();
        expect((await other.engine.flush()).status).toBe('collision');
        expect(server.liveParts()[LIST]).toEqual([QUEST]);
    });

    test('the writer tab never reaches the server', async () => {
        const { client, server } = await syncedDevice();
        const writer = await openPage(client);
        const queuer = await openPage(client);
        writeAs(writer, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [QUEST]);
        await queuer.engine.queueLocalChanges();
        await queuer.engine.flush();
        expect(applyCalls(server)).toHaveLength(1);
        for (const change of applyCalls(server)[0].args.p_changes) {
            expect(Object.keys(change).sort()).toEqual(['base_revision', 'part_key', 'value']);
        }
    });

    test('a_write_landing_while_the_snapshot_is_read_waits_for_the_next_queue', async () => {
        const { client, server } = await syncedDevice();
        const stale = await openPage(client);
        await cloudMovesOnAndIsPulled(client, server);
        const fresh = await openPage(client);
        writeAs(fresh, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [QUEST, OTHER_QUEST]); // stamped before

        // While the queue reads the save (after the list, at a later key), the stale tab writes
        // the list and stamps it: the snapshot holds the fresh value, the stamp is the stale one.
        const getItem = Storage.prototype.getItem;
        let fired = false;
        const spy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(function (key) {
            if (!fired && key === STORAGE_KEYS.SELECTED_GENRES) {
                fired = true;
                writeAs(stale, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, []);
            }
            return getItem.call(this, key);
        });
        expect(await fresh.engine.queueLocalChanges()).toBeNull(); // the list waits
        spy.mockRestore();
        expect(fired).toBe(true);
        expect(stamps()[LIST]).toMatchObject({ tabId: stale.engine._internal.tabId, revision: 1 });

        // The next queue sees the stale write, settled, and sends it on its old revision.
        const set = await fresh.engine.queueLocalChanges();
        expect(set.parts[LIST]).toMatchObject({ base_revision: 1, value: [] });
        expect((await fresh.engine.flush()).status).toBe('collision');
        expect(server.liveParts()[LIST]).toEqual([QUEST]);
    });
});

describe('fallback and bookkeeping', () => {
    test('unstamped_write_falls_back_to_replaced', async () => {
        const { client, server } = await syncedDevice();
        await cloudMovesOnAndIsPulled(client, server); // [] remembered at r1
        expect((await loadSyncRecord('u1')).replaced[LIST]).toEqual([{ revision: 1, value: [] }]);
        const page = await openPage(client);

        writeUnstamped(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, []);
        const set = await page.engine.queueLocalChanges();
        expect(set.parts[LIST].base_revision).toBe(1);
        expect((await page.engine.flush()).status).toBe('collision');
        expect(server.liveParts()[LIST]).toEqual([QUEST]);
    });

    test('an unstamped new value goes up on the queueing page\'s revision', async () => {
        const { client, server } = await syncedDevice();
        await cloudMovesOnAndIsPulled(client, server);
        const page = await openPage(client);

        writeUnstamped(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [QUEST, OTHER_QUEST]);
        const set = await page.engine.queueLocalChanges();
        expect(set.parts[LIST].base_revision).toBe(2);
    });

    test('queue_removes_used_stamps', async () => {
        const { client } = await syncedDevice();
        const page = await openPage(client);
        writeAs(page, STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [QUEST]);
        writeAs(page, STORAGE_KEYS.SELECTED_GENRES, []); // equal to the cloud: nothing to send
        expect(Object.keys(stamps()).sort()).toEqual([LIST, 'state.selectedGenres']);

        await page.engine.queueLocalChanges();
        expect(localStorage.getItem(STAMPS)).toBeNull();
    });

    test('another account\'s stamps are ignored and dropped', async () => {
        const { client, server } = await syncedDevice();
        await cloudMovesOnAndIsPulled(client, server);
        const page = await openPage(client);
        safeSetJSON(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, [QUEST, OTHER_QUEST], true);
        localStorage.setItem(STAMPS, JSON.stringify({ [LIST]: { tabId: 'x', userId: 'someone-else', revision: 0, n: 1 } }));

        const set = await page.engine.queueLocalChanges();
        expect(set.parts[LIST].base_revision).toBe(2);
        expect(localStorage.getItem(STAMPS)).toBeNull();
    });
});
