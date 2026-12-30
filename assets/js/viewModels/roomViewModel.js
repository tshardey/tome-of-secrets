/**
 * roomViewModel - what a room of the library shows for a given save.
 *
 * Pure: the caller passes in the room's description (restoration/rooms.js) and the saved values,
 * and gets a description of the picture back. It reads no state and writes no DOM. What the room
 * is made of comes from its data file; names, costs and prompts from restorationProjects.json.
 */

import { restorationProjects } from '../character-sheet/data.js';
import { DEFAULT_SKIN_TONE, ORIGINAL } from '../config/decorConfig.js';
import { getRewardText } from '../restoration/rewardText.js';
import { findRestorationQuest } from '../restoration/startProject.js';
import { repairsInRoom } from '../services/decorRules.js';

const READER = 'reader';

/** This room's projects only, each once, in the given order. */
function repairsOf(room, projectIds) {
    return [...new Set(projectIds)].filter((id) => Object.hasOwn(room.projects, id));
}

/**
 * Whether a layer or an object shows: every part of its `shows` in the data must hold, and
 * without a rule it always does. `choice` is [group, item], where 'original' is an item too.
 * @param {{ all?: string[], none?: string[], atLeast?: number, choice?: [string, string] }} [rule]
 * @param {string[]} repaired - This room's repairs, each once
 * @param {Object<string, string>} choices - Group id → item id
 */
function holds({ all = [], none = [], atLeast = 0, choice } = {}, repaired, choices) {
    return all.every((id) => repaired.includes(id))
        && !none.some((id) => repaired.includes(id))
        && repaired.length >= atLeast
        && (!choice || (choices[choice[0]] ?? ORIGINAL) === choice[1]);
}

/**
 * The picture layers to show for a set of repairs.
 * @param {Object} room
 * @param {string[]} repairedIds - Other rooms' projects do not count
 * @param {Object<string, string>} [choices] - The item in use of each group with `swaps`
 * @returns {Set<string>}
 */
export function visibleLayers(room, repairedIds, choices = {}) {
    const repaired = repairsOf(room, repairedIds);
    return new Set([...room.stack, ...room.over].filter((layer) => holds(room.shows[layer], repaired, choices)));
}

/**
 * The layers one more repair adds to the room: its own piece, and whatever its number improves.
 * @param {Object} room
 * @param {string} projectId
 * @param {string[]} repairedIds - Repairs the room already shows
 * @param {Object<string, string>} [choices]
 * @returns {string[]}
 */
export function layersAddedBy(room, projectId, repairedIds, choices = {}) {
    const before = visibleLayers(room, repairedIds, choices);
    return [...visibleLayers(room, [...repairedIds, projectId], choices)].filter((layer) => !before.has(layer));
}

/**
 * The room's repairs that are finished but have not been played in it yet.
 * @param {Object} room
 * @param {string[]} completed - Completed project ids, oldest first (any room)
 * @param {string[]} shown - Project ids that have already been shown
 * @returns {string[]} In the order completed
 */
export function pendingRepairs(room, completed, shown) {
    return repairsOf(room, completed).filter((id) => !shown.includes(id));
}

/** The Heart's cat sleeps while you read. */
const CATS = {
    cat: (reader) => reader === 'reading',
    'cat-awake': (reader) => reader !== 'reading'
};

/**
 * The objects in the room: this month's atmospheres, items with a picture, and the reader, who
 * has one skin tone. An object that needs the reader comes and goes with them.
 * @returns {Set<string>} Ids from room.objects, without its spots
 */
function visibleObjects(room, { atmospheres, itemNames, reader, skinTone, repaired, choices }) {
    const tone = room.objects.some(({ skin }) => skin === skinTone) ? skinTone : DEFAULT_SKIN_TONE;
    return new Set(room.objects.filter(({ id, spot, buff, item, skin, needs, shows }) =>
        !spot
        && (Boolean(reader) || (id !== READER && needs !== READER))
        && (CATS[id]?.(reader) ?? true)
        && (!skin || skin === tone)
        && (!buff || atmospheres.includes(buff))
        && (!item || itemNames.includes(item))
        && holds(shows, repaired, choices)
    ).map(({ id }) => id));
}

/** How a bought color is laid over the room, bottom to top: by the `blend` of its tint. */
const PAINTS = {
    color: ({ tint }) => [{ blend: 'color', color: tint }],
    // Stone is gray, so it needs its brightness changed as well as its hue.
    stone: ({ stone }) => [{ blend: 'color-dodge', color: stone.dodge }, { blend: 'multiply', color: stone.multiply }]
};

/**
 * The colors laid over the room, each with the masks that cut it to shape. A piece not yet
 * repaired shows the ruined picture's wall around it, so it has a mask of its own.
 * @returns {Array<{group: string, paint: Array<{blend: string, color: string}>, masks: string[]}>}
 */
function visibleTints(room, look, layers) {
    return Object.entries(room.tints)
        .filter(([group]) => look[group])
        .map(([group, { blend, always, maskPrefix, pieces = [] }]) => ({
            group,
            paint: PAINTS[blend](look[group]),
            masks: [always, ...pieces.map((piece) => `${maskPrefix}${piece}${layers.has(piece) ? '' : '-ruined'}`)]
        }));
}

/**
 * @param {Object} room - From restoration/rooms.js
 * @param {Object} save
 * @param {string[]} save.completed - Completed restoration project ids, oldest first
 * @param {string[]} save.shown - Repairs the room has already played
 * @param {number} save.blueprints
 * @param {Array<Object>} save.activeQuests
 * @param {string[]} save.itemNames - Items equipped or on display
 * @param {string} save.theme - One the room does not have becomes its first
 * @param {string[]} [save.atmospheres] - Atmospheric buff ids to show; unknown ones are ignored
 * @param {'reading'|'finished'|'choosing'|null} [save.reader] - Why someone is in the booth: a sprint, one
 *   that ended, or decorating; null for nobody
 * @param {Object<string, Object|null>} [save.look] - From lookOf: the item for each group, or null for the
 *   original look
 * @param {Object<string, string>} [save.choices] - For each group with `swaps`, the id of the item shown;
 *   a group not in it shows the original
 * @param {string} [save.skinTone] - The reader's; an unknown one shows brown
 */
export function createRoomViewModel(room, {
    completed, shown, blueprints, activeQuests, itemNames, theme, atmospheres = [], reader = null,
    look = {}, choices = {}, skinTone = DEFAULT_SKIN_TONE
}) {
    const repaired = repairsInRoom(repairsOf(room, completed), shown);
    const pending = pendingRepairs(room, completed, shown);
    const layers = visibleLayers(room, repaired, choices);

    const stateOf = ({ id, cost }) => {
        if (repaired.includes(id)) return 'repaired';
        if (pending.includes(id)) return 'waiting';
        if (findRestorationQuest(activeQuests, id)) return 'in-progress';
        return blueprints >= cost ? 'ready' : 'short';
    };

    return {
        room: room.key,
        theme: room.themes.includes(theme) ? theme : room.themes[0],
        layers,
        tints: visibleTints(room, look, layers),
        pending,
        objects: visibleObjects(room, { atmospheres, itemNames, reader, skinTone, repaired, choices }),
        repairedCount: repaired.length,
        projects: Object.entries(room.projects).map(([id, { camera, pin, outline }]) => {
            const project = restorationProjects[id];
            const { name, description, cost, completionPrompt, reward } = project;
            const state = stateOf(project);
            return {
                id, name, description, cost, completionPrompt,
                rewardText: getRewardText(reward),
                state,
                missingBlueprints: state === 'short' ? cost - blueprints : 0,
                camera, pin, outline
            };
        })
    };
}
