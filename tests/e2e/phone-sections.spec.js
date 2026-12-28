const { test, expect, waitForAppReady } = require('./fixtures');
const { findOverflow } = require('./helpers/overflow');
const { fallbackQuest, archiveFallbackEscapes } = require('./helpers/tomeCardFallback');

/**
 * Every character-sheet section at phone width (390x844, `phone` project): nothing wider
 * than the viewport, active quests first on Quests, the calculation receipt and the
 * DrawerManager drawers fit (layout overhaul stage 5). State is realistic and seeded into
 * localStorage before the page loads.
 */

const SHEET = 'character-sheet.html';
const VW = 390;

const SECTIONS = ['today', 'quests', 'inventory', 'library', 'restoration', 'heart', 'campaigns',
    'external-curriculum', 'character', 'abilities', 'environment', 'archived', 'finished'];

const LONG_TITLE = 'Unbrokentitle'.repeat(5); // 65 characters, no break opportunity
const LONG_NOTE = `Bought at the ${'Extraordinarilylongbookshopname'.repeat(2)} on a rainy afternoon with friends`;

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

const STATE = {
    books: {
        b1: book('b1', LONG_TITLE),
        b2: book('b2', 'The Star Garden'),
        b3: book('b3', 'Salt and Silence', { tags: [] }),
    },
    activeAssignments: [
        quest('q1', 'b1', LONG_TITLE),
        quest('q2', 'b2', 'The Star Garden'),
        { ...quest('q3', 'b3', 'Salt and Silence'), type: '⭐ Side Quest', prompt: 'The Arcane Grimoire: Read the book on your TBR with the most pages.' },
    ],
    completedQuests: [
        { ...quest('c1', null, 'Piranesi'), dateCompleted: '2026-12-02', rewards: { xp: 15, dollars: 0, items: [] } },
        { ...quest('c2', null, LONG_TITLE), dateCompleted: '2026-11-14', rewards: { xp: 15, dollars: 0, items: [] } },
        // No cover and no poster art: the Archive shows the text fallback (#209).
        fallbackQuest('c3', 'The House in the Cerulean Sea', monthYear()),
    ],
    temporaryBuffs: [
        { name: 'Long Read Focus', description: 'Earn +10 XP on your next book over 400 pages.', duration: 'one-time', monthsRemaining: 0, status: 'active', usesLeft: 1 },
        { name: 'Unwavering Resolve', description: '', duration: 'until-end-month', monthsRemaining: 1, status: 'active' },
    ],
    learnedAbilities: ['Ward Against the Shroud', 'Grand Dispelling'],
    inventoryItems: [{ name: "Librarian's Compass" }, { name: 'Amulet of Duality' }],
    equippedItems: [{ name: 'Scatter Brain Scarab' }],
    fundBalanceCents: 2500,
    fundLedger: [{ id: 'd1', date: '2026-12-03', amountCents: 1299, note: LONG_NOTE }],
    dustyBlueprints: 42,
    completedRestorationProjects: ['restore-grand-entrance'],
};

/** Seed once per test (a reload keeps what the page saved). */
async function seed(page) {
    await page.addInitScript((data) => {
        if (sessionStorage.getItem('phone-sections-seeded')) return;
        sessionStorage.setItem('phone-sections-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '20');
        for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
    }, STATE);
}

async function goToSection(page, id) {
    await page.evaluate((section) => { window.location.hash = section; }, id);
    const panel = page.locator(`[data-tab-panel="${id}"]`);
    await expect(panel).toBeVisible();
    return panel;
}

test.describe('sections at phone width', () => {
    test.beforeEach(({}, testInfo) => {
        test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    });

    test('no section is wider than the phone', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await seed(page);
        await page.goto(SHEET);
        await expect(page.locator('[data-tab-panel="today"]')).toBeVisible();
        await waitForAppReady(page);

        const failures = [];
        for (const id of SECTIONS) {
            await goToSection(page, id);
            const { scrollWidth, offenders } = await page.evaluate(({ section, vw, fn }) => {
                // eslint-disable-next-line no-new-func
                const find = new Function(`return (${fn})`)();
                const root = document.querySelector(`[data-tab-panel="${section}"]`);
                return { scrollWidth: document.documentElement.scrollWidth, offenders: find(root, vw) };
            }, { section: id, vw: VW, fn: findOverflow.toString() });
            if (scrollWidth > VW) failures.push(`#${id}: page scrollWidth ${scrollWidth}`);
            if (offenders.length) failures.push(`#${id}:\n    ${offenders.join('\n    ')}`);
        }
        expect(failures, failures.join('\n')).toEqual([]);
    });

    test('section controls are at least 44px tall', async ({ page }) => {
        await seed(page);
        await page.goto(SHEET);
        await waitForAppReady(page);
        const failures = [];
        for (const id of SECTIONS) {
            await goToSection(page, id);
            const small = await page.evaluate((section) => {
                const root = document.querySelector(`[data-tab-panel="${section}"]`);
                const describe = (el) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '')
                    + (el.classList.length ? `.${Array.from(el.classList).slice(0, 2).join('.')}` : '');
                // Controls, not inline text links. Deck cards are sized by their art (which
                // this test server does not serve), so they are left out.
                const controls = root.querySelectorAll('button, select, summary, [role="button"]:not(.card-deck), '
                    + 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="hidden"])');
                return Array.from(controls)
                    .filter((el) => el.checkVisibility({ checkVisibilityCSS: true }))
                    .map((el) => [el, el.getBoundingClientRect()])
                    .filter(([, box]) => box.width > 1 && box.height > 1 && box.height < 43.5) // 44, less Chrome's rounding
                    .map(([el, box]) => `${describe(el)} ${Math.round(box.width)}x${Math.round(box.height)}`);
            }, id);
            if (small.length) failures.push(`#${id}: ${small.join(', ')}`);
        }
        expect(failures, failures.join('\n')).toEqual([]);
    });

    test('Archive tome-card fallback stays inside its card', async ({ page }) => {
        await seed(page);
        await page.goto(SHEET);
        await waitForAppReady(page);
        const { count, escapes } = await archiveFallbackEscapes(page);
        expect(count).toBeGreaterThan(0);
        expect(escapes, escapes.join('\n')).toEqual([]);
    });

    test('Quests shows active quests first', async ({ page }) => {
        await seed(page);
        await page.goto(`${SHEET}#quests`);
        const active = page.locator('#active-assignments-container');
        await expect(active).toBeVisible();
        const before = await page.evaluate(() => {
            const a = document.getElementById('active-assignments-container');
            const draw = document.querySelector('.rpg-quest-card-draw-panel');
            return Boolean(a.compareDocumentPosition(draw) & Node.DOCUMENT_POSITION_FOLLOWING);
        });
        expect(before).toBe(true);
        const tidyShown = await page.locator('[data-tab-panel="quests"] .tidy-banner:visible').count();
        if (!tidyShown) {
            const box = await active.boundingBox();
            expect(box.y).toBeLessThan(844);
        }
    });

    test('the calculation receipt fits, with a 44px close button', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await seed(page);
        await page.goto(SHEET);
        await page.locator('#today-reading .finish-quest-btn[data-quest-id="q2"]').click();
        const sheet = page.locator('#finished-sheet');
        await expect(sheet).toBeVisible();
        await sheet.getByRole('button', { name: 'Complete' }).click();
        const receipt = page.locator('.calculation-receipt');
        await expect(receipt).toBeVisible();
        const box = await receipt.boundingBox();
        expect(box.width).toBeGreaterThanOrEqual(340);
        expect(box.width).toBeLessThanOrEqual(VW - 32);
        expect(box.x).toBeGreaterThanOrEqual(0);
        const close = receipt.getByRole('button', { name: /close/i });
        const closeBox = await close.boundingBox();
        expect(closeBox.height).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
        expect(closeBox.width).toBeGreaterThanOrEqual(43.5); // 44, less Chrome's rounding
        await close.click();
        await expect(receipt).toBeHidden();
    });

    /** DrawerManager drawers and how each opens (section, opener selector). */
    const DRAWERS = [
        ['character', 'button[data-drawer="keeper-backgrounds"]'],
        ['character', 'button[data-drawer="wizard-schools"]'],
        ['character', 'button[data-drawer="library-sanctums"]'],
        ['character', '#rpg-level-badge'],
        ['abilities', '#open-school-mastery-btn'],
        ['environment', 'button[data-drawer="atmospheric-buffs"]'],
        ['quests', 'button[data-drawer="genre-quests"]'],
        ['quests', 'button[data-drawer="side-quests"]'],
        ['quests', 'button[data-drawer="dungeons"]'],
        ['quests', '#active-assignments-container .edit-quest-btn'],
        ['library', '.library-edit-book-btn'],
    ];

    test('every DrawerManager drawer fits, with a 44px close button', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await seed(page);
        await page.goto(SHEET);
        // The info drawers are wired after the rolling tables load.
        await waitForAppReady(page);

        const failures = [];
        for (const [section, opener] of DRAWERS) {
            await goToSection(page, section);
            const button = page.locator(`[data-tab-panel="${section}"] ${opener}`).first();
            await button.scrollIntoViewIfNeeded();
            await button.click();
            const open = page.locator('[id$="-drawer"]').filter({ visible: true });
            await expect(open, opener).toHaveCount(1);
            // Measure the settled drawer, not its slide-in animation.
            await open.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
            const result = await open.evaluate((el, { vw, fn }) => {
                // eslint-disable-next-line no-new-func
                const find = new Function(`return (${fn})`)();
                const r = el.getBoundingClientRect();
                const c = el.querySelector('[id^="close-"]')?.getBoundingClientRect();
                return {
                    id: el.id, left: r.left, right: r.right,
                    close: c ? { w: c.width, h: c.height } : null,
                    offenders: find(el, vw),
                };
            }, { vw: VW, fn: findOverflow.toString() });
            const name = result.id;
            if (result.left < -1 || result.right > VW + 1) failures.push(`${name}: box ${Math.round(result.left)}..${Math.round(result.right)}`);
            if (!result.close) failures.push(`${name}: no close button`);
            else if (result.close.h < 43.5 || result.close.w < 43.5) failures.push(`${name}: close ${Math.round(result.close.w)}x${Math.round(result.close.h)}`); // 44, less Chrome's rounding
            if (result.offenders.length) failures.push(`${name}:\n    ${result.offenders.join('\n    ')}`);
            const small = await open.evaluate((el) => Array.from(el.querySelectorAll('button, select, textarea, input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"])'))
                .filter((n) => n.checkVisibility({ checkVisibilityCSS: true }))
                .map((n) => [n, n.getBoundingClientRect()])
                .filter(([, b]) => b.width > 1 && b.height > 1 && b.height < 43.5) // 44, less Chrome's rounding
                .map(([n, b]) => `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''} ${Math.round(b.width)}x${Math.round(b.height)}`));
            if (small.length) failures.push(`${name}: controls under 44px: ${small.join(', ')}`);
            await page.keyboard.press('Escape');
            await expect(open, `${name} closes on Escape`).toHaveCount(0);
        }
        expect(failures, failures.join('\n')).toEqual([]);
    });
});