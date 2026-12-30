const { test, expect, waitForAppReady } = require('./fixtures');
const { inDatabase } = require('./helpers/database');
const { seed, serveArt } = require('./helpers/heartRoom');

/**
 * Walking into the Heart of the Library from the map, and back: the zoom and what may interrupt it,
 * the taps that follow the first one, focus, and whatever was going on in the room. The map and
 * the room themselves have their own specs.
 *
 * The clock is Playwright's. It keeps running between jumps; the map's CSS transition follows real time.
 */

const SHEET = 'character-sheet.html';
const EVENING = new Date(2026, 11, 26, 20, 0); // the browser runs in the same time zone as the tests

const DOORS = 'restore-grand-entrance';
const DESK = 'repair-front-desk';
const ALL = [DOORS, DESK, 'create-cozy-nooks', 'restore-main-catalog', 'polish-grand-chandelier'];

const isPhone = () => test.info().project.name === 'phone';
function onlyOn(testInfo, project) {
    test.skip(testInfo.project.name !== project, `${project} only`);
}

const section = (page) => page.locator('[data-tab-panel="restoration"]');
const library = (page, name) => section(page).locator(`[data-library="${name}"]`);
const frame = (page) => library(page, 'map');
const mapHeart = (page) => frame(page).locator('[data-map-heart]');
const heading = (page) => library(page, 'heading');
const room = (page) => page.locator('[data-tab-panel="heart"]');
const part = (page, name) => room(page).locator(`[data-heart="${name}"]`);
const sprint = (page, name) => part(page, 'sprint').locator(`[data-sprint="${name}"]`);
const clock = (page) => page.locator('[data-sprint-clock-link]');

const stored = (page, key) => page.evaluate((name) => JSON.parse(localStorage.getItem(name)), key);
const passClickGuard = (page) => page.clock.runFor(600);

async function setUp(page, save = {}) {
    const art = { map: await serveArt(page, 'library-map/v1'), room: await serveArt(page) };
    await seed(page, save);
    await page.clock.install({ time: EVENING });
    return art;
}

async function open(page, hash) {
    await page.goto(`${SHEET}#${hash}`, { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await sectionIsStill(page, hash);
}

/** A section slides into place when it opens (tabs.css): nothing may be measured before that ends. */
const sectionIsStill = (page, id) => page.locator(`[data-tab-panel="${id}"]`)
    .evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));

async function backToMap(page) {
    await page.goBack();
    await expect(page).toHaveURL(/#restoration$/);
    await sectionIsStill(page, 'restoration');
}

async function tap(page, [x, y]) {
    if (isPhone()) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
}

const middleOf = async (locator) => {
    const { x, y, width, height } = await locator.boundingBox();
    return [x + width / 2, y + height / 2];
};
const middleOfHeart = (page) => middleOf(mapHeart(page).locator('.library-map__hit'));

async function enter(page) {
    await mapHeart(page).scrollIntoViewIfNeeded();
    await tap(page, await middleOfHeart(page));
    await expect(room(page)).toBeVisible();
    await expect(page).toHaveURL(/#heart$/);
}

/** From edge to edge, light and still. */
const expectWholeMap = async (page) => {
    await expect(frame(page)).not.toHaveClass(/is-moving|entering/);
    await expect.poll(() => frame(page).evaluate((el) => {
        const { width, left, top } = el.getBoundingClientRect();
        const stack = el.querySelector('.library-map__stack').getBoundingClientRect();
        return {
            veil: getComputedStyle(el.querySelector('.library-map__veil')).opacity,
            isWhole: [stack.width - width, stack.left - left, stack.top - top].every((off) => Math.abs(off) < 0.5)
        };
    })).toEqual({ veil: '0', isWhole: true });
};

/**
 * Leave by `how` 200 ms into the next entrance, timed in the page itself.
 * Resolves with whether the map was still moving then: if not, the test proves nothing.
 */
const leaveDuringZoom = (page, how) => page.evaluateHandle((way) => {
    const map = document.querySelector('[data-library="map"]');
    const left = new Promise((resolve) => {
        const observer = new MutationObserver(() => {
            if (!map.classList.contains('is-moving')) return;
            observer.disconnect();
            const start = document.timeline.currentTime;
            const wait = () => {
                if (document.timeline.currentTime - start < 200) return void requestAnimationFrame(wait);
                resolve(map.classList.contains('is-moving') && map.classList.contains('library-map--entering'));
                if (way === 'back') window.history.back();
                else document.querySelector('.shell-sidebar a[data-nav-section="quests"], nav.bottom-bar a[data-nav-section="quests"]').click();
            };
            wait();
        });
        observer.observe(map, { attributes: true, attributeFilter: ['class'] });
    });
    return { left };
}, how);

test.describe('In by the map, and back', () => {
    test('the room from its top; Back to the same place, with focus on the Heart; Forward', async ({ page }) => {
        await page.setViewportSize({ width: isPhone() ? 390 : 1280, height: 650 });
        await setUp(page);
        await open(page, 'restoration');
        await frame(page).evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top - 90, behavior: 'instant' }));
        const scrollY = await page.evaluate(() => window.scrollY);
        expect(scrollY).toBeGreaterThan(0);

        // Where the page is at the first frame with the room in it: it must not still be scrolling there.
        await page.evaluate(() => {
            window.addEventListener('tos:tabChanged', () => requestAnimationFrame(() => { window.firstY = window.scrollY; }), { once: true });
        });
        await tap(page, await middleOfHeart(page));
        await expect(room(page)).toBeVisible();
        await expect(page).toHaveURL(/#heart$/);
        await expect(section(page)).toBeHidden();
        await expect.poll(() => page.evaluate(() => window.firstY)).toBe(0);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        await expect(page.locator('#main')).toBeFocused();

        await backToMap(page);
        await expectWholeMap(page);
        await expect(mapHeart(page)).toBeFocused();
        expect(Math.abs(await page.evaluate(() => window.scrollY) - scrollY)).toBeLessThanOrEqual(1);
        await expect(heading(page)).toHaveText('The library');

        await page.goForward();
        await expect(room(page)).toBeVisible();
        await page.goBack(); // not entered by the map this time
        await expect(heading(page)).toBeFocused();
    });

    test('Back from another section focuses the heading; a link focuses the content', async ({ page }) => {
        await setUp(page);
        await open(page, 'restoration');
        await expect(page.locator('body')).toBeFocused(); // the first load takes no focus
        await page.evaluate(() => { window.location.hash = 'quests'; });
        await expect(page.locator('[data-tab-panel="quests"]')).toBeVisible();
        await backToMap(page);
        await expect(heading(page)).toBeFocused();

        await enter(page);
        await passClickGuard(page);
        await room(page).getByRole('link', { name: 'Back to Restoration' }).click();
        await expect(section(page)).toBeVisible();
        await expect(page.locator('#main')).toBeFocused();
        await expectWholeMap(page);
    });

    test('Back with a drawer open focuses the heading; a link still focuses the content', async ({ page }) => {
        await setUp(page);
        await open(page, 'restoration');
        const drawer = page.locator('#genre-quests-drawer');
        const openDrawer = async () => {
            await page.evaluate(() => { window.location.hash = 'quests'; });
            await sectionIsStill(page, 'quests');
            await page.getByRole('button', { name: 'View Genre Quests' }).click();
            await expect(drawer.locator(':focus')).toHaveCount(1);
        };
        await openDrawer();
        await backToMap(page);
        await expect(drawer).toBeHidden();
        await expect(heading(page)).toBeFocused();

        await openDrawer();
        await page.evaluate(() => document.querySelector('a[data-nav-section="restoration"]').click());
        await expect(section(page)).toBeVisible();
        await expect(drawer).toBeHidden();
        await expect(page.locator('#main')).toBeFocused();
    });

    for (const how of ['back', 'link']) {
        test(`leaving 200 ms into the zoom (${how}): the player stays there, and the map is whole later`, async ({ page }) => {
            await setUp(page);
            await open(page, 'today');
            await page.evaluate(() => { window.location.hash = 'restoration'; });
            await expect(section(page)).toBeVisible();
            await sectionIsStill(page, 'restoration');
            await mapHeart(page).scrollIntoViewIfNeeded();
            const leaving = await leaveDuringZoom(page, how);
            await tap(page, await middleOfHeart(page));
            expect(await leaving.evaluate(({ left }) => left)).toBe(true);
            const there = how === 'back' ? 'today' : 'quests';
            await expect(page.locator(`[data-tab-panel="${there}"]`)).toBeVisible();
            await page.waitForTimeout(2000);
            await expect(page).toHaveURL(new RegExp(`#${there}$`));
            await expect(room(page)).toBeHidden();

            await page.evaluate(() => { window.location.hash = 'restoration'; });
            await expect(section(page)).toBeVisible();
            await expectWholeMap(page);
            await passClickGuard(page);
            await enter(page);
        });
    }

    test("zoomed on another wing, the Heart's visible edge does nothing; in the whole library it enters", async ({ page }, testInfo) => {
        onlyOn(testInfo, 'phone');
        await setUp(page);
        await open(page, 'restoration');
        await section(page).locator('.library-row[data-go-wing="3"]').press('Enter');
        await expect(frame(page)).not.toHaveClass(/is-moving/);
        await passClickGuard(page);
        await frame(page).evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top - 120, behavior: 'instant' }));
        const edge = await frame(page).evaluate((el) => {
            const map = el.getBoundingClientRect();
            const heart = el.querySelector('[data-map-heart] .library-map__hit').getBoundingClientRect();
            const [left, right] = [Math.max(map.left, heart.left), Math.min(map.right, heart.right)];
            const [top, bottom] = [Math.max(map.top, heart.top), Math.min(map.bottom, heart.bottom)];
            return { width: right - left, x: right - 3, y: (top + bottom) / 2 };
        });
        expect(edge.width).toBeGreaterThan(6); // it is in the picture
        await tap(page, [edge.x, edge.y]);
        await page.waitForTimeout(700);
        await expect(page).toHaveURL(/#restoration$/);
        await expect(heading(page)).toHaveText('The Innovation Spire');

        await library(page, 'whole').click();
        await expect(heading(page)).toHaveText('The library');
        await expect(frame(page)).not.toHaveClass(/is-moving/);
        await passClickGuard(page);
        await enter(page);
    });

    test('dark runs into dark: the room does not fade in from the page, and does by any other way', async ({ page }) => {
        await setUp(page);
        await open(page, 'restoration');
        await page.evaluate(() => {
            window.fades = [];
            window.addEventListener('tos:tabChanged', ({ detail }) => {
                if (detail.tabId === 'heart') window.fades.push(getComputedStyle(document.querySelector('[data-tab-panel="heart"]')).animationName);
            });
        });
        await enter(page);
        await backToMap(page);
        await page.goForward();
        await expect(room(page)).toBeVisible();
        await backToMap(page);
        await section(page).locator('.library-header a[data-nav-section="heart"]').press('Enter');
        await expect(room(page)).toBeVisible();
        expect(await page.evaluate(() => window.fades)).toEqual(['none', 'fadeIn', 'fadeIn']);
    });

    test('a change of screen width during the zoom does not cancel it', async ({ page }) => {
        await setUp(page);
        await open(page, 'restoration');
        // Time enough to change the width in, and still less than the map waits for a transition.
        await page.addStyleTag({ content: '.library-map-frame.is-moving .library-map__stack { transition-duration: 900ms !important; }' });
        await frame(page).evaluate((el) => {
            window.addEventListener('resize', () => { window.wasMoving = el.classList.contains('is-moving'); }, { once: true });
        });
        await mapHeart(page).scrollIntoViewIfNeeded();
        await tap(page, await middleOfHeart(page));
        await page.setViewportSize({ width: isPhone() ? 800 : 700, height: 800 }); // another layout of the section
        await expect(room(page)).toBeVisible();
        await expect(page).toHaveURL(/#heart$/);
        expect(await page.evaluate(() => window.wasMoving)).toBe(true);
        await backToMap(page);
        await expectWholeMap(page);
    });

    for (const pictures of ['aborted', 'held']) {
        test(`with every picture ${pictures}, the Heart still opens`, async ({ page }) => {
            const art = await setUp(page);
            if (pictures === 'aborted') {
                art.map.fail = true;
                art.room.fail = true;
            } else art.map.hold('.webp');
            await open(page, 'restoration');
            await enter(page);
            await expect(sprint(page, 'heading')).toHaveText('Read here');
            await backToMap(page);
            await expectWholeMap(page);
            await expect(mapHeart(page)).toBeFocused();
        });
    }

    test('reduced motion: in at once', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await setUp(page);
        await open(page, 'restoration');
        await page.evaluate(() => {
            window.addEventListener('click', () => {
                setTimeout(() => { window.wasInside = document.body.dataset.section === 'heart'; }, 0);
            }, true);
        });
        await enter(page);
        expect(await page.evaluate(() => window.wasInside)).toBe(true);
    });

    test('the room and the zoomed map after a reload: the room, and the whole library', async ({ page }) => {
        await setUp(page);
        await open(page, 'heart');
        await room(page).getByRole('link', { name: 'Back to Restoration' }).click();
        await expect(heading(page)).toHaveText('The library');
        await expectWholeMap(page);
        await passClickGuard(page);
        await enter(page);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForAppReady(page);
        await expect(room(page)).toBeVisible();

        await backToMap(page);
        await section(page).locator('.library-row[data-go-wing="2"]').press('Enter');
        await expect(heading(page)).toHaveText("Heart's Gallery");
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForAppReady(page);
        await expect(heading(page)).toHaveText('The library');
        await expectWholeMap(page);
    });
});

/* ---- More than one tap ---- */

/** In the setup of the room: start a sprint and go to the map. */
async function startSprint(page) {
    await passClickGuard(page);
    await sprint(page, 'start').click();
    await expect(sprint(page, 'clock')).toBeVisible();
    await page.clock.fastForward('02:00');
    await room(page).getByRole('link', { name: 'Back to Restoration' }).click();
    await expect(section(page)).toBeVisible();
}

/**
 * What can be going on in the room: which screen it opens on, which buttons may come to lie under the
 * finger, and how to get there from the room (`prepare` leaves the player on the map). `camera` is
 * what the hidden camera button says, and `isSeenOnce` that a visit uses it up.
 */
const SAVES = {
    'nothing going on': { screen: 'Read here', buttons: { start: '[data-sprint="start"]', decorate: '[data-heart="decorate-open"]' } },
    'a sprint running': { screen: 'Reading', camera: 'Whole room', buttons: { 'End early': '[data-sprint="end"]' }, prepare: startSprint },
    'a finished sprint waiting': {
        screen: 'You read for 25 minutes',
        camera: 'Whole room',
        isSeenOnce: true,
        buttons: { 'Read again': '[data-sprint="again"]', 'Spend points': '[data-sprint="spend"]' },
        async prepare(page) {
            await startSprint(page);
            await page.clock.fastForward('25:01');
            await expect(clock(page)).toContainText('Sprint finished');
        }
    },
    'two repairs waiting': {
        screen: 'Read here',
        save: { completed: [DOORS, DESK] },
        playsAtOnce: true, // with reduced motion, so there is no Skip and nothing waits
        buttons: { Skip: '[data-heart="skip"]', start: '[data-sprint="start"]', decorate: '[data-heart="decorate-open"]' }
    }
};

/** The second tap this long after the first. At 600 ms the room is there without reduced motion too. */
const TAPS = [
    { gap: 100 }, { gap: 400 }, { gap: 600 },
    { gap: 100, reducedMotion: 'reduce' }, { gap: 400, reducedMotion: 'reduce' },
    { gap: 100, slow: true }, { gap: 400, slow: true }
];

/** Everything a stray tap could change. */
const roomNow = async (page) => ({
    screen: await sprint(page, 'heading').textContent(),
    sprint: await stored(page, 'runningSprint'),
    setup: await stored(page, 'sprintSetup'),
    decor: await stored(page, 'roomDecor'),
    sprints: ((await inDatabase(page, 'readingSprints')) ?? []).length,
    isDecorating: await part(page, 'decorate').isVisible(),
    openProjects: await room(page).locator('.heart-project__row[aria-expanded="true"]').count(),
    said: await page.evaluate(() => window.heartSaid.filter(Boolean)),
    look: await part(page, 'look').textContent(),
    hash: await page.evaluate(() => window.location.hash)
});

/** Lay the map over the page so that the Heart's middle is at a point of the screen. */
async function putHeartAt(page, [x, y]) {
    await page.evaluate(() => document.getElementById('test-place')?.remove());
    const place = (left, top) => page.evaluate((css) => {
        const style = document.getElementById('test-place') || document.head.appendChild(document.createElement('style'));
        style.id = 'test-place';
        style.textContent = css;
    }, `.library-layout__map { position: fixed !important; z-index: 5000; margin: 0 !important; width: 390px; left: ${left}px; top: ${top}px; }`);
    await place(0, 0);
    await expectWholeMap(page); // it has taken its new width
    const [heartX, heartY] = await middleOfHeart(page);
    await place(x - heartX, y - heartY);
    const [nowX, nowY] = await middleOfHeart(page);
    expect(Math.hypot(nowX - x, nowY - y)).toBeLessThan(1);
}

test.describe('A double tap on the Heart', () => {
    // Tall enough that every one of the buttons is on the screen when the room opens at its top.
    test.beforeEach(({ page }) => page.setViewportSize({ width: isPhone() ? 390 : 1280, height: 1500 }));

    for (const [name, { screen, camera = 'Look closer', buttons, save, prepare, isSeenOnce, playsAtOnce }] of Object.entries(SAVES)) {
        for (const [buttonName, selector] of Object.entries(buttons)) {
            test(`${name}, over ${buttonName}: only enters`, async ({ page }) => {
                test.setTimeout(90_000);
                await setUp(page, save);
                await open(page, prepare ? 'heart' : 'restoration');
                const button = room(page).locator(selector);
                const devtools = await page.context().newCDPSession(page);
                const underFinger = (spot) => page.evaluate(([[x, y], wanted]) =>
                    Boolean(document.elementFromPoint(x, y)?.closest(wanted)), [spot, selector]);

                // Once by the link, to learn where the button is.
                await prepare?.(page);
                await passClickGuard(page);
                await section(page).locator('.library-header a[data-nav-section="heart"]').press('Enter');
                await expect(button).toBeVisible();
                await sectionIsStill(page, 'heart');
                await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
                const spot = await middleOf(button);
                expect(await underFinger(spot)).toBe(true);

                for (const { gap, reducedMotion = 'no-preference', slow = false } of TAPS) {
                    if (playsAtOnce && reducedMotion === 'reduce') continue;
                    const round = `${gap} ms, ${reducedMotion}${slow ? ', slow' : ''}`;
                    await page.emulateMedia({ reducedMotion });
                    await page.evaluate(() => { window.location.hash = 'restoration'; });
                    await expect(section(page)).toBeVisible();
                    if (isSeenOnce) {
                        await page.evaluate(() => { window.location.hash = 'heart'; });
                        await expect(sprint(page, 'heading')).toHaveText('Read here');
                        await prepare(page);
                    }
                    await sectionIsStill(page, 'restoration');
                    await expectWholeMap(page);
                    await putHeartAt(page, spot);
                    await passClickGuard(page);
                    await page.evaluate(() => { window.heartSaid = []; });
                    const before = {
                        sprint: await stored(page, 'runningSprint'),
                        setup: await stored(page, 'sprintSetup'),
                        decor: await stored(page, 'roomDecor'),
                        sprints: ((await inDatabase(page, 'readingSprints')) ?? []).length
                    };

                    await devtools.send('Emulation.setCPUThrottlingRate', { rate: slow ? 6 : 1 });
                    const entries = await page.evaluate(() => window.history.length);
                    const first = tap(page, spot);
                    await page.waitForTimeout(gap);
                    await Promise.all([first, tap(page, spot)]);
                    await expect(room(page), round).toBeVisible();
                    await expect(button, round).toBeVisible();
                    expect(await underFinger(spot), round).toBe(true); // the button did come to lie there
                    await page.waitForTimeout(100);
                    await devtools.send('Emulation.setCPUThrottlingRate', { rate: 1 });
                    expect(await roomNow(page), round).toEqual({
                        ...before, screen, isDecorating: false, openProjects: 0, said: [], look: camera, hash: '#heart'
                    });
                    expect(await page.evaluate(() => window.history.length), round).toBeLessThanOrEqual(entries + 1);
                }
            });
        }
    }

    test('the button under the finger works again after the pause', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await setUp(page);
        await open(page, 'heart');
        const spot = await middleOf(sprint(page, 'start'));
        await page.evaluate(() => { window.location.hash = 'restoration'; });
        await sectionIsStill(page, 'restoration');
        await putHeartAt(page, spot);
        await tap(page, spot);
        await tap(page, spot);
        await expect(sprint(page, 'heading')).toHaveText('Read here');
        await passClickGuard(page);
        await tap(page, spot);
        await expect(sprint(page, 'heading')).toHaveText('Reading');
    });
});

/** Where the page itself puts the Heart, for a player who keeps tapping it. */
test.describe('Tapping on for 3 seconds', () => {
    // `button` opens `screen` afterwards. `tablet`: on a page scrolled this far, Start reading, End early
    // and Spend points lie under the finger at 820 px, where nothing does at the top of the page.
    const AFTERWARDS = {
        'nothing going on': { button: 'start', screen: 'Reading', tablet: ['middle', 60] },
        'a sprint running': { button: 'end', screen: /^You read for/, tablet: ['lower edge', 300] },
        'a finished sprint waiting': { button: 'again', screen: 'Read here', tablet: ['middle', 180] }
    };

    for (const [name, afterwards] of Object.entries(AFTERWARDS)) {
        const { screen, camera = 'Look closer', prepare, isSeenOnce } = SAVES[name];
        for (const [width, height] of [[360, 740], [390, 844], [820, 1180]]) {
            test(`${name}, ${width} x ${height}: only enters`, async ({ page }, testInfo) => {
                onlyOn(testInfo, 'phone');
                test.setTimeout(180_000);
                await page.setViewportSize({ width, height });
                // Not the first visit, which saves what the room starts with.
                await setUp(page, { extra: { roomDecor: { theme: 'dark', shownRepairs: [], placed: { heart: {} } } } });
                await open(page, prepare ? 'heart' : 'restoration');
                await prepare?.(page);
                await page.evaluate(() => {
                    window.taps = [];
                    window.addEventListener('click', ({ detail }) => { if (detail) window.taps.push(performance.now()); }, true);
                });

                let isFirst = true;
                const places = [['middle', 0], ['lower edge', 0], ...(width === 820 ? [afterwards.tablet] : [])];
                for (const [place, scrolled] of places) for (const every of [100, 250, 400]) {
                    const round = `${place}, scrolled ${scrolled} px, every ${every} ms`;
                    if (!isFirst) {
                        await passClickGuard(page);
                        await page.evaluate(() => { window.location.hash = 'restoration'; });
                        await expect(section(page)).toBeVisible();
                        if (isSeenOnce) {
                            await page.evaluate(() => { window.location.hash = 'heart'; });
                            await expect(sprint(page, 'heading')).toHaveText('Read here');
                            await prepare(page);
                        }
                    }
                    isFirst = false;
                    await sectionIsStill(page, 'restoration');
                    await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), scrolled);
                    await expectWholeMap(page);
                    await passClickGuard(page);
                    // The clock of a finished sprint can cover the lowest part of the Heart on a small phone.
                    const spot = await mapHeart(page).locator('.library-map__hit').evaluate((el, isMiddle) => {
                        const { left, width, top, height, bottom } = el.getBoundingClientRect();
                        const [x, middle] = [left + width / 2, top + height / 2];
                        const isOnHeart = (y) => Boolean(document.elementFromPoint(x, y)?.closest('[data-map-heart]'));
                        let y = isMiddle ? middle : bottom - 6;
                        while (y > middle && !isOnHeart(y)) y -= 2;
                        return isOnHeart(y) && [x, y];
                    }, place === 'middle');
                    expect(spot, round).toBeTruthy();
                    await page.evaluate(() => { window.heartSaid = []; window.taps = []; });
                    const before = {
                        sprint: await stored(page, 'runningSprint'),
                        setup: await stored(page, 'sprintSetup'),
                        decor: await stored(page, 'roomDecor'),
                        sprints: ((await inDatabase(page, 'readingSprints')) ?? []).length
                    };
                    const blueprints = await stored(page, 'dustyBlueprints');

                    const start = Date.now();
                    for (let at = 0; at < 3000; at += every) {
                        await page.waitForTimeout(Math.max(0, start + at - Date.now()));
                        await page.touchscreen.tap(...spot);
                    }
                    const longestGap = await page.evaluate(() => Math.max(...window.taps.slice(1).map((time, i) => time - window.taps[i])));
                    expect(longestGap, `${round}: this computer was too slow to tap without a pause`).toBeLessThan(500);

                    // The same sprint, so the same time left; and nothing started, ended, chosen, opened or spent.
                    expect(await roomNow(page), round).toEqual({
                        ...before, screen, isDecorating: false, openProjects: 0, said: [], look: camera, hash: '#heart'
                    });
                    expect(await stored(page, 'dustyBlueprints'), round).toBe(blueprints);
                    expect(((await inDatabase(page, 'roomPurchases')) ?? []).length, round).toBe(0);
                    await expect(page.locator('#main'), round).toBeFocused();
                    expect(await page.evaluate(() => window.scrollY), round).toBe(0);
                }

                // One tap a second later works.
                const button = sprint(page, afterwards.button);
                await button.scrollIntoViewIfNeeded();
                const spot = await middleOf(button);
                await page.waitForTimeout(1000);
                await page.touchscreen.tap(...spot);
                await expect(sprint(page, 'heading')).toHaveText(afterwards.screen);
            });
        }
    }
});

/* ---- What is going on in the room meanwhile ---- */

test.describe('To the map and back by the Heart', () => {
    test('a sprint goes on; its clock shows on the map, which works', async ({ page }) => {
        await setUp(page);
        await open(page, 'heart');
        await startSprint(page);
        await expect(clock(page)).toHaveText(/2[23]:\d\d/);
        await section(page).locator('.library-row[data-go-wing="6"]').press('Enter');
        await expect(heading(page)).toHaveText('Heart of the Library');
        await expect(frame(page)).not.toHaveClass(/is-moving/);
        await passClickGuard(page);
        await enter(page);
        await expect(sprint(page, 'heading')).toHaveText('Reading');
        await expect(sprint(page, 'clock')).toHaveText(/^2[23]:\d\d$/);
    });

    test('the finished screen counts as seen; a sprint that ends on the map waits', async ({ page }) => {
        await setUp(page);
        await open(page, 'heart');
        await startSprint(page);
        await page.clock.fastForward('25:01');
        await expect(clock(page)).toContainText('Sprint finished');
        await passClickGuard(page);
        await enter(page);
        await expect(sprint(page, 'heading')).toHaveText('You read for 25 minutes');

        await backToMap(page);
        await expect(clock(page)).toBeHidden();
        await passClickGuard(page);
        await enter(page);
        await expect(sprint(page, 'heading')).toHaveText('Read here');
    });

    test('Decorate is closed, and the color that was tried is gone', async ({ page }) => {
        await setUp(page, { completed: ALL, shown: ALL });
        await open(page, 'heart');
        await part(page, 'decorate-open').click();
        await passClickGuard(page);
        await part(page, 'decorate').locator('[data-decor-item="walls-burgundy"]').click();
        await expect(room(page).locator('.heart-tint[data-tint="walls"]')).toHaveClass(/\bon\b/);
        await page.evaluate(() => { window.location.hash = 'restoration'; });
        await sectionIsStill(page, 'restoration');
        await passClickGuard(page);
        await enter(page);
        await expect(part(page, 'decorate')).toBeHidden();
        await expect(sprint(page, 'heading')).toHaveText('Read here');
        await expect(room(page).locator('.heart-tint[data-tint="walls"]')).not.toHaveClass(/\bon\b/);
    });

    test('repairs half played: the map still shows ruins, and the rest play once', async ({ page }) => {
        await setUp(page, { completed: [DOORS, DESK] });
        await open(page, 'heart');
        const said = () => page.evaluate(() => window.heartSaid.filter(Boolean));
        await expect.poll(said, { timeout: 15_000 }).toHaveLength(1);
        await page.evaluate(() => { window.location.hash = 'restoration'; });
        await sectionIsStill(page, 'restoration');
        expect((await stored(page, 'roomDecor')).shownRepairs).toEqual([DOORS]);
        await expect(mapHeart(page)).not.toHaveClass(/has-art/);
        await section(page).locator('.library-row[data-go-wing="6"]').press('Enter');
        for (const id of [DOORS, DESK]) {
            await expect(section(page).locator(`.project-card[data-project-id="${id}"]`)).toContainText('Completed');
        }
        await expect(frame(page)).not.toHaveClass(/is-moving/);
        await passClickGuard(page);
        await enter(page);
        await expect.poll(said, { timeout: 15_000 }).toHaveLength(2);
        await expect(part(page, 'look')).toBeVisible({ timeout: 15_000 }); // playback is over
        expect(await said()).toEqual(['Repaired: Restore the Grand Entrance.', 'Repaired: Repair the Front Desk.']);
        expect((await stored(page, 'roomDecor')).shownRepairs).toEqual([DOORS, DESK]);
    });

    test('the Heart is in ruins until the room has shown its last repair, then restored for good', async ({ page }) => {
        test.setTimeout(60_000);
        await setUp(page, { completed: ALL, shown: ALL.slice(0, 4) });
        await open(page, 'restoration');
        const restored = frame(page).locator('img.on[src$="room-heart-restored.webp"]');
        await expect(frame(page).locator('img.on[src$="map-base.webp"]')).toHaveCount(1);
        await expect(restored).toHaveCount(0);
        await enter(page);
        await expect.poll(async () => (await stored(page, 'roomDecor')).shownRepairs, { timeout: 20_000 }).toHaveLength(5);
        await expect(part(page, 'look')).toBeVisible({ timeout: 20_000 });
        await backToMap(page);
        await expect(restored).toHaveCount(1);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForAppReady(page);
        await expect(restored).toHaveCount(1);
    });
});

for (const key of ['Enter', 'Space']) for (const reducedMotion of ['no-preference', 'reduce']) test(`${key} held down on the Heart presses nothing in the room, and scrolls nothing (motion: ${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await setUp(page);
    await open(page, 'restoration');
    await mapHeart(page).focus();
    for (let i = 0; i < 40; i += 1) { // a key repeats about every 30 ms
        await page.keyboard.down(key);
        await page.waitForTimeout(30);
    }
    await page.keyboard.up(key);
    expect(await roomNow(page)).toMatchObject({
        screen: 'Read here', sprint: null, isDecorating: false, openProjects: 0, said: [], look: 'Look closer', hash: '#heart'
    });
    await expect(page.locator('#main')).toBeFocused();
    await page.waitForTimeout(300); // a scroll by key is smooth
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.keyboard.press('Space'); // pressed anew, it scrolls as always
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
});

test('tapping on for 2 seconds: still only entered', async ({ page }, testInfo) => {
    onlyOn(testInfo, 'phone');
    await setUp(page);
    await open(page, 'restoration');
    await mapHeart(page).scrollIntoViewIfNeeded();
    const spot = await middleOfHeart(page);
    const entries = await page.evaluate(() => window.history.length);
    const setup = await stored(page, 'sprintSetup');
    for (let i = 0; i < 20; i += 1) {
        await page.touchscreen.tap(...spot);
        await page.waitForTimeout(100);
    }
    await expect(page).toHaveURL(/#heart$/);
    expect(await page.evaluate(() => window.history.length)).toBe(entries + 1);
    expect(await roomNow(page)).toMatchObject({ screen: 'Read here', sprint: null, setup, isDecorating: false, openProjects: 0, said: [], hash: '#heart' });
});
