/**
 * @jest-environment jsdom
 *
 * The Banshee's prompt in room 4 changed; quests drawn before that keep the old text, and the oldest
 * ones have no room number and are found by their text alone. The texts are written out here on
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
import { createDrawnCardViewModel } from '../assets/js/viewModels/dungeonDeckViewModel.js';
import { validateDataWith } from './helpers/validateData.js';

const OLD = 'Banshee: Read a book with a ghost-like being or a death theme.';
const NEW = 'Banshee: Read a book with mist or particles on the cover.';
const oldQuest = (fields = {}) => ({ type: '♠ Dungeon Crawl', prompt: OLD, ...fields });

beforeEach(() => {
    localStorage.clear();
    Object.assign(characterState, createEmptyCharacterState());
});

describe('encounterHasPrompt', () => {
    const encounter = { defeat: 'A: new', befriend: 'A: friend', formerDefeat: 'A: old' };

    test.each(['A: new', 'A: friend', 'A: old'])('%s is one of its texts', (prompt) => {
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
});

describe('a Banshee quest from before the change', () => {
    /** Which of the two rooms count it, asked of each of the four places that look. */
    const countedIn = (quest) => {
        characterState[STORAGE_KEYS.COMPLETED_QUESTS] = [quest];
        const page = document.createElement('table');
        page.innerHTML = renderDungeonRoomsTable();
        const tickedOnPage = (room) => [...page.querySelectorAll('td')]
            .some(({ textContent }) => textContent.includes('Banshee (Monster): ✓')
                && textContent.includes(dungeonRooms[room].encountersDetailed.find(({ name }) => name === 'Banshee').description));
        const roomsWhere = (counts) => ['4', '7'].filter(counts);
        return {
            deck: roomsWhere((room) => checkRoomCompletionStatus(room, [quest]).completedEncounters.has('Banshee')),
            deckActive: roomsWhere((room) => checkRoomCompletionStatus(room, [], [quest]).activeEncounters.has('Banshee')),
            rewards: roomsWhere((room) => rewardRoomCompletion(room, [quest]).completedEncounters.has('Banshee')),
            wing: roomsWhere((room) => wingRoomCompletion(room).encountersCompleted === 1),
            page: roomsWhere(tickedOnPage)
        };
    };
    const everywhere = (rooms) => ({ deck: rooms, deckActive: rooms, rewards: rooms, wing: rooms, page: rooms });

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

describe('a Banshee drawn today', () => {
    const drawnFromDeck = (room) => {
        const encounter = getAvailableEncounters(room, characterState).find(({ name }) => name === 'Banshee');
        return createDrawnCardViewModel(room, encounter, 'defeat').encounter;
    };
    const madeInForm = (room) => {
        document.body.innerHTML = `
            <select id="room"><option value="${room}" selected></option></select>
            <select id="encounter"><option value="Banshee" selected></option></select>
            <input id="toggle" type="checkbox">`;
        const field = (id) => document.getElementById(id);
        const handler = new DungeonQuestHandler({
            dungeonRoomSelect: field('room'), dungeonEncounterSelect: field('encounter'), dungeonActionToggle: field('toggle')
        }, { dungeonRooms });
        handler.getCommonFormData = () => ({ month: 'May', year: '2027', status: 'active', selectedBuffs: [] });
        return handler.createQuests()[1];
    };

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
            'Room "4" encounter "Banshee" needs a formerDefeat that is a text other than its defeat']
    ])('refuses %s', (_, change, message) => {
        const { status, stdout } = banshee(change);
        expect(status).toBe(1);
        expect(stdout).toContain(message);
    });
});
