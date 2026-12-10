/**
 * @jest-environment jsdom
 *
 * The pure completion core (completionCore.js) shared by both real completion paths and the
 * Finished sheet's preview.
 */
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { STORAGE_KEYS, createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { QuestController } from '../assets/js/controllers/QuestController.js';
import * as data from '../assets/js/character-sheet/data.js';
import {
    computeQuestCompletion,
    findBookQuests,
    planBookPayout,
    readKeeperInputs,
    restorationBlock
} from '../assets/js/services/completionCore.js';
import { createStateView } from '../assets/js/services/stateView.js';
import { MAX_REWARDED_BOOKS_PER_MONTH } from '../assets/js/character-sheet/bookCompletion.js';

const restorationQuest = (cost, projectId = 'restore-card-catalog') => ({
    type: '🔨 Restoration Project',
    prompt: 'Restore',
    restorationData: { projectId, cost }
});

describe('restorationBlock', () => {
    test('matches the refusal numbers', () => {
        expect(restorationBlock(restorationQuest(10), 9)).toEqual({ needed: 1, cost: 10, have: 9 });
    });

    test('enough blueprints gives null', () => {
        expect(restorationBlock(restorationQuest(10), 10)).toBeNull();
    });

    test('not a restoration quest gives null', () => {
        expect(restorationBlock({ type: '♥ Organize the Stacks', restorationData: { projectId: 'restore-card-catalog', cost: 10 } }, 0)).toBeNull();
    });

    test('unknown project or zero cost gives null (completion does not charge them)', () => {
        expect(restorationBlock(restorationQuest(10, 'no-such-project'), 0)).toBeNull();
        expect(restorationBlock(restorationQuest(0), 0)).toBeNull();
    });
});

describe('findBookQuests', () => {
    test("matches markBookComplete's moved set", () => {
        localStorage.clear();
        const adapter = new StateAdapter(createEmptyCharacterState());
        adapter.addActiveQuests([
            { id: 'q-other', type: 'A', prompt: 'other' },
            { id: 'q-first', type: 'A', prompt: 'A' },
            { type: 'C', prompt: 'by bookId only' },
            { id: 'q-second', type: 'B', prompt: 'B' }
        ]);
        const book = adapter.addBook({
            title: 'Multi Book',
            status: 'reading',
            links: { questIds: ['q-first', 'q-second'], curriculumPromptIds: [] }
        });
        adapter.getActiveAssignments()[2].bookId = book.id;

        const predicted = findBookQuests(adapter.getActiveAssignments(), adapter.getBook(book.id));
        expect(predicted.map(q => q.prompt)).toEqual(['A', 'by bookId only', 'B']);

        const { movedQuests } = adapter.markBookComplete(book.id);
        expect(movedQuests.map(q => q.prompt)).toEqual(predicted.map(q => q.prompt));
        expect(adapter.getActiveAssignments().map(q => q.id)).toEqual(['q-other']);
    });
});

describe('planBookPayout', () => {
    test('does not mutate the set', () => {
        const set = new Set(['Other']);
        const result = planBookPayout({ book: { title: 'New' }, level: 1, booksThisMonth: 0, completedBooksSet: set });
        expect(result.isNewBook).toBe(true);
        expect(result.capped).toBe(false);
        expect(result.reward.xp).toBeGreaterThan(0);
        expect([...set]).toEqual(['Other']);
    });

    test('the 11th book is capped and pays nothing', () => {
        const result = planBookPayout({
            book: { title: 'Eleventh' },
            level: 1,
            booksThisMonth: MAX_REWARDED_BOOKS_PER_MONTH,
            completedBooksSet: new Set()
        });
        expect(result).toEqual({ isNewBook: true, reward: null, capped: true });
    });

    test('a title already counted this month is not new', () => {
        const result = planBookPayout({ book: { title: 'Seen' }, level: 1, booksThisMonth: 0, completedBooksSet: new Set(['Seen']) });
        expect(result).toEqual({ isNewBook: false, reward: null, capped: false });
    });
});

describe('readKeeperInputs', () => {
    test('reads the background and school selects', () => {
        document.body.innerHTML = `
            <select id="keeperBackground"><option value="scribe" selected>Scribe</option></select>
            <select id="wizardSchool"><option value="Divination" selected>Divination</option></select>`;
        expect(readKeeperInputs(document)).toEqual({ background: 'scribe', wizardSchool: 'Divination' });
        document.body.innerHTML = '';
        expect(readKeeperInputs(document)).toEqual({ background: '', wizardSchool: '' });
    });
});

describe('computeQuestCompletion equals what handleCompleteQuest stores', () => {
    test('rewards and receipt deep-equal the stored quest', () => {
        localStorage.clear();
        document.body.innerHTML = `
            <form id="character-sheet">
                <input id="level" type="number" value="3" />
                <input id="xp-current" type="number" value="0" />
                <input id="books-completed-month" type="number" value="0" />
                <input id="dustyBlueprints" type="number" />
                <select id="keeperBackground"><option value="" selected></option></select>
                <select id="wizardSchool"><option value="" selected></option></select>
                <input id="wearable-slots" type="number" />
                <input id="non-wearable-slots" type="number" />
                <input id="familiar-slots" type="number" />
            </form>`;
        const form = document.getElementById('character-sheet');
        const state = createEmptyCharacterState();
        state[STORAGE_KEYS.EQUIPPED_ITEMS] = [{ name: 'Scatter Brain Scarab', ...data.allItems['Scatter Brain Scarab'] }];
        state[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = [{
            id: 'q-core',
            type: '♥ Organize the Stacks',
            prompt: 'Fantasy: read a fantasy book',
            book: 'A Legacy Title',
            month: 'January',
            year: '2026',
            rewards: { xp: 0, dollars: 0, items: [] },
            buffs: ['[Item] Scatter Brain Scarab']
        }];
        const adapter = new StateAdapter(state);

        // Predict first, over a view with the quest taken out of the active list (as the real path does)
        const view = createStateView(adapter);
        const quest = view.state[STORAGE_KEYS.ACTIVE_ASSIGNMENTS].shift();
        const predicted = computeQuestCompletion(quest, { stateAdapter: view, background: '', wizardSchool: '' });

        const controller = new QuestController(adapter, form, {
            ui: {
                renderActiveAssignments: jest.fn(),
                renderCompletedQuests: jest.fn(),
                renderLoadout: jest.fn(),
                renderPassiveEquipment: jest.fn(),
                updateQuestBuffsDropdown: jest.fn(),
                renderTemporaryBuffs: jest.fn(),
                getRandomShelfColor: jest.fn(() => '#000000'),
                renderShelfBooks: jest.fn()
            },
            saveState: jest.fn()
        });
        controller.showRewardNotification = jest.fn();
        controller.reRenderTablesIfNeeded = jest.fn();
        controller.initialize(new Set(), jest.fn(), jest.fn(), jest.fn());
        controller.handleCompleteQuest(0);

        const stored = adapter.getCompletedQuests()[0];
        expect(stored.id).toBe('q-core');
        expect(predicted.blocked).toBeNull();
        expect(stored.rewards).toEqual(predicted.completedQuest.rewards);
        expect(stored.receipt).toEqual(predicted.receipt);
        expect(stored.rewards.dollars).toBeGreaterThan(15); // the Scarab's +$5 really applied
        document.body.innerHTML = '';
    });
});

describe('computeQuestCompletion details', () => {
    const makeAdapter = () => {
        localStorage.clear();
        const state = createEmptyCharacterState();
        state[STORAGE_KEYS.BOOKS] = {
            b1: { id: 'b1', title: 'Paged', author: '', pageCount: 320, status: 'reading', tags: [], links: { questIds: [], curriculumPromptIds: [] } }
        };
        return new StateAdapter(state);
    };

    test('leaves the input quest unmutated', () => {
        const adapter = makeAdapter();
        const quest = { id: 'q1', type: '♥ Organize the Stacks', prompt: 'Fantasy', bookId: 'b1', book: 'Paged', rewards: { xp: 0, dollars: 0, items: [] }, buffs: [] };
        const before = JSON.parse(JSON.stringify(quest));
        const { completedQuest } = computeQuestCompletion(quest, { stateAdapter: adapter, background: '', wizardSchool: '' });
        expect(quest).toEqual(before);
        expect(completedQuest.pageCountEffective).toBe(320);
    });

    test("keeps the quest's own dateCompleted (moved path), otherwise stamps now and assigns a period", () => {
        const adapter = makeAdapter();
        const now = new Date('2026-03-15T12:00:00.000Z');
        const base = { type: '♥ Organize the Stacks', prompt: 'Fantasy', book: 'T', rewards: { xp: 0, dollars: 0, items: [] }, buffs: [] };
        const kept = computeQuestCompletion({ ...base, dateCompleted: '2026-01-02T00:00:00.000Z' }, { stateAdapter: adapter, now });
        expect(kept.completedQuest.dateCompleted).toBe('2026-01-02T00:00:00.000Z');
        const stamped = computeQuestCompletion(base, { stateAdapter: adapter, now });
        expect(stamped.completedQuest.dateCompleted).toBe(now.toISOString());
        expect(stamped.completedQuest.month).toBeTruthy();
        expect(stamped.completedQuest.year).toBeTruthy();
        expect(typeof stamped.completedQuest.id).toBe('string');
    });
});

describe('readBookPayoutInputs', () => {
    test('reads level (at least 1) and books this month, with defaults', async () => {
        const { readBookPayoutInputs } = await import('../assets/js/character-sheet/bookCompletionFlow.js');
        document.body.innerHTML = '<input id="level" value="6"><input id="books-completed-month" value="4">';
        expect(readBookPayoutInputs(document)).toEqual({ level: 6, booksThisMonth: 4 });
        document.body.innerHTML = '<input id="level" value="0">';
        expect(readBookPayoutInputs(document)).toEqual({ level: 1, booksThisMonth: 0 });
        document.body.innerHTML = '';
    });
});
