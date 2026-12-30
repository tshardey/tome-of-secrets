/**
 * roomViewModel - what a room of the library shows for a given save.
 *
 * Pure: the caller passes in the room's description (restoration/rooms.js) and the saved values,
 * and gets a description of the picture back. It reads no state and writes no DOM. What the room
 * is made of comes from its data file; names, costs and prompts from restorationProjects.json.
 */

import { restorationProjects } from '../character-sheet/data.js';
import { DEFAULT_SKIN_TONE } from '../config/decorConfig.js';
import { getRewardText } from '../restoration/rewardText.js';
import { holds, repairsOf } from '../restoration/showRule.js';
import { findRestorationQuest } from '../restoration/startProject.js';
import { repairsInRoom } from '../services/decorRules.js';

const READER = 'reader';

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

/** The own place that draws an object, or the object it stands in for: the Heart's two cats share one. */
export function ownPlaceOf(room, { id, standIn }) {
    return room.spots.find(({ object }) => object && (object === id || object === standIn));
}

/**
 * The objects in the room: this month's atmospheres, items with a picture, and the reader, who
 * has one skin tone. An object that needs the reader comes and goes with them. One with an own
 * place shows when its thing stands there, wherever else the item may be.
 * @returns {Set<string>} Ids from room.objects, without its spots
 */
function visibleObjects(room, { atmospheres, itemNames, places, reader, skinTone, repaired, choices }) {
    const tone = room.objects.some(({ skin }) => skin === skinTone) ? skinTone : DEFAULT_SKIN_TONE;
    const isInRoom = (object) => {
        const ownPlace = ownPlaceOf(room, object);
        return ownPlace ? Boolean(places[ownPlace.id]) : !object.item || itemNames.includes(object.item);
    };
    return new Set(room.objects.filter((object) => {
        const { id, spot, buff, skin, needs, shows } = object;
        return !spot
            && (Boolean(reader) || (id !== READER && needs !== READER))
            && (CATS[id]?.(reader) ?? true)
            && (!skin || skin === tone)
            && (!buff || atmospheres.includes(buff))
            && isInRoom(object)
            && holds(shows, repaired, choices);
    }).map(({ id }) => id));
}

/** The layers a bought color is laid over the room in, bottom to top: by the `blend` of its tint. */
export const BLEND_LAYERS = {
    color: ['color'],
    // Stone is gray, so it needs its brightness changed as well as its hue.
    stone: ['color-dodge', 'multiply']
};
/** An item's color for each of those layers. */
const PAINTS = {
    color: ({ tint }) => [tint],
    stone: ({ stone }) => [stone.dodge, stone.multiply]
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
            paint: PAINTS[blend](look[group]).map((color, i) => ({ blend: BLEND_LAYERS[blend][i], color })),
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
 * @param {string[]} save.itemNames - Items equipped or on display. They bring the objects without an own place
 * @param {string} save.theme - One the room does not have becomes its first
 * @param {string[]} [save.atmospheres] - Atmospheric buff ids to show; unknown ones are ignored
 * @param {'reading'|'finished'|'choosing'|null} [save.reader] - Why someone is in the booth: a sprint, one
 *   that ended, or decorating; null for nobody
 * @param {Object<string, Object|null>} [save.look] - From lookOf: the item for each group, or null for the
 *   original look
 * @param {Object<string, string>} [save.choices] - For each group with `swaps`, the id of the item shown;
 *   a group not in it shows the original
 * @param {string} [save.skinTone] - The reader's; an unknown one shows brown
 * @param {Object<string, string>} [save.places] - From shownPlaces: spot id → piece id
 * @param {string|null} [save.markedSpot] - Id of the spot to point out, while the player chooses for it
 */
export function createRoomViewModel(room, {
    completed, shown, blueprints, activeQuests, itemNames, theme, atmospheres = [], reader = null,
    look = {}, choices = {}, skinTone = DEFAULT_SKIN_TONE,
    places = {}, markedSpot = null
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
        objects: visibleObjects(room, { atmospheres, itemNames, places, reader, skinTone, repaired, choices }),
        places: room.spots.filter(({ id }) => places[id]).map(({ id }) => ({ spot: id, piece: places[id] })),
        markedSpot,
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
