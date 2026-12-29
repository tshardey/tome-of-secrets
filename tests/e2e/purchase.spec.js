const { test, expect } = require('./fixtures');

/**
 * ＋ → Log a purchase (layout overhaul stage 4): a Fund deduction from the quick actions, the
 * same write as the Character tab's Fund form. Phone (390x844, `phone` project) and desktop
 * (`chrome` project).
 */

const SHEET = 'character-sheet.html';

function onlyOn(testInfo, project) {
    test.skip(testInfo.project.name !== project, `${project} layout only`);
}

async function seedFund(page, cents) {
    await page.addInitScript((value) => {
        if (sessionStorage.getItem('purchase-spec-seeded')) return;
        sessionStorage.setItem('purchase-spec-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '20');
        localStorage.setItem('fundBalanceCents', JSON.stringify(value));
    }, cents);
}

const sheet = (page) => page.locator('#purchase-sheet');
const headerFund = (page) => page.locator('[data-stat="fund"]').first();

async function openFromPlus(page) {
    await page.getByRole('button', { name: 'Quick actions' }).click();
    await page.locator('#plus-sheet').getByRole('link', { name: /Log a purchase/ }).click();
    await expect(sheet(page)).toBeVisible();
}

test.describe('Log a purchase on the phone', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'phone'));

    test('logs a purchase from ＋, shows it in the receipt, and confirms an overdraft', async ({ page }) => {
        await seedFund(page, 4200);
        await page.goto(SHEET);
        await expect(page).toHaveURL(/#today$/);
        await expect(headerFund(page)).toHaveText('$42');

        // Last quick action, after "Add a book"
        await page.getByRole('button', { name: 'Quick actions' }).click();
        await expect(page.locator('#plus-sheet .quick-action__title'))
            .toHaveText(['Start a reading sprint', 'I finished a book', "Log today's atmosphere", 'Draw a quest', 'Add a book', 'Log a purchase']);
        await page.locator('#plus-sheet').getByRole('link', { name: /Log a purchase/ }).click();
        await expect(sheet(page)).toBeVisible();
        await expect(page.locator('#plus-sheet')).toBeHidden();

        await expect(sheet(page).locator('[data-purchase-balance]')).toHaveText('$42');
        const today = await page.evaluate(() => {
            const d = new Date();
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        });
        await expect(sheet(page).getByLabel('Date')).toHaveValue(today);
        await expect(sheet(page).getByLabel('Store')).toBeFocused();
        // Measure the settled sheet: while it slides up, rounding can make a 44px input read 43.99994px
        await sheet(page).evaluate((el) => Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished)));
        for (const label of ['Store', 'Amount', 'Date']) {
            const box = await sheet(page).getByLabel(label).boundingBox();
            expect(box.height).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
        }

        await sheet(page).getByLabel('Store').fill('Legendarium');
        await sheet(page).getByLabel('Amount').fill('12.50');
        await sheet(page).getByRole('button', { name: 'Log purchase' }).click();
        await expect(sheet(page)).toBeHidden();
        await expect(headerFund(page)).toHaveText('$29.50');
        await expect(page).toHaveURL(/#today$/);

        await page.evaluate(() => { location.hash = '#character'; });
        const entry = page.locator('#fund-ledger .fund-ledger-entry');
        await expect(entry).toHaveCount(1);
        await expect(entry).toContainText('$12.50');
        await expect(entry).toContainText('Legendarium');

        // Overdraft: the same confirmation as the Fund form
        await openFromPlus(page);
        await sheet(page).getByLabel('Amount').fill('40');
        page.once('dialog', (dialog) => dialog.accept());
        await sheet(page).getByRole('button', { name: 'Log purchase' }).click();
        await expect(sheet(page)).toBeHidden();
        await expect(headerFund(page)).toHaveText('-$10.50');
        await expect(page.locator('#fund-ledger .fund-ledger-entry')).toHaveCount(2);
    });

    test('a declined overdraft keeps the sheet and what was typed', async ({ page }) => {
        await seedFund(page, 500);
        await page.goto(SHEET);
        await openFromPlus(page);
        await sheet(page).getByLabel('Store').fill('Legendarium');
        await sheet(page).getByLabel('Amount').fill('20');
        page.once('dialog', (dialog) => dialog.dismiss());
        await sheet(page).getByRole('button', { name: 'Log purchase' }).click();
        await expect(sheet(page)).toBeVisible();
        await expect(sheet(page).getByLabel('Amount')).toHaveValue('20');
        await expect(headerFund(page)).toHaveText('$5');
    });
});

test.describe('Log a purchase on desktop', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'chrome'));

    test('an invalid amount shows the inline error and writes nothing', async ({ page }) => {
        await seedFund(page, 4200);
        await page.goto(SHEET);
        // The sheet is wired during the async character-sheet init; the Fund form renders after it.
        await expect(page.locator('#fund-balance')).toHaveValue('42');
        // Desktop has no ＋ button yet (desktop polish is a later stage): ask as ＋ does.
        await page.evaluate(() => window.dispatchEvent(new CustomEvent('tos:logPurchase', { detail: { handled: false } })));
        await expect(sheet(page)).toBeVisible();
        // A centred dialog, not a bottom sheet
        const panel = await sheet(page).locator('.sheet__panel').boundingBox();
        const viewport = page.viewportSize();
        expect(panel.y + panel.height).toBeLessThan(viewport.height);
        await sheet(page).getByLabel('Amount').fill('abc');
        await sheet(page).getByLabel('Amount').press('Enter');
        await expect(sheet(page).getByRole('alert')).toHaveText('Enter an amount greater than $0.');
        await expect(sheet(page)).toBeVisible();
        await expect(headerFund(page)).toHaveText('$42');
    });
});
