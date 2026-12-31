/**
 * libraryMapViewModel - what the library map and the list below it show for a given save.
 *
 * Pure: the caller passes in the saved values and gets a description back. It reads no state and
 * writes no DOM. Outlines and picture names come from libraryMap.json; whether something is locked,
 * in ruins or restored is decided in restoration/mapLooks.js, whether a project may start and a room
 * may be entered in restoration/projectGate.js, and which rooms are built in restoration/rooms.js.
 */

import { libraryMap } from '../character-sheet/data.js';
import { HEART_WING_ID } from '../restoration/heartWing.js';
import { hallLook, heartLook, roomLook } from '../restoration/mapLooks.js';
import { closedText, isRoomOpen, openProjectIds } from '../restoration/projectGate.js';
import { getRewardText } from '../restoration/rewardText.js';
import { getRoom, HEART, projectsOfRoom } from '../restoration/rooms.js';
import { findRestorationQuest } from '../restoration/startProject.js';
import { questBookName } from '../utils/questLinkRules.js';

/** The place when no wing is picked. */
export const WHOLE_LIBRARY = Object.freeze({ wingId: null, roomNumber: null });

const LOOK_WORDS = { locked: 'locked', ruined: 'in ruins', restored: 'restored' };

const picturePath = (name) => `${libraryMap.imageBase}${name}.webp`;
const piecesOf = (name) => ({ ruined: picturePath(`${name}-ruined`), restored: picturePath(`${name}-restored`) });

function shapeOf(key, { outline, box, center }) {
    return { outline, box, center, pieces: piecesOf(`room-${key}`) };
}

/** The way into a room, or null while it is locked and for one that is not built. */
function enterOf(roomKey, save) {
    const room = getRoom(roomKey);
    return room && isRoomOpen(roomKey, save) ? { section: room.section, name: room.name } : null;
}

/** What restores a room that is cleared. `ownLeft`: its own unfinished projects; without any it waits for its wing's. */
function howToRestoreText({ ownLeft, isWingLocked, wingLeft }) {
    if (ownLeft.length === 0) {
        if (wingLeft.length === 0) return 'To restore it, clear the rest of the wing.'; // finished, never recorded
        return isWingLocked
            ? "To restore it, clear the rest of the wing and finish the wing's restoration projects."
            : "Finish this wing's restoration projects to restore it.";
    }
    const waiting = ownLeft.filter(({ opens }) => !opens); // these wait for the wing, and are listed there
    if (waiting.length === 0) return 'Finish its restoration projects below to restore it.';
    const names = waiting.map(({ name }) => `"${name}"`).join(' and ');
    return isWingLocked ? `To restore it, clear the rest of the wing and finish ${names}.` : `Finish ${names} to restore it.`;
}

/** A restored room can be in a locked wing: by its own projects, or when a dungeon quest was deleted after the wing was done. */
function restoredText({ isWingLocked, isWingRestored, wingLeft }) {
    if (isWingRestored) return 'Restored, and so is its wing.';
    if (!isWingLocked) return "Restored. This wing's other restoration projects are open.";
    if (wingLeft.length === 0) return "Restored. All of its wing's restoration projects are done.";
    return wingLeft.some(({ state }) => state === 'closed')
        ? 'Restored. Clear the whole wing to start its other restoration projects.'
        : 'Restored.';
}

/** What the player reads about a room: its state and what to do next. `wingLeft`: its wing's unfinished projects. */
function roomStateText({
    look, isCleared, hasEncounters, challengeDone, encountersDone, isWingLocked, isWingRestored, hasSteps, ownLeft, wingLeft
}) {
    if (look === 'locked') {
        return hasSteps
            ? 'Locked on the map, but still open to you: its restoration has begun.' // its dungeon quest was deleted
            : 'Locked. Draw this room from the dungeon deck to unlock it.';
    }
    if (look === 'restored') return restoredText({ isWingLocked, isWingRestored, wingLeft });
    if (isCleared) return `In ruins. The room is cleared. ${howToRestoreText({ ownLeft, isWingLocked, wingLeft })}`;
    if (!hasEncounters) return "In ruins. Finish the room's challenge to clear it.";
    if (challengeDone) return 'In ruins. The challenge is done. Finish one encounter here to clear the room.';
    if (encountersDone > 0) return "In ruins. An encounter is done. Finish the room's challenge to clear it.";
    return "In ruins. Finish the room's challenge and one encounter to clear it.";
}

function describeProject(project, save) {
    const { blueprints, activeQuests, completedQuests, getBook } = save;
    const { id, name, cost, description, completionPrompt, reward, isCompleted } = project;
    const closed = closedText(id, save);
    const stateOf = () => {
        if (isCompleted) return 'completed';
        if (findRestorationQuest(activeQuests, id)) return 'in-progress';
        if (closed !== null) return 'closed';
        return blueprints >= cost ? 'ready' : 'short';
    };
    const completedWith = () => {
        const quest = isCompleted ? findRestorationQuest(completedQuests, id) : null;
        const title = questBookName(quest, getBook);
        return title ? { title, author: quest.bookAuthor || '' } : null;
    };
    const state = stateOf();
    return {
        id, name, cost, description, completionPrompt,
        rewardText: getRewardText(reward),
        state,
        missingBlueprints: state === 'short' ? cost - blueprints : 0,
        closedText: state === 'closed' ? closed : null,
        enter: enterOf(project.room, save),
        completedWith: completedWith()
    };
}

function describeWing(wingId, wingData, save) {
    const { name, genres, theme, colorPalette, alwaysAccessible, isReadyForRestoration, progress, projects } = wingData;
    const isHeart = wingId === HEART_WING_ID;
    const isLocked = !alwaysAccessible && !isReadyForRestoration;
    const projectsDone = projects.filter(({ isCompleted }) => isCompleted).length;
    // A wing that was completed stays restored when it gets new projects later.
    const isRecorded = save.completedWings.includes(wingId);
    const isRestored = !isLocked && (projectsDone === projects.length || isRecorded);
    const described = projects.map((project) => describeProject(project, save));
    const only = (ids) => {
        const some = described.filter(({ id }) => ids.includes(id));
        return some.length > 0 ? some : null;
    };
    /** The room's own projects that have a rule of their own. Those without one wait for the wing, and are listed there. */
    const stepsOf = (roomNumber) => (isRoomOpen(roomNumber, save)
        ? only(projectsOfRoom(roomNumber).filter(({ opens }) => opens).map(({ id }) => id))
        : null);

    const rooms = progress.rooms.map(({ roomNumber, roomData, completion }) => {
        const { isCompleted, challengeCompleted, encountersCompleted } = completion;
        const look = roomLook(roomNumber, { ...save, isCleared: isCompleted, isWingRestored: isRestored || isRecorded });
        const steps = stepsOf(roomNumber);
        const enter = enterOf(roomNumber, save);
        const lookText = isCompleted && look === 'ruined' ? 'in ruins, cleared' : LOOK_WORDS[look];
        return {
            ...shapeOf(roomNumber, libraryMap.rooms[roomNumber]),
            number: roomNumber,
            name: roomData.name,
            wingId,
            look,
            lookText,
            challengeDone: challengeCompleted,
            encountersDone: encountersCompleted,
            stateText: roomStateText({
                look,
                isCleared: isCompleted,
                hasEncounters: roomData.encountersDetailed.length > 0,
                challengeDone: challengeCompleted,
                encountersDone: encountersCompleted,
                isWingLocked: isLocked,
                isWingRestored: isRestored,
                hasSteps: steps !== null,
                ownLeft: projectsOfRoom(roomNumber).filter(({ id }) => !save.completedProjects.includes(id)),
                wingLeft: described.filter(({ state }) => state !== 'completed')
            }),
            steps,
            enter,
            label: `${roomData.name}, ${name}, ${lookText}${enter ? ', open to enter' : ''}`
        };
    });

    const stateWord = isLocked ? 'locked' : isRestored ? 'restored' : 'open';
    const count = isHeart
        ? `${projectsDone} of ${projects.length} projects restored`
        : `${progress.completedCount} of ${progress.totalRooms} rooms cleared`;
    return {
        id: wingId,
        name, genres, theme,
        colors: { primary: colorPalette.primary, accent: colorPalette.accent },
        isHeart, isLocked, isRestored,
        cleared: progress.completedCount,
        totalRooms: progress.totalRooms,
        projectsDone,
        projectsTotal: projects.length,
        label: `${name}, ${stateWord}, ${count}`,
        enter: isHeart ? enterOf(HEART, save) : null,
        rooms,
        projects: isLocked ? only(openProjectIds(wingId, save)) : described
    };
}

/** The place, or the nearest one above it that exists. */
function cleanPlace(place, wings) {
    const wing = wings.find(({ id }) => id === place?.wingId);
    if (!wing) return WHOLE_LIBRARY;
    const room = wing.rooms.find(({ number }) => number === place.roomNumber);
    return { wingId: wing.id, roomNumber: room ? room.number : null };
}

/**
 * @param {Object} save
 * @param {Object} save.wingsData - From RestorationController.getLibraryState(), by wing key
 * @param {{ wingId: string|null, roomNumber: string|null }} save.place - What is picked
 * @param {number} save.blueprints
 * @param {Array<Object>} save.activeQuests
 * @param {Array<Object>} save.completedQuests
 * @param {string[]} save.completedWings - Wings whose completion was recorded and paid
 * @param {string[]} save.repairsInRoom - StateAdapter.getRepairsInRoom()
 * @param {(id: string) => Object|null} save.getBook
 * @returns {Object} A LibraryView:
 *   { place,                    // cleaned: what does not exist falls back one level
 *     map: { base, size },      // base, like every picture here, is a path and not yet a URL
 *     heart: { ...Shape, look: 'ruined'|'restored', label },
 *     halls: [{ id, look, box, pieces }],  // in the order to stack them, first at the bottom
 *     wings: [Wing] }           // the Heart first
 *   Shape: { outline: [[x, y]], box: [left, top, width, height], center: [x, y],
 *     pieces: { ruined, restored } }
 *   Wing: { id, name, genres, theme, colors: { primary, accent }, isHeart, isLocked,
 *     isRestored, cleared, totalRooms, projectsDone, projectsTotal, label, rooms: [Room],
 *     enter: Enter|null,          // the Heart's room; a dungeon wing has none of its own
 *     projects: [Project]|null }  // `id` is the key in wings.json. While the wing is locked, only
 *                                 // the unfinished projects that may start already, or null
 *   Room: { ...Shape, number, name, wingId, look: 'locked'|'ruined'|'restored',
 *     lookText,                 // the look in words, and whether a room in ruins is cleared
 *     challengeDone, encountersDone, stateText, label,  // encountersDone is a number
 *     steps: [Project]|null,    // its projects that have `opens`; null for none, or while locked
 *     enter: Enter|null }
 *   Enter: { section, name }    // null while the room is locked, and when it is not built
 *   Project: { id, name, cost, description, completionPrompt, rewardText,
 *     state: 'completed'|'in-progress'|'closed'|'ready'|'short', missingBlueprints,  // 0 unless short
 *     closedText,               // what is still to do; null unless closed
 *     enter: Enter|null,        // the way into its room
 *     completedWith: { title, author }|null }  // author is '' when unknown
 */
export function createLibraryMapViewModel({
    wingsData, place, blueprints, activeQuests, completedQuests, completedWings, repairsInRoom, getBook
}) {
    const completedProjects = Object.values(wingsData)
        .flatMap(({ projects }) => projects.filter(({ isCompleted }) => isCompleted).map(({ id }) => id));
    const save = { blueprints, activeQuests, completedQuests, completedProjects, completedWings, getBook };
    const wingIds = [HEART_WING_ID, ...Object.keys(wingsData).filter((id) => id !== HEART_WING_ID)];
    const wings = wingIds.map((id) => describeWing(id, wingsData[id], save));

    const heartWing = wingsData[HEART_WING_ID];
    const lookOfHeart = heartLook(heartWing.projects.map(({ id }) => id), repairsInRoom);
    const roomLooksOf = (wing) => wings
        .find(({ id }) => wingsData[id].id === wing).rooms
        .map(({ look }) => look);

    return {
        place: cleanPlace(place, wings),
        map: { base: picturePath(libraryMap.base), size: libraryMap.size },
        heart: {
            ...shapeOf('heart', libraryMap.heart),
            look: lookOfHeart,
            label: `${heartWing.name}, open to enter`
        },
        halls: Object.entries(libraryMap.halls).map(([id, hall]) => ({
            id,
            look: hallLook(hall, { roomLooksOfWing: roomLooksOf(hall.wing), heartLook: lookOfHeart }),
            box: hall.box,
            pieces: piecesOf(id)
        })),
        wings
    };
}
