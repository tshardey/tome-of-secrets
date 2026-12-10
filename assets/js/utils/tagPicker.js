/**
 * The shared book tag picker (Library tab Add form, book drawer, the selector's `Tags & series`
 * panel, and the Finished sheet's tag sheet): a search box and toggle chips grouped by category.
 * Built with DOM calls, so tag labels never pass through innerHTML.
 *
 * - Type-derived tags (Audio) come from the book type, never from the picker (D3).
 * - Reader-scoped tags are marked "just you": they stay with this reader (D3).
 * - Columns follow the categories the tag data carries, so a new category always shows up.
 */
import { bookTags } from '../character-sheet/data.js';
import { isTypeDerivedTag } from './bookTagRules.js';

// Stable display order for the columns. A category not listed here is appended after
// these, in the order it appears in the tag data.
const TAG_CATEGORY_ORDER = ['genre', 'content', 'provenance', 'agency', 'form'];
const TAG_CATEGORY_LABELS = {
    genre: 'Genre',
    content: 'Content',
    provenance: 'Provenance',
    agency: 'Agency',
    form: 'Form'
};

function tagCategoryLabel(category) {
    if (TAG_CATEGORY_LABELS[category]) return TAG_CATEGORY_LABELS[category];
    return String(category)
        .split(/[-_\s]+/)
        .filter(Boolean)
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

/** Event the picker container dispatches (bubbling) when a chip is toggled. */
export const TAG_PICKER_CHANGE = 'tagpicker:change';

/**
 * Ids the picker offers (every known tag except type-derived ones).
 * @returns {string[]}
 */
export function pickerTagIds() {
    return (bookTags || []).filter(tag => !isTypeDerivedTag(tag.id)).map(tag => tag.id);
}

/**
 * Render the picker into `container` (cleared first): a search box, then one group of chips per
 * category. Each chip is a toggle button (`aria-pressed`); the container gets a bubbling
 * `tagpicker:change` event whenever a chip is toggled (not `change`, which the character sheet's
 * form persistence would take for an edited field).
 * @param {HTMLElement} container
 * @param {string[]} [selectedTags]
 * @param {Set<string>} [applicableTags] - tags an equipped item or ability rewards (marked)
 * @param {{ readOnly?: Set<string> }} [options] - readOnly: ids shown pressed and disabled (the
 *   book type's derived tags in the Finished sheet's tag sheet); never read back
 */
export function renderTagPicker(container, selectedTags = [], applicableTags = new Set(), options = {}) {
    if (!container) return;
    const selected = new Set(Array.isArray(selectedTags) ? selectedTags : []);
    const applicable = applicableTags instanceof Set ? applicableTags : new Set();
    const readOnly = options.readOnly instanceof Set ? options.readOnly : new Set();
    const tags = (bookTags || []).filter(tag => !isTypeDerivedTag(tag.id) || readOnly.has(tag.id));
    container.textContent = '';
    container.classList.add('tag-picker');

    const categories = new Map();
    for (const tag of tags) {
        const category = tag.category || 'other';
        if (!categories.has(category)) categories.set(category, []);
        categories.get(category).push(tag);
    }

    const orderedCategories = [
        ...TAG_CATEGORY_ORDER.filter(category => categories.has(category)),
        ...Array.from(categories.keys()).filter(category => !TAG_CATEGORY_ORDER.includes(category))
    ];

    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'tag-picker__search';
    search.placeholder = 'Search tags';
    search.setAttribute('aria-label', 'Search tags');
    search.autocomplete = 'off';
    container.appendChild(search);

    const groupsEl = [];
    for (const category of orderedCategories) {
        const group = document.createElement('div');
        group.className = 'tag-picker__group';
        group.dataset.category = category;

        const heading = document.createElement('div');
        heading.className = 'tag-picker__heading';
        heading.textContent = tagCategoryLabel(category);
        group.appendChild(heading);

        const chips = document.createElement('div');
        chips.className = 'tag-picker__chips';
        for (const tag of categories.get(category)) {
            chips.appendChild(createTagChip(tag, {
                pressed: selected.has(tag.id) || readOnly.has(tag.id),
                rewarding: applicable.has(tag.id),
                readOnly: readOnly.has(tag.id)
            }));
        }
        group.appendChild(chips);
        container.appendChild(group);
        groupsEl.push(group);
    }

    // One click handler per container, however often it is re-rendered
    if (container._tagPickerClick) container.removeEventListener('click', container._tagPickerClick);
    container._tagPickerClick = (event) => {
        const chip = event.target.closest('.tag-chip');
        if (!chip || !container.contains(chip) || chip.disabled) return;
        chip.setAttribute('aria-pressed', chip.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
        filterTagPicker(groupsEl, search.value);
        container.dispatchEvent(new CustomEvent(TAG_PICKER_CHANGE, { bubbles: true }));
    };
    container.addEventListener('click', container._tagPickerClick);
    // The search box is not part of the picked value; keep its events to itself
    search.addEventListener('change', (event) => event.stopPropagation());
    search.addEventListener('input', () => filterTagPicker(groupsEl, search.value));
    // Enter would submit the surrounding character-sheet form
    search.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') event.preventDefault();
    });
}

/**
 * One tag chip. Built with DOM calls, so the label never passes through innerHTML.
 * @param {{ id: string, label: string, scope?: string }} tag
 * @param {{ pressed: boolean, rewarding: boolean, readOnly: boolean }} state
 * @returns {HTMLButtonElement}
 */
export function createTagChip(tag, { pressed = false, rewarding = false, readOnly = false } = {}) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'tag-chip' + (rewarding ? ' tag-chip--rewarding' : '');
    chip.dataset.tag = tag.id;
    chip.dataset.label = String(tag.label || tag.id).toLowerCase();
    chip.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    const label = document.createElement('span');
    label.className = 'tag-chip__label';
    label.textContent = tag.label || tag.id;
    chip.appendChild(label);
    if (rewarding) {
        const mark = document.createElement('span');
        mark.className = 'tag-chip__reward';
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = '✦';
        chip.appendChild(mark);
        chip.title = 'An equipped item or ability rewards this tag';
    }
    if (tag.scope === 'reader') {
        const note = document.createElement('span');
        note.className = 'tag-chip__note';
        note.textContent = 'just you';
        chip.appendChild(note);
    }
    if (readOnly) {
        chip.disabled = true;
        chip.classList.add('tag-chip--fixed');
        chip.title = 'Comes from the book type';
    }
    return chip;
}

/** Show chips whose label contains `query`; pressed chips always stay visible. */
function filterTagPicker(groups, query) {
    const q = String(query || '').trim().toLowerCase();
    for (const group of groups) {
        let visible = 0;
        for (const chip of group.querySelectorAll('.tag-chip')) {
            const show = !q || chip.dataset.label.includes(q) || chip.getAttribute('aria-pressed') === 'true';
            chip.hidden = !show;
            if (show) visible += 1;
        }
        group.hidden = visible === 0;
    }
}

/**
 * Apply a picker save as a diff against the picker's opening state (D4, D12). A tag that
 * reached the record while the picker was open (a library refresh) is neither in the opening
 * state nor unchecked by the player, so it survives; ids the picker does not offer stay too.
 * @param {string[]} currentTags - the record's tags now
 * @param {string[]} openedTags - readTagPicker() right after the picker was rendered
 * @param {string[]} pickedTags - readTagPicker() at save
 * @returns {string[]}
 */
export function applyTagPickerChanges(currentTags, openedTags, pickedTags) {
    const opened = new Set(Array.isArray(openedTags) ? openedTags : []);
    const picked = new Set(Array.isArray(pickedTags) ? pickedTags : []);
    const removed = new Set([...opened].filter((id) => !picked.has(id)));
    const next = (Array.isArray(currentTags) ? currentTags : []).filter((id) => !removed.has(id));
    for (const id of picked) {
        if (!opened.has(id) && !next.includes(id)) next.push(id);
    }
    return next;
}

/**
 * The pressed tag ids (read-only chips excluded).
 * @param {HTMLElement} container
 * @returns {string[]}
 */
export function readTagPicker(container) {
    if (!container) return [];
    const pressed = container.querySelectorAll('.tag-chip[aria-pressed="true"]:not(:disabled)');
    return Array.from(pressed).map(chip => chip.dataset.tag);
}
