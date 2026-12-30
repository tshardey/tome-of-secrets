"""The Cursed Tome's sketches for round 23: what the generator draws over. No AI here.

  python <checkout>/scripts/heart-art/ruin_cursed_tome.py plans     # plan-angel, plan-glass, plan-reader, plan-gramophone, style-tome
  python <checkout>/scripts/heart-art/ruin_cursed_tome.py angel     # plan-angel-2.png, from angel-1.png
  python <checkout>/scripts/heart-art/ruin_cursed_tome.py mend      # ruined-mended.png and plan-chair-ruined.png, from ruined-1.png
  python <checkout>/scripts/heart-art/ruin_cursed_tome.py ruin      # ruined.png and plan-clutter.png, with chair-ruined-1.png
  python <checkout>/scripts/heart-art/ruin_cursed_tome.py clutter   # cluttered.png, from ruined.png, cluttered-2.png and webs-1.png
  python <checkout>/scripts/heart-art/ruin_cursed_tome.py cards     # the two quest cards, 848 x 1264

Run from the main checkout's root, after finish_cursed_tome.py. Needs numpy, pillow and opencv-python-headless.
"""
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw

from finish_cursed_tome import DIR, SOURCE, mask

ART = ".superpowers/heart-of-the-library/"
# The close-ups, in room px.
STATUE = (1290, 800, 1830, 1340)
GLASS = (1230, 420, 1730, 920)
CHAIR = (724, 1180, 1324, 1780)
READER = 1.12  # times the Heart's reader


def close_up(room, box):
    return room.crop(box).resize((2048, 2048), Image.LANCZOS)


# The angel's sketch, in room px. The wings cover the warden's staff, ring and crown; the candles in front are kept.
LEFT_WING = [(1459, 960), (1457, 885), (1446, 866), (1428, 853), (1404, 846), (1380, 850), (1364, 864), (1357, 890), (1356, 940), (1357, 1020), (1361, 1100), (1368, 1165), (1378, 1212), (1392, 1212), (1412, 1160), (1440, 1060)]
RIGHT_WING = [(1455, 960), (1457, 885), (1468, 873), (1488, 868), (1510, 874), (1530, 890), (1543, 915), (1549, 960), (1550, 1030), (1546, 1100), (1540, 1160), (1532, 1196), (1518, 1190), (1500, 1130), (1475, 1060)]
ROBE = [(1432, 962), (1480, 964), (1496, 985), (1502, 1030), (1492, 1062), (1494, 1100), (1506, 1150), (1529, 1197), (1518, 1212), (1494, 1222), (1468, 1227), (1440, 1222), (1418, 1206), (1412, 1160), (1420, 1100), (1424, 1062), (1408, 1036), (1410, 990)]
HEAD = [(1424, 930), (1430, 908), (1448, 898), (1468, 902), (1480, 920), (1480, 946), (1470, 966), (1444, 972), (1428, 956)]
ARMS = [[(1406, 1030), (1420, 1046), (1436, 1030), (1448, 976), (1446, 934), (1432, 928), (1424, 946), (1420, 980)], [(1494, 1038), (1476, 1050), (1462, 1030), (1450, 976), (1452, 934), (1464, 930), (1474, 950), (1484, 985)]]
CANDLES = [[(1410, 1164), (1420, 1186), (1424, 1222), (1428, 1236), (1410, 1236), (1392, 1230), (1396, 1220), (1398, 1186)], [(1440, 1190), (1452, 1216), (1462, 1244), (1440, 1252), (1418, 1242), (1426, 1214)]]


def plan_angel(room):
    """Flat shapes over the warden: two tall folded wings, a plain robe, a bowed head and two arms up to the face."""
    im = close_up(room, STATUE)
    k = 2048 / (STATUE[2] - STATUE[0])
    at = lambda pts: [((x - STATUE[0]) * k, (y - STATUE[1]) * k) for x, y in pts]
    d = ImageDraw.Draw(im)
    ink = (18, 17, 18)
    shape = lambda pts, fill: d.polygon(at(pts), fill=fill, outline=ink, width=9)
    for wing, tip, xs in ((LEFT_WING, 1384, (1372, 1388, 1404, 1420)), (RIGHT_WING, 1526, (1536, 1522, 1508, 1494))):
        shape(wing, (168, 164, 154))
        for x in xs:  # long feathers, down to the tip
            d.line(at([(x, 1000), (x + (tip - x) * .75, 1150)]), fill=ink, width=6)
    shape(ROBE, (136, 133, 126))
    shape(HEAD, (150, 146, 138))
    for arm in ARMS:
        shape(arm, (158, 154, 146))
    im.paste(close_up(room, STATUE), (0, 0), mask(im.size, *map(at, CANDLES), soft=2))
    return im


# Traced in angel-1, seen at 1932 px: the figure without wings, and each wing with the box it is stretched to.
FIGURE = [(480, 470), (490, 420), (515, 380), (570, 358), (625, 368), (660, 400), (685, 460), (680, 520), (655, 545), (690, 600), (690, 620), (722, 640), (742, 700), (750, 760), (752, 850), (735, 915), (712, 942), (735, 1040), (742, 1130), (765, 1230), (800, 1330), (853, 1410), (820, 1445), (795, 1485), (650, 1525), (590, 1515), (560, 1440), (500, 1460), (450, 1400), (440, 1320), (450, 1180), (462, 1030), (485, 938), (440, 925), (418, 850), (415, 770), (438, 660), (500, 622), (490, 560)]
WINGS = [([(247, 600), (262, 480), (300, 380), (345, 300), (400, 254), (440, 258), (470, 295), (474, 350), (455, 440), (458, 520), (500, 600), (500, 640), (440, 700), (425, 800), (440, 900), (445, 960), (425, 1010), (395, 1130), (375, 1240), (345, 1320), (318, 1376), (302, 1374), (290, 1250), (272, 1080), (255, 960), (247, 800)], (247, 254, 474, 1376), (247, 172, 606, 1470)),
         ([(692, 330), (700, 285), (730, 256), (765, 254), (825, 295), (875, 380), (908, 480), (928, 600), (931, 820), (920, 960), (905, 1080), (888, 1250), (884, 1376), (868, 1378), (835, 1320), (808, 1240), (790, 1130), (755, 1010), (735, 960), (745, 900), (750, 800), (740, 700), (690, 640), (680, 600), (712, 530), (722, 440)], (692, 254, 931, 1378), (594, 246, 931, 1412))]


# The left wing's outer edge, as (y, x) at 1932 px: around the warden's ring and staff.
OUTER_EDGE = [(172, 400), (185, 355), (205, 312), (230, 278), (260, 258), (300, 250), (400, 246), (800, 246), (1000, 256), (1100, 274), (1250, 288), (1400, 302), (1470, 312)]


def fuller(wing, ys, xs):
    """Each row of the wing stretched outward to the given edge; its inner edge stays."""
    y, x = np.mgrid[:wing.shape[0], :wing.shape[1]].astype(np.float32)
    for row in np.flatnonzero((wing[..., 3] > 128).any(1)):
        inside = np.flatnonzero(wing[row, :, 3] > 128)
        a, b = inside[0], inside[-1]
        to = min(a, np.interp(row, ys, xs))
        x[row] = np.where(x[row] < b, b - (b - x[row]) * (b - a) / max(b - to, 1), x[row])
    return cv2.remap(wing, x, y, cv2.INTER_LINEAR)


def plan_angel_2(room, first):
    """The first angel, whose wings came too narrow: they grow until they cover the warden and meet behind the head."""
    k = 2048 / 1932
    im, first = close_up(room, STATUE), first.convert("RGB")
    scaled = lambda pts: [(x * k, y * k) for x, y in pts]
    ImageDraw.Draw(im).polygon(scaled([(560, 262), (606, 285), (650, 262), (670, 400), (520, 400)]), fill=(104, 101, 95))  # behind the notch
    for n, (shape, (x0, y0, x1, y1), (u0, v0, u1, v1)) in enumerate(WINGS):
        sx, sy = (x1 - x0) / (u1 - u0), (y1 - y0) / (v1 - v0)
        grow = lambda p: np.asarray(p.transform(im.size, Image.AFFINE, (sx, 0, (x0 - u0 * sx) * k, 0, sy, (y0 - v0 * sy) * k), Image.BICUBIC))
        wing = np.dstack([grow(first), grow(mask(im.size, scaled(shape), soft=1))])
        if n == 0:
            wing = fuller(wing, *np.array(OUTER_EDGE).T * k)
        im.paste(Image.fromarray(wing[..., :3]), (0, 0), Image.fromarray(wing[..., 3]))
    im.paste(first, (0, 0), mask(im.size, scaled(FIGURE), soft=1))
    at = lambda pts: [((x - STATUE[0]) * 2048 / 540, (y - STATUE[1]) * 2048 / 540) for x, y in pts]
    im.paste(close_up(room, STATUE), (0, 0), mask(im.size, *map(at, CANDLES), soft=2))
    return im


def plan_reader(room):
    """The Heart's reader, larger, in the chair, with boots down to the rug."""
    im = close_up(room, CHAIR).convert("RGBA")
    k = 2048 / (CHAIR[2] - CHAIR[0])
    fig = Image.open(ART + "hall-v2/reader.webp").convert("RGBA")
    s = READER * 750 / 1400 * k  # the file is 1400 px for 750 room px
    fig = fig.resize((round(fig.width * s), round(fig.height * s)), Image.LANCZOS)
    x, y = (1024 - CHAIR[0]) * k - fig.width / 2, (1296 - CHAIR[1]) * k
    d = ImageDraw.Draw(im)
    for dx in (-2, 26):
        left = 1024 + dx
        d.polygon([((px - CHAIR[0]) * k, (py - CHAIR[1]) * k) for px, py in ((left, 1590), (left + 20, 1590), (left + 22, 1642), (left + 10, 1656), (left - 10, 1654), (left - 6, 1640))], fill=(84, 54, 38), outline=(18, 16, 16), width=8)
    im.alpha_composite(fig, (round(x), round(y)))
    return im.convert("RGB")


def plan_gramophone():
    """The empty shelf's block plan, mirrored: the right wall falls to the right."""
    return Image.open(SOURCE + "pieces/plan-shelf-empty.png").convert("RGB").transpose(Image.FLIP_LEFT_RIGHT)


# The ruin's small repairs, in room px.
DOOR = (727, 795, 822, 1216)  # the cabinet's open door, from its hinge to its handle
PEBBLES = [(1262, 1130, 1290, 1152), (1070, 1208, 1090, 1224), (478, 1290, 506, 1314), (530, 1316, 552, 1338), (1354, 1312, 1378, 1334), (1384, 1330, 1410, 1354), (1514, 1290, 1546, 1330), (1322, 1645, 1346, 1668)]
STACK_CANDLES = [[(484, 1540), (494, 1534), (505, 1540), (505, 1562), (512, 1582), (500, 1588), (478, 1582), (484, 1571)],
                 [(510, 1505), (521, 1499), (531, 1505), (529, 1535), (534, 1547), (535, 1565), (522, 1571), (512, 1562), (513, 1535)],
                 [(534, 1537), (545, 1531), (555, 1538), (554, 1562), (561, 1571), (555, 1594), (551, 1582), (530, 1579), (536, 1565)]]
WALL_CANDLES = [[(733, 660), (749, 660), (749, 690), (733, 690)], [(1295, 660), (1311, 660), (1311, 690), (1295, 690)]]


def low(a, s=30):
    return cv2.GaussianBlur(a, (0, 0), s)


def mend_ruin(ruin, room):
    """What the generator got wrong and code can mend: a door across the alcove step, a second lock, pebbles, white candles."""
    a, whole = np.asarray(ruin, float).copy(), np.asarray(room, float)
    dim = whole * np.clip(low(a) / low(whole), .5, 1.1)  # the finished room in the ruin's light
    # The open door 25 percent narrower: it ends before the alcove step, so the two repairs never share a pixel.
    x0, y0, x1, y1 = DOOR
    door = [(727, 797), (736, 799), (812, 838), (812, 1000), (822, 1010), (822, 1048), (808, 1056), (793, 1216), (780, 1213), (727, 1172)]
    fig = np.dstack([a, np.asarray(mask(ruin.size, door, soft=.7), float)])[y0 - 4:y1 + 4, x0:x1 + 4]
    fig[..., :3] *= fig[..., 3:] / 255
    slim = cv2.resize(fig, (round(fig.shape[1] * .72), fig.shape[0]), interpolation=cv2.INTER_AREA)
    gone = np.asarray(mask(ruin.size, [(727, 790), (740, 790), (826, 832), (828, 1060), (812, 1226), (780, 1222), (727, 1180)], soft=1), float)[..., None] / 255
    a = a * (1 - gone) + dim * gone
    part = a[y0 - 4:y1 + 4, x0:x0 + slim.shape[1]]
    part[:] = part * (1 - slim[..., 3:] / 255) + slim[..., :3]
    # The lock that still hangs on the left gate: the pedestal beside it, then the two bars from below it.
    a[1036:1080, 966:1001] = a[1036:1080, 1001:1036]
    for x in (966, 986):
        a[1036:1080, x:x + 12] = a[1080:1090, x:x + 12].mean(0)
    for x0, y0, x1, y1 in PEBBLES:
        spot = np.asarray(mask(ruin.size, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], soft=3), float)[..., None] / 255
        a = a * (1 - spot) + dim * spot
    black = np.asarray(mask(ruin.size, *STACK_CANDLES, *WALL_CANDLES, soft=.8), float)[..., None] / 255
    a *= 1 - black * (1 - np.array([.36, .35, .38]))  # black wax, as in the finished room
    return Image.fromarray(a.round().clip(0, 255).astype("uint8"))


def lay_back(room, close, box, *shapes, soft=3):
    """Only the shapes (room px) of a generated close-up, laid into the room."""
    w = box[2] - box[0]
    small = Image.new("RGB", room.size)
    small.paste(close.resize((w, w), Image.LANCZOS), box[:2])
    out = room.copy()
    out.paste(small, (0, 0), mask(room.size, *shapes, soft=soft))
    return out


# The clutter's places, in room px: clear of the five spots, the brazier, the gramophone, the staff on the floor and the open door.
STONES = [(300, 1462, 92), (384, 1440, 62), (372, 1500, 52), (232, 1480, 46), (868, 1206, 54), (934, 1226, 78), (1008, 1210, 48), (1010, 1868, 100), (1098, 1892, 66), (1072, 1826, 50), (950, 1902, 50), (1846, 1522, 50)]
BOOKS = [(1664, 1466, 104, 0), (1738, 1492, 108, 1), (1690, 1530, 104, 2), (1786, 1530, 88, 3), (1724, 1462, 92, 2), (364, 1562, 96, 1), (418, 1600, 88, 0)]
PAGES = [(1150, 1790, 78), (1216, 1826, 70), (1640, 1596, 66), (452, 1470, 60), (546, 1392, 68), (1010, 1276, 60), (676, 1534, 58), (1568, 1640, 56)]
# A web: the corner it hangs in, and the far ends of its threads.
WEBS = [((132, 652), [(256, 588), (250, 640), (222, 712), (180, 800), (134, 900)]),
        ((726, 268), [(866, 190), (850, 250), (820, 330), (780, 410), (728, 470)]),
        ((1318, 262), [(1190, 200), (1196, 262), (1222, 340), (1262, 410), (1316, 468)]),
        ((1366, 330), [(1470, 392), (1450, 420), (1420, 450), (1366, 486)]),
        ((1914, 660), [(1836, 612), (1832, 680), (1846, 770), (1872, 850), (1912, 930)]),
        ((846, 600), [(1010, 400), (950, 520), (930, 600), (900, 660), (850, 720)]),
        ((500, 1240), [(436, 1200), (424, 1250), (430, 1290), (470, 1302), (502, 1292)]),
        ((620, 800), [(545, 850), (575, 862), (640, 846), (700, 812), (706, 760)]),
        ((1568, 1150), [(1520, 1110), (1512, 1160), (1520, 1210), (1540, 1262), (1568, 1290)]),
        ((1880, 1390), [(1912, 1370), (1914, 1420), (1908, 1470), (1884, 1476)]),
        ((1700, 860), [(1610, 830), (1650, 870), (1720, 905), (1790, 930), (1800, 880)])]


def plan_clutter(ruin):
    im = ruin.resize((4096, 4096), Image.LANCZOS)  # drawn at twice the size, for smooth thin lines
    d = ImageDraw.Draw(im)
    two = lambda pts: [(2 * x, 2 * y) for x, y in pts]
    for x, y, w in STONES:
        h = w * .62
        d.polygon(two([(x - w / 2, y - h * .1), (x - w * .2, y - h * .6), (x + w * .28, y - h * .55), (x + w / 2, y), (x + w * .3, y + h * .4), (x - w * .25, y + h * .42)]), fill=(120, 119, 117), outline=(16, 16, 18), width=7)
    for x, y, w, c in BOOKS:
        h = w * .30
        side = [(x - w / 2, y), (x + w * .06, y + h), (x + w * .06, y + h + 15), (x - w / 2, y + 15)]
        end = [(x + w * .06, y + h), (x + w / 2, y + h * .1), (x + w / 2, y + h * .1 + 15), (x + w * .06, y + h + 15)]
        d.polygon(two(side), fill=(60, 42, 38), outline=(16, 16, 18), width=6)
        d.polygon(two(end), fill=(205, 190, 160), outline=(16, 16, 18), width=6)
        d.polygon(two([(x - w / 2, y), (x - w * .05, y - h * .85), (x + w / 2, y + h * .1), (x + w * .06, y + h)]), fill=[(96, 66, 46), (104, 46, 44), (58, 74, 56), (52, 64, 84)][c], outline=(16, 16, 18), width=6)
    for x, y, w in PAGES:
        d.polygon(two([(x - w / 2, y), (x, y - w * .27), (x + w / 2, y + w * .02), (x, y + w * .28)]), fill=(206, 194, 166), outline=(30, 26, 22), width=5)
    pale = (205, 206, 204)
    for (cx, cy), ends in WEBS:
        for x, y in ends:
            d.line(two([(cx, cy), (x, y)]), fill=pale, width=5)
        for part in (.3, .5, .7, .9):
            at = [(cx + (x - cx) * part, cy + (y - cy) * part) for x, y in ends]
            for (ax, ay), (bx, by) in zip(at, at[1:]):
                sag = ((ax + bx) / 2 * .92 + cx * .08, (ay + by) / 2 * .92 + cy * .08)
                d.line(two([(ax, ay), sag, (bx, by)]), fill=pale, width=4)
    return im.resize((2048, 2048), Image.LANCZOS)


# The chair without its arm, in room px: what is laid back from chair-ruined-1.
BACK_ARM = [(1062, 1410), (1118, 1395), (1150, 1440), (1150, 1560), (1108, 1575), (1062, 1560)]


# Seen at 1932 px (times 2048 / 1932 are room px): where rubble, books and pages lie in cluttered-2, and where webs hang in webs-1.
HEAPS = [[(165, 1320), (400, 1320), (462, 1365), (462, 1408), (430, 1420), (424, 1496), (446, 1500), (446, 1552), (400, 1555), (290, 1490), (165, 1420)], [(474, 1280), (560, 1280), (560, 1340), (474, 1340)],
         [(602, 1420), (678, 1420), (678, 1475), (602, 1475)], [(785, 1112), (840, 1090), (920, 1090), (985, 1118), (992, 1225), (915, 1225), (785, 1185)],
         [(840, 1700), (1035, 1650), (1125, 1655), (1190, 1710), (1165, 1750), (1100, 1812), (960, 1845), (840, 1800)],
         [(1500, 1375), (1540, 1345), (1690, 1352), (1735, 1405), (1772, 1425), (1735, 1460), (1590, 1540), (1490, 1572), (1435, 1560), (1435, 1512), (1505, 1470)]]
WEB_BOXES = [(120, 460, 400, 885), (685, 170, 925, 505), (1030, 170, 1250, 505), (1280, 295, 1415, 485), (828, 485, 1108, 700), (1555, 480, 1812, 835), (485, 600, 700, 815), (1478, 735, 1745, 870),
             (420, 1105, 518, 1248), (1392, 1105, 1492, 1262), (1728, 1290, 1812, 1420)]
V = 2048 / 1932


def clutter(ruin, things, webs):
    """The heaps laid back from one picture, and the webs of the other as pale threads, half as strong again as drawn."""
    a = np.asarray(ruin, float)
    m = np.asarray(mask(ruin.size, *[[(x * V, y * V) for x, y in p] for p in HEAPS], soft=3), float)[..., None] / 255
    things = np.asarray(things).copy()
    speck = np.zeros(things.shape[:2], "uint8")
    speck[1550:1569, 348:372] = 255  # a mark on the red book's cover that looks like a letter
    out = a * (1 - m) + cv2.inpaint(things, speck, 4, cv2.INPAINT_TELEA) * m
    more = np.asarray(webs, float).mean(2) - a.mean(2)
    more -= low(more, 40)  # threads only, no change of light
    zone = np.asarray(mask(ruin.size, *[[(x0 * V, y0 * V), (x1 * V, y0 * V), (x1 * V, y1 * V), (x0 * V, y1 * V)] for x0, y0, x1, y1 in WEB_BOXES], soft=2), float) / 255
    thread = (np.clip((more - 5) / 45, 0, .85) * zone)[..., None]
    return Image.fromarray((out + (np.array([206, 207, 204]) - out) * thread).round().clip(0, 255).astype("uint8"))


def card(name):
    """A quest card in the size of the others, 848 x 1264. The generator's 2:3 is a hair narrower, so 4 px of the margin go at top and bottom."""
    im = Image.open(DIR + name + ".png").convert("RGB")
    im = im.resize((848, round(848 * im.height / im.width)), Image.LANCZOS)
    y = (im.height - 1264) // 2
    return im.crop((0, y, 848, y + 1264)).quantize(256, dither=Image.Dither.FLOYDSTEINBERG)  # few colors: under the 1.4 MB budget


if __name__ == "__main__":
    if sys.argv[1:] == ["plans"]:
        room = Image.open(DIR + "restored.png").convert("RGB")
        plan_angel(room).save(DIR + "plan-angel.png")
        close_up(room, GLASS).save(DIR + "plan-glass.png")
        plan_reader(room).save(DIR + "plan-reader.png")
        plan_gramophone().save(DIR + "plan-gramophone.png")
        close_up(room, CHAIR).save(DIR + "style-tome.png")
        horn = Image.open(ART + "pieces/export/the-soundscape-spire.webp").convert("RGBA")
        ground = Image.new("RGBA", (600, 1200), "#d8d2c8")
        big = horn.resize((horn.width * 2, horn.height * 2), Image.LANCZOS)
        ground.alpha_composite(big, (88, 100))
        ground.convert("RGB").save(DIR + "ref-gramophone.png")
    elif sys.argv[1:] == ["angel"]:
        plan_angel_2(Image.open(DIR + "restored.png").convert("RGB"), Image.open(DIR + "angel-1.png")).save(DIR + "plan-angel-2.png")
    elif sys.argv[1:] == ["mend"]:
        room, ruin = (Image.open(DIR + n).convert("RGB") for n in ("restored.png", "ruined-1.png"))
        mended = mend_ruin(ruin, room)
        mended.save(DIR + "ruined-mended.png")
        close_up(mended, CHAIR).save(DIR + "plan-chair-ruined.png")
    elif sys.argv[1:] == ["ruin"]:
        ruin = lay_back(Image.open(DIR + "ruined-mended.png").convert("RGB"), Image.open(DIR + "chair-ruined-1.png").convert("RGB"), CHAIR, BACK_ARM)
        ruin.save(DIR + "ruined.png")
        plan_clutter(ruin).save(DIR + "plan-clutter.png")
    elif sys.argv[1:] == ["clutter"]:
        clutter(*(Image.open(DIR + n).convert("RGB") for n in ("ruined.png", "cluttered-2.png", "webs-1.png"))).save(DIR + "cluttered.png")
    elif sys.argv[1:] == ["cards"]:
        for name, project in (("card-declutter-1", "declutter-cursed-tome"), ("card-repair-1", "repair-cursed-tome")):
            card(name).save(f"{DIR}card-face-restoration-{project}.png", optimize=True)
    else:
        sys.exit(__doc__)
