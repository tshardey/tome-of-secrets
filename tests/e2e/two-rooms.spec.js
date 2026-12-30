const { test, expect, waitForAppReady } = require('./fixtures');
const { seed, serveArt } = require('./helpers/heartRoom');
const { TEST_GROUPS, testRoom } = require('../helpers/testRoom');

/**
 * Two rooms on the real page: the Heart, and the made-up room of tests/helpers/testRoom.js. That room
 * is not registered, so it is added on the way to the browser: to the registry, to what is for sale,
 * and as a second panel made from the Heart's. What one controller does with either room is in
 * tests/roomControllerAnyRoom.test.js.
 */
const SHEET = 'character-sheet.html';
const EVENING = new Date(2026, 11, 29, 20, 0);
const [TEST, HEART] = ['test-room', 'heart'];

const panel = (page, section) => page.locator(`[data-tab-panel="${section}"]`);
const part = (page, section, name) => panel(page, section).locator(`[data-heart="${name}"]`);
const sprint = (page, section, name) => panel(page, section).locator(`[data-sprint="${name}"]`);
const clock = (page) => page.locator('[data-sprint-clock-link]');
const plusAction = (page) => page.locator('#plus-sheet [data-quick-action="reading-sprint"]');
const points = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('runningSprint'))?.result?.points ?? null);

/** Change a file of the site before the page gets it. Fails the test when the text is not there. */
async function rewrite(page, file, change) {
    await page.route((url) => url.pathname.endsWith(file), async (route) => {
        const response = await route.fetch();
        const before = await response.text();
        const body = change(before);
        expect(body, `${file} was changed`).not.toBe(before);
        await route.fulfill({ response, body });
    });
}

async function addTestRoom(page, { isLocked = false } = {}) {
    await rewrite(page, '/restoration/rooms.js', (js) => js.replace('[heartRoom]', () => `[heartRoom, ${JSON.stringify(testRoom)}]`));
    await rewrite(page, '/config/decorConfig.js', (js) => js.replace('DECOR_GROUPS = Object.freeze([', (start) =>
        `${start}...${JSON.stringify(TEST_GROUPS)},`));
    await rewrite(page, `/${SHEET}`, (html) => {
        const [heart] = html.match(/<section class="tab-panel" data-tab-panel="heart"[\s\S]*?(?=<!-- END HEART)/);
        const second = heart.replace('data-tab-panel="heart"', `data-tab-panel="${TEST}"`)
            .replaceAll('heart-title', 'test-room-title').replaceAll('🏛️ Heart of the Library', 'The Test Chamber');
        return html.replace(heart, () => heart + second);
    });
    if (isLocked) {
        await rewrite(page, '/js/character-sheet.js', (js) => js.replace('onQuestStarted, room }',
            "onQuestStarted, room, isRoomOpen: (key) => key !== '4' }"));
    }
}

async function open(page, section) {
    await page.goto(`${SHEET}#${section}`, { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
}

async function goTo(page, section) {
    await page.evaluate((id) => { window.location.hash = id; }, section);
    await expect(panel(page, section)).toBeVisible();
    await page.clock.runFor(600); // the page ignores clicks for a moment
}

let art;
test.beforeEach(async ({ page }) => {
    await serveArt(page);
    art = await serveArt(page, 'test-room/v1');
    await seed(page);
    await page.clock.install({ time: EVENING });
});

test('a sprint started in one room goes on in the other, over reloads, and is paid once', async ({ page }) => {
    await addTestRoom(page);
    await open(page, TEST);
    await sprint(page, TEST, 'start').click();
    await expect(sprint(page, TEST, 'heading')).toHaveText('Reading');

    // The small clock leads back to it, and shows in neither room.
    await goTo(page, 'quests');
    await expect(clock(page)).toBeVisible();
    await clock(page).click();
    await expect(page).toHaveURL(/#test-room$/);
    await page.clock.runFor(600);

    for (const section of [HEART, TEST]) {
        await goTo(page, section);
        await expect(sprint(page, section, 'heading')).toHaveText('Reading');
        await expect(clock(page)).toBeHidden();
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForAppReady(page);
        await expect(sprint(page, section, 'heading')).toHaveText('Reading');
        await expect(clock(page)).toBeHidden();
    }

    // The time runs out on the way to the other room.
    await page.evaluate(() => { window.location.hash = 'heart'; });
    await page.clock.fastForward('26:00');
    await expect(sprint(page, HEART, 'heading')).toHaveText('You read for 25 minutes');
    expect(await points(page)).toBe(30);
    await goTo(page, TEST);
    await expect(sprint(page, TEST, 'heading')).toHaveText('Read here');
    await expect(sprint(page, TEST, 'balance')).toHaveText('30 points saved');
});

test('＋ stays in the room it is pressed in, and opens the Heart from elsewhere', async ({ page }) => {
    await addTestRoom(page);
    await open(page, TEST);
    for (const [from, to] of [[TEST, TEST], ['quests', HEART]]) {
        await goTo(page, from);
        await page.locator('[data-sheet-open="plus-sheet"]:visible').click();
        await plusAction(page).click();
        await expect(page.locator('#plus-sheet')).toBeHidden();
        await expect(panel(page, to)).toBeVisible();
        await expect(sprint(page, to, 'heading')).toBeFocused();
        await page.clock.runFor(600);
    }
});

test('each room has its own colors, and only the Heart a theme button', async ({ page }) => {
    await addTestRoom(page);
    await open(page, TEST);
    const accent = (selector) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).getPropertyValue('--room-accent').trim());
    expect(await accent(`[data-tab-panel="${TEST}"] .heart-room`)).toBe(testRoom.palette.accent);
    expect(await accent(`[data-tab-panel="${HEART}"] .heart-room`)).toBe('#cca352');
    expect(await accent('[data-tab-panel="restoration"]')).toBe('#cca352');
    await expect(part(page, TEST, 'theme')).toHaveCount(0);
    await expect(part(page, TEST, 'frame')).toHaveAttribute('data-theme', 'dark');
    await goTo(page, HEART);
    await expect(part(page, HEART, 'theme')).toBeVisible();
});

test('a locked room shows its name, a message and the way back, and asks for no picture', async ({ page }) => {
    await addTestRoom(page, { isLocked: true });
    await open(page, TEST);
    const room = panel(page, TEST);
    await expect(room.getByText('This room is still locked.')).toBeVisible();
    await expect(room.getByRole('heading', { name: 'The Test Chamber' })).toBeVisible();
    await expect(room.locator('button:visible')).toHaveCount(0);
    await expect(part(page, TEST, 'frame')).toBeHidden();
    await page.clock.runFor(10_000);
    expect(art.urls).toEqual([]);

    // Nobody can read there, so ＋ leads to the Heart.
    await page.locator('[data-sheet-open="plus-sheet"]:visible').click();
    await plusAction(page).click();
    await expect(sprint(page, HEART, 'heading')).toBeFocused();

    await goTo(page, TEST);
    await room.getByRole('link', { name: 'Back to Restoration' }).click();
    await expect(panel(page, 'restoration')).toBeVisible();
});
