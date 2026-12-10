const { test, expect } = require('@playwright/test');

/**
 * The Today landing section (layout overhaul stage 2) in a real browser, at phone width
 * (`phone` project, 390x844) and desktop width (`chrome` project).
 */

const SHEET = 'character-sheet.html';

function onlyOn(testInfo, project) {
    test.skip(testInfo.project.name !== project, `${project} layout only`);
}

const bottomBar = (page) => page.locator('nav.bottom-bar');
const todayPanel = (page) => page.locator('[data-tab-panel="today"]');
const BOXES = ['#today-reading', '#today-atmosphere', '#today-recent', '#today-restoration', '#today-loadout', '#today-keeper'];
const DESKTOP_ONLY = ['#today-restoration', '#today-loadout', '#today-keeper'];

test.describe('Today on the phone', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'phone'));

    test("opens on Today with the bar's Today current", async ({ page }) => {
        // A returning player whose last section was Quests still lands on Today.
        await page.addInitScript(() => localStorage.setItem('activeCharacterTab', 'quests'));
        await page.goto(SHEET);

        await expect(todayPanel(page)).toBeVisible();
        await expect(page).toHaveURL(/#today$/);
        await expect(bottomBar(page).getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
        for (const id of DESKTOP_ONLY) await expect(page.locator(id)).toBeHidden();

        const { scrollWidth, clientWidth } = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
        }));
        expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    });

    test('the first Reading-now card starts on the first screen; the title hides only on Today', async ({ page }) => {
        await page.goto(SHEET);
        await expect(todayPanel(page)).toBeVisible();
        // This server has no tidy work pending, so the banner is hidden.
        await expect(page.locator('#library-tidy-banner')).toBeHidden();

        const title = page.locator('.shell-main .page-title');
        await expect(title).toHaveCount(1);
        // Visually hidden, but still in the accessibility tree.
        expect((await title.boundingBox()).height).toBeLessThanOrEqual(1);
        await expect(page.getByRole('heading', { level: 1, name: "Keeper's Character Sheet" })).toHaveCount(1);

        const firstCard = page.locator('#today-reading .today-box__body > *').first();
        const box = await firstCard.boundingBox();
        expect(box.y).toBeLessThan(844);
        const bar = await bottomBar(page).boundingBox();
        expect(box.y).toBeLessThan(bar.y);

        await page.goto(`${SHEET}#quests`);
        await expect(title).toBeVisible();
        expect((await title.boundingBox()).height).toBeGreaterThan(1);
    });

    test('an explicit hash still wins', async ({ page }) => {
        await page.goto(`${SHEET}#quests`);
        await expect(page.locator('[data-tab-panel="quests"]')).toBeVisible();
        await expect(todayPanel(page)).toBeHidden();
    });

    test('+ adds a day and survives reload', async ({ page }) => {
        await page.goto(SHEET);
        const atmosphere = page.locator('#today-atmosphere');
        const row = () => atmosphere.locator('.atmo-row[data-atmo-row="the-cozy-hearth"]');

        // Inactive buffs are folded; + never activates one, so turn it on explicitly.
        await atmosphere.locator('summary', { hasText: 'Not active this month' }).click();
        await row().getByRole('button', { name: 'Active this month: The Cozy Hearth' }).click();
        await expect(row().locator('.atmo-row__toggle')).toHaveAttribute('aria-pressed', 'true');
        await expect(row().locator('xpath=ancestor::details')).toHaveCount(0);

        const plus = () => row().getByRole('button', { name: 'One more day: The Cozy Hearth' });
        await plus().click();
        await plus().click();
        await expect(row().locator('.stepper__value')).toHaveText('2');

        await page.reload();
        await expect(row().locator('.stepper__value')).toHaveText('2');

        await page.goto(`${SHEET}#environment`);
        const envRow = page.locator('#atmospheric-buffs-body .atmo-row[data-atmo-row="the-cozy-hearth"]');
        await expect(envRow.locator('.stepper__value')).toHaveText('2');
    });

    test('stepper buttons are at least 44×44', async ({ page }) => {
        await page.goto(SHEET);
        await page.locator('#today-atmosphere summary').click();
        const buttons = page.locator('#today-atmosphere .stepper__btn:visible');
        const count = await buttons.count();
        expect(count).toBeGreaterThan(0);
        for (let i = 0; i < count; i += 1) {
            const box = await buttons.nth(i).boundingBox();
            expect(box.width, `stepper button ${i} width`).toBeGreaterThanOrEqual(44);
            expect(box.height, `stepper button ${i} height`).toBeGreaterThanOrEqual(44);
        }
        const toggle = await page.locator('#today-atmosphere .atmo-row__toggle:visible').first().boundingBox();
        expect(toggle.height).toBeGreaterThanOrEqual(44);
    });

    test("＋ → Log today's atmosphere focuses a + button", async ({ page }) => {
        await page.goto(SHEET);
        // Activate one buff so there is an unfolded + to land on.
        await page.locator('#today-atmosphere summary').click();
        await page.locator('#today-atmosphere [data-atmo-toggle="the-candlight-study"]').click();

        await page.goto(`${SHEET}#quests`);
        await bottomBar(page).getByRole('button', { name: 'Quick actions' }).click();
        const sheet = page.getByRole('dialog', { name: 'Quick actions' });
        await sheet.getByRole('link', { name: /Log today's atmosphere/ }).click();

        await expect(sheet).toBeHidden();
        await expect(todayPanel(page)).toBeVisible();
        await expect(page).toHaveURL(/#today$/);
        const focused = page.locator(':focus');
        await expect(focused).toHaveAttribute('data-step', '1');
        await expect(focused).toHaveAttribute('data-atmo-key', 'the-candlight-study');
    });
});

test.describe('Today on desktop', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'chrome'));

    test('two-column dashboard', async ({ page }) => {
        await page.goto(SHEET);
        for (const id of BOXES) await expect(page.locator(id)).toBeVisible();

        const box = async (id) => page.locator(id).boundingBox();
        const reading = await box('#today-reading');
        const atmosphere = await box('#today-atmosphere');
        const restoration = await box('#today-restoration');
        const keeper = await box('#today-keeper');
        // Left column: Reading, Restoration, Recent. Right column: Atmosphere, Loadout, Keeper.
        expect(atmosphere.x).toBeGreaterThan(reading.x + reading.width - 1);
        expect(Math.abs(restoration.x - reading.x)).toBeLessThan(2);
        expect(Math.abs(keeper.x - atmosphere.x)).toBeLessThan(2);
        expect(restoration.y).toBeGreaterThan(reading.y);

        await expect(page.locator('.shell-sidebar a[data-nav-section="today"]')).toHaveAttribute('aria-current', 'page');
    });
});

test.describe('Today in both layouts', () => {
    test('Back from Quests returns to Today', async ({ page }) => {
        await page.goto(SHEET);
        await expect(todayPanel(page)).toBeVisible();
        await page.locator('a[data-nav-section="quests"]:visible').first().click();
        await expect(page.locator('[data-tab-panel="quests"]')).toBeVisible();
        await page.goBack();
        await expect(todayPanel(page)).toBeVisible();
        await expect(page).toHaveURL(/#today$/);
    });
});
