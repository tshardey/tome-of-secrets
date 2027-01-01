const { expect, waitForAppReady } = require('../fixtures');
const { seed, serveArt } = require('./heartRoom');
const { ROOM_FACTS } = require('../../fixtures/roomFacts');
const dungeonRooms = require('../../../assets/data/dungeonRooms.json');

/**
 * A dungeon room of the library on the real page, made from its data file: its section and its number. Its
 * art folder is the one in fixtures/roomFacts.js: read from the data, a wrong one would be answered too. What takes a `section` can look at another room instead, such as the Heart.
 */

const SHEET = 'character-sheet.html';

/** Finished sprints that give this many points to spend. */
const earned = (points) => Array.from({ length: Math.ceil(points / 60) }, (_none, i) => {
    const minutes = Math.min(60, points - i * 60);
    return {
        id: `s${i}`, startedAt: '2026-12-27T01:00:00.000Z', plannedMinutes: 60, minutes, finished: false, points: minutes,
        atmospheres: [], bookId: null, bookTitle: null
    };
});
/** Storage keys for these atmospheres, active this month. */
const active = (...ids) => ({
    atmosphericBuffs: Object.fromEntries(ids.map((id) => [id, { daysUsed: 4, isActive: true, loggedOn: [] }]))
});
const saved = (page, key) => page.evaluate((name) => JSON.parse(localStorage.getItem(name)), key);
/** What the live region said since the page loaded. */
const said = (page) => page.evaluate(() => window.heartSaid);
/** After a change of screen the page ignores pointer clicks for half a second. */
const passClickGuard = (page) => page.waitForTimeout(600);
async function reload(page) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(page);
}

/** @param {Object} room - The content of its *Room.json */
function roomPage(room) {
    /** The room's challenge, drawn from the deck: this unlocks the room. */
    const DRAWN = {
        id: 'q-dungeon', type: '♠ Dungeon Crawl', roomNumber: room.key, isEncounter: false, prompt: dungeonRooms[room.key].challenge,
        month: 'December', year: '2026', book: '', notes: '', dateAdded: '2026-12-01T00:00:00.000Z'
    };
    const artFolder = ROOM_FACTS[room.key]?.folder ?? 'no folder in fixtures/roomFacts.js';

    const panel = (page, section = room.section) => page.locator(`[data-tab-panel="${section}"]`);
    const part = (page, name, section) => panel(page, section).locator(`[data-heart="${name}"]`);
    const frame = (page) => panel(page).locator(`.heart-frame[data-theme="${room.themes[0]}"]`);
    const object = (page, id, section) => panel(page, section).locator(`.heart-object[data-object="${id}"]`);
    const piece = (page, id) => panel(page).locator(`.heart-piece.on[data-piece="${id}"]`);
    const sprint = (page, name, section) => panel(page, section).locator(`[data-sprint="${name}"]`);
    const inGroup = (page, id, name) => panel(page).locator(`[data-decor-group="${id}"] [data-decor="${name}"]`);
    const item = (page, id) => panel(page).locator(`[data-decor-item="${id}"]`);
    const tints = (page, id) => panel(page).locator(`.heart-tint[data-tint="${id}"]`);
    const spot = (page, id) => part(page, 'places').locator(`[data-place-spot="${id}"] > button`);
    /** A project in the list: the row that opens it, and all of it. */
    const row = (page, id) => panel(page).locator(`[data-heart-row="${id}"]`);
    const project = (page, id) => panel(page).locator(`.heart-project[data-project-id="${id}"]`);
    /** The layers that show, in paint order. */
    const shownLayers = (page) => panel(page).locator('img[data-layer].on').evaluateAll((all) => all.map((img) => img.dataset.layer));
    /** Whether the middle of something in the picture is inside the frame, once the camera has arrived. */
    const isInFrame = (page, selector) => panel(page).evaluate((el, wanted) => {
        const [frameBox, box] = ['.heart-frame', wanted].map((name) => el.querySelector(name).getBoundingClientRect());
        const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
        return x > frameBox.left && x < frameBox.right && y > frameBox.top && y < frameBox.bottom;
    }, selector);

    /**
     * Seed a save in which the room is drawn, and answer every picture with one pixel.
     * @returns {Promise<Object>} serveArt()'s record of the room's own pictures
     */
    async function setUp(page, { extra, ...save } = {}) {
        await serveArt(page); // the Heart's, and the pieces
        const art = await serveArt(page, artFolder);
        await seed(page, { quests: [DRAWN], ...save, extra: { ...extra } });
        return art;
    }
    async function open(page, section = room.section) {
        await page.goto(`${SHEET}#${section}`, { waitUntil: 'domcontentloaded' });
        await waitForAppReady(page);
    }
    async function goTo(page, section) {
        await page.evaluate((id) => { window.location.hash = id; }, section);
        await expect(panel(page, section)).toBeVisible();
    }
    async function openDecorate(page) {
        await passClickGuard(page);
        await part(page, 'decorate-open').click();
        await expect(part(page, 'decorate')).toBeVisible();
        await passClickGuard(page);
    }
    /** Put a thing in a spot, by the two lists of Decorate. */
    async function place(page, spotId, name) {
        await spot(page, spotId).click();
        await passClickGuard(page); // the opened list moves the page
        await part(page, 'places').locator('[data-place="list"]').getByRole('button', { name }).click();
        await passClickGuard(page);
    }
    async function buy(page, groupId, itemId) {
        await item(page, itemId).click();
        await page.waitForTimeout(900); // Buy ignores a pointer for 0.8 s after the last tap on an item
        await inGroup(page, groupId, 'buy').click();
        await expect(inGroup(page, groupId, 'text')).toContainText('is yours.');
        await passClickGuard(page); // a purchase starts it too
    }

    return {
        DRAWN, panel, part, frame, object, piece, sprint, inGroup, item, tints, spot, row, project, shownLayers, isInFrame,
        setUp, open, goTo, openDecorate, place, buy
    };
}

module.exports = { active, earned, passClickGuard, reload, roomPage, said, saved };
