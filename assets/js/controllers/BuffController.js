/**
 * BuffController - Handles temporary and atmospheric buffs
 * 
 * Manages:
 * - Adding predefined temporary buffs from dropdown
 * - Marking buffs as used
 * - Removing buffs
 * - Atmospheric buff tracking
 * - Room visualization (sticker show/hide when atmospheric buffs toggle)
 */

import { BaseController } from './BaseController.js';
import { parseIntOr } from '../utils/helpers.js';
import * as dataModule from '../character-sheet/data.js';
import { getActiveStickers } from '../services/RoomVisualizationService.js';
import * as RoomVisualization from '../components/RoomVisualization.js';
import { STATE_EVENTS } from '../character-sheet/stateAdapter.js';
import { getRoomTheme } from '../character-sheet/data.js';
import { isForcedAtmosphericBuff, getBuffState } from '../services/AtmosphericBuffService.js';
import { logAtmosphereDay } from '../services/atmosphereDays.js';
import { todayIsoDate } from '../services/FundLedgerService.js';
import { STEPPER_MIN, STEPPER_MAX } from '../ui/Stepper.js';

const DEFAULT_THEME_ID = 'cozy-modern';

export class BuffController extends BaseController {
    initialize(updateCurrency) {
        const { stateAdapter } = this;
        const { ui: uiModule } = this.dependencies;
        
        this.updateCurrency = updateCurrency;

        if (!uiModule) return;

        const tempBuffSelect = document.getElementById('temp-buff-select');
        const addTempBuffFromDropdownButton = document.getElementById('add-temp-buff-from-dropdown-button');
        const keeperBackgroundSelect = document.getElementById('keeperBackground');

        // Add temporary buff from dropdown
        if (addTempBuffFromDropdownButton) {
            this.addEventListener(addTempBuffFromDropdownButton, 'click', () => {
                this.handleAddTemporaryBuffFromDropdown();
            });
        }

        // Atmospheric rows (Environment and Today): day steppers and Active toggles.
        // One delegated listener; BuffController stays the only writer of atmospheric state.
        this.addEventListener(this.form, 'click', (e) => {
            const target = e.target instanceof Element ? e.target : null;
            const stepButton = target?.closest('[data-atmo-key][data-step]');
            if (stepButton) {
                this.handleAtmosphericStep(stepButton.dataset.atmoKey, parseIntOr(stepButton.dataset.step, 0));
                return;
            }
            const toggleButton = target?.closest('[data-atmo-toggle]');
            if (toggleButton) {
                this.handleAtmosphericBuffToggle(toggleButton.dataset.atmoToggle);
            }
        });

        this.keeperBackgroundSelect = keeperBackgroundSelect;

        // Room visualization and atmospheric table: sync on atmospheric buff or inventory changes
        const roomContainer = document.getElementById('room-visualization-container');
        const librarySanctumSelect = document.getElementById('librarySanctum');
        const refreshAtmosphericPanel = () => {
            if (roomContainer) this.renderRoomVisualization();
            if (librarySanctumSelect && uiModule.renderAtmosphericBuffs) {
                uiModule.renderAtmosphericBuffs(librarySanctumSelect);
            }
        };
        if (roomContainer) {
            this.renderRoomVisualization();
        }
        stateAdapter.on(STATE_EVENTS.ATMOSPHERIC_BUFFS_CHANGED, refreshAtmosphericPanel);
        stateAdapter.on(STATE_EVENTS.EQUIPPED_ITEMS_CHANGED, refreshAtmosphericPanel);
        stateAdapter.on(STATE_EVENTS.PASSIVE_ITEM_SLOTS_CHANGED, refreshAtmosphericPanel);
        stateAdapter.on(STATE_EVENTS.PASSIVE_FAMILIAR_SLOTS_CHANGED, refreshAtmosphericPanel);
    }

    /**
     * Render the room visualization from current atmospheric buff state.
     */
    renderRoomVisualization() {
        const roomContainer = document.getElementById('room-visualization-container');
        if (!roomContainer) return;

        const theme = getRoomTheme(DEFAULT_THEME_ID);
        if (!theme) return;

        const keeperBackground = this.keeperBackgroundSelect?.value || '';
        const activeStickers = getActiveStickers(this.stateAdapter.state, DEFAULT_THEME_ID, { keeperBackground });
        RoomVisualization.render(roomContainer, theme, activeStickers);
    }

    handleAddTemporaryBuffFromDropdown() {
        const { stateAdapter } = this;
        const { ui: uiModule } = this.dependencies;

        const tempBuffSelect = document.getElementById('temp-buff-select');
        if (!tempBuffSelect || !tempBuffSelect.value) return;

        const buffName = tempBuffSelect.value;
        const buffData = dataModule.getTemporaryBuffData(buffName);
        if (!buffData) return;

        // Calculate initial monthsRemaining based on duration
        let monthsRemaining = 0;
        if (buffData.duration === 'two-months') {
            monthsRemaining = 2;
        } else if (buffData.duration === 'until-end-month') {
            monthsRemaining = 1;
        }

        stateAdapter.addTemporaryBuff({
            name: buffName,
            description: buffData.description,
            duration: buffData.duration,
            monthsRemaining,
            status: 'active'
        });

        // Clear selection
        tempBuffSelect.value = '';

        const wearableSlotsInput = document.getElementById('wearable-slots');
        const nonWearableSlotsInput = document.getElementById('non-wearable-slots');
        const familiarSlotsInput = document.getElementById('familiar-slots');
        
        uiModule.renderTemporaryBuffs();
        uiModule.updateQuestBuffsDropdown(wearableSlotsInput, nonWearableSlotsInput, familiarSlotsInput);
        this.saveState();
    }

    /**
     * Add or remove one day, clamped to the stepper's bounds (0 to 31).
     * Never activates an inactive buff: "active" means drawn this month.
     * + also records today's date, so a reading sprint today does not count the day again.
     * − leaves the dates alone: at worst that costs one more tap on +, never a day paid twice.
     * Rows re-render via ATMOSPHERIC_BUFFS_CHANGED.
     * @param {string} buffKey
     * @param {number} step - +1 or -1
     */
    handleAtmosphericStep(buffKey, step) {
        if (!buffKey || !step) return;
        const { stateAdapter } = this;
        const current = getBuffState(stateAdapter.state, buffKey).daysUsed;
        if (step > 0) {
            stateAdapter.updateAtmosphericBuff(buffKey, (entry) =>
                logAtmosphereDay({ ...entry, daysUsed: current }, todayIsoDate(), { repeat: true }).entry);
            return;
        }
        const next = Math.min(STEPPER_MAX, Math.max(STEPPER_MIN, current + step));
        if (next === current) return;
        stateAdapter.setAtmosphericBuffDaysUsed(buffKey, next);
    }

    /**
     * Flip a buff's Active flag. A buff forced on by the pipeline (Grove Tender) stays on.
     * @param {string} buffKey
     */
    handleAtmosphericBuffToggle(buffKey) {
        if (!buffKey) return;
        const { stateAdapter } = this;
        // Only atmospheric buffs have an Active flag; trackable items are active while equipped.
        const buffName = dataModule.getAtmosphericBuff(buffKey)?.name;
        if (!buffName) return;
        const ctx = {
            state: stateAdapter.state,
            formData: {
                keeperBackground: this.keeperBackgroundSelect?.value || '',
                wizardSchool: document.getElementById('wizardSchool')?.value || ''
            }
        };

        if (isForcedAtmosphericBuff(buffName, ctx, dataModule)) return;

        const { isActive } = getBuffState(stateAdapter.state, buffKey);
        stateAdapter.setAtmosphericBuffActive(buffKey, !isActive);
        // Room visualization and rows update via ATMOSPHERIC_BUFFS_CHANGED.
    }

    /**
     * Handle buff-related clicks - called from main delegated handler
     */
    handleClick(target) {
        const { stateAdapter } = this;
        const { ui: uiModule } = this.dependencies;

        if (!target.dataset.index) return false;

        const index = parseInt(target.dataset.index || '0', 10);

        if (target.classList.contains('mark-buff-used-btn')) {
            const temporaryBuffs = stateAdapter.getTemporaryBuffs();
            const buff = temporaryBuffs[index];
            if (buff) {
                // Apply currency rewards when marking buff as used
                if (this.updateCurrency && buff.duration === 'one-time') {
                    const buffData = dataModule.getTemporaryBuffData(buff.name);
                    // "Choose one" buffs pay only the option the player picked (data-choice-id).
                    const choiceId = target.dataset.choiceId;
                    const choice = choiceId
                        ? dataModule.getTemporaryBuffChoices(buff.name).find(c => c.id === choiceId)
                        : null;
                    // Stale button (option no longer in the catalog): leave the buff active.
                    if (choiceId && !choice) return true;
                    const rewardModifier = choiceId ? choice?.rewardModifier : buffData?.rewardModifier;
                    // Use-count buffs (Enchanted Focus, Story Surge, ...) pay per quest through their
                    // bonus card, so marking one used must not pay its per-quest amount again.
                    if (rewardModifier && !(buffData?.useCount > 0)) {
                        const xp = Math.max(0, Number(rewardModifier.xp) || 0);
                        const dollars = Math.max(0, Number(rewardModifier.dollars) || 0);

                        // Only apply currency if there are actual rewards (not just an empty rewardModifier object)
                        if (xp > 0 || dollars > 0) {
                            this.updateCurrency({ xp, dollars, items: [] });
                        }
                    }
                }
                
                stateAdapter.updateTemporaryBuff(index, { status: 'used' });
                
                const wearableSlotsInput = document.getElementById('wearable-slots');
                const nonWearableSlotsInput = document.getElementById('non-wearable-slots');
                const familiarSlotsInput = document.getElementById('familiar-slots');
                
                uiModule.renderTemporaryBuffs();
                uiModule.updateQuestBuffsDropdown(wearableSlotsInput, nonWearableSlotsInput, familiarSlotsInput);
                this.saveState();
            }
            return true;
        }

        if (target.classList.contains('remove-buff-btn')) {
            if (confirm('Are you sure you want to remove this buff?')) {
                stateAdapter.removeTemporaryBuff(index);
                
                const wearableSlotsInput = document.getElementById('wearable-slots');
                const nonWearableSlotsInput = document.getElementById('non-wearable-slots');
                const familiarSlotsInput = document.getElementById('familiar-slots');
                
                uiModule.renderTemporaryBuffs();
                uiModule.updateQuestBuffsDropdown(wearableSlotsInput, nonWearableSlotsInput, familiarSlotsInput);
                this.saveState();
            }
            return true;
        }

        return false;
    }
}
