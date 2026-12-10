/**
 * Completion core: the pure part of completing a quest, shared by every path that pays one.
 *
 * - QuestController.handleCompleteQuest (the quest's own Complete / Finished)
 * - QuestController.completeMovedQuestFromBook (quests a finished book cascades to)
 * - finishPreview.previewFinish (the Finished sheet's "You'll get", run over a read-only state view)
 *
 * Nothing here writes state or touches the DOM, except the read-only form lookup in
 * readKeeperInputs. The real paths do their writes (blueprint spend, currency, links, book payout)
 * around these calls; the preview mirrors those writes into its scratch state.
 */
import { BaseQuestHandler } from '../quest-handlers/BaseQuestHandler.js';
import { applyBlueprintRewardToQuest } from './QuestRewardService.js';
import { assignQuestToPeriod, PERIOD_TYPES } from './PeriodService.js';
import * as data from '../character-sheet/data.js';

export { planBookPayout } from '../character-sheet/bookCompletion.js';
// The book's quest set lives with the link rules so StateAdapter.markBookComplete can share it.
export { isBookQuest, findBookQuests } from '../utils/questLinkRules.js';

export const RESTORATION_QUEST_TYPE = '🔨 Restoration Project';

/** A random quest id (UUID v4 shape) for quests stored without one. */
export function generateQuestId() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
}

/**
 * The book title a quest is completed for: its linked book record's title, else its own `book`.
 * A quest without one can't be completed (QuestController.handleCompleteQuest refuses it).
 * @param {Object} quest
 * @param {(id: string) => Object|null} getBook
 * @returns {string} trimmed title, or ''
 */
export function questBookName(quest, getBook) {
    const title = quest?.bookId ? (getBook(quest.bookId)?.title ?? quest.book) : quest?.book;
    return typeof title === 'string' ? title.trim() : '';
}

/** Catalog use count of a temporary buff (0 when it has none). */
export function catalogUseCount(name) {
    return data.getTemporaryBuffData(name)?.useCount || 0;
}

/**
 * The keeper background and wizard school the reward calculation reads (character form fields).
 * @param {Document} [doc]
 * @returns {{ background: string, wizardSchool: string }}
 */
export function readKeeperInputs(doc = document) {
    return {
        background: doc?.getElementById('keeperBackground')?.value || '',
        wizardSchool: doc?.getElementById('wizardSchool')?.value || ''
    };
}

/**
 * Why a Restoration quest can't be completed yet: the blueprint balance is below the project's
 * cost. The one rule behind QuestController's refusal, the Today badge and the Finished preview.
 * @param {Object} quest
 * @param {number} blueprintBalance - Dusty Blueprints held when the quest would be completed
 * @returns {{ needed: number, cost: number, have: number } | null} null when nothing blocks it
 */
export function restorationBlock(quest, blueprintBalance) {
    if (quest?.type !== RESTORATION_QUEST_TYPE) return null;
    const projectId = quest.restorationData?.projectId;
    if (!projectId) return null;
    if (!data.restorationProjects?.[projectId]) return null;
    const cost = quest.restorationData?.cost || 0;
    if (!(cost > 0)) return null;
    const have = Number(blueprintBalance) || 0;
    if (have >= cost) return null;
    return { needed: cost - have, cost, have };
}

/**
 * Compute a quest's completion: final rewards, receipt, period, id and blueprints, and whether a
 * Restoration cost blocks it. Pure: works on a shallow clone and writes nothing; the caller does
 * the writes (or, for the preview, mirrors them into a scratch state).
 * @param {Object} quest
 * @param {Object} options
 * @param {Object} options.stateAdapter - the live adapter, or a read-only state view
 * @param {string} options.background
 * @param {string} options.wizardSchool
 * @param {Date} [options.now] - completion time when the quest has no dateCompleted of its own
 * @returns {{ completedQuest: Object, receipt: Object, blocked: { needed: number, cost: number, have: number } | null }}
 */
export function computeQuestCompletion(quest, { stateAdapter, background, wizardSchool, now = new Date() } = {}) {
    const working = { ...quest };
    // Propagate book page count so page-count-aware buffs (e.g. Bookwyrm's Scale) apply correctly
    BaseQuestHandler.enrichQuestWithBookPageCount(working, (id) => stateAdapter.getBook(id));
    const completedQuest = BaseQuestHandler.completeActiveQuest(working, background, wizardSchool, stateAdapter);

    completedQuest.dateCompleted = quest.dateCompleted || now.toISOString();
    // Quests created before Schema v3 may have no dateAdded
    if (!completedQuest.dateAdded) {
        completedQuest.dateAdded = completedQuest.dateCompleted;
    }

    // Keep the quest's own reading period when it has one
    const existingMonth = typeof completedQuest.month === 'string' ? completedQuest.month.trim() : '';
    const existingYear = typeof completedQuest.year === 'string' ? completedQuest.year.trim() : '';
    if (existingMonth && existingYear) {
        completedQuest.month = existingMonth;
        completedQuest.year = existingYear;
    } else {
        const assignedQuest = assignQuestToPeriod(completedQuest, PERIOD_TYPES.MONTHLY);
        completedQuest.month = assignedQuest.month;
        completedQuest.year = assignedQuest.year;
    }

    // An id lets the book link be stored (legacy or addActiveQuests-added quests may lack one)
    if (!completedQuest.id) {
        completedQuest.id = generateQuestId();
    }

    // Blueprints are folded into the rewards before the quest is stored
    applyBlueprintRewardToQuest(completedQuest);

    const blocked = restorationBlock(completedQuest, stateAdapter.getDustyBlueprints());
    return { completedQuest, receipt: completedQuest.receipt, blocked };
}

/**
 * The temporary-buff state entry a buff gets when it is granted (reward item, quest notes).
 * @param {string} name
 * @param {Object} buffData - catalog entry (temporaryBuffs / temporaryBuffsFromRewards)
 * @returns {{ name: string, description: string, duration: string, monthsRemaining: number, status: 'active' }}
 */
export function temporaryBuffEntry(name, buffData) {
    let monthsRemaining = 0;
    if (buffData?.duration === 'two-months') {
        monthsRemaining = 2;
    } else if (buffData?.duration === 'until-end-month') {
        monthsRemaining = 1;
    }
    return {
        name,
        description: buffData?.description,
        duration: buffData?.duration,
        monthsRemaining,
        status: 'active'
    };
}

/**
 * Temporary buffs named in free text (quest notes, reward item names), case-insensitive, in
 * catalog order, skipping buffs already active. Pure: the caller adds them.
 * @param {string} text
 * @param {Object[]} existingBuffs - current temporaryBuffs state entries
 * @param {Object} [catalog] - buff name → catalog entry (default data.temporaryBuffs)
 * @returns {string[]} buff names to add
 */
export function detectTemporaryBuffsInText(text, existingBuffs = [], catalog = data.temporaryBuffs) {
    if (!text || !catalog) return [];
    const lower = String(text).toLowerCase();
    const active = new Set((Array.isArray(existingBuffs) ? existingBuffs : [])
        .filter(buff => buff && buff.status === 'active')
        .map(buff => buff.name));
    const found = [];
    for (const buffName of Object.keys(catalog)) {
        if (!lower.includes(buffName.toLowerCase())) continue;
        if (active.has(buffName)) continue;
        active.add(buffName);
        found.push(buffName);
    }
    return found;
}

/**
 * Where a reward item goes when updateCurrency applies it: a temporary buff, an inventory item,
 * or nowhere (unknown name).
 * @param {string} itemName
 * @param {Object} [dataModule] - catalogs (default data.js)
 * @returns {{ kind: 'buff', entry: Object } | { kind: 'item', item: Object } | null}
 */
export function classifyRewardItem(itemName, dataModule = data) {
    // temporaryBuffs first (new source), then temporaryBuffsFromRewards (legacy)
    const buffData = dataModule.temporaryBuffs?.[itemName] || dataModule.temporaryBuffsFromRewards?.[itemName];
    if (buffData) return { kind: 'buff', entry: temporaryBuffEntry(itemName, buffData) };
    if (dataModule.allItems?.[itemName]) return { kind: 'item', item: { name: itemName, ...dataModule.allItems[itemName] } };
    return null;
}

/**
 * The wing a just-completed restoration project finishes, if every project of that wing is now
 * in completedProjects. Pure: the caller checks the wing isn't already completed and records it.
 * @param {string} projectId
 * @param {string[]} completedProjects - completed project ids, including projectId
 * @param {string} [fallbackWingId] - the quest's restorationData.wingId when the project has none
 * @returns {string|null}
 */
export function wingCompletedBy(projectId, completedProjects, fallbackWingId = '') {
    const project = data.restorationProjects?.[projectId];
    const wingId = String(project?.wingId || fallbackWingId || '');
    if (!wingId) return null;
    const done = new Set(Array.isArray(completedProjects) ? completedProjects : []);
    const wingProjectIds = Object.entries(data.restorationProjects || {})
        .filter(([_, p]) => String(p.wingId) === wingId)
        .map(([id]) => id);
    const complete = wingProjectIds.length > 0 && wingProjectIds.every(id => done.has(id));
    return complete ? wingId : null;
}
