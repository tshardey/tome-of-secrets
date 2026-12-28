/**
 * Checks assets/data/heartRoom.json: every name in it leads somewhere, no object appears
 * twice, no mask is left over, and every picture lies inside the room.
 *
 * A pure function, shared by scripts/validate-data.js and the Jest suite, so the rules live in one
 * place.
 */

/** [left, top, width, height] in percent of the room. */
function isInsideRoom(box) {
    if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)) return false;
    const [left, top, width, height] = box;
    return left >= 0 && top >= 0 && width > 0 && height > 0 && left + width <= 100 && top + height <= 100;
}

const SECTIONS = ['layers', 'figures', 'objects', 'tints', 'masks', 'effects', 'cameras', 'projects'];

/**
 * @param {Object} heartRoom - parsed heartRoom.json
 * @param {Object} catalogs - the parsed files it refers to
 * @param {Object} catalogs.items - allItems.json, by name
 * @param {Object} catalogs.atmosphericBuffs
 * @param {Object} catalogs.restorationProjects - by id
 * @returns {string[]} One message per problem
 */
export function validateHeartRoom(heartRoom, { items, atmosphericBuffs, restorationProjects }) {
    const { layers, figures, objects, tints, masks, effects, cameras, projects } = heartRoom;
    const errors = [];
    const check = (isValid, message) => {
        if (!isValid) errors.push(`heartRoom.json: ${message}`);
    };

    SECTIONS.forEach((section) => check(heartRoom[section], `${section} is missing`));
    if (errors.length > 0) return errors;

    for (const [section, boxes] of Object.entries({ layers, figures, masks })) {
        for (const [name, box] of Object.entries(boxes)) {
            check(isInsideRoom(box), `${section}.${name} is not a box inside the room (0 to 100 percent)`);
        }
    }

    const buffIds = new Set(Object.values(atmosphericBuffs).map(({ id }) => id));
    const objectIds = new Set(objects.map(({ id }) => id));
    for (const id of objectIds) {
        check(objects.filter((object) => object.id === id).length === 1, `more than one object is called "${id}"`);
    }
    for (const { id, files, buff, item, needs, standIn } of objects) {
        // The scene waits for the picture named after the object.
        check(files.includes(id), `object "${id}" has no file of its own name`);
        for (const file of files) {
            check(Object.hasOwn(figures, file), `object "${id}" uses "${file}", which has no place in figures`);
        }
        check(!buff || buffIds.has(buff), `object "${id}" has unknown atmospheric buff "${buff}"`);
        check(!item || Object.hasOwn(items, item), `object "${id}" has unknown item "${item}"`);
        check(!needs || objectIds.has(needs), `object "${id}" needs unknown object "${needs}"`);
        check(!standIn || objectIds.has(standIn), `object "${id}" has unknown stand-in "${standIn}"`);
    }

    for (const [group, { always, pieces = [] }] of Object.entries(tints)) {
        check(Object.hasOwn(masks, always), `tint "${group}" uses "${always}", which has no place in masks`);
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
        check(Array.isArray(camera) && camera.length === 3 && camera.every(Number.isFinite),
            `camera "${name}" is not three numbers (x, y, zoom)`);
    }
    for (const [id, { camera }] of Object.entries(projects)) {
        check(Object.hasOwn(restorationProjects, id), `unknown restoration project "${id}"`);
        check(Object.hasOwn(cameras, camera), `project "${id}" has unknown camera "${camera}"`);
    }
    return errors;
}
