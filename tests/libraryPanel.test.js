/**
 * @jest-environment jsdom
 */
import { allItems, dungeonRooms, restorationProjects, wings } from '../assets/js/character-sheet/data.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { createLibraryPanel } from '../assets/js/components/LibraryPanel.js';
import { RestorationController } from '../assets/js/controllers/RestorationController.js';
import { getRewardText } from '../assets/js/restoration/rewardText.js';
import { createRestorationQuest } from '../assets/js/restoration/startProject.js';
import { createLibraryMapViewModel, WHOLE_LIBRARY } from '../assets/js/viewModels/libraryMapViewModel.js';

const DUNGEON = '♠ Dungeon Crawl';
const STUDY = '8'; // the one room without encounters
const GALLERY = ['3', '14', '15', '16']; // wing 2
const GALLERY_PROJECTS = ['restore-stained-glass', 'refinish-dance-floor', 'repair-tea-service']; // 25, 35, 30
const HEART_PROJECTS = ['restore-grand-entrance', 'repair-front-desk', 'create-cozy-nooks',
    'restore-main-catalog', 'polish-grand-chandelier'];

const challenge = (roomNumber) => ({ type: DUNGEON, roomNumber, isEncounter: false });
const encounter = (roomNumber) => ({
    type: DUNGEON, roomNumber, isEncounter: true, encounterName: dungeonRooms[roomNumber].encountersDetailed[0].name
});
const clear = (...rooms) => rooms.flatMap((n) => (n === STUDY ? [challenge(n)] : [challenge(n), encounter(n)]));
const projectQuest = (id, book = {}) => ({ ...createRestorationQuest(id, restorationProjects[id].wingId), ...book });
const wing = (wingId) => ({ wingId, roomNumber: null });
const room = (wingId, roomNumber) => ({ wingId, roomNumber });

let root, panel, onGo, onStart;

/** The real view for a save. `change` edits what the view model gets, for texts no data has. */
function viewOf({ finished = [], active = [], projects = [], shown = [], blueprints = 0, change = () => {} } = {}, place = WHOLE_LIBRARY) {
    Object.assign(characterState, createEmptyCharacterState(), {
        [STORAGE_KEYS.COMPLETED_QUESTS]: finished,
        [STORAGE_KEYS.ACTIVE_ASSIGNMENTS]: active,
        [STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS]: projects
    });
    const { wingsData } = new RestorationController(new StateAdapter(characterState), null, { data: { allItems } }).getLibraryState();
    change(wingsData);
    return createLibraryMapViewModel({
        wingsData, place, blueprints, activeQuests: active, completedQuests: finished, completedWings: [], repairsInRoom: shown, getBook: () => null
    });
}
const show = (save, place, showPicture = false) => panel.render(viewOf(save, place), { showPicture });

const $ = (selector) => root.querySelector(selector);
const all = (selector) => [...root.querySelectorAll(selector)];
const text = (el = root) => el.textContent.replace(/\s+/g, ' ').trim();
const heading = () => $('[data-library="heading"]');
const wingRow = (id) => $(`[data-go-wing="${id}"]`);
const roomRow = (number) => $(`[data-go-room="${number}"]`);
const card = (id) => $(`.project-card[data-project-id="${id}"]`);
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
const key = (el, type, options = {}) => {
    const event = new KeyboardEvent(type, { key: 'Enter', bubbles: true, cancelable: true, ...options });
    el.dispatchEvent(event);
    return event;
};
const OPEN_GALLERY = { finished: clear(...GALLERY), blueprints: 30 };

beforeEach(() => {
    document.body.innerHTML = '<form><section></section></form>';
    root = document.querySelector('section');
    onGo = jest.fn();
    onStart = jest.fn();
    panel = createLibraryPanel({ root, onGo, onStart });
});

afterEach(() => {
    panel.destroy();
    delete window.__IMAGES_CDN_BASE;
});

test('no control has an id, and every button has type="button"', () => {
    const save = { ...OPEN_GALLERY, active: [projectQuest(GALLERY_PROJECTS[0])] };
    const places = [WHOLE_LIBRARY, wing('6'), wing('1'), wing('2'), room('2', '14'), room('1', '5')];
    places.forEach((place) => {
        show(save, place, true);
        expect(all('[id], [name], input, select, textarea')).toEqual([]);
        expect(all('button').length).toBeGreaterThan(0);
        all('button').forEach((button) => expect(button.getAttribute('type')).toBe('button'));
    });
});

describe('the library', () => {
    test('six rows, the Heart first, each with its genres, counts and state in words', () => {
        show({ finished: clear(...GALLERY, '5', STUDY), projects: GALLERY_PROJECTS });
        expect(heading().textContent).toBe('The library');
        expect(all('[data-go-wing]').map((el) => el.dataset.goWing)).toEqual(['6', '1', '2', '3', '4', '5']);
        expect(text(wingRow('6'))).toBe('Heart of the Library Open Literary Fiction • General Fiction • Classics 0 of 5 projects restored');
        // Five genres, of which three
        expect(text(wingRow('1'))).toBe('The Scholarly Archives Locked Historical Fiction • History • Memoir/Biography'
            + ' 2 of 4 rooms cleared • 0 of 3 projects restored');
        expect(text(wingRow('2'))).toContain("Heart's Gallery Restored");
        expect(text(wingRow('2'))).toContain('4 of 4 rooms cleared • 3 of 3 projects restored');
    });

    test('a legend names what the map shows, with a sign for each', () => {
        show();
        const items = all('.library-legend li');
        expect(items.map((li) => text(li))).toEqual(['Locked', 'In ruins', 'Restored', 'Open to enter']);
        const signs = items.map((li) => li.querySelector('.library-sign'));
        expect(new Set(signs.map(({ className }) => className)).size).toBe(4);
        signs.forEach((sign) => expect(sign.getAttribute('aria-hidden')).toBe('true'));
    });

    test('a row asks for its wing', () => {
        show();
        click(wingRow('3').querySelector('.library-row__name'));
        expect(onGo.mock.calls).toEqual([[wing('3')]]);
        expect(onStart).not.toHaveBeenCalled();
    });
});

describe('a wing', () => {
    test('a locked wing shows rooms, counts and what to do, and no project text at all', () => {
        // Its projects were started and finished before it was locked again.
        const ids = Object.keys(restorationProjects).filter((id) => restorationProjects[id].wingId === '1');
        expect(ids).toHaveLength(3);
        const save = {
            blueprints: 100,
            finished: [...clear('5', STUDY), challenge('10'), projectQuest(ids[0], { book: 'Piranesi', bookAuthor: 'S. Clarke' })],
            active: [projectQuest(ids[1])],
            projects: [ids[0]]
        };
        [WHOLE_LIBRARY, wing('1'), room('1', '5'), room('1', '10')].forEach((place) => {
            show(save, place, true);
            ids.forEach((id) => {
                const { name, description, completionPrompt } = restorationProjects[id];
                [id, name, description, completionPrompt, 'Piranesi', 'S. Clarke'].forEach((secret) =>
                    expect(root.innerHTML + root.textContent).not.toContain(secret));
            });
            expect(all('.project-card, .add-to-quest-tracker-btn, [data-project-id], a')).toEqual([]);
            expect(text()).not.toMatch(/reward|in progress|to complete/i);
        });

        show(save, wing('1'));
        expect(heading().textContent).toBe('The Scholarly Archives');
        expect(text()).toContain(wings['1'].theme);
        expect(all('.genre-tag').map((el) => el.textContent)).toEqual(wings['1'].genres);
        expect(text()).toContain('Locked • 2 of 4 rooms cleared • 1 of 3 projects restored');
        expect(text()).toContain('Complete all dungeon rooms in this wing to unlock restoration projects.');
        expect(all('[data-go-room]').map((el) => text(el))).toEqual([
            "The Archivist's Riddle In ruins, cleared Challenge ✓ 1 encounter ✓",
            "The Author's Study In ruins, cleared Challenge ✓",
            'The Grand Gallery In ruins Challenge ✓',
            'The Philosophy Alcove Locked'
        ]);
    });

    test('an open wing shows everything the old panel did', () => {
        const [glass, floor, tea] = GALLERY_PROJECTS;
        show({
            blueprints: 30,
            finished: [...clear(...GALLERY), projectQuest(glass, { book: 'Piranesi', bookAuthor: 'S. Clarke' })],
            projects: [glass]
        }, wing('2'));
        expect(heading().textContent).toBe("Heart's Gallery");
        expect(text()).toContain('Open • 4 of 4 rooms cleared • 1 of 3 projects restored');
        expect(text()).toContain(wings['2'].theme);
        expect(all('.genre-tag').map((el) => el.textContent)).toEqual(wings['2'].genres);
        expect(all('h4').map((el) => el.textContent)).toEqual(expect.arrayContaining(['Dungeon Rooms', 'Restoration Projects']));
        expect(all('[data-go-room]').map((el) => el.dataset.goRoom)).toEqual(wings['2'].rooms);
        expect(text(roomRow('14'))).toBe('The Ballroom In ruins, cleared Challenge ✓ 1 encounter ✓');
        expect(text()).toContain('All rooms complete! Restoration projects are available.');

        GALLERY_PROJECTS.forEach((id) => {
            const { name, cost, description, completionPrompt, reward } = restorationProjects[id];
            expect(card(id).querySelector('h4').textContent).toBe(name);
            expect(text(card(id).querySelector('.project-cost'))).toBe(`📜 ${cost} Dusty Blueprints`);
            expect(card(id).querySelector('.project-description').textContent).toBe(description);
            expect(card(id).querySelector('.project-prompt').textContent).toBe(`To Complete: ${completionPrompt}`);
            expect(card(id).querySelector('.project-reward').textContent).toBe(`Reward: ${getRewardText(reward)}`);
        });
        expect(card(glass).className).toBe('project-card completed');
        expect(text(card(glass))).toContain('✓ Completed Completed with: Piranesi by S. Clarke');
        expect(card(glass).querySelector('button')).toBeNull();
        expect(card(floor).className).toBe('project-card unaffordable'); // 35
        expect(card(tea).className).toBe('project-card available'); // 30
        expect(card(tea).querySelector('button').textContent).toBe('Add to Quest Tracker');
        expect(card(tea).querySelector('button').hasAttribute('aria-disabled')).toBe(false);

        click(card(tea).querySelector('button'));
        expect(onStart.mock.calls).toEqual([[tea]]);
        click(roomRow('14'));
        expect(onGo.mock.calls).toEqual([[room('2', '14')]]);
    });

    test('a project the player cannot afford says so on its button, which can still be reached and pressed', () => {
        const [, floor] = GALLERY_PROJECTS; // 35
        const button = () => card(floor).querySelector('button');
        show({ ...OPEN_GALLERY, blueprints: 30 }, wing('2'));
        expect(text(button())).toBe('Not enough blueprints You need 5 more');
        expect(button().getAttribute('aria-disabled')).toBe('true');
        expect(button().disabled).toBe(false);
        const before = button();
        before.focus();
        show({ ...OPEN_GALLERY, blueprints: 34 }, wing('2'));
        expect(text(button())).toBe('Not enough blueprints You need 1 more');
        expect(button()).toBe(before);
        expect(document.activeElement).toBe(before);
        click(button());
        expect(onStart.mock.calls).toEqual([[floor]]); // the section refuses, and says why

        show({ ...OPEN_GALLERY, blueprints: 35 }, wing('2'));
        expect(text(button())).toBe('Add to Quest Tracker');
        expect(button().hasAttribute('aria-disabled')).toBe(false);
        expect(document.activeElement).toBe(button());
    });

    test('a project in progress links to Quests and has no Add button', () => {
        const [glass] = GALLERY_PROJECTS;
        show({ ...OPEN_GALLERY, active: [projectQuest(glass)] }, wing('2'));
        expect(card(glass).className).toBe('project-card in-progress');
        expect(card(glass).querySelector('button')).toBeNull();
        expect(card(glass).querySelector('.in-progress-badge').textContent).toBe('In progress');
        const link = card(glass).querySelector('a');
        expect([link.dataset.navSection, link.getAttribute('href')]).toEqual(['quests', '#quests']);
    });

    test('only the Heart leads into the room, and it has no empty list of rooms', () => {
        show(OPEN_GALLERY, wing('6'));
        const link = $('a[data-nav-section="heart"]');
        expect([link.textContent, link.getAttribute('href')]).toEqual(['Enter the room', '#heart']);
        expect(text()).not.toMatch(/Dungeon Rooms|rooms cleared|All rooms complete/);
        expect(text()).toContain('Restoration projects are available.');
        ['1', '2', '3', '4', '5'].forEach((id) => {
            show(OPEN_GALLERY, wing(id));
            expect($('a[data-nav-section="heart"]')).toBeNull();
        });
    });

    test('the Heart asks to be entered while the room has not shown the last repair', () => {
        const ASK = 'Every repair is done. Enter the room to see it finished.';
        show({ projects: HEART_PROJECTS, shown: HEART_PROJECTS.slice(0, 4) }, wing('6'));
        expect(text()).toContain(ASK);
        show({ projects: HEART_PROJECTS, shown: HEART_PROJECTS }, wing('6'));
        expect(text()).not.toContain(ASK);
        expect(text()).toContain('Every project in this wing is restored.');
        show({ projects: HEART_PROJECTS.slice(0, 4) }, wing('6'));
        expect(text()).not.toContain(ASK);
    });
});

describe('a room', () => {
    test('says its state, its wing and what is done, and leads back to its wing', () => {
        const save = { finished: [...clear('14', '3'), challenge('15'), ...clear('5')] };
        show(save, room('2', '15'));
        expect(heading().textContent).toBe('The Tearoom');
        expect(text()).toContain('In ruins. The challenge is done. Finish one encounter here to clear the room.');
        expect(text()).toContain("Heart's Gallery • 2 of 4 rooms cleared");
        expect(text()).toContain('Challenge ✓');
        expect(text()).not.toContain('encounter ✓');
        expect($('button').textContent).toBe("About Heart's Gallery");
        click($('button'));
        expect(onGo.mock.calls).toEqual([[wing('2')]]);

        show(OPEN_GALLERY, room('2', '15'));
        expect($('button').textContent).toBe("See this wing's restoration projects");
    });

    test.each([['locked'], ['ruined'], ['restored']])('the picture of a %s room is the right piece, and none is made below the map', (look) => {
        const save = { locked: {}, ruined: { active: [challenge('14')] }, restored: { finished: clear(...GALLERY), projects: GALLERY_PROJECTS } }[look];
        show(save, room('2', '14'), true);
        const img = $('img');
        expect(img.getAttribute('src')).toMatch(new RegExp(`/library-map/v1/room-14-${look === 'restored' ? 'restored' : 'ruined'}\\.webp$`));
        expect(img.classList.contains('library-map__piece--locked')).toBe(look === 'locked');
        expect(img.getAttribute('alt')).toBe('');
        expect(heading().nextElementSibling.firstElementChild.contains(img)).toBe(true);

        show(save, room('2', '14'), false);
        expect(all('img, .library-panel__picture')).toEqual([]);
        [WHOLE_LIBRARY, wing('2')].forEach((place) => {
            show(save, place, true);
            expect(all('img')).toEqual([]);
        });
    });

    test('the picture comes from the configured image host', () => {
        window.__IMAGES_CDN_BASE = 'https://cdn.example/images';
        show({}, room('2', '14'), true);
        expect($('img').src).toBe('https://cdn.example/images/library-map/v1/room-14-ruined.webp');
    });

    test('a picture that fails to load keeps its space', () => {
        show({}, room('2', '14'), true);
        const img = $('img');
        img.dispatchEvent(new Event('error'));
        expect(img.hidden).toBe(true);
        expect($('.library-panel__picture').contains(img)).toBe(true);

        // A redraw neither shows it nor asks for it again; coming back to the room does.
        show({ blueprints: 5, finished: clear('3') }, room('2', '14'), true);
        expect($('img')).toBe(img);
        expect(img.hidden).toBe(true);
        show({}, room('2', '15'), true);
        expect($('img').hidden).toBe(false);
        show({}, room('2', '14'), true);
        expect($('img').hidden).toBe(false);
    });
});

test('names, prompts and book titles are escaped', () => {
    const [glass, floor] = GALLERY_PROJECTS;
    const evil = (word) => `<img src=x onerror=alert(1)> "${word}" & 'more'`;
    const change = (data) => {
        Object.values(data).forEach((entry) => {
            entry.name = evil('wing');
            entry.theme = evil('theme');
            entry.genres = [evil('genre')];
            entry.colorPalette = { primary: evil('color'), accent: evil('color') };
            entry.progress = {
                ...entry.progress,
                rooms: entry.progress.rooms.map((r) => ({ ...r, roomData: { ...r.roomData, name: evil('room') } }))
            };
            entry.projects = entry.projects.map((p) => ({
                ...p, name: evil('project'), description: evil('description'), completionPrompt: evil('prompt'),
                reward: { type: 'special', description: evil('reward') }
            }));
        });
    };
    const save = {
        change, projects: [glass],
        finished: [...clear(...GALLERY), projectQuest(glass, { book: evil('book'), bookAuthor: evil('author') })]
    };
    [WHOLE_LIBRARY, wing('2'), wing('1'), room('2', '14')].forEach((place) => {
        show(save, place);
        expect(all('img, [onerror]')).toEqual([]);
    });
    show(save, wing('2'));
    ['wing', 'theme', 'genre', 'room', 'project', 'description', 'prompt', 'reward', 'book', 'author']
        .forEach((word) => expect(root.textContent).toContain(evil(word)));
    expect(card(floor).querySelector('h4').textContent).toBe(evil('project'));
});

describe('redrawing', () => {
    test('the heading is one element, everywhere', () => {
        show();
        const first = heading();
        [wing('2'), room('2', '14'), wing('6'), WHOLE_LIBRARY].forEach((place) => {
            show(OPEN_GALLERY, place);
            expect(heading()).toBe(first);
            expect(first).toBe(root.firstElementChild);
        });
    });

    test('replaces only what changed', () => {
        const [glass, floor, tea] = GALLERY_PROJECTS;
        show(OPEN_GALLERY, wing('2')); // 30 blueprints
        const before = { row: roomRow('14'), glass: card(glass), floor: card(floor), tea: card(tea) };
        show({ ...OPEN_GALLERY, blueprints: 27 }, wing('2'));
        expect(roomRow('14')).toBe(before.row);
        expect(card(glass)).toBe(before.glass); // 25: still affordable
        expect(card(floor)).toBe(before.floor); // 35: still not
        expect(card(tea)).not.toBe(before.tea);
        expect(card(tea).className).toBe('project-card unaffordable');
    });

    test('focus on a replaced button goes to its successor, or else to the heading', () => {
        const [, , tea] = GALLERY_PROJECTS;
        show(OPEN_GALLERY, wing('2'));
        const add = card(tea).querySelector('button');
        add.focus();
        show({ ...OPEN_GALLERY, blueprints: 5 }, wing('2'));
        expect(card(tea).contains(add)).toBe(false);
        expect(document.activeElement).toBe(card(tea).querySelector('button'));

        // The key that added it may still be down: it must not press the link.
        show({ ...OPEN_GALLERY, active: [projectQuest(tea)] }, wing('2'));
        const link = card(tea).querySelector('a');
        expect(document.activeElement).toBe(link);
        expect(key(link, 'keydown', { repeat: true }).defaultPrevented).toBe(true);
        expect(key(link, 'keydown').defaultPrevented).toBe(false);

        show({ finished: clear('3') }, wing('2')); // locked: no projects
        expect(document.activeElement).toBe(heading());

        roomRow('15').focus();
        show({ finished: clear('3'), active: [challenge('15')] }, wing('2'));
        expect(document.activeElement).toBe(roomRow('15'));
        expect(text(roomRow('15'))).toContain('In ruins');
    });

    test('focus outside the panel stays there', () => {
        document.body.insertAdjacentHTML('beforeend', '<button type="button">Elsewhere</button>');
        const elsewhere = document.body.lastElementChild;
        show(OPEN_GALLERY, wing('2'));
        elsewhere.focus();
        show({}, wing('2'));
        show({}, WHOLE_LIBRARY);
        expect(document.activeElement).toBe(elsewhere);
    });
});

test('focus helpers: a row ignores the key that is still down, and a missing one gives the heading', () => {
    show();
    panel.focusWing('3');
    expect(document.activeElement).toBe(wingRow('3'));
    expect(key(wingRow('3'), 'keydown', { repeat: true }).defaultPrevented).toBe(true);
    panel.focusRoom('14');
    expect(document.activeElement).toBe(heading());
    show({}, wing('2'));
    panel.focusRoom('14');
    expect(document.activeElement).toBe(roomRow('14'));

    const scrolled = jest.fn();
    heading().scrollIntoView = scrolled;
    panel.focusHeading();
    expect(document.activeElement).toBe(heading());
    expect(scrolled).not.toHaveBeenCalled();
    panel.focusHeading({ scroll: true });
    expect(scrolled).toHaveBeenCalledWith({ block: 'nearest', behavior: 'instant' });
});

test('destroy() stops listening', () => {
    show();
    panel.destroy();
    click(wingRow('3'));
    expect(onGo).not.toHaveBeenCalled();
});
