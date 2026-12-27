"""Cut the other four atmospheres and the three item stickers out of nook-atmospheres.png, nook-items.png and nook-redone.png.

Each is an edit of a close-up, so whatever differs from that close-up is a prop or its shadow. A shadow is the old
pixel made evenly darker; anything else (another color, or ink) belongs to the prop.
Run from the repository root (needs numpy and pillow):
  python scripts/heart-art/export_nook_props.py                    # cut out all seven, print positions
  python scripts/heart-art/export_nook_props.py clouds gnome moth  # only these; the others must still match KEPT
  python scripts/heart-art/export_nook_props.py --closeup          # only make nook-closeup.png, before drawing round 11
  python scripts/heart-art/export_nook_props.py --furnished        # only make nook-furnished.png, before drawing round 12
It also makes contact sheets at the reading view (contact-*.png, beside hall/), to judge the props by eye.
Only writes the seven props and their shadows; export_figures.py and export_hall.py own the other files in hall/.
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

DIR = ".superpowers/heart-of-the-library/source/"
OUT = ".superpowers/heart-of-the-library/hall/"
N, K = 2048, 2048 / 1932  # shapes were read off a 1932px view
CROP = (443, 530, 975)    # where the close-up sits in the 2048px hall
SIZE = 1820               # saved close-up width: the same sharpness as export_figures.py

# Traced whole by hand: each sits on something of nearly its own color.
CHAIR = [(545.0, 1373.3), (565.0, 1359.3), (593.3, 1335.0), (636.7, 1310.0), (690.0, 1292.7), (736.7, 1290.0), (778.3, 1294.0), (803.3, 1290.7), (826.7, 1296.0), (845.0, 1308.3), (856.7, 1330.0), (858.3, 1346.7), (854.0, 1373.3), (853.3, 1410.0),
         (893.3, 1409.3), (896.7, 1413.3), (894.0, 1435.0), (913.3, 1436.7), (925.0, 1444.0), (938.3, 1443.3), (950.0, 1451.7), (966.7, 1455.0), (976.7, 1470.0), (988.3, 1480.0), (995.0, 1496.7), (993.3, 1518.3), (990.0, 1528.3), (996.7, 1558.3),
         (1003.3, 1580.0), (995.0, 1585.0), (997.7, 1598.3), (997.7, 1630.0), (995.0, 1658.3), (987.3, 1668.3), (989.3, 1683.3), (983.3, 1700.0), (980.0, 1710.0), (988.3, 1720.0), (988.3, 1730.0), (980.0, 1734.0), (970.0, 1730.0), (963.3, 1715.0),
         (958.3, 1700.0), (952.7, 1685.0), (954.0, 1678.3), (790.0, 1751.7), (785.0, 1766.7), (783.3, 1786.7), (779.3, 1800.0), (775.0, 1810.0), (780.0, 1823.3), (778.3, 1835.0), (768.3, 1836.7), (760.0, 1830.0), (758.3, 1813.3), (750.7, 1800.0),
         (745.0, 1781.7), (746.0, 1770.0), (743.3, 1762.7), (630.0, 1691.7), (620.0, 1730.0), (608.3, 1732.7), (595.0, 1726.7), (600.7, 1700.0), (600.7, 1675.0), (596.7, 1666.7), (590.0, 1603.3), (545.0, 1386.7)]
STONE_GNOME = [(1852.0, 1259.6), (1852.4, 1266.0), (1848.0, 1280.0), (1846.4, 1294.0), (1849.0, 1314.0), (1850.0, 1330.0), (1850.6, 1344.0), (1850.0, 1354.0), (1847.0, 1363.0), (1857.0, 1378.0), (1861.0, 1388.0), (1862.0, 1402.0), (1861.0, 1422.0), (1857.0, 1435.0),
         (1852.4, 1442.0), (1856.0, 1454.0), (1862.0, 1470.0), (1860.0, 1478.0), (1848.0, 1486.0), (1848.0, 1502.0), (1845.6, 1516.0), (1871.0, 1529.0), (1871.6, 1548.0), (1868.0, 1554.0), (1814.0, 1587.0), (1810.0, 1586.0), (1736.0, 1552.0), (1735.0, 1530.0),
         (1752.0, 1520.0), (1763.0, 1514.0), (1764.0, 1498.0), (1772.0, 1497.0), (1769.6, 1484.0), (1759.0, 1472.0), (1765.0, 1443.0), (1758.0, 1438.0), (1750.0, 1426.0), (1745.0, 1413.0), (1749.0, 1400.0), (1762.0, 1382.0), (1771.0, 1368.0), (1777.0, 1350.0),
         (1777.0, 1338.0), (1773.0, 1328.0), (1781.0, 1316.0), (1794.0, 1297.0), (1819.0, 1272.0), (1834.0, 1267.0)]
GNOME = [(1028, 375), (1031, 379), (1044, 389), (1058, 405), (1070, 422), (1079, 440), (1083, 451), (1086, 454), (1086, 460), (1083, 470), (1087, 475), (1088, 482), (1086, 490), (1090, 492), (1099, 505), (1104, 520),
         (1102, 532), (1095, 542), (1092, 546), (1097, 554), (1092, 561), (1086, 565), (1085, 572), (1083, 580), (1084, 588), (1092, 590), (1095, 590), (1100, 581), (1101, 589), (1108, 591), (1106, 599), (1111, 610),
         (1111, 621), (1108, 626), (1085, 632), (1068, 634), (1046, 640), (1012, 634), (998, 622), (994, 610), (998, 602), (996, 591), (1005, 592), (1016, 591), (1017, 582), (1014, 570), (1011, 564), (1002, 555),
         (1006, 540), (1000, 525), (1002, 510), (1010, 495), (1021, 486), (1020, 478), (1012, 471), (1010, 461), (1012, 456), (1016, 448), (1018, 432), (1024, 408), (1026, 392), (1023, 380)]
MOTH = [(1577.8, 1520.0), (1580.0, 1515.0), (1585.0, 1513.6), (1593.3, 1515.0), (1601.7, 1520.6), (1610.0, 1529.4), (1617.8, 1540.0), (1626.7, 1554.4), (1631.1, 1553.9), (1633.6, 1553.3), (1631.7, 1548.9), (1631.1, 1540.0), (1633.3, 1532.2), (1636.7, 1537.8),
        (1637.6, 1544.4), (1635.6, 1552.2), (1638.9, 1557.8), (1641.1, 1554.4), (1647.8, 1552.0), (1659.4, 1553.3), (1658.9, 1555.6), (1651.1, 1557.2), (1640.0, 1558.9), (1639.1, 1564.4), (1644.4, 1567.2), (1665.6, 1573.9), (1677.8, 1580.6), (1685.6, 1587.8),
        (1689.4, 1598.9), (1687.2, 1603.9), (1680.0, 1606.7), (1666.7, 1607.2), (1654.4, 1610.0), (1643.3, 1607.2), (1643.3, 1612.2), (1640.0, 1617.2), (1631.1, 1619.8), (1622.2, 1618.9), (1611.7, 1612.8), (1607.8, 1606.1), (1608.9, 1598.3), (1604.4, 1598.7),
        (1603.3, 1594.4), (1604.4, 1588.9), (1598.9, 1592.4), (1592.2, 1593.9), (1582.2, 1588.9), (1576.7, 1580.0), (1575.6, 1571.1), (1578.9, 1562.8), (1583.9, 1560.6), (1580.6, 1552.2), (1578.9, 1542.2), (1578.3, 1531.1)]
GNOME_SPOT = [(1725, 1250), (1932, 1250), (1932, 1595), (1725, 1595)]  # kept out of the moth's glow
# name: (edited picture, the picture it is an edit of, outline: loose unless the prop is TRACED)
PROPS = {
    "excavation": ("nook-atmospheres", "nook-closeup", [(560, 870), (700, 870), (700, 1140), (860, 1140), (860, 1400), (640, 1400), (555, 1320)]),
    "nature": ("nook-atmospheres", "nook-closeup", [(20, 1430), (450, 1430), (450, 1660), (560, 1680), (560, 1910), (20, 1910)]),
    "wanderer": ("nook-atmospheres", "nook-closeup", [(1245, 1500), (1360, 1350), (1460, 1350), (1560, 1400), (1560, 1720), (1330, 1740), (1245, 1700)]),
    "clouds": ("nook-redone", "nook-furnished", CHAIR),
    "gnome": ("nook-items", "nook-closeup", GNOME),
    "moth": ("nook-redone", "nook-furnished", MOTH),
    "painting": ("nook-items", "nook-closeup", [(135, 50), (425, 50), (425, 440), (135, 440)]),
}

# Other seats the maintainer compared with the chair, and the stone gnome, which was rejected. Exported only when named.
OTHERS = {
    "clouds-chair-s": PROPS["clouds"],
    "clouds-chair-m": PROPS["clouds"],
    "clouds-ottoman": ("nook-atmospheres", "nook-closeup", [(650, 1400), (900, 1400), (1020, 1470), (1080, 1680), (1080, 1780), (650, 1780)]),
    "gnome-stone": ("nook-redone", "nook-furnished", STONE_GNOME),
}
TRACED = {"clouds", "clouds-chair-s", "clouds-chair-m", "gnome-stone", "moth"}
# (scale, a point on the close-up, where that point goes)
CHAIR_TOP = (545, 1290)
MOVED = {
    # The maintainer chose 1.3 (2026-12-27): position [34.363, 59.686, 14.826, 17.649], shadow [33.615, 58.699, 16.255, 19.281].
    # At 1.15 the seated reader's head comes level with the top of the back; 1.3 is roomier and stands on the rug's back corner.
    "clouds": (1.3, CHAIR_TOP, (520, 1375)), "clouds-chair-s": (1, CHAIR_TOP, (560, 1375)), "clouds-chair-m": (1.15, CHAIR_TOP, (535, 1375)),
    "gnome": (1, (0, 0), (115 / K, 0)),  # out of the left-hand candles, into the gap
    "gnome-stone": (.82, (1804, 1587), (1812, 1578)), "moth": (.8, (1640, 1567), (1644, 1568)),
}
# Parts of a prop as brown (or green) as what is behind them, which the comparison cannot find.
SOLID = {
    "clouds-ottoman": [[(806, 1685), (842, 1685), (842, 1705), (835, 1722), (837, 1732), (829, 1746), (818, 1746), (811, 1732), (811, 1720), (806, 1705)],
               [(683, 1645), (712, 1655), (708, 1672), (711, 1680), (705, 1693), (693, 1694), (687, 1680), (689, 1672)]],
    "gnome": [GNOME],
    "excavation": [[(661, 893), (666, 891), (672, 895), (671, 905), (649, 1136), (635, 1136)],
                   [(652, 1266), (690, 1253), (692, 1240), (700, 1233), (708, 1235), (712, 1250), (730, 1244), (758, 1258), (770, 1261), (817, 1284), (818, 1352), (751, 1386), (656, 1335)],
                   [(768, 1195), (762, 1172), (775, 1162), (800, 1165), (815, 1185), (820, 1215), (800, 1230), (780, 1240), (770, 1235), (764, 1215)]],
    "nature": [[(136, 1700), (150, 1688), (200, 1700), (320, 1675), (322, 1690), (312, 1712), (300, 1768), (310, 1780), (307, 1800), (300, 1820), (270, 1838), (225, 1846), (180, 1840), (155, 1825), (143, 1800), (143, 1783), (152, 1770), (140, 1715)],
               [(341, 1775), (345, 1790), (353, 1800), (363, 1833), (354, 1845), (355, 1862), (375, 1875), (403, 1881), (430, 1877), (450, 1862), (454, 1848), (446, 1838), (450, 1800), (461, 1790), (463, 1770), (400, 1750), (370, 1760)]],
    "wanderer": [[(1262, 1545), (1264, 1525), (1285, 1517), (1291, 1515), (1287, 1500), (1289, 1477), (1390, 1458), (1430, 1435), (1440, 1425), (1468, 1406), (1472, 1416), (1483, 1412), (1495, 1422), (1500, 1438), (1495, 1451), (1512, 1459),
                  (1530, 1463), (1540, 1472), (1540, 1498), (1538, 1590), (1540, 1612), (1500, 1633), (1380, 1693), (1352, 1705), (1334, 1715), (1318, 1703), (1272, 1675), (1264, 1660), (1265, 1645), (1266, 1552)],
                 [(1420, 1400), (1412, 1398), (1390, 1399), (1384, 1408), (1376, 1402), (1375, 1390), (1383, 1384), (1395, 1382), (1420, 1384), (1430, 1374), (1440, 1374), (1443, 1382), (1436, 1395), (1435, 1410), (1513, 1684), (1510, 1690), (1500, 1691), (1497, 1684), (1424, 1425)],
                 [(1357, 1447), (1366, 1441), (1380, 1447), (1390, 1454), (1385, 1459), (1370, 1456), (1359, 1451)], [(1386, 1452), (1387, 1437), (1394, 1429), (1401, 1434), (1400, 1442), (1392, 1452)]],
    "painting": [[(152, 174), (393, 66), (403, 71), (403, 100), (400, 125), (400, 145), (404, 190), (400, 230), (403, 262), (405, 312), (385, 318), (362, 328), (330, 340), (290, 370), (240, 383), (210, 404), (167, 426), (154, 418)]],
}
TITLES = {"excavation": "The Excavation", "nature": "The Soaking in Nature", "wanderer": "The Wanderer's Path", "clouds": "Head in the Clouds",
          "gnome": "Garden Gnome", "moth": "Mystical Moth", "painting": "Gilded Painting"}
# What the mockup already shows here (FIGURES in its index.html), for the contact sheets.
EXISTING = {
    "fire": [28.662, 54.688, 3.662, 5.357], "candle-shadow": [44.32, 38.208, 11.614, 3.819], "candle": [44.399, 37.031, 11.222, 4.578],
    "reader-shadow": [43.692, 42.916, 8.397, 14.544], "reader": [44.242, 43.283, 7.507, 13.785], "skin-brown": [46.465, 44.721, 4.185, 5.807],
    "cat-shadow": [52.455, 49.456, 4.735, 3.27], "cat": [52.952, 49.979, 3.819, 2.302], "tea-shadow": [48.035, 57.617, 4.342, 2.982], "tea": [48.27, 58.167, 3.662, 1.936],
    "music-shadow": [58.21, 52.176, 5.807, 11.98], "music": [58.759, 52.699, 4.708, 11.196],
}
REPAIRS = {"nook": [36.621, 42.822, 26.855, 24.17], "hearth": [23.096, 34.033, 19.141, 33.105]}  # LAYERS in the mockup
VERSION = "-v3"  # on the contact sheets, so older ones stay to compare with
# Where the props that were right the first time sit, for the close-up the redone ones were drawn into.
KEPT = {
    "excavation": [35.678, 47.799, 6.618, 12.32], "excavation-shadow": [35.102, 47.302, 7.874, 13.445], "nature": [22.599, 61.584, 12.111, 11.196], "nature-shadow": [21.945, 60.8, 13.393, 12.687],
    "wanderer": [52.654, 59.675, 6.984, 8.527], "wanderer-shadow": [51.948, 59.047, 8.318, 9.6], "painting": [25.241, 27.396, 6.513, 9.129], "painting-shadow": [24.534, 26.821, 7.847, 10.359],
}
# The ivy's stems, two pixels wide.
STEMS = [[(358, 1797), (347, 1822), (342, 1845), (332, 1865), (322, 1878), (305, 1882), (290, 1876)], [(303, 1882), (300, 1890)], [(340, 1868), (330, 1868)], [(322, 1857), (336, 1859)], [(333, 1805), (345, 1826)], [(337, 1773), (360, 1755)],
         [(455, 1763), (470, 1770), (476, 1785), (479, 1802)], [(487, 1825), (497, 1838), (508, 1840), (518, 1835)], [(500, 1839), (499, 1845)], [(478, 1777), (486, 1773)], [(440, 1710), (438, 1722)], [(462, 1745), (470, 1735)]]


def pic(name):
    return np.asarray(Image.open(f"{DIR}{name}.png").convert("RGB"), np.float32)


def shape(*polys):
    im = Image.new("L", (N, N), 0)
    for poly in polys:
        ImageDraw.Draw(im).polygon([(x * K, y * K) for x, y in poly], fill=255)
    return np.asarray(im) > 0


def filt(m, *filters):
    im = Image.fromarray((np.clip(m, 0, 1) * 255).astype("uint8"))
    for f in filters:
        im = im.filter(f)
    return np.asarray(im, np.float32) / 255


def pieces(mask, smallest):
    """Drop specks smaller than `smallest` pixels. Joins each row's runs to the touching runs above, in one pass."""
    runs, parent, size, above = [], [], [], []

    def root(i):
        while parent[i] != i:
            i = parent[i]
        return i

    for y, row in enumerate(mask):
        edges = np.flatnonzero(np.diff(np.r_[0, row.astype(np.int8), 0]))
        here = []
        for x0, x1 in zip(edges[::2].tolist(), edges[1::2].tolist()):
            i = len(parent)
            parent.append(i), size.append(x1 - x0), here.append((x0, x1, i)), runs.append((y, x0, x1))
            for a0, a1, j in above:
                if a0 < x1 and x0 < a1:
                    big, small = root(j), root(i)
                    if big != small:
                        parent[small] = big
                        size[big] += size[small]
        above = here
    keep = np.zeros_like(mask)
    for i, (y, x0, x1) in enumerate(runs):
        keep[y, x0:x1] = size[root(i)] >= smallest
    return keep


def save(name, rgb, alpha):
    im = Image.fromarray(np.dstack([rgb.clip(0, 255), alpha * 255]).round().astype("uint8"), "RGBA").resize((SIZE, SIZE), Image.LANCZOS)
    box = im.getchannel("A").point(lambda v: 255 if v > 2 else 0).getbbox()
    im.crop(box).save(f"{OUT}{name}.webp", quality=88, method=4)
    x0, y0, x1, y1 = [v / SIZE * CROP[2] for v in box]
    scale, start, end = MOVED.get(name.removesuffix("-shadow"), (1, (0, 0), (0, 0)))
    x, y = [(v - a * CROP[2] / 1932) * scale + b * CROP[2] / 1932 for v, a, b in zip((x0, y0), start, end)]
    return [round(v / N * 100, 3) for v in (CROP[0] + x, CROP[1] + y, (x1 - x0) * scale, (y1 - y0) * scale)]


def cut(name, fig, base, outline):
    if name in TRACED:
        return shape(outline)
    f, b = [np.dstack([filt(p[..., c] / 255, ImageFilter.GaussianBlur(1.2)) for c in range(3)]) for p in (fig, base)]
    dim = (f * b).sum(2) / ((b * b).sum(2) + 1e-4)          # how much darker or lighter the old pixel became
    other = np.abs(f - b * dim[..., None]).max(2)            # what darkening alone cannot explain
    changed = np.abs(f - b).max(2) > .06
    m = changed & ((other > .045) | (dim < .42) | (dim > 1.25)) & shape(outline)
    m = filt(m, ImageFilter.MaxFilter(5), ImageFilter.MinFilter(5)) > .5
    for part in SOLID[name]:
        m |= shape(part)
    if name == "nature":
        im = Image.new("L", (N, N), 0)
        for stem in STEMS:
            ImageDraw.Draw(im).line([(x * K, y * K) for x, y in stem], fill=255, width=4)
        m |= np.asarray(im) > 0
    m = ~pieces(~pieces(m, 150), 150)                        # drop specks and fill pinholes, keep real gaps
    return filt(m, ImageFilter.GaussianBlur(1.5)) > .5


def glow(fig, base, near):
    """The moth's gold dust, as pale gold with just enough opacity to brighten what was behind it."""
    gold = np.array([255, 222, 150], np.float32)
    dust = np.clip(((fig - base) / (gold - base).clip(40))[..., :2].mean(2) - .03, 0, .8)
    return gold, filt(dust, ImageFilter.GaussianBlur(1)) * near


def export(name):
    source, before, outline = (PROPS | OTHERS)[name]
    fig, base = pic(source), pic(before)
    m = cut(name, fig, base, outline)
    alpha, rgb = filt(m, ImageFilter.GaussianBlur(1)), fig
    if name == "moth":
        gold, dust = glow(fig, base, filt(m, *[ImageFilter.MaxFilter(31)] * 3, ImageFilter.GaussianBlur(20)) * ~shape(GNOME_SPOT))
        rgb = np.where((alpha > .02)[..., None], fig, gold)
        alpha = np.maximum(alpha, dust)
    place = save(name, rgb, alpha)
    # Shadow on whatever is behind: only darkness, so it works on any color and theme.
    dark = np.clip(1 - (filt(fig.mean(2) / 255, ImageFilter.GaussianBlur(7)) + .02) / (filt(base.mean(2) / 255, ImageFilter.GaussianBlur(7)) + .02), 0, .5)
    near = filt(m, ImageFilter.MaxFilter(41), ImageFilter.GaussianBlur(14))
    return {name: place, name + "-shadow": save(name + "-shadow", np.zeros_like(fig), np.where(m, .3, dark) * near)}


def lay(im, layers):
    """Paste layers from hall/ on a reading-view picture. layers: name -> position in percent of the hall."""
    x, y, w = CROP
    for name, (px, py, pw, ph) in layers.items():
        p = Image.open(f"{OUT}{name}.webp").convert("RGBA").resize((round(pw / 100 * N * N / w), round(ph / 100 * N * N / w)), Image.LANCZOS)
        im.paste(p, (round((px / 100 * N - x) * N / w), round((py / 100 * N - y) * N / w)), p)
    return im


# Back to front: the plants stand nearer than the chair, so their leaves cross it.
BACK_TO_FRONT = ["painting", "gnome", "excavation", "fire", "candle", "reader", "skin", "cat", "tea", "music", "clouds", "nature", "wanderer", "moth"]


def shadows_first(places):
    """Drawing order: every shadow, then the props from back to front."""
    return dict(sorted(places.items(), key=lambda p: (not p[0].endswith("-shadow"), BACK_TO_FRONT.index(p[0].split("-")[0]))))


def view(im):
    x, y, w = CROP
    return im.convert("RGB").crop((x, y, x + w, y + w)).resize((N, N), Image.LANCZOS)


def sheet(job):
    """The finished room at the reading view with the seven props, and optionally everything that was there before."""
    theme, before, places = job
    im = view(Image.open(f"{OUT}{theme}-full.webp"))
    lay(im, shadows_first({**(EXISTING if before else {}), **places}))
    im.save(f"{OUT}../contact-{theme}{'-with-existing' if before else ''}{VERSION}.png", compress_level=2)


def rundown_sheet(job):
    """Every prop over the room with no repairs, and with only the reading nook repaired. No reader or cat, so the surfaces show."""
    theme, places = job
    im, props = Image.new("RGB", (2 * N, N)), {k: v for k, v in EXISTING.items() if k.split("-")[0] not in ("reader", "skin", "cat")}
    for i, repairs in enumerate(([], ["hearth", "nook"])):
        room = Image.open(f"{OUT}{theme}-rundown.webp").convert("RGB").resize((N, N), Image.LANCZOS)
        for name in repairs:
            x, y, w, h = [round(v / 100 * N) for v in REPAIRS[name]]
            p = Image.open(f"{OUT}{theme}-{name}.webp").convert("RGBA").resize((w, h), Image.LANCZOS)
            room.paste(p, (x, y), p)
        im.paste(lay(view(room), shadows_first({**props, **places})), (i * N, 0))
    im.save(f"{OUT}../contact-{theme}-rundown{VERSION}.png", compress_level=2)


def grid(places):
    im, font = Image.new("RGB", (2000, 1120), "#8d8a84"), ImageFont.load_default(30)
    for i, name in enumerate(PROPS):
        p = Image.open(f"{OUT}{name}.webp").convert("RGBA")
        k = min(460 / p.width, 460 / p.height)
        p = p.resize((round(p.width * k), round(p.height * k)), Image.LANCZOS)
        x, y = i % 4 * 500, i // 4 * 560
        im.paste(p, (x + (500 - p.width) // 2, y + (490 - p.height) // 2), p)
        ImageDraw.Draw(im).text((x + 250, y + 520), TITLES[name], "#16120e", font, "mm")
    im.save(OUT + f"../contact-cutouts{VERSION}.png")


def main():
    if "--closeup" in sys.argv:
        view(Image.open(DIR + "hall-fireplace-clean.png")).save(DIR + "nook-closeup.png")
        return
    if "--furnished" in sys.argv:
        lay(Image.open(DIR + "nook-closeup.png"), shadows_first({**EXISTING, **KEPT})).save(DIR + "nook-furnished.png")
        return
    places = dict(KEPT)
    names = sys.argv[1:] or list(PROPS)
    with ProcessPoolExecutor(4) as pool:
        for made in pool.map(export, names):
            places.update(made)
        print(json.dumps(places))
        places = {k: v for k, v in places.items() if k.removesuffix("-shadow") in PROPS}
        jobs = [pool.submit(sheet, (theme, before, places)) for theme in ("dark", "light") for before in (False, True)]
        for job in jobs + [pool.submit(rundown_sheet, (theme, places)) for theme in ("dark", "light")]:
            job.result()
    grid(places)


if __name__ == "__main__":
    main()
