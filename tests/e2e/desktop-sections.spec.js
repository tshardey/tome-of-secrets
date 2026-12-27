const { test, expect, waitForAppReady } = require('./fixtures');
const { findOverflow } = require('./helpers/overflow');
const { seedDesktopState } = require('./helpers/desktopState');
const { archiveFallbackEscapes } = require('./helpers/tomeCardFallback');

/**
 * Every character-sheet section and the Rules pages at desktop sizes (`chrome` project,
 * layout overhaul stage 6), with the sidebar expanded and collapsed: no sideways page scroll
 * and nothing crossing the main column's right edge. Then each DrawerManager drawer and the
 * Finished, tag, purchase and quick-actions sheets fit at 1280x800 with a visible close.
 * The phone's version of this is phone-sections.spec.js.
 */

const SHEET = 'character-sheet.html';

// Same list as phone-sections.spec.js.
const SECTIONS = ['today', 'quests', 'inventory', 'library', 'restoration', 'heart', 'campaigns',
    'external-curriculum', 'character', 'abilities', 'environment', 'archived', 'finished'];
const PAGES = ['./', 'core-mechanics.html', 'rewards.html'];
const VIEWPORTS = [{ width: 1024, height: 768 }, { width: 1280, height: 800 }];

/** Collapse the sidebar before first paint (the key the layout's pre-paint script reads). */
async function collapseSidebar(page) {
    await page.addInitScript(() => {
        localStorage.setItem('characterSheetCollapsedPanels', JSON.stringify({ 'shell-sidebar': true }));
    });
}

/** Page scrollWidth, and visible elements crossing the main column's right edge. */
async function measure(page) {
    return page.evaluate((fn) => {
        // eslint-disable-next-line no-new-func
        const find = new Function(`return (${fn})`)();
        const main = document.querySelector('.shell-main');
        return {
            scrollWidth: document.documentElement.scrollWidth,
            offenders: find(main, main.getBoundingClientRect().right),
        };
    }, findOverflow.toString());
}

async function goToSection(page, id) {
    await page.evaluate((section) => { window.location.hash = section; }, id);
    await expect(page.locator(`[data-tab-panel="${id}"]`)).toBeVisible();
}

test.describe('sections at desktop widths', () => {
    test.beforeEach(({}, testInfo) => {
        test.skip(testInfo.project.name !== 'chrome', 'desktop layout only');
    });

    for (const viewport of VIEWPORTS) {
        for (const collapsed of [false, true]) {
            const label = `${viewport.width}x${viewport.height}, sidebar ${collapsed ? 'collapsed' : 'expanded'}`;

            test(`nothing overflows at ${label}`, async ({ page }) => {
                await page.emulateMedia({ reducedMotion: 'reduce' });
                await page.setViewportSize(viewport);
                await seedDesktopState(page);
                if (collapsed) await collapseSidebar(page);
                await page.goto(SHEET);
                await expect(page.locator('[data-tab-panel="today"]')).toBeVisible();
                await expect(page.locator('body')).toHaveClass(collapsed ? /sidebar-collapsed/ : /^(?!.*sidebar-collapsed)/);
                await waitForAppReady(page);

                const failures = [];
                const check = async (name) => {
                    const { scrollWidth, offenders } = await measure(page);
                    if (scrollWidth > viewport.width) failures.push(`${name}: page scrollWidth ${scrollWidth}`);
                    if (offenders.length) failures.push(`${name}:\n    ${offenders.join('\n    ')}`);
                };
                for (const id of SECTIONS) {
                    await goToSection(page, id);
                    await check(`#${id}`);
                }
                for (const path of PAGES) {
                    await page.goto(path);
                    await waitForAppReady(page);
                    // rewards.html hydrates its card grids in one pass after its own state read.
                    if (path === 'rewards.html') await expect(page.locator('#rewards-wearable .rewards-cards-container > *').first()).toBeAttached();
                    await check(path);
                }
                expect(failures, failures.join('\n')).toEqual([]);
            });
        }
    }

    test('Archive tome-card fallback stays inside its card at 1280x800', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await seedDesktopState(page);
        await page.goto(SHEET);
        await waitForAppReady(page);
        // The seeded Lending Cart quest (c1) has no cover and no poster art, so it shows the fallback.
        // Desktop already had border-box before #209; this guards it. The phone spec caught the bug.
        const { count, escapes } = await archiveFallbackEscapes(page);
        expect(count).toBeGreaterThan(0);
        expect(escapes, escapes.join('\n')).toEqual([]);
    });

    /** DrawerManager drawers and how each opens (section, opener selector), as on the phone. */
    const DRAWERS = [
        ['character', 'button[data-drawer="keeper-backgrounds"]'],
        ['character', 'button[data-drawer="wizard-schools"]'],
        ['character', 'button[data-drawer="library-sanctums"]'],
        ['character', '#rpg-level-badge'],
        ['abilities', '#open-school-mastery-btn'],
        ['environment', 'button[data-drawer="atmospheric-buffs"]'],
        ['quests', 'button[data-drawer="genre-quests"]'],
        ['quests', 'button[data-drawer="side-quests"]'],
        ['quests', 'button[data-drawer="dungeons"]'],
        ['quests', '#active-assignments-container .edit-quest-btn'],
        ['library', '.library-edit-book-btn'],
    ];

    /** The overlay's box fits the viewport, its close control is visible inside it, nothing crosses its edges. */
    async function fits(locator, closeSelector) {
        return locator.evaluate((el, { closeSelector: sel, fn }) => {
            // eslint-disable-next-line no-new-func
            const find = new Function(`return (${fn})`)();
            const vw = document.documentElement.clientWidth;
            const vh = window.innerHeight;
            const r = el.getBoundingClientRect();
            const close = el.querySelector(sel);
            const c = close?.getBoundingClientRect();
            const problems = [];
            if (r.left < -1 || r.right > vw + 1) problems.push(`box ${Math.round(r.left)}..${Math.round(r.right)} of ${vw}`);
            if (r.top < -1 || r.bottom > vh + 1) problems.push(`box top..bottom ${Math.round(r.top)}..${Math.round(r.bottom)} of ${vh}`);
            if (!c || !close.checkVisibility()) problems.push('no visible close');
            else if (c.top < 0 || c.bottom > vh || c.left < 0 || c.right > vw) problems.push('close off screen');
            const offenders = find(el, Math.min(vw, r.right));
            if (offenders.length) problems.push(...offenders);
            return problems;
        }, { closeSelector, fn: findOverflow.toString() });
    }

    test('drawers and sheets fit at 1280x800 with a visible close', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.setViewportSize({ width: 1280, height: 800 });
        await seedDesktopState(page);
        await page.goto(SHEET);
        // The info drawers are wired after the rolling tables load.
        await waitForAppReady(page);

        const failures = [];
        for (const [section, opener] of DRAWERS) {
            await goToSection(page, section);
            const button = page.locator(`[data-tab-panel="${section}"] ${opener}`).first();
            await button.scrollIntoViewIfNeeded();
            await button.click();
            const open = page.locator('[id$="-drawer"]').filter({ visible: true });
            await expect(open, opener).toHaveCount(1);
            await open.evaluate((el) => Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished)));
            const problems = await fits(open, '[id^="close-"]');
            if (problems.length) failures.push(`${await open.getAttribute('id')}:\n    ${problems.join('\n    ')}`);
            await page.keyboard.press('Escape');
            await expect(open, `${opener} closes on Escape`).toHaveCount(0);
        }

        const sheetPanel = (id) => page.locator(`#${id} .sheet__panel`);
        const checkSheet = async (id) => {
            const panel = sheetPanel(id);
            await expect(panel).toBeVisible();
            await panel.evaluate((el) => Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished)));
            const problems = await fits(panel, '.sheet__close');
            if (problems.length) failures.push(`#${id}:\n    ${problems.join('\n    ')}`);
        };

        // Quick actions, then Log a purchase from it.
        await goToSection(page, 'today');
        await page.locator('.shell-sidebar').getByRole('button', { name: 'Quick actions' }).click();
        await checkSheet('plus-sheet');
        await page.locator('#plus-sheet').getByRole('link', { name: /Log a purchase/ }).click();
        await checkSheet('purchase-sheet');
        await page.keyboard.press('Escape');
        await expect(page.locator('#purchase-sheet')).toBeHidden();

        // Finished (from Today), then its tag sheet.
        await goToSection(page, 'today');
        await page.locator('#today-reading .finish-quest-btn').first().click();
        await checkSheet('finished-sheet');
        await page.locator('#finished-sheet').getByRole('button', { name: 'Edit ›' }).click();
        await checkSheet('tag-sheet');

        expect(failures, failures.join('\n')).toEqual([]);
    });
});
