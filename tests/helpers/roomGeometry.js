/**
 * Where things lie in a room's picture, from its data alone. Unless it says otherwise, a box is
 * [left, top, right, bottom].
 */
import { roomShape } from '../../assets/js/restoration/roomShape.js';

export const cornersOf = (outline) => outline.split(' ').map((corner) => corner.split(',').map(Number));

/** The free space of a spot, in the room's px: a wall spot's foot is its middle. */
export function freeOf({ kind, foot: [x, y], free: [width, height] }) {
    const top = kind === 'wall' ? y - height / 2 : y - height;
    return [x - width / 2, top, x + width / 2, top + height];
}

/** Where a piece's picture lies in a spot, in the room's px, as RoomScene's createPiece() places it. */
export function pictureOf({ size: [width, height], foot: [footX, footY] }, { foot: [x, y], scale, flip }) {
    const [left, top] = [x - (flip ? width - footX : footX) * scale, y - footY * scale];
    return [left, top, left + width * scale, top + height * scale];
}

export function geometryOf(room) {
    const shape = roomShape(room);
    /** In the room's px, from a box of the data: [left, top, width, height] in percent. */
    const boxInPx = ([left, top, width, height]) => [
        (left * shape.width) / 100, (top * shape.height) / 100, ((left + width) * shape.width) / 100, ((top + height) * shape.height) / 100
    ];
    /** From the room's px to view units. */
    const inView = (numbers) => numbers.map((px) => px * shape.unit);
    /** What a camera of the data shows, in view units. The page moves one that looks past an edge. */
    const sightOf = (camera) => {
        const [x, y, zoom] = room.cameras[camera];
        const [halfWidth, halfHeight] = [shape.viewWidth / zoom / 2, shape.viewHeight / zoom / 2];
        return [x - halfWidth, y - halfHeight, x + halfWidth, y + halfHeight];
    };
    /** Whether a camera shows the whole of a box in the room's px. */
    const isInSight = (camera, box) => {
        const [left, top, right, bottom] = inView(box);
        const [seenLeft, seenTop, seenRight, seenBottom] = sightOf(camera);
        return left >= seenLeft && right <= seenRight && top >= seenTop && bottom <= seenBottom;
    };
    return { shape, boxInPx, inView, sightOf, isInSight };
}
