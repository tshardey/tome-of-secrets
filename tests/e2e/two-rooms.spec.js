const { test, expect, waitForAppReady } = require('./fixtures');
const { seed, serveArt } = require('./helpers/heartRoom');
const { addTestRoom } = require('./helpers/testRoomPage');
const { SEAL, testRoom, wideTestRoom } = require('../helpers/testRoom');

/**
 * Two rooms on the real page: the Heart, and the made-up room of tests/helpers/testRoom.js, which
 * helpers/testRoomPage.js adds on the way to the browser. What one controller does with either room
 * is in tests/roomControllerAnyRoom.test.js.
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

/** The parts with [hidden] that a rule with a `display` of its own shows all the same. */
const shownThoughHidden = (page) => panel(page, TEST).evaluate((section) => [...section.querySelectorAll('[hidden]')]
    .filter((el) => getComputedStyle(el).display !== 'none').map((el) => el.outerHTML.slice(0, 80)));

for (const width of [769, 999, 1280]) {
    test(`a locked wide room shows nothing of itself at ${width} px`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'chrome', 'desktop layout');
        await page.setViewportSize({ width, height: 800 });
        await addTestRoom(page, { isLocked: true, data: wideTestRoom });
        await open(page, TEST);
        await expect(part(page, TEST, 'locked')).toBeVisible();
        await expect(part(page, TEST, 'open')).toBeHidden();
        await expect(sprint(page, TEST, 'start')).toBeHidden(); // a sprint started here would open the room
        expect(await shownThoughHidden(page)).toEqual([]);
    });
}

test.describe('A wide room', () => {
    const RAVEN = 'Raven Familiar';
    /** Thirteen spots, as many as the largest room will have; the rest repeat the test room's. */
    const more = Array.from({ length: 13 - wideTestRoom.spots.length }, (_, i) => {
        const like = wideTestRoom.spots[i % 5];
        return { ...like, id: `more-${i}`, name: `${like.name}, ${i}` };
    });
    const FULL = {
        ...wideTestRoom,
        spots: [...wideTestRoom.spots, ...more],
        objects: [...wideTestRoom.objects, ...more.map(({ id }) => ({ id, spot: true }))]
    };

    const spot = (page, id) => part(page, TEST, 'places').locator(`[data-place-spot="${id}"] > button`);
    const start = (page) => sprint(page, TEST, 'start');
    const box = (locator) => locator.evaluate((el) => {
        const { left, top, right, bottom, width, height } = el.getBoundingClientRect();
        return { left, top, right, bottom, width, height };
    });
    const below = async (lower, upper) => (await box(lower)).top - (await box(upper)).bottom;

    async function openWide(page, { completed = [SEAL], shown = completed, data = wideTestRoom } = {}) {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.addInitScript((save) => {
            if (localStorage.getItem('wide-seeded')) return;
            localStorage.setItem('wide-seeded', '1');
            for (const [key, value] of Object.entries(save)) localStorage.setItem(key, JSON.stringify(value));
        }, {
            completedRestorationProjects: completed, roomDecor: { theme: 'dark', shownRepairs: shown },
            equippedItems: [{ name: RAVEN, type: 'Familiar' }, { name: 'Gilded Painting', type: 'Non-Wearable' }]
        });
        await addTestRoom(page, { data });
        await open(page, TEST);
        await expect(panel(page, TEST).locator('.heart-frame[data-theme]')).toBeVisible();
        await page.clock.runFor(600);
    }

    async function openDecorate(page) {
        await part(page, TEST, 'decorate-open').click();
        await expect(part(page, TEST, 'places')).toBeVisible();
        await page.clock.runFor(600);
    }

    /** What the player sees of a spot whose list was just opened. */
    const sight = (page, id) => page.evaluate(([section, spotId]) => {
        const room = document.querySelector(`[data-tab-panel="${section}"]`);
        const boxOf = (el) => el.getBoundingClientRect();
        const [picture, frame] = ['.heart-room__picture', '.heart-frame'].map((selector) => boxOf(room.querySelector(selector)));
        const place = room.querySelector(`[data-place-spot="${spotId}"]`);
        const toggle = boxOf(place.querySelector('button'));
        const first = place.querySelector('[data-place="thing"]');
        const mark = room.querySelector('.heart-spot-mark');
        if (!first || mark?.dataset.spot !== spotId) return 'no list or no mark';
        const spotMark = boxOf(mark);
        const middle = [(spotMark.left + spotMark.right) / 2, (spotMark.top + spotMark.bottom) / 2]; // floor-4 stands at the edge
        const { left, width, top, bottom } = boxOf(first);
        const free = document.querySelector('.bottom-bar').getClientRects().length > 0 ? boxOf(document.querySelector('.bottom-bar')).top : window.innerHeight;
        const problems = {
            'the picture is not in the window': frame.top < 0 || frame.bottom > window.innerHeight,
            'the picture is too low': frame.height <= 140,
            'the spot is not in the picture': middle[0] < frame.left || middle[0] > frame.right || middle[1] < frame.top || middle[1] > frame.bottom,
            'the row is behind the picture': toggle.top < picture.bottom - 1 && toggle.left < picture.right,
            'the row is too small': toggle.height < 43.5 || toggle.width < 200,
            'the first thing is too low': bottom > free + 0.5,
            'the first thing is covered': [top + 2, bottom - 2].some((y) => !first.contains(document.elementFromPoint(left + width / 2, y)))
        };
        return Object.keys(problems).filter((name) => problems[name]).join('; ');
    }, [TEST, id]);

    async function expectEverySpotInSight(page) {
        await openDecorate(page);
        for (const { id } of FULL.spots) {
            await spot(page, id).click();
            await expect.poll(() => sight(page, id), id).toBe('');
            await page.clock.runFor(600);
        }
    }

    for (const [width, height] of [[390, 650], [320, 568]]) {
        test(`at ${width} × ${height} the picture, the spot and the first thing are visible together`, async ({ page }, testInfo) => {
            test.skip(testInfo.project.name !== 'phone', 'phone layout');
            await page.setViewportSize({ width, height });
            await openWide(page, { data: FULL });
            await expectEverySpotInSight(page);
        });
    }

    // Every rule that takes something from the room's shape. In a square room each gives the same without it.
    for (const { name, project, size: [width, height], frameWidth, spotGap } of [
        { name: 'on a phone', project: 'phone', size: [390, 844], frameWidth: 390 - 58, spotGap: 18 },
        { name: 'on a phone on its side, half the window high with its button', project: 'phone', size: [667, 375], frameWidth: ((375 / 2 - 50) * 16) / 9, spotGap: 18 },
        { name: 'in a small computer window', project: 'chrome', size: [769, 800], frameWidth: ((800 * 0.28 - 50) * 16) / 9, spotGap: 24 },
        { name: 'in a small and high computer window, as wide as the page', project: 'chrome', size: [769, 1100], frameWidth: 437, spotGap: 24 },
        { name: 'in a small and low computer window, never lower than 150 px', project: 'chrome', size: [900, 520], frameWidth: (150 * 16) / 9, spotGap: 24 }
    ]) {
        test(`${name} the picture has the room's shape, and rows stop below it`, async ({ page }, testInfo) => {
            test.skip(testInfo.project.name !== project, `${project} layout`);
            await page.setViewportSize({ width, height });
            await openWide(page);
            const near = (actual, expected) => expect(Math.abs(actual - expected), `${actual} for ${expected}`).toBeLessThan(0.6);
            const marginOf = (locator) => locator.evaluate((el) => parseFloat(getComputedStyle(el).scrollMarginTop));
            const headerHeight = (await box(page.locator('.site-header'))).height;
            const frame = await box(part(page, TEST, 'frame'));
            const frameHeight = (frameWidth * 1530) / 2720;
            near(frame.width, frameWidth);
            near(frame.height, frameHeight);
            // 50: the button below the picture, and the space above it.
            if (project === 'phone') near(await marginOf(panel(page, TEST).locator('[data-heart-row]').first()), headerHeight + frameHeight + 50 + 24);
            await openDecorate(page);
            near(await marginOf(spot(page, 'floor-1')), headerHeight + frameHeight + 50 + spotGap);
            near(await marginOf(part(page, TEST, 'decorate').locator('[data-decor="done"]')), headerHeight + frameHeight + 50 + 24);
        });
    }

    test('on a narrow computer window too, in one column', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'chrome', 'desktop layout');
        await page.setViewportSize({ width: 769, height: 800 });
        await openWide(page, { data: FULL });
        const frame = await box(part(page, TEST, 'frame'));
        expect(frame.width).toBeGreaterThan(300); // nearly as on a phone
        expect(await below(part(page, TEST, 'sprint'), part(page, TEST, 'look'))).toBeCloseTo(12, 0);
        expect(await below(part(page, TEST, 'projects'), part(page, TEST, 'sprint'))).toBeGreaterThan(0);
        await expectEverySpotInSight(page);
        expect(await shownThoughHidden(page)).toEqual([]);

        // Pinned right below the site's header, on a solid strip that hides the rows behind it.
        const picture = panel(page, TEST).locator('.heart-room__picture');
        expect(await below(picture, page.locator('.site-header'))).toBeCloseTo(0, 0);
        expect((await box(part(page, TEST, 'frame'))).top - (await box(picture)).top).toBeCloseTo(6, 0);
        await expect(picture).toHaveCSS('background-color', 'rgb(62, 53, 47)');
        await expect(picture).toHaveCSS('z-index', '2');
    });

    test("in a small computer window the timer's start button is in the window, and a sprint keeps the picture's size", async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'chrome', 'desktop layout');
        await page.setViewportSize({ width: 769, height: 800 });
        await openWide(page);
        for (const width of [769, 900, 999]) {
            await page.setViewportSize({ width, height: 800 });
            await expect(start(page), `${width} px`).toBeInViewport({ ratio: 1 });
            expect((await box(part(page, TEST, 'frame'))).width, `${width} px`).toBeGreaterThan(300);
        }
        await expect(panel(page, TEST).locator('.heart-sprint__book')).toBeVisible(); // it stands above the button
        expect(await shownThoughHidden(page)).toEqual([]);
        const { left, width } = await box(part(page, TEST, 'frame'));
        expect((await box(part(page, TEST, 'look'))).left).toBeCloseTo(left, 0); // the frame is narrower than the page
        await start(page).click();
        await expect(sprint(page, TEST, 'end')).toBeInViewport({ ratio: 1 });
        await expect(part(page, TEST, 'frame')).toBeInViewport({ ratio: 1 });
        expect((await box(part(page, TEST, 'frame'))).width).toBeCloseTo(width, 0);
        expect(await shownThoughHidden(page)).toEqual([]);
    });

    test('a larger phone on its side keeps the picture beside the timer, also in a sprint', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'phone', 'touch');
        await page.setViewportSize({ width: 844, height: 390 });
        await openWide(page);
        await start(page).click();
        await expect(sprint(page, TEST, 'heading')).toHaveText('Reading');
        await expect(sprint(page, TEST, 'heading')).toBeInViewport({ ratio: 1 });
        await expect(sprint(page, TEST, 'end')).toBeInViewport({ ratio: 1 });
        const [frame, timer] = [await box(part(page, TEST, 'frame')), await box(part(page, TEST, 'sprint'))];
        expect(timer.left).toBeGreaterThan(frame.right);
        expect(frame.width).toBeGreaterThan(220);
        await expect(part(page, TEST, 'frame')).toBeInViewport({ ratio: 1 });
        // The page scrolls to the timer's heading, in any room: 3 px of the picture's edge lie behind the header.
        expect(await below(part(page, TEST, 'frame'), page.locator('.site-header'))).toBeGreaterThan(-5);
    });

    test('Look closer covers no part of the picture, and Skip neither', async ({ page }) => {
        await openWide(page, { shown: [] });
        const expectBelow = async (name) => {
            const button = part(page, TEST, name);
            await expect(button).toBeVisible();
            expect(await below(button, part(page, TEST, 'frame'))).toBeGreaterThanOrEqual(0);
            expect((await box(button)).height).toBeGreaterThanOrEqual(43.5);
            expect((await box(part(page, TEST, 'controls'))).height).toBeCloseTo(44, 1); // with the 6 above it, the 50 of the CSS
        };
        await expectBelow('look');
        await part(page, TEST, 'look').click();
        await expect(part(page, TEST, 'look')).toHaveText('Whole room');
        await expectBelow('look');

        // With motion, a repair plays and offers Skip.
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.evaluate(() => {
            const decor = JSON.parse(localStorage.getItem('roomDecor'));
            localStorage.setItem('roomDecor', JSON.stringify({ ...decor, shownRepairs: [] }));
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForAppReady(page);
        await expectBelow('skip');
        const { height } = await box(part(page, TEST, 'controls'));
        await part(page, TEST, 'skip').click();
        await expectBelow('look');
        expect((await box(part(page, TEST, 'controls'))).height).toBeCloseTo(height, 1);
    });

    test('in a square room the button lies over the picture', async ({ page }) => {
        await addTestRoom(page);
        await open(page, TEST);
        const offset = () => part(page, TEST, 'look').evaluate((button) => { // both at once: the page may still be moving
            const [inner, outer] = [button, button.closest('.heart-frame')].map((el) => el?.getBoundingClientRect());
            return outer && [inner.top - outer.top, inner.left - outer.left].map(Math.round);
        });
        await expect.poll(offset).toEqual([11, 11]);
    });

    test("the timer's start button is in the window at 1280 × 800, with the projects below the picture", async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'chrome', 'desktop layout');
        await page.setViewportSize({ width: 1280, height: 800 });
        await openWide(page);
        await expect(start(page)).toBeInViewport({ ratio: 1 });
        const [frame, timer, projects] = await Promise.all(['frame', 'sprint', 'projects'].map((name) => box(part(page, TEST, name))));
        expect(frame.width).toBeGreaterThan(600);
        expect(frame.width / frame.height).toBeCloseTo(16 / 9, 1);
        expect(timer.left).toBeGreaterThan(frame.right);
        expect(timer.top).toBeCloseTo(frame.top, 0);
        expect(projects.left).toBeCloseTo(frame.left, 0);
        expect(projects.width).toBeCloseTo(frame.width, 0);
        expect(await below(part(page, TEST, 'projects'), part(page, TEST, 'look'))).toBeGreaterThan(0);

        // The picture keeps its size in Decorate, which stands beside it, and while reading.
        await openDecorate(page);
        expect((await box(part(page, TEST, 'frame'))).width).toBeCloseTo(frame.width, 0);
        const [decorate, places] = [await box(part(page, TEST, 'decorate')), await box(part(page, TEST, 'places'))];
        expect(decorate.left).toBeGreaterThan(frame.right);
        expect([places.left, places.width]).toEqual([decorate.left, decorate.width]);
        await spot(page, 'wall-1').click();
        await expect.poll(() => sight(page, 'wall-1')).toBe('');
        await page.clock.runFor(600);
        await part(page, TEST, 'decorate').locator('[data-decor="done"]').click();
        await page.clock.runFor(600);
        await start(page).click();
        await expect(sprint(page, TEST, 'end')).toBeInViewport({ ratio: 1 });
        expect((await box(part(page, TEST, 'frame'))).width).toBeCloseTo(frame.width, 0);
    });

    test('beside a high timer the projects still follow right below the picture', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'chrome', 'desktop layout');
        await page.setViewportSize({ width: 1000, height: 800 });
        await openWide(page);
        await part(page, TEST, 'sprint').evaluate((el) => { el.style.minHeight = '900px'; }); // as with many atmospheres
        const [look, timer, projects] = [
            await box(part(page, TEST, 'look')), await box(part(page, TEST, 'sprint')), await box(panel(page, TEST).locator('.heart-room__projects'))
        ];
        expect(timer.bottom).toBeGreaterThan(projects.bottom + 100);
        expect(projects.top - look.bottom).toBeCloseTo(20, 0); // the space between the parts
    });

    test('Tab goes from the timer to the projects', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'chrome', 'keyboard');
        await openWide(page);
        await start(page).focus();
        await page.keyboard.press('Tab'); // the heading's own link, which the site gives each heading
        await expect(panel(page, TEST).locator('.heart-room__projects .heart-room__title a')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(panel(page, TEST).locator('[data-heart-row]').first()).toBeFocused();
        // Before the timer come the picture's own outlines, and then the button below it.
        await part(page, TEST, 'look').focus();
        await page.keyboard.press('Shift+Tab');
        await expect(panel(page, TEST).locator('.heart-outline').last()).toBeFocused();
    });

    test('on a phone a sprint starts right below the picture, with End early in sight', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'phone', 'phone layout');
        await page.setViewportSize({ width: 320, height: 568 });
        await openWide(page);
        await start(page).click();
        await expect(part(page, TEST, 'controls')).toBeHidden();
        const heading = sprint(page, TEST, 'heading');
        await expect(heading).toHaveText('Reading');
        const picture = panel(page, TEST).locator('.heart-room__picture');
        await expect.poll(() => below(heading, picture)).toBeGreaterThanOrEqual(0);
        expect(await below(heading, picture)).toBeLessThan(40); // no gap where the button stood
        const margin = await heading.evaluate((el) => parseFloat(getComputedStyle(el).scrollMarginTop));
        const [header, frame] = [await box(page.locator('.site-header')), await box(part(page, TEST, 'frame'))];
        expect(margin).toBeCloseTo(header.height + frame.height + 24, 0);
        expect((await box(sprint(page, TEST, 'end'))).bottom).toBeLessThanOrEqual((await box(page.locator('.bottom-bar'))).top);
    });
});
