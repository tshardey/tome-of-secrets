/**
 * showRule - when a layer, an object or a room's own place shows: the `shows` of a room's data.
 */

import { ORIGINAL } from '../config/decorConfig.js';

/** This room's projects only, each once, in the given order. */
export function repairsOf(room, projectIds) {
    return [...new Set(projectIds)].filter((id) => Object.hasOwn(room.projects, id));
}

/**
 * Whether a layer or an object shows: every part of its `shows` in the data must hold, and
 * without a rule it always does. `choice` is [group, item], where 'original' is an item too.
 * @param {{ all?: string[], none?: string[], atLeast?: number, choice?: [string, string] }} [rule]
 * @param {string[]} repaired - This room's repairs, each once
 * @param {Object<string, string>} choices - Group id → item id
 */
export function holds({ all = [], none = [], atLeast = 0, choice } = {}, repaired, choices) {
    return all.every((id) => repaired.includes(id))
        && !none.some((id) => repaired.includes(id))
        && repaired.length >= atLeast
        && (!choice || (choices[choice[0]] ?? ORIGINAL) === choice[1]);
}
