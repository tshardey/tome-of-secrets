const { test, expect, waitForAppReady } = require('./fixtures');
const { mockLibrary, answer, libraryRow } = require('./helpers/mockLibrary');

/**
 * The open book dropdown keeps keyboard focus when its list redraws (#234): the household library
 * loading or failing, and Retry. Signed in to a mocked library; phone and desktop, with the dropdown
 * on <body> (a curriculum prompt) and inside a drawer (quest edit).
 */

const DROPDOWN = '.book-selector-dropdown';
const LIBRARY = Array.from({ length: 15 }, (_, i) => libraryRow(`00000000-0000-4000-8000-0000000000${10 + i}`, `Household Volume ${10 + i}`));

const books = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`b${i + 1}`, {
    id: `b${i + 1}`, title: `Own Book ${i + 1}`, author: 'A. Writer', cover: null, pageCount: 320,
    status: 'reading', type: 'physical', tags: [], dateAdded: '2026-12-01T00:00:00.000Z',
    dateCompleted: null, links: { questIds: [], curriculumPromptIds: [] }
}]));

const MODES = [
    { mode: 'body', section: 'external-curriculum', at: '[data-prompt-id="p1"] .book-selector', elsewhere: '#external-curriculum-name' },
    { mode: 'drawer', section: 'quests', at: '#edit-quest-book-selector-container', elsewhere: '#edit-quest-notes' }
];

/** A dropdown open, with the library still loading. */
async function openDropdown(page, { mode, section, at }) {
    await mockLibrary(page, LIBRARY);
    await page.addInitScript((data) => {
        if (sessionStorage.getItem('book-selector-library-seeded')) return;
        sessionStorage.setItem('book-selector-library-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '20');
        for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
    }, {
        books,
        exchangeProgram: {
            curriculums: {
                c1: {
                    id: 'c1', name: 'List', type: 'prompt',
                    categories: { cat1: { id: 'cat1', name: 'Cat', prompts: { p1: { id: 'p1', text: 'One', bookId: null, completedAt: null } } } }
                }
            }
        },
        activeAssignments: [{
            id: 'q1', type: '♥ Organize the Stacks', prompt: 'Fantasy: Read a fantasy book', book: '', bookId: null,
            month: 'December', year: '2026', dateAdded: '2026-12-01T00:00:00.000Z',
            rewards: { xp: 0, dollars: 0, items: [] }, buffs: [], notes: ''
        }],
        bookTidy: { status: 'done', postponedAt: null, completedAt: '2026-12-01T00:00:00.000Z', removedBooks: {} }
    });
    await page.goto(`character-sheet.html#${section}`);
    await waitForAppReady(page);
    if (mode === 'drawer') {
        await page.locator('[data-tab-panel="quests"] .edit-quest-btn').first().click();
        const drawer = page.locator('#quest-edit-drawer');
        await expect(drawer).toBeVisible();
        await drawer.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    }
    const trigger = page.locator(`${at} .book-selector-trigger`);
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator(`${DROPDOWN} .book-selector-search-input`)).toBeFocused();
    await expect(page.locator(`${DROPDOWN} .book-selector-shelf-loading`)).toBeVisible();
}

const input = (page) => page.locator(`${DROPDOWN} .book-selector-search-input`);
const list = (page) => page.locator(`${DROPDOWN} .book-selector-options-list`);
const retry = (page) => page.locator(`${DROPDOWN} [data-action="retry-shelf"]`);
/** The library's answer is on screen: its books, or the Retry button. */
const settled = (page, how) => expect(how === 'ready' ? page.locator(`${DROPDOWN} [data-library-book-id]`).first() : retry(page)).toBeAttached();

/** The element's top edge, measured from the list's. */
const heightInList = (locator) => locator.evaluate((el) =>
    el.getBoundingClientRect().top - el.closest('.book-selector-options-list').getBoundingClientRect().top);

for (const where of MODES) {
    test.describe(`${where.mode} mode`, () => {
        for (const how of ['ready', 'fail']) {
            test(`the focused book keeps focus and stays put when the library answers (${how})`, async ({ page }) => {
                await openDropdown(page, where);
                for (let i = 0; i < 7; i += 1) await page.keyboard.press('Tab');
                const id = await page.evaluate(() => document.activeElement.getAttribute('data-book-id'));
                expect(id).toBeTruthy();
                const option = page.locator(`${DROPDOWN} [data-book-id="${id}"]`);
                const before = await heightInList(option);
                const pageBefore = await page.evaluate(() => window.scrollY);

                await answer(page, how);
                await settled(page, how);
                await expect(option).toBeFocused();
                await expect(option).toBeInViewport({ ratio: 0.9 });
                expect(Math.abs(await heightInList(option) - before)).toBeLessThanOrEqual(1);
                expect(await page.evaluate(() => window.scrollY)).toBe(pageBefore);

                // Still that book, on a fresh press
                await page.keyboard.press('Enter');
                await expect(page.locator(`${where.at} .book-selector-selected-title`)).toHaveText(books[id].title);
            });

            test(`search text, caret and scroll position survive the answer (${how})`, async ({ page }) => {
                await openDropdown(page, where);
                await input(page).fill('own');
                await input(page).evaluate((el) => el.setSelectionRange(1, 2));
                await list(page).evaluate((el) => { el.scrollTop = 150; });
                await answer(page, how);
                // The search matches no household book
                await expect(page.locator(`${DROPDOWN} .book-selector-shelf-loading`)).toHaveCount(0);
                await expect(input(page)).toBeFocused();
                expect(await input(page).evaluate((el) => [el.value, el.selectionStart, el.selectionEnd])).toEqual(['own', 1, 2]);
                expect(await list(page).evaluate((el) => el.scrollTop)).toBe(150);
            });

            test(`Retry from the keyboard goes to the search field, and stays there (${how})`, async ({ page }) => {
                await openDropdown(page, where);
                await answer(page, 'fail');
                await expect(retry(page)).toBeVisible();
                await page.keyboard.press('Tab');
                await expect(retry(page)).toBeFocused();
                await page.keyboard.press('Enter');
                await expect(page.locator(`${DROPDOWN} .book-selector-shelf-loading`)).toBeVisible();
                await expect(input(page)).toBeFocused();
                await page.keyboard.type('vol');
                await answer(page, how);
                await settled(page, how);
                await expect(input(page)).toBeFocused();
                await expect(input(page)).toHaveValue('vol');
            });

            test(`the answer does not pull focus back into the dropdown, open or closed (${how})`, async ({ page }) => {
                await openDropdown(page, where);
                await page.keyboard.press('Tab');
                const elsewhere = page.locator(where.elsewhere);
                await elsewhere.focus();
                await answer(page, how);
                await settled(page, how);
                await expect(elsewhere).toBeFocused();
                await elsewhere.click();
                await expect(page.locator(DROPDOWN)).toHaveCount(0);
                await expect(elsewhere).toBeFocused();
            });
        }

        test('Retry by touch keeps focus in the dropdown, not in the search field', async ({ page, hasTouch }) => {
            test.skip(!hasTouch, 'touch needs the phone project');
            await openDropdown(page, where);
            await answer(page, 'fail');
            await retry(page).tap();
            await expect(page.locator(`${DROPDOWN} .book-selector-shelf-loading`)).toBeVisible();
            await expect(list(page)).toBeFocused();
            await answer(page, 'ready');
            await settled(page, 'ready');
            await expect(list(page)).toBeFocused();
        });

        test('late online results leave the focused book alone, and choosing one goes to the book types', async ({ page }) => {
            let finish;
            const finished = new Promise((resolve) => { finish = resolve; });
            await page.route('https://www.googleapis.com/books/**', async (route) => {
                await finished;
                await route.fulfill({
                    json: { items: ['One', 'Two', 'Three'].map((n) => ({ id: n, volumeInfo: { title: `Own Online ${n}`, authors: ['A. Writer'] } })) },
                    headers: { 'access-control-allow-origin': '*' }
                });
            });
            await openDropdown(page, where);
            await answer(page, 'ready');
            await settled(page, 'ready');
            await input(page).fill('own');
            await page.keyboard.press('Enter');
            const option = page.locator(`${DROPDOWN} [data-book-id]`).nth(5);
            await option.focus();
            const before = await heightInList(option);
            finish();
            const result = page.locator(`${DROPDOWN} .book-selector-online-result`).nth(1);
            await expect(result).toBeAttached();
            await expect(option).toBeFocused();
            expect(Math.abs(await heightInList(option) - before)).toBeLessThanOrEqual(1);

            await result.focus();
            await page.keyboard.press('Enter');
            const type = page.locator(`${DROPDOWN} .book-selector-type-option`).first();
            await expect(type).toBeFocused();
            await expect(type).toBeInViewport({ ratio: 0.9 });
        });
    });
}
