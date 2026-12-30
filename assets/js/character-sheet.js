/**
 * Character Sheet Initialization - Controller-based architecture
 * 
 * This file orchestrates all controllers and provides the main initialization
 * function for the character sheet.
 */

import * as dataModule from './character-sheet/data.js';
import { initializeKeeperPage } from './page-renderers/keeperRenderer.js';
import { initializeSanctumPage } from './page-renderers/sanctumRenderer.js';
import { initializeRestorationSection } from './page-renderers/libraryRenderer.js';
import { switchToTab } from './tabs.js';
import { toast } from './ui/toast.js';
import * as ui from './character-sheet/ui.js';
import { characterState, loadState, saveState } from './character-sheet/state.js';
import { STORAGE_KEYS } from './character-sheet/storageKeys.js';
import { StateAdapter } from './character-sheet/stateAdapter.js';
import { safeGetJSON } from './utils/storage.js';
import { setSaveJSON } from './character-sheet/persistence.js';
import { initializeFormPersistence, showSaveIndicator } from './character-sheet/formPersistence.js';
import { initializeStateDependentUI } from './character-sheet/stateInitUI.js';
import { createBookCompletionFlow } from './character-sheet/bookCompletionFlow.js';
import { defaultQuestMonthYearIfEmpty } from './character-sheet/calendarPeriod.js';
import { createQuestDraftedHook } from './character-sheet/questDraftHook.js';
import { populateDropdowns } from './character-sheet/dropdownInit.js';
import { createUpdateCurrency } from './character-sheet/currencyService.js';
import { updateGenreQuestDropdown, initializeGenreSelection } from './character-sheet/genreSelection.js';
import { initializeCollapsiblePanels, initializeQuestDrawHelpersToggle } from './character-sheet/collapsiblePanels.js';
import { initializeDeckActions } from './character-sheet/deckActions.js';
import { initializeDelegatedClickHandler } from './character-sheet/delegatedClickHandler.js';
import { initializeRollingTables } from './character-sheet/rollingTables.js';
import { initializeQuestInfoDrawers } from './character-sheet/questInfoDrawers.js';

// Import controllers
import { CharacterController } from './controllers/CharacterController.js';
import { AbilityController } from './controllers/AbilityController.js';
import { InventoryController } from './controllers/InventoryController.js';
import { QuestController } from './controllers/QuestController.js';
import { BuffController } from './controllers/BuffController.js';
import { EndOfMonthController } from './controllers/EndOfMonthController.js';
import { DungeonDeckController } from './controllers/DungeonDeckController.js';
import { AtmosphericBuffDeckController } from './controllers/AtmosphericBuffDeckController.js';
import { GenreQuestDeckController } from './controllers/GenreQuestDeckController.js';
import { SideQuestDeckController } from './controllers/SideQuestDeckController.js';
import { OtherQuestDeckController } from './controllers/OtherQuestDeckController.js';
import { LibraryController } from './controllers/LibraryController.js';
import { CampaignsController } from './controllers/CampaignsController.js';
import { ExternalCurriculumController } from './controllers/ExternalCurriculumController.js';
import { FundController } from './controllers/FundController.js';
import { LibraryTidyController } from './controllers/LibraryTidyController.js';
import { TodayController } from './controllers/TodayController.js';
import { RoomController } from './controllers/RoomController.js';
import { createSprintClock } from './components/SprintClock.js';
import { FinishedListController } from './controllers/FinishedListController.js';
import { getSupabaseClient } from './services/supabaseClient.js';
import { createSprintSession } from './services/sprintSession.js';
import { closedText, gateSaveOf, isRoomOpen } from './restoration/projectGate.js';
import { builtRooms } from './restoration/rooms.js';
import { startLibrarySync } from './services/ShelfBookService.js';
import { startReadStatusSync } from './services/ReadStatusSync.js';
import { createFinishedSheet } from './ui/finishedSheet.js';
import { createPurchaseSheet } from './ui/purchaseSheet.js';
import { ignorePointerClicks } from './ui/ignorePointerClicks.js';
import { resolveLibraryCatalog } from './services/LibraryCatalogService.js';

// Track unique books completed for XP calculation
let completedBooksSet = new Set();

export async function initializeCharacterSheet() {
    // --- FORM ELEMENTS ---
    const form = document.getElementById('character-sheet');
    if (!form) {
        // If the form isn't on the page, don't try to add listeners.
        // This is important for testing and for other pages on the site.
        return;
    }

    // --- CHARACTER CREATION GUIDE ---
    initializeKeeperPage();
    initializeSanctumPage();

    // --- POPULATE DROPDOWNS FIRST (before loadState) ---
    // Populate keeper background dropdown
    ui.populateBackgroundDropdown();

    populateDropdowns(dataModule);

    // --- INITIAL LOAD (may be async due to IndexedDB-backed storage) ---
    await loadState(form);

    defaultQuestMonthYearIfEmpty();

    // Initialize form persistence (auto-save on input/change)
    initializeFormPersistence(form);

    const stateAdapter = new StateAdapter(characterState);

    // --- HELPER FUNCTIONS ---
    function initializeCompletedBooksSet() {
        completedBooksSet.clear();
        const monthlyBooks = safeGetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, []);
        monthlyBooks.forEach(bookName => completedBooksSet.add(bookName));
    }

    function saveCompletedBooksSet() {
        const booksArray = Array.from(completedBooksSet);
        setSaveJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, booksArray);
    }

    // Populate completedBooksSet from storage so deduplication works after reload (before callback/controllers use it)
    initializeCompletedBooksSet();

    const updateCurrency = createUpdateCurrency(stateAdapter, ui, dataModule);

    stateAdapter.applyQuestDraftedEffects = createQuestDraftedHook({
        stateAdapter, updateCurrency, dataModule, form
    });

    // The reading sprint. Created before the controllers; one that ended while the page was closed
    // is credited here.
    const sprintSession = createSprintSession({
        stateAdapter,
        getForcedBuffIds: () => ui.buildAtmosphereRows().filter((row) => row.isGroveBuff).map((row) => row.key)
    });
    // At once, before a credit under way can finish: what this page has seen of a sprint it announces.
    createSprintClock({ root: document.querySelector('[data-sprint-clock]'), session: sprintSession });

    // Shared dependencies for all controllers
    const dependencies = {
        ui,
        data: dataModule,
        saveState,
        updateCurrency,
        sprintSession
    };

    // --- CONTROLLERS ---
    const characterController = new CharacterController(stateAdapter, form, dependencies);
    const abilityController = new AbilityController(stateAdapter, form, dependencies);
    const inventoryController = new InventoryController(stateAdapter, form, dependencies);
    const questController = new QuestController(stateAdapter, form, dependencies);
    const buffController = new BuffController(stateAdapter, form, dependencies);
    const endOfMonthController = new EndOfMonthController(stateAdapter, form, dependencies);
    const dungeonDeckController = new DungeonDeckController(stateAdapter, form, dependencies);
    const atmosphericBuffDeckController = new AtmosphericBuffDeckController(stateAdapter, form, dependencies);
    const genreQuestDeckController = new GenreQuestDeckController(stateAdapter, form, dependencies);
    const sideQuestDeckController = new SideQuestDeckController(stateAdapter, form, dependencies);
    const otherQuestDeckController = new OtherQuestDeckController(stateAdapter, form, dependencies);
    const libraryController = new LibraryController(stateAdapter, form, dependencies);
    const campaignsController = new CampaignsController(stateAdapter, form, dependencies);
    const externalCurriculumController = new ExternalCurriculumController(stateAdapter, form, dependencies);
    const fundController = new FundController(stateAdapter, form, dependencies);
    const libraryTidyController = new LibraryTidyController(stateAdapter, form, dependencies);

    // One book-completion routine for the Library ✓ and quest completion (#190)
    const bookCompletionFlow = createBookCompletionFlow({
        stateAdapter,
        ui,
        updateCurrency,
        completedBooksSet,
        saveCompletedBooksSet,
        characterState,
        completeMovedQuest: (quest) => questController.completeMovedQuestFromBook(quest)
    });
    dependencies.onBookMarkedComplete = bookCompletionFlow.onBookMarkedComplete;
    dependencies.completeBook = bookCompletionFlow.completeBook;
    dependencies.payBookCompletion = bookCompletionFlow.payBookCompletion;

    // The Finished sheet (stage 3): preview and complete a book from Today, Quests or ＋
    createFinishedSheet({
        questController,
        stateAdapter,
        completedBooksSet,
        getLibraryCatalog: () => resolveLibraryCatalog(dependencies),
        form
    });

    // ＋ Log a purchase (stage 4): the Fund form's deduction, from any section
    createPurchaseSheet({ stateAdapter, saveState, form });

    // Library Restoration (stage 5): a section on the sheet's own adapter and save.
    const onQuestStarted = () => {
        // Same refresh the deck controllers do after addActiveQuests.
        ui.renderActiveAssignments();
        switchToTab('quests');
        ignorePointerClicks(); // a double tap must not reach the new quest's card
        toast.success('Restoration quest added to your active quests');
    };
    initializeRestorationSection({
        root: document.querySelector('[data-tab-panel="restoration"]'),
        stateAdapter,
        saveState: () => saveState(form),
        onQuestStarted
    });
    // The rooms to enter, first the Heart of the Library. One without a panel on the page does nothing.
    const roomControllers = builtRooms().map((room) =>
        new RoomController(stateAdapter, form, {
            ...dependencies,
            onQuestStarted,
            isRoomOpen: (roomKey) => isRoomOpen(roomKey, gateSaveOf(stateAdapter)),
            closedText: (projectId) => closedText(projectId, gateSaveOf(stateAdapter)),
            room
        }));

    // Today reads what the other controllers write, so it is built and initialized last.
    const todayController = new TodayController(stateAdapter, form, dependencies);
    const finishedListController = new FinishedListController(stateAdapter, form, dependencies);

    // Initialize controllers
    characterController.initialize();
    abilityController.initialize();
    inventoryController.initialize();
    questController.initialize(completedBooksSet, saveCompletedBooksSet, updateCurrency, () => updateGenreQuestDropdown(stateAdapter, dataModule));
    buffController.initialize(updateCurrency);
    endOfMonthController.initialize(completedBooksSet, saveCompletedBooksSet, updateCurrency);
    dungeonDeckController.initialize();
    atmosphericBuffDeckController.initialize();
    genreQuestDeckController.initialize();
    sideQuestDeckController.initialize();
    otherQuestDeckController.initialize();
    libraryController.initialize();
    campaignsController.initialize();
    externalCurriculumController.initialize();
    fundController.initialize();
    // The tidy review (D9) asks the household library in the background; never awaited.
    libraryTidyController.initialize().catch((error) => console.warn('[LibraryTidy] init failed:', error?.name || 'unknown'));
    todayController.initialize();
    roomControllers.forEach((controller) => controller.initialize());
    finishedListController.initialize();

    // --- COLLAPSIBLE PANELS (Add Book, Active Temporary Buffs, Draw Quest Cards) ---
    initializeCollapsiblePanels();

    // Quest draw helpers: toggle long help copy (panel info icon)
    initializeQuestDrawHelpersToggle();

    const deckControllers = {
        genreQuestDeck: genreQuestDeckController,
        sideQuestDeck: sideQuestDeckController,
        atmosphericBuffDeck: atmosphericBuffDeckController,
        dungeonDeck: dungeonDeckController,
        otherQuestDeck: otherQuestDeckController
    };
    const updateDeckActionsLabel = initializeDeckActions(deckControllers);
    dependencies.updateDeckActionsLabel = updateDeckActionsLabel;

    // --- MAIN EVENT HANDLERS ---
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        await saveState(form);
        showSaveIndicator();
    });

    initializeDelegatedClickHandler(form, {
        ability: abilityController,
        inventory: inventoryController,
        quest: questController,
        buff: buffController,
        fund: fundController
    }, ui);

    initializeStateDependentUI({ ui, dataModule, stateAdapter, completedBooksSet });

    // Household library (Plan 4): only when Supabase is configured, never awaited by the page.
    getSupabaseClient()
        .then((client) => {
            // "Found on our shelf — link it?" offers land on the Library tab's physical cards (D7)
            if (client) {
                startLibrarySync(stateAdapter, { onOffers: (offers) => libraryController.setShelfOffers(offers) });
                // Completed shelf books mark the library book read (Plan 8): catch-up now, then on change.
                startReadStatusSync(stateAdapter);
            }
        })
        .catch((error) => console.warn('[Library] client unavailable:', error?.name || 'unknown'));

    initializeGenreSelection(stateAdapter, dataModule);
    
    // Initialize rolling tables in Quests tab
    await initializeRollingTables();
    await initializeQuestInfoDrawers(updateCurrency, ui, stateAdapter);
}

// Run the initialization when the DOM is fully loaded
// document.addEventListener('DOMContentLoaded', initializeCharacterSheet);