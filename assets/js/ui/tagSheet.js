/**
 * The tag sheet: the full chip tag picker in a near full-height Sheet, with Done and Cancel.
 * Opened from the Finished sheet's tags row ("Edit ›"). It never writes state; the caller
 * decides what to do with the picked ids.
 *
 * Markup: #tag-sheet in _includes/shell/sheets.html.
 */
import { Sheet } from './Sheet.js';
import { renderTagPicker, readTagPicker } from '../utils/tagPicker.js';

let sheet = null;
let pending = null;

function settle(value) {
    const resolve = pending;
    pending = null;
    if (resolve) resolve(value);
}

function ensureSheet(root) {
    if (sheet && sheet.root === root) return sheet;
    sheet = new Sheet(root, { onClose: () => settle(null) });
    const done = root.querySelector('[data-tag-sheet-done]');
    if (done) {
        done.addEventListener('click', () => {
            settle(readTagPicker(root.querySelector('.tag-sheet__picker')));
            sheet.close();
        });
    }
    return sheet;
}

/**
 * @param {{ selected?: string[], applicable?: Set<string>, readOnly?: Set<string>, trigger?: HTMLElement }} options
 *   selected: the tags to start from; applicable: tags something equipped rewards (marked);
 *   readOnly: ids shown pressed and disabled (the book type's derived tags), never returned
 * @returns {Promise<string[]|null>} the picked ids on Done; null on Cancel, Escape or close
 */
export function openTagSheet({ selected = [], applicable = new Set(), readOnly = new Set(), trigger } = {}) {
    const root = document.getElementById('tag-sheet');
    if (!root) return Promise.resolve(null);
    const tagSheet = ensureSheet(root);
    // A second open while one is pending cancels the first
    settle(null);
    const picker = root.querySelector('.tag-sheet__picker');
    renderTagPicker(picker, selected, applicable, { readOnly });
    return new Promise((resolve) => {
        pending = resolve;
        if (!tagSheet.isOpen) tagSheet.open(trigger);
    });
}
