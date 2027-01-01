/**
 * @jest-environment jsdom
 *
 * What must hold for every built room, from its real data: it is registered and on the page, it asks for
 * the exported pictures, its colors can be read, and everything in its picture can be seen and pressed.
 * A new room is in here as soon as its data file exists; only its pictures and their folder are
 * written out, in fixtures/roomFacts.js. What is special about a room is in its own file (cursedTome.test.js,
 * hallOfWhispers.test.js); what any room does is tested with the made-up one (roomControllerAnyRoom.test.js).
 */
import fs from 'fs';
import path from 'path';
import { displayPieces, dungeonRooms } from '../assets/js/character-sheet/data.js';
import { closedText, isProjectOpen, isRoomOpen } from '../assets/js/restoration/projectGate.js';
import { builtRooms, getRoom, HEART, projectsOfRoom, roomOfSection } from '../assets/js/restoration/rooms.js';
import { ROOM_FACTS } from './fixtures/roomFacts.js';
import { readRoom, ROOM_FILES } from './helpers/roomFiles.js';
import { cornersOf, freeOf, geometryOf, pictureOf } from './helpers/roomGeometry.js';

const readText = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const names = (list) => [...list].sort();

/**
 * What a room is known to fail, by its key and the check. A check compares what it finds with this list, so
 * the rest of the room is still checked, an entry that has been put right must go, and one with a number fails when it gets worse. Never add one for a new
 * room without the maintainer: its data can still change.
 */
const KNOWN = {
    [HEART]: {
        // the Heart: on a chosen row (the edge color at 22%) the site's own gold and beige have too little contrast.
        texts: ['accent on chosen: 4.05', 'muted on chosen: 4.20', 'heading-text on chosen: 3.70'],
        // the Heart: it keeps the site's translucent buttons; their light end, and that pointed at, are too light for the text.
        buttons: [
            'text on plain-end over the page: 4.04', 'text on plain-end over a panel: 4.11',
            '#f0e6d0 on plain-hover over the page: 3.97', '#f0e6d0 on plain-hover over a panel: 4.03'
        ],
        // the Heart: this camera's view would begin 78 units left of the picture. RoomScene's lookAt() moves it to the edge.
        cameras: ['entrance: 78.2 units'],
        // the Heart: the card catalog is drawn narrow. Its pin and its row in the list can be pressed as well.
        outlines: ['restore-main-catalog: 30.3 px wide'],
        // the Heart: these pins stand 8 to 12 units above the thing they belong to, and are pressed as a part of its outline.
        pins: ['restore-grand-entrance: in none, at 106,203', 'restore-main-catalog: in none, at 437,288', 'polish-grand-chandelier: in none, at 416,148'],
        // the Heart: the nook's pin is on the seat, where the reader sits once a sprint runs.
        covered: ['reader-shadow', 'reader', 'skin-deep', 'skin-umber', 'skin-brown', 'skin-tan', 'skin-honey', 'skin-fair']
            .map((thing) => `create-cozy-nooks on ${thing}`),
        // the Heart: these are up to 14 px larger than the free space of the two spots above the mantel.
        tooLarge: [
            'gilded-painting at wall-1: 10.7 px', 'warding-candle at wall-1: 14.0 px', 'cloak-of-the-story-weaver at wall-1: 8.3 px',
            'star-navigators-chart at wall-1: 9.9 px', 'lantern-of-foresight at wall-1: 0.6 px', 'the-bookwyrms-scale at wall-1: 2.5 px',
            'gilded-painting at wall-2: 10.3 px', 'warding-candle at wall-2: 8.0 px', 'cloak-of-the-story-weaver at wall-2: 2.4 px',
            'star-navigators-chart at wall-2: 4.0 px', 'the-bookwyrms-scale at wall-2: 0.4 px'
        ],
        // the Heart: what stands beside the tea table may overlap the cat on the blanket and the moth at the lamp.
        touching: ['floor-1 and own-cat: 72 x 9 px', 'floor-1 and own-moth: 48 x 24 px']
    },
    4: {
        // the Cursed Tome: these are up to 19 px larger than the free space above its door. First checked here.
        tooLarge: [
            'gilded-painting at wall-1: 19.4 px', 'warding-candle at wall-1: 3.0 px', 'star-navigators-chart at wall-1: 8.0 px',
            'the-bookwyrms-scale at wall-1: 7.0 px'
        ]
    }
};
const CHECKS = ['texts', 'buttons', 'edge', 'cameras', 'sight', 'outlines', 'pins', 'covered', 'outside', 'tooLarge', 'touching'];
function known(room, check) {
    if (!CHECKS.includes(check)) throw new Error(`"${check}" is not in CHECKS`);
    return KNOWN[room.key]?.[check] ?? [];
}

test('the list of what rooms are known to fail names only built rooms and real checks', () => {
    for (const [key, entry] of Object.entries(KNOWN)) {
        expect(builtRooms().map((room) => room.key)).toContain(key);
        expect(CHECKS).toEqual(expect.arrayContaining(Object.keys(entry)));
        for (const [check, found] of Object.entries(entry)) expect([key, check, found.length]).not.toEqual([key, check, 0]);
    }
});

describe('the registry', () => {
    test('has every *Room.json of assets/data, and nothing else', () => {
        expect(names(builtRooms().map(({ key }) => key))).toEqual(names(ROOM_FILES.map((name) => readRoom(name).key)));
    });

    test.each(ROOM_FILES)('%s is registered under its key and its section', (name) => {
        const data = readRoom(name);
        expect(getRoom(data.key)).toEqual(data); // if only the content differs: node scripts/generate-data.js
        expect(roomOfSection(data.section)).toBe(getRoom(data.key));
    });

    test('no two rooms have the same key, section, name or folder', () => {
        for (const field of ['key', 'section', 'name', 'imageBase']) {
            const values = builtRooms().map((room) => room[field]);
            expect([field, names(new Set(values))]).toEqual([field, names(values)]);
        }
    });
});

describe.each(builtRooms().map((room) => [room.name, room]))('%s', (_name, room) => {
    const { shape, boxInPx, inView, sightOf, isInSight } = geometryOf(room);
    const projects = Object.entries(room.projects);

    test('has the name of its dungeon room, and exactly the projects that name it', () => {
        if (room.key !== HEART) expect(room.name).toBe(dungeonRooms[room.key].name);
        expect(projects.length).toBeGreaterThan(0);
        expect(names(Object.keys(room.projects))).toEqual(names(projectsOfRoom(room.key).map(({ id }) => id)));
    });

    test('opens with its dungeon quest, and each step when its `opens` says; the Heart is always open', () => {
        const steps = Object.keys(room.projects);
        const openWith = (completedQuests) => {
            const save = { completedQuests, activeQuests: [], completedProjects: [] };
            steps.forEach((id) => expect([id, closedText(id, save) === null]).toEqual([id, isProjectOpen(id, save)]));
            return [isRoomOpen(room.key, save), steps.filter((id) => isProjectOpen(id, save))];
        };
        if (room.key === HEART) return expect(openWith([])).toEqual([true, steps]);
        const quest = (more) => ({ type: '♠ Dungeon Crawl', roomNumber: room.key, isEncounter: false, ...more });
        const encounters = dungeonRooms[room.key].encountersDetailed.map(({ name }) => quest({ isEncounter: true, encounterName: name }));
        const rules = Object.fromEntries(projectsOfRoom(room.key).map(({ id, opens }) => [id, opens]));
        const free = steps.filter((id) => rules[id] === 'room-unlocked');
        // A project without `opens` waits for the whole wing. e2e/built-rooms.spec.js needs one of each of the others.
        expect(Object.values(rules)).toEqual(expect.arrayContaining(['room-unlocked', 'room-encounters']));
        expect(openWith([])).toEqual([false, []]);
        expect(openWith([quest()])).toEqual([true, free]);
        expect(openWith(encounters)).toEqual([true, steps.filter((id) => rules[id])]);
    });

    test('has one section on the page, with its own name for a title', () => {
        loadHTML('character-sheet.md');
        const panels = document.querySelectorAll(`[data-tab-panel="${room.section}"]`);
        expect(panels).toHaveLength(1);
        const titles = [...panels[0].querySelectorAll('.heart-room__title')].map((el) => el.textContent.replace(/^\W+/, '')); // a picture character
        expect(titles.length).toBeGreaterThan(0);
        expect(new Set(titles)).toEqual(new Set([room.name]));
        expect(document.querySelectorAll(`#${panels[0].getAttribute('aria-labelledby')}`)).toHaveLength(1);
    });

    describe('the pictures', () => {
        test('the room asks for exactly the exported files', () => {
            // A flame is a small window onto the lit chandelier (RoomScene.js).
            const fileOf = (layer) => (room.flames && /^flame\d+$/.test(layer) ? 'chandelier' : layer);
            const layers = room.themes.flatMap((theme) => [...room.stack, ...room.over].map((layer) => `${theme}-${fileOf(layer)}`));
            const masks = Object.values(room.tints).flatMap(({ always, maskPrefix, pieces = [] }) =>
                [always, ...pieces.flatMap((piece) => [`${maskPrefix}${piece}`, `${maskPrefix}${piece}-ruined`])]);
            const figures = Object.keys(room.figures).map((name) => room.sameFile?.[name] ?? name);
            expect(names(new Set([...layers, ...masks, ...figures]))).toEqual(names(ROOM_FACTS[room.key]?.pictures ?? ['no list in fixtures/roomFacts.js']));
        });

        test('a figure is as large as the one whose file it shows', () => {
            for (const [name, file] of Object.entries(room.sameFile ?? {})) {
                expect([name, room.figures[name].slice(2)]).toEqual([name, room.figures[file].slice(2)]);
            }
        });

        test('lie in the folder that is written out', () => {
            expect(room.imageBase).toBe(`assets/images/${ROOM_FACTS[room.key]?.folder ?? 'no folder in fixtures/roomFacts.js'}/`);
        });

        test('git ignores their folder', () => {
            const [folder] = room.imageBase.match(/^assets\/images\/[^/]+\//);
            expect(readText('.gitignore').split(/\r?\n/)).toContain(`/${folder}`);
        });

        test('each skin tone is painted over the reader', () => {
            const order = room.objects.map(({ id }) => id);
            const tones = room.objects.filter(({ skin }) => skin);
            expect(tones).toHaveLength(6);
            for (const { id } of tones) expect([id, order.indexOf(id) > order.indexOf('reader')]).toEqual([id, true]);
        });
    });

    describe('the palette', () => {
        const css = readText('assets/css/heart-room.css');
        /** The stylesheet's own colors: what a room has that does not name them. */
        const defaults = Object.fromEntries([...css.matchAll(/^ {4}--room-([\w-]+): ([^;]+);/gm)].map(([, name, value]) => [name, value]));
        const valueOf = (name) => {
            const value = room.palette[name] ?? defaults[name];
            const other = value.match(/^var\(--room-([\w-]+)\)$/)?.[1];
            return other ? valueOf(other) : value;
        };
        const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
        /** `share` of one color over another, as color-mix() and opacity do it. */
        const over = (top, under, share) => top.map((v, i) => v * share + under[i] * (1 - share));
        /** A color of the room as it is seen over another. */
        const color = (name, under) => {
            const value = valueOf(name);
            if (value.startsWith('#')) return rgb(value);
            const [r, g, b, share] = value.match(/^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/).slice(1).map(Number);
            return over([r, g, b], under, share);
        };
        const luminance = (seen) => {
            const [r, g, b] = seen.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const contrast = (one, other) => {
            const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a);
            return (light + 0.05) / (dark + 0.05);
        };
        const page = rgb('#3e352f'); // behind every panel
        const panel = over(color('panel'), page, 0.6);
        const chosen = over(color('edge'), panel, 0.22);
        const backgrounds = { page, panel, chosen, list: color('panel') };
        /** The pairs [name, color, background's name, background] with less contrast than `least`. */
        const tooWeak = (pairs, least) => pairs.map(([name, seen, where, background]) => [`${name} on ${where}`, contrast(seen, background)])
            .filter(([, ratio]) => !(ratio >= least)).map(([pair, ratio]) => `${pair}: ${ratio.toFixed(2)}`);

        test('every text can be read on the page, a panel, what is chosen, and a list', () => {
            const pairs = ['accent', 'text', 'bright', 'muted', 'heading-text'].flatMap((name) =>
                Object.entries(backgrounds).map(([where, background]) => [name, color(name), where, background]));
            expect(tooWeak(pairs, 4.5)).toEqual(known(room, 'texts'));
        });

        test('both kinds of button can be read, also pointed at', () => {
            const on = (text, seen, faces) => [['the page', page], ['a panel', panel]].flatMap(([where, under]) =>
                faces.map((face) => [text, seen, `${face} over ${where}`, color(face, under)]));
            const pairs = [
                ...on('button-text', color('button-text'), ['button-face', 'button-end', 'button-hover']),
                ...on('text', color('text'), ['plain-face', 'plain-end']),
                ...on('#f0e6d0', rgb('#f0e6d0'), ['plain-end', 'plain-hover']) // pointed at, in heart-room.css
            ];
            expect(tooWeak(pairs, 4.5)).toEqual(known(room, 'buttons'));
        });

        test('the edge of what is chosen, and of focus, stands out from the page and the panel', () => {
            const pairs = ['page', 'panel', 'list'].map((where) => ['edge', color('edge'), where, backgrounds[where]]);
            expect(tooWeak(pairs, 3)).toEqual(known(room, 'edge'));
        });

        test('names every variable of the stylesheet, and no other; the Heart leaves ten to the site', () => {
            const SITES = ['heading-text', 'button-face', 'button-end', 'button-hover', 'button-text', 'button-edge',
                'plain-face', 'plain-end', 'plain-hover', 'plain-edge'];
            expect(names(Object.keys(room.palette))).toEqual(names(Object.keys(defaults).filter((name) => room.key !== HEART || !SITES.includes(name))));
            for (const [name, value] of Object.entries(room.palette)) {
                expect([name, value]).toEqual([name, expect.stringMatching(/^#[0-9a-f]{6}$/)]);
                expect(css).toContain(`var(--room-${name})`);
            }
        });
    });

    describe('cameras and outlines', () => {
        test('every camera stays inside the room', () => {
            const past = Object.keys(room.cameras).flatMap((camera) => {
                const [left, top, right, bottom] = sightOf(camera);
                if (left >= 0 && top >= 0 && right <= shape.viewWidth && bottom <= shape.viewHeight) return [];
                return [`${camera}: ${Math.max(-left, -top, right - shape.viewWidth, bottom - shape.viewHeight).toFixed(1)} units`];
            });
            expect(past).toEqual(known(room, 'cameras'));
        });

        test('every spot is chosen through a camera that shows all of its free space', () => {
            expect(room.spots.length).toBeGreaterThan(0);
            const unseen = room.spots.filter((spot) => !isInSight(spot.camera ?? 'room', freeOf(spot))).map(({ id }) => id);
            expect(unseen).toEqual(known(room, 'sight'));
        });

        test('no outline is smaller than 44 px at 320 px width', () => {
            const pictureWidth = 320 - 58; // --heart-frame-size on a phone, in heart-room.css
            const small = projects.flatMap(([id, { outline }]) => ['wide', 'high'].flatMap((side, axis) => {
                const along = cornersOf(outline).map((corner) => corner[axis]);
                const px = ((Math.max(...along) - Math.min(...along)) * pictureWidth) / shape.viewWidth;
                return px >= 44 ? [] : [`${id}: ${px.toFixed(1)} px ${side}`];
            }));
            expect(small).toEqual(known(room, 'outlines'));
        });

        test("a pin lies in its own project's outline and in no other", () => {
            const isInside = ([x, y], corners) => corners.reduce((inside, [x1, y1], i) => {
                const [x2, y2] = corners[(i + 1) % corners.length];
                return (y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !inside : inside;
            }, false);
            const wrong = projects.flatMap(([id, { pin }]) => {
                const hit = projects.filter(([, { outline }]) => isInside(pin, cornersOf(outline))).map(([other]) => other);
                return hit.join() === id ? [] : [`${id}: in ${hit.join(' and ') || 'none'}, at ${pin.join()}`];
            });
            expect(wrong).toEqual(known(room, 'pins'));
        });

        test('no pin covers another pin, a spot, the reader or a thing of an atmosphere', () => {
            const radius = 14; // createPin() in RoomScene.js, with its edge
            const pins = projects.map(([id, { pin: [x, y] }]) => [id, x, y]);
            const things = room.spots.map((spot) => [spot.id, ...inView(freeOf(spot))]);
            // Nature is one picture across the whole room: its box says nothing about where the plants are.
            const drawn = room.objects.flatMap(({ files = [] }) => files).filter((name) => !name.startsWith('nature'));
            things.push(...drawn.map((name) => [name, ...inView(boxInPx(room.figures[name]))]));
            const covered = pins.flatMap(([pin, x, y], i) => [
                ...pins.slice(i + 1).filter(([, x2, y2]) => Math.hypot(x - x2, y - y2) < 2 * radius),
                ...things.filter(([, left, top, right, bottom]) => (
                    Math.hypot(Math.max(left - x, x - right, 0), Math.max(top - y, y - bottom, 0)) < radius
                ))
            ].map(([other]) => `${pin} on ${other}`));
            expect(covered).toEqual(known(room, 'covered'));
        });
    });

    describe('the spots', () => {
        // An own place draws its object of the room, whose box validate-data checks, and never a piece.
        const open = room.spots.filter(({ only }) => !only);
        const piecesOf = (kind) => Object.entries(displayPieces.pieces).filter(([, piece]) => piece.kind === kind);

        test('have a name each', () => {
            expect(new Set(room.spots.map(({ name }) => name)).size).toBe(room.spots.length);
        });

        test('the pieces with their scale lie inside the room at every spot', () => {
            const outside = open.flatMap((spot) => piecesOf(spot.kind).filter(([, piece]) => {
                const [left, top, right, bottom] = pictureOf(piece, spot);
                return !(left >= 0 && top >= 0 && right <= shape.width && bottom <= shape.height);
            }).map(([id]) => `${id} at ${spot.id}`));
            expect(outside).toEqual(known(room, 'outside'));
        });

        test('every wall piece fits the free space of every wall spot', () => {
            expect(piecesOf('wall').length).toBeGreaterThanOrEqual(10);
            const tooLarge = open.filter(({ kind }) => kind === 'wall').flatMap(({ id: spotId, free, scale }) => piecesOf('wall').flatMap(([id, { size, foot }]) => {
                // The foot is the middle of what is seen; the rest of the picture is its shadow.
                const over = Math.max(...[0, 1].map((axis) => 2 * Math.min(foot[axis], size[axis] - foot[axis]) * scale - free[axis]));
                return over <= 0 ? [] : [`${id} at ${spotId}: ${over.toFixed(1)} px`];
            }));
            expect(tooLarge).toEqual(known(room, 'tooLarge'));
        });

        test('no two of them share space, and none lies on the reader', () => {
            const spaces = room.spots.map((spot) => [spot.id, ...freeOf(spot)]);
            spaces.push(['reader', ...boxInPx(room.figures.reader)]);
            const touching = spaces.flatMap(([one, l1, t1, r1, b1], i) => spaces.slice(i + 1)
                .filter(([, l2, t2, r2, b2]) => l1 < r2 && l2 < r1 && t1 < b2 && t2 < b1)
                .map(([other, l2, t2, r2, b2]) => `${one} and ${other}: ${[Math.min(r1, r2) - Math.max(l1, l2), Math.min(b1, b2) - Math.max(t1, t2)].map(Math.round).join(' x ')} px`));
            expect(touching).toEqual(known(room, 'touching'));
        });
    });
});
