# Rooms of the Library, Plan 2: Placing Things in Rooms — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A player chooses which familiars, items and atmosphere props stand in the Heart of the Library, and the room's code can draw a second room from data and art alone.

**Architecture:** A room becomes a data file plus an entry in a small registry. The view model, the picture and the controller take that room as a parameter instead of importing the Heart. A shared file lists the drawn *pieces*. Pure rules work out which pieces a room may show, and the save keeps one set of picks per room.

**Tech Stack:** Jekyll, vanilla ES modules, stacked pictures with CSS masks and blending, Jest + jsdom, Playwright, Python (numpy, pillow) for art, Supabase Storage.

**Spec:** `docs/superpowers/specs/2026-12-29-library-rooms-design.md`, section 2 and "Decided by the maintainer after the builder check". **Where this plan and the spec differ, this plan wins.** The first design is `2026-12-26-heart-of-the-library-design.md`.

**Next plan:** `2026-12-29-library-rooms-3-cursed-tome.md`. It needs everything here.

**Not in this plan:** the Cursed Tome, its projects, rewards and gate; the sound (postponed by the maintainer, 2026-12-29); drawings for the other 33 items; any change to what an item or a slot *does*; the older room picture on Environment, which keeps its own rules.

## Decided by the maintainer (2026-12-29)

- "Any familiar should be able to go in any room." A slotted familiar stays in its slot's room; an equipped one follows the player.
- Floor spots are "a pick what is displayed". Equipped familiars "are available as part of what to display", not automatic.
- "Should show equipped equipment and familiars even if the room isn't repaired."
- Atmospheres have places of the room's own and "could leverage the spots as well".
- The paintings painted into the Heart's walls come off, and the wall becomes "a sort of gallery wall for display stuff". The Heart keeps four item slots and one familiar slot.
- Familiars at 70% of their first drawn size, the raven at about 60%. The redrawn Gilded Painting and the kept Garden Gnome are chosen.
- The mirror painted over the Heart's mantel comes off with the paintings. The gallery wall has **four** places.
- The gramophone and the suitcase become things you place; the gramophone may go to the other side of the booth. **Not placed means not shown, even when the atmosphere is active.** *(Replaced by the maintainer, 2027-01-01: selecting an atmosphere places it, and so does arriving in a room with it selected.)* The other six (fire, candles, tea, broom, fern, armchair) keep fixed places in the Heart.
- The art for both plans: about 47 generated pictures, about $2.35; stop and ask at 68 pictures, $3.40. Uploads are asked for separately, each time with the list of files.
- The sound waits. These two plans come first.

**In the approved spec, marked as calls of its writer:** a thing without a drawing can be slotted and is not shown; you choose on Decorate; what the Heart shows today is placed once; each room remembers its own picks; things in slots of rooms not built yet can be shown in the Heart.

## My calls (the planner's)

1. **Four floor spots in the Heart.** The concept round measured four; the spec says "about five". The gramophone's and the suitcase's measured places *are* spots 2 and 4.
2. **A prop placed in a spot shows while its atmosphere is active this month,** ticked for the sprint or not: the player put it there. Fixed ones show when ticked, as today. *(Changed 2027-01-01 after the maintainer's report: it also shows only while ticked, like the fixed ones. Decorate shows every active one.)*
3. **One picture set per change.** The Heart's pictures move as a whole to `heart/v2`, because browsers keep the old ones for a year.
4. **A slot can be filled directly.** "Adopt" and "Display" use the first empty slot, which cannot express "this room". An empty slot card gets its own list.
5. **＋ → Reading sprint stays in the room you are in,** and opens the Heart from anywhere else.

## Global Constraints

- **No art in the repository,** which is public: no `.webp`, `.png`, `.jpg` or base64 pictures in any commit.
- Art sources lie in the main checkout, `C:/Users/tierr/Github/tome-of-secrets/.superpowers/heart-of-the-library/`. They are the only copies. Art workers write new files beside them and overwrite nothing; code workers only read.
- The image generator's key is never printed or written. No other publisher's art goes into it.
- **Nothing is uploaded before the maintainer says yes** to the list of files.
- No framework, no build step beyond `node scripts/generate-data.js` (it writes the git-ignored `data.json-exports.js`; run it after editing JSON).
- Points never become dollars, XP or blueprints. Placing costs nothing. ADR-003 does not apply here: placing only shows things.
- **Everything in a room sits inside `<form id="character-sheet">`:** every button needs `type="button"`, and no control may have an `id`, or it is saved and synced.
- Escape everything that reaches `innerHTML` with `escapeHtml`, or use `textContent`.
- 44 px targets; phone breakpoint 768 px (`PHONE_QUERY` in `ui/shellNav.js`); check 390 × 650 and 320 × 568; nothing may need hover; Dark Academia colors and fonts.
- `prefers-reduced-motion` turns moves and fades off.
- The room works with every picture missing. A missing piece never delays the room.
- Never call `RestorationController.completeRestorationProject`.
- Tests run in Docker from your own checkout: `docker compose -p <your-project> run --rm dev npm test -- <file>` (working directory `tests/`); Playwright: the same with `npx playwright test e2e/<file>`; data: `npm run validate-data`.
- **One Playwright container at a time, across all workers:** first `mkdir C:/Users/tierr/orca/workspaces/tome-of-secrets/.playwright-lock`; if it fails, wait. `rmdir` it afterwards, also after a failure. Jest needs no lock.
- Browser tests run on both projects, `chrome` and `phone`.
- Branch from `feature/library-rooms`; the coordinator merges into it and opens one PR; the maintainer merges that. Never commit to or push `main`. No `Co-Authored-By` trailer.
- **Do not edit this plan while building.** Tell the coordinator about a new limit.
- An independent reviewer checks each task, and the whole branch at the end.

## Review Focus

Try these, and break the code on purpose to prove that a test fails.

1. **A picked familiar is unequipped, sold, or moved to another room's slot.** Expected: its spot is empty at once, nothing else moves into it, and it returns if the thing becomes available again. *Tasks 4, 7*
2. **An old save opened first on the phone, then on the computer; or two tabs opening the Heart together.** Expected: things are placed once. A spot the player has emptied since is never filled again. *Tasks 4, 7*
3. **A save part from the cloud is migrated on its own.** Expected: a missing `roomDecor` stays missing, and an old one gets no picks from the migration. *Task 4*
4. **A double tap or a held Enter while choosing.** Expected: the thing under the finger after the list opened is not chosen by the second tap. *Task 6*
5. **A piece's picture is slow or fails while the player swaps quickly between three things.** Expected: the last choice wins, no two things show in one spot, and no broken-picture icon. *Task 5*

## Order, and running workers in parallel

The coordinator cuts `feature/library-rooms` from `main` once this plan's branch is on it.

| Wave | Tasks | Why |
|---|---|---|
| Art, first | **A1**, then **A2** | One art worker, no code files except `scripts/heart-art/`. Can run beside waves 1 to 3 |
| 1 | **1** | Everything reads the room's data |
| 2 | **2** and **4** together | 2 owns the scene and its CSS; 4 owns the save and the rules |
| 3 | **3** and **6** together, then **5** beside **8** | 3 edits the controller, 6 only new files. 5 edits the scene after 2 and needs 4. 8 edits the inventory only |
| 4 | **7**, after 3, 5 and 6 | Joins them; needs A2's boxes, not its upload |
| 5 | **9**, after all, with A1 and A2 accepted | Real pictures, upload, whole suite |

- Each parallel worker has its own worktree, branch and Docker project (`tos-rooms-1`, `tos-rooms-2`, …).
- Before wave 1 the coordinator runs the whole Jest and e2e suites and writes the numbers down as the baseline. The last recorded Jest count on the map branch was 4481 passing; I did not run it again.
- Only the coordinator runs the whole e2e suite, after each wave.

## Files

| File | Responsibility | Task |
|---|---|---|
| `assets/data/heartRoom.json` | The Heart's whole description | 1, 7 |
| `assets/js/restoration/rooms.js` (new) | The registry: which rooms are built, which project belongs where | 1 |
| `viewModels/heartRoomViewModel.js` → `roomViewModel.js` | Pure: room + save → what is shown | 1 |
| `scripts/validateHeartRoom.js` → `validateRoom.js`, `scripts/validate-data.js` | Checks one room's file | 1, 4 |
| `components/HeartRoomScene.js` → `RoomScene.js`, `assets/css/heart-room.css` | The picture | 2, 5 |
| `controllers/HeartRoomController.js` → `RoomController.js`, `_includes/character-sheet/room.html` (new), `tabs/heart.html`, `character-sheet.js` | One controller and one markup file for all rooms | 3, 7 |
| `components/SprintClock.js`, `services/sprintStore.js`, `services/sprintSession.js`, `ui/shellNav.js` | The sprint knows its room | 3 |
| `config/decorConfig.js`, `services/decorRules.js` | Groups per room | 1 |
| `assets/data/displayPieces.json` (new) | Every drawn piece: picture, size, foot | 4 |
| `services/placeRules.js` (new) | Pure: what may stand where, first-day placing | 4 |
| `storageKeys.js`, `dataValidator.js`, `dataMigrator.js`, `stateAdapter.js` | Picks in the save, schema 26 | 4 |
| `components/PlacePanel.js`, `assets/css/place-panel.css` (new) | The choosing screen | 6 |
| `controllers/InventoryController.js`, `character-sheet/ui.js` | Fill a chosen slot | 8 |
| `tests/helpers/testRoom.js` (new) | A made-up second room | 1 |
| `scripts/heart-art/*`, `EXTENDING-THE-CODEBASE.md`, `AGENTS.md` | Art scripts, docs | A1, A2, 9 |

## How it is built

### A room in data

Each built room has its own file with one schema. The Heart keeps `heartRoom.json`; the next adds a sibling. The room's **key** is the one the map already uses in `libraryMap.json`: `heart`, or the dungeon room's number as a string (`"4"`).

| Field | Meaning | In the Heart |
|---|---|---|
| `section`, `name` | Section id and hash; heading and picture label | `heart`, "Heart of the Library" |
| `themes` | First one is the default; one theme hides the theme button | `["dark","light"]` |
| `imageBase` | Folder of its pictures | `assets/images/heart/v2/` (v1 until Task 7) |
| `layers` | Boxes in percent, as today | unchanged |
| `stack` | Paint order, bottom to top | today's `STACK` in the scene |
| `shows` | Layer → when it shows (below) | today's `REPAIR_LAYERS` and `LAYERS_BY_COUNT` |
| `over` | Layers painted above the tints: glows, cobwebs | `[]` |
| `figures`, `objects`, `effects`, `glows`, `cameras`, `projects`, `masks` | As today. An object may also have `shows`, and its `picture` if that is not its id | |
| `tints` | As today, plus `maskPrefix` and `blend`: `"color"` (one layer) or `"stone"` (`color-dodge`, then `multiply`) | `paper-`, `color` |
| `without` | Atmospheres that are neither placed nor placeable here (default `[]`) | `[]` |
| `readingCamera` | Camera for sprints and "Look closer" | `nook` |
| `lights` | Project whose repair lights the candles one by one, or null | `polish-grand-chandelier` |
| `spots` | `[{ id, kind: "floor"\|"wall", name, foot: [x, y], scale, flip, free: [w, h] }]`, in 2048 px units; `foot` is the center for walls | four and four |
| `palette` | Values for the CSS variables in Task 2 | today's colors |

**`shows`** is one small rule, and all its parts must hold:

```
{ "all": [projectIds], "none": [projectIds], "atLeast": n, "choice": [groupId, itemId] }
```

Absent means always. `atLeast` counts this room's repairs. Examples from the Heart: `doors: { all: ["restore-grand-entrance"] }`, `deskclean: { all: ["repair-front-desk"], atLeast: 2 }`, `full: { atLeast: 5 }`. `choice` lets a bought item swap a picture; `ORIGINAL` is a valid item id. This one rule covers all eight mixes of a room with three steps.

**Objects and spots share one paint order:** `objects` may contain `{ "id": "floor-1", "spot": true }` where that spot is painted.

**Project → room** is a new field `room` in `restorationProjects.json`: `"heart"` on the five Heart projects, `"4"` on `seal-cursed-vault`, `"11"` on `restore-protective-wards` (the Shroud's Heart), `"1"` on `cleanse-darkened-halls` (the Hall of Whispers), as the spec's table says. The other twelve have none yet.

**What is shared and what is per room:** all JavaScript and CSS is shared. A room brings one data file, its art, its groups in `decorConfig.js`, one line each in `generate-data.js`, `character-sheet/data.js` and the registry, and one `include` in `character-sheet.md`. Task 1 proves this with a made-up room, `testRoom.js`, that uses what the Heart does not: one theme, three steps in any order, `choice`, `over`, `stone`, one display. **If plan B needs a change in the scene, view model or room controller, this plan has failed.**

### What may stand where

| Kind of spot | The list holds |
|---|---|
| Floor | Familiars in this room's slots; every equipped familiar; props of this month's active atmospheres without a fixed place in this room |
| Wall | Other items in this room's slots; every other equipped item |

- **The Heart also lists** things in slots whose project has no `room`, or whose room is not built. When a room is built, its slot's thing leaves the Heart's list by itself.
- **An active atmosphere without a fixed place here, and without a spot, shows nothing,** ticked for the sprint or not. Its points count as always. *(Since 2027-01-01 a ticked one gets the first free floor spot; without a free one, its button says so.)*
- What a thing *is* decides, not its slot: `allItems[name].type === 'Familiar'` goes on the floor, also from an item slot.
- **Each thing stands in one spot per room.** Choosing it elsewhere moves it.
- The save keeps the pick when the thing is not available, and the picture shows nothing. Rooms never change slots or equipment, so "never equipped and slotted at once" stays with `StateAdapter`, which already ensures it.
- A thing without a drawing is listed last, cannot be chosen, and reads "No picture yet. Its bonus still works."

### A room's own places (added 2026-12-29, after the first pieces)

The maintainer likes the cat on the booth's blanket, the moth at the desk lamp and the gnome where it stands today, so the Heart keeps all three. The gnome and the moth change atmospheres, so a place of their own in the room fits them. Floor spots are in every room; own places only in rooms that suit them, and the player may always move the thing to a floor spot instead. **Where this section and a line elsewhere in this plan disagree, this section holds.**

- An **own place** is a spot with two more fields: `only: [pieceId]` and `object: <id of an object of this room>`. Its list holds only those things, and it draws the room's own object (today's `cat` with `cat-awake`, `moth` and `gnome`), not the piece from `pieces/v1/`. Its `kind` is the kind of its thing.
- The Heart gains `own-cat` ("On the booth's blanket", only `tome-bound-cat`, object `cat`) `own-moth` ("At the desk lamp", only `mystical-moth`, object `moth`) and `own-gnome` (named after where the gnome stands today, only `garden-gnome`, object `gnome`). So the Heart has four floor spots, four wall spots and three own places.
- An own place whose object has a `shows` rule that is not met is not offered and shows nothing: there is no blanket before `create-cozy-nooks`. This is the one exception to "nothing waits for a repair"; the cat can stand on a floor spot meanwhile.
- "Each thing stands in one spot per room" still holds: the cat lies on its blanket **or** sits on its tomes in a floor spot, as the player picks. The asleep and awake cats stay as they are, on the blanket only.
- **First day:** the cat goes to `own-cat` if it is offered, else floor 1, 3; the moth to `own-moth`; the gnome to `own-gnome`; the rest as in "The save". Now all six things fit, and the suitcase takes floor 4.
- **When a repair opens an own place** (added after Task 7; the maintainer wants the cat to start on the floor and move to the nook when it is repaired): as the repair plays, the own place takes its thing if it is available then, from a floor spot or from nowhere, in the same write that records the repair as shown. So it happens once; if the thing is not available then, nothing moves later by itself.
- **Art:** `heart/v2/` keeps `cat`, `cat-awake`, `moth`, `gnome` and their shadows; only `painting`, `music` and `wanderer` go. The cat's, the moth's and the gnome's pieces are still made, for floor spots and other rooms.
- `validateRoom`: a spot with `object` has `only`; `object` names an object of the room that has an `item`; every id in `only` is a piece. Task 4 builds the rules and the check with the test room; Task 7 adds the three places to the Heart.

### The save

`roomDecor` gains `placed: { [roomKey]: { [spotId]: pieceId } }`. A piece id is an item's `id` in `allItems.json` or an atmosphere's `id`; the two sets do not overlap (checked, and `validate-data` will check it).

- **Schema 26.** `migrateToVersion26` adds `placed: {}` to a `roomDecor` that is there, and leaves a missing one missing, because sync migrates parts on their own.
- `validateRoomDecor` keeps any room, spot and piece ids that are non-empty strings, and also keeps `inUse` entries of groups it does not know. So a device with older code does not delete a newer room's choices, and plan B needs no migration.
- No Supabase migration: the server stores this part whole, as today.
- **First day.** `placed.heart` missing means "not placed yet". The first time the Heart opens, it places only what the old picture could show, in this order, each in the first free spot of its list, if it is available then: Tome-Bound Cat (floor 1, 3), Garden Gnome (floor 3, 4), Mystical Moth (floor 1, 4, 3), gramophone (floor 2), suitcase (floor 4, 3), Gilded Painting (wall 1). Then it writes `placed.heart`, also when that is `{}`. It never runs again. Other rooms start empty.
- **Two tabs or devices:** `placeOnce` reads the stored record first and does nothing if the room is there. Later changes follow today's rule for `roomDecor`: the last write wins, and the `storage` event redraws the other tab.

### The Heart's spots

In 2048 px room units, from `display2/REPORT.md`. **In the zoomed reading view you see floor 1 and 2** and most of the wall; floor 3 and 4 only in the whole room.

| Spot | Name on the screen | Foot or center | Free space | Scale |
|---|---|---|---|---|
| `floor-1` | Beside the tea table | (1185, 1288) | 165 × 237 | 1 |
| `floor-2` | By the hearth | (708, 1348) | 131 × 253 | 1 |
| `floor-3` | By the entrance | (530, 1652) | 187 × 200 | 1 |
| `floor-4` | On the corner of the rug | (1208, 1791) | 223 × 243 | 1 |
| `wall-1` | Above the mantel, high | about (590, 606) | 180 × 240 | .82 |
| `wall-2` | Above the mantel, low (the mirror's place) | about (597, 820) | 180 × 230 | .80 |
| `wall-3` | Beside the window, high | about (798, 580) | 135 × 190 | .60 |
| `wall-4` | Beside the window, low | about (798, 775) | 135 × 190 | .60 |

The wall numbers are mine, read off `hall/dark-full.webp`; A2 measures them again on the empty wall. The dragon (157 wide at 70%) is wider than `floor-2`; it may stand there and overlap the hearth's edge. The right-hand wall gets no display: the chandelier hangs in front of it.

Moved: the armchair about 40 px to the right, clear of the gramophone. The music notes belong to the gramophone's piece and move with it. The fixed `cat`, `cat-awake`, `gnome`, `moth`, `painting`, `music` and `wanderer` objects go.

## The art

**One art worker, before the page needs it. Recipe: `display1/REPORT.md`** in `C:/Users/tierr/AppData/Roaming/orca/chat-scratch/25fc43c97345a3833be10169f4f3056c/cursed-tome-concepts/`: give the card and an enlarged piece of the room; the piece alone on flat magenta, heavy ink, matte, two-tone, lit from the upper left, seen from above, no shadow or glow; wall pieces from a code-drawn block at the left wall's 30°. Then in code: cut, shrink, 89% brightness, 94% color, slightly warm, 2 px ink edge; the shadow is its own file. Prompts describe the picture only; no name or address goes to the service.

| Piece (`<id>.webp`, `<id>-shadow.webp`) | Shown at | What the concept lacks | New pictures |
|---|---|---|---|
| `raven-familiar` | 60%, about 134 × 145 | Clean edges only | 1 |
| `tome-bound-cat` | 70%, 97 × 150 | Clean edges only | 1 |
| `mystical-moth` | 70%, 96 × 200 | **Reads as a lamp on a phone:** larger, darker wings in front of a lit shade; the lamp should glow | 3 |
| `garden-gnome` | 70%, 58 × 132 | Kept by the maintainer; softer than the rest | 0 |
| `pocket-dragon` | 70%, 157 × 183 | Telescope foot seen too much from the side, tube too bright | 2 |
| `gilded-painting` | 202 × 283 | Frame looks a little bent; straighten in code | 1 |
| `detectives-magnifying-glass` | 143 × 266 | **Unclear on a phone:** a darker, larger ring against the shelf | 2 |
| `warding-candle` | 138 × 265 | No glow; add one in code as part of the piece | 1 |
| `cloak-of-the-story-weaver` | 145 × 280 | Hangs as if someone wore it: flatter, from two hooks | 2 |
| `the-revelers-mask` | 145 × 266 | The bald head draws the eye: a plain dark stand | 2 |
| `the-soundscape-spire`, `the-wanderers-path` | as in the Heart today | Recut from `music` and `wanderer`, no new art | 0 |

- **Folder:** `assets/images/pieces/v1/`, 24 files. Stored at twice the largest size shown (wall pieces: 100%, for the Cursed Tome). **Budget: 450 KB together, 60 KB for any one file.** The concept set was about 566 KB at a larger size.
- **The Heart without its paintings:** four edits of finished pictures, `hall-fireplace-clean`, `hall-fireplace-light`, `hall-fireplace-rundown` and `grand-dark-rundown` (the unlit chandelier has the print behind it). **Only the areas of the four frames and the mirror are taken from the edits;** every other pixel stays as it is. `grand-dark-shell.png` shows the bare wall in the dark theme and may save edits.
- **Changed Heart files:** in both themes `rundown`, `walls`, `full`, `chandelier`, `unlit`, and any other layer whose pixels change; the masks `paper-walls`, `paper-chandelier`, `paper-chandelier-ruined` and `paper-hearth`, `paper-hearth-ruined` if the mirror touches them; `clouds` needs only a new box.
- **Folder:** `assets/images/heart/v2/`, the whole set the page uses, unchanged files copied byte for byte, without the seven objects that go. **Budget: 5.0 MB for the folder** (today's is about 5.0 MB), no changed file more than 5% larger than before.
- **Generated pictures: about 15 for the pieces and 8 for the walls, 23 in all, about $1.15 at $0.05 each. Stop and ask at 32 ($1.60).** This is this plan's share of the budget the maintainer agreed to.

---

### Task A1: The ten pieces

**Files:** Create `scripts/heart-art/export_pieces.py`; modify `scripts/heart-art/prompts.py`, `scripts/heart-art/README.md`. Pictures: sources in `source/pieces/`, exports in `pieces/export/`, both new, under the art folder.

**Interfaces — Produces:** the 24 files above, and printed JSON for Task 4: `{ "<id>": { "size": [w, h], "foot": [x, y] } }` in room pixels at the size shown at scale 1.

- [ ] Python runs in a virtual environment outside both checkouts, with `numpy` and `pillow` (the system Python has no numpy).
- [ ] Do the two pieces the spec names first, the moth and the magnifying glass. Show each at 390 px room width before going on.
- [ ] Make the rest; write every prompt into `prompts.py`; count every call.
- [ ] The export script has an `if __name__ == "__main__"` guard and overwrites nothing outside `pieces/export/`.
- [ ] Contact sheets: every piece beside its card; every piece in the Heart, dark and light, at 1:1 and at 390 px; the wall pieces also mirrored.
- [ ] Commit the scripts: `feat(art): the recipe for display pieces`.

**Accept when,** by eye, checked by a second person: each piece is recognized from its card at 390 px without its name; ink and light match the room; no magenta edge at 400%; budgets hold. **The maintainer sees the sheets and says yes.** If the moth or the glass still fails, the maintainer decides whether to accept it (spec, Constraints).

### Task A2: The Heart's gallery wall

**Files:** Create `scripts/heart-art/export_gallery_wall.py`; modify `prompts.py`, `README.md`. New masks reuse `export_masks.py`, whose `FRAMES` and `MIRROR` outlines say what to replace. It reads `assets/data/heartRoom.json` from the checkout it lies in.

**Interfaces — Produces:** `hall-v2/`, a complete picture set; final wall spots (center, free width and height); the armchair's new box.

- [ ] Before anything: copy `hall/` to a dated backup, as earlier rounds did.
- [ ] Make the four edits. Compare each with its original outside the replaced areas: difference 0.
- [ ] Cut only the layers that change. Do **not** run `export_hall.py` or `export_figures.py` over the old folder. `clouds.webp` must be the `clouds-angled-d` copy, and `tint-rug.webp` cannot be made again: copy both.
- [ ] New masks: the freed wall takes the wallpaper color, with no outline of a frame left, in all three colors, ruined and repaired.
- [ ] Contact sheet: both themes, with 0, 1, 3 and 5 repairs, in the original and burgundy wallpaper; and every wall spot filled.
- [ ] Commit the script: `feat(art): the Heart's gallery wall`.

**Accept when:** no trace of a frame or mirror in any theme, repair state or color; no jump in the damask pattern at 200%; the chandelier's repair shows no seam. The maintainer says yes.

**The reviewer should try:** flicker each v2 layer against v1 and look for changes outside the frames.

---

### Task 1: A room described in data

**Files:** Create `assets/js/restoration/rooms.js`, `tests/helpers/testRoom.js`, `tests/rooms.test.js`. Rename with `git mv`: `heartRoomViewModel.js` → `roomViewModel.js`, `validateHeartRoom.js` → `validateRoom.js`, and their tests (`heartRoomData.test.js` → `roomData.test.js`). Modify `heartRoom.json`, `restorationProjects.json`, `decorConfig.js`, `decorRules.js`, `stateAdapter.js` (only what calls `isGroupUnlocked`), `scripts/validate-data.js`, and the imports in `HeartRoomController.js`.

**Interfaces — Produces:**

```js
// rooms.js. Imports data only.
export const HEART = 'heart';
export function getRoom(key)            // → room description with `key`, or null when not built
export function builtRooms()            // → room descriptions, the Heart first
export function roomOfSection(section)  // → room or null
export function roomOfProject(projectId)// → key, or null when the project has none
export function projectsOfRoom(key)     // → restoration projects, in file order

// roomViewModel.js. `room` comes first; the rest as today.
export function visibleLayers(room, repairedIds, choices = {})            // → Set<string>
export function layersAddedBy(room, projectId, repairedIds, choices = {}) // → string[]
export function pendingRepairs(room, completed, shown)                    // → string[]
export function createRoomViewModel(room, save)  // adds `room: room.key`; tints: see below

// decorConfig.js: every group has `room`. decorRules.js:
export function groupsOf(roomKey)
export function isGroupUnlocked(groupId, repairedIds)  // counts repairs of the group's own room; no `needs`: always open
export function lookOf(roomKey, { inUse, ownedIds, preview, repairedIds })
// → { [groupId]: item | null }; `null` is the original look
```

A tint in the view is `{ group, paint: [{ blend, color }], masks }`: one `color` layer from `item.tint`, or for `stone` two from `item.stone: { dodge, multiply }`. `choices` is `{ [groupId]: itemId }` for groups with `swaps: true` in `decorConfig.js`.

- [ ] Write `testRoom.js`: key `"4"`, one theme, three projects, `spots` with four floor and one wall, a `stone` tint, a swap group, an `over` layer. It is passed in as an object and is never registered.
- [ ] Failing tests:
  - `the Heart shows the same layers as before for all 32 mixes of its repairs`: write today's result into the test as a table **before** changing the code.
  - `a room with three steps shows the right layers in all eight mixes, in any order`.
  - `a layer with "choice" shows only for that item`, also for `original`.
  - `another room's repairs do not count toward atLeast, nor unlock a group`.
  - `roomOfProject: the five Heart projects, 4, 11 and 1, and null for the rest`.
  - `validateRoom` refuses: a layer missing from `stack`; an unknown project or group in `shows`; a spot outside the room; two spots with one id; a `readingCamera` that does not exist; a `room` in `restorationProjects.json` that is neither `heart` nor a key of `dungeonRooms.json`.
- [ ] Implement. `STACK` may stay in the scene until Task 2; the data already has it, and a test compares the two.
- [ ] Run Jest for the touched files and `npm run validate-data`. Commit: `refactor(rooms): describe a room in data`.

**Accept when:** the Heart looks and behaves as before; only the test room proves the new fields; no file but `rooms.js` decides which rooms exist.

**The reviewer should try:** swapping the order of repairs; an empty `shows`; removing `atLeast` from `deskclean`.

### Task 2: The picture takes a room

**Files:** Rename `HeartRoomScene.js` → `RoomScene.js` and its test. Modify `heart-room.css`.

**Interfaces — Consumes:** Task 1's data and view. **Produces:** `createRoomScene({ room, frame, onSelect, onTint })` → `{ show, hasLoaded, lookAt, destroy }`, as today. CSS class names keep the `heart-` prefix.

- [ ] Failing tests: `draws the stack of the room it is given`; `two scenes on one page have no id in common` (today both would have `heart-glow-light` and `heart-ember-light`; put the room's key in them); `the picture is named after the room`; `a stone tint is two layers, color-dodge below multiply, with one mask`; `a layer in "over" lies above the tints and below the objects`; `a layer with "choice" is requested only when first shown, and its failure does not mark the frame`; `a room without lights ignores lightChandelier`.
- [ ] Replace every use of `heartRoom` by `room`. Update the header comment: it is the contract for the CSS.
- [ ] Move the room's own colors in `heart-room.css` into variables on `.heart-room`: `--room-accent`, `--room-panel`, `--room-border`, `--room-text`, `--room-bright`, `--room-muted`, `--room-back`. Their defaults are today's values. The controller sets others from `palette`.
- [ ] In the browser: `heart-room.spec.js` and `heart-decorate.spec.js` pass unchanged on both projects. One new case mounts the test room's `stone` tint over a gray picture and reads the pixels: each channel within 2 of `min(255, a / (1 - dodge)) × multiply`.
- [ ] Commit: `refactor(rooms): the picture draws any room`.

**Accept when:** screenshots of the Heart before and after are the same in both themes with 0 and 5 repairs.

**The reviewer should try:** both rooms on one page; a browser without mask support (the tint must not cover the room).

### Task 3: The controller, the page and the sprint know their room

**Files:** Rename `HeartRoomController.js` → `RoomController.js` and its test. Create `_includes/character-sheet/room.html`. Modify `tabs/heart.html` (now only an include with `section`, `title_id`, `title`), `character-sheet.js`, `sprintStore.js`, `sprintSession.js`, `SprintClock.js`, `shellNav.js`, `TodayController.js` if it names the room. Tests: `roomController`, `sprintSession`, `sprintClock` and `shellNav`, and `e2e/heart-sprint`, `sprint-entry`.

**Interfaces — Produces:** `new RoomController(stateAdapter, form, { ...dependencies, room })`; one is built for each of `builtRooms()` whose panel is on the page. The panel carries `data-room="<key>"`. `RunningSprint` gains `room: string|null`; `session.start({ plannedMinutes, atmospheres, book, room })`.

Two optional dependencies let a room be locked without the controller knowing any rule: `isRoomOpen(roomKey)` → boolean (default: true), and `closedText(projectId)` → string or null (default: null). Plan B supplies both.

- [ ] A room that is not open shows its name, "This room is still locked.", and the way back: no picture is requested, and sprint, Decorate, theme and projects are hidden. It opens by itself when a quest event makes it open. A project with a `closedText` has the state `closed`, no start button, and that text. Test both with the test room.
- [ ] `pickDecor` takes its camera from the group (`camera` in `decorConfig.js`: `nook` for the leather, else `room`), and a group with `swaps: true` passes its item on as a `choice`.
- [ ] Failing tests: `a controller only listens to its own section`; `a record without a room still loads` (a sprint running while the update arrives); `an unknown room falls back to the Heart`; `the small clock leads to the room the sprint started in, and is hidden in every room`; `＋ → Reading sprint in a room stays there, and elsewhere opens the Heart`; `a sprint started in one room shows in the other, and is credited once`; `leaving a finished sprint in either room closes it`; `the theme button is absent for a room with one theme, and roomDecor.theme does not change`; `palette sets the variables on the room only`.
- [ ] Replace `SECTION`, `CHANDELIER`, `'nook'` and the panel selector by the room's data. `LOCKED_TEXTS` moves into the groups of `decorConfig.js` as `lockedText`, with `{have}` for the count.
- [ ] `room.html` keeps every `data-heart` part. The heading's id comes from `title_id`; no control has one.
- [ ] Commit: `refactor(rooms): one controller for every room`.

**Accept when:** all Heart specs pass; `grep -n "'heart'"` in `assets/js` finds only `rooms.js`, the map's own code and `heartWing.js`.

**The reviewer should try:** a sprint ending while the player walks from one room to another; reloading on each hash.

### Task 4: What may stand where, and the save

**Files:** Create `assets/data/displayPieces.json`, `assets/js/services/placeRules.js`, `tests/placeRules.test.js`, `tests/roomPlaced.test.js`. Modify `storageKeys.js`, `dataValidator.js` (`SCHEMA_VERSION = 26`), `dataMigrator.js`, `stateAdapter.js`, `generate-data.js`, `character-sheet/data.js`, `validateRoom.js`, `validate-data.js`, and the tests that pin version 25 (`claimedCountries.test.js:22`, `dataValidation.test.js:544`; search for others).

**Interfaces — Consumes:** `getRoom`, `roomOfProject`. **Produces:**

```js
// displayPieces.json: { imageBase, pieces: { [pieceId]: { item?: name, buff?: id,
//   kind: 'floor'|'wall', size: [w, h], foot: [x, y], effect? } } }   effect: relative to the foot

// placeRules.js, pure
/** @returns {Array<{ id, name, kind, from: 'slot'|'equipped'|'atmosphere', hasPicture }>} drawn ones first */
export function availableThings(room, { equipped, itemSlots, familiarSlots, activeBuffs })
/** @returns {{ [spotId]: pieceId }} only things that are available, drawn, of the spot's kind, each once */
export function shownPlaces(room, picks, things)
/** @returns {{ [spotId]: pieceId }} picks with the thing moved there; pieceId null empties the spot */
export function withPick(room, picks, spotId, pieceId)
export function firstPlaces(room, things)   // {} for every room but the Heart

// StateAdapter
getPlaced(roomKey)                    // → picks, or null when the room was never placed
setPlaced(roomKey, spotId, pieceId)   // → roomDecor, or null when the write was refused
placeOnce(roomKey, picks)             // → roomDecor; writes nothing if the stored record has the room
```

- [ ] Failing tests for the rules: each line of "What may stand where"; `a Garden Gnome in an item slot stands on the floor`; `a familiar in the slot of an unbuilt room is in the Heart's list, and leaves it when that room is built` (pass the test room as built); `an equipped familiar is in every room's list`; `an atmosphere with a fixed place here is not in the list`; `an active gramophone or suitcase without a pick is in the list and not in the picture`; `the same piece picked twice shows once`; `an unavailable pick shows nothing and is kept`; `first places` for each row and for all six things at once (cat 1, gnome 3, moth 4, gramophone 2, suitcase stays out).
- [ ] Failing tests for the save: `migrates 25 to 26, keeping theme, repairs, inUse and tone`; `a missing roomDecor stays missing`; `the migration places nothing`; `running it twice changes nothing`; `unknown rooms and groups survive a write`; `an array, a number or nested junk becomes {}`; `placeOnce does nothing when another tab has placed`; `setPlaced writes nothing when nothing changes`; `a refused write leaves RAM as it was`.
- [ ] `validate-data`: every piece names one existing item or buff; ids of items and buffs do not overlap; every item id is unique; a buff without a fixed place in a built room is reported unless it has a piece or the room lists it in `without`.
- [ ] Sync tests that hold a whole save (`syncRestore.test.js` and the engine's) pass with version 26.
- [ ] Commit: `feat(rooms): remember what stands where (schema 26)`.

**Accept when:** a save made at version 25 loads with nothing lost; the only way to write picks is through `StateAdapter`.

**The reviewer should try:** a version 25 file imported through the save import; a hand-edited `placed` with 10,000 entries; deleting the stored-first read in `placeOnce`.

### Task 5: Pieces in the picture

**Files:** Modify `RoomScene.js`, `roomViewModel.js`, `heart-room.css`; tests `roomScene`, `roomViewModel`.

**Interfaces — Consumes:** `shownPlaces`, `displayPieces`. **Produces:** the view gains `places: [{ spot, piece }]` and `markedSpot: string|null`. `createRoomViewModel` takes `save.places`.

- [ ] One element pair per spot (`shadow`, `picture`), at the spot's place in `objects`. Box from the piece's `size` × the spot's `scale`, with the foot on the spot. `flip` mirrors the picture, not the shadow's direction.
- [ ] A new piece replaces the old one when it has loaded; until then the old one stays, except that an emptied spot empties at once. A failed one leaves the spot empty, and the next `show()` tries again. Reuse `loadExtra` and its 8 s limit.
- [ ] A piece's `effect` is drawn at its foot and scale and goes with it.
- [ ] `markedSpot` draws a ring on the floor or a frame on the wall (`.heart-spot-mark`), hidden from screen readers.
- [ ] Tests: `the last of three quick choices wins whatever order they load in`; `a piece never delays show() nor marks the frame`; `moving a piece never shows it twice`; `a piece in front is painted over the one behind`; `the light theme warms pieces as it does objects`.
- [ ] Browser: with real layout, the foot of a piece is within 1 px of its spot at 1280, 390 and 320 px, whole room and zoomed.
- [ ] Commit: `feat(rooms): draw what stands in a room's spots`.

**Accept when:** both projects pass with one-pixel pictures, with failures and with held requests (`serveArt(...).hold`).

**The reviewer should try:** changing the theme or leaving the room while a piece loads.

### Task 6: The choosing screen

**Files:** Create `assets/js/components/PlacePanel.js`, `assets/css/place-panel.css`, `tests/placePanel.test.js`. Modify `_layouts/default.html` (stylesheet after `heart-room.css`).

**Interfaces — Produces:** `createPlacePanel({ root, getView, onOpen, onPick })` → `{ render, close, destroy }`.

```js
// getView() → { spots: [{ id, name, kind, isOpen, holds: name|null, isWaiting }],
//   things: [{ id, name, note, isHere, elsewhere: spotName|null, hasPicture }] }  // for the open spot
// onOpen(spotId|null), onPick(spotId, pieceId|null)
```

| | What the player gets |
|---|---|
| Where | On Decorate, below the colors: heading "What stands here", then "On the floor" and "On the wall", one button per spot |
| A spot's button | Its name, and what it holds: "Tome-Bound Cat", "Empty", or "Mystical Moth, not here now" when the pick is unavailable |
| Opening one | The list unfolds under it; any other closes; the spot is marked in the picture |
| The list | "Leave it empty" first, then each thing with a note: "In this room's slot", "Equipped", "Soft music this month", "Now by the hearth" |
| Without a drawing | Last, `aria-disabled="true"`, "No picture yet. Its bonus still works." A press announces the same |
| Nothing to choose | "Equip a familiar, or put one in this room's slot, and you can place it here." For walls: "an item" |
| After choosing | The picture changes at once, the list stays open, the live region says "Tome-Bound Cat now stands by the hearth." |

- [ ] Real buttons: `aria-expanded` on spots, `aria-pressed` on things. Enter and Space choose; Escape closes the list and returns focus to its spot. Focus never falls to the page when a thing disappears from the list: it goes to the spot's button.
- [ ] Opening a list calls `ignorePointerClicks()`, and a held Enter presses once, so nothing under the finger is chosen by accident.
- [ ] On the phone the picture is pinned above; after opening, the spot's button is the first thing visible below it.
- [ ] Tests for each row of the table, for names with `<` and quotes, and for updates in place (`document.activeElement` is the same element after `render()`).
- [ ] Commit: `feat(rooms): choose what stands in a room`.

**Accept when:** the whole table works by keyboard alone; targets are 44 px at 320 px width; no control has an `id`.

**The reviewer should try:** a list of 15 things on 320 × 568; a thing that disappears while its button has focus.

### Task 7: The Heart with its spots

**Files:** Modify `RoomController.js`, `heartRoom.json` (spots, `v2`, moved armchair, objects removed), `room.html` (a place for the panel inside Decorate), `.gitignore` (`/assets/images/pieces/`). Tests: `roomController`, `roomData`, new `e2e/room-placing.spec.js`; `e2e/helpers/heartRoom.js` (`serveArt` serves `heart/v2` and `pieces/v1`).

**Interfaces — Consumes:** Tasks 3 to 6; A2's boxes.

- [ ] The controller builds the list from the live save, passes `shownPlaces` to the view, and opens `PlacePanel` inside Decorate. A sprint closes it with Decorate. Choosing moves the camera to the whole room.
- [ ] First day: in `enter()`, before the first drawing, when `getPlaced('heart')` is null, call `placeOnce` with `firstPlaces(...)`. If the save refuses, show those places for this visit and try again at the next. The sprint setup's atmospheres and the active ones both come from `activeAtmospheres()`.
- [ ] Equipping, slotting and the month's end reach the room through events it already listens to (`RERENDER_EVENTS`).
- [ ] `getEquippedOrDisplayedItemNames` stays for the Environment picture and is no longer used here.
- [ ] Browser tests: `an old save with cat, gnome, moth and painting shows all four on the first visit, and again after a reload`; `an emptied spot stays empty after a reload`; `two tabs: the second shows the first one's choice`; `unequip in the inventory, and the spot is empty`; `during a sprint the pieces stay and the list is gone`; `with every picture failing, choosing still works and says so`; `at 390 × 650 and 320 × 568 the picture, the spot and the first thing are visible together`.
- [ ] Commit: `feat(heart): a gallery wall and spots for your things`.

**Accept when:** for each of the six old things, a save that shows it on `main` shows it here on the first visit. The one exception is all six at once with both atmospheres active (see Known limits).

**The reviewer should try:** first visit during a running sprint, in a hidden tab, and with a finished repair waiting to play.

### Task 8: Choosing the slot

**Files:** Modify `InventoryController.js`, `ui.js` (`createPassiveSlotCard`), the inventory CSS. Tests: `controllers.test.js` (its inventory part), new `passiveSlotCard.test.js`, `e2e/room-placing.spec.js`.

**Interfaces — Consumes:** `roomOfProject`, `getRoom`.

- [ ] A slot card says where it is: "In the Heart of the Library, from Restore the Grand Entrance". For a room not built: the room's name from `dungeonRooms.json`, and "Shown in the Heart until that room opens." Without a room: the wing's name. Today it shows the raw id.
- [ ] An empty slot card has a `<select>` **without `id` or `name`**, labelled by text, holding the inventory's familiars (or other items), and a button "Put it here". It uses the same `StateAdapter` calls as "Adopt" and "Display", which keep working.
- [ ] Tests: `fills the slot whose button was pressed, not the first`; `the thing leaves the inventory once`; `equipping it clears the slot`; `the select never reaches the saved form`.
- [ ] Commit: `feat(inventory): choose which slot a thing goes in`.

**Accept when:** with two empty familiar slots, either can be filled first.

### Task 9: Real pictures, by eye, online

**Files:** `project-docs/EXTENDING-THE-CODEBASE.md` ("The Heart of the Library room" becomes "Rooms", plus "Adding a room" and "Adding a piece"), `AGENTS.md`, `scripts/heart-art/README.md`.

- [ ] Copy the accepted art into the git-ignored `assets/images/` folders of the checkout. Compare every size in `displayPieces.json` and every box with the files.
- [ ] Look at the real page: both themes; 0, 3 and 5 repairs; every piece in every spot of its kind; all four floor spots full; all three wallpapers; 1280 × 800, 390 × 844, 390 × 650, 320 × 568; whole room and reading view. Show the maintainer.
- [ ] **STOP. The coordinator asks the maintainer: may these files go online?** Give the list, the count and the bytes: `pieces/v1` (24 files, up to 450 KB) and `heart/v2` (about 65 files, up to 5.0 MB).
- [ ] After a yes, from a dev shell, each file once: `supabase storage cp <file> ss:///tome-of-secrets-images/<folder>/<name>.webp --remote --experimental --yes --cache-control "max-age=31536000"`. `KeyAlreadyExists` means stop and ask. Leave `heart/v1` online: the live site uses it until the merge.
- [ ] Check online with GET, not `curl -I`: status 200, right size, long cache, and `Access-Control-Allow-Origin` on the masks.
- [ ] Whole Jest suite, `validate-data`, whole e2e suite, compared with the baseline. Then an independent review of the whole branch.
- [ ] Commit: `docs: rooms, spots and pieces`.

**Accept when:** the maintainer has seen the page, every file answers online **before** the PR is merged, and `git status` shows no picture.

---

## Follow-ups (add to issue #234)

The other 33 drawings. Removing `heart/v1` from the storage once no cached page asks for it. Moving the older Environment picture to the same pieces.

Found while building; the full list is in the report of Task 9:

- "Equip" with every slot of that type full says nothing, and on a slot card it leaves a hidden second copy in the inventory.
- In the reading view on a phone, the button "Whole room" covers most of the high wall spots.
- In the light theme there are bluish patches around the unrepaired lamp, and around the tea table before the nooks are repaired. Both need new pictures, so a `heart/v3`.
- The green streak above the card catalog with a colored wallpaper and few repairs, which needs a new mask.
- Decorate does not say so when the browser cannot show a bought color.

## Known limits

- Seven drawn things can stand on the floor and there are five floor spots, so all seven show only when at least two of them are in own places.
- A new player who already has one of the six old things when they first open the Heart gets it placed once too: the save cannot tell them from an old player who never changed anything in the room.
- Someone who first uses the gramophone's or the suitcase's atmosphere after the first day sees nothing new in the Heart until they place it on Decorate. *(Since 2027-01-01: until they select it.)*
- The sleeping cat and the cat that wakes are drawn only on the booth's blanket. On a floor spot the cat sits on its tomes.
- A repair moves the cat to its blanket once, as it plays. If the player does not have the cat then, it does not move later by itself. If the repair could not be recorded and plays again, the cat moves then, also from a spot chosen meanwhile.
- A gramophone or suitcase in a spot shows while its atmosphere is active, also when it is not ticked for the sprint. Before, only a ticked one showed. *(No longer so since 2027-01-01.)*
- Two devices changing the room while offline: the last one synced wins for the whole of `roomDecor`, as today.
- A first Heart visit made offline writes `roomDecor`. If another device changed its places meanwhile, the two clash, and all of this device's offline work, not only the room, moves into a cloud backup named "Clash", with no question asked. A repair's playback can already do this on `main`. *(Since 2027-01-01, so can any visit that gives a selected atmosphere a spot. Which atmospheres are selected is kept on each device and not synced, but the spot is: an old selection on a phone can take a spot that the laptop then sees as held.)*
- In the reading view floor 1, 2 and 5 are visible, floor 3 and 4 are not, and only a little of the hanging plants is.
- Until the repairs are done, their pins cover some of the hanging plants.
- In browsers without `color-mix()` (Safari before 16.2, Chrome before 111, Firefox before 113) the see-through panels have no background.
- The small clock is hidden in every room, also in a locked one, so during a sprint elsewhere only the page's title shows the time there.
- The sound is not here. `RunningSprint.room` is what a sound per room will need.

## Left for plan B

The Cursed Tome's data file, art and decorations, the new gate, two projects, two reward amounts, and the way in from the map.
