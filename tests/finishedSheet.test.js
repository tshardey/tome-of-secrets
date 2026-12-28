/**
 * @jest-environment jsdom
 *
 * The Finished sheet (ui/finishedSheet.js) on the full character sheet.
 */
import { initializeCharacterSheet } from '../assets/js/character-sheet.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { safeGetJSON } from '../assets/js/utils/storage.js';
import { allItems, restorationProjects } from '../assets/js/character-sheet/data.js';
import * as ui from '../assets/js/character-sheet/ui.js';
import * as ShelfBookService from '../assets/js/services/ShelfBookService.js';
import * as LibraryCatalogService from '../assets/js/services/LibraryCatalogService.js';
import { openFinishedSheet } from '../assets/js/ui/finishedSheet.js';
import { initializeShellNav, resetShellNavForTests } from '../assets/js/ui/shellNav.js';
import { toast } from '../assets/js/ui/toast.js';
import { previewFinish } from '../assets/js/services/finishPreview.js';
import { readKeeperInputs } from '../assets/js/services/completionCore.js';
import { readBookPayoutInputs } from '../assets/js/character-sheet/bookCompletionFlow.js';

const GENRE = '♥ Organize the Stacks';
const intOf = (id) => parseInt(document.getElementById(id).value, 10) || 0;
const sheetEl = () => document.getElementById('finished-sheet');
const q = (selector) => sheetEl().querySelector(selector);
const completeBtn = () => q('[data-finished-complete]');
const tagChip = (id) => q(`[data-finished-tags] .tag-chip[data-tag="${id}"]`);
const bonusChip = (value) => Array.from(sheetEl().querySelectorAll('.bonus-chip')).find((c) => c.dataset.value === value);

function book(id, extra = {}) {
    return {
        id, title: `Book ${id}`, author: '', cover: null, pageCount: 250, status: 'reading', type: 'physical',
        tags: [], dateAdded: new Date().toISOString(), dateCompleted: null,
        links: { questIds: [], curriculumPromptIds: [] }, ...extra
    };
}

function quest(id, bookId, extra = {}) {
    const now = new Date();
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    return {
        id, type: GENRE, prompt: 'Fantasy: Read a fantasy book', book: `Book ${bookId}`, bookId,
        month: months[now.getMonth()], year: String(now.getFullYear()), dateAdded: now.toISOString(),
        rewards: { xp: 0, dollars: 0, items: [] }, buffs: [], notes: '', ...extra
    };
}

function seed({ books = {}, active = [], equipped = [] }) {
    characterState[STORAGE_KEYS.BOOKS] = books;
    characterState.activeAssignments = active;
    characterState.equippedItems = equipped.map((name) => ({ name, ...allItems[name] }));
    ui.renderActiveAssignments();
}

function expectedPreview(questId, edits = {}) {
    return previewFinish(new StateAdapter(characterState), questId, edits, {
        ...readKeeperInputs(document),
        ...readBookPayoutInputs(document),
        completedBooksSet: new Set(safeGetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, []))
    });
}

describe('Finished sheet', () => {
    let syncSpy;
    let catalogSpy;

    beforeEach(async () => {
        localStorage.clear();
        characterState.inventoryItems = [];
        characterState.equippedItems = [];
        characterState.activeAssignments = [];
        characterState.completedQuests = [];
        characterState.discardedQuests = [];
        characterState.temporaryBuffs = [];
        characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] = 0;
        characterState[STORAGE_KEYS.PASSIVE_ITEM_SLOTS] = [];
        characterState[STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS] = [];
        // The household library is never called for real
        syncSpy = jest.spyOn(ShelfBookService, 'syncShelfTags').mockResolvedValue(null);
        catalogSpy = jest.spyOn(LibraryCatalogService, 'resolveLibraryCatalog').mockReturnValue({ fake: true });
        loadHTML('character-sheet.md');
        loadShellSheet('finished-sheet');
        loadShellSheet('tag-sheet');
        loadShellSheet('finish-picker-sheet');
        loadShellSheet('plus-sheet');
        resetShellNavForTests();
        initializeShellNav();
        await initializeCharacterSheet();
        document.getElementById('level').value = '1';
        document.getElementById('books-completed-month').value = '0';
    });

    afterEach(() => {
        if (!sheetEl().hidden) q('.sheet__close').click();
        syncSpy.mockRestore();
        catalogSpy.mockRestore();
    });

    it('opens with tags, subjective bonus chips and a preview equal to previewFinish', () => {
        seed({
            books: { b1: book('b1', { tags: ['fantasy', 'cozy'] }) },
            active: [quest('q1', 'b1')],
            equipped: ['Scatter Brain Scarab', "Librarian's Compass"]
        });
        openFinishedSheet('q1');

        expect(sheetEl().hidden).toBe(false);
        expect(tagChip('fantasy')).toBeTruthy();
        expect(tagChip('cozy')).toBeTruthy();
        // Player's-choice bonuses only (the Compass is a tag bonus)
        expect(bonusChip('[Item] Scatter Brain Scarab').getAttribute('aria-pressed')).toBe('false');
        expect(bonusChip("[Item] Librarian's Compass")).toBeUndefined();

        const expected = expectedPreview('q1');
        expect(q('[data-finished-total]').textContent).toContain(`+${expected.totals.xp} XP`);
        expect(q('[data-finished-total]').getAttribute('aria-live')).toBe('polite');
        expect(sheetEl().querySelectorAll('.finished-sheet__block').length).toBe(expected.quests.length + 1);
        expect(completeBtn().disabled).toBe(false);
    });

    it('removing a tag updates the preview but writes nothing', () => {
        seed({
            books: { b1: book('b1', { tags: ['celestial'] }) },
            active: [quest('q1', 'b1')],
            equipped: ['Celestial Koi Fish']
        });
        openFinishedSheet('q1');
        const before = q('[data-finished-total]').textContent;
        expect(before).toContain(`+${expectedPreview('q1').totals.xp} XP`);

        tagChip('celestial').click();

        const after = q('[data-finished-total]').textContent;
        expect(after).toContain(`+${expectedPreview('q1', { tags: [] }).totals.xp} XP`);
        expect(after).not.toBe(before);
        expect(characterState[STORAGE_KEYS.BOOKS].b1.tags).toEqual(['celestial']);
    });

    it.each([
        ['Cancel', () => q('.sheet__footer [data-sheet-close]').click()],
        ['Escape', () => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))],
        ['✕', () => q('.sheet__close').click()]
    ])('%s discards: book tags, quest buffs unchanged; the household service not called', (_name, close) => {
        seed({
            books: { b1: book('b1', { tags: ['fantasy'], type: 'shelf', libraryBookId: 'lib-1' }) },
            active: [quest('q1', 'b1')],
            equipped: ['Scatter Brain Scarab']
        });
        openFinishedSheet('q1');
        tagChip('fantasy').click();
        bonusChip('[Item] Scatter Brain Scarab').click();

        close();

        expect(sheetEl().hidden).toBe(true);
        expect(characterState[STORAGE_KEYS.BOOKS].b1.tags).toEqual(['fantasy']);
        expect(characterState.activeAssignments[0].buffs).toEqual([]);
        expect(characterState.activeAssignments).toHaveLength(1);
        expect(syncSpy).not.toHaveBeenCalled();
    });

    it('backdrop closes when clean, not when dirty', () => {
        seed({ books: { b1: book('b1', { tags: ['fantasy'] }) }, active: [quest('q1', 'b1')] });
        openFinishedSheet('q1');
        tagChip('fantasy').click();
        q('.sheet__backdrop').click();
        expect(sheetEl().hidden).toBe(false);

        q('.sheet__close').click();
        openFinishedSheet('q1');
        q('.sheet__backdrop').click();
        expect(sheetEl().hidden).toBe(true);
    });

    it('Complete saves tags and buffs first, then completes; a shelf book triggers syncShelfTags once', () => {
        seed({
            books: { b1: book('b1', { tags: ['fantasy'], type: 'shelf', libraryBookId: 'lib-1' }) },
            active: [quest('q1', 'b1')],
            equipped: ['Scatter Brain Scarab']
        });
        openFinishedSheet('q1');
        tagChip('fantasy').click();
        bonusChip('[Item] Scatter Brain Scarab').click();
        const expected = expectedPreview('q1', { tags: [], buffs: ['[Item] Scatter Brain Scarab'] });
        const xp0 = intOf('xp-current');

        completeBtn().click();

        expect(sheetEl().hidden).toBe(true);
        expect(characterState[STORAGE_KEYS.BOOKS].b1.tags).toEqual([]);
        expect(syncSpy).toHaveBeenCalledTimes(1);
        expect(syncSpy.mock.calls[0][1]).toBe('b1');
        const done = characterState.completedQuests.find((c) => c.id === 'q1');
        expect(done.buffs).toEqual(['[Item] Scatter Brain Scarab']);
        expect(done.rewards).toEqual(expected.quests[0].rewards);
        expect(intOf('xp-current') - xp0).toBe(expected.totals.xp);
        expect(characterState[STORAGE_KEYS.BOOKS].b1.status).toBe('completed');
    });

    it('Complete acts on the quest id after the active list reorders', () => {
        seed({
            books: { b1: book('b1'), b2: book('b2') },
            active: [quest('q1', 'b1'), quest('q2', 'b2')]
        });
        openFinishedSheet('q2');
        // Another quest completes while the sheet is open (index 0 goes away)
        // Its book is finished from the Library (✓), which completes q1 through the book flow
        const libraryTick = document.createElement('button');
        libraryTick.type = 'button';
        libraryTick.className = 'library-mark-complete-btn';
        libraryTick.dataset.bookId = 'b1';
        document.getElementById('character-sheet').appendChild(libraryTick);
        libraryTick.click();
        libraryTick.remove();
        expect(characterState.activeAssignments.map((a) => a.id)).toEqual(['q2']);

        completeBtn().click();

        expect(characterState.activeAssignments).toHaveLength(0);
        expect(characterState.completedQuests.map((c) => c.id).sort()).toEqual(['q1', 'q2']);
    });

    it('quest removed while open: Complete disabled with the note', () => {
        seed({ books: { b1: book('b1') }, active: [quest('q1', 'b1')] });
        openFinishedSheet('q1');
        expect(completeBtn().disabled).toBe(false);
        // Discarded from its Quests card while the sheet is open
        document.querySelector('#active-assignments-container .discard-quest-btn[data-index="0"]').click();

        expect(completeBtn().disabled).toBe(true);
        expect(q('[data-finished-notice]').hidden).toBe(false);
        expect(q('[data-finished-notice]').textContent).toBe('This quest is no longer active');
        completeBtn().click();
        expect(characterState.completedQuests).toHaveLength(0);
    });

    it('double-tap Complete completes once', () => {
        seed({ books: { b1: book('b1') }, active: [quest('q1', 'b1')] });
        const displayReceipt = jest.spyOn(ui, 'displayCalculationReceipt');
        openFinishedSheet('q1');
        const expected = expectedPreview('q1');
        const xp0 = intOf('xp-current');
        completeBtn().click();
        completeBtn().click();
        expect(characterState.completedQuests.filter((c) => c.id === 'q1')).toHaveLength(1);
        expect(intOf('books-completed-month')).toBe(1);
        expect(intOf('xp-current') - xp0).toBe(expected.totals.xp);
        expect(displayReceipt).toHaveBeenCalledTimes(1);
        displayReceipt.mockRestore();
    });

    it('a short restoration quest shows the warning and Complete is disabled', () => {
        const project = restorationProjects['restore-card-catalog'];
        seed({
            books: { b1: book('b1') },
            active: [quest('q1', 'b1', {
                type: '🔨 Restoration Project', prompt: project.name,
                restorationData: { projectId: 'restore-card-catalog', wingId: String(project.wingId), cost: project.cost }
            })]
        });
        characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] = 10;
        openFinishedSheet('q1');
        expect(completeBtn().disabled).toBe(true);
        const warning = q('.finished-sheet__warning--restoration');
        expect(warning.textContent).toBe(`You need ${project.cost - 10} more Dusty Blueprints. (Cost: ${project.cost}, You have: 10)`);
    });

    it('a quest with no library book keeps its bonus cards when another is toggled', () => {
        seed({
            books: {},
            active: [quest('q1', null, { book: 'Legacy Title', buffs: ['[Item] Scatter Brain Scarab'] })],
            equipped: ['Scatter Brain Scarab']
        });
        characterState.temporaryBuffs = [{ name: 'Long Read Focus', status: 'active', description: '+$3', usesLeft: 1 }];
        openFinishedSheet('q1');
        expect(q('[data-finished-tags]').textContent).toContain('no library book');
        expect(bonusChip('[Item] Scatter Brain Scarab').getAttribute('aria-pressed')).toBe('true');
        bonusChip('[Buff] Long Read Focus').click();
        const expected = expectedPreview('q1', { buffs: ['[Buff] Long Read Focus', '[Item] Scatter Brain Scarab'] });

        completeBtn().click();

        const done = characterState.completedQuests.find((c) => c.id === 'q1');
        expect([...done.buffs].sort()).toEqual(['[Buff] Long Read Focus', '[Item] Scatter Brain Scarab']);
        expect(done.rewards).toEqual(expected.quests[0].rewards);
    });

    it('Complete with no edits writes no tags or buffs and never syncs', () => {
        seed({
            books: { b1: book('b1', { tags: ['fantasy'], type: 'shelf', libraryBookId: 'lib-1' }) },
            active: [quest('q1', 'b1', { buffs: ['[Item] Scatter Brain Scarab'] })],
            equipped: ['Scatter Brain Scarab']
        });
        openFinishedSheet('q1');
        expect(q('.finished-sheet__household')).toBeTruthy();
        completeBtn().click();
        expect(syncSpy).not.toHaveBeenCalled();
        expect(characterState.completedQuests.find((c) => c.id === 'q1').buffs).toEqual(['[Item] Scatter Brain Scarab']);
        expect(characterState[STORAGE_KEYS.BOOKS].b1.tags).toEqual(['fantasy']);
    });

    it('a tag edit on a non-shelf book does not sync; untouched bonuses keep the stored cards', () => {
        seed({
            books: { b1: book('b1', { tags: ['fantasy'] }) },
            active: [quest('q1', 'b1', { buffs: ['[Item] Scatter Brain Scarab'] })],
            equipped: ['Scatter Brain Scarab']
        });
        openFinishedSheet('q1');
        expect(q('.finished-sheet__household')).toBeNull();
        tagChip('fantasy').click();
        completeBtn().click();
        expect(syncSpy).not.toHaveBeenCalled();
        expect(characterState[STORAGE_KEYS.BOOKS].b1.tags).toEqual([]);
        expect(characterState.completedQuests.find((c) => c.id === 'q1').buffs).toEqual(['[Item] Scatter Brain Scarab']);
    });

    it('type-derived tags show as fixed chips that are not removable', () => {
        seed({ books: { b1: book('b1', { type: 'audiobook', tags: ['fantasy'] }) }, active: [quest('q1', 'b1')] });
        openFinishedSheet('q1');
        const audio = tagChip('audio');
        expect(audio.disabled).toBe(true);
        expect(audio.hasAttribute('aria-pressed')).toBe(false);
        audio.click();
        expect(tagChip('audio')).toBeTruthy();
        expect(tagChip('fantasy').getAttribute('aria-label')).toMatch(/^Remove tag /);
    });

    it("no player's-choice bonuses shows the line", () => {
        seed({ books: { b1: book('b1') }, active: [quest('q1', 'b1')] });
        openFinishedSheet('q1');
        expect(q('[data-finished-bonuses]').textContent).toBe("No player's-choice bonuses right now.");
    });

    it('Edit adds a tag through the tag sheet; Done feeds the preview, nothing saved', async () => {
        seed({ books: { b1: book('b1', { tags: ['legacy-unknown-id'] }) }, active: [quest('q1', 'b1')], equipped: ['Celestial Koi Fish'] });
        openFinishedSheet('q1');
        q('[data-finished-edit-tags]').click();
        const tagSheet = document.getElementById('tag-sheet');
        expect(tagSheet.hidden).toBe(false);
        tagSheet.querySelector('.tag-chip[data-tag="celestial"]').click();
        tagSheet.querySelector('[data-tag-sheet-done]').click();
        await Promise.resolve();
        await Promise.resolve();
        expect(tagChip('celestial')).toBeTruthy();
        expect(tagChip('legacy-unknown-id')).toBeTruthy();
        const expected = expectedPreview('q1', { tags: ['legacy-unknown-id', 'celestial'] });
        expect(q('[data-finished-total]').textContent).toContain(`+${expected.totals.xp} XP`);
        expect(characterState[STORAGE_KEYS.BOOKS].b1.tags).toEqual(['legacy-unknown-id']);
    });

    describe('routing', () => {
        const plusAction = () => document.querySelector('#plus-sheet a[data-quick-action="finish-book"]');

        it('the ＋ sheet lists a reading sprint first, then "I finished a book"', () => {
            const [sprint, finish] = document.querySelectorAll('#plus-sheet .quick-action');
            expect(sprint.dataset.quickAction).toBe('reading-sprint');
            expect(finish.dataset.quickAction).toBe('finish-book');
            expect(finish.textContent).toContain('I finished a book');
            expect(finish.textContent).toContain('Check tags and see your rewards');
        });

        it('Quests card Finished opens the sheet for that quest id', () => {
            seed({ books: { b1: book('b1'), b2: book('b2', { title: 'Second' }) }, active: [quest('q1', 'b1'), quest('q2', 'b2')] });
            const button = document.querySelector('#active-assignments-container .finish-quest-btn[data-quest-id="q2"]');
            expect(button.textContent).toBe('Finished');
            button.click();
            expect(sheetEl().hidden).toBe(false);
            expect(q('.finished-sheet__title').textContent).toBe('Second');
            expect(characterState.activeAssignments).toHaveLength(2); // nothing completed yet
        });

        it('a quest without a book keeps Complete (the link-a-book refusal)', () => {
            seed({ books: {}, active: [quest('q1', null, { book: '' })] });
            expect(document.querySelector('#active-assignments-container .finish-quest-btn')).toBeNull();
            const toastSpy = jest.spyOn(toast, 'error').mockImplementation(() => {});
            document.querySelector('#active-assignments-container .complete-quest-btn').click();
            expect(toastSpy).toHaveBeenCalledWith(expect.stringContaining('link a book'));
            expect(sheetEl().hidden).toBe(true);
            toastSpy.mockRestore();
        });

        it('＋ I finished a book with no books on active quests goes to Today with a note', () => {
            seed({ books: {}, active: [quest('q1', null, { book: '' })] });
            const info = jest.spyOn(toast, 'info').mockImplementation(() => {});
            plusAction().click();
            expect(info).toHaveBeenCalledWith('No books on active quests');
            expect(sheetEl().hidden).toBe(true);
            info.mockRestore();
        });

        it('＋ I finished a book with one book opens its sheet', () => {
            seed({ books: { b1: book('b1') }, active: [quest('q1', 'b1'), quest('q2', null, { book: '' })] });
            plusAction().click();
            expect(sheetEl().hidden).toBe(false);
            expect(q('.finished-sheet__title').textContent).toBe('Book b1');
        });

        it('＋ I finished a book with several books shows the picker, then the chosen sheet', () => {
            seed({ books: { b1: book('b1'), b2: book('b2', { title: '<i>Second</i>' }) }, active: [quest('q1', 'b1'), quest('q2', 'b2')] });
            plusAction().click();
            const pickerEl = document.getElementById('finish-picker-sheet');
            expect(pickerEl.hidden).toBe(false);
            const items = pickerEl.querySelectorAll('.finish-picker__item');
            expect(Array.from(items).map((i) => i.dataset.questId)).toEqual(['q1', 'q2']);
            expect(pickerEl.querySelector('i')).toBeNull();
            items[1].click();
            expect(pickerEl.hidden).toBe(true);
            expect(sheetEl().hidden).toBe(false);
            expect(q('.finished-sheet__title').textContent).toBe('<i>Second</i>');
        });
    });

    it('re-renders when a form input the preview reads changes (books this month)', () => {
        seed({ books: { b1: book('b1') }, active: [quest('q1', 'b1')] });
        openFinishedSheet('q1');
        expect(q('.finished-sheet__block--book').textContent).toContain('Book finished');
        const books = document.getElementById('books-completed-month');
        books.value = '10';
        books.dispatchEvent(new Event('change', { bubbles: true }));
        expect(q('.finished-sheet__warning--cap')).toBeTruthy();
    });

    it('a quest relinked to another book while open starts over on the new book', () => {
        seed({ books: { b1: book('b1', { tags: ['fantasy'] }), b2: book('b2', { title: 'Other', tags: ['cozy'] }) }, active: [quest('q1', 'b1')] });
        openFinishedSheet('q1');
        tagChip('fantasy').click();
        // Relinked under the open sheet (e.g. a sync), then anything the sheet listens to changes
        characterState.activeAssignments[0].bookId = 'b2';
        const level = document.getElementById('level');
        level.dispatchEvent(new Event('change', { bubbles: true }));
        expect(q('.finished-sheet__title').textContent).toBe('Other');
        expect(tagChip('cozy')).toBeTruthy();
        expect(tagChip('fantasy')).toBeNull();
        completeBtn().click();
        // The edit made on the old book was dropped with its session: neither book changed
        expect(characterState[STORAGE_KEYS.BOOKS].b1.tags).toEqual(['fantasy']);
        expect(characterState[STORAGE_KEYS.BOOKS].b2.tags).toEqual(['cozy']);
    });

    it('book, quest and tag strings go in as text', () => {
        seed({
            books: { b1: book('b1', { title: '<img src=x onerror="window.__xss=1">', tags: ['<b>bad</b>'] }) },
            active: [quest('q1', 'b1', { prompt: '<script>window.__xss=1</script>' })]
        });
        openFinishedSheet('q1');
        expect(sheetEl().querySelector('img[src="x"], script, b')).toBeNull();
        expect(q('.finished-sheet__title').textContent).toContain('<img');
    });
});
