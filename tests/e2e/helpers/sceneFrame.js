const { waitForAppReady } = require('../fixtures');

/**
 * The picture of a room alone (components/RoomScene.js), in a frame of its own over the page: the Heart's,
 * or that of the room given.
 */
async function openScene(page, room = null) {
    await page.goto('character-sheet.html');
    await waitForAppReady(page);
    await page.evaluate(async (otherRoom) => {
        const load = (path) => import(new URL(`assets/js/${path}`, document.baseURI).href);
        const [{ createRoomScene }, { createRoomViewModel }, { getRoom, HEART }] = await Promise.all([
            load('components/RoomScene.js'), load('viewModels/roomViewModel.js'), load('restoration/rooms.js')
        ]);
        const shownRoom = otherRoom ?? getRoom(HEART);
        const el = document.createElement('div');
        el.id = 'test-frame';
        el.className = 'heart-frame';
        el.style.cssText = 'position: fixed; inset: 0 auto auto 0; width: 380px; z-index: 9999;';
        document.body.append(el);
        window.picked = [];
        window.tinted = [];
        const scene = createRoomScene({
            room: shownRoom,
            frame: el,
            onSelect: (id) => window.picked.push(id),
            onTint: (...news) => window.tinted.push(news)
        });
        window.lookAt = scene.lookAt;
        window.showRoom = ({ selectable, ...save }) => scene.show({
            ...createRoomViewModel(shownRoom, {
                completed: [], shown: [], blueprints: 0, activeQuests: [], itemNames: [], theme: 'dark', ...save
            }),
            selectable
        });
    }, room);
    const root = page.locator('#test-frame');
    return {
        root,
        show: (save) => page.evaluate((s) => window.showRoom(s), save),
        startShowing: (save) => page.evaluate((s) => { void window.showRoom(s); }, save),
        object: (file) => root.locator(`.heart-object[data-object="${file}"]`),
        effect: (id) => root.locator(`.heart-effect[data-effect="${id}"]`),
    };
}

module.exports = { openScene };
