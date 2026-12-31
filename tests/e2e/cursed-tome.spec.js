const { test, expect, waitForAppReady } = require('./fixtures');
const { inDatabase } = require('./helpers/database');
const { findOverflow } = require('./helpers/overflow');
const { seed, serveArt } = require('./helpers/heartRoom');
const dungeonRooms = require('../../assets/data/dungeonRooms.json');
const room = require('../../assets/data/cursedTomeRoom.json');

/**
 * The Cursed Tome, room 4 of the library (#cursed-tome), in a real browser: the way in, the eight mixes
 * of its three steps, their playback, what is for sale, what stands in it, and a sprint. The room code
 * it shares with the Heart has its own specs (heart-*.spec.js, room-placing, two-rooms).
 *
 * The repository has no room art: serveArt() answers every picture with one pixel.
 */

const SHEET = 'character-sheet.html';
const EVENING = new Date(2026, 11, 29, 20, 0);
const [TOME, HEART] = ['cursed-tome', 'heart'];
const [SWEEP, MEND, VAULT] = ['declutter-cursed-tome', 'repair-cursed-tome', 'seal-cursed-vault'];
const ALL = [SWEEP, MEND, VAULT];
const NAMES = { [SWEEP]: "Clear the Tome's Chamber", [MEND]: "Mend the Chamber's Furniture", [VAULT]: 'Seal the Cursed Vault' };
const FURNITURE = ['window', 'cabinet', 'bookcase', 'statue', 'chair'];
const [ANGEL, STAINED] = ['tome-statue-angel', 'tome-window-stained'];

/** The room's challenge, drawn from the deck: this unlocks the room. */
const DRAWN = {
    id: 'q-dungeon', type: '♠ Dungeon Crawl', roomNumber: '4', isEncounter: false, prompt: dungeonRooms['4'].challenge,
    month: 'December', year: '2026', book: '', notes: '', dateAdded: '2026-12-01T00:00:00.000Z'
};
const earned = (points) => Array.from({ length: Math.ceil(points / 60) }, (_none, i) => {
    const minutes = Math.min(60, points - i * 60);
    return {
        id: `s${i}`, startedAt: '2026-12-27T01:00:00.000Z', plannedMinutes: 60, minutes, finished: false, points: minutes,
        atmospheres: [], bookId: null, bookTitle: null
    };
});
const active = (...ids) => ({
    atmosphericBuffs: Object.fromEntries(ids.map((id) => [id, { daysUsed: 4, isActive: true, loggedOn: [] }]))
});

const panel = (page, section = TOME) => page.locator(`[data-tab-panel="${section}"]`);
const part = (page, name, section) => panel(page, section).locator(`[data-heart="${name}"]`);
const frame = (page) => panel(page).locator('.heart-frame[data-theme="dark"]');
const object = (page, id) => panel(page).locator(`.heart-object[data-object="${id}"]`);
const sprint = (page, name, section) => panel(page, section).locator(`[data-sprint="${name}"]`);
const group = (page, id) => panel(page).locator(`[data-decor-group="${id}"]`);
const inGroup = (page, id, name) => group(page, id).locator(`[data-decor="${name}"]`);
const item = (page, id) => panel(page).locator(`[data-decor-item="${id}"]`);
const tints = (page) => panel(page).locator('.heart-tint[data-tint="tome-walls"]');
const saved = (page, key) => page.evaluate((name) => JSON.parse(localStorage.getItem(name)), key);
const said = (page) => page.evaluate(() => window.heartSaid);
const repaired = (id) => `Repaired: ${NAMES[id]}.`;
/** The layers that show, in paint order. */
const shownLayers = (page) => panel(page).locator('img[data-layer].on').evaluateAll((all) => all.map((img) => img.dataset.layer));
const inPaintOrder = (names) => [...room.stack, ...room.over].filter((name) => names.includes(name));

async function setUp(page, { extra, ...save } = {}) {
    await serveArt(page);
    const art = await serveArt(page, 'cursed-tome/v1');
    await seed(page, { quests: [DRAWN], ...save, extra: { ...extra } });
    return art;
}
async function open(page, section = TOME) {
    await page.goto(`${SHEET}#${section}`, { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
}
async function reload(page) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
}
async function goTo(page, section) {
    await page.evaluate((id) => { window.location.hash = id; }, section);
    await expect(panel(page, section)).toBeVisible();
}
/** After a change of screen the page ignores pointer clicks for half a second. */
const passClickGuard = (page) => page.waitForTimeout(600);
async function openDecorate(page) {
    await passClickGuard(page);
    await part(page, 'decorate-open').click();
    await expect(part(page, 'decorate')).toBeVisible();
    await passClickGuard(page);
}

test.describe('The way in', () => {
    test('from its details on the map, and back to them', async ({ page }) => {
        await setUp(page);
        await serveArt(page, 'library-map/v1');
        await open(page, 'restoration');
        const list = page.locator('[data-library="panel"]');
        await list.getByRole('button', { name: /Shadow Quarter/ }).first().click();
        await passClickGuard(page);
        await list.getByRole('button', { name: /^The Cursed Tome/ }).first().click();
        await passClickGuard(page);
        await list.getByRole('link', { name: 'Enter the room' }).first().click();
        await expect(page).toHaveURL(/#cursed-tome$/);
        await expect(frame(page)).toBeVisible();
        await expect(panel(page).getByRole('heading', { name: 'The Cursed Tome' })).toBeVisible();
        await passClickGuard(page);
        await panel(page).getByRole('link', { name: 'Back to the map' }).click();
        await expect(page).toHaveURL(/#restoration$/);
        await expect(list.locator('.library-panel__heading')).toHaveText('The Cursed Tome');
    });

    const map = (page) => page.locator('[data-library="map"]');
    const list = (page) => page.locator('[data-library="panel"]');
    const onMap = (page) => map(page).locator('[data-map-room="4"]');
    const isPhone = () => test.info().project.name === 'phone';
    /** A press in the middle of a wing's room: a finger on the phone, a mouse on a computer. */
    async function pressRoom(page, number) {
        const hit = map(page).locator(`[data-map-room="${number}"] .library-map__hit`);
        await hit.scrollIntoViewIfNeeded();
        await passClickGuard(page);
        const { x, y, width, height } = await hit.boundingBox();
        if (isPhone()) await page.touchscreen.tap(x + width / 2, y + height / 2);
        else await page.mouse.click(x + width / 2, y + height / 2);
    }
    /** The room can be pressed: on the phone once its wing fills the map, on a computer always. */
    async function showOnMap(page) {
        if (isPhone()) await pressRoom(page, '4'); // the whole wing is one button
        await expect(onMap(page)).toHaveAttribute('role', 'button');
        await expect(map(page)).not.toHaveClass(/is-moving/);
    }
    const openMap = async (page, save) => {
        await setUp(page, save);
        await serveArt(page, 'library-map/v1');
        await open(page, 'restoration');
        await panel(page, 'restoration').evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
    };
    async function expectBackOnMap(page) {
        await expect(page).toHaveURL(/#restoration$/);
        await expect(map(page)).not.toHaveClass(/is-moving|entering/);
        await expect(map(page).locator('.library-map__veil')).toHaveCSS('opacity', '0');
    }

    test('one press on the map enters it, as in the Heart; Back returns to it there', async ({ page }) => {
        await openMap(page);
        await showOnMap(page);
        await expect(onMap(page).getByText('Enter')).toBeVisible();
        await page.mouse.move(0, 0);
        const line = (el) => el.locator('.library-map__line');
        await expect(line(onMap(page))).toHaveCSS('stroke', 'rgb(224, 173, 79)'); // gold, as the legend says
        await expect(line(map(page).locator('[data-map-heart]'))).toHaveCSS('stroke', 'rgb(224, 173, 79)');
        const veil = map(page).locator('.library-map__veil');
        await expect(veil).toHaveCSS('background-color', 'rgb(23, 32, 43)');
        await expect(onMap(page)).toHaveAttribute('aria-label', 'The Cursed Tome, The Shadow Quarter, in ruins, open to enter');
        await expect(onMap(page)).not.toHaveAttribute('aria-pressed', /.*/);
        await page.evaluate(() => window.addEventListener('tos:tabChanged', ({ detail }) => {
            window.fade = getComputedStyle(document.querySelector(`[data-tab-panel="${detail.tabId}"]`)).animationName;
        }, { once: true }));
        const before = await list(page).locator('.library-panel__heading').textContent();
        await pressRoom(page, '4');
        await expect(page).toHaveURL(/#cursed-tome$/);
        await expect(frame(page)).toBeVisible();
        expect(await page.evaluate(() => window.fade)).toBe('none'); // dark runs into dark
        await expect(page.locator('#main')).toBeFocused();

        await page.goBack();
        await expectBackOnMap(page);
        await expect(veil).toHaveCSS('background-color', 'rgb(16, 21, 29)'); // it went dark in the room's own dark
        await expect(onMap(page)).toBeFocused();
        await expect(list(page).locator('.library-panel__heading')).toHaveText(before);

        if (isPhone()) return; // there its wing filled the map all along
        // With its wing picked, the wing's other rooms get the wing's line, and this one stays gold.
        await passClickGuard(page);
        await list(page).getByRole('button', { name: /Shadow Quarter/ }).first().click();
        await page.mouse.move(0, 0);
        await expect(line(map(page).locator('[data-map-room="7"]'))).toHaveCSS('stroke', 'rgb(205, 178, 122)');
        await expect(line(onMap(page))).toHaveCSS('stroke', 'rgb(224, 173, 79)');
    });

    for (const key of ['Enter', 'Space']) {
        test(`${key} on the map enters it, and Back returns to it there`, async ({ page }) => {
            await openMap(page);
            await showOnMap(page);
            await onMap(page).press(key);
            await expect(page).toHaveURL(/#cursed-tome$/);
            await expect(frame(page)).toBeVisible();
            await page.goBack();
            await expectBackOnMap(page);
            await expect(onMap(page)).toBeFocused();
        });
    }

    test('locked, a press on the map only picks it', async ({ page }) => {
        await openMap(page, { quests: [] });
        await showOnMap(page);
        await expect(onMap(page).getByText('Enter')).toHaveCount(0);
        await pressRoom(page, '4');
        await expect(list(page).locator('.library-panel__heading')).toHaveText('The Cursed Tome');
        await page.waitForTimeout(700); // longer than the way in takes
        await expect(page).toHaveURL(/#restoration$/);
    });

    test('cleared, with one of three steps done: in ruins, and the list says what is left without entering', async ({ page }) => {
        const quest = (more) => ({ ...DRAWN, ...more });
        const [{ name, defeat, befriend }] = dungeonRooms['4'].encountersDetailed;
        const finished = [quest({ id: 'a' }), quest({ id: 'b', isEncounter: true, encounterName: name, prompt: defeat || befriend })];
        await openMap(page, { quests: [], completed: [SWEEP], blueprints: 100, extra: { completedQuests: finished } });
        await showOnMap(page); // on the phone this picks the wing in the map; the list follows
        if (!isPhone()) await list(page).locator('[data-go-wing="5"]').press('Enter');
        const row = list(page).locator('[data-go-room="4"]');
        await expect(row).toContainText('In ruins, cleared');
        await row.press('Enter');
        await expect(list(page).locator('.library-panel__state'))
            .toHaveText('In ruins. The room is cleared. Finish its restoration projects below to restore it.');
        await expect(list(page).locator('.project-card')).toHaveCount(3);
        await expect(list(page).getByRole('button', { name: 'Add to Quest Tracker' }).first()).toBeVisible();
        await expect(list(page).getByRole('link', { name: 'Enter the room' })).toBeVisible();
        await expect(map(page).locator('img.on[src$="/map-base.webp"]')).toHaveCount(1);
        await expect(map(page).locator('img[src*="/room-4-"]')).toHaveCount(0); // the base shows it in ruins
        await expect(page).toHaveURL(/#restoration$/);
    });

    test('locked, it shows a message and the way to the map, and requests no picture', async ({ page }) => {
        const art = await setUp(page, { quests: [] });
        await open(page);
        await expect(panel(page).getByText('This room is still locked.')).toBeVisible();
        await expect(panel(page).getByRole('link', { name: 'Back to the map' })).toBeVisible();
        await expect(frame(page)).toHaveCount(0);
        await expect(panel(page).locator('button:visible')).toHaveCount(0);
        await page.waitForTimeout(500);
        expect(art.urls).toEqual([]);
    });

    test('it opens when its dungeon quest is drawn from the deck', async ({ page }) => {
        const art = await setUp(page, { quests: [] });
        await open(page);
        await expect(part(page, 'locked')).toBeVisible();
        await goTo(page, 'quests');
        const rooms = Object.keys(dungeonRooms);
        await page.evaluate((at) => { Math.random = () => at; }, (rooms.indexOf('4') + 0.5) / rooms.length);
        await page.locator('#room-deck-container').click();
        await page.locator('#add-selected-cards-btn').click();
        await expect(page.locator('#active-assignments-container .quest-card')).toContainText('Read a book with a curse or a dark theme');
        expect(art.urls).toEqual([]);
        await goTo(page, TOME);
        await expect(frame(page)).toBeVisible();
        await expect(part(page, 'locked')).toBeHidden();
    });
});

test.describe('Three steps', () => {
    /** Beside the ruined room, from the plan's table. */
    const MIXES = [
        [[], ['clutter']],
        [[SWEEP], ['shell']],
        [[MEND], [...FURNITURE, 'clutter']],
        [[VAULT], ['vault', 'clutter', 'glow']],
        [[SWEEP, MEND], ['shell', ...FURNITURE]],
        [[SWEEP, VAULT], ['shell', 'vault', 'glow']],
        [[MEND, VAULT], [...FURNITURE, 'vault', 'clutter', 'glow', 'glow-furniture']],
        [ALL, ['shell', ...FURNITURE, 'vault', 'full', 'glow', 'glow-furniture']]
    ];
    for (const [done, extra] of MIXES) {
        test(`${done.map((id) => NAMES[id]).join(' + ') || 'nothing done'}: the layers of the table show`, async ({ page }) => {
            await setUp(page, { completed: done, shown: done });
            await open(page);
            await expect(frame(page)).toBeVisible();
            await expect.poll(() => shownLayers(page)).toEqual(inPaintOrder(['ruined', ...extra]));
            await expect(part(page, 'progress')).toHaveText(`${done.length} of 3 projects repaired`);
            await expect(part(page, 'skip')).toBeHidden();
            expect(await said(page)).toEqual([]);
        });
    }

    test('a save with only the vault sealed plays the vault once, and a reload shows it still', async ({ page }) => {
        await setUp(page, { completed: [VAULT], shown: [] });
        await open(page);
        await expect.poll(() => said(page), { timeout: 10_000 }).toContain(repaired(VAULT));
        await expect(part(page, 'look')).toBeVisible({ timeout: 10_000 });
        expect((await saved(page, 'roomDecor')).shownRepairs).toEqual([VAULT]);
        await reload(page);
        await expect(frame(page)).toBeVisible();
        await expect(part(page, 'look')).toBeVisible();
        expect(await said(page)).toEqual([]);
        await expect.poll(() => shownLayers(page)).toEqual(inPaintOrder(['ruined', 'vault', 'clutter', 'glow']));
    });

    for (const order of [[SWEEP, MEND, VAULT], [VAULT, MEND, SWEEP]]) {
        test(`played in the order ${order.map((id) => NAMES[id]).join(', ')}, it ends as the finished room`, async ({ page }) => {
            test.setTimeout(60_000);
            await setUp(page, { completed: order, shown: [] });
            await open(page);
            await expect.poll(async () => (await saved(page, 'roomDecor')).shownRepairs, { timeout: 25_000 }).toEqual(order);
            expect((await said(page)).filter((text) => text.startsWith('Repaired'))).toEqual(order.map(repaired));
            await expect(part(page, 'look')).toBeVisible({ timeout: 10_000 });
            await expect.poll(() => shownLayers(page))
                .toEqual(inPaintOrder(['ruined', 'shell', ...FURNITURE, 'vault', 'full', 'glow', 'glow-furniture']));
        });
    }

    test('the vault waits for both encounters; a step picked in the picture starts from here', async ({ page }) => {
        await setUp(page, { blueprints: 60 });
        await open(page);
        const row = (id) => panel(page).locator(`[data-heart-row="${id}"]`);
        const project = (id) => panel(page).locator(`.heart-project[data-project-id="${id}"]`);
        await passClickGuard(page);
        await row(VAULT).click();
        await expect(project(VAULT)).toContainText("Complete both of this room's encounters first.");
        await expect(project(VAULT).locator('[data-heart-start]')).toHaveCount(0);
        // The cabinet, the chair and the window are Repair's as well, not only the statue and the bookcase.
        for (const [x, y] of [[195, 330], [320, 480], [456, 200], [450, 340], [540, 350]]) {
            await row(VAULT).focus();
            const hit = await panel(page).locator('.heart-cam > svg').evaluate((svg, [px, py]) => {
                const box = svg.getBoundingClientRect();
                const outlines = [...svg.querySelectorAll('.heart-outline')].reverse();
                const point = Object.assign(svg.createSVGPoint(), { x: px, y: py });
                return box.width > 0 && outlines.find((el) => el.querySelector('polygon').isPointInFill(point))?.dataset.projectId;
            }, [x, y]);
            expect(hit, `${x}, ${y}`).toBe(MEND);
        }
        await panel(page).locator(`.heart-outline[data-project-id="${MEND}"]`).focus();
        await page.keyboard.press('Enter');
        await expect(row(MEND)).toHaveAttribute('aria-expanded', 'true');
        await project(MEND).locator('[data-heart-start]').click();
        await expect(page).toHaveURL(/#quests$/);
        await expect(page.locator('#active-assignments-container .quest-card').filter({ hasText: NAMES[MEND] })).toHaveCount(1);
    });

    test('the candle and the cup are on the table once it is mended, and on the floor before', async ({ page }) => {
        await setUp(page, { extra: active('the-candlight-study', 'the-herbalists-nook', 'the-cozy-hearth', 'the-soundscape-spire') });
        await open(page);
        await passClickGuard(page);
        const off = panel(page).locator('.heart-sprint__atmosphere[aria-pressed="false"]');
        while (await off.count()) await off.first().click();
        for (const id of ['candle-floor', 'tea-floor', 'brazier', 'gramophone']) await expect(object(page, id)).toHaveClass(/\bon\b/);
        for (const id of ['candle', 'tea']) await expect(object(page, id)).not.toHaveClass(/\bon\b/);
        await page.evaluate((id) => {
            localStorage.setItem('completedRestorationProjects', JSON.stringify([id]));
            localStorage.setItem('roomDecor', JSON.stringify({ ...JSON.parse(localStorage.getItem('roomDecor')), shownRepairs: [id] }));
        }, MEND);
        await reload(page);
        await passClickGuard(page);
        while (await off.count()) await off.first().click();
        for (const id of ['candle', 'tea', 'brazier']) await expect(object(page, id)).toHaveClass(/\bon\b/);
        for (const id of ['candle-floor', 'tea-floor']) await expect(object(page, id)).not.toHaveClass(/\bon\b/);
    });
});

test.describe('The ivy of The Soaking in Nature', () => {
    const NATURE = 'the-soaking-in-nature';
    const painting = { equippedItems: [{ name: 'Gilded Painting', type: 'Non-Wearable' }] };
    const roomDecor = (shown) => ({ roomDecor: { theme: 'dark', shownRepairs: shown, placed: { 4: { 'wall-1': 'gilded-painting' } } } });

    for (const [name, done] of [['the ruin', []], ['the finished room', ALL]]) {
        test(`in ${name} it grows while the atmosphere is active, under what hangs on the wall`, async ({ page }) => {
            const art = await setUp(page, { completed: done, shown: done, extra: { ...active(NATURE), ...painting, ...roomDecor(done) } });
            await open(page);
            await passClickGuard(page);
            const tick = panel(page).locator('.heart-sprint__atmosphere');
            await expect(tick).toHaveCount(1);
            if (await tick.getAttribute('aria-pressed') === 'false') await tick.click();
            await expect(object(page, 'nature')).toHaveClass(/\bon\b/);
            await expect(object(page, 'nature-shadow')).toHaveClass(/\bon\b/);
            expect(art.urls.filter((url) => /\/nature(-shadow)?\.webp/.test(url))).toHaveLength(2);
            const isUnder = await panel(page).evaluate((el) => {
                const [ivy, hung] = ['.heart-object[data-object="nature"]', '.heart-piece.on[data-piece="gilded-painting"]'].map((css) => el.querySelector(css));
                return Boolean(ivy.compareDocumentPosition(hung) & Node.DOCUMENT_POSITION_FOLLOWING);
            });
            expect(isUnder).toBe(true);
        });
    }

    test('without the atmosphere there is none, and no request for it', async ({ page }) => {
        const art = await setUp(page, { extra: active('the-excavation') });
        await open(page);
        await expect(frame(page)).toBeVisible();
        await expect(panel(page).locator('.heart-object.on[data-object^="nature"]')).toHaveCount(0);
        expect(art.urls.filter((url) => url.includes('nature'))).toEqual([]);
    });

    test('no spot offers it, here or in the Heart', async ({ page }) => {
        await setUp(page, { extra: active(NATURE, 'the-wanderers-path') });
        for (const section of [TOME, HEART]) {
            await open(page, section);
            await passClickGuard(page);
            await part(page, 'decorate-open', section).click();
            await passClickGuard(page);
            const places = part(page, 'places', section);
            await places.locator('[data-place-spot="floor-1"] > button').click();
            await expect(places.locator('[data-place="list"]')).toContainText("The Wanderer's Path");
            await expect(places).not.toContainText('The Soaking in Nature');
        }
    });
});

test.describe('Decorating', () => {
    async function buy(page, groupId, itemId) {
        await item(page, itemId).click();
        await page.waitForTimeout(900); // Buy ignores a pointer for 0.8 s after the last tap on an item
        await inGroup(page, groupId, 'buy').click();
        await expect(inGroup(page, groupId, 'text')).toContainText('is yours.');
        await passClickGuard(page); // a purchase starts it too
    }

    test('before Repair, the statue and the window are locked and the stone is not', async ({ page }) => {
        await setUp(page, { completed: [SWEEP, VAULT], shown: [SWEEP, VAULT], extra: { readingSprints: earned(300) } });
        await open(page);
        await openDecorate(page);
        await expect(inGroup(page, 'tome-statue', 'locked')).toHaveText('Repair furniture to choose the statue.');
        await expect(inGroup(page, 'tome-window', 'locked')).toHaveText('Repair furniture to choose the window.');
        for (const id of [ANGEL, STAINED]) await expect(item(page, id)).toBeHidden();
        await expect(item(page, 'tome-walls-red')).toBeVisible();
    });

    test('buy a color, a statue and a window, reload', async ({ page }) => {
        const art = await setUp(page, { completed: [MEND], shown: [MEND], extra: { readingSprints: earned(230) } });
        await open(page);
        await expect(frame(page)).toBeVisible();
        for (const file of ['statue-angel', 'window-stained', 'stone-']) expect(art.urls.filter((url) => url.includes(file))).toEqual([]);
        await openDecorate(page);
        await buy(page, 'tome-walls', 'tome-walls-wine');
        await buy(page, 'tome-statue', ANGEL);
        await buy(page, 'tome-window', STAINED);
        await expect(panel(page).locator('[data-decor="balance"]')).toHaveText('10 points');

        await expect.poll(async () => (await inDatabase(page, 'roomPurchases')).map(({ id }) => id)).toEqual(['tome-walls-wine', ANGEL, STAINED]);
        await reload(page);
        await expect.poll(() => shownLayers(page)).toEqual(inPaintOrder(['ruined', ...FURNITURE, 'clutter', 'statue-angel', 'window-stained']));
        await expect(tints(page).nth(0)).toHaveClass(/\bon\b/);
        await expect(tints(page).nth(1)).toHaveCSS('background-color', 'rgb(197, 125, 125)');
        expect((await saved(page, 'roomDecor')).inUse).toMatchObject({
            'tome-walls': 'tome-walls-wine', 'tome-statue': ANGEL, 'tome-window': STAINED
        });
    });

    test('the four stones are four different colors, in two layers each', async ({ page }) => {
        await setUp(page);
        await open(page);
        await openDecorate(page);
        const seen = new Set();
        for (const color of ['light-grey', 'dark-grey', 'red', 'wine']) {
            await item(page, `tome-walls-${color}`).click();
            await expect(item(page, `tome-walls-${color}`)).toHaveAttribute('aria-pressed', 'true');
            await expect(tints(page)).toHaveCount(2);
            for (const i of [0, 1]) await expect(tints(page).nth(i)).toHaveClass(/\bon\b/);
            await page.waitForTimeout(600); // the color fades for half a second
            seen.add((await tints(page).evaluateAll((all) => all.map((el) => getComputedStyle(el).backgroundColor))).join());
        }
        expect(seen.size).toBe(4);
        expect(await tints(page).evaluateAll((all) => all.map((el) => getComputedStyle(el).mixBlendMode))).toEqual(['color-dodge', 'multiply']);
    });
});

test.describe('Beside the Heart', () => {
    test('no theme button here, and the Heart keeps its light theme', async ({ page }) => {
        await setUp(page, { theme: 'light' });
        await open(page);
        await expect(frame(page)).toBeVisible();
        await expect(part(page, 'theme')).toHaveCount(0);
        await goTo(page, HEART);
        await expect(panel(page, HEART).locator('.heart-frame[data-theme="light"]')).toBeVisible();
        expect((await saved(page, 'roomDecor')).theme).toBe('light');
    });

    test('its headings and buttons have its own colors, and the Heart the site\'s', async ({ page }) => {
        await setUp(page);
        const look = async (section) => ({
            heading: await part(page, 'open', section).locator('h2').evaluate((el) => getComputedStyle(el).color),
            button: await sprint(page, 'start', section).evaluate((el) => getComputedStyle(el).backgroundImage),
            other: await part(page, 'decorate-open', section).evaluate((el) => getComputedStyle(el).backgroundImage)
        });
        await open(page);
        expect(await look(TOME)).toEqual({
            heading: 'rgb(213, 154, 140)',
            button: 'linear-gradient(135deg, rgb(139, 0, 0) 0%, rgb(160, 28, 20) 100%)',
            other: 'linear-gradient(135deg, rgb(54, 51, 52) 0%, rgb(74, 69, 70) 100%)'
        });
        await goTo(page, HEART);
        await page.mouse.move(0, 0);
        expect(await look(HEART)).toEqual({
            heading: 'rgb(184, 159, 98)',
            button: 'linear-gradient(135deg, rgb(184, 159, 98) 0%, rgb(204, 163, 82) 100%)',
            other: 'linear-gradient(135deg, rgba(84, 72, 59, 0.8) 0%, rgba(107, 94, 82, 0.9) 100%)'
        });
    });

    test('an equipped cat placed here is still where it was in the Heart', async ({ page }) => {
        await setUp(page, {
            completed: ['create-cozy-nooks'], shown: ['create-cozy-nooks'],
            extra: { equippedItems: [{ name: 'Tome-Bound Cat', type: 'Familiar' }] }
        });
        await open(page, HEART);
        const heartCat = panel(page, HEART).locator('.heart-object[data-object="cat-awake"]');
        await expect(heartCat).toHaveClass(/\bon\b/);
        const inHeart = (await saved(page, 'roomDecor')).placed.heart;
        await goTo(page, TOME);
        await openDecorate(page);
        const places = part(page, 'places');
        await places.locator('[data-place-spot="floor-4"] > button').click();
        await passClickGuard(page); // the opened list moves the page
        await places.locator('[data-place="list"]').getByRole('button', { name: 'Tome-Bound Cat' }).click();
        await expect(panel(page).locator('.heart-piece.on[data-piece="tome-bound-cat"]')).toHaveAttribute('data-spot', 'floor-4');
        const { placed } = await saved(page, 'roomDecor');
        expect(placed['4']).toMatchObject({ 'floor-4': 'tome-bound-cat' });
        expect(placed.heart).toEqual(inHeart);
        await goTo(page, HEART);
        await expect(heartCat).toHaveClass(/\bon\b/);
    });

    test('a sprint runs, ends and pays the same points here', async ({ page }) => {
        await setUp(page);
        await page.clock.install({ time: EVENING });
        const paid = {};
        for (const section of [TOME, HEART]) {
            await open(page, section);
            await page.clock.runFor(600);
            await sprint(page, 'start', section).click();
            await expect(sprint(page, 'heading', section)).toHaveText('Reading');
            if (section === TOME) await expect(object(page, 'reader')).toHaveClass(/\bon\b/);
            await page.clock.fastForward('25:01');
            await expect(sprint(page, 'heading', section)).toHaveText('You read for 25 minutes');
            paid[section] = await sprint(page, 'points', section).textContent();
            await page.clock.runFor(600);
            await sprint(page, 'again', section).click();
            await expect(sprint(page, 'heading', section)).toHaveText('Read here');
        }
        expect(paid[TOME]).toBe('+30 points');
        expect(paid[HEART]).toBe(paid[TOME]);
        await expect(sprint(page, 'balance', HEART)).toHaveText('60 points saved');
    });
});

test('with every picture failing, the room says so and its steps can still be started', async ({ page }) => {
    const art = await setUp(page, { completed: [VAULT], shown: [], blueprints: 60 });
    art.fail = true;
    await open(page);
    await expect(panel(page).getByText("The room's pictures didn't load.")).toBeVisible();
    await expect(part(page, 'progress')).toHaveText('1 of 3 projects repaired'); // counted for this visit, and played another day
    expect((await saved(page, 'roomDecor')).shownRepairs).toEqual([]);
    await passClickGuard(page);
    await panel(page).locator(`[data-heart-row="${SWEEP}"]`).click();
    await panel(page).locator(`.heart-project[data-project-id="${SWEEP}"] [data-heart-start]`).click();
    await expect(page).toHaveURL(/#quests$/);
});

test('nothing is too wide or too small to press, in the room and on Decorate', async ({ page }, testInfo) => {
    await setUp(page, { completed: [MEND], shown: [MEND], extra: active('the-wanderers-path', 'the-excavation') });
    await open(page);
    const sizes = testInfo.project.name === 'phone' ? [[390, 844], [390, 650], [320, 568]] : [[1280, 800], [820, 800]];
    const check = async (screen) => {
        for (const [width, height] of sizes) {
            await page.setViewportSize({ width, height });
            await page.waitForTimeout(200);
            // .anchor-link is the small # that the whole site puts behind its headings.
            const small = await panel(page).locator('button:visible, a:not(.anchor-link):visible, select:visible').evaluateAll((all) => all
                .map((el) => [el.textContent.trim().slice(0, 30), el.getBoundingClientRect()])
                .filter(([, { width: w, height: h }]) => w < 43.5 || h < 43.5).map(([text]) => text));
            expect(small, `${screen} at ${width}`).toEqual([]);
            const wide = await page.evaluate(([source, vw]) =>
                new Function(`return (${source})`)()(document.querySelector('[data-tab-panel="cursed-tome"]'), vw), [findOverflow.toString(), width]);
            expect(wide.filter((name) => !name.includes('heart-object') && !name.startsWith('img')), `${screen} at ${width}`).toEqual([]);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        }
    };
    await check('the room');
    await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
    await openDecorate(page);
    await part(page, 'places').locator('[data-place-spot="floor-1"] > button').click();
    await check('Decorate');
});
