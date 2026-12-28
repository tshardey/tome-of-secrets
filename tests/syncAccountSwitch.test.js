/**
 * @jest-environment jsdom
 *
 * Switching accounts (cloud save sync, Stage 3 Task 4).
 *
 * One browser holds one local save. When account B signs in where account A last synced:
 * 1. A's unsynced work (queued, or saved but not queued yet) is kept on A's own sync record as
 *    a pending backup; it can't go to A's cloud while B is signed in.
 * 2. B's save replaces the local save: B's cloud save, or an empty save. Nothing of A's is
 *    ever uploaded into B.
 * 3. The browser's last account becomes B.
 * A's pending backup goes up (reason `account_switch`) the next time A starts here.
 *
 * Each account has its own fake server, so "nothing of A's reaches B" is checked directly.
 */
import { createSyncEngine } from '../assets/js/services/syncEngine.js';
import { __resetInitialPullGateForTests, beginInitialPullGate } from '../assets/js/services/syncBoot.js';
import { buildLocalSnapshot } from '../assets/js/services/saveSnapshot.js';
import { snapshotToParts } from '../assets/js/services/saveParts.js';
import {
    loadSyncRecord,
    __setSyncStoreBackendForTests,
    getLastSyncedUserId
} from '../assets/js/services/syncStore.js';
import { STORAGE_KEYS, createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { safeGetJSON, safeSetJSON } from '../assets/js/utils/storage.js';
import { SCHEMA_VERSION, resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';
import { createFakeSyncServer } from './helpers/fakeSyncServer.js';

const A_FORM = { keeperName: 'Ada', level: '7' };
const A_BOOKS = { a1: { id: 'a1', title: 'Middlemarch', status: 'reading', links: [] } };
const B_FORM = { keeperName: 'Bea', level: '2' };
const B_BOOKS = { b1: { id: 'b1', title: 'Piranesi', status: 'read', links: [] } };

const form = () => safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {});
const books = () => safeGetJSON(STORAGE_KEYS.BOOKS, {});

function writeLocal(formData, bookMap) {
    localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
    safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, formData, true);
    safeSetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, [], true);
    safeSetJSON(STORAGE_KEYS.BOOKS, bookMap, true);
}

/** Everything any call to this server carried, as text: for "nothing of A's got here". */
const sentText = (server) => JSON.stringify(server.calls.map(c => c.args));

let engines;
/**
 * A page load: as in production, the sheet waits for the engine's first sync (the pre-render
 * gate), so a switch happens before anything renders. `rendered: true` starts the engine on a
 * page that already shows the local save (an account change after the page loaded).
 */
async function start(client, userId, { rendered = false } = {}) {
    const reload = jest.fn();
    const engine = createSyncEngine({ supabase: client, userId, reload });
    engines.push(engine);
    const gate = rendered ? null : beginInitialPullGate(60000);
    const result = await engine.start();
    if (gate) gate.settle();
    return { engine, reload, result };
}

/** Account A synced on this browser; A's page is closed again. */
async function accountASynced() {
    writeLocal(A_FORM, A_BOOKS);
    const a = createFakeSyncServer({ userId: 'A' });
    const page = await start(a.client, 'A');
    expect(page.result).toBe('ready');
    expect(a.server.liveParts()['form.keeperName']).toBe('Ada');
    page.engine.stop();
    return a;
}

/** Account B with a cloud save of its own (from another device). */
async function accountBWithSave() {
    const b = createFakeSyncServer({ userId: 'B' });
    const other = {
        ...Object.fromEntries([...snapshotToParts({ data: {
            formData: B_FORM,
            characterState: { ...createEmptyCharacterState(), books: B_BOOKS },
            monthlyCompletedBooks: []
        } })])
    };
    b.server.otherDevice(other);
    return b;
}

beforeEach(() => {
    localStorage.clear();
    resetSchemaWriteGateForTests();
    __setSyncStoreBackendForTests(null);
    __resetInitialPullGateForTests();
    engines = [];
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    engines.forEach(e => e.stop());
    __resetInitialPullGateForTests();
    jest.restoreAllMocks();
});

describe('switching accounts', () => {
    test('switch_to_account_with_cloud_save_replaces_local', async () => {
        await accountASynced();
        const b = await accountBWithSave();

        const page = await start(b.client, 'B');
        expect(page.result).toBe('ready');
        expect(form()).toEqual(B_FORM);
        expect(books()).toEqual(B_BOOKS);
        expect(getLastSyncedUserId()).toBe('B');
        expect(b.server.backups).toHaveLength(0);
        expect(sentText(b.server)).not.toContain('Ada');
        expect(sentText(b.server)).not.toContain('Middlemarch');
        expect(b.server.liveParts()['form.keeperName']).toBe('Bea');
        const record = await loadSyncRecord('B');
        expect(record.outbox).toHaveLength(0);
        expect(record.base['form.keeperName'].value).toBe('Bea');
    });

    test('the previous account\'s sprints and days never stay in the new account\'s save', async () => {
        safeSetJSON(STORAGE_KEYS.READING_SPRINTS, [{ id: 'ada-sprint' }], true);
        safeSetJSON(STORAGE_KEYS.ATMOSPHERIC_BUFFS, { 'the-cozy-hearth': { daysUsed: 3, isActive: true, loggedOn: [] } }, true);
        await accountASynced();
        const b = createFakeSyncServer({ userId: 'B' });
        b.server.otherDevice({ 'form.keeperName': 'Bea' }); // a cloud save with neither key

        expect((await start(b.client, 'B')).result).toBe('ready');
        expect(safeGetJSON(STORAGE_KEYS.READING_SPRINTS, null)).toEqual([]);
        expect(safeGetJSON(STORAGE_KEYS.ATMOSPHERIC_BUFFS, null)).toEqual({});
        expect(sentText(b.server)).not.toContain('ada-sprint');
    });

    test('a sprint in progress and its setup go with the account; a refused switch keeps them', async () => {
        await accountASynced();
        const running = {
            id: 'ada-sprint', startedAt: '2026-12-26T18:00:00.000Z', date: '2026-12-26', plannedMinutes: 25,
            atmospheres: [], bookId: 'a1', bookTitle: 'Middlemarch', endedAt: null, result: null
        };
        safeSetJSON(STORAGE_KEYS.RUNNING_SPRINT, running);
        safeSetJSON(STORAGE_KEYS.SPRINT_SETUP, { plannedMinutes: 45, atmospheres: [], bookId: 'a1' });
        const b = await accountBWithSave();

        // The same account again, or a switch that could not happen: the sprint runs on.
        b.server.setOffline(true);
        (await start(b.client, 'B')).engine.stop();
        expect(safeGetJSON(STORAGE_KEYS.RUNNING_SPRINT)).toEqual(running);
        expect(safeGetJSON(STORAGE_KEYS.SPRINT_SETUP)).not.toBeNull();

        b.server.setOffline(false);
        expect((await start(b.client, 'B')).result).toBe('ready');
        expect(safeGetJSON(STORAGE_KEYS.RUNNING_SPRINT)).toBeNull();
        expect(safeGetJSON(STORAGE_KEYS.SPRINT_SETUP)).toBeNull();
        expect(sentText(b.server)).not.toContain('ada-sprint');
    });

    test('the sprint is gone before the new save is written, and comes back if that write fails', async () => {
        await accountASynced();
        const running = { id: 'ada-sprint' };
        const setup = { plannedMinutes: 45, atmospheres: [], bookId: 'a1' };
        safeSetJSON(STORAGE_KEYS.RUNNING_SPRINT, running);
        safeSetJSON(STORAGE_KEYS.SPRINT_SETUP, setup);
        const b = await accountBWithSave();
        // A newer build takes the save the moment the sprint is cleared, so the write is refused.
        const { removeItem } = Storage.prototype;
        const cleared = [];
        jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (key) {
            removeItem.call(this, key);
            if (key !== STORAGE_KEYS.RUNNING_SPRINT) return;
            cleared.push(books());
            localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION + 1));
        });

        expect((await start(b.client, 'B')).result).toBe('blocked');
        expect(cleared).toEqual([A_BOOKS]); // still A's save at that moment
        expect(books()).toEqual(A_BOOKS);
        expect(getLastSyncedUserId()).toBe('A');
        expect(safeGetJSON(STORAGE_KEYS.RUNNING_SPRINT)).toEqual(running);
        expect(safeGetJSON(STORAGE_KEYS.SPRINT_SETUP)).toEqual(setup);
    });

    test('signing in for the first time, or again as the same account, keeps the running sprint', async () => {
        safeSetJSON(STORAGE_KEYS.RUNNING_SPRINT, { id: 'mine' });
        const a = await accountASynced();
        expect(safeGetJSON(STORAGE_KEYS.RUNNING_SPRINT)).toEqual({ id: 'mine' });
        await start(a.client, 'A');
        expect(safeGetJSON(STORAGE_KEYS.RUNNING_SPRINT)).toEqual({ id: 'mine' });
    });

    test('switch_to_account_without_cloud_save_starts_empty', async () => {
        await accountASynced();
        const b = createFakeSyncServer({ userId: 'B' });

        const page = await start(b.client, 'B');
        expect(page.result).toBe('ready');
        expect(form()).toEqual({});
        expect(books()).toEqual({});
        const local = (await buildLocalSnapshot()).data.characterState;
        expect(local).toEqual(createEmptyCharacterState());
        expect(getLastSyncedUserId()).toBe('B');
        expect(sentText(b.server)).not.toContain('Ada');
        expect(sentText(b.server)).not.toContain('Middlemarch');
        expect(b.server.backups).toHaveLength(0);
    });

    test('switch_keeps_previous_accounts_queued_work', async () => {
        const a = await accountASynced();
        // A plays offline: one edit queued, one saved but not queued yet (the tab closed).
        const pageA = await start(a.client, 'A');
        a.server.setOffline(true);
        writeLocal({ ...A_FORM, level: '8' }, A_BOOKS);
        await pageA.engine.queueLocalChanges();
        await pageA.engine.flush();
        writeLocal({ ...A_FORM, level: '9' }, A_BOOKS);
        pageA.engine.stop();
        expect((await loadSyncRecord('A')).outbox).toHaveLength(1);

        const b = await accountBWithSave();
        await start(b.client, 'B');
        expect(form()).toEqual(B_FORM);
        expect(sentText(b.server)).not.toContain('Ada');

        const recordA = await loadSyncRecord('A');
        expect(recordA.outbox).toHaveLength(0);
        expect(recordA.pendingBackups).toHaveLength(1);
        expect(recordA.pendingBackups[0].snapshot.data.formData).toEqual({ ...A_FORM, level: '9' });
        expect(typeof recordA.pendingBackups[0].createdAt).toBe('string');
        expect(a.server.liveParts()['form.level']).toBe('7'); // nothing reached A's cloud yet
    });

    test('a synced account leaves no pending backup when it switches', async () => {
        await accountASynced();
        const b = await accountBWithSave();
        await start(b.client, 'B');
        expect((await loadSyncRecord('A')).pendingBackups).toBeUndefined();
    });

    test('pending_backup_uploads_on_next_start_of_that_account', async () => {
        const a = await accountASynced();
        const pageA = await start(a.client, 'A');
        a.server.setOffline(true);
        writeLocal({ ...A_FORM, level: '8' }, A_BOOKS);
        await pageA.engine.queueLocalChanges();
        pageA.engine.stop();
        a.server.setOffline(false);

        const b = await accountBWithSave();
        (await start(b.client, 'B')).engine.stop();

        // A signs in again here: B's save is set aside the same way, A's comes back, and A's
        // offline work is kept as a backup in A's cloud.
        const again = await start(a.client, 'A');
        expect(again.result).toBe('ready');
        expect(a.server.backups).toHaveLength(1);
        expect(a.server.backups[0].reason).toBe('account_switch');
        expect(a.server.backups[0].snapshot.data.formData.level).toBe('8');
        expect((await loadSyncRecord('A')).pendingBackups).toBeUndefined();
        expect(form()).toEqual(A_FORM);
        expect(books()).toEqual(A_BOOKS);
        expect(getLastSyncedUserId()).toBe('A');
        expect(a.server.liveParts()['form.level']).toBe('7'); // the cloud save is unchanged
        expect(sentText(a.server)).not.toContain('Bea');
    });

    test('pending_backup_upload_failure_keeps_it', async () => {
        const a = await accountASynced();
        const pageA = await start(a.client, 'A');
        a.server.setOffline(true);
        writeLocal({ ...A_FORM, level: '8' }, A_BOOKS);
        await pageA.engine.queueLocalChanges();
        pageA.engine.stop();
        a.server.setOffline(false);
        const b = await accountBWithSave();
        (await start(b.client, 'B')).engine.stop();

        a.server.failRpc('tos_create_backup');
        const again = await start(a.client, 'A');
        expect(a.server.backups).toHaveLength(0);
        expect((await loadSyncRecord('A')).pendingBackups).toHaveLength(1);
        expect(form()).toEqual(A_FORM); // the switch itself still happened

        // A later sync retries it.
        a.server.failRpc('tos_create_backup', null);
        await again.engine.syncNow();
        expect(a.server.backups).toHaveLength(1);
        expect(a.server.backups[0].reason).toBe('account_switch');
        expect((await loadSyncRecord('A')).pendingBackups).toBeUndefined();
    });

    test('an offline switch changes nothing and tries again next start', async () => {
        await accountASynced();
        const b = await accountBWithSave();
        b.server.setOffline(true);

        const page = await start(b.client, 'B');
        expect(page.result).toBe('offline');
        expect(form()).toEqual(A_FORM);
        expect(getLastSyncedUserId()).toBe('A');
        expect((await loadSyncRecord('B')).isNew).toBe(true);
        page.engine.stop();

        b.server.setOffline(false);
        expect((await start(b.client, 'B')).result).toBe('ready');
        expect(form()).toEqual(B_FORM);
        expect(sentText(b.server)).not.toContain('Ada');
    });

    test('a switch to an account whose save is from a newer build is refused', async () => {
        await accountASynced();
        const b = await accountBWithSave();
        b.server.schemaVersion = SCHEMA_VERSION + 1;

        const page = await start(b.client, 'B');
        expect(page.result).toBe('blocked');
        expect(form()).toEqual(A_FORM);
        expect(getLastSyncedUserId()).toBe('A');
    });

    test('first_account_on_fresh_browser_adopts_local_save', async () => {
        writeLocal(A_FORM, A_BOOKS);
        const a = createFakeSyncServer({ userId: 'A' });
        const page = await start(a.client, 'A');
        expect(page.result).toBe('ready');
        expect(a.server.liveParts()['form.keeperName']).toBe('Ada');
        expect(a.server.liveParts()['state.books']).toEqual(A_BOOKS);
        expect(getLastSyncedUserId()).toBe('A');
    });

    test('the engine no longer stops with action-needed for another account', async () => {
        await accountASynced();
        const b = await accountBWithSave();
        const page = await start(b.client, 'B');
        expect(page.engine.getStatus().state).not.toBe('action-needed');
        expect(b.client.rpc).toHaveBeenCalled();
    });

    test('a page already showing the previous save reloads instead of switching under it', async () => {
        await accountASynced();
        const b = await accountBWithSave();
        document.body.innerHTML = '<input id="name" type="text">';
        document.getElementById('name').focus(); // mid-edit: the reload waits

        const page = await start(b.client, 'B', { rendered: true });
        expect(form()).toEqual(A_FORM);
        expect(getLastSyncedUserId()).toBe('A');
        expect((await loadSyncRecord('B')).isNew).toBe(true);
        expect(page.reload).not.toHaveBeenCalled();

        // The stale page saves its form (A's) and keeps syncing: nothing of it reaches B.
        writeLocal({ ...A_FORM, level: '8' }, A_BOOKS);
        window.dispatchEvent(new CustomEvent('tos:localStateChanged', { detail: { source: 'form' } }));
        await page.engine.queueLocalChanges();
        await page.engine.flush();
        await page.engine.syncNow();
        expect(sentText(b.server)).not.toContain('Ada');
        expect(b.server.backups).toHaveLength(0);

        // The edit ends: the page reloads, and the reloaded page switches before it renders.
        document.getElementById('name').blur();
        document.body.innerHTML = '';
        page.engine.stop();
        const reloaded = await start(b.client, 'B');
        expect(reloaded.result).toBe('ready');
        expect(form()).toEqual(B_FORM);
        expect((await loadSyncRecord('A')).pendingBackups[0].snapshot.data.formData.level).toBe('8');
        expect(sentText(b.server)).not.toContain('Ada');
    });

    test('a rendered page that is not mid-edit reloads at once', async () => {
        await accountASynced();
        const b = await accountBWithSave();
        const page = await start(b.client, 'B', { rendered: true });
        expect(page.reload).toHaveBeenCalledTimes(1);
        expect(form()).toEqual(A_FORM);
    });

    test('an engine for an account that is no longer signed in never switches', async () => {
        await accountASynced();
        const b = await accountBWithSave();
        b.client.auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'A' } } }, error: null });
        await start(b.client, 'B');
        expect(form()).toEqual(A_FORM);
        expect(getLastSyncedUserId()).toBe('A');
    });

    test('a retried switch keeps one pending backup of the same save', async () => {
        const a = await accountASynced();
        const pageA = await start(a.client, 'A');
        a.server.setOffline(true);
        writeLocal({ ...A_FORM, level: '8' }, A_BOOKS);
        await pageA.engine.queueLocalChanges();
        pageA.engine.stop();
        const b = await accountBWithSave();

        // The first attempt sees the save change under it (after the pending backup was kept).
        const getItem = Storage.prototype.getItem;
        let formReads = 0;
        const spy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(function (key) {
            const value = getItem.call(this, key);
            if (key === STORAGE_KEYS.CHARACTER_SHEET_FORM && ++formReads === 2) {
                return JSON.stringify({ ...A_FORM, level: 'changing' });
            }
            return value;
        });
        const first = await start(b.client, 'B');
        spy.mockRestore();
        expect(first.result).toBe('offline');
        expect(form().level).toBe('8');
        expect((await loadSyncRecord('A')).pendingBackups).toHaveLength(1);
        first.engine.stop();

        await start(b.client, 'B');
        expect(form()).toEqual(B_FORM);
        expect((await loadSyncRecord('A')).pendingBackups).toHaveLength(1);
    });

    test('the switch forgets the old engine last-synced hash', async () => {
        await accountASynced();
        localStorage.setItem('tos_cloud_lastSyncedHash', 'abc');
        const b = await accountBWithSave();
        await start(b.client, 'B');
        expect(localStorage.getItem('tos_cloud_lastSyncedHash')).toBeNull();
    });
});

describe('a client signed in as another account', () => {
    test('an engine whose account is no longer the session sends nothing', async () => {
        const a = await accountASynced();
        const page = await start(a.client, 'A');
        writeLocal({ ...A_FORM, level: '8' }, A_BOOKS);
        await page.engine.queueLocalChanges();
        a.client.auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'B' } } }, error: null });
        const before = a.server.calls.length;
        await page.engine.flush();
        await page.engine.syncNow();
        await page.engine.pull();
        expect(a.server.calls.slice(before).map(c => c.name)).toEqual([]);
    });
});
