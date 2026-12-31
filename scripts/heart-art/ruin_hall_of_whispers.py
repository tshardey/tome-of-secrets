"""The Hall of Whispers broken, its choices, its reader and its cards: sketches for the generator, and its pictures cut and laid back. No AI here.

  python <checkout>/scripts/heart-art/ruin_hall_of_whispers.py plans     # plan-bench, plan-mirror, plan-reader, plan-roses-* and the style pictures, to draw over
  python <checkout>/scripts/heart-art/ruin_hall_of_whispers.py tone      # ruined-toned.png and plan-keeper-ruined.png, from ruined-1.png and concept-ruined.png
  python <checkout>/scripts/heart-art/ruin_hall_of_whispers.py ruin      # ruined.png and plan-clutter.png, with keeper-ruined-1.png
  python <checkout>/scripts/heart-art/ruin_hall_of_whispers.py clutter   # cluttered.png, from ruined.png and cluttered-1.png
  python <checkout>/scripts/heart-art/ruin_hall_of_whispers.py cards     # the four quest cards, 848 x 1264

Run from the main checkout's root, after cut_hall_of_whispers.py. Needs numpy, pillow and opencv-python-headless.
concept-ruined.png is the concept rounds' h2-ruined.png: only its even light is used. card-cleanse-online.png is the moved project's card as it was online.
"""
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw

from cut_hall_of_whispers import DIR, H, KEEPER, SPOTS, W, blur, free_box, shape

TOME = ".superpowers/heart-of-the-library/"
MAGENTA = (255, 0, 255)
# Close-ups, in room px, in shapes the generator offers.
BENCH_BOX = (758, 1030, 1218, 1289)   # 16:9
MIRROR_BOX = (541, 236, 871, 823)     # 9:16
READER_BOX = (700, 960, 1100, 1360)   # 1:1
ROSE_BOX = (50, 430, 590, 1150)       # 3:4, around the left door
# The left bench and the first mirror, in room px. The others are the same drawing, moved.
BENCH = [(809, 1056), (825, 1056), (829, 1069), (1150, 1069), (1153, 1056), (1168, 1056), (1174, 1075), (1173, 1132), (1187, 1160), (1185, 1172), (1182, 1172), (1182, 1247), (1186, 1264), (1165, 1264), (1147, 1226), (1148, 1212),
         (1001, 1212), (999, 1263), (979, 1263), (981, 1212), (829, 1212), (831, 1223), (812, 1264), (791, 1264), (794, 1247), (794, 1171), (790, 1166), (791, 1156), (805, 1131), (805, 1074)]
MIRROR = [(706, 256), (733, 264), (752, 281), (766, 298), (777, 318), (783, 335), (787, 298), (792, 298), (796, 330), (799, 362), (799, 445), (797, 768), (799, 804), (614, 804), (616, 768), (614, 445), (614, 362), (617, 330), (621, 298), (626, 298), (630, 335), (636, 318), (647, 298), (661, 281), (680, 264)]
# The left door's outline, and all three walls. The right end wall is the left one mirrored.
DOOR = [(306, 561), (333, 571), (364, 600), (383, 638), (391, 673), (398, 675), (393, 711), (391, 723), (391, 902), (398, 908), (398, 952), (372, 966), (356, 961), (252, 1025), (252, 1036), (223, 1054), (210, 1052), (210, 1000), (215, 994), (214, 804), (210, 761), (216, 757), (218, 738), (225, 685), (245, 638), (271, 600)]
STONE = [(99, 378), (514, 146), (2205, 146), (2620, 378), (2620, 1118), (2207, 877), (512, 877), (99, 1118)]
BENCHES = {"left": 0, "right": 742}   # how far each bench stands from the left one
MIRRORS = [(0, 0), (326, 0), (652, -76), (978, 0), (1304, 0)]


def on_magenta(room, box, size, drawn):
    """What `drawn` (a mask in room px) holds, alone on magenta, enlarged."""
    a = np.asarray(room, np.float32)
    a = a * drawn[..., None] + np.array(MAGENTA, np.float32) * (1 - drawn[..., None])
    return Image.fromarray(a.round().astype("uint8")).crop(box).resize(size, Image.LANCZOS)


def mirror_frame(room):
    """The first mirror's frame without its glass: bronze and ink, told from the gray around them by color."""
    a = np.asarray(room, np.float32)
    warm, dark = a[..., 0] - a[..., 2] > 16, a.mean(2) < 50
    m = shape((W, H), MIRROR) * (blur((warm | dark).astype(np.float32), .8) > .4)
    m[446:779, 639:778] = 0
    return blur(m.astype(np.float32), .6)


def plan_reader(room):
    """The Cursed Tome's reader, smaller, on the left seat of the left bench."""
    k = 2048 / 400
    im = room.crop(READER_BOX).resize((2048, 2048), Image.LANCZOS)
    fig = Image.open(TOME + "cursed-tome/export/reader.webp").convert("RGBA")
    h = round(235 * k)
    fig = fig.resize((round(fig.width * h / fig.height), h), Image.LANCZOS)
    im.paste(fig, (round((905 - READER_BOX[0]) * k - fig.width / 2), round((1266 - READER_BOX[1]) * k) - h), fig)
    return im


SLOPE = .583  # how the left wall's joints rise, px for each px to the right
ARCH_TOP = [(214, 752), DOOR[-3], *DOOR[-2:], *DOOR[:4], (392, 680)]  # the outside of the door's arch


def plan_roses(seed):
    """Two panels of lattice flat on the left wall, one on each side of the door, a hoop over its arch, and where roses climb. Alone on magenta."""
    k, (x0, y0, x1, y1) = 4, ROSE_BOX
    im = Image.new("RGB", ((x1 - x0) * k, (y1 - y0) * k), MAGENTA)
    d, rng = ImageDraw.Draw(im), np.random.default_rng(seed)
    at = lambda p: ((p[0] - x0) * k, (p[1] - y0) * k)
    bar = lambda points, wide: d.line([at(p) for p in points], fill=(38, 37, 42), width=round(wide * k), joint="curve")
    floor = lambda x: 1118 - SLOPE * (x - 99)
    panels = [(110, 200, lambda x: 640 + SLOPE * (205 - x)), (404, 494, lambda x: 525 - SLOPE * (x - 402))]
    for a, b, top in panels:
        for x in np.linspace(a, b, 4):
            bar([(x, top(x)), (x, floor(x) - 2)], 5)
        for y in np.arange(top(a), floor(a), 52):
            bar([(a - 2, y), (b + 2, y - SLOPE * (b - a + 4))], 4)
    hoop = np.array(ARCH_TOP, float)
    out = hoop + (hoop - [306, 690]) / np.linalg.norm(hoop - [306, 690], axis=1)[:, None] * 13
    bar(out, 5)
    leaves = [(rng.uniform(a + 6, b - 6), top) for a, b, top in panels for _ in range(30)]
    leaves = [(x, floor(x) - 14 - (floor(x) - top(x) - 40) * rng.random() ** 1.4) for x, top in leaves] + [tuple(p) for p in out[2:]]
    for x, y in leaves:
        for dx, dy in rng.normal(0, 8, (5, 2)):
            d.ellipse([*at((x + dx - 9, y + dy - 6)), *at((x + dx + 9, y + dy + 6))], fill=(52, 66, 44))
    roses = [tuple(out[n]) for n in (2, 4, 6)]  # large and few, or they are specks on the page
    for x, y in [leaves[n] for n in rng.permutation(60)]:
        if all((x - u) ** 2 + (y - v) ** 2 > 40 ** 2 for u, v in roses):
            roses.append((x, y))
    for x, y in roses:
        d.ellipse([*at((x - 16, y - 15)), *at((x + 16, y + 15))], fill=(122, 22, 30))
    return im.resize((1536, 2048), Image.LANCZOS)


# The altar with its step and the two statues beside it, in room px: there the generator left candlelight without a flame.
# Not on a mirror or a bench: they broke differently in round 3, and its light would leave dark smudges.
ALTAR_LIGHT = [(1135, 570), (1255, 570), (1262, 742), (1458, 742), (1470, 560), (1592, 560), (1592, 812), (1650, 995), (1080, 995), (1130, 812)]
FLOOR_LIGHT = [(1210, 960), (1520, 960), (1490, 1170), (1230, 1170)]
PEBBLE = [(1398, 925), (1424, 925), (1424, 946), (1398, 946)]
CANDLE_TOP = [(1264, 881), (1281, 881), (1281, 899), (1264, 899)]  # a blue ring on the left candle: its top comes from the right one
# The keeper of the keys above her plinth: laid back whole, so that only one arm has to be broken again.
KEEPER_FIGURE = [(1850, 574), (1880, 590), (1884, 630), (1905, 650), (1916, 800), (1912, 830), (1905, 842), (1900, 868), (1800, 868), (1797, 840), (1790, 825), (1795, 790), (1812, 650), (1828, 632), (1824, 590)]


def light(a, s):
    return cv2.GaussianBlur(a, (0, 0), s)


def tone(ruin, room, even):
    """Round 3's even light for the altar, no pebble on its step, and the keeper of the finished room in the ruin's light."""
    a, whole, e = (np.asarray(im, np.float32) for im in (ruin, room, even))
    part = np.maximum(shape((W, H), ALTAR_LIGHT, 7), shape((W, H), FLOOR_LIGHT, 28))[..., None]
    a = a * (1 - part) + a * np.clip(light(e, 22) / np.maximum(light(a, 22), 1), .4, 1.3) * part
    spot = shape((W, H), PEBBLE, 2)[..., None]
    a = a * (1 - spot) + np.roll(a, 34, 1) * spot
    spot = shape((W, H), CANDLE_TOP, 1)[..., None]
    a = a * (1 - spot) + np.roll(a, -176, 1) * spot
    keeper = shape((W, H), KEEPER_FIGURE, 1)[..., None]
    a = a * (1 - keeper) + whole * np.clip(light(a, 40) / light(whole, 40), .5, 1.1) * keeper
    return Image.fromarray(a.round().clip(0, 255).astype("uint8"))


# What is laid back from keeper-ruined-1: her lowered arm, the stump, and the skirt and cloak below it.
BROKEN_ARM = [(1802, 655), (1850, 655), (1856, 700), (1852, 740), (1862, 868), (1790, 868), (1786, 830)]


def lay_back(room, close, box, poly, soft=2):
    """Only the shape (room px) of a generated close-up, laid into the room. Around it the close-up must lie where the room does."""
    size = (box[2] - box[0], box[3] - box[1])
    a, new = np.asarray(room, np.float32), np.asarray(room, np.float32).copy()
    new[box[1]:box[3], box[0]:box[2]] = np.asarray(close.convert("RGB").resize(size, Image.LANCZOS), np.float32)
    part = shape((W, H), poly, soft)[..., None]
    return Image.fromarray((a * (1 - part) + new * part).round().clip(0, 255).astype("uint8"))


# The clutter's heaps of stone: middle and width, in room px. Clear of the thirteen spots, the shards, the benches, the brazier and the arm.
HEAPS = [(505, 1050, 118), (470, 1268, 150), (1010, 1030, 120), (1740, 1035, 120), (2215, 1045, 118), (2250, 1268, 150), (196, 1108, 84), (2524, 1108, 84)]


def plan_clutter(ruin):
    im = ruin.resize((2 * W, 2 * H), Image.LANCZOS)
    d = ImageDraw.Draw(im)
    for x, y, w in HEAPS:
        for dx, dy, s in ((0, -.12, .46), (-.3, .04, .36), (.3, .03, .38), (-.08, .16, .34), (.2, .2, .22)):
            cx, cy, r = x + dx * w, y + dy * w, s * w / 2
            d.polygon([(2 * (cx + r * u), 2 * (cy + r * v)) for u, v in ((-1, .1), (-.55, -.62), (.35, -.7), (1, -.1), (.7, .55), (-.6, .6))], fill=(122, 121, 118), outline=(16, 16, 18), width=6)
    return im.resize((W, H), Image.LANCZOS)


# Seen at 2576 px (times W / 2576 are room px): where stones lie in cluttered-1, and where webs hang.
STONE_BOXES = [(398, 935, 596, 1048), (340, 1143, 550, 1256), (870, 930, 1045, 1011), (1560, 935, 1722, 1019), (1990, 945, 2188, 1036), (2030, 1143, 2238, 1256), (138, 1016, 250, 1078), (2330, 1016, 2442, 1078)]
WEB_BOXES = [(415, 130, 790, 425), (860, 130, 1180, 215), (1500, 130, 2160, 425), (125, 640, 210, 765), (2368, 660, 2450, 790), (400, 630, 549, 890), (2026, 630, 2175, 890)]
# The webs low in the two corners reach as far as floor-1 and floor-2: they are pushed together from there to the corner. Corner, far end, and how much is left.
CORNER_WEBS = [(511, 700, .39), (2205, 2020, .42)]


def clutter(ruin, new):
    """The stones laid back, and the webs as pale threads a little stronger than drawn. Neither on a spot, a mirror or a sconce."""
    a, b, k = np.asarray(ruin, np.float32), np.asarray(new, np.float32), W / 2576
    square = lambda box, soft: shape((W, H), [(box[0], box[1]), (box[2], box[1]), (box[2], box[3]), (box[0], box[3])], soft)
    zone = lambda boxes, soft: np.max([square([v * k for v in box], soft) for box in boxes], 0)
    boxes = {s: free_box(s) for s in SPOTS}
    for s in ("floor-1", "floor-2"):  # a web may enter the sides of these, where no piece reaches
        boxes[s] = (SPOTS[s][0] - 55, boxes[s][1], SPOTS[s][0] + 62, boxes[s][3])
    off = 1 - np.max([square(box, 3) for box in boxes.values()], 0)
    for dx, dy in MIRRORS:
        off *= 1 - shape((W, H), [(x + dx, y + dy) for x, y in MIRROR], 2)
    part = (zone(STONE_BOXES, 4) * off)[..., None]
    out = a * (1 - part) + b * part
    more = b.mean(2) - a.mean(2)
    more -= light(more, 30)  # threads only, no change of light
    for corner, far, keep in CORNER_WEBS:
        lo, hi = sorted((corner, far))
        xs, ys = np.meshgrid(np.arange(lo, hi, dtype=np.float32), np.arange(640, 940, dtype=np.float32))
        more[640:940, lo:hi] = cv2.remap(more, corner + (xs - corner) / keep, ys, cv2.INTER_LINEAR) * (np.abs(xs - corner) < abs(far - corner) * keep)
    thread = (np.clip((more - 5) / 55, 0, .85) * zone(WEB_BOXES, 3) * off)[..., None]
    return Image.fromarray((out + (np.array([204, 205, 203]) - out) * thread).round().clip(0, 255).astype("uint8"))


CARDS = {"card-declutter-1": "declutter-hall-of-whispers", "card-repair-1": "repair-hall-of-whispers", "card-fuse-1": "fuse-shattered-glass"}
BENCH_ON_CARD = (190, 800, 640, 1050)  # brown in a card of gray and red


def card(name):
    """A new quest card, 848 x 1264, its margin and its wood in the wing's grays."""
    a = np.asarray(Image.open(DIR + name + ".png").convert("RGB"), np.float32).copy()
    if name == "card-declutter-1":  # its margin is paler than the others'
        edge = np.ones(a.shape[:2], np.float32)
        edge[19:-19, 19:-19] = 0
        a *= 1 - .455 * blur(edge, .8)[..., None]
    if name == "card-repair-1":
        x0, y0, x1, y1 = BENCH_ON_CARD
        part = a[y0:y1, x0:x1]
        brown = np.clip((part[..., 1] - part[..., 2]) / 14, 0, 1) * np.clip((part[..., 1] / np.maximum(part[..., 0], 1) - .42) / .12, 0, 1)
        brown = blur(brown, .8)[..., None] * .85
        part[:] = part * (1 - brown) + part.mean(2, keepdims=True) * brown
    im = Image.fromarray(a.round().clip(0, 255).astype("uint8"))
    im = im.resize((848, round(848 * im.height / im.width)), Image.LANCZOS)
    y = (im.height - 1264) // 2
    return im.crop((0, y, 848, y + 1264))


# The moved project's card: its lower line, and the letters of the new last word, all from the card itself: box, and size against the original.
LINE, WORD = (50, 1147, 648, 1222), 662  # "Cleanse the Darkened", and where "Halls" began
LETTERS = [((206, 54, 256, 159), .665, 3), ((279, 1147, 302, 1217), 1, 4), ((421, 1147, 452, 1217), 1, 6), ((387, 78, 429, 159), .7, 5), ((479, 1147, 512, 1217), 1, 4), ((764, 1147, 795, 1217), 1, 0)]  # S t a, o for c, k s


def renamed(card):
    """"Halls" becomes "Stacks". The whole line is set a little narrower, so that it keeps its width."""
    a = np.asarray(card, np.float32)
    red = np.clip((a[..., 0] - a[..., 1] - 12) / 85, 0, 1)
    word = np.zeros((75, 260), np.float32)
    x = 0
    for n, ((x0, y0, x1, y1), k, gap) in enumerate(LETTERS):
        g = red[y0:y1, x0:x1].copy()
        if n == 3:  # an o, opened on its right side
            g[31:50, 21:] = 0
        g = cv2.resize(g, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
        g = g[:, np.flatnonzero(g.max(0) > .3)[0]:np.flatnonzero(g.max(0) > .3)[-1] + 1]
        rows = np.flatnonzero(g.max(1) > .3)
        g = g[rows[0]:rows[-1] + 1]
        word[66 - g.shape[0] + 1:67, x:x + g.shape[1]] = np.maximum(word[66 - g.shape[0] + 1:67, x:x + g.shape[1]], g)
        x += g.shape[1] + gap
    line = np.zeros((75, WORD - LINE[0] + x + 5), np.float32)
    line[:, :LINE[2] - LINE[0]] = red[LINE[1]:LINE[3], LINE[0]:LINE[2]]
    line[:, WORD - LINE[0]:WORD - LINE[0] + x] = word[:, :x]
    line = cv2.resize(line, (795 - LINE[0] + 3, 75), interpolation=cv2.INTER_AREA)
    old = np.zeros(red.shape, "uint8")
    old[LINE[1]:LINE[3], 45:805] = red[LINE[1]:LINE[3], 45:805] > .02
    old = cv2.dilate(old, np.ones((7, 7)))
    ground = np.where(old[..., None] > 0, 25 + blur(np.random.default_rng(3).normal(0, 2, red.shape).astype(np.float32), .7)[..., None], a)
    ink = np.zeros(red.shape, np.float32)
    ink[LINE[1]:LINE[3], LINE[0]:LINE[0] + line.shape[1]] = line
    out = ground * (1 - ink[..., None]) + np.array([133, 27, 13]) * ink[..., None]
    return Image.fromarray(out.round().clip(0, 255).astype("uint8"))


def save_card(im, project):
    """In few colors: under the 1.4 MB budget."""
    im.quantize(256, dither=Image.Dither.FLOYDSTEINBERG).save(f"{DIR}card-face-restoration-{project}.png", optimize=True)


if __name__ == "__main__":
    room = Image.open(DIR + "restored.png").convert("RGB")
    if sys.argv[1:] == ["plans"]:
        on_magenta(room, BENCH_BOX, (2752, 1536), shape((W, H), BENCH, .6)).save(DIR + "plan-bench.png")
        on_magenta(room, MIRROR_BOX, (1536, 2732), mirror_frame(room)).save(DIR + "plan-mirror.png")
        plan_reader(room).save(DIR + "plan-reader.png")
        door = room.crop(ROSE_BOX).resize((1152, 1536), Image.LANCZOS)
        door.save(DIR + "style-door-left.png")
        door.transpose(Image.FLIP_LEFT_RIGHT).save(DIR + "style-door-right.png")  # the right end wall is the left one mirrored
        plan_roses(3).save(DIR + "plan-roses-left.png")
        plan_roses(8).transpose(Image.FLIP_LEFT_RIGHT).save(DIR + "plan-roses-right.png")
        room.crop((700, 540, 1300, 1140)).resize((1024, 1024), Image.LANCZOS).save(DIR + "style-hall.png")
    elif sys.argv[1:] == ["tone"]:
        toned = tone(*(Image.open(DIR + n).convert("RGB") for n in ("ruined-1.png", "restored.png", "concept-ruined.png")))
        toned.save(DIR + "ruined-toned.png")
        toned.crop(KEEPER).resize((2048, 2048), Image.LANCZOS).save(DIR + "plan-keeper-ruined.png")
    elif sys.argv[1:] == ["ruin"]:
        ruin = lay_back(Image.open(DIR + "ruined-toned.png").convert("RGB"), Image.open(DIR + "keeper-ruined-1.png"), KEEPER, BROKEN_ARM)
        ruin.save(DIR + "ruined.png")
        plan_clutter(ruin).save(DIR + "plan-clutter.png")
    elif sys.argv[1:] == ["clutter"]:
        clutter(*(Image.open(DIR + n).convert("RGB") for n in ("ruined.png", "cluttered-1.png"))).save(DIR + "cluttered.png")
    elif sys.argv[1:] == ["cards"]:
        for name, project in CARDS.items():
            save_card(card(name), project)
        save_card(renamed(Image.open(DIR + "card-cleanse-online.png").convert("RGB")), "cleanse-darkened-halls")
    else:
        sys.exit(__doc__)
