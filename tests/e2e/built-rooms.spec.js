const fs = require('fs');
const path = require('path');
const { test, expect } = require('./fixtures');
const { findOverflow } = require('./helpers/overflow');
const { active, passClickGuard, reload, roomPage, said, saved } = require('./helpers/roomPage');
const { ROOM_FACTS } = require('../fixtures/roomFacts');
const dungeonRooms = require('../../assets/data/dungeonRooms.json');
const projects = require('../../assets/data/restorationProjects.json');

/**
 * What every dungeon room of the library does, in a real browser, for each that is built: it is locked until
 * it is drawn, its steps play in any order, a step waits for the encounters, a sprint pays, and it works without
 * pictures and on a small screen. A new room is in here as soon as its data file exists; it needs its finished
 * layers in fixtures/roomFacts.js. What is special about a room is in its own spec (cursed-tome.spec.js,
 * hall-of-whispers.spec.js); the Heart has heart-*.spec.js.
 *
 * The repository has no room art: serveArt() answers every picture with one pixel.
 */

const DATA = path.join(__dirname, '../../assets/data');
const ROOMS = fs.readdirSync(DATA).filter((name) => name.endsWith('Room.json'))
    .map((name) => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8')))
    .filter(({ key }) => key !== 'heart');
const HEART = 'heart';
const EVENING = new Date(2026, 11, 29, 20, 0);
const THINGS = {
    ...active('the-wanderers-path', 'the-excavation'),
    equippedItems: [{ name: 'Tome-Bound Cat', type: 'Familiar' }, { name: 'Gilded Painting', type: 'Non-Wearable' }]
};

test('there are built dungeon rooms to test', () => {
    expect(ROOMS.length).toBeGreaterThan(0);
});

for (const room of ROOMS) {
    const {
        panel, part, frame, object, sprint, spot, row, project, shownLayers, isInFrame, setUp, open, openDecorate
    } = roomPage(room);
    const STEPS = Object.keys(room.projects);
    const nameOf = (id) => projects[id].name;
    const opensWith = (opens) => STEPS.filter((id) => projects[id].opens === opens);
    /** The step that waits for the encounters, and those that open with the room. */
    const [GATED] = opensWith('room-encounters');
    const FREE = opensWith('room-unlocked');

    test.describe(room.name, () => {
        test('locked, it shows a message and the way to the map, and requests no picture', async ({ page }) => {
            const art = await setUp(page, { quests: [] });
            await open(page);
            await expect(panel(page).getByText('This room is still locked.')).toBeVisible();
            await expect(panel(page).getByRole('heading', { name: room.name })).toBeVisible();
            await expect(panel(page).getByRole('link', { name: 'Back to the map' })).toBeVisible();
            await expect(frame(page)).toHaveCount(0);
            await expect(panel(page).locator('button:visible')).toHaveCount(0);
            await page.waitForTimeout(500);
            expect(art.urls).toEqual([]);
        });

        for (const order of [STEPS, [...STEPS].reverse()]) {
            test(`played in the order ${order.map(nameOf).join(', ')}, each once, it ends as the finished room`, async ({ page }) => {
                test.setTimeout(60_000);
                const { finished } = ROOM_FACTS[room.key];
                await setUp(page, { completed: order, shown: [] });
                await open(page);
                await expect.poll(async () => (await saved(page, 'roomDecor')).shownRepairs, { timeout: 25_000 }).toEqual(order);
                expect((await said(page)).filter((text) => text.startsWith('Repaired'))).toEqual(order.map((id) => `Repaired: ${nameOf(id)}.`));
                await expect(part(page, 'look')).toBeVisible({ timeout: 10_000 });
                await expect.poll(() => shownLayers(page)).toEqual(finished);

                await reload(page);
                await expect.poll(() => shownLayers(page)).toEqual(finished);
                await expect(part(page, 'progress')).toHaveText(`${STEPS.length} of ${STEPS.length} projects repaired`);
                expect(await said(page)).toEqual([]);
            });
        }

        test('the last step waits for the encounters; a step picked in the picture starts from here', async ({ page }) => {
            const picked = FREE.at(-1);
            await setUp(page, { blueprints: 60 });
            await open(page);
            await passClickGuard(page);
            await row(page, GATED).click();
            await expect(project(page, GATED)).toContainText(dungeonRooms[room.key].encountersDetailed.length === 1
                ? "Complete this room's encounter first." : "Complete both of this room's encounters first.");
            await expect(project(page, GATED).locator('[data-heart-start]')).toHaveCount(0);
            await panel(page).locator(`.heart-outline[data-project-id="${picked}"]`).focus();
            await page.keyboard.press('Enter');
            await expect(row(page, picked)).toHaveAttribute('aria-expanded', 'true');
            await project(page, picked).locator('[data-heart-start]').click();
            await expect(page).toHaveURL(/#quests$/);
            await expect(page.locator('#active-assignments-container .quest-card').filter({ hasText: nameOf(picked) })).toHaveCount(1);
        });

        test('a sprint looks at the reader, ends and pays the same points as in the Heart', async ({ page }) => {
            await setUp(page);
            await page.clock.install({ time: EVENING });
            const paid = {};
            for (const section of [room.section, HEART]) {
                await open(page, section);
                await page.clock.runFor(600);
                const readerWidth = async () => (await object(page, 'reader').boundingBox()).width;
                const inWholeRoom = section === room.section && await readerWidth();
                await sprint(page, 'start', section).click();
                await expect(sprint(page, 'heading', section)).toHaveText('Reading');
                if (section === room.section) {
                    await expect(object(page, 'reader')).toHaveClass(/\bon\b/);
                    // Only then has the camera moved: as near as the data says, and never less than one and a half times.
                    await expect.poll(readerWidth).toBeGreaterThan(inWholeRoom * Math.max(1.5, room.cameras[room.readingCamera][2] * 0.95));
                    await expect.poll(() => isInFrame(page, '.heart-object[data-object="reader"]')).toBe(true);
                }
                await page.clock.fastForward('25:01');
                await expect(sprint(page, 'heading', section)).toHaveText('You read for 25 minutes');
                paid[section] = await sprint(page, 'points', section).textContent();
                await page.clock.runFor(600);
                await sprint(page, 'again', section).click();
                await expect(sprint(page, 'heading', section)).toHaveText('Read here');
            }
            expect(paid[room.section]).toBe('+30 points');
            expect(paid[HEART]).toBe(paid[room.section]);
            await expect(sprint(page, 'balance', HEART)).toHaveText('60 points saved');
        });

        test('with every picture failing, it says so and its steps can still be started', async ({ page }) => {
            const art = await setUp(page, { completed: [GATED], shown: [], blueprints: 60 });
            art.fail = true;
            await open(page);
            await expect(panel(page).getByText("The room's pictures didn't load.")).toBeVisible();
            await expect(part(page, 'progress')).toHaveText(`1 of ${STEPS.length} projects repaired`); // counted for this visit, and played another day
            expect((await saved(page, 'roomDecor')).shownRepairs).toEqual([]);
            await passClickGuard(page);
            await row(page, FREE[0]).click();
            await project(page, FREE[0]).locator('[data-heart-start]').click();
            await expect(page).toHaveURL(/#quests$/);
        });

        test('nothing is too wide or too small to press, in the room and on Decorate', async ({ page }, testInfo) => {
            test.setTimeout(60_000);
            await setUp(page, { completed: FREE.slice(-1), shown: FREE.slice(-1), extra: THINGS });
            await open(page);
            const sizes = testInfo.project.name === 'phone' ? [[390, 844], [390, 650], [320, 568]] : [[1280, 800], [820, 800]];
            /** `mayReach`: what of the picture may be larger than its frame, which cuts it off. */
            const check = async (screen, mayReach) => {
                for (const [width, height] of sizes) {
                    await page.setViewportSize({ width, height });
                    await page.waitForTimeout(200);
                    // .anchor-link is the small # that the whole site puts behind its headings.
                    const small = await panel(page).locator('button:visible, a:not(.anchor-link):visible, select:visible').evaluateAll((all) => all
                        .map((el) => [el.textContent.trim().slice(0, 30), el.getBoundingClientRect()])
                        .filter(([, { width: w, height: h }]) => w < 43.5 || h < 43.5).map(([text]) => text));
                    expect(small, `${screen} at ${width}`).toEqual([]);
                    const wide = await panel(page).evaluate((el, [source, vw]) =>
                        new Function(`return (${source})`)()(el, vw), [findOverflow.toString(), width]);
                    expect(wide.filter((name) => !mayReach.test(name)), `${screen} at ${width}`).toEqual([]);
                    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
                }
            };
            const objects = /^img\S* clipped by div\.heart-frame\b/;
            await check('the room', objects);
            await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
            await openDecorate(page);
            const floor = room.spots.filter(({ kind, only }) => kind === 'floor' && !only);
            for (const { id, camera } of [floor[0], floor.at(-1)]) {
                await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
                await spot(page, id).click();
                await passClickGuard(page);
                // Through a spot's own camera the whole picture is larger than its frame.
                await check(`Decorate, ${id}`, camera ? /^(?!button|a\b|select).* clipped by div\.heart-frame\b/ : objects);
            }
        });
    });
}
