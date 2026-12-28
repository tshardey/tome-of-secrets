/**
 * @jest-environment jsdom
 *
 * Restoring a backup (cloud save sync, Stage 3 Task 5).
 *
 * engine.restoreBackup(id), inside the sync lock:
 * 1. flush what waits; 2. back up the current save (`before_restore`); 3. fetch the backup and
 * the cloud; 4. send the backup's differences from the cloud as one change set on the cloud's
 * current revisions (parts the backup lacks go up deleted); 5. on a conflict, once more, then
 * give up; 6. write it locally and reload.
 * A backup from a newer build is refused before anything is written; an older one is migrated.
 */
import { createSyncEngine } from '../assets/js/services/syncEngine.js';
import { __resetInitialPullGateForTests } from '../assets/js/services/syncBoot.js';
import { buildLocalSnapshot } from '../assets/js/services/saveSnapshot.js';
import { snapshotToParts } from '../assets/js/services/saveParts.js';
import { loadSyncRecord, __setSyncStoreBackendForTests, getDeviceId } from '../assets/js/services/syncStore.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { safeGetJSON, safeSetJSON } from '../assets/js/utils/storage.js';
import { SCHEMA_VERSION, resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';
import { createFakeSyncServer } from './helpers/fakeSyncServer.js';

const FORM = { keeperName: 'Keeper', level: '3' };
const BOOK = { id: 'b1', title: 'Piranesi', status: 'reading', type: 'book', tags: [], links: [] };

const form = () => safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {});
const books = () => safeGetJSON(STORAGE_KEYS.BOOKS, {});
const callNames = (server) => server.calls.map(c => c.name);
const applyCalls = (server) => server.calls.filter(c => c.name === 'tos_apply_change_set');

function writeLocal(formData, bookMap = { b1: BOOK }) {
    safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, formData, true);
    safeSetJSON(STORAGE_KEYS.BOOKS, bookMap, true);
}

let engines;
let server;
let client;
let page;

/** A device synced at r1; the save as it was then is backup #1 (made by another device). */
async function syncedWithBackup() {
    localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
    writeLocal(FORM);
    safeSetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, [], true);
    ({ client, server } = createFakeSyncServer());
    const snapshot = await buildLocalSnapshot();
    server.otherDevice(Object.fromEntries(snapshotToParts(snapshot)));
    await client.rpc('tos_create_backup', { p_snapshot: snapshot, p_reason: 'collision', p_device: 'phone' });
    server.calls.length = 0;
    page = await start();
    return snapshot;
}

async function start() {
    const reload = jest.fn();
    const engine = createSyncEngine({ supabase: client, userId: 'u1', reload, restoreReloadMs: 0 });
    engines.push(engine);
    expect(await engine.start()).toBe('ready');
    return { engine, reload };
}

/** This page pulls (which reloads it): the reloaded page is the one that goes on. */
async function pullAndReload() {
    await page.engine.syncNow();
    page.engine.stop();
    page = await start();
}

/** Since the backup: another device changed the level and added a field (r2). */
function cloudMovesOn() {
    server.otherDevice({ 'form.level': '9', 'form.notes': 'later' });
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
    jest.useRealTimers();
    jest.restoreAllMocks();
});

describe('restoreBackup', () => {
    test('restore_backs_up_current_first', async () => {
        await syncedWithBackup();
        cloudMovesOn();
        await pullAndReload(); // this device now holds level 9

        expect(await page.engine.restoreBackup(1)).toEqual({ status: 'restored' });
        const names = callNames(server);
        const backupAt = server.calls.findIndex(c => c.name === 'tos_create_backup');
        expect(backupAt).toBeGreaterThan(-1);
        expect(server.calls[backupAt].args.p_reason).toBe('before_restore');
        expect(server.calls[backupAt].args.p_snapshot.data.formData.level).toBe('9');
        expect(names.lastIndexOf('tos_apply_change_set')).toBeGreaterThan(backupAt);
        expect(server.backups.map(b => b.reason)).toEqual(['collision', 'before_restore']);
    });

    test('restore_applies_backup_as_one_change_set_on_current_revisions', async () => {
        await syncedWithBackup();
        cloudMovesOn();
        await pullAndReload();
        server.calls.length = 0;

        expect(await page.engine.restoreBackup(1)).toEqual({ status: 'restored' });
        expect(page.engine.getStatus().state).toBe('synced');
        await new Promise(r => setTimeout(r, 5)); // the result shows, then the page reloads
        const applies = applyCalls(server);
        expect(applies).toHaveLength(1);
        expect(applies[0].args.p_changes).toEqual([
            { part_key: 'form.level', base_revision: 2, value: '3' },
            { part_key: 'form.notes', base_revision: 2, deleted: true }
        ]);
        expect(server.liveParts()['form.level']).toBe('3');
        expect(server.liveParts()['form.notes']).toBeUndefined();
        expect(form()).toEqual(FORM);
        expect(page.reload).toHaveBeenCalledTimes(1);
        const record = await loadSyncRecord('u1');
        expect(record.outbox).toHaveLength(0);
        expect(record.base['form.level']).toEqual({ revision: 3, value: '3' });
        expect(record.base['form.notes']).toEqual({ revision: 3, value: null, deleted: true });
        expect(record.knownRevision).toBe(3);
    });

    test('a restore brings back the backup\'s sprints and atmosphere days', async () => {
        const days = { 'the-cozy-hearth': { daysUsed: 3, isActive: true, loggedOn: ['2026-12-27'] } };
        safeSetJSON(STORAGE_KEYS.READING_SPRINTS, [{ id: 's1' }], true);
        safeSetJSON(STORAGE_KEYS.ATMOSPHERIC_BUFFS, days, true);
        await syncedWithBackup();
        server.otherDevice({ 'state.readingSprints': [], 'state.atmosphericBuffs': {} });
        await pullAndReload();
        expect(safeGetJSON(STORAGE_KEYS.READING_SPRINTS, null)).toEqual([]);

        expect(await page.engine.restoreBackup(1)).toEqual({ status: 'restored' });
        expect(safeGetJSON(STORAGE_KEYS.READING_SPRINTS, null)).toEqual([{ id: 's1' }]);
        expect(safeGetJSON(STORAGE_KEYS.ATMOSPHERIC_BUFFS, null)).toEqual(days);
    });

    test('a restore that changes nothing still succeeds without a change set', async () => {
        await syncedWithBackup();
        expect(await page.engine.restoreBackup(1)).toEqual({ status: 'restored' });
        expect(applyCalls(server)).toHaveLength(0);
        expect(form()).toEqual(FORM);
    });

    test('restore_flushes_waiting_changes_first', async () => {
        await syncedWithBackup();
        writeLocal({ ...FORM, level: '5' });
        await page.engine.queueLocalChanges();
        expect((await loadSyncRecord('u1')).outbox).toHaveLength(1);

        expect(await page.engine.restoreBackup(1)).toEqual({ status: 'restored' });
        const applies = applyCalls(server);
        expect(applies).toHaveLength(2);
        expect(applies[0].args.p_changes).toEqual([{ part_key: 'form.level', base_revision: 1, value: '5' }]);
        expect(server.backups[1].reason).toBe('before_restore');
        expect(server.backups[1].snapshot.data.formData.level).toBe('5');
        expect(server.liveParts()['form.level']).toBe('3');
    });

    test('restore_retries_once_on_conflict_then_errors', async () => {
        await syncedWithBackup();
        cloudMovesOn();
        await pullAndReload();
        const before = { form: form(), cloud: server.liveParts() };

        // Another device writes the level every time, just before each attempt lands.
        const rpc = client.rpc.getMockImplementation();
        let writes = 0;
        client.rpc.mockImplementation(async (name, args) => {
            if (name === 'tos_apply_change_set') {
                writes += 1;
                server.otherDevice({ 'form.level': `1${writes}` });
            }
            return rpc(name, args);
        });

        expect(await page.engine.restoreBackup(1)).toEqual({ status: 'error' });
        expect(writes).toBe(2);
        expect(form()).toEqual(before.form);
        expect(server.liveParts()['form.notes']).toBe('later');
        expect(server.backups.map(b => b.reason)).toEqual(['collision', 'before_restore']);
        expect(page.reload).not.toHaveBeenCalled();
    });

    test('a single conflict is retried and the restore goes through', async () => {
        await syncedWithBackup();
        cloudMovesOn();
        await pullAndReload();
        const rpc = client.rpc.getMockImplementation();
        let writes = 0;
        client.rpc.mockImplementation(async (name, args) => {
            if (name === 'tos_apply_change_set' && writes === 0) {
                writes += 1;
                server.otherDevice({ 'form.level': '10' });
            }
            return rpc(name, args);
        });

        expect(await page.engine.restoreBackup(1)).toEqual({ status: 'restored' });
        expect(writes).toBe(1);
        expect(server.liveParts()['form.level']).toBe('3');
        expect(server.liveParts()['form.notes']).toBeUndefined();
    });

    test('restore_migrates_older_backup', async () => {
        await syncedWithBackup();
        const old = {
            version: 19,
            updatedAt: '2026-11-01T00:00:00.000Z',
            data: {
                formData: { ...FORM, level: '2' },
                characterState: { ...(await buildLocalSnapshot()).data.characterState, books: { b1: { id: 'b1', title: 'Piranesi', status: 'other', links: [] } } },
                monthlyCompletedBooks: []
            }
        };
        delete old.data.characterState.bookTidy;
        server.backups.push({ id: 7, snapshot: old, reason: 'collision', device_id: 'phone', created_at: '2026-11-01T00:00:00.000Z' });

        expect(await page.engine.restoreBackup(7)).toEqual({ status: 'restored' });
        const restored = server.liveParts()['state.books'].b1;
        expect(restored.status).toBe('reading');
        expect(restored.type).toBeDefined();
        expect(server.liveParts()['state.bookTidy']).toBeDefined();
        expect(books().b1.status).toBe('reading');
        expect(form().level).toBe('2');
    });

    test('restore_refuses_newer_backup', async () => {
        await syncedWithBackup();
        const newer = { version: SCHEMA_VERSION + 1, updatedAt: '2027-01-01T00:00:00.000Z', data: { formData: { level: '99' }, characterState: {}, monthlyCompletedBooks: [] } };
        server.backups.push({ id: 8, snapshot: newer, reason: 'collision', device_id: 'phone', created_at: '2027-01-01T00:00:00.000Z' });
        server.calls.length = 0;

        expect(await page.engine.restoreBackup(8)).toEqual({ status: 'blocked' });
        expect(callNames(server)).not.toContain('tos_create_backup');
        expect(applyCalls(server)).toHaveLength(0);
        expect(form()).toEqual(FORM);
        expect(page.reload).not.toHaveBeenCalled();
    });

    test.each([
        ['offline', (s) => s.setOffline(true), 0],
        ['the backup is gone', () => {}, 0, 99],
        ['the backup fetch fails', (s) => s.failRpc('tos_get_backup'), 0],
        ['the cloud fetch fails', (s) => s.failRpc('tos_get_changes'), 1],
        ['the before-restore backup fails', (s) => s.failRpc('tos_create_backup'), 0]
    ])('restore_failure_changes_nothing (%s)', async (_label, breakIt, beforeRestoreBackups, id = 1) => {
        await syncedWithBackup();
        cloudMovesOn();
        await pullAndReload();
        const before = { form: form(), cloud: server.liveParts(), revision: server.revision };
        breakIt(server);

        const result = await page.engine.restoreBackup(id);
        expect(['offline', 'error']).toContain(result.status);
        expect(form()).toEqual(before.form);
        expect(server.liveParts()).toEqual(before.cloud);
        expect(server.revision).toBe(before.revision);
        expect(server.backups.filter(b => b.reason === 'before_restore')).toHaveLength(beforeRestoreBackups);
        expect(page.reload).not.toHaveBeenCalled();
    });

    test('restore while offline reports offline', async () => {
        await syncedWithBackup();
        server.setOffline(true);
        expect(await page.engine.restoreBackup(1)).toEqual({ status: 'offline' });
    });
});

describe('listBackups', () => {
    test('lists newest first with the backup fields', async () => {
        await syncedWithBackup();
        await client.rpc('tos_create_backup', { p_snapshot: { data: {} }, p_reason: 'before_restore', p_device: getDeviceId() });
        const result = await page.engine.listBackups();
        expect(result.status).toBe('ok');
        expect(result.backups.map(b => b.id)).toEqual([2, 1]);
        expect(Object.keys(result.backups[0]).sort()).toEqual(['bytes', 'created_at', 'device_id', 'id', 'reason']);
    });

    test('list_backups_marks_offline', async () => {
        await syncedWithBackup();
        server.setOffline(true);
        expect(await page.engine.listBackups()).toEqual({ status: 'offline' });
        server.setOffline(false);
        server.failRpc('tos_list_backups');
        expect(await page.engine.listBackups()).toEqual({ status: 'error' });
    });
});

describe('restore edge cases', () => {
    test('a clash while flushing what waits stops the restore', async () => {
        await syncedWithBackup();
        server.otherDevice({ 'form.level': '9' }); // not pulled by this page
        writeLocal({ ...FORM, level: '5' });
        await page.engine.queueLocalChanges();

        expect(await page.engine.restoreBackup(1)).toEqual({ status: 'error' });
        expect(server.backups.map(b => b.reason)).toEqual(['collision', 'collision']); // the clash's
        expect(applyCalls(server).every(c => !c.args.p_changes.some(p => p.value === '3'))).toBe(true);
    });

    test('a save made while the restore was out is kept, and the cloud is restored', async () => {
        await syncedWithBackup();
        cloudMovesOn();
        await pullAndReload();
        const rpc = client.rpc.getMockImplementation();
        client.rpc.mockImplementation(async (name, args) => {
            const answer = await rpc(name, args);
            if (name === 'tos_apply_change_set') safeSetJSON(STORAGE_KEYS.BOOKS, { b1: { ...BOOK, status: 'read' } }, true);
            return answer;
        });

        expect(await page.engine.restoreBackup(1)).toEqual({ status: 'restored' });
        expect(server.liveParts()['form.level']).toBe('3'); // the cloud holds the restore
        expect(form().level).toBe('9'); // not written here: the reloaded page pulls it
        expect(books().b1.status).toBe('read'); // the edit is still here, to go up
        await new Promise(r => setTimeout(r, 5));
        expect(page.reload).toHaveBeenCalledTimes(1);

        // The reloaded page: the edit goes up and the restore comes down.
        client.rpc.mockImplementation(rpc);
        page.engine.stop();
        page = await start();
        expect(form().level).toBe('3');
        expect(server.liveParts()['state.books'].b1.status).toBe('read');
    });

    test('a state key the backup lacks is reset, not left to come back', async () => {
        await syncedWithBackup();
        const snapshot = (await buildLocalSnapshot());
        delete snapshot.data.characterState.selectedGenres;
        server.backups.push({ id: 5, snapshot, reason: 'collision', device_id: 'phone', created_at: '2026-12-01T00:00:00.000Z' });
        safeSetJSON(STORAGE_KEYS.SELECTED_GENRES, ['Fantasy'], true);
        await page.engine.queueLocalChanges();
        await page.engine.flush();
        expect(server.liveParts()['state.selectedGenres']).toEqual(['Fantasy']);

        expect(await page.engine.restoreBackup(5)).toEqual({ status: 'restored' });
        expect(server.liveParts()['state.selectedGenres']).toEqual([]);
        expect(safeGetJSON(STORAGE_KEYS.SELECTED_GENRES)).toEqual([]);
    });

    test('the record is untouched when a restore fails', async () => {
        await syncedWithBackup();
        cloudMovesOn();
        await pullAndReload();
        const before = await loadSyncRecord('u1');
        server.failRpc('tos_apply_change_set');
        expect(await page.engine.restoreBackup(1)).toEqual({ status: 'error' });
        expect(await loadSyncRecord('u1')).toEqual(before);
    });
});

describe('restore on a page waiting to reload', () => {
    test('says the page must reload first, and changes nothing', async () => {
        await syncedWithBackup();
        document.body.innerHTML = '<textarea id="t"></textarea>';
        document.getElementById('t').focus(); // mid-edit: the pull's reload waits
        cloudMovesOn();
        await page.engine.syncNow();
        server.calls.length = 0;
        expect(await page.engine.restoreBackup(1)).toEqual({ status: 'reload' });
        expect(server.calls.map(c => c.name)).not.toContain('tos_create_backup');
    });
});
