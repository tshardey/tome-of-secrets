/**
 * LibraryMap - the painted map of the library: the building in ruins, a piece over it for every
 * room that looks different and for every hallway, an outline to press for each room, and the zoom.
 *
 * It draws a LibraryView (viewModels/libraryMapViewModel.js) and knows nothing about the save. It
 * decides no look and no place: it reports presses, and the next show() says what they changed.
 *
 * NOTES FOR THE CALLER
 * - Nothing is requested before the first show(). A piece is requested the first time its look is
 *   needed. A failed picture is requested again only after open(), once each time.
 * - The stack is the base, the rooms' pieces, then the hallways' in the view's order: each hallway
 *   reaches a little over its neighbor and fades out there. For the same reason a hallway in ruins
 *   lays its ruined piece, where a room in ruins needs none.
 * - The outlines, locks and buttons never wait for a picture. A piece that is late appears when it
 *   comes. One that failed leaves the ruined base to be seen.
 * - When a room changes its look, the old piece and lock stay until the new piece has loaded, has
 *   failed or has not answered for PICTURE_TIMEOUT_MS. A new lock shows at once.
 * - The Heart, and every room with an `enter` in the view, is entered by a press: onEnter, not onRoom.
 *   It has the gold line and the word Enter as long as it can be pressed.
 * - onWing, onRoom and onEnter are not called while the map moves, nor for a press that began before
 *   it was still (held until then, or delivered late), nor between enterRoom() and reset().
 * - A finger's tap just beside a room or a wing presses it: the browser moves the tap to a button near
 *   it. What is entered wants the finger on it, because it leads out of the section.
 * - A movement ends when its transition does, or after MOVE_TIMEOUT_MS at the latest: then it jumps
 *   to its end, so the map is really still when isMoving() says so.
 * - show() with the place already on screen does not restart or stop a movement. During and after
 *   enterRoom() it updates looks and labels only; the map goes to that place at reset().
 * - enterRoom() leaves the map zoomed in and dark until reset(), or until open(). It resolves true at the end of the
 *   movement, or false if reset() or destroy() came first, or if nothing was ever shown.
 * - The first show() is never animated.
 * - onPoint reports the button under the mouse, otherwise the focused one. Touch does not point.
 * - "Skip the map" moves focus to the element with data-library="heading", wherever it is.
 * - The frame must have no border and no padding: its width is the map's width.
 *
 * WHAT THE STYLESHEET MUST DO (library-map.css)
 * The component sets the stack's transform, each piece's box, and --map-scale. All else is CSS. With
 * prefers-reduced-motion, CSS turns off every transition below.
 *
 * The frame (the caller's element), given the class .library-map-frame
 *   position: relative; aspect-ratio: 4 / 3; the night color as background; touch-action:
 *   manipulation. overflow: clip, not only hidden: focusing a room at the edge would scroll it.
 *   .library-map--no-art      the base failed or timed out: show the message, fill the rooms
 *                             without .has-art, and give all of them a visible line.
 *   .library-map--close       zoomed in: larger locks. It comes and goes with the transform, so that
 *                             their size can change along with it.
 *   .library-map--wings       a press picks a wing: .library-map__hit takes a line 24 px wide, in the
 *                             map's pixels, so that the walls between a wing's rooms count.
 *   .library-map--entering    the veil is opaque.
 *   .is-moving                the only time the stack and the veil have a transition. The stack's:
 *                             transform, 450 ms, and --map-scale and the locks' size with the same time
 *                             and curve: any difference shows as locks that change size. The veil's:
 *                             opacity, from 40% of that time to its end.
 * .library-map__skip          a button, first in the frame. Invisible, and takes no press, until focused.
 * .library-map__stack         position: absolute; the map's own size (2048 x 1536); transform-origin:
 *                             0 0. No will-change: Chrome would keep the zoomed map blurred.
 *                             Inline: transform; --map-scale, screen pixels per map pixel. Divide
 *                             by it whatever keeps its size on screen (lines, locks, Enter). It
 *                             stays as it was while a room is entered.
 * .library-map__piece         an <img>, the base or a piece. position: absolute; display: block;
 *                             pointer-events: none; no max-width, border or shadow from site-wide
 *                             rules; opacity: 0, and 1 with .on; fades opacity and filter in .5s.
 *                             Inline: left, top, width, height in whole pixels.
 *   .library-map__piece--locked   the gray filter.
 * .library-map__stack > svg   position: absolute; the stack's size.
 * .library-map__wing, __room, __heart   groups; the ones that can be pressed have role="button".
 *   .library-map__hit         fill: transparent, not none, or it takes no press.
 *   .library-map__line        fill: none; pointer-events: none; transparent, and light when its group,
 *                             or the wing around it, is hovered, :focus-visible or .is-picked. Gold
 *                             otherwise for the Heart, and for a room with .library-map__room--open:
 *                             a press enters it.
 *   .library-map__lock        its place is on its parent, so CSS may scale it. Drawn 24 units wide.
 *   .library-map__enter       the word Enter. Centered on its place; pointer-events: none.
 * .library-map__message       over the bottom edge; pointer-events: none; hidden unless --no-art.
 * .library-map__veil          over everything; --room-back, the dark of the room that is entered, which
 *                             the caller sets on the frame; pointer-events: none; opacity: 0.
 */

import { HEART } from '../restoration/rooms.js';
import { boundsOf, zoomTo } from '../utils/mapGeometry.js';
import { toLocalOrCdnUrl } from '../utils/imageCdn.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const NO_ART_TEXT = "The map's picture didn't load. The outlines and the list still work.";

/** How long to wait for a picture that neither loads nor fails. */
const PICTURE_TIMEOUT_MS = 8000;
/** How long to wait for the end of a movement that takes 450 ms. A hidden page never sends it. */
const MOVE_TIMEOUT_MS = 1000;
/** Far more presses than fingers can make while the page is busy. Only presses that never click add up. */
const MAX_WAITING_PRESSES = 20;

const WHOLE_MAP = { x: 0, y: 0, scale: 1 };
const WING_ZOOM = { fill: 0.96, clamp: true };
const ENTER_ZOOM = { fill: 1.5 };
/** Where Enter stands, from the room's center (0) to its lower wall (1): in the Heart, below the round table. */
const ENTER_WORD_AT = 0.66;

function prefersReducedMotion() {
    return typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function svgEl(name, attributes = {}, ...children) {
    const el = document.createElementNS(SVG_NS, name);
    Object.entries(attributes).forEach(([key, value]) => el.setAttribute(key, value));
    el.append(...children);
    return el;
}

function htmlEl(name, className) {
    const el = document.createElement(name);
    el.className = className;
    return el;
}

function createPicture(path, [left, top, width, height]) {
    const img = htmlEl('img', 'library-map__piece');
    img.alt = '';
    img.draggable = false;
    Object.assign(img.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
    return { path, img, status: 'idle' };
}

/** What takes the press, and the line drawn on top of it. */
function createOutline(outline) {
    const points = outline.map((point) => point.join(',')).join(' ');
    return [
        svgEl('polygon', { class: 'library-map__hit', points }),
        svgEl('polygon', { class: 'library-map__line', points })
    ];
}

function createLock([x, y]) {
    return svgEl('g', { transform: `translate(${x} ${y})`, 'aria-hidden': 'true', 'pointer-events': 'none' },
        svgEl('g', { class: 'library-map__lock' },
            svgEl('circle', { r: 12, fill: '#14100d', 'fill-opacity': 0.88 }),
            svgEl('path', { d: 'M-3.6 -1v-2.6a3.6 3.6 0 0 1 7.2 0v2.6', fill: 'none', stroke: '#e0ad4f', 'stroke-width': 2 }),
            svgEl('rect', { x: -5.6, y: -1.4, width: 11.2, height: 8.6, rx: 1.4, fill: '#e0ad4f' }),
            svgEl('circle', { cy: 2.6, r: 1.5, fill: '#14100d' })));
}

function createEnterWord({ outline, center: [x, y] }) {
    const { bottom } = boundsOf([outline]);
    const word = svgEl('text', {
        class: 'library-map__enter', x, y: y + (bottom - y) * ENTER_WORD_AT,
        'text-anchor': 'middle', 'dominant-baseline': 'central', 'aria-hidden': 'true'
    });
    word.textContent = 'Enter';
    return word;
}

/** With a label the element is a button; without one it is only a part of the picture. */
function setButton(el, label) {
    if (label !== null) {
        el.setAttribute('role', 'button');
        el.setAttribute('tabindex', 0);
        el.setAttribute('aria-label', label);
        return;
    }
    if (el === document.activeElement) el.blur(); // not every browser drops focus with the tabindex
    ['role', 'tabindex', 'aria-label'].forEach((name) => el.removeAttribute(name));
}

/** Whether the element can be pressed, and is known to a screen reader, at all. */
function setReachable(el, reachable) {
    if (reachable) {
        el.removeAttribute('aria-hidden');
        el.removeAttribute('pointer-events');
    } else {
        el.setAttribute('aria-hidden', 'true');
        el.setAttribute('pointer-events', 'none');
    }
}

/**
 * @param {Object} options
 * @param {HTMLElement} options.frame - Element the map is drawn in
 * @param {(wingId: string) => void} options.onWing - A wing was pressed in the whole map of a zooming map
 * @param {(roomNumber: string) => void} options.onRoom - A room that cannot be entered was pressed
 * @param {(roomKey: string) => void} options.onEnter - The Heart ('heart') or a room with an `enter` was pressed
 * @param {(label: string|null) => void} [options.onPoint] - The mouse or focus came to a button, or left it
 */
export function createLibraryMap({ frame, onWing, onRoom, onEnter, onPoint = () => {} }) {
    const skip = htmlEl('button', 'library-map__skip');
    skip.type = 'button';
    skip.textContent = 'Skip the map';
    const stack = htmlEl('div', 'library-map__stack');
    const svg = svgEl('svg', { role: 'group', 'aria-label': 'Library map' });
    stack.append(svg);
    const message = htmlEl('p', 'library-map__message');
    message.textContent = NO_ART_TEXT;
    const veil = htmlEl('div', 'library-map__veil');
    frame.classList.add('library-map-frame');
    frame.append(skip, stack, message, veil);

    const slots = new Map();   // by room number, 'heart' or hallway id: { layer, pictures, wanted, el, … }
    const wingEls = new Map(); // by wing id
    const pictureTimers = new Set();
    let base = null;
    let view = null;           // the latest show()'s
    let place = WHOLE_MAP;     // where the latest show() wants the map
    let placed = null;         // where it is, or is going
    let frameWidth = 0;
    let movement = null;       // { timer } while the map moves
    let stillSince = 0;        // when the last movement ended
    let entering = null;       // { promise, resolve } from enterRoom() to reset()
    let waitingPresses = [];   // { time, on }: when a mouse or finger that has not clicked yet went down, and on which button
    let hovered = null;
    let focused = null;
    let reported = null;       // the label onPoint was last given
    let destroyed = false;

    /* ---- Pictures ---- */

    /** Request a picture, unless it was requested before. `onChange` runs when it arrives, fails or is late. */
    function request(picture, onChange) {
        if (picture.status !== 'idle') return;
        picture.status = 'loading';
        const timer = setTimeout(() => {
            pictureTimers.delete(timer);
            picture.status = 'late';
            onChange();
        }, PICTURE_TIMEOUT_MS);
        pictureTimers.add(timer);
        const { img, path } = picture;
        img.src = toLocalOrCdnUrl(path);
        void img.decode().then(
            () => true,
            // decode() can also refuse a picture that did load, for example when memory is short.
            () => img.naturalWidth > 0
        ).then((loaded) => {
            clearTimeout(timer);
            pictureTimers.delete(timer);
            picture.status = loaded ? 'loaded' : 'failed';
            if (!destroyed) onChange();
        });
    }

    function drawBase() {
        base.img.classList.toggle('on', base.status === 'loaded');
        if (base.status === 'loaded') frame.classList.remove('library-map--no-art');
        else if (base.status !== 'loading') frame.classList.add('library-map--no-art');
    }

    function drawLock(slot, isLocked) {
        slot.hasLock = isLocked;
        if (!slot.el) return; // a hallway
        if (isLocked && !slot.lock) {
            slot.lock = createLock(slot.center);
            slot.el.append(slot.lock);
        } else if (!isLocked && slot.lock) {
            slot.lock.remove();
            slot.lock = null;
        }
    }

    function drawEnterWord(slot, room) {
        if (slot.isEntered && !slot.word) {
            slot.word = createEnterWord(room);
            slot.el.append(slot.word);
        } else if (!slot.isEntered && slot.word) {
            slot.word.remove();
            slot.word = null;
        }
    }

    function drawSlot(slot) {
        const { wanted, look, pictures, el } = slot;
        const waits = wanted?.status === 'loading';
        drawLock(slot, look === 'locked' || (waits && slot.hasLock));
        if (waits) return; // the old look stays
        const isShown = wanted?.status === 'loaded';
        pictures.forEach((picture) => picture.img.classList.toggle('on', isShown && picture === wanted));
        el?.classList.toggle('has-art', isShown);
    }

    /** The piece for a look, made the first time it is needed, or null for a room the base already shows. */
    function pieceFor(slot, { look, pieces, box }) {
        if (look === 'ruined' && slot.el) return null;
        const file = look === 'restored' ? 'restored' : 'ruined';
        if (!slot.pictures.has(file)) {
            const picture = createPicture(pieces[file], box);
            slot.pictures.set(file, picture);
            slot.layer.append(picture.img);
        }
        return slot.pictures.get(file);
    }

    function setLook(slot, shape) {
        slot.look = shape.look;
        slot.wanted = pieceFor(slot, shape);
        if (slot.wanted) {
            // Only the wanted piece: one that is leaving keeps its gray while it fades out.
            slot.wanted.img.classList.toggle('library-map__piece--locked', shape.look === 'locked');
            request(slot.wanted, () => drawSlot(slot));
        }
        drawSlot(slot);
    }

    /* ---- Elements ---- */

    /** A room (with its outline `el`) or a hallway. Its own layer keeps its place in the stack. */
    function addSlot(key, { el = null, center = null } = {}) {
        const layer = document.createElement('div');
        svg.before(layer);
        slots.set(key, {
            layer, el, center, pictures: new Map(), look: null, wanted: null, hasLock: false, lock: null,
            isEntered: false, word: null // whether a press goes in, and the word that says so
        });
    }

    /** Everything that never changes: made by the first show(), in the order of the Tab key. */
    function build() {
        const [width, height] = view.map.size;
        svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
        base = createPicture(view.map.base, [0, 0, width, height]);
        stack.prepend(base.img);

        const heart = svgEl('g', { class: 'library-map__heart', 'data-map-heart': '' },
            ...createOutline(view.heart.outline));
        addSlot(HEART, { el: heart });
        slots.get(HEART).isEntered = true;
        drawEnterWord(slots.get(HEART), view.heart);
        svg.append(heart);

        view.wings.filter(({ isHeart }) => !isHeart).forEach((wing) => {
            const wingEl = svgEl('g', { class: 'library-map__wing', 'data-map-wing': wing.id });
            wing.rooms.forEach(({ number, outline, center }) => {
                const el = svgEl('g', { class: 'library-map__room', 'data-map-room': number }, ...createOutline(outline));
                addSlot(number, { el, center });
                wingEl.append(el);
            });
            wingEls.set(wing.id, wingEl);
            svg.append(wingEl);
        });
        view.halls.forEach(({ id }) => addSlot(id));
    }

    /** Looks, labels, and which outlines are buttons. Updated in place, so that focus stays. */
    function draw(zooms) {
        const { place: { wingId, roomNumber }, heart, halls, wings } = view;
        const isClose = zooms && wingId !== null;
        const picksWings = zooms && wingId === null;
        frame.classList.toggle('library-map--wings', picksWings);

        halls.forEach((hall) => setLook(slots.get(hall.id), hall));
        wings.forEach((wing) => {
            const isOnScreen = !isClose || wing.id === wingId;
            const el = wing.isHeart ? slots.get(HEART).el : wingEls.get(wing.id);
            el.classList.toggle('is-picked', !zooms && wing.id === wingId);
            setReachable(el, isOnScreen);
            if (wing.isHeart) {
                setButton(el, isOnScreen ? heart.label : null);
                setLook(slots.get(HEART), heart);
                return;
            }
            setButton(el, picksWings ? wing.label : null);
            wing.rooms.forEach((room) => {
                const slot = slots.get(room.number);
                const isButton = isOnScreen && !picksWings;
                const isPicked = isButton && room.number === roomNumber;
                setButton(slot.el, isButton ? room.label : null);
                slot.el.classList.toggle('is-picked', isPicked);
                slot.isEntered = isButton && Boolean(room.enter);
                slot.el.classList.toggle('library-map__room--open', slot.isEntered);
                drawEnterWord(slot, room);
                if (isButton && !slot.isEntered) slot.el.setAttribute('aria-pressed', String(isPicked));
                else slot.el.removeAttribute('aria-pressed');
                setLook(slot, room);
            });
        });
    }

    /* ---- Moving ---- */

    const isMoving = () => movement !== null;

    function measure() {
        // A section that is not open has no width. Keep the last one: it is the best guess for its return.
        frameWidth = frame.getBoundingClientRect().width || frameWidth;
    }

    function applyPlace() {
        if (!frameWidth || !placed) return;
        const scale = (frameWidth / view.map.size[0]) * placed.scale;
        stack.style.transform = `translate(${placed.x * frameWidth}px, ${placed.y * frameWidth}px) scale(${scale})`;
        // On the way in, locks and lines grow with the picture. Otherwise they would shrink at the first step.
        if (entering) return;
        stack.style.setProperty('--map-scale', scale);
        frame.classList.toggle('library-map--close', placed !== WHOLE_MAP);
    }

    function endMovement() {
        if (!movement) return;
        clearTimeout(movement.timer);
        movement = null;
        stillSince = performance.now();
        frame.classList.remove('is-moving'); // without a transition, it is at its end at once
        entering?.resolve(true);
    }

    function moveTo(next, animate) {
        const isThere = placed && ['x', 'y', 'scale'].every((key) => placed[key] === next[key]);
        if (isThere) return;
        measure();
        if (movement) clearTimeout(movement.timer);
        // Start from where the map was last put, also when that was a moment ago.
        void stack.offsetWidth;
        movement = { timer: setTimeout(endMovement, MOVE_TIMEOUT_MS) };
        placed = next;
        frame.classList.toggle('library-map--entering', entering !== null);
        if (animate && !prefersReducedMotion()) {
            frame.classList.add('is-moving');
            applyPlace();
        } else {
            applyPlace();
            endMovement();
        }
    }

    function onTransitionEnd(event) {
        if (event.target !== stack || event.propertyName !== 'transform') return;
        // The end of an earlier movement can arrive after the next has begun. (jsdom has no getAnimations.)
        const isRunning = stack.getAnimations?.().some(({ transitionProperty, playState }) =>
            transitionProperty === 'transform' && playState !== 'finished');
        if (!isRunning) endMovement();
    }

    function placeOf({ place: { wingId }, map, heart, wings }, zooms) {
        const wing = zooms && wings.find(({ id }) => id === wingId);
        if (!wing) return WHOLE_MAP;
        const outlines = wing.isHeart ? [heart.outline] : wing.rooms.map(({ outline }) => outline);
        return zoomTo(boundsOf(outlines), map.size, WING_ZOOM);
    }

    /** In through the lower door: centered between it and the middle, where the Heart's round table is. */
    function placeInRoom({ outline, center }) {
        const bounds = boundsOf([outline]);
        const down = (center[1] + bounds.bottom) / 2 - (bounds.top + bounds.bottom) / 2;
        return zoomTo({ ...bounds, top: bounds.top + down, bottom: bounds.bottom + down }, view.map.size, ENTER_ZOOM);
    }

    /* ---- Presses and pointing ---- */

    const buttonAt = (target) => target?.closest?.('[role="button"]') || null;

    /** A busy page gets several presses first and their clicks after them, so the latest press may be another click's. */
    function pressOf({ timeStamp }) {
        return waitingPresses.filter(({ time }) => time <= timeStamp).pop() ?? null;
    }

    function press(el, event) {
        // A click has the time of its release. The press may have begun while the map still moved; and
        // on a slow phone a whole tap made during a movement can arrive after its end.
        const began = event.detail > 0 ? pressOf(event) : null;
        if (!el || isMoving() || entering || (began?.time ?? event.timeStamp) < stillSince) return;
        const { mapHeart, mapWing, mapRoom } = el.dataset;
        const key = mapHeart !== undefined ? HEART : mapRoom;
        if (slots.get(key)?.isEntered) {
            if (!began || began.on === el) onEnter(key);
        } else if (mapRoom !== undefined) onRoom(mapRoom);
        else onWing(mapWing);
    }

    function reportPoint() {
        const label = [hovered, focused].map((el) => el?.getAttribute('aria-label')).find(Boolean) || null;
        if (label === reported) return;
        reported = label;
        onPoint(label);
    }

    svg.addEventListener('pointerdown', ({ timeStamp, clientX, clientY }) => {
        // Not the event's target: the browser may have moved that to a button near the finger already.
        const on = buttonAt(document.elementFromPoint(clientX, clientY));
        waitingPresses = [...waitingPresses, { time: timeStamp, on }].slice(-MAX_WAITING_PRESSES);
    });
    svg.addEventListener('pointercancel', () => { waitingPresses.pop(); });
    svg.addEventListener('click', (event) => {
        press(buttonAt(event.target), event);
        waitingPresses = waitingPresses.filter(({ time }) => time > event.timeStamp);
    });
    svg.addEventListener('keydown', (event) => {
        const target = buttonAt(event.target);
        if (!target || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault(); // Space would scroll the page
        if (!event.repeat) press(target, event);
    });
    svg.addEventListener('pointerover', (event) => {
        if (event.pointerType === 'touch') return;
        hovered = buttonAt(event.target);
        reportPoint();
    });
    svg.addEventListener('pointerleave', () => {
        hovered = null;
        reportPoint();
    });
    // On the stack: with a focus listener, Chrome makes the svg itself a tab stop.
    stack.addEventListener('focusin', (event) => {
        focused = buttonAt(event.target);
        reportPoint();
    });
    stack.addEventListener('focusout', () => {
        focused = null;
        reportPoint();
    });
    skip.addEventListener('click', () => document.querySelector('[data-library="heading"]')?.focus());
    stack.addEventListener('transitionend', onTransitionEnd);
    // Where the browser does not know overflow: clip, the frame can still be scrolled.
    const holdStill = () => {
        frame.scrollLeft = 0;
        frame.scrollTop = 0;
    };
    frame.addEventListener('scroll', holdStill);

    // While the map moves, this only bends the movement to its new end.
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
        const before = frameWidth;
        measure();
        if (frameWidth !== before) applyPlace();
    }) : null;
    observer?.observe(frame);

    /* ---- What the caller uses ---- */

    /** The section was opened: request failed pictures once more, and leave a finished entrance. */
    function open() {
        if (!view || destroyed) return;
        if (entering && !isMoving()) reset(); // a map that was entered is never found dark
        const retry = (picture) => {
            if (picture.status === 'failed') picture.status = 'idle';
        };
        retry(base);
        request(base, drawBase);
        slots.forEach((slot) => {
            slot.pictures.forEach(retry);
            if (slot.wanted) request(slot.wanted, () => drawSlot(slot));
        });
    }

    /**
     * Draw a LibraryView.
     * @param {Object} next - See libraryMapViewModel.js
     * @param {Object} options
     * @param {boolean} options.zooms - Whether a picked wing fills the frame
     * @param {boolean} [options.animate] - false: be there at once
     */
    function show(next, { zooms, animate = true }) {
        if (destroyed) return;
        const isFirst = !view;
        view = next;
        if (isFirst) {
            build();
            request(base, drawBase);
        }
        draw(zooms);
        place = placeOf(view, zooms);
        if (!entering) moveTo(place, animate && !isFirst);
        reportPoint();
    }

    /**
     * @param {string} key - 'heart' or a room's number
     * @returns {Promise<boolean>}
     */
    function enterRoom(key) {
        if (!view || destroyed) return Promise.resolve(false);
        if (entering) return entering.promise;
        entering = {};
        entering.promise = new Promise((resolve) => { entering.resolve = resolve; });
        const { promise } = entering;
        const room = key === HEART ? view.heart : view.wings.flatMap(({ rooms }) => rooms).find(({ number }) => number === key);
        moveTo(placeInRoom(room), true);
        return promise;
    }

    /** End any movement now, and be where the latest show() wanted. */
    function reset() {
        entering?.resolve(false); // too late to change it if the movement has ended
        entering = null;
        endMovement();
        if (view) moveTo(place, false);
    }

    function destroy() {
        if (destroyed) return;
        reset();
        destroyed = true;
        observer?.disconnect();
        frame.removeEventListener('scroll', holdStill);
        pictureTimers.forEach(clearTimeout);
        [skip, stack, message, veil].forEach((el) => el.remove());
        frame.classList.remove('library-map--no-art', 'library-map--close', 'library-map--wings');
    }

    return {
        open,
        show,
        enterRoom,
        reset,
        isMoving,
        /** Does nothing while that room is no button. */
        focusRoom: (key) => slots.get(key)?.el.focus({ preventScroll: true }),
        destroy
    };
}
