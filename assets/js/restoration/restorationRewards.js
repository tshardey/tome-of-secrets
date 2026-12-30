/**
 * What a finished restoration project and a restored wing pay in XP and dollars. Asked by the
 * completion (QuestController), its preview (finishPreview.js) and RestorationController, which pay
 * it once, directly: it is no ADR-003 effect, so no multiplier or item changes it.
 */
import { GAME_CONFIG } from '../config/gameConfig.js';

/** @typedef {{ xp: number, dollars: number }} Payout */

/**
 * What a project pays by itself, on top of what its quest pays.
 * @param {{ type?: string, monsterXp?: number, dollars?: number }} [reward] - `reward` from
 *   restorationProjects.json; `monsterXp` counts in defeated monsters
 * @returns {Payout} zeros for a slot or any other reward
 */
export function projectPayout(reward) {
    if (reward?.type !== 'resources') return { xp: 0, dollars: 0 };
    return {
        xp: (reward.monsterXp || 0) * GAME_CONFIG.rewards.encounter.monster.xp,
        dollars: reward.dollars || 0
    };
}

/**
 * What restoring the last project of a wing pays.
 * @param {string} wingId
 * @returns {Payout}
 */
export function wingPayout(wingId) {
    const { wingCompletionRewards, wingCompletionRewardsByWing } = GAME_CONFIG.restoration;
    const { xp, dollars } = wingCompletionRewardsByWing[wingId] || wingCompletionRewards;
    return { xp, dollars };
}

/**
 * A payout in words, without what it does not pay: ['60 XP', '$30'].
 * @param {Payout} payout
 * @returns {string[]}
 */
export function payoutParts({ xp, dollars }) {
    return [xp > 0 && `${xp} XP`, dollars > 0 && `$${dollars}`].filter(Boolean);
}
