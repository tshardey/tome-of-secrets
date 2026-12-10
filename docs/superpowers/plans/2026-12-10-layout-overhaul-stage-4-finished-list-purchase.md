# Layout Overhaul Stage 4: All-finished list and Log a purchase — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the "All finished" list, reached from **All ›** on Today, and the ＋ **Log a purchase** sheet. Both reuse existing rules: `describeQuest` for the cards and one shared Fund-purchase routine for the deduction.

**Architecture:**
- **All-finished list.** A new character-sheet section panel, `finished`. It is reachable by hash and from All ›, but kept out of the nav groups because Archive stays the full-detail entry.
  - A pure view model groups `describeQuest` summaries by month.
  - A small controller renders it with search.
  - The Recently finished card is extracted into one renderer that both Today and the list use.
- **Log a purchase.** A shell sheet with store, amount and date fields (date prefilled to today).
  - It calls a shared `recordPurchase` routine, which the Character tab's `FundController` also switches to.
  - That gives one parse rule, one overdraft confirmation and one ledger write.

**Tech Stack:** Jekyll, vanilla ES modules, Jest + jsdom, Playwright (chrome and phone projects), Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-09-site-layout-overhaul-design.md`. This plan covers §4 ("All finished" list), the **All ›** link in §2, and the **Log a purchase** action in §1's ＋ sheet. Previous stages:
- `docs/superpowers/plans/2026-12-09-layout-overhaul-stage-1-shell.md`
- `docs/superpowers/plans/2026-12-10-layout-overhaul-stage-2-today.md`
- `docs/superpowers/plans/2026-12-10-layout-overhaul-stage-3-finished-sheet.md`

**Not in this stage:** phone section fixes and Restoration as a section (Stage 5), and desktop polish.

## Global Constraints

- **The same card as Recently finished:** book, the quest with its room, monster or genre specifics, the prompt, and the date. "Grouped by month, newest first, with search over book titles and prompts."
- **"The existing Archive section stays reachable from More / the sidebar for the full detail."**
  - Don't remove or reorder the Archive nav item.
  - The new `finished` panel is not added to `_data/navigation.yml`.
- **Log a purchase:** "a small sheet showing the **Fund balance**, with **store** and **amount** fields and today's date prefilled. It writes the same Fund deduction the Character tab's form writes today (`FundController`, `stateAdapter` fund ledger), including the overdraft confirmation."
  - **Store** is written to the ledger entry's existing `note` field.
- **No data or schema changes.** Use `stateAdapter.deductFunds` and `getFundBalanceCents` as they are.
- **One rule each (DRY):**
  - the quest label: `describeQuest`
  - the finished date and order: the helpers extracted in Task 1
  - the card markup: `renderFinishedCard`
  - amount parsing: `parseDollarInput`
  - the overdraft message and confirmation: `recordPurchase`
- **No `innerHTML`** with book, quest, prompt, store or search strings. Use `textContent` or `createElement`.
- **Phone:** 44px targets, visible focus, labelled inputs. Sheets use the existing `Sheet.js`, with a focus trap, Escape, and focus returned to the opener. The backdrop doesn't close the purchase sheet while a field has input (`dismissOnBackdrop`).
- **Visual style:** match the Dark Academia look. Reuse `today-done*`, `sheet*`, `rpg-stat-input`, `rpg-btn` and `quick-action*` classes before adding new ones.
- **Tests run in Docker:** `docker compose run --rm dev npm test` and `docker compose run --rm dev npm run test:e2e`.
  - Baselines after #203: 121 suites, 2594 passed and 1 skipped for Jest; 32 passed and 22 skipped for e2e.
- **Git:** feature branch only, no Co-Authored-By trailers, no "Generated with Claude Code" footer in the PR body, and `Refs #180` in the PR.

## Review Focus

1. **Legacy completed quests with no `dateCompleted`:** only `month`/`year`, only `dateAdded`, or none at all.
   - Expected: they sort and group by the same rule Today uses. Undated quests sit in one "Undated" group at the end, with no crash and no "Invalid Date". Tests are in Task 1.
2. **A bare-date `dateCompleted` like `"2026-12-01"`** in a timezone west of UTC.
   - Expected: it groups under December, not November (parsed as a local calendar day). Task 1.
3. **Search input with regex or HTML characters** (`(`, `*`, `<b>`), mixed case, or surrounding spaces.
   - Expected: a literal, case-insensitive, trimmed match. Nothing is interpreted as markup, and clearing the search restores every group. Task 2.
4. **Invalid purchase amounts** (`""`, `"abc"`, `"0"`, `"-5"`).
   - Expected: the same inline error as the Character tab, and zero writes. `"$12.50"` and `"12.5"` are accepted exactly as `parseDollarInput` accepts them. Task 3.
5. **Overdraft cancelled.**
   - Expected: zero writes, and the purchase sheet stays open with the values the user typed. Confirming writes once, and the balance goes negative. Tasks 3 and 4.

---

### Task 1: Shared finished-quest helpers and the finished card

Extract Today's private finished-date rules and its Recently finished card markup so the list can reuse them. This is a refactor: what Today shows must not change.

**Files:**
- Modify: `assets/js/viewModels/questSummary.js`. Add the date helpers, moved from `todayViewModel.js` (`parseDate`, `finishedWhen`, the month tables).
- Modify: `assets/js/viewModels/todayViewModel.js`. `buildRecentlyFinished` uses the shared helpers.
- Create: `assets/js/ui/finishedCard.js`
- Modify: `assets/js/controllers/TodayController.js`. `renderRecent` uses `renderFinishedCard`, and the `questLine` helper moves to `finishedCard.js`.
- Test: `tests/questSummary.test.js` (extend), and `tests/finishedCard.test.js` (new)

**Interfaces:**
- Produces, in `questSummary.js`:
  - `finishedWhen(quest) → { time: number, label: string, monthKey: string, monthLabel: string }`
    - `label` stays as Today shows it now (`"Dec 8"`, or `"Dec 2026"` for a month-only quest).
    - `monthKey` is `"2026-12"`, or `""` when undated.
    - `monthLabel` is `"December 2026"`, or `""` when undated.
    - `time` is `-Infinity` when undated.
  - `sortFinishedNewestFirst(completedQuests) → Array<{ quest, when }>`
    - Newest first. Ties keep the later list position first, which is Today's current rule.
- Produces, in `finishedCard.js`:
  - `questLine(summary) → string`
  - `renderFinishedCard(summary) → HTMLLIElement`
    - `summary` is `describeQuest(...)` output plus `dateLabel`.
    - It returns `li.today-done` with the same three paragraphs Today renders now: `.today-done__book`, the optional `.today-done__prompt`, and `.today-done__meta`.

- [ ] **Step 1: Write the failing tests**
  - In `tests/questSummary.test.js`, add a `describe('finishedWhen')` block:
    - `{ dateCompleted: '2026-12-01' }` gives `monthKey '2026-12'`, `monthLabel 'December 2026'` and `label 'Dec 1'`. Run the whole file with `process.env.TZ = 'America/Denver'` set at the top, or assert through local-time construction.
    - `{ month: 'March', year: '2025' }` gives `monthKey '2025-03'` and `label 'Mar 2025'`.
    - `{ dateAdded: '2026-11-20T10:00:00Z' }` with no `dateCompleted` gives `monthKey '2026-11'`.
    - `{}` gives `{ time: -Infinity, monthKey: '', monthLabel: '', label: '' }`.
  - Add a `describe('sortFinishedNewestFirst')` test: three dated quests and two quests on the same day come back newest first, and the later index wins the tie.
  - In `tests/finishedCard.test.js`, for `renderFinishedCard`:
    - A summary whose book is `'<img src=x onerror=alert(1)>'` renders as text: `querySelector('img')` is null and the `textContent` contains it.
    - A summary with no book falls back to `questLine`.
    - With no prompt, there is no `.today-done__prompt`.
    - The meta line is `'♠ The Glimmering Pools · Dec 8'`.
- [ ] **Step 2: Run them and see them fail**
  - Run `docker compose run --rm dev npx jest questSummary finishedCard`.
  - Expected: FAIL, because `finishedWhen` is not exported and `finishedCard.js` doesn't exist.
- [ ] **Step 3: Move the helpers and add `monthKey`/`monthLabel`**
  - `todayViewModel.js` imports `finishedWhen` and `sortFinishedNewestFirst`. `buildRecentlyFinished` becomes `sortFinishedNewestFirst(...).slice(0, limit).map(...)`.
- [ ] **Step 4: Create `finishedCard.js` and switch `TodayController.renderRecent` to it**
  - Keep `questLine` exported for Today's other uses.
- [ ] **Step 5: Run the tests and see them pass**
  - Run `docker compose run --rm dev npm test`.
  - Expected: green. The existing `todayViewModel`, `TodayController` and `today` tests pass **unchanged**.
- [ ] **Step 6: Commit**
  - `refactor(today): share finished-date helpers and the finished card`

### Task 2: The All-finished list section

**Files:**
- Create: `assets/js/viewModels/finishedListViewModel.js`
- Create: `assets/js/controllers/FinishedListController.js`
- Create: `_includes/character-sheet/tabs/finished.html`
- Modify:
  - `character-sheet.md`: include `finished.html` after `today.html`.
  - `assets/js/character-sheet.js`: construct and initialize `FinishedListController` next to `TodayController`.
  - `_includes/character-sheet/tabs/today.html`: **All ›** now points to `data-nav-section="finished"` and `href="…/character-sheet.html#finished"`.
  - `assets/css/today.css`, or a new `assets/css/finished-list.css` if it would grow past ~60 lines. Link a new file wherever `today.css` is linked.
- Test: `tests/finishedListViewModel.test.js` and `tests/FinishedListController.test.js` (new), and `tests/e2e/finished-list.spec.js` (new)

**Interfaces:**
- Consumes (Task 1): `describeQuest`, `sortFinishedNewestFirst`, `finishedWhen`, `renderFinishedCard`.
- Produces: `buildFinishedListViewModel({ completedQuests, getBook, query = '' }) → { groups: Array<{ monthKey, monthLabel, count, items: Array<summary & { dateLabel }> }>, total: number, matched: number, query: string }`
  - Groups follow newest-first order. The undated group has `monthKey ''` and `monthLabel 'Undated'`, and comes last.
  - `query` is trimmed and matched case-insensitively with `String.includes` (never a RegExp) against `book`, `prompt` and `specific`.
  - Matching `specific` as well (the room, monster or genre name) is the coordinator's call. List it in the PR body.
- Produces: `class FinishedListController extends BaseController` with `initialize()`.
  - It renders into `[data-finished-list]`.
  - It reads `#finished-search` and re-renders on `input`, keeping the query.
  - It re-renders on `STATE_EVENTS.COMPLETED_QUESTS_CHANGED` and `BOOKS_CHANGED`.
  - It renders nothing when the panel is missing.
- Markup (`finished.html`):
  - `<section data-tab-panel="finished" class="tab-panel" aria-labelledby="finished-title">`. Mirror the attributes of the other `tabs/*.html` panels.
  - An `h2#finished-title` reading "All finished".
  - A labelled `<input type="search" id="finished-search">` with the label "Search books and prompts".
  - A `role="status"` count line, e.g. `"12 of 40 finished quests"` (or `"40 finished quests"` with no query).
  - `[data-finished-list]` containing one `<section>` per month: an `h3` with the month label and count, then a `ul.today-list` of `renderFinishedCard` items.
  - A footer link "Full details in the Archive ›" to `data-nav-section="archived"`.
  - Empty states: "Nothing finished yet." for no quests, and "No finished quests match “{query}”." for no matches. Set them with `textContent`.

- [ ] **Step 1: Write the failing view-model tests**
  - Quests in Dec 2026 (2), Nov 2026 (1) and undated (1) give groups `['2026-12', '2026-11', '']` with counts `[2, 1, 1]`, the last labelled `'Undated'`, and `total 4`.
  - `query: '  STARLESS '` matches the book "The Starless Orchard" in any case.
  - `query: '('` and `query: '.*'` match only titles or prompts containing those literal characters, and don't throw.
  - A prompt match works with no book.
  - With no match: `groups []`, `matched 0`, `total 4`.
  - Each item equals `describeQuest(q, { getBook })` plus `dateLabel`. Assert against `describeQuest` itself, so the label rule can't fork.
- [ ] **Step 2: Run them and see them fail**
  - Run `docker compose run --rm dev npx jest finishedListViewModel`.
  - Expected: FAIL (module missing).
- [ ] **Step 3: Implement `buildFinishedListViewModel`**
- [ ] **Step 4: Write the failing controller tests (jsdom fixture of `finished.html`)**
  - It renders the month headings and cards.
  - Typing into `#finished-search` and dispatching `input` filters the list and updates the count.
  - A book title of `'<b>x</b>'` renders with no `<b>` element.
  - Emitting `COMPLETED_QUESTS_CHANGED` after adding a quest re-renders with the search query kept.
  - Clearing the search restores every group.
- [ ] **Step 5: Implement the controller, markup, CSS and wiring, and change the All › link**
  - Style month headings like the existing panel subheadings.
  - The search input is at least 44px tall on the phone.
- [ ] **Step 6: Write the e2e test** `tests/e2e/finished-list.spec.js`
  - Seed state the way `today.spec.js` does, with completed quests in two months.
  - Phone: tap **All ›** on Today. The URL hash is `#finished`, the heading "All finished" is visible, and the month headings appear newest first.
  - Searching for a book title leaves one card.
  - Browser Back returns to `#today`.
  - Desktop: the Archive item is still in the sidebar, and the footer link opens `#archived`.
- [ ] **Step 7: Run the whole Jest suite and the e2e suite**
  - Expected: green.
- [ ] **Step 8: Commit**
  - `feat(finished): All-finished list with month groups and search`

### Task 3: One Fund-purchase routine

**Files:**
- Create: `assets/js/services/fundPurchase.js`
- Modify: `assets/js/controllers/FundController.js`. `handleDeductSubmit` delegates; `INVALID_AMOUNT_MESSAGE` and `OVERDRAFT_MESSAGE` move to the service.
- Test: `tests/fundPurchase.test.js` (new). The existing FundController tests must pass **unchanged**.

**Interfaces:**
- Produces:
  - `INVALID_AMOUNT_MESSAGE`
  - `OVERDRAFT_MESSAGE`
  - `recordPurchase(stateAdapter, { amount, note = '', date }, { confirmOverdraft = (message) => window.confirm(message) } = {}) → { status: 'invalid' | 'cancelled' | 'recorded', error?: string, entry?: object }`
    - `amount` is the raw input string, parsed by `parseDollarInput`.
    - Invalid input returns `{ status: 'invalid', error: INVALID_AMOUNT_MESSAGE }` and writes nothing.
    - If the purchase would take the balance below 0 and `confirmOverdraft(OVERDRAFT_MESSAGE)` returns false, it returns `{ status: 'cancelled' }` and writes nothing.
    - Otherwise it returns `{ status: 'recorded', entry }` from `stateAdapter.deductFunds({ amountCents, note, date })`.
  - Saving stays with the caller (`saveState`), as it is now.

- [ ] **Step 1: Write the failing tests**
  - Use a real `StateAdapter` over a fresh state, as the FundController tests do.
  - `''`, `'abc'`, `'0'` and `'-5'` give `invalid`, with the ledger and balance unchanged.
  - `'$12.50'` gives `recorded`, `amountCents 1250` and the note trimmed.
  - Balance $5 and `'10'` with `confirmOverdraft` returning false give `cancelled`, with zero writes and `confirmOverdraft` called once with `OVERDRAFT_MESSAGE`.
  - The same purchase with true gives `recorded` and a balance of `-500` cents.
  - A balance exactly equal to the amount records without calling `confirmOverdraft`.
- [ ] **Step 2: Run them and see them fail**
  - Run `docker compose run --rm dev npx jest fundPurchase`.
  - Expected: FAIL (module missing).
- [ ] **Step 3: Implement `recordPurchase`**
  - Then make `FundController.handleDeductSubmit` call it and map `invalid` to `showError`. Clear the amount and note fields only on `recorded`, then call `saveState`.
- [ ] **Step 4: Run the whole suite**
  - Expected: green, with the FundController tests unedited.
- [ ] **Step 5: Commit**
  - `refactor(fund): one purchase routine for the Fund form`

### Task 4: ＋ Log a purchase sheet

**Files:**
- Modify: `_includes/shell/sheets.html`.
  - Add a fifth quick action **after** "Add a book": `📝 Log a purchase` with the hint "Spend from your Fund at a bookstore". Use `data-quick-action="log-purchase"` and `href="…/character-sheet.html#character"`.
  - Add the `#purchase-sheet` markup.
- Create: `assets/js/ui/purchaseSheet.js`
- Modify:
  - `assets/js/ui/shellNav.js`: a `'log-purchase'` quick action that dispatches a request event, like `'finish-book'`.
  - `assets/js/character-sheet.js`: call `createPurchaseSheet`.
  - CSS next to the Finished sheet's styles.
- Test: `tests/purchaseSheet.test.js` (new), `tests/shellNav.test.js` (extend), and `tests/e2e/purchase.spec.js` (new)

**Interfaces:**
- Consumes: `recordPurchase`, `INVALID_AMOUNT_MESSAGE` (Task 3), `formatCents` and `todayIsoDate` (`FundLedgerService.js`), `Sheet` (`ui/Sheet.js`), and `STATE_EVENTS.FUND_CHANGED`.
- Produces:
  - `LOG_PURCHASE_EVENT = 'tos:logPurchase'`, exported from `shellNav.js`. `purchaseSheet.js` repeats the string rather than importing it, as `finishedSheet.js` does for its event.
  - `createPurchaseSheet({ stateAdapter, saveState }) → { open(trigger): void }`.
    - It answers `LOG_PURCHASE_EVENT` by opening and setting `event.detail.handled = true`.
    - With no listener (pages without the character sheet), the ＋ link navigates to `#character`, where the Fund form is.
- Sheet markup:
  - A `#purchase-sheet` with the title "Log a purchase".
  - A balance line: "Fund balance: $X". It updates on `FUND_CHANGED`, and turns to the existing negative-balance style when below 0.
  - Labelled fields:
    - **Store** (text, placeholder "e.g. Legendarium")
    - **Amount** (text, `inputmode="decimal"`, placeholder "$0.00")
    - **Date** (date, prefilled with `todayIsoDate()` on every open)
  - An inline `role="alert"` error, and a sticky footer with **Cancel** and **Log purchase**.

- [ ] **Step 1: Write the failing tests** (jsdom with the `sheets.html` fragment, and a real `StateAdapter`)
  - Opening shows the current balance, an empty store and amount, and today's date. Focus is on Store.
  - Store `'Legendarium'` and amount `'18.99'`, then submit, record one ledger entry `{ amountCents: 1899, note: 'Legendarium', date: today }`. `saveState` is called once, the sheet closes, a toast confirms, and focus returns to the trigger.
  - An invalid amount shows `INVALID_AMOUNT_MESSAGE`, the sheet stays open, and nothing is written.
  - On an overdraft with `window.confirm` mocked to false: the sheet stays open with the store and amount kept, and nothing is written.
  - While Store or Amount has text, `sheet.dismissOnBackdrop` is false; when they're empty, it's true.
  - Cancel and Escape write nothing.
  - A `tos:tabChanged` event (Back/Forward) closes an open purchase sheet and writes nothing.
  - Enter in a field submits and doesn't submit the page form.
  - In `shellNav.test.js`: clicking the `log-purchase` quick action closes the ＋ sheet and opens `#purchase-sheet`. With no listener, the link's default navigation is not prevented, or `location.href` is set to it, matching how the other actions fall back.
- [ ] **Step 2: Run them and see them fail**
  - Run `docker compose run --rm dev npx jest purchaseSheet shellNav`.
- [ ] **Step 3: Implement the sheet, quick action, markup, CSS and wiring**
  - Fields are 44px tall on the phone. The sheet is a bottom sheet on the phone and a centred dialog on desktop, through `Sheet.js` as it already does.
- [ ] **Step 4: Write the e2e test** `tests/e2e/purchase.spec.js`
  - Phone: from Today, tap ＋ → Log a purchase. The balance shows, and the date equals today.
  - Enter store and amount, then Log purchase. The header Fund balance drops by the amount.
  - Switching to `#character` shows the new entry in the Deduction Receipt.
  - Overdraft: accept the dialog with `page.once('dialog', d => d.accept())`. The balance goes negative.
- [ ] **Step 5: Run the whole Jest suite and the e2e suite**
  - Expected: green.
- [ ] **Step 6: Commit**
  - `feat(shell): Log a purchase in the ＋ sheet`

### Task 5: Browser check, review, PR

- [ ] **Step 1: Seed realistic state** in Playwright MCP: about 15 completed quests across 3 months plus 1 legacy undated quest, and a Fund of $42.
  - Clear the HTTP cache via CDP (`Network.clearBrowserCache`) before loading.
- [ ] **Step 2: Take the screenshots** and save them to the scratchpad:
  - phone 390×844: the All-finished list top, a search with results, and a search with no results
  - phone: the ＋ sheet with the five actions, the purchase sheet empty, and the purchase sheet with an error
  - desktop 1280×800: the All-finished list, and the purchase dialog
- [ ] **Step 3: Run the whole-branch reviewer subagent**
  - Paste `git diff origin/main` plus this plan's Global Constraints and Review Focus.
  - Ask it to hunt for a second copy of the quest-label, date or overdraft rule, and for any write on the cancel paths.
  - Fix anything blocking.
- [ ] **Step 4: Push and open the PR** against main with `Refs #180`.
  - List deviations and the coordinator's call on matching `specific` in search.
  - No co-author trailers and no generated footer.
