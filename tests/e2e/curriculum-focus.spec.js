const { test, expect, waitForAppReady } = require('./fixtures');

/**
 * Keyboard focus stays nearby when a curriculum action re-renders the list (#234): deletes, adds and
 * Randomize Board. Every test runs on phone (`phone` project) and desktop (`chrome` project).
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

async function open(page) {
    await page.addInitScript((curriculums) => {
        if (sessionStorage.getItem('curriculum-focus-seeded')) return;
        sessionStorage.setItem('curriculum-focus-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '20');
        localStorage.setItem('exchangeProgram', JSON.stringify({ curriculums }));
        localStorage.setItem('bookTidy', JSON.stringify({
            status: 'done', postponedAt: null, completedAt: '2026-12-01T00:00:00.000Z', removedBooks: {}
        }));
    }, CURRICULUMS);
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

const DELETES = [
    { name: 'prompt, to the next one', button: (p) => deletePrompt(p, 'b'), target: (p) => row(p, 'c'), all: '.curriculum-prompt-row' },
    { name: 'last prompt of a category, to the one before', button: (p) => deletePrompt(p, 'c'), target: (p) => row(p, 'b'), all: '.curriculum-prompt-row' },
    { name: 'only prompt, to its category', button: (p) => deletePrompt(p, 'd'), target: (p) => categoryHeader(p, 'cat2'), all: '.curriculum-prompt-row' },
    { name: 'club book, to the next one', button: (p) => deletePrompt(p, 'e'), target: (p) => row(p, 'f'), all: '.curriculum-prompt-row' },
    { name: 'category, to the next one', button: (p) => deleteCategory(p, 'cat1'), target: (p) => categoryHeader(p, 'cat2'), all: '.curriculum-category-block' },
    { name: 'curriculum, to the next one', button: (p) => deleteCurriculum(p, 'club'), target: (p) => cardHeader(p, 'bingo'), all: '.curriculum-card' }
];

for (const key of ['Enter', 'Space']) {
    for (const { name, button, target, all } of DELETES) {
        test(`deleting a ${name} (${key} held)`, async ({ page }) => {
            await open(page);
            const count = await page.locator(all).count();
            await focusMidScreen(button(page));
            const before = await scrollY(page);
            await hold(page, key);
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
    }
    // The previous curriculum's header is above its long list
    await expectVisiblyFocused(page, cardHeader(page, 'list'));
    await focusMidScreen(deleteCurriculum(page, 'list'));
    await page.keyboard.press('Enter');
    await expectVisiblyFocused(page, page.locator('#external-curriculum-list-title'));
});

test('deleting with a click or tap does not scroll to a header out of view', async ({ page, hasTouch }) => {
    await open(page);
    const button = deleteCurriculum(page, 'bingo');
    await focusMidScreen(deleteCurriculum(page, 'club'));
    await page.keyboard.press('Enter');
    // Now last, after a list much taller than the screen
    await focusMidScreen(button);
    // Playwright may scroll the button back to the middle first, so measure when the click arrives
    await page.evaluate(() => {
        window.addEventListener('click', () => { window.scrollYAtClick = window.scrollY; }, { capture: true, once: true });
    });
    await (hasTouch ? button.tap() : button.click());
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
