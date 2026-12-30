import { DECOR_GROUPS, DEFAULT_SKIN_TONE, ORIGINAL } from '../config/decorConfig.js';

export const STORAGE_KEYS = Object.freeze({
    CHARACTER_SHEET_FORM: 'characterSheet',
    ACTIVE_ASSIGNMENTS: 'activeAssignments',
    COMPLETED_QUESTS: 'completedQuests',
    DISCARDED_QUESTS: 'discardedQuests',
    EQUIPPED_ITEMS: 'equippedItems',
    INVENTORY_ITEMS: 'inventoryItems',
    LEARNED_ABILITIES: 'learnedAbilities',
    ATMOSPHERIC_BUFFS: 'atmosphericBuffs',
    TEMPORARY_BUFFS: 'temporaryBuffs',
    BUFF_MONTH_COUNTER: 'buffMonthCounter',
    MONTHLY_COMPLETED_BOOKS: 'monthlyCompletedBooks',
    SELECTED_GENRES: 'selectedGenres',
    GENRE_DICE_SELECTION: 'genreDiceSelection',
    SHELF_BOOK_COLORS: 'shelfBookColors',
    // Library Restoration Expansion
    DUSTY_BLUEPRINTS: 'dustyBlueprints',
    COMPLETED_RESTORATION_PROJECTS: 'completedRestorationProjects',
    COMPLETED_WINGS: 'completedWings',
    PASSIVE_ITEM_SLOTS: 'passiveItemSlots',
    PASSIVE_FAMILIAR_SLOTS: 'passiveFamiliarSlots',
    // Dungeon room rewards (Phase 3.1)
    CLAIMED_ROOM_REWARDS: 'claimedRoomRewards',
    DUNGEON_COMPLETION_DRAWS_REDEEMED: 'dungeonCompletionDrawsRedeemed',
    // Archive UI preferences
    ARCHIVE_CARD_FACE_MODE: 'archiveCardFaceMode',
    ARCHIVE_GROUP_BY: 'archiveGroupBy', // 'month' | 'type'
    // Collapsible panel state (Add Book, Active Temporary Buffs, Draw Quest Cards)
    COLLAPSED_PANELS: 'characterSheetCollapsedPanels',
    // Book-First Paradigm (Schema v5)
    BOOKS: 'books',
    /** Persisted as 'exchangeProgram' for backward compatibility; UI name is External Curriculum. */
    EXTERNAL_CURRICULUM: 'exchangeProgram',
    // The Archive – series tracker (Phase 6)
    SERIES: 'series',
    /** Series IDs for which the keeper has claimed the completion (souvenir) reward. */
    CLAIMED_SERIES_REWARDS: 'claimedSeriesRewards',
    /** Expedition progress: [{ seriesId, stopId, claimedAt }] — which series have advanced the shared track. */
    SERIES_EXPEDITION_PROGRESS: 'seriesExpeditionProgress',
    /** The Exchange's register: country names claimed once, ever, by side quest 13 branch B. */
    CLAIMED_COUNTRIES: 'claimedCountries',
    // Real-dollar Fund (dollar economy): balance in integer cents, plus the deduction ledger
    FUND_BALANCE_CENTS: 'fundBalanceCents',
    /** Deductions: [{ id, date: 'YYYY-MM-DD', amountCents, note }] */
    FUND_LEDGER: 'fundLedger',
    // Quest tab – monthly draw / dice helpers (usage and cooldown per source)
    QUEST_DRAW_HELPER_STATE: 'questDrawHelperState',
    /** UI preference: auto-consume first eligible helper on deck click (one helper per click). */
    QUEST_DRAW_HELPER_SETTINGS: 'questDrawHelperSettings',
    /** Last-used calendar period for TCG effect cooldowns (e.g. once-per-month effects). */
    EFFECT_COOLDOWNS: 'effectCooldowns',
    /** Schema v20: the review that sorts Unsorted books ({ status, postponedAt, completedAt, removedBooks }). localStorage-backed. */
    BOOK_TIDY: 'bookTidy',
    /** Schema v23: the rooms of the library ({ theme, shownRepairs }, since v25 { inUse, skinTone }, since v26 { placed }). localStorage-backed; see createDefaultRoomDecor. */
    ROOM_DECOR: 'roomDecor',
    /** Schema v24: finished reading sprints (ReadingSprint[], see validateReadingSprints). Written only through updateStateKeys. */
    READING_SPRINTS: 'readingSprints',
    /** Schema v25: decorations bought for the rooms (RoomPurchase[], see validateRoomPurchases). Written only through updateStateKeys. */
    ROOM_PURCHASES: 'roomPurchases',
    /** The sprint in progress. This device only: in no state list, so never synced. */
    RUNNING_SPRINT: 'runningSprint',
    /** The last sprint setup chosen. This device only: in no state list, so never synced. */
    SPRINT_SETUP: 'sprintSetup',
    /** Alias used by Phase 5 ability activations. */
    ABILITY_COOLDOWNS: 'effectCooldowns'
});

/**
 * The quest lists and the `status` a quest in each one carries (schema v22). The list a quest
 * is in is the source of truth; `status` mirrors it so stored state and queries against it read
 * correctly. StateAdapter stamps it on every list write and validateCharacterState enforces it
 * on load, both through stampQuestListStatus. The same three words are the quest_type the
 * tos_quests projection uses.
 */
export const QUEST_LIST_STATUS = Object.freeze({
    [STORAGE_KEYS.ACTIVE_ASSIGNMENTS]: 'active',
    [STORAGE_KEYS.COMPLETED_QUESTS]: 'completed',
    [STORAGE_KEYS.DISCARDED_QUESTS]: 'discarded'
});

/**
 * Set `status` on each quest in a quest list to that list's status, in place. A key that is not
 * a quest list, or a value that is not an array, is left alone.
 * @param {string} listKey - A STORAGE_KEYS quest list key
 * @param {Array} quests
 * @returns {boolean} true when any quest's status changed
 */
export function stampQuestListStatus(listKey, quests) {
    if (!Object.prototype.hasOwnProperty.call(QUEST_LIST_STATUS, listKey) || !Array.isArray(quests)) return false;
    const status = QUEST_LIST_STATUS[listKey];
    let changed = false;
    for (const quest of quests) {
        if (quest && typeof quest === 'object' && quest.status !== status) {
            quest.status = status;
            changed = true;
        }
    }
    return changed;
}

export const CHARACTER_STATE_KEYS = Object.freeze([
    STORAGE_KEYS.LEARNED_ABILITIES,
    STORAGE_KEYS.EQUIPPED_ITEMS,
    STORAGE_KEYS.INVENTORY_ITEMS,
    STORAGE_KEYS.ACTIVE_ASSIGNMENTS,
    STORAGE_KEYS.COMPLETED_QUESTS,
    STORAGE_KEYS.DISCARDED_QUESTS,
    STORAGE_KEYS.ATMOSPHERIC_BUFFS,
    STORAGE_KEYS.TEMPORARY_BUFFS,
    STORAGE_KEYS.BUFF_MONTH_COUNTER,
    STORAGE_KEYS.SELECTED_GENRES,
    STORAGE_KEYS.GENRE_DICE_SELECTION,
    STORAGE_KEYS.SHELF_BOOK_COLORS,
    // Library Restoration Expansion
    STORAGE_KEYS.DUSTY_BLUEPRINTS,
    STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS,
    STORAGE_KEYS.COMPLETED_WINGS,
    STORAGE_KEYS.PASSIVE_ITEM_SLOTS,
    STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS,
    STORAGE_KEYS.CLAIMED_ROOM_REWARDS,
    STORAGE_KEYS.DUNGEON_COMPLETION_DRAWS_REDEEMED,
    STORAGE_KEYS.BOOKS,
    STORAGE_KEYS.EXTERNAL_CURRICULUM,
    STORAGE_KEYS.SERIES,
    STORAGE_KEYS.CLAIMED_SERIES_REWARDS,
    STORAGE_KEYS.SERIES_EXPEDITION_PROGRESS,
    STORAGE_KEYS.CLAIMED_COUNTRIES,
    STORAGE_KEYS.FUND_BALANCE_CENTS,
    STORAGE_KEYS.FUND_LEDGER,
    STORAGE_KEYS.QUEST_DRAW_HELPER_STATE,
    STORAGE_KEYS.QUEST_DRAW_HELPER_SETTINGS,
    STORAGE_KEYS.EFFECT_COOLDOWNS,
    STORAGE_KEYS.BOOK_TIDY,
    STORAGE_KEYS.ROOM_DECOR,
    STORAGE_KEYS.READING_SPRINTS,
    STORAGE_KEYS.ROOM_PURCHASES
]);

/**
 * Character-state keys that tend to grow without bound (quests, books with covers, curriculum
 * data). persistence.js stores them in IndexedDB; every other key lives in localStorage.
 */
export const LARGE_STATE_KEYS = new Set([
    STORAGE_KEYS.ACTIVE_ASSIGNMENTS,
    STORAGE_KEYS.COMPLETED_QUESTS,
    STORAGE_KEYS.DISCARDED_QUESTS,
    STORAGE_KEYS.EQUIPPED_ITEMS,
    STORAGE_KEYS.INVENTORY_ITEMS,
    STORAGE_KEYS.LEARNED_ABILITIES,
    STORAGE_KEYS.ATMOSPHERIC_BUFFS,
    STORAGE_KEYS.TEMPORARY_BUFFS,
    STORAGE_KEYS.BUFF_MONTH_COUNTER,
    STORAGE_KEYS.BOOKS,
    STORAGE_KEYS.EXTERNAL_CURRICULUM,
    STORAGE_KEYS.FUND_LEDGER,
    STORAGE_KEYS.READING_SPRINTS,
    // Beside the sprints, so one transaction can check the points and spend them
    STORAGE_KEYS.ROOM_PURCHASES
]);

/**
 * The keys changed inside an updateStateKeys transaction: a finished sprint is credited to the
 * first two, and a decoration is paid for by its record in the third. Code that writes the save
 * back from a copy read earlier must leave these alone unless it changes them, or it undoes a
 * sprint credited, or a purchase made, in between.
 */
export const TRANSACTION_KEYS = Object.freeze([
    STORAGE_KEYS.READING_SPRINTS,
    STORAGE_KEYS.ATMOSPHERIC_BUFFS,
    STORAGE_KEYS.ROOM_PURCHASES
]);

/** The bookTidy of a save with nothing to sort. */
export function createDefaultBookTidy() {
    return { status: 'done', postponedAt: null, completedAt: null, removedBooks: {} };
}

/** The roomDecor of a new save: the dark theme, no repair played back yet, every original look, and no room placed yet. */
export function createDefaultRoomDecor() {
    return {
        theme: 'dark',
        shownRepairs: [],
        inUse: Object.fromEntries(DECOR_GROUPS.map(({ id }) => [id, ORIGINAL])),
        skinTone: DEFAULT_SKIN_TONE,
        placed: {}
    };
}

export function createEmptyCharacterState() {
    return {
        [STORAGE_KEYS.LEARNED_ABILITIES]: [],
        [STORAGE_KEYS.EQUIPPED_ITEMS]: [],
        [STORAGE_KEYS.INVENTORY_ITEMS]: [],
        [STORAGE_KEYS.ACTIVE_ASSIGNMENTS]: [],
        [STORAGE_KEYS.COMPLETED_QUESTS]: [],
        [STORAGE_KEYS.DISCARDED_QUESTS]: [],
        [STORAGE_KEYS.ATMOSPHERIC_BUFFS]: {},
        [STORAGE_KEYS.TEMPORARY_BUFFS]: [],
        [STORAGE_KEYS.BUFF_MONTH_COUNTER]: 0,
        [STORAGE_KEYS.SELECTED_GENRES]: [],
        [STORAGE_KEYS.GENRE_DICE_SELECTION]: 'd6',
        [STORAGE_KEYS.SHELF_BOOK_COLORS]: [],
        // Library Restoration Expansion
        [STORAGE_KEYS.DUSTY_BLUEPRINTS]: 0,
        [STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS]: [],
        [STORAGE_KEYS.COMPLETED_WINGS]: [],
        [STORAGE_KEYS.PASSIVE_ITEM_SLOTS]: [],
        [STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS]: [],
        [STORAGE_KEYS.CLAIMED_ROOM_REWARDS]: [],
        [STORAGE_KEYS.DUNGEON_COMPLETION_DRAWS_REDEEMED]: 0,
        [STORAGE_KEYS.BOOKS]: {},
        [STORAGE_KEYS.EXTERNAL_CURRICULUM]: { curriculums: {} },
        [STORAGE_KEYS.SERIES]: {},
        [STORAGE_KEYS.CLAIMED_SERIES_REWARDS]: [],
        [STORAGE_KEYS.SERIES_EXPEDITION_PROGRESS]: [],
        [STORAGE_KEYS.CLAIMED_COUNTRIES]: [],
        [STORAGE_KEYS.FUND_BALANCE_CENTS]: 0,
        [STORAGE_KEYS.FUND_LEDGER]: [],
        [STORAGE_KEYS.QUEST_DRAW_HELPER_STATE]: {},
        [STORAGE_KEYS.QUEST_DRAW_HELPER_SETTINGS]: { autoApplyOnDraw: false },
        [STORAGE_KEYS.EFFECT_COOLDOWNS]: {},
        [STORAGE_KEYS.BOOK_TIDY]: createDefaultBookTidy(),
        [STORAGE_KEYS.ROOM_DECOR]: createDefaultRoomDecor(),
        [STORAGE_KEYS.READING_SPRINTS]: [],
        [STORAGE_KEYS.ROOM_PURCHASES]: []
    };
}

