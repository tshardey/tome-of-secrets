/**
 * decorRules - the pure rules of decorating the library's rooms: what is unlocked, and what is on
 * show. Buying is StateAdapter.buyDecoration; prices and names are in decorConfig.js.
 */

import { DECOR_GROUPS } from '../config/decorConfig.js';
import { roomOfProject } from '../restoration/rooms.js';

/**
 * @param {string} roomKey
 * @returns {Object[]} The groups of decorConfig.js for that room, in its order
 */
export function groupsOf(roomKey) {
    return DECOR_GROUPS.filter(({ room }) => room === roomKey);
}

/**
 * @typedef {Object} DecorItem
 * @property {string} group
 * @property {string} id
 * @property {string} name
 * @property {number} price
 * @property {string} swatch
 * @property {string} [tint]
 * @property {{ dodge: string, multiply: string }} [stone]
 */

/**
 * @param {string} itemId
 * @returns {DecorItem|null}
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
 * Counts the repairs of the group's own room; other rooms' do not count.
 * @param {string} groupId
 * @param {string[]} repairedIds - Repairs their rooms have shown
 * @returns {boolean} Always true for a group without `needs`
 */
export function isGroupUnlocked(groupId, repairedIds) {
    const group = DECOR_GROUPS.find(({ id }) => id === groupId);
    if (!group) return false;
    const { needs, room } = group;
    if (!needs) return true;
    const repaired = new Set((repairedIds || []).filter((id) => roomOfProject(id) === room));
    return needs.project ? repaired.has(needs.project) : repaired.size >= needs.repairs;
}

/**
 * The item each of a room's groups shows, or null for the original look: also when the group is
 * locked, the item is unknown or from another group, or the one in use is not owned.
 * @param {string} roomKey
 * @param {{ inUse: Object<string, string>, ownedIds: string[],
 *   preview: { group: string, itemId: string }|null, repairedIds: string[] }} options
 *   `preview`: the item being tried. It wins over `inUse` and need not be owned.
 * @returns {Object<string, DecorItem|null>} By group id
 */
export function lookOf(roomKey, { inUse, ownedIds, preview, repairedIds }) {
    return Object.fromEntries(groupsOf(roomKey).map(({ id: group }) => {
        const trying = preview?.group === group;
        const itemId = trying ? preview.itemId : inUse?.[group];
        const item = findItem(itemId);
        const shows = item?.group === group
            && (trying || (ownedIds || []).includes(itemId))
            && isGroupUnlocked(group, repairedIds);
        return [group, shows ? item : null];
    }));
}
