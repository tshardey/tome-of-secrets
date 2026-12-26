/**
 * @jest-environment jsdom
 *
 * Tests for ExternalCurriculumController: add curriculum/category/prompts,
 * batch prompt entry, link book, mark complete, delete, render.
 */
import { ExternalCurriculumController, curriculumCollapseKey, deleteDialog } from '../assets/js/controllers/ExternalCurriculumController.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';

const mockBookSelectorInstance = {
    render: jest.fn(),
    setSelectedBookId: jest.fn(),
    getSelectedBookId: jest.fn(() => null),
    hasFocus: jest.fn(() => false),
    focus: jest.fn(),
    destroy: jest.fn()
};

jest.mock('../assets/js/utils/bookSelector.js', () => ({
    createBookSelector: jest.fn(() => mockBookSelectorInstance)
}));

function createCurriculumFormHTML() {
    return `
        <form id="character-sheet">
            <input type="text" id="external-curriculum-name" placeholder="Curriculum name" />
            <button type="button" id="external-curriculum-add-btn">Add Curriculum</button>
            <h2 id="external-curriculum-list-title">Your Curriculums</h2>
            <div id="external-curriculum-list" class="curriculum-list"></div>
        </form>
    `;
}

const dialogs = () => document.querySelectorAll('.tos-confirm-dialog');
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Answers the open delete dialog with one of its buttons, then lets the delete finish. */
async function answerDialog(button) {
    await flush();
    expect(dialogs()).toHaveLength(1);
    document.querySelector(`.tos-confirm-${button}`).click();
    await flush();
    expect(dialogs()).toHaveLength(0);
}

describe('ExternalCurriculumController', () => {
    let stateAdapter;
    let form;
    let dependencies;

    beforeEach(() => {
        document.body.innerHTML = createCurriculumFormHTML();
        form = document.getElementById('character-sheet');
        stateAdapter = {
            getExternalCurriculum: jest.fn(() => ({})),
            addCurriculum: jest.fn((name) => ({
                id: 'curriculum-1',
                name: name || '',
                categories: {}
            })),
            addCategory: jest.fn((curriculumId, name) => ({
                id: 'category-1',
                name: name || '',
                prompts: {}
            })),
            addPrompts: jest.fn((curriculumId, categoryId, texts) =>
                (texts || []).map((text, i) => ({
                    id: `prompt-${i}`,
                    text,
                    bookId: null,
                    completedAt: null
                }))
            ),
            updateCurriculum: jest.fn((id, updates) => ({ id, name: updates?.name ?? '', categories: {} })),
            updateCategory: jest.fn((curriculumId, categoryId, updates) => ({
                id: categoryId,
                name: updates?.name ?? '',
                prompts: {}
            })),
            deleteCurriculum: jest.fn(() => true),
            deleteCategory: jest.fn(() => true),
            deletePrompt: jest.fn(() => true),
            linkBookToPrompt: jest.fn(() => ({})),
            markPromptComplete: jest.fn(() => ({})),
            on: jest.fn()
        };

        dependencies = {
            saveState: jest.fn()
        };
        mockBookSelectorInstance.render.mockClear();
        mockBookSelectorInstance.setSelectedBookId.mockClear();
        mockBookSelectorInstance.getSelectedBookId.mockReturnValue(null);
        mockBookSelectorInstance.destroy.mockClear();
    });

    afterEach(() => {
        document.body.innerHTML = '';
        jest.clearAllMocks();
    });

    describe('initialize', () => {
        it('renders curriculums and binds add curriculum button', () => {
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            expect(stateAdapter.getExternalCurriculum).toHaveBeenCalled();
            expect(document.getElementById('external-curriculum-list')).toBeTruthy();
        });

        it('subscribes to EXTERNAL_CURRICULUM_CHANGED and BOOKS_CHANGED', () => {
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            expect(stateAdapter.on).toHaveBeenCalledWith('externalCurriculumChanged', expect.any(Function));
            expect(stateAdapter.on).toHaveBeenCalledWith('booksChanged', expect.any(Function));
        });
    });

    describe('handleAddCurriculum', () => {
        it('adds curriculum when name is non-empty', () => {
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            document.getElementById('external-curriculum-name').value = 'Book Club 2025';
            document.getElementById('external-curriculum-add-btn').click();

            expect(stateAdapter.addCurriculum).toHaveBeenCalledWith('Book Club 2025', 'prompt');
            expect(dependencies.saveState).toHaveBeenCalledWith(form);
        });

        it('does not add curriculum when name is empty', () => {
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            document.getElementById('external-curriculum-name').value = '   ';
            document.getElementById('external-curriculum-add-btn').click();

            expect(stateAdapter.addCurriculum).not.toHaveBeenCalled();
        });

        it('clears name input after adding', () => {
            stateAdapter.getExternalCurriculum = jest.fn(() => ({
                'curriculum-1': { id: 'curriculum-1', name: 'Book Club', type: 'prompt', categories: {} }
            }));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            document.getElementById('external-curriculum-name').value = 'New Curriculum';
            document.getElementById('external-curriculum-add-btn').click();

            expect(document.getElementById('external-curriculum-name').value).toBe('');
        });
    });

    describe('handleAddCategory', () => {
        it('adds category when input has value', () => {
            stateAdapter.getExternalCurriculum = jest.fn(() => ({
                'curriculum-1': {
                    id: 'curriculum-1',
                    name: 'Curr',
                    categories: {}
                }
            }));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            const addCategoryInput = form.querySelector('.curriculum-add-category-input');
            const addCategoryBtn = form.querySelector('.curriculum-add-category-btn');
            expect(addCategoryInput).toBeTruthy();
            expect(addCategoryBtn).toBeTruthy();
            addCategoryInput.value = 'Fiction';
            addCategoryBtn.click();

            expect(stateAdapter.addCategory).toHaveBeenCalledWith('curriculum-1', 'Fiction');
            expect(dependencies.saveState).toHaveBeenCalledWith(form);
        });
    });

    describe('handleAddPrompts', () => {
        it('adds prompts from textarea (one per line) when Add Prompts clicked', () => {
            stateAdapter.getExternalCurriculum = jest.fn(() => ({
                'curriculum-1': {
                    id: 'curriculum-1',
                    name: 'Curr',
                    type: 'prompt',
                    categories: {
                        'category-1': {
                            id: 'category-1',
                            name: 'Cat',
                            prompts: {}
                        }
                    }
                }
            }));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            const textarea = form.querySelector('.curriculum-add-prompts-textarea');
            const addPromptsBtn = form.querySelector('.curriculum-add-prompts-btn');
            expect(textarea).toBeTruthy();
            expect(addPromptsBtn).toBeTruthy();
            textarea.value = 'Prompt one\nPrompt two\n  \nPrompt three  ';
            addPromptsBtn.click();

            expect(stateAdapter.addPrompts).toHaveBeenCalledWith(
                'curriculum-1',
                'category-1',
                ['Prompt one', 'Prompt two', 'Prompt three']
            );
            expect(dependencies.saveState).toHaveBeenCalledWith(form);
        });
    });

    describe('handleMarkPromptComplete', () => {
        it('calls markPromptComplete and saveState', () => {
            stateAdapter.getExternalCurriculum = jest.fn(() => ({
                'curriculum-1': {
                    id: 'curriculum-1',
                    name: 'Curr',
                    type: 'prompt',
                    categories: {
                        'category-1': {
                            id: 'category-1',
                            name: 'Cat',
                            prompts: {
                                'prompt-1': {
                                    id: 'prompt-1',
                                    text: 'Read a book',
                                    bookId: null,
                                    completedAt: null
                                }
                            }
                        }
                    }
                }
            }));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            const completeBtn = form.querySelector('.curriculum-prompt-complete-btn[data-prompt-id="prompt-1"]');
            expect(completeBtn).toBeTruthy();
            completeBtn.click();

            expect(stateAdapter.markPromptComplete).toHaveBeenCalledWith('prompt-1');
            expect(dependencies.saveState).toHaveBeenCalledWith(form);
        });
    });

    describe('handleDeleteCurriculum', () => {
        it('calls deleteCurriculum and re-renders, once confirmed', async () => {
            stateAdapter.getExternalCurriculum = jest.fn(() => ({
                'curriculum-1': { id: 'curriculum-1', name: 'To Delete', categories: {} }
            }));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            const deleteBtn = form.querySelector('.curriculum-delete-curriculum-btn[data-curriculum-id="curriculum-1"]');
            expect(deleteBtn).toBeTruthy();
            deleteBtn.click();
            expect(stateAdapter.deleteCurriculum).not.toHaveBeenCalled();
            await answerDialog('confirm');

            expect(stateAdapter.deleteCurriculum).toHaveBeenCalledWith('curriculum-1');
            expect(dependencies.saveState).toHaveBeenCalledWith(form);
        });
    });

    describe('handleDeleteCategory', () => {
        it('calls deleteCategory when Delete category clicked and confirmed', async () => {
            stateAdapter.getExternalCurriculum = jest.fn(() => ({
                'curriculum-1': {
                    id: 'curriculum-1',
                    name: 'Curr',
                    type: 'prompt',
                    categories: {
                        'category-1': { id: 'category-1', name: 'Cat', prompts: {} }
                    }
                }
            }));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            const deleteCatBtn = form.querySelector('.curriculum-delete-category-btn[data-category-id="category-1"]');
            expect(deleteCatBtn).toBeTruthy();
            deleteCatBtn.click();
            expect(stateAdapter.deleteCategory).not.toHaveBeenCalled();
            await answerDialog('confirm');

            expect(stateAdapter.deleteCategory).toHaveBeenCalledWith('curriculum-1', 'category-1');
            expect(dependencies.saveState).toHaveBeenCalledWith(form);
        });
    });

    describe('handleDeletePrompt', () => {
        it('calls deletePrompt when Delete prompt clicked', () => {
            stateAdapter.getExternalCurriculum = jest.fn(() => ({
                'curriculum-1': {
                    id: 'curriculum-1',
                    name: 'Curr',
                    categories: {
                        'category-1': {
                            id: 'category-1',
                            name: 'Cat',
                            prompts: {
                                'prompt-1': {
                                    id: 'prompt-1',
                                    text: 'Read something',
                                    bookId: null,
                                    completedAt: null
                                }
                            }
                        }
                    }
                }
            }));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            const deletePromptBtn = form.querySelector('.curriculum-delete-prompt-btn[data-prompt-id="prompt-1"]');
            expect(deletePromptBtn).toBeTruthy();
            deletePromptBtn.click();

            expect(stateAdapter.deletePrompt).toHaveBeenCalledWith('prompt-1');
            expect(dependencies.saveState).toHaveBeenCalledWith(form);
        });
    });

    describe('renderCurriculums', () => {
        it('shows empty message when no curriculums', () => {
            stateAdapter.getExternalCurriculum = jest.fn(() => ({}));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            const list = document.getElementById('external-curriculum-list');
            expect(list.innerHTML).toContain('No curriculums yet');
        });

        it('renders curriculum cards with editable name and Add Category', () => {
            stateAdapter.getExternalCurriculum = jest.fn(() => ({
                'curriculum-1': {
                    id: 'curriculum-1',
                    name: 'My List',
                    type: 'prompt',
                    categories: {}
                }
            }));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            const list = document.getElementById('external-curriculum-list');
            expect(list.innerHTML).toContain('My List');
            expect(list.querySelector('.curriculum-name-input-inline[data-curriculum-id="curriculum-1"]')).toBeTruthy();
            expect(list.querySelector('.curriculum-type-pill')).toBeTruthy();
            expect(list.querySelector('.curriculum-add-category-btn[data-curriculum-id="curriculum-1"]')).toBeTruthy();
            expect(list.querySelector('.curriculum-delete-curriculum-btn[data-curriculum-id="curriculum-1"]')).toBeTruthy();
        });

        it('renders categories and prompts with completed badge when completedAt set', () => {
            stateAdapter.getExternalCurriculum = jest.fn(() => ({
                'curriculum-1': {
                    id: 'curriculum-1',
                    name: 'Curr',
                    categories: {
                        'category-1': {
                            id: 'category-1',
                            name: 'Fiction',
                            prompts: {
                                'prompt-1': {
                                    id: 'prompt-1',
                                    text: 'Read a novel',
                                    bookId: null,
                                    completedAt: '2025-01-15T12:00:00.000Z'
                                }
                            }
                        }
                    }
                }
            }));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            const list = document.getElementById('external-curriculum-list');
            expect(list.innerHTML).toContain('Fiction');
            expect(list.innerHTML).toContain('Read a novel');
            expect(list.querySelector('.curriculum-prompt-completed')).toBeTruthy();
            expect(list.querySelector('.curriculum-prompt-completed-badge')).toBeTruthy();
            expect(list.querySelector('.curriculum-prompt-complete-btn')).toBeFalsy();
        });

        it('creates book selector for each prompt', () => {
            const { createBookSelector } = require('../assets/js/utils/bookSelector.js');
            createBookSelector.mockClear();
            stateAdapter.getExternalCurriculum = jest.fn(() => ({
                'curriculum-1': {
                    id: 'curriculum-1',
                    name: 'Curr',
                    categories: {
                        'category-1': {
                            id: 'category-1',
                            name: 'Cat',
                            prompts: {
                                'prompt-1': {
                                    id: 'prompt-1',
                                    text: 'Prompt',
                                    bookId: null,
                                    completedAt: null
                                }
                            }
                        }
                    }
                }
            }));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            expect(createBookSelector).toHaveBeenCalledWith(
                expect.any(HTMLElement),
                stateAdapter,
                expect.objectContaining({
                    placeholder: 'Link Book',
                    appendTo: 'body',
                    onSelect: expect.any(Function)
                })
            );
        });
    });

    describe('collapsed state persistence (#197)', () => {
        const readCollapsed = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.COLLAPSED_PANELS) || '{}');
        const card = (id) => form.querySelector(`.curriculum-card[data-curriculum-id="${id}"]`);
        const toggleOf = (id) => card(id).querySelector('.curriculum-collapse-toggle');
        const bodyOf = (id) => card(id).querySelector('.curriculum-card-body');

        const expectCollapsed = (id) => {
            expect(card(id).classList.contains('collapsed')).toBe(true);
            expect(bodyOf(id).style.display).toBe('none');
            expect(toggleOf(id).textContent).toBe('+');
            expect(toggleOf(id).getAttribute('aria-expanded')).toBe('false');
        };
        const expectExpanded = (id) => {
            expect(card(id).classList.contains('collapsed')).toBe(false);
            expect(bodyOf(id).style.display).toBe('');
            expect(toggleOf(id).textContent).toBe('−');
            expect(toggleOf(id).getAttribute('aria-expanded')).toBe('true');
        };

        let curriculums;
        beforeEach(() => {
            localStorage.clear();
            curriculums = {
                'curriculum-1': { id: 'curriculum-1', name: 'Prompts', type: 'prompt', categories: {} },
                'curriculum-2': { id: 'curriculum-2', name: 'Club', type: 'book-club', categories: {} },
                'curriculum-3': { id: 'curriculum-3', name: 'Bingo', type: 'bingo', categories: {} }
            };
            stateAdapter.getExternalCurriculum = jest.fn(() => curriculums);
        });

        afterEach(() => localStorage.clear());

        it('points aria-controls at the card body', () => {
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();
            const controlsId = toggleOf('curriculum-1').getAttribute('aria-controls');
            expect(controlsId).toBeTruthy();
            expect(document.getElementById(controlsId)).toBe(bodyOf('curriculum-1'));
        });

        it('keeps a collapsed card collapsed after the list re-renders', () => {
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();
            expectExpanded('curriculum-1');

            toggleOf('curriculum-1').click();
            expectCollapsed('curriculum-1');
            expect(readCollapsed()[curriculumCollapseKey('curriculum-1')]).toBe(true);

            controller.renderCurriculums();
            expectCollapsed('curriculum-1');
        });

        it('restores the collapsed state in a fresh controller (reload)', () => {
            localStorage.setItem(STORAGE_KEYS.COLLAPSED_PANELS, JSON.stringify({ [curriculumCollapseKey('curriculum-1')]: true }));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();
            expectCollapsed('curriculum-1');
        });

        it('expanding again clears the entry and survives a re-render', () => {
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();
            toggleOf('curriculum-1').click();
            toggleOf('curriculum-1').click();
            expectExpanded('curriculum-1');
            expect(readCollapsed()).not.toHaveProperty([curriculumCollapseKey('curriculum-1')]);

            controller.renderCurriculums();
            expectExpanded('curriculum-1');
        });

        it('collapsing one curriculum leaves the others expanded', () => {
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();
            toggleOf('curriculum-1').click();
            controller.renderCurriculums();

            expectCollapsed('curriculum-1');
            expectExpanded('curriculum-2');
            expectExpanded('curriculum-3');
        });

        it.each([
            ['book club', 'curriculum-2'],
            ['bingo', 'curriculum-3']
        ])('persists collapse for the %s card type', (_label, id) => {
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();
            toggleOf(id).click();
            controller.renderCurriculums();
            expectCollapsed(id);
        });

        it('deleting a curriculum removes its entry and keeps the others', async () => {
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();
            toggleOf('curriculum-1').click();
            toggleOf('curriculum-2').click();

            stateAdapter.deleteCurriculum = jest.fn((id) => {
                delete curriculums[id];
                return true;
            });
            form.querySelector('.curriculum-delete-curriculum-btn[data-curriculum-id="curriculum-1"]').click();
            await answerDialog('confirm');

            const stored = readCollapsed();
            expect(stored).not.toHaveProperty([curriculumCollapseKey('curriculum-1')]);
            expect(stored[curriculumCollapseKey('curriculum-2')]).toBe(true);
            expect(card('curriculum-1')).toBeNull();
        });

        it('a stale entry for a curriculum that no longer exists is harmless', () => {
            localStorage.setItem(STORAGE_KEYS.COLLAPSED_PANELS, JSON.stringify({ [curriculumCollapseKey('gone')]: true }));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();
            expectExpanded('curriculum-1');
            expect(form.querySelectorAll('.curriculum-card.collapsed')).toHaveLength(0);
        });

        it('treats a corrupt stored value as nothing collapsed and repairs it on toggle', () => {
            localStorage.setItem(STORAGE_KEYS.COLLAPSED_PANELS, JSON.stringify(['curriculum:curriculum-1']));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();
            expectExpanded('curriculum-1');

            toggleOf('curriculum-1').click();
            expect(readCollapsed()).toEqual({ [curriculumCollapseKey('curriculum-1')]: true });
        });

        it('leaves other COLLAPSED_PANELS entries (sidebar, panels) untouched', async () => {
            const others = { 'shell-sidebar': true, 'temporary-buffs-panel-body': true };
            localStorage.setItem(STORAGE_KEYS.COLLAPSED_PANELS, JSON.stringify(others));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();

            toggleOf('curriculum-1').click();
            expect(readCollapsed()).toEqual({ ...others, [curriculumCollapseKey('curriculum-1')]: true });

            toggleOf('curriculum-1').click();
            expect(readCollapsed()).toEqual(others);

            toggleOf('curriculum-2').click();
            form.querySelector('.curriculum-delete-curriculum-btn[data-curriculum-id="curriculum-2"]').click();
            await answerDialog('confirm');
            expect(readCollapsed()).toEqual(others);
        });
    });

    describe('destroy', () => {
        it('destroys book selectors and removes listeners', () => {
            stateAdapter.getExternalCurriculum = jest.fn(() => ({
                'curriculum-1': {
                    id: 'curriculum-1',
                    name: 'C',
                    type: 'prompt',
                    categories: {
                        'category-1': {
                            id: 'category-1',
                            name: 'Cat',
                            prompts: {
                                'prompt-1': {
                                    id: 'prompt-1',
                                    text: 'P',
                                    bookId: null,
                                    completedAt: null
                                }
                            }
                        }
                    }
                }
            }));
            const controller = new ExternalCurriculumController(stateAdapter, form, dependencies);
            controller.initialize();
            controller.destroy();

            expect(mockBookSelectorInstance.destroy).toHaveBeenCalled();
        });
    });
});

describe('ExternalCurriculumController and the household library (§6.9)', () => {
    const L1 = '00000000-0000-4000-8000-000000000001';

    function promptCurriculum() {
        return {
            'curriculum-1': {
                id: 'curriculum-1',
                name: 'Curr',
                categories: {
                    'category-1': {
                        id: 'category-1',
                        name: 'Cat',
                        prompts: {
                            'prompt-1': { id: 'prompt-1', text: 'Prompt', bookId: null, completedAt: null }
                        }
                    }
                }
            }
        };
    }

    afterEach(() => {
        document.querySelectorAll('.book-selector-dropdown').forEach((el) => el.remove());
        document.body.innerHTML = '';
    });

    it('gives the prompt selector the catalogue, and a shelf pick links the shelf record to the prompt', () => {
        const { createBookSelector } = require('../assets/js/utils/bookSelector.js');
        const actual = jest.requireActual('../assets/js/utils/bookSelector.js');
        createBookSelector.mockClear();
        createBookSelector.mockImplementationOnce((...args) => actual.createBookSelector(...args));

        document.body.innerHTML = createCurriculumFormHTML();
        const form = document.getElementById('character-sheet');
        const books = [];
        const libraryBook = {
            id: L1, title: 'The Salt Road', authors: ['Member A'], coverUrl: null, pageCount: 320,
            seriesName: null, seriesVolume: null, editionLabels: [], tags: []
        };
        const ready = { status: 'ready', userId: 'user-a', householdId: 'h', books: [libraryBook], tagsAvailable: true, fetchedAt: 1 };
        const libraryCatalog = {
            peek: jest.fn(() => ready),
            getCatalog: jest.fn(async () => ready),
            subscribe: jest.fn(() => () => {})
        };
        const stateAdapter = {
            getExternalCurriculum: jest.fn(() => promptCurriculum()),
            linkBookToPrompt: jest.fn(() => ({})),
            getBooks: jest.fn(() => books),
            getBook: jest.fn((id) => books.find((b) => b.id === id) || null),
            addBook: jest.fn((data) => {
                const book = { id: 'record-1', links: { questIds: [], curriculumPromptIds: [] }, ...data };
                books.push(book);
                return book;
            }),
            on: jest.fn()
        };
        const controller = new ExternalCurriculumController(stateAdapter, form, { saveState: jest.fn(), libraryCatalog });
        controller.initialize();

        expect(createBookSelector).toHaveBeenCalledWith(
            expect.any(HTMLElement),
            stateAdapter,
            expect.objectContaining({ libraryCatalog, onlineSearch: expect.any(Function) })
        );

        document.querySelector('[data-prompt-id="prompt-1"] .book-selector-trigger').click();
        document.querySelector(`.book-selector-dropdown [data-library-book-id="${L1}"]`).click();
        expect(stateAdapter.addBook).toHaveBeenCalledWith(expect.objectContaining({ type: 'shelf', libraryBookId: L1 }));
        expect(stateAdapter.linkBookToPrompt).toHaveBeenCalledWith('prompt-1', 'record-1');
        controller.destroy();
    });

    it('gives the book club selector the catalogue too', () => {
        const { createBookSelector } = require('../assets/js/utils/bookSelector.js');
        createBookSelector.mockClear();
        document.body.innerHTML = createCurriculumFormHTML();
        const form = document.getElementById('character-sheet');
        const libraryCatalog = { peek: jest.fn(() => null), getCatalog: jest.fn(), subscribe: jest.fn() };
        const stateAdapter = {
            getExternalCurriculum: jest.fn(() => ({
                'club-1': { id: 'club-1', name: 'Club', type: 'book-club', categories: {}, books: [] }
            })),
            on: jest.fn()
        };
        const controller = new ExternalCurriculumController(stateAdapter, form, { saveState: jest.fn(), libraryCatalog });
        controller.initialize();
        expect(createBookSelector).toHaveBeenCalledWith(
            expect.any(HTMLElement),
            stateAdapter,
            expect.objectContaining({ libraryCatalog, onlineSearch: expect.any(Function) })
        );
    });
});

describe('ExternalCurriculumController keeps focus on the prompt when the list re-renders (#234)', () => {
    let adapter;
    let controller;
    let book;

    beforeEach(() => {
        const { createBookSelector } = require('../assets/js/utils/bookSelector.js');
        const actual = jest.requireActual('../assets/js/utils/bookSelector.js');
        createBookSelector.mockImplementation((...args) => actual.createBookSelector(...args));
        document.body.innerHTML = createCurriculumFormHTML();
        adapter = new StateAdapter(createEmptyCharacterState());
        book = adapter.addBook({ title: 'Glass Orchard', type: 'ebook' });
    });

    afterEach(() => {
        controller.destroy();
        const { createBookSelector } = require('../assets/js/utils/bookSelector.js');
        createBookSelector.mockImplementation(() => mockBookSelectorInstance);
        document.body.innerHTML = '';
    });

    /** A curriculum with two prompts; returns the second one's id. */
    function start(type, dependencies = {}) {
        const curriculum = adapter.addCurriculum('Curr', type);
        const category = adapter.addCategory(curriculum.id, 'Cat');
        const prompts = type === 'book-club' ? [] : adapter.addPrompts(curriculum.id, category.id, ['One', 'Two']);
        controller = new ExternalCurriculumController(adapter, document.getElementById('character-sheet'), { saveState: jest.fn(), ...dependencies });
        controller.initialize();
        return prompts[1]?.id;
    }

    const dropdown = () => document.querySelector('.book-selector-dropdown');
    const row = (promptId) => document.querySelector(`[data-prompt-id="${promptId}"]`);

    /** Open from the keyboard (focus, then the click Enter fires) and activate an element the same way. */
    function press(el) {
        el.focus();
        el.click();
    }

    it.each(['prompt', 'bingo'])('picking a book focuses the same prompt\'s new button, without scrolling (%s)', (type) => {
        const promptId = start(type);
        press(row(promptId).querySelector('.book-selector-trigger'));
        const focusSpy = jest.spyOn(HTMLElement.prototype, 'focus');
        dropdown().querySelector(`[data-book-id="${book.id}"]`).focus();
        focusSpy.mockClear();
        dropdown().querySelector(`[data-book-id="${book.id}"]`).click();
        const calls = focusSpy.mock.calls.map(([options]) => options);
        focusSpy.mockRestore();

        expect(row(promptId).querySelector('.book-selector-selected-title').textContent).toBe('Glass Orchard');
        expect(document.activeElement).toBe(row(promptId).querySelector('.book-selector button'));
        expect(calls.length).toBeGreaterThan(0);
        calls.forEach((options) => expect(options).toEqual({ preventScroll: true }));
    });

    it('adding a new book, which re-renders before the link is made, focuses the same prompt too', () => {
        const promptId = start('prompt');
        press(row(promptId).querySelector('.book-selector-trigger'));
        const input = dropdown().querySelector('.book-selector-search-input');
        input.value = 'Salt Road';
        input.dispatchEvent(new Event('input'));
        press(dropdown().querySelector('[data-action="add-manual"]'));
        press(dropdown().querySelector('[data-book-type="physical"]'));

        expect(row(promptId).querySelector('.book-selector-selected-title').textContent).toBe('Salt Road');
        expect(document.activeElement).toBe(row(promptId).querySelector('.book-selector button'));
    });

    it.each(['own', 'shelf'])('with a library catalogue, picking a book and saving its tags focus Tags & series (%s book)', (kind) => {
        const libraryBook = {
            id: '00000000-0000-4000-8000-000000000001', title: 'The Salt Road', authors: ['Member A'], coverUrl: null,
            pageCount: 320, seriesName: null, seriesVolume: null, editionLabels: [], tags: []
        };
        const ready = { status: 'ready', userId: 'user-a', householdId: 'h', books: [libraryBook], tagsAvailable: true, fetchedAt: 1 };
        const libraryCatalog = {
            peek: () => ready,
            getCatalog: async () => ready,
            subscribe: () => () => {},
            readBookTags: async () => [],
            addTags: async () => {},
            removeTags: async () => {}
        };
        const promptId = start('prompt', { libraryCatalog });
        press(row(promptId).querySelector('.book-selector-trigger'));
        press(dropdown().querySelector(kind === 'own' ? `[data-book-id="${book.id}"]` : `[data-library-book-id="${libraryBook.id}"]`));

        const tagsButton = () => row(promptId).querySelector('.book-selector-tags-btn');
        expect(row(promptId).querySelector('.book-selector-selected-title').textContent)
            .toBe(kind === 'own' ? 'Glass Orchard' : 'The Salt Road');
        expect(tagsButton()).toBeTruthy();
        expect(document.activeElement).toBe(tagsButton());
        expect(tagsButton().getAttribute('aria-expanded')).toBe('false');

        press(tagsButton());
        press(row(promptId).querySelector('.book-selector-tags-save'));
        expect(row(promptId).querySelector('.book-selector-tags-panel')).toBeNull();
        expect(document.activeElement).toBe(tagsButton());
    });

    it('unlinking focuses the same prompt\'s Link Book button', () => {
        const promptId = start('prompt');
        adapter.linkBookToPrompt(promptId, book.id);
        press(row(promptId).querySelector('.book-selector-unlink'));
        expect(document.activeElement).toBe(row(promptId).querySelector('.book-selector-trigger'));
    });

    it('adding a book to a book club focuses the club\'s Link Book button again', () => {
        start('book-club');
        const add = () => document.querySelector('.curriculum-card-body > .book-selector .book-selector-trigger');
        press(add());
        press(dropdown().querySelector(`[data-book-id="${book.id}"]`));
        expect(document.querySelectorAll('.curriculum-book-club-row')).toHaveLength(1);
        expect(add()).toBeTruthy();
        expect(document.activeElement).toBe(add());
    });

    const completeButton = (promptId) => row(promptId).querySelector('.curriculum-prompt-complete-btn');

    it.each(['no book', 'a linked book'])('marking a prompt complete focuses its first book button, without scrolling (%s)', (link) => {
        const promptId = start('prompt');
        if (link === 'a linked book') adapter.linkBookToPrompt(promptId, book.id);
        completeButton(promptId).focus();
        const focusSpy = jest.spyOn(HTMLElement.prototype, 'focus');
        completeButton(promptId).click();
        const calls = focusSpy.mock.calls.map(([options]) => options);
        focusSpy.mockRestore();

        expect(row(promptId).querySelector('.curriculum-prompt-completed-badge')).toBeTruthy();
        const target = row(promptId).querySelector(link === 'no book' ? '.book-selector-trigger' : '.book-selector-unlink');
        expect(target).toBeTruthy();
        expect(document.activeElement).toBe(target);
        expect(calls.length).toBeGreaterThan(0);
        calls.forEach((options) => expect(options).toEqual({ preventScroll: true }));

        // The Enter that marked it complete is still down: its repeats must not press this button too
        const repeat = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
        expect(target.dispatchEvent(repeat)).toBe(false);
    });

    it('marking a prompt complete focuses Tags & series, not Unlink, when there is a library catalogue', () => {
        const libraryCatalog = { peek: () => null, getCatalog: async () => null, subscribe: () => () => {} };
        const promptId = start('prompt', { libraryCatalog });
        adapter.linkBookToPrompt(promptId, book.id);
        press(completeButton(promptId));
        expect(document.activeElement).toBe(row(promptId).querySelector('.book-selector-tags-btn'));
    });

    it('marking a prompt complete does not take focus from elsewhere', () => {
        const promptId = start('prompt');
        const elsewhere = document.getElementById('external-curriculum-name');
        elsewhere.focus();
        completeButton(promptId).click();
        expect(completeButton(promptId)).toBeNull();
        expect(document.activeElement).toBe(elsewhere);
    });

    // Their prompts are completed by finishing the linked book, so there is no button to lose focus from
    it.each(['bingo', 'book-club'])('has no complete button in a %s curriculum', (type) => {
        start(type);
        if (type === 'book-club') {
            press(document.querySelector('.curriculum-card-body > .book-selector .book-selector-trigger'));
            press(dropdown().querySelector(`[data-book-id="${book.id}"]`));
        }
        expect(document.querySelector('[data-prompt-id]')).toBeTruthy();
        expect(document.querySelector('.curriculum-prompt-complete-btn')).toBeNull();
    });

    it('does not take focus back when the player has moved elsewhere', () => {
        const promptId = start('prompt');
        press(row(promptId).querySelector('.book-selector-trigger'));
        const elsewhere = document.getElementById('external-curriculum-name');
        elsewhere.focus();
        adapter.addBook({ title: 'Late arrival', type: 'ebook' });
        expect(dropdown()).toBeNull();
        expect(document.activeElement).toBe(elsewhere);
    });
});

describe('ExternalCurriculumController keeps focus nearby after deletes, adds and Randomize Board (#234)', () => {
    let adapter;
    let controller;

    beforeEach(() => {
        document.body.innerHTML = createCurriculumFormHTML();
        adapter = new StateAdapter(createEmptyCharacterState());
        localStorage.removeItem(STORAGE_KEYS.COLLAPSED_PANELS);
        controller = new ExternalCurriculumController(adapter, document.getElementById('character-sheet'), { saveState: jest.fn() });
        controller.initialize();
    });

    afterEach(() => {
        controller.destroy();
        document.body.innerHTML = '';
    });

    const $ = (selector) => document.querySelector(selector);
    const row = (prompt) => $(`.curriculum-prompt-row[data-prompt-id="${prompt.id}"]`);
    const block = (category) => $(`.curriculum-category-block[data-category-id="${category.id}"]`);
    const card = (curriculum) => $(`.curriculum-card[data-curriculum-id="${curriculum.id}"]`);
    const categoryHeader = (category) => block(category).querySelector('.curriculum-category-header');
    const cardHeader = (curriculum) => card(curriculum).querySelector('.curriculum-card-header');

    /** Activate from the keyboard: focus, then the click Enter fires. */
    function press(el) {
        el.focus();
        el.click();
    }

    /** A finger tap: Chrome focuses the button, then fires a click with pointerType 'touch'. */
    function tap(el) {
        el.focus();
        const click = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
        Object.defineProperty(click, 'pointerType', { value: 'touch' });
        el.dispatchEvent(click);
    }

    /** Runs the action and checks every focus call it made asked not to scroll. */
    function withoutScrolling(action) {
        const focusSpy = jest.spyOn(HTMLElement.prototype, 'focus');
        action();
        const calls = focusSpy.mock.calls.map(([options]) => options);
        focusSpy.mockRestore();
        expect(calls.length).toBeGreaterThan(0);
        calls.forEach((options) => expect(options).toEqual({ preventScroll: true }));
    }

    describe('deleting a prompt', () => {
        const remove = (prompt) => {
            const button = row(prompt).querySelector('.curriculum-delete-prompt-btn');
            button.focus();
            withoutScrolling(() => button.click());
        };

        it.each(['prompt', 'book-club'])('focuses the next row, then the previous one, then the header (%s)', (type) => {
            const curriculum = adapter.addCurriculum('Curr', type);
            const category = adapter.addCategory(curriculum.id, 'Cat');
            const [one, two, three] = adapter.addPrompts(curriculum.id, category.id, ['One', 'Two', 'Three']);

            remove(two);
            expect(document.activeElement).toBe(row(three));
            remove(three);
            expect(document.activeElement).toBe(row(one));
            remove(one);
            // A club doesn't show its category
            expect(document.activeElement).toBe(type === 'prompt' ? categoryHeader(category) : cardHeader(curriculum));
        });

        it('stays in the same category', () => {
            const curriculum = adapter.addCurriculum('Curr', 'prompt');
            const first = adapter.addCategory(curriculum.id, 'First');
            const second = adapter.addCategory(curriculum.id, 'Second');
            const [only] = adapter.addPrompts(curriculum.id, first.id, ['Only']);
            adapter.addPrompts(curriculum.id, second.id, ['Other']);
            remove(only);
            expect(document.activeElement).toBe(categoryHeader(first));
        });

        it('works for a prompt with a linked book', () => {
            const book = adapter.addBook({ title: 'Glass Orchard', type: 'ebook' });
            const curriculum = adapter.addCurriculum('Curr', 'prompt');
            const category = adapter.addCategory(curriculum.id, 'Cat');
            const [one, two] = adapter.addPrompts(curriculum.id, category.id, ['One', 'Two']);
            adapter.linkBookToPrompt(one.id, book.id);
            remove(one);
            expect(document.activeElement).toBe(row(two));
        });
    });

    it('deleting a category focuses the next one\'s header, then the previous one\'s, then the curriculum\'s', async () => {
        const curriculum = adapter.addCurriculum('Curr', 'prompt');
        const [one, two, three] = ['One', 'Two', 'Three'].map((name) => adapter.addCategory(curriculum.id, name));
        const remove = async (category) => {
            press(block(category).querySelector('.curriculum-delete-category-btn'));
            await answerDialog('confirm');
        };

        await remove(two);
        expect(document.activeElement).toBe(categoryHeader(three));
        expect(document.activeElement.getAttribute('aria-label')).toBe('Category: Three');
        await remove(three);
        expect(document.activeElement).toBe(categoryHeader(one));
        await remove(one);
        expect(document.activeElement).toBe(cardHeader(curriculum));
        expect(document.activeElement.getAttribute('aria-label')).toBe('Curriculum: Curr');
    });

    it('deleting a curriculum focuses the next one\'s header, even collapsed, then the previous one\'s, then the section heading', async () => {
        const [one, two, three] = ['prompt', 'bingo', 'book-club'].map((type) => adapter.addCurriculum(type, type));
        press(card(three).querySelector('.curriculum-collapse-toggle'));
        const remove = async (curriculum) => {
            press(card(curriculum).querySelector('.curriculum-delete-curriculum-btn'));
            await answerDialog('confirm');
        };

        await remove(two);
        expect(document.activeElement).toBe(cardHeader(three));
        expect(card(three).classList.contains('collapsed')).toBe(true);
        await remove(three);
        expect(document.activeElement).toBe(cardHeader(one));
        await remove(one);
        expect(document.activeElement).toBe($('#external-curriculum-list-title'));
    });

    describe('adding', () => {
        const CASES = [
            { name: 'a category', type: 'prompt', field: '.curriculum-add-category-input', button: '.curriculum-add-category-btn', added: '.curriculum-category-block' },
            { name: 'prompts to a list', type: 'prompt', field: '.curriculum-add-prompts-textarea', button: '.curriculum-add-prompts-btn', added: '.curriculum-prompt-row' },
            { name: 'prompts to a bingo board', type: 'bingo', field: '.curriculum-bingo-add-textarea', button: '.curriculum-bingo-add-btn', added: '.curriculum-bingo-cell[data-prompt-id]' }
        ];

        /** Two curriculums of the type, the second one filled in; returns a getter for controls in the second. */
        function start({ type, field }) {
            adapter.addCategory(adapter.addCurriculum('Other', type).id, 'Other');
            const curriculum = adapter.addCurriculum('Curr', type);
            if (field.includes('prompts')) adapter.addCategory(curriculum.id, 'Cat');
            const inCard = (selector) => card(curriculum).querySelector(selector);
            if (inCard('.curriculum-add-prompts-toggle-btn')) inCard('.curriculum-add-prompts-toggle-btn').click();
            inCard(field).value = 'New one';
            return inCard;
        }

        it.each(CASES)('$name from the keyboard focuses the same field, empty and visible', (testCase) => {
            const inCard = start(testCase);
            const before = document.querySelectorAll(testCase.added).length;
            inCard(testCase.button).focus();
            withoutScrolling(() => inCard(testCase.button).click());
            expect(document.querySelectorAll(testCase.added)).toHaveLength(before + 1);
            const field = inCard(testCase.field);
            expect(document.activeElement).toBe(field);
            expect(field.value).toBe('');
            expect(field.closest('[style*="display: none"]')).toBeNull();

            // The Enter that added it is still down: it must not type a new line
            const repeat = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
            expect(field.dispatchEvent(repeat)).toBe(false);
        });

        it.each(CASES)('$name by touch focuses the same button, so the on-screen keyboard stays closed', (testCase) => {
            const inCard = start(testCase);
            tap(inCard(testCase.button));
            expect(document.activeElement).toBe(inCard(testCase.button));
        });

        it.each(CASES)('$name by touch while the field still has focus keeps the player typing', (testCase) => {
            const inCard = start(testCase);
            // iOS doesn't move focus to a tapped button
            const button = inCard(testCase.button);
            button.focus = () => {};
            inCard(testCase.field).focus();
            tap(button);
            expect(document.activeElement).toBe(inCard(testCase.field));
        });

        it.each(CASES)('$name leaves focus alone when it is elsewhere', (testCase) => {
            const inCard = start(testCase);
            const elsewhere = $('#external-curriculum-name');
            elsewhere.focus();
            inCard(testCase.button).click();
            expect(document.activeElement).toBe(elsewhere);
        });
    });

    it('Randomize Board keeps focus on its button', () => {
        const curriculum = adapter.addCurriculum('Curr', 'bingo');
        const category = adapter.addCategory(curriculum.id, '');
        adapter.addPrompts(curriculum.id, category.id, ['One', 'Two']);
        const button = () => $('.curriculum-bingo-randomize-btn');
        const old = button();
        old.focus();
        withoutScrolling(() => old.click());
        expect(button()).not.toBe(old);
        expect(document.activeElement).toBe(button());
        const repeat = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
        expect(button().dispatchEvent(repeat)).toBe(false);
    });

    it('deleting a prompt and Randomize Board leave focus alone when it is elsewhere', () => {
        const list = adapter.addCurriculum('List', 'prompt');
        const category = adapter.addCategory(list.id, 'Cat');
        adapter.addPrompts(list.id, category.id, ['One', 'Two']);
        const bingo = adapter.addCurriculum('Bingo', 'bingo');
        adapter.addPrompts(bingo.id, adapter.addCategory(bingo.id, '').id, ['Three']);
        const elsewhere = $('#external-curriculum-name');
        elsewhere.focus();
        for (const button of ['.curriculum-delete-prompt-btn', '.curriculum-bingo-randomize-btn']) {
            $(button).click();
            expect(document.activeElement).toBe(elsewhere);
        }
    });

    describe('leaving a name field', () => {
        const KINDS = ['curriculum', 'category'];

        function start(kind) {
            const curriculum = adapter.addCurriculum('Old', 'prompt');
            const category = adapter.addCategory(curriculum.id, 'Old');
            const header = () => (kind === 'curriculum' ? cardHeader(curriculum) : categoryHeader(category));
            const saved = () => {
                const { name, categories } = adapter.getExternalCurriculum()[curriculum.id];
                return kind === 'curriculum' ? name : categories[category.id].name;
            };
            return { header, field: header().querySelector('input'), saved };
        }

        it.each(KINDS)('saves the %s name without replacing the control the player moved to', (kind) => {
            const { header, field, saved } = start(kind);
            for (const name of ['Old', '  New  ']) {
                field.focus();
                field.value = name;
                field.dispatchEvent(new Event('change', { bubbles: true }));
                const next = header().querySelector('button:last-of-type');
                next.focus();
                expect(document.activeElement).toBe(next);
                expect(next.isConnected).toBe(true);
                expect(saved()).toBe(name.trim());
                expect(field.value).toBe(name.trim());
                expect(header().getAttribute('aria-label')).toBe(`${kind === 'curriculum' ? 'Curriculum' : 'Category'}: ${name.trim()}`);
            }
        });

        it.each(['', '   '])('puts the saved curriculum name back when the field is left blank (%j)', (blank) => {
            const { header, field, saved } = start('curriculum');
            field.focus();
            field.value = blank;
            const next = header().querySelector('button:last-of-type');
            next.focus();
            expect(document.activeElement).toBe(next);
            expect(next.isConnected).toBe(true);
            expect(saved()).toBe('Old');
            expect(field.value).toBe('Old');
            expect(header().getAttribute('aria-label')).toBe('Curriculum: Old');
        });

        it('saves a blank category name', () => {
            const { header, field, saved } = start('category');
            field.focus();
            field.value = '  ';
            field.blur();
            expect(saved()).toBe('');
            expect(field.value).toBe('');
            expect(header().getAttribute('aria-label')).toBe('Category: unnamed');
        });

        it('still re-renders for later changes, even when the save throws', () => {
            start('curriculum');
            const id = $('.curriculum-card').dataset.curriculumId;
            const update = jest.spyOn(adapter, 'updateCurriculum').mockImplementation(() => { throw new Error('save failed'); });
            expect(() => controller.handleCurriculumNameChange(id, 'New')).toThrow('save failed');
            update.mockRestore();
            adapter.addCurriculum('Another', 'prompt');
            expect(document.querySelectorAll('.curriculum-card')).toHaveLength(2);
        });

        it('still re-renders for later changes', () => {
            const { field } = start('curriculum');
            field.focus();
            field.blur();
            adapter.addCurriculum('Another', 'prompt');
            expect(document.querySelectorAll('.curriculum-card')).toHaveLength(2);
        });
    });

    describe('a re-render from elsewhere, such as the library updating a saved book', () => {
        let curriculum;
        let category;
        const rerender = () => adapter.addBook({ title: 'Late arrival', type: 'ebook' });

        beforeEach(() => {
            curriculum = adapter.addCurriculum('Curr', 'prompt');
            category = adapter.addCategory(curriculum.id, 'Cat');
            adapter.addPrompts(curriculum.id, category.id, ['One', 'Two']);
            // The same controls again, so a match by class alone would find the wrong ones
            const other = adapter.addCurriculum('Other', 'prompt');
            adapter.addPrompts(other.id, adapter.addCategory(other.id, 'Other').id, ['Three']);
            const bingo = adapter.addCurriculum('Bingo', 'bingo');
            adapter.addPrompts(bingo.id, adapter.addCategory(bingo.id, '').id, ['Four']);
        });

        it.each([
            '.curriculum-collapse-toggle', '.curriculum-name-input-inline', '.curriculum-delete-curriculum-btn',
            '.curriculum-add-category-input', '.curriculum-add-category-btn', '.curriculum-category-name-input-inline',
            '.curriculum-add-prompts-toggle-btn', '.curriculum-delete-category-btn', '.curriculum-add-prompts-textarea',
            '.curriculum-add-prompts-btn', '.curriculum-prompt-complete-btn', '.curriculum-delete-prompt-btn',
            '.curriculum-bingo-toggle-btn', '.curriculum-bingo-add-textarea', '.curriculum-bingo-add-btn',
            '.curriculum-bingo-randomize-btn', '.book-selector-trigger'
        ])('keeps focus on the same control, without scrolling (%s)', (selector) => {
            document.querySelectorAll('.curriculum-add-prompts-row').forEach((el) => { el.style.display = 'block'; });
            const all = () => [...document.querySelectorAll(selector)];
            all().forEach((_, index) => {
                document.querySelectorAll('.curriculum-add-prompts-row').forEach((el) => { el.style.display = 'block'; });
                const old = all()[index];
                old.focus();
                withoutScrolling(rerender);
                expect(old.isConnected).toBe(false);
                expect(document.activeElement).toBe(all()[index]);
                expect(document.activeElement.closest('[style*="display: none"]')).toBeNull();
            });
        });

        it.each(['.book-selector-tags-btn', '.book-selector-unlink'])('keeps focus on the same control of a linked book (%s)', (selector) => {
            const { createBookSelector } = require('../assets/js/utils/bookSelector.js');
            const actual = jest.requireActual('../assets/js/utils/bookSelector.js');
            createBookSelector.mockImplementation((...args) => actual.createBookSelector(...args));
            const libraryCatalog = { peek: () => null, getCatalog: async () => null, subscribe: () => () => {} };
            controller.dependencies.libraryCatalog = libraryCatalog;
            const book = adapter.addBook({ title: 'Glass Orchard', type: 'ebook' });
            // Two in one bingo board and two in one list
            Object.values(adapter.getExternalCurriculum()).forEach(({ id, type, categories }) => {
                if (type === 'bingo') adapter.addPrompts(id, Object.keys(categories)[0], ['Five']);
            });
            const ids = Object.values(adapter.getExternalCurriculum())
                .flatMap(({ categories }) => Object.values(categories).flatMap(({ prompts }) => Object.keys(prompts)));
            ids.forEach((id) => adapter.linkBookToPrompt(id, book.id));
            const all = () => [...document.querySelectorAll(selector)];
            expect(all()).toHaveLength(ids.length);
            all().forEach((_, index) => {
                const old = all()[index];
                old.focus();
                withoutScrolling(rerender);
                expect(old.isConnected).toBe(false);
                expect(document.activeElement).toBe(all()[index]);
            });
            createBookSelector.mockImplementation(() => mockBookSelectorInstance);
        });

        it('keeps focus on the row or header a delete moved it to', () => {
            const [one, two] = Object.values(adapter.getExternalCurriculum()[curriculum.id].categories[category.id].prompts);
            press(row(one).querySelector('.curriculum-delete-prompt-btn'));
            withoutScrolling(rerender);
            expect(document.activeElement).toBe(row(two));
            press(row(two).querySelector('.curriculum-delete-prompt-btn'));
            withoutScrolling(rerender);
            expect(document.activeElement).toBe(categoryHeader(category));
        });

        it.each(['.curriculum-name-input-inline', '.curriculum-add-category-input', '.curriculum-add-prompts-textarea', '.curriculum-bingo-add-textarea'])(
            'keeps unsaved text and the caret in the field being typed in (%s)', (selector) => {
                document.querySelectorAll('.curriculum-add-prompts-row').forEach((el) => { el.style.display = 'block'; });
                $(selector).focus();
                $(selector).value = 'Half a na';
                $(selector).setSelectionRange(2, 4);
                rerender();
                const { value, selectionStart, selectionEnd } = document.activeElement;
                expect(document.activeElement).toBe($(selector));
                expect([value, selectionStart, selectionEnd]).toEqual(['Half a na', 2, 4]);
            });

        it('does not take focus from elsewhere', () => {
            const elsewhere = $('#external-curriculum-name');
            $('.curriculum-collapse-toggle').focus();
            elsewhere.focus();
            rerender();
            expect(document.activeElement).toBe(elsewhere);
            elsewhere.blur();
            rerender();
            expect(document.activeElement).toBe(document.body);
        });
    });
});

describe('deleteDialog wording (#234)', () => {
    const promptsOf = (...bookIds) => Object.fromEntries(bookIds.map((bookId, i) => [`p${i}`, { id: `p${i}`, text: 'P', bookId }]));
    const curriculum = (type, ...categories) => ({
        id: 'c', name: 'Autumn', type,
        categories: Object.fromEntries(categories.map((prompts, i) => [`cat${i}`, { id: `cat${i}`, name: '', prompts }]))
    });
    const NO_UNDO = "This can't be undone.";

    it.each([
        ['no categories', curriculum('prompt'), 'It is empty.'],
        ['one empty category', curriculum('prompt', {}), 'This also deletes its 1 category.'],
        ['one of each', curriculum('prompt', promptsOf(null)), 'This also deletes its 1 category and 1 prompt.'],
        ['several', curriculum('prompt', promptsOf(null, null), promptsOf(null)), 'This also deletes its 2 categories and 3 prompts.'],
        ['no type, from an old save', curriculum(undefined, promptsOf(null)), 'This also deletes its 1 category and 1 prompt.'],
        ['one linked book', curriculum('prompt', promptsOf('b1', null)), 'This also deletes its 1 category and 2 prompts. The linked book stays in your Library.'],
        ['one book linked twice', curriculum('prompt', promptsOf('b1', 'b1')), 'This also deletes its 1 category and 2 prompts. The linked book stays in your Library.'],
        ['linked books', curriculum('prompt', promptsOf('b1', 'b2')), 'This also deletes its 1 category and 2 prompts. Linked books stay in your Library.'],
        ['an empty club', curriculum('book-club', {}), 'It is empty.'],
        ['a club of one', curriculum('book-club', promptsOf('b1')), 'This also deletes its list of 1 book. The linked book stays in your Library.'],
        ['a club', curriculum('book-club', promptsOf('b1', 'b2')), 'This also deletes its list of 2 books. Linked books stay in your Library.'],
        ['an empty bingo board', curriculum('bingo', {}), 'It is empty.'],
        ['a bingo board of one', curriculum('bingo', promptsOf(null)), 'This also deletes its board of 1 prompt.'],
        ['a bingo board', curriculum('bingo', promptsOf(null, null)), 'This also deletes its board of 2 prompts.']
    ])('curriculum with %s', (_, item, body) => {
        expect(deleteDialog('curriculum', item)).toEqual({
            title: 'Delete curriculum “Autumn”?', body: `${body} ${NO_UNDO}`, confirmLabel: 'Delete curriculum', cancelLabel: 'Cancel'
        });
    });

    it.each([
        ['no prompts', {}, 'It is empty.'],
        ['one prompt', promptsOf(null), 'This also deletes its 1 prompt.'],
        ['prompts and linked books', promptsOf('b1', 'b2', null), 'This also deletes its 3 prompts. Linked books stay in your Library.']
    ])('category with %s', (_, prompts, body) => {
        expect(deleteDialog('category', { id: 'c', name: 'Cosy', prompts })).toEqual({
            title: 'Delete category “Cosy”?', body: `${body} ${NO_UNDO}`, confirmLabel: 'Delete category', cancelLabel: 'Cancel'
        });
    });

    it.each(['', '   ', undefined])('a blank name (%j)', (name) => {
        expect(deleteDialog('category', { name }).title).toBe('Delete this unnamed category?');
        expect(deleteDialog('curriculum', { name }).title).toBe('Delete this unnamed curriculum?');
    });

    it('cuts a very long name, without splitting an emoji', () => {
        expect(deleteDialog('category', { name: '📚'.repeat(80) }).title).toBe(`Delete category “${'📚'.repeat(80)}”?`);
        expect(deleteDialog('category', { name: '📚'.repeat(81) }).title).toBe(`Delete category “${'📚'.repeat(80)}…”?`);
    });
});

describe('ExternalCurriculumController asks before deleting a curriculum or category (#234)', () => {
    let adapter;
    let controller;
    let saveState;

    beforeEach(() => {
        document.body.innerHTML = createCurriculumFormHTML();
        adapter = new StateAdapter(createEmptyCharacterState());
        localStorage.removeItem(STORAGE_KEYS.COLLAPSED_PANELS);
        saveState = jest.fn();
        controller = new ExternalCurriculumController(adapter, document.getElementById('character-sheet'), { saveState });
        controller.initialize();
    });

    afterEach(async () => {
        document.querySelector('.tos-confirm-cancel')?.click();
        await flush();
        controller.destroy();
        document.body.innerHTML = '';
    });

    const dialog = () => document.querySelector('.tos-confirm-dialog');
    const title = () => document.querySelector('.tos-confirm-title').textContent;
    const rerender = () => adapter.addBook({ title: 'Late arrival', type: 'ebook' });

    /** Two curriculums, the first with two categories, and the parts of the one being deleted. */
    function start(kind) {
        const curriculum = adapter.addCurriculum('List', 'prompt');
        const category = adapter.addCategory(curriculum.id, 'Cat');
        adapter.addCategory(curriculum.id, 'Other cat');
        adapter.addPrompts(curriculum.id, category.id, ['One']);
        adapter.addCurriculum('Other list', 'prompt');
        const id = kind === 'curriculum' ? curriculum.id : category.id;
        return {
            curriculum,
            category,
            button: () => document.querySelector(`.curriculum-delete-${kind}-btn[data-${kind}-id="${id}"]`),
            field: () => document.querySelector(`[data-focus-key="${kind}:${id}"] input`),
            exists: () => (kind === 'curriculum'
                ? id in adapter.getExternalCurriculum()
                : id in adapter.getExternalCurriculum()[curriculum.id].categories)
        };
    }

    async function openDialog(button) {
        button.focus();
        button.click();
        await flush();
        expect(dialogs()).toHaveLength(1);
    }

    const CANCELS = {
        button: () => document.querySelector('.tos-confirm-cancel').click(),
        Escape: () => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })),
        backdrop: () => document.querySelector('.tos-confirm-backdrop').click()
    };

    describe.each(['curriculum', 'category'])('%s', (kind) => {
        it.each(Object.keys(CANCELS))('cancelling by %s deletes nothing and goes back to the delete button', async (how) => {
            const { button, exists } = start(kind);
            saveState.mockClear();
            const before = button();
            await openDialog(before);
            const focusSpy = jest.spyOn(HTMLElement.prototype, 'focus');
            CANCELS[how]();
            await flush();
            const calls = focusSpy.mock.calls;
            focusSpy.mockRestore();
            expect(dialogs()).toHaveLength(0);
            expect(exists()).toBe(true);
            expect(saveState).not.toHaveBeenCalled();
            expect(button()).toBe(before);
            expect(document.activeElement).toBe(before);
            calls.forEach(([options]) => expect(options).toEqual({ preventScroll: true }));
            // A key still held from the dialog doesn't press it again
            const repeat = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
            expect(before.dispatchEvent(repeat)).toBe(false);
        });

        it('a re-render while the dialog is open leaves focus in it, and cancel goes to the new delete button', async () => {
            const { button } = start(kind);
            const before = button();
            await openDialog(before);
            const cancel = document.querySelector('.tos-confirm-cancel');
            cancel.focus();
            rerender();
            expect(before.isConnected).toBe(false);
            expect(document.activeElement).toBe(cancel);
            cancel.click();
            await flush();
            expect(document.activeElement).toBe(button());
        });

        it('confirming after a re-render deletes it and focuses the next header', async () => {
            const { button, exists } = start(kind);
            await openDialog(button());
            rerender();
            await answerDialog('confirm');
            expect(exists()).toBe(false);
            expect(document.activeElement.getAttribute('aria-label')).toBe(kind === 'curriculum' ? 'Curriculum: Other list' : 'Category: Other cat');
        });

        it.each(['confirm', 'cancel'])('%s after it was deleted meanwhile deletes nothing else', async (answer) => {
            const { button, curriculum, category } = start(kind);
            await openDialog(button());
            if (kind === 'curriculum') adapter.deleteCurriculum(curriculum.id);
            else adapter.deleteCategory(curriculum.id, category.id);
            const left = JSON.stringify(adapter.getExternalCurriculum());
            saveState.mockClear();
            await answerDialog(answer);
            expect(JSON.stringify(adapter.getExternalCurriculum())).toBe(left);
            expect(saveState).not.toHaveBeenCalled();
            expect(document.activeElement.id).toBe('external-curriculum-list-title');
        });

        it('a second click does not queue a second dialog', async () => {
            const { button, exists } = start(kind);
            button().click();
            button().click();
            await flush();
            button().click();
            await answerDialog('cancel');
            await flush();
            expect(dialogs()).toHaveLength(0);
            expect(exists()).toBe(true);
            // and it can be asked again
            await openDialog(button());
        });

        it('shows a name just edited, as text', async () => {
            const { button, field } = start(kind);
            field().focus();
            field().value = '<img src=x onerror=alert(1)> & "New"';
            await openDialog(button());
            expect(title()).toBe(`Delete ${kind} “<img src=x onerror=alert(1)> & "New"”?`);
            expect(dialog().querySelector('img')).toBeNull();
        });
    });

    it.each(['deleteCurriculum', 'deleteCategory'])('linked books stay in the library (%s)', async (method) => {
        const { curriculum, category, button } = start(method === 'deleteCurriculum' ? 'curriculum' : 'category');
        const book = adapter.addBook({ title: 'Glass Orchard', type: 'ebook' });
        const [prompt] = adapter.addPrompts(curriculum.id, category.id, ['Two']);
        adapter.linkBookToPrompt(prompt.id, book.id);
        await openDialog(button());
        expect(dialog().textContent).toContain('The linked book stays in your Library.');
        await answerDialog('confirm');
        expect(adapter.getBook(book.id)).toMatchObject({ title: 'Glass Orchard' });
    });

    it('a prompt is still deleted straight away', async () => {
        start('category');
        document.querySelector('.curriculum-delete-prompt-btn').click();
        await flush();
        expect(dialogs()).toHaveLength(0);
        expect(document.querySelectorAll('.curriculum-prompt-row')).toHaveLength(0);
    });
});
