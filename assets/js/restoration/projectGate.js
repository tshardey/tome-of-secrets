/**
 * projectGate - the one place that says whether a restoration project may start and whether a room of
 * the library may be entered. Everything that offers or starts a project asks here.
 *
 * A project's `opens` in restorationProjects.json names its rule: 'room-unlocked' and
 * 'room-encounters' ask about its `room`; without one it waits for its whole wing. Whether a project
 * is finished, in progress or affordable is not asked here.
 *
 * Pure: the caller passes in the saved values.
 */

import { dungeonRooms, restorationProjects } from '../character-sheet/data.js';
import { checkRoomCompletionStatus } from '../services/DungeonDeckService.js';
import { isUnlocked } from './mapLooks.js';
import { HEART, projectsOfRoom } from './rooms.js';
import { findRestorationQuest } from './startProject.js';
import { isWingReadyForRestoration } from './wingProgress.js';

/** @typedef {{ completedQuests: Object[], activeQuests: Object[], completedProjects: string[] }} GateSave */

const projectOf = (projectId) => (Object.hasOwn(restorationProjects, projectId) ? restorationProjects[projectId] : null);

/**
 * @param {import('../character-sheet/stateAdapter.js').StateAdapter} stateAdapter
 * @returns {GateSave}
 */
export function gateSaveOf(stateAdapter) {
    return {
        completedQuests: stateAdapter.getCompletedQuests() || [],
        activeQuests: stateAdapter.getActiveAssignments() || [],
        completedProjects: stateAdapter.getCompletedRestorationProjects()
    };
}

/**
 * A room opens with its first dungeon quest. Once one of its steps is in progress or finished it
 * stays open, also when that dungeon quest is deleted.
 * @param {string} roomKey - 'heart', which is always open, or a dungeon room's number, built or not
 * @param {GateSave} save
 * @returns {boolean}
 */
export function isRoomOpen(roomKey, save) {
    return roomKey === HEART
        || isUnlocked(roomKey, save)
        || projectsOfRoom(roomKey).some(({ id }) =>
            save.completedProjects.includes(id) || findRestorationQuest(save.activeQuests, id) !== null);
}

function areEncountersDone(roomNumber, { completedQuests }) {
    const { completedEncounters, totalEncounters } = checkRoomCompletionStatus(roomNumber, completedQuests);
    return totalEncounters > 0 && completedEncounters.size === totalEncounters;
}

/**
 * @param {string} projectId
 * @param {GateSave} save
 * @returns {boolean} False for an unknown project
 */
export function isProjectOpen(projectId, save) {
    const project = projectOf(projectId);
    if (!project) return false;
    if (project.opens === 'room-unlocked') return isRoomOpen(project.room, save);
    if (project.opens === 'room-encounters' && areEncountersDone(project.room, save)) return true;
    return isWingReadyForRestoration(project.wingId, save.completedQuests);
}

/**
 * @param {string} projectId
 * @param {GateSave} save
 * @returns {string|null} What the player still has to do, or null when the project may start
 */
export function closedText(projectId, save) {
    if (isProjectOpen(projectId, save)) return null;
    const project = projectOf(projectId);
    if (!project) return 'This restoration project does not exist.';
    if (project.opens === 'room-unlocked') return 'Draw this room from the dungeon deck first.';
    if (project.opens === 'room-encounters') {
        return dungeonRooms[project.room]?.encountersDetailed.length === 1
            ? "Complete this room's encounter first."
            : "Complete both of this room's encounters first.";
    }
    return 'Complete all dungeon rooms in this wing to unlock restoration projects.';
}

/**
 * @param {string} wingId
 * @param {GateSave} save
 * @returns {string[]} The wing's unfinished projects that may start, in file order; one in progress is among them
 */
export function openProjectIds(wingId, save) {
    return Object.keys(restorationProjects).filter((id) => restorationProjects[id].wingId === wingId
        && !save.completedProjects.includes(id)
        && isProjectOpen(id, save));
}
