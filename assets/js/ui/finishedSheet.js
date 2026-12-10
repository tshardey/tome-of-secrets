/**
 * The Finished sheet (spec §3): finishing a book from Today, a Quests card or ＋.
 *
 * It shows the book's tags as chips (removable; Edit › opens the tag sheet), the player's-choice
 * bonuses as toggle chips, and a live "You'll get" preview. The preview is previewFinish() — the
 * shared completion core run over a read-only state view — never an estimate of its own.
 *
 * Nothing is saved until Complete. Complete writes the edits first (the book's tags, then the
 * quest's bonus cards), closes the sheet and runs the normal completion
 * (QuestController.handleCompleteQuest). Cancel, ✕, Escape or a backdrop tap discard the edits;
 * while there are edits, the backdrop doesn't close the sheet.
 *
 * The sheet is keyed by quest id, never by list index: the active list can change under it.
 *
 * Markup: #finished-sheet in _includes/shell/sheets.html.
 */
import { Sheet } from './Sheet.js';
import { openTagSheet } from './tagSheet.js';
import { createTagChip, applyTagPickerChanges, pickerTagIds } from '../utils/tagPicker.js';
import { previewFinish } from '../services/finishPreview.js';
import { readKeeperInputs } from '../services/completionCore.js';
import { readBookPayoutInputs } from '../character-sheet/bookCompletionFlow.js';
import { listQuestBonusCards, classifyBonusCardState, buildQuestBuffs } from '../services/questBonusCards.js';
import { STORAGE_KEYS } from '../character-sheet/storageKeys.js';
import { STATE_EVENTS } from '../character-sheet/stateAdapter.js';
import * as data from '../character-sheet/data.js';
import { effectiveBookTags, derivedTagIdsForType, withoutTypeDerivedTags } from '../utils/bookTagRules.js';
import { getBookPageCount } from '../utils/bookPageCount.js';
import { getApplicableTagIds } from '../utils/applicableTagIds.js';
import { buildEffectContext } from '../services/effectContext.js';
import { isShelfRecord, syncShelfTags } from '../services/ShelfBookService.js';
import { describeQuest } from '../viewModels/questSummary.js';
import { getEffectiveQuestCoverUrl } from '../character-sheet/ui.js';
import { formatCents } from '../services/FundLedgerService.js';

const REFRESH_EVENTS = [
    STATE_EVENTS.ACTIVE_ASSIGNMENTS_CHANGED,
    STATE_EVENTS.BOOKS_CHANGED,
    STATE_EVENTS.TEMPORARY_BUFFS_CHANGED,
    STATE_EVENTS.EQUIPPED_ITEMS_CHANGED,
    STATE_EVENTS.DUSTY_BLUEPRINTS_CHANGED
];

let instance = null;

/**
 * Open the Finished sheet for an active quest.
 * @param {string} questId
 * @param {HTMLElement} [trigger] - focus returns here on close
 */
export function openFinishedSheet(questId, trigger) {
    if (instance) instance.open(questId, trigger);
}

function sameSet(a, b) {
    const left = new Set(a || []);
    const right = new Set(b || []);
    return left.size === right.size && [...left].every(x => right.has(x));
}

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
}

function tagDefinition(id) {
    return (data.bookTags || []).find(tag => tag && tag.id === id) || { id, label: id };
}

function money(dollars) {
    return formatCents(Math.round((Number(dollars) || 0) * 100));
}

/** "+15 XP · +$15.00 · +3 blueprints" for a reward-like object. */
function rewardSummary({ xp = 0, dollars = 0, blueprints = 0 } = {}) {
    const parts = [];
    if (xp) parts.push(`${xp > 0 ? '+' : ''}${xp} XP`);
    if (dollars) parts.push(`${dollars > 0 ? '+' : '−'}${money(Math.abs(dollars))}`);
    if (blueprints) parts.push(`${blueprints > 0 ? '+' : ''}${blueprints} blueprint${Math.abs(blueprints) === 1 ? '' : 's'}`);
    return parts.join(' · ') || 'Nothing';
}

/**
 * @param {Object} deps
 * @param {Object} deps.questController - handleCompleteQuest(index)
 * @param {Object} deps.stateAdapter
 * @param {Set<string>} deps.completedBooksSet - titles already counted this month (read only here)
 * @param {() => Object|null} [deps.getLibraryCatalog] - the household library, for the shelf tag sync
 * @param {HTMLFormElement|null} [deps.form]
 * @returns {{ open: (questId: string, trigger?: HTMLElement) => void, close: () => void, sheet: Sheet }|null}
 */
export function createFinishedSheet({ questController, stateAdapter, completedBooksSet, getLibraryCatalog = () => null, form = null }) {
    const root = document.getElementById('finished-sheet');
    if (!root) return null;

    const q = (selector) => root.querySelector(selector);
    const bookEl = q('[data-finished-book]');
    const noticeEl = q('[data-finished-notice]');
    const tagsEl = q('[data-finished-tags]');
    const editTagsBtn = q('[data-finished-edit-tags]');
    const bonusesEl = q('[data-finished-bonuses]');
    const totalEl = q('[data-finished-total]');
    const previewEl = q('[data-finished-preview]');
    const warningsEl = q('[data-finished-warnings]');
    const completeBtn = q('[data-finished-complete]');

    let session = null;
    const unsubscribers = [];

    const sheet = new Sheet(root, {
        onClose: () => {
            // Closing without Complete discards the edits: nothing was written
            while (unsubscribers.length) unsubscribers.pop()();
            session = null;
        }
    });

    const activeQuests = () => stateAdapter.getActiveAssignments() || [];
    const indexOfQuest = (questId) => activeQuests().findIndex(q2 => q2 && q2.id != null && String(q2.id) === String(questId));
    const currentQuest = () => (session ? activeQuests()[indexOfQuest(session.questId)] || null : null);
    const currentBook = () => (session?.bookId ? stateAdapter.getBook(session.bookId) : null);

    function applicableTags() {
        try {
            return getApplicableTagIds(buildEffectContext(stateAdapter, form), data) || new Set();
        } catch (error) {
            console.warn('[FinishedSheet] applicable tags unavailable:', error?.name || 'unknown');
            return new Set();
        }
    }

    // --- The edits (shared by the preview and Complete, so they can't disagree) -------------

    const tagsChanged = () => Boolean(session?.bookId) && !sameSet(session.openedTags, session.workingTags);

    /** The book's tags as Complete will save them, or undefined when the tags are untouched. */
    function nextTags() {
        const book = currentBook();
        if (!book || !tagsChanged()) return undefined;
        return applyTagPickerChanges(book.tags || [], session.openedTags, session.workingTags);
    }

    /** The tags the book will be evaluated with (stored + type-derived). */
    function evaluatedTags() {
        const book = currentBook();
        if (!book) return null;
        return effectiveBookTags({ ...book, tags: nextTags() ?? book.tags ?? [] });
    }

    function bonusCards() {
        const { background } = readKeeperInputs(document);
        return listQuestBonusCards(stateAdapter.state, { background });
    }

    /** The quest's bonus cards as Complete will save them, or undefined when untouched. */
    function nextBuffs() {
        if (!session?.bonusesTouched) return undefined;
        const book = currentBook();
        // No library book: nothing to classify against, so the selected cards are kept as chosen
        // (the drawer's convention: undefined tags = keep the selection)
        return buildQuestBuffs(bonusCards(), [...session.selected], evaluatedTags() ?? undefined, getBookPageCount(book));
    }

    const isDirty = () => tagsChanged() || Boolean(session?.bonusesTouched && !sameSet(nextBuffs(), currentQuest()?.buffs));

    function preview() {
        const edits = {};
        const tags = nextTags();
        const buffs = nextBuffs();
        if (tags !== undefined) edits.tags = tags;
        if (buffs !== undefined) edits.buffs = buffs;
        return previewFinish(stateAdapter, session.questId, edits, {
            ...readKeeperInputs(document),
            ...readBookPayoutInputs(document),
            completedBooksSet,
            now: new Date()
        });
    }

    // --- Rendering ------------------------------------------------------------------------

    function renderBook(quest) {
        bookEl.textContent = '';
        if (!quest) return;
        const summary = describeQuest(quest, { getBook: (id) => stateAdapter.getBook(id) });
        const cover = getEffectiveQuestCoverUrl(quest);
        if (cover) {
            const img = el('img', 'finished-sheet__cover');
            img.src = cover;
            img.alt = '';
            img.loading = 'lazy';
            bookEl.appendChild(img);
        } else {
            bookEl.appendChild(el('div', 'finished-sheet__cover finished-sheet__cover--empty', '📖'));
        }
        const text = el('div', 'finished-sheet__book-text');
        text.appendChild(el('p', 'finished-sheet__title', summary.book || 'Untitled book'));
        const questLine = [summary.typeIcon, summary.specific || summary.typeLabel].filter(Boolean).join(' ');
        if (questLine) text.appendChild(el('p', 'finished-sheet__quest', questLine));
        const pages = getBookPageCount(currentBook());
        if (pages) text.appendChild(el('p', 'finished-sheet__pages', `${pages} pages`));
        bookEl.appendChild(text);
    }

    function renderTags() {
        tagsEl.textContent = '';
        const book = currentBook();
        editTagsBtn.hidden = !book;
        if (!book) {
            tagsEl.appendChild(el('p', 'finished-sheet__empty', 'This quest has no library book, so it has no tags.'));
            return;
        }
        const rewarding = applicableTags();
        const derived = derivedTagIdsForType(book.type);
        for (const id of derived) {
            const chip = createTagChip(tagDefinition(id), { pressed: false, rewarding: rewarding.has(id), readOnly: true });
            chip.removeAttribute('aria-pressed');
            chip.classList.add('tag-chip--static');
            tagsEl.appendChild(chip);
        }
        for (const id of session.workingTags) {
            const def = tagDefinition(id);
            const chip = createTagChip(def, { pressed: false, rewarding: rewarding.has(id) });
            chip.removeAttribute('aria-pressed');
            chip.classList.add('tag-chip--removable');
            chip.setAttribute('aria-label', `Remove tag ${def.label || id}${rewarding.has(id) ? ' (rewarded)' : ''}`);
            const x = el('span', 'tag-chip__remove', '×');
            x.setAttribute('aria-hidden', 'true');
            chip.appendChild(x);
            chip.addEventListener('click', () => {
                session.workingTags = session.workingTags.filter(tag => tag !== id);
                refresh({ focusSelector: '[data-finished-edit-tags]' });
            });
            tagsEl.appendChild(chip);
        }
        if (derived.length === 0 && session.workingTags.length === 0) {
            tagsEl.appendChild(el('p', 'finished-sheet__empty', 'No tags yet.'));
        }
    }

    function renderBonuses() {
        bonusesEl.textContent = '';
        const tags = evaluatedTags();
        const pages = getBookPageCount(currentBook());
        // Player's-choice bonuses only; tag and page-count bonuses are automatic (in the preview)
        const subjective = bonusCards().filter(card => classifyBonusCardState(card, tags ?? [], pages) === 'subjective');
        if (subjective.length === 0) {
            bonusesEl.appendChild(el('p', 'finished-sheet__empty', "No player's-choice bonuses right now."));
            return;
        }
        subjective.forEach((card, index) => {
            const chip = el('button', 'tag-chip bonus-chip');
            chip.dataset.index = String(index);
            chip.type = 'button';
            chip.dataset.value = card.value;
            chip.setAttribute('aria-pressed', session.selected.has(card.value) ? 'true' : 'false');
            chip.appendChild(el('span', 'tag-chip__label', card.label || card.name));
            if (card.description) chip.title = card.description;
            chip.addEventListener('click', () => {
                if (session.selected.has(card.value)) session.selected.delete(card.value);
                else session.selected.add(card.value);
                // Back where it started: untouched again, so the stored cards are kept as they are
                session.bonusesTouched = !sameSet(session.selected, session.initialSelected);
                refresh({ focusSelector: `.bonus-chip[data-index="${index}"]` });
            });
            bonusesEl.appendChild(chip);
        });
    }

    function receiptRows(list, receipt) {
        if (!receipt) return;
        const base = receipt.base || {};
        list.appendChild(el('li', 'finished-sheet__row', `Base: ${rewardSummary(base)}`));
        for (const modifier of receipt.modifiers || []) {
            const row = el('li', 'finished-sheet__row finished-sheet__row--modifier');
            row.appendChild(el('span', 'finished-sheet__source', modifier.source));
            row.appendChild(el('span', 'finished-sheet__desc', modifier.description));
            list.appendChild(row);
        }
    }

    function renderPreview(p) {
        previewEl.textContent = '';
        warningsEl.textContent = '';

        for (const item of p.quests) {
            const block = el('div', 'finished-sheet__block' + (item.blocked ? ' finished-sheet__block--blocked' : ''));
            const line = [item.summary.typeIcon, item.summary.specific || item.summary.typeLabel].filter(Boolean).join(' ');
            block.appendChild(el('p', 'finished-sheet__block-title', line || 'Quest'));
            if (item.blocked) {
                block.appendChild(el('p', 'finished-sheet__block-note', `Stays active: needs ${item.blocked.needed} more blueprints`));
            } else {
                const rows = el('ul', 'finished-sheet__rows');
                receiptRows(rows, item.receipt);
                rows.appendChild(el('li', 'finished-sheet__row finished-sheet__row--total', rewardSummary(item.rewards)));
                block.appendChild(rows);
            }
            previewEl.appendChild(block);
        }

        for (const extra of p.extras) {
            const block = el('div', 'finished-sheet__block');
            block.appendChild(el('p', 'finished-sheet__block-title', extra.label));
            block.appendChild(el('p', 'finished-sheet__row', rewardSummary(extra)));
            previewEl.appendChild(block);
        }

        if (p.book) {
            const block = el('div', 'finished-sheet__block finished-sheet__block--book');
            block.appendChild(el('p', 'finished-sheet__block-title', `📖 ${p.book.title || 'The book'}`));
            const rows = el('ul', 'finished-sheet__rows');
            if (p.book.reward) {
                const receipt = p.book.reward.receipt || {};
                rows.appendChild(el('li', 'finished-sheet__row', `Book finished: +${receipt.base?.xp ?? p.book.reward.xp} XP`));
                for (const modifier of receipt.modifiers || []) {
                    if (modifier.type === 'system') continue;
                    const row = el('li', 'finished-sheet__row finished-sheet__row--modifier');
                    row.appendChild(el('span', 'finished-sheet__source', modifier.source));
                    row.appendChild(el('span', 'finished-sheet__desc', modifier.description));
                    rows.appendChild(row);
                }
            } else if (p.book.alreadyCompleted) {
                rows.appendChild(el('li', 'finished-sheet__row', 'Already finished; no book XP'));
            } else if (p.book.capped) {
                rows.appendChild(el('li', 'finished-sheet__row', 'No book XP: this month’s books are all paid'));
            } else if (!p.book.isNewBook) {
                rows.appendChild(el('li', 'finished-sheet__row', 'Book XP already paid for this title this month'));
            }
            block.appendChild(rows);
            previewEl.appendChild(block);
        }

        if (p.marksHouseholdRead) {
            previewEl.appendChild(el('p', 'finished-sheet__household', 'Also marks it read in your household library'));
        }

        const blueprintNet = p.totals.blueprints - p.totals.blueprintCost;
        const total = rewardSummary({ xp: p.totals.xp, dollars: p.totals.dollars, blueprints: blueprintNet });
        const items = p.totals.items.length ? ` · ${p.totals.items.join(', ')}` : '';
        totalEl.textContent = p.quests.length || p.book ? `Total: ${total}${items}` : '';

        for (const warning of p.warnings) {
            const li = el('li', `finished-sheet__warning finished-sheet__warning--${warning.kind}`, warning.text);
            warningsEl.appendChild(li);
        }
    }

    function showGone() {
        // The notice region stays in the DOM (role="status"); filling it is what gets announced
        noticeEl.hidden = false;
        if (noticeEl.textContent !== 'This quest is no longer active') noticeEl.textContent = 'This quest is no longer active';
        completeBtn.disabled = true;
        editTagsBtn.disabled = true;
        root.querySelectorAll('[data-finished-tags] button, [data-finished-bonuses] button').forEach((button) => { button.disabled = true; });
        totalEl.textContent = '';
        previewEl.textContent = '';
        warningsEl.textContent = '';
    }

    /**
     * Re-render from the session and live state. Keeps keyboard focus on the control the
     * player used when it re-renders (chips are rebuilt).
     */
    function refresh({ focusSelector = null } = {}) {
        if (!session) return;
        // A background re-render rebuilds the chips: keep focus on the same chip if it had it
        if (!focusSelector) {
            const active = document.activeElement;
            if (active && root.contains(active) && active.matches('.tag-chip, .bonus-chip')) {
                if (active.dataset.tag) focusSelector = `[data-finished-tags] .tag-chip[data-tag="${active.dataset.tag}"]`;
                else if (active.dataset.index) focusSelector = `.bonus-chip[data-index="${active.dataset.index}"]`;
            }
        }
        const quest = currentQuest();
        renderBook(quest || session.lastQuest);
        if (!quest) {
            showGone();
            return;
        }
        session.lastQuest = quest;
        noticeEl.hidden = true;
        noticeEl.textContent = '';
        editTagsBtn.disabled = false;
        renderTags();
        renderBonuses();
        const p = preview();
        renderPreview(p);
        completeBtn.disabled = session.completing || !p.canComplete;
        // A dirty sheet doesn't close on a stray backdrop tap
        sheet.dismissOnBackdrop = !isDirty();
        if (focusSelector) {
            const target = root.querySelector(focusSelector);
            if (target) target.focus();
        }
    }

    function open(questId, trigger) {
        const index = indexOfQuest(questId);
        if (index < 0) return;
        const quest = activeQuests()[index];
        const bookId = typeof quest.bookId === 'string' && quest.bookId ? quest.bookId : null;
        const book = bookId ? stateAdapter.getBook(bookId) : null;
        // Type-derived ids are never stored on a book; they show as fixed chips
        const openedTags = withoutTypeDerivedTags(book?.tags || []);
        const cards = bonusCards();
        const tags = book ? effectiveBookTags(book) : null;
        const pages = getBookPageCount(book);
        const selected = new Set((quest.buffs || []).filter(value =>
            cards.some(card => card.value === value && classifyBonusCardState(card, tags ?? [], pages) === 'subjective')));
        session = {
            questId: String(questId),
            bookId: book ? bookId : null,
            openedTags,
            workingTags: [...openedTags],
            selected,
            initialSelected: new Set(selected),
            bonusesTouched: false,
            completing: false,
            lastQuest: quest
        };
        while (unsubscribers.length) unsubscribers.pop()();
        for (const event of REFRESH_EVENTS) {
            unsubscribers.push(stateAdapter.on(event, () => refresh()));
        }
        refresh();
        if (!sheet.isOpen) sheet.open(trigger);
    }

    editTagsBtn.addEventListener('click', async () => {
        if (!session) return;
        const book = currentBook();
        if (!book) return;
        const ownSession = session;
        const picked = await openTagSheet({
            selected: ownSession.workingTags,
            applicable: applicableTags(),
            readOnly: new Set(derivedTagIdsForType(book.type)),
            trigger: editTagsBtn
        });
        if (picked && session === ownSession) {
            // A diff against what the picker offered: ids it doesn't offer (unknown legacy ids) stay
            const offered = new Set(pickerTagIds());
            session.workingTags = applyTagPickerChanges(
                session.workingTags,
                session.workingTags.filter(id => offered.has(id)),
                picked
            );
            refresh();
        }
    });

    completeBtn.addEventListener('click', () => {
        if (!session || session.completing) return;
        session.completing = true;
        completeBtn.disabled = true;

        const questId = session.questId;
        const p = preview();
        if (!p.canComplete || indexOfQuest(questId) < 0) {
            session.completing = false;
            refresh();
            return;
        }

        // 1. The book's tags, then the household sync for a shelf book (unawaited, guarded)
        const tags = nextTags();
        const book = currentBook();
        if (book && tags !== undefined) {
            stateAdapter.updateBook(book.id, { tags });
            const catalog = getLibraryCatalog();
            if (catalog && isShelfRecord(book)) {
                Promise.resolve(syncShelfTags(stateAdapter, book.id, catalog))
                    .catch((error) => console.warn('[FinishedSheet] tag sync failed:', error?.name || 'unknown'));
            }
        }
        // 2. The quest's bonus cards
        const buffs = nextBuffs();
        if (buffs !== undefined && indexOfQuest(questId) >= 0) {
            stateAdapter.updateQuest(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, indexOfQuest(questId), { buffs });
        }
        // 3. Close, then complete through the one real path
        sheet.close();
        const index = indexOfQuest(questId);
        if (index >= 0) questController.handleCompleteQuest(index);
    });

    instance = { open, close: () => sheet.close(), sheet, refresh };
    return instance;
}
