/**
 * placeRules: what may stand in a room's spots, what of it shows, and what the Heart places on its
 * first day. The Heart here is the real file, with and without its own places for the cat, the
 * gnome and the moth.
 */
import { allItems, atmosphericBuffs, displayPieces, hallOfWhispersRoom, heartRoom } from '../assets/js/character-sheet/data.js';
import { availableThings, firstPlaces, offeredSpots, pieceName, shownPlaces, spotForSelected, takeOwnPlaces, withPick } from '../assets/js/services/placeRules.js';
import { SEAL, testRoom } from './helpers/testRoom.js';

jest.mock('../assets/js/restoration/rooms.js', () => {
    const real = jest.requireActual('../assets/js/restoration/rooms.js');
    return { __esModule: true, ...real, roomOfProject: (id) => require('./helpers/testRoom.js').testRoomOf(id) ?? real.roomOfProject(id) };
});

const [CAT, GNOME, MOTH, RAVEN, PAINTING, CANDLE] = ['tome-bound-cat', 'garden-gnome', 'mystical-moth',
    'raven-familiar', 'gilded-painting', 'warding-candle'];
const [GRAMOPHONE, SUITCASE] = ['the-soundscape-spire', 'the-wanderers-path'];
const NOOKS = 'create-cozy-nooks';

const heartWithOwn = heartRoom;
const heart = { ...heartRoom, spots: heartRoom.spots.filter(({ object }) => !object) };
const FLOOR = ['floor-1', 'floor-2', 'floor-5', 'floor-3', 'floor-4'];

const nameOf = (id) => Object.values(allItems).find((item) => item.id === id).name;
const slot = (id, unlockedFrom) => ({ slotId: `slot-${id}`, itemName: id && nameOf(id), unlockedFrom });
/** What a save makes available; `equipped` as ids. */
const things = (room, { equipped = [], ...save } = {}, ...rest) =>
    availableThings(room, { equipped: equipped.map((id) => ({ name: nameOf(id) })), itemSlots: [], familiarSlots: [], activeBuffs: [], ...save }, ...rest);
const ids = (list) => list.map(({ id }) => id);

describe('what may stand where', () => {
    test("familiars in this room's slots and equipped ones go on the floor", () => {
        const list = things(heart, { equipped: [RAVEN], familiarSlots: [slot(CAT, 'polish-grand-chandelier')] });
        expect(list).toEqual([
            { id: CAT, name: 'Tome-Bound Cat', kind: 'floor', from: 'slot', hasPicture: true, spots: FLOOR },
            { id: RAVEN, name: 'Raven Familiar', kind: 'floor', from: 'equipped', hasPicture: true, spots: FLOOR }
        ]);
    });

    test("other items in this room's slots and equipped ones go on the wall", () => {
        const list = things(heart, { equipped: [CANDLE], itemSlots: [slot(PAINTING, 'repair-front-desk')] });
        expect(list.map(({ id, kind, from }) => [id, kind, from])).toEqual([[PAINTING, 'wall', 'slot'], [CANDLE, 'wall', 'equipped']]);
        expect(list[0].spots).toEqual(['wall-1', 'wall-2', 'wall-3', 'wall-4']);
    });

    test('a Garden Gnome in an item slot stands on the floor', () => {
        expect(things(heart, { itemSlots: [slot(GNOME, 'repair-front-desk')] })).toMatchObject([{ id: GNOME, kind: 'floor', from: 'slot' }]);
    });

    test("the Heart says that a thing is not in its own slot; one also in its own slot counts as that", () => {
        const from = (familiarSlots, room = heart) => things(room, { familiarSlots }, [heart, testRoom]).map((thing) => [thing.id, thing.from]);
        expect(from([slot(CAT, null), slot(RAVEN, 'polish-grand-chandelier')])).toEqual([[RAVEN, 'slot'], [CAT, 'other-slot']]);
        expect(from([slot(CAT, null), slot(CAT, 'polish-grand-chandelier')])).toEqual([[CAT, 'slot']]);
        expect(from([slot(RAVEN, SEAL)], testRoom)).toEqual([[RAVEN, 'slot']]);
    });

    test("a thing in another room's slot is not in this room's list", () => {
        const familiarSlots = [slot(CAT, 'polish-grand-chandelier')];
        expect(things(testRoom, { familiarSlots })).toEqual([]);
    });

    test("a familiar in the slot of an unbuilt room is in the Heart's list, and leaves it when that room is built", () => {
        const familiarSlots = [slot(RAVEN, SEAL)];
        expect(ids(things(heart, { familiarSlots }, [heart]))).toEqual([RAVEN]);
        expect(ids(things(heart, { familiarSlots }, [heart, testRoom]))).toEqual([]);
        expect(ids(things(testRoom, { familiarSlots }, [heart, testRoom]))).toEqual([RAVEN]);
    });

    test.each([['a project without a room', 'repair-reading-desks'], ['the series expedition', 'series-expedition'], ['nowhere', null]])(
        "a thing in a slot from %s is in the Heart's list only", (_name, from) => {
            const familiarSlots = [slot(CAT, from)];
            expect(ids(things(heart, { familiarSlots }))).toEqual([CAT]);
            expect(things(testRoom, { familiarSlots }, [heart, testRoom])).toEqual([]);
        });

    test("an equipped familiar is in every room's list", () => {
        expect(ids(things(heart, { equipped: [CAT] }))).toEqual([CAT]);
        expect(ids(things(testRoom, { equipped: [CAT] }))).toEqual([CAT]);
    });

    test('an atmosphere with a fixed place here is not in the list, nor one the room leaves out', () => {
        const activeBuffs = Object.values(atmosphericBuffs).map(({ id }) => id);
        expect(ids(things(heart, { activeBuffs }))).toEqual([GRAMOPHONE, SUITCASE]);
        expect(ids(things(testRoom, { activeBuffs }))).toEqual([GRAMOPHONE, SUITCASE]);
        const withGramophone = { ...heart, objects: [...heart.objects, { id: 'music', files: ['music'], buff: GRAMOPHONE }] };
        expect(ids(things(withGramophone, { activeBuffs }))).toEqual([SUITCASE]);
        // A fixed place counts also while its own rule hides it.
        expect(testRoom.objects.filter(({ buff }) => buff === 'the-candlight-study').every(({ shows }) => shows)).toBe(true);
    });

    test('an active gramophone or suitcase without a pick is in the list and not in the picture', () => {
        const list = things(heart, { activeBuffs: [GRAMOPHONE, SUITCASE] });
        expect(list.map(({ id, name, kind, from }) => [id, name, kind, from])).toEqual([
            [GRAMOPHONE, 'The Soundscape Spire', 'floor', 'atmosphere'], [SUITCASE, "The Wanderer's Path", 'floor', 'atmosphere']
        ]);
        expect(shownPlaces(heart, {}, list)).toEqual({});
    });

    test('things without a drawing come last and never show', () => {
        const undrawn = (isFamiliar) => Object.values(allItems)
            .find(({ id, type }) => (type === 'Familiar') === isFamiliar && !displayPieces.pieces[id]).id;
        const [familiar, item] = [undrawn(true), undrawn(false)];
        const list = things(heart, { equipped: [familiar, CAT, item] });
        expect(list.map(({ id, hasPicture }) => [id, hasPicture])).toEqual([[CAT, true], [familiar, false], [item, false]]);
        expect(shownPlaces(heart, { 'floor-1': familiar, 'wall-1': item }, list)).toEqual({});
        expect(withPick(heart, {}, 'floor-1', familiar)).toEqual({});
    });

    test('empty slots, unknown names and a thing listed twice do no harm', () => {
        const list = availableThings(heart, {
            equipped: [{ name: 'Tome-Bound Cat' }, { name: 'constructor' }, null, {}],
            itemSlots: [slot(null, NOOKS), null], familiarSlots: [slot(CAT, NOOKS)], activeBuffs: ['the-cold-hearth']
        });
        expect(list.map(({ id, from }) => [id, from])).toEqual([[CAT, 'slot']]);
        expect(availableThings(heart, {})).toEqual([]);
    });
});

describe('what shows', () => {
    const list = things(heart, { equipped: [CAT, RAVEN, PAINTING] });

    test('available picks show, in the order of the spots', () => {
        const shown = shownPlaces(heart, { 'wall-2': PAINTING, 'floor-3': CAT, 'floor-1': RAVEN }, list);
        expect(Object.entries(shown)).toEqual([['floor-1', RAVEN], ['floor-3', CAT], ['wall-2', PAINTING]]);
    });

    test('the same piece picked twice shows once', () => {
        expect(shownPlaces(heart, { 'floor-4': CAT, 'floor-2': CAT }, list)).toEqual({ 'floor-2': CAT });
    });

    test('an unavailable pick shows nothing, nothing moves into its place, and it is kept', () => {
        const picks = { 'floor-1': CAT, 'floor-2': RAVEN };
        const before = { ...picks };
        expect(shownPlaces(heart, picks, things(heart, { equipped: [RAVEN] }))).toEqual({ 'floor-2': RAVEN });
        expect(picks).toEqual(before);
        expect(shownPlaces(heart, picks, list)).toEqual(before); // available again
    });

    test('a piece of the wrong kind, an unknown spot or no picks at all show nothing', () => {
        expect(shownPlaces(heart, { 'wall-1': CAT, 'floor-1': PAINTING, 'floor-9': RAVEN }, list)).toEqual({});
        expect(shownPlaces(heart, null, list)).toEqual({});
    });
});

describe('withPick', () => {
    test('puts a thing in a spot, and moves it from where it stood', () => {
        const picks = { 'floor-1': CAT, 'floor-2': RAVEN };
        expect(withPick(heart, picks, 'floor-3', CAT)).toEqual({ 'floor-2': RAVEN, 'floor-3': CAT });
        expect(withPick(heart, picks, 'floor-2', CAT)).toEqual({ 'floor-2': CAT });
        expect(picks).toEqual({ 'floor-1': CAT, 'floor-2': RAVEN });
        // Also from a spot only a newer version knows; that version's other picks stay.
        expect(withPick(heart, { 'floor-9': CAT, 'floor-8': MOTH }, 'floor-1', CAT)).toEqual({ 'floor-8': MOTH, 'floor-1': CAT });
    });

    test('null empties the spot', () => {
        expect(withPick(heart, { 'floor-1': CAT, 'floor-2': RAVEN }, 'floor-1', null)).toEqual({ 'floor-2': RAVEN });
        expect(withPick(heart, {}, 'floor-1', null)).toEqual({});
    });

    test.each([
        ['a familiar on the wall', 'wall-1', CAT], ['an item on the floor', 'floor-1', PAINTING],
        ['an unknown spot', 'floor-9', CAT], ['an unknown thing', 'floor-1', 'garden-troll'],
        ['a name every object has', 'floor-1', 'constructor']
    ])('refuses %s: the very same picks come back', (_name, spotId, pieceId) => {
        const picks = { 'floor-2': RAVEN };
        expect(withPick(heart, picks, spotId, pieceId)).toBe(picks);
    });
});

describe("a room's own places", () => {
    const OWN = 'own-raven';
    const raven = (repairedIds) => things(testRoom, { equipped: [RAVEN, CAT], repairedIds });

    test('its list holds only its own things; the others keep the floor', () => {
        const [first, second] = raven([SEAL]);
        expect(first).toMatchObject({ id: RAVEN, spots: ['floor-1', 'floor-2', 'floor-3', 'floor-4', OWN] });
        expect(second.spots).not.toContain(OWN);
        expect(withPick(testRoom, {}, OWN, CAT)).toEqual({});
        expect(shownPlaces(testRoom, { [OWN]: CAT }, raven([SEAL]))).toEqual({});
    });

    test("while its object's rule is not met it is not offered and shows nothing, and the pick is kept", () => {
        const picks = { [OWN]: RAVEN };
        expect(raven([])[0].spots).not.toContain(OWN);
        expect(ids(offeredSpots(testRoom, {}))).not.toContain(OWN);
        expect(shownPlaces(testRoom, picks, raven([]))).toEqual({});
        expect(ids(offeredSpots(testRoom, { repairedIds: [SEAL] }))).toContain(OWN);
        expect(shownPlaces(testRoom, picks, raven([SEAL]))).toEqual(picks);
    });

    test('a thing stands in its own place or on the floor, never both', () => {
        expect(withPick(testRoom, { 'floor-1': RAVEN }, OWN, RAVEN)).toEqual({ [OWN]: RAVEN });
        expect(withPick(testRoom, { [OWN]: RAVEN }, 'floor-2', RAVEN)).toEqual({ 'floor-2': RAVEN });
        expect(Object.values(shownPlaces(testRoom, { [OWN]: RAVEN, 'floor-2': RAVEN }, raven([SEAL])))).toEqual([RAVEN]);
    });
});

describe('an own place that a repair opens', () => {
    const played = (room, picks, save, before, after) =>
        takeOwnPlaces(room, picks, things(room, { ...save, repairedIds: after }), { before, after });

    test('takes its thing from a floor spot, or from nowhere, and leaves the others', () => {
        const save = { equipped: [CAT, GNOME] };
        expect(played(heartWithOwn, { 'floor-1': CAT, 'floor-3': GNOME }, save, [], [NOOKS])).toEqual({ 'own-cat': CAT, 'floor-3': GNOME });
        expect(played(heartWithOwn, {}, save, [], [NOOKS])).toEqual({ 'own-cat': CAT });
        expect(played(testRoom, { 'floor-2': RAVEN }, { equipped: [RAVEN] }, [], [SEAL])).toEqual({ 'own-raven': RAVEN });
    });

    test('changes nothing without the thing, by another repair, or when it was open before', () => {
        const picks = { 'floor-1': CAT };
        expect(played(heartWithOwn, picks, {}, [], [NOOKS])).toBe(picks);
        expect(played(heartWithOwn, picks, { equipped: [CAT] }, [], ['repair-front-desk'])).toBe(picks);
        expect(played(heartWithOwn, picks, { equipped: [CAT] }, [NOOKS], [NOOKS, 'repair-front-desk'])).toBe(picks);
        const there = { 'own-cat': CAT };
        expect(played(heartWithOwn, there, { equipped: [CAT] }, [], [NOOKS])).toBe(there);
    });
});

describe('an atmosphere that is selected', () => {
    const buffs = { activeBuffs: [GRAMOPHONE, SUITCASE] };
    const spotFor = (room, picks, id, save = buffs) => spotForSelected(room, picks, things(room, save), id);

    test("takes the first free floor spot, in the order of the room's spots", () => {
        expect(spotFor(heart, {}, GRAMOPHONE)).toBe('floor-1');
        expect(spotFor(heart, { 'floor-1': CAT, 'wall-1': PAINTING }, GRAMOPHONE)).toBe('floor-2');
    });

    test("leaves a room's display place alone, also when nothing else is free", () => {
        const spots = hallOfWhispersRoom.spots.filter(({ kind }) => kind === 'floor').map(({ id }) => id);
        expect(spots[0]).toBe('altar');
        expect(spotFor(hallOfWhispersRoom, {}, GRAMOPHONE)).toBe('floor-1');
        const full = Object.fromEntries(spots.filter((id) => id !== 'altar').map((id) => [id, RAVEN]));
        expect(spotFor(hallOfWhispersRoom, full, GRAMOPHONE)).toBeNull();
        expect(spotFor(hallOfWhispersRoom, { altar: GRAMOPHONE }, GRAMOPHONE)).toBeUndefined();
    });

    test('needs none when it has one', () => {
        expect(spotFor(heart, { 'floor-4': GRAMOPHONE }, GRAMOPHONE)).toBeUndefined();
    });

    test('never takes the spot of a thing that is not there now, or that this version does not know', () => {
        expect(spotFor(heart, { 'floor-1': RAVEN, 'floor-2': 'paper-owl' }, GRAMOPHONE)).toBe('floor-5');
    });

    test('has none without a free spot, and needs none when not active or with a fixed place here', () => {
        expect(spotFor(heart, Object.fromEntries(FLOOR.map((id) => [id, RAVEN])), GRAMOPHONE)).toBeNull();
        expect(spotFor(heart, {}, GRAMOPHONE, {})).toBeUndefined();
        expect(spotFor(heart, {}, 'the-excavation', { activeBuffs: ['the-excavation'] })).toBeUndefined();
    });

    test('needs none without a drawing', () => {
        const undrawn = things(heart, buffs).map((thing) => ({ ...thing, hasPicture: false }));
        expect(spotForSelected(heart, {}, undrawn, GRAMOPHONE)).toBeUndefined();
    });
});

test('a pick has a name whether or not the player has the thing; one this version lacks has none', () => {
    expect([CAT, GRAMOPHONE].map(pieceName)).toEqual(['Tome-Bound Cat', 'The Soundscape Spire']);
    expect(['paper-owl', 'constructor', undefined, null].map(pieceName)).toEqual([null, null, null, null]);
});

describe('the first day', () => {
    const ALL = { equipped: [CAT, GNOME, MOTH, PAINTING], activeBuffs: [GRAMOPHONE, SUITCASE], repairedIds: [NOOKS] };
    const first = (room, save) => firstPlaces(room, things(room, save));

    test.each([
        ['cat', { equipped: [CAT] }, { 'floor-1': CAT }],
        ['gnome', { equipped: [GNOME] }, { 'floor-3': GNOME }],
        ['moth', { equipped: [MOTH] }, { 'floor-1': MOTH }],
        ['moth, when the cat has its place', { equipped: [CAT, MOTH] }, { 'floor-1': CAT, 'floor-4': MOTH }],
        ['gramophone', { activeBuffs: [GRAMOPHONE] }, { 'floor-2': GRAMOPHONE }],
        ['suitcase', { activeBuffs: [SUITCASE] }, { 'floor-4': SUITCASE }],
        ['suitcase, when the moth has its place', { equipped: [CAT, MOTH], activeBuffs: [SUITCASE] }, { 'floor-1': CAT, 'floor-3': SUITCASE, 'floor-4': MOTH }],
        ['painting', { equipped: [PAINTING] }, { 'wall-1': PAINTING }],
        ['nothing', {}, {}],
        ['things the old picture never had', { equipped: [RAVEN, CANDLE] }, {}]
    ])('without own places: %s', (_name, save, expected) => {
        expect(first(heart, save)).toEqual(expected);
    });

    test('without own places, all six at once: the suitcase stays out', () => {
        expect(first(heart, ALL)).toEqual({
            'floor-1': CAT, 'floor-2': GRAMOPHONE, 'floor-3': GNOME, 'floor-4': MOTH, 'wall-1': PAINTING
        });
    });

    test('with own places, all six fit', () => {
        expect(first(heartWithOwn, ALL)).toEqual({
            'own-cat': CAT, 'own-gnome': GNOME, 'own-moth': MOTH, 'floor-2': GRAMOPHONE, 'floor-4': SUITCASE, 'wall-1': PAINTING
        });
    });

    test('before the nooks there is no blanket: the cat takes the floor, the others keep their places', () => {
        expect(first(heartWithOwn, { ...ALL, repairedIds: [] })).toEqual({
            'floor-1': CAT, 'own-gnome': GNOME, 'own-moth': MOTH, 'floor-2': GRAMOPHONE, 'floor-4': SUITCASE, 'wall-1': PAINTING
        });
    });

    test('every other room starts empty', () => {
        expect(first(testRoom, ALL)).toEqual({});
    });

    test('what is placed is what shows', () => {
        for (const room of [heart, heartWithOwn]) {
            const list = things(room, ALL);
            expect(shownPlaces(room, firstPlaces(room, list), list)).toEqual(firstPlaces(room, list));
        }
    });
});

test('data without pieces, items or rooms does not stop the page', () => {
    jest.isolateModules(() => {
        jest.doMock('../assets/js/character-sheet/data.js', () => ({}));
        const rules = require('../assets/js/services/placeRules.js');
        expect(rules.availableThings(heart, { equipped: [{ name: 'Tome-Bound Cat' }], activeBuffs: [GRAMOPHONE] })).toEqual([]);
        expect(rules.withPick(null, {}, 'floor-1', CAT)).toEqual({});
        expect(rules.pieceName(CAT)).toBeNull();
    });
    jest.dontMock('../assets/js/character-sheet/data.js');
});
