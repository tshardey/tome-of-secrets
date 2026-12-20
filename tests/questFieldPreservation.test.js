/**
 * @jest-environment jsdom
 */

/**
 * Quest fields survive a save/load round trip (issue #167).
 *
 * validateQuest() rebuilds every quest from an allowlist (QUEST_FIELDS), so a field it
 * doesn't name is destroyed on the next load. isBefriend and tags were lost that way.
 * The load path is validateCharacterState, the same seam sideQuestCompletionSeam.test.js
 * drives. Unknown keys are still dropped, but now with one console warning per key name.
 */

import {
    validateCharacterState,
    resetUnknownQuestKeyWarningsForTests
} from '../assets/js/character-sheet/dataValidator.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { repairCompletedFamiliarEncounters } from '../assets/js/character-sheet/postLoadRepair.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { DungeonQuestHandler } from '../assets/js/quest-handlers/DungeonQuestHandler.js';
import { BaseQuestHandler } from '../assets/js/quest-handlers/BaseQuestHandler.js';
import * as data from '../assets/js/character-sheet/data.js';

/** Run quests through the load path (validateCharacterState) and return the active list. */
function reload(quests, key = STORAGE_KEYS.ACTIVE_ASSIGNMENTS) {
    const state = { ...createEmptyCharacterState(), [key]: quests };
    return validateCharacterState(state)[key];
}

/** The first Familiar encounter in the dungeon data that is also a catalog item. */
function findFamiliarEncounter() {
    for (const [roomNumber, room] of Object.entries(data.dungeonRooms)) {
        for (const encounter of room.encountersDetailed || []) {
            if (encounter.type === 'Familiar' && data.allItems[encounter.name]) {
                return { roomNumber, encounter };
            }
        }
    }
    throw new Error('No Familiar encounter in dungeon data');
}

function encounterQuest(overrides = {}) {
    return {
        id: 'quest-1',
        type: '♠ Dungeon Crawl',
        prompt: 'Read a book with a cat on the cover',
        isEncounter: true,
        roomNumber: '5',
        encounterName: 'Tome-Bound Cat',
        rewards: { xp: 0, dollars: 15, blueprints: 0, items: [], modifiedBy: [] },
        buffs: [],
        month: 'January',
        year: '2026',
        ...overrides
    };
}

describe('validateQuest keeps isBefriend and tags through a reload', () => {
    test.each([true, false])('isBefriend: %s survives', (isBefriend) => {
        const [quest] = reload([encounterQuest({ isBefriend })]);
        expect(quest.isBefriend).toBe(isBefriend);
    });

    test('tags survive unchanged', () => {
        const [quest] = reload([encounterQuest({ tags: ['a', 'b'] })]);
        expect(quest.tags).toEqual(['a', 'b']);
    });

    test('a validated quest reloads to exactly the same object', () => {
        const once = reload([encounterQuest({ isBefriend: false, tags: ['a', 'b'] })]);
        const twice = reload(once);
        expect(twice).toEqual(once);
    });

    test('a missing isBefriend stays missing (readers default it to befriend)', () => {
        const [quest] = reload([encounterQuest()]);
        expect('isBefriend' in quest).toBe(false);
    });

    test('a non-boolean isBefriend is dropped, not coerced', () => {
        const [quest] = reload([encounterQuest({ isBefriend: 'false' })]);
        expect('isBefriend' in quest).toBe(false);
    });

    test('non-string tags are removed', () => {
        const [quest] = reload([encounterQuest({ tags: ['a', 1, null, { x: 1 }, 'b'] })]);
        expect(quest.tags).toEqual(['a', 'b']);
    });

    test('tags that are not an array are dropped; missing tags stay missing', () => {
        const [bad, missing] = reload([encounterQuest({ tags: 'a' }), encounterQuest({ id: 'quest-2' })]);
        expect('tags' in bad).toBe(false);
        expect('tags' in missing).toBe(false);
    });
});

describe('validateQuest warns about unrecognised quest fields', () => {
    let warnSpy;

    beforeEach(() => {
        resetUnknownQuestKeyWarningsForTests();
        warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        warnSpy.mockRestore();
    });

    const warningsFor = (key) => warnSpy.mock.calls.filter(([message]) =>
        typeof message === 'string' && message.includes(`"${key}"`));

    test('warns once per key name across many quests, and still drops the key', () => {
        const quests = Array.from({ length: 200 }, (_, i) =>
            encounterQuest({ id: `quest-${i}`, customField: i }));

        const reloaded = reload(quests);

        expect(reloaded).toHaveLength(200);
        expect(reloaded.some(q => 'customField' in q)).toBe(false);
        const warnings = warningsFor('customField');
        expect(warnings).toHaveLength(1);
        expect(warnings[0][0]).toContain('activeAssignments[0]');
    });

    test('a key already reported is not reported again on a later load', () => {
        reload([encounterQuest({ customField: 1 })]);
        reload([encounterQuest({ customField: 2 })], STORAGE_KEYS.COMPLETED_QUESTS);
        expect(warningsFor('customField')).toHaveLength(1);
    });

    test('recognised fields, including isBefriend and tags, do not warn', () => {
        const quest = encounterQuest({ isBefriend: true, tags: ['a'], receipt: { base: {} }, branchKey: 'A' });
        reload([{ ...quest, customField: 1 }]);
        // The one unknown key proves the warning fires; no recognised key may be named.
        expect(warningsFor('customField')).toHaveLength(1);
        for (const key of Object.keys(quest)) {
            expect(warningsFor(key)).toHaveLength(0);
        }
    });
});

describe('postLoadRepair after a save/load round trip', () => {
    let stateAdapter;
    let familiar;
    let roomNumber;

    beforeEach(() => {
        Object.keys(characterState).forEach(key => delete characterState[key]);
        Object.assign(characterState, createEmptyCharacterState());
        stateAdapter = new StateAdapter(characterState);
        ({ roomNumber, encounter: familiar } = findFamiliarEncounter());
    });

    function completedFamiliarQuest(overrides) {
        return encounterQuest({
            roomNumber,
            encounterName: familiar.name,
            prompt: familiar.befriend,
            ...overrides
        });
    }

    test('does not add the familiar for a defeated encounter', () => {
        characterState[STORAGE_KEYS.COMPLETED_QUESTS] = reload(
            [completedFamiliarQuest({ isBefriend: false })],
            STORAGE_KEYS.COMPLETED_QUESTS
        );

        const result = repairCompletedFamiliarEncounters(stateAdapter, null);

        expect(result.changed).toBe(false);
        const owned = characterState[STORAGE_KEYS.INVENTORY_ITEMS].map(item => item.name);
        expect(owned).not.toContain(familiar.name);
    });

    test('a reloaded defeated familiar quest completes without paying the familiar', () => {
        const [reloaded] = reload([completedFamiliarQuest({ isBefriend: false })]);
        const completed = BaseQuestHandler.completeActiveQuest(reloaded, '', null, null);
        expect(completed.rewards.items).not.toContain(familiar.name);
    });

    test('still adds the familiar for a legacy quest with no isBefriend', () => {
        characterState[STORAGE_KEYS.COMPLETED_QUESTS] = reload(
            [completedFamiliarQuest({})],
            STORAGE_KEYS.COMPLETED_QUESTS
        );

        const result = repairCompletedFamiliarEncounters(stateAdapter, null);

        expect(result.changed).toBe(true);
        const owned = characterState[STORAGE_KEYS.INVENTORY_ITEMS].map(item => item.name);
        expect(owned).toContain(familiar.name);
    });
});

describe('manual dungeon form ignores a stale Defeat toggle for a familiar', () => {
    function formElementsFor(roomNumber, encounterName, status) {
        return {
            monthInput: { value: 'January' },
            yearInput: { value: '2026' },
            bookIdInput: { value: '' },
            bookTitleForQuest: 'Test Book',
            bookAuthorForQuest: 'Test Author',
            notesInput: { value: '' },
            statusSelect: { value: status },
            buffsSelect: { selectedOptions: [], options: [] },
            backgroundSelect: { value: '' },
            dungeonRoomSelect: { value: roomNumber },
            dungeonEncounterSelect: { value: encounterName },
            // Left on "Defeat" by an earlier Monster; hidden because familiars offer no choice
            dungeonActionToggle: { checked: false }
        };
    }

    test('the familiar is recorded and paid as befriended, and stays so after a reload', () => {
        const { roomNumber, encounter } = findFamiliarEncounter();
        expect(encounter.defeat).toBeFalsy();

        const handler = new DungeonQuestHandler(formElementsFor(roomNumber, encounter.name, 'completed'), data);
        const familiarQuest = handler.createQuests().find(q => q.isEncounter);

        expect(familiarQuest.isBefriend).toBe(true);
        expect(familiarQuest.prompt).toBe(data.dungeonRooms[roomNumber].encounters[encounter.name].befriend);
        expect(familiarQuest.rewards.items).toContain(encounter.name);
        expect(reload([familiarQuest], STORAGE_KEYS.COMPLETED_QUESTS)[0].isBefriend).toBe(true);
    });

    test('a Monster with both options still honours the toggle', () => {
        let monster = null;
        let monsterRoom = null;
        for (const [room, roomData] of Object.entries(data.dungeonRooms)) {
            monster = (roomData.encountersDetailed || []).find(e => e.befriend && e.defeat);
            if (monster) { monsterRoom = room; break; }
        }
        expect(monster).toBeTruthy();

        const handler = new DungeonQuestHandler(formElementsFor(monsterRoom, monster.name, 'active'), data);
        const monsterQuest = handler.createQuests().find(q => q.isEncounter);

        expect(monsterQuest.isBefriend).toBe(false);
        expect(monsterQuest.prompt).toBe(data.dungeonRooms[monsterRoom].encounters[monster.name].defeat);
    });
});
