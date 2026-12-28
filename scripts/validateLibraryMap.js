/**
 * Checks assets/data/libraryMap.json: every dungeon room and the Heart is on the map once, every
 * piece lies on the map and around its outline, and no two outlines overlap. The Heart's wing must
 * also be in wings.json, since the map and the room look for it there.
 *
 * A pure function, shared by scripts/validate-data.js and the Jest suite, so the rules live in one
 * place. It does not look at the pictures.
 */

/** Overlaps are looked for at every point of a grid this many px apart. */
const GRID = 8;

const HEART_WING = 'heart-of-library';

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
/** The page adds .webp to the name of every picture. */
const hasEnding = (name) => /\.webp$/i.test(name);
const isPoint = (point) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite);
const isOutline = (outline) => Array.isArray(outline) && outline.length >= 3 && outline.every(isPoint);
const isSize = (size) => Array.isArray(size) && size.length === 2 && size.every((n) => Number.isInteger(n) && n > 0);

/** [left, top, width, height] in whole px. */
function isBoxOnMap(box, [mapWidth, mapHeight]) {
    if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isInteger)) return false;
    const [left, top, width, height] = box;
    return left >= 0 && top >= 0 && width > 0 && height > 0 && left + width <= mapWidth && top + height <= mapHeight;
}

const isInBox = ([x, y], [left, top, width, height]) =>
    x >= left && y >= top && x <= left + width && y <= top + height;

/** Ray casting. A point on a line two outlines share is inside at most one of them. */
function isInOutline([x, y], outline) {
    let inside = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
        const [xi, yi] = outline[i];
        const [xj, yj] = outline[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}

/** The grid points inside an outline, as "x,y". */
function gridPointsIn(outline) {
    const range = (axis) => {
        const values = outline.map((point) => point[axis]);
        return [Math.ceil(Math.min(...values) / GRID) * GRID, Math.max(...values)];
    };
    const [left, right] = range(0);
    const [top, bottom] = range(1);
    const points = [];
    for (let y = top; y <= bottom; y += GRID) {
        for (let x = left; x <= right; x += GRID) {
            if (isInOutline([x, y], outline)) points.push(`${x},${y}`);
        }
    }
    return points;
}

/** @returns {Array<[string, string]>} Each pair of overlapping shapes once */
function overlapsAmong(shapes) {
    const ownersOf = new Map();
    const pairs = new Map();
    for (const { name, outline } of shapes) {
        for (const point of gridPointsIn(outline)) {
            const owners = ownersOf.get(point) || [];
            owners.forEach((other) => pairs.set(`${other}|${name}`, [other, name]));
            ownersOf.set(point, [...owners, name]);
        }
    }
    return [...pairs.values()];
}

/**
 * @param {Object} libraryMap - parsed libraryMap.json
 * @param {Object} catalogs - the parsed files it refers to
 * @param {Object} catalogs.dungeonRooms - by room number
 * @param {Object} catalogs.wings - by wing key; a hallway names its wing by `id`
 * @returns {string[]} One message per problem
 */
export function validateLibraryMap(libraryMap, { dungeonRooms, wings }) {
    const { imageBase, size, base, heart, rooms, halls } = libraryMap;
    const errors = [];
    const check = (isValid, message) => {
        if (!isValid) errors.push(`libraryMap.json: ${message}`);
        return isValid;
    };

    check(typeof imageBase === 'string' && imageBase.endsWith('/'), 'imageBase is not a folder ending in "/"');
    check(typeof base === 'string' && base !== '', 'base is missing');
    check(!hasEnding(base), `base "${base}" must not end in .webp`);
    check(isSize(size), 'size is not a width and a height in whole px');
    check(heart, 'heart is missing');
    check(rooms, 'rooms is missing');
    check(halls, 'halls is missing');
    if (!isSize(size) || !rooms || !halls) return errors;

    for (const number of Object.keys(dungeonRooms)) check(rooms[number], `room ${number} is missing`);
    for (const number of Object.keys(rooms)) check(dungeonRooms[number], `there is no dungeon room ${number}`);

    const wingIds = Object.values(wings).map(({ id }) => id);
    check(wingIds.includes(HEART_WING), `no wing in wings.json has the id "${HEART_WING}"`);
    const pieces = Object.entries(halls).filter(([name, hall]) => check(isObject(hall), `${name} is not an object`));
    for (const [name, { wing }] of pieces) {
        check(!hasEnding(name), `the name "${name}" must not end in .webp`);
        check(wingIds.includes(wing), `${name} has unknown wing "${wing}"`);
    }
    if (Object.keys(halls).length > 0) {
        const hallWings = pieces.map(([, { wing }]) => wing);
        for (const id of wingIds) check(hallWings.includes(id), `wing "${id}" has no hallway`);
    }

    const shapes = [
        ...(heart ? [{ name: 'the Heart', hasCenter: true, ...heart }] : []),
        ...Object.entries(rooms).map(([number, room]) => ({ name: `room ${number}`, hasCenter: true, ...room })),
        ...pieces.map(([name, hall]) => ({ name, hasCenter: false, ...hall }))
    ];
    const drawable = shapes.filter(({ name, hasCenter, outline, box, center }) => {
        const hasOutline = check(isOutline(outline), `the outline of ${name} is not three or more points`);
        const hasBox = check(isBoxOnMap(box, size), `the box of ${name} is not whole px on the map`);
        if (hasOutline && hasBox) {
            check(outline.every((point) => isInBox(point, box)), `the outline of ${name} leaves its box`);
        }
        if (hasCenter && hasOutline) {
            check(isPoint(center) && isInOutline(center, outline), `the center of ${name} is not inside its outline`);
        }
        return hasOutline;
    });
    for (const [one, other] of overlapsAmong(drawable)) check(false, `${one} and ${other} overlap`);

    return errors;
}
