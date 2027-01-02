/**
 * placeRules - the pure rules of what stands in a room's spots: what may, what shows of the
 * player's picks, and what the Heart places on its first day. The picks are in the save, one set
 * per room, and are written only by three methods of StateAdapter: setPlaced(), placeOnce(), and
 * markRepairsShown() for what a repair moves to its own place.
 *
 * A piece is a drawing, listed in displayPieces.json under the id of its item or atmosphere. Its
 * `size`, `foot` and `effect` are in a room's px; `effect` is measured from the foot.
 *
 * An own place is a spot for one thing, with `only` and `object`: it draws the room's own object
 * instead of the piece, and waits for that object's `shows`.
 */

import { allItems, atmosphericBuffsById, displayPieces } from '../character-sheet/data.js';
import { builtRooms, HEART, roomOfProject } from '../restoration/rooms.js';
import { holds, repairsOf } from '../restoration/showRule.js';

/**
 * @typedef {Object} Thing
 * @property {string} id - The piece's id, also when it has no drawing yet
 * @property {string} name
 * @property {'floor'|'wall'} kind - What a thing is decides, not its slot: familiars stand on the floor
 * @property {'slot'|'other-slot'|'equipped'|'atmosphere'} from - 'other-slot': one that is not this
 *   room's, which only the Heart lists
 * @property {boolean} hasPicture - Without one it cannot be placed
 * @property {string[]} spots - Ids of the spots whose list holds it
 */

/** An entry of a data object, but never something every object has, like `constructor`. */
const entry = (object, key) => (object && Object.hasOwn(object, key) ? object[key] : undefined);
const pieceOf = (id) => entry(displayPieces?.pieces, id);

/**
 * What a pick in the save is called, whether or not the player has it now.
 * @param {string} [id] - A piece's
 * @returns {string|null} null for one this version does not know
 */
export function pieceName(id) {
    const piece = pieceOf(id);
    return piece?.item ?? atmosphericBuffsById?.get(piece?.buff)?.name ?? null;
}

const mayStand = ({ kind, only }, thing) => kind === thing.kind && (!only || only.includes(thing.id));

/**
 * The room's spots without the own places whose object may not show yet.
 * @param {Object} room
 * @param {{ repairedIds?: string[], choices?: Object<string, string> }} save - As for visibleLayers
 * @returns {Object[]} From room.spots
 */
export function offeredSpots(room, { repairedIds = [], choices = {} } = {}) {
    const repaired = repairsOf(room, repairedIds);
    return room.spots.filter(({ object }) =>
        !object || holds(room.objects.find(({ id }) => id === object)?.shows, repaired, choices));
}

/**
 * What the player can place in a room. The Heart also takes what is in the slot of a project
 * without a room, or of a room that is not built.
 * @param {Object} room
 * @param {Object} save
 * @param {Array<{ name: string }>} [save.equipped]
 * @param {Array<{ itemName: string|null, unlockedFrom: string|null }>} [save.itemSlots]
 * @param {Array<{ itemName: string|null, unlockedFrom: string|null }>} [save.familiarSlots]
 * @param {string[]} [save.activeBuffs] - Ids of this month's active atmospheres
 * @param {string[]} [save.repairedIds] - StateAdapter.getRepairsInRoom(); opens own places
 * @param {Object<string, string>} [save.choices] - As for visibleLayers
 * @param {Object[]} [built] - The rooms that are built
 * @returns {Thing[]} Each once, drawn ones first
 */
export function availableThings(room, {
    equipped = [], itemSlots = [], familiarSlots = [], activeBuffs = [], repairedIds, choices
}, built = builtRooms()) {
    const slots = [...familiarSlots, ...itemSlots];
    const isOfThisRoom = (slot) => roomOfProject(slot?.unlockedFrom) === room.key;
    const isOfNoRoom = (slot) => !built.some(({ key }) => key === roomOfProject(slot?.unlockedFrom));
    const itemNamed = (from) => (name) => {
        const item = entry(allItems, name);
        return item && { id: item.id, name: item.name, kind: item.type === 'Familiar' ? 'floor' : 'wall', from };
    };
    const hasNoPlace = (id) => !room.without.includes(id) && !room.objects.some(({ buff }) => buff === id);
    const atmosphere = (id) => {
        const buff = atmosphericBuffsById?.get(id);
        return buff && { id, name: buff.name, kind: 'floor', from: 'atmosphere' };
    };

    const found = [
        ...slots.filter(isOfThisRoom).map((slot) => slot?.itemName).map(itemNamed('slot')),
        ...(room.key === HEART ? slots.filter((slot) => !isOfThisRoom(slot) && isOfNoRoom(slot)) : [])
            .map((slot) => slot?.itemName).map(itemNamed('other-slot')),
        ...equipped.map((item) => item?.name).map(itemNamed('equipped')),
        ...activeBuffs.filter(hasNoPlace).map(atmosphere)
    ].filter(Boolean);
    const spots = offeredSpots(room, { repairedIds, choices });
    const things = found
        .filter(({ id }, index) => found.findIndex((other) => other.id === id) === index)
        .map((thing) => ({
            ...thing,
            hasPicture: Boolean(pieceOf(thing.id)),
            spots: spots.filter((spot) => mayStand(spot, thing)).map(({ id }) => id)
        }));
    return [...things.filter(({ hasPicture }) => hasPicture), ...things.filter(({ hasPicture }) => !hasPicture)];
}

/**
 * The picks that show now. A pick whose thing is not available leaves its spot empty.
 * @param {Object} room
 * @param {Object<string, string>|null} picks - Spot id → piece id
 * @param {Thing[]} things - From availableThings
 * @returns {Object<string, string>} Each piece once, in the order of the room's spots
 */
export function shownPlaces(room, picks, things) {
    const shown = {};
    for (const { id: spotId } of room.spots) {
        const thing = things.find(({ id }) => id === entry(picks, spotId));
        const canShow = thing?.hasPicture && thing.spots.includes(spotId);
        if (canShow && !Object.values(shown).includes(thing.id)) shown[spotId] = thing.id;
    }
    return shown;
}

/**
 * @param {Object|null} room - null when it is not built
 * @param {Object<string, string>} picks - Never changed. Those in spots this version lacks stay
 * @param {string} spotId
 * @param {string|null} pieceId - null empties the spot
 * @returns {Object<string, string>} New picks with the thing moved there, or `picks` itself when
 *   there is no such spot, or the thing has no drawing or may not stand in it
 */
export function withPick(room, picks, spotId, pieceId) {
    const spot = room?.spots.find(({ id }) => id === spotId);
    if (!spot) return picks;
    if (pieceId === null) return Object.fromEntries(Object.entries(picks).filter(([id]) => id !== spotId));
    const piece = pieceOf(pieceId);
    if (!piece || !mayStand(spot, { id: pieceId, kind: piece.kind })) return picks;
    const others = Object.entries(picks).filter(([id, standing]) => id === spotId || standing !== pieceId);
    return { ...Object.fromEntries(others), [spotId]: pieceId };
}

/**
 * Where the thing of a selected atmosphere goes when it has no spot yet: the first free floor spot,
 * in the order of the room's spots. A spot marked `display` is left for what the player puts there
 * themselves, and the spot of a thing that does not show now is not free.
 * @param {Object} room
 * @param {Object<string, string>} picks
 * @param {Thing[]} things - From availableThings
 * @param {string} id - The atmosphere's
 * @returns {string|null|undefined} The spot's id; null when none is free; undefined when it needs
 *   none: it has a spot, or it is not placed in this room (a fixed place, or no drawing)
 */
export function spotForSelected(room, picks, things, id) {
    const thing = things.find((other) => other.id === id && other.hasPicture);
    if (!thing || room.spots.some((spot) => entry(picks, spot.id) === id)) return undefined;
    return room.spots.find((spot) =>
        thing.spots.includes(spot.id) && !spot.display && !entry(picks, spot.id))?.id ?? null;
}

/**
 * The picks after repairs have played: an own place that they open takes its thing, from a floor
 * spot or from nowhere, so that the thing in its place is part of what the repair shows. Nothing
 * moves for a thing that is not available, or an own place that was open already.
 * @param {Object} room
 * @param {Object<string, string>} picks - Never changed
 * @param {Thing[]} things - From availableThings, with the repairs of `after`
 * @param {{ before: string[], after: string[], choices?: Object<string, string> }} repairs - Those in the room
 * @returns {Object<string, string>} New picks, or `picks` itself when nothing moves
 */
export function takeOwnPlaces(room, picks, things, { before, after, choices }) {
    const wereOpen = offeredSpots(room, { repairedIds: before, choices });
    return offeredSpots(room, { repairedIds: after, choices })
        .filter((spot) => spot.object && !wereOpen.includes(spot) && !entry(picks, spot.id))
        .reduce((now, { id: spotId }) => {
            const thing = things.find(({ hasPicture, spots }) => hasPicture && spots.includes(spotId));
            return thing ? withPick(room, now, spotId, thing.id) : now;
        }, picks);
}

/** What the Heart's picture showed before things could be placed, with the spots each may take. */
const FIRST_DAY = [
    ['tome-bound-cat', ['own-cat', 'floor-1', 'floor-3']],
    ['garden-gnome', ['own-gnome', 'floor-3', 'floor-4']],
    ['mystical-moth', ['own-moth', 'floor-1', 'floor-4', 'floor-3']],
    ['the-soundscape-spire', ['floor-2']],
    ['the-wanderers-path', ['floor-4', 'floor-3']],
    ['gilded-painting', ['wall-1']]
];

/**
 * The picks a room starts with: each thing in the first free spot of its list that is offered.
 * @param {Object} room
 * @param {Thing[]} things - From availableThings
 * @returns {Object<string, string>} {} for every room but the Heart
 */
export function firstPlaces(room, things) {
    const picks = {};
    if (room.key !== HEART) return picks;
    for (const [pieceId, wanted] of FIRST_DAY) {
        const thing = things.find(({ id, hasPicture }) => id === pieceId && hasPicture);
        const spotId = wanted.find((id) => thing?.spots.includes(id) && !picks[id]);
        if (spotId) picks[spotId] = pieceId;
    }
    return picks;
}
