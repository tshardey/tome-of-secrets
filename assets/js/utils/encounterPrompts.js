/**
 * encounterPrompts - which reading prompts belong to a dungeon encounter, for quests that are found
 * by their text.
 */

/**
 * True for the defeat, befriend or former defeat text of an entry of `room.encounters`.
 * `formerDefeat` is a text the encounter had before: quests drawn with it still count. It is only
 * compared here, never shown or drawn.
 * @param {{ defeat?: string, befriend?: string, formerDefeat?: string }} encounter
 * @param {string} prompt - A quest's prompt, the whole text
 * @returns {boolean}
 */
export function encounterHasPrompt(encounter, prompt) {
    if (!encounter || !prompt) return false;
    return [encounter.defeat, encounter.befriend, encounter.formerDefeat].includes(prompt);
}
