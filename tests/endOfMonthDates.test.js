/**
 * @jest-environment jsdom
 */

import { EndOfMonthController } from '../assets/js/controllers/EndOfMonthController.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { STORAGE_KEYS, createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { logAtmosphereDay } from '../assets/js/services/atmosphereDays.js';

/**
 * End of Month resets each atmosphere's count but must keep the dates it was logged on:
 * without them, a sprint later the same day would pay that day a second time.
 */
describe('End of Month and the logged dates', () => {
    const DATES = ['2026-12-26', '2026-12-27'];
    let adapter;
    let controller;

    function setUp({ background = '', atmosphericBuffs }) {
        document.body.innerHTML = `
            <form id="character-sheet">
                <input id="level" value="1" />
                <select id="keeperBackground">
                    <option value=""></option>
                    <option value="groveTender">Grove Tender</option>
                </select>
                <select id="wizardSchool"><option value=""></option></select>
                <select id="librarySanctum"><option value=""></option></select>
                <input id="books-completed-month" value="0" />
                <button type="button" class="end-of-month-button">End Month</button>
            </form>`;
        document.getElementById('keeperBackground').value = background;

        const state = createEmptyCharacterState();
        state[STORAGE_KEYS.ATMOSPHERIC_BUFFS] = atmosphericBuffs;
        adapter = new StateAdapter(state);
        controller = new EndOfMonthController(adapter, document.getElementById('character-sheet'), {
            ui: {
                renderAtmosphericBuffs: jest.fn(),
                renderTemporaryBuffs: jest.fn(),
                updateQuestBuffsDropdown: jest.fn(),
                renderQuestDrawHelpers: jest.fn(),
                renderActivatedAbilities: jest.fn(),
                renderShelfBooks: jest.fn()
            },
            saveState: jest.fn()
        });
        controller.initialize(new Set(), jest.fn(), jest.fn());
    }

    const endMonth = () => document.querySelector('.end-of-month-button').click();

    beforeEach(() => {
        jest.spyOn(window, 'confirm').mockReturnValue(false);
    });

    afterEach(() => {
        controller.destroy();
        jest.restoreAllMocks();
        document.body.innerHTML = '';
    });

    test('End of Month resets the count and keeps the dates', () => {
        setUp({
            atmosphericBuffs: {
                'the-cozy-hearth': { daysUsed: 5, isActive: true, loggedOn: [...DATES] },
                'the-candlight-study': { daysUsed: 2, isActive: false, loggedOn: ['2026-12-01'] }
            }
        });
        endMonth();
        expect(adapter.getAtmosphericBuffs()).toEqual({
            'the-cozy-hearth': { daysUsed: 0, isActive: false, loggedOn: DATES },
            'the-candlight-study': { daysUsed: 0, isActive: false, loggedOn: ['2026-12-01'] }
        });

        // What the dates are for: that day was already paid, so it does not count again.
        const { outcome, entry } = logAtmosphereDay(adapter.getAtmosphericBuff('the-cozy-hearth'), '2026-12-27');
        expect([outcome, entry.daysUsed]).toEqual(['already', 0]);
    });

    test("Grove Tender's forced buff keeps its dates too, and stays active", () => {
        setUp({
            background: 'groveTender',
            atmosphericBuffs: { 'the-soaking-in-nature': { daysUsed: 9, isActive: false, loggedOn: [...DATES] } }
        });
        endMonth();
        expect(adapter.getAtmosphericBuff('the-soaking-in-nature'))
            .toEqual({ daysUsed: 0, isActive: true, loggedOn: DATES });
    });
});
