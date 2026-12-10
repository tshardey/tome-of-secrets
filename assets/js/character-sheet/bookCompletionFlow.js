/**
 * The one book-completion routine (#190). Both ways of finishing a book run through here:
 * - Library tab ✓ (LibraryController.handleMarkComplete → markBookComplete → onBookMarkedComplete)
 * - completing a quest from its card (QuestController.handleCompleteQuest → completeBook / payBookCompletion)
 *
 * Completing the book record (markBookComplete) completes linked curriculum prompts and moves the
 * book's other active quests to completed; this flow finishes those quests and pays the book.
 * Series progress and the household-library read (ReadStatusSync) follow from the book's status.
 */
import { STORAGE_KEYS } from './storageKeys.js';
import { safeGetJSON } from '../utils/storage.js';
import { setSaveJSON } from './persistence.js';
import { parseIntOr } from '../utils/helpers.js';
import { resolveLibraryBookCompletion, MAX_REWARDED_BOOKS_PER_MONTH } from './bookCompletion.js';

/**
 * The form values the book payout reads when it runs: the character's level (Novice's Focus) and
 * the books already paid this month (the monthly cap).
 * @param {Document} [doc]
 * @returns {{ level: number, booksThisMonth: number }}
 */
export function readBookPayoutInputs(doc = document) {
    return {
        level: Math.max(1, parseIntOr(doc?.getElementById('level')?.value, 1)),
        booksThisMonth: parseIntOr(doc?.getElementById('books-completed-month')?.value, 0)
    };
}

/**
 * @param {Object} deps
 * @param {import('./stateAdapter.js').StateAdapter} deps.stateAdapter
 * @param {Object} deps.ui - character-sheet ui module (renders, shelf colors)
 * @param {Function} deps.updateCurrency - applies a Reward
 * @param {Set<string>} deps.completedBooksSet - Titles counted this month (shared, mutated)
 * @param {Function} [deps.saveCompletedBooksSet] - Persists completedBooksSet
 * @param {Object} deps.characterState - In-memory state (shelf colors mirror)
 * @param {(quest: Object) => void} deps.completeMovedQuest - Finishes a quest markBookComplete moved
 */
export function createBookCompletionFlow({
    stateAdapter,
    ui,
    updateCurrency,
    completedBooksSet,
    saveCompletedBooksSet,
    characterState,
    completeMovedQuest
}) {
    /**
     * Pay a finished book once: book XP (+ Novice's Focus), the monthly count and a shelf book.
     * Keyed by title through completedBooksSet, so a title pays at most once a month.
     * @param {{ title: string, pageCount?: number, pageCountRaw?: number }} book
     */
    function payBookCompletion(book) {
        const booksCompletedInput = document.getElementById('books-completed-month');
        // Level when the book is completed (Novice's Focus reads it)
        const { level, booksThisMonth: current } = readBookPayoutInputs(document);
        const { isNewBook, reward } = resolveLibraryBookCompletion({
            book,
            completedBooksSet,
            booksCompletedThisMonth: current,
            level
        });
        if (!isNewBook) return;
        if (saveCompletedBooksSet) saveCompletedBooksSet();
        if (!booksCompletedInput || !reward) return;
        booksCompletedInput.value = current + 1;
        // Let listeners of the field (form persistence, Today's Keeper box) see the new count.
        booksCompletedInput.dispatchEvent(new Event('change', { bubbles: true }));
        updateCurrency(reward);
        const shelfColors = safeGetJSON(STORAGE_KEYS.SHELF_BOOK_COLORS, []);
        if (shelfColors.length < MAX_REWARDED_BOOKS_PER_MONTH) {
            const newColors = [...shelfColors, ui.getRandomShelfColor()];
            setSaveJSON(STORAGE_KEYS.SHELF_BOOK_COLORS, newColors);
            characterState[STORAGE_KEYS.SHELF_BOOK_COLORS] = newColors;
            ui.renderShelfBooks(current + 1, newColors);
        }
    }

    /**
     * Finish what markBookComplete started: complete the quests it moved, then pay the book.
     * @param {{ book: Object, movedQuests?: Object[] }} result - markBookComplete's result
     */
    function onBookMarkedComplete(result) {
        const movedQuests = result.movedQuests || [];
        movedQuests.forEach((quest) => completeMovedQuest(quest));
        if (movedQuests.length > 0) {
            ui.renderActiveAssignments();
            ui.renderCompletedQuests();
        }
        payBookCompletion(result.book);
    }

    /**
     * Complete a book record that isn't completed yet, with everything that comes with it.
     * @param {string} bookId
     * @returns {{ book: Object, movedQuests: Object[] } | null} null when missing or already completed
     */
    function completeBook(bookId) {
        const book = stateAdapter.getBook(bookId);
        if (!book || book.status === 'completed') return null;
        const result = stateAdapter.markBookComplete(bookId);
        if (!result) return null;
        onBookMarkedComplete(result);
        return result;
    }

    return { payBookCompletion, onBookMarkedComplete, completeBook };
}
