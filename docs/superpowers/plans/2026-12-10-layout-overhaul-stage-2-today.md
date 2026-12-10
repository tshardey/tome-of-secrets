# Layout Overhaul, Stage 2: Today Page and Atmosphere Steppers (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The character sheet opens on a new **Today** section. On the phone it shows Reading now, Today's atmosphere and Recently finished. On desktop it is a two-column dashboard that adds Restoration, Loadout and Keeper basics. Atmospheric day counts are changed with −/+ steppers, both on Today and in Environment.

**Architecture:**
- Pure view models shape the data (`todayViewModel.js`, `questSummary.js`).
- A thin `TodayController` renders the data and re-renders on state events.
- One atmosphere-row renderer and one `Stepper` serve Today and Environment. `BuffController` stays the only writer of atmospheric state.
- The month-end payout preview and End of Month share one extracted payout function, so the preview can't drift from what End of Month pays.

**Tech Stack:** Jekyll includes, vanilla ES modules, CSS, Jest + jsdom, Playwright (`tests/e2e`, `chrome` and `phone` projects).

**Spec:** `docs/superpowers/specs/2026-12-09-site-layout-overhaul-design.md`. The relevant parts are §2 Today, §1 (Today in the nav, the ＋ action "Log today's atmosphere"), §5 (atmosphere rows in Environment), and Shared building blocks (Stepper). The previous stage is in `docs/superpowers/plans/2026-12-09-layout-overhaul-stage-1-shell.md` (merged in #200, Back-navigation follow-up #201).

## Global Constraints

- **Breakpoint:** one breakpoint, `max-width: 768px` (`PHONE_QUERY` in `assets/js/ui/shellNav.js`). Use the shell tokens `--shell-header-h` and `--shell-bar-h`. The shell already pads the bottom of `.shell-main` for the bar.
- **Accessibility:** phone tap targets are at least 44px. Stepper buttons are 44×44 on every width. AA contrast, visible focus rings, `prefers-reduced-motion` respected, and icon-only buttons labelled.
- **Dark Academia:** reuse `.rpg-panel` / `.rpg-panel-header` / `.rpg-panel-title` / `.rpg-panel-body`, `.rpg-btn` and the palette (`#2a231d`, `#d4c8b0`, `#b89f62`, `#54483b`, `#3e352f`).
- **No state or schema changes.** Today reads existing keys and writes only through existing `stateAdapter` methods (`setAtmosphericBuffDaysUsed`, `setAtmosphericBuffActive`). Completing and linking reuse the existing quest buttons and handlers. Today has no completion logic of its own.
- **DRY (AGENTS.md):**
  - The month-end preview uses the same payout function as End of Month.
  - Quest descriptions ("Room 2: The Whispering Gallery") come from one helper, which Stage 4's All-finished list will reuse.
  - Atmosphere rows are one renderer, used by both Today and Environment.
- **"Active" means drawn this month** (`core-mechanics.md`: a ♦ draw or the optional monthly roll). So **+** never activates an inactive buff by itself. Inactive buffs sit in a folded "Not active this month" group, each with an explicit **Active** toggle that mirrors the Environment checkbox. *(Coordinator's call 1 in the spec.)*
- **Day count bounds:** 0 to 31. − is disabled at 0 and + at 31. There's no cap in state today, so the stepper enforces it, and `BuffController` clamps anything written through it.
- **Finished in Stage 2** is the existing completion button (`.complete-quest-btn[data-index]`) with its existing receipt. Stage 3 reroutes it to the Finished sheet. **Link book** is the existing `.edit-quest-btn[data-list="activeAssignments"][data-index]`, which opens the quest edit drawer.
- **Feature branch** `feat/layout-stage-2-today`. No commits to main. **No Co-Authored-By trailer and no "Generated with Claude Code" PR footer** (the maintainer's rules).
- Tests: `docker compose run --rm dev npm test` and `docker compose run --rm dev npm run test:e2e`.

## Review Focus

1. **Keyboard and fast taps on a stepper:**
   - Every press re-renders the rows, and focus must stay on the button that was pressed (matched by buff key and direction). Ten fast + presses make 10.
   - At a bound, the disabled button hands focus to the other button instead of dropping it to `<body>`.
   - *Test: Task 2.*
2. **Stale quest indexes:** Finished and Link book carry `data-index` into `activeAssignments`. After any change to that list (a quest completed on Quests, or one finished from Today), Today's buttons must point at the right quest. *Test: Task 4 (complete quest 0 from Today, then the remaining card's button has `data-index="0"` and completes that quest).*
3. **A brand-new player with empty state:**
   - Every box shows a short empty message with a way forward ("No active quests. Draw a quest ›", "Nothing finished yet").
   - No throw, no `undefined`/`NaN`, and the month-end total reads `$0`.
   - *Test: Task 3 (view model) and Task 4 (controller render).*
4. **Forced, trackable and bonus rows match End of Month:**
   - A forced buff (Grove Tender) can't be switched off from Today.
   - Trackable items (Gilded Painting etc.) step like buffs.
   - The month-end total equals what End of Month then pays, including Tome-Bound Cat / Focused Atmosphere per-day bonuses.
   - *Test: Task 1 (preview equals payout) and Task 2 (forced toggle refused).*
5. **A returning player with a stored last tab:** opening `character-sheet.html` with no hash lands on Today, even when `activeCharacterTab` is `quests`. An explicit hash (`#quests`) still wins, and Back still steps between sections (#201). *Test: Task 5 (tabs.test.js plus e2e).*

---

### Task 1: One atmospheric payout function for End of Month and the preview

**Files:**
- Create: `assets/js/services/atmosphericPayout.js`
- Modify: `assets/js/controllers/EndOfMonthController.js:72-100` (replace the inline assembly with the new function)
- Test: `tests/atmosphericPayout.test.js`

**Interfaces:**
- Produces: `computeAtmosphericPayout(stateAdapter, form) → { reward: Reward, forcedBuffNames: string[] }`.
  - It holds exactly the current inline assembly: sanctum from `#librarySanctum` → `associatedBuffs` as ids, `stateAdapter.getAtmosphericBuffs()`, `EffectRegistry.getForcedAtmosphericBuffNames(buildEffectContext(stateAdapter, form), data)`, level from `#level` (min 1), `getAtmosphericDailyBonusSources`, and `getTrackableAtmosphericItemValues`.
  - It then returns `RewardCalculator.calculateAtmosphericBuffRewards(...)` as `reward`.
  - It reads the DOM through `form.ownerDocument` / `document` as the controller does today.
- End of Month uses `reward` for payment and `forcedBuffNames` for the reset. Its behaviour is unchanged.

- [ ] **Step 1: Write failing tests** in `tests/atmosphericPayout.test.js`, with a form fixture containing `#librarySanctum`, `#keeperBackground`, `#level` and `#wizardSchool`:
  - `pays associated buffs at the sanctum rate`: two active buffs with 3 days each, one of them associated with the selected sanctum → `reward.dollars === 3*GAME_CONFIG.atmospheric.sanctumBonus + 3*GAME_CONFIG.atmospheric.baseValue`.
  - `inactive days pay nothing`: `{daysUsed: 5, isActive: false}` → `0`.
  - `empty state pays 0 and does not throw`.
  - `End of Month pays exactly the preview`:
    - set state with active buffs, a trackable item equipped, Tome-Bound Cat equipped and level 7
    - call `computeAtmosphericPayout` and remember `reward.dollars`
    - run the End of Month button through `EndOfMonthController` (mirror the existing EOM tests in `tests/controllers.test.js`)
    - assert that the fund or currency delta equals that number *(Review Focus 4)*
- [ ] **Step 2: Run** `docker compose run --rm dev npx jest atmosphericPayout`. Expected: FAIL, because the module isn't found.
- [ ] **Step 3: Implement** `computeAtmosphericPayout` by moving the code, then call it from `handleEndOfMonth`.
- [ ] **Step 4: Run** `atmosphericPayout` plus the existing End of Month tests (`npx jest controllers endOfMonth`). Expected: PASS.
- [ ] **Step 5: Commit** `refactor(eom): extract computeAtmosphericPayout for reuse by the Today preview`.

---

### Task 2: `Stepper`, shared atmosphere rows, and Environment on steppers

**Files:**
- Create: `assets/js/ui/Stepper.js`
- Create: `assets/js/ui/atmosphereRows.js`
- Modify: `assets/js/character-sheet/ui.js:359-467` (`renderAtmosphericBuffs` renders through `renderAtmosphereRows`; export a `buildAtmosphereRows()` that reads `#librarySanctum`, `#keeperBackground` and `#level` from the DOM and returns `createAtmosphericBuffViewModel(...)`, used by both callers)
- Modify: `assets/js/controllers/BuffController.js:44-61,137` (handle stepper and toggle clicks; drop the `.buff-days-input` input handler)
- Modify: `_includes/character-sheet/tabs/environment.html:59-86` (the table becomes a `<div id="atmospheric-buffs-body" class="atmo-rows">` container, keeping the id)
- Modify: `assets/css/character-sheet.css` (the `.rpg-atmospheric-buffs-panel .tracker-table` rules are replaced by `.atmo-rows` / `.atmo-row` / `.stepper` styles)
- Test: `tests/stepper.test.js`, `tests/atmosphereRows.test.js`; update the existing tests that query `.buff-days-input` / `.buff-active-check` (find them with `grep -rn "buff-days-input\|buff-active-check" tests/`)

**Interfaces:**
- Produces:
  - `createStepper({ value: number, min = 0, max = 31, label: string, dataset = {} }) → HTMLElement`
    - Markup: `<div class="stepper" role="group" aria-label="{label}"><button type="button" class="stepper__btn" data-step="-1" aria-label="One fewer day: {label}">−</button><output class="stepper__value" aria-live="polite">{value}</output><button type="button" class="stepper__btn" data-step="1" aria-label="One more day: {label}">+</button></div>`
    - `dataset` is copied onto both buttons.
    - A button at its bound gets `disabled`.
    - It has no listeners: the owner delegates clicks.
  - `renderAtmosphereRows(container: HTMLElement, rows: AtmosphereRowVM[], { foldInactive = false } = {}) → void`
    - One `.atmo-row` per non-modifier row: name, `dailyValue` ("$2/day", plus a `.atmo-row__badge` "Sanctum" when `isAssociated`), a `createStepper` with `dataset: { atmoKey: row.key }`, the row `total`, and an **Active** toggle (`<button type="button" class="atmo-row__toggle" data-atmo-toggle="{key}" aria-pressed="{isActive}">Active</button>`, `disabled` when `isDisabled`).
    - Modifier rows (`isModifierItem`) render as one note line with no stepper.
    - With `foldInactive`, rows where `!isActive && !isTrackableItem` go inside `<details class="atmo-rows__inactive"><summary>Not active this month (n)</summary>…</details>`, which keeps its open state across re-renders.
    - Afterwards, if `document.activeElement` was inside `container` before the render, focus is restored to the button with the same `data-atmo-key` and `data-step` (or `data-atmo-toggle`). If that button is now disabled, focus goes to the other step button in the row. *(Review Focus 1)*
  - `ui.buildAtmosphereRows() → AtmosphereRowVM[]` (exported from `ui.js`).
  - In `BuffController.initialize`, one delegated `click` listener on `this.form`:
    - `[data-step][data-atmo-key]` → `setAtmosphericBuffDaysUsed(key, clamp(current + step, 0, 31))`
    - `[data-atmo-toggle]` → `setAtmosphericBuffActive(key, !isActive)`, unless the buff is forced (`isForcedAtmosphericBuff`). A forced buff stays active and nothing is written.
    - This covers Today's rows (Task 4) for free.

- [ ] **Step 1: Write failing tests:**
  - `stepper.test.js`:
    - `renders value and labelled buttons`
    - `disables − at min and + at max` (value 0 → − disabled; value 31 → + disabled)
    - `copies dataset to both buttons`
  - `atmosphereRows.test.js`, using view-model fixtures:
    - `one row per buff with stepper, total and Active toggle`
    - `modifier rows have no stepper`
    - `foldInactive puts inactive rows in a closed details with a count`
    - `details stays open across re-render`
    - `focus returns to the pressed + after re-render`
    - `focus moves to − when + becomes disabled at 31` *(Review Focus 1)*
  - In `tests/controllers.test.js`, a new `BuffController steppers` block with an Environment fixture:
    - `+ adds a day and re-renders` (state `daysUsed` 0 → 1)
    - `− never goes below 0`
    - `+ never exceeds 31`
    - `ten fast + clicks make 10`
    - `Active toggle flips isActive`
    - `a forced buff's toggle does nothing` (Grove Tender background → still active, no write) *(Review Focus 4)*
- [ ] **Step 2: Run** `docker compose run --rm dev npx jest stepper atmosphereRows controllers`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** `Stepper.js`, `atmosphereRows.js`, the `ui.js` changes, the `BuffController` handlers, and the `environment.html` and CSS changes.
  - Rows are a card list on every width: name and value on the left, stepper and total on the right. On the phone they wrap to two lines.
  - Keep the `tr.highlight` meaning as a gold left border on `.atmo-row--highlight`.
  - Keep the `#room-visualization-container` art untouched.
- [ ] **Step 4: Update** the existing tests that used the old table inputs so that they drive the stepper instead. Run the full suite: `docker compose run --rm dev npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(environment): Stepper and shared atmosphere rows replace the days table`.

---

### Task 3: Today view models (pure)

**Files:**
- Create: `assets/js/viewModels/questSummary.js`
- Create: `assets/js/viewModels/todayViewModel.js`
- Modify: `assets/js/character-sheet/ui.js:44` (export `getEffectiveQuestCoverUrl` instead of copying it)
- Test: `tests/questSummary.test.js`, `tests/todayViewModel.test.js`

**Interfaces:**
- Produces:
  - `describeQuest(quest) → { typeIcon: string, typeLabel: string, specific: string, prompt: string, book: string, bookId: string|null, dateCompleted: string|null }`
    - `typeIcon` is the type's leading symbol (♠ ♥ ♣ ⭐ 🔨). `typeLabel` is the type without it.
    - `specific`:
      - **Dungeon:** the room or encounter title via `createDungeonArchiveCardsViewModel([quest])[0]?.title`. An encounter is prefixed "Befriended " or "Defeated " from `isBefriend`.
      - **Genre:** `createGenreQuestArchiveCardsViewModel([quest])[0]?.title`.
      - **Side quest:** `createSideQuestArchiveCardsViewModel([quest])[0]?.title`, plus ` · {branchName}` when there is one.
      - **Restoration:** `restorationData.projectName`.
      - **Extra Credit:** `''`.
      - **Unknown types:** `''`.
    - `prompt` comes from `formatQuestPrompt(quest)`, with `'-'` mapped to `''`.
    - `book` is the book record's title (`stateAdapter`-free: take a `getBook` function argument, see below), else `quest.book`.
    - Full signature: `describeQuest(quest, { getBook = () => null } = {})`.
  - `buildTodayViewModel({ activeQuests, completedQuests, getBook, getCoverUrl, atmosphereRows, payout, blueprints, completedProjects, completedWings, inventoryVm, keeper, recentLimit = 5 }) → TodayVM`. The fields:
    - `readingNow: Array<{ index, summary: describeQuest(...), coverUrl, hasBook: boolean, isRestoration: boolean, blueprintsShort: number }>`, in `activeAssignments` order. `index` is the array index. `blueprintsShort = max(0, cost − blueprints)` for Restoration quests and 0 otherwise.
    - `recentlyFinished: Array<describeQuest(...) & { dateLabel }>`. The newest `recentLimit` items by `dateCompleted`, falling back to `dateAdded`, then `year`/`month`. `dateLabel` looks like "Dec 8".
    - `atmosphere: { rows: atmosphereRows, monthEndDollars: payout.dollars }`.
    - `restoration: { blueprints, projects: [{ name, wingName, cost, short }], wingsRestored, totalWings, projectsDone, totalProjects }`. The counts come from `getOverallProgress(completedProjects, completedWings)`.
    - `loadout: { items: [{ name, type, img }], used, total }`, from `inventoryVm` (`createInventoryViewModel` output): `equippedItems`, `totalEquippedSlots` and `expectedTotalSlots`.
    - `keeper: { school, background, sanctum, booksThisMonth, booksCap: 10 }`. Display names come from `keeperBackgrounds[...]`, the school key and `getSanctumBenefit(...)?.name`. Use `MAX_REWARDED_BOOKS_PER_MONTH` for the cap.
    - `isEmpty: { readingNow, recentlyFinished, atmosphere, loadout }` booleans for the empty states.

- [ ] **Step 1: Write failing tests:**
  - `questSummary.test.js`, one fixture per type:
    - a dungeon room (roomNumber "2" → `data.dungeonRooms["2"].name`)
    - a befriended encounter
    - a genre (`"Fantasy: …"` → `Fantasy`)
    - a side quest with a branch
    - a restoration project
    - extra credit (`specific` and `prompt` both `''`)
    - a book title from `getBook` overriding a stale `quest.book`
  - `todayViewModel.test.js`:
    - `recently finished is newest-first and capped at 5`, including one quest without `dateCompleted` that sorts by `dateAdded`
    - `reading-now keeps array indexes`
    - `a quest without a book has hasBook false`
    - `a restoration quest reports blueprints short`
    - `month-end total comes from the payout passed in`
    - `empty everything` → all `isEmpty` flags true, `monthEndDollars === 0`, and no `undefined`/`NaN` in `JSON.stringify(vm)` *(Review Focus 3)*
- [ ] **Step 2: Run** `docker compose run --rm dev npx jest questSummary todayViewModel`. Expected: FAIL.
- [ ] **Step 3: Implement** both modules. They must stay pure: no DOM, no `stateAdapter`, and data only via arguments and `data.js`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(today): pure view models for Today and a shared quest description`.

---

### Task 4: Today section and `TodayController`

**Files:**
- Create: `_includes/character-sheet/tabs/today.html`
- Create: `assets/js/controllers/TodayController.js`
- Create: `assets/css/today.css` (linked in `_layouts/default.html` next to `shell.css`)
- Modify: `character-sheet.md` (include `today.html` **first** inside `.tab-container`)
- Modify: `_includes/character-sheet/tabs/character.html:2` (remove the hard-coded `active`; `today.html` carries it)
- Modify: `assets/js/character-sheet.js:114-162` (construct `new TodayController(stateAdapter, form, dependencies)` after `bookCompletionFlow`, and initialize it last)
- Test: `tests/todayController.test.js`

**Markup (`today.html`):**
- `<div class="tab-panel active" data-tab-panel="today"><div class="rpg-tab-content today">`
- `<div id="today-notices"></div>`: an empty slot for the future month-end prompt (#198)
- then six `.rpg-panel.today-box` sections, each with an `.rpg-panel-title` heading and a "›" link to its full section:
  - `#today-reading` "Reading now" → `#quests`
  - `#today-atmosphere` "Today's atmosphere" → `#environment`, with a `.today-month-end` line "Pays $N at month end"
  - `#today-recent` "Recently finished" → `#archived` *(Stage 4 points this "All ›" at the All-finished list)*
  - `#today-restoration` "Restoration" → `library.html`
  - `#today-loadout` "Loadout" → `#inventory`
  - `#today-keeper` "Keeper" → `#character`
- The last three carry `.today-box--desktop`. Section links use `<a data-nav-section="…" href="{{ site.baseurl }}/character-sheet.html#…">` so `tabs.js` routes them in place.

**Layout:** on the phone it's one column in the order above, and `.today-box--desktop` is `display: none`. On desktop it's a two-column grid:
- left column: Reading now, Restoration, Recently finished
- right column: Atmosphere, Loadout, Keeper

**Interfaces:**
- Consumes:
  - `computeAtmosphericPayout` (Task 1)
  - `renderAtmosphereRows`, `ui.buildAtmosphereRows`, and the `BuffController` click handling (Task 2)
  - `buildTodayViewModel` and `describeQuest` (Task 3)
  - `createInventoryViewModel`, `getSlotLimits`' form inputs, `getOverallProgress`, `ui.getEffectiveQuestCoverUrl`
- Produces: `class TodayController extends BaseController`.
  - `initialize()` returns early without `[data-tab-panel="today"]`. It renders once, then re-renders on:
    - the `stateAdapter.on` events `ACTIVE_ASSIGNMENTS_CHANGED`, `COMPLETED_QUESTS_CHANGED`, `ATMOSPHERIC_BUFFS_CHANGED`, `DUSTY_BLUEPRINTS_CHANGED`, `COMPLETED_RESTORATION_PROJECTS_CHANGED`, `COMPLETED_WINGS_CHANGED`, `EQUIPPED_ITEMS_CHANGED`, `PASSIVE_ITEM_SLOTS_CHANGED`, `PASSIVE_FAMILIAR_SLOTS_CHANGED` and `BOOKS_CHANGED`
    - form `change` for `#level`, `#keeperBackground`, `#wizardSchool`, `#librarySanctum`, `#books-completed-month`, `#wearable-slots`, `#non-wearable-slots` and `#familiar-slots`
    - `tos:tabChanged` with `tabId === 'today'`
  - `render()` is public, for tests.
  - `destroy()` unsubscribes everything.
- Reading now card:
  - cover (or a placeholder), the book title, `typeIcon specific` and the prompt (two-line clamp)
  - with a book: `<button type="button" class="rpg-btn rpg-btn-primary complete-quest-btn" data-index="{index}">Finished</button>`
  - without one: `<button type="button" class="rpg-btn rpg-btn-secondary edit-quest-btn" data-list="activeAssignments" data-index="{index}">Link book</button>`
  - a Restoration quest with `blueprintsShort > 0` also shows "Needs N more blueprints" (the existing handler still refuses; this only warns)
  - an empty state "No active quests." plus a link "Draw a quest ›" with `data-quick-action="draw-quest"`
- Recently finished card: `typeIcon specific`, the book, the prompt (two-line clamp) and `dateLabel`. Empty state: "Nothing finished yet."
- Text goes in with `textContent` or the existing escape helpers. No `innerHTML` with state strings (see #171).

- [ ] **Step 1: Write failing tests** in `tests/todayController.test.js`. Use a jsdom fixture: `loadHTML('character-sheet.md')` gives the real panels, then construct `StateAdapter(createEmptyCharacterState())`, `QuestController`, `BuffController` and `TodayController` like `character-sheet.js` does (mirror `tests/characterSheet.test.js` setup).
  - `renders all six boxes, empty states for a new player, month-end $0` *(Review Focus 3)*.
  - `reading now shows Finished for a linked quest and Link book otherwise`.
  - `Finished completes that quest through the normal path`: clicking `#today-reading .complete-quest-btn` moves it to `completedQuests`.
  - `indexes stay right after a completion`: with two linked quests, Finished on the first; the remaining card's button has `data-index="0"`, and clicking it completes the second quest *(Review Focus 2)*.
  - `a + on Today updates Environment and vice versa`: one click in `#today-atmosphere` → the Environment row's `.stepper__value` shows the same count; and the reverse.
  - `month-end line equals computeAtmosphericPayout` after steps.
  - `recently finished shows the room name and prompt for a dungeon quest`.
  - `keeper box reflects a sanctum change` (a `change` event on `#librarySanctum`).
- [ ] **Step 2: Run** `docker compose run --rm dev npx jest todayController`. Expected: FAIL.
- [ ] **Step 3: Implement** the include, the controller, the wiring and `today.css`.
- [ ] **Step 4: Run** the full suite: `docker compose run --rm dev npm test`. Expected: PASS. Suites that `loadHTML('character-sheet.md')` now contain Today, so fix any id collisions there rather than in the tests.
- [ ] **Step 5: Commit** `feat(today): Today section with reading now, atmosphere, recently finished and desktop dashboard`.

---

### Task 5: Navigation, default landing, the ＋ action, e2e, review and PR

**Files:**
- Modify: `_data/navigation.yml`:
  - add a top-level `top:` list with `{ section: today, label: Today, icon: "☀️" }`
  - `bottom_bar: [today, quests, plus, library, more]`
- Modify: `_includes/shell/nav-groups.html` (render `top` items above the groups, ungrouped) and `_includes/shell/bottom-bar.html` (resolve slots against `top` as well as the groups)
- Modify: `_includes/shell/sheets.html` and `assets/js/ui/shellNav.js` `QUICK_ACTIONS`:
  - add **Log today's atmosphere**, first in the ＋ list: icon 🕯️, hint "Add a day to an atmospheric bonus", `href` `…/character-sheet.html#today`, `data-quick-action="log-atmosphere"`
  - its action: `switchToTab('today', { scroll: false })`, then scroll `#today-atmosphere` into view and focus its first `.stepper__btn[data-step="1"]`
- Modify: `assets/js/tabs.js` `initializeTabs`:
  - the initial order becomes hash → `'today'` (when that panel exists) → stored → first panel
  - export `DEFAULT_TAB = 'today'`
- Modify: `tests/e2e/shell.spec.js` and `tests/e2e/smoke.spec.js` where they assume Character is the landing section or the bar has Character
- Create: `tests/e2e/today.spec.js`
- Test: `tests/tabs.test.js`, `tests/shellNav.test.js`

- [ ] **Step 1: Write failing tests:**
  - `tabs.test.js`:
    - `lands on today even with a stored tab` (stored `tab2`, panels `today`/`tab2`, no hash → `today`)
    - `an explicit hash still wins` *(Review Focus 5)*
  - `shellNav.test.js`: `log-atmosphere quick action opens Today and focuses the first +`.
  - `today.spec.js`:
    - **phone** `opens on Today with the bar's Today current`:
      - set `localStorage.activeCharacterTab='quests'` first via `page.addInitScript`
      - `[data-tab-panel="today"]` is visible
      - the bar's Today link has `aria-current="page"`
      - no horizontal scroll
      *(Review Focus 5)*
    - **phone** `+ adds a day and survives reload`:
      - activate a buff in the fold
      - tap + twice → 2
      - reload → still 2
      - Environment shows 2
    - **phone** `stepper buttons are at least 44×44`.
    - **phone** `＋ → Log today's atmosphere focuses a + button`.
    - **chrome** `two-column dashboard`:
      - all six boxes are visible
      - the Restoration, Loadout and Keeper boxes are hidden at phone width (check in the phone project)
    - **both** `Back from Quests returns to Today`.
- [ ] **Step 2: Run** `docker compose run --rm dev npx jest tabs shellNav`, then `docker compose run --rm dev npm run test:e2e`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the nav, landing, quick-action and e2e fixture updates.
- [ ] **Step 4: Run** the full Jest and e2e suites. Expected: PASS in both Playwright projects.
- [ ] **Step 5: Visual check:**
  - With Playwright MCP, clear the module cache first (`Network.clearBrowserCache` via CDP).
  - Screenshot Today at 390×844 (top, and scrolled to Recently finished), Today at 1280×800, the Environment section at both widths, and the ＋ sheet. Save them to the session scratchpad.
  - Seed a realistic state first: two active quests (one linked, one not), three completed quests of different types, two active buffs and some equipped items.
  - Compare against the mockups `today-v2.html` and `desktop-today.html` in `.superpowers/brainstorm/1609-1796858219/content/`, and note any Dark Academia drift.
- [ ] **Step 6: Required review (AGENTS.md):** run a separate reviewer subagent with the full `git diff main` pasted in, plus this plan's Global Constraints and Review Focus. Fix anything blocking.
- [ ] **Step 7: Commit, push and open a PR** `feat(today): Today landing page and atmosphere steppers (layout overhaul stage 2)` against main, with `Refs #180`, describing the screenshots. Leave it unmerged.

## Left for later stages

- **Stage 3:**
  - **Finished** opens the Finished sheet (tags, player's-choice bonuses, reward preview) instead of completing directly.
  - The ＋ sheet gets **I finished a book**.
- **Stage 4:** the All-finished list (reusing `describeQuest` and the Recently-finished card), and **Log a purchase** in ＋.
- **Stage 5:** the phone fixes section by section, and Restoration as a section (the Today Restoration box link changes from `library.html` to `#restoration`).
