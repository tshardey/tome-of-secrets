/**
 * libraryMapViewModel - what the library map and the list below it show for a given save.
 *
 * Pure: the caller passes in the saved values and gets a description back. It reads no state and
 * writes no DOM. Outlines and picture names come from libraryMap.json; whether something is locked,
 * in ruins or restored is decided in restoration/mapLooks.js.
 */

import { libraryMap } from '../character-sheet/data.js';
import { HEART_WING_ID } from '../restoration/heartWing.js';
import { hallLook, heartLook, roomLook } from '../restoration/mapLooks.js';
import { getRewardText } from '../restoration/rewardText.js';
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

/** What the player reads about a room: its state and what to do next. */
function roomStateText({ look, hasEncounters, challengeDone, encountersDone, isWingLocked }) {
    if (look === 'locked') return 'Locked. Draw this room from the dungeon deck to unlock it.';
    if (look === 'restored') {
        return isWingLocked
            ? 'Restored. Clear the rest of the wing to start its restoration projects.'
            : "Restored. This wing's restoration projects are open.";
    }
    if (!hasEncounters) return "In ruins. Finish the room's challenge to restore it.";
    if (challengeDone) return 'In ruins. The challenge is done. Finish one encounter here to restore the room.';
    if (encountersDone > 0) return "In ruins. An encounter is done. Finish the room's challenge to restore it.";
    return "In ruins. Finish the room's challenge and one encounter to restore it.";
}

function describeProject(project, { blueprints, activeQuests, completedQuests, getBook }) {
    const { id, name, cost, description, completionPrompt, reward, isCompleted } = project;
    const stateOf = () => {
        if (isCompleted) return 'completed';
        if (findRestorationQuest(activeQuests, id)) return 'in-progress';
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
        completedWith: completedWith()
    };
}

function describeWing(wingId, wingData, save) {
    const { name, genres, theme, colorPalette, alwaysAccessible, isReadyForRestoration, progress, projects } = wingData;
    const isHeart = wingId === HEART_WING_ID;
    const isLocked = !alwaysAccessible && !isReadyForRestoration;
    const projectsDone = projects.filter(({ isCompleted }) => isCompleted).length;
    const isRestored = !isLocked && projectsDone === projects.length;

    const rooms = progress.rooms.map(({ roomNumber, roomData, completion }) => {
        const { isCompleted, challengeCompleted, encountersCompleted } = completion;
        const look = roomLook(roomNumber, { ...save, isCleared: isCompleted });
        return {
            ...shapeOf(roomNumber, libraryMap.rooms[roomNumber]),
            number: roomNumber,
            name: roomData.name,
            wingId,
            look,
            challengeDone: challengeCompleted,
            encountersDone: encountersCompleted,
            stateText: roomStateText({
                look,
                hasEncounters: roomData.encountersDetailed.length > 0,
                challengeDone: challengeCompleted,
                encountersDone: encountersCompleted,
                isWingLocked: isLocked
            }),
            label: `${roomData.name}, ${name}, ${LOOK_WORDS[look]}`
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
        rooms,
        projects: isLocked ? null : projects.map((project) => describeProject(project, save))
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
 *     projects: [Project]|null }  // `id` is the key in wings.json; projects are null while locked
 *   Room: { ...Shape, number, name, wingId, look: 'locked'|'ruined'|'restored', challengeDone,
 *     encountersDone, stateText, label }  // encountersDone is a number
 *   Project: { id, name, cost, description, completionPrompt, rewardText,
 *     state: 'completed'|'in-progress'|'ready'|'short', missingBlueprints,  // 0 unless short
 *     completedWith: { title, author }|null }  // author is '' when unknown
 */
export function createLibraryMapViewModel({
    wingsData, place, blueprints, activeQuests, completedQuests, repairsInRoom, getBook
}) {
    const save = { blueprints, activeQuests, completedQuests, getBook };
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
