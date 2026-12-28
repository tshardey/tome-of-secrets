const { test, expect, waitForAppReady } = require('./fixtures');
const { inDatabase } = require('./helpers/database');

/**
 * The reading sprint in a real browser: real reloads, real tabs with real storage events, and a
 * real IndexedDB transaction, none of which jsdom has. There is no screen for it yet, so a sprint
 * is started through the site's own modules; the page's own session (character-sheet.js) then
 * runs and credits it. The clock is Playwright's: one clock for every tab of a test.
 */
const SHEET = 'character-sheet.html';
const HEARTH = 'the-cozy-hearth';
const CANDLES = 'the-candlight-study';
const EVENING = new Date(2026, 11, 26, 20, 0); // the browser runs in the same time zone as the tests
const DAY = '2026-12-26';
const NEXT_DAY = '2026-12-27';

/** A save with two active atmospheres, seeded once per context. */
async function seed(page) {
    await page.context().addInitScript(({ hearth, candles }) => {
        if (localStorage.getItem('sprint-spec-seeded')) return;
        localStorage.setItem('sprint-spec-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '24');
        localStorage.setItem('atmosphericBuffs', JSON.stringify({
            [hearth]: { daysUsed: 4, isActive: true, loggedOn: [] },
            [candles]: { daysUsed: 2, isActive: true, loggedOn: [] }
        }));
        localStorage.setItem('bookTidy', JSON.stringify({
            status: 'done', postponedAt: null, completedAt: '2026-12-01T00:00:00.000Z', removedBooks: {}
        }));
    }, { hearth: HEARTH, candles: CANDLES });
}

async function open(page, section = 'today') {
    await page.goto(`${SHEET}#${section}`);
    await waitForAppReady(page);
}

async function reload(page) {
    await page.reload();
    await waitForAppReady(page);
}

const inMemory = (page, key) => page.evaluate(async (name) => {
    const { characterState } = await import('/assets/js/character-sheet/state.js');
    return characterState[name];
}, key);

/** Start a sprint with the real session code, and let the page's own session take it over. */
const start = (page, atmospheres = [HEARTH]) => page.evaluate(async (chosen) => {
    const { createSprintSession } = await import('/assets/js/services/sprintSession.js');
    const { StateAdapter } = await import('/assets/js/character-sheet/stateAdapter.js');
    const { characterState } = await import('/assets/js/character-sheet/state.js');
    const session = createSprintSession({ stateAdapter: new StateAdapter(characterState), getForcedBuffIds: () => [] });
    const started = session.start({ plannedMinutes: 25, atmospheres: chosen, book: { id: 'b1', title: 'The Star Garden' } });
    session.destroy();
    window.dispatchEvent(new Event('focus')); // a storage event reaches only the other tabs
    return started;
}, atmospheres);

const record = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('runningSprint')));
const expectFinished = (page) => expect.poll(async () => Boolean((await record(page))?.result)).toBe(true);

/** Save the whole sheet, as its submit does, and wait until that is done. */
async function saveSheet(page) {
    await page.evaluate(() => document.getElementById('character-sheet')
        .dispatchEvent(new Event('submit', { cancelable: true })));
    await expect(page.locator('#save-indicator')).not.toHaveClass(/hidden/);
}

const days = (page, buff = HEARTH) =>
    page.locator(`#today-atmosphere .atmo-row[data-atmo-row="${buff}"] .stepper__value`);

test.beforeEach(async ({ page }) => {
    await seed(page);
    await page.clock.install({ time: EVENING });
});

test('a sprint that ends on the open page is stored, and Today shows the day', async ({ page }) => {
    await open(page);
    expect(await start(page)).toEqual({ ok: true });
    await expect(days(page)).toHaveText('4');
    await page.clock.fastForward('25:01');
    await expectFinished(page);

    await expect(days(page)).toHaveText('5');
    expect(await inDatabase(page, 'readingSprints')).toEqual([{
        id: (await record(page)).id, startedAt: expect.stringMatching(/Z$/), plannedMinutes: 25, minutes: 25,
        finished: true, points: 30, atmospheres: [HEARTH], bookId: 'b1', bookTitle: 'The Star Garden'
    }]);
    expect((await inDatabase(page, 'atmosphericBuffs'))[HEARTH]).toEqual({ daysUsed: 5, isActive: true, loggedOn: [DAY] });
    expect((await record(page)).result).toMatchObject({ points: 30, logged: [HEARTH] });

    await page.evaluate(() => { window.location.hash = '#environment'; });
    const row = page.locator(`#atmospheric-buffs-body .atmo-row[data-atmo-row="${HEARTH}"]`);
    await expect(row).toBeVisible();
    await expect(row.locator('.stepper__value')).toHaveText('5');
});

test.describe('where the evening is already tomorrow in UTC', () => {
    test.use({ timezoneId: 'America/Denver' });

    test("the day logged is the player's own", async ({ page }) => {
        await page.clock.setSystemTime(new Date('2026-12-27T03:00:00Z')); // 20:00 on December 26 in Denver
        await open(page);
        expect(await page.evaluate(() => [new Date().getDate(), new Date().getUTCDate()])).toEqual([26, 27]);
        await start(page);
        expect((await record(page)).date).toBe('2026-12-26');
        await page.clock.fastForward('25:01');
        await expectFinished(page);
        expect((await inDatabase(page, 'atmosphericBuffs'))[HEARTH].loggedOn).toEqual(['2026-12-26']);
    });
});

test('a reload mid-sprint keeps the sprint, and it still ends on time', async ({ page }) => {
    await open(page);
    await start(page);
    const before = await record(page);
    await page.clock.fastForward('10:00');
    await reload(page);
    expect(await record(page)).toEqual(before);
    await page.clock.fastForward('10:00');
    expect((await record(page)).result).toBeNull();
    expect(await inDatabase(page, 'readingSprints')).toBeUndefined();

    await page.clock.fastForward('05:01');
    await expectFinished(page);
    expect(await inDatabase(page, 'readingSprints')).toEqual([expect.objectContaining({ id: before.id, points: 30 })]);
});

test('a sprint that ended while the page was closed is credited on the next visit, for its own day', async ({ page, context }) => {
    await open(page);
    await start(page);
    await page.goto('about:blank');
    await page.clock.fastForward('36:00:00');
    const later = await context.newPage();
    await page.close();
    await open(later);
    expect(await later.evaluate(() => new Date().getDate())).toBe(28);
    await expectFinished(later);
    await expect(days(later)).toHaveText('5');
    expect(await inDatabase(later, 'readingSprints')).toEqual([expect.objectContaining({ minutes: 25, finished: true, points: 30 })]);
    expect((await inDatabase(later, 'atmosphericBuffs'))[HEARTH].loggedOn).toEqual([DAY]);
});

test('two tabs when it ends: one sprint, one day, and neither tab saves over it', async ({ page, context }) => {
    const other = await context.newPage();
    await open(page);
    await open(other);
    await start(page);
    await page.clock.fastForward('25:01'); // both tabs
    await expectFinished(page);

    for (const tab of [page, other]) {
        await expect(days(tab)).toHaveText('5');
        await expect.poll(async () => (await inMemory(tab, 'readingSprints')).length).toBe(1);
    }
    for (const tab of [page, other]) {
        await saveSheet(tab);
        expect(await inDatabase(tab, 'readingSprints')).toHaveLength(1);
        expect((await inDatabase(tab, 'atmosphericBuffs'))[HEARTH]).toEqual({ daysUsed: 5, isActive: true, loggedOn: [DAY] });
    }
});

test('a tab that did not credit the sprint hears of it and keeps it when it saves', async ({ page, context }) => {
    const old = await context.newPage();
    await open(old);
    await open(page);
    // Ended and credited in one tab, before the other has even looked at its clock.
    await page.evaluate(async (hearth) => {
        const { StateAdapter } = await import('/assets/js/character-sheet/stateAdapter.js');
        const { characterState } = await import('/assets/js/character-sheet/state.js');
        const sprint = {
            id: 's1', startedAt: new Date().toISOString(), plannedMinutes: 25, minutes: 10, finished: false,
            points: 10, atmospheres: [hearth], bookId: null, bookTitle: null
        };
        const { credited: _c, ok: _o, ...lists } = await new StateAdapter(characterState)
            .creditSprint(sprint, { date: '2026-12-26', forcedBuffIds: [] });
        localStorage.setItem('runningSprint', JSON.stringify({
            ...sprint, date: '2026-12-26', endedAt: sprint.startedAt, result: { minutes: 10, finished: false, points: 10, ...lists }
        }));
    }, HEARTH);

    await expect(days(old)).toHaveText('5');
    await saveSheet(old);
    expect(await inDatabase(old, 'readingSprints')).toEqual([expect.objectContaining({ id: 's1' })]);
    expect((await inDatabase(old, 'atmosphericBuffs'))[HEARTH]).toEqual({ daysUsed: 5, isActive: true, loggedOn: [DAY] });
});

test('three reloads, each between the save and the note of its result: still one sprint', async ({ page }) => {
    // The page reloads from inside the write that would store the result: the sprint is in the
    // database by then, and the result is not in localStorage.
    await page.addInitScript(() => {
        const { setItem } = Storage.prototype;
        Storage.prototype.setItem = function (key, value) {
            const cuts = Number(sessionStorage.getItem('cuts'));
            if (this === localStorage && key === 'runningSprint' && JSON.parse(value).result && cuts < 3) {
                setItem.call(sessionStorage, 'cuts', String(cuts + 1));
                window.location.reload();
                return;
            }
            setItem.call(this, key, value);
        };
    });
    await open(page);
    await start(page);
    await page.clock.fastForward('25:01');
    await page.waitForFunction(() => sessionStorage.getItem('cuts') === '3'
        && JSON.parse(localStorage.getItem('runningSprint')).result);
    await waitForAppReady(page);
    expect((await record(page)).result).toMatchObject({ minutes: 25, points: 30, logged: null });
    expect(await inDatabase(page, 'readingSprints')).toHaveLength(1);
    expect((await inDatabase(page, 'atmosphericBuffs'))[HEARTH].daysUsed).toBe(5);
    await expect(days(page)).toHaveText('5');
});

test('a finished sprint missing from the database is credited again on the next load', async ({ page }) => {
    await open(page);
    await start(page);
    await page.clock.fastForward('25:01');
    await expectFinished(page);
    const [saved] = await inDatabase(page, 'readingSprints');
    // What a sync clash leaves: the cloud's copy, without this sprint or its day.
    await page.evaluate(async (hearth) => {
        const { updateStateKeys } = await import('/assets/js/character-sheet/persistence.js');
        await updateStateKeys({ atmosphericBuffs: {}, readingSprints: [] }, ({ atmosphericBuffs }) => ({
            atmosphericBuffs: { ...atmosphericBuffs, [hearth]: { daysUsed: 7, isActive: true, loggedOn: [] } },
            readingSprints: []
        }), true);
    }, HEARTH);
    expect(await inDatabase(page, 'readingSprints')).toEqual([]);

    await reload(page);
    await expect(days(page)).toHaveText('8');
    expect(await inDatabase(page, 'readingSprints')).toEqual([saved]);
    expect((await inDatabase(page, 'atmosphericBuffs'))[HEARTH]).toEqual({ daysUsed: 8, isActive: true, loggedOn: [DAY] });
});

test('across midnight the day is the one it started on', async ({ page }) => {
    await open(page);
    await page.clock.fastForward('03:50:00'); // 23:50
    await start(page);
    await page.clock.fastForward('25:01');
    await expectFinished(page);
    expect(await page.evaluate(() => new Date().getDate())).toBe(27);
    expect((await inDatabase(page, 'atmosphericBuffs'))[HEARTH].loggedOn).toEqual([DAY]);

    // so the new day is still free
    await start(page);
    await page.clock.fastForward('25:01');
    await expect(days(page)).toHaveText('6');
    expect((await inDatabase(page, 'atmosphericBuffs'))[HEARTH].loggedOn).toEqual([DAY, NEXT_DAY]);
});

test('End of Month in between: the day lands on the new count, only for a buff still active', async ({ page }) => {
    await open(page);
    await start(page, [HEARTH, CANDLES]);
    await page.evaluate(() => { window.location.hash = '#environment'; });
    await page.locator('[data-tab-panel="environment"] .end-of-month-button').click();
    await expect(page.locator(`#atmospheric-buffs-body .atmo-row[data-atmo-row="${HEARTH}"] .stepper__value`)).toHaveText('0');
    await page.locator(`#atmospheric-buffs-body [data-atmo-toggle="${HEARTH}"]`).click(); // drawn again
    await page.clock.fastForward('25:01');
    await expectFinished(page);

    expect((await record(page)).result).toMatchObject({ points: 30, logged: [HEARTH], inactive: [CANDLES] });
    await expect.poll(() => inDatabase(page, 'atmosphericBuffs')).toMatchObject({
        [HEARTH]: { daysUsed: 1, isActive: true, loggedOn: [DAY] },
        [CANDLES]: { daysUsed: 0, isActive: false, loggedOn: [] }
    });
});

test('＋ on Today, a reload, then a sprint for that buff: the day is not added twice', async ({ page }) => {
    await open(page);
    await page.locator(`#today-atmosphere [data-atmo-key="${HEARTH}"][data-step="1"]`).click();
    await expect(days(page)).toHaveText('5');
    await expect.poll(async () => (await inDatabase(page, 'atmosphericBuffs'))[HEARTH].daysUsed).toBe(5);
    await reload(page);
    await start(page);
    await page.clock.fastForward('25:01');
    await expectFinished(page);
    expect((await record(page)).result).toMatchObject({ points: 30, logged: [], already: [HEARTH] });
    await expect(days(page)).toHaveText('5');
    expect((await inDatabase(page, 'atmosphericBuffs'))[HEARTH]).toEqual({ daysUsed: 5, isActive: true, loggedOn: [DAY] });
});

test('a save that fails keeps the sprint, writes neither key, and is tried again on return', async ({ page }) => {
    await open(page);
    await saveSheet(page); // the days are in the database, so an aborted write has something to undo
    await start(page);
    await page.evaluate(() => {
        const { put } = IDBObjectStore.prototype;
        IDBObjectStore.prototype.put = function (value, key) {
            if (key === 'readingSprints') throw new DOMException('full', 'QuotaExceededError');
            return put.call(this, value, key);
        };
        window.allowWrites = () => { IDBObjectStore.prototype.put = put; };
    });
    const failed = page.waitForEvent('console', (message) => message.text().includes('Failed to update the save'));
    await page.clock.fastForward('25:01');
    await failed;
    expect((await record(page)).result).toBeNull();
    // One transaction: the day was put first, and went with the sprint.
    expect((await inDatabase(page, 'atmosphericBuffs'))[HEARTH].daysUsed).toBe(4);

    await page.evaluate(() => {
        window.allowWrites();
        window.dispatchEvent(new Event('focus'));
    });
    await expectFinished(page);
    expect(await inDatabase(page, 'readingSprints')).toHaveLength(1);
    await expect(days(page)).toHaveText('5');
});

test("Grove Tender's own atmosphere counts though its Active flag is off", async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('characterSheet', JSON.stringify({ keeperBackground: 'groveTender' }));
    });
    await open(page);
    await start(page, ['the-soaking-in-nature']);
    await page.clock.fastForward('25:01');
    await expectFinished(page);
    expect((await record(page)).result).toMatchObject({ logged: ['the-soaking-in-nature'], inactive: [] });
    await expect(days(page, 'the-soaking-in-nature')).toHaveText('1');
});
