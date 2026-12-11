# Layout Overhaul Stage 6: Desktop polish — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the desktop layout match the approved mockups, `desktop-today.html` and `desktop-nav.html`:
- The Today dashboard fits a 1280×800 screen at a glance.
- The sidebar fits without scrolling.
- Content stops stretching on wide screens.
- The Restoration and Loadout boxes show what the mockup shows.
- No section overflows at desktop widths.

**Architecture:** This stage is mostly desktop-only CSS, scoped to `min-width: 769px` (the complement of `PHONE_QUERY`). There are two small renderer additions in `TodayController`: Restoration progress bars and Loadout slot tiles. They are fed by view-model fields that already exist, plus one new field. A desktop overflow check is added in Playwright, mirroring Stage 5's phone check. Phone rendering must not change.

**Tech Stack:** Jekyll, vanilla ES modules, Jest + jsdom, Playwright (chrome and phone projects), Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-09-site-layout-overhaul-design.md`, specifically:
- §1 "Desktop" (the collapsible sidebar)
- §2 "Desktop (two columns, mockup `desktop-today.html`)"
- the "then the desktop sidebar and dashboard polish" PR in "Left to the builder"

The mockups are in `.superpowers/brainstorm/1609-1796858219/content/` (`desktop-today.html`, `desktop-nav.html`). Previous plan: `docs/superpowers/plans/2026-12-10-layout-overhaul-stage-5-sections-restoration.md`.

**What the coordinator saw on main (723f1c2) at 1280×800, compared with the mockup:**
1. The 71px "Keeper's Character Sheet" title, plus about 60px of padding above it, pushes the dashboard down. The mockup has no page title on Today.
2. Today box headers are 78px tall (16px/20px padding, an 18.4px title, a large icon gap), against about 36px in the mockup. The Keeper box starts at y=718, so most of the dashboard is below the fold.
3. Sidebar links are 40px with large group gaps. The nav (679px) overflows and scrolls at 800px tall, cutting off Rules. The mockup fits.
4. At 1920px the main column stretches to about 1600px, so lines and stat rows are very wide.
5. Restoration shows only stats. The mockup and spec show "current project progress in blueprints" as a bar.
6. Loadout shows "0 of 3 slots equipped" and text chips. The mockup shows slot tiles, with dashed empty slots.

## Global Constraints

- **Phone unchanged.** Every rule is scoped to `@media (min-width: 769px)`, or applies only to desktop-only boxes (`.today-box--desktop`). The Stage 5 `phone-sections.spec.js` must stay green with no edits.
- **Targets.** "44px targets on the phone" is the spec's rule. On desktop, controls may be smaller but at least 32px tall, with visible focus rings kept.
- **Page title.**
  - The character sheet's `.page-title` is visually hidden (kept for screen readers) on `today` and `finished` at **all** widths.
  - On the other sheet sections on desktop it stays, but compact: about 1.6rem, with tight margins.
  - Rules pages are unchanged.
  - This is the coordinator's call, following the mockup. List it in the PR.
- **Content width.** On desktop the main content is at most 1240px wide, centred in the space beside the sidebar. This applies to sheet and Rules pages alike.
- **Today grid.**
  - Two columns from 1024px.
  - One column between 769px and 1023px, where the desktop-only boxes still show and stack after the main ones.
- **Data.** No data or schema changes. View-model additions are pure and derived from existing state.
- **One source each (DRY).**
  - Restoration bars reuse the Restoration section's progress-bar styles; they don't get a new bar style.
  - The blueprint numbers come from the existing `buildRestoration` output.
  - Loadout tiles come from the existing `buildLoadout`.
- **No `innerHTML`** with item or project names.
- **Visual style.** Match the Dark Academia look and the mockup's density. Reuse existing tokens and colours.
- **Tests run in Docker:** `docker compose run --rm dev npm test` and `docker compose run --rm dev npm run test:e2e`.
  - Baselines after #206: 127 suites, 2671 passed and 1 skipped for Jest; 52 passed and 42 skipped for e2e.
- **Git:** feature branch only, no Co-Authored-By trailers, no "Generated with Claude Code" footer, and `Refs #180` in the PR.

## Review Focus

1. **1024×768, sidebar expanded** (the narrowest two-column desktop).
   - Expected: Today has two columns and nothing overflows horizontally. Task 2 and Task 3 tests.
2. **Collapsed rail at 1280×800.**
   - Expected: the main column uses the freed width up to the 1240px cap, and the Quick actions button and every nav item are still reachable by Tab, with visible focus. Task 1.
3. **1920×1080.**
   - Expected: the content is capped at 1240px and centred, and the header still spans the full width. Task 1.
4. **Loadout edge cases:**
   - an item name of 40+ characters wraps inside its tile
   - `total` is 0 gives no tiles and the existing empty state
   - more equipped items than `total` (legacy state) shows every item, no negative empty count
   - Task 2.
5. **Restoration with several active projects,** one affordable and one short.
   - Expected: one bar each, with the value `min(blueprints, cost)` / `cost`. The bar carries `role="progressbar"` with `aria-valuenow`, `aria-valuemax` and an `aria-label` naming the project. "ready" or "needs N more" stays as the text. Task 2.

---

### Task 1: Desktop frame (page title, content width, compact sidebar)

**Files:**
- Modify: `assets/css/shell.css`
  - Make the existing `body[data-section="today"|"finished"] .shell-main .page-title` visually-hidden rule apply at all widths. It is currently inside the phone media query, near line 1064.
  - Add a desktop rule: compact `.page-title` on the sheet's other sections, and smaller top padding on `.shell-main > article`.
  - `.shell-main > article`: `max-width: 1240px; margin-inline: auto` on desktop.
  - Sidebar (desktop only):
    - `.nav-link` gets `min-height: 34px` and less vertical padding.
    - Group labels get tighter margins.
    - The Quick actions button and the « toggle are about 36px.
    - At 1280×800 the expanded nav fits with no scrollbar. Keep the themed scrollbar for shorter screens.
- Test: `tests/e2e/shell.spec.js` (extend), and `tests/tabs.test.js` only if a class or attribute hook changes (it shouldn't)

- [ ] **Step 1: Write the failing e2e tests** (chrome project)
  - **1280×800, `#today`:** `.page-title` has a near-zero bounding box but is in the accessibility tree, and `#today-reading` top is < 140px.
  - **1280×800, `#quests`:** `.page-title` is visible with a height ≤ 48px.
  - **1280×800:** `#shell-sidebar-nav` has `scrollHeight <= clientHeight + 1`, and the "Rewards" link is visible inside the viewport.
  - **1920×1080:** `.shell-main > article` has width ≤ 1240, and its centre is within 2px of the main column's centre. `.site-header` spans the viewport width.
  - **Collapsed rail at 1280×800:** Tab from the toggle reaches Quick actions and then Today, each with a visible focus outline (computed `outline-style` is not `none`, or a box-shadow ring is present).
  - **Rules page `/core-mechanics.html` at 1280×800:** the title stays visible (regression guard).
- [ ] **Step 2: Run them and see them fail**
  - Run `docker compose run --rm dev npm run test:e2e -- shell.spec.js`.
- [ ] **Step 3: Implement the CSS**
- [ ] **Step 4: Run the Jest suite and the whole e2e suite**
  - Expected: green, with `phone-sections.spec.js` unedited.
- [ ] **Step 5: Commit**
  - `style(shell): compact desktop frame, content width and sidebar`

### Task 2: Today dashboard density, Restoration bars, Loadout tiles

**Files:**
- Modify: `assets/css/today.css`
  - Desktop:
    - `.today-box` header padding about 10px 16px.
    - The title is about 1.05rem with a smaller icon gap.
    - Body padding about 12px 16px.
    - The grid gap is 16px.
  - The grid: two columns at `min-width: 1024px`, and one column between 769px and 1023px.
  - New `.today-slots` / `.today-slot` / `.today-slot--empty` tiles, styled like the mockup: a square-ish card, a small centred label, and a dashed border when empty.
- Modify: `assets/js/viewModels/todayViewModel.js`
  - In `buildRestoration`, each project gains `onHand: Math.min(blueprints, cost)`.
  - `buildLoadout` gains `emptySlots: Math.max(0, total - used)`.
- Modify: `assets/js/controllers/TodayController.js`
  - `renderRestoration`: under each project row, render a bar.
    - Reuse the Restoration section's bar markup and classes. Find them in `_includes/character-sheet/tabs/restoration.html` and the `.progress-bar-container` / `.progress-bar` CSS.
    - The width is `onHand / cost` (0 when `cost` is 0).
    - It carries `role="progressbar"`, `aria-valuemin="0"`, `aria-valuenow`, `aria-valuemax` and `aria-label` "<project name> blueprints".
  - `renderLoadout`: replace the chip list with `ul.today-slots`. Render one `li.today-slot` per equipped item (name via `textContent`, `title` = type), then `emptySlots` × `li.today-slot.today-slot--empty`. Each empty tile has the visible text "empty" and is hidden from screen readers (`aria-hidden="true"`).
  - Keep the "N of M slots equipped" line as the box's text summary, smaller.
- Test: `tests/todayViewModel.test.js` (extend), `tests/TodayController.test.js` (extend), and `tests/e2e/today.spec.js` (extend)

**Interfaces:**
- Produces:
  - `vm.restoration.projects[i].onHand: number`
  - `vm.loadout.emptySlots: number`
  - These add fields only; existing fields are unchanged.

- [ ] **Step 1: Write the failing Jest tests**
  - **View model:**
    - Blueprints 40 with project costs 60 and 30 gives `onHand` 40 and 30.
    - Loadout with used 2 and total 4 gives `emptySlots 2`.
    - Used 5 and total 3 gives `emptySlots 0`.
    - Total 0 gives `emptySlots 0`.
  - **Controller:**
    - Two active projects render two `[role=progressbar]` with `aria-valuenow` `"40"` and `"30"` and `aria-valuemax` `"60"` and `"30"`.
    - Loadout with 2 items and 2 empty renders 4 `.today-slot`, 2 of them `.today-slot--empty` with `aria-hidden="true"`.
    - An item name `'<img src=x>'` renders as text.
    - The empty loadout still shows "Nothing equipped. Open inventory ›".
- [ ] **Step 2: Run them and see them fail**
  - Run `docker compose run --rm dev npx jest todayViewModel TodayController`.
- [ ] **Step 3: Implement the view-model fields, the renderers and the CSS**
- [ ] **Step 4: Write the e2e tests** (chrome project)
  - Seed realistic state the way `phone-sections.spec.js` does: 3 active quests, 2 active atmospheric buffs, 3 completed quests, 2 equipped items in 3 or 4 slots, an active restoration project, and a school, background and sanctum chosen.
  - **At 1280×800 on `#today`:**
    - The tops of all six boxes are < 800.
    - `#today-reading`, `#today-restoration` and `#today-atmosphere` are fully inside the viewport.
  - **At 1024×768:** two columns (the `#today-atmosphere` left edge > the `#today-reading` right edge) and `scrollWidth <= 1024`.
  - **At 900×800:** one column, with no horizontal overflow.
  - **Phone 390×844:** Today's box order and visibility are unchanged. The desktop-only boxes are still hidden.
- [ ] **Step 5: Run the Jest suite and the whole e2e suite**
  - Expected: green.
- [ ] **Step 6: Commit**
  - `feat(today): compact desktop dashboard with restoration bars and loadout slots`

### Task 3: Desktop overflow sweep

**Files:**
- Create: `tests/e2e/desktop-sections.spec.js` (chrome project).
  - Reuse Stage 5's overflow-finding helper. Move it to `tests/e2e/helpers/overflow.js` and import it in both specs. Moving the helper is the only allowed edit to `phone-sections.spec.js`.
- Modify: CSS for anything the sweep finds, desktop-scoped.

- [ ] **Step 1: Write the failing spec**
  - Same seed as Task 2.
  - For each section id in Stage 5's `SECTIONS` list, plus `/index.html`, `/core-mechanics.html` and `/rewards.html`, at 1024×768 and at 1280×800, with the sidebar both expanded and collapsed:
    - `document.documentElement.scrollWidth <= viewport width`.
    - The helper finds no visible element in the main column crossing the column's right edge (scroll containers excepted, as in Stage 5).
  - At 1280×800, open each `DrawerManager` drawer and the Finished, tag, purchase and quick-actions sheets. Each fits the viewport, and its close control is visible.
- [ ] **Step 2: Run it and see what it finds**
  - Run `docker compose run --rm dev npm run test:e2e -- desktop-sections.spec.js`.
  - If it passes immediately, keep it as the regression guard and say so in the PR.
- [ ] **Step 3: Fix each finding with desktop-scoped CSS,** re-running after each.
  - List every fix in the PR body.
- [ ] **Step 4: Run the whole Jest suite and the e2e suite**
  - Expected: green.
- [ ] **Step 5: Commit**
  - `fix(desktop): sections fit at 1024 and 1280`

### Task 4: Browser check, review, PR

- [ ] **Step 1: Seed realistic state** in Playwright MCP, as in Task 2.
  - Clear the HTTP cache via CDP (`Network.clearBrowserCache`) before loading.
  - If the Playwright MCP browser is locked by another session, use the chrome-devtools MCP with an isolated context.
- [ ] **Step 2: Take the screenshots** (desktop unless noted), saved to the scratchpad:
  - Today at 1280×800, expanded and collapsed sidebar
  - Today at 1024×768
  - Today at 1920×1080
  - Quests at 1280×800 (compact title)
  - a Rules page at 1280×800
  - the Today box at 390×844, to show the phone is unchanged
  - Put the 1280×800 Today shot side by side with the `desktop-today.html` mockup, and note any remaining Dark Academia drift in the PR.
- [ ] **Step 3: Run the whole-branch reviewer subagent**
  - Paste `git diff origin/main` plus this plan's Global Constraints and Review Focus.
  - Ask it to hunt for:
    - any rule that leaks to phone widths
    - a second bar or slot style where one existed
    - focus visibility in the compact sidebar
  - Fix anything blocking.
- [ ] **Step 4: Push and open the PR** against main with `Refs #180`.
  - List the coordinator's page-title call, every overflow fix, and deviations.
  - No co-author trailers and no generated footer.
