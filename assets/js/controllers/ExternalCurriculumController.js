/**
 * ExternalCurriculumController - Handles External Curriculum tab: curriculums, categories, prompts
 *
 * - Add Curriculum: inline form
 * - For each curriculum: editable name, add category, list of categories
 * - For each category: editable name, "Add Prompts" textarea (batch, one per line), list of prompts
 * - Each prompt: text, linked book (book selector), completed badge, mark complete, delete
 * - Delete curriculum / category / prompt buttons; a curriculum or category asks first
 */

import { BaseController } from './BaseController.js';
import { STATE_EVENTS } from '../character-sheet/stateAdapter.js';
import { escapeHtml } from '../utils/sanitize.js';
import { createBookSelector } from '../utils/bookSelector.js';
import { resolveLibraryCatalog } from '../services/LibraryCatalogService.js';
import { searchBooks } from '../services/BookMetadataService.js';
import { plural, trimOrEmpty } from '../utils/helpers.js';
import { isPanelCollapsed, setPanelCollapsed } from '../character-sheet/collapsiblePanels.js';
import { confirmDialog } from '../ui/confirmDialog.js';
import { isTap, returnFocus } from '../ui/returnFocus.js';

/** COLLAPSED_PANELS entry for one curriculum card; the prefix keeps it apart from fixed panel ids. */
export function curriculumCollapseKey(curriculumId) {
    return `curriculum:${curriculumId}`;
}

function escapeAttr(s) {
    if (s == null) return '';
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/** The nested items of the list, innermost first when used with closest(). */
const LIST_ITEMS = '.curriculum-prompt-row, .curriculum-category-block, .curriculum-card';

/** What a screen reader calls a curriculum's or category's header. */
function headerLabel(kind, name) {
    return `${kind}: ${name || 'unnamed'}`;
}

/** Longest name the delete dialog shows, so its buttons stay on a phone's screen. */
const MAX_DIALOG_NAME = 80;

/**
 * The dialog asking to delete a curriculum or category: which one, and what goes with it.
 * @param {'curriculum' | 'category'} kind
 * @param {object} item the curriculum or category
 */
export function deleteDialog(kind, item) {
    const letters = [...(item.name || '').trim()];
    const name = letters.length > MAX_DIALOG_NAME ? `${letters.slice(0, MAX_DIALOG_NAME).join('').trimEnd()}…` : letters.join('');
    const categories = kind === 'category' ? [item] : Object.values(item.categories || {});
    const prompts = categories.flatMap((category) => Object.values(category.prompts || {}));

    let contents = [];
    if (item.type === 'book-club') {
        if (prompts.length > 0) contents = [`list of ${plural(prompts.length, 'book', 'books')}`];
    } else if (item.type === 'bingo') {
        if (prompts.length > 0) contents = [`board of ${plural(prompts.length, 'prompt', 'prompts')}`];
    } else {
        if (kind === 'curriculum' && categories.length > 0) contents.push(plural(categories.length, 'category', 'categories'));
        if (prompts.length > 0) contents.push(plural(prompts.length, 'prompt', 'prompts'));
    }
    const linkedBooks = new Set(prompts.map((prompt) => prompt.bookId).filter(Boolean)).size;

    return {
        title: name ? `Delete ${kind} “${name}”?` : `Delete this unnamed ${kind}?`,
        body: [
            contents.length > 0 ? `This also deletes its ${contents.join(' and ')}.` : 'It is empty.',
            linkedBooks > 0 ? `${linkedBooks === 1 ? 'The linked book stays' : 'Linked books stay'} in your Library.` : '',
            "This can't be undone."
        ].filter(Boolean).join(' '),
        confirmLabel: `Delete ${kind}`,
        cancelLabel: 'Cancel'
    };
}

export class ExternalCurriculumController extends BaseController {
    constructor(stateAdapter, form, dependencies) {
        super(stateAdapter, form, dependencies);
        /** @type {Map<string, ReturnType<typeof createBookSelector>>} keyed by prompt or book club */
        this._bookSelectors = new Map();
        this._savingName = false;
        this._confirmingDelete = false;
    }

    initialize() {
        const form = this.form;
        if (!form) return;

        this.renderCurriculums();

        const addBtn = document.getElementById('external-curriculum-add-btn');
        const nameInput = document.getElementById('external-curriculum-name');
        if (addBtn) {
            this.addEventListener(addBtn, 'click', (e) => {
                e.preventDefault();
                this.handleAddCurriculum();
            });
        }
        if (nameInput) {
            this.addEventListener(nameInput, 'keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    this.handleAddCurriculum();
                }
            });
        }

        form.addEventListener('click', (e) => {
            const addCatBtn = e.target.closest('.curriculum-add-category-btn');
            const addPromptsBtn = e.target.closest('.curriculum-add-prompts-btn');
            const addPromptsToggleBtn = e.target.closest('.curriculum-add-prompts-toggle-btn');
            const collapseBtn = e.target.closest('.curriculum-collapse-toggle');
            const bingoAddBtn = e.target.closest('.curriculum-bingo-add-btn');
            const bingoRandomizeBtn = e.target.closest('.curriculum-bingo-randomize-btn');
            const bingoToggleBtn = e.target.closest('.curriculum-bingo-toggle-btn');
            const markCompleteBtn = e.target.closest('.curriculum-prompt-complete-btn');
            const deleteCurriculumBtn = e.target.closest('.curriculum-delete-curriculum-btn');
            const deleteCategoryBtn = e.target.closest('.curriculum-delete-category-btn');
            const deletePromptBtn = e.target.closest('.curriculum-delete-prompt-btn');
            if (collapseBtn) {
                e.preventDefault();
                const card = collapseBtn.closest('.curriculum-card');
                const curriculumId = card?.dataset.curriculumId;
                if (card && curriculumId) {
                    const isCollapsed = !card.classList.contains('collapsed');
                    setPanelCollapsed(curriculumCollapseKey(curriculumId), isCollapsed);
                    this._applyCardCollapsed(card, isCollapsed);
                }
                return;
            }
            if (bingoAddBtn && bingoAddBtn.dataset.curriculumId) {
                e.preventDefault();
                this.handleBingoAddPrompts(bingoAddBtn.dataset.curriculumId, isTap(e));
                return;
            }
            if (bingoRandomizeBtn && bingoRandomizeBtn.dataset.curriculumId) {
                e.preventDefault();
                this.handleBingoRandomize(bingoRandomizeBtn.dataset.curriculumId);
                return;
            }
            if (bingoToggleBtn && bingoToggleBtn.dataset.curriculumId) {
                e.preventDefault();
                const currId = bingoToggleBtn.dataset.curriculumId;
                const body = this.form?.querySelector(`.curriculum-bingo-controls-body[data-curriculum-id="${escapeAttr(currId)}"]`);
                if (body) {
                    const isHidden = body.style.display === 'none';
                    body.style.display = isHidden ? '' : 'none';
                    bingoToggleBtn.textContent = isHidden ? 'Hide' : 'Show';
                }
                return;
            }
            if (addCatBtn && addCatBtn.dataset.curriculumId) {
                e.preventDefault();
                this.handleAddCategory(addCatBtn.dataset.curriculumId, isTap(e));
                return;
            }
            if (addPromptsToggleBtn && addPromptsToggleBtn.dataset.categoryId) {
                e.preventDefault();
                const block = addPromptsToggleBtn.closest('.curriculum-category-block');
                if (block) {
                    const row = block.querySelector('.curriculum-add-prompts-row');
                    if (row) {
                        const isHidden = row.style.display === 'none' || row.style.display === '';
                        row.style.display = isHidden ? 'block' : 'none';
                    }
                }
                return;
            }
            if (addPromptsBtn && addPromptsBtn.dataset.curriculumId && addPromptsBtn.dataset.categoryId) {
                e.preventDefault();
                this.handleAddPrompts(addPromptsBtn.dataset.curriculumId, addPromptsBtn.dataset.categoryId, isTap(e));
                return;
            }
            if (markCompleteBtn && markCompleteBtn.dataset.promptId) {
                e.preventDefault();
                this.handleMarkPromptComplete(markCompleteBtn.dataset.promptId);
                return;
            }
            if (deleteCurriculumBtn && deleteCurriculumBtn.dataset.curriculumId) {
                e.preventDefault();
                this.handleDeleteCurriculum(deleteCurriculumBtn.dataset.curriculumId);
                return;
            }
            if (deleteCategoryBtn && deleteCategoryBtn.dataset.curriculumId && deleteCategoryBtn.dataset.categoryId) {
                e.preventDefault();
                this.handleDeleteCategory(deleteCategoryBtn.dataset.curriculumId, deleteCategoryBtn.dataset.categoryId);
                return;
            }
            if (deletePromptBtn && deletePromptBtn.dataset.promptId) {
                e.preventDefault();
                this.handleDeletePrompt(deletePromptBtn.dataset.promptId, e.detail === 0);
                return;
            }
        });

        form.addEventListener('change', (e) => {
            const curriculumNameInput = e.target.closest('.curriculum-name-input-inline');
            const categoryNameInput = e.target.closest('.curriculum-category-name-input-inline');
            if (curriculumNameInput && curriculumNameInput.dataset.curriculumId) {
                this.handleCurriculumNameChange(curriculumNameInput.dataset.curriculumId, curriculumNameInput.value);
                return;
            }
            if (categoryNameInput && categoryNameInput.dataset.curriculumId && categoryNameInput.dataset.categoryId) {
                this.handleCategoryNameChange(
                    categoryNameInput.dataset.curriculumId,
                    categoryNameInput.dataset.categoryId,
                    categoryNameInput.value
                );
                return;
            }
        });

        form.addEventListener('blur', (e) => {
            const curriculumNameInput = e.target.closest('.curriculum-name-input-inline');
            const categoryNameInput = e.target.closest('.curriculum-category-name-input-inline');
            if (curriculumNameInput && curriculumNameInput.dataset.curriculumId) {
                this.handleCurriculumNameChange(curriculumNameInput.dataset.curriculumId, curriculumNameInput.value);
                return;
            }
            if (categoryNameInput && categoryNameInput.dataset.curriculumId && categoryNameInput.dataset.categoryId) {
                this.handleCategoryNameChange(
                    categoryNameInput.dataset.curriculumId,
                    categoryNameInput.dataset.categoryId,
                    categoryNameInput.value
                );
                return;
            }
        }, true);

        this.stateAdapter.on(STATE_EVENTS.EXTERNAL_CURRICULUM_CHANGED, () => {
            if (!this._savingName) this.renderCurriculums();
        });
        this.stateAdapter.on(STATE_EVENTS.BOOKS_CHANGED, () => {
            this.renderCurriculums();
        });
    }

    handleAddCurriculum() {
        const nameInput = document.getElementById('external-curriculum-name');
        const name = trimOrEmpty(nameInput?.value);
        if (!name) return;
        const typeSelect = document.getElementById('external-curriculum-type');
        const rawType = typeSelect && typeof typeSelect.value === 'string' ? typeSelect.value : 'prompt';
        const type = rawType === 'book-club' || rawType === 'bingo' ? rawType : 'prompt';
        this.stateAdapter.addCurriculum(name, type);
        if (nameInput) nameInput.value = '';
        if (typeSelect) typeSelect.value = 'prompt';
        this.renderCurriculums();
        this.saveState();
    }

    handleCurriculumNameChange(curriculumId, value) {
        const name = typeof value === 'string' ? value.trim() : '';
        if (!name) {
            // A curriculum needs a name: show the saved one again
            const input = this.form?.querySelector(`.curriculum-name-input-inline[data-curriculum-id="${escapeAttr(curriculumId)}"]`);
            if (input) input.value = this.stateAdapter.getExternalCurriculum()[curriculumId]?.name || '';
            return;
        }
        this._saveName(`curriculum:${curriculumId}`, headerLabel('Curriculum', name), name,
            () => this.stateAdapter.updateCurriculum(curriculumId, { name }));
    }

    /**
     * Saves a name when its field loses focus, updating the header in place. Re-rendering the list here
     * would replace the control the player is moving to: Tab would lose focus, and a click would be lost.
     */
    _saveName(focusKey, label, name, save) {
        this._savingName = true;
        try {
            save();
        } finally {
            this._savingName = false;
        }
        const header = this.form?.querySelector(`[data-focus-key="${escapeAttr(focusKey)}"]`);
        const input = header?.querySelector('input');
        header?.setAttribute('aria-label', label);
        if (input && input.value !== name) input.value = name;
        this.saveState();
    }

    /**
     * After adding from an add row: if focus is still in it, focus its text field, ready for another entry.
     * Not after a tap on the button, which would open the on-screen keyboard again.
     */
    _focusAddField(rowSelector, tapped) {
        const row = this.form?.querySelector(rowSelector);
        if (!tapped && row?.contains(document.activeElement)) returnFocus(row.querySelector('input, textarea'));
    }

    handleAddCategory(curriculumId, tapped = false) {
        const rowSelector = `[data-curriculum-id="${escapeAttr(curriculumId)}"] .curriculum-add-category-row`;
        const wrapper = this.form?.querySelector(rowSelector);
        const input = wrapper?.querySelector('.curriculum-add-category-input');
        const name = trimOrEmpty(input?.value);
        if (!name) return;
        // Before the change, which re-renders the list and keeps the text of a focused field
        if (input) input.value = '';
        this.stateAdapter.addCategory(curriculumId, name);
        this.renderCurriculums();
        this._focusAddField(rowSelector, tapped);
        this.saveState();
    }

    handleCategoryNameChange(curriculumId, categoryId, value) {
        const name = typeof value === 'string' ? value.trim() : '';
        this._saveName(`category:${categoryId}`, headerLabel('Category', name), name,
            () => this.stateAdapter.updateCategory(curriculumId, categoryId, { name }));
    }

    handleAddPrompts(curriculumId, categoryId, tapped = false) {
        const rowSelector = `[data-curriculum-id="${escapeAttr(curriculumId)}"] [data-category-id="${escapeAttr(categoryId)}"] .curriculum-add-prompts-row`;
        const wrapper = this.form?.querySelector(rowSelector);
        const textarea = wrapper?.querySelector('.curriculum-add-prompts-textarea');
        const raw = (textarea?.value || '').trim();
        if (!raw) return;
        const promptTexts = raw.split(/\n/).map((s) => s.trim()).filter(Boolean);
        if (promptTexts.length === 0) return;
        if (textarea) textarea.value = '';
        this.stateAdapter.addPrompts(curriculumId, categoryId, promptTexts);
        this.renderCurriculums();
        // Rendered closed: keep it open, ready for more
        const newRow = this.form?.querySelector(rowSelector);
        if (newRow) newRow.style.display = 'block';
        this._focusAddField(rowSelector, tapped);
        this.saveState();
    }

    _ensureDefaultCategoryId(curriculumId) {
        const data = this.stateAdapter.getExternalCurriculum();
        const curriculum = data[curriculumId];
        if (!curriculum) return null;
        const categories = curriculum.categories || {};
        const ids = Object.keys(categories);
        if (ids.length > 0) return ids[0];
        const created = this.stateAdapter.addCategory(curriculumId, '');
        return created && created.id ? created.id : null;
    }

    handleAddBookClubEntry(curriculumId, bookId) {
        const categoryId = this._ensureDefaultCategoryId(curriculumId);
        if (!categoryId) return;
        const added = this.stateAdapter.addPrompts(curriculumId, categoryId, ['(book)']);
        if (added.length > 0 && bookId) {
            this.stateAdapter.linkBookToPrompt(added[0].id, bookId);
        }
        this.renderCurriculums();
        this.saveState();
    }

    handleBingoAddPrompts(curriculumId, tapped = false) {
        const textarea = this.form?.querySelector(`.curriculum-bingo-add-textarea[data-curriculum-id="${escapeAttr(curriculumId)}"]`);
        const raw = (textarea?.value || '').trim();
        if (!raw) return;
        const promptTexts = raw.split(/\n/).map((s) => s.trim()).filter(Boolean);
        if (promptTexts.length === 0) return;
        if (textarea) textarea.value = '';
        const categoryId = this._ensureDefaultCategoryId(curriculumId);
        if (!categoryId) return;
        const added = this.stateAdapter.addPrompts(curriculumId, categoryId, promptTexts) || [];

        if (added.length > 0) {
            const data = this.stateAdapter.getExternalCurriculum();
            const curriculum = data[curriculumId];
            const existing = Array.isArray(curriculum.boardPromptIds) ? curriculum.boardPromptIds : [];
            const next = [...existing, ...added.map((p) => p.id)];
            this.stateAdapter.updateCurriculum(curriculumId, { boardPromptIds: next });
        }
        this.renderCurriculums();
        this._focusAddField(`.curriculum-bingo-controls-body[data-curriculum-id="${escapeAttr(curriculumId)}"]`, tapped);
        this.saveState();
    }

    handleBingoRandomize(curriculumId) {
        const data = this.stateAdapter.getExternalCurriculum();
        const curriculum = data[curriculumId];
        if (!curriculum) return;
        const categories = curriculum.categories || {};
        const promptIds = [];
        Object.keys(categories).forEach((catId) => {
            const category = categories[catId] || {};
            const prompts = category.prompts || {};
            Object.keys(prompts).forEach((pid) => {
                promptIds.push(pid);
            });
        });
        if (promptIds.length === 0) return;
        const ids = [...promptIds];
        for (let i = ids.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = ids[i];
            ids[i] = ids[j];
            ids[j] = tmp;
        }
        const boardPromptIds = ids.slice(0, 25);
        this.stateAdapter.updateCurriculum(curriculumId, { boardPromptIds });
        this.renderCurriculums();
        this.saveState();
    }

    handleMarkPromptComplete(promptId) {
        const active = document.activeElement;
        const hadFocus = active?.matches('.curriculum-prompt-complete-btn') && active.dataset.promptId === promptId;
        this.stateAdapter.markPromptComplete(promptId);
        this.renderCurriculums();
        // A completed prompt has no complete button: go to its book button, the control before it
        if (hadFocus) this._bookSelectors.get(`prompt:${promptId}`)?.focus();
        this.saveState();
    }

    /**
     * Notes where focus should go if it is on this delete button. Call the returned function after the
     * re-render: it focuses the next row or header of the same kind, else the previous one, else the
     * header around them. Those take focus themselves, since the controls in them can delete, unlink or
     * open the on-screen keyboard.
     */
    _focusNeighbourOfDeleted(buttonSelector, fromKeyboard) {
        const button = document.activeElement;
        if (!button?.matches(buttonSelector)) return () => {};
        const item = button.closest(LIST_ITEMS);
        const neighbour = item.nextElementSibling || item.previousElementSibling || item.parentElement.closest(LIST_ITEMS);
        const key = neighbour && (neighbour.dataset.focusKey || neighbour.querySelector('[data-focus-key]')?.dataset.focusKey);
        return () => {
            const target = (key && this.form?.querySelector(`[data-focus-key="${escapeAttr(key)}"]`))
                || document.getElementById('external-curriculum-list-title');
            if (!target) return;
            target.tabIndex = -1;
            returnFocus(target);
            // Only moves if it is out of view, e.g. a header above a long list. After a click or tap there
            // is no focus outline to explain the jump, so leave the page where it is.
            if (fromKeyboard) target.scrollIntoView?.({ block: 'nearest' });
        };
    }

    /**
     * Asks before deleting a curriculum or category. Afterwards focus is on its delete button again, even if
     * the list re-rendered while the dialog was open.
     * @returns {Promise<{ confirmed: boolean, fromKeyboard?: boolean }>} not confirmed if the item has gone meanwhile
     */
    async _confirmDelete(kind, item, buttonSelector) {
        if (!item || this._confirmingDelete) return { confirmed: false };
        this._confirmingDelete = true;
        let confirmed;
        try {
            confirmed = await confirmDialog(deleteDialog(kind, item));
        } finally {
            this._confirmingDelete = false;
        }
        const button = this.form?.querySelector(buttonSelector);
        if (button) {
            returnFocus(button);
            // The browser shows a focus outline here only if the dialog was answered from the keyboard
            return { confirmed, fromKeyboard: button.matches(':focus-visible') };
        }
        const heading = document.getElementById('external-curriculum-list-title');
        if (heading) heading.tabIndex = -1;
        returnFocus(heading);
        return { confirmed: false };
    }

    async handleDeleteCurriculum(curriculumId) {
        const buttonSelector = `.curriculum-delete-curriculum-btn[data-curriculum-id="${escapeAttr(curriculumId)}"]`;
        const curriculum = this.stateAdapter.getExternalCurriculum()[curriculumId];
        const { confirmed, fromKeyboard } = await this._confirmDelete('curriculum', curriculum, buttonSelector);
        if (!confirmed) return;
        const moveFocus = this._focusNeighbourOfDeleted(buttonSelector, fromKeyboard);
        this.stateAdapter.deleteCurriculum(curriculumId);
        setPanelCollapsed(curriculumCollapseKey(curriculumId), false);
        this.renderCurriculums();
        moveFocus();
        this.saveState();
    }

    async handleDeleteCategory(curriculumId, categoryId) {
        const buttonSelector = `.curriculum-delete-category-btn[data-category-id="${escapeAttr(categoryId)}"]`;
        const category = this.stateAdapter.getExternalCurriculum()[curriculumId]?.categories?.[categoryId];
        const { confirmed, fromKeyboard } = await this._confirmDelete('category', category, buttonSelector);
        if (!confirmed) return;
        const moveFocus = this._focusNeighbourOfDeleted(buttonSelector, fromKeyboard);
        this.stateAdapter.deleteCategory(curriculumId, categoryId);
        this.renderCurriculums();
        moveFocus();
        this.saveState();
    }

    handleDeletePrompt(promptId, fromKeyboard = false) {
        const moveFocus = this._focusNeighbourOfDeleted(`.curriculum-delete-prompt-btn[data-prompt-id="${escapeAttr(promptId)}"]`, fromKeyboard);
        this.stateAdapter.deletePrompt(promptId);
        this.renderCurriculums();
        moveFocus();
        this.saveState();
    }

    renderCurriculums() {
        const keepFocus = this._keepFocusOnSameControl();
        this._destroyBookSelectors();
        const container = document.getElementById('external-curriculum-list');
        if (!container) return;

        const curriculums = this.stateAdapter.getExternalCurriculum();
        const curriculumIds = Object.keys(curriculums);
        if (curriculumIds.length === 0) {
            container.innerHTML = '<p class="curriculum-empty">No curriculums yet. Add one above.</p>';
            return;
        }

        const html = curriculumIds.map((curriculumId) => this._renderCurriculum(curriculums[curriculumId])).join('');
        container.innerHTML = html;

        curriculumIds.forEach((curriculumId) => {
            const curriculum = curriculums[curriculumId];
            const categories = curriculum.categories || {};
            Object.keys(categories).forEach((categoryId) => {
                const category = categories[categoryId];
                const prompts = category.prompts || {};
                Object.keys(prompts).forEach((promptId) => {
                    this._attachBookSelector(container, curriculumId, categoryId, promptId);
                });
            });

            if (curriculum.type === 'book-club') {
                this._attachBookClubAddSelector(container, curriculumId);
            }
        });
        keepFocus();
    }

    /**
     * Notes which control in the list has focus. Call the returned function after the re-render: it
     * focuses the same control, if there still is one, with any text being typed in it.
     */
    _keepFocusOnSameControl() {
        const active = document.activeElement;
        // Linking a book re-renders the list, sometimes before onSelect runs (adding a book does)
        const selectorKey = [...this._bookSelectors].find(([, selector]) => selector.hasFocus())?.[0];
        const focusSelector = () => this._bookSelectors.get(selectorKey)?.focus();
        // In a book selector, only a linked book's buttons outlast a re-render; else go to its first button
        if (selectorKey && !active.matches('.book-selector-tags-btn, .book-selector-unlink')) return focusSelector;

        const item = active?.closest('#external-curriculum-list') && active.closest(`${LIST_ITEMS}, .curriculum-bingo-cell`);
        if (!item) return () => {};
        const { focusKey } = active.dataset;
        const { promptId, categoryId, curriculumId } = item.dataset;
        // Each control has its own curriculum-* class, used once in its prompt, category or card
        const itemSelector = promptId ? `[data-prompt-id="${escapeAttr(promptId)}"]`
            : categoryId ? `.curriculum-category-block[data-category-id="${escapeAttr(categoryId)}"]`
                : `.curriculum-card[data-curriculum-id="${escapeAttr(curriculumId)}"]`;
        const selector = focusKey ? `[data-focus-key="${escapeAttr(focusKey)}"]`
            : `${itemSelector} .${[...active.classList].join('.')}`;
        const typing = active.matches('input, textarea')
            ? { value: active.value, start: active.selectionStart, end: active.selectionEnd }
            : null;
        return () => {
            const control = this.form?.querySelector(selector);
            if (!control) {
                focusSelector();
                return;
            }
            if (focusKey) control.tabIndex = -1;
            // Rendered closed, and a hidden control can't take focus
            const addPromptsRow = control.closest('.curriculum-add-prompts-row');
            if (addPromptsRow) addPromptsRow.style.display = 'block';
            if (typing) control.value = typing.value;
            returnFocus(control);
            if (typing) control.setSelectionRange(typing.start, typing.end);
        };
    }

    _destroyBookSelectors() {
        this._bookSelectors.forEach((sel) => {
            try {
                sel.destroy();
            } catch (_) {}
        });
        this._bookSelectors.clear();
    }

    _attachBookSelector(container, curriculumId, categoryId, promptId) {
        const promptEl = container.querySelector(`[data-prompt-id="${escapeAttr(promptId)}"] .curriculum-prompt-book-selector-container`);
        if (!promptEl || !this.stateAdapter) return;
        const prompt = this._getPromptForSelector(curriculumId, promptId);
        const selectedBookId = prompt && typeof prompt.bookId === 'string' ? prompt.bookId : null;
        const selector = createBookSelector(promptEl, this.stateAdapter, {
            ...this._bookSelectorLibraryOptions(),
            selectedBookId,
            onSelect: (bookId) => {
                this.stateAdapter.linkBookToPrompt(promptId, bookId);
                this.saveState();
            },
            placeholder: 'Link Book',
            unlinkLabel: 'Unlink',
            appendTo: 'body'
        });
        this._bookSelectors.set(`prompt:${promptId}`, selector);
    }

    _attachBookClubAddSelector(container, curriculumId) {
        const el = container.querySelector(`.curriculum-book-club-add-selector[data-curriculum-id="${escapeAttr(curriculumId)}"]`);
        if (!el || !this.stateAdapter) return;
        const selector = createBookSelector(el, this.stateAdapter, {
            ...this._bookSelectorLibraryOptions(),
            selectedBookId: null,
            onSelect: (bookId) => {
                if (bookId) {
                    this.handleAddBookClubEntry(curriculumId, bookId);
                }
            },
            placeholder: 'Link Book',
            unlinkLabel: 'Unlink',
            appendTo: 'body'
        });
        this._bookSelectors.set(`club:${curriculumId}`, selector);
    }

    /** Curriculum prompts and book clubs get shelf results and online search too (§6.9, D7). */
    _bookSelectorLibraryOptions() {
        return {
            libraryCatalog: resolveLibraryCatalog(this.dependencies),
            onlineSearch: searchBooks
        };
    }

    _getPromptForSelector(curriculumId, promptId) {
        const curriculums = this.stateAdapter.getExternalCurriculum();
        const curriculum = curriculums[curriculumId];
        if (!curriculum) return null;
        const categories = curriculum.categories || {};
        for (const catId of Object.keys(categories)) {
            const category = categories[catId] || {};
            const prompts = category.prompts || {};
            if (prompts[promptId]) {
                return prompts[promptId];
            }
        }
        return null;
    }

    _renderCurriculum(curriculum) {
        const type = curriculum.type || 'prompt';
        if (type === 'book-club') {
            return this._renderBookClubCurriculum(curriculum);
        }
        if (type === 'bingo') {
            return this._renderBingoCurriculum(curriculum);
        }
        return this._renderPromptBasedCurriculum(curriculum);
    }

    /** Applies a card's collapsed state to its DOM: class, hidden body, glyph and aria-expanded. */
    _applyCardCollapsed(card, isCollapsed) {
        card.classList.toggle('collapsed', isCollapsed);
        const body = card.querySelector('.curriculum-card-body');
        if (body) body.style.display = isCollapsed ? 'none' : '';
        const toggle = card.querySelector('.curriculum-collapse-toggle');
        if (toggle) {
            toggle.textContent = isCollapsed ? '+' : '−';
            toggle.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
        }
    }

    /**
     * The card around every curriculum type. Its collapsed state comes from COLLAPSED_PANELS,
     * so a re-render (tab switch, reload, any edit) keeps what the keeper chose.
     */
    _renderCardShell(curriculum, typeLabel, bodyHtml) {
        const id = curriculum.id;
        const collapsed = isPanelCollapsed(curriculumCollapseKey(id));
        const bodyId = `curriculum-card-body-${id}`;
        return `
            <div class="curriculum-card${collapsed ? ' collapsed' : ''}" data-curriculum-id="${escapeAttr(id)}">
                <div class="curriculum-card-header" role="group" aria-label="${escapeAttr(headerLabel('Curriculum', curriculum.name))}" data-focus-key="curriculum:${escapeAttr(id)}">
                    <button type="button" class="curriculum-collapse-toggle" aria-label="Toggle curriculum details" title="Toggle details" aria-expanded="${collapsed ? 'false' : 'true'}" aria-controls="${escapeAttr(bodyId)}">${collapsed ? '+' : '−'}</button>
                    <input type="text" class="curriculum-name-input-inline curriculum-name-input" data-curriculum-id="${escapeAttr(id)}" value="${escapeAttr(curriculum.name || '')}" aria-label="Curriculum name" />
                    <span class="curriculum-type-pill">${escapeHtml(typeLabel)}</span>
                    <button type="button" class="rpg-btn rpg-btn-secondary curriculum-delete-curriculum-btn" data-curriculum-id="${escapeAttr(id)}" aria-label="Delete curriculum" title="Delete curriculum">Delete</button>
                </div>
                <div class="curriculum-card-body" id="${escapeAttr(bodyId)}"${collapsed ? ' style="display: none;"' : ''}>
${bodyHtml}
                </div>
            </div>`;
    }

    _renderPromptBasedCurriculum(curriculum) {
        const id = curriculum.id;
        const categories = curriculum.categories || {};
        const categoryIds = Object.keys(categories);
        const type = curriculum.type || 'prompt';
        let typeLabel = 'Prompt-based';
        const addCategoryRow = `
            <div class="curriculum-add-category-row form-row">
                <input type="text" class="curriculum-add-category-input" placeholder="Category name" aria-label="New category name" />
                <button type="button" class="rpg-btn rpg-btn-secondary curriculum-add-category-btn" data-curriculum-id="${escapeAttr(id)}" aria-label="Add category">Add Category</button>
            </div>`;
        const categoriesHtml = categoryIds.map((catId) => this._renderCategory(id, categories[catId])).join('');
        const bodyHtml = `
                    ${addCategoryRow}
                    <div class="curriculum-categories-list">${categoriesHtml}</div>`;
        return this._renderCardShell(curriculum, typeLabel, bodyHtml);
    }

    _renderBookClubCurriculum(curriculum) {
        const id = curriculum.id;
        const categories = curriculum.categories || {};
        const typeLabel = 'Book Club';
        const promptEntries = [];
        Object.keys(categories).forEach((catId) => {
            const category = categories[catId] || {};
            const prompts = category.prompts || {};
            Object.keys(prompts).forEach((pid) => {
                promptEntries.push({ categoryId: catId, prompt: prompts[pid] });
            });
        });
        const rowsHtml = promptEntries
            .map(({ categoryId, prompt }) => this._renderBookClubRow(id, categoryId, prompt))
            .join('');
        const bodyHtml = `
                    <ul class="curriculum-prompts-list curriculum-book-club-list" aria-label="Books in this club">
                        ${rowsHtml || ''}
                    </ul>
                    <div class="curriculum-book-club-add-selector" data-curriculum-id="${escapeAttr(id)}" aria-label="Link a new book"></div>`;
        return this._renderCardShell(curriculum, typeLabel, bodyHtml);
    }

    _renderBookClubRow(curriculumId, categoryId, prompt) {
        const promptId = prompt.id;
        const completed = !!prompt.completedAt;
        const rowClass = completed
            ? 'curriculum-prompt-row curriculum-book-club-row curriculum-prompt-completed curriculum-book-club-row-completed'
            : 'curriculum-prompt-row curriculum-book-club-row';
        const completedBadge = completed
            ? '<span class="curriculum-prompt-completed-badge curriculum-book-club-completed-badge" aria-label="Book completed">✓ Completed</span>'
            : '';
        return `
            <li class="${rowClass}" data-focus-key="prompt:${escapeAttr(promptId)}" data-prompt-id="${escapeAttr(promptId)}" data-category-id="${escapeAttr(categoryId)}">
                <span class="curriculum-prompt-book-selector-container" aria-label="Link book"></span>
                <span class="curriculum-prompt-actions">
                    ${completedBadge}
                    <button type="button" class="rpg-btn rpg-btn-secondary curriculum-delete-prompt-btn" data-prompt-id="${escapeAttr(promptId)}" aria-label="Delete book row" title="Delete book row">✕</button>
                </span>
            </li>`;
    }

    _renderBingoCurriculum(curriculum) {
        const id = curriculum.id;
        const typeLabel = 'Bingo Board';
        const categories = curriculum.categories || {};
        const flat = [];
        Object.keys(categories).forEach((catId) => {
            const category = categories[catId] || {};
            const prompts = category.prompts || {};
            Object.keys(prompts).forEach((pid) => {
                flat.push({ categoryId: catId, prompt: prompts[pid] });
            });
        });
        const byId = {};
        flat.forEach(({ categoryId, prompt }) => {
            if (prompt && prompt.id) {
                byId[prompt.id] = { categoryId, prompt };
            }
        });
        const boardOrder = Array.isArray(curriculum.boardPromptIds) ? curriculum.boardPromptIds : [];
        const ordered = [];
        boardOrder.forEach((pid) => {
            if (byId[pid]) {
                ordered.push(byId[pid]);
            }
        });
        flat.forEach((entry) => {
            if (!ordered.find((e) => e.prompt.id === entry.prompt.id) && ordered.length < 25) {
                ordered.push(entry);
            }
        });
        const cells = [];
        for (let i = 0; i < 25; i += 1) {
            const entry = ordered[i];
            if (entry && entry.prompt && entry.prompt.id) {
                const pid = entry.prompt.id;
                const text = escapeHtml(entry.prompt.text || '');
                const completed = !!entry.prompt.completedAt;
                const completedClass = completed ? ' curriculum-bingo-cell-completed' : '';
                cells.push(`
                    <div class="curriculum-bingo-cell${completedClass}" data-prompt-id="${escapeAttr(pid)}" data-curriculum-id="${escapeAttr(id)}" data-category-id="${escapeAttr(entry.categoryId)}">
                        <div class="curriculum-bingo-text">${text || '&nbsp;'}</div>
                        <div class="curriculum-prompt-book-selector-container curriculum-bingo-book-selector" aria-label="Link book"></div>
                    </div>`);
            } else {
                cells.push(`
                    <div class="curriculum-bingo-cell curriculum-bingo-empty">
                        <div class="curriculum-bingo-text">—</div>
                    </div>`);
            }
        }

        const bodyHtml = `
                    <div class="curriculum-bingo-controls">
                        <div class="curriculum-bingo-controls-header">
                            <span class="curriculum-bingo-controls-title"><strong>Add prompts</strong></span>
                            <button type="button" class="panel-toggle-btn curriculum-bingo-toggle-btn" data-curriculum-id="${escapeAttr(id)}">Hide</button>
                        </div>
                        <div class="curriculum-bingo-controls-body" data-curriculum-id="${escapeAttr(id)}">
                            <label for="curriculum-bingo-add-${escapeAttr(id)}"><strong>Prompts (one per line):</strong></label>
                            <textarea id="curriculum-bingo-add-${escapeAttr(id)}" class="curriculum-bingo-add-textarea" data-curriculum-id="${escapeAttr(id)}" rows="3" placeholder="Enter prompt text, one per line" aria-label="Add prompts for bingo"></textarea>
                            <div class="curriculum-bingo-buttons">
                                <button type="button" class="rpg-btn rpg-btn-secondary curriculum-bingo-add-btn" data-curriculum-id="${escapeAttr(id)}">Add Prompts</button>
                                <button type="button" class="rpg-btn rpg-btn-secondary curriculum-bingo-randomize-btn" data-curriculum-id="${escapeAttr(id)}">Randomize Board</button>
                            </div>
                        </div>
                    </div>
                    <div class="curriculum-bingo-grid" aria-label="Bingo board">
                        ${cells.join('')}
                    </div>`;
        return this._renderCardShell(curriculum, typeLabel, bodyHtml);
    }

    _renderCategory(curriculumId, category) {
        const catId = category.id;
        const prompts = category.prompts || {};
        const promptIds = Object.keys(prompts);
        const addPromptsRow = `
            <div class="curriculum-add-prompts-row form-row" style="display: none;">
                <label for="curriculum-add-prompts-${escapeAttr(catId)}"><strong>Add prompts (one per line):</strong></label>
                <textarea id="curriculum-add-prompts-${escapeAttr(catId)}" class="curriculum-add-prompts-textarea" rows="3" placeholder="Enter prompt text, one per line" aria-label="Add prompts"></textarea>
                <button type="button" class="rpg-btn rpg-btn-secondary curriculum-add-prompts-btn" data-curriculum-id="${escapeAttr(curriculumId)}" data-category-id="${escapeAttr(catId)}" aria-label="Add prompts">Add Prompts</button>
            </div>`;
        const promptsHtml = promptIds.map((pId) => this._renderPrompt(curriculumId, catId, prompts[pId])).join('');
        const deleteCatBtn = `<button type="button" class="rpg-btn rpg-btn-secondary curriculum-delete-category-btn" data-curriculum-id="${escapeAttr(curriculumId)}" data-category-id="${escapeAttr(catId)}" aria-label="Delete category" title="Delete category">Delete</button>`;
        return `
            <div class="curriculum-category-block" data-curriculum-id="${escapeAttr(curriculumId)}" data-category-id="${escapeAttr(catId)}">
                <div class="curriculum-category-header" role="group" aria-label="${escapeAttr(headerLabel('Category', category.name))}" data-focus-key="category:${escapeAttr(catId)}">
                    <input type="text" class="curriculum-category-name-input-inline curriculum-category-name-input" data-curriculum-id="${escapeAttr(curriculumId)}" data-category-id="${escapeAttr(catId)}" value="${escapeAttr(category.name || '')}" aria-label="Category name" />
                    <button type="button" class="rpg-btn rpg-btn-secondary curriculum-add-prompts-toggle-btn" data-curriculum-id="${escapeAttr(curriculumId)}" data-category-id="${escapeAttr(catId)}" aria-label="Show add prompts" title="Add prompts">+</button>
                    ${deleteCatBtn}
                </div>
                ${addPromptsRow}
                <ul class="curriculum-prompts-list" aria-label="Prompts">${promptsHtml}</ul>
            </div>`;
    }

    _renderPrompt(curriculumId, categoryId, prompt) {
        const promptId = prompt.id;
        const text = escapeHtml(prompt.text || '');
        const completed = prompt.completedAt != null;
        const completedBadge = completed
            ? `<span class="curriculum-prompt-completed-badge" aria-label="Completed">✓</span>`
            : `<button type="button" class="rpg-btn rpg-btn-secondary curriculum-prompt-complete-btn" data-prompt-id="${escapeAttr(promptId)}" aria-label="Mark complete" title="Mark complete">✓</button>`;
        const promptRowClass = completed ? 'curriculum-prompt-row curriculum-prompt-completed' : 'curriculum-prompt-row';
        return `
            <li class="${promptRowClass}" data-focus-key="prompt:${escapeAttr(promptId)}" data-prompt-id="${escapeAttr(promptId)}">
                <span class="curriculum-prompt-text">${text}</span>
                <span class="curriculum-prompt-book-selector-container" aria-label="Link book"></span>
                <span class="curriculum-prompt-actions">${completedBadge}
                <button type="button" class="rpg-btn rpg-btn-secondary curriculum-delete-prompt-btn" data-prompt-id="${escapeAttr(promptId)}" aria-label="Delete prompt" title="Delete prompt">✕</button></span>
            </li>`;
    }

    destroy() {
        this._destroyBookSelectors();
        super.destroy();
    }
}
