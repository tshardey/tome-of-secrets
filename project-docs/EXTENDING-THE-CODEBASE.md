# Extending the Codebase

**Last Updated:** 2026-04-03

This guide provides straightforward instructions for adding new features to the Tome of Secrets codebase while maintaining consistency and quality.

## TCG modifier pipeline (default for deterministic mechanics)

**Authoritative spec:** [`ADR-003: TCG Modifier Pipeline`](ADR-003-tcg-modifier-pipeline.md)

New **catalog-driven, deterministic** mechanics (flat numeric rewards, prevention, monthly activations, slot unlocks tied to data) should be expressed as JSON **`effects`** on the entity in `assets/data/*.json`, validated by the effect schema, and resolved through **`EffectRegistry`** + **`ModifierPipeline`** — not as one-off branches in `RewardCalculator.js`, services, or controllers.

**Setup pattern for a new item, background perk, school benefit, mastery ability, or sanctum rule:**

1. Add or extend the entity in the appropriate JSON file with stable `id`, display fields, and an **`effects`** array using the trigger / condition / modifier shape from ADR-003.
2. Run `node scripts/generate-data.js` and `cd tests && npm run validate-data`.
3. If the pipeline cannot yet express the interaction, document why and use the **legacy** `rewardModifier` or controller path — but **never** duplicate the same bonus in both pipeline and legacy code (ADR-003 “fence” against double application).

Subjective mechanics (player decides if it applies) may correctly stay on legacy paths only.

## Engineering expectations

- **DRY:** One source of truth in JSON; derive legacy shapes in `data.js` when needed; reuse services and helpers instead of copying logic.
- **Testing:** **Pragmatic, not strict TDD** — add tests for pipelines, pure functions, migrations, and regressions; do not require test-first for every UI change. Keep `dataContracts` and integration tests honest when you touch `effects` or catalog shape.
- **Frontend:** Follow controller → StateAdapter → service → view model → pure renderer layering. Match existing **Dark Academia** styling (`assets/css/`, existing sheet patterns).

## Table of Contents

1. [Adding New Game Content](#adding-new-game-content)
2. [Adding New State/Data](#adding-new-statedata)
3. [Adding New UI Features](#adding-new-ui-features)
4. [Service Extraction Pattern](#service-extraction-pattern)
5. [View Model Pattern](#view-model-pattern)
6. [Pure UI Renderer Pattern](#pure-ui-renderer-pattern)
7. [Following Existing Patterns](#following-existing-patterns)
8. [Gotchas worth knowing before you hit them](#gotchas-worth-knowing-before-you-hit-them)
9. [Testing Requirements](#testing-requirements)

---

## Adding New Game Content

### Items, Rewards, Quests, etc.

**Current Location (JSON source of truth):** `/assets/data/*.json`

`scripts/generate-data.js` converts JSON → JS exports consumed by the site (`assets/js/character-sheet/data.json-exports.js`) and re-exported via `assets/js/character-sheet/data.js`. Use detailed JSON as the single source of truth (e.g., `sideQuestsDetailed.json`); legacy shapes are derived programmatically inside `data.js` for backward compatibility.

**Mechanics on catalog entities:** Prefer **`effects`** arrays per [ADR-003](ADR-003-tcg-modifier-pipeline.md) for anything the pipeline can resolve. Use **`rewardModifier`** / special controller logic only for subjective or not-yet-pipeline mechanics — and avoid implementing the same rule twice.

**Steps (JSON-first workflow):**
1. Edit the appropriate JSON file under `assets/data/` (e.g., add an item to `allItems.json`)
   - **Important**: All content must have a stable `id` field (kebab-case format, e.g., `"new-item-name"`)
   - Keep existing `name` field for display purposes
   - For automated bonuses, add **`effects`** (see ADR-003); validate with `tests/dataContracts.test.js` / `validate-data`
   - See [Stable IDs](#stable-ids) for more details
2. Run the generator:
   ```bash
   node scripts/generate-data.js
   ```
3. Run data validation to catch any issues:
   ```bash
   cd tests && npm run validate-data
   ```
4. If UI needs to render new content, update the relevant renderer:
   - Character Sheet: Use view models and services (see [View Model Pattern](#view-model-pattern))
   - Rewards page: `/assets/js/page-renderers/rewardsRenderer.js`
   - Sanctum page: `/assets/js/page-renderers/sanctumRenderer.js`
   - Keeper page: `/assets/js/page-renderers/keeperRenderer.js`
   - Tables (Dungeons/Quests): `/assets/js/table-renderer.js`
5. Add tests in `/tests/*.test.js` as needed

**Example - Adding a New Item:**
```json
// In assets/data/allItems.json
{
  "New Item Name": {
    "id": "new-item-name",
    "name": "New Item Name",
    "type": "Wearable",
    "img": "assets/images/rewards/new-item-name.png",
    "bonus": "Description of the item's bonus."
  }
}
```

Then run:
```bash
node scripts/generate-data.js
cd tests && npm run validate-data
```

#### An item's `id` must equal the slug of its `name`

`rewardsRenderer.js` builds the Rewards page anchors with `slugifyId(item.name)`, and
`table-renderer.js` `linkifyItems()` builds cross-links the same way. Nothing derives an anchor
from the `id`, so if the two disagree, every `rewards.html#<id>` link in the game points at an
anchor that does not exist.

`slugifyId()` lowercases, **deletes** apostrophes (it does not replace them), and collapses
everything else non-alphanumeric to single hyphens. It keeps a leading "The":

```
"Librarian's Compass"   → librarians-compass
"The Haggler's Ledger"  → the-hagglers-ledger    ← not hagglers-ledger
```

All items satisfy this invariant, and `validate-data` now enforces it. Quest `link.url` fields
that point at `rewards.html#…` must use that same slug.

#### Card and item image filenames are derived, not chosen

`assets/js/utils/questCardImage.js` computes image paths from the entity **name**, so a rename
silently breaks the image:

| Content | Rule | Example |
|---|---|---|
| Side quests, genre quests | keeps a leading "The", strips apostrophes | `The Blind Stall` → `side-quests/the-blind-stall.png` |
| Atmospheric buffs | **drops** a leading "The" | `The Candlelight Study` → `atmospheric-buffs/candlelight-study.png` |
| Items | literal `img` field in `allItems.json`, conventionally `assets/images/rewards/<id>.png` | — |

Art is hosted in Supabase Storage, **not committed** (`git ls-files assets/images` is empty).
The CDN base strips the `assets/` prefix, so a file requested as
`assets/images/side-quests/x.png` must exist in the bucket at `images/side-quests/x.png`.
See the local-development notes in AGENTS.md — serving without `_config.supabase.yml` makes
every image 404, which looks exactly like missing art.

#### Changing a dungeon encounter's prompt

When an encounter's `defeat` or `befriend` text changes in `dungeonRooms.json`, change it in `encountersDetailed` and in `encounters`
(there with the creature's name in front), and keep the old one in `encounters` as `formerDefeat` or `formerBefriend`. Older quests
carry no encounter name and are found by their text alone, so without it those stop counting. Each holds one text, also with the
name in front. `utils/encounterPrompts.js` compares them; they are never shown or drawn. A new text has no colon: the cards read a
creature's name from the text before the first one.

### Stable IDs

**All content must have stable kebab-case IDs** for reliable references across expansions and refactoring.

**ID Requirements:**
- **Format**: kebab-case (lowercase, hyphens for spaces, e.g., `"library-restoration"`)
- **Uniqueness**: Must be unique within the content category (e.g., all items, all quests)
- **Stability**: Once assigned, never change (used for saved data references)

**Lookup Pattern:**
- Use `getItem(idOrName)` from `data.js` - supports both ID and name lookup for backward compatibility
- Similar helpers exist: `getGenreQuest()`, `getSideQuest()`, `getAbility()`, etc.

**Example:**
```javascript
import * as data from './character-sheet/data.js';

// Both work (backward compatibility):
const item1 = data.getItem('new-item-name');  // By ID (preferred)
const item2 = data.getItem('New Item Name');  // By name (legacy)
```

---

## Adding New State/Data

### ⚠️ Adding a field to a quest object

**`validateQuest()` in `dataValidator.js` is an allowlist, not a filter.** It rebuilds every
quest from an explicit object literal, so **any field it does not name is destroyed on the next
page load** — silently, with no console warning. Quests round-trip through
`validateCharacterState()` on every `loadState()`, and the validated result is saved back.

This has bitten five times: `sideQuestId` (schema v15), `branchKey` / `branchName` /
`branchCountry` (v17), and `receipt`. `isBefriend` and `tags` were still being dropped as of 2026-11.

**If you add a field to a quest, you must add it to `validateQuest()` in the same change.**
The symptom is nasty precisely because it does not show up in unit tests: the feature works
perfectly until you refresh.

The same is true of **`validateRewards()`** for anything inside `quest.rewards`. It shipped
without a `blueprints` key for months, so authored Blueprints were stripped on load and quests
displayed a reward they never paid.

**Test it at the seam, not in the unit.** A test that calls your feature directly will pass
either way. Write one that pushes a quest through `validateCharacterState()` and asserts the
field survives — see `tests/sideQuestCompletionSeam.test.js`.

**A quest's `status` mirrors its list (schema v22).** `activeAssignments` → `'active'`,
`completedQuests` → `'completed'`, `discardedQuests` → `'discarded'` (`QUEST_LIST_STATUS` in
`storageKeys.js`, the same words as the `tos_quests` projection's `quest_type`). You never set it
by hand: the StateAdapter list writes (`addActiveQuests`, `addCompletedQuests`,
`addDiscardedQuests`, `moveQuest`, `updateQuest`, …) and `validateCharacterState()` both apply
`stampQuestListStatus()`. The list stays the source of truth: code should branch on which list a
quest is in, not on `quest.status`. A new quest list needs an entry in `QUEST_LIST_STATUS`.

### Where state actually lives: localStorage vs IndexedDB

Persisted state is **split across two stores**, which is not obvious from `storageKeys.js`:

- **IndexedDB** (database `tomeOfSecrets`, version 1, object store `state`) holds the keys in
  `LARGE_STATE_KEYS` in `persistence.js` — including `activeAssignments`, `completedQuests`,
  `discardedQuests`, `books`, `equippedItems`, `inventoryItems`, the buff lists and the Fund
  deduction ledger.
- **localStorage** holds everything else — currencies, `tomeOfSecrets_schemaVersion`,
  `claimedCountries`, `series`, `completedRestorationProjects`.

`persistence.js` calls `safeRemoveJSON(key)` on every IndexedDB write, so
`localStorage.getItem('activeAssignments')` returns **`null`** on a live install. Reading or
seeding the wrong store in a test or a debugging session produces confidently wrong results —
it looks like the data was wiped when in fact it was never there.

**Crediting a reading sprint** changes two of these keys at once: `readingSprints` (the finished
sprint and its points) and `atmosphericBuffs` (its atmosphere days). `StateAdapter.creditSprint()`
does it through `updateStateKeys()`, which reads, changes and writes them in one IndexedDB
transaction. The sprint and its days are therefore saved together or not at all, and since the
update looks for the sprint's id in what is stored at that moment, a reload or a second tab cannot
credit it twice. Write `readingSprints` only this way: `saveState()` skips it, because a tab's older
copy would erase a sprint finished in another tab. Use `updateStateKeys()` for any other change that
must not lose what another tab wrote; it takes only `LARGE_STATE_KEYS`, and its update must be
synchronous.

**Buying a decoration for the Heart room** works the same way. A purchase is one record in
`roomPurchases`, `{ id, price, boughtAt }`, and that record is both the payment and the proof of
ownership. There is no stored total: `pointBalance()` in `sprintRules.js` works the balance out from the
sprints' points minus the prices paid, and never returns less than 0. `price` is what was paid, so
changing a price later changes nobody's balance.

`StateAdapter.buyDecoration(itemId)` reads `readingSprints` and `roomPurchases`, checks them and adds the
record in one `updateStateKeys()` transaction. That is why purchases have their own key beside the
sprints: `roomDecor` is in localStorage, where checking the points and paying would be two steps, and
two tabs could spend the same points. It writes nothing when

- the item is already owned (`{ ok: true, bought: false }`);
- its group is locked (`locked`), or there are too few points (`short`). What unlocks a group is
  `getRepairsInRoom()`: repairs that are finished and saved as shown. The Decorate screen asks it too;
- the stored save is not the one this tab was showing, for example after another account signed in
  (`changed`);
- the item is not in the shop (`unknown`), or the write failed (`storage`).

What is on show is a separate matter: `setDecorInUse()` and `setSkinTone()` write `roomDecor`, and
`lookOf()` in `decorRules.js` shows the original for anything not owned. Write `roomPurchases` only
through `buyDecoration()`. `saveState()` skips it, and it is in `TRANSACTION_KEYS`, so a cloud pull that
does not change purchases leaves the stored ones alone.

### Persistent State (localStorage)

**Required Steps:**
1. Add the storage key to `/assets/js/character-sheet/storageKeys.js`
2. Add the key to `CHARACTER_STATE_KEYS` array if it should be persisted
3. Add default value to `createEmptyCharacterState()` function
4. **Add validation for the new state** in `/assets/js/character-sheet/dataValidator.js` (see [Data Validation](#data-validation))
5. Update `loadState()` and `saveState()` in `/assets/js/character-sheet/state.js` if needed (validation is automatic)
6. Add StateAdapter methods if the state needs mutations (see [StateAdapter Pattern](#stateadapter-pattern))

**Example - Adding a New Persistent State:**
```javascript
// In storageKeys.js
export const STORAGE_KEYS = Object.freeze({
    // ... existing keys
    NEW_FEATURE_DATA: 'newFeatureData'
});

export const CHARACTER_STATE_KEYS = Object.freeze([
    // ... existing keys
    STORAGE_KEYS.NEW_FEATURE_DATA
]);

export function createEmptyCharacterState() {
    return {
        // ... existing state
        [STORAGE_KEYS.NEW_FEATURE_DATA]: [] // or {} or default value
    };
}
```

**Then add validation in dataValidator.js:**
```javascript
// In validateCharacterState() function
validated[STORAGE_KEYS.NEW_FEATURE_DATA] = validateStringArray(
    state[STORAGE_KEYS.NEW_FEATURE_DATA],
    STORAGE_KEYS.NEW_FEATURE_DATA
);
// Or use validateItemArray(), validateQuestArray(), etc. depending on data type
```

### Data Validation

**All persistent state is automatically validated on load.** The validation system ensures data consistency and handles corrupted data gracefully.

**Validation happens automatically:**
- When `loadState()` is called, data is validated via `validateCharacterState()`
- Invalid data is fixed or uses safe defaults (never lost)
- Validated data is saved back to localStorage for consistency

**When adding new state, you must add a validator:**

1. **For arrays of strings** (e.g., learned abilities, selected genres):
   ```javascript
   // In dataValidator.js, validateCharacterState() function
   validated[STORAGE_KEYS.NEW_STRING_ARRAY] = validateStringArray(
       state[STORAGE_KEYS.NEW_STRING_ARRAY],
       STORAGE_KEYS.NEW_STRING_ARRAY
   );
   ```

2. **For arrays of objects** (e.g., quests, items, buffs):
   ```javascript
   // Use existing validators or create new ones
   validated[STORAGE_KEYS.NEW_QUEST_ARRAY] = validateQuestArray(
       state[STORAGE_KEYS.NEW_QUEST_ARRAY],
       STORAGE_KEYS.NEW_QUEST_ARRAY
   );
   
   validated[STORAGE_KEYS.NEW_ITEM_ARRAY] = validateItemArray(
       state[STORAGE_KEYS.NEW_ITEM_ARRAY],
       STORAGE_KEYS.NEW_ITEM_ARRAY
   );
   ```

3. **For objects** (e.g., atmospheric buffs):
   ```javascript
   validated[STORAGE_KEYS.NEW_OBJECT] = validateAtmosphericBuffs(
       state[STORAGE_KEYS.NEW_OBJECT]
   );
   // Or create a custom validator function
   ```

4. **For numbers**:
   ```javascript
   validated[STORAGE_KEYS.NEW_NUMBER] = validateNumber(
       state[STORAGE_KEYS.NEW_NUMBER],
       0, // default value
       STORAGE_KEYS.NEW_NUMBER
   );
   ```

**Creating custom validators:**
- Follow the pattern of existing validators in `dataValidator.js`
- Always return safe defaults for invalid data
- Log warnings for invalid data (use `console.warn`)
- Never throw errors or lose player data

### Schema Versioning and Migrations

**When the data structure changes, you need to create a migration:**

1. **Increment schema version** in `dataValidator.js`:
   ```javascript
   export const SCHEMA_VERSION = 2; // Increment from current version
   ```

2. **Create migration function** in `dataMigrator.js`:
   ```javascript
   function migrateToVersion2(state) {
       const migrated = { ...state };
       
       // Example: Add new field to all quests
       const questKeys = [
           STORAGE_KEYS.ACTIVE_ASSIGNMENTS,
           STORAGE_KEYS.COMPLETED_QUESTS,
           STORAGE_KEYS.DISCARDED_QUESTS
       ];
       
       questKeys.forEach(key => {
           if (Array.isArray(migrated[key])) {
               migrated[key] = migrated[key].map(quest => ({
                   ...quest,
                   newField: quest.newField || 'defaultValue' // Add new field
               }));
           }
       });
       
       return migrated;
   }
   ```

3. **Add migration case** in `migrateState()` function:
   ```javascript
   switch (nextVersion) {
       case 1:
           migratedState = migrateToVersion1(migratedState);
           break;
       case 2:
           migratedState = migrateToVersion2(migratedState); // Add new case
           break;
       // ... future migrations
   }
   ```

**Migration principles:**
- Migrations are incremental (version N → N+1 → N+2)
- Always preserve existing data
- Add missing fields with safe defaults
- Never remove data (mark as deprecated instead)
- Test migrations with real save data

### StateAdapter Pattern

If your new state needs to be mutated (added, removed, updated), add methods to `/assets/js/character-sheet/stateAdapter.js`:

1. Add a change event to the `EVENTS` object
2. Add the key to `LIST_EVENTS` if it's an array
3. Add getter/setter methods following existing patterns
4. Emit change events when state mutates

**Example:**
```javascript
// In stateAdapter.js
import { safeSetJSON } from '../utils/storage.js';

const EVENTS = Object.freeze({
    // ... existing events
    NEW_FEATURE_CHANGED: 'newFeatureChanged'
});

const LIST_EVENTS = Object.freeze({
    // ... existing mappings
    [STORAGE_KEYS.NEW_FEATURE_DATA]: EVENTS.NEW_FEATURE_CHANGED  // If it's an array
});

// For array-based state, use _mutateList pattern:
getNewFeatureData() {
    return this.state[STORAGE_KEYS.NEW_FEATURE_DATA];
}

addNewFeatureData(item) {
    const { value } = this._mutateList(STORAGE_KEYS.NEW_FEATURE_DATA, list => {
        if (!item) return { changed: false };
        list.push(item);
        return { changed: true, value: item };
    });
    return value || null;
}

// For simple object/primitive state:
setNewFeatureData(data) {
    this.state[STORAGE_KEYS.NEW_FEATURE_DATA] = data;
    safeSetJSON(STORAGE_KEYS.NEW_FEATURE_DATA, data);
    this.emit(EVENTS.NEW_FEATURE_CHANGED, data);
    return data;
}
```

### Cross-Component Communication with DOM Events

**When StateAdapter events aren't reliable** (e.g., closures, drawer UIs, or separate initialization contexts), use DOM CustomEvents for guaranteed cross-component communication.

**Pattern:**
1. **Controller listens** for a custom event on `document`
2. **UI code dispatches** the event when state changes

**Example - Genre Selection Changes:**
```javascript
// In GenreQuestDeckController.js - Listen for the event
initialize() {
    // ... other initialization ...
    
    // Listen for DOM custom event as a reliable fallback
    document.addEventListener('genre-selection-changed', () => {
        this.renderDeck();
    });
}

// In character-sheet.js - Dispatch when genres change
stateAdapter.setSelectedGenres(selectedGenres);
document.dispatchEvent(new CustomEvent('genre-selection-changed'));
```

**When to use DOM CustomEvents:**
- When StateAdapter events don't propagate reliably (closure/scope issues)
- When UI components are initialized in different contexts
- When you need guaranteed cross-component updates
- For drawer/modal UIs that may not share the same stateAdapter reference

**Existing Custom Events:**
- `genre-selection-changed` - Fired when genres are added/removed/changed in the drawer

---

## Adding New UI Features

### Site shell and navigation

Every page shares one shell (`_layouts/default.html`): a sticky header with the character stats and the Cloud Save pill, a collapsible grouped sidebar on desktop, and a bottom bar with ＋ and More sheets on the phone. The only layout breakpoint is `max-width: 768px` (`PHONE_QUERY` in `assets/js/ui/shellNav.js`).

- **Add or move a nav item:** edit `_data/navigation.yml`. A `section` item links to `character-sheet.html#<section>` and must match a `data-tab-panel`; a `url` item links to a page. The sidebar, the More sheet and the bottom bar all render from this file (`_includes/shell/*`), so there is nothing else to update.
- **Section switching:** `assets/js/tabs.js` routes by hash. On the sheet page it switches panels in place for any `a[data-nav-section]` and marks every control for the active section with `aria-current="page"`; elsewhere the links navigate.
- **Modal surfaces:** use `assets/js/ui/Sheet.js` (bottom sheet on the phone, dialog on desktop, focus trap, Escape, focus return, counter-based scroll lock) rather than a new overlay.
- **Header stats:** `assets/js/components/HeaderStatus.js` (`getCharacterData`, `calculateXPNeeded`). Cloud status goes through `setCloudStatus` in `assets/js/auth/cloudAuth.js`.

### Character Sheet Features (Controller-Based Architecture)

**Architecture Overview:**

The character sheet now uses a **controller-based architecture** for better maintainability and separation of concerns. All feature-specific event handling is handled by dedicated controllers in `/assets/js/controllers/`.

**Existing Controllers:**
- `CharacterController` - Character info changes (level, background, school, sanctum)
- `AbilityController` - Ability learning/forgetting
- `InventoryController` - Inventory/equipment management
- `QuestController` - Quest management (adding, editing, completing, discarding)
- `FundController` - Fund balance, deduct form, and deduction receipt log
- `BuffController` - Temporary and atmospheric buffs
- `RoomController` - A room of the library, one controller for each built room (see [below](#rooms))
- `EndOfMonthController` - End of month processing
- `DungeonDeckController` - Dungeon room/encounter card draw
- `AtmosphericBuffDeckController` - Atmospheric buff card draw
- `GenreQuestDeckController` - Genre quest card draw
- `SideQuestDeckController` - Side quest card draw
- `OtherQuestDeckController` - Extra Credit card draw, and the card that leads to the `restoration` section (restoration projects are started there, not drawn)

**Adding a New Feature Controller:**

1. **Create a new controller** extending `BaseController`:
   ```javascript
   // In assets/js/controllers/NewFeatureController.js
   import { BaseController } from './BaseController.js';
   
   export class NewFeatureController extends BaseController {
       initialize() {
           const { stateAdapter } = this;
           const { ui: uiModule } = this.dependencies;
           
           if (!uiModule) return;
           
           // Get DOM elements
           const newFeatureButton = document.getElementById('new-feature-button');
           
           if (!newFeatureButton) return;
           
           // Set up event listeners
           this.addEventListener(newFeatureButton, 'click', () => {
               // Use StateAdapter for state changes
               stateAdapter.setNewFeatureData(newData);
               
               // Update UI
               uiModule.renderNewFeature();
               
               // Persist form data (inherited from BaseController)
               this.saveState();
           });
       }
       
       // Optional: Handle delegated clicks from main handler
       handleClick(target) {
           if (target.classList.contains('new-feature-action')) {
               // Handle click
               return true; // Return true if handled
           }
           return false;
       }
   }
   ```

2. **Register the controller** in `character-sheet.js`:
   ```javascript
   // Import the controller
   import { NewFeatureController } from './controllers/NewFeatureController.js';
   
   // Create and initialize the controller
   const newFeatureController = new NewFeatureController(stateAdapter, form, dependencies);
   newFeatureController.initialize();
   
   // Add to delegated click handler (if needed)
   form.addEventListener('click', (e) => {
       const target = e.target;
       // ... existing handlers ...
       if (newFeatureController.handleClick && newFeatureController.handleClick(target)) {
           return;
       }
   });
   ```

3. **Add tests** in `/tests/controllers.test.js`:
   ```javascript
   describe('NewFeatureController', () => {
       it('should initialize and set up event listeners', () => {
           const controller = new NewFeatureController(stateAdapter, form, dependencies);
           controller.initialize();
           
           const button = document.getElementById('new-feature-button');
           expect(button).toBeTruthy();
       });
   });
   ```

**BaseController Features:**
- `addEventListener(element, event, handler, options)` - Registers event listeners with automatic cleanup
- `saveState()` - Helper method that calls the saveState dependency
- `destroy()` - Cleans up all registered event listeners
- `stateAdapter` - Reference to the StateAdapter instance
- `form` - Reference to the form element
- `dependencies` - Shared dependencies (ui, data, saveState)

**Pattern for Simple Features (without controllers):**

For very simple features that don't warrant a full controller, you can still add them directly to `initializeCharacterSheet()`:

```javascript
// In initializeCharacterSheet()
const simpleFeatureButton = document.getElementById('simple-feature-button');
if (simpleFeatureButton) {
    simpleFeatureButton.addEventListener('click', () => {
        // Use StateAdapter for state changes
        stateAdapter.setSimpleFeatureData(newData);
        
        // Update UI
        ui.renderSimpleFeature();
        
        // Persist form data
        saveState(form);
    });
}
```

**Best Practices:**
- **Use controllers** for feature areas with multiple related interactions
- **Use direct event listeners** in main init for very simple one-off features
- **Always use StateAdapter** for state mutations (never modify `characterState` directly)
- **Always call `this.saveState()`** or `saveState(form)` after mutations
- **Populate dynamic dropdowns/tables** from JSON data (avoid hardcoding options)
- **Add delegated click handlers** to the main form click handler if you need to handle clicks on dynamically generated elements

### Rooms

A room of the library is a picture that improves with each repair, and in which the player reads and places
things. Each built room has one `assets/data/*Room.json`, such as the Heart's (`#heart`) and that of the Cursed Tome (`#cursed-tome`, room 4);
`ROOMS` in `rooms.js` lists them. All rooms share the JavaScript, the CSS and the markup.
What differs is in the room's data file and in `decorConfig.js`: **no shared file may ask which room it is in.**
A room's **key** is the one in `libraryMap.json`: `heart`, or the dungeon room's number as a string (`"4"`).

| File | What it does |
|---|---|
| `assets/data/*Room.json` | One room each: layers, objects, spots, colors, cameras, pins. See [the data file](#a-rooms-data-file). |
| `assets/data/displayPieces.json` | Every drawn thing that may stand in a room. See [Adding a piece](#adding-a-piece). |
| `scripts/validateRoom.js` | Part of `npm run validate-data`, which runs it on every `assets/data/*Room.json` and on the pieces. Checks that every name leads somewhere, everything is painted once, no atmosphere is forgotten, and every box and spot lies inside the room. It does not look at the pictures. |
| `assets/js/restoration/rooms.js` | Which rooms are built, and which room a restoration project belongs to (its `room`). |
| `assets/js/restoration/roomShape.js` | A room's size and its units. |
| `assets/js/restoration/projectGate.js` | Whether a project may start, and what it waits for. Also whether a room may be entered. |
| `assets/js/restoration/restorationRewards.js` | What a project and a wing pay in XP and dollars. |
| `assets/js/restoration/showRule.js` | The one rule for when a layer, an object or an own place shows. |
| `assets/js/restoration/slotPlace.js` | Where a passive slot is, in words for its card: its project's room, or else its wing. |
| `assets/js/services/placeRules.js` | Pure: what may stand where, which picks show, the first day, and what a repair moves. |
| `assets/js/viewModels/roomViewModel.js` | Pure: from a room and saved values to a description of what it shows, with its layers, objects, places, colors and projects. |
| `assets/js/components/RoomScene.js` | Draws any room from its data and that description, loads the pictures and moves the camera. Knows nothing about the save. Its header lists what `heart-room.css` must provide. The class names start with `heart-` in every room. |
| `assets/js/controllers/RoomController.js`, `_includes/character-sheet/room.html` | One controller and one markup file for every room; `character-sheet.js` builds a controller for each of `builtRooms()`. Reads the save, plays finished repairs, and decides whether the sprint, Decorate or playback has the room, in that order. |
| `SprintPanel.js`, `DecoratePanel.js`, `PlacePanel.js` in `components/` | The screens beside the picture: reading, colors, and what stands here. |

**The room must work with no pictures at all:** a layer that fails shows a message, and an object, a piece or a color
that fails is left out. The panels are inside the character sheet's form, which saves every field that
has an `id` (it skips buttons), so nothing in them may have one, and every button needs `type="button"`. How the
pictures and masks are made and uploaded is in `scripts/heart-art/README.md`.

#### A room's data file

A room is 2048 x 2048 px, unless its file has a `size`. Only `assets/js/restoration/roomShape.js` knows this and the units below;
ask it, and never divide by a size of your own.

- Boxes in `layers`, `figures` and `masks` are `[left, top, width, height]` in percent of the room's own width and height.
  `RoomScene.js` places each by a transform, because a browser rounds `left`, `top`, `width`, `height` and the place of a
  mask to whole px of the screen, and the camera would enlarge that to steps in the lines. Place anything new in the picture with its `placer`,
  or draw it in the SVG. `tests/e2e/room-layers.spec.js` measures what is painted.
- Spots and pieces are in the room's px.
- Cameras, pins, outlines, `effects` and `glows` are in view units. Every room is 640 of them wide, and as high as its shape
  gives: 640 in a square room, 360 in one of 2720 x 1530 px, where one unit is 4.25 px. The whole room is the camera
  `[320, half that height, 1]`.

The controller sets the shape on the room's section as `--room-ratio` (width / height). The stylesheets take
the frame's height from it: `--heart-frame-height`. A room more than 1.2 times as wide as high also gets `data-shape="wide"`: "Look
closer" and "Skip" then stand below the picture (`--heart-controls-height`), and on a computer the projects do too.

| Field | Meaning |
|---|---|
| `key`, `section`, `name` | The room's key; its section's id and hash; the picture's label |
| `size` | `[width, height]` of the picture in px, whole numbers. Left out: `[2048, 2048]` |
| `themes` | The first is the default. With only one there is no theme button |
| `imageBase` | The folder of its pictures, ending in a slash. They are not in the repository |
| `stack`, `over` | The layers' paint order, bottom to top. `over` lies above the bought colors. A layer is in one of them |
| `shows` | When a layer shows. Without a rule, always |
| `figures`, `sameFile` | A figure is a picture in one place. `sameFile: { "candle-floor": "candle" }` lets one file lie in two; list the shadow as well |
| `objects` | What lies over the room, back to front: atmospheres (`buff`), the room's own drawing of an item (`item`), the reader, and `{ "id": "floor-1", "spot": true }` where a spot is painted. An object may have `shows` |
| `spots` | Where the player may place things. See below |
| `without` | Atmospheres that this room neither shows nor offers |
| `tints`, `masks` | The bought colors. `blend` is `color`, or `stone` for gray walls: a `color-dodge` and a `multiply` layer |
| `cameras`, `readingCamera` | `[x, y, zoom]`, zoom from 1 to 5; the one for sprints and "Look closer" |
| `lights`, `flames` | The project whose repair lights the candles one by one, or null |
| `palette` | The eight colors below, and any others of the room |
| `projects` | Camera, pin and outline of each of the room's repairs |

**`shows`** is `{ "all": [projects], "none": [projects], "atLeast": n, "choice": [group, item] }`. Every part given must
hold. `atLeast` counts this room's repairs only. `choice` names a group with `swaps`, and `original` is an item too.

**The colors.** `palette` has eight that every room must name: `accent`, `edge`, `panel`, `border`, `text`, `bright`, `muted` and `back`. The controller
sets them on the room's own section as `--room-accent`, `--room-edge` and so on. `edge` is for focus rings and the border of
what is chosen, so it needs a contrast of 3 : 1 with `panel`. The defaults on `:root` in `heart-room.css` are the Heart's.
Use the variables in any new rule there and in `place-panel.css`, never a color.

A palette may name more: the ones for headings (`heading-text`), the main button (`button-face`, `-end`, `-hover`, `-text`, `-edge`)
and the other buttons (`plain-face`, `-end`, `-hover`, `-edge`). Without them a room keeps the site's, as the Heart does. Text needs a
contrast of 4.5 : 1 on every background it lies on; `builtRooms.test.js` checks the pairs of every room.

**Effects lie over the pieces.** An effect's `steam` or `notes` may have a `scale`, for a room drawn smaller. Keep `effects` and `glows` off the spots, or what stands there looks washed out.

#### Spots, own places and the picks

A spot is `{ id, kind, name, foot, scale, flip, free }`, and may name one of the room's `cameras` as its `camera`: the player then
chooses for it from there, else with the whole room in view. `kind` is `floor` or `wall`; `foot` is where a thing stands, or the
middle of a wall spot. `free` is the space a thing has, and the size of the ring or frame that marks the spot. The name
is used inside sentences ("now stands on the corner of the rug"). `flip` mirrors the picture around its foot. On a wall
it mirrors the shadow too, which slants with the wall; on the floor the shadow stays, since the light comes from the same side for all.
Use it for a wall that slants the other way.

- **Floor:** familiars in this room's slots, every equipped familiar, and this month's active atmospheres that have a
  piece and no fixed place in the room. **Wall:** the other items. What a thing *is* decides, not its slot.
- The Heart also offers what is in slots of rooms not built, or of no room.
- Each thing stands in one spot per room. Choosing it elsewhere moves it.
- An atmosphere shows while it is active this month and selected on the sprint screen, or was when the sprint started,
  in a spot as in a fixed place. Decorate shows every active one that is in a spot, so it can be moved.
- An atmosphere that has neither a fixed place nor a spot in the room gets the first free `floor` spot, in the order of `spots`,
  when it is selected and when the player comes in with it selected (`spotForSelected()`). It is saved like any pick. Without a
  free spot its button says so, and Done on Decorate places it once there is room. One that
  the player takes out on Decorate stays out until the next visit, and its row in the list says so.
- `"display": true` marks a room's display place, such as the Hall's altar: a floor spot that only the player fills.

**An own place** is a spot for one thing, drawn as the room's own object: `"only": ["tome-bound-cat"], "object": "cat"`. It needs no
entry with `spot` in `objects`. The Heart has three: the cat on the blanket, the gnome on the window sill, the moth at the desk
lamp. If the object has a `shows` rule, the place is offered only once the rule holds. When a repair opens it, it takes its thing as the
repair plays, if the player has it then (`takeOwnPlaces`). That happens once.

**The save (schema 26).** `roomDecor.placed` is `{ [roomKey]: { [spotId]: pieceId } }`. A missing room was never placed; an empty one was
emptied by the player.

- Only three methods of `StateAdapter` write it: `setPlaced()`, `placeOnce()` for the first visit, and
  `markRepairsShown()`, which saves a repair and what it moves in one write.
- The migration adds `placed: {}` to a `roomDecor` that is there, and leaves a missing one missing.
- A pick stays saved when its thing is not available, and shows nothing. `shownPlaces()` decides what is drawn.
- Unknown rooms, spots, pieces and groups survive a write, so a device with older code deletes nothing, and a new room or piece
  needs no migration. **Never rename a room's key, a spot's id or a piece's id.**

#### Rooms and projects that are not open yet

`RoomController` takes two optional functions beside `room` and knows none of the reasons behind them:

- `isRoomOpen(roomKey)`: when it returns false, the room shows only its name, "This room is still locked." and the way back, and requests
  no picture. An open room stays open until the player leaves, and a room is open while a sprint that started in it is
  not closed.
- `closedText(projectId)`: why a project may not start yet, or null. Such a project has no start button and shows this text.

Both are asked again at every state change. `character-sheet.js` passes them to every room, from
`restoration/projectGate.js`. The Heart is always open, and so are its projects.

#### Adding a room

1. **Data:** `assets/data/<name>Room.json`, with all the fields above (`size`, `sameFile`, `lights` and `flames` may be left out). `tests/helpers/testRoom.js` is a small
   example that uses what the Heart does not, and has a wide version of the same room.
2. **Register it:** one line in `scripts/generate-data.js`, the import and the export in `assets/js/character-sheet/data.js`, and
   `ROOMS` in `rooms.js`. Then run the generator. `builtRooms.test.js` fails for a room file that is not registered.
3. **Projects:** `"room": "<key>"` on each of its projects in `restorationProjects.json`. What is in their slots then
   belongs to this room and leaves the Heart's lists by itself. Add new projects together with the data file: the page can show a room's
   steps before it has a picture, but players would get half a room. Rooms 7, 11 and 12 fail `hallOfWhispersProjects.test.js` until
   their file is there, and a room file without its projects fails `builtRooms.test.js`.
   - **When it may start:** `"opens": "room-unlocked"` (once the room is drawn) or `"room-encounters"` (once all the room's
     encounters are done, or its whole wing's dungeon rooms). Without `opens`, the project waits for its whole wing. `projectGate.js` decides.
   - **What it gives:** a slot, or `"reward": { "type": "resources", "monsterXp": 2, "dollars": 30 }` with either amount or both.
     `monsterXp` counts in defeated monsters, so 2 is twice a monster's XP. `restorationRewards.js` pays it, on top of what the quest
     pays. `validate-data` refuses any other amount, one that is not a positive number, an amount
     beside a slot, and an unknown type.
   - **New projects raise the number a wing needs.** A wing already in `completedWings` stays restored and is not paid again.
     A wing that should pay another amount goes in `wingCompletionRewardsByWing` in `gameConfig.js`.
4. **Section:** `_includes/character-sheet/tabs/<name>.html`, which includes `room.html` with `section`, `title_id`, `title` and, if
   the way back is not "Back to Restoration", `back`. Include that file in `character-sheet.md`.
5. **Things to buy:** its groups in `DECOR_GROUPS`, each with the room's key. See the next part.
6. **The way in** comes by itself: once the room is unlocked, it has a gold outline and the word Enter in the map, and a press goes in, as
   for the Heart (`enterRoom()`). The map's list draws "Enter the room" in its details and on its projects' cards. Both follow
   `enter` in `libraryMapViewModel.js`. The section's header has a link of its own, "Enter the Heart", whatever is picked.
7. **Pictures:** the room's folder under `assets/images/`, **added to `.gitignore` before anything is copied there**.
8. **Tests.** Three shared suites find the room by themselves, from its file and `builtRooms()`, and name it when they fail:
   - `builtRooms.test.js`: that it is registered and has its section, title and `.gitignore` line, its steps open when they should, it asks for
     exactly the exported files in the right folder, its colors have enough contrast, and its cameras, pins, outlines, spots and pieces lie where they can be
     seen and pressed. What a room may fail is in `KNOWN` there, with the reason. Correct a new room's data instead.
   - `e2e/built-rooms.spec.js`, for dungeon rooms: locked, its steps in two orders, the step that waits for the encounters, a sprint, no
     pictures at all, and what can be pressed at 320 px. A room needs a step with each `opens` for it.
   - `roomData.test.js`: that `validateRoom.js` accepts it.

   What you add:
   - **Its entry in `ROOM_FACTS`** (`tests/fixtures/roomFacts.js`), by hand and not from its data: the folder of its pictures, the
     exported files, and the layers of the finished room in paint order. Until it is there, both suites fail.
   - **`tests/<name>.test.js`**, only what is its own: its number and section, a table of the layers for every mix of repairs, where the
     reader sits, what it sells, its story. `hallOfWhispers.test.js` is an example.
   - **`tests/e2e/<name>.spec.js`**, only what no other room has. `roomPage(room)` in `e2e/helpers/roomPage.js` gives the room's parts on
     the page, a save in which it is drawn, and Decorate.
   - **The item count and prices** of its groups in `decorRules.test.js`.
   - **What changes for its old projects.** Tests that need a room that is not built hold rooms 7, 11 and 12 as they were before
     (`helpers/unbuiltRooms.js`), so they stay as they are and say nothing about the room you build. If a project waited for the
     whole wing and now has `opens`, or a wing gets more projects, test that in the room's own file, with an old save too.

   **Rooms 7, 11 and 12 need no change in the tests of other rooms. A room of another wing does:** new projects fail the counts in
   `hallOfWhispersProjects.test.js` (25 projects) and `projectGate.test.js` (19 that wait for their wing), and one that pays XP or dollars fails
   `restorationRewards.test.js`. Wings 1 and 2 are also examples in `libraryPanel.test.js` and `restorationSection.test.js`, and wing 1 in
   `libraryMapViewModel.test.js` and `characterSheet.test.js`, which list their projects. Tried with two projects like the hall's, 18 tests failed
   for wing 1, eight for wing 2, and three each for wings 3 and 4. Before the first such room, do for its wing what `helpers/unbuiltRooms.js` does for the Shadow Quarter.

   No test counts the built rooms, the groups for sale or the pieces, and it should stay so:
   - What `inUse` holds when nothing was chosen is `PLAIN_LOOK` in `tests/helpers/plainLook.js`, made from the config.
   - The room in `tests/helpers/testRoom.js` has a key that no real room can have. `two-rooms.spec.js` adds it to the real page beside
     every built room. If it stops with "no longer declares", the name it uses in `rooms.js` or `RoomController.js` was changed.
   - In a browser test, look for a room's parts inside its own section (`[data-tab-panel="heart"]`): each room has the same ones.
9. **Look at it** in each theme, with no, some and all repairs, every spot filled, at 1280, 390 and 320 px.
10. **Upload its pictures** before the merge, each file once, and check them online: "Put the pictures online" in
    `scripts/heart-art/README.md`. It is public, so it is the maintainer's to run or approve. Until then the room has no pictures on the live site.
    Also upload each new project's card, `other-quests/card-face-restoration-<project id>.png`.

#### Adding a piece

A piece is the drawing of one item or atmosphere, for any room. Until it has one, a thing can be slotted, and the list says
"No picture yet. Its bonus still works."

1. **Two pictures:** `<id>.webp` and `<id>-shadow.webp`, in the same box, both exactly twice `size`. The id is the item's in
   `allItems.json` or the atmosphere's in `atmosphericBuffs.json`.
2. **An entry in `displayPieces.json`:** `item` (its name) or `buff` (its id); `kind`, `floor` for a familiar or an atmosphere and `wall` for any
   other item; `size` and `foot` in room px. For a wall piece the foot is the middle of what is seen. An optional
   `effect: { notes: [x, y], scale }`, measured from the foot, draws music notes.
3. Run the generator and `validate-data`. No code, room file or migration changes.
4. **Look at it** on every spot of its kind, in both themes, at 390 px and in the reading view.
5. **Upload the two pictures** before the merge, as for a room (step 10 above), to the folder in `imageBase`.

An atmosphere needs either a fixed object in a built room, a piece, or a mention in that room's `without`; `validate-data` reports
one that has none. An atmosphere with a fixed place in a room is never offered in that room's spots.

A file that is online is never changed, because browsers keep it for a year. A changed piece needs a new folder and a new `imageBase`, like a
changed room.

#### Adding something to buy in Decorate

Names, prices, colors and unlock rules live only in `assets/js/config/decorConfig.js`. **A new color for
the wallpaper, rug or leather needs no art,** because the masks are the same for every color:

1. Add `{ id, name, price, swatch, tint }` to its group's `items` in `DECOR_GROUPS`. `swatch` is the
   color of the button. `tint` is the color laid over the room. Only its hue and saturation show, since the
   picture keeps its own light and shade, so choose it by eye in the room. Both are full hex colors. The `id` starts with the group's
   (`walls-`, `rug-` or `booth-`) and is stored in saves: **never rename or reuse one.**
2. Update the item count, prices and total in `tests/decorRules.test.js`, and the count in
   `tests/e2e/heart-decorate.spec.js`.
3. Look at it in the room in both themes, and in the row of buttons at 320 px wide.

The panel, the purchase and the save's validation all read the config, so nothing else changes and no
migration is needed. Points buy only decorations: they never become dollars, XP or blueprints, so these
prices stay out of the ADR-003 pipeline.

If an item is removed, players keep their purchase record and its points stay spent, but the room shows
the original look.

A new *group* is more work: its entry in `DECOR_GROUPS`, with the key of its `room`, its mask and an entry in `tints` and `masks` in
the room's file. Where the tint's `blend` is `stone`, its items have `stone: { dodge, multiply }` instead of `tint`. A group with
`swaps: true` lays no color and has no mask: its items change which layer shows, through `choice` in the room's `shows`. With `needs` it also has a `lockedText`, where `{have}` becomes the number of repairs shown,
and `camera` names the camera to choose it with (without one, the whole room shows). No migration is needed:
the save keeps the choice of any group.

### The library map

The `restoration` section shows the library from above. Rooms, hallways and the Heart change with the
player's quests and repairs, and a list below the map says the same in words.

| File | What it does |
|---|---|
| `assets/data/libraryMap.json` | The outline and picture box of every room and hallway piece, in pixels of the 2048 x 1536 map, and `imageBase`, the folder of the pictures, which are not in the repository. Made by `scripts/heart-art/make_library_map_json.py`: do not edit it by hand. |
| `scripts/validateLibraryMap.js` | Part of `npm run validate-data`. Checks that every dungeon room and the Heart is on the map, every wing has a hallway piece, every box lies on the map around its outline, and no two outlines overlap. It does not look at the pictures. |
| `assets/js/restoration/mapLooks.js` | Pure: the one place that decides whether something is locked, in ruins or restored. |
| `assets/js/viewModels/libraryMapViewModel.js` | Pure: from saved values and the place to a description of the map and the list. |
| `assets/js/components/LibraryMap.js` | Draws the map in the element with the class `library-map-frame`: pictures, outlines, locks, the zoom, and going dark on the way into a room. Knows nothing about the save. Its header lists what `library-map.css` must provide. |
| `assets/js/components/LibraryPanel.js` | Draws the list: the wings, one wing with its projects, or one room with its steps and the way in. |
| `assets/js/page-renderers/libraryRenderer.js` | Mounts the section, reads the save, holds the place and handles every press. The markup is `_includes/character-sheet/tabs/restoration.html`. |
| `assets/js/utils/mapGeometry.js`, `assets/js/ui/ignorePointerClicks.js` | How far to zoom for a wing; ignoring the second tap of a double tap. |

**The place** is `{ wingId, roomNumber }`, both `null` for the whole library. Only `libraryRenderer.js`
holds it. The map and the list report presses, and the renderer draws both again for the new place. It
is not saved, so a reload starts at the whole library. On phones and touch tablets (`ZOOM_QUERY`) a
picked wing fills the map. Elsewhere the map never zooms, and a press picks a room directly. A room that may be entered
is not picked by a press but entered; its details are in the list, under its wing.

**A room's steps** are its projects that have `opens` in `restorationProjects.json`. They are listed in the room's details once
it is unlocked, and a locked wing lists those that may start already, with what the others wait for below them. A project with a `room` but no `opens` waits for its
wing and is listed only there.

**The three looks** come from what is already saved. The map stores nothing of its own.

| | Locked (ruined art in gray) | In ruins | Restored |
|---|---|---|---|
| A room | None of its quests is in the tracker or finished | One of them is, also when the room is cleared | Every project of its own is done, or, when it has none, its wing is restored |
| The Heart | Never | Until then | Its room has shown every one of its repairs (`StateAdapter.getRepairsInRoom()`) |
| A hallway piece | Every room of its wing is locked | Anything between | Every room of its wing is restored |
| The entrance hall | Never | With the Heart | With the Heart |

A wing is restored once all its rooms are cleared and all its projects are done, or when it is in `completedWings` and its rooms
are cleared. If one of its dungeon quests is deleted later, a wing in `completedWings` counts as locked again, but its rooms without
projects of their own stay restored. Clearing a room never restores it. A project's own room is its `room` in `restorationProjects.json`.

**The map's size.** Up to 1199 px wide it takes the section's full width (on phones, the screen's). From
1200 px it is as large as the window's height allows with the whole map and the panel's heading in view:
`--map-around` in `library-map.css` is what the page needs above and below it, so change that number when a row above
the map changes its height. It is never under 600 px wide, so in a window lower than about 750 px the heading is
below the window's edge, and under 714 px part of the map too. The panel's `min-height` keeps the page long enough
for the map to stay put, however short the panel's text gets. `restoration.spec.js` checks all three.

Only rooms have a lock drawn on them. A room's lock is not its wing's: a wing's projects open when all
its rooms are cleared. A lock can come back, if the room's only quest is deleted from the tracker.

**The stack.** `map-base` is the whole library in ruins. Over it lie the pieces of the rooms that are
locked or restored (a room in ruins needs none), and then all six hallway pieces, whatever their look, in the
order of `libraryMap.json`. The order matters: a hallway piece fades out over its neighbor. The stack always
has the map's own size, 2048 x 1536 px, with every piece at whole pixels, and one `transform` scales
it all. **Do not place pieces in percent:** Chrome rounds each one by itself, and they slide off the walls.
Whatever keeps its size on screen, such as locks, lines and the word Enter, divides by `--map-scale`, which
moves with the transform during a zoom (same time and curve).

**Presses:**

- The map ignores presses while it moves, and those that began before it was still.
- The Heart and the rooms that may be entered lead out of the section, so they also refuse a press that went down outside
  them. Browsers move a tap to a button near the finger, which is welcome for the other rooms but not here.
- After entering a room, clicks are ignored for half a second, and each ignored tap starts that time
  again (`ignorePointerClicks({ untilPause: true })`, about 10 seconds at most). Otherwise a quick second
  tap would press something in that room. The keyboard always works.

**It must work with no pictures at all.** The outlines and buttons never wait for one. A piece that fails
leaves the base to be seen; if the base fails, the map shows its outlines and a message. Failed pictures are
asked for again the next time the section opens. The section is inside the character sheet's form, so, as
in the Heart's room, nothing in it may have an `id`, and every button needs `type="button"`.

**A new dungeon room needs new map art.** Until `libraryMap.json` has the room, `npm run validate-data`
fails. How to make the art, the data file and a new picture folder is in `scripts/heart-art/README.md`,
under "From the map art to the page".

The tests are `tests/libraryMap*.test.js`, `libraryPanel`, `restorationSection`, `mapGeometry` and
`ignorePointerClicks`, and in `tests/e2e/` `library-map`, `restoration` and `heart-enter`. They draw plain
stand-in pictures, so look at the real ones yourself after changing how the map is drawn.

### UI Rendering

**Location:** `/assets/js/character-sheet/ui.js` and `/assets/js/character-sheet/renderComponents.js`

**Architecture Pattern (Phase 3 Refactor):**

The UI layer follows a **pure renderer pattern** with **view models** and **services**:

```
┌─────────────────┐
│  Character      │
│  State          │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│   Services      │  ← Business logic, calculations
│   (Pure)        │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  View Models    │  ← Transform state + services → UI data
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  UI Renderers   │  ← Pure rendering (DOM manipulation only)
│  (Pure)         │
└─────────────────┘
```

**Pattern:**
- **UI functions are pure renderers** - They accept view models and only manipulate DOM
- **No business logic in UI functions** - All calculations happen in services
- **View models transform data** - They prepare state + services into UI-ready formats
- **Services contain business logic** - Calculations, filtering, formatting

**Prefer dedicated page renderers for content hydration:**
  - `assets/js/page-renderers/rewardsRenderer.js`
  - `assets/js/page-renderers/sanctumRenderer.js`
  - `assets/js/page-renderers/keeperRenderer.js`
  - `assets/js/table-renderer.js` for rules tables across pages

---

## Service Extraction Pattern

**When to create a service:**
- Extract business logic from UI functions or controllers
- Calculations that need to be testable in isolation
- Data transformations or formatting logic
- Reusable logic used by multiple components

**Service Pattern:**
1. Create a service module in `/assets/js/services/`
2. Export pure functions (no side effects, no DOM manipulation)
3. Functions should be easily testable
4. Services can import other services but should not import UI modules

**Example - Creating a Service:**
```javascript
// assets/js/services/NewFeatureService.js
/**
 * NewFeatureService - Handles new feature calculations and logic
 */

/**
 * Calculate something based on state
 * @param {Object} state - Character state
 * @param {Object} options - Calculation options
 * @returns {Object} Calculation result
 */
export function calculateNewFeature(state, options = {}) {
    // Pure calculation logic, no side effects
    const baseValue = state.someValue || 0;
    const multiplier = options.multiplier || 1;
    
    return {
        base: baseValue,
        multiplier: multiplier,
        total: baseValue * multiplier
    };
}

/**
 * Format data for display
 * @param {Object} data - Raw data
 * @returns {string} Formatted string
 */
export function formatNewFeature(data) {
    return `${data.name}: ${data.value}`;
}
```

**Testing Services:**
- Create tests in `/tests/services/[ServiceName].test.js`
- Test all calculation paths
- Test edge cases and error handling
- Services should have 90%+ test coverage

**Existing Services:**
- `RewardCalculator.js` - All reward calculations
- `QuestService.js` - Quest-related calculations and formatting
- `QuestRewardService.js` - Blueprint reward calculations
- `InventoryService.js` - Inventory item hydration and filtering
- `SlotService.js` - Slot limit calculations
- `AbilityService.js` - Ability filtering and formatting
- `AtmosphericBuffService.js` - Atmospheric buff calculations
- `DungeonDeckService.js` - Available dungeon rooms/encounters
- `AtmosphericBuffDeckService.js` - Available atmospheric buffs for card draw
- `GenreQuestDeckService.js` - Available genre quests based on selected genres
- `SideQuestDeckService.js` - Available side quests for card draw

---

## View Model Pattern

**When to create a view model:**
- Transform state + services into UI-ready data structures
- Aggregate data from multiple sources for a single UI component
- Format data for display (dates, numbers, strings)
- Calculate derived values for UI rendering

**View Model Pattern:**
1. Create a view model module in `/assets/js/viewModels/`
2. Export functions that accept state and return view model objects
3. View models should be pure functions (deterministic, no side effects)
4. View models can call services for calculations

**Example - Creating a View Model:**
```javascript
// assets/js/viewModels/newFeatureViewModel.js
/**
 * NewFeatureViewModel - Creates view models for new feature rendering
 */

import { calculateNewFeature, formatNewFeature } from '../services/NewFeatureService.js';
import { STORAGE_KEYS } from '../character-sheet/storageKeys.js';

/**
 * Create view model for new feature rendering
 * @param {Object} state - Character state object
 * @param {Object} options - Optional parameters
 * @returns {Object} View model with all data needed for rendering
 */
export function createNewFeatureViewModel(state, options = {}) {
    // Get data from state using storage keys
    const rawData = state[STORAGE_KEYS.NEW_FEATURE_DATA] || [];
    
    // Use services for calculations
    const calculation = calculateNewFeature(state, options);
    
    // Transform data for UI
    const formattedItems = rawData.map(item => ({
        ...item,
        displayText: formatNewFeature(item),
        isHighlighted: item.value > 100
    }));
    
    // Return view model
    return {
        items: formattedItems,
        calculation,
        summary: {
            total: calculation.total,
            count: formattedItems.length,
            hasItems: formattedItems.length > 0
        }
    };
}
```

**Using View Models in Controllers:**
```javascript
// In controller or character-sheet.js
import { createNewFeatureViewModel } from '../viewModels/newFeatureViewModel.js';

// Create view model
const viewModel = createNewFeatureViewModel(characterState, { multiplier: 2 });

// Pass to UI renderer
uiModule.renderNewFeature(viewModel);
```

**Testing View Models:**
- Create tests in `/tests/viewModels/[ViewModelName].test.js`
- Test view model creation with various state inputs
- Verify calculations are correct
- Test edge cases (empty state, missing fields, etc.)

**Existing View Models:**
- `inventoryViewModel.js` - Inventory and loadout UI data
- `questViewModel.js` - Quest list UI data
- `abilityViewModel.js` - Abilities UI data
- `atmosphericBuffViewModel.js` - Atmospheric buffs UI data
- `fundLedgerViewModel.js` - Fund deduction log grouped by month
- `generalInfoViewModel.js` - Character info UI data
- `dungeonDeckViewModel.js` - Dungeon card deck UI data
- `dungeonArchiveCardsViewModel.js` - Archived dungeon quest cards
- `questDeckViewModel.js` - Quest card decks (atmospheric buffs, genre quests, side quests, Extra Credit)
- `questArchiveCardsViewModel.js` - Archived quest cards (genre quests, side quests)

---

## Pure UI Renderer Pattern

**UI functions should be pure renderers** - They accept data and render DOM, nothing else.

**Pure Renderer Pattern:**
1. **Accept view models, not raw state** - UI functions receive pre-calculated, UI-ready data
2. **No business logic** - No calculations, filtering, or data transformations
3. **No state mutations** - Never modify character state directly
4. **Only DOM manipulation** - Create, update, or remove DOM elements

**Example - Pure Renderer Function:**
```javascript
// ✅ GOOD: Pure renderer
export function renderNewFeature(viewModel) {
    const container = document.getElementById('new-feature-container');
    clearElement(container);
    
    // Use view model data directly - no calculations here
    viewModel.items.forEach(item => {
        const element = document.createElement('div');
        element.textContent = item.displayText; // Already formatted
        if (item.isHighlighted) {
            element.classList.add('highlight'); // Already calculated
        }
        container.appendChild(element);
    });
    
    // Display summary from view model
    const summaryEl = document.getElementById('new-feature-summary');
    if (summaryEl) {
        summaryEl.textContent = `${viewModel.summary.count} items (Total: ${viewModel.summary.total})`;
    }
}
```

**Backward Compatibility Wrapper:**
When refactoring existing UI functions, create a wrapper for backward compatibility:

```javascript
// Backward-compatible wrapper (creates view model internally)
export function renderNewFeature(stateOrViewModel, options) {
    // Check if first argument is already a view model
    if (stateOrViewModel && stateOrViewModel.items && stateOrViewModel.summary) {
        // It's already a view model, render directly
        renderNewFeaturePure(stateOrViewModel);
    } else {
        // It's raw state, create view model first
        const viewModel = createNewFeatureViewModel(stateOrViewModel, options);
        renderNewFeaturePure(viewModel);
    }
}

// Pure renderer (internal, accepts view model only)
function renderNewFeaturePure(viewModel) {
    // Pure rendering logic (see above)
}
```

**Testing UI Renderers:**
- Focus on DOM structure and content
- Test with various view model inputs
- Verify correct elements are created/updated
- Test edge cases (empty data, missing elements)

---

## Following Existing Patterns

### Configuration Values

**Never hardcode magic numbers or configuration values.**

✅ **Do:**
```javascript
import { GAME_CONFIG } from './config/gameConfig.js';
const reward = GAME_CONFIG.rewards.questBase.dollars;
```

❌ **Don't:**
```javascript
const reward = 15; // Magic number
```

**Adding new config values:**
1. Add to `/assets/js/config/gameConfig.js`
2. Use the config value in your code
3. Add tests in `/tests/gameConfig.test.js`

### Data Shapes and Derivations

- Keep detailed JSON as the source of truth (e.g., `sideQuestsDetailed.json`).
- **All content must have stable IDs** - See [Stable IDs](#stable-ids) section
- If legacy/flattened shapes are needed by existing code, derive them in `assets/js/character-sheet/data.js` rather than duplicating JSON files.
- Example derivations implemented:
  - `sideQuests`: built from `sideQuestsDetailed` for dropdown labels

### Calculation Receipts

**All reward calculations produce detailed receipts** showing how rewards were calculated.

**Receipt Structure:**
```javascript
{
  base: { xp: 30, dollars: 15, blueprints: 0 },
  modifiers: [
    { source: 'The Biblioslinker', type: 'background', value: 3, description: '+$3', currency: 'dollars' },
    { source: 'Page Sprite', type: 'item', value: 3, description: '+$3', currency: 'dollars' }
  ],
  final: { xp: 30, dollars: 21, blueprints: 0 },
  items: ['Item Name'],
  modifiedBy: ['The Biblioslinker', 'Page Sprite']
}
```

**Using Receipts:**
- Receipts are automatically created by `RewardCalculator`
- Store receipts with completed quests for review
- Display receipts in tooltips and modal dialogs
- Use receipts to debug calculation issues

**When adding new deterministic reward sources:**
- Prefer adding **`effects`** to catalog JSON and routing resolution through **`ModifierPipeline`** (see [ADR-003](ADR-003-tcg-modifier-pipeline.md)); receipts are produced from pipeline resolution.
- When legacy or orchestration code in `RewardCalculator` still applies, keep receipts accurate: populate base values, list modifiers, and reconcile finals — **do not** duplicate the same modifier in both pipeline and legacy paths.

### State Mutations

**Use StateAdapter for state changes when available.**

✅ **Do:**
```javascript
stateAdapter.addActiveQuests(newQuests);
```

❌ **Don't:**
```javascript
characterState.activeAssignments.push(newQuest);
```

**If StateAdapter doesn't have a method yet:**
1. Add it to StateAdapter following existing patterns (preferred)
2. Use `_mutateList()` for array operations or direct assignment for simple values
3. Always use `safeSetJSON()` for localStorage persistence (never `localStorage.setItem` directly)
4. Emit change events for UI reactivity

### Storage Keys

**Always use STORAGE_KEYS constants and utility functions.**

✅ **Do:**
```javascript
import { STORAGE_KEYS } from './character-sheet/storageKeys.js';
import { safeGetJSON } from './utils/storage.js';

const data = safeGetJSON(STORAGE_KEYS.ACTIVE_ASSIGNMENTS, []);
```

❌ **Don't:**
```javascript
localStorage.getItem('activeAssignments'); // Magic string
JSON.parse(localStorage.getItem('activeAssignments')) || []; // Unsafe parsing
```

### Utility Functions

**Use utility functions from `/assets/js/utils/` instead of inline logic.**

✅ **Do:**
```javascript
import { parseIntOr, trimOrEmpty, safeGetJSON } from './utils/helpers.js';
import { safeGetJSON } from './utils/storage.js';

const value = parseIntOr(input.value, 0);
const name = trimOrEmpty(formInput.value);
const data = safeGetJSON(STORAGE_KEYS.MY_DATA, []);
```

❌ **Don't:**
```javascript
const value = parseInt(input.value, 10) || 0; // Inline parsing
const name = input.value.trim(); // No null check
const data = JSON.parse(localStorage.getItem('myData')) || []; // Unsafe
```

### Data Validation

**All game data is validated automatically** via `scripts/validate-data.js`.

**Validation Checks:**
- Unique IDs within each content category
- Kebab-case format for all IDs
- Item references in quest rewards resolve
- Quest references are valid
- Required fields present
- Type validation (numbers, strings, arrays)
- Cross-reference validation
- Duplicate display name detection

**Running Validation:**
```bash
cd tests && npm run validate-data
```

**Validation runs automatically in CI/CD** (GitHub Actions) before tests and build.

**When adding new content:**
- Always run validation after editing JSON files
- Fix any validation errors before committing
- Validation errors will fail the build in CI/CD

---

## Gotchas worth knowing before you hit them

### `escapeHtml` belongs in `innerHTML` only

`escapeHtml()` is for interpolating into an `innerHTML` template string. Applying it anywhere
else double-escapes, because the destination already escapes:

```javascript
el.textContent = escapeHtml(name);              // ✗ renders: Scholar&#039;s Sigil
el.textContent = name;                          // ✓

createElement('img', { alt: escapeHtml(name) }) // ✗ setAttribute escapes again
createElement('img', { alt: name })             // ✓

el.innerHTML = `<strong>${escapeHtml(name)}</strong>`;  // ✓ the only correct use
```

Never escape a URL — `escapeHtml` turns `&` into `&amp;`, which breaks any query string.

### Adding a book tag category

`bookTags.json` entries carry a `category`, and `renderTagPicker()` in `utils/tagPicker.js` builds
one column per category from the data with an explicit order and label map
(`TAG_CATEGORY_ORDER` / `TAG_CATEGORY_LABELS`). **Add your category to both constants**, or it
falls through to a title-cased fallback heading and lands at the end. The picker previously
hardcoded `{ genre, content }` and silently discarded everything else, which made 13 tags
unselectable and every item bonus keyed to them unreachable — assert your new tags actually
render, not just that they exist in the JSON.

### Effect cooldown cadences

An effect's optional `cooldown` must be one of the ids in `COOLDOWNS`
(`assets/js/services/effectCooldowns.js`); `validateEffect()` rejects anything else, so
`EffectRegistry` drops it and `dataContracts.test.js` fails. The period math lives in that one
module, and both `ModifierPipeline._isCooldownAvailable()` and `StateAdapter.isEffectCooldownAvailable()`
use it.

| `cooldown` | Rule | Stored in `effectCooldowns[<sourceType>:<sourceId>]` |
|---|---|---|
| `monthly` | Once per Quest tracker month and year | `{ month, year }` |
| `every-2-months` | A use in month M blocks M and M+1; available again from M+2 (December → February) | `{ month, year, cadence: 'every-2-months' }` |
| `per-use` (`per_use` accepted) | Once, until cleared | `{ used: true }` |

"Month" is the Quest tracker's month and year (`#quest-month` / `#quest-year`), not the wall clock.
End of Month (`resetMonthlyCooldowns()`) clears monthly and per-use entries but keeps
`every-2-months` entries, which is why those record their `cadence` (schema v21). If the tracker is
moved before the recorded use, or a month name can't be parsed, `every-2-months` falls back to the
monthly rule rather than locking the ability. When an activation is on cooldown, the pipeline's
`effect:activate` receipt line carries `availableFrom: { month, year }`, and the Activated Abilities
tile shows it.

If an `ON_ACTIVATE` effect has no `slot`, `EffectRegistry` offers it in **both** equipped and
passive slots at the same rate. When the passive wording promises a slower rate ("once every 2
months"), author two effects with the same `action`: `"slot": "equipped"` with `monthly` and
`"slot": "passive"` with `every-2-months` (Lantern of Foresight, The Scepter of Knowledge, The
Crossroads Fox). Both share one cooldown key (an item is never equipped and in a passive slot at
once). A stored `every-2-months` entry keeps its two-month block even when checked as `monthly`, so
moving the item from the passive slot to equipped can't skip it.

The Quest tab's draw/dice helpers (`questDrawHelperDiscovery.js`) are a separate, older
tracker: they match `bonus` / `passiveBonus` text and count End of Month cycles in
`questDrawHelperState`. Lantern of Foresight and Celestial Koi Fish appear there as well as in
Activated Abilities, and the two trackers do not share usage.

`ACTIVATE` effects do not compute anything: the pipeline owns the cooldown, and the player
performs the action and adjusts their own currencies. That is the established pattern for all
of them (`reroll_prompt_or_die`, `transmute_currency`, and the rest) — a self-reported number
in the bonus text is normal, not a gap.

### Which quest types pay Dusty Blueprints

`applyBlueprintRewardToQuest()` is **additive**: it adds `calculateBlueprintReward()` (the
catalog base for genre quests and extra credit) to whatever is already on
`quest.rewards.blueprints` (the ADR-003 pipeline's resolved value, including item `ADD_FLAT`
bonuses). `QuestController.awardBlueprintsForQuest()` then pays that total.

So a quest type can grant Blueprints **either** by authoring `rewards.blueprints` in its
catalog entry — which `RewardCalculator` feeds into the pipeline as the base — **or** through
`calculateBlueprintReward()`. Doing both double-counts.

### Reward changes must be checked in a browser

`BaseQuestHandler.completeActiveQuest()` **recomputes** base rewards from scratch at completion
rather than trusting what was stored at draw time. Anything the reward resolver needs must be
forwarded in its options object, or completion silently pays a different amount than the card
promised. Unit tests of the resolver and of the deck controller both pass while this is broken;
only a draw → complete round trip catches it.

---

## Testing Requirements

### Philosophy (pragmatic, not strict TDD)

This project does **not** require test-driven development for every change. Do require tests where they **meaningfully reduce risk**:

- **Always:** Pure business logic and math (especially **`ModifierPipeline` / `EffectRegistry` / reward receipts**), schema and data contracts, migrations, and state validation.
- **Often:** New services, view models with non-trivial transforms, and regressions for fixed bugs.
- **Optional / spot-check:** Small, obvious UI-only changes — still run the suite before merge; consider delegating **full `npm test`** to a **subagent** when runtime or output is large.

Prefer **DRY** test data (fixtures, real catalog snippets) over duplicated mocks when integrating with JSON content.

### Minimum expectations

1. **Unit tests** for new pure functions and pipeline behavior
2. **Integration tests** when wiring crosses modules or persisted state
3. **State persistence / migration tests** when adding or changing stored shape

### Test Locations

- Unit tests: `/tests/[featureName].test.js`
- Pipeline / data: `/tests/dataContracts.test.js`, `/tests/realDataIntegration.test.js`, `/tests/activationCooldown.test.js`
- State tests: `/tests/statePersistence.test.js` or `/tests/stateAdapter.test.js`
- Config tests: `/tests/gameConfig.test.js`

### Running Tests

```bash
cd tests
npm test                    # Run all tests
npm test -- [pattern]       # Run specific tests
```

### Before commit

- All tests must pass before committing; run `cd tests && npm run validate-data` when `assets/data/` changed.
- For **code** changes, complete a **subagent review** of the diff (see `AGENTS.md`) in addition to green tests.

---

## Quick Reference Checklist

When adding a new feature:

- [ ] Add configuration values to `gameConfig.js` (if applicable)
- [ ] Add storage keys to `storageKeys.js` (if persistent state)
- [ ] Add default value to `createEmptyCharacterState()` (if persistent state)
- [ ] **Add validation in `dataValidator.js`** (if persistent state - REQUIRED)
- [ ] **Add any new field on a quest to `validateQuest()`, and any new field inside `quest.rewards` to `validateRewards()`** — both are allowlists that silently destroy unrecognised keys on the next page load ([details](#%EF%B8%8F-adding-a-field-to-a-quest-object))
- [ ] Add StateAdapter methods (if state mutations needed)
- [ ] Update `loadState()`/`saveState()` (if new persistent state - validation is automatic)
- [ ] **Extract business logic to services** (if calculations needed)
  - Create service module in `/assets/js/services/`
  - Make functions pure and testable
  - Add tests in `/tests/services/[ServiceName].test.js`
- [ ] **Create view model** (if UI needs complex data transformation)
  - Create view model module in `/assets/js/viewModels/`
  - Transform state + services into UI-ready data
  - Add tests in `/tests/viewModels/[ViewModelName].test.js`
- [ ] **Create pure UI renderer** (for UI changes)
  - Accept view model, not raw state
  - No business logic, only DOM manipulation
  - Add backward-compatible wrapper if needed
- [ ] Create a controller in `/assets/js/controllers/` (if feature has multiple interactions)
  - OR wire up event listeners directly in `character-sheet.js` (for simple features)
- [ ] Register controller in `character-sheet.js` (if using a controller)
- [ ] Add delegated click handler if needed (for dynamically generated elements)
- [ ] Write tests for new functionality (including validation tests, controller tests if applicable)
- [ ] Run data validation: `cd tests && npm run validate-data`
- [ ] Run full test suite: `cd tests && npm test`
- [ ] **Verify in a browser, served with both configs and from the repo root:**
      `bundle exec jekyll serve --config _config.yml,_config.supabase.yml`
      (without `_config.supabase.yml` every image 404s; a `jekyll build` run from `tests/`
      creates `tests/_site` and makes Jest discover the whole suite twice)

When adding new game content:

- [ ] Add stable `id` field (kebab-case) to content JSON
- [ ] Add `name` field for display purposes
- [ ] **For items: `id` must equal `slugifyId(name)`** — anchors are built from the name, so a mismatch breaks every `rewards.html#<id>` link. `validate-data` enforces this.
- [ ] Prefer **`effects`** (ADR-003) for deterministic mechanics; use legacy fields only when appropriate
- [ ] Run `node scripts/generate-data.js`
- [ ] Run `cd tests && npm run validate-data` to check for errors
- [ ] Add or update tests if you changed pipeline behavior or data contracts
- [ ] Update lookup helpers in `data.js` if needed (usually automatic)

When changing data structure (schema change):

- [ ] Increment `SCHEMA_VERSION` in `dataValidator.js`
- [ ] Create migration function in `dataMigrator.js`
- [ ] Add migration case to `migrateState()` function
- [ ] Test migration with existing save data
- [ ] Update validation if structure changed

---

## Common Patterns

### Adding a New Quest Type

1. Add quest data to `data.js` (or future JSON file)
2. Create a quest handler in `/assets/js/quest-handlers/`
3. Register handler in `QuestHandlerFactory.js`
4. Add reward values to `gameConfig.js` if needed
5. Update `QuestController` in `/assets/js/controllers/QuestController.js` if the new quest type requires special handling
6. Update UI to handle new quest type

### Adding a New Background/School

1. Add data to `data.js` (or future JSON file)
2. Add any bonus values to `gameConfig.js`
3. Update UI rendering in `ui.js`
4. Add tests

### Adding a New Reward Type

1. If the type is a **deterministic catalog effect**, model it in JSON **`effects`** / pipeline first (ADR-003); extend schema or pipeline only when a modifier type is genuinely new.
2. Add or adjust configuration in `gameConfig.js` when values are global numeric constants.
3. Update `RewardCalculator.js` only for **orchestration or legacy** paths — not as the default for new catalog-tied bonuses.
4. Update UI to display the new reward type where needed.
5. Add tests for new pipeline branches, contracts, or receipt fields.

### Adding a New Card Deck

The card draw system uses a layered architecture with services, view models, renderers, and controllers.

**Required Files:**

1. **Service** (`/assets/js/services/NewDeckService.js`):
   ```javascript
   export function getAvailableCards(state) {
       // Return array of available cards based on state
       // Filter out completed/active items
   }
   ```

2. **View Model** (`/assets/js/viewModels/newDeckViewModel.js`):
   ```javascript
   export function createNewDeckViewModel(state) {
       const availableCards = getAvailableCards(state);
       return {
           available: availableCards.length > 0,
           count: availableCards.length,
           cards: availableCards,
           cardbackImage: getCardbackImage()
       };
   }
   ```

3. **Image Utility** (if needed, in `/assets/js/utils/`):
   ```javascript
   export function getNewCardImage(cardData) {
       const filename = slugifyName(cardData.name);
       return toCdnImageUrlIfConfigured(`new-cards/${filename}.png`);
   }
   ```

4. **Card Renderer** (add to `/assets/js/character-sheet/cardRenderer.js`):
   ```javascript
   export function renderNewCard(cardData) {
       // Create and return card DOM element
   }
   
   export function renderNewArchiveCard(quest, index, cardImage, title) {
       // Create archive card with book overlay
   }
   ```

5. **Controller** (`/assets/js/controllers/NewDeckController.js`):
   ```javascript
   export class NewDeckController extends BaseController {
       initialize() {
           // Set up deck click handlers
           // Set up action button handlers
           // Listen for state change events
       }
       
       renderDeck() {
           const viewModel = createNewDeckViewModel(this.stateAdapter.getState());
           // Render deck UI
       }
   }
   ```

6. **HTML** (in `character-sheet.md`):
   ```html
   <div class="deck-group">
       <h4 class="deck-title">♦ New Cards</h4>
       <div id="new-deck-container" class="card-deck available"></div>
   </div>
   <div id="new-drawn-card-display" class="drawn-card-area"></div>
   <button id="add-new-card-btn" class="rpg-btn rpg-btn-primary">Add Card</button>
   ```

7. **Register Controller** (in `character-sheet.js`):
   ```javascript
   const newDeckController = new NewDeckController(stateAdapter, form, dependencies);
   newDeckController.initialize();
   ```

**Image Storage:**
- Card images are stored in Supabase at `tome-of-secrets-images/{card-type}/`
- Use `toCdnImageUrlIfConfigured()` to get the correct CDN URL
- Cardback images use naming convention: `tos-cardback-{card-type}.png`

---

## Getting Help

- Review existing similar features for patterns
- See [ADR-001](ADR-001-character-sheet-refactoring.md) and [this folder’s README](README.md) for architecture and document index
- Look at test files to understand expected behavior
- Follow the existing code style and structure

---

## Phase 3 Architecture Summary

**Current Architecture (Post-Phase 3 Refactor):**

The codebase follows a **clean separation of concerns**:

1. **Content Layer** (`assets/data/*.json`)
   - Pure JSON data files with stable IDs
   - Single source of truth for game content
   - Validated via `scripts/validate-data.js`

2. **Domain Logic Layer** (`assets/js/services/*.js`)
   - Pure functions for calculations and business logic
   - No side effects, easily testable
   - Examples: `RewardCalculator`, `QuestService`, `InventoryService`

3. **State Layer** (`assets/js/character-sheet/stateAdapter.js`, `dataValidator.js`)
   - State mutations and persistence
   - Data validation and migrations
   - Invariant enforcement

4. **View Layer** (`assets/js/viewModels/*.js` + `ui.js`)
   - View models transform state + services → UI data
   - UI functions are pure renderers (DOM only)
   - Controllers handle user interactions

**Key Principles:**
- ✅ UI functions contain **zero business logic**
- ✅ All calculations happen in **services** (testable)
- ✅ Data transformation happens in **view models**
- ✅ State mutations only via **StateAdapter**
- ✅ All content has **stable IDs** for reliable references
- ✅ All calculations produce **receipts** for transparency

---

## Remember

- **Keep it simple** — Follow existing patterns rather than inventing new ones
- **TCG pipeline first** — Prefer JSON `effects` (ADR-003) for deterministic mechanics; avoid duplicate legacy + pipeline bonuses
- **Test pragmatically** — Strong tests for pipeline, contracts, and migrations; not every UI tweak needs test-first
- **Run gates before commit** — Full test run and `validate-data` when data changes; subagent review for code (see `AGENTS.md`)
- **Extract to services** — Business logic belongs in services, not UI
- **Use view models** — Transform data before rendering, keep UI pure
- **Stable IDs** — All content must have kebab-case IDs
- **Update documentation** — If you add a new pattern, document it here
- **Maintain consistency** — Dark Academia styling and established frontend patterns

---

## Future Work / Remaining Phase 3 Items

### Completed ✅
- ✅ Expansion manifest system (`expansions.json` + `contentRegistry.js`)
- ✅ Stable IDs added to all content files
- ✅ Data validation script (`scripts/validate-data.js`)
- ✅ Calculation receipt system (full transparency)
- ✅ Service extraction (all business logic in services)
- ✅ Post-load repairs (`postLoadRepair.js`)
- ✅ Invariant enforcement (StateAdapter)
- ✅ UI/logic separation (pure renderers)
- ✅ View model layer (data transformation)
- ✅ Comprehensive test coverage

### Optional Future Enhancements

1. **UI Modernization** (Phase 4)
   - Replace alerts with inline toasts/snackbars
   - Improve Cloud Save status indicators
   - Add dedicated Settings panel

2. **Expansion System Enhancements**
   - Expansion dependencies (e.g., expansion B requires expansion A)
   - Expansion versioning with automatic migrations
   - Expansion feature flags (for testing/development)

3. **Calculation Receipt Enhancements**
   - Visual diff view for receipt comparison
   - Receipt history/audit trail
   - Export receipts for debugging

4. **Documentation**
   - Expand examples in this guide
   - Add video tutorials for common tasks
   - Add further ADRs for new major decisions (ADR-001–003 already cover architecture, cloud save, and the TCG pipeline)

