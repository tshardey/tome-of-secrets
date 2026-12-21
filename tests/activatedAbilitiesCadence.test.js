/**
 * @jest-environment jsdom
 *
 * GH #172: the Activated Abilities tile shows the every-2-months cadence, the passive wording,
 * and when a used ability is next available; its button stays disabled until then.
 */
import { characterState } from '../assets/js/character-sheet/state.js';
import { renderActivatedAbilities } from '../assets/js/character-sheet/ui.js';
import { STORAGE_KEYS, createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';

function setPeriod(month, year) {
    document.getElementById('quest-month').value = month;
    document.getElementById('quest-year').value = year;
}

function koiTile() {
    renderActivatedAbilities();
    const tile = [...document.querySelectorAll('#activated-abilities-body .helper-tile')]
        .find((el) => el.querySelector('.helper-tile__title')?.textContent.startsWith('Celestial Koi Fish'));
    return {
        tile,
        cadence: tile?.querySelector('.helper-tile__cadence')?.textContent,
        effect: tile?.querySelector('.helper-tile__effect')?.textContent,
        status: tile?.querySelector('.helper-tile__status')?.textContent,
        button: tile?.querySelector('.activate-ability-btn')
    };
}

describe('Activated Abilities tile with an every-2-months cadence', () => {
    beforeEach(() => {
        document.body.innerHTML = `
            <input id="quest-month" /><input id="quest-year" />
            <select id="keeperBackground"></select><select id="wizardSchool"></select>
            <span id="activated-abilities-summary"></span>
            <div id="activated-abilities-body"></div>`;
        Object.keys(characterState).forEach((key) => delete characterState[key]);
        Object.assign(characterState, createEmptyCharacterState());
        characterState[STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS] = [{ slotId: 'f1', itemName: 'Celestial Koi Fish' }];
    });

    it('is available with no use, labelled Every 2 months with the passive wording', () => {
        setPeriod('January', '2027');
        const { tile, cadence, effect, status, button } = koiTile();
        expect(tile).toBeDefined();
        expect(cadence).toBe('Every 2 months');
        expect(effect).toMatch(/once every 2 months/i);
        expect(status).toBe('Available');
        expect(button.disabled).toBe(false);
        expect(button.dataset.cooldown).toBe('every-2-months');
    });

    it('shows when it is next available and stays disabled the month after a use', () => {
        characterState[STORAGE_KEYS.EFFECT_COOLDOWNS] = {
            'item:celestial-koi-fish': { month: 'January', year: '2027', cadence: 'every-2-months' }
        };
        setPeriod('February', '2027');
        const feb = koiTile();
        expect(feb.status).toBe('Used January 2027; available again March 2027');
        expect(feb.button.disabled).toBe(true);
        expect(feb.button.textContent).toBe('On cooldown');
        expect(feb.button.title).toBe('Available again March 2027');

        setPeriod('March', '2027');
        const march = koiTile();
        expect(march.status).toBe('Available');
        expect(march.button.disabled).toBe(false);
    });

    it('asks for the month and year when the tracker is blank', () => {
        setPeriod('', '');
        const { status, button } = koiTile();
        expect(status).toBe('Set Month/Year in Quests tracker');
        expect(button.disabled).toBe(true);
    });
});
