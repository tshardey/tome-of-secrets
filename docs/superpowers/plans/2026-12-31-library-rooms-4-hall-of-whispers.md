# Rooms of the Library, Plan 4: The Hall of Whispers — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Room 1 of the Shadow Quarter, the Hall of Whispers, can be entered from the map, restored in three visible steps, read in and decorated. It is the first room whose picture is not square.

**Architecture:** The shared room code learns one new, optional fact about a room: its size in pixels. The hall is then one data file, its pictures and its decorations, like the Cursed Tome. The gate, the rewards and the way in from the map exist already and get data only.

**Tech Stack:** Jekyll, vanilla ES modules, stacked pictures with CSS masks and blending, Jest + jsdom, Playwright, Python (numpy, pillow, opencv) for art, Supabase Storage.

**Spec:** `docs/superpowers/specs/2026-12-29-library-rooms-design.md`, section 3, and plan 3, `2026-12-29-library-rooms-3-cursed-tome.md`. **Where this plan differs from them, this plan wins.**

**Needs, merged into `main` first:**

- `fix/map-rooms`: a room is restored on the map by its own projects, and a built room is entered by a press. This branch also contains the fix of the Heart's doors (`heart/v3`). Task 1's pixel comparison must start from those pictures.
- The maintainer's answers to "Still to be decided" below.

**Not in this plan:** the other three Shadow Quarter rooms; sound; a light theme; a picture that pans; loading layers on demand (see "Load weight" for why it is not needed).

## Decided by the maintainer (2026-12-31)

- The room: "I had envisioned the hall with lots of mirrors and humanoid statues, perhaps art work of long dead ancestors"; "For furniture I could see benches for sitting"; "Picturing it pretty gothic"; "Probably not any windows since it's a hall"; "I think the hall would have the same brick as the cursed tome".
- The look: direction A, the mirror gallery, in the wide 16:9 picture. "I like option 2. The only thing I would change is that there should be doors at both end of the hallway. The grandma statue is also a bit out of place compared to the others." Round 3 has drawn both changes.
- "Paid choices could be different bench or mirror styles." Wall colors as in the Cursed Tome.
- Three steps with the Cursed Tome's rules, costs and rewards, and the reading prompts below, word for word. The third is new: "Fuse the Shattered Glass".
- "Let's keep cleanse the darkened halls and move it to the archive but change it to be cleanse the darkened stacks or something like that."
- The Librarian's Spirit: "maybe it's roll a d10".

## Still to be decided by the maintainer

The plan is written with my recommendation in each place. An answer that differs changes data, not tasks, except 4 and 5.

| | Question | Recommendation |
|---|---|---|
| 1 | Names and descriptions of the first two steps, and Fuse's description | The table "The projects" |
| 2 | Wording of the moved project's description and of the Librarian's Spirit | "The projects" and "The Librarian's Spirit" |
| 3 | Bench and mirror styles and prices | Two of each, 80 each: "Decorating" |
| 4 | The page on a computer | Picture wider, projects below it: "The page" |
| 5 | The view while reading | Zoomed to twice the size on the left bench |
| 6 | The first cheap object | Dried white roses at the statues' feet, as The Soaking in Nature |
| 7 | Spots, and a new display piece | Seven spots, one of them the altar; no new piece |
| 8 | Which step lights the candles | Fuse the Shattered Glass |
| 9 | The old card "Cleanse the Darkened Halls" is replaced online | Yes, same file name, lettering changed in code |
| 10 | Pictures to be paid for | About 26, $1.30; stop and ask at 28, $1.40 |

## My calls (the planner's)

1. **The size is data.** A room file may say `"size": [2720, 1530]`; without it a room is 2048 × 2048. No shared file asks which room it is in, only which shape.
2. **No `full` layer.** In the Cursed Tome `dark-full` is the other layers stacked by the export script, 551 KB that show nothing new. Here it is left out. If Task A3 sees a seam in the finished room, the cut is repaired; a `full` layer is the last resort, and fits the budget.
3. **What each step owns.** *Clean:* rubble, dust, cobwebs, holes and cracks in walls and floor. *Repair:* benches and runner, statues and altar, portraits and doors. *Fuse:* the five mirrors, the shards below them, and all candle flames.
4. **Mirror frames stay whole and in place in the ruin;** only the glass breaks. So the mirrors need no second wall mask, and one bought drawing fits before and after.
5. **The left bench keeps one sound seat in the ruin,** at the same height, so the reader has a place before Repair and one reader picture is enough.
6. **"Look closer" leaves the picture in a wide room** and stands below it. On a phone it would cover 29% of the height and two mirrors.
7. **The Librarian's Spirit's text has no colon,** although the suggested one had: the cards read a creature's name from the text before the first colon.
8. **The project ids.** They are stored in saves, so they are final once live.

## The projects

All three have `"wingId": "5"`, `"room": "1"`. Texts live only in `restorationProjects.json`; tests read them from the file. **Prompts are the maintainer's. Names of the first two and all descriptions are my suggestions.**

| | Clean | Repair | Fuse |
|---|---|---|---|
| Id | `declutter-hall-of-whispers` | `repair-hall-of-whispers` | `fuse-shattered-glass` |
| Name | Sweep the Whispering Hall | Mend the Hall's Furnishings | Fuse the Shattered Glass |
| Description | "Dust and fallen stone cover the flagstones, and cobwebs hang from wall to wall. Sweep the hall until footsteps echo again." | "The benches are broken, the runner is torn, and the keeper of the keys has lost an arm. Mend what the long dead left behind." | "Every mirror in the hall is broken, and something whispers behind the glass. Fuse the shards and light the candles once more." |
| Reading prompt | "Read a book about a cold case or missing person." | "Read a book with a rekindled relationship or a falling out." | "Read a book with a busy or chaotic cover." |
| Cost | 20 | 30 | 40 |
| `reward` | `{ "type": "resources", "monsterXp": 2 }` | `{ "type": "resources", "dollars": 30 }` | `{ "type": "passiveItemSlot", "suggestedItems": [] }` |
| `opens` | `room-unlocked` | `room-unlocked` | `room-encounters` |

**The moved project,** `cleanse-darkened-halls`: `room` becomes `"7"`, the name "Cleanse the Darkened Stacks", the description "Shadows pool between the shelves where no lantern has burned in years. Light and purification rituals are needed." Its id, cost 35, slot and prompt stay. It has no `opens`, so it still waits for the whole wing.

The library goes from 22 projects to 25, the Shadow Quarter from five to eight. The last of the eight pays the wing's 500 XP and $100, once.

### What a save sees

| Save | After this ships |
|---|---|
| Finished the moved project | Slot and item stay as they are. The slot's card says "In the Neglected Archives, from Cleanse the Darkened Stacks". Room 7 is not built, so the item can still be shown in the Heart: nothing leaves it |
| The same save, on the map | **Room 7 looks restored,** since that is its only project. **Room 1 goes back to ruins** until its three new steps are done, and the hallway with it |
| The Shadow Quarter is recorded as completed | Not paid again, "Restored. 3 new projects are available."; room 1 in ruins as above |
| All five finished, but the wing never recorded | Needs all eight, then is paid once |
| Has the moved project in the tracker | The quest keeps its old name and text, and finishing it works: it is found by its id |

Room 1's return to ruins is the same choice the maintainer made for the Cursed Tome ("All steps should count"). The pull request's text must say it.

### The Librarian's Spirit

New befriend text, room 1 only: **"Roll a d10 and read a book from that hundred of the Dewey Decimal system. A 1 is the 100s, a 2 is the 200s, and a 10 is the 000s."**

- It is written twice in `dungeonRooms.json`: `encountersDetailed[].befriend`, and `encounters["Librarian's Spirit"].befriend` with "Librarian's Spirit: " in front.
- A quest already in a tracker or archive keeps the old text ("Read a book with a ghost-like being or a mystery.") and still counts for room 1, by its room number and creature.
- Quests from before October 2025 can lack those and are matched by text. The old text therefore stays in the data as `formerBefriend`, as the Banshee's `formerDefeat` does. It is compared, never shown or drawn.

## Global Constraints

All constraints of plans 2 and 3 hold:

- **No picture in any commit.** Art sources lie only in the main checkout's git-ignored `.superpowers/heart-of-the-library/`; nothing there is overwritten. The image key is never printed or written. `cursed-tome-ref` is never opened.
- **No upload before the maintainer says yes to the list of files.** A folder online is never changed; a correction is a new folder.
- After every edit of `assets/data/*.json`: `node scripts/generate-data.js`.
- Commands run in Docker (`docker compose -p <own name> run --rm dev …`). One Playwright container at a time: `mkdir C:/Users/tierr/orca/workspaces/tome-of-secrets/.playwright-lock` before, `rmdir` after. Both browser projects.
- Everything sits inside `<form id="character-sheet">`: `type="button"`, no `id` on controls. User text goes through `escapeHtml`.
- Touch targets of 44 px; breakpoint 768 px; check 390 × 650 and 320 × 568; nothing needs hover; reduced motion; the room works with every picture missing.
- No shared file asks which room it is in. ADR-003's pipeline does not apply: a finished project pays once, directly.
- The save stays at version 26.
- **The Heart and the Cursed Tome stay pixel-identical.**
- Feature branch; the coordinator merges; no `Co-Authored-By`; do not edit this plan while building; an independent reviewer per task and for the branch.

## Review Focus

1. **A save that finished "Cleanse the Darkened Halls" or the whole wing.** Expected: slot and item untouched, nothing paid again, sentences on the map true. *Task 3*
2. **A phone held at 320 px.** The picture is 262 × 147 px. Expected: every project and spot can be reached by a full-size row, the chosen spot can be seen, "Look closer" covers nothing. *Tasks 2, 4*
3. **Reading in the ruined hall.** Expected: the reader sits on the sound end of the bench, the candle stands on the floor, nobody floats. *Tasks A2, 4*
4. **A bought mirror or bench after Repair but before Fuse, and the reverse.** Expected: bought mirrors wait for Fuse, bought benches for Repair; no old frame looks out from behind a new one. *Tasks A3, 4*
5. **An effect or piece at a scale other than 1.** The Cursed Tome never showed one on a page. Expected: feet on the floor, notes and steam at the piece's own size. *Tasks 1, 4*

## Order, and running workers in parallel

| Wave | Tasks | Why |
|---|---|---|
| Art | **A1 → A2 → A3** | One art worker, beside waves 1 and 2. Each needs a yes |
| 1 | **1** and **3** together | 1 owns the scene, its CSS and `validateRoom.js`; 3 owns projects, prompts and `validate-data.js`. No shared files |
| 2 | **2**, after 1 | The page of a wide room |
| 3 | **4**, after 2, 3 and A3's data | The room; it can start with boxes from the concept picture |
| 4 | **5**, after all | Real pictures, upload, whole suite, review |

Tasks 1 and 2 may reach `main` early: they change nothing a player sees. **Task 3 may not:** its projects must not be live without their room. The coordinator records fresh baseline numbers before wave 1. For comparison, `main` at `74245bf`: Jest 5094 passed, 1 skipped; `validate-data` 0 errors.

## Files

| File | Responsibility | Task |
|---|---|---|
| `assets/js/restoration/roomShape.js` (new) | The one place that knows a room's size and its units | 1 |
| `components/RoomScene.js`, `scripts/validateRoom.js`, `css/heart-room.css`, `css/place-panel.css`, `controllers/RoomController.js` | Use that shape | 1 |
| `_includes/character-sheet/room.html`, `heart-room.css`, `RoomController.js`, `validateRoom.js` | The page of a wide room; a spot's own camera | 2 |
| `tests/helpers/testRoom.js` | A wide test room | 1 |
| `restorationProjects.json`, `dungeonRooms.json`, `utils/encounterPrompts.js`, `scripts/validate-data.js` | Projects and prompts | 3 |
| `assets/data/hallOfWhispersRoom.json` (new), `config/decorConfig.js`, `restoration/rooms.js`, `scripts/generate-data.js`, `character-sheet/data.js`, `tabs/hall-of-whispers.html` (new), `character-sheet.md`, `.gitignore` | The room | 4 |
| `scripts/heart-art/cut_hall_of_whispers.py`, `export_hall_of_whispers.py` (new), `prompts.py`, `README.md` | Art scripts | A1 to A3 |
| `EXTENDING-THE-CODEBASE.md`, `AGENTS.md` | Docs | 1, 5 |

## How it behaves

### A room with its own shape

What assumes a square today, and the whole change:

| Where | Today | Then |
|---|---|---|
| `RoomScene.js`, `toView`, `createPiece`, `createSpotMark` | Divide both axes by 2048 | One factor for both axes, `640 / width`. Boxes in percent are divided by the room's own width and height |
| `createSvg` | `viewBox="0 0 640 640"` | `0 0 640 <view height>`, with `preserveAspectRatio="none"` |
| `lookAt` | `0.5 - center / 640 × zoom` on both axes | The y axis uses the view height |
| `createEffect` | `steam` has no scale | An optional `scale`, as `notes` has |
| `heart-room.css` | `aspect-ratio: 1`; the frame's width doubles as its height in two `scroll-margin-top` rules, one of them in `place-panel.css` | `aspect-ratio: var(--room-ratio, 1)` and `--heart-frame-height` |
| `validateRoom.js` | Its own `ROOM_SIZE` for both axes | `roomShape` |

Layers, figures and masks are percent of the room and need nothing. The hall is 2720 × 1530, so its view is exactly 640 × 360, and one unit is 4.25 px.

`preserveAspectRatio="none"` is there because the frame has a 1 px border inside its size: at 332 × 187 the inner box is a hair wider than 16:9, and the outlines would shift against the pictures. In a square it does nothing.

### The page

| | Computer, 1280 × 800 | Phone, 390 × 844 | Phone, 320 wide |
|---|---|---|---|
| The Cursed Tome | 557 × 557 | 332 × 332 | 262 × 262 |
| The hall, nothing changed | 557 × 313, an empty half column below | 332 × 187 | 262 × 147 |
| **The hall, recommended** | **about 619 × 348, projects below it** | 332 × 187, "Look closer" below | 262 × 147, the same |

- **Computer.** Three choices: (a) leave it, with the empty half column; (b) the picture across the whole width, 533 px tall, which pushes the timer below the window's edge; (c) **recommended:** columns of `2fr` and `minmax(300px, 1fr)`, and the list of projects under the picture. (c) is CSS only.
- **"Look closer" and "Skip"** stand below the picture in a wide room, at every width. In a square room they stay exactly where they are.
- **Tap targets on a phone.** Three broad bands are the outlines (the mirrors' is about 171 × 75 px), all above 44 px. A single mirror or spot is not; the rows in the lists are the full-size way to each, as they are today.
- **Choosing a spot** on a phone zooms to it. A cat is about 17 × 21 px in the whole hall. A spot may name a `camera`; without one the whole room is shown, as today.
- **Reading.** Camera `[253, 225, 2]`: the left bench with the reader, the altar, and three statues with their heads. The reader is about 57 px tall on a phone, against 29 px in the whole hall. The page mock-ups of round 3 cut the heads off because they looked lower.
- **Repairs play** at the cameras below; everything else shows the whole hall.

### The eight mixes

Files are `dark-<layer>.webp`. Bottom to top:

| Layer | `shows` | Content |
|---|---|---|
| `ruined` | always | The whole hall, broken but swept; mirrors broken, shards below them, all flames out |
| `shell` | Clean | Mended walls and floor |
| `ends` | Repair | Both doors and the four portraits |
| `statues` | Repair | Four statues and the altar with its step (they overlap, so they are one layer), candles unlit |
| `benches` | Repair | Both benches and the runner |
| `mirrors` | Fuse | Five whole mirrors, and clean floor where the shards lay |
| *over the wall color:* `mirrors-<style>` | Fuse, and that `choice` | The bought frames |
| `benches-<style>` | Repair, and that `choice` | The bought benches |
| `clutter` | not Clean | Rubble, dust, cobwebs |
| `glow` | Fuse | Flames and light of the four sconces, and their warm spot in the glass |
| `glow-altar` | Fuse and Repair | Flames and light of the two altar candles |

**The floor below the mirrors belongs to Fuse,** so no crack, hole, rubble or cobweb may lie there or over a mirror. A project finished elsewhere plays on the first visit, as in the Cursed Tome.

### Spots, cameras and fixed things

Spots in room px, from round 3's report, read by eye there and to be measured in Task A1. Scale is about 0.7, since everything in the hall is drawn smaller than in the Cursed Tome.

| Spot | Kind | Name | Foot or center | Note |
|---|---|---|---|---|
| `altar` | floor | On the altar | (1360, 811) | The main display place |
| `floor-1` | floor | By the left door | (634, 950) | Shards lie here in the concept: move them |
| `floor-2` | floor | By the right door | (2070, 950) | The fallen arm and shards come close: move them |
| `floor-3` | floor | In the left corner | (348, 1140) | A fallen stone lies here: move it |
| `floor-4` | floor | In the right corner | (2376, 1140) | |
| `wall-1`, `wall-2` | wall | Left of / right of the hall | (456, 655), (2263, 655) | `flip` on the right. Only 110 px free: see A1 |

Items hang on walls and familiars stand on floors, as everywhere. The altar therefore holds familiars and standing atmosphere pieces. Showing an item there would need a standing drawing of every item; that is not planned.

**Cameras** (640 × 360 units, to be corrected by eye): `room` [320, 180, 1]; `reading` as above; `hall` [320, 190, 1.15] for Clean; `benches` [320, 235, 1.6] for Repair; `mirrors` [308, 116, 1.6] for Fuse; `left` [146, 225, 2.2] and `right` [494, 225, 2.2] for the spots at each end; `altar` [320, 180, 2.4].

**Pins:** Clean (90, 285), Repair (320, 285), Fuse (320, 90).

**The reader** sits left of the middle of the left bench, seat about (930, 1177), and is about 235 px tall.

| Atmosphere | Here | Before Repair |
|---|---|---|
| The Cozy Hearth | A low brazier between the benches, foot about (1360, 1110), inside the reading view and lower than the altar's top | the same |
| The Candlight Study | Candle on the bench beside the reader | On the floor beside the bench |
| The Herbalist's Nook | Cup on the bench beside the candle | On the floor beside the bench |
| The Soaking in Nature | Dried white roses at the statues' feet | the same |
| The Soundscape Spire, The Wanderer's Path, The Excavation | In a floor spot, if the player puts them there | the same |
| Head in the Clouds | Not shown (`without`) | |

### Decorating

| Group | Choices | Price | Opens |
|---|---|---|---|
| `whispers-walls`, "Stone" | Painted stone (free), `whispers-walls-light-grey` `#867d74`, `-dark-grey` `#4a4a4a`, `-red` `#7a3730`, `-wine` `#4d3131` | 60 each | always |
| `whispers-mirrors`, "Mirrors" | Gilded arches (free), `whispers-mirrors-thorns`, "Iron thorns": black iron with thorns and roses; `whispers-mirrors-moons`, "Silver moons": silver with moons and stars | 80 each | Fuse |
| `whispers-benches`, "Benches" | Oak and red velvet (free), `whispers-benches-stone`, "Carved stone": pale stone with a dark cushion; `whispers-benches-iron`, "Wrought iron": pointed arches | 80 each | Repair |

`lockedText`: "Fuse the glass to choose the mirrors." and "Mend the furnishings to choose the benches." The styles come from the art worker's lists.

**A style is one drawing,** placed five times (mirrors) or twice (benches) by the export script: round 3 drew all five frames the same size, the middle one only 70 px higher. The drawing covers the whole outline of the original. A mirror style is a frame with an open middle, so the hall's own glass and light show through. A bench style keeps the seat's height and place, so the one reader fits.

`stone` values come from the export, by plan 3's formula. The palette is the Cursed Tome's, value for value.

### Load weight

The project's limit is 2048 KB for a visit. Measured in the Cursed Tome: 1740 KB on arrival in every state, because `RoomScene.js` loads every layer at once, and 2074 to 2192 KB in the worst cases after a sprint.

The hall's whole picture is 368 KB restored and 413 KB ruined at the same quality. Without `full` I estimate **about 1100 KB on arrival and 1600 KB in the worst case**. **Loading on demand is therefore not part of this plan** and stays in issue #234. Task 5 measures: at most 1300 KB on arrival and 1800 KB in the worst case. Above that, ask the coordinator.

### Saves

**No schema change.** `roomDecor.placed` is keyed by room and spot, `inUse` by group, and projects, purchases and `shownRepairs` are lists of ids; all are open sets. A device with older code keeps what it does not know. Task 4 proves both with tests.

---

## The art

**What exists:** round 3 in `C:/Users/tierr/AppData/Roaming/orca/chat-scratch/25fc43c97345a3833be10169f4f3056c/whispers/concepts/round3/`: `h3-restored.png` and `h2-ruined.png`, 2720 × 1530, 0 px apart in 19 places. They are far better starting points than the Cursed Tome had. What they lack:

| Picture | Lacks |
|---|---|
| Restored | Portraits look like photographs; the keeper's keys come close to mirror 4; a doubled joint above mirror 5; little room for a wall piece at either end |
| Ruined | Everything is in one picture, clutter included; shards and rubble lie on spots; a trace of warm light before the altar; the altar candles are gone, not out; the runner's torn ends reach past its outline; the left bench has no clearly sound seat |

| Step | New pictures |
|---|---|
| A1. Finished room, corrected; most of it in code | 4 |
| A2. Swept ruin | 4 |
| A2. Clutter over it, cut out as the difference | 2 |
| A2. Two bench styles, two mirror styles | 7 |
| A2. Roses at the feet of the statues | 2 |
| A2. The reader on the bench | 3 |
| A2. Three quest cards | 4 |
| **Together** | **26, about $1.30 at $0.05 each. Stop and ask at 28 ($1.40)** |

Concept rounds 1 to 3 used 21 pictures, about $1.05, and are not counted here. Brazier, candle and cup are cut again in code from the Cursed Tome's sources, at this room's scale.

**Upload folder `assets/images/hall-of-whispers/v1/`:**

| Files | Count | Budget |
|---|---|---|
| `dark-ruined` | 1 | 2720 × 1530, 450 KB |
| The other 8 layers | 8 | cropped, 700 KB together |
| `dark-mirrors-thorns`, `-moons`, `dark-benches-stone`, `-iron` | 4 | 280 KB together |
| Masks `stone-walls`, and `stone-<piece>` with `stone-<piece>-ruined` for `shell`, `ends`, `statues` | 7 | 80 KB together |
| `reader`, `reader-shadow`, six `skin-<tone>` | 8 | 100 KB together |
| `brazier`, `candle`, `tea`, `nature` (the roses), each with `-shadow` | 8 | 120 KB together |
| **Together** | **36** | **at most 1.75 MB** |

Also in `other-quests/`: `card-face-restoration-<id>.png` for the three new projects, and the changed `card-face-restoration-cleanse-darkened-halls.png`; PNG, 848 × 1264, at most 1.4 MB each. The names are drawn on the cards, so **the names must be decided before Task A2 draws them.** Map pieces do not change.

### Task A1: The finished room

**Files:** `scripts/heart-art/prompts.py`, `cut_hall_of_whispers.py`. Picture: `source/hall-of-whispers/restored.png`.

- [ ] Correct the four lacks of the restored picture. The keys move at least 15 px clear of mirror 4's frame.
- [ ] Make room for wall pieces: move the inner portrait and the door on each end wall apart until about 160 px are free, still with four portraits. If that spoils the wall, say so and stop: the maintainer then chooses between small pieces and no wall spots.
- [ ] Measure every spot: foot, free width and height, scale. Try a familiar on each floor spot and the altar, an item on each wall spot, and the Cursed Tome's reader on the bench, at 1:1 and at 390 px wide.
- [ ] Commit the scripts: `feat(art): the finished Hall of Whispers`.

**Accept when,** by eye: all spots are free; the altar's top is empty; five equal frames; no window, no text. **The maintainer says yes before A2 starts:** every other picture is an edit of this one.

### Task A2: The ruin, the clutter and the choices

**Files:** `prompts.py`, `cut_hall_of_whispers.py`. Pictures of the table's A2 rows.

- [ ] The swept ruin: name what broken looks like, piece by piece. Left bench: back broken and right end down, **left seat sound and level**. Shards only directly below the mirrors, off every spot. Arm with keys, fallen portrait and stones off every spot. All candles there, unlit. No warm light. Frames unmoved.
- [ ] The runner's torn ends stay inside its restored outline, or `benches` is cut to cover them.
- [ ] Clutter: nothing over mirrors, the shard floor, benches or spots.
- [ ] Styles: drawn once each, into a close-up of the finished room, from words only.
- [ ] Alignment ruined against restored: 0 to 1 px, in the 19 places of round 3.
- [ ] Cards: three new ones in the style of the wing's; the old card's name changed in code to "Cleanse the Darkened Stacks". Its picture, a hall of shelves, already fits.
- [ ] Contact sheet: finished, swept, cluttered; both styles of each; the fixed things in both states; the reader in both states; four cards.
- [ ] Commit: `feat(art): the hall in ruins, and its choices`.

**Accept when:** each step makes a difference you can see at 390 px; the maintainer says yes to the sheet, and to the four bought styles in particular.

### Task A3: Layers and masks

**Files:** Create `export_hall_of_whispers.py` (with a `__main__` guard); `README.md`.

**Interfaces — Produces:** the files above in `hall-of-whispers/export/`, and printed JSON for Task 4: boxes, masks, outlines, pins, glows, embers, steam, spots and `stone` values. Percent boxes use width for x and height for y; units are px / 4.25.

- [ ] `W, H = 2720, 1530` once at the top. Import only helpers that do not assume a size. **Do not rewrite the Cursed Tome's scripts:** they import a square size, and their pictures are online.
- [ ] Contact sheet of all eight mixes, each with painted stone, light grey and wine: 24 pictures. Then the finished room with each bought style, with Fuse or Repair missing too.
- [ ] Compare the finished stack with `restored.png`: no seam at 200%.
- [ ] Check spots against effects: no glow or flame washes out a spot, the altar in particular (the Heart needed a fix for this).
- [ ] The script checks its own file list and budgets, and stops on a missing or extra file.
- [ ] Commit: `feat(art): the Hall of Whispers in layers`.

**Accept when:** no doubled, floating or missing thing in any mix, no thin rim on red or wine stone (the Cursed Tome still has one), budgets hold. A second person checks every picture.

**The reviewer should try:** Fuse alone and Repair alone at 200%, where mirrors, statues and floor meet the ruin; a stone bench over the runner.

---

### Task 1: A room with its own shape

**Files:** Create `assets/js/restoration/roomShape.js`, `tests/roomShape.test.js`. Modify `RoomScene.js`, `heart-room.css`, `place-panel.css:175`, `RoomController.js` (`dressPanel`), `scripts/validateRoom.js`, `EXTENDING-THE-CODEBASE.md` (the units). Tests: `roomScene`, `roomScenePieces`, `roomSceneAnyRoom`, `roomData`, `roomController`; `tests/helpers/testRoom.js`.

**Interfaces — Produces:**

```js
/** @returns {{ width: number, height: number, ratio: number, viewWidth: 640, viewHeight: number, unit: number }}
 *  `ratio` is width / height; `unit` is view units per room px, the same on both axes. */
export function roomShape(room)
```

Room data: optional `size: [width, height]` in px. CSS on the panel: `--room-ratio`; from it `--heart-frame-height: calc(var(--heart-frame-size) / var(--room-ratio, 1))`. On phones `--heart-frame-size` is `min(100vw - 58px, 50vh * var(--room-ratio, 1))`. `testRoom.js` exports `wideTestRoom`: `testRoom` with `size: [2720, 1530]` and boxes and spots that lie inside it.

- [ ] **Before any change,** save screenshots for the pixel comparison: real pictures, reduced motion; the Heart in both themes and the Cursed Tome; whole room, reading, Decorate with a spot open, a repair's camera; at 1280 × 800, 390 × 844 and 320 × 568. Keep the script and pictures outside the repository.
- [ ] Failing tests:

```js
test('a room without a size is 2048 px square', () => {
    expect(roomShape({})).toEqual({ width: 2048, height: 2048, ratio: 1, viewWidth: 640, viewHeight: 640, unit: 0.3125 });
});
test('the wide room is 640 by 360 units', () => {
    expect(roomShape({ size: [2720, 1530] })).toMatchObject({ viewWidth: 640, viewHeight: 360 });
    expect(1 / roomShape({ size: [2720, 1530] }).unit).toBeCloseTo(4.25, 10);
});
```

- [ ] More failing tests: `the outlines use the room's own view` (viewBox `0 0 640 360`); `a camera in a wide room centers its own middle` (`[320, 180, 1]` gives no shift; `[320, 270, 2]` gives 0% across and -100% down); `a piece in a wide room keeps its shape` (the box's percent width × 2720 and height × 1530 have the drawing's ratio, and its foot is on the spot); `a spot's mark stands on its foot`; `steam and notes take their scale`; `the panel carries the room's ratio`.
- [ ] Guard tests for the two real rooms, with today's numbers written out: viewBox, the transform of every camera, one piece's box per room.
- [ ] `validate-data`: `size`, if there, is two positive whole numbers; spots are checked on both axes with the room's own size (a foot at y 1600 fails in the hall and passes in a square). `roomData.test.js` copies page files for the script: add `roomShape.js` there.
- [ ] Implement by the table "A room with its own shape". `git grep -nE "\b(640|2048)\b" assets/js/components assets/js/restoration scripts/validateRoom.js` then finds a size only in `roomShape.js`; comments say "a room's px" instead of 2048. `flameMask` stays: only the Heart has flames to light.
- [ ] Take the screenshots again and compare: **0 differing pixels in every one.**
- [ ] Commit: `feat(rooms): a room has its own width and height`.

**Accept when:** the comparison is empty and no older test had to change its expected value.

**The reviewer should try:** their own pixel comparison, with a piece in every spot; a wide room in a frame of odd width, outline against picture.

### Task 2: The page of a wide room

**Files:** `_includes/character-sheet/room.html`, `heart-room.css`, `RoomController.js`, `validateRoom.js`. Tests: `roomController`, `roomData`, `e2e/two-rooms.spec.js` (the test's own room gets a wide version).

**Interfaces — Consumes:** `roomShape`. **Produces:** `data-shape="wide"` on the panel when `ratio > 1.2`; optional `camera` on a spot, the name of one of the room's cameras.

- [ ] Failing tests: `a spot with a camera is looked at through it, one without through the room's`, for `openPlace` and `pickPlace`; `closing the spot shows the whole room again`; `validate-data names an unknown camera of a spot`.
- [ ] "Look closer" and "Skip" move out of `.heart-frame` into a new wrapper `.heart-stage` around the frame. The wrapper has the frame's width, so a square room can lay them over the picture where they are now (10 px inside the frame's border). In a wide room they stand below the frame, and the sticky picture and the scroll margins count their height.
- [ ] Computer, wide, neither decorating nor reading: columns `minmax(0, 2fr) minmax(300px, 1fr)`, rows `auto 1fr`; `.heart-room__side` becomes `display: contents`, the timer spans both rows on the right, the projects stand below the picture. While Decorate is open the side stays one column, so that the picture can stay in sight.
- [ ] In the browser, with the wide test room, on both projects: `at 390 × 650 and 320 × 568 the picture, the spot and the first thing are visible together` (as in `room-placing.spec.js`; there it asks for a picture above 150 px, here above 140); `Look closer covers no part of the picture`; `the timer's start button is in the window at 1280 × 800`; `Tab goes from the timer to the projects`.
- [ ] Repeat Task 1's pixel comparison: 0 differing pixels.
- [ ] Commit: `feat(rooms): a wide room's page`.

**Accept when:** the square rooms are unchanged, and the coordinator has seen the wide page in both sizes.

**The reviewer should try:** Decorate with a long list of things, scrolled; a repair playing with "Skip" on a phone; 769 px width.

### Task 3: Projects and prompts

**Files:** `restorationProjects.json`, `dungeonRooms.json`, `encounterPrompts.js`, `scripts/validate-data.js`, `EXTENDING-THE-CODEBASE.md` ("Changing a dungeon encounter's prompt"). Tests: `encounterPrompts`, `DungeonRewardService`, `dungeonDeckService`, `projectGate`, `restorationRewards`, `libraryRoomSteps`, `libraryMapViewModel`, `passiveSlotCard`, `characterSheet`, `e2e/finish.spec.js`, `e2e/restoration.spec.js`.

**Interfaces — Produces:** the three ids of "The projects"; `encounterHasPrompt(encounter, prompt)` also knows `formerBefriend`.

**The prompt first, with its own commit:**

- [ ] Failing tests: `an old Librarian's Spirit quest without a room number still counts for room 1`, active and finished, in each file that asks `encounterHasPrompt`; `one drawn now has the new text`; `formerBefriend never reaches a drawn quest or the page`; `the archive still names the card "Librarian's Spirit"`.
- [ ] `validate-data`: `formerBefriend` follows `formerDefeat`'s rules.
- [ ] Commit: `feat(prompts): the Librarian's Spirit rolls a d10`.

**Then the projects:**

- [ ] Failing tests: `the hall's first two steps open with the room, Fuse with both encounters`; `the moved project still waits for the whole wing and is a step of no room` (it is listed with the wing); `the eighth project of the Shadow Quarter pays 500 and 100, the seventh nothing`; `Clean pays 60 XP and Repair $30, on top of the quest base`; `Fuse gives an item slot of room 1`.
- [ ] Failing tests for old saves, one per row of "What a save sees". Among them: `an item in the moved project's slot is still offered in the Heart`; `a quest with the old name finishes the project`; `a recorded wing is not paid a second time by the three new steps`; `room 7 restored, room 1 and the hallway in ruins`.
- [ ] Update the older tests that name five projects or "Cleanse the Darkened Halls" (`git grep -n "Darkened Halls\|fifth project" tests`). Where a test uses that project as an example of room 1, give it a new example; do not weaken what it checks.
- [ ] A misspelled amount in `reward` pays nothing today, without a word. `validate-data`: a `resources` reward has only the keys the rewards code pays, each a positive number.
- [ ] Commit: `feat(restoration): three steps for the Hall of Whispers`.

**Accept when:** the texts equal the tables above, character by character.

**The reviewer should try:** deleting `formerBefriend` (tests must fail); a device with older code that receives a quest for one of the new projects by sync: what it shows, and that the quest can be finished after a reload.

### Task 4: The room

**Files:** see the table. Tests: `roomData`, `decorRules`, new `tests/hallOfWhispers.test.js`, new `e2e/hall-of-whispers.spec.js`; `serveArt` also serves `hall-of-whispers/v1`.

**Interfaces — Consumes:** Tasks 1 to 3; A3's JSON; `isRoomOpen` and `closedText` as they are.

- [ ] **First** the `.gitignore` line `/assets/images/hall-of-whispers/`, before any art is copied.
- [ ] Write `hallOfWhispersRoom.json`: `key: "1"`, `section: "hall-of-whispers"`, `name: "The Hall of Whispers"`, `themes: ["dark"]`, `size: [2720, 1530]`, `lights: null`. Follow "Adding a room" in the extending guide. Each spot at an end has the camera of that end; the altar its own.
- [ ] The candle and the cup are two objects each, with `sameFile`, as in the Cursed Tome.
- [ ] Unit tests: `the eight mixes show exactly the layers in the plan's table`; `bought mirrors show only after Fuse, bought benches only after Repair`; `every camera stays inside the room`; `the reader has a seat in all eight mixes`; `no outline is smaller than 44 px at 320 px width`; `the pieces with their scale lie inside the room at every spot`.
- [ ] Unit tests for saves: `a room, a spot and a group this code does not know survive a load, a change and a save`; `the schema version is 26`; `a slot from Fuse shows its item in the hall, not in the Heart`.
- [ ] In the browser: `press room 1 on the map, enter, and Back returns to the same room`; `a locked hall shows the message and requests no picture`; `the three steps in two different orders, each played once`; `a sprint runs, ends and pays the same points`; `buy a color, a mirror and a bench, reload`; `a familiar on the altar is still where it was in the Heart`; the hall with every picture failing; 390 × 650 and 320 × 568.
- [ ] By eye on the map: room 1's outline is wide and low; "open to enter", the lock and the name fit it.
- [ ] Commit: `feat(rooms): the Hall of Whispers`.

**Accept when:** no file of the shared room code changed. `git diff --stat` shows it. If one must, stop and tell the coordinator: Task 1 or 2 missed something, and the fix belongs there with its own test.

**The reviewer should try:** walking between all three rooms during a sprint and during playback; reading in the ruined hall with candle and cup; the gramophone on the altar with its notes.

### Task 5: Real pictures, by eye, online

- [ ] Copy the accepted art into the git-ignored folders; compare boxes and sizes with the data.
- [ ] By eye on the real page: eight mixes; five stones; three mirrors, three benches; every spot full and empty; fixed things in both states; six skin tones; whole hall and reading view; 1280 × 800, 390 × 844, 390 × 650, 320 × 568.
- [ ] Measure the load: arrival in the ruined and in the finished state, and the worst case after a sprint, against "Load weight".
- [ ] Show the maintainer the page and all texts.
- [ ] **STOP. The coordinator asks the maintainer: may these files go online?** 36 files in `hall-of-whispers/v1`, 3 new cards, and **one card that replaces a file already online**. After a yes, upload from the main checkout with the default Docker project (another `-p` name has no login), each file once. Check each with GET, the masks also for `Access-Control-Allow-Origin`.
- [ ] The replaced card goes last, right before the merge: `storage cp` refuses to overwrite, so the old file is deleted first, after a copy of it was kept. It is served with `max-age=3600`: players see the new name within about an hour.
- [ ] Whole Jest suite, `validate-data`, whole e2e suite against the baseline. Known to fail now and then: `shell.spec.js:224`, `sprint-entry.spec.js:416`.
- [ ] Docs: "Adding a room" and `size`, a spot's `camera`, `formerBefriend` in `EXTENDING-THE-CODEBASE.md`; the new data file in `AGENTS.md`; the art README's run order.
- [ ] **Independent review of the whole branch** with the five Review Focus points.
- [ ] Commit: `docs: the Hall of Whispers`.

**Accept when:** the maintainer has seen the page, every file answers online before the merge, and `git status` shows no picture.

---

## Follow-ups (add to issue #234)

Drop `full` from the Cursed Tome too, 551 KB on every visit. Loading layers on demand, now less urgent. Standing drawings of items, so that the altar can show them. Remove `card-back-wing-*.png` online.

## Known limits

- Dark theme only.
- Things look small in the whole hall on a phone; choosing a spot or reading zooms in.
- The right bench is cut by the edge of the reading view.
- Items cannot stand on the altar.
- The bought benches and mirrors have no ruined version; before their step the hall's own broken ones show.
- Room 1 goes back to ruins on the map for a player who had finished its old project.

## What the other three rooms reuse

- **As they are:** `size`, a spot's camera and the wide page, whatever the shape; the gate, rewards, palette, stones, reader, brazier, candle and cup; the layer table with three steps and no `full`.
- **The Neglected Archives** has its slot project now, and needs its first two. Its map look then waits for all three. An item in the moved slot leaves the Heart on the day that room opens.
- Each new pair of projects raises the wing's bar again. A wing already completed stays completed.
