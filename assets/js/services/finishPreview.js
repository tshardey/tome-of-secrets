/**
 * previewFinish: what finishing a book from one of its quests will pay, without saving anything.
 *
 * It runs the same completion core the real path runs (completionCore.computeQuestCompletion,
 * planBookPayout) over a read-only state view (stateView.js), and between quests it applies to the
 * view's scratch state the writes the real path makes that feed later calculations: the quest
 * leaves the active list, its link, the restoration spend and wing, its blueprints, use-count
 * charges and granted temporary buffs, and the book's cascade (markBookComplete). The steps below
 * follow QuestController.handleCompleteQuest → completeQuestBook → bookCompletionFlow.completeBook
 * → completeMovedQuestFromBook → payBookCompletion, in that order.
 *
 * tests/characterSheet.test.js ("Finished preview equals completion") proves the result equals
 * what completion pays. A case that disagrees is fixed in the shared core or the view, never here.
 */
import { STORAGE_KEYS } from '../character-sheet/storageKeys.js';
import * as data from '../character-sheet/data.js';
import { projectPayout, wingPayout } from '../restoration/restorationRewards.js';
import { MAX_REWARDED_BOOKS_PER_MONTH } from '../character-sheet/bookCompletion.js';
import { createStateView } from './stateView.js';
import {
    computeQuestCompletion,
    findBookQuests,
    planBookPayout,
    generateQuestId,
    classifyRewardItem,
    detectTemporaryBuffsInText,
    temporaryBuffEntry,
    wingCompletedBy,
    questBookName,
    catalogUseCount,
    RESTORATION_QUEST_TYPE
} from './completionCore.js';
import { spendUseCountBuffs } from '../utils/useCountBuffs.js';
import { withoutTypeDerivedTags } from '../utils/bookTagRules.js';
import { isShelfRecord } from './ShelfBookService.js';
import { describeQuest } from '../viewModels/questSummary.js';

const K = STORAGE_KEYS;

function list(state, key) {
    if (!Array.isArray(state[key])) state[key] = [];
    return state[key];
}

function questLabel(summary) {
    return summary?.specific || summary?.label || 'a Restoration quest';
}

/**
 * The quest the player finishes, completed over a view whose active list no longer holds it
 * (handleCompleteQuest takes it off the list first). previewFinish's step 2 and
 * previewActiveQuestReceipts share this, so the card tooltip and the sheet's first line agree.
 */
function completeClickedQuest(view, quest, { background, wizardSchool, now }) {
    return computeQuestCompletion({ ...quest, dateCompleted: undefined }, { stateAdapter: view, background, wizardSchool, now });
}

/**
 * What each active quest pays if the player finishes its book from that quest now: the receipt
 * the Finished sheet shows for it (and completion stores). For the active quest cards' tooltip.
 *
 * One deep copy of the state per call; each quest gets a view over that copy with its own active
 * list, as previewFinish's step 2 builds it. The core only reads the rest of the copy.
 *
 * @param {Object} stateAdapter - the live StateAdapter (never written)
 * @param {{ background?: string, wizardSchool?: string, now?: Date }} [inputs] - readKeeperInputs()
 * @returns {Array<Object|null>} receipts, aligned with getActiveAssignments(); null where the core threw
 */
export function previewActiveQuestReceipts(stateAdapter, inputs = {}) {
    const { background = '', wizardSchool = '', now = new Date() } = inputs;
    const active = stateAdapter.getActiveAssignments() || [];
    if (active.length === 0) return [];
    const shared = createStateView(stateAdapter).state;
    const copies = list(shared, K.ACTIVE_ASSIGNMENTS);
    return copies.map((quest) => {
        if (!quest) return null;
        try {
            const view = createStateView(stateAdapter, {
                state: { ...shared, [K.ACTIVE_ASSIGNMENTS]: copies.filter(q => q !== quest) }
            });
            return completeClickedQuest(view, quest, { background, wizardSchool, now }).receipt || null;
        } catch (error) {
            console.warn('Failed to preview quest reward:', error);
            return null;
        }
    });
}

/**
 * @typedef {Object} FinishPreview
 * @property {Array<{ questId: string, summary: Object, rewards: Object, receipt: Object, blocked: Object|null }>} quests
 * @property {{ id: string|null, title: string, reward: Object|null, isNewBook: boolean, capped: boolean, alreadyCompleted: boolean }|null} book
 * @property {{ xp: number, dollars: number, blueprints: number, blueprintCost: number, items: string[] }} totals
 * @property {Array<{ label: string, xp: number, dollars: number }>} extras - what restored projects and wings pay
 * @property {Array<{ kind: string, text: string }>} warnings
 * @property {boolean} marksHouseholdRead
 * @property {boolean} canComplete
 * @property {boolean} missing - the quest id is not active
 */

/**
 * @param {Object} stateAdapter - the live StateAdapter (never written)
 * @param {string} questId - the active quest the player is finishing
 * @param {{ tags?: string[], buffs?: string[] }} [edits] - unsaved tags (the book's, as Complete will
 *   save them) and bonus cards (the quest's)
 * @param {{ background?: string, wizardSchool?: string, level?: number, booksThisMonth?: number,
 *   completedBooksSet?: Set<string>, now?: Date }} [inputs] - readKeeperInputs() + readBookPayoutInputs()
 * @returns {FinishPreview}
 */
export function previewFinish(stateAdapter, questId, edits = {}, inputs = {}) {
    const {
        background = '',
        wizardSchool = '',
        level = 1,
        booksThisMonth = 0,
        completedBooksSet = new Set(),
        now = new Date()
    } = inputs;
    const nowIso = now.toISOString();

    const result = {
        quests: [],
        book: null,
        totals: { xp: 0, dollars: 0, blueprints: 0, blueprintCost: 0, items: [] },
        extras: [],
        warnings: [],
        marksHouseholdRead: false,
        canComplete: false,
        missing: false
    };

    const original = (stateAdapter.getActiveAssignments() || []).find(q => q && q.id != null && String(q.id) === String(questId));
    if (!original) {
        result.missing = true;
        return result;
    }

    // 1. The view. Edited tags apply to the quest's book, normalised the way updateBook stores them.
    const editedBookId = typeof original.bookId === 'string' && original.bookId ? original.bookId : null;
    const editedTags = Array.isArray(edits.tags) ? withoutTypeDerivedTags(edits.tags.filter(t => typeof t === 'string')) : null;
    let view = null;
    view = createStateView(stateAdapter, {
        getBook: (id) => {
            const book = stateAdapter.getBook.call(view, id);
            return book && editedTags && id === editedBookId ? { ...book, tags: [...editedTags] } : book;
        }
    });
    const state = view.state;
    const getBook = (id) => view.getBook(id);

    /** The scratch-state writes updateCurrency makes for a reward (items and buffs only; XP and dollars are totals). */
    const applyRewardItems = (rewards) => {
        const items = Array.isArray(rewards?.items) ? rewards.items : [];
        if (items.length === 0) return;
        for (const itemName of items) {
            const target = classifyRewardItem(itemName, data);
            if (target?.kind === 'buff') list(state, K.TEMPORARY_BUFFS).push(target.entry);
            else if (target?.kind === 'item') list(state, K.INVENTORY_ITEMS).push(target.item);
        }
        for (const buffName of detectTemporaryBuffsInText(items.join(' '), list(state, K.TEMPORARY_BUFFS), data.temporaryBuffs)) {
            list(state, K.TEMPORARY_BUFFS).push(temporaryBuffEntry(buffName, data.temporaryBuffs[buffName]));
        }
    };

    const addToTotals = (rewards) => {
        if (rewards?.xp > 0) result.totals.xp += rewards.xp;
        if (rewards?.dollars > 0) result.totals.dollars += rewards.dollars;
    };

    const addExtra = (label, { xp, dollars }) => {
        if (!(xp > 0 || dollars > 0)) return;
        result.extras.push({ label, xp, dollars });
        addToTotals({ xp, dollars });
    };

    /** handleRestorationProjectCompletion's writes once the quest is not blocked. */
    const applyRestoration = (quest) => {
        if (quest.type !== RESTORATION_QUEST_TYPE) return;
        const projectId = quest.restorationData?.projectId;
        if (!projectId || !data.restorationProjects?.[projectId]) return;
        const cost = quest.restorationData?.cost || 0;
        if (cost > 0) {
            state[K.DUSTY_BLUEPRINTS] = (Number(state[K.DUSTY_BLUEPRINTS]) || 0) - cost;
            result.totals.blueprintCost += cost;
        }
        const projects = list(state, K.COMPLETED_RESTORATION_PROJECTS);
        if (!projects.includes(projectId)) {
            projects.push(projectId);
            const { name, reward } = data.restorationProjects[projectId];
            addExtra(`Project restored: ${name}`, projectPayout(reward));
        }
        const wingId = wingCompletedBy(projectId, projects, quest.restorationData?.wingId);
        const wings = list(state, K.COMPLETED_WINGS);
        if (wingId && !wings.includes(wingId)) {
            wings.push(wingId);
            const name = data.wingsById?.get?.(wingId)?.name || quest.restorationData?.wingName || `Wing ${wingId}`;
            addExtra(`Wing restored: ${name}`, wingPayout(wingId));
        }
    };

    /** After the quest is stored: blueprints, use-count charges, then currency (reward items). */
    const applyPaidQuest = (quest) => {
        const blueprints = Number(quest.rewards?.blueprints) || 0;
        if (blueprints > 0) {
            state[K.DUSTY_BLUEPRINTS] = (Number(state[K.DUSTY_BLUEPRINTS]) || 0) + blueprints;
            result.totals.blueprints += blueprints;
        }
        const spent = spendUseCountBuffs(list(state, K.TEMPORARY_BUFFS), quest.buffs || [], catalogUseCount);
        if (spent.changed) state[K.TEMPORARY_BUFFS] = spent.buffs;
        for (const name of spent.spent) {
            result.warnings.push({ kind: 'last-use', text: `Uses your last ${name}` });
        }
        addToTotals(quest.rewards);
        if (Array.isArray(quest.rewards?.items)) result.totals.items.push(...quest.rewards.items);
        applyRewardItems(quest.rewards);
    };

    const record = (quest, blocked) => {
        const summary = describeQuest(quest, { getBook });
        result.quests.push({
            questId: quest.id,
            summary,
            rewards: quest.rewards,
            receipt: quest.receipt,
            blocked
        });
        return summary;
    };

    // 2. The clicked quest, with the sheet's bonus cards, leaves the active list.
    const active = list(state, K.ACTIVE_ASSIGNMENTS);
    const index = active.findIndex(q => q && q.id != null && String(q.id) === String(questId));
    const stored = active.splice(index, 1)[0];
    const quest = { ...stored, buffs: Array.isArray(edits.buffs) ? [...edits.buffs] : stored.buffs };

    const bookName = questBookName(quest, getBook);
    if (!bookName) {
        // handleCompleteQuest refuses a quest without a book
        result.warnings.push({ kind: 'no-book', text: 'Link a book to this quest before finishing it.' });
        return result;
    }

    const clicked = completeClickedQuest(view, quest, { background, wizardSchool, now });
    const clickedQuest = clicked.completedQuest;
    if (clicked.blocked) {
        const { needed, cost, have } = clicked.blocked;
        record(clickedQuest, clicked.blocked);
        result.warnings.push({
            kind: 'restoration',
            text: `You need ${needed} more Dusty Blueprints. (Cost: ${cost}, You have: ${have})`
        });
        return result;
    }

    // 3. The real path's writes for the clicked quest.
    applyRestoration(clickedQuest);
    if (clickedQuest.bookId && clickedQuest.id) {
        const plan = view.planQuestLink(clickedQuest.bookId, clickedQuest.id);
        if (plan?.changed) state[K.BOOKS][clickedQuest.bookId] = { ...state[K.BOOKS][clickedQuest.bookId], links: plan.links };
    }
    list(state, K.COMPLETED_QUESTS).push(clickedQuest);
    record(clickedQuest, null);
    applyPaidQuest(clickedQuest);
    // Temporary buffs named in the clicked quest's notes (autoDetectTemporaryBuffsFromText)
    if (clickedQuest.notes) {
        for (const buffName of detectTemporaryBuffsInText(clickedQuest.notes, list(state, K.TEMPORARY_BUFFS))) {
            list(state, K.TEMPORARY_BUFFS).push(temporaryBuffEntry(buffName, data.temporaryBuffs[buffName]));
        }
    }

    // 4–5. The book (completeQuestBook).
    const book = clickedQuest.bookId ? getBook(clickedQuest.bookId) : null;
    if (book) {
        if (book.status === 'completed') {
            result.book = { id: book.id, title: book.title, reward: null, isNewBook: false, capped: false, alreadyCompleted: true };
            result.warnings.push({ kind: 'already-completed', text: 'This book was already finished; no book XP' });
        } else {
            cascade(book);
            payBook(getBook(book.id) || book, book.id);
        }
    } else {
        // Legacy title-only quest: paid by title once a month
        payBook({ title: bookName, pageCount: clickedQuest.pageCount, pageCountRaw: clickedQuest.pageCountRaw }, null);
    }

    result.marksHouseholdRead = Boolean(book) && isShelfRecord(book) && !result.book?.alreadyCompleted;
    result.canComplete = true;
    return result;

    /** markBookComplete, then completeMovedQuestFromBook for each quest it moved. */
    function cascade(bookRecord) {
        const bookId = bookRecord.id;
        state[K.BOOKS][bookId] = { ...state[K.BOOKS][bookId], status: 'completed', dateCompleted: nowIso };
        const originalLinks = new Set((getBook(bookId)?.links?.questIds || []).map(id => String(id)));
        const movedIds = [];
        // Move one at a time, linking each before the next (as markBookComplete does)
        for (;;) {
            const [next] = findBookQuests(list(state, K.ACTIVE_ASSIGNMENTS), { id: bookId, links: { questIds: [...originalLinks] } });
            if (!next) break;
            const activeList = list(state, K.ACTIVE_ASSIGNMENTS);
            activeList.splice(activeList.indexOf(next), 1);
            const rawId = next.id != null ? String(next.id).trim() : '';
            const moved = { ...next, id: rawId || generateQuestId(), dateCompleted: nowIso };
            list(state, K.COMPLETED_QUESTS).push(moved);
            movedIds.push(moved.id);
            if (!originalLinks.has(String(moved.id))) {
                const plan = view.planQuestLink(bookId, moved.id);
                if (plan?.changed) state[K.BOOKS][bookId] = { ...state[K.BOOKS][bookId], links: plan.links };
            }
        }
        for (const movedId of movedIds) {
            const completed = list(state, K.COMPLETED_QUESTS);
            const at = completed.findIndex(q => q && q.id === movedId);
            const moved = completed[at];
            const outcome = computeQuestCompletion(moved, { stateAdapter: view, background, wizardSchool, now });
            const done = outcome.completedQuest;
            if (outcome.blocked) {
                // completeMovedQuestFromBook rolls it back to active; it pays nothing
                completed.splice(at, 1);
                list(state, K.ACTIVE_ASSIGNMENTS).push(moved);
                const summary = record(done, outcome.blocked);
                result.warnings.push({
                    kind: 'cascade-restoration',
                    text: `The book will be marked finished, but ${questLabel(summary)} needs ${outcome.blocked.needed} more blueprints and stays active`
                });
                continue;
            }
            applyRestoration(done);
            completed[at] = done;
            record(done, null);
            applyPaidQuest(done);
        }
    }

    /** payBookCompletion. */
    function payBook(bookForPayout, bookId) {
        const plan = planBookPayout({ book: bookForPayout, level, booksThisMonth, completedBooksSet });
        result.book = {
            id: bookId,
            title: bookForPayout.title,
            reward: plan.reward,
            isNewBook: plan.isNewBook,
            capped: plan.capped,
            alreadyCompleted: false
        };
        if (plan.capped) {
            result.warnings.push({ kind: 'cap', text: `Book XP: none, ${MAX_REWARDED_BOOKS_PER_MONTH} books already paid this month` });
        }
        if (plan.reward) addToTotals(plan.reward);
    }
}
