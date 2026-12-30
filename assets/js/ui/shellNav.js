/**
 * Site shell behaviour: sheet triggers ([data-sheet-open]), the More sheet's nav
 * links, the desktop sidebar collapse, and the ＋ sheet's quick actions.
 *
 * Markup comes from _includes/shell/*; section switching itself is tabs.js's job.
 */

import { Sheet } from './Sheet.js';
import { switchToTab } from '../tabs.js';
import { safeGetJSON, safeSetJSON } from '../utils/storage.js';
import { STORAGE_KEYS } from '../character-sheet/storageKeys.js';
import { ignorePointerClicks } from './ignorePointerClicks.js';
import { toast } from './toast.js';

/** The one layout breakpoint (matches the `max-width: 768px` rules in the CSS). */
export const PHONE_QUERY = '(max-width: 768px)';

/** ＋ → "I finished a book" asks the Finished sheet through this window event. */
export const FINISH_BOOK_EVENT = 'tos:finishBook';

/** ＋ → "Log a purchase" asks the purchase sheet (ui/purchaseSheet.js) through this window event. */
export const LOG_PURCHASE_EVENT = 'tos:logPurchase';

/** ＋ → "Start a reading sprint": the room closes Decorate, which stands where the sprint's screens go. */
export const READING_SPRINT_EVENT = 'tos:readingSprintAsked';

/** Entry in STORAGE_KEYS.COLLAPSED_PANELS that remembers the collapsed sidebar. */
export const SIDEBAR_COLLAPSED_KEY = 'shell-sidebar';

/** One Sheet per root element, so repeated opens share focus/scroll-lock state. */
const sheets = new Map();

function getSheet(id) {
    if (!sheets.has(id)) {
        const sheet = Sheet.fromId(id);
        if (!sheet) return null;
        sheets.set(id, sheet);
    }
    return sheets.get(id);
}

function closeSheet(id) {
    const sheet = sheets.get(id);
    if (sheet?.isOpen) sheet.close();
}

function closeAllSheets() {
    sheets.forEach((sheet) => { if (sheet.isOpen) sheet.close(); });
}

function prefersReducedMotion() {
    return typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function scrollToPanel(el) {
    if (!el) return;
    el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
}

// --- Sidebar collapse ------------------------------------------------------

function setSidebarCollapsed(collapsed) {
    document.body.classList.toggle('sidebar-collapsed', collapsed);
    const toggle = document.getElementById('sidebar-toggle');
    if (toggle) {
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.title = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
    }
}

function saveSidebarCollapsed(collapsed) {
    // Merge, like collapsiblePanels.js: other panels' entries share this key.
    const next = { ...safeGetJSON(STORAGE_KEYS.COLLAPSED_PANELS, {}) };
    if (collapsed) next[SIDEBAR_COLLAPSED_KEY] = true;
    else delete next[SIDEBAR_COLLAPSED_KEY];
    safeSetJSON(STORAGE_KEYS.COLLAPSED_PANELS, next);
}

function initSidebar() {
    const toggle = document.getElementById('sidebar-toggle');
    if (!toggle) return;
    const stored = safeGetJSON(STORAGE_KEYS.COLLAPSED_PANELS, {}) || {};
    setSidebarCollapsed(Boolean(stored[SIDEBAR_COLLAPSED_KEY]));
    toggle.addEventListener('click', () => {
        const collapsed = !document.body.classList.contains('sidebar-collapsed');
        setSidebarCollapsed(collapsed);
        saveSidebarCollapsed(collapsed);
    });
}

// --- Quick actions (＋ sheet) ----------------------------------------------

/** Where a reading sprint opens: in a room, that room; from anywhere else, or a locked room, where the link leads. */
function sprintSection(link) {
    const here = document.querySelector('[data-tab-panel].active[data-room]:not([data-room-locked])');
    return here?.dataset.tabPanel ?? link.hash.slice(1);
}

/** The line below ＋ → Start a reading sprint names the link's own room: not the one a sprint would open in here. */
function updateSprintHint() {
    const link = document.querySelector('#plus-sheet [data-quick-action="reading-sprint"]');
    const hint = link?.querySelector('.quick-action__hint');
    if (!hint) return;
    hint.dataset.elsewhere ??= hint.textContent;
    hint.textContent = sprintSection(link) === link.hash.slice(1) ? hint.dataset.elsewhere : 'Read in this room';
}

const QUICK_ACTIONS = {
    'reading-sprint': (link) => {
        // Opens the setup (or the sprint in progress); it never starts one.
        if (!switchToTab(sprintSection(link), { scroll: false })) return false;
        window.dispatchEvent(new CustomEvent(READING_SPRINT_EVENT));
        // The panel comes first in the room, right below the picture that the phone pins over the
        // scrolling part, so the top of the page is where it can be seen. At once: focus() then
        // scrolls only if a very low window still hides it.
        window.scrollTo({ top: 0, behavior: 'instant' });
        const panel = document.querySelector('[data-tab-panel].active');
        const heading = panel.querySelector('[data-sprint="heading"]')
            || document.getElementById(panel.getAttribute('aria-labelledby'));
        if (heading && !heading.hasAttribute('tabindex')) heading.tabIndex = -1;
        // A heading, not a button: a held Enter must not press anything.
        heading?.focus();
        ignorePointerClicks(); // nor must a double tap: Start reading may be under the finger now
        return true;
    },
    'finish-book': () => {
        // The Finished sheet (ui/finishedSheet.js) answers on the character sheet; elsewhere
        // nobody does and the link navigates there.
        const request = new CustomEvent(FINISH_BOOK_EVENT, {
            detail: { trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null, outcome: null }
        });
        window.dispatchEvent(request);
        const { outcome } = request.detail;
        if (outcome === null) return false;
        if (outcome === 'none') {
            if (!switchToTab('today', { scroll: false })) return false;
            toast.info('No books on active quests');
        }
        return true;
    },
    'log-atmosphere': () => {
        if (!switchToTab('today', { scroll: false })) return false;
        const box = document.getElementById('today-atmosphere');
        scrollToPanel(box);
        // The first + of an active buff. Inactive buffs stay folded (+ never activates one),
        // so with none active, focus the fold's summary instead; failing both (every + at 31),
        // the box heading, so focus never falls back to the ＋ button.
        const plus = Array.from(box?.querySelectorAll('.stepper__btn[data-step="1"]:not(:disabled)') || [])
            .find((button) => !button.closest('details:not([open])'));
        const target = plus || box?.querySelector('.atmo-rows__inactive > summary')
            || box?.querySelector('#today-atmosphere-title');
        target?.focus({ preventScroll: true });
        return true;
    },
    'draw-quest': () => {
        // scroll: false: one scroll, to the panel, instead of two smooth scrolls racing.
        if (!switchToTab('quests', { scroll: false })) return false;
        scrollToPanel(document.querySelector('.rpg-quest-card-draw-panel'));
        return true;
    },
    'add-book': () => {
        if (!switchToTab('library', { scroll: false })) return false;
        const panel = document.querySelector('.rpg-library-add-panel');
        const toggle = panel?.querySelector('.panel-toggle-btn');
        // Expand through its own button so collapsiblePanels.js records the change.
        if (toggle && toggle.getAttribute('aria-expanded') === 'false') toggle.click();
        scrollToPanel(panel);
        return true;
    },
    'log-purchase': () => {
        // The purchase sheet answers on the character sheet; elsewhere the link goes to the
        // Character tab's Fund form.
        const request = new CustomEvent(LOG_PURCHASE_EVENT, {
            detail: { trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null, handled: false }
        });
        window.dispatchEvent(request);
        return request.detail.handled;
    },
};

function onQuickAction(event, link) {
    const action = QUICK_ACTIONS[link.dataset.quickAction];
    // No panels on this page: let the link navigate to the character sheet.
    if (!action || !document.querySelector('[data-tab-panel]')) return;
    event.preventDefault();
    closeSheet('plus-sheet');
    // A section that isn't on this page also falls back to navigating.
    if (!action(link)) window.location.href = link.href;
}

// --- Wiring ----------------------------------------------------------------

let clickHandlerInstalled = false;

function onDocumentClick(event) {
    if (event.defaultPrevented) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const opener = target.closest('[data-sheet-open]');
    if (opener) {
        if (opener.dataset.sheetOpen === 'plus-sheet') updateSprintHint();
        getSheet(opener.dataset.sheetOpen)?.open(opener);
        return;
    }

    const quick = target.closest('a[data-quick-action]');
    if (quick) {
        onQuickAction(event, quick);
        return;
    }

    // A nav link chosen in the More sheet: close it; tabs.js (or the browser) does the rest.
    const navLink = target.closest('#more-sheet a.nav-link');
    if (navLink) closeSheet('more-sheet');
}

/**
 * Wire the shell. Call before initializeTabs() so a More-sheet link closes the sheet
 * before tabs.js switches the panel.
 */
export function initializeShellNav() {
    initSidebar();
    if (!clickHandlerInstalled) {
        document.addEventListener('click', onDocumentClick);
        // Back/Forward switches sections without a click; don't leave a sheet over the new one.
        window.addEventListener('tos:tabChanged', closeAllSheets);
        clickHandlerInstalled = true;
    }
}

/** Test hook: forget cached Sheet instances (fixtures replace the DOM). */
export function resetShellNavForTests() {
    closeAllSheets();
    sheets.clear();
}
