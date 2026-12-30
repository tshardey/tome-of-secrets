"""The Soaking in Nature as hanging plants: cut them from source/plants/plants-1.png, hang them on iron brackets. No AI.

  python <checkout>/scripts/heart-art/export_plants.py             # all six plants into source/plants/both/
  python <checkout>/scripts/heart-art/export_plants.py --take      # from there into hall-v2/, as nature and nature-shadow
  python <checkout>/scripts/heart-art/export_plants.py a b         # only those above the doors (a), only those by the window (b)

Run from the main checkout's root (needs numpy, pillow and opencv-python-headless). Before --take writes, the potted plants
are kept as source/plants/old-nature.webp and old-nature-shadow.webp. boxes.json has the boxes in percent of the room.
"""
import json
import shutil
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from export_pieces import ART, INK, inked, key, pink, shrink

PLANTS, HALL = ART / "source/plants", ART / "hall-v2"
N, X = 2048, 2                                # the room's width, and saved pixels per room pixel
LIFT = 1.17                                   # the leaves are a little lighter than the pieces, or they sink into the green wall
QUALITY = 84
MAX_FILE, MAX_HALL = 200_000, 5_000_000
ORDER = ["fern", "ivy", "vine", "small"]      # from left to right in plants-1.png
IRON, IRON_LIGHT = (54, 50, 49), (118, 112, 108)

# Each plant: where its bracket meets the wall (room px), room px per picture px, room px of chain above the ring, and the
# side its arm points to: 1 on the left wall, -1 on the right wall. The arm sticks straight out of the wall.
ARM = 38
PROPOSALS = {
    "a": [("fern", (182, 612), .215, 3, 1), ("small", (294, 550), .205, 0, 1), ("vine", (396, 496), .205, 14, 1)],
    "b": [("fern-mirrored", (766, 290), .185, 0, 1), ("ivy", (1256, 298), .215, 8, -1), ("small", (1612, 500), .200, 6, -1)],
}
PROPOSALS["both"] = PROPOSALS["a"] + PROPOSALS["b"]        # what the Heart has: one picture pair, so the scene has one object


def cut_apart():
    """The four plants, each with the x of its chain and the y of its ring's top and its chain's end."""
    a = np.asarray(Image.open(PLANTS / "plants-1.png").convert("RGB")).astype(float)
    ground = np.median(a[:40].reshape(-1, 3), 0)
    thing = ((np.minimum(a[..., 0], a[..., 2]) - a[..., 1]) < .8 * (min(ground[0], ground[2]) - ground[1])).astype("uint8")
    n, lab, stats, _ = cv2.connectedComponentsWithStats(cv2.dilate(thing, np.ones((5, 5))))
    big = sorted((1 + np.argsort(stats[1:, 4])[-4:]).tolist(), key=lambda i: stats[i, 0])
    out = {}
    for name, i in zip(ORDER, big):
        x, y, w, h = (int(v) for v in stats[i, :4])
        part = np.s_[max(y - 50, 0):y + h + 50, max(x - 50, 0):x + w + 50]
        rgba = key(np.where((lab[part] == i)[..., None], a[part], ground))
        rose = np.minimum(rgba[..., 0], rgba[..., 2]) - rgba[..., 1] - 24      # what is left of the ground between links and leaves
        rgba[..., 0] -= np.maximum(rose, 0)
        rgba[..., 2] -= np.maximum(rose, 0)
        solid = rgba[..., 3] > 128
        top = int(np.where(solid.any(1))[0][0])
        x = float(np.where(solid[top + 4:top + 90].any(0))[0].mean())
        wide = [np.ptp(np.where(row)[0]) if row.any() else 0 for row in solid[top:top + 420, int(x) - 45:int(x) + 45]]
        ring = top + next(k for k, w in enumerate(wide) if w > 42)          # the chain is narrower than this, the ring wider
        rgba[..., :3] = (rgba[..., :3] * LIFT).clip(0, 255)
        out[name] = rgba, x, ring, top
    return out


def bracket(canvas, wall, side):
    """An iron arm out of the wall with a round plate and a curved brace, drawn four times as large. Returns the arm's end."""
    k = 4
    big = np.zeros((canvas.shape[0] * k, canvas.shape[1] * k, 4), np.uint8)
    q = lambda x, y: (round((wall[0] + side * x) * X * k), round((wall[1] + y) * X * k))
    end = (ARM, ARM * np.tan(np.pi / 6))
    t = np.linspace(0, 1, 24)
    brace = [q(2 + 26 * u, 26 - 26 * u ** 2 + 26 * u * np.tan(np.pi / 6) + 5 * np.sin(np.pi * u)) for u in t]
    curl = [q(end[0] + 3.4 * np.sin(v), end[1] - 3.4 + 3.4 * np.cos(v)) for v in np.linspace(0, 4.4, 16)]
    hook = [q(*end), q(end[0], end[1] + 5)]
    lines = [([q(0, 0), q(*end)], 4.2), (brace, 3.0), (curl, 2.6), (hook, 2.6)]
    plate = np.int32([q(x, y) for x, y in ((-3.5, -7), (3.5, -11), (3.5, 29), (-3.5, 33))])
    for grow, color in ((1.7, INK), (0, IRON)):                         # ink first, then the iron on it
        c = (*[int(v) for v in color], 255)
        cv2.fillPoly(big, [plate], c)
        if grow:
            cv2.polylines(big, [plate], True, c, round(grow * 2 * X * k / 2), cv2.LINE_AA)
        for pts, w in lines:
            cv2.polylines(big, [np.int32(pts)], False, c, round((w + grow) * X * k), cv2.LINE_AA)
    cv2.line(big, q(1, -1.2), q(end[0] - 2, end[1] - 1.8), (*IRON_LIGHT, 255), round(1.0 * X * k), cv2.LINE_AA)
    small = shrink(big.astype(float), (canvas.shape[1], canvas.shape[0]))
    return over(canvas, small), (wall[0] + side * end[0], wall[1] + end[1] + 4)


def over(below, above):
    al, un = above[..., 3:] / 255, below[..., 3:] / 255
    o = al + un * (1 - al)
    rgb = (above[..., :3] * al + below[..., :3] * un * (1 - al)) / np.maximum(o, 1e-3)
    return np.dstack([rgb.clip(0, 255), o * 255])


def moved(a, dx, dy):
    return cv2.warpAffine(a.astype("float32"), np.float32([[1, 0, dx], [0, 1, dy]]), (a.shape[1], a.shape[0]))


def hang(which):
    """Everything of one proposal in one picture, its shadow, and their box in room px."""
    plants, group = cut_apart(), PROPOSALS[which]
    x0, y0 = min(p[1][0] for p in group) - 150, min(p[1][1] for p in group) - 60
    x1, y1 = max(p[1][0] for p in group) + 170, max(p[1][1] for p in group) + 330
    all_of_it = np.zeros(((y1 - y0) * X, (x1 - x0) * X, 4))
    shade = np.zeros(all_of_it.shape[:2], "float32")
    for name, wall, scale, chain, side in group:
        rgba, cx, ring, top = plants[name.split("-")[0]]
        if name.endswith("mirrored"):                               # so that the two ferns are not twins
            rgba, cx = rgba[:, ::-1], rgba.shape[1] - 1 - cx
        one, (hx, hy) = bracket(np.zeros_like(all_of_it), (wall[0] - x0, wall[1] - y0), side)
        start = max(int(ring - chain / scale), top + 2)
        s = scale * X
        xs = np.where((rgba[start:, :, 3] > 8).any(0))[0]
        ys = np.where((rgba[..., 3] > 8).any(1))[0]
        left, piece = xs[0], rgba[start:ys[-1] + 1, xs[0]:xs[-1] + 1]
        size = (round(piece.shape[1] * s), round(piece.shape[0] * s))
        px, py = round(hx * X - (cx - left) * s), round(hy * X)
        layer = np.zeros_like(all_of_it)
        layer[..., :3] = INK
        layer[py:py + size[1], px:px + size[0]] = shrink(piece, size)
        layer = inked(layer, 1.2)
        one = over(one, layer)
        a = one[..., 3].astype("float32") / 255
        cast = cv2.GaussianBlur(moved(a, 13 * X, 11 * X), (0, 0), 6 * X) * .40     # the light comes from the upper left
        close = cv2.GaussianBlur(a, (0, 0), 2.5 * X) * .22
        shade = np.maximum(shade, np.maximum(cast, close))
        all_of_it = over(all_of_it, one)
    shadow = np.dstack([np.zeros((*shade.shape, 3)), shade * 255])
    out = {}
    for n, p in (("nature", all_of_it), ("nature-shadow", shadow)):
        ys, xs = np.where(p[..., 3] >= 1.5)
        l, t = (xs.min() // X - 1) * X, (ys.min() // X - 1) * X
        r, b = (xs.max() // X + 2) * X, (ys.max() // X + 2) * X
        box = [round(float(v) / N * 100, 3) for v in (x0 + l / X, y0 + t / X, (r - l) / X, (b - t) / X)]
        out[n] = p[t:b, l:r], box
    return out


def proposal(which):
    folder = PLANTS / ("both" if which == "both" else f"proposal-{which}")
    folder.mkdir(exist_ok=True)
    boxes, notes, bad = {}, [], False
    for n, (p, box) in hang(which).items():
        f = folder / f"{n}.webp"
        im = Image.fromarray(p.round().clip(0, 255).astype("uint8"))
        if n == "nature-shadow":
            im = im.resize((im.width // X, im.height // X), Image.BOX)       # soft anyway, so one pixel per room pixel is enough
        im.save(f, quality=QUALITY, method=6)
        left = pink(p) if n == "nature" else 0
        bad |= left > 0 or f.stat().st_size > MAX_FILE
        boxes[n] = box
        notes.append(f"{which} {n}: box {box}, {im.width} x {im.height} px, {f.stat().st_size} bytes, pink pixels {left}")
    (folder / "boxes.json").write_text(json.dumps(boxes, indent=1) + "\n", encoding="utf8")
    return notes, bad


def take():
    for n in ("nature", "nature-shadow"):
        old = PLANTS / f"old-{n}.webp"
        if not old.exists():
            shutil.copy2(HALL / f"{n}.webp", old)
        shutil.copy2(PLANTS / "both" / f"{n}.webp", HALL / f"{n}.webp")
    files = list(HALL.glob("*.webp"))
    total = sum(f.stat().st_size for f in files)
    print((PLANTS / "both/boxes.json").read_text(encoding="utf8"))
    print(f"hall-v2: {len(files)} files, {total} bytes of {MAX_HALL}")
    return total > MAX_HALL


if __name__ == "__main__":
    if not (PLANTS / "plants-1.png").exists():
        sys.exit("Run this from the main checkout's root")
    if sys.argv[1:2] == ["--take"]:
        sys.exit(take())
    with ProcessPoolExecutor(2) as pool:
        results = list(pool.map(proposal, sys.argv[1:] or ["both"]))
    print("\n".join(line for notes, _ in results for line in notes))
    sys.exit(any(bad for _, bad in results))
