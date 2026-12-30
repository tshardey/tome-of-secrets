/**
 * decorConfig and decorRules: what can be bought, what is unlocked and which colors show.
 */
import { DECOR_GROUPS, DEFAULT_SKIN_TONE, ORIGINAL, SKIN_TONES } from '../assets/js/config/decorConfig.js';
import { findItem, groupsOf, isGroupUnlocked, lookOf, repairsInRoom } from '../assets/js/services/decorRules.js';
import { restorationProjects } from '../assets/js/character-sheet/data.js';
import { getRoom } from '../assets/js/restoration/rooms.js';

const NOOK = 'create-cozy-nooks';
const WITHOUT_NOOK = ['restore-grand-entrance', 'repair-front-desk', 'restore-main-catalog', 'polish-grand-chandelier'];
const ALL = [...WITHOUT_NOOK, NOOK];
const items = DECOR_GROUPS.flatMap((group) => group.items);
const HEARTS = DECOR_GROUPS.filter(({ room }) => room === 'heart');
const HEX = /^#[0-9a-f]{6}$/;

const PLAIN = { walls: ORIGINAL, rug: ORIGINAL, booth: ORIGINAL };
const NOTHING = { walls: null, rug: null, booth: null };
/** The color of each group's look; null is the original. */
const look = (options) => {
    const shown = lookOf('heart', { inUse: PLAIN, ownedIds: [], preview: null, repairedIds: ALL, ...options });
    return Object.fromEntries(Object.entries(shown).map(([group, item]) => [group, item && item.tint]));
};

describe('the shop', () => {
    test("the Heart's eight items cost 410, and every id in the shop is unique", () => {
        const hearts = HEARTS.flatMap((group) => group.items);
        expect(hearts).toHaveLength(8);
        expect(hearts.reduce((sum, { price }) => sum + price, 0)).toBe(410);
        const ids = [...DECOR_GROUPS, ...items].map(({ id }) => id).concat(ORIGINAL);
        expect(new Set(ids).size).toBe(ids.length);
    });

    test('wallpaper costs 60, rugs 40 and leather 50', () => {
        expect(HEARTS.map(({ id, items: list }) => [id, list.map(({ price }) => price)]))
            .toEqual([['walls', [60, 60, 60]], ['rug', [40, 40]], ['booth', [50, 50, 50]]]);
    });

    test('every color is a full hex color', () => {
        for (const { swaps, original, items: list } of DECOR_GROUPS) {
            expect(original.swatch).toMatch(HEX);
            for (const { swatch, tint, stone } of list) {
                expect(swatch).toMatch(HEX);
                // A group that swaps pictures lays no color.
                if (!swaps) (stone ? [stone.dodge, stone.multiply] : [tint]).forEach((color) => expect(color).toMatch(HEX));
            }
        }
        SKIN_TONES.forEach(([, , swatch]) => expect(swatch).toMatch(HEX));
    });

    test('six skin tones, darkest first, and the default is one of them', () => {
        expect(SKIN_TONES.map(([, name]) => name)).toEqual(['Deep', 'Umber', 'Brown', 'Tan', 'Honey', 'Fair']);
        expect(SKIN_TONES.map(([id]) => id)).toContain(DEFAULT_SKIN_TONE);
        expect(DEFAULT_SKIN_TONE).toBe('brown');
    });

    test('findItem gives the item and its group, and null for anything not for sale', () => {
        expect(findItem('rug-emerald'))
            .toEqual({ group: 'rug', id: 'rug-emerald', name: 'Emerald', price: 40, swatch: '#1f5a40', tint: '#40705a' });
        for (const id of [ORIGINAL, 'rug-gold', 'rug', '', undefined, null]) expect(findItem(id)).toBeNull();
    });
});

describe('what the Decorate screen reads of a group', () => {
    test('its camera is one of its room, and the leather is seen from the nook', () => {
        DECOR_GROUPS.forEach(({ room, camera = 'room' }) => expect(getRoom(room).cameras).toHaveProperty(camera));
        expect(HEARTS.filter(({ camera }) => camera).map(({ id, camera }) => [id, camera])).toEqual([['booth', 'nook']]);
    });

    test('one that has to be opened says how, with the right number', () => {
        DECOR_GROUPS.filter(({ needs }) => needs).forEach(({ needs, lockedText }) => {
            expect(lockedText).toEqual(expect.any(String));
            if (!needs.repairs) return;
            expect(lockedText).toContain(`Finish ${needs.repairs} repairs `);
            expect(lockedText).toContain('{have}');
        });
    });
});

describe('unlocking', () => {
    test('a repair counts when it is both finished and shown, in the order finished', () => {
        const [doors, desk, catalog] = WITHOUT_NOOK;
        expect(repairsInRoom([desk, doors, NOOK], [doors, catalog, desk])).toEqual([desk, doors]);
        expect(repairsInRoom([], ALL)).toEqual([]);
        expect(repairsInRoom(ALL, [])).toEqual([]);
    });

    test.each([['walls', 2, false], ['walls', 3, true], ['walls', 5, true], ['rug', 1, false], ['rug', 2, true]])(
        '%s at %i repairs: %s',
        (group, count, unlocked) => expect(isGroupUnlocked(group, ALL.slice(0, count))).toBe(unlocked)
    );

    test('leather needs the nook, however many others are done', () => {
        expect(isGroupUnlocked('booth', WITHOUT_NOOK)).toBe(false);
        expect(isGroupUnlocked('booth', [NOOK])).toBe(true);
    });

    test('a repair counts once, and projects of other wings or unknown ones do not count', () => {
        expect(isGroupUnlocked('rug', [NOOK, NOOK])).toBe(false);
        const elsewhere = Object.values(restorationProjects).filter(({ id }) => !ALL.includes(id)).map(({ id }) => id);
        expect(elsewhere.length).toBeGreaterThan(3);
        expect(isGroupUnlocked('walls', [...elsewhere, 'no-such-project'])).toBe(false);
    });

    test('groupsOf gives the groups of one built room', () => {
        expect(groupsOf('heart')).toEqual(HEARTS);
        DECOR_GROUPS.forEach((group) => expect(groupsOf(getRoom(group.room).key)).toContain(group));
        expect(groupsOf('99')).toEqual([]);
        expect(groupsOf(undefined)).toEqual([]);
    });

    test('an unknown group and no repairs are locked', () => {
        expect(isGroupUnlocked('ceiling', ALL)).toBe(false);
        expect(isGroupUnlocked('rug', undefined)).toBe(false);
    });
});

describe('lookOf', () => {
    const IN_USE = { walls: 'walls-plum', rug: 'rug-emerald', booth: 'booth-navy' };
    const OWNED = Object.values(IN_USE);

    test('owned items in use show their tint; the original look is null', () => {
        expect(look({ inUse: IN_USE, ownedIds: OWNED })).toEqual({ walls: '#67506f', rug: '#40705a', booth: '#465a80' });
        expect(look({ ownedIds: OWNED })).toEqual(NOTHING);
    });

    test('a look is the whole item, as findItem gives it', () => {
        expect(lookOf('heart', { inUse: IN_USE, ownedIds: OWNED, preview: null, repairedIds: ALL }).rug).toEqual(findItem('rug-emerald'));
    });

    test('a preview wins, owned or not, and only in its own group', () => {
        const preview = { group: 'walls', itemId: 'walls-burgundy' };
        expect(look({ inUse: IN_USE, ownedIds: OWNED, preview })).toEqual({ walls: '#7d4a50', rug: '#40705a', booth: '#465a80' });
    });

    test('trying the original shows it over the item in use', () => {
        expect(look({ inUse: IN_USE, ownedIds: OWNED, preview: { group: 'walls', itemId: ORIGINAL } }).walls).toBeNull();
    });

    test.each([
        ['an unowned item in use', { inUse: IN_USE, ownedIds: [] }],
        ['an unknown item in use, even if owned', { inUse: { ...PLAIN, walls: 'walls-gold' }, ownedIds: ['walls-gold'] }],
        ['an item from another group', { inUse: { ...PLAIN, walls: 'rug-emerald' }, ownedIds: ['rug-emerald'] }],
        ['locked groups', { inUse: IN_USE, ownedIds: OWNED, repairedIds: [WITHOUT_NOOK[0]] }],
        ['a preview in a locked group', { preview: { group: 'booth', itemId: 'booth-navy' }, repairedIds: WITHOUT_NOOK }],
        ['a preview of an unknown item', { preview: { group: 'walls', itemId: 'walls-gold' } }],
        ['a preview of an item from another group', { preview: { group: 'walls', itemId: 'rug-emerald' } }]
    ])('%s: the original', (_name, options) => expect(look(options)).toEqual(NOTHING));
});
