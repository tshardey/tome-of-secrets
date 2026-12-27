/**
 * What finishing a restoration project unlocks, in words.
 * @param {{ type?: string, description?: string }} [reward] - `reward` from restorationProjects.json
 * @returns {string}
 */
export function getRewardText(reward) {
    if (!reward) return 'Unknown reward';
    switch (reward.type) {
        case 'passiveItemSlot':
            return 'Unlock a display slot';
        case 'passiveFamiliarSlot':
            return 'Unlock an adoption slot';
        case 'special':
            return reward.description || 'Special reward';
        default:
            return reward.type ? `Unlock ${reward.type}` : 'Special reward';
    }
}
