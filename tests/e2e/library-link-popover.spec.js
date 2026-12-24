const { test, expect } = require('./fixtures');

/**
 * The Library 🔗 (Link quest) popover stays inside the viewport (#193): a card near the bottom
 * edge opens it above the button, so its options can be seen and clicked without scrolling.
 * Phone (390x844, `phone` project) and desktop (`chrome` project).
 */

const SHEET = 'character-sheet.html';

function book(i) {
    return {
        id: `b${i}`, title: `Shelf Book ${i}`, author: 'A. Writer', cover: null, pageCount: 320,
        status: 'reading', type: 'physical', tags: [], dateAdded: '2026-12-01T00:00:00.000Z',
        dateCompleted: null, links: { questIds: [], curriculumPromptIds: [] }
    };
}

function quest(id, prompt) {
    return {
        id, type: '♥ Organize the Stacks', prompt, book: '', bookId: null, month: 'December', year: '2026',
        dateAdded: '2026-12-01T00:00:00.000Z', rewards: { xp: 0, dollars: 0, items: [] }, buffs: [], notes: ''
    };
}

const STATE = {
    books: Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`b${i + 1}`, book(i + 1)])),
    activeAssignments: [
        quest('q1', 'Fantasy: Read a fantasy book'),
        quest('q2', 'Mystery: Read a mystery'),
        quest('q3', 'Romance: Read a romance'),
    ],
    // A returning player who already tidied their library (no tidy banner).
    bookTidy: { status: 'done', postponedAt: null, completedAt: '2026-12-01T00:00:00.000Z', removedBooks: {} },
};

async function seed(page) {
    await page.addInitScript((data) => {
        if (sessionStorage.getItem('link-popover-spec-seeded')) return;
        sessionStorage.setItem('link-popover-spec-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '20');
        for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
    }, STATE);
}

/** Scroll the page so a mid-list 🔗 button's bottom sits `margin` px above the viewport's bottom. */
async function linkButtonNearBottom(page, margin) {
    const buttons = page.locator('[data-tab-panel="library"] .library-link-quest-btn');
    await expect(buttons).toHaveCount(14);
    // Mid-list, so the page can scroll far enough either way.
    const button = buttons.nth(6);
    const { height } = page.viewportSize();
    // Sections above the cards render asynchronously and push them down: scroll, let it
    // settle, and retry until the button stays put.
    await expect(async () => {
        await button.evaluate((el, m) => {
            const r = el.getBoundingClientRect();
            window.scrollBy(0, r.bottom - (window.innerHeight - m));
        }, margin);
        await page.waitForTimeout(250);
        const box = await button.boundingBox();
        expect(Math.abs(box.y + box.height - (height - margin))).toBeLessThanOrEqual(2);
    }).toPass({ timeout: 10000 });
    return button;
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

/** The element at the option's centre is the option itself, so a normal click lands on it. */
async function expectHittable(locator) {
    const hit = await locator.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!top && el.contains(top);
    });
    expect(hit).toBe(true);
}

async function openNearBottomAndLink(page, margin) {
    await seed(page);
    await page.goto(`${SHEET}#library`);
    const button = await linkButtonNearBottom(page, margin);
    const scrollBefore = await page.evaluate(() => window.scrollY);

    const title = `Shelf Book ${(await button.getAttribute('data-book-id')).slice(1)}`;
    await button.click();
    const popover = page.locator('.library-link-quest-popover');
    await expect(popover).toBeVisible();
    const popoverBox = await expectInViewport(page, popover);
    const buttonBox = await button.boundingBox();
    // No room below, so it opens above the button with a small gap.
    expect(popoverBox.y + popoverBox.height).toBeLessThanOrEqual(buttonBox.y);

    const option = popover.locator('.link-quest-option').first();
    await expectInViewport(page, option);
    await expectHittable(option);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

    await option.click();
    await expect(popover).toHaveCount(0);
    await expect(page.locator('.toast').filter({ hasText: `Quest linked to "${title}"` })).toBeVisible();

    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    return popoverBox;
}

test('phone: the 🔗 popover near the bottom edge opens above, inside the 16px gutters', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    // Just above the 62px bottom bar.
    const box = await openNearBottomAndLink(page, 90);
    const { width } = page.viewportSize();
    expect(box.x).toBeGreaterThanOrEqual(16);
    expect(box.x + box.width).toBeLessThanOrEqual(width - 16);
});

test('desktop: the 🔗 popover near the bottom edge opens above, inside the viewport', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chrome', 'desktop layout only');
    await openNearBottomAndLink(page, 20);
});

test('a short viewport caps the popover height to the roomier side; the list scrolls inside it', async ({ page }) => {
    const { width } = page.viewportSize();
    await page.setViewportSize({ width, height: 420 });
    await seed(page);
    await page.goto(`${SHEET}#library`);
    // Button bottom at y = 252: about 190px free above it and 148px below, both under the popover's height.
    const button = await linkButtonNearBottom(page, 420 - 252);

    await button.click();
    const popover = page.locator('.library-link-quest-popover');
    await expect(popover).toBeVisible();
    await expect(popover).toHaveAttribute('data-placement', 'above');
    expect(await popover.evaluate((el) => el.style.maxHeight)).not.toBe('');

    // The whole box (padding and border included) stays inside the 16px gutters and off the button.
    const box = await expectInViewport(page, popover);
    expect(box.y).toBeGreaterThanOrEqual(16 - 0.5);
    const buttonBox = await button.boundingBox();
    // The hovered button is lifting 1px (.rpg-btn hover transition), into the 4px gap: allow for that.
    expect(box.y + box.height).toBeLessThanOrEqual(buttonBox.y - 4 + 1 + 0.5);

    const list = popover.locator('.link-quest-list');
    const { scrollHeight, clientHeight } = await list.evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
    expect(scrollHeight).toBeGreaterThan(clientHeight);
    await expectHittable(popover.locator('.link-quest-option').first());
});
