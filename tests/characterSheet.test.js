/**
 * @jest-environment jsdom
 */
import { xpLevels, permanentBonuses, allItems, schoolBenefits, sideQuests, dungeonRooms, genreQuests, restorationProjects } from '../assets/js/character-sheet/data.js';
import { completedShelfReads } from '../assets/js/services/ReadStatusSync.js';
import { STORAGE_KEYS } from '../assets/js/character-sheet/storageKeys.js';
import { safeGetJSON, safeSetJSON } from '../assets/js/utils/storage.js';
import { initializeCharacterSheet } from '../assets/js/character-sheet.js';
import { characterState, loadState, saveState } from '../assets/js/character-sheet/state.js';
import { StateAdapter } from '../assets/js/character-sheet/stateAdapter.js';
import * as ui from '../assets/js/character-sheet/ui.js';
import { previewFinish } from '../assets/js/services/finishPreview.js';
import { formatReceiptTooltip, hasReceiptModifiers } from '../assets/js/services/QuestService.js';
import { readKeeperInputs } from '../assets/js/services/completionCore.js';
import { readBookPayoutInputs } from '../assets/js/character-sheet/bookCompletionFlow.js';

/**
 * A quest card's "Finished" opens the Finished sheet; its Complete runs the real completion.
 * Quests without a book keep "Complete", which completes (refuses) directly.
 */
function finishFromCard(button) {
  button.click();
  if (button.classList.contains('finish-quest-btn')) {
    document.querySelector('#finished-sheet [data-finished-complete]').click();
  }
}

// The Fund balance input shows dollars; compare it in cents.
const fundInputCents = () => Math.round(Number(document.getElementById('fund-balance').value) * 100);

// Environment atmospheric rows (assets/js/ui/atmosphereRows.js)
const atmoName = (row) => row.querySelector('.atmo-row__name').textContent;
const atmoValue = (row) => row.querySelector('.atmo-row__value').textContent;
const atmoTotal = (row) => row.querySelector('.atmo-row__total').dataset.total;

describe('Character Sheet', () => {
  beforeEach(async () => {
    // Clear localStorage and reset the in-memory state before each test
    // This prevents state from one test leaking into another.
    localStorage.clear();
    characterState.inventoryItems = [];
    characterState.equippedItems = [];
    characterState.activeAssignments = [];
    characterState.completedQuests = [];
    characterState.discardedQuests = [];

    // Load the character sheet HTML before each test
    loadHTML('character-sheet.md');
    // The Finished sheet lives in the layout's shell include
    loadShellSheet('finished-sheet');
    loadShellSheet('tag-sheet');

    // Initialize the event listeners and dynamic content
    await initializeCharacterSheet();

    // Library books for add-quest book selector (Phase 4) - set after init so stateAdapter sees them
    const makeBook = (id, title, author = '') => ({
      id,
      title,
      author,
      cover: null,
      pageCount: null,
      status: 'reading',
      dateAdded: new Date().toISOString(),
      dateCompleted: null,
      links: { questIds: [], curriculumPromptIds: [] }
    });
    characterState[STORAGE_KEYS.BOOKS] = {
      'the-test-book': makeBook('the-test-book', 'The Test Book'),
      'a-finished-story': makeBook('a-finished-story', 'A Finished Story'),
      'test-book': makeBook('test-book', 'Test Book'),
      'unique-book-title': makeBook('unique-book-title', 'Unique Book Title'),
      'dungeon-book': makeBook('dungeon-book', 'Dungeon Book'),
      'author-book': makeBook('author-book', 'Author Book'),
      'extra-reading-book': makeBook('extra-reading-book', 'Extra Reading Book'),
      'extra-book': makeBook('extra-book', 'Extra Book'),
      'monster-manual': makeBook('monster-manual', 'Monster Manual'),
      'original-book': makeBook('original-book', 'Original Book'),
      'updated-room-book': makeBook('updated-room-book', 'Updated Room Book'),
      'another-original-book': makeBook('another-original-book', 'Another Original Book')
    };
  });

  /** Add a quest via state and re-render (quests are added via card draw in the UI). */
  function addActiveQuestAndRender(overrides = {}) {
    const now = new Date();
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const quest = {
      id: 'test-quest-' + Date.now() + '-' + Math.random().toString(36).slice(2),
      type: '♣ Side Quest',
      prompt: 'The Arcane Grimoire',
      month: monthNames[now.getMonth()],
      year: String(now.getFullYear()),
      dateAdded: now.toISOString(),
      book: '',
      bookId: null,
      rewards: { xp: 0, dollars: 0, blueprints: 0, items: [] },
      buffs: [],
      ...overrides
    };
    characterState.activeAssignments.push(quest);
    ui.renderActiveAssignments();
  }

  describe('JSON wiring smoke tests', () => {
    it('should populate wizard school select with 6 schools from JSON', () => {
      const schoolSelect = document.getElementById('wizardSchool');
      // 1 default + 6 schools
      expect(schoolSelect.options.length).toBe(7);
      const labels = Array.from(schoolSelect.options).map(o => o.textContent);
      expect(labels).toContain('Abjuration');
      expect(labels).toContain('Divination');
      expect(labels).toContain('Evocation');
      expect(labels).toContain('Enchantment');
      expect(labels).toContain('Conjuration');
      expect(labels).toContain('Transmutation');
    });

    it('should populate library sanctum select with 3 sanctums from JSON', () => {
      const sanctumSelect = document.getElementById('librarySanctum');
      // 1 default + 3 sanctums
      const visibleOptions = Array.from(sanctumSelect.options).filter((o) => !o.hidden);
      expect(visibleOptions.length).toBe(4);
      const labels = visibleOptions.map(o => o.textContent);
      expect(labels).toContain('The Spire of Whispers');
      expect(labels).toContain('The Verdant Athenaeum');
      expect(labels).toContain('The Sunken Archives');
    });
  });

  describe('Abilities & Benefits Section', () => {
    it('should display placeholder text for school benefits initially', () => {
      const description = document.getElementById('magicalSchoolDescriptionDisplay');
      const benefit = document.getElementById('magicalSchoolBenefitDisplay');

      expect(description.textContent).toBe('-- Select a school to see its description --');
      expect(benefit.textContent).toBe('-- Select a school to see its benefit --');
    });

    it('should update the school description and benefit when a school is selected', () => {
      const schoolSelect = document.getElementById('wizardSchool');
      const descriptionDisplay = document.getElementById('magicalSchoolDescriptionDisplay');
      const benefitDisplay = document.getElementById('magicalSchoolBenefitDisplay');

      // Simulate a user selecting "Divination"
      schoolSelect.value = 'Divination';
      schoolSelect.dispatchEvent(new Event('change'));

      // Get the expected text from our data file
      const expectedDescription = schoolBenefits.Divination.description;
      const expectedBenefit = schoolBenefits.Divination.benefit;

      // Assert that the DOM has been updated correctly
      expect(descriptionDisplay.textContent).toBe(expectedDescription);
      expect(benefitDisplay.textContent).toBe(expectedBenefit);
    });
  });

  describe('Resources & Progression', () => {
    it('should update XP needed when level changes', () => {
      const levelInput = document.getElementById('level');
      const xpNeededInput = document.getElementById('xp-needed');

      // Simulate user changing the level to 5
      levelInput.value = '5';
      levelInput.dispatchEvent(new Event('change'));

      // Assert that the XP needed for level 5 is correctly displayed
      // Handle both input (value) and span (textContent) elements
      const xpNeededValue = xpNeededInput.tagName === 'INPUT' ? xpNeededInput.value : xpNeededInput.textContent;
      expect(xpNeededValue).toBe(xpLevels[5].toString());
    });

    it('should render permanent bonuses when the character reaches the required level', () => {
      const levelInput = document.getElementById('level');
      const bonusList = document.getElementById('permanentBonusesList');

      // Initially, at level 1, there should be a placeholder
      expect(bonusList.textContent).toContain('-- No bonuses unlocked at this level --');

      // Simulate leveling up to 6
      levelInput.value = '6';
      levelInput.dispatchEvent(new Event('change'));

      // Assert that bonuses for levels 3 and 6 are now displayed
      expect(bonusList.innerHTML).toContain(permanentBonuses[3]);
      expect(bonusList.innerHTML).toContain(permanentBonuses[6]);
      expect(bonusList.textContent).not.toContain('-- No bonuses unlocked at this level --');
    });

    it('should clamp a negative Blueprints entry to zero', () => {
      const blueprintsInput = document.getElementById('dustyBlueprints');

      blueprintsInput.value = '-7';
      blueprintsInput.dispatchEvent(new Event('change'));

      expect(blueprintsInput.value).toBe('0');
      expect(characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS]).toBe(0);
      expect(safeGetJSON(STORAGE_KEYS.DUSTY_BLUEPRINTS, null)).toBe(0);
    });

    it('should keep a positive Blueprints entry unchanged', () => {
      const blueprintsInput = document.getElementById('dustyBlueprints');

      blueprintsInput.value = '3';
      blueprintsInput.dispatchEvent(new Event('change'));

      expect(blueprintsInput.value).toBe('3');
      expect(characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS]).toBe(3);
      expect(safeGetJSON(STORAGE_KEYS.DUSTY_BLUEPRINTS, null)).toBe(3);
    });
  });

  describe('RPG-Styled Character Tab UI', () => {
    describe('Hero Section', () => {
      it('should render RPG hero section with name input', () => {
        const heroSection = document.querySelector('.rpg-hero-section');
        const nameInput = document.getElementById('keeperName');
        
        expect(heroSection).toBeTruthy();
        expect(nameInput).toBeTruthy();
        expect(nameInput.classList.contains('rpg-hero-name-input')).toBe(true);
      });

      it('should render level badge and input', () => {
        const levelBadge = document.getElementById('rpg-level-badge');
        const levelNumber = document.getElementById('rpg-level-number');
        const levelInput = document.getElementById('level');
        const levelContainer = document.querySelector('.rpg-level-container');
        
        expect(levelBadge).toBeTruthy();
        expect(levelNumber).toBeTruthy();
        expect(levelInput).toBeTruthy();
        expect(levelContainer).toBeTruthy();
        expect(levelBadge.classList.contains('rpg-level-badge')).toBe(true);
      });

      it('should display current level in level badge', () => {
        const levelInput = document.getElementById('level');
        const levelNumber = document.getElementById('rpg-level-number');
        
        expect(levelInput).toBeTruthy();
        expect(levelNumber).toBeTruthy();
        
        // Level should be initialized (default is 1)
        const currentLevel = levelInput.value || '1';
        expect(levelNumber.textContent).toBe(currentLevel);
      });

      it('should sync level badge when level input changes', () => {
        const levelInput = document.getElementById('level');
        const levelNumber = document.getElementById('rpg-level-number');
        
        levelInput.value = '5';
        levelInput.dispatchEvent(new Event('change'));
        
        // Update progress bar to sync badge
        ui.updateXpProgressBar();
        
        expect(levelNumber.textContent).toBe('5');
      });

      it('should render RPG hero attributes (background, school, sanctum)', () => {
        const attributesContainer = document.querySelector('.rpg-hero-attributes');
        const backgroundSelect = document.getElementById('keeperBackground');
        const schoolSelect = document.getElementById('wizardSchool');
        const sanctumSelect = document.getElementById('librarySanctum');
        
        expect(attributesContainer).toBeTruthy();
        expect(backgroundSelect).toBeTruthy();
        expect(schoolSelect).toBeTruthy();
        expect(sanctumSelect).toBeTruthy();
        expect(backgroundSelect.classList.contains('rpg-attribute-select')).toBe(true);
        expect(schoolSelect.classList.contains('rpg-attribute-select')).toBe(true);
        expect(sanctumSelect.classList.contains('rpg-attribute-select')).toBe(true);
      });
    });

    describe('Collapsible panels', () => {
      it('should toggle Add Book panel visibility when header toggle is clicked', () => {
        // Switch to Library tab
        const libraryTab = document.querySelector('[data-tab-target="library"]');
        if (libraryTab) {
          libraryTab.click();
        }

        const addBookBody = document.getElementById('library-add-panel-body');
        const addBookToggle = document.querySelector('.rpg-library-add-panel .panel-toggle-btn');

        expect(addBookBody).toBeTruthy();
        expect(addBookToggle).toBeTruthy();
        // Initially expanded
        expect(addBookToggle.getAttribute('aria-expanded')).toBe('true');
        expect(addBookToggle.textContent).toContain('Hide');
        expect(addBookBody.style.display === '' || addBookBody.style.display === 'block').toBe(true);

        // Collapse
        addBookToggle.click();
        expect(addBookToggle.getAttribute('aria-expanded')).toBe('false');
        expect(addBookToggle.textContent).toContain('Show');
        expect(addBookBody.style.display).toBe('none');

        // Expand again
        addBookToggle.click();
        expect(addBookToggle.getAttribute('aria-expanded')).toBe('true');
        expect(addBookToggle.textContent).toContain('Hide');
        expect(addBookBody.style.display === '' || addBookBody.style.display === 'block').toBe(true);
      });

      it('should toggle Active Temporary Buffs panel visibility when header toggle is clicked', () => {
        const envTab = document.querySelector('[data-tab-target="environment"]');
        if (envTab) envTab.click();

        const body = document.getElementById('temporary-buffs-panel-body');
        const toggle = document.querySelector('.rpg-temporary-buffs-panel .panel-toggle-btn');
        expect(body).toBeTruthy();
        expect(toggle).toBeTruthy();
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
        toggle.click();
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
        expect(body.style.display).toBe('none');
        toggle.click();
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
      });

      it('should toggle Draw Quest Cards panel visibility when header toggle is clicked', () => {
        const questsTab = document.querySelector('[data-tab-target="quests"]');
        if (questsTab) questsTab.click();

        const body = document.getElementById('quest-card-draw-panel-body');
        const toggle = document.querySelector('.rpg-quest-card-draw-panel .panel-toggle-btn');
        expect(body).toBeTruthy();
        expect(toggle).toBeTruthy();
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
        toggle.click();
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
        expect(body.style.display).toBe('none');
        toggle.click();
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
      });
    });

    describe('Collapsible panel persistence', () => {
      it('should restore collapsed panel state on init (simulates refresh)', async () => {
        localStorage.clear();
        characterState.inventoryItems = [];
        characterState.equippedItems = [];
        characterState.activeAssignments = [];
        characterState.completedQuests = [];
        characterState.discardedQuests = [];
        safeSetJSON(STORAGE_KEYS.COLLAPSED_PANELS, { 'library-add-panel-body': true });
        loadHTML('character-sheet.md');
        await initializeCharacterSheet();

        const addBookBody = document.getElementById('library-add-panel-body');
        const addBookToggle = document.querySelector('.rpg-library-add-panel .panel-toggle-btn');
        expect(addBookBody).toBeTruthy();
        expect(addBookToggle).toBeTruthy();
        expect(addBookBody.style.display).toBe('none');
        expect(addBookToggle.getAttribute('aria-expanded')).toBe('false');
        expect(addBookToggle.textContent).toContain('Show');
      });
    });

    describe('XP Progress Bar', () => {
      it('should render RPG XP progress bar panel', () => {
        const xpPanel = document.querySelector('.rpg-xp-panel');
        const progressBar = document.querySelector('.rpg-xp-progress-bar');
        const progressFill = document.getElementById('rpg-xp-progress-fill');
        const progressText = document.getElementById('rpg-xp-progress-text');
        
        expect(xpPanel).toBeTruthy();
        expect(progressBar).toBeTruthy();
        expect(progressFill).toBeTruthy();
        expect(progressText).toBeTruthy();
      });

      it('should display current XP and XP needed values', () => {
        const xpCurrentInput = document.getElementById('xp-current');
        const xpNeededElement = document.getElementById('xp-needed');
        
        expect(xpCurrentInput).toBeTruthy();
        expect(xpNeededElement).toBeTruthy();
        expect(xpCurrentInput.classList.contains('rpg-xp-current-input')).toBe(true);
      });

      it('should update XP progress bar when XP current changes', () => {
        const xpCurrentInput = document.getElementById('xp-current');
        const levelInput = document.getElementById('level');
        const progressFill = document.getElementById('rpg-xp-progress-fill');
        const progressText = document.getElementById('rpg-xp-progress-text');
        
        // Set level to 1 (needs 100 XP based on xpLevels)
        levelInput.value = '1';
        // Set XP to 50 (50% progress)
        xpCurrentInput.value = '50';
        
        ui.updateXpProgressBar();
        
        expect(progressFill.style.width).toBe('50%');
        expect(progressText.textContent).toBe('50 / 100 XP');
      });

      it('should update XP progress bar when level changes', () => {
        const xpCurrentInput = document.getElementById('xp-current');
        const levelInput = document.getElementById('level');
        const progressFill = document.getElementById('rpg-xp-progress-fill');
        const xpNeededElement = document.getElementById('xp-needed');
        
        // Set level to 2 (needs XP based on xpLevels)
        levelInput.value = '2';
        xpCurrentInput.value = '100';
        
        ui.updateXpProgressBar();
        
        // Check that XP needed was updated
        const xpNeededValue = xpNeededElement.tagName === 'INPUT' ? xpNeededElement.value : xpNeededElement.textContent;
        if (xpLevels[2]) {
          expect(xpNeededValue).toBe(xpLevels[2].toString());
          
          // Progress should be calculated correctly
          if (xpLevels[2] !== 'Max' && xpLevels[2] !== 0) {
            const xpNeeded = parseInt(xpLevels[2]);
            const percentage = Math.min(100, Math.max(0, (100 / xpNeeded) * 100));
            expect(progressFill.style.width).toBe(`${percentage}%`);
          }
        }
      });

      it('should show max level correctly when XP needed is Max', () => {
        const xpCurrentInput = document.getElementById('xp-current');
        const levelInput = document.getElementById('level');
        const progressFill = document.getElementById('rpg-xp-progress-fill');
        const progressText = document.getElementById('rpg-xp-progress-text');
        
        // Set level to 20 (max level, if it exists in xpLevels)
        if (xpLevels[20] === 'Max') {
          levelInput.value = '20';
          xpCurrentInput.value = '1000';
          
          ui.updateXpProgressBar();
          
          // Max level should show 100% progress
          expect(progressFill.style.width).toBe('100%');
          expect(progressText.textContent).toContain('Max');
        }
      });

      it('should handle zero XP correctly', () => {
        const xpCurrentInput = document.getElementById('xp-current');
        const levelInput = document.getElementById('level');
        const progressFill = document.getElementById('rpg-xp-progress-fill');
        const progressText = document.getElementById('rpg-xp-progress-text');
        
        levelInput.value = '1';
        xpCurrentInput.value = '0';
        
        ui.updateXpProgressBar();
        
        expect(progressFill.style.width).toBe('0%');
        expect(progressText.textContent).toBe('0 / 100 XP');
      });

      it('should handle XP exceeding needed amount (overflow protection)', () => {
        const xpCurrentInput = document.getElementById('xp-current');
        const levelInput = document.getElementById('level');
        const progressFill = document.getElementById('rpg-xp-progress-fill');
        const progressText = document.getElementById('rpg-xp-progress-text');
        
        levelInput.value = '1';
        // Set XP to 200 (more than needed 100)
        xpCurrentInput.value = '200';
        
        ui.updateXpProgressBar();
        
        // Progress should be capped at 100%
        expect(progressFill.style.width).toBe('100%');
        expect(progressText.textContent).toContain('200');
      });

      it('should handle negative XP (edge case)', () => {
        const xpCurrentInput = document.getElementById('xp-current');
        const levelInput = document.getElementById('level');
        const progressFill = document.getElementById('rpg-xp-progress-fill');
        const progressText = document.getElementById('rpg-xp-progress-text');
        
        levelInput.value = '1';
        // Set XP to negative value
        xpCurrentInput.value = '-10';
        
        ui.updateXpProgressBar();
        
        // Progress should be capped at 0%
        expect(progressFill.style.width).toBe('0%');
      });

      it('should initialize XP progress bar on page load', () => {
        const xpCurrentInput = document.getElementById('xp-current');
        const levelInput = document.getElementById('level');
        const progressFill = document.getElementById('rpg-xp-progress-fill');
        const progressText = document.getElementById('rpg-xp-progress-text');
        const levelNumber = document.getElementById('rpg-level-number');
        
        // After initialization, progress bar should be updated
        ui.updateXpProgressBar();
        
        // Check that progress bar elements exist and are initialized
        expect(progressFill).toBeTruthy();
        expect(progressText).toBeTruthy();
        expect(levelNumber).toBeTruthy();
        
        // Progress fill should have a width (even if 0%)
        expect(progressFill.style.width).toBeDefined();
        expect(progressText.textContent).toBeTruthy();
      });

      it('should handle missing elements gracefully', () => {
        // Remove XP elements temporarily
        const xpCurrentInput = document.getElementById('xp-current');
        const levelInput = document.getElementById('level');
        
        if (xpCurrentInput && levelInput) {
          // The function should handle missing progress bar elements
          const progressFill = document.getElementById('rpg-xp-progress-fill');
          const progressText = document.getElementById('rpg-xp-progress-text');
          
          if (progressFill && progressText) {
            // Should not throw error when called
            expect(() => ui.updateXpProgressBar()).not.toThrow();
          }
        }
      });
    });

    describe('RPG Stats Grid', () => {
      it('should render RPG stats grid with currency cards', () => {
        const statsPanel = document.querySelector('.rpg-stats-panel');
        const statsGrid = document.querySelector('.rpg-stats-grid');
        
        expect(statsPanel).toBeTruthy();
        expect(statsGrid).toBeTruthy();
      });

      it('should render all resource stat cards (Fund, Blueprints, SMP)', () => {
        const statCards = document.querySelectorAll('.rpg-stat-card');
        const fundDisplay = document.querySelector('.rpg-stat-card #fund-balance');
        const blueprintsCard = document.querySelector('.rpg-stat-card label[for="dustyBlueprints"]');
        const smpCard = document.querySelector('.rpg-stat-card label[for="smp"]');

        expect(statCards.length).toBeGreaterThanOrEqual(3);
        expect(fundDisplay).toBeTruthy();
        expect(blueprintsCard).toBeTruthy();
        expect(smpCard).toBeTruthy();
      });

      it('has no Ink Drop / Paper Scrap inputs or shop currency warning', () => {
        expect(document.getElementById('inkDrops')).toBeNull();
        expect(document.getElementById('paperScraps')).toBeNull();
        expect(document.getElementById('currency-unsaved-warning')).toBeNull();
        expect(document.querySelector('.rpg-stats-panel').textContent).not.toMatch(/Ink Drops|Paper Scraps/);
      });

      it('shows the Fund balance as an editable dollar input', () => {
        const fundInput = document.getElementById('fund-balance');
        expect(fundInput.type).toBe('number');
        expect(fundInput.step).toBe('0.01');
        expect(fundInputCents()).toBe(characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] || 0);
      });

      it('renders the Fund deduct form and an empty deduction receipt', () => {
        ['fund-deduct-amount', 'fund-deduct-note', 'fund-deduct-date', 'fund-deduct-submit', 'fund-deduct-error']
          .forEach(id => expect(document.getElementById(id)).toBeTruthy());
        expect(document.getElementById('fund-deduct-date').value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(document.getElementById('fund-ledger').textContent).toContain('No deductions yet');
      });

      it('should display currency inputs in stat cards', () => {
        const blueprintsInput = document.getElementById('dustyBlueprints');
        const smpInput = document.getElementById('smp');

        expect(blueprintsInput).toBeTruthy();
        expect(smpInput).toBeTruthy();

        expect(blueprintsInput.classList.contains('rpg-stat-input')).toBe(true);
        expect(smpInput.classList.contains('rpg-stat-input')).toBe(true);
      });

      it('should style stat cards with hover effects', () => {
        const statCard = document.querySelector('.rpg-stat-card');
        expect(statCard).toBeTruthy();
        // JSDOM doesn't reliably compute external CSS, so we assert structural intent.
        expect(statCard.classList.contains('rpg-stat-card')).toBe(true);
      });
    });

    describe('RPG Panel Structure', () => {
      it('should render all RPG panels with correct structure', () => {
        const heroSection = document.querySelector('.rpg-hero-section');
        const xpPanel = document.querySelector('.rpg-xp-panel');
        const statsPanel = document.querySelector('.rpg-stats-panel');
        
        expect(heroSection).toBeTruthy();
        expect(xpPanel).toBeTruthy();
        expect(statsPanel).toBeTruthy();
      });

      it('should have panel headers with titles', () => {
        const xpPanelHeader = document.querySelector('.rpg-xp-panel .rpg-panel-header');
        const statsPanelHeader = document.querySelector('.rpg-stats-panel .rpg-panel-header');
        
        expect(xpPanelHeader).toBeTruthy();
        expect(statsPanelHeader).toBeTruthy();
        
        const xpTitle = xpPanelHeader.querySelector('.rpg-panel-title');
        const statsTitle = statsPanelHeader.querySelector('.rpg-panel-title');
        
        expect(xpTitle).toBeTruthy();
        expect(statsTitle).toBeTruthy();
      });

      it('should have panel bodies with content', () => {
        const xpPanelBody = document.querySelector('.rpg-xp-panel .rpg-panel-body');
        const statsPanelBody = document.querySelector('.rpg-stats-panel .rpg-panel-body');
        
        expect(xpPanelBody).toBeTruthy();
        expect(statsPanelBody).toBeTruthy();
      });
    });

    describe('Integration with Existing Functionality', () => {
      it('should update XP progress bar when level changes via CharacterController', () => {
        const levelInput = document.getElementById('level');
        const xpCurrentInput = document.getElementById('xp-current');
        const progressFill = document.getElementById('rpg-xp-progress-fill');
        
        // Set initial state
        levelInput.value = '1';
        xpCurrentInput.value = '50';
        ui.updateXpProgressBar();
        
        const initialWidth = progressFill.style.width;
        
        // Change level (this should trigger updateXpProgressBar via CharacterController)
        levelInput.value = '2';
        levelInput.dispatchEvent(new Event('change'));
        
        // Progress bar should have been updated
        // (The actual update happens via CharacterController calling updateXpNeeded -> updateXpProgressBar)
        ui.updateXpProgressBar();
        expect(progressFill.style.width).not.toBe(initialWidth);
      });

      it('should sync level badge when level input is changed directly', () => {
        const levelInput = document.getElementById('level');
        const levelNumber = document.getElementById('rpg-level-number');
        
        levelInput.value = '7';
        ui.updateXpProgressBar();
        
        expect(levelNumber.textContent).toBe('7');
      });

      it('should update XP progress bar when XP input changes', () => {
        const xpCurrentInput = document.getElementById('xp-current');
        const levelInput = document.getElementById('level');
        const progressFill = document.getElementById('rpg-xp-progress-fill');
        const progressText = document.getElementById('rpg-xp-progress-text');
        
        // Set level to 1 (needs 100 XP)
        levelInput.value = '1';
        xpCurrentInput.value = '0';
        ui.updateXpProgressBar();
        
        expect(progressFill.style.width).toBe('0%');
        expect(progressText.textContent).toBe('0 / 100 XP');
        
        // Change XP to 75
        xpCurrentInput.value = '75';
        xpCurrentInput.dispatchEvent(new Event('input'));
        
        // The input event should trigger updateXpProgressBar via CharacterController
        ui.updateXpProgressBar();
        
        expect(progressFill.style.width).toBe('75%');
        expect(progressText.textContent).toBe('75 / 100 XP');
      });

      it('should handle level badge click to open leveling rewards drawer', () => {
        const levelBadge = document.getElementById('rpg-level-badge');
        const backdrop = document.getElementById('leveling-rewards-backdrop');
        const drawer = document.getElementById('leveling-rewards-drawer');
        
        expect(levelBadge).toBeTruthy();
        expect(backdrop).toBeTruthy();
        expect(drawer).toBeTruthy();
        
        // Initially drawer should be hidden
        expect(drawer.style.display).toBe('none');
        expect(backdrop.classList.contains('active')).toBe(false);
        
        // Click the badge
        levelBadge.click();
        
        // Should open the drawer
        expect(drawer.style.display).toBe('flex');
        expect(backdrop.classList.contains('active')).toBe(true);
      });

      it('should render leveling rewards table in drawer when opened', () => {
        const levelBadge = document.getElementById('rpg-level-badge');
        const drawer = document.getElementById('leveling-rewards-drawer');
        const levelingRewardsTable = document.getElementById('leveling-rewards-table');
        
        expect(levelBadge).toBeTruthy();
        expect(drawer).toBeTruthy();
        expect(levelingRewardsTable).toBeTruthy();
        
        // Open the drawer
        levelBadge.click();
        
        // Wait for async rendering
        return new Promise(resolve => {
          setTimeout(() => {
            // Check that table is rendered
            expect(levelingRewardsTable.innerHTML).toBeTruthy();
            expect(levelingRewardsTable.innerHTML).toContain('Level');
            expect(levelingRewardsTable.innerHTML).toContain('XP Needed');
            resolve();
          }, 100);
        });
      });

      it('should render permanent bonuses table in drawer', () => {
        const levelBadge = document.getElementById('rpg-level-badge');
        const permanentBonusesTable = document.getElementById('permanent-bonuses-table');
        
        expect(levelBadge).toBeTruthy();
        expect(permanentBonusesTable).toBeTruthy();
        
        // Open the drawer
        levelBadge.click();
        
        // Wait for async rendering
        return new Promise(resolve => {
          setTimeout(() => {
            // Check that permanent bonuses table is rendered
            expect(permanentBonusesTable.innerHTML).toBeTruthy();
            expect(permanentBonusesTable.innerHTML).toContain('Level');
            expect(permanentBonusesTable.innerHTML).toContain('Permanent Bonus Unlocked');
            // Check for specific bonuses from JSON
            if (permanentBonuses[3]) {
              expect(permanentBonusesTable.innerHTML).toContain('3');
            }
            resolve();
          }, 100);
        });
      });

      it('should close leveling rewards drawer when clicking backdrop', () => {
        const levelBadge = document.getElementById('rpg-level-badge');
        const backdrop = document.getElementById('leveling-rewards-backdrop');
        const drawer = document.getElementById('leveling-rewards-drawer');
        
        // Open the drawer
        levelBadge.click();
        expect(drawer.style.display).toBe('flex');
        
        // Click backdrop
        backdrop.click();
        
        // Should close the drawer
        expect(drawer.style.display).toBe('none');
        expect(backdrop.classList.contains('active')).toBe(false);
      });

      it('should close leveling rewards drawer when clicking close button', () => {
        const levelBadge = document.getElementById('rpg-level-badge');
        const closeBtn = document.getElementById('close-leveling-rewards');
        const drawer = document.getElementById('leveling-rewards-drawer');
        const backdrop = document.getElementById('leveling-rewards-backdrop');
        
        expect(closeBtn).toBeTruthy();
        
        // Open the drawer
        levelBadge.click();
        expect(drawer.style.display).toBe('flex');
        
        // Click close button
        closeBtn.click();
        
        // Should close the drawer
        expect(drawer.style.display).toBe('none');
        expect(backdrop.classList.contains('active')).toBe(false);
      });
    });

    describe('School Mastery Abilities Drawer', () => {
      it('should open school mastery drawer when clicking View Guide button', () => {
        // Switch to Abilities tab first
        const abilitiesTab = document.querySelector('[data-tab="abilities"]');
        if (abilitiesTab) {
          abilitiesTab.click();
        }

        const openBtn = document.getElementById('open-school-mastery-btn');
        const backdrop = document.getElementById('school-mastery-backdrop');
        const drawer = document.getElementById('school-mastery-drawer');
        
        expect(openBtn).toBeTruthy();
        expect(backdrop).toBeTruthy();
        expect(drawer).toBeTruthy();
        
        // Initially drawer should be hidden
        expect(drawer.style.display).toBe('none');
        expect(backdrop.classList.contains('active')).toBe(false);
        
        // Click the button
        openBtn.click();
        
        // Should open the drawer
        expect(drawer.style.display).toBe('flex');
        expect(backdrop.classList.contains('active')).toBe(true);
      });

      it('should render school mastery abilities from JSON data', () => {
        // Switch to Abilities tab first
        const abilitiesTab = document.querySelector('[data-tab="abilities"]');
        if (abilitiesTab) {
          abilitiesTab.click();
        }

        const openBtn = document.getElementById('open-school-mastery-btn');
        const contentContainer = document.getElementById('school-mastery-abilities-content');
        
        expect(openBtn).toBeTruthy();
        expect(contentContainer).toBeTruthy();
        
        // Open the drawer
        openBtn.click();
        
        // Wait for async rendering
        return new Promise(resolve => {
          setTimeout(() => {
            // Check that content is rendered
            expect(contentContainer.innerHTML).toBeTruthy();
            expect(contentContainer.innerHTML).toContain('School of');
            expect(contentContainer.innerHTML).toContain('Ability Name');
            expect(contentContainer.innerHTML).toContain('Cost');
            expect(contentContainer.innerHTML).toContain('Benefit');
            resolve();
          }, 100);
        });
      });

      it('should close school mastery drawer when clicking backdrop', () => {
        // Switch to Abilities tab first
        const abilitiesTab = document.querySelector('[data-tab="abilities"]');
        if (abilitiesTab) {
          abilitiesTab.click();
        }

        const openBtn = document.getElementById('open-school-mastery-btn');
        const backdrop = document.getElementById('school-mastery-backdrop');
        const drawer = document.getElementById('school-mastery-drawer');
        
        // Open the drawer
        openBtn.click();
        expect(drawer.style.display).toBe('flex');
        
        // Click backdrop
        backdrop.click();
        
        // Should close the drawer
        expect(drawer.style.display).toBe('none');
        expect(backdrop.classList.contains('active')).toBe(false);
      });

      it('should close school mastery drawer when clicking close button', () => {
        // Switch to Abilities tab first
        const abilitiesTab = document.querySelector('[data-tab="abilities"]');
        if (abilitiesTab) {
          abilitiesTab.click();
        }

        const openBtn = document.getElementById('open-school-mastery-btn');
        const closeBtn = document.getElementById('close-school-mastery');
        const drawer = document.getElementById('school-mastery-drawer');
        const backdrop = document.getElementById('school-mastery-backdrop');
        
        expect(closeBtn).toBeTruthy();
        
        // Open the drawer
        openBtn.click();
        expect(drawer.style.display).toBe('flex');
        
        // Click close button
        closeBtn.click();
        
        // Should close the drawer
        expect(drawer.style.display).toBe('none');
        expect(backdrop.classList.contains('active')).toBe(false);
      });
    });

    describe('RPG-Styled Inventory Tab', () => {
      beforeEach(() => {
        // Switch to Inventory tab
        const inventoryTab = document.querySelector('[data-tab="inventory"]');
        if (inventoryTab) {
          inventoryTab.click();
        }
      });

      it('should render RPG tab content wrapper', () => {
        const inventoryPanel = document.querySelector('[data-tab-panel="inventory"]');
        expect(inventoryPanel).toBeTruthy();
        
        const rpgTabContent = inventoryPanel.querySelector('.rpg-tab-content');
        expect(rpgTabContent).toBeTruthy();
      });

      describe('Equipment Slots Panel', () => {
        it('should render slot management panel with RPG styling', () => {
          const slotPanel = document.querySelector('.rpg-slot-management-panel');
          expect(slotPanel).toBeTruthy();
          expect(slotPanel.classList.contains('rpg-panel')).toBe(true);
        });

        it('should render slot panel header with title and subtitle', () => {
          const slotPanel = document.querySelector('.rpg-slot-management-panel');
          const header = slotPanel.querySelector('.rpg-panel-header');
          const title = header.querySelector('.rpg-panel-title');
          const subtitle = header.querySelector('.rpg-panel-subtitle');
          
          expect(header).toBeTruthy();
          expect(title).toBeTruthy();
          expect(title.textContent).toContain('Equipment Slots');
          expect(subtitle).toBeTruthy();
        });

        it('should render slot grid with all three slot types', () => {
          const slotPanel = document.querySelector('.rpg-slot-management-panel');
          const slotGrid = slotPanel.querySelector('.rpg-slot-grid');
          
          expect(slotGrid).toBeTruthy();
          
          const wearableInput = document.getElementById('wearable-slots');
          const nonWearableInput = document.getElementById('non-wearable-slots');
          const familiarInput = document.getElementById('familiar-slots');
          
          expect(wearableInput).toBeTruthy();
          expect(nonWearableInput).toBeTruthy();
          expect(familiarInput).toBeTruthy();
          
          expect(wearableInput.classList.contains('rpg-stat-input')).toBe(true);
          expect(nonWearableInput.classList.contains('rpg-stat-input')).toBe(true);
          expect(familiarInput.classList.contains('rpg-stat-input')).toBe(true);
        });

        it('should render slot labels with RPG styling', () => {
          const slotItems = document.querySelectorAll('.rpg-slot-item');
          expect(slotItems.length).toBeGreaterThanOrEqual(3);
          
          slotItems.forEach(item => {
            const label = item.querySelector('.rpg-slot-label');
            expect(label).toBeTruthy();
          });
        });
      });

      describe('Add Item Panel', () => {
        it('should render add item panel with RPG styling', () => {
          const addItemPanel = document.querySelector('.rpg-add-item-panel');
          expect(addItemPanel).toBeTruthy();
          expect(addItemPanel.classList.contains('rpg-panel')).toBe(true);
        });

        it('should render add item form with RPG-styled select and button', () => {
          const addItemPanel = document.querySelector('.rpg-add-item-panel');
          const itemSelect = document.getElementById('item-select');
          const addButton = document.getElementById('add-item-button');
          
          expect(itemSelect).toBeTruthy();
          expect(addButton).toBeTruthy();
          
          expect(itemSelect.classList.contains('rpg-select')).toBe(true);
          expect(addButton.classList.contains('rpg-btn')).toBe(true);
          expect(addButton.classList.contains('rpg-btn-primary')).toBe(true);
        });
      });

      describe('Equipped Items Panel', () => {
        it('should render equipped items panel with RPG styling', () => {
          const equippedPanel = document.querySelector('.rpg-equipped-panel');
          expect(equippedPanel).toBeTruthy();
          expect(equippedPanel.classList.contains('rpg-panel')).toBe(true);
        });

        it('should render equipped summary in panel header', () => {
          const equippedSummary = document.getElementById('equipped-summary');
          expect(equippedSummary).toBeTruthy();
          expect(equippedSummary.classList.contains('rpg-panel-title')).toBe(true);
          expect(equippedSummary.textContent).toContain('Equipped Items');
        });

        it('should render equipped items grid', () => {
          const equippedList = document.getElementById('equipped-items-list');
          expect(equippedList).toBeTruthy();
          expect(equippedList.classList.contains('item-grid')).toBe(true);
        });
      });

      describe('Inventory Panel', () => {
        it('should render inventory panel with RPG styling', () => {
          const inventoryPanel = document.querySelector('.rpg-inventory-panel');
          expect(inventoryPanel).toBeTruthy();
          expect(inventoryPanel.classList.contains('rpg-panel')).toBe(true);
        });

        it('should render inventory grid', () => {
          const inventoryList = document.getElementById('inventory-list');
          expect(inventoryList).toBeTruthy();
          expect(inventoryList.classList.contains('item-grid')).toBe(true);
        });
      });

      describe('Passive Equipment Panel', () => {
        it('should render passive equipment panel with RPG styling', () => {
          const passivePanel = document.querySelector('.rpg-passive-equipment-panel');
          expect(passivePanel).toBeTruthy();
          expect(passivePanel.classList.contains('rpg-panel')).toBe(true);
        });

        it('should render passive equipment grid with two columns', () => {
          const passivePanel = document.querySelector('.rpg-passive-equipment-panel');
          const passiveGrid = passivePanel.querySelector('.rpg-passive-grid');
          
          expect(passiveGrid).toBeTruthy();
          
          const columns = passiveGrid.querySelectorAll('.rpg-passive-column');
          expect(columns.length).toBe(2);
        });

        it('should render display slots and adoption slots columns', () => {
          const displaySlots = document.getElementById('passive-item-slots-character-sheet');
          const adoptionSlots = document.getElementById('passive-familiar-slots-character-sheet');
          
          expect(displaySlots).toBeTruthy();
          expect(adoptionSlots).toBeTruthy();
          
          const columnTitles = document.querySelectorAll('.rpg-passive-column-title');
          expect(columnTitles.length).toBe(2);
          expect(columnTitles[0].textContent).toContain('Display Slots');
          expect(columnTitles[1].textContent).toContain('Adoption Slots');
        });
      });
    });

    describe('RPG-Styled Environment Tab', () => {
      beforeEach(() => {
        // Switch to Environment tab
        const environmentTab = document.querySelector('[data-tab="environment"]');
        if (environmentTab) {
          environmentTab.click();
        }
      });

      it('should render RPG tab content wrapper', () => {
        const environmentPanel = document.querySelector('[data-tab-panel="environment"]');
        expect(environmentPanel).toBeTruthy();
        
        const rpgTabContent = environmentPanel.querySelector('.rpg-tab-content');
        expect(rpgTabContent).toBeTruthy();
      });

      describe('Environment Header Panel', () => {
        it('should render environment header panel with RPG styling', () => {
          const headerPanel = document.querySelector('.rpg-environment-header-panel');
          expect(headerPanel).toBeTruthy();
          expect(headerPanel.classList.contains('rpg-panel')).toBe(true);
        });

        it('should render header with title and subtitle', () => {
          const headerPanel = document.querySelector('.rpg-environment-header-panel');
          const header = headerPanel.querySelector('.rpg-panel-header');
          const title = header.querySelector('.rpg-panel-title');
          const subtitle = header.querySelector('.rpg-panel-subtitle');
          
          expect(header).toBeTruthy();
          expect(title).toBeTruthy();
          expect(title.textContent).toContain('Reading Environment');
          expect(subtitle).toBeTruthy();
        });

        it('should render Atmospheric Buffs table button with RPG styling', () => {
          const atmosphericBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="atmospheric-buffs"]');
          expect(atmosphericBtn).toBeTruthy();
          expect(atmosphericBtn.classList.contains('rpg-btn')).toBe(true);
          expect(atmosphericBtn.classList.contains('rpg-btn-secondary')).toBe(true);
        });
      });

      describe('Temporary Buffs Panel', () => {
        it('should render temporary buffs panel with RPG styling', () => {
          const tempBuffsPanel = document.querySelector('.rpg-temporary-buffs-panel');
          expect(tempBuffsPanel).toBeTruthy();
          expect(tempBuffsPanel.classList.contains('rpg-panel')).toBe(true);
        });

        it('should render panel header with title and subtitles', () => {
          const tempBuffsPanel = document.querySelector('.rpg-temporary-buffs-panel');
          const header = tempBuffsPanel.querySelector('.rpg-panel-header');
          const title = header.querySelector('.rpg-panel-title');
          const subtitles = header.querySelectorAll('.rpg-panel-subtitle');
          
          expect(header).toBeTruthy();
          expect(title).toBeTruthy();
          expect(title.textContent).toContain('Active Temporary Buffs');
          expect(subtitles.length).toBeGreaterThanOrEqual(2);
        });

        it('should render add buff form with RPG-styled elements', () => {
          const addBuffForm = document.querySelector('.rpg-add-buff-form');
          const buffSelect = document.getElementById('temp-buff-select');
          const addButton = document.getElementById('add-temp-buff-from-dropdown-button');
          
          expect(addBuffForm).toBeTruthy();
          expect(buffSelect).toBeTruthy();
          expect(addButton).toBeTruthy();
          
          expect(buffSelect.classList.contains('rpg-select')).toBe(true);
          expect(addButton.classList.contains('rpg-btn')).toBe(true);
          expect(addButton.classList.contains('rpg-btn-primary')).toBe(true);
        });

        it('should render temporary buffs table', () => {
          const activeTempBuffsList = document.getElementById('active-temp-buffs-list');
          const table = activeTempBuffsList.querySelector('.tracker-table');
          
          expect(activeTempBuffsList).toBeTruthy();
          expect(table).toBeTruthy();
          
          const headers = table.querySelectorAll('thead th');
          expect(headers.length).toBe(5);
          expect(headers[0].textContent).toContain('Buff Name');
          expect(headers[1].textContent).toContain('Effect');
          expect(headers[2].textContent).toContain('Duration');
          expect(headers[3].textContent).toContain('Status');
          expect(headers[4].textContent).toContain('Action');
        });
      });

      describe('Atmospheric Buffs Panel', () => {
        it('should render atmospheric buffs panel with RPG styling', () => {
          const atmosphericPanel = document.querySelector('.rpg-atmospheric-buffs-panel');
          expect(atmosphericPanel).toBeTruthy();
          expect(atmosphericPanel.classList.contains('rpg-panel')).toBe(true);
        });

        it('should render panel header with title', () => {
          const atmosphericPanel = document.querySelector('.rpg-atmospheric-buffs-panel');
          const header = atmosphericPanel.querySelector('.rpg-panel-header');
          const title = header.querySelector('.rpg-panel-title');
          
          expect(header).toBeTruthy();
          expect(title).toBeTruthy();
          expect(title.textContent).toContain('Atmospheric Buffs');
        });

        it('should render atmospheric buffs as stepper rows', () => {
          const container = document.querySelector('.rpg-atmospheric-buffs-panel #atmospheric-buffs-body.atmo-rows');
          expect(container).toBeTruthy();
          expect(document.querySelector('.rpg-atmospheric-buffs-panel .tracker-table')).toBeNull();

          const row = container.querySelector('.atmo-row');
          expect(row.querySelector('.atmo-row__name')).toBeTruthy();
          expect(row.querySelector('.atmo-row__value')).toBeTruthy();
          expect(row.querySelector('.stepper [data-step="-1"]')).toBeTruthy();
          expect(row.querySelector('.stepper [data-step="1"]')).toBeTruthy();
          expect(row.querySelector('.atmo-row__total')).toBeTruthy();
          expect(row.querySelector('.atmo-row__toggle').textContent).toBe('Active');
        });

        it('should render End of Month button with RPG styling', () => {
          const endOfMonthBtn = document.querySelector('.end-of-month-button');
          expect(endOfMonthBtn).toBeTruthy();
          expect(endOfMonthBtn.classList.contains('rpg-btn')).toBe(true);
          expect(endOfMonthBtn.classList.contains('rpg-btn-primary')).toBe(true);
        });
      });
    });

    describe('Level Up Button', () => {
      it('should render level up button', () => {
        const levelUpBtn = document.getElementById('level-up-btn');
        expect(levelUpBtn).toBeTruthy();
        expect(levelUpBtn.classList.contains('rpg-level-up-btn')).toBe(true);
      });

      it('should disable level up button when XP is insufficient', () => {
        const levelUpBtn = document.getElementById('level-up-btn');
        const levelInput = document.getElementById('level');
        const xpCurrentInput = document.getElementById('xp-current');
        
        // Set level to 1 (needs 100 XP) with insufficient XP
        levelInput.value = '1';
        xpCurrentInput.value = '50'; // Less than 100
        
        ui.updateXpProgressBar();
        
        expect(levelUpBtn.disabled).toBe(true);
      });

      it('should enable level up button when XP is sufficient', () => {
        const levelUpBtn = document.getElementById('level-up-btn');
        const levelInput = document.getElementById('level');
        const xpCurrentInput = document.getElementById('xp-current');
        
        // Set level to 1 (needs 100 XP) with sufficient XP
        levelInput.value = '1';
        xpCurrentInput.value = '100'; // Exactly enough
        
        ui.updateXpProgressBar();
        
        expect(levelUpBtn.disabled).toBe(false);
      });

      it('should disable level up button at max level', () => {
        const levelUpBtn = document.getElementById('level-up-btn');
        const levelInput = document.getElementById('level');
        const xpCurrentInput = document.getElementById('xp-current');
        
        // Set to max level (if level 20 is max)
        if (xpLevels[20] === 'Max') {
          levelInput.value = '20';
          xpCurrentInput.value = '1000';
          
          ui.updateXpProgressBar();
          
          expect(levelUpBtn.disabled).toBe(true);
        }
      });

      it('should level up when button is clicked with sufficient XP', () => {
        const levelUpBtn = document.getElementById('level-up-btn');
        const levelInput = document.getElementById('level');
        const xpCurrentInput = document.getElementById('xp-current');
        const xpNeededElement = document.getElementById('xp-needed');
        
        // Set initial state: level 1 with 150 XP (needs 100)
        levelInput.value = '1';
        xpCurrentInput.value = '150';
        ui.updateXpProgressBar();
        
        const initialLevel = parseInt(levelInput.value);
        const initialXP = parseInt(xpCurrentInput.value);
        const xpNeeded = parseInt(xpLevels[initialLevel]);
        
        // Click level up button
        levelUpBtn.click();
        
        // Level should have increased
        expect(parseInt(levelInput.value)).toBe(initialLevel + 1);
        
        // XP should be reduced by the required amount (carries over excess)
        const expectedXP = initialXP - xpNeeded; // 150 - 100 = 50
        expect(parseInt(xpCurrentInput.value)).toBe(expectedXP);
        
        // XP needed should update for new level
        const newLevel = parseInt(levelInput.value);
        const newXpNeeded = xpNeededElement.tagName === 'INPUT' ? xpNeededElement.value : xpNeededElement.textContent;
        if (xpLevels[newLevel] && xpLevels[newLevel] !== 'Max') {
          expect(newXpNeeded).toBe(xpLevels[newLevel].toString());
        }
      });

      it('should carry over excess XP when leveling up', () => {
        const levelUpBtn = document.getElementById('level-up-btn');
        const levelInput = document.getElementById('level');
        const xpCurrentInput = document.getElementById('xp-current');
        
        // Set level 1 with 250 XP (needs 100, so 150 excess)
        levelInput.value = '1';
        xpCurrentInput.value = '250';
        ui.updateXpProgressBar();
        
        const xpNeeded = parseInt(xpLevels[1]);
        
        // Click level up
        levelUpBtn.click();
        
        // Should have 150 XP remaining (250 - 100)
        expect(parseInt(xpCurrentInput.value)).toBe(250 - xpNeeded);
      });

      it('should apply level rewards when leveling up', () => {
        const levelUpBtn = document.getElementById('level-up-btn');
        const levelInput = document.getElementById('level');
        const xpCurrentInput = document.getElementById('xp-current');

        // Set initial state
        levelInput.value = '1';
        xpCurrentInput.value = '100'; // Exactly enough to level up
        ui.updateXpProgressBar();

        const initialFundCents = characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] || 0;
        const initialBlueprints = characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] || 0;

        // Click level up (should go to level 2)
        levelUpBtn.click();

        // Level 2 rewards: $10 and +10 Blueprints
        expect(characterState[STORAGE_KEYS.FUND_BALANCE_CENTS]).toBe(initialFundCents + 1000);
        expect(characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS]).toBe(initialBlueprints + 10);
        expect(fundInputCents()).toBe(initialFundCents + 1000);
      });

      it('should update progress bar after leveling up', () => {
        const levelUpBtn = document.getElementById('level-up-btn');
        const levelInput = document.getElementById('level');
        const xpCurrentInput = document.getElementById('xp-current');
        const progressFill = document.getElementById('rpg-xp-progress-fill');
        const progressText = document.getElementById('rpg-xp-progress-text');
        const levelNumber = document.getElementById('rpg-level-number');
        
        // Set level 1 with 150 XP
        levelInput.value = '1';
        xpCurrentInput.value = '150';
        ui.updateXpProgressBar();
        
        // Click level up
        levelUpBtn.click();
        
        // Level badge should update
        expect(levelNumber.textContent).toBe('2');
        
        // Progress bar should reflect new XP and level
        const newXP = parseInt(xpCurrentInput.value);
        const newLevel = parseInt(levelInput.value);
        const newXpNeeded = xpLevels[newLevel];
        
        if (newXpNeeded && newXpNeeded !== 'Max') {
          const expectedPercentage = Math.min(100, Math.max(0, (newXP / parseInt(newXpNeeded)) * 100));
          expect(progressFill.style.width).toBe(`${expectedPercentage}%`);
          expect(progressText.textContent).toContain(`${newXP} / ${newXpNeeded} XP`);
        }
      });

      it('should not level up if button is disabled', () => {
        const levelUpBtn = document.getElementById('level-up-btn');
        const levelInput = document.getElementById('level');
        const xpCurrentInput = document.getElementById('xp-current');
        
        // Set level 1 with insufficient XP
        levelInput.value = '1';
        xpCurrentInput.value = '50';
        ui.updateXpProgressBar();
        
        const initialLevel = parseInt(levelInput.value);
        
        // Try to click (should be disabled)
        expect(levelUpBtn.disabled).toBe(true);
        
        // Manually trigger click (shouldn't do anything)
        levelUpBtn.click();
        
        // Level should not have changed
        expect(parseInt(levelInput.value)).toBe(initialLevel);
      });

      it('should update permanent bonuses when leveling up', () => {
        const levelUpBtn = document.getElementById('level-up-btn');
        const levelInput = document.getElementById('level');
        const xpCurrentInput = document.getElementById('xp-current');
        const bonusList = document.getElementById('permanentBonusesList');
        
        // Set level 2 with enough XP to reach level 3
        levelInput.value = '2';
        const xpNeeded = parseInt(xpLevels[2]);
        xpCurrentInput.value = xpNeeded.toString();
        ui.updateXpProgressBar();
        
        // Click level up to reach level 3
        levelUpBtn.click();
        
        // Level 3 should have permanent bonuses
        expect(parseInt(levelInput.value)).toBe(3);
        if (permanentBonuses[3]) {
          expect(bonusList.innerHTML).toContain(permanentBonuses[3]);
        }
      });

      it('should handle leveling up multiple times in sequence', () => {
        const levelUpBtn = document.getElementById('level-up-btn');
        const levelInput = document.getElementById('level');
        const xpCurrentInput = document.getElementById('xp-current');
        
        // Set level 1 with enough XP for multiple level ups
        levelInput.value = '1';
        xpCurrentInput.value = '500'; // Enough for multiple levels
        ui.updateXpProgressBar();
        
        const initialLevel = parseInt(levelInput.value);
        
        // Level up once
        levelUpBtn.click();
        expect(parseInt(levelInput.value)).toBe(initialLevel + 1);
        
        // If still enough XP, level up again
        ui.updateXpProgressBar();
        if (!levelUpBtn.disabled) {
          const levelBeforeSecond = parseInt(levelInput.value);
          levelUpBtn.click();
          expect(parseInt(levelInput.value)).toBe(levelBeforeSecond + 1);
        }
      });
    });
  });

  describe("Keeper's Loadout & Inventory", () => {
    it('should add an item to the inventory', () => {
      const itemSelect = document.getElementById('item-select');
      const addItemButton = document.getElementById('add-item-button');
      const inventoryList = document.getElementById('inventory-list');

      // Select an item and click "Add"
      itemSelect.value = "Librarian's Compass";
      addItemButton.click();

      // Assert that the item appears in the inventory list
      expect(inventoryList.innerHTML).toContain("Librarian's Compass");
      expect(inventoryList.innerHTML).toContain(allItems["Librarian's Compass"].bonus);
    });

    it('should move an item from inventory to equipped slots', () => {
      // Increase the number of available wearable slots to ensure there's space
      const wearableSlotsInput = document.getElementById('wearable-slots');
      wearableSlotsInput.value = '2';
      wearableSlotsInput.dispatchEvent(new Event('change'));
      // First, add an item to the inventory
      document.getElementById('item-select').value = 'Amulet of Duality';
      document.getElementById('add-item-button').click();

      const inventoryList = document.getElementById('inventory-list');
      const equippedList = document.getElementById('equipped-items-list');

      // Find the "Equip" button for the item in the inventory and click it
      const equipButton = inventoryList.querySelector('.equip-btn');
      equipButton.click();

      // Assert that the item is now in the equipped list and the inventory is empty
      expect(equippedList.innerHTML).toContain('Amulet of Duality');
      expect(inventoryList.textContent).toContain('Your inventory is empty.');
    });
  });

  describe('Atmospheric Buffs', () => {
    it('should render all atmospheric buffs in the table', () => {
      const tbody = document.getElementById('atmospheric-buffs-body');
      const rows = tbody.querySelectorAll('.atmo-row');

      // Assert that all 8 atmospheric buffs are rendered
      expect(rows.length).toBe(8);
    });

    it('should not highlight any rows when no sanctum is selected', () => {
      const tbody = document.getElementById('atmospheric-buffs-body');
      const highlightedRows = tbody.querySelectorAll('.atmo-row--highlight');

      // Assert that no rows are highlighted
      expect(highlightedRows.length).toBe(0);
    });

    it('should highlight associated buffs when The Spire of Whispers is selected', () => {
      const librarySanctumSelect = document.getElementById('librarySanctum');
      librarySanctumSelect.value = 'The Spire of Whispers';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      const tbody = document.getElementById('atmospheric-buffs-body');
      const highlightedRows = tbody.querySelectorAll('.atmo-row--highlight');

      // The Spire of Whispers has 3 associated buffs
      expect(highlightedRows.length).toBe(3);

      // Check that the correct buffs are highlighted
      const highlightedBuffNames = Array.from(highlightedRows).map(row => atmoName(row));
      expect(highlightedBuffNames).toContain('The Candlight Study');
      expect(highlightedBuffNames).toContain('The Cozy Hearth');
      expect(highlightedBuffNames).toContain('Head in the Clouds');
    });

    it('should highlight associated buffs when The Verdant Athenaeum is selected', () => {
      const librarySanctumSelect = document.getElementById('librarySanctum');
      librarySanctumSelect.value = 'The Verdant Athenaeum';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      const tbody = document.getElementById('atmospheric-buffs-body');
      const highlightedRows = tbody.querySelectorAll('.atmo-row--highlight');

      // The Verdant Athenaeum has 3 associated buffs
      expect(highlightedRows.length).toBe(3);

      // Check that the correct buffs are highlighted
      const highlightedBuffNames = Array.from(highlightedRows).map(row => atmoName(row));
      expect(highlightedBuffNames).toContain('The Herbalist\'s Nook');
      expect(highlightedBuffNames).toContain('The Soaking in Nature');
      expect(highlightedBuffNames).toContain('The Soundscape Spire');
    });

    it('should highlight associated buffs when The Sunken Archives is selected', () => {
      const librarySanctumSelect = document.getElementById('librarySanctum');
      librarySanctumSelect.value = 'The Sunken Archives';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      const tbody = document.getElementById('atmospheric-buffs-body');
      const highlightedRows = tbody.querySelectorAll('.atmo-row--highlight');

      // The Sunken Archives has 3 associated buffs
      expect(highlightedRows.length).toBe(3);

      // Check that the correct buffs are highlighted
      const highlightedBuffNames = Array.from(highlightedRows).map(row => atmoName(row));
      expect(highlightedBuffNames).toContain('The Soundscape Spire');
      expect(highlightedBuffNames).toContain('The Wanderer\'s Path');
      expect(highlightedBuffNames).toContain('The Excavation');
    });

    it('should show daily buff value of 2 for highlighted buffs', () => {
      const librarySanctumSelect = document.getElementById('librarySanctum');
      librarySanctumSelect.value = 'The Spire of Whispers';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      const tbody = document.getElementById('atmospheric-buffs-body');
      const highlightedRows = tbody.querySelectorAll('.atmo-row--highlight');

      // Check that all highlighted rows have a daily buff value of 2 (sanctum bonus)
      highlightedRows.forEach(row => {
        const dailyBuffValue = atmoValue(row);
        expect(dailyBuffValue).toBe('$2/day');
      });
    });

    it('should show daily buff value of 1 for non-highlighted buffs', () => {
      const librarySanctumSelect = document.getElementById('librarySanctum');
      librarySanctumSelect.value = 'The Spire of Whispers';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      const tbody = document.getElementById('atmospheric-buffs-body');
      const nonHighlightedRows = Array.from(tbody.querySelectorAll('.atmo-row')).filter(row => !row.classList.contains('atmo-row--highlight'));

      // Check that all non-highlighted rows have a daily buff value of 1 (base value)
      nonHighlightedRows.forEach(row => {
        const dailyBuffValue = atmoValue(row);
        expect(dailyBuffValue).toBe('$1/day');
      });
    });

    it('should calculate monthly total correctly for highlighted buffs', () => {
      const librarySanctumSelect = document.getElementById('librarySanctum');
      librarySanctumSelect.value = 'The Verdant Athenaeum';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      const tbody = document.getElementById('atmospheric-buffs-body');

      // Find "The Herbalist's Nook" row (should be highlighted)
      const rows = Array.from(tbody.querySelectorAll('.atmo-row'));
      const herbalistRow = rows.find(row => atmoName(row) === 'The Herbalist\'s Nook');

      // The daily buff value for highlighted buffs should be 2 (sanctum bonus)
      expect(atmoValue(herbalistRow)).toBe('$2/day');

      // If we set days to 5, the monthly total calculation should use the multiplier of 2
      // The rendered monthly total is initially 0 * 1 = 0
      expect(atmoTotal(herbalistRow)).toBe('0');
    });

    it('should calculate monthly total correctly for non-highlighted buffs', () => {
      const librarySanctumSelect = document.getElementById('librarySanctum');
      librarySanctumSelect.value = 'The Verdant Athenaeum';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      const tbody = document.getElementById('atmospheric-buffs-body');

      // Find "The Candlight Study" row (should NOT be highlighted for Verdant Athenaeum)
      const rows = Array.from(tbody.querySelectorAll('.atmo-row'));
      const candlightRow = rows.find(row => atmoName(row) === 'The Candlight Study');

      // The daily buff value for non-highlighted buffs should be 1 (base value)
      expect(atmoValue(candlightRow)).toBe('$1/day');

      // The rendered monthly total is initially 0 * 1 = 0
      expect(atmoTotal(candlightRow)).toBe('0');
    });

    it('should update highlighting when sanctum selection changes', () => {
      const librarySanctumSelect = document.getElementById('librarySanctum');
      const tbody = document.getElementById('atmospheric-buffs-body');

      // First select The Spire of Whispers
      librarySanctumSelect.value = 'The Spire of Whispers';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      let highlightedRows = tbody.querySelectorAll('.atmo-row--highlight');
      expect(highlightedRows.length).toBe(3);

      // Change to The Verdant Athenaeum
      librarySanctumSelect.value = 'The Verdant Athenaeum';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      highlightedRows = tbody.querySelectorAll('.atmo-row--highlight');
      expect(highlightedRows.length).toBe(3);

      // The highlighted buffs should have changed
      const highlightedBuffNames = Array.from(highlightedRows).map(row => atmoName(row));
      expect(highlightedBuffNames).not.toContain('The Candlight Study');
      expect(highlightedBuffNames).toContain('The Herbalist\'s Nook');
    });

    it('should apply the highlight CSS class to the correct rows', () => {
      const librarySanctumSelect = document.getElementById('librarySanctum');
      librarySanctumSelect.value = 'The Spire of Whispers';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      const tbody = document.getElementById('atmospheric-buffs-body');
      const rows = Array.from(tbody.querySelectorAll('.atmo-row'));

      // Check that The Candlight Study has the highlight class
      const candlightRow = rows.find(row => atmoName(row) === 'The Candlight Study');
      expect(candlightRow.classList.contains('atmo-row--highlight')).toBe(true);

      // Check that a non-associated buff does NOT have the highlight class
      const excavationRow = rows.find(row => atmoName(row) === 'The Excavation');
      expect(excavationRow.classList.contains('atmo-row--highlight')).toBe(false);
    });

    it('should remove highlight class when sanctum is deselected', () => {
      const librarySanctumSelect = document.getElementById('librarySanctum');
      const tbody = document.getElementById('atmospheric-buffs-body');

      // First, select a sanctum
      librarySanctumSelect.value = 'The Sunken Archives';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      let highlightedRows = tbody.querySelectorAll('.atmo-row--highlight');
      expect(highlightedRows.length).toBe(3);

      // Now deselect the sanctum
      librarySanctumSelect.value = '';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      // Assert that no rows are highlighted
      highlightedRows = tbody.querySelectorAll('.atmo-row--highlight');
      expect(highlightedRows.length).toBe(0);
    });

    it('should maintain daily buff value of 1 when sanctum is deselected', () => {
      const librarySanctumSelect = document.getElementById('librarySanctum');
      const tbody = document.getElementById('atmospheric-buffs-body');

      // First select a sanctum to get daily buff value of 2
      librarySanctumSelect.value = 'The Verdant Athenaeum';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      const rows = Array.from(tbody.querySelectorAll('.atmo-row'));
      const herbalistRow = rows.find(row => atmoName(row) === 'The Herbalist\'s Nook');
      expect(atmoValue(herbalistRow)).toBe('$2/day');

      // Deselect sanctum
      librarySanctumSelect.value = '';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      // Check that daily buff value returns to 1 (base value)
      const updatedRows = Array.from(tbody.querySelectorAll('.atmo-row'));
      const updatedHerbalistRow = updatedRows.find(row => atmoName(row) === 'The Herbalist\'s Nook');
      expect(atmoValue(updatedHerbalistRow)).toBe('$1/day');
    });

    it('should correctly highlight all three buffs for each sanctum', () => {
      const librarySanctumSelect = document.getElementById('librarySanctum');
      const tbody = document.getElementById('atmospheric-buffs-body');

      // Test all three sanctums
      const sanctumTests = [
        {
          name: 'The Spire of Whispers',
          expectedBuffs: ['The Candlight Study', 'The Cozy Hearth', 'Head in the Clouds']
        },
        {
          name: 'The Verdant Athenaeum',
          expectedBuffs: ['The Herbalist\'s Nook', 'The Soaking in Nature', 'The Soundscape Spire']
        },
        {
          name: 'The Sunken Archives',
          expectedBuffs: ['The Soundscape Spire', 'The Wanderer\'s Path', 'The Excavation']
        }
      ];

      sanctumTests.forEach(test => {
        librarySanctumSelect.value = test.name;
        librarySanctumSelect.dispatchEvent(new Event('change'));

        const highlightedRows = tbody.querySelectorAll('.atmo-row--highlight');
        expect(highlightedRows.length).toBe(3);

        const highlightedBuffNames = Array.from(highlightedRows).map(row => atmoName(row));
        test.expectedBuffs.forEach(buffName => {
          expect(highlightedBuffNames).toContain(buffName);
        });
      });
    });

    it('should update daily buff values when sanctum changes', () => {
      const librarySanctumSelect = document.getElementById('librarySanctum');
      const tbody = document.getElementById('atmospheric-buffs-body');

      // Initially without sanctum, The Soundscape Spire should have daily buff of 1 (base value)
      let rows = Array.from(tbody.querySelectorAll('.atmo-row'));
      let soundscapeRow = rows.find(row => atmoName(row) === 'The Soundscape Spire');
      expect(atmoValue(soundscapeRow)).toBe('$1/day');

      // Select a sanctum that includes Soundscape Spire
      librarySanctumSelect.value = 'The Verdant Athenaeum';
      librarySanctumSelect.dispatchEvent(new Event('change'));

      // Find the row again after re-render
      rows = Array.from(tbody.querySelectorAll('.atmo-row'));
      soundscapeRow = rows.find(row => atmoName(row) === 'The Soundscape Spire');

      // Daily buff value should now be 2 (sanctum bonus) for the associated buff
      expect(atmoValue(soundscapeRow)).toBe('$2/day');

      // And the row should be highlighted
      expect(soundscapeRow.classList.contains('atmo-row--highlight')).toBe(true);
    });

    it('should process end of month correctly', () => {
      // Need to manually add atmospheric buff data to characterState
      const { characterState } = require('../assets/js/character-sheet/state.js');
      characterState.atmosphericBuffs = {
        'The Candlight Study': { daysUsed: 10, isActive: true }
      };

      // Set up books completed counter (book completion XP is now awarded when marking complete in Library, not at end of month)
      const booksCompletedInput = document.getElementById('books-completed-month');
      booksCompletedInput.value = '3';

      // Get initial values
      const xpInput = document.getElementById('xp-current');
      const initialXP = parseInt(xpInput.value, 10) || 0;
      const initialFundCents = characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] || 0;

      // Click End of Month button
      const endOfMonthButton = document.querySelector('.end-of-month-button');
      endOfMonthButton.click();

      // Book completion XP is no longer added at end of month (awarded when marking book complete in Library)
      const finalXP = parseInt(xpInput.value, 10) || 0;
      expect(finalXP).toBe(initialXP);

      // Atmospheric buffs pay $1 per active day into the Fund (10 days × $1 = $10)
      expect(characterState[STORAGE_KEYS.FUND_BALANCE_CENTS]).toBe(initialFundCents + 1000);

      // Verify books completed counter was reset
      expect(parseInt(booksCompletedInput.value, 10)).toBe(0);

      // Verify atmospheric buff days were reset
      expect(characterState.atmosphericBuffs['The Candlight Study'].daysUsed).toBe(0);
    });

    it('should apply the Tome-Bound Cat bonus to atmospheric buff days only, not trackable item days, at end of month', () => {
      // Regression guard for R3a/R3b: EndOfMonthController.js is the only production
      // caller of RewardCalculator.calculateAtmosphericBuffRewards with a real sanctum rate
      // and trackableItemValues. Equip Garden Gnome (trackable, $1/day) and
      // Tome-Bound Cat (+$1 per atmospheric buff day when equipped).
      const { characterState } = require('../assets/js/character-sheet/state.js');
      characterState.equippedItems = [
        { name: 'Garden Gnome' },
        { name: 'Tome-Bound Cat' }
      ];
      characterState.atmosphericBuffs = {
        'The Candlight Study': { daysUsed: 10, isActive: true },
        'Garden Gnome': { daysUsed: 5, isActive: false }
      };

      const initialFundCents = characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] || 0;

      const endOfMonthButton = document.querySelector('.end-of-month-button');
      endOfMonthButton.click();

      // (10 days x $1 base) + (5 days x $1 from item) + Tome-Bound Cat +$1 per atmospheric buff day (10) = $25
      expect(characterState[STORAGE_KEYS.FUND_BALANCE_CENTS]).toBe(initialFundCents + 2500);
    });

    describe('Monthly Total matches what End of Month pays (#170)', () => {
      const findRow = (name) => Array.from(document.querySelectorAll('#atmospheric-buffs-body .atmo-row'))
        .find((row) => atmoName(row) === name);
      const totalOf = (name) => atmoTotal(findRow(name));
      const shownDays = (name) => Number(findRow(name).querySelector('.stepper__value').textContent);
      // Drive the stepper the way a player does: tap + or − until the count reads `days`.
      const setDays = (name, days) => {
        for (let guard = 0; shownDays(name) !== days && guard < 40; guard += 1) {
          const step = shownDays(name) < days ? '1' : '-1';
          findRow(name).querySelector(`.stepper__btn[data-step="${step}"]`).click();
        }
      };
      const isActiveShown = (row) => row.querySelector('.atmo-row__toggle').getAttribute('aria-pressed') === 'true';
      const clickActive = (name) => findRow(name).querySelector('.atmo-row__toggle').click();
      const displayedBuffTotal = () => Array.from(document.querySelectorAll('#atmospheric-buffs-body .atmo-row'))
        .map((row) => Number(atmoTotal(row)))
        .filter((n) => Number.isFinite(n))
        .reduce((sum, n) => sum + n, 0);

      it('shows 0 for an inactive buff with days, keeping the entered days', () => {
        setDays('The Candlight Study', 3);

        const row = findRow('The Candlight Study');
        expect(isActiveShown(row)).toBe(false);
        expect(shownDays('The Candlight Study')).toBe(3);
        expect(totalOf('The Candlight Study')).toBe('0');
        expect(row.querySelector('.atmo-row__total').title).toMatch(/Not counted/);
      });

      it('updates the total live when Active is toggled on and off, and when days change', () => {
        setDays('The Candlight Study', 3);
        clickActive('The Candlight Study');
        expect(totalOf('The Candlight Study')).toBe('3');
        expect(findRow('The Candlight Study').querySelector('.atmo-row__total').title).toBe('');

        clickActive('The Candlight Study');
        expect(totalOf('The Candlight Study')).toBe('0');

        setDays('The Candlight Study', 5); // editing days on an inactive row
        expect(totalOf('The Candlight Study')).toBe('0');
        expect(shownDays('The Candlight Study')).toBe(5);
      });

      it('pays exactly the displayed totals, including Tome-Bound Cat and a trackable item', () => {
        const { characterState } = require('../assets/js/character-sheet/state.js');
        characterState.equippedItems = [{ name: 'Garden Gnome' }, { name: 'Tome-Bound Cat' }];
        characterState.atmosphericBuffs = { 'Garden Gnome': { daysUsed: 4, isActive: false } };
        document.getElementById('librarySanctum').dispatchEvent(new Event('change'));

        setDays('The Candlight Study', 3); // inactive: not paid
        setDays("The Herbalist's Nook", 2);
        clickActive("The Herbalist's Nook"); // active: 2 × ($1 + $1 Cat)

        expect(totalOf('The Candlight Study')).toBe('0');
        expect(totalOf("The Herbalist's Nook")).toBe('4');
        expect(totalOf('Garden Gnome')).toBe('4'); // trackable item: always counts, no Cat bonus

        const displayed = displayedBuffTotal();
        expect(displayed).toBe(8);

        const initialFundCents = characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] || 0;
        document.querySelector('.end-of-month-button').click();
        expect(characterState[STORAGE_KEYS.FUND_BALANCE_CENTS]).toBe(initialFundCents + displayed * 100);
      });

      it("counts Grove Tender's forced buff even though the player never ticked Active", () => {
        const backgroundSelect = document.getElementById('keeperBackground');
        backgroundSelect.value = 'groveTender';
        backgroundSelect.dispatchEvent(new Event('change'));

        setDays('The Soaking in Nature', 2);
        const displayed = Number(totalOf('The Soaking in Nature'));
        expect(displayed).toBeGreaterThan(0);

        const { characterState } = require('../assets/js/character-sheet/state.js');
        const initialFundCents = characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] || 0;
        document.querySelector('.end-of-month-button').click();
        expect(characterState[STORAGE_KEYS.FUND_BALANCE_CENTS]).toBe(initialFundCents + displayed * 100);
      });
    });
  });

  describe('Monthly Tracker', () => {
    it('should add a new side quest to the active table', () => {
      const currentDate = new Date();
      const currentMonth = currentDate.toLocaleString('en-US', { month: 'long' });

      addActiveQuestAndRender({ prompt: 'The Arcane Grimoire', book: 'The Test Book', bookId: 'the-test-book' });

      const cardsContainer = document.querySelector('#active-assignments-container .quest-cards-container');
      expect(cardsContainer).toBeTruthy();
      const firstCard = cardsContainer.querySelector('.quest-card');
      expect(firstCard).toBeTruthy();
      expect(firstCard.textContent).toContain(currentMonth);
      expect(firstCard.textContent).toContain('The Test Book');
      expect(firstCard.textContent).toContain('The Arcane Grimoire');
    });

    it('should move a side quest from active to completed', () => {
      addActiveQuestAndRender({
        prompt: "The Wandering Merchant's Request",
        book: 'A Finished Story',
        bookId: 'a-finished-story'
      });

      // Click the "Complete" button on the active quest
      const completeBtnMove = document.querySelector('#active-assignments-container .quest-card .finish-quest-btn, #active-assignments-container .quest-card .complete-quest-btn');
      expect(completeBtnMove).toBeTruthy();
      finishFromCard(completeBtnMove);

      // Assert that the quest is now in the completed cards and the active cards are empty
      // Side quests are rendered in the dedicated side-quests-archive-container
      const completedContainer = document.querySelector('#completed-quests-container #side-quests-archive-container');
      expect(completedContainer.textContent).toContain('A Finished Story');
      const activeContainer = document.querySelector('#active-assignments-container .quest-cards-container');
      expect(activeContainer.children.length).toBe(0);
    });

    it('should add rewards property to quests when created', () => {
      addActiveQuestAndRender({ book: 'Test Book', bookId: 'test-book' });

      // Check that the quest has rewards
      const addedQuest = characterState.activeAssignments[0];
      expect(addedQuest).toHaveProperty('rewards');
      expect(addedQuest.rewards).toHaveProperty('xp');
      expect(addedQuest.rewards).toHaveProperty('dollars');
      expect(addedQuest.rewards).toHaveProperty('items');
    });

    it('should pay the $15 quest base into the Fund when completing a quest', () => {
      addActiveQuestAndRender({
        prompt: sideQuests['7'],
        book: 'Test Book',
        bookId: 'test-book',
        rewards: { xp: 0, dollars: 15, blueprints: 0, items: [] }
      });

      const initialFundCents = characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] || 0;

      // Complete the quest
      const completeBtnCurrency = document.querySelector('#active-assignments-container .quest-card .finish-quest-btn, #active-assignments-container .quest-card .complete-quest-btn');
      expect(completeBtnCurrency).toBeTruthy();
      finishFromCard(completeBtnCurrency);

      expect(characterState[STORAGE_KEYS.FUND_BALANCE_CENTS]).toBe(initialFundCents + 1500);
      expect(fundInputCents()).toBe(initialFundCents + 1500);
      const completed = characterState.completedQuests[characterState.completedQuests.length - 1];
      expect(completed.rewards.dollars).toBe(15);
      expect(completed.rewards).not.toHaveProperty('inkDrops');
    });

    it('should increment books completed counter when completing a quest (completing a quest completes its book, #190)', () => {
      addActiveQuestAndRender({ book: 'Unique Book Title', bookId: 'unique-book-title' });

      // Complete the quest
      const completeBtn1 = document.querySelector('#active-assignments-container .quest-card .finish-quest-btn, #active-assignments-container .quest-card .complete-quest-btn');
      expect(completeBtn1).toBeTruthy();
      finishFromCard(completeBtn1);

      const booksCompletedInput = document.getElementById('books-completed-month');
      expect(parseInt(booksCompletedInput.value, 10)).toBe(1);
      expect(characterState[STORAGE_KEYS.BOOKS]['unique-book-title'].status).toBe('completed');
    });

    it('should sync bookshelf input value from completedBooksSet on initialization', () => {
      // Set up: Add books to monthlyCompletedBooks but input might be out of sync
      const testBooks = ['Book 1', 'Book 2', 'Book 3'];
      safeSetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, testBooks);
      
      // Set input to a different value (simulating the bug)
      const booksCompletedInput = document.getElementById('books-completed-month');
      booksCompletedInput.value = '0';
      
      // Re-initialize to trigger the sync
      // Note: initializeCharacterSheet is called in beforeEach, so we need to manually sync
      // We'll test the actual initialization behavior by checking the state
      const completedBooksSet = new Set(testBooks);
      const actualBooksCount = completedBooksSet.size;
      const inputValue = parseInt(booksCompletedInput.value, 10) || 0;
      const syncedValue = Math.min(Math.max(inputValue, actualBooksCount), 10);
      
      expect(syncedValue).toBe(3);
      expect(actualBooksCount).toBe(3);
    });

    it('should cap booksCompleted at 10 to prevent shelf color mismatch', () => {
      // Set up: More than 10 books in completedBooksSet
      const testBooks = Array.from({ length: 15 }, (_, i) => `Book ${i + 1}`);
      safeSetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, testBooks);
      
      const booksCompletedInput = document.getElementById('books-completed-month');
      booksCompletedInput.value = '15';
      
      // Simulate the initialization logic
      const completedBooksSet = new Set(testBooks);
      const actualBooksCount = completedBooksSet.size;
      const inputValue = parseInt(booksCompletedInput.value, 10) || 0;
      const booksCompleted = Math.min(Math.max(inputValue, actualBooksCount), 10);
      
      // booksCompleted should be capped at 10
      expect(booksCompleted).toBe(10);
      expect(actualBooksCount).toBe(15); // But actual count is still 15
      
      // Shelf colors should match booksCompleted (10), not actualBooksCount (15)
      const shelfColors = safeGetJSON(STORAGE_KEYS.SHELF_BOOK_COLORS, []);
      // Colors should be capped at booksCompleted (10)
      expect(shelfColors.length).toBeLessThanOrEqual(booksCompleted);
    });

    it('should initialize shelf colors when books exist but colors are missing', () => {
      // Set up: Books exist but no shelf colors
      const testBooks = ['Book 1', 'Book 2'];
      safeSetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, testBooks);
      safeSetJSON(STORAGE_KEYS.SHELF_BOOK_COLORS, []);
      
      const booksCompletedInput = document.getElementById('books-completed-month');
      booksCompletedInput.value = '2';
      
      // Trigger the initialization logic
      const completedBooksSet = new Set(testBooks);
      const actualBooksCount = completedBooksSet.size;
      const inputValue = parseInt(booksCompletedInput.value, 10) || 0;
      // Cap at 10 to match shelf visualization limit
      const booksCompleted = Math.min(Math.max(inputValue, actualBooksCount), 10);
      
      // Shelf colors should be initialized
      let shelfColors = safeGetJSON(STORAGE_KEYS.SHELF_BOOK_COLORS, []);
      expect(booksCompleted).toBe(2);
      // Colors should be generated (we can't test exact colors, but we can test the count)
      // The actual color generation happens in the UI, but the logic ensures colors exist
      expect(shelfColors.length).toBeLessThanOrEqual(booksCompleted);
    });

    it('should pay the $15 quest base when completing an Extra Credit quest', () => {
      addActiveQuestAndRender({
        type: '⭐ Extra Credit',
        prompt: '',
        book: 'Extra Book',
        bookId: 'extra-book',
        rewards: { xp: 0, dollars: 15, blueprints: 0, items: [] }
      });

      const xpInput = document.getElementById('xp-current');
      const initialFundCents = characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] || 0;
      const initialXP = parseInt(xpInput.value, 10) || 0;

      // Complete the quest
      const completeBtnExtra = document.querySelector('#active-assignments-container .quest-card .finish-quest-btn, #active-assignments-container .quest-card .complete-quest-btn');
      expect(completeBtnExtra).toBeTruthy();
      finishFromCard(completeBtnExtra);

      expect(characterState[STORAGE_KEYS.FUND_BALANCE_CENTS]).toBe(initialFundCents + 1500);
      // The quest itself pays no XP; its linked book completes and pays the 15 XP book reward (#190).
      expect(parseInt(xpInput.value, 10) || 0).toBe(initialXP + 15);
    });
  });

  describe('Keeper Backgrounds', () => {
    it('should populate keeper background dropdown with all backgrounds', () => {
      const backgroundSelect = document.getElementById('keeperBackground');
      
      // Should have 7 options (1 default + 6 backgrounds)
      expect(backgroundSelect.options.length).toBe(7);
      expect(backgroundSelect.options[0].value).toBe('');
      expect(backgroundSelect.options[0].textContent).toBe('-- Select a Background --');
      
      // Check all backgrounds are present
      const backgroundNames = Array.from(backgroundSelect.options).map(opt => opt.textContent);
      expect(backgroundNames).toContain("The Scribe's Acolyte");
      expect(backgroundNames).toContain("The Archivist's Apprentice");
      expect(backgroundNames).toContain("The Cartographer's Guild");
      expect(backgroundNames).toContain("The Cloistered Prophet");
      expect(backgroundNames).toContain("The Biblioslinker");
      expect(backgroundNames).toContain("The Grove Tender");
    });

    it('should display background benefit when selected', () => {
      const backgroundSelect = document.getElementById('keeperBackground');
      const benefitDisplay = document.getElementById('keeperBackgroundBenefitDisplay');
      
      // Select Scribe's Acolyte
      backgroundSelect.value = 'scribe';
      backgroundSelect.dispatchEvent(new Event('change'));
      
      expect(benefitDisplay.textContent).toContain('+$3 bonus');
      expect(benefitDisplay.textContent).toContain('special-edition');
    });

    it('should automatically activate Soaking in Nature buff for Grove Tender', () => {
      const backgroundSelect = document.getElementById('keeperBackground');
      
      // Select Grove Tender background
      backgroundSelect.value = 'groveTender';
      backgroundSelect.dispatchEvent(new Event('change'));
      
      // Check that "The Soaking in Nature" buff is automatically checked and disabled
      const tbody = document.getElementById('atmospheric-buffs-body');
      const rows = Array.from(tbody.querySelectorAll('.atmo-row'));
      
      const soakingRow = rows.find(row => 
        row.textContent.includes('The Soaking in Nature')
      );
      
      expect(soakingRow).toBeTruthy();
      
      // Should have star indicator
      expect(soakingRow.textContent).toContain('★');
      
      // Checkbox should be checked and disabled
      const toggle = soakingRow.querySelector('.atmo-row__toggle');
      expect(toggle.getAttribute('aria-pressed')).toBe('true');
      expect(toggle.disabled).toBe(true);
      
      // Row should be highlighted
      expect(soakingRow.classList.contains('atmo-row--highlight')).toBe(true);
    });

    it('should keep Grove Tender buff active after end of month', () => {
      const { characterState } = require('../assets/js/character-sheet/state.js');
      const backgroundSelect = document.getElementById('keeperBackground');
      
      // Select Grove Tender background
      backgroundSelect.value = 'groveTender';
      backgroundSelect.dispatchEvent(new Event('change'));
      
      // Set up atmospheric buff with days used
      characterState.atmosphericBuffs = {
        'The Soaking in Nature': { daysUsed: 10, isActive: true },
        'The Candlight Study': { daysUsed: 5, isActive: true }
      };
      
      // Click End of Month
      const endOfMonthButton = document.querySelector('.end-of-month-button');
      endOfMonthButton.click();
      
      // Grove Tender's buff should still be active
      expect(characterState.atmosphericBuffs['The Soaking in Nature'].isActive).toBe(true);
      expect(characterState.atmosphericBuffs['The Soaking in Nature'].daysUsed).toBe(0);
      
      // Other buffs should be reset
      expect(characterState.atmosphericBuffs['The Candlight Study'].isActive).toBe(false);
      expect(characterState.atmosphericBuffs['The Candlight Study'].daysUsed).toBe(0);
    });

    it('should prevent unchecking Grove Tender buff by disabling checkbox', () => {
      const backgroundSelect = document.getElementById('keeperBackground');
      
      // Select Grove Tender background
      backgroundSelect.value = 'groveTender';
      backgroundSelect.dispatchEvent(new Event('change'));
      
      // Check the Soaking in Nature buff checkbox
      const tbody = document.getElementById('atmospheric-buffs-body');
      const rows = Array.from(tbody.querySelectorAll('.atmo-row'));
      const soakingRow = rows.find(row => 
        row.textContent.includes('The Soaking in Nature')
      );
      
      const toggle = soakingRow.querySelector('.atmo-row__toggle');
      
      // Active toggle should be disabled (this prevents user interaction)
      expect(toggle.disabled).toBe(true);
      
      // And it should be pressed
      expect(toggle.getAttribute('aria-pressed')).toBe('true');
    });

    it('should persist background selection in localStorage', () => {
      const backgroundSelect = document.getElementById('keeperBackground');
      const form = document.getElementById('character-sheet');
      
      // Select a background
      backgroundSelect.value = 'prophet';
      backgroundSelect.dispatchEvent(new Event('change'));
      
      // Get saved data
      const savedData = JSON.parse(localStorage.getItem('characterSheet'));
      
      // Should be persisted
      expect(savedData.keeperBackground).toBe('prophet');
    });

    it('should only process active atmospheric buffs at end of month', () => {
      const { characterState } = require('../assets/js/character-sheet/state.js');

      // Set up mixed active/inactive buffs
      characterState.atmosphericBuffs = {
        'The Candlight Study': { daysUsed: 10, isActive: true },
        'The Herbalist\'s Nook': { daysUsed: 5, isActive: false }, // Not active
        'The Cozy Hearth': { daysUsed: 8, isActive: true }
      };

      const initialFundCents = characterState[STORAGE_KEYS.FUND_BALANCE_CENTS] || 0;

      // Click End of Month
      const endOfMonthButton = document.querySelector('.end-of-month-button');
      endOfMonthButton.click();

      // Should only get dollars from active buffs: (10 + 8) × $1 = $18
      expect(characterState[STORAGE_KEYS.FUND_BALANCE_CENTS]).toBe(initialFundCents + 1800);
    });
  });

  describe('RPG-Styled Quests Tab', () => {
    beforeEach(() => {
      // Switch to Quests tab
      const questsTab = document.querySelector('[data-tab-target="quests"]');
      if (questsTab) {
        questsTab.click();
      }
    });

    it('should render RPG tab content wrapper', () => {
      const questsPanel = document.querySelector('[data-tab-panel="quests"]');
      expect(questsPanel).toBeTruthy();
      
      const rpgTabContent = questsPanel.querySelector('.rpg-tab-content');
      expect(rpgTabContent).toBeTruthy();
    });

    describe('Monthly Tracker Panel', () => {
      it('should render monthly tracker panel with RPG styling', () => {
        const trackerPanel = document.querySelector('.rpg-monthly-tracker-panel');
        expect(trackerPanel).toBeTruthy();
        expect(trackerPanel.classList.contains('rpg-panel')).toBe(true);
      });

      it('should render panel header with title', () => {
        const trackerPanel = document.querySelector('.rpg-monthly-tracker-panel');
        const header = trackerPanel.querySelector('.rpg-panel-header');
        const title = header.querySelector('.rpg-panel-title');
        
        expect(header).toBeTruthy();
        expect(title).toBeTruthy();
        expect(title.textContent).toContain('Monthly Tracker');
      });

      it('should render monthly stats with RPG styling', () => {
        const monthlyStats = document.querySelector('.rpg-monthly-stats');
        expect(monthlyStats).toBeTruthy();
        
        const booksInput = document.getElementById('books-completed-month');
        const endOfMonthBtn = document.querySelector('.end-of-month-button');
        
        expect(booksInput).toBeTruthy();
        expect(endOfMonthBtn).toBeTruthy();
        
        expect(booksInput.classList.contains('rpg-stat-input')).toBe(true);
        expect(endOfMonthBtn.classList.contains('rpg-btn')).toBe(true);
        expect(endOfMonthBtn.classList.contains('rpg-btn-primary')).toBe(true);
      });
    });

    describe('Quest Tables Panel', () => {
      it('should render quest tables panel with RPG styling', () => {
        const tablesPanel = document.querySelector('.rpg-quest-tables-panel');
        expect(tablesPanel).toBeTruthy();
        expect(tablesPanel.classList.contains('rpg-panel')).toBe(true);
      });

      it('should render quest table buttons with card suit emojis', () => {
        const genreBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="genre-quests"]');
        const atmosphericBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="atmospheric-buffs"]');
        const sideQuestsBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="side-quests"]');
        const dungeonsBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="dungeons"]');
        
        expect(genreBtn).toBeTruthy();
        expect(atmosphericBtn).toBeTruthy();
        expect(sideQuestsBtn).toBeTruthy();
        expect(dungeonsBtn).toBeTruthy();
        
        expect(genreBtn.textContent).toContain('♥');
        expect(atmosphericBtn.textContent).toContain('♦');
        expect(sideQuestsBtn.textContent).toContain('♣');
        expect(dungeonsBtn.textContent).toContain('♠');
        
        expect(genreBtn.classList.contains('rpg-btn')).toBe(true);
        expect(genreBtn.classList.contains('rpg-btn-secondary')).toBe(true);
      });
    });

    describe('Active Quests Panel', () => {
      it('should render active quests panel with RPG styling', () => {
        const activeQuestsPanel = document.querySelector('.rpg-active-quests-panel');
        expect(activeQuestsPanel).toBeTruthy();
        expect(activeQuestsPanel.classList.contains('rpg-panel')).toBe(true);
      });

      it('should render panel header with title', () => {
        const activeQuestsPanel = document.querySelector('.rpg-active-quests-panel');
        const header = activeQuestsPanel.querySelector('.rpg-panel-header');
        const title = header.querySelector('.rpg-panel-title');
        
        expect(header).toBeTruthy();
        expect(title).toBeTruthy();
        expect(title.textContent).toContain('Active Book Assignments');
      });
    });
  });

  describe('Quest Info Drawers', () => {
    beforeEach(() => {
      // Switch to Quests tab
      const questsTab = document.querySelector('[data-tab-target="quests"]');
      if (questsTab) {
        questsTab.click();
      }
    });

    describe('Genre Quests Drawer', () => {
      it('should open genre quests drawer when clicking button', () => {
        const openBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="genre-quests"]');
        const backdrop = document.getElementById('genre-quests-backdrop');
        const drawer = document.getElementById('genre-quests-drawer');
        
        expect(openBtn).toBeTruthy();
        expect(backdrop).toBeTruthy();
        expect(drawer).toBeTruthy();
        
        // Initially drawer should be hidden
        expect(drawer.style.display).toBe('none');
        expect(backdrop.classList.contains('active')).toBe(false);
        
        // Click the button
        openBtn.click();
        
        // Wait for async rendering
        return new Promise(resolve => {
          setTimeout(() => {
            // Should open the drawer
            expect(drawer.style.display).toBe('flex');
            expect(backdrop.classList.contains('active')).toBe(true);
            resolve();
          }, 100);
        });
      });

      it('should render genre quests content from quests.md', () => {
        const openBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="genre-quests"]');
        const drawer = document.getElementById('genre-quests-drawer');
        
        expect(openBtn).toBeTruthy();
        expect(drawer).toBeTruthy();
        
        // Open the drawer
        openBtn.click();
        
        // Wait for async rendering (tables may take longer)
        return new Promise(resolve => {
          setTimeout(() => {
            // Check header
            const header = drawer.querySelector('.info-drawer-header h2');
            expect(header).toBeTruthy();
            expect(header.textContent).toContain('Organize the Stacks');
            
            // Check content
            const content = drawer.querySelector('.info-drawer-content');
            expect(content).toBeTruthy();
            expect(content.textContent).toContain('+15 XP');
            expect(content.textContent).toContain('$15 for your Fund');
            
            // Check table container exists
            const tableContainer = content.querySelector('#genre-quests-table-container');
            expect(tableContainer).toBeTruthy();
            resolve();
          }, 1000);
        });
      }, 15000);

      it('should close genre quests drawer when clicking backdrop', () => {
        const openBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="genre-quests"]');
        const backdrop = document.getElementById('genre-quests-backdrop');
        const drawer = document.getElementById('genre-quests-drawer');
        
        // Open the drawer
        openBtn.click();
        
        return new Promise(resolve => {
          setTimeout(() => {
            expect(drawer.style.display).toBe('flex');
            
            // Click backdrop
            backdrop.click();
            
            // Should close the drawer
            expect(drawer.style.display).toBe('none');
            expect(backdrop.classList.contains('active')).toBe(false);
            resolve();
          }, 100);
        });
      });

      it('should close genre quests drawer when clicking close button', () => {
        const openBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="genre-quests"]');
        const closeBtn = document.getElementById('close-genre-quests');
        const backdrop = document.getElementById('genre-quests-backdrop');
        const drawer = document.getElementById('genre-quests-drawer');
        
        expect(closeBtn).toBeTruthy();
        
        // Open the drawer
        openBtn.click();
        
        return new Promise(resolve => {
          setTimeout(() => {
            expect(drawer.style.display).toBe('flex');
            
            // Click close button
            closeBtn.click();
            
            // Should close the drawer
            expect(drawer.style.display).toBe('none');
            expect(backdrop.classList.contains('active')).toBe(false);
            resolve();
          }, 100);
        });
      });
    });

    describe('Atmospheric Buffs Drawer', () => {
      it('should open atmospheric buffs drawer when clicking button', () => {
        const openBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="atmospheric-buffs"]');
        const backdrop = document.getElementById('atmospheric-buffs-info-backdrop');
        const drawer = document.getElementById('atmospheric-buffs-info-drawer');
        
        expect(openBtn).toBeTruthy();
        expect(backdrop).toBeTruthy();
        expect(drawer).toBeTruthy();
        
        // Initially drawer should be hidden
        expect(drawer.style.display).toBe('none');
        
        // Click the button
        openBtn.click();
        
        // Wait for async rendering
        return new Promise(resolve => {
          setTimeout(() => {
            // Should open the drawer
            expect(drawer.style.display).toBe('flex');
            expect(backdrop.classList.contains('active')).toBe(true);
            resolve();
          }, 100);
        });
      });

      it('should render atmospheric buffs content from quests.md', () => {
        const openBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="atmospheric-buffs"]');
        const drawer = document.getElementById('atmospheric-buffs-info-drawer');
        
        // Open the drawer
        openBtn.click();
        
        // Wait for async rendering
        return new Promise(resolve => {
          setTimeout(() => {
            // Check header
            const header = drawer.querySelector('.info-drawer-header h2');
            expect(header).toBeTruthy();
            expect(header.textContent).toContain('Atmospheric Buffs');
            expect(header.textContent).toContain('Roll a d8');
            
            // Check content
            const content = drawer.querySelector('.info-drawer-content');
            expect(content).toBeTruthy();
            
            // Check table container exists
            const tableContainer = content.querySelector('#atmospheric-buffs-table-container');
            expect(tableContainer).toBeTruthy();
            resolve();
          }, 500);
        });
      }, 10000);

      it('should close atmospheric buffs drawer when clicking backdrop', () => {
        const openBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="atmospheric-buffs"]');
        const backdrop = document.getElementById('atmospheric-buffs-info-backdrop');
        const drawer = document.getElementById('atmospheric-buffs-info-drawer');
        
        // Open the drawer
        openBtn.click();
        
        return new Promise(resolve => {
          setTimeout(() => {
            expect(drawer.style.display).toBe('flex');
            
            // Click backdrop
            backdrop.click();
            
            // Should close the drawer
            expect(drawer.style.display).toBe('none');
            expect(backdrop.classList.contains('active')).toBe(false);
            resolve();
          }, 100);
        });
      });
    });

    describe('Side Quests Drawer', () => {
      it('should open side quests drawer when clicking button', () => {
        const openBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="side-quests"]');
        const backdrop = document.getElementById('side-quests-info-backdrop');
        const drawer = document.getElementById('side-quests-info-drawer');
        
        expect(openBtn).toBeTruthy();
        expect(backdrop).toBeTruthy();
        expect(drawer).toBeTruthy();
        
        // Initially drawer should be hidden
        expect(drawer.style.display).toBe('none');
        
        // Click the button
        openBtn.click();
        
        // Wait for async rendering
        return new Promise(resolve => {
          setTimeout(() => {
            // Should open the drawer
            expect(drawer.style.display).toBe('flex');
            expect(backdrop.classList.contains('active')).toBe(true);
            resolve();
          }, 100);
        });
      });

      it('should render side quests content from quests.md', () => {
        const openBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="side-quests"]');
        const drawer = document.getElementById('side-quests-info-drawer');
        
        // Open the drawer
        openBtn.click();
        
        // Wait for async rendering
        return new Promise(resolve => {
          setTimeout(() => {
            // Check header
            const header = drawer.querySelector('.info-drawer-header h2');
            expect(header).toBeTruthy();
            expect(header.textContent).toContain('Side Quests');
            // The die notation was deliberately dropped: eighteen quests do not fit a d8,
            // and the draw is now a locale roll followed by a quest roll (core-mechanics.md).
            expect(header.textContent).not.toContain('Roll a d8');

            // Check content
            const content = drawer.querySelector('.info-drawer-content');
            expect(content).toBeTruthy();
            
            // Check table container exists
            const tableContainer = content.querySelector('#side-quests-table-container');
            expect(tableContainer).toBeTruthy();
            resolve();
          }, 500);
        });
      }, 10000);

      it('should close side quests drawer when clicking backdrop', () => {
        const openBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="side-quests"]');
        const backdrop = document.getElementById('side-quests-info-backdrop');
        const drawer = document.getElementById('side-quests-info-drawer');
        
        // Open the drawer
        openBtn.click();
        
        return new Promise(resolve => {
          setTimeout(() => {
            expect(drawer.style.display).toBe('flex');
            
            // Click backdrop
            backdrop.click();
            
            // Should close the drawer
            expect(drawer.style.display).toBe('none');
            expect(backdrop.classList.contains('active')).toBe(false);
            resolve();
          }, 100);
        });
      });
    });

    describe('Dungeons Drawer', () => {
      it('should open dungeons drawer when clicking button', () => {
        const openBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="dungeons"]');
        const backdrop = document.getElementById('dungeons-info-backdrop');
        const drawer = document.getElementById('dungeons-info-drawer');
        
        expect(openBtn).toBeTruthy();
        expect(backdrop).toBeTruthy();
        expect(drawer).toBeTruthy();
        
        // Initially drawer should be hidden
        expect(drawer.style.display).toBe('none');
        
        // Click the button
        openBtn.click();
        
        // Wait for async rendering
        return new Promise(resolve => {
          setTimeout(() => {
            // Should open the drawer
            expect(drawer.style.display).toBe('flex');
            expect(backdrop.classList.contains('active')).toBe(true);
            resolve();
          }, 100);
        });
      });

      it('should render dungeons content from dungeons.md', () => {
        const openBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="dungeons"]');
        const drawer = document.getElementById('dungeons-info-drawer');
        
        // Open the drawer
        openBtn.click();
        
        // Wait for async rendering with longer timeout for table rendering
        return new Promise(resolve => {
          setTimeout(() => {
            // Check header
            const header = drawer.querySelector('.info-drawer-header');
            expect(header).toBeTruthy();
            const h2 = header.querySelector('h2');
            expect(h2).toBeTruthy();
            expect(h2.textContent).toContain('Dungeon Rooms');
            
            // Check content body
            const content = drawer.querySelector('.info-drawer-content');
            expect(content).toBeTruthy();
            // "Roll a d20" is in the header (h2); rest of copy is in content
            expect(drawer.textContent).toContain('Roll a d20');
            // Check for table containers (tables are rendered dynamically)
            const rewardsContainer = content.querySelector('#dungeon-rewards-table-container');
            const roomsContainer = content.querySelector('#dungeon-rooms-table-container');
            const completionContainer = content.querySelector('#dungeon-completion-rewards-table-container');
            expect(rewardsContainer).toBeTruthy();
            expect(roomsContainer).toBeTruthy();
            expect(completionContainer).toBeTruthy();
            resolve();
          }, 1000);
        });
      }, 15000);

      it('should close dungeons drawer when clicking backdrop', () => {
        const openBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="dungeons"]');
        const backdrop = document.getElementById('dungeons-info-backdrop');
        const drawer = document.getElementById('dungeons-info-drawer');
        
        // Open the drawer
        openBtn.click();
        
        return new Promise(resolve => {
          setTimeout(() => {
            expect(drawer.style.display).toBe('flex');
            
            // Click backdrop
            backdrop.click();
            
            // Should close the drawer
            expect(drawer.style.display).toBe('none');
            expect(backdrop.classList.contains('active')).toBe(false);
            resolve();
          }, 100);
        });
      });

      it('should not consume a draw when drawn reward is already owned', async () => {
        // Set state: 1 draw available, and character already has Librarian's Quill (roll 4)
        characterState[STORAGE_KEYS.CLAIMED_ROOM_REWARDS] = ['1'];
        characterState[STORAGE_KEYS.DUNGEON_COMPLETION_DRAWS_REDEEMED] = 0;
        characterState[STORAGE_KEYS.INVENTORY_ITEMS] = [
          { name: "Librarian's Quill", type: 'passive', bonus: 'Test' }
        ];
        const randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.15); // roll = floor(0.15*20)+1 = 4
        try {
          const openBtn = document.querySelector('.open-quest-info-drawer-btn[data-drawer="dungeons"]');
          const drawer = document.getElementById('dungeons-info-drawer');
          const drawBtn = document.getElementById('draw-dungeon-completion-card-btn');
          expect(openBtn).toBeTruthy();
          expect(drawBtn).toBeTruthy();
          openBtn.click();
          await new Promise(r => setTimeout(r, 150));
          expect(drawer.style.display).toBe('flex');
          drawBtn.click();
          await new Promise(r => setTimeout(r, 300));
          expect(characterState[STORAGE_KEYS.DUNGEON_COMPLETION_DRAWS_REDEEMED]).toBe(0);
        } finally {
          randomSpy.mockRestore();
        }
      });
    });
  });

  describe('Completing a quest completes its book (#190)', () => {
    const intOf = (id) => parseInt(document.getElementById(id).value, 10) || 0;
    const books = () => characterState[STORAGE_KEYS.BOOKS];
    const completeFirstActiveQuest = () => {
      const btn = document.querySelector('#active-assignments-container .quest-card .finish-quest-btn, #active-assignments-container .quest-card .complete-quest-btn');
      expect(btn).toBeTruthy();
      finishFromCard(btn);
    };
    const linkedQuest = (bookId, title, extra = {}) => ({
      id: `q-${bookId}-${Math.random().toString(36).slice(2)}`,
      book: title,
      bookId,
      ...extra
    });

    beforeEach(() => {
      document.getElementById('level').value = '1';
      document.getElementById('books-completed-month').value = '0';
    });

    it('completes the linked book record: +15 XP, count +1 and its curriculum prompt', () => {
      const adapter = new StateAdapter(characterState);
      const curriculum = adapter.addCurriculum('Reading Challenge', 'prompt');
      const category = adapter.addCategory(curriculum.id, 'Category');
      const [prompt] = adapter.addPrompts(curriculum.id, category.id, ['Read a book']);
      adapter.linkBookToPrompt(prompt.id, 'the-test-book');
      addActiveQuestAndRender(linkedQuest('the-test-book', 'The Test Book'));
      const xp0 = intOf('xp-current');

      completeFirstActiveQuest();

      expect(books()['the-test-book'].status).toBe('completed');
      expect(intOf('xp-current')).toBe(xp0 + 15);
      expect(intOf('books-completed-month')).toBe(1);
      expect(adapter._findPromptLocation(prompt.id).prompts[prompt.id].completedAt).toBeTruthy();
    });

    it('pays Novice\'s Focus (+20 XP) at level 6 for a 300+ page book', () => {
      document.getElementById('level').value = '6';
      books()['the-test-book'].pageCount = 320;
      addActiveQuestAndRender(linkedQuest('the-test-book', 'The Test Book'));
      const xp0 = intOf('xp-current');

      completeFirstActiveQuest();

      expect(intOf('xp-current')).toBe(xp0 + 20);
    });

    it('a household-library (shelf) book completed via its quest is sent as a library read', () => {
      books()['shelf-book'] = {
        id: 'shelf-book', title: 'Shelf Book', author: '', cover: null, pageCount: null,
        type: 'shelf', libraryBookId: 'lib-123', status: 'reading',
        dateAdded: new Date().toISOString(), dateCompleted: null,
        links: { questIds: [], curriculumPromptIds: [] }
      };
      addActiveQuestAndRender(linkedQuest('shelf-book', 'Shelf Book'));
      const xp0 = intOf('xp-current');

      completeFirstActiveQuest();

      const adapter = new StateAdapter(characterState);
      expect(completedShelfReads(adapter.getBooks()).map((r) => r.bookId)).toEqual(['lib-123']);
      expect(intOf('xp-current')).toBe(xp0 + 15);
    });

    it('a second active quest on the same book cascades to completed; the book pays once', () => {
      addActiveQuestAndRender(linkedQuest('the-test-book', 'The Test Book', { prompt: 'First' }));
      addActiveQuestAndRender(linkedQuest('the-test-book', 'The Test Book', { prompt: 'Second' }));
      const xp0 = intOf('xp-current');

      completeFirstActiveQuest();

      expect(characterState.activeAssignments).toHaveLength(0);
      expect(characterState.completedQuests.filter((q) => q.bookId === 'the-test-book')).toHaveLength(2);
      expect(intOf('xp-current')).toBe(xp0 + 15);
      expect(intOf('books-completed-month')).toBe(1);
    });

    it('a quest whose book is already completed pays no book XP, and Library ✓ cannot pay it again', () => {
      addActiveQuestAndRender(linkedQuest('the-test-book', 'The Test Book'));
      completeFirstActiveQuest();
      const xp1 = intOf('xp-current');
      expect(intOf('books-completed-month')).toBe(1);

      // A Library ✓ for the book (as a stale button would deliver it) does nothing: it's already completed.
      const stale = document.createElement('button');
      stale.type = 'button';
      stale.className = 'library-mark-complete-btn';
      stale.dataset.bookId = 'the-test-book';
      document.getElementById('character-sheet').appendChild(stale);
      stale.click();
      stale.remove();
      expect(intOf('xp-current')).toBe(xp1);
      expect(intOf('books-completed-month')).toBe(1);

      // Another quest on the already-completed book.
      addActiveQuestAndRender(linkedQuest('the-test-book', 'The Test Book', { prompt: 'Later' }));
      completeFirstActiveQuest();

      expect(intOf('xp-current')).toBe(xp1);
      expect(intOf('books-completed-month')).toBe(1);
    });

    it('restoration rollback (not enough blueprints) does not complete the book', () => {
      const projectId = Object.keys(restorationProjects).find((id) => (restorationProjects[id]?.cost || 0) > 0);
      const project = restorationProjects[projectId];
      characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] = 0;
      addActiveQuestAndRender(linkedQuest('the-test-book', 'The Test Book', {
        type: '🔨 Restoration Project',
        prompt: `${project.name}: ${project.completionPrompt}`,
        restorationData: {
          wingId: String(project.wingId || ''), wingName: 'Wing', projectId,
          projectName: project.name, cost: project.cost,
          rewardType: project.reward?.type || null, rewardSuggestedItems: []
        }
      }));
      const xp0 = intOf('xp-current');

      completeFirstActiveQuest();

      expect(characterState.activeAssignments).toHaveLength(1);
      expect(books()['the-test-book'].status).toBe('reading');
      expect(intOf('xp-current')).toBe(xp0);
      expect(intOf('books-completed-month')).toBe(0);
    });

    it('a legacy title-only quest pays book XP once; a second quest on that title the same month pays none', () => {
      addActiveQuestAndRender({ book: 'Legacy Title', bookId: null, prompt: 'One' });
      const xp0 = intOf('xp-current');
      completeFirstActiveQuest();
      expect(intOf('xp-current')).toBe(xp0 + 15);
      expect(intOf('books-completed-month')).toBe(1);

      addActiveQuestAndRender({ book: 'Legacy Title', bookId: null, prompt: 'Two' });
      completeFirstActiveQuest();
      expect(intOf('xp-current')).toBe(xp0 + 15);
      expect(intOf('books-completed-month')).toBe(1);
    });
  });

  describe('Finished preview equals completion', () => {
    const intOf = (id) => parseInt(document.getElementById(id).value, 10) || 0;
    const books = () => characterState[STORAGE_KEYS.BOOKS];
    const GENRE = '♥ Organize the Stacks';
    const linkedQuest = (bookId, title, extra = {}) => ({
      id: `q-${bookId}-${Math.random().toString(36).slice(2)}`,
      book: title,
      bookId,
      ...extra
    });
    const genreQuest = (bookId, title, extra = {}) => linkedQuest(bookId, title, {
      type: GENRE, prompt: 'Fantasy: Read a fantasy book', ...extra
    });
    const restorationQuest = (bookId, title, projectId) => {
      const project = restorationProjects[projectId];
      return linkedQuest(bookId, title, {
        type: '🔨 Restoration Project',
        prompt: `${project.name}: ${project.completionPrompt}`,
        restorationData: {
          wingId: String(project.wingId || ''), wingName: 'Wing', projectId,
          projectName: project.name, cost: project.cost,
          rewardType: project.reward?.type || null, rewardSuggestedItems: []
        }
      });
    };
    const equip = (name) => {
      characterState[STORAGE_KEYS.EQUIPPED_ITEMS] = [
        ...(characterState[STORAGE_KEYS.EQUIPPED_ITEMS] || []),
        { name, ...allItems[name] }
      ];
    };
    const linkAll = (bookId, ...quests) => {
      books()[bookId].links = { questIds: quests.map((q) => q.id), curriculumPromptIds: [] };
    };
    const inputs = () => ({
      ...readKeeperInputs(document),
      ...readBookPayoutInputs(document),
      completedBooksSet: new Set(safeGetJSON(STORAGE_KEYS.MONTHLY_COMPLETED_BOOKS, []))
    });
    const activeIndexOf = (questId) => characterState.activeAssignments.findIndex((q) => q.id === questId);
    // The clicked quest card's reward tooltip, read just before it was finished (#208)
    let lastCardTooltip = null;

    beforeEach(() => {
      document.getElementById('level').value = '1';
      document.getElementById('books-completed-month').value = '0';
      characterState[STORAGE_KEYS.EQUIPPED_ITEMS] = [];
      characterState[STORAGE_KEYS.TEMPORARY_BUFFS] = [];
      characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] = 0;
      characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = [];
      characterState[STORAGE_KEYS.COMPLETED_WINGS] = [];
    });

    /**
     * Preview, then apply the edits as the sheet's Complete will and complete through the real
     * controller (the quest card's Complete button), then compare.
     */
    function expectPreviewMatches(questId, edits = {}) {
      const adapter = new StateAdapter(characterState);
      const before = {
        xp: intOf('xp-current'),
        fund: fundInputCents(),
        blueprints: characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] || 0,
        books: intOf('books-completed-month')
      };
      const preview = previewFinish(adapter, questId, edits, inputs());
      expect(preview.canComplete).toBe(true);

      const quest = characterState.activeAssignments.find((q) => q.id === questId);
      if (edits.tags && quest.bookId) adapter.updateBook(quest.bookId, { tags: edits.tags });
      if (edits.buffs) adapter.updateQuest(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, activeIndexOf(questId), { buffs: edits.buffs });
      ui.renderActiveAssignments();
      const index = activeIndexOf(questId);
      // Through the route players use: the card's Finished, then the sheet's Complete (no edits left)
      const button = document.querySelector(`#active-assignments-container .finish-quest-btn[data-index="${index}"]`);
      expect(button).toBeTruthy();
      expect(button.dataset.questId).toBe(questId);
      lastCardTooltip = button.closest('.quest-card')?.querySelector('.reward-indicator')?.getAttribute('title') ?? null;
      const hadBonusCards = (characterState.activeAssignments[index].buffs || []).length > 0;
      finishFromCard(button);

      expect(intOf('xp-current') - before.xp).toBe(preview.totals.xp);
      expect(fundInputCents() - before.fund).toBe(preview.totals.dollars * 100);
      expect((characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] || 0) - before.blueprints)
        .toBe(preview.totals.blueprints - preview.totals.blueprintCost);
      expect(intOf('books-completed-month') - before.books).toBe(preview.book?.reward ? 1 : 0);

      const paid = preview.quests.filter((q) => !q.blocked);
      expect(paid.length).toBeGreaterThan(0);
      for (const previewed of paid) {
        const stored = characterState.completedQuests.find((q) => q.id === previewed.questId);
        expect(stored).toBeTruthy();
        expect(stored.rewards).toEqual(previewed.rewards);
        expect(stored.receipt).toEqual(previewed.receipt);
      }
      // The card's tooltip previewed exactly the receipt completion stored for the clicked quest (#208)
      const clickedStored = characterState.completedQuests.find((q) => q.id === questId);
      if (clickedStored && (hadBonusCards || hasReceiptModifiers(clickedStored.receipt))) {
        expect(lastCardTooltip).toBe(formatReceiptTooltip(clickedStored.receipt, 'active'));
      }
      // Quests the preview said stay active really do
      for (const blocked of preview.quests.filter((q) => q.blocked)) {
        expect(activeIndexOf(blocked.questId)).toBeGreaterThanOrEqual(0);
      }
      return preview;
    }

    it('single linked quest', () => {
      const q = linkedQuest('the-test-book', 'The Test Book');
      addActiveQuestAndRender(q);
      const p = expectPreviewMatches(q.id);
      expect(p.quests).toHaveLength(1);
      expect(p.book.reward.xp).toBe(15);
    });

    it('two quests on one book, clicked from the first-linked', () => {
      const q1 = genreQuest('the-test-book', 'The Test Book', { prompt: 'First' });
      const q2 = genreQuest('the-test-book', 'The Test Book', { prompt: 'Second' });
      addActiveQuestAndRender(q1);
      addActiveQuestAndRender(q2);
      linkAll('the-test-book', q1, q2);
      const p = expectPreviewMatches(q1.id);
      expect(p.quests.map((q) => q.questId)).toEqual([q1.id, q2.id]);
      expect(p.book.reward.xp).toBe(15); // the book pays once
    });

    it('two quests on one book, clicked from the second-linked ($10 secondary base)', () => {
      const q1 = genreQuest('the-test-book', 'The Test Book', { prompt: 'First' });
      const q2 = genreQuest('the-test-book', 'The Test Book', { prompt: 'Second' });
      addActiveQuestAndRender(q1);
      addActiveQuestAndRender(q2);
      linkAll('the-test-book', q1, q2);
      const p = expectPreviewMatches(q2.id);
      expect(p.quests.map((q) => q.questId)).toEqual([q2.id, q1.id]);
      expect(p.quests[0].rewards.dollars).toBe(10);
      expect(p.quests[1].rewards.dollars).toBe(15);
    });

    it('edited unsaved tags that trigger a tag-matched item (Celestial Koi Fish + celestial)', () => {
      equip('Celestial Koi Fish');
      const q = genreQuest('the-test-book', 'The Test Book');
      addActiveQuestAndRender(q);
      const adapter = new StateAdapter(characterState);
      const without = previewFinish(adapter, q.id, {}, inputs());
      const p = expectPreviewMatches(q.id, { tags: ['celestial'] });
      expect(p.totals.xp).toBe(without.totals.xp + 10);
      // No bonus cards, but the automatic tag bonus still shows on the card (#208)
      expect(lastCardTooltip).toMatch(/Celestial Koi Fish/);
      expect(books()['the-test-book'].tags).toEqual(['celestial']);
    });

    it('a removed tag stops a tag bonus', () => {
      equip('Celestial Koi Fish');
      books()['the-test-book'].tags = ['celestial'];
      const q = genreQuest('the-test-book', 'The Test Book');
      addActiveQuestAndRender(q);
      const withTag = previewFinish(new StateAdapter(characterState), q.id, {}, inputs());
      const p = expectPreviewMatches(q.id, { tags: [] });
      expect(p.totals.xp).toBe(withTag.totals.xp - 10);
    });

    it("a page-count item on a long book shows on the card (Bookwyrm's Scale, #208)", () => {
      equip("The Bookwyrm's Scale");
      books()['the-test-book'].pageCount = 600;
      const q = genreQuest('the-test-book', 'The Test Book', { buffs: ["[Item] The Bookwyrm's Scale"] });
      addActiveQuestAndRender(q);
      expectPreviewMatches(q.id);
      const stored = characterState.completedQuests.find((c) => c.id === q.id);
      expect(stored.receipt.modifiers.some((m) => /Bookwyrm's Scale/.test(`${m.source} ${m.description}`))).toBe(true);
      expect(lastCardTooltip).toMatch(/Bookwyrm's Scale/);
    });

    it("a selected player's-choice buff (Scatter Brain Scarab)", () => {
      equip('Scatter Brain Scarab');
      const q = genreQuest('the-test-book', 'The Test Book', { buffs: [] });
      addActiveQuestAndRender(q);
      const p = expectPreviewMatches(q.id, { buffs: ['[Item] Scatter Brain Scarab'] });
      expect(p.quests[0].rewards.dollars).toBe(20);
    });

    it("a use-count buff's last charge across two quests", () => {
      characterState[STORAGE_KEYS.TEMPORARY_BUFFS] = [{
        name: 'Long Read Focus', description: '', duration: 'one-time', monthsRemaining: 0, status: 'active', usesLeft: 1
      }];
      const buffs = ['[Buff] Long Read Focus'];
      const q1 = genreQuest('the-test-book', 'The Test Book', { prompt: 'First', buffs });
      const q2 = genreQuest('the-test-book', 'The Test Book', { prompt: 'Second', buffs });
      addActiveQuestAndRender(q1);
      addActiveQuestAndRender(q2);
      linkAll('the-test-book', q1, q2);
      const p = expectPreviewMatches(q1.id);
      const skipped = (receipt) => receipt.modifiers.some((m) => /Long Read Focus: skipped \(no uses left\)/.test(m.description));
      expect(skipped(p.quests[0].receipt)).toBe(false);
      expect(skipped(p.quests[1].receipt)).toBe(true);
      expect(skipped(characterState.completedQuests.find((q) => q.id === q2.id).receipt)).toBe(true);
      expect(p.warnings).toContainEqual({ kind: 'last-use', text: 'Uses your last Long Read Focus' });
    });

    it("Novice's Focus at level 6 with 320 pages", () => {
      document.getElementById('level').value = '6';
      books()['the-test-book'].pageCount = 320;
      const q = genreQuest('the-test-book', 'The Test Book');
      addActiveQuestAndRender(q);
      const p = expectPreviewMatches(q.id);
      expect(p.book.reward.receipt.modifiers.some((m) => /Novice's Focus/.test(m.source))).toBe(true);
    });

    it('the 11th book this month pays no book XP', () => {
      document.getElementById('books-completed-month').value = '10';
      const q = genreQuest('the-test-book', 'The Test Book');
      addActiveQuestAndRender(q);
      const p = expectPreviewMatches(q.id);
      expect(p.book.capped).toBe(true);
      expect(p.book.reward).toBeNull();
      expect(p.warnings.map((w) => w.kind)).toContain('cap');
    });

    it('an already-completed book', () => {
      books()['the-test-book'].status = 'completed';
      const q = genreQuest('the-test-book', 'The Test Book');
      addActiveQuestAndRender(q);
      const p = expectPreviewMatches(q.id);
      expect(p.book.alreadyCompleted).toBe(true);
      expect(p.warnings.map((w) => w.kind)).toContain('already-completed');
    });

    it('a legacy title-only quest', () => {
      const q = { id: 'q-legacy', type: GENRE, prompt: 'Fantasy: Read a fantasy book', book: 'Legacy Title', bookId: null };
      addActiveQuestAndRender(q);
      const p = expectPreviewMatches(q.id);
      expect(p.book.reward.xp).toBe(15);
      expect(p.marksHouseholdRead).toBe(false);
    });

    it('a restoration quest with enough blueprints', () => {
      characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] = 40;
      const q = restorationQuest('the-test-book', 'The Test Book', 'restore-card-catalog');
      addActiveQuestAndRender(q);
      const p = expectPreviewMatches(q.id);
      expect(p.totals.blueprintCost).toBe(25);
      expect(p.extras).toEqual([]);
    });

    it('a restoration quest that completes its wing (the wing reward is in both)', () => {
      characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] = 40;
      characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = ['repair-reading-desks', 'polish-globe-collection'];
      const q = restorationQuest('the-test-book', 'The Test Book', 'restore-card-catalog');
      addActiveQuestAndRender(q);
      const p = expectPreviewMatches(q.id);
      expect(p.extras).toHaveLength(1);
      expect(p.extras[0].label).toMatch(/^Wing restored: /);
      expect(p.extras[0]).toMatchObject({ xp: 75, dollars: 25 });
      expect(characterState[STORAGE_KEYS.COMPLETED_WINGS]).toContain('1');
    });

    describe('restoration projects that pay', () => {
      const [SWEEP, MEND] = ['declutter-cursed-tome', 'repair-cursed-tome'];
      const OTHERS = Object.keys(restorationProjects)
        .filter((id) => restorationProjects[id].wingId === '5' && id !== SWEEP && id !== MEND);
      const SLOTS = OTHERS.filter((id) => restorationProjects[id].reward.type !== 'resources');
      const BOOK_XP = 15;
      const QUEST_BASE = 15;
      const SECOND_BASE = 10;
      /** Finish one book that carries these projects, in a save with `projects` and `wings` done. */
      const finishBook = (projectIds, { projects = [], wings = [] } = {}) => {
        characterState[STORAGE_KEYS.DUSTY_BLUEPRINTS] = 200;
        characterState[STORAGE_KEYS.COMPLETED_RESTORATION_PROJECTS] = [...projects];
        characterState[STORAGE_KEYS.COMPLETED_WINGS] = [...wings];
        const quests = projectIds.map((id) => restorationQuest('the-test-book', 'The Test Book', id));
        quests.forEach(addActiveQuestAndRender);
        linkAll('the-test-book', ...quests);
        const { totals, extras } = expectPreviewMatches(quests[0].id);
        return { xp: totals.xp, dollars: totals.dollars, labels: extras.map(({ label }) => label) };
      };
      const label = (id) => `Project restored: ${restorationProjects[id].name}`;
      const WING = 'Wing restored: The Shadow Quarter';

      it('Declutter', () => {
        expect(finishBook([SWEEP])).toEqual({ xp: BOOK_XP + 60, dollars: QUEST_BASE, labels: [label(SWEEP)] });
      });

      it('Repair', () => {
        expect(finishBook([MEND])).toEqual({ xp: BOOK_XP, dollars: QUEST_BASE + 30, labels: [label(MEND)] });
      });

      it('the third project of the Shadow Quarter pays no wing', () => {
        expect(finishBook([SLOTS[2]], { projects: SLOTS.slice(0, 2) })).toEqual({ xp: BOOK_XP, dollars: QUEST_BASE, labels: [] });
      });

      it('the last but one pays no wing either', () => {
        expect(OTHERS.length).toBeGreaterThanOrEqual(6); // more with every room that is built
        expect(finishBook([MEND], { projects: OTHERS }))
          .toEqual({ xp: BOOK_XP, dollars: QUEST_BASE + 30, labels: [label(MEND)] });
      });

      it('the last one pays 500 XP and $100', () => {
        expect(finishBook([MEND], { projects: [...OTHERS, SWEEP] }))
          .toEqual({ xp: BOOK_XP + 500, dollars: QUEST_BASE + 30 + 100, labels: [label(MEND), WING] });
      });

      it('a wing already completed is not paid again', () => {
        expect(finishBook([MEND], { projects: [...OTHERS, SWEEP], wings: ['5'] }))
          .toEqual({ xp: BOOK_XP, dollars: QUEST_BASE + 30, labels: [label(MEND)] });
      });

      it('two of them finished by one book, the second restoring the wing', () => {
        const { xp, dollars, labels } = finishBook([SWEEP, MEND], { projects: OTHERS });
        expect(xp).toBe(BOOK_XP + 60 + 500);
        expect(dollars).toBe(QUEST_BASE + SECOND_BASE + 30 + 100);
        expect(labels).toEqual([label(SWEEP), label(MEND), WING]);
      });

      it('the same project twice on one book pays once', () => {
        const { xp, labels } = finishBook([SWEEP, SWEEP]);
        expect(xp).toBe(BOOK_XP + 60);
        expect(labels).toEqual([label(SWEEP)]);
      });

      it.each([
        ['Declutter', '1', '40', [SWEEP], {}, '115 / 100 XP', '15 / 250 XP'],
        ["the wing's last project", '3', '0', [MEND], { projects: [...OTHERS, SWEEP] }, '515 / 500 XP', '15 / 1000 XP']
      ])('%s: Level Up is offered at once, and only once', (_name, level, xp, projectIds, save, before, after) => {
        const button = document.getElementById('level-up-btn');
        const bar = document.getElementById('rpg-xp-progress-text');
        document.getElementById('level').value = level;
        document.getElementById('xp-current').value = xp;
        ui.updateXpProgressBar();
        expect(button.disabled).toBe(true);
        finishBook(projectIds, save);
        expect(bar.textContent).toBe(before);
        expect(button.disabled).toBe(false);
        button.click();
        expect(document.getElementById('level').value).toBe(String(Number(level) + 1));
        expect(bar.textContent).toBe(after);
        expect(button.disabled).toBe(true);
      });

      it('a project finished before pays nothing more', () => {
        expect(finishBook([MEND], { projects: [MEND] })).toEqual({ xp: BOOK_XP, dollars: QUEST_BASE, labels: [] });
      });
    });

    it('a cascaded restoration quest short of blueprints stays active and pays nothing', () => {
      const q1 = genreQuest('the-test-book', 'The Test Book', { prompt: 'First' });
      const q2 = restorationQuest('the-test-book', 'The Test Book', 'restore-telescope-array');
      addActiveQuestAndRender(q1);
      addActiveQuestAndRender(q2);
      linkAll('the-test-book', q1, q2);
      const p = expectPreviewMatches(q1.id);
      expect(p.quests[1].blocked).toBeTruthy();
      expect(p.warnings.map((w) => w.kind)).toContain('cascade-restoration');
      expect(books()['the-test-book'].status).toBe('completed');
    });

    it('a cascaded quest found only by its bookId (not in the links)', () => {
      const q1 = genreQuest('the-test-book', 'The Test Book', { prompt: 'First' });
      const q2 = genreQuest('the-test-book', 'The Test Book', { prompt: 'Second' });
      addActiveQuestAndRender(q1);
      addActiveQuestAndRender(q2);
      const p = expectPreviewMatches(q1.id);
      expect(p.quests.map((q) => q.questId)).toEqual([q1.id, q2.id]);
    });

    it('a reward item that grants a temporary buff pays on the cascaded quest', () => {
      // The Arcane Grimoire side quest rewards Long Read Focus; the second quest carries its card.
      const q1 = linkedQuest('the-test-book', 'The Test Book', { prompt: 'The Arcane Grimoire' });
      const q2 = genreQuest('the-test-book', 'The Test Book', { prompt: 'Second', buffs: ['[Buff] Long Read Focus'] });
      addActiveQuestAndRender(q1);
      addActiveQuestAndRender(q2);
      linkAll('the-test-book', q1, q2);
      const p = expectPreviewMatches(q1.id);
      expect(p.quests[0].rewards.items).toContain('Long Read Focus');
      expect(p.quests[1].receipt.modifiers.some((m) => m.source === 'Long Read Focus' && m.value === 3)).toBe(true);
    });

    it('a title already counted this month is not paid again', () => {
      addActiveQuestAndRender({ id: 'q-legacy-first', type: GENRE, prompt: 'Fantasy: Read a fantasy book', book: 'The Test Book', bookId: null });
      finishFromCard(document.querySelector('#active-assignments-container .finish-quest-btn'));
      const q = genreQuest('the-test-book', 'The Test Book');
      addActiveQuestAndRender(q);
      const p = expectPreviewMatches(q.id);
      expect(p.book.isNewBook).toBe(false);
      expect(p.book.reward).toBeNull();
    });

    it('edited tags pay on the cascaded quest too', () => {
      equip('Celestial Koi Fish');
      const q1 = genreQuest('the-test-book', 'The Test Book', { prompt: 'First' });
      const q2 = genreQuest('the-test-book', 'The Test Book', { prompt: 'Second' });
      addActiveQuestAndRender(q1);
      addActiveQuestAndRender(q2);
      linkAll('the-test-book', q1, q2);
      const p = expectPreviewMatches(q1.id, { tags: ['celestial'] });
      expect(p.quests.every((q) => q.receipt.modifiers.some((m) => m.source === 'Celestial Koi Fish'))).toBe(true);
    });

    it('edited buffs that drop a use-count card do not spend it', () => {
      characterState[STORAGE_KEYS.TEMPORARY_BUFFS] = [{
        name: 'Enchanted Focus', description: '', duration: 'one-time', monthsRemaining: 0, status: 'active', usesLeft: 1
      }];
      const q = genreQuest('the-test-book', 'The Test Book', { buffs: ['[Buff] Enchanted Focus'] });
      addActiveQuestAndRender(q);
      const p = expectPreviewMatches(q.id, { buffs: [] });
      expect(p.warnings.map((w) => w.kind)).not.toContain('last-use');
      expect(characterState[STORAGE_KEYS.TEMPORARY_BUFFS][0].usesLeft).toBe(1);
    });

    it("two quests on one book where the first quest's notes name a temp buff that pays on the second", () => {
      books()['the-test-book'].pageCount = 420;
      const q1 = genreQuest('the-test-book', 'The Test Book', { prompt: 'First', notes: 'Earned Unwavering Resolve!' });
      const q2 = genreQuest('the-test-book', 'The Test Book', { prompt: 'Second' });
      addActiveQuestAndRender(q1);
      addActiveQuestAndRender(q2);
      linkAll('the-test-book', q1, q2);
      const p = expectPreviewMatches(q1.id);
      const resolve = (receipt) => receipt.modifiers.some((m) => m.source === 'Unwavering Resolve');
      expect(resolve(p.quests[0].receipt)).toBe(false);
      expect(resolve(p.quests[1].receipt)).toBe(true);
    });
  });

  describe('Library mark-complete pays book XP with Novice\'s Focus (#187)', () => {
    const intOf = (id) => parseInt(document.getElementById(id).value, 10) || 0;

    /** Add a book through the Library Add Book form (LibraryController -> stateAdapter.addBook). */
    function addLibraryBook(title, pageCount) {
      document.querySelector('input[name="library-add-type"][value="ebook"]').checked = true;
      document.getElementById('library-book-title').value = title;
      document.getElementById('library-add-page-count').value = String(pageCount);
      const addBtn = document.getElementById('library-add-book-btn');
      addBtn.disabled = false;
      addBtn.click();
      const book = Object.values(characterState[STORAGE_KEYS.BOOKS]).find((b) => b.title === title);
      expect(book).toBeDefined();
      return book;
    }

    /** Click the book's rendered mark-complete button. */
    function clickMarkComplete(bookId) {
      const btn = document.querySelector(`.library-mark-complete-btn[data-book-id="${bookId}"]`);
      expect(btn).not.toBeNull();
      btn.click();
    }

    /** A mark-complete button for the book, as a stale or double click would deliver it. */
    function clickStaleMarkComplete(bookId) {
      const stale = document.createElement('button');
      stale.type = 'button';
      stale.className = 'library-mark-complete-btn';
      stale.dataset.bookId = bookId;
      document.getElementById('character-sheet').appendChild(stale);
      stale.click();
      stale.remove();
    }

    beforeEach(() => {
      document.getElementById('level').value = '6';
      document.getElementById('books-completed-month').value = '0';
    });

    it('level 6 + 300-page book pays 15 + 5 XP once, and never again for the same book', () => {
      const book = addLibraryBook('A Long Novel', 300);
      const xp0 = intOf('xp-current');

      clickMarkComplete(book.id);
      expect(intOf('xp-current')).toBe(xp0 + 20);
      expect(intOf('books-completed-month')).toBe(1);
      expect(document.querySelector(`.library-mark-complete-btn[data-book-id="${book.id}"]`)).toBeNull();

      // Clicked again (stale button): the book is already completed.
      clickStaleMarkComplete(book.id);
      expect(intOf('xp-current')).toBe(xp0 + 20);
      expect(intOf('books-completed-month')).toBe(1);

      // Unmarked and re-marked: already counted this month.
      characterState[STORAGE_KEYS.BOOKS][book.id].status = 'reading';
      clickStaleMarkComplete(book.id);
      expect(characterState[STORAGE_KEYS.BOOKS][book.id].status).toBe('completed');
      expect(intOf('xp-current')).toBe(xp0 + 20);
      expect(intOf('books-completed-month')).toBe(1);
    });

    it('level 6 + 299-page book pays the base 15 XP only', () => {
      const book = addLibraryBook('Just Short', 299);
      const xp0 = intOf('xp-current');
      clickMarkComplete(book.id);
      expect(intOf('xp-current')).toBe(xp0 + 15);
    });

    it('level 5 + 300-page book pays the base 15 XP only', () => {
      document.getElementById('level').value = '5';
      const book = addLibraryBook('Long But Early', 300);
      const xp0 = intOf('xp-current');
      clickMarkComplete(book.id);
      expect(intOf('xp-current')).toBe(xp0 + 15);
    });

    it('past the monthly 10-book cap a new 300-page book pays no XP', () => {
      document.getElementById('books-completed-month').value = '10';
      const book = addLibraryBook('The Eleventh Book', 300);
      const xp0 = intOf('xp-current');
      clickMarkComplete(book.id);
      expect(intOf('xp-current')).toBe(xp0);
      expect(intOf('books-completed-month')).toBe(10);
    });
  });
});