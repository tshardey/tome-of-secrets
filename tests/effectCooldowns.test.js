/**
 * @jest-environment jsdom
 *
 * GH #172: the every-2-months effect cooldown. A use in game month M blocks M and M+1 and is
 * available again from M+2 (December -> February). Covers the pure period math, StateAdapter,
 * ModifierPipeline, the catalogue items that promise the cadence, End of Month, and the save
 * path (validateCharacterState, the v21 migration, cloud save parts and applySnapshot).
 */
import fs from 'node:fs';
import path from 'node:path';
import {
    COOLDOWNS,
    buildCooldownEntry,
    cooldownLabel,
    cooldownsSurvivingMonthEnd,
    isCooldownEntryAvailable,
    nextAvailablePeriod
} from '../assets/js/services/effectCooldowns.js';
import { TRIGGERS, validateEffect } from '../assets/js/services/effectSchema.js';
import { ModifierPipeline } from '../assets/js/services/ModifierPipeline.js';
import { EffectRegistry } from '../assets/js/services/EffectRegistry.js';
import { Reward } from '../assets/js/services/RewardCalculator.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { STORAGE_KEYS, createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import {
    SCHEMA_VERSION,
    validateCharacterState,
    resetSchemaWriteGateForTests
} from '../assets/js/character-sheet/dataValidator.js';
import { migrateState, migrateToVersion21 } from '../assets/js/character-sheet/dataMigrator.js';
import { snapshotToParts, partsToSnapshot } from '../assets/js/services/saveParts.js';
import { writeSnapshotLocally as applySnapshot } from '../assets/js/services/saveSnapshot.js';
import { getStateKey } from '../assets/js/character-sheet/persistence.js';
import { characterState, loadState, saveState } from '../assets/js/character-sheet/state.js';

const BIMONTHLY = COOLDOWNS.EVERY_2_MONTHS;
const at = (month, year) => ({ month, year });
const clone = (value) => JSON.parse(JSON.stringify(value));

function loadJson(filename) {
    const fullPath = path.join(path.resolve(process.cwd(), '..'), 'assets', 'data', filename);
    return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

const catalog = {
    keeperBackgrounds: loadJson('keeperBackgrounds.json'),
    schoolBenefits: loadJson('schoolBenefits.json'),
    masteryAbilities: loadJson('masteryAbilities.json'),
    allItems: loadJson('allItems.json'),
    temporaryBuffs: loadJson('temporaryBuffs.json'),
    temporaryBuffsFromRewards: loadJson('temporaryBuffsFromRewards.json')
};

/** Resolve ON_ACTIVATE for a state, through EffectRegistry + ModifierPipeline with a real StateAdapter. */
function activations(state, period, formData = {}) {
    const stateAdapter = new StateAdapter(state);
    const effects = EffectRegistry.getActiveEffects(TRIGGERS.ON_ACTIVATE, { state, formData }, catalog);
    const result = ModifierPipeline.resolve(TRIGGERS.ON_ACTIVATE, { ...period, stateAdapter }, effects, new Reward());
    const mods = (result.receipt?.modifiers || []).filter((mod) => mod?.type === 'effect:activate');
    return { stateAdapter, effects, mods };
}

function stateWithPassiveItem(itemName, { familiar = false } = {}) {
    const state = createEmptyCharacterState();
    const key = familiar ? STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS : STORAGE_KEYS.PASSIVE_ITEM_SLOTS;
    state[key] = [{ slotId: 'slot-1', itemName }];
    return state;
}

describe('every-2-months period math (effectCooldowns.js)', () => {
    it('is available with no recorded use', () => {
        expect(isCooldownEntryAvailable(null, BIMONTHLY, at('January', '2027'))).toBe(true);
        expect(isCooldownEntryAvailable(undefined, BIMONTHLY, at('January', '2027'))).toBe(true);
    });

    it('a use in January blocks January and February and frees March', () => {
        const used = buildCooldownEntry(BIMONTHLY, at('January', '2027'));
        expect(used).toEqual({ month: 'January', year: '2027', cadence: BIMONTHLY });
        expect(isCooldownEntryAvailable(used, BIMONTHLY, at('January', '2027'))).toBe(false);
        expect(isCooldownEntryAvailable(used, BIMONTHLY, at('February', '2027'))).toBe(false);
        expect(isCooldownEntryAvailable(used, BIMONTHLY, at('March', '2027'))).toBe(true);
        expect(isCooldownEntryAvailable(used, BIMONTHLY, at('June', '2028'))).toBe(true);
        expect(nextAvailablePeriod(used, BIMONTHLY)).toEqual(at('March', '2027'));
    });

    it('wraps the year: a use in December is available again in February', () => {
        const used = buildCooldownEntry(BIMONTHLY, at('December', '2026'));
        expect(isCooldownEntryAvailable(used, BIMONTHLY, at('December', '2026'))).toBe(false);
        expect(isCooldownEntryAvailable(used, BIMONTHLY, at('January', '2027'))).toBe(false);
        expect(isCooldownEntryAvailable(used, BIMONTHLY, at('February', '2027'))).toBe(true);
        expect(nextAvailablePeriod(used, BIMONTHLY)).toEqual(at('February', '2027'));
        // November -> January also crosses the year
        const nov = buildCooldownEntry(BIMONTHLY, at('November', '2026'));
        expect(isCooldownEntryAvailable(nov, BIMONTHLY, at('December', '2026'))).toBe(false);
        expect(isCooldownEntryAvailable(nov, BIMONTHLY, at('January', '2027'))).toBe(true);
    });

    it('needs a game month and year, like monthly', () => {
        expect(isCooldownEntryAvailable(null, BIMONTHLY, at('', '2027'))).toBe(false);
        expect(isCooldownEntryAvailable(null, BIMONTHLY, {})).toBe(false);
        expect(buildCooldownEntry(BIMONTHLY, at('March', ''))).toBeNull();
    });

    it('falls back to the monthly rule when the tracker moved before the use or a name will not parse', () => {
        const used = buildCooldownEntry(BIMONTHLY, at('March', '2027'));
        expect(isCooldownEntryAvailable(used, BIMONTHLY, at('February', '2027'))).toBe(true);
        const odd = { month: 'Marchember', year: '2027', cadence: BIMONTHLY };
        expect(isCooldownEntryAvailable(odd, BIMONTHLY, at('Marchember', '2027'))).toBe(false);
        expect(isCooldownEntryAvailable(odd, BIMONTHLY, at('April', '2027'))).toBe(true);
        expect(nextAvailablePeriod(odd, BIMONTHLY)).toBeNull();
    });

    it('a stored every-2-months use still blocks when asked as monthly (passive -> equipped swap)', () => {
        const used = buildCooldownEntry(BIMONTHLY, at('January', '2027'));
        expect(isCooldownEntryAvailable(used, COOLDOWNS.MONTHLY, at('February', '2027'))).toBe(false);
        expect(nextAvailablePeriod(used, COOLDOWNS.MONTHLY)).toEqual(at('March', '2027'));
        expect(isCooldownEntryAvailable(used, COOLDOWNS.MONTHLY, at('March', '2027'))).toBe(true);
    });

    it('leaves monthly and per-use behaviour unchanged', () => {
        const monthly = buildCooldownEntry(COOLDOWNS.MONTHLY, at('January', '2027'));
        expect(monthly).toEqual({ month: 'January', year: '2027' });
        expect(isCooldownEntryAvailable(monthly, COOLDOWNS.MONTHLY, at('January', '2027'))).toBe(false);
        expect(isCooldownEntryAvailable(monthly, COOLDOWNS.MONTHLY, at('February', '2027'))).toBe(true);
        expect(nextAvailablePeriod(monthly, COOLDOWNS.MONTHLY)).toBeNull();

        expect(buildCooldownEntry('per_use')).toEqual({ used: true });
        expect(isCooldownEntryAvailable(null, 'per-use')).toBe(true);
        expect(isCooldownEntryAvailable({ used: true }, 'per_use', at('May', '2030'))).toBe(false);
    });

    it('End of Month keeps every-2-months entries and clears the rest', () => {
        const entries = {
            'item:a': { month: 'January', year: '2027', cadence: BIMONTHLY },
            'school:Evocation': { month: 'January', year: '2027' },
            'item:b': { used: true }
        };
        expect(cooldownsSurvivingMonthEnd(entries)).toEqual({ 'item:a': entries['item:a'] });
        expect(cooldownsSurvivingMonthEnd(null)).toEqual({});
    });

    it('labels each cadence', () => {
        expect(cooldownLabel('monthly')).toBe('Monthly');
        expect(cooldownLabel('every-2-months')).toBe('Every 2 months');
        expect(cooldownLabel(null)).toBe('No cooldown');
    });

    it('validateEffect accepts the known cadences and rejects others', () => {
        const effect = (cooldown) => ({ trigger: 'ON_ACTIVATE', modifier: { type: 'ACTIVATE', action: 'x' }, cooldown });
        expect(validateEffect(effect('monthly')).valid).toBe(true);
        expect(validateEffect(effect('every-2-months')).valid).toBe(true);
        expect(validateEffect(effect('per_use')).valid).toBe(true);
        expect(validateEffect(effect(undefined)).valid).toBe(true);
        expect(validateEffect(effect('bimonthly'))).toEqual({ valid: false, error: 'Invalid cooldown: bimonthly' });
    });
});

describe('StateAdapter every-2-months cooldowns', () => {
    it('consumes, blocks for two game months, and survives End of Month', () => {
        const adapter = new StateAdapter(createEmptyCharacterState());
        const key = 'item:lantern-of-foresight';
        expect(adapter.isEffectCooldownAvailable(key, BIMONTHLY, at('January', '2027'))).toBe(true);
        expect(adapter.consumeEffectCooldown(key, BIMONTHLY, at('January', '2027'))).toBe(true);
        expect(adapter.getEffectCooldownEntry(key)).toEqual({ month: 'January', year: '2027', cadence: BIMONTHLY });

        adapter.consumeEffectCooldown('school:Evocation', 'monthly', at('January', '2027'));
        adapter.resetMonthlyCooldowns();
        expect(adapter.getEffectCooldownEntry('school:Evocation')).toBeNull();
        expect(adapter.isEffectCooldownAvailable(key, BIMONTHLY, at('February', '2027'))).toBe(false);
        adapter.resetMonthlyCooldowns();
        expect(adapter.isEffectCooldownAvailable(key, BIMONTHLY, at('March', '2027'))).toBe(true);
    });

    it('keeps the monthly wrappers and shape as before', () => {
        const adapter = new StateAdapter(createEmptyCharacterState());
        expect(adapter.consumeCooldown('school:Evocation', 'March', '2026')).toBe(true);
        expect(adapter.state[STORAGE_KEYS.EFFECT_COOLDOWNS]['school:Evocation']).toEqual({ month: 'March', year: '2026' });
        expect(adapter.isCooldownAvailable('school:Evocation', 'March', '2026')).toBe(false);
        expect(adapter.isCooldownAvailable('school:Evocation', 'April', '2026')).toBe(true);
    });
});

describe('catalogue items with an every-2-months passive activation', () => {
    const PASSIVE_BIMONTHLY = [
        ['Lantern of Foresight', 'reroll_prompt_or_die', false],
        ['The Scepter of Knowledge', 'ignore_prompt_read_nonfiction', false],
        ['Celestial Koi Fish', 'switch_genre_quest_to_opposing', true],
        ['The Crossroads Fox', 'fox_chooses_from_tbr', true]
    ];

    it.each(PASSIVE_BIMONTHLY)('%s in a passive slot resolves with the every-2-months cadence', (name, action, familiar) => {
        const item = catalog.allItems[name];
        expect(item.passiveBonus).toMatch(/once every 2 months/i);

        const state = stateWithPassiveItem(name, { familiar });
        const first = activations(state, at('January', '2027'));
        expect(first.effects.map((e) => e.effect.cooldown)).toEqual([BIMONTHLY]);
        const mod = first.mods.find((m) => m.action === action);
        expect(mod).toMatchObject({ eligible: true, cooldown: BIMONTHLY, cooldownKey: `item:${item.id}` });

        first.stateAdapter.consumeEffectCooldown(mod.cooldownKey, mod.cooldown, at('January', '2027'));
        const feb = activations(state, at('February', '2027')).mods.find((m) => m.action === action);
        expect(feb.eligible).toBe(false);
        expect(feb.availableFrom).toEqual(at('March', '2027'));
        expect(feb.reason).toBe('Used January 2027; available again March 2027');
        expect(activations(state, at('March', '2027')).mods.find((m) => m.action === action).eligible).toBe(true);
    });

    it.each([
        ['Lantern of Foresight', 'reroll_prompt_or_die'],
        ['The Scepter of Knowledge', 'ignore_prompt_read_nonfiction'],
        ['The Crossroads Fox', 'fox_chooses_from_tbr']
    ])('%s equipped keeps its monthly activation', (name, action) => {
        const state = createEmptyCharacterState();
        state[STORAGE_KEYS.EQUIPPED_ITEMS] = [{ name }];
        const { effects, mods } = activations(state, at('January', '2027'));
        expect(effects.map((e) => e.effect.cooldown)).toEqual(['monthly']);
        expect(mods.find((m) => m.action === action)).toMatchObject({ eligible: true, cooldown: 'monthly' });
    });

    it('moving the Lantern from its passive slot to equipped keeps the two-month block', () => {
        const state = stateWithPassiveItem('Lantern of Foresight');
        const jan = activations(state, at('January', '2027'));
        const mod = jan.mods.find((m) => m.action === 'reroll_prompt_or_die');
        jan.stateAdapter.consumeEffectCooldown(mod.cooldownKey, mod.cooldown, at('January', '2027'));
        jan.stateAdapter.resetMonthlyCooldowns();

        state[STORAGE_KEYS.PASSIVE_ITEM_SLOTS] = [];
        state[STORAGE_KEYS.EQUIPPED_ITEMS] = [{ name: 'Lantern of Foresight' }];
        const feb = activations(state, at('February', '2027')).mods.find((m) => m.action === 'reroll_prompt_or_die');
        expect(feb).toMatchObject({ cooldown: 'monthly', eligible: false, availableFrom: at('March', '2027') });
    });

    it('Celestial Koi Fish has no activation when equipped (its switch is the passive)', () => {
        const state = createEmptyCharacterState();
        state[STORAGE_KEYS.EQUIPPED_ITEMS] = [{ name: 'Celestial Koi Fish' }];
        expect(activations(state, at('January', '2027')).effects).toEqual([]);
    });

    it('every catalogue passiveBonus that promises "every 2 months" has an every-2-months passive effect', () => {
        const promising = Object.values(catalog.allItems).filter((item) => /every 2 months|every other month/i.test(item.passiveBonus || ''));
        expect(promising.length).toBeGreaterThanOrEqual(4);
        for (const item of promising) {
            const passive = (item.effects || []).filter((e) => e.slot === 'passive' && e.cooldown === BIMONTHLY);
            expect({ name: item.name, count: passive.length }).toEqual({ name: item.name, count: 1 });
        }
    });
});

describe('every-2-months cooldowns in the save', () => {
    const used = { month: 'December', year: '2026', cadence: BIMONTHLY };

    beforeEach(() => {
        localStorage.clear();
        resetSchemaWriteGateForTests();
    });

    it('validateCharacterState keeps the cadence and the monthly shape', () => {
        const out = validateCharacterState({
            ...createEmptyCharacterState(),
            [STORAGE_KEYS.EFFECT_COOLDOWNS]: {
                'item:the-crossroads-fox': used,
                'school:Evocation': { month: 'December', year: '2026', cadence: 'monthly' },
                'item:bad': { month: 'December', year: '2026', cadence: 'weekly' }
            }
        });
        expect(out[STORAGE_KEYS.EFFECT_COOLDOWNS]).toEqual({
            'item:the-crossroads-fox': used,
            'school:Evocation': { month: 'December', year: '2026' },
            'item:bad': { month: 'December', year: '2026' }
        });
    });

    it('the v21 migration passes v20 cooldowns through and repairs a missing map', () => {
        expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(21);
        const v20 = { ...createEmptyCharacterState(), [STORAGE_KEYS.EFFECT_COOLDOWNS]: { 'school:Evocation': { month: 'May', year: '2026' } } };
        expect(migrateState(clone(v20), { fromVersion: 20 })[STORAGE_KEYS.EFFECT_COOLDOWNS]).toEqual(v20[STORAGE_KEYS.EFFECT_COOLDOWNS]);
        expect(migrateToVersion21({ [STORAGE_KEYS.EFFECT_COOLDOWNS]: [] })[STORAGE_KEYS.EFFECT_COOLDOWNS]).toEqual({});
        expect(migrateToVersion21({})[STORAGE_KEYS.EFFECT_COOLDOWNS]).toEqual({});
        const v21 = { [STORAGE_KEYS.EFFECT_COOLDOWNS]: { 'item:x': used } };
        expect(migrateToVersion21(v21)).toEqual(v21);
    });

    it('survives the cloud save parts round trip and applySnapshot', async () => {
        const state = { ...createEmptyCharacterState(), [STORAGE_KEYS.EFFECT_COOLDOWNS]: { 'item:the-crossroads-fox': used } };
        const snapshot = { version: SCHEMA_VERSION, data: { formData: {}, characterState: state, monthlyCompletedBooks: [] } };
        const parts = snapshotToParts(snapshot);
        expect(parts.get(`state.${STORAGE_KEYS.EFFECT_COOLDOWNS}`)).toEqual({ 'item:the-crossroads-fox': used });

        const back = partsToSnapshot(new Map(JSON.parse(JSON.stringify([...parts]))), SCHEMA_VERSION);
        await applySnapshot(back);
        const stored = await getStateKey(STORAGE_KEYS.EFFECT_COOLDOWNS, {});
        expect(stored['item:the-crossroads-fox']).toEqual(used);

        const reloaded = new StateAdapter({ ...createEmptyCharacterState(), [STORAGE_KEYS.EFFECT_COOLDOWNS]: stored });
        expect(reloaded.isEffectCooldownAvailable('item:the-crossroads-fox', BIMONTHLY, at('January', '2027'))).toBe(false);
        expect(reloaded.isEffectCooldownAvailable('item:the-crossroads-fox', BIMONTHLY, at('February', '2027'))).toBe(true);
    });
});

describe('per-use cooldowns in the save (#234)', () => {
    const KEY = 'item:test-per-use';
    const cooldowns = (entries) => validateCharacterState({
        ...createEmptyCharacterState(),
        [STORAGE_KEYS.EFFECT_COOLDOWNS]: entries
    })[STORAGE_KEYS.EFFECT_COOLDOWNS];

    beforeEach(() => {
        localStorage.clear();
        resetSchemaWriteGateForTests();
        document.body.innerHTML = '<form id="character-sheet"></form>';
        Object.assign(characterState, createEmptyCharacterState());
    });

    it('a used per-use effect is still unavailable after save and reload, until End of Month', async () => {
        const form = document.getElementById('character-sheet');
        const adapter = new StateAdapter(characterState);
        expect(adapter.isEffectCooldownAvailable(KEY, COOLDOWNS.PER_USE)).toBe(true);
        expect(adapter.consumeEffectCooldown(KEY, COOLDOWNS.PER_USE)).toBe(true);
        await saveState(form);

        // Reload twice: the first load must not write a stripped map back over the save.
        for (let reload = 1; reload <= 2; reload += 1) {
            Object.assign(characterState, createEmptyCharacterState());
            await loadState(form);
            expect(characterState[STORAGE_KEYS.EFFECT_COOLDOWNS]).toEqual({ [KEY]: { used: true } });
            expect(new StateAdapter(characterState).isEffectCooldownAvailable(KEY, COOLDOWNS.PER_USE)).toBe(false);
        }

        // Unchanged rule: End of Month clears per-use entries.
        const reloaded = new StateAdapter(characterState);
        reloaded.resetMonthlyCooldowns();
        expect(reloaded.isEffectCooldownAvailable(KEY, COOLDOWNS.PER_USE)).toBe(true);
    });

    it('stores only the canonical { used: true } shape', () => {
        expect(cooldowns({ [` ${KEY} `]: { used: true, extra: 1, cadence: 'per-use' } })).toEqual({ [KEY]: { used: true } });
    });

    it('still drops malformed entries', () => {
        expect(cooldowns({
            a: { used: false }, b: { used: 'true' }, c: { used: 1 }, d: {}, e: null, f: [], g: 'used',
            h: { month: 'May' }, i: { year: '2026' }, ' ': { used: true }
        })).toEqual({});
    });

    it('a dated entry keeps its exact shape even with a stray used flag', () => {
        expect(cooldowns({
            m: { month: 'May', year: '2026', used: true },
            b: { month: 'May', year: '2026', cadence: BIMONTHLY, used: true }
        })).toEqual({
            m: { month: 'May', year: '2026' },
            b: { month: 'May', year: '2026', cadence: BIMONTHLY }
        });
    });
});
