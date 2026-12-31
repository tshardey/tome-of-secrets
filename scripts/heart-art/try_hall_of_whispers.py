"""The Hall of Whispers' styles, reader, fixed things and spots on their places, to judge them. No AI here; the final cut is the export's.

  python <checkout>/scripts/heart-art/try_hall_of_whispers.py    # the checks, and tries/*.png

Run from the main checkout's root, after ruin_hall_of_whispers.py. Needs numpy, pillow and opencv-python-headless.
"""
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from cut_hall_of_whispers import DIR, FLOOR_SCALE, H, PIECES, SPOTS, W, WALL_SCALE, blur, free_box, shape
from ruin_hall_of_whispers import BENCH, BENCH_BOX, BENCHES, DOOR, MIRROR, MIRROR_BOX, MIRRORS, READER_BOX, ROSE_BOX, SLOPE, STONE
from try_cursed_tome import along_ink, keyed, shifts

OUT = DIR + "tries/"
HALL = "../hall-of-whispers/"  # keyed() looks in the Cursed Tome's folder


def lay(a, fig, x, y):
    """An RGBA picture over a float room, its left top at (x, y)."""
    f = np.asarray(fig, np.float32)
    part = a[y:y + f.shape[0], x:x + f.shape[1]]
    part[:] = part * (1 - f[..., 3:] / 255) + f[..., :3] * f[..., 3:] / 255


def style(name, box):
    f = np.asarray(keyed(HALL + name, crop=False), np.float32).copy()
    pink = np.minimum(f[..., 0], f[..., 2]) > f[..., 1] + 14  # specks of the ground between the thorns
    if "thorns" in name:
        f[pink, 0] = f[pink, 2] = f[pink, 1]
    return Image.fromarray(f.astype("uint8")).resize((box[2] - box[0], box[3] - box[1]), Image.LANCZOS)


def filled(alpha):
    """A figure with its holes: everything the picture's edge cannot be reached from."""
    flood = np.pad((alpha > .5).astype("uint8"), 1)
    cv2.floodFill(flood, None, (0, 0), 2)
    return (flood != 2)[1:-1, 1:-1]


# The floor's joints behind the left bench, in room px, from the crossings seen around it. The floor is the same mirrored on the right.
JOINTS = [[(765, 1033), (864, 1089), (962, 1146), (1062, 1203)], [(962, 1031), (1062, 1089), (1162, 1146), (1256, 1203)],
          [(962, 1031), (864, 1089), (765, 1145)], [(1162, 1029), (1062, 1089), (962, 1146), (862, 1203)], [(1260, 1087), (1162, 1146), (1062, 1203)]]


def lines(paths, width, down=0):
    im = Image.new("L", (2 * W, 2 * H))
    for p in paths:
        ImageDraw.Draw(im).line([(2 * x, 2 * (y + down)) for x, y in p], fill=255, width=width)
    return blur(np.asarray(im.resize((W, H), Image.BOX), np.float32) / 255, .7)


def around(a, known, s):
    """The light of the known px, carried over the unknown ones."""
    return blur(a * known[..., None], s) / np.maximum(blur(known, s), 1e-4)[..., None]


def bare_floor(a):
    """The room without its benches, as it is seen through a bought one: floor behind them, and the runner without their legs."""
    old = np.max([shape((W, H), [(x + dx, y) for x, y in BENCH]) for dx in BENCHES.values()], 0)
    old = cv2.dilate(old, np.ones((9, 9))) > 0
    paths = JOINTS + [[(W - 1 - x, y) for x, y in p] for p in JOINTS]
    dark, pale = lines(paths, 8)[..., None], lines(paths, 8, 4)[..., None]
    stone = (~old & (dark[..., 0] < .05) & (a.mean(2) > 75)).astype(np.float32)
    stone[:990] = stone[1204:] = 0
    new = around(a, stone, 60) + blur(np.random.default_rng(1).normal(0, 9, (H, W)).astype(np.float32), 1.1)[..., None]
    new = new * (1 + .13 * pale * (1 - dark))
    new = new * (1 - dark) + np.array([62, 53, 40]) * dark
    soft = blur(old.astype(np.float32), .8)[..., None]
    soft[1206:] = 0
    out = a * (1 - soft) + new * soft
    xs = np.arange(W)
    for y in range(1206, 1275):  # the runner goes on in rows
        ok = ~cv2.dilate(old[y].astype("uint8")[None], np.ones((1, 9)))[0].astype(bool)
        for c in range(3):
            out[y, old[y], c] = np.interp(xs[old[y]], xs[ok], np.convolve(a[y, :, c], np.ones(5) / 5, "same")[ok])
    return out


def benches(room, name):
    a = np.asarray(room, np.float32)
    fig = style(name, BENCH_BOX)
    a = bare_floor(a)
    for dx in BENCHES.values():
        lay(a, fig, BENCH_BOX[0] + dx, BENCH_BOX[1])
    return Image.fromarray(a.round().clip(0, 255).astype("uint8"))


def mirror_layers(room, name):
    """Two layers for the five bought frames, each color and opacity over the whole room: wall where a gilded frame looks out
    beside the new one, mirrored row by row; and the new frame, with glass inside it."""
    a = np.asarray(room, np.float32)
    walls, frames = (a.copy(), np.zeros((H, W), np.float32)), (a.copy(), np.zeros((H, W), np.float32))
    fig = style(name, MIRROR_BOX)
    x0, y0, x1, y1 = MIRROR_BOX
    inner = blur(filled(np.asarray(fig, np.float32)[..., 3] / 255).astype(np.float32), .8)[..., None]
    old = cv2.dilate(shape((W, H), MIRROR), np.ones((13, 13)))[y0:y1, x0:x1]
    old[520 - y0:] = 0  # below, the new frames cover the old one, and statues stand close beside it
    ys, xs = np.mgrid[:y1 - y0, :x1 - x0].astype(np.float32)
    left, right = 603 - x0, 809 - x0  # just outside the gilded frame
    beside = np.where((xs > left) & (xs < right), np.where(xs < (left + right) / 2, 2 * left - xs, 2 * right - xs), xs)
    glass = ((ys > 453 - y0) & (ys < 776 - y0) & (xs > 643 - x0) & (xs < 775 - x0)).astype(np.float32)  # glass and nothing else in the gilded frame
    real = glass * np.clip((ys - (453 - y0)) / 90, 0, 1)  # its stripes fade out upwards
    real = (real * np.clip(np.minimum(xs - (643 - x0), 775 - x0 - xs) / 6, 0, 1))[..., None]
    for dx, dy in MIRRORS:
        part = a[y0 + dy:y1 + dy, x0 + dx:x1 + dx]
        wide = a[y0 + dy:y1 + dy, x0 + dx - 60:x1 + dx + 60]
        wall = cv2.remap(wide, beside + 60, ys, cv2.INTER_LINEAR)
        free = (old == 0).astype(np.float32)
        wall = wall * np.clip(around(part, free, 24) / np.maximum(blur(wall, 24), 1), .4, 1.5)  # in the light of its own place
        low = around(part, glass, 45)
        low = low + (around(part, glass, 14) - low) * np.clip(blur(glass, 14) * 2, 0, 1)[..., None]
        grain = blur(np.random.default_rng(2).normal(0, 7, glass.shape).astype(np.float32), 1.1)[..., None]
        pane = part * real + (low * (1 + .1 * np.clip((453 - y0 - ys) / 200, 0, 1))[..., None] + grain) * (1 - real)
        here = np.s_[y0 + dy:y1 + dy, x0 + dx:x1 + dx]
        walls[0][here], walls[1][here] = wall, blur(old, 1)
        al = np.asarray(fig, np.float32)[..., 3:] / 255
        whole = al + inner * (1 - al)
        frames[0][here] = (np.asarray(fig, np.float32)[..., :3] * al + pane * inner * (1 - al)) / np.maximum(whole, 1e-3)
        frames[1][here] = whole[..., 0]
    return walls, frames


def mirrors(room, name):
    a = np.asarray(room, np.float32)
    for rgb, alpha in mirror_layers(room, name):
        a = a * (1 - alpha[..., None]) + rgb * alpha[..., None]
    return Image.fromarray(a.round().clip(0, 255).astype("uint8"))


SEATS = {"left bench, left seat": 0, "left bench, right seat": 173, "right bench, left seat": 742, "right bench, right seat": 742 + 173}
# Trousers and boots, in the close-up's room px: too like the bench to be told from it by color.
LEGS = [(121, 163), (164, 155), (163, 167), (157, 174), (159, 190), (171, 203), (171, 211), (160, 214), (161, 221), (153, 224), (141, 222), (131, 212), (132, 200), (127, 180)]


def reader_cut(room, scale=1):
    """The reader alone, as RGBA with `scale` px for one room px, and the left top of the picture in the room."""
    x0, y0, x1, y1 = READER_BOX
    im = Image.open(DIR + "reader-1.png").convert("RGB")
    was = np.asarray(room.crop(READER_BOX).resize(im.size, Image.LANCZOS), np.float32)
    d = blur(np.abs(np.asarray(im, np.float32) - was).max(2), 4)
    m = (d > 34).astype("uint8")
    k = im.width / (x1 - x0)
    cv2.fillPoly(m, [np.int32([((80 + x) * k, (80 + y) * k) for x, y in LEGS])], 1)
    m = filled(m).astype("uint8")
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (45, 45)))
    edge = max(cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=len)[:, 0]
    edge = along_ink(np.asarray(im.convert("L"), np.float32), edge[::6], reach=(-14, 20), half=4)
    alpha = Image.new("L", im.size)
    ImageDraw.Draw(alpha).polygon([tuple(p) for p in edge.tolist()], fill=255)
    fig = im.copy()
    fig.putalpha(alpha.filter(ImageFilter.GaussianBlur(1.5)))
    return fig.resize(((x1 - x0) * scale, (y1 - y0) * scale), Image.LANCZOS), (x0, y0)


def shaded(room, box, dark, soft):
    s = Image.new("L", room.size)
    ImageDraw.Draw(s).ellipse(box, fill=dark)
    return Image.composite(Image.new("RGB", room.size, (12, 11, 16)), room, s.filter(ImageFilter.GaussianBlur(soft)))


def sit(room, reader, dx=0):
    fig, (x, y) = reader
    room = shaded(room, (860 + dx, 1161, 960 + dx, 1182), 90, 4)  # on the seat
    room = shaded(room, (905 + dx, 1252, 962 + dx, 1272), 120, 4)  # below the boots
    room.paste(fig, (x + dx, y), fig)
    return room


# Fixed things: picture, part of it, height in room px, middle of the foot, and how far the foot's near edge lies below its middle.
THINGS = {"brazier": ("brazier-1", None, 215, (1360, 1355), 13), "candle": ("candle-cup-1", (0, 0, 1010, 2048), 43, (978, 1172), 5), "cup": ("candle-cup-1", (1010, 0, 2048, 2048), 32, (1006, 1176), 4)}
ON_FLOOR = {"candle": (820, 1306), "cup": (856, 1312)}  # before the benches are repaired
TRELLISES = ("trellis-left-2", "trellis-right-1")
LOWER = .96  # their height as drawn: keeps the hoop's leaves and the points off the pieces on the wall


def trellises(s=1):
    """The roses around both doors as color, opacity and shadow, `s` px for one room px, with the canvas's corner in the room."""
    x0, y0, x1, y1 = ROSE_BOX
    size, right = ((W - 2 * x0) * s, (y1 - y0) * s), (W - x0 - x1) * s
    canvas, shade = np.zeros((size[1], size[0], 4), np.float32), np.zeros(size[::-1], np.float32)
    here = size[1], (x1 - x0) * s
    M = np.float32([[1, 0, -5 * s], [0, 1, 4 * s]])  # the light comes from the middle of the hall
    wall = np.zeros(here, "uint8")
    ys, xs = np.mgrid[:here[0], :here[1]].astype(np.float32)
    floor = (1118 - SLOPE * (xs / s + x0 - 99) - y0) * s
    ys = floor - (floor - ys) / LOWER
    for poly, on in ((STONE, 1), (DOOR, 0)):
        cv2.fillPoly(wall, [np.int32([((x - x0) * s, (y - y0) * s) for x, y in poly])], on)
    for name, at, turned in zip(TRELLISES, (0, right), (False, True)):
        fig = keyed(HALL + name, crop=False).resize(here[::-1], Image.LANCZOS)
        f = np.asarray(fig.transpose(Image.FLIP_LEFT_RIGHT) if turned else fig, np.float32).copy()
        f[..., :3] *= f[..., 3:] / 255
        f = cv2.remap(f, xs, ys, cv2.INTER_CUBIC).clip(0, 255)
        f[..., :3] = (f[..., :3] * 255 / np.maximum(f[..., 3:], 1)).clip(0, 255)
        red = np.clip((f[..., 0] - np.maximum(f[..., 1], f[..., 2]) - 40) / 40, 0, 1)[..., None]
        f[..., :3] *= 1 - .14 * red  # no brighter than the velvet
        fall = blur(cv2.warpAffine(f[..., 3], M, here[::-1]), 2.2 * s) / 255 * .5 * wall
        side = np.s_[::-1] if turned else np.s_[:]
        canvas[:, at:at + here[1]], shade[:, at:at + here[1]] = f[:, side], fall[:, side]
    return canvas[..., :3], canvas[..., 3] / 255, shade, (x0, y0)


def furnish(room, ruined=False, only=None):
    for thing, (name, part, high, foot, rise) in THINGS.items():
        if only and thing not in only:
            continue
        x, y = ON_FLOOR.get(thing, foot) if ruined else foot
        fig = keyed(name, part)
        fig = fig.resize((max(1, round(fig.width * high / fig.height)), high), Image.LANCZOS)
        w = fig.width
        room = shaded(room, (x - w * .42, y - w * .17, x + w * .5, y + w * .2), 110, high / 37 if thing == "brazier" else 1.8)
        room.paste(fig, (round(x - w / 2), round(y - high + rise)), fig)
    if not only or "roses" in only:
        rgb, alpha, shade, (x, y) = trellises()
        a = np.asarray(room, np.float32).copy()
        for c, m in ((0, shade), (rgb, alpha)):
            part = a[y:y + alpha.shape[0], x:x + alpha.shape[1]]
            part[:] = part * (1 - m[..., None]) + c * m[..., None]
        room = Image.fromarray(a.round().clip(0, 255).astype("uint8"))
    return room


META = json.load(open(PIECES + "pieces.json"))
STANDING = [n for n, m in META.items() if m["foot"][1] > .7 * m["size"][1]]  # the others hang


TURNED = ("wall-3", "wall-4")  # their pieces are mirrored


def place(room, name, spot):
    """As the page does it, but with a mirrored piece's shadow mirrored too."""
    s, (x, y), turned = WALL_SCALE if spot.startswith("wall") else FLOOR_SCALE, SPOTS[spot], spot in TURNED
    (w, h), (fx, fy) = META[name]["size"], META[name]["foot"]
    for file in (name + "-shadow", name):
        fig = Image.open(f"{PIECES}{file}.webp").convert("RGBA").resize((round(w * s), round(h * s)), Image.LANCZOS)
        fig = fig.transpose(Image.FLIP_LEFT_RIGHT) if turned else fig
        room.paste(fig, (round(x - (w - fx if turned else fx) * s), round(y - fy * s)), fig)
    return room


FILL = {"altar": "tome-bound-cat", "floor-1": "raven-familiar", "floor-2": "herb-dragon", "floor-3": "garden-gnome", "floor-4": "mystical-moth", "wall-1": "gilded-painting", "wall-2": "cloak-of-the-story-weaver",
        "wall-3": "warding-candle", "wall-4": "the-revelers-mask", "bench-1": "coffee-elemental", "bench-2": "the-crossroads-fox", "bench-3": "pocket-dragon", "bench-4": "the-wanderers-path"}


def covers(spot, name):
    """The room px a piece hides at a spot, without its glow."""
    m = np.zeros((H, W), bool)
    (w, h), (fx, fy) = META[name]["size"], META[name]["foot"]
    s = WALL_SCALE if spot.startswith("wall") else FLOOR_SCALE
    al = np.asarray(Image.open(f"{PIECES}{name}.webp").convert("RGBA").getchannel("A").resize((round(w * s), round(h * s)), Image.LANCZOS)) > 140
    if spot in TURNED:
        al, fx = al[:, ::-1], w - fx
    x, y = round(SPOTS[spot][0] - fx * s), round(SPOTS[spot][1] - fy * s)
    m[y:y + al.shape[0], x:x + al.shape[1]] = al
    return m


def check_spots(room, ruin, cluttered, reader, styles):
    """Nothing that stands may hide a reader, a bench, a fixed thing or another spot's piece, and nothing broken may lie where it stands."""
    bad = 0
    fig, (x, y) = reader
    things = {}
    for seat, dx in SEATS.items():
        m = np.zeros((H, W), bool)
        m[y:y + fig.height, x + dx:x + dx + fig.width] = np.asarray(fig)[..., 3] > 128
        things["reader, " + seat] = m
    for name, al in {"wooden bench": shape((W, H), BENCH) > .5, **styles}.items():
        for side, dx in BENCHES.items():
            things[f"{name}, {side}"] = np.roll(al, dx, 1)
    base = np.asarray(room, np.float32)
    things["brazier"] = np.abs(np.asarray(furnish(room, only=["brazier"]), np.float32) - base).max(2) > 30
    _, alpha, _, (x, y) = trellises()
    things["roses"] = np.zeros((H, W), bool)
    things["roses"][y:y + alpha.shape[0], x:x + alpha.shape[1]] = alpha > .5
    standing = [s for s in SPOTS if not s.startswith("wall")]
    far = {t: cv2.distanceTransform((~m).astype("uint8"), cv2.DIST_L2, 5) for t, m in things.items()}
    hides = {s: np.any([covers(s, n) for n in STANDING], 0) for s in standing}
    for s in standing:
        ys, xs = np.where(hides[s])
        x0, y0, x1, y1 = free_box(s)
        inside = xs.min() >= x0 and xs.max() <= x1 and ys.min() >= y0 and ys.max() <= y1
        hit = [f"{t} ({int((hides[s] & m).sum())} px)" for t, m in things.items() if (hides[s] & m).any()] + [o for o in standing if o != s and (hides[s] & hides[o]).any()]
        gap = min((d[hides[s]].min(), t) for t, d in far.items())
        print(f"{s:8} foot {SPOTS[s]}  all {len(STANDING)} pieces: x {xs.min()}-{xs.max()}, y {ys.min()}-{ys.max()}, {'inside' if inside else 'OUTSIDE'} its free box; hides: {', '.join(hit) or 'nothing'}; nearest {gap[1]}, {gap[0]:.0f} px")
        bad += bool(hit)
    for s in (s for s in SPOTS if s.startswith("wall")):
        gap = min((far["roses"][covers(s, n)].min(), n) for n in META if n not in STANDING)
        ys, xs = np.where(covers(s, gap[1]))
        near = far["roses"][ys, xs].argmin()
        print(f"{s:8} nearest roses or trellis {gap[0]:.0f} px, with {gap[1]} at ({xs[near]}, {ys[near]})")
        bad += gap[0] < 6
    g = lambda im: blur(np.asarray(im.convert("L"), np.float32), 1)
    whole, broken, full = g(room), g(ruin), g(cluttered)
    lit = cv2.GaussianBlur(broken, (0, 0), 30) / cv2.GaussianBlur(whole, (0, 0), 30)
    for s in SPOTS:
        x0, y0, x1, y1 = map(round, free_box(s))
        cut = np.s_[y0:y1, x0:x1]
        print(f"{s:8} in the ruin {100 * (np.abs(broken - whole * lit)[cut] > 22).mean():4.1f} percent of its box is drawn otherwise; clutter over it {100 * (np.abs(full - broken)[cut] > 6).mean():.1f} percent")
    return bad


FIXED = {"border, left top": (470, 30, 560, 90), "border, right top": (2160, 30, 2250, 90), "border, left foot": (470, 1360, 560, 1425), "border, right foot": (2160, 1360, 2250, 1425), "left door": (205, 560, 400, 1055), "right door": (2320, 560, 2515, 1055),
         **{f"mirror {i + 1}'s frame": (612 + dx, 256 + dy, 802 + dx, 440 + dy) for i, (dx, dy) in enumerate(MIRRORS)},
         "monk": (815, 570, 930, 860), "veiled one": (1140, 575, 1250, 860), "knight": (1470, 565, 1590, 860), "keeper": (1830, 575, 1910, 660), "altar and step": (1105, 785, 1615, 985), "sconce 1": (850, 350, 895, 440), "sconce 4": (1828, 350, 1873, 440)}


if __name__ == "__main__":
    if sys.argv[1:]:
        sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True)
    room, ruin, cluttered = (Image.open(DIR + n).convert("RGB") for n in ("restored.png", "ruined.png", "cluttered.png"))
    g = lambda im: blur(np.asarray(im.convert("L"), np.float32), 1)
    worst = shifts(g(ruin), g(room), FIXED, "ruined")
    print("largest shift", worst, "px, in", len(FIXED), "places")
    reader = reader_cut(room)
    alphas = {}
    for name in ("bench-stone-1", "bench-iron-1"):
        al = np.zeros((H, W), bool)
        al[BENCH_BOX[1]:BENCH_BOX[3], BENCH_BOX[0]:BENCH_BOX[2]] = np.asarray(style(name, BENCH_BOX))[..., 3] > 128
        alphas[name[:-2]] = al
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda n: (benches if n.startswith("bench") else mirrors)(room, n).save(OUT + n[:-2] + ".png"), ("bench-stone-1", "bench-iron-1", "mirror-thorns-1", "mirror-moons-1")))
    sit(furnish(room), reader).save(OUT + "furnished.png")
    sit(furnish(ruin, ruined=True), reader).save(OUT + "furnished-ruined.png")
    full = furnish(room)
    for spot in sorted(FILL, key=lambda s: SPOTS[s][1]):
        full = place(full, FILL[spot], spot)
    for dx in SEATS.values():
        full = sit(full, reader, dx)
    full.save(OUT + "thirteen.png")
    sys.exit(int(worst > 1 or check_spots(room, ruin, cluttered, reader, alphas) > 0))
