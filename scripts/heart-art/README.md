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
| `export_figures.py` | Reader, six skin tones and both cats. Prints positions. |
| `export_atmospheres.py` | Fire, candles, tea and gramophone. Prints positions. |
| `export_nook_props.py` | The other four atmospheres, the gnome, moth and painting, and contact sheets. Prints positions. |
| `sketch_chair.py` | The armchair as plain blocks at a chosen angle, to draw over (round 13). No AI. |
| `export_chair.py` | The turned armchairs, `clouds-angled-*`. Prints positions. |

The scripts need Python 3 with `numpy` and `pillow`. Run them **from the main checkout's root** (they use paths relative to it), for example `python scripts/heart-art/export_hall.py`. The export scripts overwrite the files in `hall/`; `sketch_chair.py` writes to `source/`.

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
| The Soaking in Nature | Potted fern and ivy | `nature` |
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

## Light must not carry its background

The first fire, candles, tea and gramophone had bits of the room they were drawn in around them, which showed in the other theme or in the ruined room. `export_atmospheres.py` cuts them again: ink edges are traced by hand, and glow is saved as a warm color with only as much opacity as it needs (`light`). Look at anything that glows over both themes, ruined and finished.

The seven files this changed (`fire`, `candle`, `tea`, `music` and the last three's `-shadow` files) are online in their cleaned-up form, so they need no `v2`.

## Put the pictures online

The site loads the room from the public bucket, at the path in `imageBase` (`assets/data/heartRoom.json`): `assets/images/heart/v1/` there is `heart/v1/` in the bucket. **Uploading is public and needs the maintainer's storage key, so it is theirs to run or approve.** Do it before merging anything that needs the pictures.

### 1. Fill the `v1` folder

`assets/images/heart/` is ignored by git. From the root of the checkout, with `hall/` in the main checkout:

```bash
mkdir -p assets/images/heart/v1
cp <main checkout>/.superpowers/heart-of-the-library/hall/*.webp assets/images/heart/v1/
cd assets/images/heart/v1
rm -f tint-*.webp hearth.webp hearth-shadow.webp clouds-{angled,chair,ottoman}*.webp gnome-stone*.webp
cd -
```

That leaves 64 files, 4.8 MB. Check that `clouds.webp` equals `hall/clouds-angled-d.webp`, and the same for the shadow (see above).

- **The room (32, online):** 15 layers for each theme (`dark-*`, `light-*`), `cat-awake` and `cat-awake-shadow`.
- **Reading sprints (13, online):** `reader`, `reader-shadow`, `reader-toe`, `skin-brown`, `cat`, `cat-shadow`, `fire`, and `candle`, `tea` and `music`, each with its `-shadow`.
- **Reading sprints and items (14, 0.3 MB, not uploaded yet):** `excavation`, `nature`, `wanderer`, `clouds`, `gnome`, `moth` and `painting`, each with its `-shadow`. **They must be online before the reading sprints are merged.**
- **Not loaded yet (5, online):** the other skin tones, `skin-deep`, `skin-fair`, `skin-honey`, `skin-tan` and `skin-umber`.

Leave out the color masks (`tint-*`), which have a known flaw (below), `hearth.webp` and `hearth-shadow.webp`, which nothing uses (the fire is `fire.webp`), and the armchairs and gnome that were not chosen. Adding a new file to `v1` later is fine. Changing one is not (step 3).

### 2. Dry run, then upload

This uploads the whole folder, for a new one such as `v2`. To add files to a folder that is already online, copy just those with the Supabase CLI, as at the end of this step.

| Setting | Value |
|---|---|
| `LOCAL_IMAGES_DIR` | `assets/images/heart/v1` (never `source/`) |
| `OBJECT_PREFIX` | `heart/v1`, with no slash in front: Git Bash would turn `/heart/v1` into a Windows path |
| `CACHE_CONTROL` | `max-age=31536000`, one year |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | The storage key. Type it when asked, so it stays out of the shell history. |

The dry run uploads nothing, but it does need the key and connects, to check that the bucket exists. Run from the root of the checkout, with Node 20.19+ or 22.12+.

Bash:

```bash
export SUPABASE_URL="https://<project-ref>.supabase.co"
read -rs -p "Storage key: " SUPABASE_SERVICE_ROLE_KEY; export SUPABASE_SERVICE_ROLE_KEY
export LOCAL_IMAGES_DIR=assets/images/heart/v1 OBJECT_PREFIX=heart/v1 CACHE_CONTROL=max-age=31536000

DRY_RUN=1 node scripts/upload-images-to-supabase.mjs   # check the list
node scripts/upload-images-to-supabase.mjs             # upload

unset SUPABASE_SERVICE_ROLE_KEY SUPABASE_URL LOCAL_IMAGES_DIR OBJECT_PREFIX CACHE_CONTROL
```

PowerShell:

```powershell
$env:SUPABASE_URL = 'https://<project-ref>.supabase.co'
$key = Read-Host 'Storage key' -AsSecureString
$env:SUPABASE_SERVICE_ROLE_KEY = [Net.NetworkCredential]::new('', $key).Password
$env:LOCAL_IMAGES_DIR = 'assets/images/heart/v1'
$env:OBJECT_PREFIX = 'heart/v1'
$env:CACHE_CONTROL = 'max-age=31536000'

$env:DRY_RUN = '1'; node scripts/upload-images-to-supabase.mjs   # check the list
Remove-Item Env:DRY_RUN; node scripts/upload-images-to-supabase.mjs   # upload

Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY, Env:SUPABASE_URL, Env:LOCAL_IMAGES_DIR, Env:OBJECT_PREFIX, Env:CACHE_CONTROL
```

The dry run should print `Object prefix: heart/v1` and `Cache-Control: max-age=31536000`, then one line per file, each ending in `heart/v1/<name>.webp (image/webp, … bytes)`. Stop if any line shows a `.png` or a path outside `heart/v1/`: that is a source picture or the wrong folder.

**The first 50 files of `v1` were uploaded on 2026-12-27** (all but the 14 above), with the Supabase CLI instead of the script, because the CLI was already logged in and needs no storage key. From a `docker compose run --rm dev` shell, in `/workspace`, once per file:

```bash
supabase storage cp assets/images/heart/v1/<name>.webp ss:///tome-of-secrets-images/heart/v1/<name>.webp \
  --remote --experimental --yes --cache-control "max-age=31536000"
```

Seven of them (`fire`, `candle`, `candle-shadow`, `tea`, `tea-shadow`, `music`, `music-shadow`) were replaced the same day with cleaned-up versions, which was safe only because no page loaded them yet. `storage cp` cannot overwrite (`KeyAlreadyExists`): remove the object first with `supabase storage rm <ss path> --remote --experimental --yes`, then copy. Once a page loads a file, change it only through a new folder (step 3).

To check a file online, use a real download, not `curl -I`: the bucket answers a `HEAD` request with `Cache-Control: private, no-cache` whatever was set, and a `GET` with the real `public, max-age=31536000`.

```bash
curl -s -o /dev/null -D - <images_cdn_base>/heart/v1/dark-rundown.webp
```

### 3. Changing a picture later

Browsers keep `v1` for a year, so a replaced file would not reach anyone who has seen the old one. Put the whole set, with the change, in a new folder `v2`, upload it with `OBJECT_PREFIX=heart/v2`, and change `imageBase` to `assets/images/heart/v2/` in the same PR.

## Known flaw

The wallpaper mask (`tints()` in `export_hall.py`) misses paper around the chandelier's candles, the bookcase and the doors, so the original green shows through other colors. See section 7 of `docs/superpowers/specs/2026-12-26-heart-of-the-library-design.md` before reusing it.
