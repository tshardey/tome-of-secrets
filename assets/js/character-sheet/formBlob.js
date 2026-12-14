/**
 * The character-sheet form blob (localStorage STORAGE_KEYS.CHARACTER_SHEET_FORM): which form
 * elements it saves, and the values it holds that no form element backs.
 *
 * Both form writers (the autosave in formPersistence.js and saveState in state.js) build the
 * blob here, so they agree on what it contains. Cloud sync v2 stores each blob field as its own
 * part: a field one writer adds and the other drops flips between a value and "deleted" on
 * every save, and each flip that crosses another device's write is a collision.
 */

import { isRetiredFormField } from './dataMigrator.js';

/**
 * Blob values with no form element, kept from the stored blob on every form save.
 * - previousLevel: the last level whose level-up rewards were paid (CharacterController).
 * A new non-input value must be listed here, or the next form save deletes it.
 */
export const NON_INPUT_FORM_KEYS = Object.freeze(['previousLevel']);

/** Quest-creation dropdowns and other transient fields: never saved. */
const TRANSIENT_FIELD_IDS = new Set([
    'genre-quest-select',
    'side-quest-select',
    'dungeon-room-select',
    'dungeon-encounter-select',
    'dungeon-action-toggle',
    'restoration-wing-select',
    'restoration-project-select',
    'item-select',
    'ability-select',
    'xp-needed'
]);

/**
 * True when a form element's value belongs in the form blob.
 * @param {HTMLElement} element
 * @returns {boolean}
 */
export function shouldPersistFormElement(element) {
    if (!element || !element.id) return false;
    // Buttons; file inputs (their value cannot be set back); <output> is display only (stepper counts)
    if (['button', 'submit', 'file', 'output'].includes(element.type)) return false;
    // The quest creation form, and the Fund widget (its balance and ledger live in character
    // state; the deduct form fields are transient)
    if (element.id.startsWith('new-quest-') || element.id.startsWith('fund-')) return false;
    // Retired by the dollar economy (schema v18), or a stepper output
    if (isRetiredFormField(element.id)) return false;
    return !TRANSIENT_FIELD_IDS.has(element.id);
}

/**
 * The form blob to save: every persisted element's current value (an emptied field saves as
 * ''), plus the NON_INPUT_FORM_KEYS values from the stored blob. Nothing else from the stored
 * blob is kept, so retired fields and stepper outputs never come back.
 * @param {HTMLFormElement} form
 * @param {Object|null} storedBlob the blob currently in storage
 * @returns {Object}
 */
export function buildFormBlob(form, storedBlob) {
    const blob = {};
    const stored = storedBlob && typeof storedBlob === 'object' && !Array.isArray(storedBlob) ? storedBlob : {};
    for (const key of NON_INPUT_FORM_KEYS) {
        if (Object.prototype.hasOwnProperty.call(stored, key)) blob[key] = stored[key];
    }
    for (const element of form.elements) {
        if (shouldPersistFormElement(element)) blob[element.id] = element.value;
    }
    // keeperBackground is saved even when its select sits outside the form
    const keeperBackground = document.getElementById('keeperBackground');
    if (keeperBackground) blob.keeperBackground = keeperBackground.value;
    return blob;
}
