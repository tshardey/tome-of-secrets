/**
 * HeartRoomScene - the picture of the Heart of the Library: a stack of layers that line up,
 * the objects in front of them, a camera, and an outline to select each repair.
 *
 * It draws what roomViewModel describes and knows nothing about the save. Positions come
 * from heartRoom.json; looks and fades from heart-room.css.
 *
 * NOTES FOR THE CONTROLLER
 * - show() resolves once the room is visible: the theme's pictures have loaded or failed, or
 *   PICTURE_TIMEOUT_MS has passed. A replaced show() resolves when the latest one is visible.
 * - Pictures that arrive after the timeout still appear. The no-art mark clears once all of the
 *   theme's pictures have settled, or on the next show(), if the visible ones loaded.
 * - Each show() tries failed pictures again.
 * - `lightChandelier` expects the theme to be loaded already. It resolves at 5.6 s whatever the
 *   pictures do, or as soon as another show() or destroy() ends it; candles not yet lit then
 *   light at once, without a fade. With reduced motion it is an ordinary show().
 * - hasLoaded(layerNames) says whether every one of those layers has its picture, in the theme on
 *   screen. A picture still loading, being retried or failed counts as missing, and so does
 *   everything before the first theme is visible. Ask it before recording a repair as seen.
 * - Objects (view.objects: atmospheres, items, the reader) are extras. Each is requested the first
 *   time it is shown and appears when it has loaded. A slow or failed one never delays show(),
 *   marks the frame or changes hasLoaded(). A failed one is tried again by the next show() that
 *   wants it. One with `needs` in the data also waits for that object's picture. One with
 *   `standIn` takes over from that object: the one it replaces stays until its picture has loaded,
 *   and for good if it fails. If it fails and the other was never shown, the other is requested.
 * - The reader appears together with their skin tone, never without it while it loads. When the tone
 *   changes, the old one stays until the new one has loaded. Only if neither the tone nor its
 *   stand-in can be had does the reader appear without one.
 * - An object or mask that has not answered after PICTURE_TIMEOUT_MS counts as failed. It is not
 *   asked for again while the browser still waits for it, and it appears if it does arrive.
 * - Tints (view.tints: wallpaper, rug, leather) are extras too. A mask is requested the first time
 *   it is wanted, and a tint appears once all its masks have loaded. When the masks change, the old
 *   ones stay until the new ones have loaded; a new color shows at once. If a mask fails, the
 *   original look shows and the next show() that wants it tries again.
 * - onTint(group, isShown) is called when a wanted tint has appeared, and each time one could not.
 *   That can be during show(), when the answer is known already.
 * - view.selectable: false (default true) turns the outlines off: no pointer, no keyboard, and
 *   nothing for a screen reader.
 *
 * WHAT THE STYLESHEET MUST DO
 * The scene sets positions, the camera, masks and candle delays inline, and nothing else. Every
 * other rule belongs in CSS. With prefers-reduced-motion, CSS turns off every transition and
 * animation below; the scene only skips the candle delays.
 *
 * The frame (the controller's element; the scene does not add a base class to it)
 *   position: relative; aspect-ratio: 1; overflow: hidden. Default background #17202b.
 *   [data-theme="dark|light"]  set when that theme becomes visible, so absent until the first
 *                              one does. Background: dark #17202b, light #342821. While it is
 *                              absent, .heart-object, .heart-effect and .heart-glow have
 *                              opacity: 0, or they would float in an empty frame.
 *   .heart-frame--no-art       rundown, or a layer that should show, failed or timed out: show
 *                              the no-picture message and make the outlines visible.
 *   .heart-frame--close        the camera is on anything but `room`: hide pins and outline
 *                              strokes, but keep the :focus-visible stroke.
 * .heart-cam
 *   position: absolute; inset: 0; transform-origin: 0 0 (the camera math needs it);
 *   transition: transform 1.1s cubic-bezier(.45,0,.2,1). Inline: transform.
 *   The frame's background color: a tint is a solid block wherever nothing is behind it.
 *   .sunny                     added while the light theme is visible; warms the objects:
 *                              .sunny .heart-object { filter: brightness(1.05) sepia(.14) saturate(1.1) }
 * .heart-theme[data-theme]     one per theme asked for so far
 *   position: absolute; inset: 0; pointer-events: none; opacity: 0, and 1 with .on; fades in 1s.
 * .heart-theme img[data-layer]
 *   position: absolute; display: block; pointer-events: none; opacity: 0, and 1 with .on; fades
 *   in 1s. No max-width, border or shadow from site-wide img rules.
 *   Inline: left, top, width, height; visibility (hidden while failed); mask-image (and -webkit-) on flame0 to flame14;
 *   transition-delay and transition-duration while the candles catch, so CSS must not force those
 *   with !important except for reduced motion.
 * .heart-tint[data-tint="walls|rug|booth"]  one per group, over both themes and under every object
 *   position: absolute; inset: 0; pointer-events: none; mix-blend-mode: color; mask-repeat:
 *   no-repeat (and -webkit-); opacity: 0, and 1 with .on, but only where the browser has both
 *   blending and masks, and 0 while the frame has no [data-theme]. Fades opacity and
 *   background-color in .5s.
 *   Inline: background-color; mask-image, mask-position and mask-size (and -webkit-), one per mask.
 * img.heart-object[data-object]  one per file: every shadow, then the pictures, back to front
 *   position: absolute; display: block; pointer-events: none; opacity: 0, and 1 with .on; fades
 *   in .8s. It has no src until it is first shown, and gets .on only once it has loaded.
 *   Inline: left, top, width, height; visibility (hidden while failed).
 * .heart-cam > svg             position: absolute; inset: 0; width: 100%; height: 100%; display: block.
 * .heart-outline[data-project-id]  a focusable role="button" holding a polygon and maybe a pin
 *   cursor: pointer; outline: none. Its polygon: stroke: transparent; stroke-width: 2.5;
 *   stroke-linejoin: round; fades the stroke in .2s; stroke #ffe19a on :hover, :focus-visible and
 *   .selected (which also has aria-current="true"). Keep the polygon's fill transparent, not none,
 *   or it stops taking clicks.
 * .heart-pin                   inside its outline until the repair is shown; colors are attributes
 *   bobs: 1.8s ease-in-out infinite, translateY(-5px) at 50%.
 * .heart-glow[data-glow="desk|chandelier"]  present only while that piece shows; color is an attribute
 *   Its circle flickers: 1.6s ease-in-out infinite, opacity .72 at 50%.
 *   .heart-glow--warming       on the chandelier's group while the candles catch: animate from
 *                              opacity 0, 3.5s long, 1.2s delay, fill mode both.
 * .heart-effect[data-effect="fire|candle|tea|music"]  present only while that object's picture shows
 *   .heart-ember               firelight; flickers like a glow
 *   .heart-steam               steam or music notes. Rises: 3s ease-in-out infinite, from opacity 0
 *                              and translateY(5px), through opacity .8 at 50%, to opacity 0 and
 *                              translateY(-9px). Its place is on its parent, so CSS may transform it.
 */

import { heartRoom } from '../character-sheet/data.js';
import { toLocalOrCdnUrl } from '../utils/imageCdn.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const VIEW_SIZE = 640; // cameras, pins and outlines are in this unit
const WHOLE_FRAME = [0, 0, 100, 100];
const STEAM_COLOR = '#fff3dc';

/** Bottom to top. The data's key order is not the paint order. */
const STACK = [
    'rundown', 'floor', 'walls', 'doors', 'catalog', 'bookcase', 'hearth', 'hearthclean',
    'nook', 'nookclean', 'desk', 'deskclean', 'unlit',
    ...heartRoom.flames.map((_flame, i) => `flame${i}`),
    'chandelier', 'full'
];

/** Seconds after the chandelier's repair starts, except `end`. */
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

/** An <img> that loads when asked, and remembers how that went so a later show() can retry a failure. */
function createPicture(file, [left, top, width, height]) {
    const img = document.createElement('img');
    img.alt = '';
    Object.assign(img.style, { left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` });
    const picture = { img, status: 'idle', settled: null };
    picture.load = () => {
        picture.status = 'loading';
        img.src = toLocalOrCdnUrl(`${heartRoom.imageBase}${file}.webp`);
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

/** Where a mask lies in the room. A piece's two masks share the box of its layer. */
function maskBox(file) {
    return heartRoom.masks[file] || heartRoom.layers[file.replace(/^paper-|-ruined$/g, '')];
}

/** Loads a mask the way CSS will ask for it, so the browser can reuse the download. */
function createMask(file) {
    const box = maskBox(file);
    const picture = createPicture(file, box);
    picture.img.crossOrigin = 'anonymous';
    return Object.assign(picture, { box });
}

function createTint(group) {
    const el = document.createElement('div');
    el.className = 'heart-tint';
    el.dataset.tint = group;
    return el;
}

/** Cut a tint to the shape of all its masks together. */
function setMasks(el, masks) {
    // CSS measures a position against the space the mask leaves free.
    const position = (start, size) => (size < 100 ? (start / (100 - size)) * 100 : 0);
    const styles = {
        Image: masks.map(({ img }) => `url("${img.src}")`),
        Position: masks.map(({ box: [left, top, width, height] }) => `${position(left, width)}% ${position(top, height)}%`),
        Size: masks.map(({ box: [, , width, height] }) => `${width}% ${height}%`)
    };
    Object.entries(styles).forEach(([name, values]) => {
        el.style[`webkitMask${name}`] = values.join(', ');
        el.style[`mask${name}`] = values.join(', ');
    });
}

function createTheme(name) {
    const el = document.createElement('div');
    el.className = 'heart-theme';
    el.dataset.theme = name;
    const pictures = STACK.map((layer) => {
        const flame = layer.startsWith('flame') ? heartRoom.flames[Number(layer.slice('flame'.length))] : null;
        // A flame is a small round window onto the lit chandelier.
        const file = flame ? 'chandelier' : layer;
        const box = heartRoom.layers[file] || WHOLE_FRAME;
        const picture = createPicture(`${name}-${file}`, box);
        void picture.load();
        picture.img.dataset.layer = layer;
        if (flame) {
            const mask = flameMask(flame, box);
            picture.img.style.webkitMaskImage = mask;
            picture.img.style.maskImage = mask;
        }
        el.append(picture.img);
        return picture;
    });
    return { el, pictures, stalled: false };
}

/** Every object's pictures by file name, in paint order: no shadow may fall on another object. */
function createObjectPictures() {
    const files = heartRoom.objects.flatMap((object) => object.files);
    const isShadow = (file) => file.endsWith('-shadow');
    const paintOrder = [...files.filter(isShadow), ...files.filter((file) => !isShadow(file))];
    return new Map(paintOrder.map((file) => {
        const picture = createPicture(file, heartRoom.figures[file]);
        picture.img.className = 'heart-object';
        picture.img.dataset.object = file;
        return [file, picture];
    }));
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

function createGlow(name) {
    const [cx, cy, r] = heartRoom.glows[name];
    return svgEl('g', { class: 'heart-glow', 'data-glow': name, 'aria-hidden': 'true', 'pointer-events': 'none' },
        svgEl('circle', { cx, cy, r, fill: 'url(#heart-glow-light)' }));
}

/** What moves in front of an object: firelight, steam or music notes. */
function createEffect(id) {
    const { embers = [], steam, notes, scale } = heartRoom.effects[id];
    const el = svgEl('g', { class: 'heart-effect', 'data-effect': id, 'aria-hidden': 'true', 'pointer-events': 'none' },
        ...embers.map(([cx, cy, rx, ry]) =>
            svgEl('ellipse', { class: 'heart-ember', cx, cy, rx, ry, fill: 'url(#heart-ember-light)' })));
    if (steam) {
        el.append(svgEl('g', { transform: `translate(${steam.join(' ')})` }, svgEl('path', {
            class: 'heart-steam', d: 'M-2 -3q-3 -4 0 -7t0 -7M3 -3q3 -4 0 -7t0 -7',
            fill: 'none', stroke: STEAM_COLOR, 'stroke-width': 1.3, 'stroke-linecap': 'round'
        })));
    }
    if (notes) {
        const stem = (d, width) => svgEl('path', { d, fill: 'none', stroke: STEAM_COLOR, 'stroke-width': width });
        el.append(svgEl('g', { transform: `translate(${notes.join(' ')}) scale(${scale})` },
            svgEl('g', { class: 'heart-steam', fill: STEAM_COLOR },
                svgEl('ellipse', { rx: 5, ry: 3.8 }), stem('M4.5 0v-18l10 3', 2.4),
                svgEl('ellipse', { cx: -15, cy: -16, rx: 4, ry: 3 }), stem('M-11.5 -16v-14', 2))));
    }
    return el;
}

function createLight(id, color, opacity) {
    return svgEl('radialGradient', { id },
        svgEl('stop', { offset: 0, 'stop-color': color, 'stop-opacity': opacity }),
        svgEl('stop', { offset: 1, 'stop-color': color, 'stop-opacity': 0 }));
}

function createSvg() {
    return svgEl('svg', {
        viewBox: `0 0 ${VIEW_SIZE} ${VIEW_SIZE}`, role: 'group', 'aria-label': 'Heart of the Library'
    }, svgEl('defs', { 'aria-hidden': 'true' },
        createLight('heart-glow-light', '#ffd98a', 0.6),
        createLight('heart-ember-light', '#ff9836', 0.42)));
}

/**
 * @param {Object} options
 * @param {HTMLElement} options.frame - Element the scene is drawn in
 * @param {(projectId: string) => void} options.onSelect - A project was picked in the picture
 * @param {(group: string, isShown: boolean) => void} [options.onTint] - A wanted tint appeared, or could not
 */
export function createHeartRoomScene({ frame, onSelect, onTint = () => {} }) {
    const cam = document.createElement('div');
    cam.className = 'heart-cam';
    const objectPictures = createObjectPictures();
    const objectImgs = [...objectPictures.values()].map(({ img }) => img);
    const svg = createSvg();
    const tints = Object.keys(heartRoom.tints).map((group) =>
        ({ group, el: createTint(group), wanted: null, hasFailed: false }));
    cam.append(...tints.map(({ el }) => el), ...objectImgs, svg);
    frame.append(cam);

    const themes = new Map();
    const masks = new Map(); // by file name, once wanted
    const outlines = new Map();
    const glows = new Map();
    const effects = new Map();
    const extraTimers = new Set(); // one for each object or mask on its way
    let objects = new Set(); // the ones the latest show() wants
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
            const theme = createTheme(name);
            themes.set(name, theme);
            cam.insertBefore(theme.el, tints[0].el); // or it would cover the colors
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
            const el = create(name);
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

    function loadObject({ files }, onChange) {
        files.forEach((file) => loadExtra(objectPictures.get(file), onChange));
    }

    /** Ask for an object's stand-in, if the object is wanted and its own picture is not coming. */
    function loadStandIn({ id, standIn }) {
        if (!standIn || !objects.has(id) || !hasGivenUp(objectPictures.get(id))) return;
        loadObject(heartRoom.objects.find((other) => other.id === standIn), drawObjects);
    }

    function loadObjects() {
        heartRoom.objects.filter(({ id }) => objects.has(id)).forEach((object) => {
            loadObject(object, () => {
                loadStandIn(object);
                drawObjects();
            });
            loadStandIn(object); // for one that stalled when nobody wanted it
        });
    }

    /** While the wanted skin, or its stand-in, is on its way, the reader stays as they are. */
    function chooseSkin() {
        const wanted = heartRoom.objects.find(({ id, skin }) => skin && objects.has(id));
        if (!wanted) {
            skinShown = undefined;
            return;
        }
        const next = [wanted.id, wanted.standIn].find((id) => id && !hasGivenUp(objectPictures.get(id)));
        if (next && objectPictures.get(next).status !== 'loaded') return;
        skinShown = next || null;
    }

    /** Show the wanted objects that have loaded. Runs again as each picture arrives. */
    function drawObjects() {
        if (destroyed) return;
        chooseSkin();
        const hasPicture = (id) => objectPictures.get(id).status === 'loaded';
        const standsIn = (id) => heartRoom.objects.some((other) =>
            other.standIn === id && objects.has(other.id) && !hasPicture(other.id));
        const isWanted = ({ id, skin }) => {
            if (skin) return id === skinShown;
            if (id === READER && skinShown === undefined) return false;
            return objects.has(id) || standsIn(id);
        };
        const drawn = new Set();
        heartRoom.objects.forEach((object) => {
            const { id, files, needs } = object;
            // The main picture first: no shadow, skin, toe or steam without the thing it belongs to.
            const visible = isWanted(object) && hasPicture(id) && (!needs || drawn.has(needs));
            if (visible) drawn.add(id);
            files.map((file) => objectPictures.get(file)).forEach(({ img, status }) =>
                img.classList.toggle('on', visible && status === 'loaded'));
            if (heartRoom.effects[id]) drawLight(effects, id, visible, createEffect);
        });
    }

    function maskFor(file) {
        if (!masks.has(file)) masks.set(file, createMask(file));
        return masks.get(file);
    }

    /** Show a wanted color once its masks are here, or say that it cannot be shown. */
    function drawTint(tint) {
        const { el, group, wanted } = tint;
        if (!wanted) return;
        if (wanted.every(({ status }) => status === 'loaded')) {
            setMasks(el, wanted);
            if (el.classList.contains('on')) return;
            el.classList.add('on');
            onTint(group, true);
        } else if (!tint.hasFailed && wanted.every(({ status }) => status !== 'loading')) {
            tint.hasFailed = true;
            el.classList.remove('on');
            onTint(group, false);
        }
    }

    /** What one show() wants of a tint; `look` is its entry in view.tints, if it has one. */
    function setTint(tint, look) {
        tint.wanted = look ? look.masks.map(maskFor) : null;
        tint.hasFailed = false;
        if (!look) {
            tint.el.classList.remove('on');
            return;
        }
        tint.el.style.backgroundColor = look.paint[0].color; // the Heart's tints have one layer
        tint.wanted.forEach((mask) => loadExtra(mask, () => tints.forEach(drawTint)));
        drawTint(tint);
    }

    function draw({ layers, tints: looks, projects, selectedId }) {
        themes.forEach(({ pictures }) => pictures.forEach(({ img }) =>
            img.classList.toggle('on', layers.has(img.dataset.layer))));
        tints.forEach((tint) => setTint(tint, looks.find(({ group }) => group === tint.group)));
        drawObjects();
        Object.keys(heartRoom.glows).forEach((name) => drawLight(glows, name, layers.has(name), createGlow));
        projects.forEach((project) => drawOutline(project, selectedId));
    }

    function delayCandles({ pictures }) {
        pictures.forEach(({ img }) => {
            const { layer } = img.dataset;
            if (layer.startsWith('flame')) {
                const order = Number(layer.slice('flame'.length));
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
    function reveal(name, layers) {
        themes.forEach(({ el }, key) => el.classList.toggle('on', key === name));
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
        ({ objects, selectable = true } = view);
        loadObjects();

        const candles = lightChandelier && !prefersReducedMotion();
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
            reveal(view.theme, view.layers);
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
     * Whether all these layers can be seen, in the theme on screen.
     * @param {string[]} layerNames
     * @returns {boolean}
     */
    function hasLoaded(layerNames) {
        const pictures = themes.get(frame.dataset.theme)?.pictures || [];
        return layerNames.every((name) =>
            pictures.some(({ img, status }) => img.dataset.layer === name && status === 'loaded'));
    }

    /** Move the camera to a view named in heartRoom.json. */
    function lookAt(cameraName) {
        const camera = heartRoom.cameras[cameraName];
        if (!camera) throw new Error(`Unknown Heart room camera: ${cameraName}`);
        const [x, y, zoom] = camera;
        // Center the point, but never past the picture's edge.
        const shift = (center) => {
            const offset = Math.min(0, Math.max(1 - zoom, 0.5 - (center / VIEW_SIZE) * zoom));
            return Number((offset * 100).toFixed(3));
        };
        cam.style.transform = `translate(${shift(x)}%, ${shift(y)}%) scale(${zoom})`;
        frame.classList.toggle('heart-frame--close', cameraName !== 'room');
    }

    function destroy() {
        if (destroyed) return;
        destroyed = true;
        request += 1; // pictures still loading must not touch the frame
        clearTimeout(pictureTimer);
        extraTimers.forEach(clearTimeout);
        endLighting();
        stopWaiting();
        cam.remove();
        frame.classList.remove('heart-frame--no-art', 'heart-frame--close');
        delete frame.dataset.theme;
    }

    lookAt('room');
    return { show, hasLoaded, lookAt, destroy };
}
