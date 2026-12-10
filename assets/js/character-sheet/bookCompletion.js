import { RewardCalculator } from '../services/RewardCalculator.js';

/**
 * Book completion XP (and Novice's Focus with it) is paid for this many books a month.
 * The monthly bookshelf holds the same number of books (one shelf book per paid book).
 */
export const MAX_REWARDED_BOOKS_PER_MONTH = 10;

/**
 * Decide what finishing a book pays, without recording it. Pure: completedBooksSet is only read.
 * Shared by the real payout (resolveLibraryBookCompletion) and the Finished sheet's preview.
 *
 * - A book counts once a month (by title, via completedBooksSet).
 * - Only the first MAX_REWARDED_BOOKS_PER_MONTH counted books pay (`capped` past that).
 * - The reward is base book XP plus Novice's Focus (RewardCalculator.calculateCompletedBookRewards).
 *
 * @param {Object} params
 * @param {Object} params.book - The book being completed (needs a title)
 * @param {number|string} params.level - Character's level when the book is completed
 * @param {number} params.booksThisMonth - Books already paid this month
 * @param {Set<string>} params.completedBooksSet - Titles already counted this month (not mutated)
 * @returns {{ isNewBook: boolean, reward: import('../services/RewardCalculator.js').Reward|null, capped: boolean }}
 */
export function planBookPayout({ book, level, booksThisMonth, completedBooksSet }) {
    const title = book?.title;
    if (!title || !completedBooksSet || completedBooksSet.has(title)) {
        return { isNewBook: false, reward: null, capped: false };
    }
    if (!(booksThisMonth < MAX_REWARDED_BOOKS_PER_MONTH)) {
        return { isNewBook: true, reward: null, capped: true };
    }
    return { isNewBook: true, reward: RewardCalculator.calculateCompletedBookRewards(book, { level }), capped: false };
}

/**
 * Decide what finishing a book pays, and count it: planBookPayout, then the title joins
 * completedBooksSet. Called only from the shared book-completion routine (bookCompletionFlow.js),
 * which runs for the Library tab ✓ and for completing a quest (#190).
 *
 * @param {Object} params
 * @param {Object} params.book - The book just completed (needs a title)
 * @param {Set<string>} params.completedBooksSet - Titles already counted this month (mutated)
 * @param {number} params.booksCompletedThisMonth - Books already paid this month
 * @param {number|string} params.level - Character's current level
 * @returns {{ isNewBook: boolean, reward: import('../services/RewardCalculator.js').Reward|null }}
 */
export function resolveLibraryBookCompletion({ book, completedBooksSet, booksCompletedThisMonth, level }) {
    const { isNewBook, reward } = planBookPayout({ book, level, booksThisMonth: booksCompletedThisMonth, completedBooksSet });
    if (isNewBook) completedBooksSet.add(book.title);
    return { isNewBook, reward };
}
