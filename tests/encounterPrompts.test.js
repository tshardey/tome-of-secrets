/**
 * @jest-environment jsdom
 *
 * The prompts of room 4's Banshee and room 1's Librarian's Spirit changed; quests drawn before that
 * keep the old text, and the oldest ones have no room number and are found by their text alone. The texts are written out here on
 * purpose: read from the data, these tests would pass whatever the data says.
 */
import { dungeonRooms, restorationProjects, wings } from '../assets/js/character-sheet/data.js';
import { validateCharacterState } from '../assets/js/character-sheet/dataValidator.js';
import { migrateState } from '../assets/js/character-sheet/dataMigrator.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { getEncounterAction } from '../assets/js/character-sheet/renderComponents.js';
import { DungeonQuestHandler } from '../assets/js/quest-handlers/DungeonQuestHandler.js';
import { checkRoomCompletion as wingRoomCompletion } from '../assets/js/restoration/wingProgress.js';
import { checkRoomCompletionStatus, getAvailableEncounters } from '../assets/js/services/DungeonDeckService.js';
import { checkRoomCompletion as rewardRoomCompletion } from '../assets/js/services/DungeonRewardService.js';
import { renderDungeonRoomsTable } from '../assets/js/table-renderer.js';
import { encounterHasPrompt } from '../assets/js/utils/encounterPrompts.js';
import { createDungeonArchiveCardsViewModel } from '../assets/js/viewModels/dungeonArchiveCardsViewModel.js';
import { createDrawnCardViewModel } from '../assets/js/viewModels/dungeonDeckViewModel.js';
import { describeQuest } from '../assets/js/viewModels/questSummary.js';
import { validateDataWith } from './helpers/validateData.js';

const OLD = 'Banshee: Read a book with a ghost-like being or a death theme.';
const NEW = 'Banshee: Read a book with mist or particles on the cover.';
const oldQuest = (fields = {}) => ({ type: '♠ Dungeon Crawl', prompt: OLD, ...fields });

const SPIRIT = "Librarian's Spirit";
const SPIRIT_OLD = 'Read a book with a ghost-like being or a mystery.';
const SPIRIT_NEW = 'Roll a d10 and read a book from that hundred of the Dewey Decimal system. '
    + 'A 1 is the 100s, a 2 is the 200s, and a 10 is the 000s.';
const oldSpirit = (fields = {}) => oldQuest({ prompt: `${SPIRIT}: ${SPIRIT_OLD}`, ...fields });

beforeEach(() => {
    localStorage.clear();
    Object.assign(characterState, createEmptyCharacterState());
});

describe('encounterHasPrompt', () => {
    const encounter = { defeat: 'A: new', befriend: 'A: friend', formerDefeat: 'A: old', formerBefriend: 'A: old friend' };

    test.each(['A: new', 'A: friend', 'A: old', 'A: old friend'])('%s is one of its texts', (prompt) => {
        expect(encounterHasPrompt(encounter, prompt)).toBe(true);
    });

    test('another text, a part of one and no text at all are not', () => {
        for (const prompt of ['B: new', 'new', '', null, undefined]) {
            expect(encounterHasPrompt(encounter, prompt)).toBe(false);
        }
    });

    test('a quest without a prompt does not match a text the encounter does not have', () => {
        expect(encounterHasPrompt({ befriend: 'A: friend' }, undefined)).toBe(false);
        expect(encounterHasPrompt({ defeat: '', befriend: 'A: friend' }, '')).toBe(false);
        expect(encounterHasPrompt(undefined, 'A: new')).toBe(false);
    });
});

describe('the texts', () => {
    test('the vault, and the Banshee of room 4 in both places', () => {
        expect(restorationProjects['seal-cursed-vault'].completionPrompt)
            .toBe('Read a book with a creature that stalks in the night.');
        expect(dungeonRooms['4'].encountersDetailed.find(({ name }) => name === 'Banshee').defeat)
            .toBe('Read a book with mist or particles on the cover.');
        expect(dungeonRooms['4'].encounters.Banshee).toEqual({
            defeat: NEW,
            befriend: 'Banshee: Read a book with a character that finds a way to move on from a tragic event.',
            formerDefeat: OLD
        });
    });

    test('room 7 keeps its own', () => {
        expect(dungeonRooms['7'].challenge)
            .toBe('The Neglected Archives: Read a book with a ghost-like being or a death theme.');
        expect(dungeonRooms['7'].encountersDetailed.find(({ name }) => name === 'Banshee').defeat)
            .toBe('Read a book with a ghost-like being or a death theme.');
        expect(dungeonRooms['7'].encounters.Banshee).toEqual({
            defeat: OLD,
            befriend: 'Banshee: Read a book where a character finds a way to move on from a tragic event.'
        });
    });

    test("the Librarian's Spirit in both places", () => {
        expect(dungeonRooms['1'].encountersDetailed.find(({ name }) => name === SPIRIT).befriend).toBe(SPIRIT_NEW);
        expect(dungeonRooms['1'].encounters[SPIRIT]).toEqual({
            befriend: `${SPIRIT}: ${SPIRIT_NEW}`,
            formerBefriend: `${SPIRIT}: ${SPIRIT_OLD}`
        });
        expect(SPIRIT_NEW).not.toContain(':'); // the cards read a creature's name from the text before the first one
    });
});

/** Which rooms count the quest for this creature, asked of each of the four places that look. */
function countedIn(quest, creature = 'Banshee') {
    characterState[STORAGE_KEYS.COMPLETED_QUESTS] = [quest];
    const page = document.createElement('table');
    page.innerHTML = renderDungeonRoomsTable();
    const inRoom = (room) => dungeonRooms[room].encountersDetailed.find(({ name }) => name === creature);
    const tickedOnPage = (room) => [...page.querySelectorAll('td')]
        .some(({ textContent }) => textContent.includes(`${creature} (${inRoom(room).type}): ✓`)
            && textContent.includes(inRoom(room).description));
    const roomsWhere = (counts) => Object.keys(dungeonRooms).filter(inRoom).filter(counts);
    return {
        deck: roomsWhere((room) => checkRoomCompletionStatus(room, [quest]).completedEncounters.has(creature)),
        deckActive: roomsWhere((room) => checkRoomCompletionStatus(room, [], [quest]).activeEncounters.has(creature)),
        rewards: roomsWhere((room) => rewardRoomCompletion(room, [quest]).completedEncounters.has(creature)),
        wing: roomsWhere((room) => wingRoomCompletion(room).encountersCompleted === 1),
        page: roomsWhere(tickedOnPage)
    };
}
const everywhere = (rooms) => ({ deck: rooms, deckActive: rooms, rewards: rooms, wing: rooms, page: rooms });

describe('a Banshee quest from before the change', () => {
    test('without a room number it still counts for room 4 and for room 7', () => {
        expect(countedIn(oldQuest())).toEqual(everywhere(['4', '7']));
        expect(countedIn(oldQuest({ isEncounter: true, roomNumber: null, encounterName: null })))
            .toEqual(everywhere(['4', '7']));
    });

    test('with roomNumber "7" it never counts for room 4', () => {
        expect(countedIn(oldQuest({ roomNumber: '7' }))).toEqual(everywhere(['7']));
        expect(countedIn(oldQuest({ roomNumber: '7', isEncounter: true, encounterName: 'Banshee' })))
            .toEqual(everywhere(['7']));
    });

    test('with roomNumber "4" and the old text it still counts there', () => {
        expect(countedIn(oldQuest({ roomNumber: '4' }))).toEqual(everywhere(['4']));
        expect(countedIn(oldQuest({ roomNumber: '4', isEncounter: true, encounterName: 'Banshee' })))
            .toEqual(everywhere(['4']));
    });

    test('it counts the same after an import or a sync, which clean a save on its way in', () => {
        const state = createEmptyCharacterState();
        state[STORAGE_KEYS.COMPLETED_QUESTS] = [oldQuest()];
        const [quest] = validateCharacterState(migrateState(state, { fromVersion: 1 }))[STORAGE_KEYS.COMPLETED_QUESTS];
        expect(quest.prompt).toBe(OLD);
        expect(countedIn(quest)).toEqual(everywhere(['4', '7']));
    });

    test('it is still shown as defeated', () => {
        expect(getEncounterAction(oldQuest())).toBe('defeat');
        expect(getEncounterAction(oldQuest({ roomNumber: '4', isEncounter: true, encounterName: 'Banshee' }))).toBe('defeat');
    });
});

describe("a Librarian's Spirit quest from before the change", () => {
    test('an old one without a room number still counts for room 1, active and finished', () => {
        expect(countedIn(oldSpirit(), SPIRIT)).toEqual(everywhere(['1']));
        expect(countedIn(oldSpirit({ isEncounter: true, roomNumber: null, encounterName: null }), SPIRIT))
            .toEqual(everywhere(['1']));
    });

    test('with its room number and creature it counts whatever its text, and never for another room', () => {
        const drawn = { isEncounter: true, encounterName: SPIRIT, prompt: SPIRIT_OLD }; // the deck saves no name in front
        expect(countedIn(oldSpirit({ ...drawn, roomNumber: '1' }), SPIRIT)).toEqual(everywhere(['1']));
        expect(countedIn(oldSpirit({ roomNumber: '7' }), SPIRIT)).toEqual(everywhere([]));
    });

    test('the archive still names the card "Librarian\'s Spirit", and calls it befriended', () => {
        for (const quest of [
            oldSpirit(),
            oldSpirit({ roomNumber: '1', isEncounter: true, encounterName: SPIRIT }),
            oldSpirit({ roomNumber: '1', isEncounter: true, encounterName: SPIRIT, isBefriend: true, prompt: SPIRIT_OLD })
        ]) {
            const [card] = createDungeonArchiveCardsViewModel([quest]);
            expect(card).toMatchObject({ title: SPIRIT, isEncounter: true, encounterData: { name: SPIRIT } });
            expect(card.roomData.name).toBe('The Hall of Whispers');
            expect(getEncounterAction(quest)).toBe('befriend');
            expect(describeQuest(quest).specific).toBe(`Befriended ${SPIRIT}`);
        }
    });
});

const drawnFromDeck = (room, creature = 'Banshee') => {
    const encounter = getAvailableEncounters(room, characterState).find(({ name }) => name === creature);
    return createDrawnCardViewModel(room, encounter, 'defeat').encounter;
};
const madeInForm = (room, creature = 'Banshee') => {
    document.body.innerHTML = `
        <select id="room"><option value="${room}" selected></option></select>
        <select id="encounter"><option value="${creature}" selected></option></select>
        <input id="toggle" type="checkbox">`;
    const field = (id) => document.getElementById(id);
    const handler = new DungeonQuestHandler({
        dungeonRoomSelect: field('room'), dungeonEncounterSelect: field('encounter'), dungeonActionToggle: field('toggle')
    }, { dungeonRooms });
    handler.getCommonFormData = () => ({ month: 'May', year: '2027', status: 'active', selectedBuffs: [] });
    return handler.createQuests()[1];
};

describe("a Librarian's Spirit drawn today", () => {
    test('one drawn now has the new text, and counts for room 1', () => {
        const made = madeInForm('1', SPIRIT);
        expect(made.prompt).toBe(`${SPIRIT}: ${SPIRIT_NEW}`);
        expect(drawnFromDeck('1', SPIRIT).befriend).toBe(SPIRIT_NEW);
        expect(countedIn({ type: made.type, prompt: made.prompt }, SPIRIT)).toEqual(everywhere(['1']));
        expect(createDungeonArchiveCardsViewModel([{ type: made.type, prompt: made.prompt }])[0].title).toBe(SPIRIT);
        expect(getEncounterAction(made)).toBe('befriend');
    });

    test('formerBefriend never reaches a drawn quest or the page', () => {
        for (const drawn of [madeInForm('1', SPIRIT), drawnFromDeck('1', SPIRIT)]) {
            expect(JSON.stringify(drawn)).not.toMatch(/formerBefriend|ghost-like/);
        }
        const page = renderDungeonRoomsTable();
        expect(page).toContain(SPIRIT_NEW);
        expect(page).not.toContain('a ghost-like being or a mystery');
    });
});

describe('a Banshee drawn today', () => {
    test('has the new text in room 4, and the old one in room 7', () => {
        expect(madeInForm('4').prompt).toBe(NEW);
        expect(madeInForm('7').prompt).toBe(OLD);
        expect(drawnFromDeck('4').defeat).toBe('Read a book with mist or particles on the cover.');
        expect(drawnFromDeck('7').defeat).toBe('Read a book with a ghost-like being or a death theme.');
    });

    test('formerDefeat never reaches a drawn quest or the page', () => {
        for (const drawn of [madeInForm('4'), drawnFromDeck('4')]) {
            const text = JSON.stringify(drawn);
            expect(text).not.toContain('formerDefeat');
            expect(text).not.toContain('ghost-like');
        }
        // On the page the old words belong to room 7: its challenge and its Banshee.
        expect(renderDungeonRoomsTable().split('a ghost-like being or a death theme').length - 1).toBe(2);
    });
});

describe('a wing cleared by such a quest', () => {
    /** Every room of the Shadow Quarter cleared, room 4 by the given encounter quest. */
    const clearedWith = (encounter) => wings['5'].rooms.flatMap((roomNumber) => [
        { type: '♠ Dungeon Crawl', roomNumber, isEncounter: false, prompt: dungeonRooms[roomNumber].challenge },
        ...(roomNumber === '4'
            ? [encounter]
            : dungeonRooms[roomNumber].encountersDetailed.slice(0, 1).map(({ name }) => ({
                type: '♠ Dungeon Crawl', roomNumber, isEncounter: true, encounterName: name, prompt: ''
            })))
    ]);
    const isCleared = () => wings['5'].rooms.every((room) => wingRoomCompletion(room).isCompleted);

    test('stays cleared', () => {
        characterState[STORAGE_KEYS.COMPLETED_QUESTS] = clearedWith(oldQuest());
        expect(isCleared()).toBe(true);
        characterState[STORAGE_KEYS.COMPLETED_QUESTS] = clearedWith(oldQuest({ roomNumber: '7' }));
        expect(isCleared()).toBe(false);
    });
});

describe('validate-data', () => {
    const banshee = (change) => validateDataWith('dungeonRooms.json', (rooms) => change(rooms['4'].encounters.Banshee, rooms['4']));

    test('accepts the data as it is', () => {
        expect(validateDataWith().status).toBe(0);
    });

    test.each([
        ['a defeat text changed in one place only', (encounter) => { encounter.defeat = 'Banshee: Read.'; },
            'Room "4" encounter "Banshee" has a different defeat in encounters and encountersDetailed'],
        ['a befriend text without the name in front', (encounter, room) => { encounter.befriend = room.encountersDetailed[1].befriend; },
            'Room "4" encounter "Banshee" has a different befriend in encounters and encountersDetailed'],
        ['an encounter in one place only', (_, room) => { delete room.encounters.Zombies; },
            'Room "4" encounter "Zombies" has a different defeat in encounters and encountersDetailed'],
        ['a formerDefeat that is the defeat', (encounter) => { encounter.formerDefeat = encounter.defeat; },
            'Room "4" encounter "Banshee" needs a formerDefeat that is a text other than its defeat'],
        ['a formerDefeat that is no text', (encounter) => { encounter.formerDefeat = 7; },
            'Room "4" encounter "Banshee" needs a formerDefeat that is a text other than its defeat'],
        ['a formerBefriend that is the befriend', (encounter) => { encounter.formerBefriend = encounter.befriend; },
            'Room "4" encounter "Banshee" needs a formerBefriend that is a text other than its befriend'],
        ['an empty formerBefriend', (encounter) => { encounter.formerBefriend = ''; },
            'Room "4" encounter "Banshee" needs a formerBefriend that is a text other than its befriend']
    ])('refuses %s', (_, change, message) => {
        const { status, stdout } = banshee(change);
        expect(status).toBe(1);
        expect(stdout).toContain(message);
    });
});
