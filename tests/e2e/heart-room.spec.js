const { test, expect, waitForAppReady } = require('./fixtures');
const { seed, serveArt } = require('./helpers/heartRoom');
const { openScene } = require('./helpers/sceneFrame');
const { SEAL, testRoom } = require('../helpers/testRoom');
const heartRoom = require('../../assets/data/heartRoom.json');
const { pieces: PIECES } = require('../../assets/data/displayPieces.json');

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

/** A 1x1 PNG in mid-grey, rgb(128, 128, 128). */
const GREY = Buffer.from([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1,
    8, 2, 0, 0, 0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 120, 218, 99, 104, 104, 104, 0,
    0, 3, 4, 1, 129, 117, 46, 1, 188, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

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

function onlyOn(testInfo, project) {
    test.skip(testInfo.project.name !== project, `${project} layout only`);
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

const panel = (page) => page.locator('[data-tab-panel="heart"]');
const part = (page, name) => panel(page).locator(`[data-heart="${name}"]`);
const frame = (page, theme = 'dark') => panel(page).locator(`.heart-frame[data-theme="${theme}"]`);
const layer = (page, name, theme = 'dark') => panel(page).locator(`.heart-theme[data-theme="${theme}"] img[data-layer="${name}"]`);
const object = (page, file) => panel(page).locator(`.heart-object[data-object="${file}"]`);
const piece = (page, file) => panel(page).locator(`.heart-piece[data-piece="${file}"]`);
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
 * Starting a repair, or entering the room, makes the page ignore pointer clicks for a moment (ui/ignorePointerClicks.js),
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
        const glow = panel(page).locator('.heart-glow[data-glow="chandelier"]');
        await expect(glow).toHaveCSS('animation-name', 'heart-glow-warm');
        await part(page, 'skip').click();
        expect(await opacity()).toBe('1'); // read once: no fade, no delay
        await expectPlaybackOver(page);
        await expect(glow).toHaveCSS('animation-name', 'none');
        await expect(glow).toHaveCSS('opacity', '1');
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
        expect(await saved(page, 'roomDecor')).toMatchObject({ theme: 'light', shownRepairs: [DOORS, DESK] });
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
        await expect(questCards(page, DESK).locator('.quest-date')).toContainText(await page.locator('#quest-month').inputValue());
        await expect(questCards(page, DESK).locator('.quest-date')).toHaveText(/^[A-Z][a-z]+ \d{4}$/);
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

test.describe('Objects in the room', () => {
    const PROPS = {
        passiveItemSlots: [{ slotId: 's1', itemName: 'Garden Gnome' }],
        equippedItems: [{ name: 'Gilded Painting' }],
    };

    test('a displayed gnome and an equipped painting are in the ruined room', async ({ page }) => {
        const art = await serveArt(page);
        await seed(page, { extra: PROPS });
        await openRoom(page);
        await expectNothingPlays(page);
        for (const file of ['gnome', 'gnome-shadow']) await expect(object(page, file)).toHaveCSS('opacity', '1');
        for (const file of ['gilded-painting', 'gilded-painting-shadow']) await expect(piece(page, file)).toHaveCSS('opacity', '1');
        await expect(object(page, 'moth')).toHaveCSS('opacity', '0');
        await expect(message(page)).toBeHidden();
        const props = art.urls.map((url) => url.split('/').pop()).filter((file) => !/^(dark|light)-/.test(file));
        expect(props.sort()).toEqual(['gilded-painting-shadow.webp', 'gilded-painting.webp', 'gnome-shadow.webp', 'gnome.webp']);
    });

    test('a missing gnome holds up nothing', async ({ page }) => {
        const art = await serveArt(page);
        art.failOnly = '/gnome.webp';
        await seed(page, { completed: [DESK], extra: PROPS });
        await openRoom(page);
        await expect(part(page, 'progress')).toHaveText('1 of 5 projects repaired', { timeout: 10_000 });
        await expectPlaybackOver(page, { timeout: 10_000 });
        await expect(message(page)).toBeHidden();
        await expect(piece(page, 'gilded-painting')).toHaveCSS('opacity', '1');
        expect(art.urls.filter((url) => url.endsWith('/gnome.webp'))).not.toEqual([]);
        await expect(object(page, 'gnome')).toBeHidden();
        await expect(object(page, 'gnome-shadow')).toHaveCSS('opacity', '0');
        expect(await said(page)).toEqual([repaired(DESK)]);
        expect(await shownRepairs(page)).toEqual([DESK]);
    });

    const animation = (locator) => locator.evaluate((el) => getComputedStyle(el).animationName);

    test('three atmospheres at once around the reader, in the ruined room', async ({ page }) => {
        await serveArt(page);
        const { root, show, object: prop, effect } = await openScene(page);
        await show({ reader: 'reading', atmospheres: ['the-cozy-hearth', 'the-herbalists-nook', 'the-candlight-study'] });
        for (const file of ['fire', 'tea', 'tea-shadow', 'candle', 'candle-shadow', 'reader', 'reader-shadow', 'reader-toe', 'skin-brown']) {
            await expect(prop(file)).toHaveCSS('opacity', '1');
        }
        await expect(root.locator('.heart-object.on')).toHaveCount(9);
        await expect(root.locator('.heart-effect')).toHaveCount(3);
        expect(await animation(effect('tea').locator('.heart-steam'))).toBe('heart-steam-rise');
        expect(await animation(effect('fire').locator('.heart-ember').first())).toBe('heart-glow-flicker');
        await expect(prop('fire')).toHaveCSS('filter', 'none');
        await expect(root).not.toHaveClass(/heart-frame--no-art/);

        // Another joins the tea, by day: every object is warmed, not only the cat.
        await show({ theme: 'light', atmospheres: ['the-herbalists-nook', 'head-in-the-clouds'] });
        for (const file of ['tea', 'tea-shadow', 'clouds', 'clouds-shadow']) await expect(prop(file)).toHaveCSS('opacity', '1');
        for (const file of ['fire', 'candle', 'reader']) await expect(prop(file)).toHaveCSS('opacity', '0');
        await expect(prop('clouds')).toHaveCSS('filter', /sepia/);
        await expect(root.locator('.heart-effect')).toHaveCount(1);
    });

    test('objects that load before the room stay hidden until it is visible', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' }); // no fade that starts at 0 to be fooled by
        const art = await serveArt(page);
        const release = art.hold('/dark-rundown');
        const { root, startShowing, object: prop, effect } = await openScene(page);
        const repairs = [DESK, CHANDELIER];
        await startShowing({ completed: repairs, shown: repairs, places: { 'own-gnome': 'garden-gnome' }, atmospheres: ['the-herbalists-nook'] });
        const glow = (name) => root.locator(`.heart-glow[data-glow="${name}"]`);
        const early = [prop('gnome'), prop('gnome-shadow'), prop('tea'), effect('tea'), glow('desk'), glow('chandelier')];
        for (const file of ['gnome', 'gnome-shadow', 'tea']) await expect(prop(file)).toHaveClass(/\bon\b/); // loaded
        await expect(effect('tea')).toHaveCount(1);
        await expect(root).not.toHaveAttribute('data-theme');
        for (const locator of early) await expect(locator).toHaveCSS('opacity', '0');

        release();
        await expect(root).toHaveAttribute('data-theme', 'dark');
        for (const locator of early) await expect(locator).toHaveCSS('opacity', '1');
    });

    test('objects still show when every picture of the room itself fails', async ({ page }) => {
        const art = await serveArt(page);
        art.failOnly = '/dark-';
        await seed(page, { extra: PROPS });
        await openRoom(page);
        await expect(message(page)).toBeVisible();
        await expect(object(page, 'gnome')).toHaveCSS('opacity', '1');
        await expect(outline(page, DESK)).toBeVisible();
    });

    test('with reduced motion objects appear at once and nothing moves', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await serveArt(page);
        const { show, object: prop, effect } = await openScene(page);
        await show({ atmospheres: ['the-cozy-hearth', 'the-herbalists-nook'] });
        await expect(prop('fire')).toHaveCSS('opacity', '1');
        await expect(prop('fire')).toHaveCSS('transition-duration', '0s');
        await expect(effect('tea')).toHaveCount(1);
        expect(await animation(effect('tea').locator('.heart-steam'))).toBe('none');
        expect(await animation(effect('fire').locator('.heart-ember').first())).toBe('none');
    });

    test('outlines that cannot be selected take no click, focus or name', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' }); // still pins
        await serveArt(page);
        const { root, show } = await openScene(page);
        const desk = root.locator(`.heart-outline[data-project-id="${DESK}"]`);
        const picked = () => page.evaluate(() => window.picked);
        const clickDesk = async () => {
            const { x, y, width, height } = await desk.locator('polygon').boundingBox();
            await page.mouse.click(x + width / 2, y + height / 2);
        };
        const buttons = root.getByRole('button');

        await show({ selectable: true });
        await expect(buttons).toHaveCount(5);
        await clickDesk();
        expect(await picked()).toEqual([DESK]);
        await desk.focus();
        await expect(desk).toBeFocused();

        await show({ selectable: false });
        await expect(buttons).toHaveCount(0);
        await expect(desk).not.toBeFocused();
        await clickDesk();
        expect(await picked()).toEqual([DESK]);
        expect(await desk.evaluate((el) => { el.focus(); return document.activeElement === el; })).toBe(false);

        await show({});
        await expect(buttons).toHaveCount(5);
        await clickDesk();
        expect(await picked()).toEqual([DESK, DESK]);
    });

    test.describe('pieces in the spots', () => {
        const [CAT, RAVEN, MOTH, DRAGON, GRAMOPHONE, PAINTING, CANDLE] = ['tome-bound-cat', 'raven-familiar', 'mystical-moth',
            'pocket-dragon', 'the-soundscape-spire', 'gilded-painting', 'warding-candle'];

        /** The scene with the pieces' own pictures answered too. */
        async function openPieces(page, room = null) {
            await serveArt(page, room ? 'test-room/v1' : 'heart/v3');
            const art = await serveArt(page, 'pieces/v1');
            const opened = await openScene(page, room);
            return { art, ...opened, piece: (file) => opened.root.locator(`.heart-piece[data-piece="${file}"]`) };
        }

        for (const [name, room, places] of [
            ['the Heart', null, { 'floor-1': RAVEN, 'floor-2': GRAMOPHONE, 'floor-3': CAT, 'floor-4': MOTH, 'floor-5': DRAGON, 'wall-1': PAINTING, 'wall-4': CANDLE }],
            ['a room with a flipped spot', testRoom, { 'floor-1': RAVEN, 'floor-2': MOTH, 'wall-1': CANDLE }],
        ]) {
            test(`the foot of a piece is on its spot, at every size, whole and zoomed: ${name}`, async ({ page }) => {
                await page.emulateMedia({ reducedMotion: 'reduce' }); // the camera arrives at once
                const { root, show } = await openPieces(page, room);
                await show({ places });
                await expect(root.locator('.heart-piece.on')).toHaveCount(2 * Object.keys(places).length);
                const { spots, cameras } = room ?? heartRoom;
                for (const width of [1280, 390, 320]) {
                    await page.setViewportSize({ width, height: 800 });
                    // As wide as the room's own frame is there (heart-room.css).
                    await root.evaluate(async (el, px) => {
                        el.style.width = `${px}px`;
                        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))); // drawn at that size
                    }, width === 1280 ? 700 : width - 58);
                    for (const camera of Object.keys(cameras)) {
                        await page.evaluate((to) => window.lookAt(to), camera);
                        const boxes = await root.evaluate((el) => {
                            const rect = (node) => { const { left, top, width: w, height: h } = node.getBoundingClientRect(); return { left, top, w, h }; };
                            return { cam: rect(el.querySelector('.heart-cam')),
                                pictures: [...el.querySelectorAll('.heart-piece')].map((img) => ({ ...img.dataset, ...rect(img) })) };
                        });
                        for (const { spot, piece, left, top, w, h } of boxes.pictures) {
                            const { foot: [x, y], flip } = spots.find(({ id }) => id === spot);
                            const isShadow = piece.endsWith('-shadow');
                            const { size, foot } = PIECES[piece.replace('-shadow', '')];
                            const across = foot[0] / size[0];
                            const where = `${piece} at ${width}, ${camera}`;
                            const isAt = left + (flip && !isShadow ? 1 - across : across) * w;
                            expect(Math.abs(isAt - (boxes.cam.left + (x / 2048) * boxes.cam.w)), where).toBeLessThan(0.05);
                            expect(Math.abs(top + (foot[1] / size[1]) * h - (boxes.cam.top + (y / 2048) * boxes.cam.h)), where).toBeLessThan(0.05);
                        }
                    }
                }
            });
        }

        test('three quick choices with slow pictures: the old piece stays, then the last one is there, and never two', async ({ page }) => {
            const { art, root, show, startShowing, piece } = await openPieces(page);
            await show({ places: { 'floor-1': PAINTING, 'floor-3': RAVEN } });
            await expect(piece(RAVEN)).toHaveCSS('opacity', '1');
            const [cat, gramophone, moth] = [CAT, GRAMOPHONE, MOTH].map((id) => art.hold(`/${id}`));
            for (const id of [CAT, GRAMOPHONE, MOTH]) await startShowing({ places: { 'floor-3': id } });
            await expect.poll(() => art.urls.filter((url) => url.includes(MOTH)).length).toBe(2);
            await expect(piece(RAVEN)).toHaveCSS('opacity', '1');
            cat();
            // How many things there are in the spot, in every frame until the last one is there.
            await page.evaluate((last) => {
                window.seen = new Set();
                const look = () => {
                    const on = [...document.querySelectorAll('#test-frame .heart-piece[data-spot="floor-3"]')]
                        .filter((el) => !el.dataset.piece.endsWith('-shadow') && Number(getComputedStyle(el).opacity) > 0);
                    window.seen.add(on.map((el) => el.dataset.piece).join('+'));
                    if (!window.seen.has(last)) requestAnimationFrame(look);
                };
                look();
            }, MOTH);
            gramophone();
            await page.waitForTimeout(300); // they arrive, and nothing changes
            moth();
            await expect(piece(MOTH)).toHaveCSS('opacity', '1');
            await expect.poll(() => page.evaluate(() => [...window.seen])).toEqual([RAVEN, MOTH]);
            await expect(root.locator('.heart-piece[data-spot="floor-3"]')).toHaveCount(2);
        });

        /** Show each of `saves` in turn; for every frame, the opacity of each of `files` that is on the page. */
        const watch = (page, saves, files) => page.evaluate(async ([steps, names]) => {
            const seen = [];
            for (const save of steps) {
                void window.showRoom(save);
                const until = performance.now() + 1500; // longer than any fade
                do {
                    await new Promise(requestAnimationFrame);
                    seen.push(names.map((name) => [...document.querySelectorAll(`#test-frame :is([data-piece="${name}"], [data-object="${name}"])`)]
                        .map((el) => Number(getComputedStyle(el).opacity))));
                } while (performance.now() < until);
            }
            return seen;
        }, [saves, files]);

        for (const [name, ...stops] of [
            ['from spot to spot and back', 'floor-1', 'floor-3', 'floor-1'],
            ['from a spot to its own place and back', 'floor-1', 'own-raven', 'floor-1', 'own-raven'],
        ]) {
            test(`a moved thing is never visible in two places: ${name}`, async ({ page }) => {
                await serveArt(page, 'pieces/v1');
                await serveArt(page, 'test-room/v1');
                const { root, show } = await openScene(page, testRoom);
                const at = (spot) => ({ completed: [SEAL], shown: [SEAL], places: { [spot]: 'raven-familiar' } });
                await show(at(stops[0]));
                await expect(root.locator(':is([data-piece="raven-familiar"], [data-object="raven"]).on')).toHaveCSS('opacity', '1');
                const frames = await watch(page, stops.slice(1).map(at), ['raven-familiar', 'raven', 'raven-familiar-shadow', 'raven-shadow']);
                const visible = (opacities) => opacities.flat().filter((n) => n > 0);
                for (const [piece, object, pieceShadow, shadow] of frames) {
                    expect(visible([piece, object]).length).toBeLessThanOrEqual(1);
                    expect(visible([pieceShadow, shadow]).length).toBeLessThanOrEqual(1);
                }
                expect(visible(frames.at(-1).slice(0, 2))).toEqual([1]);
                // With no fade at all this would prove little.
                expect(frames.some((frame) => visible(frame).some((n) => n < 1))).toBe(true);
            });
        }

        test('on their own place the two cats still fade into each other, without a gap', async ({ page }) => {
            await serveArt(page);
            const { show, object: prop } = await openScene(page);
            const save = (reader) => ({ completed: [NOOKS], shown: [NOOKS], places: { 'own-cat': 'tome-bound-cat' }, reader });
            await show(save('reading'));
            await expect(prop('cat')).toHaveCSS('opacity', '1');
            const frames = await watch(page, [save(null), save('reading')], ['cat', 'cat-awake']);
            for (const [[asleep], [awake]] of frames) expect(asleep + awake).toBeGreaterThan(0.5);
            expect(frames.at(-1)).toEqual([[1], [0]]);
        });

        test('a piece fades in where nothing stood, and is gone at once when its spot is emptied', async ({ page }) => {
            const { show, piece } = await openPieces(page);
            await show({});
            const opacities = (places) => page.evaluate(async ([wanted, file]) => {
                void window.showRoom({ places: wanted });
                const target = Object.keys(wanted).length ? 1 : 0;
                const seen = [];
                const until = performance.now() + 5000;
                do {
                    await new Promise(requestAnimationFrame);
                    const el = document.querySelector(`#test-frame .heart-piece[data-piece="${file}"]`);
                    if (el) seen.push(Number(getComputedStyle(el).opacity));
                } while (seen.at(-1) !== target && performance.now() < until);
                return seen;
            }, [places, CAT]);
            const shown = await opacities({ 'floor-3': CAT });
            expect(shown.at(-1)).toBe(1);
            expect(shown.some((n) => n > 0 && n < 1), shown.join()).toBe(true);
            expect(await opacities({})).toEqual([0]); // in the first frame
            await expect(piece(CAT)).not.toHaveClass(/\bon\b/);
        });

        test('pictures that fail leave the spot empty and the room as it is; the next show() has them', async ({ page }) => {
            const { art, root, show, piece } = await openPieces(page);
            art.fail = true;
            await show({ places: { 'floor-3': CAT, 'wall-1': PAINTING } });
            await expect.poll(() => art.urls.length).toBe(4);
            await expect(root).toHaveAttribute('data-theme', 'dark');
            await expect(root).not.toHaveClass(/heart-frame--no-art/);
            await expect(root.locator('.heart-piece')).toHaveCount(0); // so no broken-picture icon
            art.fail = false;
            await show({ places: { 'floor-3': CAT, 'wall-1': PAINTING } });
            await expect(piece(CAT)).toHaveCSS('opacity', '1');
            await expect(piece(PAINTING)).toHaveCSS('opacity', '1');
        });

        test('the light theme warms them, the notes rise from the gramophone, and the marked spot is seen in both themes', async ({ page }) => {
            const { root, show, startShowing, piece, effect } = await openPieces(page);
            const mark = root.locator('.heart-spot-mark');
            await startShowing({ places: { 'floor-2': GRAMOPHONE }, markedSpot: 'floor-3' });
            await expect(root).toHaveAttribute('data-theme', 'dark');
            await expect(piece(GRAMOPHONE)).toHaveCSS('filter', 'none');
            expect(await animation(effect(GRAMOPHONE).locator('.heart-steam'))).toBe('heart-steam-rise');
            await expect(mark).toHaveCSS('opacity', '1');
            await expect(mark.locator('ellipse').last()).toHaveCSS('stroke', 'rgb(255, 225, 154)');
            await expect(mark.locator('ellipse').first()).toHaveCSS('stroke', 'rgb(26, 18, 16)');

            await show({ places: { 'floor-2': GRAMOPHONE }, markedSpot: 'wall-3', theme: 'light' });
            await expect(piece(GRAMOPHONE)).toHaveCSS('filter', /sepia/);
            await expect(mark.locator('rect')).toHaveCount(2);
            await expect(mark.locator('rect').first()).toHaveCSS('fill', 'none');
        });
    });

    test.describe('colors', () => {
        const BURGUNDY = { walls: { tint: '#7a2430' }, rug: null, booth: null };
        const REPAIRS = { completed: [DOORS], shown: [DOORS] };
        // In percent of the room, on both sides of two edges of the wallpaper's box (heartRoom.json).
        const ON_WALL = [[8, 20], [50, 71]];
        const OFF_WALL = [[5, 20], [50, 74.5]];

        /** The room in grey, without fades. */
        async function openGreyScene(page, room = null) {
            await page.emulateMedia({ reducedMotion: 'reduce' });
            const art = await serveArt(page, ...(room ? ['test-room/v1'] : []));
            art.picture = GREY;
            return { art, ...await openScene(page, room) };
        }

        /** Resolves once the scene has reported `count` tints, with all of them. */
        async function tinted(page, count = 1) {
            await page.waitForFunction((n) => window.tinted.length >= n, count);
            return page.evaluate(() => window.tinted);
        }

        /** The colors on screen at some points of the room. */
        async function colorsAt(page, root, points) {
            const shot = (await root.locator('.heart-cam').screenshot()).toString('base64');
            return page.evaluate(async ({ png, at }) => {
                const image = new Image();
                image.src = `data:image/png;base64,${png}`;
                await image.decode();
                const canvas = document.createElement('canvas');
                canvas.width = image.width;
                canvas.height = image.height;
                const context = canvas.getContext('2d');
                context.drawImage(image, 0, 0);
                return at.map(([x, y]) => [...context.getImageData(
                    Math.floor((x / 100) * image.width), Math.floor((y / 100) * image.height), 1, 1
                ).data].slice(0, 3));
            }, { png: shot, at: points });
        }
        const lightness = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
        const expectGrey = (colors) => colors.forEach((color) =>
            color.forEach((n) => expect(Math.abs(n - 128), `${color}`).toBeLessThanOrEqual(2)));
        /** Reddish, but as light as the grey below it: solid burgundy is half as light. */
        const expectBurgundyOverGrey = (colors) => colors.forEach((color) => {
            expect(color[0] - color[1], `${color}`).toBeGreaterThan(30);
            expect(Math.abs(lightness(color) - 128), `${color}`).toBeLessThanOrEqual(4);
        });

        test('wallpaper colors the wall and nothing beside it, in both themes', async ({ page }) => {
            const { root, show } = await openGreyScene(page);
            // Hangs on the wall: an object keeps its own color.
            const ON_PAINTING = [[28.3, 27.6]]; // the middle of wall-1
            const withPainting = { ...REPAIRS, places: { 'wall-1': 'gilded-painting' } };
            await show(REPAIRS);
            expectGrey(await colorsAt(page, root, [...ON_WALL, ...OFF_WALL]));

            await show({ ...REPAIRS, look: BURGUNDY });
            expect(await tinted(page)).toEqual([['walls', true]]);
            expectBurgundyOverGrey(await colorsAt(page, root, ON_WALL));
            expectGrey(await colorsAt(page, root, OFF_WALL));

            expectBurgundyOverGrey(await colorsAt(page, root, ON_PAINTING));
            await show({ ...withPainting, look: BURGUNDY });
            await expect(root.locator('.heart-piece[data-piece="gilded-painting"]')).toHaveCSS('opacity', '1');
            expectGrey(await colorsAt(page, root, ON_PAINTING));

            await show({ ...REPAIRS, look: BURGUNDY, theme: 'light' }); // loads after the tint
            await expect(root).toHaveAttribute('data-theme', 'light');
            expectBurgundyOverGrey(await colorsAt(page, root, ON_WALL));
            expectGrey(await colorsAt(page, root, OFF_WALL));

            await show(REPAIRS);
            expectGrey(await colorsAt(page, root, ON_WALL));
        });

        test('a mask that fails leaves the original wall and marks nothing', async ({ page }) => {
            const { art, root, show } = await openGreyScene(page);
            art.failOnly = '/paper-doors.webp';
            await show({ ...REPAIRS, look: BURGUNDY });
            expect(await tinted(page)).toEqual([['walls', false]]);
            expectGrey(await colorsAt(page, root, ON_WALL));
            await expect(root).not.toHaveClass(/heart-frame--no-art/);

            art.failOnly = null;
            await show({ ...REPAIRS, look: BURGUNDY });
            expect(await tinted(page, 2)).toEqual([['walls', false], ['walls', true]]);
            expectBurgundyOverGrey(await colorsAt(page, root, ON_WALL));
        });

        test('a color never shows as a solid block: not before the room, nor where its pictures failed', async ({ page }) => {
            const { art, root, show, startShowing } = await openGreyScene(page);
            const release = art.hold('/dark-rundown');
            await startShowing({ look: BURGUNDY });
            expect(await tinted(page)).toEqual([['walls', true]]);
            const walls = root.locator('.heart-tint[data-tint="walls"]');
            await expect(walls).toHaveCSS('opacity', '0');
            release();
            await expect(walls).toHaveCSS('opacity', '1');

            art.failOnly = '/light-';
            await show({ look: BURGUNDY, theme: 'light' });
            await expect(root).toHaveClass(/heart-frame--no-art/);
            // As dark as the empty frame behind it (43); solid burgundy is 63.
            for (const color of await colorsAt(page, root, ON_WALL)) expect(lightness(color)).toBeLessThan(50);
        });

        test('stone brightens and darkens the wall below it by exactly its two colors', async ({ page }) => {
            const { root, show } = await openGreyScene(page, testRoom);
            const [ON_STONE, OFF_STONE, UNDER_CLUTTER] = [[50, 30], [2, 30], [50, 62.5]]; // see testRoom.js
            const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
            const paints = [
                { dodge: '#0a0000', multiply: '#ff7364' },
                { dodge: '#664d33', multiply: '#ffffff' },
                { dodge: '#c0c0c0', multiply: '#867d74' }, // as bright as it gets, then darker
            ];
            for (const stone of paints) {
                await show({ look: { 'test-walls': { stone } } });
                await expect(root.locator('.heart-tint.on')).toHaveCount(2);
                const [wall, beside, clutter] = await colorsAt(page, root, [ON_STONE, OFF_STONE, UNDER_CLUTTER]);
                const [dodge, multiply] = [channels(stone.dodge), channels(stone.multiply)];
                wall.forEach((n, i) => {
                    const expected = Math.min(255, 128 / (1 - dodge[i])) * multiply[i];
                    expect(Math.abs(n - expected), `${JSON.stringify(stone)}: ${wall}`).toBeLessThanOrEqual(2);
                });
                expectGrey([beside, clutter]);
            }
            await show({});
            expectGrey(await colorsAt(page, root, [ON_STONE]));
        });

        test('the first stone color fades in with both its layers together', async ({ page }) => {
            await serveArt(page, 'test-room/v1');
            const { root, show } = await openScene(page, testRoom);
            await show({});
            await expect(root.locator('.heart-theme').first()).toHaveCSS('opacity', '1');
            const frames = await page.evaluate(async () => {
                void window.showRoom({ look: { 'test-walls': { stone: { dodge: '#664d33', multiply: '#867d74' } } } });
                const seen = [];
                const until = performance.now() + 5000;
                do {
                    await new Promise(requestAnimationFrame);
                    seen.push([...document.querySelectorAll('#test-frame .heart-tint')].map((el) => Number(getComputedStyle(el).opacity)));
                } while (!seen.at(-1).every((n) => n === 1) && performance.now() < until);
                return seen;
            });
            expect(frames.at(-1)).toEqual([1, 1]);
            for (const [dodge, multiply] of frames) expect(multiply, JSON.stringify(frames)).toBeCloseTo(dodge, 2);
        });

        test('in a browser without masks no color covers the room', async ({ page }) => {
            // Chrome with every mask property renamed to one it does not know, in the rules and the script.
            const withoutMasks = (pattern, change) => page.route(pattern, async (route) => {
                const response = await route.fetch();
                await route.fulfill({ response, body: change(await response.text()) });
            });
            await withoutMasks('**/heart-room.css*', (css) => css.replaceAll('mask-', 'nomask-'));
            await withoutMasks('**/RoomScene.js*', (js) => js.replaceAll('webkitMask', 'noMask')
                .replaceAll('.maskImage', '.noMaskImage'));
            await serveArt(page, 'test-room/v1');
            for (const [room, look] of [[null, BURGUNDY], [testRoom, { 'test-walls': { stone: { dodge: '#664d33', multiply: '#867d74' } } }]]) {
                const { root, show } = await openGreyScene(page, room);
                await show({ look });
                expect(await tinted(page)).toHaveLength(1);
                const tint = root.locator('.heart-tint.on');
                await expect(tint).toHaveCount(room ? 2 : 1);
                await expect(tint.first().locator('.heart-tint__cut').first()).toHaveCSS('mask-image', 'none'); // or this tests nothing
                expectGrey(await colorsAt(page, root, [...ON_WALL, ...OFF_WALL]));
            }
        });

        for (const { name, room, theme, look } of [
            { name: 'the Heart, dark', room: null, theme: 'dark', look: BURGUNDY },
            { name: 'the Heart, light', room: null, theme: 'light', look: BURGUNDY },
            { name: 'stone', room: testRoom, theme: 'dark', look: { 'test-walls': { stone: { dodge: '#664d33', multiply: '#867d74' } } } },
        ]) {
            test(`the first color fades in from nothing, not from the color of the text: ${name}`, async ({ page }) => {
                await serveArt(page, ...(room ? ['test-room/v1'] : []));
                const { show, root } = await openScene(page, room);
                await show({ ...REPAIRS, theme });
                const starts = await page.evaluate(async (save) => {
                    void window.showRoom(save);
                    const tints = [...document.querySelectorAll('#test-frame .heart-tint')];
                    const fades = new Map();
                    const until = performance.now() + 5000;
                    const isReady = () => fades.size > 0 && [...fades.keys()].every((el) => el.matches('.on') && el.children.length);
                    while (!isReady() && performance.now() < until) {
                        // Hold each fade of a color as soon as it is there.
                        for (const el of tints) {
                            const fade = el.getAnimations().find(({ transitionProperty }) => transitionProperty === 'color');
                            if (fade && !fades.has(el)) { fade.pause(); fades.set(el, fade); }
                        }
                        await new Promise(requestAnimationFrame);
                    }
                    return [...fades].flatMap(([el, fade]) => {
                        fade.currentTime = 0;
                        return [...el.children].map((cut) => getComputedStyle(cut).backgroundColor);
                    });
                }, { ...REPAIRS, theme, look });
                expect(starts.length).toBeGreaterThan(0);
                expect([...new Set(starts)]).toEqual(['rgba(0, 0, 0, 0)']);
                await expect(root.locator('.heart-tint.on')).toHaveCount(room ? 2 : 1);
            });
        }

        test('pictures fade where they are: they never slide to a new place or size', async ({ page }) => {
            await serveArt(page);
            const { root, show } = await openScene(page);
            await show({ places: { 'wall-1': 'gilded-painting' }, reader: 'reading' });
            const animated = await root.evaluate((el) => [...new Set([...el.querySelectorAll('img')]
                .flatMap((img) => getComputedStyle(img).transitionProperty.split(', ')))]);
            expect(animated.filter((property) => property !== 'none')).toEqual(['opacity']);
        });

        test('colors fade, except with reduced motion', async ({ page }) => {
            await serveArt(page);
            const { root, show } = await openScene(page);
            await show({ look: BURGUNDY });
            const walls = root.locator('.heart-tint[data-tint="walls"]');
            await expect(walls).toHaveCSS('transition-property', 'opacity, color');
            await expect(walls).toHaveCSS('transition-duration', '0.5s, 0.5s');
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await expect(walls).toHaveCSS('transition-duration', '0s');
            await expect(walls).toHaveCSS('opacity', '1');
        });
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
        await page.locator('[data-go-wing="6"]').click();
        await waitUntilClicksWork(page);
        await page.locator(`[data-library="panel"] .add-to-quest-tracker-btn[data-project-id="${DESK}"]`).click();
        await expect(page).toHaveURL(/#quests$/);
        await waitUntilClicksWork(page);

        await openRoom(page);
        await expect(project(page, DESK)).toHaveAttribute('data-state', 'in-progress');
        await expect(panel(page).locator(`[data-heart-start="${DESK}"]`)).toHaveCount(0);
        await waitUntilClicksWork(page); // entering the room from another section pauses clicks too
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
            expect(Math.min(width, height), String(locator)).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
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
