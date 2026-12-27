/**
 * ignorePointerClicks — for a button that changes the page at once. The second tap of a double tap
 * would land on whatever is now under the finger, such as a new quest card's Delete button.
 */

/** Longer than a double tap, shorter than finding and tapping something on purpose. */
const WINDOW_MS = 500;

let timer = null;

function stopPointerClick(event) {
    if (event.detail === 0) return; // from the keyboard (or a script)
    event.preventDefault();
    event.stopImmediatePropagation();
}

/** Ignore mouse, touch and pen clicks anywhere on the page for a moment. Calling again restarts it. */
export function ignorePointerClicks() {
    clearTimeout(timer);
    document.addEventListener('click', stopPointerClick, true); // the same function is only added once
    timer = setTimeout(() => {
        document.removeEventListener('click', stopPointerClick, true);
    }, WINDOW_MS);
}
