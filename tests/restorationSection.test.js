/**
 * @jest-environment jsdom
 */
import { createRestorationQuest, initializeRestorationSection, RESTORATION_QUEST_TYPE } from '../assets/js/page-renderers/libraryRenderer.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { restorationProjects } from '../assets/js/character-sheet/data.js';
import { toast } from '../assets/js/ui/toast.js';

const $ = (selector) => document.querySelector(selector);
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
const key = (el, name) => el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));

// Wing 6 (Heart of the Library) is always accessible; its cheapest project costs 20.
const HEART = '6';
const PROJECT = 'restore-grand-entrance';

const restorationQuests = () => (stateAdapter.getActiveAssignments() || [])
    .filter((q) => q.type === RESTORATION_QUEST_TYPE);
const wingCard = (id) => $(`.wing-card[data-wing-id="${id}"]`);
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
    test('renders the wing map and the overall progress', () => {
        expect(document.querySelectorAll('.wing-card')).toHaveLength(6);
        expect($('[data-restoration="progress-projects"]').textContent).toMatch(/^0\/\d+$/);
        expect($('.restoration-progress .progress-text').textContent).toMatch(/0\/\d+\s+Projects Complete/);
        // Unlocked wings are keyboard-operable; locked ones are not.
        expect(wingCard(HEART).getAttribute('role')).toBe('button');
        expect(wingCard(HEART).tabIndex).toBe(0);
        expect(wingCard('1').classList.contains('locked')).toBe(true);
        expect(wingCard('1').hasAttribute('role')).toBe(false);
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

    test('clicking a wing opens its detail panel and the close button hides it', () => {
        const panel = $('[data-restoration="detail"]');
        expect(panel.hidden).toBe(true);
        click(wingCard(HEART));
        expect(panel.hidden).toBe(false);
        expect($('#wing-detail-title').textContent).toBe('Heart of the Library');
        expect(document.activeElement).toBe(panel);

        click($('[data-restoration="close"]'));
        expect(panel.hidden).toBe(true);
        expect(document.activeElement).toBe(wingCard(HEART));
    });

    test('a locked wing does not open', () => {
        click(wingCard('1'));
        expect($('[data-restoration="detail"]').hidden).toBe(true);
    });

    test('Enter opens a wing and Escape closes it', () => {
        const panel = $('[data-restoration="detail"]');
        wingCard(HEART).focus();
        key(wingCard(HEART), 'Enter');
        expect(panel.hidden).toBe(false);
        key(panel, 'Escape');
        expect(panel.hidden).toBe(true);
    });

    test('starting an affordable project adds one quest to the passed adapter, saves, then reports', () => {
        click(wingCard(HEART));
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
        click(wingCard(HEART));
        expect(projectCard().textContent).not.toContain('In progress');
        click(startButton());
        expect(startButton()).toBeNull();
        expect(projectCard().textContent).toContain('In progress');
        // Other projects can still be started.
        expect($('.add-to-quest-tracker-btn[data-project-id="repair-front-desk"]')).not.toBeNull();
    });

    test('a started project keeps its in-progress look when blueprints drop below the cost', () => {
        click(wingCard(HEART));
        click(startButton());
        expect(projectCard().className).toBe('project-card in-progress');
        stateAdapter.spendDustyBlueprints(20); // 5 left
        expect(projectCard().className).toBe('project-card in-progress');
        expect(projectCard().querySelector('.in-progress-badge').textContent).toBe('In progress');
    });

    test('a completed project shows Completed, not In progress, even with a leftover quest', () => {
        characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = [PROJECT];
        characterState[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = [createRestorationQuest(PROJECT, HEART)];
        click(wingCard(HEART));
        expect(projectCard().textContent).toContain('Completed');
        expect(projectCard().textContent).not.toContain('In progress');
    });

    test('a stale button for a project started elsewhere adds no second quest', () => {
        const warning = jest.spyOn(toast, 'warning');
        click(wingCard(HEART));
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
        click(wingCard(HEART));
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
            click(wingCard(HEART));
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
            click(wingCard(HEART));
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
        click(wingCard(HEART));
        click(startButton());
        expect(error).toHaveBeenCalledWith(
            'You need 15 more Dusty Blueprints to start this project. (Cost: 20, You have: 5)');
        expect(restorationQuests()).toHaveLength(0);
        expect(saveState).not.toHaveBeenCalled();
        expect(onQuestStarted).not.toHaveBeenCalled();
    });

    test('raising blueprints re-renders the affordable state without re-initializing', () => {
        stateAdapter.spendDustyBlueprints(20); // 5 left
        click(wingCard(HEART));
        expect(projectCard().classList.contains('unaffordable')).toBe(true);

        stateAdapter.addDustyBlueprints(30);
        expect(projectCard().classList.contains('available')).toBe(true);
        // The open panel stays open across the re-render.
        expect($('[data-restoration="detail"]').hidden).toBe(false);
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
        click(wingCard(HEART));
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
        click(wingCard(HEART));
        expect(projectCard().querySelector('.completed-book-info em').textContent).toBe('Piranesi');
    });

    test('a newly completed quest re-renders room progress and the book line', () => {
        characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = [PROJECT];
        stateAdapter.emit('completedRestorationProjectsChanged', [PROJECT]);
        click(wingCard(HEART));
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
        click(wingCard(HEART));
        click(startButton());
        expect(restorationQuests()).toHaveLength(1);
        expect(saveState).toHaveBeenCalledTimes(1);
        expect(onQuestStarted).toHaveBeenCalledTimes(1);
    });

    test('without onQuestStarted it still saves', () => {
        section.destroy();
        onQuestStarted = undefined;
        section = mount();
        click(wingCard(HEART));
        click(startButton());
        expect(restorationQuests()).toHaveLength(1);
        expect(saveState).toHaveBeenCalledTimes(1);
    });
});
