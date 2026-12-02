/**
 * QuestController - Handles all quest-related functionality
 * 
 * Manages:
 * - Quest form type selection and prompts
 * - Adding and editing quests
 * - Completing, discarding, and deleting quests
 * - Genre quest dropdown management
 * - Quest rewards and book tracking
 */

import { BaseController } from './BaseController.js';
import { effectiveBookTags } from '../utils/bookTagRules.js';
import { QuestHandlerFactory } from '../quest-handlers/QuestHandlerFactory.js';
import { BaseQuestHandler } from '../quest-handlers/BaseQuestHandler.js';
import { trimOrEmpty, parseIntOr } from '../utils/helpers.js';
import { showErrors, clearAllErrors, showFormError, clearFormError } from '../utils/formErrors.js';
import { STORAGE_KEYS } from '../character-sheet/storageKeys.js';
import { characterState } from '../character-sheet/state.js';
import { safeGetJSON, safeSetJSON } from '../utils/storage.js';
import { GAME_CONFIG } from '../config/gameConfig.js';
import * as data from '../character-sheet/data.js';
import { isWingReadyForRestoration } from '../restoration/wingProgress.js';
import { applyBlueprintRewardToQuest } from '../services/QuestRewardService.js';
import { assignQuestToPeriod, PERIOD_TYPES } from '../services/PeriodService.js';
import { toast } from '../ui/toast.js';
import { linkQuestToBookOrNotify, getQuestLinkRefusal, getBatchQuestLinkRefusal, describeBookForQuestLink } from '../utils/questBookLinker.js';
import { createBookSelector } from '../utils/bookSelector.js';
import { resolveLibraryCatalog } from '../services/LibraryCatalogService.js';
import { searchBooks } from '../services/BookMetadataService.js';
import { getApplicableTagIds } from '../utils/applicableTagIds.js';
import { buildEffectContext } from '../services/effectContext.js';
import { DrawerManager } from '../ui/DrawerManager.js';

function generateQuestId() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
}

export class QuestController extends BaseController {
    constructor(stateAdapter, form, dependencies) {
        super(stateAdapter, form, dependencies);
        this.editingQuestInfo = null;
        
        // Quest list key mapping
        this.QUEST_LIST_KEY_MAP = {
            active: STORAGE_KEYS.ACTIVE_ASSIGNMENTS,
            activeAssignments: STORAGE_KEYS.ACTIVE_ASSIGNMENTS,
            completed: STORAGE_KEYS.COMPLETED_QUESTS,
            completedQuests: STORAGE_KEYS.COMPLETED_QUESTS,
            discarded: STORAGE_KEYS.DISCARDED_QUESTS,
            discardedQuests: STORAGE_KEYS.DISCARDED_QUESTS
        };
    }

    resolveQuestListKey(key) {
        return this.QUEST_LIST_KEY_MAP[key] || key;
    }

    initialize(completedBooksSet, saveCompletedBooksSet, updateCurrency, updateGenreQuestDropdown) {
        const { stateAdapter, form } = this;
        const { ui: uiModule } = this.dependencies;

        if (!uiModule) return;

        // Store dependencies
        this.completedBooksSet = completedBooksSet;
        this.saveCompletedBooksSet = saveCompletedBooksSet;
        this.updateCurrency = updateCurrency;
        this.updateGenreQuestDropdown = updateGenreQuestDropdown;

        // Get form elements
        const questTypeSelect = document.getElementById('new-quest-type');
        const dungeonRoomSelect = document.getElementById('dungeon-room-select');
        const dungeonEncounterSelect = document.getElementById('dungeon-encounter-select');
        const dungeonActionContainer = document.getElementById('dungeon-action-container');
        const dungeonActionToggle = document.getElementById('dungeon-action-toggle');
        const genreQuestSelect = document.getElementById('genre-quest-select');
        const sideQuestSelect = document.getElementById('side-quest-select');
        const restorationWingSelect = document.getElementById('restoration-wing-select');
        const restorationProjectSelect = document.getElementById('restoration-project-select');
        const addQuestButton = document.getElementById('add-quest-button');
        const cancelEditQuestButton = document.getElementById('cancel-edit-quest-button');
        const keeperBackgroundSelect = document.getElementById('keeperBackground');

        // Store elements for use in methods (add-quest form may be absent when using card draw only)
        this.questTypeSelect = questTypeSelect;
        this.dungeonRoomSelect = dungeonRoomSelect;
        this.dungeonEncounterSelect = dungeonEncounterSelect;
        this.dungeonActionContainer = dungeonActionContainer;
        this.dungeonActionToggle = dungeonActionToggle;
        this.genreQuestSelect = genreQuestSelect;
        this.sideQuestSelect = sideQuestSelect;
        this.restorationWingSelect = restorationWingSelect;
        this.restorationProjectSelect = restorationProjectSelect;
        this.addQuestButton = addQuestButton;
        this.cancelEditQuestButton = cancelEditQuestButton;
        this.keeperBackgroundSelect = keeperBackgroundSelect;

        const questDrawHelpersPanel = document.getElementById('quest-draw-helpers-panel-body');
        if (questDrawHelpersPanel) {
            this.addEventListener(questDrawHelpersPanel, 'change', (e) => {
                const t = e.target;
                if (t && t.id === 'quest-draw-helper-auto-apply') {
                    stateAdapter.setQuestDrawHelperSettings({ autoApplyOnDraw: t.checked === true });
                    if (uiModule.renderQuestDrawHelpers) uiModule.renderQuestDrawHelpers();
                    this.saveState();
                }
            });
        }

        // Add-quest form listeners (only when form exists; otherwise quests are added via card draw)
        if (questTypeSelect) {
            this.addEventListener(questTypeSelect, 'change', () => {
                this.handleQuestTypeChange();
            });
        }
        if (dungeonRoomSelect) {
            this.addEventListener(dungeonRoomSelect, 'change', () => {
                this.handleDungeonRoomChange();
            });
        }
        if (dungeonEncounterSelect) {
            this.addEventListener(dungeonEncounterSelect, 'change', () => {
                this.handleDungeonEncounterChange();
            });
        }
        if (dungeonActionToggle) {
            this.addEventListener(dungeonActionToggle, 'change', () => {
                const label = document.getElementById('dungeon-action-label');
                if (label) {
                    label.textContent = dungeonActionToggle.checked ? 'Befriend' : 'Defeat';
                }
            });
        }
        if (restorationWingSelect) {
            this.addEventListener(restorationWingSelect, 'change', () => {
                this.handleRestorationWingChange();
            });
        }
        if (addQuestButton) {
            this.addEventListener(addQuestButton, 'click', () => {
                this.handleAddQuest();
            });
        }
        if (cancelEditQuestButton) {
            this.addEventListener(cancelEditQuestButton, 'click', () => {
                this.resetQuestForm();
            });
        }

        // Quest edit drawer elements
        const questEditDrawer = document.getElementById('quest-edit-drawer');
        const questEditBackdrop = document.getElementById('quest-edit-backdrop');
        const cancelQuestEditBtn = document.getElementById('cancel-quest-edit-btn');
        const saveQuestChangesBtn = document.getElementById('save-quest-changes-btn');

        this.questEditDrawer = questEditDrawer;
        this.questEditBackdrop = questEditBackdrop;

        this.drawerManager = new DrawerManager({
            'quest-edit': {
                backdrop: 'quest-edit-backdrop',
                drawer: 'quest-edit-drawer',
                closeBtn: 'close-quest-edit',
                onAfterClose: (drawerEl) => {
                    if (this._editDrawerBookSelector) {
                        this._editDrawerBookSelector.destroy();
                        this._editDrawerBookSelector = null;
                    }
                    this.editingQuestInfo = null;
                }
            }
        });

        if (cancelQuestEditBtn) {
            this.addEventListener(cancelQuestEditBtn, 'click', () => {
                this.drawerManager.close('quest-edit');
            });
        }

        // Save changes handler
        if (saveQuestChangesBtn) {
            this.addEventListener(saveQuestChangesBtn, 'click', () => {
                this.handleSaveQuestChanges();
            });
        }

        // Add-quest form: book selector (On our shelf, your books, and Search online; D7)
        const newQuestBookIdInput = document.getElementById('new-quest-book-id');
        const newQuestBookSelectorContainer = document.getElementById('new-quest-book-selector-container');
        if (newQuestBookIdInput && newQuestBookSelectorContainer && stateAdapter.getBooks) {
            this._addFormBookSelector = createBookSelector(newQuestBookSelectorContainer, stateAdapter, {
                ...this._bookSelectorLibraryOptions(),
                placeholder: 'Select a book',
                describeBook: (book) => describeBookForQuestLink(stateAdapter, book),
                onSelect: (bookId) => {
                    newQuestBookIdInput.value = bookId || '';
                },
                appendTo: 'container'
            });
        }

        // Edit drawer: book selector is created when drawer opens (see populateQuestEditDrawer)
    }

    handleQuestTypeChange() {
        if (!this.questTypeSelect) return;
        const standardContainer = document.getElementById('standard-prompt-container');
        const dungeonContainer = document.getElementById('dungeon-prompt-container');
        const genreContainer = document.getElementById('genre-prompt-container');
        const sideContainer = document.getElementById('side-prompt-container');
        const restorationContainer = document.getElementById('restoration-prompt-container');

        // Hide all prompt containers by default
        if (standardContainer) standardContainer.style.display = 'none';
        if (dungeonContainer) dungeonContainer.style.display = 'none';
        if (genreContainer) genreContainer.style.display = 'none';
        if (sideContainer) sideContainer.style.display = 'none';
        if (restorationContainer) restorationContainer.style.display = 'none';
        if (this.dungeonEncounterSelect) this.dungeonEncounterSelect.style.display = 'none';
        if (this.dungeonActionContainer) this.dungeonActionContainer.style.display = 'none';
        if (this.restorationProjectSelect) this.restorationProjectSelect.style.display = 'none';

        const selectedType = this.questTypeSelect.value;

        if (selectedType === '♠ Dungeon Crawl') {
            if (dungeonContainer) dungeonContainer.style.display = 'flex';
            if (this.dungeonRoomSelect) {
                this.dungeonRoomSelect.innerHTML = '<option value="">-- Select a Room --</option>';
                for (const roomNumber in data.dungeonRooms) {
                    const option = document.createElement('option');
                    option.value = roomNumber;
                    option.textContent = `${roomNumber}: ${data.dungeonRooms[roomNumber].challenge.split(':')[0]}`;
                    this.dungeonRoomSelect.appendChild(option);
                }
            }
        } else if (selectedType === '♥ Organize the Stacks') {
            if (genreContainer) genreContainer.style.display = 'flex';
            if (this.updateGenreQuestDropdown) {
                this.updateGenreQuestDropdown();
            }
        } else if (selectedType === '♣ Side Quest') {
            if (sideContainer) sideContainer.style.display = 'flex';
            if (this.sideQuestSelect) {
                this.sideQuestSelect.innerHTML = '<option value="">-- Select a Side Quest --</option>';
                for (const key in data.sideQuestsDetailed) {
                    const sideQuest = data.sideQuestsDetailed[key];
                    const option = document.createElement('option');
                    option.value = sideQuest.id || key;
                    option.textContent = `${key}: ${sideQuest.name}`;
                    this.sideQuestSelect.appendChild(option);
                }
            }
        } else if (selectedType === '🔨 Restoration Project') {
            if (restorationContainer) restorationContainer.style.display = 'flex';
            this.populateRestorationWings();
        } else if (selectedType === '⭐ Extra Credit') {
            // Extra Credit doesn't need a prompt
        } else {
            // Show standard text input for empty or other types
            if (standardContainer) standardContainer.style.display = 'flex';
        }
    }

    handleDungeonRoomChange() {
        const selectedRoomNumber = this.dungeonRoomSelect?.value;
        if (!this.dungeonEncounterSelect) return;

        this.dungeonEncounterSelect.innerHTML = '<option value="">-- Select an Encounter --</option>';

        if (selectedRoomNumber && Object.keys(data.dungeonRooms[selectedRoomNumber].encounters).length > 0) {
            for (const encounterName in data.dungeonRooms[selectedRoomNumber].encounters) {
                const option = document.createElement('option');
                option.value = encounterName;
                option.textContent = encounterName;
                this.dungeonEncounterSelect.appendChild(option);
            }
            this.dungeonEncounterSelect.style.display = 'block';
        } else {
            this.dungeonEncounterSelect.style.display = 'none';
        }
        if (this.dungeonActionContainer) this.dungeonActionContainer.style.display = 'none';
    }

    handleDungeonEncounterChange() {
        const roomNumber = this.dungeonRoomSelect?.value;
        const encounterName = this.dungeonEncounterSelect?.value;
        
        if (!roomNumber || !encounterName || !this.dungeonActionContainer) {
            if (this.dungeonActionContainer) this.dungeonActionContainer.style.display = 'none';
            return;
        }

        const encounterData = data.dungeonRooms[roomNumber].encounters[encounterName];
        if (encounterData.defeat && encounterData.befriend) {
            this.dungeonActionContainer.style.display = 'flex';
        } else {
            this.dungeonActionContainer.style.display = 'none';
        }
    }

    /**
     * Check if a wing is unlocked for restoration
     * A wing is unlocked if it has alwaysAccessible=true OR all its dungeon rooms are completed
     * @param {Object} wing - Wing data object
     * @param {string} wingId - Wing ID
     * @returns {boolean}
     */
    isWingUnlocked(wing, wingId) {
        // Wing 6 (Heart of the Library) is always accessible
        if (wing.alwaysAccessible) return true;
        
        // Other wings require all dungeon rooms to be completed
        return isWingReadyForRestoration(wingId);
    }

    /**
     * Populate the restoration wings dropdown
     * Only shows wings that are unlocked and have uncompleted projects
     */
    populateRestorationWings() {
        if (!this.restorationWingSelect || !data.wings) return;
        
        this.restorationWingSelect.innerHTML = '<option value="">-- Select a Wing --</option>';
        
        // Get completed projects to filter out already completed ones
        const completedProjects = this.stateAdapter.getCompletedRestorationProjects() || [];
        
        for (const wingId in data.wings) {
            const wing = data.wings[wingId];
            
            // Skip wings that are not unlocked
            if (!this.isWingUnlocked(wing, wingId)) continue;
            
            // Check if wing has any uncompleted projects
            const wingProjects = this.getProjectsForWing(wingId);
            const hasUncompletedProjects = wingProjects.some(p => !completedProjects.includes(p.id));
            
            if (hasUncompletedProjects) {
                const option = document.createElement('option');
                option.value = wingId;
                option.textContent = wing.name;
                this.restorationWingSelect.appendChild(option);
            }
        }
    }

    /**
     * Get all projects for a specific wing
     */
    getProjectsForWing(wingId) {
        if (!data.restorationProjects) return [];
        
        const projects = [];
        for (const projectId in data.restorationProjects) {
            const project = data.restorationProjects[projectId];
            if (project.wingId === wingId) {
                projects.push({ id: projectId, ...project });
            }
        }
        return projects;
    }

    /**
     * Handle restoration wing selection
     * Only shows projects the player can afford
     */
    handleRestorationWingChange() {
        const selectedWingId = this.restorationWingSelect?.value;
        if (!this.restorationProjectSelect) return;

        this.restorationProjectSelect.innerHTML = '<option value="">-- Select a Project --</option>';

        if (selectedWingId) {
            // Verify wing is still unlocked (double-check)
            const wing = data.wings?.[selectedWingId];
            if (!wing || !this.isWingUnlocked(wing, selectedWingId)) {
                this.restorationProjectSelect.style.display = 'none';
                return;
            }

            const completedProjects = this.stateAdapter.getCompletedRestorationProjects() || [];
            const currentBlueprints = this.stateAdapter.getDustyBlueprints();
            const projects = this.getProjectsForWing(selectedWingId);
            
            for (const project of projects) {
                // Skip already completed projects
                if (completedProjects.includes(project.id)) continue;
                
                // Skip projects the player can't afford
                const cost = project.cost || 0;
                if (currentBlueprints < cost) continue;
                
                const option = document.createElement('option');
                option.value = project.id;
                option.textContent = `${project.name} (📜 ${cost})`;
                this.restorationProjectSelect.appendChild(option);
            }
            this.restorationProjectSelect.style.display = 'block';
        } else {
            this.restorationProjectSelect.style.display = 'none';
        }
    }

    resetQuestForm() {
        // Clear form fields
        const promptInput = document.getElementById('new-quest-prompt');
        const newQuestBookIdInput = document.getElementById('new-quest-book-id');
        const notesInput = document.getElementById('new-quest-notes');
        
        if (promptInput) promptInput.value = '';
        if (newQuestBookIdInput) newQuestBookIdInput.value = '';
        if (this._addFormBookSelector) this._addFormBookSelector.setSelectedBookId(null);
        if (notesInput) notesInput.value = '';

        if (this.dungeonRoomSelect) this.dungeonRoomSelect.innerHTML = '<option value="">-- Select a Room --</option>';
        if (this.dungeonEncounterSelect) this.dungeonEncounterSelect.innerHTML = '<option value="">-- Select an Encounter --</option>';
        if (this.genreQuestSelect) this.genreQuestSelect.innerHTML = '<option value="">-- Select a Genre Quest --</option>';
        if (this.sideQuestSelect) this.sideQuestSelect.innerHTML = '<option value="">-- Select a Side Quest --</option>';
        if (this.restorationWingSelect) this.restorationWingSelect.innerHTML = '<option value="">-- Select a Wing --</option>';
        if (this.restorationProjectSelect) this.restorationProjectSelect.innerHTML = '<option value="">-- Select a Project --</option>';
        if (this.dungeonActionContainer) this.dungeonActionContainer.style.display = 'none';

        // Clear buff selection
        const buffsSelect = document.getElementById('quest-buffs-select');
        if (buffsSelect) {
            buffsSelect.value = JSON.stringify([]);
        }
        const bonusContainer = document.getElementById('quest-bonus-selection-container');
        if (bonusContainer) {
            const selectedCards = bonusContainer.querySelectorAll('.quest-bonus-card.selected');
            selectedCards.forEach(card => card.classList.remove('selected'));
        }
        
        // Also clear edit drawer selection if it exists
        const editBuffsSelect = document.getElementById('edit-quest-buffs-select');
        if (editBuffsSelect) {
            editBuffsSelect.value = JSON.stringify([]);
        }
        const editBonusContainer = document.getElementById('edit-quest-bonus-selection-container');
        if (editBonusContainer) {
            const selectedCards = editBonusContainer.querySelectorAll('.quest-bonus-card.selected');
            selectedCards.forEach(card => card.classList.remove('selected'));
        }

        // Reset editing state
        this.editingQuestInfo = null;
        if (this.addQuestButton) this.addQuestButton.textContent = 'Add Quest';
        const statusSelect = document.getElementById('new-quest-status');
        if (statusSelect) statusSelect.style.display = 'inline-block';
        if (this.cancelEditQuestButton) this.cancelEditQuestButton.style.display = 'none';
        if (this.addQuestButton) this.addQuestButton.style.width = '100%';

        // Reset prompt visibility
        const standardContainer = document.getElementById('standard-prompt-container');
        if (standardContainer) standardContainer.style.display = 'flex';
        const genreContainer = document.getElementById('genre-prompt-container');
        if (genreContainer) genreContainer.style.display = 'none';
        const sideContainer = document.getElementById('side-prompt-container');
        if (sideContainer) sideContainer.style.display = 'none';
        const dungeonContainer = document.getElementById('dungeon-prompt-container');
        if (dungeonContainer) dungeonContainer.style.display = 'none';
        const restorationContainer = document.getElementById('restoration-prompt-container');
        if (restorationContainer) restorationContainer.style.display = 'none';
    }

    handleAddQuest() {
        if (!this.questTypeSelect || !this.addQuestButton) return;
        const { stateAdapter } = this;
        const { ui: uiModule } = this.dependencies;

        const type = this.questTypeSelect.value;
        const notes = document.getElementById('new-quest-notes')?.value || '';
        const month = document.getElementById('quest-month')?.value || '';
        const year = document.getElementById('quest-year')?.value || '';

        // Get selected buffs from hidden input (card-based selection)
        const buffsSelect = document.getElementById('quest-buffs-select');
        const selectedBuffs = buffsSelect && buffsSelect.value ? JSON.parse(buffsSelect.value) : [];

        const selectedBookId = (this._addFormBookSelector?.getSelectedBookId()) || document.getElementById('new-quest-book-id')?.value?.trim() || null;
        const bookFromLibrary = selectedBookId ? stateAdapter.getBook(selectedBookId) : null;
        const book = bookFromLibrary?.title ?? '';
        const bookAuthor = bookFromLibrary?.author ?? '';

        if (this.editingQuestInfo) {
            this.handleUpdateQuest(type, month, year, book, bookAuthor, notes, selectedBuffs, selectedBookId);
        } else {
            if (!selectedBookId) {
                toast.error('Please select a book from the Library.');
                const container = document.getElementById('new-quest-book-selector-container');
                if (container) showFormError(container.closest('.form-row') || container, 'Please select a book from the Library.');
                return;
            }
            this.handleCreateQuest(type, month, year, book, bookAuthor, notes, selectedBuffs, selectedBookId, bookFromLibrary);
        }
    }

    handleUpdateQuest(type, month, year, book, bookAuthor, notes, selectedBuffs, selectedBookId = null) {
        const { stateAdapter } = this;
        const { ui: uiModule } = this.dependencies;

        const originalQuestList = characterState[this.resolveQuestListKey(this.editingQuestInfo.list)] || [];
        const originalQuest = originalQuestList[this.editingQuestInfo.index];
        if (!originalQuest) {
            this.resetQuestForm();
            return;
        }

        const formElements = {
            dungeonRoomSelect: this.dungeonRoomSelect,
            dungeonEncounterSelect: this.dungeonEncounterSelect,
            dungeonActionToggle: this.dungeonActionToggle,
            genreQuestSelect: this.genreQuestSelect,
            sideQuestSelect: this.sideQuestSelect,
            promptInput: document.getElementById('new-quest-prompt')
        };

        // Use BaseQuestHandler to determine the correct prompt
        const prompt = BaseQuestHandler.determinePromptForEdit(type, originalQuest, formElements, data);

        const questId = originalQuest.id || null;
        const previousBookId = originalQuest.bookId || null;
        if (selectedBookId && questId && selectedBookId !== previousBookId) {
            const linkRefusal = getQuestLinkRefusal(stateAdapter, selectedBookId, questId);
            if (linkRefusal) {
                toast.error(linkRefusal);
                return;
            }
            if (previousBookId) stateAdapter.unlinkQuestFromBook(previousBookId, questId);
            linkQuestToBookOrNotify(stateAdapter, selectedBookId, questId);
        }

        // Preserve restorationData if it exists (for restoration project quests)
        const updates = { month, year, type, prompt, book, bookAuthor, notes, buffs: selectedBuffs };
        if (type === '♣ Side Quest') {
            const selectedSideQuestId = this.sideQuestSelect?.value || null;
            const sideQuestData = selectedSideQuestId ? data.getSideQuest(selectedSideQuestId) : null;
            updates.sideQuestId = sideQuestData?.id || selectedSideQuestId || originalQuest.sideQuestId || null;
        } else {
            updates.sideQuestId = null;
        }
        if (selectedBookId !== undefined) updates.bookId = selectedBookId || null;
        if (originalQuest.restorationData) {
            // For restoration quests, also update restorationData from form selections
            if (type === '🔨 Restoration Project') {
                const wingId = this.restorationWingSelect?.value;
                const projectId = this.restorationProjectSelect?.value;
                if (wingId && projectId) {
                    const wing = data.wings?.[wingId];
                    const project = data.restorationProjects?.[projectId];
                    updates.restorationData = {
                        wingId: wingId,
                        wingName: wing?.name || '',
                        projectId: projectId,
                        projectName: project?.name || '',
                        cost: project?.cost || 0,
                        rewardType: project?.reward?.type || null,
                        rewardSuggestedItems: project?.reward?.suggestedItems || []
                    };
                } else {
                    // Preserve existing restorationData if form wasn't filled
                    updates.restorationData = originalQuest.restorationData;
                }
            } else {
                // Preserve restorationData for non-restoration quests (shouldn't happen, but be safe)
                updates.restorationData = originalQuest.restorationData;
            }
        }
        
        // Update the quest in the state
        stateAdapter.updateQuest(
            this.resolveQuestListKey(this.editingQuestInfo.list),
            this.editingQuestInfo.index,
            updates
        );

        // Re-render the appropriate list
        const renderMap = {
            activeAssignments: () => uiModule.renderActiveAssignments(),
            completedQuests: () => uiModule.renderCompletedQuests(),
            discardedQuests: () => uiModule.renderDiscardedQuests()
        };

        if (renderMap[this.editingQuestInfo.list]) {
            renderMap[this.editingQuestInfo.list]();
        }

        this.saveState();
        this.resetQuestForm();
    }

    handleCreateQuest(type, month, year, book, bookAuthor, notes, selectedBuffs, selectedBookId, bookFromLibrary) {
        const { stateAdapter } = this;
        const { ui: uiModule } = this.dependencies;

        try {
            const newQuestBookIdInput = document.getElementById('new-quest-book-id');
            if (newQuestBookIdInput) newQuestBookIdInput.value = selectedBookId || '';

            // Create form elements object for handler (book from library selector)
            const formElements = {
                monthInput: document.getElementById('quest-month'),
                yearInput: document.getElementById('quest-year'),
                bookIdInput: newQuestBookIdInput,
                bookSelectorContainer: document.getElementById('new-quest-book-selector-container'),
                bookTitleForQuest: bookFromLibrary?.title ?? book ?? '',
                bookAuthorForQuest: bookFromLibrary?.author ?? bookAuthor ?? '',
                notesInput: document.getElementById('new-quest-notes'),
                statusSelect: document.getElementById('new-quest-status'),
                buffsSelect: document.getElementById('quest-buffs-select'),
                backgroundSelect: this.keeperBackgroundSelect,
                wizardSchoolSelect: document.getElementById('wizardSchool'),
                promptInput: document.getElementById('new-quest-prompt'),
                dungeonRoomSelect: this.dungeonRoomSelect,
                dungeonEncounterSelect: this.dungeonEncounterSelect,
                dungeonActionToggle: this.dungeonActionToggle,
                genreQuestSelect: this.genreQuestSelect,
                sideQuestSelect: this.sideQuestSelect,
                restorationWingSelect: this.restorationWingSelect,
                restorationProjectSelect: this.restorationProjectSelect
            };

            // Get handler for quest type (pass getBook so handlers can propagate book page count to quests)
            const dataWithGetBook = {
                ...data,
                getBook: (bookId) => stateAdapter.getBook(bookId),
                rewardStateAdapter: stateAdapter
            };
            const handler = QuestHandlerFactory.getHandler(type, formElements, dataWithGetBook);

            // Clear any previous errors
            const questFormContainer = document.querySelector('.add-quest-form');
            if (questFormContainer) {
                clearFormError(questFormContainer);
                clearAllErrors(handler.getFieldMap());
            }

            // Validate form
            const validation = handler.validate();
            if (!validation.valid) {
                // Show inline errors
                if (questFormContainer && validation.errors) {
                    showErrors(validation.errors, handler.getFieldMap());
                } else {
                    showFormError(questFormContainer, validation.error || 'Please correct the errors below.');
                }
                return;
            }

            // Create quests
            const quests = handler.createQuests();
            
            // Validate quests were created
            if (!quests || !Array.isArray(quests) || quests.length === 0) {
                console.error('No quests created:', quests);
                const questFormContainer = document.querySelector('.add-quest-form');
                if (questFormContainer) {
                    showFormError(questFormContainer, 'Error: Failed to create quest. Please check your inputs.');
                }
                return;
            }
            
            // Add dateAdded and id to all new quests (Schema v3 / v5)
            const currentDate = new Date().toISOString();
            quests.forEach(quest => {
                if (quest && typeof quest === 'object') {
                    if (!quest.id) quest.id = generateQuestId();
                    quest.dateAdded = quest.dateAdded || currentDate;

                    // Preserve explicit tracker month/year from quest creation when present.
                    const explicitMonth = typeof quest.month === 'string' ? quest.month.trim() : '';
                    const explicitYear = typeof quest.year === 'string' ? quest.year.trim() : '';
                    if (explicitMonth && explicitYear) {
                        quest.month = explicitMonth;
                        quest.year = explicitYear;
                    } else {
                        const assignedQuest = assignQuestToPeriod(quest, PERIOD_TYPES.MONTHLY);
                        quest.month = assignedQuest.month;
                        quest.year = assignedQuest.year;
                    }
                }
            });
            
            // Validate quest structure (book can come from library so book or bookId required)
            quests.forEach((quest, idx) => {
                if (!quest || typeof quest !== 'object') {
                    console.error(`Invalid quest at index ${idx}:`, quest);
                    throw new Error(`Invalid quest structure at index ${idx}`);
                }
                if (!quest.type || !quest.month || !quest.year) {
                    console.error(`Quest missing required fields at index ${idx}:`, quest);
                    throw new Error(`Quest missing required fields at index ${idx}`);
                }
                if (!quest.book && !quest.bookId) {
                    console.error(`Quest missing book at index ${idx}:`, quest);
                    throw new Error(`Quest missing book at index ${idx}`);
                }
            });
            
            // One book, one quest: refuse the whole add before anything is stored.
            const linkRefusal = getBatchQuestLinkRefusal(stateAdapter, quests);
            if (linkRefusal) {
                toast.error(linkRefusal);
                return;
            }

            const status = formElements.statusSelect?.value || 'active';

            // Add quests to appropriate list and link each to its book (book-first)
            if (status === 'active') {
                stateAdapter.addActiveQuests(quests);
                quests.forEach(q => { if (q.bookId && q.id) linkQuestToBookOrNotify(stateAdapter, q.bookId, q.id); });
                uiModule.renderActiveAssignments();
            } else if (status === 'completed') {
                // Track if this is a new book
                const bookName = trimOrEmpty(book);
                const isNewBook = bookName && this.completedBooksSet && !this.completedBooksSet.has(bookName);

                // Calculate and add blueprint rewards to quests before storing
                quests.forEach(quest => {
                    applyBlueprintRewardToQuest(quest);
                });

                // Handle restoration project completion BEFORE adding to completed history.
                // If blueprint spend fails, we should not add the quest to completed.
                for (const quest of quests) {
                    const restorationSuccess = this.handleRestorationProjectCompletion(quest);
                    if (!restorationSuccess) {
                        // Nothing was added yet; abort without saving/resetting the form.
                        return;
                    }
                }

                // Add to completed quests and link each to its book (book-first)
                stateAdapter.addCompletedQuests(quests);
                quests.forEach(q => { if (q.bookId && q.id) linkQuestToBookOrNotify(stateAdapter, q.bookId, q.id); });
                quests.forEach(quest => {
                    // Award blueprints to state (currency)
                    this.awardBlueprintsForQuest(quest);
                    this.spendUseCountBuffsForQuest(quest);
                    // The Exchange's register: strike the country off, once ever.
                    if (quest.branchCountry) {
                        stateAdapter.addClaimedCountry(quest.branchCountry);
                    }
                    if (this.updateCurrency) this.updateCurrency(quest.rewards);
                });

                // Adding a quest as already completed does not complete its book; that happens from the
                // quest card's Complete button or the Library tab ✓ (bookCompletionFlow.js).

                uiModule.renderCompletedQuests();
                const wearableSlotsInput = document.getElementById('wearable-slots');
                const nonWearableSlotsInput = document.getElementById('non-wearable-slots');
                const familiarSlotsInput = document.getElementById('familiar-slots');
                uiModule.renderLoadout(wearableSlotsInput, nonWearableSlotsInput, familiarSlotsInput);
                
                // Render passive equipment if restoration project was completed
                if (quests.some(q => q.type === '🔨 Restoration Project') && uiModule.renderPassiveEquipment) {
                    uiModule.renderPassiveEquipment();
                }
            }

            this.saveState();
            this.resetQuestForm();
        } catch (error) {
            console.error('Error adding quest:', error);
            const questFormContainer = document.querySelector('.add-quest-form');
            if (questFormContainer) {
                showFormError(questFormContainer, `Error adding quest: ${error.message}`);
            }
        }
    }

    /**
     * Handle quest-related clicks - called from main delegated handler
     */
    handleClick(target) {
        const { stateAdapter } = this;
        const { ui: uiModule } = this.dependencies;

        if (target.classList.contains('activate-ability-btn')) {
            this.handleActivateAbility(target);
            return true;
        }

        const sourceId = target.dataset.sourceId;
        if (sourceId && typeof sourceId === 'string') {
            if (target.classList.contains('mark-quest-draw-helper-used-btn')) {
                const cadence = target.dataset.cadence || undefined;
                stateAdapter.markQuestDrawHelperUsed(sourceId, cadence ? { cadence } : {});
                if (uiModule.renderQuestDrawHelpers) uiModule.renderQuestDrawHelpers();
                this.saveState();
                return true;
            }
            if (target.classList.contains('undo-quest-draw-helper-used-btn')) {
                stateAdapter.undoQuestDrawHelperUsed(sourceId);
                if (uiModule.renderQuestDrawHelpers) uiModule.renderQuestDrawHelpers();
                this.saveState();
                return true;
            }
        }

        if (!target.dataset.index) return false;

        const index = parseInt(target.dataset.index || '0', 10);

        if (target.classList.contains('complete-quest-btn')) {
            this.handleCompleteQuest(index);
            return true;
        }

        if (target.classList.contains('discard-quest-btn')) {
            const questToMove = stateAdapter.removeQuest(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, index);
            if (!questToMove) return true;

            stateAdapter.addDiscardedQuests(questToMove);
            uiModule.renderActiveAssignments();
            uiModule.renderDiscardedQuests();
            this.saveState();
            return true;
        }

        if (target.classList.contains('restore-quest-btn')) {
            const questToRestore = stateAdapter.moveQuest(
                STORAGE_KEYS.DISCARDED_QUESTS,
                index,
                STORAGE_KEYS.ACTIVE_ASSIGNMENTS
            );
            if (questToRestore) {
                uiModule.renderActiveAssignments();
                uiModule.renderDiscardedQuests();
                this.saveState();
            }
            return true;
        }

        if (target.classList.contains('delete-btn')) {
            const list = target.dataset.list;
            const storageKey = this.resolveQuestListKey(list);
            
            if (storageKey === STORAGE_KEYS.ACTIVE_ASSIGNMENTS) {
                stateAdapter.removeQuest(storageKey, index);
                uiModule.renderActiveAssignments();
            } else if (storageKey === STORAGE_KEYS.COMPLETED_QUESTS) {
                stateAdapter.removeQuest(storageKey, index);
                uiModule.renderCompletedQuests();
            } else if (storageKey === STORAGE_KEYS.DISCARDED_QUESTS) {
                stateAdapter.removeQuest(storageKey, index);
                uiModule.renderDiscardedQuests();
            }
            this.saveState();
            return true;
        }

        if (target.classList.contains('edit-quest-btn')) {
            this.handleEditQuest(target);
            return true;
        }

        return false;
    }

    getActivationPeriod() {
        const monthEl = document.getElementById('quest-month');
        const yearEl = document.getElementById('quest-year');
        if (!monthEl || !yearEl) {
            const now = new Date();
            const monthNames = [
                'January', 'February', 'March', 'April', 'May', 'June',
                'July', 'August', 'September', 'October', 'November', 'December'
            ];
            return {
                month: monthNames[now.getMonth()],
                year: String(now.getFullYear())
            };
        }
        return {
            month: monthEl.value?.trim?.() || '',
            year: yearEl.value?.trim?.() || ''
        };
    }

    handleActivateAbility(target) {
        const { stateAdapter } = this;
        const { ui: uiModule } = this.dependencies;
        const action = target.dataset.action || '';
        const sourceType = target.dataset.sourceType || '';
        const sourceId = target.dataset.sourceId || '';
        const cooldown = target.dataset.cooldown || '';
        const abilityName = target.dataset.abilityName || 'Ability';
        const cooldownKey = `${sourceType}:${sourceId}`;
        const period = this.getActivationPeriod();
        if (cooldown === 'monthly' && (!period.month || !period.year)) {
            toast.warning('Set Month and Year in the Quests monthly tracker before using monthly activated abilities.');
            return;
        }

        if (
            cooldown === 'monthly' &&
            typeof stateAdapter.isCooldownAvailable === 'function' &&
            !stateAdapter.isCooldownAvailable(cooldownKey, period.month, period.year)
        ) {
            toast.info(`${abilityName} is already used for ${period.month} ${period.year}.`);
            return;
        }

        let success = false;
        const xpCurrentInput = document.getElementById('xp-current');

        if (action === 'complete_two_quests_one_book') {
            const currentSchool = document.getElementById('wizardSchool')?.value || '';
            if (sourceType !== 'school' || sourceId !== 'Evocation' || currentSchool !== 'Evocation') {
                toast.error('Evocation activation is only available when your selected school is Evocation.');
                return;
            }

            const completedQuests = stateAdapter.getCompletedQuests?.() || [];
            const bookOptions = [];
            const seenBookIds = new Set();
            const seenLegacyBooks = new Set();
            completedQuests.forEach((quest) => {
                if (!quest || typeof quest !== 'object') return;
                const bookId = typeof quest.bookId === 'string' && quest.bookId.trim() ? quest.bookId.trim() : null;
                const linkedBook = bookId && typeof stateAdapter.getBook === 'function' ? stateAdapter.getBook(bookId) : null;
                const title = linkedBook?.title || (typeof quest.book === 'string' ? quest.book.trim() : '');
                if (!title) return;
                const author = linkedBook?.author || (typeof quest.bookAuthor === 'string' ? quest.bookAuthor.trim() : '');
                if (bookId) {
                    if (seenBookIds.has(bookId)) return;
                    seenBookIds.add(bookId);
                } else {
                    const key = `${title}::${author}`;
                    if (seenLegacyBooks.has(key)) return;
                    seenLegacyBooks.add(key);
                }
                bookOptions.push({
                    bookId,
                    title,
                    author
                });
            });

            if (!bookOptions.length) {
                toast.error('Complete at least one quest with a book before using Evocation.');
                return;
            }

            const activeQuests = stateAdapter.getActiveAssignments?.() || [];
            if (!activeQuests.length) {
                toast.error('No active quests available for Evocation to complete.');
                return;
            }

            const bookPromptLines = bookOptions.map((bookOption, idx) =>
                `${idx + 1}. ${bookOption.title}${bookOption.author ? ` — ${bookOption.author}` : ''}`
            );
            const selectedBookRaw = window.prompt(
                `Evocation: choose a completed book\n${bookPromptLines.join('\n')}`,
                '1'
            );
            if (selectedBookRaw == null) {
                toast.info('Evocation activation cancelled.');
                return;
            }
            const selectedBookIndex = Number.parseInt(String(selectedBookRaw).trim(), 10) - 1;
            if (
                !Number.isInteger(selectedBookIndex) ||
                selectedBookIndex < 0 ||
                selectedBookIndex >= bookOptions.length
            ) {
                toast.error(`Choose a valid book number (1-${bookOptions.length}).`);
                return;
            }
            const selectedBook = bookOptions[selectedBookIndex];

            const questPromptLines = activeQuests.map((quest, idx) => {
                const type = quest?.type || 'Quest';
                const prompt = quest?.prompt || '(No prompt)';
                return `${idx + 1}. ${type} — ${prompt}`;
            });
            const selectedQuestRaw = window.prompt(
                `Evocation: choose an active quest to complete with "${selectedBook.title}"\n${questPromptLines.join('\n')}`,
                '1'
            );
            if (selectedQuestRaw == null) {
                toast.info('Evocation activation cancelled.');
                return;
            }
            const selectedQuestIndex = Number.parseInt(String(selectedQuestRaw).trim(), 10) - 1;
            if (
                !Number.isInteger(selectedQuestIndex) ||
                selectedQuestIndex < 0 ||
                selectedQuestIndex >= activeQuests.length
            ) {
                toast.error(`Choose a valid quest number (1-${activeQuests.length}).`);
                return;
            }

            const selectedQuest = activeQuests[selectedQuestIndex];
            const beforeCompletedCount = (stateAdapter.getCompletedQuests?.() || []).length;

            const updates = {
                book: selectedBook.title,
                bookAuthor: selectedBook.author || ''
            };
            if (selectedBook.bookId) {
                updates.bookId = selectedBook.bookId;
            }
            const linkBook = Boolean(
                selectedBook.bookId &&
                selectedQuest?.id &&
                typeof stateAdapter.linkQuestToBook === 'function'
            );
            // Evocation grants this book its second quest (still capped at two); it pays the $10 base.
            const evocationLink = { allowSecondLink: true };
            if (linkBook) {
                const linkRefusal = getQuestLinkRefusal(stateAdapter, selectedBook.bookId, selectedQuest.id, evocationLink);
                if (linkRefusal) {
                    toast.error(linkRefusal);
                    return;
                }
            }
            const previousBookId = selectedQuest?.bookId || null;
            if (linkBook && previousBookId && previousBookId !== selectedBook.bookId) {
                stateAdapter.unlinkQuestFromBook(previousBookId, selectedQuest.id);
            }
            stateAdapter.updateQuest(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, selectedQuestIndex, updates);
            if (linkBook) {
                linkQuestToBookOrNotify(stateAdapter, selectedBook.bookId, selectedQuest.id, evocationLink);
            }

            this.handleCompleteQuest(selectedQuestIndex);
            const afterCompletedCount = (stateAdapter.getCompletedQuests?.() || []).length;
            if (afterCompletedCount <= beforeCompletedCount) {
                toast.error('Evocation activation failed to complete a quest.');
                return;
            }

            toast.success(`Evocation activated: completed 1 additional quest using "${selectedBook.title}".`);
            success = true;
        } else if (action === 'transmute_currency') {
            const { blueprints, dollars } = GAME_CONFIG.activations.transmutation;
            const directionRaw = window.prompt(
                `Transmute (once per month):\n1 = ${blueprints} Dusty Blueprints -> $${dollars}\n2 = $${dollars} -> ${blueprints} Dusty Blueprints`,
                '1'
            );
            const direction = (directionRaw || '').trim();
            if (direction === '1') {
                if (!stateAdapter.spendDustyBlueprints(blueprints)) {
                    toast.error(`Not enough Dusty Blueprints (need ${blueprints}).`);
                    return;
                }
                stateAdapter.addFunds(dollars);
                toast.success(`Transmuted ${blueprints} Dusty Blueprints into $${dollars}.`);
            } else if (direction === '2') {
                const balanceCents = stateAdapter.getFundBalanceCents();
                if (balanceCents < dollars * 100) {
                    toast.error(`Not enough in your Fund (need $${dollars}).`);
                    return;
                }
                stateAdapter.setFundBalanceCents(balanceCents - dollars * 100);
                stateAdapter.addDustyBlueprints(blueprints);
                toast.success(`Transmuted $${dollars} into ${blueprints} Dusty Blueprints.`);
            } else {
                toast.info('Transmutation cancelled.');
                return;
            }
            const dustyBlueprintsInput = document.getElementById('dustyBlueprints');
            if (dustyBlueprintsInput) dustyBlueprintsInput.value = String(stateAdapter.getDustyBlueprints());
            success = true;
        } else if (action === 'sacrifice_xp_for_currency') {
            const { xpCost, dollars } = GAME_CONFIG.activations.philosophersStone;
            const currentXp = parseIntOr(xpCurrentInput?.value, 0);
            if (currentXp < xpCost) {
                toast.error(`Not enough XP (need ${xpCost}).`);
                return;
            }
            if (xpCurrentInput) xpCurrentInput.value = String(currentXp - xpCost);
            stateAdapter.addFunds(dollars);
            if (uiModule.updateXpProgressBar) uiModule.updateXpProgressBar();
            toast.success(`Philosopher's Stone activated: -${xpCost} XP, +$${dollars}.`);
            success = true;
        } else if (action === 'claim_dollar_bonus') {
            // Player-judged monthly bonus (e.g. Grand Dispelling: a completed book over 500 pages).
            // The amount comes from the ability's effect JSON via the button's data-dollars.
            const dollars = Number(target.dataset.dollars) || 0;
            if (dollars <= 0) {
                toast.error(`${abilityName} has no dollar amount configured.`);
                return;
            }
            stateAdapter.addFunds(dollars);
            toast.success(`${abilityName} claimed: +$${dollars}.`);
            success = true;
        } else {
            toast.success(`${abilityName} activated. Apply its effect to the relevant quest flow now.`);
            success = true;
        }

        if (!success) {
            return;
        }

        if (cooldown === 'monthly' && typeof stateAdapter.consumeCooldown === 'function') {
            stateAdapter.consumeCooldown(cooldownKey, period.month, period.year);
        }
        if (uiModule.renderActivatedAbilities) {
            uiModule.renderActivatedAbilities();
        }
        this.saveState();
    }

    handleCompleteQuest(index) {
        const { stateAdapter } = this;
        const { ui: uiModule } = this.dependencies;

        const questToMove = stateAdapter.removeQuest(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, index);
        if (!questToMove) return;

        // Validate that quest has a book (linked or legacy title) before completing
        const bookName = trimOrEmpty(
            questToMove.bookId ? (stateAdapter.getBook(questToMove.bookId)?.title ?? questToMove.book) : questToMove.book
        );
        if (!bookName) {
            // Restore quest to active assignments
            stateAdapter.addActiveQuests(questToMove, { skipQuestDraftedEffects: true });
            uiModule.renderActiveAssignments();
            this.saveState();
            toast.error('Please link a book to this quest before completing it. Quests without books will not count towards monthly totals.');
            return;
        }

        // Propagate book page count to quest so page-count-aware buffs (e.g. Bookwyrm's Scale) apply correctly
        BaseQuestHandler.enrichQuestWithBookPageCount(questToMove, (id) => stateAdapter.getBook(id));

        // Use the BaseQuestHandler helper to finalize rewards
        const background = this.keeperBackgroundSelect?.value || '';
        const wizardSchoolSelect = document.getElementById('wizardSchool');
        const wizardSchool = wizardSchoolSelect?.value || '';
        const completedQuest = BaseQuestHandler.completeActiveQuest(questToMove, background, wizardSchool, stateAdapter);
        
        // Set dateCompleted (Schema v3)
        completedQuest.dateCompleted = new Date().toISOString();
        // Ensure dateAdded is set if it wasn't already (for quests created before Schema v3)
        if (!completedQuest.dateAdded) {
            completedQuest.dateAdded = completedQuest.dateCompleted; // Use completion date as fallback
        }
        
        // Preserve the quest's original reading period when already set.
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

        // Ensure quest has an id so book link can be stored (e.g. legacy or addActiveQuests-added quests)
        if (!completedQuest.id) {
            completedQuest.id = generateQuestId();
        }

        // Calculate and add blueprints to rewards BEFORE storing the quest
        applyBlueprintRewardToQuest(completedQuest);

        // Handle restoration project completion BEFORE moving quest to completed history.
        // This prevents inconsistent state if blueprint spend fails (e.g., player spent blueprints elsewhere).
        const restorationSuccess = this.handleRestorationProjectCompletion(completedQuest);
        if (!restorationSuccess) {
            // Roll back: restore quest to active queue and exit without adding to completed.
            stateAdapter.addActiveQuests(questToMove, { skipQuestDraftedEffects: true });
            uiModule.renderActiveAssignments();
            this.saveState();
            return;
        }

        // Ensure the completed quest is linked to its book for cascade / synergy logic
        // (A legacy quest whose book already holds its quota keeps its bookId; the refusal is shown.)
        if (completedQuest.bookId && completedQuest.id && typeof stateAdapter.linkQuestToBook === 'function') {
            linkQuestToBookOrNotify(stateAdapter, completedQuest.bookId, completedQuest.id);
        }

        // Snapshot book cover onto quest so archive "Cover" toggle shows it even if the book is later removed
        if (completedQuest.bookId && typeof stateAdapter.getBook === 'function') {
            const book = stateAdapter.getBook(completedQuest.bookId);
            const cover = book && ((typeof book.cover === 'string' && book.cover.trim()) ? book.cover : ((typeof book.coverUrl === 'string' && book.coverUrl.trim()) ? book.coverUrl : null));
            if (cover) completedQuest.coverUrl = cover;
        }

        // Add to completed quests (wrap in array for consistency)
        stateAdapter.addCompletedQuests([completedQuest]);

        // Award blueprints to state (currency)
        this.awardBlueprintsForQuest(completedQuest);
        this.spendUseCountBuffsForQuest(completedQuest);
        // The Exchange's register: strike the country off, once ever.
        if (completedQuest.branchCountry) {
            stateAdapter.addClaimedCountry(completedQuest.branchCountry);
        }
        
        // Display calculation receipt if available
        if (completedQuest.receipt && uiModule.displayCalculationReceipt) {
            uiModule.displayCalculationReceipt(
                completedQuest.receipt,
                completedQuest.type,
                completedQuest.prompt
            );
        }
        
        // Update currency with finalized rewards
        if (this.updateCurrency) {
            this.updateCurrency(completedQuest.rewards);
            
            // Auto-detect temporary buffs from quest notes or reward text
            // Check quest notes for temporary buff names
            if (completedQuest.notes) {
                this.autoDetectTemporaryBuffsFromText(completedQuest.notes);
            }
            
            // For dungeon completion rewards, check the reward text
            if (completedQuest.type === '♠ Dungeon Crawl' && completedQuest.prompt) {
                // Try to extract dungeon completion reward info from notes or check all possible rewards
                // This is a fallback - the main detection happens in updateCurrency
            }
        }
        
        const wearableSlotsInput = document.getElementById('wearable-slots');
        const nonWearableSlotsInput = document.getElementById('non-wearable-slots');
        const familiarSlotsInput = document.getElementById('familiar-slots');
        uiModule.renderLoadout(wearableSlotsInput, nonWearableSlotsInput, familiarSlotsInput);
        
        // Render passive equipment if restoration project was completed
        if (completedQuest.type === '🔨 Restoration Project' && uiModule.renderPassiveEquipment) {
            uiModule.renderPassiveEquipment();
        }

        // Completing the quest completes its book (#190): book XP, monthly count, curriculum, series, library read.
        this.completeQuestBook(completedQuest, bookName);

        uiModule.renderActiveAssignments();
        uiModule.renderCompletedQuests();
        
        // Re-render tables on dungeons/quests pages if they exist
        this.reRenderTablesIfNeeded();
        
        this.saveState();
    }
    
    /**
     * Complete the book a just-completed quest was read for, through the shared book-completion
     * routine (character-sheet/bookCompletionFlow.js), the same one the Library tab ✓ uses.
     * - Linked book record not yet completed: complete it (its other active quests cascade).
     * - Linked book record already completed: nothing; it was paid when it was completed.
     * - No book record (legacy title-only quest): pay the book by title, once a month.
     * @param {Object} quest - The completed quest
     * @param {string} bookName - The quest's book title
     */
    completeQuestBook(quest, bookName) {
        const { stateAdapter } = this;
        const { completeBook, payBookCompletion } = this.dependencies;
        const book = quest.bookId && typeof stateAdapter.getBook === 'function'
            ? stateAdapter.getBook(quest.bookId)
            : null;
        if (book) {
            if (book.status !== 'completed' && completeBook) completeBook(book.id);
            return;
        }
        if (bookName && payBookCompletion) {
            payBookCompletion({ title: bookName, pageCount: quest.pageCount, pageCountRaw: quest.pageCountRaw });
        }
    }

    /**
     * Award the quest's Dusty Blueprints to the wallet.
     *
     * Reads the resolved total off the quest rather than recomputing it: every call site
     * runs applyBlueprintRewardToQuest() first, which folds the catalog base together with
     * pipeline-granted Blueprints from equipped and passive items.
     *
     * @param {Object} quest - Quest already passed through applyBlueprintRewardToQuest()
     * @returns {number} Amount awarded
     */
    awardBlueprintsForQuest(quest) {
        const { stateAdapter } = this;
        const amount = Number(quest?.rewards?.blueprints) || 0;

        if (amount > 0) {
            stateAdapter.addDustyBlueprints(amount);
        }

        return amount;
    }

    /**
     * Spend one use of each use-count temporary buff (Enchanted Focus, Story Surge, ...) that
     * paid on this completed quest. Call once per completed quest, after its rewards are final.
     * @param {Object} quest - Completed quest with its bonus cards in `buffs`
     */
    spendUseCountBuffsForQuest(quest) {
        const { stateAdapter } = this;
        if (typeof stateAdapter.consumeUseCountBuffsForQuest !== 'function') return;
        const { changed } = stateAdapter.consumeUseCountBuffsForQuest(
            quest?.buffs || [],
            name => data.getTemporaryBuffData(name)?.useCount || 0
        );
        if (!changed) return;
        const { ui: uiModule } = this.dependencies;
        if (uiModule.renderTemporaryBuffs) uiModule.renderTemporaryBuffs();
        if (uiModule.updateQuestBuffsDropdown) {
            uiModule.updateQuestBuffsDropdown(
                document.getElementById('wearable-slots'),
                document.getElementById('non-wearable-slots'),
                document.getElementById('familiar-slots')
            );
        }
    }

    /**
     * Run full completion flow for a quest that was moved to completed by markBookComplete.
     * Recalculates rewards, receipt, runs restoration if needed, updates the quest in completed list,
     * shows receipt, applies currency, and updates counters.
     * @param {Object} quest - Quest already in completed list (minimal, with dateCompleted)
     * @returns {Object|null} The finalized completed quest, or null
     */
    completeMovedQuestFromBook(quest) {
        const { stateAdapter } = this;
        const { ui: uiModule } = this.dependencies;
        const getQuestSignature = (candidate) => {
            if (!candidate || typeof candidate !== 'object') return '';
            const normalize = (value) => (value == null ? '' : String(value));
            return [
                normalize(candidate.type),
                normalize(candidate.prompt),
                normalize(candidate.bookId),
                normalize(candidate.book),
                normalize(candidate.month),
                normalize(candidate.year),
                normalize(candidate.dateCompleted),
                normalize(candidate.restorationData?.projectId)
            ].join('|');
        };
        const findCompletedQuestIndex = (candidate) => {
            const completedList = stateAdapter.getCompletedQuests() || [];
            const byReference = completedList.findIndex(q => q === candidate);
            if (byReference >= 0) return byReference;

            const candidateId = candidate && candidate.id != null ? String(candidate.id).trim() : '';
            if (candidateId) {
                const byId = completedList.findIndex(q => q && q.id != null && String(q.id).trim() === candidateId);
                if (byId >= 0) return byId;
            }

            const signature = getQuestSignature(candidate);
            if (!signature) return -1;
            return completedList.findIndex(q => getQuestSignature(q) === signature);
        };

        // Propagate book page count to quest so page-count-aware buffs apply correctly
        BaseQuestHandler.enrichQuestWithBookPageCount(quest, (id) => stateAdapter.getBook(id));

        const background = this.keeperBackgroundSelect?.value || '';
        const wizardSchoolSelect = document.getElementById('wizardSchool');
        const wizardSchool = wizardSchoolSelect?.value || '';
        const completedQuest = BaseQuestHandler.completeActiveQuest(quest, background, wizardSchool, stateAdapter);

        completedQuest.dateCompleted = quest.dateCompleted || new Date().toISOString();
        if (!completedQuest.dateAdded) {
            completedQuest.dateAdded = completedQuest.dateCompleted;
        }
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
        if (!completedQuest.id) {
            completedQuest.id = generateQuestId();
        }

        applyBlueprintRewardToQuest(completedQuest);

        const restorationSuccess = this.handleRestorationProjectCompletion(completedQuest);
        if (!restorationSuccess) {
            const idx = findCompletedQuestIndex(quest);
            if (idx >= 0) {
                const restored = stateAdapter.removeQuest(STORAGE_KEYS.COMPLETED_QUESTS, idx);
                if (restored) stateAdapter.addActiveQuests(restored, { skipQuestDraftedEffects: true });
            }
            return null; // Exit without receipt, currency, or counters so no duplicate rewards
        }

        // Snapshot book cover so archive "Cover" toggle shows it even if the book is later removed
        if (completedQuest.bookId && typeof stateAdapter.getBook === 'function') {
            const book = stateAdapter.getBook(completedQuest.bookId);
            const cover = book && ((typeof book.cover === 'string' && book.cover.trim()) ? book.cover : ((typeof book.coverUrl === 'string' && book.coverUrl.trim()) ? book.coverUrl : null));
            if (cover) completedQuest.coverUrl = cover;
        }

        const idx = findCompletedQuestIndex(quest);
        if (idx >= 0) {
            stateAdapter.updateQuest(STORAGE_KEYS.COMPLETED_QUESTS, idx, completedQuest);
        }

        this.awardBlueprintsForQuest(completedQuest);
        this.spendUseCountBuffsForQuest(completedQuest);
        // The Exchange's register: strike the country off, once ever.
        if (completedQuest.branchCountry) {
            stateAdapter.addClaimedCountry(completedQuest.branchCountry);
        }

        if (completedQuest.receipt && uiModule.displayCalculationReceipt) {
            uiModule.displayCalculationReceipt(
                completedQuest.receipt,
                completedQuest.type,
                completedQuest.prompt
            );
        }
        if (this.updateCurrency) {
            this.updateCurrency(completedQuest.rewards);
        }

        // The book itself is paid once by the book-completion routine that moved this quest (bookCompletionFlow.js).

        const wearableSlotsInput = document.getElementById('wearable-slots');
        const nonWearableSlotsInput = document.getElementById('non-wearable-slots');
        const familiarSlotsInput = document.getElementById('familiar-slots');
        if (uiModule.renderLoadout && wearableSlotsInput && nonWearableSlotsInput && familiarSlotsInput) {
            uiModule.renderLoadout(wearableSlotsInput, nonWearableSlotsInput, familiarSlotsInput);
        }
        if (completedQuest.type === '🔨 Restoration Project' && uiModule.renderPassiveEquipment) {
            uiModule.renderPassiveEquipment();
        }

        return completedQuest;
    }

    /**
     * Handle restoration project completion
     * Spends blueprints and marks the project as completed
     * @param {Object} quest - The completed quest
     */
    handleRestorationProjectCompletion(quest) {
        if (quest.type !== '🔨 Restoration Project') return true;
        
        const { stateAdapter } = this;
        
        // Get project ID and cost from restorationData
        const projectId = quest.restorationData?.projectId;
        const cost = quest.restorationData?.cost || 0;
        
        if (!projectId) return true;
        
        // Get project data to process reward
        const project = data.restorationProjects?.[projectId];
        if (!project) return true;
        
        // Check if player has enough blueprints BEFORE processing completion
        if (cost > 0) {
            const currentBlueprints = stateAdapter.getDustyBlueprints();
            if (currentBlueprints < cost) {
                // Don't complete the project if player doesn't have enough blueprints
                const needed = cost - currentBlueprints;
                toast.error(`Cannot complete restoration project: You need ${needed} more Dusty Blueprints. (Cost: ${cost}, You have: ${currentBlueprints})`);
                return false;
            }
            
            // Spend blueprints for the project cost
            const success = stateAdapter.spendDustyBlueprints(cost);
            if (!success) {
                // This shouldn't happen if we checked above, but handle it just in case
                toast.error(`Cannot complete restoration project: Failed to spend ${cost} Dusty Blueprints.`);
                return false;
            }
            
            // Update the blueprints display in the UI
            const dustyBlueprintsInput = document.getElementById('dustyBlueprints');
            if (dustyBlueprintsInput) {
                dustyBlueprintsInput.value = stateAdapter.getDustyBlueprints();
            }
        }
        
        // Mark project as completed in restoration state
        stateAdapter.completeRestorationProject(projectId);
        
        // Process reward (create passive slot, etc.)
        const reward = this.processRestorationProjectReward(projectId, project.reward);

        // Check wing completion (Quest completion path previously didn't trigger wing completion)
        // Determine wingId (prefer project data, fall back to quest restorationData)
        const wingId = String(project.wingId || quest.restorationData?.wingId || '');
        if (wingId && !stateAdapter.isWingCompleted(wingId)) {
            const wingProjectIds = Object.entries(data.restorationProjects || {})
                .filter(([_, p]) => String(p.wingId) === wingId)
                .map(([id]) => id);

            const allWingProjectsComplete = wingProjectIds.length > 0 &&
                wingProjectIds.every(id => stateAdapter.isRestorationProjectCompleted(id));

            if (allWingProjectsComplete) {
                stateAdapter.completeWing(wingId);

                // Award wing completion rewards (currency) if hook available
                const { xp, dollars } = GAME_CONFIG.restoration.wingCompletionRewards;
                if (this.updateCurrency) {
                    this.updateCurrency({ xp, dollars, items: [] });
                }

                // Notify
                this.showRewardNotification(`Wing Restored! +${xp} XP, +$${dollars}`);
            }
        }
        
        // Show reward notification
        if (reward) {
            const rewardText = this.getRestorationRewardText(reward);
            this.showRewardNotification(`Restoration Project Complete! ${rewardText}`);
        }

        return true;
    }

    /**
     * Process restoration project reward (create passive slots, etc.)
     * @param {string} projectId - Project ID
     * @param {Object} reward - Reward configuration
     * @returns {Object} Processed reward details
     */
    processRestorationProjectReward(projectId, reward) {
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
     * Get human-readable reward text for restoration projects
     * @param {Object} reward - Processed reward object
     * @returns {string} Reward description
     */
    getRestorationRewardText(reward) {
        if (!reward) return 'Unknown reward';
        
        switch (reward.type) {
            case 'passiveItemSlot':
                return 'Unlocked a display slot';
            case 'passiveFamiliarSlot':
                return 'Unlocked an adoption slot';
            case 'special':
                return reward.description || 'Special reward';
            default:
                return 'Reward unlocked';
        }
    }

    /**
     * Show a reward notification
     * @param {string} message - Notification message
     */
    showRewardNotification(message) {
        toast.success(message, 5000); // 5 second duration for rewards
        console.log('Reward:', message);
    }

    /**
     * Re-render tables on dungeons/quests pages after quest completion
     */
    reRenderTablesIfNeeded() {
        // Check if we're on dungeons or quests page by looking for table containers
        const dungeonRoomsTable = document.getElementById('dungeon-rooms-table');
        const sideQuestsTable = document.getElementById('side-quests-table');
        
        // Import and call initializeTables if tables exist
        if (dungeonRoomsTable || sideQuestsTable) {
            import('../table-renderer.js').then(module => {
                if (module.initializeTables) {
                    module.initializeTables();
                }
            }).catch(err => {
                console.warn('Failed to re-render tables:', err);
            });
        }
    }

    /**
     * Auto-detect and add temporary buffs from text (e.g., quest notes or reward descriptions)
     */
    autoDetectTemporaryBuffsFromText(text) {
        const { stateAdapter } = this;
        const { ui: uiModule } = this.dependencies;
        
        if (!text || !data.temporaryBuffs) return;
        
        for (const [buffName, buffData] of Object.entries(data.temporaryBuffs)) {
            // Check if text contains the buff name (case-insensitive)
            if (text.toLowerCase().includes(buffName.toLowerCase())) {
                // Check if buff is already added
                const existingBuffs = stateAdapter.getTemporaryBuffs();
                const alreadyAdded = existingBuffs.some(buff => buff.name === buffName && buff.status === 'active');
                if (!alreadyAdded) {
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

                    if (uiModule) {
                        uiModule.renderTemporaryBuffs();
                        const wearableSlotsInput = document.getElementById('wearable-slots');
                        const nonWearableSlotsInput = document.getElementById('non-wearable-slots');
                        const familiarSlotsInput = document.getElementById('familiar-slots');
                        uiModule.updateQuestBuffsDropdown(wearableSlotsInput, nonWearableSlotsInput, familiarSlotsInput);
                    }
                    this.saveState();
                }
            }
        }
    }

    handleEditQuest(target) {
        const list = target.dataset.list;
        const index = parseInt(target.dataset.index, 10);
        const storageKey = this.resolveQuestListKey(list);
        const questList = characterState[storageKey] || [];
        const quest = questList[index];
        if (!quest) return;

        // Set editing state
        this.editingQuestInfo = { list, index };

        // Populate drawer fields
        this.populateQuestEditDrawer(quest);

        // Open drawer
        this.openQuestEditDrawer(quest);
    }

    populateQuestEditDrawer(quest) {
        // Get drawer elements
        const headerTitle = document.getElementById('quest-edit-header-title');
        const monthInput = document.getElementById('edit-quest-month');
        const yearInput = document.getElementById('edit-quest-year');
        const typeSelect = document.getElementById('edit-quest-type');
        const statusDisplay = document.getElementById('edit-quest-status-display');
        const promptDisplay = document.getElementById('edit-quest-prompt-display');
        const promptSection = document.getElementById('edit-quest-prompt-section');
        const legacyBookDisplay = document.getElementById('edit-quest-legacy-book-display');
        const editBookSelectorContainer = document.getElementById('edit-quest-book-selector-container');
        const notesInput = document.getElementById('edit-quest-notes');
        const buffsSelect = document.getElementById('edit-quest-buffs-select');

        const getStatusText = () => {
            const list = this.editingQuestInfo?.list;
            if (list === 'completedQuests' || list === 'completed') return 'Completed';
            if (list === 'discardedQuests' || list === 'discarded') return 'Discarded';
            return 'Active';
        };

        // Set header title
        if (headerTitle) {
            const statusText = getStatusText();
            headerTitle.textContent = `Editing: ${quest.type || 'Quest'} - ${statusText}`;
        }

        // Populate basic fields
        if (monthInput) monthInput.value = quest.month || '';
        if (yearInput) {
            // Set the year value, and ensure it exists in the dropdown options
            const questYear = quest.year || '';
            if (questYear) {
                // Check if the year option exists in the dropdown
                const yearOption = Array.from(yearInput.options).find(opt => opt.value === questYear);
                if (!yearOption) {
                    // Add the year option if it doesn't exist (for older quests with years before 2025)
                    const opt = document.createElement('option');
                    opt.value = questYear;
                    opt.textContent = questYear;
                    yearInput.appendChild(opt);
                }
            }
            yearInput.value = questYear;
        }
        // Date completed (read-only): when the quest was actually completed (separate from reading period month/year)
        const dateCompletedDisplay = document.getElementById('edit-quest-date-completed-display');
        if (dateCompletedDisplay) {
            if (quest.dateCompleted) {
                const d = new Date(quest.dateCompleted);
                dateCompletedDisplay.textContent = !isNaN(d.getTime())
                    ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                    : '—';
            } else {
                dateCompletedDisplay.textContent = '—';
            }
        }
        if (typeSelect) typeSelect.value = quest.type || '';
        if (notesInput) notesInput.value = quest.notes || '';

        // Book: legacy read-only display or library book selector
        if (legacyBookDisplay) {
            if (!quest.bookId && (quest.book || quest.bookAuthor)) {
                legacyBookDisplay.style.display = 'block';
                legacyBookDisplay.textContent = [quest.book, quest.bookAuthor].filter(Boolean).join(' — ');
            } else {
                legacyBookDisplay.style.display = 'none';
                legacyBookDisplay.textContent = '';
            }
        }
        const editQuestBookIdInput = document.getElementById('edit-quest-book-id');
        if (editQuestBookIdInput) editQuestBookIdInput.value = quest.bookId || '';
        if (this._editDrawerBookSelector) this._editDrawerBookSelector.destroy();
        if (editBookSelectorContainer && this.stateAdapter.getBooks) {
            this._editDrawerBookSelector = createBookSelector(editBookSelectorContainer, this.stateAdapter, {
                ...this._bookSelectorLibraryOptions(),
                selectedBookId: quest.bookId || null,
                placeholder: 'Link Book',
                appendTo: 'container',
                describeBook: (book) => describeBookForQuestLink(this.stateAdapter, book, quest.id || null),
                onSelect: (bookId) => {
                    if (editQuestBookIdInput) editQuestBookIdInput.value = bookId || '';
                    // Refresh buff cards to reflect the newly linked book's tags
                    this._refreshEditBonusCards(bookId);
                },
                // Tags & series saved inside the drawer (the book is already stored): re-evaluate
                // the bonus cards with the new tags (D7)
                onBookChanged: (bookId) => this._refreshEditBonusCards(bookId)
            });
        }

        // Set status display
        if (statusDisplay) {
            statusDisplay.textContent = getStatusText();
        }

        // Display prompt (read-only in drawer)
        if (promptDisplay && promptSection) {
            if (quest.type === '⭐ Extra Credit') {
                promptSection.style.display = 'none';
            } else if (quest.prompt) {
                promptSection.style.display = 'block';
                promptDisplay.textContent = quest.prompt;
            } else {
                promptSection.style.display = 'none';
            }
        }

        // Populate buffs selection (card-based) with book tag awareness
        const { ui: uiModule } = this.dependencies;
        if (uiModule && uiModule.updateEditQuestBuffsDropdown) {
            let bookTags = null;
            let bookPageCount = null;
            if (quest.bookId) {
                const books = characterState[STORAGE_KEYS.BOOKS];
                const linkedBook = books && books[quest.bookId];
                bookTags = effectiveBookTags(linkedBook);
                bookPageCount = typeof linkedBook?.pageCount === 'number' ? linkedBook.pageCount : null;
            }
            uiModule.updateEditQuestBuffsDropdown(quest.buffs || [], bookTags, bookPageCount);
        }
    }

    /**
     * Options every book selector on the quest tab shares (D7): the household catalogue (null
     * when Supabase is not configured), the online search, the Tags & series panel, and the
     * tags the player's gear rewards (highlighted in the tag picker).
     */
    _bookSelectorLibraryOptions() {
        return {
            libraryCatalog: resolveLibraryCatalog(this.dependencies),
            onlineSearch: searchBooks,
            showTagsAndSeries: true,
            getApplicableTags: () => getApplicableTagIds(buildEffectContext(this.stateAdapter, this.form), data)
        };
    }

    /**
     * Re-render the edit drawer's bonus cards for a book, keeping the current selections.
     * @param {string|null} bookId
     */
    _refreshEditBonusCards(bookId) {
        const { ui: uiModule } = this.dependencies;
        if (!uiModule || !uiModule.updateEditQuestBuffsDropdown) return;
        let bookTags = null;
        let bookPageCount = null;
        if (bookId) {
            const books = characterState[STORAGE_KEYS.BOOKS];
            const linkedBook = books && books[bookId];
            bookTags = effectiveBookTags(linkedBook);
            bookPageCount = typeof linkedBook?.pageCount === 'number' ? linkedBook.pageCount : null;
        }
        const buffsSelect = document.getElementById('edit-quest-buffs-select');
        const currentBuffs = buffsSelect && buffsSelect.value ? JSON.parse(buffsSelect.value) : [];
        uiModule.updateEditQuestBuffsDropdown(currentBuffs, bookTags, bookPageCount);
    }

    populateBuffsSelect(buffsSelect) {
        // This function is kept for backward compatibility but is no longer used
        // The card-based UI is now handled by updateQuestBuffsDropdown and updateEditQuestBuffsDropdown
        // in ui.js
    }

    openQuestEditDrawer(quest) {
        this.drawerManager.open('quest-edit');
    }

    closeQuestEditDrawer() {
        this.drawerManager.close('quest-edit');
    }

    handleSaveQuestChanges() {
        if (!this.editingQuestInfo) {
            this.closeQuestEditDrawer();
            return;
        }

        // Get values from drawer
        const month = document.getElementById('edit-quest-month')?.value || '';
        const year = document.getElementById('edit-quest-year')?.value || '';
        const notes = document.getElementById('edit-quest-notes')?.value || '';
        const buffsSelect = document.getElementById('edit-quest-buffs-select');
        const selectedBuffs = buffsSelect && buffsSelect.value ? JSON.parse(buffsSelect.value) : [];

        const selectedBookId = (this._editDrawerBookSelector ? this._editDrawerBookSelector.getSelectedBookId() : null)
            || document.getElementById('edit-quest-book-id')?.value?.trim()
            || null;

        // Get the original quest to preserve type and prompt
        const originalQuestList = characterState[this.resolveQuestListKey(this.editingQuestInfo.list)] || [];
        const originalQuest = originalQuestList[this.editingQuestInfo.index];
        if (!originalQuest) {
            this.closeQuestEditDrawer();
            return;
        }

        const bookFromLibrary = selectedBookId ? this.stateAdapter.getBook(selectedBookId) : null;
        const book = bookFromLibrary ? (bookFromLibrary.title ?? '') : '';
        const bookAuthor = bookFromLibrary ? (bookFromLibrary.author ?? '') : '';
        const coverUrl = bookFromLibrary ? (bookFromLibrary.cover ?? null) : null;
        const type = originalQuest.type || '';
        const questId = originalQuest.id || null;
        const previousBookId = originalQuest.bookId || null;

        // Update book links: unlink from old, link to new
        if (questId) {
            const linkRefusal = selectedBookId && selectedBookId !== previousBookId
                ? getQuestLinkRefusal(this.stateAdapter, selectedBookId, questId)
                : null;
            if (linkRefusal) {
                toast.error(linkRefusal);
                return;
            }
            if (previousBookId && previousBookId !== selectedBookId) this.stateAdapter.unlinkQuestFromBook(previousBookId, questId);
            if (selectedBookId) linkQuestToBookOrNotify(this.stateAdapter, selectedBookId, questId);
        }

        // Update quest (preserve prompt, restorationData, etc. from original). Include coverUrl so archive Cover toggle shows linked book.
        const updates = { month, year, type, book, bookAuthor, coverUrl, notes, buffs: selectedBuffs, bookId: selectedBookId || null };
        
        // Preserve prompt (quest type cannot be changed when editing)
        if (originalQuest.prompt) {
            updates.prompt = originalQuest.prompt;
        }

        // Preserve restorationData if it exists
        if (originalQuest.restorationData) {
            updates.restorationData = originalQuest.restorationData;
        }

        // Preserve other quest properties
        if (originalQuest.isEncounter !== undefined) {
            updates.isEncounter = originalQuest.isEncounter;
        }

        // Update the quest
        this.stateAdapter.updateQuest(
            this.resolveQuestListKey(this.editingQuestInfo.list),
            this.editingQuestInfo.index,
            updates
        );

        // Re-render the quest lists
        const { ui: uiModule } = this.dependencies;
        if (uiModule) {
            const renderMap = {
                active: () => uiModule.renderActiveAssignments(),
                activeAssignments: () => uiModule.renderActiveAssignments(),
                completed: () => uiModule.renderCompletedQuests(),
                completedQuests: () => uiModule.renderCompletedQuests(),
                discarded: () => uiModule.renderDiscardedQuests(),
                discardedQuests: () => uiModule.renderDiscardedQuests()
            };

            if (renderMap[this.editingQuestInfo.list]) {
                renderMap[this.editingQuestInfo.list]();
            }
        }

        // Save state
        this.saveState();

        // Close drawer
        this.closeQuestEditDrawer();

        // Show success toast
        toast.success('Quest updated successfully');
    }
}