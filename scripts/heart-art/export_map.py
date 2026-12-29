"""Cut the finished library map into the pieces the page stacks: one base, and each room and stretch of hallway restored and ruined (no AI, no cost).

Run from the main checkout's root. Reads map-ring-4.png (restored), map-ring-ruined-2.png and map-ring-rooms-2.json in
.superpowers/heart-of-the-library/map/, all made by ring_map.py, and writes only to export/ in that folder:
  python <checkout>/scripts/heart-art/export_map.py           # write the pieces and the JSON, then check them, about 1 minute
  python <checkout>/scripts/heart-art/export_map.py --again   # the same, and replace an export that is there
  python <checkout>/scripts/heart-art/export_map.py --check   # check the pieces on disk; writes nothing

map-base.webp           walls, doors and the outside, with every room and hallway ruined: whole, no transparency
room-<number>-ruined.webp, room-<number>-restored.webp, room-heart-...   one room, soft at its edge, laid over the base at its `box`
hall-<name>-ruined.webp, hall-<name>-restored.webp               one of the six hallway pieces, laid the same way
map-ring-rooms.json     for each room its outline, the box of its pieces, its size; the same for each hallway piece, with the wing it follows; the doors. All in percent.
"""
import json
import random
import sys
from concurrent.futures import ThreadPoolExecutor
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
BAND = 3          # px on each side of a room's edge where a piece fades, counted apart from the floors
EDGE_ALLOWED = 20 # px of all those bands together that may differ: a seam along one side of the smallest room is longer
TOLERANCE = 32    # a pixel differs when a color channel is off by more than this; WebP alone stays below it nearly everywhere
ALLOWED = 0.002   # share of a room's or hallway piece's floor that may differ


def rgb(im):
    return cv2.cvtColor(im, cv2.COLOR_BGR2RGB)


def small(im):
    return cv2.resize(im, (W, H), interpolation=cv2.INTER_AREA)


def sources():
    return {"restored": small(rgb(ring.read("map-ring-4.png"))), "ruined": small(rgb(ring.read("map-ring-ruined-2.png")))}


def masks(data):
    """Every room and hallway piece as a mask from 0 to 1, in the order the page stacks them."""
    halls, _ = ring.halls()
    return {**{r["id"]: small(ring.floor(r["id"])) for r in data["rooms"]}, **{name: small(m) for name, m in halls.items()}}


def box_of(mask):
    """The piece's box in px, with a pixel of nothing around it."""
    x, y, w, h = cv2.boundingRect((mask > 1 / 255).astype(np.uint8))
    return max(x - 1, 0), max(y - 1, 0), min(x + w + 1, W), min(y + h + 1, H)


def piece_name(name, state):
    return f"{name if name.startswith('hall-') else 'room-' + name}-{state}.webp"


def save_pieces(name, full, mask):
    """One room or hallway piece in both states; returns its box in percent and its pictures, for the JSON."""
    x0, y0, x1, y1 = box_of(mask)
    alpha = np.round(mask[y0:y1, x0:x1] * 255).astype(np.uint8)
    for state in STATES:
        # `exact` keeps the color under transparent pixels, so a browser that scales the piece draws no dark fringe.
        color = full[state][y0:y1, x0:x1].copy()
        if name.startswith("hall-"):
            # The bent pieces have whole rooms in their boxes, unseen: one flat color there, or they triple the file.
            unseen = cv2.dilate((alpha > 0).astype(np.uint8), np.ones((33, 33))) == 0
            color[unseen] = color[alpha == 255].mean(axis=0)
        Image.fromarray(np.dstack([color, alpha])).save(
            OUT / piece_name(name, state), quality=QUALITY, alpha_quality=100, method=6, exact=True)
    box = {"left": round(x0 * 100 / W, 4), "top": round(y0 * 100 / H, 4), "width": round((x1 - x0) * 100 / W, 4), "height": round((y1 - y0) * 100 / H, 4)}
    return box, {state: piece_name(name, state) for state in STATES}


def export(data, full, mask):
    if OUT.exists() and any(OUT.iterdir()) and "--again" not in sys.argv:
        sys.exit(f"{OUT.name}/ has files in it; add --again to replace them")
    OUT.mkdir(exist_ok=True)
    Image.fromarray(full["ruined"]).save(OUT / "map-base.webp", quality=QUALITY, method=6)
    rooms = []
    for r in data["rooms"]:
        box, images = save_pieces(r["id"], full, mask[r["id"]])
        xs, ys = zip(*r["polygon"])
        rooms.append({
            "id": r["id"], "name": r["name"], "wing": r["wing"], "polygon": r["polygon"],
            "box": box,
            "center": [round((min(xs) + max(xs)) / 2, 2), round((min(ys) + max(ys)) / 2, 2)],
            "images": images,
        })
    halls = []
    for name, (wing, polygon) in ring.HALLS.items():
        box, images = save_pieces(name, full, mask[name])
        polygon = [[round(x * 100 / ring.SIZE[0], 2), round(y * 100 / ring.SIZE[1], 2)] for x, y in polygon]
        halls.append({"id": name, "wing": wing, "polygon": polygon, "box": box, "images": images})
    doors = [{"at": d["at"], "way": d["way"], "joins": ring.joins(d, data)} for d in data["doors"]]
    out = {"size": [W, H], "base": "map-base.webp", "rooms": rooms, "halls": halls, "doors": doors}
    (OUT / "map-ring-rooms.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def load():
    """The export as the page gets it: JSON, base and pieces."""
    data = json.loads((OUT / "map-ring-rooms.json").read_text(encoding="utf-8"))
    base = np.array(Image.open(OUT / data["base"]).convert("RGB")).astype(np.float32)
    pieces = {(r["id"], s): np.array(Image.open(OUT / r["images"][s]).convert("RGBA")).astype(np.float32) for r in data["rooms"] + data["halls"] for s in STATES}
    return data, base, pieces


def build(data, base, pieces, state):
    """What the page shows: every piece over the base, the rooms and then the hallways in the JSON's order, placed by the percentages in the JSON."""
    im = base.copy()
    for r in data["rooms"] + data["halls"]:
        p = pieces[r["id"], state[r["id"]]]
        x, y = round(r["box"]["left"] * W / 100), round(r["box"]["top"] * H / 100)
        a = p[..., 3:] / 255
        here = im[y:y + p.shape[0], x:x + p.shape[1]]
        here[:] = here * (1 - a) + p[..., :3] * a
    return im


def check(full, mask, data, base, pieces, quiet=False):
    """Compare rebuilt maps with the source pictures. Returns the worst share of a room or hallway piece that differs,
    and the most px that differ in the bands at the edges, where a seam would lie."""
    rng = random.Random(4)
    halls = [h["id"] for h in data["halls"]]
    ids = [r["id"] for r in data["rooms"]] + halls
    cases = [("all restored", dict.fromkeys(ids, "restored")), ("all ruined", dict.fromkeys(ids, "ruined"))]
    cases += [(f"mix {n + 1}", {i: rng.choice(STATES) for i in ids}) for n in range(20)]
    # A hallway piece reaches past its cuts; the px there belong to the piece that is solid.
    solid = np.argmax([mask[h] for h in halls], axis=0)
    own = {i: (mask[i] > .5) & (solid == halls.index(i) if i in halls else True) for i in ids}
    joints = {(a, b): (mask[a] > 0) & (mask[b] > 0) for n, a in enumerate(halls) for b in halls[n + 1:]}
    edge, inner = np.zeros((H, W), bool), {}
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * BAND + 1,) * 2)
    hallway = np.any([own[h] for h in halls], axis=0)
    for i, m in [*((i, own[i]) for i in ids if i not in halls), ("hallway", hallway)]:
        inner[i] = cv2.erode(m.astype(np.uint8), k) > 0
        edge |= (cv2.dilate(m.astype(np.uint8), k) > 0) & ~inner[i]
    hallway = inner.pop("hallway")
    inner.update({h: hallway & own[h] for h in halls})
    outside = ~edge & ~np.any(list(inner.values()), axis=0)

    own, inner = [{i: np.flatnonzero(m) for i, m in part.items()} for part in (own, inner)]     # lists of px: much quicker below

    def differs(state):
        want = full["ruined"].copy()
        for i in ids:
            if state[i] == "restored":
                want.reshape(-1, 3)[own[i]] = full["restored"].reshape(-1, 3)[own[i]]
        # Between two hallway pieces in different states the picture fades, so only there the joint is left out.
        fade = np.any([z for (a, b), z in joints.items() if state[a] != state[b]] or [np.zeros((H, W), bool)], axis=0) & ~edge
        bad = np.abs(build(data, base, pieces, state) - want).max(axis=2) > TOLERANCE
        sure = ~edge & ~fade
        counted = (bad & ~fade).ravel()
        shares = {i: counted[inner[i]].mean() for i in ids}
        shares["walls and steps"] = bad[outside].mean()
        top = max(shares, key=shares.get)
        return shares[top], int(bad[edge].sum()), (f"{int(bad[sure].sum()):6} of {int(sure.sum())} px differ; most in {top}: {shares[top]:.3%}; "
                                                   f"in the band at the edges {int(bad[edge].sum())}; {int(fade.sum())} px of fading joints left out")

    if quiet:
        cases = cases[:2]     # a wrong piece shows in these two already
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(differs, [state for _, state in cases]))
    if not quiet:
        for (name, _), (_, _, line) in zip(cases, results):
            print(f"  {name:13} {line}")
    return max(share for share, _, _ in results), max(band for _, band, _ in results)


def inside(polygon):
    """The px of the map whose middle lies in a polygon given in percent. A px is never in two polygons that share a line."""
    m = np.zeros((H, W), bool)
    y, x = (np.arange(H) + .5) * 100 / H, (np.arange(W) + .5) * 100 / W
    for (xa, ya), (xb, yb) in zip(polygon, polygon[1:] + polygon[:1]):
        rows = np.flatnonzero((ya > y) != (yb > y))
        m[rows] ^= x < (xa + (y[rows] - ya) * (xb - xa) / (yb - ya))[:, None] if len(rows) else False
    return m


def check_outlines(data, halls):
    """Hallway outlines may not overlap each other or a room, and must cover the hallway: the plan's rectangles without the outdoor steps."""
    pieces = {h["id"]: inside(h["polygon"]) for h in data["halls"]}
    count = np.sum(list(pieces.values()), axis=0)
    rooms = np.any([inside(r["polygon"]) for r in data["rooms"]], axis=0)
    plan = np.any([inside(h) for h in halls], axis=0)
    steps = inside([[47.57, 94.4], [52.43, 94.4], [52.43, 95.3], [47.57, 95.3]])
    twice, on_room, missed = int((count > 1).sum()), int(((count > 0) & rooms).sum()), int((plan & (count == 0) & ~steps).sum())
    print(f"Hallway outlines: {twice} px in two pieces, {on_room} px in a room, {missed} of {int(plan.sum())} px of hallway in no piece, not counting {int((plan & steps & (count == 0)).sum())} px of steps")
    return twice + on_room, missed


def check_pieces(data, pieces):
    """Every outline against what its two pieces really show. A piece may only go past its outline in a doorway and in a hallway's fade."""
    doors = np.zeros((H, W), bool)
    for door in data["doors"]:
        for x0, y0, x1, y1 in ring.doorways(door):
            x0, x1, y0, y1 = [v * n / m for v, n, m in ((x0, W, ring.SIZE[0]), (x1, W, ring.SIZE[0]), (y0, H, ring.SIZE[1]), (y1, H, ring.SIZE[1]))]
            doors[int(y0) - 1:int(y1) + 2, int(x0) - 1:int(x1) + 2] = True
    wrong, px = [], np.ones((3, 3), np.uint8)     # one px of play at the edge, for rounding
    for r in data["rooms"] + data["halls"]:
        outline = inside(r["polygon"]).astype(np.uint8)
        x, y = round(r["box"]["left"] * W / 100), round(r["box"]["top"] * H / 100)
        for state in STATES:
            piece = pieces[r["id"], state][..., 3] / 255
            shown = np.zeros((H, W), np.float32)
            shown[y:y + piece.shape[0], x:x + piece.shape[1]] = piece
            bare = int(((cv2.erode(outline, px) > 0) & (shown < .5)).sum())
            beyond = int(((shown > .97) & (cv2.dilate(outline, px) == 0) & ~doors).sum())
            if bare or beyond:
                wrong.append(r["images"][state])
                print(f"  {r['images'][state]}: {bare} px of its outline not in the picture, {beyond} px of the picture outside its outline")
    print(f"Outlines against the pictures: {len(wrong)} of {2 * len(data['rooms'] + data['halls'])} pieces do not fit")
    return wrong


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
    print(f"Rebuilt from the pieces, against the source pictures (at most {ALLOWED:.1%} of a room or hallway piece, and {EDGE_ALLOWED} px at the edges, may differ):")
    worst, band = check(full, mask, out, base, pieces)
    twice, missed = check_outlines(out, data["halls"])
    wrong = check_pieces(out, pieces)
    # The check has to notice a mistake: a room's or a hallway's piece 4 px too far right, its two pictures swapped, and a seam.
    caught = []
    for i in ("8", "hall-south-west"):
        shifted = {**pieces, (i, "restored"): np.roll(pieces[i, "restored"], 4, axis=1)}
        swapped = {**pieces, (i, "restored"): pieces[i, "ruined"], (i, "ruined"): pieces[i, "restored"]}
        caught += [check(full, mask, out, base, p, quiet=True)[0] for p in (shifted, swapped)]
        print(f"On purpose wrong, {piece_name(i, 'restored')}: shifted by 4 px, {caught[-2]:.1%} of it differs; pictures swapped, {caught[-1]:.1%}")
    room = (mask["8"] > .5).astype(np.uint8)
    seam = base.copy()
    seam[(cv2.dilate(room, np.ones((3, 3), np.uint8)) > 0) & (room == 0)] = 255
    lined = check(full, mask, out, seam, pieces, quiet=True)[1]
    print(f"On purpose wrong, a white line 1 px wide around room 8: {lined} px at the edges differ")
    if min(caught) <= ALLOWED or lined <= EDGE_ALLOWED:
        sys.exit("FAILED: the check did not notice a mistake made on purpose")
    if worst > ALLOWED:
        sys.exit(f"FAILED: {worst:.3%} of a room or hallway piece differs")
    if band > EDGE_ALLOWED:
        sys.exit(f"FAILED: {band} px differ at the edges of the pieces: a seam")
    if wrong:
        sys.exit("FAILED: an outline does not fit its picture")
    if twice or missed:
        sys.exit("FAILED: the hallway outlines overlap or leave a gap")
    print("PASSED")


if __name__ == "__main__":
    main()
