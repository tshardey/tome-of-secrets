/**
 * @jest-environment jsdom
 */
import { createSyncEngine } from '../assets/js/services/syncEngine.js';
import { buildLocalSnapshot } from '../assets/js/services/saveSnapshot.js';
import { snapshotToParts } from '../assets/js/services/saveParts.js';
import { loadSyncRecord, saveSyncRecord, __setSyncStoreBackendForTests } from '../assets/js/services/syncStore.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { safeGetJSON, safeSetJSON } from '../assets/js/utils/storage.js';
import { SCHEMA_VERSION, resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';
import { createFakeSyncServer } from './helpers/fakeSyncServer.js';
import { runExclusiveSync } from '../assets/js/services/syncLock.js';

const FORM = { keeperName: 'Keeper', level: '3', 'xp-current': '10', smp: '2' };
const BOOKS = { b1: { id: 'b1', title: 'Dune', status: 'reading', cover: null } };
const DATA_URI = 'data:image/png;base64,xx';

const form = () => safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {});
const setForm = (patch) => safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, { ...form(), ...patch }, true);
const books = () => safeGetJSON(STORAGE_KEYS.BOOKS, {});
const applyCalls = (server) => server.calls.filter(c => c.name === 'tos_apply_change_set');

function seedLocal({ formData = FORM, booksData = BOOKS } = {}) {
    safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, formData, true);
    safeSetJSON(STORAGE_KEYS.BOOKS, booksData, true);
    safeSetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, [], true);
}

/** The cloud holds exactly this device's save at r1, and the engine has loaded it (a page at r1). */
async function loadedPage(opts) {
    seedLocal(opts);
    const { client, server } = createFakeSyncServer();
    server.otherDevice(Object.fromEntries(snapshotToParts(await buildLocalSnapshot())));
    const engine = createSyncEngine({ supabase: client, userId: 'u1', reload: jest.fn() });
    const pulled = await engine.pull();
    expect(pulled).toEqual({ status: 'ok', changedLocal: false });
    return { client, server, engine };
}

describe('syncEngine core', () => {
    let notices;
    const onNotice = (e) => notices.push(e.detail);

    beforeEach(() => {
        localStorage.clear();
        resetSchemaWriteGateForTests();
        localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
        __setSyncStoreBackendForTests(null);
        notices = [];
        window.addEventListener('tos:syncNotice', onNotice);
        jest.spyOn(console, 'error').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        window.removeEventListener('tos:syncNotice', onNotice);
        jest.restoreAllMocks();
    });

    test('rewrite_without_change_queues_nothing', async () => {
        const { engine, server } = await loadedPage();
        // saveState / the form autosave rewrite the same values, in another key order
        safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, { smp: '2', 'xp-current': '10', level: '3', keeperName: 'Keeper' }, true);
        safeSetJSON(STORAGE_KEYS.BOOKS, { b1: { status: 'reading', cover: null, title: 'Dune', id: 'b1' } }, true);
        expect(await engine.queueLocalChanges()).toBeNull();
        expect(await engine.flush()).toEqual({ status: 'idle' });
        expect(applyCalls(server)).toHaveLength(0);
        expect(engine.getStatus()).toEqual({ state: 'synced', waiting: 0 });
    });

    test('stepper_output_parts_from_old_builds_are_ignored', async () => {
        const { engine, server } = await loadedPage();
        // A device on an older cached build uploads its junk stepper-value-N form fields.
        server.otherDevice({ 'form.stepper-value-99': '3' });
        expect(await engine.pull()).toEqual({ status: 'ok', changedLocal: false });
        expect(form()).not.toHaveProperty('stepper-value-99');
        // ...and this device neither deletes them nor uploads anything.
        expect(await engine.queueLocalChanges()).toBeNull();
        expect(applyCalls(server)).toHaveLength(0);
        expect(engine.getStatus()).toEqual({ state: 'synced', waiting: 0 });
    });

    test('stepper_output_fields_in_the_local_form_never_go_up', async () => {
        const { engine, server } = await loadedPage();
        setForm({ 'stepper-value-12': '4', level: '5' });
        const set = await engine.queueLocalChanges();
        expect(set.parts).toEqual({ 'form.level': { base_revision: 1, value: '5', by: engine._internal.tabId } });
        await engine.flush();
        expect(server.parts.has('form.stepper-value-12')).toBe(false);
    });

    test('changed_part_goes_up_with_page_revision', async () => {
        const { engine, server } = await loadedPage();
        setForm({ level: '5' });
        const set = await engine.queueLocalChanges();
        expect(set.parts).toEqual({ 'form.level': { base_revision: 1, value: '5', by: engine._internal.tabId } });
        expect(engine.getStatus()).toEqual({ state: 'saving', waiting: 1 });
        expect(await engine.flush()).toEqual({ status: 'applied' });
        expect(applyCalls(server)[0].args).toEqual({
            p_changes: [{ part_key: 'form.level', base_revision: 1, value: '5' }],
            p_device: expect.any(String),
            p_client_schema: SCHEMA_VERSION
        });
        const record = await loadSyncRecord('u1');
        expect(record.base['form.level']).toEqual({ revision: 2, value: '5' });
        expect(record.knownRevision).toBe(2);
        expect(record.outbox).toEqual([]);
        expect(engine.getStatus()).toEqual({ state: 'synced', waiting: 0 });
    });

    test('second_set_chains_after_first', async () => {
        const { engine, server } = await loadedPage();
        server.setOffline(true);
        setForm({ level: '5' });
        await engine.queueLocalChanges();
        expect(await engine.flush()).toEqual({ status: 'offline' });
        setForm({ level: '6' });
        await engine.queueLocalChanges();
        const record = await loadSyncRecord('u1');
        expect(record.outbox).toHaveLength(2);
        expect(record.outbox[1].parts['form.level']).toEqual({ after: record.outbox[0].id, value: '6', by: engine._internal.tabId });

        server.setOffline(false);
        expect(await engine.flush()).toEqual({ status: 'applied' });
        const sent = applyCalls(server).slice(-2).map(c => c.args.p_changes);
        expect(sent).toEqual([
            [{ part_key: 'form.level', base_revision: 1, value: '5' }],
            [{ part_key: 'form.level', base_revision: 2, value: '6' }]
        ]);
        expect(server.liveParts()['form.level']).toBe('6');
        expect(server.revision).toBe(3);
    });

    test('stale_page_cannot_overwrite_newer_part', async () => {
        const { engine, server } = await loadedPage();
        const cloudBooks = { ...BOOKS, b2: { id: 'b2', title: 'Emma', status: 'done', cover: null } };
        server.otherDevice({ 'state.books': { ...BOOKS, b9: { id: 'b9' } } });
        server.otherDevice({ 'state.books': cloudBooks }); // r3
        // Another tab pulled r3: storage and the shared record moved on, this page did not.
        safeSetJSON(STORAGE_KEYS.BOOKS, cloudBooks, true);
        const rec = await loadSyncRecord('u1');
        rec.base['state.books'] = { revision: 3, value: cloudBooks };
        rec.knownRevision = 3;
        await saveSyncRecord(rec);

        // This (stale) page saves its RAM copy with an edit.
        const staleEdit = { b1: { ...BOOKS.b1, status: 'done' } };
        safeSetJSON(STORAGE_KEYS.BOOKS, staleEdit, true);
        const set = await engine.queueLocalChanges();
        expect(set.parts['state.books'].base_revision).toBe(1);

        expect(await engine.flush()).toEqual({ status: 'collision' });
        expect(server.backups).toHaveLength(1);
        expect(server.backups[0].reason).toBe('collision');
        expect(server.backups[0].snapshot.data.characterState.books).toEqual(staleEdit);
        expect(books()).toEqual(cloudBooks);
        expect(server.liveParts()['state.books']).toEqual(cloudBooks);
        expect((await loadSyncRecord('u1')).outbox).toEqual([]);
        expect(notices).toEqual([{ kind: 'collision', backupId: server.backups[0].id }]);
    });

    test('equal_value_conflict_rebases', async () => {
        const { engine, server } = await loadedPage();
        server.otherDevice({ 'form.level': '5' }); // r2, the same value we are about to send
        setForm({ level: '5' });
        await engine.queueLocalChanges();
        expect(await engine.flush()).toEqual({ status: 'applied' });
        const sent = applyCalls(server).map(c => c.args.p_changes[0].base_revision);
        expect(sent).toEqual([1, 2]);
        expect(server.backups).toHaveLength(0);
        expect(notices).toEqual([]);
        expect((await loadSyncRecord('u1')).outbox).toEqual([]);
    });

    test('pull_skips_parts_the_outbox_touches', async () => {
        const { engine, server } = await loadedPage();
        server.setOffline(true);
        setForm({ 'xp-current': '20' });
        await engine.queueLocalChanges();
        await engine.flush();
        server.setOffline(false);
        server.otherDevice({ 'form.xp-current': '99', 'form.smp': '7' }); // r2

        expect(await engine.pull()).toEqual({ status: 'ok', changedLocal: true });
        expect(form()['xp-current']).toBe('20');
        expect(form().smp).toBe('7'); // other parts still arrive
        const record = await loadSyncRecord('u1');
        expect(record.base['form.xp-current']).toEqual({ revision: 1, value: '10' });
        expect(record.knownRevision).toBe(2);
        expect(record.outbox).toHaveLength(1);
    });

    test('stale_pull_result_is_ignored', async () => {
        const { engine, server } = await loadedPage();
        server.otherDevice({ 'form.level': '7' }); // r2
        const release = server.hold('tos_get_changes');
        const late = engine.pull(); // asks since r1, answered r2 (level 7), but late
        await new Promise(r => setTimeout(r, 0));

        // Meanwhile another tab caught up with r3 (level 8).
        server.otherDevice({ 'form.level': '8' });
        setForm({ level: '8' });
        const rec = await loadSyncRecord('u1');
        rec.base['form.level'] = { revision: 3, value: '8' };
        rec.knownRevision = 3;
        await saveSyncRecord(rec);

        release();
        expect(await late).toEqual({ status: 'ok', changedLocal: false });
        expect(form().level).toBe('8');
        const after = await loadSyncRecord('u1');
        expect(after.knownRevision).toBe(3);
        expect(after.base['form.level']).toEqual({ revision: 3, value: '8' });
    });

    test('pull_keeps_local_data_covers', async () => {
        const local = { b1: { id: 'b1', title: 'Dune', status: 'reading', cover: DATA_URI } };
        const { engine, server } = await loadedPage({ booksData: local });
        expect(server.liveParts()['state.books'].b1.cover).toBeNull(); // stripped on the way up
        expect(books().b1.cover).toBe(DATA_URI);

        server.otherDevice({ 'state.books': { b1: { id: 'b1', title: 'Dune', status: 'done', cover: null } } });
        expect(await engine.pull()).toEqual({ status: 'ok', changedLocal: true });
        expect(books().b1).toEqual({ id: 'b1', title: 'Dune', status: 'done', cover: DATA_URI });
        expect(await engine.queueLocalChanges()).toBeNull();
    });

    test('newer_cloud_schema_blocks_without_writing', async () => {
        const { engine, server } = await loadedPage();
        server.otherDevice({ 'form.level': '9' });
        server.schemaVersion = SCHEMA_VERSION + 1;
        expect(await engine.pull()).toEqual({ status: 'blocked', changedLocal: false });
        expect(form().level).toBe('3');
        expect((await loadSyncRecord('u1')).knownRevision).toBe(1);
        expect(engine.getStatus().state).toBe('blocked');
    });

    test.each(['throw', 'error'])('offline_keeps_outbox_and_reports_waiting (%s)', async (mode) => {
        const { engine, server } = await loadedPage();
        server.setOffline(true, mode);
        setForm({ level: '4' });
        await engine.queueLocalChanges();
        expect(await engine.flush()).toEqual({ status: 'offline' });
        expect(engine.getStatus()).toEqual({ state: 'offline', waiting: 1 });
        expect((await loadSyncRecord('u1')).outbox).toHaveLength(1);

        server.setOffline(false);
        expect(await engine.flush()).toEqual({ status: 'applied' });
        expect(engine.getStatus()).toEqual({ state: 'synced', waiting: 0 });
    });

    test('unsendable_part_is_skipped_not_fatal', async () => {
        const { engine, server } = await loadedPage();
        setForm({ 'odd.field': 'x', level: '4' });
        const set = await engine.queueLocalChanges();
        expect(Object.keys(set.parts)).toEqual(['form.level']);
        expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('form.odd.field'));
        expect(await engine.flush()).toEqual({ status: 'applied' });
        expect(server.liveParts()['form.level']).toBe('4');
        expect(await engine.queueLocalChanges()).toBeNull();
        expect(form()['odd.field']).toBe('x');
    });

    test('too_large_or_invalid_keeps_outbox_as_error', async () => {
        const { engine, client } = await loadedPage();
        setForm({ level: '4' });
        await engine.queueLocalChanges();
        client.rpc.mockImplementationOnce(async () => ({ data: { status: 'too_large' }, error: null }));
        expect(await engine.flush()).toEqual({ status: 'error' });
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining('too_large'));
        expect(engine.getStatus()).toEqual({ state: 'error', waiting: 1 });
    });

    test('collision_backs_up_whole_run_then_takes_cloud', async () => {
        const { engine, server } = await loadedPage();
        server.setOffline(true);
        setForm({ level: '5' });
        await engine.queueLocalChanges();
        setForm({ smp: '3' });
        await engine.queueLocalChanges();
        expect((await loadSyncRecord('u1')).outbox).toHaveLength(2);
        server.setOffline(false);
        server.otherDevice({ 'form.level': '9' }); // r2: the same part, another value

        expect(await engine.flush()).toEqual({ status: 'collision' });
        expect(server.backups).toHaveLength(1);
        const backedUp = server.backups[0].snapshot.data.formData;
        expect(backedUp.level).toBe('5');
        expect(backedUp.smp).toBe('3');
        expect((await loadSyncRecord('u1')).outbox).toEqual([]);
        expect(form()).toEqual(FORM_WITH({ level: '9' }));
        expect(applyCalls(server)).toHaveLength(1); // the second set never went up
        expect(engine.getStatus()).toEqual({ state: 'reloading', waiting: 0 }); // took the cloud: reloads
        expect(await engine.queueLocalChanges()).toBeNull();
    });
});

describe('syncEngine core: review regressions and edges', () => {
    beforeEach(() => {
        localStorage.clear();
        resetSchemaWriteGateForTests();
        localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
        __setSyncStoreBackendForTests(null);
        jest.spyOn(console, 'error').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    const tick = () => new Promise(r => setTimeout(r, 0));

    test('pull_never_overwrites_an_edit_made_while_it_was_out', async () => {
        const { engine, server } = await loadedPage();
        server.otherDevice({ 'form.level': '9' }); // r2
        const release = server.hold('tos_get_changes');
        const running = engine.syncNow(); // queue (nothing), then the held pull
        await tick();
        setForm({ level: '5' }); // the player types while the request is out
        release();
        await running;
        expect(form().level).toBe('5');

        // The next sync queues it at the page's r1 base: a collision with a backup, not an overwrite.
        await engine.syncNow();
        expect(server.backups).toHaveLength(1);
        expect(server.backups[0].snapshot.data.formData.level).toBe('5');
        expect(form().level).toBe('9');
    });

    test('first_pull_does_not_make_a_stale_page_current', async () => {
        await loadedPage(); // an earlier visit left the record at r1
        // Same cloud, moved on by the other device: rebuild it at r1 then r2.
        const fresh = createFakeSyncServer();
        fresh.server.otherDevice(Object.fromEntries(snapshotToParts(await buildLocalSnapshot())));
        fresh.server.otherDevice({ 'form.level': '9' });
        const page = createSyncEngine({ supabase: fresh.client, userId: 'u1', reload: jest.fn() });

        expect(await page.pull()).toEqual({ status: 'ok', changedLocal: true });
        expect(form().level).toBe('9');
        // The page still shows level 3 and its autosave writes it back with another edit.
        setForm({ level: '3', smp: '4' });
        await page.queueLocalChanges();
        expect(await page.flush()).toEqual({ status: 'collision' });
        expect(fresh.server.liveParts()['form.level']).toBe('9');
        expect(fresh.server.backups[0].snapshot.data.formData).toEqual(expect.objectContaining({ level: '3', smp: '4' }));
    });

    test('collision_keeps_outbox_when_the_save_changes_during_the_backup', async () => {
        const { engine, server } = await loadedPage();
        setForm({ level: '5' });
        await engine.queueLocalChanges();
        server.otherDevice({ 'form.level': '9' });
        const release = server.hold('tos_create_backup');
        const flushing = engine.flush();
        await tick(); await tick(); await tick();
        setForm({ smp: '8' });
        release();
        expect(await flushing).toEqual({ status: 'error' });
        expect((await loadSyncRecord('u1')).outbox).toHaveLength(1);
        expect(form()).toEqual(FORM_WITH({ level: '5', smp: '8' }));

        await engine.syncNow();
        const last = server.backups[server.backups.length - 1];
        expect(last.snapshot.data.formData).toEqual(expect.objectContaining({ level: '5', smp: '8' }));
        expect(form().level).toBe('9');
        expect((await loadSyncRecord('u1')).outbox).toEqual([]);
    });

    test('offline_edit_skipped_by_pull_then_collides_on_flush', async () => {
        const { engine, server } = await loadedPage();
        server.setOffline(true);
        setForm({ 'xp-current': '20' });
        await engine.queueLocalChanges();
        server.setOffline(false);
        server.otherDevice({ 'form.xp-current': '99' });
        await engine.pull();
        expect(form()['xp-current']).toBe('20');
        expect(await engine.flush()).toEqual({ status: 'collision' });
        expect(server.backups[0].snapshot.data.formData['xp-current']).toBe('20');
        expect(form()['xp-current']).toBe('99');
    });

    test('older_revision_result_and_parts_at_base_change_nothing', async () => {
        const { engine, client } = await loadedPage();
        setForm({ level: '4' });
        await engine.queueLocalChanges();
        await engine.flush(); // r2
        client.rpc.mockImplementationOnce(async () => ({
            data: { revision: 1, schema_version: SCHEMA_VERSION, reset: false, parts: [{ part_key: 'form.level', value: '0', deleted: false, revision: 1 }] },
            error: null
        }));
        expect(await engine.pull()).toEqual({ status: 'ok', changedLocal: false });
        client.rpc.mockImplementationOnce(async () => ({
            data: { revision: 2, schema_version: SCHEMA_VERSION, reset: false, parts: [{ part_key: 'form.level', value: '0', deleted: false, revision: 2 }] },
            error: null
        }));
        expect(await engine.pull()).toEqual({ status: 'ok', changedLocal: false });
        expect(form().level).toBe('4');
        expect((await loadSyncRecord('u1')).base['form.level']).toEqual({ revision: 2, value: '4' });
    });

    test('rebase_gives_up_after_three_and_keeps_the_error', async () => {
        const { engine, client, server } = await loadedPage();
        setForm({ level: '5' });
        await engine.queueLocalChanges();
        const realRpc = client.rpc.getMockImplementation();
        client.rpc.mockImplementation(async (name, args) => (name === 'tos_apply_change_set'
            ? { data: { status: 'conflict', revision: 7, conflicts: [{ part_key: 'form.level', revision: 7, value: '5', deleted: false }] }, error: null }
            : realRpc(name, args)));
        expect(await engine.flush()).toEqual({ status: 'error' });
        expect(client.rpc.mock.calls.filter(([name]) => name === 'tos_apply_change_set')).toHaveLength(4); // 1 + 3 rebases
        expect((await loadSyncRecord('u1')).outbox).toHaveLength(1);
        await engine.pull();
        expect(engine.getStatus()).toEqual({ state: 'error', waiting: 1 });
        expect(server.backups).toHaveLength(0);
    });

    test('schema_blocked_apply_keeps_outbox', async () => {
        const { engine, server } = await loadedPage();
        server.schemaVersion = SCHEMA_VERSION + 1;
        setForm({ level: '5' });
        await engine.queueLocalChanges();
        expect(await engine.flush()).toEqual({ status: 'blocked' });
        expect(engine.getStatus()).toEqual({ state: 'blocked', waiting: 1 });
        expect((await loadSyncRecord('u1')).outbox).toHaveLength(1);
    });

    test('closed_write_gate_blocks_every_operation', async () => {
        const { engine, server } = await loadedPage();
        localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION - 1)); // another tab
        setForm({ level: '5' });
        expect(await engine.queueLocalChanges()).toBeNull();
        expect(await engine.pull()).toEqual({ status: 'blocked', changedLocal: false });
        expect(engine.getStatus().state).toBe('blocked');
        expect(applyCalls(server)).toHaveLength(0);
    });

    test('applied_revision_gap_pulls_the_other_writes', async () => {
        const { engine, server } = await loadedPage();
        server.otherDevice({ 'form.smp': '7' }); // r2, not seen yet
        setForm({ level: '5' });
        await engine.queueLocalChanges();
        expect(await engine.flush()).toEqual({ status: 'applied' }); // r3
        expect(form()).toEqual(FORM_WITH({ level: '5', smp: '7' }));
        expect((await loadSyncRecord('u1')).knownRevision).toBe(3);
    });
});

describe('syncEngine core: schema versions (whole-branch review)', () => {
    beforeEach(() => {
        localStorage.clear();
        resetSchemaWriteGateForTests();
        localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
        __setSyncStoreBackendForTests(null);
        jest.spyOn(console, 'error').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        jest.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('unmigrated_local_save_is_left_alone_until_loadState_migrates_it', async () => {
        const { engine, server, client } = await loadedPage();
        server.otherDevice({ 'form.level': '9' });
        // A new build's first load: the stored save is still at the previous schema.
        localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION - 1));
        resetSchemaWriteGateForTests();
        setForm({ smp: '5' });
        const callsBefore = client.rpc.mock.calls.length;
        expect(await engine.queueLocalChanges()).toBeNull();
        expect(await engine.pull()).toEqual({ status: 'ok', changedLocal: false });
        expect(await engine.flush()).toEqual({ status: 'idle' });
        expect(client.rpc.mock.calls.length).toBe(callsBefore);
        expect(form().level).toBe('3');
        expect(localStorage.getItem('tomeOfSecrets_schemaVersion')).toBe(String(SCHEMA_VERSION - 1));
        expect(engine.getStatus().state).toBe('saving');

        // loadState migrated it: the engine catches up.
        localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
        resetSchemaWriteGateForTests();
        await engine.syncNow();
        expect(form().level).toBe('9');
        expect(server.liveParts()['form.smp']).toBe('5');
    });

    test('older_cloud_parts_are_migrated_alone_and_local_parts_are_not', async () => {
        const tidy = { status: 'done', removedBooks: {}, completedAt: '2026-01-01', postponedAt: null };
        safeSetJSON(STORAGE_KEYS.BOOK_TIDY, tidy, true);
        const { engine, server } = await loadedPage();
        server.otherDevice({ 'state.dustyBlueprints': 4 });
        server.schemaVersion = SCHEMA_VERSION - 1; // an older build wrote it
        expect(await engine.pull()).toEqual({ status: 'ok', changedLocal: true });
        expect(safeGetJSON(STORAGE_KEYS.DUSTY_BLUEPRINTS, null)).toBe(4);
        expect(safeGetJSON(STORAGE_KEYS.BOOK_TIDY, null)).toEqual(tidy);
        expect(localStorage.getItem('tomeOfSecrets_schemaVersion')).toBe(String(SCHEMA_VERSION));
    });
});

function FORM_WITH(patch) {
    return { ...FORM, ...patch };
}

describe('deliberate changes (the library tidy)', () => {
    // applyTidy holds the sync lock while it calls these, as here.
    const inLock = (fn) => runExclusiveSync(fn);
    const removeBook = () => safeSetJSON(STORAGE_KEYS.BOOKS, {}, true);

    beforeEach(() => {
        localStorage.clear();
        resetSchemaWriteGateForTests();
        localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
        __setSyncStoreBackendForTests(null);
        jest.spyOn(console, 'error').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => jest.restoreAllMocks());

    test('tidy_ok_when_current', async () => {
        const { engine } = await loadedPage();
        expect(await inLock(() => engine.prepareDeliberateChange())).toEqual({ ok: true });
    });

    test('tidy_refused_while_outbox_waits', async () => {
        const { engine, server } = await loadedPage();
        server.setOffline(true);
        setForm({ level: '4' });
        await engine.queueLocalChanges();

        expect(await inLock(() => engine.prepareDeliberateChange())).toEqual({ ok: false, reason: 'offline' });
        // Back online but the cloud refuses the waiting set: still not current.
        server.setOffline(false);
        server.failRpc('tos_apply_change_set');
        expect(await inLock(() => engine.prepareDeliberateChange())).toEqual({ ok: false, reason: 'unsynced' });
        expect(books()).toEqual(BOOKS);
    });

    test('a waiting change that goes up during the check leaves the tidy ok', async () => {
        const { engine, server } = await loadedPage();
        setForm({ level: '4' }); // saved, not queued yet
        expect(await inLock(() => engine.prepareDeliberateChange())).toEqual({ ok: true });
        expect(server.liveParts()['form.level']).toBe('4');
    });

    test('tidy_refused_when_pull_brings_changes', async () => {
        const { engine, server } = await loadedPage();
        server.otherDevice({ 'form.level': '9' });
        expect(await inLock(() => engine.prepareDeliberateChange())).toEqual({ ok: false, reason: 'unsynced' });
        expect(form().level).toBe('9');
    });

    test('tidy refused when the cloud save is from a newer build', async () => {
        const { engine, server } = await loadedPage();
        server.schemaVersion = SCHEMA_VERSION + 1;
        server.otherDevice({ 'form.level': '9' });
        expect(await inLock(() => engine.prepareDeliberateChange())).toEqual({ ok: false, reason: 'newer-schema' });
    });

    test('tidy refused when this tab\'s write gate is closed', async () => {
        const { engine } = await loadedPage();
        localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION + 1));
        expect(await inLock(() => engine.prepareDeliberateChange())).toEqual({ ok: false, reason: 'newer-schema' });
    });

    test('deliberate_push_applies_as_change_set_and_logs_declaration', async () => {
        const { engine, server } = await loadedPage();
        expect(await inLock(() => engine.prepareDeliberateChange())).toEqual({ ok: true });
        removeBook();
        const pushed = await inLock(() => engine.pushDeliberateChange({ reason: 'library-tidy', booksBefore: 1, booksAfter: 0 }));
        expect(pushed).toBe(true);
        expect(server.liveParts()['state.books']).toEqual({});
        expect(applyCalls(server).pop().args.p_changes.map(c => c.part_key)).toEqual(['state.books']);
        expect(server.clientEvents).toEqual([{
            user_id: 'u1',
            event_type: 'push',
            snapshot_hash: null,
            schema_version: SCHEMA_VERSION,
            detail: 'library-tidy: books 1→0'
        }]);
        expect((await loadSyncRecord('u1')).outbox).toHaveLength(0);
    });

    test('a deliberate push that can\'t go up resolves false and stays queued', async () => {
        const { engine, server } = await loadedPage();
        removeBook();
        server.setOffline(true);
        expect(await inLock(() => engine.pushDeliberateChange({ reason: 'library-tidy', booksBefore: 1, booksAfter: 0 }))).toBe(false);
        expect(server.clientEvents).toHaveLength(0);
        expect((await loadSyncRecord('u1')).outbox).toHaveLength(1);
    });
});

describe('deliberate changes: more refusals', () => {
    const inLock = (fn) => runExclusiveSync(fn);

    beforeEach(() => {
        localStorage.clear();
        resetSchemaWriteGateForTests();
        localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
        __setSyncStoreBackendForTests(null);
        jest.spyOn(console, 'error').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => jest.restoreAllMocks());

    test('no sync record yet: unsynced', async () => {
        seedLocal();
        const { client } = createFakeSyncServer();
        const engine = createSyncEngine({ supabase: client, userId: 'u1', reload: jest.fn() });
        expect(await inLock(() => engine.prepareDeliberateChange())).toEqual({ ok: false, reason: 'unsynced' });
    });

    test('a waiting change that clashes: unsynced', async () => {
        const { engine, server } = await loadedPage();
        server.otherDevice({ 'form.level': '9' });
        setForm({ level: '4' });
        expect(await inLock(() => engine.prepareDeliberateChange())).toEqual({ ok: false, reason: 'unsynced' });
        expect(server.backups).toHaveLength(1);
    });

    test('a waiting change that applies after another device wrote: the catch-up pull makes it unsynced', async () => {
        const { engine, server } = await loadedPage();
        server.otherDevice({ 'form.keeperName': 'Other' }); // another part: no clash
        setForm({ level: '4' });
        expect(await inLock(() => engine.prepareDeliberateChange())).toEqual({ ok: false, reason: 'unsynced' });
        expect(server.liveParts()['form.level']).toBe('4');
        expect(form().keeperName).toBe('Other');
    });

    test('a push whose log insert fails still resolves true', async () => {
        const { engine, client } = await loadedPage();
        client.from.mockImplementation(() => ({ insert: jest.fn(async () => { throw new Error('nope'); }) }));
        safeSetJSON(STORAGE_KEYS.BOOKS, {}, true);
        expect(await inLock(() => engine.pushDeliberateChange({ reason: 'library-tidy', booksBefore: 1, booksAfter: 0 }))).toBe(true);
    });
});
