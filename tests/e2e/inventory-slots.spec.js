const { test, expect, waitForAppReady } = require('./fixtures');
const { seed } = require('./helpers/heartRoom');
const { findOverflow } = require('./helpers/overflow');

/**
 * The passive slots on the Inventory section: each card says where its slot is, and any empty slot
 * can be filled first.
 */

const CAT = 'Tome-Bound Cat';
const DRAGON = 'Pocket Dragon';
const HEART_SLOT = 'familiar-slot-polish-grand-chandelier';
const VAULT_SLOT = 'familiar-slot-seal-cursed-vault';

const slot = (slotId, unlockedFrom) => ({ slotId, unlockedFrom, itemName: null, unlockedAt: '2026-12-01T00:00:00.000Z' });

const card = (page, slotId) => page.locator(`.passive-slot-card[data-slot-id="${slotId}"]`);
const list = (page, slotId) => card(page, slotId).getByLabel('Choose a familiar');
const putButton = (page, slotId) => card(page, slotId).getByRole('button', { name: 'Put it here' });
const stored = (page, key) => page.evaluate((name) => JSON.parse(localStorage.getItem(name)), key);

async function open(page) {
    await seed(page, {
        completed: ['polish-grand-chandelier', 'seal-cursed-vault', 'restore-grand-entrance'],
        extra: {
            inventoryItems: [{ name: CAT }, { name: DRAGON }, { name: 'Gilded Painting' }],
            passiveFamiliarSlots: [
                slot(HEART_SLOT, 'polish-grand-chandelier'),
                slot(VAULT_SLOT, 'seal-cursed-vault')
            ],
            passiveItemSlots: [slot('item-slot-restore-grand-entrance', 'restore-grand-entrance')]
        }
    });
    await page.goto('character-sheet.html#inventory');
    await waitForAppReady(page);
}

test('each card says which room its slot is in', async ({ page }) => {
    await open(page);
    await expect(card(page, HEART_SLOT)).toContainText('In the Heart of the Library, from Polish the Grand Chandelier');
    await expect(card(page, VAULT_SLOT)).toContainText('In the Cursed Tome, from Seal the Cursed Vault');
    // Both rooms are built, so neither card sends its familiar elsewhere.
    for (const id of [HEART_SLOT, VAULT_SLOT]) await expect(card(page, id)).not.toContainText('Can be shown in the Heart');
});

for (const [first, second] of [[HEART_SLOT, VAULT_SLOT], [VAULT_SLOT, HEART_SLOT]]) {
    test(`of two empty slots, ${first} can be filled first`, async ({ page }) => {
        await open(page);
        await list(page, first).selectOption(DRAGON);
        await putButton(page, first).click();

        await expect(card(page, first).getByRole('heading', { name: DRAGON })).toBeVisible();
        await expect(card(page, first)).toBeFocused();
        await expect(list(page, second).locator('option')).toHaveText(['-- Not chosen --', CAT]);
        await expect(page.locator('#inventory-list').getByRole('heading', { name: DRAGON })).toHaveCount(0);

        // Still so after a reload, and the list is not in the saved form.
        await expect.poll(async () => (await stored(page, 'passiveFamiliarSlots')).map(({ itemName }) => itemName))
            .toEqual(first === HEART_SLOT ? [DRAGON, null] : [null, DRAGON]);
        await page.reload();
        await waitForAppReady(page);
        await expect(card(page, first).getByRole('heading', { name: DRAGON })).toBeVisible();
        await expect(list(page, second)).toBeVisible();
        expect(Object.values(await stored(page, 'characterSheet'))).not.toContain(DRAGON);
    });
}

test('a double press fills the slot and leaves it filled', async ({ page }) => {
    await open(page);
    await list(page, VAULT_SLOT).selectOption(DRAGON);
    await putButton(page, VAULT_SLOT).dblclick();
    await expect(card(page, VAULT_SLOT).getByRole('heading', { name: DRAGON })).toBeVisible();
    await expect(page.locator('#equipped-items-list').getByRole('heading', { name: DRAGON })).toHaveCount(0);
});

test('works with the keyboard, and a held Enter does not undo it', async ({ page }) => {
    await open(page);
    await list(page, VAULT_SLOT).selectOption(CAT);
    await list(page, VAULT_SLOT).press('Tab');
    await expect(putButton(page, VAULT_SLOT)).toBeFocused();
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(card(page, VAULT_SLOT).getByRole('heading', { name: CAT })).toBeVisible();
});

const topOf = async (locator) => (await locator.boundingBox()).y;
/** Scroll until the top of `locator` is `y` px below the top of the screen, also at the end of the page. */
async function scrollToY(locator, y) {
    // While the section fades in, its buttons move, and Playwright's click would scroll again.
    await locator.page().waitForFunction(() => document.getAnimations().length === 0);
    await locator.page().addStyleTag({ content: 'body { padding-bottom: 1500px !important; }' });
    await locator.evaluate((el, top) => {
        window.scrollBy({ top: el.getBoundingClientRect().top - top, behavior: 'instant' });
    }, y);
    expect(Math.abs(await topOf(locator) - y)).toBeLessThanOrEqual(1);
}
/** Whether nothing, such as the site header, covers the middle of the element's upper edge. */
const topInSight = (locator) => locator.evaluate((el) => {
    const { left, width, top } = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(left + width / 2, top + 4));
});

test('"Choose a familiar first." is not hidden behind the header', async ({ page }) => {
    await open(page);
    await scrollToY(putButton(page, VAULT_SLOT), 130);
    await putButton(page, VAULT_SLOT).click();
    const message = card(page, VAULT_SLOT).getByRole('alert');
    await expect(message).toHaveText('Choose a familiar first.');
    await expect.poll(() => topInSight(message)).toBe(true);
});

for (const anchoring of [true, false]) {
    test.describe(`${anchoring ? 'With' : 'Without'} the browser's scroll anchoring`, () => {
        test.beforeEach(async ({ page }) => {
            await open(page);
            if (!anchoring) await page.addStyleTag({ content: '* { overflow-anchor: none !important; }' });
            await list(page, VAULT_SLOT).selectOption(DRAGON);
        });

        test('the filled card stays where it was', async ({ page }) => {
            await scrollToY(card(page, VAULT_SLOT), 177);
            const before = await topOf(card(page, VAULT_SLOT));
            await putButton(page, VAULT_SLOT).click();
            await expect(card(page, VAULT_SLOT).getByRole('heading', { name: DRAGON })).toBeVisible();
            await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
            expect(Math.abs(await topOf(card(page, VAULT_SLOT)) - before)).toBeLessThanOrEqual(2);
        });

        test('a card whose top was behind the header comes into sight', async ({ page }) => {
            await scrollToY(putButton(page, VAULT_SLOT), 130);
            await putButton(page, VAULT_SLOT).click();
            await expect(card(page, VAULT_SLOT).getByRole('heading', { name: DRAGON })).toBeVisible();
            await expect.poll(() => topInSight(card(page, VAULT_SLOT))).toBe(true);
        });
    });
}

for (const size of [{ width: 390, height: 650 }, { width: 320, height: 568 }]) {
    test(`fits a screen of ${size.width} px, with targets of 44 px`, async ({ page }) => {
        await page.setViewportSize(size);
        await open(page);
        // Measure at rest. While the section slides in, a box that lies across y = 4096 px, where the
        // browser's 32-bit coordinates get coarser, reads 43.9998 px for 44.
        await page.waitForFunction(() => document.getAnimations().length === 0);
        for (const target of [list(page, VAULT_SLOT), putButton(page, VAULT_SLOT)]) {
            const box = await target.boundingBox();
            expect(box.height).toBeGreaterThanOrEqual(44);
            expect(box.width).toBeGreaterThanOrEqual(44);
        }
        const overflow = await page.evaluate(({ find, width }) => {
            const run = new Function(`return ${find}`)();
            return run(document.querySelector('.rpg-passive-equipment-panel'), width);
        }, { find: findOverflow.toString(), width: size.width });
        expect(overflow).toEqual([]);
    });
}
