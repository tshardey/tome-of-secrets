/**
 * @jest-environment jsdom
 */
import {
    loadSyncRecord,
    saveSyncRecord,
    getDeviceId,
    getLastSyncedUserId,
    setLastSyncedUserId,
    __setSyncStoreBackendForTests
} from '../assets/js/services/syncStore.js';
import { createFakeSyncServer } from './helpers/fakeSyncServer.js';

describe('syncStore', () => {
    beforeEach(() => {
        localStorage.clear();
        __setSyncStoreBackendForTests(null);
    });

    test('new_user_record_is_empty_and_flagged_new', async () => {
        const record = await loadSyncRecord('u1');
        expect(record).toEqual({ userId: 'u1', knownRevision: 0, schemaVersion: null, base: {}, outbox: [], isNew: true });
        await saveSyncRecord(record);
        const again = await loadSyncRecord('u1');
        expect(again.isNew).toBeUndefined();
        expect(again).toEqual({ userId: 'u1', knownRevision: 0, schemaVersion: null, base: {}, outbox: [] });
    });

    test('records_are_per_user', async () => {
        const u1 = await loadSyncRecord('u1');
        u1.knownRevision = 7;
        u1.base['form.level'] = { revision: 7, value: '3' };
        u1.outbox.push({ id: 'cs1', createdAt: 'x', parts: { 'form.level': { base_revision: 7, value: '4' } } });
        await saveSyncRecord(u1);

        expect(await loadSyncRecord('u2')).toEqual(expect.objectContaining({ knownRevision: 0, base: {}, outbox: [], isNew: true }));
        const back = await loadSyncRecord('u1');
        expect(back.knownRevision).toBe(7);
        expect(back.outbox).toHaveLength(1);
    });

    test('loaded_records_are_copies', async () => {
        const r = await loadSyncRecord('u1');
        await saveSyncRecord(r);
        const a = await loadSyncRecord('u1');
        a.base['form.x'] = { revision: 1, value: 'changed' };
        expect((await loadSyncRecord('u1')).base).toEqual({});
    });

    test('device_id_is_stable', () => {
        const id = getDeviceId();
        expect(typeof id).toBe('string');
        expect(id.length).toBeGreaterThan(8);
        expect(getDeviceId()).toBe(id);
        expect(localStorage.getItem('tos_sync_deviceId')).toBe(id);
    });

    test('last_synced_user_id_round_trips', () => {
        expect(getLastSyncedUserId()).toBeNull();
        setLastSyncedUserId('u9');
        expect(getLastSyncedUserId()).toBe('u9');
        expect(localStorage.getItem('tos_sync_lastUserId')).toBe('u9');
    });
});

describe('fakeSyncServer', () => {
    const apply = (client, p_changes, p_client_schema = 20) =>
        client.rpc('tos_apply_change_set', { p_changes, p_device: 'd1', p_client_schema });

    test('fake_server_rejects_stale_base', async () => {
        const { client, server } = createFakeSyncServer();
        server.otherDevice({ 'form.level': '6' });
        const { data, error } = await apply(client, [{ part_key: 'form.level', base_revision: 0, value: '5' }]);
        expect(error).toBeNull();
        expect(data).toEqual({
            status: 'conflict',
            revision: 1,
            conflicts: [{ part_key: 'form.level', revision: 1, value: '6', deleted: false }]
        });
        expect(server.liveParts()).toEqual({ 'form.level': '6' });
    });

    test('fake_server_applies_and_bumps_revision', async () => {
        const { client, server } = createFakeSyncServer();
        expect((await apply(client, [{ part_key: 'form.level', base_revision: 0, value: '3' }])).data)
            .toEqual({ status: 'applied', revision: 1 });
        expect((await apply(client, [{ part_key: 'form.level', base_revision: 1, deleted: true }])).data)
            .toEqual({ status: 'applied', revision: 2 });
        const changes = (await client.rpc('tos_get_changes', { p_since: 1 })).data;
        expect(changes).toEqual({
            revision: 2, schema_version: 20, reset: false,
            parts: [{ part_key: 'form.level', value: null, deleted: true, revision: 2 }]
        });
        expect((await client.rpc('tos_get_changes', { p_since: 9 })).data.reset).toBe(true);
    });

    test('fake_server_too_large', async () => {
        const { client } = createFakeSyncServer();
        const changes = Array.from({ length: 501 }, (_, i) => ({ part_key: `form.f${i}`, base_revision: 0, value: 'x' }));
        expect((await apply(client, changes)).data).toEqual({ status: 'too_large' });
    });

    test('fake_server_invalid_and_schema_blocked', async () => {
        const { client, server } = createFakeSyncServer({ schemaVersion: 21 });
        expect((await apply(client, [{ part_key: 'evil', base_revision: 0, value: 1 }])).data).toEqual({ status: 'invalid' });
        expect((await apply(client, [{ part_key: 'form.a.b', base_revision: 0, value: 1 }])).data).toEqual({ status: 'invalid' });
        expect((await apply(client, [{ part_key: 'form.a', base_revision: 0, value: undefined }])).data).toEqual({ status: 'invalid' });
        expect((await apply(client, [{ part_key: 'monthlyCompletedBooks', base_revision: 0, value: {} }])).data).toEqual({ status: 'invalid' });
        expect((await apply(client, [])).data).toEqual({ status: 'invalid' });
        server.otherDevice({ 'form.level': '1' });
        expect((await apply(client, [{ part_key: 'form.level', base_revision: 1, value: '2' }], 20)).data)
            .toEqual({ status: 'schema_blocked', schema_version: 21 });
    });

    test('fake_server_refuses_wrong_argument_sets_like_postgrest', async () => {
        const { client, server } = createFakeSyncServer();
        const missingDevice = await client.rpc('tos_apply_change_set', {
            p_changes: [{ part_key: 'form.level', base_revision: 0, value: '1' }], p_device: undefined, p_client_schema: 20
        });
        expect(missingDevice.error.code).toBe('PGRST202');
        expect((await client.rpc('tos_get_changes', {})).error.code).toBe('PGRST202');
        expect((await client.rpc('tos_get_changes', { p_since: 0, extra: 1 })).error.code).toBe('PGRST202');
        // an explicit null is still an argument
        expect((await client.rpc('tos_get_changes', { p_since: null })).error).toBeNull();
        expect(server.hasSave).toBe(false);
    });

    test('fake_server_conflict_on_missing_part_writes_nothing', async () => {
        const { client, server } = createFakeSyncServer();
        server.otherDevice({ 'form.level': '1' });
        const { data } = await apply(client, [
            { part_key: 'form.zeta', base_revision: 1, value: 'z' },
            { part_key: 'form.alpha', base_revision: 1, value: 'a' },
            { part_key: 'form.level', base_revision: 1, value: '2' }
        ]);
        expect(data).toEqual({
            status: 'conflict', revision: 1,
            conflicts: [
                { part_key: 'form.alpha', revision: 0, value: null, deleted: false },
                { part_key: 'form.zeta', revision: 0, value: null, deleted: false }
            ]
        });
        expect(server.liveParts()).toEqual({ 'form.level': '1' });
        expect(server.revision).toBe(1);
        expect((await apply(client, [
            { part_key: 'form.a', base_revision: 0, value: 1 }, { part_key: 'form.a', base_revision: 0, value: 2 }
        ])).data).toEqual({ status: 'invalid' });
        expect((await apply(client, [{ part_key: 'form.a', base_revision: 0, deleted: false }])).data).toEqual({ status: 'invalid' });
    });

    test('fake_server_no_save_yet', async () => {
        const { client, server } = createFakeSyncServer({ schemaVersion: 21 });
        expect((await client.rpc('tos_get_changes', { p_since: 0 })).data)
            .toEqual({ revision: 0, schema_version: null, reset: false, parts: [] });
        // no save, so no schema gate: the new save takes the client's schema
        expect((await apply(client, [{ part_key: 'form.level', base_revision: 0, value: '1' }], 20)).data)
            .toEqual({ status: 'applied', revision: 1 });
        expect(server.schemaVersion).toBe(20);
        await apply(client, [{ part_key: 'form.level', base_revision: 1, value: '2' }], 22);
        expect(server.schemaVersion).toBe(22);
    });

    test('fake_server_offline_error_shape_and_failures', async () => {
        const { client, server } = createFakeSyncServer();
        server.setOffline(true, 'error');
        expect((await client.rpc('tos_get_changes', { p_since: 0 })).error.message).toContain('Failed to fetch');
        server.setOffline(false);
        server.failRpc('tos_create_backup');
        expect((await client.rpc('tos_create_backup', { p_snapshot: {}, p_reason: 'collision', p_device: 'd' })).error)
            .toEqual({ message: 'boom' });
        server.failRpc('tos_create_backup', null);
        expect((await client.rpc('tos_create_backup', { p_snapshot: {}, p_reason: 'collision', p_device: 'd' })).data).toBe(1);
        expect((await client.rpc('tos_create_backup', { p_snapshot: null, p_reason: 'collision', p_device: 'd' })).error.message)
            .toBe('invalid_snapshot');
    });

    test('fake_server_offline_hold_and_backups', async () => {
        const { client, server } = createFakeSyncServer();
        server.setOffline(true);
        await expect(client.rpc('tos_get_changes', { p_since: 0 })).rejects.toThrow(TypeError);
        server.setOffline(false);

        server.otherDevice({ 'form.level': '1' });
        const release = server.hold('tos_get_changes');
        const late = client.rpc('tos_get_changes', { p_since: 0 });
        server.otherDevice({ 'form.level': '2' });
        release();
        expect((await late).data.revision).toBe(1); // decided when called, answered late

        for (let i = 0; i < 12; i += 1) {
            await client.rpc('tos_create_backup', { p_snapshot: { n: i }, p_reason: 'collision', p_device: 'd1' });
        }
        expect(server.backups).toHaveLength(10);
        expect(server.backups[0].snapshot).toEqual({ n: 2 });
        const bad = await client.rpc('tos_create_backup', { p_snapshot: {}, p_reason: 'nope', p_device: 'd1' });
        expect(bad.error.message).toBe('invalid_reason');
    });
});
