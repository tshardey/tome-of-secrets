/**
 * HeartRoomScene - the picture of the Heart of the Library: a stack of layers that line up,
 * a camera, and an outline to select each repair.
 *
 * It draws what heartRoomViewModel describes and knows nothing about the save. Positions come
 * from heartRoom.json; looks and fades from heart-room.css.
 */

import { heartRoom } from '../character-sheet/data.js';
import { toLocalOrCdnUrl } from '../utils/imageCdn.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const VIEW_SIZE = 640; // cameras, pins and outlines are in this unit
const WHOLE_FRAME = [0, 0, 100, 100];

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

/** Light drawn over a piece while its layer shows: [x, y, radius] in view units. */
const GLOWS = { desk: [398, 420, 30], chandelier: [416, 225, 95] };

const STATE_LABELS = { repaired: 'repaired', 'in-progress': 'in progress' };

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

/** An <img> that remembers whether it failed, so a later show() can try it again. */
function createPicture(file, [left, top, width, height]) {
    const img = document.createElement('img');
    img.alt = '';
    Object.assign(img.style, { left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` });
    const picture = { img, failed: false, settled: null };
    picture.load = () => {
        picture.failed = false;
        img.src = toLocalOrCdnUrl(`${heartRoom.imageBase}${file}.webp`);
        picture.settled = img.decode().catch(() => { picture.failed = true; });
    };
    picture.load();
    return picture;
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
        picture.img.dataset.layer = layer;
        if (flame) {
            const mask = flameMask(flame, box);
            picture.img.style.webkitMaskImage = mask;
            picture.img.style.maskImage = mask;
        }
        el.append(picture.img);
        return picture;
    });
    return { el, pictures };
}

function createCat() {
    const el = document.createElement('div');
    el.className = 'heart-cat';
    const pictures = ['cat-awake-shadow', 'cat-awake'].map((file) => createPicture(file, heartRoom.figures[file]));
    el.append(...pictures.map(({ img }) => img));
    return { el, pictures };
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
    const [cx, cy, r] = GLOWS[name];
    return svgEl('g', { class: 'heart-glow', 'data-glow': name, 'pointer-events': 'none' },
        svgEl('circle', { cx, cy, r, fill: 'url(#heart-glow-light)' }));
}

function createSvg() {
    const light = svgEl('radialGradient', { id: 'heart-glow-light' },
        svgEl('stop', { offset: 0, 'stop-color': '#ffd98a', 'stop-opacity': 0.6 }),
        svgEl('stop', { offset: 1, 'stop-color': '#ffd98a', 'stop-opacity': 0 }));
    return svgEl('svg', {
        viewBox: `0 0 ${VIEW_SIZE} ${VIEW_SIZE}`, role: 'group', 'aria-label': 'Heart of the Library'
    }, svgEl('defs', {}, light));
}

/**
 * @param {Object} options
 * @param {HTMLElement} options.frame - Element the scene is drawn in
 * @param {(projectId: string) => void} options.onSelect - A project was picked in the picture
 */
export function createHeartRoomScene({ frame, onSelect }) {
    const cam = document.createElement('div');
    cam.className = 'heart-cam';
    const cat = createCat();
    const svg = createSvg();
    cam.append(cat.el, svg);
    frame.append(cam);

    const themes = new Map();
    const outlines = new Map();
    const glows = new Map();
    let request = 0;     // only the latest show() may change which theme is visible
    let waiting = [];    // resolvers of show() calls, until the latest one's pictures settle
    let lighting = null; // { timer, resolve } while the candles catch
    let destroyed = false;

    svg.addEventListener('click', (event) => {
        const target = event.target.closest('.heart-outline');
        if (target) onSelect(target.dataset.projectId);
    });
    svg.addEventListener('keydown', (event) => {
        const target = event.target.closest('.heart-outline');
        if (!target || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault(); // Space would scroll the page
        onSelect(target.dataset.projectId);
    });

    function themeFor(name) {
        if (!themes.has(name)) {
            const theme = createTheme(name);
            themes.set(name, theme);
            cam.insertBefore(theme.el, cat.el);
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
        const currentPin = el.querySelector('.heart-pin');
        if (state === 'repaired') currentPin?.remove();
        else if (!currentPin) el.append(createPin(pin));
    }

    function drawGlow(name, visible) {
        if (visible && !glows.has(name)) {
            const el = createGlow(name);
            glows.set(name, el);
            svg.querySelector('defs').after(el); // under the outlines
        } else if (!visible && glows.has(name)) {
            glows.get(name).remove();
            glows.delete(name);
        }
    }

    function draw({ layers, projects, catAwake, selectedId }) {
        themes.forEach(({ pictures }) => pictures.forEach(({ img }) =>
            img.classList.toggle('on', layers.has(img.dataset.layer))));
        cat.el.classList.toggle('on', catAwake);
        Object.keys(GLOWS).forEach((name) => drawGlow(name, layers.has(name)));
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
        }));
        glows.get('chandelier')?.classList.remove('heart-glow--warming');
        resolve();
    }

    function stopWaiting() {
        waiting.splice(0).forEach((resolve) => resolve());
    }

    /** Swap to a theme whose pictures have all loaded or failed. */
    function reveal(name, layers) {
        themes.forEach(({ el }, key) => el.classList.toggle('on', key === name));
        cam.classList.toggle('sunny', name === 'light');
        frame.dataset.theme = name;
        const missing = themes.get(name).pictures.some(({ img, failed }) => failed && layers.has(img.dataset.layer));
        frame.classList.toggle('heart-frame--no-art', missing);
    }

    /**
     * Draw a view from createHeartRoomViewModel, plus `selectedId`.
     *
     * Resolves once the room is visible: the pictures of the latest view asked for have loaded
     * or failed. With `lightChandelier` it resolves when the candles have finished catching, or
     * at once if another show() or destroy() ends that early.
     * @returns {Promise<void>}
     */
    function show(view, { lightChandelier = false } = {}) {
        if (destroyed) return Promise.resolve();
        endLighting();
        request += 1;
        const current = request;
        const theme = themeFor(view.theme);
        const pictures = [...theme.pictures, ...cat.pictures];
        pictures.filter(({ failed }) => failed).forEach((picture) => picture.load());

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
        Promise.allSettled(theme.pictures.map(({ settled }) => settled)).then(() => {
            if (current !== request) return;
            reveal(view.theme, view.layers);
            stopWaiting();
        });
        return shown;
    }

    /** Move the camera to a view named in heartRoom.json. */
    function lookAt(cameraName) {
        const [x, y, zoom] = heartRoom.cameras[cameraName];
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
        endLighting();
        stopWaiting();
        cam.remove();
        frame.classList.remove('heart-frame--no-art', 'heart-frame--close');
        delete frame.dataset.theme;
    }

    lookAt('room');
    return { show, lookAt, destroy };
}
