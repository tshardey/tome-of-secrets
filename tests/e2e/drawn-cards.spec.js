const { test, expect, waitForAppReady } = require('./fixtures');

/**
 * The cards drawn on Quests: whatever their text, all of it can be read. A card has its fixed
 * proportions and grows only for a text that needs more room (card-draw.css). Every card of the game
 * is drawn here, so a new text that is too long for a phone is found too.
 */

/** Runs in the page: every card, in the real areas, with the real renderers. Returns how many there are
    of each deck, and how many the data has. */
async function drawEveryCard() {
    const load = (path) => import(`${location.origin}/assets/js/${path}`);
    const [render, data, dungeon, quests] = await Promise.all([
        load('character-sheet/cardRenderer.js'), load('character-sheet/data.js'),
        load('viewModels/dungeonDeckViewModel.js'), load('viewModels/questDeckViewModel.js')
    ]);
    const add = (area, card) => {
        document.getElementById(area).append(render.wrapCardSelectable(card, 0, false, () => { window.cardPresses += 1; }));
    };
    window.cardPresses = 0;
    window.actions = [];
    // A room and its encounter share a slot, as in DungeonDeckController: it makes them narrower on a phone
    const addSlot = (...cards) => {
        const slot = document.createElement('div');
        slot.className = 'dungeon-slot-wrapper';
        slot.append(...cards);
        add('drawn-card-display', slot);
    };
    let encounters = 0;
    for (const [number, room] of Object.entries(data.dungeonRooms)) {
        addSlot(render.renderRoomCard(dungeon.createDrawnCardViewModel(number).room));
        for (const encounter of room.encountersDetailed) {
            for (const action of ['befriend', 'defeat'].filter((one) => encounter[one])) {
                encounters += 1;
                const drawn = dungeon.createDrawnCardViewModel(number, encounter, action);
                addSlot(render.renderRoomCard(drawn.room), render.renderEncounterCard(
                    drawn.encounter, { selectedAction: action, onActionChange: (next) => window.actions.push(next) }
                ));
            }
        }
    }
    const list = (entries) => Object.entries(entries).map(([key, entry]) => ({ key, ...entry }));
    quests.createSideQuestDeckViewModel({}, list(data.sideQuestsDetailed)).drawnQuests
        .forEach((card) => add('side-quest-drawn-card-display', render.renderSideQuestCard(card)));
    quests.createGenreQuestDeckViewModel({}, list(data.genreQuests)).drawnQuests
        .forEach((card) => add('genre-quest-drawn-card-display', render.renderGenreQuestCard(card)));
    quests.createAtmosphericBuffDeckViewModel({}, list(data.atmosphericBuffs)).drawnBuffs
        .forEach((card) => add('atmospheric-buff-drawn-card-display', render.renderAtmosphericBuffCard(card)));
    const size = (entries) => Object.keys(entries).length;
    const cards = (area, kind) => document.querySelectorAll(`#${area}-drawn-card-display ${kind}`).length;
    return {
        drawn: {
            encounters: document.querySelectorAll('#drawn-card-display .encounter-card').length,
            sideQuests: cards('side-quest', '.card'),
            genreQuests: cards('genre-quest', '.card'),
            atmospheres: cards('atmospheric-buff', '.card'),
            rooms: new Set([...document.querySelectorAll('#drawn-card-display .room-card .card-title')].map((el) => el.textContent)).size
        },
        inData: {
            encounters,
            sideQuests: size(data.sideQuestsDetailed),
            genreQuests: size(data.genreQuests),
            atmospheres: size(data.atmosphericBuffs),
            rooms: size(data.dungeonRooms)
        }
    };
}

/** The texts that reach out of their card, on any side. A side quest is asked with each of its branches. */
function cutTexts() {
    const cut = new Set();
    const look = (card) => {
        const box = card.getBoundingClientRect();
        for (const el of card.querySelectorAll('.card-content *')) {
            if (el.children.length || !el.textContent || !el.checkVisibility() || el.closest('select')) continue;
            const range = document.createRange();
            range.selectNodeContents(el);
            for (const line of range.getClientRects()) {
                if (line.top < box.top || line.bottom > box.bottom || line.left < box.left || line.right > box.right) {
                    cut.add(`${card.querySelector('.card-title').textContent}: ${el.textContent}`);
                }
            }
        }
    };
    for (const card of document.querySelectorAll('.drawn-card-area .card')) {
        const select = card.querySelector('select');
        if (!select) look(card);
        for (const { value } of select?.options ?? []) {
            select.value = value;
            select.dispatchEvent(new Event('change'));
            look(card);
        }
    }
    return [...cut];
}

/** One long word each: on a phone they are too wide for one line, and Chrome does not break them at the slash. */
const TOO_LONG = ['Thriller/Mystery', 'Memoir/Biography', 'Comics/Manga/Graphic Novels'];

/** The names broken inside a word (after a slash or a hyphen is no break), too near an edge, or, in a room, off center. */
function badNames(gutter) {
    const bad = { broken: new Set(), nearEdge: new Set(), offCenter: new Set() };
    const range = document.createRange();
    for (const title of document.querySelectorAll('.drawn-card-area .card-title')) {
        const card = title.closest('.card');
        const box = card.getBoundingClientRect();
        const node = title.firstChild;
        const name = node.data;
        const top = (i) => {
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            return range.getBoundingClientRect().top;
        };
        for (let i = 1; i < name.length; i += 1) {
            if (/[^\s/-]/.test(name[i - 1]) && /\S/.test(name[i]) && top(i) - top(i - 1) > 5) bad.broken.add(name);
        }
        range.selectNodeContents(title);
        for (const line of range.getClientRects()) {
            if (line.left - box.left < gutter || box.right - line.right < gutter) bad.nearEdge.add(name);
            const off = (line.left + line.right - box.left - box.right) / 2;
            if (card.matches('.room-card') && Math.abs(off) > 2) bad.offCenter.add(name);
        }
    }
    return Object.fromEntries(Object.entries(bad).map(([kind, names]) => [kind, [...names]]));
}

/** The contrast of a name's color with the lightest pixel in the lines of the name, in a picture of its card. */
async function lowestContrast({ png, lines, color }) {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const luminance = (rgb) => rgb.map((v) => v / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    let lightest = 0;
    for (const [x, y, width, height] of lines) {
        const { data } = context.getImageData(x, y, width, height);
        for (let i = 0; i < data.length; i += 4) lightest = Math.max(lightest, luminance([data[i], data[i + 1], data[i + 2]]));
    }
    return (luminance(color) + 0.05) / (lightest + 0.05);
}

for (const [project, width, height] of [['chrome', 1280, 800], ['phone', 390, 844], ['phone', 320, 568]]) {
    test(`at ${width} px every drawn card shows its name and its whole text`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== project, `${project} layout only`);
        await page.setViewportSize({ width, height });
        await page.goto('character-sheet.html#quests');
        await waitForAppReady(page);
        const { drawn, inData } = await page.evaluate(drawEveryCard);
        expect(drawn).toEqual(inData);
        expect(await page.evaluate(cutTexts)).toEqual([]);
    });
}

test('on phones no name is broken inside a word, or runs to the edge of its card', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.goto('character-sheet.html#quests');
    await waitForAppReady(page);
    await page.evaluate(drawEveryCard);
    for (const width of [360, 361, 375, 389, 390]) {
        await page.setViewportSize({ width, height: 844 });
        const { broken, nearEdge, offCenter } = await page.evaluate(badNames, 7.5);
        expect.soft(broken.filter((name) => !TOO_LONG.includes(name)), `broken at ${width} px`).toEqual([]);
        expect.soft(nearEdge, `near the edge at ${width} px`).toEqual([]);
        // From 390 px up a title keeps the indent of the page's headings
        if (width < 390) expect.soft(offCenter, `off center at ${width} px`).toEqual([]);
    }
});

test('on phones a name can be read on any picture, even a white one', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone layout only');
    await page.goto('character-sheet.html#quests');
    await waitForAppReady(page);
    await page.evaluate(drawEveryCard);
    await page.evaluate(() => Promise.all([...document.querySelectorAll('.drawn-card-area .card-image')].map((image) => {
        image.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9" fill="white"/></svg>';
        return image.decode();
    })));
    for (const width of [320, 361, 375, 389, 390]) {
        await page.setViewportSize({ width, height: 844 });
        for (const kind of ['.room-card', '.encounter-card', '#side-quest-drawn-card-display .card', '#genre-quest-drawn-card-display .card']) {
            // The tallest text: there the dark layer reaches furthest up, over the printed name
            const index = await page.locator(kind).evaluateAll((cards) => {
                const heights = cards.map((card) => card.querySelector('.card-content').offsetHeight);
                return heights.indexOf(Math.max(...heights));
            });
            const card = page.locator(kind).nth(index);
            const name = await card.evaluate((el) => {
                const title = el.querySelector('.card-title');
                const box = el.getBoundingClientRect();
                const range = document.createRange();
                range.selectNodeContents(title);
                return {
                    color: getComputedStyle(title).color.match(/\d+/g).slice(0, 3).map(Number),
                    lines: [...range.getClientRects()].map((line) => [line.x - box.x, line.y - box.y, line.width, line.height].map(Math.round))
                };
            });
            // Without its letters, but with the shadow around them, and nothing that floats over the page
            const style = '.drawn-card-area .card-title { color: transparent !important; } .site-header, .bottom-bar { visibility: hidden !important; }';
            const png = (await card.screenshot({ style, scale: 'css', animations: 'disabled' })).toString('base64');
            expect.soft(await page.evaluate(lowestContrast, { png, ...name }), `${kind} at ${width} px`).toBeGreaterThan(3);
        }
    }
});

test('the Befriend/Defeat row is pressed over 44 px, and by keyboard, and does not press the card', async ({ page }) => {
    await page.goto('character-sheet.html#quests');
    await waitForAppReady(page);
    await page.evaluate(drawEveryCard);
    const row = page.locator('.drawn-card-area .encounter-action-toggle-wrap').first();
    await row.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const { x, y, height } = await row.boundingBox();
    const middle = y + height / 2;
    await page.mouse.click(x + 20, middle - 21);
    await page.mouse.click(x + 20, middle + 21);
    await row.locator('input').focus();
    await page.keyboard.press('Space');
    expect(await page.evaluate(() => [window.actions.length, window.cardPresses])).toEqual([3, 0]);
});
