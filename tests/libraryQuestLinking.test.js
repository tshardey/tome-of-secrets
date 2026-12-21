/**
 * @jest-environment jsdom
 */

import { LibraryController } from '../assets/js/controllers/LibraryController.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import * as ui from '../assets/js/character-sheet/ui.js';
import * as data from '../assets/js/character-sheet/data.js';
import { STORAGE_KEYS, createEmptyCharacterState } from '../assets/js/character-sheet/storageKeys.js';
import { validateCharacterState } from '../assets/js/character-sheet/dataValidator.js';
import { getQuestLinkRefusal, getBatchQuestLinkRefusal, describeBookForQuestLink } from '../assets/js/utils/questBookLinker.js';

jest.mock('../assets/js/services/BookMetadataService.js', () => ({
    searchBooks: jest.fn(() => Promise.resolve([]))
}));

jest.mock('../assets/js/services/RewardCalculator.js', () => ({
    RewardCalculator: {
        getBaseRewards: jest.fn(() => ({
            toJSON: () => ({ xp: 0, dollars: 0, blueprints: 0, items: [] })
        }))
    }
}));

jest.mock('../assets/js/ui/toast.js', () => ({
    toast: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() }
}));

function createLibraryFormHTML() {
    return `
        <form id="character-sheet">
            <div id="library-cards-ebook"></div>
            <div id="library-cards-other"></div>
            <div id="book-edit-drawer" style="display: none;"></div>
            <div id="book-edit-backdrop"></div>
            <button type="button" id="close-book-edit">Close</button>
            <button type="button" id="cancel-book-edit-btn">Cancel</button>
            <button type="button" id="save-book-edit-btn">Save</button>
            <input type="hidden" id="book-edit-id" />
            <div class="form-row">
                <label for="book-edit-search-query">Look up book:</label>
                <div class="library-search-input-and-results">
                    <div class="library-search-wrap">
                        <input type="text" id="book-edit-search-query" />
                        <button type="button" id="book-edit-search-btn">Look up</button>
                    </div>
                    <div id="book-edit-search-results" style="display:none;"></div>
                </div>
            </div>
            <input type="text" id="book-edit-title" />
            <input type="text" id="book-edit-author" />
            <input type="number" id="book-edit-page-count" />
            <select id="book-edit-status"><option value="reading">Reading</option><option value="completed">Completed</option><option value="other">Other</option></select>
            <input type="hidden" id="book-edit-cover-value" />
            <input type="url" id="book-edit-cover-url" />
            <input type="file" id="book-edit-cover-upload" accept="image/*" />
            <img id="book-edit-cover-preview" style="display: none;" />
            <span id="book-edit-cover-placeholder">No cover</span>
            <div id="book-edit-links-section" style="display: none;"></div>
            <div id="book-edit-links-list"></div>
            <div class="book-edit-links-actions">
                <button type="button" id="book-edit-link-quest-btn">🔗 Link Quest</button>
            </div>
            <div id="book-edit-link-quest-dropdown" style="display:none;"></div>
            <div id="book-edit-tags"></div>
            <select id="book-edit-shelf-category"><option value="general">General</option></select>
            <input type="date" id="book-edit-date-completed" />
        </form>
        <form id="library-add-book-form">
            <div class="form-row">
                <label for="library-book-title">Title:</label>
                <div class="library-search-wrap">
                    <input type="text" id="library-book-title" placeholder="Search or enter title" />
                    <button type="button" id="library-book-search-btn">Look up</button>
                </div>
                <div id="library-book-search-results" style="display: none;"></div>
            </div>
            <div class="form-row">
                <label for="library-book-author">Author:</label>
                <input type="text" id="library-book-author" />
            </div>
            <div class="form-row">
                <label>Cover:</label>
                <div class="library-cover-fields">
                    <div class="library-cover-preview-wrap">
                        <img id="library-add-cover-preview" style="display: none;" />
                        <span id="library-add-cover-placeholder">No cover</span>
                    </div>
                    <div class="library-cover-inputs">
                        <input type="url" id="library-add-cover-url" />
                        <input type="file" id="library-add-cover-upload" accept="image/*" />
                        <input type="hidden" id="library-add-cover-value" />
                    </div>
                </div>
            </div>
            <div class="form-row">
                <label for="library-add-page-count">Page count:</label>
                <input type="number" id="library-add-page-count" min="1" />
            </div>
            <div class="form-row">
                <label>Status:</label>
                <div class="library-status-radios">
                    <label><input type="radio" name="library-add-status" value="reading" checked /> Reading</label>
                    <label><input type="radio" name="library-add-status" value="completed" /> Completed</label>
                    <label><input type="radio" name="library-add-status" value="other" /> Other</label>
                </div>
            </div>
            <button type="submit" id="library-add-book-btn">Add Book</button>
        </form>
    `;
}

const BOOK_1 = {
    id: 'book-1',
    title: 'Test Book',
    author: 'Author A',
    cover: null,
    pageCount: 300,
    status: 'reading',
    dateAdded: '2026-01-01T00:00:00.000Z',
    dateCompleted: null,
    links: { questIds: [], curriculumPromptIds: [] }
};

const QUEST_UNLINKED_1 = {
    id: 'quest-u1',
    type: '📖 Main Quest',
    prompt: 'Read a fantasy book',
    coverUrl: 'http://example.com/cover.jpg',
    bookId: undefined
};

const QUEST_UNLINKED_2 = {
    id: 'quest-u2',
    type: '🎲 Side Quest',
    prompt: 'Read a mystery',
    coverUrl: undefined,
    bookId: undefined
};

const QUEST_LINKED = {
    id: 'quest-linked',
    type: '📖 Main Quest',
    prompt: 'Already linked',
    coverUrl: undefined,
    bookId: 'book-other'
};

describe('Library Quest Linking — Card Popover', () => {
    let stateAdapter;
    let form;
    let dependencies;

    beforeEach(() => {
        document.body.innerHTML = createLibraryFormHTML();
        form = document.getElementById('character-sheet');
        stateAdapter = new StateAdapter(characterState);

        // Mock book methods
        stateAdapter.addBook = jest.fn((d) => ({ id: 'book-new', ...d }));
        stateAdapter.updateBook = jest.fn();
        stateAdapter.getBook = jest.fn((id) => (id === 'book-1' ? { ...BOOK_1 } : null));
        stateAdapter.getBooks = jest.fn(() => [BOOK_1]);
        stateAdapter.getBooksByType = jest.fn((type) => (type === 'ebook' ? [BOOK_1] : []));
        stateAdapter.getBooksByStatus = jest.fn((status) =>
            status === 'reading' ? [BOOK_1] : []
        );
        stateAdapter.markBookComplete = jest.fn((id) => ({ id, status: 'completed' }));

        // Mock quest/assignment methods used by questBookLinker
        stateAdapter.getActiveAssignments = jest.fn(() => [
            { ...QUEST_UNLINKED_1 },
            { ...QUEST_UNLINKED_2 },
            { ...QUEST_LINKED }
        ]);
        stateAdapter.updateActiveQuest = jest.fn();
        stateAdapter.linkQuestToBook = jest.fn();
        stateAdapter.addActiveQuests = jest.fn();
        stateAdapter.saveState = jest.fn();

        dependencies = {
            ui: { ...ui },
            data,
            saveState: jest.fn()
        };
    });

    afterEach(() => {
        document.body.innerHTML = '';
        jest.clearAllMocks();
    });

    function initController() {
        const controller = new LibraryController(stateAdapter, form, dependencies);
        controller.initialize();
        return controller;
    }

    it('renders a Link Quest button on each book card', () => {
        initController();

        const readingHTML = document.getElementById('library-cards-ebook').innerHTML;
        expect(readingHTML).toContain('library-link-quest-btn');
        expect(readingHTML).toContain('data-book-id="book-1"');

        const linkBtns = document.querySelectorAll('.library-link-quest-btn');
        expect(linkBtns.length).toBe(1);
        expect(linkBtns[0].getAttribute('aria-label')).toBe('Link quest');
    });

    it('clicking Link Quest button opens popover', () => {
        initController();

        const linkBtn = document.querySelector('.library-link-quest-btn');
        linkBtn.click();

        const popover = document.querySelector('.library-link-quest-popover');
        expect(popover).not.toBeNull();
        expect(popover.querySelector('.library-link-quest-popover-header').textContent).toContain('Test Book');
    });

    it('popover shows linkable quests (not linked to this book)', () => {
        initController();

        const linkBtn = document.querySelector('.library-link-quest-btn');
        linkBtn.click();

        // All 3 quests should show — none are linked to book-1
        const options = document.querySelectorAll('.link-quest-option');
        expect(options.length).toBe(3);

        // First quest has a cover image
        const firstCover = options[0].querySelector('.link-quest-option-cover');
        expect(firstCover).not.toBeNull();
        expect(firstCover.src).toContain('example.com/cover.jpg');

        // Check prompts
        const prompts = document.querySelectorAll('.link-quest-option-prompt');
        expect(prompts[0].textContent).toBe('Read a fantasy book');
        expect(prompts[1].textContent).toBe('Read a mystery');
        expect(prompts[2].textContent).toBe('Already linked');
    });

    it('popover shows Create Extra Credit button', () => {
        initController();

        const linkBtn = document.querySelector('.library-link-quest-btn');
        linkBtn.click();

        const createBtn = document.querySelector('.link-quest-create-ec-btn');
        expect(createBtn).not.toBeNull();
        expect(createBtn.textContent).toContain('Create Extra Credit Quest');
    });

    it('clicking a quest option links it and closes popover', () => {
        initController();

        const linkBtn = document.querySelector('.library-link-quest-btn');
        linkBtn.click();

        const options = document.querySelectorAll('.link-quest-option');
        options[0].click();

        // Verify linking was called
        expect(stateAdapter.updateActiveQuest).toHaveBeenCalledWith('quest-u1', expect.objectContaining({
            bookId: 'book-1'
        }));
        expect(stateAdapter.linkQuestToBook).toHaveBeenCalledWith('book-1', 'quest-u1');
        expect(dependencies.saveState).toHaveBeenCalled();

        // Popover should be closed
        const popover = document.querySelector('.library-link-quest-popover');
        expect(popover).toBeNull();

        // Toast should have been shown
        const { toast: toastMock } = require('../assets/js/ui/toast.js');
        expect(toastMock.success).toHaveBeenCalled();
    });

    it('clicking Create Extra Credit creates quest and closes popover', () => {
        initController();

        const linkBtn = document.querySelector('.library-link-quest-btn');
        linkBtn.click();

        const createBtn = document.querySelector('.link-quest-create-ec-btn');
        createBtn.click();

        // Verify extra credit was created
        expect(stateAdapter.addActiveQuests).toHaveBeenCalledWith(
            expect.arrayContaining([
                expect.objectContaining({
                    type: '\u2B50 Extra Credit',
                    bookId: 'book-1'
                })
            ])
        );
        expect(stateAdapter.linkQuestToBook).toHaveBeenCalledWith('book-1', expect.any(String));
        expect(dependencies.saveState).toHaveBeenCalled();

        // Popover should be closed
        const popover = document.querySelector('.library-link-quest-popover');
        expect(popover).toBeNull();

        const { toast: toastMock } = require('../assets/js/ui/toast.js');
        expect(toastMock.success).toHaveBeenCalled();
    });

    it('popover shows empty message when no linkable quests', () => {
        // All quests are already linked to book-1
        stateAdapter.getActiveAssignments = jest.fn(() => [
            { id: 'q-already', type: '📖 Main Quest', prompt: 'Linked', bookId: 'book-1' }
        ]);

        initController();

        const linkBtn = document.querySelector('.library-link-quest-btn');
        linkBtn.click();

        const empty = document.querySelector('.link-quest-empty');
        expect(empty).not.toBeNull();
        expect(empty.textContent).toBe('No available quests');

        const options = document.querySelectorAll('.link-quest-option');
        expect(options.length).toBe(0);
    });

    describe('positioning inside the viewport (#193)', () => {
        const realRect = Element.prototype.getBoundingClientRect;
        const realSize = { width: window.innerWidth, height: window.innerHeight };
        const rect = (top, left, width, height) => ({
            top, left, width, height, right: left + width, bottom: top + height, x: left, y: top
        });

        beforeEach(() => {
            window.innerWidth = 390;
            window.innerHeight = 844;
        });

        afterEach(() => {
            Element.prototype.getBoundingClientRect = realRect;
            window.innerWidth = realSize.width;
            window.innerHeight = realSize.height;
        });

        function openWithAnchorAt(anchorRect) {
            Element.prototype.getBoundingClientRect = function () {
                if (this.classList.contains('library-link-quest-btn')) return anchorRect;
                if (this.classList.contains('library-link-quest-popover')) return rect(0, 0, 300, 360);
                return rect(0, 0, 0, 0);
            };
            initController();
            document.querySelector('.library-link-quest-btn').click();
            return document.querySelector('.library-link-quest-popover');
        }

        it('opens above an anchor near the bottom edge, clamped to the gutter, and is visible', () => {
            const popover = openWithAnchorAt(rect(780, 330, 44, 44));
            expect(popover.style.position).toBe('fixed');
            expect(popover.dataset.placement).toBe('above');
            expect(popover.style.top).toBe(`${780 - 4 - 360}px`);
            // right-aligned with the anchor (374 - 300 = 74), inside the 16px gutter
            expect(popover.style.left).toBe('74px');
            expect(popover.style.right).toBe('');
            expect(popover.style.maxHeight).toBe('');
            expect(popover.style.visibility).toBe('');
        });

        it('opens below an anchor with room under it', () => {
            const popover = openWithAnchorAt(rect(100, 10, 44, 44));
            expect(popover.dataset.placement).toBe('below');
            expect(popover.style.top).toBe('148px');
            expect(popover.style.left).toBe('16px');
        });

        it('caps its height when it fits neither above nor below', () => {
            window.innerHeight = 500;
            const popover = openWithAnchorAt(rect(200, 330, 44, 44));
            // below: 500 - 16 - 248 = 236; above: 196 - 16 = 180
            expect(popover.dataset.placement).toBe('below');
            expect(popover.style.maxHeight).toBe('236px');
            expect(popover.style.top).toBe('248px');
        });
    });
});

describe('Book Edit Drawer — Links Section', () => {
    let stateAdapter;
    let form;
    let dependencies;

    const BOOK_WITH_LINKS = {
        id: 'b1',
        title: 'Linked Book',
        author: 'Author B',
        cover: null,
        pageCount: 200,
        status: 'reading',
        dateAdded: '2026-01-01T00:00:00.000Z',
        dateCompleted: null,
        links: { questIds: ['q-linked'], curriculumPromptIds: [] },
        tags: [],
        shelfCategory: 'general'
    };

    const BOOK_NO_LINKS = {
        id: 'b2',
        title: 'Solo Book',
        author: 'Author C',
        cover: null,
        pageCount: 150,
        status: 'reading',
        dateAdded: '2026-01-02T00:00:00.000Z',
        dateCompleted: null,
        links: { questIds: [], curriculumPromptIds: [] },
        tags: [],
        shelfCategory: 'general'
    };

    const QUEST_LINKED_TO_B1 = {
        id: 'q-linked',
        type: '\uD83D\uDCD6 Main Quest',
        prompt: 'Read a linked book',
        coverUrl: undefined,
        bookId: 'b1',
        book: 'Linked Book',
        bookAuthor: 'Author B'
    };

    const QUEST_FREE = {
        id: 'q-free',
        type: '\uD83C\uDFB2 Side Quest',
        prompt: 'Read something new',
        coverUrl: 'http://example.com/cover2.jpg',
        bookId: undefined
    };

    beforeEach(() => {
        document.body.innerHTML = createLibraryFormHTML();
        form = document.getElementById('character-sheet');
        stateAdapter = new StateAdapter(characterState);

        stateAdapter.addBook = jest.fn((d) => ({ id: 'book-new', ...d }));
        stateAdapter.updateBook = jest.fn();
        stateAdapter.getBook = jest.fn((id) => {
            if (id === 'b1') return { ...BOOK_WITH_LINKS, links: { ...BOOK_WITH_LINKS.links, questIds: [...BOOK_WITH_LINKS.links.questIds] } };
            if (id === 'b2') return { ...BOOK_NO_LINKS, links: { ...BOOK_NO_LINKS.links, questIds: [] } };
            return null;
        });
        stateAdapter.getBooks = jest.fn(() => [BOOK_WITH_LINKS, BOOK_NO_LINKS]);
        stateAdapter.getBooksByType = jest.fn((type) => (type === 'ebook' ? [BOOK_WITH_LINKS, BOOK_NO_LINKS] : []));
        stateAdapter.getBooksByStatus = jest.fn((status) =>
            status === 'reading' ? [BOOK_WITH_LINKS, BOOK_NO_LINKS] : []
        );
        stateAdapter.markBookComplete = jest.fn((id) => ({ id, status: 'completed' }));
        stateAdapter.getActiveAssignments = jest.fn(() => [
            { ...QUEST_LINKED_TO_B1 },
            { ...QUEST_FREE }
        ]);
        stateAdapter.updateActiveQuest = jest.fn();
        stateAdapter.linkQuestToBook = jest.fn();
        stateAdapter.unlinkQuestFromBook = jest.fn();
        stateAdapter.addActiveQuests = jest.fn();
        stateAdapter.saveState = jest.fn();
        stateAdapter.getSeriesForBook = jest.fn(() => null);
        stateAdapter.getSeriesList = jest.fn(() => []);

        dependencies = {
            ui: { ...ui },
            data,
            saveState: jest.fn()
        };
    });

    afterEach(() => {
        document.body.innerHTML = '';
        jest.clearAllMocks();
    });

    function initController() {
        const controller = new LibraryController(stateAdapter, form, dependencies);
        controller.initialize();
        return controller;
    }

    it('shows linked quests with unlink button', () => {
        const controller = initController();
        controller.handleEditBook('b1');

        const rows = document.querySelectorAll('.book-edit-linked-quest-row');
        expect(rows.length).toBe(1);

        const text = rows[0].querySelector('.book-edit-linked-quest-text');
        expect(text).not.toBeNull();
        expect(text.textContent).toContain('Read a linked book');

        const unlinkBtn = rows[0].querySelector('.book-edit-unlink-btn');
        expect(unlinkBtn).not.toBeNull();
        expect(unlinkBtn.title).toBe('Unlink quest');
    });

    it('shows empty message when no linked quests', () => {
        const controller = initController();
        controller.handleEditBook('b2');

        const empty = document.querySelector('.book-edit-links-empty');
        expect(empty).not.toBeNull();
        expect(empty.textContent).toBe('No linked quests');

        const rows = document.querySelectorAll('.book-edit-linked-quest-row');
        expect(rows.length).toBe(0);
    });

    it('unlink button removes quest from book', () => {
        const controller = initController();
        controller.handleEditBook('b1');

        // After unlinking, the book should return with no quest links
        const originalGetBook = stateAdapter.getBook;
        stateAdapter.unlinkQuestFromBook.mockImplementation(() => {
            // After unlink is called, getBook returns empty questIds
            stateAdapter.getBook = jest.fn((id) => {
                if (id === 'b1') return { ...BOOK_WITH_LINKS, links: { questIds: [], curriculumPromptIds: [] } };
                return originalGetBook(id);
            });
        });

        const unlinkBtn = document.querySelector('.book-edit-unlink-btn');
        unlinkBtn.click();

        expect(stateAdapter.unlinkQuestFromBook).toHaveBeenCalledWith('b1', 'q-linked');
        expect(stateAdapter.updateActiveQuest).toHaveBeenCalledWith('q-linked', expect.objectContaining({
            bookId: null
        }));
        expect(dependencies.saveState).toHaveBeenCalled();

        const { toast: toastMock } = require('../assets/js/ui/toast.js');
        expect(toastMock.success).toHaveBeenCalledWith('Quest unlinked');

        // After re-render, should show empty message
        const empty = document.querySelector('.book-edit-links-empty');
        expect(empty).not.toBeNull();
    });

    it('Link Quest button opens dropdown with linkable quests and EC option', () => {
        const controller = initController();
        controller.handleEditBook('b1');

        const linkBtn = document.getElementById('book-edit-link-quest-btn');
        linkBtn.click();

        const dropdown = document.getElementById('book-edit-link-quest-dropdown');
        expect(dropdown.style.display).toBe('block');

        const options = dropdown.querySelectorAll('.link-quest-option');
        expect(options.length).toBe(1); // only QUEST_FREE is not linked to b1
        expect(options[0].querySelector('.link-quest-option-prompt').textContent).toBe('Read something new');

        // Also has Create Extra Credit button
        const ecBtn = dropdown.querySelector('.link-quest-create-ec-btn');
        expect(ecBtn).not.toBeNull();
        expect(ecBtn.textContent).toContain('Create Extra Credit Quest');
    });

    it('an already-linked book offers no quest it would refuse, without a multi-quest ability', () => {
        stateAdapter.getLearnedAbilities = jest.fn(() => []);
        const controller = initController();
        controller.handleEditBook('b1');
        document.getElementById('book-edit-link-quest-btn').click();

        const dropdown = document.getElementById('book-edit-link-quest-dropdown');
        expect(dropdown.querySelector('.link-quest-note').textContent).toBe('Linked to: 📖 Main Quest: Read a linked book');
        const option = dropdown.querySelector('.link-quest-option');
        expect(option.disabled).toBe(true);
        expect(option.title).toBe('This book is already linked to a quest.');
        option.click();
        // A forced click (e.g. the disabled attribute removed) still reaches no link
        option.disabled = false;
        option.click();

        expect(stateAdapter.updateActiveQuest).not.toHaveBeenCalled();
        expect(stateAdapter.linkQuestToBook).not.toHaveBeenCalled();
    });

    it('selecting a quest from dropdown links it and refreshes', () => {
        stateAdapter.getLearnedAbilities = jest.fn(() => ['Quick Shot']);
        const controller = initController();
        controller.handleEditBook('b1');

        const linkBtn = document.getElementById('book-edit-link-quest-btn');
        linkBtn.click();

        // After linking, update getBook to return the new quest in links
        stateAdapter.linkQuestToBook.mockImplementation(() => {
            stateAdapter.getBook = jest.fn((id) => {
                if (id === 'b1') return { ...BOOK_WITH_LINKS, links: { questIds: ['q-linked', 'q-free'], curriculumPromptIds: [] } };
                return null;
            });
        });

        const dropdown = document.getElementById('book-edit-link-quest-dropdown');
        const option = dropdown.querySelector('.link-quest-option');
        option.click();

        expect(stateAdapter.updateActiveQuest).toHaveBeenCalledWith('q-free', expect.objectContaining({
            bookId: 'b1'
        }));
        expect(stateAdapter.linkQuestToBook).toHaveBeenCalledWith('b1', 'q-free');
        expect(dependencies.saveState).toHaveBeenCalled();

        const { toast: toastMock } = require('../assets/js/ui/toast.js');
        expect(toastMock.success).toHaveBeenCalled();

        // Links list should now show 2 rows
        const rows = document.querySelectorAll('.book-edit-linked-quest-row');
        expect(rows.length).toBe(2);
    });

    it('Create Extra Credit Quest from dropdown creates quest and refreshes', () => {
        stateAdapter.getLearnedAbilities = jest.fn(() => ['Concussive Blast']);
        const controller = initController();
        controller.handleEditBook('b1');

        // Open the dropdown first
        const linkBtn = document.getElementById('book-edit-link-quest-btn');
        linkBtn.click();

        // After EC creation, update getBook to return the new quest in links
        stateAdapter.linkQuestToBook.mockImplementation((bookId, questId) => {
            if (questId !== 'q-linked') {
                stateAdapter.getBook = jest.fn((id) => {
                    if (id === 'b1') return { ...BOOK_WITH_LINKS, links: { questIds: ['q-linked', questId], curriculumPromptIds: [] } };
                    return null;
                });
            }
        });

        const dropdown = document.getElementById('book-edit-link-quest-dropdown');
        const ecBtn = dropdown.querySelector('.link-quest-create-ec-btn');
        ecBtn.click();

        expect(stateAdapter.addActiveQuests).toHaveBeenCalledWith(
            expect.arrayContaining([
                expect.objectContaining({
                    type: '\u2B50 Extra Credit',
                    bookId: 'b1'
                })
            ])
        );
        expect(dependencies.saveState).toHaveBeenCalled();

        const { toast: toastMock } = require('../assets/js/ui/toast.js');
        expect(toastMock.success).toHaveBeenCalled();
    });

    it('links section is always visible', () => {
        const controller = initController();
        controller.handleEditBook('b2');

        const linksSection = document.getElementById('book-edit-links-section');
        expect(linksSection.style.display).toBe('block');
    });
});

describe('One book, one quest (StateAdapter link guard)', () => {
    let adapter;

    // Links only count toward the quota while their quest still exists (active or completed).
    const liveQuests = (ids) => ids.map((id) => ({ id, type: '⭐ Extra Credit', prompt: '', month: 'March', year: '2026' }));

    beforeEach(() => {
        localStorage.clear();
        const state = createEmptyCharacterState();
        state[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = liveQuests(['q1', 'q2', 'q3', 'q4']);
        adapter = new StateAdapter(state);
    });

    function addBook(questIds = []) {
        return adapter.addBook({ title: 'Guarded Book', links: { questIds, curriculumPromptIds: [] } });
    }

    test('second link refused without a multi-quest ability', () => {
        const book = addBook();
        expect(adapter.linkQuestToBook(book.id, 'q1')).toBe(true);
        expect(adapter.canLinkQuestToBook(book.id, 'q2')).toEqual({ ok: false, reason: 'already-linked' });
        expect(adapter.linkQuestToBook(book.id, 'q2')).toBe(false);
        expect(adapter.getBook(book.id).links.questIds).toEqual(['q1']);
    });

    test('second link allowed with Quick Shot; third refused', () => {
        adapter.addLearnedAbility('Quick Shot');
        const book = addBook();
        expect(adapter.linkQuestToBook(book.id, 'q1')).toBe(true);
        expect(adapter.linkQuestToBook(book.id, 'q2')).toBe(true);
        expect(adapter.isSecondaryQuestForBook(book.id, 'q1')).toBe(false);
        expect(adapter.isSecondaryQuestForBook(book.id, 'q2')).toBe(true);
        expect(adapter.canLinkQuestToBook(book.id, 'q3')).toEqual({ ok: false, reason: 'max-links' });
        expect(adapter.linkQuestToBook(book.id, 'q3')).toBe(false);
        expect(adapter.getBook(book.id).links.questIds).toEqual(['q1', 'q2']);
    });

    test.each(['Irresistible Charm', 'Concussive Blast'])('%s also allows a second link', (ability) => {
        adapter.addLearnedAbility(ability);
        const book = addBook(['q1']);
        expect(adapter.linkQuestToBook(book.id, 'q2')).toBe(true);
    });

    test('an activation grant (Evocation) allows the second link but never a third', () => {
        const book = addBook(['q1']);
        expect(adapter.linkQuestToBook(book.id, 'q2', { allowSecondLink: true })).toBe(true);
        expect(adapter.canLinkQuestToBook(book.id, 'q3', { allowSecondLink: true })).toEqual({ ok: false, reason: 'max-links' });
    });

    test('a link to a discarded or deleted quest does not hold the quota', () => {
        const book = addBook(['q-gone']);
        expect(adapter.canLinkQuestToBook(book.id, 'q1')).toEqual({ ok: true });
        expect(adapter.linkQuestToBook(book.id, 'q1')).toBe(true);
        expect(adapter.isSecondaryQuestForBook(book.id, 'q1')).toBe(false);
    });

    test('relinking same quest is idempotent', () => {
        const book = addBook(['q1']);
        expect(adapter.canLinkQuestToBook(book.id, 'q1')).toEqual({ ok: true });
        expect(adapter.linkQuestToBook(book.id, 'q1')).toBe(true);
        expect(adapter.getBook(book.id).links.questIds).toEqual(['q1']);
    });

    test('pre-existing multi-linked book is left intact on load', () => {
        const legacy = createEmptyCharacterState();
        legacy[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = liveQuests(['q1', 'q2', 'q3', 'q4']);
        legacy[STORAGE_KEYS.BOOKS] = {
            'legacy-book': {
                id: 'legacy-book',
                title: 'Old Save Book',
                author: '',
                cover: null,
                pageCount: null,
                status: 'reading',
                dateAdded: '2025-01-01T00:00:00.000Z',
                dateCompleted: null,
                links: { questIds: ['q1', 'q2', 'q3'], curriculumPromptIds: [] }
            }
        };
        const loaded = new StateAdapter(validateCharacterState(legacy));
        expect(loaded.getBook('legacy-book').links.questIds).toEqual(['q1', 'q2', 'q3']);
        // New links are still refused; the old ones stay.
        expect(loaded.linkQuestToBook('legacy-book', 'q4')).toBe(false);
        expect(loaded.getBook('legacy-book').links.questIds).toEqual(['q1', 'q2', 'q3']);
    });
});

describe('One book, one quest across duplicate library entries', () => {
    let adapter;

    beforeEach(() => {
        localStorage.clear();
        const state = createEmptyCharacterState();
        state[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = ['q1', 'q2', 'q3'].map((id) => ({ id, type: '⭐ Extra Credit', prompt: '', month: 'March', year: '2026' }));
        state[STORAGE_KEYS.COMPLETED_QUESTS] = [{ id: 'old', type: '⭐ Extra Credit', prompt: '', month: 'January', year: '2026' }];
        adapter = new StateAdapter(state);
    });

    const addBook = (title, author, questIds = []) => adapter.addBook({ title, author, links: { questIds, curriculumPromptIds: [] } });

    test('the same book added twice (title and author match after normalising) is one book', () => {
        addBook('The Name of the Wind', 'Patrick Rothfuss', ['q1']);
        const copy = addBook('  the name   of the WIND ', 'patrick  rothfuss');
        expect(adapter.canLinkQuestToBook(copy.id, 'q2')).toEqual({ ok: false, reason: 'already-linked' });
        expect(adapter.linkQuestToBook(copy.id, 'q2')).toBe(false);
        expect(getQuestLinkRefusal(adapter, copy.id, 'q2')).toBe('This book is already linked to a quest.');
    });

    test('a blank author matches any author; a different author is a different book', () => {
        addBook('Persuasion', 'Jane Austen', ['q1']);
        const blank = addBook('Persuasion', '');
        const other = addBook('Persuasion', 'Someone Else');
        expect(adapter.canLinkQuestToBook(blank.id, 'q2').ok).toBe(false);
        expect(adapter.canLinkQuestToBook(other.id, 'q2')).toEqual({ ok: true });
    });

    test('completed historical quests on the other entry count', () => {
        addBook('Dune', 'Frank Herbert', ['old']);
        const copy = addBook('Dune', 'Frank Herbert');
        expect(adapter.canLinkQuestToBook(copy.id, 'q1').reason).toBe('already-linked');
    });

    test('a multi-quest ability allows the second quest across entries but never a third', () => {
        adapter.addLearnedAbility('Quick Shot');
        addBook('Dune', 'Frank Herbert', ['q1']);
        const copy = addBook('Dune', 'Frank Herbert');
        expect(adapter.linkQuestToBook(copy.id, 'q2')).toBe(true);
        expect(adapter.canLinkQuestToBook(copy.id, 'q3')).toEqual({ ok: false, reason: 'max-links' });
    });

    test('existing duplicate links are left intact and stay relinkable', () => {
        addBook('Dune', 'Frank Herbert', ['q1']);
        const copy = addBook('Dune', 'Frank Herbert', ['q2']);
        expect(adapter.getBook(copy.id).links.questIds).toEqual(['q2']);
        expect(adapter.canLinkQuestToBook(copy.id, 'q2')).toEqual({ ok: true });
    });

    test('the quest book picker marks and disables a linked book (either entry)', () => {
        adapter.updateActiveQuest('q1', { type: '♥ Organize the Stacks', prompt: 'Fantasy' });
        const original = addBook('Dune', 'Frank Herbert', ['q1']);
        const copy = addBook('Dune', 'Frank Herbert');
        const free = addBook('Emma', 'Jane Austen');
        const expected = { disabled: true, note: 'Linked to: ♥ Organize the Stacks: Fantasy' };
        expect(describeBookForQuestLink(adapter, adapter.getBook(original.id))).toEqual(expected);
        expect(describeBookForQuestLink(adapter, adapter.getBook(copy.id), 'q2')).toEqual(expected);
        expect(describeBookForQuestLink(adapter, adapter.getBook(free.id))).toBeNull();
        // The quest's own link is not "another quest"
        expect(describeBookForQuestLink(adapter, adapter.getBook(original.id), 'q1')).toBeNull();
    });

    test('the picker keeps a linked book selectable as the $10 second quest when an ability allows it', () => {
        adapter.addLearnedAbility('Quick Shot');
        const book = addBook('Dune', 'Frank Herbert', ['q1']);
        expect(describeBookForQuestLink(adapter, adapter.getBook(book.id), 'q2')).toEqual({
            disabled: false,
            note: 'Linked to: ⭐ Extra Credit · Second quest ($10)'
        });
        adapter.linkQuestToBook(book.id, 'q2');
        expect(describeBookForQuestLink(adapter, adapter.getBook(book.id), 'q3').disabled).toBe(true);
        // Editing a quest already on the book: a relink, not labelled as a new second quest
        expect(describeBookForQuestLink(adapter, adapter.getBook(book.id), 'q1')).toEqual({
            disabled: false,
            note: 'Linked to: ⭐ Extra Credit'
        });
    });

    test('the batch check counts the other entry too', () => {
        addBook('Dune', 'Frank Herbert', ['q1']);
        const copy = addBook('Dune', 'Frank Herbert');
        expect(getBatchQuestLinkRefusal(adapter, [{ id: 'new', bookId: copy.id }])).toBe('This book is already linked to a quest.');
    });
});

describe('Library link-quest lists only offer links the book can take (#192)', () => {
    let adapter;
    let form;
    let dependencies;
    let toastMock;

    const quest = (id, prompt, bookId) => ({
        id, type: '📖 Main Quest', prompt, month: 'March', year: '2026', bookId, dateAdded: '2026-03-01T00:00:00.000Z'
    });

    beforeEach(() => {
        localStorage.clear();
        document.body.innerHTML = createLibraryFormHTML();
        form = document.getElementById('character-sheet');
        const state = createEmptyCharacterState();
        state[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = [
            quest('qa', 'Read A', 'linked'),
            quest('qb', 'Read B'),
            quest('qc', 'Read C')
        ];
        adapter = new StateAdapter(state);
        adapter.addBook({ id: 'linked', title: 'Linked Book', author: 'Ann', type: 'ebook', links: { questIds: ['qa'], curriculumPromptIds: [] } });
        adapter.addBook({ id: 'free', title: 'Free Book', author: 'Bea', type: 'ebook' });
        jest.spyOn(adapter, 'linkQuestToBook');
        dependencies = { ui: { ...ui }, data, saveState: jest.fn() };
        ({ toast: toastMock } = require('../assets/js/ui/toast.js'));
    });

    afterEach(() => {
        document.body.innerHTML = '';
        jest.clearAllMocks();
    });

    function initController() {
        const controller = new LibraryController(adapter, form, dependencies);
        controller.initialize();
        return controller;
    }

    function openPopover(bookId) {
        document.querySelector(`.library-link-quest-btn[data-book-id="${bookId}"]`).click();
        return document.querySelector('.library-link-quest-popover');
    }

    function openDrawerDropdown(controller, bookId) {
        controller.handleEditBook(bookId);
        document.getElementById('book-edit-link-quest-btn').click();
        return document.getElementById('book-edit-link-quest-dropdown');
    }

    // Every choice is disabled with the refusal as its title, and clicking them links nothing
    function expectNothingClickableLinks(container, refusal) {
        const choices = [...container.querySelectorAll('.link-quest-option, .link-quest-create-ec-btn')];
        expect(choices.length).toBe(3); // qb, qc and Create Extra Credit
        for (const choice of choices) {
            expect(choice.disabled).toBe(true);
            expect(choice.title).toBe(refusal);
            choice.click();
        }
        expect(adapter.linkQuestToBook).not.toHaveBeenCalled();
        expect(adapter.getActiveAssignments()).toHaveLength(3);
        expect(toastMock.error).not.toHaveBeenCalled();
        expect(adapter.getBook('linked').links.questIds).toEqual(['qa']);
    }

    it('the 🔗 popover names the linked quest and disables every choice', () => {
        initController();
        const popover = openPopover('linked');
        expect(popover.querySelector('.link-quest-note').textContent).toBe('Linked to: 📖 Main Quest: Read A');
        expectNothingClickableLinks(popover, 'This book is already linked to a quest.');
    });

    it('the Edit drawer dropdown names the linked quest and disables every choice', () => {
        const controller = initController();
        const dropdown = openDrawerDropdown(controller, 'linked');
        expect(dropdown.querySelector('.link-quest-note').textContent).toBe('Linked to: 📖 Main Quest: Read A');
        expectNothingClickableLinks(dropdown, 'This book is already linked to a quest.');
    });

    it('a book at two quests (multi-quest ability) disables every choice with the max-links reason', () => {
        adapter.addLearnedAbility('Quick Shot');
        adapter.linkQuestToBook('linked', 'qb');
        adapter.updateActiveQuest('qb', { bookId: 'linked' });
        initController();
        const popover = openPopover('linked');
        expect(popover.querySelector('.link-quest-note').textContent).toBe('Linked to: 📖 Main Quest: Read A; 📖 Main Quest: Read B');
        const choices = [...popover.querySelectorAll('.link-quest-option, .link-quest-create-ec-btn')];
        expect(choices.length).toBe(2); // qc and Create Extra Credit
        expect(choices.every((c) => c.disabled && c.title === 'A book can complete at most two quests.')).toBe(true);
    });

    it('with a multi-quest ability the popover offers enabled second-quest options, and linking succeeds', () => {
        adapter.addLearnedAbility('Quick Shot');
        initController();
        const popover = openPopover('linked');
        expect(popover.querySelector('.link-quest-note').textContent).toBe('Linked to: 📖 Main Quest: Read A · Second quest ($10)');
        const options = [...popover.querySelectorAll('.link-quest-option')];
        expect(options.map((o) => o.dataset.questId)).toEqual(['qb', 'qc']);
        for (const option of options) {
            expect(option.disabled).toBe(false);
            expect(option.querySelector('.link-quest-option-second').textContent).toBe('Second quest ($10)');
        }
        expect(popover.querySelector('.link-quest-create-ec-btn').disabled).toBe(false);

        options[0].click();
        expect(adapter.getBook('linked').links.questIds).toEqual(['qa', 'qb']);
        expect(toastMock.error).not.toHaveBeenCalled();
        expect(toastMock.success).toHaveBeenCalledWith('Quest linked to "Linked Book"');
    });

    it('with a multi-quest ability the drawer dropdown offers the second quest too', () => {
        adapter.addLearnedAbility('Concussive Blast');
        const controller = initController();
        const dropdown = openDrawerDropdown(controller, 'linked');
        const option = dropdown.querySelector('.link-quest-option[data-quest-id="qc"]');
        expect(option.disabled).toBe(false);
        expect(option.querySelector('.link-quest-option-second').textContent).toBe('Second quest ($10)');
        option.click();
        expect(adapter.getBook('linked').links.questIds).toEqual(['qa', 'qc']);
        expect(toastMock.error).not.toHaveBeenCalled();
    });

    it('a book with no quest is unchanged: no note, enabled options, linking works', () => {
        initController();
        const popover = openPopover('free');
        expect(popover.querySelector('.link-quest-note')).toBeNull();
        expect(popover.querySelector('.link-quest-option-second')).toBeNull();
        const options = [...popover.querySelectorAll('.link-quest-option')];
        // qa is linked to another book and stays offered (linking it moves it)
        expect(options.map((o) => o.dataset.questId)).toEqual(['qa', 'qb', 'qc']);
        expect(options.every((o) => !o.disabled && !o.title)).toBe(true);
        expect(popover.querySelector('.link-quest-create-ec-btn').disabled).toBe(false);

        options[1].click();
        expect(adapter.getBook('free').links.questIds).toEqual(['qb']);
        expect(toastMock.error).not.toHaveBeenCalled();
        expect(toastMock.success).toHaveBeenCalledWith('Quest linked to "Free Book"');
    });

    it('a book with no quest: the drawer dropdown is unchanged and linking works', () => {
        const controller = initController();
        const dropdown = openDrawerDropdown(controller, 'free');
        expect(dropdown.querySelector('.link-quest-note')).toBeNull();
        const option = dropdown.querySelector('.link-quest-option[data-quest-id="qc"]');
        expect(option.disabled).toBe(false);
        option.click();
        expect(adapter.getBook('free').links.questIds).toEqual(['qc']);
        expect(toastMock.error).not.toHaveBeenCalled();
    });
});
