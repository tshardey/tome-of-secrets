import { initializeCharacterSheet } from './character-sheet.js';
import { initializeTabs } from './tabs.js';
import { initializeShellNav } from './ui/shellNav.js';
import { initializeCloudAuth } from './auth/cloudAuth.js';
import { initializeHeaderStatus } from './components/HeaderStatus.js';
import { initializeSchemaChangeBanner } from './components/schemaReloadBanner.js';

/**
 * This is the main entry point for all JavaScript on the site.
 */
// First, on every page: a save changed by another tab pauses this one until it reloads,
// and the player must be told before any page initializer tries (and is refused) to save.
initializeSchemaChangeBanner();

// Shell first: its click handler closes the More sheet before tabs.js switches sections.
initializeShellNav();
initializeTabs();
initializeCloudAuth().catch((error) => {
  console.error('Failed to initialize cloud auth:', error);
});

// Character sheet boot may be async (IndexedDB-backed state load).
// We intentionally don't block the rest of the site on it.
initializeCharacterSheet().catch((error) => {
  console.error('Failed to initialize character sheet:', error);
});

// Header stats (level, XP, Fund, Dusty Blueprints, SMP) on every page
initializeHeaderStatus().catch((error) => {
  console.error('Failed to initialize header status:', error);
});