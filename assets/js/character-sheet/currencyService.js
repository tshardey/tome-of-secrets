import { characterState } from './state.js';
import { STORAGE_KEYS } from './storageKeys.js';
import { parseIntOr } from '../utils/helpers.js';
import { classifyRewardItem, detectTemporaryBuffsInText, temporaryBuffEntry } from '../services/completionCore.js';

/**
 * Factory that returns the updateCurrency(rewards) function with dependencies bound via closure.
 */
export function createUpdateCurrency(stateAdapter, ui, dataModule) {
    return function updateCurrency(rewards) {
        if (!rewards) return;
        const xpCurrent = document.getElementById('xp-current');
        const dustyBlueprints = document.getElementById('dustyBlueprints');

        if (xpCurrent && rewards.xp > 0) {
            const currentXP = parseIntOr(xpCurrent.value, 0);
            xpCurrent.value = currentXP + rewards.xp;
            // Setting a field fires no event, so the bar and Level Up are told here.
            ui.updateXpProgressBar();
        }

        // Dollars go straight into the Fund (character state); addFunds ignores values <= 0.
        if (rewards.dollars > 0 && typeof stateAdapter?.addFunds === 'function') {
            stateAdapter.addFunds(rewards.dollars);
        }

        // Note: blueprints are awarded via stateAdapter, so we sync from characterState
        if (dustyBlueprints) {
            dustyBlueprints.value = characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] || 0;
        }

        const refreshBuffViews = () => {
            ui.renderTemporaryBuffs();
            const wearableSlotsInput = document.getElementById('wearable-slots');
            const nonWearableSlotsInput = document.getElementById('non-wearable-slots');
            const familiarSlotsInput = document.getElementById('familiar-slots');
            ui.updateQuestBuffsDropdown(wearableSlotsInput, nonWearableSlotsInput, familiarSlotsInput);
        };

        // Items and temp buffs from rewards (completionCore.classifyRewardItem, shared with the
        // Finished sheet's preview)
        if (rewards.items && rewards.items.length > 0) {
            rewards.items.forEach(itemName => {
                const target = classifyRewardItem(itemName, dataModule);
                if (target?.kind === 'buff') {
                    stateAdapter.addTemporaryBuff(target.entry);
                    refreshBuffViews();
                } else if (target?.kind === 'item') {
                    stateAdapter.addInventoryItem(target.item);
                }
            });

            // Temporary buffs named in the reward text (completionCore.detectTemporaryBuffsInText)
            const rewardText = rewards.items.join(' ');
            for (const buffName of detectTemporaryBuffsInText(rewardText, stateAdapter.getTemporaryBuffs(), dataModule.temporaryBuffs)) {
                stateAdapter.addTemporaryBuff(temporaryBuffEntry(buffName, dataModule.temporaryBuffs[buffName]));
                refreshBuffViews();
            }
        }
    };
}
