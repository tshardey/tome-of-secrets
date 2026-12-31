const { expect } = require('../fixtures');
const { TEST_GROUPS, testRoom } = require('../../helpers/testRoom');

/**
 * The made-up room of tests/helpers/testRoom.js on the real page. It is not registered, so it is added
 * on the way to the browser: to the registry, to what is for sale, and as a second panel made from
 * the Heart's. The files' own code is only added to, never replaced, so other built rooms and other
 * wiring make no difference.
 */
const SHEET = 'character-sheet.html';

/** Change a file of the site before the page gets it. */
async function rewrite(page, file, change) {
    await page.route((url) => url.pathname.endsWith(file), async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: change(await response.text()) });
    });
}

/** Add code to the end of a module, where it can use what the module declares under `name`. */
const extend = (page, file, name, code) => rewrite(page, file, (js) => {
    expect(js, `${file} no longer declares ${name}, which addTestRoom() needs`).toMatch(new RegExp(`\\b(const|class) ${name}\\b`));
    return `${js}\n${code}\n`;
});

/**
 * @param {Object} [options]
 * @param {boolean} [options.isLocked] - Closed until localStorage has `test-room-open` = 'yes'
 * @param {string} [options.key] - A dungeon room's number, to stand in for that room, built or not
 * @param {Object} [options.data] - Another description of the room, such as wideTestRoom
 */
async function addTestRoom(page, { isLocked = false, key = testRoom.key, data = testRoom } = {}) {
    const room = { ...data, key };
    const groups = TEST_GROUPS.map((group) => ({ ...group, room: key }));
    await extend(page, '/restoration/rooms.js', 'ROOMS',
        `ROOMS.splice(0, ROOMS.length, ...ROOMS.filter((room) => room.key !== '${key}'), ${JSON.stringify(room)});`);
    await rewrite(page, '/config/decorConfig.js', (js) => {
        const start = 'DECOR_GROUPS = Object.freeze([';
        expect(js, `decorConfig.js no longer has "${start}", where addTestRoom() adds its groups`).toContain(start);
        return js.replace(start, () => `${start}...${JSON.stringify(groups)},`);
    });
    await rewrite(page, `/${SHEET}`, (html) => {
        const [heart] = html.match(/<section class="tab-panel" data-tab-panel="heart"[\s\S]*?(?=<!-- END HEART)/);
        const second = heart.replace('data-tab-panel="heart"', `data-tab-panel="${testRoom.section}"`)
            .replaceAll('heart-title', 'test-room-title').replaceAll('🏛️ Heart of the Library', 'The Test Chamber');
        return html.replace(heart, () => heart + second);
    });
    if (isLocked || key === testRoom.key) {
        // The room's own answer. What character-sheet.js passes asks for a dungeon quest, and the
        // made-up key is no dungeon room's; with a real room's number, that room's rule holds.
        const isOpen = isLocked ? "localStorage.getItem('test-room-open') === 'yes'" : 'true';
        await extend(page, '/controllers/RoomController.js', 'RoomController', `
            const { initialize } = RoomController.prototype;
            RoomController.prototype.initialize = function () {
                if (this.dependencies.room.key === '${key}') {
                    this.dependencies = { ...this.dependencies, isRoomOpen: () => ${isOpen} };
                }
                return initialize.call(this);
            };`);
    }
}

module.exports = { addTestRoom };
