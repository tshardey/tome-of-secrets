/**
 * @jest-environment jsdom
 */
import {
    createRestorationQuest,
    findRestorationQuest,
    startFailureMessage,
    startRestorationProject
} from '../assets/js/restoration/startProject.js';
import * as libraryRenderer from '../assets/js/page-renderers/libraryRenderer.js';
import { computeQuestCompletion, RESTORATION_QUEST_TYPE } from '../assets/js/services/completionCore.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { restorationProjects, wings } from '../assets/js/character-sheet/data.js';
import { validateCharacterState } from '../assets/js/character-sheet/dataValidator.js';

const DOORS = 'restore-grand-entrance'; // Heart of the Library, costs 20
const DESK = 'repair-front-desk';

let stateAdapter;
const start = (projectId = DOORS) => startRestorationProject({ projectId, stateAdapter });
const setBlueprints = (count) => { characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] = count; };

beforeEach(() => {
    localStorage.clear();
    characterState[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = [];
    characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = [];
    setBlueprints(100);
    stateAdapter = new StateAdapter(characterState);
});

describe('startRestorationProject', () => {
    test('adds the project\'s quest and returns it, without spending blueprints', () => {
        const result = start();
        expect(result).toEqual({ ok: true, quest: stateAdapter.getActiveAssignments()[0] });
        expect(result.quest).toMatchObject({
            type: RESTORATION_QUEST_TYPE,
            restorationData: { projectId: DOORS, wingId: '6', cost: 20 }
        });
        expect(stateAdapter.getDustyBlueprints()).toBe(100);
    });

    test('starting twice makes one quest', () => {
        expect(start().ok).toBe(true);
        expect(start()).toEqual({ ok: false, reason: 'in-progress' });
        expect(stateAdapter.getActiveAssignments()).toHaveLength(1);
        expect(stateAdapter.getDustyBlueprints()).toBe(100);
    });

    test('a started project does not block a different one', () => {
        start(DOORS);
        expect(start(DESK).ok).toBe(true);
        expect(stateAdapter.getActiveAssignments()).toHaveLength(2);
    });

    test('exactly enough blueprints starts the project', () => {
        setBlueprints(20);
        expect(start().ok).toBe(true);
        expect(stateAdapter.getDustyBlueprints()).toBe(20);
    });

    test('too few blueprints says how many are missing, adds no quest and spends none', () => {
        setBlueprints(5);
        expect(start()).toEqual({ ok: false, reason: 'blueprints', missing: 15 });
        expect(stateAdapter.getActiveAssignments()).toHaveLength(0);
        expect(stateAdapter.getDustyBlueprints()).toBe(5);
    });

    test('a finished project cannot be started', () => {
        characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = [DOORS];
        expect(start()).toEqual({ ok: false, reason: 'completed' });
        expect(stateAdapter.getActiveAssignments()).toHaveLength(0);
        expect(stateAdapter.getDustyBlueprints()).toBe(100);
    });

    test('an unknown project cannot be started', () => {
        expect(start('no-such-project')).toEqual({ ok: false, reason: 'unknown' });
        expect(stateAdapter.getActiveAssignments()).toHaveLength(0);
        expect(stateAdapter.getDustyBlueprints()).toBe(100);
    });

    test('being short of blueprints does not hide that a project is finished or in progress', () => {
        start(DOORS);
        characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = [DESK];
        setBlueprints(0);
        expect(start(DOORS)).toEqual({ ok: false, reason: 'in-progress' });
        expect(start(DESK)).toEqual({ ok: false, reason: 'completed' });
    });
});

describe('the quest it writes', () => {
    /** What the quest deck wrote until it stopped offering projects (OtherQuestDeckController, 7e13c41). */
    const written = (month, year) => ({
        id: expect.any(String), status: 'active', type: '🔨 Restoration Project',
        prompt: `${restorationProjects[DOORS].name}: ${restorationProjects[DOORS].completionPrompt}`,
        rewards: { xp: 0, dollars: 0, blueprints: 0, items: [] }, buffs: [],
        dateAdded: '2026-12-30T12:00:00.000Z', book: '', bookAuthor: '', bookId: null,
        restorationData: {
            wingId: '6', wingName: wings['6'].name, projectId: DOORS, projectName: restorationProjects[DOORS].name,
            cost: restorationProjects[DOORS].cost, rewardType: restorationProjects[DOORS].reward.type,
            rewardSuggestedItems: restorationProjects[DOORS].reward.suggestedItems || []
        },
        month, year
    });
    const tracker = (month, year) => {
        document.body.innerHTML = `<select id="quest-month"><option value=""></option><option>January</option><option>March</option></select>
            <select id="quest-year"><option value=""></option><option>2026</option><option>2027</option></select>`;
        document.getElementById('quest-month').value = month;
        document.getElementById('quest-year').value = year;
    };
    beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-30T12:00:00Z') }));
    afterEach(() => {
        jest.useRealTimers();
        document.body.innerHTML = '';
    });

    test.each([['March', '2026'], ['January', '2027']])('has the tracker\'s %s %s, and the day it was added', (month, year) => {
        tracker(month, year);
        start();
        expect(stateAdapter.getActiveAssignments()).toEqual([written(month, year)]);
    });

    test.each([['', ''], ['March', ''], ['', '2026']])('with "%s" and "%s" in the tracker, today\'s month by name', (month, year) => {
        tracker(month, year);
        start();
        expect(stateAdapter.getActiveAssignments()).toEqual([written('December', '2026')]);
    });

    test('without a tracker on the page, today\'s month too', () => {
        start();
        expect(stateAdapter.getActiveAssignments()).toEqual([written('December', '2026')]);
    });
});

test('an older quest saved with a month\'s number: a load gives it the name, and it finishes either way', () => {
    const { month: _month, year: _year, dateAdded: _dateAdded, ...quest } = createRestorationQuest(DOORS, '6');
    const old = { ...quest, id: 'old', month: '12', year: '2026' };
    const [loaded] = validateCharacterState({ [STORAGE_KEYS.ACTIVE_ASSIGNMENTS]: [old] })[STORAGE_KEYS.ACTIVE_ASSIGNMENTS];
    expect([loaded.month, loaded.year, loaded.dateAdded]).toEqual(['December', '2026', null]);
    setBlueprints(100);
    for (const [saved, month] of [[old, '12'], [loaded, 'December']]) {
        const { completedQuest, blocked } = computeQuestCompletion(saved, { stateAdapter, background: '', wizardSchool: '' });
        expect(blocked).toBeNull();
        expect(completedQuest).toMatchObject({ id: 'old', month, year: '2026', restorationData: { projectId: DOORS } });
        expect(completedQuest.dateCompleted).toEqual(expect.any(String));
    }
});

describe('findRestorationQuest', () => {
    test('returns the project\'s quest, or null when there is none', () => {
        const quest = createRestorationQuest(DOORS, '6');
        expect(findRestorationQuest([createRestorationQuest(DESK, '6'), quest], DOORS)).toBe(quest);
        expect(findRestorationQuest([quest], DESK)).toBeNull();
        expect(findRestorationQuest([], DOORS)).toBeNull();
        expect(findRestorationQuest(undefined, DOORS)).toBeNull();
    });

    test('ignores a quest of another type that carries the project id', () => {
        const other = { type: '⭐ Extra Credit', restorationData: { projectId: DOORS } };
        expect(findRestorationQuest([other], DOORS)).toBeNull();
    });
});

describe('startFailureMessage', () => {
    const project = { name: 'Restore the Grand Entrance', cost: 20 };

    test.each([
        [{ reason: 'blueprints', missing: 15 }, 'error',
            'You need 15 more Dusty Blueprints to start this project. (Cost: 20, You have: 5)'],
        [{ reason: 'blueprints', missing: 1 }, 'error',
            'You need 1 more Dusty Blueprint to start this project. (Cost: 20, You have: 19)'],
        [{ reason: 'in-progress' }, 'warning', '"Restore the Grand Entrance" is already in your quest log.'],
        [{ reason: 'completed' }, 'warning', '"Restore the Grand Entrance" is already restored.']
    ])('%o', (result, level, text) => {
        expect(startFailureMessage({ ok: false, ...result }, project)).toEqual({ level, text });
    });

    test('an unknown project has no name to show', () => {
        expect(startFailureMessage({ ok: false, reason: 'unknown' }, undefined))
            .toEqual({ level: 'error', text: 'Failed to create quest. Please try again.' });
    });
});

test('libraryRenderer re-exports the shared quest builder and type', () => {
    expect(libraryRenderer.createRestorationQuest).toBe(createRestorationQuest);
    expect(libraryRenderer.RESTORATION_QUEST_TYPE).toBe(RESTORATION_QUEST_TYPE);
});
