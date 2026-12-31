/**
 * Reusable Rendering Components
 * 
 * Extracted rendering functions for common UI elements.
 * All user-generated content is sanitized automatically.
 */

import { escapeHtml, decodeHtmlEntities } from '../utils/sanitize.js';
import { createElement } from '../utils/domHelpers.js';
import * as data from './data.js';
import { characterState } from './state.js';
import { STORAGE_KEYS } from './storageKeys.js';
import { questBookName } from '../utils/questLinkRules.js';
import { formatReceiptTooltip, hasReceiptModifiers } from '../services/QuestService.js';
import { calculateBlueprintReward } from '../services/QuestRewardService.js';
import { createQuestRowViewModel } from '../viewModels/questViewModel.js';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { questProjectPayText } from '../restoration/restorationRewards.js';
import { getEncounterImageFilename } from '../utils/encounterImageMap.js';
import { getDungeonRoomCardImage } from '../utils/dungeonRoomCardImage.js';
import {
    getGenreQuestCardImage,
    getSideQuestCardImage,
    getExtraCreditCardbackImage,
    getRestorationProjectCardFaceImage
} from '../utils/questCardImage.js';
import { toCdnImageUrlIfConfigured, toLocalOrCdnUrl } from '../utils/imageCdn.js';

/**
 * Extract name from a quest prompt (e.g., "The Archivist's Riddle: Read..." -> "The Archivist's Riddle")
 * @param {string} prompt - Quest prompt
 * @returns {string|null} Extracted name or null
 */
function extractNameFromPrompt(prompt) {
    if (!prompt || typeof prompt !== 'string') return null;
    const colonIndex = prompt.indexOf(':');
    if (colonIndex > 0) {
        return prompt.substring(0, colonIndex).trim();
    }
    return null;
}

/**
 * Find room data by searching all rooms for a prompt match (for legacy quests without roomNumber)
 * @param {string} prompt - Quest prompt
 * @returns {{roomData: Object|null, roomNumber: string|null, encounterName: string|null}}
 */
function findRoomByPrompt(prompt) {
    if (!prompt || !data.dungeonRooms) return { roomData: null, roomNumber: null, encounterName: null };
    
    const extractedName = extractNameFromPrompt(prompt);
    
    for (const roomNumber in data.dungeonRooms) {
        const room = data.dungeonRooms[roomNumber];
        
        // Check if prompt matches room challenge or room name
        if (room.challenge === prompt || (extractedName && room.name === extractedName)) {
            return { roomData: room, roomNumber, encounterName: null };
        }
        
        // Check encounters
        if (room.encounters) {
            for (const encounterName in room.encounters) {
                const encounter = room.encounters[encounterName];
                if (encounter.befriend === prompt || encounter.defeat === prompt || 
                    (extractedName && encounterName === extractedName)) {
                    return { roomData: room, roomNumber, encounterName };
                }
            }
        }
    }
    
    return { roomData: null, roomNumber: null, encounterName: null };
}

/**
 * Pure rendering function for quest row - accepts view model
 * @param {Object} viewModel - Quest row view model from createQuestRowViewModel
 * @returns {HTMLTableRowElement} The rendered row element
 */
function renderQuestRowPure(viewModel) {
    const { quest, index, listType } = viewModel;
    const row = document.createElement('tr');
    
    // Build cells using view model data (already formatted and sanitized)
    const cells = [
        escapeHtml(viewModel.month),
        escapeHtml(viewModel.year),
        escapeHtml(viewModel.type),
        escapeHtml(viewModel.prompt),
        escapeHtml(viewModel.book),
        viewModel.xp, // Already formatted with indicator
        viewModel.dollars, // Already formatted with indicator
        viewModel.blueprints, // Already formatted with indicator
        escapeHtml(viewModel.items),
        escapeHtml(viewModel.buffs),
        escapeHtml(viewModel.notes)
    ];
    
    cells.forEach(cellContent => {
        const cell = document.createElement('td');
        cell.innerHTML = cellContent;
        row.appendChild(cell);
    });
    
    // Add action cell
    const actionCell = document.createElement('td');
    actionCell.className = 'action-cell';
    
    if (viewModel.showComplete) {
        actionCell.appendChild(createCompleteAction(quest, index));
    }
    if (viewModel.showDiscard) {
        actionCell.appendChild(createActionButton('Discard', 'discard-quest-btn', index));
    }
    if (viewModel.showDelete) {
        actionCell.appendChild(createActionButton('Delete', 'delete-btn', index, { 'data-list': listType === 'active' ? 'active' : listType }));
    }
    if (viewModel.showEdit) {
        actionCell.appendChild(createActionButton('Edit', 'edit-quest-btn', index, { 'data-list': viewModel.listName }));
    }
    
    row.appendChild(actionCell);
    
    return row;
}

/**
 * Renders a quest row for tables - maintains backward compatibility
 * Accepts either a view model or (quest, index, listType) for legacy calls
 * @param {Object|Object} questOrViewModel - Quest object or view model
 * @param {number} [index] - Quest index (for legacy calls)
 * @param {string} [listType] - Type of list ('active', 'completed', 'discarded') (for legacy calls)
 * @returns {HTMLTableRowElement} The rendered row element
 */
export function renderQuestRow(questOrViewModel, index, listType = 'active') {
    // Check if first param is a view model (has quest property) or a quest object
    if (questOrViewModel && typeof questOrViewModel === 'object' && questOrViewModel.quest !== undefined) {
        // It's a view model, use it directly
        return renderQuestRowPure(questOrViewModel);
    } else {
        // Legacy call - create view model
        const quest = questOrViewModel;
        const bgSelect = document.getElementById('keeperBackground');
        const schoolSelect = document.getElementById('wizardSchool');
        const background = bgSelect ? bgSelect.value : '';
        const wizardSchool = schoolSelect ? schoolSelect.value : '';
        
        const viewModel = createQuestRowViewModel(quest, index, listType, background, wizardSchool);
        return renderQuestRowPure(viewModel);
    }
}

/**
 * Extract deduplicated tagMatch groups from an item's effects.
 * Returns array of groups, where each group is an array of tag IDs.
 * E.g. [['romance'], ['fantasy', 'fae']] means "romance" OR "fantasy AND fae".
 */
export function extractItemTagGroups(item) {
    if (!item || !Array.isArray(item.effects)) return [];
    const seen = new Set();
    const groups = [];
    for (const effect of item.effects) {
        const tagMatch = effect?.condition?.tagMatch;
        if (!Array.isArray(tagMatch)) continue;
        for (const group of tagMatch) {
            if (!Array.isArray(group) || group.length === 0) continue;
            const key = group.slice().sort().join('\0');
            if (seen.has(key)) continue;
            seen.add(key);
            groups.push(group);
        }
    }
    return groups;
}

/**
 * Render tag badges for an item's tagMatch groups.
 * @param {Array<Array<string>>} groups - from extractItemTagGroups
 * @param {Array<{id: string, label: string}>} bookTags - tag definitions
 * @returns {HTMLElement|null} - container element, or null if no groups
 */
export function renderItemTagBadges(groups, bookTags) {
    if (!groups || groups.length === 0) return null;

    const tagLookup = {};
    if (Array.isArray(bookTags)) {
        for (const tag of bookTags) {
            tagLookup[tag.id] = tag.label;
        }
    }

    const hasAndGroup = groups.some(g => g.length > 1);

    const container = createElement('div', { class: 'item-tag-section' });
    const label = createElement('span', { class: 'item-tag-label' });
    label.textContent = 'Responds to:';
    container.appendChild(label);

    const badgeRow = createElement('div', { class: 'item-tag-row' });

    for (let gi = 0; gi < groups.length; gi++) {
        const group = groups[gi];

        // "or" connector between groups (only when AND groups exist)
        if (gi > 0 && hasAndGroup) {
            const orConn = createElement('span', { class: 'item-tag-connector item-tag-or' });
            orConn.textContent = 'or';
            badgeRow.appendChild(orConn);
        }

        for (let ti = 0; ti < group.length; ti++) {
            // "+" connector within AND group
            if (ti > 0) {
                const plusConn = createElement('span', { class: 'item-tag-connector item-tag-plus' });
                plusConn.textContent = '+';
                badgeRow.appendChild(plusConn);
            }

            const badge = createElement('span', { class: 'item-tag-badge' });
            badge.textContent = tagLookup[group[ti]] || group[ti];
            badgeRow.appendChild(badge);
        }
    }

    container.appendChild(badgeRow);
    return container;
}

/**
 * Renders an item card
 * @param {Object} item - Item object
 * @param {number} index - Item index
 * @param {Object} options - Options for rendering
 * @param {boolean} options.showEquip - Show equip button
 * @param {boolean} options.showUnequip - Show unequip button (item is equipped)
 * @param {boolean} options.showDelete - Show delete button
 * @param {boolean} options.isInPassiveSlot - Whether item is in a passive slot
 * @param {boolean} options.showDisplay - Show "Display" button for passive item slots
 * @param {boolean} options.showAdopt - Show "Adopt" button for passive familiar slots
 * @returns {HTMLElement} The rendered item card element
 */
export function renderItemCard(item, index, options = {}) {
    const { 
        showEquip = false, 
        showUnequip = false, 
        showDelete = false, 
        isInPassiveSlot = false,
        showDisplay = false,
        showAdopt = false
    } = options;
    
    // Quest type items cannot be equipped or put in passive slots
    const canEquip = showEquip && item.type !== 'Quest';
    const canDisplay = showDisplay && item.type !== 'Quest' && (item.type === 'Wearable' || item.type === 'Non-Wearable');
    const canAdopt = showAdopt && item.type === 'Familiar';
    
    // Determine bonus display logic:
    // - In passive slot: show only passive bonus
    // - Equipped: show only active bonus
    // - In inventory (neither): show both active and passive bonuses
    const isEquipped = showUnequip;
    const showActiveBonus = !isInPassiveSlot; // Show active bonus unless in passive slot
    const showPassiveBonus = !isEquipped && !isInPassiveSlot && item.passiveBonus; // Show passive bonus only when in inventory (not equipped, not in passive slot)
    const showOnlyPassiveBonus = isInPassiveSlot && item.passiveBonus; // Show only passive bonus when in passive slot
    
    const card = createElement('div', { class: 'item-card' });
    if (isInPassiveSlot) {
        card.classList.add('item-in-passive-slot');
    }
    
    // Item image
    if (item.img) {
        const img = createElement('img', { 
            src: toCdnImageUrlIfConfigured(item.img),
            loading: 'lazy',
            decoding: 'async',
            alt: item.name || ''
        });
        card.appendChild(img);
    }
    
    // Item info
    const info = createElement('div', { class: 'item-info' });
    
    const name = createElement('h4');
    name.textContent = item.name || '';
    if (isInPassiveSlot) {
        const passiveBadge = createElement('span', { 
            class: 'passive-slot-badge',
            style: 'background: rgba(184, 159, 98, 0.2); color: #b89f62; padding: 2px 6px; border-radius: 3px; font-size: 0.8em; margin-left: 8px;'
        });
        passiveBadge.textContent = '🌟 Passive';
        name.appendChild(passiveBadge);
    }
    info.appendChild(name);
    
    if (item.type) {
        const type = createElement('p');
        type.innerHTML = `<strong>Type:</strong> ${escapeHtml(item.type)}`;
        info.appendChild(type);
    }
    
    // Show bonuses based on item state
    if (showOnlyPassiveBonus) {
        // In passive slot: show only passive bonus
        const passiveBonus = createElement('p');
        passiveBonus.textContent = item.passiveBonus;
        info.appendChild(passiveBonus);
    } else {
        // Not in passive slot: show active bonus if available
        if (showActiveBonus && item.bonus) {
            const bonus = createElement('p');
            bonus.textContent = item.bonus;
            info.appendChild(bonus);
        }
        
        // In inventory: also show passive bonus
        if (showPassiveBonus) {
            const passiveBonus = createElement('p');
            passiveBonus.style.fontStyle = 'italic';
            passiveBonus.style.color = '#8a7a61';
            passiveBonus.style.fontSize = '0.9em';
            passiveBonus.textContent = `Passive: ${item.passiveBonus}`;
            info.appendChild(passiveBonus);
        }
    }
    
    // Tag badges from tagMatch conditions
    const tagGroups = extractItemTagGroups(item);
    const tagBadgesEl = renderItemTagBadges(tagGroups, data.bookTags);
    if (tagBadgesEl) {
        info.appendChild(tagBadgesEl);
    }

    // Action buttons
    if (canEquip) {
        info.appendChild(createActionButton('Equip', 'equip-btn', index));
    }
    if (showUnequip) {
        info.appendChild(createActionButton('Unequip', 'unequip-btn', index));
    }
    if (canDisplay) {
        info.appendChild(createActionButton('Display', 'display-item-btn', index));
    }
    if (canAdopt) {
        info.appendChild(createActionButton('Adopt', 'adopt-familiar-btn', index));
    }
    if (showDelete) {
        info.appendChild(createActionButton('Delete', 'delete-item-btn', index));
    }
    
    card.appendChild(info);
    return card;
}

/**
 * Renders an empty slot card
 * @param {string} slotType - Type of slot ('Wearable', 'Non-Wearable', 'Familiar')
 * @returns {HTMLElement} The rendered empty slot element
 */
export function renderEmptySlot(slotType) {
    const card = createElement('div', { class: 'item-card empty-slot' });
    const text = createElement('p');
    text.textContent = `Empty ${slotType} Slot`;
    card.appendChild(text);
    return card;
}

/**
 * Renders a temporary buff row
 * @param {Object} buff - Temporary buff object
 * @param {number} index - Buff index
 * @returns {HTMLTableRowElement} The rendered row element
 */
export function renderTemporaryBuffRow(buff, index) {
    const row = document.createElement('tr');
    
    let durationText = '';
    if (buff.duration === 'one-time') {
        durationText = 'One-Time Use';
    } else if (buff.duration === 'until-end-month') {
        durationText = 'Until End of Month';
    } else if (buff.duration === 'two-months') {
        const monthsLeft = buff.monthsRemaining || 2;
        durationText = `${monthsLeft} Month${monthsLeft !== 1 ? 's' : ''} Remaining`;
    }
    
    const statusText = buff.status === 'used' ? 'Used' : 'Active';
    const statusClass = buff.status === 'used' ? 'style="color: #999;"' : '';
    
    // label: the stacked-card label on the phone (table.stack-on-phone), matching the <th>s.
    const cells = [
        { content: buff.name || '', attrs: statusClass, label: 'Buff Name' },
        { content: buff.description || '', attrs: statusClass, label: 'Effect' },
        { content: durationText, attrs: statusClass, label: 'Duration' },
        { content: statusText, attrs: statusClass, label: 'Status' }
    ];

    cells.forEach(({ content, attrs, label }) => {
        const cell = document.createElement('td');
        cell.dataset.label = label;
        if (attrs && attrs.includes('color: #999;')) {
            cell.style.color = '#999';
        }
        cell.textContent = content;
        row.appendChild(cell);
    });
    
    // Action cell
    const actionCell = document.createElement('td');
    actionCell.className = 'action-cell';
    
    if (buff.status === 'active' && buff.duration === 'one-time') {
        // "Choose one" buffs (The Archivist's Favor) get one mark-used button per option,
        // so BuffController pays only the chosen option's reward.
        const choices = data.getTemporaryBuffChoices(buff.name);
        if (choices.length > 0) {
            choices.forEach((choice) => {
                actionCell.appendChild(createActionButton(choice.label, 'mark-buff-used-btn', index, { 'data-choice-id': choice.id }));
            });
        } else {
            actionCell.appendChild(createActionButton('Mark as Used', 'mark-buff-used-btn', index));
        }
    }
    if (buff.status === 'active') {
        actionCell.appendChild(createActionButton('Remove', 'remove-buff-btn', index));
    }
    if (buff.status === 'used') {
        actionCell.appendChild(createActionButton('Delete', 'remove-buff-btn', index));
    }
    
    row.appendChild(actionCell);
    return row;
}

/**
 * Renders an ability card
 * @param {string} abilityName - Name of the ability
 * @param {Object} ability - Ability data object
 * @param {number} index - Ability index
 * @returns {HTMLElement} The rendered ability card element
 */
export function renderAbilityCard(abilityName, ability, index) {
    const card = createElement('div', { class: 'rpg-ability-card' });
    
    // Add badge if school exists
    if (ability.school) {
        const badge = createElement('span', { class: 'rpg-ability-badge' });
        badge.textContent = ability.school;
        card.appendChild(badge);
    }
    
    // Ability name/title
    const name = createElement('h4', { class: 'rpg-ability-title' });
    name.textContent = abilityName;
    card.appendChild(name);
    
    // Ability description/benefit
    if (ability.benefit) {
        const benefit = createElement('p', { class: 'rpg-ability-description' });
        benefit.textContent = ability.benefit;
        card.appendChild(benefit);
    }
    
    // Cost information (if applicable)
    if (ability.cost !== undefined) {
        const cost = createElement('p', { class: 'rpg-ability-cost' });
        cost.style.cssText = 'margin-top: 8px; font-size: 0.85em; color: #8a7a61; font-style: italic;';
        cost.innerHTML = `<strong>Cost:</strong> ${ability.cost} SMP`;
        card.appendChild(cost);
    }
    
    // Delete button
    const deleteBtn = createActionButton('Forget', 'delete-ability-btn', index);
    card.appendChild(deleteBtn);
    
    return card;
}

/**
 * Determines if a dungeon encounter was befriended or defeated
 * @param {Object} quest - Quest object
 * @returns {string|null} - 'befriend', 'defeat', or null if not an encounter
 */
export function getEncounterAction(quest) {
    if (quest.type !== '♠ Dungeon Crawl') {
        return null;
    }
    
    // Prefer explicit isBefriend when this is an encounter quest (card flow and manual form set this)
    if (quest.isEncounter === true && typeof quest.isBefriend === 'boolean') {
        return quest.isBefriend ? 'befriend' : 'defeat';
    }
    
    // Ensure prompt is a string for fallback matching
    if (!quest.prompt || typeof quest.prompt !== 'string') {
        return null;
    }
    
    // Primary check: use room/encounter fields to match prompt
    if (quest.isEncounter && quest.roomNumber && quest.encounterName) {
        const roomData = data.dungeonRooms?.[quest.roomNumber];
        if (roomData && roomData.encounters) {
            const encounter = roomData.encounters[quest.encounterName];
            if (encounter) {
                if (encounter.befriend && quest.prompt === encounter.befriend) {
                    return 'befriend';
                }
                if (encounter.defeat && quest.prompt === encounter.defeat) {
                    return 'defeat';
                }
            }
        }
    }
    
    // Fallback: search all rooms and encounters for prompt match (for old quests)
    if (data.dungeonRooms) {
        for (const roomNumber in data.dungeonRooms) {
            const room = data.dungeonRooms[roomNumber];
            if (!room.encounters) continue;
            
            for (const encounterName in room.encounters) {
                const encounter = room.encounters[encounterName];
                
                // Check for exact prompt match
                if (encounter.befriend && quest.prompt === encounter.befriend) {
                    return 'befriend';
                }
                if (encounter.defeat && quest.prompt === encounter.defeat) {
                    return 'defeat';
                }
                
                // Also check for prompts with name prefix (e.g., "Zombies: Read a book...")
                if (encounter.befriend && quest.prompt.includes(encounterName) && quest.prompt.includes(encounter.befriend)) {
                    return 'befriend';
                }
                if (encounter.defeat && quest.prompt.includes(encounterName) && quest.prompt.includes(encounter.defeat)) {
                    return 'defeat';
                }
            }
        }
    }
    
    return null;
}

/**
 * Renders a quest card (responsive card-based layout)
 * @param {Object} quest - Quest object
 * @param {number} index - Quest index
 * @param {string} listType - Type of list ('active', 'completed', 'discarded')
 * @param {{ previewReceipt?: Object|null }} [options] - previewReceipt: an active quest's reward
 *   preview (finishPreview.previewActiveQuestReceipts), shown as the reward tooltip
 * @returns {HTMLElement} The rendered card element
 */
export function renderQuestCard(quest, index, listType = 'active', { previewReceipt = null } = {}) {
    const card = createElement('div', { class: 'quest-card' });
    let rewards = quest.rewards ? { ...quest.rewards } : {};
    // Quest types whose blueprints are paid at completion from the catalog (genre quests,
    // extra credit) don't always carry them in stored rewards: extra credit is stored with
    // RewardCalculator's dollars-only base, and legacy saves predate add-time blueprints.
    // Preview the same amount completion will pay, for active quests only. Completed quests
    // already hold what was paid (applyBlueprintRewardToQuest folds the base in), and
    // discarded quests never pay, so both show the blueprints they recorded.
    if (listType === 'active' && !(Number(rewards.blueprints) > 0)) {
        const catalogBlueprints = calculateBlueprintReward(quest);
        if (catalogBlueprints > 0) rewards = { ...rewards, blueprints: catalogBlueprints };
    }
    // A project started from the Library is stored without the flat dollar base that every other
    // quest type stores and that completion pays (RewardCalculator.getBaseRewards). Filled in for
    // discarded projects too: other discarded quests show the base because they recorded it.
    if (quest.type === '🔨 Restoration Project' && listType !== 'completed' && !(rewards.dollars > 0)) {
        rewards.dollars = GAME_CONFIG.rewards.questBase.dollars;
    }
    
    // Format buffs to remove prefixes for display
    const buffs = quest.buffs && quest.buffs.length > 0 
        ? quest.buffs.map(b => {
            const decoded = decodeHtmlEntities(b.replace(/^\[(Buff|Item|Background)\] /, ''));
            return escapeHtml(decoded);
        }).join(', ') 
        : null;
    
    // Receipt for the tooltip: the caller's preview for active quests, the stored one for completed
    let receipt = null;
    if (listType === 'active') {
        receipt = previewReceipt;
    } else if (listType === 'completed' && quest.receipt) {
        // Use stored receipt for completed quests
        receipt = quest.receipt;
    }
    
    // Format receipt as tooltip text
    const tooltipText = receipt ? formatReceiptTooltip(receipt, listType) : null;
    
    // Add indicator if quest will receive buffs (for active) or was modified (for completed)
    let rewardIndicator = '';
    if (listType === 'active' && (quest.buffs?.length > 0 || hasReceiptModifiers(receipt))) {
        const tooltip = tooltipText || 'Will receive buffs';
        rewardIndicator = ` <span class="reward-indicator" style="cursor: help;" title="${escapeHtml(tooltip)}">*</span>`;
    } else if (listType === 'completed' && (rewards.modifiedBy && rewards.modifiedBy.length > 0 || receipt)) {
        const tooltip = tooltipText || (rewards.modifiedBy ? `Modified by: ${rewards.modifiedBy.map(m => escapeHtml(decodeHtmlEntities(m))).join(', ')}` : 'Modified');
        rewardIndicator = ` <span class="reward-indicator" style="cursor: help;" title="${escapeHtml(tooltip)}">✓</span>`;
    }
    
    // For Extra Credit, don't show prompt
    // Decode HTML entities first (in case data was previously encoded)
    const rawPrompt = quest.type === '⭐ Extra Credit' ? null : (quest.prompt || '');
    const promptDisplay = rawPrompt ? decodeHtmlEntities(rawPrompt) : null;
    
    // Get encounter action (befriend/defeat) for dungeon encounters
    const encounterAction = getEncounterAction(quest);
    
    // Get wing name and color for restoration quests
    let wingName = null;
    let wingAccentColor = null;
    if (quest.type === '🔨 Restoration Project' && quest.restorationData?.wingId) {
        const wingId = quest.restorationData.wingId;
        const wing = data.wings?.[wingId];
        if (wing) {
            wingName = quest.restorationData.wingName || wing.name;
            wingAccentColor = wing.colorPalette?.accent;
        }
    }
    
    // Card header
    const header = createElement('div', { class: 'quest-card-header' });
    
    // Quest type and date
    const meta = createElement('div', { class: 'quest-card-meta' });
    const typeBadge = createElement('span', { class: 'quest-type-badge' });
    typeBadge.textContent = decodeHtmlEntities(quest.type || '');
    meta.appendChild(typeBadge);
    
    const date = createElement('span', { class: 'quest-date' });
    date.textContent = `${decodeHtmlEntities(quest.month || '')} ${decodeHtmlEntities(quest.year || '')}`;
    meta.appendChild(date);
    
    // Add date tracking info (Schema v3) - show dates if available
    if (quest.dateAdded || quest.dateCompleted) {
        const dateInfo = createElement('div', { class: 'quest-date-info', style: 'font-size: 0.75em; color: #8a7a61; margin-top: 4px;' });
        const dateParts = [];
        if (quest.dateAdded) {
            const addedDate = new Date(quest.dateAdded);
            if (!isNaN(addedDate.getTime())) {
                dateParts.push(`Added: ${addedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`);
            }
        }
        if (quest.dateCompleted) {
            const completedDate = new Date(quest.dateCompleted);
            if (!isNaN(completedDate.getTime())) {
                dateParts.push(`Completed: ${completedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`);
            }
        }
        if (dateParts.length > 0) {
            dateInfo.textContent = dateParts.join(' • ');
            meta.appendChild(dateInfo);
        }
    }
    
    // Encounter action badge
    if (encounterAction) {
        const actionBadge = createElement('span', { 
            class: `encounter-action-badge ${encounterAction}` 
        });
        actionBadge.textContent = encounterAction === 'befriend' ? '🤝 Befriended' : '⚔️ Defeated';
        meta.appendChild(actionBadge);
    }
    
    // Wing badge for restoration quests
    if (wingName) {
        const wingBadge = createElement('span', { 
            class: 'restoration-wing-badge' 
        });
        // textContent automatically handles escaping, but we need to decode HTML entities first if present
        // Since wingName comes from restorationData which might have encoded entities, decode it
        wingBadge.textContent = decodeHtmlEntities(wingName);
        // Apply the wing's accent color if available
        if (wingAccentColor) {
            wingBadge.style.backgroundColor = `${wingAccentColor}30`; // Add transparency (hex 30 = ~19% opacity)
            wingBadge.style.borderColor = `${wingAccentColor}66`; // Add transparency (hex 66 = ~40% opacity)
            wingBadge.style.color = wingAccentColor;
        }
        meta.appendChild(wingBadge);
    }
    
    header.appendChild(meta);
    card.appendChild(header);
    
    // Book info section
    if (quest.book) {
        const bookSection = createElement('div', { class: 'quest-card-book' });
        const bookTitle = createElement('h3', { class: 'quest-book-title' });
        // Decode HTML entities first (in case data was previously encoded), then escape for safety
        const decodedBook = decodeHtmlEntities(quest.book);
        bookTitle.textContent = decodedBook;
        bookSection.appendChild(bookTitle);
        
        // Always show author section, even if empty (for consistent layout)
        const bookAuthor = createElement('p', { class: 'quest-book-author' });
        if (quest.bookAuthor) {
            const decodedAuthor = decodeHtmlEntities(quest.bookAuthor);
            bookAuthor.textContent = decodedAuthor;
        } else {
            bookAuthor.textContent = '';
        }
        bookSection.appendChild(bookAuthor);
        
        card.appendChild(bookSection);
    }
    
    // Prompt section
    if (promptDisplay) {
        const promptSection = createElement('div', { class: 'quest-card-prompt' });
        promptSection.textContent = promptDisplay;
        card.appendChild(promptSection);
    }

    // Quest card image (for dungeon, genre, and side quests)
    let cardImage = null;
    let cardImageAlt = null;
    
    if (quest.type === '♠ Dungeon Crawl') {
        // Try to get room data - primary from roomNumber, fallback to prompt matching
        let roomData = quest.roomNumber ? data.dungeonRooms?.[quest.roomNumber] : null;
        let encounterName = quest.encounterName;
        let isEncounter = quest.isEncounter;
        
        // Fallback for legacy quests without roomNumber
        if (!roomData && quest.prompt) {
            const found = findRoomByPrompt(quest.prompt);
            roomData = found.roomData;
            if (found.encounterName) {
                encounterName = found.encounterName;
                isEncounter = true;
            }
        }
        
        if (roomData) {
            if (isEncounter && encounterName) {
                // Encounter quest - use encounter image
                const filename = getEncounterImageFilename(encounterName);
                cardImage = toCdnImageUrlIfConfigured(`assets/images/encounters/${filename}`);
                cardImageAlt = encounterName || 'Encounter';
            } else {
                // Room challenge quest - use room card image
                cardImage = getDungeonRoomCardImage(roomData);
                cardImageAlt = roomData.name || 'Room';
            }
        }
    } else if (quest.type === '♥ Organize the Stacks') {
        // Genre quest - extract genre name from prompt (format: "Genre: description")
        if (quest.prompt) {
            const colonIndex = quest.prompt.indexOf(':');
            if (colonIndex > 0) {
                const genreName = quest.prompt.substring(0, colonIndex).trim();
                cardImage = getGenreQuestCardImage(genreName);
                cardImageAlt = genreName || 'Genre Quest';
            }
        }
    } else if (quest.type === '♣ Side Quest') {
        // Side quest - extract quest name from prompt (format: "Name: prompt")
        if (quest.prompt) {
            const colonIndex = quest.prompt.indexOf(':');
            if (colonIndex > 0) {
                const questName = quest.prompt.substring(0, colonIndex).trim();
                cardImage = getSideQuestCardImage(questName);
                cardImageAlt = questName || 'Side Quest';
            }
        }
    } else if (quest.type === '⭐ Extra Credit') {
        // Extra Credit: show card back (no distinct front)
        cardImage = getExtraCreditCardbackImage();
        cardImageAlt = 'Extra Credit';
    } else if (quest.type === '🔨 Restoration Project' && quest.restorationData?.projectId) {
        // Restoration: show project poster (card face)
        cardImage = getRestorationProjectCardFaceImage(quest.restorationData.projectId);
        cardImageAlt = quest.restorationData.projectName || 'Restoration Project';
    }
    
    // Render card image if available
    if (cardImage) {
        const imageSection = createElement('div', { class: 'quest-card-image-section' });
        const img = createElement('img', {
            src: cardImage,
            loading: 'lazy',
            decoding: 'async',
            alt: cardImageAlt || 'Quest card',
            class: 'quest-card-dungeon-image'
        });
        imageSection.appendChild(img);
        card.appendChild(imageSection);
    }
    
    // Rewards section
    const rewardsSection = createElement('div', { class: 'quest-card-rewards' });
    const rewardsTitle = createElement('h4', { class: 'quest-rewards-title' });
    rewardsTitle.textContent = 'Rewards';
    rewardsSection.appendChild(rewardsTitle);
    
    const rewardsGrid = createElement('div', { class: 'quest-rewards-grid' });
    
    if (rewards.xp > 0) {
        const xpReward = createElement('div', { class: 'reward-item xp-reward' });
        xpReward.innerHTML = `<span class="reward-label">XP</span><span class="reward-value">+${rewards.xp}${rewardIndicator}</span>`;
        rewardsGrid.appendChild(xpReward);
    }
    
    // Legacy inkDrops/paperScraps on old completed quests are intentionally not shown.
    if (rewards.dollars > 0) {
        const dollarReward = createElement('div', { class: 'reward-item dollars-reward' });
        dollarReward.innerHTML = `<span class="reward-label">💰</span><span class="reward-value">+$${rewards.dollars}${rewardIndicator}</span>`;
        rewardsGrid.appendChild(dollarReward);
    }
    
    if (rewards.blueprints > 0) {
        const bpReward = createElement('div', { class: 'reward-item blueprints-reward' });
        bpReward.innerHTML = `<span class="reward-label">📜</span><span class="reward-value">+${rewards.blueprints}${rewardIndicator}</span>`;
        rewardsGrid.appendChild(bpReward);
    }
    
    if (rewards.items && rewards.items.length > 0) {
        // Render each item separately with its image if available
        rewards.items.forEach(itemName => {
            const itemData = data.allItems?.[itemName];
            const itemImg = itemData?.img;
            
            const itemReward = createElement('div', { class: 'reward-item item-reward' });
            
            if (itemImg) {
                const itemImage = createElement('img', {
                    class: 'reward-item-image',
                    src: toCdnImageUrlIfConfigured(itemImg),
                    loading: 'lazy',
                    decoding: 'async',
                    alt: itemName,
                    title: itemName
                });
                itemReward.appendChild(itemImage);
            }
            
            const itemNameSpan = createElement('span', { class: 'reward-item-name' });
            itemNameSpan.textContent = itemName;
            itemReward.appendChild(itemNameSpan);
            
            rewardsGrid.appendChild(itemReward);
        });
    }

    // Restoration Projects: what the project itself gives, beside what its quest pays
    if (quest.type === '🔨 Restoration Project') {
        const projectPay = questProjectPayText(quest);
        if (projectPay) {
            const payReward = createElement('div', { class: 'reward-item project-pay' });
            payReward.innerHTML = `<span class="reward-label">Project</span><span class="reward-value">${escapeHtml(projectPay)}</span>`;
            rewardsGrid.appendChild(payReward);
        }
        const rewardType = quest.restorationData?.rewardType;
        if (rewardType === 'passiveItemSlot' || rewardType === 'passiveFamiliarSlot') {
            const slotReward = createElement('div', { class: 'reward-item slot-reward' });
            const label = createElement('span', { class: 'reward-label' });
            // Empty box emoji stands in for a “slot” icon and matches the inline reward style
            label.textContent = '⬜';
            slotReward.appendChild(label);

            const value = createElement('span', { class: 'reward-value' });
            value.textContent = rewardType === 'passiveItemSlot' ? 'Display Slot' : 'Adoption Slot';
            slotReward.appendChild(value);

            rewardsGrid.appendChild(slotReward);
        }
    }
    
    if (rewardsGrid.children.length === 0) {
        const noRewards = createElement('div', { class: 'reward-item no-rewards' });
        noRewards.textContent = 'No rewards';
        rewardsGrid.appendChild(noRewards);
    }
    
    rewardsSection.appendChild(rewardsGrid);
    card.appendChild(rewardsSection);
    
    // Buffs/Items section
    if (buffs) {
        const buffsSection = createElement('div', { class: 'quest-card-buffs' });
        buffsSection.innerHTML = `<strong>Buffs/Items:</strong> ${buffs}`;
        card.appendChild(buffsSection);
    }
    
    // Notes section (with scrollable wrapper so long notes have a scrollbar)
    if (quest.notes) {
        const notesSection = createElement('div', { class: 'quest-card-notes' });
        // Decode HTML entities first, then escape for safety
        const decodedNotes = decodeHtmlEntities(quest.notes);
        // Use scrollable wrapper for all quests so notes have a scrollbar when long
        const notesContent = createElement('div', { class: 'quest-card-notes-scrollable' });
        notesContent.innerHTML = `<strong>Notes:</strong> ${escapeHtml(decodedNotes)}`;
        notesSection.appendChild(notesContent);
        card.appendChild(notesSection);
    }
    
    // Action buttons
    const actions = createElement('div', { class: 'quest-card-actions' });
    
    // Determine list name for edit button
    const listName = listType === 'active' ? 'activeAssignments' : 
                     listType === 'completed' ? 'completedQuests' : 
                     'discardedQuests';
    
    if (listType === 'active') {
        actions.appendChild(createCompleteAction(quest, index));
        actions.appendChild(createActionButton('Discard', 'discard-quest-btn', index));
    }
    
    if (listType === 'discarded') {
        actions.appendChild(createActionButton('Restore', 'restore-quest-btn', index));
    }
    
    actions.appendChild(createActionButton('Delete', 'delete-btn', index, { 'data-list': listType === 'active' ? 'active' : listType }));
    actions.appendChild(createActionButton('Edit', 'edit-quest-btn', index, { 'data-list': listName }));
    
    card.appendChild(actions);
    
    return card;
}

/**
 * Creates an action button element
 * @param {string} text - Button text
 * @param {string} className - CSS class name
 * @param {number} index - Data index attribute
 * @param {Object} extraAttrs - Extra attributes to set (will be set as data attributes or regular attributes)
 * @returns {HTMLButtonElement} The button element
 */
/**
 * Renders a single helper tile (e.g. Quest tab monthly draw / dice helpers).
 * @param {Object} helper - { sourceId, sourceType, slotMode?, name, effect, cadence, img? }
 * @param {Object} helperState - Map of sourceId -> { used: boolean, cooldownCyclesRemaining?: number }
 * @param {{ markUsedButtonClass?: string, undoButtonClass?: string }} [options]
 * @returns {HTMLDivElement}
 */
export function renderHelperTile(helper, helperState = {}, options = {}) {
    const markUsedClass = options.markUsedButtonClass || 'mark-helper-used-btn';
    const undoClass = options.undoButtonClass || 'undo-helper-used-btn';

    const tile = createElement('div', { class: 'helper-tile' });
    tile.setAttribute('role', 'listitem');

    if (helper.img && typeof helper.img === 'string' && helper.img.trim()) {
        const media = createElement('div', { class: 'helper-tile__media' });
        const imgEl = createElement('img', {
            class: 'helper-tile__image',
            alt: helper.name ? String(helper.name) : 'Resource'
        });
        const baseurl = typeof window !== 'undefined' ? (window.__BASEURL || '') : '';
        imgEl.src = toLocalOrCdnUrl(helper.img.trim(), baseurl);
        media.appendChild(imgEl);
        tile.appendChild(media);
    }

    const entry = helperState[helper.sourceId] || {};
    const used = !!entry.used;
    const cooldown = entry.cooldownCyclesRemaining != null ? entry.cooldownCyclesRemaining : 0;

    const sourceLabel = formatHelperSourceLabel(helper);
    const cadenceLabel = formatCadenceLabel(helper.cadence);
    const statusText = getHelperStatusText(helper.cadence, used, cooldown);
    const canMarkUsed = helper.cadence !== 'always' && !used &&
        (helper.cadence === 'one-time' || helper.cadence === 'monthly' || (helper.cadence === 'every-2-months' && cooldown === 0));
    const canUndo = used && helper.cadence !== 'one-time';

    const title = createElement('h4', { class: 'helper-tile__title' });
    title.textContent = (helper.name || '') + (sourceLabel ? ` (${sourceLabel})` : '');
    tile.appendChild(title);

    const cadenceBadge = createElement('span', { class: 'helper-tile__cadence' });
    cadenceBadge.textContent = cadenceLabel;
    tile.appendChild(cadenceBadge);

    const effect = createElement('p', { class: 'helper-tile__effect' });
    effect.textContent = helper.effect || '';
    tile.appendChild(effect);

    const status = createElement('p', { class: 'helper-tile__status' });
    status.textContent = statusText;
    tile.appendChild(status);

    const actions = createElement('div', { class: 'helper-tile__actions' });
    if (canMarkUsed) {
        actions.appendChild(createHelperActionButton('Mark used', markUsedClass, helper.sourceId, helper.cadence));
    }
    if (canUndo) {
        actions.appendChild(createHelperActionButton('Undo', undoClass, helper.sourceId));
    }
    tile.appendChild(actions);

    return tile;
}

/**
 * Empty state for Quest tab monthly draw / dice helpers.
 * @returns {HTMLDivElement}
 */
export function renderQuestDrawHelpersEmptyRow() {
    const empty = document.createElement('div');
    empty.className = 'helper-tile-empty';
    empty.setAttribute('role', 'status');
    empty.textContent = 'No monthly draw or dice helpers detected. Level bonuses, school (e.g. Divination), equipped or passively displayed items and familiars, abilities, and some buffs appear here when they affect the quest pool or rolls. Items sitting only in inventory are not listed.';
    return empty;
}

function formatHelperSourceLabel(helper) {
    const { sourceType, slotMode } = helper;
    if (sourceType === 'item' && slotMode) {
        const labels = { equipped: 'equipped', inventory: 'inventory', passiveItem: 'passive', passiveFamiliar: 'passive' };
        return labels[slotMode] || sourceType;
    }
    const labels = {
        item: 'item',
        tempBuff: 'buff',
        ability: 'ability',
        school: 'school',
        seriesExpedition: 'expedition',
        permanentBonus: 'level bonus'
    };
    return labels[sourceType] || '';
}

function formatCadenceLabel(cadence) {
    if (cadence === 'monthly') return 'Monthly';
    if (cadence === 'every-2-months') return 'Every 2 months';
    if (cadence === 'always') return 'Always applies';
    return 'One-time';
}

function getHelperStatusText(cadence, used, cooldownCyclesRemaining) {
    if (cadence === 'always') return 'Always applies when relevant';
    if (used) return 'Used';
    if (cadence === 'every-2-months' && cooldownCyclesRemaining > 0) {
        return `Available in ${cooldownCyclesRemaining} cycle${cooldownCyclesRemaining !== 1 ? 's' : ''}`;
    }
    return 'Available';
}

function createCell(text) {
    const cell = document.createElement('td');
    cell.textContent = text;
    return cell;
}

function createHelperActionButton(text, className, sourceId, cadence) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.dataset.sourceId = sourceId;
    if (cadence) button.dataset.cadence = cadence;
    button.textContent = text;
    return button;
}

/**
 * An active quest's completion button. A quest with a book (and an id) gets "Finished", which
 * opens the Finished sheet (ui/finishedSheet.js); a quest without a book keeps "Complete", which
 * shows the link-a-book refusal (QuestController.handleCompleteQuest).
 * @param {Object} quest
 * @param {number} index
 * @returns {HTMLButtonElement}
 */
function createCompleteAction(quest, index) {
    // The same rule completion, Today and ＋ use (questBookName): a resolvable book title
    const hasBook = Boolean(questBookName(quest, (id) => characterState[STORAGE_KEYS.BOOKS]?.[id] ?? null));
    if (hasBook && quest.id != null && String(quest.id)) {
        return createActionButton('Finished', 'finish-quest-btn', index, { 'data-quest-id': String(quest.id) });
    }
    return createActionButton('Complete', 'complete-quest-btn', index);
}

function createActionButton(text, className, index, extraAttrs = {}) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.dataset.index = String(index);
    button.textContent = text;
    
    // Set extra attributes
    Object.entries(extraAttrs).forEach(([key, value]) => {
        if (key.startsWith('data-')) {
            // Convert data-list to dataset.list
            const dataKey = key.replace('data-', '').replace(/-([a-z])/g, (g) => g[1].toUpperCase());
            button.dataset[dataKey] = String(value);
        } else if (value !== null && value !== undefined) {
            button.setAttribute(key, String(value));
        }
    });
    
    return button;
}
