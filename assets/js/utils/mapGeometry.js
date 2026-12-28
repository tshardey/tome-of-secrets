/**
 * mapGeometry - where a zoomed picture lies in its frame. Pure numbers, no page.
 */

/**
 * The smallest upright box around some outlines.
 * @param {Array<Array<[number, number]>>} outlines
 * @returns {{ left: number, top: number, right: number, bottom: number }}
 */
export function boundsOf(outlines) {
    const points = outlines.flat();
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

/**
 * Scale and offset that center `bounds`, at `fill` of the frame's tighter side. The frame has the
 * picture's proportions. Offsets are in frame widths, both of them, and scale 1 is the whole picture.
 *
 * @param {{ left: number, top: number, right: number, bottom: number }} bounds - In the picture's pixels
 * @param {[number, number]} size - The picture's width and height
 * @param {Object} options
 * @param {number} options.fill - 1 makes the bounds touch two sides of the frame
 * @param {boolean} [options.clamp] - Never show anything beyond the picture's edge
 * @returns {{ x: number, y: number, scale: number }}
 */
export function zoomTo({ left, top, right, bottom }, [width, height], { fill, clamp = false }) {
    const fitted = fill / Math.max((right - left) / width, (bottom - top) / height);
    const scale = clamp ? Math.max(1, fitted) : fitted;
    /** `side` is the frame's length along this axis, `center` a place in the picture; both in frame widths. */
    const offset = (center, side) => {
        const wanted = side / 2 - center * scale;
        return clamp ? Math.min(0, Math.max(side * (1 - scale), wanted)) : wanted;
    };
    return {
        x: offset((left + right) / 2 / width, 1),
        y: offset((top + bottom) / 2 / width, height / width),
        scale
    };
}
