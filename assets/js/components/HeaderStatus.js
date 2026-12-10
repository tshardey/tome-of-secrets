/**
 * HeaderStatus — the level / XP / Fund / Dusty Blueprints / SMP summary in the site
 * header, on every page. Replaces the floating status widget.
 *
 * Markup (from _includes/shell/header.html): `#header-status` containing
 * `[data-stat="level|xp|fund|blueprints|smp"]` and an optional `[data-stat-progress="xp"]`
 * bar. Values are written as text; the header owns the labels and layout.
 */

import { safeGetJSON } from '../utils/storage.js';
import { STORAGE_KEYS } from '../character-sheet/storageKeys.js';
import { loadState, characterState, isStateLoaded } from '../character-sheet/state.js';
import { parseIntOr } from '../utils/helpers.js';
import * as data from '../character-sheet/data.js';
import { formatCents } from '../services/FundLedgerService.js';

const DEFAULT_XP_NEEDED = 100;

/** Storage keys whose cross-tab changes re-render the header. */
const WATCHED_KEYS = new Set([
    STORAGE_KEYS.CHARACTER_SHEET_FORM,
    STORAGE_KEYS.DUSTY_BLUEPRINTS,
    STORAGE_KEYS.FUND_BALANCE_CENTS,
]);

/**
 * XP needed to go from `level` to the next one.
 * @param {number} level
 * @returns {number}
 */
export function calculateXPNeeded(level) {
    if (!data.xpLevels) return DEFAULT_XP_NEEDED;

    const xpNeeded = data.xpLevels[String(level)];
    if (xpNeeded === 'Max' || xpNeeded === undefined) {
        // Max level or unknown: use the previous level's requirement, or the default.
        if (level > 1) {
            const prevXP = data.xpLevels[String(level - 1)];
            return typeof prevXP === 'number' ? prevXP : DEFAULT_XP_NEEDED;
        }
        return DEFAULT_XP_NEEDED;
    }
    return typeof xpNeeded === 'number' ? xpNeeded : DEFAULT_XP_NEEDED;
}

/**
 * The character summary, read from the saved form and character state.
 * Safe with nothing saved (pages without a character sheet).
 */
export function getCharacterData() {
    const formData = safeGetJSON(STORAGE_KEYS.CHARACTER_SHEET_FORM, {}) || {};
    const fund = characterState[STORAGE_KEYS.FUND_BALANCE_CENTS];
    return {
        name: formData.keeperName || '',
        level: parseIntOr(formData.level, 1),
        xpCurrent: parseIntOr(formData['xp-current'], 0),
        fundBalanceCents: Number.isFinite(fund) ? fund : 0,
        dustyBlueprints: characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] || 0,
        smp: parseIntOr(formData.smp, 0),
    };
}

function setStat(root, name, text) {
    const node = root.querySelector(`[data-stat="${name}"]`);
    if (node) node.textContent = text;
    return node;
}

function render(root) {
    const c = getCharacterData();
    const xpNeeded = calculateXPNeeded(c.level);
    const fundText = formatCents(c.fundBalanceCents);

    setStat(root, 'level', String(c.level));
    setStat(root, 'xp', `${c.xpCurrent}/${xpNeeded}`);
    const fundNode = setStat(root, 'fund', fundText);
    fundNode?.classList.toggle('currency-negative', c.fundBalanceCents < 0);
    setStat(root, 'blueprints', String(c.dustyBlueprints));
    setStat(root, 'smp', String(c.smp));

    const bar = root.querySelector('[data-stat-progress="xp"]');
    if (bar) {
        const pct = xpNeeded > 0 ? Math.max(0, Math.min(100, Math.round((c.xpCurrent / xpNeeded) * 100))) : 0;
        bar.style.width = `${pct}%`;
    }

    // One readable summary for screen readers; the visible stats are terse.
    root.setAttribute(
        'aria-label',
        `Level ${c.level}, ${c.xpCurrent} of ${xpNeeded} XP, Fund ${fundText}, `
        + `${c.dustyBlueprints} Dusty Blueprints, ${c.smp} SMP`,
    );
}

/**
 * Render the header stats and keep them current. No polling: state changes in this
 * tab fire `tos:localStateChanged`, other tabs fire `storage`.
 * @returns {Promise<void>}
 */
export async function initializeHeaderStatus() {
    const root = document.getElementById('header-status');
    if (!root) return;

    if (!isStateLoaded) {
        await loadState();
    }

    const update = () => render(root);
    update();

    window.addEventListener('tos:localStateChanged', update);
    window.addEventListener('storage', (event) => {
        // key === null: another tab cleared storage.
        if (event.key === null || WATCHED_KEYS.has(event.key)) update();
    });
}
