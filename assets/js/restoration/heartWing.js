/**
 * heartWing - which wing is the Heart of the Library: the one with a room to enter
 * (HeartRoomController.js), open from the start and without dungeon rooms.
 */

import { restorationProjects, wings } from '../character-sheet/data.js';

/**
 * Its key in wings.json, which is also the `wingId` of its restoration projects. Read when the page
 * loads, so a test that mocks data.js without wings must still be able to import this file.
 */
export const HEART_WING_ID = Object.keys(wings || {}).find((key) => wings[key].id === 'heart-of-library');

/**
 * @param {string} projectId
 * @returns {boolean} False for another wing's project and for an unknown one
 */
export function isHeartProject(projectId) {
    return HEART_WING_ID !== undefined && restorationProjects[projectId]?.wingId === HEART_WING_ID;
}
