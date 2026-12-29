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
import { RESTORATION_QUEST_TYPE } from '../assets/js/services/completionCore.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';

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
