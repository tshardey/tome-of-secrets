/**
 * ignorePointerClicks — for a button that changes the page at once. The second tap of a double tap
 * would land on whatever is now under the finger, such as a new quest card's Delete button.
 */

/** Longer than a double tap, shorter than finding and tapping something on purpose. */
const WINDOW_MS = 500;

/**
 * Pressing alone moves focus (Enter would then use that button) and opens a native select. Not
 * touchstart: cancelling it would stop scrolling.
 */
const PRESS_EVENTS = ['pointerdown', 'mousedown'];

let timer = null;

// No keyboard check: keys never send these, and a pointerdown's detail is always 0.
function stopPress(event) {
    event.preventDefault();
}

function stopPointerClick(event) {
    if (event.detail === 0) return; // from the keyboard (or a script)
    event.preventDefault();
    event.stopImmediatePropagation();
}

/** Ignore mouse, touch and pen clicks anywhere on the page for a moment. Calling again restarts it. */
export function ignorePointerClicks() {
    clearTimeout(timer);
    // The same function is only added once.
    document.addEventListener('click', stopPointerClick, true);
    PRESS_EVENTS.forEach((type) => document.addEventListener(type, stopPress, true));
    timer = setTimeout(() => {
        document.removeEventListener('click', stopPointerClick, true);
        PRESS_EVENTS.forEach((type) => document.removeEventListener(type, stopPress, true));
    }, WINDOW_MS);
}
