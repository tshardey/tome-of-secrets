/**
 * focusTrap — the keyboard focus trap shared by Sheet and DrawerManager (#182).
 *
 * A keydown-based trap rather than `inert` on the background: `inert` needs bookkeeping on every
 * ancestor's siblings and would also disable toasts and popovers that render on <body>.
 */

const FOCUSABLE = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(',');

function isTabbable(el) {
    if (el.getAttribute('tabindex') === '-1') return false;
    // jsdom has no layout, so the `hidden`/`inert` attributes are the portable check.
    if (el.closest('[hidden], [inert]')) return false;
    // In a browser also skip controls under `display: none` (drawers hide whole sections that
    // way); focusing one would fail and let Tab escape. jsdom has no checkVisibility.
    if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ visibilityProperty: true })) return false;
    return true;
}

/**
 * The controls Tab can reach inside `container`, in DOM order.
 * @param {Element|null} container
 * @returns {HTMLElement[]}
 */
export function tabbablesIn(container) {
    if (!container) return [];
    return Array.from(container.querySelectorAll(FOCUSABLE)).filter(isTabbable);
}

/**
 * Keep a Tab / Shift+Tab keydown inside `regions`, wrapping from the last control to the first
 * and back. Tab between two controls of the same region is left to the browser; stepping from
 * one region to the next (e.g. drawer → toast) and focus that has strayed outside every region
 * are moved by hand.
 *
 * @param {KeyboardEvent} event - a keydown whose key is 'Tab'
 * @param {Array<Element|null>} regions - the areas focus may visit, in Tab order; the first is the modal itself
 * @param {HTMLElement} fallback - focused when no region has a tabbable control (give it tabindex="-1")
 */
export function trapTab(event, regions, fallback) {
    const areas = regions.filter(Boolean);
    const items = areas.flatMap(tabbablesIn);
    if (items.length === 0) {
        event.preventDefault();
        fallback.focus();
        return;
    }
    const active = document.activeElement;
    const regionOf = (el) => areas.find((area) => area.contains(el));
    const move = (el) => {
        event.preventDefault();
        el.focus();
    };

    if (!regionOf(active)) {
        move(event.shiftKey ? items[items.length - 1] : items[0]);
        return;
    }
    const index = items.indexOf(active);
    // Inside, but on something the selector doesn't list (the panel itself, a <summary>…).
    if (index === -1) {
        if (active === fallback) move(event.shiftKey ? items[items.length - 1] : items[0]);
        return;
    }
    const next = event.shiftKey
        ? items[(index - 1 + items.length) % items.length]
        : items[(index + 1) % items.length];
    const wraps = event.shiftKey ? index === 0 : index === items.length - 1;
    if (wraps || regionOf(next) !== regionOf(active)) move(next);
}
