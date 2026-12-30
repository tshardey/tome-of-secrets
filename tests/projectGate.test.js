/**
 * @jest-environment jsdom
 *
 * When a restoration project may start and a room may be entered, and that everything which offers or
 * starts a project gives the same answer.
 */
import * as data from '../assets/js/character-sheet/data.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { OtherQuestDeckController } from '../assets/js/controllers/OtherQuestDeckController.js';
import { createUpdateDeckActionsLabel } from '../assets/js/character-sheet/deckActions.js';
import { QuestController } from '../assets/js/controllers/QuestController.js';
import { RestorationController } from '../assets/js/controllers/RestorationController.js';
import { RestorationQuestHandler } from '../assets/js/quest-handlers/RestorationQuestHandler.js';
import { closedText, gateSaveOf, isProjectOpen, isRoomOpen, openProjectIds } from '../assets/js/restoration/projectGate.js';
import { createRestorationQuest, startFailureMessage, startRestorationProject } from '../assets/js/restoration/startProject.js';
import { getAvailableProjects, isWingReadyForRestoration } from '../assets/js/restoration/wingProgress.js';
import { createRestorationDeckViewModel } from '../assets/js/viewModels/questDeckViewModel.js';
import { validateDataWith } from './helpers/validateData.js';

const { dungeonRooms, restorationProjects, wings } = data;
const [SWEEP, MEND, VAULT] = ['declutter-cursed-tome', 'repair-cursed-tome', 'seal-cursed-vault'];
const TOME = '4';
const HEART_PROJECTS = Object.keys(restorationProjects).filter((id) => restorationProjects[id].wingId === '6');

const DUNGEON = '♠ Dungeon Crawl';
const challenge = (roomNumber) => ({ type: DUNGEON, roomNumber, isEncounter: false, prompt: dungeonRooms[roomNumber].challenge });
const encounter = (roomNumber, index = 0) => ({
    type: DUNGEON, roomNumber, isEncounter: true, encounterName: dungeonRooms[roomNumber].encountersDetailed[index].name, prompt: ''
});
/** The room's challenge and its first encounter, if it has one. */
const cleared = (...rooms) => rooms.flatMap((room) => (
    dungeonRooms[room].encountersDetailed.length > 0 ? [challenge(room), encounter(room)] : [challenge(room)]));
const OLD_BANSHEE = { type: DUNGEON, prompt: 'Banshee: Read a book with a ghost-like being or a death theme.' };
const projectQuest = (id) => createRestorationQuest(id, restorationProjects[id].wingId);
const gateSave = ({ finished = [], active = [], projects = [] } = {}) => ({
    completedQuests: finished, activeQuests: active, completedProjects: projects
});

let stateAdapter;
/** Make it the player's save: everything the callers read. */
function play({ finished = [], active = [], projects = [], blueprints = 999 } = {}) {
    localStorage.clear();
    Object.assign(characterState, createEmptyCharacterState(), {
        [STORAGE_KEYS.COMPLETED_QUESTS]: [...finished],
        [STORAGE_KEYS.ACTIVE_ASSIGNMENTS]: [...active],
        [STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS]: [...projects],
        [STORAGE_KEYS.DUSTY_BLUEPRINTS]: blueprints
    });
    localStorage.setItem(STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS, JSON.stringify(projects));
    localStorage.setItem(STORAGE_KEYS.DUSTY_BLUEPRINTS, JSON.stringify(blueprints));
    stateAdapter = new StateAdapter(characterState);
}

beforeEach(() => play());
afterEach(() => jest.restoreAllMocks());

describe('the two new projects', () => {
    test('are the maintainer\'s, word for word', () => {
        expect(restorationProjects[SWEEP]).toMatchObject({
            id: SWEEP, wingId: '5', room: TOME, name: "Clear the Tome's Chamber", cost: 20,
            completionPrompt: 'Read a true story that is wilder than fiction.',
            opens: 'room-unlocked', reward: { type: 'resources', monsterXp: 2 }
        });
        expect(restorationProjects[MEND]).toMatchObject({
            id: MEND, wingId: '5', room: TOME, name: "Mend the Chamber's Furniture", cost: 30,
            completionPrompt: 'Read a book with a vintage cover.',
            opens: 'room-unlocked', reward: { type: 'resources', dollars: 30 }
        });
        expect(restorationProjects[VAULT]).toMatchObject({
            opens: 'room-encounters', cost: 40, reward: { type: 'passiveFamiliarSlot' }
        });
    });
});

describe('a step that opens with its room', () => {
    test.each([
        ['nothing', {}, false],
        ['a quest of another room', { finished: cleared('1') }, false],
        ['the challenge in the tracker', { active: [challenge(TOME)] }, true],
        ['the challenge finished', { finished: [challenge(TOME)] }, true],
        ['an encounter in the tracker', { active: [encounter(TOME)] }, true],
        ['an encounter finished', { finished: [encounter(TOME)] }, true],
        ['an old Banshee without a room number', { finished: [OLD_BANSHEE] }, true]
    ])('with %s: %#', (_name, save, isOpen) => {
        expect([SWEEP, MEND].map((id) => isProjectOpen(id, gateSave(save)))).toEqual([isOpen, isOpen]);
        expect(isRoomOpen(TOME, gateSave(save))).toBe(isOpen);
    });

    test.each([SWEEP, MEND, VAULT])('%s in progress keeps the room open after its dungeon quest is deleted', (id) => {
        const save = gateSave({ active: [projectQuest(id)] });
        expect(isRoomOpen(TOME, save)).toBe(true);
        expect([SWEEP, MEND].every((step) => isProjectOpen(step, save))).toBe(true);
    });

    test('the vault finished long ago opens the other two', () => {
        const save = gateSave({ projects: [VAULT] });
        expect(isRoomOpen(TOME, save)).toBe(true);
        expect(openProjectIds('5', save).sort()).toEqual([SWEEP, MEND].sort());
    });

    test("another room's step does not", () => {
        expect(isRoomOpen(TOME, gateSave({ projects: ['cleanse-darkened-halls'] }))).toBe(false);
    });
});

describe('a step that opens with the encounters of its room', () => {
    const isVaultOpen = (save) => isProjectOpen(VAULT, gateSave(save));

    test("one encounter is not enough; both are, without the room's challenge", () => {
        expect(isVaultOpen({ finished: [encounter(TOME, 0)] })).toBe(false);
        expect(isVaultOpen({ finished: [encounter(TOME, 1)] })).toBe(false);
        expect(isVaultOpen({ finished: [challenge(TOME), encounter(TOME, 0)] })).toBe(false);
        expect(isVaultOpen({ finished: [encounter(TOME, 0), encounter(TOME, 1)] })).toBe(true);
    });

    test('an encounter in the tracker is not a finished one', () => {
        expect(isVaultOpen({ finished: [encounter(TOME, 0)], active: [encounter(TOME, 1)] })).toBe(false);
    });

    test('an old Banshee without a room number is one of the two', () => {
        expect(isVaultOpen({ finished: [encounter(TOME, 0), OLD_BANSHEE] })).toBe(true);
        expect(isVaultOpen({ finished: [encounter(TOME, 0), { ...OLD_BANSHEE, roomNumber: '7' }] })).toBe(false);
    });

    test('the wing is cleared with one encounter here: the vault is open', () => {
        expect(isVaultOpen({ finished: cleared(...wings['5'].rooms) })).toBe(true);
    });

    // No project of the data has such a room yet, so the vault is moved there.
    test('in a room with one encounter, that one is enough, and the text says so', () => {
        jest.replaceProperty(restorationProjects[VAULT], 'room', '12');
        expect(dungeonRooms['12'].encountersDetailed).toHaveLength(1);
        expect(closedText(VAULT, gateSave())).toBe("Complete this room's encounter first.");
        expect(isVaultOpen({ finished: [encounter('12')] })).toBe(true);
    });

    test('in a room without encounters it waits for the wing', () => {
        jest.replaceProperty(restorationProjects[VAULT], 'room', '8');
        expect(dungeonRooms['8'].encountersDetailed).toHaveLength(0);
        expect(isVaultOpen({ finished: [challenge('8')] })).toBe(false);
    });

    test('the other steps finished do not open it', () => {
        expect(isVaultOpen({ projects: [SWEEP, MEND] })).toBe(false);
    });
});

describe('every other project', () => {
    const others = Object.keys(restorationProjects).filter((id) => ![SWEEP, MEND, VAULT].includes(id));

    test('follows its wing as before', () => {
        expect(others).toHaveLength(19);
        for (const wingId of Object.keys(wings)) {
            const { rooms } = wings[wingId];
            for (const finished of [[], cleared(...rooms.slice(1)), cleared(...rooms)]) {
                play({ finished });
                for (const id of others) {
                    expect([id, isProjectOpen(id, gateSaveOf(stateAdapter))])
                        .toEqual([id, isWingReadyForRestoration(restorationProjects[id].wingId)]);
                }
            }
        }
    });

    test('an unknown project is closed, and says something', () => {
        for (const id of ['no-such-project', 'toString', undefined]) {
            expect(isProjectOpen(id, gateSave())).toBe(false);
            expect(closedText(id, gateSave())).toEqual(expect.any(String));
        }
    });
});

test('the Heart is always open; a room that does not exist is not', () => {
    expect(isRoomOpen('heart', gateSave())).toBe(true);
    expect(isRoomOpen('99', gateSave())).toBe(false);
    expect(isRoomOpen(undefined, gateSave())).toBe(false);
});

test('closedText says what is missing, and is null once the project may start', () => {
    expect(closedText(SWEEP, gateSave())).toBe('Draw this room from the dungeon deck first.');
    expect(closedText(VAULT, gateSave())).toBe("Complete both of this room's encounters first.");
    expect(closedText('restore-card-catalog', gateSave()))
        .toBe('Complete all dungeon rooms in this wing to unlock restoration projects.');
    expect(closedText(SWEEP, gateSave({ finished: [challenge(TOME)] }))).toBeNull();
    expect(closedText('restore-grand-entrance', gateSave())).toBeNull();
});

test('openProjectIds leaves out what is finished, and keeps what is in progress', () => {
    const save = gateSave({ finished: [challenge(TOME)], active: [projectQuest(MEND)], projects: [SWEEP] });
    expect(openProjectIds('5', save)).toEqual([MEND]);
    expect(openProjectIds('1', save)).toEqual([]);
    expect(openProjectIds('no-such-wing', save)).toEqual([]);
});

test('gateSaveOf reads the three lists of the save, also of one without them', () => {
    play({ finished: [OLD_BANSHEE], active: [challenge(TOME)], projects: [SWEEP] });
    expect(gateSaveOf(stateAdapter)).toEqual(gateSave({ finished: [OLD_BANSHEE], active: [challenge(TOME)], projects: [SWEEP] }));
    expect(gateSaveOf(new StateAdapter({}))).toEqual(gateSave());
});

/* ---- Everything that offers or starts a project ---- */

function questForm() {
    document.body.innerHTML = '<form><select id="wing"></select><select id="project"></select></form>';
    const controller = new QuestController(stateAdapter, document.querySelector('form'), {});
    controller.restorationWingSelect = document.getElementById('wing');
    controller.restorationProjectSelect = document.getElementById('project');
    return controller;
}
const valuesOf = (select) => [...select.options].map(({ value }) => value).filter(Boolean);

function projectsInForm() {
    const controller = questForm();
    controller.populateRestorationWings();
    return valuesOf(controller.restorationWingSelect).flatMap((wingId) => {
        controller.restorationWingSelect.value = wingId;
        controller.handleRestorationWingChange();
        const ids = valuesOf(controller.restorationProjectSelect);
        expect(ids).not.toEqual([]); // no wing is offered with nothing in it
        return ids;
    });
}

function projectsInDeck() {
    return Object.keys(wings).flatMap((wingId) => {
        const { wings: cards, projects } = createRestorationDeckViewModel(characterState, wingId);
        expect(cards.find((card) => card.wingId === wingId).unlocked).toBe(projects.length > 0);
        return projects.map(({ projectId }) => projectId);
    });
}

/** What the quest form's check says about a project, whatever the lists show: a form may be a stale one. */
function validateInForm(projectId) {
    const options = (value) => { const el = document.createElement('input'); el.value = value; return el; };
    const handler = new RestorationQuestHandler({
        restorationWingSelect: options(restorationProjects[projectId].wingId), restorationProjectSelect: options(projectId)
    }, data);
    handler.getBaseValidator = () => ({ validate: () => ({ valid: true, errors: {} }) });
    handler.getCommonFormData = () => ({});
    return handler.validate();
}

describe('the same answer everywhere', () => {
    test.each([
        ['a new save', {}, []],
        ['the room drawn', { active: [challenge(TOME)] }, [SWEEP, MEND]],
        ['one encounter done', { finished: [challenge(TOME), encounter(TOME)] }, [SWEEP, MEND]],
        ['both encounters done, one long ago', { finished: [encounter(TOME), OLD_BANSHEE] }, [SWEEP, MEND, VAULT]],
        ['the wing cleared', { finished: cleared(...wings['5'].rooms) },
            [SWEEP, MEND, VAULT, 'cleanse-darkened-halls', 'restore-protective-wards']],
        ['a step in progress, its dungeon quest deleted', { active: [projectQuest(MEND)] }, [SWEEP, MEND]],
        ['the vault finished long ago', { projects: [VAULT] }, [SWEEP, MEND]]
    ])('%s', (_name, save, openInQuarter) => {
        const expected = [...HEART_PROJECTS, ...openInQuarter].sort();
        const unfinished = Object.keys(restorationProjects).filter((id) => !save.projects?.includes(id));
        const allowedBy = (isClosed) => unfinished.filter((id) => { play(save); return !isClosed(id); }).sort();

        play(save);
        expect(Object.keys(wings).flatMap((wingId) => openProjectIds(wingId, gateSaveOf(stateAdapter))).sort()).toEqual(expected);
        expect(getAvailableProjects(stateAdapter.getCompletedRestorationProjects()).map(({ id }) => id).sort()).toEqual(expected);
        expect(projectsInForm().sort()).toEqual(expected);
        expect(projectsInDeck().sort()).toEqual(expected);

        // The form's check: an open project passes, a closed one is refused with the gate's text.
        const started = (id) => save.active?.some(({ restorationData }) => restorationData?.projectId === id);
        const answers = unfinished.filter((id) => !started(id)).map((id) => [id, validateInForm(id)]);
        expect(answers.map(([id, { valid, error }]) => [id, valid, error])).toEqual(answers.map(([id]) => (
            [id, expected.includes(id), expected.includes(id) ? null : closedText(id, gateSaveOf(stateAdapter))])));
        expect(allowedBy((id) => startRestorationProject({ projectId: id, stateAdapter }).reason === 'closed')).toEqual(expected);
        expect(allowedBy((id) => !new RestorationController(stateAdapter, null, {}).completeRestorationProject(id).success)).toEqual(expected);
    });
});

describe('a closed project', () => {
    test('is refused by startRestorationProject with its text, before blueprints are asked for', () => {
        play({ blueprints: 0 });
        const result = startRestorationProject({ projectId: VAULT, stateAdapter });
        expect(result).toEqual({ ok: false, reason: 'closed', text: "Complete both of this room's encounters first." });
        expect(startFailureMessage(result, restorationProjects[VAULT])).toEqual({ level: 'warning', text: result.text });
        expect(stateAdapter.getActiveAssignments()).toEqual([]);
    });

    test('in a form left open while the gate closes is refused with the same text', () => {
        play({ active: [challenge(TOME)] });
        expect(projectsInForm()).toContain(SWEEP);
        expect(validateInForm(SWEEP).valid).toBe(true);
        play();
        const text = 'Draw this room from the dungeon deck first.';
        expect(validateInForm(SWEEP)).toEqual({ valid: false, error: text, errors: { 'restoration-project-select': text } });
    });

    test('is not offered by a wing list left open while the gate closes', () => {
        play({ active: [challenge(TOME)] });
        const controller = questForm();
        controller.populateRestorationWings();
        controller.restorationWingSelect.value = '5';
        play();
        controller.stateAdapter = stateAdapter;
        controller.handleRestorationWingChange();
        expect(valuesOf(controller.restorationProjectSelect)).toEqual([]);
        expect(controller.restorationProjectSelect.style.display).toBe('none');
    });
});

function questDeck() {
    document.body.innerHTML = ['extra-credit-deck-container', 'extra-credit-drawn-card-display', 'restoration-entry-container',
        'restoration-expandable', 'restoration-wing-cards-container', 'restoration-drawn-card-display']
        .map((id) => `<div id="${id}"></div>`).join('');
    const deck = new OtherQuestDeckController(stateAdapter, null, { ui: { renderActiveAssignments() {} }, saveState() {} });
    deck.initialize();
    return deck;
}

// A finished quest leaves the tracker first and enters the finished list second, with an event for each.
test('the deck keeps offering the wing when the quest that opened the room is finished', () => {
    play({ active: [challenge(TOME)] });
    questDeck();
    const isOffered = () => document.querySelector('[data-wing-id="5"]').classList.contains('available');
    stateAdapter.emit('activeAssignmentsChanged', []);
    expect(isOffered()).toBe(true);
    stateAdapter.moveQuest(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, 0, STORAGE_KEYS.COMPLETED_QUESTS);
    expect(isOffered()).toBe(true);
});

describe('a step selected in the deck', () => {
    const cardOf = (id) => [...document.querySelectorAll('#restoration-drawn-card-display > *')]
        .find((card) => card.textContent.includes(restorationProjects[id].name));
    const selected = () => [SWEEP, MEND, VAULT].filter((id) => cardOf(id)?.classList.contains('selected'));
    const press = (id, options) => cardOf(id).dispatchEvent(new MouseEvent('click', { bubbles: true, ...options }));
    const started = () => stateAdapter.getActiveAssignments().map(({ restorationData }) => restorationData?.projectId).filter(Boolean);

    test('stays the same one when the vault opens and is listed before it', () => {
        play({ finished: [encounter(TOME, 0)], active: [encounter(TOME, 1)] });
        const deck = questDeck();
        deck.handleWingSelect('5');
        press(SWEEP);
        expect(selected()).toEqual([SWEEP]);
        stateAdapter.moveQuest(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, 0, STORAGE_KEYS.COMPLETED_QUESTS);
        expect(cardOf(VAULT)).toBeDefined();
        expect(selected()).toEqual([SWEEP]);
        deck.handleAddRestorationFromCard();
        expect(started()).toEqual([SWEEP]);
    });

    test('is not added, nor another in its place, once it has closed', () => {
        play({ active: [challenge(TOME)] });
        const deck = questDeck();
        deck.handleWingSelect('5');
        press(SWEEP);
        stateAdapter.removeQuest(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, 0);
        deck.handleAddRestorationFromCard();
        expect(started()).toEqual([]);
    });

    test('Ctrl adds a second one and takes it away again', () => {
        play({ active: [challenge(TOME)] });
        const deck = questDeck();
        const button = document.createElement('button');
        const label = createUpdateDeckActionsLabel(button, {
            genreQuestDeck: {}, sideQuestDeck: {}, atmosphericBuffDeck: {}, dungeonDeck: {}, otherQuestDeck: deck
        });
        deck.handleWingSelect('5');
        press(SWEEP);
        press(MEND, { ctrlKey: true });
        expect(selected()).toEqual([SWEEP, MEND]);
        label();
        expect(button.textContent).toBe('Add selected (2)');
        press(SWEEP, { ctrlKey: true });
        expect(selected()).toEqual([MEND]);
    });
});

// Task 2 of the Cursed Tome plan replaces this one: until then the new reward is only data.
test.each([SWEEP, MEND])('finishing %s spends its blueprints and pays nothing by itself yet', (id) => {
    play({ blueprints: 50 });
    const controller = new QuestController(stateAdapter, document.createElement('form'), {});
    controller.updateCurrency = jest.fn();
    controller.showRewardNotification = jest.fn();
    expect(controller.handleRestorationProjectCompletion(projectQuest(id))).toBe(true);
    expect(stateAdapter.getCompletedRestorationProjects()).toEqual([id]);
    expect(stateAdapter.getDustyBlueprints()).toBe(50 - restorationProjects[id].cost);
    expect([...stateAdapter.getPassiveItemSlots(), ...stateAdapter.getPassiveFamiliarSlots()]).toEqual([]);
    expect(controller.updateCurrency).not.toHaveBeenCalled();
    expect(controller.showRewardNotification.mock.calls).toEqual([['Restoration Project Complete! Reward unlocked']]);
});

describe('validate-data', () => {
    test.each([
        ['an unknown word', (p) => { p[SWEEP].opens = 'room-cleared'; }, `"${SWEEP}" has unknown opens "room-cleared"`],
        ['no room', (p) => { delete p[SWEEP].room; }, `"${SWEEP}" has opens but no dungeon room`],
        ['the Heart, which is always open', (p) => { p['repair-front-desk'].opens = 'room-unlocked'; }, '"repair-front-desk" has opens but no dungeon room'],
        ['a room of another wing', (p) => { p[SWEEP].room = '5'; }, `"${SWEEP}" opens with room "5", which is not in its wing`],
        ['a room without encounters', (p) => { p['restore-card-catalog'].room = '8'; p['restore-card-catalog'].opens = 'room-encounters'; },
            '"restore-card-catalog" opens with the encounters of room "8", which has none']
    ])('refuses `opens` with %s', (_name, change, message) => {
        const { status, stdout } = validateDataWith('restorationProjects.json', change);
        expect(status).toBe(1);
        expect(stdout).toContain(message);
    });
});
