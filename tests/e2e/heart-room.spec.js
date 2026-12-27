const { test, expect, waitForAppReady } = require('./fixtures');

/**
 * The Heart of the Library room (#heart) in a real browser: playback of finished repairs, missing
 * and slow pictures, starting and finishing a repair, both themes, keyboard and touch. Every test
 * runs on phone (`phone` project) and desktop (`chrome` project) unless it says otherwise.
 *
 * The repository has no room art, so serveArt() answers every picture with one pixel. "Nothing
 * plays" is checked once the room is visible (`.heart-frame[data-theme]`): playback offers Skip in
 * the same step that makes the room visible, so a hidden Skip then means nothing is waiting.
 */

const SHEET = 'character-sheet.html';

const DOORS = 'restore-grand-entrance';
const DESK = 'repair-front-desk';
const NOOKS = 'create-cozy-nooks';
const CATALOG = 'restore-main-catalog';
const CHANDELIER = 'polish-grand-chandelier';
const ALL = [DOORS, DESK, NOOKS, CATALOG, CHANDELIER];
const NAMES = {
    [DOORS]: 'Restore the Grand Entrance',
    [DESK]: 'Repair the Front Desk',
    [NOOKS]: 'Create Cozy Reading Nooks',
    [CATALOG]: 'Restore the Main Card Catalog',
    [CHANDELIER]: 'Polish the Grand Chandelier',
};
const repaired = (...ids) => `Repaired: ${ids.map((id) => NAMES[id]).join(', ')}.`;

/** A 1x1 PNG. */
const PIXEL = Buffer.from([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196,
    137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 104, 72, 112, 248, 15, 0, 4, 164, 2, 32, 247, 69, 76, 118,
    0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

function onlyOn(testInfo, project) {
    test.skip(testInfo.project.name !== project, `${project} layout only`);
}

/**
 * Answer the room's pictures (for a page, or a whole context).
 * `urls` lists what was asked for. Set `fail` to abort every request, or `failOnly` to abort those
 * whose URL contains it; `hold(part)` leaves those whose URL contains `part` unanswered until the
 * function it returns is called.
 */
async function serveArt(target) {
    const art = { urls: [], fail: false, failOnly: null, holds: [] };
    art.hold = (part) => {
        let release;
        const released = new Promise((resolve) => { release = resolve; });
        art.holds.push({ part, released });
        return release;
    };
    await target.route('**/assets/images/heart/v1/**', async (route) => {
        const url = route.request().url();
        art.urls.push(url);
        if (art.fail || (art.failOnly && url.includes(art.failOnly))) return route.abort();
        await Promise.all(art.holds.filter(({ part }) => url.includes(part)).map(({ released }) => released));
        // A held picture can outlive its page.
        return route.fulfill({ contentType: 'image/png', body: PIXEL }).catch(() => {});
    });
    return art;
}

function book(id, title) {
    return {
        id, title, author: 'A. Writer', cover: null, pageCount: 320, status: 'reading', type: 'physical',
        tags: [], dateAdded: '2026-12-01T00:00:00.000Z', dateCompleted: null,
        links: { questIds: [], curriculumPromptIds: [] }
    };
}

/** The front desk's active quest, with the book already linked. */
const DESK_QUEST = {
    id: 'q1', type: '🔨 Restoration Project', prompt: `${NAMES[DESK]}: Read a book by a marginalized or BIPOC author.`,
    book: 'The Star Garden', bookId: 'b1', month: '12', year: '2026', dateAdded: '2026-12-01T00:00:00.000Z',
    rewards: { xp: 0, dollars: 0, blueprints: 0, items: [] }, buffs: [], notes: '', status: 'active',
    restorationData: {
        projectId: DESK, projectName: NAMES[DESK], wingId: '6', wingName: 'The Heart of the Library', cost: 25,
        rewardType: 'passiveItemSlot', rewardSuggestedItems: []
    }
};

/**
 * Seed the save once per context (the flag is in localStorage, so neither a reload nor a second
 * tab seeds again), and keep every message the live region is given in `window.heartSaid`.
 */
async function seed(page, { completed = [], shown = [], theme = 'dark', blueprints = 0, quests = [] } = {}) {
    await page.context().addInitScript((data) => {
        window.heartSaid = [];
        new MutationObserver((changes) => {
            for (const { target, addedNodes } of changes) {
                if (target.dataset?.heart === 'live' && addedNodes.length) window.heartSaid.push(addedNodes[0].textContent);
            }
        }).observe(document, { childList: true, subtree: true });

        if (localStorage.getItem('heart-spec-seeded')) return;
        localStorage.setItem('heart-spec-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '23');
        for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
    }, {
        completedRestorationProjects: completed,
        roomDecor: { theme, shownRepairs: shown },
        dustyBlueprints: blueprints,
        activeAssignments: quests,
        books: { b1: book('b1', 'The Star Garden') },
        bookTidy: { status: 'done', postponedAt: null, completedAt: '2026-12-01T00:00:00.000Z', removedBooks: {} },
    });
}

const panel = (page) => page.locator('[data-tab-panel="heart"]');
const part = (page, name) => panel(page).locator(`[data-heart="${name}"]`);
const frame = (page, theme = 'dark') => panel(page).locator(`.heart-frame[data-theme="${theme}"]`);
const layer = (page, name, theme = 'dark') => panel(page).locator(`.heart-theme[data-theme="${theme}"] img[data-layer="${name}"]`);
const project = (page, id) => panel(page).locator(`.heart-project[data-project-id="${id}"]`);
const row = (page, id) => panel(page).locator(`[data-heart-row="${id}"]`);
const outline = (page, id) => panel(page).locator(`.heart-outline[data-project-id="${id}"]`);
const message = (page) => panel(page).getByText("The room's pictures didn't load. You can still see and start repairs here.");
const receipt = (page) => page.locator('.calculation-receipt');
const questCards = (page, id) => page.locator('#active-assignments-container .quest-card').filter({ hasText: NAMES[id] });

const saved = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const shownRepairs = async (page) => (await saved(page, 'roomDecor')).shownRepairs;
const said = (page) => page.evaluate(() => window.heartSaid);

/** Open the room by URL. Does not wait for its pictures: a held one also holds the load event. */
async function openRoom(page) {
    await page.goto(`${SHEET}#heart`, { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
}

async function reloadRoom(page) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
}

/** The room is visible and has nothing to play. */
async function expectNothingPlays(page, theme = 'dark') {
    await expect(frame(page, theme)).toBeVisible();
    await expect(part(page, 'look')).toBeVisible();
    await expect(part(page, 'skip')).toBeHidden();
    expect(await said(page)).toEqual([]);
}

/** Playback has ended: the camera button is back in Skip's place. */
async function expectPlaybackOver(page, options) {
    await expect(part(page, 'look')).toBeVisible(options);
    await expect(part(page, 'skip')).toBeHidden();
}

/** Resolves on the frame the message appears, while that repair is still fading in. */
async function waitUntilSaid(page, text) {
    await page.waitForFunction((t) => window.heartSaid.includes(t), text, { timeout: 15_000 });
}

/**
 * Starting a repair makes the page ignore pointer clicks for a moment (ui/ignorePointerClicks.js),
 * and a script clicks sooner than a player can. Resolves once a pointer click gets through.
 */
async function waitUntilClicksWork(page) {
    await page.waitForFunction(() => document.body.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
    ), null, { timeout: 5_000 });
}

/** From an open Finished sheet to the reward receipt. */
async function completeFinishedSheet(page) {
    const sheet = page.locator('#finished-sheet');
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Complete' }).click();
    await expect(receipt(page)).toBeVisible();
}

test.describe('Getting there', () => {
    test('Restoration opens the room and Back returns', async ({ page }) => {
        await serveArt(page);
        await seed(page);
        await page.goto(`${SHEET}#restoration`);
        await waitForAppReady(page);
        await page.locator('.library-header a[data-nav-section="heart"]').click();
        await expect(page).toHaveURL(/#heart$/);
        await expectNothingPlays(page);
        await expect(message(page)).toBeHidden();
        await expect(part(page, 'progress')).toHaveText('0 of 5 projects repaired');

        await page.goBack();
        await expect(page).toHaveURL(/#restoration$/);
        await expect(page.locator('[data-tab-panel="restoration"]')).toBeVisible();
        await expect(panel(page)).toBeHidden();
    });
});

test.describe('Playback', () => {
    test('five earned repairs play in order, once ever', async ({ page }) => {
        test.setTimeout(60_000);
        await serveArt(page);
        // Finished in another order than the list's.
        const order = [DESK, DOORS, CATALOG, NOOKS, CHANDELIER];
        await seed(page, { completed: order });
        await openRoom(page);
        await expect(part(page, 'skip')).toBeVisible();
        await expect(part(page, 'look')).toBeHidden();

        await expect(part(page, 'progress')).toHaveText('5 of 5 projects repaired', { timeout: 40_000 });
        await expectPlaybackOver(page, { timeout: 10_000 });
        await expect(layer(page, 'full')).toHaveCSS('opacity', '1');
        expect(await said(page)).toEqual(order.map((id) => repaired(id)));
        expect(await shownRepairs(page)).toEqual(order);
        await expect(panel(page).locator('.heart-pin')).toHaveCount(0);

        await reloadRoom(page);
        await expectNothingPlays(page);
        await expect(part(page, 'progress')).toHaveText('5 of 5 projects repaired');
        await expect(layer(page, 'full')).toHaveCSS('opacity', '1');
    });

    test('Skip shows every repair at once and nothing replays', async ({ page }) => {
        await serveArt(page);
        await seed(page, { completed: ALL });
        await openRoom(page);
        await part(page, 'skip').click();
        await expectPlaybackOver(page);
        await expect(part(page, 'progress')).toHaveText('5 of 5 projects repaired');
        await expect(layer(page, 'full')).toHaveCSS('opacity', '1');
        expect(await said(page)).toEqual([repaired(...ALL)]);
        expect(await shownRepairs(page)).toEqual(ALL);

        await reloadRoom(page);
        await expectNothingPlays(page);
        await expect(part(page, 'progress')).toHaveText('5 of 5 projects repaired');
    });

    test('Skip while the chandelier lights ends its candles at once', async ({ page }) => {
        await serveArt(page);
        await seed(page, { completed: ALL, shown: ALL.filter((id) => id !== CHANDELIER) });
        await openRoom(page);
        await waitUntilSaid(page, repaired(CHANDELIER));
        const opacity = () => layer(page, 'full').evaluate((img) => getComputedStyle(img).opacity);
        expect(await opacity()).toBe('0'); // it waits 4.3 s for the candles
        await part(page, 'skip').click();
        expect(await opacity()).toBe('1'); // read once: no fade, no delay
        await expectPlaybackOver(page);
    });

    test('a reload in the middle of a repair keeps only the ones not yet played', async ({ page }) => {
        await serveArt(page);
        await seed(page, { completed: [DOORS, DESK] });
        await openRoom(page);
        await waitUntilSaid(page, repaired(DOORS));
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForAppReady(page);

        await expect(frame(page)).toBeVisible();
        await expect(project(page, DOORS)).toHaveAttribute('data-state', 'repaired');
        await expect(part(page, 'progress')).toHaveText('2 of 5 projects repaired', { timeout: 10_000 });
        await expectPlaybackOver(page, { timeout: 10_000 });
        expect(await said(page)).toEqual([repaired(DESK)]);
        expect(await shownRepairs(page)).toEqual([DOORS, DESK]);
    });

    test('leaving the room in the middle keeps the rest for the next visit', async ({ page }) => {
        await serveArt(page);
        await seed(page, { completed: [DOORS, DESK] });
        await openRoom(page);
        await waitUntilSaid(page, repaired(DOORS));
        await panel(page).getByRole('link', { name: 'Back to Restoration' }).click();
        await expect(page).toHaveURL(/#restoration$/);
        expect(await shownRepairs(page)).toEqual([DOORS]);

        await page.goBack();
        await expect(part(page, 'skip')).toBeVisible();
        await expect(project(page, DESK)).toHaveAttribute('data-state', 'waiting');
        await expectPlaybackOver(page, { timeout: 15_000 });
        expect(await said(page)).toEqual([repaired(DOORS), repaired(DESK)]);
        expect(await shownRepairs(page)).toEqual([DOORS, DESK]);
    });

    test('with reduced motion every repair appears at once', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await serveArt(page);
        await seed(page, { completed: [DOORS, DESK] });
        await openRoom(page);
        await expect(part(page, 'live')).toHaveText(repaired(DOORS, DESK));
        expect(await said(page)).toEqual([repaired(DOORS, DESK)]);
        await expectPlaybackOver(page);
        await expect(part(page, 'progress')).toHaveText('2 of 5 projects repaired');
        await expect(layer(page, 'desk')).toHaveCSS('opacity', '1');
        expect(await shownRepairs(page)).toEqual([DOORS, DESK]);
    });

    test('a theme change in an old tab does not bring back repairs another tab played', async ({ page, context }) => {
        test.setTimeout(60_000);
        await seed(page, { completed: [DOORS, DESK] });
        // The old tab is in the room with both repairs waiting, held up by one slow picture.
        const oldArt = await serveArt(page);
        const release = oldArt.hold('dark-rundown');
        await openRoom(page);
        await expect(project(page, DESK)).toHaveAttribute('data-state', 'waiting');

        const other = await context.newPage();
        await serveArt(other);
        await openRoom(other);
        await part(other, 'skip').click();
        await expect(part(other, 'progress')).toHaveText('2 of 5 projects repaired');

        await part(page, 'theme').click();
        await expect(part(page, 'theme')).toHaveText('Dark theme');
        expect(await saved(page, 'roomDecor')).toEqual({ theme: 'light', shownRepairs: [DOORS, DESK] });
        release();
        await expect(part(page, 'progress')).toHaveText('2 of 5 projects repaired');
        await expectNothingPlays(page, 'light');

        for (const tab of [page, other]) {
            await reloadRoom(tab);
            await expectNothingPlays(tab, 'light');
            await expect(part(tab, 'progress')).toHaveText('2 of 5 projects repaired');
        }
    });
});

test.describe('Without pictures', () => {
    test('says so, plays nothing, still starts a repair, and plays once the pictures work', async ({ page }) => {
        test.setTimeout(60_000);
        const art = await serveArt(page);
        art.fail = true;
        await seed(page, { completed: [DOORS, NOOKS], blueprints: 50 });
        await openRoom(page);
        await expect(message(page)).toBeVisible();
        await expect(part(page, 'progress')).toHaveText('2 of 5 projects repaired');
        await expect(project(page, NOOKS)).toHaveAttribute('data-state', 'repaired');
        await expectNothingPlays(page);
        expect(await shownRepairs(page)).toEqual([]);

        await row(page, DESK).click();
        await project(page, DESK).getByRole('button', { name: 'Start this repair' }).click();
        await expect(page).toHaveURL(/#quests$/);
        await expect(questCards(page, DESK)).toHaveCount(1);
        await expect(questCards(page, DESK)).toBeVisible();
        expect(await shownRepairs(page)).toEqual([]);

        art.fail = false;
        await page.reload(); // from #quests, openRoom() only changes the hash
        await openRoom(page);
        await expect(part(page, 'skip')).toBeVisible();
        await expect(message(page)).toBeHidden();
        await expectPlaybackOver(page, { timeout: 15_000 });
        expect(await said(page)).toEqual([repaired(DOORS), repaired(NOOKS)]);
        expect(await shownRepairs(page)).toEqual([DOORS, NOOKS]);
    });

    test('a repair whose own picture is missing is kept for a visit that has it', async ({ page }) => {
        test.setTimeout(60_000);
        const art = await serveArt(page);
        art.failOnly = '/dark-desk.webp';
        await seed(page, { completed: [DOORS, DESK, CATALOG] });
        await openRoom(page);
        await expect(part(page, 'progress')).toHaveText('3 of 5 projects repaired', { timeout: 20_000 });
        await expectPlaybackOver(page, { timeout: 10_000 });
        await expect(message(page)).toBeVisible();
        expect(await said(page)).toEqual([repaired(DOORS), repaired(CATALOG)]);
        expect(await shownRepairs(page)).toEqual([DOORS, CATALOG]);

        art.failOnly = null;
        await reloadRoom(page);
        await expect(part(page, 'skip')).toBeVisible();
        await expectPlaybackOver(page, { timeout: 15_000 });
        await expect(message(page)).toBeHidden();
        await expect(layer(page, 'desk')).toHaveCSS('opacity', '1');
        expect(await said(page)).toEqual([repaired(DESK)]);
        expect(await shownRepairs(page)).toEqual([DOORS, CATALOG, DESK]);

        await reloadRoom(page);
        await expectNothingPlays(page);
    });

    test('a picture that never answers counts as missing after 8 seconds', async ({ page }) => {
        test.setTimeout(60_000);
        const art = await serveArt(page);
        const release = art.hold('dark-rundown');
        await seed(page, { completed: [DOORS] });
        const asked = page.waitForRequest(/\/dark-rundown/).then(() => Date.now());
        await openRoom(page);
        // Still waiting 6 s after the request (nothing happens until then), given up by 12 s.
        await page.waitForTimeout(Math.max(0, 6000 - (Date.now() - await asked)));
        await expect(message(page)).toBeHidden();
        await expect(message(page)).toBeVisible({ timeout: 6_000 });
        await expectNothingPlays(page);
        expect(await shownRepairs(page)).toEqual([]);

        // It still appears if it does arrive.
        release();
        await expect(message(page)).toBeHidden();
        await expect(layer(page, 'rundown')).toBeVisible();
    });
});

test.describe('Repairs are quests', () => {
    test('a repair started here, finished with a book on Quests, plays once', async ({ page }) => {
        test.setTimeout(60_000);
        await serveArt(page);
        await seed(page, { blueprints: 60 });
        await openRoom(page);
        await expect(project(page, DESK)).toHaveAttribute('data-state', 'ready');
        await row(page, DESK).click();
        await expect(row(page, DESK)).toHaveAttribute('aria-expanded', 'true');
        await panel(page).locator(`[data-heart-start="${DESK}"]`).click();
        await expect(page).toHaveURL(/#quests$/);
        const card = questCards(page, DESK);
        await expect(card).toHaveCount(1);
        expect(await saved(page, 'dustyBlueprints')).toBe(60); // spent on completion, not here

        // Link the book in the quest's edit drawer.
        await waitUntilClicksWork(page);
        await card.locator('.edit-quest-btn').click();
        const drawer = page.locator('#quest-edit-drawer');
        await drawer.locator('.book-selector-trigger').click();
        await drawer.locator('.book-selector-option').filter({ hasText: 'The Star Garden' }).click();
        await drawer.getByRole('button', { name: 'Save Changes' }).click();
        await expect(drawer).toBeHidden();

        await card.locator('.finish-quest-btn').click();
        await completeFinishedSheet(page);
        await page.getByRole('button', { name: 'Close reward breakdown' }).click();
        await expect(card).toHaveCount(0);
        await expect.poll(() => saved(page, 'dustyBlueprints')).toBe(35);
        expect(await shownRepairs(page)).toEqual([]);

        await openRoom(page);
        await expect(part(page, 'skip')).toBeVisible();
        await expect(project(page, DESK)).toHaveAttribute('data-state', 'repaired', { timeout: 10_000 });
        await expectPlaybackOver(page, { timeout: 10_000 });
        await expect(layer(page, 'desk')).toHaveCSS('opacity', '1');
        expect(await said(page)).toEqual([repaired(DESK)]);
        expect(await saved(page, 'dustyBlueprints')).toBe(35);

        await reloadRoom(page);
        await expectNothingPlays(page);
        await expect(part(page, 'progress')).toHaveText('1 of 5 projects repaired');
    });

    test('a repair finished from ＋ without leaving waits for the receipt, then plays once', async ({ page }) => {
        await serveArt(page);
        await seed(page, { blueprints: 60, quests: [DESK_QUEST] });
        await openRoom(page);
        await expectNothingPlays(page);
        await expect(project(page, DESK)).toHaveAttribute('data-state', 'in-progress');

        await page.locator('[data-sheet-open="plus-sheet"]:visible').click();
        await page.locator('#plus-sheet').getByRole('link', { name: /I finished a book/ }).click();
        await completeFinishedSheet(page);
        await expect(project(page, DESK)).toHaveAttribute('data-state', 'waiting');
        // Nothing to wait for: the point is that time passes and the repair, due after 1 s, holds.
        // A slow host can only make this pass when it should fail, never the reverse.
        await page.waitForTimeout(1500);
        await expect(receipt(page)).toBeVisible();
        await expect(part(page, 'skip')).toBeHidden();
        await expect(project(page, DESK)).toHaveAttribute('data-state', 'waiting');
        expect(await said(page)).toEqual([]);
        expect(await shownRepairs(page)).toEqual([]);

        await page.getByRole('button', { name: 'Close reward breakdown' }).click();
        await expect(part(page, 'skip')).toBeVisible();
        await expectPlaybackOver(page, { timeout: 10_000 });
        await expect(page).toHaveURL(/#heart$/);
        await expect(part(page, 'progress')).toHaveText('1 of 5 projects repaired');
        expect(await said(page)).toEqual([repaired(DESK)]);
        expect(await shownRepairs(page)).toEqual([DESK]);
        await expect.poll(() => saved(page, 'dustyBlueprints')).toBe(35);
    });

    // Proves the click guard on the phone. On desktop it is a smoke check: nothing from the new quest
    // sits under the button there.
    test('a double tap on Start adds one quest', async ({ page }) => {
        await serveArt(page);
        await seed(page, { blueprints: 60 });
        await openRoom(page);
        await row(page, DESK).click();
        await panel(page).locator(`[data-heart-start="${DESK}"]`).dblclick();
        await expect(page).toHaveURL(/#quests$/);
        await expect(questCards(page, DESK)).toHaveCount(1);
        await expect(questCards(page, DESK).locator('button:focus')).toHaveCount(0); // or Enter would press it
        await page.reload();
        await waitForAppReady(page);
        await expect(questCards(page, DESK)).toHaveCount(1);
    });

    test('a repair started from the wing panel is in progress here, with no second Start', async ({ page }) => {
        await serveArt(page);
        await seed(page, { blueprints: 60 });
        // The room is drawn first, so it has a Start button to replace.
        await openRoom(page);
        await row(page, DESK).click();
        await expect(panel(page).locator(`[data-heart-start="${DESK}"]`)).toBeVisible();
        await panel(page).getByRole('link', { name: 'Back to Restoration' }).click();
        await page.locator('.wing-card[data-wing-id="6"]').click();
        await page.locator(`.wing-detail-panel .add-to-quest-tracker-btn[data-project-id="${DESK}"]`).click();
        await expect(page).toHaveURL(/#quests$/);
        await waitUntilClicksWork(page);

        await openRoom(page);
        await expect(project(page, DESK)).toHaveAttribute('data-state', 'in-progress');
        await expect(panel(page).locator(`[data-heart-start="${DESK}"]`)).toHaveCount(0);
        await project(page, DESK).getByRole('link', { name: 'See it in Quests' }).click();
        await expect(page).toHaveURL(/#quests$/);
        await expect(questCards(page, DESK)).toHaveCount(1);
    });
});

test.describe('Themes', () => {
    test('the choice survives a reload, and only its pictures are requested', async ({ page }) => {
        const art = await serveArt(page);
        await seed(page);
        await openRoom(page);
        await expectNothingPlays(page);
        expect(art.urls.filter((url) => url.includes('/dark-rundown'))).not.toEqual([]);
        expect(art.urls.filter((url) => url.includes('/light-'))).toEqual([]);

        await expect(part(page, 'theme')).toHaveText('Light theme');
        await part(page, 'theme').click();
        await expect(frame(page, 'light')).toBeVisible();
        await expect(part(page, 'theme')).toHaveText('Dark theme');

        art.urls.length = 0;
        await reloadRoom(page);
        await expectNothingPlays(page, 'light');
        await expect(part(page, 'theme')).toHaveText('Dark theme');
        expect(art.urls.filter((url) => url.includes('/light-rundown'))).not.toEqual([]);
        expect(art.urls.filter((url) => url.includes('/dark-'))).toEqual([]);
    });

    for (const [first, last] of [['light', 'dark'], ['dark', 'light']]) {
        test(`switched back and forth while loading, settles on light when ${last} loads last`, async ({ page }) => {
            const art = await serveArt(page);
            const release = { dark: art.hold('/dark-'), light: art.hold('/light-') };
            const loaded = (theme) => expect.poll(() => panel(page).locator(`.heart-theme[data-theme="${theme}"] img`)
                .evaluateAll((imgs) => imgs.length > 0 && imgs.every((img) => img.naturalWidth > 0))).toBe(true);
            await seed(page);
            await openRoom(page);
            for (const next of ['Dark theme', 'Light theme', 'Dark theme']) {
                await part(page, 'theme').click();
                await expect(part(page, 'theme')).toHaveText(next); // it names the other theme
            }

            release[first]();
            await loaded(first);
            if (first === 'dark') await expect(frame(page, 'dark')).toHaveCount(0);
            else await expect(frame(page, 'light')).toBeVisible();
            release[last]();
            await loaded(last);

            await expect(frame(page, 'light')).toBeVisible();
            await expect(panel(page).locator('.heart-theme[data-theme="light"]')).toHaveCSS('opacity', '1');
            await expect(panel(page).locator('.heart-theme[data-theme="dark"]')).toHaveCSS('opacity', '0');
            await expect(message(page)).toBeHidden();
            expect((await saved(page, 'roomDecor')).theme).toBe('light');
        });
    }
});

test.describe('Choosing a repair in the picture', () => {
    test('a click or tap on a piece opens its row', async ({ page }, testInfo) => {
        // Still pins: a bobbing one changes the outline's box, which Playwright waits to settle.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await serveArt(page);
        await seed(page, { blueprints: 10 });
        await openRoom(page);
        await expectNothingPlays(page);
        if (testInfo.project.name === 'phone') await outline(page, DESK).tap();
        else await outline(page, DESK).click();
        await expect(row(page, DESK)).toHaveAttribute('aria-expanded', 'true');
        const detail = panel(page).locator(`#heart-project-${DESK}`);
        await expect(detail).toBeInViewport();
        await expect(detail).toContainText('You need 15 more Dusty Blueprints.');
        await expect(panel(page).locator('[data-heart-row][aria-expanded="true"]')).toHaveCount(1);
    });

    test('Tab reaches an outline and Enter opens its row', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'chrome');
        await serveArt(page);
        await seed(page);
        await openRoom(page);
        await expectNothingPlays(page);
        await part(page, 'look').focus();
        await page.keyboard.press('Tab');
        await expect(outline(page, DOORS)).toBeFocused();
        await expect(outline(page, DOORS).locator('polygon')).toHaveCSS('stroke', 'rgb(255, 225, 154)');
        await expect(row(page, DOORS)).toHaveAttribute('aria-expanded', 'false');
        await page.keyboard.press('Enter');
        await expect(row(page, DOORS)).toHaveAttribute('aria-expanded', 'true');
        await expect(panel(page).locator(`#heart-project-${DOORS}`)).toBeVisible();
        await expect(outline(page, DOORS)).toBeFocused();
    });
});

test.describe('On the phone', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'phone'));

    test('the picture stays below the header while the list scrolls', async ({ page }) => {
        // No camera, pin or fade moves anything while positions are measured.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await serveArt(page);
        await seed(page, { blueprints: 60 });
        await openRoom(page);
        await expectNothingPlays(page);
        await row(page, CHANDELIER).click(); // makes the list longer
        const measure = () => page.evaluate(() => {
            const box = (selector) => document.querySelector(selector).getBoundingClientRect();
            return {
                header: box('.site-header').bottom,
                picture: box('.heart-frame').top,
                list: box('.heart-projects').top,
                scrollY: window.scrollY
            };
        });
        await page.evaluate(() => window.scrollTo(0, 0));
        const start = await measure();
        expect(start.picture).toBeGreaterThanOrEqual(start.header);

        const furthest = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
        expect(furthest).toBeGreaterThan(100);
        for (const share of [0.25, 0.5, 0.75, 1]) {
            await page.evaluate((y) => window.scrollTo(0, y), Math.floor(furthest * share));
            const now = await measure();
            expect(now.scrollY).toBeGreaterThan(0);
            expect(now.list).toBeCloseTo(start.list - now.scrollY, 0);
            expect(now.picture, `scrolled ${now.scrollY}px`).toBeGreaterThanOrEqual(now.header);
        }
    });

    test('every control is at least 44px', async ({ page }) => {
        await serveArt(page);
        await seed(page, { completed: [DOORS], blueprints: 60 });
        await openRoom(page);
        const tall = async (locator) => {
            await expect(locator).toBeVisible();
            const { width, height } = await locator.boundingBox();
            expect(Math.min(width, height), String(locator)).toBeGreaterThanOrEqual(44);
        };
        await tall(part(page, 'skip'));
        await part(page, 'skip').click();
        await tall(part(page, 'look'));
        await tall(part(page, 'theme'));
        await tall(panel(page).getByRole('link', { name: 'Back to Restoration' }));
        for (const id of ALL) await tall(row(page, id));
        await row(page, DESK).click();
        await tall(panel(page).locator(`[data-heart-start="${DESK}"]`));
    });
});
