/**
 * DecoratePanel - the Decorate screen beside the room: the reader's skin tone, then wallpaper, rug
 * and booth leather. It draws what getView() says and passes the player's choices back;
 * HeartRoomController decides what they do and is the only one to touch the save.
 *
 * Everything is built once and then updated in place. Trying colors quickly is not guarded against
 * double taps, so nothing may move under the finger: each group keeps one row of fixed height
 * (.heart-decorate__row) for its text and its Buy and Put it back buttons. On the phone that row
 * can be below the fold: revealRow() scrolls to it after the tap. So a quick second tap can land on
 * another button than the player saw there. Buy, which cannot be undone, ignores every press of a
 * pointer until the player has stopped tapping; the other buttons ignore only a double tap.
 *
 * The panel is inside the character sheet's form, which saves every element with an id. So
 * nothing here has one, and every button is type="button".
 */

import { SKIN_TONES } from '../config/decorConfig.js';
import { count } from '../services/sprintRules.js';
import { escapeHtml } from '../utils/sanitize.js';

/** A double tap: this soon (as in ignorePointerClicks.js), and this near, in px. */
const DOUBLE_TAP_MS = 500;
const DOUBLE_TAP_PX = 30;

/** How long after a pointer chose an item, or last pressed in the panel since, Buy ignores it. */
const BUY_GUARD_MS = 800;

const HINT = 'Tap one to try it in the room.';
const TINT_FAILED = "The color can't be shown right now.";

/** 'Burgundy needs 12 more points.' */
export const shortText = (name, missingPoints) => `${name} needs ${count(missingPoints, 'more point')}.`;

function toneHtml([id, name, swatch]) {
    return `<button type="button" class="heart-decorate__tone" data-decor-tone="${escapeHtml(id)}"
        aria-label="${escapeHtml(name)}" style="background-color: ${escapeHtml(swatch)}"></button>`;
}

function itemHtml({ id, name, swatch }) {
    return `<button type="button" class="heart-decorate__item" data-decor-item="${escapeHtml(id)}">
        <span class="heart-decorate__swatch" style="background-color: ${escapeHtml(swatch)}" aria-hidden="true"></span>
        <span class="heart-decorate__name">${escapeHtml(name)}</span>
        <span class="heart-decorate__status" data-decor="status"></span>
    </button>`;
}

function groupHtml({ id, name, items }) {
    return `<div class="heart-decorate__group" role="group" aria-label="${escapeHtml(name)}" data-decor-group="${escapeHtml(id)}">
        <h4 class="heart-decorate__label">${escapeHtml(name)}</h4>
        <p class="heart-decorate__locked" data-decor="locked"></p>
        <div data-decor="open">
            <div class="heart-decorate__items">${items.map(itemHtml).join('')}</div>
            <div class="heart-decorate__row" data-decor="row">
                <div class="heart-decorate__actions" data-decor="actions">
                    <button type="button" class="rpg-btn rpg-btn-primary" data-decor="buy"></button>
                    <button type="button" class="rpg-btn rpg-btn-secondary" data-decor="put-back">Put it back</button>
                </div>
                <p class="heart-decorate__text" data-decor="text"></p>
            </div>
        </div>
    </div>`;
}

function panelHtml({ groups }) {
    return `<div class="heart-decorate__top">
            <h3 class="heart-decorate__heading" data-decor="heading" tabindex="-1">Decorate</h3>
            <p class="heart-decorate__balance" data-decor="balance"></p>
            <button type="button" class="rpg-btn rpg-btn-secondary" data-decor="done">Done</button>
        </div>
        <div role="group" aria-label="Your reader's skin tone">
            <h4 class="heart-decorate__label">Your reader's skin tone</h4>
            <div class="heart-decorate__tones">${SKIN_TONES.map(toneHtml).join('')}</div>
            <p class="heart-decorate__tone-name" data-decor="tone-name"></p>
        </div>
        ${groups.map(groupHtml).join('')}`;
}

const STATUS = {
    'in-use': () => 'In use',
    owned: () => 'Owned',
    'for-sale': ({ price }) => count(price, 'point')
};

/**
 * The line about a color that cannot be shown, with what the player can still do. It gives way to
 * the long message that may stand beside an item being tried: the row has room for three lines on
 * the narrowest phone, not for both.
 */
function tintText({ trying, message }) {
    if (!trying) return `${TINT_FAILED} You can still use it.`;
    if (trying.isRefusedAsLocked) return TINT_FAILED;
    if (message) return '';
    return trying.missingPoints > 0 ? TINT_FAILED : `${TINT_FAILED} You can still buy and use it.`;
}

function rowText(group) {
    const { trying, message, tintFailed } = group;
    const lines = [message];
    if (trying?.missingPoints > 0) lines.push(shortText(trying.name, trying.missingPoints));
    if (tintFailed) lines.push(tintText(group));
    return lines.filter(Boolean).join(' ') || (trying ? '' : HINT);
}

function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
}

/**
 * @typedef {Object} DecorateView
 * @property {number} balance
 * @property {string} skinTone
 * @property {boolean} buying - Buy ignores presses meanwhile
 * @property {Array<{ id: string, name: string, lockedText: string|null, tintFailed: boolean,
 *   items: Array<{ id: string, name: string, swatch: string, price: number,
 *     state: 'in-use'|'owned'|'for-sale', isShown: boolean }>,
 *   trying: { itemId: string, name: string, price: number, missingPoints: number,
 *     isRefusedAsLocked: boolean }|null,
 *   message: string|null }>} groups - `items`: the original look first, with price 0
 */

/**
 * @param {Object} options
 * @param {HTMLElement} options.root - Filled by the first render()
 * @param {() => DecorateView} options.getView
 * @param {(tone: string) => void} options.onTone
 * @param {(groupId: string, itemId: string) => void} options.onPick
 * @param {() => void} options.onBuy - The item being tried
 * @param {() => void} options.onPutBack
 * @param {() => void} options.onClose
 */
export function createDecoratePanel({ root, getView, onTone, onPick, onBuy, onPutBack, onClose }) {
    let isBuilt = false;
    let lastPick = null; // the click that last chose an item: { button, x, y, time }
    let buyGuardedUntil = -Infinity; // on the clock of event.timeStamp
    const part = (name, within = root) => within.querySelector(`[data-decor="${name}"]`);
    const groupEl = (id) => root.querySelector(`[data-decor-group="${id}"]`);
    const itemEl = (groupId, itemId) => groupEl(groupId).querySelector(`[data-decor-item="${itemId}"]`);

    function renderGroup(group, buying) {
        const el = groupEl(group.id);
        const { lockedText, trying, message } = group;
        const isLocked = lockedText !== null;
        part('locked', el).hidden = !isLocked;
        part('open', el).hidden = isLocked;
        setText(part('locked', el), isLocked ? [message, lockedText].filter(Boolean).join(' ') : '');

        group.items.forEach((item) => {
            const button = itemEl(group.id, item.id);
            button.setAttribute('aria-pressed', String(item.isShown));
            setText(part('status', button), STATUS[item.state](item));
        });

        setText(part('text', el), rowText(group));
        part('actions', el).hidden = !trying;
        const buy = part('buy', el);
        buy.hidden = !trying || trying.missingPoints > 0;
        // Not `disabled`, which would drop keyboard focus.
        buy.setAttribute('aria-disabled', String(buying));
        setText(buy, trying ? `Buy ${trying.name} for ${count(trying.price, 'point')}` : '');
    }

    /**
     * Focus on a button that has just gone moves to the look now on show, or to the heading.
     * `focused`: from before the drawing, since Chrome drops focus as soon as a button is hidden.
     */
    function rescueFocus(focused) {
        if (!root.contains(focused) || !focused.closest('[data-decor-group] [hidden], [data-decor-group] [hidden] *')) return;
        const shown = focused.closest('[data-decor-group]').querySelector('[aria-pressed="true"]');
        (shown && !shown.closest('[hidden]') ? shown : part('heading')).focus({ preventScroll: true });
    }

    function render() {
        const view = getView();
        const focused = document.activeElement;
        if (!isBuilt) root.innerHTML = panelHtml(view);
        isBuilt = true;
        setText(part('balance'), count(view.balance, 'point'));
        root.querySelectorAll('[data-decor-tone]').forEach((el) =>
            el.setAttribute('aria-pressed', String(el.dataset.decorTone === view.skinTone)));
        setText(part('tone-name'), SKIN_TONES.find(([id]) => id === view.skinTone)?.[1] ?? '');
        view.groups.forEach((group) => renderGroup(group, view.buying));
        rescueFocus(focused);
    }

    /** The same place as the item just tapped, but another button: the panel scrolled in between. */
    function isStrayTap({ detail, clientX, clientY, timeStamp }, pressed) {
        if (!lastPick || detail === 0 || pressed === lastPick.button) return false; // 0: from the keyboard
        return timeStamp - lastPick.time < DOUBLE_TAP_MS
            && Math.hypot(clientX - lastPick.x, clientY - lastPick.y) < DOUBLE_TAP_PX;
    }

    /** Whether Buy ignores this press, wherever it lands. Each press meanwhile starts the time again. */
    function isTooSoonToBuy({ detail, timeStamp }, pressed) {
        if (detail === 0) return false; // from the keyboard
        const isGuarded = timeStamp < buyGuardedUntil;
        if (isGuarded || pressed?.dataset.decorItem) buyGuardedUntil = timeStamp + BUY_GUARD_MS;
        return isGuarded;
    }

    function onClick(event) {
        const pressed = event.target instanceof Element ? event.target.closest('button') : null;
        const tooSoonToBuy = isTooSoonToBuy(event, pressed);
        if (!pressed || isStrayTap(event, pressed)) return;
        const { decor, decorTone, decorItem } = pressed.dataset;
        if (decor === 'buy' && tooSoonToBuy) return;
        lastPick = decorItem && event.detail > 0
            ? { button: pressed, x: event.clientX, y: event.clientY, time: event.timeStamp }
            : null;
        if (decorTone) onTone(decorTone);
        else if (decorItem) onPick(pressed.closest('[data-decor-group]').dataset.decorGroup, decorItem);
        else if (decor === 'buy') onBuy();
        else if (decor === 'put-back') onPutBack();
        else if (decor === 'done') onClose();
    }

    root.addEventListener('click', onClick);

    return {
        render,
        /** A heading, not a button: a held Enter would press that too. */
        focusHeading() {
            part('heading').focus({ preventScroll: true });
        },
        /**
         * Scroll no further than it takes to see a group's buttons and the room below them, where a
         * refusal may be written later. The space around it is `scroll-margin` in heart-room.css.
         */
        revealRow(groupId, { behavior }) {
            part('row', groupEl(groupId)).scrollIntoView({ block: 'nearest', behavior });
        },
        focusItem(groupId, itemId) {
            itemEl(groupId, itemId).focus({ preventScroll: true });
        },
        destroy() {
            root.removeEventListener('click', onClick);
        }
    };
}
