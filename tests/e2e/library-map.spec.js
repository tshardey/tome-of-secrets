const zlib = require('zlib');
const { test, expect, waitForAppReady } = require('./fixtures');
const { serveArt } = require('./helpers/heartRoom');
const { HALLS, SHAPES, WINGS, createLibraryMapView } = require('../fixtures/libraryMapView');

/**
 * The library map (components/LibraryMap.js) in a real browser, drawn over the page in a frame of
 * its own with a hand-written view. The repository has no map art: each picture is one pixel of a
 * color made here, stretched over the piece's box. Every test runs on phone (`phone` project) and
 * desktop (`chrome` project) unless it says otherwise.
 */

const SIZE = [2048, 1536];
const WING_IDS = ['1', '2', '3', '4', '5'];
const ROOMS = WINGS.flatMap(({ rooms }) => rooms);
const HEART_LABEL = 'Heart of the Library, open to enter';
const MESSAGE = "The map's picture didn't load. The outlines and the list still work.";
/** Places that belong to nobody, in the map's pixels: the hallways, and the night in three corners. */
const NOWHERE = {
    'the north hallway': [1024, 460], 'the east hallway': [1382, 757], 'the west hallway': [665, 700],
    'the side hall': [400, 783], 'the entrance hall': [1024, 1240],
    'the night, top left': [200, 150], 'the night, top right': [1800, 150], 'the night, bottom right': [2030, 1500],
};

const CRC_TABLE = Array.from({ length: 256 }, (_none, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});
const crc = (bytes) => (bytes.reduce((c, byte) => CRC_TABLE[(c ^ byte) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
/** A 1x1 PNG of one color. */
function pixel(...rgb) {
    const number = (n) => { const bytes = Buffer.alloc(4); bytes.writeUInt32BE(n >>> 0); return bytes; };
    const chunk = (type, data) => {
        const body = Buffer.concat([Buffer.from(type), data]);
        return Buffer.concat([number(data.length), body, number(crc(body))]);
    };
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', Buffer.concat([number(1), number(1), Buffer.from([8, 2, 0, 0, 0])])),
        chunk('IDAT', zlib.deflateSync(Buffer.from([0, ...rgb]))),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}
const RED = pixel(200, 40, 40);
const BLUE = pixel(40, 40, 200);
const GREEN = pixel(40, 200, 40);
const WHITE = pixel(255, 255, 255);
const BLACK = pixel(0, 0, 0);
const byLook = (file) => (file.startsWith('map-base') ? RED : file.includes('-ruined') ? BLUE : GREEN);
const blackOnWhite = (file) => (file.startsWith('map-base') ? WHITE : BLACK);

function onlyOn(testInfo, project) {
    test.skip(testInfo.project.name !== project, `${project} layout only`);
}

/**
 * Draw the map over the page, `width` CSS px wide. Presses are kept in `window.news`; with
 * `follows`, a pressed wing or room becomes the place at once, as in the Restoration section.
 */
async function openMap(page, { width = 380, zooms = true, follows = false, place = {} } = {}) {
    await page.goto('character-sheet.html');
    await waitForAppReady(page);
    await page.evaluate(async ({ frameWidth, isZooming, isFollowing }) => {
        const { createLibraryMap } = await import(new URL('assets/js/components/LibraryMap.js', document.baseURI).href);
        document.querySelectorAll('[data-library="heading"]').forEach((el) => el.remove());
        const box = document.createElement('div');
        box.style.cssText = `position: fixed; inset: 0 auto auto 0; width: ${frameWidth}px; z-index: 9999; background: #000;`;
        box.innerHTML = '<button type="button" id="before-map" style="position: absolute; top: 100%">Before</button>'
            + '<div id="test-map"></div><h3 data-library="heading" tabindex="-1">The library</h3>';
        document.body.append(box);
        const frame = box.querySelector('#test-map');
        window.news = [];
        const note = (...what) => window.news.push({ what, moving: frame.classList.contains('is-moving') });
        window.map = createLibraryMap({
            frame,
            onWing: (id) => { note('wing', id); if (isFollowing) window.goTo({ wingId: id }); },
            onRoom: (number) => {
                note('room', number);
                if (isFollowing) window.goTo({ ...window.lastPlace, roomNumber: number });
            },
            onEnter: (key) => (key === 'heart' ? note('heart') : note('enter', key)),
            onPoint: (label) => { window.pointedAt = label; }
        });
        window.showMap = (view, options) => {
            window.lastPlace = view.place;
            window.lastView = view;
            window.map.show(view, { zooms: isZooming, ...options });
        };
        window.goTo = (next) => window.showMap({ ...window.lastView, place: { wingId: null, roomNumber: null, ...next } });
    }, { frameWidth: width, isZooming: zooms, isFollowing: follows });

    const frame = page.locator('#test-map');
    const show = (change = {}, options = {}) =>
        page.evaluate(([view, opts]) => window.showMap(view, opts), [createLibraryMapView(change), options]);
    await show(place);
    return {
        frame,
        show,
        room: (number) => frame.locator(`[data-map-room="${number}"]`),
        wing: (id) => frame.locator(`[data-map-wing="${id}"]`),
        heart: frame.locator('[data-map-heart]'),
        piece: (file) => frame.locator(`img[src$="/${file}.webp"]`),
        news: () => page.evaluate(() => window.news.map(({ what }) => what)),
        clearNews: () => page.evaluate(() => { window.news.length = 0; }),
        /** Where a place in the map lies on the screen now. */
        at: (point) => frame.evaluate((el, [x, y]) => {
            const place = new DOMPoint(x, y).matrixTransform(el.querySelector('svg').getScreenCTM());
            return [place.x, place.y];
        }, point),
        still: () => expect(frame).not.toHaveClass(/is-moving/),
    };
}

const allLoaded = (map) => expect.poll(() => map.frame.locator('img').evaluateAll((imgs) =>
    imgs.length > 0 && imgs.every((img) => img.classList.contains('on') && getComputedStyle(img).opacity === '1'))).toBe(true);

/** The frame's pixels: `rgb(x, y)` at a place on the screen, in CSS px. */
async function photograph(page, map) {
    const png = (await page.screenshot({ scale: 'device' })).toString('base64');
    const box = await map.frame.boundingBox();
    const { width, data, ratio } = await page.evaluate(async ({ source, area }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${source}`;
        await image.decode();
        const scale = devicePixelRatio;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(area.width * scale);
        canvas.height = Math.round(area.height * scale);
        const context = canvas.getContext('2d');
        context.drawImage(image, -Math.round(area.x * scale), -Math.round(area.y * scale));
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let text = '';
        for (let i = 0; i < pixels.length; i += 4) text += String.fromCharCode(pixels[i], pixels[i + 1], pixels[i + 2]);
        return { width: canvas.width, data: btoa(text), ratio: scale };
    }, { source: png, area: box });
    const bytes = Buffer.from(data, 'base64');
    const raw = (px, py) => [...bytes.subarray((py * width + px) * 3, (py * width + px) * 3 + 3)];
    return { box, ratio, raw, rgb: (x, y) => raw(Math.floor((x - box.x) * ratio), Math.floor((y - box.y) * ratio)) };
}

const isAbout = (color, wanted) => color.forEach((n, i) => expect(Math.abs(n - wanted[i]), `${color}`).toBeLessThanOrEqual(3));

test('looks: gray and dark when locked, the base in ruins, the restored piece; hallways too', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const art = await serveArt(page, 'library-map/v1');
    art.picture = byLook;
    const map = await openMap(page, { zooms: false });
    await allLoaded(map);
    const photo = await photograph(page, map);
    const colorAt = async (point) => photo.rgb(...await map.at(point));
    const beside = ([x, y]) => [x + 70, y]; // the lock is 7 px in radius, about 38 of the map's

    const locked = await colorAt(beside(SHAPES[9].center));
    expect(Math.max(...locked) - Math.min(...locked), `${locked}`).toBeLessThanOrEqual(2);
    expect(Math.max(...locked)).toBeLessThan(60); // the blue is 52 in gray, 26 at half its brightness
    expect(Math.max(...locked)).toBeGreaterThan(10);
    isAbout(await colorAt(beside(SHAPES[17].center)), [200, 40, 40]);
    isAbout(await colorAt(beside(SHAPES[14].center)), [40, 200, 40]);
    isAbout(await colorAt(SHAPES.heart.center), [200, 40, 40]);
    // The lock itself is gold.
    const [r, , b] = await colorAt([SHAPES[9].center[0] - 15, SHAPES[9].center[1] + 15]);
    expect(r - b).toBeGreaterThan(40);

    const middle = ([left, top, width, height]) => [left + width / 2, top + height / 2];
    isAbout(await colorAt(middle(HALLS['hall-north'])), locked);
    isAbout(await colorAt(middle(HALLS['hall-east'])), [40, 200, 40]);
    isAbout(await colorAt(middle(HALLS['hall-west'])), [40, 40, 200]); // it lays its ruined piece, in color
});

/**
 * How far each piece's edges on the screen are from its box, in CSS px. Black pieces on white: the
 * darkness along a short line across an edge says where the edge is. Leaves out edges outside the
 * frame, and those with another piece right beside them.
 */
async function edgeErrors(page, map, files = null) {
    const REACH = 1.5;
    const boxes = [...['heart', ...ROOMS].map((key) => [`room-${key}`, SHAPES[key].box]), ...Object.entries(HALLS)];
    const [originX, originY] = await map.at([0, 0]);
    const scale = ((await map.at([SIZE[0], 0]))[0] - originX) / SIZE[0];
    const photo = await photograph(page, map);
    const { box: frameBox, ratio } = photo;
    const errors = [];
    for (const [name, [left, top, width, height]] of boxes) {
        if (files && !files.includes(name)) continue;
        const middle = [left + width / 2, top + height / 2];
        const edges = [['x', left, -1], ['x', left + width, 1], ['y', top, -1], ['y', top + height, 1]];
        for (const [axis, edge, outward] of edges) {
            const beyond = edge + outward * ((REACH + 1) / scale);
            const [px, py] = axis === 'x' ? [beyond, middle[1]] : [middle[0], beyond];
            const isBeside = boxes.some(([other, [l, t, w, h]]) => other !== name
                && (axis === 'x'
                    ? py > t - 8 && py < t + h + 8 && Math.min(edge, px) < l + w && Math.max(edge, px) > l
                    : px > l - 8 && px < l + w + 8 && Math.min(edge, py) < t + h && Math.max(edge, py) > t));
            const across = axis === 'x' ? originX - frameBox.x + edge * scale : originY - frameBox.y + edge * scale;
            const along = axis === 'x' ? originY - frameBox.y + middle[1] * scale : originX - frameBox.x + middle[0] * scale;
            const [acrossSize, alongSize] = axis === 'x' ? [frameBox.width, frameBox.height] : [frameBox.height, frameBox.width];
            if (isBeside || across < 4 || across > acrossSize - 4 || along < 4 || along > alongSize - 4) continue;
            // Whole screen pixels on both sides of where the edge should be.
            const from = Math.round((across - REACH) * ratio);
            const to = Math.round((across + REACH) * ratio);
            let dark = 0;
            for (let i = from; i < to; i += 1) {
                const line = Math.floor(along * ratio);
                dark += 1 - (axis === 'x' ? photo.raw(i, line) : photo.raw(line, i))[1] / 255;
            }
            const found = outward < 0 ? to / ratio - dark / ratio : from / ratio + dark / ratio;
            errors.push({ name: `${name} ${axis}${outward}`, error: Math.abs(found - across) });
        }
    }
    return errors;
}

const ALL_PIECES = Object.fromEntries(['heart', ...ROOMS, ...Object.keys(HALLS)].map((key) => [key, 'restored']));
const hideOutlines = (page) => page.addStyleTag({ content: '#test-map svg { visibility: hidden; }' });

test.describe('in line, on a sharp screen', () => {
    test.use({ deviceScaleFactor: 3 });

    for (const width of [320, 347, 390]) {
        test(`every piece lies on its box, whole and zoomed, ${width} px wide`, async ({ page }) => {
            await page.emulateMedia({ reducedMotion: 'reduce' });
            const art = await serveArt(page, 'library-map/v1');
            art.picture = blackOnWhite;
            const map = await openMap(page, { width, place: { looks: ALL_PIECES } });
            await hideOutlines(page);
            await allLoaded(map);
            const errors = [];
            for (const wingId of [null, ...WING_IDS, '6']) {
                await map.show({ wingId, looks: ALL_PIECES });
                const found = await edgeErrors(page, map);
                expect(found.length, `edges measured in ${wingId}`).toBeGreaterThanOrEqual(2);
                errors.push(...found.map(({ name, error }) => ({ name: `${name} in ${wingId || 'the whole map'}`, error })));
            }
            expect(errors.length).toBeGreaterThan(60);
            expect(errors.filter(({ error }) => error > 0.4)).toEqual([]);
        });
    }

    test('a piece that arrives in the middle of a zoom lies in line', async ({ page }) => {
        const art = await serveArt(page, 'library-map/v1');
        art.picture = blackOnWhite;
        const release = art.hold('/room-7-restored');
        const map = await openMap(page, { width: 390, place: { looks: ALL_PIECES } });
        await hideOutlines(page);
        await expect(map.piece('map-base')).toHaveClass(/\bon\b/);
        await expect(map.piece('room-7-restored')).not.toHaveClass(/\bon\b/);
        await map.show({ wingId: '5', looks: ALL_PIECES });
        await expect(map.frame).toHaveClass(/is-moving/);
        release();
        await expect(map.piece('room-7-restored')).toHaveCSS('opacity', '1');
        await map.still();
        await allLoaded(map);
        const errors = await edgeErrors(page, map, ['room-7', 'room-1', 'room-12']);
        expect(errors.some(({ name }) => name.startsWith('room-7'))).toBe(true);
        expect(errors.filter(({ error }) => error > 0.4)).toEqual([]);
    });
});

test.describe('presses', () => {
    test('a double tap on a wing picks no room', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'phone');
        await serveArt(page, 'library-map/v1');
        const map = await openMap(page, { width: 390, follows: true });
        const spot = await map.at(SHAPES[12].center);
        await page.touchscreen.tap(...spot);
        await page.waitForTimeout(100);
        await page.touchscreen.tap(...spot);
        await map.still();
        await page.waitForTimeout(300);
        expect(await map.news()).toEqual([['wing', '5']]);
        // The second tap was over a room, which a tap picks now.
        await page.touchscreen.tap(...spot);
        await expect.poll(map.news).toEqual([['wing', '5'], ['room', expect.any(String)]]);
    });

    test('on a slow phone no room is picked while the map still moves', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'phone');
        await serveArt(page, 'library-map/v1');
        const map = await openMap(page, { width: 390, follows: true });
        await allLoaded(map);
        const spot = await map.at(SHAPES[12].center);
        const session = await page.context().newCDPSession(page);
        await session.send('Emulation.setCPUThrottlingRate', { rate: 6 });
        const taps = [];
        for (let i = 0; i < 15; i += 1) {
            taps.push(page.touchscreen.tap(...spot));
            await new Promise((resolve) => { setTimeout(resolve, 100); });
        }
        await Promise.all(taps);
        await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        const news = await page.evaluate(() => window.news);
        expect(news[0]).toEqual({ what: ['wing', '5'], moving: false });
        const rooms = news.slice(1);
        expect(rooms.length).toBeGreaterThan(0); // the taps after the zoom
        expect(rooms.filter(({ what, moving }) => moving || what[0] !== 'room')).toEqual([]);
    });

    test('taps made while the page was busy, and delivered after the zoom, pick no room', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'phone');
        await serveArt(page, 'library-map/v1');
        const map = await openMap(page, { width: 390, follows: true });
        await allLoaded(map);
        const spot = await map.at(SHAPES[12].center);
        await page.touchscreen.tap(...spot);
        await page.waitForTimeout(150);
        expect(await page.evaluate(() => window.map.isMoving())).toBe(true);
        const busy = page.evaluate(() => {
            const end = performance.now() + 700;
            while (performance.now() < end); // no event gets through
        });
        const taps = [];
        for (let i = 0; i < 5; i += 1) {
            taps.push(page.touchscreen.tap(...spot));
            await new Promise((resolve) => { setTimeout(resolve, 50); });
        }
        await Promise.all([busy, ...taps]);
        await map.still();
        await page.waitForTimeout(200);
        expect(await map.news()).toEqual([['wing', '5']]);
        await page.touchscreen.tap(...spot);
        await expect.poll(map.news).toEqual([['wing', '5'], ['room', '12']]);
    });

    test('taps made beside the Heart while the page was busy do not enter it', async ({ page }, testInfo) => {
        onlyOn(testInfo, 'phone');
        test.setTimeout(60_000);
        await serveArt(page, 'library-map/v1');
        const map = await openMap(page, { width: 390 });
        await allLoaded(map);
        await map.frame.evaluate((el) => {
            window.events = [];
            for (const type of ['pointerdown', 'click']) {
                el.addEventListener(type, ({ target }) => window.events.push([type, Boolean(target.closest('[data-map-heart]'))]), true);
            }
        });
        const [above, below, onHeart] = [await map.at([1024, 470]), await map.at([1024, 1040]), await map.at(SHAPES.heart.center)];
        /** What these taps press, `gap` ms apart, when the page is blocked for 600 ms. */
        const tapWhileBusy = async (spots, gap) => {
            await map.clearNews();
            await page.evaluate(() => { window.events.length = 0; });
            const busy = page.evaluate(() => {
                const end = performance.now() + 600;
                while (performance.now() < end); // no event gets through
            });
            await new Promise((resolve) => { setTimeout(resolve, 60); });
            const taps = [];
            for (const spot of spots) {
                taps.push(page.touchscreen.tap(...spot));
                await new Promise((resolve) => { setTimeout(resolve, gap); });
            }
            await Promise.all([busy, ...taps]);
            const count = (type) => page.evaluate((name) => window.events.filter(([what]) => what === name).length, type);
            await expect.poll(() => count('click')).toBe(spots.length);
            // Two presses before the first click, all of them sent to the Heart, or it proves nothing.
            const events = await page.evaluate(() => window.events);
            expect(events.slice(0, 2).map(([type]) => type)).toEqual(['pointerdown', 'pointerdown']);
            expect(events.every(([, toHeart]) => toHeart)).toBe(true);
            return map.news();
        };
        for (const gap of [40, 120]) {
            for (const beside of [above, below]) {
                expect(await tapWhileBusy([beside, beside], gap), `two, ${gap} ms`).toEqual([]);
                expect(await tapWhileBusy([beside, beside, beside], gap), `three, ${gap} ms`).toEqual([]);
            }
            expect(await tapWhileBusy([onHeart, onHeart], gap)).toEqual([['heart'], ['heart']]);
            expect(await tapWhileBusy([above, onHeart], gap)).toEqual([['heart']]);
            expect(await tapWhileBusy([onHeart, above], gap)).toEqual([['heart']]);
        }
    });

    test('a press that goes down during the zoom and up after it picks no room', async ({ page }, testInfo) => {
        await serveArt(page, 'library-map/v1');
        const map = await openMap(page, { follows: true });
        await allLoaded(map);
        const [x, y] = await map.at(SHAPES[12].center);
        const session = await page.context().newCDPSession(page);
        const isTouch = testInfo.project.name === 'phone';
        const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
        const down = () => (isTouch ? touch('touchStart', [{ x, y }]) : page.mouse.down());
        const up = () => (isTouch ? touch('touchEnd', []) : page.mouse.up());

        await page.mouse.move(x, y);
        await down();
        await up();
        await expect(map.frame).toHaveClass(/is-moving/);
        await page.waitForTimeout(150);
        await down();
        expect(await page.evaluate(() => window.map.isMoving())).toBe(true);
        await map.still();
        await page.waitForTimeout(50);
        await up();
        await page.waitForTimeout(200);
        expect(await map.news()).toEqual([['wing', '5']]);
        await down();
        await up();
        await expect.poll(map.news).toEqual([['wing', '5'], ['room', '12']]);
    });

    for (const radius of [null, 16]) {
        for (const width of [320, 360, 390, 430]) {
            test(`${width} px wide: a ${radius ? 'thick' : 'thin'} finger enters the Heart on it, not beside it`, async ({ page }, testInfo) => {
                onlyOn(testInfo, 'phone');
                await page.setViewportSize({ width, height: 844 });
                await serveArt(page, 'library-map/v1');
                const map = await openMap(page, { width });
                const session = await page.context().newCDPSession(page);
                await map.frame.evaluate((el) => el.addEventListener('click', ({ target }) => {
                    window.clicked = 'mapHeart' in (target.closest('[role="button"]')?.dataset ?? {}) ? 'heart' : 'other';
                }, true));
                /** What a tap pressed, and whether the browser sent its click to the Heart. */
                const tap = async (point) => {
                    const [x, y] = await map.at(point);
                    await map.clearNews();
                    await page.evaluate(() => { window.clicked = null; });
                    if (radius) {
                        const finger = { x, y, radiusX: radius, radiusY: radius };
                        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger] });
                        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
                    } else {
                        await page.touchscreen.tap(x, y);
                    }
                    await page.waitForFunction(() => window.clicked !== null);
                    return { pressed: await map.news(), clicked: await page.evaluate(() => window.clicked) };
                };

                for (const beside of [NOWHERE['the north hallway'], [1024, 470], [1024, 1040]]) {
                    const { pressed, clicked } = await tap(beside);
                    expect(pressed.filter(([what]) => what === 'heart'), String(beside)).toEqual([]);
                    // [1024, 460] lies nearer to the wing. Without the browser's help the others prove nothing.
                    if (width <= 390 && beside[1] !== 460) expect(clicked, String(beside)).toBe('heart');
                }

                const { outline, center: [centerX, centerY] } = SHAPES.heart;
                const word = await map.heart.getByText('Enter').evaluate((el) => [Number(el.getAttribute('x')), Number(el.getAttribute('y'))]);
                const inset = (2 * SIZE[0]) / width; // 2 px on the screen
                const insideEdges = outline.map(([x1, y1], i) => {
                    const [x2, y2] = outline[(i + 1) % outline.length];
                    const [x, y] = [(x1 + x2) / 2, (y1 + y2) / 2];
                    const length = Math.hypot(x2 - x1, y2 - y1);
                    return [x - ((y2 - y1) / length) * inset, y + ((x2 - x1) / length) * inset]; // the outline runs clockwise
                });
                expect(insideEdges).toHaveLength(8);
                for (const on of [[centerX, centerY], word, ...insideEdges]) {
                    expect((await tap(on)).pressed, String(on)).toEqual([['heart']]);
                }

                expect((await tap(SHAPES[1].center)).pressed).toEqual([['wing', '5']]); // the Hall of Whispers
                expect((await tap([716.8, 200])).pressed).toEqual([['wing', '1']]); // a wall between two of its rooms
                // Beside a wing the browser's help still counts.
                if (width <= 390) expect((await tap(NOWHERE['the east hallway'])).pressed).toEqual([['wing', '2']]);
            });
        }
    }

    test('a mouse, Enter and Space enter the Heart', async ({ page }) => {
        await serveArt(page, 'library-map/v1');
        const map = await openMap(page);
        await page.mouse.click(...await map.at(NOWHERE['the north hallway']));
        expect(await map.news()).toEqual([]);
        await page.mouse.click(...await map.at(SHAPES.heart.center));
        expect(await map.news()).toEqual([['heart']]);
        await map.heart.press('Enter');
        await map.heart.press('Space');
        expect(await map.news()).toEqual([['heart'], ['heart'], ['heart']]);
    });

    test('a finger enters an open room on it, not beside it; a mouse, Enter and Space do too', async ({ page }, testInfo) => {
        await serveArt(page, 'library-map/v1');
        const isPhone = testInfo.project.name === 'phone';
        const map = await openMap(page, { width: isPhone ? 390 : 600, zooms: isPhone, place: { wingId: '5', looks: { 4: 'ruined' }, open: ['4'] } });
        const press = async (point) => {
            const [x, y] = await map.at(point);
            await map.clearNews();
            if (isPhone) await page.touchscreen.tap(x, y);
            else await page.mouse.click(x, y);
        };
        const word = map.room('4').getByText('Enter');
        const wordAt = await word.evaluate((el) => [Number(el.getAttribute('x')), Number(el.getAttribute('y'))]);
        for (const on of [SHAPES[4].center, wordAt]) {
            await press(on);
            await expect.poll(map.news).toEqual([['enter', '4']]);
        }
        // The word is inside the room, and looks like the Heart's.
        const [box, around] = [await word.boundingBox(), await map.room('4').locator('.library-map__hit').boundingBox()];
        expect(box.x).toBeGreaterThan(around.x);
        expect(box.x + box.width).toBeLessThan(around.x + around.width);
        // Its letters, 10 px high with a 2 px outline: the box also has the empty space for letters like g.
        expect(box.y + box.height / 2 + 7).toBeLessThan(around.y + around.height);
        const style = (el) => { const { fill, fontSize, fontWeight } = getComputedStyle(el); return { fill, fontSize, fontWeight }; };
        expect(await word.evaluate(style)).toEqual(await map.heart.getByText('Enter').evaluate(style));

        if (isPhone) { // between it and room 11: the browser may move the tap to either, but it leads into neither
            await press([1351, 1367]);
            await page.waitForTimeout(300);
            expect((await map.news()).filter(([what]) => what === 'enter')).toEqual([]);
        }
        await map.clearNews();
        await map.room('4').press('Enter');
        await map.room('4').press('Space');
        expect(await map.news()).toEqual([['enter', '4'], ['enter', '4']]);
    });

    for (const width of [320, 360, 390]) {
        test(`every room of a zoomed wing is large enough and takes its press, ${width} px wide`, async ({ page }, testInfo) => {
            onlyOn(testInfo, 'phone');
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await serveArt(page, 'library-map/v1');
            const map = await openMap(page, { width });
            for (const { id, rooms } of WINGS.filter(({ id: wingId }) => wingId !== '6')) {
                await map.show({ wingId: id });
                for (const number of rooms) {
                    const [x, y] = await map.at(SHAPES[number].center);
                    const { size, found, isInside } = await map.room(number).evaluate((el, point) => {
                        const box = el.querySelector('.library-map__hit').getBoundingClientRect();
                        const frame = el.closest('#test-map').getBoundingClientRect();
                        return {
                            size: Math.min(box.width, box.height),
                            found: document.elementFromPoint(...point)?.closest('[role="button"]')?.dataset.mapRoom,
                            isInside: box.left >= frame.left - 0.5 && box.top >= frame.top - 0.5
                                && box.right <= frame.right + 0.5 && box.bottom <= frame.bottom + 0.5
                        };
                    }, [x, y]);
                    expect(size, `room ${number}`).toBeGreaterThanOrEqual(43.5);
                    expect(found, `room ${number}`).toBe(number);
                    expect(isInside, `room ${number}`).toBe(true);
                }
            }
        });
    }

    test('a wall between two rooms of a wing counts as the wing', async ({ page }) => {
        await serveArt(page, 'library-map/v1');
        const map = await openMap(page);
        // Between the Archivist's Riddle and the Author's Study: 22 px of wall in the map.
        await page.mouse.click(...await map.at([716.8, 200]));
        expect(await map.news()).toEqual([['wing', '1']]);
    });

    test('hallways and the night take no press, whole and zoomed, still or not', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await serveArt(page, 'library-map/v1');
        const map = await openMap(page);
        const pressed = new Set();
        for (const options of [{ zooms: false }, { zooms: true }]) {
            for (const wingId of [null, ...WING_IDS]) {
                await map.show({ wingId }, options);
                const { x, y, width, height } = await map.frame.boundingBox();
                for (const [name, point] of Object.entries(NOWHERE)) {
                    const [left, top] = await map.at(point);
                    if (left < x + 1 || top < y + 1 || left > x + width - 1 || top > y + height - 1) continue;
                    pressed.add(name);
                    await page.mouse.click(left, top);
                    expect(await map.news(), `${name}, ${wingId}`).toEqual([]);
                }
            }
        }
        expect([...pressed].sort()).toEqual(Object.keys(NOWHERE).sort());
    });

    test('zoomed in, a room of another wing and the Heart do nothing', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await serveArt(page, 'library-map/v1');
        const map = await openMap(page, { place: { wingId: '1' } });
        await page.mouse.click(...await map.at(SHAPES.heart.center));
        await map.show({ wingId: '4' });
        await page.mouse.click(...await map.at([470, 1080])); // the Clockwork Chamber, above the Realm
        expect(await map.news()).toEqual([]);
        await page.mouse.click(...await map.at(SHAPES[9].center));
        expect(await map.news()).toEqual([['room', '9']]);
    });
});

test('the frame and what is around it hold still, with and without pictures', async ({ page }) => {
    const art = await serveArt(page, 'library-map/v1');
    art.fail = true;
    const map = await openMap(page, { width: 380 });
    const boxes = () => page.evaluate(() => ['#test-map', '[data-library="heading"]'].map((selector) => {
        const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
        return [x, y, width, height];
    }));
    await expect(map.frame).toHaveClass(/library-map--no-art/);
    const before = await boxes();
    expect(before[0].slice(0, 3)).toEqual([0, 0, 380]);
    expect(before[0][3]).toBeCloseTo(285, 1);
    art.fail = false;
    await page.evaluate(() => window.map.open());
    await expect(map.frame).not.toHaveClass(/library-map--no-art/);
    await allLoaded(map);
    expect(await boxes()).toEqual(before);

    await map.show({ wingId: '5' });
    await expect(map.frame).toHaveClass(/is-moving/);
    expect(await boxes()).toEqual(before);
    await map.still();
    expect(await boxes()).toEqual(before);

    // Focus, or a script, scrolls to what lies outside a frame that only hides it: the map would slip.
    expect(await map.frame.evaluate((el) => {
        el.querySelector('[data-map-room="5"]').scrollIntoView();
        el.scrollLeft = 50;
        return [el.scrollLeft, el.scrollTop];
    })).toEqual([0, 0]);
});

test('all pictures aborted: message, outlines and locks are there, and every button works', async ({ page }) => {
    const art = await serveArt(page, 'library-map/v1');
    art.fail = true;
    const map = await openMap(page, { follows: true });
    await expect(map.frame.getByText(MESSAGE)).toBeVisible();
    const fill = (number) => map.room(number).locator('.library-map__hit').evaluate((el) => getComputedStyle(el).fill);
    expect(await fill('17')).toBe('rgb(58, 42, 32)');
    expect(await fill('9')).toBe('rgb(58, 42, 32)');
    await expect(map.room('9').locator('.library-map__lock')).toBeVisible();
    await expect(map.room('9').locator('.library-map__line')).toHaveCSS('stroke', 'rgb(138, 122, 97)');
    await expect(map.heart.locator('.library-map__line')).toHaveCSS('stroke', 'rgb(224, 173, 79)');
    await page.mouse.click(...await map.at(SHAPES[9].center));
    await map.still();
    await page.mouse.click(...await map.at(SHAPES[20].center));
    expect(await map.news()).toEqual([['wing', '4'], ['room', '20']]);
    await map.show();
    await map.still();
    await page.mouse.click(...await map.at(SHAPES.heart.center));
    expect((await map.news()).pop()).toEqual(['heart']);
    expect(await page.evaluate(() => window.map.enterRoom('heart'))).toBe(true);
});

test('the message without a picture takes no press: the lowest rooms work through it', async ({ page }) => {
    const art = await serveArt(page, 'library-map/v1');
    art.fail = true;
    const map = await openMap(page, { zooms: false });
    const message = map.frame.getByText(MESSAGE);
    await expect(message).toBeVisible();
    const box = await message.boundingBox();
    const [x] = await map.at(SHAPES[12].center);
    const y = box.y + 3;
    expect(y).toBeLessThan((await map.at([0, 1455]))[1]); // still inside the Mimic's Lair
    await page.mouse.click(x, y);
    expect(await map.news()).toEqual([['room', '12']]);
});

test('what only the stylesheet decides', async ({ page }) => {
    await serveArt(page, 'library-map/v1');
    const map = await openMap(page, { zooms: false, place: { wingId: '3' } });
    await allLoaded(map);
    await expect(map.frame).toHaveCSS('touch-action', 'manipulation'); // or a double tap zooms the browser
    await expect(map.frame.locator('.library-map__stack')).toHaveCSS('will-change', 'auto'); // or Chrome keeps it blurred
    await expect(map.piece('map-base')).toHaveCSS('transition-duration', '0.5s, 0.5s');
    // The picked wing's rooms have a line, others have none.
    await expect(map.room('17').locator('.library-map__line')).toHaveCSS('stroke', 'rgb(205, 178, 122)');
    await expect(map.room('9').locator('.library-map__line')).toHaveCSS('stroke', 'rgba(0, 0, 0, 0)');
    // On a touch screen :hover would stay on what was tapped last.
    const hoverRules = await page.evaluate(() => {
        const sheet = [...document.styleSheets].find(({ href }) => href?.includes('/library-map.css'));
        const collect = (rules, media) => [...rules].flatMap((rule) =>
            (rule.selectorText?.includes(':hover') ? [media] : collect(rule.cssRules || [], rule.conditionText || media)));
        return collect(sheet.cssRules, null);
    });
    expect([...new Set(hoverRules)]).toEqual(['(hover: hover)']);
});

test('one piece aborted: only that piece is missing', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const art = await serveArt(page, 'library-map/v1');
    art.picture = byLook;
    art.failOnly = '/room-14-restored';
    const map = await openMap(page, { zooms: false });
    await expect(map.frame.locator('img:not(.on)')).toHaveCount(1);
    await expect(map.piece('room-14-restored')).toHaveCSS('opacity', '0');
    await expect(map.frame.getByText(MESSAGE)).toBeHidden();
    const photo = await photograph(page, map);
    isAbout(photo.rgb(...await map.at([1640, 600])), [200, 40, 40]); // the ruined base
    await page.mouse.click(...await map.at(SHAPES[14].center));
    expect(await map.news()).toEqual([['room', '14']]);
});

test('a zoom moves and ends by itself; with reduced motion it is there in the same frame', async ({ page }) => {
    await serveArt(page, 'library-map/v1');
    const map = await openMap(page);
    const zoomTo = (wingId) => page.evaluate(async (view) => {
        const stack = document.querySelector('#test-map .library-map__stack');
        const scale = () => new DOMMatrix(getComputedStyle(stack).transform).a;
        const began = performance.now();
        window.showMap(view);
        const first = scale();
        const isMoving = window.map.isMoving();
        await new Promise((resolve) => {
            const check = () => (window.map.isMoving() ? requestAnimationFrame(check) : resolve());
            check();
        });
        return { first, isMoving, last: scale(), wanted: new DOMMatrix(stack.style.transform).a, took: performance.now() - began };
    }, createLibraryMapView({ wingId }));

    const moved = await zoomTo('5');
    expect(moved.isMoving).toBe(true);
    expect(moved.first).toBeLessThan(moved.wanted * 0.6);
    expect(moved.last).toBeCloseTo(moved.wanted, 5);
    expect(moved.took).toBeGreaterThan(400);
    expect(moved.took).toBeLessThan(950); // by the end of its transition, not by the timeout

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const instant = await zoomTo('4');
    expect(instant.isMoving).toBe(false);
    expect(instant.first).toBeCloseTo(instant.wanted, 5);
    await expect(map.piece('map-base')).toHaveCSS('transition-duration', '0s');
});

test('entering goes dark late and stays dark; reset() brings the whole map back', async ({ page }) => {
    await serveArt(page, 'library-map/v1');
    const map = await openMap(page);
    const entered = await page.evaluate(async () => {
        const veil = document.querySelector('#test-map .library-map__veil');
        const darkness = () => Number(getComputedStyle(veil).opacity);
        const began = performance.now();
        const seen = [];
        let isOver = false;
        const watch = () => {
            const move = document.querySelector('#test-map .library-map__stack').getAnimations()[0];
            if (move) seen.push([Number(move.currentTime), darkness()]);
            if (!isOver) requestAnimationFrame(watch);
        };
        const promise = window.map.enterRoom('heart');
        const atOnce = darkness();
        watch();
        const value = await promise;
        isOver = true;
        return { value, atOnce, seen, atEnd: darkness(), took: performance.now() - began };
    });
    expect(entered.value).toBe(true);
    expect(entered.atOnce).toBe(0);
    entered.seen.filter(([time]) => time < 170).forEach(([, dark]) => expect(dark).toBe(0));
    entered.seen.filter(([time]) => time < 400).forEach(([, dark]) => expect(dark).toBeLessThan(0.9));
    expect(entered.atEnd).toBe(1);
    expect(entered.took).toBeLessThan(950);
    await expect(map.frame.locator('.library-map__veil')).toHaveCSS('background-color', 'rgb(23, 32, 43)');

    const after = await page.evaluate(() => {
        window.map.reset();
        const { a, e, f } = new DOMMatrix(getComputedStyle(document.querySelector('#test-map .library-map__stack')).transform);
        return { place: [a * 2048, e, f], dark: getComputedStyle(document.querySelector('#test-map .library-map__veil')).opacity };
    });
    expect(after.dark).toBe('0');
    expect(after.place[0]).toBeCloseTo(380, 2);
    expect(after.place.slice(1)).toEqual([0, 0]);
});

test('locks and the word Enter keep their size on the screen; the map follows the frame', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await serveArt(page, 'library-map/v1');
    const map = await openMap(page, { width: 320 });
    const lockWidth = (number) => map.room(number).locator('.library-map__lock').evaluate((el) => el.getBoundingClientRect().width);
    const word = map.heart.getByText('Enter');
    expect(await lockWidth('9')).toBeCloseTo(14, 0);
    await expect(word).toBeVisible();
    const small = await word.boundingBox();
    const heart = await map.heart.locator('.library-map__hit').boundingBox();
    expect(small.y).toBeGreaterThan(heart.y + heart.height / 2);
    expect(small.y + small.height).toBeLessThanOrEqual(heart.y + heart.height + 2);

    await map.show({ wingId: '4' });
    expect(await lockWidth('9')).toBeCloseTo(22, 0);
    await map.show();
    await map.frame.evaluate((el) => { el.parentElement.style.width = '360px'; });
    await expect.poll(async () => (await map.at([2048, 0]))[0]).toBeCloseTo(360, 1);
    expect(await lockWidth('9')).toBeCloseTo(14, 0);
    expect((await word.boundingBox()).width).toBeCloseTo(small.width, 0);
});

test.describe('a zoom, frame by frame', () => {
    test.beforeEach(({}, testInfo) => onlyOn(testInfo, 'phone'));

    /** Go to a place, and note in every frame how far the zoom is and what a lock and Enter look like. */
    const zoomTo = (page, wingId) => page.evaluate(async (view) => {
        const stack = document.querySelector('#test-map .library-map__stack');
        const [lock, enter, line] = ['[data-map-room="9"] .library-map__lock', '.library-map__enter', '[data-map-heart] .library-map__line']
            .map((selector) => stack.querySelector(selector));
        const look = () => {
            const scale = new DOMMatrix(getComputedStyle(stack).transform).a;
            return {
                scale,
                lock: lock.getBoundingClientRect().width,
                enter: enter.getBoundingClientRect().width,
                line: parseFloat(getComputedStyle(line).strokeWidth) * scale,
                opacities: [lock, enter, line].map((el) => Number(getComputedStyle(el).opacity)),
            };
        };
        const nextFrame = () => new Promise(requestAnimationFrame);
        const before = look();
        window.showMap(view);
        const frames = [look()];
        while (window.map.isMoving()) {
            await nextFrame();
            if (window.map.isMoving()) frames.push(look());
        }
        const atEnd = look();
        await Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {})));
        return { before, frames, atEnd, after: look() };
    }, createLibraryMapView({ wingId }));

    const ZOOMS = [['into a wing', '4'], ['out of it', null], ["into the Heart's view", '6'], ['out of it', null]];

    test('locks, the gold line and Enter keep their size', async ({ page }) => {
        await serveArt(page, 'library-map/v1');
        const map = await openMap(page);
        await allLoaded(map);
        for (const [name, wingId] of ZOOMS) {
            const { before, frames, after } = await zoomTo(page, wingId);
            expect(frames.length, name).toBeGreaterThan(8);
            expect(Math.max(before.scale, after.scale) / Math.min(before.scale, after.scale), name).toBeGreaterThan(1.8);
            expect([before.lock, after.lock].map(Math.round), name).toEqual(wingId ? [14, 22] : [22, 14]);
            frames.forEach((frame, i) => {
                // Between two steady sizes, as far along as the picture is. Only the lock's two differ.
                const done = (frame.scale - before.scale) / (after.scale - before.scale);
                ['lock', 'enter', 'line'].forEach((what) => {
                    const steady = before[what] + (after[what] - before[what]) * done;
                    expect(Math.abs(frame[what] / steady - 1), `${name}, ${what}, frame ${i} of ${frames.length}`).toBeLessThan(0.15);
                });
                expect(frame.opacities, name).toEqual([1, 1, 1]);
            });
        }
    });

    test('a zoom cut short by a resized window leaves them at their size at once', async ({ page }) => {
        await serveArt(page, 'library-map/v1');
        const map = await openMap(page);
        await allLoaded(map);
        const { steady, cutAt, frames } = await page.evaluate(async (view) => {
            const stack = document.querySelector('#test-map .library-map__stack');
            const sizes = () => ['[data-map-room="9"] .library-map__lock', '.library-map__enter']
                .map((selector) => stack.querySelector(selector).getBoundingClientRect().width);
            const nextFrame = () => new Promise(requestAnimationFrame);
            const result = { steady: sizes(), cutAt: null, frames: [] };
            window.showMap(view);
            while (!(stack.getAnimations()[0]?.currentTime >= 100)) await nextFrame();
            // As the section does when the window gets too wide for a map that zooms.
            window.showMap(view, { zooms: false, animate: false });
            result.cutAt = window.map.isMoving();
            const end = performance.now() + 450;
            while (performance.now() < end) {
                result.frames.push(sizes());
                await nextFrame();
            }
            return result;
        }, createLibraryMapView({ wingId: '4' }));
        expect(cutAt).toBe(false); // it is still, at once
        expect(frames.length).toBeGreaterThan(8);
        frames.forEach((sizes, i) => sizes.forEach((size, k) =>
            expect(Math.abs(size / steady[k] - 1), `${['lock', 'Enter'][k]}, frame ${i} of ${frames.length}`).toBeLessThan(0.05)));
    });

    test('in a browser without @property they are gone during a zoom, and come back at their size', async ({ page }) => {
        await serveArt(page, 'library-map/v1');
        await page.route('**/library-map.css*', async (route) => {
            const response = await route.fetch();
            const css = await response.text();
            const without = css.replace(/^@property --[^}]*\}/gm, '');
            expect(without.length).toBeLessThan(css.length);
            await route.fulfill({ response, body: without });
        });
        const map = await openMap(page);
        await allLoaded(map);
        for (const [name, wingId] of ZOOMS) {
            const { frames, atEnd, after } = await zoomTo(page, wingId);
            expect(frames.length, name).toBeGreaterThan(8);
            frames.forEach(({ opacities }) => expect(opacities, name).toEqual([0, 0, 0]));
            ['lock', 'enter', 'line'].forEach((what) => expect(atEnd[what], `${name}, ${what}`).toBeCloseTo(after[what], 0));
            expect(after.opacities, name).toEqual([1, 1, 1]);
        }
        // On the way into the Heart they grow with the picture, here too.
        const entering = await page.evaluate(() => {
            void window.map.enterRoom('heart');
            return Number(getComputedStyle(document.querySelector('#test-map .library-map__enter')).opacity);
        });
        expect(entering).toBe(1);
    });
});

test('Tab goes to Skip the map, the Heart, then the rooms, each with a visible line', async ({ page }, testInfo) => {
    onlyOn(testInfo, 'chrome');
    await serveArt(page, 'library-map/v1');
    const map = await openMap(page, { width: 510, zooms: false });
    const skip = map.frame.getByRole('button', { name: 'Skip the map' });
    await expect(skip).toHaveCSS('opacity', '0');
    await page.locator('#before-map').focus();
    await page.keyboard.press('Tab');
    await expect(skip).toBeFocused();
    await expect(skip).toHaveCSS('opacity', '1');

    for (const button of [map.heart, ...ROOMS.map(map.room)]) {
        await page.keyboard.press('Tab');
        await expect(button).toBeFocused();
        await expect(button.locator('.library-map__line')).toHaveCSS('stroke', 'rgb(255, 233, 176)');
    }
    expect(await page.evaluate(() => window.pointedAt)).toBe("The Mimic's Lair, The Shadow Quarter, locked");
    await page.keyboard.press('Space');
    expect(await map.news()).toEqual([['room', '12']]);
    await expect(map.room('9').locator('.library-map__line')).toHaveCSS('stroke', 'rgba(0, 0, 0, 0)');

    await skip.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-library="heading"]')).toBeFocused();
});

test('the mouse lights the room it points at and says its name', async ({ page }, testInfo) => {
    onlyOn(testInfo, 'chrome');
    await serveArt(page, 'library-map/v1');
    const map = await openMap(page, { zooms: false });
    await page.mouse.move(...await map.at([600, 180]));
    await expect(map.room('5').locator('.library-map__line')).toHaveCSS('stroke', 'rgb(255, 233, 176)');
    expect(await page.evaluate(() => window.pointedAt)).toBe("The Archivist's Riddle, The Scholarly Archives, locked");
    await expect(map.heart).toHaveAccessibleName(HEART_LABEL);
    await page.mouse.move(...await map.at(NOWHERE['the north hallway']));
    expect(await page.evaluate(() => window.pointedAt)).toBeNull();
});
