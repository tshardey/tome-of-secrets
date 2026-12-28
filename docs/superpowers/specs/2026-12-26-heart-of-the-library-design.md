# Heart of the Library: a room you restore, read in and decorate

**Status:** approved by the maintainer 2026-12-26
**Plans** (in `docs/superpowers/plans/`): stage 1, the room, `2026-12-26-heart-room-stage-1.md`; stage 2, sprints, `2026-12-27-heart-room-stage-2-sprints.md`; stage 3, decorating, `2026-12-27-heart-room-stage-3-decorating.md`; stage 4, the map, `2026-12-28-heart-room-stage-4-map.md`
**Date:** 2026-12-26
**Mockup:** `docs/superpowers/mockups/heart-of-the-library/index.html` (throwaway; how to run it is in `scripts/heart-art/README.md`; its map shows the old picture and is out of date)
**Art:** never committed. Sources and exported layers are in the git-ignored `.superpowers/heart-of-the-library/` in the maintainer's main checkout. Scripts and prompts are in `scripts/heart-art/`.

Items marked *(my call)* were not stated by the maintainer. They are collected at the end.

## Why

The maintainer has played Tome of Secrets consistently for about a year, but nothing in it is a reason to open it **every day**. Books take days to finish, and that is when the game pays. The library being restored is the heart of the story, yet it only appears as text cards and one map picture.

The model is *Spirit City: Lofi Sessions*: a cozy place you sit in while you do the real thing (reading), which earns points for time spent, which you spend on making the place yours.

**Success** is the maintainer opening it on ordinary reading days, starting a timer, and liking the room more each month. It is for their own use, not a product to sell.

## Goals

1. **Restoration you can see.** The Heart of the Library is a room that starts broken and is repaired piece by piece.
2. **A reading timer (sprint)** you use in the room, on the phone or the desktop.
3. **Atmospheres you can see.** This month's atmospheric buffs appear around the reader.
4. **Points for reading time**, spent on decorating the room.
5. **A clickable library map** that shows progress and lets you enter rooms that are open.
6. **Dark and light academia themes** for the room, dark by default.

## Non-goals for this version

- Interiors for any room except the Heart. The map shows the others and their progress only.
- Unlocking the 21 dungeon rooms or the other five wings in a new way. Today's rules stay.
- Wearables on the reader, hair, hood-down or other outfits.
- Moving furniture around. Decorating means choosing a look for a fixed piece.
- The personal sanctum as a room, music or sound, streaks, push notifications, a to-do list.
- Any change to XP, dollars, blueprints, quests or repair costs.
- Moving to Unity or Godot. It stays in the browser and reuses this codebase.

## Anti-goals (failure even if it works)

- **Sprint points touching money.** Dollars are the maintainer's real-money Fund. Points must never convert to dollars, XP or blueprints, or the other way round.
- **A second copy of a game rule.** Repairs, atmosphere days and payouts keep their one implementation (AGENTS.md, DRY).
- **Mixed art styles.** The room, reader, familiars and props must look drawn by one hand. No anime or Ghibli look. The older reward cards are not a style reference for things in the room.
- **A repair that looks the same before and after.** Every repair needs a clearly broken "before".
- **Nagging or guilt.** No streak to lose, no penalty for a short or missed day.
- **A reader who is white by default.** Skin tone is adjustable and starts at a mid brown.

## The design

### 1. The map

The Restoration section's banner picture and wing cards become one map you can click.

- **The picture is new top-down art** *(maintainer, 2026-12-28)*: one building seen from above, painted in the Heart room's style. The Heart is in the middle, a hallway runs around it, an entrance hall comes in from below, and the 21 dungeon rooms lie around it in wing blocks sharing walls (the "Ring" layout).
- **Each dungeon room has three looks, each with its own art:** **locked** (the ruined art in gray, with a lock the page draws), **ruined** (unlocked, not yet cleared), and **restored** (as soon as that room is cleared). "Cleared" is `checkRoomCompletion`, and wing progress is `getWingProgress`; add no new rules. A room is unlocked once one of its quests is in the tracker or finished. A wing's own lock is something else: it opens only when all its rooms are cleared.
- **The Heart** is the one room you can enter and is highlighted. It looks ruined until all its repairs are finished and shown by the room, then restored. It is never locked.
- **The hallways** change too. Each piece of hallway belongs to one wing, and the entrance hall to the Heart. It is gray, without a lock icon, while every room of the wing is still locked; ruined once any of them is unlocked; restored when all are cleared. The entrance hall is ruined until the Heart is restored on the map, and never gray. Hallways are never clickable and have no name.
- The map and a list beside it replace the wing cards and the panel that slides over the page. Picking a room shows its name, wing, progress ("2 of 4 rooms cleared") and, on a computer, an enlarged view of its piece of the map; the dungeon cards are not used here. The map has no names painted on it: the name shows in a line above it when a room is pointed at or picked. The wing's restoration projects stay reachable from here: everything in today's wing detail panel (genres, rooms, projects, prompts, rewards, "Completed with") must still be available. Today a locked wing cannot be opened at all; on the map a locked wing or room shows its name and progress, and its projects stay hidden until it unlocks, as now.
- **On the phone** rooms are too small to tap, so the first tap zooms to the wing and the second picks a room. A "Whole library" button zooms out. Touch tablets work the same way; with a mouse the map does not zoom.
- Entering the Heart zooms into the map and fades into the room.
- The outlines come with the new art (`map-ring-rooms.json`) and are checked against `wings.json` and `dungeonRooms.json`. The mockup's `ROOMS` were traced over the old picture and are not used.

### 2. The room

An isometric grand hall: arched entrance doors, a built-in fireplace with a mirror, a round tufted booth with a table in front, a gothic window, a card catalog, a bookcase with a ladder, the front desk, a rug and a two-tier chandelier. **This layout and art are approved.** Match the mockup.

The room is a stack of pictures that line up exactly (section 8). A repair fades its layer in over the rundown picture.

| Restoration project (`restorationProjects.json`) | What changes in the room |
|---|---|
| `restore-grand-entrance` | The boarded doors |
| `repair-front-desk` | The collapsed desk |
| `create-cozy-nooks` | The torn booth, the bare table **and the ruined fireplace** |
| `restore-main-catalog` | The card catalog's broken drawers |
| `polish-grand-chandelier` | Wrecked, then whole but unlit, then its 15 candles light one by one |

The rest of the room improves with the number of repairs: **2** clean the floor and rug, **3** the walls, **4** the bookcase, **5** everything. The mockup's `renderHall()` is the reference, including the "dusty" and "clean" versions of a repaired piece that keep it from sitting in a bright patch on a filthy floor.

**Views.** The camera is the whole room, or a glide toward one part (`CAMS` in the mockup). The reading view must keep the fireplace, cat, table, gramophone and window candles in sight around the reader. The maintainer specifically likes this, so anything added later goes where that view can see it.

### 3. Repairs are still quests

The mockup repairs instantly for blueprints. **The real game does not change its rule:** a project is a quest you finish with a book, and blueprints are spent on completion.

- Selecting a broken piece (or its row in the list beside the room) shows the project: description, cost, what to read, and what it unlocks.
- Its button adds the restoration quest through the same code and checks as "Add to Quest Tracker" today (`createRestorationQuest`, `startProject`). Once that quest is active the button is replaced by "In progress" and a link to the quest *(my call; today it can be added twice)*.
- Completion stays where it is (`QuestController.handleRestorationProjectCompletion`). The room only listens. **Do not use `RestorationController.completeRestorationProject`**: it is an unused second path that finishes a project instantly, without a book.
- **The repair plays when you next see the room.** The room remembers which repairs it has shown (`roomDecor.shownRepairs`). On entry, each completed project not yet shown plays its repair, one after another in the order completed, with a **Skip** button *(my call)*.
- **This also covers an existing save.** On the first visit the room appears in ruins, and every repair already earned plays back *(my call)*. Nothing has to be earned again.

### 4. The reading sprint

**Set up:** choose 15, 25, 45 or 60 minutes (25 by default) any of this month's atmospheres and, **optionally, which book you are reading**, then **Start reading**. The last choices are remembered on that device.

- The book list is the library's current reads (`status: 'reading'`), with **No book** always offered. It starts on the last book used if that is still being read, otherwise on No book *(my call)*. With no current reads, the choice is hidden.
- The book changes nothing about points, atmospheres or rewards, and a sprint never changes the book: finishing one still goes through the normal Finished flow.

**Running:** the view glides to the booth, the reader appears with their book, the cat falls asleep if it lives here, and the screen shows only the clock and **End early**. There is no pause *(my call)*.

- The time left is worked out from the saved start time, never counted down, so a locked phone, a background tab or a reload cannot stall or lose it.
- The running sprint is stored on the device only, not in the cloud save. It survives a reload and shows on every section as a small clock that returns to the room *(my call)*.
- If the time ran out while the page was closed, the next visit shows the finished sprint and credits it in full.
- Only one sprint can run in a browser. A second tab shows the same one, and it can only be credited once.

**Finished:** minutes read, points earned, which atmospheres were logged and the book if there was one (it can still be added or changed here *(my call)*), then **Read again** or **Spend points**.

- **Points:** 1 per whole minute, plus 5 for finishing. Ending early keeps the minutes and loses only the 5. Under one minute earns and logs nothing.
- **When it ends:** the page title and the clock change. No sound or notification in this version *(my call)*: browsers cannot reliably alert from a locked phone, and a missed alert is worse than none.

**Where you start one:** the room, a **Start a reading sprint** action in the ＋ sheet, and a box near the top of Today *(my call)*.

### 5. Atmospheres

A sprint can log a day for the atmospheric buffs you used. This is the bridge between the two games, so it must not pay twice.

- The picker offers only buffs that are **Active** this month (drawn, or forced on by Grove Tender), matching the rule that only those pay. With none active it links to the draw decks.
- Finishing or ending early (after at least a minute) adds **one day** to each chosen buff, clamped to 31 like the stepper.
- **One sprint day per buff per calendar date.** Add `loggedOn: ['YYYY-MM-DD', …]` (local dates) to each entry in `atmosphericBuffs`. A sprint skips a buff whose list already has the sprint's date and says "Already logged today". One "last" date is not enough, because a sprint can be credited a day late.
- The **＋** stepper on Today and Environment also adds today's date, so tapping ＋ and then running a sprint does not count twice *(my call)*. ＋ itself stays unlimited, for catching up on missed days. **−** leaves the dates alone, so the worst case is one more tap on ＋, never a day paid twice.
- End of Month resets the count but keeps the dates. Dates older than about two months can be dropped.
- A sprint that crosses midnight counts for the day it **started**. If End of Month ran in between, it adds the day to the current count, and only if the buff is still Active *(my call)*.
- Today only `BuffController` adds days; the draw deck and End of Month also write this state. Put the "log a day" rule in one shared function that both the stepper and the sprint use.

**In the room:**

| Buff | Shown as | Art |
|---|---|---|
| The Cozy Hearth | A fire in the fireplace, with a glow on the tiles | Ready |
| The Candlight Study | Candles on the window sill | Ready |
| The Herbalist's Nook | A teapot on the booth table, steam | Ready |
| The Soundscape Spire | A gramophone, music notes | Ready |
| The Excavation | A broom, and a box with a feather duster and cloth | Ready |
| The Soaking in Nature | A potted fern and ivy | Ready |
| The Wanderer's Path | A travelling case, rolled map and walking stick | Ready |
| Head in the Clouds | A green armchair with a pillow and throw | Ready |
| *Items:* Garden Gnome, Mystical Moth, Gilded Painting | On the window sill, on the desk lamp, above the mirror | Ready |

- **Every atmosphere shows as soon as it is chosen, whatever has been repaired.** None waits for the reading nook or any other repair: having to repair the room before seeing your own atmospheres was confusing (maintainer, 2026-12-27; this replaces the first draft, where the fire and the tea needed the nook). So each atmosphere's picture must also look right over the rundown room, including the fire in the ruined fireplace and the tea on the bare table.
- All eight have art, so nothing is marked "No picture yet" (2026-12-27).
- The older room picture on Environment stays for now. All eight buffs and the item stickers (gnome, moth, painting) have art in the new room, so it can be removed in its own small PR once the new room has been used.

### 6. The reader and the cat

- **Reader:** shown during and just after a sprint, and while choosing a skin tone. Six tones: Deep, Umber, Brown (default), Tan, Honey, Fair. The picker is the first thing under Decorate and is free. The reader's size and cream hooded cloak are approved.
- **Cat:** this is the **Tome-Bound Cat** item. It appears when the player has it equipped or in a display or adoption slot (the same rule as today's sticker) **and** the reading nook is repaired, since it lies on the booth's blanket *(my call; the mockup used the chandelier repair instead)*. It lifts its head between sprints and sleeps while you read.
- Other familiars do not appear until they have art. The adoption slot the chandelier unlocks works as it does now.

### 7. Decorating

| Group | Free | Choices and price in points |
|---|---|---|
| Wallpaper (needs 3 repairs, when the walls are cleaned) | Original green | Midnight blue, Burgundy, Plum: 60 each |
| Rug (needs 2 repairs) | Persian red | Emerald, Sapphire: 40 each |
| Booth leather (needs the nook) | Original | Forest green, Navy, Aubergine: 50 each |

- Tapping an item shows it in the room at once, before buying. **Put it back** undoes the preview, and leaving the panel does too.
- Bought items are kept for good and switched freely.
- Prices live in one config next to `GAME_CONFIG`. Everything costs 410 points, about 14 full 25-minute sprints, so **new things to buy are the first follow-up**.
- The dark/light theme switch is free and affects only this room, not the site.

**Known problem to solve, not copy.** In the mockup, changing the wallpaper leaves patches of green, mostly **around the chandelier's candles, the bookcase and the doors**. The color goes on through a mask made by looking for green pixels, minus hand-drawn outlines of the furniture. Candlelight turns the paper near the flames too yellow to be found, and the outlines are looser than the furniture. The real room needs a better mask. *Suggestion:* compare the finished room with `grand-dark-shell.png` (the same hall with no furniture), so that wallpaper is whatever sits on the wall and matches the empty room, and handle the light around the flames separately. That picture is dark only, so check whether the light theme needs its own mask. The left wall changed after that picture was made, so the doors and fireplace need their own edges. *Checked for stage 3 (2026-12-27):* the comparison with the empty hall works, one set of masks serves both themes, and the wall beside a piece not yet repaired needs masks of its own.

**Accept when:** with each paid wallpaper on, in both themes, at 3, 4 and 5 repairs (the stages where it can be used) and in every zoom, no green paper is visible, and no color spills onto candles, frames, wood, stone or metal. Judge it by looking at screenshots, not only by a pixel count.

### 8. Art

- Every room picture is 2048 × 2048 and lines up at zero offset. Changes are made as **edits of the finished picture**, so everything else stays put, and code cuts out only what changed.
- Layers export to WebP. Positions are percentages printed by the export scripts. Put them in `roomThemes.json` or a sibling data file, not in code.
- Files go to the existing public bucket (`tome-of-secrets-images`) and load through `toCdnImageUrlIfConfigured`. `scripts/upload-images-to-supabase.mjs` can upload from a chosen folder. Only finished layers are uploaded, never sources.
- **Caching:** the bucket currently answers `Cache-Control: private, no-cache`, so pictures are checked again on every visit. Upload the room with a long cache time and a version in the path, such as `heart/v1/`. The upload script does not set a cache time yet, so add that first.
- **Size:** load one theme at a time (about 2 MB dark, 2.4 MB light, plus 0.3 MB of figures). The map is one WebP of the whole building in ruins (2048 × 1536, 0.53 MB) with small pieces laid over it, one per room and look: 45 files, 1.41 MB in all, of which a visit loads under 1 MB, and 12 or 14 more for the hallways. It replaces a 7.2 MB PNG.
- Color masks load from another site, which browsers allow only with CORS headers. The bucket sends them today; the site must fall back to the original wallpaper if a mask fails.
- **Who uploads:** it needs the maintainer's storage key and their local art, so it is a step for the maintainer (or an agent on their machine, with their yes) **before the first PR merges**.
- **If a picture fails to load** the room must stay usable: the project list, the timer and points work without any art.
- Each new picture costs about $0.05 to generate and needs the maintainer's yes first.

### 9. Saved data

The save version is 22 today. Each stage adds its own version for the fields it introduces, starting with **23** for the room (`theme` and `shownRepairs`), following `EXTENDING-THE-CODEBASE.md` (storage key, default, validator, migration, `StateAdapter` methods). Both keys sync like the others.

| Key | Shape | Notes |
|---|---|---|
| `readingSprints` | `[{ id, startedAt, plannedMinutes, minutes, finished, points, atmospheres: [buffId], bookId, bookTitle }]` | `bookId` and `bookTitle` are `null` with no book. The title is a copy, so the record still reads well if the book is deleted. Finished sprints only. Goes in `LARGE_STATE_KEYS`, since it grows. |
| `roomPurchases` | `[{ id, price, boughtAt }]` | `price` is what was paid. Its own key, not part of `roomDecor` as first drafted: it is stored beside `readingSprints`, so checking the balance and buying are one step (stage 3 plan, 2026-12-27). |
| `roomDecor` | `{ inUse: { walls, rug, booth }, theme, skinTone, shownRepairs: [projectId] }` | |
| `atmosphericBuffs[id].loggedOn` | `['YYYY-MM-DD']`, default `[]` | **`validateAtmosphericBuffs` drops unknown fields today, so it must learn this one.** |

- **The point balance is calculated, not stored:** points from all sprints minus prices paid. Nothing can drift, and later price changes do not rewrite history.
- **Two tabs must not lose anything.** `saveState` writes every key from that tab's memory, so an old tab would erase a sprint or purchase made in another. Treat these new keys like `bookTidy`: leave them out of that bulk save, and have their `StateAdapter` methods read the stored value and merge before writing. `atmosphericBuffs` has the same weakness today; fixing it is separate work.
- Two devices that both record a sprint before syncing collide on `readingSprints`. The normal rule applies (the cloud's copy wins, the other is kept as a backup). Losing a few points this way is acceptable *(my call)*.
- The running sprint and the last setup choices are device-only and are not part of the save.
- Unknown values (a removed wallpaper, a bad tone) fall back to the default and never delete purchases.

### 10. Using it without a mouse, or without motion

- Everything clickable in the picture is also a button in the list beside it, and works from the keyboard with visible focus.
- Repairs, a finished sprint and purchases are announced to screen readers. The clock is not read out every second.
- With `prefers-reduced-motion`, repairs, camera moves and flicker switch instantly.
- 44 px targets, the site's 768 px breakpoint, and the existing Dark Academia controls and fonts. On the phone the room stays pinned above the scrolling controls.

## Constraints

- Jekyll on GitHub Pages and plain JavaScript modules, using the existing controllers, `StateAdapter`, services, view models and pure renderers. No new framework or build step.
- No art in the repository, which is public.
- Feature branches and PRs. The maintainer merges.
- The mockup is a reference, not a base. Rebuild it in the site's patterns.

## Testing

- **Unit:** points and early endings; sprints with a book, without one and with a book deleted later; sprint recovery after a reload, after expiry and across midnight; crediting once with two tabs; one atmosphere day per date, together with the stepper; the balance; the room's layers for every combination of repairs; repairs waiting to be shown; validators and each save migration.
- **Browser (Playwright), phone and desktop:** start, reload mid-sprint and finish; preview, buy and undo; complete a restoration quest and see its repair play once; an existing save with all five done; both themes; pictures blocked.
- **By eye:** the wallpaper check in section 7.

## Suggested order

1. **The room**, read-only: layers, both themes, repairs from the real save, first-visit playback. Upload the art.
2. **Sprints:** timer, points, atmospheres, Today and ＋ entry points. *This is the daily reason to open it, so it should not slip.*
3. **Decorating**, with the wallpaper mask fixed.
4. **The clickable map.** Until then the room opens from the Heart's card in Restoration.

## Left to the builder

- Whether the room is its own section or lives inside Restoration, and its URL. It must be linkable, and Back must return to the map.
- Module names and boundaries, and how PRs are split.
- Exact timings and transitions, starting from the mockup's.
- How the map's pieces and outlines are stored.

## Later ideas, not designed

Reading time per book; more to buy; more familiars; reader hair and outfits, including equipped wearables; the personal sanctum as a second room; interiors for restored wings; a sound at the end of a sprint; redrawing the atmospheric buff cards, which the maintainer finds plain.

## Decided by the maintainer after the first draft

- A sprint can remember which book was read, and the choice can be skipped (2026-12-26).
- Atmospheres never wait for a repair before they show in the room (2026-12-27, section 5).
- Head in the Clouds is an armchair, turned about 52 degrees toward the round table and standing a little away from it (candidate D; the straight chair at 130% was chosen first and then replaced). The Mystical Moth may be larger than life, since it is magical, but must not dominate the room; it rests on the desk lamp. The Garden Gnome is the first, cuter one, in the middle of the window sill (2026-12-27).
- The library map gets new top-down art in the Ring layout, in the Heart room's painted style, instead of the old picture. The room art is finished as it is (2026-12-28, section 1).
- Three looks per room on the map, each with its own art: locked until one of the room's quests is in the tracker or finished, then ruined, and restored as soon as it is cleared, without waiting for its wing (2026-12-28).
- The Heart on the map is ruined until all its repairs are finished and shown, then restored; never locked (2026-12-28).
- The hallways change their look too, wing by wing: gray while all the wing's rooms are locked, ruined once any is unlocked, restored when all are cleared. The entrance hall follows the Heart and is never gray (2026-12-28).
- A picked room shows an enlarged piece of the map, not its dungeon card. No names are painted on the map. Touch tablets zoom to the wing first, as the phone does (2026-12-28).
- The map and a list beside it replace the wing cards and the wing panel. On a computer the map does not zoom; one tap on the Heart enters it, on the phone too (2026-12-28).

## My calls, to check while reading

1. An existing save starts in ruins on the first visit and plays back every repair already earned.
2. The cat appears when you hold the Tome-Bound Cat and the nook is repaired, not with the chandelier.
3. Only this month's Active buffs can be chosen for a sprint.
4. Tapping ＋ by hand counts as logging today, so a sprint will not add a second day.
5. No pause, no sound and no notification in this version.
6. The old Environment room stays for now, and is removed in its own small PR. (Four atmospheres had no picture in the first draft; all eight have one now.)
7. A project already in progress shows "In progress" instead of a second Start button.
8. Sprints can also start from Today and the ＋ sheet, and a small clock follows you to other sections.
9. A sprint across midnight counts for the day it started.
10. If two devices clash before syncing, a sprint's points may be lost, with a backup kept.
11. New wallpaper unlocks at 3 repairs, when the walls are cleaned. The rug (2 repairs) and booth leather (the nook) can come earlier.
12. The book choice starts on the last book used, and can be added or changed on the finished screen.
