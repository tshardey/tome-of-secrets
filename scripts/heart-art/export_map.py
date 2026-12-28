"""Cut the finished library map into the pieces the page stacks: one base, and each room restored and ruined (no AI, no cost).

Run from the main checkout's root. Reads map-ring-4.png (restored), map-ring-ruined.png and map-ring-rooms-2.json in
.superpowers/heart-of-the-library/map/, all made by ring_map.py, and writes only to export/ in that folder:
  python <checkout>/scripts/heart-art/export_map.py           # write the pieces and the JSON, then check them, about 1 minute
  python <checkout>/scripts/heart-art/export_map.py --check   # check the pieces on disk; writes nothing

map-base.webp           walls, doors, hallways and the outside, with every room's floor ruined: whole, no transparency
room-<number>-ruined.webp, room-<number>-restored.webp, room-heart-...   one room, soft at its edge, laid over the base at its `box`
map-ring-rooms.json     for each room its outline, the box of its pieces, its size; the hallways and the doors. All in percent.
"""
import json
import random
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
import ring_map as ring  # noqa: E402

OUT = ring.MAP / "export"
W, H = 2048, 1536
QUALITY = 88
STATES = ("ruined", "restored")
BAND = 3          # px on each side of a room's edge where a piece fades, left out of the check
TOLERANCE = 32    # a pixel differs when a color channel is off by more than this; WebP alone stays below it nearly everywhere
ALLOWED = 0.002   # share of a room's floor that may differ


def rgb(im):
    return cv2.cvtColor(im, cv2.COLOR_BGR2RGB)


def small(im):
    return cv2.resize(im, (W, H), interpolation=cv2.INTER_AREA)


def sources():
    return {"restored": small(rgb(ring.read("map-ring-4.png"))), "ruined": small(rgb(ring.read("map-ring-ruined.png")))}


def masks(data):
    return {r["id"]: small(ring.floor(r["id"])) for r in data["rooms"]}


def box_of(mask):
    """The piece's box in px, with a pixel of nothing around it."""
    x, y, w, h = cv2.boundingRect((mask > 1 / 255).astype(np.uint8))
    return max(x - 1, 0), max(y - 1, 0), min(x + w + 1, W), min(y + h + 1, H)


def piece_name(room, state):
    return f"room-{room}-{state}.webp"


def export(data, full, mask):
    OUT.mkdir(exist_ok=True)
    Image.fromarray(full["ruined"]).save(OUT / "map-base.webp", quality=QUALITY, method=6)
    rooms = []
    for r in data["rooms"]:
        x0, y0, x1, y1 = box_of(mask[r["id"]])
        alpha = np.round(mask[r["id"]][y0:y1, x0:x1] * 255).astype(np.uint8)
        for state in STATES:
            # `exact` keeps the color under transparent pixels, so a browser that scales the piece draws no dark fringe.
            Image.fromarray(np.dstack([full[state][y0:y1, x0:x1], alpha])).save(
                OUT / piece_name(r["id"], state), quality=QUALITY, alpha_quality=100, method=6, exact=True)
        xs, ys = zip(*r["polygon"])
        rooms.append({
            "id": r["id"], "name": r["name"], "wing": r["wing"], "polygon": r["polygon"],
            "box": {"left": round(x0 * 100 / W, 4), "top": round(y0 * 100 / H, 4), "width": round((x1 - x0) * 100 / W, 4), "height": round((y1 - y0) * 100 / H, 4)},
            "center": [round((min(xs) + max(xs)) / 2, 2), round((min(ys) + max(ys)) / 2, 2)],
            "images": {state: piece_name(r["id"], state) for state in STATES},
        })
    doors = [{"at": d["at"], "way": d["way"], "joins": ring.joins(d, data)} for d in data["doors"]]
    out = {"size": [W, H], "base": "map-base.webp", "rooms": rooms, "halls": data["halls"], "doors": doors}
    (OUT / "map-ring-rooms.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def load():
    """The export as the page gets it: JSON, base and pieces."""
    data = json.loads((OUT / "map-ring-rooms.json").read_text(encoding="utf-8"))
    base = np.array(Image.open(OUT / data["base"]).convert("RGB")).astype(np.float32)
    pieces = {(r["id"], s): np.array(Image.open(OUT / r["images"][s]).convert("RGBA")).astype(np.float32) for r in data["rooms"] for s in STATES}
    return data, base, pieces


def build(data, base, pieces, state):
    """What the page shows: every room's piece over the base, placed by the percentages in the JSON."""
    im = base.copy()
    for r in data["rooms"]:
        p = pieces[r["id"], state[r["id"]]]
        x, y = round(r["box"]["left"] * W / 100), round(r["box"]["top"] * H / 100)
        a = p[..., 3:] / 255
        here = im[y:y + p.shape[0], x:x + p.shape[1]]
        here[:] = here * (1 - a) + p[..., :3] * a
    return im


def check(full, mask, base_data, base, pieces, quiet=False):
    """Compare rebuilt maps with the source pictures. Returns the worst share of a room that differs."""
    rng = random.Random(4)
    ids = [r["id"] for r in base_data["rooms"]]
    cases = [("all restored", dict.fromkeys(ids, "restored")), ("all ruined", dict.fromkeys(ids, "ruined"))]
    cases += [(f"mix {n + 1}", {i: rng.choice(STATES) for i in ids}) for n in range(20)]
    edge, inner = np.zeros((H, W), bool), {}
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * BAND + 1,) * 2)
    for i in ids:
        m = (mask[i] > .5).astype(np.uint8)
        inner[i] = cv2.erode(m, k) > 0
        edge |= (cv2.dilate(m, k) > 0) & ~inner[i]
    outside = ~edge & ~np.any(list(inner.values()), axis=0)
    worst = 0
    for name, state in cases:
        want = full["ruined"].astype(np.float32).copy()
        for i in ids:
            if state[i] == "restored":
                want[mask[i] > .5] = full["restored"][mask[i] > .5]
        bad = np.abs(build(base_data, base, pieces, state) - want).max(axis=2) > TOLERANCE
        shares = {i: bad[inner[i]].mean() for i in ids}
        shares["walls and hallways"] = bad[outside].mean()
        top = max(shares, key=shares.get)
        worst = max(worst, shares[top])
        if not quiet:
            print(f"  {name:13} {int(bad[~edge].sum()):6} of {int((~edge).sum())} px differ; most in {top}: {shares[top]:.3%}; in the band at the edges {int(bad[edge].sum())}")
    return worst


def main():
    full = sources()
    data = json.loads((ring.MAP / "map-ring-rooms-2.json").read_text(encoding="utf-8"))
    mask = masks(data)
    if "--check" not in sys.argv:
        export(data, full, mask)
        files = sorted(OUT.glob("*.webp"), key=lambda f: -f.stat().st_size)
        for f in files:
            print(f"  {f.stat().st_size:8} {f.name}  {'x'.join(map(str, Image.open(f).size))}")
        print(f"  {sum(f.stat().st_size for f in files):8} bytes in {len(files)} pictures")
    out, base, pieces = load()
    print(f"Rebuilt from the pieces, against the source pictures (at most {ALLOWED:.1%} of a room may differ):")
    worst = check(full, mask, out, base, pieces)
    # The check has to notice a mistake: one piece 4 px too far right, and one room's two pictures swapped.
    shifted = {**pieces, ("8", "restored"): np.roll(pieces["8", "restored"], 4, axis=1)}
    swapped = {**pieces, ("8", "restored"): pieces["8", "ruined"], ("8", "ruined"): pieces["8", "restored"]}
    caught = [check(full, mask, out, base, p, quiet=True) for p in (shifted, swapped)]
    print(f"On purpose wrong: piece shifted by 4 px, {caught[0]:.1%} of its room differs; pictures swapped, {caught[1]:.1%}")
    if min(caught) <= ALLOWED:
        sys.exit("FAILED: the check did not notice a wrong piece")
    if worst > ALLOWED:
        sys.exit(f"FAILED: {worst:.3%} of a room differs")
    print("PASSED")


if __name__ == "__main__":
    main()
