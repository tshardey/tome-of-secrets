import { allItems, dungeonRooms, libraryMap, restorationProjects, wings } from '../assets/js/character-sheet/data.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { RestorationController } from '../assets/js/controllers/RestorationController.js';
import { hallLook, heartLook, isUnlocked, roomLook } from '../assets/js/restoration/mapLooks.js';
import { getRewardText } from '../assets/js/restoration/rewardText.js';
import { createRestorationQuest } from '../assets/js/restoration/startProject.js';
import { repairsInRoom } from '../assets/js/services/decorRules.js';
import { createLibraryMapViewModel, WHOLE_LIBRARY } from '../assets/js/viewModels/libraryMapViewModel.js';
import { UNBUILT } from './helpers/unbuiltRooms.js';

jest.mock('../assets/js/restoration/rooms.js', () => jest.requireActual('./helpers/unbuiltRooms.js').roomsWithUnbuilt());

const STUDY = '8'; // The one room without encounters
const ARCHIVES = ['5', '8', '10', '13']; // Wing 1
const SPIRE = ['6', '17', '18', '19']; // Wing 3
const projectsIn = (wingId) => Object.keys(restorationProjects).filter((id) => restorationProjects[id].wingId === wingId);
const HEART_PROJECTS = ['restore-grand-entrance', 'repair-front-desk', 'create-cozy-nooks',
    'restore-main-catalog', 'polish-grand-chandelier'];
const ENTRANCE = 'restore-grand-entrance'; // Costs 20
const ARCHIVES_PROJECTS = ['restore-card-catalog', 'repair-reading-desks', 'polish-globe-collection'];

const CLEARED_IN_LOCKED_WING = "In ruins. The room is cleared. To restore it, clear the rest of the wing and finish the wing's restoration projects.";

const DUNGEON = '♠ Dungeon Crawl';
const challenge = (roomNumber) => ({ type: DUNGEON, roomNumber, isEncounter: false, prompt: dungeonRooms[roomNumber].challenge });
const encounter = (roomNumber) => ({
    type: DUNGEON, roomNumber, isEncounter: true, encounterName: dungeonRooms[roomNumber].encountersDetailed[0].name
});
/** The quests that clear these rooms. */
const clear = (...rooms) => rooms.flatMap((n) => (n === STUDY ? [challenge(n)] : [challenge(n), encounter(n)]));
const projectQuest = (id, book = {}) => ({ ...createRestorationQuest(id, restorationProjects[id].wingId), ...book });

/** The view for a save, by way of the real rules for clearing rooms and opening wings. `change` edits their result. */
function view({
    finished = [], active = [], projects = [], completedWings = [], shown = [], blueprints = 0, place = WHOLE_LIBRARY, getBook = () => null, change = () => {}
} = {}) {
    Object.assign(characterState, createEmptyCharacterState(), {
        [STORAGE_KEYS.COMPLETED_QUESTS]: finished,
        [STORAGE_KEYS.ACTIVE_ASSIGNMENTS]: active,
        [STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS]: projects
    });
    const controller = new RestorationController(new StateAdapter(characterState), null, { data: { allItems } });
    const { wingsData } = controller.getLibraryState();
    change(wingsData);
    return createLibraryMapViewModel({
        wingsData, place, blueprints, getBook,
        activeQuests: active,
        completedQuests: finished,
        completedWings,
        repairsInRoom: repairsInRoom(projects, shown)
    });
}
const wingOf = (v, id) => v.wings.find((wing) => wing.id === id);
const roomOf = (v, number) => v.wings.flatMap(({ rooms }) => rooms).find((room) => room.number === number);
const lookOf = (save, number) => roomOf(view(save), number).look;

describe('the map', () => {
    test('21 rooms and the Heart, each once, in the wing the data says', () => {
        const v = view();
        expect(v.wings.map(({ id }) => id)).toEqual(['6', '1', '2', '3', '4', '5']);
        expect(v.wings.filter(({ isHeart }) => isHeart).map(({ id }) => id)).toEqual(['6']);
        const rooms = v.wings.flatMap((wing) => wing.rooms.map((room) => ({ ...room, inWing: wing.id })));
        expect(rooms.map(({ number }) => Number(number)).sort((a, b) => a - b)).toEqual(Array.from({ length: 21 }, (_, i) => i + 1));
        rooms.forEach(({ number, name, wingId, inWing }) => {
            expect([wingId, inWing, name]).toEqual([dungeonRooms[number].wingId, dungeonRooms[number].wingId, dungeonRooms[number].name]);
        });
    });

    test('each room and the Heart bring their place and their two pictures', () => {
        const v = view();
        const folder = 'assets/images/library-map/v1/';
        expect(v.map).toEqual({ base: `${folder}map-base.webp`, size: [2048, 1536] });
        expect(v.heart).toEqual({
            ...libraryMap.heart, look: 'ruined', label: 'Heart of the Library, open to enter',
            pieces: { ruined: `${folder}room-heart-ruined.webp`, restored: `${folder}room-heart-restored.webp` }
        });
        expect(roomOf(v, '14')).toMatchObject({
            ...libraryMap.rooms['14'],
            pieces: { ruined: `${folder}room-14-ruined.webp`, restored: `${folder}room-14-restored.webp` }
        });
    });

    test('a wing brings its texts and colors', () => {
        const { name, genres, theme, colorPalette: { primary, accent } } = wings['2'];
        expect(wingOf(view(), '2')).toMatchObject({ name, genres, theme, colors: { primary, accent }, isHeart: false });
    });
});

describe('rooms', () => {
    test('an untouched room is locked', () => {
        const v = view();
        v.wings.flatMap(({ rooms }) => rooms).forEach((room) => expect(room.look).toBe('locked'));
        expect(roomOf(v, '14')).toMatchObject({ challengeDone: false, encountersDone: 0, label: "The Ballroom, Heart's Gallery, locked" });
    });

    const oldChallenge = { type: DUNGEON, prompt: dungeonRooms['14'].challenge };
    const oldEncounter = { type: DUNGEON, prompt: Object.values(Object.values(dungeonRooms['14'].encounters)[0])[0] };
    test.each([
        ['its challenge is active', { active: [challenge('14')] }],
        ['an encounter is active', { active: [encounter('14')] }],
        ['an old challenge without a room number is active', { active: [oldChallenge] }],
        ['an old encounter without a room number is active', { active: [oldEncounter] }],
        ['its challenge is finished', { finished: [challenge('14')] }],
        ['an encounter is finished', { finished: [encounter('14')] }]
    ])('a room is in ruins when %s', (_name, save) => {
        const v = view(save);
        expect(roomOf(v, '14')).toMatchObject({ look: 'ruined', label: "The Ballroom, Heart's Gallery, in ruins" });
        const others = v.wings.flatMap(({ rooms }) => rooms).filter(({ number }) => number !== '14');
        others.forEach(({ look }) => expect(look).toBe('locked'));
    });

    test('a room is locked again when its only quest is removed', () => {
        expect(lookOf({ active: [challenge('14')] }, '14')).toBe('ruined');
        expect(lookOf({ active: [] }, '14')).toBe('locked');
    });

    test('a quest of another kind does not unlock a room', () => {
        expect(lookOf({ active: [{ ...challenge('14'), type: '♥ Organize the Stacks' }] }, '14')).toBe('locked');
    });

    test('a cleared room is still in ruins, and says that it is cleared', () => {
        const v = view({ finished: clear('5') });
        expect(roomOf(v, '5')).toMatchObject({
            look: 'ruined', lookText: 'in ruins, cleared', challengeDone: true, encountersDone: 1,
            label: "The Archivist's Riddle, The Scholarly Archives, in ruins, cleared"
        });
        expect(wingOf(v, '1')).toMatchObject({ isLocked: true, cleared: 1, totalRooms: 4 });
    });

    test('a restored room stays restored while its other encounter is active', () => {
        const second = { ...encounter('5'), encounterName: dungeonRooms['5'].encountersDetailed[1].name };
        expect(lookOf({ finished: clear(...ARCHIVES), projects: ARCHIVES_PROJECTS, active: [second] }, '5')).toBe('restored');
    });

    test('a room without projects of its own is restored with its wing, not before', () => {
        const finished = clear(...ARCHIVES);
        const looks = (save) => ARCHIVES.map((number) => lookOf(save, number));
        const ruined = ARCHIVES.map(() => 'ruined');
        const restored = ARCHIVES.map(() => 'restored');
        expect(looks({ finished })).toEqual(ruined); // a save from before this rule
        expect(looks({ finished, projects: ARCHIVES_PROJECTS.slice(1) })).toEqual(ruined);
        expect(looks({ finished, projects: ARCHIVES_PROJECTS })).toEqual(restored);
        // Recorded as completed: it stays restored when it gets a new project later.
        expect(looks({ finished, projects: ARCHIVES_PROJECTS.slice(1), completedWings: ['1'] })).toEqual(restored);
        expect(looks({ finished, completedWings: ['2'] })).toEqual(ruined);
    });

    test('a room with a project of its own that waits for the wing is restored by it alone', () => {
        const own = UNBUILT[7];
        const finished = clear(...wings['5'].rooms);
        const others = projectsIn('5').filter((id) => id !== own);
        expect(lookOf({ finished, projects: [own] }, '7')).toBe('restored');
        expect(lookOf({ finished, projects: others }, '7')).toBe('ruined');
        expect(lookOf({ finished, projects: [own] }, '12')).toBe('ruined'); // it has none, and the wing is not restored
        const stateText = (save) => roomOf(view(save), '7').stateText;
        expect(stateText({ finished: clear('7') }))
            .toBe('In ruins. The room is cleared. To restore it, clear the rest of the wing and finish "Cleanse the Darkened Stacks".');
        expect(stateText({ finished })).toBe('In ruins. The room is cleared. Finish "Cleanse the Darkened Stacks" to restore it.');
        expect(stateText({ finished, projects: [own] })).toBe("Restored. This wing's other restoration projects are open.");
        expect(stateText({ finished, projects: [own, ...others] })).toBe('Restored, and so is its wing.');
    });

    test('the Author’s Study is cleared by its challenge alone and never asks for an encounter', () => {
        const active = roomOf(view({ active: [challenge(STUDY)] }), STUDY);
        expect([active.look, active.stateText]).toEqual(['ruined', "In ruins. Finish the room's challenge to clear it."]);
        const done = roomOf(view({ finished: [challenge(STUDY)] }), STUDY);
        expect([done.look, done.stateText]).toEqual(['ruined', CLEARED_IN_LOCKED_WING]);
        expect(roomOf(view(), STUDY).stateText).toBe('Locked. Draw this room from the dungeon deck to unlock it.');
    });

    test.each([
        ['locked', {}, 'Locked. Draw this room from the dungeon deck to unlock it.'],
        ['with only an active quest', { active: [challenge('5')] }, "In ruins. Finish the room's challenge and one encounter to clear it."],
        ['with its challenge done', { finished: [challenge('5')] }, 'In ruins. The challenge is done. Finish one encounter here to clear the room.'],
        ['with an encounter done', { finished: [encounter('5')] }, "In ruins. An encounter is done. Finish the room's challenge to clear it."],
        ['cleared in a locked wing', { finished: clear('5') }, CLEARED_IN_LOCKED_WING],
        ['cleared in an open wing', { finished: clear(...ARCHIVES) }, "In ruins. The room is cleared. Finish this wing's restoration projects to restore it."],
        ['in a restored wing', { finished: clear(...ARCHIVES), projects: ARCHIVES_PROJECTS }, 'Restored, and so is its wing.']
    ])('a room %s says so', (_name, save, text) => {
        expect(roomOf(view(save), '5').stateText).toBe(text);
    });
});

describe('wings', () => {
    test('a locked wing has counts and rooms but projects are null', () => {
        const wing = wingOf(view({ finished: clear('5', STUDY) }), '1');
        expect(wing).toMatchObject({
            isLocked: true, isRestored: false, projects: null, cleared: 2, totalRooms: 4, projectsDone: 0, projectsTotal: 3,
            label: 'The Scholarly Archives, locked, 2 of 4 rooms cleared'
        });
        expect(wing.rooms.map(({ number }) => number)).toEqual(ARCHIVES);
    });

    test('the fourth cleared room opens the wing and brings its three projects', () => {
        expect(wingOf(view({ finished: clear('5', '8', '10') }), '1').projects).toBeNull();
        const wing = wingOf(view({ finished: clear(...ARCHIVES) }), '1');
        expect(wing).toMatchObject({ isLocked: false, isRestored: false, label: 'The Scholarly Archives, open, 4 of 4 rooms cleared' });
        expect(wing.projects.map(({ id }) => id)).toEqual(ARCHIVES_PROJECTS);
    });

    test('a wing that is always accessible is open, ready or not', () => {
        const wing = wingOf(view({ change: (wingsData) => { wingsData['6'].isReadyForRestoration = false; } }), '6');
        expect(wing.isLocked).toBe(false);
        expect(wing.projects).toHaveLength(5);
    });

    test('a wing is restored with its last project, not before', () => {
        const wing = (projects) => wingOf(view({ finished: clear(...ARCHIVES), projects }), '1');
        expect(wing(ARCHIVES_PROJECTS.slice(1))).toMatchObject({ isRestored: false, projectsDone: 2 });
        expect(wing(ARCHIVES_PROJECTS)).toMatchObject({
            isRestored: true, projectsDone: 3, label: 'The Scholarly Archives, restored, 4 of 4 rooms cleared'
        });
    });

    test('a restored wing that loses a cleared room is locked again and hides its projects', () => {
        const v = view({ finished: clear('5', '8', '10'), projects: ARCHIVES_PROJECTS });
        expect(wingOf(v, '1')).toMatchObject({
            isLocked: true, isRestored: false, projects: null, projectsDone: 3,
            label: 'The Scholarly Archives, locked, 3 of 4 rooms cleared'
        });
        expect(roomOf(v, '13').look).toBe('locked');
        expect(roomOf(v, '5').stateText).toBe('In ruins. The room is cleared. To restore it, clear the rest of the wing.');
    });
});

describe('the Heart', () => {
    test('the Heart is open with an empty save and counts its projects', () => {
        const wing = wingOf(view(), '6');
        expect(wing).toMatchObject({
            isHeart: true, isLocked: false, isRestored: false, rooms: [], projectsTotal: 5,
            label: 'Heart of the Library, open, 0 of 5 projects restored'
        });
        expect(wing.projects.map(({ id }) => id).sort()).toEqual([...HEART_PROJECTS].sort());
    });

    test('the Heart is ruined with five projects done and four shown, restored with five shown', () => {
        const look = (shown) => view({ projects: HEART_PROJECTS, shown }).heart.look;
        HEART_PROJECTS.forEach((missing) => {
            expect(look(HEART_PROJECTS.filter((id) => id !== missing))).toBe('ruined');
        });
        expect(look(HEART_PROJECTS)).toBe('restored');
        expect(view({ projects: HEART_PROJECTS.slice(1), shown: HEART_PROJECTS }).heart.look).toBe('ruined');
    });

    test('its wing counts as restored before the room has shown the last repair', () => {
        const v = view({ projects: HEART_PROJECTS });
        expect(v.heart.look).toBe('ruined');
        expect(wingOf(v, '6').label).toBe('Heart of the Library, restored, 5 of 5 projects restored');
    });

    test('another wing’s shown repairs do not restore the Heart', () => {
        const projects = [...HEART_PROJECTS.slice(1), ...ARCHIVES_PROJECTS];
        expect(view({ finished: clear(...ARCHIVES), projects, shown: projects }).heart.look).toBe('ruined');
    });
});

describe('hallways, with a hand-written set of pieces', () => {
    const realHalls = libraryMap.halls;
    const piece = (wing) => ({ wing, outline: [[1, 1], [9, 1], [9, 9]], box: [0, 0, 10, 10] });
    beforeEach(() => {
        libraryMap.halls = {
            'hall-north': piece('scholarly-archives'),
            'hall-west': piece('innovation-spire'),
            'hall-spire': piece('innovation-spire'),
            'hall-entrance': piece('heart-of-library')
        };
    });
    afterEach(() => { libraryMap.halls = realHalls; });
    const looks = (save) => Object.fromEntries(view(save).halls.map(({ id, look }) => [id, look]));

    test('gray while no room of the wing is unlocked', () => {
        expect(looks({ active: [challenge('14')], finished: clear('6') })['hall-north']).toBe('locked');
    });

    test('ruined from the first unlocked room, and still with all but one cleared', () => {
        expect(looks({ active: [challenge('13')] })['hall-north']).toBe('ruined');
        expect(looks({ finished: clear('5') })['hall-north']).toBe('ruined');
        expect(looks({ finished: clear('5', '8', '10') })['hall-north']).toBe('ruined');
        expect(looks({ finished: clear('5', '8', '10'), active: [challenge('13')] })['hall-north']).toBe('ruined');
    });

    test('ruined with every room cleared, restored with the last project, and ruined again when a room\'s quest is deleted', () => {
        const [finished, projects] = [clear(...ARCHIVES), ARCHIVES_PROJECTS];
        expect(looks({ finished })['hall-north']).toBe('ruined');
        expect(looks({ finished, projects })['hall-north']).toBe('restored');
        expect(looks({ finished: finished.slice(0, -1), projects })['hall-north']).toBe('ruined');
    });

    test('two pieces of one wing change together', () => {
        for (const [save, look] of [[{}, 'locked'], [{ active: [encounter('6')] }, 'ruined'], [{ finished: clear(...SPIRE), projects: projectsIn('3') }, 'restored']]) {
            expect(looks(save)).toMatchObject({ 'hall-west': look, 'hall-spire': look, 'hall-north': 'locked' });
        }
    });

    test('the entrance follows the Heart and is never gray', () => {
        expect(looks()['hall-entrance']).toBe('ruined');
        expect(looks({ projects: HEART_PROJECTS })['hall-entrance']).toBe('ruined');
        expect(looks({ finished: clear(...ARCHIVES, ...SPIRE) })['hall-entrance']).toBe('ruined');
        expect(looks({ projects: HEART_PROJECTS, shown: HEART_PROJECTS })['hall-entrance']).toBe('restored');
    });

    test('the pieces keep the order of the data file, whatever they look like', () => {
        const ids = Object.keys(libraryMap.halls);
        expect(view().halls.map(({ id }) => id)).toEqual(ids);
        expect(view({ finished: clear(...SPIRE), active: [challenge('5')] }).halls.map(({ id }) => id)).toEqual(ids);
    });

    test('no hallway has a label, and an empty set is fine', () => {
        expect(view().halls[0]).toEqual({
            id: 'hall-north', look: 'locked', box: [0, 0, 10, 10],
            pieces: {
                ruined: 'assets/images/library-map/v1/hall-north-ruined.webp',
                restored: 'assets/images/library-map/v1/hall-north-restored.webp'
            }
        });
        libraryMap.halls = {};
        expect(view().halls).toEqual([]);
    });
});

describe('projects', () => {
    const project = (save, id = ENTRANCE) => wingOf(view(save), '6').projects.find((p) => p.id === id);

    test.each([
        ['completed', { projects: [ENTRANCE], blueprints: 20 }],
        ['in-progress', { active: [projectQuest(ENTRANCE)], blueprints: 0 }],
        ['ready', { blueprints: 20 }],
        ['short', { blueprints: 19 }]
    ])('a project that is %s', (state, save) => {
        const { name, cost, description, completionPrompt, reward } = restorationProjects[ENTRANCE];
        expect(project(save)).toEqual({
            id: ENTRANCE, name, cost, description, completionPrompt, rewardText: getRewardText(reward), state,
            missingBlueprints: state === 'short' ? 1 : 0, closedText: null, enter: { section: 'heart', name: 'Heart of the Library' }, completedWith: null
        });
    });

    test('a finished project with a leftover quest is completed, with its own book', () => {
        const save = {
            projects: [ENTRANCE, 'repair-front-desk'],
            active: [projectQuest(ENTRANCE, { book: 'Left Over' })],
            finished: [
                projectQuest('repair-front-desk', { book: 'Piranesi', bookAuthor: 'Susanna Clarke' }),
                projectQuest(ENTRANCE, { book: 'Old Title', bookId: 'b1' })
            ],
            getBook: (id) => (id === 'b1' ? { title: 'Circe' } : null)
        };
        expect(project(save)).toMatchObject({ state: 'completed', completedWith: { title: 'Circe', author: '' } });
        expect(project(save, 'repair-front-desk').completedWith).toEqual({ title: 'Piranesi', author: 'Susanna Clarke' });
    });

    test('an unfinished project names no book', () => {
        expect(project({ finished: [projectQuest(ENTRANCE, { book: 'Circe' })] }).completedWith).toBeNull();
    });
});

test.each([
    [{ wingId: '9', roomNumber: null }, WHOLE_LIBRARY],
    [{ wingId: null, roomNumber: '5' }, WHOLE_LIBRARY],
    [{ wingId: '9', roomNumber: '5' }, WHOLE_LIBRARY],
    [undefined, WHOLE_LIBRARY],
    [{ wingId: '1', roomNumber: '99' }, { wingId: '1', roomNumber: null }],
    [{ wingId: '1', roomNumber: '14' }, { wingId: '1', roomNumber: null }], // 14 is in wing 2
    [{ wingId: '2', roomNumber: '14' }, { wingId: '2', roomNumber: '14' }],
    [{ wingId: '6', roomNumber: null }, { wingId: '6', roomNumber: null }]
])('place %j becomes %j', (place, expected) => {
    const v = view({ place: place ?? null });
    expect(v.place).toEqual(expected);
    expect({ ...v, place: null }).toEqual({ ...view(), place: null });
});

describe('mapLooks', () => {
    const none = { completedQuests: [], activeQuests: [] };

    test('a room is unlocked by its own quests only', () => {
        expect(isUnlocked('5', none)).toBe(false);
        expect(isUnlocked('5', { ...none, activeQuests: [encounter('5')] })).toBe(true);
        expect(isUnlocked('5', { ...none, completedQuests: [encounter('10')] })).toBe(false);
        expect(isUnlocked('99', { ...none, activeQuests: [challenge('5')] })).toBe(false);
    });

    test('clearing a room takes it out of the dark, and does not restore it', () => {
        const save = { ...none, completedProjects: [], isWingRestored: false };
        expect(roomLook('5', { ...save, isCleared: false })).toBe('locked');
        expect(roomLook('5', { ...save, isCleared: true })).toBe('ruined');
        expect(roomLook('5', { ...save, isCleared: true, isWingRestored: true })).toBe('restored');
    });

    test('a room with projects of its own asks them, and not its wing', () => {
        const save = { ...none, isCleared: true, completedProjects: ['seal-cursed-vault'] };
        expect(roomLook('4', { ...save, isWingRestored: true })).toBe('ruined');
        const completedProjects = [...save.completedProjects, 'declutter-cursed-tome', 'repair-cursed-tome'];
        expect(roomLook('4', { ...save, completedProjects, isWingRestored: false })).toBe('restored');
    });

    test('the Heart needs every repair, in any order', () => {
        expect(heartLook(['a', 'b'], ['a'])).toBe('ruined');
        expect(heartLook(['a', 'b'], ['c', 'b', 'a'])).toBe('restored');
    });

    test.each([
        [['locked', 'locked'], 'locked'],
        [['locked', 'ruined'], 'ruined'],
        [['ruined', 'ruined'], 'ruined'],
        [['locked', 'restored'], 'ruined'],
        [['ruined', 'restored'], 'ruined'],
        [['restored', 'restored'], 'restored']
    ])('rooms %j make a hallway %s, whatever the Heart looks like', (roomLooksOfWing, expected) => {
        for (const look of ['ruined', 'restored']) {
            expect(hallLook({ wing: 'enchanted-realm' }, { roomLooksOfWing, heartLook: look })).toBe(expected);
            expect(hallLook({ wing: 'heart-of-library' }, { roomLooksOfWing, heartLook: look })).toBe(look);
        }
    });
});
