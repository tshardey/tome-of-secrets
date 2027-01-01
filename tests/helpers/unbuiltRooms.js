/**
 * Rooms 7, 11 and 12 of the Shadow Quarter as they were before any of them was built: not in the registry,
 * and with no project of their own but the one that waits for the whole wing. A test about a room that is not built,
 * about such a project, or about all projects of the wing uses them, so that building one of the three
 * changes no test. What they are by now is tested in builtRooms.test.js and in their own files.
 *
 *     jest.mock('../assets/js/restoration/rooms.js', () => jest.requireActual('./helpers/unbuiltRooms.js').roomsWithUnbuilt());
 *
 * The mock also takes the projects that came later out of the test file's copy of `restorationProjects`. The
 * real file is assets/data/restorationProjects.json.
 */

/** Each room and its one project; null for the room that has none. */
export const UNBUILT = Object.freeze({ 7: 'cleanse-darkened-halls', 11: 'restore-protective-wards', 12: null });
/** The projects that have a room but no `opens`, in file order. */
export const WAITING = Object.freeze(Object.values(UNBUILT).filter(Boolean));

const isUnbuilt = (key) => Object.hasOwn(UNBUILT, key);

/** What a mock of restoration/rooms.js returns. */
export function roomsWithUnbuilt() {
    const rooms = jest.requireActual('../../assets/js/restoration/rooms.js');
    const { restorationProjects } = jest.requireActual('../../assets/js/character-sheet/data.js');
    for (const [room, id] of Object.entries(UNBUILT)) {
        if (!id) continue;
        if (!restorationProjects[id]) throw new Error(`"${id}" is not in restorationProjects.json, and players' saves name it`);
        if (restorationProjects[id].room !== room) throw new Error(`"${id}" belongs to room ${restorationProjects[id].room} now, not to room ${room}`);
    }
    for (const [id, { room }] of Object.entries(restorationProjects)) {
        if (isUnbuilt(room) && UNBUILT[room] !== id) delete restorationProjects[id];
    }
    for (const id of WAITING) delete restorationProjects[id].opens;
    const builtRooms = () => rooms.builtRooms().filter(({ key }) => !isUnbuilt(key));
    const getRoom = (key) => builtRooms().find((room) => room.key === key) ?? null;
    return {
        ...rooms,
        builtRooms,
        getRoom,
        roomOfSection: (section) => builtRooms().find((room) => room.section === section) ?? null,
        sectionOrHeart: (key) => (getRoom(key) ?? getRoom(rooms.HEART)).section
    };
}
