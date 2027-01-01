# Rooms of the Library, Plan 5: The Neglected Archives — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Room 7 of the Shadow Quarter, the Neglected Archives, can be entered from the map, restored in three visible steps, read in and decorated, with five things to choose: stone, wood, bookcases, desk and chair.

**Architecture:** The room is one data file, its pictures and five groups in `decorConfig.js`. The shared room code already does everything it needs, so **no shared runtime file changes**. Wood is colored by the blend that colors stone; the second bookcase style lies under that color with a small mask of its own, so every wood fits every style.

**Tech Stack:** Jekyll, vanilla ES modules, stacked pictures with CSS masks and blending, Jest + jsdom, Playwright, Python (numpy, pillow, opencv) for art, Supabase Storage.

**Spec:** `docs/superpowers/specs/2026-12-29-library-rooms-design.md`, section 3, and plan 4, `2026-12-31-library-rooms-4-hall-of-whispers.md`. Plan 4 is stale in places (it says nine spots, and the first pin and cameras); `assets/data/hallOfWhispersRoom.json` is right. **Where this plan differs from either, this plan wins.**

**Needs, merged into `main` first:**

- **`tshardey/room-dry`** (tests and docs): `tests/builtRooms.test.js`, `tests/e2e/built-rooms.spec.js`, `tests/e2e/helpers/roomPage.js`, `tests/fixtures/roomFacts.js`, `tests/helpers/unbuiltRooms.js`, and "Adding a room" in `EXTENDING-THE-CODEBASE.md`. Commit `5e44158` there mends the browser test that a built room 7 would break.
- **`tshardey/fix-spire`:** a thing placed for an atmosphere shows only while that atmosphere is selected, **and selecting one places its thing** in the first free floor spot (M8). Both parts must be in `main`: on 2027-01-01 the branch had only the first (`0620f26`).

**Not in this plan:** the other rooms (11 and 12); sound; loading layers on demand (see "Load weight"); lantern styles and rug colors, which were ideas only; a light theme; what the Heart and the Cursed Tome are known to fail (`KNOWN` in `builtRooms.test.js`); a shelf or frame for wall pieces on the long back wall.

## Decided by the maintainer (2027-01-01)

- The keeper's archive, direction C, in the wide shape, 2720 x 1530: "I'm leaning towards sticking with the round 1 C for shape", with "more built-in style for the bookshelves and possibly a scroll shelf on the wall that doesn't have the door".
- Of round 3: "I like variant 2 with the rolling ladder, I would also love to be able to customize the color of the bookshelves and maybe offer a different style for it or the desk and chair".
- So: a built-in of dark carved wood along the long wall, from cupboards with a ledge up to the cornice; a rolling ladder on a brass rail; a rack of scroll pigeonholes on the right end wall; the door in the left one; a desk with a green lamp, and a red chair beside it with the whole reader visible; a green rug; a wide middle bay as the display place.
- Paid choices: "Yes to all groups, but the desk and chair should be separate". Stone is the cheaper choice.
- The three steps, with the names and prompts below word for word. Cleanse opens after the room's encounters: "yes I think that's fine. It wasn't too weird with the other rooms."
- Flaws of the concept to mend in the final art: the rack joined to the built-in at the top; the long row of cupboards broken up; the ruin more ruined; a light behind the display bay; the ladder not covering a whole bay.

### The planner's questions, answered (2027-01-01)

Yes to all seven recommendations, M1 to M7, and an answer to M8. Nothing is open.

| | Decision |
|---|---|
| M1 | About 31 pictures, $1.55. Stop and ask at 34 ($1.70). The maintainer has added credit |
| M2 | "have slid out of the rack" and "sag under their books", as in "The projects" |
| M3 | The rack joins the built-in by a full-height corner post that both share. The cornice turns the corner and ends in a carved bracket on the rack, which keeps its height |
| M4 | The second bookcase style: plain wood, glass doors with thin bars before the books, same outline and shelves |
| M5 | The Soaking in Nature: ferns in pots on the ledge, ivy from both ends of the cornice, no flowers |
| M6 | Stone 40, wood 60, bookcases 80, desk 60, chair 60 |
| M7 | Up to 1950 KB in the worst case. Loading on demand stays in issue #234 |
| M8 | "B selecting places it": selecting an atmosphere also places its thing in the first free floor spot. Built in `fix-spire`, not here |

## My calls (the planner's)

1. **No shared code changes.** I read each place that could stop this room:
   - *Wood:* `blend: "stone"` brightens with a color-dodge and then multiplies, per channel. I tried it on the concept with a rough mask: mahogany, green and even pale oak keep their grain and ink. The names `stone` in the data and in an item stay; only the comment in `decorConfig.js` says that they serve dark wood as well.
   - *Style and color on one object:* a style's layer may lie in `stack`, under the colors, and a tint's `pieces` add a mask while a layer shows. The hall does this with the wall behind its bought mirrors.
   - *Desk and chair styles:* ordinary layers in `over`, like the hall's benches.
   - *Five groups on Decorate:* the panel loops over the groups and has no limit. Task 2 looks at it.
2. **Both bookcase styles have the same outline, shelves and finials, and every px of wood in the carved one is wood in the other.** A mask can only be added, never taken away. So the glass style needs one small mask, for its door frames, and both share the stone's masks. This is a rule for the art, and A3 measures it.
3. **The lanterns belong to Cleanse, and lie above the colors** in a layer of their own, or a green case would have green lanterns. They hang on the same posts in the ruin.
4. **The rack belongs to Cleanse as a whole.** In the ruin it stands, dark, half empty and watched. Its wood needs one mask for before and one for after.
5. **The lamp belongs to the desk,** and the same lamp, px for px, stands on all three desks. One light fits all.
6. **The chair keeps its place in the ruin, torn, with a sound seat,** so one reader fits before and after. Every bought chair keeps the seat's height and the inner edges of the arms.
7. **No wall spot on the long wall.** All ten wall pieces are drawn leaning, for a wall that runs away to the back. On the panel above the display bay, which faces the viewer, a painting looks crooked, and the panel is only 127 px high. The fourth wall spot goes above the rack instead. I tried all ten pieces on the concept: they look right there.
8. **The order of `spots` decides where a selected atmosphere's thing goes** (M8). First `floor-4` and `floor-6`, which the reading camera shows whole, so that a gramophone is seen during the sprint it was selected for. Then the other floor spots and the ledge; the display bay last, so that nothing takes it unasked.
9. **The projects, the data file and the registration are one task.** The shared tests refuse one without the others.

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
2. **Pale oak.** It makes the wood about three times as bright. Expected: no glaring rim at scrolls, ladder or brass, no dark ring around a lantern, no green or oak lantern. *A1, A4*
3. **Every wood on both bookcase styles, also while the second style's picture is still loading or fails.** Expected: no walnut frames on a green case; if the picture fails, the carved case stays in the chosen color. *A4, Task 2*
4. **Reading before Repair, and in each bought chair.** Expected: the reader sits in the seat, feet on the rug, nothing of another chair looks out. *A3, Task 3*
5. **Five groups at 320 x 568.** Expected: every item, its Buy button and the picture can be seen together; no name is cut off. *Task 2*

## Order, and running workers in parallel

| Wave | Tasks | Why |
|---|---|---|
| Art | **A1 → A2 → A3 → A4** | One art worker. Each waits for a yes |
| Code 1 | **1**, beside A1 and A2 | Uses the places below, measured on the concept |
| Code 2 | **2**, after 1, beside A2 and A3 | Same data file as Task 1 |
| Code 3 | **3**, after 2 and A4 | Real art |
| Last | **4** | Online, whole suites, docs, review |

**Nothing of this may reach `main` before its pictures are online.** The coordinator records fresh baseline numbers after both preconditions are merged.

## Files

| File | Responsibility | Task |
|---|---|---|
| `assets/data/neglectedArchivesRoom.json` (new) | The room | 1, 2, 3 |
| `assets/data/restorationProjects.json` | The three steps | 1 |
| `scripts/generate-data.js`, `assets/js/character-sheet/data.js`, `assets/js/restoration/rooms.js`, `_includes/character-sheet/tabs/neglected-archives.html` (new), `character-sheet.md`, `.gitignore` | Registration | 1 |
| `assets/js/config/decorConfig.js` | Five groups | 2 |
| `tests/fixtures/roomFacts.js`, `tests/neglectedArchives.test.js` (new), `tests/neglectedArchivesProjects.test.js` (new), `tests/decorRules.test.js`, `tests/e2e/neglected-archives.spec.js` (new) | Tests | 1, 2, 3 |
| `scripts/heart-art/room_art.py`, `cut_neglected_archives.py`, `ruin_neglected_archives.py`, `try_neglected_archives.py`, `export_neglected_archives.py` (all new), `prompts.py`, `README.md` | Art scripts | A1 to A4 |
| `EXTENDING-THE-CODEBASE.md` | Docs | 2, 4 |

## How it behaves

### The eight mixes

Files are `dark-<layer>.webp`. Bottom to top:

| Layer | In | `shows` | Content |
|---|---|---|---|
| `ruined` | `stack` | always | The whole room, broken but swept; all lights out |
| `shell` | `stack` | Clean | Mended walls and floor |
| `case` | `stack` | Repair | The carved built-in with its books, ladder and brass rail, and the corner post; **not** the lanterns |
| `case-glass` | `stack` | Repair, and `choice` `archives-cases` / `archives-cases-glass` | The second style over the first, with the same books, ladder and rail |
| `rack` | `stack` | Cleanse | The scroll rack, full and without eyes |
| `furniture` | `stack` | Repair | Desk with lamp, chair, rug, door |
| `desk-ebony`, `desk-oak` | `over` | Repair, and that `choice` | Bought desks, with the lamp |
| `chair-green`, `chair-blue` | `over` | Repair, and that `choice` | Bought chairs |
| `lanterns` | `over` | Cleanse | All six, whole, unlit |
| `clutter` | `over` | not Clean | Fallen books and scrolls, loose pages, dust, cobwebs |
| `glow` | `over` | Cleanse | The six flames and their light, and a soft light from under the top of the display bay |
| `glow-desk` | `over` | Cleanse and Repair | The lamp's light |

There is no `full` layer. Finished and with nothing bought, the room shows `ruined, shell, case, rack, furniture, lanterns, glow, glow-desk`.

**Who owns what where things meet:** nothing of Repair lies inside the outline of a lantern or of the rack. The posts behind the lanterns are the same in the ruin. The outline of built-in and rack against the stone is the same in the ruin; if A2 must break it, that place becomes a piece of the stone's tint.

### Places

In room px; cameras in view units (1 unit = 4.25 px). From the concept, tried with the real pieces' sizes against the rules of `builtRooms.test.js`, all of which they pass. A1 measures them again on the final picture.

| Spot, in the order of `spots` | Name | Foot or center | Scale | `free` | Camera |
|---|---|---|---|---|---|
| `floor-4` | Before the right cupboards | (1990, 1060) | 0.7 | 190 x 190 | `right` |
| `floor-6` | Before the rug | (1360, 1330) | 0.7 | 180 x 160 | `front` |
| `floor-3` | Before the left cupboards | (739, 1056) | 0.7 | 190 x 190 | `left` |
| `floor-1` | By the door | (317, 1140) | 0.7 | 190 x 190 | `left` |
| `floor-2` | Left of the rug | (591, 1246) | 0.7 | 190 x 190 | `left` |
| `floor-5` | Before the scroll rack | (2165, 1250) | 0.7 | 190 x 190 | `right` |
| `ledge-1` | Left on the ledge | (676, 713) | 0.7 | 150 x 160 | `shelves-left` |
| `ledge-2` | Right on the ledge | (1732, 713) | 0.7 | 150 x 160 | `shelves-right` |
| `bay` | In the display bay | (1360, 692) | 0.9 | 260 x 220 | `bay` |
| `wall-1` | Left wall, outside | (200, 500) | 0.75 | 176 x 230 | `left-wall` |
| `wall-2` | Left wall, by the corner | (395, 385) | 0.7 | 156 x 212 | `left-wall` |
| `wall-3` | Above the scrolls, by the corner | (2356, 335), `flip` | 0.6 | 134 x 182 | `right-wall` |
| `wall-4` | Above the scrolls, outside | (2520, 428), `flip` | 0.6 | 134 x 182 | `right-wall` |

Kinds: `wall-*` are `wall`, all others `floor`. **All ten wall pieces fit all four wall spots.** What a wall piece cannot do is hang on the long wall (my call 7) or stand on the ledge. The ledge and the bay hold familiars and standing atmosphere pieces.

**Paint order** (`objects`): the four wall spots, `bay`, `ledge-1`, `ledge-2`, `nature`, `floor-3`, `floor-4`, `floor-1`, candle and cup on the desk, reader and skins, candle and cup on the floor, `floor-2`, `floor-5`, `brazier`, `floor-6`. Back to front, by the foot.

**Cameras:** `room` [320, 180, 1]; `reading` [350, 245, 1.9]; `floor` [320, 220, 1.3]; `repairs` [320, 180, 1.15]; `rack` [480, 180, 2]; `cases` [320, 134, 1.35]; `desk` [345, 260, 2.2]; `bay` [320, 140, 2.4]; `shelves-left` [165, 140, 2.2]; `shelves-right` [408, 140, 2.2]; `left` [146, 232, 2.2]; `right` [494, 232, 2.2]; `front` [320, 262, 2.2]; `left-wall` [128, 112, 2.5]; `right-wall` [512, 112, 2.5].

| Step | Camera | Pin | Outline |
|---|---|---|---|
| Clean | `floor` | 124.7, 227.1 | `30.6,264.7 98.8,214.1 200.0,214.1 200.0,296.5 442.4,296.5 442.4,214.1 501.2,220.0 607.1,272.9 519.3,323.8 120.5,323.8` |
| Repair | `repairs` | 320, 76.9 | `112.9,40.0 503.5,40.0 503.5,212.9 440.0,212.9 440.0,294.1 202.4,294.1 202.4,212.9 103.5,212.9 103.5,164.7 112.9,164.7` |
| Cleanse | `rack` | 548.2, 164.7 | `505.9,84.7 529.4,84.7 617.6,131.8 617.6,270.6 602.4,270.6 505.9,217.6` |

Each outline is at least 44 px both ways at 320 px; the rack's has under 2 px to spare in width.

**The reader** sits in the chair, feet at about (1626, 1162), inside (1560, 940) to (1700, 1215).

| Atmosphere | Here | Before Repair |
|---|---|---|
| The Cozy Hearth | The low brazier right of the rug, 215 px tall, foot (1900, 1325) | the same |
| The Candlight Study | Candle on the desk, foot (1270, 1050) | On the rug right of the chair, foot (1790, 1190) |
| The Herbalist's Nook | Cup on the desk, foot (1190, 1055) | Beside the candle, foot (1835, 1200) |
| The Soaking in Nature | Ferns and ivy (M5), one picture pair for both styles and all states | the same |
| The Soundscape Spire, The Wanderer's Path, The Excavation | While selected: where the player put it, or else the first free spot, `floor-4` | the same |
| Head in the Clouds | Not shown (`without`) | |

Brazier, candle and cup are cut again in code from the Cursed Tome's sources. The floor pair uses `sameFile`, as in the hall.

**Selecting places (M8).** With The Soundscape Spire selected, the gramophone goes to the first free spot of kind `floor` in the order above, unless the player has put it somewhere already. Ledge and bay are of that kind too, so they follow when the floor is full. This is shared code and comes with `fix-spire`; the room only gives the order.

### Decorating

| Group | Name | Choices | Price | Opens | Camera |
|---|---|---|---|---|---|
| `archives-walls` | Stone | Painted stone (free); `-light-grey` Light grey `#867d74`; `-dark-grey` Dark grey `#4a4a4a`; `-red` Red `#7a3730`; `-wine` Wine `#4d3131` | 40 each | always | whole room |
| `archives-wood` | Wood | Dark walnut (free) `#4a2a20`; `-mahogany` Oxblood mahogany `#6e2f2a`; `-green` Dark green paint `#2f4a38`; `-oak` Pale oak `#a98459` | 60 each | Repair | `cases` |
| `archives-cases` | Bookcases | Carved arches (free) `#4a2a20`; `-glass` Glass doors `#8fa3a6` | 80 | Repair | `cases` |
| `archives-desk` | Desk | Walnut (free) `#6b4029`; `-ebony` Black wood `#2b2625`; `-oak` Pale oak `#a98459` | 60 each | Repair | `desk` |
| `archives-chair` | Chair | Red leather (free) `#8a1f2b`; `-green` Green leather `#2f5a40`; `-blue` Blue velvet `#2f456f` | 60 each | Repair | `desk` |

`lockedText`, in order from wood: "Shore up the shelves to choose the wood.", "… to choose the bookcases.", "… to choose the desk.", "… to choose the chair.", each with the same beginning. Prices compare with the hall (stone 60, styles 80): stone is cheaper because little of it is bare, desk and chair because each is one small thing. Everything together costs 660 points; in the hall it is 560.

`archives-cases`, `-desk` and `-chair` have `swaps: true`. The tints:

```json
"tints": {
    "archives-walls": { "blend": "stone", "always": "stone-walls", "maskPrefix": "stone-", "pieces": ["shell"] },
    "archives-wood": { "blend": "stone", "always": "wood-frame", "maskPrefix": "wood-", "pieces": ["case-glass", "rack"] }
}
```

`wood-frame` is the finished built-in with ladder and corner post. Since wood opens with Repair, it needs no ruined form. `wood-rack-ruined` is the dark rack's wood; `wood-case-glass-ruined` is empty. **What a color leaves alone:** books, scrolls, brass, lanterns, cobwebs, desk and door.

**What style times color costs:** one picture and two small masks, whatever the number of woods; drawn one by one, four woods in two styles would be eight pictures of about 140 KB. `dodge` and `multiply` come from the export: plan 3's formula, but for each channel, because walnut is not gray. My try-out measured lit walnut as (63, 42, 32); pale oak then needs 2.7, 3.1 and 2.8 times as much light.

### Load weight

Measured on the concept pictures at the hall's quality, or taken from the hall's files:

| | KB |
|---|---|
| `ruined` (433 at quality 86, 345 at 82) | 400 |
| `case` 140, `rack` 55, `furniture` 40, `shell` 80, `lanterns` 10, `clutter` 125, `glow` 85, `glow-desk` 25 | 560 |
| **Arrival, in every state** | **960** |
| Reader and one skin 32, all fixed things 125, masks 65 | 222 |
| Dearest styles: case 150, desk 20, chair 15 | 185 |
| Thirteen heaviest pieces (nine standing 228, four hanging 262) | 490 |
| **Worst case** | **about 1860** |

The hall's worst case is 1731. **Loading on demand is not forced,** but the room misses the aim of 1800 by about 60 KB, which the maintainer accepted (M7). Hidden `clutter` and the carved case under the glass one are about 265 KB of that; loading on demand stays in issue #234 and would save them. A4 measures. Above 1150 on arrival or 1950 in the worst case: first lower the quality of `ruined` and the cases to 80; still above, stop and ask the coordinator, and on-demand loading becomes a task of its own before Task 3.

---

## The art

**What exists:** in `C:/Users/tierr/AppData/Roaming/orca/chat-scratch/25fc43c97345a3833be10169f4f3056c/archives/concepts/round3/`: `w2-2-restored.png` and `w2-4-ruined.png`, 2720 x 1530, 0 px apart in 18 places. My try-outs lie in `.../archives/plan-probe/`: `woods.jpg` (three woods), `walls.jpg` (all ten wall pieces), `probe.py`, `geometry.mjs`.

| Task | New pictures, retries included |
|---|---|
| A1. Corner and rack, cupboards, ladder and bay, in close-ups | 5 |
| A2. Swept ruin 5, clutter 3, two quest cards 3 | 11 |
| A3. Glass bookcases 4, desks 3, chairs 3, reader 3, plants 2 | 15 |
| A4. Layers and masks | 0 |
| **Together** | **31, about $1.55 at $0.05 each. Stop and ask at 34 ($1.70)** |

The three concept rounds used 24 pictures, about $1.20, and are not counted. Without the second bookcase style, desks and chairs it would be 21. On any refused or failed call: stop, do not retry, report.

**Upload folder `assets/images/neglected-archives/v1/`:**

| Files | Count | Budget, KB |
|---|---|---|
| `dark-ruined` | 1 | 400 |
| `dark-shell`, `-case`, `-rack`, `-furniture`, `-lanterns`, `-clutter`, `-glow`, `-glow-desk` | 8 | 620 |
| `dark-case-glass`, `-desk-ebony`, `-desk-oak`, `-chair-green`, `-chair-blue` | 5 | 240 |
| `stone-walls`, `stone-shell`, `stone-shell-ruined`, `wood-frame`, `wood-case-glass`, `wood-case-glass-ruined`, `wood-rack`, `wood-rack-ruined` | 8 | 80 |
| `reader`, `reader-shadow`, six `skin-<tone>` | 8 | 100 |
| `brazier`, `candle`, `tea`, `nature`, each with `-shadow` | 8 | 150 |
| **Together** | **38** | **1590** |

Also in `other-quests/`: `card-face-restoration-declutter-neglected-archives.png` and `card-face-restoration-repair-neglected-archives.png`, 848 x 1264, at most 1.4 MB each. Cleanse's card is online with its right name. **Map pieces do not change:** `libraryMap.json` has room 7 locked, ruined and restored already.

### Task A1: The finished room, and proof that wood takes color

**Files:** Create `scripts/heart-art/room_art.py`, `cut_neglected_archives.py`; modify `prompts.py`. Picture: `source/neglected-archives/restored.png`.

**Interfaces — Produces:** `room_art.py`, with the general helpers in the hall's versions: `low`, `changed`, `light`, `over`, `keyed`, `shape`, `zone`, `box_of`, `percent(box, size)`, `save`, `stone_colors`, `tint_colors(lit_rgb, colors)` (per channel), `thing_parts`, `reader_objects()`, `TONES`, `save_masks`, `sizes`. Each takes the room's size and folder as an argument, not from a global. `cut_neglected_archives.py` exports `W, H, SPOTS, FREE, SCALES`.

- [ ] `room_art.py`: copy, do not move. **The scripts of the Cursed Tome and the hall stay untouched:** their output is online and cannot be proven equal. The Archives' scripts import from `room_art` only. Test it by making one picture that the hall's export also makes (`candle`) in a scratch folder (`HALL_OUT`): equal bytes.
- [ ] **Wood first, before any picture is bought,** in code on `w2-2-restored.png`: a careful mask of the built-in, rack and ladder, without books, scrolls, brass and lanterns; the light taken out as in the hall's `cold_room`. Sheet: three woods, whole at 390 px wide and the rack at 200%. Accept when no scroll, book or lantern changes color and the grain shows.
- [ ] **If a wood fails:** (1) a darker oak, `#8a6844`; (2) drop that color; (3) if the masks themselves fail, tint only the built-in's posts, cornice and cupboards and leave the rack walnut. Tell the coordinator; the maintainer chooses. Never one picture for each color and style.
- [ ] The finished room, by close-ups laid back into the concept, as in plan 3's round 22. Mend: the rack joined as in M3; the row of cupboards broken up by two open niches with scroll boxes or by drawers; the ladder at the right end of the last bay, covering at most a third of its books, its foot clear of `floor-4`; the back of the bay at least one step lighter; the empty pigeonholes mostly filled. Nothing else moves.
- [ ] Measure every spot, as `cut_hall_of_whispers.py spots` does, on drawn px: every wall piece at least 6 px clear of cornice, arch, built-in and rack, two neighbors apart; the darkest standing piece (the raven) readable in the bay at 390 px. If the corner bracket reaches `wall-3`, move that spot up to 30 px right, or ask.
- [ ] Commit: `feat(art): the finished Neglected Archives, and shared helpers for room art`.

**Accept when:** the five flaws are gone by eye, at 390 px and at 100%. **The maintainer says yes to the room and the woods before A2 starts:** every other picture is an edit of this one.

### Task A2: The ruin, the clutter and the cards

**Files:** Create `ruin_neglected_archives.py`; modify `prompts.py`.

- [ ] The swept ruin, an edit of `restored.png`. **More ruined than `w2-4`:** at least five of the 16 shelves given way, one bay nearly empty, two cupboard doors off, the brass rail bent, the ladder broken, the desk split, the chair torn but its seat sound and level, the rug torn inside its own outline, the rack dark and half empty with two pairs of eyes, lanterns with broken glass on sound posts, cracks in the left wall and floor. No writing on any page.
- [ ] No warm light anywhere. Cracks stay off the wall spots and the rack.
- [ ] Clutter: books, scrolls, pages and webs; nothing on a spot, on the seat, over the eyes or over a lantern. One heap of scrolls lies before the rack, because Clean's text names it.
- [ ] Alignment ruined against restored: 0 to 1 px in 18 places.
- [ ] The two cards in the style of the wing's, names in code from real letters.
- [ ] Sheet: finished, swept, cluttered; **Cleanse alone over the cluttered ruin**; the two cards.
- [ ] Commit: `feat(art): the archives in ruins`.

**Accept when:** each step makes a difference you can see at 390 px, and the maintainer says yes to the sheet.

### Task A3: Styles, reader and plants

**Files:** Create `try_neglected_archives.py`; modify `prompts.py`.

- [ ] **Glass bookcases** (M4), drawn into close-ups of the finished room. The script compares both styles: same outline against stone and floor (at most 1 px), same shelves, and **at least 99% of `wood-frame` is wood in the new style too.** Repair small misses in code.
- [ ] **Desks:** black wood and pale oak. Each has its own shape of leg and panel, not only a color, inside the walnut desk's outline plus painted rug and floor. The top keeps its height and the lamp is laid back px for px. Nothing right of x = 1493.
- [ ] **Chairs:** green leather and blue velvet, each with its own back and legs; seat height and the arms' inner edges as in the red one; nothing left of x = 1493.
- [ ] **The reader,** in the red chair, whole, hands and face clear for the skin tones; then tried in all three chairs and in the torn one.
- [ ] **Plants** (M5), off both ledge spots, the bay and all wall spots, readable on all four woods.
- [ ] Brazier, candle and cup in code at their places, with glow and steam clear of the reader's face.
- [ ] Sheet: two styles x four woods; three desks x three chairs; the reader in four chairs; every atmosphere before and after Repair; thirteen pieces in thirteen spots.
- [ ] Commit: `feat(art): the archives' choices, reader and plants`.

**Accept when:** the maintainer says yes to the sheet, and to each bought style in particular.

### Task A4: Layers, masks and export

**Files:** Create `export_neglected_archives.py`; modify `README.md` (the room's section, the upload table's row, the files table).

**Interfaces — Produces:** the 38 files in `neglected-archives/export/`, and `neglected-archives/measured.json` with **only what is measured:** `layers`, `figures`, `masks`, `effects` in the data file's own form, and `colors` (`dodge` and `multiply` by item id). **Not** a second copy of the room's file: no texts, palette, cameras, spots or prices.

- [ ] Every light is out in the layers under the colors. `glow` and `glow-desk` bring it back.
- [ ] Sheet of all eight mixes with painted stone and walnut, red and pale oak, light grey and green: 24 pictures. Then the glass style on all four woods, with Cleanse done and not done.
- [ ] On pale oak the glow layers must not darken the wood: in the finished room no px within 120 px of a flame is darker with `glow` than without it. `shine()` was measured on dark wood; raise its color and lower its opacity there if it fails.
- [ ] No seam between the finished stack and `restored.png` at 200%; no rim on red stone beside green wood, where two masks meet on one line of ink.
- [ ] `check`: exactly the 38 files, each budget, arrival and worst case as in "Load weight", picture sizes against their boxes, and **the data file of the checkout equals `measured.json`** in those four fields and the colors.
- [ ] Commit: `feat(art): the Neglected Archives in layers`.

**Accept when:** nothing is doubled, floating or missing in any mix; budgets hold; a second person has looked at every picture.

**The reviewer should try:** Cleanse alone at 200% where lanterns meet broken shelves; oak at the ladder's rungs and the lattice; a blue chair beside an oak desk.

---

### Task 1: The room, its steps and old saves

**Files:** see the table; `.gitignore` gets `/assets/images/neglected-archives/` **first**. Tests: `neglectedArchives.test.js`, `neglectedArchivesProjects.test.js`, `roomFacts.js`.

**Interfaces — Produces:** `neglectedArchivesRoom` from `data.js`; key `"7"`, section `neglected-archives`; the layer, figure, spot and camera names above. Boxes start as rectangles around the concept's things; Task 3 replaces them. In this task leave out `case-glass`, the desks, the chairs, `archives-wood`, `archives-walls` and their masks (`tints` and `masks` are `{}`), and give `ROOM_FACTS` only the 25 files that remain.

- [ ] `ROOM_FACTS[7]`: `folder: 'neglected-archives/v1'`, `finished: ['ruined', 'shell', 'case', 'rack', 'furniture', 'lanterns', 'glow', 'glow-desk']`, and the files. Run `builtRooms.test.js`: FAIL, room 7 is in no file.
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
- [ ] Failing tests in `neglectedArchives.test.js`: `the eight mixes show exactly the layers in the plan's table, in either order`; `Cleanse alone shows ruined, rack, lanterns, clutter and glow`; `the reader has a seat in all eight mixes, and candle and cup one place each`; `spots begins with floor-4 and floor-6, the reading camera shows the free space of both, and the bay is last`; `a room, a spot and a group this code does not know survive a load, a change and a save, and the schema version is 26`.
- [ ] Write projects, data file, registration and the tab include (title "📜 The Neglected Archives", `back="Back to the map"`). Palette: the hall's, value for value. Generate. All pass; `validate-data` 0 errors; **no other test changed** but the move of helpers.
- [ ] Browser, at 320 x 568: `the longest prompt is whole on the project's row and on the quest card, active and finished, and nothing is wider than the page`. Look at all three by eye and keep screenshots for the maintainer. If it looks crowded, report; do not shorten the prompt.
- [ ] `built-rooms.spec.js` passes for room 7 on both projects.
- [ ] Commits: `test(restoration): helpers for the Shadow Quarter's old saves`, then `feat(rooms): the Neglected Archives and its three steps`.

**Accept when:** the texts equal the table, character by character, and the shared suites pass without an entry in `KNOWN`.

**The reviewer should try:** a save with Cleanse done and the magnifying glass on the Heart's wall, before and after; pressing room 7 on the map in each state; a browser with the old page finishing a Clean quest.

### Task 2: Five things to choose

**Files:** `decorConfig.js`, `neglectedArchivesRoom.json`, `roomFacts.js`, `decorRules.test.js`, `neglectedArchives.test.js`, `e2e/neglected-archives.spec.js`, `EXTENDING-THE-CODEBASE.md` (the `tints` row: `stone` also serves dark wood, for each channel).

**Interfaces — Consumes:** Task 1's names. **Produces:** the five groups and 12 items of "Decorating", the two tints, and all 38 files in `ROOM_FACTS`. Until A4 the `stone` values of walls are the hall's; those of wood come from `plan-probe`: mahogany `#6d1b3d` / `#ffffff`, green `#006e6d` / `#beffff`, oak `#a0aea3` / `#ffffff`.

- [ ] Failing tests: the five groups with names, prices and rules as tabled; and

```js
test('every wood lies on both bookcase styles, with the masks that are right for it', () => {
    const masksOf = (choice, repairs) => viewOf({ repairs, look: { [WOOD]: findItem('archives-wood-oak') }, choices: { [CASES]: choice } })
        .tints.find(({ group }) => group === WOOD).masks;
    expect(masksOf('original', [REPAIR])).toEqual(['wood-frame', 'wood-case-glass-ruined', 'wood-rack-ruined']);
    expect(masksOf('archives-cases-glass', [REPAIR, CLEANSE])).toEqual(['wood-frame', 'wood-case-glass', 'wood-rack']);
});
test('the bookcases lie under the wood color; desks, chairs and lanterns above it', () => {
    expect(room.stack).toEqual(expect.arrayContaining(['case', 'case-glass', 'rack']));
    expect(room.over).toEqual(expect.arrayContaining(['desk-ebony', 'desk-oak', 'chair-green', 'chair-blue', 'lanterns']));
});
test('before Repair nothing bought shows but the stone, in any mix', () => { /* each group in use and owned, each mix without REPAIR */ });
test('a desk and a chair are chosen apart: all nine pairs show their own two layers', () => { /* 3 x 3 choices, exact layers */ });
```

- [ ] Add groups, layers, `shows`, tints and masks. Jest and `validate-data` pass.
- [ ] Browser: `buy a wood, then the glass doors, then another wood, and reload: both stay`; `with the picture of the glass doors failing, the carved case stays in the chosen wood`; `while it is slow, the carved case stays` (answer that one file late).
- [ ] Decorate at 390 x 650, 320 x 568 and 1280 x 800, all five groups open: every item and Buy button reachable with the picture in sight; no name cut off; trying an item in the last group does not move what is under the finger. The list is about 1600 px long, against 1100 in the hall. If that feels too long, report it; folding groups is a shared change and not in this plan.
- [ ] Commit: `feat(rooms): stone, wood, bookcases, desk and chair for the Archives`.

**Accept when:** no shared runtime file changed.

**The reviewer should try:** quick taps through four woods and back; a wood in use on a device that lacks the glass doors; 660 points spent to zero.

### Task 3: Real art, atmospheres and things

**Files:** `neglectedArchivesRoom.json`, `decorConfig.js` (`stone` values), `neglectedArchives.test.js`, `e2e/neglected-archives.spec.js`.

**Interfaces — Consumes:** `measured.json` and the accepted files of A4; `fix-spire`'s rule.

- [ ] Put the measured boxes, effects and colors into the data; `export_neglected_archives.py check` then passes against this checkout. Correct spots, pins and cameras by eye. The shared suites pass, without `KNOWN`.
- [ ] Browser: `each atmosphere thing that the player put on the floor, the ledge or the bay shows there while it is selected, goes when it is not, and comes back to the same spot`; `an item hangs left, moves to above the scrolls and is mirrored there`; `a familiar in the bay is still where it was in the Heart`; `candle and cup stand on the rug before Repair and on the desk after it`; `selecting the gramophone in an empty room puts it in floor-4, where it is seen during the sprint; with floor-4 taken, in floor-6; the bay stays empty`.
- [ ] By eye on the real page: eight mixes; five stones; four woods on both styles; nine pairs of desk and chair; the reader in four chairs with six skin tones; every spot full and empty; every atmosphere before and after Repair; 1280 x 800, 390 x 844, 390 x 650, 320 x 568.
- [ ] Measure arrival (ruined, finished) and the worst case in the browser, against "Load weight".
- [ ] Commit: `feat(rooms): the Archives' pictures in place`.

**Accept when:** the coordinator and the maintainer have seen the page.

**The reviewer should try:** reading in the ruin with all atmospheres selected; a scale on `wall-4` above an oak rack; walking between four rooms during a sprint.

### Task 4: Online, docs and the whole branch

- [ ] Whole Jest suite, `validate-data` and the whole browser suite, against the baseline. Known to fail now and then: `heart-room.spec.js:839`, `heart-decorate.spec.js:629`, `place-panel.spec.js:214`, `shell.spec.js:224`, `sprint-entry.spec.js:416`.
- [ ] Docs: "Adding a room" where this room showed it wrong or unclear; the README's section and upload row. `AGENTS.md` names `*Room.json` since `room-dry`; check.
- [ ] **Independent review of the whole branch** with the five Review Focus points.
- [ ] **STOP. The coordinator asks the maintainer: may these files go online?** 38 files in `neglected-archives/v1/` and 2 new cards in `other-quests/`; nothing online is replaced. After a yes: the README's upload steps, from the main checkout with the default Docker project, each file once. Check each with a real download (GET, not HEAD), the eight masks also for `Access-Control-Allow-Origin`.
- [ ] The pull request's text: what a player sees; **room 7 and the hallway go back to ruins for who had finished Cleanse, and an item in its slot moves from the Heart to the Archives**; the wing is not paid twice; prices.
- [ ] Commit: `docs: the Neglected Archives`.

**Accept when:** every file answers online before the merge, and `git status` shows no picture.

---

## Follow-ups (add to issue #234)

**Carried over from plan 4, still open:** drop `full` from the Cursed Tome; load layers on demand; standing drawings of items; remove `card-back-wing-*.png` and, once unused, `heart/v1/` online.

**New:** fold the groups on Decorate if five feel long; lantern styles and rug colors; wall pieces drawn for a wall that faces the viewer, so that the long wall can hold some; a neutral name for the `stone` blend, now that it colors wood.

## Known limits

- Dark theme only. Books and scrolls are small on a phone; choosing a spot or reading zooms in.
- Wall pieces hang on the end walls only, and are smaller above the rack (0.6) than beside the door (0.75).
- While the second bookcase style is loading, its door frames can already have the chosen wood's color for a moment.
- Desk and door do not follow the wood color.
- Until Repair, only the stone can be chosen.

## What rooms 11 and 12 reuse

`room_art.py` and an export that writes only measurements; a color for any dark material; a style and a color on one object, by the rule of the same outline; `tests/helpers/shadowQuarter.js`. Room 11's project, "Restore the Protective Wards", will change for old saves as Cleanse does here.
