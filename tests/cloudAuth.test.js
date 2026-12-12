/**
 * @jest-environment jsdom
 */

jest.mock('../assets/js/services/supabaseClient.js', () => ({ getSupabaseClient: jest.fn() }));
jest.mock('../assets/js/services/cloudSync.js', () => ({
    getLastSyncedAt: jest.fn(() => null),
    getLastSyncedSource: jest.fn(() => null),
    syncAuto: jest.fn(),
    syncNow: jest.fn(),
}));
jest.mock('../assets/js/services/syncEngine.js', () => ({ createSyncEngine: jest.fn() }));

import { initializeCloudAuth, setCloudStatus } from '../assets/js/auth/cloudAuth.js';
import { getSupabaseClient } from '../assets/js/services/supabaseClient.js';
import { syncNow, syncAuto } from '../assets/js/services/cloudSync.js';
import { createSyncEngine } from '../assets/js/services/syncEngine.js';
import { waitForInitialPull, __resetInitialPullGateForTests } from '../assets/js/services/syncBoot.js';

const PILL = `
    <button id="cloud-pill" class="cloud-pill" data-sheet-open="cloud-sheet" data-state="signed-out">
        <span class="cloud-pill__label">Sign in</span>
    </button>`;

const AUTH_PANEL = `
    <div id="auth-panel">
        <div id="auth-status">Signed out</div>
        <div id="auth-last-sync"></div>
        <input id="auth-email" />
        <button id="auth-sign-in" disabled>Send magic link</button>
        <button id="auth-sync-now" disabled>Sync now</button>
        <button id="auth-sign-out" disabled>Sign out</button>
        <div id="auth-hint"></div>
    </div>`;

function setConfig(url, key) {
    document.head.innerHTML = `
        <meta name="supabase-url" content="${url}">
        <meta name="supabase-publishable-key" content="${key}">`;
}

const pill = () => document.getElementById('cloud-pill');
const pillLabel = () => pill().querySelector('.cloud-pill__label').textContent;

function fakeSupabase(session) {
    return {
        auth: {
            getSession: jest.fn(async () => ({ data: { session } })),
            onAuthStateChange: jest.fn(),
            signOut: jest.fn(),
            signInWithOtp: jest.fn(),
        },
    };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('setCloudStatus', () => {
    beforeEach(() => {
        document.body.innerHTML = PILL + AUTH_PANEL;
    });

    test.each([
        ['disabled', 'Off'],
        ['signed-out', 'Sign in'],
        ['signed-in', 'Synced'],
        ['syncing', 'Syncing…'],
        ['error', 'Sync error'],
    ])('%s shows %s on the pill', (state, label) => {
        setCloudStatus('Full status text', state);
        expect(pill().dataset.state).toBe(state);
        expect(pillLabel()).toBe(label);
        expect(pill().getAttribute('aria-label')).toBe(`Cloud save: ${label}. Full status text`);
        expect(document.getElementById('auth-status').textContent).toBe('Full status text');
    });

    test('the accessible name does not repeat a label that equals the text', () => {
        setCloudStatus('Off', 'disabled');
        expect(pill().getAttribute('aria-label')).toBe('Cloud save: Off');
    });

    test('works without a pill on the page', () => {
        document.body.innerHTML = AUTH_PANEL;
        expect(() => setCloudStatus('Signed out', 'signed-out')).not.toThrow();
        expect(document.getElementById('auth-status').textContent).toBe('Signed out');
    });
});

describe('initializeCloudAuth', () => {
    beforeEach(() => {
        document.body.innerHTML = PILL + AUTH_PANEL;
        document.head.innerHTML = '';
        getSupabaseClient.mockReset();
        syncNow.mockReset();
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        console.error.mockRestore();
    });

    test('disabled config sets the pill', async () => {
        await initializeCloudAuth();
        expect(pill().dataset.state).toBe('disabled');
        expect(pillLabel()).toBe('Off');
        expect(document.getElementById('auth-status').textContent).toBe('Cloud save disabled');
        expect(getSupabaseClient).not.toHaveBeenCalled();
    });

    test('signed out shows Sign in', async () => {
        setConfig('https://example.supabase.co', 'key');
        getSupabaseClient.mockResolvedValue(fakeSupabase(null));
        await initializeCloudAuth();
        expect(pill().dataset.state).toBe('signed-out');
        expect(pillLabel()).toBe('Sign in');
        expect(document.getElementById('auth-status').textContent).toBe('Signed out');
    });

    test('signed in shows Synced, then Syncing… and Sync error around a failed manual sync', async () => {
        setConfig('https://example.supabase.co', 'key');
        getSupabaseClient.mockResolvedValue(fakeSupabase({ user: { email: 'reader@example.com' } }));
        await initializeCloudAuth();
        expect(pill().dataset.state).toBe('signed-in');
        expect(pillLabel()).toBe('Synced');
        expect(document.getElementById('auth-status').textContent).toBe('Signed in as reader@example.com');

        let rejectSync;
        syncNow.mockImplementation(() => new Promise((_, reject) => { rejectSync = reject; }));
        document.getElementById('auth-sync-now').click();
        await flush();
        expect(pill().dataset.state).toBe('syncing');

        rejectSync(new Error('boom'));
        await flush();
        expect(pill().dataset.state).toBe('error');
        expect(pillLabel()).toBe('Sync error');
        expect(pill().getAttribute('aria-label')).toBe('Cloud save: Sync error. Signed in as reader@example.com');
        // The full status line keeps the account; only the pill reports the failure.
        expect(document.getElementById('auth-status').textContent).toBe('Signed in as reader@example.com');
    });

    test('an auth refresh for the same account keeps Sync error showing', async () => {
        setConfig('https://example.supabase.co', 'key');
        const client = fakeSupabase({ user: { email: 'reader@example.com' } });
        getSupabaseClient.mockResolvedValue(client);
        await initializeCloudAuth();
        syncNow.mockRejectedValue(new Error('boom'));
        document.getElementById('auth-sync-now').click();
        await flush();
        await flush();
        expect(pill().dataset.state).toBe('error');

        const onChange = client.auth.onAuthStateChange.mock.calls[0][0];
        onChange();
        await flush();
        expect(pill().dataset.state).toBe('error');
    });

    test('a sync that fails after sign-out leaves the pill at Sign in', async () => {
        setConfig('https://example.supabase.co', 'key');
        const client = fakeSupabase({ user: { email: 'reader@example.com' } });
        getSupabaseClient.mockResolvedValue(client);
        await initializeCloudAuth();
        let rejectSync;
        syncNow.mockImplementation(() => new Promise((_, reject) => { rejectSync = reject; }));
        document.getElementById('auth-sync-now').click();
        await flush();

        client.auth.getSession.mockResolvedValue({ data: { session: null } });
        document.getElementById('auth-sign-out').click();
        await flush();
        expect(pill().dataset.state).toBe('signed-out');

        rejectSync(new Error('boom'));
        await flush();
        expect(pill().dataset.state).toBe('signed-out');
    });

    test('a successful manual sync returns the pill to Synced', async () => {
        setConfig('https://example.supabase.co', 'key');
        getSupabaseClient.mockResolvedValue(fakeSupabase({ user: { email: 'reader@example.com' } }));
        await initializeCloudAuth();
        syncNow.mockResolvedValue({ action: 'push', detail: 'Pushed.' });
        document.getElementById('auth-sync-now').click();
        await flush();
        await flush();
        expect(pill().dataset.state).toBe('signed-in');
    });
});

describe('initializeCloudAuth with the tos_sync_v2 flag', () => {
    beforeEach(() => {
        document.body.innerHTML = PILL + AUTH_PANEL;
        document.head.innerHTML = '';
        localStorage.clear();
        __resetInitialPullGateForTests();
        getSupabaseClient.mockReset();
        syncAuto.mockReset();
        syncNow.mockReset();
        createSyncEngine.mockReset();
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        console.error.mockRestore();
        __resetInitialPullGateForTests();
        localStorage.clear();
        window.history.replaceState(null, '', '/');
    });

    test('flag_off_uses_old_engine', async () => {
        setConfig('https://example.supabase.co', 'key');
        const client = fakeSupabase({ user: { id: 'u1', email: 'reader@example.com' } });
        getSupabaseClient.mockResolvedValue(client);
        syncAuto.mockResolvedValue({ action: 'noop', detail: 'Already in sync.' });
        await initializeCloudAuth();
        document.dispatchEvent(new Event('visibilitychange'));
        await flush();
        // (earlier tests' pages leave their listeners behind; this page's own client counts)
        expect(syncAuto).toHaveBeenCalledWith(client);
        expect(createSyncEngine).not.toHaveBeenCalled();
        expect(pill().dataset.state).toBe('signed-in');
    });

    test('flag_on_settles_gate_when_signed_out', async () => {
        localStorage.setItem('tos_sync_v2', '1');
        setConfig('https://example.supabase.co', 'key');
        getSupabaseClient.mockResolvedValue(fakeSupabase(null));
        let open = false;
        const done = initializeCloudAuth();
        waitForInitialPull().then(() => { open = true; });
        await done;
        await flush();
        expect(open).toBe(true);
        expect(createSyncEngine).not.toHaveBeenCalled();
        expect(pill().dataset.state).toBe('signed-out');
    });

    test('flag_on_settles_gate_when_not_configured', async () => {
        localStorage.setItem('tos_sync_v2', '1');
        let open = false;
        const done = initializeCloudAuth();
        waitForInitialPull().then(() => { open = true; });
        await done;
        await flush();
        expect(open).toBe(true);
    });

    test('flag_on_signed_in_starts_the_engine_and_holds_the_gate_until_it_finishes', async () => {
        localStorage.setItem('tos_sync_v2', '1');
        setConfig('https://example.supabase.co', 'key');
        getSupabaseClient.mockResolvedValue(fakeSupabase({ user: { id: 'u1', email: 'reader@example.com' } }));
        let finishStart;
        const engine = {
            start: jest.fn(() => new Promise((resolve) => { finishStart = resolve; })),
            stop: jest.fn(),
            syncNow: jest.fn(async () => ({ state: 'synced', waiting: 0 })),
            getStatus: jest.fn(() => ({ state: 'synced', waiting: 0 })),
        };
        createSyncEngine.mockReturnValue(engine);
        let open = false;
        const done = initializeCloudAuth();
        waitForInitialPull().then(() => { open = true; });
        await flush();
        expect(createSyncEngine).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1' }));
        expect(open).toBe(false);
        expect(pill().dataset.state).toBe('syncing');
        finishStart('ready');
        await done;
        await flush();
        expect(open).toBe(true);
        expect(pill().dataset.state).toBe('signed-in');
        expect(syncAuto).not.toHaveBeenCalled();

        document.getElementById('auth-sync-now').click();
        await flush();
        expect(engine.syncNow).toHaveBeenCalled();
        expect(syncNow).not.toHaveBeenCalled();
    });

    test('flag_on_auth_refresh_during_the_first_sync_never_shows_synced', async () => {
        localStorage.setItem('tos_sync_v2', '1');
        setConfig('https://example.supabase.co', 'key');
        const client = fakeSupabase({ user: { id: 'u1', email: 'reader@example.com' } });
        getSupabaseClient.mockResolvedValue(client);
        let finishStart;
        const engine = {
            start: jest.fn(() => new Promise((resolve) => { finishStart = resolve; })),
            stop: jest.fn(),
            syncNow: jest.fn(),
            getStatus: jest.fn(() => ({ state: 'synced', waiting: 0 })),
        };
        createSyncEngine.mockReturnValue(engine);
        const done = initializeCloudAuth();
        await flush();
        // INITIAL_SESSION / TOKEN_REFRESHED while start() is still running
        client.auth.onAuthStateChange.mock.calls[0][0]();
        await flush();
        expect(pill().dataset.state).toBe('syncing');
        expect(createSyncEngine).toHaveBeenCalledTimes(1);
        finishStart('ready');
        await done;
        await flush();
        expect(pill().dataset.state).toBe('signed-in');

        // Sign-out stops the engine.
        client.auth.getSession.mockResolvedValue({ data: { session: null } });
        client.auth.onAuthStateChange.mock.calls[0][0]();
        await flush();
        expect(engine.stop).toHaveBeenCalled();
        expect(pill().dataset.state).toBe('signed-out');
    });
    test('url_param_sync_v2_turns_the_flag_on_and_leaves_the_address_bar', async () => {
        window.history.replaceState(null, '', '/character-sheet.html?sync=v2&tab=quests#top');
        await initializeCloudAuth();
        expect(localStorage.getItem('tos_sync_v2')).toBe('1');
        expect(window.location.search).toBe('?tab=quests');
        expect(window.location.hash).toBe('#top');
    });

    test('url_param_sync_v1_turns_the_flag_off', async () => {
        localStorage.setItem('tos_sync_v2', '1');
        window.history.replaceState(null, '', '/?sync=v1');
        await initializeCloudAuth();
        expect(localStorage.getItem('tos_sync_v2')).toBeNull();
        expect(window.location.search).toBe('');
    });

    test('old_engine_tab_stops_syncing_once_the_flag_is_turned_on_elsewhere', async () => {
        setConfig('https://example.supabase.co', 'key');
        getSupabaseClient.mockResolvedValue(fakeSupabase({ user: { id: 'u1', email: 'reader@example.com' } }));
        syncAuto.mockResolvedValue({ action: 'noop', detail: 'Already in sync.' });
        await initializeCloudAuth();
        // Another tab turns v2 on; this tab still runs the old engine until it reloads.
        localStorage.setItem('tos_sync_v2', '1');
        syncAuto.mockClear();
        document.dispatchEvent(new Event('visibilitychange'));
        await flush();
        document.getElementById('auth-sync-now').click();
        await flush();
        expect(syncAuto).not.toHaveBeenCalled();
        expect(syncNow).not.toHaveBeenCalled();
        expect(pill().dataset.state).toBe('error');
        expect(document.getElementById('auth-hint').textContent).toMatch(/Reload this tab/);
        // Stopped for good: later triggers sync nothing either.
        document.dispatchEvent(new Event('visibilitychange'));
        await flush();
        expect(syncAuto).not.toHaveBeenCalled();
    });

    test('old_engine_tab_stays_stopped_after_a_token_refresh', async () => {
        setConfig('https://example.supabase.co', 'key');
        const client = fakeSupabase({ user: { id: 'u1', email: 'reader@example.com' } });
        getSupabaseClient.mockResolvedValue(client);
        syncAuto.mockResolvedValue({ action: 'noop', detail: 'Already in sync.' });
        await initializeCloudAuth();
        localStorage.setItem('tos_sync_v2', '1');
        syncAuto.mockClear();
        // TOKEN_REFRESHED: refreshUI runs again for the same account
        client.auth.onAuthStateChange.mock.calls[0][0]();
        await flush();
        expect(pill().dataset.state).toBe('error');
        expect(document.getElementById('auth-hint').textContent).toMatch(/Reload this tab/);
        window.dispatchEvent(new CustomEvent('tos:localStateChanged', { detail: { source: 'form' } }));
        await new Promise((resolve) => setTimeout(resolve, 3100));
        expect(syncAuto).not.toHaveBeenCalled();
    });

    test('url_param_with_another_value_is_left_alone', async () => {
        window.history.replaceState(null, '', '/?sync=foo');
        await initializeCloudAuth();
        expect(localStorage.getItem('tos_sync_v2')).toBeNull();
        expect(window.location.search).toBe('?sync=foo');
    });
});
