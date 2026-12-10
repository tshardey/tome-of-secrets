/**
 * Quest bonus cards: which bonuses a quest can carry, and how its `buffs` list is built from them.
 * Pure (no DOM). Shared by the quest drawers' bonus card grid (ui.js renderBonusCards) and the
 * Finished sheet's bonus chips.
 *
 * Card states (classifyBonusCardState):
 * - 'subjective': no tag or page condition, so the player decides (a "Your Choice" card / chip)
 * - 'auto-applied': its tag or page condition matches the book, so it always rides along
 * - 'unmatched': it has conditions the book doesn't meet
 */
import { keeperBackgrounds, allItems } from '../character-sheet/data.js';
import { STORAGE_KEYS } from '../character-sheet/storageKeys.js';
import { hydrateItem } from './InventoryService.js';
import { shouldExcludeFromQuestBonuses } from './AtmosphericBuffService.js';
import { extractItemTagGroups } from '../character-sheet/renderComponents.js';

/** Active temporary buffs that never show as quest bonus cards (utility-only, or paid elsewhere). */
export const TEMP_BUFFS_EXCLUDED_FROM_QUEST_BONUSES = new Set([
    "The Librarian's Hoard",
    "Unwavering Resolve",
    "The Archivist's Favor",
    // Pays its +$3 once, when marked used (BuffController), so it is not also a quest bonus card.
    "Disjointed Perception"
]);

const BACKGROUND_CARDS = {
    archivist: { name: 'Archivist Bonus', description: '+$2 (Non-Fiction/Historical Fiction)' },
    prophet: { name: 'Prophet Bonus', description: '+$3 (Spiritual/Mythological/Celestial)' },
    cartographer: { name: 'Cartographer Bonus', description: '+$3 (each Dungeon Crawl drafted)' }
};

/**
 * Extract the first pageCount condition from an item's effects.
 * @param {Object} item - item or background data object with effects array
 * @returns {{ min?: number, max?: number } | null}
 */
export function extractPageCountCondition(item) {
    if (!item || !Array.isArray(item.effects)) return null;
    for (const effect of item.effects) {
        const pc = effect?.condition?.pageCount;
        if (pc && (typeof pc.min === 'number' || typeof pc.max === 'number')) {
            return pc;
        }
    }
    return null;
}

/**
 * Classify a bonus card as 'auto-applied', 'unmatched', or 'subjective'.
 * @param {Object} bonus - bonus object with type, itemData, or backgroundData
 * @param {string[]|null} bookTags - array of tag IDs from the linked book, or null if no book
 * @param {number|null} bookPageCount - page count of the linked book, or null if unknown
 * @returns {'auto-applied'|'unmatched'|'subjective'}
 */
export function classifyBonusCardState(bonus, bookTags, bookPageCount = null) {
    if (bookTags == null) return 'unmatched';

    const effectSource = bonus.type === 'background' ? bonus.backgroundData : bonus.itemData;
    const tagGroups = extractItemTagGroups(effectSource);
    const pageCountCondition = extractPageCountCondition(effectSource);

    // No conditions at all → subjective (always applies, user's choice)
    if (tagGroups.length === 0 && !pageCountCondition) return 'subjective';

    // Check if any tagMatch condition is satisfied
    if (tagGroups.length > 0) {
        const tagMatched = tagGroups.some(group =>
            group.every(tag => bookTags.includes(tag))
        );
        if (tagMatched) return 'auto-applied';
    }

    // Check if pageCount condition is satisfied
    if (pageCountCondition) {
        if (bookPageCount == null) return 'subjective'; // can't determine without page count
        let pageMatched = true;
        if (typeof pageCountCondition.min === 'number' && bookPageCount < pageCountCondition.min) pageMatched = false;
        if (typeof pageCountCondition.max === 'number' && bookPageCount > pageCountCondition.max) pageMatched = false;
        if (pageMatched) return 'auto-applied';
    }

    return 'unmatched';
}

/**
 * Every bonus card a quest can carry right now, in display order: the keeper background's card,
 * active temporary buffs, equipped items, then passive item and familiar slots.
 * @param {Object} state - character state
 * @param {{ background?: string }} [options] - the keeper background (form field)
 * @returns {Array<{ value: string, name: string, label: string, description: string, type: string,
 *   typeLabel: string, itemData: Object|null, backgroundData?: Object }>}
 */
export function listQuestBonusCards(state, { background = '' } = {}) {
    const cards = [];
    const s = state || {};

    const backgroundCard = background && Object.prototype.hasOwnProperty.call(BACKGROUND_CARDS, background)
        ? BACKGROUND_CARDS[background]
        : null;
    if (backgroundCard) {
        cards.push({
            value: `[Background] ${backgroundCard.name}`,
            name: backgroundCard.name,
            label: backgroundCard.name,
            description: backgroundCard.description,
            type: 'background',
            typeLabel: 'Background Bonus',
            itemData: null,
            backgroundData: keeperBackgrounds[background]
        });
    }

    // Active temporary buffs (minus utility-only buffs that don't affect quest rewards)
    const tempBuffs = Array.isArray(s[STORAGE_KEYS.TEMPORARY_BUFFS]) ? s[STORAGE_KEYS.TEMPORARY_BUFFS] : [];
    tempBuffs.filter(buff => buff && buff.status === 'active').forEach((buff) => {
        if (TEMP_BUFFS_EXCLUDED_FROM_QUEST_BONUSES.has(buff.name)) return;
        cards.push({
            value: `[Buff] ${buff.name}`,
            name: buff.name,
            label: buff.name,
            description: buff.description || 'Temporary buff',
            type: 'buff',
            typeLabel: 'Temporary Buff',
            itemData: null
        });
    });

    // Equipped items (minus excluded ones)
    const equipped = Array.isArray(s[STORAGE_KEYS.EQUIPPED_ITEMS]) ? s[STORAGE_KEYS.EQUIPPED_ITEMS] : [];
    equipped.forEach((item) => {
        const itemData = allItems[item?.name];
        if (!itemData || shouldExcludeFromQuestBonuses(itemData)) return;
        cards.push({
            value: `[Item] ${item.name}`,
            name: item.name,
            label: item.name,
            // Same catalog-hydrated text the Inventory shows; the saved copy of `bonus`
            // can be stale (e.g. still Ink Drops from before the dollar economy).
            description: hydrateItem(item).bonus || 'Equipped item',
            type: 'item',
            typeLabel: 'Equipped Item',
            itemData
        });
    });

    // Passive item and familiar slots (minus excluded ones)
    const passiveSlots = [
        [STORAGE_KEYS.PASSIVE_ITEM_SLOTS, 'Passive Item'],
        [STORAGE_KEYS.PASSIVE_FAMILIAR_SLOTS, 'Passive Familiar']
    ];
    for (const [key, typeLabel] of passiveSlots) {
        const slots = Array.isArray(s[key]) ? s[key] : [];
        slots.filter(slot => slot && slot.itemName).forEach((slot) => {
            const itemData = allItems[slot.itemName];
            if (!itemData || !itemData.passiveBonus || shouldExcludeFromQuestBonuses(itemData)) return;
            cards.push({
                value: `[Item] ${slot.itemName}`,
                name: slot.itemName,
                label: slot.itemName,
                description: itemData.passiveBonus,
                type: 'item',
                typeLabel,
                itemData
            });
        });
    }

    return cards;
}

// The same card value twice (an item both equipped and in a passive slot) is one bonus.
function unique(values) {
    return [...new Set(values)];
}

/**
 * A quest's `buffs` from its cards: every auto-applied card first, then the selected
 * player's-choice cards, in card order. Unmatched cards are never kept.
 * With `bookTags` undefined (no book to classify against, the add-quest form) every selected
 * card is kept, in card order.
 * @param {Array<Object>} cards - listQuestBonusCards()
 * @param {string[]} selectedValues - the player's selected card values
 * @param {string[]|null|undefined} bookTags - effective tags of the quest's book
 * @param {number|null} [pageCount]
 * @returns {string[]}
 */
export function buildQuestBuffs(cards, selectedValues, bookTags, pageCount = null) {
    const list = Array.isArray(cards) ? cards : [];
    const selected = new Set(Array.isArray(selectedValues) ? selectedValues : []);
    if (bookTags === undefined) {
        return unique(list.filter(card => selected.has(card.value)).map(card => card.value));
    }
    const states = list.map(card => classifyBonusCardState(card, bookTags, pageCount));
    return unique([
        ...list.filter((card, i) => states[i] === 'auto-applied').map(card => card.value),
        ...list.filter((card, i) => states[i] === 'subjective' && selected.has(card.value)).map(card => card.value)
    ]);
}
