const { test, expect, waitForAppReady } = require('./fixtures');

/**
 * The cards drawn on Quests: whatever their text, all of it can be read. A card has its fixed
 * proportions and grows only for a text that needs more room (card-draw.css). Every card of the game
 * is drawn here, so a new text that is too long for a phone is found too.
 */

/** Runs in the page: every card, in the real areas, with the real renderers. Returns how many. */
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
    for (const [number, room] of Object.entries(data.dungeonRooms)) {
        addSlot(render.renderRoomCard(dungeon.createDrawnCardViewModel(number).room));
        for (const encounter of room.encountersDetailed) {
            for (const action of ['befriend', 'defeat'].filter((one) => encounter[one])) {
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
    return document.querySelectorAll('.drawn-card-area .card').length;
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

for (const [project, width, height] of [['chrome', 1280, 800], ['phone', 390, 844], ['phone', 320, 568]]) {
    test(`at ${width} px every drawn card shows its name and its whole text`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== project, `${project} layout only`);
        await page.setViewportSize({ width, height });
        await page.goto('character-sheet.html#quests');
        await waitForAppReady(page);
        expect(await page.evaluate(drawEveryCard)).toBeGreaterThan(100);
        expect(await page.evaluate(cutTexts)).toEqual([]);
    });
}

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
