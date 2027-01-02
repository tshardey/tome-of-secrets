const { test, expect, waitForAppReady } = require('./fixtures');
const { seed, serveArt } = require('./helpers/heartRoom');

/**
 * Things in the Heart's spots in a real browser, with a real save: what an old save shows on its
 * first visit, choosing on Decorate, reloads and tabs, the inventory, a sprint, and pictures that
 * fail. place-panel.spec.js covers the choosing screen itself, heart-room.spec.js the drawing.
 */

const SHEET = 'character-sheet.html';

const [DOORS, NOOKS] = ['restore-grand-entrance', 'create-cozy-nooks'];
const [CAT, GNOME, MOTH, PAINTING] = ['tome-bound-cat', 'garden-gnome', 'mystical-moth', 'gilded-painting'];
const [GRAMOPHONE, SUITCASE, RAVEN] = ['the-soundscape-spire', 'the-wanderers-path', 'raven-familiar'];
const NAMES = {
    [CAT]: 'Tome-Bound Cat', [GNOME]: 'Garden Gnome', [MOTH]: 'Mystical Moth', [PAINTING]: 'Gilded Painting', [RAVEN]: 'Raven Familiar'
};

const equipped = (...ids) => ({
    equippedItems: ids.map((id) => ({ name: NAMES[id], type: id === PAINTING ? 'Non-Wearable' : 'Familiar' }))
});
const active = (...ids) => ({
    atmosphericBuffs: Object.fromEntries(ids.map((id) => [id, { daysUsed: 4, isActive: true, loggedOn: [] }]))
});
const OLD_SAVE = equipped(CAT, GNOME, MOTH, PAINTING);
const FIRST_PLACES = { 'own-cat': CAT, 'own-gnome': GNOME, 'own-moth': MOTH, 'wall-1': PAINTING };

const panel = (page) => page.locator('[data-tab-panel="heart"]');
const part = (page, name) => panel(page).locator(`[data-heart="${name}"]`);
const frame = (page) => panel(page).locator('.heart-frame[data-theme]');
const object = (page, file) => panel(page).locator(`.heart-object[data-object="${file}"]`);
const piece = (page, id) => panel(page).locator(`.heart-piece[data-piece="${id}"]`);
/** An element stays when its piece has gone, without `on`. */
const shownPiece = (page, id) => panel(page).locator(`.heart-piece.on[data-piece="${id}"]`);
const places = (page) => part(page, 'places');
const spot = (page, id) => places(page).locator(`[data-place-spot="${id}"] > button`);
const holds = (page, id) => spot(page, id).locator('[data-place="holds"]');
const thing = (page, name) => places(page).locator('[data-place="list"]').getByRole('button', { name });
const live = (page) => places(page).locator('[aria-live]');
const mark = (page) => panel(page).locator('.heart-spot-mark');

const stored = (page, key) => page.evaluate((name) => JSON.parse(localStorage.getItem(name)), key);
const placed = async (page) => (await stored(page, 'roomDecor')).placed?.heart;

/** After a change of screen the page ignores pointer clicks for half a second. */
const passClickGuard = (page) => page.waitForTimeout(600);

/** A roomDecor of a player who has placed things here before. */
const selected = (...atmospheres) => ({ sprintSetup: { plannedMinutes: 25, atmospheres, bookId: null } });
const withPicks = (picks, shown = []) => ({ roomDecor: { theme: 'dark', shownRepairs: shown, placed: { heart: picks } } });

async function setUp(page, { completed = [NOOKS], shown = completed, extra = OLD_SAVE } = {}) {
    const art = await serveArt(page.context());
    await seed(page, { completed, shown, extra });
    return art;
}

async function openRoom(page) {
    await page.goto(`${SHEET}#heart`, { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
}

async function reload(page) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
}

async function openDecorate(page) {
    await passClickGuard(page);
    await part(page, 'decorate-open').click();
    await expect(places(page)).toBeVisible();
    await passClickGuard(page);
}

async function openSpot(page, id) {
    await spot(page, id).click();
    await expect(spot(page, id)).toHaveAttribute('aria-expanded', 'true');
    await passClickGuard(page);
}

async function expectOldThings(page) {
    await expect(frame(page)).toBeVisible();
    for (const file of ['cat-awake', 'gnome', 'moth']) await expect(object(page, file), file).toHaveCSS('opacity', '1');
    await expect(piece(page, PAINTING)).toHaveCSS('opacity', '1');
    await expect(piece(page, PAINTING)).toHaveAttribute('data-spot', 'wall-1');
    await expect(panel(page).locator('.heart-piece')).toHaveCount(2); // the painting and its shadow
}

test.describe('The first visit', () => {
    test('an old save with cat, gnome, moth and painting shows all four on the first visit, and again after a reload', async ({ page }) => {
        await setUp(page);
        await openRoom(page);
        await expectOldThings(page);
        expect(await placed(page)).toEqual(FIRST_PLACES);
        await reload(page);
        await expectOldThings(page);
        expect(await placed(page)).toEqual(FIRST_PLACES);
    });

    test('the selected gramophone and suitcase of the month stand there too', async ({ page }) => {
        await setUp(page, { extra: { ...OLD_SAVE, ...active(GRAMOPHONE, SUITCASE), ...selected(GRAMOPHONE, SUITCASE) } });
        await openRoom(page);
        for (const id of [GRAMOPHONE, SUITCASE, PAINTING]) await expect(piece(page, id)).toHaveCSS('opacity', '1');
        await expect(object(page, 'cat-awake')).toHaveCSS('opacity', '1');
    });

    test('during a running sprint shows them with the cat asleep', async ({ page }) => {
        const sprint = {
            id: 's1', startedAt: new Date(Date.now() - 60_000).toISOString(), date: new Date().toLocaleDateString('en-CA'), plannedMinutes: 25,
            atmospheres: [], bookId: null, bookTitle: null, room: 'heart', endedAt: null, result: null
        };
        await setUp(page, { extra: { ...OLD_SAVE, runningSprint: sprint } });
        await openRoom(page);
        for (const file of ['cat', 'gnome', 'moth']) await expect(object(page, file), file).toHaveCSS('opacity', '1');
        await expect(piece(page, PAINTING)).toHaveCSS('opacity', '1');
        await expect(object(page, 'cat-awake')).toHaveCSS('opacity', '0');
        expect(await placed(page)).toEqual(FIRST_PLACES);
    });

    test('with the nooks waiting to play, the cat is on its blanket once they have played', async ({ page }) => {
        await setUp(page, { shown: [] });
        await openRoom(page);
        await expect(object(page, 'gnome')).toHaveCSS('opacity', '1');
        await expect(part(page, 'look')).toBeVisible({ timeout: 15_000 });
        await expectOldThings(page);
        expect(await placed(page)).toEqual(FIRST_PLACES);
    });
});

test('the cat goes from the floor to its blanket as the nooks are repaired, once, also with a reload in between', async ({ page }) => {
    const roomDecor = { theme: 'dark', shownRepairs: [], placed: { heart: { 'floor-1': CAT } } };
    await setUp(page, { shown: [], extra: { ...equipped(CAT), roomDecor } });
    await openRoom(page);
    await expect(piece(page, CAT)).toHaveCSS('opacity', '1');
    await expect(part(page, 'skip')).toBeVisible();
    expect(await placed(page)).toEqual({ 'floor-1': CAT });
    await reload(page); // before the repair has appeared
    await expect(object(page, 'cat-awake')).toHaveCSS('opacity', '1', { timeout: 15_000 });
    await expect(shownPiece(page, CAT)).toHaveCount(0);
    expect(await placed(page)).toEqual({ 'own-cat': CAT });

    // Where the player puts it afterwards, it stays.
    await expect(part(page, 'look')).toBeVisible({ timeout: 15_000 });
    await openDecorate(page);
    await openSpot(page, 'floor-3');
    await thing(page, NAMES[CAT]).click();
    await expect(shownPiece(page, CAT)).toHaveCount(1);
    await reload(page);
    await expect(piece(page, CAT)).toHaveCSS('opacity', '1');
    expect(await placed(page)).toEqual({ 'floor-3': CAT });
});

test('the gramophone goes when its atmosphere is deselected, and comes back to its spot, also after a reload', async ({ page }) => {
    await setUp(page, { extra: { ...equipped(PAINTING), ...active(GRAMOPHONE), ...selected(GRAMOPHONE), ...withPicks({ 'floor-3': GRAMOPHONE, 'wall-1': PAINTING }, [NOOKS]) } });
    await openRoom(page);
    const button = part(page, 'sprint').locator(`[data-sprint-atmosphere="${GRAMOPHONE}"]`);
    await expect(piece(page, GRAMOPHONE)).toHaveCSS('opacity', '1');
    await passClickGuard(page);
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect(shownPiece(page, GRAMOPHONE)).toHaveCount(0);
    await reload(page);
    await expect(piece(page, PAINTING)).toHaveCSS('opacity', '1');
    await expect(shownPiece(page, GRAMOPHONE)).toHaveCount(0);

    // Decorate shows it, so that it can be moved.
    await openDecorate(page);
    await expect(piece(page, GRAMOPHONE)).toHaveCSS('opacity', '1');
    await expect(holds(page, 'floor-3')).toHaveText('The Soundscape Spire');
    await part(page, 'decorate').getByRole('button', { name: 'Done' }).click();
    await expect(shownPiece(page, GRAMOPHONE)).toHaveCount(0);

    await passClickGuard(page);
    await button.click();
    await expect(piece(page, GRAMOPHONE)).toHaveCSS('opacity', '1');
    await expect(piece(page, GRAMOPHONE)).toHaveAttribute('data-spot', 'floor-3');
});

test('a gramophone taken out of its spot is placed again by selecting its atmosphere, and is there after a reload', async ({ page }) => {
    await setUp(page, { extra: { ...equipped(RAVEN), ...active(GRAMOPHONE), ...selected(GRAMOPHONE), ...withPicks({ 'floor-1': RAVEN, 'floor-2': GRAMOPHONE }, [NOOKS]) } });
    await openRoom(page);
    await openDecorate(page);
    await openSpot(page, 'floor-2');
    await thing(page, 'Leave it empty').click();
    await expect(shownPiece(page, GRAMOPHONE)).toHaveCount(0);
    const comesBack = 'It comes back on your next visit while its atmosphere is selected.';
    await expect(thing(page, 'The Soundscape Spire')).toContainText(comesBack);
    await expect(live(page)).toHaveText(`Right of the hearth: empty now. The Soundscape Spire: ${comesBack}`);
    await part(page, 'decorate').getByRole('button', { name: 'Done' }).click();
    await passClickGuard(page);
    const button = part(page, 'sprint').locator(`[data-sprint-atmosphere="${GRAMOPHONE}"]`);
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(await placed(page)).toEqual({ 'floor-1': RAVEN });
    await button.click();
    await expect(piece(page, GRAMOPHONE)).toHaveCSS('opacity', '1');
    expect(await placed(page)).toEqual({ 'floor-1': RAVEN, 'floor-2': GRAMOPHONE });
    await reload(page);
    await expect(piece(page, GRAMOPHONE)).toHaveCSS('opacity', '1');
    await expect(piece(page, GRAMOPHONE)).toHaveAttribute('data-spot', 'floor-2');
});

test('without a free floor spot the button of the atmosphere says so', async ({ page }) => {
    const picks = { 'floor-1': RAVEN, 'floor-2': CAT, 'floor-3': GNOME, 'floor-4': MOTH, 'floor-5': 'pocket-dragon' };
    await setUp(page, { extra: { ...equipped(RAVEN, CAT, GNOME, MOTH), ...active(GRAMOPHONE), ...withPicks(picks, [NOOKS]) } });
    await openRoom(page);
    await passClickGuard(page);
    const button = part(page, 'sprint').locator(`[data-sprint-atmosphere="${GRAMOPHONE}"]`);
    await button.click();
    await expect(button).toContainText('No free floor spot here. Make room on Decorate.');
    await expect(button).toBeFocused();
    expect(await placed(page)).toEqual(picks);
    await button.click();
    await expect(button).not.toContainText('No free floor spot');
});

test.describe('Choosing', () => {
    test('an emptied spot stays empty after a reload', async ({ page }) => {
        await setUp(page);
        await openRoom(page);
        await openDecorate(page);
        await openSpot(page, 'wall-1');
        await expect(mark(page)).toHaveAttribute('data-spot', 'wall-1');
        await thing(page, 'Leave it empty').click();
        await expect(live(page)).toHaveText('Above the mantel, high: empty now.');
        await expect(shownPiece(page, PAINTING)).toHaveCount(0);
        await reload(page);
        await expect(object(page, 'cat-awake')).toHaveCSS('opacity', '1');
        await expect(shownPiece(page, PAINTING)).toHaveCount(0);
        expect(Object.keys(await placed(page))).not.toContain('wall-1');
    });

    test('the cat moves from its blanket to the floor and back, and is never in both', async ({ page }) => {
        await setUp(page);
        await openRoom(page);
        await openDecorate(page);
        await openSpot(page, 'floor-1');
        await expect(thing(page, NAMES[CAT])).toContainText("Now on the booth's blanket");
        await thing(page, NAMES[CAT]).click();
        await expect(piece(page, CAT)).toHaveCSS('opacity', '1');
        for (const file of ['cat', 'cat-awake']) await expect(object(page, file)).toHaveCSS('opacity', '0');
        await expect(holds(page, 'own-cat')).toHaveText('Empty');

        await passClickGuard(page);
        await openSpot(page, 'own-cat');
        await thing(page, NAMES[CAT]).click();
        await expect(object(page, 'cat-awake')).toHaveCSS('opacity', '1');
        await expect(shownPiece(page, CAT)).toHaveCount(0);
        await expect(holds(page, 'floor-1')).toHaveText('Empty');
    });

    test('a double tap and a held Enter choose once', async ({ page }) => {
        await setUp(page, { extra: equipped(CAT, RAVEN) });
        await openRoom(page);
        await openDecorate(page);
        await openSpot(page, 'floor-3');
        await thing(page, NAMES[RAVEN]).dblclick();
        await expect(holds(page, 'floor-3')).toHaveText(NAMES[RAVEN]);
        expect(await placed(page)).toEqual({ 'own-cat': CAT, 'floor-3': RAVEN });

        await thing(page, 'Leave it empty').focus();
        for (let i = 0; i < 4; i += 1) await page.keyboard.down('Enter'); // repeats, as a held key does
        await page.keyboard.up('Enter');
        await expect(holds(page, 'floor-3')).toHaveText('Empty');
        expect(await placed(page)).toEqual({ 'own-cat': CAT });
    });

    test('unequip in the inventory, and the spot is empty', async ({ page }) => {
        await setUp(page, { extra: equipped(CAT, PAINTING) });
        await openRoom(page);
        await expect(piece(page, PAINTING)).toHaveCSS('opacity', '1');
        await page.evaluate(() => { location.hash = '#inventory'; });
        await passClickGuard(page);
        await page.locator('#equipped-items-list .item-card').filter({ hasText: NAMES[PAINTING] }).getByRole('button', { name: 'Unequip' }).click();
        await page.evaluate(() => { location.hash = '#heart'; });
        await expect(object(page, 'cat-awake')).toHaveCSS('opacity', '1');
        await expect(shownPiece(page, PAINTING)).toHaveCount(0);
        await openDecorate(page);
        await expect(holds(page, 'wall-1')).toHaveText('Gilded Painting, not here now');
        // The pick waits for the painting; nothing else moved in.
        expect(await placed(page)).toEqual({ 'own-cat': CAT, 'wall-1': PAINTING });
    });

    test('with every picture failing, choosing still works and says so', async ({ page }) => {
        const art = await setUp(page);
        art.fail = true;
        await openRoom(page);
        await expect(panel(page).getByText("The room's pictures didn't load.")).toBeVisible({ timeout: 15_000 });
        await openDecorate(page);
        await openSpot(page, 'floor-3');
        await thing(page, NAMES[CAT]).click();
        await expect(live(page)).toHaveText('Tome-Bound Cat now stands by the entrance.');
        await expect(holds(page, 'floor-3')).toHaveText(NAMES[CAT]);
        await reload(page);
        expect((await placed(page))['floor-3']).toBe(CAT);
    });

    test('when the browser stores nothing, the choice is not taken and the page says so', async ({ page }) => {
        await setUp(page);
        await openRoom(page);
        await openDecorate(page);
        await openSpot(page, 'floor-1');
        await page.evaluate(() => {
            const real = Storage.prototype.setItem;
            Storage.prototype.setItem = function (key, ...rest) {
                if (key === 'roomDecor') throw new DOMException('full', 'QuotaExceededError');
                return real.call(this, key, ...rest);
            };
        });
        await thing(page, NAMES[CAT]).click();
        await expect(page.getByText("The change couldn't be saved.")).toBeVisible();
        await expect(holds(page, 'floor-1')).toHaveText('Empty');
        await expect(object(page, 'cat-awake')).toHaveCSS('opacity', '1');
    });
});

test("two tabs: the second shows the first one's choice", async ({ page, context }) => {
    await setUp(page);
    await openRoom(page);
    const other = await context.newPage();
    await openRoom(other);
    await expect(object(other, 'cat-awake')).toHaveCSS('opacity', '1');
    await openDecorate(other);
    await openDecorate(page);
    await openSpot(page, 'floor-4');
    await thing(page, NAMES[CAT]).click();
    await expect(piece(other, CAT)).toHaveCSS('opacity', '1');
    await expect(object(other, 'cat-awake')).toHaveCSS('opacity', '0');
    await expect(holds(other, 'floor-4')).toHaveText(NAMES[CAT]);

    // A choice made there keeps the first one's.
    await openSpot(other, 'wall-2');
    await thing(other, NAMES[PAINTING]).click();
    await expect(holds(page, 'wall-2')).toHaveText(NAMES[PAINTING]);
    expect(await placed(page)).toEqual({ 'own-gnome': GNOME, 'own-moth': MOTH, 'floor-4': CAT, 'wall-2': PAINTING });
});

test('during a sprint the pieces stay and the list is gone', async ({ page, context }) => {
    await setUp(page, { extra: { ...equipped(CAT, RAVEN, PAINTING), ...active(GRAMOPHONE), ...selected(GRAMOPHONE), ...withPicks({ 'floor-1': RAVEN, 'floor-3': GRAMOPHONE, 'wall-3': PAINTING }, [NOOKS]) } });
    const other = await context.newPage();
    await openRoom(other);
    await openRoom(page);
    await openDecorate(page);
    await openSpot(page, 'floor-1');
    // In the other tab, since Decorate covers the button to start in this one.
    await part(other, 'sprint').locator('[data-sprint="start"]').click();
    await expect(places(page)).toBeHidden();
    await expect(mark(page)).toHaveCount(0);
    for (const tab of [page, other]) {
        for (const id of [RAVEN, GRAMOPHONE, PAINTING]) await expect(piece(tab, id)).toHaveCSS('opacity', '1');
    }
});

test.describe('On the phone', () => {
    for (const [width, height] of [[390, 650], [320, 568]]) {
        test(`at ${width} × ${height} the picture, the spot and the first thing are visible together`, async ({ page }, testInfo) => {
            test.skip(testInfo.project.name !== 'phone', 'phone layout');
            await page.setViewportSize({ width, height });
            await setUp(page, { completed: [DOORS, NOOKS] });
            await openRoom(page);
            await openDecorate(page);
            for (const id of ['floor-1', 'wall-4', 'own-moth']) {
                await spot(page, id).tap();
                await expect.poll(() => page.evaluate((spotId) => {
                    const room = document.querySelector('[data-tab-panel="heart"]');
                    const boxOf = (el) => el.getBoundingClientRect();
                    const picture = boxOf(room.querySelector('.heart-room__picture'));
                    const barTop = boxOf(document.querySelector('.bottom-bar')).top;
                    const place = room.querySelector(`[data-place-spot="${spotId}"]`);
                    const toggle = boxOf(place.querySelector('button'));
                    const first = place.querySelector('[data-place="thing"]');
                    if (!first) return 'no list';
                    const { left, width: wide, top, bottom } = boxOf(first);
                    const covered = [top + 2, bottom - 2].some((y) => !first.contains(document.elementFromPoint(left + wide / 2, y)));
                    return [picture.top >= 0, picture.height > 150, toggle.top >= picture.bottom - 1, bottom <= barTop + 0.5, !covered].join();
                }, id), id).toBe('true,true,true,true,true');
                await expect(mark(page)).toHaveAttribute('data-spot', id);
                await expect(mark(page)).toBeInViewport();
                await passClickGuard(page);
            }
        });
    }
});
