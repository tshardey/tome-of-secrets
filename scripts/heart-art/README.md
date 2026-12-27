# Heart of the Library art

How the room's pictures were made, so more can be made the same way. **No art is committed.** It lives in `.superpowers/heart-of-the-library/` in the main checkout, which git and Jekyll both ignore:

- `source/`: generated pictures (PNG, about 150 MB). **This is the only copy inside this project, so back it up.**
- `hall/`: exported layers (WebP, about 5 MB)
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
| `export_hall.py` | Room layers for both themes, the fire and the color masks. Prints positions as percentages. |
| `export_figures.py` | Reader, six skin tones, both cats, candles, tea and gramophone. Prints positions. |
| `export_nook_props.py` | The other four atmospheres, the gnome, moth and painting, and contact sheets. Prints positions. |

The scripts need Python 3 with `numpy` and `pillow`. Run them **from the main checkout's root** (they use paths relative to it), for example `python scripts/heart-art/export_hall.py`. They overwrite the files in `hall/`.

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

Round 11 in `prompts.py`. Two pictures, one try each, both edits of `nook-closeup.png`: the 975 px square at (443, 530) of `hall-fireplace-clean.png`, which is what the reading camera shows. The older booth close-up has no fireplace, so it was no use here.

| Shown for | Object | File in `hall/` |
|---|---|---|
| The Excavation | Broom, and a box with a feather duster and cloth | `excavation` |
| The Soaking in Nature | Potted fern and ivy | `nature` |
| The Wanderer's Path | Travelling case, rolled map and walking stick | `wanderer` |
| Head in the Clouds | Overstuffed footstool, pillow and throw | `clouds` |
| Garden Gnome | Painted stone statue on the window sill | `gnome` |
| Mystical Moth | Pale moth on the window glass | `moth` |
| Gilded Painting | Mountain valley in a gilt frame, above the mirror | `painting` |

Each has a `-shadow` file. `export_nook_props.py` finds a prop by what plain darkening cannot explain, so shadows stay out of the cut-out. Brown parts on brown wood are marked by hand (`SOLID`). The gnome was drawn among the left-hand candles, so the script slides it into the gap between the two groups.

## Known flaw

The wallpaper mask (`tints()` in `export_hall.py`) misses paper around the chandelier's candles, the bookcase and the doors, so the original green shows through other colors. See section 7 of `docs/superpowers/specs/2026-12-26-heart-of-the-library-design.md` before reusing it.
