/**
 * DrawerManager — Reusable drawer/overlay open-close infrastructure.
 *
 * Manages backdrop, scroll lock, close-button, backdrop-click, Escape-key and
 * tab-change (tos:tabChanged) close behavior for any number of named drawer panels.  Domain-specific rendering
 * is handled by callers via onBeforeOpen / onAfterClose lifecycle hooks.
 *
 * Drawers are modal (#182): each is marked role="dialog" aria-modal="true", labelled by its first
 * heading; focus moves to its first control on open and back to the opener on close, and Tab /
 * Shift+Tab cycle through the drawer and any open toasts (#toast-container) — never the page behind.
 * A Sheet or confirm dialog opened over a drawer traps Tab itself; the drawer's trap yields to it.
 *
 * Config shape per drawer:
 *   backdrop      : string  — DOM id of backdrop element
 *   drawer        : string  — DOM id of drawer element
 *   closeBtn      : string  — DOM id of close button (optional)
 *   onBeforeOpen  : (drawerEl: HTMLElement) => void  (optional)
 *   onAfterClose  : (drawerEl: HTMLElement) => void  (optional)
 */
import { tabbablesIn, trapTab } from './focusTrap.js';

export class DrawerManager {
    /** @param {Object<string, object>} config */
    constructor(config) {
        this._config = config;
        this._activeDrawerId = null;
        // The element focused when the active drawer opened; focus goes back to it on close.
        this._opener = null;
        // Resolved DOM element cache (lazy, per drawer id)
        this._elements = {};

        // Bound handlers for cleanup
        this._onEscape = (e) => {
            if (e.key === 'Escape' && !e.defaultPrevented && this._activeDrawerId) {
                this.close(this._activeDrawerId);
            }
        };
        document.addEventListener('keydown', this._onEscape);

        // Bubble phase, after Sheet's and confirmDialog's capture-phase traps.
        this._onTrapTab = (e) => {
            if (e.key !== 'Tab' || e.defaultPrevented || !this._activeDrawerId) return;
            const els = this._elements[this._activeDrawerId];
            if (!els) return;
            // Focus is in another modal (a Sheet or confirm dialog over this drawer): its trap owns Tab.
            const modal = document.activeElement && document.activeElement.closest('[aria-modal="true"]');
            if (modal && modal !== els.drawer) return;
            trapTab(e, [els.drawer, document.getElementById('toast-container')], els.drawer);
        };
        document.addEventListener('keydown', this._onTrapTab);

        // A tab switch that bypasses the backdrop (keyboard, or code calling switchToTab) would
        // leave the drawer and its full-page backdrop over the new tab, eating its next click (#169).
        this._onTabChanged = () => this.closeAll();
        window.addEventListener('tos:tabChanged', this._onTabChanged);

        // Wire close-button and backdrop-click for each drawer
        this._backdropHandlers = {};
        this._closeBtnHandlers = {};
        Object.keys(config).forEach((id) => this._wireCloseListeners(id));
    }

    // --- Public API ---

    open(drawerId) {
        const els = this._resolve(drawerId);
        if (!els) return;

        // Wire close listeners if not already done (handles lazy DOM resolution)
        if (!this._backdropHandlers[drawerId]) {
            this._wireCloseListeners(drawerId);
        }

        // Close any currently-open drawer first
        if (this._activeDrawerId && this._activeDrawerId !== drawerId) {
            this.close(this._activeDrawerId);
        }

        // Already open — no-op (idempotent)
        if (this._activeDrawerId === drawerId) return;

        const cfg = this._config[drawerId];
        const active = document.activeElement;
        this._opener = active instanceof HTMLElement && active !== document.body ? active : null;
        if (cfg.onBeforeOpen) cfg.onBeforeOpen(els.drawer);

        els.drawer.style.display = cfg.displayStyle || 'flex';
        els.backdrop.classList.add('active');
        document.body.style.overflow = 'hidden';
        this._activeDrawerId = drawerId;

        // After onBeforeOpen: the table overlay renders its heading there.
        this._labelDrawer(els.drawer);
        (tabbablesIn(els.drawer)[0] || els.drawer).focus();
    }

    close(drawerId) {
        const els = this._resolve(drawerId);
        if (!els) return;

        const wasActive = this._activeDrawerId === drawerId;
        const hadFocus = els.drawer.contains(document.activeElement);
        els.drawer.style.display = 'none';
        els.backdrop.classList.remove('active');
        document.body.style.overflow = '';

        if (wasActive) {
            this._activeDrawerId = null;
            const opener = this._opener;
            this._opener = null;
            // Only when focus was in the drawer (or was dropped to <body>): a tab-bar click that
            // closed it keeps its own focus.
            const focusLost = hadFocus || document.activeElement === document.body || !document.activeElement;
            const target = opener && (opener.isConnected ? opener : this._twinOf(opener));
            if (focusLost && target) target.focus();
        }

        const cfg = this._config[drawerId];
        if (cfg.onAfterClose) cfg.onAfterClose(els.drawer);
    }

    closeAll() {
        if (this._activeDrawerId) {
            this.close(this._activeDrawerId);
        }
    }

    isOpen(drawerId) {
        return this._activeDrawerId === drawerId;
    }

    destroy() {
        document.removeEventListener('keydown', this._onEscape);
        document.removeEventListener('keydown', this._onTrapTab);
        window.removeEventListener('tos:tabChanged', this._onTabChanged);

        Object.keys(this._config).forEach((id) => {
            const els = this._elements[id];
            if (!els) return;
            if (this._backdropHandlers[id]) {
                els.backdrop.removeEventListener('click', this._backdropHandlers[id]);
            }
            if (this._closeBtnHandlers[id] && els.closeBtn) {
                els.closeBtn.removeEventListener('click', this._closeBtnHandlers[id]);
            }
        });

        this._elements = {};
        this._activeDrawerId = null;
        this._opener = null;
    }

    // --- Internal ---

    _resolve(drawerId) {
        if (this._elements[drawerId]) return this._elements[drawerId];

        const cfg = this._config[drawerId];
        if (!cfg) return null;

        const backdrop = document.getElementById(cfg.backdrop);
        const drawer = document.getElementById(cfg.drawer);
        if (!backdrop || !drawer) return null;

        const closeBtn = cfg.closeBtn ? document.getElementById(cfg.closeBtn) : null;

        drawer.setAttribute('role', 'dialog');
        drawer.setAttribute('aria-modal', 'true');
        // Focus lands on the drawer itself when it has no focusable controls.
        if (!drawer.hasAttribute('tabindex')) drawer.tabIndex = -1;

        this._elements[drawerId] = { backdrop, drawer, closeBtn };
        return this._elements[drawerId];
    }

    /**
     * A Save that re-renders the list detaches the button that opened the drawer. Find its
     * re-rendered twin: same id, or same tag, classes and data-* attributes (e.g.
     * `.edit-quest-btn[data-list][data-index]`, `.library-edit-book-btn[data-book-id]`).
     * @returns {HTMLElement|null}
     */
    _twinOf(el) {
        if (el.id) return document.getElementById(el.id);
        const quote = (value) => `"${String(value).replace(/["\\]/g, '\\$&')}"`;
        const data = Array.from(el.attributes).filter((attr) => attr.name.startsWith('data-'));
        if (data.length === 0) return null;
        const selector = el.tagName.toLowerCase()
            + Array.from(el.classList).map((c) => `[class~=${quote(c)}]`).join('')
            + data.map((attr) => `[${attr.name}=${quote(attr.value)}]`).join('');
        return document.querySelector(selector);
    }

    /** Point aria-labelledby at the drawer's first heading, giving it an id if it has none. */
    _labelDrawer(drawer) {
        if (drawer.hasAttribute('aria-label')) return;
        const heading = drawer.querySelector('h1, h2, h3');
        if (!heading) return;
        if (!heading.id) heading.id = `${drawer.id}-title`;
        drawer.setAttribute('aria-labelledby', heading.id);
    }

    _wireCloseListeners(drawerId) {
        const els = this._resolve(drawerId);
        if (!els) return;

        this._backdropHandlers[drawerId] = () => this.close(drawerId);
        els.backdrop.addEventListener('click', this._backdropHandlers[drawerId]);

        if (els.closeBtn) {
            this._closeBtnHandlers[drawerId] = () => this.close(drawerId);
            els.closeBtn.addEventListener('click', this._closeBtnHandlers[drawerId]);
        }
    }
}
