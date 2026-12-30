"""Cut the display pieces from their magenta ground, shrink and tone them, ink the edge, make the shadows. No AI.

  python <checkout>/scripts/heart-art/export_pieces.py                  # all twelve, from the main checkout's root
  python <checkout>/scripts/heart-art/export_pieces.py mystical-moth    # only this one

Reads source/pieces/ (and hall/ for the gnome and the two atmosphere props); writes only to pieces/export/: <id>.webp and
<id>-shadow.webp, both in the same box, and pieces.json: the box and the foot in room px (the room is 2048 px wide) at
scale 1. For a wall piece the "foot" is the middle of what is seen. Files are twice the size shown. Needs numpy, pillow,
opencv-python-headless.
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ART = Path(".superpowers/heart-of-the-library")
SOURCE, HALL, EXPORT = ART / "source/pieces", ART / "hall", ART / "pieces/export"
X = 2                       # saved pixels per room pixel
INK = np.array([20, 16, 14.])
MARGIN = 160                # saved pixels around a piece while it is made: room for the ring, the glow and the shadow
QUALITY = 86
MAX_FILE, MAX_ALL = 60_000, 450_000

# id: picture, height seen in room px, and for the floor the foot's ellipse (cx, cy, rx, ry) in px of the picture.
PIECES = {
    "raven-familiar": {"from": "raven-1", "high": 145, "foot": (1162, 1848, 281, 132)},
    "tome-bound-cat": {"from": "cat-1", "high": 150, "foot": (1022, 1703, 607, 266)},
    "mystical-moth": {"from": "moth-4", "high": 200, "foot": (1024, 1892, 285, 92), "glow": (1020, 640, 800, .62), "amber": True, "moth": 1.22},
    "garden-gnome": {"from": "hall/gnome", "high": 132, "foot": (57, 238, 54, 14)},
    "pocket-dragon": {"from": "dragon-2", "high": 183, "foot": (920, 1732, 453, 215)},
    "gilded-painting": {"from": "painting-1", "high": 283, "ink": .8, "waist": .15},
    "detectives-magnifying-glass": {"from": "glass-3", "high": 244, "glass": [(1075, 720), (800, 800)]},
    "warding-candle": {"from": "candle-1", "high": 265, "glow": (1024, 150, 420, .5)},
    "cloak-of-the-story-weaver": {"from": "cloak-3", "high": 280},
    "the-revelers-mask": {"from": "mask-2", "high": 266, "nearer": 1.3},
    "the-soundscape-spire": {"from": "hall/music", "high": 229, "foot": (88, 402, 62, 22)},
    "the-wanderers-path": {"from": "hall/wanderer", "high": 175, "foot": (128, 285, 118, 40)},
}
# Made only when named on the command line: a second lamp for the moth, until the maintainer has chosen.
CHOICES = {
    "mystical-moth-lantern": {"from": "moth-5", "high": 196, "foot": (1024, 1892, 285, 92), "glow": (970, 860, 800, .55), "amber": True, "moth": 1.22},
}


def key(a):
    """Alpha from the magenta ground, with the ground's color taken out of the edge pixels. Then the rooms' candlelight."""
    ground = np.median(np.concatenate([a[:40].reshape(-1, 3), a[-40:].reshape(-1, 3)]), 0)
    k = (np.minimum(a[..., 0], a[..., 2]) - a[..., 1]) / (min(ground[0], ground[2]) - ground[1])
    alpha = 1 - np.clip((k - .10) / (.72 - .10), 0, 1)
    near = cv2.dilate((k > .5).astype("uint8"), np.ones((13, 13))) > 0
    alpha[~near] = 1                                              # violets inside a piece stay solid
    n, lab, stats, _ = cv2.connectedComponentsWithStats((alpha > .5).astype("uint8"))
    big = lab == 1 + stats[1:, 4].argmax()
    alpha[~big & (cv2.dilate(big.astype("uint8"), np.ones((9, 9))) == 0)] = 0   # stray specks
    f = (a - (1 - alpha[..., None]) * ground) / np.maximum(alpha[..., None], .05)
    spill = near & (np.minimum(f[..., 0], f[..., 2]) > f[..., 1] + 6)   # what is left of the pink at the edge
    for c in (0, 2):
        f[..., c] = np.where(spill, np.minimum(f[..., c], f[..., 1] + 6), f[..., c])
    f = f.clip(0, 255)
    grey = (f @ [.3, .59, .11])[..., None]
    f = (grey + (f - grey) * .94) * np.array([.89, .875, .85])     # a little darker, duller and warmer than drawn
    return np.dstack([f, alpha * 255])


def straighter(a, much):
    """The painting's pinched waist, widened by `much`. It is done as if seen from the front, or the wall's slant would bend it."""
    size, t = a.shape[0], np.tan(np.pi / 6)
    yy, xx = np.mgrid[:size, :size].astype("float32")
    front = yy + (xx - size / 2) * t                               # the row this pixel has when seen from the front
    wide = 1 + much * np.exp(-((front - 1040) / 260) ** 2)
    src = 1010 + (xx - 1010) / wide
    return cv2.remap(a.astype("float32"), src.astype("float32"), (front - (src - size / 2) * t).astype("float32"), cv2.INTER_CUBIC,
                     borderMode=cv2.BORDER_REPLICATE).clip(0, 255).astype(float)


def nearer(rgba, k):
    """The mask drawn k times as large and lower on its post, so that it is seen on a phone. The points fit mask-2.png."""
    yy, xx = np.mgrid[:2048, :2048]
    shelf_back = 1530 - (xx - 565) * np.tan(np.pi / 6)
    mask = (yy < np.minimum(shelf_back - 24, 1290)) & ~((yy > 1010) & (abs(xx - 1022) < 36) & (rgba[..., :3].max(2) < 110))
    front, back = rgba.copy(), rgba
    front[..., 3] *= mask
    back[..., 3] *= ~mask
    m = np.float32([[k, 0, 1022 * (1 - k)], [0, k, 1040 * (1 - k) + 180]])
    front[..., :3] *= front[..., 3:] / 255                          # premultiplied, so no edge color is mixed in
    front = cv2.warpAffine(front.astype("float32"), m, (2048, 2048), flags=cv2.INTER_CUBIC).clip(0, 255)
    al, under_al = front[..., 3:] / 255, back[..., 3:] / 255
    out = al + under_al * (1 - al)
    rgb = (front[..., :3] + back[..., :3] * under_al * (1 - al)) / np.maximum(out, 1e-3)
    return np.dstack([rgb.clip(0, 255), out * 255])


def larger_moth(rgba, k):
    """The moth drawn k times as large on its lamp. moth-4 and moth-5 have the same moth at two lamps, so it is what they share."""
    a, b = (np.asarray(Image.open(SOURCE / f"moth-{n}.png").convert("RGB")).astype("float32") for n in (4, 5))
    yy, xx = np.mgrid[:2048, :2048]
    same = (np.abs(blur(a, 1.5) - blur(b, 1.5)).max(2) < 30) & ((np.minimum(a[..., 0], a[..., 2]) - a[..., 1]) < 90) & (yy < 1100) & (xx > 990)
    same = cv2.morphologyEx(same.astype("uint8"), cv2.MORPH_OPEN, np.ones((3, 3)))
    beside = [(1050, 692), (1102, 692), (1080, 725), (1064, 758), (1048, 805), (1034, 845), (1022, 880), (1014, 930), (1012, 990), (1022, 1030), (1035, 1050), (1020, 1100), (960, 1100), (960, 740), (1050, 740)]
    cv2.fillPoly(same, [np.int32(beside)], 0)                               # bits of both lamps left of the lower wing
    n, lab, stats, _ = cv2.connectedComponentsWithStats(same)
    moth = cv2.morphologyEx((lab == 1 + stats[1:, 4].argmax()).astype("uint8"), cv2.MORPH_CLOSE, np.ones((9, 9)))
    moth = blur(cv2.dilate(moth, np.ones((3, 3))), 1)
    m = np.float32([[k, 0, 1190 * (1 - k)], [0, k, 610 * (1 - k)]])       # it grows from where it holds the lamp
    front = np.dstack([rgba[..., :3] * (rgba[..., 3:] / 255) * moth[..., None], rgba[..., 3] * moth])
    front = cv2.warpAffine(front.astype("float32"), m, (2048, 2048), flags=cv2.INTER_CUBIC).clip(0, 255)
    al, under_al = front[..., 3:] / 255, rgba[..., 3:] / 255
    out = al + under_al * (1 - al)
    return np.dstack([((front[..., :3] + rgba[..., :3] * under_al * (1 - al)) / np.maximum(out, 1e-3)).clip(0, 255), out * 255])


def see_through(rgba, points, keep=.72):
    """The clear part of a lens lets the wall through; its highlights stay."""
    rgb = rgba[..., :3].astype("float32")
    for x, y in points:
        seed = np.median(rgb[y - 9:y + 10, x - 9:x + 10].reshape(-1, 3), 0)
        close = (np.abs(rgb - seed).max(2) < 34).astype("uint8")
        n, lab = cv2.connectedComponents(close)
        lens = cv2.GaussianBlur((lab == lab[y, x]).astype("float32"), (0, 0), 3)
        rgba[..., 3] *= 1 - (1 - keep) * lens
    return rgba


def shrink(rgba, size):
    p = rgba.copy()
    p[..., :3] *= p[..., 3:] / 255
    way = Image.LANCZOS if size[0] < rgba.shape[1] else Image.BICUBIC
    p = np.dstack([np.asarray(Image.fromarray(p[..., c].astype("float32")).resize(size, way)) for c in range(4)])
    al = p[..., 3:].clip(0, 255)
    return np.dstack([(p[..., :3] / np.maximum(al, 1) * 255).clip(0, 255), al])


def under(rgba, color, opacity):
    """Something of one color, with its own opacity, behind a piece."""
    al = rgba[..., 3:] / 255
    o = al + opacity[..., None] * (1 - al)
    rgb = (rgba[..., :3] * al + np.array(color) * (o - al)) / np.maximum(o, 1e-3)
    return np.dstack([rgb.clip(0, 255), o * 255])


def inked(rgba, width):
    """A dark line around the outside, so the outline is as heavy as the room's after shrinking."""
    solid = (rgba[..., 3] / 255).astype("float32")
    r = int(np.ceil(width))
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    ring = cv2.GaussianBlur(cv2.dilate(solid, (np.hypot(xx, yy) <= width).astype("uint8")), (0, 0), .6)
    lens = (solid < .95) & (cv2.erode(solid, np.ones((7, 7))) > .5)       # no ink behind a clear lens
    return under(rgba, INK, np.where(lens, 0, np.maximum(ring, solid)))


def blur(a, s):
    return cv2.GaussianBlur(a.astype("float32"), (0, 0), s)


def make(name, spec):
    """The piece and its shadow in one box, that box in room px, and the foot in it."""
    old = spec["from"].startswith("hall/")
    if old:
        rgba = np.asarray(Image.open(HALL / (spec["from"][5:] + ".webp")).convert("RGBA")).astype(float)
    else:
        a = np.asarray(Image.open(SOURCE / (spec["from"] + ".png")).convert("RGB")).astype(float)
        rgba = key(straighter(a, spec["waist"]) if "waist" in spec else a)
        if "amber" in spec:                                        # lit glass must not keep the ground's pink
            red, green, blue = (rgba[..., c].copy() for c in range(3))
            rosy = np.clip((blue / np.maximum(green, 1) - .84) / .1, 0, 1) * (red > green)
            rgba[..., 0] -= rosy * np.maximum(red - green * 1.09, 0)
            rgba[..., 2] -= rosy * np.maximum(blue - green * .86, 0)
        if "moth" in spec:
            rgba = larger_moth(rgba, spec["moth"])
        if "nearer" in spec:
            rgba = nearer(rgba, spec["nearer"])
        if "glass" in spec:
            rgba = see_through(rgba, spec["glass"])
    ys, xs = np.where(rgba[..., 3] > 128)
    x0, y0, x1, y1 = max(xs.min() - 4, 0), max(ys.min() - 4, 0), xs.max() + 5, ys.max() + 5
    s = spec["high"] * X / (ys.max() + 1 - ys.min())
    rgba = rgba[y0:y1, x0:x1]
    size = (round(rgba.shape[1] * s), round(rgba.shape[0] * s))
    m = MARGIN
    piece = np.zeros((size[1] + 2 * m, size[0] + 2 * m, 4))
    piece[..., :3] = INK
    piece[m:-m, m:-m] = shrink(rgba, size)
    if not old:
        piece = inked(piece, spec.get("ink", 1.7))
    al = piece[..., 3] / 255
    h, w = al.shape
    yy, xx = np.mgrid[:h, :w]
    ys, xs = np.where(al > .5)
    seen = [int(xs.max() + 1 - xs.min()), int(ys.max() + 1 - ys.min())]
    if "foot" in spec:
        cx, cy, rx, ry = spec["foot"]
        fx, fy, rx, ry = (cx - x0) * s + m, (cy - y0) * s + m, rx * s, ry * s
        disc = lambda k, dx, dy: ((xx - fx - dx) / (rx * k)) ** 2 + ((yy - fy - dy) / (ry * k)) ** 2 < 1
        shadow = np.maximum(blur(disc(1.05, 2, 4), 4) * .55, blur(disc(1.22, 10, 7), 10) * .42)   # contact, then the soft cast to the lower right
    else:
        fx, fy = (xs.min() + xs.max() + 1) / 2, (ys.min() + ys.max() + 1) / 2
        cast = np.zeros_like(al)
        cast[14:, 18:] = al[:-14, :-18]
        shadow = np.maximum(blur(cast, 9) * .5, blur(al, 5) * .35)
    if "glow" in spec:                                             # warm light on what is behind; no ground color in it
        cx, cy, r, much = spec["glow"]
        far = np.hypot(xx - ((cx - x0) * s + m), yy - ((cy - y0) * s + m)) / (r * s)
        piece = under(piece, (255, 190, 96), much * np.clip(1 - far, 0, 1) ** 1.6)
    shadow = np.dstack([np.zeros((h, w, 3)), shadow * 255])
    ys, xs = np.where(np.maximum(piece[..., 3], shadow[..., 3]) >= 1.5)
    x0, y0 = (xs.min() // X - 1) * X, (ys.min() // X - 1) * X       # whole room pixels, and one to spare
    x1, y1 = (xs.max() // X + 2) * X, (ys.max() // X + 2) * X
    where = {"size": [int(x1 - x0) // X, int(y1 - y0) // X], "foot": [round(float(fx - x0) / X, 1), round(float(fy - y0) / X, 1)]}
    return piece[y0:y1, x0:x1], shadow[y0:y1, x0:x1], where, [v // X for v in seen]


def save(name, rgba):
    path = EXPORT / f"{name}.webp"
    Image.fromarray(rgba.round().clip(0, 255).astype("uint8")).save(path, quality=QUALITY, method=6)
    return path.stat().st_size


def cut_off(rgba):
    """The strongest opacity (0 to 255) at the box's edge. A glow or shadow that ends in a straight line shows on the wall."""
    a = rgba[..., 3]
    return float(max(a[0].max(), a[-1].max(), a[:, 0].max(), a[:, -1].max()))


def pink(rgba):
    v = rgba[rgba[..., 3] > 60]
    return int(((np.minimum(v[:, 0], v[:, 2]) - v[:, 1]) > 45).sum())


def export(name):
    piece, shadow, where, seen = make(name, (PIECES | CHOICES)[name])
    return name, where, seen, save(name, piece), save(name + "-shadow", shadow), pink(piece), max(cut_off(piece), cut_off(shadow))


def main(names):
    if not (SOURCE.is_dir() and HALL.is_dir()):
        sys.exit("Run this from the main checkout's root")
    if set(names) - set(PIECES | CHOICES):
        sys.exit(f"No such piece: {sorted(set(names) - set(PIECES | CHOICES))}")
    EXPORT.mkdir(parents=True, exist_ok=True)
    listed = EXPORT / "pieces.json"
    info = json.loads(listed.read_text(encoding="utf8")) if listed.exists() else {}
    bad = []
    with ProcessPoolExecutor(4) as pool:
        for name, info[name], seen, a, b, left, edge in pool.map(export, names or PIECES):
            print(f"{name}: seen {seen[0]} x {seen[1]}, {a} + {b} bytes, pink pixels {left}, box edge {edge:.0f}")
            if max(a, b) > MAX_FILE or left or edge > 6:
                bad.append(name)
    info = {n: info[n] for n in PIECES | CHOICES if n in info}
    listed.write_text(json.dumps(info, indent=1) + "\n", encoding="utf8")
    print("{\n" + ",\n".join(f'  "{n}": {json.dumps(v)}' for n, v in info.items()) + "\n}")
    files = [f for n in PIECES for f in (EXPORT / f"{n}.webp", EXPORT / f"{n}-shadow.webp") if f.exists()]   # not the choices, and not old-*.webp
    total = sum(f.stat().st_size for f in files)
    print(f"{len(files)} files, {total} bytes of {MAX_ALL}")
    if bad or total > MAX_ALL:
        sys.exit(f"Over budget, pink left, or cut off at the box: {bad or 'all together'}")


if __name__ == "__main__":
    main(sys.argv[1:])
