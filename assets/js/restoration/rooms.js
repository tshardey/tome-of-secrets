/**
 * rooms - which rooms of the library are built (have a picture to enter), and which room a
 * restoration project belongs to. This list is the only place that decides a room exists.
 *
 * A room is one data file in assets/data, named `<something>Room.json`. Its `key` is the one in
 * libraryMap.json: 'heart', or the dungeon room's number as a string. It says what the room looks
 * like; viewModels/roomViewModel.js reads it. A project's `room` in restorationProjects.json may
 * name a room that is not built yet.
 */

import { cursedTomeRoom, hallOfWhispersRoom, heartRoom, restorationProjects } from '../character-sheet/data.js';

export const HEART = 'heart';

/** The Heart first. A test that mocks data.js without rooms must still be able to import this file. */
const ROOMS = [heartRoom, cursedTomeRoom, hallOfWhispersRoom].filter(Boolean);

/**
 * @param {string} key
 * @returns {Object|null} The room's description, or null when it is not built
 */
export function getRoom(key) {
    return ROOMS.find((room) => room.key === key) ?? null;
}

/** @returns {Object[]} The Heart first */
export function builtRooms() {
    return [...ROOMS];
}

/**
 * @param {string} section - A section's id, which is also its hash
 * @returns {Object|null}
 */
export function roomOfSection(section) {
    return ROOMS.find((room) => room.section === section) ?? null;
}

/**
 * Where a sprint is read: its record may name no room, or one this version does not have.
 * @param {string|null} [key] - A room's key
 * @returns {string|undefined} That room's section, or the Heart's
 */
export function sectionOrHeart(key) {
    return (getRoom(key) ?? getRoom(HEART))?.section;
}

/**
 * @param {string} projectId
 * @returns {string|null} The room's key, built or not; null when the project has none or is unknown
 */
export function roomOfProject(projectId) {
    return restorationProjects?.[projectId]?.room ?? null;
}

/**
 * @param {string} key
 * @returns {Object[]} Restoration projects, in file order
 */
export function projectsOfRoom(key) {
    if (!key) return []; // most projects have no room
    return Object.values(restorationProjects ?? {}).filter(({ room }) => room === key);
}
