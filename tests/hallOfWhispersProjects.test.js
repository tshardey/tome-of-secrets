/**
 * @jest-environment jsdom
 *
 * The three steps of the Hall of Whispers, and what a save from before them sees: "Cleanse the
 * Darkened Halls" was the hall's only project, and now belongs to the Neglected Archives under a new
 * name. Its id is the same, so what a player has from it must not change. The Archives are not built here, and that
 * project is their only one, whatever they have by now (helpers/unbuiltRooms.js).
 */
import { allItems, dungeonRooms, restorationProjects, wings } from '../assets/js/character-sheet/data.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { createLibraryPanel } from '../assets/js/components/LibraryPanel.js';
import { QuestController } from '../assets/js/controllers/QuestController.js';
import { RestorationController } from '../assets/js/controllers/RestorationController.js';
import { getRoom, HEART, projectsOfRoom, roomOfProject } from '../assets/js/restoration/rooms.js';
import { slotPlace } from '../assets/js/restoration/slotPlace.js';
import { createRestorationQuest } from '../assets/js/restoration/startProject.js';
import { availableThings } from '../assets/js/services/placeRules.js';
import { createLibraryMapViewModel } from '../assets/js/viewModels/libraryMapViewModel.js';
import { describeQuest } from '../assets/js/viewModels/questSummary.js';
import projectsFile from '../assets/data/restorationProjects.json';
import { readRoom, ROOM_FILES } from './helpers/roomFiles.js';
import { UNBUILT } from './helpers/unbuiltRooms.js';

jest.mock('../assets/js/restoration/rooms.js', () => jest.requireActual('./helpers/unbuiltRooms.js').roomsWithUnbuilt());

const [CLEAN, REPAIR, FUSE] = ['declutter-hall-of-whispers', 'repair-hall-of-whispers', 'fuse-shattered-glass'];
const STEPS = [CLEAN, REPAIR, FUSE];
const MOVED = 'cleanse-darkened-halls';
/** The Shadow Quarter's five projects before the hall got its steps. */
const OLD_FIVE = ['seal-cursed-vault', 'declutter-cursed-tome', 'repair-cursed-tome', MOVED, 'restore-protective-wards'];
const [HALL, ARCHIVES, QUARTER] = ['1', '7', '5'];
const ITEM = "Detective's Magnifying Glass";
const HALLWAY = 'hall-south-east'; // the Shadow Quarter's

const DUNGEON = '♠ Dungeon Crawl';
const cleared = wings[QUARTER].rooms.flatMap((roomNumber) => [
    { type: DUNGEON, roomNumber, isEncounter: false, prompt: dungeonRooms[roomNumber].challenge },
    ...dungeonRooms[roomNumber].encountersDetailed.map(({ name }) => (
        { type: DUNGEON, roomNumber, isEncounter: true, encounterName: name, prompt: '' }))
]);

let stateAdapter, paid, messages, questController;
/** The player's save, and the controller that finishes a quest in it. */
function play({ projects = [], completedWings = [], active = [], itemSlots = [] } = {}) {
    localStorage.clear();
    Object.assign(characterState, createEmptyCharacterState(), {
        [STORAGE_KEYS.COMPLETED_QUESTS]: cleared,
        [STORAGE_KEYS.ACTIVE_ASSIGNMENTS]: active,
        [STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS]: [...projects],
        [STORAGE_KEYS.COMPLETED_WINGS]: [...completedWings],
        [STORAGE_KEYS.PASSIVE_ITEM_SLOTS]: itemSlots,
        [STORAGE_KEYS.DUSTY_BLUEPRINTS]: 999
    });
    stateAdapter = new StateAdapter(characterState);
    paid = { xp: 0, dollars: 0 };
    messages = [];
    questController = new QuestController(stateAdapter, document.createElement('form'), {});
    questController.updateCurrency = ({ xp, dollars }) => { paid = { xp: paid.xp + xp, dollars: paid.dollars + dollars }; };
    questController.showRewardNotification = (message) => messages.push(message);
}
const finishQuest = (quest) => questController.handleRestorationProjectCompletion(quest);
const finish = (id) => finishQuest(createRestorationQuest(id, QUARTER));

function mapView(place = null) {
    const { wingsData, completedWings, blueprints } = new RestorationController(stateAdapter, null, { data: { allItems } }).getLibraryState();
    return createLibraryMapViewModel({
        wingsData, completedWings, blueprints, place, repairsInRoom: [], getBook: () => null,
        activeQuests: stateAdapter.getActiveAssignments(), completedQuests: stateAdapter.getCompletedQuests()
    });
}
const quarterOf = (view) => view.wings.find(({ id }) => id === QUARTER);
const looks = () => {
    const view = mapView();
    return {
        ...Object.fromEntries(quarterOf(view).rooms.map(({ number, look }) => [number, look])),
        hallway: view.halls.find(({ id }) => id === HALLWAY).look
    };
};
/** What the wing's details say above its projects. */
function wingSentence() {
    document.body.innerHTML = '<form><section></section></form>';
    const root = document.querySelector('section');
    const panel = createLibraryPanel({ root, onGo() {}, onStart() {} });
    panel.render(mapView({ wingId: QUARTER, roomNumber: null }), { showPicture: false });
    const { textContent } = root.querySelector('.library-panel__projects-state');
    panel.destroy();
    return textContent;
}

describe('the data', () => {
    test('the hall has its three steps, in the order they are listed', () => {
        expect(projectsOfRoom(HALL).map(({ id }) => id)).toEqual(STEPS);
        expect(STEPS.map((id) => restorationProjects[id].opens)).toEqual(['room-unlocked', 'room-unlocked', 'room-encounters']);
    });

    // The real file, not the one of helpers/unbuiltRooms.js, which takes the rest out.
    test('the Archives have the moved project; they and rooms 11 and 12 have no other until they are built', () => {
        expect(projectsFile[MOVED].room).toBe(ARCHIVES);
        const built = ROOM_FILES.map((name) => readRoom(name).key);
        for (const [room, id] of Object.entries(UNBUILT)) {
            const own = Object.values(projectsFile).filter((project) => project.room === room);
            if (id) expect(own.map((project) => project.id)).toContain(id);
            if (!built.includes(room)) expect(own.map((project) => [project.id, project.opens])).toEqual(id ? [[id, undefined]] : []);
        }
    });

    test('the three steps cost 20, 30 and 40 blueprints', () => {
        expect(STEPS.map((id) => restorationProjects[id].cost)).toEqual([20, 30, 40]);
    });

    test('without what rooms 7, 11 and 12 got later, the library has 25 projects, the Shadow Quarter eight', () => {
        const all = Object.values(restorationProjects);
        expect(all).toHaveLength(25);
        expect(all.filter(({ wingId }) => wingId === QUARTER)).toHaveLength(8);
    });

    test('the moved project is a step of no room, and is listed with the wing', () => {
        play();
        const wing = quarterOf(mapView());
        const room = (number) => wing.rooms.find((one) => one.number === number);
        expect(room(ARCHIVES).steps).toBeNull();
        expect(room(HALL).steps.map(({ id }) => id)).toEqual(STEPS);
        expect(wing.projects.map(({ id }) => id)).toContain(MOVED);
    });
});

test('Fuse gives an item slot of room 1', () => {
    play();
    finish(FUSE);
    const slots = stateAdapter.getPassiveItemSlots();
    expect(slots).toHaveLength(1);
    expect(slots[0]).toMatchObject({ unlockedFrom: FUSE, itemName: null });
    expect(roomOfProject(slots[0].unlockedFrom)).toBe(HALL);
    expect(stateAdapter.getPassiveFamiliarSlots()).toEqual([]);
});

describe('a save that finished the moved project', () => {
    const SLOT = { slotId: 'i-moved', unlockedFrom: MOVED, itemName: ITEM };

    test('keeps its slot and its item, and the card names the new room and the new name', () => {
        play({ projects: [MOVED], itemSlots: [{ ...SLOT }] });
        STEPS.forEach(finish);
        const slots = stateAdapter.getPassiveItemSlots();
        expect(slots.find(({ slotId }) => slotId === SLOT.slotId)).toMatchObject(SLOT);
        expect(slots.map(({ unlockedFrom }) => unlockedFrom)).toEqual([MOVED, FUSE]);
        expect(slotPlace(SLOT).text).toBe('In the Neglected Archives, from Cleanse the Darkened Stacks');
    });

    test("an item in the moved project's slot is still offered in the Heart", () => {
        expect(getRoom(ARCHIVES)).toBeNull(); // once it is built, the item is shown there
        const offered = availableThings(getRoom(HEART), { itemSlots: [SLOT] });
        expect(offered).toEqual([expect.objectContaining({ name: ITEM, from: 'other-slot' })]);
    });

    test('has room 7 restored, and room 1 and the hallway in ruins until the three steps are done', () => {
        play({ projects: OLD_FIVE, completedWings: [QUARTER] });
        expect(looks()).toEqual({ 1: 'ruined', 4: 'restored', 7: 'restored', 11: 'restored', 12: 'restored', hallway: 'ruined' });
        [FUSE, CLEAN].forEach(finish);
        expect(looks()).toMatchObject({ 1: 'ruined', hallway: 'ruined' });
        finish(REPAIR);
        expect(looks()).toMatchObject({ 1: 'restored', 7: 'restored', hallway: 'restored' });
    });

    test('and nothing else of the wing: only room 7 is restored', () => {
        play({ projects: [MOVED] });
        expect(looks()).toEqual({ 1: 'ruined', 4: 'ruined', 7: 'restored', 11: 'ruined', 12: 'ruined', hallway: 'ruined' });
    });
});

test('a recorded wing is not paid a second time by the three new steps', () => {
    play({ projects: OLD_FIVE, completedWings: [QUARTER] });
    expect(wingSentence()).toBe('Restored. 3 new projects are available.');
    STEPS.forEach(finish);
    expect(paid).toEqual({ xp: 60, dollars: 30 });
    expect(messages.join()).not.toContain('Wing Restored');
    expect(stateAdapter.getCompletedWings()).toEqual([QUARTER]);
    expect(wingSentence()).toBe('Every project in this wing is restored.');
});

test('all five old projects finished, but the wing never recorded: it needs all eight, and is paid once', () => {
    play({ projects: OLD_FIVE });
    [CLEAN, REPAIR].forEach(finish);
    expect(paid).toEqual({ xp: 60, dollars: 30 });
    expect(stateAdapter.getCompletedWings()).toEqual([]);
    finish(FUSE);
    expect(paid).toEqual({ xp: 560, dollars: 130 });
    finish(FUSE);
    expect(paid).toEqual({ xp: 560, dollars: 130 });
    expect(stateAdapter.getCompletedWings()).toEqual([QUARTER]);
});

test('a quest with the old name finishes the project, and keeps its name and text', () => {
    const quest = createRestorationQuest(MOVED, QUARTER);
    quest.prompt = 'Cleanse the Darkened Halls: Read a book that has a silhouette on the cover.';
    quest.restorationData.projectName = 'Cleanse the Darkened Halls';
    play({ active: [quest] });
    expect(quarterOf(mapView()).projects.find(({ id }) => id === MOVED).state).toBe('in-progress');
    expect(describeQuest(quest).specific).toBe('Cleanse the Darkened Halls');

    expect(finishQuest(quest)).toBe(true);
    expect(stateAdapter.getCompletedRestorationProjects()).toEqual([MOVED]);
    expect(stateAdapter.getDustyBlueprints()).toBe(999 - 35);
    expect(stateAdapter.getPassiveItemSlots()).toEqual([expect.objectContaining({ unlockedFrom: MOVED })]);
    expect(looks()).toMatchObject({ [ARCHIVES]: 'restored', [HALL]: 'ruined' });
    expect(describeQuest(quest).specific).toBe('Cleanse the Darkened Halls');
});
