const { test, expect, waitForAppReady } = require('./fixtures');
const { inDatabase } = require('./helpers/database');
const { seed, serveArt } = require('./helpers/heartRoom');

/**
 * A reading sprint in the Heart room, in a real browser: the screens, the picture around them,
 * repairs that wait for it, reloads and tabs, touch and keyboard. sprint-session.spec.js covers
 * the credit itself.
 *
 * The clock is Playwright's, one for every tab of a test. It keeps running between jumps, so a
 * time left is checked to within a few seconds unless the clock is paused.
 */

const SHEET = 'character-sheet.html';
const EVENING = new Date(2026, 11, 26, 20, 0); // the browser runs in the same time zone as the tests
const DAY = '2026-12-26';

const DOORS = 'restore-grand-entrance';
const DESK = 'repair-front-desk';
const NOOKS = 'create-cozy-nooks';

const HEARTH = 'the-cozy-hearth';
const TEA = 'the-herbalists-nook';
const CANDLES = 'the-candlight-study';
const ALL_BUFFS = [CANDLES, TEA, 'the-soundscape-spire', 'the-excavation', HEARTH, 'the-soaking-in-nature',
    'the-wanderers-path', 'head-in-the-clouds'];

const active = (daysUsed = 0) => ({ daysUsed, isActive: true, loggedOn: [] });
const buffs = (...ids) => Object.fromEntries(ids.map((id) => [id, active(4)]));
const CAT = { passiveFamiliarSlots: [{ slotId: 'f1', itemName: 'Tome-Bound Cat' }] };

const panel = (page) => page.locator('[data-tab-panel="heart"]');
const part = (page, name) => panel(page).locator(`[data-heart="${name}"]`);
const sprint = (page, name) => part(page, 'sprint').locator(`[data-sprint="${name}"]`);
const heading = (page) => sprint(page, 'heading');
const lengthButton = (page, minutes) => part(page, 'sprint').locator(`[data-sprint-length="${minutes}"]`);
const buff = (page, id) => part(page, 'sprint').locator(`[data-sprint-atmosphere="${id}"]`);
const lists = (page) => part(page, 'sprint').locator('[data-sprint-list]');
const object = (page, file) => panel(page).locator(`.heart-object[data-object="${file}"]`);
const project = (page, id) => panel(page).locator(`.heart-project[data-project-id="${id}"]`);
const visibleFrame = (page) => panel(page).locator('.heart-frame[data-theme]');
const cameraOf = (page) => panel(page).locator('.heart-cam').evaluate((cam) => cam.style.transform);
const WHOLE_ROOM = 'translate(0%, 0%) scale(1)';

const record = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('runningSprint')));
const shownRepairs = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('roomDecor')).shownRepairs);

async function openRoom(page) {
    await page.goto(`${SHEET}#heart`, { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
}

/** After a change of screen the page ignores pointer clicks for half a second. */
const passClickGuard = (page) => page.clock.runFor(600);

async function press(page, name) {
    await passClickGuard(page);
    await sprint(page, name).click();
}

/** Tap with a finger on the phone, click with a mouse elsewhere, at a point of the screen. */
async function tapAt(page, { x, y }) {
    if (test.info().project.name === 'phone') await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
}

const centerOf = async (locator) => {
    await locator.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await locator.boundingBox();
    return { x: x + width / 2, y: y + height / 2 };
};

async function setUp(page, { extra, time = EVENING, ...save } = {}) {
    const art = await serveArt(page);
    await seed(page, { ...save, extra: { atmosphericBuffs: buffs(HEARTH, TEA), ...extra } });
    await page.clock.install({ time });
    return art;
}

test.describe('From start to finish', () => {
    test('15 minutes, two atmospheres and a book: 20 points, both days and the book', async ({ page }) => {
        await setUp(page, { completed: [NOOKS], shown: [NOOKS], extra: CAT });
        await openRoom(page);
        await expect(heading(page)).toHaveText('Read here');
        await expect(object(page, 'cat-awake')).toHaveCSS('opacity', '1');

        await lengthButton(page, 15).click();
        await buff(page, HEARTH).click();
        await buff(page, TEA).click();
        await sprint(page, 'book').selectOption({ label: 'The Star Garden' });
        // Both are in the room before it starts.
        await expect(object(page, 'fire')).toHaveCSS('opacity', '1');
        await expect(object(page, 'tea')).toHaveCSS('opacity', '1');
        await expect(object(page, 'reader')).toHaveCSS('opacity', '0');

        await sprint(page, 'start').click();
        await expect(sprint(page, 'clock')).toHaveText(/^1[45]:\d\d$/);
        await expect(object(page, 'reader')).toHaveCSS('opacity', '1');
        await expect(object(page, 'cat')).toHaveCSS('opacity', '1');
        await expect(object(page, 'cat-awake')).toHaveCSS('opacity', '0');
        for (const name of ['projects', 'progress', 'theme', 'look', 'skip']) await expect(part(page, name)).toBeHidden();
        await expect(panel(page).getByRole('button')).toHaveCount(1); // End early; no outline either
        expect(await cameraOf(page)).not.toBe(WHOLE_ROOM);

        await page.clock.fastForward('15:01');
        await expect(heading(page)).toHaveText('You read for 15 minutes');
        await expect(sprint(page, 'points')).toHaveText('+20 points');
        await expect(part(page, 'sprint')).toContainText('15 for time, 5 for finishing.');
        await expect(lists(page)).toHaveText(["Logged for today: The Cozy Hearth, The Herbalist's Nook"]);
        await expect(sprint(page, 'book').locator('option:checked')).toHaveText('The Star Garden');
        await expect(sprint(page, 'balance')).toHaveText('20 points saved');
        await expect(object(page, 'cat-awake')).toHaveCSS('opacity', '1');
        expect(await inDatabase(page, 'readingSprints')).toEqual([expect.objectContaining({
            plannedMinutes: 15, minutes: 15, finished: true, points: 20, atmospheres: [HEARTH, TEA], bookId: 'b1', bookTitle: 'The Star Garden'
        })]);
        const saved = await inDatabase(page, 'atmosphericBuffs');
        for (const id of [HEARTH, TEA]) expect(saved[id]).toEqual({ daysUsed: 5, isActive: true, loggedOn: [DAY] });

        // The book can still be changed, and the next sprint starts from the same choices.
        await passClickGuard(page);
        await sprint(page, 'book').selectOption({ label: 'No book' });
        await expect.poll(async () => (await inDatabase(page, 'readingSprints'))[0].bookId).toBeNull();
        await sprint(page, 'again').click();
        await expect(heading(page)).toHaveText('Read here');
        await expect(part(page, 'projects')).toBeVisible();
        await expect(lengthButton(page, 15)).toHaveAttribute('aria-pressed', 'true');
        await expect(buff(page, HEARTH)).toHaveAttribute('aria-pressed', 'true');
        await expect(buff(page, HEARTH)).toContainText('Already logged today');
        expect(await cameraOf(page)).toBe(WHOLE_ROOM);
    });

    test('End early keeps the minutes; a second sprint that day logs no second day', async ({ page }) => {
        await setUp(page);
        await openRoom(page);
        await buff(page, HEARTH).click();
        await sprint(page, 'start').click();
        await page.clock.fastForward('07:10');
        await sprint(page, 'end').click();
        await expect(heading(page)).toHaveText('You read for 7 minutes');
        await expect(sprint(page, 'points')).toHaveText('+7 points');
        await expect(part(page, 'sprint')).toContainText('One for each minute.');

        await press(page, 'again');
        await press(page, 'start');
        await page.clock.fastForward('25:01');
        await expect(sprint(page, 'points')).toHaveText('+30 points');
        await expect(lists(page)).toHaveText(['Already logged today: The Cozy Hearth']);
        await expect(sprint(page, 'balance')).toHaveText('37 points saved');
        expect((await inDatabase(page, 'atmosphericBuffs'))[HEARTH].daysUsed).toBe(5);
    });

    test('a skin that never loads: the sprint works, and the reader comes without it after 8 seconds', async ({ page }) => {
        const art = await setUp(page);
        const release = art.hold('/skin-');
        await openRoom(page);
        await sprint(page, 'start').click();
        await expect(sprint(page, 'clock')).toHaveText(/^2[45]:\d\d$/);
        await expect.poll(() => art.urls.some((url) => url.includes('/skin-brown'))).toBe(true);
        await expect.poll(() => object(page, 'reader').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
        await expect(object(page, 'reader')).toHaveCSS('opacity', '0');

        await page.clock.fastForward('07:10');
        await expect(sprint(page, 'clock')).toHaveText(/^17:\d\d$/);
        await expect(object(page, 'reader')).toHaveCSS('opacity', '1');
        await expect(object(page, 'skin-brown')).toHaveCSS('opacity', '0');
        await sprint(page, 'end').click();
        await expect(sprint(page, 'points')).toHaveText('+7 points');
        release();
        await expect(object(page, 'skin-brown')).toHaveCSS('opacity', '1');
    });

    test('under a minute saves nothing', async ({ page }) => {
        await setUp(page);
        await openRoom(page);
        await buff(page, HEARTH).click();
        await sprint(page, 'start').click();
        await press(page, 'end');
        await expect(heading(page)).toHaveText('Sprint ended');
        await expect(part(page, 'sprint')).toContainText('Less than a minute, so nothing was logged.');
        await expect(sprint(page, 'book')).toHaveCount(0);
        expect(await inDatabase(page, 'readingSprints')).toBeUndefined();
    });

    test('three atmospheres at once in the ruined room, and none left behind when unchosen', async ({ page }) => {
        await setUp(page, { extra: { atmosphericBuffs: buffs(HEARTH, TEA, CANDLES) } });
        await openRoom(page);
        const files = ['fire', 'tea', 'candle'];
        for (const id of [HEARTH, TEA, CANDLES]) await buff(page, id).click();
        for (const file of files) await expect(object(page, file)).toHaveCSS('opacity', '1');
        await buff(page, TEA).click();
        await expect(object(page, 'tea')).toHaveCSS('opacity', '0');
        await buff(page, TEA).click();
        await sprint(page, 'start').click();
        for (const file of [...files, 'reader', 'reader-toe']) await expect(object(page, file)).toHaveCSS('opacity', '1');
        await page.clock.fastForward('25:01');
        await expect(lists(page)).toHaveText(["Logged for today: The Cozy Hearth, The Candlight Study, The Herbalist's Nook"]);
    });

    test('with no active atmosphere, the link leads to the decks', async ({ page }) => {
        await setUp(page, { extra: { atmosphericBuffs: {} } });
        await openRoom(page);
        await expect(part(page, 'sprint')).toContainText('No atmospheres active this month.');
        await part(page, 'sprint').getByRole('link', { name: 'Draw a card ›' }).click();
        await expect(page).toHaveURL(/#quests$/);
        await expect(page.locator('.rpg-quest-card-draw-panel')).toBeInViewport();
    });
});

test.describe('Reloads, closed pages and other tabs', () => {
    test('a reload mid-sprint comes back to the same sprint', async ({ page }) => {
        await setUp(page, { completed: [DOORS], shown: [DOORS] });
        await openRoom(page);
        await lengthButton(page, 15).click();
        await buff(page, TEA).click();
        await sprint(page, 'start').click();
        await page.clock.fastForward('05:00');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForAppReady(page);
        await expect(sprint(page, 'clock')).toHaveText(/^(10:00|9:[345]\d)$/);
        await expect(object(page, 'tea')).toHaveCSS('opacity', '1');
        await expect(object(page, 'reader')).toHaveCSS('opacity', '1');
        await expect(object(page, 'fire')).toHaveCSS('opacity', '0');
        await expect(part(page, 'skip')).toBeHidden();
        expect(await cameraOf(page)).not.toBe(WHOLE_ROOM);
    });

    test('a sprint that ended while the page was closed is finished and credited in full', async ({ page, context }) => {
        await setUp(page);
        await openRoom(page);
        await buff(page, HEARTH).click();
        await sprint(page, 'start').click();
        await expect(sprint(page, 'clock')).toBeVisible();
        await page.goto('about:blank');
        await page.clock.fastForward('02:00:00');
        const later = await context.newPage();
        await page.close();
        await serveArt(later);
        await openRoom(later);
        await expect(heading(later)).toHaveText('You read for 25 minutes');
        await expect(sprint(later, 'points')).toHaveText('+30 points');
        await expect(lists(later)).toHaveText(['Logged for today: The Cozy Hearth']);
        await expect(object(later, 'reader')).toHaveCSS('opacity', '1');
        expect(await inDatabase(later, 'readingSprints')).toHaveLength(1);

        // Still there after a reload; closed by leaving the room.
        await later.reload({ waitUntil: 'domcontentloaded' });
        await waitForAppReady(later);
        await expect(heading(later)).toHaveText('You read for 25 minutes');
        await panel(later).getByRole('link', { name: 'Back to Restoration' }).click();
        await expect(later).toHaveURL(/#restoration$/);
        expect(await record(later)).toBeNull();
        await later.goBack();
        await expect(heading(later)).toHaveText('Read here');
        await expect(sprint(later, 'balance')).toHaveText('30 points saved');
    });

    test('across midnight the finished screen names the day it started', async ({ page }) => {
        await setUp(page, { time: new Date(2026, 11, 26, 23, 50) });
        await openRoom(page);
        await buff(page, HEARTH).click();
        await sprint(page, 'start').click();
        await page.clock.fastForward('25:01');
        await expect(lists(page)).toHaveText(['Logged for Dec 26: The Cozy Hearth']);
        expect((await inDatabase(page, 'atmosphericBuffs'))[HEARTH].loggedOn).toEqual([DAY]);
    });

    test('left open overnight, "Already logged today" goes when the player is back', async ({ page }) => {
        await setUp(page);
        await openRoom(page);
        await buff(page, HEARTH).click();
        await sprint(page, 'start').click();
        await page.clock.fastForward('25:01');
        // The finished screen comes once the sprint is saved, and starts the tap guard press() waits for.
        await expect(sprint(page, 'again')).toBeVisible();
        await press(page, 'again');
        await expect(buff(page, HEARTH)).toContainText('Already logged today');

        await page.clock.fastForward('05:00:00');
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await expect(buff(page, HEARTH)).not.toContainText('Already logged today');
        await expect(buff(page, HEARTH)).toHaveAttribute('aria-pressed', 'true');
        await press(page, 'start');
        await page.clock.fastForward('25:01');
        await expect(lists(page)).toHaveText(['Logged for today: The Cozy Hearth']);
        expect((await inDatabase(page, 'atmosphericBuffs'))[HEARTH].loggedOn).toEqual([DAY, '2026-12-27']);
    });

    test('End of Month during a sprint: one day on the new count, and the other buff is named', async ({ page }) => {
        await setUp(page);
        await openRoom(page);
        await buff(page, HEARTH).click();
        await buff(page, TEA).click();
        await sprint(page, 'start').click();
        await passClickGuard(page);
        await page.evaluate(() => { window.location.hash = '#environment'; });
        await page.locator('[data-tab-panel="environment"] .end-of-month-button').click();
        await expect(page.locator(`#atmospheric-buffs-body .atmo-row[data-atmo-row="${HEARTH}"] .stepper__value`)).toHaveText('0');
        await page.locator(`#atmospheric-buffs-body [data-atmo-toggle="${HEARTH}"]`).click(); // drawn again
        await page.evaluate(() => { window.location.hash = '#heart'; });
        await expect(sprint(page, 'clock')).toBeVisible();
        await page.clock.fastForward('25:01');
        await expect(lists(page)).toHaveText(['Logged for today: The Cozy Hearth', "No longer active: The Herbalist's Nook"]);
        expect((await inDatabase(page, 'atmosphericBuffs'))[HEARTH].daysUsed).toBe(1);
    });

    test('two tabs show one sprint, and ending it in one finishes it in both', async ({ page, context }) => {
        await setUp(page);
        await openRoom(page);
        const other = await context.newPage();
        await serveArt(other);
        await openRoom(other);
        await buff(page, HEARTH).click();
        await sprint(page, 'start').click();
        await page.clock.fastForward('05:00');
        await expect(sprint(other, 'clock')).toHaveText(/^(20:00|19:\d\d)$/);
        await expect(part(other, 'projects')).toBeHidden();
        await expect(object(other, 'fire')).toHaveCSS('opacity', '1');

        await press(other, 'end');
        for (const tab of [other, page]) await expect(heading(tab)).toHaveText('You read for 5 minutes');
        expect(await inDatabase(page, 'readingSprints')).toHaveLength(1);
        expect((await inDatabase(page, 'atmosphericBuffs'))[HEARTH].daysUsed).toBe(5);
    });
});

test.describe('A double tap', () => {
    for (const isRunning of [false, true]) {
        test(`on Enter the Heart ${isRunning ? 'leaves a running sprint alone' : 'chooses nothing'}`, async ({ page }) => {
            await page.emulateMedia({ reducedMotion: 'reduce' }); // the page scrolls to the top at once
            await setUp(page);
            if (isRunning) {
                await openRoom(page);
                await sprint(page, 'start').click();
                await page.clock.fastForward('02:00');
                await panel(page).getByRole('link', { name: 'Back to Restoration' }).click();
            } else {
                await page.goto(`${SHEET}#restoration`, { waitUntil: 'domcontentloaded' });
                await waitForAppReady(page);
            }
            await page.clock.pauseAt(new Date(2026, 11, 26, 20, 5)); // the second tap comes at once
            await tapAt(page, await centerOf(page.locator('.library-header a[data-nav-section="heart"]')));
            const under = isRunning ? sprint(page, 'end') : lengthButton(page, 45);
            await expect(under).toBeVisible();
            await tapAt(page, await centerOf(under));
            if (isRunning) expect((await record(page)).endedAt).toBeNull();
            else await expect(lengthButton(page, 25)).toHaveAttribute('aria-pressed', 'true');
            expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sprintSetup'))?.plannedMinutes ?? 25)).toBe(25);

            await passClickGuard(page);
            await tapAt(page, await centerOf(under)); // on purpose
            if (isRunning) await expect(heading(page)).toHaveText(/^You read for \d minutes$/);
            else await expect(under).toHaveAttribute('aria-pressed', 'true');
        });
    }

    test('on Start reading, wherever End early appears, leaves the sprint running', async ({ page }) => {
        await setUp(page);
        await openRoom(page);
        await page.clock.pauseAt(new Date(2026, 11, 26, 20, 5)); // the second tap comes at once
        await tapAt(page, await centerOf(sprint(page, 'start')));
        await expect(sprint(page, 'end')).toBeVisible();
        await tapAt(page, await centerOf(sprint(page, 'end')));
        expect((await record(page)).endedAt).toBeNull();
        await expect(sprint(page, 'clock')).toBeVisible();

        // A tap on purpose, later, works. Its second half does not press Read again.
        await page.clock.runFor(61_000);
        await tapAt(page, await centerOf(sprint(page, 'end')));
        await expect(heading(page)).toHaveText('You read for 1 minute');
        await tapAt(page, await centerOf(sprint(page, 'again')));
        await expect(heading(page)).toHaveText('You read for 1 minute');
        expect((await record(page)).result.minutes).toBe(1);

        // Nor does a double tap on Read again start the next sprint.
        await page.clock.runFor(600);
        await tapAt(page, await centerOf(sprint(page, 'again')));
        await expect(heading(page)).toHaveText('Read here');
        await tapAt(page, await centerOf(sprint(page, 'start')));
        expect(await record(page)).toBeNull();
    });

    test('two quick taps on one spot, or a dblclick', async ({ page }) => {
        await setUp(page);
        await openRoom(page);
        const twice = async (name) => {
            const point = await centerOf(sprint(page, name));
            if (test.info().project.name !== 'phone') return page.mouse.dblclick(point.x, point.y);
            await page.touchscreen.tap(point.x, point.y);
            return page.touchscreen.tap(point.x, point.y);
        };
        await twice('start');
        await expect(sprint(page, 'clock')).toBeVisible();
        expect((await record(page)).endedAt).toBeNull();
        await page.clock.fastForward('02:00');
        await twice('end');
        await expect(heading(page)).toHaveText('You read for 2 minutes');
        expect((await record(page)).result.minutes).toBe(2);
    });

    test('a held Enter presses only the first button', async ({ page }) => {
        await setUp(page);
        await openRoom(page);
        const hold = async (name) => {
            await sprint(page, name).focus();
            for (let i = 0; i < 3; i += 1) await page.keyboard.down('Enter');
            await page.keyboard.up('Enter');
        };
        await hold('start');
        await expect(heading(page)).toHaveText('Reading');
        await expect(heading(page)).toBeFocused();
        expect((await record(page)).endedAt).toBeNull();
        await page.clock.fastForward('02:00');
        await hold('end');
        await expect(heading(page)).toHaveText('You read for 2 minutes');
        await expect(heading(page)).toBeFocused();
        await hold('again');
        await expect(heading(page)).toHaveText('Read here');
        expect(await record(page)).toBeNull();
    });
});

test.describe('Repairs and a sprint', () => {
    test('repairs that wait when it starts play once, after Read again', async ({ page }) => {
        test.setTimeout(60_000);
        await setUp(page, { completed: [DOORS, DESK] });
        await openRoom(page);
        await expect(part(page, 'skip')).toBeVisible();
        await sprint(page, 'start').click();
        await expect(part(page, 'skip')).toBeHidden();
        await expect(object(page, 'reader')).toHaveCSS('opacity', '1');
        await page.clock.runFor(10_000); // longer than both would take
        expect(await shownRepairs(page)).toEqual([]);
        expect(await page.evaluate(() => window.heartSaid)).toEqual([]);

        await page.clock.fastForward('25:01');
        await expect(sprint(page, 'again')).toBeVisible();
        await page.clock.runFor(10_000);
        expect(await shownRepairs(page)).toEqual([]);

        await sprint(page, 'again').click();
        await expect(part(page, 'skip')).toBeVisible();
        await expect(project(page, DOORS)).toHaveAttribute('data-state', 'waiting');
        await expect(part(page, 'progress')).toHaveText('2 of 5 projects repaired', { timeout: 20_000 });
        await expect(part(page, 'look')).toBeVisible({ timeout: 10_000 });
        expect(await shownRepairs(page)).toEqual([DOORS, DESK]);
        expect(await page.evaluate(() => window.heartSaid))
            .toEqual(['Repaired: Restore the Grand Entrance.', 'Repaired: Repair the Front Desk.']);

        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForAppReady(page);
        await expect(visibleFrame(page)).toBeVisible();
        await expect(part(page, 'look')).toBeVisible();
        expect(await page.evaluate(() => window.heartSaid)).toEqual([]);
    });

    test('a repair playing when it starts keeps its place; the next one waits', async ({ page }) => {
        test.setTimeout(60_000);
        await setUp(page, { completed: [DOORS, DESK] });
        await openRoom(page);
        await page.waitForFunction(() => window.heartSaid.length === 1, null, { timeout: 15_000 });
        await sprint(page, 'start').click();
        await page.clock.runFor(10_000);
        expect(await shownRepairs(page)).toEqual([DOORS]);
        await expect(panel(page).locator('.heart-theme.on img[data-layer="doors"]')).toHaveCSS('opacity', '1');

        await sprint(page, 'end').click();
        await press(page, 'again');
        await expect(part(page, 'progress')).toHaveText('2 of 5 projects repaired', { timeout: 15_000 });
        expect(await page.evaluate(() => window.heartSaid))
            .toEqual(['Repaired: Restore the Grand Entrance.', 'Repaired: Repair the Front Desk.']);
    });
});

test.describe('Pictures', () => {
    test('with every picture failed the whole sprint works', async ({ page }) => {
        const art = await setUp(page, { completed: [DOORS] });
        art.fail = true;
        await openRoom(page);
        await expect(panel(page).locator('.heart-frame__message')).toContainText('You can still see and start repairs here.');
        await buff(page, HEARTH).click();
        await buff(page, TEA).click();
        await sprint(page, 'start').click();
        await expect(sprint(page, 'clock')).toBeVisible();
        await expect(panel(page).locator('.heart-frame__message')).toBeVisible();
        await expect(panel(page).locator('.heart-frame__message')).not.toContainText('start repairs', { useInnerText: true });
        await page.clock.fastForward('10:00');
        await sprint(page, 'end').click();
        await expect(heading(page)).toHaveText('You read for 10 minutes');
        await expect(lists(page)).toHaveText(["Logged for today: The Cozy Hearth, The Herbalist's Nook"]);
        await press(page, 'again');
        await expect(heading(page)).toHaveText('Read here');
        expect(await shownRepairs(page)).toEqual([]); // nobody saw it
    });

    test('an atmosphere whose picture fails or is late still counts', async ({ page }) => {
        const art = await setUp(page);
        art.failOnly = '/fire.webp';
        const release = art.hold('/tea.webp');
        await openRoom(page);
        await buff(page, HEARTH).click();
        await buff(page, TEA).click();
        await sprint(page, 'start').click();
        await expect(object(page, 'reader')).toHaveCSS('opacity', '1');
        await expect(panel(page).locator('.heart-frame__message')).toBeHidden();
        release();
        await expect(object(page, 'tea')).toHaveCSS('opacity', '1');
        await page.clock.fastForward('25:01');
        await expect(lists(page)).toHaveText(["Logged for today: The Cozy Hearth, The Herbalist's Nook"]);
    });

    test('a page opened mid-sprint without the sleeping cat shows the awake one', async ({ page }) => {
        const art = await setUp(page, { completed: [NOOKS], shown: [NOOKS], extra: CAT });
        art.failOnly = '/cat.webp';
        await openRoom(page);
        await sprint(page, 'start').click();
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForAppReady(page);
        await expect(sprint(page, 'clock')).toBeVisible();
        await expect(object(page, 'cat-awake')).toHaveCSS('opacity', '1');
        await expect(object(page, 'cat-shadow')).toHaveCSS('opacity', '0');
    });

    test('the awake cat stays until the sleeping one has loaded', async ({ page }) => {
        const art = await setUp(page, { completed: [NOOKS], shown: [NOOKS], extra: CAT });
        const release = art.hold('/cat.webp');
        await openRoom(page);
        await expect(object(page, 'cat-awake')).toHaveCSS('opacity', '1');
        const asked = page.waitForRequest(/\/cat\.webp/);
        await sprint(page, 'start').click();
        await asked;
        await expect(object(page, 'reader')).toHaveCSS('opacity', '1');
        await expect(object(page, 'cat-awake')).toHaveCSS('opacity', '1');
        release();
        await expect(object(page, 'cat')).toHaveCSS('opacity', '1');
        await expect(object(page, 'cat-awake')).toHaveCSS('opacity', '0');
    });

    test('with reduced motion nothing in the picture moves', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await setUp(page);
        await openRoom(page);
        await buff(page, HEARTH).click();
        await buff(page, TEA).click();
        await sprint(page, 'start').click();
        await expect(object(page, 'tea')).toHaveCSS('opacity', '1');
        await expect(panel(page).locator('.heart-effect')).toHaveCount(2);
        const moving = await panel(page).locator('.heart-cam').evaluate((cam) => [cam, ...cam.querySelectorAll('*')].filter((el) => {
            const { animationName, transitionDuration } = getComputedStyle(el);
            return animationName !== 'none' || transitionDuration !== '0s';
        }).length);
        expect(moving).toBe(0);
        expect(await cameraOf(page)).not.toBe(WHOLE_ROOM);
    });
});

test('the keyboard alone sets up, starts, ends and closes a sprint, with visible focus', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chrome', 'chrome layout only');
    await setUp(page);
    await openRoom(page);
    const isFocused = async (locator) => {
        await expect(locator).toBeFocused();
        await expect(locator).toHaveCSS('outline-style', 'solid');
        await expect(locator).toHaveCSS('outline-width', '2px');
    };
    const tab = async (locator) => { await page.keyboard.press('Tab'); await isFocused(locator); };

    await lengthButton(page, 15).focus();
    await page.keyboard.press('Shift+Tab');
    await tab(lengthButton(page, 15));
    await page.keyboard.press('Space');
    await expect(lengthButton(page, 15)).toHaveAttribute('aria-pressed', 'true');
    await isFocused(lengthButton(page, 15));
    for (const minutes of [25, 45, 60]) await tab(lengthButton(page, minutes));
    const first = part(page, 'sprint').locator('[data-sprint-atmosphere]').first();
    await tab(first);
    await page.keyboard.press('Enter');
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Tab');
    await tab(sprint(page, 'book'));
    await page.keyboard.press('T'); // The Star Garden
    await expect(sprint(page, 'book').locator('option:checked')).toHaveText('The Star Garden');
    await tab(sprint(page, 'start'));
    await page.keyboard.press('Enter');
    await isFocused(heading(page));
    await tab(sprint(page, 'end'));
    await page.clock.fastForward('03:00');
    await page.keyboard.press('Enter');
    await expect(heading(page)).toHaveText('You read for 3 minutes');
    await isFocused(heading(page));
    await tab(sprint(page, 'book'));
    await tab(sprint(page, 'again'));
    await page.keyboard.press('Enter');
    await expect(heading(page)).toHaveText('Read here');
    await isFocused(heading(page));
});

test('End early stays still under a pointer on its edge', async ({ page }) => {
    await setUp(page);
    await openRoom(page);
    await sprint(page, 'start').click();
    const end = sprint(page, 'end');
    await end.scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    const { x, y, width, height } = await end.boundingBox();
    await page.mouse.move(x + width / 2, y + height - 0.4); // a lift of 1px would leave the pointer outside
    expect(await end.evaluate((el) => el.matches(':hover'))).toBe(true);
    const seen = new Set();
    for (let i = 0; i < 12; i += 1) {
        seen.add((await end.boundingBox()).y);
        await page.waitForTimeout(50);
    }
    expect([...seen]).toEqual([y]);
});

test('on the desktop a new screen does not start under the site header', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chrome', 'chrome layout only');
    await setUp(page, { completed: [DOORS], shown: [DOORS], extra: { atmosphericBuffs: buffs(...ALL_BUFFS) } });
    await openRoom(page);
    await sprint(page, 'start').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    expect((await heading(page).boundingBox()).y).toBeLessThan(0);
    await sprint(page, 'start').press('Enter');
    await expect(sprint(page, 'end')).toBeVisible();
    const header = await page.locator('.site-header').boundingBox();
    expect((await heading(page).boundingBox()).y).toBeGreaterThanOrEqual(header.y + header.height);
    await expect(sprint(page, 'end')).toBeInViewport();
});

test('saving the sheet with the panel open stores nothing of it', async ({ page }) => {
    await setUp(page);
    await openRoom(page);
    await lengthButton(page, 45).click();
    await buff(page, HEARTH).click();
    await sprint(page, 'book').selectOption({ label: 'The Star Garden' });
    await page.evaluate(() => document.getElementById('character-sheet').dispatchEvent(new Event('submit', { cancelable: true })));
    await expect(page.locator('#save-indicator')).not.toHaveClass(/hidden/);
    const sheet = await page.evaluate(() => JSON.parse(localStorage.getItem('characterSheet')));
    expect(sheet).toHaveProperty('keeperName'); // it did save
    const known = await page.evaluate(() => [...document.querySelectorAll('#character-sheet [id]')]
        .filter((el) => !el.closest('[data-heart="sprint"]')).map((el) => el.id));
    expect(Object.keys(sheet).filter((key) => !known.includes(key) && key !== 'previousLevel')).toEqual([]);
    expect(await part(page, 'sprint').locator('[id], [name]').count()).toBe(0);
});

test('eight atmospheres fit without scrolling sideways, and every control is at least 44px', async ({ page }) => {
    await setUp(page, { extra: { atmosphericBuffs: buffs(...ALL_BUFFS) } });
    await openRoom(page);
    const tall = async (locator) => {
        await expect(locator).toBeVisible();
        const { width, height } = await locator.boundingBox();
        expect(Math.min(width, height), String(locator)).toBeGreaterThanOrEqual(43.5); // 44, but measured as 43.9999
    };
    const fits = async () => expect(await page.evaluate(() => {
        const right = document.documentElement.clientWidth;
        return document.documentElement.scrollWidth <= right
            && [...document.querySelectorAll('[data-heart="sprint"] *')].every((el) => el.getBoundingClientRect().right <= right);
    })).toBe(true);

    await expect(part(page, 'sprint').locator('[data-sprint-atmosphere]')).toHaveCount(8);
    for (const button of await part(page, 'sprint').locator('button, select').all()) await tall(button);
    await fits();
    for (const id of ALL_BUFFS) await buff(page, id).click();
    await sprint(page, 'start').click();
    await tall(sprint(page, 'end'));
    await page.clock.fastForward('25:01');
    await expect(sprint(page, 'again')).toBeVisible();
    await tall(sprint(page, 'again'));
    await tall(sprint(page, 'book'));
    await fits();
});

test.describe('On the phone', () => {
    test.beforeEach(({}, testInfo) => test.skip(testInfo.project.name !== 'phone', 'phone layout only'));

    /** Between the pinned picture and the bottom bar. */
    const inSight = async (page, locator) => {
        const { y, height } = await locator.boundingBox();
        const [top, bottom] = await page.evaluate(() => [
            document.querySelector('.heart-room__picture').getBoundingClientRect().bottom,
            document.querySelector('.bottom-bar').getBoundingClientRect().top
        ]);
        expect(y).toBeGreaterThanOrEqual(top);
        expect(y + height).toBeLessThanOrEqual(bottom);
    };

    test('each new screen starts below the pinned picture, with End early in sight', async ({ page }) => {
        await setUp(page, { extra: { atmosphericBuffs: buffs(...ALL_BUFFS) } });
        await openRoom(page);
        await sprint(page, 'start').click(); // far down the list
        await expect(sprint(page, 'end')).toBeVisible();
        await inSight(page, heading(page));
        await inSight(page, sprint(page, 'end'));

        // Also when the page opens mid-sprint, at the top.
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForAppReady(page);
        await page.evaluate(() => window.scrollTo(0, 0));
        await inSight(page, sprint(page, 'end'));

        // The finished screen is longer: the page scrolls until the picture is pinned.
        await page.clock.fastForward('25:01');
        await expect(sprint(page, 'again')).toBeVisible();
        await inSight(page, heading(page));
        const gap = await page.evaluate(() => document.querySelector('.heart-room__picture').getBoundingClientRect().top
            - document.querySelector('.site-header').getBoundingClientRect().bottom);
        expect(gap).toBeLessThan(12); // it rests some 60px down when nothing has scrolled
        await inSight(page, sprint(page, 'again'));
    });

    test('on a 320 by 568 phone End early clears the bottom bar', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await setUp(page);
        await openRoom(page);
        await sprint(page, 'start').click();
        await expect(sprint(page, 'end')).toBeVisible();
        await inSight(page, heading(page));
        await inSight(page, sprint(page, 'end'));
    });
});
