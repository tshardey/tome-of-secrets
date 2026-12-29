/**
 * Library Restoration section (character sheet, section `restoration`): the map, the list below it
 * and the progress lines above them.
 *
 * It holds the place: which wing and which room are picked. A press in the map (components/
 * LibraryMap.js), the list (components/LibraryPanel.js) or the bar above the map goes through go(),
 * which draws both parts for the new place. The place outlives visits to other sections, is not
 * saved, and is gone after a reload. Runs on the sheet's own StateAdapter and saveState; markup is
 * _includes/character-sheet/tabs/restoration.html.
 *
 * What holds still: a press in the map never scrolls the page, and the panel below the map keeps a
 * minimum height, so the map stays under the finger. Wherever something else can come under it, a
 * second tap is ignored (ui/ignorePointerClicks.js); go() says when.
 *
 * The Heart is entered from the map: it zooms in and goes dark, then the section changes. Whoever leaves
 * before that stays where they went.
 *
 * The map requests its pictures when it is first drawn, so it is drawn only while the section is open.
 */

import { restorationProjects, allItems } from '../character-sheet/data.js';
import { STATE_EVENTS } from '../character-sheet/stateAdapter.js';
import { createLibraryMap } from '../components/LibraryMap.js';
import { createLibraryPanel } from '../components/LibraryPanel.js';
import { RestorationController } from '../controllers/RestorationController.js';
import { startFailureMessage, startRestorationProject } from '../restoration/startProject.js';
import { getActiveTab, switchToTab } from '../tabs.js';
import { ignorePointerClicks } from '../ui/ignorePointerClicks.js';
import { PHONE_QUERY } from '../ui/shellNav.js';
import { toast } from '../ui/toast.js';
import { createLibraryMapViewModel, WHOLE_LIBRARY } from '../viewModels/libraryMapViewModel.js';

const SECTION = 'restoration';
/** On a section: it opens without the usual fade (tabs.css). */
const AT_ONCE = 'tab-panel--at-once';

/** A picked wing fills the map on phones and touch tablets, where the rooms are too small to tap. */
const ZOOM_QUERY = `${PHONE_QUERY}, (pointer: coarse)`;
/** Wide enough for a picked room's picture beside its text. The same width as in library-map.css. */
const PICTURE_QUERY = '(min-width: 1200px)';

/** The panels of ui/DrawerManager.js. Not sheets and dialogs, which can stay open and keep focus. */
const DRAWERS = '.info-drawer, .quest-edit-drawer, .table-overlay-panel';

/** State changes that alter the map, the list or the progress lines. */
const RERENDER_EVENTS = [
    STATE_EVENTS.COMPLETED_QUESTS_CHANGED,
    STATE_EVENTS.DUSTY_BLUEPRINTS_CHANGED,
    STATE_EVENTS.COMPLETED_RESTORATION_PROJECTS_CHANGED,
    STATE_EVENTS.COMPLETED_WINGS_CHANGED,
    STATE_EVENTS.ACTIVE_ASSIGNMENTS_CHANGED,
    STATE_EVENTS.ROOM_DECOR_CHANGED // the Heart's room has shown a repair
];

export { createRestorationQuest } from '../restoration/startProject.js';
export { RESTORATION_QUEST_TYPE } from '../services/completionCore.js';

/** "📜 42 Dusty Blueprints" (📜 as on Today's Restoration box; singular for 1). */
export function blueprintCountText(count) {
    const n = Math.max(0, Number(count) || 0);
    return `📜 ${n} Dusty Blueprint${n === 1 ? '' : 's'}`;
}

/** @returns {{ matches: () => boolean, stop: () => void }} */
function watchMedia(query, onChange) {
    const list = typeof window.matchMedia === 'function' ? window.matchMedia(query) : null;
    list?.addEventListener?.('change', onChange);
    return {
        matches: () => list?.matches ?? false,
        stop: () => list?.removeEventListener?.('change', onChange)
    };
}

/**
 * Mount the Restoration section.
 * @param {Object} options
 * @param {HTMLElement} options.root - The section element (`[data-tab-panel="restoration"]`).
 * @param {import('../character-sheet/stateAdapter.js').StateAdapter} options.stateAdapter - The sheet's adapter.
 * @param {() => void} options.saveState - Persist the sheet (already bound to its form).
 * @param {() => void} [options.onQuestStarted] - Called after a project's quest is added and saved.
 * @returns {{ destroy(): void }}
 */
export function initializeRestorationSection({ root, stateAdapter, saveState, onQuestStarted } = {}) {
    if (!root || !stateAdapter) return { destroy() {} };

    const controller = new RestorationController(stateAdapter, null, {
        data: { allItems },
        // BaseController passes its (null) form; the sheet's saveState is already bound.
        saveState: () => saveState?.()
    });

    const progressPart = (name) => root.querySelector(`[data-restoration="${name}"]`);
    const part = (name) => root.querySelector(`[data-library="${name}"]`);
    const frame = part('map');
    const wholeButton = part('whole');
    const room = document.querySelector('[data-tab-panel="heart"]');

    let place = WHOLE_LIBRARY;
    let view = null;
    let isOpen = false;
    let cameFromHeart = false; // the last way out of the section was through the Heart in the map
    let pointedAt = null; // the label of the wing or room under the mouse, or with focus

    const zooming = watchMedia(ZOOM_QUERY, () => {
        const wasInMap = frame.contains(document.activeElement);
        draw({ animate: false });
        // A map that starts to zoom has no buttons for single rooms while the whole library is shown.
        if (wasInMap && document.activeElement === document.body) panel.focusHeading();
    });
    const showsPicture = watchMedia(PICTURE_QUERY, () => draw({ animate: false }));

    const panel = createLibraryPanel({
        root: part('panel'),
        onGo: (next) => go(next, 'panel'),
        onStart: startProject
    });
    const map = createLibraryMap({
        frame,
        onWing: (wingId) => go({ wingId, roomNumber: null }, 'map'),
        onRoom: (roomNumber) => go({ wingId: wingOfRoom(roomNumber).id, roomNumber }, 'map'),
        onHeart: () => void enterHeart(),
        onPoint: (label) => {
            pointedAt = label;
            renderBar();
        }
    });

    const wingOfRoom = (roomNumber) => view.wings.find(({ rooms }) => rooms.some(({ number }) => number === roomNumber));

    /* ---- Drawing ---- */

    function createView(state) {
        return createLibraryMapViewModel({
            wingsData: state.wingsData,
            place,
            blueprints: state.blueprints,
            activeQuests: stateAdapter.getActiveAssignments() || [],
            completedQuests: stateAdapter.getCompletedQuests() || [],
            repairsInRoom: stateAdapter.getRepairsInRoom(),
            getBook: (id) => stateAdapter.getBook(id)
        });
    }

    function renderProgress({ blueprints, overallProgress }) {
        progressPart('blueprints').textContent = blueprintCountText(blueprints);
        progressPart('progress-bar').style.width = `${overallProgress.percentComplete}%`;
        progressPart('progress-projects').textContent = `${overallProgress.completedProjectCount}/${overallProgress.totalProjects}`;
        progressPart('progress-wings').textContent = `${overallProgress.completedWingCount}/${overallProgress.totalWings}`;
    }

    function barText() {
        if (pointedAt) return pointedAt;
        const wing = view.wings.find(({ id }) => id === place.wingId);
        const room = wing?.rooms.find(({ number }) => number === place.roomNumber);
        if (room) return `${room.name}, ${wing.name}`;
        if (wing) return wing.name;
        return zooming.matches()
            ? 'Tap a wing to zoom in, then tap a room.'
            : 'Click a room, or choose a wing in the list below.';
    }

    /** The bar keeps its height: the button is only made invisible, and the text is one line. */
    function renderBar() {
        if (!view) return;
        part('bar').classList.toggle('library-bar--whole', place.wingId === null);
        part('bar-text').textContent = barText();
    }

    function draw({ animate = true } = {}) {
        const state = controller.getLibraryState();
        view = createView(state);
        ({ place } = view);
        renderProgress(state);
        panel.render(view, { showPicture: isOpen && showsPicture.matches() });
        if (isOpen) map.show(view, { zooms: zooming.matches(), animate });
        renderBar();
    }

    /* ---- Going to a place ---- */

    /** Read out for a room picked in the map, where focus stays on the room. */
    function describeRoom(roomNumber) {
        const wing = wingOfRoom(roomNumber);
        const { label } = wing.rooms.find(({ number }) => number === roomNumber);
        return `${label}. ${wing.cleared} of ${wing.totalRooms} rooms cleared.`;
    }

    /**
     * @param {{ wingId: string|null, roomNumber: string|null }} next
     * @param {'map'|'panel'|'bar'} from - What was pressed; Escape counts as the bar
     * @param {{ byKey?: boolean }} [options] - byKey: focus is what the player follows, so bring it into view
     */
    function go(next, from, { byKey = false } = {}) {
        const left = place;
        const topBefore = frame.getBoundingClientRect().top;
        place = next;
        draw();
        part('live').textContent = from === 'map' && place.roomNumber ? describeRoom(place.roomNumber) : '';

        if (from === 'panel') panel.focusHeading({ scroll: true });
        else if (from === 'map' && !place.roomNumber) panel.focusHeading();
        else if (from === 'bar') {
            if (place.wingId) panel.focusRoom(left.roomNumber, { scroll: byKey });
            else panel.focusWing(left.wingId, { scroll: byKey });
        }

        // A second tap must not press what has come under the finger. After a room picked in the map
        // nothing has, unless the page moved, so that rooms can be tried quickly.
        const isZoom = zooming.matches() && place.wingId !== left.wingId;
        const hasMoved = Math.abs(frame.getBoundingClientRect().top - topBefore) > 0.5;
        if (from !== 'map' || isZoom || hasMoved) ignorePointerClicks();
    }

    /* ---- Into the Heart, and back ---- */

    async function enterHeart() {
        if (map.isMoving()) return;
        ignorePointerClicks();
        if (!await map.enterHeart()) return; // the player went somewhere else meanwhile
        cameFromHeart = true;
        // Before the room is under the finger. Whoever is still tapping would end a sprint there.
        ignorePointerClicks({ untilPause: true });
        room?.classList.add(AT_ONCE); // the map is dark, and so is the room at first: no fade between them
        switchToTab('heart', { scroll: false });
        window.scrollTo({ top: 0, behavior: 'instant' }); // nothing may still move when the guard ends
        document.getElementById('main')?.focus({ preventScroll: true });
        document.addEventListener('keydown', stopHeldSpace);
    }

    /** Space that entered, and is still held down, would scroll the room. Any new press ends this. */
    function stopHeldSpace(event) {
        if (event.defaultPrevented) return; // with reduced motion, still the press that entered
        if (event.key === ' ' && event.repeat) event.preventDefault();
        else document.removeEventListener('keydown', stopHeldSpace);
    }

    /**
     * On nothing, on something another section has hidden, on the page's content as a whole, or in a
     * drawer: that closes on this same event, and would give focus to its button in the hidden section.
     */
    function isFocusLost() {
        const { activeElement } = document;
        return !activeElement || activeElement === document.body || activeElement.id === 'main'
            || activeElement.closest(`[data-tab-panel]:not(.active), ${DRAWERS}`) !== null;
    }

    /** After Back or Forward. A link to the section focuses #main right after this, and wins. */
    function returnToSection() {
        const wasInHeart = cameFromHeart;
        cameFromHeart = false;
        if (!isFocusLost()) return;
        if (wasInHeart) map.focusHeart(); // does nothing while the map is zoomed in on another wing
        if (isFocusLost()) panel.focusHeading();
    }

    /* ---- Projects ---- */

    function startProject(projectId) {
        // startRestorationProject() does not ask whether the wing is open: this button may be a stale one.
        const isOffered = createView(controller.getLibraryState()).wings
            .some(({ projects }) => projects?.some(({ id }) => id === projectId));
        if (!isOffered) {
            draw();
            return;
        }
        const result = startRestorationProject({ projectId, stateAdapter });
        if (!result.ok) {
            const { level, text } = startFailureMessage(result, restorationProjects[projectId]);
            toast[level](text);
            return;
        }
        saveState?.();
        if (onQuestStarted) onQuestStarted(result.quest);
        else toast.success('Restoration quest added to your active quests');
    }

    /* ---- Listeners ---- */

    function onSection(tabId) {
        const wasOpen = isOpen;
        isOpen = tabId === SECTION;
        if (wasOpen && !isOpen) map.reset(); // cancels an entrance; the map is never found zoomed in or dark
        if (!isOpen || wasOpen) return;
        map.open();
        panel.open();
        draw({ animate: false });
    }

    function onTabChanged(event) {
        const wasOpen = isOpen;
        onSection(event.detail?.tabId);
        if (event.detail?.tabId !== 'heart') room?.classList.remove(AT_ONCE); // hidden by now, so nothing starts to fade
        if (isOpen && !wasOpen) returnToSection();
    }

    function onWhole(event) {
        go(WHOLE_LIBRARY, 'bar', { byKey: event.detail === 0 });
    }

    function onClick(event) {
        // The second tap of a double tap on a link would land in the section it leads to.
        if (event.target instanceof Element && event.target.closest('a[data-nav-section]')) ignorePointerClicks();
    }

    function onKeydown(event) {
        if (event.key !== 'Escape' || event.repeat || event.defaultPrevented || place.wingId === null) return;
        event.preventDefault();
        go({ wingId: place.roomNumber ? place.wingId : null, roomNumber: null }, 'bar', { byKey: true });
    }

    wholeButton.addEventListener('click', onWhole);
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKeydown);
    window.addEventListener('tos:tabChanged', onTabChanged);
    const unsubscribers = RERENDER_EVENTS.map((name) => stateAdapter.on(name, () => draw()));

    draw();
    onSection(getActiveTab());

    return {
        destroy() {
            wholeButton.removeEventListener('click', onWhole);
            root.removeEventListener('click', onClick);
            root.removeEventListener('keydown', onKeydown);
            document.removeEventListener('keydown', stopHeldSpace);
            window.removeEventListener('tos:tabChanged', onTabChanged);
            unsubscribers.forEach((off) => off());
            zooming.stop();
            showsPicture.stop();
            panel.destroy();
            map.destroy();
        }
    };
}
