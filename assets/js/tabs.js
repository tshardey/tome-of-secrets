/**
 * Section navigation for the character sheet (hash routing).
 *
 * Panels are `[data-tab-panel="<id>"]`. Controls that select a panel are either legacy
 * `[data-tab-target="<id>"]` buttons or shell nav links `a[data-nav-section="<id>"]`
 * (sidebar, More sheet, bottom bar), which point at `character-sheet.html#<id>`. On the
 * sheet page those links switch panels in place; on other pages they navigate normally.
 */

const STORAGE_KEY = 'activeCharacterTab';

let listenersInstalled = false;

function panelFor(tabId) {
    if (!tabId) return null;
    // Compare ids directly: a hash is user input and may not be a safe selector.
    return Array.from(document.querySelectorAll('[data-tab-panel]'))
        .find((panel) => panel.dataset.tabPanel === tabId) || null;
}

function hashTabId() {
    const raw = window.location.hash.replace(/^#/, '');
    if (!raw) return '';
    try {
        return decodeURIComponent(raw);
    } catch {
        return raw;
    }
}

/**
 * True when the hash is a sign-in result from an email link (Supabase's implicit flow puts
 * `#access_token=…&refresh_token=…`, or `#error=…`, there). The auth client reads it once it
 * has loaded, which is after the tabs start, so the tabs must leave it in place.
 */
function isAuthCallbackHash() {
    const raw = window.location.hash.replace(/^#/, '');
    if (!raw.includes('=')) return false;
    const params = new URLSearchParams(raw);
    return ['access_token', 'refresh_token', 'error', 'error_code', 'error_description']
        .some((name) => params.has(name));
}

function readStoredTab() {
    try {
        return localStorage.getItem(STORAGE_KEY);
    } catch {
        return null;
    }
}

function prefersReducedMotion() {
    return typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function onNavClick(event) {
    if (event.defaultPrevented || event.button > 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : null;
    const link = target?.closest('a[data-nav-section]');
    if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
    if (!panelFor(link.dataset.navSection)) return;
    event.preventDefault();
    if (switchToTab(link.dataset.navSection)) {
        // Like a page load: keyboard and screen-reader users continue from the content.
        document.getElementById('main')?.focus({ preventScroll: true });
    }
}

/**
 * Point a link of the page at another section. Its address keeps everything before the hash.
 * @param {HTMLAnchorElement} link
 * @param {string} section
 */
export function pointLinkAt(link, section) {
    if (!section || link.hash === `#${section}`) return;
    link.setAttribute('href', `${link.getAttribute('href').split('#')[0]}#${section}`);
    if (link.dataset.navSection) link.dataset.navSection = section;
}

function onLegacyButtonClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    const button = target?.closest('[data-tab-target]');
    if (!button || button.tagName === 'A') return;
    switchToTab(button.dataset.tabTarget);
}

/** Back/Forward (or a typed hash): show that section where the reader left it. */
function onHashChange() {
    const id = hashTabId();
    if (!panelFor(id)) return;
    switchToTab(id, { updateHash: false, scroll: false });
    const savedY = history.state?.tabScrollY;
    window.scrollTo({ top: typeof savedY === 'number' ? savedY : 0, behavior: 'auto' });
}

/** The section the character sheet opens on when the URL names none. */
export const DEFAULT_TAB = 'today';

/**
 * Pick the initial panel and wire the controls: an explicit hash wins; otherwise the
 * sheet opens on Today (when the page has it) even if another section was used last;
 * then the last-used section; then the first panel. Does nothing on pages without
 * panels, so nav links navigate.
 */
export function initializeTabs() {
    const panels = document.querySelectorAll('[data-tab-panel]');
    if (panels.length === 0) return;

    if (!listenersInstalled) {
        document.addEventListener('click', onNavClick);
        document.addEventListener('click', onLegacyButtonClick);
        window.addEventListener('hashchange', onHashChange);
        listenersInstalled = true;
    }

    const fromHash = hashTabId();
    const stored = readStoredTab();
    const initial = [fromHash, DEFAULT_TAB, stored, panels[0].dataset.tabPanel].find((id) => panelFor(id));
    // The first history entry always names its section (a stale hash is replaced, never
    // pushed), so Back from a later section lands on a hash the hashchange handler knows.
    switchToTab(initial, { replaceHistory: true, scroll: false });
}

/**
 * Switch to a panel by id, marking every control for it active.
 *
 * Each switch to a different section adds a history entry, so Back steps between
 * sections; switching to the section already in the hash adds nothing. An entry whose
 * hash isn't a section (the skip link's #main, an in-page anchor) is overwritten rather
 * than kept, so Back never lands on an entry that changes nothing.
 * @param {string} tabId
 * @param {{ updateHash?: boolean, replaceHistory?: boolean, scroll?: boolean }} [options]
 *   updateHash: false when the hash already changed (Back/Forward); replaceHistory: rewrite
 *   the current entry instead of adding one (first load); scroll: false on first load, so
 *   the browser's own scroll restoration isn't fought
 * @returns {boolean} true when the panel exists (unknown ids change nothing)
 */
export function switchToTab(tabId, { updateHash = true, replaceHistory = false, scroll = true } = {}) {
    const targetPanel = panelFor(tabId);
    if (!targetPanel) return false;
    // Read before the panels change: a shorter section would cut it off.
    const scrollY = window.scrollY;

    document.querySelectorAll('[data-tab-panel]').forEach((panel) => {
        panel.classList.toggle('active', panel === targetPanel);
    });
    // Page-level styling hook for the active section (e.g. Today hides the page title on phones).
    document.body.dataset.section = tabId;

    document.querySelectorAll('[data-tab-target], a[data-nav-section]').forEach((control) => {
        const id = control.dataset.tabTarget ?? control.dataset.navSection;
        const isActive = id === tabId;
        control.classList.toggle('active', isActive);
        if (control.getAttribute('role') === 'tab') {
            // A tab widget reports selection, not location.
            control.setAttribute('aria-selected', String(isActive));
        } else if (isActive) {
            control.setAttribute('aria-current', 'page');
        } else {
            control.removeAttribute('aria-current');
        }
    });

    try {
        localStorage.setItem(STORAGE_KEY, tabId);
    } catch {
        // Storage can be unavailable (private mode); the hash still carries the section.
    }

    // A sign-in result in the hash stays until the auth client has read (and cleared) it.
    if (updateHash && hashTabId() !== tabId && !isAuthCallbackHash()) {
        const url = `#${encodeURIComponent(tabId)}`;
        if (replaceHistory || !panelFor(hashTabId())) {
            history.replaceState(history.state, '', url);
        } else {
            // Remember where the reader was, so Back returns them there.
            history.replaceState({ ...history.state, tabScrollY: scrollY }, '');
            history.pushState(null, '', url);
        }
    }

    // Drawers are modal to one tab; DrawerManager closes them on this (#169).
    window.dispatchEvent(new CustomEvent('tos:tabChanged', { detail: { tabId } }));

    if (scroll) window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    return true;
}

/**
 * Get the currently active tab ID
 * @returns {string|null} - The ID of the active tab, or null if none
 */
export function getActiveTab() {
    const activePanel = document.querySelector('[data-tab-panel].active');
    return activePanel ? activePanel.dataset.tabPanel : null;
}
