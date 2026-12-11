/**
 * @jest-environment jsdom
 *
 * previewFinish unit behaviour. Its equality with real completion is proven in
 * tests/characterSheet.test.js ("Finished preview equals completion").
 */
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { STORAGE_KEYS, createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { restorationProjects } from '../assets/js/character-sheet/data.js';
import { previewFinish, previewActiveQuestReceipts } from '../assets/js/services/finishPreview.js';
import { restorationBlock } from '../assets/js/services/completionCore.js';

const GENRE = '♥ Organize the Stacks';

function setup({ blueprints = 0, books = {}, active = [], tempBuffs = [] } = {}) {
    localStorage.clear();
    const state = createEmptyCharacterState();
    state[STORAGE_KEYS.DUSTY_BLUEPRINTS] = blueprints;
    state[STORAGE_KEYS.BOOKS] = books;
    state[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = active;
    state[STORAGE_KEYS.TEMPORARY_BUFFS] = tempBuffs;
    return { state, adapter: new StateAdapter(state) };
}

const book = (id, extra = {}) => ({
    id, title: `Book ${id}`, author: '', cover: null, pageCount: null, status: 'reading',
    tags: [], links: { questIds: [], curriculumPromptIds: [] }, ...extra
});

const genre = (id, bookId, extra = {}) => ({
    id, type: GENRE, prompt: 'Fantasy: Read a fantasy book', bookId, book: `Book ${bookId}`,
    rewards: { xp: 0, dollars: 0, items: [] }, buffs: [], ...extra
});

const restoration = (id, bookId, projectId) => {
    const project = restorationProjects[projectId];
    return {
        id, type: '🔨 Restoration Project', prompt: project.name, bookId, book: `Book ${bookId}`,
        rewards: { xp: 0, dollars: 0, items: [] }, buffs: [],
        restorationData: { projectId, wingId: String(project.wingId), cost: project.cost }
    };
};

describe('previewFinish', () => {
    test('never writes', () => {
        const { adapter, state } = setup({
            books: { b1: book('b1', { links: { questIds: ['q1', 'q2'], curriculumPromptIds: [] } }) },
            active: [genre('q1', 'b1'), genre('q2', 'b1')]
        });
        const snapshot = JSON.stringify(state);
        const setItem = jest.spyOn(Storage.prototype, 'setItem');
        const emit = jest.spyOn(adapter, 'emit');
        try {
            const preview = previewFinish(adapter, 'q1', { tags: ['celestial'], buffs: [] }, { completedBooksSet: new Set() });
            expect(preview.canComplete).toBe(true);
            expect(preview.quests).toHaveLength(2);
            expect(setItem).not.toHaveBeenCalled();
            expect(emit).not.toHaveBeenCalled();
            expect(JSON.stringify(state)).toBe(snapshot);
        } finally {
            setItem.mockRestore();
            emit.mockRestore();
        }
    });

    test('a short restoration quest is blocked and canComplete is false', () => {
        const quest = restoration('q1', 'b1', 'restore-card-catalog');
        const { adapter } = setup({ blueprints: 9, books: { b1: book('b1') }, active: [quest] });
        const preview = previewFinish(adapter, 'q1', {}, { completedBooksSet: new Set() });
        const block = restorationBlock(quest, 9);
        expect(preview.canComplete).toBe(false);
        expect(preview.quests[0].blocked).toEqual(block);
        expect(preview.warnings).toEqual([{
            kind: 'restoration',
            text: `You need ${block.needed} more Dusty Blueprints. (Cost: ${block.cost}, You have: ${block.have})`
        }]);
    });

    test('a cascaded short restoration quest gives a cascade-restoration warning', () => {
        const { adapter } = setup({
            blueprints: 0,
            books: { b1: book('b1', { links: { questIds: ['q1', 'q2'], curriculumPromptIds: [] } }) },
            active: [genre('q1', 'b1'), restoration('q2', 'b1', 'restore-card-catalog')]
        });
        const preview = previewFinish(adapter, 'q1', {}, { completedBooksSet: new Set() });
        expect(preview.canComplete).toBe(true);
        // The balance at the cascaded check includes the first quest's blueprints (real order)
        const have = preview.quests[0].rewards.blueprints;
        expect(have).toBeLessThan(25);
        expect(preview.quests[1].blocked).toEqual({ needed: 25 - have, cost: 25, have });
        const warning = preview.warnings.find(w => w.kind === 'cascade-restoration');
        expect(warning.text).toMatch(new RegExp(`^The book will be marked finished, but .+ needs ${25 - have} more blueprints and stays active$`));
        expect(preview.totals.blueprintCost).toBe(0);
    });

    test('last-use warning', () => {
        const { adapter } = setup({
            books: { b1: book('b1') },
            active: [genre('q1', 'b1', { buffs: ['[Buff] Enchanted Focus'] })],
            tempBuffs: [{ name: 'Enchanted Focus', status: 'active', usesLeft: 1, duration: 'one-time' }]
        });
        const preview = previewFinish(adapter, 'q1', {}, { completedBooksSet: new Set() });
        expect(preview.warnings).toContainEqual({ kind: 'last-use', text: 'Uses your last Enchanted Focus' });
    });

    test('type-derived tags are normalised (an audiobook with or without the audio id)', () => {
        const { adapter } = setup({
            books: { b1: book('b1', { type: 'audiobook', tags: ['fantasy'] }) },
            active: [genre('q1', 'b1')]
        });
        const now = new Date('2026-12-10T12:00:00.000Z');
        const inputs = { completedBooksSet: new Set(), now };
        const withDerived = previewFinish(adapter, 'q1', { tags: ['fantasy', 'audio'] }, inputs);
        const without = previewFinish(adapter, 'q1', { tags: ['fantasy'] }, inputs);
        expect(withDerived.quests.map(q => q.rewards)).toEqual(without.quests.map(q => q.rewards));
        expect(withDerived.quests.map(q => q.receipt)).toEqual(without.quests.map(q => q.receipt));
        expect(withDerived.totals).toEqual(without.totals);
    });

    test('unknown quest id: canComplete false', () => {
        const { adapter } = setup({ books: { b1: book('b1') }, active: [genre('q1', 'b1')] });
        const preview = previewFinish(adapter, 'nope', {}, { completedBooksSet: new Set() });
        expect(preview.canComplete).toBe(false);
        expect(preview.missing).toBe(true);
        expect(preview.quests).toEqual([]);
    });

    test('a shelf book marks the household read; an already-finished one does not', () => {
        const shelf = book('b1', { type: 'shelf', libraryBookId: 'lib-1' });
        const { adapter } = setup({ books: { b1: shelf }, active: [genre('q1', 'b1')] });
        expect(previewFinish(adapter, 'q1', {}, { completedBooksSet: new Set() }).marksHouseholdRead).toBe(true);
        const done = setup({ books: { b1: { ...shelf, status: 'completed' } }, active: [genre('q1', 'b1')] });
        expect(previewFinish(done.adapter, 'q1', {}, { completedBooksSet: new Set() }).marksHouseholdRead).toBe(false);
    });
});

describe('previewActiveQuestReceipts (#208)', () => {
    const twoOnOneBook = () => setup({
        books: { b1: book('b1', { links: { questIds: ['q1', 'q2'], curriculumPromptIds: [] } }) },
        active: [genre('q1', 'b1'), genre('q2', 'b1'), genre('q3', 'b2')]
    });

    test('never writes', () => {
        const { adapter, state } = twoOnOneBook();
        const snapshot = JSON.stringify(state);
        const setItem = jest.spyOn(Storage.prototype, 'setItem');
        const emit = jest.spyOn(adapter, 'emit');
        try {
            expect(previewActiveQuestReceipts(adapter)).toHaveLength(3);
            expect(setItem).not.toHaveBeenCalled();
            expect(emit).not.toHaveBeenCalled();
            expect(JSON.stringify(state)).toBe(snapshot);
        } finally {
            setItem.mockRestore();
            emit.mockRestore();
        }
    });

    test("each quest's receipt is the Finished sheet's first line for that quest", () => {
        const { adapter } = twoOnOneBook();
        const receipts = previewActiveQuestReceipts(adapter);
        ['q1', 'q2', 'q3'].forEach((id, i) => {
            const sheet = previewFinish(adapter, id, {}, { completedBooksSet: new Set() });
            expect(sheet.quests[0].questId).toBe(id);
            expect(receipts[i]).toEqual(sheet.quests[0].receipt);
        });
        // Finished from the second-linked quest, it pays the $10 secondary base, not its own $15
        expect(receipts[1].final.dollars).toBe(10);
        expect(receipts[0].final.dollars).toBe(15);
    });

    test('an empty active list gives no receipts', () => {
        const { adapter } = setup();
        expect(previewActiveQuestReceipts(adapter)).toEqual([]);
    });
});
