const { test, expect, waitForAppReady } = require('./fixtures');
const { inDatabase } = require('./helpers/database');
const { PLAIN_LOOK } = require('../helpers/plainLook');

/**
 * Buying decorations against a real IndexedDB, which jsdom does not have: the check and the
 * payment are one transaction, across tabs. There is no shop screen here, so the tabs buy
 * through the site's own StateAdapter.
 */
const SHEET = 'character-sheet.html';
const BLUE = 'walls-midnight-blue'; // 60 points each
const PLUM = 'walls-plum';
const NAVY = 'booth-navy'; // 50, and needs the nook
/** Enough for wallpaper, but not for leather. */
const REPAIRS = ['restore-grand-entrance', 'repair-front-desk', 'restore-main-catalog'];

const sprint = (id, points) => ({
    id, startedAt: '2026-12-27T18:00:00.000Z', plannedMinutes: 60, minutes: 60,
    finished: true, points, atmospheres: [], bookId: null, bookTitle: null
});

/** A version 24 save, seeded once per context: neither a reload nor a second tab seeds again. */
async function seed(page, points) {
    await page.context().addInitScript(({ sprints, repairs }) => {
        if (localStorage.getItem('purchase-spec-seeded')) return;
        localStorage.setItem('purchase-spec-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '24');
        localStorage.setItem('readingSprints', JSON.stringify(sprints));
        localStorage.setItem('completedRestorationProjects', JSON.stringify(repairs));
        localStorage.setItem('roomDecor', JSON.stringify({ theme: 'light', shownRepairs: repairs }));
        localStorage.setItem('bookTidy', JSON.stringify({
            status: 'done', postponedAt: null, completedAt: '2026-12-01T00:00:00.000Z', removedBooks: {}
        }));
    }, { sprints: [sprint('s1', points)], repairs: REPAIRS });
}

async function open(page) {
    await page.goto(`${SHEET}#today`);
    await waitForAppReady(page);
}

const buy = (page, itemId) => page.evaluate(async (id) => {
    const { StateAdapter } = await import('/assets/js/character-sheet/stateAdapter.js');
    const { characterState } = await import('/assets/js/character-sheet/state.js');
    return new StateAdapter(characterState).buyDecoration(id);
}, itemId);

const balance = (page) => page.evaluate(async () => {
    const { StateAdapter } = await import('/assets/js/character-sheet/stateAdapter.js');
    const { characterState } = await import('/assets/js/character-sheet/state.js');
    return new StateAdapter(characterState).getPointBalance();
});

/**
 * Both tabs buy at once, `rounds` times over. Each round starts from a fresh save that both tabs
 * show, and both start on one message. Gives, per round, what each tab was told and what is stored.
 */
async function race(tabs, itemIds, { points, rounds }) {
    const results = [];
    const prepare = (tab, itemId) => tab.evaluate(async (id) => {
        const { StateAdapter } = await import('/assets/js/character-sheet/stateAdapter.js');
        const { characterState } = await import('/assets/js/character-sheet/state.js');
        const adapter = new StateAdapter(characterState);
        await adapter.reloadSprintData();
        const channel = new BroadcastChannel('purchase-spec');
        window.buying = new Promise((resolve) => {
            channel.onmessage = () => { channel.close(); resolve(adapter.buyDecoration(id)); };
        });
    }, itemId);
    for (let round = 0; round < rounds; round += 1) {
        await tabs[0].evaluate(async (sprints) => {
            const { updateStateKeys } = await import('/assets/js/character-sheet/persistence.js');
            await updateStateKeys({ readingSprints: [], roomPurchases: [] }, () => ({ readingSprints: sprints, roomPurchases: [] }));
        }, [sprint(`round-${round}`, points)]);
        await Promise.all(tabs.map((tab, i) => prepare(tab, itemIds[i])));
        await tabs[0].evaluate(() => {
            const channel = new BroadcastChannel('purchase-spec');
            channel.postMessage('go');
            channel.close();
        });
        const told = await Promise.all(tabs.map((tab) => tab.evaluate(() => window.buying)));
        results.push({ told, stored: await inDatabase(tabs[0], 'roomPurchases') });
    }
    return results;
}

test('two tabs spending the same 60 points at once: always exactly one purchase', async ({ page, context }) => {
    await seed(page, 60);
    const other = await context.newPage();
    await open(page);
    await open(other);
    for (const { told, stored } of await race([page, other], [BLUE, PLUM], { points: 60, rounds: 20 })) {
        expect(stored).toHaveLength(1);
        const winner = stored[0].id === BLUE ? 0 : 1;
        expect(told[winner]).toEqual({ ok: true, bought: true });
        expect(told[1 - winner]).toEqual({ ok: false, reason: 'short' });
    }
    expect(await balance(page)).toBe(0);
    expect(await balance(other)).toBe(0);
});

test('two tabs buying the same item at once pay for it once', async ({ page, context }) => {
    await seed(page, 120);
    const other = await context.newPage();
    await open(page);
    await open(other);
    for (const { told, stored } of await race([page, other], [BLUE, BLUE], { points: 120, rounds: 10 })) {
        expect(stored).toEqual([{ id: BLUE, price: 60, boughtAt: expect.any(String) }]);
        expect(told.map(({ ok }) => ok)).toEqual([true, true]);
        expect(told.filter(({ bought }) => bought)).toHaveLength(1);
    }
    expect(await balance(page)).toBe(60);
    expect(await balance(other)).toBe(60);
});

test('a tab opened before a purchase keeps it when it saves the sheet', async ({ page, context }) => {
    await seed(page, 60);
    const old = await context.newPage();
    await open(old);
    await open(page);
    expect(await buy(page, BLUE)).toEqual({ ok: true, bought: true });

    await old.evaluate(() => {
        window.savedKeys = [];
        window.addEventListener('tos:localStateChanged', (event) => window.savedKeys.push(event.detail.key));
        // Not requestSubmit(): a required field in the closed book drawer makes the browser block it.
        document.getElementById('character-sheet').dispatchEvent(new Event('submit', { cancelable: true }));
    });
    await expect(old.locator('#save-indicator')).not.toHaveClass(/hidden/); // shown once the save is done
    const savedKeys = await old.evaluate(() => window.savedKeys);
    expect(savedKeys).toContain('atmosphericBuffs');
    expect(savedKeys).not.toContain('roomPurchases');
    expect((await inDatabase(old, 'roomPurchases')).map(({ id }) => id)).toEqual([BLUE]);
});

test('a transaction that aborts after the write spends nothing', async ({ page }) => {
    await seed(page, 60);
    await open(page);
    await page.evaluate(() => {
        const { put } = IDBObjectStore.prototype;
        IDBObjectStore.prototype.put = function (value, key) {
            const request = put.call(this, value, key);
            if (key === 'roomPurchases') request.addEventListener('success', () => this.transaction.abort());
            return request;
        };
        window.mendPut = () => { IDBObjectStore.prototype.put = put; };
    });
    expect(await buy(page, BLUE)).toEqual({ ok: false, reason: 'storage' });
    expect(await inDatabase(page, 'roomPurchases')).toBeUndefined();
    expect(await balance(page)).toBe(60);

    await page.evaluate(() => window.mendPut());
    expect(await buy(page, BLUE)).toEqual({ ok: true, bought: true });
    expect(await balance(page)).toBe(0);
});

test('a locked item is refused and stores nothing', async ({ page }) => {
    await seed(page, 90);
    await open(page);
    expect(await buy(page, NAVY)).toEqual({ ok: false, reason: 'locked' });
    expect(await inDatabase(page, 'roomPurchases')).toBeUndefined();
    expect(await balance(page)).toBe(90);
});

test('a version 24 save is stored as version 26 and keeps its sprints, theme and shown repairs', async ({ page }) => {
    await seed(page, 90);
    const expectUpgraded = async () => {
        expect(await page.evaluate(() => localStorage.getItem('tomeOfSecrets_schemaVersion'))).toBe('26');
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem('roomDecor')))).toEqual({
            theme: 'light', shownRepairs: REPAIRS,
            inUse: PLAIN_LOOK, skinTone: 'brown', placed: {}
        });
        expect(await balance(page)).toBe(90);
    };
    await open(page);
    await expectUpgraded();
    await page.reload();
    await waitForAppReady(page);
    await expectUpgraded();

    // A purchase is there after a reload too.
    expect(await buy(page, BLUE)).toEqual({ ok: true, bought: true });
    await page.reload();
    await waitForAppReady(page);
    expect(await balance(page)).toBe(30);
    expect((await inDatabase(page, 'roomPurchases')).map(({ id }) => id)).toEqual([BLUE]);
});
