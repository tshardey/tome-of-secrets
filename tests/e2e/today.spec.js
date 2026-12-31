const { test, expect, waitForAppReady } = require('./fixtures');
const { inDatabase } = require('./helpers/database');
const { seedDesktopState } = require('./helpers/desktopState');

const PROJECT_COUNT = Object.keys(require('../../assets/data/restorationProjects.json')).length;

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
            expect(box.width, `stepper button ${i} width`).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
            expect(box.height, `stepper button ${i} height`).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
        }
        const toggle = await page.locator('#today-atmosphere .atmo-row__toggle:visible').first().boundingBox();
        expect(toggle.height).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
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

/** Layout overhaul stage 6: the seeded dashboard at desktop sizes, and the phone unchanged. */
test.describe('Today desktop polish', () => {
    test.beforeEach(async ({ page }) => seedDesktopState(page));

    const box = (page, id) => page.locator(id).boundingBox();
    const noSidewaysScroll = (page) => page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
    );

    test('1280x800: every box starts on the first screen', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'chrome');
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto(`${SHEET}#today`);
        await expect(page.locator('#today-restoration [role="progressbar"]')).toHaveCount(2);
        for (const id of BOXES) {
            expect((await box(page, id)).y, `${id} top`).toBeLessThan(800);
        }
        for (const id of ['#today-reading', '#today-restoration', '#today-atmosphere']) {
            await expect(page.locator(id), `${id} fully on screen`).toBeInViewport({ ratio: 1 });
        }
    });

    test('restoration bars and loadout tiles show the seeded state', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'chrome');
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto(`${SHEET}#today`);
        const bars = page.locator('#today-restoration [role="progressbar"]');
        await expect(bars).toHaveCount(2);
        // 42 blueprints: Card Catalog (25) is ready, Protective Wards (45) is 3 short.
        await expect(bars.nth(0)).toHaveAttribute('aria-valuenow', '25');
        await expect(bars.nth(1)).toHaveAttribute('aria-valuenow', '42');
        await expect(bars.nth(1)).toHaveAttribute('aria-valuemax', '45');
        await expect(bars.nth(1)).toHaveAccessibleName('Restore the Protective Wards blueprints');
        await expect(page.locator('#today-restoration')).toContainText('needs 3 more');

        // Level 1: three slots, two equipped, one dashed empty tile.
        await expect(page.locator('#today-loadout .today-slot')).toHaveCount(3);
        const empty = page.locator('#today-loadout .today-slot--empty');
        await expect(empty).toHaveCount(1);
        expect(await empty.evaluate((node) => getComputedStyle(node).borderTopStyle)).toBe('dashed');
        await expect(page.locator('#today-loadout .today-loadout__slots')).toHaveText('2 of 3 slots equipped');

        // A 40+ character name wraps inside its tile (the CSS; catalog names are shorter).
        const tile = page.locator('#today-loadout .today-slot').first();
        const before = await tile.boundingBox();
        const fits = await tile.evaluate((node) => {
            node.textContent = 'Extraordinarilylongunbrokenitemnamewithoutspaces';
            return node.scrollWidth <= node.clientWidth;
        });
        expect(fits).toBe(true);
        expect((await tile.boundingBox()).width).toBeCloseTo(before.width, 0);
    });

    for (const collapsed of [false, true]) {
        test(`1280x800, sidebar ${collapsed ? 'collapsed' : 'expanded'}: Recently finished starts on the first screen`, async ({ page }, testInfo) => {
            onlyOn(testInfo, 'chrome');
            if (collapsed) {
                await page.addInitScript(() => localStorage.setItem('characterSheetCollapsedPanels', JSON.stringify({ 'shell-sidebar': true })));
            }
            await page.setViewportSize({ width: 1280, height: 800 });
            await page.goto(`${SHEET}#today`);
            await expect(page.locator('#today-recent .today-done').first()).toBeVisible();
            await expect(page.locator('body')).toHaveClass(collapsed ? /sidebar-collapsed/ : /^(?!.*sidebar-collapsed)/);
            expect((await box(page, '#today-recent')).y).toBeLessThan(800);
        });
    }

    test('1280x800: Reading now cards drop the prompt line; the restoration bar has a dark track', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'chrome');
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto(`${SHEET}#today`);
        const prompts = page.locator('#today-reading .today-card__prompt');
        await expect(prompts.first()).toBeAttached();
        for (const prompt of await prompts.all()) await expect(prompt).toBeHidden();
        // The quest line and the blueprint warning stay.
        await expect(page.locator('#today-reading .today-card__quest').first()).toBeVisible();
        await expect(page.locator('#today-reading .today-card__warning')).toBeVisible();

        const track = (locator) => locator.evaluate((node) => getComputedStyle(node).backgroundColor);
        expect(await track(page.locator('#today-restoration .progress-bar-container').first())).toBe('rgb(30, 24, 19)');
        await expect(page.locator('#today-restoration .today-restoration__meta'))
            .toHaveText(`0 of 6 wings restored · 1 of ${PROJECT_COUNT} projects · 📜 42 on hand`);

        // The Restoration section's own bar keeps its parchment track (as on main).
        await page.goto(`${SHEET}#restoration`);
        await expect(page.locator('[data-tab-panel="restoration"]')).toBeVisible();
        const sectionBar = page.locator('[data-tab-panel="restoration"] .progress-bar-container');
        await expect(sectionBar).toBeVisible();
        expect(await track(sectionBar)).toBe('rgb(232, 212, 188)');
    });

    test('phone: Reading now cards keep the prompt line', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'phone');
        await page.goto(`${SHEET}#today`);
        await expect(page.locator('#today-reading .today-card__prompt').first()).toBeVisible();
    });

    test('1024x768: two columns, no sideways scroll', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'chrome');
        await page.setViewportSize({ width: 1024, height: 768 });
        await page.goto(`${SHEET}#today`);
        await expect(page.locator('#today-reading')).toBeVisible();
        const reading = await box(page, '#today-reading');
        const atmosphere = await box(page, '#today-atmosphere');
        expect(atmosphere.x).toBeGreaterThan(reading.x + reading.width);
        expect(await noSidewaysScroll(page)).toBe(true);
        // The narrow right column wraps a buff's controls under its name, not the name to a letter per line.
        const titles = page.locator('#today-atmosphere .atmo-row:visible .atmo-row__title');
        await expect(titles.first()).toBeVisible();
        const titleWidths = await titles.evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().width));
        expect(titleWidths.length).toBeGreaterThan(0);
        for (const width of titleWidths) expect(width).toBeGreaterThan(120);
    });

    test('900x800: one column, main boxes first, no sideways scroll', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'chrome');
        await page.setViewportSize({ width: 900, height: 800 });
        await page.goto(`${SHEET}#today`);
        for (const id of BOXES) await expect(page.locator(id)).toBeVisible();
        const tops = [];
        for (const id of ['#today-reading', '#today-atmosphere', '#today-recent', '#today-restoration', '#today-loadout', '#today-keeper']) {
            const b = await box(page, id);
            tops.push(b.y);
            expect(Math.abs(b.x - (await box(page, '#today-reading')).x), `${id} in the one column`).toBeLessThan(2);
        }
        expect([...tops].sort((a, b) => a - b)).toEqual(tops);
        expect(await noSidewaysScroll(page)).toBe(true);
    });

    test('phone: box order and visibility unchanged', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'phone');
        await page.goto(`${SHEET}#today`);
        await expect(page.locator('#today-reading')).toBeVisible();
        for (const id of DESKTOP_ONLY) await expect(page.locator(id)).toBeHidden();
        const reading = await box(page, '#today-reading');
        const atmosphere = await box(page, '#today-atmosphere');
        const recent = await box(page, '#today-recent');
        expect((await box(page, '#today-sprint')).y).toBeLessThan(reading.y);
        expect(reading.y).toBeLessThan(atmosphere.y);
        expect(atmosphere.y).toBeLessThan(recent.y);
        expect(await noSidewaysScroll(page)).toBe(true);
    });
});

/** The stepper records the local day it was tapped on (reading sprints check that date). */
test.describe('Atmosphere days', () => {
    test.use({ timezoneId: 'America/Denver' });

    const KEY = 'the-cozy-hearth';

    const storedBuff = async (page) => (await inDatabase(page, 'atmosphericBuffs'))?.[KEY] ?? null;

    test('+ twice then − once shows 1 day and saves today once; Environment agrees', async ({ page }) => {
        // 23:30 on December 27 in Denver, already December 28 in UTC.
        await page.clock.setFixedTime(new Date('2026-12-28T06:30:00Z'));
        await page.goto(`${SHEET}#today`);
        await waitForAppReady(page);

        const row = page.locator(`#today-atmosphere .atmo-row[data-atmo-row="${KEY}"]`);
        const count = row.locator('.stepper__value');
        await page.locator('#today-atmosphere summary', { hasText: 'Not active this month' }).click();
        await row.getByRole('button', { name: 'One more day: The Cozy Hearth' }).click();
        await expect(count).toHaveText('1');
        await row.getByRole('button', { name: 'One more day: The Cozy Hearth' }).click();
        await expect(count).toHaveText('2');
        await row.getByRole('button', { name: 'One fewer day: The Cozy Hearth' }).click();
        await expect(count).toHaveText('1');
        await expect.poll(() => storedBuff(page))
            .toEqual({ daysUsed: 1, isActive: false, loggedOn: ['2026-12-27'] });

        // Change section without a reload.
        await page.evaluate(() => { window.location.hash = '#environment'; });
        const envRow = page.locator(`#atmospheric-buffs-body .atmo-row[data-atmo-row="${KEY}"]`);
        await expect(envRow).toBeVisible();
        await expect(envRow.locator('.stepper__value')).toHaveText('1');

        // Environment's own + follows the same rule.
        await envRow.getByRole('button', { name: 'One more day: The Cozy Hearth' }).click();
        await expect(envRow.locator('.stepper__value')).toHaveText('2');
        await expect.poll(() => storedBuff(page))
            .toEqual({ daysUsed: 2, isActive: false, loggedOn: ['2026-12-27'] });
    });
});

test.describe('Coming back to the tab', () => {
    /** Playwright's tabs are all visible, so changing tabs sends no event. The read takes a moment. */
    const comeBack = async (page) => {
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await page.waitForTimeout(400);
    };
    const finish = (page) => page.locator('#today-reading .finish-quest-btn').first();
    const scrollY = (page) => page.evaluate(() => Math.round(window.scrollY));

    test.beforeEach(async ({ page }) => {
        await seedDesktopState(page);
        await page.goto(`${SHEET}#today`);
        await waitForAppReady(page);
        await page.setViewportSize({ width: page.viewportSize().width, height: 500 }); // much to scroll
    });

    test('nothing moves and focus stays, whether or not another tab changed the days', async ({ page }) => {
        await finish(page).evaluate((el) => {
            window.focused = el;
            el.focus();
            window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
        });
        const before = await scrollY(page);
        expect(before).toBeGreaterThan(300);
        await comeBack(page);
        expect(await scrollY(page)).toBe(before);
        expect(await page.evaluate(() => document.activeElement === window.focused)).toBe(true); // the same element

        await page.evaluate(async () => {
            const { updateStateKeys } = await import('/assets/js/character-sheet/persistence.js');
            await updateStateKeys({ atmosphericBuffs: {} }, ({ atmosphericBuffs }) => ({
                atmosphericBuffs: { ...atmosphericBuffs, 'the-candlight-study': { daysUsed: 9, isActive: true } }
            }));
        });
        await comeBack(page);
        await expect(page.locator('#today-atmosphere [data-atmo-row="the-candlight-study"] .stepper__value')).toHaveText('9');
        await expect(finish(page)).toBeFocused();
        expect(await scrollY(page)).toBe(before);
    });

    test('with the Finished sheet open, closing it returns focus to its button', async ({ page }) => {
        await finish(page).click();
        const sheet = page.locator('#finished-sheet');
        await expect(sheet).toBeVisible();
        await comeBack(page);
        await page.keyboard.press('Escape');
        await expect(sheet).toBeHidden();
        await expect(finish(page)).toBeFocused();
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
