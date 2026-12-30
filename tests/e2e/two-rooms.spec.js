const { test, expect, waitForAppReady } = require('./fixtures');
const { seed, serveArt } = require('./helpers/heartRoom');
const { TEST_GROUPS, testRoom } = require('../helpers/testRoom');

/**
 * Two rooms on the real page: the Heart, and the made-up room of tests/helpers/testRoom.js. That room
 * is not registered, so it is added on the way to the browser: to the registry, to what is for sale,
 * and as a second panel made from the Heart's. The files' own code is only added to, never
 * replaced, so other built rooms and other wiring make no difference. What one controller does with
 * either room is in tests/roomControllerAnyRoom.test.js.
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

/** Change a file of the site before the page gets it. */
async function rewrite(page, file, change) {
    await page.route((url) => url.pathname.endsWith(file), async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: change(await response.text()) });
    });
}

/** Add code to the end of a module, where it can use what the module declares under `name`. */
const extend = (page, file, name, code) => rewrite(page, file, (js) => {
    expect(js, `${file} no longer declares ${name}, which addTestRoom() needs`).toMatch(new RegExp(`\\b(const|class) ${name}\\b`));
    return `${js}\n${code}\n`;
});

async function addTestRoom(page, { isLocked = false } = {}) {
    await extend(page, '/restoration/rooms.js', 'ROOMS', `ROOMS.push(${JSON.stringify(testRoom)});`);
    await rewrite(page, '/config/decorConfig.js', (js) => {
        const start = 'DECOR_GROUPS = Object.freeze([';
        expect(js, `decorConfig.js no longer has "${start}", where addTestRoom() adds its groups`).toContain(start);
        return js.replace(start, () => `${start}...${JSON.stringify(TEST_GROUPS)},`);
    });
    await rewrite(page, `/${SHEET}`, (html) => {
        const [heart] = html.match(/<section class="tab-panel" data-tab-panel="heart"[\s\S]*?(?=<!-- END HEART)/);
        const second = heart.replace('data-tab-panel="heart"', `data-tab-panel="${TEST}"`)
            .replaceAll('heart-title', 'test-room-title').replaceAll('🏛️ Heart of the Library', 'The Test Chamber');
        return html.replace(heart, () => heart + second);
    });
    if (isLocked) {
        // The room's own answer, whatever character-sheet.js passes for the real rooms.
        await extend(page, '/controllers/RoomController.js', 'RoomController', `
            const { initialize } = RoomController.prototype;
            RoomController.prototype.initialize = function () {
                if (this.dependencies.room.key === '${testRoom.key}') {
                    this.dependencies = { ...this.dependencies, isRoomOpen: () => localStorage.getItem('test-room-open') === 'yes' };
                }
                return initialize.call(this);
            };`);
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

test('on a phone the sheet\'s title stands above neither room', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'the title is hidden on phones only');
    await addTestRoom(page);
    await open(page, TEST);
    // From the layout, which the panel's entry animation does not move. Not the picture's own top:
    // the Heart's theme button takes its bar to a second row.
    const top = (section) => page.locator(`[data-tab-panel="${section}"] .heart-room`).evaluate((el) => {
        let y = 0;
        for (let at = el; at; at = at.offsetParent) y += at.offsetTop;
        return y;
    });
    const inTest = await top(TEST);
    expect((await page.locator('.shell-main .page-title').boundingBox()).height).toBeLessThanOrEqual(1);
    await goTo(page, HEART);
    expect(await top(HEART)).toBe(inTest);
    await goTo(page, 'quests');
    expect((await page.locator('.shell-main .page-title').boundingBox()).height).toBeGreaterThan(10);
});

test('a room that locked during its own sprint still shows it, to be ended and closed', async ({ page }) => {
    await addTestRoom(page, { isLocked: true });
    await page.addInitScript(() => { if (!localStorage.getItem('test-room-open')) localStorage.setItem('test-room-open', 'yes'); });
    await open(page, TEST);
    await sprint(page, TEST, 'start').click();
    await expect(sprint(page, TEST, 'heading')).toHaveText('Reading');
    await page.evaluate(() => localStorage.setItem('test-room-open', 'no'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await goTo(page, 'today');
    await page.locator('[data-today-sprint="link"]').click();
    await expect(sprint(page, TEST, 'heading')).toBeFocused();
    await page.clock.runFor(600);
    await sprint(page, TEST, 'end').click();
    await expect(sprint(page, TEST, 'again')).toBeVisible();
    await goTo(page, 'quests');
    await expect(clock(page)).toBeHidden();
    await goTo(page, TEST);
    await expect(part(page, TEST, 'locked')).toBeVisible();
});

test('a locked room shows its name, a message and the way back, and asks for no picture', async ({ page }) => {
    await addTestRoom(page, { isLocked: true });
    await open(page, TEST);
    const room = panel(page, TEST);
    await expect(room.getByText('This room is still locked.')).toBeVisible();
    await expect(room.getByRole('heading', { name: 'The Test Chamber' })).toBeVisible();
    const leftOf = (locator) => locator.evaluate((el) => {
        const text = document.createRange();
        text.selectNodeContents([...el.childNodes].find((node) => node.nodeType === Node.TEXT_NODE));
        return text.getBoundingClientRect().left;
    });
    const locked = part(page, TEST, 'locked');
    expect(Math.abs(await leftOf(locked.locator('h2')) - await leftOf(locked.locator('p')))).toBeLessThan(1);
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
