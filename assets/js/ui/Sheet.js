/**
 * Sheet — one modal surface for the site shell: a bottom sheet on the phone and a
 * centred dialog on desktop (the layout switch is pure CSS, see shell.css).
 *
 * Markup contract:
 *   <div id="x" class="sheet" role="dialog" aria-modal="true" aria-labelledby="x-title" hidden>
 *     <div class="sheet__backdrop"></div>
 *     <div class="sheet__panel"> … <button data-sheet-close>Close</button> </div>
 *   </div>
 *
 * Behaviour: focus moves to the first focusable control on open and returns to the
 * trigger on close; Tab is trapped inside the panel; Escape closes the topmost open
 * sheet only; the backdrop closes unless `dismissOnBackdrop` is false (a live property, read
 * at click time: the Finished sheet turns it off while it has unsaved edits); page scroll is
 * locked while any sheet is open (counter-based, so nested sheets don't unlock early).
 *
 * Sticky footer variant: `.sheet__panel--footer` holding `.sheet__header`, a scrolling
 * `.sheet__body` and a `.sheet__footer` of actions (shell.css).
 */

const FOCUSABLE = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Open sheets, bottom → top. Only the last one handles Escape and Tab. */
const openStack = [];

let scrollLocks = 0;

/** Lock page scroll. Counter-based: every lockScroll() needs one unlockScroll(). */
export function lockScroll() {
    scrollLocks += 1;
    document.body.style.overflow = 'hidden';
}

/** Release one scroll lock; the page scrolls again once every lock is released. */
export function unlockScroll() {
    scrollLocks = Math.max(0, scrollLocks - 1);
    if (scrollLocks === 0) document.body.style.overflow = '';
}

function isTabbable(el) {
    if (el.getAttribute('tabindex') === '-1') return false;
    // jsdom has no layout, so the `hidden`/`inert` attributes are the portable check.
    return !el.closest('[hidden], [inert]');
}

export class Sheet {
    /**
     * @param {HTMLElement} rootEl
     * @param {{ dismissOnBackdrop?: boolean, onClose?: (() => void)|null }} [options]
     */
    constructor(rootEl, { dismissOnBackdrop = true, onClose = null } = {}) {
        this.root = rootEl;
        this.panel = rootEl.querySelector('.sheet__panel') || rootEl;
        this.dismissOnBackdrop = dismissOnBackdrop;
        this.onClose = onClose;
        this._trigger = null;
        // Focus lands on the panel itself when it has no focusable controls.
        if (!this.panel.hasAttribute('tabindex')) this.panel.tabIndex = -1;

        this._onKeydown = (event) => {
            if (openStack[openStack.length - 1] !== this) return;
            if (event.key === 'Escape') {
                // Captured on document before DrawerManager's bubble listener sees it;
                // preventDefault tells it this Escape is taken, so a drawer under the sheet stays open.
                event.preventDefault();
                this.close();
            } else if (event.key === 'Tab') {
                this._trapTab(event);
            }
        };

        this._onClick = (event) => {
            const target = event.target;
            if (!(target instanceof Element)) return;
            if (target.closest('[data-sheet-close]')) {
                this.close();
            } else if (this.dismissOnBackdrop && target.classList.contains('sheet__backdrop')) {
                this.close();
            }
        };
        this.root.addEventListener('click', this._onClick);
    }

    /**
     * @param {string} id
     * @param {{ dismissOnBackdrop?: boolean, onClose?: (() => void)|null }} [options]
     * @returns {Sheet|null}
     */
    static fromId(id, options) {
        const el = document.getElementById(id);
        return el ? new Sheet(el, options) : null;
    }

    get isOpen() {
        return openStack.includes(this);
    }

    /** @param {HTMLElement} [triggerEl] the control to return focus to on close */
    open(triggerEl) {
        if (this.isOpen) return;
        this._trigger = triggerEl || (document.activeElement instanceof HTMLElement ? document.activeElement : null);
        this.root.hidden = false;
        openStack.push(this);
        lockScroll();
        document.addEventListener('keydown', this._onKeydown, true);
        if (this._trigger && this._trigger.hasAttribute('aria-expanded')) {
            this._trigger.setAttribute('aria-expanded', 'true');
        }
        const first = this._focusables()[0];
        (first || this.panel).focus();
    }

    close() {
        const index = openStack.indexOf(this);
        if (index === -1) return;
        openStack.splice(index, 1);
        this.root.hidden = true;
        document.removeEventListener('keydown', this._onKeydown, true);
        unlockScroll();

        const trigger = this._trigger;
        this._trigger = null;
        if (trigger && trigger.hasAttribute('aria-expanded')) {
            trigger.setAttribute('aria-expanded', 'false');
        }
        if (trigger && trigger.isConnected && typeof trigger.focus === 'function') {
            trigger.focus();
        }
        if (typeof this.onClose === 'function') this.onClose();
    }

    _focusables() {
        return Array.from(this.panel.querySelectorAll(FOCUSABLE)).filter(isTabbable);
    }

    _trapTab(event) {
        const items = this._focusables();
        if (items.length === 0) {
            event.preventDefault();
            this.panel.focus();
            return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        const inside = this.panel.contains(active);
        if (event.shiftKey && (active === first || !inside)) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && (active === last || !inside)) {
            event.preventDefault();
            first.focus();
        }
    }
}
