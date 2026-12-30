/**
 * SprintClock - the reading sprint outside its panel: the small clock on every section that is not a
 * room (it leads to the room the sprint started in), the page title, and the only live region for
 * sprints (_includes/character-sheet/sprint-clock.html).
 *
 * It only shows what the session says. It never counts, so a reload, another tab or a locked phone
 * needs nothing special here.
 */

import { count, formatClock, outcomeText } from '../services/sprintRules.js';
import { roomOfSection, sectionOrHeart } from '../restoration/rooms.js';
import { getActiveTab, pointLinkAt } from '../tabs.js';
import { ignorePointerClicks } from '../ui/ignorePointerClicks.js';

/** On <body> while the clock shows: sprint-clock.css then keeps the page's end clear of it. */
const BODY_CLASS = 'has-sprint-clock';

/** What the clock shows, or null when there is no sprint. */
function clockText({ phase, running, secondsLeft }) {
    switch (phase) {
        case 'running': return formatClock(secondsLeft);
        case 'saving': return 'Saving sprint…';
        case 'unsaved': return 'Sprint not saved';
        case 'finished': return outcomeText(running.result);
        default: return null;
    }
}

function finishedMessage(result) {
    const { minutes, points } = result;
    if (minutes < 1) return `${outcomeText(result)}. Less than a minute, so nothing was logged.`;
    return `${outcomeText(result)}. ${count(minutes, 'minute')} read, ${count(points, 'point')}.`;
}

/** What there is to say about a snapshot, or null. Each `key` is said once. */
function newsIn({ phase, running }) {
    switch (phase) {
        case 'running':
            return { key: `${running.id} running`, text: `Reading sprint started, ${count(running.plannedMinutes, 'minute')}.` };
        case 'unsaved':
            return { key: `${running.id} unsaved`, text: 'Your sprint is finished but could not be saved yet.' };
        case 'finished':
            return { key: `${running.id} finished`, text: finishedMessage(running.result) };
        default:
            return null;
    }
}

/**
 * @param {Object} options
 * @param {HTMLElement|null} options.root - `[data-sprint-clock]`; without it nothing is shown
 * @param {Object} options.session - services/sprintSession.js
 * @returns {{ destroy: () => void }}
 */
export function createSprintClock({ root, session }) {
    if (!root) return { destroy() {} };
    const link = root.querySelector('[data-sprint-clock-link]');
    const text = root.querySelector('[data-sprint-clock-text]');
    const live = root.querySelector('[data-sprint-clock-live]');
    const pageTitle = document.title;
    const known = new Set();

    function show(shown) {
        link.hidden = !shown;
        document.body.classList.toggle(BODY_CLASS, shown);
    }

    function render(snapshot) {
        const now = clockText(snapshot);
        document.title = snapshot.phase === 'running' ? `${now} · Reading` : now ?? pageTitle;
        show(now !== null && !roomOfSection(getActiveTab()));
        if (now === null) return;

        pointLinkAt(link, sectionOrHeart(snapshot.running.room));
        text.textContent = now;
        const spoken = snapshot.phase === 'running'
            ? `Reading sprint, ${count(Math.ceil(snapshot.secondsLeft / 60), 'minute')} left`
            : now;
        const name = `${spoken}. Go to the room`;
        // Written only when it changes: once a minute, not once a second.
        if (link.getAttribute('aria-label') !== name) link.setAttribute('aria-label', name);
    }

    function announce(snapshot) {
        const news = newsIn(snapshot);
        if (!news) {
            // Emptied, so that the same words are a change next time.
            if (snapshot.phase === 'setup') live.textContent = '';
            return;
        }
        if (known.has(news.key)) return;
        const hidden = document.visibilityState === 'hidden';
        // A hidden page says how the sprint ended when it is seen again. A start is old news by then.
        if (hidden && snapshot.phase !== 'running') return;
        known.add(news.key);
        live.textContent = hidden ? '' : news.text;
    }

    const onSection = () => render(session.snapshot());
    const onVisibility = () => announce(session.snapshot());
    // The clock goes and the room comes under the finger: a second tap must not press End early.
    const onClick = () => ignorePointerClicks();

    // Whatever was already so when the page opened is not news.
    const first = session.snapshot();
    const old = newsIn(first);
    if (old) known.add(old.key);
    render(first);

    const unsubscribe = session.subscribe((snapshot) => {
        render(snapshot);
        announce(snapshot);
    });
    window.addEventListener('tos:tabChanged', onSection);
    document.addEventListener('visibilitychange', onVisibility);
    link.addEventListener('click', onClick);

    return {
        destroy() {
            unsubscribe();
            window.removeEventListener('tos:tabChanged', onSection);
            document.removeEventListener('visibilitychange', onVisibility);
            link.removeEventListener('click', onClick);
            show(false);
            document.title = pageTitle;
        }
    };
}
