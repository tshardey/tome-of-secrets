/**
 * Checks the description of one library room (assets/data/heartRoom.json and its siblings): every
 * name in it leads somewhere, every layer is painted once, no object or spot appears twice, no mask
 * is left over, no atmosphere is forgotten, and everything lies inside the room. Also checks the
 * drawn pieces that may stand in the rooms (assets/data/displayPieces.json).
 *
 * Pure functions, shared by scripts/validate-data.js and the Jest suite, so the rules live in one
 * place.
 */

import { roomShape } from '../assets/js/restoration/roomShape.js';

const SECTIONS = ['key', 'section', 'name', 'themes', 'imageBase', 'stack', 'over', 'shows', 'layers', 'figures',
    'objects', 'tints', 'masks', 'effects', 'glows', 'cameras', 'readingCamera', 'without', 'spots', 'palette', 'projects'];
const RULE_PARTS = ['all', 'none', 'atLeast', 'choice'];
const THEMES = ['dark', 'light'];
const isHex = (value) => /^#[0-9a-f]{6}$/i.test(value);
/** What an item must have for each `blend` of a tint. */
const BLENDS = {
    color: ({ tint }) => isHex(tint),
    stone: ({ stone }) => isHex(stone?.dodge) && isHex(stone?.multiply)
};
const PALETTE = ['accent', 'edge', 'panel', 'border', 'text', 'bright', 'muted', 'back'];
const ORIGINAL = 'original';

/** How far a camera may zoom. Below 1 the room would not fill its frame. */
const [MIN_ZOOM, MAX_ZOOM] = [1, 5];

const isPoint = (value) => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);

/** [left, top, width, height] in percent of the room. */
function isInsideRoom(box) {
    if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)) return false;
    const [left, top, width, height] = box;
    return left >= 0 && top >= 0 && width > 0 && height > 0 && left + width <= 100 && top + height <= 100;
}

/** A point in view units: where a camera looks, a pin, or a corner of an outline. */
function isInView(room, [x, y]) {
    const { viewWidth, viewHeight } = roomShape(room);
    return x >= 0 && y >= 0 && x <= viewWidth && y <= viewHeight;
}

/** "x,y x,y ..." as points, or null when it is not at least three of them. */
function cornersOf(outline) {
    const corners = String(outline).trim().split(/\s+/);
    const isWhole = (corner) => /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(corner);
    return corners.length >= 3 && corners.every(isWhole) ? corners.map((corner) => corner.split(',').map(Number)) : null;
}

/** The space around a spot: above its foot on the floor, around its center on the wall. */
function isSpotInsideRoom(room, { kind, foot, free }) {
    if (!isPoint(foot) || !isPoint(free)) return false;
    const shape = roomShape(room);
    const across = (px) => (px / shape.width) * 100;
    const down = (px) => (px / shape.height) * 100;
    const [[x, y], [width, height]] = [foot, free];
    return isInsideRoom([across(x - width / 2), down(kind === 'wall' ? y - height / 2 : y - height), across(width), down(height)]);
}

/**
 * @param {Object} room - the parsed file
 * @param {Object} catalogs - what it refers to
 * @param {Object} catalogs.items - allItems.json, by name
 * @param {Object} catalogs.atmosphericBuffs
 * @param {Object} catalogs.restorationProjects - by id
 * @param {Object[]} catalogs.decorGroups - DECOR_GROUPS from decorConfig.js
 * @param {Object} catalogs.pieces - `pieces` of displayPieces.json, by id
 * @returns {string[]} One message per problem
 */
export function validateRoom(room, { items, atmosphericBuffs, restorationProjects, decorGroups, pieces: drawn }) {
    const { key, themes, imageBase, stack, over, shows, layers, figures, objects, tints, masks, effects, cameras,
        readingCamera, lights, without, spots, palette, projects, sameFile = {} } = room;
    const errors = [];
    const check = (isValid, message) => {
        if (!isValid) errors.push(message);
    };

    SECTIONS.forEach((section) => check(room[section], `${section} is missing`));
    const { size } = room;
    check(size === undefined || (isPoint(size) && size.every((side) => Number.isInteger(side) && side > 0)),
        'size is not two positive whole numbers (width, height)');
    if (errors.length > 0) return errors; // without a size no spot can be checked

    check(Array.isArray(themes) && themes.length > 0, 'themes is not a list with at least one theme');
    for (const theme of themes) check(THEMES.includes(theme), `unknown theme "${theme}"`);
    check(imageBase.endsWith('/'), 'imageBase does not end with a slash');
    for (const [section, boxes] of Object.entries({ layers, figures, masks })) {
        for (const [name, box] of Object.entries(boxes)) {
            check(isInsideRoom(box), `${section}.${name} is not a box inside the room (0 to 100 percent)`);
        }
    }

    const painted = [...stack, ...over];
    for (const layer of new Set(painted)) {
        check(painted.filter((other) => other === layer).length === 1, `layer "${layer}" is painted more than once`);
    }
    for (const layer of new Set([...Object.keys(layers), ...Object.keys(shows)])) {
        check(painted.includes(layer), `layer "${layer}" is in neither stack nor over`);
    }
    // Only the base picture fills the room and always shows. Any other such layer is a typo.
    for (const layer of new Set(painted)) {
        check(layer === stack[0] || Object.hasOwn(layers, layer) || Object.hasOwn(shows, layer),
            `layer "${layer}" has neither a box in layers nor a rule in shows`);
    }

    const projectIds = Object.keys(projects);
    const roomGroups = decorGroups.filter((group) => group.room === key);
    for (const { id, needs } of roomGroups) {
        check(!needs?.project || projectIds.includes(needs.project),
            `group "${id}" needs "${needs?.project}", which is no project of this room`);
        check(!needs?.repairs || needs.repairs <= projectIds.length,
            `group "${id}" needs ${needs?.repairs} repairs, more than this room has`);
    }
    /** Who carries the rule, for the message; `rule` is one `shows`, see the plan of the rooms. */
    const checkRule = (owner, rule) => {
        if (rule === null || typeof rule !== 'object') {
            check(false, `${owner} has a rule that is not an object`);
            return;
        }
        Object.keys(rule).forEach((part) => check(RULE_PARTS.includes(part), `${owner} has unknown part "${part}"`));
        for (const part of ['all', 'none']) {
            if (rule[part] === undefined) continue;
            if (!Array.isArray(rule[part])) {
                check(false, `${owner} has an "${part}" that is not a list`);
                continue;
            }
            rule[part].forEach((id) => check(projectIds.includes(id), `${owner} names "${id}", which is no project of this room`));
        }
        if (rule.atLeast !== undefined) {
            check(Number.isInteger(rule.atLeast) && rule.atLeast >= 1 && rule.atLeast <= projectIds.length,
                `${owner} has atLeast ${rule.atLeast}, not a number from 1 to ${projectIds.length}`);
        }
        if (rule.choice === undefined) return;
        if (!Array.isArray(rule.choice) || rule.choice.length !== 2) {
            check(false, `${owner} has a choice that is not [group, item]`);
            return;
        }
        const [groupId, itemId] = rule.choice;
        const group = roomGroups.find(({ id, swaps }) => id === groupId && swaps);
        check(group, `${owner} has a choice of "${groupId}", which is no group of this room that swaps pictures`);
        check(!group || itemId === ORIGINAL || group.items.some(({ id }) => id === itemId), `${owner} has unknown choice "${itemId}"`);
    };
    Object.entries(shows).forEach(([layer, rule]) => checkRule(`shows.${layer}`, rule));

    const buffIds = new Set(Object.values(atmosphericBuffs).map(({ id }) => id));
    const spotIds = new Set(spots.map(({ id }) => id));
    const objectIds = new Set(objects.map(({ id }) => id));
    for (const id of objectIds) {
        check(objects.filter((object) => object.id === id).length === 1, `more than one object is called "${id}"`);
    }
    for (const { id, spot, picture = id, files = [], buff, item, needs, standIn, shows: rule } of objects) {
        if (spot) {
            check(spotIds.has(id), `object "${id}" is no spot of this room`);
            continue;
        }
        check(!spotIds.has(id), `object "${id}" has the id of a spot`);
        // The scene waits for this picture.
        check(files.includes(picture), `object "${id}" has no file of its own name, "${picture}"`);
        for (const file of files) {
            check(Object.hasOwn(figures, file), `object "${id}" uses "${file}", which has no place in figures`);
        }
        check(!buff || buffIds.has(buff), `object "${id}" has unknown atmospheric buff "${buff}"`);
        check(!item || Object.hasOwn(items, item), `object "${id}" has unknown item "${item}"`);
        check(!needs || objectIds.has(needs), `object "${id}" needs unknown object "${needs}"`);
        check(!standIn || objectIds.has(standIn), `object "${id}" has unknown stand-in "${standIn}"`);
        if (rule !== undefined) checkRule(`object "${id}"`, rule);
    }
    for (const [name, file] of Object.entries(sameFile)) {
        check(Object.hasOwn(figures, name), `sameFile.${name} has no place in figures`);
        check(Object.hasOwn(figures, file) && !Object.hasOwn(sameFile, file),
            `sameFile.${name} names "${file}", which is no figure with a file of its own`);
    }
    without.forEach((buff) => check(buffIds.has(buff), `without names unknown atmospheric buff "${buff}"`));
    const drawnBuffs = Object.values(drawn).map(({ buff }) => buff);
    for (const id of buffIds) {
        check(objects.some(({ buff }) => buff === id) || drawnBuffs.includes(id) || without.includes(id),
            `atmospheric buff "${id}" has no fixed place here and no piece, and without does not name it`);
    }

    for (const id of spotIds) {
        check(spots.filter((spot) => spot.id === id).length === 1, `more than one spot is called "${id}"`);
    }
    for (const spot of spots) {
        check(['floor', 'wall'].includes(spot.kind), `spot "${spot.id}" is neither floor nor wall`);
        check(isSpotInsideRoom(room, spot), `spot "${spot.id}" is not inside the room, with its free space`);
        check(spot.scale > 0, `spot "${spot.id}" has no scale`);
        check(spot.name, `spot "${spot.id}" has no name`);
        check(typeof spot.flip === 'boolean', `spot "${spot.id}" does not say whether to flip`);
        check(spot.camera === undefined || (typeof spot.camera === 'string' && Object.hasOwn(cameras, spot.camera)),
            `spot "${spot.id}" has unknown camera ${JSON.stringify(spot.camera)}`);
        // An own place draws its object. Any other would be offered and never seen.
        check(spot.display === undefined || (spot.display === true && spot.kind === 'floor' && !spot.only),
            `spot "${spot.id}" has display, which only a floor spot for anything may have, as true`);
        check(spot.object || spot.only || objects.some((object) => object.spot && object.id === spot.id),
            `spot "${spot.id}" is painted nowhere: objects has no entry for it`);
    }
    // A room's own places: for these things only, and drawn as this object of the room.
    for (const { id, kind, only, object: objectId } of spots) {
        if (only === undefined && objectId === undefined) continue;
        if (!Array.isArray(only) || only.length === 0 || !objectId) {
            check(false, `spot "${id}" needs both an object and a list of the only things it is for`);
            continue;
        }
        const item = objects.find((object) => object.id === objectId)?.item;
        check(item, `spot "${id}" draws "${objectId}", which is no object of this room with an item`);
        for (const pieceId of only) {
            const piece = Object.hasOwn(drawn, pieceId) ? drawn[pieceId] : null;
            check(piece, `spot "${id}" is for "${pieceId}", which is no piece`);
            check(!piece || piece.kind === kind, `spot "${id}" is on the ${kind}, but "${pieceId}" is not`);
            check(!piece || !item || piece.item === item, `spot "${id}" is for "${pieceId}", but draws the ${item}`);
        }
    }

    for (const [group, { blend, always, maskPrefix, pieces = [] }] of Object.entries(tints)) {
        const hasPaint = Object.hasOwn(BLENDS, blend) ? BLENDS[blend] : null;
        check(hasPaint, `tint "${group}" has unknown blend "${blend}"`);
        const sold = roomGroups.find(({ id, swaps }) => id === group && !swaps);
        check(sold, `tint "${group}" is no group of this room that lays a color`);
        for (const item of (hasPaint && sold?.items) || []) {
            check(hasPaint(item), `item "${item.id}" lacks the colors that the blend "${blend}" of its tint needs`);
        }
        check(Object.hasOwn(masks, always), `tint "${group}" uses "${always}", which has no place in masks`);
        check(pieces.length === 0 || maskPrefix, `tint "${group}" has pieces but no maskPrefix`);
        for (const piece of pieces) {
            check(Object.hasOwn(layers, piece), `tint "${group}" has piece "${piece}", which has no place in layers`);
        }
    }

    const usedMasks = Object.values(tints).map(({ always }) => always);
    for (const name of Object.keys(masks)) {
        check(usedMasks.includes(name), `masks.${name} is used by no tint`);
    }

    for (const id of Object.keys(effects)) {
        check(objectIds.has(id), `effect "${id}" belongs to no object`);
    }
    for (const [name, camera] of Object.entries(cameras)) {
        if (!Array.isArray(camera) || camera.length !== 3 || !camera.every(Number.isFinite)) {
            check(false, `camera "${name}" is not three numbers (x, y, zoom)`);
            continue;
        }
        const zoom = camera[2];
        check(isInView(room, camera), `camera "${name}" looks past the room's edge`);
        check(zoom >= MIN_ZOOM && zoom <= MAX_ZOOM, `camera "${name}" zooms ${zoom} times, not from ${MIN_ZOOM} to ${MAX_ZOOM}`);
    }
    check(Object.hasOwn(cameras, 'room'), 'camera "room" is missing');
    check(Object.hasOwn(cameras, readingCamera), `unknown reading camera "${readingCamera}"`);
    PALETTE.forEach((name) => check(isHex(palette[name]), `palette.${name} is not a full hex color`));

    for (const [id, { camera, pin, outline }] of Object.entries(projects)) {
        check(isPoint(pin) && outline, `project "${id}" has no pin or no outline`);
        check(!isPoint(pin) || isInView(room, pin), `the pin of project "${id}" is outside the room`);
        const corners = outline && cornersOf(outline);
        check(!outline || corners, `the outline of project "${id}" is not a list of at least three points`);
        check(!corners || corners.every((corner) => isInView(room, corner)), `the outline of project "${id}" is not inside the room`);
        const project = Object.hasOwn(restorationProjects, id) ? restorationProjects[id] : null;
        check(project, `unknown restoration project "${id}"`);
        check(!project || project.room === key, `project "${id}" belongs to room "${project?.room}", not to this one`);
        check(Object.hasOwn(cameras, camera), `project "${id}" has unknown camera "${camera}"`);
    }
    for (const [id, project] of Object.entries(restorationProjects)) {
        check(project.room !== key || Object.hasOwn(projects, id), `project "${id}" of this room is missing from projects`);
    }
    check(!lights || room.flames?.length > 0, 'lights has no flames to light');
    check(!lights || projectIds.includes(lights), `lights names "${lights}", which is no project of this room`);
    return errors;
}

/**
 * The drawn pieces, and the ids of what they may be: a pick in the save is an item's id or an
 * atmosphere's, so no id may be both. (validate-data.js checks that each is unique among its own.)
 * @param {Object} displayPieces - the parsed file
 * @param {Object} catalogs
 * @param {Object} catalogs.items - allItems.json, by name
 * @param {Object} catalogs.atmosphericBuffs
 * @returns {string[]} One message per problem
 */
export function validateDisplayPieces({ imageBase, pieces }, { items, atmosphericBuffs }) {
    const errors = [];
    const check = (isValid, message) => {
        if (!isValid) errors.push(message);
    };
    const buffIds = Object.values(atmosphericBuffs).map(({ id }) => id);
    for (const { id } of Object.values(items)) {
        check(!buffIds.includes(id), `"${id}" is the id of both an item and an atmospheric buff`);
    }
    check(typeof imageBase === 'string' && imageBase.endsWith('/'), 'imageBase does not end with a slash');
    if (!pieces || typeof pieces !== 'object') return [...errors, 'pieces is missing'];

    for (const [id, { item, buff, kind, size, foot, effect }] of Object.entries(pieces)) {
        if (Boolean(item) === Boolean(buff)) {
            check(false, `piece "${id}" does not name one item or one atmospheric buff`);
            continue;
        }
        const drawnItem = item && Object.hasOwn(items, item) ? items[item] : null;
        check(item ? drawnItem : buffIds.includes(buff), `piece "${id}" has unknown ${item ? 'item' : 'atmospheric buff'} "${item ?? buff}"`);
        check((item ? drawnItem?.id ?? id : buff) === id, `piece "${id}" does not have the id of what it draws`);
        // The same rule as availableThings in placeRules.js.
        const expected = drawnItem && drawnItem.type !== 'Familiar' ? 'wall' : 'floor';
        check((item && !drawnItem) || kind === expected, `piece "${id}" belongs on the ${expected}, not on "${kind}"`);
        const hasSize = isPoint(size) && size.every((side) => side > 0);
        check(hasSize, `piece "${id}" has no size`);
        check(isPoint(foot) && (!hasSize || foot.every((at, axis) => at >= 0 && at <= size[axis])), `piece "${id}" has no foot inside its size`);
        check(!effect || (isPoint(effect.notes) && effect.scale > 0), `piece "${id}" has an effect without notes or scale`);
    }
    return errors;
}

/**
 * The `room` of each restoration project: the Heart, or a dungeon room, built or not.
 * @param {Object} restorationProjects
 * @param {Object} dungeonRooms
 * @returns {string[]} One message per problem
 */
export function validateProjectRooms(restorationProjects, dungeonRooms) {
    return Object.entries(restorationProjects)
        .filter(([, { room }]) => room !== undefined && room !== 'heart'
            && !(typeof room === 'string' && Object.hasOwn(dungeonRooms, room)))
        .map(([id, { room }]) => `Restoration project "${id}" has unknown room "${room}"`);
}
