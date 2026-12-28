/**
 * decorRules - the pure rules of decorating the Heart room: what is unlocked, and which colors
 * are on show. Buying is StateAdapter.buyDecoration; prices and names are in decorConfig.js.
 */

import { restorationProjects, wings } from '../character-sheet/data.js';
import { DECOR_GROUPS } from '../config/decorConfig.js';

const isHeartProject = (projectId) => wings[restorationProjects[projectId]?.wingId]?.id === 'heart-of-library';

/**
 * @param {string} itemId
 * @returns {{ group: string, id: string, name: string, price: number, swatch: string, tint: string }|null}
 *   null for an item the shop does not sell, and for the free original look
 */
export function findItem(itemId) {
    for (const { id: group, items } of DECOR_GROUPS) {
        const item = items.find(({ id }) => id === itemId);
        if (item) return { group, ...item };
    }
    return null;
}

/**
 * When a repair counts: once it is both finished and shown, so nothing gets ahead of the picture.
 * What unlocks a group is asked of StateAdapter.getRepairsInRoom(), which takes `shownIds` from the save.
 * @param {string[]} completedIds - Finished restoration projects, oldest first
 * @param {string[]} shownIds - Repairs the room has played
 * @returns {string[]} In the order completed
 */
export function repairsInRoom(completedIds, shownIds) {
    return completedIds.filter((id) => shownIds.includes(id));
}

/**
 * @param {string} groupId
 * @param {string[]} repairedIds - Repairs the room has shown; other wings' projects do not count
 * @returns {boolean}
 */
export function isGroupUnlocked(groupId, repairedIds) {
    const needs = DECOR_GROUPS.find(({ id }) => id === groupId)?.needs;
    if (!needs) return false;
    const repaired = new Set((repairedIds || []).filter(isHeartProject));
    return needs.project ? repaired.has(needs.project) : repaired.size >= needs.repairs;
}

/**
 * The tint of each group, or null for its original look: also when the group is locked, the item
 * is unknown or from another group, or the one in use is not owned.
 * @param {{ inUse: Object<string, string>, ownedIds: string[],
 *   preview: { group: string, itemId: string }|null, repairedIds: string[] }} options
 *   `preview`: the item being tried. It wins over `inUse` and need not be owned.
 * @returns {{ walls: string|null, rug: string|null, booth: string|null }}
 */
export function lookOf({ inUse, ownedIds, preview, repairedIds }) {
    return Object.fromEntries(DECOR_GROUPS.map(({ id: group }) => {
        const trying = preview?.group === group;
        const itemId = trying ? preview.itemId : inUse?.[group];
        const item = findItem(itemId);
        const shows = item?.group === group
            && (trying || (ownedIds || []).includes(itemId))
            && isGroupUnlocked(group, repairedIds);
        return [group, shows ? item.tint : null];
    }));
}
