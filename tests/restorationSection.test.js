/**
 * @jest-environment jsdom
 */
import { createRestorationQuest, initializeRestorationSection, RESTORATION_QUEST_TYPE } from '../assets/js/page-renderers/libraryRenderer.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { cursedTomeRoom, dungeonRooms, libraryMap, restorationProjects, wings } from '../assets/js/character-sheet/data.js';
import { DrawerManager } from '../assets/js/ui/DrawerManager.js';
import { ignorePointerClicks } from '../assets/js/ui/ignorePointerClicks.js';
import { getActiveTab, switchToTab } from '../assets/js/tabs.js';
import { Sheet } from '../assets/js/ui/Sheet.js';
import { toast } from '../assets/js/ui/toast.js';

jest.mock('../assets/js/ui/ignorePointerClicks.js', () => ({ ignorePointerClicks: jest.fn() }));

const $ = (selector) => document.querySelector(selector);
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
const key = (el, name) => el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));

// Wing 6 (Heart of the Library) is always accessible; its cheapest project costs 20.
const HEART = '6';
const PROJECT = 'restore-grand-entrance';

const restorationQuests = () => (stateAdapter.getActiveAssignments() || [])
    .filter((q) => q.type === RESTORATION_QUEST_TYPE);
const wingRow = (id) => $(`[data-go-wing="${id}"]`);
const heading = () => $('[data-library="heading"]');
const whole = () => $('[data-library="whole"]');
const panel = () => $('[data-library="panel"]');
const startButton = () => $(`.add-to-quest-tracker-btn[data-project-id="${PROJECT}"]`);
const projectCard = () => $(`.project-card[data-project-id="${PROJECT}"]`);

let stateAdapter;
let section;
let saveState;
let onQuestStarted;

function mount() {
    return initializeRestorationSection({
        root: $('[data-tab-panel="restoration"]'),
        stateAdapter,
        saveState,
        onQuestStarted
    });
}

beforeEach(() => {
    localStorage.clear();
    loadHTML('_includes/character-sheet/tabs/restoration.html');
    characterState[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = [];
    characterState[STORAGE_KEYS.COMPLETED_QUESTS] = [];
    characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = [];
    characterState[STORAGE_KEYS.COMPLETED_WINGS] = [];
    characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] = 25;
    stateAdapter = new StateAdapter(characterState);
    saveState = jest.fn();
    onQuestStarted = jest.fn();
    window.confirm = jest.fn(() => true);
    section = mount();
});

afterEach(() => {
    section.destroy();
    jest.restoreAllMocks();
});

describe('initializeRestorationSection', () => {
    test('renders the six wings and the overall progress', () => {
        expect(document.querySelectorAll('[data-go-wing]')).toHaveLength(6);
        expect(heading().textContent).toBe('The library');
        expect($('[data-restoration="progress-projects"]').textContent).toMatch(/^0\/\d+$/);
        expect($('.restoration-progress .progress-text').textContent).toMatch(/0\/\d+\s+Projects Complete/);
    });

    test('shows the blueprint count from the adapter and updates it without re-initializing', () => {
        const count = () => $('[data-restoration="blueprints"]').textContent;
        expect(count()).toBe('📜 25 Dusty Blueprints');

        stateAdapter.addDustyBlueprints(5);
        expect(count()).toBe('📜 30 Dusty Blueprints');

        stateAdapter.spendDustyBlueprints(29);
        expect(count()).toBe('📜 1 Dusty Blueprint');

        stateAdapter.spendDustyBlueprints(1);
        expect(count()).toBe('📜 0 Dusty Blueprints');
    });

    test('a row opens its wing, and Whole library leads back to the row', () => {
        click(wingRow(HEART));
        expect(heading().textContent).toBe('Heart of the Library');
        expect(document.activeElement).toBe(heading());

        click(whole());
        expect(heading().textContent).toBe('The library');
        expect(document.activeElement).toBe(wingRow(HEART));
    });

    test('a locked wing opens and hides its projects', () => {
        click(wingRow('1'));
        expect(heading().textContent).toBe('The Scholarly Archives');
        expect(document.querySelectorAll('[data-go-room]')).toHaveLength(4);
        expect(document.querySelectorAll('.project-card, .add-to-quest-tracker-btn')).toHaveLength(0);
        expect(panel().textContent).toContain('0 of 3 projects restored');
        expect(panel().textContent).not.toContain(restorationProjects['restore-card-catalog'].name);
    });

    test('Escape steps back once, also while it is held, and does nothing in the whole library', () => {
        click(wingRow('1'));
        click($('[data-go-room="5"]'));
        key(heading(), 'Escape');
        expect(heading().textContent).toBe('The Scholarly Archives');
        expect(document.activeElement).toBe($('[data-go-room="5"]'));
        document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', repeat: true, bubbles: true }));
        expect(heading().textContent).toBe('The Scholarly Archives');
        key(document.activeElement, 'Escape');
        expect(document.activeElement).toBe(wingRow('1'));
        const unused = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        document.activeElement.dispatchEvent(unused);
        expect(unused.defaultPrevented).toBe(false);
        expect(heading().textContent).toBe('The library');
    });

    test('Escape that closes a sheet keeps the place, also with focus still in the section', () => {
        document.body.insertAdjacentHTML('beforeend',
            '<div id="a-sheet" class="sheet" hidden><div class="sheet__panel"><button>In the sheet</button></div></div>');
        const sheet = Sheet.fromId('a-sheet');
        click(wingRow('1'));
        [() => $('#a-sheet button'), heading].forEach((focused) => {
            sheet.open();
            key(focused(), 'Escape');
            expect(sheet.isOpen).toBe(false);
            expect(heading().textContent).toBe('The Scholarly Archives');
        });
        key(heading(), 'Escape'); // the next one is the section's
        expect(heading().textContent).toBe('The library');
    });

    test('Escape that closes a drawer keeps the place', () => {
        document.body.insertAdjacentHTML('beforeend',
            '<div id="a-backdrop"></div><div id="a-drawer"><button>In the drawer</button></div>');
        const drawers = new DrawerManager({ one: { backdrop: 'a-backdrop', drawer: 'a-drawer' } });
        click(wingRow('1'));
        drawers.open('one');
        key(document.activeElement, 'Escape');
        expect(drawers.isOpen('one')).toBe(false);
        expect(heading().textContent).toBe('The Scholarly Archives');
        drawers.destroy();
    });

    test('starting an affordable project adds one quest to the passed adapter, saves, then reports', () => {
        click(wingRow(HEART));
        click(startButton());

        const quests = restorationQuests();
        expect(quests).toHaveLength(1);
        expect(quests[0].restorationData).toMatchObject({ wingId: HEART, projectId: PROJECT, cost: 20 });
        expect(saveState).toHaveBeenCalledTimes(1);
        expect(onQuestStarted).toHaveBeenCalledTimes(1);
        expect(saveState.mock.invocationCallOrder[0]).toBeLessThan(onQuestStarted.mock.invocationCallOrder[0]);
        expect(window.confirm).not.toHaveBeenCalled();
    });

    test('the wing panel shows In progress in place of the button once started', () => {
        click(wingRow(HEART));
        expect(projectCard().textContent).not.toContain('In progress');
        click(startButton());
        expect(startButton()).toBeNull();
        expect(projectCard().textContent).toContain('In progress');
        // Other projects can still be started.
        expect($('.add-to-quest-tracker-btn[data-project-id="repair-front-desk"]')).not.toBeNull();
    });

    test('a started project keeps its in-progress look when blueprints drop below the cost', () => {
        click(wingRow(HEART));
        click(startButton());
        expect(projectCard().className).toBe('project-card in-progress');
        stateAdapter.spendDustyBlueprints(20); // 5 left
        expect(projectCard().className).toBe('project-card in-progress');
        expect(projectCard().querySelector('.in-progress-badge').textContent).toBe('In progress');
    });

    test('a completed project shows Completed, not In progress, even with a leftover quest', () => {
        characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = [PROJECT];
        characterState[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = [createRestorationQuest(PROJECT, HEART)];
        click(wingRow(HEART));
        expect(projectCard().textContent).toContain('Completed');
        expect(projectCard().textContent).not.toContain('In progress');
    });

    test('a stale button for a project started elsewhere adds no second quest', () => {
        const warning = jest.spyOn(toast, 'warning');
        click(wingRow(HEART));
        // Added without an event, so the panel still shows the button.
        characterState[STORAGE_KEYS.ACTIVE_ASSIGNMENTS].push(createRestorationQuest(PROJECT, HEART));
        click(startButton());
        expect(restorationQuests()).toHaveLength(1);
        expect(saveState).not.toHaveBeenCalled();
        expect(onQuestStarted).not.toHaveBeenCalled();
        expect(warning).toHaveBeenCalledWith('"Restore the Grand Entrance" is already in your quest log.');
    });

    test('a stale button for a finished project says it is restored', () => {
        const warning = jest.spyOn(toast, 'warning');
        click(wingRow(HEART));
        characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS].push(PROJECT);
        click(startButton());
        expect(restorationQuests()).toHaveLength(0);
        expect(warning).toHaveBeenCalledWith('"Restore the Grand Entrance" is already restored.');
    });

    test('the project name, description and prompt are escaped, and apostrophes stay readable', () => {
        const original = { ...restorationProjects[PROJECT] };
        const orreryPrompt = restorationProjects['calibrate-orrery'].completionPrompt;
        expect(orreryPrompt).toContain("you've");
        Object.assign(restorationProjects[PROJECT], {
            name: '<img src=x> name',
            description: '<img src=x> description',
            completionPrompt: `<img src=x> ${orreryPrompt}`
        });
        try {
            click(wingRow(HEART));
            expect(projectCard().querySelector('img')).toBeNull();
            expect(projectCard().querySelector('h4').textContent).toBe('<img src=x> name');
            expect(projectCard().querySelector('.project-description').textContent).toBe('<img src=x> description');
            expect(projectCard().querySelector('.project-prompt').textContent).toContain(`<img src=x> ${orreryPrompt}`);
        } finally {
            Object.assign(restorationProjects[PROJECT], original);
        }
    });

    test('the reward text is escaped', () => {
        const original = restorationProjects[PROJECT].reward;
        restorationProjects[PROJECT].reward = { type: 'special', description: '<img src=x> & more' };
        try {
            click(wingRow(HEART));
            const reward = projectCard().querySelector('.project-reward');
            expect(reward.querySelector('img')).toBeNull();
            expect(reward.textContent).toContain('<img src=x> & more');
        } finally {
            restorationProjects[PROJECT].reward = original;
        }
    });

    test('an unaffordable project adds nothing', () => {
        const error = jest.spyOn(toast, 'error');
        stateAdapter.spendDustyBlueprints(20); // 5 left
        click(wingRow(HEART));
        click(startButton());
        expect(error).toHaveBeenCalledWith(
            'You need 15 more Dusty Blueprints to start this project. (Cost: 20, You have: 5)');
        expect(restorationQuests()).toHaveLength(0);
        expect(saveState).not.toHaveBeenCalled();
        expect(onQuestStarted).not.toHaveBeenCalled();
    });

    test('raising blueprints re-renders the affordable state without re-initializing', () => {
        stateAdapter.spendDustyBlueprints(20); // 5 left
        click(wingRow(HEART));
        expect(projectCard().classList.contains('unaffordable')).toBe(true);

        stateAdapter.addDustyBlueprints(30);
        expect(projectCard().classList.contains('available')).toBe(true);
        // The wing stays open across the re-render.
        expect(heading().textContent).toBe('Heart of the Library');
    });

    test('a completed project shows its book, escaped', () => {
        characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = [PROJECT];
        characterState[STORAGE_KEYS.COMPLETED_QUESTS] = [{
            type: RESTORATION_QUEST_TYPE,
            book: '<img src=x onerror=alert(1)>',
            bookAuthor: 'A & B',
            restorationData: { projectId: PROJECT }
        }];
        stateAdapter.emit('completedRestorationProjectsChanged', [PROJECT]);
        click(wingRow(HEART));
        const info = projectCard().querySelector('.completed-book-info');
        expect(info).not.toBeNull();
        expect(info.querySelector('img')).toBeNull();
        expect(info.textContent).toContain('<img src=x onerror=alert(1)>');
        expect(info.textContent).toContain('by A & B');
    });

    test('the book line comes from the project\'s own restoration quest', () => {
        characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = [PROJECT];
        characterState[STORAGE_KEYS.COMPLETED_QUESTS] = [
            { type: RESTORATION_QUEST_TYPE, book: 'Other project', restorationData: { projectId: 'repair-front-desk' } },
            { type: '⭐ Extra Credit', book: 'Other type', restorationData: { projectId: PROJECT } },
            { type: RESTORATION_QUEST_TYPE, book: 'Piranesi', restorationData: { projectId: PROJECT } }
        ];
        click(wingRow(HEART));
        expect(projectCard().querySelector('.completed-book-info em').textContent).toBe('Piranesi');
    });

    test('a newly completed quest re-renders room progress and the book line', () => {
        characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = [PROJECT];
        stateAdapter.emit('completedRestorationProjectsChanged', [PROJECT]);
        click(wingRow(HEART));
        expect(projectCard().querySelector('.completed-book-info')).toBeNull();

        // Completing the quest emits COMPLETED_QUESTS_CHANGED only.
        characterState[STORAGE_KEYS.COMPLETED_QUESTS] = [{
            type: RESTORATION_QUEST_TYPE, book: 'Piranesi', restorationData: { projectId: PROJECT }
        }];
        stateAdapter.emit('completedQuestsChanged', characterState[STORAGE_KEYS.COMPLETED_QUESTS]);
        expect(projectCard().querySelector('.completed-book-info').textContent).toContain('Piranesi');
    });

    test('destroy() removes the listeners: a second init does not double-handle a click', () => {
        section.destroy();
        section = mount();
        click(wingRow(HEART));
        click(startButton());
        expect(restorationQuests()).toHaveLength(1);
        expect(saveState).toHaveBeenCalledTimes(1);
        expect(onQuestStarted).toHaveBeenCalledTimes(1);
    });

    test('without onQuestStarted it still saves', () => {
        section.destroy();
        onQuestStarted = undefined;
        section = mount();
        click(wingRow(HEART));
        click(startButton());
        expect(restorationQuests()).toHaveLength(1);
        expect(saveState).toHaveBeenCalledTimes(1);
    });
});

describe('the map and the list together', () => {
    const DUNGEON = '♠ Dungeon Crawl';
    const HEART_PROJECTS = ['restore-grand-entrance', 'repair-front-desk', 'create-cozy-nooks',
        'restore-main-catalog', 'polish-grand-chandelier'];
    const GALLERY = ['3', '14', '15', '16']; // wing 2
    const challenge = (roomNumber) => ({ type: DUNGEON, roomNumber, isEncounter: false });
    const encounter = (roomNumber) => ({
        type: DUNGEON, roomNumber, isEncounter: true, encounterName: dungeonRooms[roomNumber].encountersDetailed[0].name
    });
    const clear = (...rooms) => rooms.flatMap((n) => [challenge(n), encounter(n)]);
    /** Every room of a wing cleared, and every project done. */
    const restoreWing = (wingId) => {
        characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = Object.keys(restorationProjects)
            .filter((id) => restorationProjects[id].wingId === wingId);
        setQuests(clear(...wings[wingId].rooms));
    };

    const ZOOM = '(max-width: 768px), (pointer: coarse)';
    const PICTURE = '(min-width: 1200px)';
    let media, requests, frameTops;

    const frame = () => $('[data-library="map"]');
    const mapRoom = (number) => frame().querySelector(`[data-map-room="${number}"]`);
    const mapWing = (id) => frame().querySelector(`[data-map-wing="${id}"]`);
    const mapButtons = () => [...frame().querySelectorAll('svg [role="button"]')]
        .map(({ dataset }) => ('mapHeart' in dataset ? 'heart' : dataset.mapWing ? `wing ${dataset.mapWing}` : dataset.mapRoom));
    const isLocked = (number) => mapRoom(number).querySelector('.library-map__lock') !== null;
    const pressMap = (el) => click(el.querySelector('.library-map__hit'));
    const live = () => $('[data-library="live"]').textContent;
    const barText = () => $('[data-library="bar-text"]').textContent;
    /** The place, as the page shows it: the heading, and the picked room or zoomed wing in the map. */
    const shown = () => [heading().textContent, mapButtons().length];
    const goTo = (tabId) => window.dispatchEvent(new CustomEvent('tos:tabChanged', { detail: { tabId } }));
    const flush = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
    const requested = (part) => requests.filter((src) => src.includes(part)).length;
    const setQuests = (completed, active = []) => {
        characterState[STORAGE_KEYS.COMPLETED_QUESTS] = completed;
        characterState[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = active;
        stateAdapter.emit('activeAssignmentsChanged', active);
        stateAdapter.emit('completedQuestsChanged', completed);
    };

    /** Mount again as a phone (zooming map) or a computer (still map, a picture with each room). */
    const mountOn = (kind) => {
        section.destroy();
        media[ZOOM].matches = kind === 'phone';
        media[PICTURE].matches = kind === 'computer';
        section = mount();
    };

    beforeEach(() => {
        media = {};
        [ZOOM, PICTURE].forEach((query) => { media[query] = Object.assign(new EventTarget(), { matches: false }); });
        // Reduced motion: a zoom has ended when go() returns, so the next press counts.
        window.matchMedia = (query) => media[query] || { matches: query.includes('reduced-motion') };
        requests = [];
        HTMLImageElement.prototype.decode = function decode() {
            requests.push(this.src);
            return Promise.resolve();
        };
        frameTops = [];
        frame().getBoundingClientRect = () => ({ width: 400, height: 300, top: frameTops.length > 1 ? frameTops.shift() : frameTops[0] ?? 0 });
        ignorePointerClicks.mockClear();
    });

    afterEach(() => {
        delete window.matchMedia;
        delete HTMLImageElement.prototype.decode;
    });

    test('the map is not drawn until the section opens', async () => {
        mountOn('phone');
        stateAdapter.addDustyBlueprints(5);
        setQuests(clear('14'));
        await flush();
        expect(requests).toEqual([]);
        expect(mapButtons()).toEqual([]);
        expect(wingRow('2').textContent).toContain('1 of 4 rooms cleared'); // the list is

        goTo('restoration');
        expect(requested('map-base')).toBe(1);
        expect(mapButtons()).toEqual(['heart', 'wing 1', 'wing 2', 'wing 3', 'wing 4', 'wing 5']);
    });

    test('a page that loads on the section draws the map at once', () => {
        $('[data-tab-panel="restoration"]').classList.add('active');
        mountOn('phone');
        expect(requested('map-base')).toBe(1);
    });

    test('zooming map: wing, room, wing, library, by buttons and by Escape', () => {
        mountOn('phone');
        goTo('restoration');
        expect(shown()).toEqual(['The library', 6]);
        expect(barText()).toBe('Tap a wing to zoom in, then tap a room.');

        pressMap(mapWing('2'));
        expect(shown()).toEqual(["Heart's Gallery", 4]);
        expect(document.activeElement).toBe(heading());
        expect(barText()).toBe("Heart's Gallery");
        pressMap(mapRoom('14'));
        expect(shown()).toEqual(['The Ballroom', 4]);
        expect(mapRoom('14').getAttribute('aria-pressed')).toBe('true');
        click($('[data-go-wing="2"]'));
        expect(shown()).toEqual(["Heart's Gallery", 4]);
        expect(document.activeElement).toBe(heading());
        click($('[data-go-room="16"]'));
        expect(shown()).toEqual(['The Stage', 4]);
        expect(document.activeElement).toBe(heading());
        expect(barText()).toBe("The Stage, Heart's Gallery");
        click(whole());
        expect(shown()).toEqual(['The library', 6]);
        expect(document.activeElement).toBe(wingRow('2'));

        click(wingRow('5'));
        expect(shown()).toEqual(['The Shadow Quarter', 5]);
        pressMap(mapRoom('4'));
        key(mapRoom('4'), 'Escape');
        expect(shown()).toEqual(['The Shadow Quarter', 5]);
        expect(document.activeElement).toBe($('[data-go-room="4"]'));
        key(document.activeElement, 'Escape');
        expect(shown()).toEqual(['The library', 6]);
        expect(document.activeElement).toBe(wingRow('5'));
    });

    test('still map: a room is picked at once, and everything stays a button', () => {
        mountOn('computer');
        goTo('restoration');
        expect(barText()).toBe('Click a room, or choose a wing in the list below.');
        expect(mapButtons()).toHaveLength(22);
        const before = frame().querySelector('.library-map__stack').style.transform;
        pressMap(mapRoom('14'));
        expect(shown()).toEqual(['The Ballroom', 22]);
        expect(panel().querySelector('img').src).toContain('room-14-ruined');
        expect(frame().querySelector('.library-map__stack').style.transform).toBe(before);
        key(mapRoom('14'), 'Escape');
        expect(shown()).toEqual(["Heart's Gallery", 22]);
        expect(mapWing('2').classList.contains('is-picked')).toBe(true);
    });

    test('a room picked in the map is read out, and nothing else is', () => {
        mountOn('phone');
        setQuests(clear('14', '3'));
        goTo('restoration');
        pressMap(mapWing('2'));
        expect(live()).toBe('');
        pressMap(mapRoom('15'));
        expect(live()).toBe("The Tearoom, Heart's Gallery, locked. 2 of 4 rooms cleared.");
        pressMap(mapRoom('14'));
        expect(live()).toBe("The Ballroom, Heart's Gallery, in ruins, cleared. 2 of 4 rooms cleared.");
        click($('[data-go-wing="2"]'));
        expect(live()).toBe('');
        click($('[data-go-room="15"]'));
        expect(live()).toBe('');
    });

    test('the bar names what has the mouse or focus, and hides its button only in the whole library', () => {
        mountOn('computer');
        goTo('restoration');
        const bar = $('[data-library="bar"]');
        expect(bar.classList.contains('library-bar--whole')).toBe(true);
        mapRoom('5').querySelector('.library-map__hit').dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
        expect(barText()).toBe("The Archivist's Riddle, The Scholarly Archives, locked");
        frame().querySelector('svg').dispatchEvent(new MouseEvent('pointerleave'));
        expect(barText()).toBe('Click a room, or choose a wing in the list below.');
        click(wingRow('1'));
        expect(bar.classList.contains('library-bar--whole')).toBe(false);
    });

    test('a wing that locks while open drops its projects and keeps focus in the panel', () => {
        const PROJECTS = ['restore-stained-glass', 'refinish-dance-floor', 'repair-tea-service'];
        mountOn('computer');
        stateAdapter.addDustyBlueprints(100);
        setQuests(clear(...GALLERY));
        goTo('restoration');
        click(wingRow('2'));
        const add = $(`button[data-project-id="${PROJECTS[0]}"]`);
        add.focus();
        expect(isLocked('14')).toBe(false);

        setQuests(clear('3', '15', '16'));
        expect(document.querySelectorAll('[data-project-id], .project-card')).toHaveLength(0);
        PROJECTS.forEach((id) => expect($('[data-tab-panel="restoration"]').innerHTML).not.toContain(restorationProjects[id].name));
        expect(document.activeElement).toBe(heading());
        expect(heading().textContent).toBe("Heart's Gallery");
        expect(isLocked('14')).toBe(true);
        expect(panel().textContent).toContain('3 of 4 rooms cleared');
    });

    test('a stale button of a wing that has locked starts nothing', () => {
        mountOn('computer');
        stateAdapter.addDustyBlueprints(100);
        setQuests(clear(...GALLERY));
        goTo('restoration');
        click(wingRow('2'));
        const add = $('button[data-project-id="repair-tea-service"]');
        // Changed without an event, so the button is still there.
        characterState[STORAGE_KEYS.COMPLETED_QUESTS] = clear('3', '15', '16');
        click(add);
        expect(restorationQuests()).toEqual([]);
        expect(saveState).not.toHaveBeenCalled();
        expect(onQuestStarted).not.toHaveBeenCalled();
        expect(document.querySelectorAll('.project-card')).toHaveLength(0);
    });

    test('a cleared room updates the row and the counts, a restored wing the map, without losing the place', async () => {
        mountOn('phone');
        setQuests([challenge('14')]);
        goTo('restoration');
        click(wingRow('2'));
        const row = $('[data-go-room="14"]');
        expect(row.textContent).toContain('In ruins');
        expect(requested('room-14-restored')).toBe(0);
        setQuests(clear('14'));
        await flush();
        expect(requested('room-14-restored')).toBe(0);
        expect($('[data-go-room="14"]').textContent).toContain('In ruins, cleared');
        expect(panel().textContent).toContain('1 of 4 rooms cleared');

        restoreWing('2');
        await flush();
        expect(requested('room-14-restored')).toBe(1);
        expect(mapRoom('14').classList.contains('has-art')).toBe(true);
        expect($('[data-go-room="14"]').textContent).toContain('Restored');
        expect(shown()).toEqual(["Heart's Gallery", 4]);
    });

    test('adding a room’s quest takes its lock off; the fifth shown repair restores the Heart', async () => {
        mountOn('computer');
        goTo('restoration');
        expect(isLocked('14')).toBe(true);
        stateAdapter.addActiveQuests([{ ...challenge('14'), prompt: 'x' }]);
        expect(isLocked('14')).toBe(false);
        expect(isLocked('15')).toBe(true);

        HEART_PROJECTS.forEach((id) => stateAdapter.completeRestorationProject(id));
        stateAdapter.markRepairsShown(HEART_PROJECTS.slice(0, 4));
        await flush();
        expect(requested('room-heart-restored')).toBe(0);
        click(wingRow(HEART));
        expect(panel().textContent).toContain('Every repair is done. Enter the room to see it finished.');
        stateAdapter.markRepairsShown(HEART_PROJECTS);
        await flush();
        expect(requested('room-heart-restored')).toBe(1);
        expect(panel().textContent).not.toContain('Every repair is done.');
    });

    test('leaving and returning keeps the place', () => {
        mountOn('phone');
        goTo('restoration');
        pressMap(mapWing('4'));
        pressMap(mapRoom('21'));
        goTo('today');
        restoreWing('4'); // meanwhile
        expect(requested('room-21-restored')).toBe(0);
        goTo('restoration');
        expect(shown()).toEqual(['The Throne Room', 4]);
        expect(requested('room-21-restored')).toBe(1);
    });

    test("a room's picture in the panel is asked for again when the section opens, not before", () => {
        mountOn('computer');
        goTo('restoration');
        click(wingRow('2'));
        click($('[data-go-room="14"]'));
        const picture = () => panel().querySelector('img');
        const failed = picture();
        failed.dispatchEvent(new Event('error'));
        stateAdapter.addDustyBlueprints(5); // a redraw does not ask
        expect(picture()).toBe(failed);
        expect(failed.hidden).toBe(true);

        goTo('today');
        goTo('restoration');
        expect(heading().textContent).toBe(dungeonRooms['14'].name);
        expect(picture()).not.toBe(failed); // a new element, so a new request
        expect(picture().hidden).toBe(false);
    });

    test('opening the section again asks once more for a picture that failed', async () => {
        mountOn('phone');
        const load = HTMLImageElement.prototype.decode;
        HTMLImageElement.prototype.decode = function decode() {
            load.call(this);
            return Promise.reject(new Error('offline'));
        };
        goTo('restoration');
        await flush();
        setQuests(clear('14')); // a redraw does not ask
        await flush();
        expect(requested('map-base')).toBe(1);

        goTo('today');
        goTo('restoration');
        await flush();
        expect(requested('map-base')).toBe(2);
    });

    test('a room’s picture is not requested while another section is open', () => {
        mountOn('computer');
        goTo('restoration');
        pressMap(mapRoom('14'));
        expect(panel().querySelector('img')).not.toBeNull();
        goTo('today');
        restoreWing('2');
        expect(panel().querySelector('img')).toBeNull();
        goTo('restoration');
        expect(panel().querySelector('img').src).toContain('room-14-restored');
    });

    test('a window that crosses a limit keeps the place', () => {
        mountOn('phone');
        goTo('restoration');
        pressMap(mapWing('2'));
        pressMap(mapRoom('14'));
        media[ZOOM].matches = false;
        media[ZOOM].dispatchEvent(new Event('change'));
        expect(shown()).toEqual(['The Ballroom', 22]);
        expect(panel().querySelector('img')).toBeNull();
        media[PICTURE].matches = true;
        media[PICTURE].dispatchEvent(new Event('change'));
        expect(panel().querySelector('img')).not.toBeNull();
        media[ZOOM].matches = true;
        media[ZOOM].dispatchEvent(new Event('change'));
        expect(shown()).toEqual(['The Ballroom', 4]);
    });

    test('a pick guards clicks only when the map moved on the screen', () => {
        mountOn('phone');
        goTo('restoration');
        pressMap(mapWing('2')); // it zooms
        expect(ignorePointerClicks).toHaveBeenCalledTimes(1);
        ignorePointerClicks.mockClear();

        pressMap(mapRoom('14'));
        frameTops = [100, 100.4];
        pressMap(mapRoom('15'));
        expect(ignorePointerClicks).not.toHaveBeenCalled();
        frameTops = [100, 101];
        pressMap(mapRoom('14'));
        expect(ignorePointerClicks).toHaveBeenCalledTimes(1);
        frameTops = [100, 99];
        pressMap(mapRoom('15'));
        expect(ignorePointerClicks).toHaveBeenCalledTimes(2);
    });

    test('every press in the list and the bar guards clicks, and so does a wing in a zooming map', () => {
        mountOn('phone');
        goTo('restoration');
        const guards = (press) => {
            ignorePointerClicks.mockClear();
            press();
            return ignorePointerClicks.mock.calls.length > 0;
        };
        expect(guards(() => pressMap(mapWing('2')))).toBe(true);
        expect(guards(() => click($('[data-go-room="14"]')))).toBe(true);
        expect(guards(() => click($('[data-go-wing="2"]')))).toBe(true);
        expect(guards(() => key(heading(), 'Escape'))).toBe(true);
        expect(guards(() => click(wingRow('6')))).toBe(true);
        expect(guards(() => click($('.library-panel a[data-nav-section="heart"]')))).toBe(true);
        expect(guards(() => click(whole()))).toBe(true);
        mountOn('computer');
        goTo('restoration');
        expect(guards(() => pressMap(mapRoom('14')))).toBe(false);
        expect(guards(() => pressMap(mapRoom('5')))).toBe(false); // another wing, but no zoom
    });

    test('the page scrolls for a press in the list or a key, never for one in the map', () => {
        const scrolled = [];
        Element.prototype.scrollIntoView = function scrollIntoView(options) { scrolled.push([this, options]); };
        try {
            mountOn('phone');
            goTo('restoration');
            pressMap(mapWing('2'));
            pressMap(mapRoom('14'));
            expect(scrolled).toEqual([]);
            click($('[data-go-wing="2"]'));
            expect(scrolled).toEqual([[heading(), { block: 'nearest', behavior: 'instant' }]]);
            whole().dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); // a tap: the map is what matters
            expect(scrolled).toHaveLength(1);
            click(wingRow('2'));
            key(heading(), 'Escape');
            expect(scrolled.at(-1)[0]).toBe(wingRow('2'));
        } finally {
            delete Element.prototype.scrollIntoView;
        }
    });

    describe('into the Heart, and back', () => {
        const heart = () => frame().querySelector('[data-map-heart]');
        const isDark = () => frame().classList.contains('library-map--entering');
        /** The zoom's transition ends. */
        const arrive = () => frame().querySelector('.library-map__stack')
            .dispatchEvent(Object.assign(new Event('transitionend', { bubbles: true }), { propertyName: 'transform' }));
        let log, moves;

        /** Mount on a page with the other sections, with the zoom taking time unless `moves` is false. */
        const mountInPage = (kind = 'phone') => {
            const main = document.createElement('main');
            main.id = 'main';
            main.tabIndex = -1;
            main.append(...document.body.childNodes);
            main.insertAdjacentHTML('beforeend',
                '<div data-tab-panel="heart"><a href="#restoration">Back</a></div><div data-tab-panel="cursed-tome"></div><div data-tab-panel="today"><button>Read</button></div>');
            document.body.append(main);
            document.body.insertAdjacentHTML('beforeend', '<nav><a href="#restoration">Restoration</a></nav>');
            mountOn(kind);
        };

        beforeEach(() => {
            moves = true;
            const media = window.matchMedia;
            window.matchMedia = (query) => (query.includes('reduced-motion') ? { matches: !moves } : media(query));
            window.history.replaceState(null, '', '#today');
            log = [];
            ignorePointerClicks.mockImplementation(({ untilPause } = {}) => log.push(`guard in ${getActiveTab()}${untilPause ? ' until a pause' : ''}`));
            jest.spyOn(window, 'scrollTo').mockImplementation((options) => log.push(options));
            mountInPage();
            switchToTab('today');
            switchToTab('restoration');
            log.length = 0;
        });

        afterEach(() => ignorePointerClicks.mockReset());

        test('the Heart opens the room after the zoom, not before', async () => {
            pressMap(heart());
            await flush();
            expect(getActiveTab()).toBe('restoration');
            expect(isDark()).toBe(true);
            expect(log).toEqual(['guard in restoration']); // from the first moment of the zoom

            arrive();
            await flush();
            expect(getActiveTab()).toBe('heart');
            expect(window.location.hash).toBe('#heart');
            // Guarded again before the room is there, and the page is at its top at once.
            expect(log).toEqual(['guard in restoration', 'guard in restoration until a pause', { top: 0, behavior: 'instant' }]);
            expect(document.activeElement.id).toBe('main');
            expect(isDark()).toBe(false); // whole again, for the return
        });

        test('reduced motion: the room at once, guarded all the same', async () => {
            moves = false;
            pressMap(heart());
            await flush();
            expect(getActiveTab()).toBe('heart');
            expect(log).toEqual(['guard in restoration', 'guard in restoration until a pause', { top: 0, behavior: 'instant' }]);
        });

        test('leaving during the zoom cancels it: the player stays where they went', async () => {
            pressMap(heart());
            await flush();
            switchToTab('today');
            expect(isDark()).toBe(false);
            arrive();
            await flush();
            expect(getActiveTab()).toBe('today');
            expect(window.location.hash).toBe('#today');

            // The map is whole and can be pressed again. It was not the Heart that was left.
            document.activeElement.blur();
            switchToTab('restoration');
            expect(shown()).toEqual(['The library', 6]);
            expect(document.activeElement).toBe(heading());
            pressMap(heart());
            arrive();
            await flush();
            expect(getActiveTab()).toBe('heart');
        });

        test('only the entrance from the map opens the room without a fade', async () => {
            const isAtOnce = () => $('[data-tab-panel="heart"]').classList.contains('tab-panel--at-once');
            let atSwitch = null;
            window.addEventListener('tos:tabChanged', () => { atSwitch = isAtOnce(); }, { once: true });
            pressMap(heart());
            await flush();
            expect(isAtOnce()).toBe(false);
            arrive();
            await flush();
            expect(atSwitch).toBe(true); // before the room was shown
            switchToTab('heart'); // a link to where the player is
            expect(isAtOnce()).toBe(true); // or it would fade in now

            switchToTab('today');
            expect(isAtOnce()).toBe(false);
            switchToTab('heart');
            expect(isAtOnce()).toBe(false);
        });

        test('Space still held down after entering scrolls nothing; a new press does', async () => {
            const space = (repeat) => {
                const event = new KeyboardEvent('keydown', { key: ' ', repeat, bubbles: true, cancelable: true });
                document.activeElement.dispatchEvent(event);
                return event.defaultPrevented;
            };
            heart().focus();
            expect(space(false)).toBe(true);
            arrive();
            await flush();
            expect(document.activeElement.id).toBe('main');
            // With reduced motion, a browser gets here while the press that entered is still on its way up.
            const entering = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
            entering.preventDefault();
            document.dispatchEvent(entering);
            expect([space(true), space(true)]).toEqual([true, true]);
            expect([space(false), space(true)]).toEqual([false, false]);
        });

        test('two presses on the Heart enter once', async () => {
            const { length } = window.history;
            const switches = [];
            const onSwitch = (event) => switches.push(event.detail.tabId);
            window.addEventListener('tos:tabChanged', onSwitch);
            pressMap(heart());
            pressMap(heart());
            key(heart(), 'Enter');
            arrive();
            pressMap(heart());
            await flush();
            window.removeEventListener('tos:tabChanged', onSwitch);
            expect(switches).toEqual(['heart']);
            expect(window.history.length).toBe(length + 1);
        });

        test('a save change during the zoom does not cancel it', async () => {
            pressMap(heart());
            setQuests(clear('14'));
            stateAdapter.addDustyBlueprints(5);
            await flush();
            expect(isDark()).toBe(true);
            expect(getActiveTab()).toBe('restoration');
            arrive();
            await flush();
            expect(getActiveTab()).toBe('heart');
        });

        test('a change of screen width during the zoom does not cancel it', async () => {
            pressMap(heart());
            for (const query of [ZOOM, PICTURE]) {
                media[query].matches = !media[query].matches;
                media[query].dispatchEvent(new Event('change'));
            }
            await flush();
            expect(isDark()).toBe(true);
            expect(getActiveTab()).toBe('restoration');
            arrive();
            await flush();
            expect(getActiveTab()).toBe('heart');
        });

        const enter = async () => {
            pressMap(heart());
            arrive();
            await flush();
            expect(getActiveTab()).toBe('heart');
        };

        test('returning focuses the Heart after entering by the map, once', async () => {
            await enter();
            switchToTab('restoration'); // Back: focus is still on #main
            expect(document.activeElement).toBe(heart());

            switchToTab('today');
            document.activeElement.blur(); // a browser does this to what is hidden
            switchToTab('restoration');
            expect(document.activeElement).toBe(heading());
        });

        test('returning keeps focus that is not lost, and forgets the Heart', async () => {
            await enter();
            const link = $('nav a');
            link.focus();
            switchToTab('restoration');
            expect(document.activeElement).toBe(link);

            switchToTab('today');
            $('[data-tab-panel="today"] button').focus(); // hidden now, or about to be
            switchToTab('restoration');
            expect(document.activeElement).toBe(heading());
        });

        test('a link in the room to the section: focus is in a hidden section, so it counts as lost', async () => {
            await enter();
            $('[data-tab-panel="heart"] a').focus();
            switchToTab('restoration');
            expect(document.activeElement).toBe(heart());
        });

        test.each([
            ['info-drawer', true], ['quest-edit-drawer', true], ['table-overlay-panel', true], ['sheet', false]
        ])('focus in an open .%s counts as lost: %s', (className, isLost) => {
            switchToTab('today');
            document.body.insertAdjacentHTML('beforeend', `<div class="${className}"><button>Close</button></div>`);
            const button = $(`.${className} button`);
            button.focus();
            switchToTab('restoration');
            expect(document.activeElement).toBe(isLost ? heading() : button);
        });

        test('the Heart entered by its link: Back goes to the heading', () => {
            switchToTab('heart');
            document.activeElement.blur();
            switchToTab('restoration');
            expect(document.activeElement).toBe(heading());
        });

        test('a Heart that is out of sight when the player returns: the heading instead', async () => {
            section.destroy();
            mountOn('computer');
            click(wingRow('3'));
            await enter(); // from another wing, which a still map allows
            media[ZOOM].matches = true; // the window got narrower meanwhile
            media[ZOOM].dispatchEvent(new Event('change'));
            switchToTab('restoration');
            expect(document.activeElement).toBe(heading());
        });

        test('the Cursed Tome opens like the Heart, and Back focuses it in the map', async () => {
            const tome = () => $('[data-tab-panel="cursed-tome"]');
            setQuests([], [challenge('4')]);
            pressMap(mapWing('5'));
            arrive();
            log.length = 0;
            pressMap(mapRoom('4'));
            await flush();
            expect([isDark(), getActiveTab()]).toEqual([true, 'restoration']);
            // The map goes into the pressed room, and into its own dark.
            const [x, y, scale] = frame().querySelector('.library-map__stack').style.transform.match(/-?[\d.]+/g).map(Number);
            const { center: [centerX, centerY], outline } = libraryMap.rooms['4'];
            const door = Math.max(...outline.map(([, outlineY]) => outlineY));
            expect(x + centerX * scale).toBeCloseTo(200, 0);
            expect(y + ((centerY + door) / 2) * scale).toBeCloseTo(150, 0); // between its middle and its lower door
            expect(frame().style.getPropertyValue('--room-back')).toBe(cursedTomeRoom.palette.back);
            arrive();
            await flush();
            expect(getActiveTab()).toBe('cursed-tome');
            expect(log).toEqual(['guard in restoration', 'guard in restoration until a pause', { top: 0, behavior: 'instant' }]);
            expect(tome().classList.contains('tab-panel--at-once')).toBe(true);
            expect($('[data-tab-panel="heart"]').classList.contains('tab-panel--at-once')).toBe(false);
            expect(document.activeElement.id).toBe('main');

            switchToTab('restoration');
            expect(tome().classList.contains('tab-panel--at-once')).toBe(false);
            expect(isDark()).toBe(false);
            expect(heading().textContent).toBe('The Shadow Quarter'); // the press picked nothing
            expect(document.activeElement).toBe(mapRoom('4'));
        });

        test('the place is kept: Back shows the wing that was picked', async () => {
            click(wingRow('6'));
            arrive();
            await enter();
            switchToTab('restoration');
            expect(heading().textContent).toBe('Heart of the Library');
        });

        test('a page that loads on the section takes no focus', () => {
            document.activeElement.blur();
            mountOn('phone'); // the section is open already
            expect(shown()).toEqual(['The library', 6]);
            expect(document.activeElement).toBe(document.body);
        });
    });

    test('destroy() stops everything', () => {
        mountOn('phone');
        goTo('restoration');
        section.destroy();
        const row = wingRow('2');
        click(row);
        click(whole());
        stateAdapter.addDustyBlueprints(5);
        media[ZOOM].dispatchEvent(new Event('change'));
        expect(heading().textContent).toBe('The library');
        expect(frame().querySelector('svg')).toBeNull();
        expect($('[data-restoration="blueprints"]').textContent).toBe('📜 25 Dusty Blueprints');
    });
});
