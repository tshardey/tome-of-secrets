# Heart of the Library, Stage 4: The Clickable Map — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Restoration section's banner picture and wing cards into one map you can click, which shows what is locked, cleared and open, and lets you walk into the Heart of the Library.

**Architecture:** One piece of state, the *place* (which wing and which room are picked), is held in memory by the Restoration section. A pure view model turns the place and the save into a description. Two components draw it: `LibraryMap` (the picture, the outlines, the zoom) and `LibraryPanel` (the same wings and rooms as ordinary buttons, plus the details and projects). The section decides what a press does. The room stays its own section at `#heart`.

**Tech Stack:** Jekyll, vanilla ES modules, inline SVG with `mix-blend-mode`, CSS transforms, Jest + jsdom, Playwright, Python with pillow to shrink pictures, Supabase Storage.

**Spec:** `docs/superpowers/specs/2026-12-26-heart-of-the-library-design.md` (step 4 of its "Suggested order"; sections 1, 2, 3, 8 and 10 matter most). Look reference: `docs/superpowers/mockups/heart-of-the-library/index.html`, called "the mockup" below, from the comment "Map". **Where this plan and the spec differ, this plan wins.**

**Not in this stage:** interiors for other wings; new ways to unlock a wing or room; any change to XP, dollars, blueprints, quests or costs; new art; the older room picture on Environment; everything under the spec's "Later ideas".

## For the maintainer to confirm

*(planner's call)* in the tasks marks these and smaller choices. Every one can be answered yes or no.

1. **Should the map and a list beside it fully replace the six wing cards and the panel that slides over the page?** Recommended: yes. The list has the same buttons as the picture, so it also serves the keyboard, screen readers and a picture that fails to load; keeping the cards as well would show everything twice.
2. **Should one tap on the Heart walk straight into the room, on the phone too?** Recommended: yes. It is by far the largest room on the map, and the mockup works this way. The Heart's projects can still be read from the list without entering.
3. **When the phone is zoomed in on a wing, may its Back button leave the map instead of zooming out?** Recommended: yes. "Whole library" zooms out, and Back ignores today's wing panel in the same way.
4. **Should the map start at the whole library after a reload, but keep your wing while you visit other sections?** Recommended: yes. Nothing then needs to be saved, so the save format does not change.
5. **On a computer, should the map stay still when you click a room, without zooming?** Recommended: yes. Rooms are large enough to click there, as in the mockup.
6. **Should a locked room show its card art, grayed out?** Recommended: yes. The mockup does, and it gives you something to look forward to.
7. **Should a wing you have fully restored look the same on the map as one you have only cleared?** Recommended: yes. The spec names three looks; the list says "Restored" in words.
8. **Should only a tap on the Heart in the picture play the zoom and fade, while the "Enter the room" links go at once?** Recommended: yes. The links are the quick way in.
9. **May 22 smaller copies of pictures you already have go online in a new folder, about 1.5 MB together?** Recommended: yes. The map is a 7.2 MB file today, and each room's card is 7 to 15 MB, too much to load on a tap. You will be asked again, with the list, before anything is uploaded.

**Generated art: none, so no cost.** Locked, cleared and highlighted looks are drawn by the page over the existing picture.

## Global Constraints

- No art in the repository, which is public: no `.webp`, `.png`, `.jpg` or base64 pictures in any commit.
- No framework and no build step beyond `node scripts/generate-data.js`.
- **Add no new game rules.** "Cleared" is `checkRoomCompletion`, wing progress is `getWingProgress`, both in `assets/js/restoration/wingProgress.js`. A wing is locked when it is neither `alwaysAccessible` nor `isReadyForRestoration`, as today.
- **A locked wing never shows its projects,** only its name, genres, theme, rooms and counts.
- Projects start only through `startRestorationProject`. Never call `RestorationController.completeRestorationProject`.
- No new saved state. The save version stays 25. Do not add a storage key.
- The room keeps its section and its URL, `character-sheet.html#heart`. `tabs.js`, `shellNav.js` and `_data/navigation.yml` do not change.
- ADR-003 does not apply: the map only shows things.
- The map, picking a room, starting a project and entering the Heart must all work when every picture fails or is slow.
- **The section sits inside `<form id="character-sheet">`.** Every button needs `type="button"`, and no control may have an `id`: the form saves every field with one, and it would reach the cloud save.
- Escape everything that reaches `innerHTML` with `escapeHtml`, or use `textContent`.
- 44 px targets (measure with 0.5 px tolerance); phone breakpoint 768 px (`PHONE_QUERY` in `shellNav.js`); check widths of 320 to 390 px and heights of 650 px and less; nothing may need hover. Existing Dark Academia colors and fonts (Lora, Source Serif Pro).
- `prefers-reduced-motion` switches zooms and fades to instant.
- Run everything in Docker from your own checkout: `docker compose -p <your-project> run --rm dev npm test -- <file>`. Its working directory is `tests/`. Playwright: the same with `npx playwright test e2e/<file>`.
- **One Playwright container at a time, across all workers.** Before any Playwright run, `mkdir C:/Users/tierr/orca/workspaces/tome-of-secrets/.playwright-lock`; if that fails, another worker has it, so wait. `rmdir` it afterwards, also when the run fails. Never remove it when you do not hold it. Jest needs no lock.
- Each task needs Jest **and** Playwright coverage, except Tasks 1 and 2, which have no page code. Playwright runs on both projects, `chrome` and `phone`, unless a case says otherwise. Focus and layout need browser tests: jsdom lays nothing out and does not blur a hidden element.
- Work on a branch cut from `feature/heart-map`. The coordinator merges into it and opens one PR; the maintainer merges that. Never commit to or push `main`. No `Co-Authored-By` trailer.
- **Do not edit this plan while building.** Report a newly found limit to the coordinator, who adds it.
- A separate reviewer checks each task, and the whole branch before handoff (AGENTS.md).

## Review Focus

The reviewer must try these, and also break the code on purpose (remove a guard, flip a comparison) to prove a test fails.

1. **A double tap on the phone's whole map.** Expected: it zooms to the wing and picks no room, although a room is now under the finger. *Guard:* `ignorePointerClicks()` when a zoom starts, and `LibraryMap` ignores presses until the zoom has ended, which on a slow phone can be later than 500 ms. *Tasks 3, 4*
2. **A double tap on the Heart,** also with a sprint running, a finished sprint waiting or a repair to play. Expected: you enter, and no button in the room is pressed. *Guard:* `ignorePointerClicks()` at the start of the zoom, again just before the section changes, and the one `HeartRoomController` already does on arrival. *Task 5*
3. **The page gets shorter under the finger.** Going from a long wing to a short room can make the browser pull the page up, so the second tap lands on another room. Expected: the map holds still, or the second tap is ignored. *Guard:* a minimum height for the panel, and `ignorePointerClicks()` whenever the map moved on the screen. *Task 4*
4. **You leave while the map is zooming into the Heart** (Back, or a keyboard shortcut to another link). Expected: you stay where you went, you are not pulled into the room, and the map is whole when you return. *Tasks 3, 5*
5. **A wing locks again while it is open,** because a completed quest was deleted or a cloud save arrived. Expected: its projects disappear at once, focus stays in the panel, and nothing can be started. *Task 4*
6. **The picture fails, takes longer than 8 seconds, or arrives in the middle of a zoom.** Expected: outlines, list and entering work the whole time, and a late picture appears in the right position. *Task 3*

## Order, and running workers in parallel

| Wave | Tasks | Why |
|---|---|---|
| 1 | **1**, **2** and **3** together | No shared files. Task 3 draws a view written by hand in its tests. |
| 2 | **4**, after 1 and 3 | Puts both on the page |
| 3 | **5**, after 4 | Edits the same file, `libraryRenderer.js` |
| 4 | **6**, after all | Real pictures, upload, whole suite |

- Each parallel worker gets its own worktree, branch and Docker project name (`tos-map-1`, `tos-map-2`, …). In a shared checkout only one agent may run git.
- `data.json-exports.js` is git-ignored and made when the container starts. After editing JSON in a running container, run `node scripts/generate-data.js` from the repository root.
- Baseline on `main` at `10d5328`: Jest 4227 pass, 1 skip (164 suites); `validate-data` clean; e2e 629 pass, 101 skip. Only the coordinator runs the whole e2e suite, after each wave.
- Give every worker this document down to the end of "How it behaves", their own task and the spec.

## Files

| File | Responsibility | Task |
|---|---|---|
| `assets/data/libraryMap.json` (new) | The outlines, the size of the drawing, the picture folder | 1 |
| `scripts/validateLibraryMap.js` (new), `scripts/validate-data.js`, `scripts/generate-data.js`, `character-sheet/data.js` | Checks and exports it | 1 |
| `assets/js/restoration/heartWing.js` (new) | The one place that knows which wing is the Heart (issue #234) | 1 |
| `assets/js/viewModels/libraryMapViewModel.js` (new) | Pure: from save and place to what is shown | 1 |
| `scripts/heart-art/draw_map_outlines.py` (new) | Draws the outlines over the real picture, to look at | 1 |
| `scripts/heart-art/export_map.py` (new), `.gitignore` | The 22 smaller pictures | 2 |
| `assets/js/components/LibraryMap.js`, `assets/js/utils/mapGeometry.js`, `assets/css/library-map.css` (all new), `_layouts/default.html` | Picture, outlines, zoom | 3 |
| `assets/js/components/LibraryPanel.js` (new), `page-renderers/libraryRenderer.js`, `tabs/restoration.html`, `library.css` | The list, the details, and the section that joins all parts | 4 |
| `libraryRenderer.js` | Entering the Heart and coming back | 5 |
| `scripts/heart-art/README.md`, `EXTENDING-THE-CODEBASE.md`, `AGENTS.md` | Docs | 6 |

## The picture and its outlines

**The picture:** `library-renovation-wo-room-labels.png` in the public bucket, 2368 × 1792, 7,211,549 bytes, served with `Cache-Control: no-cache`. `restoration.html` loads it today with a lazy `<img>`. The mockup's outlines use a drawing 1015 wide and 768 high, which has the same shape. Wing names are painted into the picture; room names are not.

**The outlines,** checked on 2026-12-28 by drawing them over the real picture and comparing them with the data:

- All 21 dungeon rooms and the Heart have one. None is missing.
- **Every room is in the right wing.** The mockup's wings, `wings.json` and the `wingId` in `dungeonRooms.json` agree. Only its list of cleared rooms is a sample.
- Room names agree with `dungeonRooms.json`.

| Fault to retrace | Why it matters |
|---|---|
| The Author's Study runs across the top of The Archivist's Riddle (12% of the Riddle) | Both are darkened there, so a dark triangle shows |
| Overlaps of 1 to 5%: Lost Garden and Stage; Observatory with Clockwork Chamber and Astral Archives; Clockwork Chamber and Astral Archives; Glimmering Pools and Endless Corridor; Endless Corridor and Throne Room; Cursed Tome and Mimic's Lair | The same, smaller |
| The Clockwork Chamber cuts across its own floor and leaves out the part toward the stairs | A bright strip of a locked room |
| The Observatory leaves out its spiral stairs on the right and its base on the left | The same |
| The hall between Ballroom, Tearoom and the Heart's stairs belongs to no room | A bright patch; give it to the Tearoom |
| The Philosophy Alcove and the Mimic's Lair reach over bare parchment at their lower corners | Parchment turns gray |
| The Heart leaves out its curved floor at the bottom and its roof line at the top | The highlight cuts through furniture |

**Storage** *(planner's call)*: a new file, `libraryMap.json`, not `heartRoom.json`, whose positions are percentages of another picture:

```json
{
  "imageBase": "assets/images/library-map/v1/",
  "image": "map",
  "viewBox": [1015, 768],
  "heart": "349,288 507,243 …",
  "rooms": { "1": "558,540 700,456 …", "2": "…" }
}
```

`rooms` is keyed by the room numbers of `dungeonRooms.json`. Names and wings are **not** repeated there.

**Sizes.** In a map 288 px wide, the smallest room (The Stage) is 26 × 32 px, and 59 × 75 px once its wing is zoomed. So the phone needs the zoom, and the zoom is enough. The Heart is 90 × 78 px without it.

## How it behaves

**The place** is `{ wingId: string|null, roomNumber: string|null }`: the whole library, a wing, or a room in a wing. Only `libraryRenderer.js` holds it. It survives visits to other sections and is gone after a reload.

**Layout.** Title row ("Library Restoration", the existing "Enter the room" link) and the progress lines and bar come first. Below them is a bar, always 44 px high, with **Whole library** and one line of text; then the map; then the panel. On desktop the panel is beside the map (`minmax(0, 1.5fr) minmax(300px, 1fr)`, like the room). On the phone it is below, and **the map is not pinned.** On the phone the title row stays one row, so that at 390 × 650, scrolled to the top, a picked room's name and state are visible under the map.

| Press | Phone (768 px and less) | Desktop |
|---|---|---|
| A wing or room in the whole map | Zooms to the wing; the panel shows the wing | Picks that room; the map does not move |
| A room of the zoomed wing | Picks the room | (no zoom) |
| Another wing's rooms while zoomed | Nothing: they are not buttons then | (no zoom) |
| The Heart | Enters. Not while zoomed on another wing. | Enters |
| A wing in the list | Zooms, shows the wing | Highlights its rooms, shows the wing |
| A room in the list | Zooms if needed, shows the room | Shows the room |
| Whole library | Zooms out, shows the list | Shows the list |
| Escape | From a room to its wing, from a wing to the list | The same |

**Where everything in today's wing panel goes**

| Today | Unlocked wing | Locked wing (today it cannot be opened at all) |
|---|---|---|
| Name, theme, all genres | Wing view | Wing view |
| Rooms, with "Challenge ✓" and encounters | Rows in the wing view; more in the room view | The same |
| "All rooms complete! Restoration projects are available." | Wing view | "Complete all dungeon rooms in this wing to unlock restoration projects." |
| Projects: description, cost, prompt, reward, Add to Quest Tracker, In progress, Completed, "Completed with" | Wing view, same cards as today | Hidden; only "0 of 3 projects restored" |
| "Enter the room" (the Heart) | Wing view, the section's title row, and the Heart in the picture | — |

A player in the middle of a project sees "In progress" on it in the wing view, as today, now with a link to Quests.

**What is going on in the room, while the player goes to the map and back.** Nothing here is new; the map must only not break it.

| In the room | On the map | Back in the room |
|---|---|---|
| A sprint is running | The small clock shows; the map works fully | The reading view, same time left |
| The finished screen is open | Leaving counts as having seen it | The setup |
| A sprint ends while on the map | The clock says so | The finished screen |
| Decorate is open | Closed; an item being tried is dropped | The room, not Decorate |
| Repairs are waiting or half played | The Heart's projects already say Completed | The rest play |

**Focus**

| Event | Focus goes to |
|---|---|
| A wing pressed in the map | The panel's heading, without scrolling |
| A room pressed in the map | Stays on the room; the live region reads name, wing, state and progress |
| A row pressed in the list | The panel's heading, scrolled into view if needed |
| Whole library, Escape | The row of the wing or room just left, with `returnFocus` |
| Entering the Heart | `#main`, like every section link |
| Browser Back from the Heart after entering by the map | The Heart in the map |
| Browser Back from elsewhere with focus lost | The panel's heading |

**URLs.** `#restoration` always opens the whole library after a load. `#heart` opened directly works as today, and its "Back to Restoration" link leads to the whole library. Zooming adds no history entry.

---

### Task 1: What the map shows

**Files:**
- Create: `assets/data/libraryMap.json`, `scripts/validateLibraryMap.js`, `scripts/heart-art/draw_map_outlines.py`, `assets/js/restoration/heartWing.js`, `assets/js/viewModels/libraryMapViewModel.js`
- Modify: `scripts/generate-data.js`, `scripts/validate-data.js`, `assets/js/character-sheet/data.js`, `assets/js/utils/dungeonRoomCardImage.js`, `assets/js/viewModels/heartRoomViewModel.js`, `assets/js/services/decorRules.js`, `assets/js/page-renderers/libraryRenderer.js` (its import only)
- Test: `tests/libraryMapData.test.js`, `tests/libraryMapViewModel.test.js` (both new)

**Interfaces — Consumes:** `wingsData` as `RestorationController.getLibraryState()` returns it: by wing id, each `{ id, name, genres, theme, colorPalette, alwaysAccessible, progress, projects, isComplete, isReadyForRestoration }`, where `progress` is the result of `getWingProgress`.

**Interfaces — Produces:**

```js
// heartWing.js: replaces HEART_WING_ID in heartRoomViewModel.js and 'heart-of-library' in decorRules.js
export const HEART_WING_ID;                       // the key in wings.json whose id is 'heart-of-library'
export function isHeartProject(projectId): boolean

// dungeonRoomCardImage.js, beside getDungeonRoomCardImage
export function getDungeonRoomCardThumbnail(roomData): string   // libraryMap.imageBase + 'room-<slug>.webp', through toLocalOrCdnUrl

// scripts/validateLibraryMap.js
export function validateLibraryMap(libraryMap, { dungeonRooms }): string[]

// libraryMapViewModel.js
export const WHOLE_LIBRARY = Object.freeze({ wingId: null, roomNumber: null });
export function createLibraryMapViewModel({ wingsData, place, blueprints, activeQuests, completedQuests, getBook }): LibraryView

/** LibraryView:
 * { place,                         // cleaned: an unknown wing or room, or a room of another wing, falls back one level
 *   map: { image: string, viewBox: [number, number] },        // image: path, not yet a URL
 *   heart: { points, label },      // 'Heart of the Library, open to enter'
 *   wings: [Wing] }                // the Heart first, then 1 to 5
 * Wing: { id, name, genres: string[], theme, colors: { primary, accent }, isHeart, isLocked, isRestored,
 *   cleared, totalRooms, projectsDone, projectsTotal,
 *   label,                         // "Heart's Gallery, locked, 2 of 4 rooms cleared"
 *   rooms: [Room], projects: [Project] | null }               // null while the wing is locked
 * Room: { number, name, wingId, points, isCleared, challengeDone, encountersDone, stateText, cardImage,
 *   label }                        // "The Ballroom, Heart's Gallery, locked"
 * Project: { id, name, cost, description, completionPrompt, rewardText,
 *   state: 'completed' | 'in-progress' | 'ready' | 'short',
 *   completedWith: { title, author } | null }
 */
```

`stateText`, exactly:

| Room | Text |
|---|---|
| Nothing done | `Locked. Draw this room from the dungeon deck and complete it to clear it.` |
| Challenge done, no encounter | `The challenge is done. Finish one encounter here to clear the room.` |
| Encounter done, challenge not | `An encounter is done. Finish the room's challenge to clear it.` |
| Cleared, wing locked | `Cleared. Clear the rest of the wing to start restoring it.` |
| Cleared, wing open | `Cleared. This wing is open for restoration.` |

- `isLocked` is `!alwaysAccessible && !isReadyForRestoration`. A wing's label says `locked`, `open` or `restored`; the Heart's counts projects instead of rooms.
- A finished project is `completed` even with a leftover active quest. `completedWith` uses `findRestorationQuest` and `questBookName`, as `getCompletedBookInfo` in `libraryRenderer.js` does today.

- [ ] **Step 1: Write the failing tests.**

```js
// libraryMapViewModel.test.js
test('21 rooms and the Heart, each once, in the wing the data says', () => { /* */ });
test('a locked wing has counts and rooms but projects are null', () => { /* wing 1, 2 of 4 cleared */ });
test('the fourth cleared room opens the wing and brings its three projects', () => { /* */ });
test('a restored wing that loses a cleared room is locked again and hides its projects', () => { /* */ });
test('the Heart is open with an empty save and counts its projects', () => { /* '0 of 5 projects restored' in label */ });
test.each([/* the five rows above */])('%s says so', () => { /* stateText */ });
test.each([['completed'], ['in-progress'], ['ready'], ['short']])('a project that is %s', () => { /* cost 20: 20 blueprints ready, 19 short */ });
test('a finished project with a leftover quest is completed, with its own book', () => { /* */ });
test.each([
    [{ wingId: '9', roomNumber: null }, { wingId: null, roomNumber: null }],
    [{ wingId: '1', roomNumber: '99' }, { wingId: '1', roomNumber: null }],
    [{ wingId: '1', roomNumber: '14' }, { wingId: '1', roomNumber: null }]   // 14 is in wing 2
])('place %j becomes %j', () => { /* */ });
// libraryMapData.test.js
test('the real file is valid', () => { /* [] */ });
test.each([/* one broken copy each */])('%s is reported', () => {
    /* a room without an outline; an outline for room 22; no heart; two points only; a word among the points;
       a point outside the viewBox; two rooms that overlap; a missing imageBase */
});
test('the Heart is wing 6, and its five projects are the only Heart projects', () => { /* */ });
```

- [ ] **Step 2: Run** `npm test -- libraryMap`. Expected: FAIL, module not found.
- [ ] **Step 3: Write `draw_map_outlines.py`.** `python scripts/heart-art/draw_map_outlines.py <map picture> <output folder>` reads `libraryMap.json`, draws each outline in its wing's color with the room's name, and fills each room with 40% black on a second sheet, so gaps and double darkening show. It writes one whole sheet and four enlarged quarters. The output folder must be outside the repository; get the picture with `curl` from `<images_cdn_base>/library-renovation-wo-room-labels.png`. It needs pillow only.
- [ ] **Step 4: Fill `libraryMap.json`** from the mockup's `ROOMS`, then retrace the faults listed under "The picture and its outlines". Neighbors share their edge exactly, point for point. Look at the sheets after each round.
- [ ] **Step 5: Implement the validator.** Overlap is tested on a grid of 5 units over the drawing: a grid point inside two outlines (ray casting, Heart included) is an error naming both. Call it from `validateAll()` in `validate-data.js`, as `validateHeartRoom` is.
- [ ] **Step 6: Implement** `heartWing.js`, the thumbnail function and the view model. Remove `HEART_WING_ID` from `heartRoomViewModel.js` and update its importers.
- [ ] **Step 7: Run** `npm test -- libraryMap heartRoom decorRules dataContracts restorationSection` and `npm run validate-data`. Expected: PASS, 0 errors.
- [ ] **Step 8: Commit:** `feat: the library map's outlines and what they show`

**Accept when:** on the sheets every room is covered to its walls, no parchment is darkened beyond a thin edge, and no strip is darkened twice; and the overlap test fails with the mockup's original outlines.

---

### Task 2: Pictures small enough for a tap

**Files:**
- Create: `scripts/heart-art/export_map.py`
- Modify: `.gitignore` (add `/assets/images/library-map/`)
- Output, never committed: 22 files in `assets/images/library-map/v1/` of your own checkout, and a contact sheet outside the repository

**Interfaces — Produces:** `map.webp`, and `room-<slug>.webp` for each of the 21 rooms, where `<slug>` is the room's `id` in `dungeonRooms.json` without `dungeon-room-`.

| File | Made from (public bucket) | Size |
|---|---|---|
| `map.webp` | `library-renovation-wo-room-labels.png` | 2368 × 1792, quality 80, under 0.7 MB (a trial at quality 82 gave 0.52 MB) |
| `room-<slug>.webp` | `dungeons/<slug>.png`, 1696 × 2528, 7 to 15 MB each | 400 × 596, quality 80, under 80 KB each (trials gave 20 to 59 KB) |

The full width of the map is kept because the phone zooms in up to 2.6 times.

- [ ] **Step 1: Download the 22 sources** into a new empty folder outside the repository, with `curl`, a few at a time. They are about 208 MB together. Check that each is a PNG of the size above. All 21 card paths answered on 2026-12-28.
- [ ] **Step 2: Write the script:** `python scripts/heart-art/export_map.py <folder with sources> <output folder>`. It takes the room list from `dungeonRooms.json`, stops with a clear message if a source is missing, resizes with Lanczos, and prints each file's size and checksum. It needs pillow only and a `__main__` guard.
- [ ] **Step 3: Run it twice** and compare checksums: the same input gives the same files.
- [ ] **Step 4: Look** at a sheet of the 21 cards at 140 px wide on a 3× screen (420 px), and at the map enlarged 2.6 times on each wing. Text on the cards need not be readable; faces and objects must be clear.
- [ ] **Step 5: Commit the script and `.gitignore` only:** `feat: small copies of the map and room cards`. Report the sheet's path and the file list with sizes to the coordinator.

**Accept when:** 22 files, together under 2 MB, each opens and matches its source; `git status` shows no picture. **Upload nothing**; that is Task 6.

---

### Task 3: The map itself

**Files:**
- Create: `assets/js/components/LibraryMap.js`, `assets/js/utils/mapGeometry.js`, `assets/css/library-map.css`, `tests/fixtures/libraryMapView.js`
- Modify: `_layouts/default.html` (stylesheet after `library.css`), `tests/e2e/helpers/heartRoom.js` (`serveArt(target, folder = 'heart/v1')`)
- Test: `tests/mapGeometry.test.js`, `tests/libraryMap.test.js`, `tests/e2e/library-map.spec.js` (all new)

**Interfaces — Consumes:** `LibraryView`, the shape under Task 1. **Do not wait for Task 1:** write a `LibraryView` by hand in the fixture, with all 22 outlines copied from the mockup, wing 2 open and wing 3 with two cleared rooms.

**Interfaces — Produces:**

```js
// mapGeometry.js (pure)
export function boundsOf(pointsList: string[]): { left, top, right, bottom }
/** CSS transform values that center `bounds` in the drawing; `fill` is the share of the frame it takes. */
export function zoomTo(bounds, [width, height], fill): { x: number, y: number, scale: number }   // x and y in percent

// LibraryMap.js
export function createLibraryMap({ frame, onWing, onRoom, onHeart }): {
  show(view: LibraryView, { isPhone: boolean, animate?: boolean }): void,  // the first call requests the picture
  enterHeart(): Promise<boolean>,   // true once zoomed in and faded out; false when reset() came first
  reset(): void,                    // end any movement now; back to what show() last asked for, not faded
  isMoving(): boolean,              // a zoom, or entering, has not ended
  focusHeart(): void,
  destroy(): void
}
// onWing(wingId), onRoom(roomNumber), onHeart(): not called while isMoving()
```

**Drawing**
- One `<svg viewBox="0 0 1015 768" role="group" aria-label="Library map">` in the frame. The frame hides what sticks out and has `aspect-ratio: 1015 / 768`, so its height never depends on the picture.
- **The picture is an SVG `<image>` inside that svg,** not an `<img>` behind it. The gray look uses `mix-blend-mode: saturation`, and an svg blends only with what is inside it.
- Load it through an `Image()` first and set the `<image>`'s `href` when it has loaded. If it failed, or has not answered after 8 seconds, add `.library-map--no-art` to the frame; a picture that arrives later still appears and removes the class. A failed one is tried again the next time the section is opened.
- No-art look: parchment `#d9bf93`, outlines with a visible brown line, and the message `The map's picture didn't load. The outlines and the list still work.`, laid over the bottom edge with `pointer-events: none`.
- Each room is a group: gray and dark for locked (`#808080` with saturation blending, then `#15110f` at .62), a light wash for cleared (`#9a7a4c` at .3), gold outline for the Heart, and a transparent shape on top that takes presses. These are the mockup's values. The picked room and, on desktop, the rooms of the picked wing get a light line.
- Draw the Heart first. Order in the page is the Heart, then wings 1 to 5. Line widths are divided by the zoom, so they look the same at every size.
- Update elements in place; never rebuild an element that may have focus.

**Buttons**
- Desktop: the Heart and every room are `role="button" tabindex="0"`, with `data-map-heart` or `data-map-room="<number>"` and the view's `label`. A picked room has `aria-pressed="true"`.
- Phone, whole library: the Heart and each **wing** are buttons (`data-map-wing="<id>"`). The rooms inside have no role.
- Phone, zoomed: only the rooms of that wing (or the Heart, if that is the wing) are buttons. The others take no presses and are hidden from screen readers.
- Enter and Space press; a held key presses once.
- The first tab stop is a button that shows only when focused, **Skip the map**, which moves focus to the element with `data-library="heading"`.
- `touch-action: manipulation`, so a double tap does not zoom the browser. Hover styles go inside `@media (hover: hover)`.

**Moving**
- Zooming to a wing uses `fill` .94 and 450 ms. Entering zooms to the Heart's outline with `fill` 1.5 and fades to the room's dark `#17202b`, together 450 ms. Both are shorter than the 500 ms of `ignorePointerClicks`.
- A movement has ended at `transitionend` of `transform`, or after 1 second if that never comes (a hidden page). Set `.is-moving` meanwhile. A `show()` during entering updates colors and labels but does not cancel it.
- With reduced motion, or `animate: false`, everything is instant and `enterHeart()` resolves at once.
- **What must hold still:** the frame's place and size, and the bar above it. Only what is inside the frame moves.

- [ ] **Step 1: Write the failing Jest tests.**

```js
// mapGeometry.test.js
test('a wing is centered and takes 94% of the tighter side', () => { /* wing 2: scale 2.31 */ });
test('the Heart alone at 1.5 fills the frame past its edges', () => { /* */ });
// libraryMap.test.js
test('desktop: the Heart and 21 rooms are buttons, no wing is', () => { /* */ });
test('phone: six buttons for the whole library, then only the zoomed wing’s rooms', () => { /* Heart + 5; then 4 */ });
test('nothing is requested before the first show, and one picture after it', () => { /* */ });
test('no answer in 8 seconds: no-art; a late picture clears it', () => { /* fake timers */ });
test('a failed picture is requested again on the next visit', () => { /* */ });
test('presses during a zoom do nothing', () => { /* transitionend not yet sent */ });
test('reset() while entering resolves false and leaves no fade', async () => { /* */ });
test('a show() while entering does not cancel it', async () => { /* */ });
test('without transitionend the movement ends after a second', () => { /* */ });
test('a redraw keeps the same elements', () => { /* same nodes before and after a room is cleared */ });
test('Enter and Space press once, also when held', () => { /* */ });
```

- [ ] **Step 2: Run** `npm test -- mapGeometry libraryMap.test`. Expected: FAIL.
- [ ] **Step 3: Implement** the three files, with a header comment that lists what the stylesheet must provide, as `HeartRoomScene.js` has.
- [ ] **Step 4: Run them again.** Expected: PASS.
- [ ] **Step 5: Write the browser tests** in `library-map.spec.js`. Draw the real component in a fixed frame over the page, as `openScene` in `heart-room.spec.js` does (import the module inside the page, record the callbacks on `window`).
  - With a red picture (build its bytes in the test, as `GREY` is): a pixel in a locked room is gray and dark, one in a cleared room is reddish and dimmer, one in the Heart is the picture's own red. This is the only test that proves the blending works.
  - `phone`: `page.touchscreen.tap` on wing 5 calls `onWing` once and nothing else, although the second tap comes 100 ms later on the same spot.
  - `phone`, processor slowed 6 times through CDP: taps every 100 ms for 1.5 seconds. `onRoom` is never called while the frame has `.is-moving`.
  - `phone`, at frame widths of 256 and 326 px: every room of every zoomed wing is at least 44 px both ways (0.5 px tolerance), and `elementFromPoint` at its middle finds that room.
  - The frame's box is the same before, during and after a zoom, and with and without the picture.
  - Picture aborted, and picture held until the middle of a zoom: buttons work, and the late picture lies in line with the outlines.
  - Reduced motion: no transition, and the zoom is complete in the same frame.
  - `chrome`: Tab goes to Skip the map, the Heart, then the rooms, each with a visible line. Skip the map leaves the map in one press.
- [ ] **Step 6: Run** `npx playwright test e2e/library-map.spec.js e2e/heart-room.spec.js`. Expected: PASS.
- [ ] **Step 7: Commit:** `feat: a library map with outlines and zoom`

**Accept when:** the pixel test fails if the picture is moved out of the svg, and the slow-processor test fails if `isMoving()` always says false.

---

### Task 4: The map in Restoration, with its list

**Files:**
- Create: `assets/js/components/LibraryPanel.js`
- Modify: `_includes/character-sheet/tabs/restoration.html`, `assets/js/page-renderers/libraryRenderer.js`, `assets/css/library.css` (remove the banner, `.wing-grid`, `.wing-card*`, `.wing-locked-overlay`, `.wing-detail-panel`, `.close-panel-btn`; keep `.project-*`, `.genre-tag` and the progress styles that are used), `assets/css/library-map.css`
- Delete: `tests/libraryRendererProgress.test.js`, with `calculateWingProgressPercent`, which nothing uses any more
- Test: `tests/libraryPanel.test.js` (new), `tests/restorationSection.test.js`, `tests/heartRoomController.test.js`, `tests/e2e/restoration.spec.js`, `tests/e2e/heart-room.spec.js`

**Existing tests this changes:**

| Test | Change |
|---|---|
| `tests/restorationSection.test.js` | Open a wing with `[data-go-wing="6"]`. "A locked wing does not open" becomes "a locked wing opens and hides its projects". The close button's tests become Whole library's. All project, escaping and blueprint tests stay. |
| `tests/heartRoomController.test.js`, "links to the room from its header and from wing 6 only" | The same check through the list |
| `tests/e2e/restoration.spec.js` | Opening the wing; "six cards" becomes six rows; the Escape test. The double tap on Add to Quest Tracker scrolls `.wing-detail-panel`, which is gone: scroll the page instead, and keep what it proves. |
| `tests/e2e/heart-room.spec.js`, "a repair started from the wing panel" | Opening the wing |
| `today.spec.js`, `phone-sections.spec.js`, `desktop-sections.spec.js`, `heart-sprint.spec.js` | Must pass unchanged: keep `.library-header a[data-nav-section="heart"]`, `.progress-bar-container` and the `data-restoration` progress parts |

**Interfaces:**
- Consumes, from Task 1: `createLibraryMapViewModel`, `WHOLE_LIBRARY`, `HEART_WING_ID`, and `LibraryView`. From Task 3: `createLibraryMap`.
- Consumes, already there: `startRestorationProject`, `startFailureMessage`, `ignorePointerClicks`, `returnFocus`, `PHONE_QUERY`, `getActiveTab`, `switchToTab`.
- Produces: `createLibraryPanel({ root, onGo, onStart }): { render(view, { isPhone }), focusHeading({ scroll }), focusWing(wingId), focusRoom(roomNumber), destroy() }`. `onGo(place)` and `onStart(projectId)` are its only news. It never reads or writes the save.
- `initializeRestorationSection({ root, stateAdapter, saveState, onQuestStarted })` keeps its signature and its two re-exports, so `character-sheet.js` does not change.

**The panel** (`<section data-library="panel" aria-label="Wings and rooms">`) shows one of three views. Each begins with `<h3 data-library="heading" tabindex="-1">` in the same spot.
- **Library:** heading `The library`; a legend for Locked, Cleared and Open to enter; six rows, `data-go-wing`, the Heart first *(planner's call: it is the one that is open from the start)*. A row has the name, up to three genres, `2 of 4 rooms cleared`, `0 of 3 projects restored`, and Locked, Open or Restored in words.
- **Wing:** heading, genres, theme; for the Heart the link `Enter the room` (`data-nav-section="heart"`, `href="#heart"`); the texts from the table under "How it behaves"; rooms as rows with `data-go-room`, their state and "Challenge ✓" and encounters as now; then the project cards. A project in progress also links to Quests, with `data-nav-section="quests"`. The Heart shows no empty "Dungeon Rooms" heading.
- **Room:** the card at the left, heading, wing, `2 of 4 rooms cleared`, `stateText`, challenge and encounters, and a button to its wing: `See this wing's restoration projects` when it is open, `About <wing>` when it is locked. The card's box is 5:7.45 and 140 px wide (84 px on the phone) whether or not the picture loads; a locked room's is `grayscale(1) brightness(.5)`; one that fails is hidden; its `alt` is empty, since the name stands beside it.

**The section**
- `go(place, from)` sets the place and draws both parts. `from` is `'map'`, `'panel'` or `'bar'` and decides focus, as in the Focus table.
- The bar's text is `Tap a wing to zoom in, then tap a room.` or `Click a room, or choose a wing in the list.`, and the wing's name when one is picked. Whole library uses `visibility: hidden` when there is nothing to leave, so the bar never changes height.
- The panel and the progress lines are drawn at once and on the same five state events as today. **The map is drawn only while the section is open,** so no picture is requested on Today. Listen for `tos:tabChanged`, and read `getActiveTab()` at the start.
- A change of `PHONE_QUERY` draws again without animation.
- The panel redraws only what changed. If the element with focus was replaced, focus moves to its successor with the same `data-go-*` or project id, otherwise to the heading.
- The Heart's `onHeart` calls `switchToTab('heart')` for now; Task 5 replaces that.
- One live region, `data-library="live"`, used only for a room picked in the map: `The Ballroom, Heart's Gallery, locked. 2 of 4 rooms cleared.`

**Taps, and what must hold still**

| Press | What moves | Guard |
|---|---|---|
| A wing in the map (phone) | The inside of the frame; the panel | `ignorePointerClicks()`; the map ignores presses until it stops |
| A room in the map | Only the panel | None, so rooms can be tried quickly. The map must not move: on the phone the panel has `min-height: 100vh`. Compare `frame.getBoundingClientRect().top` before and after; if it changed by more than .5 px, call `ignorePointerClicks()`. |
| A row or button in the panel, Whole library, Escape | The panel, under the finger | `ignorePointerClicks()` |
| Add to Quest Tracker | The section changes | The existing guard in `character-sheet.js` |

Never scroll the page after a press in the map. After a press in the panel, scroll at once (not smoothly), and only if the heading is out of view; it must land below the site header (`scroll-margin-top`).

- [ ] **Step 1: Write the failing Jest tests.**

```js
// libraryPanel.test.js
test('no control has an id, and every button has type="button"', () => { /* all three views */ });
test('a locked wing shows rooms, counts and what to do, and no project text at all', () => { /* no project name, prompt or button */ });
test('an open wing shows everything the old panel did', () => { /* genres, theme, rooms, cost, prompt, reward, Completed with */ });
test('a project in progress links to Quests and has no Add button', () => { /* */ });
test('names, prompts and book titles are escaped', () => { /* */ });
test('a card that fails to load keeps its space', () => { /* */ });
// restorationSection.test.js
test('phone: wing, room, wing, library, by buttons and by Escape', () => { /* place after each */ });
test('a wing that locks while open drops its projects and keeps focus in the panel', () => { /* delete a completed quest */ });
test('a room cleared by a quest updates the map, the row and the counts without losing the place', () => { /* */ });
test('the map is not drawn until the section opens', () => { /* */ });
test('leaving and returning keeps the place', () => { /* */ });
test('a pick guards clicks only when the map moved on the screen', () => { /* stub getBoundingClientRect */ });
```

- [ ] **Step 2: Run** `npm test -- libraryPanel restorationSection heartRoomController`. Expected: FAIL.
- [ ] **Step 3: Implement** the panel, the section, markup and styles, and update the tests in the table above.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Write the browser tests** in `restoration.spec.js`, with completed dungeon quests seeded so that wing 2 is open, wing 1 has two of four rooms cleared, and the rest are locked.
  - Every room of all five wings can be reached by the list, and in the picture, and shows its own name and wing.
  - Wing 1 is opened: its three projects' names appear nowhere in the section. Wing 2: a project is started, Quests opens, Back shows it In progress, a reload keeps it.
  - `phone`: double tap on wing 5 in the middle of a room: zoomed, no room picked. Then one tap picks the room. Double tap on a list row: only one step.
  - `phone`, 390 × 844 and 390 × 650, with the Heart's long wing view open and the page scrolled until the map is at the top: go to wing 4 and tap a room twice within 100 ms. The room picked is the one tapped, and the map's place on the screen did not change.
  - `phone`, 390 × 650, scrolled to the top: after a pick, the room's name and first line of state are above the bottom bar.
  - `phone`, 320 × 568: no sideways overflow in any view; every control at least 44 px; every room of the zoomed wings at least 44 px with the real data.
  - `chrome`, keyboard only: Skip the map, open a wing, pick a room, Escape twice. After each step the focused element is visible and is the one in the Focus table. Hold Enter (`keyboard.down` twice) on a row: one step.
  - All pictures aborted: pick a wing and a room, start a project.
  - On Today, no request to `library-map/`; no request to `dungeons/*.png` or to the old map PNG anywhere in the section.
  - Resize from 390 to 1280 px and back with a room picked: the same room, buttons as the table says.
  - Submit the sheet with a room picked: the stored `characterSheet` record has no new field, and `tomeOfSecrets_schemaVersion` is 25.
- [ ] **Step 6: Run** `npx playwright test e2e/restoration.spec.js e2e/library-map.spec.js e2e/heart-room.spec.js e2e/heart-sprint.spec.js e2e/today.spec.js e2e/phone-sections.spec.js e2e/desktop-sections.spec.js`. Expected: PASS.
- [ ] **Step 7: Commit:** `feat: the Restoration section is a map you can click`

**Accept when:** Review Focus 1, 3 and 5 are each caught by a test when their guard is removed, and nothing from the table "Where everything in today's wing panel goes" is missing.

---

### Task 5: Walking into the Heart, and back

**Files:**
- Modify: `assets/js/page-renderers/libraryRenderer.js`, `assets/css/library-map.css`
- Test: `tests/restorationSection.test.js`, `tests/e2e/heart-enter.spec.js` (new)

`HeartRoomController.js` should need no change. If it does, stop and tell the coordinator why.

**Interfaces — Consumes:** `map.enterHeart()`, `map.reset()`, `map.isMoving()`, `map.focusHeart()` from Task 3; `go()` and the `tos:tabChanged` listener from Task 4; `switchToTab(id, { scroll })`, which dispatches `tos:tabChanged` before it returns.

```js
async function enterHeart() {
    if (map.isMoving()) return;
    ignorePointerClicks();
    if (!await map.enterHeart()) return;       // the player went somewhere else meanwhile
    cameFromHeart = true;
    ignorePointerClicks();                     // before the room is under the finger
    switchToTab('heart', { scroll: false });
    window.scrollTo({ top: 0, behavior: 'instant' }); // nothing may still move when the guard ends
    document.getElementById('main')?.focus({ preventScroll: true });
}
```

- **Leaving Restoration, for whatever reason, calls `map.reset()`.** That cancels an entrance and means the map is never found zoomed in or dark.
- **Returning:** focus counts as lost when `document.activeElement` is `body` or lies in a panel that is not `.active`. Then focus the Heart if `cameFromHeart`, otherwise the panel's heading, both without scrolling. Clear `cameFromHeart` on every return. Do nothing on the page's first load. A nav link focuses `#main` right after this, which is right and wins.
- The room already fades in over 1 second from the same dark color (`.heart-theme`), so it needs no fade of its own.
- The place stays as it was, so Back shows the wing the player had picked.

- [ ] **Step 1: Write the failing Jest tests.**

```js
test('the Heart opens the room after the zoom, not before', async () => { /* */ });
test('leaving during the zoom cancels it: the player stays where they went', async () => { /* */ });
test('two presses on the Heart enter once', async () => { /* one history entry */ });
test('a save change during the zoom does not cancel it', async () => { /* */ });
test('returning focuses the Heart only after entering by the map', () => { /* and not after a nav link, nor on first load */ });
```

- [ ] **Step 2: Run** `npm test -- restorationSection`. Expected: FAIL.
- [ ] **Step 3: Implement,** then run it again. Expected: PASS.
- [ ] **Step 4: Write the browser tests** in `heart-enter.spec.js`, with `seed` and `serveArt` from `helpers/heartRoom.js` and a fixed clock where a sprint is used.
  - Tap the Heart: `#heart`, the room is visible, the page is at the top. Browser Back: `#restoration`, the map is whole, not dark, at the old scroll position, and the Heart has focus. Forward: the room again.
  - Double tap the Heart, 100 ms and 400 ms apart, in four saves: nothing going on; a sprint running; a finished sprint waiting; two repairs waiting. Then check that no sprint started or ended, nothing opened, Skip was not pressed, and the setup is unchanged. To make it a real test, first measure where Start reading, End early, Read again, Decorate and Skip appear, and place the map with a test style so that the Heart lies on that button.
  - `phone`: taps every 100 ms for 2 seconds on the Heart: still only entered.
  - Go Back 200 ms into the zoom: the previous section stays, also 2 seconds later, and the map is whole on return.
  - Zoomed on wing 3 (`phone`): the Heart's visible edge does nothing when tapped. Whole library, then the Heart: enters.
  - All pictures aborted, and the map's picture held: entering works.
  - Reduced motion: entered at once, and a double tap still presses nothing.
  - Each row of "What is going on in the room": go to the map and back by the Heart, and see the last column. For waiting repairs, leave after the first has played: the rest play once.
  - `#heart` opened directly, then Back to Restoration: the whole library. Reload in `#heart` and in a zoomed wing: the room, and the whole library.
  - `chrome`: enter with Enter held down: no button in the room is pressed.
- [ ] **Step 5: Run** `npx playwright test e2e/heart-enter.spec.js e2e/restoration.spec.js e2e/heart-room.spec.js e2e/heart-sprint.spec.js e2e/heart-decorate.spec.js e2e/sprint-entry.spec.js`. Expected: PASS.
- [ ] **Step 6: Commit:** `feat: walk into the Heart of the Library from the map`

**Accept when:** Review Focus 2 and 4 are each caught by a test when their guard is removed.

---

### Task 6: Real pictures, by eye and online

**Files:**
- Modify: `scripts/heart-art/README.md`, `project-docs/EXTENDING-THE-CODEBASE.md`, `AGENTS.md`
- Test: the whole Jest and Playwright suites

- [ ] **Step 1: Bring in the 22 pictures** from Task 2 into this checkout's git-ignored `assets/images/library-map/v1/`, and the room's 79 into `assets/images/heart/v1/` as the README says.
- [ ] **Step 2: Serve from disk,** on port 4001:

  `docker compose -p tos-map-6 run --rm -p 4001:4000 jekyll bundle exec jekyll serve --config _config.yml --host 0.0.0.0 --port 4000 --force_polling`
- [ ] **Step 3: Look,** in the real page, at 1280 × 800, 390 × 844 and 320 × 568. The map has one look; the room has two themes, so enter the Heart in both.
  - Four saves: empty; some rooms of each wing cleared; wing 2 open with one project done and one in progress; everything restored.
  - The whole map, every wing zoomed on the phone, a locked and a cleared room picked, all six wing views.
  - Locked rooms are clearly darker than cleared ones, and the painted wing names stay readable.
  - Five moments of the zoom into the Heart, and the room's fade after it: no flash of light between the two.
  - The zoom with Chrome's processor slowed 4 times at phone size. If it stutters visibly, report it with a recording; do not redesign here.
  - No picture at all.

  Save contact sheets outside the repository and give their path to the coordinator for the maintainer.
- [ ] **Step 4: Update the docs.** README: `export_map.py`, `draw_map_outlines.py`, the 22 files, and that a changed picture needs a new folder. EXTENDING: a section on the map: the three files that draw it, the place, how to change an outline, and that a new dungeon room needs an outline and a small card or `validate-data` fails. AGENTS.md: add `libraryMap.json` to the data file list.
- [ ] **Step 5: STOP: ask the maintainer before uploading.** The upload is public and cached for a year. List the 22 files, their sizes and the target folder `library-map/v1/`. They run it, or say yes to it being run on their machine.
- [ ] **Step 6: Upload,** once per file, from a `docker compose run --rm dev` shell in `/workspace`:

  ```bash
  supabase storage cp assets/images/library-map/v1/<name>.webp ss:///tome-of-secrets-images/library-map/v1/<name>.webp \
    --remote --experimental --yes --cache-control "max-age=31536000"
  ```

  `KeyAlreadyExists` means stop and report; do not remove anything. Leave the old PNGs online: the quest cards still use the dungeon ones, and pages open during the release still use the old map.
- [ ] **Step 7: Check all 22 online** with a real download, not `curl -I`, which reports the wrong cache header: `curl -s -o <file> -D - <images_cdn_base>/library-map/v1/map.webp`. Expected: `200`, `image/webp`, `max-age=31536000`, and the same checksum as the local file. Then open the local site **with** `_config.supabase.yml` and see the map and a card from the bucket.
- [ ] **Step 8: Run everything:** `npm test`, `npm run validate-data`, then `npm run test:e2e` with the lock held. Expected: no failures, and more passes than the baseline.
- [ ] **Step 9: Confirm the branch adds no art:** `git diff --name-only origin/main | grep -iE '\.(png|jpe?g|webp|gif)$'` prints nothing.
- [ ] **Step 10: Commit** `docs: the library map and its pictures`. Review the whole branch and fix what it finds. The PR notes that **the upload must be done before merging**, links the decisions above, and lists what was not tested: Safari, Firefox, a real phone, a screen reader, sync against the real cloud. Blending inside an svg and double taps differ most between browsers, so ask the maintainer to open the map once on their phone, zoom into a wing and enter the Heart.

**Accept when:** the maintainer has seen the contact sheets, the 22 files answer online, and both suites pass.

## Follow-ups on issue #234

- **Fixed here:** the Heart wing is named in two places (Task 1).
- **New, for the coordinator to add:** the quest cards and the deck still load the 7 to 15 MB dungeon pictures; the small copies could serve them too.
- **Left, on purpose:** everything else on the list. The items about Decorate, sprints, masks, quest editing and the deck controller do not touch the files of this stage. "Not tested" stays open: no task here can cover a real phone, Safari, Firefox, a screen reader or the real cloud.

## Known limits, accepted

- On the phone, Back from a zoomed wing leaves the map. After a reload the map starts at the whole library.
- While the phone is zoomed in, rooms of other wings at the edge do nothing when tapped.
- If a wing locks again (a completed dungeon quest was deleted), its projects and their "Completed with" lines are hidden until it is cleared again, as today. A project already in Quests can still be finished there.
- For half a second after a press that changes the screen, taps and clicks are ignored, also on desktop. Keys are not.
- On the phone there can be empty space below a short room view. It is what keeps the map from jumping.
- On screens just over 768 px wide the smallest rooms in the picture can be under 44 px. The list has full-size buttons for all of them.
- With no picture the outlines have no names on them; the bar and the list name what is picked.
- Another tab's changes show on the map after the next change or reload in this tab, as today.
- The picture has a small white star in its lower right corner, from the tool that made it. It is there today and stays.
- Not tested: Safari, Firefox, a real phone, a screen reader, sync against the real cloud.
