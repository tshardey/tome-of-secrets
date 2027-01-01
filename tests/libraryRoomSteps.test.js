/**
 * @jest-environment jsdom
 *
 * A room's own restoration steps and the way into a built room, on the map's list: what the view model
 * says, what the panel draws, and what the section does with it. Room 4 is the example. The room
 * registry answers with the made-up test room for it, so nothing here depends on whether the real
 * one is built. Rooms 7, 11 and 12 are the ones that are not (helpers/unbuiltRooms.js).
 */
import { allItems, dungeonRooms, restorationProjects, wings } from '../assets/js/character-sheet/data.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { createLibraryPanel } from '../assets/js/components/LibraryPanel.js';
import { RestorationController } from '../assets/js/controllers/RestorationController.js';
import { initializeRestorationSection } from '../assets/js/page-renderers/libraryRenderer.js';
import { closedText } from '../assets/js/restoration/projectGate.js';
import { getRoom } from '../assets/js/restoration/rooms.js';
import { createRestorationQuest } from '../assets/js/restoration/startProject.js';
import { toast } from '../assets/js/ui/toast.js';
import { createLibraryMapViewModel, WHOLE_LIBRARY } from '../assets/js/viewModels/libraryMapViewModel.js';
import { testRoom } from './helpers/testRoom.js';
import { UNBUILT, WAITING } from './helpers/unbuiltRooms.js';

jest.mock('../assets/js/restoration/rooms.js', () => {
    const rooms = jest.requireActual('./helpers/unbuiltRooms.js').roomsWithUnbuilt();
    return { ...rooms, getRoom: jest.fn(), realGetRoom: rooms.getRoom };
});
const { realGetRoom } = jest.requireMock('../assets/js/restoration/rooms.js');

const TOME = '4';
const QUARTER = '5'; // its wing
const [VAULT, SWEEP, MEND] = ['seal-cursed-vault', 'declutter-cursed-tome', 'repair-cursed-tome'];
const STEPS = [VAULT, SWEEP, MEND]; // in file order
/** The wing's projects without room 4's, in file order; the last ones are those that open with the wing. */
const OTHERS = Object.keys(restorationProjects).filter((id) => restorationProjects[id].wingId === QUARTER && !STEPS.includes(id));
const WAITING_ROOMS = Object.keys(UNBUILT).filter((number) => UNBUILT[number]);
const BOTH_ENCOUNTERS = "Complete both of this room's encounters first.";

const DUNGEON = '♠ Dungeon Crawl';
const challenge = (roomNumber) => ({ type: DUNGEON, roomNumber, isEncounter: false });
const encounter = (roomNumber, i = 0) => ({
    type: DUNGEON, roomNumber, isEncounter: true, encounterName: dungeonRooms[roomNumber].encountersDetailed[i].name
});
const clear = (...rooms) => rooms.flatMap((n) => (dungeonRooms[n].encountersDetailed.length ? [challenge(n), encounter(n)] : [challenge(n)]));
const projectQuest = (id) => createRestorationQuest(id, restorationProjects[id].wingId);
const DRAWN = { active: [challenge(TOME)] };
const BOTH_DONE = { finished: [encounter(TOME, 0), encounter(TOME, 1)] };
const CLEARED = { finished: clear(...wings[QUARTER].rooms) };

const wing = (wingId) => ({ wingId, roomNumber: null });
const TOME_PLACE = { wingId: QUARTER, roomNumber: TOME };

const isBuilt = (key) => getRoom.mockImplementation((asked) => (asked === key ? { ...testRoom, key } : realGetRoom(asked)));

function viewOf({ finished = [], active = [], projects = [], completedWings = [], blueprints = 100 } = {}, place = WHOLE_LIBRARY) {
    Object.assign(characterState, createEmptyCharacterState(), {
        [STORAGE_KEYS.COMPLETED_QUESTS]: finished,
        [STORAGE_KEYS.ACTIVE_ASSIGNMENTS]: active,
        [STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS]: projects
    });
    const { wingsData } = new RestorationController(new StateAdapter(characterState), null, { data: { allItems } }).getLibraryState();
    return createLibraryMapViewModel({
        wingsData, place, blueprints, completedWings, activeQuests: active, completedQuests: finished, repairsInRoom: [], getBook: () => null
    });
}
const wingOf = (view, id = QUARTER) => view.wings.find((w) => w.id === id);
const roomOf = (view, number = TOME) => view.wings.flatMap(({ rooms }) => rooms).find((r) => r.number === number);
const statesOf = (projects) => Object.fromEntries((projects ?? []).map(({ id, state }) => [id, state]));

beforeEach(() => isBuilt(TOME));

describe('the view', () => {
    test('a locked room has no steps and no way in', () => {
        expect(roomOf(viewOf())).toMatchObject({ look: 'locked', steps: null, enter: null });
        expect(wingOf(viewOf()).projects).toBeNull();
    });

    test('a drawn room has its three steps and the way in; the vault waits for both encounters', () => {
        const room = roomOf(viewOf(DRAWN));
        expect(room.enter).toEqual({ section: testRoom.section, name: testRoom.name });
        expect(statesOf(room.steps)).toEqual({ [VAULT]: 'closed', [SWEEP]: 'ready', [MEND]: 'ready' });
        expect(room.steps.map(({ closedText: text }) => text)).toEqual([BOTH_ENCOUNTERS, null, null]);
    });

    test('one encounter is not enough for the vault, both are', () => {
        expect(statesOf(roomOf(viewOf({ finished: [encounter(TOME)] })).steps)[VAULT]).toBe('closed');
        expect(statesOf(roomOf(viewOf(BOTH_DONE)).steps)[VAULT]).toBe('ready');
    });

    test('a step in progress, finished or too expensive says that, not that it is closed', () => {
        const states = (save) => statesOf(roomOf(viewOf(save)).steps);
        expect(states({ active: [challenge(TOME), projectQuest(VAULT)], projects: [SWEEP], blueprints: 5 }))
            .toEqual({ [VAULT]: 'in-progress', [SWEEP]: 'completed', [MEND]: 'short' });
        expect(states({ ...DRAWN, projects: [VAULT] })[VAULT]).toBe('completed');
        // A closed one says what to do first, not how many blueprints are missing.
        expect(roomOf(viewOf({ ...DRAWN, blueprints: 0 })).steps[0]).toMatchObject({ id: VAULT, state: 'closed', missingBlueprints: 0 });
    });

    test('enter is null for a locked room and for one that is not built', () => {
        expect(roomOf(viewOf()).enter).toBeNull();
        getRoom.mockImplementation((key) => (key === TOME ? null : realGetRoom(key)));
        const room = roomOf(viewOf(DRAWN));
        expect(room.enter).toBeNull();
        expect(room.steps).toHaveLength(3);
        room.steps.forEach(({ enter }) => expect(enter).toBeNull());
    });

    test('the Heart leads in the same way, always', () => {
        const heart = wingOf(viewOf(), '6');
        expect(heart.enter).toEqual({ section: 'heart', name: 'Heart of the Library' });
        ['1', '2', '3', '4', '5'].forEach((id) => expect(wingOf(viewOf(CLEARED), id).enter).toBeNull());
    });

    test('a locked wing lists the open, unfinished steps only, and stays locked', () => {
        const drawn = wingOf(viewOf(DRAWN));
        expect(drawn).toMatchObject({ isLocked: true, isRestored: false });
        expect(statesOf(drawn.projects)).toEqual({ [SWEEP]: 'ready', [MEND]: 'ready' });
        expect(statesOf(wingOf(viewOf(BOTH_DONE)).projects)).toEqual({ [VAULT]: 'ready', [SWEEP]: 'ready', [MEND]: 'ready' });
        expect(statesOf(wingOf(viewOf({ active: [challenge(TOME), projectQuest(SWEEP)], projects: [MEND] })).projects))
            .toEqual({ [SWEEP]: 'in-progress' });
        expect(wingOf(viewOf({ ...DRAWN, projects: [SWEEP, MEND] })).projects).toBeNull();
    });

    test('a cleared wing lists all its projects, none closed', () => {
        expect(OTHERS).toEqual(expect.arrayContaining(WAITING));
        expect(statesOf(wingOf(viewOf(CLEARED)).projects))
            .toEqual(Object.fromEntries([...STEPS, ...OTHERS].map((id) => [id, 'ready'])));
    });

    test('a project that waits for its wing is no step of its room', () => {
        for (const save of [{ active: WAITING_ROOMS.map(challenge) }, CLEARED]) {
            expect(WAITING_ROOMS.map((number) => roomOf(viewOf(save), number).steps)).toEqual(WAITING_ROOMS.map(() => null));
        }
        expect(wingOf(viewOf({ active: WAITING_ROOMS.map(challenge) })).projects).toBeNull();
        expect(wingOf(viewOf(CLEARED)).projects.map(({ id }) => id)).toEqual(expect.arrayContaining(WAITING));
    });

    test("the wing's list and the room's details show the same state for a step", () => {
        const saves = [DRAWN, BOTH_DONE, CLEARED, { ...CLEARED, projects: [VAULT] }, { ...CLEARED, active: [projectQuest(SWEEP)], blueprints: 25 }];
        saves.forEach((save) => {
            const view = viewOf(save);
            const inRoom = Object.fromEntries(roomOf(view).steps.map((step) => [step.id, step]));
            const inWing = wingOf(view).projects.filter(({ id }) => STEPS.includes(id));
            expect(inWing.length).toBeGreaterThan(0);
            inWing.forEach((project) => expect(project).toEqual(inRoom[project.id]));
        });
    });

    test('a wing in completedWings stays restored with two projects open', () => {
        const save = { ...CLEARED, projects: [VAULT, ...OTHERS] };
        expect(wingOf(viewOf(save)).isRestored).toBe(false);
        expect(wingOf(viewOf({ ...save, completedWings: [QUARTER] }))).toMatchObject({
            isRestored: true, isLocked: false, projectsDone: OTHERS.length + 1, projectsTotal: OTHERS.length + STEPS.length,
            label: 'The Shadow Quarter, restored, 5 of 5 rooms cleared'
        });
        // A dungeon quest deleted later locks it, as before.
        expect(wingOf(viewOf({ projects: save.projects, completedWings: [QUARTER] }))).toMatchObject({ isLocked: true, isRestored: false });
    });

    test('a room whose dungeon quest was deleted stays open while a step has begun, and says so', () => {
        for (const save of [{ active: [projectQuest(SWEEP)] }, { projects: [SWEEP] }]) {
            const room = roomOf(viewOf(save));
            expect(room.look).toBe('locked'); // the map's own look does not change
            expect(room.enter).not.toBeNull();
            expect(room.steps).toHaveLength(3);
            expect(room.stateText).toBe('Locked on the map, but still open to you: its restoration has begun.');
        }
        expect(roomOf(viewOf()).stateText).toBe('Locked. Draw this room from the dungeon deck to unlock it.');
    });

    test('a room with steps is restored by the last of them, cleared or not, and says what is left', () => {
        const finished = clear(TOME);
        const now = (save) => { const { look, stateText } = roomOf(viewOf(save)); return [look, stateText]; };
        const stepsLeft = 'In ruins. The room is cleared. Finish its restoration projects below to restore it.';
        for (const projects of [[], [VAULT], [SWEEP, MEND]]) expect(now({ finished, projects })).toEqual(['ruined', stepsLeft]);
        const done = 'Restored. Clear the whole wing to start its other restoration projects.';
        expect(now({ finished, projects: STEPS })).toEqual(['restored', done]);
        expect(now({ ...BOTH_DONE, projects: STEPS })).toEqual(['restored', done]); // the challenge is still to do
        expect(now({ ...CLEARED, projects: STEPS })).toEqual(['restored', "Restored. This wing's other restoration projects are open."]);
        expect(now({ ...CLEARED, projects: [...STEPS, ...OTHERS] })).toEqual(['restored', 'Restored, and so is its wing.']);
    });

    test('in a wing recorded as completed, a room with new steps is in ruins until they are done; the others stay restored', () => {
        const view = viewOf({ ...CLEARED, projects: [VAULT, ...OTHERS], completedWings: [QUARTER] });
        expect(wingOf(view).rooms.map(({ number, look }) => [number, look]))
            .toEqual(wings[QUARTER].rooms.map((number) => [number, number === TOME ? 'ruined' : 'restored']));
    });

    describe('a dungeon quest deleted after the wing was completed', () => {
        /** The wing's quests without those of one room. */
        const without = (number) => clear(...wings[QUARTER].rooms.filter((n) => n !== number));
        const rooms = (save) => Object.fromEntries(wingOf(viewOf({ completedWings: [QUARTER], ...save })).rooms
            .map(({ number, look, stateText }) => [number, [look, stateText]]));
        const DONE = ['restored', "Restored. All of its wing's restoration projects are done."];

        test('the wing counts as locked, every room stays restored, and no sentence asks for a project', () => {
            for (const number of wings[QUARTER].rooms) {
                const save = { finished: without(number), projects: [...STEPS, ...OTHERS] };
                expect(wingOf(viewOf({ ...save, completedWings: [QUARTER] }))).toMatchObject({ isLocked: true, isRestored: false });
                expect(rooms(save)).toEqual(Object.fromEntries(wings[QUARTER].rooms.map((n) => [n, DONE])));
            }
            const { halls } = viewOf({ finished: without('7'), projects: [...STEPS, ...OTHERS], completedWings: [QUARTER] });
            expect(halls.find(({ id }) => id === 'hall-south-east').look).toBe('restored');
        });

        test('a room with steps left keeps its own rule, and the others promise only what clearing the wing opens', () => {
            const projects = [VAULT, ...OTHERS];
            const open = rooms({ finished: without('7'), projects }); // the two steps can start already
            expect(open[TOME]).toEqual(['ruined', 'In ruins. The room is cleared. Finish its restoration projects below to restore it.']);
            expect(open['12']).toEqual(['restored', 'Restored.']);
            const closed = rooms({ finished: without('7'), projects: [...STEPS, ...OTHERS.slice(0, -1)] }); // room 11's waits for the wing
            expect(closed['12']).toEqual(['restored', 'Restored. Clear the whole wing to start its other restoration projects.']);
            expect(closed['11'][0]).toBe('ruined');
        });

        test('a wing that was never recorded: its rooms wait for the clearing alone', () => {
            const save = { finished: without('7'), projects: [...STEPS, ...OTHERS], completedWings: [] };
            expect(rooms(save)['12']).toEqual(['ruined', 'In ruins. The room is cleared. To restore it, clear the rest of the wing.']);
        });
    });

    test('the label says that a press enters the room, and only while it does', () => {
        const label = (save) => roomOf(viewOf(save)).label;
        expect(label()).toBe('The Cursed Tome, The Shadow Quarter, locked');
        expect(label(DRAWN)).toBe('The Cursed Tome, The Shadow Quarter, in ruins, open to enter');
        expect(label({ finished: clear(TOME) })).toBe('The Cursed Tome, The Shadow Quarter, in ruins, cleared, open to enter');
        expect(label({ finished: clear(TOME), projects: STEPS })).toBe('The Cursed Tome, The Shadow Quarter, restored, open to enter');
        getRoom.mockImplementation((key) => (key === TOME ? null : realGetRoom(key))); // not built
        expect(label(DRAWN)).toBe('The Cursed Tome, The Shadow Quarter, in ruins');
    });
});

describe('the panel', () => {
    let root, panel, onGo, onStart;
    const $ = (selector) => root.querySelector(selector);
    const all = (selector) => [...root.querySelectorAll(selector)];
    const text = (el = root) => el.textContent.replace(/\s+/g, ' ').trim();
    const card = (id) => $(`.project-card[data-project-id="${id}"]`);
    const cards = () => all('.project-card').map((el) => el.dataset.projectId);
    const enterLinks = (el = root) => [...el.querySelectorAll('a')].filter((a) => a.textContent === 'Enter the room');
    const show = (save, place) => panel.render(viewOf(save, place), { showPicture: false });

    beforeEach(() => {
        document.body.innerHTML = '<form><section></section></form>';
        root = document.querySelector('section');
        onGo = jest.fn();
        onStart = jest.fn();
        panel = createLibraryPanel({ root, onGo, onStart });
    });
    afterEach(() => panel.destroy());

    test("a drawn room: its way in, its steps, and no button on the one that is closed", () => {
        show(DRAWN, TOME_PLACE);
        const links = enterLinks();
        expect(links).toHaveLength(1); // its cards need no second one
        expect([links[0].dataset.navSection, links[0].getAttribute('href')]).toEqual([testRoom.section, `#${testRoom.section}`]);
        expect(cards()).toEqual(STEPS);
        expect($('.projects-grid').previousElementSibling.outerHTML)
            .toBe('<h4 class="library-panel__subheading library-panel__steps">Restoration Projects</h4>');
        expect(card(VAULT).className).toBe('project-card closed');
        expect(text(card(VAULT))).toContain(BOTH_ENCOUNTERS);
        expect(card(VAULT).querySelector('button, a')).toBeNull();
        card(SWEEP).querySelector('button').click();
        expect(onStart.mock.calls).toEqual([[SWEEP]]);
        expect(all('[id]')).toEqual([]);
        all('button').forEach((button) => expect(button.getAttribute('type')).toBe('button'));
    });

    test('the steps say what they pay, in the room and in its wing', () => {
        const rewards = () => Object.fromEntries(cards().map((id) => [id, text(card(id).querySelector('.project-reward'))]));
        show(DRAWN, TOME_PLACE);
        expect(rewards()).toEqual({ [VAULT]: 'Reward: Unlock an adoption slot', [SWEEP]: 'Reward: 60 XP', [MEND]: 'Reward: $30' });
        show(DRAWN, wing(QUARTER));
        expect(rewards()).toEqual({ [SWEEP]: 'Reward: 60 XP', [MEND]: 'Reward: $30' });
    });

    test('a locked room shows neither, and says nothing about its steps', () => {
        show({}, TOME_PLACE);
        expect(enterLinks()).toEqual([]);
        expect(cards()).toEqual([]);
        STEPS.forEach((id) => expect(root.innerHTML).not.toContain(restorationProjects[id].name));
        expect(text()).not.toContain('Restoration Projects');
    });

    test('a locked wing lists its open steps, each with the way into its room, and below them what the others wait for', () => {
        show(DRAWN, wing(QUARTER));
        const state = $('.library-panel__projects-state');
        expect(state.textContent).toBe("Complete all dungeon rooms in this wing to unlock the wing's other restoration projects.");
        expect(cards()).toEqual([SWEEP, MEND]);
        expect(state.previousElementSibling).toBe($('.projects-grid'));
        expect($('.projects-grid').previousElementSibling.textContent).toBe('Restoration Projects');
        [SWEEP, MEND].forEach((id) => expect(enterLinks(card(id))).toHaveLength(1));
        expect(enterLinks()).toHaveLength(2);
    });

    test('a locked wing without an open step keeps its sentence below the heading', () => {
        for (const save of [{}, { ...DRAWN, projects: [SWEEP, MEND] }]) {
            show(save, wing(QUARTER));
            const state = $('.library-panel__projects-state');
            expect(state.textContent).toBe('Complete all dungeon rooms in this wing to unlock restoration projects.');
            expect(state.previousElementSibling.textContent).toBe('Restoration Projects');
            expect(state.nextElementSibling).toBeNull();
        }
    });

    test('a locked wing whose projects are done, or all open, does not say that clearing it unlocks any', () => {
        const stateText = (projects) => {
            show({ finished: clear(TOME), projects, completedWings: [QUARTER] }, wing(QUARTER));
            return $('.library-panel__projects-state').textContent;
        };
        expect(stateText([...STEPS, ...OTHERS])).toBe('Every project in this wing is restored.');
        expect(stateText([VAULT, ...OTHERS])).toBe("The wing's other projects are restored.");
        expect(stateText(OTHERS.slice(0, -1))).toContain('Complete all dungeon rooms in this wing to unlock');
    });

    test('an open wing says its sentence above its projects', () => {
        show(CLEARED, wing(QUARTER));
        expect($('.library-panel__projects-state').nextElementSibling).toBe($('.projects-grid'));
    });

    test('cards of rooms that are not built have no way in', () => {
        show(CLEARED, wing(QUARTER));
        WAITING.forEach((id) => expect(enterLinks(card(id))).toEqual([]));
        STEPS.forEach((id) => expect(enterLinks(card(id))).toHaveLength(1));
    });

    test('the Heart has one link, with the markup it always had', () => {
        show({}, wing('6'));
        expect(enterLinks()).toHaveLength(1);
        expect(enterLinks()[0].outerHTML)
            .toBe('<a class="rpg-btn rpg-btn-primary heart-room__link heart-room__link--wing" data-nav-section="heart" href="#heart">Enter the room</a>');
    });

    test('a restored wing says how many new projects there are', () => {
        const save = { ...CLEARED, completedWings: [QUARTER] };
        const stateText = (change) => {
            show({ ...save, ...change }, wing(QUARTER));
            return $('.library-panel__projects-state').textContent;
        };
        expect(stateText({ projects: [VAULT, ...OTHERS] })).toBe('Restored. 2 new projects are available.');
        expect(stateText({ projects: [VAULT, SWEEP, ...OTHERS] })).toBe('Restored. 1 new project is available.');
        expect(stateText({ projects: [VAULT, ...OTHERS], active: [projectQuest(SWEEP)] })).toBe('Restored. 1 new project is available.');
        expect(stateText({ projects: [VAULT, SWEEP, ...OTHERS], active: [projectQuest(MEND)] })).toBe('Restored. Its new projects are in progress.');
        expect(stateText({ projects: [...STEPS, ...OTHERS] })).toBe('Every project in this wing is restored.');
    });

    test("the room's section is escaped in the link's address", () => {
        getRoom.mockImplementation((key) => (key === TOME ? { ...testRoom, section: '"><img src=x>' } : realGetRoom(key)));
        show(DRAWN, TOME_PLACE);
        expect(all('img')).toEqual([]);
    });

    test('focus on a way in stays on it when the panel is drawn again around it, and goes to the heading when the room locks', () => {
        show(DRAWN, wing(QUARTER));
        enterLinks(card(MEND))[0].focus();
        show({ active: [challenge(TOME), projectQuest(MEND)] }, wing(QUARTER)); // the button above it is gone
        expect(document.activeElement).toBe(enterLinks(card(MEND))[0]);

        show(DRAWN, TOME_PLACE);
        enterLinks()[0].focus();
        show({ finished: [challenge(TOME)] }, TOME_PLACE); // a line more above it
        expect(document.activeElement).toBe(enterLinks()[0]);
        show({}, TOME_PLACE);
        expect(document.activeElement).toBe($('[data-library="heading"]'));
        expect(cards()).toEqual([]);
    });
});

describe('the section', () => {
    let section, stateAdapter, saveState, onQuestStarted;
    const $ = (selector) => document.querySelector(selector);
    const start = (id) => $(`button[data-project-id="${id}"]`);
    const quests = () => stateAdapter.getActiveAssignments().map(({ restorationData }) => restorationData?.projectId).filter(Boolean);

    beforeEach(() => {
        localStorage.clear();
        loadHTML('_includes/character-sheet/tabs/restoration.html');
        Object.assign(characterState, createEmptyCharacterState(), {
            [STORAGE_KEYS.ACTIVE_ASSIGNMENTS]: [challenge(TOME)],
            [STORAGE_KEYS.DUSTY_BLUEPRINTS]: 100
        });
        stateAdapter = new StateAdapter(characterState);
        saveState = jest.fn();
        onQuestStarted = jest.fn();
        section = initializeRestorationSection({ root: $('[data-tab-panel="restoration"]'), stateAdapter, saveState, onQuestStarted });
        $(`[data-go-wing="${QUARTER}"]`).click();
        $(`[data-go-room="${TOME}"]`).click();
    });
    afterEach(() => {
        section.destroy();
        jest.restoreAllMocks();
    });

    test('a step starts from the room, although its wing is locked', () => {
        start(SWEEP).click();
        expect(quests()).toEqual([SWEEP]);
        expect(saveState).toHaveBeenCalledTimes(1);
        expect(onQuestStarted).toHaveBeenCalledTimes(1);
        expect($(`.project-card[data-project-id="${SWEEP}"]`).textContent).toContain('In progress');
    });

    test('a stale button of a step that has closed starts nothing, says why and is drawn again', () => {
        const warning = jest.spyOn(toast, 'warning').mockImplementation(() => {});
        const button = start(SWEEP);
        characterState[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = []; // changed without an event
        const why = closedText(SWEEP, { completedQuests: [], activeQuests: [], completedProjects: [] });
        button.click();
        expect(quests()).toEqual([]);
        expect(saveState).not.toHaveBeenCalled();
        expect(warning).toHaveBeenCalledWith(why);
        expect(document.querySelectorAll('.project-card, [data-project-id]')).toHaveLength(0);
        expect($('[data-library="heading"]').textContent).toBe(dungeonRooms[TOME].name);
    });

    test('a wing recorded as completed is restored in the list', () => {
        characterState[STORAGE_KEYS.COMPLETED_QUESTS] = CLEARED.finished;
        characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = [VAULT, ...OTHERS];
        characterState[STORAGE_KEYS.COMPLETED_WINGS] = [QUARTER];
        stateAdapter.emit('completedWingsChanged', [QUARTER]);
        $('button[data-go-wing]').click();
        expect($('.library-panel__projects-state').textContent).toBe('Restored. 2 new projects are available.');
    });
});
