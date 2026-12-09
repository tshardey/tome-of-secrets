# Site layout overhaul: phone first, then desktop

**Status:** design, awaiting maintainer approval
**Date:** 2026-12-09
**Related:** #180 (character sheet UX and tab flow), #197 (curriculum collapse bug, separate), #198 (guided month turnover, separate)
**Mockups:** `.superpowers/brainstorm/1609-1796858219/content/` (`today-v2.html`, `finish-flow.html`, `desktop-nav.html`, `desktop-today.html`). These are local, git-ignored wireframes. Their sample tags, rewards, item and school names are placeholders, not game data.

## Why

Tome of Secrets is used in two very different ways, and the site currently serves neither well:

- **On the phone, while reading,** the maintainer does a few quick jobs:
  - log a finished book or complete a quest
  - check and fix the book's tags before completing
  - add a day to an atmospheric bonus ("read in a cozy chair today")
  - log a purchase at a bookstore and check the Fund balance
  - pick a recently completed quest to journal about (journaling happens outside the app)

  Today every one of those is buried. A Playwright pass at 390×844 (screenshots in the session scratchpad, measurements below) found:
  - tab content starts about 2 screens down, under the hero, the site nav, the Cloud Save panel and a vertical stack of 9 tabs (396px, 47% of the viewport)
  - active quests sit about **8 screens** down on the Quests tab, below the draw decks
  - quest cards are clipped inside a nested scroll box (a 326px card in a 229px box)
  - the atmospheric table is squeezed into 5 columns of about 51px, with mid-word breaks
  - day counts are typed into a 60×36 input
  - checkboxes are 13px; many buttons are 27–36px
  - the fixed Lv/$ status widget (z-index 9999) covers drawer Cancel buttons

- **At the desktop,** the maintainer plans:
  - mostly in **Quests**, then **Inventory** (loadout per month)
  - adds non-household books to the Library
  - sets up External Curriculum

  The flow feels off. There is a site sidebar (Introduction, Core Mechanics, Restoration, Rewards, Character Sheet, plus a large Cloud Save panel that bleeds) *and* a tab strip inside the character sheet. **Restoration** is a separate page in the sidebar, so it gets forgotten.

The maintainer's other app, `tos-personal-library`, already got this right on mobile (its design: `tos-personal-library/docs/superpowers/specs/2026-11-15-ui-overhaul-design.md`). Its principle applies here too: **the phone is for quick jobs, desktop is for planning, and nothing gets harder to reach.**

## Goals

1. **Phone first.** The quick jobs above are reachable in one or two taps from a phone-shaped layout with a bottom tab bar.
2. **One navigation model** for the whole site: a bottom bar on the phone, one collapsible sidebar on desktop. No more sidebar-plus-tabs.
3. **A "Today" landing page** on both phone and desktop, holding what you check at a glance and do daily.
4. **Finishing a book from the phone** includes checking and editing its tags and **previewing the rewards** before confirming.
5. **Touch-friendly controls everywhere:** 44px minimum tap targets on the phone, −/+ steppers instead of typed numbers, chip-style tag editing, no horizontal clipping.
6. **Restoration becomes a first-class section**, and the menu order follows how the game is played.
7. Desktop gets the same treatment second, in the same project.

## Non-goals (separate projects, explicitly not in this one)

- **Campaigns using tos-personal-library's series data:** its own design conversation; it changes what ToS reads from the shared Supabase `library` schema. This project only moves Campaigns into the new navigation.
- **External Curriculum rework** (more flexible quests, tracking readathon resources): its own design. The collapse bug is filed separately as #197.
- **Guided end-of-month / start-of-month flow:** #198. Today should leave room for a month-end prompt later but doesn't build it.
- **A "journaled" flag on completed quests.** The maintainer journals outside the app. This may come back later if journaling rewards return, so don't design anything that prevents adding it.
- New game mechanics or reward changes.

## Anti-goals (would count as failure even if it "works")

- **Losing a feature, or making one harder to reach** on either phone or desktop.
- **A second copy of a game rule.** The reward preview must not be a separate calculation that can drift from what completion actually pays. This repo has had several bugs of exactly that shape (#170, #192), so DRY applies (see AGENTS.md).
- **A phone layout that is just the desktop squeezed,** or a desktop layout that is just the phone stretched.
- **Abandoning the Dark Academia look.** Reuse the existing palette, fonts (Lora / Source Serif Pro) and components; the mockups use the current colors.

## The design

### 1. Navigation

**Phone** (narrow viewports): a fixed **bottom tab bar** with five stable slots:

| Slot | Opens |
|---|---|
| ☀️ **Today** | the Today page (default on open) |
| 📜 **Quests** | the Quests section |
| **＋** (raised round centre button) | a bottom sheet of quick actions (below) |
| 📚 **Library** | the Library section |
| ☰ **More** | a sheet listing every other section, grouped exactly as the desktop sidebar (Play / Keeper / Rules) |

The bar respects the safe-area inset at the bottom, and content gets bottom padding so nothing hides under it. The current long hero and the vertical tab stack do not appear on the phone.

**The ＋ sheet** offers four big actions, each with a one-line hint:
- **I finished a book:** pick from books on active quests, then the Finished sheet (§3)
- **Log today's atmosphere:** jumps to Today's atmosphere steppers
- **Draw a quest:** goes to the draw decks
- **Log a purchase:** a small sheet showing the **Fund balance**, with **store** and **amount** fields and today's date prefilled. It writes the same Fund deduction the Character tab's form writes today (`FundController`, `stateAdapter` fund ledger), including the overdraft confirmation.

Adding a book can also live here or in Library. That's the builder's call, as long as it's reachable.

**Desktop:** one **collapsible left sidebar** (mockup option A) replaces both the site sidebar and the character sheet's tab strip.
- **☀️ Today**
- **Play:** Quests, Inventory, Library, Restoration, Campaigns, Curriculum
- **Keeper:** Character, Abilities, Environment, Archive
- **Rules:** Introduction, Core Mechanics, Rewards

A **«** control collapses the sidebar to an icon rail, with labels on hover/focus. The collapsed state is remembered per device, like the existing `COLLAPSED_PANELS` preference.

**Header (both layouts):** a slim bar with the name, **level and XP progress, Fund balance, Dusty Blueprints**, and a small **☁ Cloud Save status pill** (Synced / Signed out / Syncing / Error). Tapping the pill opens sign-in, magic link, Sync now and Sign out in a popover or sheet. This replaces:
- the large Cloud Save panel in `_layouts/default.html`
- the floating status widget (`StatusWidget.js`, `status-widget.css`), whose information moves into the header. The widget must not cover anything anymore.

**Rules pages** (`index.md`, `core-mechanics.md`, `rewards.md`) use the same shell and sidebar, under Rules. Rewriting their content is out of scope.

### 2. Today (landing page)

The character sheet opens on Today on both layouts.

**Phone** (one scrolling column, mockup `today-v2.html`):
1. **Reading now:** books on active quests (cover, title, quest), each with a big **Finished** button, which opens §3. A quest with no book shows **Link book** instead.
2. **Today's atmosphere:** each atmospheric bonus with large **−** and **+** buttons around its day count. Active ones come first. Inactive ones sit lower or fold away *(coordinator's call)*. The steppers write the same day counts the Environment table writes today.
3. **Recently finished:** the latest few completed quests, newest first. Each shows the **book**, the **quest with its specifics** (dungeon **room name**, **monster/encounter name**, genre or side-quest name) and the **prompt**, so the player can choose what to journal. **All ›** opens §4.

**Desktop** (two columns, mockup `desktop-today.html`). Each box links to its full section:
- **Active quests** (with Finished / Link book)
- **Restoration:** current project progress in blueprints, wings restored, blueprints on hand
- **Recently finished**
- **Atmosphere this month:** the same steppers, plus what it will pay at month end
- **Loadout:** equipped slots at a glance (editing stays in Inventory)
- **Keeper basics:** school, background, sanctum, books completed this month

Leave a place where a future month-end prompt (#198) can appear.

### 3. Finishing a book: the Finished sheet

Opened from **Finished** on Today, from a quest card in Quests, or from the ＋ sheet (mockup `finish-flow.html`). It's a bottom sheet on the phone and a dialog on desktop.

1. **Header:** the book's cover, title, quest and page count.
2. **Tags** as chips. Tags that one of the player's equipped items or abilities rewards are marked. This is the same "applicable tags" logic the current tag picker highlights (`getApplicableTagIds`, `buildEffectContext`). Tapping a chip removes it, and **Edit ›** opens the tag sheet.
3. **Bonuses** as chips: **only the player's-choice bonuses**, meaning the items and buffs on the legacy subjective `rewardModifier` path that pay only when the player selects them on the quest (today that happens in the quest-edit drawer, and the selection is stored in the quest's `buffs`, which `RewardCalculator.calculateFinalRewards` reads as `appliedBuffs`). The player can select or deselect any of them that they hold. **Bonuses that are decided automatically by tags or page count (the ADR-003 pipeline) aren't chips.** They follow from the tags and the book, and simply show up in the preview. *(Maintainer decision.)* The selectable list comes from the same source the quest-edit drawer uses (DRY).
4. **"You'll get":** a **reward preview** listing:
   - the quest's rewards
   - the book completion XP (+ Novice's Focus where it applies)
   - item and ability bonuses, both automatic and selected
   - "also marks it read in your household library" for shelf books

   It updates live as tags and bonuses change. **The maintainer explicitly wants this preview:** it shows whether a tag matters and catches anything forgotten.
   - **Two quests on one book:** since #190, finishing a book completes every active quest linked to it (`completeQuestBook` → `markBookComplete` → `completeMovedQuestFromBook`). The preview therefore lists **every quest that will complete**, with the book payout counted once *(coordinator's call, following the #190 rule the maintainer chose)*.
   - **Warnings before committing:** the preview flags anything that would block or cost something outside the receipt. Examples: a Restoration quest without enough blueprints (completion would refuse), or a use-count buff being used up ("uses your last Enchanted Focus"). Other side effects (the Exchange country claim, temporary buffs detected from note text) don't need to appear *(coordinator's call)*.
5. A single big **Complete** button, then the existing receipt.

**Saving:** nothing on the sheet saves until **Complete** *(maintainer decision)*. Tag and bonus changes only feed the preview. Closing or cancelling the sheet discards them. On Complete, the edits are written first (the book's tags through `stateAdapter.updateBook`, which also triggers the household-library tag sync for shelf books, and the quest's `buffs`), and then completion runs. This matters because household-book tags sync to tos-personal-library: a mis-tap on the phone must not change shared data. As a result, the preview has to accept **hypothetical** tags and bonuses as inputs instead of re-reading saved state. The Library's Edit Book drawer keeps its normal explicit Save.

**Hard requirement:** the preview comes from the **same calculation path** that completion uses: `BaseQuestHandler.completeActiveQuest`, `applyBlueprintRewardToQuest`, the book payout in `character-sheet/bookCompletionFlow.js` from #190, and the cascade to other quests on the same book. Run it without committing state, for example on copies, or by splitting the pure computation from the state writes. Note that today's book payout reads and writes the DOM (`#level`, `#books-completed-month`, shelf colours), so the split has to separate those too. It must never be a second, hand-written estimate. Tests should assert that the preview equals what completion then pays for the same inputs, including a two-quest book and a case with edited (unsaved) tags and bonuses.

**Tag sheet:** a near-full-height sheet of **chips grouped by category** (the categories come from the tag data, as `tagPicker.js` does today), with a search box, rewarding tags marked, and **Done**. **The Library's Edit Book drawer uses the same tag sheet/component,** so tags are edited one way everywhere (DRY).

**Verify first:** during recon, a tag ticked from the quest drawer's "Tags & Series" didn't appear in the Edit Book drawer afterwards. This wasn't confirmed. Check it before building the shared tag sheet on top of it, and file it if it's real.

### 4. "All finished" list

A simplified, phone-friendly list of completed quests using the **same card as Recently finished** (book, quest with room/monster/genre specifics, prompt, date), grouped by month, newest first, with search over book titles and prompts. It's reached from **All ›** on Today. The existing Archive section stays reachable from More / the sidebar for the full detail.

### 5. Sections on the phone

Every section gets the same treatment: cards instead of wide tables, 44px targets, no nested horizontal clipping, and the shared sheet for drawers and pickers. The most-used content comes first: on Quests, **active quests above the draw decks**. Specific fixes the recon found:
- quest cards clipped in `.quest-cards-container` (`character-sheet.css` ~2311)
- the temporary-buff `select` overflowing its panel
- `.rpg-benefit-card` overflowing on Abilities
- the receipt modal being only 193px wide

The atmospheric table on the Environment section becomes the same stepper rows as Today.

### 6. Restoration as a section

Restoration is currently its own Jekyll page (`library.md`, hydrated by `page-renderers/libraryRenderer.js`). It becomes a normal **Play** section inside the sheet's shell, so reaching it doesn't feel like leaving the game. The maintainer's requirement is only that it's a first-class section in the new navigation and not forgotten. **Whether it physically moves into `character-sheet.md` or stays a separate page that shares the shell is the builder's call** *(coordinator's lean: move it into the sheet)*. Any old URL keeps working (redirect or stub).

## Shared building blocks (borrowed from tos-personal-library, ported to vanilla JS)

- **Layout switch:** a single breakpoint decides phone vs desktop. CSS custom properties carry the bar/header offsets, plus a `matchMedia` check where JS must render differently. The site currently uses `max-width: 768px` in 17 places. Pick one breakpoint and consolidate *(builder's call; tos-personal-library uses 640px)*.
- **Sheet:** a bottom sheet on the phone and a centred dialog on desktop, with a sticky action footer, focus trap, Escape to close, focus returned to whatever opened it, scroll lock that survives nested sheets, and no closing on a backdrop tap while a form has unsaved input. Build it on `<dialog>` or the existing `DrawerManager.js`. **One component, used everywhere** drawers and pickers appear on the phone. Note #182 (focus-trap follow-up) when touching `DrawerManager`.
- **Stepper:** −/+ with the value between, disabled at the bounds, 44px buttons.
- **Chip:** selectable and removable; 44px tall on the phone, smaller on desktop.
- **Accessibility:** 44px targets on the phone, AA contrast, visible focus rings, `prefers-reduced-motion` respected, labelled icon buttons, `aria-current` on the active nav item.

## Constraints

- **Stack stays as-is:** a Jekyll static site on GitHub Pages, vanilla JS ES modules, the existing architecture (controllers, `StateAdapter`, services, view models, pure renderers). No framework or build step is introduced.
- **No data or schema changes are needed** for this project. Fund, atmospheric days, quests, books and tags already exist in state. If a builder finds one is needed, that's a signal to stop and check.
- Tests run in Docker (`docker compose run --rm dev npm test`). Browser checks use Playwright at phone and desktop widths; `.playwright-mcp/` is excluded from Jekyll's watcher (#194).
- Feature branches and PRs only. The maintainer merges.
- Add `.superpowers/` to `.gitignore` (brainstorm mockups live there).

## Left to the builder

- How to split the work into PRs. Expect several, roughly: shell and navigation, then Today, then the Finished sheet and tag sheet, then the All-finished list and Log a purchase, then the section-by-section phone fixes and Restoration, then the desktop sidebar and dashboard polish. The order may change, as long as phone value lands early and nothing is unreachable in between.
- The exact breakpoint, icons, animation and the sheet implementation.
- How the reward preview reuses the completion path (a dry run vs separating pure computation), within the hard requirement in §3.
- Whether Restoration moves into `character-sheet.md` (§6).
- Where Add a book lives on the phone.

## Coordinator's calls (not stated by the maintainer; check while reading)

1. Inactive atmospheric bonuses sit below active ones / fold away on Today.
2. Recently finished shows "the last few" quests (about 3–5) on Today.
3. The level, Fund and blueprint summary lives in the header, and the floating status widget is removed.
4. The sidebar's collapsed state is remembered per device.
5. Rules pages share the new shell under a Rules group, with their content unchanged.
6. The character sheet opens on Today on desktop as well as on the phone (the maintainer asked for a desktop landing page with these contents).
7. Lean: Restoration moves into the character sheet.
8. Finished on a book linked to two quests completes both (the #190 rule), and the preview lists both with the book paid once.
9. The preview warns about blocking or costly side effects (Restoration blueprints, using up use-count buffs) but doesn't list minor ones (Exchange country claim, note-text buff detection).

## Maintainer decisions (for reference)

- Phone layout B ("Today"), the bottom bar Today · Quests · ＋ · Library · More, and Log a purchase in ＋.
- "All ›" opens the simplified finished list, and cards name the room, monster or genre.
- No journaled flag for now.
- Keep the reward preview.
- Desktop option A, a grouped sidebar, made collapsible, with a desktop landing page (active quests and restoration, atmosphere, loadout, character basics).
- Finished sheet: player's-choice bonuses are selectable, and tag/page-count bonuses are automatic.
- Sheet edits save only on Complete.
- Campaigns, External Curriculum and the month-turnover flow are separate projects (#198).
