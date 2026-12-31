/**
 * LibraryPanel - the list below the library map: the six wings, one wing with its rooms and
 * projects, or one room, whichever the view's place names.
 *
 * It draws a LibraryView (viewModels/libraryMapViewModel.js) and never reads or writes the save.
 * What it reports is which place the player asks for and which project they start.
 *
 * NOTES FOR THE CALLER
 * - render() replaces only the elements that changed. If the focused one was replaced, focus goes to
 *   the button for the same wing, room or project, or else to the heading.
 * - Going to another place replaces everything under the heading. Where focus goes then is the
 *   caller's choice: focusHeading(), focusWing() or focusRoom(). The heading is always the same element.
 * - A picture that failed stays hidden until the player goes to another place, or until open().
 * - A project the player cannot afford has a button too, which says what is missing. It reports a press
 *   like any other: the caller refuses it and says why.
 * - A locked wing lists only the projects that may start already, and below them what the others wait for.
 *   With `projects: null` it shows only the counts and that text.
 * - "Enter the room" is drawn for whatever has an `enter`: the Heart's wing, a room, a project's card.
 * - The panel is inside the sheet's form, which saves every field with an id: nothing here may have one.
 */

import { returnFocus } from '../ui/returnFocus.js';
import { toLocalOrCdnUrl } from '../utils/imageCdn.js';
import { escapeHtml } from '../utils/sanitize.js';

const PROJECT_CLASSES = { completed: 'completed', 'in-progress': 'in-progress', ready: 'available', short: 'unaffordable', closed: 'closed' };

const roomsText = ({ cleared, totalRooms }) => `${cleared} of ${totalRooms} rooms cleared`;
const projectsText = ({ projectsDone, projectsTotal }) => `${projectsDone} of ${projectsTotal} projects restored`;
/** The Heart has no dungeon rooms to count. */
const countsText = (wing) => [wing.totalRooms > 0 && roomsText(wing), projectsText(wing)].filter(Boolean).join(' • ');
const wingStateText = ({ isLocked, isRestored }) => (isLocked ? 'Locked' : isRestored ? 'Restored' : 'Open');
const wingLook = ({ isLocked, isRestored }) => (isLocked ? 'locked' : isRestored ? 'restored' : 'open');

const capitalized = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** The small picture of a look; the words beside it say the same. */
const signHtml = (look) => `<span class="library-sign library-sign--${look}" aria-hidden="true"></span>`;
const stateHtml = (look, text) => `<span class="library-row__state">${signHtml(look)} ${text}</span>`;

function roomProgressHtml({ challengeDone, encountersDone }) {
    return [
        challengeDone && '<span class="library-done">Challenge ✓</span>',
        encountersDone > 0 && `<span class="library-done">${encountersDone} encounter${encountersDone === 1 ? '' : 's'} ✓</span>`
    ].filter(Boolean).join(' ');
}

function libraryHtml({ wings }) {
    const rows = wings.map((wing) => `
        <li><button type="button" class="library-row" data-go-wing="${escapeHtml(wing.id)}" style="--wing-accent: ${escapeHtml(wing.colors.accent)}">
            <span class="library-row__name">${escapeHtml(wing.name)}</span>
            ${stateHtml(wingLook(wing), wingStateText(wing))}
            <span class="library-row__note">${escapeHtml(wing.genres.slice(0, 3).join(' • '))}</span>
            <span class="library-row__note">${countsText(wing)}</span>
        </button></li>`).join('');
    return `
        <ul class="library-legend" aria-label="What the map shows">
            <li>${signHtml('locked')} Locked</li>
            <li>${signHtml('ruined')} In ruins</li>
            <li>${signHtml('restored')} Restored</li>
            <li>${signHtml('enter')} Open to enter</li>
        </ul>
        <ul class="library-rows">${rows}</ul>`;
}

/**
 * Not `disabled`, which would take the button from the Tab key and drop its focus when blueprints are spent.
 * What is missing is part of its name: a description would need an id, and nothing in the form may have one.
 */
function startButtonHtml({ state, missingBlueprints }, id) {
    const [attributes, text] = state === 'short'
        ? [' aria-disabled="true"', `Not enough blueprints <span class="add-to-quest-tracker-btn__missing">You need ${missingBlueprints} more</span>`]
        : ['', 'Add to Quest Tracker'];
    return `<button type="button" class="add-to-quest-tracker-btn" data-project-id="${id}"${attributes}>${text}</button>`;
}

const linkHtml = ({ section }, className, attributes = '') => `<a class="${className}"${attributes} data-nav-section="${escapeHtml(section)}" href="#${escapeHtml(section)}">Enter the room</a>`;
const enterHtml = (enter) => (enter ? linkHtml(enter, 'rpg-btn rpg-btn-primary heart-room__link heart-room__link--wing') : '');

/** `withEnter`: false where the way into the project's room is above the card already. */
function projectHtml(project, { withEnter }) {
    const id = escapeHtml(project.id);
    const book = project.completedWith;
    const author = book?.author ? ` by ${escapeHtml(book.author)}` : '';
    const endings = {
        completed: `<div class="completed-badge">✓ Completed</div>${book ? `
            <div class="completed-book-info"><strong>Completed with:</strong> <em>${escapeHtml(book.title)}</em>${author}</div>` : ''}`,
        'in-progress': `<div class="in-progress-badge">In progress</div>
            <a class="library-link" href="#quests" data-nav-section="quests" data-project-id="${id}">See it in Quests</a>`,
        closed: `<p class="project-closed">${escapeHtml(project.closedText)}</p>`
    };
    const ending = endings[project.state] ?? startButtonHtml(project, id);
    return `
        <div class="project-card ${PROJECT_CLASSES[project.state]}" data-project-id="${id}">
            <div class="project-header">
                <h4>${escapeHtml(project.name)}</h4>
                <span class="project-cost"><span class="blueprint-icon" aria-hidden="true">📜</span> ${project.cost}<span class="visually-hidden"> Dusty Blueprints</span></span>
            </div>
            <p class="project-description">${escapeHtml(project.description)}</p>
            <div class="project-prompt"><strong>To Complete:</strong> ${escapeHtml(project.completionPrompt)}</div>
            <div class="project-reward"><strong>Reward:</strong> ${escapeHtml(project.rewardText)}</div>
            ${ending}
            ${withEnter && project.enter ? linkHtml(project.enter, 'library-link project-enter', ` data-enter-from="${id}"`) : ''}
        </div>`;
}

const projectsHtml = (projects, options) => `<div class="projects-grid">${projects.map((project) => projectHtml(project, options)).join('')}</div>`;

/** A restored wing has unfinished projects when they were added after it was completed. */
function newProjectsText(projects) {
    const count = projects.filter(({ state }) => state !== 'in-progress').length;
    if (count === 0) return 'Restored. Its new projects are in progress.';
    return `Restored. ${count} new project${count === 1 ? ' is' : 's are'} available.`;
}

/** What the wing's projects are waiting for. */
function projectsStateText({ isLocked, isHeart, isRestored, projects, projectsDone, projectsTotal }, heart) {
    if (isLocked) {
        // Locked again after its projects were done: a dungeon quest was deleted.
        if (projectsDone === projectsTotal) return 'Every project in this wing is restored.';
        if (projectsDone + (projects?.length ?? 0) === projectsTotal) return "The wing's other projects are restored.";
        return `Complete all dungeon rooms in this wing to unlock ${projects ? "the wing's other " : ''}restoration projects.`;
    }
    const unfinished = projects.filter(({ state }) => state !== 'completed');
    if (isRestored && unfinished.length > 0) return newProjectsText(unfinished);
    if (isHeart && isRestored && heart.look !== 'restored') return 'Every repair is done. Enter the room to see it finished.';
    if (isRestored) return 'Every project in this wing is restored.';
    return isHeart ? 'Restoration projects are available.' : 'All rooms complete! Restoration projects are available.';
}

function roomRowHtml(room) {
    const progress = roomProgressHtml(room);
    return `
        <li><button type="button" class="library-row" data-go-room="${escapeHtml(room.number)}">
            <span class="library-row__name">${escapeHtml(room.name)}</span>
            ${stateHtml(room.look, capitalized(room.lookText))}
            ${progress ? `<span class="library-row__note">${progress}</span>` : ''}
        </button></li>`;
}

function wingHtml(wing, { heart }) {
    const state = `<p class="library-panel__projects-state">${projectsStateText(wing, heart)}</p>`;
    const cards = wing.projects ? projectsHtml(wing.projects, { withEnter: !wing.enter }) : '';
    return `
        <p class="library-panel__state">${signHtml(wingLook(wing))} ${wingStateText(wing)} • ${countsText(wing)}</p>
        <p class="library-panel__theme">${escapeHtml(wing.theme)}</p>
        <div class="library-panel__genres">${wing.genres.map((genre) => `<span class="genre-tag">${escapeHtml(genre)}</span>`).join(' ')}</div>
        ${enterHtml(wing.enter)}
        ${wing.rooms.length > 0 ? `<h4 class="library-panel__subheading">Dungeon Rooms</h4>
        <ul class="library-rows">${wing.rooms.map(roomRowHtml).join('')}</ul>` : ''}
        <h4 class="library-panel__subheading">Restoration Projects</h4>
        ${wing.isLocked ? cards + state : state + cards}`;
}

/** The room's own piece of the map. Its box keeps its height whether or not the piece loads. */
function pictureHtml({ look, pieces }, failed) {
    const url = toLocalOrCdnUrl(look === 'restored' ? pieces.restored : pieces.ruined);
    return `
        <div class="library-panel__picture"><img src="${escapeHtml(url)}" alt=""${look === 'locked' ? ' class="library-map__piece--locked"' : ''}${failed.has(url) ? ' hidden' : ''}></div>`;
}

function roomHtml(room, wing, picture) {
    const progress = roomProgressHtml(room);
    return `
        ${picture}
        <p class="library-panel__state">${signHtml(room.look)} ${escapeHtml(room.stateText)}</p>
        ${progress ? `<p>${progress}</p>` : ''}
        <p>${escapeHtml(wing.name)} • ${roomsText(wing)}</p>
        ${enterHtml(room.enter)}
        <button type="button" class="rpg-btn rpg-btn-secondary library-panel__to-wing" data-go-wing="${escapeHtml(wing.id)}">${wing.isLocked
            ? `About ${escapeHtml(wing.name)}` : "See this wing's restoration projects"}</button>
        ${room.steps ? `<h4 class="library-panel__subheading library-panel__steps">Restoration Projects</h4>
        ${projectsHtml(room.steps, { withEnter: !room.enter })}` : ''}`;
}

/** Give `el` the children of `next`, but keep every element that is the same already. */
function patch(el, next) {
    const before = [...el.childNodes];
    const after = [...next.childNodes];
    if (before.length !== after.length) {
        el.replaceChildren(...after);
        return;
    }
    before.forEach((child, i) => {
        const wanted = after[i];
        if (child.isEqualNode(wanted)) return;
        const differsInside = child.firstChild && wanted.firstChild
            && child.cloneNode(false).isEqualNode(wanted.cloneNode(false));
        if (differsInside) patch(child, wanted);
        else child.replaceWith(wanted);
    });
}

/**
 * @param {Object} options
 * @param {HTMLElement} options.root - Filled by render()
 * @param {(place: { wingId: string, roomNumber: string|null }) => void} options.onGo - A wing or room was pressed
 * @param {(projectId: string) => void} options.onStart - Add to Quest Tracker was pressed
 */
export function createLibraryPanel({ root, onGo, onStart }) {
    let view = null;
    let shownPlace = null;
    const failed = new Set(); // URLs of pictures that failed since the player came to this place, or to the section

    const heading = () => root.querySelector('[data-library="heading"]');
    const wingButton = (id) => root.querySelector(`[data-go-wing="${id}"]`);
    const roomButton = (number) => root.querySelector(`[data-go-room="${number}"]`);

    function successorOf({ goWing, goRoom, projectId, enterFrom, navSection }) {
        if (goWing) return wingButton(goWing);
        if (goRoom) return roomButton(goRoom);
        if (projectId) return root.querySelector(`:is(a, button)[data-project-id="${projectId}"]`);
        if (enterFrom) return root.querySelector(`[data-enter-from="${enterFrom}"]`);
        return navSection ? root.querySelector(`a[data-nav-section="${navSection}"]:not([data-enter-from])`) : null;
    }

    /**
     * @param {Object} next - A LibraryView
     * @param {Object} options
     * @param {boolean} options.showPicture - Whether a room comes with its picture
     */
    function render(next, { showPicture }) {
        view = next;
        const { place: { wingId, roomNumber }, wings } = view;
        const place = `${wingId ?? ''}/${roomNumber ?? ''}`;
        if (place !== shownPlace) failed.clear();
        shownPlace = place;

        const wing = wings.find(({ id }) => id === wingId);
        const room = wing?.rooms.find(({ number }) => number === roomNumber);
        const body = room ? roomHtml(room, wing, showPicture ? pictureHtml(room, failed) : '')
            : wing ? wingHtml(wing, view)
                : libraryHtml(view);
        const { name } = room || wing || { name: 'The library' };
        const template = document.createElement('template');
        // Another place is another element, so that no button of the last one lives on in it.
        template.innerHTML = `<h3 class="library-panel__heading" data-library="heading" tabindex="-1">${escapeHtml(name)}</h3>`
            + `<div data-shown="${escapeHtml(place)}">${body}</div>`;

        const focused = document.activeElement;
        const hadFocus = root.contains(focused);
        patch(root, template.content);
        if (hadFocus && !root.contains(focused)) returnFocus(successorOf(focused.dataset) || heading());
    }

    function onClick(event) {
        const button = event.target instanceof Element ? event.target.closest('button') : null;
        if (!button) return;
        const { goWing, goRoom, projectId } = button.dataset;
        if (goWing) onGo({ wingId: goWing, roomNumber: null });
        else if (goRoom) onGo({ wingId: view.place.wingId, roomNumber: goRoom });
        else if (projectId) onStart(projectId);
    }

    function onPictureError({ target }) {
        if (target.tagName !== 'IMG') return;
        failed.add(target.getAttribute('src'));
        target.hidden = true;
    }

    /** At once, and no further than it takes. The space around it is `scroll-margin` in library-map.css. */
    const reveal = (el) => el.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });

    /** For a step back: the key that made it may still be down, and must not press the row. */
    function focusRow(row, scroll) {
        const target = row || heading();
        returnFocus(target);
        if (scroll) reveal(target);
    }

    root.addEventListener('click', onClick);
    root.addEventListener('error', onPictureError, true); // it does not bubble

    return {
        /** The section was opened: the next render() asks once more for a picture that failed. */
        open: () => failed.clear(),
        render,
        /** @param {{ scroll?: boolean }} [options] - scroll: bring it into view if it is not */
        focusHeading({ scroll = false } = {}) {
            heading().focus({ preventScroll: true });
            if (scroll) reveal(heading());
        },
        focusWing: (wingId, { scroll = false } = {}) => focusRow(wingButton(wingId), scroll),
        focusRoom: (roomNumber, { scroll = false } = {}) => focusRow(roomButton(roomNumber), scroll),
        destroy() {
            root.removeEventListener('click', onClick);
            root.removeEventListener('error', onPictureError, true);
        }
    };
}
