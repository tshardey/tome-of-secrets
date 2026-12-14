/**
 * @jest-environment jsdom
 */

jest.mock('../assets/js/services/supabaseClient.js', () => ({ getSupabaseClient: jest.fn() }));
jest.mock('../assets/js/services/syncEngine.js', () => ({ createSyncEngine: jest.fn() }));

import fs from 'fs';
import path from 'path';
import { initializeCloudAuth, setCloudStatus } from '../assets/js/auth/cloudAuth.js';
import { getSupabaseClient } from '../assets/js/services/supabaseClient.js';
import { createSyncEngine } from '../assets/js/services/syncEngine.js';
import { waitForInitialPull, __resetInitialPullGateForTests } from '../assets/js/services/syncBoot.js';
import { getActiveSyncEngine } from '../assets/js/services/syncEngineRegistry.js';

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
const hint = () => document.getElementById('auth-hint').textContent;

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

/** A fake engine whose start() finishes at once, or when the test says so. */
function fakeEngine({ startNow = true } = {}) {
    let finishStart;
    const engine = {
        start: jest.fn(() => (startNow ? Promise.resolve('ready') : new Promise((resolve) => { finishStart = resolve; }))),
        stop: jest.fn(),
        syncNow: jest.fn(async () => ({ state: 'synced', waiting: 0 })),
        getStatus: jest.fn(() => ({ state: 'synced', waiting: 0 })),
        finishStart: (value = 'ready') => finishStart(value),
    };
    createSyncEngine.mockReturnValue(engine);
    return engine;
}

const SIGNED_IN = { user: { id: 'u1', email: 'reader@example.com' } };

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('setCloudStatus', () => {
    beforeEach(() => {
        document.body.innerHTML = PILL + AUTH_PANEL;
    });

    test.each([
        ['disabled', 'Off'],
        ['signed-out', 'Sign in'],
        ['signed-in', 'Synced'],
        ['saving', 'Saving…'],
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
        localStorage.clear();
        __resetInitialPullGateForTests();
        getSupabaseClient.mockReset();
        createSyncEngine.mockReset();
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        console.error.mockRestore();
        __resetInitialPullGateForTests();
        localStorage.clear();
        window.history.replaceState(null, '', '/');
    });

    async function initAndWatchGate() {
        let open = false;
        const done = initializeCloudAuth();
        waitForInitialPull().then(() => { open = true; });
        await done;
        await flush();
        return open;
    }

    test('disabled config sets the pill and opens the gate', async () => {
        expect(await initAndWatchGate()).toBe(true);
        expect(pill().dataset.state).toBe('disabled');
        expect(pillLabel()).toBe('Off');
        expect(document.getElementById('auth-status').textContent).toBe('Cloud save disabled');
        expect(getSupabaseClient).not.toHaveBeenCalled();
    });

    test('signed out shows Sign in, opens the gate and starts no engine', async () => {
        setConfig('https://example.supabase.co', 'key');
        getSupabaseClient.mockResolvedValue(fakeSupabase(null));
        expect(await initAndWatchGate()).toBe(true);
        expect(createSyncEngine).not.toHaveBeenCalled();
        expect(getActiveSyncEngine()).toBeNull();
        expect(pill().dataset.state).toBe('signed-out');
        expect(pillLabel()).toBe('Sign in');
        expect(document.getElementById('auth-status').textContent).toBe('Signed out');
    });

    test('signed_in_starts_v2_without_a_flag, holding the gate until its first sync finishes', async () => {
        setConfig('https://example.supabase.co', 'key');
        getSupabaseClient.mockResolvedValue(fakeSupabase(SIGNED_IN));
        const engine = fakeEngine({ startNow: false });
        let open = false;
        const done = initializeCloudAuth();
        waitForInitialPull().then(() => { open = true; });
        await flush();
        expect(createSyncEngine).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1' }));
        expect(getActiveSyncEngine()).toBe(engine);
        expect(open).toBe(false);
        expect(pill().dataset.state).toBe('saving');

        engine.finishStart();
        await done;
        await flush();
        expect(open).toBe(true);
        expect(pill().dataset.state).toBe('signed-in');
        expect(document.getElementById('auth-status').textContent).toBe('Signed in as reader@example.com');
    });

    test('sync_now_runs_engine_syncNow', async () => {
        setConfig('https://example.supabase.co', 'key');
        getSupabaseClient.mockResolvedValue(fakeSupabase(SIGNED_IN));
        const engine = fakeEngine();
        await initializeCloudAuth();
        document.getElementById('auth-sync-now').click();
        await flush();
        expect(engine.syncNow).toHaveBeenCalledTimes(1);
        expect(pill().dataset.state).toBe('signed-in');
        expect(hint()).toBe('Synced.');
    });

    test('a manual sync that throws shows Sync error, keeping the account line', async () => {
        setConfig('https://example.supabase.co', 'key');
        getSupabaseClient.mockResolvedValue(fakeSupabase(SIGNED_IN));
        const engine = fakeEngine();
        await initializeCloudAuth();
        let rejectSync;
        engine.syncNow.mockImplementation(() => new Promise((_, reject) => { rejectSync = reject; }));
        document.getElementById('auth-sync-now').click();
        await flush();
        expect(pill().dataset.state).toBe('saving');
        rejectSync(new Error('boom'));
        await flush();
        expect(pill().dataset.state).toBe('error');
        expect(pillLabel()).toBe('Sync error');
        expect(document.getElementById('auth-status').textContent).toBe('Signed in as reader@example.com');
    });

    test('an auth refresh during the first sync never shows Synced; sign-out stops the engine', async () => {
        setConfig('https://example.supabase.co', 'key');
        const client = fakeSupabase(SIGNED_IN);
        getSupabaseClient.mockResolvedValue(client);
        const engine = fakeEngine({ startNow: false });
        const done = initializeCloudAuth();
        await flush();
        client.auth.onAuthStateChange.mock.calls[0][0](); // INITIAL_SESSION / TOKEN_REFRESHED
        await flush();
        expect(pill().dataset.state).toBe('saving');
        expect(createSyncEngine).toHaveBeenCalledTimes(1);
        engine.finishStart();
        await done;
        await flush();
        expect(pill().dataset.state).toBe('signed-in');

        client.auth.getSession.mockResolvedValue({ data: { session: null } });
        client.auth.onAuthStateChange.mock.calls[0][0]();
        await flush();
        expect(engine.stop).toHaveBeenCalled();
        expect(getActiveSyncEngine()).toBeNull();
        expect(pill().dataset.state).toBe('signed-out');
    });

    test('a sync that fails after sign-out leaves the pill at Sign in', async () => {
        setConfig('https://example.supabase.co', 'key');
        const client = fakeSupabase(SIGNED_IN);
        getSupabaseClient.mockResolvedValue(client);
        const engine = fakeEngine();
        await initializeCloudAuth();
        let rejectSync;
        engine.syncNow.mockImplementation(() => new Promise((_, reject) => { rejectSync = reject; }));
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

    test.each([
        ['no Cloud panel on the page', () => { document.body.innerHTML = PILL; }],
        ['no client', () => { setConfig('https://example.supabase.co', 'key'); getSupabaseClient.mockResolvedValue(null); }],
        ['the client fails to load', () => { setConfig('https://example.supabase.co', 'key'); getSupabaseClient.mockRejectedValue(new Error('cdn')); }],
        ['the session read fails', () => {
            setConfig('https://example.supabase.co', 'key');
            const client = fakeSupabase(null);
            client.auth.getSession.mockRejectedValue(new Error('auth'));
            getSupabaseClient.mockResolvedValue(client);
        }],
        ['the engine fails to start', () => {
            setConfig('https://example.supabase.co', 'key');
            getSupabaseClient.mockResolvedValue(fakeSupabase(SIGNED_IN));
            fakeEngine().start.mockRejectedValue(new Error('boom'));
        }],
    ])('the gate opens when %s', async (_label, arrange) => {
        arrange();
        let open = false;
        const done = initializeCloudAuth().catch(() => {});
        waitForInitialPull().then(() => { open = true; });
        await done;
        await flush();
        expect(open).toBe(true);
    });

    test('the Backups section shows only while signed in, and lists when the sheet opens', async () => {
        document.body.innerHTML = PILL + AUTH_PANEL
            + '<section id="cloud-backups" hidden><ul id="cloud-backups-list"></ul><div id="cloud-backups-message"></div></section>';
        setConfig('https://example.supabase.co', 'key');
        const client = fakeSupabase(SIGNED_IN);
        getSupabaseClient.mockResolvedValue(client);
        const engine = fakeEngine();
        engine.listBackups = jest.fn(async () => ({ status: 'ok', backups: [] }));
        await initializeCloudAuth();
        expect(document.getElementById('cloud-backups').hidden).toBe(false);
        pill().click();
        await flush();
        expect(engine.listBackups).toHaveBeenCalledTimes(1);

        client.auth.getSession.mockResolvedValue({ data: { session: null } });
        document.getElementById('auth-sign-out').click();
        await flush();
        expect(document.getElementById('cloud-backups').hidden).toBe(true);
    });

    test('old_flag_key_is_removed_once', async () => {
        localStorage.setItem('tos_sync_v2', '1');
        await initializeCloudAuth();
        expect(localStorage.getItem('tos_sync_v2')).toBeNull();
        await initializeCloudAuth();
        expect(localStorage.getItem('tos_sync_v2')).toBeNull();
    });

    test.each(['v2', 'v1', 'foo'])('?sync=%s is ignored and stripped from the address', async (value) => {
        window.history.replaceState(null, '', `/character-sheet.html?sync=${value}&tab=quests#top`);
        await initializeCloudAuth();
        expect(localStorage.getItem('tos_sync_v2')).toBeNull();
        expect(window.location.search).toBe('?tab=quests');
        expect(window.location.hash).toBe('#top');
    });
});

describe('sync code never asks with a browser dialog', () => {
    const root = path.join(__dirname, '..', 'assets', 'js');
    const inDir = (dir, pattern) => fs.readdirSync(path.join(root, dir))
        .filter(name => pattern.test(name))
        .map(name => path.join(root, dir, name));
    const files = [...inDir('auth', /\.js$/), ...inDir('services', /^(sync|save)\w*\.js$/)];

    test('the scan covers cloudAuth and the engine', () => {
        expect(files.map(f => path.basename(f))).toEqual(expect.arrayContaining([
            'cloudAuth.js', 'syncEngine.js', 'syncStore.js', 'syncBoot.js', 'saveSnapshot.js'
        ]));
    });

    test.each(files.map(f => [path.basename(f), f]))('no_window_confirm_in_sync_code: %s', (_name, file) => {
        expect(fs.readFileSync(file, 'utf8')).not.toMatch(/\b(?:confirm|alert|prompt)\s*\(/);
    });
});

describe('the Cloud pill tells the truth (Stage 3 Task 7)', () => {
    beforeEach(() => {
        document.body.innerHTML = PILL + AUTH_PANEL;
        document.head.innerHTML = '';
        localStorage.clear();
        __resetInitialPullGateForTests();
        getSupabaseClient.mockReset();
        createSyncEngine.mockReset();
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        console.error.mockRestore();
        __resetInitialPullGateForTests();
    });

    test.each([
        ['signed-in', 0, 'Synced'],
        ['saving', 0, 'Saving…'],
        ['offline', 0, 'Offline'],
        ['offline', 2, 'Offline · 2'],
        ['reloading', 0, 'Updated · reloading'],
        ['action-needed', 0, 'Action needed'],
        ['error', 0, 'Sync error'],
        ['signed-out', 0, 'Sign in'],
        ['disabled', 0, 'Off'],
    ])('pill_labels_match_table: %s (%i waiting) shows %s', (state, waiting, label) => {
        setCloudStatus('Signed in as reader@example.com', state, { waiting });
        expect(pill().dataset.state).toBe(state);
        expect(pillLabel()).toBe(label);
        expect(pill().getAttribute('aria-label')).toBe(`Cloud save: ${label}. Signed in as reader@example.com`);
    });

    /** Signed in with a fake engine; returns a function that emits an engine status. */
    async function signedInWithEngine() {
        setConfig('https://example.supabase.co', 'key');
        getSupabaseClient.mockResolvedValue(fakeSupabase(SIGNED_IN));
        fakeEngine();
        await initializeCloudAuth();
        return (detail) => window.dispatchEvent(new CustomEvent('tos:syncStatus', { detail }));
    }

    test.each([
        ['synced', 0, 'signed-in', 'Synced'],
        ['saving', 1, 'saving', 'Saving…'],
        ['offline', 2, 'offline', 'Offline · 2'],
        ['reloading', 0, 'reloading', 'Updated · reloading'],
        ['error', 1, 'error', 'Sync error'],
    ])('engine %s (%i waiting) shows %s', async (engineState, waiting, pillState, label) => {
        const emit = await signedInWithEngine();
        emit({ state: engineState, waiting });
        expect(pill().dataset.state).toBe(pillState);
        expect(pillLabel()).toBe(label);
    });

    test('pill_never_synced_with_waiting_changes', async () => {
        const emit = await signedInWithEngine();
        emit({ state: 'synced', waiting: 3 });
        expect(pillLabel()).not.toBe('Synced');
        expect(pill().dataset.state).toBe('saving');
    });

    test('a clash hint stays while the page reloads', async () => {
        const emit = await signedInWithEngine();
        window.dispatchEvent(new CustomEvent('tos:syncNotice', { detail: { kind: 'collision', backupId: 4 } }));
        emit({ state: 'reloading', waiting: 0 });
        expect(hint()).toMatch(/clashed/);
    });

    test('blocked_maps_to_action_needed', async () => {
        const emit = await signedInWithEngine();
        emit({ state: 'blocked', waiting: 0 });
        expect(pill().dataset.state).toBe('action-needed');
        expect(pillLabel()).toBe('Action needed');
        expect(hint()).toMatch(/Reload/);
    });

    test('a manual sync shows Saving… while it runs', async () => {
        setConfig('https://example.supabase.co', 'key');
        getSupabaseClient.mockResolvedValue(fakeSupabase(SIGNED_IN));
        const engine = fakeEngine();
        await initializeCloudAuth();
        let finish;
        engine.syncNow.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
        document.getElementById('auth-sync-now').click();
        await flush();
        expect(pillLabel()).toBe('Saving…');
        finish({ state: 'synced', waiting: 0 });
        await flush();
        expect(pillLabel()).toBe('Synced');
    });
});
