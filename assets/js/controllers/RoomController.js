/**
 * RoomController - the section of one room of the library, such as the Heart: the picture, the
 * project list beside it, the playback of repairs finished since the last visit, and the room
 * around a reading sprint.
 *
 * There is one controller for each built room (restoration/rooms.js), given to it as
 * `dependencies.room`. What differs between rooms is in that room's data and in decorConfig.js, never
 * here. All of them stay on the page and share one sprintSession; only the one whose section is
 * open draws and plays. The markup is _includes/character-sheet/room.html.
 *
 * Two optional dependencies close things without this file knowing why: `isRoomOpen(roomKey)` and
 * `closedText(projectId)`, the reason a project may not start yet, or null. They are asked again
 * at each state change. A locked room shows only its name and the way back, and loads no picture. Once
 * open, it stays open until the player leaves: a quest being finished is for a moment in no list. A
 * room is also open while a sprint that started in it is not closed, or nobody could end that sprint:
 * the small clock and Today lead to it.
 *
 * roomViewModel says what to show and RoomScene draws the picture. Repairs are still
 * finished by QuestController; the room only starts a project's quest and reads the result.
 *
 * Playback: a repair is recorded as shown just before it fades in, so leaving or reloading at any
 * moment replays nothing and keeps the rest for next time. Recording emits ROOM_DECOR_CHANGED at
 * once, so while `playing` is set a state change refreshes only the list, never the picture.
 * Nothing plays or is recorded while a reward receipt covers the room, while the page is hidden
 * (another tab, a locked phone), or when the pictures did not load. A repair whose own pictures
 * are missing is drawn as far as possible, and plays on a later visit. Skip records every repair
 * still waiting, but not one already held back for a missing picture: that stays unsaved.
 *
 * Reading sprints: components/SprintPanel.js owns the screens and follows sprintSession by itself;
 * this follows it for everything around them. From the start until the finished screen is closed
 * the sprint has the room: play() shows the reading place instead of playing, so every repair not
 * yet played waits, unrecorded, and plays after Read again or on a later visit.
 *
 * Decorating: components/DecoratePanel.js draws the screen; what is tried, bought and put in use is
 * decided here. The order is sprint, then Decorate, then playback: a sprint closes Decorate, and
 * while it is open play() only draws the room. Trying an item writes nothing. A listener for
 * ROOM_DECOR_CHANGED must not call a roomDecor setter, since the event also comes when nothing changed.
 * (placeOnce() is safe in one: it tells nobody when the room was placed already.)
 *
 * What stands in the room: components/PlacePanel.js draws the choosing screen, also on Decorate;
 * services/placeRules.js says what may stand where, and the save keeps the picks. The first time a
 * room opens, placeFirstThings() places what it starts with, before the first drawing. If the save
 * refuses, those things stand there for this visit, and are saved with the player's first pick.
 * A repair that opens an own place (the cat's blanket) brings its thing there as it plays.
 * An atmosphere's thing shows only while the atmosphere is selected for the sprint; its spot is kept.
 * One without a spot gets the first free one when it is selected, and when the player comes in with it
 * selected, so a spot emptied since is filled again on the next visit.
 */

import { BaseController } from './BaseController.js';
import { atmosphericBuffsById, restorationProjects } from '../character-sheet/data.js';
import { STATE_EVENTS } from '../character-sheet/stateAdapter.js';
import { STORAGE_KEYS } from '../character-sheet/storageKeys.js';
import { isCalculationReceiptOpen, RECEIPT_CLOSED_EVENT } from '../character-sheet/ui.js';
import { createDecoratePanel, shortText } from '../components/DecoratePanel.js';
import { createPlacePanel } from '../components/PlacePanel.js';
import { createRoomScene } from '../components/RoomScene.js';
import { chosenAtmospheres, createSprintPanel } from '../components/SprintPanel.js';
import { ORIGINAL } from '../config/decorConfig.js';
import { roomShape } from '../restoration/roomShape.js';
import { startFailureMessage, startRestorationProject } from '../restoration/startProject.js';
import { findItem, groupsOf, isGroupUnlocked, lookOf, repairsInRoom } from '../services/decorRules.js';
import { todayIsoDate } from '../services/FundLedgerService.js';
import { availableThings, firstPlaces, offeredSpots, pieceName, shownPlaces, spotForSelected, takeOwnPlaces, withPick } from '../services/placeRules.js';
import { count } from '../services/sprintRules.js';
import { getActiveTab } from '../tabs.js';
import { ignorePointerClicks } from '../ui/ignorePointerClicks.js';
import { PHONE_QUERY, READING_SPRINT_EVENT } from '../ui/shellNav.js';
import { toast } from '../ui/toast.js';
import { escapeHtml } from '../utils/sanitize.js';
import { createRoomViewModel, layersAddedBy } from '../viewModels/roomViewModel.js';

/**
 * How long the room is seen as it was before a visit's first repair: the 1 s fade-in
 * (.heart-theme in heart-room.css), then a moment at rest.
 */
const ARRIVE_MS = 1600;
/** How long the camera rests on a piece before its repair, and on the repair after it. */
const LOOK_MS = 1000;
const FADE_MS = 2200;

/** Above this width / height, a room's page is the one for a wide picture (heart-room.css). */
const WIDE_RATIO = 1.2;

const RERENDER_EVENTS = [
    STATE_EVENTS.COMPLETED_RESTORATION_PROJECTS_CHANGED,
    STATE_EVENTS.ACTIVE_ASSIGNMENTS_CHANGED,
    STATE_EVENTS.COMPLETED_QUESTS_CHANGED, // may open the room, or a project
    STATE_EVENTS.DUSTY_BLUEPRINTS_CHANGED,
    STATE_EVENTS.EQUIPPED_ITEMS_CHANGED,
    STATE_EVENTS.PASSIVE_ITEM_SLOTS_CHANGED,
    STATE_EVENTS.PASSIVE_FAMILIAR_SLOTS_CHANGED,
    STATE_EVENTS.ROOM_DECOR_CHANGED,
    // What the sprint panel offers and counts
    STATE_EVENTS.ATMOSPHERIC_BUFFS_CHANGED,
    STATE_EVENTS.READING_SPRINTS_CHANGED,
    STATE_EVENTS.ROOM_PURCHASES_CHANGED,
    STATE_EVENTS.BOOKS_CHANGED
];

const receiptClosed = () => new Promise((resolve) => {
    document.addEventListener(RECEIPT_CLOSED_EVENT, resolve, { once: true });
});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function matchesMedia(query) {
    return typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

const PLAY_FIRST = 'Press Done to see your finished repair first.';
/** Repairs shown for this visit only: their pictures did not load, or the save refused. */
const REPAIRS_NOT_SAVED = "Your finished repairs couldn't be shown or saved yet. Come back to the room later to open this.";
const NO_FREE_SPOT = 'No free floor spot here. Make room on Decorate.';
const LOOK_NOT_SAVED = "The change couldn't be saved.";

/** Where a thing in the list comes from (`from` in placeRules.js). */
const THING_NOTES = {
    slot: "In this room's slot",
    'other-slot': 'In another slot',
    equipped: 'Equipped',
    atmosphere: 'Active this month'
};

const prefersReducedMotion = () => matchesMedia('(prefers-reduced-motion: reduce)');

/** The right-hand side of a closed row. */
function statusText({ state, cost }) {
    switch (state) {
        case 'repaired': return 'Repaired';
        case 'waiting': return 'Finished';
        case 'in-progress': return 'In progress';
        case 'closed': return 'Not open yet';
        default: return `${cost} blueprints`;
    }
}

function actionHtml({ id, state, missingBlueprints, closedText }) {
    switch (state) {
        case 'ready':
            return `<button type="button" class="rpg-btn rpg-btn-primary" data-heart-start="${escapeHtml(id)}">Start this repair</button>`;
        case 'short':
            return `<p>You need ${missingBlueprints} more Dusty Blueprint${missingBlueprints === 1 ? '' : 's'}.</p>`;
        case 'closed':
            return `<p>${escapeHtml(closedText)}</p>`;
        case 'waiting':
            return '<p>Finished. Watch the room.</p>';
        case 'in-progress':
            return '<p>In progress <a class="heart-project__link" href="#quests" data-nav-section="quests">See it in Quests</a></p>';
        default:
            return '<p>Repaired</p>';
    }
}

function detailHtml(project) {
    return `<p>${escapeHtml(project.description)}</p>`
        + `<p><strong>To complete:</strong> ${escapeHtml(project.completionPrompt)}</p>`
        + `<p><strong>Reward:</strong> ${escapeHtml(project.rewardText)}</p>`
        + actionHtml(project);
}

/** Which of the sprint's screens is up. The next sprint is another screen, a tick is not. */
const screenOf = ({ phase, running }) => `${phase} ${running?.id ?? ''}`;

export class RoomController extends BaseController {
    initialize() {
        this.room = this.dependencies.room;
        this.panel = document.querySelector(`[data-tab-panel="${this.room.section}"]`);
        if (!this.panel) return;
        this.dressPanel();

        this.scene = null;       // built on the first draw, so nothing loads before a visit
        this.visible = false;
        this.isOpen = false;     // asked at each visit
        this.run = 0;            // a playback stops once this moves on from its own number
        this.playing = false;    // from entering until playback ends
        this.stale = false;      // something changed while playing that the picture lacks
        this.camera = 'room';
        this.openId = null;
        this.rows = new Map();
        this.things = [];        // what can be placed here, and the saved picks: see findPlaces()
        this.picks = {};
        this.selected = [];      // ids of the atmospheres that show
        this.waitingForSpot = []; // those without a free spot when Decorate opened
        this.buying = null;      // id of the item whose purchase is on its way
        this.choseAnother = false; // another look of its group was put up meanwhile
        this.failedTints = new Set(); // groups whose color could not be shown
        this.isBehind = false;   // another tab changed roomDecor and this page has not drawn it
        this.stopDecorating();
        this.forgetVisit();

        const { stateAdapter, dependencies: { sprintSession } } = this;
        this.sprintPanel = createSprintPanel({
            root: this.part('sprint'),
            session: sprintSession,
            room: this.room.key,
            getAtmospheres: () => this.activeAtmospheres().map((atmosphere) => ({ ...atmosphere, hint: this.hintFor(atmosphere.id) })),
            getBooks: () => stateAdapter.getBooksByStatus('reading')
                .map((book) => ({ id: book.id, title: book.title, onQuest: stateAdapter.isBookOnActiveQuest(book) })),
            getBalance: () => stateAdapter.getPointBalance(),
            onSelect: (id) => this.onSelectAtmosphere(id),
            onSpend: () => this.spendPoints()
        });
        this.decoratePanel = createDecoratePanel({
            root: this.part('decorate'),
            getView: () => this.decorateView(),
            onTone: (tone) => this.chooseTone(tone),
            onPick: (groupId, itemId) => this.pickDecor(groupId, itemId),
            onBuy: () => void this.buyTried(),
            onPutBack: () => this.putBack(),
            onClose: () => this.closeDecorate()
        });
        this.placePanel = createPlacePanel({
            root: this.part('places'),
            getView: () => this.placesView(),
            onOpen: (spotId) => this.openPlace(spotId),
            onPick: (spotId, pieceId) => this.pickPlace(spotId, pieceId)
        });
        this.screen = screenOf(sprintSession.snapshot());
        this.unsubscribers = RERENDER_EVENTS.map((event) => stateAdapter.on(event, () => this.onStateChange()));
        // After the panel's own subscription, so its screen is already drawn here.
        this.unsubscribers.push(sprintSession.subscribe((sprint) => this.onSprint(sprint)));
        // The room being left goes first, whichever controller was built first: it closes a finished
        // sprint, which the room being entered must not draw.
        this.addEventListener(window, 'tos:tabChanged', ({ detail }) => {
            if (detail?.tabId !== this.room.section) this.onSection(detail?.tabId);
        }, { capture: true });
        this.addEventListener(window, 'tos:tabChanged', (event) => {
            const wasVisible = this.visible;
            this.onSection(event.detail?.tabId);
            // The second tap of a double tap on a link to the room would land on what is now under
            // it, such as End early. (A page that loads on the room has had no first tap.)
            if (this.visible && !wasVisible) ignorePointerClicks();
        });
        this.addEventListener(this.panel, 'click', (event) => this.onClick(event));
        this.addEventListener(document, 'visibilitychange', () => this.onReturn());
        this.addEventListener(window, 'focus', () => this.onReturn());
        this.addEventListener(this.panel, 'keydown', (event) => this.onKeyDown(event));
        this.addEventListener(window, 'storage', ({ key }) => {
            if (key !== STORAGE_KEYS.ROOM_DECOR) return;
            this.isBehind = true;
            this.catchUp();
            this.reloadIfOutdated();
        });
        // Its heading must be there to focus when the event has been dispatched.
        this.addEventListener(window, READING_SPRINT_EVENT, () => {
            if (this.decorating) this.closeDecorate({ focus: false });
        });
        this.onSection(getActiveTab());
    }

    destroy() {
        this.stopPlayback();
        (this.unsubscribers || []).forEach((off) => off());
        this.unsubscribers = [];
        this.sprintPanel?.destroy();
        this.decoratePanel?.destroy();
        this.placePanel?.destroy();
        this.scene?.destroy();
        super.destroy();
    }

    part(name) {
        return this.panel.querySelector(`[data-heart="${name}"]`);
    }

    /** What the room's data says about its panel. ui/shellNav.js looks for `data-room`. */
    dressPanel() {
        const { key, themes, palette } = this.room;
        const { ratio } = roomShape(this.room);
        this.panel.dataset.room = key;
        this.panel.style.setProperty('--room-ratio', ratio);
        if (ratio > WIDE_RATIO) {
            this.panel.dataset.shape = 'wide';
            this.part('frame').after(this.part('controls')); // below the picture, which it would cover
        }
        Object.entries(palette).forEach(([name, color]) => this.panel.style.setProperty(`--room-${name}`, color));
        if (themes.length < 2) this.part('theme')?.remove();
    }

    // --- Visits --------------------------------------------------------------

    onSection(tabId) {
        const visible = tabId === this.room.section;
        if (visible === this.visible) return;
        this.visible = visible;
        if (visible) this.enter();
        else this.leave();
    }

    enter() {
        this.isOpen = false;
        this.isBehind = false;
        this.refresh();
        if (this.isOpen) this.arrive();
        this.reloadIfOutdated();
    }

    /** The player comes in, or the room opens while they stand before it. */
    arrive() {
        this.playing = true; // play() draws, so the event of the first places must not
        if (!this.placeFirstThings()) this.refresh();
        this.selected.forEach((id) => this.placeAtmosphere(id));
        void this.play({ arriving: true });
    }

    /** Draw what another tab changed, once this page can be seen: a hidden one decodes no pictures. */
    catchUp() {
        if (!this.isBehind || !this.visible || document.hidden) return;
        this.isBehind = false;
        this.onStateChange();
    }

    onReturn() {
        if (!this.visible || document.hidden) return;
        this.catchUp();
        // A page left open overnight: "today" on the sprint's screens is another day now.
        if (this.drawnDate !== todayIsoDate()) {
            if (this.isOpen) this.refresh();
            else this.onStateChange(); // draws it, should it be open by now
        }
        this.reloadIfOutdated();
    }

    /**
     * Read the points and purchases again when another tab may have changed them: while Decorate
     * shows them, or when the item in use is not among the purchases this tab knows.
     */
    reloadIfOutdated() {
        const { stateAdapter } = this;
        const lacksItemInUse = () => {
            const owned = this.ownedIds();
            const { inUse } = stateAdapter.getRoomDecor();
            return groupsOf(this.room.key).map(({ id }) => inUse[id] ?? ORIGINAL).some((id) => id !== ORIGINAL && !owned.includes(id));
        };
        if (!this.visible || !this.isOpen || !(this.decorating || lacksItemInUse())) return;
        // Draw also when it sends no event: the other tab may have changed only roomDecor.
        stateAdapter.reloadSprintData().then(() => this.onStateChange()).catch((error) => console.error('The points could not be read again.', error));
    }

    leave() {
        this.stopPlayback();
        this.stopDecorating();
        this.playing = false;
        this.lookAt('room');
        this.setSkippable(false);
        this.announce('');
        this.forgetVisit();
        // The finished screen has been seen. (dismiss() leaves any other sprint alone.)
        if (this.isOpen) this.dependencies.sprintSession.dismiss();
    }

    /** What was not saved is remembered only until the player leaves. */
    forgetVisit() {
        this.unsavedShown = new Set();
        this.unsavedTheme = null;
        this.unsavedPlaces = null; // the room's first picks
    }

    // --- Drawing -------------------------------------------------------------

    /** Read the save again and update everything but the picture. */
    refresh() {
        const { stateAdapter } = this;
        this.drawnDate = todayIsoDate();
        const decor = stateAdapter.getRoomDecor();
        const { phase, running, setup } = this.dependencies.sprintSession.snapshot();
        const isSetup = phase === 'setup';
        this.decor = decor;
        this.askIfOpen();
        const look = this.chooseLook();
        this.choices = this.choicesIn(look);
        const completed = stateAdapter.getCompletedRestorationProjects();
        const shown = [...decor.shownRepairs, ...this.unsavedShown];
        this.selected = isSetup ? chosenAtmospheres(setup, this.activeAtmospheres()) : running.atmospheres;
        const places = this.findPlaces(repairsInRoom(completed, shown));
        const view = createRoomViewModel(this.room, {
            completed,
            shown,
            blueprints: stateAdapter.getDustyBlueprints(),
            activeQuests: stateAdapter.getActiveAssignments(),
            itemNames: this.things.map(({ name }) => name),
            theme: this.unsavedTheme || decor.theme,
            atmospheres: this.selected,
            reader: isSetup ? (this.decorating ? 'choosing' : null) : phase === 'running' ? 'reading' : 'finished',
            look,
            choices: this.choices,
            skinTone: decor.skinTone,
            places,
            markedSpot: this.openSpot
        });
        this.view = {
            ...view,
            projects: view.projects.map((project) => this.closeProject(project)),
            selectable: isSetup && !this.decorating
        };
        this.sprintPanel.render();
        this.panel.querySelectorAll('[data-heart-rest]').forEach((el) => {
            el.hidden = !this.isOpen || !isSetup || (this.decorating && el.dataset.heartRest === 'undecorated');
        });
        this.part('sprint').hidden = this.decorating;
        this.part('decorate').hidden = !this.decorating;
        this.part('places').hidden = !this.decorating;
        if (this.decorating) {
            this.decoratePanel.render();
            this.placePanel.render();
        }
        this.renderList();
        const themeButton = this.part('theme');
        if (themeButton) themeButton.textContent = this.view.theme === 'dark' ? 'Light theme' : 'Dark theme';
    }

    /** Open, or still locked: then the panel shows the room's name, a message and the way back. */
    askIfOpen() {
        const { isRoomOpen = () => true, sprintSession } = this.dependencies;
        const { key } = this.room;
        this.isOpen ||= isRoomOpen(key) || sprintSession.snapshot().running?.room === key;
        this.part('locked').hidden = this.isOpen;
        this.part('open').hidden = !this.isOpen;
        this.panel.toggleAttribute('data-room-locked', !this.isOpen); // ＋ then opens the Heart
    }

    /** A project that may not start yet. One under way or finished stays as it is. */
    closeProject(project) {
        const { closedText = () => null } = this.dependencies;
        const text = ['ready', 'short'].includes(project.state) ? closedText(project.id) : null;
        return text ? { ...project, state: 'closed', closedText: text } : project;
    }

    drawScene(options) {
        this.stale = false;
        this.scene ||= (this.dependencies.createScene || createRoomScene)({
            room: this.room,
            frame: this.part('frame'),
            onSelect: (projectId) => this.selectFromPicture(projectId),
            onTint: (groupId, isShown) => this.onTint(groupId, isShown)
        });
        return this.scene.show({ ...this.view, selectedId: this.openId }, options);
    }

    /** The picture changes now, or when playback ends. */
    drawSceneWhenIdle() {
        if (this.playing) this.stale = true;
        else void this.drawScene();
    }

    onStateChange() {
        if (!this.visible) return;
        const wasOpen = this.isOpen;
        this.refresh();
        if (!this.isOpen) return;
        if (!wasOpen) {
            this.arrive();
            return;
        }
        // A quest can be finished from the ＋ sheet with the room open: play its repair here.
        if (!this.playing && this.view.pending.length > 0) void this.play();
        else this.drawSceneWhenIdle();
    }

    // --- Reading sprints -----------------------------------------------------

    /** This month's active buffs, without the rows that are items or their modifiers. */
    activeAtmospheres() {
        const saved = this.stateAdapter.getAtmosphericBuffs();
        const today = todayIsoDate();
        return this.dependencies.ui.buildAtmosphereRows()
            .filter((row) => row.isActive && !row.isTrackableItem && !row.isModifierItem)
            .map(({ key, name }) => ({
                id: key,
                name,
                description: atmosphericBuffsById.get(key)?.description ?? '',
                loggedToday: Boolean(saved[key]?.loggedOn?.includes(today))
            }));
    }

    isReading() {
        return this.dependencies.sprintSession.snapshot().phase !== 'setup';
    }

    /** Called for every change of the sprint, also each second of the clock. */
    onSprint(sprint) {
        const previous = this.screen;
        this.screen = screenOf(sprint);
        if (!this.visible) return;
        if (!this.isOpen) {
            // Another tab may have started one in this room, which opens it here too.
            if (this.screen !== previous) this.onStateChange();
            return;
        }
        if (this.screen !== previous) this.onSprintScreen(sprint.phase);
        else if (sprint.phase === 'setup') this.onSetupChoice();
    }

    /** The player asked for an atmosphere, so like the theme it does not wait for playback. */
    onSetupChoice() {
        const shown = () => JSON.stringify([[...this.view.objects], this.view.places]);
        const before = shown();
        this.refresh();
        if (shown() === before) return; // a length or a book
        // A hidden page (the choice came from another tab) draws nothing before it can be seen.
        if (document.hidden) this.drawSceneWhenIdle();
        else void this.drawScene();
    }

    /** A sprint started, ended or was closed: by the player, the clock or another tab. */
    onSprintScreen(phase) {
        if (this.decorating) {
            if (phase === 'setup') return; // spendPoints() closed the sprint, and draws what follows
            this.stopDecorating();
        }
        const hadFocus = this.panel.contains(document.activeElement);
        // Another button is now where the last one was. A double tap, or a tap meant for End early
        // just as the time ran out, must not press it.
        ignorePointerClicks();
        this.refresh();
        const isSetup = phase === 'setup';
        if (isSetup) this.lookAt('room');
        void this.play({ arriving: isSetup });

        const { activeElement } = document;
        if (hadFocus && (activeElement === document.body || activeElement.closest('[hidden]'))) this.sprintPanel.focusHeading();
        // On the phone the picture is pinned over the top of the page: the screen starts below it.
        this.part('sprint').querySelector('[data-sprint="heading"]')
            .scrollIntoView({ block: matchesMedia(PHONE_QUERY) ? 'start' : 'nearest' });
    }

    // --- Decorating ----------------------------------------------------------

    ownedIds() {
        return this.stateAdapter.getRoomPurchases().map(({ id }) => id);
    }

    /** What each group shows, after dropping a preview that no longer makes sense. */
    chooseLook() {
        const ownedIds = this.ownedIds();
        const repairedIds = this.stateAdapter.getRepairsInRoom();
        const tried = findItem(this.trying);
        if (tried && !isGroupUnlocked(tried.group, repairedIds)) this.trying = null;
        else if (tried && ownedIds.includes(tried.id) && this.buying !== tried.id) {
            // Bought in another tab meanwhile.
            this.trying = null;
            this.message = { group: tried.group, text: `You already own ${tried.name}.` };
            this.announce(this.message.text);
        }
        const preview = this.trying ? { group: tried.group, itemId: tried.id } : null;
        const look = lookOf(this.room.key, { inUse: this.decor.inUse, ownedIds, preview, repairedIds });
        // The scene says again whether a color can be shown the next time one is wanted.
        Object.keys(look).filter((group) => !look[group]).forEach((group) => this.failedTints.delete(group));
        return look;
    }

    /** The items that change which picture shows, for the `choice` rules of the room's data. */
    choicesIn(look) {
        return Object.fromEntries(groupsOf(this.room.key)
            .filter(({ id, swaps }) => swaps && look[id])
            .map(({ id }) => [id, look[id].id]));
    }

    /** Can be called while the scene is drawing, so it only updates the panel. */
    onTint(groupId, isShown) {
        if (isShown) this.failedTints.delete(groupId);
        else this.failedTints.add(groupId);
        if (this.decorating) this.decoratePanel.render();
    }

    /** @returns {import('../components/DecoratePanel.js').DecorateView} */
    decorateView() {
        const balance = this.stateAdapter.getPointBalance();
        const owned = this.ownedIds();
        const repaired = this.stateAdapter.getRepairsInRoom();
        const completed = this.stateAdapter.getCompletedRestorationProjects();
        const tried = findItem(this.trying);
        return {
            balance,
            skinTone: this.decor.skinTone,
            buying: this.buying !== null,
            groups: groupsOf(this.room.key).map(({ id, name, lockedText: needsText, original, items }) => {
                const saved = this.decor.inUse[id];
                const inUse = owned.includes(saved) ? saved : ORIGINAL;
                const isTrying = tried?.group === id;
                const shown = isTrying ? tried.id : inUse;
                const stateOf = (itemId) => {
                    if (itemId === inUse) return 'in-use';
                    return itemId === ORIGINAL || owned.includes(itemId) ? 'owned' : 'for-sale';
                };
                let lockedText = null;
                if (!isGroupUnlocked(id, repaired)) {
                    if (isGroupUnlocked(id, [...repaired, ...this.view.pending])) lockedText = PLAY_FIRST;
                    else if (isGroupUnlocked(id, completed)) lockedText = REPAIRS_NOT_SAVED;
                    else lockedText = needsText.replace('{have}', this.view.repairedCount);
                }
                return {
                    id, name, lockedText,
                    tintFailed: this.failedTints.has(id),
                    items: [{ id: ORIGINAL, price: 0, ...original }, ...items].map((item) => ({
                        id: item.id, name: item.name, swatch: item.swatch, price: item.price,
                        state: stateOf(item.id), isShown: item.id === shown
                    })),
                    trying: isTrying ? {
                        itemId: tried.id, name: tried.name, price: tried.price,
                        // The points are gone a moment before the purchase answers.
                        missingPoints: this.buying === tried.id ? 0 : Math.max(0, tried.price - balance),
                        isRefusedAsLocked: this.message?.group === id && Boolean(this.message.isLocked)
                    } : null,
                    message: this.message?.group === id ? this.message.text : null
                };
            })
        };
    }

    /** Forget the mode, what is being tried and the last message. Draws nothing. */
    stopDecorating() {
        this.decorating = false;
        this.trying = null;       // id of the item for sale that the room shows
        this.message = null;      // { group, text }
        this.openSpot = null;     // id of the spot the player is choosing for
    }

    openDecorate() {
        this.stopDecorating();
        if (this.isReading()) return; // the sprint has the room
        this.decorating = true;
        ignorePointerClicks();
        this.refresh();
        this.waitingForSpot = this.selected.filter((id) => this.hintFor(id));
        void this.play(); // stops playback and draws the room
        this.lookAt('room');
        this.decoratePanel.focusHeading();
        this.part('decorate').querySelector('[data-decor="heading"]')
            .scrollIntoView({ block: matchesMedia(PHONE_QUERY) ? 'start' : 'nearest' });
        this.reloadIfOutdated();
    }

    /** Decorate first, so that the return to setup starts no playback. */
    spendPoints() {
        this.decorating = true;
        this.dependencies.sprintSession.dismiss();
        this.openDecorate();
    }

    /** `focus`: false when something else is about to take it. */
    closeDecorate({ focus = true } = {}) {
        this.stopDecorating();
        ignorePointerClicks();
        this.lookAt('room');
        this.refresh();
        // The hint said to make room here. What the player took out of its spot is not among these.
        this.waitingForSpot.forEach((id) => this.placeAtmosphere(id));
        if (focus) this.part('decorate-open').focus();
        void this.play({ arriving: true });
    }

    /** The panel and the picture, after a change that is not in the save. */
    redrawDecor() {
        if (!this.visible) return;
        this.refresh();
        this.drawSceneWhenIdle();
    }

    chooseTone(tone) {
        this.lookAt(this.room.readingCamera);
        // When it saves, its event redraws the room.
        if (!this.stateAdapter.setSkinTone(tone)) toast.error(LOOK_NOT_SAVED);
    }

    pickDecor(groupId, itemId) {
        this.lookAt(groupsOf(this.room.key).find(({ id }) => id === groupId).camera ?? 'room');
        const isOwned = itemId === ORIGINAL || this.ownedIds().includes(itemId);
        if (itemId === this.buying) this.choseAnother = false;
        else if (isOwned && groupId === findItem(this.buying)?.group) this.choseAnother = true;
        if (!isOwned) {
            this.trying = itemId;
            this.message = null;
            this.redrawDecor();
            if (matchesMedia(PHONE_QUERY)) {
                this.decoratePanel.revealRow(groupId, { behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
            }
            return;
        }
        // Pressing the one already up says nothing new, so what it last said stays.
        if (this.trying || this.stateAdapter.getRoomDecor().inUse[groupId] !== itemId) this.message = null;
        this.trying = null;
        if (this.stateAdapter.setDecorInUse(groupId, itemId)) return; // its event redraws the room
        toast.error(LOOK_NOT_SAVED);
        this.redrawDecor();
    }

    putBack() {
        this.trying = null;
        this.message = null;
        this.redrawDecor();
    }

    /** Buy the item being tried. More presses do nothing until the first has its answer. */
    async buyTried() {
        const item = findItem(this.trying);
        if (!item || this.buying) return;
        if (!isGroupUnlocked(item.group, this.stateAdapter.getRepairsInRoom())) {
            this.refusePurchase(item, 'locked');
            return;
        }
        this.buying = item.id;
        this.choseAnother = false;
        this.message = null;
        this.decoratePanel.render();
        const answer = await this.stateAdapter.buyDecoration(item.id).catch((error) => {
            console.error('The purchase failed.', error);
            return { ok: false, reason: 'storage' };
        });
        this.buying = null;
        if (answer.ok) this.useBought(item, answer.bought);
        else this.refusePurchase(item, answer.reason);
    }

    /**
     * Also when Decorate, or the room, was closed meanwhile: it is paid for. It is put up, unless
     * the player put up another look of its group while it was being paid for.
     */
    useBought(item, isNew) {
        const { stateAdapter } = this;
        const wasTrying = this.trying === item.id; // not when another color was tapped meanwhile
        if (wasTrying) this.trying = null;
        const say = (text) => { this.message = this.decorating ? { group: item.group, text } : null; };
        say(isNew ? `${item.name} is yours.` : `You already own ${item.name}.`);
        if (this.choseAnother) this.redrawDecor();
        else if (!stateAdapter.setDecorInUse(item.group, item.id)) {
            say("It's yours. Tap it to put it up.");
            this.redrawDecor();
        }
        if (!this.visible) return;
        this.announce(isNew
            ? `Bought ${item.name}. ${count(stateAdapter.getPointBalance(), 'point')} left.`
            : `You already own ${item.name}.`);
        if (!this.decorating || !wasTrying) return;
        this.decoratePanel.focusItem(item.group, item.id);
        ignorePointerClicks();
    }

    /** Nothing was paid. What is being tried stays, so the player can press Buy again. */
    refusePurchase(item, reason) {
        const missing = item.price - this.stateAdapter.getPointBalance();
        const text = {
            changed: 'Your save changed in another tab. Check your points and try again.',
            locked: `${item.name} is not unlocked yet.`,
            short: shortText(item.name, missing)
        }[reason];
        if (!text) toast.error("The purchase couldn't be saved. No points were spent.");
        if (!this.decorating) return;
        // The row works out by itself how many points are missing.
        this.message = text && reason !== 'short' ? { group: item.group, text, isLocked: reason === 'locked' } : null;
        if (text) this.announce(text); // before drawing, which may have newer news of the item
        this.redrawDecor();
        ignorePointerClicks(); // Buy is still there: a second tap must not try again unread
    }

    // --- What stands in the room ---------------------------------------------

    /** What the player can place here, when these repairs are in the room. */
    thingsWith(repairedIds) {
        const { stateAdapter } = this;
        return availableThings(this.room, {
            equipped: stateAdapter.getEquippedItems(),
            itemSlots: stateAdapter.getPassiveItemSlots(),
            familiarSlots: stateAdapter.getPassiveFamiliarSlots(),
            // Chosen for the sprint or not: each has its place on Decorate.
            activeBuffs: this.activeAtmospheres().map(({ id }) => id),
            repairedIds,
            choices: this.choices
        });
    }

    /**
     * Read the things, the spots and the picks again. An atmosphere's thing shows while it is
     * selected, as the room's own objects do; on Decorate all show, so they can be arranged.
     * @returns {Object<string, string>} Spot id → piece id, of what shows
     */
    findPlaces(repairedIds) {
        const { room, choices } = this;
        this.things = this.thingsWith(repairedIds);
        this.spots = offeredSpots(room, { repairedIds, choices });
        if (!this.spots.some(({ id }) => id === this.openSpot)) this.leaveSpot();
        this.picks = this.stateAdapter.getPlaced(room.key) ?? this.unsavedPlaces ?? {};
        const showing = this.things.filter(({ id, from }) =>
            from !== 'atmosphere' || this.decorating || this.selected.includes(id));
        return shownPlaces(room, this.picks, showing);
    }

    /**
     * Place what the room starts with, if that was never done. A repair counts once it is finished,
     * played or not: the cat's blanket is about to be there, and the cat was always on it.
     * @returns {boolean} false when the save refused; refresh() then shows them for this visit
     */
    placeFirstThings() {
        const { stateAdapter, room: { key } } = this;
        if (stateAdapter.getPlaced(key)) return true;
        const picks = this.unsavedPlaces
            ?? firstPlaces(this.room, this.thingsWith(stateAdapter.getCompletedRestorationProjects()));
        this.unsavedPlaces = stateAdapter.placeOnce(key, picks) ? null : picks;
        return this.unsavedPlaces === null;
    }

    /**
     * What stands where once these repairs have played. The save is read here: a repair that another
     * tab has shown is in it already, and moves nothing a second time.
     * @returns {Object<string, string>|undefined} undefined when the room was never placed
     */
    picksAfter(ids) {
        const { stateAdapter, room, choices } = this;
        const picks = stateAdapter.getPlaced(room.key) ?? this.unsavedPlaces;
        if (!picks) return undefined;
        const { shownRepairs } = stateAdapter.getRoomDecor();
        const [before, after] = [shownRepairs, [...shownRepairs, ...ids]]
            .map((shown) => repairsInRoom(stateAdapter.getCompletedRestorationProjects(), shown));
        return takeOwnPlaces(room, picks, this.thingsWith(after), { before, after, choices });
    }

    /** @returns {import('../components/PlacePanel.js').PlaceView} */
    placesView() {
        const { openSpot, picks, view: { places } } = this;
        const pieceIn = (spotId) => places.find(({ spot }) => spot === spotId)?.piece;
        const nameOfSpot = (id) => this.spots.find((spot) => spot.id === id)?.name ?? null;
        return {
            spots: this.spots.map(({ id, name, kind, only }) => ({
                id, name,
                kind: only ? 'own' : kind,
                isOpen: id === openSpot,
                holds: pieceName(picks[id]),
                isWaiting: pieceIn(id) !== picks[id]
            })),
            things: this.things.filter(({ spots }) => spots.includes(openSpot)).map(({ id, name, from, hasPicture }) => {
                const at = places.find(({ piece }) => piece === id)?.spot;
                const isHere = at !== undefined && at === openSpot;
                return {
                    id, name, note: THING_NOTES[from], hasPicture, isHere,
                    elsewhere: isHere ? null : nameOfSpot(at), comesBack: this.comesBack(id)
                };
            })
        };
    }

    /** The camera a spot is looked at with: its own, or the whole room. */
    cameraOf(spotId) {
        return this.room.spots.find(({ id }) => id === spotId)?.camera ?? 'room';
    }

    /** No spot is being chosen for. From its camera back to the whole room; any other view stays. */
    leaveSpot() {
        if (this.openSpot && this.camera === this.cameraOf(this.openSpot)) this.lookAt('room');
        this.openSpot = null;
    }

    /** Open the list of a spot and point the spot out, or close the list. */
    openPlace(spotId) {
        if (spotId) {
            this.openSpot = spotId;
            this.lookAt(this.cameraOf(spotId));
        } else {
            this.leaveSpot();
        }
        this.redrawDecor();
    }

    /** The panel says what changed, so nothing is announced here. */
    pickPlace(spotId, pieceId) {
        this.lookAt(this.cameraOf(spotId));
        // The first things must be saved before this pick: it marks the room as placed.
        const isSaved = this.placeFirstThings() && this.stateAdapter.setPlaced(this.room.key, spotId, pieceId);
        if (!isSaved) toast.error(LOOK_NOT_SAVED); // when it saves, its event redraws the room
        else this.waitingForSpot = this.waitingForSpot.filter((id) => id !== pieceId);
    }

    /**
     * Give the thing of a selected atmosphere a spot, if it needs one and one is free.
     * @returns {boolean} false when the save refused
     */
    placeAtmosphere(id) {
        const picks = this.stateAdapter.getPlaced(this.room.key) ?? this.unsavedPlaces ?? {};
        const spotId = spotForSelected(this.room, picks, this.things, id);
        // The first things must be saved before this one, as in pickPlace(). Its event redraws the room.
        return !spotId || Boolean(this.placeFirstThings() && this.stateAdapter.setPlaced(this.room.key, spotId, id));
    }

    onSelectAtmosphere(id) {
        if (!this.placeAtmosphere(id)) toast.error(LOOK_NOT_SAVED);
        this.announce(this.hintFor(id) ?? '');
    }

    /** Why a selected atmosphere does not show in the room. */
    hintFor(id) {
        const hasNoSpot = this.selected.includes(id) && spotForSelected(this.room, this.picks, this.things, id) === null;
        return hasNoSpot ? NO_FREE_SPOT : null;
    }

    /**
     * While decorating: whether the thing of a selected atmosphere is out of its spot and gets one on
     * the next visit. Those that waited come first, with Done, then the others as in arrive(): each
     * may take the last free spot from the next.
     */
    comesBack(id) {
        let { picks } = this;
        for (const other of [...this.waitingForSpot, ...this.selected]) {
            const spotId = spotForSelected(this.room, picks, this.things, other);
            if (spotId && other === id) return !this.waitingForSpot.includes(id);
            if (spotId) picks = withPick(this.room, picks, spotId, other);
        }
        return false;
    }

    // --- The list of projects ------------------------------------------------

    /** Rows are updated in place, so a change never takes keyboard focus away. */
    renderList() {
        const { projects, repairedCount } = this.view;
        this.part('progress').textContent = `${repairedCount} of ${projects.length} projects repaired`;
        projects.forEach((project) => {
            if (!this.rows.has(project.id)) this.rows.set(project.id, this.createRow(project));
            const { item, button, status, detail } = this.rows.get(project.id);
            const isOpen = project.id === this.openId;
            item.dataset.state = project.state;
            button.setAttribute('aria-expanded', String(isOpen));
            status.textContent = statusText(project);
            detail.hidden = !isOpen;
            const drawn = `${project.state} ${project.missingBlueprints} ${project.closedText ?? ''}`;
            if (detail.dataset.drawn !== drawn) {
                detail.dataset.drawn = drawn;
                detail.innerHTML = detailHtml(project);
            }
        });
    }

    createRow({ id, name }) {
        const item = document.createElement('li');
        item.className = 'heart-project';
        item.dataset.projectId = id;
        const detailId = `heart-project-${id}`;
        item.innerHTML = `
            <button type="button" class="heart-project__row" data-heart-row="${escapeHtml(id)}" aria-controls="${escapeHtml(detailId)}">
                <span class="heart-project__name">${escapeHtml(name)}</span>
                <span class="heart-project__status"></span>
            </button>
            <div class="heart-project__detail" id="${escapeHtml(detailId)}"></div>`;
        this.part('projects').append(item);
        return {
            item,
            button: item.querySelector('.heart-project__row'),
            status: item.querySelector('.heart-project__status'),
            detail: item.querySelector('.heart-project__detail')
        };
    }

    announce(text) {
        this.part('live').textContent = text;
    }

    announceRepairs(ids) {
        this.announce(`Repaired: ${ids.map((id) => restorationProjects[id].name).join(', ')}.`);
    }

    lookAt(camera) {
        if (camera === this.camera) return;
        this.camera = camera;
        this.scene.lookAt(camera);
        this.part('look').textContent = camera === 'room' ? 'Look closer' : 'Whole room';
    }

    /** Skip takes the camera button's place while playback moves the camera. */
    setSkippable(skippable) {
        const [skip, look] = [this.part('skip'), this.part('look')];
        const [next, previous] = skippable ? [skip, look] : [look, skip];
        const hadFocus = document.activeElement === previous;
        next.hidden = false;
        if (hadFocus) next.focus({ preventScroll: true });
        previous.hidden = true;
    }

    // --- Playback ------------------------------------------------------------

    /** Whatever play() is waiting for, it does nothing more. */
    stopPlayback() {
        this.run = (this.run || 0) + 1;
        this.stopWaitingForPage?.();
    }

    /** For a hidden page: resolves when it can be seen, or when playback is stopped. */
    pageVisible() {
        return new Promise((resolve) => {
            const onChange = () => { if (!document.hidden) this.stopWaitingForPage(); };
            this.stopWaitingForPage = () => {
                document.removeEventListener('visibilitychange', onChange);
                this.stopWaitingForPage = null;
                resolve();
            };
            document.addEventListener('visibilitychange', onChange);
        });
    }

    /**
     * Show the room as last seen, then play each repair finished since, oldest first. During a
     * sprint, show the reading place instead, and in Decorate just the room: every repair waits.
     * `arriving`: the visit starts here (the room is still fading in), or the camera has just come
     * back from a sprint or from Decorate.
     */
    async play({ arriving = false } = {}) {
        this.stopPlayback();
        const { run } = this;
        const stopped = () => run !== this.run;
        this.playing = true;

        // Browsers do not decode pictures in a hidden page: they would count as missing.
        if (document.hidden) {
            await this.pageVisible();
            if (stopped()) return;
            this.refresh(); // another tab may have changed the save meanwhile
        }
        if (this.isReading()) {
            this.stale = true;
            this.endPlayback();
            this.lookAt(this.room.readingCamera);
            return;
        }
        if (this.decorating) {
            this.stale = true;
            this.endPlayback();
            return;
        }
        await this.drawScene();
        if (stopped()) return;
        if (this.part('frame').classList.contains('heart-frame--no-art')) {
            // Nothing to watch: count them as repaired for now, and play them another day.
            this.showForThisVisit(this.view.pending);
            this.stale = true;
            this.endPlayback();
            return;
        }

        if (arriving && this.view.pending.length > 0 && !prefersReducedMotion()) {
            this.setSkippable(!isCalculationReceiptOpen());
            if (document.hidden) await this.pageVisible();
            if (stopped()) return;
            await wait(ARRIVE_MS);
            if (stopped()) return;
        }

        let moved = false;
        for (let id = this.nextPending(); id; id = this.nextPending()) {
            // The completion event that starts playback comes just before its receipt opens, so
            // this is checked here, after an await, rather than in onStateChange().
            if (isCalculationReceiptOpen()) {
                this.setSkippable(false);
                await receiptClosed();
                if (stopped()) return;
                continue; // there may be another
            }
            if (document.hidden) {
                await this.pageVisible();
                if (stopped()) return;
                continue; // a receipt may have opened
            }
            if (prefersReducedMotion()) {
                this.showAllPending({ onlyLoaded: true });
                return;
            }
            if (!this.hasPictures(id)) {
                this.showForThisVisit([id]);
                void this.drawScene();
                continue;
            }
            moved = true;
            this.setSkippable(true);
            this.lookAt(this.view.projects.find((project) => project.id === id).camera);
            await wait(LOOK_MS);
            if (stopped()) return;
            // Something came up meanwhile: the checks above deal with it.
            if (isCalculationReceiptOpen() || document.hidden || !this.hasPictures(id)) continue;

            this.markShown([id]);
            this.announceRepairs([id]);
            if (id === this.room.lights) {
                await this.drawScene({ lightChandelier: true });
            } else {
                void this.drawScene();
                await wait(FADE_MS);
            }
            if (stopped()) return;
        }
        if (moved) this.lookAt('room');
        this.endPlayback();
    }

    /**
     * The next repair to play. The save is read again each time: a repair finished meanwhile joins
     * the end, and one that another tab has shown (which sends no event here) does not play twice.
     */
    nextPending() {
        const { repairedCount } = this.view;
        this.refresh();
        if (this.view.repairedCount !== repairedCount) this.stale = true;
        return this.view.pending[0];
    }

    /** Whether everything a repair adds to the room, as it now is, can be seen. */
    hasPictures(id, repaired = this.repairedIds()) {
        return this.scene.hasLoaded(layersAddedBy(this.room, id, repaired, this.choices));
    }

    repairedIds() {
        return this.view.projects.filter(({ state }) => state === 'repaired').map((project) => project.id);
    }

    /**
     * Skip, or reduced motion: everything left appears at once.
     * `onlyLoaded` records just the repairs whose pictures loaded; Skip records all that are still
     * waiting, since the player chose not to watch. A repair already held back for a missing
     * picture is no longer waiting, so it stays unsaved.
     */
    showAllPending({ onlyLoaded = false } = {}) {
        this.stopPlayback();
        const { pending } = this.view;
        const repaired = this.repairedIds();
        const seen = pending.filter((id, i) => !onlyLoaded || this.hasPictures(id, [...repaired, ...pending.slice(0, i)]));
        const unseen = pending.filter((id) => !seen.includes(id));
        if (unseen.length > 0) this.showForThisVisit(unseen);
        if (seen.length > 0) {
            this.markShown(seen);
            this.announceRepairs(seen);
        }
        this.stale = true; // even with nothing left: drawing again ends the chandelier's candles
        this.lookAt('room');
        this.endPlayback();
    }

    endPlayback() {
        this.playing = false;
        this.setSkippable(false);
        if (this.stale) void this.drawScene();
    }

    /**
     * Record repairs as shown, with the things that take their own places by them; if the save
     * refuses, treat the repairs as shown for this visit. They play again on the next one.
     */
    markShown(ids) {
        const picks = this.picksAfter(ids);
        // When it saves, its event refreshes the list.
        if (!this.stateAdapter.markRepairsShown(ids, picks && { [this.room.key]: picks })) this.showForThisVisit(ids);
    }

    showForThisVisit(ids) {
        ids.forEach((id) => this.unsavedShown.add(id));
        this.refresh();
    }

    // --- Controls ------------------------------------------------------------

    onClick(event) {
        const button = event.target instanceof Element ? event.target.closest('button') : null;
        if (!button) return;
        const { heart, heartRow, heartStart } = button.dataset;
        if (heartRow) this.openRow(heartRow === this.openId ? null : heartRow);
        else if (heartStart) this.startProject(heartStart);
        else if (heart === 'theme') this.switchTheme();
        else if (heart === 'look') this.lookAt(this.camera === 'room' ? this.room.readingCamera : 'room');
        else if (heart === 'skip') this.showAllPending();
        else if (heart === 'decorate-open') this.openDecorate();
    }

    /**
     * A held Enter presses once. Done hands focus to the Decorate button and Buy to the item, so
     * the key's repeats would press those next, or buy again after a refusal.
     */
    onKeyDown(event) {
        if (event.key !== 'Enter' || !event.repeat || !(event.target instanceof Element)) return;
        if (event.target.closest('[data-heart="decorate"], [data-heart="decorate-open"]')) event.preventDefault();
    }

    openRow(projectId) {
        this.openId = projectId;
        this.renderList();
        this.drawSceneWhenIdle(); // its outline is highlighted
    }

    selectFromPicture(projectId) {
        this.openRow(projectId);
        this.rows.get(projectId)?.item.scrollIntoView({
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
            block: 'nearest'
        });
    }

    switchTheme() {
        const theme = this.view.theme === 'dark' ? 'light' : 'dark';
        this.unsavedTheme = null;
        const saved = this.stateAdapter.setRoomTheme(theme);
        if (!saved) {
            this.unsavedTheme = theme;
            this.refresh();
        }
        // The event redrew the room unless a write was refused or playback is running. The player
        // asked for this one, so it does not wait; it shows no repair that has not played.
        if (!saved || this.playing) void this.drawScene();
    }

    startProject(projectId) {
        const { stateAdapter, dependencies: { onQuestStarted } } = this;
        const result = startRestorationProject({ projectId, stateAdapter });
        if (!result.ok) {
            const { level, text } = startFailureMessage(result, restorationProjects[projectId]);
            toast[level](text);
            return;
        }
        this.saveState();
        if (onQuestStarted) onQuestStarted(result.quest);
        else toast.success('Restoration quest added to your active quests');
    }
}
