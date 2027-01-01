const { test, expect } = require('./fixtures');
const { inDatabase } = require('./helpers/database');
const { serveArt } = require('./helpers/heartRoom');
const { earned, passClickGuard, reload, roomPage, saved } = require('./helpers/roomPage');
const { spotSight } = require('./helpers/spotSight');
const room = require('../../assets/data/hallOfWhispersRoom.json');
const { ROOM_FACTS } = require('../fixtures/roomFacts');

/**
 * The Hall of Whispers, room 1 of the library (#hall-of-whispers), in a real browser: the way in, what is
 * for sale and its thirteen spots. What every dungeon room does is in built-rooms.spec.js, and the code they share
 * with the Heart has its own specs (heart-*.spec.js, room-placing, two-rooms, which also has a wide room).
 *
 * The repository has no room art: serveArt() answers every picture with one pixel.
 */

const [HALL, HEART] = ['hall-of-whispers', 'heart'];
const [CLEAN, REPAIR, FUSE] = ['declutter-hall-of-whispers', 'repair-hall-of-whispers', 'fuse-shattered-glass'];
const ALL = [CLEAN, REPAIR, FUSE];
/** In paint order, bottom to top. */
const FINISHED = ROOM_FACTS[room.key].finished;
const FINISHED_AND_BOUGHT = [...FINISHED.slice(0, 6), 'mirrors-thorns-wall', 'mirrors-thorns', 'benches-iron', 'glow', 'glow-altar'];
const [CAT, PAINTING] = ['tome-bound-cat', 'gilded-painting'];
const EQUIPPED = [{ name: 'Tome-Bound Cat', type: 'Familiar' }, { name: 'Gilded Painting', type: 'Non-Wearable' }];

const {
    panel, part, frame, object, piece, inGroup, item, tints, spot, shownLayers, isInFrame, setUp, open, goTo, openDecorate, place, buy
} = roomPage(room);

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

test.describe('What is for sale', () => {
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
        await reload(page);
        await expect.poll(() => shownLayers(page)).toEqual(FINISHED_AND_BOUGHT);
        const stone = tints(page, 'whispers-walls');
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
