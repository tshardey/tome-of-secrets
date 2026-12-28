const { test, expect, waitForAppReady } = require('./fixtures');
const { inDatabase } = require('./helpers/database');
const { findOverflow } = require('./helpers/overflow');
const { seed, serveArt } = require('./helpers/heartRoom');

/**
 * Decorating the Heart room in a real browser: from a sprint's points to a color on the wall,
 * reloads and tabs, touch and keyboard, and pictures that fail. room-purchases.spec.js covers the
 * payment itself.
 *
 * The clock is Playwright's, one for every tab of a test, and keeps running between jumps.
 */

const SHEET = 'character-sheet.html';
const EVENING = new Date(2026, 11, 27, 20, 0); // the browser runs in the same time zone as the tests

const DOORS = 'restore-grand-entrance';
const DESK = 'repair-front-desk';
const NOOKS = 'create-cozy-nooks';
const THREE = [DOORS, DESK, NOOKS];

const [BLUE, BURGUNDY, PLUM, EMERALD, NAVY] = ['walls-midnight-blue', 'walls-burgundy', 'walls-plum', 'rug-emerald', 'booth-navy'];
const BURGUNDY_RGB = 'rgb(125, 74, 80)';
const PLUM_RGB = 'rgb(103, 80, 111)';
const HINT = 'Tap one to try it in the room.';
const TINT_FAILED = "The color can't be shown right now.";
const CAN_BUY = `${TINT_FAILED} You can still buy and use it.`;
const CAN_USE = `${TINT_FAILED} You can still use it.`;

const panel = (page) => page.locator('[data-tab-panel="heart"]');
const part = (page, name) => panel(page).locator(`[data-heart="${name}"]`);
const decor = (page, name) => part(page, 'decorate').locator(`[data-decor="${name}"]`);
const group = (page, id) => part(page, 'decorate').locator(`[data-decor-group="${id}"]`);
const inGroup = (page, id, name) => group(page, id).locator(`[data-decor="${name}"]`);
const item = (page, id) => group(page, id.split('-')[0]).locator(`[data-decor-item="${id}"]`);
const tone = (page, id) => part(page, 'decorate').locator(`[data-decor-tone="${id}"]`);
const tint = (page, id) => panel(page).locator(`.heart-tint[data-tint="${id}"]`);
const sprint = (page, name) => part(page, 'sprint').locator(`[data-sprint="${name}"]`);
const openButton = (page) => part(page, 'decorate-open');

const savedDecor = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('roomDecor')));
const purchases = async (page) => ((await inDatabase(page, 'roomPurchases')) ?? []).map(({ id }) => id);

/** Sprints of at most an hour that earned this many points together. */
const earned = (points) => Array.from({ length: Math.ceil(points / 60) }, (_none, i) => {
    const minutes = Math.min(60, points - i * 60);
    return {
        id: `s${i}`, startedAt: '2026-12-27T01:00:00.000Z', plannedMinutes: 60, minutes, finished: false, points: minutes,
        atmospheres: [], bookId: null, bookTitle: null
    };
});
const bought = (id, price) => ({ id, price, boughtAt: '2026-12-27T02:00:00.000Z' });

/** After a change of screen the page ignores pointer clicks for half a second. */
const passClickGuard = (page) => page.clock.runFor(600);

/** Buy as a calm player does: it ignores a pointer for 0.8 s after the last tap on an item. */
async function pressBuy(page, groupId) {
    await page.clock.runFor(900);
    await inGroup(page, groupId, 'buy').click();
}

/** What is stored now, put there behind the page's back. */
const store = (page, values) => page.evaluate(async (changed) => {
    const { updateStateKeys } = await import('/assets/js/character-sheet/persistence.js');
    await updateStateKeys(Object.fromEntries(Object.keys(changed).map((key) => [key, []])), () => changed);
}, values);

async function setUp(page, { points = 0, completed = THREE, shown = completed, owned = [], inUse = {}, extra = {} } = {}) {
    const art = await serveArt(page);
    await seed(page, {
        completed, shown,
        extra: {
            readingSprints: earned(points),
            ...(owned.length > 0 ? {
                roomPurchases: owned,
                roomDecor: {
                    theme: 'dark', shownRepairs: shown, skinTone: 'brown',
                    inUse: { walls: 'original', rug: 'original', booth: 'original', ...inUse }
                }
            } : {}),
            ...extra
        }
    });
    await page.clock.install({ time: EVENING });
    return art;
}

async function openRoom(page) {
    await page.goto(`${SHEET}#heart`, { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
}

async function openDecorate(page) {
    await openRoom(page);
    await openButton(page).click();
    await expect(decor(page, 'heading')).toBeFocused();
    await passClickGuard(page);
}

async function reopen(page) {
    await page.reload();
    await waitForAppReady(page);
}

const expectColor = async (page, id, color) => {
    if (color === null) {
        await expect(tint(page, id)).not.toHaveClass(/\bon\b/);
        return;
    }
    await expect(tint(page, id)).toHaveClass(/\bon\b/);
    await expect(tint(page, id)).toHaveCSS('background-color', color);
};

test.describe('Points into colors', () => {
    test('finish a sprint, Spend points, try burgundy, buy it, reload', async ({ page }) => {
        await setUp(page, { points: 60 });
        await openRoom(page);
        await sprint(page, 'start').click();
        await page.clock.fastForward('25:01');
        await expect(sprint(page, 'points')).toHaveText('+30 points');
        await passClickGuard(page);
        await sprint(page, 'spend').click();

        await expect(decor(page, 'heading')).toBeFocused();
        await expect(decor(page, 'heading')).toBeInViewport();
        await expect(part(page, 'sprint')).toBeHidden();
        await expect(part(page, 'projects')).toBeHidden();
        await expect(openButton(page)).toBeHidden();
        await expect(decor(page, 'balance')).toHaveText('90 points');
        await expect(panel(page).locator('.heart-object[data-object="reader"]')).toHaveCSS('opacity', '1');
        await passClickGuard(page);

        await item(page, BURGUNDY).click();
        await expectColor(page, 'walls', BURGUNDY_RGB);
        await expect(inGroup(page, 'walls', 'buy')).toHaveText('Buy Burgundy for 60 points');
        expect(await purchases(page)).toEqual([]);
        await pressBuy(page, 'walls');
        await expect(inGroup(page, 'walls', 'text')).toHaveText('Burgundy is yours.');
        await expect(decor(page, 'balance')).toHaveText('30 points');
        await expect(item(page, BURGUNDY)).toBeFocused();
        expect(await page.evaluate(() => window.heartSaid)).toContain('Bought Burgundy. 30 points left.');
        expect(await purchases(page)).toEqual([BURGUNDY]);

        await reopen(page);
        await expectColor(page, 'walls', BURGUNDY_RGB);
        await expect(sprint(page, 'balance')).toHaveText('30 points saved');
        await page.goto(`${SHEET}#today`);
        await expect(page.locator('[data-today-sprint="status"]')).toHaveText('30 points saved');
    });

    test('Put it back, Done and leaving each bring back the bought look, and save nothing', async ({ page }) => {
        await setUp(page, { points: 120, owned: [bought(BURGUNDY, 60)], inUse: { walls: BURGUNDY } });
        await openDecorate(page);
        await expectColor(page, 'walls', BURGUNDY_RGB);
        const save = async () => JSON.stringify([await savedDecor(page), await inDatabase(page, 'roomPurchases')]);
        const before = await save();
        const tryPlum = async () => {
            await item(page, PLUM).click();
            await expectColor(page, 'walls', PLUM_RGB);
        };

        await tryPlum();
        await inGroup(page, 'walls', 'put-back').click();
        await expectColor(page, 'walls', BURGUNDY_RGB);
        await expect(inGroup(page, 'walls', 'text')).toHaveText(HINT);

        await tryPlum();
        await decor(page, 'done').click();
        await expect(openButton(page)).toBeFocused();
        await expectColor(page, 'walls', BURGUNDY_RGB);

        await passClickGuard(page);
        await openButton(page).click();
        await passClickGuard(page);
        await tryPlum();
        await page.evaluate(() => { window.location.hash = '#today'; });
        await expect(panel(page)).toBeHidden();
        await page.evaluate(() => { window.location.hash = '#heart'; });
        await expect(part(page, 'decorate')).toBeHidden();
        await expectColor(page, 'walls', BURGUNDY_RGB);
        expect(await save()).toBe(before);
    });

    test('a skin tone asks for its own picture only, and is there in the next sprint after a reload', async ({ page }) => {
        const art = await setUp(page);
        await openDecorate(page);
        await expect(panel(page).locator('.heart-object[data-object="skin-brown"]')).toHaveClass(/\bon\b/);
        const asked = () => art.urls.map((url) => url.split('/').pop()).filter((file) => file.startsWith('skin-'));
        expect(asked()).toEqual(['skin-brown.webp']);
        await tone(page, 'umber').click();
        await expect(panel(page).locator('.heart-object[data-object="skin-umber"]')).toHaveClass(/\bon\b/);
        await expect(decor(page, 'tone-name')).toHaveText('Umber');
        expect(asked()).toEqual(['skin-brown.webp', 'skin-umber.webp']);

        art.urls.length = 0;
        await reopen(page);
        await sprint(page, 'start').click();
        await expect(panel(page).locator('.heart-object[data-object="skin-umber"]')).toHaveClass(/\bon\b/);
        expect(asked()).toEqual(['skin-umber.webp']);
    });
});

test.describe('Two tabs', () => {
    test('with 60 points between them: one purchase, and the second says what is missing', async ({ page, context }) => {
        await setUp(page, { points: 60 });
        const other = await context.newPage();
        await serveArt(other);
        // This tab must not hear of the purchase before it presses Buy itself.
        await other.addInitScript(() => {
            window.deaf = true;
            for (const type of ['storage', 'focus', 'visibilitychange']) {
                window.addEventListener(type, (event) => { if (window.deaf) event.stopImmediatePropagation(); }, true);
            }
        });
        await openDecorate(page);
        await openDecorate(other);
        await item(other, PLUM).click();
        await item(page, BURGUNDY).click();
        await pressBuy(page, 'walls');
        await expect(inGroup(page, 'walls', 'text')).toHaveText('Burgundy is yours.');

        await expect(decor(other, 'balance')).toHaveText('60 points');
        await inGroup(other, 'walls', 'buy').focus();
        await other.keyboard.press('Enter');
        await expect(inGroup(other, 'walls', 'text')).toHaveText('Plum needs 60 more points.');
        await expect(decor(other, 'balance')).toHaveText('0 points');
        await expect(inGroup(other, 'walls', 'buy')).toBeHidden();
        await expect(item(other, PLUM)).toBeFocused(); // not lost with the button
        expect(await purchases(page)).toEqual([BURGUNDY]);
    });

    test('a purchase in one shows in the other without a press', async ({ page, context }) => {
        await setUp(page, { points: 60 });
        const other = await context.newPage();
        await serveArt(other);
        await openDecorate(page);
        await openDecorate(other);
        await item(page, BURGUNDY).click();
        await pressBuy(page, 'walls');
        await expect(decor(other, 'balance')).toHaveText('0 points');
        await expect(item(other, BURGUNDY)).toContainText('In use');
        await expectColor(other, 'walls', BURGUNDY_RGB);
    });

    test('Today shows the points left when the player comes back to it', async ({ page, context }) => {
        await setUp(page, { points: 90 });
        const today = await context.newPage();
        await today.goto(`${SHEET}#today`);
        await waitForAppReady(today);
        const status = today.locator('[data-today-sprint="status"]');
        await expect(status).toHaveText('90 points saved');
        await openDecorate(page);
        await item(page, BURGUNDY).click();
        await pressBuy(page, 'walls');
        await expect(decor(page, 'balance')).toHaveText('30 points');
        // Playwright's tabs are all visible, so changing tabs sends no event.
        await today.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await expect(status).toHaveText('30 points saved');
    });

    test('a sprint started in one closes Decorate in the other', async ({ page, context }) => {
        await setUp(page, { points: 60 });
        const other = await context.newPage();
        await serveArt(other);
        await openDecorate(page);
        await item(page, BURGUNDY).click();
        await openRoom(other);
        await sprint(other, 'start').click();
        await expect(part(page, 'decorate')).toBeHidden();
        await expect(sprint(page, 'clock')).toBeVisible();
        await expect(openButton(page)).toBeHidden();
        await expectColor(page, 'walls', null);
    });
});

test.describe('A double tap', () => {
    test('counts once on Decorate, Buy and Done', async ({ page }) => {
        await setUp(page, { points: 200 });
        await openRoom(page);
        await passClickGuard(page);
        await openButton(page).dblclick();
        await expect(decor(page, 'heading')).toBeVisible();
        await expect(decor(page, 'tone-name')).toHaveText('Brown');
        for (const id of ['walls', 'rug', 'booth']) await expectColor(page, id, null);

        await passClickGuard(page);
        await item(page, BURGUNDY).click();
        await page.clock.runFor(900);
        await inGroup(page, 'walls', 'buy').dblclick();
        await expect(inGroup(page, 'walls', 'text')).toHaveText('Burgundy is yours.');
        await expect(decor(page, 'balance')).toHaveText('140 points');
        expect(await purchases(page)).toEqual([BURGUNDY]);

        await passClickGuard(page);
        await decor(page, 'done').dblclick();
        await expect(part(page, 'decorate')).toBeHidden();
        await expect(sprint(page, 'heading')).toHaveText('Read here');
    });

    test('counts once on Spend points', async ({ page }) => {
        await setUp(page, { points: 200 });
        await openRoom(page);
        await sprint(page, 'start').click();
        await page.clock.fastForward('25:01');
        await expect(sprint(page, 'points')).toBeVisible();
        await passClickGuard(page);
        await sprint(page, 'spend').dblclick();
        await expect(decor(page, 'heading')).toBeVisible();
        await expect(decor(page, 'tone-name')).toHaveText('Brown');
        for (const id of ['walls', 'rug', 'booth']) await expectColor(page, id, null);
        expect(await purchases(page)).toEqual([]);
    });

    test('on every item for sale only tries it, and nothing on the screen moves', async ({ page }) => {
        await setUp(page, { points: 500 });
        await openDecorate(page);
        const layout = () => part(page, 'decorate').evaluate((el) => {
            const top = el.getBoundingClientRect().top;
            return [...el.querySelectorAll('[data-decor-item], [data-decor="row"]')].map((node) => {
                const { x, y, width, height } = node.getBoundingClientRect();
                return [x, y - top, width, height].map(Math.round).join();
            });
        });
        const before = await layout();
        const items = part(page, 'decorate').locator('[data-decor-item]:not([data-decor-item="original"])');
        await expect(items).toHaveCount(8);
        for (const button of await items.all()) {
            await button.dblclick();
            await expect(button).toHaveAttribute('aria-pressed', 'true');
            expect(await layout()).toEqual(before);
        }
        expect(await purchases(page)).toEqual([]);
        await expect(decor(page, 'balance')).toHaveText('500 points');
    });

    test('a held Enter presses once on Decorate, Buy and Done', async ({ page }) => {
        await setUp(page, { points: 200 });
        await openRoom(page);
        const hold = async (button) => {
            await button.focus();
            for (let i = 0; i < 4; i += 1) await page.keyboard.down('Enter');
        };
        await hold(openButton(page));
        await expect(decor(page, 'heading')).toBeFocused();
        await page.keyboard.up('Enter');

        await item(page, BURGUNDY).focus();
        await page.keyboard.press('Enter');
        await hold(inGroup(page, 'walls', 'buy'));
        await expect(item(page, BURGUNDY)).toBeFocused();
        for (let i = 0; i < 3; i += 1) await page.keyboard.down('Enter');
        await page.keyboard.up('Enter');
        await expect(inGroup(page, 'walls', 'text')).toHaveText('Burgundy is yours.');
        expect(await purchases(page)).toEqual([BURGUNDY]);

        await hold(decor(page, 'done'));
        await expect(openButton(page)).toBeFocused();
        await expect(part(page, 'decorate')).toBeHidden();
        await page.keyboard.up('Enter');
    });

    test('three colors within a second: the third is on show', async ({ page }) => {
        await setUp(page);
        await openDecorate(page);
        await item(page, BLUE).scrollIntoViewIfNeeded();
        await page.clock.pauseAt(new Date(EVENING.getTime() + 60_000)); // no time passes between the taps
        for (const id of [BLUE, PLUM, BURGUNDY]) await item(page, id).click();
        await expect(item(page, BURGUNDY)).toHaveAttribute('aria-pressed', 'true');
        await page.clock.resume();
        await expectColor(page, 'walls', BURGUNDY_RGB);
    });
});

test.describe('Pictures that fail', () => {
    test('with none at all: try, buy, use, change tone, Done, then a whole sprint', async ({ page }) => {
        const art = await setUp(page, { points: 60 });
        art.fail = true;
        await openDecorate(page);
        await expect(panel(page).locator('.heart-frame--no-art')).toBeVisible();
        await item(page, BURGUNDY).click();
        await expect(inGroup(page, 'walls', 'text')).toHaveText(CAN_BUY);
        await pressBuy(page, 'walls');
        await expect(inGroup(page, 'walls', 'text')).toHaveText(`Burgundy is yours. ${CAN_USE}`);
        await passClickGuard(page);
        await item(page, 'walls-midnight-blue').click();
        await inGroup(page, 'walls', 'put-back').click();
        await expect(item(page, BURGUNDY)).toHaveAttribute('aria-pressed', 'true');
        await tone(page, 'fair').click();
        await expect(decor(page, 'tone-name')).toHaveText('Fair');
        expect(await savedDecor(page)).toMatchObject({ skinTone: 'fair', inUse: { walls: BURGUNDY } });
        await decor(page, 'done').click();
        await passClickGuard(page);
        await sprint(page, 'start').click();
        await page.clock.fastForward('25:01');
        await expect(sprint(page, 'balance')).toHaveText('30 points saved');
    });

    test('with none at all and repairs never shown: every group is locked, and nothing is offered', async ({ page }) => {
        const art = await setUp(page, { points: 60, shown: [] });
        art.fail = true;
        await openRoom(page);
        await expect(part(page, 'progress')).toHaveText('3 of 5 projects repaired');
        await openButton(page).click();
        for (const id of ['walls', 'rug', 'booth']) {
            await expect(inGroup(page, id, 'locked')).toHaveText(/^Your finished repairs couldn't be shown or saved yet\./);
        }
        await expect(item(page, BURGUNDY)).toBeHidden();
    });

    test('without the masks only: it says so, buying works, and the room is not marked', async ({ page }) => {
        const art = await setUp(page, { points: 60 });
        art.failOnly = 'paper-';
        await openDecorate(page);
        await item(page, BURGUNDY).click();
        await expect(inGroup(page, 'walls', 'text')).toHaveText(CAN_BUY);
        await expectColor(page, 'walls', null);
        await expect(panel(page).locator('.heart-frame--no-art')).toHaveCount(0);
        await pressBuy(page, 'walls');
        await expect(inGroup(page, 'walls', 'text')).toHaveText(`Burgundy is yours. ${CAN_USE}`);
        expect(await purchases(page)).toEqual([BURGUNDY]);

        // The next try has the masks.
        art.failOnly = null;
        await passClickGuard(page);
        await item(page, PLUM).click();
        await expectColor(page, 'walls', PLUM_RGB);
        await expect(inGroup(page, 'walls', 'text')).toHaveText('Plum needs 60 more points.');
    });

    test('a mask that answers late: the line comes after 8 seconds and goes when it arrives', async ({ page }) => {
        const art = await setUp(page);
        const release = art.hold('tint-rug');
        await openDecorate(page);
        await item(page, EMERALD).click();
        await expect(inGroup(page, 'rug', 'text')).toHaveText('Emerald needs 40 more points.');
        await page.clock.runFor(8100);
        await expect(inGroup(page, 'rug', 'text')).toHaveText(`Emerald needs 40 more points. ${TINT_FAILED}`);
        release();
        await expect(inGroup(page, 'rug', 'text')).toHaveText('Emerald needs 40 more points.');
        await expectColor(page, 'rug', 'rgb(64, 112, 90)');
    });
});

test('a repair that waits is not played by opening Decorate, and plays once after Done', async ({ page }) => {
    const LAST = 'restore-main-catalog';
    await setUp(page, { completed: [...THREE, LAST], shown: THREE });
    await openRoom(page);
    await expect(part(page, 'skip')).toBeVisible();
    await passClickGuard(page);
    await openButton(page).click();
    await page.clock.runFor(10_000);
    expect((await savedDecor(page)).shownRepairs).toEqual(THREE);
    expect(await page.evaluate(() => window.heartSaid.filter(Boolean))).toEqual([]);

    await decor(page, 'done').click();
    await page.clock.runFor(10_000);
    await expect.poll(async () => (await savedDecor(page)).shownRepairs).toEqual([...THREE, LAST]);
    await expect(part(page, 'look')).toBeVisible();
    const said = await page.evaluate(() => window.heartSaid.filter((text) => text.startsWith('Repaired')));
    expect(said).toHaveLength(1);
});

test('＋ Start a reading sprint from Decorate shows the setup', async ({ page }, testInfo) => {
    await setUp(page);
    await openDecorate(page);
    await item(page, PLUM).click();
    const plus = testInfo.project.name === 'phone' ? page.locator('.bottom-bar__plus') : page.locator('[data-sheet-open="plus-sheet"]:visible').first();
    await plus.click();
    await page.locator('#plus-sheet [data-quick-action="reading-sprint"]').click();
    await expect(part(page, 'decorate')).toBeHidden();
    await expect(sprint(page, 'heading')).toBeFocused();
    await expectColor(page, 'walls', null);
});

test('the keyboard alone chooses a tone, tries, buys and leaves, with visible focus', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'keyboard');
    await setUp(page, { points: 60 });
    await openRoom(page);
    await openButton(page).focus();
    await page.keyboard.press('Enter');
    await expect(decor(page, 'heading')).toBeFocused();

    const tabTo = async (target, key = 'Tab') => {
        for (let i = 0; i < 30; i += 1) {
            await page.keyboard.press(key);
            if (await target.evaluate((el) => el === document.activeElement)) break;
        }
        await expect(target).toBeFocused();
        const [style, width] = await target.evaluate((el) => {
            const { outlineStyle, outlineWidth } = getComputedStyle(el);
            return [outlineStyle, parseFloat(outlineWidth)];
        });
        expect(style).toBe('solid');
        expect(width).toBeGreaterThanOrEqual(2);
    };
    await tabTo(tone(page, 'deep'));
    await page.keyboard.press('Space');
    await expect(decor(page, 'tone-name')).toHaveText('Deep');
    await tabTo(item(page, BURGUNDY));
    await page.keyboard.press('Enter');
    await expectColor(page, 'walls', BURGUNDY_RGB);
    await tabTo(inGroup(page, 'walls', 'buy'));
    await page.keyboard.press('Enter');
    await expect(item(page, BURGUNDY)).toBeFocused();
    expect(await purchases(page)).toEqual([BURGUNDY]);
    await tabTo(decor(page, 'done'), 'Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(openButton(page)).toBeFocused();
});

test('saving the sheet with Decorate open stores nothing of it', async ({ page }) => {
    await setUp(page, { points: 60 });
    await openDecorate(page);
    await item(page, BURGUNDY).click();
    // Not requestSubmit(): a required field in the closed book drawer makes the browser block it.
    await page.evaluate(() => document.getElementById('character-sheet').dispatchEvent(new Event('submit', { cancelable: true })));
    await expect.poll(() => page.evaluate(() => localStorage.getItem('characterSheet'))).not.toBeNull();
    const saved = await page.evaluate(() => localStorage.getItem('characterSheet'));
    expect(saved).not.toMatch(/decor|burgundy|heart/i);
    expect((await savedDecor(page)).inUse.walls).toBe('original');
});

test('with reduced motion a color appears at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await setUp(page);
    await openDecorate(page);
    await item(page, BURGUNDY).click();
    await expectColor(page, 'walls', BURGUNDY_RGB);
    await expect(tint(page, 'walls')).toHaveCSS('transition-property', 'none');
    expect(await tint(page, 'walls').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    const moving = await part(page, 'decorate').evaluate((el) =>
        el.getAnimations({ subtree: true }).filter((animation) => animation.playState === 'running').length);
    expect(moving).toBe(0);
});

test('Put it back shows only while an item is tried, in one place with and without Buy; items are 52px high', async ({ page }) => {
    await setUp(page, { points: 45 });
    await openDecorate(page);
    for (const id of ['walls', 'rug', 'booth']) {
        await expect(inGroup(page, id, 'put-back')).toBeHidden();
        await expect(inGroup(page, id, 'buy')).toBeHidden();
    }
    const heights = await part(page, 'decorate').locator('[data-decor-item]').evaluateAll((items) =>
        items.map((el) => el.getBoundingClientRect().height));
    expect(heights).toHaveLength(11);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(51.5);

    const place = (id) => inGroup(page, id, 'put-back').evaluate((el) => {
        const { x, width } = el.getBoundingClientRect();
        return [x, width].map(Math.round);
    });
    await item(page, EMERALD).click(); // the points cover it
    await expect(inGroup(page, 'rug', 'buy')).toBeVisible();
    const withBuy = await place('rug');
    await page.clock.runFor(600); // or, scrolled to the same place, the next tap counts as a double tap
    await item(page, PLUM).click();
    await expect(inGroup(page, 'rug', 'put-back')).toBeHidden();
    await expect(inGroup(page, 'walls', 'buy')).toBeHidden();
    expect(await place('walls')).toEqual(withBuy);
});

test('every control is at least 44px, the row holds its longest text, and nothing overflows', async ({ page }, testInfo) => {
    const sizes = testInfo.project.name === 'phone' ? [[390, 844], [390, 650], [320, 568]] : [[1280, 720], [800, 700]];
    const art = await setUp(page, { points: 10 });
    art.failOnly = 'paper-';
    await openDecorate(page);
    for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await inGroup(page, 'rug', 'row').evaluate((row) => { window.restHeight = row.getBoundingClientRect().height; });
        await item(page, BLUE).click();
        await expect(inGroup(page, 'walls', 'text')).toHaveText(`Midnight blue needs 50 more points. ${TINT_FAILED}`);
        // Also with the longest button and the longest message.
        const heights = await inGroup(page, 'walls', 'row').evaluate((row) => {
            const buy = row.querySelector('[data-decor="buy"]');
            const text = row.querySelector('[data-decor="text"]');
            const measured = [row.getBoundingClientRect().height];
            const [before, wasHidden] = [text.textContent, buy.hidden];
            buy.hidden = false;
            buy.textContent = 'Buy Midnight blue for 60 points';
            text.textContent = 'Your save changed in another tab. Check your points and try again. Midnight blue needs 50 more points.';
            measured.push(row.getBoundingClientRect().height, buy.scrollHeight - buy.clientHeight);
            text.textContent = "Midnight blue is not unlocked yet. The color can't be shown right now.";
            measured[1] = Math.max(measured[1], row.getBoundingClientRect().height);
            text.textContent = "The color can't be shown right now. You can still buy and use it.";
            measured[1] = Math.max(measured[1], row.getBoundingClientRect().height);
            text.textContent = before;
            buy.hidden = wasHidden;
            return [...measured, window.restHeight];
        });
        expect(heights[2], `Buy's label at ${width}`).toBeLessThanOrEqual(0);
        expect(heights[0]).toBeCloseTo(heights[3], 1);
        expect(heights[1]).toBeCloseTo(heights[3], 1);

        const small = await panel(page).evaluate((el) => [...el.querySelectorAll('button, a')]
            .filter((control) => control.checkVisibility())
            .map((control) => ({ label: control.textContent.trim() || control.getAttribute('aria-label'), box: control.getBoundingClientRect() }))
            .filter(({ box }) => box.width < 43.5 || box.height < 43.5)
            .map(({ label, box }) => `${label} ${box.width}x${box.height}`));
        expect(small, `at ${width}`).toEqual([]);
        const overflow = await page.evaluate(([source, vw]) =>
            new Function(`return (${source})`)()(document.querySelector('[data-tab-panel="heart"] .heart-room__side'), vw), [findOverflow.toString(), width]);
        expect(overflow, `at ${width}`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        await inGroup(page, 'walls', 'put-back').click();
    }
});

test('on the desktop the picture stays in sight while the last group is tried', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desktop layout');
    await setUp(page);
    await openDecorate(page);
    await inGroup(page, 'booth', 'row').evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
    await item(page, NAVY).click();
    await expect(part(page, 'frame')).toBeInViewport({ ratio: 0.99 });
});

const middleOf = async (locator) => {
    const { x, y, width, height } = await locator.boundingBox();
    return [x + width / 2, y + height / 2];
};

test.describe('On the phone', () => {
    test.beforeEach(({}, testInfo) => {
        test.skip(testInfo.project.name !== 'phone', 'phone layout');
    });

    for (const [width, height] of [[390, 650], [320, 568]]) {
        test(`at ${width} by ${height} an item and its Buy row fit between the picture and the bottom bar`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await setUp(page, { points: 500 });
            await openRoom(page);
            await openButton(page).click();
            const free = await page.evaluate(() => ({
                top: document.querySelector('.heart-room__picture').getBoundingClientRect().bottom,
                bottom: document.querySelector('.bottom-bar').getBoundingClientRect().top
            }));
            const expectInSight = async (locator, name) => {
                const { top, bottom } = await locator.evaluate((el) => el.getBoundingClientRect());
                const picture = await part(page, 'frame').evaluate((el) => el.getBoundingClientRect().bottom);
                expect(top, `${name}, top`).toBeGreaterThanOrEqual(picture - 0.5);
                expect(bottom, `${name}, bottom`).toBeLessThanOrEqual(free.bottom + 0.5);
            };
            // Opening lands on the heading, below the pinned picture.
            await expectInSight(decor(page, 'heading'), 'the heading');
            await expectInSight(decor(page, 'done'), 'Done');
            await passClickGuard(page);

            for (const id of [BLUE, 'walls-plum', EMERALD, NAVY]) {
                await item(page, id).evaluate((el) => el.scrollIntoView({ block: 'nearest', behavior: 'instant' }));
                await expectInSight(item(page, id), id);
                await item(page, id).click();
                const groupId = id.split('-')[0];
                const row = inGroup(page, groupId, 'row');
                await row.evaluate((el) => el.scrollIntoView({ block: 'nearest', behavior: 'instant' }));
                await expectInSight(row, `the row of ${groupId}`);
                await expectInSight(inGroup(page, groupId, 'buy'), `Buy for ${groupId}`);
            }
        });
    }

    /** Scroll until the item ends this far above the bottom bar: at 10 px its Buy row is below the fold. */
    const putAtBottom = async (page, id, gap = 10) => {
        await item(page, id).evaluate((el, px) => {
            const bar = document.querySelector('.bottom-bar').getBoundingClientRect().top;
            window.scrollBy({ top: el.getBoundingClientRect().bottom - bar + px, behavior: 'instant' });
        }, gap);
        await expect(item(page, id)).toBeInViewport();
    };

    for (const [width, height] of [[390, 844], [390, 650], [320, 844], [320, 650], [320, 568]]) {
        test(`at ${width} by ${height} a tap brings Buy clear of the bottom bar and ＋, and the item does not jump`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await setUp(page, { points: 500 });
            await openDecorate(page);
            // Where the tapped item is before the page has heard of the tap, and right after.
            await page.evaluate(() => {
                const topOf = (event) => event.target.closest('[data-decor-item]')?.getBoundingClientRect().top;
                window.addEventListener('click', (event) => { window.tapped = [topOf(event)]; }, true);
                window.addEventListener('click', (event) => { window.tapped.push(topOf(event)); });
            });
            const clearance = (groupId) => page.evaluate((id) => {
                const boxOf = (selector) => document.querySelector(selector).getBoundingClientRect();
                const inRow = (name) => boxOf(`[data-decor-group="${id}"] [data-decor="${name}"]`);
                const picture = boxOf('.heart-room__picture').bottom;
                const covers = Math.min(boxOf('.bottom-bar').top, boxOf('.bottom-bar__plus').top);
                return Math.floor(Math.min(...['buy', 'put-back'].flatMap((name) =>
                    [covers - inRow(name).bottom, inRow(name).top - picture])));
            }, groupId);

            for (const [id, next] of [[BLUE, PLUM], [PLUM, BLUE], [EMERALD, 'rug-sapphire'], ['booth-forest-green', NAVY], [NAVY, 'booth-aubergine']]) {
                const groupId = id.split('-')[0];
                await putAtBottom(page, id);
                await item(page, id).click();
                await expect(inGroup(page, groupId, 'buy')).toBeVisible();
                const [before, after] = await page.evaluate(() => window.tapped);
                expect(Math.abs(after - before), `${id} at the tap`).toBeLessThan(1);
                await expect.poll(() => clearance(groupId), `Buy for ${id}`).toBeGreaterThanOrEqual(0);

                // From here on nothing needs to move.
                // (A smooth scroll ends so slowly that two frames can be alike before it has.)
                await page.evaluate(async () => {
                    for (let still = 0, last = window.scrollY; still < 20; last = window.scrollY) {
                        await new Promise((resolve) => requestAnimationFrame(resolve));
                        still = window.scrollY === last ? still + 1 : 0;
                    }
                });
                const place = await page.evaluate(() => window.scrollY);
                await item(page, next).evaluate((el) => el.click());
                await expect(item(page, next)).toHaveAttribute('aria-pressed', 'true');
                expect(await clearance(groupId)).toBeGreaterThanOrEqual(0);
                expect(await page.evaluate(() => window.scrollY)).toBe(place);
                await inGroup(page, groupId, 'put-back').evaluate((el) => el.click());
            }
        });
    }

    test('the second tap of a double tap buys nothing where Buy came up under the finger', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' }); // the scroll is over at once
        await setUp(page, { points: 500 });
        await openDecorate(page);
        await putAtBottom(page, BURGUNDY, 91); // the scroll then brings Buy to where the item was
        const finger = await middleOf(item(page, BURGUNDY));
        await page.mouse.click(...finger);
        const isUnder = () => page.evaluate(([left, top]) => document.elementFromPoint(left, top).closest('button')?.dataset.decor, finger);
        await expect.poll(isUnder).toBe('buy');
        await page.mouse.click(...finger);
        await expect(item(page, BURGUNDY)).toHaveAttribute('aria-pressed', 'true');
        await expect(inGroup(page, 'walls', 'buy')).toHaveText('Buy Burgundy for 60 points');
        expect(await purchases(page)).toEqual([]);

        await page.clock.runFor(900);
        await page.mouse.click(...finger);
        await expect(inGroup(page, 'walls', 'text')).toHaveText('Burgundy is yours.');
    });

    for (const [first, second] of [[BLUE, BURGUNDY], [EMERALD, 'rug-sapphire'], ['booth-forest-green', NAVY]]) {
        test(`tapping ${first} and quickly where ${second} was buys nothing, and a calm tap on Buy does`, async ({ page }) => {
            await page.emulateMedia({ reducedMotion: 'reduce' }); // the scroll is over at once
            await setUp(page, { points: 500 });
            await openDecorate(page);
            await putAtBottom(page, second);
            await page.clock.pauseAt(new Date(EVENING.getTime() + 60_000)); // the time between taps is exact
            const groupId = first.split('-')[0];
            const secondPlace = await middleOf(item(page, second));
            const expectNothingBought = async () => {
                await page.waitForTimeout(300); // real time, for a purchase to be stored
                expect(await purchases(page)).toEqual([]);
                await expect(decor(page, 'balance')).toHaveText('500 points');
            };
            await page.mouse.click(...await middleOf(item(page, first)));
            await page.clock.runFor(300);
            await page.mouse.click(...secondPlace);
            await expectNothingBought();

            // Also on Buy itself, wherever it now is, and however often.
            await page.mouse.click(...await middleOf(item(page, first)));
            for (let i = 0; i < 4; i += 1) {
                await page.clock.runFor(300);
                await page.mouse.click(...await middleOf(inGroup(page, groupId, 'buy')));
            }
            await expectNothingBought();

            await page.clock.runFor(1000);
            await page.mouse.click(...await middleOf(inGroup(page, groupId, 'buy')));
            await expect.poll(() => purchases(page)).toEqual([first]);
        });
    }

    for (const [width, height] of [[390, 844], [390, 650], [320, 650], [320, 568]]) {
        test(`at ${width} by ${height} a refusal is written clear of the bottom bar and ＋`, async ({ page }) => {
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await page.setViewportSize({ width, height });
            await setUp(page, { points: 60 });
            await openDecorate(page);
            await putAtBottom(page, BURGUNDY);
            await item(page, BURGUNDY).click();
            await store(page, { readingSprints: [{ ...earned(60)[0], id: 'another-save' }] });
            await pressBuy(page, 'walls');
            const text = inGroup(page, 'walls', 'text');
            await expect(text).toHaveText('Your save changed in another tab. Check your points and try again.');
            const [end, covers] = await text.evaluate((el) => [
                el.getBoundingClientRect().bottom,
                Math.min(...['.bottom-bar', '.bottom-bar__plus'].map((name) => document.querySelector(name).getBoundingClientRect().top))
            ]);
            expect(end).toBeLessThanOrEqual(covers);
        });
    }

    test('the picture stays in sight while colors are tried', async ({ page }) => {
        await setUp(page);
        await openDecorate(page);
        await item(page, NAVY).click();
        await expectColor(page, 'booth', 'rgb(70, 90, 128)');
        await expect(part(page, 'frame')).toBeInViewport({ ratio: 0.99 });
    });
});
