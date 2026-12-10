/**
 * questSummary - one description of a quest for compact cards.
 *
 * Today's "Reading now" and "Recently finished" cards and the All-finished list
 * use it. The specific title ("The Glimmering Pools",
 * "Befriended Mysterious Nymph", "Fantasy") comes from the same archive view
 * models the Archived section uses, so there is a single quest-label rule.
 *
 * No stateAdapter: book records come through `getBook`. It writes no DOM; the archive
 * view models it reuses resolve card image URLs, which read a <meta> tag via imageCdn.
 */

import { createDungeonArchiveCardsViewModel } from './dungeonArchiveCardsViewModel.js';
import {
    createGenreQuestArchiveCardsViewModel,
    createSideQuestArchiveCardsViewModel
} from './questArchiveCardsViewModel.js';
import { formatQuestPrompt } from '../services/QuestService.js';
import { getEncounterAction } from '../character-sheet/renderComponents.js';

const QUEST_TYPES = {
    DUNGEON: '♠ Dungeon Crawl',
    GENRE: '♥ Organize the Stacks',
    SIDE: '♣ Side Quest',
    EXTRA_CREDIT: '⭐ Extra Credit',
    RESTORATION: '🔨 Restoration Project'
};

/** "♠ Dungeon Crawl" → { icon: "♠", label: "Dungeon Crawl" } */
function splitType(type) {
    const text = typeof type === 'string' ? type.trim() : '';
    const space = text.indexOf(' ');
    if (space <= 0) return { icon: '', label: text };
    const head = text.slice(0, space);
    // The leading token is a symbol, not a word ("♠", "⭐", "🔨").
    if (/[A-Za-z0-9]/.test(head)) return { icon: '', label: text };
    return { icon: head, label: text.slice(space + 1).trim() };
}

function dungeonSpecific(quest) {
    const card = createDungeonArchiveCardsViewModel([quest])[0];
    const title = card?.title || '';
    // No encounter name: the archive title falls back to the prompt; don't prefix a sentence.
    if (!title || !card.isEncounter || title === quest.prompt) return title;
    // Same befriend/defeat rule as the archive card badge (covers legacy quests without isBefriend).
    const action = getEncounterAction(quest);
    if (action === 'befriend') return `Befriended ${title}`;
    if (action === 'defeat') return `Defeated ${title}`;
    return title;
}

function specificFor(quest) {
    switch (quest.type) {
        case QUEST_TYPES.DUNGEON:
            return dungeonSpecific(quest);
        case QUEST_TYPES.GENRE:
            return createGenreQuestArchiveCardsViewModel([quest])[0]?.title || '';
        case QUEST_TYPES.SIDE: {
            const card = createSideQuestArchiveCardsViewModel([quest])[0];
            if (!card?.title) return '';
            return card.branchName ? `${card.title} · ${card.branchName}` : card.title;
        }
        case QUEST_TYPES.RESTORATION:
            return quest.restorationData?.projectName || '';
        default:
            return '';
    }
}

function text(value) {
    return typeof value === 'string' ? value.trim() : '';
}

/**
 * @param {Object} quest
 * @param {{ getBook?: (id: string) => Object|null }} [options]
 * @returns {{ typeIcon: string, typeLabel: string, specific: string, prompt: string,
 *   book: string, bookId: string|null, dateCompleted: string|null }}
 */
export function describeQuest(quest, { getBook = () => null } = {}) {
    const q = quest && typeof quest === 'object' ? quest : {};
    const { icon, label } = splitType(q.type);
    const specific = text(specificFor(q));
    let prompt = q.type ? text(formatQuestPrompt(q)) : '';
    if (prompt === '-') prompt = '';
    // A prompt that is only the title (legacy side quests) would repeat it.
    if (prompt && prompt === specific) prompt = '';

    const bookId = typeof q.bookId === 'string' && q.bookId ? q.bookId : null;
    const record = bookId ? getBook(bookId) : null;
    const book = text(record?.title) || text(q.book);

    return {
        typeIcon: icon,
        typeLabel: label,
        specific,
        prompt,
        book,
        bookId,
        dateCompleted: typeof q.dateCompleted === 'string' && q.dateCompleted ? q.dateCompleted : null
    };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT_MONTHS = MONTHS.map((m) => m.slice(0, 3));

/**
 * Parse an ISO date or date-time. A bare "2026-12-08" is a calendar day, so it is read
 * in local time (new Date("2026-12-08") would be UTC midnight, the day before in the Americas).
 * @returns {Date|null}
 */
function parseDate(value) {
    if (typeof value !== 'string' || !value.trim()) return null;
    const dayOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    const date = dayOnly
        ? new Date(Number(dayOnly[1]), Number(dayOnly[2]) - 1, Number(dayOnly[3]))
        : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function monthOf(year, monthIndex) {
    return {
        monthKey: `${year}-${String(monthIndex + 1).padStart(2, '0')}`,
        monthLabel: `${MONTHS[monthIndex]} ${year}`
    };
}

/**
 * When a finished quest happened: dateCompleted, else dateAdded, else its quest month/year.
 * The one finished-date rule for Today's Recently finished and the All-finished list.
 * @param {Object} quest
 * @returns {{ time: number, label: string, monthKey: string, monthLabel: string }}
 *   label: "Dec 8", or "Dec 2026" for a month-only quest. Undated: time -Infinity, strings ''.
 */
export function finishedWhen(quest) {
    const date = parseDate(quest?.dateCompleted) || parseDate(quest?.dateAdded);
    if (date) {
        return {
            time: date.getTime(),
            label: `${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}`,
            ...monthOf(date.getFullYear(), date.getMonth())
        };
    }
    const monthIndex = MONTHS.indexOf(quest?.month);
    const year = parseInt(quest?.year, 10);
    if (monthIndex >= 0 && Number.isFinite(year) && year > 0) {
        return {
            time: new Date(year, monthIndex, 1).getTime(),
            label: `${SHORT_MONTHS[monthIndex]} ${year}`,
            ...monthOf(year, monthIndex)
        };
    }
    return { time: Number.NEGATIVE_INFINITY, label: '', monthKey: '', monthLabel: '' };
}

/**
 * Completed quests newest first; ties keep the later list position (the later-completed) first.
 * @param {Array<Object>} completedQuests
 * @returns {Array<{ quest: Object, when: ReturnType<typeof finishedWhen> }>}
 */
export function sortFinishedNewestFirst(completedQuests) {
    const list = Array.isArray(completedQuests) ? completedQuests : [];
    return list
        .map((quest, order) => ({ quest, order, when: finishedWhen(quest) }))
        .sort((a, b) => (b.when.time - a.when.time) || (b.order - a.order))
        .map(({ quest, when }) => ({ quest, when }));
}

export { QUEST_TYPES };
