const { test, expect, waitForAppReady } = require('./fixtures');

/**
 * The book selector dropdown stays inside the viewport (#234), including after late results make
 * it taller, in both of its modes: mounted on <body> (curriculum prompts) and inside a drawer
 * (quest edit). Every test runs on phone (`phone` project) and desktop (`chrome` project).
 */

const SHEET = 'character-sheet.html';
const DROPDOWN = '.book-selector-dropdown';

function book(i) {
    return {
        id: `b${i}`, title: `Shelf Book ${i}`, author: 'A. Writer', cover: null, pageCount: 320,
        status: 'reading', type: 'physical', tags: [], dateAdded: '2026-12-01T00:00:00.000Z',
        dateCompleted: null, links: { questIds: [], curriculumPromptIds: [] }
    };
}

const PROMPT_IDS = Array.from({ length: 25 }, (_, i) => `p${i + 1}`);

function state(bookCount, moreCurriculums = {}) {
    return {
        books: Object.fromEntries(Array.from({ length: bookCount }, (_, i) => [`b${i + 1}`, book(i + 1)])),
        activeAssignments: [{
            id: 'q1', type: '♥ Organize the Stacks', prompt: 'Fantasy: Read a fantasy book', book: '', bookId: null,
            month: 'December', year: '2026', dateAdded: '2026-12-01T00:00:00.000Z',
            rewards: { xp: 0, dollars: 0, items: [] }, buffs: [], notes: ''
        }],
        exchangeProgram: {
            curriculums: {
                c1: {
                    id: 'c1', name: 'Bingo', type: 'bingo', boardPromptIds: PROMPT_IDS,
                    categories: {
                        cat1: {
                            id: 'cat1', name: 'Board',
                            prompts: Object.fromEntries(PROMPT_IDS.map((id) => [id, { id, text: id, bookId: null, completedAt: null }]))
                        }
                    }
                },
                ...moreCurriculums
            }
        },
        bookTidy: { status: 'done', postponedAt: null, completedAt: '2026-12-01T00:00:00.000Z', removedBooks: {} },
    };
}

async function open(page, section, bookCount, moreCurriculums) {
    await page.addInitScript((data) => {
        if (sessionStorage.getItem('book-selector-spec-seeded')) return;
        sessionStorage.setItem('book-selector-spec-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '20');
        for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
    }, state(bookCount, moreCurriculums));
    await page.goto(`${SHEET}#${section}`);
    await waitForAppReady(page);
}

/** Body mode: the last bingo cell's button, at the right edge, `margin` px above the bottom edge. */
async function bodyTrigger(page, margin) {
    const trigger = page.locator('[data-prompt-id="p25"] .book-selector-trigger');
    await expect(trigger).toBeVisible();
    // Room to scroll the last row anywhere.
    await page.addStyleTag({ content: 'body { padding-bottom: 1500px !important; }' });
    await placeAboveBottom(page, trigger, margin);
    return trigger;
}

/** Container mode: the quest edit drawer's button, moved to the right edge, `margin` px above the bottom. */
async function drawerTrigger(page, margin) {
    await page.locator('[data-tab-panel="quests"] .edit-quest-btn').first().click();
    const drawer = page.locator('#quest-edit-drawer');
    await expect(drawer).toBeVisible();
    await drawer.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const container = page.locator('#edit-quest-book-selector-container');
    await container.evaluate((el) => {
        // Room to scroll either way inside the drawer, and the button at its right edge.
        const row = el.closest('.form-row');
        row.style.marginTop = '900px';
        row.style.marginBottom = '1500px';
        el.style.alignSelf = 'flex-end';
    });
    const trigger = container.locator('.book-selector-trigger');
    await placeAboveBottom(page, trigger, margin);
    return trigger;
}

async function placeAboveBottom(page, trigger, margin) {
    const { height } = page.viewportSize();
    // Late renders above the button can push it: scroll, let it settle, retry until it stays put.
    await expect(async () => {
        await trigger.evaluate((el, m) => {
            (el.closest('.quest-edit-body') || window).scrollBy(0, el.getBoundingClientRect().bottom - (window.innerHeight - m));
        }, margin);
        await page.waitForTimeout(150);
        const box = await trigger.boundingBox();
        expect(Math.abs(box.y + box.height - (height - margin))).toBeLessThanOrEqual(2);
    }).toPass({ timeout: 10000 });
}

async function expectInViewport(page, locator) {
    const box = await locator.boundingBox();
    const { width, height } = page.viewportSize();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    return box;
}

/** The option's centre is the option itself: not off screen, clipped or covered. */
async function expectHittable(locator) {
    expect(await locator.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!top && el.contains(top);
    })).toBe(true);
}

/** Scroll the dropdown's own list to its end; the last option is then on screen and clickable. */
async function expectLastOptionReachable(page) {
    await page.locator(`${DROPDOWN} .book-selector-options-list`).evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const last = page.locator(`${DROPDOWN} button`).last();
    await expectInViewport(page, last);
    await expectHittable(last);
}

const MODES = [
    { name: 'body', section: 'external-curriculum', trigger: bodyTrigger, parent: 'body' },
    { name: 'drawer', section: 'quests', trigger: drawerTrigger, parent: '#edit-quest-book-selector-container' },
];

for (const mode of MODES) {
    test.describe(`${mode.name} mode`, () => {
        test('opens inside the viewport at the bottom right corner, with every option reachable', async ({ page }) => {
            await open(page, mode.section, 14);
            const trigger = await mode.trigger(page, 80);
            await trigger.click();
            const dropdown = page.locator(`${mode.parent} > ${DROPDOWN}`);
            await expect(dropdown).toBeVisible();
            const box = await expectInViewport(page, dropdown);
            // Above the button, not over it.
            expect(box.y + box.height).toBeLessThanOrEqual((await trigger.boundingBox()).y);
            await expectHittable(page.locator(`${DROPDOWN} .book-selector-search-input`));
            await expectLastOptionReachable(page);
        });

        test('stays inside the viewport when late online results make it taller', async ({ page }) => {
            let answer;
            const answered = new Promise((resolve) => { answer = resolve; });
            await page.route(/openlibrary\.org\/search/, async (route) => {
                await answered;
                await route.fulfill({
                    json: {
                        docs: Array.from({ length: 8 }, (_, i) => ({
                            key: `/works/OL${i}W`, title: `Online Result ${i + 1} with a rather long title that wraps`,
                            author_name: ['O. Author'], number_of_pages_median: 200
                        }))
                    }
                });
            });
            await open(page, mode.section, 1);
            const trigger = await mode.trigger(page, 80);
            await trigger.click();
            const dropdown = page.locator(DROPDOWN);
            await dropdown.locator('.book-selector-search-input').fill('zzz');
            await dropdown.getByRole('button', { name: 'Search online for "zzz"' }).click();
            await expect(dropdown.getByText('Searching…')).toBeVisible();
            const before = await expectInViewport(page, dropdown);

            answer();
            await expect(dropdown.locator('.book-selector-online-result')).toHaveCount(8);
            const after = await expectInViewport(page, dropdown);
            expect(after.height).toBeGreaterThan(before.height);
            // It grew away from the button, not over it.
            expect(after.y + after.height).toBeLessThanOrEqual((await trigger.boundingBox()).y);
            await expectLastOptionReachable(page);
        });

        test('scrolls inside itself when neither side has room, and follows a resize and a scroll', async ({ page }) => {
            const { width } = page.viewportSize();
            await page.setViewportSize({ width, height: 420 });
            await open(page, mode.section, 14);
            const trigger = await mode.trigger(page, 190);
            await trigger.click();
            const dropdown = page.locator(DROPDOWN);
            await expect(dropdown).toBeVisible();
            await expectInViewport(page, dropdown);
            await expectLastOptionReachable(page);

            // A phone keyboard or a rotation leaves less height.
            await page.setViewportSize({ width, height: 300 });
            await expect(async () => { await expectInViewport(page, dropdown); }).toPass({ timeout: 3000 });
            await expectLastOptionReachable(page);

            await page.setViewportSize({ width, height: 700 });
            await trigger.evaluate((el) => (el.closest('.quest-edit-body') || window).scrollBy(0, 150));
            await expect(async () => {
                const box = await expectInViewport(page, dropdown);
                const button = await trigger.boundingBox();
                const gap = Math.min(Math.abs(box.y - (button.y + button.height)), Math.abs(button.y - (box.y + box.height)));
                expect(gap).toBeLessThanOrEqual(6);
            }).toPass({ timeout: 3000 });
        });
    });
}

test('drawer mode: Tab from the dropdown stays in the drawer and reaches its options', async ({ page }) => {
    await open(page, 'quests', 3);
    const trigger = await drawerTrigger(page, 80);
    await trigger.click();
    await expect(page.locator(`${DROPDOWN} .book-selector-search-input`)).toBeFocused();
    for (let i = 1; i <= 3; i += 1) {
        await page.keyboard.press('Tab');
        await expect(page.locator(`${DROPDOWN} .book-selector-option`).nth(i - 1)).toBeFocused();
    }
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.getElementById('quest-edit-drawer').contains(document.activeElement))).toBe(true);
});

test.describe('closing when the button goes away (body mode)', () => {
    async function openOnCurriculum(page) {
        await open(page, 'quests', 3);
        await page.evaluate(() => { window.location.hash = '#external-curriculum'; });
        const trigger = await bodyTrigger(page, 300);
        await trigger.click();
        await expect(page.locator(DROPDOWN)).toBeVisible();
        return trigger;
    }

    test('browser Back to another section closes it', async ({ page }) => {
        const trigger = await openOnCurriculum(page);
        await page.goBack();
        await expect(trigger).toBeHidden();
        await expect(page.locator(DROPDOWN)).toHaveCount(0);
    });

    test('choosing another section in the nav closes it', async ({ page }) => {
        const trigger = await openOnCurriculum(page);
        await page.locator('a[href*="#quests"]:visible').first().click();
        await expect(trigger).toBeHidden();
        await expect(page.locator(DROPDOWN)).toHaveCount(0);
    });

    test('removing the button closes it', async ({ page }) => {
        const trigger = await openOnCurriculum(page);
        await trigger.evaluate((el) => el.closest('.curriculum-bingo-cell').remove());
        await expect(page.locator(DROPDOWN)).toHaveCount(0);
    });
});

for (const mode of MODES) {
    test(`${mode.name} mode: scrolling the button out of view does not close it`, async ({ page }) => {
        await open(page, mode.section, 14);
        const trigger = await mode.trigger(page, 80);
        await trigger.click();
        await trigger.evaluate((el) => {
            const by = el.getBoundingClientRect().bottom + 60;
            (el.closest('.quest-edit-body') || window).scrollBy(0, by);
        });
        await expect.poll(async () => (await trigger.boundingBox()).y).toBeLessThan(0);
        await page.waitForTimeout(100);
        await expect(page.locator(DROPDOWN)).toBeVisible();
        await expectInViewport(page, page.locator(DROPDOWN));
    });

    for (const how of ['mouse', 'Enter', 'Space', 'touch']) {
        test(`${mode.name} mode: opening by ${how} keeps it open, and one outside press closes it`, async ({ page, hasTouch }) => {
            test.skip(how === 'touch' && !hasTouch, 'touch needs the phone project');
            await open(page, mode.section, 3);
            const trigger = await mode.trigger(page, 80);
            if (how === 'mouse') await trigger.click();
            else if (how === 'touch') await trigger.tap();
            else {
                await trigger.focus();
                await page.keyboard.press(how);
            }
            const dropdown = page.locator(DROPDOWN);
            await page.waitForTimeout(100);
            await expect(dropdown).toBeVisible();
            await expect(dropdown.locator('.book-selector-search-input')).toBeFocused();

            const outside = mode.name === 'drawer'
                ? page.locator('#quest-edit-header-title')
                : page.locator('[data-prompt-id="p21"] .curriculum-bingo-text');
            if (how === 'touch') await outside.tap();
            else await outside.click();
            await expect(dropdown).toHaveCount(0);
            if (mode.name === 'drawer') await expectFocusInDrawer(page);
        });
    }
}

async function expectFocusInDrawer(page) {
    expect(await page.evaluate(() => document.getElementById('quest-edit-drawer').contains(document.activeElement))).toBe(true);
}

test('drawer mode: picking a book keeps focus in the drawer', async ({ page }) => {
    await open(page, 'quests', 3);
    await (await drawerTrigger(page, 80)).click();
    await page.locator(`${DROPDOWN} .book-selector-option`).first().focus();
    await page.keyboard.press('Enter');
    await expect(page.locator(DROPDOWN)).toHaveCount(0);
    await expect(page.locator('#edit-quest-book-selector-container button').first()).toBeFocused();
});

test('drawer mode: Escape with the dropdown open returns focus to the edit button', async ({ page }) => {
    await open(page, 'quests', 3);
    await (await drawerTrigger(page, 80)).click();
    await expect(page.locator(`${DROPDOWN} .book-selector-search-input`)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator(DROPDOWN)).toHaveCount(0);
    await expect(page.locator('[data-tab-panel="quests"] .edit-quest-btn').first()).toBeFocused();
});

/**
 * The first book in the open dropdown, once its list stops changing. With Supabase configured the
 * list redraws when the household library fails to load, which would drop focus from an option.
 */
async function firstSettledOption(page) {
    await expect(page.locator(`${DROPDOWN} .book-selector-shelf-loading`)).toHaveCount(0);
    return page.locator(`${DROPDOWN} .book-selector-option`).first();
}

test.describe('body mode: picking a book keeps focus on the prompt', () => {
    /** A prompt list and a book club, beside the bingo board every other test uses. */
    const MORE_CURRICULUMS = {
        c2: {
            id: 'c2', name: 'List', type: 'prompt',
            categories: { cat2: { id: 'cat2', name: 'Cat', prompts: { list1: { id: 'list1', text: 'List prompt', bookId: null, completedAt: null } } } }
        },
        c3: { id: 'c3', name: 'Club', type: 'book-club', categories: {} }
    };

    const CASES = [
        { name: 'bingo cell', at: '[data-prompt-id="p25"] .book-selector' },
        { name: 'prompt list', at: '[data-prompt-id="list1"] .book-selector' },
        { name: 'book club', at: '.book-selector[data-curriculum-id="c3"]' },
    ];
    for (const { name, at } of CASES) {
        test(`${name}, from the keyboard, without scrolling`, async ({ page }) => {
            await open(page, 'external-curriculum', 3, MORE_CURRICULUMS);
            // No scroll anchoring: it shifts scrollY as the linked row grows, whatever focus does.
            await page.addStyleTag({ content: 'body { padding-bottom: 1500px !important; overflow-anchor: none; }' });
            const trigger = page.locator(`${at} .book-selector-trigger`);
            await placeAboveBottom(page, trigger, 300);
            await trigger.focus();
            await page.keyboard.press('Enter');
            await expect(page.locator(`${DROPDOWN} .book-selector-search-input`)).toBeFocused();
            const option = await firstSettledOption(page);
            // The library's Retry button comes before the books
            if (await page.locator(`${DROPDOWN} [data-action="retry-shelf"]`).count()) await page.keyboard.press('Tab');
            await page.keyboard.press('Tab');
            await expect(option).toBeFocused();
            const scrollBefore = await page.evaluate(() => window.scrollY);
            await page.keyboard.press('Enter');
            await expect(page.locator(DROPDOWN)).toHaveCount(0);
            await expect(page.locator('.book-selector-selected')).toHaveCount(1);
            await expect(page.locator(`${at} button`).first()).toBeFocused();
            expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
        });
    }
});

for (const how of ['mouse', 'Enter', 'touch']) {
    test(`body mode: opening another prompt's dropdown by ${how} closes the first and keeps focus in the second`, async ({ page, hasTouch }) => {
        test.skip(how === 'touch' && !hasTouch, 'touch needs the phone project');
        await open(page, 'external-curriculum', 1);
        // Two buttons in the last row, so the first dropdown (above its button) covers neither.
        const first = await bodyTrigger(page, 80);
        await first.click();
        await expect(page.locator(DROPDOWN)).toHaveCount(1);
        await page.locator(DROPDOWN).evaluate((el) => { el.dataset.first = '1'; });

        const second = page.locator('[data-prompt-id="p21"] .book-selector-trigger');
        if (how === 'mouse') await second.click();
        else if (how === 'touch') await second.tap();
        else {
            await second.focus();
            await page.keyboard.press('Enter');
        }
        await expect(page.locator(`${DROPDOWN}[data-first]`)).toHaveCount(0);
        await expect(page.locator(DROPDOWN)).toHaveCount(1);
        await expect(page.locator(`${DROPDOWN} .book-selector-search-input`)).toBeFocused();
    });
}

for (const mode of [
    { name: 'body', section: 'external-curriculum', trigger: bodyTrigger, at: '[data-prompt-id="p25"] .book-selector' },
    { name: 'drawer', section: 'quests', trigger: drawerTrigger, at: '#edit-quest-book-selector-container' },
]) {
    for (const key of ['Enter', 'Space']) {
        test(`${mode.name} mode: holding ${key} acts once, not again on the button that receives focus`, async ({ page }) => {
            /** One long press: keydown, one auto-repeat (a second would undo a toggle), keyup. */
            const hold = async () => {
                await page.keyboard.down(key);
                await page.keyboard.down(key);
                await page.keyboard.up(key);
            };
            await open(page, mode.section, 3);
            await (await mode.trigger(page, 300)).click();
            await (await firstSettledOption(page)).focus();
            await hold();
            const unlink = page.locator(`${mode.at} .book-selector-unlink`);
            const linkBook = page.locator(`${mode.at} .book-selector-trigger`);
            await expect(page.locator(DROPDOWN)).toHaveCount(0);
            await expect(page.locator(`${mode.at} .book-selector-selected-title`)).toHaveText(/Shelf Book/);
            await expect(page.locator(`${mode.at} button`).first()).toBeFocused();
            await expect(page.locator('.book-selector-tags-panel')).toHaveCount(0);

            // A fresh press works; held, it still doesn't go on to open the dropdown.
            await unlink.focus();
            await hold();
            await expect(linkBook).toBeFocused();
            await expect(page.locator(DROPDOWN)).toHaveCount(0);
            await page.keyboard.press(key);
            await expect(page.locator(DROPDOWN)).toHaveCount(1);
        });
    }
}

for (const key of ['Enter', 'Space']) {
    for (const bookId of [null, 'b1']) {
        test(`marking a prompt complete with ${key} held focuses its book button and does nothing more (${bookId ? 'linked book' : 'no book'})`, async ({ page }) => {
            await open(page, 'external-curriculum', 1, {
                c2: {
                    id: 'c2', name: 'List', type: 'prompt',
                    categories: { cat2: { id: 'cat2', name: 'Cat', prompts: { list1: { id: 'list1', text: 'List prompt', bookId, completedAt: null } } } }
                }
            });
            await page.addStyleTag({ content: 'body { padding-bottom: 1500px !important; overflow-anchor: none; }' });
            const row = page.locator('[data-prompt-id="list1"]').first();
            const complete = row.locator('.curriculum-prompt-complete-btn');
            await placeAboveBottom(page, complete, 300);
            await complete.focus();
            const scrollBefore = await page.evaluate(() => window.scrollY);
            await page.keyboard.down(key);
            await page.keyboard.down(key);
            await page.keyboard.up(key);

            await expect(row.locator('.curriculum-prompt-completed-badge')).toBeVisible();
            // Link Book, or for a linked book Tags & series (Unlink when Supabase isn't configured)
            await expect(row.locator('.book-selector button').first()).toBeFocused();
            await expect(row.locator('.book-selector-selected-title')).toHaveCount(bookId ? 1 : 0);
            await expect(page.locator('.book-selector-tags-panel')).toHaveCount(0);
            await expect(page.locator(DROPDOWN)).toHaveCount(0);
            expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

            // A fresh press works
            await page.keyboard.press(key);
            if (bookId) await expect(row.locator('.book-selector-tags-panel, .book-selector-trigger')).toBeVisible();
            else await expect(page.locator(DROPDOWN)).toHaveCount(1);
        });
    }
}
