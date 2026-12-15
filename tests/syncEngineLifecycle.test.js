/**
 * @jest-environment jsdom
 */
import { createSyncEngine } from '../assets/js/services/syncEngine.js';
import {
    beginInitialPullGate,
    waitForInitialPull,
    __resetInitialPullGateForTests
} from '../assets/js/services/syncBoot.js';
import { buildLocalSnapshot } from '../assets/js/services/saveSnapshot.js';
import { snapshotToParts } from '../assets/js/services/saveParts.js';
import {
    loadSyncRecord,
    getLastSyncedUserId,
    __setSyncStoreBackendForTests
} from '../assets/js/services/syncStore.js';
import { loadState, isStateLoaded, resetStateLoadedForTests } from '../assets/js/character-sheet/state.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { safeGetJSON, safeSetJSON } from '../assets/js/utils/storage.js';
import { SCHEMA_VERSION, resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';
import { createFakeSyncServer } from './helpers/fakeSyncServer.js';

const FORM = { keeperName: 'Keeper', level: '3', 'xp-current': '10', smp: '2' };

const form = () => safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {});
const setForm = (patch) => safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, { ...form(), ...patch }, true);
const applyCalls = (server) => server.calls.filter(c => c.name === 'tos_apply_change_set');
const localChanged = () => window.dispatchEvent(new CustomEvent('tos:localStateChanged', { detail: { source: 'form' } }));

function seedLocal(formData = FORM) {
    safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, formData, true);
    safeSetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, [], true);
}

async function localParts() {
    return Object.fromEntries(snapshotToParts(await buildLocalSnapshot()));
}

let engines;
function makeEngine(client, extra = {}) {
    const engine = createSyncEngine({ supabase: client, userId: 'u1', reload: jest.fn(), ...extra });
    engines.push(engine);
    return engine;
}

/** A device that synced the save at r1 in an earlier visit (record present, cloud = local). */
async function syncedDevice(formData = FORM) {
    seedLocal(formData);
    const { client, server } = createFakeSyncServer();
    server.otherDevice(await localParts());
    const first = makeEngine(client);
    expect(await first.start()).toBe('ready');
    first.stop();
    return { client, server };
}

let visibility;
let notices;
const onNotice = (e) => notices.push(e.detail);

beforeEach(() => {
    localStorage.clear();
    resetSchemaWriteGateForTests();
    localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
    __setSyncStoreBackendForTests(null);
    __resetInitialPullGateForTests();
    engines = [];
    notices = [];
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    window.addEventListener('tos:syncNotice', onNotice);
    document.body.innerHTML = '<textarea id="notes"></textarea><button id="btn">x</button>';
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
    engines.forEach(e => e.stop());
    window.removeEventListener('tos:syncNotice', onNotice);
    __resetInitialPullGateForTests();
    jest.useRealTimers();
    jest.restoreAllMocks();
    delete global.BroadcastChannel;
});

describe('syncBoot', () => {
    test('gate_resolves_on_timeout_when_cloud_never_answers', async () => {
        jest.useFakeTimers();
        beginInitialPullGate();
        let open = false;
        waitForInitialPull().then(() => { open = true; });
        await jest.advanceTimersByTimeAsync(2999);
        expect(open).toBe(false);
        await jest.advanceTimersByTimeAsync(1);
        expect(open).toBe(true);
    });

    test('gate_opens_on_settle_and_none_means_open', async () => {
        await expect(waitForInitialPull()).resolves.toBeUndefined();
        const gate = beginInitialPullGate();
        let open = false;
        waitForInitialPull().then(() => { open = true; });
        await Promise.resolve();
        expect(open).toBe(false);
        gate.settle();
        await Promise.resolve();
        await Promise.resolve();
        expect(open).toBe(true);
    });

    test('loadState_waits_for_gate', async () => {
        resetStateLoadedForTests();
        const gate = beginInitialPullGate();
        const loading = loadState();
        await new Promise(r => setTimeout(r, 10));
        expect(isStateLoaded).toBe(false);
        gate.settle();
        await loading;
        expect(isStateLoaded).toBe(true);
    });
});

describe('syncEngine lifecycle', () => {
    test('start_queues_unsent_local_edits_before_pulling', async () => {
        const { client, server } = await syncedDevice({ ...FORM, level: '4' });
        setForm({ level: '5' }); // edited, but the tab closed inside the debounce: not in the outbox
        expect((await loadSyncRecord('u1')).outbox).toEqual([]);
        server.otherDevice({ 'form.level': '6' }); // r2

        const engine = makeEngine(client);
        await engine.start();
        expect(server.backups).toHaveLength(1);
        expect(server.backups[0].snapshot.data.formData.level).toBe('5');
        expect(form().level).toBe('6');
        expect(notices).toEqual([{ kind: 'collision', backupId: server.backups[0].id }]);
    });

    test('offline_edit_to_same_part_becomes_backup_not_overwrite', async () => {
        const { client, server } = await syncedDevice();
        server.setOffline(true);
        const offlinePage = makeEngine(client);
        expect(await offlinePage.start()).toBe('offline');
        setForm({ 'xp-current': '40' });
        await offlinePage.queueLocalChanges();
        expect(await offlinePage.flush()).toEqual({ status: 'offline' });
        offlinePage.stop();

        // Meanwhile the PC changed the same part; the phone reopens online.
        server.setOffline(false);
        server.otherDevice({ 'form.xp-current': '99' });
        const page = makeEngine(client);
        expect(await page.start()).toBe('ready');
        expect(server.backups).toHaveLength(1);
        expect(server.backups[0].snapshot.data.formData['xp-current']).toBe('40');
        expect(form()['xp-current']).toBe('99');
        expect((await loadSyncRecord('u1')).outbox).toEqual([]);
    });

    test('collision_keeps_outbox_when_backup_fails', async () => {
        const { client, server } = await syncedDevice();
        server.setOffline(true);
        const offlinePage = makeEngine(client);
        await offlinePage.start();
        setForm({ level: '5' });
        await offlinePage.queueLocalChanges();
        offlinePage.stop();
        server.setOffline(false);
        server.otherDevice({ 'form.level': '9' });
        server.failRpc('tos_create_backup');

        const page = makeEngine(client);
        await page.start();
        expect(page.getStatus()).toEqual({ state: 'error', waiting: 1 });
        expect((await loadSyncRecord('u1')).outbox).toHaveLength(1);
        expect(form().level).toBe('5');
        expect(server.liveParts()['form.level']).toBe('9');
        expect(server.backups).toHaveLength(0);
    });

    test('first_run_with_empty_cloud_uploads_everything', async () => {
        seedLocal();
        const { client, server } = createFakeSyncServer();
        const engine = makeEngine(client);
        expect(await engine.start()).toBe('ready');
        expect(server.liveParts()).toEqual(await localParts());
        expect(applyCalls(server)).toHaveLength(1);
        expect(applyCalls(server)[0].args.p_changes.every(c => c.base_revision === 0)).toBe(true);
        expect(server.backups).toHaveLength(0);
        expect(getLastSyncedUserId()).toBe('u1');
        expect(engine.getStatus()).toEqual({ state: 'synced', waiting: 0 });
    });

    test('first_run_with_cloud_backs_up_differing_local_then_takes_cloud', async () => {
        seedLocal({ ...FORM, level: '3', localOnly: 'mine' });
        const { client, server } = createFakeSyncServer();
        const cloud = await localParts();
        delete cloud['form.localOnly'];
        cloud['form.level'] = '9';
        server.otherDevice(cloud);

        const engine = makeEngine(client);
        expect(await engine.start()).toBe('ready');
        expect(server.backups).toHaveLength(1);
        expect(server.backups[0].snapshot.data.formData).toEqual(expect.objectContaining({ level: '3', localOnly: 'mine' }));
        expect(form().level).toBe('9');
        expect(form().localOnly).toBe('mine');
        expect(server.liveParts()['form.localOnly']).toBe('mine');
        expect(server.liveParts()['form.level']).toBe('9');
        expect(notices).toEqual([{ kind: 'collision', backupId: server.backups[0].id }]);
    });

    test('first_run_with_matching_cloud_makes_no_backup', async () => {
        seedLocal();
        const { client, server } = createFakeSyncServer();
        server.otherDevice(await localParts());
        const engine = makeEngine(client);
        expect(await engine.start()).toBe('ready');
        expect(server.backups).toHaveLength(0);
        expect(applyCalls(server)).toHaveLength(0);
        // The page shows the cloud's values, so its next edit goes up at r1 and applies.
        setForm({ level: '4' });
        await engine.syncNow();
        expect(applyCalls(server)[0].args.p_changes).toEqual([{ part_key: 'form.level', base_revision: 1, value: '4' }]);
        expect(server.liveParts()['form.level']).toBe('4');
        expect(server.backups).toHaveLength(0);
    });

    test('first_run_finished_by_a_trigger_records_the_account', async () => {
        seedLocal();
        const { client, server } = createFakeSyncServer();
        server.setOffline(true);
        const engine = makeEngine(client);
        expect(await engine.start()).toBe('offline');
        expect(getLastSyncedUserId()).toBeNull();
        server.setOffline(false);
        jest.useFakeTimers();
        localChanged(); // a first run that failed offline is retried by the next trigger
        await jest.advanceTimersByTimeAsync(2000);
        await jest.advanceTimersByTimeAsync(0);
        expect(getLastSyncedUserId()).toBe('u1');
        expect(server.liveParts()).toEqual(await localParts());
    });

    test('deferred_reload_queues_the_stale_autosave_first', async () => {
        const { client, server } = await syncedDevice();
        const reload = jest.fn();
        const engine = makeEngine(client, { reload });
        await engine.start();
        document.getElementById('notes').focus();
        server.otherDevice({ 'form.level': '7' }); // r2
        await engine.syncNow(); // storage now level 7; the page still shows 3; reload pending

        jest.useFakeTimers();
        setForm({ level: '3', keeperName: 'Typed' }); // the stale form autosaves
        localChanged();
        document.getElementById('notes').blur(); // and the player clicks away at once
        await jest.advanceTimersByTimeAsync(750);
        await jest.advanceTimersByTimeAsync(0);
        expect(reload).toHaveBeenCalledTimes(1);
        const queued = (await loadSyncRecord('u1')).outbox;
        expect(queued).toHaveLength(1);
        expect(queued[0].parts['form.level']).toEqual({ base_revision: 1, value: '3', by: engine._internal.tabId });
        expect(applyCalls(server)).toHaveLength(0);
        engine.stop();
        jest.useRealTimers();

        // The reloaded page: one clash, backed up; the other device's 7 survives.
        const reloaded = makeEngine(client);
        await reloaded.start();
        expect(server.liveParts()['form.level']).toBe('7');
        expect(server.backups).toHaveLength(1);
        expect(server.backups[0].snapshot.data.formData).toEqual(expect.objectContaining({ level: '3', keeperName: 'Typed' }));
    });

    test('stop_mid_debounce_then_start_queues_the_edit', async () => {
        const { client, server } = await syncedDevice();
        const engine = makeEngine(client);
        await engine.start();
        jest.useFakeTimers();
        setForm({ level: '4' });
        localChanged();
        await jest.advanceTimersByTimeAsync(500);
        engine.stop();
        await jest.advanceTimersByTimeAsync(5000);
        expect(applyCalls(server)).toHaveLength(0);
        jest.useRealTimers();
        const next = makeEngine(client);
        await next.start();
        expect(server.liveParts()['form.level']).toBe('4');
    });

    test('online_flushes_and_pagehide_queues', async () => {
        const { client, server } = await syncedDevice();
        const engine = makeEngine(client);
        await engine.start();
        server.setOffline(true);
        setForm({ level: '4' });
        window.dispatchEvent(new Event('pagehide'));
        await new Promise(r => setTimeout(r, 10));
        expect((await loadSyncRecord('u1')).outbox).toHaveLength(1);
        server.setOffline(false);
        window.dispatchEvent(new Event('online'));
        await new Promise(r => setTimeout(r, 10));
        expect(server.liveParts()['form.level']).toBe('4');
        expect(engine.getStatus()).toEqual({ state: 'synced', waiting: 0 });
    });

    test('debounce_groups_writes_of_one_action', async () => {
        const { client, server } = await syncedDevice();
        const engine = makeEngine(client);
        await engine.start();
        jest.useFakeTimers();
        setForm({ level: '4' });
        localChanged();
        expect(engine.getStatus().state).toBe('saving');
        await jest.advanceTimersByTimeAsync(100);
        setForm({ smp: '5' });
        localChanged();
        await jest.advanceTimersByTimeAsync(100);
        safeSetJSON(STORAGE_KEYS.DUSTY_BLUEPRINTS, 3, true);
        localChanged();
        await jest.advanceTimersByTimeAsync(1999);
        expect(applyCalls(server)).toHaveLength(0);
        await jest.advanceTimersByTimeAsync(1);
        await jest.advanceTimersByTimeAsync(0);
        expect(applyCalls(server)).toHaveLength(1);
        expect(applyCalls(server)[0].args.p_changes.map(c => c.part_key))
            .toEqual(['form.level', 'form.smp', 'state.dustyBlueprints']);
        expect(engine.getStatus()).toEqual({ state: 'synced', waiting: 0 });
    });

    test('remote_change_reloads_unless_mid_edit', async () => {
        const { client, server } = await syncedDevice();
        const reload = jest.fn();
        const engine = makeEngine(client, { reload });
        await engine.start();
        document.getElementById('notes').focus();
        server.otherDevice({ 'form.level': '7' });
        await engine.syncNow();
        expect(form().level).toBe('7');
        expect(reload).not.toHaveBeenCalled();
        expect(notices).toEqual([{ kind: 'remote-update-pending' }]);

        jest.useFakeTimers();
        document.getElementById('notes').blur();
        await jest.advanceTimersByTimeAsync(749);
        expect(reload).not.toHaveBeenCalled(); // waits for quiet (the form autosave's debounce)
        await jest.advanceTimersByTimeAsync(1);
        await jest.advanceTimersByTimeAsync(0);
        expect(reload).toHaveBeenCalledTimes(1);
        document.getElementById('btn').click();
        await jest.advanceTimersByTimeAsync(1000);
        expect(reload).toHaveBeenCalledTimes(1);
        expect(notices).toEqual([{ kind: 'remote-update-pending' }]);
    });

    test('remote_change_reloads_at_once_when_not_mid_edit', async () => {
        const { client, server } = await syncedDevice();
        const reload = jest.fn();
        const engine = makeEngine(client, { reload });
        await engine.start();
        server.otherDevice({ 'form.level': '7' });
        await engine.syncNow();
        expect(reload).toHaveBeenCalledTimes(1);
    });

    test('pull_before_first_render_does_not_reload', async () => {
        const { client, server } = await syncedDevice();
        server.otherDevice({ 'form.level': '7' });
        const reload = jest.fn();
        const gate = beginInitialPullGate();
        const engine = makeEngine(client, { reload });
        await engine.start();
        gate.settle();
        expect(form().level).toBe('7');
        expect(reload).not.toHaveBeenCalled();
        // The page loads level 7 and is current: its next save goes up at r2.
        setForm({ smp: '3' });
        await engine.syncNow();
        expect(applyCalls(server).pop().args.p_changes).toEqual([{ part_key: 'form.smp', base_revision: 1, value: '3' }]);
        expect(server.backups).toHaveLength(0);
    });

    test('hidden_tab_reloads_when_visible', async () => {
        const { client, server } = await syncedDevice();
        const reload = jest.fn();
        const engine = makeEngine(client, { reload });
        await engine.start();
        visibility = 'hidden';
        server.otherDevice({ 'form.level': '7' });
        await engine.syncNow();
        expect(reload).not.toHaveBeenCalled();
        jest.useFakeTimers();
        visibility = 'visible';
        document.dispatchEvent(new Event('visibilitychange'));
        await jest.advanceTimersByTimeAsync(750);
        await jest.advanceTimersByTimeAsync(0);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    test('broadcast_from_other_tab_triggers_refresh', async () => {
        const channels = [];
        global.BroadcastChannel = class {
            constructor(name) { this.name = name; this.posted = []; channels.push(this); }
            postMessage(msg) { this.posted.push(msg); }
            close() { this.closed = true; }
        };
        const { client, server } = await syncedDevice();
        const reload = jest.fn();
        const engine = makeEngine(client, { reload });
        await engine.start();
        const channel = channels.find(c => !c.closed);
        expect(channel.name).toBe('tos-sync');

        channel.onmessage({ data: { type: 'changed', userId: 'u2', tabId: 'other' } });
        expect(reload).not.toHaveBeenCalled();
        channel.onmessage({ data: { type: 'changed', userId: 'u1', tabId: 'other' } });
        expect(reload).toHaveBeenCalledTimes(1);

        // This tab's own pushes are announced to the others.
        setForm({ level: '4' });
        await engine.syncNow();
        expect(channel.posted).toEqual([expect.objectContaining({ type: 'changed', userId: 'u1' })]);
        expect(server.liveParts()['form.level']).toBe('4');
        engine.stop();
        expect(channel.closed).toBe(true);
    });

    test('stale_page_waiting_to_reload_queues_but_does_not_flush', async () => {
        const { client, server } = await syncedDevice();
        const engine = makeEngine(client);
        await engine.start();
        document.getElementById('notes').focus();
        server.otherDevice({ 'form.level': '7' });
        await engine.syncNow(); // reload pending (mid-edit)
        jest.useFakeTimers();
        setForm({ level: '3', smp: '9' }); // the stale form autosaves
        localChanged();
        await jest.advanceTimersByTimeAsync(2000);
        await jest.advanceTimersByTimeAsync(0);
        expect((await loadSyncRecord('u1')).outbox).toHaveLength(1);
        expect(applyCalls(server)).toHaveLength(0);
        expect(server.backups).toHaveLength(0);
    });

    describe('values a pull overwrote, written back (record.replaced)', () => {
        /** A page that pulled the other device's value and is reloading. */
        async function pullAndReload(client) {
            const page = makeEngine(client, { reload: jest.fn() });
            await page.start();
            await page.syncNow();
            page.stop();
        }

        test('stale_tab_write_after_pull_becomes_collision', async () => {
            const { client, server } = await syncedDevice();
            const tabB = makeEngine(client, { reload: jest.fn() }); // loaded at r1, then goes stale
            await tabB.start();
            server.otherDevice({ 'form.level': '9' }); // r2
            await pullAndReload(client); // tab A pulls r2 and reloads
            const tabA = makeEngine(client, { reload: jest.fn() }); // the reloaded tab A: current at r2
            await tabA.start();
            expect(form().level).toBe('9');

            // Tab B, still showing level 3, autosaves its whole form; tab A's next sync queues it.
            setForm({ level: '3' });
            await tabA.syncNow();
            expect(server.liveParts()['form.level']).toBe('9');
            expect(server.backups).toHaveLength(1);
            expect(server.backups[0].snapshot.data.formData.level).toBe('3');
            expect(form().level).toBe('9');
            expect(applyCalls(server).every(c => !(c.args.p_changes.some(p => p.part_key === 'form.level' && p.base_revision === 2)))).toBe(true);
        });

        test('closed_tab_debounce_after_pull_becomes_collision', async () => {
            const { client, server } = await syncedDevice();
            const page = makeEngine(client, { reload: jest.fn() });
            await page.start();
            server.otherDevice({ 'form.level': '9' });
            await page.syncNow(); // pulled: storage 9, page still shows 3, reload on its way
            setForm({ level: '3' }); // the stale form autosaves inside the debounce...
            page.stop(); // ...and the page is gone before it queued anything

            const next = makeEngine(client);
            await next.start();
            expect(server.liveParts()['form.level']).toBe('9');
            expect(server.backups).toHaveLength(1);
            expect(server.backups[0].snapshot.data.formData.level).toBe('3');
            expect(form().level).toBe('9');
        });

        test('older_stale_value_after_two_pulls_still_collides', async () => {
            const { client, server } = await syncedDevice();
            server.otherDevice({ 'form.level': '5' }); // r2
            await pullAndReload(client);
            server.otherDevice({ 'form.level': '9' }); // r3
            await pullAndReload(client);
            expect((await loadSyncRecord('u1')).replaced['form.level'].map(e => e.value)).toEqual(['3', '5']);

            // A page loaded before both pulls writes its level 3 back.
            setForm({ level: '3' });
            const next = makeEngine(client);
            await next.start();
            expect(server.liveParts()['form.level']).toBe('9');
            expect(server.backups).toHaveLength(1);
            expect(server.backups[0].snapshot.data.formData.level).toBe('3');
            expect(form().level).toBe('9');
        });

        test('replaced_value_written_with_no_own_edit_event_is_a_collision_with_a_backup', async () => {
            // No `tos:localStateChanged` from this page: as far as the engine can tell, another
            // tab wrote it, so it clashes (nothing is lost, it is in the backup). The same value
            // written by this page's own edit applies: see syncEngineRedo.test.js.
            const { client, server } = await syncedDevice();
            server.otherDevice({ 'form.level': '9' });
            await pullAndReload(client);
            const page = makeEngine(client);
            await page.start();
            setForm({ level: '3' }); // the player really means 3 again
            await page.syncNow();
            expect(server.backups).toHaveLength(1);
            expect(server.backups[0].snapshot.data.formData.level).toBe('3');
            expect(form().level).toBe('9');
            expect(notices.some(n => n.kind === 'collision')).toBe(true);
        });

        test('replaced_entries_clear_on_a_new_value_or_our_accepted_push', async () => {
            const { client, server } = await syncedDevice();
            server.otherDevice({ 'form.level': '9' });
            await pullAndReload(client);
            expect((await loadSyncRecord('u1')).replaced['form.level']).toEqual([{ revision: 1, value: '3' }]);
            const page = makeEngine(client);
            await page.start();
            setForm({ level: '4' }); // a new value: queued normally, the stale entry goes
            await page.syncNow();
            expect(server.liveParts()['form.level']).toBe('4');
            expect(server.backups).toHaveLength(0);
            expect((await loadSyncRecord('u1')).replaced['form.level']).toBeUndefined();
        });

        test('first_run_records_the_values_it_overwrote', async () => {
            seedLocal({ ...FORM, level: '3' });
            const { client, server } = createFakeSyncServer();
            const cloud = await localParts();
            cloud['form.level'] = '9';
            server.otherDevice(cloud);
            const first = makeEngine(client);
            await first.start(); // backs up 3, takes 9
            first.stop();
            expect((await loadSyncRecord('u1')).replaced['form.level']).toEqual([{ revision: 0, value: '3' }]);

            setForm({ level: '3' }); // a page from before the first run writes 3 back
            const next = makeEngine(client);
            await next.start();
            expect(server.liveParts()['form.level']).toBe('9');
            expect(server.backups).toHaveLength(2);
            expect(form().level).toBe('9');
        });
    });
});

describe('what the engine reports (Stage 3 Task 7)', () => {
    test('reloading_shows_before_reload', async () => {
        const { client, server } = await syncedDevice();
        const seen = [];
        const onStatus = (e) => seen.push(e.detail.state);
        window.addEventListener('tos:syncStatus', onStatus);
        let stateAtReload = null;
        const engine = makeEngine(client, { reload: jest.fn(() => { stateAtReload = seen[seen.length - 1]; }) });
        await engine.start();
        server.otherDevice({ 'form.level': '9' });
        await engine.syncNow(); // pulled, not mid-edit: reloads now
        window.removeEventListener('tos:syncStatus', onStatus);
        expect(stateAtReload).toBe('reloading');
        expect(engine.getStatus().state).toBe('reloading');
    });

    test('client_outcomes_logged_once_per_state_change', async () => {
        const { client, server } = await syncedDevice();
        const engine = makeEngine(client);
        await engine.start();
        const inserts = [];
        client.from.mockImplementation(() => ({ insert: jest.fn(async (row) => { inserts.push(row); return { error: null }; }) }));

        server.setOffline(true, 'error');
        setForm({ level: '4' });
        await engine.syncNow(); // offline
        await engine.syncNow(); // still offline: no second event
        await engine.flush();
        server.setOffline(false);
        await engine.syncNow(); // online again
        expect(inserts.map(r => r.event_type)).toEqual(['offline']);
        expect(inserts[0]).toMatchObject({ user_id: 'u1', event_type: 'offline', schema_version: SCHEMA_VERSION });

        server.setOffline(true, 'error');
        await engine.syncNow(); // a new change of state: logged again
        expect(inserts.map(r => r.event_type)).toEqual(['offline', 'offline']);
    });

    test.each([
        ['blocked', (s) => { s.schemaVersion = SCHEMA_VERSION + 1; s.otherDevice({ 'form.level': '9' }); }],
        ['error', (s) => s.failRpc('tos_get_changes')]
    ])('a %s outcome is logged once', async (type, breakIt) => {
        const { client, server } = await syncedDevice();
        const engine = makeEngine(client);
        await engine.start();
        const inserts = [];
        client.from.mockImplementation(() => ({ insert: jest.fn(async (row) => { inserts.push(row); return { error: null }; }) }));
        breakIt(server);
        await engine.syncNow();
        await engine.syncNow();
        expect(inserts.map(r => r.event_type)).toEqual([type]);
    });
});
