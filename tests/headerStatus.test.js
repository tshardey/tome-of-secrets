/**
 * @jest-environment jsdom
 */

import {
    initializeHeaderStatus,
    getCharacterData,
    calculateXPNeeded,
} from '../assets/js/components/HeaderStatus.js';
import { characterState, loadState } from '../assets/js/character-sheet/state.js';
import { safeSetJSON } from '../assets/js/utils/storage.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';

// Keep the game data small; only xpLevels is read.
jest.mock('../assets/js/character-sheet/data.js', () => ({
    xpLevels: {
        '1': 100,
        '5': 1750,
        '6': 500,
        '19': 9000,
        '20': 'Max',
    },
}));

const HEADER = `
    <div id="header-status">
        <span data-stat="level"></span>
        <span data-stat="xp"></span>
        <span class="header-status__xp-bar"><span data-stat-progress="xp"></span></span>
        <span data-stat="fund"></span>
        <span data-stat="blueprints"></span>
        <span data-stat="smp"></span>
    </div>`;

const stat = (name) => document.querySelector(`[data-stat="${name}"]`);

function resetCharacterState() {
    delete characterState[STORAGE_KEYS.FUND_BALANCE_CENTS];
    delete characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS];
}

describe('HeaderStatus', () => {
    // Load once up front so initializeHeaderStatus doesn't reload (and reset) the state
    // each test seeds below.
    beforeAll(async () => {
        await loadState();
    });

    beforeEach(() => {
        localStorage.clear();
        resetCharacterState();
        document.body.innerHTML = HEADER;
    });

    test('renders stats', async () => {
        safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, { level: 6, 'xp-current': 340, smp: '3' });
        characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] = 18500;
        characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] = 100;

        await initializeHeaderStatus();

        expect(stat('level').textContent).toBe('6');
        expect(stat('xp').textContent).toBe('340/500');
        expect(stat('fund').textContent).toBe('$185');
        expect(stat('blueprints').textContent).toBe('100');
        expect(stat('smp').textContent).toBe('3');
        expect(stat('fund').classList.contains('currency-negative')).toBe(false);
        expect(document.querySelector('[data-stat-progress="xp"]').style.width).toBe('68%');
        expect(document.getElementById('header-status').getAttribute('aria-label'))
            .toBe('Level 6, 340 of 500 XP, Fund $185, 100 Dusty Blueprints, 3 SMP');
    });

    test('a negative fund adds currency-negative', async () => {
        characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] = -500;
        await initializeHeaderStatus();
        expect(stat('fund').textContent).toBe('-$5');
        expect(stat('fund').classList.contains('currency-negative')).toBe(true);
    });

    test('renders with empty storage (pages without a saved character)', async () => {
        await expect(initializeHeaderStatus()).resolves.toBeUndefined();
        expect(stat('level').textContent).toBe('1');
        expect(stat('xp').textContent).toBe('0/100');
        expect(stat('fund').textContent).toBe('$0');
        expect(stat('blueprints').textContent).toBe('0');
        expect(stat('smp').textContent).toBe('0');
    });

    test('does nothing on a page without a header', async () => {
        document.body.innerHTML = '';
        await expect(initializeHeaderStatus()).resolves.toBeUndefined();
    });

    test('updates on tos:localStateChanged', async () => {
        await initializeHeaderStatus();
        safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, { level: 5, 'xp-current': 10 });
        characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] = 2550;
        window.dispatchEvent(new CustomEvent('tos:localStateChanged'));
        expect(stat('level').textContent).toBe('5');
        expect(stat('xp').textContent).toBe('10/1750');
        expect(stat('fund').textContent).toBe('$25.50');
    });

    test('updates on a storage event for a watched key only', async () => {
        await initializeHeaderStatus();
        // Another tab's write: raw setItem, so no tos:localStateChanged fires here.
        localStorage.setItem(STORAGE_KEYS.CHARACTER_SHEET_FORM, JSON.stringify({ level: 6 }));
        window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }));
        expect(stat('level').textContent).toBe('1');
        window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.CHARACTER_SHEET_FORM }));
        expect(stat('level').textContent).toBe('6');
    });

    test('does not poll', async () => {
        const spy = jest.spyOn(window, 'setInterval');
        await initializeHeaderStatus();
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
    });
});

describe('calculateXPNeeded', () => {
    test('reads xpLevels for the level', () => {
        expect(calculateXPNeeded(6)).toBe(500);
    });

    test('Max or an unknown level falls back to the previous level, then the default', () => {
        expect(calculateXPNeeded(20)).toBe(9000);
        expect(calculateXPNeeded(1)).toBe(100);
        expect(calculateXPNeeded(3)).toBe(100);
    });
});

describe('getCharacterData', () => {
    beforeEach(() => {
        localStorage.clear();
        resetCharacterState();
    });

    test('reads the form and character state', () => {
        safeSetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, { keeperName: 'Test Keeper', level: '5', 'xp-current': '150', smp: '3' });
        characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] = 2550;
        characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] = 5;
        expect(getCharacterData()).toEqual({
            name: 'Test Keeper', level: 5, xpCurrent: 150, fundBalanceCents: 2550, dustyBlueprints: 5, smp: 3,
        });
    });

    test('defaults when nothing is saved', () => {
        expect(getCharacterData()).toEqual({
            name: '', level: 1, xpCurrent: 0, fundBalanceCents: 0, dustyBlueprints: 0, smp: 0,
        });
    });
});
