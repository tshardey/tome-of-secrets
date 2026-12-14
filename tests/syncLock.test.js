/**
 * @jest-environment jsdom
 */

const SYNC_LOCK_PATH = '../assets/js/services/syncLock.js';
const SUPABASE_CLIENT_PATH = '../assets/js/services/supabaseClient.js';

const USER = '00000000-0000-4000-8000-0000000000a1';

/** One mutex per lock name, shared by every "tab" that holds this object (like the browser's). */
function makeFakeLocks() {
    const tails = new Map();
    const request = jest.fn((name, callback) => {
        const previous = tails.get(name) || Promise.resolve();
        const run = previous.then(() => callback({ name, mode: 'exclusive' }));
        tails.set(name, run.then(() => {}, () => {}));
        return run;
    });
    return { request };
}

function installLocks(locks) {
    Object.defineProperty(window.navigator, 'locks', { value: locks, configurable: true, writable: true });
}

function removeLocks() {
    delete window.navigator.locks;
}

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

/** Load a fresh copy of a module, standing for a separate tab's module registry. */
function loadIsolated(path, setup) {
    let mod;
    jest.isolateModules(() => {
        if (setup) setup();
        mod = require(path);
    });
    return mod;
}

describe('runExclusiveSync', () => {
    afterEach(() => removeLocks());

    it('exports the lock name', () => {
        const { SYNC_LOCK_NAME } = loadIsolated(SYNC_LOCK_PATH);
        expect(SYNC_LOCK_NAME).toBe('tos-cloud-sync');
    });

    describe.each([
        ['the in-tab queue (no navigator.locks)', () => removeLocks()],
        ['navigator.locks', () => installLocks(makeFakeLocks())]
    ])('with %s', (_label, install) => {
        beforeEach(() => install());

        it('runs two calls in order without overlap; isSyncRunning is true only inside', async () => {
            const { runExclusiveSync, isSyncRunning } = loadIsolated(SYNC_LOCK_PATH);
            const events = [];
            const first = deferred();
            expect(isSyncRunning()).toBe(false);

            const a = runExclusiveSync(async () => {
                events.push(['a:start', isSyncRunning()]);
                await first.promise;
                events.push(['a:end', isSyncRunning()]);
                return 'A';
            });
            const b = runExclusiveSync(async () => {
                events.push(['b:start', isSyncRunning()]);
                return 'B';
            });

            await new Promise(r => setTimeout(r, 0));
            expect(events).toEqual([['a:start', true]]);
            first.resolve();
            await expect(a).resolves.toBe('A');
            await expect(b).resolves.toBe('B');
            expect(events).toEqual([['a:start', true], ['a:end', true], ['b:start', true]]);
            expect(isSyncRunning()).toBe(false);
        });

        it('a failing call rejects for its caller and does not block the next', async () => {
            const { runExclusiveSync, isSyncRunning } = loadIsolated(SYNC_LOCK_PATH);
            const failing = runExclusiveSync(async () => { throw new Error('nope'); });
            const next = runExclusiveSync(async () => 'ok');
            await expect(failing).rejects.toThrow('nope');
            await expect(next).resolves.toBe('ok');
            expect(isSyncRunning()).toBe(false);
        });
    });

    it('uses navigator.locks with the lock name when it exists', async () => {
        const locks = makeFakeLocks();
        installLocks(locks);
        const { runExclusiveSync } = loadIsolated(SYNC_LOCK_PATH);
        await runExclusiveSync(async () => {});
        expect(locks.request).toHaveBeenCalledWith('tos-cloud-sync', expect.any(Function));
    });
});

// --- cloudAuth ------------------------------------------------------------------------------

describe('getSupabaseClient', () => {
    it('returns null when Supabase is not configured', async () => {
        document.head.innerHTML = '';
        const { getSupabaseClient } = loadIsolated(SUPABASE_CLIENT_PATH);
        await expect(getSupabaseClient()).resolves.toBeNull();
    });

    it('creates one client per page', async () => {
        document.head.innerHTML = `
            <meta name="supabase-url" content="http://127.0.0.1:54321">
            <meta name="supabase-publishable-key" content="test-key">`;
        const createClient = jest.fn(() => ({ id: Symbol('client') }));
        const { getSupabaseClient } = loadIsolated(SUPABASE_CLIENT_PATH, () => {
            jest.doMock('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/+esm', () => ({ createClient }), { virtual: true });
        });
        const [a, b] = await Promise.all([getSupabaseClient(), getSupabaseClient()]);
        const c = await getSupabaseClient();
        expect(a).toBe(b);
        expect(a).toBe(c);
        expect(createClient).toHaveBeenCalledTimes(1);
        expect(createClient).toHaveBeenCalledWith('http://127.0.0.1:54321', 'test-key');
        jest.dontMock('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/+esm');
        document.head.innerHTML = '';
    });
});
