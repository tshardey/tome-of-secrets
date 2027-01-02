/**
 * PlacePanel - on Decorate, what stands in each of the room's spots. One button per spot; pressing
 * it unfolds the things that may stand there. The panel draws what getView() says and passes the
 * player's choices back: it knows no room, no save and no rule of what may stand where.
 *
 * Buttons are matched to the view by id and updated in place, so a redraw keeps focus. When the
 * focused thing is gone, focus goes to its spot's button.
 *
 * The panel is inside the character sheet's form, which saves every element with an id. So nothing
 * here has one (hence no aria-controls: the list follows its button), and every button is
 * type="button".
 */

import { ignorePointerClicks } from '../ui/ignorePointerClicks.js';
import { PHONE_QUERY } from '../ui/shellNav.js';

/** A double tap, as in DecoratePanel.js: this soon, and this near, in px. */
const DOUBLE_TAP_MS = 500;
const DOUBLE_TAP_PX = 30;

const NO_PICTURE = 'No picture yet. Its bonus still works.';
const COMES_BACK = 'It comes back on your next visit while its atmosphere is selected.';

/** The headings in their order. `verb`: how a thing is there. */
const KINDS = [
    {
        kind: 'floor', heading: 'On the floor', verb: 'now stands',
        nothing: "Equip a familiar, or put one in this room's slot, and you can place it here. Some of the month's atmospheres can stand here too."
    },
    {
        kind: 'wall', heading: 'On the wall', verb: 'now hangs',
        nothing: "Equip an item, or put one in this room's slot, and you can place it here."
    },
    {
        kind: 'own', heading: 'A place of its own', verb: 'is now',
        nothing: "Only one thing fits here. Equip it, or put it in this room's slot, and you can place it here."
    }
];

const PANEL_HTML = `<h3 class="place-panel__heading" data-place="heading" tabindex="-1">What stands here</h3>
    ${KINDS.map(({ kind, heading }) => `<div role="group" aria-label="${heading}" data-place-kind="${kind}">
        <h4 class="place-panel__label">${heading}</h4>
        <div class="place-panel__spots" data-place="spots"></div>
    </div>`).join('')}
    <p class="visually-hidden" aria-live="polite" data-place="live"></p>`;

const SPOT_HTML = `<button type="button" class="place-panel__spot" data-place="toggle">
        <span class="place-panel__name" data-place="name"></span>
        <span class="place-panel__note" data-place="holds"></span>
    </button>`;

const LIST_HTML = `<div data-place="things"></div>
    <p class="place-panel__nothing" data-place="nothing"></p>`;

const THING_HTML = `<span class="place-panel__name" data-place="name"></span>
    <span class="place-panel__note" data-place="note"></span>`;

/** Stands in the list as a thing without an id. */
const LEAVE_EMPTY = { id: null, name: 'Leave it empty', note: '', elsewhere: null, hasPicture: true };

const part = (name, within) => within.querySelector(`[data-place="${name}"]`);
const matchesMedia = (query) => Boolean(window.matchMedia?.(query).matches);

/** 'By the hearth' inside a sentence. */
const midSentence = (name) => name.charAt(0).toLowerCase() + name.slice(1);

function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
}

function make(tag, className, html) {
    const el = document.createElement(tag);
    el.className = className;
    el.innerHTML = html;
    return el;
}

/**
 * Make the children of `parent` match `items`, keeping the element of every id that stays.
 * `idOf` remembers which element is whose, since an id can be any text, or null.
 */
function matchChildren(parent, items, idOf, create) {
    const old = new Map([...parent.children].map((el) => [idOf.get(el), el]));
    const wanted = items.map(({ id }) => {
        const el = old.get(id) ?? create();
        idOf.set(el, id);
        return el;
    });
    [...parent.children].filter((el) => !wanted.includes(el)).forEach((el) => el.remove());
    wanted.forEach((el, index) => {
        if (parent.children[index] !== el) parent.insertBefore(el, parent.children[index] ?? null);
    });
    return wanted;
}

function noteOf({ note, elsewhere, hasPicture, comesBack }) {
    if (!hasPicture) return NO_PICTURE;
    if (comesBack) return COMES_BACK;
    return elsewhere ? `Now ${midSentence(elsewhere)}` : note;
}

function holdsText({ holds, isWaiting }) {
    if (!holds) return 'Empty';
    return isWaiting ? `${holds}, not here now` : holds;
}

/**
 * @typedef {Object} PlaceView
 * @property {Array<{ id: string, name: string, kind: 'floor'|'wall'|'own', isOpen: boolean,
 *   holds: string|null, isWaiting: boolean }>} spots - `holds`: the name of the thing picked;
 *   `isWaiting`: it is not available now. At most one is open
 * @property {Array<{ id: string, name: string, note: string, isHere: boolean, elsewhere: string|null,
 *   hasPicture: boolean, comesBack?: boolean }>} things - For the open spot, in the order to show, those
 *   without a picture last. `elsewhere`: the name of the spot it stands in now; `comesBack`: it stands
 *   in none, and gets one by itself on the next visit
 */

/**
 * @param {Object} options
 * @param {HTMLElement} options.root - Filled by the first render(). Its class is `place-panel`
 * @param {() => PlaceView} options.getView
 * @param {(spotId: string|null) => void} options.onOpen - The next getView() must know it
 * @param {(spotId: string, pieceId: string|null) => void} options.onPick - null leaves the spot
 *   empty. When it returns, getView() must tell whether the choice was taken
 */
export function createPlacePanel({ root, getView, onOpen, onPick }) {
    const spotIds = new WeakMap(); // a spot's element → its id
    const thingIds = new WeakMap(); // a thing's button → its id
    let isBuilt = false;
    let lastPick = null; // the click that last chose: { button, x, y, time }

    const openSpot = () => getView().spots.find(({ isOpen }) => isOpen) ?? null;
    const spotElOf = (el) => el.closest('[data-place-spot]');
    const toggleOf = (id) => {
        const spotEl = [...root.querySelectorAll('[data-place-spot]')].find((el) => spotIds.get(el) === id);
        return spotEl && part('toggle', spotEl);
    };

    function renderThing(button, spot, thing) {
        const { id, name, isHere, hasPicture } = thing;
        setText(part('name', button), name);
        setText(part('note', button), noteOf(thing));
        button.setAttribute('aria-pressed', String(id === null ? !spot.holds : isHere));
        // Not `disabled`: a press says why, and the keyboard can reach it.
        if (hasPicture) button.removeAttribute('aria-disabled');
        else button.setAttribute('aria-disabled', 'true');
    }

    function renderList(spotEl, spot, things) {
        let list = part('list', spotEl);
        if (!spot.isOpen) {
            list?.remove();
            return;
        }
        if (!list) {
            list = make('div', 'place-panel__list', LIST_HTML);
            list.dataset.place = 'list';
            list.setAttribute('role', 'group');
            spotEl.append(list);
        }
        list.setAttribute('aria-label', spot.name);
        const shown = [LEAVE_EMPTY, ...things];
        const buttons = matchChildren(part('things', list), shown, thingIds, () => {
            const button = make('button', 'place-panel__thing', THING_HTML);
            button.type = 'button';
            button.dataset.place = 'thing';
            return button;
        });
        buttons.forEach((button, index) => renderThing(button, spot, shown[index]));
        const nothing = part('nothing', list);
        nothing.hidden = things.length > 0;
        setText(nothing, KINDS.find(({ kind }) => kind === spot.kind).nothing);
    }

    function render() {
        // From before the drawing, since the browser drops focus as soon as a button is removed or moved.
        const focused = root.contains(document.activeElement) ? document.activeElement : null;
        const focusedSpot = focused && spotElOf(focused);
        const { spots, things } = getView();
        if (!isBuilt) root.innerHTML = PANEL_HTML;
        isBuilt = true;
        for (const { kind } of KINDS) {
            const group = root.querySelector(`[data-place-kind="${kind}"]`);
            const ofKind = spots.filter((spot) => spot.kind === kind);
            group.hidden = ofKind.length === 0;
            const spotEls = matchChildren(part('spots', group), ofKind, spotIds, () => make('div', 'place-panel__place', SPOT_HTML));
            spotEls.forEach((el, index) => {
                const spot = ofKind[index];
                el.dataset.placeSpot = spot.id;
                const toggle = part('toggle', el);
                toggle.setAttribute('aria-expanded', String(spot.isOpen));
                setText(part('name', toggle), spot.name);
                setText(part('holds', toggle), holdsText(spot));
                renderList(el, spot, things);
            });
        }
        if (!focused || document.activeElement === focused) return;
        const next = [focused, focusedSpot && part('toggle', focusedSpot), part('heading', root)]
            .find((el) => el && root.contains(el));
        // The page scrolls to another element: after a long list its spot can be far out of sight.
        next.focus({ preventScroll: next === focused });
    }

    /** The same text twice is not read out again, so it then gets a space that is not seen. */
    function announce(text) {
        const live = part('live', root);
        live.textContent = text && live.textContent === text ? `${text}\u00a0` : text;
    }

    function open(spotId) {
        ignorePointerClicks(); // the page moves: a second tap would land on something else
        announce('');
        onOpen(spotId);
        render();
        const toggle = spotId === null ? null : toggleOf(spotId);
        if (!toggle) return;
        // The space for the header, and for the picture pinned on the phone, is `scroll-margin` in place-panel.css.
        const isPhone = matchesMedia(PHONE_QUERY);
        // Low in the window, the spot would show and its list not: go by the first thing, just below it.
        const isLow = toggle.getBoundingClientRect().top > window.innerHeight / 2;
        const target = !isPhone && isLow ? part('thing', spotElOf(toggle)) : toggle;
        target.scrollIntoView({
            block: isPhone ? 'start' : 'nearest',
            behavior: matchesMedia('(prefers-reduced-motion: reduce)') ? 'auto' : 'smooth'
        });
    }

    function pick(spotId, pieceId) {
        announce('');
        const stayed = getView().things.filter(({ comesBack }) => !comesBack).map(({ id }) => id);
        onPick(spotId, pieceId);
        render();
        const { spots, things } = getView();
        const spot = spots.find(({ id }) => id === spotId);
        if (!spot) return;
        const where = midSentence(spot.name);
        const taken = things.find(({ id, comesBack }) => comesBack && stayed.includes(id)); // out of its spot just now
        const more = taken ? ` ${taken.name}: ${COMES_BACK}` : '';
        if (pieceId === null) {
            if (!spot.holds) announce(`${spot.name}: empty now.${more}`);
            return;
        }
        const thing = things.find(({ id }) => id === pieceId);
        const { verb } = KINDS.find(({ kind }) => kind === spot.kind);
        if (thing?.isHere) announce(`${thing.name} ${verb} ${where}.${more}`);
    }

    /** The same place as the thing just tapped, but another button: the list moved in between. */
    function isStrayTap({ detail, clientX, clientY, timeStamp }, button) {
        if (!lastPick || detail === 0 || button === lastPick.button) return false; // 0: from the keyboard
        return timeStamp - lastPick.time < DOUBLE_TAP_MS
            && Math.hypot(clientX - lastPick.x, clientY - lastPick.y) < DOUBLE_TAP_PX;
    }

    function onClick(event) {
        const button = event.target instanceof Element ? event.target.closest('button') : null;
        if (!button || isStrayTap(event, button)) return;
        lastPick = null;
        const spotId = spotIds.get(spotElOf(button));
        if (button.dataset.place === 'toggle') {
            open(button.getAttribute('aria-expanded') === 'true' ? null : spotId);
            return;
        }
        if (event.detail > 0) lastPick = { button, x: event.clientX, y: event.clientY, time: event.timeStamp };
        if (button.getAttribute('aria-disabled') === 'true') announce(NO_PICTURE);
        else pick(spotId, thingIds.get(button));
    }

    function onKeyDown(event) {
        if (event.key === 'Enter' && event.repeat) event.preventDefault(); // held: it presses once
        if (event.key !== 'Escape') return;
        const spot = openSpot();
        if (!spot) return;
        event.preventDefault();
        event.stopPropagation();
        close();
        toggleOf(spot.id)?.focus();
    }

    function close() {
        if (!openSpot()) return;
        onOpen(null);
        render();
    }

    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKeyDown);

    return {
        render,
        /** Close the open list, if there is one. Focus in it goes to its spot. */
        close,
        destroy() {
            root.removeEventListener('click', onClick);
            root.removeEventListener('keydown', onKeyDown);
        }
    };
}
