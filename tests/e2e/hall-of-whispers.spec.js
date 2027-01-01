const { test, expect, waitForAppReady } = require('./fixtures');
const { inDatabase } = require('./helpers/database');
const { findOverflow } = require('./helpers/overflow');
const { seed, serveArt } = require('./helpers/heartRoom');
const { spotSight } = require('./helpers/spotSight');
const dungeonRooms = require('../../assets/data/dungeonRooms.json');
const projects = require('../../assets/data/restorationProjects.json');
const room = require('../../assets/data/hallOfWhispersRoom.json');

/**
 * The Hall of Whispers, room 1 of the library (#hall-of-whispers), in a real browser: the way in, its
 * three steps, what is for sale, its thirteen spots and a sprint. The code it shares with the other
 * rooms has its own specs (heart-*.spec.js, room-placing, two-rooms, which also has a wide room).
 *
 * The repository has no room art: serveArt() answers every picture with one pixel.
 */

const SHEET = 'character-sheet.html';
const EVENING = new Date(2026, 11, 29, 20, 0);
const [HALL, HEART] = ['hall-of-whispers', 'heart'];
const [CLEAN, REPAIR, FUSE] = ['declutter-hall-of-whispers', 'repair-hall-of-whispers', 'fuse-shattered-glass'];
const ALL = [CLEAN, REPAIR, FUSE];
/** In paint order, bottom to top, written out: read from the room's data, a wrong order would agree with itself. */
const FINISHED = ['ruined', 'shell', 'doors', 'statues', 'benches', 'mirrors', 'glow', 'glow-altar'];
const FINISHED_AND_BOUGHT = [...FINISHED.slice(0, 6), 'mirrors-thorns-wall', 'mirrors-thorns', 'benches-iron', 'glow', 'glow-altar'];
const [CAT, PAINTING] = ['tome-bound-cat', 'gilded-painting'];
const EQUIPPED = [{ name: 'Tome-Bound Cat', type: 'Familiar' }, { name: 'Gilded Painting', type: 'Non-Wearable' }];

/** The room's challenge, drawn from the deck: this unlocks the room. */
const DRAWN = {
    id: 'q-dungeon', type: '♠ Dungeon Crawl', roomNumber: '1', isEncounter: false, prompt: dungeonRooms['1'].challenge,
    month: 'December', year: '2026', book: '', notes: '', dateAdded: '2026-12-01T00:00:00.000Z'
};
const earned = (points) => Array.from({ length: Math.ceil(points / 60) }, (_none, i) => {
    const minutes = Math.min(60, points - i * 60);
    return {
        id: `s${i}`, startedAt: '2026-12-27T01:00:00.000Z', plannedMinutes: 60, minutes, finished: false, points: minutes,
        atmospheres: [], bookId: null, bookTitle: null
    };
});

const panel = (page, section = HALL) => page.locator(`[data-tab-panel="${section}"]`);
const part = (page, name, section) => panel(page, section).locator(`[data-heart="${name}"]`);
const frame = (page) => panel(page).locator('.heart-frame[data-theme="dark"]');
const object = (page, id, section) => panel(page, section).locator(`.heart-object[data-object="${id}"]`);
const piece = (page, id) => panel(page).locator(`.heart-piece.on[data-piece="${id}"]`);
const sprint = (page, name, section) => panel(page, section).locator(`[data-sprint="${name}"]`);
const inGroup = (page, id, name) => panel(page).locator(`[data-decor-group="${id}"] [data-decor="${name}"]`);
const item = (page, id) => panel(page).locator(`[data-decor-item="${id}"]`);
const spot = (page, id) => part(page, 'places').locator(`[data-place-spot="${id}"] > button`);
const saved = (page, key) => page.evaluate((name) => JSON.parse(localStorage.getItem(name)), key);
const said = (page) => page.evaluate(() => window.heartSaid);
/** The layers that show, in paint order. */
const shownLayers = (page) => panel(page).locator('img[data-layer].on').evaluateAll((all) => all.map((img) => img.dataset.layer));
/** Whether the middle of something in the picture is inside the frame, once the camera has arrived. */
const isInFrame = (page, selector) => panel(page).evaluate((el, wanted) => {
    const [frameBox, box] = ['.heart-frame', wanted].map((name) => el.querySelector(name).getBoundingClientRect());
    const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
    return x > frameBox.left && x < frameBox.right && y > frameBox.top && y < frameBox.bottom;
}, selector);

async function setUp(page, { extra, ...save } = {}) {
    await serveArt(page);
    const art = await serveArt(page, 'hall-of-whispers/v1');
    await seed(page, { quests: [DRAWN], ...save, extra: { ...extra } });
    return art;
}
async function open(page, section = HALL) {
    await page.goto(`${SHEET}#${section}`, { waitUntil: 'domcontentloaded' });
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
/** Put a thing in a spot, by the two lists of Decorate. */
async function place(page, spotId, name) {
    await spot(page, spotId).click();
    await passClickGuard(page); // the opened list moves the page
    await part(page, 'places').locator('[data-place="list"]').getByRole('button', { name }).click();
    await passClickGuard(page);
}

test.describe('The way in', () => {
    const map = (page) => page.locator('[data-library="map"]');
    const onMap = (page) => map(page).locator('[data-map-room="1"]');

    test('press room 1 on the map, enter, and Back returns to the same room', async ({ page }, testInfo) => {
        const isPhone = testInfo.project.name === 'phone';
        await setUp(page);
        await serveArt(page, 'library-map/v1');
        await open(page, 'restoration');
        await panel(page, 'restoration').evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
        const press = async () => {
            const hit = onMap(page).locator('.library-map__hit');
            await hit.scrollIntoViewIfNeeded();
            await passClickGuard(page);
            const { x, y, width, height } = await hit.boundingBox();
            if (isPhone) await page.touchscreen.tap(x + width / 2, y + height / 2);
            else await page.mouse.click(x + width / 2, y + height / 2);
        };
        if (isPhone) await press(); // there the whole wing is one button first
        await expect(onMap(page)).toHaveAttribute('role', 'button');
        await expect(map(page)).not.toHaveClass(/is-moving/);
        await expect(onMap(page)).toHaveAttribute('aria-label', 'The Hall of Whispers, The Shadow Quarter, in ruins, open to enter');
        await expect(onMap(page).getByText('Enter')).toBeVisible();
        await press();
        await expect(page).toHaveURL(/#hall-of-whispers$/);
        await expect(frame(page)).toBeVisible();
        await expect(panel(page).getByRole('heading', { name: 'The Hall of Whispers' })).toBeVisible();

        await page.goBack();
        await expect(page).toHaveURL(/#restoration$/);
        await expect(map(page)).not.toHaveClass(/is-moving|entering/);
        await expect(onMap(page)).toBeFocused();
    });

    test('a locked hall shows the message and the way to the map, and requests no picture', async ({ page }) => {
        const art = await setUp(page, { quests: [] });
        await open(page);
        await expect(panel(page).getByText('This room is still locked.')).toBeVisible();
        await expect(panel(page).getByRole('heading', { name: 'The Hall of Whispers' })).toBeVisible();
        await expect(panel(page).getByRole('link', { name: 'Back to the map' })).toBeVisible();
        await expect(frame(page)).toHaveCount(0);
        await expect(panel(page).locator('button:visible')).toHaveCount(0);
        await page.waitForTimeout(500);
        expect(art.urls).toEqual([]);
    });
});

test.describe('Three steps', () => {
    for (const order of [[CLEAN, REPAIR, FUSE], [FUSE, REPAIR, CLEAN]]) {
        test(`played in the order ${order.map((id) => projects[id].name).join(', ')}, each once, they end as the finished hall`, async ({ page }) => {
            test.setTimeout(60_000);
            await setUp(page, { completed: order, shown: [] });
            await open(page);
            await expect.poll(async () => (await saved(page, 'roomDecor')).shownRepairs, { timeout: 25_000 }).toEqual(order);
            const repaired = order.map((id) => `Repaired: ${projects[id].name}.`);
            expect((await said(page)).filter((text) => text.startsWith('Repaired'))).toEqual(repaired);
            await expect(part(page, 'look')).toBeVisible({ timeout: 10_000 });
            await expect.poll(() => shownLayers(page)).toEqual(FINISHED);

            await page.reload({ waitUntil: 'domcontentloaded' });
            await waitForAppReady(page);
            await expect.poll(() => shownLayers(page)).toEqual(FINISHED);
            await expect(part(page, 'progress')).toHaveText('3 of 3 projects repaired');
            expect(await said(page)).toEqual([]);
        });
    }

    test('the glass waits for both encounters; a step picked in the picture starts from here', async ({ page }) => {
        await setUp(page, { blueprints: 60 });
        await open(page);
        const row = (id) => panel(page).locator(`[data-heart-row="${id}"]`);
        const project = (id) => panel(page).locator(`.heart-project[data-project-id="${id}"]`);
        await passClickGuard(page);
        await row(FUSE).click();
        await expect(project(FUSE)).toContainText("Complete both of this room's encounters first.");
        await expect(project(FUSE).locator('[data-heart-start]')).toHaveCount(0);
        await panel(page).locator(`.heart-outline[data-project-id="${REPAIR}"]`).focus();
        await page.keyboard.press('Enter');
        await expect(row(REPAIR)).toHaveAttribute('aria-expanded', 'true');
        await project(REPAIR).locator('[data-heart-start]').click();
        await expect(page).toHaveURL(/#quests$/);
        await expect(page.locator('#active-assignments-container .quest-card').filter({ hasText: projects[REPAIR].name })).toHaveCount(1);
    });

    test('a finger on the picture meets the step under it, also at 320 px', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'phone', 'touch');
        await page.setViewportSize({ width: 320, height: 568 });
        await setUp(page);
        await open(page);
        await expect(frame(page)).toBeVisible();
        for (const [id, { pin: [x, y] }] of Object.entries(room.projects)) {
            await passClickGuard(page);
            await frame(page).scrollIntoViewIfNeeded();
            const at = await panel(page).locator('.heart-cam > svg').evaluate((svg, [px, py]) => {
                const { left, top, width, height } = svg.getBoundingClientRect();
                const { width: across, height: down } = svg.viewBox.baseVal;
                return [left + (px / across) * width, top + (py / down) * height];
            }, [x, y]);
            await page.touchscreen.tap(...at);
            await expect(panel(page).locator(`[data-heart-row="${id}"]`)).toHaveAttribute('aria-expanded', 'true');
        }
    });
});

test('a sprint runs, ends and pays the same points as in the Heart', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' }); // the camera is there at once
    await setUp(page);
    await page.clock.install({ time: EVENING });
    const paid = {};
    for (const section of [HALL, HEART]) {
        await open(page, section);
        await page.clock.runFor(600);
        const readerWidth = async () => (await object(page, 'reader', section).boundingBox()).width;
        const inWholeRoom = section === HALL && await readerWidth();
        await sprint(page, 'start', section).click();
        await expect(sprint(page, 'heading', section)).toHaveText('Reading');
        if (section === HALL) {
            await expect(object(page, 'reader')).toHaveClass(/\bon\b/);
            await expect.poll(readerWidth).toBeGreaterThan(inWholeRoom * 1.5); // only then has the camera moved
            expect(await isInFrame(page, '.heart-object[data-object="reader"]')).toBe(true);
        }
        await page.clock.fastForward('25:01');
        await expect(sprint(page, 'heading', section)).toHaveText('You read for 25 minutes');
        paid[section] = await sprint(page, 'points', section).textContent();
        await page.clock.runFor(600);
        await sprint(page, 'again', section).click();
        await expect(sprint(page, 'heading', section)).toHaveText('Read here');
    }
    expect(paid[HALL]).toBe('+30 points');
    expect(paid[HEART]).toBe(paid[HALL]);
    await expect(sprint(page, 'balance', HEART)).toHaveText('60 points saved');
});

test.describe('What is for sale', () => {
    async function buy(page, groupId, itemId) {
        await item(page, itemId).click();
        await page.waitForTimeout(900); // Buy ignores a pointer for 0.8 s after the last tap on an item
        await inGroup(page, groupId, 'buy').click();
        await expect(inGroup(page, groupId, 'text')).toContainText('is yours.');
        await passClickGuard(page); // a purchase starts it too
    }

    test('before their steps, mirrors and benches say what they wait for, and the stone does not', async ({ page }) => {
        await setUp(page, { completed: [CLEAN], shown: [CLEAN], extra: { readingSprints: earned(300) } });
        await open(page);
        await openDecorate(page);
        await expect(inGroup(page, 'whispers-mirrors', 'locked')).toHaveText('Fuse the glass to choose the mirrors.');
        await expect(inGroup(page, 'whispers-benches', 'locked')).toHaveText('Mend the furnishings to choose the benches.');
        for (const id of ['whispers-mirrors-thorns', 'whispers-benches-stone']) await expect(item(page, id)).toBeHidden();
        await expect(item(page, 'whispers-walls-red')).toBeVisible();
    });

    test('buy a color, a mirror and a bench, reload', async ({ page }) => {
        const art = await setUp(page, { completed: ALL, shown: ALL, extra: { readingSprints: earned(230) } });
        await open(page);
        await expect(frame(page)).toBeVisible();
        for (const file of ['mirrors-thorns', 'benches-iron', 'stone-']) expect(art.urls.filter((url) => url.includes(file))).toEqual([]);
        await openDecorate(page);
        const bought = { 'whispers-walls': 'whispers-walls-wine', 'whispers-mirrors': 'whispers-mirrors-thorns', 'whispers-benches': 'whispers-benches-iron' };
        for (const [groupId, itemId] of Object.entries(bought)) await buy(page, groupId, itemId);
        await expect(panel(page).locator('[data-decor="balance"]')).toHaveText('10 points');

        await expect.poll(async () => (await inDatabase(page, 'roomPurchases')).map(({ id }) => id)).toEqual(Object.values(bought));
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForAppReady(page);
        await expect.poll(() => shownLayers(page)).toEqual(FINISHED_AND_BOUGHT);
        const stone = panel(page).locator('.heart-tint[data-tint="whispers-walls"]');
        await expect(stone).toHaveCount(2);
        for (const i of [0, 1]) await expect(stone.nth(i)).toHaveClass(/\bon\b/);
        await expect(stone.nth(1)).toHaveCSS('color', 'rgb(203, 129, 129)');
        expect((await saved(page, 'roomDecor')).inUse).toMatchObject(bought);
    });
});

test.describe('The thirteen spots', () => {
    test('with nothing placed, the end walls are bare and nothing is missing on the page', async ({ page }) => {
        const failed = [];
        page.on('pageerror', (error) => failed.push(String(error)));
        const art = await setUp(page, { completed: ALL, shown: ALL });
        const pieces = await serveArt(page, 'pieces/v1');
        await open(page);
        await expect.poll(() => shownLayers(page)).toEqual(FINISHED);
        await expect(panel(page).locator('.heart-piece, .heart-spot-mark')).toHaveCount(0);
        await expect(panel(page).getByText("The room's pictures didn't load.")).toBeHidden();
        expect(pieces.urls).toEqual([]);
        expect(art.urls.length).toBeGreaterThan(0);
        expect(failed).toEqual([]);

        await openDecorate(page);
        await expect(part(page, 'places').locator('[data-place-spot]')).toHaveCount(13);
    });

    test('a familiar on the altar is still where it was in the Heart', async ({ page }) => {
        await setUp(page, { completed: ['create-cozy-nooks'], shown: ['create-cozy-nooks'], extra: { equippedItems: EQUIPPED } });
        await open(page, HEART);
        await expect(object(page, 'cat-awake', HEART)).toHaveClass(/\bon\b/);
        const inHeart = (await saved(page, 'roomDecor')).placed.heart;
        await goTo(page, HALL);
        await openDecorate(page);
        await place(page, 'altar', 'Tome-Bound Cat');
        await expect(piece(page, CAT)).toHaveAttribute('data-spot', 'altar');
        const { placed } = await saved(page, 'roomDecor');
        expect(placed).toMatchObject({ 1: { altar: CAT }, heart: inHeart });
        await goTo(page, HEART);
        await expect(object(page, 'cat-awake', HEART)).toHaveClass(/\bon\b/);
    });

    test('an item hangs on the left wall and moves to the right one, mirrored there', async ({ page }) => {
        await setUp(page, { extra: { equippedItems: EQUIPPED } });
        await open(page);
        await openDecorate(page);
        const mirrored = () => Promise.all([PAINTING, `${PAINTING}-shadow`].map((id) =>
            piece(page, id).evaluate((img) => Math.sign(new DOMMatrix(getComputedStyle(img).transform).a))));
        await place(page, 'wall-1', 'Gilded Painting');
        await expect(piece(page, PAINTING)).toHaveAttribute('data-spot', 'wall-1');
        expect(await mirrored()).toEqual([1, 1]);
        await place(page, 'wall-4', 'Gilded Painting');
        await expect(piece(page, PAINTING)).toHaveCount(1);
        await expect(piece(page, PAINTING)).toHaveAttribute('data-spot', 'wall-4');
        expect(await mirrored()).toEqual([-1, -1]);
        expect((await saved(page, 'roomDecor')).placed['1']).toEqual({ 'wall-4': PAINTING });
    });

    test('the picture moves to the end of the bench that is chosen', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await setUp(page, { completed: ALL, shown: ALL, extra: { equippedItems: EQUIPPED } });
        await open(page);
        await openDecorate(page);
        for (const { id } of room.spots.filter((one) => one.id.startsWith('bench-'))) {
            await spot(page, id).click();
            await expect(panel(page).locator('.heart-spot-mark')).toHaveAttribute('data-spot', id);
            await expect.poll(() => isInFrame(page, '.heart-spot-mark'), id).toBe(true);
            await passClickGuard(page);
        }
    });

    for (const [width, height] of [[390, 650], [320, 568]]) {
        test(`at ${width} × ${height} the picture, each spot, its row and the first thing are visible together`, async ({ page }, testInfo) => {
            test.skip(testInfo.project.name !== 'phone', 'phone layout');
            test.setTimeout(60_000);
            await page.setViewportSize({ width, height });
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await setUp(page, { extra: { equippedItems: EQUIPPED } });
            await open(page);
            await openDecorate(page);
            for (const { id } of room.spots) {
                await spot(page, id).tap();
                await expect.poll(() => spotSight(page, HALL, id), id).toBe('');
                await passClickGuard(page);
            }
        });
    }
});

test('with every picture failing, the hall says so and its steps can still be started', async ({ page }) => {
    const art = await setUp(page, { completed: [FUSE], shown: [], blueprints: 60 });
    art.fail = true;
    await open(page);
    await expect(panel(page).getByText("The room's pictures didn't load.")).toBeVisible();
    expect((await saved(page, 'roomDecor')).shownRepairs).toEqual([]); // played another day
    await passClickGuard(page);
    await panel(page).locator(`[data-heart-row="${CLEAN}"]`).click();
    await panel(page).locator(`.heart-project[data-project-id="${CLEAN}"] [data-heart-start]`).click();
    await expect(page).toHaveURL(/#quests$/);
});

test('nothing is too wide or too small to press, in the hall and on Decorate', async ({ page }, testInfo) => {
    await setUp(page, { completed: [REPAIR], shown: [REPAIR], extra: { equippedItems: EQUIPPED } });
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
                new Function(`return (${source})`)()(document.querySelector('[data-tab-panel="hall-of-whispers"]'), vw), [findOverflow.toString(), width]);
            // Through a spot's camera the picture is larger than its frame.
            expect(wide.filter((name) => !name.includes('clipped by div.heart-frame')), `${screen} at ${width}`).toEqual([]);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        }
    };
    await check('the hall');
    await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
    await openDecorate(page);
    await spot(page, 'bench-4').click();
    await check('Decorate');
});
