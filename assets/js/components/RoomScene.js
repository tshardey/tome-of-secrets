/**
 * RoomScene - the picture of one room of the library: a stack of layers that line up, the
 * objects in front of them, a camera, and an outline to select each repair.
 *
 * It draws the room it is given (restoration/rooms.js) as roomViewModel describes it, and knows
 * nothing about the save. Files, positions and paint order come from the room's data; looks and
 * fades from heart-room.css, whose class names start with `heart-` for every room.
 *
 * NOTES FOR THE CONTROLLER
 * - show() resolves once the room is visible: the theme's pictures have loaded or failed, or
 *   PICTURE_TIMEOUT_MS has passed. A replaced show() resolves when the latest one is visible.
 * - Pictures that arrive after the timeout still appear. The no-art mark clears once all of the
 *   theme's pictures have settled, or on the next show(), if the visible ones loaded.
 * - Each show() tries failed pictures again.
 * - `lightChandelier` expects the theme to be loaded already. It resolves at 5.6 s whatever the
 *   pictures do, or as soon as another show() or destroy() ends it; candles not yet lit then
 *   light at once, without a fade. With reduced motion, or in a room without `lights`, it is an
 *   ordinary show().
 * - hasLoaded(layerNames) says whether every one of those layers has its picture, in the theme on
 *   screen. A picture still loading, being retried or failed counts as missing, and so does
 *   everything before the first theme is visible. Ask it before recording a repair as seen.
 * - Layers with a `choice` in the data (a bought statue or window) are extras: requested the first
 *   time they are shown, in each theme, and visible once loaded. They never delay show(), mark the
 *   frame or count as missing in hasLoaded(). The layer of the choice before stays until the new one
 *   has loaded, and for good if it fails; the next show() tries again.
 * - Objects (view.objects: atmospheres, items, the reader) are extras. Each is requested the first
 *   time it is shown and appears when it has loaded. A slow or failed one never delays show(),
 *   marks the frame or changes hasLoaded(). A failed one is tried again by the next show() that
 *   wants it. One with `needs` in the data also waits for that object's picture. One with
 *   `standIn` takes over from that object: the one it replaces stays until its picture has loaded,
 *   and for good if it fails. If it fails and the other was never shown, the other is requested.
 * - The reader appears together with their skin tone, never without it while it loads. When the tone
 *   changes, the old one stays until the new one has loaded. Only if neither the tone nor its
 *   stand-in can be had does the reader appear without one.
 * - Pieces (view.places: what the player put in the room's spots) are extras too, from the pictures
 *   in displayPieces.json. Each is painted where `objects` lists its spot; one in a spot that is not
 *   listed is not drawn. In a spot, the old piece stays until the new one has loaded, unless the new
 *   one fails, the spot is emptied, or the old one now stands elsewhere: then it goes at once. So
 *   nothing is ever seen twice.
 * - A spot with `object` is an own place: view.objects has the object it draws, and it has no piece.
 * - view.markedSpot is pointed out with a ring or a frame, above everything but the outlines.
 * - An object or mask that has not answered after PICTURE_TIMEOUT_MS counts as failed. It is not
 *   asked for again while the browser still waits for it, and it appears if it does arrive.
 * - Tints (view.tints: wallpaper, rug, stone) are extras too. A mask is requested the first time
 *   it is wanted, and a tint appears once all its masks have loaded. When the masks change, the old
 *   ones stay until the new ones have loaded; a new color shows at once. If a mask fails, the
 *   original look shows and the next show() that wants it tries again.
 * - onTint(group, isShown) is called when a wanted tint has appeared, and each time one could not.
 *   That can be during show(), when the answer is known already.
 * - view.selectable: false (default true) turns the outlines off: no pointer, no keyboard, and
 *   nothing for a screen reader.
 *
 * WHAT THE STYLESHEET MUST DO
 * The scene sets positions (`transform` too), the camera, masks and candle delays inline, and nothing else. Every
 * other rule belongs in CSS. With prefers-reduced-motion, CSS turns off every transition and
 * animation below; the scene only skips the candle delays.
 *
 * The frame (the controller's element; the scene does not add a base class to it)
 *   position: relative; overflow: hidden. Default background var(--room-back).
 *   aspect-ratio: the room's own (roomShape.js), which the controller sets as --room-ratio.
 *   [data-theme="dark|light"]  set when that theme becomes visible, so absent until the first
 *                              one does. Background: dark var(--room-back), light #342821. While it is
 *                              absent, .heart-object, .heart-effect and .heart-glow have
 *                              opacity: 0, or they would float in an empty frame.
 *   .heart-frame--no-art       a layer that should show failed or timed out: show
 *                              the no-picture message and make the outlines visible.
 *   .heart-frame--close        the camera is on anything but `room`: hide pins and outline
 *                              strokes, but keep the :focus-visible stroke.
 * .heart-cam
 *   position: absolute; inset: 0; transform-origin: 0 0 (the camera math needs it);
 *   transition: transform 1.1s cubic-bezier(.45,0,.2,1). Inline: transform.
 *   The frame's background color: a tint is a solid block wherever nothing is behind it.
 *   .sunny                     added while the light theme is visible; warms the objects:
 *                              .sunny .heart-object { filter: brightness(1.05) sepia(.14) saturate(1.1) }
 * .heart-theme[data-theme]     one per theme asked for so far, under the tints; and a second one above
 *                              them in a room with layers in `over`
 *   position: absolute; inset: 0; pointer-events: none; opacity: 0, and 1 with .on; fades in 1s.
 * .heart-theme img[data-layer]
 *   position: absolute; display: block; pointer-events: none; opacity: 0, and 1 with .on; fades
 *   in 1s. No max-width, border or shadow from site-wide img rules.
 *   Inline: its place (left, top, width, height, transform); visibility (hidden while failed); mask-image (and -webkit-) on flame0 to flame14;
 *   transition-delay and transition-duration while the candles catch, so CSS must not force those
 *   with !important except for reduced motion.
 * .heart-tint[data-tint="<group>"][data-blend]  one per layer of paint, bottom to top: one for a color,
 *                              two for stone. Over both themes and under every object
 *   position: absolute; inset: 0; pointer-events: none;
 *   mix-blend-mode: what data-blend says (color, color-dodge or multiply);
 *   opacity: 0, and 1 with .on, but only where the browser has both blending and masks, and 0 while
 *   the frame has no [data-theme]. Fades opacity and color in .5s.
 *   They lie side by side in .heart-cam: a mask or an opacity on a common parent would cut them off
 *   from the room they blend with.
 *   Inline: color. It paints nothing itself.
 * .heart-tint__cut             in a tint, one per mask: the color, cut to that mask. Together they are one shape,
 *                              because the tint blends with the room as a whole
 *   position: absolute; background: currentColor; mask: 0 0 / 100% 100% no-repeat (and -webkit-).
 *   Inline: its place; mask-image (and -webkit-).
 * img.heart-object[data-object]  one per name in the data's figures: every shadow, then the pictures, back to front
 *   position: absolute; display: block; pointer-events: none; opacity: 0, and 1 with .on; fades
 *   in .8s. It has no src until it is first shown, and gets .on only once it has loaded.
 *   Inline: its place; visibility (hidden while failed).
 * img.heart-object.heart-piece[data-spot][data-piece]  at most one pair for each spot: `<piece>-shadow` among
 *                              the shadows and `<piece>` among the pictures. They follow the rules of an
 *                              object, but fade only in, and only where nothing stood: one that replaces
 *                              another comes with .on already, and without .on there is no transition,
 *                              or a moved piece would be seen in both places.
 *   Inline: as an object's. In a spot with `flip` its transform mirrors the picture, on a wall also the shadow.
 * .heart-object--left          on an own place's object while its thing is not there: without .on, no
 *                              transition either. (The two cats still fade into each other on their place.)
 * .heart-cam > svg             position: absolute; inset: 0; width: 100%; height: 100%; display: block.
 * .heart-outline[data-project-id]  a focusable role="button" holding a polygon and maybe a pin
 *   cursor: pointer; outline: none. Its polygon: stroke: transparent; stroke-width: 2.5;
 *   stroke-linejoin: round; fades the stroke in .2s; stroke #ffe19a on :hover, :focus-visible and
 *   .selected (which also has aria-current="true"). Keep the polygon's fill transparent, not none,
 *   or it stops taking clicks.
 * .heart-pin                   inside its outline until the repair is shown; colors are attributes
 *   bobs: 1.8s ease-in-out infinite, translateY(-5px) at 50%.
 * .heart-glow[data-glow="<layer>"]  present only while that piece shows; color is an attribute
 *   Its circle flickers: 1.6s ease-in-out infinite, opacity .72 at 50%.
 *   .heart-glow--warming       on the chandelier's group while the candles catch: animate from
 *                              opacity 0, 3.5s long, 1.2s delay, fill mode both.
 * .heart-effect[data-effect="<object or piece>"]  present only while that picture shows
 *   .heart-ember               firelight; flickers like a glow
 *   .heart-steam               steam or music notes. Rises: 3s ease-in-out infinite, from opacity 0
 *                              and translateY(5px), through opacity .8 at 50%, to opacity 0 and
 *                              translateY(-9px). Its place is on its parent, so CSS may transform it.
 * .heart-spot-mark[data-spot][data-kind="floor|wall"]  the marked spot: two ellipses or two rects, the
 *   lower one first. No fill; a gold stroke over a wider dark one. Opacity 0 while the frame has no
 *   [data-theme].
 */

import { displayPieces } from '../character-sheet/data.js';
import { roomShape } from '../restoration/roomShape.js';
import { toLocalOrCdnUrl } from '../utils/imageCdn.js';
import { BLEND_LAYERS, ownPlaceOf } from '../viewModels/roomViewModel.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** From a room's px to its view units. */
const toViewOf = (room) => {
    const { unit } = roomShape(room);
    return (n) => Number((n * unit).toFixed(3));
};
const WHOLE_FRAME = [0, 0, 100, 100];
const STEAM_COLOR = '#fff3dc';

/** Seconds after the repair named in the room's `lights` starts, except `endMs`. */
const LIGHTING = { first: 1.1, each: 0.2, full: 4.3, flameFade: 0.35, endMs: 5600 };
/** Size of the window a flame is seen through, in percent of the frame. */
const FLAME_RADIUS = [1.9, 2.2];

/** How long to wait for a picture that neither loads nor fails. */
const PICTURE_TIMEOUT_MS = 8000;

const READER = 'reader';

const STATE_LABELS = { repaired: 'repaired', 'in-progress': 'in progress', waiting: 'finished' };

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

function flameMask([x, y], [left, top, width, height]) {
    const [rx, ry] = FLAME_RADIUS;
    const across = (n) => (n / width) * 100;
    const down = (n) => (n / height) * 100;
    return `radial-gradient(ellipse ${across(rx)}% ${down(ry)}% at ${across(x - left)}% ${down(y - top)}%, #000 35%, transparent)`;
}

/** 3 for the layer `flame3`; NaN for a layer that is no flame. */
function flameNumber(layer) {
    return Number(layer.match(/^flame(\d+)$/)?.[1]);
}

/** Roughly: the browser rounds these to whole px. All there is until the frame has a size. */
function placeInPercent({ style }, [left, top, width, height], isFlipped) {
    Object.assign(style, { left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` });
    if (isFlipped) style.transform = 'scaleX(-1)';
}

/**
 * Exactly, in a frame of this size. A browser rounds left, top, width and height to whole px of the screen, each
 * layer by itself, and the camera would enlarge the difference to visible steps. It does not round a transform: so
 * the element has whole px of the screen, no fewer than it needs, and the transform takes it to its real place and size.
 */
function placeExactly({ style }, [left, top, width, height], isFlipped, frame) {
    const [x, y, w, h] = [left * frame.width, top * frame.height, width * frame.width, height * frame.height].map((n) => n / 100);
    const ratio = window.devicePixelRatio || 1;
    const [wholeW, wholeH] = [w, h].map((n) => Math.ceil(n * ratio) / ratio);
    Object.assign(style, {
        left: '0px', top: '0px', width: `${wholeW}px`, height: `${wholeH}px`, transformOrigin: '0 0',
        transform: `translate(${isFlipped ? x + w : x}px, ${y}px) scale(${(isFlipped ? -w : w) / wholeW}, ${h / wholeH})`
    });
}

/**
 * Calls back whenever a px of the page becomes more or fewer px of the screen: the browser's zoom, or a window
 * moved to another screen. The size of things in the page may stay the same then.
 * @returns {() => void} Ends the watching
 */
function watchPixelRatio(onChange) {
    if (typeof window.matchMedia !== 'function') return () => {};
    let query;
    const watch = () => {
        query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
        query.addEventListener?.('change', changed);
    };
    const stop = () => query.removeEventListener?.('change', changed);
    function changed() {
        stop();
        watch(); // it asks about one ratio only
        onChange();
    }
    watch();
    return stop;
}

/**
 * Places what is given to `place`, and all of it again whenever the frame's size or the screen's px change.
 * @param {HTMLElement} cam - As large as the inside of the frame
 */
function createPlacer(cam) {
    const placed = [];
    let size = null;
    const placeAll = () => placed.forEach((args) => placeExactly(...args, size));
    const observer = typeof ResizeObserver === 'function' && new ResizeObserver(([{ contentRect: { width, height } }]) => {
        if (width === 0 || height === 0) return; // the page is hidden
        size = { width, height };
        placeAll();
    });
    if (observer) observer.observe(cam);
    const stopWatching = watchPixelRatio(() => { if (size) placeAll(); });
    return {
        place(el, box, isFlipped = false) {
            placed.push([el, box, isFlipped]);
            if (size) placeExactly(el, box, isFlipped, size);
            else placeInPercent(el, box, isFlipped);
        },
        stop() {
            if (observer) observer.disconnect();
            stopWatching();
        }
    };
}

/**
 * An <img> that loads when asked, and remembers how that went so a later show() can retry a failure.
 * @param {{ imageBase: string }} source - The room, or displayPieces
 * @param {number[]} box - Where the scene places it
 */
function createPicture({ imageBase }, file, box, isFlipped = false) {
    const img = document.createElement('img');
    img.alt = '';
    const picture = { img, box, isFlipped, status: 'idle', settled: null };
    picture.load = () => {
        picture.status = 'loading';
        img.src = toLocalOrCdnUrl(`${imageBase}${file}.webp`);
        picture.settled = img.decode().then(
            () => true,
            // decode() can also refuse a picture that did load, for example when memory is short.
            () => img.naturalWidth > 0
        ).then((loaded) => {
            picture.status = loaded ? 'loaded' : 'failed';
            // Hidden, or the browser draws its broken-picture icon in the room.
            img.style.visibility = loaded ? '' : 'hidden';
        });
        return picture.settled;
    };
    return picture;
}

/** Failed, or taking so long that the room goes on without it. */
function hasGivenUp({ status }) {
    return status === 'failed' || status === 'stalled';
}

/** Where a group's mask lies in the room. A piece's two masks share the box of its layer. */
function maskBox(room, group, file) {
    const { maskPrefix = '' } = room.tints[group];
    return room.masks[file] || room.layers[file.slice(maskPrefix.length).replace(/-ruined$/, '')];
}

/** Loads a mask the way CSS will ask for it, so the browser can reuse the download. */
function createMask(room, group, file) {
    const picture = createPicture(room, file, maskBox(room, group, file));
    picture.img.crossOrigin = 'anonymous';
    return picture;
}

/** One element per layer of paint, bottom to top. */
function createTint(group, { blend }) {
    return BLEND_LAYERS[blend].map((layer) => {
        const el = document.createElement('div');
        el.className = 'heart-tint';
        Object.assign(el.dataset, { tint: group, blend: layer });
        return el;
    });
}

/** A tint's color in the shape of one mask. */
function createCut({ img }) {
    const el = document.createElement('div');
    el.className = 'heart-tint__cut';
    el.style.webkitMaskImage = `url("${img.src}")`;
    el.style.maskImage = `url("${img.src}")`;
    return el;
}

function createLayer(room, theme, layer) {
    const flame = room.flames?.[flameNumber(layer)];
    // A flame is a small round window onto the lit chandelier.
    const file = flame ? 'chandelier' : layer;
    const box = room.layers[file] || WHOLE_FRAME;
    const picture = createPicture(room, `${theme}-${file}`, box);
    picture.img.dataset.layer = layer;
    if (flame) {
        const mask = flameMask(flame, box);
        picture.img.style.webkitMaskImage = mask;
        picture.img.style.maskImage = mask;
    }
    return picture;
}

/**
 * A theme's layers. `pictures` load at once and the room waits for them; `choices` are asked for
 * when wanted, and know the `group` they belong to.
 */
function createTheme(room, name) {
    const theme = { under: null, over: null, pictures: [], choices: [], stalled: false };
    const createPart = (layers) => {
        const el = document.createElement('div');
        el.className = 'heart-theme';
        el.dataset.theme = name;
        layers.forEach((layer) => {
            const picture = createLayer(room, name, layer);
            el.append(picture.img);
            const choice = room.shows[layer]?.choice;
            if (choice) {
                theme.choices.push(Object.assign(picture, { group: choice[0] }));
            } else {
                theme.pictures.push(picture);
                void picture.load();
            }
        });
        return el;
    };
    theme.under = createPart(room.stack);
    if (room.over.length > 0) theme.over = createPart(room.over);
    return theme;
}

/**
 * Every object's pictures by name in `figures`. Each has the file of its own name, unless
 * `sameFile` in the data names another figure's.
 */
function createObjectPictures(room, objects) {
    return new Map(objects.flatMap(({ files }) => files).map((file) => {
        const picture = createPicture(room, room.sameFile?.[file] ?? file, room.figures[file]);
        picture.img.className = 'heart-object';
        picture.img.dataset.object = file;
        return [file, picture];
    }));
}

/**
 * A spot, and the pieces that have been wanted in it, by id. `nodes` holds its places in the paint
 * order: the shadow and the picture of `current`, the last piece shown, or comments before the first.
 */
function createSlot(spot) {
    return {
        spot, pieces: new Map(), current: null,
        nodes: { shadow: document.createComment(spot.id), main: document.createComment(spot.id) }
    };
}

/** The two pictures of a piece in a spot, or null for a piece without a drawing. */
function createPiece(room, { id: spotId, kind, foot: [x, y], scale, flip }, id) {
    const piece = displayPieces.pieces[id];
    if (!piece) return null;
    const { size: [width, height], foot: [footX, footY], effect } = piece;
    const shape = roomShape(room);
    const toView = toViewOf(room);
    const across = (px) => (px / shape.width) * 100;
    const down = (px) => (px / shape.height) * 100;
    const create = (file, isFlipped) => {
        const left = x - (isFlipped ? width - footX : footX) * scale;
        const box = [across(left), down(y - footY * scale), across(width * scale), down(height * scale)];
        const picture = createPicture(displayPieces, file, box, isFlipped);
        picture.img.className = 'heart-object heart-piece';
        Object.assign(picture.img.dataset, { spot: spotId, piece: file });
        return picture;
    };
    return {
        id,
        main: create(id, flip),
        // On the floor the light comes from the same side for all. On a wall the shadow lies behind its
        // piece and slants with it.
        shadow: create(`${id}-shadow`, flip && kind === 'wall'),
        effect: effect && {
            notes: [x + effect.notes[0] * scale * (flip ? -1 : 1), y + effect.notes[1] * scale].map(toView),
            scale: toView(effect.scale * scale)
        }
    };
}

/** What lies over the room, back to front. All shadows come first: none may fall on another thing. */
function paintOrder(room, objectPictures, slots) {
    const nodesOf = (part) => room.objects.flatMap(({ id, files, spot }) => {
        if (spot) return slots.get(id)?.nodes[part] ?? [];
        return files.filter((file) => file.endsWith('-shadow') === (part === 'shadow'))
            .map((file) => objectPictures.get(file).img);
    });
    return [...new Set([...nodesOf('shadow'), ...nodesOf('main')])]; // two objects may share a file
}

function createPin([x, y]) {
    return svgEl('g', { class: 'heart-pin' },
        svgEl('circle', { cx: x, cy: y, r: 13, fill: '#e0ad4f', stroke: '#1a1210', 'stroke-width': 2 }),
        svgEl('path', {
            d: `M${x - 5} ${y + 6}l7 -8M${x - 3} ${y - 6}l8 7`,
            fill: 'none', stroke: '#1a1210', 'stroke-width': 3.4, 'stroke-linecap': 'round'
        }));
}

function createOutline({ id, outline }) {
    return svgEl('g', { class: 'heart-outline', role: 'button', tabindex: 0, 'data-project-id': id },
        // Transparent rather than none, so the whole shape takes clicks.
        svgEl('polygon', { points: outline, fill: 'transparent' }));
}

/** Ids are the page's, not the picture's: another room may be on it too. */
const glowLightId = (room) => `heart-glow-light-${room.key}`;
const emberLightId = (room) => `heart-ember-light-${room.key}`;

function createGlow(room, name) {
    const [cx, cy, r] = room.glows[name];
    return svgEl('g', { class: 'heart-glow', 'data-glow': name, 'aria-hidden': 'true', 'pointer-events': 'none' },
        svgEl('circle', { cx, cy, r, fill: `url(#${glowLightId(room)})` }));
}

/** What moves in front of an object or a piece: firelight, steam or music notes. */
function createEffect(room, id, { embers = [], steam, notes, scale }) {
    const place = (at) => ({ transform: `translate(${at.join(' ')})${scale ? ` scale(${scale})` : ''}` });
    const el = svgEl('g', { class: 'heart-effect', 'data-effect': id, 'aria-hidden': 'true', 'pointer-events': 'none' },
        ...embers.map(([cx, cy, rx, ry]) =>
            svgEl('ellipse', { class: 'heart-ember', cx, cy, rx, ry, fill: `url(#${emberLightId(room)})` })));
    if (steam) {
        el.append(svgEl('g', place(steam), svgEl('path', {
            class: 'heart-steam', d: 'M-2 -3q-3 -4 0 -7t0 -7M3 -3q3 -4 0 -7t0 -7',
            fill: 'none', stroke: STEAM_COLOR, 'stroke-width': 1.3, 'stroke-linecap': 'round'
        })));
    }
    if (notes) {
        const stem = (d, width) => svgEl('path', { d, fill: 'none', stroke: STEAM_COLOR, 'stroke-width': width });
        el.append(svgEl('g', place(notes),
            svgEl('g', { class: 'heart-steam', fill: STEAM_COLOR },
                svgEl('ellipse', { rx: 5, ry: 3.8 }), stem('M4.5 0v-18l10 3', 2.4),
                svgEl('ellipse', { cx: -15, cy: -16, rx: 4, ry: 3 }), stem('M-11.5 -16v-14', 2))));
    }
    return el;
}

/** Points out a spot: a ring around its foot, or a frame around its free space on the wall. */
function createSpotMark(room, { id, kind, foot, free }) {
    const [[x, y], [width, height]] = [foot, free].map((pair) => pair.map(toViewOf(room)));
    const shape = () => (kind === 'wall'
        ? svgEl('rect', { x: x - width / 2, y: y - height / 2, width, height, rx: 3 })
        : svgEl('ellipse', { cx: x, cy: y, rx: width / 2, ry: width / 5 }));
    return svgEl('g', {
        class: 'heart-spot-mark', 'data-spot': id, 'data-kind': kind, 'aria-hidden': 'true', 'pointer-events': 'none'
    }, shape(), shape());
}

function createLight(id, color, opacity) {
    return svgEl('radialGradient', { id },
        svgEl('stop', { offset: 0, 'stop-color': color, 'stop-opacity': opacity }),
        svgEl('stop', { offset: 1, 'stop-color': color, 'stop-opacity': 0 }));
}

function createSvg(room) {
    const { viewWidth, viewHeight } = roomShape(room);
    return svgEl('svg', {
        viewBox: `0 0 ${viewWidth} ${viewHeight}`,
        // Stretched as the pictures are: inside its border the frame is not quite the room's shape.
        preserveAspectRatio: 'none',
        role: 'group', 'aria-label': room.name
    }, svgEl('defs', { 'aria-hidden': 'true' },
        createLight(glowLightId(room), '#ffd98a', 0.6),
        createLight(emberLightId(room), '#ff9836', 0.42)));
}

/**
 * @param {Object} options
 * @param {Object} options.room - From restoration/rooms.js; the views given to show() must be of this room
 * @param {HTMLElement} options.frame - Element the scene is drawn in
 * @param {(projectId: string) => void} options.onSelect - A project was picked in the picture
 * @param {(group: string, isShown: boolean) => void} [options.onTint] - A wanted tint appeared, or could not
 */
export function createRoomScene({ room, frame, onSelect, onTint = () => {} }) {
    const cam = document.createElement('div');
    cam.className = 'heart-cam';
    const placer = createPlacer(cam);
    const placePictures = (pictures) => pictures.forEach(({ img, box, isFlipped }) => placer.place(img, box, isFlipped));
    const roomObjects = room.objects.filter(({ spot }) => !spot);
    const objectPictures = createObjectPictures(room, roomObjects);
    placePictures([...objectPictures.values()]);
    const slots = new Map(room.objects.filter(({ spot }) => spot)
        .map(({ id }) => room.spots.find((spot) => spot.id === id))
        .filter((spot) => spot && !spot.object).map((spot) => [spot.id, createSlot(spot)]));
    const svg = createSvg(room);
    // All layers from the start: one added with its color would appear without a fade, before the others.
    const tints = Object.entries(room.tints).map(([group, tint]) =>
        ({ group, els: createTint(group, tint), cuts: new Map(), wanted: null, hasFailed: false }));
    // Themes are added later, on both sides of the tints.
    const [tintsStart, tintsEnd] = [document.createComment('tints'), document.createComment('objects')];
    cam.append(tintsStart, ...tints.flatMap(({ els }) => els), tintsEnd,
        ...paintOrder(room, objectPictures, slots), svg);
    frame.append(cam);

    const themes = new Map();
    const masks = new Map(); // by file name, once wanted
    const outlines = new Map();
    const glows = new Map();
    const effects = new Map();
    const extraTimers = new Set(); // one for each object, piece or mask on its way
    let layers = new Set();  // the ones the latest show() wants
    let objects = new Set(); // the same
    let places = [];         // the same: [{ spot, piece }]
    let spotMark = null;
    let skinShown;       // id of the reader's skin; null: none could be had; undefined: no reader yet
    let selectable = true;
    let request = 0;     // only the latest show() may change which theme is visible
    let waiting = [];    // resolvers of show() calls, until the latest one's pictures settle
    let pictureTimer = null;
    let lighting = null; // { timer, resolve } while the candles catch
    let destroyed = false;

    svg.addEventListener('click', (event) => {
        const target = event.target.closest('.heart-outline');
        if (target && selectable) onSelect(target.dataset.projectId);
    });
    svg.addEventListener('keydown', (event) => {
        if (!selectable) return;
        const target = event.target.closest('.heart-outline');
        if (!target || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault(); // Space would scroll the page
        if (!event.repeat) onSelect(target.dataset.projectId);
    });

    function themeFor(name) {
        if (!themes.has(name)) {
            const theme = createTheme(room, name);
            placePictures([...theme.pictures, ...theme.choices]);
            themes.set(name, theme);
            tintsStart.before(theme.under); // or it would cover the colors
            if (theme.over) tintsEnd.before(theme.over);
        }
        return themes.get(name);
    }

    function drawOutline(project, selectedId) {
        const { id, name, state, pin } = project;
        if (!outlines.has(id)) {
            const created = createOutline(project);
            outlines.set(id, created);
            svg.append(created);
        }
        // Updated in place, so a redraw never takes keyboard focus away.
        const el = outlines.get(id);
        el.setAttribute('aria-label', `${name}, ${STATE_LABELS[state] || 'needs repair'}`);
        el.classList.toggle('selected', id === selectedId);
        if (id === selectedId) el.setAttribute('aria-current', 'true');
        else el.removeAttribute('aria-current');
        if (selectable) {
            el.setAttribute('tabindex', 0);
            el.removeAttribute('aria-hidden');
            el.removeAttribute('pointer-events');
        } else {
            el.blur(); // not every browser drops focus with the tabindex
            el.removeAttribute('tabindex');
            el.setAttribute('aria-hidden', 'true');
            el.setAttribute('pointer-events', 'none');
        }
        const currentPin = el.querySelector('.heart-pin');
        if (state === 'repaired') currentPin?.remove();
        else if (!currentPin) el.append(createPin(pin));
    }

    /** Add or remove a glow or an effect; `drawn` holds the ones there now. */
    function drawLight(drawn, name, visible, create) {
        if (visible && !drawn.has(name)) {
            const el = create();
            drawn.set(name, el);
            svg.querySelector('defs').after(el); // under the outlines
        } else if (!visible && drawn.has(name)) {
            drawn.get(name).remove();
            drawn.delete(name);
        }
    }

    /**
     * Ask for a picture the room can do without, unless it is here or on its way. `onChange` runs
     * when it arrives or fails, and when it has taken so long that it counts as failed.
     */
    function loadExtra(picture, onChange) {
        if (picture.status !== 'idle' && picture.status !== 'failed') return;
        const timer = setTimeout(() => {
            extraTimers.delete(timer);
            picture.status = 'stalled';
            onChange();
        }, PICTURE_TIMEOUT_MS);
        extraTimers.add(timer);
        void picture.load().then(() => {
            clearTimeout(timer);
            extraTimers.delete(timer);
            if (!destroyed) onChange();
        });
    }

    /** The picture an object cannot be seen without. */
    function mainPicture({ id, picture = id }) {
        return objectPictures.get(picture);
    }

    function objectById(id) {
        return roomObjects.find((object) => object.id === id);
    }

    function loadObject({ files }, onChange) {
        files.forEach((file) => loadExtra(objectPictures.get(file), onChange));
    }

    /** Ask for an object's stand-in, if the object is wanted and its own picture is not coming. */
    function loadStandIn(object) {
        const { id, standIn } = object;
        if (!standIn || !objects.has(id) || !hasGivenUp(mainPicture(object))) return;
        loadObject(objectById(standIn), drawObjects);
    }

    function loadObjects() {
        roomObjects.filter(({ id }) => objects.has(id)).forEach((object) => {
            loadObject(object, () => {
                loadStandIn(object);
                drawObjects();
            });
            loadStandIn(object); // for one that stalled when nobody wanted it
        });
    }

    /** While the wanted skin, or its stand-in, is on its way, the reader stays as they are. */
    function chooseSkin() {
        const wanted = roomObjects.find(({ id, skin }) => skin && objects.has(id));
        if (!wanted) {
            skinShown = undefined;
            return;
        }
        const next = [wanted, objectById(wanted.standIn)].find((skin) => skin && !hasGivenUp(mainPicture(skin)));
        if (next && mainPicture(next).status !== 'loaded') return;
        skinShown = next?.id ?? null;
    }

    /** Show the wanted objects that have loaded. Runs again as each picture arrives. */
    function drawObjects() {
        if (destroyed) return;
        chooseSkin();
        const hasPicture = (object) => mainPicture(object).status === 'loaded';
        const standsIn = (id) => roomObjects.some((other) =>
            other.standIn === id && objects.has(other.id) && !hasPicture(other));
        const isWanted = ({ id, skin }) => {
            if (skin) return id === skinShown;
            if (id === READER && skinShown === undefined) return false;
            return objects.has(id) || standsIn(id);
        };
        const drawn = new Set();
        const wantedFiles = new Set(); // two objects may share a file
        roomObjects.forEach((object) => {
            const { id, files, needs } = object;
            // The main picture first: no shadow, skin, toe or steam without the thing it belongs to.
            const visible = isWanted(object) && hasPicture(object) && (!needs || drawn.has(needs));
            if (visible) {
                drawn.add(id);
                files.forEach((file) => wantedFiles.add(file));
            }
            if (room.effects[id]) drawLight(effects, id, visible, () => createEffect(room, id, room.effects[id]));
            const ownPlace = ownPlaceOf(room, object);
            if (!ownPlace) return;
            const hasLeft = !places.some(({ spot }) => spot === ownPlace.id);
            files.forEach((file) => objectPictures.get(file).img.classList.toggle('heart-object--left', hasLeft));
        });
        objectPictures.forEach(({ img, status }, file) =>
            img.classList.toggle('on', wantedFiles.has(file) && status === 'loaded'));
    }

    function wantedPiece({ spot, pieces }) {
        const id = places.find((place) => place.spot === spot.id)?.piece;
        if (id && !pieces.has(id)) {
            const piece = createPiece(room, spot, id);
            if (piece) placePictures([piece.main, piece.shadow]);
            pieces.set(id, piece);
        }
        return pieces.get(id) ?? null;
    }

    function loadPieces() {
        [...slots.values()].map(wantedPiece).filter(Boolean).forEach(({ main, shadow }) =>
            [main, shadow].forEach((picture) => loadExtra(picture, drawPieces)));
    }

    const isStanding = ({ current }) => Boolean(current?.main.img.classList.contains('on'));

    /** Put a loaded piece in its spot, in place of the one before. */
    function setPiece(slot, piece) {
        if (slot.current === piece) return;
        const isReplacing = isStanding(slot);
        const { nodes } = slot;
        slot.current = piece;
        for (const part of ['shadow', 'main']) {
            const { img, status } = piece[part];
            // One that comes after another is there at once: two would show if they faded.
            img.classList.toggle('on', isReplacing && status === 'loaded');
            nodes[part].replaceWith(img);
            nodes[part] = img;
        }
        void piece.main.img.offsetWidth; // or the browser would skip the fade of one that is new
    }

    /** Show the wanted pieces that have loaded. Runs again as each picture arrives. */
    function drawPieces() {
        slots.forEach((slot) => {
            const wanted = wantedPiece(slot);
            const isLoaded = wanted?.main.status === 'loaded';
            if (isLoaded) setPiece(slot, wanted);
            const { current, spot } = slot;
            if (!current) return;
            const mayStay = isStanding(slot) && wanted && !hasGivenUp(wanted.main)
                && !places.some(({ piece }) => piece === current.id);
            const isOn = isLoaded || mayStay;
            for (const { img, status } of [current.main, current.shadow]) img.classList.toggle('on', isOn && status === 'loaded');
            slot.pieces.forEach((piece) => {
                if (!piece?.effect) return;
                drawLight(effects, `${spot.id} ${piece.id}`, isOn && piece === current, () => createEffect(room, piece.id, piece.effect));
            });
        });
    }

    function drawSpotMark(id) {
        if (spotMark?.dataset.spot === id) return;
        spotMark?.remove();
        const spot = room.spots.find((other) => other.id === id);
        spotMark = spot ? createSpotMark(room, spot) : null;
        // Over the lights, which are added right after defs, and under the outlines.
        if (spotMark) svg.insertBefore(spotMark, svg.querySelector('.heart-outline'));
    }

    function drawLayers({ pictures, choices }) {
        pictures.forEach(({ img }) => img.classList.toggle('on', layers.has(img.dataset.layer)));
        const isLoaded = ({ status }) => status === 'loaded';
        const isWanted = ({ img }) => layers.has(img.dataset.layer);
        // Decided for all of them first: whether one stays depends on another.
        const shown = choices.filter((choice) => isLoaded(choice) && (isWanted(choice)
            || (choice.img.classList.contains('on') && choices.some((next) =>
                next.group === choice.group && isWanted(next) && !isLoaded(next)))));
        choices.forEach((choice) => choice.img.classList.toggle('on', shown.includes(choice)));
    }

    /** Ask for the bought pictures this view shows. */
    function loadChoices(theme) {
        theme.choices.filter(({ img }) => layers.has(img.dataset.layer)).forEach((picture) =>
            loadExtra(picture, () => drawLayers(theme)));
    }

    function maskFor(group, file) {
        if (!masks.has(file)) masks.set(file, createMask(room, group, file));
        return masks.get(file);
    }

    /** Cut a tint to the shape of all its masks together. */
    function setMasks({ els, cuts }, wanted) {
        const cutsOf = (mask) => {
            if (!cuts.has(mask)) {
                cuts.set(mask, els.map(() => createCut(mask)));
                cuts.get(mask).forEach((cut) => placer.place(cut, mask.box));
            }
            return cuts.get(mask);
        };
        els.forEach((el, i) => {
            const next = wanted.map((mask) => cutsOf(mask)[i]);
            if (next.length !== el.children.length || next.some((cut, n) => cut !== el.children[n])) el.replaceChildren(...next);
        });
    }

    /** Show a wanted color once its masks are here, or say that it cannot be shown. */
    function drawTint(tint) {
        const { els, group, wanted } = tint;
        if (!wanted) return;
        if (wanted.every(({ status }) => status === 'loaded')) {
            setMasks(tint, wanted);
            if (els[0].classList.contains('on')) return;
            els.forEach((el) => el.classList.add('on'));
            onTint(group, true);
        } else if (!tint.hasFailed && wanted.every(({ status }) => status !== 'loading')) {
            tint.hasFailed = true;
            els.forEach((el) => el.classList.remove('on'));
            onTint(group, false);
        }
    }

    /** What one show() wants of a tint; `look` is its entry in view.tints, if it has one. */
    function setTint(tint, look) {
        const { group, els } = tint;
        tint.wanted = look ? look.masks.map((file) => maskFor(group, file)) : null;
        tint.hasFailed = false;
        if (!look) {
            els.forEach((el) => el.classList.remove('on'));
            return;
        }
        look.paint.forEach(({ color }, i) => { els[i].style.color = color; });
        tint.wanted.forEach((mask) => loadExtra(mask, () => tints.forEach(drawTint)));
        drawTint(tint);
    }

    function draw({ tints: looks, projects, selectedId, markedSpot }) {
        themes.forEach(drawLayers);
        tints.forEach((tint) => setTint(tint, looks.find(({ group }) => group === tint.group)));
        drawObjects();
        drawPieces();
        Object.keys(room.glows).forEach((name) => drawLight(glows, name, layers.has(name), () => createGlow(room, name)));
        projects.forEach((project) => drawOutline(project, selectedId));
        drawSpotMark(markedSpot);
    }

    function delayCandles({ pictures }) {
        pictures.forEach(({ img }) => {
            const { layer } = img.dataset;
            const order = flameNumber(layer);
            if (order >= 0) {
                img.style.transitionDelay = `${(LIGHTING.first + order * LIGHTING.each).toFixed(1)}s`;
                img.style.transitionDuration = `${LIGHTING.flameFade}s`;
            } else if (layer === 'chandelier' || layer === 'full') {
                img.style.transitionDelay = `${LIGHTING.full}s`;
            }
        });
    }

    function endLighting() {
        if (!lighting) return;
        const { timer, resolve } = lighting;
        lighting = null;
        clearTimeout(timer);
        themes.forEach(({ pictures }) => pictures.forEach(({ img }) => {
            img.style.transitionDelay = '';
            img.style.transitionDuration = '';
            // A transition that has begun keeps the delay it began with, so clearing the style
            // does not reach it. (jsdom has no getAnimations.)
            img.getAnimations?.().forEach((transition) => transition.finish());
        }));
        glows.get('chandelier')?.classList.remove('heart-glow--warming');
        resolve();
    }

    function stopWaiting() {
        waiting.splice(0).forEach((resolve) => resolve());
    }

    /** Swap to a theme. A picture that should show but has not loaded marks the frame. */
    function reveal(name) {
        themes.forEach(({ under, over }, key) => [under, over].forEach((el) => el?.classList.toggle('on', key === name)));
        cam.classList.toggle('sunny', name === 'light');
        frame.dataset.theme = name;
        const missing = themes.get(name).pictures.some(({ img, status }) => status !== 'loaded' && layers.has(img.dataset.layer));
        frame.classList.toggle('heart-frame--no-art', missing);
    }

    /**
     * Draw a view from createRoomViewModel, plus `selectedId`.
     *
     * Resolves once the room is visible or, with `lightChandelier`, when the candles have
     * finished catching. See the notes for the controller at the top of this file.
     * @returns {Promise<void>}
     */
    function show(view, { lightChandelier = false } = {}) {
        if (destroyed) return Promise.resolve();
        endLighting();
        clearTimeout(pictureTimer);
        request += 1;
        const current = request;
        const theme = themeFor(view.theme);
        theme.pictures.filter(({ status }) => status === 'failed').forEach((picture) => picture.load());
        ({ layers, objects, places = [], selectable = true } = view);
        loadChoices(theme);
        loadObjects();
        loadPieces();

        const candles = lightChandelier && Boolean(room.lights) && !prefersReducedMotion();
        if (candles) delayCandles(theme);
        draw(view);

        const shown = new Promise((resolve) => {
            if (!candles) {
                waiting.push(resolve);
                return;
            }
            glows.get('chandelier')?.classList.add('heart-glow--warming');
            lighting = { resolve, timer: setTimeout(endLighting, LIGHTING.endMs) };
        });
        const open = () => {
            reveal(view.theme);
            stopWaiting();
        };
        // Pictures that already ran out of time once do not hold up the next show() as well.
        pictureTimer = setTimeout(() => {
            theme.stalled = true;
            open();
        }, theme.stalled ? 0 : PICTURE_TIMEOUT_MS);
        // Still runs after a timeout, so late pictures clear the no-art mark.
        Promise.allSettled(theme.pictures.map(({ settled }) => settled)).then(() => {
            if (current !== request) return;
            clearTimeout(pictureTimer);
            theme.stalled = false;
            open();
        });
        return shown;
    }

    /**
     * Whether all these layers can be seen, in the theme on screen. One with a `choice` always
     * counts: it is not asked for before it is shown, so it would hold a repair back for ever.
     * @param {string[]} layerNames
     * @returns {boolean}
     */
    function hasLoaded(layerNames) {
        const { pictures = [], choices = [] } = themes.get(frame.dataset.theme) ?? {};
        const ready = [...pictures.filter(({ status }) => status === 'loaded'), ...choices];
        return layerNames.every((name) => ready.some(({ img }) => img.dataset.layer === name));
    }

    /** Move the camera to a view named in the room's data. */
    function lookAt(cameraName) {
        const camera = room.cameras[cameraName];
        if (!camera) throw new Error(`${room.name} has no camera "${cameraName}"`);
        const [x, y, zoom] = camera;
        const { viewWidth, viewHeight } = roomShape(room);
        // Center the point, but never past the picture's edge.
        const shift = (center, length) => {
            const offset = Math.min(0, Math.max(1 - zoom, 0.5 - (center / length) * zoom));
            return Number((offset * 100).toFixed(3));
        };
        cam.style.transform = `translate(${shift(x, viewWidth)}%, ${shift(y, viewHeight)}%) scale(${zoom})`;
        frame.classList.toggle('heart-frame--close', cameraName !== 'room');
    }

    function destroy() {
        if (destroyed) return;
        destroyed = true;
        request += 1; // pictures still loading must not touch the frame
        clearTimeout(pictureTimer);
        extraTimers.forEach(clearTimeout);
        placer.stop();
        endLighting();
        stopWaiting();
        cam.remove();
        frame.classList.remove('heart-frame--no-art', 'heart-frame--close');
        delete frame.dataset.theme;
    }

    lookAt('room');
    return { show, hasLoaded, lookAt, destroy };
}
