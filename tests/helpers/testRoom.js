/**
 * testRoom - a made-up second room that uses what the Heart does not: one theme, three steps in
 * any order, a layer only until a repair (`none`), bought pictures (`choice`), a layer over the
 * colors, a stone color, one display, an own place (for the raven, once SEAL is shown). Tests pass
 * it in as an object: it is never registered.
 *
 * Its key is one that no dungeon room can have, so it never meets a real room. Its projects are real
 * ones, because names and costs come from restorationProjects.json, where they belong to other rooms.
 * What asks for a project's room gets this one from TEST_CATALOG or from testRoomOf().
 */

import { ORIGINAL } from '../../assets/js/config/decorConfig.js';

export const [SWEEP, MEND, SEAL] = ['cleanse-darkened-halls', 'restore-protective-wards', 'seal-cursed-vault'];

export const testRoom = {
    key: 'test',
    section: 'test-room',
    name: 'The Test Chamber',
    themes: ['dark'],
    imageBase: 'assets/images/test-room/v1/',
    stack: ['ruined', 'shell', 'window', 'statue', 'vault', 'full', 'window-stained'],
    over: ['statue-raven', 'clutter', 'glow'],
    shows: {
        shell: { all: [SWEEP] },
        window: { all: [MEND] },
        statue: { all: [MEND], choice: ['test-statue', ORIGINAL] },
        vault: { all: [SEAL] },
        full: { atLeast: 3 },
        'window-stained': { all: [MEND], choice: ['test-window', 'test-window-stained'] },
        'statue-raven': { all: [MEND], choice: ['test-statue', 'test-statue-raven'] },
        clutter: { none: [SWEEP] },
        glow: { all: [MEND, SEAL] }
    },
    layers: {
        window: [40, 10, 20, 30],
        'window-stained': [42, 12, 16, 26],
        statue: [70, 20, 10, 30],
        'statue-raven': [69, 19, 12, 32],
        vault: [30, 30, 40, 30],
        clutter: [5, 60, 90, 35],
        glow: [10, 10, 80, 50]
    },
    figures: {
        reader: [44, 50, 8, 14],
        'reader-shadow': [43, 50, 10, 15],
        'skin-brown': [46, 51, 4, 6],
        'skin-tan': [46, 51, 4, 6],
        candle: [55, 60, 3, 5],
        'candle-floor': [60, 70, 3, 5],
        raven: [80, 60, 4, 6],
        'raven-shadow': [79, 60, 6, 7]
    },
    sameFile: { 'candle-floor': 'candle' }, // on the table, or on the floor until it is mended
    objects: [
        { id: 'wall-1', spot: true },
        { id: 'floor-2', spot: true },
        { id: 'reader', files: ['reader-shadow', 'reader'] },
        { id: 'skin-brown', files: ['skin-brown'], needs: 'reader', skin: 'brown' },
        { id: 'skin-tan', files: ['skin-tan'], needs: 'reader', skin: 'tan', standIn: 'skin-brown' },
        { id: 'candle', files: ['candle'], buff: 'the-candlight-study', shows: { all: [MEND] } },
        { id: 'candle-floor', picture: 'candle-floor', files: ['candle-floor'], buff: 'the-candlight-study', shows: { none: [MEND] } },
        { id: 'raven', files: ['raven-shadow', 'raven'], item: 'Raven Familiar', shows: { all: [SEAL] } },
        { id: 'floor-1', spot: true },
        { id: 'floor-3', spot: true },
        { id: 'floor-4', spot: true }
    ],
    tints: {
        'test-walls': { blend: 'stone', always: 'stone-walls', maskPrefix: 'stone-', pieces: ['window', 'vault'] }
    },
    masks: { 'stone-walls': [5, 5, 90, 60] },
    effects: { candle: { embers: [[350, 400, 20, 20]] } },
    glows: {},
    cameras: { room: [320, 320, 1], reading: [320, 400, 1.7], vault: [320, 260, 2.2] },
    readingCamera: 'reading',
    lights: null,
    without: ['head-in-the-clouds', 'the-herbalists-nook', 'the-excavation', 'the-cozy-hearth', 'the-soaking-in-nature'],
    spots: [
        { id: 'floor-1', kind: 'floor', name: 'Beside the chair', foot: [1264, 1518], scale: 1, flip: false, free: [208, 211] },
        { id: 'floor-2', kind: 'floor', name: 'Behind the tea table', foot: [684, 1454], scale: 1, flip: true, free: [170, 237] },
        { id: 'floor-3', kind: 'floor', name: 'Before the bookcase', foot: [1505, 1579], scale: 1, flip: false, free: [223, 253] },
        { id: 'floor-4', kind: 'floor', name: 'Before the rug', foot: [822, 1815], scale: 1, flip: false, free: [223, 229] },
        { id: 'wall-1', kind: 'wall', name: 'Above the door', foot: [366, 717], scale: 0.9, flip: false, free: [201, 297] },
        { id: 'own-raven', kind: 'floor', name: 'On the candle stand', foot: [1680, 1350], scale: 1, flip: false, free: [82, 123], only: ['raven-familiar'], object: 'raven' }
    ],
    palette: {
        accent: '#c98a7c', edge: '#b07468', panel: '#211f20', border: '#4a4a4a', text: '#d8d2c8',
        bright: '#efe7da', muted: '#aaa29a', back: '#10151d'
    },
    projects: {
        [SWEEP]: { camera: 'room', pin: [320, 520], outline: '100,500 540,500 540,600 100,600' },
        [MEND]: { camera: 'room', pin: [480, 200], outline: '440,120 520,120 520,330 440,330' },
        [SEAL]: { camera: 'vault', pin: [320, 220], outline: '200,200 440,200 440,380 200,380' }
    }
};

/**
 * The same room, wide: 2720 x 1530 px, so its view is 640 x 360 units. Boxes in percent fit any shape;
 * spots, cameras, effects, pins and outlines are its own. `wall-1` hangs on the right wall, mirrored and
 * smaller than its drawing. Two spots have a camera of their own.
 */
export const wideTestRoom = {
    ...testRoom,
    size: [2720, 1530],
    effects: { candle: { embers: [[365, 225, 12, 12]] } },
    cameras: { room: [320, 180, 1], reading: [320, 270, 2], vault: [320, 150, 2.2], left: [146, 225, 2.2], 'right-wall': [512, 112, 2.5] },
    spots: [
        { id: 'floor-1', kind: 'floor', name: 'Beside the chair', foot: [1360, 811], scale: 0.7, flip: false, free: [208, 211] },
        { id: 'floor-2', kind: 'floor', name: 'Behind the tea table', foot: [634, 950], scale: 0.7, flip: true, free: [170, 237], camera: 'left' },
        { id: 'floor-3', kind: 'floor', name: 'Before the bookcase', foot: [2070, 950], scale: 0.7, flip: false, free: [223, 253] },
        { id: 'floor-4', kind: 'floor', name: 'Before the rug', foot: [2376, 1500], scale: 1, flip: false, free: [223, 229] },
        { id: 'wall-1', kind: 'wall', name: 'Above the door', foot: [2516, 535], scale: 0.75, flip: true, free: [185, 260], camera: 'right-wall' },
        { id: 'own-raven', kind: 'floor', name: 'On the candle stand', foot: [2230, 1010], scale: 1, flip: false, free: [82, 123], only: ['raven-familiar'], object: 'raven' }
    ],
    projects: {
        [SWEEP]: { camera: 'room', pin: [90, 285], outline: '100,250 540,250 540,340 100,340' },
        [MEND]: { camera: 'room', pin: [480, 100], outline: '440,60 520,60 520,190 440,190' },
        [SEAL]: { camera: 'vault', pin: [320, 90], outline: '200,100 440,100 440,220 200,220' }
    }
};

/** The room's groups, shaped like those in decorConfig.js. */
export const TEST_GROUPS = [
    {
        id: 'test-walls', room: testRoom.key, name: 'Stone', original: { name: 'Painted stone', swatch: '#6b6258' },
        items: [{ id: 'test-walls-red', name: 'Red', price: 60, swatch: '#7a3730', stone: { dodge: '#0a0000', multiply: '#ff7364' } }]
    },
    {
        id: 'test-statue', room: testRoom.key, name: 'Statue', swaps: true, camera: 'vault', needs: { project: SEAL },
        lockedText: 'Seal the vault to choose the statue.', original: { name: 'The warden', swatch: '#4a4a4a' },
        items: [{ id: 'test-statue-raven', name: 'The raven keeper', price: 80, swatch: '#333333' }]
    },
    {
        id: 'test-window', room: testRoom.key, name: 'Window', swaps: true, needs: { project: SEAL },
        lockedText: 'Finish 1 repair to choose the window. You have {have}.', original: { name: 'Leaded glass', swatch: '#8a8a8a' },
        items: [{ id: 'test-window-stained', name: 'Stained glass', price: 80, swatch: '#7a3730' }]
    }
];

/** What validateRoom needs to know of restorationProjects.json: the three, moved into this room. */
export const TEST_CATALOG = Object.fromEntries([SWEEP, MEND, SEAL].map((id) => [id, { id, room: testRoom.key }]));

/** For a mock of roomOfProject() in rooms.js: this room's key for its three projects, null for others. */
export const testRoomOf = (projectId) => (Object.hasOwn(testRoom.projects, projectId) ? testRoom.key : null);
