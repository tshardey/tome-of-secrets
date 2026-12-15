/**
 * @jest-environment jsdom
 *
 * A legacy device's first run (cloud save sync, Stage 3 Task 3).
 *
 * A browser that synced with the old engine still has `tos_cloud_lastSyncedHash`: the hash of
 * the whole save as it last matched the cloud. The change-set engine's first run for that
 * user compares it with the local save's hash and the cloud's (assembled from its parts):
 * - local == last synced != cloud: behind, take the cloud, no backup;
 * - cloud == last synced != local: ahead, upload what differs on the cloud's revisions, no backup;
 * - all equal: nothing to do;
 * - both differ, or no hash: Stage 2's rule (back up if anything differs, take the cloud,
 *   upload the local-only parts).
 */
import { createSyncEngine } from '../assets/js/services/syncEngine.js';
import { __resetInitialPullGateForTests } from '../assets/js/services/syncBoot.js';
import { buildLocalSnapshot, snapshotHash, getLastSyncedHash } from '../assets/js/services/saveSnapshot.js';
import { snapshotToParts, partsToSnapshot } from '../assets/js/services/saveParts.js';
import { loadSyncRecord, __setSyncStoreBackendForTests } from '../assets/js/services/syncStore.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { safeGetJSON, safeSetJSON } from '../assets/js/utils/storage.js';
import { SCHEMA_VERSION, resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';
import { createFakeSyncServer } from './helpers/fakeSyncServer.js';
import cases from './fixtures/save-parts-cases.json';

const LAST_HASH = 'tos_cloud_lastSyncedHash';
const BOOK = { id: 'b1', title: 'Piranesi', status: 'reading', links: [] };
const SAVE = {
    form: { keeperName: 'Keeper', level: '3', notes: 'shelf by the window' },
    books: { b1: BOOK }
};
const withForm = (save, patch) => ({ ...save, form: { ...save.form, ...patch } });

const form = () => safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {});
const applyCalls = (server) => server.calls.filter(c => c.name === 'tos_apply_change_set');

/** Put a save in local storage (events suppressed, as the old engine's writes were). */
function writeLocal(save) {
    localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
    safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, save.form, true);
    safeSetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, [], true);
    safeSetJSON(STORAGE_KEYS.BOOKS, save.books, true);
}

/** The snapshot this build makes of a save. */
async function snapshotOf(save) {
    writeLocal(save);
    return await buildLocalSnapshot();
}

/**
 * A browser the old engine synced: the cloud holds `cloud` (split at r1 by the Stage 1
 * backfill), the browser holds `local`, and the old engine last synced `lastSynced` (a save,
 * a raw snapshot data object, or null for no hash). No v2 record exists yet.
 */
async function legacyBrowser({ local, cloud, lastSynced, cloudParts }) {
    const { client, server } = createFakeSyncServer();
    server.otherDevice(cloudParts || Object.fromEntries(snapshotToParts(await snapshotOf(cloud))), 'legacy');
    let hash = null;
    if (lastSynced && lastSynced.form) hash = snapshotHash(await snapshotOf(lastSynced));
    else if (lastSynced) hash = snapshotHash({ data: lastSynced });
    writeLocal(local);
    if (hash) localStorage.setItem(LAST_HASH, hash);
    return { client, server };
}

let engines;
async function start(client) {
    const reload = jest.fn();
    const engine = createSyncEngine({ supabase: client, userId: 'u1', reload });
    engines.push(engine);
    const result = await engine.start();
    return { engine, reload, result };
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

describe('legacy first run', () => {
    test('behind_takes_cloud_without_backup', async () => {
        const cloud = withForm(SAVE, { level: '5' });
        const { client, server } = await legacyBrowser({ local: SAVE, cloud, lastSynced: SAVE });

        expect((await start(client)).result).toBe('ready');
        expect(server.backups).toHaveLength(0);
        expect(form().level).toBe('5');
        expect(applyCalls(server)).toHaveLength(0);
        const record = await loadSyncRecord('u1');
        expect(record.outbox).toHaveLength(0);
        expect(record.base['form.level'].revision).toBe(1);
    });

    test('ahead_uploads_only_differing_parts_without_backup', async () => {
        const local = { ...withForm(SAVE, { level: '4' }), books: { b1: { ...BOOK, status: 'read' } } };
        delete local.form.notes; // cleared on this device since the last sync
        const { client, server } = await legacyBrowser({ local, cloud: SAVE, lastSynced: SAVE });

        expect((await start(client)).result).toBe('ready');
        expect(server.backups).toHaveLength(0);
        const calls = applyCalls(server);
        expect(calls).toHaveLength(1);
        expect(calls[0].args.p_changes).toEqual([
            { part_key: 'form.level', base_revision: 1, value: '4' },
            { part_key: 'form.notes', base_revision: 1, deleted: true },
            { part_key: 'state.books', base_revision: 1, value: { b1: { ...BOOK, status: 'read' } } }
        ]);
        expect(server.liveParts()['form.level']).toBe('4');
        expect(server.liveParts()['form.notes']).toBeUndefined();
        expect(form()).toEqual(local.form);
        expect((await loadSyncRecord('u1')).outbox).toHaveLength(0);
    });

    test('all_equal_does_nothing', async () => {
        const { client, server } = await legacyBrowser({ local: SAVE, cloud: SAVE, lastSynced: SAVE });
        const { result, reload } = await start(client);
        expect(result).toBe('ready');
        expect(server.backups).toHaveLength(0);
        expect(applyCalls(server)).toHaveLength(0);
        expect(reload).not.toHaveBeenCalled();
        expect(form()).toEqual(SAVE.form);
        // The record is stored, so the next start doesn't run the first run again.
        const record = await loadSyncRecord('u1');
        expect(record.isNew).toBeUndefined();
        expect(record.knownRevision).toBe(1);
        expect(record.base['form.level']).toEqual({ revision: 1, value: '3' });
        expect(localStorage.getItem('tos_sync_lastUserId')).toBe('u1');
    });

    test('behind_takes_a_cloud_deletion_too', async () => {
        // Another device cleared the notes field after this browser last synced.
        const { client, server } = await legacyBrowser({ local: SAVE, cloud: SAVE, lastSynced: SAVE });
        server.otherDevice([{ part_key: 'form.notes', deleted: true }]);

        await start(client);
        expect(server.backups).toHaveLength(0);
        expect(form().notes).toBeUndefined();
        expect(server.liveParts()['form.notes']).toBeUndefined();
        expect(applyCalls(server)).toHaveLength(0);
    });

    test('ahead: a follow-up edit to a part that was already equal bases on the cloud revision', async () => {
        const local = withForm(SAVE, { level: '4' });
        const { client, server } = await legacyBrowser({ local, cloud: SAVE, lastSynced: SAVE });
        const { engine } = await start(client);
        expect(engine._internal.pageRevisions['form.keeperName']).toBe(1);
        expect(server.revision).toBe(2);
    });

    test('both_differ_backs_up_then_takes_cloud', async () => {
        const local = withForm(SAVE, { level: '4' });
        const cloud = withForm(SAVE, { level: '5' });
        const { client, server } = await legacyBrowser({ local, cloud, lastSynced: SAVE });

        await start(client);
        expect(server.backups).toHaveLength(1);
        expect(server.backups[0].reason).toBe('collision');
        expect(server.backups[0].snapshot.data.formData.level).toBe('4');
        expect(form().level).toBe('5');
        expect(server.liveParts()['form.level']).toBe('5');
    });

    test.each([
        ['differs', withForm(SAVE, { level: '4' }), 1],
        ['equal', SAVE, 0]
    ])('no_hash_uses_stage2_rule (%s)', async (_label, local, backups) => {
        const { client, server } = await legacyBrowser({ local, cloud: SAVE, lastSynced: null });
        expect(getLastSyncedHash()).toBe('');
        await start(client);
        expect(server.backups).toHaveLength(backups);
        expect(form().level).toBe('3');
        expect(applyCalls(server)).toHaveLength(0);
    });

    test.each([
        ['an edit on this device', withForm(SAVE, { level: '4' }), SAVE],
        ['an edit on the cloud', SAVE, withForm(SAVE, { level: '5' })]
    ])('pre_216_hash_takes_backup_path (%s)', async (_label, local, cloud) => {
        // The old engine hashed (and uploaded) the form with a stepper output in it; this build
        // never saves those, so neither hash can match: the safe backup path, never a blind upload
        // or a silent take.
        const junk = { 'stepper-value-12': '4' };
        const lastSynced = { formData: { ...SAVE.form, ...junk }, characterState: {}, monthlyCompletedBooks: [] };
        const lastSnapshot = await snapshotOf(SAVE);
        lastSynced.characterState = lastSnapshot.data.characterState;
        const cloudParts = {
            ...Object.fromEntries(snapshotToParts(await snapshotOf(cloud))),
            'form.stepper-value-12': '4'
        };
        const { client, server } = await legacyBrowser({
            local: withForm(local, junk), cloud, lastSynced, cloudParts
        });

        await start(client);
        expect(server.backups).toHaveLength(1);
        expect(form().level).toBe(cloud.form.level);
        expect(server.liveParts()['form.level']).toBe(cloud.form.level);
        expect(applyCalls(server).every(c => c.args.p_changes.every(p => p.part_key !== 'form.level'))).toBe(true);
    });

    // Only well-formed saves: the old engine hashed what buildLocalSnapshot makes, which always
    // has a form object, a state object and a monthly list.
    const wellFormed = cases.filter(({ snapshot }) => {
        const data = snapshot && snapshot.data;
        return data && data.formData && typeof data.formData === 'object' && !Array.isArray(data.formData)
            && data.characterState && typeof data.characterState === 'object' && Array.isArray(data.monthlyCompletedBooks);
    });

    test('the hash fixtures include the well-formed saves', () => {
        expect(wellFormed.length).toBeGreaterThanOrEqual(4);
    });

    test.each(wellFormed.map(c => [c.name, c.snapshot]))('cloud_hash_from_parts_matches_v1_hash: %s', (_name, snapshot) => {
        expect(snapshotHash(partsToSnapshot(snapshotToParts(snapshot), snapshot.version))).toBe(snapshotHash(snapshot));
    });
});

describe('legacy first run: another account', () => {
    test('a local save with parts the cloud never had is not merged in silently', async () => {
        // The old engine last synced this browser as another account (its hash names no one);
        // this account's cloud save has no `notes` field at all.
        const cloud = { ...SAVE, form: { keeperName: 'Other', level: '9' } };
        const { client, server } = await legacyBrowser({ local: SAVE, cloud, lastSynced: SAVE });
        await start(client);
        expect(server.backups).toHaveLength(1); // the backup path, not "behind"
        expect(server.backups[0].snapshot.data.formData.notes).toBe('shelf by the window');
    });
});
