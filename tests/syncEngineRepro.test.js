/**
 * @jest-environment jsdom
 *
 * The 2026-12-11 cloud-sync investigation's repro scenarios (git stash@{0} on
 * investigate/cloud-sync, tests/cloudSyncStaleDevice.repro.test.js and a cloudAuth hunk),
 * rewritten against the v2 change-set engine and the fake Stage 1 server. They failed on the
 * old engine; with tos_sync_v2 on they must pass.
 *   - a stale phone shows the PC's newer save before it renders, with no prompt and no reload;
 *   - a background pull refreshes the page (the old engine pulled silently, nothing re-rendered);
 *   - the stale page's form fields never go up over the newer cloud save;
 *   - the pill never says "Synced" while changes wait (the old one said so after a blocked sync).
 */
jest.mock('../assets/js/services/supabaseClient.js', () => ({ getSupabaseClient: jest.fn() }));

import { initializeCloudAuth } from '../assets/js/auth/cloudAuth.js';
import { getSupabaseClient } from '../assets/js/services/supabaseClient.js';
import { createSyncEngine } from '../assets/js/services/syncEngine.js';
import { __resetInitialPullGateForTests } from '../assets/js/services/syncBoot.js';
import { buildLocalSnapshot } from '../assets/js/services/saveSnapshot.js';
import { snapshotToParts } from '../assets/js/services/saveParts.js';
import { __setSyncStoreBackendForTests } from '../assets/js/services/syncStore.js';
import { loadState, characterState, resetStateLoadedForTests } from '../assets/js/character-sheet/state.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { safeGetJSON, safeSetJSON } from '../assets/js/utils/storage.js';
import { SCHEMA_VERSION, resetSchemaWriteGateForTests } from '../assets/js/character-sheet/dataValidator.js';
import { createFakeSyncServer } from './helpers/fakeSyncServer.js';

/** The phone's save: what it last synced, and what its page shows. */
const OLD_FORM = { keeperName: 'Keeper', level: '3', 'xp-current': '120', smp: '2' };
/** The PC's form, pushed after the phone last synced. */
const NEW_FORM = { keeperName: 'Keeper', level: '6', 'xp-current': '40', smp: '9' };
const FINISHED_BOOK = { b1: { id: 'b1', title: 'Piranesi', status: 'completed', cover: null } };

const PAGE = `
    <button id="cloud-pill" data-state="signed-out"><span class="cloud-pill__label">Sign in</span></button>
    <div id="auth-panel">
        <div id="auth-status">Signed out</div>
        <div id="auth-last-sync"></div>
        <input id="auth-email" />
        <button id="auth-sign-in" disabled>Send magic link</button>
        <button id="auth-sync-now" disabled>Sync now</button>
        <button id="auth-sign-out" disabled>Sign out</button>
        <div id="auth-hint"></div>
    </div>`;

const form = () => safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {});
const pill = () => document.getElementById('cloud-pill');
const tick = () => new Promise(r => setTimeout(r, 0));

let engines;
let authClients;

/** The phone opened yesterday: its old save, synced at r1 (cloud = phone). */
async function stalePhone() {
    localStorage.setItem('tomeOfSecrets_schemaVersion', String(SCHEMA_VERSION));
    safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, OLD_FORM, true);
    safeSetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, [], true);
    const { client, server } = createFakeSyncServer();
    server.otherDevice(Object.fromEntries(snapshotToParts(await buildLocalSnapshot())));
    const yesterday = createSyncEngine({ supabase: client, userId: 'u1', reload: jest.fn() });
    expect(await yesterday.start()).toBe('ready');
    yesterday.stop();
    return { client, server };
}

/** Overnight the PC finished a book and pushed its form (r2). */
function pcPushes(server) {
    const parts = { 'state.books': FINISHED_BOOK };
    for (const [k, v] of Object.entries(NEW_FORM)) parts[`form.${k}`] = v;
    server.otherDevice(parts);
}

async function signedInPage(client) {
    document.head.innerHTML = `
        <meta name="supabase-url" content="https://example.supabase.co">
        <meta name="supabase-publishable-key" content="key">`;
    client.auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'u1', email: 'reader@example.com' } } }, error: null });
    getSupabaseClient.mockResolvedValue(client);
    authClients.push(client);
}

beforeEach(() => {
    localStorage.clear();
    resetSchemaWriteGateForTests();
    __setSyncStoreBackendForTests(null);
    __resetInitialPullGateForTests();
    resetStateLoadedForTests();
    document.body.innerHTML = PAGE;
    engines = [];
    authClients = [];
    jest.spyOn(window, 'confirm').mockImplementation(() => { throw new Error('unexpected prompt'); });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(async () => {
    jest.useRealTimers();
    // Sign every page out so its engine stops (listeners, timers).
    for (const client of authClients) {
        client.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
        const onChange = client.auth.onAuthStateChange.mock.calls[0]?.[0];
        if (onChange) onChange();
    }
    await tick();
    engines.forEach(e => e.stop());
    __resetInitialPullGateForTests();
    jest.useRealTimers();
    jest.restoreAllMocks();
});

describe('REPRO (v2): stale device after another device pushed', () => {
    test('stale_phone_shows_newer_save_before_render', async () => {
        const { client, server } = await stalePhone();
        pcPushes(server);
        localStorage.setItem('tos_sync_v2', '1');
        await signedInPage(client);

        // main.js: cloud auth first (it installs the gate), then the sheet's loadState.
        const auth = initializeCloudAuth();
        const sheet = loadState();
        await auth;
        await sheet;

        // (validation fills the book's other fields with their defaults)
        expect(characterState[STORAGE_KEYS.BOOKS]).toEqual({ b1: expect.objectContaining(FINISHED_BOOK.b1) });
        expect(form()).toEqual(NEW_FORM);
        expect(window.confirm).not.toHaveBeenCalled();
        expect(server.backups).toHaveLength(0);
        // loadState's own rewrites count as unchecked changes until the debounce (or Sync now)
        // finds nothing to send: "Syncing…", never "Synced", meanwhile.
        expect(pill().dataset.state).toBe('syncing');
        document.getElementById('auth-sync-now').click();
        await tick(); await tick(); await tick();
        expect(pill().dataset.state).toBe('signed-in');
        // loadState's normalisation of the new book goes up at the revisions the page loaded
        // (r2): applied, no clash, no backup.
        expect(server.backups).toHaveLength(0);
        expect(server.liveParts()['state.books'].b1.status).toBe('completed');
    });

    test('background_pull_refreshes_the_page', async () => {
        const { client, server } = await stalePhone();
        const reload = jest.fn();
        const page = createSyncEngine({ supabase: client, userId: 'u1', reload });
        engines.push(page);
        await page.start(); // the page renders the old save (nothing new yet)
        pcPushes(server);

        // The tab comes back to the front: a background sync, no "Sync now".
        document.dispatchEvent(new Event('visibilitychange'));
        await tick(); await tick(); await tick();
        await page.syncNow(); // (lets the triggered sync finish under the lock)
        expect(form()).toEqual(NEW_FORM);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    test('stale_form_fields_are_not_pushed_over_newer_cloud', async () => {
        const { client, server } = await stalePhone();
        const reload = jest.fn();
        const page = createSyncEngine({ supabase: client, userId: 'u1', reload });
        engines.push(page);
        await page.start();
        pcPushes(server);
        await page.syncNow(); // background pull: storage = PC save; the reload is on its way
        expect(form().level).toBe('6');

        // Before the reload lands, the form autosave writes the stale DOM with one edit.
        safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, { ...OLD_FORM, keeperName: 'Keeper!' }, true);
        await page.syncNow();

        expect(server.liveParts()['form.level']).toBe('6');
        expect(server.liveParts()['form.xp-current']).toBe('40');
        expect(server.backups).toHaveLength(1);
        expect(server.backups[0].snapshot.data.formData).toEqual({ ...OLD_FORM, keeperName: 'Keeper!' });
        expect(window.confirm).not.toHaveBeenCalled();
    });

    test.each(['throw', 'error'])('pill_never_says_synced_with_waiting_changes (offline: %s)', async (mode) => {
        const { client, server } = await stalePhone();
        localStorage.setItem('tos_sync_v2', '1');
        await signedInPage(client);
        await initializeCloudAuth();
        expect(pill().dataset.state).toBe('signed-in');

        server.setOffline(true, mode);
        jest.useFakeTimers();
        safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, { ...OLD_FORM, level: '4' }, true);
        window.dispatchEvent(new CustomEvent('tos:localStateChanged', { detail: { source: 'form' } }));
        expect(pill().dataset.state).toBe('syncing'); // waiting in the debounce
        await jest.advanceTimersByTimeAsync(2000);
        await jest.advanceTimersByTimeAsync(0);
        expect(pill().dataset.state).toBe('error');
        expect(document.getElementById('auth-hint').textContent).toContain('1 change waiting');

        // "Sync now" while still offline: not Synced.
        document.getElementById('auth-sync-now').click();
        await jest.advanceTimersByTimeAsync(0);
        await jest.advanceTimersByTimeAsync(0);
        expect(pill().dataset.state).not.toBe('signed-in');
        expect(pill().querySelector('.cloud-pill__label').textContent).not.toBe('Synced');

        // Back online: it uploads, and only then says Synced.
        server.setOffline(false);
        document.getElementById('auth-sync-now').click();
        await jest.advanceTimersByTimeAsync(0);
        await jest.advanceTimersByTimeAsync(0);
        expect(server.liveParts()['form.level']).toBe('4');
        expect(pill().dataset.state).toBe('signed-in');
    });
});
