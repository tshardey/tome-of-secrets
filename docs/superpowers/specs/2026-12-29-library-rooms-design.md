# Rooms of the library: a sound, things you place, and the first new room

**Status:** approved by the maintainer 2026-12-29
**Follows:** `2026-12-26-heart-of-the-library-design.md` (the Heart room, sprints, decorating and the map, all built). Read it first; this document only says what is new.
**Art:** never committed. Concept pictures and the worker's reports are in the maintainer's scratch folder (`cursed-tome-concepts/`, rounds 1 to 3, `display1/`, `display2/`); sources for final art will live in the git-ignored `.superpowers/heart-of-the-library/` like the rest. Scripts and prompts go in `scripts/heart-art/`.

Items marked *(my call)* were not stated by the maintainer. They are collected at the end.

## Why

The Heart of the Library is a room you restore, read in and decorate, and the map now leads into it. The maintainer wants the rest of the library to work the same way, and wants what a player owns to be seen:

- "I would like each room in the shadow quarter to be enterable similar to the heart of the library. Where it's got a room design, you can do sprints in there and each restoration project impacts the visuals of the rooms."
- Items and familiars "just sit as part of the inventory. I would like to be able to actually slot them into the room or wing where they are unlocked."
- A sound at the end of a sprint, "for when the phone screen goes to sleep to signal that you're done so you can focus."

This is three pieces of work. They are designed together because the second and third depend on each other, and built in the order given at the end.

## Goals

1. A sprint that ends makes itself heard, softly, also when the phone's screen is asleep.
2. A player chooses which of their familiars and atmosphere props stand in a room, and can hang an item on its wall.
3. One new room, **the Cursed Tome** (room 4, the Shadow Quarter), can be entered from the map, restored in three visible steps, read in and decorated. It sets the pattern for the other rooms.

## Non-goals for this version

- The other four Shadow Quarter rooms, and every other wing's rooms. They follow once this one is right. What is already decided about them is written down below so it is not lost.
- Drawings for all 43 items. The first build uses the ten already drawn; the rest come in later batches.
- A light theme for the Cursed Tome *(my call)*.
- Notifications. "The phone and computer combinations are too many."
- Any change to how sprints, points or atmospheres work.

## Anti-goals (failure even if it works)

- A sound that goes on like an alarm.
- A room that fills itself with things the player did not choose.
- A familiar or item that can only be shown in one room. "Any familiar should be able to go in any room", because the thematic choice "might not fit with their build for the month."
- More than one slot opened per room. "Limiting one slot opening to room is going to be essential for balance."
- Art that loses an item's character when it is redrawn for a room: "I want to get a good pattern going for converting it while still keeping the character."
- Another publisher's art given to the image generator, traced or copied. The maintainer's statue reference was described in words only.
- Art in the repository.

## The design

### 1. The sound at the end of a sprint

- **What you hear:** "A soft repeating sound that stops after maybe 10s or can be stopped. I don't want it to continue forever like an alarm." It repeats for about ten seconds and stops by itself. Any press that ends or acknowledges the sprint stops it at once.
- **How it survives a sleeping screen:** a browser pauses a page when the phone sleeps, so a timer cannot start a sound at the right moment. The maintainer chose this way around it: **one audio track as long as the sprint, silent until its end, with the chime at the end.** It starts with the press that starts the sprint, since browsers only allow sound after a press.
- **Where it must work:** a Windows PC, an iPad and two Android phones (the maintainer and their partner). The iPad is the one to watch.
- **A test comes first.** Before anything is designed around it, a throwaway page is tried on those devices: does the chime come at the right time with the screen asleep, after 5, 25 and 60 minutes; what shows on the lock screen; what happens when the sprint is ended early, the tab is closed, a second tab is open, music is already playing, or the phone is on silent. If the silent track fails on a device, the answer comes back to the maintainer before more is built.
- **Off switch and volume:** a setting to turn the sound off, remembered on the device *(my call)*. Volume is the device's own.
- **Each room may have its own sound later.** The Heart gets the first. "Maybe when we get there we play a different sound when it finishes."
- **The sound file** is short, made or licensed for this project, and small enough to commit; it is not art in the sense of the rule above *(my call; the maintainer may prefer it hosted like the pictures)*.

### 2. Things you place in a room

**The rule the maintainer gave.** A familiar is "bound to the slot that they are in, unless they are equipped. So for instance if I have the tome bound cat equipped it would follow me from room to room, but if I had it in the adoption slot in the heart of the library then it would stay there."

The game already has both ideas: equipped items, and the passive slots that restoration projects open (`passiveFamiliarSlots`, `passiveItemSlots`), where an item gives its passive bonus. An item is never both at once. This design gives those slots a place and a picture; it does not change their bonuses.

**A slot belongs to a room.** Each restoration project that opens a slot is tied to one room (see section 3 for the Shadow Quarter). What is put in that slot is shown in that room and nowhere else. The Heart's own projects are tied to the Heart.

**Floor spots.** Each room has about five floor spots, laid out to suit it: "The spots don't all have to be directly around the reader, they can be adapted to each room." They are "a pick what is displayed": the player chooses, and nothing fills a spot by itself. (Since 2027-01-01, by the maintainer: a selected atmosphere without a place in the room takes the first free floor spot.) What can stand in a spot:

- the familiar in that room's own slot;
- any equipped familiar, which shows in whichever room you are in;
- the prop of an active atmosphere.

**Wall display.** A room with an item slot has "a blank spot" on a wall. The item in that room's slot hangs or stands there.

**One drawing per thing, and it brings its own furniture.** Rooms are painted with their spots empty.

- Familiars: "the stand should probably be removed from the drawing and then the raven should be drawn on a stand." The moth is "drawn with a table with a lamp or something attracting it." The Pocket Dragon is "a dog sized dragon, in the art it is sitting on a telescope." Birds go on stands by default.
- Items: "a display shelf or wall art... clothing or wearable items can be either put on a bust or for instance the cloak could be wall mounted. Wearables and non-wearables can be displayed."
- Any familiar fits any familiar slot and any floor spot; any item, wearable or not, fits any display spot.

**Sizes, decided from the concept sheets.** Familiars are shown at 70% of the size they were first drawn at, the raven at about 60%. Each room's reader is drawn to fit that room's chair: in the Cursed Tome "the chair is the right size but the reader needs to be a bit bigger."

**The ten pieces already drawn** (concept quality; final versions follow the same recipe): Raven Familiar on a stand, Tome-Bound Cat on a stack of tomes, Mystical Moth with table and lamp, Garden Gnome (the Heart's, kept), Pocket Dragon on its telescope, Gilded Painting (redrawn with its card's curved gold frame), Detective's Magnifying Glass and Warding Candle on a shelf, Cloak of the Story-Weaver on wall hooks, The Reveler's Mask on a bust. The recipe is in `display1/REPORT.md`: each piece is drawn alone on a flat color from its card and a piece of the room, then cut, toned, inked and shadowed in code.

**A thing without a drawing yet** can still be put in a slot, as today; it simply is not shown, and the choosing screen says so *(my call)*.

**Where you choose:** on the room's Decorate screen, beside the colors *(my call)*.

**The Heart changes to match.** It gets floor spots and a display spot like any room. Its cat, moth, gnome and painting stop being fixed to one place and become ordinary pieces. The gramophone "can go off to the side more and doesn't have to be right next to the chair or could go on the other side"; the concept sheet puts it on the other side of the booth by the hearth, moves the suitcase to the front right and shifts the green armchair slightly. Only two of the Heart's spots are in sight in the zoomed reading view; the builder says which.

**What a player sees on the day this ships.** Nothing they own disappears. Whatever the Heart shows today for their save is placed in spots for them once, and from then on they choose *(my call)*.

### 3. The Cursed Tome, the first new room

**Entering.** A press on the room on the map shows its details as today; from there, and from its restoration projects, a button enters the room, the way the Heart is entered. Back returns to the map. The room is linkable.

> **Changed 2026-12-31, on the maintainer's wish:** once the room is open, one press on it on the map enters it, like the Heart. Its details are in the list below the map, under its wing.

**The look,** chosen over three concept rounds (direction B, round 3):

- "A sort of creepy necromancer lair." Creepy, not gory; a room to sit and read in.
- **Walls of dressed stone,** not wallpaper: "the walls shouldn't have wall paper and should be brick or stone that could have the colors changed in the decoration process." This holds for the whole series of rooms.
- **The tome** stands upright in a brass and glass case inside a gothic stone alcove on the back wall, behind low iron gates.
- **A hooded stone statue** on a plinth, a warden of the tome, our own design. No alchemy: "the beakers and what not on the table seem out of place."
- **Clutter the maintainer asked back:** "the raven skulls in the bookcases and the human skulls and candles on top", candles on the shelves, a stack of books with a skull on the floor, wall candles.
- A reading chair on a round rug with open floor around it, a glass cabinet, a bookcase, a door, a small gothic window.
- Same camera, size and painted hand as the Heart.

**Three steps, three layers.** Each step changes its own part of the picture, and the room can show any mix of them.

| Project | Cost | Gives | What changes |
|---|---|---|---|
| Declutter (new) | 20 blueprints | 60 XP, twice a monster's 30, "since you had to pay a cost for it" | "The room should be decluttered": rubble, toppled things, loose pages and cobwebs go |
| Repair the furniture (new) | 30 blueprints | $30 | "then the furniture repaired in separate visual steps": cabinet, bookcase, chair, statue |
| Seal the Cursed Vault (exists) | 40 blueprints | the room's familiar slot, as today | The case and gates are rebuilt, the candles lit, the curse stops leaking |

- **Any order:** "they can do them in any order they can afford."
- **A player who already sealed the vault** keeps the slot and finds "the tome case should be repaired but nothing else."
- Each new project needs a name, a description and a reading prompt in the voice of the existing ones. *(Left to the builder, for the maintainer to edit.)*
- The room's look on the map follows the map's existing rules; they do not change.

**Sprints.** "Same timer, points and atmospheres, just a different room." The timer takes "the color palette of the area", here the Shadow Quarter's greys and reds, "but nothing else should change." Atmospheres are reused; their props stand in floor spots. Reflavoring a prop for this wing is allowed but not required.

**Decorating.**

- **Wall colors:** light grey, dark grey, red and wine, from the wing's own palette ("it should align with the color palette established for the card images, for this wing"). The concept sheet's values: `#867d74`, `#4a4a4a`, `#7a3730`, `#4d3131`. The stone must still read as stone; the worker found that a mask with two flat layers does this where the Heart's single layer makes the greys look alike.
- **Choices of the room's own:** "different statue options or stained glass windows." The first build offers at least one alternative statue and one stained glass window *(my call on the number)*.
- Bought with sprint points, like the Heart's decorations *(my call)*.

**The other Shadow Quarter rooms,** for later:

| Room | Its slot comes from |
|---|---|
| The Shroud's Heart | Restore the Protective Wards (item slot) |
| The Hall of Whispers | Cleanse the Darkened Halls (item slot) |
| The Neglected Archives | a new project |
| The Mimic's Lair | a new project |

- Five slots for the wing, "one per room", where there are three today.
- Every room has the same ladder: "clean, repair furniture, plus one specific thing that unlocks the slot."
- "We might even be able to introduce items or familiars as rewards for ~1 room per wing, which you find while cleaning or repairing." For this wing that is the Neglected Archives: "a play off of the great mouse detective." Other ideas the maintainer listed: a snake, a gilded or painted skull, a suspense game "that looks awfully like clue but is not clue."

## Decided by the maintainer after the builder check (2026-12-29)

Where a line above says otherwise, this section wins.

1. **A room's steps open with the room, not with the wing.** "When it was geared towards quarters it made sense to lock the whole wing. I like the idea of being able to clean and repair the room when you unlock it. It makes more narrative sense." Declutter and Repair can be started as soon as the room is unlocked (the map's rule: one of its quests is in the tracker or finished), and the room can be entered from then on *(my call on entering)*. The step that opens the slot can be started once both of the room's encounters are completed, no longer waiting for the whole wing: "You can also do the slot quest if you've completed both encounters for a room. I think that makes the most sense." Wings whose rooms have no steps yet keep today's wing gate.
2. **Atmospheres have places of the room's own, and may also use floor spots.** "Fireplace should take up wall space, I could see gramophones living on shelves, they don't have to compete but could leverage the spots as well. I think having a few custom situated things for each room will help it feel more dynamic." So each room names a fixed place for the atmospheres that suit it (the Heart keeps its fire in the fireplace, candles on the sill and tea on the table; the Cursed Tome gets its own, for example the gramophone on a shelf and a hearth or brazier against a wall). An atmosphere with no fixed place in a room can be put in a floor spot, and one that is neither is not shown there. Which atmospheres get a fixed place in the Cursed Tome is left to the builder, at least three *(my call on the number)*.
3. **Equipped familiars are choices, not automatic.** "Equipped familiars are available as part of what to display." In any room, the list to pick from holds that room's slotted familiar, every equipped familiar, and the atmosphere props without a fixed place. An equipped familiar chosen in one room is not thereby shown in the next; each room remembers its own picks *(my call)*.
4. **Nothing waits for a repair.** "Should show equipped equipment and familiars even if the room isn't repaired." Equipped items can be displayed too, on the wall, as well as the item in the room's slot. Until a slot's own room is built, what is in that slot stays available to show in the Heart, so nothing a player sees today disappears *(my call, from "nothing they own disappears")*.
5. **The Heart gets a gallery wall.** "There is art on the walls in the Heart maybe it gets removed and turns into a sort of gallery wall for display stuff." The paintings painted into the Heart's walls come off, and that wall holds display pieces: the Heart keeps its four item slots and one familiar slot. "One slot per room" is for the new rooms.
6. **Every step counts toward the wing, and finishing a wing pays much more.** "All steps should count. The payout for completing the wing should be like $100 and 500xp since it would be hard to do. It should feel really rewarding, kind of like a mid-level level up." The Shadow Quarter's reward becomes 500 XP and $100 with the first build, since the Cursed Tome's two new steps already raise its bar; the other wings change when their rooms get steps *(my call on the timing)*. A save that already completed a wing keeps it and is not paid again *(my call)*.

## Constraints

- Everything in the first design's Constraints still holds: no art in the repository, uploads only after the maintainer's yes, the image generator's key never printed or written, Docker for tests and servers, feature branches and pull requests only.
- A save made before this ships must load and lose nothing. Slots already opened keep what is in them.
- The pictures are uploaded before the code that needs them is merged.
- Phones first: every piece and every room must read at phone width. The concept sheets showed the moth reading as a lamp and the magnifying glass unclear at that size; the final art must fix both or the maintainer accepts them.

## Testing

- **The sound:** the device test above, written down per device. In code: the track's length matches the sprint, an early end stops it, it never plays twice with two tabs, the off switch holds.
- **Placing:** a thing is never shown in two rooms, nor equipped and in a slot at once; a placed familiar stays when you leave; an equipped one follows; an empty spot draws nothing; old saves keep what they showed.
- **The room:** all eight mixes of the three steps draw the right layers; the player who sealed the vault before; any order; costs and rewards paid once; the timer's colors; each wall color; Back to the map.
- In the browser on a computer and a phone, as for the Heart.

## Suggested order

**Changed by the maintainer, 2026-12-29:** the sound is postponed ("the sound plan can be done at a later date"). Placing things and the Cursed Tome are built first; the sound follows, still starting with its device test.

1. **The sound:** the device test, then the build for the Heart. Small, and independent of the rest.
2. **Placing things, in the Heart,** with the ten pieces. This proves the spots, the choosing and the old saves before a second room exists.
3. **The Cursed Tome:** final art (layers, masks, reader, alternatives for decorating), then the room.

## Left to the builder

- How the Heart's room code is shared with a second room, and how a room's layers, spots and colors are stored.
- Where slots, spots and choices live in the save, and the migration.
- The exact spots in each room, starting from the concept sheets (`display2/3-spots-cursed-tome.jpg`, `4-spots-heart.jpg`).
- The sound's design within "soft, repeating, about ten seconds".
- Names, descriptions and prompts for the two new projects.
- How pull requests are split.

## What the code already gives (from the builder check)

- A slot already knows its project: each slot record holds `unlockedFrom: projectId`, and slot ids are `familiar-slot-<projectId>` and `item-slot-<projectId>`. Tying a slot to a room needs a project-to-room link in the data, not new save data.
- Restoration rewards today are only `passiveItemSlot`, `passiveFamiliarSlot` and `special` (`QuestController.processRestorationProjectReward`). The 60 XP and $30 need a new reward kind, paid as the wing reward is. The 60 is derived from the monster's 30 in `GAME_CONFIG`, not typed again.
- The Heart shows a piece today if its item is equipped or in any passive slot of any wing (`getEquippedOrDisplayedItemNames`).
- The Heart shows every chosen atmosphere at once, in fixed places (fire in the fireplace, candles on the sill, tea on the table).
- The Shadow Quarter's colors in `wings.json` are `#2C2C2C`, `#4A4A4A`, `#8B0000`.
- There is no sound code yet.

## Later ideas, not designed

The other rooms and wings; the remaining 33 drawings; a light theme for new rooms; a sound per room; reading time per book; more to buy; reader hair and outfits; the personal sanctum as a second room.

The first design's list also named "redrawing the atmospheric buff cards, which the maintainer finds plain." The maintainer does not find them plain ("They match the aesthetic of the other cards"); that line is withdrawn.

## My calls, to check while reading

- The Cursed Tome is built in the dark theme only.
- The sound has an off switch remembered on the device, and its file is committed.
- A thing with no drawing can still be slotted and is simply not shown.
- You choose what stands where on the room's Decorate screen.
- On the day this ships, what the Heart shows today is placed for the player once.
- The Cursed Tome's decorating starts with one alternative statue and one stained glass window, bought with sprint points.
- The remaining drawings come in later batches.
- A room can be entered once it is unlocked.
- At least three atmospheres get a fixed place in the Cursed Tome.
- Each room remembers its own picks; an equipped familiar is not carried into the next room's spots by itself.
- Things in slots of rooms not built yet can still be shown in the Heart.
- The Shadow Quarter's completion reward rises to 500 XP and $100 with the first build; a wing already completed is not paid again.
- The Cursed Tome's painted stone is the free wall color; the four others are bought with sprint points at the Heart's price for a color, and none waits for a restoration step.
