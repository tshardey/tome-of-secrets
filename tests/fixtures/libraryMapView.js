/**
 * A LibraryView written by hand (the shape libraryMapViewModel.js produces), for LibraryMap.js.
 * The outlines, boxes and centers are the real map's, in pixels of its 2048 x 1536.
 *
 * Wing 2 is open with every room restored; wing 3 has one restored room, one in ruins and two locked;
 * the other wings are locked. The Heart is in ruins. The hallways are three rectangles that do not
 * touch, one for each look.
 */

const FOLDER = 'assets/images/library-map/v1/';

const SHAPES = {
    heart: { name: 'Heart of the Library', box: [717, 509, 615, 495], center: [1024.4, 756.2], outline: [[847.9,519],[1203.8,519],[1321.2,625.2],[1321.2,888.1],[1202.8,993.3],[846.8,993.3],[727.7,888.1],[727.7,626.8]] },
    1: { name: 'The Hall of Whispers', box: [1103, 1106, 413, 154], center: [1305.6, 1182.7], outline: [[1106.9,1117.1],[1504.3,1117.1],[1504.3,1248.3],[1106.9,1248.3]] },
    2: { name: 'The Glimmering Pools', box: [44, 1107, 315, 388], center: [199.9, 1300.5], outline: [[348,1110.8],[132.3,1110.8],[105.3,1118.7],[91.1,1125.7],[83.4,1138.8],[74.5,1155.5],[63.9,1170.4],[48.1,1187],[49.2,1202.8],[58,1220.4],[61.4,1242.3],[73.7,1258.1],[73.7,1282.6],[68.4,1301],[56.1,1318.5],[48.1,1333.6],[48.1,1356.3],[52.6,1373.8],[64.9,1390.5],[83.4,1401.9],[86.8,1423],[92,1437.8],[93.8,1451.8],[107.9,1466.7],[131.5,1472.9],[161.4,1471.2],[182.3,1481.6],[199.9,1489.5],[229.8,1490.4],[256,1477.3],[273.6,1465],[303.3,1455.4],[326,1450.9],[342,1436.9],[346.3,1425.6],[351.6,1414.2],[348,1403.6]] },
    3: { name: 'The Lost Garden', box: [1700, 713, 283, 387], center: [1844.6, 906.1], outline: [[1711.3,717.2],[1941.1,717.2],[1978,800.4],[1959.5,918.8],[1978,1022.2],[1921.8,1095],[1711.3,1095]] },
    4: { name: 'The Cursed Tome', box: [1103, 1260, 242, 208], center: [1223.7, 1367], outline: [[1153.6,1270.7],[1293.7,1270.7],[1340.4,1317.4],[1340.4,1416.7],[1293.7,1463.3],[1153.6,1463.3],[1106.9,1416.7],[1106.9,1317.4]] },
    5: { name: 'The Archivist\'s Riddle', box: [458, 110, 259, 300], center: [583.7, 255.9], outline: [[461.8,113.7],[705.5,113.7],[705.5,398.3],[461.8,398.3]] },
    6: { name: 'The Starlit Observatory', box: [77, 426, 312, 312], center: [229.4, 577.5], outline: [[377.9,577.5],[376,600.7],[370.5,623.5],[361.7,645],[349.4,664.8],[334.4,682.4],[316.6,697.7],[296.8,709.8],[275.3,718.7],[252.5,724.2],[229.4,725.9],[206.2,724.2],[183.5,718.7],[162,709.8],[142.1,697.7],[124.3,682.4],[109.4,664.8],[97.1,645],[88.3,623.5],[82.7,600.7],[80.9,577.5],[82.7,554.3],[88.3,531.6],[97.1,510.1],[109.4,490.3],[124.3,472.6],[142.1,457.4],[162,445.3],[183.5,436.4],[206.2,430.8],[229.4,429.2],[252.5,430.8],[275.3,436.4],[296.8,445.3],[316.6,457.4],[334.4,472.6],[349.4,490.3],[361.7,510.1],[370.5,531.6],[376,554.3]] },
    7: { name: 'The Neglected Archives', box: [1516, 1113, 464, 147], center: [1751, 1182.7], outline: [[1526.8,1117.1],[1975.3,1117.1],[1975.3,1248.3],[1526.8,1248.3]] },
    8: { name: 'The Author\'s Study', box: [717, 110, 219, 300], center: [829.4, 255.9], outline: [[728.1,113.7],[930.8,113.7],[930.8,398.3],[728.1,398.3]] },
    9: { name: 'The Endless Corridor', box: [359, 1106, 587, 154], center: [655.4, 1182.7], outline: [[369.7,1117.1],[941.1,1117.1],[941.1,1248.3],[369.7,1248.3]] },
    10: { name: 'The Grand Gallery', box: [950, 79, 341, 331], center: [1116.2, 240.5], outline: [[953.3,82.9],[1279,82.9],[1279,398.3],[953.3,398.3]] },
    11: { name: 'The Shroud\'s Heart', box: [1359, 1260, 263, 208], center: [1489.9, 1367], outline: [[1401.4,1270.7],[1578.4,1270.7],[1616.9,1309.3],[1616.9,1424.8],[1578.4,1463.3],[1401.4,1463.3],[1362.9,1424.8],[1362.9,1309.3]] },
    12: { name: 'The Mimic\'s Lair', box: [1636, 1260, 344, 208], center: [1807.4, 1367], outline: [[1639.4,1270.7],[1975.3,1270.7],[1975.3,1463.3],[1639.4,1463.3]] },
    13: { name: 'The Philosophy Alcove', box: [1291, 110, 269, 300], center: [1428.5, 255.9], outline: [[1301.5,113.7],[1423,113.7],[1440.6,114.9],[1457.4,118.4],[1473.7,124.4],[1489.1,132.6],[1503.4,142.8],[1516.5,155.1],[1528,169.1],[1537.6,184.6],[1545.2,201.2],[1551,219],[1554.2,237.3],[1555.5,256.1],[1554.2,274.6],[1551,293.1],[1545.2,310.7],[1537.6,327.5],[1528,343],[1516.5,357],[1503.4,369.1],[1489.1,379.4],[1473.7,387.5],[1457.4,393.5],[1440.6,397.1],[1423,398.3],[1301.5,398.3]] },
    14: { name: 'The Ballroom', box: [1434, 417, 307, 290], center: [1587.2, 558.2], outline: [[1444.9,420.9],[1729.5,420.9],[1729.5,695.3],[1444.9,695.3]] },
    15: { name: 'The Tearoom', box: [1434, 707, 266, 393], center: [1566.7, 906.2], outline: [[1444.9,717.8],[1688.6,717.8],[1688.6,1094.7],[1444.9,1094.7]] },
    16: { name: 'The Stage', box: [1741, 437, 239, 263], center: [1863.7, 568.3], outline: [[1752.1,441.3],[1975.3,441.3],[1975.3,695.3],[1752.1,695.3]] },
    17: { name: 'The Laboratory', box: [390, 417, 225, 314], center: [501.8, 573.5], outline: [[400.4,420.9],[603.1,420.9],[603.1,726.1],[400.4,726.1]] },
    18: { name: 'The Clockwork Chamber', box: [328, 830, 280, 270], center: [471, 967.7], outline: [[369.3,840.7],[572.8,840.7],[603.1,870.9],[603.1,1064.4],[572.8,1094.7],[369.3,1094.7],[338.9,1064.4],[338.9,870.9]] },
    19: { name: 'The Astral Archives', box: [69, 830, 259, 259], center: [194.6, 962.5], outline: [[144,840.7],[245.1,840.7],[316.4,911.9],[316.4,1013.1],[245.1,1084.4],[144,1084.4],[72.7,1013.1],[72.7,911.9]] },
    20: { name: 'The Apothecary', box: [366, 1260, 283, 197], center: [506.9, 1361.8], outline: [[428.6,1270.7],[585.1,1270.7],[644.1,1329.7],[644.1,1394.1],[585.1,1453.1],[428.6,1453.1],[369.7,1394.1],[369.7,1329.7]] },
    21: { name: 'The Throne Room', box: [663, 1260, 283, 208], center: [803.8, 1367], outline: [[666.6,1270.7],[941.1,1270.7],[941.1,1463.3],[666.6,1463.3]] },
};

const WINGS = [
    { id: '6', name: 'Heart of the Library', rooms: [] },
    { id: '1', name: 'The Scholarly Archives', rooms: ['5', '8', '10', '13'] },
    { id: '2', name: 'Heart\'s Gallery', rooms: ['3', '14', '15', '16'] },
    { id: '3', name: 'The Innovation Spire', rooms: ['6', '17', '18', '19'] },
    { id: '4', name: 'The Enchanted Realm', rooms: ['2', '9', '20', '21'] },
    { id: '5', name: 'The Shadow Quarter', rooms: ['1', '4', '7', '11', '12'] }
];

const HALLS = {
    'hall-north': [626, 421, 796, 79],
    'hall-east': [1343, 512, 79, 490],
    'hall-west': [626, 512, 79, 490]
};

const LOOKS = {
    3: 'restored', 14: 'restored', 15: 'restored', 16: 'restored',
    6: 'restored', 17: 'ruined',
    heart: 'ruined',
    'hall-east': 'restored', 'hall-west': 'ruined'
};

const LOOK_WORDS = { locked: 'locked', ruined: 'in ruins', restored: 'restored' };

const piecesOf = (name) => ({ ruined: `${FOLDER}${name}-ruined.webp`, restored: `${FOLDER}${name}-restored.webp` });

/**
 * @param {Object} [change]
 * @param {string|null} [change.wingId] - The picked wing
 * @param {string|null} [change.roomNumber] - The picked room
 * @param {Object<string, string>} [change.looks] - Other looks, by room number, 'heart' or hallway
 * @param {boolean} [change.halls] - false: a map without hallway pieces
 * @param {string[]} [change.open] - Numbers of the rooms that may be entered
 */
function createLibraryMapView({ wingId = null, roomNumber = null, looks = {}, halls = true, open = [] } = {}) {
    const lookOf = (key) => looks[key] || LOOKS[key] || 'locked';
    const shapeOf = (key) => {
        const { box, center, outline } = SHAPES[key];
        return { box, center, outline, pieces: piecesOf(`room-${key}`) };
    };
    return {
        place: { wingId, roomNumber },
        map: { base: `${FOLDER}map-base.webp`, size: [2048, 1536] },
        heart: { ...shapeOf('heart'), look: lookOf('heart'), label: 'Heart of the Library, open to enter' },
        halls: halls ? Object.entries(HALLS).map(([id, box]) => ({ id, look: lookOf(id), box, pieces: piecesOf(id) })) : [],
        wings: WINGS.map(({ id, name, rooms }) => {
            const isHeart = id === '6';
            const cleared = rooms.filter((number) => lookOf(number) === 'restored').length;
            const isLocked = !isHeart && cleared < rooms.length;
            const count = isHeart ? '0 of 5 projects restored' : `${cleared} of ${rooms.length} rooms cleared`;
            return {
                id, name, isHeart, isLocked, isRestored: false,
                genres: [], theme: '', colors: { primary: '#000000', accent: '#000000' },
                cleared, totalRooms: rooms.length, projectsDone: 0, projectsTotal: isHeart ? 5 : 3,
                label: `${name}, ${isLocked ? 'locked' : 'open'}, ${count}`,
                projects: isLocked ? null : [],
                rooms: rooms.map((number) => ({
                    ...shapeOf(number), number, name: SHAPES[number].name, wingId: id, look: lookOf(number),
                    challengeDone: false, encountersDone: 0, stateText: '',
                    enter: open.includes(number) ? { section: `room-${number}`, name: SHAPES[number].name } : null,
                    label: `${SHAPES[number].name}, ${name}, ${LOOK_WORDS[lookOf(number)]}${open.includes(number) ? ', open to enter' : ''}`
                }))
            };
        })
    };
}

module.exports = { FOLDER, HALLS, SHAPES, WINGS, createLibraryMapView };
