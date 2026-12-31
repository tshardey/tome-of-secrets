/**
 * mapLooks - the one place that decides how the library map shows a room, a hallway and the Heart:
 * locked, in ruins or restored. Pure: the caller passes in the saved values.
 */

import { wings } from '../character-sheet/data.js';
import { checkRoomCompletionStatus } from '../services/DungeonDeckService.js';
import { HEART_WING_ID } from './heartWing.js';
import { projectsOfRoom } from './rooms.js';

/**
 * A room is unlocked once one of its quests is active or finished. Not to be confused with a wing,
 * which opens when all its rooms are cleared.
 * @param {string} roomNumber
 * @param {{ completedQuests: Array<Object>, activeQuests: Array<Object> }} quests
 * @returns {boolean}
 */
export function isUnlocked(roomNumber, { completedQuests, activeQuests }) {
    const status = checkRoomCompletionStatus(roomNumber, completedQuests, activeQuests);
    return status.challengeActive || status.challengeCompleted
        || status.activeEncounters.size > 0 || status.completedEncounters.size > 0;
}

/**
 * Clearing a room only makes it ready: restoration projects restore it. A room with projects of its
 * own needs every one of them; any other room is restored with its wing.
 * @param {string} roomNumber
 * @param {Object} save
 * @param {Array<Object>} save.completedQuests
 * @param {Array<Object>} save.activeQuests
 * @param {string[]} save.completedProjects
 * @param {boolean} save.isCleared - `isCompleted` of checkRoomCompletion (wingProgress.js)
 * @param {boolean} save.isWingRestored - Its wing is restored, or was recorded as completed: that
 *   outlasts a dungeon quest deleted later, although the wing counts as locked again
 * @returns {'locked'|'ruined'|'restored'}
 */
export function roomLook(roomNumber, { completedQuests, activeQuests, completedProjects, isCleared, isWingRestored }) {
    const own = projectsOfRoom(roomNumber);
    const isRestored = own.length > 0 ? own.every(({ id }) => completedProjects.includes(id)) : isWingRestored;
    if (isRestored) return 'restored';
    return isCleared || isUnlocked(roomNumber, { completedQuests, activeQuests }) ? 'ruined' : 'locked';
}

/**
 * The Heart is never locked, and restored only once its room has shown every repair.
 * @param {string[]} heartProjectIds - Every project of the Heart's wing
 * @param {string[]} repairsInRoom - StateAdapter.getRepairsInRoom()
 * @returns {'ruined'|'restored'}
 */
export function heartLook(heartProjectIds, repairsInRoom) {
    return heartProjectIds.every((id) => repairsInRoom.includes(id)) ? 'restored' : 'ruined';
}

/**
 * A hallway follows the rooms of its wing; the entrance hall follows the Heart.
 * @param {{ wing: string }} hall - From libraryMap.halls; `wing` is an `id` in wings.json
 * @param {Object} looks
 * @param {Array<'locked'|'ruined'|'restored'>} looks.roomLooksOfWing
 * @param {'ruined'|'restored'} looks.heartLook
 * @returns {'locked'|'ruined'|'restored'}
 */
export function hallLook(hall, { roomLooksOfWing, heartLook: lookOfHeart }) {
    if (hall.wing === wings[HEART_WING_ID].id) return lookOfHeart;
    if (roomLooksOfWing.every((look) => look === 'locked')) return 'locked';
    return roomLooksOfWing.every((look) => look === 'restored') ? 'restored' : 'ruined';
}
