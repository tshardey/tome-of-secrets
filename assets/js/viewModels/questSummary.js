/**
 * questSummary - one description of a quest for compact cards.
 *
 * Today's "Reading now" and "Recently finished" cards use it now; Stage 4's
 * All-finished list reuses it. The specific title ("The Glimmering Pools",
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

export { QUEST_TYPES };
