const { test, expect } = require('./fixtures');
const { openScene } = require('./helpers/sceneFrame');
const { MEND, SEAL, SWEEP, TEST_GROUPS, testRoom, wideTestRoom } = require('../helpers/testRoom');
const { pieces } = require('../../assets/data/displayPieces.json');

/**
 * Everything in a room's picture is drawn exactly where the data says, also after the camera: no browser may
 * round a layer to whole px first. Boxes from the DOM cannot tell, so these tests measure what Chrome paints.
 */

/** The part of every test picture that is white, as fractions [left, top, right, bottom]. Not in its middle: a mirrored one shows. */
const MARK = [0.25, 0.25, 0.625, 0.75];
const WHOLE = [0, 0, 100, 100];
const RAVEN = 'raven-familiar';
const MOTH = Object.keys(pieces).find((id) => id.includes('moth'));
const [RED] = TEST_GROUPS.find(({ id }) => id === 'test-walls').items;

/** Device px per px. Three, as on a phone: the edges can be read more finely. */
const DENSITY = 3;
test.use({ deviceScaleFactor: DENSITY });

/** A picture with the white mark, transparent elsewhere. An SVG, because it is sharp at every size. */
const PICTURE = (() => {
    const [left, top, right, bottom] = MARK.map((n) => n * 100);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100" preserveAspectRatio="none">
        <rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" fill="#fff"/></svg>`;
})();

/** Where the data puts the box of a thing, in percent of the room. */
function boxOf(room, { layer, object, spot, piece, mask, points }) {
    const [width, height] = room.size ?? [2048, 2048];
    if (layer) return room.layers[layer] ?? WHOLE;
    if (object) return room.figures[object];
    if (mask) return room.masks[mask] ?? room.layers[mask.replace(/^stone-|-ruined$/g, '')];
    if (points) {
        const corners = points.split(' ').map((corner) => corner.split(',').map(Number));
        const [xs, ys] = [corners.map(([x]) => (x / 640) * 100), corners.map(([, y]) => (y / ((640 * height) / width)) * 100)];
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    }
    const { foot: [x, y], scale, flip, kind } = room.spots.find(({ id }) => id === spot);
    const { size: [w, h], foot: [footX, footY] } = pieces[piece.replace(/-shadow$/, '')];
    const isMirrored = flip && (kind === 'wall' || !piece.endsWith('-shadow'));
    const left = x - (isMirrored ? w - footX : footX) * scale;
    return Object.assign([(left / width) * 100, ((y - footY * scale) / height) * 100, ((w * scale) / width) * 100, ((h * scale) / height) * 100], { isMirrored });
}

/** Its white part on the screen, [left, top, right, bottom], for a picture of this size seen by this camera. */
function expectedMark(room, thing, { width, height }, [x, y, zoom]) {
    const box = boxOf(room, thing);
    const [l, t, w, h] = box;
    const [x0, y0, x1, y1] = thing.points ? [0, 0, 1, 1] : MARK;
    const across = box.isMirrored ? [1 - x1, 1 - x0] : [x0, x1];
    const [viewWidth, viewHeight] = [640, (640 * (room.size?.[1] ?? 1)) / (room.size?.[0] ?? 1)];
    const seen = (percent, length, center, view) =>
        ((percent / 100) * zoom + Math.min(0, Math.max(1 - zoom, 0.5 - (center / view) * zoom))) * length;
    return [
        seen(l + w * across[0], width, x, viewWidth), seen(t + h * y0, height, y, viewHeight),
        seen(l + w * across[1], width, x, viewWidth), seen(t + h * y1, height, y, viewHeight)
    ];
}

/** The edges of the white area on a screenshot, to a fraction of a px: its gray edge px count by their brightness. */
function paintedMark(page, png, [left, top, right, bottom]) {
    return page.evaluate(async ({ data, x, y, density }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        const edges = ({ data: px }) => {
            const light = Array.from({ length: px.length / 4 }, (_, i) => px[i * 4] / 255);
            const middle = light.map((n, i) => [n, i]).filter(([n]) => n > 0.5).map(([, i]) => i);
            const center = Math.round((middle[0] + middle.at(-1)) / 2);
            const sum = (part) => part.reduce((total, n) => total + n, 0);
            return [center - sum(light.slice(0, center)), center + sum(light.slice(center))];
        };
        const [x0, x1] = edges(context.getImageData(0, y, image.width, 1));
        const [y0, y1] = edges(context.getImageData(x, 0, 1, image.height));
        return [x0, y0, x1, y1].map((n) => n / density);
    }, {
        data: png.toString('base64'), density: DENSITY,
        x: Math.round(((left + right) / 2) * DENSITY), y: Math.round(((top + bottom) / 2) * DENSITY)
    });
}

for (const { name, room, size, cameras } of [
    { name: 'a wide room, whole px', room: wideTestRoom, size: [617, 347], cameras: ['room', 'right-wall', 'left'] },
    { name: 'a wide room, a fraction of a px', room: wideTestRoom, size: [331.6, 186.7], cameras: ['room', 'vault'] },
    { name: 'a square room', room: testRoom, size: [553.4, 553.4], cameras: ['room', 'vault'] },
]) {
    test(`every layer, mask, piece and outline is painted where the data says, whole and zoomed: ${name}`, async ({ page }) => {
        test.setTimeout(60_000);
        await page.setViewportSize({ width: 700, height: 700 });
        await page.emulateMedia({ reducedMotion: 'reduce' }); // the camera arrives at once
        await page.route(/\/assets\/images\/(test-room|pieces)\/v1\//, (route) => route.fulfill({ contentType: 'image/svg+xml', body: PICTURE }));
        const { root, show } = await openScene(page, room);
        await root.evaluate((el, [width, height]) => {
            Object.assign(el.style, { width: `${width + 2}px`, height: `${height + 2}px`, aspectRatio: 'auto', borderColor: '#000', borderRadius: 0 });
            const sheet = document.createElement('style');
            // One thing at a time, white on black, its color laid on without blending.
            sheet.textContent = `#test-frame { background: #000 !important; }
                #test-frame :is(img, .heart-tint, .heart-tint__cut, svg *) { visibility: hidden !important; }
                #test-frame .is-measured { visibility: visible !important; fill: #fff; }
                #test-frame .heart-tint { mix-blend-mode: normal !important; color: #fff !important; }`;
            document.head.append(sheet);
        }, size);
        await show({
            completed: [SWEEP, MEND, SEAL], shown: [SWEEP, MEND, SEAL], reader: 'reading', atmospheres: ['the-candlight-study'],
            places: { 'floor-1': RAVEN, 'floor-2': MOTH, 'wall-1': 'gilded-painting' }, look: { 'test-walls': RED }
        });
        await expect(root.locator('.heart-tint.on')).toHaveCount(2);
        await expect(root.locator('.heart-piece.on')).toHaveCount(6);

        const things = await root.evaluate((el) => [...el.querySelectorAll('img.on, .heart-tint.on > *, polygon')].map((node, i) => {
            node.dataset.measure = i;
            const { layer, object, spot, piece } = node.dataset;
            const mask = node.style.maskImage?.match(/([^/]+)\.webp/)?.[1];
            return { layer, object, spot, piece, mask, points: node.getAttribute('points') };
        }));
        const kinds = ['layer', 'object', 'piece', 'mask', 'points'];
        const measured = Object.fromEntries(kinds.map((kind) => [kind, 0]));
        const wrong = [];
        for (const camera of cameras) {
            await page.evaluate((to) => window.lookAt(to), camera);
            for (const [i, thing] of things.entries()) {
                const want = expectedMark(room, thing, { width: size[0], height: size[1] }, room.cameras[camera]);
                const isInside = want[0] > 6 && want[1] > 6 && want[2] < size[0] - 6 && want[3] < size[1] - 6;
                if (!isInside) continue; // the camera shows only a part of it
                await root.evaluate((el, n) => {
                    el.querySelector('.is-measured')?.classList.remove('is-measured');
                    el.querySelector(`[data-measure="${n}"]`).classList.add('is-measured');
                }, i);
                const png = await page.screenshot({ clip: { x: 1, y: 1, width: Math.floor(size[0]), height: Math.floor(size[1]) } });
                const got = await paintedMark(page, png, want);
                const off = got.map((n, side) => Number((n - want[side]).toFixed(3)));
                if (off.some((n) => Math.abs(n) > 0.05)) wrong.push(`${camera}: ${JSON.stringify(thing)} is off by ${off}`);
                measured[kinds.find((kind) => thing[kind])] += 1;
            }
        }
        expect(wrong).toEqual([]);
        for (const kind of kinds) expect(measured[kind], kind).toBeGreaterThan(1); // or this tests nothing
    });
}
