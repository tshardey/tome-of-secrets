# Layout Overhaul, Stage 1: Site Shell and Navigation (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the hero + site sidebar + Cloud Save panel + character-sheet tab strip + floating status widget with one site shell: a slim header (stats + ☁ pill), a collapsible grouped sidebar on desktop, and a bottom tab bar with ＋ and More sheets on the phone.

**Architecture:** The navigation is defined once in `_data/navigation.yml` and rendered by Liquid into the sidebar, the phone More sheet and the bottom bar. Sheet-section items are links to `character-sheet.html#<section>`; on the sheet page, `tabs.js` intercepts them and switches panels in place (hash routing). On other pages they navigate normally. One `Sheet` component (bottom sheet on the phone, centred dialog on desktop) backs More, ＋ and Cloud Save. Header stats reuse the status widget's data code, moved into `HeaderStatus.js`.

**Tech Stack:** Jekyll (Liquid, `_data`), vanilla ES modules, CSS, Jest + jsdom, Playwright (`tests/e2e`).

**Spec:** `docs/superpowers/specs/2026-12-09-site-layout-overhaul-design.md` (§1 Navigation, Shared building blocks, Constraints)

## Roadmap (one plan per stage; each later plan is written once the previous stage lands)

| Stage | Delivers | Spec |
|---|---|---|
| **1 (this plan)** | Shell: header + ☁ pill, grouped collapsible sidebar, bottom bar, More/＋/Cloud sheets, hash routing, `Sheet` component | §1, building blocks |
| 2 | Today page (phone + desktop), `Stepper`, atmosphere steppers (also in Environment), sheet opens on Today, Today replaces Character in the bar | §2, §5 (atmosphere) |
| 3 | Finished sheet: tag chips + tag sheet (shared with Library), player's-choice bonus chips, reward preview via the shared completion path, save-on-Complete | §3 |
| 4 | All-finished list; Log a purchase in ＋ | §4, §1 ＋ sheet |
| 5 | Section-by-section phone fixes (quest clipping, overflowing selects/cards, receipt width, active quests above draw decks); Restoration as a section | §5, §6 |

## Global Constraints

- **One layout breakpoint: `max-width: 768px` = phone** (matches the 17 existing rules). Expose it as `PHONE_QUERY = '(max-width: 768px)'` in JS. Don't add another breakpoint.
- **Phone tap targets ≥ 44px** (bar items, sheet actions, header pill, nav links). AA contrast, visible focus ring, `prefers-reduced-motion` respected, icon-only buttons labelled, `aria-current="page"` on the active nav item.
- **Dark Academia:** reuse the palette (`#2a231d` background, `#d4c8b0` text, `#b89f62` gold, `#54483b` borders, `#3e352f` raised) and the Lora / Source Serif Pro fonts.
- **No state/schema changes.** Existing storage keys only (`activeCharacterTab`, `STORAGE_KEYS.COLLAPSED_PANELS`).
- **Nav order** (spec §1): Today · **Play:** Quests, Inventory, Library, Restoration, Campaigns, Curriculum · **Keeper:** Character, Abilities, Environment, Archive · **Rules:** Introduction, Core Mechanics, Rewards. Today is added in Stage 2. Restoration links to `library.html` until Stage 5.
- **Bottom bar for Stage 1:** Character · Quests · ＋ · Library · More (Stage 2 swaps Character → Today).
- **Feature branch** `feat/layout-stage-1-shell`; no commits to main; **no Co-Authored-By trailer; no "Generated with Claude Code" PR footer** (maintainer rules).
- Tests: `docker compose run --rm dev npm test` and `docker compose run --rm dev npm run test:e2e`.

## Review Focus

1. **Unknown or stale hash** (`character-sheet.html#nonsense`, or a removed section): expect a fallback to the last-active tab, then the first panel. Never a blank sheet. *Test: Task 2.*
2. **Last content hidden under the fixed bottom bar** (incl. the iOS safe area): expect the end of every section to scroll fully into view above the bar. *Test: Task 5 (e2e: the last element of the Archive panel is in the viewport after scrolling to the bottom).*
3. **Drawers vs. the shell:** a quest-edit drawer opened on the phone must sit above the bottom bar and header, with Cancel clickable. This is the recon bug where the status widget ate the click. *Test: Task 5 (e2e).*
4. **Pages without a character sheet** (Introduction, rules pages, Restoration): the nav links navigate, the header stats render from storage even with no saved character, and there are no console errors. *Test: Task 3 (jsdom, empty storage) and Task 5 (e2e smoke on `core-mechanics.html`).*
5. **Keyboard and screen reader on the collapsed sidebar and sheets:** collapsed icon links keep accessible names, Escape closes a sheet, and focus returns to the control that opened it. *Test: Task 1 (focus return/Escape), Task 4 (collapsed links keep `aria-label`).*

---

### Task 1: `Sheet` component

**Files:**
- Create: `assets/js/ui/Sheet.js`
- Create: `assets/css/shell.css` (the sheet section; Tasks 4–5 add to it)
- Modify: `_layouts/default.html` (add `<link>` for `shell.css`)
- Test: `tests/sheet.test.js`

**Interfaces:**
- Produces:
  - `class Sheet` with `constructor(rootEl: HTMLElement, { dismissOnBackdrop = true, onClose = null } = {})`, `open(triggerEl?: HTMLElement): void`, `close(): void`, `get isOpen(): boolean`.
  - Markup contract: `rootEl` has `class="sheet"`, `role="dialog"`, `aria-modal="true"`, an `aria-labelledby`, and contains `.sheet__backdrop`, `.sheet__panel`, and optionally `[data-sheet-close]` buttons.
  - `Sheet.fromId(id: string, options?) → Sheet|null`.
  - Module-level scroll lock: `lockScroll()` / `unlockScroll()` (exported for DrawerManager later), counter-based.

- [ ] **Step 1: Write failing tests** in `tests/sheet.test.js` (jsdom). Fixture: a trigger button plus `<div id="s" class="sheet" role="dialog" aria-modal="true" aria-labelledby="s-t" hidden><div class="sheet__backdrop"></div><div class="sheet__panel"><h2 id="s-t">T</h2><button id="a">A</button><button id="b" data-sheet-close>Close</button></div></div>`.
  - `opens and closes`: `open()` removes `hidden` and `isOpen === true`; `close()` sets `hidden` and `isOpen === false`.
  - `moves focus in and returns it`: `open(trigger)` focuses `#a` (the first focusable); `close()` focuses `trigger`.
  - `Escape closes`: keydown `Escape` on document closes; `onClose` called once.
  - `traps Tab`: with focus on `#b`, Tab moves to `#a`; Shift+Tab on `#a` moves to `#b`.
  - `backdrop click closes unless dismissOnBackdrop is false`: two sheets, one with the option `false` stays open after a `.sheet__backdrop` click.
  - `[data-sheet-close] closes`.
  - `nested scroll lock`: open sheet A and sheet B → `document.body.style.overflow === 'hidden'`; close B → still `'hidden'`; close A → `''`.
- [ ] **Step 2: Run** `docker compose run --rm dev npx jest sheet.test.js`. Expected: FAIL, "Cannot find module '../assets/js/ui/Sheet.js'".
- [ ] **Step 3: Implement `Sheet`** in `assets/js/ui/Sheet.js`. Escape and Tab listeners attach on open and detach on close. Only the topmost open sheet handles Escape (keep a module-level stack). `close()` calls `onClose` after restoring focus.
- [ ] **Step 4: Add the sheet CSS** to `assets/css/shell.css`:
  - fixed full-screen root at `z-index: 1100` (above drawers at 1000/1001, below toasts at 10000)
  - the panel is a bottom sheet (`border-radius: 16px 16px 0 0; max-height: 85dvh; padding-bottom: env(safe-area-inset-bottom)`) under `@media (max-width: 768px)`, otherwise a centred dialog (`max-width: 480px`)
  - a slide/fade transition, disabled under `prefers-reduced-motion`
  - link the file in `_layouts/default.html`
- [ ] **Step 5: Run** the test file. Expected: PASS.
- [ ] **Step 6: Commit** `feat(ui): shared Sheet component (bottom sheet / dialog)`.

---

### Task 2: Hash routing and multi-control active state in `tabs.js`

**Files:**
- Modify: `assets/js/tabs.js`
- Test: `tests/tabs.test.js` (extend; keep the existing tests passing)

**Interfaces:**
- Consumes: nothing new.
- Produces:
  - `switchToTab(tabId: string, { updateHash = true } = {}): boolean` returns `true` when the panel exists. It marks **every** control for that tab active, meaning both `[data-tab-target="id"]` and `a[data-nav-section="id"]`, sets `aria-current="page"` on them and removes it from the others. It writes `localStorage.activeCharacterTab`, uses `history.replaceState` to set `#id` when `updateHash`, and dispatches `tos:tabChanged` as today.
  - `initializeTabs()` picks the initial tab in this order: `location.hash` (when a matching panel exists), then `localStorage.activeCharacterTab` (if its panel exists), then the first panel. On the sheet page (panels present) it intercepts clicks on `a[data-nav-section]` with a matching panel: `preventDefault()`, then `switchToTab`. It listens for `hashchange` and switches. With no panels it does nothing, so links navigate.
  - Unchanged exports: `getActiveTab()`.

- [ ] **Step 1: Write failing tests** (add to `tests/tabs.test.js`):
  - `initial tab comes from the hash`: `history.replaceState(null,'','#tab2')`, panels tab1/tab2 → tab2 active.
  - `unknown hash falls back to the stored tab, then the first panel`: hash `#nope`, `activeCharacterTab='tab2'` → tab2; with nothing stored → tab1. *(Review Focus 1)*
  - `a stored tab whose panel no longer exists falls back to the first panel`.
  - `all controls for a tab become active`: a sidebar `<a data-nav-section="tab2" href="x.html#tab2">` plus a bar `<a data-nav-section="tab2">` plus a legacy `<button data-tab-target="tab2">`: all three get `.active` and `aria-current="page"`; the tab1 controls lose both.
  - `clicking a nav link switches in place`: the click event's `defaultPrevented === true`, tab2 is active, and `location.hash === '#tab2'`.
  - `nav links are left alone on pages without panels`: no `[data-tab-panel]` → after `initializeTabs()`, a click isn't prevented.
  - `hashchange switches the panel`.
  - `switchToTab returns false for an unknown id` (existing graceful-unknown test stays).
- [ ] **Step 2: Run** `docker compose run --rm dev npx jest tabs.test.js`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the interface above in `assets/js/tabs.js`. Keep the `tos:tabChanged` dispatch (DrawerManager depends on it, #169). Replace the smooth `scrollIntoView` with `window.scrollTo({ top: 0 })` (`behavior: 'auto'` under reduced motion).
- [ ] **Step 4: Run** `tabs.test.js` plus `DrawerManager.test.js`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(nav): hash routing and shared active state for nav controls`.

---

### Task 3: Header status (replaces the floating widget) and the Cloud Save pill

**Files:**
- Create: `assets/js/components/HeaderStatus.js` (moves `calculateXPNeeded` and `getCharacterData` from `StatusWidget.js`; don't duplicate them)
- Delete: `assets/js/components/StatusWidget.js`, `assets/css/status-widget.css` (and its `<link>`)
- Modify: `assets/js/auth/cloudAuth.js` (status writes go through one function)
- Modify: `assets/js/main.js` (`initializeHeaderStatus` replaces `initializeStatusWidget`)
- Test: `tests/headerStatus.test.js` (replaces `tests/statusWidget.test.js`; port its data cases), `tests/cloudAuth.test.js` (create, or add to an existing auth test file if one exists), `tests/forwardCompat.test.js:309` (rename the expected initializer)

**Interfaces:**
- Consumes: header markup from Task 4: `#header-status` containing `[data-stat="level"]`, `[data-stat="xp"]`, `[data-stat="fund"]`, `[data-stat="blueprints"]`, `[data-stat="smp"]`, and the pill `#cloud-pill` with a child `.cloud-pill__label`. The tests build these as fixtures, so this task doesn't wait on Task 4.
- Produces:
  - `initializeHeaderStatus(): Promise<void>` renders into `#header-status` and re-renders on `tos:localStateChanged` and on `storage` events for the same three keys the widget watched. There's **no** 5-second polling interval.
  - `getCharacterData()` and `calculateXPNeeded(level)` are exported (Stage 2's Today uses them).
  - In `cloudAuth.js`: `setCloudStatus(text: string, state: 'disabled'|'signed-out'|'signed-in'|'syncing'|'error')` writes `#auth-status` (unchanged text) **and** `#cloud-pill` (`data-state`, plus a short label: `Off` / `Sign in` / `Synced` / `Syncing…` / `Sync error`, and `aria-label="Cloud save: <text>"`). Every existing `setText('auth-status', …)` call goes through it. Set `syncing` around manual and auto syncs and `error` on a failed sync. The element IDs inside the auth panel (`auth-email`, `auth-sign-in`, `auth-sync-now`, `auth-sign-out`, `auth-hint`, `auth-last-sync`) are **unchanged**, so the rest of `cloudAuth.js` keeps working.

- [ ] **Step 1: Write failing tests:**
  - `headerStatus.test.js`, `renders stats`:
    - form `{level: 6, 'xp-current': 340}` with an xpLevels mock where `'6': 500` → xp shows `340/500`, level `6`
    - fund 18500 cents → `$185.00` (via `formatCents`)
    - blueprints `100`
    - a negative fund adds `currency-negative`
  - `renders with empty storage` → level `1`, xp `0/100`, fund `$0.00`. No throw. *(Review Focus 4)*
  - `updates on tos:localStateChanged`.
  - `cloudAuth` `disabled config sets the pill`: with no Supabase meta tags, `initializeCloudAuth()` → `#cloud-pill[data-state="disabled"]`, label `Off`, and `#auth-status` reads `Cloud save disabled`.
  - `forwardCompat.test.js:309`: expect `'initializeHeaderStatus()'` instead of `'initializeStatusWidget()'`.
- [ ] **Step 2: Run** `docker compose run --rm dev npx jest headerStatus cloudAuth forwardCompat`. Expected: FAIL.
- [ ] **Step 3: Implement** `HeaderStatus.js` and `setCloudStatus`, then update `main.js`. Delete `StatusWidget.js`, `status-widget.css`, its `<link>` and `tests/statusWidget.test.js`.
- [ ] **Step 4: Run** the same tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(shell): header status and Cloud Save pill replace the floating widget`.

---

### Task 4: Shell markup, sidebar collapse, and the More / ＋ / Cloud sheets

**Files:**
- Create: `_data/navigation.yml`
- Create: `_includes/shell/header.html`, `_includes/shell/nav-groups.html` (the grouped list, used by both the sidebar and the More sheet), `_includes/shell/sidebar.html`, `_includes/shell/bottom-bar.html`, `_includes/shell/sheets.html` (More, ＋, Cloud)
- Create: `assets/js/ui/shellNav.js`
- Modify: `_layouts/default.html` (new shell; the hero renders **only** when `page.url == "/"`; other pages show `<h1 class="page-title">{{ page.title }}</h1>` in `main`; the old `<aside class="sidebar">` and the `auth-panel` markup are removed; the auth panel's inner markup moves into the Cloud sheet with the same IDs)
- Modify: `_includes/character-sheet/tabs/tab-nav.html` → rename to `_includes/character-sheet/tabs/tidy-banner.html` with only the tidy banner. Remove the `<nav class="tab-nav">` strip and update the include in `character-sheet.md`.
- Modify: `assets/css/shell.css`, `assets/css/style.scss` (remove the `.sidebar` and `.main-content` flex rules superseded by the shell; body padding `0` on the phone), `assets/css/tabs.css` (remove the `.tab-nav` strip styles)
- Modify: `assets/js/main.js` (call `initializeShellNav()` before `initializeTabs()`)
- Test: `tests/shellNav.test.js`

**`_data/navigation.yml`** (exact content; Stage 2 adds `today`):

```yaml
groups:
  - id: play
    label: Play
    items:
      - { section: quests, label: Quests, icon: "📜" }
      - { section: inventory, label: Inventory, icon: "🎒" }
      - { section: library, label: Library, icon: "📚" }
      - { url: /library.html, label: Restoration, icon: "🔨" }
      - { section: campaigns, label: Campaigns, icon: "🗺️" }
      - { section: external-curriculum, label: Curriculum, icon: "🎓" }
  - id: keeper
    label: Keeper
    items:
      - { section: character, label: Character, icon: "🧙" }
      - { section: abilities, label: Abilities, icon: "⚡" }
      - { section: environment, label: Environment, icon: "🕯️" }
      - { section: archived, label: Archive, icon: "📦" }
  - id: rules
    label: Rules
    items:
      - { url: /, label: Introduction, icon: "📖" }
      - { url: /core-mechanics.html, label: Core Mechanics, icon: "📖" }
      - { url: /rewards.html, label: Rewards, icon: "📖" }
bottom_bar: [character, quests, plus, library, more]
```

**Rendering rules (Liquid):**
- A `section` item renders `<a class="nav-link" href="{{ site.baseurl }}/character-sheet.html#{{ section }}" data-nav-section="{{ section }}" aria-label="{{ label }}"><span class="nav-link__icon" aria-hidden="true">{{ icon }}</span><span class="nav-link__label">{{ label }}</span></a>`.
- A `url` item renders the same without `data-nav-section`, with `aria-current="page"` when `page.url == url`. Bottom-bar slots resolve `character`/`quests`/`library` from the groups. `plus` renders `<button class="bottom-bar__plus" aria-label="Quick actions" data-sheet-open="plus-sheet">`; `more` renders `<button data-sheet-open="more-sheet" aria-label="More">`.

**Interfaces:**
- Consumes: `Sheet` (Task 1), `switchToTab` (Task 2), `#cloud-pill` (Task 3).
- Produces:
  - `initializeShellNav(): void`:
    - wires every `[data-sheet-open="<id>"]` to `Sheet.fromId(id).open(button)`
    - closes the More sheet when a nav link inside it is activated
    - wires the sidebar toggle `#sidebar-toggle`: toggles `body.sidebar-collapsed`, `aria-expanded`, and persists `{ 'shell-sidebar': true }` in `STORAGE_KEYS.COLLAPSED_PANELS` (merged, like `collapsiblePanels.js` does), restored on init
    - wires the ＋ sheet actions `[data-quick-action="draw-quest"]` → `switchToTab('quests')` then scroll `.rpg-quest-card-draw-panel` into view; and `[data-quick-action="add-book"]` → `switchToTab('library')`, then expand `.rpg-library-add-panel` if it's collapsed (click its `.panel-toggle-btn`, so `collapsiblePanels.js` records it) and scroll it into view. Both close the ＋ sheet.
    - On pages without panels, the quick actions are links to `character-sheet.html#quests` and `#library`, not buttons.
  - The header contains `#header-status` and `#cloud-pill` (`<button id="cloud-pill" class="cloud-pill" data-sheet-open="cloud-sheet" data-state="signed-out"><span class="cloud-pill__label">Sign in</span></button>`).

- [ ] **Step 1: Write failing tests** in `tests/shellNav.test.js`, with fixtures mirroring the rendered markup:
  - `the sidebar collapse persists`: click `#sidebar-toggle` → `body.sidebar-collapsed`, `aria-expanded="false"`, and the stored panels include `shell-sidebar: true`. Re-init with that storage → it starts collapsed. Toggle back → the key is removed.
  - `collapsed links keep accessible names`: every `.nav-link` has a non-empty `aria-label`. *(Review Focus 5)*
  - `data-sheet-open opens its sheet and focus returns on close`.
  - `a nav link in the More sheet closes the sheet and switches the tab`.
  - `the draw-quest quick action switches to quests and closes the ＋ sheet`.
  - `merging into COLLAPSED_PANELS keeps other panels' entries` (e.g. existing `library-add-panel-body: true` survives).
- [ ] **Step 2: Run** `docker compose run --rm dev npx jest shellNav.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** `shellNav.js`, the includes, `_data/navigation.yml` and the layout changes.
- [ ] **Step 4: Style the shell** in `shell.css`:
  - **Desktop:** the header is sticky at the top (`--shell-header-h: 52px`). The sidebar is `220px` and `position: sticky` under the header, with the group labels as small caps. Collapsed, it's `56px`, icons only, and the labels are visually hidden, not removed. The bottom bar is `display: none`.
  - **Phone (`max-width: 768px`):** the sidebar is hidden and the header is compact (title + fund + pill; level/XP/SMP hidden). The bottom bar is fixed: `height: 62px` plus `env(safe-area-inset-bottom)`, five `flex: 1` slots of at least 44px, and the ＋ is a raised 52px gold circle (`margin-top: -22px`). `main` gets `padding-bottom: calc(62px + env(safe-area-inset-bottom) + 16px)`.
  - **Layering:** the drawers' existing `z-index` of 1000/1001 must sit above the bar (`z-index: 900`) and the header (`z-index: 950`).
- [ ] **Step 5: Run** the full Jest suite: `docker compose run --rm dev npm test`. Expected: PASS. Fix fixtures in suites that referenced the removed `tab-nav` strip or widget, if any fail.
- [ ] **Step 6: Commit** `feat(shell): grouped collapsible sidebar, bottom bar, More/＋/Cloud sheets`.

---

### Task 5: End-to-end checks at phone and desktop widths

**Files:**
- Modify: `tests/playwright.config.js` (add a `phone` project: `viewport: { width: 390, height: 844 }`, `isMobile: true`, `hasTouch: true`, same `channel` and `launchOptions` as `chrome`)
- Create: `tests/e2e/shell.spec.js`
- Modify: `tests/e2e/smoke.spec.js` (the character sheet no longer has `.hero-title`; assert `.page-title` or the header instead. The home page keeps its hero)

**Interfaces:** Consumes everything above. Produces nothing new.

- [ ] **Step 1: Write the e2e tests** in `tests/e2e/shell.spec.js`. Use `test.skip(testInfo.project.name !== 'phone')` / `!== 'chrome'` to scope by width.
  - **phone** `bottom bar and no sideways scroll`: on `character-sheet.html` the bottom bar is visible with 5 buttons/links, each with a box ≥ 44px tall; the sidebar is hidden; `document.documentElement.scrollWidth <= clientWidth`.
  - **phone** `More sheet lists every group`: tap More → a dialog with the headings Play / Keeper / Rules. Tap Archive → the sheet closes, `[data-tab-panel="archived"]` is visible, and the URL ends in `#archived`.
  - **phone** `last content clears the bar`: on Archive, scroll to the bottom; the panel's last child's bounding box bottom ≤ the bottom bar's top. *(Review Focus 2)*
  - **phone** `drawer above the shell`: on Quests, add or draw a quest if none exists (use the deck draw button), open its Edit drawer, and click its Cancel button **without force**. The drawer closes. *(Review Focus 3)*
  - **phone** `＋ sheet: Draw a quest`: tap ＋ → tap "Draw a quest" → the quests panel is visible.
  - **chrome** `sidebar groups and collapse persists`: the sidebar shows the Play/Keeper/Rules group labels. Click `#sidebar-toggle` and reload → `body.sidebar-collapsed` is still set. The bottom bar is hidden.
  - **chrome** `cloud pill opens the sign-in sheet`: click `#cloud-pill` → `#auth-email` is visible.
  - **chrome** `rules page shares the shell`: `core-mechanics.html` has the sidebar; click Quests → lands on `character-sheet.html#quests` with the quests panel visible. There are no console errors on either page. *(Review Focus 4)*
  - **both** `unknown hash falls back`: `character-sheet.html#nonsense` → exactly one visible `[data-tab-panel]`. *(Review Focus 1)*
- [ ] **Step 2: Run** `docker compose run --rm dev npm run test:e2e`. Expected: PASS for both projects (`chrome`, `phone`), including the updated smoke tests.
- [ ] **Step 3: Visual check:** use Playwright MCP to screenshot `character-sheet.html` at 390×844 and at 1280×800 (expanded and collapsed sidebar), plus `index.html` and `core-mechanics.html`, into the session scratchpad. Clear the module cache via CDP `Network.clearBrowserCache` first. Compare them against the spec mockups (`desktop-nav.html` option A, `today-v2.html` bar). Note any Dark Academia drift in the PR.
- [ ] **Step 4: Required review (AGENTS.md):** run a separate reviewer subagent with the full `git diff main` pasted in, then fix anything blocking.
- [ ] **Step 5: Commit, push and open a PR** `feat(shell): site shell and navigation (layout overhaul stage 1)` against main, with `Refs #180` and the screenshots described. Leave it unmerged.
