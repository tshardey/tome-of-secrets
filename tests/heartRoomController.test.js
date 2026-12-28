/**
 * @jest-environment jsdom
 */
import fs from 'fs';
import path from 'path';
import { displayCalculationReceipt } from '../assets/js/character-sheet/ui.js';
import { HeartRoomController } from '../assets/js/controllers/HeartRoomController.js';
import { StateAdapter, STATE_EVENTS } from '../assets/js/character-sheet/stateAdapter.js';
import { createEmptyCharacterState, STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { dungeonRooms, heartRoom, restorationProjects } from '../assets/js/character-sheet/data.js';
import { characterState } from '../assets/js/character-sheet/state.js';
import { initializeRestorationSection } from '../assets/js/page-renderers/libraryRenderer.js';
import { RESTORATION_QUEST_TYPE } from '../assets/js/services/completionCore.js';
import { startRestorationProject } from '../assets/js/restoration/startProject.js';
import { createSprintSession } from '../assets/js/services/sprintSession.js';
import { readRunningSprint, writeRunningSprint } from '../assets/js/services/sprintStore.js';
import { initializeTabs, switchToTab } from '../assets/js/tabs.js';
import { toast } from '../assets/js/ui/toast.js';
import { createAtmosphericBuffViewModel } from '../assets/js/viewModels/atmosphericBuffViewModel.js';

const [DOORS, DESK, NOOK, CATALOG, LIGHT] = ['restore-grand-entrance', 'repair-front-desk',
    'create-cozy-nooks', 'restore-main-catalog', 'polish-grand-chandelier'];
const ALL = [DOORS, DESK, NOOK, CATALOG, LIGHT];
const nameOf = (id) => restorationProjects[id].name;

let stateAdapter, controller, session, background, scene, createScene, saveState, onQuestStarted, cameras, holding, select, picturesFail, missing, pageHidden;

const panel = () => document.querySelector('[data-tab-panel="heart"]');
const part = (name) => panel().querySelector(`[data-heart="${name}"]`);
const live = () => part('live').textContent;
const row = (id) => panel().querySelector(`.heart-project[data-project-id="${id}"]`);
const rowButton = (id) => row(id).querySelector('[aria-expanded]');
const detail = (id) => row(id).querySelector('.heart-project__detail');
const startButton = (id) => row(id).querySelector('[data-heart-start]');
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

const flush = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
/** Advance in small steps so the promises between two timers settle. */
const advance = async (ms) => {
    await flush();
    for (let left = ms; left > 0; left -= 100) {
        jest.advanceTimersByTime(Math.min(100, left));
        await flush();
    }
};
const runPlayback = () => advance(30000);

const open = () => switchToTab('heart');
/** How long the room is seen as it was before the first repair of a visit. */
const REST = 1600;
const openAtRest = async () => { open(); await advance(REST); };
const leave = () => switchToTab('restoration');
const complete = (...ids) => ids.forEach((id) => stateAdapter.completeRestorationProject(id));
const shown = () => stateAdapter.getRoomDecor().shownRepairs;
const camerasSeen = () => cameras;
const views = () => scene.show.mock.calls.map(([view]) => view);
const lastView = () => views().at(-1);
const repairedIn = (view) => view.projects.filter((p) => p.state === 'repaired').map((p) => p.id);
const holdSceneShow = () => { holding = []; };
const releaseSceneShow = () => { const held = holding; holding = null; held.forEach((resolve) => resolve()); };
const reduceMotion = () => { window.matchMedia = jest.fn(() => ({ matches: true })); };
const refuseWrites = () => {
    jest.spyOn(stateAdapter, 'markRepairsShown').mockReturnValue(null);
    jest.spyOn(stateAdapter, 'setRoomTheme').mockReturnValue(null);
};

/** Lock the phone, or switch to another tab. */
const setPageHidden = (hidden) => {
    pageHidden = hidden;
    document.dispatchEvent(new Event('visibilitychange'));
};

const receipt = () => document.querySelector('.calculation-receipt');
const closeReceipt = () => click(receipt().querySelector('.calculation-receipt__close'));
/** As QuestController.handleCompleteQuest: the receipt follows the completion in the same step. */
const completeWithReceipt = (id) => {
    complete(id);
    displayCalculationReceipt({ base: { xp: 15 }, final: { xp: 15 }, modifiers: [], items: [] });
};

/** What ui.buildAtmosphereRows() returns, for this test's own save. */
const buildAtmosphereRows = () => createAtmosphericBuffViewModel(stateAdapter.state, '', background);

/** Load the page: the sprint's session first, as character-sheet.js does. */
function mount() {
    session?.destroy();
    session = createSprintSession({ stateAdapter, getForcedBuffIds: () => [] });
    controller = new HeartRoomController(stateAdapter, document.querySelector('form'), {
        createScene, saveState, onQuestStarted, sprintSession: session, ui: { buildAtmosphereRows }
    });
    controller.initialize();
}

beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
    history.replaceState(null, '', '#restoration');
    loadHTML('_includes/character-sheet/tabs/heart.html');
    document.body.innerHTML = `<form><div data-tab-panel="restoration"></div>${document.body.innerHTML}</form>`;
    delete window.matchMedia;
    holding = null;
    picturesFail = false;
    missing = [];
    background = '';
    pageHidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => pageHidden });
    cameras = [];
    scene = {
        // The chandelier's show takes as long as the real one.
        show: jest.fn((_view, { lightChandelier = false } = {}) => {
            part('frame').classList.toggle('heart-frame--no-art', picturesFail);
            if (holding) return new Promise((resolve) => holding.push(resolve));
            return lightChandelier ? new Promise((resolve) => setTimeout(resolve, 5600)) : Promise.resolve();
        }),
        hasLoaded: jest.fn((layers) => !picturesFail && !layers.some((layer) => missing.includes(layer))),
        lookAt: jest.fn((name) => { cameras.push(name); }),
        destroy: jest.fn()
    };
    createScene = jest.fn(({ onSelect }) => { select = onSelect; return scene; });
    stateAdapter = new StateAdapter({ ...createEmptyCharacterState(), [STORAGE_KEYS.DUSTY_BLUEPRINTS]: 25 });
    saveState = jest.fn();
    onQuestStarted = jest.fn();
    initializeTabs();
    mount();
});

afterEach(() => {
    controller.destroy();
    session.destroy();
    jest.advanceTimersByTime(600); // ignorePointerClicks() lasts longer than a test's clock
    jest.restoreAllMocks();
    jest.useRealTimers();
    delete window.matchMedia;
    delete document.hidden;
});

describe('opening the room', () => {
    test('does not build the scene until the section opens', async () => {
        complete(DOORS);
        stateAdapter.addDustyBlueprints(5);
        expect(createScene).not.toHaveBeenCalled();
        open();
        expect(createScene).toHaveBeenCalledTimes(1);
        await runPlayback();
        leave();
        open();
        expect(createScene).toHaveBeenCalledTimes(1);
    });

    test('builds it at once when the page loads on the section', () => {
        controller.destroy();
        open();
        expect(createScene).not.toHaveBeenCalled();
        mount();
        expect(createScene).toHaveBeenCalledTimes(1);
    });

    test('choosing the section again while it is open restarts nothing', async () => {
        complete(DESK);
        open();
        await advance(500);
        open();
        await runPlayback();
        expect(cameras).toEqual(['desk', 'room']);
    });

    test('with nothing to play, the camera stays put and Skip stays hidden', async () => {
        open();
        await runPlayback();
        expect(cameras).toEqual([]);
        expect(scene.show).toHaveBeenCalledTimes(1);
        expect(part('skip').hidden).toBe(true);
        expect(live()).toBe('');
    });
});

describe('playback', () => {
    test('an existing save plays every earned repair once, in order', async () => {
        complete(DESK, NOOK);
        open();
        await runPlayback();
        expect(camerasSeen()).toEqual(['desk', 'nook', 'room']);
        expect(shown()).toEqual([DESK, NOOK]);
        leave();
        open();
        await runPlayback();
        expect(camerasSeen().filter((c) => c !== 'room')).toEqual(['desk', 'nook']);
    });

    test('nothing plays or is marked until the pictures are ready', async () => {
        complete(DESK);
        holdSceneShow();
        open();
        await advance(5000);
        expect(shown()).toEqual([]);
        expect(cameras).toEqual([]);
        expect(repairedIn(lastView())).toEqual([]);
        releaseSceneShow();
        await runPlayback();
        expect(shown()).toEqual([DESK]);
    });

    test('looks for 1000 ms, marks, fades, and moves on after 2200 ms', async () => {
        complete(DESK, NOOK);
        await openAtRest();
        await advance(900);
        expect(cameras).toEqual(['desk']);
        expect(shown()).toEqual([]);
        await advance(100);
        expect(shown()).toEqual([DESK]);
        expect(repairedIn(lastView())).toEqual([DESK]);
        await advance(2100);
        expect(cameras).toEqual(['desk']);
        await advance(100);
        expect(cameras).toEqual(['desk', 'nook']);
    });

    test('a repair is recorded before it fades in', async () => {
        complete(DESK);
        const recorded = [];
        const show = scene.show.getMockImplementation();
        scene.show.mockImplementation((...args) => { recorded.push([...shown()]); return show(...args); });
        open();
        await runPlayback();
        expect(recorded).toEqual([[], [DESK]]);
    });

    test('marking a repair does not redraw the room by itself', async () => {
        complete(DESK);
        open();
        await runPlayback();
        expect(scene.show).toHaveBeenCalledTimes(2);
    });

    test('the chandelier lights its candles and playback waits for them', async () => {
        complete(LIGHT, DESK);
        await openAtRest();
        await advance(1000);
        expect(scene.show.mock.calls.at(-1)[1]).toEqual({ lightChandelier: true });
        await advance(5500);
        expect(cameras).toEqual(['chandelier']);
        await advance(100);
        expect(cameras).toEqual(['chandelier', 'desk']);
        await runPlayback();
        expect(scene.show.mock.calls.filter(([, options]) => options?.lightChandelier)).toHaveLength(1);
    });

    test('a refused write still plays the room to the end', async () => {
        complete(DESK, NOOK);
        refuseWrites();
        open();
        await runPlayback();
        expect(cameras).toEqual(['desk', 'nook', 'room']);
        expect(repairedIn(lastView()).sort()).toEqual([DESK, NOOK].sort());
        expect(part('progress').textContent).toBe('2 of 5 projects repaired');
        expect(shown()).toEqual([]);
        // Remembered for this visit only: it may play again another day.
        leave();
        open();
        await runPlayback();
        expect(cameras.filter((c) => c === 'desk')).toHaveLength(2);
    });

    test('a state event during playback updates only the list', async () => {
        complete(DESK);
        await openAtRest();
        await advance(500);
        const calls = scene.show.mock.calls.length;
        click(rowButton(CATALOG));
        expect(detail(CATALOG).textContent).toContain('You need 10 more Dusty Blueprints.');
        stateAdapter.addDustyBlueprints(100);
        expect(startButton(CATALOG)).not.toBeNull();
        expect(scene.show).toHaveBeenCalledTimes(calls);
        await runPlayback();
        expect(lastView().selectedId).toBe(CATALOG);
    });

    test('a change that arrives as the last repair fades is drawn at the end', async () => {
        complete(NOOK);
        await openAtRest();
        await advance(2000);
        stateAdapter.addPassiveFamiliarSlot('s1');
        stateAdapter.setPassiveFamiliarSlotItem('s1', 'Tome-Bound Cat');
        expect(lastView().objects.has('cat-awake')).toBe(false);
        await runPlayback();
        expect(lastView().objects.has('cat-awake')).toBe(true);
    });

    test('a repair finished while the room is open plays there and then', async () => {
        open();
        await runPlayback();
        complete(DOORS);
        expect(detail(DOORS).textContent).toContain('Finished. Watch the room.');
        await runPlayback();
        expect(cameras).toEqual(['entrance', 'room']);
        expect(shown()).toEqual([DOORS]);
    });

    test('a repair finished under the reward receipt waits for it to close, then plays once', async () => {
        open();
        await runPlayback();
        const mark = jest.spyOn(stateAdapter, 'markRepairsShown');
        completeWithReceipt(DOORS);
        await advance(9000);
        expect(receipt()).not.toBeNull();
        expect(mark).not.toHaveBeenCalled();
        expect(cameras).toEqual([]);
        expect(views().flatMap(repairedIn)).toEqual([]);
        expect(part('skip').hidden).toBe(true);
        expect(detail(DOORS).textContent).toContain('Finished. Watch the room.');
        closeReceipt();
        await runPlayback();
        expect(cameras).toEqual(['entrance', 'room']);
        expect(shown()).toEqual([DOORS]);
        expect(mark).toHaveBeenCalledTimes(1);
    });

    test('the receipt closing by itself starts the repair too', async () => {
        open();
        await runPlayback();
        completeWithReceipt(DOORS);
        await advance(10000);
        expect(receipt()).toBeNull();
        expect(cameras).toEqual(['entrance']);
        await runPlayback();
        expect(shown()).toEqual([DOORS]);
    });

    test('leaving before the receipt closes keeps the repair for the next visit', async () => {
        open();
        await runPlayback();
        completeWithReceipt(DOORS);
        await advance(500);
        leave();
        closeReceipt();
        await runPlayback();
        expect(shown()).toEqual([]);
        expect(cameras).toEqual([]);
        open();
        await runPlayback();
        expect(cameras).toEqual(['entrance', 'room']);
        expect(shown()).toEqual([DOORS]);
    });

    test('with two receipts up, playback waits for the last one', async () => {
        open();
        await runPlayback();
        completeWithReceipt(DOORS);
        completeWithReceipt(DESK);
        closeReceipt();
        await advance(3000);
        expect(shown()).toEqual([]);
        closeReceipt();
        await runPlayback();
        expect(shown()).toEqual([DOORS, DESK]);
    });

    test('a receipt that opens while the camera rests on a piece holds that repair', async () => {
        complete(DESK);
        await openAtRest();
        await advance(500);
        completeWithReceipt(DOORS);
        await advance(5000);
        expect(shown()).toEqual([]);
        expect(part('skip').hidden).toBe(true);
        closeReceipt();
        await runPlayback();
        expect(shown()).toEqual([DESK, DOORS]);
        expect(cameras).toEqual(['desk', 'entrance', 'room']);
    });

    test('with reduced motion the receipt is waited for as well', async () => {
        reduceMotion();
        open();
        await flush();
        completeWithReceipt(DOORS);
        await advance(500);
        expect(shown()).toEqual([]);
        expect(live()).toBe('');
        closeReceipt();
        await flush();
        expect(shown()).toEqual([DOORS]);
        expect(live()).toBe(`Repaired: ${nameOf(DOORS)}.`);
    });

    test('a repair another tab records during playback does not play here', async () => {
        complete(DESK, NOOK);
        await openAtRest();
        await advance(1500);
        const stored = JSON.parse(localStorage.getItem(STORAGE_KEYS.ROOM_DECOR));
        localStorage.setItem(STORAGE_KEYS.ROOM_DECOR, JSON.stringify({ ...stored, shownRepairs: [...stored.shownRepairs, NOOK] }));
        await runPlayback();
        expect(cameras).toEqual(['desk', 'room']);
        expect(shown()).toEqual([DESK, NOOK]);
        expect(repairedIn(lastView()).sort()).toEqual([DESK, NOOK].sort());
    });

    test('a repair finished during playback joins the end of it', async () => {
        complete(DESK);
        await openAtRest();
        await advance(500);
        complete(DOORS);
        await runPlayback();
        expect(cameras).toEqual(['desk', 'entrance', 'room']);
        expect(shown()).toEqual([DESK, DOORS]);
    });
});

describe('the room at rest before the first repair', () => {
    test('the camera waits, and nothing is marked, drawn or announced', async () => {
        complete(DOORS, DESK);
        stateAdapter.markRepairsShown([DOORS]);
        open();
        await advance(REST - 100);
        expect(cameras).toEqual([]);
        expect(shown()).toEqual([DOORS]);
        expect(scene.show).toHaveBeenCalledTimes(1);
        expect(repairedIn(lastView())).toEqual([DOORS]);
        expect(live()).toBe('');
        await advance(100);
        expect(cameras).toEqual(['desk']);
        await advance(900);
        expect(shown()).toEqual([DOORS]);
        await advance(100);
        expect(shown()).toEqual([DOORS, DESK]);
    });

    test('it is counted from when the pictures are ready', async () => {
        complete(DESK);
        holdSceneShow();
        open();
        await advance(5000);
        expect(part('skip').hidden).toBe(true);
        releaseSceneShow();
        await advance(REST - 100);
        expect(cameras).toEqual([]);
        await advance(100);
        expect(cameras).toEqual(['desk']);
    });

    test('only the first repair of a visit waits', async () => {
        complete(DESK, NOOK);
        await openAtRest();
        await advance(1000 + 2200);
        expect(cameras).toEqual(['desk', 'nook']);
    });

    test('leaving during it stops everything and keeps every repair', async () => {
        complete(DESK, NOOK);
        open();
        await advance(REST - 100);
        leave();
        await runPlayback();
        expect(cameras).toEqual([]);
        expect(shown()).toEqual([]);
        expect(scene.show).toHaveBeenCalledTimes(1);
        expect(part('skip').hidden).toBe(true);
        await openAtRest();
        expect(cameras).toEqual(['desk']);
    });

    test('coming back starts a new rest', async () => {
        complete(DESK);
        open();
        await advance(REST - 100);
        leave();
        open();
        await advance(REST - 100); // the first visit's rest ended in here
        expect(cameras).toEqual([]);
        await advance(100);
        expect(cameras).toEqual(['desk']);
    });

    test('Skip is offered during it and shows everything', async () => {
        complete(DESK, NOOK);
        open();
        await flush();
        expect(part('skip').hidden).toBe(false);
        expect(part('look').hidden).toBe(true);
        click(part('skip'));
        expect(shown()).toEqual([DESK, NOOK]);
        expect(repairedIn(lastView()).sort()).toEqual([DESK, NOOK].sort());
        expect(live()).toBe(`Repaired: ${nameOf(DESK)}, ${nameOf(NOOK)}.`);
        const calls = scene.show.mock.calls.length;
        await runPlayback();
        expect(cameras).toEqual([]);
        expect(scene.show).toHaveBeenCalledTimes(calls);
        expect(part('skip').hidden).toBe(true);
    });

    test('Skip is not offered under a receipt that is already open', async () => {
        completeWithReceipt(DESK);
        open();
        await advance(REST + 1000);
        expect(part('skip').hidden).toBe(true);
        expect(shown()).toEqual([]);
        closeReceipt();
        await flush();
        expect(cameras).toEqual(['desk']);
    });

    test('a repair finished with the room open and at rest does not wait for it', async () => {
        open();
        await runPlayback();
        completeWithReceipt(DOORS);
        await advance(500);
        closeReceipt();
        await flush();
        expect(cameras).toEqual(['entrance']);
        await advance(1000);
        expect(shown()).toEqual([DOORS]);
    });

    test('reduced motion does not wait', async () => {
        reduceMotion();
        complete(DESK);
        open();
        await flush();
        expect(shown()).toEqual([DESK]);
    });

    test('without pictures there is no wait and no playback', async () => {
        picturesFail = true;
        complete(DESK);
        open();
        await flush();
        expect(row(DESK).dataset.state).toBe('repaired');
        expect(part('skip').hidden).toBe(true);
        await runPlayback();
        expect(cameras).toEqual([]);
        expect(shown()).toEqual([]);
    });
});

describe('leaving and coming back', () => {
    test('leaving after the first repair keeps the second for next time', async () => {
        complete(DESK, NOOK);
        await openAtRest();
        await advance(1000);
        leave();
        await runPlayback();
        expect(shown()).toEqual([DESK]);
        expect(cameras.at(-1)).toBe('room');
        open();
        await runPlayback();
        expect(cameras).toEqual(['desk', 'room', 'nook', 'room']);
        expect(shown()).toEqual([DESK, NOOK]);
    });

    test('leaving before the pictures load plays nothing', async () => {
        complete(DESK);
        holdSceneShow();
        open();
        leave();
        releaseSceneShow();
        await runPlayback();
        expect(shown()).toEqual([]);
        expect(cameras).toEqual([]);
    });

    test('a timer from an earlier visit does nothing after leaving and coming back', async () => {
        complete(DESK, NOOK);
        await openAtRest();
        await advance(900);
        leave();
        open();
        await advance(100); // the first visit's timer fires here
        expect(shown()).toEqual([]);
        await advance(REST + 800);
        expect(shown()).toEqual([]);
        await advance(100);
        expect(shown()).toEqual([DESK]);
        await runPlayback();
        expect(cameras).toEqual(['desk', 'room', 'desk', 'nook', 'room']);
    });

    test('a reload mid-playback leaves the rest, and nothing plays twice', async () => {
        complete(DESK, NOOK);
        await openAtRest();
        await advance(1000);
        controller.destroy();
        await runPlayback();
        cameras.length = 0;
        mount();
        await runPlayback();
        expect(cameras).toEqual(['nook', 'room']);
    });

    test('a repair finished while elsewhere plays on the next visit', async () => {
        open();
        leave();
        complete(DOORS);
        await runPlayback();
        expect(cameras).toEqual([]);
        open();
        await runPlayback();
        expect(cameras).toEqual(['entrance', 'room']);
    });

    test('state changes draw nothing while the section is hidden', async () => {
        open();
        await runPlayback();
        leave();
        const calls = scene.show.mock.calls.length;
        const before = part('projects').innerHTML;
        complete(DOORS);
        stateAdapter.addDustyBlueprints(100);
        stateAdapter.setRoomTheme('light');
        await runPlayback();
        expect(scene.show).toHaveBeenCalledTimes(calls);
        expect(part('projects').innerHTML).toBe(before);
    });
});

describe('Skip and reduced motion', () => {
    test('Skip shows and records everything', async () => {
        complete(DESK, NOOK);
        await openAtRest();
        await advance(100);
        expect(part('skip').hidden).toBe(false);
        click(part('skip'));
        expect(shown()).toEqual([DESK, NOOK]);
        expect(part('skip').hidden).toBe(true);
        expect(cameras.at(-1)).toBe('room');
        expect(repairedIn(lastView()).sort()).toEqual([DESK, NOOK].sort());
        expect(live()).toBe(`Repaired: ${nameOf(DESK)}, ${nameOf(NOOK)}.`);
        const calls = scene.show.mock.calls.length;
        await runPlayback();
        expect(scene.show).toHaveBeenCalledTimes(calls);
        expect(cameras).toEqual(['desk', 'room']);
    });

    test('Skip during the last fade just ends it', async () => {
        complete(DESK);
        await openAtRest();
        await advance(1100);
        const mark = jest.spyOn(stateAdapter, 'markRepairsShown');
        click(part('skip'));
        expect(mark).not.toHaveBeenCalled();
        expect(cameras).toEqual(['desk', 'room']);
        expect(live()).toBe(`Repaired: ${nameOf(DESK)}.`);
    });

    test('Skip with refused writes still shows the final room', async () => {
        complete(DESK, NOOK);
        refuseWrites();
        await openAtRest();
        await advance(100);
        click(part('skip'));
        expect(repairedIn(lastView())).toHaveLength(2);
        await runPlayback();
        expect(cameras).toEqual(['desk', 'room']);
    });

    test('focus on Skip moves on when Skip goes away', async () => {
        complete(DESK);
        await openAtRest();
        await advance(100);
        part('skip').focus();
        await runPlayback();
        expect(part('skip').hidden).toBe(true);
        expect(document.activeElement).toBe(part('look'));
    });

    test('reduced motion shows everything at once and announces it', async () => {
        reduceMotion();
        complete(DESK, NOOK);
        open();
        await flush();
        expect(shown()).toEqual([DESK, NOOK]);
        expect(repairedIn(lastView())).toHaveLength(2);
        expect(live()).toBe(`Repaired: ${nameOf(DESK)}, ${nameOf(NOOK)}.`);
        expect(cameras).toEqual([]);
        expect(part('skip').hidden).toBe(true);
    });

    test('reduced motion with nothing new writes nothing', async () => {
        reduceMotion();
        const mark = jest.spyOn(stateAdapter, 'markRepairsShown');
        open();
        await flush();
        expect(mark).not.toHaveBeenCalled();
        expect(live()).toBe('');
    });

    test('each repair is announced as it plays', async () => {
        complete(DESK, NOOK);
        await openAtRest();
        await advance(900);
        expect(live()).toBe('');
        await advance(100);
        expect(live()).toBe('Repaired: Repair the Front Desk.');
        await advance(3200);
        expect(live()).toBe('Repaired: Create Cozy Reading Nooks.');
    });
});

describe('during the chandelier lighting', () => {
    beforeEach(async () => {
        complete(LIGHT);
        await openAtRest();
        await advance(1300);
        expect(scene.show.mock.calls.at(-1)[1]).toEqual({ lightChandelier: true });
    });

    test('Skip redraws the final room, which ends the candles', async () => {
        const calls = scene.show.mock.calls.length;
        click(part('skip'));
        expect(scene.show).toHaveBeenCalledTimes(calls + 1);
        expect(scene.show.mock.calls.at(-1)[1]).toBeUndefined();
        expect(repairedIn(lastView())).toEqual([LIGHT]);
        expect(cameras).toEqual(['chandelier', 'room']);
        expect(part('skip').hidden).toBe(true);
        await runPlayback();
        expect(scene.show).toHaveBeenCalledTimes(calls + 1);
    });

    test('leaving resets the camera, and the lighting does not play again', async () => {
        const calls = scene.show.mock.calls.length;
        leave();
        await runPlayback();
        expect(cameras).toEqual(['chandelier', 'room']);
        expect(scene.show).toHaveBeenCalledTimes(calls);
        open();
        await runPlayback();
        expect(cameras).toEqual(['chandelier', 'room']);
        expect(scene.show.mock.calls.at(-1)[1]).toBeUndefined();
        expect(repairedIn(lastView())).toEqual([LIGHT]);
    });

    test('a theme change redraws at once and playback still ends on the room', async () => {
        click(part('theme'));
        expect(lastView().theme).toBe('light');
        expect(repairedIn(lastView())).toEqual([LIGHT]);
        await runPlayback();
        expect(cameras).toEqual(['chandelier', 'room']);
        expect(part('skip').hidden).toBe(true);
    });
});

describe('when the pictures do not load', () => {
    const failFirstVisit = async (...ids) => {
        picturesFail = true;
        complete(...ids);
        open();
        await runPlayback();
    };

    test('nothing plays or is saved, and the repairs count for this visit only', async () => {
        const mark = jest.spyOn(stateAdapter, 'markRepairsShown');
        await failFirstVisit(...ALL);
        expect(mark).not.toHaveBeenCalled();
        expect(shown()).toEqual([]);
        expect(cameras).toEqual([]);
        expect(live()).toBe('');
        expect(part('skip').hidden).toBe(true);
        expect(part('look').hidden).toBe(false);
        expect(part('frame').classList.contains('heart-frame--no-art')).toBe(true);
        expect(part('progress').textContent).toBe('5 of 5 projects repaired');
        ALL.forEach((id) => expect(row(id).dataset.state).toBe('repaired'));
        expect(repairedIn(lastView())).toEqual(ALL);
    });

    test('they play on the next visit whose pictures load', async () => {
        await failFirstVisit(...ALL);
        leave();
        picturesFail = false;
        open();
        await runPlayback();
        expect(cameras).toEqual(['entrance', 'desk', 'nook', 'catalog', 'chandelier', 'room']);
        expect(shown()).toEqual(ALL);
    });

    test('with reduced motion nothing is saved or announced either', async () => {
        reduceMotion();
        await failFirstVisit(DESK);
        expect(shown()).toEqual([]);
        expect(live()).toBe('');
        expect(row(DESK).dataset.state).toBe('repaired');
    });

    test('pictures that fail later stop nothing, but the repairs they hide are not saved', async () => {
        complete(DESK, NOOK);
        await openAtRest();
        await advance(1500);
        picturesFail = true;
        await runPlayback();
        expect(shown()).toEqual([DESK]);
        expect(part('progress').textContent).toBe('2 of 5 projects repaired');
        expect(cameras.at(-1)).toBe('room');
    });
});

describe('when only some pictures load', () => {
    const everyPieceMissing = ['doors', 'desk', 'nook', 'hearth', 'catalog', 'chandelier'];

    test('the repair without its picture is not saved or announced, and plays next visit', async () => {
        complete(...ALL);
        missing = ['nook'];
        const said = [];
        new MutationObserver(() => { if (live()) said.push(live()); }).observe(part('live'), { childList: true });
        open();
        await runPlayback();
        expect(shown()).toEqual([DOORS, DESK, CATALOG, LIGHT]);
        expect(said).toEqual([DOORS, DESK, CATALOG, LIGHT].map((id) => `Repaired: ${nameOf(id)}.`));
        expect(cameras).toEqual(['entrance', 'desk', 'catalog', 'chandelier', 'room']);
        expect(repairedIn(lastView())).toEqual(ALL); // drawn as far as it can be

        leave();
        missing = [];
        cameras.length = 0;
        open();
        await runPlayback();
        expect(cameras).toEqual(['nook', 'room']);
        expect(shown()).toEqual([DOORS, DESK, CATALOG, LIGHT, NOOK]);
    });

    test('every layer a repair adds counts, not only its own piece', async () => {
        complete(DOORS, DESK);
        missing = ['floor']; // comes with the second repair
        open();
        await runPlayback();
        expect(shown()).toEqual([DOORS]);
    });

    test('with only the ruins loaded, none is saved and the camera stays put', async () => {
        complete(...ALL);
        missing = everyPieceMissing;
        open();
        await runPlayback();
        expect(shown()).toEqual([]);
        expect(live()).toBe('');
        expect(cameras).toEqual([]);
        expect(part('progress').textContent).toBe('5 of 5 projects repaired');
        expect(part('skip').hidden).toBe(true);
    });

    test('a picture lost while the camera looks at the piece holds that repair too', async () => {
        complete(DESK);
        await openAtRest();
        await advance(500);
        missing = ['desk'];
        await runPlayback();
        expect(shown()).toEqual([]);
        expect(cameras).toEqual(['desk', 'room']);
    });

    test('reduced motion checks each repair', async () => {
        reduceMotion();
        complete(...ALL);
        missing = ['desk'];
        open();
        await flush();
        expect(shown()).toEqual([DOORS, NOOK, CATALOG, LIGHT]);
        expect(live()).toBe(`Repaired: ${[DOORS, NOOK, CATALOG, LIGHT].map(nameOf).join(', ')}.`);
        expect(repairedIn(lastView())).toEqual(ALL);
    });

    test('reduced motion with only the ruins loaded saves and says nothing', async () => {
        reduceMotion();
        complete(...ALL);
        missing = everyPieceMissing;
        const mark = jest.spyOn(stateAdapter, 'markRepairsShown');
        open();
        await flush();
        expect(mark).not.toHaveBeenCalled();
        expect(live()).toBe('');
        expect(repairedIn(lastView())).toEqual(ALL);
    });

    test('Skip saves them all: the player chose it', async () => {
        complete(...ALL);
        missing = everyPieceMissing;
        open();
        await flush();
        click(part('skip'));
        expect(shown()).toEqual(ALL);
    });
});

describe('while the page is hidden', () => {
    test('nothing starts until it is visible, and the rest is counted from then', async () => {
        complete(DESK);
        pageHidden = true;
        open();
        await runPlayback();
        expect(scene.lookAt).not.toHaveBeenCalled();
        expect(shown()).toEqual([]);
        document.dispatchEvent(new Event('visibilitychange')); // still hidden
        await runPlayback();
        expect(scene.lookAt).not.toHaveBeenCalled();
        setPageHidden(false);
        await advance(REST - 100);
        expect(cameras).toEqual([]);
        await runPlayback();
        expect(cameras).toEqual(['desk', 'room']);
        expect(shown()).toEqual([DESK]);
    });

    test('the picture is not drawn before then, since a hidden page never finishes loading it', async () => {
        pageHidden = true;
        open();
        await runPlayback();
        expect(scene.show).not.toHaveBeenCalled();
        setPageHidden(false);
        await flush();
        expect(scene.show).toHaveBeenCalledTimes(1);
    });

    test('the first picture shows what another tab saved meanwhile', async () => {
        complete(DESK, NOOK);
        pageHidden = true;
        open();
        await flush();
        const stored = stateAdapter.getRoomDecor();
        expect(stored.theme).toBe('dark');
        localStorage.setItem(STORAGE_KEYS.ROOM_DECOR, JSON.stringify({ ...stored, theme: 'light', shownRepairs: [DESK] }));
        setPageHidden(false);
        await runPlayback();
        expect(views()[0].theme).toBe('light');
        expect(repairedIn(views()[0])).toEqual([DESK]);
        expect(cameras).toEqual(['nook', 'room']);
        expect(shown()).toEqual([DESK, NOOK]);
    });

    test('a fading repair finishes and the next one waits', async () => {
        complete(DESK, NOOK);
        await openAtRest();
        await advance(1500);
        setPageHidden(true);
        await runPlayback();
        expect(shown()).toEqual([DESK]);
        expect(cameras).toEqual(['desk']);
        setPageHidden(false);
        await runPlayback();
        expect(shown()).toEqual([DESK, NOOK]);
        expect(cameras).toEqual(['desk', 'nook', 'room']);
    });

    test('hidden while the camera looks at a piece, that repair waits and gets its look again', async () => {
        complete(DESK);
        await openAtRest();
        await advance(500);
        setPageHidden(true);
        await runPlayback();
        expect(shown()).toEqual([]);
        setPageHidden(false);
        await advance(900);
        expect(shown()).toEqual([]);
        await advance(100);
        expect(shown()).toEqual([DESK]);
    });

    test('leaving while hidden cancels it, and removes the listener', async () => {
        const [added, removed] = ['addEventListener', 'removeEventListener'].map((name) => jest.spyOn(document, name));
        const listeners = (spy) => spy.mock.calls.filter(([type]) => type === 'visibilitychange').map(([, fn]) => fn);
        complete(DESK);
        pageHidden = true;
        open();
        await advance(500);
        leave();
        expect(listeners(added)).toHaveLength(1);
        expect(listeners(removed)).toEqual(listeners(added));
        setPageHidden(false);
        await runPlayback();
        expect(cameras).toEqual([]);
        expect(shown()).toEqual([]);
    });

    test('so does destroy()', async () => {
        const remove = jest.spyOn(document, 'removeEventListener');
        complete(DESK);
        pageHidden = true;
        open();
        await flush();
        controller.destroy();
        expect(remove).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
        setPageHidden(false);
        await runPlayback();
        expect(shown()).toEqual([]);
    });

    test('a receipt that closes itself while hidden still leaves the repair waiting', async () => {
        open();
        await runPlayback();
        completeWithReceipt(DOORS);
        setPageHidden(true);
        await runPlayback();
        expect(receipt()).toBeNull();
        expect(shown()).toEqual([]);
        setPageHidden(false);
        await runPlayback();
        expect(shown()).toEqual([DOORS]);
    });

    test('reduced motion waits as well', async () => {
        reduceMotion();
        complete(DESK);
        pageHidden = true;
        open();
        await runPlayback();
        expect(shown()).toEqual([]);
        expect(live()).toBe('');
        setPageHidden(false);
        await flush();
        expect(shown()).toEqual([DESK]);
    });
});

describe('the project list', () => {
    const inProgress = (id) => stateAdapter.addActiveQuests([{ type: RESTORATION_QUEST_TYPE, restorationData: { projectId: id } }]);

    test('lists the five projects and how many are repaired', async () => {
        complete(DOORS, DESK);
        open();
        expect([...panel().querySelectorAll('.heart-project')].map((li) => li.dataset.projectId)).toEqual(ALL);
        expect(part('progress').textContent).toBe('0 of 5 projects repaired');
        await runPlayback();
        expect(part('progress').textContent).toBe('2 of 5 projects repaired');
    });

    test('a row opens and closes its description, prompt and reward', () => {
        open();
        expect(rowButton(DOORS).getAttribute('aria-expanded')).toBe('false');
        expect(detail(DOORS).hidden).toBe(true);
        click(rowButton(DOORS));
        expect(rowButton(DOORS).getAttribute('aria-expanded')).toBe('true');
        expect(detail(DOORS).hidden).toBe(false);
        const { description, completionPrompt } = restorationProjects[DOORS];
        expect(detail(DOORS).textContent).toContain(description);
        expect(detail(DOORS).textContent).toContain(`To complete: ${completionPrompt}`);
        expect(detail(DOORS).textContent).toContain('Unlocks: Unlock a display slot');
        // One open at a time.
        click(rowButton(LIGHT));
        expect(detail(DOORS).hidden).toBe(true);
        expect(detail(LIGHT).textContent).toContain('Unlocks: Unlock an adoption slot');
        click(rowButton(LIGHT));
        expect(rowButton(LIGHT).getAttribute('aria-expanded')).toBe('false');
        expect(lastView().selectedId).toBeNull();
    });

    test('ready offers Start this repair', () => {
        open();
        expect(startButton(DESK).textContent).toBe('Start this repair');
        expect(rowButton(DESK).textContent).toContain('25 blueprints');
    });

    test('short says how many blueprints are missing', () => {
        open();
        expect(detail(CATALOG).textContent).toContain('You need 10 more Dusty Blueprints.');
        expect(startButton(CATALOG)).toBeNull();
    });

    test('one missing blueprint is singular', () => {
        stateAdapter.addDustyBlueprints(9);
        open();
        expect(detail(CATALOG).textContent).toContain('You need 1 more Dusty Blueprint.');
    });

    test('rows name the detail they open, and repairs are announced politely', () => {
        open();
        ALL.forEach((id) => expect(rowButton(id).getAttribute('aria-controls')).toBe(detail(id).id));
        expect(new Set(ALL.map((id) => detail(id).id)).size).toBe(5);
        expect(part('live').getAttribute('aria-live')).toBe('polite');
    });

    test('waiting says to watch the room, then becomes repaired', async () => {
        complete(DESK);
        open();
        expect(detail(DESK).textContent).toContain('Finished. Watch the room.');
        expect(startButton(DESK)).toBeNull();
        await runPlayback();
        expect(detail(DESK).textContent).not.toContain('Finished.');
        expect(detail(DESK).textContent).toMatch(/Repaired$/);
        expect(startButton(DESK)).toBeNull();
    });

    test('a project in progress links to Quests', () => {
        inProgress(DOORS);
        open();
        const link = detail(DOORS).querySelector('a[data-nav-section="quests"]');
        expect(link.getAttribute('href')).toBe('#quests');
        expect(link.textContent).toBe('See it in Quests');
        expect(detail(DOORS).textContent).toContain('In progress');
        expect(startButton(DOORS)).toBeNull();
    });

    test('selecting an outline opens and scrolls to its row', async () => {
        const scrolled = [];
        const spy = jest.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function record() { scrolled.push(this); });
        open();
        await runPlayback();
        select(NOOK);
        expect(rowButton(NOOK).getAttribute('aria-expanded')).toBe('true');
        expect(detail(NOOK).hidden).toBe(false);
        expect(scrolled).toEqual([row(NOOK)]);
        expect(lastView().selectedId).toBe(NOOK);
        select(NOOK); // picking it again keeps it open
        expect(rowButton(NOOK).getAttribute('aria-expanded')).toBe('true');
        spy.mockRestore();
    });

    test('updating the list keeps keyboard focus', () => {
        open();
        rowButton(DESK).focus();
        const focused = document.activeElement;
        stateAdapter.addDustyBlueprints(100);
        inProgress(DESK);
        expect(document.activeElement).toBe(focused);
        expect(focused.isConnected).toBe(true);
    });

    test.each([
        ['equipped items', STATE_EVENTS.EQUIPPED_ITEMS_CHANGED],
        ['display slots', STATE_EVENTS.PASSIVE_ITEM_SLOTS_CHANGED],
        ['adoption slots', STATE_EVENTS.PASSIVE_FAMILIAR_SLOTS_CHANGED],
        ['active quests', STATE_EVENTS.ACTIVE_ASSIGNMENTS_CHANGED],
        ['blueprints', STATE_EVENTS.DUSTY_BLUEPRINTS_CHANGED],
        ['completed projects', STATE_EVENTS.COMPLETED_RESTORATION_PROJECTS_CHANGED],
        ['room decor', STATE_EVENTS.ROOM_DECOR_CHANGED],
        ['atmospheres', STATE_EVENTS.ATMOSPHERIC_BUFFS_CHANGED],
        ['reading sprints', STATE_EVENTS.READING_SPRINTS_CHANGED],
        ['books', STATE_EVENTS.BOOKS_CHANGED]
    ])('redraws the room when %s change', async (_name, event) => {
        open();
        await runPlayback();
        const calls = scene.show.mock.calls.length;
        stateAdapter.emit(event);
        expect(scene.show).toHaveBeenCalledTimes(calls + 1);
    });

    test('nothing reaches the page unescaped', async () => {
        const project = restorationProjects[DOORS];
        const original = { ...project };
        Object.assign(project, {
            name: 'Doors <img src=x onerror=alert(1)>', description: '<b>bold</b>',
            completionPrompt: '<i>read</i>', reward: { type: 'special', description: '<u>gift</u>' }
        });
        try {
            complete(DOORS);
            open();
            expect(row(DOORS).querySelector('img, b, i, u')).toBeNull();
            expect(rowButton(DOORS).textContent).toContain('Doors <img src=x onerror=alert(1)>');
            expect(detail(DOORS).textContent).toContain('<u>gift</u>');
            await runPlayback();
            expect(live()).toContain('<img src=x');
            expect(part('live').children).toHaveLength(0);
        } finally {
            Object.assign(project, original);
        }
    });

    test('every button is type="button", so none submits the sheet', () => {
        open();
        const buttons = [...panel().querySelectorAll('button')];
        expect(buttons.length).toBeGreaterThanOrEqual(9);
        buttons.forEach((button) => expect(button.getAttribute('type')).toBe('button'));
    });
});

describe('Start this repair', () => {
    const quests = () => stateAdapter.getActiveAssignments().filter((q) => q.type === RESTORATION_QUEST_TYPE);

    test('adds the quest, saves and calls onQuestStarted once', () => {
        open();
        const button = startButton(DESK);
        click(button);
        click(button);
        expect(quests()).toHaveLength(1);
        expect(quests()[0].restorationData.projectId).toBe(DESK);
        expect(saveState).toHaveBeenCalledTimes(1);
        expect(onQuestStarted).toHaveBeenCalledTimes(1);
        expect(detail(DESK).textContent).toContain('In progress');
        // Blueprints are spent when the quest is finished, not here.
        expect(stateAdapter.getDustyBlueprints()).toBe(25);
        expect(stateAdapter.getCompletedRestorationProjects()).toEqual([]);
    });

    test('a refused start shows the shared message and adds nothing', () => {
        const error = jest.spyOn(toast, 'error').mockImplementation(() => {});
        open();
        // The blueprints went elsewhere without the room hearing of it.
        stateAdapter.state[STORAGE_KEYS.DUSTY_BLUEPRINTS] = 5;
        click(startButton(DESK));
        expect(error).toHaveBeenCalledWith('You need 20 more Dusty Blueprints to start this project. (Cost: 25, You have: 5)');
        expect(quests()).toHaveLength(0);
        expect(saveState).not.toHaveBeenCalled();
        expect(onQuestStarted).not.toHaveBeenCalled();
    });

    test('a quest started from the wing panel leaves no Start button here', () => {
        open();
        startRestorationProject({ projectId: DOORS, stateAdapter });
        expect(startButton(DOORS)).toBeNull();
    });
});

describe('theme and camera controls', () => {
    test('switching theme saves it', async () => {
        open();
        await runPlayback();
        expect(part('theme').textContent).toBe('Light theme');
        click(part('theme'));
        expect(stateAdapter.getRoomDecor().theme).toBe('light');
        expect(part('theme').textContent).toBe('Dark theme');
        expect(lastView().theme).toBe('light');
        click(part('theme'));
        expect(lastView().theme).toBe('dark');
    });

    test('a theme that cannot be saved still changes the room for this visit', async () => {
        refuseWrites();
        open();
        await runPlayback();
        click(part('theme'));
        expect(lastView().theme).toBe('light');
        expect(part('theme').textContent).toBe('Dark theme');
        leave();
        open();
        expect(lastView().theme).toBe('dark');
    });

    test('switching theme during playback shows at once and reveals no repair early', async () => {
        complete(DESK, NOOK);
        await openAtRest();
        await advance(500);
        click(part('theme'));
        expect(lastView().theme).toBe('light');
        expect(repairedIn(lastView())).toEqual([]);
        await runPlayback();
        expect(cameras).toEqual(['desk', 'nook', 'room']);
        expect(lastView().theme).toBe('light');
    });

    test('Look closer goes to the nook and Whole room comes back', async () => {
        open();
        await runPlayback();
        expect(part('look').textContent).toBe('Look closer');
        click(part('look'));
        expect(cameras).toEqual(['nook']);
        expect(part('look').textContent).toBe('Whole room');
        click(part('look'));
        expect(cameras).toEqual(['nook', 'room']);
        click(part('look'));
        leave();
        expect(cameras.at(-1)).toBe('room');
        expect(part('look').textContent).toBe('Look closer');
    });

    test('Skip stands in for Look closer while playback has the camera', async () => {
        complete(DESK);
        await openAtRest();
        await advance(100);
        expect(part('look').hidden).toBe(true);
        await runPlayback();
        expect(part('look').hidden).toBe(false);
        expect(part('look').textContent).toBe('Look closer');
    });

    test('every project names a camera that exists', () => {
        open();
        lastView().projects.forEach(({ camera }) => expect(heartRoom.cameras).toHaveProperty(camera));
    });
});

test('destroy() stops listening to the save', async () => {
    open();
    await runPlayback();
    controller.destroy();
    const calls = scene.show.mock.calls.length;
    const before = part('projects').innerHTML;
    stateAdapter.addDustyBlueprints(100);
    stateAdapter.setRoomTheme('light');
    expect(scene.show).toHaveBeenCalledTimes(calls);
    expect(part('projects').innerHTML).toBe(before);
    expect(scene.destroy).toHaveBeenCalledTimes(1);
});

describe('ways in and out', () => {
    test('Back to Restoration goes to that section', () => {
        const back = [...panel().querySelectorAll('a')].find((a) => a.textContent === 'Back to Restoration');
        expect(back.getAttribute('href')).toMatch(/\/character-sheet\.html#restoration$/);
        open();
        click(back);
        expect(document.body.dataset.section).toBe('restoration');
    });

    test('Restoration links to the room from its header and from wing 6 only', () => {
        // Every dungeon room cleared, so all six wings open.
        characterState[STORAGE_KEYS.COMPLETED_QUESTS] = Object.entries(dungeonRooms).flatMap(([roomNumber, room]) => [
            { type: '♠ Dungeon Crawl', roomNumber, isEncounter: false },
            ...(room.encountersDetailed || []).slice(0, 1).map(({ name }) => ({ type: '♠ Dungeon Crawl', roomNumber, isEncounter: true, encounterName: name }))
        ]);
        loadHTML('_includes/character-sheet/tabs/restoration.html');
        const root = document.querySelector('[data-tab-panel="restoration"]');
        const section = initializeRestorationSection({ root, stateAdapter });
        try {
            const header = root.querySelector('.library-header a[data-nav-section="heart"]');
            expect(header.textContent).toBe('Enter the room');
            expect(header.getAttribute('href')).toMatch(/\/character-sheet\.html#heart$/);
            const wingsWithLink = ['1', '2', '3', '4', '5', '6'].filter((id) => {
                click(root.querySelector(`.wing-card[data-wing-id="${id}"]`));
                expect(root.querySelector(`.wing-card[data-wing-id="${id}"]`).getAttribute('role')).toBe('button');
                const link = root.querySelector('.wing-detail-panel a[data-nav-section="heart"]');
                if (link) expect([link.textContent, link.getAttribute('href')]).toEqual(['Enter the room', '#heart']);
                return link;
            });
            expect(wingsWithLink).toEqual(['6']);
        } finally {
            section.destroy();
            characterState[STORAGE_KEYS.COMPLETED_QUESTS] = [];
        }
    });
});

test('the no-picture message shows only when the frame has heart-frame--no-art', () => {
    const style = document.createElement('style');
    style.textContent = fs.readFileSync(path.resolve(__dirname, '../assets/css/heart-room.css'), 'utf8');
    document.head.append(style);
    const message = panel().querySelector('.heart-frame__message');
    expect(message.textContent).toBe("The room's pictures didn't load. You can still see and start repairs here.");
    expect(getComputedStyle(message).display).toBe('none');
    part('frame').classList.add('heart-frame--no-art');
    expect(getComputedStyle(message).display).not.toBe('none');
    style.remove();
});

describe('reading in the room', () => {
    const HEARTH = 'the-cozy-hearth';
    const TEA = 'the-herbalists-nook';
    const CANDLES = 'the-candlight-study';
    const NATURE = 'the-soaking-in-nature';

    const sprintPart = (name) => part('sprint').querySelector(`[data-sprint="${name}"]`);
    const buff = (id) => part('sprint').querySelector(`[data-sprint-atmosphere="${id}"]`);
    const clickStart = () => click(sprintPart('start'));
    const endEarly = async () => { click(sprintPart('end')); await flush(); };
    const clickReadAgain = () => click(sprintPart('again'));
    const heading = () => sprintPart('heading').textContent;
    const phase = () => session.snapshot().phase;
    const rest = () => [...panel().querySelectorAll('[data-heart-rest]')];
    const activate = (...ids) => ids.forEach((id) => stateAdapter.setAtmosphericBuffActive(id, true));
    /** Let minutes pass; timers run only for the last second, as a sprint reads the clock. */
    const readFor = async (minutes) => {
        jest.setSystemTime(Date.now() + minutes * 60_000);
        await advance(300);
    };
    /** Another tab changes the sprint records: it writes, then this tab hears of it. */
    const fromAnotherTab = (key = STORAGE_KEYS.RUNNING_SPRINT) => window.dispatchEvent(new StorageEvent('storage', { key }));
    const runningRecord = (more = {}) => ({
        id: 'other-tab', startedAt: new Date().toISOString(), date: '2026-12-26', plannedMinutes: 25,
        atmospheres: [TEA], bookId: null, bookTitle: null, endedAt: null, result: null, ...more
    });

    beforeEach(() => {
        jest.setSystemTime(new Date(2026, 11, 26, 12, 0));
        session.destroy();
        controller.destroy();
        mount(); // today is that day for the session as well
        activate(HEARTH, TEA);
    });

    describe('the room around a sprint', () => {
        test('the section comes first beside the picture, and hides nothing during setup', async () => {
            open();
            await flush();
            expect(panel().querySelector('.heart-room__side').firstElementChild).toBe(part('sprint'));
            expect(heading()).toBe('Read here');
            rest().forEach((el) => expect(el.hidden).toBe(false));
            expect(lastView().selectable).toBe(true);
        });

        test('the screen is up before the first visit, for a link that focuses its heading', async () => {
            expect(heading()).toBe('Read here');
            session.start({ plannedMinutes: 25, atmospheres: [] });
            controller.destroy();
            mount();
            expect(heading()).toBe('Reading');
            expect(createScene).not.toHaveBeenCalled();
        });

        test('offers only active buffs, with Grove Tender\u2019s and without item rows', async () => {
            background = 'groveTender';
            stateAdapter.addPassiveItemSlot('s1');
            stateAdapter.setPassiveSlotItem('s1', 'Garden Gnome');
            stateAdapter.addPassiveFamiliarSlot('f1');
            stateAdapter.setPassiveFamiliarSlotItem('f1', 'Tome-Bound Cat');
            expect(buildAtmosphereRows().filter((r) => r.isTrackableItem || r.isModifierItem)).toHaveLength(2);
            open();
            await flush();
            const offered = [...part('sprint').querySelectorAll('[data-sprint-atmosphere]')].map((el) => el.dataset.sprintAtmosphere);
            expect(offered.sort()).toEqual([HEARTH, TEA, NATURE].sort());
            expect(buff(HEARTH).textContent).toContain('Sit by a fire, real or from a television.');
        });

        test('a buff logged today says so; one logged yesterday does not', async () => {
            stateAdapter.updateAtmosphericBuff(HEARTH, { loggedOn: ['2026-12-26'] });
            stateAdapter.updateAtmosphericBuff(TEA, { loggedOn: ['2026-12-25'] });
            open();
            await flush();
            expect(buff(HEARTH).textContent).toContain('Already logged today');
            expect(buff(TEA).textContent).not.toContain('Already logged today');
        });

        test.each([
            ['the window gets focus', () => window.dispatchEvent(new Event('focus'))],
            ['the page is shown', () => { setPageHidden(true); setPageHidden(false); }]
        ])('after midnight "Already logged today" goes when %s', async (_name, comeBack) => {
            stateAdapter.updateAtmosphericBuff(HEARTH, { loggedOn: ['2026-12-26'] });
            open();
            await flush();
            const refresh = jest.spyOn(controller, 'refresh');
            comeBack();
            expect(refresh).not.toHaveBeenCalled(); // the same day: nothing to redraw
            expect(buff(HEARTH).textContent).toContain('Already logged today');

            jest.setSystemTime(new Date(2026, 11, 27, 0, 1));
            comeBack();
            expect(buff(HEARTH).textContent).not.toContain('Already logged today');
            comeBack();
            expect(refresh).toHaveBeenCalledTimes(1);
        });

        test('lists the unfinished books, those on a quest first', async () => {
            stateAdapter.addBook({ id: 'b1', title: 'Free Book', status: 'reading' });
            stateAdapter.addBook({ id: 'b2', title: 'Quest Book', status: 'reading' });
            stateAdapter.addBook({ id: 'b3', title: 'Done Book', status: 'completed' });
            const idOf = (title) => stateAdapter.getBooks().find((b) => b.title === title).id;
            stateAdapter.addActiveQuests([{ type: 'x', bookId: idOf('Quest Book') }]);
            open();
            await flush();
            const groups = [...sprintPart('book').querySelectorAll('optgroup')].map((g) => [g.label, g.textContent]);
            expect(groups).toEqual([['On a quest', 'Quest Book'], ['Other unfinished books', 'Free Book']]);
        });

        test('while reading: the nook, the reader, no outlines, and only the clock and End early', async () => {
            open();
            await runPlayback();
            click(buff(HEARTH));
            clickStart();
            await flush();
            expect(cameras).toEqual(['nook']);
            expect(lastView().selectable).toBe(false);
            expect([...lastView().objects].sort()).toEqual(['fire', 'reader', 'reader-toe', 'skin-brown']);
            for (const el of [part('theme'), part('look'), part('skip'), part('projects'), part('progress')]) {
                expect(el.closest('[data-heart-rest]').hidden).toBe(true);
            }
            expect(part('sprint').closest('[data-heart-rest]')).toBeNull();
            expect(sprintPart('clock').textContent).toBe('25:00');
        });

        test('the cat sleeps while you read and is awake on the finished screen', async () => {
            complete(NOOK);
            stateAdapter.markRepairsShown([NOOK]);
            stateAdapter.addPassiveFamiliarSlot('f1');
            stateAdapter.setPassiveFamiliarSlotItem('f1', 'Tome-Bound Cat');
            open();
            await flush();
            clickStart();
            expect(lastView().objects.has('cat')).toBe(true);
            await readFor(2);
            await endEarly();
            expect(phase()).toBe('finished');
            expect(lastView().objects.has('cat-awake')).toBe(true);
            expect(lastView().objects.has('reader')).toBe(true);
            clickReadAgain();
            await flush();
            expect(lastView().objects.has('reader')).toBe(false);
        });

        test('a second passing draws no picture and reads no list again', async () => {
            open();
            await runPlayback();
            clickStart();
            await flush();
            const calls = scene.show.mock.calls.length;
            const rows = jest.spyOn(controller, 'refresh');
            await advance(3000);
            expect(sprintPart('clock').textContent).toBe('24:57');
            expect(scene.show).toHaveBeenCalledTimes(calls);
            expect(rows).not.toHaveBeenCalled();
        });

        test('the finished screen keeps the view, the sprint\u2019s atmospheres and the days it logged', async () => {
            open();
            await flush();
            click(buff(HEARTH));
            click(buff(TEA));
            clickStart();
            await readFor(25);
            expect(heading()).toBe('You read for 25 minutes');
            expect(part('sprint').textContent).toContain("Logged for today: The Cozy Hearth, The Herbalist's Nook");
            expect(sprintPart('balance').textContent).toBe('30 points saved');
            expect(cameras).toEqual(['nook']);
            expect(lastView().objects.has('fire')).toBe(true);
            expect(lastView().objects.has('tea')).toBe(true);
            rest().forEach((el) => expect(el.hidden).toBe(true));

            clickReadAgain();
            await flush();
            expect(cameras).toEqual(['nook', 'room']);
            rest().forEach((el) => expect(el.hidden).toBe(false));
            expect(lastView().selectable).toBe(true);
            expect(buff(HEARTH).textContent).toContain('Already logged today');
            expect(buff(HEARTH).getAttribute('aria-pressed')).toBe('true');
            expect(sprintPart('balance').textContent).toBe('30 points saved');
        });

        test('focus in a part that a sprint from another tab hides goes to the heading', async () => {
            open();
            await runPlayback();
            rowButton(DESK).focus();
            writeRunningSprint(runningRecord());
            fromAnotherTab();
            expect(document.activeElement).toBe(sprintPart('heading'));
            expect(cameras).toEqual(['nook']);
        });

        test('with nothing focused, a sprint from another tab takes no focus', async () => {
            open();
            await runPlayback();
            expect(document.activeElement).toBe(document.body);
            writeRunningSprint(runningRecord());
            fromAnotherTab();
            expect(phase()).toBe('running');
            expect(document.activeElement).toBe(document.body);
        });

        test('another tab\u2019s next sprint takes over the picture though the clock never stopped here', async () => {
            open();
            await runPlayback();
            click(buff(HEARTH));
            clickStart();
            await flush();
            writeRunningSprint(runningRecord());
            fromAnotherTab();
            await flush();
            expect(lastView().objects.has('tea')).toBe(true);
            expect(lastView().objects.has('fire')).toBe(false);
        });

        test('focus on something that stays is left alone', async () => {
            open();
            await runPlayback();
            const back = panel().querySelector('a[data-nav-section="restoration"]');
            back.focus();
            writeRunningSprint(runningRecord());
            fromAnotherTab();
            expect(document.activeElement).toBe(back);
        });

        test('each new screen is brought into view, and a tick is not', async () => {
            open();
            await runPlayback();
            const scrolled = [];
            jest.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function record() { scrolled.push(this); });
            clickStart();
            await advance(3000);
            expect(scrolled).toEqual([sprintPart('heading')]);
        });
    });

    describe('choosing atmospheres', () => {
        test('draws each at once and together, whatever is repaired', async () => {
            open();
            await runPlayback();
            click(buff(HEARTH));
            expect([...lastView().objects]).toEqual(['fire']);
            click(buff(TEA));
            expect([...lastView().objects].sort()).toEqual(['fire', 'tea']);
            click(buff(HEARTH));
            expect([...lastView().objects]).toEqual(['tea']);
        });

        test('choosing an atmosphere draws it at once, also during playback, and shows no repair early', async () => {
            complete(DESK, NOOK);
            await openAtRest();
            await advance(500);
            click(buff(HEARTH));
            expect(lastView().objects.has('fire')).toBe(true);
            expect(repairedIn(lastView())).toEqual([]);
            expect(shown()).toEqual([]);
            await runPlayback();
            expect(cameras).toEqual(['desk', 'nook', 'room']);
            expect(shown()).toEqual([DESK, NOOK]);
            expect(lastView().objects.has('fire')).toBe(true);
        });

        test('choosing a length draws nothing', async () => {
            open();
            await runPlayback();
            const calls = scene.show.mock.calls.length;
            click(part('sprint').querySelector('[data-sprint-length="45"]'));
            expect(scene.show).toHaveBeenCalledTimes(calls);
        });

        test('a remembered buff that is no longer active is not in the picture', async () => {
            session.saveSetup({ atmospheres: [CANDLES, TEA] });
            open();
            await flush();
            expect([...lastView().objects]).toEqual(['tea']);
        });

        test('chosen in another tab while this page is hidden, nothing is drawn before it can be seen', async () => {
            pageHidden = true;
            open();
            session.saveSetup({ atmospheres: [HEARTH] });
            await flush();
            expect(scene.show).not.toHaveBeenCalled();
            setPageHidden(false);
            await flush();
            expect([...views()[0].objects]).toEqual(['fire']);
        });
    });

    describe('a sprint and a repair', () => {
        test('starting a sprint during playback keeps the unplayed repair for later', async () => {
            complete(DESK, NOOK);
            await openAtRest();
            await advance(1100); // DESK is marked and fading
            clickStart();
            await runPlayback();
            expect(shown()).toEqual([DESK]);
            expect(camerasSeen().at(-1)).toBe('nook');
            expect(repairedIn(lastView())).toEqual([DESK]);
            await endEarly();
            await runPlayback();
            expect(shown()).toEqual([DESK]); // not under the finished screen either
            clickReadAgain();
            await runPlayback();
            expect(shown()).toEqual([DESK, NOOK]);
            expect(cameras).toEqual(['desk', 'nook', 'room', 'nook', 'room']);
        });

        test.each([
            ['while the pictures load', async () => { holdSceneShow(); open(); await flush(); }, releaseSceneShow],
            ['while the room is at rest', async () => { open(); await advance(REST - 100); }, () => {}],
            ['while the camera looks at the piece', async () => { await openAtRest(); await advance(900); }, () => {}]
        ])('starting %s marks nothing', async (_when, arrive, after) => {
            complete(DESK);
            await arrive();
            clickStart();
            after();
            await runPlayback();
            expect(shown()).toEqual([]);
            expect(live()).toBe('');
            expect(cameras.at(-1)).toBe('nook');
            expect(repairedIn(lastView())).toEqual([]);
        });

        test('starting during the chandelier lighting ends it, and it does not play twice', async () => {
            complete(LIGHT, DESK);
            await openAtRest();
            await advance(1300);
            clickStart();
            expect(scene.show.mock.calls.at(-1)[1]).toBeUndefined();
            await runPlayback();
            expect(shown()).toEqual([LIGHT]);
            await endEarly();
            clickReadAgain();
            await runPlayback();
            expect(shown()).toEqual([LIGHT, DESK]);
            expect(cameras.filter((c) => c === 'chandelier')).toHaveLength(1);
        });

        test('starting under an open receipt: its closing plays nothing', async () => {
            open();
            await runPlayback();
            completeWithReceipt(DOORS);
            await advance(500);
            clickStart();
            closeReceipt();
            await runPlayback();
            expect(shown()).toEqual([]);
            expect(cameras).toEqual(['nook']);
        });

        test('a repair finished during a sprint waits, unmarked', async () => {
            open();
            await runPlayback();
            clickStart();
            await flush();
            completeWithReceipt(DOORS);
            closeReceipt();
            await runPlayback();
            expect(row(DOORS).dataset.state).toBe('waiting');
            expect(shown()).toEqual([]);
            expect(cameras).toEqual(['nook']);
            await endEarly();
            clickReadAgain();
            await runPlayback();
            expect(cameras).toEqual(['nook', 'room', 'entrance', 'room']);
            expect(shown()).toEqual([DOORS]);
        });

        test('a change during a sprint is still drawn with a repair waiting', async () => {
            complete(NOOK);
            stateAdapter.markRepairsShown([NOOK]);
            open();
            await runPlayback();
            clickStart();
            await flush();
            complete(DOORS);
            stateAdapter.addPassiveFamiliarSlot('f1');
            stateAdapter.setPassiveFamiliarSlotItem('f1', 'Tome-Bound Cat');
            expect(lastView().objects.has('cat')).toBe(true);
        });

        test('after Read again the room is seen at rest before the repair, with Skip', async () => {
            open();
            await runPlayback();
            clickStart();
            await endEarly();
            complete(DESK);
            clickReadAgain();
            await advance(REST - 100);
            expect(cameras).toEqual(['nook', 'room']);
            expect(part('skip').hidden).toBe(false);
            await advance(100);
            expect(cameras).toEqual(['nook', 'room', 'desk']);
        });

        test('with reduced motion a sprint wins too', async () => {
            reduceMotion();
            open();
            await flush();
            clickStart();
            complete(DESK);
            await runPlayback();
            expect(shown()).toEqual([]);
            await endEarly();
            clickReadAgain();
            await flush();
            expect(shown()).toEqual([DESK]);
        });

        test('a sprint started in another tab stops playback here', async () => {
            complete(DESK, NOOK);
            await openAtRest();
            await advance(500);
            writeRunningSprint(runningRecord());
            fromAnotherTab();
            await runPlayback();
            expect(shown()).toEqual([]);
            expect(cameras).toEqual(['desk', 'nook']);
            expect([...lastView().objects].sort()).toEqual(['reader', 'reader-toe', 'skin-brown', 'tea']);
        });
    });

    describe('coming, going and reloading', () => {
        test('opening the room mid-sprint plays nothing and looks at the nook', async () => {
            session.start({ plannedMinutes: 25, atmospheres: [TEA] });
            complete(DESK);
            open();
            await runPlayback();
            expect(cameras).toEqual(['nook']);
            expect(shown()).toEqual([]);
            expect(part('skip').hidden).toBe(true);
            expect(lastView().objects.has('tea')).toBe(true);
            expect(sprintPart('end')).not.toBeNull();
        });

        test('a hidden page draws the sprint when it can be seen', async () => {
            session.start({ plannedMinutes: 25, atmospheres: [TEA] });
            pageHidden = true;
            open();
            await runPlayback();
            stateAdapter.addDustyBlueprints(5);
            expect(scene.show).not.toHaveBeenCalled();
            setPageHidden(false);
            await flush();
            expect(scene.show).toHaveBeenCalledTimes(1);
            expect(cameras).toEqual(['nook']);
        });

        test('leaving mid-sprint keeps it running, and coming back shows it', async () => {
            open();
            await flush();
            clickStart();
            leave();
            expect(cameras).toEqual(['nook', 'room']);
            await advance(5000);
            expect(phase()).toBe('running');
            open();
            expect(sprintPart('clock').textContent).toBe('24:55');
            expect(cameras).toEqual(['nook', 'room', 'nook']);
        });

        test('leaving closes a finished sprint; a reload does not', async () => {
            open();
            await flush();
            clickStart();
            await readFor(3);
            await endEarly();
            controller.destroy();
            mount();
            await flush();
            expect(heading()).toBe('You read for 3 minutes');
            expect(phase()).toBe('finished');
            leave();
            expect(phase()).toBe('setup');
            expect(readRunningSprint()).toBeNull();
            open();
            expect(heading()).toBe('Read here');
            expect(sprintPart('balance').textContent).toBe('3 points saved'); // closed, not lost
        });

        test('a sprint that ends elsewhere waits to be seen', async () => {
            open();
            await flush();
            clickStart();
            leave();
            await readFor(25);
            expect(phase()).toBe('finished');
            switchToTab('restoration');
            expect(phase()).toBe('finished');
            open();
            await flush();
            expect(heading()).toBe('You read for 25 minutes');
        });

        test('leaving with a sprint that could not be saved keeps it', async () => {
            jest.spyOn(console, 'error').mockImplementation(() => {});
            open();
            await flush();
            clickStart();
            const credit = jest.spyOn(stateAdapter, 'creditSprint').mockResolvedValue({ ok: false });
            await readFor(25);
            expect(phase()).toBe('unsaved');
            expect(cameras).toEqual(['nook']);
            leave();
            expect(phase()).toBe('unsaved');
            credit.mockRestore();
            open();
            click(sprintPart('retry'));
            await flush();
            expect(heading()).toBe('You read for 25 minutes');
            expect(stateAdapter.getPointBalance()).toBe(30);
        });

        test('Read again in another tab returns this one to the setup screen', async () => {
            open();
            await flush();
            clickStart();
            await endEarly();
            localStorage.removeItem(STORAGE_KEYS.RUNNING_SPRINT);
            fromAnotherTab();
            await flush();
            expect(heading()).toBe('Read here');
            expect(cameras.at(-1)).toBe('room');
        });

        test('destroy() stops following the sprint', async () => {
            open();
            await flush();
            controller.destroy();
            const calls = scene.show.mock.calls.length;
            session.start({ plannedMinutes: 25, atmospheres: [] });
            await flush();
            expect(scene.show).toHaveBeenCalledTimes(calls);
            expect(heading()).toBe('Read here');
        });
    });

    describe('a double tap', () => {
        /** A tap as the browser reports it: `detail` is 1 or more, unlike a key press. */
        const tap = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));

        test('on a link to the room presses nothing in it, and a later tap does', async () => {
            open();
            await flush();
            tap(part('sprint').querySelector('[data-sprint-length="45"]'));
            expect(session.snapshot().setup.plannedMinutes).toBe(25);
            await advance(600);
            tap(part('sprint').querySelector('[data-sprint-length="45"]'));
            expect(session.snapshot().setup.plannedMinutes).toBe(45);
        });

        test('leaving the room, or choosing it again, blocks no tap', async () => {
            open();
            await advance(600);
            open();
            tap(part('sprint').querySelector('[data-sprint-length="45"]'));
            expect(session.snapshot().setup.plannedMinutes).toBe(45);
            leave();
            const reached = jest.fn();
            const restoration = document.querySelector('[data-tab-panel="restoration"]');
            restoration.addEventListener('click', reached);
            tap(restoration);
            expect(reached).toHaveBeenCalledTimes(1);
        });

        test('a page that loads on the room takes the first tap', async () => {
            open();
            await advance(600);
            controller.destroy();
            mount();
            tap(sprintPart('start'));
            expect(phase()).toBe('running');
        });

        test('on Start does not end the sprint, and a later tap does', async () => {
            open();
            await advance(600);
            tap(sprintPart('start'));
            tap(sprintPart('end'));
            await flush();
            expect(phase()).toBe('running');
            await advance(600);
            tap(sprintPart('end'));
            await flush();
            expect(phase()).toBe('finished');
        });

        test('on End early does not close the finished screen', async () => {
            open();
            await flush();
            clickStart();
            await advance(600);
            tap(sprintPart('end'));
            await flush();
            tap(sprintPart('again'));
            expect(phase()).toBe('finished');
        });

        test('on Read again does not start or choose anything', async () => {
            open();
            await flush();
            clickStart();
            await endEarly();
            await advance(600);
            tap(sprintPart('again'));
            tap(sprintPart('start'));
            tap(buff(HEARTH));
            expect(phase()).toBe('setup');
            expect(session.snapshot().setup.atmospheres).toEqual([]);
        });

        test('a tap meant for End early as the time runs out does not press Read again', async () => {
            open();
            await flush();
            clickStart();
            await advance(600);
            await readFor(25);
            expect(phase()).toBe('finished');
            tap(sprintPart('again'));
            expect(phase()).toBe('finished');
            await advance(600);
            tap(sprintPart('again'));
            expect(phase()).toBe('setup');
        });

        test('in another section a sprint that ends blocks nothing', async () => {
            open();
            await flush();
            clickStart();
            await advance(600);
            leave();
            await readFor(25);
            const reached = jest.fn();
            document.querySelector('[data-tab-panel="restoration"]').addEventListener('click', reached);
            tap(document.querySelector('[data-tab-panel="restoration"]'));
            expect(reached).toHaveBeenCalledTimes(1);
        });
    });

    test('with no pictures the whole sprint works, and repairs still wait for a visit with them', async () => {
        picturesFail = true;
        complete(DESK);
        open();
        await runPlayback();
        click(buff(HEARTH));
        clickStart();
        await readFor(5);
        expect(sprintPart('clock').textContent).toMatch(/^(20:00|19:59)$/);
        await endEarly();
        expect(heading()).toBe('You read for 5 minutes');
        expect(part('sprint').textContent).toContain('Logged for today: The Cozy Hearth');
        clickReadAgain();
        await runPlayback();
        expect(heading()).toBe('Read here');
        expect(shown()).toEqual([]);
        leave();
        picturesFail = false;
        open();
        await runPlayback();
        expect(shown()).toEqual([DESK]);
    });
});
