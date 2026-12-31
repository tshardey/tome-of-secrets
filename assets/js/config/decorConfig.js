/**
 * What the rooms of the library can be decorated with: names, prices in points, colors and unlock rules.
 * This is their only home. `swatch` is the color on the button, `tint` the one laid over the room.
 *
 * An item's id is stored in saves, as a purchase and as what is in use: never rename one.
 */

/**
 * `room`: the key of the room a group belongs to (restoration/rooms.js). `needs.repairs`: how many
 * of that room's repairs it must have shown. `needs.project`: the one repair it must have shown.
 * Without `needs` a group is always open. See isGroupUnlocked in decorRules.js. `lockedText` says what
 * a group with `needs` waits for; {have} becomes the number of that room's repairs shown so far.
 * `camera`: the room's camera while the group is being chosen; without one, the whole room.
 *
 * An item is laid over the room as its `tint`, or as its `stone: { dodge, multiply }` where the
 * room's data says so. A group with `swaps: true` lays no color: its items change which picture
 * shows, through `choice` in the room's data.
 */
export const DECOR_GROUPS = Object.freeze([
    {
        id: 'walls', room: 'heart', name: 'Wallpaper', needs: { repairs: 3 }, original: { name: 'Original green', swatch: '#2f5a45' },
        lockedText: 'Finish 3 repairs to clean the walls first. You have {have}.',
        items: [
            { id: 'walls-midnight-blue', name: 'Midnight blue', price: 60, swatch: '#25365f', tint: '#47597f' },
            { id: 'walls-burgundy', name: 'Burgundy', price: 60, swatch: '#5b222b', tint: '#7d4a50' },
            { id: 'walls-plum', name: 'Plum', price: 60, swatch: '#4a2d57', tint: '#67506f' }
        ]
    },
    {
        id: 'rug', room: 'heart', name: 'Rug', needs: { repairs: 2 }, original: { name: 'Persian red', swatch: '#8a2f33' },
        lockedText: 'Finish 2 repairs to clean the floor first. You have {have}.',
        items: [
            { id: 'rug-emerald', name: 'Emerald', price: 40, swatch: '#1f5a40', tint: '#40705a' },
            { id: 'rug-sapphire', name: 'Sapphire', price: 40, swatch: '#27457f', tint: '#465f91' }
        ]
    },
    {
        id: 'booth', room: 'heart', name: 'Booth leather', needs: { project: 'create-cozy-nooks' }, original: { name: 'Original', swatch: '#8a2f35' },
        lockedText: 'Restore the Cozy Reading Nooks to choose the leather.', camera: 'nook',
        items: [
            { id: 'booth-forest-green', name: 'Forest green', price: 50, swatch: '#28543c', tint: '#41684f' },
            { id: 'booth-navy', name: 'Navy', price: 50, swatch: '#2a3f6b', tint: '#465a80' },
            { id: 'booth-aubergine', name: 'Aubergine', price: 50, swatch: '#55305f', tint: '#694c72' }
        ]
    },
    {
        id: 'tome-walls', room: '4', name: 'Stone', original: { name: 'Painted stone', swatch: '#6b6258' },
        items: [
            { id: 'tome-walls-light-grey', name: 'Light grey', price: 60, swatch: '#867d74', stone: { dodge: '#413424', multiply: '#ffffff' } },
            { id: 'tome-walls-dark-grey', name: 'Dark grey', price: 60, swatch: '#4a4a4a', stone: { dodge: '#000000', multiply: '#bdbdbd' } },
            { id: 'tome-walls-red', name: 'Red', price: 60, swatch: '#7a3730', stone: { dodge: '#2f0000', multiply: '#ff8d7b' } },
            { id: 'tome-walls-wine', name: 'Wine', price: 60, swatch: '#4d3131', stone: { dodge: '#000000', multiply: '#c57d7d' } }
        ]
    },
    {
        id: 'tome-statue', room: '4', name: 'Statue', swaps: true, needs: { project: 'repair-cursed-tome' },
        original: { name: 'The hooded warden', swatch: '#4a4a4a' },
        lockedText: 'Repair furniture to choose the statue.', camera: 'chamber',
        items: [{ id: 'tome-statue-angel', name: 'The weeping angel', price: 80, swatch: '#8f8d86' }]
    },
    {
        id: 'tome-window', room: '4', name: 'Window', swaps: true, needs: { project: 'repair-cursed-tome' },
        original: { name: 'Leaded glass', swatch: '#9fb4c0' },
        lockedText: 'Repair furniture to choose the window.', camera: 'chamber',
        items: [{ id: 'tome-window-stained', name: 'Stained glass', price: 80, swatch: '#8e2b3a' }]
    },
    {
        id: 'whispers-walls', room: '1', name: 'Stone', original: { name: 'Painted stone', swatch: '#6b6864' },
        items: [
            { id: 'whispers-walls-light-grey', name: 'Light grey', price: 60, swatch: '#867d74', stone: { dodge: '#473a2b', multiply: '#ffffff' } },
            { id: 'whispers-walls-dark-grey', name: 'Dark grey', price: 60, swatch: '#4a4a4a', stone: { dodge: '#000000', multiply: '#c3c3c3' } },
            { id: 'whispers-walls-red', name: 'Red', price: 60, swatch: '#7a3730', stone: { dodge: '#350000', multiply: '#ff917f' } },
            { id: 'whispers-walls-wine', name: 'Wine', price: 60, swatch: '#4d3131', stone: { dodge: '#000000', multiply: '#cb8181' } }
        ]
    },
    {
        id: 'whispers-mirrors', room: '1', name: 'Mirrors', swaps: true, needs: { project: 'fuse-shattered-glass' },
        original: { name: 'Gilded arches', swatch: '#8a6a42' },
        lockedText: 'Fuse the glass to choose the mirrors.', camera: 'mirrors',
        items: [
            { id: 'whispers-mirrors-thorns', name: 'Iron thorns', price: 80, swatch: '#37343a' },
            { id: 'whispers-mirrors-moons', name: 'Silver moons', price: 80, swatch: '#a9b2ba' }
        ]
    },
    {
        id: 'whispers-benches', room: '1', name: 'Benches', swaps: true, needs: { project: 'repair-hall-of-whispers' },
        original: { name: 'Oak and red velvet', swatch: '#7a2628' },
        lockedText: 'Mend the furnishings to choose the benches.', camera: 'benches',
        items: [
            { id: 'whispers-benches-stone', name: 'Carved stone', price: 80, swatch: '#a39c90' },
            { id: 'whispers-benches-iron', name: 'Wrought iron', price: 80, swatch: '#2f2f34' }
        ]
    }
]);

/** The free look of every group. */
export const ORIGINAL = 'original';

/** [id, name, swatch], darkest first. Free. */
export const SKIN_TONES = Object.freeze([
    ['deep', 'Deep', '#4f3024'],
    ['umber', 'Umber', '#6f4530'],
    ['brown', 'Brown', '#8f5c3e'],
    ['tan', 'Tan', '#ad774f'],
    ['honey', 'Honey', '#c9946a'],
    ['fair', 'Fair', '#e6b996']
]);
export const DEFAULT_SKIN_TONE = 'brown';
