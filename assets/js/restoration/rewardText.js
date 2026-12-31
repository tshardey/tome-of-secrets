import { payoutParts, projectPayout } from './restorationRewards.js';

/**
 * What finishing a restoration project unlocks or pays, in words.
 * @param {{ type?: string, description?: string, monsterXp?: number, dollars?: number }} [reward] - `reward` from restorationProjects.json
 * @returns {string}
 */
export function getRewardText(reward) {
    if (!reward) return 'Unknown reward';
    switch (reward.type) {
        case 'passiveItemSlot':
            return 'Unlock a display slot';
        case 'passiveFamiliarSlot':
            return 'Unlock an adoption slot';
        case 'resources':
            return payoutParts(projectPayout(reward)).join(' and ');
        case 'special':
            return reward.description || 'Special reward';
        default:
            return reward.type ? `Unlock ${reward.type}` : 'Special reward';
    }
}
