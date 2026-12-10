# Layout Overhaul, Stage 3: The Finished Sheet (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finishing a book opens a **Finished sheet** from Today, a Quests card, or ＋ → "I finished a book". The sheet shows:
- the book's tags as chips (editable, with a shared tag sheet)
- the player's-choice bonuses as selectable chips
- a live "You'll get" preview of every quest that will complete and the book payout

Nothing is saved until **Complete**. On Complete, the edits are written first, and then the normal completion runs.

**Architecture:**
- **One core calculation.** The per-quest completion calculation is pulled out of `QuestController` into a pure core (`completionCore.js`). Both real completion paths and a new pure `previewFinish()` call that core.
- **The preview never writes.** It runs over a read-only **state view** (an adapter-shaped object whose `state` is a scratch copy and whose mutating methods throw). Within one finish it carries the state that real completion changes between quests: use-count charges, blueprint balance, and the book's tags.
- **One bonus list.** Bonus classification (player's choice vs automatic) moves out of the DOM-bound drawer renderer into a pure module, used by the drawer and the sheet.
- **One tag editor.** The tag picker becomes a chip grid, used everywhere tags are edited.

**Tech Stack:** vanilla ES modules, Jekyll includes, CSS, Jest + jsdom, Playwright (`chrome` and `phone` projects).

**Spec:** `docs/superpowers/specs/2026-12-09-site-layout-overhaul-design.md` §3 (and §1 for the ＋ "I finished a book" action). Previous stages:
- `docs/superpowers/plans/2026-12-09-layout-overhaul-stage-1-shell.md` (#200, #201)
- `docs/superpowers/plans/2026-12-10-layout-overhaul-stage-2-today.md` (#202)

## Global Constraints

- **Hard requirement (spec §3):** the preview comes from the same calculation path completion uses. It is never a hand-written estimate.
  - `calculateActiveQuestReceipt` (`assets/js/services/QuestService.js:18`) is a divergent estimate. **Do not use it.**
  - Tests assert that the preview equals what completion pays for the same inputs, including a two-quest book and edited (unsaved) tags and bonuses.
- **Save on Complete only (maintainer decision).**
  - Chip changes feed the preview and nothing else.
  - Closing, cancelling, Escape or a backdrop tap discards them, with no `updateBook`, no `updateQuest`, and no household sync call.
  - While the sheet has edits, the backdrop does not close it.
- **Spec correction:** `stateAdapter.updateBook` does **not** trigger the household tag sync. Callers do it explicitly (`assets/js/utils/bookSelector.js:639-645`, `LibraryController._syncShelfBook`). The sheet's Complete does the same: `updateBook(bookId, { tags })`, then for `isShelfRecord(book)` the same guarded, unawaited `syncShelfTags(...)` call.
- **Player's-choice bonuses only are chips:** cards that `classifyBonusCardState` calls `'subjective'`. Tag and page-count bonuses are automatic, and appear only in the preview (maintainer decision).
- **Two quests on one book:** finishing completes both (the #190 rule). The preview lists every quest that will complete, and pays the book once.
- **Warnings (coordinator's call 9)**, shown above Complete:
  - a Restoration quest short of blueprints (Complete is disabled, giving the same numbers as the existing refusal toast)
  - a use-count buff being used up ("Uses your last Enchanted Focus")
  - the 10-books-a-month cap reached ("Book XP: none, 10 books already paid this month")
  - an already-completed book ("This book was already finished; no book XP")
  - in a cascade, a Restoration quest on the same book that would be refused ("The book will be marked finished, but <quest> needs N more blueprints and stays active")

  Exchange country claims and note-text buff detection are not shown.
- **No state or schema changes.** Existing keys only.
- **Shell rules from Stages 1–2:**
  - The one breakpoint is `max-width: 768px`.
  - Phone targets are at least 44px, and chips are at least 44px tall on the phone.
  - AA contrast, focus rings, reduced motion, and the Dark Academia palette (`#2a231d`, `#d4c8b0`, `#b89f62`, `#54483b`, `#3e352f`).
- **XSS:** sheet content goes in via `textContent` or DOM construction. Never `innerHTML` with book, quest or tag strings (#171).
- **Feature branch** `feat/layout-stage-3-finished-sheet`. No commits to main. **No Co-Authored-By trailer and no "Generated with Claude Code" PR footer.**
- Tests: `docker compose run --rm dev npm test` and `docker compose run --rm dev npm run test:e2e`.

## Review Focus

1. **Discarded edits really discard.** Remove a tag chip and select a bonus, then close the sheet (by the ✕, Escape, or a backdrop tap while clean). The book's tags and the quest's `buffs` must be unchanged, and the household service must not be called.
   - A backdrop tap while dirty does nothing.
   - *Test: Task 6.*
2. **The active list changes under an open sheet.** For example, a Today re-render after another completion, or a quest completed elsewhere.
   - The sheet is keyed by quest **id**, never by index, and Complete acts on that quest.
   - If the quest is gone, Complete is disabled and the sheet says so.
   - *Test: Task 6.*
3. **A double tap on Complete** completes once and shows one set of receipts. *Test: Task 6.*
4. **Book edge cases match:**
   - a legacy quest with only a title (no book record)
   - an already-completed book
   - the 11th book of the month
   - a book whose two quests are clicked from the **second-linked** quest (the $10 secondary base)

   Each previews exactly what completion pays. *Test: Task 3 (the equality matrix).*
5. **Tags with type-derived ids** (for example audio books) and reader-scope tags (`new-author`).
   - The preview uses the same normalisation as the save (`withoutTypeDerivedTags`, then `effectiveBookTags`).
   - Type-derived chips are shown but not removable.
   - Reader-scope tags save locally and never go to the household library.
   - *Test: Task 3 (preview) and Task 5 (chips).*

---

### Task 1: Read-only state view, and `_getModifier` stops reading the global state

**Files:**
- Create: `assets/js/services/stateView.js`
- Modify: `assets/js/services/RewardCalculator.js:408-430` (`_getModifier` reads equipped and passive status from the adapter's `state` passed through `options.stateAdapter`, instead of the imported global `characterState`. Thread the adapter through the private calls that need it.)
- Test: `tests/stateView.test.js`, plus a regression test in `tests/RewardCalculator.test.js`

**Interfaces:**
- Produces: `createStateView(stateAdapter, { state?: object, getBook?: (id) => book|null } = {}) → StateViewAdapter`.
  - It is `Object.create(stateAdapter)` with:
    - `state` overridden (default: `structuredClone(stateAdapter.state)`)
    - `getBook` overridden (default: the adapter's own, read through the view's `state`)
    - **every method whose name starts with `add`, `remove`, `update`, `set`, `move`, `mark`, `spend`, `consume`, `complete` or `link`** replaced by a function that throws `Error('stateView is read-only: <name>')`
  - Read methods (`getBook`, `getActiveAssignments`, `getSameBookLinks`, `isSecondaryQuestForBook`, `getDustyBlueprints`, …) work against the view's `state`, because they use `this.state`.
  - The view never calls `setStateKey`, `safeSetJSON` or `emit`.

- [ ] **Step 1: Write failing tests:**
  - `stateView.test.js`:
    - `reads come from the scratch state` (change `view.state.dustyBlueprints` → `view.getDustyBlueprints()` reflects it, and the real adapter is unchanged)
    - `mutating methods throw` (`view.updateBook`, `view.addCompletedQuests`, `view.spendDustyBlueprints`)
    - `nothing is persisted or emitted` (spy `localStorage.setItem` and `adapter.emit` → not called after reads and a throwing write)
    - `getBook override wins and chains into getSameBookLinks`
  - `RewardCalculator.test.js`: `_getModifier honours the adapter's state`. With an item equipped only in a view's state (not in the global `characterState`), `calculateFinalRewards(..., { stateAdapter: view, appliedBuffs: ['[Item] <name>'] })` applies the item's `rewardModifier`.
- [ ] **Step 2: Run** `docker compose run --rm dev npx jest stateView RewardCalculator`. Expected: FAIL.
- [ ] **Step 3: Implement.** Make the mutating-method list a single exported constant, and test it against the real `StateAdapter` prototype: every own method matching those prefixes is covered.
- [ ] **Step 4: Run** the full suite. Expected: PASS, with no payout changes.
- [ ] **Step 5: Commit** `refactor(rewards): read-only state view; _getModifier reads the passed state`.

---

### Task 2: A pure completion core shared by both real completion paths

**Files:**
- Create: `assets/js/services/completionCore.js`
- Modify: `assets/js/controllers/QuestController.js`:
  - `handleCompleteQuest` 1138-1171 and `completeMovedQuestFromBook` 1366-1391 call `computeQuestCompletion`
  - `handleRestorationProjectCompletion` 1469-1476 uses `restorationBlock`
  - the background/school DOM reads at 1141-1143 and 1368-1370 become `readKeeperInputs()`
- Modify: `assets/js/character-sheet/stateAdapter.js:1925-1929` (`markBookComplete` uses `findBookQuests`)
- Modify: `assets/js/character-sheet/bookCompletion.js:24` (`resolveLibraryBookCompletion` = `planBookPayout`, then `completedBooksSet.add`)
- Modify: `assets/js/character-sheet/bookCompletionFlow.js:40-48` (the `#level` / `#books-completed-month` reads go through an exported `readBookPayoutInputs(doc = document) → { level, booksThisMonth }`)
- Modify: `assets/js/viewModels/todayViewModel.js` (`blueprintsShort` uses `restorationBlock`)
- Test: `tests/completionCore.test.js`

**Interfaces:**
- Produces, all pure:
  - `readKeeperInputs(doc = document) → { background: string, wizardSchool: string }`.
  - `computeQuestCompletion(quest, { stateAdapter, background, wizardSchool, now = new Date() }) → { completedQuest, receipt, blocked: { needed: number, cost: number, have: number } | null }`.
    - It works on a shallow clone.
    - It runs, in this order: `enrichQuestWithBookPageCount`, `BaseQuestHandler.completeActiveQuest`, then `dateCompleted` (from `now`, or the quest's own `dateCompleted` when present, as in the moved path), the period, the id, `applyBlueprintRewardToQuest`, and `blocked = restorationBlock(quest, stateAdapter.getDustyBlueprints())`.
  - `restorationBlock(quest, blueprintBalance) → { needed, cost, have } | null`. It holds the exact condition from `QuestController.js:1469-1476`: a Restoration type, a known project, `cost > 0`, and `balance < cost`.
  - `findBookQuests(activeAssignments, book) → quest[]`. The predicate from `markBookComplete`: `q.id ∈ book.links.questIds || q.bookId === book.id`, in active-list order.
  - `planBookPayout({ book, level, booksThisMonth, completedBooksSet }) → { isNewBook: boolean, reward: Reward|null, capped: boolean }`. It is `resolveLibraryBookCompletion` without the `.add`.
- The real paths keep every write, in today's order. **Behaviour is unchanged.**

- [ ] **Step 1: Write failing tests** in `completionCore.test.js`:
  - `restorationBlock` matches the refusal (cost 10 / balance 9 → `{needed:1,cost:10,have:9}`; balance 10 → null; non-restoration → null)
  - `findBookQuests` matches `markBookComplete`'s moved set on the fixtures from `tests/bookCompletionCascade.test.js`
  - `planBookPayout` does not mutate the set; the 11th book gives `capped: true, reward: null`
  - `computeQuestCompletion` equals what `handleCompleteQuest` stores: complete a quest through the controller (the `tests/controllers.test.js` QuestController setup), and check that `computeQuestCompletion` on the same quest and state, with the same `now`, gives `completedQuest.rewards` and `receipt` deep-equal to the stored one
- [ ] **Step 2: Run** `docker compose run --rm dev npx jest completionCore`. Expected: FAIL.
- [ ] **Step 3: Implement**, and switch the call sites.
- [ ] **Step 4: Run** the full suite. Expected: PASS. The existing #190 flow tests (`tests/characterSheet.test.js:2666-2804`), `novicesFocus`, `bookCompletionCascade` and the restoration tests stay green, unchanged.
- [ ] **Step 5: Commit** `refactor(quests): pure completion core shared by both completion paths`.

---

### Task 3: `previewFinish()` and the preview-equals-completion matrix

**Files:**
- Create: `assets/js/services/finishPreview.js`
- Test: `tests/finishPreview.test.js` (unit), and add a `describe('Finished preview equals completion')` block to `tests/characterSheet.test.js` next to the #190 block

**Interfaces:**
- Consumes: `createStateView` (Task 1); `computeQuestCompletion`, `findBookQuests`, `planBookPayout`, `restorationBlock`, `readKeeperInputs`, `readBookPayoutInputs` (Task 2); `spendUseCountBuffs`, `remainingUses` (`assets/js/utils/useCountBuffs.js`); `withoutTypeDerivedTags` (`assets/js/utils/bookTagRules.js`); `isShelfRecord`.
- Produces: `previewFinish(stateAdapter, questId, { tags?: string[], buffs?: string[] }, { background, wizardSchool, level, booksThisMonth, completedBooksSet, now }) → FinishPreview`, where `FinishPreview` is:
  - `quests: [{ questId, summary, rewards, receipt, blocked }]`: the clicked quest first, then `findBookQuests` order, without repeats
  - `book: { title, reward: Reward|null, isNewBook, capped, alreadyCompleted }`
  - `totals: { xp, dollars, blueprints, items: string[] }`: the sum over the quests that are not blocked, plus the book reward, plus any wing rewards (listed in `extras: [{ label, xp, dollars }]`)
  - `warnings: [{ kind: 'restoration'|'last-use'|'cap'|'already-completed'|'cascade-restoration', text }]`
  - `marksHouseholdRead: boolean`
  - `canComplete: boolean`: false when the clicked quest is blocked, or the quest id is not active

**Algorithm (it mirrors the real order; this is the part the signature doesn't determine):**
1. Build the view with `createStateView(stateAdapter)`. If `tags` is given, override `getBook` for the quest's book: return `{ ...book, tags: withoutTypeDerivedTags(tags) }`.
2. **The clicked quest:** use `{ ...quest, buffs: buffs ?? quest.buffs }` and `computeQuestCompletion` with the view.
3. **The real path's writes that feed later calculations** go into the view's scratch `state`:
   - remove the quest from `activeAssignments`
   - push the completed quest to `completedQuests`
   - `dustyBlueprints += rewards.blueprints` (after `-= cost` for a Restoration quest that isn't blocked)
   - `temporaryBuffs = spendUseCountBuffs(...)` with the catalog use counts
   - reward items as the real `updateCurrency` adds them: temp-buff names → `temporaryBuffs` entries, others → `inventoryItems`
   - before spending, record `last-use` when `remainingUses(entry, useCount) === 1`
   - **for the clicked quest only:** the temp buffs `autoDetectTemporaryBuffsFromText` (`QuestController.js:1623`) would add from its notes. Extract the name scan as a pure `detectTemporaryBuffsInText(notes) → string[]` in `completionCore.js`, and have the controller use it.
   - **a Restoration quest that isn't blocked:** add its project to `completedRestorationProjects`. If that completes its wing, add the wing to `completedWings` and add `GAME_CONFIG.restoration.wingCompletionRewards` to the totals as a "Wing restored: <name>" line. Extract the controller's wing check as a pure `wingCompletedBy(projectId, completedProjects) → wingId|null` in `completionCore.js`, and have the controller use it.
4. **If the book record exists and isn't completed:** for each other quest from `findBookQuests` (in order), with its **stored** `buffs`, run `computeQuestCompletion` against the updated view and apply step 3.
   - A blocked cascaded quest adds a `cascade-restoration` warning and contributes nothing.
   - If there's no book record, or the book is completed, there's no cascade.
5. **Book payout:**
   - book record not completed, or a legacy title → `planBookPayout({ book, level, booksThisMonth, completedBooksSet })`
   - completed → `alreadyCompleted: true`, `reward: null`
   - `level` and `booksThisMonth` are the values at the moment the real payout runs (passed in by the caller from `readBookPayoutInputs()`; quest XP doesn't change `#level`)
6. `marksHouseholdRead = isShelfRecord(book) && !alreadyCompleted`.

- [ ] **Step 1: Write the failing equality matrix** in `characterSheet.test.js`. Reuse the #190 helpers: `makeBook`, `linkedQuest`, `intOf`, `fundInputCents`, and the full `initializeCharacterSheet()` setup.
  - The helper `expectPreviewMatches(questId, edits)`:
    1. snapshot `xp-current`, the fund in cents, `dustyBlueprints`, `books-completed-month` and the `temporaryBuffs` uses
    2. `p = previewFinish(adapter, questId, edits, inputs)`
    3. apply the edits as the sheet's Complete will: `updateBook` with the tags, `updateQuest` with the buffs
    4. complete through the real controller (`handleCompleteQuest(indexOf(questId))`)
    5. assert the deltas equal `p.totals` and `p.book.reward`, and that each completed quest's stored `rewards` deep-equals `p.quests[i].rewards`

  The cases:
  - `single linked quest`
  - `two quests on one book, clicked from the first-linked`
  - `two quests on one book, clicked from the second-linked ($10 secondary base)` *(Review Focus 4)*
  - `edited unsaved tags that trigger a tag-matched item`. Use the real catalog item from `tests/realDataIntegration.test.js:71` (Celestial Koi Fish + `celestial`). The preview with the tag added equals the completion after saving the tag.
  - `a removed tag stops a tag bonus`
  - `a selected player's-choice buff`. Use the real catalog example at `realDataIntegration.test.js:293` (Scatter Brain Scarab).
  - `a use-count buff's last charge across two quests`. The second quest's receipt has the "skipped (no uses left)" row in both.
  - `Novice's Focus at level 6 with 320 pages`
  - `the 11th book this month pays no book XP`
  - `an already-completed book`
  - `a legacy title-only quest`
  - `a restoration quest with enough blueprints`
  - `a restoration quest that completes its wing` (the wing reward is in both)
  - `two quests on one book where the first quest's notes name a temp buff that pays on the second`
- [ ] **Step 2: Write failing unit tests** in `finishPreview.test.js`:
  - `never writes` (spy `localStorage.setItem` and `emit` → not called)
  - `a short restoration quest is blocked and canComplete is false`, with the warning text using `restorationBlock` numbers
  - `a cascaded short restoration quest gives a cascade-restoration warning`
  - `last-use warning`
  - `type-derived tags are normalised`: for an audio book, passing tags including the derived id gives the same preview as without it *(Review Focus 5)*
  - `unknown quest id → canComplete false`
- [ ] **Step 3: Run** `docker compose run --rm dev npx jest finishPreview characterSheet`. Expected: FAIL.
- [ ] **Step 4: Implement** `previewFinish`. If a matrix case fails, the fix belongs in the shared core or the view, never in a preview-only branch.
- [ ] **Step 5: Run** the full suite. Expected: PASS.
- [ ] **Step 6: Commit** `feat(finish): previewFinish over a read-only view, proven equal to completion`.

---

### Task 4: One pure bonus-card list for the drawer and the sheet

**Files:**
- Create: `assets/js/services/questBonusCards.js`
- Modify: `assets/js/character-sheet/ui.js:1313-1491` (`renderBonusCards` and `updateBonusSelection` render from the pure list and keep their DOM. Move `TEMP_BUFFS_EXCLUDED_FROM_QUEST_BONUSES` and `extractPageCountCondition` into the new module, and re-export `classifyBonusCardState` from it.)
- Test: `tests/questBonusCards.test.js`. The existing quest-edit-drawer tests (`tests/questEditDrawer.test.js`) stay green.

**Interfaces:**
- Produces:
  - `listQuestBonusCards(state, { background }) → [{ value: string, label: string, description: string, itemData|null }]`. Exactly today's sources and exclusions: background cards, active temp buffs minus the excluded set, equipped items minus `shouldExcludeFromQuestBonuses`, and passive slots with `passiveBonus`. `value` keeps the `[Background] ` / `[Buff] ` / `[Item] ` format.
  - `classifyBonusCardState(card, bookTags, pageCount) → 'subjective'|'auto-applied'|'unmatched'`. It moves unchanged.
  - `buildQuestBuffs(cards, selectedValues, bookTags, pageCount) → string[]`. All `auto-applied` values first, then the selected `subjective` ones, in card order. This is the serialisation `updateBonusSelection` does today.

- [ ] **Step 1: Write failing tests:**
  - `lists the same cards the drawer shows`: render the drawer's bonus cards for a fixture state, and check that their `data-value`s equal `listQuestBonusCards(...)` values in order
  - `excluded temp buffs are omitted`
  - `buildQuestBuffs puts auto-applied first and recomputes when tags change` (removing the tag drops the auto card)
  - `an unmatched card is never serialised`
- [ ] **Step 2: Run** `docker compose run --rm dev npx jest questBonusCards questEditDrawer`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement**, and refactor `ui.js` onto it.
- [ ] **Step 4: Run** the full suite. Expected: PASS.
- [ ] **Step 5: Commit** `refactor(bonuses): pure quest bonus card list shared by drawer and Finished sheet`.

---

### Task 5: Chip tag picker everywhere, and the tag sheet

**Files:**
- Modify: `assets/js/utils/tagPicker.js`:
  - `renderTagPicker` renders a search box plus chip groups by category: `<button type="button" class="tag-chip" data-tag="{id}" aria-pressed="true|false">`
  - `tag-chip--rewarding` for ids in `applicableTags`
  - the "just you" note for reader-scope tags
  - `readTagPicker` reads `aria-pressed="true"`
  - `applyTagPickerChanges` and `pickerTagIds` are unchanged
  - same signatures, so the Library Add form, the Edit Book drawer and the quest drawer's Tags panel all switch at once
- Create: `assets/js/ui/tagSheet.js` and markup `#tag-sheet` in `_includes/shell/sheets.html`
- Modify: `assets/css/character-sheet.css` (replace the `library-tag-option` checkbox styles with `.tag-chip` styles; 44px tall under `max-width: 768px`)
- Test: update `tests/tagPicker*.test.js` and any Library or bookSelector tests that tick checkboxes. Add `tests/tagSheet.test.js`.

**Interfaces:**
- Produces: `openTagSheet({ selected: string[], applicable: Set<string>, readOnly?: Set<string>, trigger: HTMLElement }) → Promise<string[]|null>`.
  - It opens `#tag-sheet` (a `Sheet`, near full height) containing `renderTagPicker`, with **Done** and **Cancel**.
  - It resolves the picked ids on Done, and null on Cancel, Escape or close.
  - `readOnly` chips (type-derived) render pressed and disabled.
  - It never writes state.

- [ ] **Step 1: Verify the spec's "verify first" bug.** Write `tags saved from the quest drawer appear in the Edit Book drawer`:
  1. open a quest's edit drawer
  2. in Tags & series, press a chip and save the panel
  3. open the Library Edit Book drawer for that book
  4. check that the chip is pressed

  The recon found both paths write `updateBook` on the same record. If the test passes, note in the PR that it doesn't reproduce. If it fails, stop and `ask` the coordinator with the failing trace before going on.
- [ ] **Step 2: Write failing tests:**
  - `chips toggle aria-pressed and readTagPicker returns the pressed ids`
  - `search filters chips by label and keeps pressed ones visible`
  - `rewarding tags are marked`
  - `reader-scope note`
  - `type-derived ids are not rendered as toggles`
  - `openTagSheet resolves the picked ids on Done and null on Cancel, writes nothing`
- [ ] **Step 3: Run** `docker compose run --rm dev npx jest tagPicker tagSheet libraryController bookSelector`. Expected: the new tests FAIL.
- [ ] **Step 4: Implement**, and update the old checkbox-driven tests to press chips. Keep `applyTagPickerChanges` semantics (D4/D12).
- [ ] **Step 5: Run** the full suite. Expected: PASS.
- [ ] **Step 6: Commit** `feat(tags): chip tag picker everywhere and a shared tag sheet`.

---

### Task 6: The Finished sheet

**Files:**
- Create: `assets/js/ui/finishedSheet.js`, and the markup `#finished-sheet` in `_includes/shell/sheets.html`
- Modify: `assets/js/ui/Sheet.js` and `assets/css/shell.css`:
  - an optional sticky footer `.sheet__footer` (the panel becomes a flex column with a scrolling `.sheet__body`)
  - `dismissOnBackdrop` is honoured as a live property (already read at click time; add a test)
- Modify: `assets/js/character-sheet.js` (create the sheet controller with the `questController`, `stateAdapter`, `completedBooksSet` and the Library catalog getter used by `_syncShelfBook`)
- Test: `tests/finishedSheet.test.js` (the full `initializeCharacterSheet()` setup, as in the #190 tests)

**Interfaces:**
- Consumes: `previewFinish` (Task 3); `listQuestBonusCards`, `classifyBonusCardState`, `buildQuestBuffs` (Task 4); `openTagSheet`, the applicable tags via `getApplicableTagIds(buildEffectContext(...), data)` (Task 5); `readKeeperInputs`, `readBookPayoutInputs` (Task 2); `QuestController.handleCompleteQuest(index)`; `syncShelfTags`; `isShelfRecord`.
- Produces: `openFinishedSheet(questId: string, trigger?: HTMLElement) → void`, exported for Task 7.

**Sheet contents (spec §3):**
1. **Header:** the cover (`getEffectiveQuestCoverUrl`), title, `typeIcon specific` (`describeQuest`) and the page count.
2. **Tags:**
   - chips for the working tag list; tapping a chip removes it, except type-derived chips, which are not removable
   - rewarding tags are marked
   - **Edit ›** → `openTagSheet`
3. **Bonuses:** chips for `'subjective'` cards only (`aria-pressed`), starting from the subjective values in the quest's current `buffs`. If there are none, a single line: "No player's-choice bonuses right now."
4. **You'll get:**
   - one block per quest in `preview.quests` (quest summary line, then the receipt rows: base, each modifier with its source, totals)
   - then the book block (book XP and Novice's Focus rows from `book.reward`'s receipt, or the cap / already-finished line)
   - "Also marks it read in your household library" when `marksHouseholdRead`
   - then the warnings
   - It re-renders on every chip change (`aria-live="polite"` on the totals line only).
5. **Footer:** Cancel, and **Complete** (`rpg-btn-primary`, disabled when `!canComplete`).

**Complete, in order:**
1. disable the button
2. if the tags changed: `const next = applyTagPickerChanges(book.tags, openedTags, workingTags)`, then `updateBook(bookId, { tags: next })`, then the guarded shelf sync
3. if `buffs` changed: `updateQuest(ACTIVE_ASSIGNMENTS, currentIndexOf(questId), { buffs: buildQuestBuffs(...) })`
4. close the sheet
5. `questController.handleCompleteQuest(currentIndexOf(questId))`

If the quest id is no longer active at any point, show "This quest is no longer active" and disable Complete.

- [ ] **Step 1: Write failing tests:**
  - `opens with tags, subjective bonus chips and a preview equal to previewFinish`
  - `removing a tag updates the preview but writes nothing`
  - `Cancel / Escape / ✕ discard: book tags, quest buffs unchanged; the household service mock not called` *(Review Focus 1)*
  - `backdrop closes when clean, not when dirty` *(Review Focus 1)*
  - `Complete saves tags and buffs first, then completes; a shelf book triggers syncShelfTags once`
  - `Complete acts on the quest id after the active list reorders`: complete another quest while the sheet is open, then Complete still completes the right quest *(Review Focus 2)*
  - `quest removed while open → Complete disabled with the note` *(Review Focus 2)*
  - `double-tap Complete completes once` *(Review Focus 3)*
  - `a short restoration quest shows the warning and Complete is disabled`
- [ ] **Step 2: Run** `docker compose run --rm dev npx jest finishedSheet sheet`. Expected: FAIL.
- [ ] **Step 3: Implement** the sheet, the footer CSS and the wiring. Chip and receipt layout: one column on the phone; the dialog is at most `560px` on desktop.
- [ ] **Step 4: Run** the full suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(finish): Finished sheet with tag and bonus chips and a live reward preview`.

---

### Task 7: Routing (Today, Quests, ＋), e2e, review and PR

**Files:**
- Modify: `assets/js/controllers/TodayController.js:210-224`:
  - Finished becomes `<button type="button" class="rpg-btn rpg-btn-primary finish-quest-btn" data-quest-id="{id}">`
  - it calls `openFinishedSheet(id, button)`
  - drop `.complete-quest-btn` there
- Modify: `assets/js/character-sheet/renderComponents.js:892` (the active quest card's Complete button) and `:106` (the row variant):
  - same `finish-quest-btn[data-quest-id]`, label "Finished"
  - quests with no book keep the existing behaviour (complete → the no-book toast), so nothing new is reachable for them
- Modify: `assets/js/controllers/QuestController.js:782-815` `handleClick`: `.finish-quest-btn` → `openFinishedSheet`. `.complete-quest-btn` and the Evocation path (~1037) keep calling `handleCompleteQuest` directly.
- Modify: `_includes/shell/sheets.html` and `assets/js/ui/shellNav.js` `QUICK_ACTIONS`:
  - add **I finished a book** first in ＋: icon 📖, hint "Check tags and see your rewards"
  - 0 linked active quests → switch to Today with the toast "No books on active quests"
  - 1 → `openFinishedSheet` directly
  - more than 1 → a small picker sheet `#finish-picker-sheet` listing them (cover, title, quest), and choosing one opens the Finished sheet
- Create: `tests/e2e/finish.spec.js`

- [ ] **Step 1: Write failing tests:**
  - jsdom:
    - `Today Finished opens the sheet for that quest id`
    - `Quests card Finished opens the sheet`
    - `Evocation still completes directly`
    - `＋ I finished a book: 0 / 1 / many linked quests`
  - e2e, seeding state like Stage 2's e2e:
    - **phone** `finish from Today`:
      1. open the sheet
      2. remove a tag chip; the preview changes
      3. Cancel; reopen; the tag is back (nothing saved)
      4. Complete; the receipt shows; the quest is in Recently finished
      5. the header XP grew by the preview's XP total
    - **phone** `sheet fits and Complete is reachable`: the footer is visible at 390×844 without scrolling, and the chips are at least 44px tall
    - **phone** `＋ → I finished a book with two linked quests shows the picker`
    - **chrome** `finish from a Quests card opens the dialog (max 560px) and the tag sheet`
- [ ] **Step 2: Run** the new Jest tests, then `docker compose run --rm dev npm run test:e2e`. Expected: FAIL.
- [ ] **Step 3: Implement** the routing and the picker.
- [ ] **Step 4: Run** the full Jest and e2e suites. Expected: PASS in both projects.
- [ ] **Step 5: Visual check (Playwright MCP):**
  - clear the module cache first (`Network.clearBrowserCache`)
  - seed realistic state: a two-quest book, a tag-matched item, a subjective buff with one use left, and a shelf book
  - screenshot the Finished sheet at 390×844 (top, and scrolled to the preview) and at 1280×800, plus the tag sheet and the ＋ picker
  - compare against the mockup `.superpowers/brainstorm/1609-1796858219/content/finish-flow.html`
- [ ] **Step 6: Required review (AGENTS.md):** run a separate reviewer subagent with the full `git diff origin/main` pasted in, plus this plan's Global Constraints and Review Focus. Ask it specifically to hunt for any path where the preview and completion could diverge. Fix anything blocking.
- [ ] **Step 7: Commit, push and open a PR** `feat(finish): Finished sheet with reward preview (layout overhaul stage 3)` against main, with `Refs #180`. Describe the screenshots and the verify-first result. Leave it unmerged.

## Left for later stages

- **Stage 4:** the All-finished list, Recently-finished "All ›" pointing at it, and Log a purchase in ＋.
- **Stage 5:** the phone fixes section by section (including the 193px receipt modal), and Restoration as a section.
- **Not planned (note in the PR):** `calculateActiveQuestReceipt` (the tooltip estimate) still diverges from completion. Switching it to `previewFinish` (or deleting it) is a good follow-up issue.
