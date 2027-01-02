/**
 * SprintPanel - the reading sprint's screens beside the room: set up, running, saving (or not
 * saved) and finished. It draws what sprintSession says and passes the player's choices back;
 * RoomController owns everything around it (the picture, the camera, repairs).
 *
 * A screen's HTML holds only what cannot change while it is up, and is replaced only when it
 * differs. The clock, the pressed choices, the chosen book and the balance are set on the elements
 * already there, so a tick or a tap never takes focus or closes the book list.
 *
 * The heading is one element for every screen. Whoever changes the screen lands on it, never on
 * the next button: a held Enter would press that too.
 *
 * The panel is inside the character sheet's form, which saves every element with an id. So
 * nothing here has one, and every button is type="button".
 */

import { GAME_CONFIG } from '../config/gameConfig.js';
import { atmosphericBuffsById } from '../character-sheet/data.js';
import { todayIsoDate } from '../services/FundLedgerService.js';
import { count, formatClock, outcomeText } from '../services/sprintRules.js';
import { toast } from '../ui/toast.js';
import { STEPPER_MAX } from '../ui/Stepper.js';
import { escapeHtml } from '../utils/sanitize.js';

/** The remembered atmospheres that can still be chosen: the active ones. */
export function chosenAtmospheres(setup, atmospheres) {
    return setup.atmospheres.filter((id) => atmospheres.some((atmosphere) => atmosphere.id === id));
}

const HEADINGS = {
    setup: () => 'Read here',
    running: () => 'Reading',
    saving: () => 'Saving your sprint…',
    unsaved: () => 'Sprint finished',
    finished: ({ result }) => (result.minutes < 1 ? outcomeText(result) : `You read for ${count(result.minutes, 'minute')}`)
};

function button(name, label, style = 'primary') {
    return `<button type="button" class="rpg-btn rpg-btn-${style} heart-sprint__action" data-sprint="${name}">${label}</button>`;
}

/** The finished screen's ways on. */
const NEXT = `${button('again', 'Read again')}
        ${button('spend', 'Spend points', 'secondary')}`;

const BALANCE = '<p class="heart-sprint__balance" data-sprint="balance"></p>';

/** @param {{ id: string, title: string }|null} current - The book already chosen, which may have left the list */
function bookHtml(books, current = null) {
    const isListed = !current || books.some(({ id }) => id === current.id);
    if (books.length === 0 && isListed) return '';
    const option = ({ id, title }) => `<option value="${escapeHtml(id)}">${escapeHtml(title)}</option>`;
    const group = (label, list) => (list.length > 0 ? `<optgroup label="${label}">${list.map(option).join('')}</optgroup>` : '');
    return `<label class="heart-sprint__book">What are you reading?
        <select data-sprint="book">
            <option value="">No book</option>
            ${isListed ? '' : option(current)}
            ${group('On a quest', books.filter(({ onQuest }) => onQuest))}
            ${group('Other unfinished books', books.filter(({ onQuest }) => !onQuest))}
        </select>
    </label>`;
}

function setupHtml(atmospheres, books) {
    const lengths = GAME_CONFIG.sprints.lengths.map((minutes) =>
        `<button type="button" class="heart-sprint__pick" data-sprint-length="${minutes}">${minutes} min</button>`);
    const picks = atmospheres.map(({ id, name, description, loggedToday, hint }) =>
        `<button type="button" class="heart-sprint__pick heart-sprint__atmosphere" data-sprint-atmosphere="${escapeHtml(id)}">
            <span class="heart-sprint__name">${escapeHtml(name)}</span>
            <span class="heart-sprint__note">${loggedToday ? 'Already logged today' : escapeHtml(description)}</span>
            ${hint ? `<span class="heart-sprint__hint">${escapeHtml(hint)}</span>` : ''}
        </button>`);
    return `<div class="heart-sprint__lengths" role="group" aria-label="How long">${lengths.join('')}</div>
        <h4 class="heart-sprint__label">This month's atmospheres</h4>
        ${picks.length > 0
            ? `<div class="heart-sprint__atmospheres" role="group" aria-label="This month's atmospheres">${picks.join('')}</div>`
            : '<p>No atmospheres active this month. <a class="heart-sprint__link" href="#quests" data-quick-action="draw-quest">Draw a card ›</a></p>'}
        ${bookHtml(books)}
        ${button('start', 'Start reading')}
        ${BALANCE}`;
}

const RUNNING_HTML = `<p class="heart-sprint__clock" data-sprint="clock" role="timer" aria-live="off"></p>
    <p>Enjoy your book.</p>
    ${button('end', 'End early', 'secondary')}`;

const UNSAVED_HTML = `<p>Your sprint is finished but could not be saved yet.</p>
    ${button('retry', 'Try again')}`;

/** 'Dec 26', from the 'YYYY-MM-DD' of a local day. */
function shortDate(isoDate) {
    const [year, month, day] = isoDate.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function finishedHtml({ date, bookId, bookTitle, result }, books) {
    const { minutes, finished, points, logged, already, full, inactive } = result;
    if (minutes < 1) {
        return `<p>Less than a minute, so nothing was logged.</p>
            ${NEXT}
            ${BALANCE}`;
    }
    const { pointsPerMinute, finishBonus } = GAME_CONFIG.sprints;
    const isToday = date === todayIsoDate();
    // Null when another tab credited the sprint, so its lists are unknown.
    const list = (label, ids) => (ids?.length > 0
        ? `<p data-sprint-list>${label}: ${ids.map((id) => escapeHtml(atmosphericBuffsById.get(id)?.name ?? id)).join(', ')}</p>`
        : '');
    return `<p class="heart-sprint__points" data-sprint="points">+${count(points, 'point')}</p>
        <p>${finished ? `${minutes * pointsPerMinute} for time, ${finishBonus} for finishing.` : 'One for each minute.'}</p>
        ${list(`Logged for ${isToday ? 'today' : shortDate(date)}`, logged)}
        ${list(`Already logged ${isToday ? 'today' : 'that day'}`, already)}
        ${list(`Already at ${STEPPER_MAX} days`, full)}
        ${list('No longer active', inactive)}
        ${bookHtml(books, bookId ? { id: bookId, title: bookTitle } : null)}
        ${NEXT}
        ${BALANCE}`;
}

/**
 * @param {Object} options
 * @param {HTMLElement} options.root - Emptied, then filled by the panel
 * @param {Object} options.session - From createSprintSession
 * @param {string} options.room - Key of the room it stands in, for the sprints started here
 * @param {() => Array<{ id: string, name: string, description: string, loggedToday: boolean,
 *   hint?: string|null }>} options.getAtmospheres - This month's active buffs; `hint` is one more line on its button
 * @param {() => Array<{ id: string, title: string, onQuest: boolean }>} options.getBooks - Unfinished books
 * @param {() => number} options.getBalance
 * @param {(id: string) => void} [options.onSelect] - The player selected an atmosphere; not for deselecting
 * @param {() => void} [options.onSpend] - Spend points was pressed: close the sprint and open Decorate
 * @returns {{ render: () => void, focusHeading: () => void, destroy: () => void }} The panel follows
 *   the session by itself; call render() when the atmospheres, books or points change.
 */
export function createSprintPanel({ root, session, room, getAtmospheres, getBooks, getBalance, onSelect = () => {}, onSpend = () => {} }) {
    root.innerHTML = '<h3 class="heart-sprint__heading" data-sprint="heading" tabindex="-1"></h3><div></div>';
    const [heading, body] = root.children;
    const part = (name) => body.querySelector(`[data-sprint="${name}"]`);
    let drawnPhase = null;
    let drawnHtml = null;

    function screenHtml({ phase, running }, atmospheres) {
        switch (phase) {
            case 'setup': return setupHtml(atmospheres, getBooks());
            case 'running': return RUNNING_HTML;
            case 'unsaved': return UNSAVED_HTML;
            case 'finished': return finishedHtml(running, getBooks());
            default: return '';
        }
    }

    /** Replace the screen. Focus that was in it goes to the same choice, or to the heading. */
    function replaceBody(html, phase) {
        const focused = body.contains(document.activeElement) ? JSON.stringify(document.activeElement.dataset) : null;
        body.innerHTML = html;
        if (focused === null) return;
        const same = phase === drawnPhase
            && [...body.querySelectorAll('button, select, a')].find(({ dataset }) => JSON.stringify(dataset) === focused);
        (same || heading).focus({ preventScroll: true });
    }

    function render() {
        const sprint = session.snapshot();
        const { phase, running, setup } = sprint;
        const atmospheres = phase === 'setup' ? getAtmospheres() : [];
        const title = HEADINGS[phase](running);
        if (heading.textContent !== title) heading.textContent = title;
        const html = screenHtml(sprint, atmospheres);
        if (html !== drawnHtml) replaceBody(html, phase);
        drawnHtml = html;
        drawnPhase = phase;

        if (phase === 'running') part('clock').textContent = formatClock(sprint.secondsLeft);
        if (phase === 'setup') {
            const chosen = chosenAtmospheres(setup, atmospheres);
            body.querySelectorAll('[data-sprint-length]').forEach((el) =>
                el.setAttribute('aria-pressed', String(Number(el.dataset.sprintLength) === setup.plannedMinutes)));
            body.querySelectorAll('[data-sprint-atmosphere]').forEach((el) =>
                el.setAttribute('aria-pressed', String(chosen.includes(el.dataset.sprintAtmosphere))));
        }
        const book = part('book');
        if (book) {
            book.value = (phase === 'setup' ? setup : running).bookId ?? '';
            if (book.selectedIndex < 0) book.value = ''; // the last book used is finished
        }
        if (part('balance')) part('balance').textContent = `${count(getBalance(), 'point')} saved`;
    }

    function focusHeading() {
        heading.focus({ preventScroll: true });
    }

    /** The book chosen in the list, as the session wants it. */
    function chosenBook() {
        const option = part('book')?.selectedOptions[0];
        return option?.value ? { id: option.value, title: option.textContent } : null;
    }

    function start() {
        const { setup } = session.snapshot();
        const { ok, reason } = session.start({
            plannedMinutes: setup.plannedMinutes,
            atmospheres: chosenAtmospheres(setup, getAtmospheres()),
            book: chosenBook(),
            room
        });
        if (!ok && reason === 'storage') toast.error("The sprint couldn't start: this browser's storage is full.");
    }

    function toggleAtmosphere(id) {
        const chosen = chosenAtmospheres(session.snapshot().setup, getAtmospheres());
        const isChosen = chosen.includes(id);
        session.saveSetup({ atmospheres: isChosen ? chosen.filter((other) => other !== id) : [...chosen, id] });
        if (!isChosen) onSelect(id);
    }

    const PRESSES = {
        start,
        end: () => void session.endEarly(),
        again: () => session.dismiss(),
        spend: onSpend,
        retry: () => void session.retry()
    };

    function onClick(event) {
        const pressed = event.target instanceof Element ? event.target.closest('button') : null;
        if (!pressed) return;
        const { sprint, sprintLength, sprintAtmosphere } = pressed.dataset;
        if (sprintLength) session.saveSetup({ plannedMinutes: Number(sprintLength) });
        else if (sprintAtmosphere) toggleAtmosphere(sprintAtmosphere);
        else {
            const before = drawnPhase;
            PRESSES[sprint]();
            // The session has already announced the change, so the new screen is up. Not every
            // browser focuses a clicked button, so this does not depend on where focus was.
            // After Spend points this panel is hidden, and Decorate has the focus.
            if (drawnPhase !== before && !root.hidden) focusHeading();
        }
    }

    async function onChange(event) {
        if (event.target !== part('book')) return;
        const book = chosenBook();
        if (drawnPhase === 'setup') {
            session.saveSetup({ bookId: book?.id ?? null });
            return;
        }
        const isSaved = await session.setBook(book).catch(() => false);
        if (isSaved) return;
        toast.error("The book couldn't be saved.");
        render();
    }

    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    const unsubscribe = session.subscribe(render);
    render();

    return {
        render,
        focusHeading,
        destroy() {
            unsubscribe();
            root.removeEventListener('click', onClick);
            root.removeEventListener('change', onChange);
        }
    };
}
