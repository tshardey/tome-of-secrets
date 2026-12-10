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

import { initializeCloudAuth, setCloudStatus } from '../assets/js/auth/cloudAuth.js';
import { getSupabaseClient } from '../assets/js/services/supabaseClient.js';
import { syncNow } from '../assets/js/services/cloudSync.js';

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
