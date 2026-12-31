"""The Cursed Tome's outlines, and the finished room without its candlelight. No AI here; export_cursed_tome.py saves what this cuts.

  python <checkout>/scripts/heart-art/cut_cursed_tome.py            # tries/cut-*.png, to judge the outlines and the light

Run from the main checkout's root, after try_cursed_tome.py's pictures exist. Needs numpy, pillow and opencv-python-headless.
All outlines are room px (2048). They run along the ink, so an edge that is a pixel off still lies on black.
"""
import os
import sys

import cv2
import numpy as np
from PIL import Image

from finish_cursed_tome import DIR, mask
from ruin_cursed_tome import CANDLES, STACK_CANDLES

N = 2048
SIZE = (N, N)
MIRROR = lambda pts: [(2048 - x, y) for x, y in pts]

# The stone walls: the left one, the three behind the vault, the right one.
WALLS = [[(131, 649), (686, 333), (686, 1168), (500, 1270), (448, 1299), (131, 1480)],
         [(726, 312), (866, 233), (1024, 150), (1182, 233), (1318, 309), (1318, 1150), (1262, 1110), (786, 1110), (726, 1145)],
         [(1360, 340), (1914, 651), (1914, 1479), (1360, 1166)]]
# What stands before the walls, alike in the ruin and in the finished room.
DOOR = [(235, 1445), (236, 1100), (243, 1050), (255, 1005), (275, 965), (300, 938), (325, 920), (340, 915), (370, 920), (400, 937), (420, 955), (435, 985), (441, 1020), (442, 1255), (447, 1262), (448, 1302), (420, 1325), (300, 1400)]
PILLAR = [(681, 270), (683, 345), (686, 385), (684, 395), (684, 1100), (727, 1100), (727, 385), (731, 365), (734, 325), (732, 305), (740, 270)]
PILLAR_RIGHT = [(1308, 270), (1312, 325), (1317, 365), (1318, 385), (1318, 1110), (1307, 1120), (1307, 1145), (1367, 1180), (1366, 1130), (1360, 1118), (1361, 385), (1364, 365), (1365, 335), (1365, 270)]
SCONCE = [(735, 655), (742, 650), (749, 655), (750, 688), (757, 691), (755, 698), (748, 701), (746, 712), (738, 717), (728, 714), (722, 706), (727, 701), (736, 707), (738, 700), (728, 696), (729, 690), (735, 688)]
SCONCE_RIGHT = [(2045 - x, y) for x, y in SCONCE]
ARCH_LEFT = [(1024, 307), (1000, 318), (960, 345), (920, 380), (890, 415), (868, 455), (850, 500), (838, 540), (831, 580), (830, 603), (819, 606), (819, 614), (827, 625), (826, 640), (828, 655), (831, 662), (831, 1015), (826, 1026), (825, 1040), (820, 1048), (818, 1070), (818, 1088)]
STEP = [(818, 1086), (784, 1106), (784, 1124), (816, 1173), (1230, 1173), (1263, 1124), (1263, 1106), (1230, 1086)]
VAULT = ARCH_LEFT + STEP[1:-1] + MIRROR(ARCH_LEFT)[::-1]
WINDOW = [(1403, 788), (1404, 560), (1408, 535), (1420, 505), (1440, 480), (1462, 462), (1480, 485), (1498, 520), (1510, 550), (1518, 580), (1521, 610), (1521, 857)]
CABINET = [(499, 847), (530, 836), (528, 820), (533, 810), (545, 801), (560, 798), (572, 802), (579, 810), (579, 772), (588, 767), (589, 761), (591, 767), (600, 771), (601, 784), (608, 770), (625, 764), (640, 767), (650, 777), (653, 773), (663, 769), (664, 764), (666, 769),
           (668, 768), (665, 752), (668, 740), (676, 731), (690, 727), (706, 731), (716, 742), (718, 755), (735, 762), (753, 772), (752, 783), (747, 792), (745, 1165), (751, 1170), (751, 1196), (735, 1206), (560, 1306), (501, 1277), (501, 1245), (506, 1240), (506, 870), (503, 866)]
CABINET_DOOR = [(734, 804), (741, 805), (788, 840), (788, 855), (783, 1014), (786, 1018), (786, 1040), (781, 1047), (772, 1212), (766, 1214), (727, 1172), (727, 804)]
CABINET_PANE = [(742, 826), (775, 850), (773, 900), (762, 1191), (734, 1162), (738, 980)]  # broken: the wall shows between the shards
BOOKCASE = [(1558, 818), (1563, 813), (1563, 793), (1571, 775), (1578, 790), (1580, 802), (1590, 808), (1612, 797), (1612, 787), (1620, 776), (1638, 770), (1655, 775), (1665, 787), (1667, 797), (1673, 794), (1674, 788), (1676, 794), (1685, 798), (1687, 826), (1693, 815), (1700, 796), (1708, 813),
            (1710, 823), (1722, 814), (1738, 815), (1748, 823), (1751, 837), (1761, 835), (1762, 829), (1764, 835), (1771, 840), (1772, 868), (1781, 868), (1781, 862), (1792, 859), (1793, 853), (1795, 859), (1801, 863), (1802, 878), (1810, 871), (1825, 866), (1840, 870), (1850, 883), (1852, 900), (1849, 918),
            (1862, 922), (1870, 918), (1868, 905), (1876, 890), (1883, 905), (1884, 925), (1887, 935), (1886, 945), (1880, 955), (1880, 985), (1877, 990), (1877, 1335), (1882, 1342), (1882, 1350), (1878, 1357), (1877, 1440), (1881, 1460), (1825, 1497), (1566, 1347), (1566, 1318), (1571, 1308), (1571, 1230), (1567, 1220), (1575, 1208), (1575, 900), (1573, 888), (1569, 875), (1568, 845), (1559, 832)]
ROBE = [(1437, 926), (1431, 940), (1428, 975), (1419, 990), (1418, 1000), (1413, 1010), (1400, 1015), (1394, 1003), (1378, 1002), (1372, 1010), (1372, 1019), (1377, 1027), (1389, 1028), (1391, 1060), (1393, 1080), (1397, 1094), (1406, 1093), (1420, 1077), (1416, 1110), (1411, 1149),
        (1322, 1197), (1322, 1208), (1329, 1213), (1329, 1248), (1319, 1254), (1319, 1272), (1433, 1337), (1547, 1272), (1547, 1256), (1538, 1250), (1538, 1212), (1546, 1205), (1546, 1194), (1523, 1181), (1512, 1165), (1503, 1130), (1501, 1095), (1511, 1065), (1511, 1050), (1505, 1015), (1509, 1008), (1507, 998), (1500, 985), (1488, 975), (1486, 950), (1480, 930)]
STAFF = [(1377, 895), (1390, 895), (1390, 1170), (1377, 1170)]
STAFF_STUB = [(1377, 960), (1382, 966), (1388, 956), (1388, 1053), (1377, 1053)]
RING = (1383.5, 878)  # its outer radius is 20.5 px, its hole 13
CROWN = [(1419, 896), (1428, 884), (1446, 875), (1452, 875), (1464, 884), (1486, 886), (1502, 898), (1500, 915), (1488, 938), (1434, 936), (1422, 916)]  # antlers, with the wall between them
CROWN_GAPS = [(1424, 922), (1428, 890), (1431, 904), (1439, 885), (1443, 897), (1448, 905), (1445, 915), (1455, 890), (1467, 895), (1467, 902), (1462, 913), (1481, 898), (1481, 909), (1494, 895), (1494, 904), (1494, 927), (1470, 888)]
ANTLERS = [[(1426, 906), (1427, 911), (1436, 918), (1441, 927), (1450, 936)], [(1436, 897), (1440, 904), (1438, 915)], [(1449, 885), (1448, 889), (1453, 900), (1452, 930)], [(1459, 896), (1456, 903), (1456, 917)],
           [(1467, 916), (1470, 921), (1469, 928)], [(1490, 905), (1488, 915), (1480, 928), (1462, 938)], [(1440, 930), (1465, 938), (1484, 930)], [(1456, 924), (1465, 924)], [(1474, 924), (1478, 917), (1481, 923)]]
WHOLE_ANTLERS = [[(1476, 897), (1475, 903), (1475, 915), (1469, 928)]]  # broken off in the ruin

# Who repairs what. The borders run where the ruin and the finished room are alike, so they may be loose.
FALLEN_STAFF = [(1130, 1225), (1290, 1168), (1308, 1168), (1308, 1186), (1190, 1250), (1165, 1272), (1130, 1262)]
FALLEN_HAND = [(1284, 1296), (1330, 1290), (1350, 1310), (1346, 1330), (1310, 1345), (1284, 1332)]
OWNS = {
    "window": [WINDOW],
    "cabinet": [CABINET, CABINET_DOOR, [(690, 1165), (785, 1200), (785, 1250), (740, 1250), (690, 1215)]],
    "bookcase": [BOOKCASE, [(1640, 1390), (1745, 1380), (1750, 1450), (1690, 1430)]],
    "statue": [[(1364, 850), (1557, 850), (1566, 900), (1566, 1285), (1548, 1290), (1433, 1348), (1308, 1280), (1308, 1200), (1368, 1168)], FALLEN_STAFF, FALLEN_HAND],
    "chair": [[(728, 1430), (800, 1415), (930, 1405), (930, 1330), (1024, 1300), (1120, 1330), (1122, 1408), (1240, 1440), (1318, 1530), (1318, 1610), (1230, 1705), (1100, 1748), (940, 1748), (800, 1700), (728, 1620)]],
    "vault": [VAULT],
}
# Every flame: where its wick stands, and how high it burns. The first two belong to the vault's light, the others to the furniture's.
FLAMES = {"glow": [(742, 654, 28), (1303, 654, 28)],
          "glow-furniture": [(589, 770, 26), (663, 773, 26), (1673, 799, 26), (1761, 839, 26), (1792, 864, 26), (1688, 1048, 26), (1711, 1062, 26), (1410, 1188, 22), (1440, 1213, 22), (494, 1540, 28), (521, 1503, 28), (544, 1537, 28)]}
STAY_UNLIT = [[(576, 758), (601, 758), (614, 830), (590, 842), (576, 838)], [(652, 762), (676, 762), (688, 800), (680, 822), (650, 806)],  # the ruin's own candles
              [(1660, 784), (1687, 784), (1687, 834), (1660, 834)], [(1749, 826), (1772, 826), (1776, 888), (1744, 888)], [(1778, 850), (1802, 850), (1802, 906), (1774, 906)], SCONCE, SCONCE_RIGHT]


def low(a, s):
    return cv2.GaussianBlur(a, (0, 0), s)


def soft(*polys, by=1.0):
    return np.asarray(mask(SIZE, *polys, soft=by), np.float32) / 255


def grown(*polys, by, blur=1.5):
    hard = np.asarray(mask(SIZE, *polys, soft=0))
    return low(cv2.dilate(hard, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * by + 1,) * 2)).astype(np.float32) / 255, blur)


def pic(name):
    return np.asarray(Image.open(f"{DIR}{name}.png").convert("RGB"), np.float32)


def changed(a, b, least=11, faint=5, grow=4):
    """Where two pictures show different things, a little widened, with a soft edge. A clear change takes its faint ends along."""
    d = np.abs(low(a, 1.5) - low(b, 1.5)).max(2)
    _, lab, stats, _ = cv2.connectedComponentsWithStats((d > faint).astype("uint8"))
    clear = np.bincount(lab[d > least], minlength=len(stats)) >= 12
    clear[0] = False
    m = cv2.dilate(clear[lab].astype("uint8"), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * grow + 1,) * 2))
    return low(m.astype(np.float32), 2)


def dim(room, ruin):
    """How much darker the ruin's light is, per channel. Measured on stone only: the ruin's wood and cloth are faded, which is no light."""
    a, b = low(room, 1), low(ruin, 1)
    stone = 1 - grown(DOOR, *OWNS["window"], *OWNS["cabinet"], *OWNS["bookcase"], *OWNS["chair"], *OWNS["vault"], by=2)
    same = stone.copy()
    for _ in range(3):
        g = np.ones_like(a)
        for s in (160, 70, 26):  # the finest measure wins where there is enough stone for it
            weight = low(same, s)
            here = np.clip(weight * 5, 0, 1)[..., None]
            g = g * (1 - here) + low(b * same[..., None], s) / (low(a * same[..., None], s) + .02) * here
        same = stone * np.exp(-(np.abs(a * g - b).max(2) / 9) ** 2)
    return g.clip(.45, 1.15)


def black_wick(im, x, y):
    """Draws a burnt wick into the picture where a flame stood."""
    wick = cv2.resize(cv2.line(np.zeros((320, 320), "uint8"), (160, 242), (163, 208), 255, 9), (80, 80), interpolation=cv2.INTER_AREA)
    im[y - 60:y + 20, x - 40:x + 40] *= 1 - .92 * (wick[..., None] / 255)


def unlit_candles(cold, ruin):
    """The candles that the ruin does not have, put out by hand: no flame, a wick, and none of the light close to it."""
    out = cold.copy()
    rows = np.arange(N)[:, None]
    # Behind the plinth's candles stands the ruin's own robe.
    robe = (soft([(1392, 1110), (1490, 1110), (1490, 1202), (1440, 1210), (1424, 1206), (1404, 1196), (1400, 1180)], by=4) * (1 - np.maximum(soft(CANDLES[0], by=.7) * (rows > 1187), soft(CANDLES[1], by=.7) * (rows > 1212))))[..., None]
    out = out * (1 - robe) + ruin * robe
    yy, xx = np.mgrid[:N, :N].astype(np.float32)
    for x, y, high in FLAMES["glow-furniture"][5:9]:
        shelf = x > 1600
        near = np.exp(-(((xx - x) / 24) ** 2 + ((yy - y + 2) / 27) ** 2))[..., None]
        near = near if shelf else near * (yy > 1186)[..., None] * (1 - robe)
        out *= 1 - near * (1 - np.array([.62, .66, .74] if shelf else [.80, .81, .87], np.float32))
        out += (out.mean(2, keepdims=True) - out) * near * .45  # what is close to them is gray again
        x0, y0, x1, y1 = x - 40, y - 60, x + 40, y + 20
        if shelf:
            flame = np.zeros(SIZE, "uint8")
            cv2.ellipse(flame, (x, y - high // 2 - 1), (6, high // 2 + 2), 0, 0, 360, 255, -1)
            out[y0:y1, x0:x1] = cv2.inpaint(out[y0:y1, x0:x1].clip(0, 255).astype("uint8"), flame[y0:y1, x0:x1], 5, cv2.INPAINT_TELEA)
        black_wick(out, x, y)
    return out


def cold_room(room, ruin):
    """The finished room in the ruin's light, with every candle out."""
    out = unlit_candles(room * dim(room, ruin), ruin)
    near = np.zeros(SIZE, "uint8")
    for x, y, _ in FLAMES["glow"] + FLAMES["glow-furniture"][:5]:  # the wall around them is the same in the ruin
        cv2.circle(near, (x, y - 14), 34, 1, -1)
    m = np.maximum.reduce([soft(*STAY_UNLIT, by=1.5), low(near.astype(np.float32), 9), grown(*STACK_CANDLES, by=26, blur=5)])[..., None]
    return out * (1 - m) + ruin * m


def meet_on_ink(gray, walls, things):
    """Which px between the two belong to the wall. Both spread at once, and black ink is dear to cross, so they meet within the ink line."""
    part = np.s_[140:1500, 120:1930]  # no wall lies outside it
    gray, walls, things, out = gray[part], walls[part], things[part], np.zeros(SIZE, "uint8")
    price = 1 + 25 * np.clip((78 - low(gray, .5)) / 45, 0, 1) ** 2
    far = [np.where(m > 0, 0, 1e6).astype(np.float32) for m in (walls, things)]
    for _ in range(28):
        far = [np.minimum(d, cv2.erode(d, np.ones((3, 3), "uint8")) + price) for d in far]
    out[part] = far[0] < far[1]
    return out


def wall(pic, ruined):
    """How much of each px is stone wall, in the finished room or in the ruin."""
    solid = lambda *p: (np.asarray(mask(SIZE, *p, soft=0)) > 0).astype("uint8")
    less = lambda m, by: cv2.erode(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * by + 1,) * 2))
    gray, inside, rows = pic.mean(2), solid(*WALLS), np.arange(N)[:, None]
    big, sconces = solid(DOOR, PILLAR, PILLAR_RIGHT, VAULT, WINDOW, CABINET, BOOKCASE, ROBE), solid(SCONCE, SCONCE_RIGHT)
    thin = sconces | solid(*([CABINET_DOOR, STAFF_STUB] if ruined else [STAFF]))
    things = less(big, 4) | less(solid(DOOR, PILLAR, PILLAR_RIGHT), 7) | less(thin, 4)
    things &= 1 - (solid(PILLAR, PILLAR_RIGHT) & (1 - less(solid(PILLAR, PILLAR_RIGHT), 7)) & (1 - less(solid(VAULT, CABINET, BOOKCASE), 4)))
    robe = solid(ROBE)
    things &= 1 - (robe & (1 - less(robe, 6)) & (rows > 925) & (rows < 1190))
    for x in (0, 2045):  # the arms of the sconces are too thin for that
        for line in ([(730, 692), (754, 693)], [(727, 704), (735, 713), (743, 711), (747, 702)], [(742, 662), (742, 684)]):
            cv2.polylines(things, [np.array([(abs(x - px), y) for px, y in line])], False, 1, 1)
    walls = inside & (1 - cv2.dilate(big | thin | solid(CROWN), np.ones((5, 5), "uint8")))
    for line in ANTLERS + ([] if ruined else WHOLE_ANTLERS):
        cv2.polylines(things, [np.array(line)], False, 1, 1)
    for x, y in CROWN_GAPS:
        walls[y, x] = 1
    if not ruined:
        yy, xx = np.mgrid[:N, :N]
        r = np.hypot(xx - RING[0], yy - RING[1])
        walls[r < 23] = 0
        things[(r < 18) & (r > 15)] = 1
        walls[r < 9] = 1
    things &= 1 - solid(BESIDE_CASE)
    cv2.polylines(walls, [np.array(BESIDE_CASE_WALL)], False, 1, 1)
    out = meet_on_ink(gray, walls, things) & inside
    if ruined:
        glass = cv2.dilate(((pic[..., 2] > pic[..., 0] + 7) & (gray > 78)).astype("uint8"), np.ones((5, 5), "uint8"))
        out = np.where(solid(CABINET_PANE) > 0, 1 - glass, out).astype("uint8")
        dark = cv2.morphologyEx((low(gray, 1) < 52).astype("uint8"), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
        for x0, y0, x1, y1 in HOLES:
            out[y0:y1, x0:x1] &= 1 - cv2.dilate(dark, np.ones((3, 3), "uint8"))[y0:y1, x0:x1]
    return low(out.astype(np.float32), .8)


# The bookcase's outline is a few px too wide under its top's left end: this is wall.
BESIDE_CASE = [(1554, 826), (1562, 826), (1564, 831), (1566, 836), (1569, 838), (1570, 850), (1554, 850)]
BESIDE_CASE_WALL = [(1561, 828), (1562, 832), (1563, 835), (1565, 838), (1567, 840), (1567, 848)]
HOLES = [(490, 510, 640, 620), (1620, 600, 1790, 760)]  # where the ruin's walls are broken through


def paint(pic, w, hue=(255, 0, 200), part=.55):
    return pic * (1 - part * w[..., None]) + np.array(hue, np.float32) * part * w[..., None]


if __name__ == "__main__":
    if sys.argv[1:]:
        sys.exit(__doc__)
    os.makedirs(DIR + "tries", exist_ok=True)
    save = lambda name, a: Image.fromarray(a.clip(0, 255).astype("uint8")).save(f"{DIR}tries/cut-{name}.png")
    room, ruin = pic("restored"), pic("ruined")
    cold = cold_room(room, ruin)
    save("cold", cold)
    save("light", (room - cold) * 3 + 20)
    save("changed", np.repeat(changed(cold, ruin)[..., None] * 255, 3, 2))
    save("wall", paint(cold, wall(cold, False)))
    save("wall-ruin", paint(ruin, wall(ruin, True)))
