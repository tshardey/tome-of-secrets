const fs = require('fs');
const path = require('path');
const { test, expect, waitForAppReady } = require('./fixtures');
const { seed, serveArt } = require('./helpers/heartRoom');
const { findOverflow } = require('./helpers/overflow');
const { addTestRoom } = require('./helpers/testRoomPage');
const { testRoom } = require('../helpers/testRoom');
const dungeonRooms = require('../../assets/data/dungeonRooms.json');
const restorationProjects = require('../../assets/data/restorationProjects.json');
const wings = require('../../assets/data/wings.json');

/**
 * Library Restoration as a character-sheet section (layout overhaul stage 5): phone
 * (390x844, `phone` project) and desktop (`chrome` project). State is seeded into
 * localStorage before the page loads. The map itself is tested in library-map.spec.js; here it is
 * the real save, the list below it, and what holds still under the finger.
 */

const SHEET = 'character-sheet.html';

function onlyOn(testInfo, project) {
    test.skip(testInfo.project.name !== project, `${project} layout only`);
}

/** Seed once per test (a reload keeps what the page saved). */
async function seedBlueprints(page, blueprints) {
    await page.addInitScript((count) => {
        if (sessionStorage.getItem('restoration-spec-seeded')) return;
        sessionStorage.setItem('restoration-spec-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '20');
        localStorage.setItem('dustyBlueprints', JSON.stringify(count));
    }, blueprints);
}

const panel = (page) => page.locator('[data-tab-panel="restoration"]');
const part = (page, name) => panel(page).locator(`[data-library="${name}"]`);
const wingRow = (page, id) => part(page, 'panel').locator(`.library-row[data-go-wing="${id}"]`);
const roomRow = (page, number) => part(page, 'panel').locator(`[data-go-room="${number}"]`);
const heading = (page) => part(page, 'heading');
const bottomBar = (page) => page.locator('nav.bottom-bar');

/** A pointer click gets through again (ui/ignorePointerClicks.js). */
async function waitUntilClicksWork(page) {
    await page.waitForFunction(() => document.body.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
    ), null, { timeout: 5_000 });
}

/** Press a wing's row, and wait out the pause that follows every press in the list. */
async function openWing(page, id) {
    await wingRow(page, id).click();
    await waitUntilClicksWork(page);
}

const DOORS = 'restore-grand-entrance';
const doorsCard = (page) => panel(page).locator(`.project-card[data-project-id="${DOORS}"]`);
const doorsButton = (page) => doorsCard(page).locator('.add-to-quest-tracker-btn');

test.describe('Starting a project from the wing panel', () => {
    test('replaces the button with "In progress" and adds exactly one quest', async ({ page }) => {
        await seedBlueprints(page, 50);
        await page.goto(`${SHEET}#restoration`);
        await openWing(page, '6');
        await expect(doorsCard(page)).not.toContainText('In progress');
        await doorsButton(page).click();
        await expect(page).toHaveURL(/#quests$/);
        const quests = page.locator('#active-assignments-container .quest-card')
            .filter({ hasText: 'Restore the Grand Entrance' });
        await expect(quests).toHaveCount(1);
        await expect(quests).toBeVisible();

        await page.goBack();
        await expect(doorsCard(page)).toBeVisible();
        await expect(doorsCard(page)).toContainText('In progress');
        await expect(doorsButton(page)).toHaveCount(0);

        // Still so after a reload.
        await page.reload();
        await openWing(page, '6');
        await expect(doorsCard(page)).toContainText('In progress');
        await expect(doorsButton(page)).toHaveCount(0);
        await expect(quests).toHaveCount(1);
    });

    test('a double tap on the button keeps the new quest', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'phone'); // on desktop the two buttons are not in the same column
        await page.emulateMedia({ reducedMotion: 'reduce' }); // Quests opens already scrolled to the top
        await page.setViewportSize({ width: 390, height: 1100 }); // Discard shows above the bottom bar
        await seedBlueprints(page, 50);
        const quests = page.locator('#active-assignments-container .quest-card')
            .filter({ hasText: 'Restore the Grand Entrance' });

        // Start it once to learn where the new card's Discard button is, then discard it.
        await page.goto(`${SHEET}#restoration`);
        await openWing(page, '6');
        await doorsButton(page).click();
        await expect(quests).toHaveCount(1);
        await page.reload();
        await waitForAppReady(page);
        await page.evaluate(() => window.scrollTo(0, 0));
        const discard = quests.getByRole('button', { name: 'Discard' });
        const target = await discard.boundingBox();
        const y = target.y + target.height / 2;
        await discard.click();
        await expect(quests).toHaveCount(0);

        // Now double tap with Start in that very spot.
        await page.goto(`${SHEET}#restoration`);
        await openWing(page, '6');
        // Give the page room to put the button anywhere.
        await page.addStyleTag({ content: '.library-panel { padding-block: 1000px !important; }' });
        await doorsButton(page).evaluate((button, middle) => {
            const box = button.getBoundingClientRect();
            window.scrollBy(0, box.top + box.height / 2 - middle);
        }, y);
        const start = await doorsButton(page).boundingBox();
        expect(Math.abs(start.y + start.height / 2 - y)).toBeLessThanOrEqual(2);
        await page.mouse.dblclick(start.x + start.width / 2, y);
        await expect(page).toHaveURL(/#quests$/);
        await expect(quests).toHaveCount(1);
        await expect(quests.locator('button:focus')).toHaveCount(0); // or Enter would press it
        await page.reload();
        await expect(quests).toHaveCount(1);
    });

    test('with too few blueprints says how many are missing and adds no quest', async ({ page }) => {
        await seedBlueprints(page, 5);
        await page.goto(`${SHEET}#restoration`);
        await openWing(page, '6');
        await doorsButton(page).click({ force: true }); // it is marked as disabled, and Playwright would wait
        await expect(page.locator('.toast').filter({
            hasText: 'You need 15 more Dusty Blueprints to start this project. (Cost: 20, You have: 5)'
        })).toBeVisible();
        await expect(page).toHaveURL(/#restoration$/);
        await expect(doorsButton(page)).toBeVisible();
        await expect(page.locator('#active-assignments-container')).not.toContainText('Restore the Grand Entrance');
    });
});

test.describe("The quest deck's restoration card", () => {
    const card = (page) => page.getByRole('link', { name: 'Open Library Restoration', exact: true });

    test('leads to the map; a project is added there, and Back returns to the card', async ({ page }, testInfo) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await seedBlueprints(page, 50);
        await page.goto(`${SHEET}#quests`);
        await waitForAppReady(page);
        await expect(card(page).getByText('Open Library Restoration ›')).toBeVisible();
        await page.locator('#quest-month').selectOption('March');
        const year = await page.locator('#quest-year').inputValue();
        await card(page).scrollIntoViewIfNeeded();
        const scrolled = await page.evaluate(() => window.scrollY);
        expect(scrolled).toBeGreaterThan(0);
        if (testInfo.project.name === 'phone') await card(page).tap();
        else await card(page).click();
        await expect(page).toHaveURL(/#restoration$/);
        await expect(frame(page)).toBeVisible();
        await expect(page.locator('#main')).toBeFocused();

        await waitUntilClicksWork(page);
        await openWing(page, '6');
        await doorsButton(page).click();
        await expect(page).toHaveURL(/#quests$/);
        // As the deck wrote it, and without a reload: the month chosen in the tracker, by name, and the day.
        const quest = page.locator('#active-assignments-container .quest-card').filter({ hasText: 'Restore the Grand Entrance' });
        await expect(quest.locator('.quest-date')).toHaveText(`March ${year}`);
        await expect(quest.locator('.quest-date-info')).toHaveText(/^Added: \w{3} \d{1,2}, \d{4}$/);
        await waitUntilClicksWork(page);
        await quest.getByRole('button', { name: 'Edit' }).click();
        await expect(page.locator('#edit-quest-month')).toHaveValue('March');
        await expect(page.locator('#edit-quest-year')).toHaveValue(year);
        await page.locator('#cancel-quest-edit-btn').click();

        await page.goBack();
        await expect(doorsCard(page)).toContainText('In progress');
        await page.goBack();
        await expect(page).toHaveURL(/#quests$/);
        await expect(card(page)).toBeFocused();
        await expect(card(page)).toBeInViewport({ ratio: 0.95 });
    });

    test('a project moved to next January with Edit is still there after a reload', async ({ page }) => {
        const nextYear = String(new Date().getFullYear() + 1);
        await seedBlueprints(page, 50);
        await page.goto(`${SHEET}#restoration`);
        await openWing(page, '6');
        await doorsButton(page).click();
        await expect(page).toHaveURL(/#quests$/);
        await waitUntilClicksWork(page);
        const quest = page.locator('#active-assignments-container .quest-card').filter({ hasText: 'Restore the Grand Entrance' });
        await quest.getByRole('button', { name: 'Edit' }).click();
        await page.locator('#edit-quest-month').selectOption('January');
        await page.locator('#edit-quest-year').selectOption(nextYear);
        await page.locator('#save-quest-changes-btn').click();
        await expect(quest.locator('.quest-date')).toHaveText(`January ${nextYear}`);
        for (let load = 0; load < 2; load++) { // the first load saves what it corrected
            await page.reload();
            await waitForAppReady(page);
            await expect(quest.locator('.quest-date')).toHaveText(`January ${nextYear}`);
        }
    });

    test('by keyboard: Enter opens the map, and Back returns to the card', async ({ page }) => {
        await page.goto(`${SHEET}#quests`);
        await waitForAppReady(page);
        await card(page).press('Enter');
        await expect(frame(page)).toBeVisible();
        await page.goBack();
        await expect(card(page)).toBeFocused();
        await expect(page.locator('#restoration-deck-group').locator('a, button, [tabindex]')).toHaveCount(1);
    });
});

test.describe('The Heart of the Library', () => {
    test("wing 6's panel leads into the room, and Back returns", async ({ page }) => {
        await page.goto(`${SHEET}#restoration`);
        const enter = part(page, 'panel').locator('a[data-nav-section="heart"]');
        await openWing(page, '6');
        await expect(enter).toHaveText('Enter the room');
        await enter.click();
        await expect(page).toHaveURL(/#heart$/);
        await expect(page.locator('[data-tab-panel="heart"]')).toBeVisible();
        await expect(panel(page)).toBeHidden();

        await page.goBack();
        await expect(page).toHaveURL(/#restoration$/);
        await expect(panel(page)).toBeVisible();
    });
});

test('a project that costs too much looks different, and its button says what is missing', async ({ page }, testInfo) => {
    await seedBlueprints(page, 30);
    await page.goto(`${SHEET}#restoration`);
    await openWing(page, '6');
    const look = (id) => panel(page).locator(`.project-card[data-project-id="${id}"]`).evaluate((card) => {
        const { color } = getComputedStyle(card.querySelector('.project-cost'));
        const { borderTopColor, borderTopStyle, opacity } = getComputedStyle(card);
        const button = getComputedStyle(card.querySelector('.add-to-quest-tracker-btn'));
        return {
            color, borderTopColor, borderTopStyle, opacity, cursor: button.cursor,
            buttonColor: button.color, buttonBackground: `${button.backgroundColor} ${button.backgroundImage}`
        };
    });
    const affordable = await look('create-cozy-nooks'); // 30
    const tooMuch = await look('restore-main-catalog'); // 35
    Object.keys(affordable).forEach((property) => expect(tooMuch[property], property).not.toBe(affordable[property]));
    // Gold, and not faded: only what the player cannot afford is.
    expect(affordable).toMatchObject({ opacity: '1', buttonBackground: 'rgb(184, 159, 98) none' });
    expect(Number(tooMuch.opacity)).toBeLessThan(0.9);
    expect(tooMuch.buttonBackground).not.toContain('rgb(184, 159, 98)');
    // What a screen reader hears, and the keyboard still gets there.
    const button = panel(page).getByRole('button', { name: 'Not enough blueprints You need 5 more', exact: true });
    await expect(button).toHaveAttribute('data-project-id', 'restore-main-catalog');
    await expect(button).toBeDisabled(); // by aria-disabled
    await expect(button.locator('.add-to-quest-tracker-btn__missing')).toBeVisible();
    expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
    if (testInfo.project.name === 'phone') await page.setViewportSize({ width: 320, height: 568 });
    expect((await button.boundingBox()).height).toBeLessThan(65); // two lines, also on the narrowest phone
    await panel(page).locator('.add-to-quest-tracker-btn[data-project-id="create-cozy-nooks"]').focus();
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#restoration$/);
    await expect(page.locator('.toast').filter({ hasText: 'You need 5 more Dusty Blueprints' })).toBeVisible();
});

test.describe('Restoration on the phone', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'phone'));

    test('More → Restoration shows the section inside the sheet', async ({ page }) => {
        await page.goto(`${SHEET}#today`);
        await bottomBar(page).getByRole('button', { name: 'More' }).click();
        await page.getByRole('dialog', { name: 'More' }).getByRole('link', { name: 'Restoration' }).click();
        await expect(page).toHaveURL(/character-sheet\.html#restoration$/);
        await expect(panel(page)).toBeVisible();
        await expect(part(page, 'panel').locator('[data-go-wing]')).toHaveCount(6);
        await expect(bottomBar(page)).toBeVisible();
    });

    test('the old library.html URL lands on the section', async ({ page }) => {
        await page.goto('library.html');
        await expect(page).toHaveURL(/character-sheet\.html#restoration$/);
        await expect(panel(page)).toBeVisible();
    });

    test('starting a project switches to Quests with the quest active, and Back returns', async ({ page }) => {
        await seedBlueprints(page, 50);
        await page.goto(`${SHEET}#restoration`);
        // The phone header hides the blueprint count; the section shows it.
        const blueprints = panel(page).locator('[data-restoration="blueprints"]');
        await expect(blueprints).toBeVisible();
        await expect(blueprints).toHaveText('📜 50 Dusty Blueprints');
        await openWing(page, '6');
        await doorsButton(page).click();
        await expect(page).toHaveURL(/#quests$/);
        await expect(page.locator('[data-tab-panel="quests"]')).toBeVisible();
        await expect(page.locator('#active-assignments-container')).toContainText('Restore the Grand Entrance');

        await page.goBack();
        await expect(page).toHaveURL(/#restoration$/);
        await expect(panel(page)).toBeVisible();

        // Saved through the sheet: it survives a reload.
        await page.goto(`${SHEET}#quests`);
        await page.reload();
        await expect(page.locator('#active-assignments-container')).toContainText('Restore the Grand Entrance');
    });
});

test.describe('Restoration on desktop', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'chrome'));

    test('Today "Restoration ›" opens the section and the sidebar marks it current', async ({ page }) => {
        await page.goto(`${SHEET}#today`);
        await page.locator('#today-restoration .today-box__more').click();
        await expect(page).toHaveURL(/#restoration$/);
        await expect(panel(page)).toBeVisible();
        await expect(page.locator('.shell-sidebar a[data-nav-section="restoration"]')).toHaveAttribute('aria-current', 'page');
    });

    test('each project says what finishing it unlocks', async ({ page }) => {
        await page.goto(`${SHEET}#restoration`);
        await openWing(page, '6');
        await expect(doorsCard(page).locator('.project-reward')).toHaveText('Reward: Unlock a display slot');
        await expect(panel(page).locator('.project-card[data-project-id="polish-grand-chandelier"] .project-reward'))
            .toHaveText('Reward: Unlock an adoption slot');
    });
});

/* ---- The map and its list ---- */

const DUNGEON = '♠ Dungeon Crawl';
const DUNGEON_WINGS = ['1', '2', '3', '4', '5'];
const DATA = path.join(__dirname, '../../assets/data');
const challenge = (roomNumber) => ({
    type: DUNGEON, roomNumber, isEncounter: false, prompt: dungeonRooms[roomNumber].challenge, month: '12', year: '2026'
});
const encounter = (roomNumber) => {
    const [{ name, defeat, befriend }] = dungeonRooms[roomNumber].encountersDetailed;
    return { ...challenge(roomNumber), isEncounter: true, encounterName: name, prompt: defeat || befriend };
};
const clear = (...rooms) => rooms.flatMap((n) => (dungeonRooms[n].encountersDetailed.length ? [challenge(n), encounter(n)] : [challenge(n)]));
const CLEARED = [...wings['2'].rooms, '5', '8'];
const RUINED = ['10'];
const lookText = (number) => (CLEARED.includes(number) ? 'In ruins, cleared' : RUINED.includes(number) ? 'In ruins' : 'Locked');
const projectsOf = (wingId) => Object.values(restorationProjects).filter((project) => project.wingId === wingId);

/** Wing 2 is open, with no project done; wing 1 has two of its four rooms cleared and a third with an active quest; the rest are locked. */
async function openMap(page, { blueprints = 100, hash = '#restoration', extra = {}, art: setUp = () => {} } = {}) {
    const art = await serveArt(page, 'library-map/v1');
    setUp(art);
    await seed(page, {
        blueprints,
        quests: RUINED.map(challenge),
        extra: { completedQuests: clear(...CLEARED), ...extra }
    });
    await page.goto(`${SHEET}${hash}`, { waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
    // A section slides into place when it opens (tabs.css): nothing may be measured before that ends.
    await panel(page).evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
    return art;
}

const frame = (page) => part(page, 'map');
const mapRoom = (page, number) => frame(page).locator(`[data-map-room="${number}"]`);
const mapButtons = (page) => frame(page).locator('svg [role="button"]');
const pickedRooms = (page) => frame(page).locator('.library-map__room.is-picked').evaluateAll((els) => els.map(({ dataset }) => dataset.mapRoom));
const mapTop = (page) => frame(page).evaluate((el) => el.getBoundingClientRect().top);
const mapIsStill = (page) => expect(frame(page)).not.toHaveClass(/is-moving/);

/** Scroll the page until the map's top is `top` px from the top of the screen. */
async function putMapAt(page, top) {
    await frame(page).evaluate((el, y) => window.scrollBy({ top: el.getBoundingClientRect().top - y, behavior: 'instant' }), top);
}

/** Where a room's middle is on the screen now. */
const middleOf = (page, number) => mapRoom(page, number).locator('.library-map__hit').evaluate((el) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return [left + width / 2, top + height / 2];
});
const roomUnder = (page, [x, y]) => page.evaluate(([px, py]) =>
    document.elementFromPoint(px, py)?.closest('[data-map-room]')?.dataset.mapRoom ?? null, [x, y]);

/** A finger on the phone, a mouse on a computer. */
async function pressAt(page, [x, y], testInfo) {
    if (testInfo.project.name === 'phone') await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
}

/** From wherever the section is to the whole library. */
async function goToWhole(page) {
    if (await part(page, 'whole').isVisible()) await part(page, 'whole').press('Enter');
    await expect(heading(page)).toHaveText('The library');
    await mapIsStill(page);
}

const overflows = (page) => page.evaluate((fn) => {
    // eslint-disable-next-line no-new-func
    const find = new Function(`return (${fn})`)();
    const width = document.documentElement.clientWidth;
    // The picture inside the frame is meant to be cut off by it.
    const found = find(document.querySelector('[data-tab-panel="restoration"]'), width).filter((text) => !text.includes('library-map'));
    return [...found, ...(document.documentElement.scrollWidth > width ? ['the page scrolls sideways'] : [])];
}, findOverflow.toString());

/** Everything that can be pressed around the map and is less than 44 px (with half a pixel for rounding). */
const smallControls = (page) => panel(page).evaluate((root) => [...root.querySelectorAll('button, a, [role="button"]')]
    .filter((el) => !el.closest('svg') && !el.matches('.library-map__skip') && el.checkVisibility({ checkVisibilityCSS: true }))
    .map((el) => [el.textContent.trim(), el.getBoundingClientRect()])
    .filter(([, { width, height }]) => Math.min(width, height) < 43.5)
    .map(([text, { width, height }]) => `${text} ${width}x${height}`));

const smallRooms = (page) => mapButtons(page).evaluateAll((els) => els
    .map((el) => [el.dataset.mapRoom, el.querySelector('.library-map__hit').getBoundingClientRect()])
    .filter(([, { width, height }]) => Math.min(width, height) < 43.5)
    .map(([number, { width, height }]) => `room ${number} ${width}x${height}`));

test.describe('The map and its list', () => {
    test('every room can be reached by the list and in the picture, and shows its own name, wing and look', async ({ page }, testInfo) => {
        test.setTimeout(90_000);
        await openMap(page);
        const expectRoom = async (number, wingId) => {
            await expect(heading(page)).toHaveText(dungeonRooms[number].name);
            await expect(part(page, 'panel')).toContainText(wings[wingId].name);
            await expect(part(page, 'panel').locator('.library-panel__state')).toContainText(lookText(number).replace(', cleared', '. The room is cleared.'));
            expect(await pickedRooms(page)).toEqual([number]);
        };
        for (const wingId of DUNGEON_WINGS) {
            await goToWhole(page);
            await wingRow(page, wingId).press('Enter');
            for (const number of wings[wingId].rooms) {
                await expect(heading(page)).toHaveText(wings[wingId].name);
                await expect(roomRow(page, number)).toContainText(lookText(number));
                await roomRow(page, number).press('Enter');
                await expectRoom(number, wingId);
                await page.keyboard.press('Escape');
            }
        }

        const isPhone = testInfo.project.name === 'phone';
        await goToWhole(page);
        await putMapAt(page, 120);
        for (const wingId of DUNGEON_WINGS) {
            if (isPhone) {
                await goToWhole(page);
                await putMapAt(page, 120);
                await waitUntilClicksWork(page);
                await pressAt(page, await middleOf(page, wings[wingId].rooms[0]), testInfo);
                await expect(heading(page)).toHaveText(wings[wingId].name);
                await mapIsStill(page);
                await waitUntilClicksWork(page);
            }
            for (const number of wings[wingId].rooms) {
                await waitUntilClicksWork(page);
                await pressAt(page, await middleOf(page, number), testInfo);
                await expectRoom(number, wingId);
                await expect(part(page, 'live')).toHaveText(new RegExp(`^${dungeonRooms[number].name}, ${wings[wingId].name}, ${lookText(number).toLowerCase()}\\. \\d of \\d rooms cleared\\.$`));
            }
        }
    });

    test('a locked wing shows its rooms and nothing about its projects', async ({ page }) => {
        await openMap(page);
        const expectNoProjects = async () => {
            const html = await panel(page).evaluate((el) => `${el.innerHTML} ${el.textContent}`);
            for (const { id, name, description, completionPrompt } of projectsOf('1')) {
                for (const secret of [id, name, description, completionPrompt]) expect(html).not.toContain(secret);
            }
        };
        await expectNoProjects();
        await wingRow(page, '1').click();
        await expect(heading(page)).toHaveText(wings['1'].name);
        await expect(part(page, 'panel')).toContainText('2 of 4 rooms cleared');
        await expect(part(page, 'panel')).toContainText('0 of 3 projects restored');
        await expectNoProjects();
        for (const number of wings['1'].rooms) {
            await roomRow(page, number).press('Enter');
            await expectNoProjects();
            await page.keyboard.press('Escape');
        }
    });

    test('a project of an open wing: started, in progress, still so after a reload', async ({ page }) => {
        await openMap(page);
        const [{ id, name }] = projectsOf('2');
        await openWing(page, '2');
        await panel(page).locator(`button[data-project-id="${id}"]`).click();
        await expect(page).toHaveURL(/#quests$/);
        await expect(page.locator('#active-assignments-container')).toContainText(name);
        await page.goBack();
        const card = panel(page).locator(`.project-card[data-project-id="${id}"]`);
        await expect(card).toContainText('In progress'); // the place outlived the visit
        await page.reload();
        await expect(heading(page)).toHaveText('The library');
        await openWing(page, '2');
        await expect(card).toContainText('In progress');
        await card.getByRole('link', { name: 'See it in Quests' }).click();
        await expect(page).toHaveURL(/#quests$/);
    });

    test("a room drawn from the deck loses its lock; its finished quests clear it, and it stays in ruins", async ({ page }) => {
        test.setTimeout(90_000);
        const book = (id, title) => ({
            id, title, author: 'A. Writer', cover: null, pageCount: 320, status: 'reading', type: 'physical', tags: [],
            dateAdded: '2026-12-01T00:00:00.000Z', dateCompleted: null, links: { questIds: [], curriculumPromptIds: [] }
        });
        await openMap(page, { extra: { books: { b1: book('b1', 'The Star Garden'), b2: book('b2', 'The Moon Garden') } } });
        const lock = mapRoom(page, '1').locator('.library-map__lock');
        await expect(lock).toHaveCount(1);
        const section = (id) => page.evaluate((hash) => { window.location.hash = hash; }, id);

        await section('quests');
        await page.evaluate(() => { Math.random = () => 0; }); // the first room and encounter in the deck
        await page.locator('#room-deck-container').click();
        await page.locator('#encounter-deck-container').click();
        await page.locator('#add-selected-cards-btn').click();
        const cards = page.locator('#active-assignments-container .quest-card').filter({ hasText: /Read in a quiet space without music|Roll a d10 and read a book from that hundred/ });
        await expect(cards).toHaveCount(2);
        await section('restoration');
        await expect(lock).toHaveCount(0);
        await expect(mapRoom(page, '1')).toHaveAttribute('class', /^library-map__room( library-map__room--open)?$/); // on a phone it opens in its wing

        await section('quests');
        for (const [left, title] of [[1, 'The Star Garden'], [0, 'The Moon Garden']]) {
            await waitUntilClicksWork(page);
            const card = cards.first();
            await card.locator('.edit-quest-btn').click();
            const drawer = page.locator('#quest-edit-drawer');
            await drawer.locator('.book-selector-trigger').click();
            await drawer.locator('.book-selector-option').filter({ hasText: title }).click();
            await drawer.getByRole('button', { name: 'Save Changes' }).click();
            await expect(drawer).toBeHidden();
            await card.locator('.finish-quest-btn').click();
            await page.locator('#finished-sheet').getByRole('button', { name: 'Complete' }).click();
            await page.getByRole('button', { name: 'Close reward breakdown' }).click();
            await expect(cards).toHaveCount(left);
        }
        await section('restoration');
        await expect(wingRow(page, '5')).toContainText('1 of 5 rooms cleared');
        await waitUntilClicksWork(page);
        await openWing(page, '5');
        await expect(roomRow(page, '1')).toContainText('In ruins, cleared');
        await roomRow(page, '1').click();
        await expect(part(page, 'panel').locator('.library-panel__state')).toHaveText(
            'In ruins. The room is cleared. Finish its restoration projects below to restore it.'
        );
        await expect(frame(page).locator('img[src*="room-1-"].on')).toHaveCount(0); // the base shows it in ruins
    });

    test('cleared rooms are in ruins until their projects are done, then restored', async ({ page }) => {
        const finished = clear(...wings['2'].rooms, ...wings['5'].rooms);
        const steps = ['seal-cursed-vault', 'declutter-cursed-tome', 'repair-cursed-tome'];
        const gallery = projectsOf('2').map(({ id }) => id);
        const restored = () => frame(page).locator('img.on[src*="/room-"][src$="-restored.webp"]')
            .evaluateAll((imgs) => imgs.map((img) => img.src.match(/room-(\d+)/)[1]).sort((a, b) => a - b));
        await openMap(page, { extra: { completedQuests: finished } }); // a save from before this rule
        await expect(wingRow(page, '2')).toContainText('Open');
        await page.waitForTimeout(700);
        expect(await restored()).toEqual([]);

        const reopen = async (projects) => {
            await page.evaluate((ids) => localStorage.setItem('completedRestorationProjects', JSON.stringify(ids)), projects);
            await page.reload({ waitUntil: 'domcontentloaded' });
            await waitForAppReady(page);
        };
        await reopen([...gallery.slice(1), steps[0]]);
        await page.waitForTimeout(700);
        expect(await restored()).toEqual([]);
        await reopen([...gallery, ...steps]);
        await expect.poll(restored).toEqual(['3', '4', '14', '15', '16']);
    });

    test('without any picture: a wing, a room and a project', async ({ page }, testInfo) => {
        await openMap(page, { art: (art) => { art.fail = true; } });
        await expect(frame(page)).toHaveClass(/library-map--no-art/);
        await putMapAt(page, 120);
        await pressAt(page, await middleOf(page, '14'), testInfo);
        if (testInfo.project.name === 'phone') {
            await expect(heading(page)).toHaveText(wings['2'].name);
            await mapIsStill(page);
            await waitUntilClicksWork(page);
            await pressAt(page, await middleOf(page, '14'), testInfo);
        }
        await expect(heading(page)).toHaveText(dungeonRooms['14'].name);
        if (testInfo.project.name === 'chrome') {
            await expect(part(page, 'panel').locator('img')).toBeHidden();
            expect((await part(page, 'panel').locator('.library-panel__picture').boundingBox()).height).toBe(260);
        }
        await waitUntilClicksWork(page);
        await part(page, 'panel').getByRole('button', { name: "See this wing's restoration projects" }).click();
        await waitUntilClicksWork(page);
        await panel(page).locator(`button[data-project-id="${projectsOf('2')[0].id}"]`).click();
        await expect(page).toHaveURL(/#quests$/);
    });

    test('nothing is requested on Today, and never a dungeon card or the old map', async ({ page }) => {
        const asked = [];
        const art = await openMap(page, { hash: '#today' });
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        expect(art.urls).toEqual([]);
        page.on('request', (request) => asked.push(request.url()));
        await page.evaluate(() => { window.location.hash = 'restoration'; });
        await expect.poll(() => art.urls.length).toBeGreaterThan(20);
        await wingRow(page, '2').press('Enter');
        await roomRow(page, '14').press('Enter');
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await expect(heading(page)).toHaveText(dungeonRooms['14'].name);
        expect(asked.filter((url) => /\/dungeons\/|library-renovation/.test(url))).toEqual([]);
        expect(new Set(art.urls).size).toBe(art.urls.length); // each once
    });

    test('a window that is resized keeps the room', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'chrome');
        await page.setViewportSize({ width: 390, height: 800 });
        await openMap(page);
        await wingRow(page, '2').press('Enter');
        await roomRow(page, '14').press('Enter');
        const expectPlace = async (buttons) => {
            await expect(mapButtons(page)).toHaveCount(buttons);
            await expect(heading(page)).toHaveText(dungeonRooms['14'].name);
            expect(await pickedRooms(page)).toEqual(['14']);
            expect(await frame(page).evaluate((el) => el.classList.contains('is-moving'))).toBe(false);
        };
        await mapIsStill(page);
        await expectPlace(4);
        await expect(part(page, 'panel').locator('img')).toHaveCount(0);
        await page.setViewportSize({ width: 1280, height: 800 });
        await expectPlace(22);
        await expect(part(page, 'panel').locator('img')).toHaveCount(1);
        await page.setViewportSize({ width: 390, height: 800 });
        await expectPlace(4);
        await expect(part(page, 'panel').locator('img')).toHaveCount(0);
    });

    test('saving the sheet with a room picked stores nothing new', async ({ page }) => {
        await openMap(page);
        const submit = async () => {
            await page.evaluate(() => {
                localStorage.removeItem('characterSheet');
                // Not requestSubmit(): empty required fields of other sections would stop it.
                document.getElementById('character-sheet').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
            });
            await expect.poll(() => page.evaluate(() => localStorage.getItem('characterSheet'))).not.toBeNull();
            return page.evaluate(() => ({
                fields: Object.keys(JSON.parse(localStorage.getItem('characterSheet'))).sort(),
                keys: Object.keys(localStorage).sort(),
                version: localStorage.getItem('tomeOfSecrets_schemaVersion')
            }));
        };
        await submit();
        const before = await submit();
        await wingRow(page, '2').press('Enter');
        await roomRow(page, '14').press('Enter');
        const after = await submit();
        expect(after).toEqual(before);
        expect(after.version).toBe('26');
    });
});

test.describe('The map under a finger', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'phone'));

    for (const reducedMotion of ['no-preference', 'reduce']) {
        test(`a double tap on a wing zooms and picks no room (reduced motion: ${reducedMotion})`, async ({ page }) => {
            await page.emulateMedia({ reducedMotion });
            await openMap(page);
            await putMapAt(page, 120);
            const spot = await middleOf(page, '7');
            await page.touchscreen.tap(...spot);
            await page.waitForTimeout(100);
            await page.touchscreen.tap(...spot);
            await expect(heading(page)).toHaveText(wings['5'].name);
            await mapIsStill(page);
            expect(await roomUnder(page, spot)).not.toBeNull(); // a room is there now
            await waitUntilClicksWork(page);
            await expect(heading(page)).toHaveText(wings['5'].name);
            expect(await pickedRooms(page)).toEqual([]);

            await page.touchscreen.tap(...await middleOf(page, '7'));
            await expect(heading(page)).toHaveText(dungeonRooms['7'].name);
            expect(await pickedRooms(page)).toEqual(['7']);
        });
    }

    test('a double tap on a row is one step, whatever comes under the finger', async ({ page }) => {
        await openMap(page);
        let presses = 0;
        for (const wingId of ['6', '1', '2', '3', '4', '5']) {
            await goToWhole(page);
            await waitUntilClicksWork(page);
            const row = wingRow(page, wingId);
            await row.scrollIntoViewIfNeeded();
            const { x, y, width, height } = await row.boundingBox();
            const spot = [x + width / 2, y + height / 2];
            await page.touchscreen.tap(...spot);
            presses += await page.evaluate(([px, py]) => Number(Boolean(document.elementFromPoint(px, py)?.closest('.library-panel :is(button, a)'))), spot);
            await page.waitForTimeout(100);
            await page.touchscreen.tap(...spot);
            await waitUntilClicksWork(page);
            await expect(heading(page)).toHaveText(wings[wingId].name);
            await expect(page).toHaveURL(/#restoration$/);
        }
        expect(presses).toBeGreaterThan(0); // or the test proves nothing
    });

    test('a double tap on a room row is one step, with a button under the second tap', async ({ page }) => {
        await openMap(page);
        await openWing(page, '2');
        // Once by keyboard, to learn where the room's button comes to lie when the heading is out of view.
        const row = roomRow(page, '14');
        const button = part(page, 'panel').locator('.library-panel__to-wing');
        const putRowAt = (middle) => row.evaluate((el, y) => {
            const { top, height } = el.getBoundingClientRect();
            window.scrollBy({ top: top + height / 2 - y, behavior: 'instant' });
        }, middle);
        await putRowAt(200);
        await row.press('Enter');
        const { x, y, width, height } = await button.boundingBox();
        const spot = [x + width / 2, y + height / 2];
        await page.keyboard.press('Escape');
        await waitUntilClicksWork(page);

        await putRowAt(spot[1]);
        await page.touchscreen.tap(...spot);
        await expect(heading(page)).toHaveText(dungeonRooms['14'].name);
        expect(await button.evaluate((el, [px, py]) => el.contains(document.elementFromPoint(px, py)), spot)).toBe(true); // or it proves nothing
        await page.touchscreen.tap(...spot);
        await waitUntilClicksWork(page);
        await expect(heading(page)).toHaveText(dungeonRooms['14'].name);
        // The button works, once the pause is over.
        await page.touchscreen.tap(...spot);
        await expect(heading(page)).toHaveText(wings['2'].name);
    });

    test('Escape in the More sheet closes only the sheet', async ({ page }) => {
        await openMap(page);
        await wingRow(page, '2').press('Enter');
        await roomRow(page, '14').press('Enter');
        await waitUntilClicksWork(page);
        const sheet = page.getByRole('dialog', { name: 'More' });
        await bottomBar(page).getByRole('button', { name: 'More' }).click();
        await expect(sheet).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(sheet).toBeHidden();
        await expect(heading(page)).toHaveText(dungeonRooms['14'].name);
        expect(await pickedRooms(page)).toEqual(['14']);
    });

    test('Whole library, tapped twice, is one step and does not scroll', async ({ page }) => {
        await openMap(page);
        await wingRow(page, '2').press('Enter');
        await putMapAt(page, 120);
        await waitUntilClicksWork(page);
        const box = await part(page, 'whole').boundingBox();
        const spot = [box.x + box.width / 2, box.y + box.height / 2];
        const before = await mapTop(page);
        await page.touchscreen.tap(...spot);
        await page.touchscreen.tap(...spot);
        await expect(heading(page)).toHaveText('The library');
        await expect(wingRow(page, '2')).toBeFocused();
        expect(Math.abs(await mapTop(page) - before)).toBeLessThanOrEqual(0.5);
    });

    for (const height of [844, 650]) {
        test(`390 x ${height}: from a long text to a short one, the map holds still and the tapped room is picked`, async ({ page }) => {
            await page.setViewportSize({ width: 390, height });
            await openMap(page);
            await wingRow(page, '6').press('Enter');
            await putMapAt(page, -20);
            // The whole map again, with the bar scrolled away: Escape scrolls to the row, so back up.
            await page.keyboard.press('Escape');
            await mapIsStill(page);
            await putMapAt(page, -20); // as far down as the rooms can still be tapped below the header
            await waitUntilClicksWork(page);
            const top = await mapTop(page);
            expect(Math.abs(top + 20)).toBeLessThanOrEqual(1); // or a short page has no need to pull it down
            await page.touchscreen.tap(...await middleOf(page, '9'));
            await expect(heading(page)).toHaveText(wings['4'].name);
            await mapIsStill(page);
            await waitUntilClicksWork(page);
            expect(Math.abs(await mapTop(page) - top)).toBeLessThanOrEqual(0.5);
            const spot = await middleOf(page, '21');
            await page.touchscreen.tap(...spot);
            await page.touchscreen.tap(...spot);
            await waitUntilClicksWork(page);
            await expect(heading(page)).toHaveText(dungeonRooms['21'].name);
            expect(await pickedRooms(page)).toEqual(['21']);
            expect(Math.abs(await mapTop(page) - top)).toBeLessThanOrEqual(0.5);
            // At once, with no pause: rooms can be tried quickly.
            await page.touchscreen.tap(...await middleOf(page, '20'));
            await expect(heading(page)).toHaveText(dungeonRooms['20'].name);
        });
    }

    test("390 x 650: a picked room's name and state are above the bottom bar", async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 650 });
        await openMap(page);
        await wingRow(page, '2').press('Enter');
        const header = await page.locator('.site-header').evaluate((el) => el.getBoundingClientRect().bottom);
        await putMapAt(page, header);
        await waitUntilClicksWork(page);
        await mapIsStill(page);
        await page.touchscreen.tap(...await middleOf(page, '14'));
        await expect(heading(page)).toHaveText(dungeonRooms['14'].name);
        const lines = await panel(page).evaluate((root) => {
            const state = root.querySelector('.library-panel__state');
            return {
                name: root.querySelector('[data-library="heading"]').getBoundingClientRect().bottom,
                state: state.getBoundingClientRect().top + parseFloat(getComputedStyle(state).lineHeight),
                bar: document.querySelector('nav.bottom-bar').getBoundingClientRect().top
            };
        });
        expect(lines.name).toBeLessThan(lines.bar);
        expect(lines.state).toBeLessThan(lines.bar);
    });

    test('the title and the way into the room share one row, and the counts take one line', async ({ page }) => {
        await openMap(page);
        for (const width of [320, 360, 390]) {
            await page.setViewportSize({ width, height: 740 });
            const { title, link, counts } = await panel(page).evaluate((section) => {
                const lines = (el) => {
                    const range = document.createRange();
                    range.selectNodeContents(el);
                    return Math.round(range.getBoundingClientRect().height / parseFloat(getComputedStyle(el).fontSize) / 1.4);
                };
                const boxOf = (el) => {
                    const { left, right, top, bottom, height } = el.getBoundingClientRect();
                    return { left, right, middle: (top + bottom) / 2, height, lines: lines(el) };
                };
                return {
                    title: boxOf(section.querySelector('.library-header h2')),
                    link: boxOf(section.querySelector('.library-header a')),
                    counts: boxOf(section.querySelector('.progress-text')),
                };
            });
            expect(title.lines, `title at ${width}`).toBe(1);
            expect(Math.abs(title.middle - link.middle), `row at ${width}`).toBeLessThan(2);
            expect(title.right, `gap at ${width}`).toBeLessThanOrEqual(link.left);
            expect(link.right, `link at ${width}`).toBeLessThanOrEqual(width);
            expect(link.height, `link at ${width}`).toBeGreaterThanOrEqual(44);
            expect(counts.lines, `counts at ${width}`).toBe(1);
        }
    });

    test('320 x 568: the map from edge to edge, nothing too wide, everything at least 44 px', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await openMap(page);
        const { x, width } = await frame(page).boundingBox();
        expect([Math.round(x), Math.round(width)]).toEqual([0, 320]);
        const check = async (where) => {
            expect(await overflows(page), where).toEqual([]);
            expect(await smallControls(page), where).toEqual([]);
            const bar = await part(page, 'bar').boundingBox();
            expect(bar.height, where).toBeCloseTo(44, 1);
            expect((await part(page, 'bar-text').boundingBox()).height, where).toBeLessThan(30); // one line
        };
        await check('the library');
        // The first hint is short enough to be read whole.
        expect(await part(page, 'bar-text').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
        for (const wingId of ['6', ...DUNGEON_WINGS]) {
            await goToWhole(page);
            await wingRow(page, wingId).press('Enter');
            await mapIsStill(page);
            await check(`wing ${wingId}`);
            if (wingId === '6') continue;
            expect(await smallRooms(page)).toEqual([]);
            await roomRow(page, wings[wingId].rooms[0]).press('Enter');
            await check(`a room of wing ${wingId}`);
        }
    });
});

test.describe('The map on a computer', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'chrome'));

    for (const width of [1280, 1200, 1024, 820]) {
        test(`${width} px wide: the panel is below the map, and nothing is too wide`, async ({ page }) => {
            await page.setViewportSize({ width, height: 800 });
            await openMap(page);
            const expectBelow = async () => {
                const [map, list] = [await frame(page).boundingBox(), await part(page, 'panel').boundingBox()];
                expect(list.y).toBeGreaterThanOrEqual(map.y + map.height);
                expect(list.y - map.y - map.height).toBeLessThan(20);
            };
            await expectBelow();
            expect(await overflows(page)).toEqual([]);
            expect(await smallControls(page)).toEqual([]);
            for (const wingId of ['6', '1', '2']) {
                await goToWhole(page);
                await wingRow(page, wingId).press('Enter');
                expect(await overflows(page), wingId).toEqual([]);
                expect(await smallControls(page), wingId).toEqual([]);
            }
            await roomRow(page, '14').press('Enter');
            await expectBelow();
            expect(await overflows(page)).toEqual([]);
            await expect(mapButtons(page)).toHaveCount(22); // it does not zoom
        });
    }

    test('1200 x 800: the size rule starts here, with the whole map in view', async ({ page }) => {
        await page.setViewportSize({ width: 1200, height: 800 });
        await openMap(page);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        const map = await frame(page).boundingBox();
        expect(map.y + map.height).toBeLessThanOrEqual(800);
    });

    test('1280 x 600: in a low window the map is still at least 600 px wide', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 600 });
        await openMap(page);
        expect((await frame(page).boundingBox()).width).toBeGreaterThanOrEqual(600);
    });

    // The last number is how wide the map was with the panel beside it: it may never be that small again.
    for (const [width, height, before] of [[1280, 800, 518], [1440, 900, 614], [1920, 1080, 662], [2560, 1440, 662]]) {
        test(`${width} x ${height}: the whole map and the panel's heading are in view, and stay there`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await openMap(page);
            const map = await frame(page).boundingBox();
            expect(map.width).toBeGreaterThan(before * 1.2);
            expect(map.width / map.height).toBeCloseTo(4 / 3, 2);
            const expectInView = async () => {
                expect(await page.evaluate(() => window.scrollY)).toBe(0);
                expect(await frame(page).boundingBox()).toEqual(map);
                const { y, height: tall } = await heading(page).boundingBox();
                expect(y).toBeGreaterThan(map.y + map.height);
                expect(y + tall).toBeLessThanOrEqual(height);
            };
            await expectInView();
            // A room with a short text, one of a locked wing, a wing with projects, and back.
            for (const number of ['14', '1']) {
                await page.mouse.click(...await middleOf(page, number));
                await expect(heading(page)).toHaveText(dungeonRooms[number].name);
                await expectInView();
            }
            await part(page, 'whole').click();
            await expect(heading(page)).toHaveText('The library');
            await waitUntilClicksWork(page);
            await page.evaluate(() => window.scrollTo(0, 0)); // the row that has focus now may be below the window
            await expectInView();
            await page.evaluate(() => document.querySelector('[data-library="panel"] [data-go-wing="6"]').click());
            await expect(heading(page)).toHaveText(wings['6'].name);
            await expectInView();
        });

        test(`${width} x ${height}: a room clicked from the Heart's long view leaves the map where it was`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await openMap(page);
            // The last: so far down that only the lowest rooms show below the site header.
            const lowest = 80 - ((await middleOf(page, '12'))[1] - await mapTop(page));
            for (const [top, number] of [[60, '14'], [0, '14'], [lowest, '12']]) {
                await wingRow(page, '6').press('Enter');
                await waitUntilClicksWork(page);
                await putMapAt(page, top);
                const before = await mapTop(page);
                expect(Math.abs(before - top)).toBeLessThanOrEqual(1);
                await page.mouse.click(...await middleOf(page, number));
                await expect(heading(page)).toHaveText(dungeonRooms[number].name);
                expect(Math.abs(await mapTop(page) - before)).toBeLessThanOrEqual(0.5);
                await goToWhole(page);
            }
        });
    }

    test('a window made narrow with a room focused in the map keeps focus in the section', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await openMap(page);
        const focused = page.locator(':focus');
        await frame(page).locator('[data-map-room="14"]').focus();
        await expect(focused).toHaveAttribute('data-map-room', '14');
        await page.setViewportSize({ width: 600, height: 800 });
        await expect(mapButtons(page)).toHaveCount(6); // now a press picks a wing
        await expect(heading(page)).toBeFocused();

        // A room that is still a button keeps focus itself.
        await page.setViewportSize({ width: 1280, height: 800 });
        await expect(mapButtons(page)).toHaveCount(22); // the map has been drawn again: rooms are buttons
        await frame(page).locator('[data-map-room="14"]').press('Enter');
        await page.setViewportSize({ width: 600, height: 800 });
        await expect(mapButtons(page)).toHaveCount(4);
        await expect(focused).toHaveAttribute('data-map-room', '14');
    });

    test('a window made narrow takes focus from nothing outside the map', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await openMap(page);
        /** Across the width where the map starts to zoom, and back. The map is drawn again both times. */
        const resize = async () => {
            await page.setViewportSize({ width: 600, height: 800 });
            await expect(mapButtons(page)).toHaveCount(6);
        };
        const widen = async () => {
            await page.setViewportSize({ width: 1280, height: 800 });
            await expect(mapButtons(page)).toHaveCount(22);
        };
        await page.evaluate(() => document.activeElement?.blur());
        await resize();
        await expect(page.locator(':focus')).toHaveCount(0); // nothing had it, nothing gets it

        await widen();
        await wingRow(page, '4').focus();
        await resize();
        await expect(wingRow(page, '4')).toBeFocused();

        // From a room in the map to a field in another section: the map is no longer drawn there.
        await widen();
        await frame(page).locator('[data-map-room="14"]').focus();
        await page.evaluate(() => { location.hash = '#character'; });
        const field = page.locator('#keeperName');
        await field.focus();
        await page.setViewportSize({ width: 600, height: 800 });
        await expect(bottomBar(page)).toBeVisible();
        await expect(field).toBeFocused();
        await page.keyboard.type('Ada');
        await expect(field).toHaveValue(/Ada/);
    });

    test('a room picked while the page gets shorter: a second click picks no other room', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 700 });
        await openMap(page);
        // The panel's minimum height keeps the page long enough. Without it, and with a short text, it is not.
        await page.addStyleTag({ content: '.library-panel { min-height: 0 !important; } .library-panel__picture { display: none; }' });
        await wingRow(page, '6').press('Enter'); // five projects: far longer than the map
        await waitUntilClicksWork(page);
        // So far down that only the lowest rooms show below the site header: farther than the page
        // can stay once the panel is short.
        const { height } = await frame(page).boundingBox();
        await putMapAt(page, 107 - height);
        const before = await mapTop(page);
        const spot = await middleOf(page, '12');
        await page.mouse.dblclick(...spot);
        await expect(heading(page)).toHaveText(dungeonRooms['12'].name);
        expect(Math.abs(await mapTop(page) - before)).toBeGreaterThan(20); // it did move,
        const under = await roomUnder(page, spot);
        expect(under).not.toBeNull(); // and another room is there, or the test proves nothing
        expect(under).not.toBe('12');
        expect(await pickedRooms(page)).toEqual(['12']);
        await expect(page).toHaveURL(/#restoration$/);
    });

    test('by keyboard: each step has one visible, focused element', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 720 });
        await openMap(page);
        const expectFocus = async (locator) => {
            await expect(locator).toBeFocused();
            const { top, bottom, header, screen, outline } = await locator.evaluate((el) => ({
                top: el.getBoundingClientRect().top,
                bottom: el.getBoundingClientRect().bottom,
                header: document.querySelector('.site-header').getBoundingClientRect().bottom,
                screen: window.innerHeight,
                outline: getComputedStyle(el).outlineStyle
            }));
            expect(top).toBeGreaterThanOrEqual(header);
            expect(bottom).toBeLessThanOrEqual(screen);
            expect(outline).toBe('solid');
        };
        await panel(page).locator('.library-header a').focus();
        await page.keyboard.press('Tab');
        await expect(frame(page).getByRole('button', { name: 'Skip the map' })).toBeFocused();
        await page.keyboard.press('Enter');
        await expectFocus(heading(page));
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        await expectFocus(wingRow(page, '1'));
        await page.keyboard.down('Enter');
        await page.keyboard.down('Enter'); // held
        await page.keyboard.up('Enter');
        await expect(heading(page)).toHaveText(wings['1'].name);
        await expectFocus(heading(page));
        await page.keyboard.press('Tab');
        await expectFocus(roomRow(page, '5'));
        await page.keyboard.press('Space');
        await expect(heading(page)).toHaveText(dungeonRooms['5'].name);
        await expectFocus(heading(page));
        await page.keyboard.press('Escape');
        await expectFocus(roomRow(page, '5'));
        await page.keyboard.press('Escape');
        await expectFocus(wingRow(page, '1'));

        // In the picture, focus stays on the room.
        await mapRoom(page, '14').focus();
        await page.keyboard.press('Enter');
        await expect(heading(page)).toHaveText(dungeonRooms['14'].name);
        await expect(mapRoom(page, '14')).toBeFocused();
        await page.keyboard.press('Escape');
        await expectFocus(roomRow(page, '14'));
        await part(page, 'whole').focus();
        await page.keyboard.down('Enter');
        await page.keyboard.down('Enter');
        await page.keyboard.up('Enter');
        await expect(heading(page)).toHaveText('The library');
        await expectFocus(wingRow(page, '2'));
    });

    test('the text of a room with a picture holds still when the picture comes late or never', async ({ page }) => {
        let release;
        await openMap(page, {
            extra: { completedRestorationProjects: projectsOf('2').map(({ id }) => id) },
            art: (art) => { release = art.hold('room-14-restored'); }
        });
        await wingRow(page, '2').press('Enter');
        await roomRow(page, '14').press('Enter');
        const state = part(page, 'panel').locator('.library-panel__state');
        const before = await state.boundingBox();
        release();
        await expect.poll(() => part(page, 'panel').locator('img').evaluate((img) => img.naturalWidth)).toBe(1);
        expect(await state.boundingBox()).toEqual(before);
    });
});

test.describe('The map on a touch tablet', () => {
    test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'chrome'));

    test('820 px wide: it zooms, and every room of a zoomed wing is at least 44 px', async ({ page }) => {
        await openMap(page);
        await expect(mapButtons(page)).toHaveCount(6);
        await putMapAt(page, 120);
        await page.touchscreen.tap(...await middleOf(page, '14'));
        await expect(heading(page)).toHaveText(wings['2'].name);
        for (const wingId of DUNGEON_WINGS) {
            await goToWhole(page);
            await wingRow(page, wingId).press('Enter');
            await mapIsStill(page);
            await expect(mapButtons(page)).toHaveCount(wings[wingId].rooms.length);
            expect(await smallRooms(page)).toEqual([]);
            expect(await overflows(page)).toEqual([]);
        }
    });
});

test.describe('The hallways change with their wings', () => {
    const libraryMap = require('../../assets/data/libraryMap.json');
    const HALLS = ['hall-north', 'hall-east', 'hall-west', 'hall-south-west', 'hall-south-east', 'hall-entrance']; // as they are stacked
    const HEART_PROJECTS = projectsOf('6').map(({ id }) => id);
    const EVERY_ROOM = Object.keys(dungeonRooms);
    /** A room without a picture to enter: a press picks it. Not 7, 11 or 12, which are built next. */
    const BUILT = fs.readdirSync(DATA).filter((name) => name.endsWith('Room.json')).map((name) => require(path.join(DATA, name)).key);
    const NOT_BUILT = EVERY_ROOM.find((number) => !['7', '11', '12', ...BUILT].includes(number));
    const isItsWing = (id) => wings[id].rooms.includes(NOT_BUILT);
    /** openMap()'s options for a save with only these quests and repairs. */
    const save = ({ active = [], finished = [], repaired = [], shown = repaired } = {}) => ({
        extra: {
            activeAssignments: active,
            completedQuests: finished,
            completedRestorationProjects: repaired,
            roomDecor: { theme: 'dark', shownRepairs: shown }
        }
    });

    /** The hallway pictures that can be seen, the lowest in the stack first. */
    const hallsShown = (page) => frame(page).locator('img.on[src*="/hall-"]').evaluateAll((imgs) => imgs.map((img) => {
        const { filter } = getComputedStyle(img);
        const name = img.getAttribute('src').match(/(hall-.*)\.webp$/)[1];
        return filter === 'none' ? name : `${name}, ${filter === 'grayscale(1) brightness(0.5)' ? 'gray' : filter}`;
    }));
    const expectHalls = (page, looks) => expect.poll(() => hallsShown(page)).toEqual(HALLS.map((hall) => `${hall}-${looks[hall]}`));
    /** Every hallway picture that was requested, in the order of the alphabet. */
    const hallsRequested = (art) => art.urls.map((url) => url.split('/').pop()).filter((name) => name.startsWith('hall-')).sort();
    const files = (...names) => names.map((name) => `${name}.webp`).sort();
    const ALL_RUINED = files(...HALLS.map((hall) => `${hall}-ruined`));
    const NEW_PLAYER = { ...Object.fromEntries(HALLS.map((hall) => [hall, 'ruined, gray'])), 'hall-entrance': 'ruined' };
    const goTo = (page, id) => page.evaluate((hash) => { window.location.hash = hash; }, id);

    test('an empty save: every hallway in ruins, gray but for the entrance, over the rooms and without locks', async ({ page }) => {
        const art = await openMap(page, save());
        await expectHalls(page, NEW_PLAYER);
        expect(hallsRequested(art)).toEqual(ALL_RUINED);
        await expect(frame(page).locator('.library-map__lock')).toHaveCount(EVERY_ROOM.length);
        const stack = await frame(page).locator('img').evaluateAll((imgs) => imgs.map((img) => img.getAttribute('src').match(/([a-z]+)-[^/]*$/)[1]));
        expect(stack).toEqual(['map', ...EVERY_ROOM.map(() => 'room'), ...HALLS.map(() => 'hall')]);
    });

    test('each hallway follows its own wing', async ({ page }) => {
        // Wing 2 is restored; wing 1 is begun.
        const art = await openMap(page, { extra: { completedRestorationProjects: projectsOf('2').map(({ id }) => id) } });
        await expectHalls(page, { ...NEW_PLAYER, 'hall-north': 'ruined', 'hall-east': 'restored' });
        expect(hallsRequested(art)).toEqual(files('hall-east-restored', ...HALLS.filter((hall) => hall !== 'hall-east').map((hall) => `${hall}-ruined`)));
    });

    test('a room of the Spire drawn from the deck: its hallway loses the gray and keeps its picture', async ({ page }) => {
        const art = await openMap(page, save());
        await expectHalls(page, NEW_PLAYER);
        await goTo(page, 'quests');
        await page.evaluate(() => { Math.random = () => 0.78; }); // the 17th of 21 rooms: number 17, not the first of its wing
        await page.locator('#room-deck-container').click();
        await page.locator('#add-selected-cards-btn').click();
        await expect(page.locator('#active-assignments-container')).toContainText(dungeonRooms['17'].challenge);
        await goTo(page, 'restoration');
        await expectHalls(page, { ...NEW_PLAYER, 'hall-west': 'ruined' });
        expect(hallsRequested(art)).toEqual(ALL_RUINED); // each still once
    });

    test("the Spire's last room is cleared: its hallway is restored if its projects are done, and only then", async ({ page }) => {
        const last = { // with its book already linked
            ...encounter('19'), id: 'q1', book: 'The Star Garden', bookId: 'b1', dateAdded: '2026-12-01T00:00:00.000Z',
            rewards: { xp: 0, dollars: 0, blueprints: 0, items: [] }, buffs: [], notes: '', status: 'active'
        };
        const art = await openMap(page, save({ active: [last], finished: [...clear('6', '17', '18'), challenge('19')] }));
        await expectHalls(page, { ...NEW_PLAYER, 'hall-west': 'ruined' });
        expect(hallsRequested(art)).toEqual(ALL_RUINED);

        await goTo(page, 'quests');
        await page.locator('#active-assignments-container .finish-quest-btn').click();
        await page.locator('#finished-sheet').getByRole('button', { name: 'Complete' }).click();
        await page.getByRole('button', { name: 'Close reward breakdown' }).click();
        await goTo(page, 'restoration');
        await expect(wingRow(page, '3')).toContainText('4 of 4 rooms cleared');
        await expectHalls(page, { ...NEW_PLAYER, 'hall-west': 'ruined' });
        expect(hallsRequested(art)).toEqual(ALL_RUINED);

        await page.evaluate((ids) => localStorage.setItem('completedRestorationProjects', JSON.stringify(ids)), projectsOf('3').map(({ id }) => id));
        art.urls.length = 0;
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForAppReady(page);
        await expectHalls(page, { ...NEW_PLAYER, 'hall-west': 'restored' });
        expect([...new Set(hallsRequested(art))]).toEqual(files('hall-west-restored', ...HALLS.filter((hall) => hall !== 'hall-west').map((hall) => `${hall}-ruined`)));
    });

    test('the entrance hall is restored once the Heart has shown its repairs, and not before', async ({ page }) => {
        await serveArt(page);
        const art = await openMap(page, save({ repaired: HEART_PROJECTS, shown: HEART_PROJECTS.slice(1) }));
        await expectHalls(page, NEW_PLAYER);
        expect(hallsRequested(art)).toEqual(ALL_RUINED);
        await goTo(page, 'heart');
        await page.locator('[data-tab-panel="heart"] [data-heart="skip"]').click();
        await expect(page.locator('[data-tab-panel="heart"] [data-heart="progress"]')).toHaveText('5 of 5 projects repaired');
        await goTo(page, 'restoration');
        await expectHalls(page, { ...NEW_PLAYER, 'hall-entrance': 'restored' });
        expect(hallsRequested(art)).toEqual(files(...HALLS.map((hall) => `${hall}-ruined`), 'hall-entrance-restored'));
    });

    /** The middle of a hallway on the screen; [x, y] are the map's own pixels. */
    const spotOn = (page, [x, y]) => frame(page).locator('svg').first().evaluate((svg, [mapX, mapY, [mapWidth, mapHeight]]) => {
        const { left, top, width, height } = svg.getBoundingClientRect();
        return [left + (mapX * width) / mapWidth, top + (mapY * height) / mapHeight];
    }, [x, y, libraryMap.size]);
    const middleOfHall = (hall) => [0, 1].map((axis) => {
        const values = libraryMap.halls[hall].outline.map((point) => point[axis]);
        return (Math.min(...values) + Math.max(...values)) / 2;
    });
    const whatShows = async (page) => ({
        url: page.url(),
        heading: await heading(page).textContent(),
        bar: await part(page, 'bar-text').textContent(),
        said: await part(page, 'live').textContent(),
        picked: await pickedRooms(page),
        map: await frame(page).evaluate((el) => `${el.className} ${el.querySelector('.library-map__stack').style.transform}`),
        top: await mapTop(page)
    });

    test('a finger on the hallway above the Heart stays in Restoration; on the Heart it enters', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'phone');
        await openMap(page, save());
        await putMapAt(page, 120);
        await page.evaluate(() => window.addEventListener('click', ({ target }) => { window.pressedOn = target.closest('[role="button"]')?.dataset; }, true));
        const before = await whatShows(page);
        await page.touchscreen.tap(...await spotOn(page, middleOfHall('hall-north')));
        await expect.poll(() => page.evaluate(() => window.pressedOn)).toHaveProperty('mapHeart'); // or it proves nothing
        // The browser gives the Heart focus, so the bar names it. Nothing else happens.
        expect(await whatShows(page)).toEqual({ ...before, bar: 'Heart of the Library, open to enter' });
        await page.touchscreen.tap(...await spotOn(page, libraryMap.heart.center));
        await expect(page).toHaveURL(/#heart$/);
    });

    for (const [look, options, looks] of [
        ['locked', save(), NEW_PLAYER],
        ['ruined', save({ active: DUNGEON_WINGS.map((id) => challenge(wings[id].rooms[0])) }), Object.fromEntries(HALLS.map((hall) => [hall, 'ruined']))],
        ['restored', save({ finished: clear(...EVERY_ROOM), repaired: Object.keys(restorationProjects) }), Object.fromEntries(HALLS.map((hall) => [hall, 'restored']))]
    ]) {
        test(`${look} hallways: a press on any of them does nothing`, async ({ page }, testInfo) => {
            await openMap(page, options);
            await expectHalls(page, looks);
            await page.evaluate(() => {
                window.pressedOn = [];
                window.addEventListener('click', ({ target }) => window.pressedOn.push(target.nodeName), true);
            });
            const expectNothing = async (hall, { at = middleOfHall(hall), press }) => {
                const before = await whatShows(page);
                await page.evaluate(() => { window.pressedOn = []; });
                await press(...await spotOn(page, at));
                // The press arrived, and on the picture: not on a room, and not beside the map.
                await expect.poll(() => page.evaluate(() => window.pressedOn), hall).toEqual(['svg']);
                expect(await whatShows(page), hall).toEqual(before);
            };
            await putMapAt(page, 120);
            // With the mouse on the phone too: there most hallways are under 16 px wide, and Chrome moves a
            // finger's tap to a button about 10 px away. Zoomed in, below, it is a finger.
            const press = (x, y) => page.mouse.click(x, y);
            for (const hall of HALLS) await expectNothing(hall, { press });
            await expectNothing('hall-west', { at: [665, 650], press }); // its middle is in the side hall; this is the ring
            await page.mouse.move(0, 0); // or the bar names what the mouse is over

            if (testInfo.project.name === 'phone') {
                // The wing of that room last: the press below is made there.
                for (const wingId of [...DUNGEON_WINGS.filter((id) => !isItsWing(id)), DUNGEON_WINGS.find(isItsWing)]) {
                    await goToWhole(page);
                    await wingRow(page, wingId).press('Enter');
                    await mapIsStill(page);
                    await putMapAt(page, 120);
                    await waitUntilClicksWork(page);
                    await expectNothing(HALLS.find((hall) => libraryMap.halls[hall].wing === wings[wingId].id), {
                        press: (x, y) => page.touchscreen.tap(x, y)
                    });
                }
            }
            // A room does take such a press.
            await pressAt(page, await middleOf(page, NOT_BUILT), testInfo);
            await expect(heading(page)).toHaveText(dungeonRooms[NOT_BUILT].name);
        });
    }
});

/* ---- A room's own steps, and the way into it ---- */

/** Room 4 with a picture to enter: the made-up test room stands in for it. */
test.describe('A room with steps', () => {
    const TOME = '4';
    const QUARTER = '5';
    const [VAULT, SWEEP, MEND] = ['seal-cursed-vault', 'declutter-cursed-tome', 'repair-cursed-tome'];
    const inside = (page) => page.locator(`[data-tab-panel="${testRoom.section}"]`);
    const enterLink = (page) => part(page, 'panel').locator('.heart-room__link--wing');
    const stepCard = (page, id) => part(page, 'panel').locator(`.project-card[data-project-id="${id}"]`);

    /** With room 4 drawn from the deck, its wing locked, and its details open. */
    async function openTome(page, { completed = [] } = {}) {
        await serveArt(page, 'test-room/v1');
        await serveArt(page);
        await addTestRoom(page, { key: TOME });
        await openMap(page, { extra: { activeAssignments: [challenge(TOME)], completedRestorationProjects: completed } });
        await openWing(page, QUARTER);
        await roomRow(page, TOME).click();
        await waitUntilClicksWork(page);
        await mapIsStill(page);
        await expectTome(page);
    }
    async function expectTome(page) {
        await expect(heading(page)).toHaveText(dungeonRooms[TOME].name);
        expect(await pickedRooms(page)).toEqual([TOME]);
    }

    test('enter, browser Back, enter again, the room\'s own way back: the same room is picked, and focus is not lost', async ({ page }) => {
        await openTome(page);
        await enterLink(page).click();
        await expect(page).toHaveURL(new RegExp(`#${testRoom.section}$`));
        await expect(inside(page)).toBeVisible();
        await expect(page.locator('#main')).toBeFocused();

        await page.goBack();
        await expect(page).toHaveURL(/#restoration$/);
        await expectTome(page);
        await expect(heading(page)).toBeFocused();

        await waitUntilClicksWork(page);
        await enterLink(page).press('Enter');
        await expect(inside(page)).toBeVisible();
        await waitUntilClicksWork(page);
        await inside(page).locator('a[data-nav-section="restoration"]').click();
        await expect(panel(page)).toBeVisible();
        await expectTome(page);
        await expect(page.locator('#main')).toBeFocused();
    });

    test('one press on the room in the picture enters it, and Back returns to it there', async ({ page }, testInfo) => {
        await openTome(page);
        for (let i = 0; i < 2; i += 1) {
            await putMapAt(page, 120);
            await page.waitForTimeout(600); // not waitUntilClicksWork(): after an entrance, each of its clicks prolongs the guard
            await pressAt(page, await middleOf(page, TOME), testInfo);
            await expect(inside(page)).toBeVisible();
            await expect(page.locator('#main')).toBeFocused();
            await page.goBack();
            await expectTome(page);
            await expect(mapRoom(page, TOME)).toBeFocused();
            await expect(frame(page)).not.toHaveClass(/is-moving|entering/);
        }
    });

    for (const [name, selector] of [['Start reading', '[data-sprint="start"]'], ['Decorate', '[data-heart="decorate-open"]'], ['the way back', 'a[data-nav-section="restoration"]']]) {
        test(`a double tap on "Enter the room" does not press ${name}`, async ({ page }, testInfo) => {
            await page.setViewportSize({ width: testInfo.project.name === 'phone' ? 390 : 1280, height: 1500 });
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await openTome(page);
            // Once by key, to learn where the control inside is.
            await enterLink(page).press('Enter');
            const control = inside(page).locator(selector);
            await expect(control).toBeVisible();
            await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
            const box = await control.boundingBox();
            const spot = [box.x + box.width / 2, box.y + box.height / 2];
            await page.goBack();
            await expectTome(page);
            await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
            await page.addStyleTag({ content: `.library-panel .heart-room__link--wing { position: fixed; z-index: 5000; margin: 0 !important;
                left: ${spot[0] - 40}px; top: ${spot[1] - 22}px; }` });
            await waitUntilClicksWork(page);
            expect(await enterLink(page).evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x, y)), spot)).toBe(true);

            await pressAt(page, spot, testInfo);
            await expect(inside(page)).toBeVisible();
            expect(await control.evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x, y)), spot)).toBe(true); // or it proves nothing
            await pressAt(page, spot, testInfo);
            await waitUntilClicksWork(page);
            await expect(inside(page)).toBeVisible();
            await expect(inside(page).locator('[data-sprint="heading"]')).toHaveText('Read here');
            await expect(inside(page).locator('[data-heart="decorate"]')).toBeHidden();
        });
    }

    test('a step starts while the wing is locked; the vault says what it waits for', async ({ page }) => {
        await openTome(page);
        await expect(stepCard(page, VAULT)).toContainText("Complete both of this room's encounters first.");
        await expect(stepCard(page, VAULT).locator('button, a')).toHaveCount(0);
        await stepCard(page, SWEEP).locator('button').click();
        await expect(page).toHaveURL(/#quests$/);
        const month = await page.locator('#quest-month').inputValue();
        const quest = page.locator('#active-assignments-container .quest-card').filter({ hasText: restorationProjects[SWEEP].name });
        expect(month).toMatch(/^[A-Z][a-z]+$/);
        await expect(quest.locator('.quest-date')).toContainText(month);
        await page.goBack();
        await expectTome(page);
        await expect(stepCard(page, SWEEP)).toContainText('In progress');

        await waitUntilClicksWork(page);
        await part(page, 'panel').locator('.library-panel__to-wing').click();
        const cards = part(page, 'panel').locator('.projects-grid');
        const others = part(page, 'panel').getByText("Complete all dungeon rooms in this wing to unlock the wing's other restoration projects.");
        await expect(cards.locator('.project-card')).toHaveCount(2);
        const [above, below] = [await cards.boundingBox(), await others.boundingBox()];
        expect(below.y).toBeGreaterThanOrEqual(above.y + above.height);
        await expect(stepCard(page, SWEEP)).toContainText('In progress');
        await waitUntilClicksWork(page);
        await stepCard(page, MEND).getByRole('link', { name: 'Enter the room' }).click();
        await expect(inside(page)).toBeVisible();
    });

    test('from its long details to a room with short ones, the map stays where it is', async ({ page }, testInfo) => {
        await openTome(page);
        await putMapAt(page, 0);
        await waitUntilClicksWork(page);
        const top = await mapTop(page);
        expect(Math.abs(top)).toBeLessThanOrEqual(1);
        // Rooms of its wing whose middle is below the site header, and so can be pressed.
        const others = [];
        for (const number of wings[QUARTER].rooms) {
            if (number !== TOME && await roomUnder(page, await middleOf(page, number)) === number) others.push(number);
        }
        expect(others.length).toBeGreaterThan(0);
        for (const number of others) {
            await pressAt(page, await middleOf(page, number), testInfo);
            await expect(heading(page)).toHaveText(dungeonRooms[number].name);
            expect(Math.abs(await mapTop(page) - top)).toBeLessThanOrEqual(0.5);
        }
    });

    test('a closed step looks different, and on a wide screen the steps start below the picture', async ({ page }, testInfo) => {
        await openTome(page);
        const borderOf = (id) => stepCard(page, id).evaluate((el) => getComputedStyle(el).borderTopStyle);
        expect([await borderOf(VAULT), await borderOf(SWEEP)]).toEqual(['dashed', 'solid']);
        if (testInfo.project.name === 'phone') return; // it shows no picture there
        const picture = await part(page, 'panel').locator('.library-panel__picture').boundingBox();
        const steps = await part(page, 'panel').locator('.library-panel__steps').boundingBox();
        expect(steps.y).toBeGreaterThanOrEqual(picture.y + picture.height);
        expect(steps.x).toBeCloseTo(picture.x, 0);
    });

    test('nothing is too wide or too small to press, in the room and in its wing', async ({ page }, testInfo) => {
        await openTome(page, { completed: [MEND] });
        const sizes = testInfo.project.name === 'phone' ? [[390, 650], [320, 568]] : [[1280, 800], [820, 800]];
        for (const [width, height] of sizes) {
            await page.setViewportSize({ width, height });
            await expect(heading(page)).toHaveText(dungeonRooms[TOME].name);
            expect(await overflows(page), `the room at ${width}`).toEqual([]);
            expect(await smallControls(page), `the room at ${width}`).toEqual([]);
            await part(page, 'panel').locator('.library-panel__to-wing').press('Enter');
            await expect(heading(page)).toHaveText(wings[QUARTER].name);
            expect(await overflows(page), `the wing at ${width}`).toEqual([]);
            expect(await smallControls(page), `the wing at ${width}`).toEqual([]);
            await roomRow(page, TOME).press('Enter');
        }
    });
});
