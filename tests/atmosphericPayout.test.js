/**
 * @jest-environment jsdom
 */
import { computeAtmosphericPayout } from '../assets/js/services/atmosphericPayout.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { GAME_CONFIG } from '../assets/js/config/gameConfig.js';
import { initializeCharacterSheet } from '../assets/js/character-sheet.js';
import { characterState } from '../assets/js/character-sheet/state.js';

function mountForm({ sanctum = '', background = '', level = '1', school = '' } = {}) {
    document.body.innerHTML = `
        <form id="character-sheet">
            <select id="librarySanctum"><option value=""></option><option value="The Spire of Whispers">Spire</option></select>
            <select id="keeperBackground"><option value=""></option><option value="groveTender">Grove Tender</option></select>
            <input id="level" value="${level}" />
            <select id="wizardSchool"><option value=""></option></select>
        </form>`;
    const form = document.getElementById('character-sheet');
    form.querySelector('#librarySanctum').value = sanctum;
    form.querySelector('#keeperBackground').value = background;
    form.querySelector('#wizardSchool').value = school;
    return form;
}

function adapterWith(overrides = {}) {
    return new StateAdapter({ ...createEmptyCharacterState(), ...overrides });
}

describe('computeAtmosphericPayout', () => {
    afterEach(() => { document.body.innerHTML = ''; });

    it('pays associated buffs at the sanctum rate', () => {
        const form = mountForm({ sanctum: 'The Spire of Whispers' });
        const adapter = adapterWith({
            atmosphericBuffs: {
                'The Candlight Study': { daysUsed: 3, isActive: true }, // associated with the Spire
                "The Herbalist's Nook": { daysUsed: 3, isActive: true }
            }
        });
        const { reward } = computeAtmosphericPayout(adapter, form);
        expect(reward.dollars).toBe(
            3 * GAME_CONFIG.atmospheric.sanctumBonus + 3 * GAME_CONFIG.atmospheric.baseValue
        );
    });

    it('inactive days pay nothing', () => {
        const form = mountForm();
        const adapter = adapterWith({
            atmosphericBuffs: { 'The Candlight Study': { daysUsed: 5, isActive: false } }
        });
        expect(computeAtmosphericPayout(adapter, form).reward.dollars).toBe(0);
    });

    it('empty state pays 0 and does not throw', () => {
        const form = mountForm();
        const { reward, forcedBuffNames } = computeAtmosphericPayout(adapterWith(), form);
        expect(reward.dollars).toBe(0);
        expect(forcedBuffNames).toEqual([]);
    });

    it('works without a form by reading the document', () => {
        mountForm({ sanctum: 'The Spire of Whispers' });
        const adapter = adapterWith({
            atmosphericBuffs: { 'The Candlight Study': { daysUsed: 2, isActive: true } }
        });
        expect(computeAtmosphericPayout(adapter).reward.dollars).toBe(2 * GAME_CONFIG.atmospheric.sanctumBonus);
    });

    it('names the forced buffs for a Grove Tender', () => {
        const form = mountForm({ background: 'groveTender' });
        const { forcedBuffNames } = computeAtmosphericPayout(adapterWith(), form);
        expect(forcedBuffNames).toContain('The Soaking in Nature');
    });
});

describe('End of Month pays exactly the preview', () => {
    beforeEach(async () => {
        localStorage.clear();
        characterState.inventoryItems = [];
        characterState.equippedItems = [];
        characterState.activeAssignments = [];
        characterState.completedQuests = [];
        loadHTML('character-sheet.md');
        await initializeCharacterSheet();
    });

    it('pays the same dollars computeAtmosphericPayout previewed (sanctum, trackable item, Cat, level 7)', () => {
        characterState.equippedItems = [{ name: 'Garden Gnome' }, { name: 'Tome-Bound Cat' }];
        characterState.atmosphericBuffs = {
            'The Candlight Study': { daysUsed: 4, isActive: true },
            "The Herbalist's Nook": { daysUsed: 2, isActive: true },
            'The Cozy Hearth': { daysUsed: 6, isActive: false },
            'Garden Gnome': { daysUsed: 3, isActive: false }
        };
        const sanctum = document.getElementById('librarySanctum');
        sanctum.value = 'The Spire of Whispers';
        sanctum.dispatchEvent(new Event('change', { bubbles: true }));
        const level = document.getElementById('level');
        level.value = '7';
        level.dispatchEvent(new Event('change', { bubbles: true }));

        const form = document.getElementById('character-sheet');
        const adapter = new StateAdapter(characterState);
        const preview = computeAtmosphericPayout(adapter, form).reward.dollars;
        // Candlight 4×($2 sanctum + $1 Cat + $1 Focused) + Herbalist 2×($1 + $1 + $1) + Gnome 3×$1 = 25
        expect(preview).toBe(25);

        // Atmospheric payout is the only Fund credit End of Month makes today.
        const before = characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] || 0;
        document.querySelector('.end-of-month-button').click();
        expect(characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] - before).toBe(preview * 100);
    });
});
