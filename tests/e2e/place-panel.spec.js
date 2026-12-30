const { test, expect, waitForAppReady } = require('./fixtures');
const { findOverflow } = require('./helpers/overflow');
const { seed, serveArt } = require('./helpers/heartRoom');

/**
 * The choosing screen in a real browser: sizes, scrolling below the pinned picture, touch and real
 * keys. It is mounted with a made-up room below Decorate on the Heart's page, so it has the page's
 * styles, form and pinned picture, but no save. placePanel.test.js covers what it says.
 */

const NO_PICTURE = 'No picture yet. Its bonus still works.';

const place = (page) => page.locator('#test-places');
const spot = (page, id) => place(page).locator(`[data-place-spot="${id}"] > button`);
const holds = (page, id) => spot(page, id).locator('[data-place="holds"]');
const list = (page) => place(page).locator('[data-place="list"]');
const thing = (page, name) => list(page).getByRole('button', { name });
const live = (page) => place(page).locator('[aria-live]');
const calls = (page) => page.evaluate(() => window.placeCalls);

/** Four floor spots, four on the wall and an own place. The floor's list has 15 things, the last undrawn. */
async function openPanel(page) {
    await serveArt(page);
    await seed(page);
    await page.goto('character-sheet.html#heart', { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    await page.locator('[data-tab-panel="heart"] [data-heart="decorate-open"]').click();
    await page.evaluate(async () => {
        const { createPlacePanel } = await import(new URL('assets/js/components/PlacePanel.js', document.baseURI).href);
        const root = document.createElement('section');
        root.id = 'test-places';
        root.className = 'place-panel';
        document.querySelector('[data-tab-panel="heart"] [data-heart="decorate"]').after(root);

        const spotOf = (id, kind, name) => ({ id, kind, name });
        const spots = [
            spotOf('floor-1', 'floor', 'Beside the tea table'), spotOf('floor-2', 'floor', 'Right of the hearth'),
            spotOf('floor-3', 'floor', 'By the entrance'), spotOf('floor-4', 'floor', 'On the corner of the rug'),
            spotOf('wall-1', 'wall', 'Above the mantel, high'), spotOf('wall-2', 'wall', 'Above the mantel, low'),
            spotOf('wall-3', 'wall', 'Beside the window, high'), spotOf('wall-4', 'wall', 'Beside the window, low'),
            spotOf('own-cat', 'own', "On the booth's blanket")
        ];
        const thingOf = (id, name, kind, note, hasPicture = true) => ({ id, name, kind, note, hasPicture });
        let things = [
            ...Array.from({ length: 13 }, (_none, i) => thingOf(`f${i + 1}`, `Familiar ${i + 1}`, 'floor', 'Equipped')),
            thingOf('cat', 'Tome-Bound Cat', 'floor', "In this room's slot"),
            thingOf('owl', 'Undrawn Owl', 'floor', 'Equipped', false),
            thingOf('glass', "Detective's Magnifying Glass", 'wall', "In this room's slot")
        ];
        const picks = { 'wall-2': 'gone' };
        let openId = null;
        window.placeCalls = [];
        const panel = createPlacePanel({
            root,
            getView: () => {
                const open = spots.find(({ id }) => id === openId);
                const mayStand = ({ id, kind }) => (open.kind === 'own' ? id === 'cat' : kind === open.kind);
                return {
                    spots: spots.map((each) => ({
                        ...each,
                        isOpen: each.id === openId,
                        isWaiting: picks[each.id] === 'gone',
                        holds: picks[each.id] === 'gone' ? 'Cloak of the Story-Weaver'
                            : things.find(({ id }) => id === picks[each.id])?.name ?? null
                    })),
                    things: open ? things.filter(mayStand).map((each) => {
                        const at = spots.find(({ id }) => picks[id] === each.id);
                        return { ...each, isHere: at?.id === openId, elsewhere: at && at.id !== openId ? at.name : null };
                    }) : []
                };
            },
            onOpen: (id) => { window.placeCalls.push(['open', id]); openId = id; },
            onPick: (spotId, pieceId) => {
                window.placeCalls.push(['pick', spotId, pieceId]);
                Object.keys(picks).filter((id) => pieceId && picks[id] === pieceId).forEach((id) => delete picks[id]);
                if (pieceId) picks[spotId] = pieceId;
                else delete picks[spotId];
            }
        });
        window.rename = (id, name) => {
            things = things.map((each) => (each.id === id ? { ...each, name } : each));
            panel.render();
        };
        window.takeAway = (id) => {
            things = things.filter((each) => each.id !== id);
            panel.render();
        };
        panel.render();
    });
    await passClickGuard(page);
}

/** After a change of screen the page ignores pointer clicks for half a second. */
const passClickGuard = (page) => page.waitForTimeout(600);

const boxOf = (locator) => locator.evaluate((el) => {
    const { top, bottom } = el.getBoundingClientRect();
    return { top, bottom };
});

/** What the pinned picture and the bottom bar leave free. */
const freeSpace = (page) => page.evaluate(() => ({
    top: document.querySelector('.heart-room__picture').getBoundingClientRect().bottom,
    bottom: document.querySelector('.bottom-bar').getBoundingClientRect().top
}));

/** Whether nothing covers the control and none of it is outside the window. */
const isInSight = (locator) => locator.evaluate((el) => {
    const { left, width, top, bottom } = el.getBoundingClientRect();
    return [top + 2, bottom - 2].every((y) => el.contains(document.elementFromPoint(left + width / 2, y)));
});

/** After every scroll has ended, so that passing by does not count. */
async function expectInSight(page, locator, message) {
    await expect.poll(() => isInSight(locator), message).toBe(true);
    await page.waitForTimeout(300);
    expect(await isInSight(locator), message).toBe(true);
}

const sizeOf = ([width, height]) => ({ width, height });
const sizesOf = (testInfo) => (testInfo.project.name === 'phone' ? [[390, 650], [320, 568]] : [[1280, 720], [800, 700]]);

test('every control is at least 44px and nothing overflows, with each kind of list open', async ({ page }, testInfo) => {
    await openPanel(page);
    // Longer than any real name, and without a space to break at.
    await page.evaluate(() => window.rename('cat', 'Tome'.repeat(50)));
    for (const [width, height] of sizesOf(testInfo)) {
        await page.setViewportSize({ width, height });
        for (const id of ['floor-1', 'wall-1', 'own-cat']) {
            await spot(page, id).click();
            await expect(list(page)).toBeVisible();
            const { count, small } = await place(page).evaluate((el) => {
                const buttons = [...el.querySelectorAll('button')].map((button) => [button.textContent.trim(), button.getBoundingClientRect()]);
                return { count: buttons.length, small: buttons.filter(([, box]) => box.width < 44 || box.height < 44).map(([label]) => label) };
            });
            expect(count).toBeGreaterThan(9);
            expect(small, `at ${width}`).toEqual([]);
            const overflow = await page.evaluate(([source, vw]) =>
                new Function(`return (${source})`)()(document.querySelector('#test-places'), vw), [findOverflow.toString(), width]);
            expect(overflow, `at ${width}`).toEqual([]);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
            await passClickGuard(page);
        }
        await spot(page, 'own-cat').click();
        await passClickGuard(page);
    }
});

test('the keyboard alone opens, chooses, empties and closes, with visible focus', async ({ page }) => {
    await openPanel(page);
    const focused = page.locator(':focus');
    await place(page).locator('[data-place="heading"]').focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(spot(page, 'floor-2')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(spot(page, 'floor-2')).toHaveAttribute('aria-expanded', 'true');
    await expect(spot(page, 'floor-2')).toBeFocused();
    await expect(focused).toHaveCSS('outline-style', 'solid');

    await page.keyboard.press('Tab');
    await expect(thing(page, 'Leave it empty')).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect(holds(page, 'floor-2')).toHaveText('Familiar 1');
    await expect(live(page)).toHaveText('Familiar 1 now stands right of the hearth.');
    await expect(focused).toHaveAttribute('aria-pressed', 'true');
    await expect(focused).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(holds(page, 'floor-2')).toHaveText('Empty');

    // The undrawn one is last, can be reached, and says why.
    for (let i = 0; i < 15; i += 1) await page.keyboard.press('Tab');
    await expect(thing(page, 'Undrawn Owl')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(live(page)).toHaveText(NO_PICTURE);
    await page.keyboard.press('Escape');
    await expect(list(page)).toHaveCount(0);
    await expect(spot(page, 'floor-2')).toBeFocused();
    expect(await calls(page)).toEqual([['open', 'floor-2'], ['pick', 'floor-2', 'f1'], ['pick', 'floor-2', null], ['open', null]]);
});

test('a held Enter presses once', async ({ page }) => {
    await openPanel(page);
    await spot(page, 'floor-1').focus();
    for (let i = 0; i < 4; i += 1) await page.keyboard.down('Enter'); // the later ones are repeats
    await page.keyboard.up('Enter');
    expect(await calls(page)).toEqual([['open', 'floor-1']]);
    await thing(page, 'Tome-Bound Cat').focus();
    for (let i = 0; i < 4; i += 1) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    expect(await calls(page)).toEqual([['open', 'floor-1'], ['pick', 'floor-1', 'cat']]);
});

test('a double tap on a spot only opens it', async ({ page }) => {
    await openPanel(page);
    await spot(page, 'floor-3').dblclick();
    await expect(spot(page, 'floor-3')).toHaveAttribute('aria-expanded', 'true');
    expect(await calls(page)).toEqual([['open', 'floor-3']]);
});

test('a thing that disappears while its button has focus hands it to the spot, in sight', async ({ page }, testInfo) => {
    await openPanel(page);
    await page.setViewportSize(sizeOf(sizesOf(testInfo)[1]));
    await spot(page, 'floor-1').click();
    await thing(page, 'Tome-Bound Cat').focus();
    await page.evaluate(() => window.takeAway('cat'));
    await expect(spot(page, 'floor-1')).toBeFocused();
    await expect(thing(page, 'Tome-Bound Cat')).toHaveCount(0);
    await expectInSight(page, spot(page, 'floor-1'), 'the spot');
});

test('Escape deep in a long list returns to its spot, in sight', async ({ page }, testInfo) => {
    await openPanel(page);
    for (const size of sizesOf(testInfo)) {
        await page.setViewportSize(sizeOf(size));
        for (const tabs of [4, 8, 14]) {
            await spot(page, 'floor-1').focus();
            await page.keyboard.press('Enter');
            for (let i = 0; i < tabs; i += 1) await page.keyboard.press('Tab');
            await page.keyboard.press('Escape');
            await expect(spot(page, 'floor-1')).toBeFocused();
            await expectInSight(page, spot(page, 'floor-1'), `after ${tabs} at ${size}`);
        }
    }
});

test('on the desktop an opened spot and its first thing are in sight', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desktop layout');
    await openPanel(page);
    for (const size of sizesOf(testInfo)) {
        await page.setViewportSize(sizeOf(size));
        // Below a long list that closes, the spot moves up, toward the site's header.
        for (const id of ['floor-1', 'floor-4']) {
            await spot(page, id).click();
            await passClickGuard(page);
        }
        await expectInSight(page, spot(page, 'floor-4'), `below a list at ${size}`);
        await spot(page, 'floor-4').click();
        await passClickGuard(page);

        // At the window's lower edge the list would open out of sight.
        await spot(page, 'floor-2').evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
        await spot(page, 'floor-2').click();
        await expectInSight(page, thing(page, 'Leave it empty'), `the first thing at ${size}`);
        await expectInSight(page, spot(page, 'floor-2'), `its spot at ${size}`);
        await passClickGuard(page);
        await spot(page, 'floor-2').click();
        await passClickGuard(page);
    }
});

test('it takes the colors of its room', async ({ page }) => {
    await openPanel(page);
    await expect(spot(page, 'floor-1').locator('[data-place="name"]')).toHaveCSS('color', 'rgb(232, 220, 192)');
    await spot(page, 'floor-1').click();
    await place(page).evaluate((el) => {
        el.style.setProperty('--room-bright', '#010203');
        el.style.setProperty('--room-edge', '#040506');
    });
    await expect(spot(page, 'floor-1').locator('xpath=..')).toHaveCSS('border-top-color', 'rgb(4, 5, 6)');
    await expect(thing(page, 'Leave it empty')).toHaveCSS('border-top-color', 'rgb(4, 5, 6)'); // pressed
    // The heading has the same ring as the buttons.
    await page.keyboard.press('Tab');
    await place(page).locator('[data-place="heading"]').focus();
    await expect(place(page).locator('[data-place="heading"]')).toHaveCSS('outline-color', 'rgb(4, 5, 6)');
    await expect(spot(page, 'floor-1').locator('[data-place="name"]')).toHaveCSS('color', 'rgb(1, 2, 3)');
});

test.describe('On the phone', () => {
    test.beforeEach(({}, testInfo) => {
        test.skip(testInfo.project.name !== 'phone', 'phone layout');
    });

    for (const [width, height] of [[390, 650], [320, 568]]) {
        test(`at ${width} by ${height} the opened spot is first below the picture, and all 15 things can be tapped`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await openPanel(page);
            // The second time a long list above it closes.
            for (const id of ['floor-1', 'floor-3']) {
                await spot(page, id).tap();
                await expect.poll(async () => Math.round((await boxOf(spot(page, id))).top - (await freeSpace(page)).top), id)
                    .toBeGreaterThanOrEqual(0);
                await expect.poll(async () => Math.round((await boxOf(spot(page, id))).top - (await freeSpace(page)).top), id)
                    .toBeLessThanOrEqual(8); // less than the space between two spots
                expect((await boxOf(thing(page, 'Leave it empty'))).bottom).toBeLessThanOrEqual((await freeSpace(page)).bottom);
                await passClickGuard(page);
            }

            await expect(list(page).locator('button')).toHaveCount(16);
            for (const button of await list(page).locator('button').all()) {
                await button.evaluate((el) => el.scrollIntoView({ block: 'nearest', behavior: 'instant' }));
                const [{ top, bottom }, free] = [await boxOf(button), await freeSpace(page)];
                expect(top).toBeGreaterThanOrEqual(free.top - 0.5);
                expect(bottom).toBeLessThanOrEqual(free.bottom + 0.5);
            }
            await thing(page, 'Tome-Bound Cat').tap();
            await expect(holds(page, 'floor-3')).toHaveText('Tome-Bound Cat');
        });
    }
});
