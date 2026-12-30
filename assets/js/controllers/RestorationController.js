/**
 * RestorationController - Handles Library Restoration Expansion functionality
 * 
 * Manages:
 * - Restoration project completion
 * - Blueprint spending
 * - Passive slot unlocking
 * - Wing completion detection and rewards
 */

import { BaseController } from './BaseController.js';
import { restorationProjects, wings } from '../character-sheet/data.js';
import { projectPayout, wingPayout } from '../restoration/restorationRewards.js';
import { 
    getWingProgress, 
    getAllWingsProgress, 
    getWingRestorationProjects,
    getOverallProgress,
    getAvailableProjects
} from '../restoration/wingProgress.js';
import { closedText, gateSaveOf } from '../restoration/projectGate.js';

export class RestorationController extends BaseController {
    constructor(stateAdapter, form, dependencies) {
        super(stateAdapter, form, dependencies);
    }

    initialize() {
        // This controller doesn't need form element bindings like other controllers
        // It's primarily used for business logic and is called by other parts of the system
    }

    /**
     * Get current blueprint balance
     * @returns {number} Current dusty blueprints count
     */
    getBlueprints() {
        return this.stateAdapter.getDustyBlueprints();
    }

    /**
     * Award blueprints (e.g., from quest completion)
     * @param {number} amount - Amount of blueprints to award
     * @returns {number} New blueprint balance
     */
    awardBlueprints(amount) {
        return this.stateAdapter.addDustyBlueprints(amount);
    }

    /**
     * Check if player can afford a restoration project
     * @param {string} projectId - Project ID to check
     * @returns {boolean} True if player has enough blueprints
     */
    canAffordProject(projectId) {
        const project = restorationProjects[projectId];
        if (!project) return false;
        return this.getBlueprints() >= project.cost;
    }

    /**
     * Attempt to complete a restoration project. Nothing calls this: the sheet finishes projects through
     * QuestController. A caller must pass `updateCurrency` in the dependencies (libraryRenderer.js does
     * not), or the project and its wing are marked as done and pay no XP or dollars.
     * @param {string} projectId - Project ID to complete
     * @returns {Object} { success: boolean, error?: string, reward?: Object }
     */
    completeRestorationProject(projectId) {
        const project = restorationProjects[projectId];
        if (!project) {
            return { success: false, error: 'Project not found' };
        }

        // Check if already completed
        if (this.stateAdapter.isRestorationProjectCompleted(projectId)) {
            return { success: false, error: 'Project already completed' };
        }

        const closed = closedText(projectId, gateSaveOf(this.stateAdapter));
        if (closed !== null) {
            return { success: false, error: closed };
        }

        // Check if player can afford it
        if (!this.canAffordProject(projectId)) {
            return { success: false, error: 'Not enough blueprints' };
        }

        // Spend blueprints
        const spent = this.stateAdapter.spendDustyBlueprints(project.cost);
        if (!spent) {
            return { success: false, error: 'Failed to spend blueprints' };
        }

        // Mark project as completed
        this.stateAdapter.completeRestorationProject(projectId);

        // Process reward
        const reward = this.processProjectReward(projectId, project.reward);
        this.pay(projectPayout(project.reward));

        // Check if this completes the wing
        this.checkWingCompletion(project.wingId);

        // Save state
        this.saveState();

        return { success: true, reward };
    }

    /**
     * Process project reward (unlock passive slots, etc.)
     * @param {string} projectId - Project ID
     * @param {Object} reward - Reward configuration
     * @returns {Object} Processed reward details
     */
    processProjectReward(projectId, reward) {
        if (!reward) return null;

        const result = { type: reward.type };

        switch (reward.type) {
            case 'passiveItemSlot':
                const itemSlotId = `item-slot-${projectId}`;
                this.stateAdapter.addPassiveItemSlot(itemSlotId, projectId);
                result.slotId = itemSlotId;
                result.suggestedItems = reward.suggestedItems;
                break;

            case 'passiveFamiliarSlot':
                const familiarSlotId = `familiar-slot-${projectId}`;
                this.stateAdapter.addPassiveFamiliarSlot(familiarSlotId, projectId);
                result.slotId = familiarSlotId;
                result.suggestedItems = reward.suggestedItems;
                break;

            case 'resources':
                Object.assign(result, projectPayout(reward));
                break;

            case 'special':
                result.description = reward.description;
                result.bonusMultiplier = reward.bonusMultiplier;
                if (reward.title) {
                    result.title = reward.title;
                }
                break;
        }

        return result;
    }

    /**
     * Check if completing this project completes the wing
     * @param {string} wingId - Wing ID to check
     */
    checkWingCompletion(wingId) {
        const completedProjects = this.stateAdapter.getCompletedRestorationProjects();
        const wingProjects = getWingRestorationProjects(wingId, completedProjects);
        
        // Check if all projects in this wing are completed
        const allCompleted = wingProjects.every(p => p.isCompleted);
        
        if (allCompleted && !this.stateAdapter.isWingCompleted(wingId)) {
            this.stateAdapter.completeWing(wingId);
            this.pay(wingPayout(wingId));
        }
    }

    /**
     * Pay what a finished project or a restored wing brings
     * @param {{ xp: number, dollars: number }} payout - from restorationRewards.js
     */
    pay({ xp, dollars }) {
        const { updateCurrency } = this.dependencies;
        if (updateCurrency && (xp > 0 || dollars > 0)) {
            updateCurrency({ xp, dollars, items: [] });
        }
    }

    /**
     * Assign an item to a passive slot
     * @param {string} slotId - Slot ID
     * @param {string} itemName - Item name to assign (or null to clear)
     * @returns {Object|null} Updated slot or null if failed
     */
    assignItemToPassiveSlot(slotId, itemName) {
        // StateAdapter automatically enforces invariant: unequips item if equipped
        const result = this.stateAdapter.setPassiveSlotItem(slotId, itemName);
        if (result) {
            this.saveState();
        }
        return result;
    }

    /**
     * Assign a familiar to a passive slot
     * @param {string} slotId - Slot ID
     * @param {string} familiarName - Familiar name to assign (or null to clear)
     * @returns {Object|null} Updated slot or null if failed
     */
    assignFamiliarToPassiveSlot(slotId, familiarName) {
        // StateAdapter automatically enforces invariant: unequips familiar if equipped
        const result = this.stateAdapter.setPassiveFamiliarSlotItem(slotId, familiarName);
        if (result) {
            this.saveState();
        }
        return result;
    }

    /**
     * Get all data needed to render the library page
     * @returns {Object} Complete library state
     */
    getLibraryState() {
        const completedProjects = this.stateAdapter.getCompletedRestorationProjects();
        const completedWings = this.stateAdapter.getCompletedWings();
        const blueprints = this.getBlueprints();
        const wingsProgress = getAllWingsProgress();
        const overallProgress = getOverallProgress(completedProjects, completedWings);
        const availableProjects = getAvailableProjects(completedProjects);
        const passiveItemSlots = this.stateAdapter.getPassiveItemSlots();
        const passiveFamiliarSlots = this.stateAdapter.getPassiveFamiliarSlots();

        // Build detailed wing data
        const wingsData = {};
        for (const wingId in wings) {
            const wing = wings[wingId];
            const progress = wingsProgress[wingId];
            const projects = getWingRestorationProjects(wingId, completedProjects);
            
            wingsData[wingId] = {
                ...wing,
                progress,
                projects,
                isComplete: completedWings.includes(wingId),
                isReadyForRestoration: progress.isWingComplete
            };
        }

        return {
            blueprints,
            completedProjects,
            completedWings,
            wingsData,
            overallProgress,
            availableProjects,
            passiveItemSlots,
            passiveFamiliarSlots
        };
    }

}

