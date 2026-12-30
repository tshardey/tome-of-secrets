/**
 * OtherQuestDeckController - The Extra Credit deck, and the card that leads to Library Restoration
 *
 * - Extra Credit: Deck (cardback); click to draw a card. Drawn cards appear in the drawn area and can be
 *   selected like side/genre quests; "Add selected" adds them as Extra Credit quests.
 * - Restoration: One card, a link to the `restoration` section, where projects are started. tabs.js
 *   follows it like every other link to a section; here it gets its picture, and focus on the way back.
 */

import { BaseController } from './BaseController.js';
import { RewardCalculator } from '../services/RewardCalculator.js';
import { assignQuestToPeriod, PERIOD_TYPES } from '../services/PeriodService.js';
import { getExtraCreditCardImage, getRestorationCardbackImage } from '../utils/questCardImage.js';
import { createExtraCreditDeckViewModel } from '../viewModels/questDeckViewModel.js';
import { renderCardback, renderExtraCreditCard, wrapCardSelectable } from '../character-sheet/cardRenderer.js';
import { clearElement } from '../utils/domHelpers.js';
import { ignorePointerClicks } from '../ui/ignorePointerClicks.js';
import { isFocusLost, returnFocus } from '../ui/returnFocus.js';
import { toast } from '../ui/toast.js';
import {
    computeQuestDeckDrawCount,
    QUEST_DECK_EXTRA_CREDIT,
    DIVINATION_DIE_HELPER_TOAST,
    consumedHelperIsDivinationSchoolDie
} from '../services/QuestDrawBoost.js';

/** Month names for fallback when assignQuestToPeriod does not set month/year (e.g. invalid period). */
const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

/**
 * Resolve month and year for a quest. Uses assigned period when present; otherwise current date.
 * @param {{ month?: string, year?: string }} assigned - Return value of assignQuestToPeriod
 * @returns {{ month: string, year: string }}
 */
function resolveQuestPeriod(assigned) {
    const monthEl = document.getElementById('quest-month');
    const yearEl = document.getElementById('quest-year');
    const trackerMonth = monthEl?.value?.trim?.() || '';
    const trackerYear = yearEl?.value?.trim?.() || '';
    if (trackerMonth && trackerYear) {
        return { month: trackerMonth, year: trackerYear };
    }
    if (assigned && assigned.month != null && assigned.year != null) {
        return { month: assigned.month, year: String(assigned.year) };
    }
    const now = new Date();
    return {
        month: MONTH_NAMES[now.getMonth()],
        year: String(now.getFullYear())
    };
}

function generateQuestId() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
}

export class OtherQuestDeckController extends BaseController {
    constructor(stateAdapter, form, dependencies) {
        super(stateAdapter, form, dependencies);
        /** @type {Array<{cardImage: string}>} drawn Extra Credit cards */
        this.drawnExtraCredit = [];
        /** @type {Set<number>} selected indices in the drawn Extra Credit list */
        this.selectedIndicesExtraCredit = new Set();
    }

    initialize() {
        const { ui: uiModule } = this.dependencies;

        if (!uiModule) return;

        const extraCreditDeckContainer = document.getElementById('extra-credit-deck-container');
        const extraCreditDrawnDisplay = document.getElementById('extra-credit-drawn-card-display');
        const restorationCard = document.getElementById('restoration-entry-card');

        if (!extraCreditDeckContainer || !extraCreditDrawnDisplay || !restorationCard) return;

        this.extraCreditDeckContainer = extraCreditDeckContainer;
        this.extraCreditDrawnDisplay = extraCreditDrawnDisplay;
        this.restorationCard = restorationCard;

        this.renderExtraCredit();
        // The page has the name; only this knows where the pictures are.
        restorationCard.querySelector('img').src = getRestorationCardbackImage();

        this.addEventListener(extraCreditDeckContainer, 'click', () => this.handleExtraCreditDeckClick());
        this.addEventListener(restorationCard, 'click', () => this.handleRestorationCardClick());
        this.addEventListener(window, 'tos:tabChanged', (event) => this.handleTabChanged(event));
    }

    handleRestorationCardClick() {
        // The second tap of a double tap would land on the map.
        ignorePointerClicks();
        // In this history entry, not in the controller: starting a project opens Quests as a new entry, and
        // only two steps back is the one the card was pressed in. tabs.js keeps what is in the state.
        history.replaceState({ ...history.state, leftByRestorationCard: true }, '');
    }

    /** Back in the entry the card was pressed in: focus was in the section that is hidden now. */
    handleTabChanged({ detail }) {
        if (detail?.tabId !== 'quests' || !history.state?.leftByRestorationCard) return;
        const { leftByRestorationCard, ...state } = history.state;
        history.replaceState(state, '');
        if (!isFocusLost()) return;
        returnFocus(this.restorationCard);
        // After tabs.js has put the page back where it was: a new quest in the tracker has pushed the card down.
        queueMicrotask(() => this.restorationCard.scrollIntoView?.({ block: 'nearest', behavior: 'instant' }));
    }

    renderExtraCredit() {
        if (!this.extraCreditDeckContainer || !this.extraCreditDrawnDisplay) return;

        const viewModel = createExtraCreditDeckViewModel(this.drawnExtraCredit);

        clearElement(this.extraCreditDeckContainer);
        const deck = renderCardback(
            viewModel.deck.cardbackImage,
            viewModel.deck.available,
            viewModel.deck.availableCount
        );
        this.extraCreditDeckContainer.appendChild(deck);

        clearElement(this.extraCreditDrawnDisplay);
        viewModel.drawnCards.forEach((cardData, index) => {
            const card = renderExtraCreditCard(cardData);
            if (!card) return;
            const wrapper = wrapCardSelectable(card, index, this.selectedIndicesExtraCredit.has(index), (idx, ev) => {
                if (ev.ctrlKey || ev.metaKey) {
                    if (this.selectedIndicesExtraCredit.has(idx)) this.selectedIndicesExtraCredit.delete(idx);
                    else this.selectedIndicesExtraCredit.add(idx);
                } else {
                    this.selectedIndicesExtraCredit = new Set([idx]);
                }
                this.renderExtraCredit();
                this.dependencies.updateDeckActionsLabel?.();
            });
            this.extraCreditDrawnDisplay.appendChild(wrapper);
        });

        this.dependencies.updateDeckActionsLabel?.();
    }

    handleExtraCreditDeckClick() {
        const { drawCount, consumedHelper } = computeQuestDeckDrawCount(
            this.stateAdapter,
            QUEST_DECK_EXTRA_CREDIT
        );
        const count = Math.max(1, drawCount);
        for (let i = 0; i < count; i++) {
            this.drawnExtraCredit.push({ cardImage: getExtraCreditCardImage() });
            this.selectedIndicesExtraCredit.add(this.drawnExtraCredit.length - 1);
        }
        if (consumedHelper) {
            const msg = consumedHelperIsDivinationSchoolDie(consumedHelper)
                ? DIVINATION_DIE_HELPER_TOAST
                : `Monthly draw helper used: ${consumedHelper.name} (${count} Extra Credit card${count !== 1 ? 's' : ''})`;
            toast.info(msg);
            this.dependencies.ui?.renderQuestDrawHelpers?.();
            this.saveState();
        }
        this.renderExtraCredit();
        this.dependencies.updateDeckActionsLabel?.();
    }

    /**
     * Add selected drawn Extra Credit cards as quests. Called from shared "Add selected" button.
     */
    handleAddExtraCreditFromCard() {
        const toAdd = Array.from(this.selectedIndicesExtraCredit)
            .filter((i) => i >= 0 && i < this.drawnExtraCredit.length);
        if (toAdd.length === 0) return;

        const rewards = RewardCalculator.getBaseRewards('⭐ Extra Credit', '');
        const rewardsJson = rewards && typeof rewards.toJSON === 'function' ? rewards.toJSON() : rewards;
        const questJSONs = [];

        for (let i = 0; i < toAdd.length; i++) {
            const quest = {
                id: generateQuestId(),
                type: '⭐ Extra Credit',
                prompt: '',
                rewards: rewardsJson,
                buffs: [],
                dateAdded: new Date().toISOString(),
                book: '',
                bookAuthor: '',
                bookId: null
            };
            const assigned = assignQuestToPeriod(quest, PERIOD_TYPES.MONTHLY);
            const { month, year } = resolveQuestPeriod(assigned);
            questJSONs.push({ ...quest, month, year });
        }

        this.stateAdapter.addActiveQuests(questJSONs);
        if (this.dependencies.ui) this.dependencies.ui.renderActiveAssignments();
        this.handleClearDraw();
        this.saveState();
        toast.success(`${questJSONs.length} Extra Credit quest(s) added.`);
    }

    /**
     * Clear the drawn Extra Credit cards and their selection. Called from shared "Clear draw" button.
     */
    handleClearDraw() {
        this.drawnExtraCredit = [];
        this.selectedIndicesExtraCredit = new Set();
        this.renderExtraCredit();
    }
}
