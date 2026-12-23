const { test, expect, waitForAppReady } = require('./fixtures');

/**
 * Drawers are modal for the keyboard (#182): opening one moves focus in, Tab and Shift+Tab never
 * leave it, and Escape hands focus back to the button that opened it. Keyboard only, on the
 * quest edit and book edit drawers. Phone (`phone` project) and desktop (`chrome` project).
 */

const SHEET = 'character-sheet.html';

const STATE = {
    books: {
        b1: {
            id: 'b1', title: 'Piranesi', author: 'Susanna Clarke', cover: null, pageCount: 272,
            status: 'reading', type: 'physical', tags: [], dateAdded: '2026-12-01T00:00:00.000Z',
            dateCompleted: null, links: { questIds: [], curriculumPromptIds: [] }
        }
    },
    activeAssignments: [{
        id: 'q1', type: '♥ Organize the Stacks', prompt: 'Fantasy: Read a fantasy book', book: '', bookId: null,
        month: 'December', year: '2026', dateAdded: '2026-12-01T00:00:00.000Z',
        rewards: { xp: 0, dollars: 0, items: [] }, buffs: [], notes: ''
    }],
    bookTidy: { status: 'done', postponedAt: null, completedAt: '2026-12-01T00:00:00.000Z', removedBooks: {} },
};

async function seed(page) {
    await page.addInitScript((data) => {
        if (sessionStorage.getItem('drawer-focus-spec-seeded')) return;
        sessionStorage.setItem('drawer-focus-spec-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '20');
        for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
    }, STATE);
}

/** Is the focused element inside the element with this id? */
function focusInside(page, id) {
    return page.evaluate((drawerId) => document.getElementById(drawerId).contains(document.activeElement), id);
}

async function expectTrapped(page, drawerId, key) {
    // More presses than the drawer has controls, so focus has to wrap at least once.
    const count = await page.evaluate((id) => document.getElementById(id).querySelectorAll(
        'a[href], button, input, select, textarea, [tabindex]').length, drawerId);
    for (let i = 0; i < count + 3; i += 1) {
        await page.keyboard.press(key);
        expect(await focusInside(page, drawerId), `${key} #${i + 1} stayed in #${drawerId}`).toBe(true);
    }
}

async function expectModalDrawer(page, opener, drawerId, title) {
    await opener.focus();
    await page.keyboard.press('Enter');
    const drawer = page.locator(`#${drawerId}`);
    await expect(drawer).toBeVisible();
    await expect(page.getByRole('dialog', { name: title })).toBeVisible();
    await expect(drawer).toHaveAttribute('aria-modal', 'true');
    expect(await focusInside(page, drawerId)).toBe(true);

    await expectTrapped(page, drawerId, 'Tab');
    await expectTrapped(page, drawerId, 'Shift+Tab');

    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(opener).toBeFocused();
}

test('quest edit drawer keeps keyboard focus inside and returns it on Escape', async ({ page }) => {
    await seed(page);
    await page.goto(`${SHEET}#quests`);
    await waitForAppReady(page);
    const edit = page.locator('[data-tab-panel="quests"] .edit-quest-btn').first();
    await expect(edit).toBeVisible();
    await expectModalDrawer(page, edit, 'quest-edit-drawer', /Edit/);
});

test('book edit drawer keeps keyboard focus inside and returns it on Escape', async ({ page }) => {
    await seed(page);
    await page.goto(`${SHEET}#library`);
    await waitForAppReady(page);
    const edit = page.locator('[data-tab-panel="library"] .library-edit-book-btn').first();
    await expect(edit).toBeVisible();
    await expectModalDrawer(page, edit, 'book-edit-drawer', /Edit/);
});

test('book edit Save returns focus to the re-rendered book edit control, not <body>', async ({ page }) => {
    await seed(page);
    await page.goto(`${SHEET}#library`);
    await waitForAppReady(page);
    const edit = page.locator('[data-tab-panel="library"] .library-edit-book-btn[data-book-id="b1"]');
    await expect(edit).toBeVisible();
    await edit.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#book-edit-drawer')).toBeVisible();

    await page.locator('#save-book-edit-btn').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#book-edit-drawer')).toBeHidden();
    // Save re-renders the cards, so this is the new button, not the one that opened the drawer.
    await expect(edit).toBeFocused();
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
});
