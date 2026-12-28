const { test, expect } = require('./fixtures');

/**
 * The All-finished list (layout overhaul stage 4): reached from Today's "All ›", grouped by
 * month, with search. Phone (390x844, `phone` project) and desktop (`chrome` project).
 * The browser runs west of UTC so a bare "2026-12-01" must still land in December.
 */

const SHEET = 'character-sheet.html';

test.use({ timezoneId: 'America/Denver' });

function onlyOn(testInfo, project) {
    test.skip(testInfo.project.name !== project, `${project} layout only`);
}

function done(id, book, dateCompleted, extra = {}) {
    return {
        id, type: '♥ Organize the Stacks', prompt: 'Fantasy: Read a fantasy book', book, bookId: null,
        month: 'December', year: '2026', dateCompleted,
        rewards: { xp: 0, dollars: 0, items: [] }, buffs: [], notes: '', ...extra
    };
}

const COMPLETED = [
    done('n1', 'The Starless Orchard', '2026-11-14', { month: 'November' }),
    done('n2', 'A Lantern for Wren', '2026-11-20T18:00:00.000Z', { month: 'November' }),
    // A bare calendar day on the 1st: read as UTC it would be Nov 30 in Denver.
    done('d1', 'Piranesi', '2026-12-01'),
    done('d2', 'Wild Magic', '2026-12-08')
];

async function seed(page, completed = COMPLETED) {
    await page.addInitScript((data) => {
        if (sessionStorage.getItem('finished-list-spec-seeded')) return;
        sessionStorage.setItem('finished-list-spec-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '20');
        localStorage.setItem('completedQuests', JSON.stringify(data));
    }, completed);
}

const panel = (page) => page.locator('[data-tab-panel="finished"]');
const monthHeadings = (page) => panel(page).locator('.finished-list__month-title');

test.describe('All finished on the phone', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'phone'));

    test('All › opens the list grouped by month, newest first; search; Back returns to Today', async ({ page }) => {
        await seed(page);
        await page.goto(SHEET);
        await expect(page).toHaveURL(/#today$/);

        await page.locator('#today-recent').getByRole('link', { name: /All/ }).click();
        await expect(page).toHaveURL(/#finished$/);
        await expect(page.getByRole('heading', { name: 'All finished' })).toBeVisible();
        await expect(monthHeadings(page)).toHaveText([/^December 2026/, /^November 2026/]);
        await expect(panel(page).locator('.finished-list__month').first().locator('.today-done__book'))
            .toHaveText(['Wild Magic', 'Piranesi']);
        await expect(panel(page).locator('[data-finished-count]')).toHaveText('4 finished quests');

        const searchBox = panel(page).getByRole('searchbox', { name: 'Search books and prompts' });
        const box = await searchBox.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
        await searchBox.fill('lantern');
        await expect(panel(page).locator('.today-done')).toHaveCount(1);
        await expect(panel(page).locator('.today-done__book')).toHaveText('A Lantern for Wren');
        await expect(panel(page).locator('[data-finished-count]')).toHaveText('1 of 4 finished quests');

        await searchBox.fill('');
        await expect(panel(page).locator('.today-done')).toHaveCount(4);

        const { scrollWidth, clientWidth } = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
        }));
        expect(scrollWidth).toBeLessThanOrEqual(clientWidth);

        await page.goBack();
        await expect(page).toHaveURL(/#today$/);
        await expect(page.locator('[data-tab-panel="today"]')).toBeVisible();
    });
});

test.describe('All finished on desktop', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'chrome'));

    test('Archive stays in the sidebar and the footer link opens it', async ({ page }) => {
        await seed(page);
        await page.goto(`${SHEET}#finished`);
        await expect(panel(page)).toBeVisible();
        await expect(monthHeadings(page)).toHaveText([/^December 2026/, /^November 2026/]);

        const sidebar = page.locator('.shell-sidebar');
        await expect(sidebar.getByRole('link', { name: /Archive/ })).toBeVisible();
        await expect(sidebar.getByRole('link', { name: /All finished/ })).toHaveCount(0);

        await panel(page).getByRole('link', { name: 'Full details in the Archive ›' }).click();
        await expect(page).toHaveURL(/#archived$/);
        await expect(page.locator('[data-tab-panel="archived"]')).toBeVisible();
    });
});
