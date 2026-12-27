const { test, expect, waitForAppReady } = require('./fixtures');

/**
 * Library Restoration as a character-sheet section (layout overhaul stage 5): phone
 * (390x844, `phone` project) and desktop (`chrome` project). State is seeded into
 * localStorage before the page loads.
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
const bottomBar = (page) => page.locator('nav.bottom-bar');

const DOORS = 'restore-grand-entrance';
const doorsCard = (page) => panel(page).locator(`.project-card[data-project-id="${DOORS}"]`);
const doorsButton = (page) => doorsCard(page).locator('.add-to-quest-tracker-btn');

test.describe('Starting a project from the wing panel', () => {
    test('replaces the button with "In progress" and adds exactly one quest', async ({ page }) => {
        await seedBlueprints(page, 50);
        await page.goto(`${SHEET}#restoration`);
        await panel(page).locator('.wing-card[data-wing-id="6"]').click();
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
        await panel(page).locator('.wing-card[data-wing-id="6"]').click();
        await expect(doorsCard(page)).toContainText('In progress');
        await expect(doorsButton(page)).toHaveCount(0);
        await expect(quests).toHaveCount(1);
    });

    test('a double tap on the button keeps the new quest', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'phone'); // on desktop the two buttons are not in the same column
        await page.emulateMedia({ reducedMotion: 'reduce' }); // Quests opens already scrolled to the top
        await page.setViewportSize({ width: 390, height: 1000 }); // Discard shows above the bottom bar
        await seedBlueprints(page, 50);
        const quests = page.locator('#active-assignments-container .quest-card')
            .filter({ hasText: 'Restore the Grand Entrance' });

        // Start it once to learn where the new card's Discard button is, then discard it.
        await page.goto(`${SHEET}#restoration`);
        await panel(page).locator('.wing-card[data-wing-id="6"]').click();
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
        await panel(page).locator('.wing-card[data-wing-id="6"]').click();
        // The panel scrolls by itself; give it room to put the button anywhere.
        await page.addStyleTag({ content: '.wing-detail-panel { padding-top: 1000px !important; }' });
        await doorsButton(page).evaluate((button, middle) => {
            const box = button.getBoundingClientRect();
            button.closest('.wing-detail-panel').scrollTop += box.top + box.height / 2 - middle;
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
        await panel(page).locator('.wing-card[data-wing-id="6"]').click();
        await doorsButton(page).click();
        await expect(page.locator('.toast').filter({
            hasText: 'You need 15 more Dusty Blueprints to start this project. (Cost: 20, You have: 5)'
        })).toBeVisible();
        await expect(page).toHaveURL(/#restoration$/);
        await expect(doorsButton(page)).toBeVisible();
        await expect(page.locator('#active-assignments-container')).not.toContainText('Restore the Grand Entrance');
    });
});

test.describe('The Heart of the Library', () => {
    test("wing 6's panel leads into the room, and Back returns", async ({ page }) => {
        await page.goto(`${SHEET}#restoration`);
        const enter = panel(page).locator('.wing-detail-panel a[data-nav-section="heart"]');
        await panel(page).locator('.wing-card[data-wing-id="6"]').click();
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

test.describe('Restoration on the phone', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'phone'));

    test('More → Restoration shows the section inside the sheet', async ({ page }) => {
        await page.goto(`${SHEET}#today`);
        await bottomBar(page).getByRole('button', { name: 'More' }).click();
        await page.getByRole('dialog', { name: 'More' }).getByRole('link', { name: 'Restoration' }).click();
        await expect(page).toHaveURL(/character-sheet\.html#restoration$/);
        await expect(panel(page)).toBeVisible();
        await expect(panel(page).locator('.wing-card')).toHaveCount(6);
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
        await panel(page).locator('.wing-card[data-wing-id="6"]').click();
        const detail = panel(page).locator('[data-restoration="detail"]');
        await expect(detail).toBeVisible();
        // Fits the phone, with a 44px close button.
        const box = await detail.boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(390 + 1);
        const close = (await detail.locator('[data-restoration="close"]').boundingBox());
        expect(close.height).toBeGreaterThanOrEqual(44);
        expect(close.width).toBeGreaterThanOrEqual(44);

        await detail.locator('.add-to-quest-tracker-btn[data-project-id="restore-grand-entrance"]').click();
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

    test('a wing opens with the keyboard and Escape closes it', async ({ page }) => {
        await page.goto(`${SHEET}#restoration`);
        const heart = panel(page).locator('.wing-card[data-wing-id="6"]');
        await heart.focus();
        await page.keyboard.press('Enter');
        const detail = panel(page).locator('[data-restoration="detail"]');
        await expect(detail).toBeVisible();
        await expect(detail).toBeFocused();
        // Each project says what finishing it unlocks.
        await expect(detail.locator('.project-card[data-project-id="restore-grand-entrance"] .project-reward'))
            .toHaveText('Reward: Unlock a display slot');
        await expect(detail.locator('.project-card[data-project-id="polish-grand-chandelier"] .project-reward'))
            .toHaveText('Reward: Unlock an adoption slot');
        await page.keyboard.press('Escape');
        await expect(detail).toBeHidden();
        await expect(heart).toBeFocused();
    });
});
