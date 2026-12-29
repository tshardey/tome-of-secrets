/**
 * mapLooks - the one place that decides how the library map shows a room, a hallway and the Heart:
 * locked, in ruins or restored. Pure: the caller passes in the saved values.
 */

import { wings } from '../character-sheet/data.js';
import { checkRoomCompletionStatus } from '../services/DungeonDeckService.js';
import { HEART_WING_ID } from './heartWing.js';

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
 * @param {string} roomNumber
 * @param {Object} save
 * @param {Array<Object>} save.completedQuests
 * @param {Array<Object>} save.activeQuests
 * @param {boolean} save.isCleared - `isCompleted` of checkRoomCompletion (wingProgress.js)
 * @returns {'locked'|'ruined'|'restored'}
 */
export function roomLook(roomNumber, { completedQuests, activeQuests, isCleared }) {
    if (isCleared) return 'restored';
    return isUnlocked(roomNumber, { completedQuests, activeQuests }) ? 'ruined' : 'locked';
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
