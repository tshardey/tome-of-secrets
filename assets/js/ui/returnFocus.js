/**
 * returnFocus — keeps keyboard focus nearby when a re-render replaces the control just used (#234).
 */

const HELD_KEY_EVENTS = ['keydown', 'keypress', 'keyup'];

/** Shared by every guarded element, so adding it to one that already has it does nothing. */
function ignoreHeldKey(e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (e.type === 'keydown' && !e.repeat) {
        HELD_KEY_EVENTS.forEach((type) => e.currentTarget.removeEventListener(type, ignoreHeldKey));
    } else {
        e.preventDefault();
    }
}

/**
 * Focus an element that replaces the control just used, without scrolling to it. The key that did it may
 * still be down: until a fresh press, its repeats and keyup must not activate (or type in) this one as well.
 */
export function returnFocus(el) {
    if (!el) return;
    HELD_KEY_EVENTS.forEach((type) => el.addEventListener(type, ignoreHeldKey));
    el.focus({ preventScroll: true });
}

/**
 * Whether a click came from a finger or pen, not a key or a mouse. Focusing a text field after one
 * would open the on-screen keyboard. A browser that doesn't say counts any pointer as a tap.
 * @param {MouseEvent} click
 */
export function isTap(click) {
    return click.detail > 0 && click.pointerType !== 'mouse';
}
