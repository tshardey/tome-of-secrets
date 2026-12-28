const { test, expect, waitForAppReady } = require('./fixtures');

/**
 * Schema v24 (reading sprints) against a real IndexedDB, which jsdom does not have: the upgrade
 * of a version 23 save, and updateStateKeys as one transaction across keys and tabs.
 */
const SHEET = 'character-sheet.html';
const HEARTH = 'the-cozy-hearth';
const CANDLES = 'the-candlight-study';

const sprint = (id) => ({
    id, startedAt: '2026-12-27T18:00:00.000Z', plannedMinutes: 25, minutes: 25,
    finished: true, points: 30, atmospheres: [HEARTH], bookId: null, bookTitle: null
});

/** A version 23 save, seeded once per context: neither a reload nor a second tab seeds again. */
async function seed(page) {
    await page.context().addInitScript(({ hearth, candles }) => {
        if (localStorage.getItem('sprint-spec-seeded')) return;
        localStorage.setItem('sprint-spec-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '23');
        localStorage.setItem('atmosphericBuffs', JSON.stringify({
            [hearth]: { daysUsed: 4, isActive: true },
            [candles]: { daysUsed: 2, isActive: false }
        }));
        localStorage.setItem('bookTidy', JSON.stringify({
            status: 'done', postponedAt: null, completedAt: '2026-12-01T00:00:00.000Z', removedBooks: {}
        }));
    }, { hearth: HEARTH, candles: CANDLES });
}

async function open(page) {
    await page.goto(`${SHEET}#today`);
    await waitForAppReady(page);
}

/** What IndexedDB itself holds for a key (undefined when nothing), not what the app has in memory. */
const inDatabase = (page, key) => page.evaluate((name) => new Promise((resolve, reject) => {
    const request = indexedDB.open('tomeOfSecrets', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
        const db = request.result;
        const get = db.transaction('state').objectStore('state').get(name);
        get.onsuccess = () => { db.close(); resolve(get.result); };
        get.onerror = () => reject(get.error);
    };
}), key);

/** Store the sprints given, through the site's own updateStateKeys. */
const storeSprints = (page, sprints) => page.evaluate(async (list) => {
    const { updateStateKeys } = await import('/assets/js/character-sheet/persistence.js');
    return updateStateKeys({ readingSprints: [] }, () => ({ readingSprints: list }));
}, sprints);

test.beforeEach(({ page }) => seed(page));

test('a version 23 save is stored as version 24 and keeps its days and Active flags', async ({ page }) => {
    await open(page);
    const upgraded = {
        [HEARTH]: { daysUsed: 4, isActive: true, loggedOn: [] },
        [CANDLES]: { daysUsed: 2, isActive: false, loggedOn: [] }
    };
    const version = () => page.evaluate(() => localStorage.getItem('tomeOfSecrets_schemaVersion'));
    expect(await version()).toBe('24');
    expect(await inDatabase(page, 'atmosphericBuffs')).toEqual(upgraded);

    await page.reload();
    await waitForAppReady(page);
    expect(await version()).toBe('24');
    expect(await inDatabase(page, 'atmosphericBuffs')).toEqual(upgraded);
    const row = page.locator(`#today-atmosphere .atmo-row[data-atmo-row="${HEARTH}"]`);
    await expect(row.locator('.stepper__value')).toHaveText('4');
    await expect(row.locator('.atmo-row__toggle')).toHaveAttribute('aria-pressed', 'true');
});

test('two tabs adding 20 entries each at the same time lose none', async ({ page, context }) => {
    const other = await context.newPage();
    await open(page);
    await open(other);

    // Both tabs start on one message, so their writes overlap.
    const add = (tab, name) => tab.evaluate(async ({ name, template }) => {
        const { updateStateKeys } = await import('/assets/js/character-sheet/persistence.js');
        const channel = new BroadcastChannel('sprint-spec');
        window.ready = true;
        await new Promise((resolve) => { channel.onmessage = resolve; });
        const results = await Promise.all(Array.from({ length: 20 }, (_, i) => updateStateKeys(
            { readingSprints: [] },
            ({ readingSprints }) => ({ readingSprints: [...readingSprints, { ...template, id: `${name}${i}` }] })
        )));
        return results.every((result) => result.ok);
    }, { name, template: sprint('') });
    const adding = [add(page, 'a'), add(other, 'b')];
    for (const tab of [page, other]) await tab.waitForFunction(() => window.ready);
    // A page does not get its own messages from the channel object that sent them; this is a third one.
    await page.evaluate(() => new BroadcastChannel('sprint-spec').postMessage('go'));
    expect(await Promise.all(adding)).toEqual([true, true]);

    const ids = (await inDatabase(page, 'readingSprints')).map(({ id }) => id).sort();
    const expected = ['a', 'b'].flatMap((name) => Array.from({ length: 20 }, (_, i) => `${name}${i}`)).sort();
    expect(ids).toEqual(expected);
});

test('several keys change together, and a leftover localStorage copy goes', async ({ page }) => {
    await open(page);
    const result = await page.evaluate(async ({ entry, hearth }) => {
        const { updateStateKeys } = await import('/assets/js/character-sheet/persistence.js');
        localStorage.setItem('readingSprints', JSON.stringify([{ ...entry, id: 'old' }]));
        const keys = [];
        window.addEventListener('tos:localStateChanged', (event) => keys.push(event.detail));
        const { ok, values } = await updateStateKeys({ atmosphericBuffs: {}, readingSprints: [] }, (stored) => ({
            atmosphericBuffs: { ...stored.atmosphericBuffs, [hearth]: { ...stored.atmosphericBuffs[hearth], daysUsed: 5 } },
            readingSprints: [...stored.readingSprints, entry]
        }));
        return { ok, values, keys, leftover: localStorage.getItem('readingSprints') };
    }, { entry: sprint('new'), hearth: HEARTH });

    expect(result.ok).toBe(true);
    expect(result.leftover).toBeNull();
    expect(result.keys).toEqual([
        { source: 'indexedDB', key: 'atmosphericBuffs' }, { source: 'indexedDB', key: 'readingSprints' }
    ]);
    // The older copy was read, since the database had none.
    expect(result.values.readingSprints.map(({ id }) => id)).toEqual(['old', 'new']);
    expect(await inDatabase(page, 'readingSprints')).toEqual(result.values.readingSprints);
    expect(await inDatabase(page, 'atmosphericBuffs')).toEqual(result.values.atmosphericBuffs);
    expect(result.values.atmosphericBuffs[HEARTH].daysUsed).toBe(5);
});

for (const [name, fault] of [['throws', 'throw'], ['gives a value that cannot be stored', 'unstorable']]) {
    test(`an update that ${name} leaves both keys as they were`, async ({ page }) => {
        await open(page);
        await storeSprints(page, [sprint('s1')]);
        const buffs = await inDatabase(page, 'atmosphericBuffs');

        const result = await page.evaluate(async (kind) => {
            const { updateStateKeys } = await import('/assets/js/character-sheet/persistence.js');
            const announced = [];
            window.addEventListener('tos:localStateChanged', (event) => announced.push(event.detail.key));
            const outcome = await updateStateKeys({ atmosphericBuffs: {}, readingSprints: [] }, () => {
                if (kind === 'throw') throw new Error('no');
                // The first key is written before the second fails: the abort must undo it.
                return { atmosphericBuffs: {}, readingSprints: () => {} };
            });
            return { outcome, announced };
        }, fault);

        expect(result).toEqual({ outcome: { ok: false, values: null }, announced: [] });
        expect(await inDatabase(page, 'atmosphericBuffs')).toEqual(buffs);
        expect(await inDatabase(page, 'readingSprints')).toEqual([sprint('s1')]);
    });
}

test('a tab opened before a sprint was stored keeps it when it saves the sheet', async ({ page, context }) => {
    const old = await context.newPage();
    await open(old);
    await open(page);
    expect((await storeSprints(page, [sprint('s1')])).ok).toBe(true);

    await old.evaluate(() => {
        window.savedKeys = [];
        window.addEventListener('tos:localStateChanged', (event) => window.savedKeys.push(event.detail.key));
        // Not requestSubmit(): a required field in the closed book drawer makes the browser block it.
        document.getElementById('character-sheet').dispatchEvent(new Event('submit', { cancelable: true }));
    });
    // Shown once the whole save is done.
    await expect(old.locator('#save-indicator')).not.toHaveClass(/hidden/);
    const savedKeys = await old.evaluate(() => window.savedKeys);
    expect(savedKeys).toContain('atmosphericBuffs');
    expect(savedKeys).not.toContain('readingSprints');
    expect(await inDatabase(old, 'readingSprints')).toEqual([sprint('s1')]);
});

test('a page that is still loading keeps a sprint another tab stores meanwhile', async ({ page }) => {
    await open(page);
    // On the next load, a sprint lands in the database between this page's read and its write-back.
    await page.addInitScript((entry) => {
        const { put } = IDBObjectStore.prototype;
        IDBObjectStore.prototype.put = function (value, key) {
            if (key === 'books' && !window.sprintLanded) {
                window.sprintLanded = true;
                put.call(this, [entry], 'readingSprints');
            }
            return put.call(this, value, key);
        };
    }, sprint('s1'));
    await page.reload();
    await waitForAppReady(page);

    expect(await page.evaluate(() => window.sprintLanded)).toBe(true);
    expect(await inDatabase(page, 'readingSprints')).toEqual([sprint('s1')]);
    const inMemory = await page.evaluate(async () => {
        const { characterState } = await import('/assets/js/character-sheet/state.js');
        return characterState.readingSprints;
    });
    expect(inMemory).toEqual([sprint('s1')]);
});

test('a transaction that aborts after its writes gives ok: false and announces nothing', async ({ page }) => {
    await open(page);
    const buffs = await inDatabase(page, 'atmosphericBuffs');
    const result = await page.evaluate(async (entry) => {
        const { updateStateKeys } = await import('/assets/js/character-sheet/persistence.js');
        const announced = [];
        window.addEventListener('tos:localStateChanged', (event) => announced.push(event.detail.key));
        // Both writes succeed, then the transaction fails to commit (as when the disk is full).
        const { put } = IDBObjectStore.prototype;
        IDBObjectStore.prototype.put = function (value, key) {
            const request = put.call(this, value, key);
            if (key === 'readingSprints') request.addEventListener('success', () => this.transaction.abort());
            return request;
        };
        const outcome = await updateStateKeys({ atmosphericBuffs: {}, readingSprints: [] },
            () => ({ atmosphericBuffs: {}, readingSprints: [entry] }));
        IDBObjectStore.prototype.put = put;
        return { outcome, announced };
    }, sprint('s1'));

    expect(result).toEqual({ outcome: { ok: false, values: null }, announced: [] });
    expect(await inDatabase(page, 'atmosphericBuffs')).toEqual(buffs);
    expect(await inDatabase(page, 'readingSprints')).toBeUndefined();
});

for (const waitsFor of ['the database to open', "another tab's transaction"]) {
    test(`a save upgraded while an update waits for ${waitsFor} is left alone`, async ({ page }) => {
        await open(page);
        const outcome = await page.evaluate(async ({ entry, opening }) => {
            // Under another URL this is a second copy of the module, which has yet to open its database.
            const { updateStateKeys } = await import(`/assets/js/character-sheet/persistence.js${opening ? '?second-copy' : ''}`);
            const upgrade = () => localStorage.setItem('tomeOfSecrets_schemaVersion', '99');
            const update = () => updateStateKeys({ readingSprints: [] }, () => ({ readingSprints: [entry] }));
            if (opening) {
                const result = update();
                upgrade();
                return result;
            }
            const db = await new Promise((resolve) => {
                const request = indexedDB.open('tomeOfSecrets', 1);
                request.onsuccess = () => resolve(request.result);
            });
            // A transaction kept busy with reads, so the update's has to queue behind it.
            const store = db.transaction('state', 'readwrite').objectStore('state');
            let release = false;
            const hold = () => { store.get('books').onsuccess = () => { if (!release) hold(); }; };
            hold();
            const result = update();
            await new Promise((resolve) => setTimeout(resolve, 100));
            upgrade();
            release = true;
            return result;
        }, { entry: sprint('s1'), opening: waitsFor === 'the database to open' });

        expect(outcome).toEqual({ ok: false, values: null });
        expect(await inDatabase(page, 'readingSprints')).toBeUndefined();
    });
}
