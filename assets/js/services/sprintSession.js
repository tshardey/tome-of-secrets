/**
 * sprintSession - starts, ends, credits and announces the reading sprint.
 *
 * The record in localStorage (sprintStore) is the truth, shared by every tab. It is read again
 * before each decision, so a reload, a closed page or another tab needs no special case. The
 * credit itself is StateAdapter.creditSprint: one transaction that knows a sprint by its id, so
 * trying again, here or in another tab, never pays twice.
 */

import { STORAGE_KEYS } from '../character-sheet/storageKeys.js';
import { todayIsoDate } from './FundLedgerService.js';
import { sprintPoints, sprintProgress } from './sprintRules.js';
import {
    clearRunningSprint,
    normalizeSprintSetup,
    readRunningSprint,
    readSprintSetup,
    writeRunningSprint,
    writeSprintSetup
} from './sprintStore.js';

const CHECK_MS = 250;

/**
 * @param {Object} options
 * @param {Object} options.stateAdapter
 * @param {() => string[]} options.getForcedBuffIds - buffs that count though their Active flag is
 *   off (Grove Tender)
 * @param {() => number} [options.now]
 */
export function createSprintSession({ stateAdapter, getForcedBuffIds, now = () => Date.now() }) {
    const listeners = new Set();
    const cleanups = [];
    let timer = null;
    let attempt = null; // the credit under way in this tab
    let failedId = null; // the sprint whose last credit failed
    let inMemoryId = null; // the credited sprint this tab's memory has the points and days of
    // What this tab knows but could not store (localStorage full). Kept only until a reload.
    let unstoredRecord = null;
    let unstoredSetup = null;
    let lastPublished = null;
    let destroyed = false;

    /** The stored sprint, or this tab's newer version of the same one when that could not be stored. */
    function current() {
        const stored = readRunningSprint();
        if (unstoredRecord && (stored?.id !== unstoredRecord.id || stored.result)) unstoredRecord = null;
        return unstoredRecord || stored;
    }

    function store(record) {
        unstoredRecord = writeRunningSprint(record) ? null : record;
    }

    function phaseOf(record) {
        if (!record) return 'setup';
        if (record.result) return 'finished';
        if (!sprintProgress(record, now()).ended) return 'running';
        return failedId === record.id ? 'unsaved' : 'saving';
    }

    function snapshot() {
        const running = current();
        const phase = phaseOf(running);
        return {
            phase,
            running,
            secondsLeft: phase === 'running' ? sprintProgress(running, now()).secondsLeft : 0,
            setup: unstoredSetup || readSprintSetup()
        };
    }

    /** Tell the listeners, if anything they can see has changed. */
    function publish() {
        if (destroyed) return;
        const next = snapshot();
        if (next.phase === 'running') startTimer();
        else stopTimer();
        const seen = JSON.stringify(next);
        if (seen === lastPublished) return;
        lastPublished = seen;
        for (const listener of [...listeners]) {
            try {
                listener(next);
            } catch (error) {
                console.error('A sprint listener failed.', error); // it must not stop the credit
            }
        }
    }

    function startTimer() {
        if (timer === null) timer = setInterval(check, CHECK_MS);
    }

    function stopTimer() {
        clearInterval(timer);
        timer = null;
    }

    /**
     * Credit the sprint if it is over, then publish. After a failed attempt the timer has stopped,
     * so only a return to the tab, retry() or news from another tab comes here again.
     */
    function check() {
        const record = current();
        if (record?.result && inMemoryId !== record.id) return takeOver(record);
        const isDue = record && !record.result && sprintProgress(record, now()).ended;
        if (isDue && !attempt) {
            attempt = credit(record).finally(() => {
                attempt = null;
                publish();
            });
        }
        publish();
        return attempt || Promise.resolve();
    }

    /**
     * This sprint was credited by another tab, or before a reload: read the points and days that
     * were saved before showing it as finished. Without this, this tab's next save puts the old
     * days back.
     *
     * If the save does not have the sprint, a sync clash replaced it: another device changed the
     * atmospheres or sprints meanwhile, and the cloud's copy won. The reloaded page holds that
     * copy, so the sprint is credited again, onto it.
     */
    async function takeOver(record) {
        inMemoryId = record.id;
        try {
            await stateAdapter.reloadSprintData();
            const isSaved = stateAdapter.getReadingSprints().some(({ id }) => id === record.id);
            // Still this sprint: during the read another tab may have closed it, or switched to
            // another account, whose save must not get it.
            const isCurrent = current()?.id === record.id;
            if (record.result.points > 0 && !isSaved && isCurrent) await creditAgain(record);
        } catch (error) {
            inMemoryId = null; // the next return to the tab tries again
            console.error('The credited sprint could not be read.', error);
        }
        publish();
    }

    async function creditAgain(record) {
        const { minutes, finished, points } = record.result;
        const { ok, credited, logged, already, full, inactive } = await save(record, record.result);
        if (!ok) inMemoryId = null; // the next return to the tab tries again
        const latest = current();
        // The lists again: the other device may have logged the day itself.
        if (credited && latest?.id === record.id) {
            store({ ...latest, result: { minutes, finished, points, logged, already, full, inactive } });
        }
    }

    /** Save the sprint and its days. Never rejects. */
    async function save(record, { minutes, finished, points }) {
        try {
            return await stateAdapter.creditSprint({
                id: record.id,
                startedAt: record.startedAt,
                plannedMinutes: record.plannedMinutes,
                minutes,
                finished,
                points,
                atmospheres: record.atmospheres,
                bookId: record.bookId,
                bookTitle: record.bookTitle
            }, { date: record.date, forcedBuffIds: getForcedBuffIds() });
        } catch (error) {
            console.error('The sprint could not be credited.', error);
            return { ok: false };
        }
    }

    async function credit(record) {
        failedId = null;
        const { minutes, finished } = sprintProgress(record, now());
        const points = sprintPoints(minutes, finished);
        if (minutes < 1) {
            store({ ...record, result: { minutes, finished, points, logged: [], already: [], full: [], inactive: [] } });
            inMemoryId = record.id; // nothing was saved, so nothing to read
            return;
        }

        const outcome = await save(record, { minutes, finished, points });

        // Another tab may have closed this sprint, or even started the next one, meanwhile.
        const latest = current();
        if (latest?.id !== record.id) return;
        if (!outcome.ok) {
            failedId = record.id;
            return;
        }
        inMemoryId = record.id; // creditSprint has read it back
        if (outcome.credited) {
            const { logged, already, full, inactive } = outcome;
            store({ ...latest, result: { minutes, finished, points, logged, already, full, inactive } });
        } else if (!latest.result) {
            // Credited before, by a tab that did not live to say so. What it saved is what counts.
            const saved = stateAdapter.getReadingSprints().find(({ id }) => id === record.id)
                || { minutes, finished, points };
            store({
                ...latest,
                result: {
                    minutes: saved.minutes, finished: saved.finished, points: saved.points,
                    logged: null, already: null, full: null, inactive: null
                }
            });
        }
    }

    function rememberSetup(partial) {
        const next = normalizeSprintSetup({ ...(unstoredSetup || readSprintSetup()), ...partial });
        unstoredSetup = writeSprintSetup(next) ? null : next;
    }

    /** `room`: the key of the room it starts in. */
    function start({ plannedMinutes, atmospheres, book = null, room = null }) {
        const existing = current();
        if (existing && !existing.result) {
            publish(); // this tab may not have known
            return { ok: false, reason: 'running' };
        }
        const startedAt = new Date(now());
        const setup = normalizeSprintSetup({ plannedMinutes, atmospheres, bookId: book?.id });
        const written = writeRunningSprint({
            id: stateAdapter._generateId(),
            startedAt: startedAt.toISOString(),
            date: todayIsoDate(startedAt),
            plannedMinutes: setup.plannedMinutes,
            atmospheres: setup.atmospheres,
            bookId: setup.bookId,
            bookTitle: setup.bookId ? book.title ?? null : null,
            room,
            endedAt: null,
            result: null
        });
        if (!written) return { ok: false, reason: 'storage' };
        unstoredRecord = null;
        failedId = null;
        rememberSetup(setup);
        publish();
        return { ok: true };
    }

    async function endEarly() {
        const record = current();
        if (record && !record.result && !record.endedAt) {
            // Stored before the credit, so a reload in between keeps the right minutes.
            store({ ...record, endedAt: new Date(now()).toISOString() });
        }
        await check();
    }

    async function setBook(book) {
        const record = current();
        if (!record?.result) return false;
        if (!await stateAdapter.setSprintBook(record.id, book)) return false; // also when under a minute: nothing was saved
        const bookId = book?.id ?? null;
        const latest = current();
        if (latest?.id === record.id) store({ ...latest, bookId, bookTitle: book?.title ?? null });
        rememberSetup({ bookId });
        publish();
        return true;
    }

    function dismiss() {
        if (!current()?.result) return;
        unstoredRecord = null;
        clearRunningSprint();
        publish();
    }

    function onStorage(event) {
        // A null key means the whole storage was cleared.
        if (event.key !== null && event.key !== STORAGE_KEYS.RUNNING_SPRINT && event.key !== STORAGE_KEYS.SPRINT_SETUP) return;
        // Another tab credited the sprint or changed its book: what this tab has read is out of date.
        if (event.key === STORAGE_KEYS.RUNNING_SPRINT) inMemoryId = null;
        check();
    }

    function listen(target, type, handler) {
        target.addEventListener(type, handler);
        cleanups.push(() => target.removeEventListener(type, handler));
    }

    const onReturn = () => {
        if (document.visibilityState !== 'hidden') check();
    };
    listen(document, 'visibilitychange', onReturn);
    listen(window, 'pageshow', onReturn);
    listen(window, 'focus', onReturn);
    listen(window, 'storage', onStorage);
    check(); // the page may have been closed when the time ran out

    return {
        snapshot,
        saveSetup(partial) {
            rememberSetup(partial);
            publish();
        },
        start,
        endEarly,
        retry: check,
        setBook,
        dismiss,
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        destroy() {
            destroyed = true;
            stopTimer();
            listeners.clear();
            cleanups.splice(0).forEach((cleanup) => cleanup());
        }
    };
}
