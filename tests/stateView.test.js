/**
 * @jest-environment jsdom
 */
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { STORAGE_KEYS, createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import {
    createStateView,
    isStateViewBlockedMethod,
    STATE_VIEW_BLOCKED_PREFIXES
} from '../assets/js/services/stateView.js';

describe('createStateView', () => {
    let state;
    let adapter;

    beforeEach(() => {
        localStorage.clear();
        state = createEmptyCharacterState();
        state[STORAGE_KEYS.DUSTY_BLUEPRINTS] = 4;
        adapter = new StateAdapter(state);
    });

    test('reads come from the scratch state', () => {
        const view = createStateView(adapter);
        view.state[STORAGE_KEYS.DUSTY_BLUEPRINTS] = 9;
        expect(view.getDustyBlueprints()).toBe(9);
        expect(adapter.getDustyBlueprints()).toBe(4);
        expect(state[STORAGE_KEYS.DUSTY_BLUEPRINTS]).toBe(4);
    });

    test('an explicit scratch state is used as given', () => {
        const scratch = { ...createEmptyCharacterState(), [STORAGE_KEYS.DUSTY_BLUEPRINTS]: 12 };
        const view = createStateView(adapter, { state: scratch });
        expect(view.state).toBe(scratch);
        expect(view.getDustyBlueprints()).toBe(12);
    });

    test('mutating methods throw', () => {
        const view = createStateView(adapter);
        expect(() => view.updateBook('b1', { tags: [] })).toThrow('stateView is read-only: updateBook');
        expect(() => view.addCompletedQuests([{ id: 'q' }])).toThrow('stateView is read-only: addCompletedQuests');
        expect(() => view.spendDustyBlueprints(1)).toThrow('stateView is read-only: spendDustyBlueprints');
        expect(() => view.emit('x', 1)).toThrow('stateView is read-only: emit');
    });

    test('nothing is persisted or emitted', () => {
        const setItem = jest.spyOn(Storage.prototype, 'setItem');
        const emit = jest.spyOn(adapter, 'emit');
        try {
            const view = createStateView(adapter);
            view.getActiveAssignments();
            view.getBooks();
            view.getTemporaryBuffs();
            expect(() => view.addDustyBlueprints(3)).toThrow();
            expect(() => view.markBookComplete('b1')).toThrow();
            expect(setItem).not.toHaveBeenCalled();
            expect(emit).not.toHaveBeenCalled();
            expect(adapter.getDustyBlueprints()).toBe(4);
        } finally {
            setItem.mockRestore();
            emit.mockRestore();
        }
    });

    test('a view cannot buy a decoration', () => {
        const setItem = jest.spyOn(Storage.prototype, 'setItem');
        expect(() => createStateView(adapter).buyDecoration('rug-emerald')).toThrow('stateView is read-only: buyDecoration');
        expect(setItem).not.toHaveBeenCalled();
        setItem.mockRestore();
    });

    test('getBook override wins and chains into getSameBookLinks', () => {
        state[STORAGE_KEYS.BOOKS] = {
            b1: { id: 'b1', title: 'Real', author: 'A', tags: [], links: { questIds: ['q1'], curriculumPromptIds: [] } }
        };
        const view = createStateView(adapter, {
            getBook: (id) => (id === 'b1'
                ? { id: 'b1', title: 'Override', author: 'A', tags: ['celestial'], links: { questIds: ['q1', 'q2'], curriculumPromptIds: [] } }
                : null)
        });
        expect(view.getBook('b1').title).toBe('Override');
        expect(view.getSameBookLinks('b1').links.questIds).toEqual(['q1', 'q2']);
        expect(adapter.getBook('b1').title).toBe('Real');
    });

    test('the blocked list covers every StateAdapter method that persists or emits', () => {
        const writerNames = [];
        const proto = StateAdapter.prototype;
        for (const name of Object.getOwnPropertyNames(proto)) {
            if (name === 'constructor' || typeof proto[name] !== 'function') continue;
            const body = proto[name].toString();
            // Babel turns an imported function's call into (0, _persistence.setStateKey)(...
            const writes = /(?:setStateKey|updateStateKeys|setSaveJSON|safeSetJSON)\)?\(|localStorage\.setItem|this\.emit\(|this\._persist|this\._mutateList\(|this\._replaceList\(/.test(body);
            // (Plain this.state[...] = writes are fine: on a view they land in the scratch state.)
            if (writes) writerNames.push(name);
        }
        expect(writerNames.length).toBeGreaterThan(20);
        // These write only through an imported function: a pattern that misses such calls fails here.
        expect(writerNames).toEqual(expect.arrayContaining(['setSprintBook', 'buyDecoration', 'incrementBuffMonthCounter']));
        const uncovered = writerNames.filter(name => !isStateViewBlockedMethod(name));
        expect(uncovered).toEqual([]);
        // every own method matching the prefixes is blocked on a view
        const view = createStateView(adapter);
        for (const name of Object.getOwnPropertyNames(proto)) {
            if (STATE_VIEW_BLOCKED_PREFIXES.some(p => name.startsWith(p)) && typeof proto[name] === 'function') {
                expect(() => view[name]()).toThrow(`stateView is read-only: ${name}`);
            }
        }
    });
});
