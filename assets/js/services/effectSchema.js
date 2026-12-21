import { isKnownCooldown } from './effectCooldowns.js';

export const TRIGGERS = Object.freeze({
    ON_QUEST_COMPLETED: 'ON_QUEST_COMPLETED',
    ON_QUEST_DRAFTED: 'ON_QUEST_DRAFTED',
    ON_MONTH_END: 'ON_MONTH_END',
    ON_MONTH_START: 'ON_MONTH_START',
    ON_BOOK_COMPLETED: 'ON_BOOK_COMPLETED',
    ON_STATE_LOAD: 'ON_STATE_LOAD',
    ON_ACTIVATE: 'ON_ACTIVATE'
});

/**
 * Modifier types the pipeline resolves. There is deliberately no MULTIPLY: every bonus is a
 * flat amount (dollar economy), and scripts/validate-data.js rejects MULTIPLY in catalog JSON.
 */
export const MODIFIER_TYPES = Object.freeze({
    ADD_FLAT: 'ADD_FLAT',
    PREVENT: 'PREVENT',
    GRANT_RESOURCE: 'GRANT_RESOURCE',
    UNLOCK_SLOT: 'UNLOCK_SLOT',
    ACTIVATE: 'ACTIVATE'
});

/** Numeric reward resources an effect modifier may target (the fields on `Reward`). */
export const RESOURCES = Object.freeze(['xp', 'dollars', 'blueprints']);

export const RESOLUTION_ORDER = Object.freeze([
    MODIFIER_TYPES.ADD_FLAT,
    MODIFIER_TYPES.GRANT_RESOURCE,
    MODIFIER_TYPES.PREVENT
]);

/**
 * Supported condition keys for trigger payload matching.
 * Note: this list is informational/documentation only; validation remains permissive.
 */
export const CONDITION_KEYS = Object.freeze([
    'questType',
    'encounterType',
    'encounterAction',
    'genre',
    'pageCount',
    'hasTag',
    'tagMatch',
    'isNewAuthor',
    'hasAtmosphericBuff',
    // Used by Conjuration school quest-complete effect.
    'hasFamiliarEquipped'
]);

const VALID_TRIGGER_SET = new Set(Object.values(TRIGGERS));
const VALID_MODIFIER_SET = new Set(Object.values(MODIFIER_TYPES));

/**
 * Loose comparison for effect JSON (handles legacy / hand-edited casing).
 * @param {unknown} triggerValue
 * @param {string} expected - e.g. TRIGGERS.ON_MONTH_START
 */
export function effectTriggerIs(triggerValue, expected) {
    if (triggerValue === expected) return true;
    if (typeof triggerValue === 'string' && typeof expected === 'string') {
        return triggerValue.trim().toUpperCase() === expected.trim().toUpperCase();
    }
    return false;
}

export function validateEffect(effect) {
    if (!effect || typeof effect !== 'object' || Array.isArray(effect)) {
        return { valid: false, error: 'Effect must be an object' };
    }

    const { trigger, modifier } = effect;
    if (!VALID_TRIGGER_SET.has(trigger)) {
        return { valid: false, error: `Invalid trigger: ${trigger}` };
    }

    if (!modifier || typeof modifier !== 'object' || Array.isArray(modifier)) {
        return { valid: false, error: 'Effect modifier must be an object' };
    }

    if (!VALID_MODIFIER_SET.has(modifier.type)) {
        return { valid: false, error: `Invalid modifier type: ${modifier.type}` };
    }

    // `cooldown` is optional; when present it must be a known cadence (effectCooldowns.COOLDOWNS).
    if (effect.cooldown != null && !isKnownCooldown(effect.cooldown)) {
        return { valid: false, error: `Invalid cooldown: ${effect.cooldown}` };
    }

    return { valid: true };
}
