"""Cut the other four atmospheres and the three item stickers out of nook-atmospheres.png and nook-items.png.

Both are edits of nook-closeup.png, so whatever differs from it is a prop or its shadow. A shadow is the old
pixel made evenly darker; anything else (another color, or ink) belongs to the prop.
Run from the repository root (needs numpy and pillow):
  python scripts/heart-art/export_nook_props.py            # cut out, print positions
  python scripts/heart-art/export_nook_props.py --closeup  # only make nook-closeup.png, before drawing the props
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

# The gnome and the moth are traced whole, because the dark window leads run into their outlines.
GNOME = [(1028, 375), (1031, 379), (1044, 389), (1058, 405), (1070, 422), (1079, 440), (1083, 451), (1086, 454), (1086, 460), (1083, 470), (1087, 475), (1088, 482), (1086, 490), (1090, 492), (1099, 505), (1104, 520),
         (1102, 532), (1095, 542), (1092, 546), (1097, 554), (1092, 561), (1086, 565), (1085, 572), (1083, 580), (1084, 588), (1092, 590), (1095, 590), (1100, 581), (1101, 589), (1108, 591), (1106, 599), (1111, 610),
         (1111, 621), (1108, 626), (1085, 632), (1068, 634), (1046, 640), (1012, 634), (998, 622), (994, 610), (998, 602), (996, 591), (1005, 592), (1016, 591), (1017, 582), (1014, 570), (1011, 564), (1002, 555),
         (1006, 540), (1000, 525), (1002, 510), (1010, 495), (1021, 486), (1020, 478), (1012, 471), (1010, 461), (1012, 456), (1016, 448), (1018, 432), (1024, 408), (1026, 392), (1023, 380)]
MOTH = [(1157, 269), (1160, 261), (1172, 251), (1185, 246), (1205, 243), (1238, 241), (1240, 236), (1240, 232), (1228, 231), (1218, 227), (1211, 221), (1222, 221), (1234, 224), (1242, 229), (1247, 227),
        (1247, 217), (1251, 208), (1258, 198), (1260, 206), (1258, 216), (1251, 227), (1251, 231), (1258, 231), (1270, 218), (1290, 199), (1303, 189), (1318, 185), (1330, 187), (1335, 193), (1334, 203),
        (1329, 215), (1324, 232), (1318, 241), (1311, 246), (1317, 253), (1319, 262), (1315, 273), (1305, 283), (1290, 289), (1283, 286), (1275, 278), (1275, 291), (1271, 294), (1264, 290), (1260, 285),
        (1261, 296), (1255, 305), (1242, 313), (1228, 311), (1217, 304), (1212, 294), (1213, 291), (1203, 293), (1190, 288), (1180, 282), (1163, 277)]
# name: (picture, loose outline around the prop alone, how far to slide it right in close-up pixels)
PROPS = {
    "excavation": ("nook-atmospheres", [(560, 870), (700, 870), (700, 1140), (860, 1140), (860, 1400), (640, 1400), (555, 1320)], 0),
    "nature": ("nook-atmospheres", [(20, 1430), (450, 1430), (450, 1660), (560, 1680), (560, 1910), (20, 1910)], 0),
    "wanderer": ("nook-atmospheres", [(1245, 1500), (1360, 1350), (1460, 1350), (1560, 1400), (1560, 1720), (1330, 1740), (1245, 1700)], 0),
    "clouds": ("nook-atmospheres", [(650, 1400), (900, 1400), (1020, 1470), (1080, 1680), (1080, 1780), (650, 1780)], 0),
    "gnome": ("nook-items", GNOME, 115),  # out of the left-hand candles, into the gap
    "moth": ("nook-items", MOTH, 0),
    "painting": ("nook-items", [(135, 50), (425, 50), (425, 440), (135, 440)], 0),
}

# Parts of a prop as brown (or green) as what is behind them, which the comparison cannot find.
SOLID = {
    "excavation": [[(661, 893), (666, 891), (672, 895), (671, 905), (649, 1136), (635, 1136)],
                   [(652, 1266), (690, 1253), (692, 1240), (700, 1233), (708, 1235), (712, 1250), (730, 1244), (758, 1258), (770, 1261), (817, 1284), (818, 1352), (751, 1386), (656, 1335)],
                   [(768, 1195), (762, 1172), (775, 1162), (800, 1165), (815, 1185), (820, 1215), (800, 1230), (780, 1240), (770, 1235), (764, 1215)]],
    "nature": [[(136, 1700), (150, 1688), (200, 1700), (320, 1675), (322, 1690), (312, 1712), (300, 1768), (310, 1780), (307, 1800), (300, 1820), (270, 1838), (225, 1846), (180, 1840), (155, 1825), (143, 1800), (143, 1783), (152, 1770), (140, 1715)],
               [(341, 1775), (345, 1790), (353, 1800), (363, 1833), (354, 1845), (355, 1862), (375, 1875), (403, 1881), (430, 1877), (450, 1862), (454, 1848), (446, 1838), (450, 1800), (461, 1790), (463, 1770), (400, 1750), (370, 1760)]],
    "wanderer": [[(1262, 1545), (1264, 1525), (1285, 1517), (1291, 1515), (1287, 1500), (1289, 1477), (1390, 1458), (1430, 1435), (1440, 1425), (1468, 1406), (1472, 1416), (1483, 1412), (1495, 1422), (1500, 1438), (1495, 1451), (1512, 1459),
                  (1530, 1463), (1540, 1472), (1540, 1498), (1538, 1590), (1540, 1612), (1500, 1633), (1380, 1693), (1352, 1705), (1334, 1715), (1318, 1703), (1272, 1675), (1264, 1660), (1265, 1645), (1266, 1552)],
                 [(1420, 1400), (1412, 1398), (1390, 1399), (1384, 1408), (1376, 1402), (1375, 1390), (1383, 1384), (1395, 1382), (1420, 1384), (1430, 1374), (1440, 1374), (1443, 1382), (1436, 1395), (1435, 1410), (1513, 1684), (1510, 1690), (1500, 1691), (1497, 1684), (1424, 1425)],
                 [(1357, 1447), (1366, 1441), (1380, 1447), (1390, 1454), (1385, 1459), (1370, 1456), (1359, 1451)], [(1386, 1452), (1387, 1437), (1394, 1429), (1401, 1434), (1400, 1442), (1392, 1452)]],
    "clouds": [[(806, 1685), (842, 1685), (842, 1705), (835, 1722), (837, 1732), (829, 1746), (818, 1746), (811, 1732), (811, 1720), (806, 1705)],
               [(683, 1645), (712, 1655), (708, 1672), (711, 1680), (705, 1693), (693, 1694), (687, 1680), (689, 1672)]],
    "gnome": [GNOME],
    "moth": [MOTH],
    "painting": [[(152, 174), (393, 66), (403, 71), (403, 100), (400, 125), (400, 145), (404, 190), (400, 230), (403, 262), (405, 312), (385, 318), (362, 328), (330, 340), (290, 370), (240, 383), (210, 404), (167, 426), (154, 418)]],
}
TITLES = {"excavation": "The Excavation", "nature": "The Soaking in Nature", "wanderer": "The Wanderer's Path", "clouds": "Head in the Clouds",
          "gnome": "Garden Gnome", "moth": "Mystical Moth", "painting": "Gilded Painting"}
# What the mockup already shows here (FIGURES in its index.html), for the contact sheets.
EXISTING = {
    "fire": [28.285, 54.039, 4.583, 6.173], "candle-shadow": [44.294, 37.397, 11.693, 4.787], "candle": [44.634, 37.371, 10.96, 4.342],
    "reader-shadow": [43.692, 42.916, 8.397, 14.544], "reader": [44.242, 43.283, 7.507, 13.785], "skin-brown": [46.465, 44.721, 4.185, 5.807],
    "cat-shadow": [52.455, 49.456, 4.735, 3.27], "cat": [52.952, 49.979, 3.819, 2.302], "tea-shadow": [47.982, 57.591, 4.473, 3.113], "tea": [48.27, 58.193, 3.636, 1.91],
    "music-shadow": [58.158, 52.124, 5.886, 12.268], "music": [58.759, 52.699, 4.735, 11.222],
}
# The ivy's stems, two pixels wide.
STEMS = [[(358, 1797), (347, 1822), (342, 1845), (332, 1865), (322, 1878), (305, 1882), (290, 1876)], [(303, 1882), (300, 1890)], [(340, 1868), (330, 1868)], [(322, 1857), (336, 1859)], [(333, 1805), (345, 1826)], [(337, 1773), (360, 1755)],
         [(455, 1763), (470, 1770), (476, 1785), (479, 1802)], [(487, 1825), (497, 1838), (508, 1840), (518, 1835)], [(500, 1839), (499, 1845)], [(478, 1777), (486, 1773)], [(440, 1710), (438, 1722)], [(462, 1745), (470, 1735)]]


def pic(name):
    return np.asarray(Image.open(f"{DIR}{name}.png").convert("RGB"), np.float32)


def shape(poly):
    im = Image.new("L", (N, N), 0)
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


def save(name, rgb, alpha, slide):
    im = Image.fromarray(np.dstack([rgb.clip(0, 255), alpha * 255]).round().astype("uint8"), "RGBA").resize((SIZE, SIZE), Image.LANCZOS)
    box = im.getchannel("A").point(lambda v: 255 if v > 2 else 0).getbbox()
    im.crop(box).save(f"{OUT}{name}.webp", quality=88, method=4)
    x0, y0, x1, y1 = [v / SIZE * CROP[2] for v in box]
    return [round(v / N * 100, 3) for v in (CROP[0] + x0 + slide / N * CROP[2], CROP[1] + y0, x1 - x0, y1 - y0)]


def cut(name, fig, base, outline):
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


def export(name):
    source, outline, slide = PROPS[name]
    fig, base = pic(source), pic("nook-closeup")
    m = cut(name, fig, base, outline)
    place = save(name, fig, filt(m, ImageFilter.GaussianBlur(1)), slide)
    # Shadow on whatever is behind: only darkness, so it works on any color and theme.
    dark = np.clip(1 - (filt(fig.mean(2) / 255, ImageFilter.GaussianBlur(7)) + .02) / (filt(base.mean(2) / 255, ImageFilter.GaussianBlur(7)) + .02), 0, .5)
    near = filt(m, ImageFilter.MaxFilter(41), ImageFilter.GaussianBlur(14))
    return {name: place, name + "-shadow": save(name + "-shadow", np.zeros_like(fig), np.where(m, .3, dark) * near, slide)}


def sheet(job):
    """The finished room at the reading view with the seven props, and optionally everything that was there before."""
    theme, before, places = job
    x, y, w = CROP
    im = Image.open(f"{OUT}{theme}-full.webp").convert("RGB").crop((x, y, x + w, y + w)).resize((N, N), Image.LANCZOS)
    for name, (px, py, pw, ph) in [*(EXISTING.items() if before else ()), *sorted(places.items(), key=lambda p: not p[0].endswith("-shadow"))]:
        p = Image.open(f"{OUT}{name}.webp").convert("RGBA").resize((round(pw / 100 * N * N / w), round(ph / 100 * N * N / w)), Image.LANCZOS)
        im.paste(p, (round((px / 100 * N - x) * N / w), round((py / 100 * N - y) * N / w)), p)
    im.save(f"{OUT}../contact-{theme}{'-with-existing' if before else ''}.png")


def grid(places):
    im, font = Image.new("RGB", (2000, 1120), "#8d8a84"), ImageFont.load_default(30)
    for i, name in enumerate(PROPS):
        p = Image.open(f"{OUT}{name}.webp").convert("RGBA")
        k = min(460 / p.width, 460 / p.height)
        p = p.resize((round(p.width * k), round(p.height * k)), Image.LANCZOS)
        x, y = i % 4 * 500, i // 4 * 560
        im.paste(p, (x + (500 - p.width) // 2, y + (490 - p.height) // 2), p)
        ImageDraw.Draw(im).text((x + 250, y + 520), TITLES[name], "#16120e", font, "mm")
    im.save(OUT + "../contact-cutouts.png")


def main():
    if "--closeup" in sys.argv:
        x, y, w = CROP
        Image.open(DIR + "hall-fireplace-clean.png").convert("RGB").crop((x, y, x + w, y + w)).resize((N, N), Image.LANCZOS).save(DIR + "nook-closeup.png")
        return
    places = {}
    with ProcessPoolExecutor(4) as pool:
        for made in pool.map(export, PROPS):
            places.update(made)
        list(pool.map(sheet, [(theme, before, places) for theme in ("dark", "light") for before in (False, True)]))
    grid(places)
    print(json.dumps(places))


if __name__ == "__main__":
    main()
