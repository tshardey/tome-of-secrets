/**
 * QuestService - Handles quest-related calculations and transformations
 */

import { decodeHtmlEntities } from '../utils/sanitize.js';

/**
 * Format buffs array for display (removes prefixes)
 * @param {Array<string>} buffs - Array of buff strings with prefixes
 * @returns {string} Formatted buff string for display
 */
export function formatBuffsForDisplay(buffs) {
    if (!buffs || buffs.length === 0) {
        return '-';
    }
    
    return buffs.map(b => {
        const decoded = decodeHtmlEntities(b.replace(/^\[(Buff|Item|Background)\] /, ''));
        return decoded;
    }).join(', ');
}

/**
 * Format quest prompt for display
 * @param {Object} quest - Quest object
 * @returns {string} Formatted prompt string
 */
export function formatQuestPrompt(quest) {
    // For Extra Credit, don't show prompt
    if (quest.type === '⭐ Extra Credit') {
        return '-';
    }
    return quest.prompt || '';
}

/**
 * Determine reward indicator and tooltip for a quest
 * @param {Object} quest - Quest object
 * @param {string} listType - 'active', 'completed', or 'discarded'
 * @param {Object} receipt - Receipt object (optional, will be calculated if needed)
 * @returns {Object} { indicator: string, tooltip: string }
 */
export function getQuestRewardIndicator(quest, listType, receipt = null) {
    const rewards = quest.rewards || {};
    
    // Active quests use the receipt the caller previewed (finishPreview.previewActiveQuestReceipts)
    if (!receipt && listType === 'completed' && quest.receipt) {
        receipt = quest.receipt;
        // Ensure receipt has blueprints if quest rewards do (for quests completed before blueprint fix)
        if (rewards.blueprints && rewards.blueprints > 0) {
            if (!receipt.base) receipt.base = {};
            if (!receipt.final) receipt.final = {};
            if (!receipt.base.blueprints || receipt.base.blueprints === 0) {
                receipt.base.blueprints = rewards.blueprints;
            }
            if (!receipt.final.blueprints || receipt.final.blueprints === 0) {
                receipt.final.blueprints = rewards.blueprints;
            }
        }
    }
    
    // Format receipt as tooltip text
    const tooltipText = receipt ? formatReceiptTooltip(receipt, listType) : null;
    
    // Determine indicator
    let indicator = '';
    let tooltip = '';
    
    if (listType === 'active' && (quest.buffs?.length > 0 || hasReceiptModifiers(receipt))) {
        tooltip = tooltipText || 'Will receive buffs';
        indicator = '*';
    } else if (listType === 'completed' && (rewards.modifiedBy && rewards.modifiedBy.length > 0 || receipt)) {
        if (tooltipText) {
            tooltip = tooltipText;
        } else if (rewards.modifiedBy) {
            tooltip = `Modified by: ${rewards.modifiedBy.map(m => decodeHtmlEntities(m)).join(', ')}`;
        } else {
            tooltip = 'Modified';
        }
        indicator = '✓';
    }
    
    return { indicator, tooltip };
}

const RETIRED_CURRENCIES = new Set(['inkDrops', 'paperScraps']);
const RETIRED_CURRENCY_TEXT = /ink\s*drops?|paper\s*scraps?/i;

/**
 * True for a receipt line stored before v18 that paid Ink Drops or Paper Scraps.
 * Old completed quests keep their stored receipts; these lines are hidden, never shown.
 * @param {Object} mod - Receipt modifier entry
 * @returns {boolean}
 */
export function isRetiredCurrencyReceiptLine(mod) {
    if (!mod || typeof mod !== 'object') return false;
    if (RETIRED_CURRENCIES.has(mod.currency)) return true;
    return RETIRED_CURRENCY_TEXT.test(String(mod.description ?? ''));
}

/**
 * True when a receipt has a modifier line the tooltip would show (retired-currency lines are hidden).
 * @param {Object|null} receipt
 * @returns {boolean}
 */
export function hasReceiptModifiers(receipt) {
    return Array.isArray(receipt?.modifiers) && receipt.modifiers.some(mod => !isRetiredCurrencyReceiptLine(mod));
}

/**
 * Format receipt as text for tooltip display
 * @param {Object} receipt - Receipt object from Reward.getReceipt()
 * @param {string} listType - 'active' or 'completed'
 * @returns {string} Text string for tooltip
 */
export function formatReceiptTooltip(receipt, listType = 'active') {
    if (!receipt || !receipt.base) {
        return listType === 'active' ? 'Will receive buffs' : 'Modified';
    }

    const lines = [];
    
    // Base rewards
    const baseParts = [];
    if (receipt.base.xp > 0) baseParts.push(`${receipt.base.xp} XP`);
    if (receipt.base.dollars > 0) baseParts.push(`$${receipt.base.dollars}`);
    if (receipt.base.blueprints > 0) baseParts.push(`${receipt.base.blueprints} Blueprints`);
    
    if (baseParts.length > 0) {
        lines.push(`Base: ${baseParts.join(', ')}`);
    }
    
    // Modifiers
    const modifiers = Array.isArray(receipt.modifiers)
        ? receipt.modifiers.filter(mod => !isRetiredCurrencyReceiptLine(mod))
        : [];
    if (modifiers.length > 0) {
        lines.push('Modifiers:');
        modifiers.forEach(mod => {
            lines.push(`  • ${mod.source}: ${mod.description}`);
        });
    }
    
    // Final rewards
    const finalParts = [];
    if (receipt.final.xp > 0) finalParts.push(`${receipt.final.xp} XP`);
    if (receipt.final.dollars > 0) finalParts.push(`$${receipt.final.dollars}`);
    if (receipt.final.blueprints > 0) finalParts.push(`${receipt.final.blueprints} Blueprints`);
    
    if (finalParts.length > 0) {
        lines.push(`Final: ${finalParts.join(', ')}`);
    }
    
    return lines.join('\n');
}

