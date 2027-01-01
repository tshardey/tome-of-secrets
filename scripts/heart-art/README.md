# Heart of the Library art

How the room's pictures were made, so more can be made the same way. **No art is committed.** It lives in `.superpowers/heart-of-the-library/` in the main checkout, which git and Jekyll both ignore:

- `source/`: generated pictures (PNG, about 150 MB). **This is the only copy inside this project, so back it up.**
- `hall/`: exported layers (WebP, about 5 MB), online as `heart/v1`, the set before the gallery wall
- `hall-v2/`: the same room with bare walls, online as `heart/v2`. See [The gallery wall](#the-gallery-wall).
- `hall-v3/`: the same with the whole arch around the doors, for `heart/v3`. See [The doors' arch](#the-doors-arch).
- `source/pieces/` and `pieces/export/`: the display pieces' pictures and their finished files. See [Display pieces](#display-pieces).
- `map/`: the library map, plans and candidates (PNG). Also the only copy. See [The library map](#the-library-map).
- `index.html`: a copy of the mockup, next to its art

## See the mockup

```
python -m http.server 8765 --bind 127.0.0.1 --directory .superpowers/heart-of-the-library
```

Then open http://127.0.0.1:8765/. If the copy is missing, take it from `docs/superpowers/mockups/heart-of-the-library/`; it needs `hall/` beside it.

## Files

| File | Makes |
|---|---|
| `blockout.py` | `blockout-grand.png`, a plan of the room to scale. No AI. |
| `prompts.py` | The prompts, in order, with the pictures each one needs |
| `export_hall.py` | Room layers for both themes, and the fire. Prints positions as percentages. |
| `export_masks.py` | The 14 masks that let Decorate color the wallpaper and the booth's leather, with contact sheets and a check. See [The color masks](#the-color-masks). |
| `export_gallery_wall.py` | `hall-v2/`: the room without its mirror and four frames, with a check. No AI. See [The gallery wall](#the-gallery-wall). |
| `export_arch.py` | `hall-v3/`: the room with the whole arch around its doors, with a check. No AI. See [The doors' arch](#the-doors-arch). |
| `export_figures.py` | Reader, six skin tones and both cats. Prints positions. **Never import from it:** it has no `__main__` guard, so an import runs the whole export and rewrites 13 files in `hall/`. |
| `export_atmospheres.py` | Fire, candles, tea and gramophone. Prints positions. |
| `export_nook_props.py` | The other four atmospheres, the gnome, moth and painting, and contact sheets. Prints positions. |
| `sketch_chair.py` | The armchair as plain blocks at a chosen angle, to draw over (round 13). No AI. |
| `export_pieces.py` | The 20 display pieces and their shadows, in `pieces/export/`, with their sizes and feet. See [Display pieces](#display-pieces). |
| `sketch_pieces.py` | The plans four of the Hall of Whispers' wall pieces start from: `plan-chart`, `plan-key`, `plan-medallion`, `plan-medallion2`, `plan-lantern`, `plan-chart2`. No AI. |
| `export_chair.py` | The turned armchairs, `clouds-angled-*`. Prints positions. |
| `finish_cursed_tome.py` | The Cursed Tome's finished room, from the concept and two close-ups, and its outline against the Heart's. No AI. See [The Cursed Tome](#the-cursed-tome). |
| `ruin_cursed_tome.py`, `try_cursed_tome.py` | The Cursed Tome's ruin, clutter and quest cards, and its choices and fixed things tried on their places. No AI. See [Ruin, clutter and choices](#ruin-clutter-and-choices-round-23). |
| `cut_cursed_tome.py`, `export_cursed_tome.py` | The Cursed Tome's outlines, and its layers, masks, things and JSON in `cursed-tome/`. No AI. See [Layers and masks](#layers-and-masks). |
| `cut_hall_of_whispers.py` | The Hall of Whispers' finished room, its thirteen spots, and a check of the wall spots. No AI. See [The Hall of Whispers](#the-hall-of-whispers). |
| `ruin_hall_of_whispers.py` | The hall's sketches for the generator, its ruin, its clutter and its four quest cards. No AI. |
| `try_hall_of_whispers.py` | The hall's bought styles, reader, fixed things and all thirteen spots on their places, with the checks. No AI. |
| `export_hall_of_whispers.py` | The hall in layers and masks, its reader and fixed things, `room.json`, and the check of the files, their budgets and the load weight. No AI. |
| `ivy_cursed_tome.py` | The Cursed Tome's ivy: its sketch, and cutting it out. No AI. See [The ivy](#the-ivy). |
| `sketch_map.py` | The library map's block plans, wall mask and room outlines, in `map/` (rounds 14 and 15). No AI. |
| `ring_map.py` | The steps between the generated pictures of the chosen map: closes doors, cuts out wings, pastes ruined wings and hallways back, cuts the hallway into pieces, measures the walls (rounds 16 and 17). No AI. |
| `export_map.py` | The map's pieces for the page, in `map/export/`, with a check. No AI. See [The chosen map](#round-16-the-chosen-map-restored-and-ruined). |
| `make_library_map_json.py` | `assets/data/libraryMap.json`, from `map/export/`. No AI. Its test is `test_make_library_map_json.py`. See [From the map art to the page](#from-the-map-art-to-the-page). |

The scripts need Python 3 with `numpy` and `pillow`. Run them **from the main checkout's root** (they use paths relative to it), for example `python scripts/heart-art/export_hall.py`. The export scripts overwrite the files in `hall/`; `sketch_chair.py` writes to `source/`, `sketch_map.py` to `map/`. `make_library_map_json.py` is the exception: it writes to the checkout it lies in, so run your feature branch's copy. **Do not run `export_hall.py` or `export_figures.py` just to try them:** their pictures are already online.

`prompts.py` only holds data: `prompt`, `reference_image`, `model` (`gemini-nano-banana-3`), size and shape. The maintainer's own image script reads it. Images cost about $0.05 each at 2K, so ask first.

## What works

1. **One finished picture, then edits of it.** Asked to change one thing and keep the rest, the model leaves everything else in place to the pixel. Measure this after each edit.
2. **To move or add something, sketch it on the real picture first.** Flat shapes in the right place are enough. The fireplace took one try this way, with the doors slid over in code.
3. **For the other versions, paste the new part into the old picture** (rundown, light) and ask the model to finish only that part.
4. **Draw figures and props into a close-up**, then cut out what changed. `booth-closeup-dark.png` is the 750 px square at (650, 640) of `academia-dark-grand.png`, enlarged to 2048. `fireplace-closeup.png` is the 600 px square at (380, 760) of `hall-fireplace-clean.png`.
5. **Use the room as the style reference** for anything in it. Copying the older reward cards came out too large and too cartoonish.
6. **Say what "broken" looks like**, piece by piece. Otherwise a repair barely shows.
7. **Always state a skin tone** when a prompt has a person.

`hall-fireplace-clean.png` is `hall-fireplace.png` with the floor planks by the doors mended (`mend_floor` in `export_hall.py`).

## The other four atmospheres and the item stickers

Rounds 11 and 12 in `prompts.py`: three pictures, one try each. Round 11 made two edits of `nook-closeup.png`: the 975 px square at (443, 530) of `hall-fireplace-clean.png`, which is what the reading camera shows. The older booth close-up has no fireplace, so it was no use here.

| Shown for | Object | File in `hall/` |
|---|---|---|
| The Excavation | Broom, and a box with a feather duster and cloth | `excavation` |
| The Soaking in Nature | Six hanging plants (`heart/v2`); a potted fern and ivy (`heart/v1`) | `nature` |
| The Wanderer's Path | Travelling case, rolled map and walking stick | `wanderer` |
| Head in the Clouds | Worn green wingback armchair, pillow and throw | `clouds` |
| Garden Gnome | Painted gnome with a seedling, in the middle of the window sill | `gnome` |
| Mystical Moth | Pale moth on the desk lamp's shade, with a little gold dust | `moth` |
| Gilded Painting | Mountain valley in a gilt frame, above the mirror | `painting` |

Each has a `-shadow` file. `export_nook_props.py` finds a prop by what plain darkening cannot explain, so shadows stay out of the cut-out. Brown parts on brown wood are marked by hand (`SOLID`).

Round 12 redrew the footstool (as an armchair), the gnome and the moth. The armchair and moth are used. The stone gnome was rejected, so the gnome is the round 11 one again. It was drawn into `nook-furnished.png`, the close-up with the reader, the cat and the other props already laid on, so the model could see what to stay clear of. That works better than describing the room it has. `MOVED` in the script sets the final size and place, which costs nothing.

The straight chair was first chosen at 130% of its drawn size, over 100% and 115% (at 115% the seated reader's head is level with the top of the back). The sizes are one picture with different position numbers. Round 13 replaced it, below. Other candidates are exported only when named: `clouds-chair-s` (100%), `clouds-chair-m` (115%), `clouds-ottoman` (the footstool) and `gnome-stone`.

Round 13 turned the chair toward the round table, as four candidates (`clouds-angled-a` to `-d`). **The maintainer chose D**: turned about 52 degrees and standing further from the table, which reads as placed on purpose. It is position `[37.408, 57.924, 11.122, 16.051]`, shadow `[36.088, 56.254, 13.573, 19.148]` (left, top, width, height, in percent of the room). `hall/clouds.webp` and `clouds-shadow.webp` are copies of `clouds-angled-d`; `export_nook_props.py clouds` would write the straight chair back over them, so copy D again after running it. The straight chair at 130% is kept as `clouds-chair-130.webp`, which `sketch_chair.py` reads for its swatch. D overlaps the cleaning props only when both of those buffs are active, which the maintainer accepted. **To set an angle, sketch it as solid blocks on the picture** and give the materials as a close crop. Shown the whole finished chair as well, the model copied its old angle. The drawn turn still comes out about 10 degrees short of the sketch.

The sill, the desk lamp and the floor are there in both the ruined and finished rooms, so nothing waits for a repair. The script also lays every prop over the ruined room (`contact-*-rundown-*.png`).

## Display pieces

Familiars, items and atmosphere props that a player can stand in any room. Each has `<id>.webp` and `<id>-shadow.webp`, both in the same box, named after its `id` in `allItems.json` or its atmosphere.

```bash
python <checkout>/scripts/heart-art/export_pieces.py                  # all 20, under a minute; from the main checkout's root
python <checkout>/scripts/heart-art/export_pieces.py mystical-moth    # only this one
```

It also needs `opencv-python-headless`. It prints each piece's `size` and `foot` in room px and stops with an error if a file is over 60 KB, all together are over 750 KB, magenta is left, or a glow or shadow is cut off by the box. `PIECES` at the top holds each piece's picture, height and foot. For a wall piece, the foot is the middle of what is seen.

**To make another piece**

1. Give the generator the item's card, for who or what it is, and `style-floor.png` or `style-wall.png`, for ink, color and camera only. Name the details that must stay.
2. Have it drawn alone and large on flat magenta, with heavy ink, matte color and light from the upper left, seen from above. No shadow and no glow: the script makes both.
3. For a wall piece, draw it for the left wall, whose lines rise to the right at 30 degrees. A mirrored copy works on the right wall. A new thing on a shelf starts from `plan-shelf-empty.png`, so every shelf is the same.
4. Add a line to `PIECES`. Look at it in both themes in a room 390 px wide: a floor piece is then only about 30 px tall.

**What worked in round 19** (7 pictures, about $0.35)

- **A plain, dark shape against a light one** is what a phone shows: dark wings against a lit lamp, a thick, dark ring around a pale lens. Upright on a base, the glass looked like a hand mirror, so its handle slants.
- **A block model fixes size and place at the first try, but its straight edges are copied too.** The moth's wings needed a second picture, an edit that only rounded them.
- **"Hang it flat" went too far:** `cloak-2` reads as a curtain. `cloak-3` starts from the first cloak and moves it to two hooks.
- **In code, without a new picture:** the painting's bent waist (`straighter`), a larger mask on a shorter post (`nearer`), the wall seen through the lens (`see_through`).

**Round 20** (3 pictures, about $0.15) redid two pieces after the maintainer saw them. The glass was too large and seemed to need a stand; now it is smaller, without clouds, and a dark fork holds its neck (`glass-3`). The moth was too straight on, and its lamp too modern.

- **To turn a thing, say what is not equal:** "not flat, not symmetrical", which wing is near and wide, which is far and narrow. That worked without a block model.
- **For two choices, edit the first picture.** `moth-5` is `moth-4` with another lamp. Because the moth is the same in both, `larger_moth` can tell it from the lamp and draw it 22 percent larger.
- **Glass on magenta turns pink inside,** where the key does not reach. `"amber"` takes it out.

The maintainer chose the oil lamp (`moth-4`); the lantern (`moth-5`) is only used to tell the moth from its lamp.

**New sizes on 2026-12-29,** in code only: the raven at 50 percent of its first size (was 60), the moth with its lamp at 80 percent of round 20's, and the dragon 12 percent larger on a telescope 12 percent smaller. `larger_dragon` cuts the dragon off along its claws and lets it grow from a point on the line where it meets the tube, so its claws stay on the tube. The maintainer chose all three sizes from a sheet.

**Upload only the 24 files of these twelve pieces,** and the 16 of [the eight below](#eight-more-for-the-hall-of-whispers). In `pieces/export/`, leave out `old-*`, `mystical-moth-lantern*`, `raven-familiar-45*`, `mystical-moth-80*` (the last is the same as `mystical-moth*`) and `the-crossroads-fox-no-sign*`.

The raven, the cat, the candle and the painting are round 18's pictures. The gnome, the gramophone and the suitcase are cut from the Heart's own files in `hall/`, with new shadows. The `plan-*.png` block models were drawn in code that is not kept, so back up `source/pieces/` too.

### Eight more, for the Hall of Whispers

`display_round_a4` in `prompts.py`: 16 pictures, about $0.80. The maintainer accepted all eight on 2026-12-31, the fox with its sign.

| Piece | Picture | Shown as |
|---|---|---|
| Star Navigator's Chart | `chart-2` | Between two rods, on a cord over one nail |
| Literary Medallion | `medallion-2` | On red velvet in a gilt frame |
| Key of the Archive | `key-1` | On a dark walnut plaque |
| Lantern of Foresight | `lantern-2` | On an iron wall bracket, lit |
| The Bookwyrm's Scale | `scale-1` | A balance with two dragon heads, on the shelf |
| The Crossroads Fox | `fox-2` | Walking, an arrow board in its mouth |
| Herb Dragon | `herb-dragon-2` | Sitting on the floor |
| Coffee Elemental | `coffee-3` | Rising from a cup |

- **A flat thing starts from its own card, laid on the wall in code** (`sketch_pieces.py`). Chart and key were right at the first try.
- **A round thing on a slanted wall looks tilted** (`medallion-1`). A frame around it explains the slant.
- **Along the wall is up to the right, out of the wall is down to the right.** In words the model mixed them up (`lantern-1`: the arm ran along the wall). A sketched bracket fixed it.
- **Loose sprigs and thin lines are dust on a phone** (`herb-dragon-1`). Ask for fewer, larger parts by number.
- **A smooth brown figure reads as a bare person** (`coffee-2`). Say what it is made of, and that it has no neck, chest or fingers.
- **A familiar is alive:** the maintainer turned down `fox-1`, at a signpost on a stone slab, as a statue. `fox-3` is the chosen fox without the board (`the-crossroads-fox-no-sign` in `CHOICES`), kept only for comparison.
- `"paws"` in `PIECES` gives each foot its own contact shadow, for legs with air between them.
- `"chains"` in `PIECES` takes the ground's pink out of gaps too small for the key.

**Upload these 16 files,** 0.33 MB, from `pieces/export/` to `pieces/v1/`: `<id>.webp` and `<id>-shadow.webp` of `star-navigators-chart`, `literary-medallion`, `key-of-the-archive`, `lantern-of-foresight`, `the-bookwyrms-scale`, `the-crossroads-fox`, `herb-dragon` and `coffee-elemental`. **Leave out** `the-crossroads-fox-no-sign*`, which was not chosen. The first chart and fox (`chart-1`, `fox-1`) were overwritten in the export and exist only in `source/pieces/`. The other 26 files of `pieces/v1/` are online already; do not send them again.

## The Cursed Tome

Room 4 of the Shadow Quarter. Its pictures lie in `source/cursed-tome/`; back it up with the rest of `source/`. `restored.png` is the finished room, and every later picture of the room is an edit of it (round 22, 2 pictures, about $0.10).

```bash
python <checkout>/scripts/heart-art/finish_cursed_tome.py plans     # plan-right.png and plan-left.png, to draw over; from the main checkout's root
python <checkout>/scripts/heart-art/finish_cursed_tome.py join      # restored.png, from concept.png, right-1.png and left-1.png
python <checkout>/scripts/heart-art/finish_cursed_tome.py measure   # the room's outline against the Heart's; fails above 2 px
```

- **Two close-ups instead of a new whole room.** Each change was sketched on the real picture, drawn once at almost three times the size, and only the changed parts were laid back. Everything else is still the concept's own pixels.
- **"Nearly black" was not enough:** the staff came out as gray as the wall. `join` darkens it, and also removes a gold mark that looked like a digit and two smudges on the floor.
- **Lay back the old places too,** not only the new ones: the statue moved, so a tight cut-out left its old crown and ring on the wall.
- **Measure the outline by its corners.** Comparing pieces of a straight edge is no use: they match anywhere along it.

### Ruin, clutter and choices (round 23)

`ruin_cursed_tome.py` runs in this order, with the pictures of round 23 in between: `plans`, `mend`, `ruin`, `clutter`, `cards`. `try_cursed_tome.py` then checks that nothing moved and that no clutter lies on a spot, and writes try-ons to `source/cursed-tome/tries/`.

| Picture | What it is |
|---|---|
| `ruined.png` | Broken but swept: `ruined-1`, mended in code, with the armless chair of `chair-ruined-1` |
| `cluttered.png` | `ruined.png` with the rubble, books and pages of `cluttered-2` and the webs of `webs-1` |
| `angel-4`, `glass-1`, `reader-1` | Close-ups of the finished room, at `STATUE`, `GLASS` and `CHAIR` |
| `brazier-1`, `gramophone-1`, `candle-cup-1` | On magenta, since they stand in the ruin and in the finished room |
| `card-face-restoration-*.png` | The two quest cards, 848 x 1264, 256 colors |

- **Do not sketch cobwebs.** The model keeps ruled lines ruled. Drawn from words alone they hang well.
- **The bought statue is a weeping angel.** The raven keeper (`keeper-1`) was dropped: too like the warden.
- **The angel's wings hide the warden's staff, ring and crown,** because its layer lies over the painted wall and cannot bring wall back. The check prints how much of the warden stays uncovered.
- **Sketch the shape you want, in the room's view.** Over flat, rough shapes the model drew an angel that looked at the viewer, with wings of its own size (`angel-1`, `angel-2`). Over smooth wings turned to the lower left (`plan_angel`) it kept outline and turn at once (`angel-3`); a second edit replaced the ruled feathers (`angel-4`).
- **Its wall shadow only adds to the warden's:** `angel_layers` takes the darkness that `angel-4` has more than the finished room.
- The candles in `ruined.png` stand exactly where the finished ones do: they are the unlit version.

### Layers and masks

```bash
python <checkout>/scripts/heart-art/cut_cursed_tome.py      # tries/cut-*.png, to judge the outlines and the light
python <checkout>/scripts/heart-art/export_cursed_tome.py   # cursed-tome/export/, pieces/ and room.json; about 90 s
```

The export fails when a size budget breaks. `room.json` holds the room's file, the three choices for `decorConfig.js` and the display piece.

**Do not copy `room.json` over the site's files.** `cursedTomeRoom.json` and the room's groups in `decorConfig.js` were adjusted by hand after the export.

- **Every candle is out in the layers under the wall color.** Flames and candlelight are layers of their own above it, so a red wall does not turn the light red, and Repair without the vault stays unlit.
- **A layer holds only what its step changes.** Elsewhere the ruin shows through, so two steps cannot disagree along an edge. `full` is made from the other layers, not from `restored.png`, so the room does not jump when the last step is done.
- **Only `shell`, `cabinet` and `statue` have masks of their own.** They change the outline of the wall: its holes, the cabinet's open door, the staff.
- **A mask spreads from both sides and meets on the ink** (`meet_on_ink`). Growing the wall alone leaked over the skulls.
- **Judge masks on wine, at 200% or more.** A gray rim that nobody sees on gray stone shows at once. Some of it was painted into the ruin; `no_rim` takes it away.
- **Masks must overlap** (`OVERLAP`). The browser scales and places each one on its own; where two only touched, a pale line showed at some sizes, though not at 1:1.
- **The angel's stone is 1.5 times as light as it was drawn** (`ANGEL`); its ink, plinth and candles are not. Give another number as the argument to try it.

### The ivy

The Soaking in Nature is a fixed thing here, as in the Heart: ivy under the carved frieze, `nature` and `nature-shadow`, one pair for every state and stone.

```bash
python <checkout>/scripts/heart-art/ivy_cursed_tome.py      # plan-ivy.png and style-ivy.png, for `ivy-1`; then run the export
```

- **Sketch it on the real room with magenta walls.** The ivy came back in the room's view and place, within 0.1 px, and one picture was enough. What must stay free (window, shelf, holes, the spot above the door) stands in the plan, so no leaf grew there.
- **On the wall the magenta says what is ivy; on the wood, the comparison with the plan without ivy does.**
- **The strands leave the cobwebs readable.** About a quarter of the threads near the ceiling lie behind leaves.
- Its color is `TONE`; where strands hang and how far is `STRANDS`, which needs a new picture.
- Saved at one px for one room px, as the layers are; twice as fine would break the budget.

## The Hall of Whispers

Room 1 of the Shadow Quarter, the first room that is not square: 2720 x 1530 px. Its pictures lie in `source/hall-of-whispers/`; back it up with the rest of `source/`. `restored.png` is the finished room, and every later picture of the room is an edit of it (16 pictures so far, about $0.80).

```bash
python <checkout>/scripts/heart-art/cut_hall_of_whispers.py plan      # keeper-plan.png, to edit; from the main checkout's root
python <checkout>/scripts/heart-art/cut_hall_of_whispers.py finish    # restored.png, from concept.png and keeper-1.png; about 10 seconds
python <checkout>/scripts/heart-art/cut_hall_of_whispers.py spots     # whether every wall piece fits at both spots of the left wall; fails if not
python <checkout>/scripts/heart-art/ruin_hall_of_whispers.py plans    # the sketches to draw over; then tone, ruin, clutter and cards, a few seconds each
python <checkout>/scripts/heart-art/try_hall_of_whispers.py           # tries/*.png and the checks, about 25 seconds; fails if a piece hides something
python <checkout>/scripts/heart-art/export_hall_of_whispers.py        # hall-of-whispers/export/ and room.json, about 25 seconds; then its checks
python <checkout>/scripts/heart-art/export_hall_of_whispers.py check  # the checks alone: a missing or extra file, budgets, load weight
```

- **The portraits came off in code.** The end walls are a regular grid: courses 57.22 px high, blocks 98 px wide, joints that rise by 0.583. Every hidden block is copied whole from another block of the same wall, so its seams fall into the joints. The wall's light is taken out before the copy and put back after it.
- **Keep the copies off the ink of the arch and of the wall's outer edge.** A few px of either come along as a stray line.
- **The right wall is the left one mirrored,** so the script turns the picture over and mends it the same way.
- **The keeper's arm is a close-up of 400 px,** and only the arm is laid back. The script stops if the close-up moved.
- **`spots` measures only the left wall;** the right wall's spots are its mirror image. It counts a piece's drawn px, without glow and shadow.
- **The ruin is one edit of the finished room,** so nothing moved: 0 px in 18 places. Two things were wrong in it. The altar was lit without a flame, which `tone` takes back with the even light of a concept picture; and the keeper had lost the wrong arm, so she was laid back whole and broken again in a close-up.
- **Take light only from where both pictures show the same thing.** Over a mirror or a bench that broke differently, the other picture's damage comes along as a dark smudge.
- **Cobwebs from words, stones from a sketch,** in one picture. `clutter` lays both back, but never on a spot, a mirror or a sconce. The webs low in the corners reached floor-1 and floor-2, so they are pushed together towards the corner.
- **A bought style lies on top of the free one, so what shows through it must be painted too:** wall where the gilded pinnacles stood, glass behind the new tracery, and floor and runner behind the iron bench. The floor's joints are drawn from the crossings around the bench; the floor is the same mirrored on the right.
- **The reader is told from the bench by comparing the close-up with the room.** Only the boots are too like the runner for that, and have an outline of their own (`LEGS`).
- **The moved project's card has a new last word made of its own letters:** S from "Shadow", t, a, k and s from the lower line, and an o opened on its right side for the c.
- **The brazier stands on the stone just before the runner,** 215 px tall, its foot at (1360, 1355). There only its narrow flame rises between the pieces at bench-2 and bench-3, 17 px from the nearest. The floor ends at y 1376, so it cannot come further forward. It is cut from the Cursed Tome's source, which is large enough for 870 px. The reading camera, [253, 228.5, 1.9], just holds the statues' heads and the brazier's feet.
- **The Soaking in Nature is climbing roses on iron trellises around both doors,** one picture drawn over a sketch (`plan-roses-right`) for the right door and mirrored for the left, as the walls are. One pair of files for every state and stone. The generator makes each bloom as large as its blot in the sketch: blots of 20 px gave red specks on the page, blots of 32 px give roses.
- **The trellises are lowered to 96 percent of their height** (`LOWER`), towards the floor, or leaves over the arch would touch a cloak at wall-1 or wall-4. The script fails under 6 px. They are saved at one px for a room px, like the layers; at two they would weigh 330 KB.
- **`HALL_OUT=<folder>` writes the export to another folder** of `heart-of-the-library/`, to look at it before the good one is replaced.
- **The room under the colors is the finished one in the ruin's light** (`cold_room`), so each layer meets the ruin without a seam. The glow layers bring the candlelight back.
- **Candlelight must also take blue away** (`shine`). Light that only adds turns the altar pink.
- **Outlines for the stone colors lie in the middle of the ink** (`ridges`), so no gray rim is left on red or wine. The five gilded frames are one drawing, so they vote px by px on one outline.
- **A bought frame has two layers.** The frame lies over the colors. The wall it lays bare (`mirrors-thorns-wall`, `mirrors-moons-wall`) lies under them with a mask of its own; in one layer that wall would stay gray on every color.
- **The statues need no mask of their own:** the keeper's outline is the same with and without her arm.

## Hanging plants

The Soaking in Nature moves from two pots on the floor to six hanging plants near the ceiling, three above the doors and three by the window, so that the floor by the hearth is free. `export_plants.py` makes them from one picture, `source/plants/plants-1.png` (round 21, about $0.05).

```bash
python <checkout>/scripts/heart-art/export_plants.py             # into source/plants/both/, about 25 seconds; from the main checkout's root
python <checkout>/scripts/heart-art/export_plants.py --take      # from there into hall-v2/, as nature and nature-shadow; then run export_arch.py
```

- **Four separate plants in one picture,** each on a straight chain. The script tells them apart, shortens the chains and hangs them where `PROPOSALS` says, so a plant can move without a new picture.
- **The iron brackets are drawn in code,** because the arm points the other way on the right wall, and a mirrored picture would have its light on the wrong side.
- **The leaves are 17 percent lighter than the pieces' tone** (`LIFT`). With the usual tone they sink into the green wallpaper on a phone.
- **All six are one picture pair,** so the scene still has one object. The shadow is saved at half the size, because it is soft anyway.
- `--take` keeps the potted plants as `source/plants/old-nature*.webp`. The new boxes are in `both/boxes.json` and belong in `heartRoom.json`.
- **Run `export_gallery_wall.py` before `--take`, never after:** it copies the potted plants from `hall/` into `hall-v2/` again.
- **Run `export_arch.py` after `--take`:** the page's set is `hall-v3/`, and that script fills it from `hall-v2/`. See [The doors' arch](#the-doors-arch).

## The gallery wall

Players hang their own things on the left wall, so the mirror and the four frames came off it on 2026-12-29. `export_gallery_wall.py` paints the paper behind them and writes `hall-v2/`, the complete set for `heart/v2`. It took no generated picture.

```bash
python <checkout>/scripts/heart-art/export_gallery_wall.py            # everything, about 1.5 minutes; from the main checkout's root
python <checkout>/scripts/heart-art/export_gallery_wall.py --check    # only the check; writes nothing
```

It also needs `opencv-python-headless`. It reads `source/` and `hall/`, changes neither, and writes the bare pictures to `source/gallery/`.

- **The paper comes from `grand-dark-shell.png`,** the same hall with nothing in it. Its damask lies exactly where the finished and the ruined rooms have theirs, so the pattern runs through.
- **Its tone comes from the edge.** The script measures how far the paper around a place differs from the shell's, and spreads that smoothly across the place, so no step is left. Averaging the paper nearby instead left the mirror's shape on the wall.
- **What hangs or stands in front is traced:** the ring, chain and crystals before the print, and the bust before the mirror. The print's cream is told from the grey crystals in the unlit picture, because candlelight makes both yellow.
- **`grand-dark-rundown.png` is older and has the doors where the mirror is.** Only its chandelier is used, so only the print comes off it.
- **The masks** are made by `export_masks.py`'s own functions, from the new pictures and without the frames' outlines.

Of the 73 files, 18 layers and 7 masks changed; the others are copied byte for byte. `painting`, `music` and `wanderer` are gone, because players place them now. The cat, the moth and the gnome keep their own places. **Do not run `export_hall.py` or `export_masks.py` for this set:** they would write the frames back into `hall/`, and `tint-rug` cannot be made again.

The check fails if a picture differs by even 1 outside the five places, if a file is missing, left over or more than 5% larger than before, if the folder is over 5.0 MB, or if a wallpaper color misses paper or lands on furniture.

**Left as it was in `v1`:** with a colored wallpaper and few repairs, a green streak by the plaster above the card catalog and a small tick at the lamp's last crystal; without the lamp's repair, a faint crystal on the wall and, in the light theme, a darker patch of wall around the lamp.

## The doors' arch

Until 2026-12-31 the finished doors lacked the outer stone and the ink on the upper right of their arch, up to 9 px wide, in both themes. When the doors were made smaller and slid along the wall for the fireplace, `OBJECTS["doors"]` in `export_hall.py` cut them out, and its straight lines ran through the stone. The ruined arch was drawn whole, but the finished wall was cut with the same outline and covered its edge.

```bash
python <checkout>/scripts/heart-art/export_arch.py            # hall-v3/ from hall-v2/, then the check; about 1.5 minutes; from the main checkout's root
python <checkout>/scripts/heart-art/export_arch.py --check    # only the check; writes nothing
python <checkout>/scripts/heart-art/export_arch.py --old      # the arch in hall-v2/; it must fail
```

- **The strip comes from the doors before the slide,** in `academia-dark-grand.png` and `grand-light.png`, moved with the formula of the slide. They lie within 0.3 px of today's.
- **Three outlines changed:** the picture's, the layers' (`WIDE`) and the finished room's masks' (`ARCH`). The ruined arch is a little narrower and keeps `M.ARCH`.
- **15 of the 73 files changed;** the others are copied byte for byte. The boxes in `heartRoom.json` are the same.
- **The order is `hall/`, then `hall-v2/`, then `hall-v3/`:** `export_gallery_wall.py` makes `hall-v2/` from `hall/`, `export_plants.py --take` puts the plants into `hall-v2/`, and `export_arch.py` runs last, after every change to `hall-v2/`. The scripts before it still make the cut arch.
- **Make no change in `hall-v3/` itself.** `export_arch.py` fills the whole folder anew from `hall-v2/`. It stops, and writes nothing, if a file there is not as it left it; `--overwrite` replaces such files. It knows its own files by `source/arch/made.json`.

## The library map

The map that was chosen is the Ring layout in candidate B's style, [finished in round 16](#round-16-the-chosen-map-restored-and-ruined), with [hallways that change](#round-17-hallways-that-change). The Restoration section of the character sheet draws it. [From the map art to the page](#from-the-map-art-to-the-page) says how a changed picture gets there. The map took four rounds, 14 to 17.

Round 14 made candidates for a new top-down map of the whole library: 11 pictures, about $0.55. **The maintainer liked B best.** The page shows each room as locked (the ruined art in grey, with a lock), ruined or restored, so every candidate keeps the same closed room shapes.

`sketch_map.py` draws the layout: the Heart in the middle, the 21 dungeon rooms around it by wing, 4:3 like the old map. The narrowest room is 6.5% of the map's width. It stops if its rooms are not those in `dungeonRooms.json` and `wings.json`. `map-rooms.json` holds each room's outline in percent. Like `ring_map.py`, it stops rather than replace a file unless it is given `--again`.

| Candidate | File in `map/` | Drawn over |
|---|---|---|
| A, inked battle map on parchment | `map-a2` (an edit of `map-a1`) | `map-plan.png` |
| B, painted by candlelight, like the Heart room | `map-b1` | `map-plan.png`, with `hall/dark-full.webp` for the style |
| C, architect's plan | `map-c2` | `map-plan-lines.png` |
| D, enamel emblems on a book cover (not top-down) | `map-d2` | `map-plan-empty.png` |

**What worked**

- **The block plan.** All 22 rooms came out in their places at the first try, in every style. The plan's outlines fit the drawn walls of B, except at the Glimmering Pools, whose rocky edge must be traced.
- **Describing rooms by place and content**, since the picture may hold no names.
- **Ruining one wing at a time**, from an enlarged crop (`map-b1-spire.png`), then pasting it back inside the rooms' outlines. The damage is plain even at phone size, and the walls stay whole.

**What did not**

- **The plan's look sets the style too.** Over colored furniture blocks, the architect's plan and the enamel cover both came out as paintings (`map-c1`, `map-d1`). Thin lines, or empty rooms, fixed that.
- **Ruining the whole map in one edit** (`map-b1-ruined`, `map-b1-ruined-2`, `map-a2-ruined`). Rooms and walls stay in place, but several rooms hardly change, and all three opened the wall between the Endless Corridor and the Hall of Whispers, even when told not to.
- Clocks get Roman numerals unless the prompt forbids numerals on the clock itself.

**How well ruined and restored line up:** every room's walls are within 0.7 px at 2336 px wide, and the measure itself can be 0.5 px off. In the wing ruined on its own, 99.6% or more of each room's wall edges stayed within 2 px. When pasting, let the mask include the floor in the doorways, or a strip of the restored floor shows there.

### Round 15: one building, with hallways

The maintainer liked B's painting best, but its separate rooms read strangely without hallways. Round 15 puts the same rooms in one building, in three layouts: 6 pictures, about $0.30, restored only. **The maintainer chose Ring.**

| Layout | Shape | File in `map/` | How it came out |
|---|---|---|---|
| `spine`, one long hallway through the Heart | 16:9 | `map-spine-2` (an edit of `map-spine-1`) | Closest to its plan: one extra door, two moved, three invented windows |
| `ring`, a hallway all round the Heart | 4:3 | `map-ring-2` | Every room right, five extra doors, the Heart too dim |
| `compact`, rooms wall to wall, three short halls | 4:3 | `map-compact-2` | Five extra doors, two missing, one that opens onto a gap in the building |

`LAYOUTS` in `sketch_map.py` holds the layouts. Each room is a cell between the middle lines of its walls, so two neighbors always share one wall. The script stops if rooms overlap, a door does not join two spaces, or a room cannot be reached from the Heart. Hallways belong to no room. `map-<layout>-rooms.json` holds rooms, hallways and doors in percent; **the doors are the plan's**, and the picture moved some.

- **A style reference brings its layout along.** With the whole of `map-b1.png` as the second picture, `map-compact-1` got half of round 14's rooms back and `map-ring-1` got extra doors. A crop of one room (`map-style-heart.png`, the box 803, 528, 1560, 1190 of `map-b1.png`, enlarged 2 times) gave the style without the layout.
- **Doors are the weak point.** The model adds some, even when the prompt counts them. Compare every picture with the plan's doors.
- **"The brightest room" in the prompt is not enough.** The Heart only became the brightest in a separate edit (`map-spine-2`), which left the other rooms as they were.

### Round 16: the chosen map, restored and ruined

9 pictures, about $0.45. The two finished maps, in `map/`, both 2336 x 1752:

- **`map-ring-4.png`, restored.** `ring_map.py` closed the five extra doors and two windows of `map-ring-2` by copying the wall beside them, so nothing else moved. The generator only relit the Heart (`map-ring-heart-gold`) and tidied the Shadow Quarter, which looked half ruined even when restored (`map-ring-shadow-tidy`).
- **`map-ring-ruined.png`, ruined.** Each wing was cut out enlarged, ruined on its own, and pasted back inside its rooms' outlines. Walls and doors are therefore the same pixels in both maps. Its hallways are still the restored ones; `map-ring-ruined-2.png` from round 17 has them ruined, and is the one the export uses. Heart's Gallery took a second try (`map-ring-gallery-ruined-2`), because its ballroom and tearoom still looked whole at phone size.

**What worked:** large damage reads on a phone (holes in the floor, a grey floor instead of a colored one, furniture on its side); cracks and cobwebs do not. Say "no light glows" and name each thing that must be out. The ruined Heart got `hall/dark-rundown.webp` as a second picture, for its decay only.

**To make the pieces again** (from the main checkout's root):

```bash
python <checkout>/scripts/heart-art/ring_map.py walls --again   # 1. from map-ring-2.png
python <checkout>/scripts/heart-art/ring_map.py gold --again    # 2. map-ring-4.png
python <checkout>/scripts/heart-art/ring_map.py ruin --again    # 3. map-ring-ruined.png, with each room's wall shift
python <checkout>/scripts/heart-art/ring_map.py halls --again   # 4. map-ring-ruined-2.png, with the hallways' wall shift
python <checkout>/scripts/heart-art/export_map.py --again       # 5. map/export/, then the check
python <checkout>/scripts/heart-art/export_map.py --check       # only the check; writes nothing
```

They also need `opencv-python-headless`. The pieces were exported with Pillow 13.0.0; another version may write other bytes for the same picture. `ring_map.py` stops rather than replace a picture, and `export_map.py` rather than replace an export, unless they are given `--again`.

**The pieces** are 57 WebP files (1.54 MB) made for a map 2048 px wide, and `map-ring-rooms.json`:

- `map-base.webp` is the whole map with every room and hallway ruined. It lies at the bottom, and is all a player sees if a piece fails to load.
- `room-<number>-restored.webp` and `room-<number>-ruined.webp`, with the numbers of `dungeonRooms.json`, and `room-heart-...`. Lay a piece over the base at its `box`. Its edge is soft, and it holds its own half of every doorway, up to the door leaf.
- `hall-<name>-restored.webp` and `hall-<name>-ruined.webp`, six hallway pieces. See [Round 17](#round-17-hallways-that-change).
- A locked room is its ruined piece in grey; the page draws the lock.
- **The JSON is the one to use,** not `map-ring-rooms.json` in `map/`, which is the block plan's. In this one the Heart, the Lost Garden and the Glimmering Pools are traced by hand, and the doors are where they are drawn. Three of the Heart's doors stayed off center, because at the plan's places they would open behind bookcases.

**The check** rebuilds the map from the base and the pieces: all restored, all ruined, and 20 random mixes. It compares them with the two maps: at most 0.2% of any room or hallway piece may differ, and at most 20 px in all the 3 px bands at the edges, where a seam would show. It also moves a room's piece and a hallway's piece by 4 px, swaps the two pictures of each, draws a white line around a room, and fails if it does not notice. And it fails if the hallway outlines overlap each other or a room, or leave a gap, or if any outline does not fit its pieces.

**What the scripts cannot make again** without the generator, so back them up: `map-ring-2.png`, `map-ring-heart-gold.png`, `map-ring-shadow-tidy.png`, the seven `map-ring-*-ruined*.png` pictures of single wings, and `map-ring-halls-ruined.png`.

### Round 17: hallways that change

1 picture, about $0.05. The maintainer wanted the hallways to change with the library, so each piece of hallway follows a wing: grey, ruined or restored. The entrance hall follows the Heart and is never grey.

| Piece | Where | Wing |
|---|---|---|
| `hall-north` | The ring's top side with both corners, down to a tear below the corner lamps | `scholarly-archives` |
| `hall-east` | The ring's right side | `hearts-gallery` |
| `hall-west` | The ring's left side and the side hall to the Spire | `innovation-spire` |
| `hall-south-west` | The bottom side with its left corner, up to the entrance hall | `enchanted-realm` |
| `hall-south-east` | The bottom side with its right corner, from the entrance hall | `shadow-quarter` |
| `hall-entrance` | The entrance hall and the bottom side it meets, down to the steps | `heart-of-library` |

`HALLS` in `ring_map.py` holds the outlines. The outdoor steps belong to no piece and never change.

**The joints are torn** (2026-12-29, in code: no new picture). Where two pieces meet, `TEARS` in `ring_map.py` holds one ragged line from wall to wall, and both outlines use it. So there is no gap and no overlap, whatever the two states. To change a tear, move its points and run steps 5 and 6 under [Round 16](#round-16-the-chosen-map-restored-and-ruined): the 12 hallway pictures and their outlines and boxes in `libraryMap.json` change, the base and the rooms do not. Keep the points inside the hallway and away from the lamps.

- **All hallways in one picture:** `ring_map.py hallcut` cuts them out, `map-ring-halls-ruined` ruins them, and `ring_map.py halls` pastes only the floor back. The walls had not moved (0.12 px or less).
- **Fixed in code, not with another picture:** the dusty floor came out paler than the ruined rooms, warm patches were left where lamps had glowed, and one lamp too many was drawn. `quiet` in `ring_map.py` does this.
- **Stacking:** the rooms in any order, then the hallway pieces in the JSON's order. A hallway piece is solid up to the tear and fades out over the next 2 px, on its neighbor's side. So two pieces in the same state show no line, and two in different states meet in a sharp, torn edge. (Until 2026-12-29 the cuts were straight, with a fade of 7 px.)
- **Doorways:** the hallway piece holds the floor on its side of a door, the room holds the other side, and the door leaf between them is the base's.

### From the map art to the page

The page reads two things: the pictures, from the folder in `imageBase`, and `assets/data/libraryMap.json`, which says where each one lies. **Never edit that file by hand:** `make_library_map_json.py` makes it from the art's `map-ring-rooms.json`, turning percent into pixels.

To bring a changed picture to the page, start with the change in `map/` in the main checkout and a feature branch in `<checkout>`:

1. **Make the pieces and check them,** with the commands under [Round 16](#round-16-the-chosen-map-restored-and-ruined). After a change to one picture, run only the steps that come after it.
2. **Name a new folder.** Once a folder is online, never change a picture in it: browsers keep it for a year. Set `IMAGE_BASE` in `make_library_map_json.py` to `assets/images/library-map/v2/`, and change `library-map/v1` in the tests (`grep -rn "library-map/v1" tests scripts --include=*.js --include=*.py`).
3. **Fill it** from the root of `<checkout>`. `assets/images/library-map/` is ignored by git. The whole set goes in, all 57 files, because the page has one folder for all of them:

   ```bash
   mkdir -p assets/images/library-map/v2
   cp <main checkout>/.superpowers/heart-of-the-library/map/export/*.webp assets/images/library-map/v2/
   ```

4. **Make the data file,** even if only the folder's name changed. The script stops, and writes nothing, if a room's name or wing is not the game's, a picture is missing, or a picture's size is not its box:

   ```bash
   python scripts/heart-art/make_library_map_json.py <main checkout>/.superpowers/heart-of-the-library/map/export
   python -B scripts/heart-art/test_make_library_map_json.py
   docker compose run --rm dev node ../scripts/generate-data.js
   docker compose run --rm dev npm run validate-data
   ```

5. **Look at it on the page,** at phone and computer width: all locked, all restored, and a mix. `validate-data` does not look at the pictures.
6. **Upload the folder before the merge,** as in [Put the pictures online](#put-the-pictures-online), with `DIR=library-map/v2` and `FROM=map/export`. Begin at its step 1: step 3 above filled the folder in `<checkout>`, and the upload reads the main checkout's. It is public, so it is the maintainer's to run or approve.

The 57 files are:

| Files | Number |
|---|---|
| `map-base` | 1 |
| `room-1` to `room-21`, each `-ruined` and `-restored` | 42 |
| `room-heart-ruined`, `room-heart-restored` | 2 |
| `hall-north`, `hall-east`, `hall-west`, `hall-south-west`, `hall-south-east`, `hall-entrance`, each `-ruined` and `-restored` | 12 |

The page never loads `room-heart-ruined`, since the base already shows the Heart in ruins, but the script that makes the data file asks for it. What the page does with the pictures is in `project-docs/EXTENDING-THE-CODEBASE.md`, under "The library map".

**A new dungeon room needs new map art,** and so does a renamed one or one that changes wing. The rooms and their outlines are in `sketch_map.py` and `ring_map.py`, and a place for the room has to be drawn with the generator.

## Light must not carry its background

The first fire, candles, tea and gramophone had bits of the room they were drawn in around them, which showed in the other theme or in the ruined room. `export_atmospheres.py` cuts them again: ink edges are traced by hand, and glow is saved as a warm color with only as much opacity as it needs (`light`). Look at anything that glows over both themes, ruined and finished.

The seven files this changed (`fire`, `candle`, `tea`, `music` and the last three's `-shadow` files) are online in their cleaned-up form, so they need no `v2`.

## Put the pictures online

The site loads pictures from the public bucket, at the path in `imageBase`: `assets/images/heart/v3/` is `heart/v3/` in the bucket. **Uploading is public, so it is the maintainer's to run or approve.** Do it before merging anything that needs the pictures.

| Folder | `imageBase` is in | Filled from | Files | Online since |
|---|---|---|---|---|
| `heart/v3` | `heartRoom.json` | `hall-v3/`, all of it | 73, 4.9 MB | 2026-12-31 |
| `heart/v2` | nothing | `hall-v2/`, all of it | 73, 4.9 MB | 2026-12-29 |
| `pieces/v1` | `displayPieces.json` | `pieces/export/`, two for each piece; `the-excavation` from `cursed-tome/pieces/` | 42, 0.8 MB | 2026-12-29; `the-excavation` (2 files) 2026-12-31; [the eight for the hall](#eight-more-for-the-hall-of-whispers) (16 files) by 2027-01-01 |
| `cursed-tome/v1` | `cursedTomeRoom.json` | `cursed-tome/export/`, all of it | 39, 2.1 MB | 2026-12-31 |
| `hall-of-whispers/v1` | `hallOfWhispersRoom.json` | `hall-of-whispers/export/`, all of it | 38, 1.4 MB | 2027-01-01 |
| `library-map/v1` | `libraryMap.json` | `map/export/`, see [The library map](#the-library-map) | 57 | 2026-12-29 |
| `heart/v1` | nothing | `hall/`, without what was not chosen | 79, 5.0 MB | 2026-12-27 and 28 |

**Every published folder stays online for good,** `heart/v1` and `heart/v2` too: a page opened before a change still asks for the old one.

**The steps below are for one new folder at a time.** Set `DIR` to the folder in the bucket and `FROM` to where its pictures are made, and run the steps in the same shell (bash), from the main checkout's root. A new room is one more row in the table, and its folder one more line in `.gitignore`. For example, for a room that is not online yet:

```bash
DIR=neglected-archives/v1
FROM=neglected-archives/export
CDN=$(sed -n 's/^images_cdn_base: *"\(.*\)".*/\1/p' _config.supabase.yml | tr -d '\r')

# Says STOP, and is false, unless DIR is a folder such as "room/v1" that git ignores and that has none of these files online.
is_new() {
  [[ "$DIR" =~ ^[a-z-]+/v[0-9]+$ ]] || { echo "STOP: DIR must look like neglected-archives/v1"; return 1; }
  git check-ignore -q "assets/images/$DIR/x.webp" || { echo "STOP: git does not ignore assets/images/$DIR"; return 1; }
  local f code files=(.superpowers/heart-of-the-library/"${FROM:-FROM-is-not-set}"/*.webp)
  [ -e "${files[0]}" ] || { echo "STOP: no pictures in FROM"; return 1; }
  for f in "${files[@]}"; do
    code=$(curl -s -o /dev/null -w '%{http_code}' "$CDN/$DIR/${f##*/}")
    # 400 is the bucket's answer for a file that is not there.
    [ "$code" = 400 ] || [ "$code" = 404 ] || { echo "STOP: $DIR/${f##*/} is online, or the bucket did not answer ($code)"; return 1; }
  done
}
```

### 1. Fill the folder, in the main checkout

The upload comes before the merge, so the main checkout does not have the new room's line of `.gitignore` yet. Git must ignore the folder there too: `echo "/assets/images/${DIR%%/*}/" >> .git/info/exclude` does it for this computer only, and commits nothing.

```bash
is_new && mkdir -p "assets/images/$DIR" \
  && cp ".superpowers/heart-of-the-library/$FROM"/*.webp "assets/images/$DIR/" \
  && ls "assets/images/$DIR" | wc -l   # the number for the table
```

After a STOP, nothing is copied. Do not go on to step 2.

The pieces (`DIR=pieces/v1`) are copied another way, because `pieces/export/` also holds what was not chosen, and new pieces join a folder that is online. Instead of the block above:

```bash
mkdir -p "assets/images/${DIR:?}"
for id in $(python -c "import json; print(*json.load(open('<checkout>/assets/data/displayPieces.json', encoding='utf8'))['pieces'])" | tr -d '\r'); do
  from=pieces/export; [ $id = the-excavation ] && from=cursed-tome/pieces
  cp .superpowers/heart-of-the-library/$from/$id{,-shadow}.webp "assets/images/${DIR:?}/"
done
```

`<checkout>` is the one with the pieces' entries. Never upload `source/`.

### 2. Upload, each file once

The Supabase CLI in the Docker image needs no storage key, because it is logged in. **Run it from the main checkout and without `-p`:** the login lies in a volume of the default Docker project. With another project name the volume is a new, empty one, and every file fails.

```bash
docker compose run --rm -T -e DIR="${DIR:?set DIR first}" -e CDN="${CDN:?set CDN first}" dev bash -c 'cd /workspace && for f in assets/images/"$DIR"/*.webp; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "$CDN/$DIR/$(basename "$f")")
  [ "$code" = 400 ] || [ "$code" = 404 ] || { echo "SKIPPED $f: online, or the bucket did not answer ($code)"; continue; }
  supabase storage cp "$f" "ss:///tome-of-secrets-images/$DIR/$(basename "$f")" \
    --remote --experimental --yes --cache-control "max-age=31536000" || echo "FAILED $f"
done'
```

Try one file first and check it (step 3). The loop skips what is online, so after a failure run it again. `storage cp` does not overwrite either: a file that is already there answers `KeyAlreadyExists`.

**Do not use `scripts/upload-images-to-supabase.mjs` for these folders.** It overwrites what is online (`x-upsert` in `scripts/uploadRequest.js`), and without its two folder settings it sends everything below `assets/images/`, every published folder among it.

### 3. Check every file with a real download

Not with `curl -I`: the bucket answers a `HEAD` request with `Cache-Control: private, no-cache` whatever was set. With the `CDN` from above:

```bash
for f in assets/images/"${DIR:?}"/*.webp; do
  curl -s -D /tmp/head -o /tmp/body -H "Origin: https://tome-of-secrets.com" "$CDN/${f#assets/images/}"
  grep -q '^HTTP[^ ]* 200' /tmp/head && grep -qi '^content-type: image/webp' /tmp/head \
    && grep -qi '^cache-control:.*max-age=31536000' /tmp/head && grep -qi '^access-control-allow-origin:' /tmp/head \
    && [ "$(sha256sum < /tmp/body)" = "$(sha256sum < "$f")" ] || echo "WRONG $f"
done
```

It prints nothing when every file has status 200, the type `image/webp`, a year in the cache header, the CORS header and the bytes of the local file. Browsers refuse a mask from another site without the CORS header, and the room then keeps its original color.

### 4. Changing a picture later

Browsers keep a file for a year, so a replaced one would not reach anyone who has seen the old one. **Once a page loads a folder, never change a file in it.** Put the whole set, with the change, in a new folder (`heart/v4`, `pieces/v2`), upload that, and change `imageBase` in the same PR. Adding a new file to a folder that is online is fine.

## The color masks

Decorate lays one flat color over the room for each group, with `mix-blend-mode: color`: the picture keeps its light and shade and takes the color's hue. A mask, black with the shape in its alpha channel, cuts the color to the wallpaper, the rug or the leather. The light pictures line up with the dark ones, so one set serves both themes. A new color needs no art, only an entry in `decorConfig.js` (see `project-docs/EXTENDING-THE-CODEBASE.md`).

| File in `hall/` | Shown |
|---|---|
| `paper-walls` | With any paid wallpaper |
| `paper-doors`, `paper-catalog`, `paper-bookcase`, `paper-chandelier`, `paper-hearth`, `paper-nook` | That piece shows as repaired |
| The same six with `-ruined` | It does not |
| `leather-booth` | With any paid leather |
| `tint-rug` | With any paid rug |

**Why each piece has two.** Beside a broken piece the page shows the ruined picture's wall, where other bits of paper are bare: the wrecked chandelier hangs differently and has fewer candles, and plaster shows through. The page adds the masks it needs together in one layer, so they may overlap. A gap would show as a green seam. `heartRoom.json` lists them under `tints`. A piece's mask lies exactly over that piece's box in `layers`; the other three have boxes in `masks`.

**How `export_masks.py` finds paper:**

1. It starts from `grand-dark-shell.png`, the same hall with no furniture: paper is where that picture is green.
2. It takes away what is redder than any paper: wood, brass, wax and leather. This is done for the finished and the ruined picture separately.
3. It takes away the shapes traced at the top of the script, for things color cannot tell from paper: the arch, window, mirror, frames and bookcase, the bust and candles on the mantel, the chandelier's glass, and all of the wreck. Around a traced edge, what is clearly green stays paper.
4. Paper by a flame counts as paper up to the flame. The color layer keeps brightness, so the glow stays.
5. Bare plaster gets no color. Cobwebs, and one small strip of greenish plaster by the pilaster, get half.
6. The leather is a traced outline, with no color test.

To fix an edge, change the traced points and run it again. They are read off the room seen at 1932 px.

```bash
python scripts/heart-art/export_masks.py           # masks, check and contact sheets, about 1 minute
python scripts/heart-art/export_masks.py --check   # check the masks on disk; writes nothing
python scripts/heart-art/export_masks.py --old     # check the first mask, tint-walls.webp; it must fail
```

**The check** builds the room as the page does, in both themes and at seven stages: all five repairs; all but the chandelier; all but the doors; desk, nook and catalog; doors, desk and chandelier; doors, catalog and chandelier; and nook, catalog and chandelier. It colors the walls burgundy and counts the pixels that are still green (at most 450, or 1,000 with the wrecked chandelier, whose metal is grey-green) and those colored outside the paper (none allowed). It exits with 1 if any stage fails. It knows only the large traced shapes, so it would miss color on a candle or a crystal: **look at the sheets as well**, `masks-<theme>-<color>.jpg` and `masks-<theme>-leather-rugs.jpg` in `source/`.

**Nothing can make `tint-rug.webp` again.** `tints()` in `export_hall.py` made it, and was removed because its wallpaper mask missed paper around the candles, the bookcase and the doors. The rug's mask was good and is kept as it is, so back it up with `source/`.

**The 15 files were uploaded on 2026-12-28.** A changed mask needs a new file name or a new folder ([step 4](#4-changing-a-picture-later)), because browsers keep the old one for a year.
