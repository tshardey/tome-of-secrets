const { test, expect, waitForAppReady } = require('./fixtures');

/**
 * The site shell (layout overhaul stage 1) in a real browser, at phone width
 * (`phone` project, 390x844) and desktop width (`chrome` project).
 * jsdom has no layout, so stacking, the fixed bottom bar and tap-target sizes
 * can only be checked here.
 */

const SHEET = 'character-sheet.html';

function onlyOn(testInfo, project) {
    test.skip(testInfo.project.name !== project, `${project} layout only`);
}

const ORIGIN = 'http://127.0.0.1:4000/';

/**
 * Console errors plus the site's own failed responses. Chrome's "Failed to load
 * resource" line names no URL, so HTTP errors are taken from responses instead;
 * images are exempt (the art lives in Supabase Storage, and this server builds
 * without the CDN config), as in smoke.spec.js.
 */
function collectErrors(page) {
    const errors = [];
    page.on('console', (msg) => {
        if (msg.type() === 'error' && !msg.text().startsWith('Failed to load resource')) {
            errors.push(msg.text());
        }
    });
    page.on('pageerror', (err) => errors.push(`uncaught: ${err.message}`));
    page.on('response', (res) => {
        if (!res.url().startsWith(ORIGIN) || res.status() < 400) return;
        if (res.request().resourceType() === 'image') return;
        errors.push(`${res.url()} — HTTP ${res.status()}`);
    });
    return errors;
}

const bottomBar = (page) => page.locator('nav.bottom-bar');
const visiblePanels = (page) => page.locator('[data-tab-panel]:visible');

test.describe('phone shell', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'phone'));

    test('bottom bar and no sideways scroll', async ({ page }) => {
        await page.goto(SHEET);
        const bar = bottomBar(page);
        await expect(bar).toBeVisible();

        const items = bar.locator('.bottom-bar__slot > a, .bottom-bar__slot > button');
        await expect(items).toHaveCount(5);
        for (let i = 0; i < 5; i += 1) {
            const box = await items.nth(i).boundingBox();
            expect(box, `bar item ${i}`).not.toBeNull();
            expect(box.height, `bar item ${i} height`).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
            expect(box.width, `bar item ${i} width`).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
        }

        await expect(page.locator('.shell-sidebar')).toBeHidden();
        const { scrollWidth, clientWidth } = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
        }));
        expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    });

    test('More sheet lists every group', async ({ page }) => {
        await page.goto(SHEET);
        await bottomBar(page).getByRole('button', { name: 'More' }).click();

        const sheet = page.getByRole('dialog', { name: 'More' });
        await expect(sheet).toBeVisible();
        for (const group of ['Play', 'Keeper', 'Rules']) {
            await expect(sheet.getByRole('heading', { name: group })).toBeVisible();
        }

        await sheet.getByRole('link', { name: 'Archive' }).click();
        await expect(sheet).toBeHidden();
        await expect(page.locator('[data-tab-panel="archived"]')).toBeVisible();
        await expect(page).toHaveURL(/#archived$/);
    });

    test('Escape closes the More sheet and focus returns to More', async ({ page }) => {
        await page.goto(SHEET);
        const more = bottomBar(page).getByRole('button', { name: 'More' });
        await more.click();
        await expect(page.getByRole('dialog', { name: 'More' })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog', { name: 'More' })).toBeHidden();
        await expect(more).toBeFocused();
    });

    test('last content clears the bar', async ({ page }) => {
        await page.goto(`${SHEET}#archived`);
        const panel = page.locator('[data-tab-panel="archived"]');
        await expect(panel).toBeVisible();

        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        // Let a smooth scroll settle.
        await page.waitForFunction(() => {
            const max = document.documentElement.scrollHeight - window.innerHeight;
            return Math.abs(window.scrollY - max) < 2;
        });

        const last = panel.locator(':scope > *:visible').last();
        const lastBox = await last.boundingBox();
        const barBox = await bottomBar(page).boundingBox();
        expect(lastBox).not.toBeNull();
        expect(lastBox.height).toBeGreaterThan(0);
        expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(barBox.y);
    });

    test('drawer above the shell: quest Edit drawer Cancel is clickable', async ({ page }) => {
        await page.goto(`${SHEET}#quests`);

        const editButtons = page.locator('#active-assignments-container .edit-quest-btn');
        if (await editButtons.count() === 0) {
            // A fresh profile has no quests: draw a side quest and add it.
            await page.locator('#side-quest-deck-container .card-deck').click();
            await page.locator('#add-selected-cards-btn').click();
        }
        await expect(editButtons.first()).toBeVisible();
        await editButtons.first().click();

        const drawer = page.locator('#quest-edit-drawer');
        await expect(drawer).toBeVisible();
        const cancel = page.locator('#cancel-quest-edit-btn');
        await cancel.scrollIntoViewIfNeeded();
        // No `force`: the click must reach Cancel, not the header or bottom bar.
        await cancel.click();
        await expect(drawer).toBeHidden();
    });

    test('＋ sheet: Draw a quest', async ({ page }) => {
        await page.goto(`${SHEET}#character`);
        await bottomBar(page).getByRole('button', { name: 'Quick actions' }).click();

        const sheet = page.getByRole('dialog', { name: 'Quick actions' });
        await expect(sheet).toBeVisible();
        await sheet.getByRole('link', { name: /Draw a quest/ }).click();

        await expect(sheet).toBeHidden();
        await expect(page.locator('[data-tab-panel="quests"]')).toBeVisible();
        await expect(page).toHaveURL(/#quests$/);
    });

    test('page title is hidden on All finished, kept for screen readers', async ({ page }) => {
        await page.goto(`${SHEET}#finished`);
        await expect(page.locator('[data-tab-panel="finished"]')).toBeVisible();
        const title = page.locator('.shell-main .page-title');
        // Visually hidden: a 1px clipped box, still a heading in the accessibility tree.
        const box = await title.boundingBox();
        expect(box.width).toBeLessThanOrEqual(1);
        expect(box.height).toBeLessThanOrEqual(1);
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);

        await bottomBar(page).getByRole('link', { name: 'Quests' }).click();
        await expect(page.locator('[data-tab-panel="quests"]')).toBeVisible();
        expect((await title.boundingBox()).height).toBeGreaterThan(1);
    });

    test('sidebar Quick actions button is hidden on the phone', async ({ page }) => {
        await page.goto(SHEET);
        await expect(page.locator('.shell-sidebar__quick')).toBeHidden();
    });

    test('Back and Forward move between sections', async ({ page }) => {
        await page.goto(`${SHEET}#character`);
        await page.evaluate(() => { window.__sameDocument = true; });
        const bar = bottomBar(page);
        await bar.getByRole('link', { name: 'Quests' }).click();
        await expect(page.locator('[data-tab-panel="quests"]')).toBeVisible();
        await bar.getByRole('link', { name: 'Library' }).click();
        await expect(page.locator('[data-tab-panel="library"]')).toBeVisible();

        await page.goBack();
        await expect(page.locator('[data-tab-panel="quests"]')).toBeVisible();
        await expect(bar.getByRole('link', { name: 'Quests' })).toHaveAttribute('aria-current', 'page');
        await page.goBack();
        await expect(page.locator('[data-tab-panel="character"]')).toBeVisible();
        await page.goForward();
        await expect(page.locator('[data-tab-panel="quests"]')).toBeVisible();
        await expect(visiblePanels(page)).toHaveCount(1);
        // All of it happened in one document.
        expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
    });
});

test.describe('desktop shell', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'chrome'));

    test('sidebar groups and collapse persists', async ({ page }) => {
        await page.goto(SHEET);
        const sidebar = page.locator('.shell-sidebar');
        await expect(sidebar).toBeVisible();
        for (const group of ['Play', 'Keeper', 'Rules']) {
            await expect(sidebar.locator('.nav-group__label', { hasText: group })).toBeVisible();
        }
        await expect(bottomBar(page)).toBeHidden();

        await page.locator('#sidebar-toggle').click();
        await expect(page.locator('body')).toHaveClass(/sidebar-collapsed/);
        await page.reload();
        await expect(page.locator('body')).toHaveClass(/sidebar-collapsed/);
        await expect(page.locator('#sidebar-toggle')).toHaveAttribute('aria-expanded', 'false');

        // Collapsed icons keep their names for assistive tech.
        await expect(sidebar.locator('a[data-nav-section="quests"]')).toHaveAccessibleName('Quests');

        await page.locator('#sidebar-toggle').click();
        await expect(page.locator('body')).not.toHaveClass(/sidebar-collapsed/);
    });

    test('cloud pill opens the sign-in sheet', async ({ page }) => {
        await page.goto(SHEET);
        await page.locator('#cloud-pill').click();
        await expect(page.getByRole('dialog', { name: 'Cloud Save' })).toBeVisible();
        await expect(page.locator('#auth-email')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('#cloud-pill')).toBeFocused();
    });

    test('rules page shares the shell', async ({ page }) => {
        const errors = collectErrors(page);
        await page.goto('core-mechanics.html');
        await waitForAppReady(page);

        const sidebar = page.locator('.shell-sidebar');
        await expect(sidebar).toBeVisible();
        await expect(sidebar.getByRole('link', { name: 'Core Mechanics' })).toHaveAttribute('aria-current', 'page');
        // Header stats render from storage even with no saved character.
        await expect(page.locator('[data-stat="level"]')).toHaveText(/^\d+$/);

        await sidebar.getByRole('link', { name: 'Quests' }).click();
        await expect(page).toHaveURL(/character-sheet\.html#quests$/);
        await expect(page.locator('[data-tab-panel="quests"]')).toBeVisible();
        await expect(sidebar.getByRole('link', { name: 'Quests' })).toHaveAttribute('aria-current', 'page');
        await waitForAppReady(page);

        expect(errors, `errors:\n${errors.join('\n')}`).toEqual([]);
    });

    test('sidebar Quick actions opens the ＋ sheet as a centred dialog', async ({ page }) => {
        await page.goto(`${SHEET}#character`);
        const quick = page.locator('.shell-sidebar').getByRole('button', { name: 'Quick actions' });
        const box = await quick.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
        await quick.click();

        const sheet = page.getByRole('dialog', { name: 'Quick actions' });
        await expect(sheet).toBeVisible();
        const panel = await sheet.locator('.sheet__panel').boundingBox();
        const viewport = page.viewportSize();
        // Centred: equal margins left and right (within a couple of px).
        expect(Math.abs(panel.x - (viewport.width - panel.x - panel.width))).toBeLessThan(3);

        await page.keyboard.press('Escape');
        await expect(sheet).toBeHidden();
        await expect(quick).toBeFocused();

        await quick.click();
        await sheet.getByRole('link', { name: /Log a purchase/ }).click();
        await expect(sheet).toBeHidden();
        await expect(page.getByRole('dialog', { name: /purchase/i })).toBeVisible();
    });

    test('collapsed rail keeps Quick actions reachable by Tab', async ({ page }) => {
        await page.goto(SHEET);
        await page.locator('#sidebar-toggle').click();
        await expect(page.locator('body')).toHaveClass(/sidebar-collapsed/);
        const quick = page.locator('.shell-sidebar__quick');
        await expect(quick).toHaveAccessibleName('Quick actions');
        await page.locator('#sidebar-toggle').focus();
        await page.keyboard.press('Tab');
        await expect(quick).toBeFocused();
        // Width fits the rail.
        const box = await quick.boundingBox();
        expect(box.width).toBeLessThanOrEqual(56);
        await page.locator('#sidebar-toggle').click();
    });

    test('Quick actions on a rules page navigates to the character sheet', async ({ page }) => {
        await page.goto('core-mechanics.html');
        await page.locator('.shell-sidebar').getByRole('button', { name: 'Quick actions' }).click();
        const sheet = page.getByRole('dialog', { name: 'Quick actions' });
        await expect(sheet).toBeVisible();
        await sheet.getByRole('link', { name: /Log a purchase/ }).click();
        await expect(page).toHaveURL(/character-sheet\.html#character$/);
        await expect(page.locator('[data-tab-panel="character"]')).toBeVisible();
    });

    test('sidebar nav switches sections in place', async ({ page }) => {
        await page.goto(`${SHEET}#character`);
        await page.evaluate(() => { window.__sameDocument = true; });
        await page.locator('.shell-sidebar').getByRole('link', { name: 'Inventory' }).click();
        await expect(page.locator('[data-tab-panel="inventory"]')).toBeVisible();
        await expect(page).toHaveURL(/#inventory$/);
        await expect(page.locator('#main')).toBeFocused();
        // No page load happened.
        expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
    });
});

/** A visible keyboard focus ring: an outline, or a box-shadow ring. */
async function hasFocusRing(locator) {
    return locator.evaluate((node) => {
        const style = getComputedStyle(node);
        const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
        return outline || (style.boxShadow && style.boxShadow !== 'none');
    });
}

test.describe('desktop frame (layout stage 6)', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'chrome'));

    test('Today hides the page title and starts the dashboard near the top', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto(`${SHEET}#today`);
        await expect(page.locator('[data-tab-panel="today"]')).toBeVisible();
        const title = page.locator('.shell-main .page-title');
        const box = await title.boundingBox();
        expect(box.width).toBeLessThanOrEqual(1);
        expect(box.height).toBeLessThanOrEqual(1);
        // Still the page's heading for assistive tech.
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
        const first = await page.locator('#today-sprint').boundingBox();
        expect(first.y).toBeLessThan(140);
    });

    test('other sheet sections keep a compact title', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto(`${SHEET}#quests`);
        await expect(page.locator('[data-tab-panel="quests"]')).toBeVisible();
        const title = page.locator('.shell-main .page-title');
        await expect(title).toBeVisible();
        const box = await title.boundingBox();
        expect(box.height).toBeGreaterThan(1);
        expect(box.height).toBeLessThanOrEqual(48);
    });

    test('the expanded sidebar fits 1280x800 without scrolling', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto(`${SHEET}#today`);
        const fits = await page.evaluate(() => {
            const sidebar = document.querySelector('.shell-sidebar');
            const nav = document.querySelector('#shell-sidebar-nav');
            return {
                sidebar: sidebar.scrollHeight <= sidebar.clientHeight + 1,
                nav: nav.scrollHeight <= nav.clientHeight + 1
            };
        });
        expect(fits).toEqual({ sidebar: true, nav: true });
        const rewards = page.locator('.shell-sidebar').getByRole('link', { name: 'Rewards' });
        await expect(rewards).toBeInViewport({ ratio: 1 });
    });

    test('content is capped at 1240px and centred at 1920x1080', async ({ page }) => {
        await page.setViewportSize({ width: 1920, height: 1080 });
        await page.goto(`${SHEET}#quests`);
        await expect(page.locator('[data-tab-panel="quests"]')).toBeVisible();
        const article = await page.locator('.shell-main > article').boundingBox();
        const main = await page.locator('.shell-main').boundingBox();
        expect(article.width).toBeLessThanOrEqual(1240);
        const articleCentre = article.x + article.width / 2;
        const mainCentre = main.x + main.width / 2;
        expect(Math.abs(articleCentre - mainCentre)).toBeLessThanOrEqual(2);
        const header = await page.locator('.site-header').boundingBox();
        expect(header.x).toBeLessThanOrEqual(0);
        expect(header.width).toBeGreaterThanOrEqual(1920 - 1);
    });

    test('collapsed rail: Tab reaches Quick actions then Today with a visible focus ring', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto(`${SHEET}#character`);
        await page.locator('#sidebar-toggle').click();
        await expect(page.locator('body')).toHaveClass(/sidebar-collapsed/);

        await page.locator('#sidebar-toggle').focus();
        await page.keyboard.press('Tab');
        const quick = page.locator('.shell-sidebar__quick');
        await expect(quick).toBeFocused();
        expect(await hasFocusRing(quick)).toBe(true);

        await page.keyboard.press('Tab');
        const today = page.locator('.shell-sidebar a[data-nav-section="today"]');
        await expect(today).toBeFocused();
        expect(await hasFocusRing(today)).toBe(true);

        // The freed width goes to the content (up to the cap).
        const article = await page.locator('.shell-main > article').boundingBox();
        expect(article.width).toBeGreaterThan(1100);
        expect(article.width).toBeLessThanOrEqual(1240);

        await page.locator('#sidebar-toggle').click();
    });

    test('rules pages keep their title', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('core-mechanics.html');
        const title = page.locator('.shell-main .page-title');
        await expect(title).toBeVisible();
        expect((await title.boundingBox()).height).toBeGreaterThan(20);
    });
});

test.describe('both layouts', () => {
    test('unknown hash falls back to one visible section', async ({ page }) => {
        await page.goto(`${SHEET}#nonsense`);
        await expect(visiblePanels(page)).toHaveCount(1);
    });

    test('the bottom bar renders its five slots and the home page marks Introduction current', async ({ page }) => {
        await page.goto('./');
        await expect(page.locator('nav.bottom-bar .bottom-bar__slot')).toHaveCount(5);
        const current = page.locator('.shell-sidebar a[aria-current="page"]');
        await expect(current).toHaveCount(1);
        await expect(current).toHaveAttribute('aria-label', 'Introduction');
    });
});
