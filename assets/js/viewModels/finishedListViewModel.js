/**
 * finishedListViewModel - the All-finished list: every completed quest, grouped by month,
 * newest first, with a plain-text search.
 *
 * Pure. The card contents come from describeQuest and the date/order from finishedWhen and
 * sortFinishedNewestFirst (questSummary.js), the same rules as Today's Recently finished.
 */

import { describeQuest, sortFinishedNewestFirst } from './questSummary.js';

export const UNDATED_LABEL = 'Undated';

/** The search text: trimmed and lower-cased, matched literally (never a RegExp). */
function normalizeQuery(query) {
    return typeof query === 'string' ? query.trim().toLowerCase() : '';
}

/** A quest matches when its book, prompt or specific name (room, monster, genre) contains the query. */
function matches(summary, needle) {
    if (!needle) return true;
    return [summary.book, summary.prompt, summary.specific]
        .some((field) => typeof field === 'string' && field.toLowerCase().includes(needle));
}

/**
 * @param {Object} input
 * @param {Array<Object>} [input.completedQuests]
 * @param {(id: string) => Object|null} [input.getBook]
 * @param {string} [input.query]
 * @returns {{ groups: Array<{ monthKey: string, monthLabel: string, count: number,
 *   items: Array<Object> }>, total: number, matched: number, query: string }}
 *   Groups newest month first; the undated group (monthKey '') comes last.
 */
export function buildFinishedListViewModel({ completedQuests = [], getBook = () => null, query = '' } = {}) {
    const sorted = sortFinishedNewestFirst(completedQuests);
    const trimmed = typeof query === 'string' ? query.trim() : '';
    const needle = normalizeQuery(query);

    const groups = [];
    const byKey = new Map();
    let matched = 0;
    sorted.forEach(({ quest, when }) => {
        const summary = { ...describeQuest(quest, { getBook }), dateLabel: when.label };
        if (!matches(summary, needle)) return;
        matched += 1;
        let group = byKey.get(when.monthKey);
        if (!group) {
            group = { monthKey: when.monthKey, monthLabel: when.monthLabel || UNDATED_LABEL, count: 0, items: [] };
            byKey.set(when.monthKey, group);
            groups.push(group);
        }
        group.items.push(summary);
        group.count += 1;
    });

    return { groups, total: sorted.length, matched, query: trimmed };
}
