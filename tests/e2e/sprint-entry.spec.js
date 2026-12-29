const { test, expect, waitForAppReady } = require('./fixtures');
const { seed, serveArt } = require('./helpers/heartRoom');

/**
 * The ways to a reading sprint outside the room: Today's box, the ＋ sheet and the small clock that
 * follows the player. A sprint is started through the site's own session, as in
 * sprint-session.spec.js; the clock is Playwright's, one for every tab of a test.
 */
const SHEET = 'character-sheet.html';
const TITLE = "Keeper's Character Sheet | Tome of Secrets";
const EVENING = new Date(2026, 11, 26, 20, 0);
const SECTIONS = ['today', 'quests', 'inventory', 'library', 'restoration', 'campaigns',
    'external-curriculum', 'character', 'abilities', 'environment', 'archived', 'finished'];

const isPhone = (testInfo) => testInfo.project.name === 'phone';
const clock = (page) => page.locator('[data-sprint-clock-link]');
const room = (page) => page.locator('[data-tab-panel="heart"]');
const todayBox = (page) => page.locator('#today-sprint');
const todayLink = (page) => todayBox(page).locator('[data-quick-action]'); // anchor.js adds a link to the heading
const plusAction = (page) => page.locator('#plus-sheet').getByRole('link', { name: /Start a reading sprint/ });
const sprint = (page, name) => room(page).locator(`[data-sprint="${name}"]`);
const heading = (page) => sprint(page, 'heading');
const record = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('runningSprint')));
const said = (page) => page.evaluate(() => window.sprintSaid.filter(Boolean));

async function open(page, section = 'today') {
    await page.goto(`${SHEET}#${section}`);
    await waitForAppReady(page);
}

async function goTo(page, section) {
    await page.evaluate((id) => { window.location.hash = id; }, section);
    await expect(page.locator(`[data-tab-panel="${section}"]`)).toBeVisible();
}

async function openPlus(page) {
    await page.locator('[data-sheet-open="plus-sheet"]:visible').click();
    await expect(plusAction(page)).toBeVisible();
}

/** Start with the real session code, then let the page's own session notice (as on a return). */
async function start(page, plannedMinutes = 25) {
    expect(await page.evaluate(async (minutes) => {
        const { createSprintSession } = await import('/assets/js/services/sprintSession.js');
        const { StateAdapter } = await import('/assets/js/character-sheet/stateAdapter.js');
        const { characterState } = await import('/assets/js/character-sheet/state.js');
        const session = createSprintSession({ stateAdapter: new StateAdapter(characterState), getForcedBuffIds: () => [] });
        const started = session.start({ plannedMinutes: minutes, atmospheres: [], book: null });
        session.destroy();
        window.dispatchEvent(new Event('focus'));
        return started;
    }, plannedMinutes)).toEqual({ ok: true });
}

/** Two taps on the same spot, as fast as they come: real touches on the phone. */
async function doubleTap(page, locator, testInfo) {
    await locator.click({ trial: true }); // waits until it stands still: the sheet slides in
    const box = await locator.boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    if (isPhone(testInfo)) {
        await page.touchscreen.tap(x, y);
        await page.touchscreen.tap(x, y);
    } else {
        await page.mouse.dblclick(x, y);
    }
}

/**
 * Put a button over the whole room, so that the second tap has something to press wherever it
 * lands: the place of Start reading differs per screen. It counts its presses.
 */
const coverRoom = (page) => page.evaluate(() => {
    window.pressed = 0;
    const cover = document.createElement('button');
    cover.type = 'button';
    cover.dataset.cover = '';
    cover.style.cssText = 'position:fixed;inset:0;z-index:5000;opacity:0.2';
    cover.addEventListener('click', () => { window.pressed += 1; });
    document.querySelector('[data-tab-panel="heart"]').append(cover);
});
const pressed = (page) => page.evaluate(() => window.pressed);

/** One tap at the middle of an element, scrolled into view, whatever is ready for it: a finger on the phone. */
async function tapNow(page, locator, testInfo) {
    await locator.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await locator.boundingBox();
    const point = [x + width / 2, y + height / 2];
    if (isPhone(testInfo)) await page.touchscreen.tap(...point);
    else await page.mouse.click(...point);
}

/** Whether what is drawn at the element's middle is the element itself. */
const isOnTop = (locator) => locator.evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
});

let art;
test.beforeEach(async ({ page, context }) => {
    art = await serveArt(context);
    await seed(page);
    await context.addInitScript(() => {
        window.sprintSaid = [];
        new MutationObserver((changes) => {
            for (const { target, addedNodes } of changes) {
                if (target.dataset?.sprintClockLive !== undefined && addedNodes.length) window.sprintSaid.push(addedNodes[0].textContent);
            }
        }).observe(document, { childList: true, subtree: true });
    });
    await page.clock.install({ time: EVENING });
});

test.describe('ways in', () => {
    test("Today's box opens the room, and Back returns to Today", async ({ page }) => {
        await open(page);
        await expect(todayBox(page)).toContainText('0 points saved');
        expect((await todayLink(page).boundingBox()).height).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
        await todayLink(page).click();
        await expect(room(page)).toBeVisible();
        await expect(page).toHaveURL(/#heart$/);
        await expect(heading(page)).toBeFocused();
        await expect(heading(page)).toBeInViewport();
        expect(await isOnTop(heading(page))).toBe(true); // not behind the header or the pinned picture
        expect(await record(page)).toBeNull(); // it opens the setup and starts nothing

        await page.goBack();
        await expect(page.locator('[data-tab-panel="today"]')).toBeVisible();
    });

    test('＋ on another section opens the room, and Back returns to the same place', async ({ page }) => {
        await open(page, 'environment');
        await page.evaluate(() => window.scrollTo(0, 400));
        await openPlus(page);
        await expect(page.locator('#plus-sheet .quick-action').first()).toContainText('Read in the Heart of the Library');
        await plusAction(page).click();
        await expect(page.locator('#plus-sheet')).toBeHidden();
        await expect(room(page)).toBeVisible();
        await expect(heading(page)).toBeFocused();
        expect(await isOnTop(heading(page))).toBe(true);
        expect(await record(page)).toBeNull();

        await page.goBack();
        await expect(page.locator('[data-tab-panel="environment"]')).toBeVisible();
        expect(await page.evaluate(() => window.scrollY)).toBe(400);
    });

    test('a double tap on the ＋ action, Today or the clock presses nothing in the room', async ({ page }, testInfo) => {
        await open(page);
        await coverRoom(page);
        const doubleTapInto = async (locator) => {
            await doubleTap(page, locator, testInfo);
            await expect(room(page)).toBeVisible();
            await page.clock.runFor(50);
            expect(await pressed(page)).toBe(0);
            // Later the same spot is a button like any other: the cover was really under the finger.
            await page.clock.runFor(600);
            await page.locator('[data-cover]').click();
            expect(await pressed(page)).toBe(1);
            await page.evaluate(() => { window.pressed = 0; });
        };
        await doubleTapInto(todayLink(page));
        await goTo(page, 'quests');
        await openPlus(page);
        await doubleTapInto(plusAction(page));
        expect(await record(page)).toBeNull();

        await goTo(page, 'quests');
        await start(page);
        await expect(clock(page)).toBeVisible();
        await doubleTapInto(clock(page));
        expect((await record(page)).endedAt).toBeNull();
    });

    for (const from of ['＋', 'Today']) {
        test(`the second tap of a double tap on ${from} does not press the real Start reading`, async ({ page }, testInfo) => {
            await page.emulateMedia({ reducedMotion: 'reduce' }); // the page scrolls to the top at once
            await open(page);
            if (from === '＋') await openPlus(page);
            const way = from === '＋' ? plusAction(page) : todayLink(page);
            await way.click({ trial: true });
            await page.clock.pauseAt(new Date(EVENING.getTime() + 5 * 60_000)); // the second tap comes at once
            await tapNow(page, way, testInfo);
            await expect(heading(page)).toHaveText('Read here');
            await tapNow(page, sprint(page, 'start'), testInfo);
            await expect(heading(page)).toHaveText('Read here');
            expect(await record(page)).toBeNull();

            await page.clock.runFor(600);
            await tapNow(page, sprint(page, 'start'), testInfo); // on purpose
            await expect(heading(page)).toHaveText('Reading');
            // Nor does the second half of this one press End early.
            await tapNow(page, sprint(page, 'end'), testInfo);
            await expect(heading(page)).toHaveText('Reading');
            expect((await record(page)).endedAt).toBeNull();
        });
    }

    test('from Today to the room and back: a whole sprint through the real buttons', async ({ page }) => {
        await open(page);
        await todayLink(page).click();
        await expect(heading(page)).toHaveText('Read here');
        await expect(heading(page)).toBeFocused();
        await page.clock.runFor(600);
        await sprint(page, 'start').click();
        await expect(heading(page)).toHaveText('Reading');
        await expect(clock(page)).toBeHidden();
        await page.clock.runFor(600);

        await goTo(page, 'library');
        await expect(clock(page)).toHaveText(/2[45]:\d\d/);
        await clock(page).click();
        await expect(heading(page)).toHaveText('Reading');
        await expect(clock(page)).toBeHidden();
        await page.clock.runFor(600);

        await goTo(page, 'quests');
        await page.clock.fastForward('25:01');
        await expect(clock(page)).toContainText('Sprint finished');
        await expect(page).toHaveTitle('Sprint finished');
        await clock(page).click();
        await expect(heading(page)).toHaveText('You read for 25 minutes');
        await expect(sprint(page, 'points')).toHaveText('+30 points');
        await page.clock.runFor(600);
        await sprint(page, 'again').click();
        await expect(heading(page)).toHaveText('Read here');
        await expect(page).toHaveTitle(TITLE);
        await goTo(page, 'today');
        await expect(todayBox(page)).toContainText('30 points saved');
    });

    test('under a minute the room, the clock, Today and the title all say it ended', async ({ page, context }) => {
        const other = await context.newPage();
        await open(other);
        await open(page, 'heart');
        await sprint(page, 'start').click();
        await expect(clock(other)).toBeVisible();
        await page.clock.runFor(20_000);
        await sprint(page, 'end').click();
        await expect(heading(page)).toHaveText('Sprint ended');
        await expect(clock(other)).toContainText('Sprint ended');
        await expect(clock(other)).toHaveAccessibleName('Sprint ended. Go to the room');
        await expect(todayBox(other)).toContainText('Sprint ended');
        for (const tab of [page, other]) await expect(tab).toHaveTitle('Sprint ended');
    });

    test('＋ on a Rules page goes to the room; that page has no clock, and the sprint runs on', async ({ page }) => {
        await open(page);
        await start(page);
        await expect(clock(page)).toHaveText(/25:00|24:5\d/);
        await page.goto('rewards.html');
        await waitForAppReady(page);
        await expect(page.locator('[data-sprint-clock]')).toHaveCount(0);
        await expect(page).not.toHaveTitle(/Reading|Sprint/);
        await page.clock.fastForward('10:00');

        await openPlus(page);
        await plusAction(page).click();
        await expect(page).toHaveURL(/character-sheet\.html#heart$/);
        await waitForAppReady(page);
        await expect(room(page)).toBeVisible();
        await expect(page).toHaveTitle(/^1[45]:\d\d · Reading$/);
    });

    test('the keyboard alone: a held Enter opens the room and presses nothing there', async ({ page }, testInfo) => {
        test.skip(isPhone(testInfo), 'keyboard');
        await open(page);
        await page.locator('[data-sheet-open="plus-sheet"]:visible').focus();
        await page.keyboard.press('Enter');
        await expect(plusAction(page)).toBeVisible();
        await page.keyboard.press('Tab'); // from Close to the first action
        await expect(plusAction(page)).toBeFocused();
        for (let i = 0; i < 4; i += 1) await page.keyboard.down('Enter'); // auto-repeat
        await page.keyboard.up('Enter');
        await expect(room(page)).toBeVisible();
        await expect(heading(page)).toBeFocused();
        await expect(page.locator('#plus-sheet')).toBeHidden();
        expect(await record(page)).toBeNull();

        // The clock is reached with Tab, shows its focus, and opens the room.
        await goTo(page, 'archived');
        await start(page);
        await expect(clock(page)).toBeVisible();
        await page.locator('[data-tab-panel="archived"]').evaluate((panel) => { panel.tabIndex = -1; panel.focus(); });
        const isFocused = () => clock(page).evaluate((el) => el === document.activeElement);
        for (let i = 0; i < 60 && !await isFocused(); i += 1) await page.keyboard.press('Tab');
        await expect(clock(page)).toBeFocused();
        expect(await clock(page).evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
        for (let i = 0; i < 3; i += 1) await page.keyboard.down('Enter');
        await page.keyboard.up('Enter');
        await expect(room(page)).toBeVisible();
        await expect(clock(page)).toBeHidden();
        expect((await record(page)).endedAt).toBeNull();
    });
});

test.describe('the clock', () => {
    test('shows on every section but the room, and the title goes with it', async ({ page }) => {
        await open(page);
        await expect(clock(page)).toBeHidden();
        await expect(page).toHaveTitle(TITLE);
        await start(page);
        for (const section of SECTIONS) {
            await goTo(page, section);
            await expect(clock(page), section).toBeVisible();
        }
        await goTo(page, 'heart');
        await expect(clock(page)).toBeHidden();
        await expect(page).toHaveTitle(/^2[45]:\d\d · Reading$/);
        await goTo(page, 'today');
        await expect(todayLink(page)).toHaveText('Back to the room');
        await expect(todayBox(page)).toContainText(/2[45]:\d\d left/);
        await expect(clock(page)).toHaveAccessibleName('Reading sprint, 25 minutes left. Go to the room');
    });

    test('a sprint that ends on Quests: clock, title and one announcement; the clock opens the room', async ({ page }) => {
        await open(page, 'quests');
        await start(page);
        await page.clock.runFor(5000);
        expect(await said(page)).toEqual(['Reading sprint started, 25 minutes.']);
        await page.clock.fastForward('25:00');
        await expect(clock(page)).toContainText('Sprint finished');
        await expect(page).toHaveTitle('Sprint finished');
        await page.clock.runFor(5000);
        expect(await said(page)).toEqual([
            'Reading sprint started, 25 minutes.', 'Sprint finished. 25 minutes read, 30 points.'
        ]);

        await goTo(page, 'today');
        await expect(todayLink(page)).toHaveText('See your sprint');
        await clock(page).click();
        await expect(room(page)).toBeVisible();

        // Closed, as the room's finished screen does: everything is as before, with the points.
        await page.evaluate(() => {
            localStorage.removeItem('runningSprint');
            window.dispatchEvent(new Event('focus'));
        });
        await expect(page).toHaveTitle(TITLE);
        await goTo(page, 'today');
        await expect(clock(page)).toBeHidden();
        await expect(todayBox(page)).toContainText('30 points saved');
    });

    test('a reload shows the right time and announces nothing twice', async ({ page }) => {
        await open(page, 'quests');
        await start(page);
        await page.clock.fastForward('10:00');
        await page.reload();
        await waitForAppReady(page);
        await expect(clock(page)).toHaveText(/1[45]:\d\d/);
        await page.clock.runFor(2000);
        expect(await said(page)).toEqual([]);

        await page.clock.fastForward('15:00');
        await expect(clock(page)).toContainText('Sprint finished');
        await expect.poll(() => said(page)).toEqual(['Sprint finished. 25 minutes read, 30 points.']);
        await page.reload();
        await waitForAppReady(page);
        await expect(clock(page)).toContainText('Sprint finished');
        await expect(page).toHaveTitle('Sprint finished');
        await page.clock.runFor(2000);
        expect(await said(page)).toEqual([]);
    });

    test('a second tab shows the same sprint, from its start to its end', async ({ page, context }) => {
        const other = await context.newPage();
        await open(other, 'library');
        await open(page, 'quests');
        await expect(clock(other)).toBeHidden();
        await start(page);
        await expect(clock(other)).toHaveText(/25:00|24:5\d/);
        await page.clock.fastForward('10:00'); // both tabs
        for (const tab of [page, other]) await expect(clock(tab)).toHaveText(/1[45]:\d\d/);
        await page.clock.fastForward('15:01');
        for (const tab of [page, other]) {
            await expect(clock(tab)).toContainText('Sprint finished');
            await expect(tab).toHaveTitle('Sprint finished');
        }
    });

    test('after a locked phone the clock is right at once', async ({ page }) => {
        await open(page, 'quests');
        await start(page);
        await page.clock.pauseAt(new Date(EVENING.getTime() + 60_000));
        await expect(clock(page)).toHaveText(/24:\d\d/);
        // The time moves, and no timer runs.
        await page.clock.setSystemTime(new Date(EVENING.getTime() + 20 * 60_000));
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await expect(clock(page)).toHaveText(/5:\d\d/);
        await expect(page).toHaveTitle(/^5:\d\d · Reading$/);
    });

    test('a sprint that ends in a background tab is announced once, on return', async ({ page }) => {
        await open(page, 'quests');
        await start(page);
        await page.clock.runFor(1000);
        // Headless tabs always count as visible, so the page is told otherwise. Its timers run on.
        const see = (state) => page.evaluate((value) => {
            Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
            document.dispatchEvent(new Event('visibilitychange'));
        }, state);
        await see('hidden');
        await page.clock.fastForward('25:01');
        await expect(page).toHaveTitle('Sprint finished');
        expect(await said(page)).toEqual(['Reading sprint started, 25 minutes.']);

        const both = ['Reading sprint started, 25 minutes.', 'Sprint finished. 25 minutes read, 30 points.'];
        await see('visible');
        await expect.poll(() => said(page)).toEqual(both);
        await see('hidden');
        await see('visible');
        await page.clock.runFor(2000);
        expect(await said(page)).toEqual(both);
    });

    test('never covers the end of the page, and stays behind a sheet', async ({ page }, testInfo) => {
        await open(page, 'quests');
        await start(page);
        const box = await clock(page).boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
        const { width, height } = page.viewportSize();
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        const floor = isPhone(testInfo) ? (await page.locator('.bottom-bar').boundingBox()).y : height;
        expect(box.y + box.height).toBeLessThanOrEqual(floor);
        expect(await isOnTop(clock(page))).toBe(true);
        if (isPhone(testInfo)) {
            const plus = await page.locator('.bottom-bar__plus').boundingBox();
            expect(box.x > plus.x + plus.width || box.y + box.height <= plus.y).toBe(true);
        }

        for (const section of ['quests', 'library', 'today']) {
            await goTo(page, section);
            await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
            const end = await page.locator('.shell-main > footer').boundingBox();
            expect(end.y + end.height, `${section}: the end of the page`).toBeLessThanOrEqual(box.y);
        }

        // A control scrolled into view, as Tab does, lands clear of the clock too.
        await goTo(page, 'quests');
        const covered = await page.evaluate(() => {
            const pill = document.querySelector('[data-sprint-clock-link]').getBoundingClientRect();
            return [...document.querySelectorAll('[data-tab-panel="quests"] :is(button, a, select, input)')]
                .filter((el) => el.checkVisibility() && el.getBoundingClientRect().height < 200)
                .filter((el) => {
                    window.scrollTo({ top: 0, behavior: 'instant' });
                    el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
                    const r = el.getBoundingClientRect();
                    return r.bottom > pill.top && r.top < pill.bottom && r.right > pill.left && r.left < pill.right;
                }).map((el) => el.outerHTML.slice(0, 80));
        });
        expect(covered).toEqual([]);

        await openPlus(page);
        expect(await isOnTop(clock(page))).toBe(false);
    });

    test('without any picture the box, the clock and the way to the room work', async ({ page }) => {
        art.fail = true;
        await open(page);
        await start(page, 15);
        await expect(clock(page)).toHaveText(/15:00|14:5\d/);
        await clock(page).click();
        await expect(room(page)).toBeVisible();
        await goTo(page, 'today');
        await page.clock.fastForward('15:01');
        await expect(clock(page)).toContainText('Sprint finished');
        await todayLink(page).click();
        await expect(room(page)).toBeVisible();
    });

    test('reduced motion: nothing about the clock or the way in moves', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await open(page);
        await start(page);
        expect(await clock(page).evaluate((el) => {
            const { animationName, transitionDuration } = getComputedStyle(el);
            return { animationName, transitionDuration };
        })).toEqual({ animationName: 'none', transitionDuration: '0s' });
        await page.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }));
        await openPlus(page);
        await plusAction(page).click();
        await expect(room(page)).toBeVisible();
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        await expect(heading(page)).toBeFocused();
    });

    test('saving the sheet stores nothing about the sprint in it', async ({ page }) => {
        await open(page);
        await start(page);
        await page.evaluate(() => document.getElementById('character-sheet')
            .dispatchEvent(new Event('submit', { cancelable: true })));
        await expect(page.locator('#save-indicator')).not.toHaveClass(/hidden/);
        const saved = await page.evaluate(() => localStorage.getItem('characterSheet'));
        expect(saved).toBeTruthy();
        expect(saved).not.toMatch(/sprint/i);
    });
});
