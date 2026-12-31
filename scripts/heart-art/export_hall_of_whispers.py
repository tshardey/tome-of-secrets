"""The Hall of Whispers in layers and masks: the files of assets/images/hall-of-whispers/v1/, and the JSON of the room. No AI here.

  python <checkout>/scripts/heart-art/export_hall_of_whispers.py           # hall-of-whispers/export/ and hall-of-whispers/room.json, then the checks
  python <checkout>/scripts/heart-art/export_hall_of_whispers.py check     # the checks alone: the list of files, their budgets, and what a visit loads

Run from the main checkout's root, after ruin_hall_of_whispers.py. Needs numpy, pillow and opencv-python-headless.
What is under the colors (`stack`) has every candle out. Flames and candlelight are layers of their own over the colors.
"""
import glob
import heapq
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from cut_cursed_tome import changed, low
from cut_hall_of_whispers import ARCH, DIR, FLOOR_SCALE, FREE, H, SPOTS, W, WALL_SCALE, shape
from export_cursed_tome import TONES, light, over
from ruin_hall_of_whispers import BENCH, BENCH_BOX, BENCHES, MIRROR, MIRROR_BOX, MIRRORS, READER_BOX, STONE_BOXES
from try_cursed_tome import keyed
from try_hall_of_whispers import BUNCHES, HALL, ON_FLOOR, ROSES, THINGS, around, bare_floor, lay, mirror_layers, reader_cut, style

ART = ".superpowers/heart-of-the-library/"
OUT = ART + "hall-of-whispers/export/"
JSON = ART + "hall-of-whispers/room.json"
SIZE = (H, W)
UNIT = W / 640  # room px in one unit of the scene's view

DECLUTTER, REPAIR, FUSE = "declutter-hall-of-whispers", "repair-hall-of-whispers", "fuse-shattered-glass"
WALLS, FRAMES, SEATING = "whispers-walls", "whispers-mirrors", "whispers-benches"
STACK = ["ruined", "shell", "doors", "statues", "benches", "mirrors", "mirrors-thorns-wall", "mirrors-moons-wall"]
OVER = ["mirrors-thorns", "mirrors-moons", "benches-stone", "benches-iron", "clutter", "glow", "glow-altar"]
# Where the outline of the wall changes: at its hole, and where a gilded frame looks out beside a bought one.
MASKED = ["shell", "mirrors-thorns-wall", "mirrors-moons-wall"]
OVERLAP = 24  # px of the room; on a phone a px of the screen is eight to ten of them
WALL_COLORS = {"whispers-walls-light-grey": "#867d74", "whispers-walls-dark-grey": "#4a4a4a", "whispers-walls-red": "#7a3730", "whispers-walls-wine": "#4d3131"}

flip = lambda poly: [(W - 1 - x, y) for x, y in poly]
moved = lambda poly, dx, dy=0: [(x + dx, y + dy) for x, y in poly]
square = lambda x0, y0, x1, y1: [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]

# Outlines in room px, along the middle of the ink.
MONK = [(874, 577), (887, 582), (892, 591), (891, 607), (897, 620), (909, 636), (908, 641), (918, 662), (926, 693), (920, 721), (911, 738), (914, 791), (910, 800), (913, 838), (925, 838), (932, 876), (932, 950), (809, 950), (809, 876), (818, 838), (824, 838),
        (829, 798), (825, 791), (832, 748), (839, 741), (826, 723), (816, 693), (831, 637), (847, 615), (857, 608), (852, 597), (857, 584)]
VEILED = [(1196, 581), (1209, 587), (1215, 609), (1221, 626), (1232, 646), (1239, 676), (1239, 690), (1238, 718), (1237, 790), (1233, 812), (1229, 821), (1235, 838), (1243, 838), (1248, 875), (1248, 950), (1133, 950), (1133, 875), (1143, 838), (1152, 838), (1158, 826), (1155, 818), (1156, 718), (1153, 679), (1162, 651), (1168, 639), (1177, 612), (1183, 587)]
KNIGHT = [(1528, 569), (1541, 580), (1545, 596), (1542, 616), (1554, 616), (1566, 622), (1577, 647), (1578, 659), (1584, 684), (1576, 696), (1562, 701), (1562, 709), (1568, 710), (1571, 734), (1578, 818), (1576, 825), (1573, 821), (1562, 762), (1563, 790), (1561, 807), (1561, 838), (1577, 838), (1585, 876), (1585, 950),
          (1472, 950), (1472, 876), (1478, 838), (1496, 838), (1493, 801), (1491, 757), (1489, 746), (1494, 712), (1499, 701), (1484, 696), (1472, 684), (1479, 657), (1478, 647), (1490, 623), (1502, 617), (1514, 616), (1512, 596), (1515, 579)]
KEEPER = [(1848, 582), (1865, 587), (1871, 598), (1869, 609), (1862, 620), (1875, 630), (1872, 637), (1886, 648), (1893, 682), (1898, 746), (1905, 807), (1900, 816), (1891, 825), (1896, 838), (1902, 838), (1911, 877), (1911, 950), (1787, 950), (1789, 877), (1796, 838), (1806, 838), (1809, 822), (1801, 818), (1796, 808), (1798, 784), (1804, 734),
          (1806, 701), (1811, 679), (1818, 651), (1829, 640), (1826, 630), (1837, 623), (1833, 609), (1829, 600), (1834, 586)]
ALTAR = [(1267, 790), (1452, 790), (1467, 829), (1466, 836), (1459, 843), (1461, 900), (1262, 900), (1262, 843), (1254, 836), (1254, 823)]
STEP = [(1133, 884), (1585, 884), (1614, 960), (1614, 984), (1104, 984), (1104, 960)]
DOOR = [(306, 561), (333, 571), (364, 600), (383, 638), (391, 673), (398, 675), (393, 711), (391, 723), (391, 902), (398, 908), (398, 952), (372, 966), (356, 961), (252, 1025), (252, 1036), (223, 1054), (210, 1052), (210, 1000), (215, 994), (214, 804), (210, 761), (216, 757), (218, 738), (225, 685), (245, 638), (271, 600)]
SCONCE = [(861, 352), (870, 353), (879, 354), (880, 368), (878, 383), (888, 387), (882, 393), (887, 409), (883, 422), (876, 429), (875, 436), (870, 440), (866, 436), (864, 429), (858, 422), (854, 409), (860, 395), (853, 387), (863, 383)]
RING = [(861, 396), (857, 404), (857, 413), (861, 420), (867, 425), (874, 425), (880, 420), (884, 412), (884, 404), (880, 396)]  # wall is seen through it, beside its shaft
SHAFT = [(863, 392), (863, 416), (867, 421), (873, 421), (877, 416), (877, 392)]
SCONCES = [0, 327, 653, 979]
STATUES = [MONK, VEILED, KNIGHT, KEEPER]
STONE = [(99, 378), (514, 146), (2205, 146), (2620, 378), (2620, 1118), (2207, 877), (512, 877), (99, 1118)]  # all three walls
# Whose a change is, by where it lies. The rest of the room is the shell's.
KEYS = square(1815, 936, 1962, 1032)  # the fallen arm, on the floor
GROUND = [square(705 + dx - 104, 879, 705 + dx + 104, 936) for dx, dy in MIRRORS if not dy]  # where the shards lie
RUNNER = square(580, 1201, 2144, 1346)
SEATS = [square(783, 1048, 1198, 1275), square(1518, 1048, 1942, 1275)]
BASE = square(607, 1206, 2110, 1342)  # the whole runner
HOLE = (800, 180, 920, 300)
# Flames: foot of the wick and height.
FLAMES = {"glow": [(870 + dx, 349, 30) for dx in SCONCES], "glow-altar": [(1272, 883, 26), (1448, 883, 26)]}
WARM = [(712, 665), (1078, 722), (1400, 640), (1690, 732), (2020, 682)]  # candlelight in the glass


def pic(name):
    return np.asarray(Image.open(f"{DIR}{name}.png").convert("RGB"), np.float32)


def zone(*polys, soft=0, by=0):
    m = np.max([shape(SIZE[::-1], p) for p in polys], 0)
    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * by + 1,) * 2)) if by else m
    return low(m, soft) if soft else m


def blob(x, y, s, t=None):
    ys, xs = np.ogrid[:H, :W]
    return np.exp(-((xs - x) ** 2 / (2 * s * s) + (ys - y) ** 2 / (2 * (t or s) ** 2))).astype(np.float32)


GLASS = [moved(MIRROR, dx, dy) for dx, dy in MIRRORS]


def cold_room(room, ruin):
    """The finished room in the ruin's light, without a flame: where both show the same, both are as light."""
    cold = room
    for wide in (40, 11):
        d = np.abs(low(cold * low(ruin, 40) / low(cold, 40), 1.5) - low(ruin, 1.5)).max(2)
        same = 1 - cv2.dilate((d > 9).astype("uint8"), np.ones((13, 13), "uint8")).astype(np.float32)
        same *= 1 - zone(*GLASS, RUNNER, *SEATS)  # drawn anew: their light comes from around them
        part = np.clip(low(same, wide) * 4, 0, 1)[..., None]
        near, far = (around(ruin, same, s) / np.maximum(around(cold, same, s), 1) for s in (wide, 90))
        cold = cold * np.clip(near * part + far * (1 - part), .4, 1.6)
    # A crack runs through the first sconce's light, so its halo is measured at the other three.
    near = [np.s_[260:460, 870 + dx - 58:870 + dx + 58] for dx in SCONCES]
    halo = np.mean([low(cold[here], 7) / low(ruin[here], 7) for here in near[1:]], 0)
    edge = blob(870, 350, 26, 42)[near[0]][..., None]
    cold[near[0]] /= 1 + (halo - 1) * np.clip(edge * 2, 0, 1)
    pane = zone(*GLASS, soft=2)
    for x, y in WARM:  # the glow layer brings the warm light in the glass back
        here = blob(x, y, 40, 62) * pane
        more = np.clip(low(cold[..., 0] - cold[..., 2], 5) + 6, 0, None) * np.clip(here * 2.2, 0, 1)
        cold = cold - more[..., None] * np.array([.8, .38, 0], np.float32)
    for x, y, _ in FLAMES["glow-altar"]:  # the altar's stone is gray again near its candles
        more = np.clip(low(cold[..., 0] - cold[..., 2], 3) - 24, 0, None) * np.clip(1.6 * blob(x, y - 5, 55), 0, 1)
        cold = cold - more[..., None] * np.array([.6, .3, -.3], np.float32)
    return cold.clip(0, 255)


def repairs(ruin, cold):
    """Each layer holds what its step changes and nothing else, so it meets the ruin where both are alike."""
    new = changed(cold, ruin)
    fine = np.abs(low(cold, .8) - low(ruin, .8)).max(2)  # hairline cracks are too thin for `changed`
    _, lab, stats, _ = cv2.connectedComponentsWithStats((low(fine, .8) > 5).astype("uint8"))
    long = np.maximum(stats[:, 2], stats[:, 3]) >= 14
    long[0] = False
    new = np.maximum(new, low(cv2.dilate(long[lab].astype("uint8"), np.ones((9, 9), "uint8")).astype(np.float32), 1.5))
    candles = np.maximum(zone(*[p for x, y, _ in FLAMES["glow-altar"] for p in (square(x - 9, y - 1, x + 9, 922), square(x - 16, 916, x + 16, 958))], soft=.8), zone(*[square(x - 5, y - 32, x + 5, y + 2) for x, y, _ in FLAMES["glow-altar"]], soft=2.5))
    statues = zone(*STATUES, ALTAR, STEP, by=5, soft=1)
    own = {"mirrors": np.maximum(zone(*GLASS, by=3, soft=1), zone(*GROUND, soft=1)) * (1 - statues),
           "doors": zone(DOOR, flip(DOOR), by=4, soft=1), "statues": np.maximum(statues, zone(KEYS, soft=2)), "benches": zone(RUNNER, *SEATS, soft=1)}
    whole = {"benches": zone(BASE, *[moved(BENCH, dx) for dx in BENCHES.values()], soft=.8), "mirrors": zone(*[moved(square(640, 446, 776, 778), dx, dy) for dx, dy in MIRRORS], soft=1)}
    out = {name: (cold, np.maximum(new, whole.get(name, 0)) * part) for name, part in own.items()}
    out["statues"] = cold, out["statues"][1] * (1 - candles)
    # No damage near a flame, but for the crack that runs past the first sconce.
    flames = zone(*[square(870 + dx - 48, 280, 870 + dx + 48, 446) for dx in SCONCES[1:]], square(862, 314, 878, 352), SCONCE, by=2, soft=1)
    out["shell"] = cold, new * np.prod([1 - part for part in own.values()], 0) * (1 - flames) * zone([(60, 60), (2660, 60), (2660, 1420), (60, 1420)], soft=2)
    return out


def ridges(dark, inside, sure):
    """Which px belong to the wall: grown from the sure px of both sides, palest first, so the two meet in the middle of the ink."""
    label = np.where(sure, inside.astype("uint8") + 1, 0).astype("uint8")
    edge = (label > 0) & (cv2.erode((label > 0).astype("uint8"), np.ones((3, 3))) == 0)
    heap = [(0., int(y), int(x)) for y, x in zip(*np.where(edge))]
    heapq.heapify(heap)
    while heap:
        level, y, x = heapq.heappop(heap)
        for v, u in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= v < H and 0 <= u < W and not label[v, u]:
                label[v, u] = label[y, x]
                heapq.heappush(heap, (max(level, float(dark[v, u])), v, u))
    return label == 2


def wall(cold):
    """The three walls' stone without everything that stands or hangs before it, up to the middle of its ink."""
    dark = 255 - low(cold.mean(2), .7)
    things = [(STATUES + [ALTAR, STEP, DOOR, flip(DOOR)] + [moved(SCONCE, dx) for dx in SCONCES], 7), (GLASS, 4)]
    inside, sure = zone(STONE) > .5, np.ones(SIZE, bool)
    for polys, band in [([STONE], 7), *things]:
        m = (zone(*polys) > .5).astype("uint8")
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * band + 1,) * 2)
        sure &= (cv2.dilate(m, k) == 0) | (cv2.erode(m, k) > 0)
        if polys[0] is not STONE:
            inside &= m == 0
    out = low(ridges(dark, inside, sure).astype(np.float32), .7)
    # Between the leaves of a gilded arch and beside its pinnacles there is wall too: whatever is reached from outside before ink or bronze.
    gray, bronze = low(cold.mean(2), .5), low(cold[..., 0] - cold[..., 2], .5) > 16
    frames, near = zone(*GLASS) > .5, zone(*GLASS, by=6) > .5
    depth = cv2.distanceTransform(frames.astype("uint8"), cv2.DIST_L2, 5)
    known = (out > .5) & ~near
    _, lab = cv2.connectedComponents((((gray > 44) & ~bronze & near & (depth < 30)) | known).astype("uint8"), connectivity=4)
    shallow = [i for i in np.unique(lab[near & (lab > 0)]) if np.median(depth[lab == i]) < 11]  # a pocket shut in by a joint
    reached = np.isin(lab, np.union1d(np.unique(lab[known]), shallow)) & near & (lab > 0)
    beside = near & ~bronze & (zone(*GLASS, by=2) < .5)
    ink = cv2.dilate((reached | beside).astype("uint8"), np.ones((5, 5), "uint8")) * (gray < 50) * near
    reached = reached | beside | (ink > 0)
    x0, y0, x1, y1 = MIRROR_BOX
    boxes = [np.s_[y0 + dy:y1 + dy, x0 + dx:x1 + dx] for dx, dy in MIRRORS]
    most = cv2.medianBlur((np.sum([reached[box] for box in boxes], 0) >= 3).astype("uint8"), 3)  # five times the same frame, so they vote
    most[446 - y0:] &= (depth[boxes[0]] < 8)[446 - y0:]  # below the arch the frame has no gaps, only shaded bronze
    most[~near[boxes[0]]] = 1
    for box in boxes:
        out[box] = np.where(near[box], low(most.astype(np.float32), .7), out[box])
    holes = zone(*[moved(RING, dx) for dx in SCONCES], soft=.7) * (1 - zone(*[moved(SHAFT, dx) for dx in SCONCES], soft=.7))
    return np.maximum(out, holes)


def hole_of(ruin, cold):
    """The hole in the wall, up to its ink."""
    x0, y0, x1, y1 = HOLE
    dark = (low(ruin.mean(2), 1)[y0:y1, x0:x1] < 62).astype("uint8")
    dark = cv2.morphologyEx(dark, cv2.MORPH_OPEN, np.ones((9, 9), "uint8"))  # without the joints and cracks that run into it
    _, lab, stats, _ = cv2.connectedComponentsWithStats(dark)
    out = np.zeros(SIZE, np.float32)
    out[y0:y1, x0:x1] = lab == 1 + np.argmax(stats[1:, 4])
    return low(out, .7)


def stone_masks(walls, hole, slivers):
    """`stone-walls` is wall whatever has been done. Each piece adds the rest while it shows, and `-ruined` while it does not.
    The browser scales and places each mask on its own, so they overlap where both are wall, or a line would show between them."""
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * OVERLAP + 1,) * 2)
    out = {"stone-walls": walls * (1 - hole)}
    for name, add, target in [("stone-shell", hole, walls)] + [(f"stone-{n}", a, np.maximum(walls, a)) for n, a in slivers.items()]:
        out[name] = np.where(cv2.dilate((add > .5).astype("uint8"), k) > 0, target, 0)
        out[name + "-ruined"] = np.zeros(SIZE, np.float32)
    return out


def stone_colors(cold, walls):
    """What the two flat colors must be for lit stone to take on each wall color."""
    lit = float(np.percentile(cold.mean(2)[walls > .95], 75))
    out = {}
    for name, color in WALL_COLORS.items():
        g = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)]) / lit
        code = lambda v: "#" + "".join(f"{round(float(c) * 255):02x}" for c in v)
        out[name] = {"swatch": color, "stone": {"dodge": code(1 - 1 / np.maximum(g, 1)), "multiply": code(np.minimum(g, 1))}}
    return out, lit


def bought_benches(whole, name):
    """A bench over each wooden one, with painted floor and runner where the old one would look out."""
    bare = bare_floor(whole)
    fig = np.asarray(style(f"bench-{name}-1", BENCH_BOX), np.float32)
    alpha = zone(*[moved(BENCH, dx) for dx in BENCHES.values()], by=5, soft=.8)
    x0, y0, x1, y1 = BENCH_BOX
    for dx in BENCHES.values():
        lay(bare, fig, x0 + dx, y0)
        alpha[y0:y1, x0 + dx:x1 + dx] = np.maximum(alpha[y0:y1, x0 + dx:x1 + dx], fig[..., 3] / 255)
    return bare, alpha


def clutter(ruin):
    """The stones where they differ from the ruin, and the webs as pale threads."""
    full, web, k = pic("cluttered"), np.array([204, 205, 203], np.float32), W / 2576
    stones = zone(*[square(*[v * k for v in box]) for box in STONE_BOXES], by=6, soft=3) * changed(full, ruin, least=7, faint=4, grow=5)
    thread = np.clip((full - ruin).mean(2) / np.maximum((web - ruin).mean(2), 20), 0, .85) * (1 - stones)
    thread = np.where(thread > .02, thread, 0)
    part = (thread / np.maximum(thread + stones, 1e-4))[..., None]
    return full * (1 - part) + web * part, np.maximum(stones, thread)


def shine(lit, dark):
    """What candlelight does, as a color and the least opacity that gives it. It takes blue away too, or yellow light would turn pink."""
    gain = lit - dark
    alpha = np.clip(np.where(gain > 0, gain / (256 - dark), -gain / np.maximum(dark, 1)).max(2) * 1.1, 0, 1)
    return np.clip(dark + gain / np.maximum(alpha, .02)[..., None], 0, 255), alpha


def glows(room, whole):
    """What candlelight adds to the finished room, shared out between the four sconces and the two candles on the altar's step."""
    gray = low(whole.mean(2), 1)
    pale = (gray > low(gray, 9) - 3).astype(np.float32)  # measured on the stone, not on its ink, or the stone would stay too dark
    wide_dark = around(whole, pale, 9)
    wide = around(room, pale, 9) - wide_dark
    wide *= np.clip((wide[..., 0] - 1) / 3, 0, 1)[..., None]  # only where it is lighter
    pane = zone(*GLASS, soft=2)
    reach = {"glow": np.sum([blob(870 + dx, 350, 95, 110) for dx in SCONCES], 0) + 1.5 * pane * np.max([blob(x, y, 60, 90) for x, y in WARM], 0),
             "glow-altar": np.sum([blob(x, 885, 75, 75) for x, *_ in FLAMES["glow-altar"]], 0) + .9 * blob(1360, 1040, 260, 110) + .7 * blob(1360, 800, 210, 130) * (1 - pane)}
    near_rgb, bright = light(room, whole)
    out = {}
    for name, flames in FLAMES.items():
        share = reach[name] / (sum(reach.values()) + .06)
        rgb, alpha = shine(wide_dark + wide * share[..., None], wide_dark)
        close = np.max([blob(x, y - high * .35, 13, 19) for x, y, high in flames], 0)
        close = np.maximum(np.clip(close * 1.8, 0, 1), zone(*[square(x - 9, y + 2, x + 9, y + 36) for x, y, _ in flames], soft=1.5))  # and the candle itself
        flame = zone(*[[(x + dx, y + dy) for dx, dy in ((0, -high - 3), (5, -high * .6), (7, -high * .28), (4, 1), (-4, 1), (-7, -high * .28), (-5, -high * .6))] for x, y, high in flames], soft=1) * np.clip((room[..., 0] - 105) / 60, 0, 1)
        near = bright * close
        rgb = np.where((near > alpha)[..., None], near_rgb, rgb)
        out[name] = rgb * (1 - flame[..., None]) + room * flame[..., None], np.maximum(np.maximum(alpha, near), flame)
    return out


def build():
    room, ruin = pic("restored"), pic("ruined")
    cold = cold_room(room, ruin)
    layers = {"ruined": (ruin, np.ones(SIZE, np.float32))} | repairs(ruin, cold)
    whole = ruin
    for name in ("shell", "doors", "statues", "benches", "mirrors"):
        whole = over(whole, layers[name])
    with ThreadPoolExecutor(6) as pool:
        frames = {n: pool.submit(mirror_layers, whole, f"mirror-{n}-1") for n in ("thorns", "moons")}
        seats = {n: pool.submit(bought_benches, whole, n) for n in ("stone", "iron")}
        mess, glow, walls = pool.submit(clutter, ruin), pool.submit(glows, room, whole), pool.submit(wall, whole)
        layers |= {f"benches-{n}": job.result() for n, job in seats.items()}
        for n, job in frames.items():
            layers[f"mirrors-{n}-wall"], layers[f"mirrors-{n}"] = job.result()
        layers |= {"clutter": mess.result()} | glow.result()
        walls = walls.result()
    # Under a bought frame there is wall wherever the gilded one was: the new frame lies over the color and hides the rest.
    slivers = {f"mirrors-{n}-wall": layers[f"mirrors-{n}-wall"][1] for n in ("thorns", "moons")}
    return layers, stone_masks(walls, hole_of(ruin, cold), slivers), *stone_colors(whole, walls)


def box_of(alpha, least=.012):
    ys, xs = np.where(alpha > least)
    return max(int(xs.min()) - 2, 0), max(int(ys.min()) - 2, 0), min(int(xs.max()) + 3, alpha.shape[1]), min(int(ys.max()) + 3, alpha.shape[0])


def percent(x0, y0, x1, y1):
    return [round(v, 3) for v in (x0 / W * 100, y0 / H * 100, (x1 - x0) / W * 100, (y1 - y0) / H * 100)]


def save(name, rgb, alpha, quality=86, origin=(0, 0), scale=1, edge=90):
    """A cropped picture; `scale` of its px are one px of the room, and its corner lies at `origin`."""
    x0, y0, x1, y1 = box_of(alpha)
    a = np.where(alpha > .012, alpha, 0).clip(0, 1) * 255
    Image.fromarray(np.dstack([rgb.clip(0, 255), a]).round().astype("uint8")[y0:y1, x0:x1]).save(f"{OUT}{name}.webp", quality=quality, method=6, alpha_quality=edge)
    return percent(*(o + v / scale for o, v in zip(origin * 2, (x0, y0, x1, y1))))


# The reader's skin in the close-up at two px for one of the room.
FACE = [(378, 222), (388, 206), (398, 194), (432, 194), (428, 215), (420, 229), (407, 238), (402, 245), (392, 238)]
HANDS = [[(364, 336), (384, 328), (414, 340), (414, 352), (386, 365), (364, 361)], [(462, 336), (476, 321), (489, 316), (492, 334), (481, 350), (462, 346)]]
LEFTOVER = [(328, 441), (339, 441), (339, 458), (328, 452)]  # a bit of the cushion below the sleeve


def figures(room):
    fig, at = reader_cut(room, 2)
    a = np.asarray(fig, np.float32)
    part = lambda polys, soft=0: np.max([shape(fig.size, p, soft) for p in polys], 0)
    rgb, alpha = a[..., :3], a[..., 3] / 255 * (1 - part([LEFTOVER], .8))
    shade = np.zeros(alpha.shape, np.float32)  # on the seat, and below the boots; as in try_hall_of_whispers.py
    for (x0, y0, x1, y1), dark in (((860, 1161, 960, 1182), 90), ((905, 1252, 962, 1272), 120)):
        m = Image.new("L", fig.size)
        ImageDraw.Draw(m).ellipse([2 * (v - o) for v, o in zip((x0, y0, x1, y1), at * 2)], fill=dark)
        shade = np.maximum(shade, low(np.asarray(m, np.float32) / 255, 8))
    places = {"reader": save("reader", rgb, alpha, 86, at, 2), "reader-shadow": save("reader-shadow", np.zeros_like(rgb), shade, 60, at, 2)}
    lum = rgb @ np.array([.3, .59, .11], np.float32)
    warm = np.clip((rgb[..., 0] / (rgb[..., 2] + 1) - 1.25) / .15, 0, 1)
    hands = part(HANDS)
    skin = warm * (part([FACE]) * np.clip((lum - 45) / 25, 0, 1) + hands * np.clip((lum - 95) / 25, 0, 1)) * alpha
    skin = low(cv2.medianBlur((skin.clip(0, 1) * 255).astype("uint8"), 3).astype(np.float32) / 255, .7)
    level = lum / np.percentile(lum[(hands > 0) & (skin > .8)], 80)
    for tone, color in TONES.items():  # as in export_figures.py: shadows lose blue and green first, so they stay warm
        c = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
        places[f"skin-{tone}"] = save(f"skin-{tone}", c * (np.clip(level, 0, 1.12) ** .85)[..., None] ** np.array([.9, 1.08, 1.2], np.float32), skin, 86, at, 2)
    return places


def thing_parts(name, thing=None):
    """A fixed thing and its shadow on one canvas, two px for one room px, with the canvas's corner in the room."""
    file, part, high, (x, y), rise = thing or THINGS[name]
    fire = high / 180 if name == "brazier" else 0  # its light on the floor grows with it
    s, pad = 2, round(150 * fire) or 30
    fig = keyed(file, part)
    fig = fig.resize((round(fig.width * high * s / fig.height), high * s), Image.LANCZOS)
    w, h = fig.width + 2 * pad * s, fig.height + 2 * pad * s
    a = np.zeros((h, w, 4), np.float32)
    a[pad * s:pad * s + fig.height, pad * s:pad * s + fig.width] = np.asarray(fig, np.float32)
    rgb, alpha = a[..., :3], a[..., 3] / 255
    fx, fy = w / 2, (pad + high - rise) * s  # the foot on this canvas
    shade = np.zeros((h, w), np.float32)
    cv2.ellipse(shade, (round(fx + fig.width * .04), round(fy + fig.width * .015)), (round(fig.width * .46), round(fig.width * .185)), 0, 0, 360, .43, -1)
    shade = low(shade, (4.9 * fire or 1.8) * s)
    if fire:
        yy, xx = np.mgrid[:h, :w].astype(np.float32) / s
        rx, ry = xx - fx / s, yy - fy / s
        floor = np.clip((1376 - y - ry) / 4, 0, 1)  # not on the dark border before the room
        glow = np.exp(-((rx / (61 * fire)) ** 2 + ((ry + 12 * fire) / (39 * fire)) ** 2)) * floor * .26
        out = alpha + glow * (1 - alpha)
        rgb = (rgb * alpha[..., None] + np.array([255, 150, 62], np.float32) * (glow * (1 - alpha))[..., None]) / np.maximum(out, 1e-4)[..., None]
        alpha = out
    return rgb, alpha, shade, (x - fx / s, y - fy / s), s


def roses():
    """The four bunches at the statues' feet, on one canvas."""
    x0, y0, x1, y1, s = 800, 880, 1860, 990, 2
    canvas, shade = np.zeros(((y1 - y0) * s, (x1 - x0) * s, 4), np.float32), Image.new("L", ((x1 - x0) * s, (y1 - y0) * s))
    for n, turned, wide, (x, y) in ROSES:
        fig = keyed(HALL + "roses-1", BUNCHES[n])
        fig = fig.resize((wide * s, round(fig.height * wide * s / fig.width)), Image.LANCZOS)
        fig = np.asarray(fig.transpose(Image.FLIP_LEFT_RIGHT) if turned else fig, np.float32)
        canvas[(y - y0) * s - fig.shape[0]:(y - y0) * s, round((x - x0 - wide / 2) * s):][:, :fig.shape[1]] = fig
        ImageDraw.Draw(shade).ellipse([(x - wide * .46 - x0) * s, (y - 13 - y0) * s, (x + wide * .48 - x0) * s, (y + 4 - y0) * s], fill=105)
    return canvas[..., :3], canvas[..., 3] / 255, np.asarray(shade.filter(ImageFilter.GaussianBlur(2.5 * s)), np.float32) / 255, (x0, y0), s


def things():
    places = {}
    for name in THINGS:
        rgb, alpha, shade, at, s = thing_parts(name)
        file = "tea" if name == "cup" else name
        for part, picture in ((file, (rgb, alpha)), (file + "-shadow", (np.zeros_like(rgb), shade))):
            places[part] = save(part, *picture, 60 if "shadow" in part else 86, at, s)
            if name in ON_FLOOR:  # the same file, lying lower until the benches are repaired
                dx, dy = (a - b for a, b in zip(ON_FLOOR[name], THINGS[name][3]))
                left, top, width, height = places[part]
                places[part.replace(file, file + "-floor", 1)] = [round(left + dx / W * 100, 3), round(top + dy / H * 100, 3), width, height]
    rgb, alpha, shade, at, s = roses()
    places["nature"] = save("nature", rgb, alpha, 80, at, s, 80)
    places["nature-shadow"] = save("nature-shadow", np.zeros_like(rgb), shade, 60, at, s, 60)
    return places


# id: name for the player, camera
SPOT_NAMES = {"altar": ("On the altar", "altar"), "floor-1": ("By the left door", "left"), "floor-2": ("By the right door", "right"), "floor-3": ("In the left corner", "left"), "floor-4": ("In the right corner", "right"),
              "wall-1": ("Left wall, outside", "left-wall"), "wall-2": ("Left wall, by the corner", "left-wall"), "wall-3": ("Right wall, by the corner", "right-wall"), "wall-4": ("Right wall, outside", "right-wall"),
              "bench-1": ("Left bench, outer end", "left-bench"), "bench-2": ("Left bench, inner end", "between"), "bench-3": ("Right bench, inner end", "between"), "bench-4": ("Right bench, outer end", "right-bench")}
CAMERAS = {"room": [320, 180, 1], "reading": [253, 225, 2], "hall": [320, 190, 1.15], "mirrors": [320, 120, 1.5], "benches": [320, 235, 1.6], "left": [146, 225, 2.2], "right": [494, 225, 2.2],
           "left-wall": [128, 112, 2.5], "right-wall": [512, 112, 2.5], "altar": [320, 180, 2.4], "left-bench": [190, 262, 2.2], "between": [320, 262, 2.2], "right-bench": [450, 262, 2.2]}
# What a step's button points at, in room px: three areas that do not overlap, each at least 44 px both ways in a picture 262 px wide.
FLOOR_BAND = [(130, 1125), (512, 895), (775, 895), (775, 1352), (1945, 1352), (1945, 895), (2207, 895), (2590, 1125), (2207, 1375), (512, 1375)]
SEAT_BAND = [(790, 650), (1930, 650), (1930, 1345), (790, 1345)]
MIRROR_BAND = [(600, 300), (1360, 150), (2125, 300), (2125, 640), (600, 640)]
PALETTE = {"accent": "#d59a8c", "edge": "#b07468", "panel": "#211f20", "border": "#4a4a4a", "text": "#d8d2c8", "bright": "#efe7da", "muted": "#b8b0a8", "back": "#10151d", "heading-text": "#d59a8c",
           "button-face": "#8b0000", "button-end": "#a01c14", "button-hover": "#b03020", "button-text": "#efe7da", "button-edge": "#b07468", "plain-face": "#363334", "plain-end": "#4a4546", "plain-hover": "#6b4a45", "plain-edge": "#756b68"}


def view(points):
    return " ".join(f"{x / UNIT:.1f},{y / UNIT:.1f}" for x, y in points)


def lit_place(name, floor=False):
    """Where a thing's fire or steam is, in the units of the scene."""
    (x, y), high = ON_FLOOR[name] if floor else THINGS[name][3], THINGS[name][2]
    dx, dy = {"brazier": (0, -.70), "candle": (0, -.73), "cup": (.04, -.76)}[name]
    return [round((x + dx * high) / UNIT, 1), round((y + dy * high) / UNIT, 1)]


def room_json(boxes, places, mask_box):
    """assets/data/hallOfWhispersRoom.json as Task 4 needs it."""
    reader = [{"id": "reader", "files": ["reader-shadow", "reader"]}]
    for tone in TONES:
        reader.append({"id": f"skin-{tone}", "files": [f"skin-{tone}"], "needs": "reader", "skin": tone} | ({} if tone == "brown" else {"standIn": "skin-brown"}))
    pair = lambda name, buff, **more: {"id": name, "files": [f"{name}-shadow", name], "buff": buff} | more
    spot = lambda name: {"id": name, "spot": True}
    before, after = {"shows": {"none": [REPAIR]}}, {"shows": {"all": [REPAIR]}}
    bought = lambda step, group, *names: {f"{layer}": {"all": [step], "choice": [group, f"{group}-{item}"]} for layer, item in names}
    ember = lambda at, r: {"embers": [[*at, r, r]]}
    small = THINGS["candle"][2] / 66 * 3.2 / UNIT  # the Cursed Tome's candle is 66 px high, in units of 3.2 px
    return {
        "key": "1", "section": "hall-of-whispers", "name": "The Hall of Whispers", "themes": ["dark"], "size": [W, H], "imageBase": "assets/images/hall-of-whispers/v1/",
        "stack": STACK, "over": OVER,
        "shows": {"shell": {"all": [DECLUTTER]}} | {n: {"all": [REPAIR]} for n in ("doors", "statues", "benches")} | {"mirrors": {"all": [FUSE]}}
        | bought(FUSE, FRAMES, ("mirrors-thorns-wall", "thorns"), ("mirrors-moons-wall", "moons"), ("mirrors-thorns", "thorns"), ("mirrors-moons", "moons"))
        | bought(REPAIR, SEATING, ("benches-stone", "stone"), ("benches-iron", "iron"))
        | {"clutter": {"none": [DECLUTTER]}, "glow": {"all": [FUSE]}, "glow-altar": {"all": [FUSE, REPAIR]}},
        "layers": boxes, "figures": places, "sameFile": {name: name.replace("-floor", "") for name in places if "-floor" in name},
        "objects": [*map(spot, ("wall-1", "wall-2", "wall-3", "wall-4", "altar")), pair("nature", "the-soaking-in-nature"), *map(spot, ("floor-1", "floor-2", "floor-3", "floor-4", "bench-1", "bench-2", "bench-3", "bench-4")),
                    *reader, pair("candle", "the-candlight-study", **after), pair("tea", "the-herbalists-nook", **after),
                    *({"id": f"{n}-floor", "files": [f"{n}-floor-shadow", f"{n}-floor"], "buff": b} | before for n, b in (("candle", "the-candlight-study"), ("tea", "the-herbalists-nook"))), pair("brazier", "the-cozy-hearth")],
        "tints": {WALLS: {"blend": "stone", "always": "stone-walls", "maskPrefix": "stone-", "pieces": MASKED}}, "masks": {"stone-walls": mask_box},
        "effects": {"brazier": ember(lit_place("brazier"), 12), "candle": ember(lit_place("candle"), round(14 * small, 1)), "candle-floor": ember(lit_place("candle", True), round(14 * small, 1)),
                    "tea": {"steam": lit_place("cup"), "scale": .5}, "tea-floor": {"steam": lit_place("cup", True), "scale": .5}},
        "glows": {},
        "cameras": CAMERAS, "readingCamera": "reading", "lights": None, "without": ["head-in-the-clouds"],
        "spots": [{"id": i, "kind": "wall" if i.startswith("wall") else "floor", "name": name, "foot": list(SPOTS[i]), "scale": WALL_SCALE if i.startswith("wall") else FLOOR_SCALE,
                   "flip": i in ("wall-3", "wall-4"), "free": list(FREE[i]), "camera": camera} for i, (name, camera) in SPOT_NAMES.items()],
        "palette": PALETTE,
        "projects": {DECLUTTER: {"camera": "hall", "pin": [90, 285], "outline": view(FLOOR_BAND)}, REPAIR: {"camera": "hall", "pin": [320, 285], "outline": view(SEAT_BAND)},
                     FUSE: {"camera": "mirrors", "pin": [320, 90], "outline": view(MIRROR_BAND)}},
    }


def decor_json(colors):
    """The room's three groups for decorConfig.js."""
    names = dict(zip(WALL_COLORS, ("Light grey", "Dark grey", "Red", "Wine")))
    group = lambda i, name, camera, step, locked, free, items: {"id": i, "room": "1", "name": name, "swaps": True, "camera": camera, "needs": {"project": step}, "lockedText": locked, "original": free,
                                                                 "items": [{"id": f"{i}-{n}", "name": text, "price": 80, "swatch": color} for n, text, color in items]}
    return [{"id": WALLS, "room": "1", "name": "Stone", "original": {"name": "Painted stone", "swatch": "#6b6864"}, "items": [{"id": i, "name": names[i], "price": 60} | c for i, c in colors.items()]},
            group(FRAMES, "Mirrors", "mirrors", FUSE, "Fuse the glass to choose the mirrors.", {"name": "Gilded arches", "swatch": "#8a6a42"}, [("thorns", "Iron thorns", "#37343a"), ("moons", "Silver moons", "#a9b2ba")]),
            group(SEATING, "Benches", "benches", REPAIR, "Mend the furnishings to choose the benches.", {"name": "Oak and red velvet", "swatch": "#7a2628"}, [("stone", "Carved stone", "#a39c90"), ("iron", "Wrought iron", "#2f2f34")])]


QUALITY = {"clutter": 80, "mirrors": 76, "benches": 82}
# What the folder must hold, and how large each group may be, in KB.
BUDGETS = {"ruined": (["dark-ruined"], 450), "other layers": ([f"dark-{n}" for n in ("shell", "doors", "statues", "benches", "mirrors", "clutter", "glow", "glow-altar")], 680),
           "bought styles": ([f"dark-{n}" for n in ("mirrors-thorns", "mirrors-moons", "mirrors-thorns-wall", "mirrors-moons-wall", "benches-stone", "benches-iron")], 280),
           "masks": (["stone-walls"] + [f"stone-{p}{end}" for p in MASKED for end in ("", "-ruined")], 60),
           "reader and skins": (["reader", "reader-shadow"] + [f"skin-{t}" for t in TONES], 100), "fixed things": ([f"{n}{end}" for n in ("brazier", "candle", "tea", "nature") for end in ("", "-shadow")], 120)}


def kb(names, folder=OUT):
    return sum(os.path.getsize(f"{folder}{n}.webp") for n in names) / 1024


def sizes():
    """Stops on a missing or an extra file; then every group against its budget."""
    want, have = {n for names, _ in BUDGETS.values() for n in names}, {os.path.basename(f).removesuffix(".webp") for f in glob.glob(OUT + "*")}
    if want != have:
        sys.exit(f"missing: {sorted(want - have)}; extra: {sorted(have - want)}")
    good = True
    for name, (names, most) in BUDGETS.items():
        size = kb(names)
        good &= size <= most
        print(f"{name:18}{size:6.0f} KB of {most}{'' if size <= most else '   TOO LARGE'}")
    print(f"{'together':18}{kb(want):6.0f} KB of 1741, {len(have)} files")
    return good and kb(want) <= 1741


def load():
    """What a visit loads, in KB. Every layer without a choice comes at once, whatever has been done; the rest when it is wanted."""
    room = json.load(open(JSON, encoding="utf8"))["room"]
    layers = kb(f"dark-{n}" for n in STACK + OVER if "choice" not in room["shows"].get(n, {}))
    fixed, reader = kb(BUDGETS["fixed things"][0]), kb(("reader", "reader-shadow", "skin-brown"))
    colors = kb(["stone-walls", "stone-shell", *(f"stone-{p}-ruined" for p in MASKED[1:])])
    mirrors = max(kb([f"dark-mirrors-{n}", f"dark-mirrors-{n}-wall"]) + kb([f"stone-mirrors-{n}-wall"]) for n in ("thorns", "moons"))
    benches = max(kb([f"dark-benches-{n}"]) for n in ("stone", "iron"))
    meta = json.load(open(ART + "pieces/export/pieces.json"))
    weight = lambda standing: sorted((kb([n, n + "-shadow"], ART + "pieces/export/") for n, m in meta.items() if (m["foot"][1] > .7 * m["size"][1]) == standing), reverse=True)
    pieces = sum(weight(True)[:9]) + sum(weight(False)[:4])
    print(f"arrival, all eight mixes   {layers:5.0f} KB of 1300")
    print(f"  and a sprint             {layers + reader:5.0f} KB")
    print(f"  and all fixed things     {layers + reader + fixed:5.0f} KB")
    print(f"  and a stone color        {layers + reader + fixed + colors:5.0f} KB")
    print(f"  and bought styles        {layers + reader + fixed + colors + mirrors + benches:5.0f} KB")
    total = layers + reader + fixed + colors + mirrors + benches + pieces
    print(f"  and all 13 spots filled  {total:5.0f} KB of 1800 (the heaviest pieces: {pieces:.0f} KB); the project's limit is 2048")
    return layers <= 1300 and total <= 2048


def export():
    """All files, and hall-of-whispers/room.json: `room` is the room's data file, `decor` its groups."""
    os.makedirs(OUT, exist_ok=True)
    layers, masks, colors, lit = build()
    with ThreadPoolExecutor(6) as pool:
        base = pool.submit(Image.fromarray(layers["ruined"][0].clip(0, 255).round().astype("uint8")).save, f"{OUT}dark-ruined.webp", quality=86, method=6)
        jobs = {name: pool.submit(save, f"dark-{name}", *layer, QUALITY.get(name.split("-")[0], 84)) for name, layer in layers.items() if name != "ruined"}
        boxes = {name: job.result() for name, job in jobs.items()}
        base.result()
    x0, y0, x1, y1 = at = box_of(masks["stone-walls"])
    mask_box = percent(*at)
    for name, m in masks.items():  # a piece's two masks lie in the box of its layer
        if name != "stone-walls":
            left, top, width, height = boxes[name.removeprefix("stone-").removesuffix("-ruined")]
            x0, y0, x1, y1 = (round(v) for v in (left * W / 100, top * H / 100, (left + width) * W / 100, (top + height) * H / 100))
        a = (m[y0:y1, x0:x1].clip(0, 1) * 255).round().astype("uint8")
        Image.fromarray(np.dstack([np.zeros((*a.shape, 3), "uint8"), a])).save(f"{OUT}{name}.webp", quality=50, method=6, alpha_quality=80)
    places = figures(Image.open(DIR + "restored.png").convert("RGB")) | things()
    data = {"room": room_json(boxes, places, mask_box), "decor": decor_json(colors), "lit": round(lit, 1)}
    with open(JSON, "w", encoding="utf8", newline="\n") as f:
        json.dump(data, f, indent=1)
    return data


if __name__ == "__main__":
    if sys.argv[1:] not in ([], ["check"]):
        sys.exit(__doc__)
    if not sys.argv[1:]:
        print(json.dumps(export()))
    sys.exit(int(not (sizes() & load())))
