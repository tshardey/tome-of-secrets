#!/usr/bin/env node
/**
 * Data Validation Script
 * 
 * Validates game data JSON files for:
 * - Unique IDs within categories
 * - ID format (kebab-case)
 * - Cross-references (items, rooms, wings)
 * - Required fields
 * - Type validation
 * - Duplicate display names
 * - Dollar-economy catalog bans (no MULTIPLY, no Ink/Paper, no retired wording; see catalogBans.js)
 * - Each library room's references, boxes and rules, and the pieces drawn for them (see validateRoom.js)
 * - The library map's rooms, hallways and outlines (see validateLibraryMap.js)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { findCatalogBanViolations } from './catalogBans.js';
import { validateDisplayPieces, validateProjectRooms, validateRoom } from './validateRoom.js';
import { validateLibraryMap } from './validateLibraryMap.js';
import { DECOR_GROUPS } from '../assets/js/config/decorConfig.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, '..', 'assets', 'data');

// Color codes for terminal output
const RESET = '\x1b[0m';
const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const BLUE = '\x1b[34m';

const results = {
    errors: [],
    warnings: [],
    validated: []
};

/**
 * Check if string is kebab-case (lowercase, hyphens, numbers)
 */
function isKebabCase(str) {
    return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(str);
}

/**
 * Load JSON file
 */
function loadJSON(filename) {
    const filepath = path.join(DATA_DIR, filename);
    try {
        const content = fs.readFileSync(filepath, 'utf8');
        return JSON.parse(content);
    } catch (error) {
        results.errors.push(`Failed to load ${filename}: ${error.message}`);
        return null;
    }
}

/**
 * Validate items
 */
/**
 * Mirror of slugifyId() in assets/js/utils/slug.js.
 * rewardsRenderer and linkifyItems both derive Rewards-page anchors from the item NAME,
 * so an id that disagrees with the slug means every rewards.html#<id> link is dead.
 */
function slugifyName(name) {
    return String(name || '')
        .toLowerCase()
        .replace(/['\u2019]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

function validateItems(items) {
    const ids = new Set();
    const names = new Map(); // name -> [ids with that name]
    const results = [];

    for (const [key, item] of Object.entries(items)) {
        // Required fields
        if (!item.id) {
            results.push({ type: 'error', message: `Item "${key}" missing id field` });
        } else {
            // ID format
            if (!isKebabCase(item.id)) {
                results.push({ type: 'error', message: `Item "${key}" has invalid ID format: "${item.id}" (must be kebab-case)` });
            }
            
            // Unique IDs
            if (ids.has(item.id)) {
                results.push({ type: 'error', message: `Duplicate item ID: "${item.id}"` });
            }
            ids.add(item.id);
        }

        if (!item.name) {
            results.push({ type: 'error', message: `Item "${key}" missing name field` });
        } else {
            // Anchors are derived from the name, never the id; a mismatch breaks every link.
            const expectedId = slugifyName(item.name);
            if (item.id && item.id !== expectedId) {
                results.push({
                    type: 'error',
                    message: `Item "${key}" has id "${item.id}" but its name slugifies to "${expectedId}" — rewards.html anchors are built from the name, so links to "#${item.id}" will not resolve`
                });
            }
            // Track names for duplicate check
            if (!names.has(item.name)) {
                names.set(item.name, []);
            }
            names.get(item.name).push(item.id || key);
        }

        // Type validation
        if (item.rewardModifier && typeof item.rewardModifier !== 'object') {
            results.push({ type: 'error', message: `Item "${key}" has invalid rewardModifier (must be object)` });
        }

        // Image path check
        if (item.img && typeof item.img !== 'string') {
            results.push({ type: 'error', message: `Item "${key}" has invalid img field (must be string)` });
        }
    }

    // Check for duplicate names
    for (const [name, idsWithName] of names.entries()) {
        if (idsWithName.length > 1) {
            results.push({ 
                type: 'warning', 
                message: `Duplicate item name "${name}" found in items: ${idsWithName.join(', ')}` 
            });
        }
    }

    return results;
}

/**
 * Validate genre quests
 */
function validateGenreQuests(quests) {
    const ids = new Set();
    const results = [];

    for (const [key, quest] of Object.entries(quests)) {
        if (!quest.id) {
            results.push({ type: 'error', message: `Genre quest "${key}" missing id field` });
        } else {
            if (!isKebabCase(quest.id)) {
                results.push({ type: 'error', message: `Genre quest "${key}" has invalid ID format: "${quest.id}"` });
            }
            if (ids.has(quest.id)) {
                results.push({ type: 'error', message: `Duplicate genre quest ID: "${quest.id}"` });
            }
            ids.add(quest.id);
        }

        // Validate rewards structure
        if (quest.rewards) {
            if (typeof quest.rewards.xp !== 'number') {
                results.push({ type: 'error', message: `Genre quest "${key}" has invalid xp (must be number)` });
            }
            if (quest.rewards.items && !Array.isArray(quest.rewards.items)) {
                results.push({ type: 'error', message: `Genre quest "${key}" has invalid items array` });
            }
        }
    }

    return results;
}

/**
 * Validate side quests
 */
function validateSideQuests(quests, itemsById, temporaryBuffs, temporaryBuffsFromRewards) {
    const ids = new Set();
    const results = [];

    // Build lookup for temporary buffs by name
    const allTemporaryBuffs = new Set();
    if (temporaryBuffs) {
        Object.values(temporaryBuffs).forEach(buff => {
            if (buff.name) allTemporaryBuffs.add(buff.name);
            // Also add by key for backward compatibility
            Object.keys(temporaryBuffs).forEach(key => allTemporaryBuffs.add(key));
        });
    }
    if (temporaryBuffsFromRewards) {
        Object.values(temporaryBuffsFromRewards).forEach(buff => {
            if (buff.name) allTemporaryBuffs.add(buff.name);
            // Also add by key for backward compatibility
            Object.keys(temporaryBuffsFromRewards).forEach(key => allTemporaryBuffs.add(key));
        });
    }

    for (const [key, quest] of Object.entries(quests)) {
        if (!quest.id) {
            results.push({ type: 'error', message: `Side quest "${key}" missing id field` });
        } else {
            if (!isKebabCase(quest.id)) {
                results.push({ type: 'error', message: `Side quest "${key}" has invalid ID format: "${quest.id}"` });
            }
            if (ids.has(quest.id)) {
                results.push({ type: 'error', message: `Duplicate side quest ID: "${quest.id}"` });
            }
            ids.add(quest.id);
        }

        // Validate item references in rewards
        if (quest.rewards && quest.rewards.items) {
            for (const itemName of quest.rewards.items) {
                if (typeof itemName !== 'string') {
                    results.push({ type: 'error', message: `Side quest "${key}" has invalid item name in rewards` });
                } else {
                    // Check if item exists by name or ID (backward compatibility)
                    const itemExists = itemsById.has(itemName) || 
                                     Array.from(itemsById.values()).some(item => item.name === itemName || item.id === itemName);
                    // Also check if it's a temporary buff (which is valid)
                    const isTemporaryBuff = allTemporaryBuffs.has(itemName);
                    if (!itemExists && !isTemporaryBuff) {
                        results.push({ 
                            type: 'warning', 
                            message: `Side quest "${key}" references "${itemName}" in rewards, but neither item nor temporary buff found` 
                        });
                    }
                }
            }
        }

        // Branch shape (optional, but if present it must be complete and consistent)
        if (quest.branches !== undefined) {
            if (!Array.isArray(quest.branches) || quest.branches.length === 0) {
                results.push({ type: 'error', message: `Side quest "${key}" has a branches field that is not a non-empty array` });
            } else {
                if (quest.branchType !== 'choice' && quest.branchType !== 'roll') {
                    results.push({ type: 'error', message: `Side quest "${key}" has branches but branchType is "${quest.branchType}" (expected "choice" or "roll")` });
                }
                if (quest.branchType === 'roll' && !quest.rollInstruction) {
                    results.push({ type: 'error', message: `Side quest "${key}" is a roll quest with no rollInstruction` });
                }

                const branchKeys = new Set();
                for (const branch of quest.branches) {
                    if (!branch || typeof branch !== 'object') {
                        results.push({ type: 'error', message: `Side quest "${key}" has a malformed branch entry` });
                        continue;
                    }
                    if (!branch.key) {
                        results.push({ type: 'error', message: `Side quest "${key}" has a branch with no key` });
                    } else if (branchKeys.has(branch.key)) {
                        results.push({ type: 'error', message: `Side quest "${key}" has duplicate branch key "${branch.key}"` });
                    } else {
                        branchKeys.add(branch.key);
                    }
                    for (const field of ['name', 'prompt', 'reward']) {
                        if (typeof branch[field] !== 'string' || !branch[field].trim()) {
                            results.push({ type: 'error', message: `Side quest "${key}" branch "${branch.key}" is missing ${field}` });
                        }
                    }
                    if (!branch.rewards || typeof branch.rewards !== 'object') {
                        results.push({ type: 'error', message: `Side quest "${key}" branch "${branch.key}" is missing a rewards object` });
                        continue;
                    }
                    for (const itemName of branch.rewards.items ?? []) {
                        const itemExists = itemsById.has(itemName) ||
                            Array.from(itemsById.values()).some(item => item.name === itemName || item.id === itemName);
                        if (!itemExists && !allTemporaryBuffs.has(itemName)) {
                            results.push({
                                type: 'warning',
                                message: `Side quest "${key}" branch "${branch.key}" references "${itemName}", but neither item nor temporary buff found`
                            });
                        }
                    }
                }

                // The flat fields must mirror the first branch so branch-unaware renderers work.
                const first = quest.branches[0];
                if (first && quest.prompt !== first.prompt) {
                    results.push({ type: 'warning', message: `Side quest "${key}" flat prompt does not mirror branch "${first.key}"` });
                }
            }
        }
    }

    return results;
}

/**
 * Validate dungeon rooms
 */
function validateDungeonRooms(rooms, wingsById) {
    const ids = new Set();
    const results = [];

    for (const [key, room] of Object.entries(rooms)) {
        if (!room.id) {
            results.push({ type: 'error', message: `Dungeon room "${key}" missing id field` });
        } else {
            if (!isKebabCase(room.id)) {
                results.push({ type: 'error', message: `Dungeon room "${key}" has invalid ID format: "${room.id}"` });
            }
            if (ids.has(room.id)) {
                results.push({ type: 'error', message: `Duplicate dungeon room ID: "${room.id}"` });
            }
            ids.add(room.id);
        }

        // Validate wingId reference
        if (room.wingId) {
            if (!wingsById.has(room.wingId)) {
                results.push({ 
                    type: 'error', 
                    message: `Dungeon room "${key}" references invalid wingId: "${room.wingId}"` 
                });
            }
        }

        // Validate encounters
        if (room.encounters) {
            for (const [encounterName, encounter] of Object.entries(room.encounters)) {
                if (encounter.befriend && typeof encounter.befriend !== 'string') {
                    results.push({ type: 'error', message: `Room "${key}" encounter "${encounterName}" has invalid befriend` });
                }
                if (encounter.defeat && typeof encounter.defeat !== 'string') {
                    results.push({ type: 'error', message: `Room "${key}" encounter "${encounterName}" has invalid defeat` });
                }
                // A text the encounter had before; quests drawn with it still count (utils/encounterPrompts.js)
                for (const [formerKey, action] of [['formerDefeat', 'defeat'], ['formerBefriend', 'befriend']]) {
                    const former = encounter[formerKey];
                    if (former !== undefined && (typeof former !== 'string' || !former || former === encounter[action])) {
                        results.push({ type: 'error', message: `Room "${key}" encounter "${encounterName}" needs a ${formerKey} that is a text other than its ${action}` });
                    }
                }
            }
        }

        // The same texts are kept twice: `encounters` has the name in front
        const detailed = new Map((room.encountersDetailed ?? []).map((encounter) => [encounter.name, encounter]));
        for (const encounterName of new Set([...detailed.keys(), ...Object.keys(room.encounters ?? {})])) {
            for (const action of ['defeat', 'befriend']) {
                const text = detailed.get(encounterName)?.[action];
                if (room.encounters?.[encounterName]?.[action] !== (text && `${encounterName}: ${text}`)) {
                    results.push({ type: 'error', message: `Room "${key}" encounter "${encounterName}" has a different ${action} in encounters and encountersDetailed` });
                }
            }
        }
    }

    return results;
}

/**
 * Validate wings
 */
function validateWings(wings, roomsById) {
    const ids = new Set();
    const results = [];

    for (const [key, wing] of Object.entries(wings)) {
        if (!wing.id) {
            results.push({ type: 'error', message: `Wing "${key}" missing id field` });
        } else {
            if (!isKebabCase(wing.id)) {
                results.push({ type: 'error', message: `Wing "${key}" has invalid ID format: "${wing.id}"` });
            }
            if (ids.has(wing.id)) {
                results.push({ type: 'error', message: `Duplicate wing ID: "${wing.id}"` });
            }
            ids.add(wing.id);
        }

        // Validate room references
        if (wing.rooms && Array.isArray(wing.rooms)) {
            for (const roomNumber of wing.rooms) {
                if (!roomsById.has(roomNumber)) {
                    results.push({ 
                        type: 'warning', 
                        message: `Wing "${key}" references room "${roomNumber}" but room not found` 
                    });
                }
            }
        }
    }

    return results;
}

/**
 * Validate abilities
 */
function validateAbilities(abilities) {
    const ids = new Set();
    const results = [];

    for (const [key, ability] of Object.entries(abilities)) {
        if (!ability.id) {
            results.push({ type: 'error', message: `Ability "${key}" missing id field` });
        } else {
            if (!isKebabCase(ability.id)) {
                results.push({ type: 'error', message: `Ability "${key}" has invalid ID format: "${ability.id}"` });
            }
            if (ids.has(ability.id)) {
                results.push({ type: 'error', message: `Duplicate ability ID: "${ability.id}"` });
            }
            ids.add(ability.id);
        }

        if (!ability.name) {
            results.push({ type: 'error', message: `Ability "${key}" missing name field` });
        }
    }

    return results;
}

/**
 * Validate buffs
 */
function validateBuffs(buffs, buffType) {
    const ids = new Set();
    const results = [];

    for (const [key, buff] of Object.entries(buffs)) {
        if (!buff.id) {
            results.push({ type: 'error', message: `${buffType} "${key}" missing id field` });
        } else {
            if (!isKebabCase(buff.id)) {
                results.push({ type: 'error', message: `${buffType} "${key}" has invalid ID format: "${buff.id}"` });
            }
            if (ids.has(buff.id)) {
                results.push({ type: 'error', message: `Duplicate ${buffType} ID: "${buff.id}"` });
            }
            ids.add(buff.id);
        }

        if (!buff.name) {
            results.push({ type: 'error', message: `${buffType} "${key}" missing name field` });
        }
    }

    return results;
}

/** What a restoration project's `opens` may say. */
const PROJECT_OPENS = ['room-unlocked', 'room-encounters'];

/** The amounts of a `resources` reward that are paid out (projectPayout in assets/js/restoration/restorationRewards.js). */
const PAID_AMOUNTS = ['monsterXp', 'dollars'];

/** What a restoration project may give (processRestorationProjectReward in assets/js/controllers/QuestController.js). */
const REWARD_TYPES = ['passiveItemSlot', 'passiveFamiliarSlot', 'resources', 'special'];

/**
 * Validate restoration projects
 */
function validateRestorationProjects(projects, wingsById, dungeonRooms) {
    const results = [];
    // Restoration projects use keys as IDs, so we validate key format
    const ids = new Set();

    for (const [key, project] of Object.entries(projects)) {
        // Key should be kebab-case (it's the ID)
        if (!isKebabCase(key)) {
            results.push({ type: 'error', message: `Restoration project "${key}" has invalid key format (must be kebab-case)` });
        }
        if (ids.has(key)) {
            results.push({ type: 'error', message: `Duplicate restoration project key: "${key}"` });
        }
        ids.add(key);

        // Validate wingId reference if present
        if (project.wingId && !wingsById.has(project.wingId)) {
            results.push({ 
                type: 'error', 
                message: `Restoration project "${key}" references invalid wingId: "${project.wingId}"` 
            });
        }

        // A misspelled type or amount would pay nothing, without a word
        if (project.reward?.type !== 'resources') {
            const { reward } = project;
            const refuse = (problem) => results.push({ type: 'error', message: `Restoration project "${key}" has ${problem}` });
            if (!reward) {
                refuse('no reward');
            } else if (!reward.type) {
                refuse('a reward without a type');
            } else if (!REWARD_TYPES.includes(reward.type)) {
                refuse(`a reward of unknown type "${reward.type}"`);
            } else {
                PAID_AMOUNTS.filter((amount) => Object.hasOwn(reward, amount))
                    .forEach((amount) => refuse(`a ${reward.type} reward with ${amount}, which only a resources reward pays`));
            }
        } else {
            const { type: _type, ...amounts } = project.reward;
            const refuse = (problem) => results.push({ type: 'error', message: `Restoration project "${key}" has a resources reward that ${problem}` });
            if (Object.keys(amounts).length === 0) refuse('pays nothing');
            for (const [amount, value] of Object.entries(amounts)) {
                if (!PAID_AMOUNTS.includes(amount)) {
                    refuse(`pays "${amount}", which nothing pays out`);
                } else if (!Number.isFinite(value) || value <= 0) {
                    refuse(`needs a positive number as its ${amount}`);
                }
            }
        }

        // When it may start (assets/js/restoration/projectGate.js); without `opens` it follows its wing
        if (project.opens !== undefined) {
            const refuse = (problem) => results.push({ type: 'error', message: `Restoration project "${key}" ${problem}` });
            const room = Object.hasOwn(dungeonRooms, project.room) ? dungeonRooms[project.room] : null;
            if (!PROJECT_OPENS.includes(project.opens)) {
                refuse(`has unknown opens "${project.opens}"`);
            } else if (!room) {
                refuse('has opens but no dungeon room');
            } else if (room.wingId !== project.wingId) {
                refuse(`opens with room "${project.room}", which is not in its wing`);
            } else if (project.opens === 'room-encounters' && !room.encountersDetailed?.length) {
                refuse(`opens with the encounters of room "${project.room}", which has none`);
            }
        }
    }

    return results;
}

/**
 * Validate expansions manifest
 */
function validateExpansions(expansions) {
    const results = [];

    // Validate core
    if (!expansions.core) {
        results.push({ type: 'error', message: 'Expansions manifest missing "core" entry' });
        return results; // Can't continue without core
    }

    if (!expansions.core.enabled) {
        results.push({ type: 'warning', message: 'Core expansion is disabled (should be enabled)' });
    }

    // Check that all declared dataFiles exist
    const allDataFiles = new Set();
    if (expansions.core.dataFiles) {
        expansions.core.dataFiles.forEach(file => allDataFiles.add(file));
    }

    if (expansions.expansions) {
        for (const [expansionId, expansion] of Object.entries(expansions.expansions)) {
            if (!isKebabCase(expansionId)) {
                results.push({ type: 'warning', message: `Expansion ID "${expansionId}" is not kebab-case` });
            }

            // Check dependencies
            if (expansion.requires) {
                for (const dep of expansion.requires) {
                    if (dep === 'core') {
                        // Core is always available
                        continue;
                    }
                    if (!expansions.expansions[dep]) {
                        results.push({ 
                            type: 'error', 
                            message: `Expansion "${expansionId}" requires "${dep}" but it doesn't exist` 
                        });
                    }
                }
            }

            // Check dataFiles exist
            if (expansion.dataFiles) {
                expansion.dataFiles.forEach(file => {
                    allDataFiles.add(file);
                    const filepath = path.join(DATA_DIR, file);
                    if (!fs.existsSync(filepath)) {
                        results.push({ 
                            type: 'error', 
                            message: `Expansion "${expansionId}" declares dataFile "${file}" but file doesn't exist` 
                        });
                    }
                });
            }
        }
    }

    return results;
}

/**
 * Main validation function
 */
function validateAll() {
    console.log(`${BLUE}Validating game data files...${RESET}\n`);

    // Load all data files
    const items = loadJSON('allItems.json');
    const genreQuests = loadJSON('genreQuests.json');
    const sideQuests = loadJSON('sideQuestsDetailed.json');
    const dungeonRooms = loadJSON('dungeonRooms.json');
    const wings = loadJSON('wings.json');
    const abilities = loadJSON('masteryAbilities.json');
    const atmosphericBuffs = loadJSON('atmosphericBuffs.json');
    const temporaryBuffs = loadJSON('temporaryBuffs.json');
    const temporaryBuffsFromRewards = loadJSON('temporaryBuffsFromRewards.json');
    const restorationProjects = loadJSON('restorationProjects.json');
    const expansions = loadJSON('expansions.json');
    const libraryMap = loadJSON('libraryMap.json');
    const displayPieces = loadJSON('displayPieces.json');

    if (!items || !genreQuests || !sideQuests || !dungeonRooms || !wings || !expansions) {
        console.log(`${RED}Fatal: Required data files missing${RESET}\n`);
        return false;
    }

    // Build lookup maps
    const itemsById = new Map(Object.entries(items).map(([k, v]) => [v.id || k, v]));
    const wingsById = new Set(Object.keys(wings));
    const roomsById = new Set(Object.keys(dungeonRooms));

    // Validate each data type
    console.log(`${BLUE}Validating items...${RESET}`);
    validateItems(items).forEach(r => {
        if (r.type === 'error') results.errors.push(r.message);
        else results.warnings.push(r.message);
    });
    results.validated.push({ category: 'Items', count: Object.keys(items).length });

    console.log(`${BLUE}Validating genre quests...${RESET}`);
    validateGenreQuests(genreQuests).forEach(r => {
        if (r.type === 'error') results.errors.push(r.message);
        else results.warnings.push(r.message);
    });
    results.validated.push({ category: 'Genre Quests', count: Object.keys(genreQuests).length });

    console.log(`${BLUE}Validating side quests...${RESET}`);
    validateSideQuests(sideQuests, itemsById, temporaryBuffs, temporaryBuffsFromRewards).forEach(r => {
        if (r.type === 'error') results.errors.push(r.message);
        else results.warnings.push(r.message);
    });
    results.validated.push({ category: 'Side Quests', count: Object.keys(sideQuests).length });

    console.log(`${BLUE}Validating dungeon rooms...${RESET}`);
    validateDungeonRooms(dungeonRooms, wingsById).forEach(r => {
        if (r.type === 'error') results.errors.push(r.message);
        else results.warnings.push(r.message);
    });
    results.validated.push({ category: 'Dungeon Rooms', count: Object.keys(dungeonRooms).length });

    if (wings) {
        console.log(`${BLUE}Validating wings...${RESET}`);
        validateWings(wings, roomsById).forEach(r => {
            if (r.type === 'error') results.errors.push(r.message);
            else results.warnings.push(r.message);
        });
        results.validated.push({ category: 'Wings', count: Object.keys(wings).length });
    }

    if (abilities) {
        console.log(`${BLUE}Validating abilities...${RESET}`);
        validateAbilities(abilities).forEach(r => {
            if (r.type === 'error') results.errors.push(r.message);
            else results.warnings.push(r.message);
        });
        results.validated.push({ category: 'Abilities', count: Object.keys(abilities).length });
    }

    if (atmosphericBuffs) {
        console.log(`${BLUE}Validating atmospheric buffs...${RESET}`);
        validateBuffs(atmosphericBuffs, 'Atmospheric Buff').forEach(r => {
            if (r.type === 'error') results.errors.push(r.message);
            else results.warnings.push(r.message);
        });
        results.validated.push({ category: 'Atmospheric Buffs', count: Object.keys(atmosphericBuffs).length });
    }

    if (temporaryBuffs) {
        console.log(`${BLUE}Validating temporary buffs...${RESET}`);
        validateBuffs(temporaryBuffs, 'Temporary Buff').forEach(r => {
            if (r.type === 'error') results.errors.push(r.message);
            else results.warnings.push(r.message);
        });
        results.validated.push({ category: 'Temporary Buffs', count: Object.keys(temporaryBuffs).length });
    }

    if (temporaryBuffsFromRewards) {
        console.log(`${BLUE}Validating temporary buffs from rewards...${RESET}`);
        validateBuffs(temporaryBuffsFromRewards, 'Temporary Buff from Reward').forEach(r => {
            if (r.type === 'error') results.errors.push(r.message);
            else results.warnings.push(r.message);
        });
        results.validated.push({ category: 'Temporary Buffs from Rewards', count: Object.keys(temporaryBuffsFromRewards).length });
    }

    if (restorationProjects) {
        console.log(`${BLUE}Validating restoration projects...${RESET}`);
        validateRestorationProjects(restorationProjects, wingsById, dungeonRooms).forEach(r => {
            if (r.type === 'error') results.errors.push(r.message);
            else results.warnings.push(r.message);
        });
        results.validated.push({ category: 'Restoration Projects', count: Object.keys(restorationProjects).length });
    }

    console.log(`${BLUE}Validating expansions manifest...${RESET}`);
    validateExpansions(expansions).forEach(r => {
        if (r.type === 'error') results.errors.push(r.message);
        else results.warnings.push(r.message);
    });
    results.validated.push({ category: 'Expansions', count: Object.keys(expansions.expansions || {}).length + 1 });

    if (atmosphericBuffs && restorationProjects) {
        console.log(`${BLUE}Validating the library's rooms...${RESET}`);
        // By name, so a new room is checked without being listed here.
        const roomFiles = fs.readdirSync(DATA_DIR).filter((name) => /Room\.json$/.test(name));
        if (roomFiles.length === 0) results.errors.push('No room file (*Room.json) found in assets/data');
        const catalogs = { items, atmosphericBuffs, restorationProjects, decorGroups: DECOR_GROUPS, pieces: displayPieces?.pieces ?? {} };
        if (displayPieces) {
            results.errors.push(...validateDisplayPieces(displayPieces, catalogs).map((message) => `displayPieces.json: ${message}`));
            results.validated.push({ category: 'Display pieces', count: Object.keys(catalogs.pieces).length });
        }
        for (const filename of roomFiles) {
            const room = loadJSON(filename);
            if (room) results.errors.push(...validateRoom(room, catalogs).map((message) => `${filename}: ${message}`));
        }
        results.errors.push(...validateProjectRooms(restorationProjects, dungeonRooms));
        results.validated.push({ category: 'Library rooms with a picture', count: roomFiles.length });
    }

    if (libraryMap && dungeonRooms && wings) {
        console.log(`${BLUE}Validating the library map...${RESET}`);
        results.errors.push(...validateLibraryMap(libraryMap, { dungeonRooms, wings }));
        results.validated.push({ category: 'Library map rooms', count: Object.keys(libraryMap.rooms ?? {}).length });
    }

    console.log(`${BLUE}Checking catalog bans (multipliers, Ink/Paper, retired wording)...${RESET}`);
    const catalogFiles = fs.readdirSync(DATA_DIR)
        .filter((name) => name.endsWith('.json'));
    for (const filename of catalogFiles) {
        const json = loadJSON(filename);
        if (json) {
            results.errors.push(...findCatalogBanViolations(filename, json));
        }
    }
    results.validated.push({ category: 'Catalog bans', count: catalogFiles.length });

    // Print results
    console.log(`\n${BLUE}=== Validation Results ===${RESET}\n`);

    // Validated counts
    for (const item of results.validated) {
        console.log(`${GREEN}✓${RESET} ${item.category}: ${item.count} entries validated`);
    }

    // Warnings
    if (results.warnings.length > 0) {
        console.log(`\n${YELLOW}Warnings (${results.warnings.length}):${RESET}`);
        results.warnings.forEach(w => console.log(`  ${YELLOW}⚠${RESET} ${w}`));
    }

    // Errors
    if (results.errors.length > 0) {
        console.log(`\n${RED}Errors (${results.errors.length}):${RESET}`);
        results.errors.forEach(e => console.log(`  ${RED}✗${RESET} ${e}`));
    }

    // Summary
    console.log(`\n${BLUE}=== Summary ===${RESET}`);
    console.log(`Validated: ${results.validated.length} categories`);
    console.log(`${YELLOW}Warnings: ${results.warnings.length}${RESET}`);
    console.log(`${results.errors.length > 0 ? RED : GREEN}Errors: ${results.errors.length}${RESET}\n`);

    return results.errors.length === 0;
}

// Run validation
const success = validateAll();
process.exit(success ? 0 : 1);

