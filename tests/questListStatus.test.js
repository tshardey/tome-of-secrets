/**
 * @jest-environment jsdom
 *
 * GH #177: a quest's `status` matches the list it is in (schema v22).
 * activeAssignments -> 'active', completedQuests -> 'completed', discardedQuests -> 'discarded'
 * (QUEST_LIST_STATUS). Covers the StateAdapter write seam, the QuestController lifecycle
 * (add, complete, discard, restore, book completion), validation, the v22 migration, loadState,
 * and the cloud save parts / applySnapshot round trip.
 */
import {
    STORAGE_KEYS,
    QUEST_LIST_STATUS,
    createEmptyCharacterState,
    stampQuestListStatus
} from '../assets/js/character-sheet/storageKeys.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import {
    SCHEMA_VERSION,
    validateCharacterState,
    resetSchemaWriteGateForTests
} from '../assets/js/character-sheet/dataValidator.js';
import { migrateState, migrateToVersion22 } from '../assets/js/character-sheet/dataMigrator.js';
import { snapshotToParts, partsToSnapshot } from '../assets/js/services/saveParts.js';
import { writeSnapshotLocally as applySnapshot, buildLocalSnapshot } from '../assets/js/services/saveSnapshot.js';
import { getStateKey } from '../assets/js/character-sheet/persistence.js';
import { characterState, loadState, resetStateLoadedForTests } from '../assets/js/character-sheet/state.js';
import { QuestController } from '../assets/js/controllers/QuestController.js';
import { toast } from '../assets/js/ui/toast.js';

const SCHEMA_VERSION_KEY = 'tomeOfSecrets_schemaVersion';
const { ACTIVE_ASSIGNMENTS: ACTIVE, COMPLETED_QUESTS: COMPLETED, DISCARDED_QUESTS: DISCARDED } = STORAGE_KEYS;
const clone = (value) => JSON.parse(JSON.stringify(value));
const statuses = (list) => (list || []).map((q) => q.status);

function quest(id, overrides = {}) {
    return {
        id,
        type: '⭐ Extra Credit',
        prompt: 'Book read outside of quest pool',
        month: 'March',
        year: '2026',
        book: `Book bk-${id}`,
        bookAuthor: '',
        bookId: `bk-${id}`,
        notes: '',
        buffs: [],
        rewards: { xp: 0, dollars: 0, blueprints: 0, items: [], modifiedBy: [] },
        dateAdded: '2026-03-01T00:00:00.000Z',
        ...overrides
    };
}

function libraryBook(id) {
    return {
        id, title: `Book ${id}`, author: '', cover: null, pageCount: 200, status: 'reading',
        dateAdded: '2026-03-01T00:00:00.000Z', dateCompleted: null,
        links: { questIds: [], curriculumPromptIds: [] }
    };
}

/** A pre-v22 save: every quest says 'active', whichever list it is in (the GH #177 shape). */
function buildV21() {
    return {
        ...createEmptyCharacterState(),
        [STORAGE_KEYS.BOOKS]: Object.fromEntries(['a1', 'c1', 'c2', 'd1'].map((id) => [`bk-${id}`, libraryBook(`bk-${id}`)])),
        [ACTIVE]: [quest('a1', { status: 'active' })],
        [COMPLETED]: [
            quest('c1', { status: 'active', dateCompleted: '2026-03-10T00:00:00.000Z' }),
            quest('c2', { dateCompleted: '2026-03-11T00:00:00.000Z' }) // no status at all
        ],
        [DISCARDED]: [quest('d1', { status: 'active' })]
    };
}

function expectStatusesMatchLists(state) {
    expect(statuses(state[ACTIVE]).every((s) => s === 'active')).toBe(true);
    expect(statuses(state[COMPLETED]).every((s) => s === 'completed')).toBe(true);
    expect(statuses(state[DISCARDED]).every((s) => s === 'discarded')).toBe(true);
}

describe('QUEST_LIST_STATUS / stampQuestListStatus', () => {
    it('maps each quest list to the projection vocabulary', () => {
        expect(QUEST_LIST_STATUS).toEqual({
            activeAssignments: 'active',
            completedQuests: 'completed',
            discardedQuests: 'discarded'
        });
    });

    it('stamps in place, reports whether anything changed, and ignores other keys', () => {
        const list = [{ status: 'active' }, { status: 'completed' }, null, 'junk'];
        expect(stampQuestListStatus(COMPLETED, list)).toBe(true);
        expect(list[0].status).toBe('completed');
        expect(list[1].status).toBe('completed');
        expect(list[2]).toBeNull();
        expect(stampQuestListStatus(COMPLETED, list)).toBe(false);

        const other = [{ status: 'active' }];
        expect(stampQuestListStatus(STORAGE_KEYS.INVENTORY_ITEMS, other)).toBe(false);
        expect(stampQuestListStatus('constructor', other)).toBe(false);
        expect(stampQuestListStatus('quests', other)).toBe(false);
        expect(other[0].status).toBe('active');
        expect(stampQuestListStatus(COMPLETED, null)).toBe(false);
    });
});

describe('StateAdapter sets status on every quest list write', () => {
    let adapter;
    beforeEach(() => {
        localStorage.clear();
        adapter = new StateAdapter(createEmptyCharacterState());
    });

    it('addActiveQuests / addCompletedQuests / addDiscardedQuests', () => {
        adapter.addActiveQuests([quest('a')]);
        adapter.addCompletedQuests([quest('c', { status: 'active' })]);
        adapter.addDiscardedQuests(quest('d', { status: 'active' }));
        expect(statuses(adapter.getActiveAssignments())).toEqual(['active']);
        expect(statuses(adapter.getCompletedQuests())).toEqual(['completed']);
        expect(statuses(adapter.getDiscardedQuests())).toEqual(['discarded']);
    });

    it('moveQuest: discarded back to active, and completed back to active', () => {
        adapter.addDiscardedQuests(quest('d'));
        adapter.addCompletedQuests([quest('c')]);
        const restored = adapter.moveQuest(DISCARDED, 0, ACTIVE);
        expect(restored.status).toBe('active');
        const reopened = adapter.moveQuest(COMPLETED, 0, ACTIVE, (q) => ({ ...q }));
        expect(reopened.status).toBe('active');
        expect(statuses(adapter.getActiveAssignments())).toEqual(['active', 'active']);
    });

    it('updateQuest and updateActiveQuest cannot change a quest out of its list status', () => {
        adapter.addCompletedQuests([quest('c')]);
        adapter.updateQuest(COMPLETED, 0, { status: 'active', notes: 'edited' });
        expect(adapter.getCompletedQuests()[0]).toMatchObject({ status: 'completed', notes: 'edited' });
        adapter.updateQuest(COMPLETED, 0, (q) => ({ ...q, status: 'active' }));
        expect(adapter.getCompletedQuests()[0].status).toBe('completed');

        adapter.addActiveQuests([quest('a')]);
        adapter.updateActiveQuest('a', { status: 'completed' });
        expect(adapter.getActiveAssignments()[0].status).toBe('active');
    });

    it('_replaceList stamps a whole replaced quest list', () => {
        adapter._replaceList(DISCARDED, [quest('d', { status: 'active' })]);
        expect(statuses(adapter.getDiscardedQuests())).toEqual(['discarded']);
    });

    it('markBookComplete moves its linked active quests to completed with status completed', () => {
        const state = createEmptyCharacterState();
        state[STORAGE_KEYS.BOOKS] = {
            b1: {
                id: 'b1', title: 'Book One', author: '', cover: null, pageCount: 200, status: 'reading',
                dateAdded: '2026-03-01T00:00:00.000Z', dateCompleted: null,
                links: { questIds: ['a1'], curriculumPromptIds: [] }
            }
        };
        state[ACTIVE] = [quest('a1', { bookId: 'b1', book: 'Book One', status: 'active' })];
        const bookAdapter = new StateAdapter(state);
        const { movedQuests } = bookAdapter.markBookComplete('b1');
        expect(movedQuests).toHaveLength(1);
        expect(movedQuests[0].status).toBe('completed');
        expect(statuses(bookAdapter.getCompletedQuests())).toEqual(['completed']);
        expect(bookAdapter.getActiveAssignments()).toEqual([]);
    });
});

describe('QuestController quest lifecycle stores the list status', () => {
    let adapter;
    let controller;
    let ui;

    beforeEach(() => {
        localStorage.clear();
        document.body.innerHTML = `
            <form id="character-sheet">
                <select id="keeperBackground"><option value="">None</option></select>
                <select id="wizardSchool"><option value="">None</option></select>
                <select id="new-quest-type"><option value="⭐ Extra Credit">⭐ Extra Credit</option></select>
                <button id="add-quest-button"></button>
                <select id="quest-month"><option value="March">March</option></select>
                <select id="quest-year"><option value="2026">2026</option></select>
                <select id="new-quest-status">
                    <option value="active">Active</option>
                    <option value="completed">Completed</option>
                </select>
                <textarea id="new-quest-notes"></textarea>
                <input id="new-quest-book-id" type="hidden" />
                <input id="quest-buffs-select" type="hidden" value="[]" />
            </form>
        `;
        const state = createEmptyCharacterState();
        state[STORAGE_KEYS.BOOKS] = {
            b1: {
                id: 'b1', title: 'Book One', author: 'Author', cover: null, pageCount: 200, status: 'reading',
                dateAdded: '2026-03-01T00:00:00.000Z', dateCompleted: null,
                links: { questIds: [], curriculumPromptIds: [] }
            }
        };
        adapter = new StateAdapter(state);
        ui = {
            renderActiveAssignments: jest.fn(),
            renderCompletedQuests: jest.fn(),
            renderDiscardedQuests: jest.fn(),
            renderLoadout: jest.fn(),
            renderPassiveEquipment: jest.fn(),
            renderActivatedAbilities: jest.fn(),
            updateQuestBuffsDropdown: jest.fn()
        };
        controller = new QuestController(adapter, document.getElementById('character-sheet'), { ui, saveState: jest.fn() });
        controller.initialize(new Set(), jest.fn(), jest.fn(), jest.fn());
        jest.spyOn(toast, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    const button = (className, index) => {
        const el = document.createElement('button');
        el.className = className;
        el.dataset.index = String(index);
        return el;
    };

    const addThroughForm = (status) => {
        document.getElementById('new-quest-status').value = status;
        const book = adapter.getBook('b1');
        controller.handleCreateQuest('⭐ Extra Credit', 'March', '2026', book.title, book.author, '', [], 'b1', book);
    };

    it('adding through the form as active stores status active', () => {
        addThroughForm('active');
        expect(statuses(adapter.getActiveAssignments())).toEqual(['active']);
    });

    it('adding through the form directly as completed stores status completed', () => {
        addThroughForm('completed');
        expect(adapter.getActiveAssignments()).toEqual([]);
        expect(statuses(adapter.getCompletedQuests())).toEqual(['completed']);
    });

    it('completing an active quest stores status completed', () => {
        adapter.addActiveQuests([quest('a1', { book: 'Book One', bookId: 'b1' })], { skipQuestDraftedEffects: true });
        controller.handleClick(button('complete-quest-btn', 0));
        expect(adapter.getActiveAssignments()).toEqual([]);
        expect(adapter.getCompletedQuests()).toHaveLength(1);
        expect(adapter.getCompletedQuests()[0].status).toBe('completed');
    });

    it('a quest that cannot complete (no book) goes back to active with status active', () => {
        adapter.addActiveQuests([quest('a1', { book: '', bookId: null })], { skipQuestDraftedEffects: true });
        controller.handleClick(button('complete-quest-btn', 0));
        expect(statuses(adapter.getActiveAssignments())).toEqual(['active']);
        expect(adapter.getCompletedQuests()).toEqual([]);
    });

    it('discarding stores status discarded and restoring stores status active', () => {
        adapter.addActiveQuests([quest('a1')], { skipQuestDraftedEffects: true });
        controller.handleClick(button('discard-quest-btn', 0));
        expect(statuses(adapter.getDiscardedQuests())).toEqual(['discarded']);

        controller.handleClick(button('restore-quest-btn', 0));
        expect(adapter.getDiscardedQuests()).toEqual([]);
        expect(statuses(adapter.getActiveAssignments())).toEqual(['active']);
    });
});

describe('validation sets status from the list', () => {
    it('corrects legacy completed and discarded quests that say active, and fills a missing status', () => {
        const out = validateCharacterState(buildV21());
        expectStatusesMatchLists(out);
        expect(statuses(out[COMPLETED])).toEqual(['completed', 'completed']);
    });

    it('leaves the rest of each quest as it was', () => {
        const v21 = buildV21();
        const out = validateCharacterState(clone(v21));
        const withoutStatus = ({ status: _s, ...rest }) => rest;
        expect(withoutStatus(out[COMPLETED][0])).toEqual(withoutStatus(validateCharacterState({
            ...createEmptyCharacterState(),
            [COMPLETED]: [{ ...v21[COMPLETED][0], status: 'completed' }]
        })[COMPLETED][0]));
        expect(out[COMPLETED][0].id).toBe('c1');
        expect(out[COMPLETED][0].dateCompleted).toBe('2026-03-10T00:00:00.000Z');
        expect(out[DISCARDED][0].book).toBe('Book bk-d1');
    });

    it('is a fixed point: validating a validated state changes nothing', () => {
        const once = validateCharacterState(buildV21());
        expect(validateCharacterState(clone(once))).toEqual(once);
    });
});

describe('schema v22 migration', () => {
    beforeEach(() => {
        localStorage.clear();
        resetSchemaWriteGateForTests();
    });

    it('is the current schema', () => {
        expect(SCHEMA_VERSION).toBe(23);
    });

    it('migrateState from v21 sets every quest status from its list, without mutating the input', () => {
        const v21 = buildV21();
        const input = clone(v21);
        const out = migrateState(input, { fromVersion: 21 });
        expectStatusesMatchLists(out);
        expect(input).toEqual(v21);
    });

    it('is idempotent and leaves absent quest lists absent (sync migrates incoming parts alone)', () => {
        const once = migrateToVersion22(buildV21());
        expect(migrateToVersion22(clone(once))).toEqual(once);

        const partial = migrateToVersion22({ [COMPLETED]: [quest('c', { status: 'active' })] });
        expect(Object.keys(partial)).toEqual([COMPLETED]);
        expect(partial[COMPLETED][0].status).toBe('completed');
        expect(migrateToVersion22({})).toEqual({});
    });

    it('loadState migrates a stored v21 save, writes the corrected statuses, and a second load changes nothing', async () => {
        const v21 = buildV21();
        localStorage.setItem(SCHEMA_VERSION_KEY, '21');
        Object.entries(v21).forEach(([key, value]) => localStorage.setItem(key, JSON.stringify(value)));

        resetStateLoadedForTests();
        await loadState();
        expectStatusesMatchLists(characterState);
        expect(localStorage.getItem(SCHEMA_VERSION_KEY)).toBe(String(SCHEMA_VERSION));
        const storedCompleted = await getStateKey(COMPLETED, []);
        expect(statuses(storedCompleted)).toEqual(['completed', 'completed']);
        expect(statuses(await getStateKey(DISCARDED, []))).toEqual(['discarded']);

        // A freshly opened tab on the now-v22 save: same answer, nothing to fix.
        const firstLoad = clone({ a: characterState[ACTIVE], c: characterState[COMPLETED], d: characterState[DISCARDED] });
        resetSchemaWriteGateForTests();
        resetStateLoadedForTests();
        await loadState();
        expect({ a: characterState[ACTIVE], c: characterState[COMPLETED], d: characterState[DISCARDED] }).toEqual(firstLoad);

        const snapshot = await buildLocalSnapshot();
        expect(snapshot.version).toBe(SCHEMA_VERSION);
        expectStatusesMatchLists(snapshot.data.characterState);
    });

    it('a v21 cloud snapshot round-trips through save parts and applySnapshot with corrected statuses', async () => {
        const v21 = buildV21();
        const parts = snapshotToParts({ version: 21, data: { formData: {}, characterState: v21, monthlyCompletedBooks: [] } });
        expect(statuses(parts.get(`state.${COMPLETED}`))).toEqual(['active', undefined]);

        const back = partsToSnapshot(new Map(clone([...parts])), 21);
        await applySnapshot(back);
        expect(statuses(await getStateKey(COMPLETED, []))).toEqual(['completed', 'completed']);
        expect(statuses(await getStateKey(DISCARDED, []))).toEqual(['discarded']);
        expect(statuses(await getStateKey(ACTIVE, []))).toEqual(['active']);
    });

    it('a v22 snapshot round-trips through save parts unchanged (nothing for sync to flip)', async () => {
        localStorage.setItem(SCHEMA_VERSION_KEY, '22');
        const v22 = validateCharacterState(buildV21());
        const parts = snapshotToParts({ version: 22, data: { formData: {}, characterState: v22, monthlyCompletedBooks: [] } });
        const back = partsToSnapshot(new Map(clone([...parts])), 22);
        await applySnapshot(back);
        const stored = await getStateKey(COMPLETED, []);
        expect(stored).toEqual(v22[COMPLETED]);
        // Re-encoding the applied value gives the same part value: no churn on the next upload.
        const again = snapshotToParts({ version: 22, data: { formData: {}, characterState: { ...v22, [COMPLETED]: stored }, monthlyCompletedBooks: [] } });
        expect(again.get(`state.${COMPLETED}`)).toEqual(parts.get(`state.${COMPLETED}`));
    });
});
