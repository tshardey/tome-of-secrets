/**
 * Archive Tome Card fallback check shared by the layout specs (issue #209). A completed quest
 * with no cover and no poster art renders `.tome-card-fallback` instead of an image, so this
 * case is seeded, not left to a 404. Each fallback's box must stay inside its `.tome-card`:
 * its 12px padding once sat outside its 100% width and height on phones.
 */

const { expect } = require('@playwright/test');

/** Completed quest of a type with no poster art and a book with no cover: renders the fallback. */
function fallbackQuest(id, title, monthYear) {
    return {
        id, type: '♣ The Lending Cart', prompt: 'Borrow a book from a friend.', book: title, bookId: null,
        ...monthYear, dateAdded: '2026-12-01T00:00:00.000Z', dateCompleted: '2026-12-05',
        rewards: { xp: 15, dollars: 0, items: [] }, buffs: [], notes: '',
    };
}

/**
 * Opens the Archive and returns `{ count, escapes }`: how many fallbacks rendered, and a line per
 * fallback whose box crosses its `.tome-card` box by more than 1px.
 */
async function archiveFallbackEscapes(page) {
    await page.evaluate(() => { window.location.hash = 'archived'; });
    const fallback = page.locator('[data-tab-panel="archived"] .tome-card-fallback').first();
    await expect(fallback).toBeVisible();
    return page.evaluate(() => {
        const nodes = Array.from(document.querySelectorAll('[data-tab-panel="archived"] .tome-card-fallback'))
            .filter((el) => el.checkVisibility());
        const escapes = [];
        for (const el of nodes) {
            const card = el.closest('.tome-card');
            const f = el.getBoundingClientRect();
            const c = card.getBoundingClientRect();
            const off = Math.max(c.left - f.left, f.right - c.right, c.top - f.top, f.bottom - c.bottom);
            if (off > 1) {
                escapes.push(`"${el.textContent}": fallback ${Math.round(f.width)}x${Math.round(f.height)} `
                    + `in card ${Math.round(c.width)}x${Math.round(c.height)}`);
            }
        }
        return { count: nodes.length, escapes };
    });
}

module.exports = { fallbackQuest, archiveFallbackEscapes };
