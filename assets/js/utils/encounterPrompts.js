/**
 * encounterPrompts - which reading prompts belong to a dungeon encounter, for quests that are found
 * by their text.
 */

/**
 * Which action of an entry of `room.encounters` a prompt asks for. `formerDefeat` and
 * `formerBefriend` are texts the encounter had before: quests drawn with them still count. They are
 * only compared here, never shown or drawn.
 * @param {{ defeat?: string, befriend?: string, formerDefeat?: string, formerBefriend?: string }} encounter
 * @param {string} prompt - A quest's prompt, the whole text
 * @returns {'befriend'|'defeat'|null} null when it is none of its texts
 */
export function encounterActionOf(encounter, prompt) {
    if (!encounter || !prompt) return null;
    if ([encounter.befriend, encounter.formerBefriend].includes(prompt)) return 'befriend';
    return [encounter.defeat, encounter.formerDefeat].includes(prompt) ? 'defeat' : null;
}

/**
 * True for any text the encounter has or had.
 * @param {Object} encounter - As for encounterActionOf
 * @param {string} prompt
 * @returns {boolean}
 */
export function encounterHasPrompt(encounter, prompt) {
    return encounterActionOf(encounter, prompt) !== null;
}
