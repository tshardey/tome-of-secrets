/**
 * @jest-environment jsdom
 *
 * The pure quest bonus card list (services/questBonusCards.js), shared by the quest drawers'
 * bonus grid and the Finished sheet's chips.
 */
import { characterState } from '../assets/js/character-sheet/state.js';
import { STORAGE_KEYS, createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import * as ui from '../assets/js/character-sheet/ui.js';
import {
    listQuestBonusCards,
    buildQuestBuffs,
    classifyBonusCardState,
    TEMP_BUFFS_EXCLUDED_FROM_QUEST_BONUSES
} from '../assets/js/services/questBonusCards.js';

function fixtureState() {
    const state = createEmptyCharacterState();
    state[STORAGE_KEYS.TEMPORARY_BUFFS] = [
        { name: 'Long Read Focus', status: 'active', description: 'Gain +$3' },
        { name: 'Unwavering Resolve', status: 'active' },
        { name: 'Enchanted Focus', status: 'used' }
    ];
    state[STORAGE_KEYS.EQUIPPED_ITEMS] = [{ name: "Librarian's Compass" }, { name: 'Scatter Brain Scarab' }];
    state[STORAGE_KEYS.PASSIVE_ITEM_SLOTS] = [{ slotId: 's1', itemName: 'Gilded Painting' }, { slotId: 's2', itemName: null }];
    return state;
}

describe('listQuestBonusCards', () => {
    beforeEach(() => {
        localStorage.clear();
        document.body.innerHTML = `
            <div id="edit-quest-bonus-selection-container"></div>
            <input id="edit-quest-buffs-select" type="hidden" />
            <select id="keeperBackground">
                <option value="">Select Background</option>
                <option value="archivist">Archivist</option>
            </select>`;
    });

    afterEach(() => {
        Object.assign(characterState, createEmptyCharacterState());
        document.body.innerHTML = '';
    });

    test('lists the same cards the drawer shows', () => {
        const state = fixtureState();
        Object.assign(characterState, state);
        document.getElementById('keeperBackground').value = 'archivist';
        ui.updateEditQuestBuffsDropdown([], ['fantasy'], 120);
        const rendered = Array.from(document.querySelectorAll('#edit-quest-bonus-selection-container .quest-bonus-card'))
            .map(card => card.dataset.value);
        const listed = listQuestBonusCards(state, { background: 'archivist' }).map(card => card.value);
        expect(rendered).toEqual(listed);
        expect(listed[0]).toBe('[Background] Archivist Bonus');
        expect(listed).toContain('[Buff] Long Read Focus');
        expect(listed).toContain('[Item] Scatter Brain Scarab');
    });

    test('excluded temp buffs are omitted (and inactive ones)', () => {
        const values = listQuestBonusCards(fixtureState()).map(card => card.value);
        for (const name of TEMP_BUFFS_EXCLUDED_FROM_QUEST_BONUSES) {
            expect(values).not.toContain(`[Buff] ${name}`);
        }
        expect(values).not.toContain('[Buff] Enchanted Focus');
    });
});

describe('buildQuestBuffs', () => {
    afterEach(() => {
        Object.assign(characterState, createEmptyCharacterState());
        document.body.innerHTML = '';
    });

    const cards = listQuestBonusCards(fixtureState());
    const compass = cards.find(card => card.value === "[Item] Librarian's Compass");

    test('puts auto-applied first and recomputes when tags change', () => {
        expect(classifyBonusCardState(compass, ['new-author'])).toBe('auto-applied');
        const withTag = buildQuestBuffs(cards, ['[Item] Scatter Brain Scarab', '[Buff] Long Read Focus'], ['new-author']);
        expect(withTag[0]).toBe("[Item] Librarian's Compass");
        expect(withTag.slice(1)).toEqual(['[Buff] Long Read Focus', '[Item] Scatter Brain Scarab']);

        // Removing the tag drops the auto card
        const withoutTag = buildQuestBuffs(cards, ['[Item] Scatter Brain Scarab'], []);
        expect(withoutTag).toEqual(['[Item] Scatter Brain Scarab']);
    });

    test('an unmatched card is never serialised, even if selected', () => {
        expect(classifyBonusCardState(compass, ['fantasy'])).toBe('unmatched');
        expect(buildQuestBuffs(cards, ["[Item] Librarian's Compass"], ['fantasy'])).toEqual([]);
    });

    test('no book (null tags) keeps nothing; the add form (undefined tags) keeps the selection', () => {
        expect(buildQuestBuffs(cards, ['[Item] Scatter Brain Scarab'], null)).toEqual([]);
        expect(buildQuestBuffs(cards, ['[Item] Scatter Brain Scarab'], undefined)).toEqual(['[Item] Scatter Brain Scarab']);
    });

    test('matches what the drawer writes to its hidden input', () => {
        Object.assign(characterState, fixtureState());
        document.body.innerHTML = `
            <div id="edit-quest-bonus-selection-container"></div>
            <input id="edit-quest-buffs-select" type="hidden" />`;
        ui.updateEditQuestBuffsDropdown(['[Item] Scatter Brain Scarab'], ['new-author'], null);
        const written = JSON.parse(document.getElementById('edit-quest-buffs-select').value);
        expect(written).toEqual(buildQuestBuffs(cards, ['[Item] Scatter Brain Scarab'], ['new-author'], null));
    });

    test('clicking a Your Choice card re-serialises through the same rule', () => {
        Object.assign(characterState, fixtureState());
        document.body.innerHTML = `
            <div id="edit-quest-bonus-selection-container"></div>
            <input id="edit-quest-buffs-select" type="hidden" />`;
        ui.updateEditQuestBuffsDropdown([], ['new-author'], null);
        const scarab = document.querySelector('.quest-bonus-card[data-value="[Item] Scatter Brain Scarab"]');
        scarab.click();
        const written = JSON.parse(document.getElementById('edit-quest-buffs-select').value);
        expect(written).toEqual(["[Item] Librarian's Compass", '[Item] Scatter Brain Scarab']);
    });

    test('the same item equipped and in a passive slot is one bonus', () => {
        const state = createEmptyCharacterState();
        state[STORAGE_KEYS.EQUIPPED_ITEMS] = [{ name: 'Scatter Brain Scarab' }];
        state[STORAGE_KEYS.PASSIVE_ITEM_SLOTS] = [{ slotId: 's1', itemName: 'Scatter Brain Scarab' }];
        const twin = listQuestBonusCards(state);
        expect(twin.map(card => card.value)).toEqual(['[Item] Scatter Brain Scarab', '[Item] Scatter Brain Scarab']);
        expect(buildQuestBuffs(twin, ['[Item] Scatter Brain Scarab'], [])).toEqual(['[Item] Scatter Brain Scarab']);
    });

    test('a background without a card gives none', () => {
        expect(listQuestBonusCards(createEmptyCharacterState(), { background: 'toString' })).toEqual([]);
    });
});
