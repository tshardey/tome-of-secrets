"""The Cursed Tome's sketches for round 23: what the generator draws over. No AI here.

  python <checkout>/scripts/heart-art/ruin_cursed_tome.py plans     # plan-angel-3, plan-glass, plan-reader, plan-gramophone, style-tome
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


# The angel's sketch, in room px, as points of smooth closed curves. It stands square to the plinth and faces out from its wall, to the lower left:
# the far wing is the left one, over the warden's ring and staff; the near wing is the right one, over the warden's crown and shoulder.
FAR_WING = [(1452, 960), (1455, 905), (1446, 872), (1424, 853), (1396, 845), (1371, 854), (1358, 880), (1354, 930), (1355, 1000), (1359, 1070), (1366, 1130), (1380, 1196), (1398, 1150), (1420, 1070), (1440, 1010)]
NEAR_WING = [(1452, 985), (1444, 940), (1450, 900), (1470, 879), (1498, 876), (1526, 890), (1545, 922), (1554, 975), (1555, 1040), (1550, 1105), (1542, 1160), (1530, 1204), (1502, 1170), (1476, 1100), (1462, 1035)]
ROBE = [(1420, 962), (1452, 962), (1474, 984), (1482, 1020), (1484, 1080), (1494, 1140), (1517, 1198), (1506, 1216), (1480, 1230), (1446, 1236), (1410, 1229), (1380, 1214), (1375, 1200), (1388, 1130), (1397, 1060), (1398, 1000)]
HAIR = [(1412, 905), (1424, 885), (1444, 880), (1460, 892), (1466, 918), (1466, 950), (1472, 985), (1462, 1004), (1450, 985), (1440, 960), (1420, 950), (1410, 930)]
ARMS = [[(1398, 1012), (1392, 1030), (1402, 1042), (1414, 1026), (1420, 980), (1424, 945), (1420, 918), (1408, 916), (1402, 940), (1402, 975)], [(1446, 1028), (1440, 1048), (1424, 1044), (1416, 1022), (1412, 985), (1408, 950), (1410, 922), (1424, 916), (1434, 930), (1434, 960), (1440, 990)]]
CANDLES = [[(1410, 1164), (1420, 1186), (1424, 1222), (1428, 1236), (1410, 1236), (1392, 1230), (1396, 1220), (1398, 1186)], [(1440, 1190), (1452, 1216), (1462, 1244), (1440, 1252), (1418, 1242), (1426, 1214)]]


def curve(points, n=12):
    """A smooth closed curve through the points (Catmull-Rom)."""
    p = np.asarray(points, float)
    a, b, c, d = (np.roll(p, s, 0)[:, None] for s in (1, 0, -1, -2))
    u = np.linspace(0, 1, n, endpoint=False)[None, :, None]
    return ((2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u ** 2 + (3 * b - a - 3 * c + d) * u ** 3) / 2).reshape(-1, 2)


def sketch_wing(d, outline, at, size, stone, ink, rows=4, wide=5, quills=6):
    """A folded wing: rows of small feathers under a smooth rim, then long quills down to the tip."""
    pts = curve(outline)
    d.polygon(at(pts), fill=stone, outline=ink, width=10)
    inner = pts.mean(0) + (pts - pts.mean(0)) * [.86, .955]
    shape = Image.new("L", size)
    ImageDraw.Draw(shape).polygon(at(inner), fill=255)
    a = np.asarray(shape) > 0
    edge = {y: (x[0], x[-1]) for y in range(0, size[1], 2) if len(x := np.flatnonzero(a[y]))}
    top, end = min(edge), max(edge)
    row = lambda part: edge[min(edge, key=lambda y: abs(y - (top + (end - top) * part)))]
    y_at = lambda part: top + (end - top) * part
    for q in range(quills + 1):
        d.line([(np.interp(q / quills, [0, 1], row(p)), y_at(p)) for p in np.linspace(.40, .97, 24)], fill=ink, width=6)
    for r in range(rows, 0, -1):  # from below, each row over the one under it
        y, deep = .10 + .32 * r / rows, .05 + .012 * r
        n = wide + r % 2
        (x0, x1) = row(y)
        for i in range(n):
            u0, u1 = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
            d.pieslice([u0, y_at(y - deep), u1, y_at(y + deep)], 0, 180, fill=stone, outline=ink, width=6)
            d.rectangle([u0 + 3, y_at(y - deep), u1 - 3, y_at(y) + 3], fill=stone)


def plan_angel(room):
    """The angel drawn flat over the warden, in the same three-quarter view."""
    im = close_up(room, STATUE)
    k = 2048 / (STATUE[2] - STATUE[0])
    at = lambda pts: [((x - STATUE[0]) * k, (y - STATUE[1]) * k) for x, y in pts]
    d = ImageDraw.Draw(im)
    ink, wing, robe, skin = (18, 17, 18), (134, 131, 123), (112, 109, 103), (126, 122, 115)
    sketch_wing(d, FAR_WING, at, im.size, wing, ink)
    sketch_wing(d, NEAR_WING, at, im.size, wing, ink, wide=6)
    for pts, fill in ((ROBE, robe), (HAIR, robe), (ARMS[0], skin), (ARMS[1], skin)):
        d.polygon(at(curve(pts)), fill=fill, outline=ink, width=10)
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
        plan_angel(room).save(DIR + "plan-angel-3.png")
        close_up(room, GLASS).save(DIR + "plan-glass.png")
        plan_reader(room).save(DIR + "plan-reader.png")
        plan_gramophone().save(DIR + "plan-gramophone.png")
        close_up(room, CHAIR).save(DIR + "style-tome.png")
        horn = Image.open(ART + "pieces/export/the-soundscape-spire.webp").convert("RGBA")
        ground = Image.new("RGBA", (600, 1200), "#d8d2c8")
        big = horn.resize((horn.width * 2, horn.height * 2), Image.LANCZOS)
        ground.alpha_composite(big, (88, 100))
        ground.convert("RGB").save(DIR + "ref-gramophone.png")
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
