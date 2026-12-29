/**
 * ignorePointerClicks — for a button that changes the page at once. The second tap of a double tap
 * would land on whatever is now under the finger, such as a new quest card's Delete button.
 */

/** Longer than a double tap, shorter than finding and tapping something on purpose. */
const WINDOW_MS = 500;

/** With `untilPause`, taps restart the window for this long. So it lasts 10.5 seconds at the most. */
const LONGEST_TAPPING_MS = 10_000;

/**
 * Pressing alone moves focus (Enter would then use that button) and opens a native select. Not
 * touchstart: cancelling it would stop scrolling.
 */
const PRESS_EVENTS = ['pointerdown', 'mousedown'];

let timer = null;
let restartsUntil = 0; // when ignored taps stop restarting the window; 0 when they do not

function startWindow() {
    clearTimeout(timer);
    timer = setTimeout(() => {
        restartsUntil = 0;
        document.removeEventListener('click', stopPointerClick, true);
        PRESS_EVENTS.forEach((type) => document.removeEventListener(type, stopPress, true));
    }, WINDOW_MS);
}

function onIgnored() {
    if (performance.now() < restartsUntil) startWindow();
}

// No keyboard check: keys never send these, and a pointerdown's detail is always 0.
function stopPress(event) {
    event.preventDefault();
    onIgnored();
}

function stopPointerClick(event) {
    if (event.detail === 0) return; // from the keyboard (or a script)
    event.preventDefault();
    event.stopImmediatePropagation();
    onIgnored();
}

/**
 * Ignore mouse, touch and pen clicks anywhere on the page for a moment. Calling again restarts it.
 * The keyboard always works.
 * @param {{ untilPause?: boolean }} [options] - untilPause: an ignored tap restarts it too, so it ends
 *   only when the player stops tapping. A call without it, in the meantime, does not take that back.
 */
export function ignorePointerClicks({ untilPause = false } = {}) {
    // The same function is only added once.
    document.addEventListener('click', stopPointerClick, true);
    PRESS_EVENTS.forEach((type) => document.addEventListener(type, stopPress, true));
    if (untilPause) restartsUntil = performance.now() + LONGEST_TAPPING_MS;
    startWindow();
}
