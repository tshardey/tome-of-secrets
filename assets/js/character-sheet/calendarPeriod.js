/**
 * Calendar period utilities for the character sheet.
 * Provides helpers to get the current calendar period and default
 * quest month/year dropdowns if they are empty.
 */

import { assignQuestToPeriod, PERIOD_TYPES } from '../services/PeriodService.js';

export function getCurrentCalendarPeriod() {
    const now = new Date();
    const monthNames = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
    ];
    return {
        month: monthNames[now.getMonth()],
        year: String(now.getFullYear())
    };
}

/**
 * A new quest with its reading period: the month and year chosen in the Monthly Tracker, or, while one of
 * them is empty, those of its `dateAdded`.
 * @param {Object} quest
 * @returns {Object} A copy with `month` (a name, "December") and `year`
 */
export function inTrackerPeriod(quest) {
    const chosen = (id) => document.getElementById(id)?.value?.trim?.() || '';
    const [month, year] = [chosen('quest-month'), chosen('quest-year')];
    return month && year ? { ...quest, month, year } : assignQuestToPeriod(quest, PERIOD_TYPES.MONTHLY);
}

export function defaultQuestMonthYearIfEmpty() {
    const monthSel = document.getElementById('quest-month');
    const yearSel = document.getElementById('quest-year');
    const fallback = getCurrentCalendarPeriod();
    if (!monthSel || !yearSel) {
        return fallback;
    }
    if (!monthSel.value) {
        monthSel.value = fallback.month;
    }
    if (!yearSel.value) {
        yearSel.value = fallback.year;
    }
    return {
        month: monthSel.value?.trim?.() || fallback.month,
        year: yearSel.value?.trim?.() || fallback.year
    };
}
