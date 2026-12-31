/**
 * The Heart of the Library room in a browser: one-pixel pictures and a seeded save.
 */

/** A 1x1 PNG. */
const PIXEL = Buffer.from([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196,
    137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 104, 72, 112, 248, 15, 0, 4, 164, 2, 32, 247, 69, 76, 118,
    0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

/**
 * Answer the pictures in some folders of assets/images (for a page, or a whole context): the Heart's
 * and the pieces', unless others are named.
 * `urls` lists what was asked for. Set `fail` to abort every request, or `failOnly` to abort those
 * whose URL contains it; `hold(part)` leaves those whose URL contains `part` unanswered until the
 * function it returns is called. `picture` is what every other request gets, or a function from the
 * file's name (`dark-desk.webp`) to its picture.
 */
async function serveArt(target, ...folders) {
    const art = { urls: [], fail: false, failOnly: null, holds: [], picture: PIXEL };
    art.hold = (part) => {
        let release;
        const released = new Promise((resolve) => { release = resolve; });
        art.holds.push({ part, released });
        return release;
    };
    const isServed = ({ pathname }) => (folders.length ? folders : ['heart/v3', 'pieces/v1'])
        .some((folder) => pathname.includes(`/assets/images/${folder}/`));
    await target.route(isServed, async (route) => {
        const url = route.request().url();
        art.urls.push(url);
        if (art.fail || (art.failOnly && url.includes(art.failOnly))) return route.abort();
        await Promise.all(art.holds.filter(({ part }) => url.includes(part)).map(({ released }) => released));
        const body = typeof art.picture === 'function' ? art.picture(new URL(url).pathname.split('/').pop()) : art.picture;
        // A held picture can outlive its page.
        return route.fulfill({ contentType: 'image/png', body }).catch(() => {});
    });
    return art;
}

function book(id, title) {
    return {
        id, title, author: 'A. Writer', cover: null, pageCount: 320, status: 'reading', type: 'physical',
        tags: [], dateAdded: '2026-12-01T00:00:00.000Z', dateCompleted: null,
        links: { questIds: [], curriculumPromptIds: [] }
    };
}

/**
 * Seed the save once per context (the flag is in localStorage, so neither a reload nor a second
 * tab seeds again), and keep every message the live region is given in `window.heartSaid`.
 * `extra` holds any other storage keys, and replaces the ones below.
 */
async function seed(page, { completed = [], shown = [], theme = 'dark', blueprints = 0, quests = [], extra = {} } = {}) {
    await page.context().addInitScript((data) => {
        window.heartSaid = [];
        new MutationObserver((changes) => {
            for (const { target, addedNodes } of changes) {
                if (target.dataset?.heart === 'live' && addedNodes.length) window.heartSaid.push(addedNodes[0].textContent);
            }
        }).observe(document, { childList: true, subtree: true });

        if (localStorage.getItem('heart-spec-seeded')) return;
        localStorage.setItem('heart-spec-seeded', '1');
        localStorage.setItem('tomeOfSecrets_schemaVersion', '23');
        for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
    }, {
        completedRestorationProjects: completed,
        roomDecor: { theme, shownRepairs: shown },
        dustyBlueprints: blueprints,
        activeAssignments: quests,
        books: { b1: book('b1', 'The Star Garden') },
        bookTidy: { status: 'done', postponedAt: null, completedAt: '2026-12-01T00:00:00.000Z', removedBooks: {} },
        ...extra,
    });
}

module.exports = { PIXEL, seed, serveArt };
