/**
 * slotPlace - says where a passive slot is, in the player's words: the room its restoration project
 * belongs to, or the project's wing when it has no room.
 */

import { dungeonRooms, restorationProjects, wings } from '../character-sheet/data.js';
import { getRoom, roomOfProject } from './rooms.js';

/** The slots a series expedition gives (SeriesCompletionService). They are in no room and no wing. */
const EXPEDITION = 'series-expedition';

/** Names for the middle of a sentence: "The Hall of Whispers" and "Heart of the Library" get a "the". */
function inSentence(name) {
    if (name.startsWith('The ')) return `the ${name.slice(4)}`;
    return name.startsWith('Heart of ') ? `the ${name}` : name;
}

/**
 * @param {{ unlockedFrom: string|null }} slot
 * @returns {{ text: string, note: string|null }} `note` when the slot's room is not built yet
 */
export function slotPlace({ unlockedFrom }) {
    if (unlockedFrom === EXPEDITION) return { text: 'From the Expedition', note: null };
    const project = Object.hasOwn(restorationProjects ?? {}, unlockedFrom) ? restorationProjects[unlockedFrom] : null;
    if (!project) return { text: 'From: Unknown', note: null };

    const key = roomOfProject(unlockedFrom);
    const built = key ? getRoom(key) : null;
    const place = (built ?? dungeonRooms?.[key] ?? wings?.[project.wingId])?.name;
    return {
        text: place ? `In ${inSentence(place)}, from ${project.name}` : `From ${project.name}`,
        note: key && !built ? 'Can be shown in the Heart until that room opens.' : null
    };
}
