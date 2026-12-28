const { test, expect } = require('./fixtures');

/**
 * The Finished sheet (layout overhaul stage 3) in a real browser: phone (390x844, `phone`
 * project) and desktop (`chrome` project). State is seeded into localStorage before the page
 * loads; the household library is never contacted (no shelf records, no sign-in).
 */

const SHEET = 'character-sheet.html';

function onlyOn(testInfo, project) {
    test.skip(testInfo.project.name !== project, `${project} layout only`);
}

function monthYear() {
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const now = new Date();
    return { month: months[now.getMonth()], year: String(now.getFullYear()) };
}

function book(id, title, extra = {}) {
    return {
        id, title, author: 'A. Writer', cover: null, pageCount: 320, status: 'reading', type: 'physical',
        tags: ['fantasy', 'celestial'], dateAdded: '2026-12-01T00:00:00.000Z', dateCompleted: null,
        links: { questIds: [], curriculumPromptIds: [] }, ...extra
    };
}

function quest(id, bookId, title, extra = {}) {
    return {
        id, type: '♥ Organize the Stacks', prompt: 'Fantasy: Read a fantasy book', book: title, bookId,
        ...monthYear(), dateAdded: '2026-12-01T00:00:00.000Z',
        rewards: { xp: 0, dollars: 0, items: [] }, buffs: [], notes: '', ...extra
    };
}

/** Seed once per test (a reload keeps what the page saved). */
async function seed(page, { books, active, equipped = [] }) {
    await page.addInitScript((data) => {
        if (sessionStorage.getItem('finish-spec-seeded')) return;
        sessionStorage.setItem('finish-spec-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '20');
        localStorage.setItem('books', JSON.stringify(data.books));
        localStorage.setItem('activeAssignments', JSON.stringify(data.active));
        localStorage.setItem('equippedItems', JSON.stringify(data.equipped));
    }, { books, active, equipped: equipped.map((name) => ({ name })) });
}

const ONE_BOOK = {
    books: { b1: book('b1', 'The Star Garden') },
    active: [quest('q1', 'b1', 'The Star Garden')],
    equipped: ['Celestial Koi Fish', 'Scatter Brain Scarab']
};

const sheet = (page) => page.locator('#finished-sheet');
const headerXp = async (page) => parseInt((await page.locator('[data-stat="xp"]').first().textContent()).split('/')[0], 10);
const totalLine = (page) => sheet(page).locator('[data-finished-total]');

test.describe('Finished sheet on the phone', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'phone'));

    test('finish from Today: edit, cancel discards, complete pays the previewed XP', async ({ page }) => {
        await seed(page, ONE_BOOK);
        await page.goto(SHEET);
        const finished = page.locator('#today-reading .finish-quest-btn[data-quest-id="q1"]');
        await expect(finished).toBeVisible();

        // 1. open the sheet
        await finished.click();
        await expect(sheet(page)).toBeVisible();
        await expect(sheet(page).locator('.finished-sheet__title')).toHaveText('The Star Garden');
        const before = await totalLine(page).textContent();

        // 2. remove a tag chip: the preview changes (Celestial Koi Fish pays on celestial)
        await sheet(page).locator('[data-finished-tags] .tag-chip[data-tag="celestial"]').click();
        await expect(totalLine(page)).not.toHaveText(before);

        // 3. Cancel, reopen: the tag is back (nothing saved)
        await sheet(page).locator('.sheet__footer').getByRole('button', { name: 'Cancel' }).click();
        await expect(sheet(page)).toBeHidden();
        await finished.click();
        await expect(sheet(page).locator('[data-finished-tags] .tag-chip[data-tag="celestial"]')).toBeVisible();
        await expect(totalLine(page)).toHaveText(before);

        // 4. Complete: the receipt shows; the quest is in Recently finished
        const xpTotal = parseInt(before.match(/\+(\d+) XP/)[1], 10);
        const xp0 = await headerXp(page);
        await sheet(page).getByRole('button', { name: 'Complete' }).click();
        await expect(sheet(page)).toBeHidden();
        await expect(page.locator('.calculation-receipt')).toBeVisible();
        await expect(page.locator('#today-recent')).toContainText('The Star Garden');

        // 5. the header XP grew by the preview's XP total
        await expect.poll(() => headerXp(page)).toBe(xp0 + xpTotal);
    });

    test('the sheet fits and Complete is reachable; chips are 44px tall', async ({ page }) => {
        // Measure the settled layout, not the slide-up animation
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await seed(page, ONE_BOOK);
        await page.goto(SHEET);
        await page.locator('#today-reading .finish-quest-btn').click();
        const complete = sheet(page).getByRole('button', { name: 'Complete' });
        await expect(complete).toBeVisible();
        const box = await complete.boundingBox();
        expect(box.y + box.height).toBeLessThanOrEqual(844);
        expect(box.height).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
        const chips = sheet(page).locator('.tag-chip');
        expect(await chips.count()).toBeGreaterThan(0);
        for (const chip of await chips.all()) {
            expect((await chip.boundingBox()).height).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
        }
        const { scrollWidth, clientWidth } = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
        }));
        expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    });

    test('＋ → I finished a book with two books on active quests shows the picker', async ({ page }) => {
        await seed(page, {
            books: { b1: book('b1', 'The Star Garden'), b2: book('b2', 'Salt and Silence', { tags: [] }) },
            active: [quest('q1', 'b1', 'The Star Garden'), quest('q2', 'b2', 'Salt and Silence')]
        });
        await page.goto(SHEET);
        await page.locator('.bottom-bar__plus').click();
        await page.locator('#plus-sheet').getByRole('link', { name: /I finished a book/ }).click();
        const picker = page.locator('#finish-picker-sheet');
        await expect(picker).toBeVisible();
        await expect(picker.locator('.finish-picker__item')).toHaveCount(2);
        await picker.getByRole('button', { name: /Salt and Silence/ }).click();
        await expect(picker).toBeHidden();
        await expect(sheet(page).locator('.finished-sheet__title')).toHaveText('Salt and Silence');
    });
});

test.describe('Finished sheet on desktop', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'chrome'));

    test('finish from a Quests card opens the dialog (max 560px) and the tag sheet', async ({ page }) => {
        await seed(page, ONE_BOOK);
        await page.goto(`${SHEET}#quests`);
        const finished = page.locator('#active-assignments-container .finish-quest-btn[data-quest-id="q1"]');
        await expect(finished).toHaveText('Finished');
        await finished.click();
        await expect(sheet(page)).toBeVisible();
        const panel = sheet(page).locator('.sheet__panel');
        expect((await panel.boundingBox()).width).toBeLessThanOrEqual(560);

        await sheet(page).getByRole('button', { name: 'Edit ›' }).click();
        const tagSheet = page.locator('#tag-sheet');
        await expect(tagSheet).toBeVisible();
        await tagSheet.locator('.tag-picker__search').fill('cozy');
        await tagSheet.locator('.tag-chip[data-tag="cozy"]').click();
        await tagSheet.getByRole('button', { name: 'Done' }).click();
        await expect(tagSheet).toBeHidden();
        await expect(sheet(page).locator('[data-finished-tags] .tag-chip[data-tag="cozy"]')).toBeVisible();
        // Escape on the Finished sheet discards: the book keeps its tags
        await page.keyboard.press('Escape');
        await expect(sheet(page)).toBeHidden();
        await finished.click();
        await expect(sheet(page).locator('[data-finished-tags] .tag-chip[data-tag="cozy"]')).toHaveCount(0);
    });
});
