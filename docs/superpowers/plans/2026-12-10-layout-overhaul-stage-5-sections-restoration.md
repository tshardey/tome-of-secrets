# Layout Overhaul Stage 5: Phone section fixes and Restoration as a section — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- Every character-sheet section works at phone width with no horizontal clipping.
- Quests shows active quests first.
- Restoration becomes a Play section inside the sheet.
- Two Stage 4 carry-overs land: the page title is hidden on the All-finished list on the phone, and desktop gets a way to open the ＋ quick actions.

**Architecture:**
- **Restoration.** Its renderer is split from its standalone-page bootstrap (`loadState` plus its own `StateAdapter`).
  - The sheet initializes it as a section with the sheet's own `stateAdapter` and `saveState`.
  - `library.html` becomes a redirect stub.
- **Phone fixes.** These are CSS changes driven by measurements. One Playwright overflow check per section pins them: no element wider than the 390px viewport.
- **Quests order.** It is a markup move.
- **Desktop ＋.** A sidebar button opens the existing `#plus-sheet`, which `Sheet.js` already shows as a centred dialog on desktop.

**Tech Stack:** Jekyll, vanilla ES modules, Jest + jsdom, Playwright (chrome and phone projects), Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-09-site-layout-overhaul-design.md`. This plan covers §5 "Sections on the phone" and §6 "Restoration as a section". The carry-overs come from the Stage 4 report (PR #205).

Previous plans: `docs/superpowers/plans/2026-12-10-layout-overhaul-stage-4-finished-list-purchase.md` and the earlier stage plans next to it.

## Global Constraints

- §5: "cards instead of wide tables, 44px targets, no nested horizontal clipping, and the shared sheet for drawers and pickers. The most-used content comes first: on Quests, **active quests above the draw decks**."
- §5 named fixes:
  - quest cards clipped in `.quest-cards-container`
  - the temporary-buff `select` overflowing its panel
  - `.rpg-benefit-card` overflowing on Abilities
  - the receipt modal being only 193px wide
  - (The Environment atmospheric table already became stepper rows in Stage 2. Verify it, don't redo it.)
- §6: Restoration "becomes a normal **Play** section inside the sheet's shell… **Any old URL keeps working (redirect or stub).**"
  - Coordinator's lean, approved: move it into the sheet, as the section id `restoration`. (`library` is already the book Library section.)
- **No data or schema changes.** Restoration keeps using `RestorationController`, `RestorationQuestHandler` and the existing state keys.
- **Drawers:** on the phone, `DrawerManager` drawers must fit the viewport with a 44px close button. Converting them to `Sheet.js` is **out of scope** (see #182). Note any drawer that can't fit.
- **The phone breakpoint** is `PHONE_QUERY` / `max-width: 768px`. Check at 390×844 and 1280×800.
- **No `innerHTML`** with user strings (book titles, notes). Restoration's existing `escapeHtml` use stays escaped.
- **Visual style:** match the Dark Academia look. Reuse existing classes. Move inline `style=` blocks to CSS when you touch them (e.g. the receipt modal).
- **Tests run in Docker:** `docker compose run --rm dev npm test` and `docker compose run --rm dev npm run test:e2e`.
  - Baselines after #205: 126 suites, 2657 passed and 1 skipped for Jest; 37 passed and 27 skipped for e2e.
- **Git:** feature branch only, no Co-Authored-By trailers, no "Generated with Claude Code" footer, and `Refs #180` in the PR.

## Review Focus

1. **Old Restoration links:** `library.html` bookmarks, `core-mechanics.md`, the Inventory and Dungeons drawer links, and Today's "Restoration ›".
   - Expected: each lands on `character-sheet.html#restoration` with the section showing. Tests are in Task 2.
2. **Starting a restoration project inside the sheet.**
   - Expected: the quest is saved through the sheet's `saveState` (the standalone page used a no-op), it appears in Quests' active list without a reload, and blueprints and wing progress re-render on state changes. Task 2.
3. **Long unbroken text at 390px:** a 60-character book title, a long store note, a long tag.
   - Expected: it wraps inside its card, and the section's `scrollWidth` stays ≤ the viewport. Task 3.
4. **Hash or Back navigation into `#restoration` and `#finished` on the phone.**
   - Expected: the page title is hidden (visually hidden, still readable by screen readers) on `today` and `finished` only, and Back still moves between sections. Task 1 and Task 2.
5. **Desktop ＋ on pages without the sheet** (Rules pages).
   - Expected: the sidebar ＋ opens the quick actions there too, and each action navigates to the character sheet as the phone links already do. Task 1.

---

### Task 1: Stage 4 carry-overs (page title on #finished, desktop ＋)

**Files:**
- Modify: `assets/css/shell.css`. In the rule near line 1036 (`body[data-section="today"] .shell-main .page-title`), add `body[data-section="finished"]` to the same visually-hidden rule.
- Modify: `_includes/shell/sidebar.html`.
  - Add `<button type="button" class="shell-sidebar__quick" data-sheet-open="plus-sheet">`, with `<span aria-hidden="true">＋</span>` and a label span "Quick actions".
  - Place it between the toggle and the nav.
  - In the collapsed rail only the ＋ shows. Its accessible name stays "Quick actions", and the label appears on hover/focus like the rail's links.
- Modify: shell CSS for the button.
  - It's 44px tall and styled like a sidebar link with a gold accent.
  - It's hidden at phone width, where the bottom bar's ＋ exists.
- Test: `tests/e2e/shell.spec.js` (extend) and `tests/shellNav.test.js` (extend if the opener needs no new JS, assert through the existing `data-sheet-open` path)

**Interfaces:**
- Consumes: the existing `data-sheet-open` handler in `shellNav.js`, `#plus-sheet`, and the `QUICK_ACTIONS` map, including Stage 4's `log-purchase`.

- [ ] **Step 1: Write the failing e2e tests**
  - **Phone:** on `#finished`, `.page-title` is not visible but exists in the accessibility tree. On `#quests` it is visible.
  - **Desktop (chrome project):**
    - The sidebar "Quick actions" button opens `#plus-sheet` as a centred dialog.
    - "Log a purchase" opens `#purchase-sheet`.
    - Escape returns focus to the sidebar button.
  - **Desktop, collapsed rail:** the button is still reachable by Tab, and its accessible name is "Quick actions".
  - **Desktop on `/core-mechanics.html`:** the button opens the quick actions, and choosing "Log a purchase" navigates to `character-sheet.html#character`.
- [ ] **Step 2: Run them and see them fail**
  - Run `docker compose run --rm dev npm run test:e2e -- shell.spec.js`.
- [ ] **Step 3: Implement the CSS rule, the sidebar button and its styles**
- [ ] **Step 4: Run the Jest and e2e suites**
  - Expected: green.
- [ ] **Step 5: Commit**
  - `feat(shell): desktop quick actions and title-free All-finished on phones`

### Task 2: Restoration as a sheet section

**Files:**
- Modify: `assets/js/page-renderers/libraryRenderer.js`. Split it into:
  - `initializeRestorationSection({ root, stateAdapter, saveState, onQuestStarted })`
    - `root` is the section element.
    - Every `getElementById` becomes `root.querySelector`, and listeners are delegated on `root`.
    - It re-renders on `STATE_EVENTS.DUSTY_BLUEPRINTS_CHANGED`, `COMPLETED_RESTORATION_PROJECTS_CHANGED`, `COMPLETED_WINGS_CHANGED` and `ACTIVE_ASSIGNMENTS_CHANGED`.
  - Keep `calculateWingProgressPercent` exported and unchanged.
  - Delete `initializeLibraryPage` and the standalone `loadState`/`new StateAdapter` path, since nothing will call it.
  - Starting a project:
    - It adds the quest through the **passed** `stateAdapter` and calls `saveState()`. No second `StateAdapter`.
    - It shows the existing success notification, then calls `onQuestStarted()` instead of `confirm(...)` plus a redirect.
- Create: `_includes/character-sheet/tabs/restoration.html`.
  - The `library.md` markup moved into `<div class="tab-panel" data-tab-panel="restoration">`, with the same structure and ids scoped inside it.
  - Replace "Check your Dusty Blueprints in the status widget (bottom-right corner)" with "Your Dusty Blueprints are shown in the header."
- Modify:
  - `character-sheet.md`: include `restoration.html` after `library.html`.
  - `assets/js/character-sheet.js`: call `initializeRestorationSection` with the sheet's `stateAdapter`, a `saveState` bound to `form`, and `onQuestStarted: () => { switchToTab('quests'); toast.success('Restoration quest added to your active quests'); }`. Use the existing toast API name.
  - Link any Restoration CSS that `library.md`'s layout pulled in (find which stylesheet styles `.library-page`, `.library-map` and `.wing-detail-panel`) from the character sheet.
  - `_data/navigation.yml`: change the Restoration item to `{ section: restoration, label: Restoration, icon: "🔨" }`, in the same position.
  - Links: change every link to `library.html` to `character-sheet.html#restoration`, adding `data-nav-section="restoration"` where the link is on the sheet. That covers:
    - `_includes/character-sheet/tabs/today.html` (Restoration ›)
    - `tabs/inventory.html`
    - `drawers/dungeons.html`
    - `core-mechanics.md` (×2)
  - `library.md`: replace it with a stub.
    - Keep `permalink` and the output path `library.html`.
    - It runs `location.replace('{{ site.baseurl }}/character-sheet.html#restoration')`.
    - Include a `<meta http-equiv="refresh">` fallback and a visible link "Library Restoration has moved into the character sheet."
- Test:
  - `tests/libraryRendererProgress.test.js` stays unchanged.
  - New `tests/restorationSection.test.js`.
  - Extend `tests/e2e/shell.spec.js`, or a new `tests/e2e/restoration.spec.js`.

**Interfaces:**
- Produces: `initializeRestorationSection({ root: HTMLElement, stateAdapter: StateAdapter, saveState: () => void, onQuestStarted?: () => void }) → { destroy(): void }`

- [ ] **Step 1: Write the failing Jest tests** (jsdom with the `restoration.html` fragment, and a real `StateAdapter` with seeded blueprints)
  - The wing map renders, with the progress text `"0/… Projects Complete"`.
  - Clicking a wing opens its detail panel, and the close button hides it.
  - Starting an affordable project adds exactly one active restoration quest to the **passed** adapter, calls `saveState` once, then calls `onQuestStarted` once. `window.confirm` is not called.
  - Raising blueprints through `stateAdapter` re-renders the affordable state without re-initializing.
  - `destroy()` removes the listeners: a second init doesn't double-handle a click.
- [ ] **Step 2: Run them and see them fail**
  - Run `docker compose run --rm dev npx jest restorationSection`.
- [ ] **Step 3: Implement the split, the section markup, the wiring, nav, links and the stub**
- [ ] **Step 4: Write the e2e tests**
  - **Phone:** More → Restoration shows `#restoration` inside the sheet, with the bottom bar still present.
  - Visiting `/library.html` ends on `character-sheet.html#restoration`.
  - Today's "Restoration ›" opens `#restoration`.
  - Starting a project (seed blueprints) switches to `#quests`, where the new quest is in the active list.
  - Back returns to `#restoration`.
  - **Desktop:** the sidebar Restoration item gets `aria-current="page"` on `#restoration`.
- [ ] **Step 5: Run the Jest and e2e suites**
  - Expected: green.
  - Grep the repo for `library.html`. The only hits should be the stub and docs history.
- [ ] **Step 6: Commit**
  - `feat(restoration): Restoration as a character-sheet section`

### Task 3: Phone section fixes

**Files:**
- Modify: `_includes/character-sheet/tabs/quests.html`. Move the `rpg-active-quests-panel` (`#active-assignments-container`) to be the **first** panel in the Quests section, above the Monthly Tracker and the draw decks. This is the coordinator's call for "active quests first". Keep the ids, so the controllers are unaffected.
- Modify: `assets/css/character-sheet.css` (and `card-draw.css` if needed), scoped under the phone media query:
  - `.quest-cards-container`: no horizontal clipping. Cards stack at full width, or keep the scroll row if it's intentional, but every card must fit the viewport with no clipped content.
  - `#temp-buff-select`: `min-width: 0; max-width: 100%`. Its row wraps, and the inline `style="flex: 1;"` moves to CSS.
  - `.rpg-benefit-card`: fits its column (`min-width: 0`, `overflow-wrap: anywhere` on its text).
  - Tables that overflow at 390px (measure every `table` in the sheet's tabs and drawers) become stacked cards on the phone, with the label from a `data-label` attribute on each cell.
    - Add `data-label` in the markup or renderer that builds each table.
    - Desktop rendering is unchanged.
  - Every control with a box under 44px tall at phone width (measured) gets `min-height: 44px`.
- Modify: `assets/js/character-sheet/ui.js`, where the calculation receipt is built (around line 1598).
  - Move its inline `style.cssText` to classes in `character-sheet.css`.
  - Its width is `min(560px, calc(100vw - 32px))`.
  - Its close button is a labelled 44px button.
  - The look stays the same on desktop.
- Test: a new `tests/e2e/phone-sections.spec.js` (phone project), and the existing receipt tests in Jest, updated only if they assert inline styles (note it in the PR).

**Interfaces:** none new.

- [ ] **Step 1: Write the failing e2e test** `phone-sections.spec.js`
  - Seed realistic state:
    - 3 active quests, one with a 60-character unbroken title
    - temporary buffs
    - learned abilities
    - completed quests
    - a Fund ledger entry with a long note
    - restoration progress
  - For each section id in `['today', 'quests', 'inventory', 'library', 'restoration', 'campaigns', 'external-curriculum', 'character', 'abilities', 'environment', 'archived', 'finished']`, at 390×844:
    - Navigate to `#<id>` and assert `document.documentElement.scrollWidth <= 390`.
    - Assert that no visible element inside the active panel has `getBoundingClientRect().right > 390 + 1`, excluding descendants of an element whose computed `overflow-x` is `auto` or `scroll` **and** which is itself within the viewport.
    - Report the offending selectors in the failure message.
  - **Quests:** `#active-assignments-container` comes before `.rpg-quest-card-draw-panel` in document order, and its top is within the first viewport when there's no tidy banner.
  - **Receipt:** complete a quest through the Finished sheet. The receipt's width is ≥ 340px and ≤ 390 − 32px, and its close button is ≥ 44px tall.
- [ ] **Step 2: Run it and see it fail**
  - Run `docker compose run --rm dev npm run test:e2e -- phone-sections.spec.js`.
  - Expected: failures naming `.quest-cards-container`, `#temp-buff-select`, `.rpg-benefit-card`, the receipt, and any others found.
- [ ] **Step 3: Apply the fixes above, one section at a time,** re-running the spec after each.
  - Fix anything else it finds the same way.
  - List every additional fix in the PR body.
- [ ] **Step 4: Check every `DrawerManager` drawer at 390px**
  - Open each `data-drawer` from its button and assert that it fits the viewport and its close button is ≥ 44px.
  - Add these checks to the same spec.
  - Fix with CSS. Note any drawer that can't be fixed without converting it to `Sheet.js`.
- [ ] **Step 5: Run the whole Jest suite and the e2e suite**
  - Expected: green.
  - Then check desktop screenshots of Quests, Abilities, Environment and the receipt against `main`: no visible desktop change apart from Quests' new panel order.
- [ ] **Step 6: Commit**
  - `fix(phone): sections fit the phone; active quests first`

### Task 4: Browser check, review, PR

- [ ] **Step 1: Seed realistic state** in Playwright MCP, as in Task 3.
  - Clear the HTTP cache via CDP (`Network.clearBrowserCache`) before loading.
- [ ] **Step 2: Take the screenshots** (phone 390×844 unless noted), saved to the scratchpad:
  - Quests top (active quests first)
  - Environment temporary buffs
  - Abilities cards
  - a stacked table
  - the receipt
  - Restoration: the map and a wing detail
  - All finished, with no page title
  - desktop 1280×800: the sidebar with Quick actions (expanded and collapsed), the quick actions dialog, and the Restoration section
- [ ] **Step 3: Run the whole-branch reviewer subagent**
  - Paste `git diff origin/main` plus this plan's Global Constraints and Review Focus.
  - Ask it to hunt for:
    - a second `StateAdapter` or a no-op save left in Restoration
    - any link still pointing at `library.html`
    - desktop visual regressions from the phone CSS
  - Fix anything blocking.
- [ ] **Step 4: Push and open the PR** against main with `Refs #180`.
  - List every extra phone fix found by the overflow spec, any drawer left unconverted, and deviations.
  - No co-author trailers and no generated footer.
