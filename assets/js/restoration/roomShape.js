/**
 * roomShape - the size of a room's picture, and the units its data is written in. The only place that
 * knows either: a room is as large as its data's `size` says, or 2048 px square without one.
 *
 * Spots and pieces are in the room's px. Cameras, pins, outlines, `effects` and `glows` are in view
 * units: every room is 640 of them wide, and as many high as its shape gives.
 */

const SQUARE = [2048, 2048];
const VIEW_WIDTH = 640;

/**
 * @param {{ size?: [number, number] }} room
 * @returns {{ width: number, height: number, ratio: number, viewWidth: number, viewHeight: number, unit: number }}
 *   `ratio` is width / height; `unit` is view units per room px, the same on both axes.
 */
export function roomShape({ size = SQUARE }) {
    const [width, height] = size;
    return {
        width,
        height,
        ratio: width / height,
        viewWidth: VIEW_WIDTH,
        viewHeight: (height * VIEW_WIDTH) / width,
        unit: VIEW_WIDTH / width
    };
}
