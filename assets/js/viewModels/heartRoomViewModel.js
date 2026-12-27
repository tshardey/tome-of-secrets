/**
 * heartRoomViewModel - what the Heart of the Library room shows for a given save.
 *
 * Pure: the caller passes in the saved values and gets a description back. It reads no
 * state and writes no DOM. Positions come from heartRoom.json; names, costs and prompts
 * from restorationProjects.json.
 */

import { heartRoom, restorationProjects } from '../character-sheet/data.js';
import { getRewardText } from '../restoration/rewardText.js';
import { findRestorationQuest } from '../restoration/startProject.js';

/** The Heart of the Library: the one wing with a room to enter (HeartRoomController.js). */
export const HEART_WING_ID = '6';
const NOOK = 'create-cozy-nooks';
const CAT_ITEM = 'Tome-Bound Cat';

const HEART_PROJECTS = Object.values(restorationProjects).filter((p) => p.wingId === HEART_WING_ID);
const HEART_IDS = new Set(HEART_PROJECTS.map((p) => p.id));

/** The pieces each repair fades in. `clean` ones join once the floor around them is clean. */
const REPAIR_LAYERS = {
    'restore-grand-entrance': { base: ['doors'] },
    'repair-front-desk': { base: ['desk'], clean: ['deskclean'] },
    // The fireplace is part of the reading nook.
    [NOOK]: { base: ['nook', 'hearth'], clean: ['nookclean', 'hearthclean'] },
    'restore-main-catalog': { base: ['catalog'] },
    'polish-grand-chandelier': { base: ['unlit', 'chandelier', ...heartRoom.flames.map((_flame, i) => `flame${i}`)] }
};

/** The rest of the room improves with the number of repairs. */
const LAYERS_BY_COUNT = [[2, 'floor'], [3, 'walls'], [4, 'bookcase'], [HEART_PROJECTS.length, 'full']];
const CLEAN_FLOOR_COUNT = 2;

/** Heart projects only, each once, in the given order. */
function heartOnly(projectIds) {
    return [...new Set(projectIds)].filter((id) => HEART_IDS.has(id));
}

/**
 * The picture layers to show for a set of repairs.
 * @param {string[]} shownProjectIds
 * @returns {Set<string>}
 */
export function visibleLayers(shownProjectIds) {
    const repaired = heartOnly(shownProjectIds);
    const layers = new Set(['rundown']);
    for (const [count, layer] of LAYERS_BY_COUNT) {
        if (repaired.length >= count) layers.add(layer);
    }
    for (const id of repaired) {
        const { base = [], clean = [] } = REPAIR_LAYERS[id] || {};
        base.forEach((layer) => layers.add(layer));
        if (repaired.length >= CLEAN_FLOOR_COUNT) clean.forEach((layer) => layers.add(layer));
    }
    return layers;
}

/**
 * The layers one more repair adds to the room: its own piece, and whatever its number improves.
 * @param {string} projectId
 * @param {string[]} repairedIds - Repairs the room already shows
 * @returns {string[]}
 */
export function layersAddedBy(projectId, repairedIds) {
    const before = visibleLayers(repairedIds);
    return [...visibleLayers([...repairedIds, projectId])].filter((layer) => !before.has(layer));
}

/**
 * Heart repairs that are finished but have not been played in the room yet.
 * @param {string[]} completed - Completed project ids, oldest first (any wing)
 * @param {string[]} shown - Project ids the room has already shown
 * @returns {string[]} In the order completed
 */
export function pendingRepairs(completed, shown) {
    return heartOnly(completed).filter((id) => !shown.includes(id));
}

/**
 * @param {Object} save
 * @param {string[]} save.completed - Completed restoration project ids, oldest first
 * @param {string[]} save.shown - Repairs the room has already played
 * @param {number} save.blueprints
 * @param {Array<Object>} save.activeQuests
 * @param {string[]} save.itemNames - Items equipped or on display
 * @param {'dark'|'light'} save.theme
 */
export function createHeartRoomViewModel({ completed, shown, blueprints, activeQuests, itemNames, theme }) {
    // A repair counts once it is both finished and shown, so the list never gets ahead of the picture.
    const repaired = heartOnly(completed).filter((id) => shown.includes(id));
    const pending = pendingRepairs(completed, shown);

    const stateOf = ({ id, cost }) => {
        if (repaired.includes(id)) return 'repaired';
        if (pending.includes(id)) return 'waiting';
        if (findRestorationQuest(activeQuests, id)) return 'in-progress';
        return blueprints >= cost ? 'ready' : 'short';
    };

    return {
        theme,
        layers: visibleLayers(repaired),
        pending,
        // The cat lies on the booth's blanket, so it waits for the nook.
        catAwake: itemNames.includes(CAT_ITEM) && repaired.includes(NOOK),
        repairedCount: repaired.length,
        projects: HEART_PROJECTS.map((project) => {
            const { id, name, description, cost, completionPrompt, reward } = project;
            const { camera, pin, outline } = heartRoom.projects[id];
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
