const { test, expect, waitForAppReady } = require('./fixtures');
const { mockLibrary, answer, libraryRow } = require('./helpers/mockLibrary');

/**
 * Keyboard focus stays nearby when a curriculum action re-renders the list (#234): deletes, adds and
 * Randomize Board, and the dialog that asks before deleting a curriculum or category. Every test runs on phone (`phone` project) and desktop (`chrome` project).
 */

const prompts = (ids) => Object.fromEntries(ids.map((id) => [id, { id, text: `Prompt ${id}`, bookId: null, completedAt: null }]));
const category = (id, promptIds) => ({ id, name: `Category ${id}`, prompts: prompts(promptIds) });

const LONG = Array.from({ length: 30 }, (_, i) => `long${i + 1}`);
const CURRICULUMS = {
    list: {
        id: 'list', name: 'List', type: 'prompt',
        categories: { cat1: category('cat1', ['a', 'b', 'c']), cat2: category('cat2', ['d']), cat3: category('cat3', LONG) }
    },
    club: { id: 'club', name: 'Club', type: 'book-club', categories: { cat4: category('cat4', ['e', 'f']) } },
    bingo: { id: 'bingo', name: 'Bingo', type: 'bingo', boardPromptIds: ['g', 'h'], categories: { cat5: category('cat5', ['g', 'h']) } }
};

async function open(page, { books = {}, curriculums = CURRICULUMS } = {}) {
    await page.addInitScript((data) => {
        if (sessionStorage.getItem('curriculum-focus-seeded')) return;
        sessionStorage.setItem('curriculum-focus-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '20');
        localStorage.setItem('exchangeProgram', JSON.stringify({ curriculums: data.curriculums }));
        localStorage.setItem('books', JSON.stringify(data.books));
        localStorage.setItem('bookTidy', JSON.stringify({
            status: 'done', postponedAt: null, completedAt: '2026-12-01T00:00:00.000Z', removedBooks: {}
        }));
    }, { books, curriculums });
    await page.goto('character-sheet.html#external-curriculum');
    await waitForAppReady(page);
    // Room to scroll, so a shorter list never moves the page; no anchoring, which shifts scrollY itself.
    await page.addStyleTag({ content: 'body { padding-bottom: 1500px !important; overflow-anchor: none; }' });
}

/** One long press: keydown, two auto-repeats, keyup. */
async function hold(page, key) {
    for (let i = 0; i < 3; i += 1) await page.keyboard.down(key);
    await page.keyboard.up(key);
}

/** The curriculums saved in IndexedDB. Saving is asynchronous, so poll this before a reload. */
const savedCurriculums = (page) => page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('tomeOfSecrets');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
        const get = open.result.transaction('state').objectStore('state').get('exchangeProgram');
        get.onerror = () => reject(get.error);
        get.onsuccess = () => {
            open.result.close();
            resolve(get.result?.curriculums);
        };
    };
}));

const scrollY = (page) => page.evaluate(() => window.scrollY);

/** Put a control mid-screen and focus it. */
async function focusMidScreen(locator) {
    await locator.evaluate((el) => {
        el.scrollIntoView({ block: 'center' });
        el.focus({ preventScroll: true });
    });
    await expect(locator).toBeFocused();
}

/** Focused, on screen between the header and the phone's bottom bar, and outlined in the site's gold. */
async function expectVisiblyFocused(page, locator) {
    await expect(locator).toBeFocused();
    const box = await locator.boundingBox();
    const header = await page.locator('.site-header').boundingBox();
    const bar = page.locator('.bottom-bar');
    const bottom = await bar.isVisible() ? (await bar.boundingBox()).y : page.viewportSize().height;
    expect(box.y).toBeGreaterThanOrEqual(header.y + header.height);
    expect(box.y + box.height).toBeLessThanOrEqual(bottom);
    expect(await locator.evaluate((el) => {
        const { outlineStyle, outlineColor } = getComputedStyle(el);
        return `${outlineStyle} ${outlineColor}`;
    })).toBe('solid rgb(184, 159, 98)');
}

const row = (page, id) => page.locator(`.curriculum-prompt-row[data-prompt-id="${id}"]`);
const categoryHeader = (page, id) => page.locator(`.curriculum-category-block[data-category-id="${id}"] > .curriculum-category-header`);
const cardHeader = (page, id) => page.locator(`.curriculum-card[data-curriculum-id="${id}"] > .curriculum-card-header`);

const deletePrompt = (page, id) => row(page, id).locator('.curriculum-delete-prompt-btn');
const deleteCategory = (page, id) => categoryHeader(page, id).locator('.curriculum-delete-category-btn');
const deleteCurriculum = (page, id) => cardHeader(page, id).locator('.curriculum-delete-curriculum-btn');

const dialog = (page) => page.locator('.tos-confirm-dialog');
const cancelButton = (page) => page.locator('.tos-confirm-cancel');
const confirmButton = (page) => page.locator('.tos-confirm-confirm');

/** Confirm the open delete dialog from the keyboard, with one long press. */
async function confirmWithKey(page, key) {
    // The long press that opened it did nothing more
    await expect(dialog(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(cancelButton(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(confirmButton(page)).toBeFocused();
    await hold(page, key);
    await expect(dialog(page)).toHaveCount(0);
}

const DELETES = [
    { name: 'prompt, to the next one', button: (p) => deletePrompt(p, 'b'), target: (p) => row(p, 'c'), all: '.curriculum-prompt-row' },
    { name: 'last prompt of a category, to the one before', button: (p) => deletePrompt(p, 'c'), target: (p) => row(p, 'b'), all: '.curriculum-prompt-row' },
    { name: 'only prompt, to its category', button: (p) => deletePrompt(p, 'd'), target: (p) => categoryHeader(p, 'cat2'), all: '.curriculum-prompt-row' },
    { name: 'club book, to the next one', button: (p) => deletePrompt(p, 'e'), target: (p) => row(p, 'f'), all: '.curriculum-prompt-row' },
    { name: 'category, to the next one', button: (p) => deleteCategory(p, 'cat1'), target: (p) => categoryHeader(p, 'cat2'), all: '.curriculum-category-block', asks: true },
    { name: 'curriculum, to the next one', button: (p) => deleteCurriculum(p, 'club'), target: (p) => cardHeader(p, 'bingo'), all: '.curriculum-card', asks: true }
];

for (const key of ['Enter', 'Space']) {
    for (const { name, button, target, all, asks } of DELETES) {
        test(`deleting a ${name} (${key} held)`, async ({ page }) => {
            await open(page);
            const count = await page.locator(all).count();
            await focusMidScreen(button(page));
            const before = await scrollY(page);
            await hold(page, key);
            if (asks) {
                await expect(page.locator(all)).toHaveCount(count);
                await confirmWithKey(page, key);
            }
            await expect(dialog(page)).toHaveCount(0);
            await expectVisiblyFocused(page, target(page));
            await expect(page.locator(all)).toHaveCount(count - 1);
            expect(await scrollY(page)).toBe(before);
            // Tab goes on into the row or header it landed on
            await page.keyboard.press('Tab');
            expect(await target(page).evaluate((el) => el !== document.activeElement && el.contains(document.activeElement))).toBe(true);
        });
    }
}

test('deleting everything ends on the section heading, on screen', async ({ page }) => {
    await open(page);
    for (const id of ['bingo', 'club']) {
        await focusMidScreen(deleteCurriculum(page, id));
        await page.keyboard.press('Enter');
        await confirmWithKey(page, 'Enter');
    }
    // The previous curriculum's header is above its long list
    await expectVisiblyFocused(page, cardHeader(page, 'list'));
    await focusMidScreen(deleteCurriculum(page, 'list'));
    await page.keyboard.press('Enter');
    await confirmWithKey(page, 'Enter');
    await expectVisiblyFocused(page, page.locator('#external-curriculum-list-title'));
});

test('deleting with a click or tap does not scroll to a header out of view', async ({ page, hasTouch }) => {
    await open(page);
    const button = deleteCurriculum(page, 'bingo');
    await focusMidScreen(deleteCurriculum(page, 'club'));
    await page.keyboard.press('Enter');
    await confirmWithKey(page, 'Enter');
    // Now last, after a list much taller than the screen
    await focusMidScreen(button);
    // Playwright may scroll the button back to the middle first, so measure when the click arrives
    await page.evaluate(() => {
        window.addEventListener('click', () => { window.scrollYAtClick = window.scrollY; }, { capture: true, once: true });
    });
    await (hasTouch ? button.tap() : button.click());
    await (hasTouch ? confirmButton(page).tap() : confirmButton(page).click());
    await expect(cardHeader(page, 'list')).toBeFocused();
    await expect(cardHeader(page, 'list')).not.toBeInViewport();
    expect(await scrollY(page)).toBe(await page.evaluate(() => window.scrollYAtClick));
});

const ADDS = [
    { name: 'a category', card: 'list', field: '.curriculum-add-category-input', button: '.curriculum-add-category-btn', added: '.curriculum-category-block' },
    { name: 'prompts to a list', card: 'list', field: '#curriculum-add-prompts-cat2', button: '.curriculum-add-prompts-btn[data-category-id="cat2"]', added: '.curriculum-prompt-row' },
    { name: 'prompts to a bingo board', card: 'bingo', field: '.curriculum-bingo-add-textarea', button: '.curriculum-bingo-add-btn', added: '.curriculum-bingo-cell[data-prompt-id]' }
];

for (const { name, card, field, button, added } of ADDS) {
    const setUp = async (page) => {
        await open(page);
        const at = page.locator(`.curriculum-card[data-curriculum-id="${card}"]`);
        if (field.includes('cat2')) await at.locator('.curriculum-add-prompts-toggle-btn[data-category-id="cat2"]').click();
        await at.locator(field).fill('First');
        return { at, count: await at.locator(added).count() };
    };

    for (const key of ['Enter', 'Space']) {
        test(`adding ${name} goes back to the field for another (${key} held)`, async ({ page }) => {
            const { at, count } = await setUp(page);
            await focusMidScreen(at.locator(button));
            const before = await scrollY(page);
            await hold(page, key);
            await expect(at.locator(added)).toHaveCount(count + 1);
            await expect(at.locator(field)).toBeFocused();
            await expect(at.locator(field)).toBeInViewport();
            // The held key typed nothing
            await expect(at.locator(field)).toHaveValue('');
            expect(await scrollY(page)).toBe(before);

            await page.keyboard.type('Second one');
            await expect(at.locator(field)).toHaveValue('Second one');
            await page.keyboard.press('Tab');
            await expect(at.locator(button)).toBeFocused();
            await page.keyboard.press(key);
            await expect(at.locator(added)).toHaveCount(count + 2);
        });
    }

    test(`adding ${name} by touch does not focus the text field`, async ({ page, hasTouch }) => {
        test.skip(!hasTouch, 'touch needs the phone project');
        const { at, count } = await setUp(page);
        await at.locator(button).tap();
        await expect(at.locator(added)).toHaveCount(count + 1);
        await expect(at.locator(button)).toBeFocused();
    });
}

for (const key of ['Enter', 'Space']) {
    test(`Randomize Board keeps focus and shuffles once (${key} held)`, async ({ page }) => {
        await open(page);
        const button = page.locator('.curriculum-bingo-randomize-btn');
        await focusMidScreen(button);
        await button.evaluate((el) => { el.dataset.old = '1'; });
        await page.evaluate(() => {
            window.shuffles = 0;
            new MutationObserver(() => { window.shuffles += 1; })
                .observe(document.getElementById('external-curriculum-list'), { childList: true });
        });
        const before = await scrollY(page);
        await page.keyboard.down(key);
        await page.keyboard.up(key);
        await expect(page.locator('.curriculum-bingo-randomize-btn:not([data-old])')).toBeFocused();
        const once = await page.evaluate(() => window.shuffles);
        await hold(page, key);
        await expect(button).toBeFocused();
        expect(await page.evaluate(() => window.shuffles)).toBe(once * 2);
        expect(await scrollY(page)).toBe(before);
    });
}

function addCategoryButton(page) {
    return page.locator('.curriculum-card[data-curriculum-id="list"] .curriculum-add-category-btn');
}

const NAMES = [
    {
        kind: 'curriculum', header: (p) => cardHeader(p, 'list'), field: '.curriculum-name-input-inline',
        savedName: (curriculums) => curriculums?.list.name,
        before: (p) => cardHeader(p, 'list').locator('.curriculum-collapse-toggle'), after: (p) => deleteCurriculum(p, 'list')
    },
    {
        kind: 'category', header: (p) => categoryHeader(p, 'cat1'), field: '.curriculum-category-name-input-inline',
        savedName: (curriculums) => curriculums?.list.categories.cat1.name,
        before: (p) => addCategoryButton(p), after: (p) => categoryHeader(p, 'cat1').locator('.curriculum-add-prompts-toggle-btn')
    }
];

for (const { kind, header, field, savedName, before, after } of NAMES) {
    for (const edited of [false, true]) {
        const change = edited ? 'edited' : 'unchanged';

        test(`Tab and Shift+Tab leave an ${change} ${kind} name for the next control, and it is saved`, async ({ page }) => {
            await open(page);
            const input = header(page).locator(field);
            const original = await input.inputValue();
            const label = await header(page).getAttribute('aria-label');
            for (const [key, target, suffix] of [['Tab', after(page), ' one'], ['Shift+Tab', before(page), ' two']]) {
                await focusMidScreen(input);
                await page.keyboard.press('End');
                if (edited) await page.keyboard.type(suffix);
                const scroll = await scrollY(page);
                await page.keyboard.press(key);
                await expect(target).toBeFocused();
                expect(await scrollY(page)).toBe(scroll);
            }
            const name = edited ? `${original} one two` : original;
            await expect(header(page)).toHaveAttribute('aria-label', label.replace(original, name));
            await expect.poll(async () => savedName(await savedCurriculums(page))).toBe(name);
            await page.reload();
            await waitForAppReady(page);
            await expect(input).toHaveValue(name);
        });

        for (const { name, button, activated } of [
            { name: 'the collapse toggle', button: (p) => cardHeader(p, 'list').locator('.curriculum-collapse-toggle'), activated: (p) => expect(p.locator('.curriculum-card[data-curriculum-id="list"]')).toHaveClass(/collapsed/) },
            { name: 'show add prompts', button: (p) => categoryHeader(p, 'cat1').locator('.curriculum-add-prompts-toggle-btn'), activated: (p) => expect(p.locator('#curriculum-add-prompts-cat1')).toBeVisible() },
            { name: 'delete category', button: (p) => deleteCategory(p, 'cat1'), activated: async (p) => {
                // It names the category as just edited
                const name = await categoryHeader(p, 'cat1').locator('input').inputValue();
                await expect(dialog(p).locator('h2')).toHaveText(`Delete category “${name}”?`);
            } },
            { name: 'mark complete', button: (p) => row(p, 'a').locator('.curriculum-prompt-complete-btn'), activated: (p) => expect(row(p, 'a').locator('.curriculum-prompt-completed-badge')).toBeVisible() },
            { name: 'Link Book', button: (p) => row(p, 'a').locator('.book-selector-trigger'), activated: (p) => expect(p.locator('.book-selector-dropdown')).toHaveCount(1) }
        ]) {
            test(`one click or tap from an ${change} ${kind} name activates ${name}`, async ({ page, hasTouch }) => {
                await open(page);
                const input = header(page).locator(field);
                await focusMidScreen(input);
                // Both on screen, whichever is higher: their midpoint goes mid-screen
                await button(page).evaluate((el) => {
                    const middle = (r) => r.top + r.height / 2;
                    const between = (middle(el.getBoundingClientRect()) + middle(document.activeElement.getBoundingClientRect())) / 2;
                    window.scrollBy(0, between - window.innerHeight / 2);
                });
                if (edited) await page.keyboard.type('New ');
                const value = await input.inputValue();
                // Raw events: locator.click() may scroll or retry
                const box = await button(page).boundingBox();
                const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
                expect(await button(page).evaluate((el, at) => el.contains(document.elementFromPoint(at[0], at[1])), [x, y])).toBe(true);
                if (hasTouch) {
                    await page.touchscreen.tap(x, y);
                } else {
                    await page.mouse.move(x, y);
                    await page.mouse.down();
                    await page.waitForTimeout(80);
                    await page.mouse.up();
                }
                await activated(page);
                if (await input.count()) await expect(input).toHaveValue(value);
            });
        }
    }
}

test('Tab out of a blanked curriculum name puts the saved name back', async ({ page }) => {
    await open(page);
    const input = cardHeader(page, 'list').locator('.curriculum-name-input-inline');
    await focusMidScreen(input);
    await input.fill('  ');
    await page.keyboard.press('Tab');
    await expect(deleteCurriculum(page, 'list')).toBeFocused();
    await expect(input).toHaveValue('List');
});

/** A curriculum linked to a saved shelf book whose title the library load changes, which re-renders the list. */
async function openWhileLibraryLoads(page) {
    const id = '00000000-0000-4000-8000-000000000001';
    await mockLibrary(page, [libraryRow(id, 'New Title')]);
    const curriculums = structuredClone(CURRICULUMS);
    curriculums.list.categories.cat1.prompts.c.bookId = 'shelf1';
    await open(page, {
        curriculums,
        books: {
            shelf1: {
                id: 'shelf1', title: 'Old Title', author: 'A. Writer', cover: null, pageCount: 320, status: 'reading',
                type: 'shelf', libraryBookId: id, tags: [], dateAdded: '2026-12-01T00:00:00.000Z', dateCompleted: null,
                links: { questIds: [], curriculumPromptIds: ['c'] }
            }
        }
    });
    await expect(row(page, 'c').locator('.book-selector-selected-title')).toHaveText('Old Title');
    return async () => {
        await answer(page, 'ready');
        await expect(row(page, 'c').locator('.book-selector-selected-title')).toHaveText('New Title');
    };
}

for (const { name, button, target } of [
    { name: 'row', button: (p) => deletePrompt(p, 'a'), target: (p) => row(p, 'b') },
    { name: 'header', button: (p) => deletePrompt(p, 'd'), target: (p) => categoryHeader(p, 'cat2') }
]) {
    test(`a library load that updates a saved book keeps focus on the ${name} a delete moved it to`, async ({ page }) => {
        const finishLoading = await openWhileLibraryLoads(page);
        await focusMidScreen(button(page));
        await page.keyboard.press('Enter');
        await expect(target(page)).toBeFocused();
        const before = await scrollY(page);
        await finishLoading();
        await expectVisiblyFocused(page, target(page));
        expect(await scrollY(page)).toBe(before);
    });
}

test('a library load that updates a saved book keeps focus on its Unlink button', async ({ page }) => {
    const finishLoading = await openWhileLibraryLoads(page);
    const unlink = row(page, 'c').locator('.book-selector-unlink');
    await focusMidScreen(unlink);
    await finishLoading();
    await expect(unlink).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(row(page, 'c').locator('.book-selector-trigger')).toBeFocused();
});

test('a library load that updates a saved book does not interrupt typing a name', async ({ page }) => {
    const finishLoading = await openWhileLibraryLoads(page);
    const input = categoryHeader(page, 'cat1').locator('.curriculum-category-name-input-inline');
    await focusMidScreen(input);
    await page.keyboard.press('Home');
    await page.keyboard.type('My ');
    await finishLoading();
    await expect(input).toBeFocused();
    await page.keyboard.type('own ');
    await expect(input).toHaveValue('My own Category cat1');
});

test('a library load that updates a saved book leaves focus outside the list alone', async ({ page }) => {
    const finishLoading = await openWhileLibraryLoads(page);
    const elsewhere = page.locator('#external-curriculum-name');
    await focusMidScreen(elsewhere);
    await finishLoading();
    await expect(elsewhere).toBeFocused();
});

const ASKS = [
    { kind: 'curriculum', button: (p) => deleteCurriculum(p, 'list'), all: '.curriculum-card' },
    { kind: 'category', button: (p) => deleteCategory(p, 'cat1'), all: '.curriculum-category-block' }
];

const CANCELS = {
    'Enter held on Cancel': async (page) => { await page.keyboard.press('Tab'); await hold(page, 'Enter'); },
    'Space held on Cancel': async (page) => { await page.keyboard.press('Tab'); await hold(page, 'Space'); },
    'Escape held': (page) => hold(page, 'Escape'),
    'a click or tap on Cancel': (page, hasTouch) => (hasTouch ? cancelButton(page).tap() : cancelButton(page).click()),
    'a click or tap on the backdrop': (page, hasTouch) => (hasTouch ? page.touchscreen.tap(8, 8) : page.mouse.click(8, 8))
};

for (const { kind, button, all } of ASKS) {
    for (const [how, cancel] of Object.entries(CANCELS)) {
        test(`not deleting a ${kind}: ${how}`, async ({ page, hasTouch }) => {
            await open(page);
            const count = await page.locator(all).count();
            await focusMidScreen(button(page));
            const before = await scrollY(page);
            await page.keyboard.press('Enter');
            await expect(dialog(page)).toBeFocused();
            await cancel(page, hasTouch);
            await expect(dialog(page)).toHaveCount(0);
            await expect(button(page)).toBeFocused();
            await expect(page.locator(all)).toHaveCount(count);
            expect(await scrollY(page)).toBe(before);
            // A fresh press asks again
            await page.keyboard.press('Enter');
            await expect(dialog(page)).toHaveCount(1);
        });
    }

    test(`a double click or tap on delete ${kind} asks once, even with Confirm opening under it`, async ({ page, hasTouch }) => {
        await open(page);
        const count = await page.locator(all).count();
        await button(page).click();
        const box = await confirmButton(page).boundingBox();
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        await cancelButton(page).click();
        await button(page).evaluate((el, at) => {
            Object.assign(el.style, { position: 'fixed', left: `${at[0] - 20}px`, top: `${at[1] - 15}px`, zIndex: 999 });
        }, [x, y]);
        expect(await button(page).evaluate((el, at) => el === document.elementFromPoint(at[0], at[1]), [x, y])).toBe(true);
        // Longer than a double click, so this one starts afresh
        await page.waitForTimeout(700);
        if (hasTouch) {
            await page.touchscreen.tap(x, y);
            await page.touchscreen.tap(x, y);
        } else {
            await page.mouse.dblclick(x, y);
        }
        await expect(dialog(page)).toHaveCount(1);
        // Not on Confirm, where Enter would delete
        await expect(dialog(page)).toBeFocused();
        await expect(page.locator(all)).toHaveCount(count);
        await page.keyboard.press('Escape');
        await expect(dialog(page)).toHaveCount(0);
        await expect(page.locator(all)).toHaveCount(count);
    });

    test(`a library load that re-renders the list leaves the delete ${kind} dialog alone`, async ({ page }) => {
        const finishLoading = await openWhileLibraryLoads(page);
        const count = await page.locator(all).count();
        await focusMidScreen(button(page));
        const before = await scrollY(page);
        await button(page).evaluate((el) => { el.dataset.old = '1'; });
        await page.keyboard.press('Enter');
        await page.keyboard.press('Tab');
        await finishLoading();
        await expect(page.locator('[data-old]')).toHaveCount(0);
        await expect(cancelButton(page)).toBeFocused();
        await hold(page, 'Enter');
        await expect(dialog(page)).toHaveCount(0);
        await expect(button(page)).toBeFocused();
        expect(await scrollY(page)).toBe(before);

        await page.keyboard.press('Enter');
        await confirmWithKey(page, 'Enter');
        await expect(page.locator(all)).toHaveCount(count - 1);
    });

    test(`the delete ${kind} dialog fits the screen with a very long name`, async ({ page }) => {
        const curriculums = structuredClone(CURRICULUMS);
        curriculums.list.name = 'W'.repeat(300);
        curriculums.list.categories.cat1.name = 'W'.repeat(300);
        await open(page, { curriculums });
        await button(page).click();
        await expect(dialog(page)).toBeInViewport({ ratio: 1 });
        expect(await dialog(page).evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
        for (const control of [cancelButton(page), confirmButton(page)]) {
            const box = await control.boundingBox();
            expect(box.height).toBeGreaterThan(43.9);
            expect(await control.evaluate((el, at) => el === document.elementFromPoint(at[0], at[1]), [box.x + box.width / 2, box.y + box.height - 2])).toBe(true);
        }
        // On a short screen it scrolls to its buttons
        await page.setViewportSize({ width: 390, height: 200 });
        await confirmButton(page).click();
        await expect(dialog(page)).toHaveCount(0);
    });
}

test('a double click or tap on Confirm does not delete the prompt behind it too', async ({ page, hasTouch }) => {
    await open(page);
    await deleteCategory(page, 'cat1').click();
    const box = await confirmButton(page).boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    // Every ✕ under the button, also once the list has re-rendered
    await page.addStyleTag({ content: `.curriculum-delete-prompt-btn { position: fixed !important; left: ${x - 15}px; top: ${y - 15}px; z-index: 999; }` });
    await page.waitForTimeout(700);
    if (hasTouch) {
        await page.touchscreen.tap(x, y);
        await page.touchscreen.tap(x, y);
    } else {
        await page.mouse.dblclick(x, y);
    }
    await expect(categoryHeader(page, 'cat1')).toHaveCount(0);
    await expect(page.locator('.curriculum-prompt-row')).toHaveCount(1 + LONG.length + 2);
    expect(await page.evaluate((at) => document.elementFromPoint(at[0], at[1]).className, [x, y])).toContain('curriculum-delete-prompt-btn');
});

test('Space in the delete dialog does not scroll the page behind it', async ({ page }) => {
    await open(page);
    await focusMidScreen(deleteCategory(page, 'cat1'));
    const before = await scrollY(page);
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeFocused();
    await hold(page, 'Space');
    // Smooth scrolling would have started by now
    await page.waitForTimeout(300);
    expect(await scrollY(page)).toBe(before);
    await expect(dialog(page)).toHaveCount(1);
});

test('confirming with a click or tap does not scroll, even if Delete was pressed from the keyboard', async ({ page, hasTouch }) => {
    await open(page);
    await focusMidScreen(deleteCurriculum(page, 'club'));
    await page.keyboard.press('Enter');
    await confirmWithKey(page, 'Enter');
    await focusMidScreen(deleteCurriculum(page, 'bingo'));
    const before = await scrollY(page);
    await page.keyboard.press('Enter');
    await (hasTouch ? confirmButton(page).tap() : confirmButton(page).click());
    await expect(cardHeader(page, 'list')).toBeFocused();
    expect(await scrollY(page)).toBe(before);
});

test('confirming from the keyboard shows the focused header, even if Delete was clicked', async ({ page }) => {
    await open(page);
    await focusMidScreen(deleteCurriculum(page, 'club'));
    await page.keyboard.press('Enter');
    await confirmWithKey(page, 'Enter');
    await deleteCurriculum(page, 'bingo').click();
    await confirmWithKey(page, 'Enter');
    // Above its long list, so it was out of view
    await expectVisiblyFocused(page, cardHeader(page, 'list'));
});
