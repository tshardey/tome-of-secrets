/**
 * todayViewModel - shapes everything the Today page shows.
 *
 * Pure: every input comes in as an argument (state slices, the atmosphere rows from
 * ui.buildAtmosphereRows, the payout from computeAtmosphericPayout, the inventory view
 * model), plus static catalogs from data.js. No DOM, no stateAdapter.
 */

import * as data from '../character-sheet/data.js';
import { describeQuest, sortFinishedNewestFirst, QUEST_TYPES } from './questSummary.js';
import { getOverallProgress } from '../restoration/wingProgress.js';
import { MAX_REWARDED_BOOKS_PER_MONTH } from '../character-sheet/bookCompletion.js';
import { restorationBlock } from '../services/completionCore.js';

function toInt(value) {
    const n = parseInt(value, 10);
    return Number.isFinite(n) ? n : 0;
}

function buildRecentlyFinished(completedQuests, getBook, limit) {
    return sortFinishedNewestFirst(completedQuests)
        .slice(0, Math.max(0, limit))
        .map(({ quest, when }) => ({ ...describeQuest(quest, { getBook }), dateLabel: when.label }));
}

function blueprintCost(quest) {
    return Math.max(0, toInt(quest?.restorationData?.cost));
}

function buildRestoration(activeQuests, blueprints, completedProjects, completedWings) {
    const progress = getOverallProgress(completedProjects, completedWings);
    const projects = activeQuests
        .filter((q) => q?.type === QUEST_TYPES.RESTORATION)
        .map((q) => {
            const cost = blueprintCost(q);
            return {
                name: q.restorationData?.projectName || 'Restoration project',
                wingName: q.restorationData?.wingName || '',
                cost,
                short: Math.max(0, cost - blueprints),
                // Blueprints toward this project (its progress bar), never past its cost
                onHand: Math.min(blueprints, cost)
            };
        });
    return {
        blueprints,
        projects,
        wingsRestored: progress.completedWingCount,
        totalWings: progress.totalWings,
        projectsDone: progress.completedProjectCount,
        totalProjects: progress.totalProjects
    };
}

function buildLoadout(inventoryVm) {
    const equipped = Array.isArray(inventoryVm?.equippedItems) ? inventoryVm.equippedItems : [];
    const used = toInt(inventoryVm?.totalEquippedSlots);
    const total = toInt(inventoryVm?.expectedTotalSlots);
    return {
        items: equipped.map((item) => ({
            name: item?.name || '',
            type: item?.type || '',
            img: item?.img || ''
        })),
        used,
        total,
        // Dashed tiles; legacy state can equip more than the slots allow
        emptySlots: Math.max(0, total - used)
    };
}

function buildKeeper(keeper = {}) {
    const background = keeper.background || '';
    const school = keeper.school || '';
    const sanctum = keeper.sanctum || '';
    return {
        background: background ? (data.keeperBackgrounds?.[background]?.name || background) : '',
        // School keys are already display names ("Divination").
        school,
        sanctum: sanctum ? (data.getSanctumBenefit(sanctum)?.name || sanctum) : '',
        booksThisMonth: Math.max(0, toInt(keeper.booksThisMonth)),
        booksCap: MAX_REWARDED_BOOKS_PER_MONTH
    };
}

/**
 * @param {Object} input
 * @param {Array<Object>} [input.activeQuests] - activeAssignments, in order
 * @param {Array<Object>} [input.completedQuests]
 * @param {(id: string) => Object|null} [input.getBook]
 * @param {(quest: Object) => string|null} [input.getCoverUrl]
 * @param {Array<Object>} [input.atmosphereRows] - ui.buildAtmosphereRows()
 * @param {{ dollars?: number }} [input.payout] - computeAtmosphericPayout(...).reward
 * @param {number} [input.blueprints]
 * @param {Array<string>} [input.completedProjects]
 * @param {Array<string>} [input.completedWings]
 * @param {Object} [input.inventoryVm] - createInventoryViewModel output
 * @param {{ school?: string, background?: string, sanctum?: string, booksThisMonth?: number }} [input.keeper]
 * @param {number} [input.recentLimit]
 */
export function buildTodayViewModel({
    activeQuests = [],
    completedQuests = [],
    getBook = () => null,
    getCoverUrl = () => null,
    atmosphereRows = [],
    payout = null,
    blueprints = 0,
    completedProjects = [],
    completedWings = [],
    inventoryVm = null,
    keeper = {},
    recentLimit = 5
} = {}) {
    const active = Array.isArray(activeQuests) ? activeQuests : [];
    const completed = Array.isArray(completedQuests) ? completedQuests : [];
    const rows = Array.isArray(atmosphereRows) ? atmosphereRows : [];
    const blueprintCount = Math.max(0, toInt(blueprints));

    const readingNow = active.map((quest, index) => {
        const summary = describeQuest(quest, { getBook });
        const isRestoration = quest?.type === QUEST_TYPES.RESTORATION;
        return {
            index,
            questId: quest?.id != null && String(quest.id) ? String(quest.id) : null,
            summary,
            coverUrl: getCoverUrl(quest) || null,
            // A resolvable book title (describeQuest; completion's questBookName also accepts a record with
            // an empty title and refuses then, which the Finished sheet shows).
            hasBook: !!summary.book,
            isRestoration,
            // Same refusal rule completion uses (completionCore.restorationBlock)
            blueprintsShort: restorationBlock(quest, blueprintCount)?.needed ?? 0
        };
    });

    const recentlyFinished = buildRecentlyFinished(completed, getBook, recentLimit);
    const loadout = buildLoadout(inventoryVm);
    const dollars = Number(payout?.dollars);

    return {
        readingNow,
        recentlyFinished,
        atmosphere: {
            rows,
            monthEndDollars: Number.isFinite(dollars) ? dollars : 0
        },
        restoration: buildRestoration(
            active,
            blueprintCount,
            Array.isArray(completedProjects) ? completedProjects : [],
            Array.isArray(completedWings) ? completedWings : []
        ),
        loadout,
        keeper: buildKeeper(keeper),
        isEmpty: {
            readingNow: readingNow.length === 0,
            recentlyFinished: recentlyFinished.length === 0,
            atmosphere: !rows.some((r) => r && !r.isModifierItem && (r.isActive || r.isTrackableItem)),
            loadout: loadout.items.length === 0
        }
    };
}
