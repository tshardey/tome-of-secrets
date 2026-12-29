# Heart of the Library, Stage 4: The Clickable Map — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Restoration section's banner picture and wing cards into one map you can click, on which every room is visibly locked, in ruins or restored, and from which you can walk into the Heart of the Library.

**Architecture:** One piece of state, the *place* (which wing and which room are picked), is held in memory by the Restoration section. A pure view model turns the place and the save into a description. Two components draw it: `LibraryMap` (the painted map, its room pieces, the outlines, the zoom) and `LibraryPanel` (the same wings and rooms as ordinary buttons, plus the details and projects). The section decides what a press does. The room stays its own section at `#heart`.

**Tech Stack:** Jekyll, vanilla ES modules, stacked pictures with CSS filters and transforms, inline SVG, Jest + jsdom, Playwright, Python for the map's data file, Supabase Storage.

**Spec:** `docs/superpowers/specs/2026-12-26-heart-of-the-library-design.md` (step 4 of its "Suggested order"; sections 1, 2, 3, 8 and 10 matter most). **Where this plan and the spec differ, this plan wins.** The mockup's map (`docs/superpowers/mockups/heart-of-the-library/`) shows the old picture; use nothing from it.

**Revised 2026-12-28** for the new map art. The first version of this plan (commit `8d98630`) was written for the old picture.

**Not in this stage:** interiors for other wings; new ways to unlock a wing or room; any change to XP, dollars, blueprints, quests or costs; new art; the older room picture on Environment; everything under the spec's "Later ideas".

## Decided by the maintainer (2026-12-28)

- **The map and a list beside it replace the six wing cards and the panel that slides over the page.** The list starts as six wing rows. A picked wing shows today's detail: genres, theme, rooms, and project cards with cost, prompt, reward, "Completed with" and "Add to Quest Tracker". A picked room shows its details. A locked wing can now be opened to see its rooms and progress, with its projects hidden.
- **Three looks per room, each with its own art.** *Locked*: the ruined art in gray, with a lock drawn by the page, until one of the room's quests is in the tracker or finished. *Ruined*: from then until the room is cleared. *Restored*: as soon as it is cleared (`checkRoomCompletion`), whatever the rest of its wing looks like. A room needs this meaning of "unlocked" of its own, because a *wing* opens only when all its rooms are cleared. No game rule changes, and a wing's projects stay hidden until all its rooms are cleared.
- **The Heart on the map is ruined until all its repairs are finished and the room has shown them, then restored.** It is never locked.
- **The hallways change too, wing by wing.** They are cut into the pieces of art round 4, each belonging to one wing. A piece is gray, without a lock icon, while every room of its wing is locked; ruined once any of them is unlocked; restored when all are cleared. The entrance hall follows the Heart: ruined until the Heart is restored on the map, never gray.
- **The room art is finished as it is.** The Grand Gallery and the Throne Room are ruined enough.
- One tap on the Heart walks straight into the room, on the phone too.
- While the phone is zoomed in on a wing, its Back button may leave the map.
- The map starts at the whole library after a reload, and keeps your wing while you visit other sections. Nothing new is saved.
- On a computer the map stays still when you click a room. **On a touch tablet it zooms to the wing first,** as on the phone, because the smallest rooms would be about 26 px high there.
- **On a computer a picked room shows an enlarged view of its own piece of the map,** not its dungeon card, so no cards are uploaded. On the phone the zoomed map already shows it large.
- **Round 2, changed by the maintainer after seeing the page (coordinator, 2026-12-29). Where this plan says otherwise below, this is what was built:**
  - **The list and details go below the map at every width,** not beside it ("it's making the image too small with it on the side"). From 1200 px the map is `min(100%, max(600px, (100vh - 304px) * 4 / 3))` wide: as large as fits with the whole map and the panel's heading in the window, never under 600 px. That gives 661 x 496 at 1280 x 800 (was 518 x 389), 795 x 596 at 1440 x 900, 1035 x 776 at 1920 x 1080. The title, the progress and "Enter the room" share one row from 1200 px. The panel uses two or three columns, and its minimum height (`100vh - 340px`) keeps the map still. 769 to 1199 px and phones are unchanged. The lowest rooms are about 42 px high at 1280 x 800.
  - **A project you cannot afford says so on its button:** "Not enough blueprints", "You need N more", dashed and flat, `aria-disabled` (not `disabled`), and a press still brings the message.
  - **Hallway pieces meet in torn edges,** made in the export's masks (`TEARS` in `ring_map.py`, one ragged line per joint used by both pieces, fade 2.5 px instead of 8). No generated art. 12 hallway pictures and the data file changed; the upload is 57 pictures, 1,538,682 bytes.
  - **The list shows names only;** the old room and wing numbers are not wanted.
- **The map has no names painted on it.** The name shows in the line above when you point at or pick a room, and the list has every name.
- A locked room's picture is shown grayed out.
- Only a tap on the Heart in the picture plays the zoom and fade. The "Enter the room" links go at once.
- Small pictures may go online in a new folder. You will still be asked, with the list, before the upload.

## Still open: the upload

**May the new pictures go online: 45 for the rooms (1.41 MB) and 12 or 14 for the hallways?** Recommended: yes. The coordinator asks this at Task 6, after the maintainer has seen the real page. Nothing is uploaded before that, and Tasks 1 to 5 do not wait for it.

*(planner's call)* in the tasks marks small choices of the plan's own.

**Generated art: none in the tasks below.** The room art is finished. The hallway pieces are being made in a separate art round (round 4).

## Global Constraints

- No art in the repository, which is public: no `.webp`, `.png`, `.jpg` or base64 pictures in any commit.
- The art lies in the maintainer's main checkout, `C:/Users/tierr/Github/tome-of-secrets/.superpowers/heart-of-the-library/map/`. Read and copy from it; **change nothing there.** It is the only copy.
- No framework and no build step beyond `node scripts/generate-data.js`.
- **Add no new game rules.** "Cleared" is `checkRoomCompletion`, wing progress is `getWingProgress`, both in `assets/js/restoration/wingProgress.js`. A wing is locked when it is neither `alwaysAccessible` nor `isReadyForRestoration`, as today.
- **A locked wing never shows its projects,** only its name, genres, theme, rooms and counts.
- Projects start only through `startRestorationProject`. Never call `RestorationController.completeRestorationProject`.
- No new saved state. The save version stays 25: the three looks are worked out from quests and `shownRepairs`, which are already saved. Do not add a storage key.
- The room keeps its section and its URL, `character-sheet.html#heart`. `tabs.js`, `shellNav.js` and `_data/navigation.yml` do not change.
- ADR-003 does not apply: the map only shows things.
- The map, picking a room, starting a project and entering the Heart must all work when every picture fails or is slow.
- **The section sits inside `<form id="character-sheet">`.** Every button needs `type="button"`, and no control may have an `id`: the form saves every field with one, and it would reach the cloud save.
- Escape everything that reaches `innerHTML` with `escapeHtml`, or use `textContent`.
- 44 px targets (measure with 0.5 px tolerance); phone breakpoint 768 px (`PHONE_QUERY` in `shellNav.js`); check widths of 320 to 390 px and heights of 650 px and less; nothing may need hover. Existing Dark Academia colors and fonts (Lora, Source Serif Pro).
- `prefers-reduced-motion` switches zooms and fades to instant.
- Run everything in Docker from your own checkout: `docker compose -p <your-project> run --rm dev npm test -- <file>`. Its working directory is `tests/`. Playwright: the same with `npx playwright test e2e/<file>`.
- **One Playwright container at a time, across all workers.** Before any Playwright run, `mkdir C:/Users/tierr/orca/workspaces/tome-of-secrets/.playwright-lock`; if that fails, another worker has it, so wait. `rmdir` it afterwards, also when the run fails. Never remove it when you do not hold it. Jest needs no lock.
- Each task needs Jest **and** Playwright coverage, except Task 1, which has no page code. Playwright runs on both projects, `chrome` and `phone`, unless a case says otherwise. Focus and layout need browser tests: jsdom lays nothing out and does not blur a hidden element.
- Work on a branch cut from `feature/heart-map`. The coordinator merges into it and opens one PR; the maintainer merges that. Never commit to or push `main`. No `Co-Authored-By` trailer.
- **Do not edit this plan while building.** Report a newly found limit to the coordinator, who adds it.
- A separate reviewer checks each task, and the whole branch before handoff (AGENTS.md).

## Review Focus

The reviewer must try these, and also break the code on purpose (remove a guard, flip a comparison) to prove a test fails.

1. **A double tap on the phone's whole map.** Expected: it zooms to the wing and picks no room, although a room is now under the finger. *Guard:* `ignorePointerClicks()` when a zoom starts, and `LibraryMap` ignores presses until the zoom has ended, which on a slow phone can be later than 500 ms. *Tasks 2, 3*
2. **A double tap on the Heart,** also with a sprint running, a finished sprint waiting or a repair to play. Expected: you enter, and no button in the room is pressed. *Guard:* `ignorePointerClicks()` at the start of the zoom, again just before the section changes, and the one `HeartRoomController` already does on arrival. *Task 4*
3. **The page gets shorter under the finger.** Going from a long wing to a short room can make the browser pull the page up, so the second tap lands on another room. Expected: the map holds still, or the second tap is ignored. *Guard:* a minimum height for the panel, and `ignorePointerClicks()` whenever the map moved on the screen. *Task 3*
4. **You leave while the map is zooming into the Heart** (Back, or a keyboard shortcut to another link). Expected: you stay where you went, you are not pulled into the room, and the map is whole when you return. *Tasks 2, 4*
5. **A wing locks again while it is open,** because a completed quest was deleted or a cloud save arrived. Expected: its projects disappear at once, focus stays in the panel, nothing can be started, and the room's look follows. *Task 3*
6. **A room's piece, or the base, fails, takes longer than 8 seconds, or arrives in the middle of a zoom.** Expected: outlines, locks, list and entering work the whole time, a late piece appears in the right position, and a failed one is not requested again until the section is next opened. *Task 2*
7. **Pieces out of line with the walls.** At any frame width and zoom, a piece lies exactly over its room. This breaks if someone positions pieces in percent: see "Why the stack has a fixed size". *Task 2*

## Order, and running workers in parallel

**Before wave 1, the coordinator** cuts `feature/heart-map` from `main`, merges this plan's branch, and merges **`tshardey/heart-map-art`** (commit `c63907a`) into it. That branch holds the art scripts only: `sketch_map.py`, `ring_map.py`, `export_map.py`, `prompts.py` and a README section, no pictures and no page code. It merges without conflict (checked) and reaches `main` in this stage's PR. Nobody but its author has checked its two new scripts, so the reviewer of Task 1 reads them as well. Art round 4, the hallways, adds a commit to the same branch; merge it again before Task 5.

| Wave | Tasks | Why |
|---|---|---|
| 1 | **1** and **2** together | No shared files. Task 2 draws a view written by hand in its tests. |
| 2 | **3**, after both | Puts both on the page |
| 3 | **4**, after 3 | Edits the same file, `libraryRenderer.js` |
| any | **5**, the hallway pieces, after 1 and 2, **once art round 4 is finished** | Touches only the data, its script and tests, so it can run beside 3 or 4 |
| 4 | **6**, after all | Real pictures, upload, whole suite |

**Do not hold up Tasks 1 to 4 for the hallways.** Their rule is built in Task 1. Until Task 5 brings the pieces, every hallway shows the base, and everything works.

- Each parallel worker gets its own worktree, branch and Docker project name (`tos-map-1`, `tos-map-2`, …). In a shared checkout only one agent may run git.
- `data.json-exports.js` is git-ignored and made when the container starts. After editing JSON in a running container, run `node scripts/generate-data.js` from the repository root.
- Baseline on `main` at `10d5328`: Jest 4227 pass, 1 skip (164 suites); `validate-data` clean; e2e 629 pass, 101 skip. Only the coordinator runs the whole e2e suite, after each wave.
- Give every worker this document down to the end of "How it behaves", their own task and the spec.

## Files

| File | Responsibility | Task |
|---|---|---|
| `scripts/heart-art/make_library_map_json.py` (new) | Turns the art's JSON into the page's data file | 1 |
| `assets/data/libraryMap.json` (new, made by that script) | Outlines, boxes, lock places, hallways, picture names | 1 |
| `scripts/validateLibraryMap.js` (new), `scripts/validate-data.js`, `scripts/generate-data.js`, `character-sheet/data.js`, `.gitignore` | Checks and exports it; keeps the pictures out of git | 1 |
| `assets/js/restoration/heartWing.js` (new) | The one place that knows which wing is the Heart (issue #234) | 1 |
| `assets/js/viewModels/libraryMapViewModel.js` (new) | Pure: from save and place to what is shown | 1 |
| `assets/js/restoration/mapLooks.js` (new) | The one place that decides locked, ruined or restored, for rooms, hallways and the Heart | 1 |
| `assets/js/components/LibraryMap.js`, `assets/js/utils/mapGeometry.js`, `assets/css/library-map.css` (all new), `_layouts/default.html` | Pictures, outlines, zoom | 2 |
| `assets/js/components/LibraryPanel.js` (new), `page-renderers/libraryRenderer.js`, `tabs/restoration.html`, `library.css` | The list, the details, and the section that joins all parts | 3 |
| `libraryRenderer.js` | Entering the Heart and coming back | 4 |
| `scripts/heart-art/README.md`, `EXTENDING-THE-CODEBASE.md`, `AGENTS.md` | Docs | 6 |

## The art

A top-down map of one building: the Heart in the middle, a hallway around it, an entrance hall from below, a side hall on the left, and the 21 rooms in wing blocks sharing walls. Reports and contact sheets: `C:/Users/tierr/AppData/Roaming/orca/chat-scratch/25fc43c97345a3833be10169f4f3056c/map-art-round3/`. **Look at `3-three-players.jpg` before you start.** The files are in `map/export/`:

| File | What it is |
|---|---|
| `map-base.webp` | 2048 × 1536, 530,812 bytes. The whole map with **every room in ruins**. |
| `room-<number>-restored.webp`, `room-<number>-ruined.webp`, for 1 to 21 | One room's floor, transparent outside, soft at the edge. Restored: 294,394 bytes together; ruined: 440,182. |
| `room-heart-restored.webp`, `room-heart-ruined.webp` | The same for the Heart: 67,174 and 81,208 bytes |
| `map-ring-rooms.json` | Per room: id, name, wing, outline, box and center in percent; plus hallways and 30 doors |
| `hall-<name>-restored.webp`, `hall-<name>-ruined.webp` | **Art round 4, finished 2026-12-28:** six pieces of hallway (no `hall-spire`), 96,530 bytes together. It replaced `map-base.webp` (now 541,642 bytes, hallways ruined too) and the `halls` part of the JSON (`id`, `wing`, `polygon`, `box`, `images`). The 44 room pieces are unchanged, byte for byte. Report: `…/map-art-round4/REPORT.md`. The round 3 export is kept in `map-backup-2026-12-28/export/`. |

45 pictures, 1,413,770 bytes; the hallway pieces come on top. Checked for this plan on 2026-12-28 against `dungeonRooms.json` and `wings.json`: every room is there once, with the right name and wing; no two outlines and no two boxes overlap; no outline reaches into a hallway; every outline lies inside its box; every center lies inside its outline. (The art report says boxes overlap. In this export they do not, but still use outlines for presses.)

### The looks

| Look | When | Drawn as |
|---|---|---|
| **Locked** | Not cleared, and none of its quests is active or finished | The room's ruined piece over the base, with the CSS filter `grayscale(1) brightness(.5)`, and a lock at the room's center |
| **Ruined** | Not cleared, but unlocked: one of its quests is active or finished | Nothing: the base already shows it |
| **Restored** | `checkRoomCompletion(number).isCompleted`, also while its wing is still locked | The room's restored piece over the base |
| **The Heart** | Ruined or restored, never locked | As above, always with a gold outline and the word **Enter** |

- The Heart is restored when every project of the Heart wing is in `StateAdapter.getRepairsInRoom()`. The Decorate unlocks count the same way, so the map never gets ahead of the room.
- A trial of the filter over the real pieces reads clearly as locked. Task 6 settles the last touch by eye.
- **A wing whose projects are all done gets no mark on the map** *(planner's call)*. The list says "Restored". Another sign over the art would compete with the locks.
- **While a piece is loading, or when it failed,** the base's ruined floor shows. The lock is drawn by the page, so it is there from the start. Names, list and presses do not depend on any picture.
- **When a room changes look while the map is on screen,** the old look stays until the new piece has loaded, then it fades in over .5 s.

**What loads, and when.** Nothing until the Restoration section is open. Then the base, and only the pieces the save needs: for a new player 28 files, 1.04 MB: the base, 21 ruined room pieces shown gray, and 6 hallway pieces (5 gray, the entrance ruined); for a finished library 23 files, 892 KB, and 6 or 7 restored hallway pieces. A piece is requested the first time its look is needed. A failed one is requested once more each time the section is opened, and never on a redraw, so it cannot loop.

### The hallways

Brief of art round 4, with the reasons for its cuts: `C:/Users/tierr/AppData/Roaming/orca/chat-scratch/25fc43c97345a3833be10169f4f3056c/map-art-round4.md`. **Its report decides** where it differs from this table.

| Piece | What it is | Follows |
|---|---|---|
| `hall-north` | The ring's top side with both top corners | Scholarly Archives |
| `hall-east` | The ring's right side | Heart's Gallery |
| `hall-west` | The ring's left side, and the side hall to the Spire | Innovation Spire |
| `hall-spire` | Only if the art makes the side hall a piece of its own | Innovation Spire |
| `hall-south-west` | The left half of the ring's bottom side, with its corner | Enchanted Realm |
| `hall-south-east` | The right half of the bottom side, with its corner | Shadow Quarter |
| `hall-entrance` | The entrance hall, down to the steps | The Heart |

| Look | A wing's hallway | The entrance hall | Drawn as |
|---|---|---|---|
| Locked | None of the wing's rooms is unlocked or cleared | Never | The ruined piece in the rooms' gray filter, **no lock** |
| Ruined | At least one of its rooms is unlocked or cleared, not all cleared | The Heart is ruined on the map | Nothing: the base shows it |
| Restored | All its rooms are cleared | The Heart is restored on the map | The restored piece over the base |

- They are drawn like room pieces, with the same fade, and the ruined base shows when a piece fails. **Corrected after art round 4 (coordinator, 2026-12-28):** the stack is the base, then the room pieces, then the hallway pieces **in the data file's order**, because each hallway piece reaches about 7 px over its neighbor and fades out there. **Every hallway always lays a piece**, the ruined one too (ruined piece for ruined and locked, with the gray filter on the piece itself when locked; restored piece when restored); otherwise the fade at a joint is one-sided. That is 6 small files more for every player. The outdoor steps belong to no piece.
- The hallway piece owns the doorway floor on its side of a door, the room piece the other side; the door leaf is the base's.
- They have no name the player sees, take no presses, never get a lock, and are unknown to screen readers.
- Nothing new is saved: the looks follow from the rooms' looks.

### Why the stack has a fixed size

Lay everything out at the art's own size, 2048 × 1536 CSS pixels with whole-number boxes, and scale that one element down with a transform. **Do not place pieces in percent of the frame.** Chrome rounds an `<img>`'s position to whole screen pixels *before* it applies the zoom, so percentages push pieces off their walls.

Measured in Chrome on 2026-12-28: all 22 ruined pieces over the ruined base, 320 px wide at 3× density, compared with the bare base. Share of pixels off by more than 32 of 255:

| | Whole map | Zoomed to a wing |
|---|---|---|
| Percent | 0.062% | 0.209% |
| Fixed size, scaled | 0.005% | 0.000% |

### Sizes on a phone

Rooms are far too small in the whole map: at 320 px the Hall of Whispers, the Neglected Archives and the Endless Corridor are 20 px high. In today's layout a picture in this section is only 215 to 230 px wide on a 320 px phone, and then **not even the zoom is enough.** So on the phone the map runs from edge to edge. With that, and a zoom that fills 96% of the frame, every room reaches 44 px both ways:

| Wing | Zoom | What the frame shows | Smallest room at 320 px wide | Frame width needed |
|---|---|---|---|---|
| Scholarly Archives | 1.80 | The row across the top, and the upper two thirds of the Heart below it | Author's Study, 57 × 80 | 247 px |
| Heart's Gallery | 2.19 | The block at the right, and the Heart's right part | The Stage, 76 × 87 | 185 px |
| Innovation Spire | 2.19 | The block at the left with its side hall, and the Heart's left edge | The Laboratory, 69 × 104 | 203 px |
| Enchanted Realm | 2.20 | The block at the lower left, and the lower rooms of the Spire | **Endless Corridor, 197 × 45** | **312 px** |
| Shadow Quarter | 2.26 | The block at the lower right, and the lower half of the Gallery | Hall of Whispers, 141 × 46 | 303 px |
| Heart | 3.11 | The Heart and the hallway around it | The Heart, 288 × 230 | 62 px |

In the whole map at 320 px the wing blocks are 83 to 171 px wide and at least 49 px high, and the Heart is 93 × 74, so the first tap has room as well.

**On a computer** the map is about 510 px wide at a window of 1280 px, beside the panel, and the lowest rooms are about 32 px high. That is enough for a mouse; the list has 44 px buttons for everything.

## How it behaves

**The place** is `{ wingId: string|null, roomNumber: string|null }`: the whole library, a wing, or a room in a wing. Only `libraryRenderer.js` holds it. It survives visits to other sections and is gone after a reload.

**Two separate questions decide how the section looks:**
- **Does the map zoom?** Yes when `(max-width: 768px), (pointer: coarse)` matches: phones, and touch tablets. Below, "zooming map".
- **Where is the panel?** Beside the map from 1200 px (`minmax(0, 1.5fr) minmax(300px, 1fr)`, like the room), below it on anything narrower. With the site's menu open, a window of 1024 px leaves only 613 px for both.

**Layout.** Title row ("Library Restoration", the existing "Enter the room" link) and the progress lines and bar come first. Below them is a bar, always 44 px high, with **Whole library** and one line of text; then the map; then the panel. The map is not pinned. On the phone the title row stays one row, so that at 390 × 650, with the map scrolled to the top, a picked room's name and state are visible under it.

**Edge to edge on the phone:** the page's own margins there are 45 px on each side (29 px from the shell, 16 px from `.library-page`; measured), so `margin-inline: -45px` on the frame, not `100vw`, which causes sideways scrolling wherever a scroll bar takes space. None of the elements around it clips.

| Press | Zooming map | Map that stays still |
|---|---|---|
| A wing or room in the whole map | Zooms to the wing; the panel shows the wing | Picks that room; the map does not move |
| A room of the zoomed wing | Picks the room | (no zoom) |
| Another wing's rooms while zoomed | Nothing: they are not buttons then | (no zoom) |
| A hallway, a wall, the night outside | Nothing with a mouse. With a finger on the whole map the browser moves a near miss (about 10 to 20 px) to the nearest button, so a tap on a narrow hallway can zoom to the wing beside it. **It never enters the Heart:** a press that went down outside the Heart is refused. | Nothing |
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
| Repairs are waiting or half played | The projects already say Completed; the Heart still looks ruined | The rest play |
| The fifth repair has played | The Heart changes to restored | — |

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
- Create: `scripts/heart-art/make_library_map_json.py`, `assets/data/libraryMap.json`, `scripts/validateLibraryMap.js`, `assets/js/restoration/heartWing.js`, `assets/js/restoration/mapLooks.js`, `assets/js/viewModels/libraryMapViewModel.js`
- Modify: `scripts/generate-data.js`, `scripts/validate-data.js`, `assets/js/character-sheet/data.js`, `assets/js/viewModels/heartRoomViewModel.js`, `assets/js/services/decorRules.js`, `assets/js/page-renderers/libraryRenderer.js` (its import only), `.gitignore` (add `/assets/images/library-map/`)
- Test: `tests/libraryMapData.test.js`, `tests/libraryMapViewModel.test.js` (both new)

**The data file** *(planner's call: its own file, not part of `heartRoom.json`)*, with every number in pixels of the 2048 × 1536 map:

```json
{
  "imageBase": "assets/images/library-map/v1/",
  "size": [2048, 1536],
  "base": "map-base",
  "heart": { "outline": [[847.9, 519.0], …], "box": [717, 509, 615, 495], "center": [1024.4, 756.2] },
  "rooms": {
    "1": { "outline": [[…]], "box": [left, top, width, height], "center": [x, y] }
  },
  "halls": {
    "hall-north": { "wing": "scholarly-archives", "outline": [[x, y], …], "box": [left, top, width, height] }
  }
}
```

`rooms` is keyed by the room numbers of `dungeonRooms.json`. Names and wings are **not** repeated there; the script and the validator check them. Picture names follow from the key: `room-<number>-ruined`, `room-<number>-restored`, `room-heart-…`. `halls` is keyed by the piece's id, which is also its picture's name (`hall-north-ruined`). `wing` is the wing's `id` in `wings.json`. **Until art round 4 is in, `halls` is `{}`.**

**Interfaces — Consumes:** `wingsData` as `RestorationController.getLibraryState()` returns it: by wing id, each `{ id, name, genres, theme, colorPalette, alwaysAccessible, progress, projects, isComplete, isReadyForRestoration }`, where `progress` is the result of `getWingProgress`. `checkRoomCompletionStatus(roomNumber, completedQuests, activeQuests)` in `services/DungeonDeckService.js`, whose `challengeActive` and `activeEncounters` already recognize a room's active quests, old ones included; do not write a second matcher.

**Interfaces — Produces:**

```js
// heartWing.js: replaces HEART_WING_ID in heartRoomViewModel.js and 'heart-of-library' in decorRules.js
export const HEART_WING_ID;                       // the key in wings.json whose id is 'heart-of-library'
export function isHeartProject(projectId): boolean

// mapLooks.js (pure): every rule about looks, in one place
export function isUnlocked(roomNumber, { completedQuests, activeQuests }): boolean     // one of its quests is active or finished
export function roomLook(roomNumber, { completedQuests, activeQuests, isCleared }): 'locked' | 'ruined' | 'restored'
export function heartLook(heartProjectIds, repairsInRoom): 'ruined' | 'restored'
export function hallLook(hall, { roomLooksOfWing, heartLook }): 'locked' | 'ruined' | 'restored'

// scripts/validateLibraryMap.js
export function validateLibraryMap(libraryMap, { dungeonRooms }): string[]

// libraryMapViewModel.js
export const WHOLE_LIBRARY = Object.freeze({ wingId: null, roomNumber: null });
export function createLibraryMapViewModel({ wingsData, place, blueprints, activeQuests, completedQuests, repairsInRoom, getBook }): LibraryView

/** LibraryView:
 * { place,                         // cleaned: an unknown wing or room, or a room of another wing, falls back one level
 *   map: { base: string, size: [number, number] },            // base: path, not yet a URL
 *   heart: { ...Shape, look: 'ruined' | 'restored', label },  // 'Heart of the Library, open to enter'
 *   halls: [{ id, look, box: [left, top, width, height], pieces: { ruined: string, restored: string } }],
 *   wings: [Wing] }                // the Heart first, then 1 to 5
 * Shape: { outline: [[x, y]], box: [left, top, width, height], center: [x, y],
 *   pieces: { ruined: string, restored: string } }            // paths
 * Wing: { id, name, genres: string[], theme, colors: { primary, accent }, isHeart, isLocked, isRestored,
 *   cleared, totalRooms, projectsDone, projectsTotal,
 *   label,                         // "Heart's Gallery, locked, 2 of 4 rooms cleared"
 *   rooms: [Room], projects: [Project] | null }               // null while the wing is locked
 * Room: { ...Shape, number, name, wingId, look: 'locked' | 'ruined' | 'restored',
 *   challengeDone, encountersDone, stateText,
 *   label }                        // "The Ballroom, Heart's Gallery, locked" / "in ruins" / "restored"
 * Project: { id, name, cost, description, completionPrompt, rewardText,
 *   state: 'completed' | 'in-progress' | 'ready' | 'short',
 *   completedWith: { title, author } | null }
 */
```

`stateText`, exactly:

| Room | Text |
|---|---|
| Locked | `Locked. Draw this room from the dungeon deck to unlock it.` |
| A quest is active, nothing finished | `In ruins. Finish the room's challenge and one encounter to restore it.` |
| Challenge done, no encounter | `In ruins. The challenge is done. Finish one encounter here to restore the room.` |
| Encounter done, challenge not | `In ruins. An encounter is done. Finish the room's challenge to restore it.` |
| Cleared, wing locked | `Restored. Clear the rest of the wing to start its restoration projects.` |
| Cleared, wing open | `Restored. This wing's restoration projects are open.` |

- **The Author's Study (room 8) has no encounters** and is cleared by its challenge alone. In ruins it says `In ruins. Finish the room's challenge to restore it.`
- `isLocked` of a wing is `!alwaysAccessible && !isReadyForRestoration`. Its label says `locked`, `open` or `restored`; the Heart's counts projects instead of rooms. **A wing's lock and a room's lock are different things:** a wing can be locked while three of its rooms are restored.
- The Heart's `look` is `restored` when every project of the Heart wing is in `repairsInRoom`.
- The view model asks `mapLooks.js` for every look and decides none itself.
- A finished project is `completed` even with a leftover active quest. `completedWith` uses `findRestorationQuest` and `questBookName`, as `getCompletedBookInfo` in `libraryRenderer.js` does today.

- [ ] **Step 1: Write the failing tests.**

```js
// libraryMapViewModel.test.js
test('21 rooms and the Heart, each once, in the wing the data says', () => { /* */ });
test('an untouched room is locked', () => { /* */ });
test.each([['its challenge is active'], ['an encounter is active'], ['an old quest without a room number is active'],
    ['its challenge is finished'], ['an encounter is finished']])('a room is in ruins when %s', () => { /* */ });
test('a room is locked again when its only quest is removed', () => { /* */ });
test('a cleared room is restored, although its wing is still locked', () => { /* wing 1, 1 of 4 */ });
test('the Author’s Study is restored by its challenge alone and never asks for an encounter', () => { /* */ });
test('a locked wing has counts and rooms but projects are null', () => { /* wing 1, 2 of 4 cleared */ });
test('the fourth cleared room opens the wing and brings its three projects', () => { /* */ });
test('a restored wing that loses a cleared room is locked again and hides its projects', () => { /* */ });
test('the Heart is open with an empty save and counts its projects', () => { /* '0 of 5 projects restored' in label */ });
test('the Heart is ruined with five projects done and four shown, restored with five shown', () => { /* */ });
test('another wing’s shown repairs do not restore the Heart', () => { /* */ });
describe('hallways, with a hand-written set of pieces', () => {
    test('gray while no room of the wing is unlocked', () => { /* */ });
    test('ruined from the first unlocked room, and still with all but one cleared', () => { /* */ });
    test('restored with the last cleared room, and ruined again when that quest is deleted', () => { /* */ });
    test('two pieces of one wing change together', () => { /* hall-west and hall-spire */ });
    test('the entrance follows the Heart and is never gray', () => { /* empty save: ruined */ });
    test('no hallway has a label, and an empty set is fine', () => { /* */ });
});
test.each([/* the six rows above */])('%s says so', () => { /* stateText */ });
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
    /* a room missing; a room 22; no heart; an outline of two points; a word among the numbers; a box past the edge;
       a box that is not whole pixels; an outline outside its box; a center outside its outline;
       two outlines that overlap; an outline that reaches into a hallway; a missing imageBase;
       hallways: a wing that does not exist, a box past the edge, an outline outside its box, two that overlap */
});
test('the Heart is wing 6, and its five projects are the only Heart projects', () => { /* */ });
```

- [ ] **Step 2: Run** `npm test -- libraryMap`. Expected: FAIL, module not found.
- [ ] **Step 3: Write `make_library_map_json.py`.** `python scripts/heart-art/make_library_map_json.py <folder of map-ring-rooms.json>` writes `assets/data/libraryMap.json`: percent to pixels, `halls` as given (the JSON of art round 3 has only bare outlines there: write `{}` for it), outlines rounded to 0.1, boxes to whole numbers (they are whole in the art; stop if one is more than 0.02 px off). It stops with a clear message if a room's name or wing differs from `dungeonRooms.json` and `wings.json`, if a room is missing or extra, or if a picture's real size differs from its box. It needs pillow only and a `__main__` guard. Run it twice: the file must be the same.
- [ ] **Step 4: Implement the validator.** Overlaps are tested on a grid of 8 px over the map: a grid point inside two outlines, or inside an outline and a hallway (ray casting, Heart included), is an error naming both. Two hallways that overlap are an error too: gray or soft edges laid over each other would show as a patch. If there are hallways at all, every wing must have at least one. Call it from `validateAll()` in `validate-data.js`, as `validateHeartRoom` is.
- [ ] **Step 5: Implement** `heartWing.js`, `mapLooks.js` and the view model. Remove `HEART_WING_ID` from `heartRoomViewModel.js` and update its importers.
- [ ] **Step 6: Run** `npm test -- libraryMap heartRoom decorRules dataContracts restorationSection` and `npm run validate-data`. Expected: PASS, 0 errors.
- [ ] **Step 7: Check the art.** From the main checkout's root, `python <your checkout>/scripts/heart-art/export_map.py --check`, which writes nothing. Expected: `PASSED`. (It needs `numpy` and `opencv-python`; if they are missing, use a Python environment of your own outside both checkouts.)
- [ ] **Step 8: Commit:** `feat: the library map's data and what it shows`

**Accept when:** the validator finds nothing in the real file and every broken copy, and no picture is in the commit.

---

### Task 2: The map itself

**Files:**
- Create: `assets/js/components/LibraryMap.js`, `assets/js/utils/mapGeometry.js`, `assets/css/library-map.css`, `tests/fixtures/libraryMapView.js`
- Modify: `_layouts/default.html` (stylesheet after `library.css`), `tests/e2e/helpers/heartRoom.js` (`serveArt(target, folder = 'heart/v1')`, and let a test give a picture per file name)
- Test: `tests/mapGeometry.test.js`, `tests/libraryMap.test.js`, `tests/e2e/library-map.spec.js` (all new)

**Interfaces — Consumes:** `LibraryView`, the shape under Task 1. **Do not wait for Task 1:** write a `LibraryView` by hand in the fixture, with the 22 outlines and boxes copied from `map-ring-rooms.json` and turned into pixels. Wing 2 is open with all rooms restored; wing 3 has one restored, one ruined and two locked rooms; the rest are locked; the Heart is ruined. Write three hallways by hand, with rectangles from the round 3 JSON that do not touch: `hall-east` restored, `hall-west` ruined, `hall-north` locked.

**Interfaces — Produces:**

```js
// mapGeometry.js (pure)
export function boundsOf(outlines: [number, number][][]): { left, top, right, bottom }
/** Scale and offset, in frame widths, that center `bounds` at `fill` of the frame's tighter side.
 *  With `clamp`, the frame never shows anything beyond the map's edge. */
export function zoomTo(bounds, [width, height], { fill, clamp }): { x: number, y: number, scale: number }

// LibraryMap.js
export function createLibraryMap({ frame, onWing, onRoom, onHeart, onPoint }): {
  open(): void,                     // the section was opened: request failed pictures once more
  show(view: LibraryView, { zooms: boolean, animate?: boolean }): void,  // the first call requests pictures
  enterHeart(): Promise<boolean>,   // true once zoomed in and faded out; false when reset() came first
  reset(): void,                    // end any movement now; back to what show() last asked for, not faded
  isMoving(): boolean,              // a zoom, or entering, has not ended
  focusHeart(): void,
  destroy(): void
}
// onWing(wingId), onRoom(roomNumber), onHeart(): not called while isMoving()
// onPoint(label | null): the mouse or keyboard focus is on a button, or left it
```

**Drawing**
- The frame: `position: relative; overflow: hidden; aspect-ratio: 4 / 3`, background `#121a2b` (the night around the building; take the exact color from the base's corner). Its height never depends on a picture.
- Inside it one stack, `width: 2048px; height: 1536px; transform-origin: 0 0`, holding in this order: the base, the hallway pieces, the room pieces, and one `<svg viewBox="0 0 2048 1536" role="group" aria-label="Library map">` with outlines, locks and buttons.
- The stack's transform is `translate(x, y) scale(frame width / 2048 × zoom)`. Follow the frame's width with a `ResizeObserver` (guard for jsdom, which has none), without animation. Set the scale also as `--map-scale`, so that line widths, locks and the word Enter are divided by it and keep their size on screen.
- **The pictures are `<img>` elements, not SVG `<image>`:** Safari is unreliable with CSS filters inside an svg. Each piece has its box as whole pixels, an empty `alt`, `pointer-events: none`, and no `max-width` from the site's image rules. Only the piece of a locked room or hallway has the filter.
- Do not leave `will-change: transform` on when nothing moves: Chrome then keeps the picture it drew small, and the zoomed map stays blurred.
- **Loading:** set `src`, and add `.on` (a .5 s fade) when it has loaded. A piece leaves when the piece that replaces it has loaded, or at once if the room needs none. If the **base** failed, or has not answered after 8 seconds, add `.library-map--no-art` to the frame; a late base still appears and removes the class. A failed piece changes nothing else.
- No-art look: the night background, rooms filled with `#3a2a20` and a visible gold-brown line, locks as always, and the message `The map's picture didn't load. The outlines and the list still work.` over the bottom edge with `pointer-events: none`.
- **Locks:** a gold padlock on a dark disc at each locked room's `center`, 14 px on screen in the whole map and 22 px when zoomed, `pointer-events: none`, hidden from screen readers (the label says it).
- **The Heart:** a gold outline and the word **Enter** in its lower half, both visible without hover.
- The picked room, a focused or pointed-at one and, on a map that stays still, the rooms of the picked wing get a light line.
- Update elements in place; never rebuild an element that may have focus.

**Buttons**
- Each button is a transparent polygon above its look. Order in the page is the Heart, then wings 1 to 5.
- Map that stays still: the Heart and every room are `role="button" tabindex="0"`, with `data-map-heart` or `data-map-room="<number>"` and the view's `label`. A picked room has `aria-pressed="true"`.
- Zooming map, whole library: the Heart and each **wing** are buttons (`data-map-wing="<id>"`). The rooms inside have no role. A wing's polygons get a transparent line 24 px wide in the art's pixels, which takes presses, so that a tap on the wall between two of its rooms counts.
- Zooming map, zoomed: only the rooms of that wing (or the Heart, if that is the wing) are buttons. The others take no presses and are hidden from screen readers.
- Hallways take no presses and are unknown to screen readers, whatever their look.
- Enter and Space press; a held key presses once.
- The first tab stop is a button that shows only when focused, **Skip the map**, which moves focus to the element with `data-library="heading"`.
- `touch-action: manipulation`, so a double tap does not zoom the browser. Hover styles go inside `@media (hover: hover)`.

**Moving**
- Zooming to a wing uses `fill` .96 with `clamp`, 450 ms.
- **Entering the Heart.** The map is seen from straight above and the room at an angle, so the two must never be seen through each other; that looks like a double exposure. The map moves *in through the lower door*: in 450 ms it grows until the Heart overfills the frame (`fill` 1.5, centered between the door at the bottom and the round table, without `clamp`), so the entrance hall slides away below. From 40% of that time the frame darkens to the room's own dark, `#17202b`, and is fully dark at the end. The room then fades in from the same color, as it already does. So it is a dip to dark, not a cross-fade between two pictures.
- Both movements are shorter than the 500 ms of `ignorePointerClicks`.
- A movement has ended at `transitionend` of `transform`, or after 1 second if that never comes (a hidden page). Set `.is-moving` meanwhile. A `show()` during entering updates looks and labels but does not cancel it.
- With reduced motion, or `animate: false`, everything is instant and `enterHeart()` resolves at once.
- **What must hold still:** the frame's place and size, and the bar above it. Only what is inside the frame moves.

- [ ] **Step 1: Write the failing Jest tests.**

```js
// mapGeometry.test.js
test.each([['1', 1.80], ['2', 2.19], ['3', 2.19], ['4', 2.20], ['5', 2.26]])('wing %s zooms %f times', () => { /* the real outlines */ });
test('with clamp no zoom shows anything beyond the map', () => { /* all six; wings 1 to 5 all touch an edge */ });
test('the Heart at 1.5 fills the frame past its edges', () => { /* */ });
// libraryMap.test.js
test('still map: the Heart and 21 rooms are buttons, no wing is', () => { /* */ });
test('zooming map: six buttons for the whole library, then only the zoomed wing’s rooms', () => { /* Heart + 5; then 4 */ });
test('nothing is requested before the first show', () => { /* */ });
test('requests the base, ruined pieces for locked rooms, restored ones for restored rooms, and no other', () => { /* */ });
test('hallways: pieces under the rooms, no lock, no button; a ruined one requests nothing; a view without any works', () => { /* */ });
test('locks are there before any picture has loaded', () => { /* */ });
test('a room that is unlocked loses its lock and its piece; one that is restored keeps its old look until the new piece loads', () => { /* */ });
test('a failed piece: the room still works, ten redraws ask no more, the next open() asks once', () => { /* */ });
test('no answer for the base in 8 seconds: no-art; a late one clears it', () => { /* fake timers */ });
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
  - **Looks,** with a red base, blue ruined pieces and green restored pieces (build their bytes in the test, as `GREY` is): a pixel beside the lock in a locked room is gray and dark, one in a ruined room red, one in a restored room green, one in the ruined Heart red; the same three colors for the locked, ruined and restored hallway.
  - **In line,** with a white base and solid black pieces, at frame widths of 320, 347 and 390 px, whole and zoomed, at 3× density: each piece's edges in a screenshot lie within 0.4 CSS px of its box. This must fail if the pieces are placed in percent.
  - `phone`: `page.touchscreen.tap` on wing 5 calls `onWing` once and nothing else, although the second tap comes 100 ms later on the same spot.
  - `phone`, processor slowed 6 times through CDP: taps every 100 ms for 1.5 seconds. `onRoom` is never called while the frame has `.is-moving`.
  - `phone`, at frame widths of 320, 360 and 390 px: every room of every zoomed wing is at least 44 px both ways (0.5 px tolerance), and `elementFromPoint` at its `center` finds that room.
  - A tap in the middle of each hallway, and on the night outside, calls nothing, whole and zoomed.
  - The frame's box is the same before, during and after a zoom, and with and without pictures.
  - All pictures aborted; one piece aborted; one piece held until the middle of a zoom: buttons work, and the late piece lies in line.
  - Reduced motion: no transition, and the zoom is complete in the same frame.
  - `chrome`: Tab goes to Skip the map, the Heart, then the rooms, each with a visible line. Skip the map leaves the map in one press.
- [ ] **Step 6: Run** `npx playwright test e2e/library-map.spec.js e2e/heart-room.spec.js`. Expected: PASS.
- [ ] **Step 7: Commit:** `feat: a library map with rooms that change, outlines and zoom`

**Accept when:** the in-line test fails with pieces in percent, the looks test fails without the filter, and the slow-processor test fails if `isMoving()` always says false.

---

### Task 3: The map in Restoration, with its list

**Files:**
- Create: `assets/js/components/LibraryPanel.js`
- Modify: `_includes/character-sheet/tabs/restoration.html`, `assets/js/page-renderers/libraryRenderer.js`, `assets/css/library.css` (remove the banner, `.wing-grid`, `.wing-card*`, `.wing-locked-overlay`, `.wing-detail-panel`, `.close-panel-btn`; keep `.project-*`, `.genre-tag` and the progress styles that are used), `assets/css/library-map.css`
- Delete: `tests/libraryRendererProgress.test.js`, with `calculateWingProgressPercent`, which nothing uses any more
- Test: `tests/libraryPanel.test.js` (new), `tests/restorationSection.test.js`, `tests/heartRoomController.test.js`, `tests/e2e/restoration.spec.js`, `tests/e2e/heart-room.spec.js`

**The old banner and map picture** (`library-renovation-wo-room-labels.png`) are used in `restoration.html` and nowhere else. Remove both `<img>` tags; the file stays online for pages that are open during the release. The dungeon card pictures stay in use by the quest cards and the dungeon deck; this section never loaded them and does not start to.

**Existing tests this changes:**

| Test | Change |
|---|---|
| `tests/restorationSection.test.js` | Open a wing with `[data-go-wing="6"]`. "A locked wing does not open" becomes "a locked wing opens and hides its projects". The close button's tests become Whole library's. All project, escaping and blueprint tests stay. |
| `tests/heartRoomController.test.js`, "links to the room from its header and from wing 6 only" | The same check through the list |
| `tests/e2e/restoration.spec.js` | Opening the wing; "six cards" becomes six rows; the Escape test. The double tap on Add to Quest Tracker scrolls `.wing-detail-panel`, which is gone: scroll the page instead, and keep what it proves. |
| `tests/e2e/heart-room.spec.js`, "a repair started from the wing panel" | Opening the wing |
| `today.spec.js`, `phone-sections.spec.js`, `desktop-sections.spec.js`, `heart-sprint.spec.js` | Must pass unchanged: keep `.library-header a[data-nav-section="heart"]`, `.progress-bar-container` and the `data-restoration` progress parts |

**Interfaces:**
- Consumes, from Task 1: `createLibraryMapViewModel`, `WHOLE_LIBRARY`, `HEART_WING_ID`, and `LibraryView`. From Task 2: `createLibraryMap`.
- Consumes, already there: `startRestorationProject`, `startFailureMessage`, `ignorePointerClicks`, `returnFocus`, `PHONE_QUERY`, `getActiveTab`, `switchToTab`, `StateAdapter.getRepairsInRoom()`, `toLocalOrCdnUrl`.
- Produces: `createLibraryPanel({ root, onGo, onStart }): { render(view, { showPicture }), focusHeading({ scroll }), focusWing(wingId), focusRoom(roomNumber), destroy() }`. `onGo(place)` and `onStart(projectId)` are its only news. It never reads or writes the save.
- `initializeRestorationSection({ root, stateAdapter, saveState, onQuestStarted })` keeps its signature and its two re-exports, so `character-sheet.js` does not change.

**The panel** (`<section data-library="panel" aria-label="Wings and rooms">`) shows one of three views. Each begins with `<h3 data-library="heading" tabindex="-1">` in the same spot.
- **Library:** heading `The library`; a legend for Locked, In ruins, Restored and Open to enter, drawn with small signs, not only colors; six rows, `data-go-wing`, the Heart first *(planner's call: it is the one that is open from the start)*. A row has the name, up to three genres, `2 of 4 rooms cleared`, `0 of 3 projects restored`, and Locked, Open or Restored in words.
- **Wing:** heading, genres, theme; for the Heart the link `Enter the room` (`data-nav-section="heart"`, `href="#heart"`); the texts from the table under "How it behaves"; rooms as rows with `data-go-room`, their look in words, and "Challenge ✓" and encounters as now; then the project cards. A project in progress also links to Quests, with `data-nav-section="quests"`. The Heart shows no empty "Dungeon Rooms" heading. While all five of its projects are done but the map still shows it in ruins, it says `Every repair is done. Enter the room to see it finished.`
- **Room:** heading, wing, `2 of 4 rooms cleared`, `stateText`, challenge and encounters, and a button to its wing: `See this wing's restoration projects` when it is open, `About <wing>` when it is locked. When the panel is **beside** the map, the room's own piece comes under the heading, in a box 200 px high whether or not it loads, `object-fit: contain`, never larger than the file, on the map's night color. It has the room's look: a locked one uses the same filter class as the map. A room in ruins needs its ruined piece, which the map did not load (at most 37 KB). One that fails is hidden; its `alt` is empty, since the name stands above it. When the panel is **below** the map, there is no picture.

**The section**
- `go(place, from)` sets the place and draws both parts. `from` is `'map'`, `'panel'` or `'bar'` and decides focus, as in the Focus table.
- The bar's text is `Tap a wing to zoom in, then tap a room.` or `Click a room, or choose a wing in the list.`; the picked wing's name; and, while `onPoint` reports one, the label of the room or wing pointed at. It must fit one line at 320 px, or be cut with an ellipsis. Whole library uses `visibility: hidden` when there is nothing to leave, so the bar never changes height.
- The panel and the progress lines are drawn at once, on the same five state events as today and on `ROOM_DECOR_CHANGED`, which says that the room has shown a repair. **The map is drawn only while the section is open,** so no picture is requested on Today. Listen for `tos:tabChanged`, read `getActiveTab()` at the start, and call `map.open()` each time the section opens.
- A change of either media query draws again without animation.
- The panel redraws only what changed. If the element with focus was replaced, focus moves to its successor with the same `data-go-*` or project id, otherwise to the heading.
- The Heart's `onHeart` calls `switchToTab('heart')` for now; Task 4 replaces that.
- One live region, `data-library="live"`, used only for a room picked in the map: `The Ballroom, Heart's Gallery, locked. 2 of 4 rooms cleared.`

**Taps, and what must hold still**

| Press | What moves | Guard |
|---|---|---|
| A wing in a zooming map | The inside of the frame; the panel | `ignorePointerClicks()`; the map ignores presses until it stops |
| A room in the map | Only the panel | None, so rooms can be tried quickly. The map must not move: when the panel is below the map it has `min-height: 100vh`. Compare `frame.getBoundingClientRect().top` before and after; if it changed by more than .5 px, call `ignorePointerClicks()`. |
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
test.each([['locked'], ['ruined'], ['restored']])('the picture of a %s room is the right piece, and none is made below the map', () => { /* */ });
test('a picture that fails to load keeps its space', () => { /* */ });
// restorationSection.test.js
test('zooming map: wing, room, wing, library, by buttons and by Escape', () => { /* place after each */ });
test('a wing that locks while open drops its projects and keeps focus in the panel', () => { /* delete a completed quest */ });
test('a room cleared by a quest updates the map, the row and the counts without losing the place', () => { /* */ });
test('adding a room’s quest takes its lock off; the fifth shown repair restores the Heart', () => { /* */ });
test('the map is not drawn until the section opens', () => { /* */ });
test('leaving and returning keeps the place', () => { /* */ });
test('a pick guards clicks only when the map moved on the screen', () => { /* stub getBoundingClientRect */ });
```

- [ ] **Step 2: Run** `npm test -- libraryPanel restorationSection heartRoomController`. Expected: FAIL.
- [ ] **Step 3: Implement** the panel, the section, markup and styles, and update the tests in the table above.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Write the browser tests** in `restoration.spec.js`, with dungeon quests seeded so that wing 2 is open, wing 1 has two of four rooms cleared and one with an active quest, and the rest are locked.
  - Every room of all five wings can be reached by the list, and in the picture, and shows its own name, wing and look.
  - Wing 1 is opened: its three projects' names appear nowhere in the section. Wing 2: a project is started, Quests opens, Back shows it In progress, a reload keeps it.
  - Add a room from the dungeon deck, go to the map: its lock is gone. Finish its challenge and one encounter through Quests: the map shows it restored.
  - `phone`: double tap on wing 5 in the middle of a room: zoomed, no room picked. Then one tap picks the room. Double tap on a list row: only one step.
  - `phone`, 390 × 844 and 390 × 650, with the Heart's long wing view open and the page scrolled until the map is at the top: go to wing 4 and tap a room twice within 100 ms. The room picked is the one tapped, and the map's place on the screen did not change.
  - `phone`, 390 × 650, with the map scrolled to just below the site header: after a pick, the room's name and first line of state are above the bottom bar.
  - `phone`, 320 × 568: the map's frame is 320 px wide; no sideways overflow in any view; every control at least 44 px; every room of the zoomed wings at least 44 px.
  - `chrome` at 1280, 1024 and 820 px wide: the panel is beside the map only at 1280, and nothing overflows. At 820 px with touch (`hasTouch`, a coarse pointer): the map zooms, and every room of a zoomed wing is at least 44 px.
  - `chrome`, keyboard only: Skip the map, open a wing, pick a room, Escape twice. After each step the focused element is visible and is the one in the Focus table. Hold Enter (`keyboard.down` twice) on a row: one step.
  - All pictures aborted: pick a wing and a room, start a project.
  - On Today, no request to `library-map/`; no request to `dungeons/*.png` or to the old map PNG anywhere in the section.
  - Resize from 390 to 1280 px and back with a room picked: the same room, buttons as the table says.
  - Submit the sheet with a room picked: the stored `characterSheet` record has no new field, and `tomeOfSecrets_schemaVersion` is 25.
- [ ] **Step 6: Run** `npx playwright test e2e/restoration.spec.js e2e/library-map.spec.js e2e/heart-room.spec.js e2e/heart-sprint.spec.js e2e/today.spec.js e2e/phone-sections.spec.js e2e/desktop-sections.spec.js`. Expected: PASS.
- [ ] **Step 7: Commit:** `feat: the Restoration section is a map you can click`

**Accept when:** Review Focus 1, 3 and 5 are each caught by a test when their guard is removed, and nothing from the table "Where everything in today's wing panel goes" is missing.

---

### Task 4: Walking into the Heart, and back

**Files:**
- Modify: `assets/js/page-renderers/libraryRenderer.js`, `assets/css/library-map.css`
- Test: `tests/restorationSection.test.js`, `tests/e2e/heart-enter.spec.js` (new)

`HeartRoomController.js` should need no change. If it does, stop and tell the coordinator why.

**Interfaces — Consumes:** `map.enterHeart()`, `map.reset()`, `map.isMoving()`, `map.focusHeart()` from Task 2; `go()` and the `tos:tabChanged` listener from Task 3; `switchToTab(id, { scroll })`, which dispatches `tos:tabChanged` before it returns.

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
- If the fifth repair played during the visit, the Heart is still in ruins for a moment after Back and then fades to restored. That is wanted: the player sees it happen.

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
  - All pictures aborted, and the base held: entering works.
  - Reduced motion: entered at once, and a double tap still presses nothing.
  - All five projects done, one repair not yet shown: the Heart is in ruins on the map. Enter, let it play, go Back: restored, also after a reload.
  - Each row of "What is going on in the room": go to the map and back by the Heart, and see the last column. For waiting repairs, leave after the first has played: the rest play once.
  - `#heart` opened directly, then Back to Restoration: the whole library. Reload in `#heart` and in a zoomed wing: the room, and the whole library.
  - `chrome`: enter with Enter held down: no button in the room is pressed.
- [ ] **Step 5: Run** `npx playwright test e2e/heart-enter.spec.js e2e/restoration.spec.js e2e/heart-room.spec.js e2e/heart-sprint.spec.js e2e/heart-decorate.spec.js e2e/sprint-entry.spec.js`. Expected: PASS.
- [ ] **Step 6: Commit:** `feat: walk into the Heart of the Library from the map`

**Accept when:** Review Focus 2 and 4 are each caught by a test when their guard is removed.

---

### Task 5: The hallway pieces

**Starts when art round 4 is finished** (its `map-art-round4/REPORT.md` exists) and its commit is merged into the feature branch. Read the report first: it says where the cuts are, whether there is a seventh piece, who owns the floor in the doorways, and whether any room piece changed.

**Files:**
- Modify: `assets/data/libraryMap.json` (only by running the script), `scripts/heart-art/make_library_map_json.py` and `scripts/validateLibraryMap.js` (only if the new JSON needs it)
- Test: `tests/libraryMapData.test.js`, `tests/e2e/restoration.spec.js`

The rule is already built (`hallLook`, Task 1) and so is the drawing (Task 2). If the map, the panel or the section need a change, stop and tell the coordinator why.

- [ ] **Step 1: Write the failing test** in `libraryMapData.test.js`: the real file has the pieces of the report, each wing has at least one, and only `hall-entrance` belongs to the Heart. Run `npm test -- libraryMapData`. Expected: FAIL.
- [ ] **Step 2: Run the script** on the new `map-ring-rooms.json`. Compare the `rooms` and `heart` parts with the old file: they must be the same, or the report must say why not.
- [ ] **Step 3: Run `export_map.py --check`** from the main checkout's root, as in Task 1. Expected: `PASSED`, now with hallways in the mixes.
- [ ] **Step 4: Add to `restoration.spec.js`:** with an empty save the Spire's hallway requests its ruined piece and has the gray filter; adding one of the wing's rooms from the dungeon deck removes the filter; clearing the fourth room requests the restored piece. The entrance has its ruined piece, never gray, until the Heart is restored *(corrected after art round 4: every hallway always lays a piece)*. A click on each piece does nothing in any look.
- [ ] **Step 5: Run** `npm test -- libraryMap restorationSection`, `npm run validate-data`, and `npx playwright test e2e/restoration.spec.js e2e/library-map.spec.js`. Expected: PASS.
- [ ] **Step 6: Commit:** `feat: the map's hallways change with their wings`

**Accept when:** the real data has every piece, and nothing outside the files above changed.

---

### Task 6: Real pictures, by eye and online

**Files:**
- Modify: `scripts/heart-art/README.md`, `project-docs/EXTENDING-THE-CODEBASE.md`, `AGENTS.md`
- Test: the whole Jest and Playwright suites

- [ ] **Step 1: Copy the pictures,** 45 for the rooms and 12 or 14 for the hallways, from the main checkout's `map/export/` into this checkout's git-ignored `assets/images/library-map/v1/` (not the JSON), and the room's 79 into `assets/images/heart/v1/` as the README says. Compare checksums with the originals.
- [ ] **Step 2: Serve from disk,** on port 4001:

  `docker compose -p tos-map-6 run --rm -p 4001:4000 jekyll bundle exec jekyll serve --config _config.yml --host 0.0.0.0 --port 4000 --force_polling`
- [ ] **Step 3: Look,** in the real page, at 1280 × 800, 820 × 1180 with touch, 390 × 844 and 320 × 568. The map has one look, whatever theme the room uses, so there is nothing to compare on it; enter the Heart once in each of the room's two themes.
  - **The three players of sheet `3-three-players.jpg`,** as far as the rules allow, beside that sheet: *new*, an empty save; *midway*, the Heart repaired, two wings open, and in the others some rooms restored, some in ruins and some locked; *nearly finished*, three rooms left. The sheet's own midway picture shows three *open* wings with uncleared rooms, which cannot happen in the game.
  - Also one save with a wing's projects all done, and one with five Heart projects done and not yet shown.
  - The whole map, every wing zoomed on the phone, a locked, a ruined and a restored room picked, all six wing views.
  - Locked, ruined and restored are told apart at a glance at 320 px, in every wing. **Look hardest at the Grand Gallery, the Throne Room, the Cursed Tome and the Shroud's Heart,** whose ruined and restored pieces are the most alike, and at the locked Hall of Whispers, whose lock takes up most of its height. The maintainer has accepted the art, so tune only the filter, the lock and the lines.
  - **Every seam:** (a) all ruined pieces, rooms and hallways, over the base, without filter and locks, compared pixel by pixel with the bare base, whole and zoomed to each wing, at 320 and 390 px and 3× density: at most 0.01% of pixels may differ by more than 32 of 255. (b) By eye, enlarged, all 30 doors and every wall between two rooms with different looks: no bright or dark line, no floor on the wrong side. (c) Every joint between two hallway pieces, where no wall hides the cut, in each pair of looks that can occur; and no glow left around a dead lamp.
  - The gold outline and Enter are readable on the ruined and on the restored Heart, and do not hide the table.
  - Five moments of the zoom into the Heart, and the room's fade after it: no flash of light between the two, and no moment where both are seen.
  - The zoom with Chrome's processor slowed 4 times at phone size, with all 21 rooms locked (21 filtered pictures). If it stutters visibly, report it with a recording; do not redesign here.
  - No picture at all.

  Save contact sheets outside the repository and give their path to the coordinator for the maintainer.
- [ ] **Step 4: Update the docs.** README: that the map is in use, `make_library_map_json.py`, how a changed picture reaches the page (`export_map.py`, its check, the data file, a **new** folder such as `v2`), and the list of files. EXTENDING: a section on the map: the files that draw it, the place, the three looks and what decides them for rooms, the Heart and hallways, why the stack has a fixed size, and that a new dungeon room needs new map art or `validate-data` fails. AGENTS.md: add `libraryMap.json` to the data file list.
- [ ] **Step 5: STOP: ask the maintainer before uploading.** The upload is public and cached for a year. List every file (57, or 59 with a seventh hallway piece), their sizes and the target folder `library-map/v1/`. They run it, or say yes to it being run on their machine.
- [ ] **Step 6: Upload,** once per file, from a `docker compose run --rm dev` shell in `/workspace`:

  ```bash
  supabase storage cp assets/images/library-map/v1/<name>.webp ss:///tome-of-secrets-images/library-map/v1/<name>.webp \
    --remote --experimental --yes --cache-control "max-age=31536000"
  ```

  `KeyAlreadyExists` means stop and report; do not remove anything. Leave the old map PNG online: pages open during the release still use it.
- [ ] **Step 7: Check every file online** with a real download, not `curl -I`, which reports the wrong cache header: `curl -s -o <file> -D - -H "Origin: http://localhost:4000" <images_cdn_base>/library-map/v1/map-base.webp`. Expected: `200`, `image/webp`, `max-age=31536000`, an `access-control-allow-origin` header, and the same checksum as the local file. Then open the local site **with** `_config.supabase.yml` and see the map from the bucket.
- [ ] **Step 8: Run everything:** `npm test`, `npm run validate-data`, then `npm run test:e2e` with the lock held. Expected: no failures, and more passes than the baseline.
- [ ] **Step 9: Confirm the branch adds no art:** `git diff --name-only origin/main | grep -iE '\.(png|jpe?g|webp|gif)$'` prints nothing.
- [ ] **Step 10: Commit** `docs: the library map and its pictures`. Review the whole branch and fix what it finds. The PR notes that **the upload must be done before merging**, links the decisions above, says that it also brings the map's art scripts, and lists what was not tested: Safari, Firefox, a real phone, a screen reader, sync against the real cloud. CSS filters during a zoom and double taps differ most between browsers, so ask the maintainer to open the map once on their phone, zoom into a wing and enter the Heart. Remind them to back up `.superpowers/heart-of-the-library/map/`.

**Accept when:** the maintainer has seen the contact sheets, every file answers online, and both suites pass.

## Follow-ups on issue #234

- **Fixed here:** the Heart wing is named in two places (Task 1).
- **New, found while building, for the coordinator to add:** the Escape check and the list-press guard are tested in Jest only; `curriculum-focus.spec.js:378` failed once in a whole run and passed 735 of 735 repeats; an older loose encounter prompt is counted by the dungeon deck but not by `wingProgress.js`; `overflow-anchor` in the panel is an untested precaution.
- **New, for the coordinator to add:** the quest cards and the dungeon deck still load dungeon pictures of 7 to 15 MB each; small copies would help there.
- **Left, on purpose:** everything else on the list. The items about Decorate, sprints, masks, quest editing and the deck controller do not touch the files of this stage. "Not tested" stays open: no task here can cover a real phone, Safari, Firefox, a screen reader or the real cloud.

## Known limits, accepted

- **The art is a little soft when zoomed** on a sharp phone: the map is 2048 px wide, and a zoomed wing shows each of its pixels about 1.2 times enlarged at 3× density.
- The Grand Gallery and the Throne Room keep strong floor colors in ruins, so they look less ruined than their neighbors; the maintainer accepts this. The Cursed Tome and the Shroud's Heart mostly get a paler floor. The words in the list are clear.
- The map has no names on it. The bar and the list name what is pointed at or picked; on a phone a name appears after the first tap.
- Removing a room's only quest from the tracker locks the room again on the map.
- The doors are drawn closed, also on open rooms.
- Two hallway pieces in different looks meet without a wall or door between them, so the change from one to the other shows as a torn edge across the floor (round 2; close up, gray against pale looks like torn paper more than broken stone).
- **Round 2:** on most computers a picked room shows only its heading below the map; its details need a scroll (at 2560 x 1440 everything shows). On pages lower than about 750 px (1280 x 720, a 1280 x 800 screen with browser bars) even the heading is below the window's edge, so a click on a room changes only its outline and the bar above the map. The page does not scroll by itself, so that the map holds still.
- **Round 2:** the empty space under a short view is larger than before (library list 165 / 353 / 533 / 893 px, a restored room 304 / 404 / 584 / 944 px at 1280 x 800 / 1440 x 900 / 1920 x 1080 / 2560 x 1440), but lies below the window's edge. The map no longer moves at any scroll position. This replaces the two limits on empty space below.
- **Round 2:** the 264 px above the map is a fixed number: browser text at 125% or more, or the tidy banner, pushes the panel's heading or part of the map out of view. Under 1200 px the map is larger than the window, as before (342 px of 602 show at 1199 x 800). Nothing guards the tears' fade against going back to 8 px. With two or three columns a wing's last room or project can stand alone in its row, and the centered map's left edge differs from the panel's by up to about 125 px.
- On the phone, Back from a zoomed wing leaves the map. After a reload the map starts at the whole library.
- While the map is zoomed in, rooms of other wings at the edge do nothing when tapped.
- If a wing locks again (a completed dungeon quest was deleted), its projects and their "Completed with" lines are hidden until it is cleared again, as today. A project already in Quests can still be finished there.
- For half a second after a press that changes the screen, taps and clicks are ignored, also on desktop. Keys are not.
- When the panel is below the map there can be empty space under a short room view. It is what keeps the map from jumping.
- With a mouse, the smallest rooms in the picture are under 44 px (about 32 px high in a 1280 px window), and a browser window narrowed to about 320 px with a visible scroll bar falls 1 px short when zoomed. The list has full-size buttons for all of them.
- **A finger's near miss on the whole map presses the nearest wing or room** (the browser's own help for small targets), so a tap on a narrow hallway or a wall can zoom to the wing beside it. Only the Heart refuses a press that went down outside it. Zoomed in, a tap near a wall of the wing's own hallway can pick the room beside it.
- After a mouse click on a hallway or wall, Escape does nothing until focus is back in the section (one Tab). A keyboard-only user cannot cause this.
- **For up to about 10 seconds after entering the Heart from the map, taps are ignored while the player keeps tapping without a half-second pause.** It keeps a player who taps on from ending a sprint. Keys are never blocked, and the first tap after a pause works.
- A press that begins during that pause and is released after it still presses, as with every such guard.
- From 1200 px wide there can be empty space under the map and a short view (about 190 px at 1280 x 800, 360 px at 1920 x 1080). If the page is scrolled far down a long wing view before a room is clicked, the map can still move; the next click is then ignored.
- A mouse press dragged off the map can make one later click without a press of its own (an unusual assistive tool) be refused once on the Heart; a keyboard-style activation always works.
- An old Banshee quest saved without a room number unlocks both rooms that have the Banshee (4 and 7). Quests saved with a room number do not.
- The list shows names, not the old room and wing numbers.
- The quest deck can still start a restoration project of a wing that has locked again (a completed dungeon quest was deleted); the map and its list refuse it. This is as on `main`; follow-up on issue #234.
- Deleting the completed quest of a finished *project* does not undo the project, as on `main`. Only dungeon quests make the map step back.
- A mouse press dragged off the map can also make one later click be refused on a room or wing, if the map zoomed in between.
- When the Heart's room appears after the dark, two lamp glows show about 50 ms before the room (the room's own stage 1 drawing; follow-up).
- Without pictures, ruined and restored rooms look the same on the map (only locks differ); the list says which is which.
- Whole map at 320 px: 0.0138% of pixels differ from the bare base by more than 32 of 255 (the limit was 0.01%); scattered inside rooms, not at edges, not visible.
- Flaky older tests, also on `main`: `sprint-entry.spec.js:416` on the phone project (1 of 20 here, 2 of 60 on `main`); `curriculum-focus.spec.js:378` (once).
- Another tab's changes show on the map after the next change or reload in this tab, as today.
- Not tested: Safari, Firefox, a real phone, a screen reader, sync against the real cloud.
