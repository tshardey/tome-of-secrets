# Rooms of the Library, Plan 3: The Cursed Tome — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Room 4 of the Shadow Quarter, the Cursed Tome, can be entered from the map, restored in three visible steps, read in and decorated.

**Architecture:** The room itself is one data file, its pictures and its decorations, drawn by the shared room code of plan 2. The new code is outside the room: one module that decides when a restoration project may start, one that says what a finished project or wing pays, and the way in from the map.

**Tech Stack:** Jekyll, vanilla ES modules, stacked pictures with CSS masks and blending, Jest + jsdom, Playwright, Python (numpy, pillow) for art, Supabase Storage.

**Spec:** `docs/superpowers/specs/2026-12-29-library-rooms-design.md`, section 3 and "Decided by the maintainer after the builder check". **Where this plan and the spec differ, this plan wins.**

**Needs:** plan 2, `2026-12-29-library-rooms-2-placing.md`, merged into the same branch: the room registry, `spots`, `shows`, `over`, `stone` tints, `swaps`, `isRoomOpen`, `closedText`. **If a task here needs a change in `RoomScene.js`, `roomViewModel.js` or `RoomController.js`, stop and tell the coordinator:** plan 2 missed something, and the fix belongs in the shared code with its own test.

**Not in this plan:** the other four Shadow Quarter rooms; a light theme; the sound (postponed by the maintainer, 2026-12-29); the other wings' gates and rewards; new sprint or point rules.

## Decided by the maintainer (2026-12-29)

- The look: direction B, round 3. Dressed stone, the tome in its case and gates, a hooded statue, skulls and candles. No alchemy.
- Three steps in any order: Declutter, 20 blueprints, 60 XP ("twice a monster's 30"); Repair the furniture, 30 blueprints, $30; Seal the Cursed Vault, 40 blueprints, the familiar slot.
- "I like the idea of being able to clean and repair the room when you unlock it." The slot's step can start **either way**: both of the room's encounters are completed, or the whole wing is cleared as today. "You can also do the slot quest if you've completed both encounters for a room." Wings whose rooms have no steps keep today's wing gate.
- The 60 XP and the $30 come **on top of** the $15 every finished quest pays.
- The names "Clear the Tome's Chamber" and "Mend the Chamber's Furniture", and the reading prompts of all three steps, word for word as below. The Banshee's defeat prompt changes in room 4 only.
- 60 points for each stone color, 80 each for the other statue and the stained glass. Statue and glass can be bought once the furniture is repaired.
- The art budget, as in plan 2: both plans together about $2.35; stop and ask at 68 pictures, $3.40. Uploads are asked for separately, with the list of files.
- "All steps should count." The Shadow Quarter then pays 500 XP and $100.
- A player who already sealed the vault finds "the tome case should be repaired but nothing else".
- "Same timer, points and atmospheres, just a different room", in the wing's colors.
- Wall colors light grey, dark grey, red and wine; other statues or stained glass as choices of the room.
- "The chair is the right size but the reader needs to be a bit bigger."
- "I think having a few custom situated things for each room will help it feel more dynamic."

**In the approved spec, marked as calls of its writer:** dark theme only; the room can be entered once unlocked; at least three atmospheres with a fixed place; one statue and one window to buy; the painted stone is free, the four colors cost what the Heart's do and wait for no step; a completed wing is not paid again.

## My calls (the planner's)

1. **Clutter is a picture on top.** The base shows the room broken but swept, and rubble, cobwebs and loose books lie over it until Declutter is done. So all eight mixes come from one set of pictures, and no cobweb needs a version for repaired furniture.
2. **What each step owns:** anything broken *off* a piece (the statue's hand and staff, the chair's arm, the toppled table, the torn rug, the window pane) belongs to Repair. Loose things, rubble, cobwebs and the holes in walls and floor belong to Declutter. The alcove with case and gates, all flames and the green mist belong to the vault.
3. **A room already started is never locked again:** any of its steps in progress or finished keeps it open.
4. **Four fixed atmospheres:** an iron brazier, a gramophone on a wall shelf, a candle and a cup on the tea table. The armchair ("Head in the Clouds") is not shown here: it fits no spot.
5. **The project ids.** They are stored in saves, so they are final once live.
6. **The two descriptions,** for the maintainer to edit.
7. **Very old Banshee quests are matched by a kept copy of the old text,** not by changing saves ("The prompts" below).

## The two new projects

Names and prompts are the maintainer's, word for word. **The descriptions are my suggestions, for the maintainer to edit.** All of it lives only in `restorationProjects.json`; changing it needs no code. Tests read it from the file and never repeat it.

| | Declutter | Repair |
|---|---|---|
| Id | `declutter-cursed-tome` | `repair-cursed-tome` |
| Name | Clear the Tome's Chamber | Mend the Chamber's Furniture |
| Description (mine) | "Rubble, cobwebs and loose pages bury the chamber floor. Sweep it clean before something nests there." | "The chair is torn, the cabinet shattered, and the stone warden has lost a hand. Mend them with care." |
| Reading prompt | "Read a true story that is wilder than fiction." | "Read a book with a vintage cover." |
| Cost | 20 | 30 |
| `reward` | `{ "type": "resources", "monsterXp": 2 }` | `{ "type": "resources", "dollars": 30 }` |
| `opens` | `"room-unlocked"` | `"room-unlocked"` |

Both have `"wingId": "5"`, `"room": "4"`. `seal-cursed-vault` gains `"opens": "room-encounters"` and a new prompt; the rest of it stays.

**Every quest that is finished also pays the $15 quest base** (`GAME_CONFIG.rewards.questBase.dollars`), restoration quests too. So Declutter brings 60 XP and $15, and Repair $45 in all.

### The prompts

| Where | Old | New |
|---|---|---|
| `seal-cursed-vault`, `completionPrompt` | "Read a book featuring curses or dark magic." | "Read a book with a creature that stalks in the night." |
| Banshee's **defeat**, room 4 only | "Read a book with a ghost-like being or a death theme." | "Read a book with mist or particles on the cover." |

"Particles" is vague on purpose: the maintainer is "kind of thinking of particle effects in video games". Nobody rewords it.

- **Room 4 holds the Banshee's text twice** in `dungeonRooms.json`: `encountersDetailed[].defeat`, and `encounters.Banshee.defeat` with "Banshee: " in front. Both change. Room 7's Banshee and room 7's challenge, which use the old words, stay, and so do all befriend texts.
- **Quests already in a save keep the text they were drawn with,** active or finished. Restoration projects are found by id, so the vault's new prompt needs nothing more.
- **Dungeon quests are found by `roomNumber` and `encounterName`,** stored since commit `3d4776d` (2025-10-30). Only quests saved before that can lack them, and those are matched by their text. After the change such a quest would count for room 7 and no longer for room 4. That could close a vault that was open.
- **My recommendation: keep the old text in the data.** Room 4's `encounters.Banshee` gains `"formerDefeat": "Banshee: Read a book with a ghost-like being or a death theme."`. It is only compared, never shown or drawn. Old quests then count for rooms 4 and 7, exactly as today, also in imported files and synced parts. A one-time step that fills the missing fields is worse here: rooms 4 and 7 shared the text, so the step would have to guess one room and take the other away.
- No card changes: the vault's card shows only names, and the Banshee's only "Banshee" and "Monster".

## Carried over from plan 2 (added 2026-12-30, after it was merged as PR #254)

Plan 2 was built and reviewed; these points come from its reports and reviews and hold over older lines of this plan.

- **Own places exist.** A spot may have `only` and `object` (plan 2, "A room's own places"). This room may use them for a thing that suits it; none is required.
- **Fixed things in two places.** One picture file can lie in several places through `sameFile`. The candle and the cup (on the tea table, or on the floor before Repair) use it, shadows included, or are exported as two files each.
- **Colors.** The room's colors are eight variables, the plan's seven and `--room-edge`. `#8B0000` as an edge has only 1.6 : 1 on this room's panel: choose a lighter edge by eye that still reads as the wing's red, and check 3 : 1 for edges and focus rings. Buttons and panel headings do not follow a room's palette yet and keep the site's gold: Task 4 may add variables for them in `heart-room.css`, with today's values as defaults, the Heart pixel-identical.
- **Glows and effects** stay off the spots, so that nothing a player places is washed out (the Heart needed a fix for this).
- **The way in.** `LibraryPanel.js` draws "Enter the room" only for the Heart, and `libraryRenderer.js` has only `enterHeart()`: Task 3 generalizes both. `room.html` already takes the way back as a parameter.
- **The gate meets the controller** through `isRoomOpen` and `closedText`, passed in `character-sheet.js`; `RoomController` already takes both. A room stays open while a sprint that started in it is not closed; the map does not know that, and need not.
- **Tests.** The test room's key is `test`. `two-rooms.spec.js` adds its own room and must keep passing beside the real one. `inventory-slots.spec.js:38` expects "Can be shown in the Heart until that room opens." for room 4's slot and changes in Task 4. The first room with `swaps` needs a controller test. An effect in a floor spot with a scale other than 1 was never seen on a page.
- **Docs.** `EXTENDING-THE-CODEBASE.md` has "Adding a room"; follow it and correct it where it is wrong.
- **Uploads** run from the main checkout with the default Docker project; another `-p` name has no Supabase login.
- **Baseline on `main` at `32a9b6e`:** Jest 4901 passed, 1 skipped; `validate-data` 0 errors; browser suite 923 passed, 171 skipped, 0 failed.

## Global Constraints

All of plan 2's constraints hold here, word for word: art never in the repository; uploads only after the maintainer's yes; Docker; one Playwright container at a time with the lock folder; `type="button"` and no `id` on controls; `escapeHtml`; 44 px; 390 × 650 and 320 × 568; reduced motion; both browser projects; no commit to `main`, no `Co-Authored-By`; do not edit the plan; an independent reviewer per task and for the branch. In addition:

- **ADR-003.** Its pipeline collects effects from catalog entries that are *active*, and a finished project is not one; its multipliers would also change the amounts. The new rewards are therefore paid once, directly, as the wing reward is. No effect is added anywhere, so nothing is paid twice.
- XP is derived: `monsterXp × GAME_CONFIG.rewards.encounter.monster.xp`. The number 60 is not written in code or data.
- The Finished sheet's preview must equal what is paid. The parity test in `tests/characterSheet.test.js` ("Finished preview equals completion") gets a case per reward.
- The save stays at version 26.
- `libraryMap.json` and the looks on the map (`mapLooks.js`) do not change.

## Review Focus

1. **A player whose Shadow Quarter was completed with three projects.** Expected: still shown as restored, not paid again, the two new steps on offer. Finishing them pays 60 XP and $30 and no wing reward. *Tasks 2, 3*
2. **A dungeon quest is deleted while its room's project is in the tracker, or while the player stands in the room.** Expected: the room stays open, the project can be finished. *Tasks 1, 4*
3. **The same project finished twice** (two tabs, or a quest copied by sync). Expected: XP and dollars are paid once. *Task 2*
4. **`#cursed-tome` opened with the room locked,** from a bookmark or in a new save. Expected: a clear message and a way to the map, and no picture downloaded. *Task 4*
5. **All eight mixes, in every order of playing them.** Expected: no staff both on the floor and in the statue's hand, no flame above a fallen candle, no cobweb in the air. *Tasks A3, 5*

## Order, and running workers in parallel

| Wave | Tasks | Why |
|---|---|---|
| Art, first | **A1 → A2 → A3** | One art worker. Each step needs the maintainer's or a checker's yes. Runs beside waves 1 and 2 |
| 1 | **1** | The gate and the two projects; everything else reads them |
| 2 | **2** and **3** together | 2 owns rewards, 3 the map's list. No shared files |
| 3 | **4**, after 1 and A3's data | The room. It can start with boxes from the concept picture |
| 4 | **5**, after all | Real pictures, upload, whole suite |

Nothing of this plan reaches `main` before Task 5: the projects must not be live without their room. Baseline numbers as in plan 2: the coordinator records them before wave 1.

## Files

| File | Responsibility | Task |
|---|---|---|
| `assets/js/restoration/projectGate.js` (new) | The one place that says whether a project may start and a room may be entered | 1 |
| `assets/data/restorationProjects.json`, `scripts/validate-data.js` | Two projects, `opens`, the vault's prompt | 1 |
| `assets/data/dungeonRooms.json`, `assets/js/utils/encounterPrompts.js` (new), `wingProgress.js`, `services/DungeonDeckService.js`, `services/DungeonRewardService.js`, `table-renderer.js` | The Banshee's prompt in room 4, and old quests that still count | 1 |
| `wingProgress.js`, `startProject.js`, `RestorationQuestHandler.js`, `QuestController.js`, `RestorationController.js` | Ask the gate (`questDeckViewModel.js` did too, until Task 3b) | 1 |
| `assets/js/restoration/restorationRewards.js` (new), `gameConfig.js`, `QuestController.js`, `RestorationController.js`, `finishPreview.js`, `rewardText.js`, `core-mechanics.md` | What is paid | 2 |
| `libraryMapViewModel.js`, `LibraryPanel.js`, `libraryRenderer.js`, `library.css` | Steps and the way in | 3 |
| `OtherQuestDeckController.js`, `tabs/quests.html`, `questDeckViewModel.js`, `cardRenderer.js`, `questCardImage.js`, `deckActions.js`, `returnFocus.js`, `card-draw.css`, `LibraryPanel.js` | One card in the quest deck that leads to the map; the locked wing's sentence | 3b |
| `assets/data/cursedTomeRoom.json` (new), `displayPieces.json`, `decorConfig.js`, `rooms.js`, `generate-data.js`, `character-sheet/data.js`, `tabs/cursed-tome.html` (new), `character-sheet.md`, `character-sheet.js`, `.gitignore` | The room | 4 |
| `scripts/heart-art/export_cursed_tome.py` (new), `prompts.py`, `README.md` | Art scripts | A1 to A3 |
| `EXTENDING-THE-CODEBASE.md`, `AGENTS.md` | Docs | 5 |

## How it behaves

### When a project may start

| `opens` | It may start when |
|---|---|
| `"room-unlocked"` | The room is unlocked by the map's rule, `isUnlocked` in `mapLooks.js`: one of its quests is in the tracker or finished. Also when another step of the room is in progress or finished |
| `"room-encounters"` | Every encounter of the room is completed (`checkRoomCompletionStatus`: `completedEncounters.size === totalEncounters`), or the whole wing is cleared |
| absent | Today's rule: the wing is `alwaysAccessible` or all its rooms are cleared |

"Every encounter" also fits the Mimic's Lair later, which has one. The second encounter can always be drawn: `getAvailableRooms` keeps a room in the deck until all its encounters are done. An old Banshee quest saved without a room number counts for rooms 4 and 7, as on the map today ("The prompts" above).

**A wing in the lists.** The quest form offers a wing when at least one of its unfinished projects may start, and lists only those. The quest deck shows no wings (Task 3b). On the map, a locked wing stays locked and lists the steps that are already open; below them it says "Complete all dungeon rooms in this wing to unlock the wing's other restoration projects." A wing with none shows no project, as decided for the map on 2026-12-28.

**A room's details on the map** gain its steps, once the room is unlocked, and an "Enter the room" link like the Heart's. A step that may not start yet shows "Complete both of this room's encounters first." without a button. A locked room shows neither.

**Back** from the room is "Back to the map", to `#restoration`, which still has the room picked: the section keeps its place in memory.

### What is paid

| Finished | Paid by the project | And the quest base |
|---|---|---|
| Declutter | 60 XP | $15 |
| Repair | $30 | $15 |
| Seal the Cursed Vault | the familiar slot | $15 |
| The last of the Shadow Quarter's **five** projects | 500 XP and $100, once | |
| The last of any other wing | 75 XP and $25, as today | |

The library's total goes from 20 projects to 22, so a player's percentage drops a little. A wing in `completedWings` counts as restored whatever its count: "Restored. 2 new projects are available."

### The eight mixes

Files are `dark-<layer>.webp`. Bottom to top:

| Layer | `shows` | Content |
|---|---|---|
| `ruined` | always | The whole room, broken but swept, with the leaking curse |
| `shell` | Declutter | Mended walls and floor |
| `window`, `cabinet`, `bookcase`, `statue`, `chair` | Repair | One piece each, candles unlit; `chair` includes tea table and rug |
| `vault` | Vault | Alcove, case, gates, chains, lit candles |
| `full` | all three | The finished picture, so no seam is left |
| `window-stained` | Repair, and that `choice` | The bought glass, inside the same frame, asked for only when used |
| *over the wall color:* `statue-angel` | Repair, and that `choice` | The bought statue, cut tight and covering the warden's whole outline, so the wall's mask needs no version for it |
| `clutter` | not Declutter | Rubble, cobwebs, fallen books, loose pages |
| `glow` | Vault | Flames and light of the wall candles |
| `glow-furniture` | Vault and Repair | Flames and light on cabinet, bookcase, statue and floor stack |

A vault sealed before this ships is in the completed projects but not in `shownRepairs`, so the first visit plays it: the camera goes to the case, and it mends. Nothing else changes.

### Spots, cameras and fixed things

In 2048 px room units, from `display2/REPORT.md`.

| Spot | Name | Foot or center | Free space |
|---|---|---|---|
| `floor-1` | Beside the chair | (1264, 1518) | 208 × 211 |
| `floor-2` | Behind the tea table | (684, 1454) | 170 × 237 |
| `floor-3` | Before the bookcase | (1505, 1579) | 223 × 253 |
| `floor-4` | Before the rug | (822, 1815) | 223 × 229 |
| `wall-1` | Above the door | (366, 717) | 201 × 297 |

- **Cameras** (640 units): `room` [320, 320, 1]; `reading` [320, 400, 1.7], which holds all four floor spots and most of the tome's case, while `wall-1` is seen only in the whole room; `chamber` [320, 420, 1.3] for Declutter and Repair; `vault` [320, 260, 2.2]. Mine, to be corrected by eye.
- **Reader:** the Heart's reader and tones, exported again 12% larger as a first try, seated in the chair at about (1024, 1430). Art chooses the size.

| Atmosphere | Here | Before the furniture is repaired |
|---|---|---|
| The Cozy Hearth | Iron brazier at the front right, foot about (1430, 1800) | the same |
| The Soundscape Spire | Gramophone on a bracket shelf above the bookcase, about (1735, 640) | the same |
| The Candlight Study | Candle on the tea table | On the floor beside the chair |
| The Herbalist's Nook | Cup on the tea table | On the floor beside the chair |
| The Soaking in Nature | Ivy along the top of the walls, under what hangs there | the same |
| The Wanderer's Path, The Excavation | In a floor spot | the same |
| Head in the Clouds | Not shown (`without`) | |

The two in a floor spot are there *only if the player puts them there* (since 2027-01-01, also when the atmosphere is selected). The sprint screen's list of atmospheres does not change.

### Decorating

| Group | Choices | Price | Opens |
|---|---|---|---|
| `tome-walls`, "Stone" | Painted stone (free), `tome-walls-light-grey` `#867d74`, `-dark-grey` `#4a4a4a`, `-red` `#7a3730`, `-wine` `#4d3131` | 60 each | always |
| `tome-statue`, "Statue" | The hooded warden (free), `tome-statue-angel`, "The weeping angel" | 80 | Repair |
| `tome-window`, "Window" | Leaded glass (free), `tome-window-stained`, "Stained glass" | 80 | Repair |

`stone: { dodge, multiply }` for each color comes from the export: with `g = color / lit stone` per channel, `dodge = 1 - 1 / max(g, 1)` and `multiply = min(g, 1)`, where *lit stone* is the 75th percentile of the final wall's brightness (`round3/work/tint6.py`). Everything bought is paid through `buyDecoration`, as in the Heart.

### Palette

Panel `#211f20`, border `#4a4a4a`, text `#d8d2c8`, bright `#efe7da`, muted `#aaa29a`, accent `#c98a7c`, back `#10151d`. The wing's `#8B0000` is used for edges and button faces only: as text on dark it is too weak. Every text color needs 4.5 : 1 on its background, checked in Task 4.

## The art

**Concept pictures are not final.** They are in `C:/Users/tierr/AppData/Roaming/orca/chat-scratch/25fc43c97345a3833be10169f4f3056c/cursed-tome-concepts/`. What they lack:

| Concept | Lacks |
|---|---|
| `round3/b2-restored.png` | Still has the bird stand; some shelf candles float; the staff disappears against the dark pillar; a cup and candle are painted on the table |
| `display1/room-b-empty-spot.png` | The same picture without the stand, patched in code |
| `round3/b6-ruined.png` | Two generated pictures joined; a broken stand; one smeared skull; the arch hardly broken; everything in one picture, not in steps |
| `round3/work/*mask*` | Test masks with gray edges, for two whole pictures only |

**Order of work** (the rule in `scripts/heart-art/README.md`: one finished picture first, then edits of it, props drawn into a close-up):

| Step | Pictures | New pictures |
|---|---|---|
| 1. The finished room: no stand, empty table, seated candles, a staff that can be seen | `source/cursed-tome/restored.png` | 3 |
| 2. The same room ruined and **swept** | `ruined.png` | 5 |
| 3. Clutter drawn over the swept ruin, then cut out as its difference | `cluttered.png` | 3 |
| 4. Statue "weeping angel" and stained glass, into close-ups of the finished room | | 4 |
| 5. Brazier; gramophone on a shelf; candle and cup from the Heart's | | 4 |
| 6. Reader in the chair | | 2 |
| 7. Two quest cards, in the style of the wing's existing ones | `card-face-restoration-<project id>.png` | 3 |
| **Together** | | **24, about $1.20 at $0.05 each. Stop and ask at 36 ($1.80)**, this plan's share of the agreed budget |

The statue is described in words only; the maintainer's reference picture is never opened or given to the generator. The bought statue is the weeping angel (changed 2026-12-30: the maintainer found the first design, a raven keeper, too similar to the warden): a winged stone angel with its hands over its face, the common graveyard figure, drawn from words only and from no other artist's or series' picture. Its outline must cover the warden's, staff included. Always state a skin tone for the reader.

**Upload folder `assets/images/cursed-tome/v1/`:**

| Files | Count | Size and budget |
|---|---|---|
| `dark-ruined`, `dark-full` | 2 | 2048 × 2048, 600 KB each |
| The other 12 layers above | 12 | cropped to their box; 700 KB together |
| Masks `stone-walls`, and `stone-<piece>` with `stone-<piece>-ruined` for shell, cabinet and statue (window, bookcase and vault do not change the wall's outline) | 7 | alpha only, 200 KB together |
| `reader`, `reader-shadow`, six `skin-<tone>` | 8 | 120 KB together |
| `brazier`, `gramophone`, `candle`, `tea`, `nature` (the ivy), each with `-shadow` | 10 | 160 KB together |
| **Together** | **39** | **at most 2.4 MB**; the first visit loads no more than 2.0 MB |

Also `pieces/v1/the-excavation` with its shadow (2 files, cut again from the Heart's, 31 KB), and the two cards in `other-quests/`: PNG, 848 × 1264 like the vault's card (1.35 MB), at most 1.4 MB each. The wing's and the project's name are drawn on a card, so a later change of name needs a new card.

---

### Task A1: The finished room

**Files:** `scripts/heart-art/prompts.py`. Picture: `source/cursed-tome/restored.png` in the main checkout's art folder.

- [ ] Step 1 of the table. Keep camera, outline and size of the Heart: the room's hexagon lies within 2 px of `hall-fireplace-clean.png`'s.
- [ ] Try one Heart piece on every spot and the reader in the chair, at 1:1 and 390 px.

**Accept when,** by eye: the spots are free; every candle stands on something; the staff reads against the wall at 390 px; no beaker or flask; it looks like a room to read in. **The maintainer says yes before A2 starts:** every other picture is an edit of this one.

### Task A2: The ruin, the clutter and the choices

**Files:** `prompts.py`. Pictures of steps 2 to 7.

- [ ] Name what broken looks like in every prompt, piece by piece: shards in the case, bent gates, cabinet door hanging, torn seat, staff snapped, pane missing. "Ruined" alone gives dirt.
- [ ] Ruined and restored line up: shift 0 to 1 px, measured on door, pillars and arch as in round 3.
- [ ] If the ruin comes in two halves again, the seam runs through the dark pillar.
- [ ] Contact sheet: finished, swept ruin, cluttered ruin; both statues, both windows; the five fixed things in both states.

**Accept when:** each of the three steps makes a difference you can see at 390 px; the maintainer says yes to the sheet, and to the two bought choices in particular.

### Task A3: Layers and masks

**Files:** Create `scripts/heart-art/export_cursed_tome.py` (with a `__main__` guard); `README.md`.

**Interfaces — Produces:** the files above in `cursed-tome/export/`, and printed JSON for Task 4: boxes, masks, outlines, pins, glows, embers, music notes, and `stone` values.

- [ ] Cut each piece with a soft edge, as `export_hall.py` does. Shadows belong to the piece that throws them.
- [ ] Masks follow skulls, candles and cobwebs without a gray rim. The glow layers lie above the color, so candlelight stays warm on red stone.
- [ ] Contact sheet of **all eight mixes**, each with painted stone, light grey and wine: 24 pictures. And a flicker check of `full` against the three steps together.
- [ ] Commit: `feat(art): the Cursed Tome in layers`.

**Accept when:** no doubled, floating or missing thing in any mix; light and dark grey are clearly different; budgets hold. A second person checks all 24 pictures.

**The reviewer should try:** Vault alone and Repair alone at 200%, where edges meet the ruin.

---

### Task 1: One gate for projects

**Files:** Create `projectGate.js`, `encounterPrompts.js`, `tests/projectGate.test.js`, `tests/encounterPrompts.test.js`. Modify the data and callers in the table above. Tests also: `dungeonDeckService`, `DungeonRewardService`, `tableRenderer`, `restoration`.

**Interfaces — Produces:**

```js
/** @typedef {{ completedQuests: Object[], activeQuests: Object[], completedProjects: string[] }} GateSave */
export function gateSaveOf(stateAdapter)                 // → GateSave
export function isProjectOpen(projectId, save)           // → boolean; false for an unknown project
export function closedText(projectId, save)              // → string, or null when open
export function openProjectIds(wingId, save)             // unfinished ones that may start
export function isRoomOpen(roomKey, save)                // the Heart: always

// utils/encounterPrompts.js
/** True for the defeat, befriend or former defeat text of an entry of `room.encounters`. */
export function encounterHasPrompt(encounter, prompt)    // → boolean
```

`startRestorationProject` gains the reason `'closed'` with `text`. `getAvailableProjects(completedProjects)` in `wingProgress.js` keeps its signature and asks the gate.

**The prompts first, with their own commit:**

- [ ] Failing tests, with the old text written out: `an old Banshee quest without a room number still counts for room 4 and for room 7`, in each of the four files, and for active quests too in `DungeonDeckService`; `one with roomNumber "7" never counts for room 4`; `one with roomNumber "4" and the old text still counts`; `a wing cleared by such a quest stays cleared`; `a Banshee drawn in room 4 has the new text, in room 7 the old one`; `formerDefeat never reaches a drawn quest or the page`.
- [ ] Change the texts in the table "The prompts" and add `formerDefeat`. The five loops over `room.encounters` in the four files use `encounterHasPrompt`; nothing else in them changes.
- [ ] `validate-data`: for each encounter, `encounters[name]` holds the texts of `encountersDetailed` with "name: " in front (true for all rooms today), and `formerDefeat`, if there, is a string that differs from `defeat`.
- [ ] Two comments say that both rooms share a prompt (`table-renderer.js`, `tableRenderer.test.js:560`): correct them. That test itself stays.
- [ ] Commit: `feat(prompts): new prompts for the vault and the Banshee`.

**Then the gate:**

- [ ] Add the two projects and `opens`. `validate-data`: `opens` is one of the two words, needs a `room`, and that room lies in the project's wing; `room-encounters` needs a room with encounters.
- [ ] Failing tests: each row of "When a project may start"; `one encounter is not enough; both are, without the room's challenge`; `the wing is cleared with one encounter here: the vault is open`; `a step in progress keeps the room open after its dungeon quest is deleted`; `the vault finished long ago opens the other two`; `the other wings' projects follow their wing as before` (all of them, compared with `isWingReadyForRestoration`).
- [ ] Failing tests for every caller: the quest form (`populateRestorationWings`, `handleRestorationWingChange`), `RestorationQuestHandler.validate`, `startRestorationProject`, and the quest deck's `createRestorationDeckViewModel` (removed in Task 3b). **One table test runs six saves through all of them and expects the same answer everywhere.**
- [ ] The handler's message for a closed project is the gate's text, not "This wing is locked".
- [ ] No caller outside `projectGate.js` uses `isWingReadyForRestoration` to decide about a project (search for it).
- [ ] Commit: `feat(restoration): a room's steps open with the room`.

**Accept when:** the table test passes, and with the two new projects removed from the data every older test passes unchanged. The new texts equal the tables above, character by character.

**The reviewer should try:** deleting `formerDefeat` (tests must fail); old quests without `roomNumber`; a stale form left open while the gate closes.

### Task 2: What is paid

**Files:** see the table. Tests: new `restorationRewards.test.js`; `restoration.test.js` (its wing amounts), `controllers.test.js:2046`, `finishPreview.test.js`, `characterSheet.test.js`.

**Interfaces — Produces:**

```js
export function projectPayout(reward)   // → { xp, dollars }, zeros for a slot
export function wingPayout(wingId)      // → { xp, dollars }
```

`GAME_CONFIG.restoration` keeps `wingCompletionRewards` and gains `wingCompletionRewardsByWing: { '5': { dollars: 100, xp: 500 } }`.

- [ ] Failing tests: `Declutter pays twice the monster's XP` (changing the config changes it); `Repair pays $30`; `both on top of the quest base`; `the same project finished a second time pays nothing more` — read `isRestorationProjectCompleted` **before** marking it; `the fifth project pays 500 and 100, the third does not`; `a wing already completed is not paid again`; `another wing still pays 75 and 25`; `preview equals completion` for each of these, also for two of them finished by one book.
- [ ] `handleRestorationProjectCompletion` pays through `updateCurrency`, as the wing reward is. `RestorationController`'s second path uses the same two functions, though nothing may call it.
- [ ] Texts: `getRewardText` says "60 XP" and "$30"; the message after finishing says "Restoration Project Complete! +60 XP". `core-mechanics.md`: "Completing a library wing (+$25, or +$100 for the Shadow Quarter)", and XP and dollars for restoring rooms.
- [ ] Commit: `feat(restoration): projects that pay, and a bigger wing reward`.

**Accept when:** the parity test holds, and `git grep -n wingCompletionRewards assets/js` finds only the config and `restorationRewards.js`.

**The reviewer should try:** a level-up caused by the 500 XP; finishing one step, reloading, then finishing the next.

### Task 3: The way in, and the steps on the map

**Files:** `libraryMapViewModel.js`, `LibraryPanel.js`, `libraryRenderer.js`, `library.css`. Tests: `libraryMapViewModel`, `restorationSection`, `e2e/library-map.spec.js`, `e2e/restoration.spec.js`.

**Interfaces — Consumes:** the gate; `getRoom`, `projectsOfRoom` from `rooms.js`. **Produces:** `Room` gains `steps: Project[]|null` and `enter: { section, name }|null`; `Project` gains the state `'closed'` and `closedText`; `Wing.projects` holds open ones while the wing is locked; `createLibraryMapViewModel` takes `completedWings`.

- [ ] Failing tests: each sentence of "A wing in the lists" and "A room's details"; `a wing in completedWings stays restored with two projects open`; `enter is null for a locked room and for one that is not built`; `the wing's list and the room's details show the same state for a step`.
- [ ] The link is `<a data-nav-section="cursed-tome" href="#cursed-tome">`, built from `enter.section`. The Heart's link uses the same code. Project cards of a room with a picture get it too, once it is unlocked.
- [ ] `libraryRenderer.startProject` asks the gate through `startRestorationProject` and redraws on `'closed'`.
- [ ] In the browser: press the room, enter, Back button, and browser Back: the same room is picked and focus is not lost; a press on the room in the picture still only picks it; a double tap on "Enter the room" presses nothing inside; the panel's height keeps the map still.
- [ ] Commit: `feat(map): enter the Cursed Tome and see its steps`.

**Accept when:** the specs pass on both projects, and the other wings look the same as before.

**The reviewer should try:** a cloud save arriving that locks the room while its details are open.

### Task 3b: Restoration leaves the quest deck (added 2026-12-30)

**Decided by the maintainer, 2026-12-30:** "Let's remove the restoration from the quest deck and just have a card that takes you to the restoration window." The deck knew only two looks for a wing, available and locked, so after Task 1 a fully restored wing looked locked. The map and its lists say the same things better.

**Files:** `OtherQuestDeckController.js`, `tabs/quests.html`, `LibraryPanel.js`, and those the removal touches. Tests: `otherQuestDeckController`, `questDeckViewModel`, `projectGate`, `libraryRoomSteps`, `e2e/restoration.spec.js`.

- [x] **One card.** It is a plain link to `#restoration`, which `tabs.js` follows like every other, with the words "Open Library Restoration ›" on its picture. Browser Back to the deck gives the card focus again, also after a project was started on the way.
- [x] **Removed:** the wing card backs, the drawn project faces and adding them with "Add selected"; `createRestorationDeckViewModel`, `renderRestorationWingCardback`, `renderRestorationProjectCard`, `getRestorationWingCardbackImage`, their styles and tests; the deck's listeners to the save. `getRestorationProjectCardFaceImage` stays: the tracker and the archive show a project's card face, so the two cards of Task A2 are still needed. The files `card-back-wing-*.png` online are no longer used.
- [x] **The sentence of a locked wing.** With open steps it stands below them: "Complete all dungeon rooms in this wing to unlock the wing's other restoration projects." Without one, "Complete all dungeon rooms in this wing to unlock restoration projects." stays below the heading. `closedText` in `projectGate.js` keeps its own sentence.
- [x] **A project started in the Library is written as the deck wrote it:** the month and year chosen in the Monthly Tracker, the month by name, and the day it was added. One function does it for the lists and the rooms (`createRestorationQuest`).
- [x] No change to the save's schema. Quests that came from the deck stay as they are.

### Task 4: The room

**Files:** see the table. Tests: `roomData.test.js`, `decorRules.test.js`, new `e2e/cursed-tome.spec.js`; `serveArt` also serves `cursed-tome/v1`.

**Interfaces — Consumes:** plan 2; the gate as `isRoomOpen` and `closedText`; A3's JSON.

- [ ] Write `cursedTomeRoom.json` from the tables above: `key: "4"`, `section: "cursed-tome"`, `themes: ["dark"]`. Add the three groups to `decorConfig.js`. Register it. `tabs/cursed-tome.html` is one include of `room.html`.
- [ ] The candle and the cup are two objects each, one with `shows: { all: ["repair-cursed-tome"] }` and one with `none`.
- [ ] Unit tests: `the eight mixes show exactly the layers in the plan's table`; `a bought statue shows only after Repair`; `the four colors give four different pairs of layers`; `the vault's familiar has left the Heart's list and is in this one`; contrast of each palette pair.
- [ ] In the browser: `a save with only the vault sealed plays the vault once, and a reload shows it still`; `the steps in two different orders`; `a locked room shows the message and requests no picture`; `it opens when a dungeon quest of the room is added`; `a sprint runs, ends and pays the same points here`; `buy a color, a statue and a window, reload`; `no theme button, and the Heart keeps its light theme`; `equipped cat placed here is still where it was in the Heart`; the room with every picture failing; 390 × 650 and 320 × 568.
- [ ] Commit: `feat(rooms): the Cursed Tome`.

**Accept when:** no file of the shared room code changed. `git diff --stat` shows it.

**The reviewer should try:** walking between both rooms during a sprint and during playback; a device with plan 2's code changing the Heart while this one has a wine wall (the wine must survive).

### Task 5: Real pictures, by eye, online

- [ ] Copy the accepted art into the checkout's git-ignored folders; compare boxes and sizes with the data.
- [ ] By eye on the real page: eight mixes; five stones; both statues and windows; every spot full and empty; the five fixed things in both states; all six skin tones; whole room and reading view; 1280 × 800, 390 × 844, 390 × 650, 320 × 568. Also the first visit on a slow connection.
- [ ] Show the maintainer the page, and the two projects' descriptions, which they may change now.
- [ ] **STOP. The coordinator asks the maintainer: may these files go online?** `cursed-tome/v1` (39 files, at most 2.4 MB), 2 more in `pieces/v1`, 2 cards in `other-quests`. After a yes, upload each once with plan 2's command (the cards as `.png`) and check with GET, the masks also for `Access-Control-Allow-Origin`.
- [ ] Whole Jest suite, `validate-data`, whole e2e suite against the baseline. `tests/e2e/today.spec.js:232` expects "1 of 20 projects": now 22.
- [ ] Docs: "Adding a room" in `EXTENDING-THE-CODEBASE.md`, corrected by what this room taught; the new data file in `AGENTS.md`.
- [ ] **Independent review of the whole branch,** both plans together, with the ten Review Focus points of the two plans.
- [ ] Commit: `docs: the Cursed Tome`.

**Accept when:** the maintainer has seen the page, every file answers online before the merge, and `git status` shows no picture.

---

## Follow-ups (add to issue #234)

A sound per room. A light theme. Ruined versions of bought statues. Cutting the first download with smaller pictures for phones.

## Known limits

- Dark theme only.
- `wall-1` is outside the reading view.
- The green armchair is not shown here, although the atmosphere still counts.
- A thing in the vault's slot leaves the Heart on the day this ships. It is the maintainer's rule (a slotted thing stays in its room), and it may surprise: the pull request's text should say it.
- A save that finished all three old projects but never got its wing recorded now needs all five, and is then paid the new amount.
- A Banshee quest already in the tracker or the archive shows the prompt it was drawn with.
- A player who had only one encounter and an uncleared wing still cannot start the vault, as today.

## What the other four Shadow Quarter rooms reuse

- **As they are:** the gate and its two words, the rewards, the wing's amount, palette, reader, tea table things, brazier, the four stones, the pieces, the layer table with its three steps, the export script's cutting and masks, the "Enter" link and room steps on the map.
- **Each brings:** one data file, one include, two projects (the Hall of Whispers and the Shroud's Heart have their slot project; the Neglected Archives and the Mimic's Lair need three), its art in its own folder, its spots and its own statue or window.
- Each new pair of projects raises the wing's bar again. A wing already completed stays completed.
- The Neglected Archives' found familiar needs a fourth kind of reward, an item. It is not designed.
