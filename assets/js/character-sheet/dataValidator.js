/**
 * Data Validator and Migration System
 * 
 * Ensures localStorage data stays consistent and valid.
 * Handles schema migrations and corrupted data gracefully.
 * 
 * **CRITICAL:** Never lose player data. If data is invalid, fix it or use safe defaults.
 */

import { STORAGE_KEYS, createEmptyCharacterState, createDefaultBookTidy, createDefaultRoomDecor, stampQuestListStatus } from './storageKeys.js';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { DECOR_GROUPS, ORIGINAL, SKIN_TONES } from '../config/decorConfig.js';
import { normalizeQuestPeriod, PERIOD_TYPES } from '../services/PeriodService.js';
import { validateHelperState } from './helperDiscoveryShared.js';
import { deriveBookType, normalizeBookStatus, normalizeLibraryFields } from '../utils/bookTypes.js';
import { withoutTypeDerivedTags } from '../utils/bookTagRules.js';
import { isMultiMonthCooldown, normalizeCooldown } from '../services/effectCooldowns.js';
import { isIsoDate } from '../services/FundLedgerService.js';

/**
 * Current schema version - increment when data structure changes
 * Version 2: Added Library Restoration Expansion fields
 * Version 3: Added quest date tracking (dateAdded, dateCompleted)
 * Version 4: Added Grimoire Gallery metadata on quests (coverUrl, pageCountRaw, pageCountEffective)
 * Version 5: Book-First Paradigm - books and exchangeProgram state; quests have bookId and id
 * Version 6: Rename legacy genre quest name "Memoirs/Biographies" -> "Memoir/Biography" in saved state
 * Version 7: The Archive - series tracker (series state)
 * Version 8: Series publication metadata (releasedCount, expectedCount, isCompletedSeries)
 * Version 9: Series expedition progress (seriesExpeditionProgress) for deterministic map advancement
 * Version 10: Shopping/subscription state (shoppingLog, bookBoxSubscriptions, bookBoxHistory) and book shelfCategory
 * Version 11: Curse tab – Worn Page mitigation helpers (curseHelperState; retired with the Shroud, migration is now a pass-through)
 * Version 12: Quest tab – monthly draw / dice helpers (questDrawHelperState: { [sourceId]: { used, cooldownCyclesRemaining? } })
 * Version 13: Modifier pipeline effect cooldowns (effectCooldowns: last-used month/year per effect source key)
 * Version 14: Quest draw helper UI prefs (questDrawHelperSettings: { autoApplyOnDraw })
 * Version 15: Sanctum/buff ID stabilization and side quest ID backfill
 * Version 16: Book tags (tags: [] on each book)
 * Version 17: The Exchange's register (claimedCountries: countries struck off once, ever)
 * Version 18: Dollar economy (retired curse/shopping/book-box keys and the inkDrops, paperScraps and journal-entries-completed form fields are removed; Fund starts at $0)
 * Version 19: Books linked to two quests before one book, one quest keep both at the full quest base (links.grandfatheredQuestIds)
 * Version 20: Book types (type, libraryBookId, libraryTagsBase, shelfMatchDismissed); audiobook replaces the audio tag and every other book is Unsorted; status 'other' becomes 'reading'; shelfCategory is removed; bookTidy
 * Version 21: Every-2-months effect cooldowns (effectCooldowns entries may carry cadence: 'every-2-months')
 * Version 22: A quest's status matches its list ('active' | 'completed' | 'discarded', QUEST_LIST_STATUS)
 * Version 23: The Heart room (roomDecor: { theme, shownRepairs })
 * Version 24: Reading sprints (readingSprints; atmosphericBuffs entries gain loggedOn: 'YYYY-MM-DD'[])
 * Version 25: Decorating the Heart room (roomPurchases; roomDecor gains inUse and skinTone)
 * Version 26: Placing things in rooms (roomDecor gains placed: { [roomKey]: { [spotId]: pieceId } })
 */
export const SCHEMA_VERSION = 26;

/**
 * Schema version key in localStorage
 */
const SCHEMA_VERSION_KEY = 'tomeOfSecrets_schemaVersion';

/**
 * Get current schema version from localStorage
 */
export function getStoredSchemaVersion() {
    try {
        const version = localStorage.getItem(SCHEMA_VERSION_KEY);
        return version ? parseInt(version, 10) : null;
    } catch (error) {
        console.warn('Failed to read schema version:', error);
        return null;
    }
}

/*
 * Schema write gate (forward compatibility).
 *
 * A tab running this build must never overwrite or relabel a save written by a newer build,
 * whether that save came from another tab that already updated, or this build is a rollback.
 * The gate remembers the stored version this tab last loaded or wrote; any change made by
 * another tab (or a stored version above SCHEMA_VERSION) closes it until the tab reloads.
 */
let rememberedSchemaVersion = null;
let hasRememberedSchemaVersion = false;
let schemaChangeAnnounced = false;

/**
 * Record the stored schema version this tab is working from. loadState() calls this first.
 */
export function rememberLoadedSchemaVersion() {
    rememberedSchemaVersion = getStoredSchemaVersion();
    hasRememberedSchemaVersion = true;
}

/**
 * True when this tab may write its state: the stored version is not newer than this build,
 * and it is still the version this tab last loaded or wrote.
 * A page that never ran loadState() remembers the version the first time it asks.
 */
export function isSchemaWriteSafe() {
    if (!hasRememberedSchemaVersion) {
        rememberLoadedSchemaVersion();
    }
    const stored = getStoredSchemaVersion();
    if (stored !== null && stored > SCHEMA_VERSION) return false;
    return stored === rememberedSchemaVersion;
}

/**
 * Tell the page, once, that the save changed under this tab (the reload banner listens).
 */
export function announceSchemaChangedElsewhere() {
    if (schemaChangeAnnounced) return;
    schemaChangeAnnounced = true;
    try {
        window.dispatchEvent(new CustomEvent('tos:schemaChangedElsewhere'));
    } catch (_e) {
        // No window (non-browser context); nothing to announce to.
    }
}

/** For tests: forget the remembered version so the gate starts fresh. */
export function resetSchemaWriteGateForTests() {
    rememberedSchemaVersion = null;
    hasRememberedSchemaVersion = false;
    schemaChangeAnnounced = false;
}

/**
 * Save current schema version to localStorage.
 * Never lowers it: writes only when nothing is stored or the stored version is older.
 * @returns {boolean} true when it wrote, false otherwise
 */
export function saveSchemaVersion() {
    const stored = getStoredSchemaVersion();
    if (stored !== null && stored >= SCHEMA_VERSION) {
        return false;
    }
    try {
        localStorage.setItem(SCHEMA_VERSION_KEY, SCHEMA_VERSION.toString());
        // This tab's own write keeps its gate open; only another tab's change closes it.
        rememberedSchemaVersion = SCHEMA_VERSION;
        hasRememberedSchemaVersion = true;
        return true;
    } catch (error) {
        console.error('Failed to save schema version:', error);
        return false;
    }
}

const periodString = (value) => (value != null ? (typeof value === 'string' ? value : String(value)) : '');
const trimmedStringOrNull = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);
const wholeNumberOrNull = (value) => (typeof value === 'number' && !isNaN(value) ? Math.max(0, Math.floor(value)) : null);

/**
 * Every field a saved quest keeps, and how each is cleaned. This table is the single
 * source of truth for validateQuest: the rebuilt quest has exactly these keys, and any
 * other key is dropped with a console warning (see warnUnknownQuestKeys).
 *
 * To add a quest field, add it here; otherwise it is lost on the next load.
 * A validator that returns undefined leaves the key off the quest (for fields whose
 * readers treat "absent" as a default, such as isBefriend).
 */
const QUEST_FIELDS = {
    type: (quest) => (typeof quest.type === 'string' ? quest.type : ''),
    prompt: (quest) => (typeof quest.prompt === 'string' ? quest.prompt : ''),
    book: (quest) => (typeof quest.book === 'string' ? quest.book : ''),
    bookAuthor: (quest) => (typeof quest.bookAuthor === 'string' ? quest.bookAuthor : ''),
    // Numeric month/year (legacy data) become strings; normalizeQuestPeriod fixes them afterwards
    month: (quest) => periodString(quest.month),
    year: (quest) => periodString(quest.year),
    // validateQuestArray then sets it from the quest's list (QUEST_LIST_STATUS); outside a list,
    // a missing status reads as 'active'.
    status: (quest) => (typeof quest.status === 'string' ? quest.status : 'active'),
    notes: (quest) => (typeof quest.notes === 'string' ? quest.notes : ''),
    buffs: (quest) => (Array.isArray(quest.buffs) ? quest.buffs.filter(b => typeof b === 'string') : []),
    rewards: (quest, context) => validateRewards(quest.rewards, `${context}.rewards`),
    isEncounter: (quest) => (typeof quest.isEncounter === 'boolean' ? quest.isEncounter : false),
    roomNumber: (quest) => quest.roomNumber || null,
    encounterName: (quest) => (typeof quest.encounterName === 'string' ? quest.encounterName : null),
    // Befriend or defeat, for dungeon encounters. Absent stays absent: completeActiveQuest,
    // RewardCalculator and postLoadRepair all treat a missing value as "befriend".
    isBefriend: (quest) => (typeof quest.isBefriend === 'boolean' ? quest.isBefriend : undefined),
    // Quest tags (RewardCalculator merges them into the quest-completed trigger payload)
    tags: (quest) => (Array.isArray(quest.tags) ? quest.tags.filter(t => typeof t === 'string') : undefined),
    // Preserve restorationData for restoration project quests
    restorationData: (quest) => (quest.restorationData && typeof quest.restorationData === 'object' ? quest.restorationData : null),
    // Date tracking fields (Schema v3)
    dateAdded: (quest) => (typeof quest.dateAdded === 'string' ? quest.dateAdded : null),
    dateCompleted: (quest) => (typeof quest.dateCompleted === 'string' ? quest.dateCompleted : null),
    // Grimoire Gallery metadata (Schema v4)
    coverUrl: (quest) => (typeof quest.coverUrl === 'string' ? quest.coverUrl : null),
    pageCountRaw: (quest) => wholeNumberOrNull(quest.pageCountRaw),
    pageCountEffective: (quest) => wholeNumberOrNull(quest.pageCountEffective),
    // Book-First (Schema v5)
    id: (quest) => trimmedStringOrNull(quest.id),
    bookId: (quest) => trimmedStringOrNull(quest.bookId),
    // Stable side-quest identifier (Schema v15)
    sideQuestId: (quest) => trimmedStringOrNull(quest.sideQuestId),
    // Branching side quests: which branch was taken, and (Schema v17) the country the
    // Exchange's register claims on completion. Without these the branch is lost on reload.
    branchKey: (quest) => trimmedStringOrNull(quest.branchKey),
    branchName: (quest) => trimmedStringOrNull(quest.branchName),
    branchCountry: (quest) => trimmedStringOrNull(quest.branchCountry),
    // The reward receipt written by completeActiveQuest. renderComponents, QuestService
    // and questViewModel all read it, so dropping it here made the reward breakdown and
    // the modified-indicator vanish after the first reload.
    receipt: (quest) => (quest.receipt && typeof quest.receipt === 'object' && !Array.isArray(quest.receipt)
        ? quest.receipt
        : null)
};

/** Unknown quest keys already reported this page load (one warning per key name). */
const warnedUnknownQuestKeys = new Set();

/**
 * Warn, once per key name per page load, about quest keys validateQuest will drop.
 * @param {Object} quest - Raw quest object
 * @param {string} context - Where the quest came from (e.g., 'activeAssignments[0]')
 */
function warnUnknownQuestKeys(quest, context) {
    for (const key of Object.keys(quest)) {
        if (Object.prototype.hasOwnProperty.call(QUEST_FIELDS, key) || warnedUnknownQuestKeys.has(key)) continue;
        warnedUnknownQuestKeys.add(key);
        console.warn(`Dropping unrecognised quest field "${key}" in ${context}; add it to QUEST_FIELDS in dataValidator.js to keep it.`);
    }
}

/** For tests: forget which unknown quest keys have been reported. */
export function resetUnknownQuestKeyWarningsForTests() {
    warnedUnknownQuestKeys.clear();
}

/**
 * Validate and fix a quest object
 * @param {*} quest - Quest object to validate
 * @param {string} context - Context for error messages (e.g., 'activeAssignments[0]')
 * @returns {Object|null} - Validated quest object, or null if unfixable
 */
function validateQuest(quest, context = 'quest') {
    if (!quest || typeof quest !== 'object') {
        console.warn(`Invalid quest in ${context}: not an object, using default`);
        return null;
    }

    warnUnknownQuestKeys(quest, context);

    const validated = {};
    for (const [key, validateField] of Object.entries(QUEST_FIELDS)) {
        const value = validateField(quest, context);
        if (value !== undefined) validated[key] = value;
    }

    // Normalize month/year if they're invalid but dates are available (Phase 2.2)
    // This fixes quests with typos, abbreviations, numeric values, or invalid month/year values
    const normalized = normalizeQuestPeriod(validated, PERIOD_TYPES.MONTHLY);
    if (normalized.month !== validated.month || normalized.year !== validated.year) {
        console.info(`Fixed invalid month/year in ${context}: "${validated.month}" "${validated.year}" -> "${normalized.month}" "${normalized.year}"`);
        validated.month = normalized.month;
        validated.year = normalized.year;
    }

    // Warn about missing critical fields but don't fail
    if (!validated.type) {
        console.warn(`Quest in ${context} missing type field`);
    }

    return validated;
}

/**
 * Validate and fix a rewards object
 * @param {*} rewards - Rewards object to validate
 * @param {string} context - Context for error messages
 * @returns {Object} - Validated rewards object with safe defaults
 */
function validateRewards(rewards, context = 'rewards') {
    if (!rewards || typeof rewards !== 'object') {
        return {
            xp: 0,
            dollars: 0,
            blueprints: 0,
            items: [],
            modifiedBy: []
        };
    }

    const nonNegative = (value) => (typeof value === 'number' && !isNaN(value) ? Math.max(0, value) : 0);
    // Legacy history: quests completed before the dollar economy stored Ink/Paper amounts.
    // Keep them (never invent them) so history is preserved; renderers hide them.
    const legacyCurrency = {};
    ['inkDrops', 'paperScraps'].forEach((key) => {
        if (key in rewards) legacyCurrency[key] = nonNegative(rewards[key]);
    });

    return {
        xp: nonNegative(rewards.xp),
        dollars: nonNegative(rewards.dollars),
        ...legacyCurrency,
        // Side quests are the first quest type to carry authored Blueprints on the quest
        // itself. Omitting this key stripped them on every load, so the reward rendered
        // on the card and was never paid.
        blueprints: typeof rewards.blueprints === 'number' && !isNaN(rewards.blueprints) ? Math.max(0, rewards.blueprints) : 0,
        items: Array.isArray(rewards.items) ? rewards.items.filter(item => typeof item === 'string') : [],
        modifiedBy: Array.isArray(rewards.modifiedBy) ? rewards.modifiedBy.filter(mod => typeof mod === 'string') : []
    };
}

/**
 * Validate and fix an item object
 * @param {*} item - Item object to validate
 * @param {string} context - Context for error messages
 * @returns {Object|null} - Validated item object, or null if unfixable
 */
function validateItem(item, context = 'item') {
    if (!item || typeof item !== 'object') {
        console.warn(`Invalid item in ${context}: not an object`);
        return null;
    }

    if (typeof item.name !== 'string' || !item.name.trim()) {
        console.warn(`Invalid item in ${context}: missing or invalid name`);
        return null;
    }

    return {
        name: item.name.trim(),
        type: typeof item.type === 'string' ? item.type : '',
        img: typeof item.img === 'string' ? item.img : '',
        bonus: typeof item.bonus === 'string' ? item.bonus : ''
    };
}

/**
 * Validate and fix a temporary buff object
 * @param {*} buff - Temporary buff object to validate
 * @param {string} context - Context for error messages
 * @returns {Object|null} - Validated buff object, or null if unfixable
 */
function validateTemporaryBuff(buff, context = 'temporaryBuff') {
    if (!buff || typeof buff !== 'object') {
        console.warn(`Invalid temporary buff in ${context}: not an object`);
        return null;
    }

    if (typeof buff.name !== 'string' || !buff.name.trim()) {
        console.warn(`Invalid temporary buff in ${context}: missing or invalid name`);
        return null;
    }

    const validated = {
        name: buff.name.trim(),
        description: typeof buff.description === 'string' ? buff.description : '',
        duration: typeof buff.duration === 'string' ? buff.duration : 'two-months',
        monthsRemaining: typeof buff.monthsRemaining === 'number' && !isNaN(buff.monthsRemaining)
            ? Math.max(0, Math.floor(buff.monthsRemaining))
            : 0,
        status: typeof buff.status === 'string' ? buff.status : 'active'
    };
    // Use-count buffs track their remaining charges (utils/useCountBuffs.js). Without a valid
    // counter the key stays absent, so remainingUses falls back to the catalog useCount.
    if (Number.isFinite(buff.usesLeft)) {
        validated.usesLeft = Math.max(0, Math.floor(buff.usesLeft));
    }
    return validated;
}

/**
 * Validate and fix atmospheric buffs object
 * @param {*} atmosphericBuffs - Atmospheric buffs object to validate
 * @returns {Object} - Validated atmospheric buffs object
 */
export function validateAtmosphericBuffs(atmosphericBuffs) {
    if (!atmosphericBuffs || typeof atmosphericBuffs !== 'object') {
        return {};
    }

    const validated = {};
    for (const buffName in atmosphericBuffs) {
        const buff = atmosphericBuffs[buffName];
        if (buff && typeof buff === 'object') {
            validated[buffName] = {
                daysUsed: typeof buff.daysUsed === 'number' && !isNaN(buff.daysUsed) 
                    ? Math.max(0, Math.floor(buff.daysUsed)) 
                    : 0,
                isActive: typeof buff.isActive === 'boolean' ? buff.isActive : false,
                // Schema v24: the dates a day was logged on, each once, oldest first
                loggedOn: Array.isArray(buff.loggedOn) ? [...new Set(buff.loggedOn.filter(isIsoDate))].sort() : []
            };
        }
    }
    return validated;
}

/**
 * Validate and fix one of the quest lists, and set each quest's status from the list
 * (schema v22, QUEST_LIST_STATUS).
 * @param {Array} quests - Array of quest objects
 * @param {string} listKey - The list's storage key (STORAGE_KEYS.ACTIVE_ASSIGNMENTS,
 *   COMPLETED_QUESTS or DISCARDED_QUESTS); also used as the context in warnings
 * @returns {Array} - Array of validated quest objects
 */
function validateQuestArray(quests, listKey) {
    if (!Array.isArray(quests)) {
        console.warn(`Invalid ${listKey}: not an array, using empty array`);
        return [];
    }

    const validated = [];
    quests.forEach((quest, index) => {
        const validatedQuest = validateQuest(quest, `${listKey}[${index}]`);
        if (validatedQuest) {
            validated.push(validatedQuest);
        } else {
            console.warn(`Skipping invalid quest at ${listKey}[${index}]`);
        }
    });
    // The list is the source of truth for status.
    stampQuestListStatus(listKey, validated);
    return validated;
}

/**
 * Deduplicate completed quests while preserving order.
 * Prefers quest id when present; falls back to a stable signature for legacy/id-less quests.
 * This is a load-time repair for already-corrupted state and should be conservative.
 * @param {Array} quests
 * @returns {Array}
 */
function dedupeCompletedQuests(quests) {
    if (!Array.isArray(quests) || quests.length <= 1) return Array.isArray(quests) ? quests : [];

    function getSignature(quest) {
        if (!quest || typeof quest !== 'object') return 'sig:';
        const type = typeof quest.type === 'string' ? quest.type : '';
        const prompt = typeof quest.prompt === 'string' ? quest.prompt : '';
        const bookId = typeof quest.bookId === 'string' ? quest.bookId : '';
        const book = typeof quest.book === 'string' ? quest.book : '';
        const month = typeof quest.month === 'string' ? quest.month : '';
        const year = typeof quest.year === 'string' ? quest.year : '';
        const dateCompleted = typeof quest.dateCompleted === 'string' ? quest.dateCompleted : '';
        const restorationProjectId = quest.restorationData && typeof quest.restorationData.projectId === 'string'
            ? quest.restorationData.projectId
            : '';
        return `sig:${type}|${prompt}|${bookId}|${book}|${month}|${year}|${dateCompleted}|${restorationProjectId}`;
    }

    function getDedupKey(quest) {
        if (!quest || typeof quest !== 'object') return null;
        const id = typeof quest.id === 'string' && quest.id.trim() ? quest.id.trim() : null;
        const signature = getSignature(quest);
        return id ? `id:${id}|${signature}` : signature;
    }

    const seen = new Set();
    const deduped = [];
    for (const quest of quests) {
        const key = getDedupKey(quest);
        if (key && seen.has(key)) {
            continue;
        }
        if (key) seen.add(key);
        deduped.push(quest);
    }
    return deduped;
}

/**
 * Validate and fix an array of items
 * @param {Array} items - Array of item objects
 * @param {string} context - Context for error messages
 * @returns {Array} - Array of validated item objects
 */
function validateItemArray(items, context = 'items') {
    if (!Array.isArray(items)) {
        console.warn(`Invalid ${context}: not an array, using empty array`);
        return [];
    }

    const validated = [];
    items.forEach((item, index) => {
        const validatedItem = validateItem(item, `${context}[${index}]`);
        if (validatedItem) {
            validated.push(validatedItem);
        } else {
            console.warn(`Skipping invalid item at ${context}[${index}]`);
        }
    });
    return validated;
}

/**
 * Validate and fix an array of temporary buffs
 * @param {Array} buffs - Array of temporary buff objects
 * @param {string} context - Context for error messages
 * @returns {Array} - Array of validated temporary buff objects
 */
function validateTemporaryBuffArray(buffs, context = 'temporaryBuffs') {
    if (!Array.isArray(buffs)) {
        console.warn(`Invalid ${context}: not an array, using empty array`);
        return [];
    }

    const validated = [];
    buffs.forEach((buff, index) => {
        const validatedBuff = validateTemporaryBuff(buff, `${context}[${index}]`);
        if (validatedBuff) {
            validated.push(validatedBuff);
        } else {
            console.warn(`Skipping invalid temporary buff at ${context}[${index}]`);
        }
    });
    return validated;
}

/**
 * Validate and fix an array of strings (e.g., learned abilities, selected genres)
 * @param {Array} strings - Array of strings
 * @param {string} context - Context for error messages
 * @returns {Array} - Array of validated strings
 */
function validateStringArray(strings, context = 'strings') {
    if (!Array.isArray(strings)) {
        console.warn(`Invalid ${context}: not an array, using empty array`);
        return [];
    }

    return strings.filter(str => typeof str === 'string' && str.trim().length > 0);
}

/**
 * Validate and fix a number value
 * @param {*} value - Value to validate
 * @param {number} defaultValue - Default value if invalid
 * @param {string} context - Context for error messages
 * @returns {number} - Validated number
 */
function validateNumber(value, defaultValue, context = 'number') {
    if (typeof value === 'number' && !isNaN(value)) {
        return value;
    }
    console.warn(`Invalid ${context}: not a number, using default ${defaultValue}`);
    return defaultValue;
}

/**
 * Validate and fix a book object (Schema v5; book types since v20).
 * v20: `type` comes from deriveBookType (a `shelf` book without a libraryBookId is Unsorted),
 * the library fields are null unless the book is `shelf`, type-derived tags are never stored,
 * status is 'reading' or 'completed' ('other' reads as 'reading'), and shelfCategory is gone.
 * @param {*} book - Book object to validate
 * @param {string} context - Context for error messages
 * @returns {Object|null} - Validated book object, or null if unfixable
 */
export function validateBook(book, context = 'book') {
    if (!book || typeof book !== 'object') {
        return null;
    }
    const id = typeof book.id === 'string' && book.id.trim() ? book.id.trim() : null;
    if (!id) return null;
    const links = book.links && typeof book.links === 'object' ? book.links : {};
    const type = deriveBookType(book);
    return {
        id,
        title: typeof book.title === 'string' ? book.title : '',
        author: typeof book.author === 'string' ? book.author : '',
        cover: typeof book.cover === 'string' ? book.cover : (typeof book.coverUrl === 'string' ? book.coverUrl : null),
        pageCount: typeof book.pageCount === 'number' && !isNaN(book.pageCount) ? Math.max(0, Math.floor(book.pageCount)) : (typeof book.pageCountRaw === 'number' && !isNaN(book.pageCountRaw) ? Math.max(0, Math.floor(book.pageCountRaw)) : null),
        status: normalizeBookStatus(book.status),
        dateAdded: typeof book.dateAdded === 'string' ? book.dateAdded : new Date().toISOString(),
        dateCompleted: typeof book.dateCompleted === 'string' ? book.dateCompleted : null,
        links: {
            questIds: Array.isArray(links.questIds) ? links.questIds.filter(x => typeof x === 'string') : (typeof links.tomeQuestId === 'string' ? [links.tomeQuestId] : []),
            curriculumPromptIds: Array.isArray(links.curriculumPromptIds) ? links.curriculumPromptIds.filter(x => typeof x === 'string') : [],
            ...(Array.isArray(links.grandfatheredQuestIds)
                ? { grandfatheredQuestIds: links.grandfatheredQuestIds.filter(x => typeof x === 'string') }
                : {})
        },
        tags: withoutTypeDerivedTags(Array.isArray(book.tags) ? book.tags.filter(t => typeof t === 'string') : []),
        type,
        ...normalizeLibraryFields(type, book)
    };
}

/**
 * Validate and fix the books state object (Schema v5)
 * @param {*} books - books state (id -> book)
 * @returns {Object} - Validated books object
 */
function validateBooks(books) {
    if (!books || typeof books !== 'object' || Array.isArray(books)) {
        return {};
    }
    const validated = {};
    for (const id in books) {
        const book = validateBook(books[id], `books[${id}]`);
        if (book && book.id) {
            validated[book.id] = book;
        }
    }
    return validated;
}

const BOOK_TIDY_STATUSES = ['pending', 'postponed', 'done'];

/**
 * Validate the book tidy state (schema v20).
 * Shape: { status: 'pending'|'postponed'|'done', postponedAt, completedAt, removedBooks: { [bookId]: Book } }
 * removedBooks holds whole v20 records kept for undo.
 * @param {*} raw
 * @returns {Object}
 */
export function validateBookTidy(raw) {
    const fallback = createDefaultBookTidy();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return fallback;
    }
    const removedRaw = raw.removedBooks && typeof raw.removedBooks === 'object' && !Array.isArray(raw.removedBooks)
        ? raw.removedBooks
        : {};
    const removedBooks = {};
    for (const key of Object.keys(removedRaw)) {
        const record = validateBook(removedRaw[key], `bookTidy.removedBooks[${key}]`);
        if (record) removedBooks[record.id] = record;
    }
    return {
        status: BOOK_TIDY_STATUSES.includes(raw.status) ? raw.status : fallback.status,
        postponedAt: typeof raw.postponedAt === 'string' ? raw.postponedAt : null,
        completedAt: typeof raw.completedAt === 'string' ? raw.completedAt : null,
        removedBooks
    };
}

const ROOM_THEMES = ['dark', 'light'];

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isFilledString = (value) => typeof value === 'string' && value.trim() !== '';

/**
 * The picks of each room, whether this version knows the room, its spots and its pieces or not.
 * A room that is there but empty was emptied by the player, so it stays. One that is not an object
 * goes, and counts as never placed.
 * @param {*} raw
 * @returns {Object<string, Object<string, string>>}
 */
function validatePlaced(raw) {
    if (!isRecord(raw)) return {};
    return Object.fromEntries(Object.entries(raw)
        .filter(([roomKey, picks]) => isFilledString(roomKey) && isRecord(picks))
        .map(([roomKey, picks]) => [
            roomKey,
            Object.fromEntries(Object.entries(picks).filter((pick) => pick.every(isFilledString)))
        ]));
}

/** The item on show in each decor group. Groups of a newer version's rooms are kept unchecked. */
function validateInUse(raw) {
    const inUse = isRecord(raw) ? raw : {};
    const isKnown = (group) => DECOR_GROUPS.some(({ id }) => id === group);
    return Object.fromEntries([
        ...DECOR_GROUPS.map(({ id, items }) => [id, items.some((item) => item.id === inUse[id]) ? inUse[id] : ORIGINAL]),
        ...Object.entries(inUse).filter(([group, itemId]) => !isKnown(group) && isFilledString(group) && isFilledString(itemId))
    ]);
}

/**
 * Validate the rooms' state (schema v23; inUse and skinTone since v25, placed since v26).
 * shownRepairs holds the restoration project ids whose repair has been played back, each once.
 * inUse holds the item on show in each decor group. Purchases are not visible here, so an item
 * that is not owned stays, and lookOf (decorRules.js) shows the original instead.
 * placed holds what the player picked for each room's spots; shownPlaces (placeRules.js) shows
 * what of it is available. A room missing from it was never placed.
 * @param {*} raw
 * @returns {{ theme: 'dark'|'light', shownRepairs: string[],
 *   inUse: Object<string, string>, skinTone: string, placed: Object<string, Object<string, string>> }}
 */
export function validateRoomDecor(raw) {
    const fallback = createDefaultRoomDecor();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return fallback;
    }
    return {
        theme: ROOM_THEMES.includes(raw.theme) ? raw.theme : fallback.theme,
        shownRepairs: [...new Set(validateStringArray(raw.shownRepairs, 'roomDecor.shownRepairs'))],
        inUse: validateInUse(raw.inUse),
        skinTone: SKIN_TONES.some(([id]) => id === raw.skinTone) ? raw.skinTone : fallback.skinTone,
        placed: validatePlaced(raw.placed)
    };
}

/**
 * A finished reading sprint (schema v24).
 * @typedef {Object} ReadingSprint
 * @property {string} id
 * @property {string} startedAt - as toISOString() writes it, e.g. '2026-12-27T18:00:00.000Z'
 * @property {number} plannedMinutes - positive integer
 * @property {number} minutes - integer from 1 to plannedMinutes
 * @property {boolean} finished - false when it was ended early
 * @property {number} points - integer >= 0
 * @property {string[]} atmospheres - unique buff ids the player chose
 * @property {string|null} bookId
 * @property {string|null} bookTitle
 */

/** Exactly what Date.prototype.toISOString() writes, and a date that exists. */
export const isIsoTimestamp = (value) => {
    const time = typeof value === 'string' ? Date.parse(value) : NaN;
    return !Number.isNaN(time) && new Date(time).toISOString() === value;
};
const isPositiveInteger = (value) => Number.isInteger(value) && value > 0;
const nonEmptyStringOrNull = (value) => (typeof value === 'string' && value.trim() ? value : null);

/**
 * Validate the finished reading sprints (schema v24). An entry without an id, a real start or
 * whole minutes in range is dropped; so is a second one with the same id. Book and buff ids are
 * kept even when nothing has them any more.
 * @param {*} raw
 * @returns {ReadingSprint[]}
 */
export function validateReadingSprints(raw) {
    if (!Array.isArray(raw)) return [];
    const byId = new Map();
    for (const sprint of raw) {
        if (!sprint || typeof sprint !== 'object') continue;
        const { id, startedAt, plannedMinutes, minutes } = sprint;
        if (nonEmptyStringOrNull(id) === null || byId.has(id)) continue;
        if (!isIsoTimestamp(startedAt)) continue;
        if (!isPositiveInteger(plannedMinutes) || !isPositiveInteger(minutes) || minutes > plannedMinutes) continue;
        byId.set(id, {
            id,
            startedAt,
            plannedMinutes,
            minutes,
            finished: sprint.finished === true,
            points: isPositiveInteger(sprint.points) ? sprint.points : 0,
            atmospheres: Array.isArray(sprint.atmospheres)
                ? [...new Set(sprint.atmospheres.filter((buffId) => nonEmptyStringOrNull(buffId) !== null))]
                : [],
            bookId: nonEmptyStringOrNull(sprint.bookId),
            bookTitle: nonEmptyStringOrNull(sprint.bookTitle)
        });
    }
    return [...byId.values()];
}

/**
 * A decoration bought for the Heart room (schema v25). The record is both the payment and the
 * proof of ownership.
 * @typedef {Object} RoomPurchase
 * @property {string} id - the item's id in decorConfig.js
 * @property {number} price - the points paid then, integer >= 0
 * @property {string|null} boughtAt - as toISOString() writes it
 */

/**
 * Validate the room purchases (schema v25). An entry without an id is dropped; so is a second one
 * with the same id. An id the shop no longer sells is kept: it was paid for.
 * @param {*} raw
 * @returns {RoomPurchase[]}
 */
export function validateRoomPurchases(raw) {
    if (!Array.isArray(raw)) return [];
    const byId = new Map();
    for (const purchase of raw) {
        const id = nonEmptyStringOrNull(purchase?.id);
        if (id === null || byId.has(id)) continue;
        byId.set(id, {
            id,
            price: isPositiveInteger(purchase.price) ? purchase.price : 0,
            boughtAt: isIsoTimestamp(purchase.boughtAt) ? purchase.boughtAt : null
        });
    }
    return [...byId.values()];
}

/**
 * Validate a single external curriculum prompt
 */
function validateCurriculumPrompt(prompt, context = 'prompt') {
    if (!prompt || typeof prompt !== 'object') return null;
    const id = typeof prompt.id === 'string' && prompt.id.trim() ? prompt.id.trim() : null;
    if (!id) return null;
    return {
        id,
        text: typeof prompt.text === 'string' ? prompt.text : '',
        bookId: typeof prompt.bookId === 'string' && prompt.bookId.trim() ? prompt.bookId.trim() : null,
        completedAt: typeof prompt.completedAt === 'string' ? prompt.completedAt : null
    };
}

/**
 * Validate a single external curriculum category (prompts map)
 */
function validateCurriculumCategory(category, context = 'category') {
    if (!category || typeof category !== 'object') return null;
    const id = typeof category.id === 'string' && category.id.trim() ? category.id.trim() : null;
    if (!id) return null;
    const promptsRaw = category.prompts && typeof category.prompts === 'object' ? category.prompts : {};
    const prompts = {};
    for (const pid in promptsRaw) {
        const p = validateCurriculumPrompt(promptsRaw[pid], `${context}.prompts[${pid}]`);
        if (p && p.id) prompts[p.id] = p;
    }
    return {
        id,
        name: typeof category.name === 'string' ? category.name : '',
        prompts
    };
}

/**
 * Validate a single external curriculum (categories map)
 */
function validateCurriculum(curriculum, context = 'curriculum') {
    if (!curriculum || typeof curriculum !== 'object') return null;
    const id = typeof curriculum.id === 'string' && curriculum.id.trim() ? curriculum.id.trim() : null;
    if (!id) return null;

    // Curriculum type: supports multiple UI/behavior modes.
    // Default to 'prompt' (prompt-based list) for existing data.
    const rawType = typeof curriculum.type === 'string' ? curriculum.type : 'prompt';
    let type;
    if (rawType === 'book-club') type = 'book-club';
    else if (rawType === 'bingo') type = 'bingo';
    else type = 'prompt';

    const categoriesRaw = curriculum.categories && typeof curriculum.categories === 'object' ? curriculum.categories : {};
    const categories = {};
    for (const cid in categoriesRaw) {
        const c = validateCurriculumCategory(categoriesRaw[cid], `${context}.categories[${cid}]`);
        if (c && c.id) categories[c.id] = c;
    }
    const validated = {
        id,
        name: typeof curriculum.name === 'string' ? curriculum.name : '',
        type,
        categories
    };

    // Optional bingo board layout: array of prompt ids, persisted order.
    if (type === 'bingo') {
        const boardRaw = Array.isArray(curriculum.boardPromptIds) ? curriculum.boardPromptIds : [];
        validated.boardPromptIds = boardRaw
            .filter(idVal => typeof idVal === 'string' && idVal.trim())
            .map(idVal => idVal.trim());
    }

    return validated;
}

/**
 * Validate and fix the external curriculum state object (Schema v5)
 * Shape: { curriculums: { [curriculumId]: { id, name, categories: { [categoryId]: { id, name, prompts: { [promptId]: { id, text, bookId, completedAt } } } } } }
 * @param {*} externalCurriculum - external curriculum state (stored under key 'exchangeProgram')
 * @returns {Object} - Validated object with curriculums key
 */
function validateExternalCurriculum(externalCurriculum) {
    if (!externalCurriculum || typeof externalCurriculum !== 'object' || Array.isArray(externalCurriculum)) {
        return { curriculums: {} };
    }
    const curriculumsRaw = externalCurriculum.curriculums && typeof externalCurriculum.curriculums === 'object' ? externalCurriculum.curriculums : {};
    const curriculums = {};
    for (const cid in curriculumsRaw) {
        const c = validateCurriculum(curriculumsRaw[cid], `curriculums[${cid}]`);
        if (c && c.id) curriculums[c.id] = c;
    }
    return { curriculums };
}

/**
 * Validate and fix a single series object (The Archive)
 * @param {*} seriesEntry - Series object { id, name, bookIds, releasedCount?, expectedCount?, isCompletedSeries? }
 * @param {string} context - Context for error messages
 * @returns {Object|null} - Validated series object, or null if unfixable
 */
function validateSeriesEntry(seriesEntry, context = 'series') {
    if (!seriesEntry || typeof seriesEntry !== 'object') return null;
    const id = typeof seriesEntry.id === 'string' && seriesEntry.id.trim() ? seriesEntry.id.trim() : null;
    if (!id) return null;
    const name = typeof seriesEntry.name === 'string' ? seriesEntry.name.trim() : '';
    const bookIds = Array.isArray(seriesEntry.bookIds)
        ? seriesEntry.bookIds.filter(x => typeof x === 'string' && x.trim())
        : [];
    const releasedCount = typeof seriesEntry.releasedCount === 'number' && !isNaN(seriesEntry.releasedCount) && seriesEntry.releasedCount >= 0
        ? Math.floor(seriesEntry.releasedCount)
        : 0;
    const expectedCount = typeof seriesEntry.expectedCount === 'number' && !isNaN(seriesEntry.expectedCount) && seriesEntry.expectedCount >= 0
        ? Math.floor(seriesEntry.expectedCount)
        : 0;
    const isCompletedSeries = typeof seriesEntry.isCompletedSeries === 'boolean' ? seriesEntry.isCompletedSeries : false;
    return { id, name, bookIds, releasedCount, expectedCount, isCompletedSeries };
}

/**
 * Validate and fix the series state object (The Archive)
 * @param {*} series - series state (id -> { id, name, bookIds, releasedCount, expectedCount, isCompletedSeries })
 * @returns {Object} - Validated series object
 */
function validateSeriesState(series) {
    if (!series || typeof series !== 'object' || Array.isArray(series)) {
        return {};
    }
    const validated = {};
    for (const id in series) {
        const s = validateSeriesEntry(series[id], `series[${id}]`);
        if (s && s.id) validated[s.id] = s;
    }
    return validated;
}

/**
 * Validate and fix a genre dice selection value
 * @param {*} value - Value to validate
 * @param {string} defaultValue - Default value if invalid
 * @param {string} context - Context for error messages
 * @returns {string} - Validated dice selection ('d4', 'd6', 'd8', 'd10', 'd12', 'd20')
 */
function validateGenreDiceSelection(value, defaultValue = 'd6', context = 'genreDiceSelection') {
    const validDice = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'];
    if (typeof value === 'string' && validDice.includes(value)) {
        return value;
    }
    console.warn(`Invalid ${context}: not a valid dice selection, using default ${defaultValue}`);
    return defaultValue;
}

/**
 * Validate and fix shelf book colors array
 * @param {Array} colors - Array of hex color strings
 * @param {string} context - Context for error messages
 * @returns {Array} - Array of validated hex color strings (max 10)
 */
function validateShelfBookColors(colors, context = 'shelfBookColors') {
    if (!Array.isArray(colors)) {
        console.warn(`Invalid ${context}: not an array, using empty array`);
        return [];
    }

    // Filter to valid hex color strings and limit to 10
    const hexColorRegex = /^#[0-9A-Fa-f]{6}$/;
    return colors
        .filter(color => typeof color === 'string' && hexColorRegex.test(color))
        .slice(0, 10);
}

/**
 * Validate a passive slot object (item or familiar in a passive slot)
 * @param {*} slot - Passive slot object to validate
 * @param {string} context - Context for error messages
 * @returns {Object|null} - Validated slot object, or null if unfixable
 */
function validatePassiveSlot(slot, context = 'passiveSlot') {
    if (!slot || typeof slot !== 'object') {
        console.warn(`Invalid passive slot in ${context}: not an object`);
        return null;
    }

    // A passive slot must have at minimum a slotId
    if (typeof slot.slotId !== 'string' || !slot.slotId.trim()) {
        console.warn(`Invalid passive slot in ${context}: missing or invalid slotId`);
        return null;
    }

    return {
        slotId: slot.slotId.trim(),
        itemName: typeof slot.itemName === 'string' ? slot.itemName.trim() : null,
        unlockedFrom: typeof slot.unlockedFrom === 'string' ? slot.unlockedFrom : null,
        unlockedAt: typeof slot.unlockedAt === 'string' ? slot.unlockedAt : null
    };
}

/**
 * Validate and fix an array of passive slots
 * @param {Array} slots - Array of passive slot objects
 * @param {string} context - Context for error messages
 * @returns {Array} - Array of validated passive slot objects
 */
function validatePassiveSlotArray(slots, context = 'passiveSlots') {
    if (!Array.isArray(slots)) {
        console.warn(`Invalid ${context}: not an array, using empty array`);
        return [];
    }

    const validated = [];
    slots.forEach((slot, index) => {
        const validatedSlot = validatePassiveSlot(slot, `${context}[${index}]`);
        if (validatedSlot) {
            validated.push(validatedSlot);
        } else {
            console.warn(`Skipping invalid passive slot at ${context}[${index}]`);
        }
    });
    return validated;
}

/**
 * Validate a single series expedition progress entry { seriesId, stopId, claimedAt }
 * @param {*} entry - Raw progress entry
 * @param {string} context - Context for error messages
 * @returns {Object|null} - Validated entry or null if invalid
 */
function validateExpeditionProgressEntry(entry, context = 'expeditionProgress') {
    if (!entry || typeof entry !== 'object') return null;
    const seriesId = typeof entry.seriesId === 'string' && entry.seriesId.trim() ? entry.seriesId.trim() : null;
    const stopId = typeof entry.stopId === 'string' && entry.stopId.trim() ? entry.stopId.trim() : null;
    if (!seriesId || !stopId) return null;
    const claimedAt = typeof entry.claimedAt === 'string' ? entry.claimedAt : new Date(0).toISOString();
    return { seriesId, stopId, claimedAt };
}

/**
 * Validate and fix series expedition progress array (Schema v9)
 * @param {*} progress - Array of { seriesId, stopId, claimedAt }
 * @param {string} context - Context for error messages
 * @returns {Array} - Validated array
 */
function validateSeriesExpeditionProgress(progress, context = STORAGE_KEYS.SERIES_EXPEDITION_PROGRESS) {
    if (!Array.isArray(progress)) {
        console.warn(`Invalid ${context}: not an array, using empty array`);
        return [];
    }
    const validated = [];
    progress.forEach((entry, index) => {
        const validatedEntry = validateExpeditionProgressEntry(entry, `${context}[${index}]`);
        if (validatedEntry) {
            validated.push(validatedEntry);
        }
    });
    return validated;
}

/**
 * Validate the Fund balance: a finite integer number of cents, otherwise 0.
 * May be negative (overdraft is allowed after a confirm).
 */
function validateFundBalanceCents(value) {
    if (typeof value === 'number' && Number.isInteger(value)) {
        return value;
    }
    if (value !== undefined) {
        console.warn(`Invalid ${STORAGE_KEYS.FUND_BALANCE_CENTS}: not a finite integer, using 0`);
    }
    return 0;
}

const FUND_LEDGER_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validate the Fund deduction ledger. Drops malformed entries.
 * Entry shape: { id: string, date: 'YYYY-MM-DD', amountCents: positive integer, note: string }
 */
function validateFundLedger(ledger) {
    if (!Array.isArray(ledger)) {
        if (ledger !== undefined) {
            console.warn(`Invalid ${STORAGE_KEYS.FUND_LEDGER}: not an array, using empty array`);
        }
        return [];
    }
    const validated = [];
    ledger.forEach((entry, index) => {
        if (!entry || typeof entry !== 'object') return;
        const id = typeof entry.id === 'string' ? entry.id.trim() : '';
        const date = typeof entry.date === 'string' ? entry.date.trim() : '';
        const amountCents = entry.amountCents;
        if (!id || !FUND_LEDGER_DATE_PATTERN.test(date) || !Number.isInteger(amountCents) || amountCents <= 0) {
            console.warn(`Invalid ${STORAGE_KEYS.FUND_LEDGER}[${index}]: dropping malformed entry`);
            return;
        }
        validated.push({
            id,
            date,
            amountCents,
            note: typeof entry.note === 'string' ? entry.note : ''
        });
    });
    return validated;
}

/**
 * Validate effect cooldown state (Schema v13; cadence since v21).
 * Shape: { [sourceKey: string]: { month: string, year: string, cadence?: 'every-2-months' } | { used: true } }
 * `cadence` is kept only for a multi-month cadence (see effectCooldowns.buildCooldownEntry), so
 * End of Month knows to keep the entry; monthly entries keep their { month, year } shape.
 * A consumed per-use effect has no period, only { used: true }. Anything else is dropped.
 */
function validateEffectCooldownState(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return {};
    }
    const validated = {};
    for (const key of Object.keys(raw)) {
        const sourceKey = typeof key === 'string' && key.trim() ? key.trim() : null;
        if (!sourceKey) continue;
        const entry = raw[key];
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const month = typeof entry.month === 'string' ? entry.month.trim() : '';
        const year = typeof entry.year === 'string' ? entry.year.trim() : '';
        if (!month || !year) {
            if (!month && !year && entry.used === true) validated[sourceKey] = { used: true };
            continue;
        }
        validated[sourceKey] = isMultiMonthCooldown(entry.cadence)
            ? { month, year, cadence: normalizeCooldown(entry.cadence) }
            : { month, year };
    }
    return validated;
}

function validateQuestDrawHelperSettings(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { autoApplyOnDraw: false };
    }
    return { autoApplyOnDraw: raw.autoApplyOnDraw === true };
}

/**
 * Validate and fix character form data
 * @param {*} formData - Form data object
 * @returns {Object} - Validated form data object
 */
function validateFormData(formData) {
    if (!formData || typeof formData !== 'object') {
        return {};
    }

    const validated = {};
    // Form data is mostly strings, so we just ensure it's an object
    // Individual fields will be validated when used
    for (const key in formData) {
        if (typeof formData[key] === 'string' || typeof formData[key] === 'number') {
            validated[key] = formData[key];
        }
    }
    return validated;
}

/**
 * Validate entire character state
 * @param {Object} state - Character state object
 * @returns {Object} - Validated character state object
 */
export function validateCharacterState(state) {
    if (!state || typeof state !== 'object') {
        console.warn('Invalid character state: not an object, using empty state');
        return createEmptyCharacterState();
    }

    const validated = createEmptyCharacterState();

    // Validate each state key
    validated[STORAGE_KEYS.ACTIVE_ASSIGNMENTS] = validateQuestArray(
        state[STORAGE_KEYS.ACTIVE_ASSIGNMENTS],
        STORAGE_KEYS.ACTIVE_ASSIGNMENTS
    );
    validated[STORAGE_KEYS.COMPLETED_QUESTS] = validateQuestArray(
        state[STORAGE_KEYS.COMPLETED_QUESTS],
        STORAGE_KEYS.COMPLETED_QUESTS
    );
    validated[STORAGE_KEYS.COMPLETED_QUESTS] = dedupeCompletedQuests(validated[STORAGE_KEYS.COMPLETED_QUESTS]);
    validated[STORAGE_KEYS.DISCARDED_QUESTS] = validateQuestArray(
        state[STORAGE_KEYS.DISCARDED_QUESTS],
        STORAGE_KEYS.DISCARDED_QUESTS
    );
    validated[STORAGE_KEYS.EQUIPPED_ITEMS] = validateItemArray(
        state[STORAGE_KEYS.EQUIPPED_ITEMS],
        STORAGE_KEYS.EQUIPPED_ITEMS
    );
    validated[STORAGE_KEYS.INVENTORY_ITEMS] = validateItemArray(
        state[STORAGE_KEYS.INVENTORY_ITEMS],
        STORAGE_KEYS.INVENTORY_ITEMS
    );
    validated[STORAGE_KEYS.LEARNED_ABILITIES] = validateStringArray(
        state[STORAGE_KEYS.LEARNED_ABILITIES],
        STORAGE_KEYS.LEARNED_ABILITIES
    );
    validated[STORAGE_KEYS.ATMOSPHERIC_BUFFS] = validateAtmosphericBuffs(
        state[STORAGE_KEYS.ATMOSPHERIC_BUFFS]
    );
    validated[STORAGE_KEYS.TEMPORARY_BUFFS] = validateTemporaryBuffArray(
        state[STORAGE_KEYS.TEMPORARY_BUFFS],
        STORAGE_KEYS.TEMPORARY_BUFFS
    );
    validated[STORAGE_KEYS.BUFF_MONTH_COUNTER] = validateNumber(
        state[STORAGE_KEYS.BUFF_MONTH_COUNTER],
        0,
        STORAGE_KEYS.BUFF_MONTH_COUNTER
    );
    validated[STORAGE_KEYS.SELECTED_GENRES] = validateStringArray(
        state[STORAGE_KEYS.SELECTED_GENRES],
        STORAGE_KEYS.SELECTED_GENRES
    );
    validated[STORAGE_KEYS.GENRE_DICE_SELECTION] = validateGenreDiceSelection(
        state[STORAGE_KEYS.GENRE_DICE_SELECTION],
        'd6',
        STORAGE_KEYS.GENRE_DICE_SELECTION
    );
    validated[STORAGE_KEYS.SHELF_BOOK_COLORS] = validateShelfBookColors(
        state[STORAGE_KEYS.SHELF_BOOK_COLORS],
        STORAGE_KEYS.SHELF_BOOK_COLORS
    );

    // Library Restoration Expansion validation
    validated[STORAGE_KEYS.DUSTY_BLUEPRINTS] = validateNumber(
        state[STORAGE_KEYS.DUSTY_BLUEPRINTS],
        0,
        STORAGE_KEYS.DUSTY_BLUEPRINTS
    );
    validated[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = validateStringArray(
        state[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS],
        STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS
    );
    validated[STORAGE_KEYS.COMPLETED_WINGS] = validateStringArray(
        state[STORAGE_KEYS.COMPLETED_WINGS],
        STORAGE_KEYS.COMPLETED_WINGS
    );
    validated[STORAGE_KEYS.PASSIVE_ITEM_SLOTS] = validatePassiveSlotArray(
        state[STORAGE_KEYS.PASSIVE_ITEM_SLOTS],
        STORAGE_KEYS.PASSIVE_ITEM_SLOTS
    );
    validated[STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS] = validatePassiveSlotArray(
        state[STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS],
        STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS
    );
    validated[STORAGE_KEYS.CLAIMED_ROOM_REWARDS] = validateStringArray(
        state[STORAGE_KEYS.CLAIMED_ROOM_REWARDS],
        STORAGE_KEYS.CLAIMED_ROOM_REWARDS
    );
    validated[STORAGE_KEYS.DUNGEON_COMPLETION_DRAWS_REDEEMED] = validateNumber(
        state[STORAGE_KEYS.DUNGEON_COMPLETION_DRAWS_REDEEMED],
        0,
        STORAGE_KEYS.DUNGEON_COMPLETION_DRAWS_REDEEMED
    );
    validated[STORAGE_KEYS.BOOKS] = validateBooks(state[STORAGE_KEYS.BOOKS]);
    validated[STORAGE_KEYS.EXTERNAL_CURRICULUM] = validateExternalCurriculum(state[STORAGE_KEYS.EXTERNAL_CURRICULUM]);
    validated[STORAGE_KEYS.SERIES] = validateSeriesState(state[STORAGE_KEYS.SERIES]);
    validated[STORAGE_KEYS.CLAIMED_SERIES_REWARDS] = validateStringArray(
        state[STORAGE_KEYS.CLAIMED_SERIES_REWARDS],
        STORAGE_KEYS.CLAIMED_SERIES_REWARDS
    );
    validated[STORAGE_KEYS.SERIES_EXPEDITION_PROGRESS] = validateSeriesExpeditionProgress(
        state[STORAGE_KEYS.SERIES_EXPEDITION_PROGRESS],
        STORAGE_KEYS.SERIES_EXPEDITION_PROGRESS
    );
    validated[STORAGE_KEYS.CLAIMED_COUNTRIES] = validateStringArray(
        state[STORAGE_KEYS.CLAIMED_COUNTRIES],
        STORAGE_KEYS.CLAIMED_COUNTRIES
    );
    validated[STORAGE_KEYS.FUND_BALANCE_CENTS] = validateFundBalanceCents(state[STORAGE_KEYS.FUND_BALANCE_CENTS]);
    validated[STORAGE_KEYS.FUND_LEDGER] = validateFundLedger(state[STORAGE_KEYS.FUND_LEDGER]);
    validated[STORAGE_KEYS.QUEST_DRAW_HELPER_STATE] = validateHelperState(state[STORAGE_KEYS.QUEST_DRAW_HELPER_STATE]);
    validated[STORAGE_KEYS.QUEST_DRAW_HELPER_SETTINGS] = validateQuestDrawHelperSettings(
        state[STORAGE_KEYS.QUEST_DRAW_HELPER_SETTINGS]
    );
    validated[STORAGE_KEYS.EFFECT_COOLDOWNS] = validateEffectCooldownState(state[STORAGE_KEYS.EFFECT_COOLDOWNS]);
    validated[STORAGE_KEYS.BOOK_TIDY] = validateBookTidy(state[STORAGE_KEYS.BOOK_TIDY]);
    validated[STORAGE_KEYS.ROOM_DECOR] = validateRoomDecor(state[STORAGE_KEYS.ROOM_DECOR]);
    validated[STORAGE_KEYS.READING_SPRINTS] = validateReadingSprints(state[STORAGE_KEYS.READING_SPRINTS]);
    validated[STORAGE_KEYS.ROOM_PURCHASES] = validateRoomPurchases(state[STORAGE_KEYS.ROOM_PURCHASES]);

    return validated;
}

/**
 * Validate form data
 * @param {*} formData - Form data object
 * @returns {Object} - Validated form data object
 */
export function validateFormDataSafe(formData) {
    return validateFormData(formData);
}