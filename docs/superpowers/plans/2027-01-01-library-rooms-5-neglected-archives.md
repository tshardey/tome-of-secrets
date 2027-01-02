# Rooms of the Library, Plan 5: The Neglected Archives — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Room 7 of the Shadow Quarter, the Neglected Archives, can be entered from the map, restored in three visible steps, read in and decorated, with six things to choose: stone, wood, bookcases, desk, chair and rug.

**Architecture:** The room is one data file, its pictures and six groups in `decorConfig.js`. The shared room code already does everything it needs, so **no shared runtime file changes**. Wood and rug are colored by the blend that colors stone; the second bookcase style lies under that color with a small mask of its own, so every wood fits every style.

**Tech Stack:** Jekyll, vanilla ES modules, stacked pictures with CSS masks and blending, Jest + jsdom, Playwright, Python (numpy, pillow, opencv) for art, Supabase Storage.

**Spec:** `docs/superpowers/specs/2026-12-29-library-rooms-design.md`, section 3, and plan 4, `2026-12-31-library-rooms-4-hall-of-whispers.md`. Plan 4 is stale in places (it says nine spots, and the first pin and cameras); `assets/data/hallOfWhispersRoom.json` is right. **Where this plan differs from either, this plan wins.**

**What it builds on:**

- **On `main` since `4117afd`** (PR 262): the shared suites `tests/builtRooms.test.js` and `tests/e2e/built-rooms.spec.js`, with `tests/fixtures/roomFacts.js`, `tests/helpers/unbuiltRooms.js` and `tests/e2e/helpers/roomPage.js`, and the checklist "Adding a room" in `EXTENDING-THE-CODEBASE.md`. Follow that checklist.
- **Still to come: `tshardey/fix-spire`** (approved at `1616301`, not merged on 2027-01-01). This room needs one thing of it, `"display": true` on the spot `bay`. Its rule that selecting an atmosphere places its thing does nothing here today, since every atmosphere with a thing has a fixed place. Art and Task 1 need not wait for it; Task 3 does.

**Not in this plan:** the other rooms (11 and 12); sound; loading layers on demand (see "Load weight"); lantern styles, which were an idea only; a light theme; what the Heart and the Cursed Tome are known to fail (`KNOWN` in `builtRooms.test.js`); a shelf or frame for wall pieces on the long back wall.

## Decided by the maintainer (2027-01-01)

- The keeper's archive, direction C, in the wide shape, 2720 x 1530: "I'm leaning towards sticking with the round 1 C for shape", with "more built-in style for the bookshelves and possibly a scroll shelf on the wall that doesn't have the door".
- Of round 3: "I like variant 2 with the rolling ladder, I would also love to be able to customize the color of the bookshelves and maybe offer a different style for it or the desk and chair".
- So: a built-in of dark carved wood along the long wall, from cupboards with a ledge up to the cornice; a rolling ladder on a brass rail; a rack of scroll pigeonholes on the right end wall; the door in the left one; a desk with a green lamp, and a red chair beside it with the whole reader visible; a green rug; a wide middle bay as the display place.
- Paid choices: "Yes to all groups, but the desk and chair should be separate". Stone is the cheaper choice.
- The three steps, with the names and prompts below word for word. Cleanse opens after the room's encounters: "yes I think that's fine. It wasn't too weird with the other rooms."
- Flaws of the concept to mend in the final art: the rack joined to the built-in at the top; the long row of cupboards broken up; the ruin more ruined; a light behind the display bay; the ladder not covering a whole bay.

### The planner's questions, answered (2027-01-01)

| | Decision |
|---|---|
| M1 | Replaced by R8 |
| M2 | "have slid out of the rack" and "sag under their books", as in "The projects" |
| M3 | The rack joins the built-in by a full-height corner post that both share. The cornice turns the corner and ends in a carved bracket on the rack, which keeps its height |
| M4 | The second bookcase style: plain wood, glass doors with thin bars before the books, same outline and shelves; **with the same hearth and niches** (R1, R2) |
| M5 | The Soaking in Nature: ferns in pots on the ledge, ivy from both ends of the cornice, no flowers |
| M6 | Stone 40, wood 60, bookcases 80, desk 60, chair 60 |
| M7 | Up to 1950 KB in the worst case. Loading on demand stays in issue #234 |
| M8 | Selecting an atmosphere also places its thing in the first free floor spot. Built in `fix-spire`. In this room R3 takes its place |

### After the art review (2027-01-01, later the same day)

These win over anything above and over the concept.

| | Decision |
|---|---|
| R1 | **A fireplace in the middle of the built-in** (the art worker's variant F2): "Fireplace built in". The display place stands on its mantel; the rack keeps the whole right end wall. The fire is The Cozy Hearth's, and **there is no brazier here**. In the ruin the hearth is cold and choked; Repair mends it with the built-in |
| R2 | **The niches:** "one side apothecary drawers and one side scrolls and ledgers". No storage boxes: "they look very modern" |
| R3 | **Three atmospheres have fixed places in this room,** as the room's own objects: the gramophone on the desk's left end, without its table ("The proposed place for the gramophone is approved"), and before Repair on the floor before that end; the suitcase on the floor beside the desk; the cleaning tools near the chair. "I also am starting to think that we should have the gramophone render in specific places instead of letting it pop around the room." Heart and Hall do not change: "Let's leave it for now, if many more rooms have the ability to slot it somewhere cleanly then we'll consider making a permanent home for it in each room." |
| R4 | **The rug is a paid color:** green as drawn, deep red `#571d21`, midnight blue `#212d4b`, charcoal `#3b3a3e`. "Yes to the rug colors". **Its price is not confirmed yet** (Q1) |
| R5 | **Chair and reader are 1.2 times as large,** the desk as before: "the reader size looks good at the new scale" |
| R6 | Mahogany `#57211f`, pale oak `#8f6c45`, green as before. The display bay's light is turned down |
| R7 | `wall-3` at (2366, 348), `wall-4` at (2530, 441), both at scale 0.57; `floor-3` at (668, 1040), `floor-4` at (2024, 1060) |
| R8 | **34 pictures in total, $1.70; stop and ask at 37 ($1.85).** Six are used |
| R9 | Two behaviors of `fix-spire` stay: a spot emptied while its atmosphere is selected is filled again on the next visit ("It comes back on your next visit while its atmosphere is selected."), and the hint reads "No free floor spot here. Make room on Decorate." No player can meet either in this room today |

### Still the maintainer's to confirm

Work goes on with the recommendation.

| | Question | Recommendation | Needed before |
|---|---|---|---|
| Q1 | The price of a rug color | 40 each, like the stone and like the Heart's rugs | Task 2 |
| Q2 | Does The Cozy Hearth burn before Repair, in the choked hearth? | Yes: the same fire, on its own logs, in front of soot and stones. The Heart's and the other rooms' fires also burn in the ruin, and a selected atmosphere that shows nothing looks broken. The other answer is one `shows` rule in the data | A4 |

## My calls (the planner's)

1. **No shared code changes.** I read each place that could stop this room:
   - *Wood:* `blend: "stone"` brightens with a color-dodge and then multiplies, per channel. I tried it on the concept with a rough mask: mahogany, green and even pale oak keep their grain and ink. The names `stone` in the data and in an item stay; only the comment in `decorConfig.js` says that they serve dark wood as well.
   - *Style and color on one object:* a style's layer may lie in `stack`, under the colors, and a tint's `pieces` add a mask while a layer shows. The hall does this with the wall behind its bought mirrors.
   - *Desk and chair styles:* ordinary layers in `over`, like the hall's benches.
   - *Six groups on Decorate:* the panel loops over the groups and has no limit. Task 2 looks at it.
   - *Fixed things:* ordinary objects with a `buff`, like the Cursed Tome's gramophone. An atmosphere with one is never offered in the room's spots.
2. **Both bookcase styles have the same outline, shelves and finials, and every px of wood in the carved one is wood in the other.** A mask can only be added, never taken away. So the glass style needs one small mask, for its door frames, and both share the stone's masks. Hearth, basket, mantel, niches and drawers are the same px in both. This is a rule for the art, and A3 measures it.
3. **The lanterns belong to Cleanse, and lie above the colors** in a layer of their own, or a green case would have green lanterns. They hang on the same posts in the ruin.
4. **The rack belongs to Cleanse as a whole.** In the ruin it stands, dark, half empty and watched. Its wood needs one mask for before and one for after.
5. **The lamp belongs to the desk,** and the same lamp, px for px, stands on all three desks. One light fits all. So does one place for gramophone, cup and candle: every desk's top has the same height and depth.
6. **The chair keeps its place in the ruin, torn, with a sound seat,** so one reader fits before and after. Every bought chair keeps the seat's height and the inner edges of the arms. All of it at the larger size (R5).
7. **No wall spot on the long wall.** All ten wall pieces are drawn leaning, for a wall that runs away to the back. On the panel above the display bay, which faces the viewer, a painting looks crooked, and the panel is only 127 px high. The fourth wall spot goes above the rack instead. I tried all ten pieces on the concept: they look right there.
8. **The order of `spots` is the plain one again:** the six floor spots, the two ledge spots, the bay. I had put `floor-4` and `floor-6` first for the gramophone; with R3 no atmosphere looks for a spot here. The order now matters only for a later atmosphere without a fixed place, which would get `floor-1`. `bay` has `"display": true`, so nothing ever goes there by itself.
9. **The walnut desk and the red chair are layers of their own, in `over`, with the choice `original`.** As first planned they lay in `furniture`, and a bought desk hid the walnut one by bringing a strip of painted rug. With a rug that changes color such a strip would stay green. Now only the chosen desk and chair show, each cut out with its own soft shadow, above the colors. `furniture` keeps rug and door. The rules know `original` already; no room has used it, so Task 2 tests it.
10. **The rug's color opens with Repair, and the ruined rug keeps one look.** The whole, clean rug comes with Repair, as do desk and chair. So the rug needs one mask and none for the ruin.
11. **Mantel board, apothecary drawers and niche frames are wood and take its color; the hearth's stone, basket and slab keep theirs,** also under a stone color. A fireplace of another stone than the wall is usual, and it saves a mask.
12. **The projects, the data file and the registration are one task.** The shared tests refuse one without the others.

## The projects

All three have `"wingId": "5"`, `"room": "7"`. Texts live only in `restorationProjects.json`. The two new entries stand directly before `cleanse-darkened-halls`, since the map lists steps in file order.

| | Clean (new) | Repair (new) | Cleanse (exists) |
|---|---|---|---|
| Id | `declutter-neglected-archives` | `repair-neglected-archives` | `cleanse-darkened-halls` |
| Name | Dust the Neglected Archives | Shore Up the Sagging Shelves | Cleanse the Darkened Stacks |
| Description | "Dust cakes every scroll, and whole stacks have slid out of **the rack**. Clear the floor before the shadows settle in for good." | "The shelves sag under their **books**, and some have given way. Brace them before the rest come down." | unchanged |
| Reading prompt | "Read a book from either end of your shelf, or from the top or bottom of your TBR." | "Close your eyes, turn around, and pick a book from your shelf, or scroll blindly. Read the first unread book you land on." | unchanged |
| Cost | 20 | 30 | 35 |
| `reward` | `{ "type": "resources", "monsterXp": 2 }` | `{ "type": "resources", "dollars": 30 }` | unchanged (item slot) |
| `opens` | `room-unlocked` | `room-unlocked` | **new:** `room-encounters` |

**The words in bold** differ from the maintainer's first sentences and were accepted (M2). The first ones said "their alcoves" and "under their scrolls". Variant 2 has no alcoves: its scrolls lie in a rack, and its sagging shelves hold books. Cleanse's text fits the picture: lanterns hang between the shelves.

**The Repair prompt has 121 characters;** the longest project prompt today has 88. Task 1 looks at it on the project's row and on the quest card at 320 px.

**The blind pick needs no rule and no code.** "The first unread book" already leaves out nearly every book with a quest. If an unread book is on an active quest, the game says "This book is already linked to a quest." and the player picks again.

The library goes from 25 projects to 27, the Shadow Quarter from eight to ten. The last of the ten pays the wing's 500 XP and $100, once.

### What a save sees

`isProjectOpen` lets a `room-encounters` project start after the room's encounters **or** once the whole wing is ready. So nobody who can start Cleanse today loses it.

| Save | After this ships |
|---|---|
| Finished Cleanse | Slot and item stay; nothing is paid again. The room is open, even if its dungeon quest was deleted. The first visit plays Cleanse once: **the rack and all lanterns are whole and lit in a room still in ruins,** with torn chair, sagging shelves and litter |
| The same, with an item in that slot | The item can now be shown in the Archives, and **leaves the Heart,** also its spot there. The pick stays saved. An item that is equipped as well stays in the Heart |
| The same, on the map | **Room 7 goes from restored back to ruins** until the two new steps are done, and the hallway with it |
| The Shadow Quarter is recorded as completed | Not paid again. "Restored. 2 new projects are available." |
| Seven or fewer of the eight finished | Needs all ten, then is paid once |
| Cleanse is an active quest | The quest keeps its text, also the old "Cleanse the Darkened Halls", and finishing it works. The room is open meanwhile |
| Encounters done, wing not | Cleanse can be started now; before, it could not |
| A device with old code | Keeps what it does not know (project ids, room, spots, groups, purchases). If it finishes one of the two **new** quests it pays nothing for the project: known since the hall, issue #234 |

The pull request's text must say the two rows in bold, as the hall's did.

**No schema change; it stays 26.** `roomDecor.placed` is keyed by room and spot, `inUse` by group; purchases, projects and `shownRepairs` are lists of ids. Nothing has a new shape. Task 1 proves it with tests.

## Global Constraints

- **No picture in any commit.** Art sources lie only in the main checkout's git-ignored `.superpowers/heart-of-the-library/`; nothing there is overwritten. The image key is never printed or written; `.env` is never opened or printed. `archives-ref` and `cursed-tome-ref` are never opened.
- **No upload before the maintainer says yes to the list of files,** asked by the coordinator. A folder online is never changed; a correction is a new folder.
- After every edit of `assets/data/*.json`: `node scripts/generate-data.js`.
- Commands run in Docker (`docker compose -p <own name> run --rm dev …`). One Playwright run at a time: `mkdir C:/Users/tierr/orca/workspaces/tome-of-secrets/.playwright-lock` before, `rmdir` after. Both browser projects.
- Everything sits inside `<form id="character-sheet">`: `type="button"`, no `id` on controls. User text goes through `escapeHtml`.
- Touch targets of 44 px; breakpoint 768 px; check 390 x 650 and 320 x 568; nothing needs hover; reduced motion; the room works with every picture missing.
- No shared file asks which room it is in. ADR-003's pipeline does not apply: a finished project pays once, directly.
- The save stays at version 26.
- **The three built rooms stay as they are:** no file under `assets/js/components`, `controllers`, `services`, `viewModels`, `restoration` (but `rooms.js`) or `assets/css` changes, and no other room's data. `git diff --stat` shows it. If one must change, stop and tell the coordinator: that becomes its own task, with a pixel comparison of all three rooms (0 differing px) as in plan 4, Task 1.
- Never add a new room to `KNOWN` in `builtRooms.test.js`; correct the data.
- Feature branch `feature/neglected-archives`; the coordinator merges into it, the maintainer into `main`; no `Co-Authored-By`; do not edit this plan while building; an independent reviewer per task and for the branch.

## Review Focus

1. **A player who finished Cleanse long ago enters for the first time.** Expected: a lit rack and lit lanterns in a ruin, without floating lanterns or a hard edge of light; nothing paid again. *A4, Task 1*
2. **Pale oak.** It makes the wood more than twice as bright. Expected: no glaring rim at scrolls, ladder or brass, no dark ring around a lantern, no green or oak lantern or hearth. *A4*
3. **Every wood on both bookcase styles, also while the second style's picture is still loading or fails.** Expected: no walnut frames on a green case; if the picture fails, the carved case stays in the chosen color. *A4, Task 2*
4. **Reading before Repair, and in each bought chair.** Expected: the reader sits in the seat, feet on the rug, nothing of another chair looks out; a slow chair comes late but comes. *A3, Task 2, Task 3*
5. **Six groups at 320 x 568.** Expected: every item, its Buy button and the picture can be seen together; no name is cut off; the last group, the rug, can be found. *Task 2*
6. **Every atmosphere selected at once, in the ruin and after Repair, with each rug and desk.** Expected: each thing once, in its own place; no green fringe from the old rug; the fire's light does not lie over chair, desk or lamp. *A4, Task 3*

## Order, and running workers in parallel

| Wave | Tasks | Why |
|---|---|---|
| Art | A1 (done) **→ A2 → A3 → A4** | One art worker. Each waits for a yes |
| Code 1 | **1**, beside A2 | Uses the places below |
| Code 2 | **2**, after 1, beside A2 and A3 | Same data file as Task 1 |
| Code 3 | **3**, after 2, A4 and `fix-spire` | Real art; `display` |
| Last | **4** | Online, whole suites, docs, review |

**Nothing of this may reach `main` before its pictures are online.** The coordinator records fresh baseline numbers on `main` when the feature branch begins, and again once `fix-spire` is merged into it.

## Files

| File | Responsibility | Task |
|---|---|---|
| `assets/data/neglectedArchivesRoom.json` (new) | The room | 1, 2, 3 |
| `assets/data/restorationProjects.json` | The three steps | 1 |
| `scripts/generate-data.js`, `assets/js/character-sheet/data.js`, `assets/js/restoration/rooms.js`, `_includes/character-sheet/tabs/neglected-archives.html` (new), `character-sheet.md`, `.gitignore` | Registration | 1 |
| `assets/js/config/decorConfig.js` | Six groups | 2 |
| `tests/fixtures/roomFacts.js`, `tests/neglectedArchives.test.js` (new), `tests/neglectedArchivesProjects.test.js` (new), `tests/decorRules.test.js`, `tests/e2e/neglected-archives.spec.js` (new) | Tests | 1, 2, 3 |
| `scripts/heart-art/room_art.py`, `cut_neglected_archives.py`, `try_archives_hearth.py` (the art worker is renaming it `finish_neglected_archives.py`), `ruin_neglected_archives.py`, `try_neglected_archives.py`, `export_neglected_archives.py` (all new), `prompts.py`, `README.md` | Art scripts | A1 to A4 |
| `EXTENDING-THE-CODEBASE.md` | Docs | 2, 4 |

## How it behaves

### The eight mixes

Files are `dark-<layer>.webp`. Bottom to top:

| Layer | In | `shows` | Content |
|---|---|---|---|
| `ruined` | `stack` | always | The whole room, broken but swept; all lights out; the hearth cold and choked |
| `shell` | `stack` | Clean | Mended walls and floor |
| `case` | `stack` | Repair | The carved built-in with its books, niches, **hearth, mantel and basket with unlit logs**, ladder and brass rail, and the corner post; **not** the lanterns |
| `case-glass` | `stack` | Repair, and `choice` `archives-cases` / `archives-cases-glass` | The second style over the first, with the same books, niches, hearth, ladder and rail |
| `rack` | `stack` | Cleanse | The scroll rack, full and without eyes |
| `furniture` | `stack` | Repair | Rug and door, and as much clean floor as the broken desk and chair cover in `ruined` |
| `desk-walnut`, `desk-ebony`, `desk-oak` | `over` | Repair, and `choice` `archives-desk` / `original`, `-ebony`, `-oak` | One desk, with the lamp and its own shadow, **without rug** |
| `chair-red`, `chair-green`, `chair-blue` | `over` | Repair, and `choice` `archives-chair` / `original`, `-green`, `-blue` | One chair with its own shadow, **without rug** |
| `lanterns` | `over` | Cleanse | All six, whole, unlit |
| `clutter` | `over` | not Clean | Fallen books and scrolls, loose pages, dust, cobwebs, and ash and rubble on the floor before the hearth |
| `glow` | `over` | Cleanse | The six flames and their light, and a soft light from under the top of the display bay. **Not the fire** |
| `glow-desk` | `over` | Cleanse and Repair | The lamp's light |

There is no `full` layer. Finished and with nothing bought, the room shows `ruined, shell, case, rack, furniture, desk-walnut, chair-red, lanterns, glow, glow-desk`.

**The eight mixes differ as before;** the hearth goes with `case`, desk and chair with Repair. The fire is an object, not a layer: it follows its atmosphere and no step.

**Who owns what where things meet:** nothing of Repair lies inside the outline of a lantern or of the rack. The posts behind the lanterns are the same in the ruin. The outline of built-in and rack against the stone is the same in the ruin; if A2 must break it, that place becomes a piece of the stone's tint. `clutter` keeps off the hearth's opening, and off the floor where the gramophone stands before Repair. What the ruin shows of chair and desk above the floor line lies inside `case` and `furniture` together, or a broken corner looks out after Repair.

### Places

In room px; cameras in view units (1 unit = 4.25 px). Measured by the art worker on the finished room with every piece: each keeps at least 6 px from the next thing. The closest are `wall-3`, 7 px from the edge of its stone, and `floor-4`, 13 px from the ladder. Not measured yet: the places before Repair (A2). I tried the same numbers, with the cameras, pins and outlines below, against the rules of `builtRooms.test.js` for geometry: all pass.

| Spot, in the order of `spots` | Name | Foot or center | Scale | `free` | Camera |
|---|---|---|---|---|---|
| `floor-1` | By the door | (317, 1140) | 0.7 | 190 x 190 | `left` |
| `floor-2` | Left of the rug | (591, 1246) | 0.7 | 190 x 190 | `left` |
| `floor-3` | Before the left cupboards | (668, 1040) | 0.7 | 190 x 190 | `left` |
| `floor-4` | Before the right cupboards | (2024, 1060) | 0.7 | 190 x 190 | `right` |
| `floor-5` | Before the scroll rack | (2165, 1250) | 0.7 | 190 x 190 | `right` |
| `floor-6` | Before the rug | (1360, 1330) | 0.7 | 180 x 160 | `front` |
| `ledge-1` | Left on the ledge | (676, 713) | 0.7 | 150 x 160 | `shelves-left` |
| `ledge-2` | Right on the ledge | (1732, 713) | 0.7 | 150 x 160 | `shelves-right` |
| `bay`, `"display": true` | On the mantel | (1360, 615) | 0.9 | 260 x 220 | `bay` |
| `wall-1` | Left wall, outside | (200, 500) | 0.75 | 176 x 230 | `left-wall` |
| `wall-2` | Left wall, by the corner | (395, 385) | 0.7 | 156 x 212 | `left-wall` |
| `wall-3` | Above the scrolls, by the corner | (2366, 348), `flip` | 0.57 | 134 x 182 | `right-wall` |
| `wall-4` | Above the scrolls, outside | (2530, 441), `flip` | 0.57 | 134 x 182 | `right-wall` |

Kinds: `wall-*` are `wall`, all others `floor`. **All ten wall pieces fit all four wall spots.** What a wall piece cannot do is hang on the long wall (my call 7) or stand on the ledge. **The nine standing spots are for the eight familiars,** so one always stays free; no atmosphere is offered there (R3).

**Paint order** (`objects`): the four wall spots, `bay`, `ledge-1`, `ledge-2`, `nature`, `fire`, `floor-3`, `floor-4`, gramophone, cup and candle on the desk, `excavation`, `floor-1`, `suitcase`, cup and candle on the floor, reader and skins, `floor-2`, `floor-5`, gramophone on the floor, `floor-6`. Back to front, by the foot.

**Cameras:** `room` [320, 180, 1]; `reading` [344, 238, 1.9]; `floor` [320, 220, 1.3]; `repairs` [320, 180, 1.15]; `rack` [480, 180, 2]; `cases` [320, 134, 1.35]; `desk` [345, 260, 2.2]; `bay` [320, 125, 2.4]; `shelves-left` [165, 140, 2.2]; `shelves-right` [408, 140, 2.2]; `left` [146, 232, 2.2]; `right` [494, 232, 2.2]; `front` [320, 262, 2.2]; `left-wall` [128, 112, 2.5]; `right-wall` [512, 112, 2.5]. The reading camera moves up for the hearth; the art worker proposed 350 across, which cuts 20 px off the suitcase, and 344 shows it whole.

| Step | Camera | Pin | Outline |
|---|---|---|---|
| Clean | `floor` | 115.8, 227.1 | `30.6,264.7 98.8,214.1 200.0,214.1 200.0,296.5 442.4,296.5 442.4,214.1 501.2,220.0 607.1,272.9 519.3,323.8 120.5,323.8` |
| Repair | `repairs` | 320, 76.9 | `112.9,40.0 503.5,40.0 503.5,212.9 440.0,212.9 440.0,294.1 202.4,294.1 202.4,212.9 103.5,212.9 103.5,164.7 112.9,164.7` |
| Cleanse | `rack` | 548.2, 164.7 | `505.9,84.7 529.4,84.7 617.6,131.8 617.6,270.6 602.4,270.6 505.9,217.6` |

Each outline is at least 44 px both ways at 320 px; the rack's has under 2 px to spare in width. Clean's pin moved 9 units left, because it covered the new `floor-3`. Hearth, mantel and bay lie inside Repair's outline, so it stays.

**The reader** sits in the chair, 282 px high, inside (1530, 870) to (1722, 1219), feet at y = 1219. The chair is about 347 px high, its left edge at x = 1507.

| Atmosphere | After Repair | Before Repair |
|---|---|---|
| The Cozy Hearth | `fire`: flames in the hearth, x 1240 to 1480, y 700 to 920, and their light on jambs, slab and floor down to y = 1010 | the same (Q2) |
| The Soundscape Spire | `gramophone`: on the desk's left end, without its table, foot (1012, 1054), 134 px high, turned to the reader, with its notes | `gramophone-floor`: on the bare floor before that end and before the rug, foot about (1000, 1290). **My proposal, clear of every spot by calculation; A2 measures it** |
| The Wanderer's Path | `suitcase`: left of the desk, off the rug, foot (812, 1152), scale 0.74 | the same |
| The Excavation | `excavation`: the cleaning tools right of the chair, off the rug, foot (1894, 1086), scale 0.85 | the same |
| The Candlight Study | Candle on the desk, foot (1270, 1050) | On the rug right of the chair, foot (1790, 1190) |
| The Herbalist's Nook | Cup on the desk, foot (1190, 1055) | Beside the candle, foot (1835, 1200) |
| The Soaking in Nature | Ferns and ivy (M5), one picture pair for both styles and all states; nothing on the mantel | the same |
| Head in the Clouds | Not shown (`without`) | |

All are ordinary objects with a `buff`. Gramophone, candle and cup have a second object for the floor with `sameFile` and the opposite `shows`, as the hall's candle has. Gramophone, suitcase and tools are cut in code from the pieces; candle and cup from the Cursed Tome's sources.

**The fire's light lies above all layers,** as every object does. So its picture is cut out around lamp, desks and **all chairs together**: three to choose and the torn one. Otherwise a chair would glow from behind.

**Selecting an atmosphere here** shows its thing at once and never needs a free spot; deselecting hides it. Nothing is written to the save.

### Decorating

| Group | Name | Choices | Price | Opens | Camera |
|---|---|---|---|---|---|
| `archives-walls` | Stone | Painted stone (free); `-light-grey` Light grey `#867d74`; `-dark-grey` Dark grey `#4a4a4a`; `-red` Red `#7a3730`; `-wine` Wine `#4d3131` | 40 each | always | whole room |
| `archives-wood` | Wood | Dark walnut (free) `#4a2a20`; `-mahogany` Oxblood mahogany `#57211f`; `-green` Dark green paint `#2f4a38`; `-oak` Pale oak `#8f6c45` | 60 each | Repair | `cases` |
| `archives-cases` | Bookcases | Carved arches (free) `#4a2a20`; `-glass` Glass doors `#8fa3a6` | 80 | Repair | `cases` |
| `archives-desk` | Desk | Walnut (free) `#6b4029`; `-ebony` Black wood `#2b2625`; `-oak` Pale oak `#8f6c45` | 60 each | Repair | `desk` |
| `archives-chair` | Chair | Red leather (free) `#8a1f2b`; `-green` Green leather `#2f5a40`; `-blue` Blue velvet `#2f456f` | 60 each | Repair | `desk` |
| `archives-rug` | Rug | Green (free) `#2e3f2b`; `-red` Deep red `#571d21`; `-blue` Midnight blue `#212d4b`; `-charcoal` Charcoal `#3b3a3e` | 40 each (Q1) | Repair | `desk` |

`lockedText`, in order from wood: "Shore up the shelves to choose the wood.", "… to choose the bookcases.", "… to choose the desk.", "… to choose the chair.", "… to choose the rug.", each with the same beginning. Prices compare with the hall (stone 60, styles 80): stone is cheaper because little of it is bare, desk and chair because each is one small thing. **Everything together costs 780 points,** 120 of them for the rug; without it 660, and in the hall 560.

`archives-cases`, `-desk` and `-chair` have `swaps: true`. The tints:

```json
"tints": {
    "archives-walls": { "blend": "stone", "always": "stone-walls", "maskPrefix": "stone-", "pieces": ["shell"] },
    "archives-wood": { "blend": "stone", "always": "wood-frame", "maskPrefix": "wood-", "pieces": ["case-glass", "rack"] },
    "archives-rug": { "blend": "stone", "always": "rug" }
}
```

`wood-frame` is the finished built-in with ladder and corner post. Since wood opens with Repair, it needs no ruined form. `wood-rack-ruined` is the dark rack's wood; `wood-case-glass-ruined` is empty. `rug` is the whole cloth without its gold line; desk, chair and their shadows lie above it, so it needs no holes. **What a color leaves alone:** books, scrolls, brass, lanterns, cobwebs, hearth, desk, chair and door, and the rug's gold line.

**What style times color costs:** one picture and two small masks, whatever the number of woods; drawn one by one, four woods in two styles would be eight pictures of about 140 KB. `dodge` and `multiply` come from the export: plan 3's formula, but for each channel, because walnut is not gray. The finished room's lit walnut is (63, 44, 35) and its lit rug (46, 63, 43); pale oak needs about twice as much light.

**Six groups on Decorate at 320 px:** the list grows from about 1600 px to about 1900, by the same rough estimate, against 1100 in the hall. That is more than three screens of a 320 x 568 phone under a picture that stays in sight. Nothing breaks, but a player must scroll past five groups to find the rug. Task 2 looks at it on the page; folding the groups is a shared change for issue #234, and I recommend it before rooms 11 and 12.

### Load weight

Measured on the concept pictures at the hall's quality, or taken from the hall's files:

| | KB |
|---|---|
| `ruined` (433 at quality 86, 345 at 82) | 400 |
| `case` with hearth 150, `rack` 55, `furniture` (rug, door) 20, `shell` 80, `lanterns` 10, `clutter` 125, `glow` 85, `glow-desk` 25 | 550 |
| **Arrival, in every state** | **950** |
| The walnut desk 20 and the red chair 18, after Repair | 38 |
| Reader and one skin, larger | 40 |
| Fixed things: nature 77, fire 40, gramophone, suitcase and tools 45, candle and cup 6 | 168 |
| Nine masks | 70 |
| Dearest styles: case 160, desk 20, chair 18 | 198 |
| Heaviest pieces in all spots: eight familiars 178, four hanging 262 | 440 |
| **Worst case** | **about 1905** |

Against the first estimate of 1860: the brazier goes (-39), a ninth standing piece goes because atmospheres no longer stand in spots (-50), and hearth, fire, three fixed things, the larger reader and the rest come. Fire, hearth and the three things are estimates from the Heart's fire and the pieces' files. **It still stays under 1950 KB, with about 45 to spare,** so less than before. A player who comes in with a bought desk and chair never loads the free ones: then it is about 1865.

The hall's worst case is 1731. **Loading on demand is not forced,** but the room misses the aim of 1800 by about 105 KB, which the maintainer accepted (M7). Hidden `clutter` and the carved case under the glass one are about 275 KB of that; loading on demand stays in issue #234 and would save them. A4 measures. Above 1150 on arrival or 1950 in the worst case: first lower the quality of `ruined` and the cases to 80; still above, stop and ask the coordinator, and on-demand loading becomes a task of its own before Task 3.

---

## The art

**What exists:** in `C:/Users/tierr/AppData/Roaming/orca/chat-scratch/25fc43c97345a3833be10169f4f3056c/archives/concepts/round3/`: `w2-2-restored.png` and `w2-4-ruined.png`, 2720 x 1530, 0 px apart in 18 places. My try-outs lie in `.../archives/plan-probe/`: `woods.jpg` (three woods), `walls.jpg` (all ten wall pieces), `probe.py`, `geometry.mjs`, and `geometry2.mjs` with the values after the art review. The finished room lies in the main checkout, `.superpowers/heart-of-the-library/source/neglected-archives/`.

| Task | New pictures, retries included |
|---|---|
| A1. The finished room | 3, used |
| A1b. Hearth, niches | 3, used |
| A2. Swept ruin 5, clutter 3, two quest cards 3 | 11 |
| A3. Glass bookcases 4, desks 3, chairs 3, reader 3, plants 2, fire 2 | 17 |
| A4. Layers and masks | 0 |
| **Together** | **34, about $1.70 at $0.05 each. Stop and ask at 37 ($1.85)** |

The three concept rounds used 24 pictures, about $1.20, and are not counted. The rug, the three fixed things and the drawers' smaller cells need no new picture. On any refused or failed call: stop, do not retry, report.

**Upload folder `assets/images/neglected-archives/v1/`:**

| Files | Count | Budget, KB |
|---|---|---|
| `dark-ruined` | 1 | 400 |
| `dark-shell`, `-case`, `-rack`, `-furniture`, `-lanterns`, `-clutter`, `-glow`, `-glow-desk` | 8 | 610 |
| `dark-case-glass`, `-desk-walnut`, `-desk-ebony`, `-desk-oak`, `-chair-red`, `-chair-green`, `-chair-blue` | 7 | 290 |
| `stone-walls`, `stone-shell`, `stone-shell-ruined`, `wood-frame`, `wood-case-glass`, `wood-case-glass-ruined`, `wood-rack`, `wood-rack-ruined`, `rug` | 9 | 90 |
| `reader`, `reader-shadow`, six `skin-<tone>` | 8 | 110 |
| `fire` (no shadow); `candle`, `tea`, `nature`, `gramophone`, `suitcase`, `excavation`, each with `-shadow` | 13 | 185 |
| **Together** | **46** | **1685** |

Also in `other-quests/`: `card-face-restoration-declutter-neglected-archives.png` and `card-face-restoration-repair-neglected-archives.png`, 848 x 1264, at most 1.4 MB each. Cleanse's card is online with its right name. **Map pieces do not change:** `libraryMap.json` has room 7 locked, ruined and restored already.

### Task A1: The finished room, and proof that wood takes color — done

Commits `3b9877b` and `120cf0f` on `tshardey/archives-art`, six pictures, the maintainer's yes on 2027-01-01 (R1 to R8). Reports: `.../archives/art-a1/REPORT.md` and `.../archives/art-a1b/REPORT.md`.

**Interfaces — Produced:** `room_art.py` with the shared helpers, proven by equal bytes against the hall's candle and brazier; **the scripts of the Cursed Tome and the hall stay untouched.** `cut_neglected_archives.py` with spots, scales and free spaces. `try_archives_hearth.py` with the hearth, the larger chair, the gramophone without its table, the fixed places, `rug_mask` and `rug_colors`, and a `check` of every piece against every other thing. No fallback for a wood was needed.

**Left for A2:** `restored.png` is not final yet. The choice F2 exists as `restored-f2.png`.

### Task A2: The ruin, the clutter and the cards

**Files:** Create `ruin_neglected_archives.py`; modify `prompts.py`.

- [ ] **First make `restored.png` final,** in code: the hearth of F2; **one niche with small apothecary drawers with ring pulls, no letters, the other with scrolls and ledgers**; the mantel board less plain and in the ledge's tone; the hearth slab's right corner not cut by the chair, if a small move of the chair settles it. If the chair moves, reader, `floor-6` and tools are measured again. Keep the old picture under another name. One sheet; do not wait for a yes.
- [ ] The swept ruin, an edit of `restored.png`. **More ruined than `w2-4`:** at least five of the 16 shelves given way, one bay nearly empty, two cupboard doors off, drawers hanging out, the scrolls of the other niche spilled, **the hearth cold and choked with soot and fallen stone, its mantel cracked, fallen books in the opening,** the brass rail bent, the ladder broken, the desk split, the chair torn at its larger size but its seat sound and level, the rug torn inside its own outline, the rack dark and half empty with two or three pairs of eyes, lanterns with broken glass on sound posts, cracks in the left wall and floor. No writing on any page.
- [ ] **The ruined rug has one look for all colors** (my call 10): no mask is needed for it.
- [ ] The hearth's opening in the ruin: fallen books and stones lie low and at the back, so that `fire` with its own logs covers or clears them (Q2). Nothing that burns lies in front of it.
- [ ] No warm light anywhere. Cracks stay off the wall spots and the rack.
- [ ] Clutter: books, scrolls, pages and webs; nothing on a spot, on the seat, over the eyes, over a lantern or over the hearth's opening. **Ash and rubble before the hearth belong here,** since Clean sweeps them. One heap of scrolls lies before the rack, because Clean's text names it.
- [ ] **Measure the places before Repair** with the `check` of A1: `gramophone-floor` at about (1000, 1290), off the rug; candle and cup at (1790, 1190) and (1835, 1200) beside the larger chair; suitcase and tools. Each at least 6 px from the next thing and clear of litter.
- [ ] Alignment ruined against restored: 0 to 1 px in 18 places.
- [ ] The two cards in the style of the wing's, names in code from real letters.
- [ ] Sheet: finished, swept, cluttered; **Cleanse alone over the cluttered ruin**; the two cards.
- [ ] Commit: `feat(art): the archives in ruins`.

**Accept when:** each step makes a difference you can see at 390 px, and the maintainer says yes to the sheet.

### Task A3: Styles, reader, fire and plants

**Files:** Create `try_neglected_archives.py`; modify `prompts.py`.

- [ ] **Glass bookcases** (M4), drawn into close-ups of the finished room. The script compares both styles: same outline against stone and floor (at most 1 px), same shelves, **the same hearth, mantel, niches and drawers px for px**, and **at least 99% of `wood-frame` is wood in the new style too.** Repair small misses in code.
- [ ] **Desks:** black wood and pale oak, each with its own shape of leg and panel, not only a color. The top keeps its height, depth and left end, so that gramophone, cup and candle stand on it, and the lamp is laid back px for px. Nothing right of x = 1493.
- [ ] **Chairs:** green leather and blue velvet, each with its own back and legs, **at the larger size (R5)**; seat height and the arms' inner edges as in the red one; nothing left of x = 1493.
- [ ] **All three desks and all three chairs are cut out without any painted rug,** each with its own soft shadow. Try each on the red, the blue and the charcoal rug: no green rim. The walnut desk and the red chair come from `restored.png`, and the rug and floor behind them are made whole in code.
- [ ] **The fire,** in the hearth of F2, inside x 1240 to 1480 and y 700 to 920, with its own logs; its light on jambs, slab and floor to y = 1010, cut out around lamp, desks and all four chairs. It must fit the mended and the choked hearth and both bookcase styles unchanged.
- [ ] **Gramophone, suitcase and tools** in code, with shadows, at the places above. The gramophone twice, on the desk and on the floor, from one file.
- [ ] **The reader,** 282 px high, in the red chair, whole, hands and face clear for the skin tones; then tried in all three chairs and in the torn one.
- [ ] **Plants** (M5), off both ledge spots, the mantel and all wall spots, readable on all four woods.
- [ ] Candle and cup in code at their places, with glow and steam clear of the reader's face.
- [ ] Sheet: two styles x four woods; three desks x three chairs, on four rugs in turn; the reader in four chairs; every atmosphere before and after Repair, alone and all at once; eight familiars and four wall pieces in the spots.
- [ ] Commit: `feat(art): the archives' choices, reader, fire and plants`.

**Accept when:** the maintainer says yes to the sheet, and to each bought style in particular.

### Task A4: Layers, masks and export

**Files:** Create `export_neglected_archives.py`; modify `README.md` (the room's section, the upload table's row, the files table).

**Interfaces — Produces:** the 46 files in `neglected-archives/export/`, and `neglected-archives/measured.json` with **only what is measured:** `layers`, `figures`, `masks`, `effects` in the data file's own form, and `colors` (`dodge` and `multiply` by item id). **Not** a second copy of the room's file: no texts, palette, cameras, spots or prices.

- [ ] Every light is out in the layers under the colors. `glow` and `glow-desk` bring it back.
- [ ] `furniture` has the whole rug without desk and chair; `rug` is its cloth without the gold line. The mended hearth is in `case` and in neither wood nor stone mask; its mantel board is in `wood-frame`.
- [ ] Sheet of all eight mixes with painted stone, walnut and green rug; red, pale oak and blue; light grey, green and charcoal: 24 pictures. Then the glass style on all four woods, with Cleanse done and not done.
- [ ] On pale oak the glow layers must not darken the wood: in the finished room no px within 120 px of a flame is darker with `glow` than without it. `shine()` was measured on dark wood; raise its color and lower its opacity there if it fails.
- [ ] No seam between the finished stack and `restored.png` at 200%; no rim on red stone beside green wood, where two masks meet on one line of ink.
- [ ] `check`: exactly the 46 files, each budget, arrival and worst case as in "Load weight", picture sizes against their boxes, and **the data file of the checkout equals `measured.json`** in those four fields and the colors.
- [ ] Commit: `feat(art): the Neglected Archives in layers`.

**Accept when:** nothing is doubled, floating or missing in any mix; budgets hold; a second person has looked at every picture.

**The reviewer should try:** Cleanse alone at 200% where lanterns meet broken shelves; oak at the ladder's rungs and the lattice; a blue chair beside an oak desk on the red rug; the fire behind each chair.

---

### Task 1: The room, its steps and old saves

**Files:** see the table; `.gitignore` gets `/assets/images/neglected-archives/` **first**. Tests: `neglectedArchives.test.js`, `neglectedArchivesProjects.test.js`, `roomFacts.js`.

**Interfaces — Produces:** `neglectedArchivesRoom` from `data.js`; key `"7"`, section `neglected-archives`; the layer, figure, spot and camera names above. Boxes start as rectangles around the concept's things; Task 3 replaces them. In this task leave out `case-glass`, the four bought desks and chairs, and all nine masks (`tints` and `masks` are `{}`); `desk-walnut` and `chair-red` follow Repair without a `choice`, because `validateRoom.js` refuses a choice of a group that does not exist yet. `ROOM_FACTS` gets only the 32 files that remain.

- [ ] `ROOM_FACTS[7]`: `folder: 'neglected-archives/v1'`, `finished: ['ruined', 'shell', 'case', 'rack', 'furniture', 'desk-walnut', 'chair-red', 'lanterns', 'glow', 'glow-desk']`, and the files. Run `builtRooms.test.js`: FAIL, room 7 is in no file.
- [ ] Failing tests in `neglectedArchivesProjects.test.js` (take `play`, `finish`, `looks` and `wingSentence` from `hallOfWhispersProjects.test.js`: move them to `tests/helpers/shadowQuarter.js` and use them in both). This file uses the **real** data, without `unbuiltRooms.js`:

```js
const [CLEAN, REPAIR, CLEANSE] = ['declutter-neglected-archives', 'repair-neglected-archives', 'cleanse-darkened-halls'];

test('the three steps, in order, with their rules, costs and pay', () => {
    expect(projectsOfRoom('7').map(({ id, opens, cost }) => [id, opens, cost])).toEqual([
        [CLEAN, 'room-unlocked', 20], [REPAIR, 'room-unlocked', 30], [CLEANSE, 'room-encounters', 35]]);
    expect(projectPayout(restorationProjects[CLEAN].reward)).toEqual({ xp: 60, dollars: 0 });
    expect(projectPayout(restorationProjects[REPAIR].reward)).toEqual({ xp: 0, dollars: 30 });
});
test('a wing recorded with eight projects is not paid again by the two new steps', () => {
    play({ projects: OLD_EIGHT, completedWings: ['5'] });
    expect(wingSentence()).toBe('Restored. 2 new projects are available.');
    [CLEAN, REPAIR].forEach(finish);
    expect(paid()).toEqual({ xp: 60, dollars: 30 });
});
test('room 7 and the hallway go back to ruins until all three are done', () => {
    play({ projects: OLD_EIGHT, completedWings: ['5'] });
    expect(looks()).toMatchObject({ 1: 'restored', 4: 'restored', 7: 'ruined', hallway: 'ruined' });
    [CLEAN, REPAIR].forEach(finish);
    expect(looks()).toMatchObject({ 7: 'restored', hallway: 'restored' });
});
```

- [ ] More failing tests, one for each other row of "What a save sees": `Cleanse finished long ago: the room is open without any dungeon quest, its item is offered here and not in the Heart, and a pick of it in the Heart stays saved` (`availableThings`, `isRoomOpen`, `getPlaced`); `the same item, also equipped, is still offered in the Heart`; `Cleanse opens with both encounters and no other room of the wing, and with the whole wing as before`; `an active quest with the old name finishes it, and pays one slot`; `the tenth project pays 500 and 100, once; the ninth nothing`.
- [ ] Failing tests in `neglectedArchives.test.js`: `the eight mixes show exactly the layers in the plan's table, in either order`; `Cleanse alone shows ruined, rack, lanterns, clutter and glow`; `the reader has a seat in all eight mixes, and every atmosphere but Head in the Clouds shows exactly one thing in each`; `no atmosphere is offered in a spot, before or after Repair` (`availableThings`); `the bay is the last spot`; `the reading camera shows reader, hearth, gramophone, suitcase and tools whole`; `a room, a spot and a group this code does not know survive a load, a change and a save, and the schema version is 26`.
- [ ] Write projects, data file, registration and the tab include (title "📜 The Neglected Archives", `back="Back to the map"`). Palette: the hall's, value for value. Generate. All pass; `validate-data` 0 errors; **no other test changed** but the move of helpers.
- [ ] Browser, at 320 x 568: `the longest prompt is whole on the project's row and on the quest card, active and finished, and nothing is wider than the page`. Look at all three by eye and keep screenshots for the maintainer. If it looks crowded, report; do not shorten the prompt.
- [ ] `builtRooms.test.js` and `roomData.test.js` find the room by themselves and pass; `built-rooms.spec.js` passes for room 7 on both projects. The tests that hold rooms 7, 11 and 12 unbuilt (`helpers/unbuiltRooms.js`) stay as they are.
- [ ] Commits: `test(restoration): helpers for the Shadow Quarter's old saves`, then `feat(rooms): the Neglected Archives and its three steps`.

**Accept when:** the texts equal the table, character by character, and the shared suites pass without an entry in `KNOWN`.

**The reviewer should try:** a save with Cleanse done and the magnifying glass on the Heart's wall, before and after; pressing room 7 on the map in each state; a browser with the old page finishing a Clean quest.

### Task 2: Six things to choose

**Files:** `decorConfig.js`, `neglectedArchivesRoom.json`, `roomFacts.js`, `decorRules.test.js`, `neglectedArchives.test.js`, `e2e/neglected-archives.spec.js`, `EXTENDING-THE-CODEBASE.md` (the `tints` row: `stone` also serves dark wood and cloth, for each channel; and a free style as a layer with the choice `original`).

**Interfaces — Consumes:** Task 1's names. **Produces:** the six groups and 15 items of "Decorating", the three tints, and all 46 files in `ROOM_FACTS`. Until A4 the `stone` values (dodge / multiply) are, for the walls, the hall's; for the wood mahogany `#460000` / `#ffbfe2`, green `#006760` / `#beffff`, oak `#8f977e` / `#ffffff`; for the rug red `#780000` / `#ff75c4`, blue `#00006d` / `#b7b6ff`, charcoal `#38004e` / `#ffebff`, all from the art scripts' own formula.

- [ ] Failing tests: the six groups with names, prices and rules as tabled; and

```js
test('every wood lies on both bookcase styles, with the masks that are right for it', () => {
    const masksOf = (choice, repairs) => viewOf({ repairs, look: { [WOOD]: findItem('archives-wood-oak') }, choices: { [CASES]: choice } })
        .tints.find(({ group }) => group === WOOD).masks;
    expect(masksOf('original', [REPAIR])).toEqual(['wood-frame', 'wood-case-glass-ruined', 'wood-rack-ruined']);
    expect(masksOf('archives-cases-glass', [REPAIR, CLEANSE])).toEqual(['wood-frame', 'wood-case-glass', 'wood-rack']);
});
test('the bookcases and the rug lie under the colors; desks, chairs and lanterns above them', () => {
    expect(room.stack).toEqual(expect.arrayContaining(['case', 'case-glass', 'rack', 'furniture']));
    expect(room.over).toEqual(expect.arrayContaining(['desk-walnut', 'desk-ebony', 'desk-oak', 'chair-red', 'chair-green', 'chair-blue', 'lanterns']));
});
test('before Repair nothing bought shows but the stone, in any mix', () => { /* each group in use and owned, each mix without REPAIR */ });
test('a desk and a chair are chosen apart: all nine pairs show their own two layers and no other', () => { /* 3 x 3 choices, exact layers */ });
test('before Repair there is no desk, no chair and no rug color, whatever is in use', () => { /* as above, for the three groups */ });
```

- [ ] Add groups, layers, `shows`, tints and masks. Jest and `validate-data` pass.
- [ ] Browser: `buy a wood, then the glass doors, then another wood, and reload: both stay`; `buy a rug, then a desk: only the bought desk shows, on the new rug`; `while the bought desk is slow, or if it fails, the walnut desk stays` (bought in this visit); `back to the free desk: the walnut one returns`; `with the picture of the glass doors failing, the carved case stays in the chosen wood`; `while it is slow, the carved case stays` (answer that one file late).
- [ ] Decorate at 390 x 650, 320 x 568 and 1280 x 800, all six groups open: every item and Buy button reachable with the picture in sight; no name cut off; trying an item in the last group does not move what is under the finger. The list is about 1900 px long, against 1100 in the hall: measure it and report the number. If that feels too long, report it; folding groups is a shared change and not in this plan.
- [ ] Commit: `feat(rooms): six things to choose for the Archives`.

**Accept when:** no shared runtime file changed.

**The reviewer should try:** quick taps through four woods and back; a wood in use on a device that lacks the glass doors; 780 points spent to zero; a bought desk in use and its picture blocked on a fresh load (see "Known limits").

### Task 3: Real art, atmospheres and things

**Files:** `neglectedArchivesRoom.json`, `decorConfig.js` (`stone` values), `neglectedArchives.test.js`, `e2e/neglected-archives.spec.js`.

**Interfaces — Consumes:** `measured.json` and the accepted files of A4; `display` from `fix-spire`.

- [ ] Put the measured boxes, effects and colors into the data; `export_neglected_archives.py check` then passes against this checkout. Correct spots, pins and cameras by eye. The shared suites pass, without `KNOWN`.
- [ ] `"display": true` on `bay`, once `fix-spire` is merged; `validate-data` knows it then. Test: `the bay is a display place, and no other spot is`.
- [ ] Browser: `selecting each of the seven atmospheres shows its thing in its own place, deselecting hides it, and roomDecor.placed stays empty`; `the same with every floor spot taken, and no hint says that there is no room`; `on Decorate no atmosphere is offered for any spot`; `gramophone, candle and cup stand on the floor before Repair and on the desk after it, never in both places`; `an item hangs left, moves to above the scrolls and is mirrored there`; `a familiar on the mantel is still where it was in the Heart`; `a gramophone that stands in a spot of the Heart is still there after a visit to the Archives`.
- [ ] By eye on the real page: eight mixes; five stones; four woods on both styles; nine pairs of desk and chair; four rugs, each under every desk and chair once; the reader in four chairs with six skin tones; every spot full and empty; every atmosphere before and after Repair, and all at once; the fire behind each chair; 1280 x 800, 390 x 844, 390 x 650, 320 x 568.
- [ ] Measure arrival (ruined, finished) and the worst case in the browser, against "Load weight".
- [ ] Commit: `feat(rooms): the Archives' pictures in place`.

**Accept when:** the coordinator and the maintainer have seen the page.

**The reviewer should try:** reading in the ruin with all atmospheres selected, the fire in the choked hearth too; a scale on `wall-4` above an oak rack; walking between four rooms during a sprint.

### Task 4: Online, docs and the whole branch

- [ ] Whole Jest suite, `validate-data` and the whole browser suite, against the baseline. Known to fail now and then: `heart-room.spec.js:839`, `heart-decorate.spec.js:629`, `place-panel.spec.js:214`, `shell.spec.js:224`, `sprint-entry.spec.js:416`.
- [ ] Docs: "Adding a room" where this room showed it wrong or unclear; the README's section and upload row. `AGENTS.md` lists the room files by name; add this one.
- [ ] **Independent review of the whole branch** with the six Review Focus points.
- [ ] **STOP. The coordinator asks the maintainer: may these files go online?** 46 files in `neglected-archives/v1/` and 2 new cards in `other-quests/`; nothing online is replaced. After a yes: the README's upload steps, from the main checkout with the default Docker project, each file once. Check each with a real download (GET, not HEAD), the nine masks also for `Access-Control-Allow-Origin`.
- [ ] The pull request's text: what a player sees; **room 7 and the hallway go back to ruins for who had finished Cleanse, and an item in its slot moves from the Heart to the Archives**; the wing is not paid twice; prices.
- [ ] Commit: `docs: the Neglected Archives`.

**Accept when:** every file answers online before the merge, and `git status` shows no picture.

---

## Follow-ups (add to issue #234)

**Carried over from plan 4, still open:** drop `full` from the Cursed Tome; load layers on demand; standing drawings of items; remove `card-back-wing-*.png` and, once unused, `heart/v1/` online.

**New:** fold the groups on Decorate, with six here; fall back to the free style when a bought picture fails on a fresh load; a permanent place for the gramophone in the Heart and the Hall, if more rooms get one (the maintainer, 2027-01-01); lantern styles; wall pieces drawn for a wall that faces the viewer, so that the long wall can hold some; a neutral name for the `stone` blend, now that it colors wood and cloth.

## Known limits

- Dark theme only. Books and scrolls are small on a phone; choosing a spot or reading zooms in.
- Wall pieces hang on the end walls only, and are smaller above the rack (0.57) than beside the door (0.7 and 0.75).
- While the second bookcase style is loading, its door frames can already have the chosen wood's color for a moment.
- Desk and door do not follow the wood color, and the hearth does not follow the stone.
- **If the picture of a bought desk or chair fails on a fresh load, there is none:** the free one is no longer painted below it, and the reader or the lamp's light is without it until the next visit. Bought in the same visit, the old one stays. After Repair desk and chair can come a moment later than the rug, since the page loads every choice as an extra.
- The rug's color waits for Repair; the ruined rug is the same for all.
- The three atmospheres with fixed places cannot be moved here, as they can in the Heart and the Hall.
- The chair hides a part of the hearth, and the larger chair stands nearer to the desk.
- Until Repair, only the stone can be chosen.

## What rooms 11 and 12 reuse

`room_art.py` and an export that writes only measurements; a color for any dark material; a style and a color on one object, by the rule of the same outline; a free style as a layer with the choice `original`, where a color lies beneath it; `tests/helpers/shadowQuarter.js`. Room 11's project, "Restore the Protective Wards", will change for old saves as Cleanse does here.

**Fixed places for atmospheres, a pattern to consider.** Give the gramophone, the suitcase and the tools a place of their own in the room's first drawing, with a second one where a step changes the furniture. Selecting then always shows something, no spot is needed, and nothing is written to the save. It costs no code: an object with a `buff`, and the atmosphere is no longer offered in spots. The price: the player cannot move the thing, and about 15 KB each. If rooms 11 and 12 can do it cleanly, the maintainer will consider the same for the Heart and the Hall.
