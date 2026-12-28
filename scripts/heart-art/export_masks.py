"""Cut the masks that let Decorate color the wallpaper and the booth's leather in the Heart of the Library.

Paper is where the empty hall (grand-dark-shell.png) has wallpaper and nothing stands in front of it. Furniture is
found by color, and by the outlines traced below where color cannot tell it from paper. The finished and the ruined
room get their own masks, because a repaired piece and a broken one leave different paper uncovered. The light
pictures line up with the dark ones, so one set serves both themes. The rug's mask (tint-rug.webp) is kept as it is.

Run from the main checkout's root (needs numpy and pillow):
  python <checkout>/scripts/heart-art/export_masks.py            masks, check and contact sheets
  python <checkout>/scripts/heart-art/export_masks.py --check    check the masks on disk; writes nothing
  python <checkout>/scripts/heart-art/export_masks.py --old      check the first mask, tint-walls.webp; it must fail
"""
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageDraw
from PIL.ImageFilter import GaussianBlur, MaxFilter, MinFilter

from export_nook_props import DIR, K, N, OUT, filt, pic, shape  # not from export_figures.py, which exports its pictures when it is imported

ROOM = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../assets/data/heartRoom.json"), encoding="utf8"))
BOXES = ROOM["layers"] | {"paper-walls": [6.25, 7.1, 87.6, 65.6], "tint-rug": [28.906, 70.166, 38.721, 22.754], "tint-walls": [6.299, 7.227, 87.451, 65.381]}
PIECES = ("doors", "catalog", "bookcase", "chandelier", "hearth", "nook")

# ---- Outlines, read off the 1932 px view that export_hall.py uses ----

WALL = [(124, 606), (966, 142), (1809, 606), (1809, 1222), (1112, 842), (820, 842), (124, 1222)]
DIM = [(125, 607), (200, 567), (200, 1178), (125, 1218)]  # paper too dark to pass for green
LOW_PAPER = [[(145, 1190), (158, 1190), (158, 1230), (145, 1230)], [(474, 1005), (483, 1010), (483, 1050), (474, 1050)]]  # below the empty hall's rail
SPECK = [(478, 905), (500, 905), (500, 968), (478, 968)]
ARCH = [(157, 1240), (157, 1025), (152, 1022), (148, 985), (154, 975), (155, 944), (162, 889), (175, 844), (203, 785), (232, 732), (268, 684), (297, 657), (313, 651), (349, 658), (388, 673), (420, 700), (447, 737), (465, 780), (475, 821), (482, 837), (479, 869), (476, 878), (476, 1164), (482, 1171), (484, 1240)]
MIRROR = [(560, 691), (570, 697), (582, 703), (590, 714), (599, 712), (603, 719), (610, 728), (616, 742), (618, 760), (625, 778), (630, 792), (625, 810), (620, 832), (620, 850), (612, 868), (609, 880), (599, 896), (582, 920), (571, 935), (552, 927), (530, 920), (517, 910), (514, 895), (507, 877), (500, 855), (497, 845), (502, 825), (502, 805), (509, 777), (510, 762), (520, 745), (531, 732), (540, 717), (552, 697)]
FRAMES = [
    [(698, 635), (803, 580), (805, 700), (700, 760)],
    [(747, 757), (812, 720), (813, 778), (750, 814)],
    [(693, 783), (738, 760), (737, 833), (693, 854)],
    [(1332, 755), (1343, 760), (1350, 767), (1380, 773), (1397, 790), (1413, 798), (1432, 802), (1433, 830), (1432, 953), (1417, 950), (1403, 937), (1383, 930), (1367, 920), (1347, 907), (1330, 898), (1330, 863), (1334, 827), (1330, 797)],
]
BOOKCASE = [(1440, 645), (1506, 607), (1792, 765), (1790, 785), (1783, 800), (1783, 1300), (1457, 1300), (1457, 740), (1456, 728), (1457, 719), (1453, 706), (1453, 698), (1450, 692), (1450, 669), (1446, 659), (1440, 651)]
WINDOW = [(840, 819), (840, 395), (843, 375), (851, 345), (870, 300), (893, 262), (925, 226), (965, 201), (1005, 226), (1037, 262), (1060, 300), (1079, 345), (1087, 375), (1090, 395), (1090, 819)]
STANDING = [ARCH, WINDOW, MIRROR, *FRAMES, BOOKCASE]  # the same in both pictures

CATALOG = [(1230, 965), (1262, 947), (1277, 920), (1302, 909), (1355, 937), (1363, 946), (1366, 970), (1375, 967), (1414, 990), (1415, 1010), (1445, 1025), (1445, 1190), (1230, 1190)]
MANTEL = [(477, 1007), (501, 997), (518, 995), (519, 980), (545, 966), (566, 975), (575, 965), (600, 962), (606, 955), (604, 935), (609, 912), (617, 905), (643, 914), (645, 925), (690, 945), (690, 1240), (477, 1240)]
BUST = [(584, 887), (595, 891), (600, 905), (601, 925), (607, 940), (605, 950), (595, 961), (600, 975), (592, 981), (577, 981), (571, 974), (574, 961), (557, 947), (556, 941), (566, 930), (567, 900), (572, 890)]
MANTEL_CANDLES = [
    [(508, 917), (511, 922), (513, 924), (513, 956), (517, 957), (516, 961), (512, 963), (514, 998), (503, 998), (505, 963), (501, 961), (500, 957), (504, 956), (504, 924)],
    [(647, 845), (649, 853), (651, 855), (651, 886), (655, 887), (653, 892), (641, 892), (640, 887), (643, 886), (643, 855), (645, 853)],
]
RUINED_CATALOG = [(1230, 965), (1288, 938), (1443, 1020), (1443, 1190), (1230, 1190)]
RUINED_MANTEL = [(478, 1007), (508, 995), (512, 978), (525, 985), (551, 971), (605, 940), (641, 924), (683, 944), (690, 1240), (478, 1240)]
PLASTER = [  # bare wall where the paper is torn off
    [(480, 920), (487, 917), (498, 918), (502, 928), (508, 935), (511, 943), (509, 953), (502, 961), (493, 960), (486, 958), (484, 948), (481, 935)],
    [(1282, 843), (1292, 857), (1303, 880), (1304, 890), (1301, 900), (1301, 908), (1304, 917), (1308, 922), (1315, 929), (1320, 930), (1324, 936), (1324, 942), (1329, 951), (1282, 927)],
    [(1416, 957), (1418, 972), (1422, 982), (1428, 1005), (1410, 996), (1414, 982), (1415, 972)],
]
GREEN_PLASTER = [(627, 722), (634, 708), (641, 703), (641, 740), (628, 732)]  # by the pilaster, painted a little green

# The chandelier hangs in the same place in both pictures: two rings, given as (x, y, half width, half height).
RINGS = [((1256, 627, 84, 51), (1256, 625, 75, 36)), ((1257, 721.5, 163, 98.5), (1257, 719.5, 151, 81.5))]
CUPS = [(1199, 588, 14, 7), (1256, 574, 13, 8), (1176, 621.5, 14, 8), (1335.5, 621.5, 14, 8), (1143.5, 651.5, 15, 8), (1196.5, 663.5, 15, 9), (1256.5, 671.5, 15, 9), (1315.5, 663.5, 15, 9), (1369, 651.5, 15, 8)]
LOW_CUPS = [(1311.5, 588, 14, 7), (1097, 720, 14, 8), (1415, 720, 14, 8), (1143.5, 783, 15, 8), (1256.5, 809, 15, 8), (1369, 783, 15, 8)]
ARMS = [[(1145, 664), (1150, 674), (1160, 681), (1172, 678), (1180, 667)], [(1196, 672), (1198, 684), (1205, 692), (1212, 688), (1216, 674)],
        [(1296, 672), (1300, 686), (1307, 692), (1314, 688), (1317, 674)], [(1331, 668), (1338, 677), (1350, 682), (1362, 678), (1369, 664)]]
CANDLES = [(1200, 558, 590), (1256, 545, 577), (1311.5, 558, 590), (1176.5, 590, 622), (1335.5, 590, 622), (1143.5, 621, 653), (1369, 620, 652), (1196.5, 630, 664), (1315.5, 630, 664), (1256.5, 638, 672), (1097, 688, 720), (1415, 688, 720), (1143.5, 750, 784), (1369, 750, 784), (1256.5, 778, 810)]  # x, top and foot of the wax
DROPS = [(1173.6, 648, 669, 4), (1337.4, 648, 669, 4), (1142.6, 687, 712, 5), (1095.6, 764, 790, 4.5), (1144, 818, 844, 6)]  # x, top, foot, half width
LIT_DROPS = [(1199.4, 702, 726, 5), (1313, 702, 726, 5), (1370, 687, 711, 5), (1416.6, 766, 790, 5)]
STEMS = [[(1142.6, 672), (1142.6, 688)], [(1093, 742), (1096, 766)], [(1143.6, 793), (1143.6, 820)], [(1370, 666), (1370, 688)], [(1313, 688), (1313, 704)], [(1199, 690), (1199, 704)]]
BEADS = [
    [(1149, 685), (1159, 693), (1167, 694), (1176, 692), (1190, 682)],
    [(1199, 696), (1208, 704), (1216, 710), (1224, 710), (1234, 705), (1241, 697), (1247, 688)],
    [(1266, 688), (1271, 697), (1278, 704), (1287, 710), (1296, 710), (1303, 704), (1309, 696)],
    [(1322, 682), (1331, 689), (1339, 694), (1346, 694), (1353, 692), (1361, 688), (1370, 676)],
    [(1094, 746), (1098, 762), (1102, 774), (1104, 785), (1108, 796), (1113, 804), (1120, 809), (1128, 808), (1134, 804), (1140, 798)],
    [(1148, 798), (1153, 807), (1157, 816), (1162, 826), (1171, 835), (1181, 841), (1192, 846), (1203, 848), (1214, 847), (1224, 844), (1234, 838), (1242, 831), (1248, 823)],
    [(1264, 823), (1270, 831), (1278, 838), (1288, 844), (1298, 847), (1309, 848), (1320, 847), (1331, 842)],
    [(1400, 805), (1405, 796), (1408, 786), (1411, 774), (1414, 762), (1417, 750), (1418, 742)],
]
CANDLELIT = [(1110, 540), (1235, 512), (1280, 512), (1400, 560), (1432, 660), (1432, 745), (1325, 745), (1325, 850), (1110, 850), (1080, 700)]
CHAINS = [[(1241, 506), (1203, 605), (1199, 628)], [(1248, 506), (1214, 654)], [(1264, 506), (1298, 654)], [(1272, 506), (1310, 605), (1313, 628)], [(1198, 706), (1154, 774)], [(1316, 712), (1362, 774)], [(1112, 716), (1138, 699)], [(1374, 699), (1402, 716)]]
# The wreck is as grey as the shaded paper behind it, so all of it is traced.
SPOKES = [[(1240, 634), (1218, 646)], [(1246, 638), (1232, 658)], [(1266, 634), (1280, 658)], [(1270, 634), (1294, 648)]]
STUBS = [
    [(1090, 690), (1104, 690), (1105, 716), (1112, 720), (1110, 727), (1092, 728), (1091, 741), (1088, 741), (1084, 720), (1090, 714)],
    [(1137, 748), (1151, 749), (1151, 774), (1159, 780), (1157, 786), (1153, 789), (1153, 808), (1150, 808), (1148, 789), (1137, 789), (1136, 804), (1133, 804), (1132, 786), (1129, 780), (1137, 774)],
]
WRECK_CHAINS = [
    [(1241, 506), (1203, 605), (1199, 612)], [(1248, 506), (1214, 654)], [(1264, 506), (1298, 654)], [(1272, 506), (1292, 542), (1306, 558), (1321, 561)], [(1207, 696), (1154, 774)],
]
WEBS = [[(1108, 690), (1200, 690), (1165, 775), (1140, 750), (1108, 735)], [(1165, 785), (1245, 800), (1245, 890), (1165, 850)], [(1272, 725), (1335, 785), (1325, 855), (1282, 805)], [(1375, 678), (1400, 678), (1400, 730), (1375, 730)], [(575, 965), (648, 820), (665, 945)]]
WRECK_BITS = [[(1200, 608), (1211, 627)], [(1308, 598), (1310, 628)], [(1311, 696), (1314, 712), (1311, 725)], [(1302, 583), (1303, 587), (1307, 592), (1316, 592), (1321, 586), (1321, 583)]]
WRECK_GONE = [[(1398, 600), (1440, 600), (1440, 850), (1352, 850), (1352, 684), (1390, 684), (1395, 676), (1398, 676)], [(1303, 572), (1320, 572), (1321, 584), (1316, 591), (1307, 591), (1302, 584)]]

LEATHER = [(755, 907), (778, 896), (809, 884), (841, 875), (887, 867), (925, 863), (966, 862), (1012, 864), (1050, 868), (1091, 877), (1122, 885), (1153, 896), (1181, 906), (1173, 913), (1172, 931), (1181, 943), (1178, 965), (1170, 987), (1173, 993), (1172, 999), (1128, 1020), (1119, 1015), (1103, 1020), (1095, 1027), (1097, 1037), (1106, 1043), (1101, 1056), (1095, 1066), (1064, 1056),
           (1005, 1040), (966, 1036), (908, 1039), (903, 1045), (869, 1056), (839, 1067), (834, 1056), (826, 1045), (834, 1037), (836, 1027), (831, 1020), (819, 1015), (802, 1020), (761, 998), (762, 993), (767, 991), (756, 971), (752, 949), (759, 937), (759, 918)]
NOT_LEATHER = [  # pillows and blanket
    [(767, 956), (834, 928), (842, 945), (894, 931), (906, 956), (921, 990), (853, 1016), (847, 1001), (820, 1012), (780, 991), (773, 974)],
    [(1109, 934), (1134, 948), (1169, 959), (1159, 990), (1128, 1002), (1114, 1009), (1084, 985), (1092, 965)],
    [(1012, 996), (1058, 975), (1083, 985), (1111, 1001), (1109, 1012), (1075, 1031), (1066, 1040), (1062, 1081), (1003, 1059), (1008, 1021), (1022, 1009), (1014, 1002)],
]


# ---- Drawing helpers: every one gives a True or False per pixel ----

def draw(kind, coords, **how):
    im = Image.new("L", (N, N), 0)
    getattr(ImageDraw.Draw(im), kind)([(x * K, y * K) for x, y in coords], fill=255, **how)
    return np.asarray(im) > 0


def area(*polys):
    return shape(*polys)


def blur(picture, r):
    return np.dstack([filt(picture[..., c] / 255, GaussianBlur(r)) * 255 for c in range(3)])


def oval(x, y, w, h):
    return draw("ellipse", [(x - w, y - h), (x + w, y + h)])


def stroke(points, width):
    return draw("line", points, width=round(width * K), joint="curve")


def drop(x, top, foot, w):
    return oval(x, foot - 1.4 * w, w, 1.4 * w) | area([(x, top), (x + w, foot - 1.6 * w), (x - w, foot - 1.6 * w)])


def flame(x, top):
    return area([(x, top - 23), (x + 3, top - 16), (x + 5, top - 9), (x + 3.5, top), (x - 3.5, top), (x - 5, top - 9), (x - 3, top - 16)])


def any_of(masks):
    return np.logical_or.reduce(list(masks))


def fill_holes(m):
    im = Image.new("L", (N + 2, N + 2), 0)
    im.paste(Image.fromarray(m.astype("uint8") * 255), (1, 1))
    ImageDraw.floodfill(im, (0, 0), 128)
    return np.asarray(im)[1:-1, 1:-1] != 128


# ---- Where the paper is ----

def hall():
    """Everywhere the empty hall has wallpaper. Filling the holes also fills the window, which WINDOW takes away again."""
    r, g, b = np.moveaxis(pic("grand-dark-shell"), 2, 0)
    green = ((g > r * 1.02) & (g > b * 1.02)) * shape(WALL)
    return fill_holes((filt(green, MaxFilter(9), MinFilter(9), MinFilter(5), MaxFilter(5)) > .5) | area(DIM))


def not_paper(picture, t):
    """Wood, brass, wax and leather: redder than any wallpaper, also in candlelight."""
    q = blur(picture, 1)
    r, g = q[..., 0], q[..., 1]
    return filt((r > g * t) & (q.max(-1) > 24), MaxFilter(3), MinFilter(3), MinFilter(3), MaxFilter(3)) > .5


def ring(outer, inner):
    return oval(*outer) & ~oval(*inner)


def pale(picture, light):
    """Glass and cobweb: brighter and greyer than paper."""
    q = blur(picture, .6)
    high = q.max(-1)
    return filt((q.min(-1) > high * .79) & (high > light), MaxFilter(3)) > .5


def webs(picture):
    """Cobweb threads: paler than what is around them."""
    light = picture @ np.array([.3, .59, .11], np.float32)
    around = filt(light / 255, GaussianBlur(5)) * 255
    return pale(picture, 95) & (light > around + 10) & area(*WEBS)


def clearly_green(picture, t=1.14):
    q = blur(picture, .8)
    return (q[..., 1] > q[..., 0] * t) & (q[..., 1] > q[..., 2] * 1.02)


def outlined(picture, t, *polys, depth=8):
    """Traced things, trimmed to their real edge: up to `depth` pixels in, what is clearly green is still paper."""
    m = area(*polys)
    return m & ((filt(m, MinFilter(2 * depth + 1)) > .5) | ~clearly_green(picture, t))


def finished_paper(inside):
    picture = pic("hall-fireplace-clean")
    traced = outlined(picture, 1.03, *STANDING, MANTEL, BUST, *MANTEL_CANDLES) | outlined(picture, 1.03, CATALOG, depth=2)
    lamp = any_of([ring(*r) for r in RINGS] + [oval(*c) for c in CUPS + LOW_CUPS] + [stroke(a, 6) for a in ARMS] + [stroke(c, 5) for c in SPOKES] + [drop(*d) for d in DROPS + LIT_DROPS]
                  + [area([(x - 6.5, a), (x + 6.5, a), (x + 6.5, b), (x - 6.5, b)]) | flame(x, a) for x, a, b in CANDLES])
    lamp |= any_of(stroke(s, 11) for s in BEADS + STEMS) & pale(picture, 105) & ~clearly_green(picture)
    lamp |= any_of(stroke(c, 7) for c in CHAINS) & ~clearly_green(picture, 1.05)
    # Candlelight makes the paper around a flame as red as brass, and the pattern further off nearly so.
    glow = any_of(oval(x, a - 10, 17, 24) for x, a, _ in CANDLES) | (area(CANDLELIT) & ~not_paper(picture, 1.35))
    return (inside & ~traced & ~lamp & (~not_paper(picture, 1.12) | glow)) | (area(*LOW_PAPER, SPECK) & clearly_green(picture, 1.05))


def ruined_paper(inside):
    picture = pic("hall-fireplace-rundown")
    traced = outlined(picture, 1.14, *STANDING, RUINED_CATALOG, RUINED_MANTEL)
    lamp = any_of([ring(*r) for r in RINGS] + [oval(*c) for c in CUPS]) & ~area(*WRECK_GONE)
    lamp |= any_of([stroke(a, 6) for a in ARMS] + [drop(*d) for d in DROPS] + [stroke(s, 4) for s in STEMS[:3]] + [stroke(c, 5) for c in SPOKES + WRECK_CHAINS])
    lamp |= area(*STUBS) | (any_of(stroke(s, 5) for s in WRECK_BITS) & ~clearly_green(picture, 1.08))
    paper = (inside & ~traced & ~lamp & ~not_paper(picture, 1.10)) | (area(*LOW_PAPER) & clearly_green(picture, 1.05))
    # Threads and one bit of plaster are a little green themselves, so half the tint leaves them grey. Other plaster is brown and gets none.
    return np.where(webs(picture) | area(GREEN_PLASTER), .5, 1) * paper * (1 - filt(area(*PLASTER), GaussianBlur(1.5)))


# ---- The files ----

def placed(name, box):
    """A file's alpha channel, where the page puts it."""
    im = Image.new("L", (N, N), 0)
    x, y, w, h = corners(box)
    im.paste(Image.open(f"{OUT}{name}.webp").convert("RGBA").getchannel("A").resize((w, h), Image.LANCZOS), (x, y))
    return np.asarray(im, np.float32) / 255


def corners(box):
    return [round(v / 100 * N) for v in box]


def masks():
    """Every new mask, by file name, as big as the room."""
    inside = hall()
    done, ruin = (m.astype(np.float32) for m in (finished_paper(inside), ruined_paper(inside)))
    shared = np.minimum(done, ruin)
    alpha = {p: placed(f"dark-{p}", BOXES[p]) for p in PIECES}
    walls = placed("dark-walls", BOXES["walls"])  # finished wall, which reaches a little way into each piece's soft edge
    out = {"paper-walls": np.where(any_of(a > 0 for a in alpha.values()), shared, done)}
    for p, a in alpha.items():
        # Where another piece reaches in, only paper that holds whether or not that one is repaired.
        other = any_of(alpha[q] > .5 for q in PIECES if q != p)
        broken = np.where(other, shared, ruin)
        for name, new in ((f"paper-{p}", 1 - (1 - walls) * (1 - a)), (f"paper-{p}-ruined", walls)):
            new = np.clip(new * 1.5, 0, 1)  # two thirds of the way to the finished picture, it looks finished
            out[name] = (done * new + broken * (1 - new)) * (a > 0)
    out["leather-booth"] = (area(LEATHER) & ~area(*NOT_LEATHER)).astype(np.float32)
    return {n: filt(m, GaussianBlur(.8)) for n, m in out.items()}


def box_of(name):
    if name in BOXES:
        return BOXES[name]
    return BOXES["nook" if name == "leather-booth" else name.removeprefix("paper-").removesuffix("-ruined")]


def save(name, m):
    x, y, w, h = corners(box_of(name))
    al = (m[y:y + h, x:x + w] * 255).round().astype("uint8")
    Image.fromarray(np.dstack([np.zeros((h, w, 3), "uint8"), al]), "RGBA").save(f"{OUT}{name}.webp", quality=50, method=6)


# ---- The room as the page builds it ----

REPAIRS = {"doors": ["doors"], "desk": ["desk", "deskclean"], "nook": ["nook", "hearth", "nookclean", "hearthclean"], "catalog": ["catalog"], "chandelier": ["unlit", "chandelier"]}
ORDER = ["floor", "walls", "doors", "catalog", "bookcase", "hearth", "hearthclean", "nook", "nookclean", "desk", "deskclean", "unlit", "chandelier", "full"]
STAGES = [("doors", "desk", "nook", "catalog", "chandelier"), ("doors", "desk", "nook", "catalog"), ("desk", "nook", "catalog", "chandelier"),
          ("desk", "nook", "catalog"), ("doors", "desk", "chandelier"), ("doors", "catalog", "chandelier"), ("nook", "catalog", "chandelier")]
WALLPAPERS = {"burgundy": "#7d4a50", "blue": "#47597f", "plum": "#67506f"}
LEATHERS = {"forest": "#41684f", "navy": "#465a80", "aubergine": "#694c72"}
RUGS = {"emerald": "#40705a", "sapphire": "#465f91"}


def layers_of(stage):
    on = {"floor", "walls"} | {layer for repair in stage for layer in REPAIRS[repair]}
    on |= ({"bookcase"} if len(stage) >= 4 else set()) | ({"full"} if len(stage) == 5 else set())
    return [layer for layer in ORDER if layer in on]


def room(theme, stage):
    layers = layers_of(stage)
    if "full" in layers:
        return np.asarray(Image.open(f"{OUT}{theme}-full.webp").convert("RGB"), np.float32) / 255
    im = Image.open(f"{OUT}{theme}-rundown.webp").convert("RGB")
    for layer in layers:
        x, y, w, h = corners(BOXES[layer])
        p = Image.open(f"{OUT}{theme}-{layer}.webp").convert("RGBA").resize((w, h), Image.LANCZOS)
        im.paste(p, (x, y), p)
    return np.asarray(im, np.float32) / 255


def added(*names):
    """Masks as CSS adds them together in one layer."""
    left = np.ones((N, N), np.float32)
    for n in names:
        left *= 1 - placed(n, box_of(n))
    return 1 - left


def wall_mask(stage):
    layers = layers_of(stage)
    return added("paper-walls", *(f"paper-{p}" + ("" if p in layers else "-ruined") for p in PIECES))


def tinted(a, alpha, color):
    """CSS mix-blend-mode: color. The tint's hue and saturation with the picture's brightness."""
    on = alpha > 0
    picture, a = a, a[on]
    weights = np.array([.3, .59, .11], np.float32)
    t = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
    l = (a @ weights)[..., None]
    c = t + (l - t @ weights)
    low, high = c.min(-1, keepdims=True), c.max(-1, keepdims=True)
    c = np.where(low < 0, l + (c - l) * l / np.maximum(l - low, 1e-6), c)
    c = np.where(high > 1, l + (c - l) * (1 - l) / np.maximum(high - l, 1e-6), c)
    out = picture.copy()
    out[on] += (c.clip(0, 1) - a) * alpha[on][..., None]
    return out


# ---- Check and contact sheets ----

def limit(stage):
    """Green pixels allowed: glass and brass, and with the wreck its grey-green metal. The first mask leaves far more."""
    return 450 if "chandelier" in stage else 1000


def check(theme, stage, inside, old):
    a = room(theme, stage)
    m = placed("tint-walls", BOXES["tint-walls"]) if old else wall_mask(stage)
    out = tinted(a, m, WALLPAPERS["burgundy"])
    r, g, b = np.moveaxis(out, 2, 0)
    furniture = area(*STANDING)
    within = filt(furniture, MinFilter(9)) > .5  # further in than this, green is a book or a leaf
    green = inside & ~within & (g > r * 1.06) & (g > b * 1.06) & (g > .12)
    changed = np.abs(out - a).max(-1) > .02
    stray = changed & (~(filt(inside | area(*LOW_PAPER), MaxFilter(5)) > .5) | (filt(furniture, *[MinFilter(9)] * 3) > .5))
    return theme, stage, int(green.sum()), int(stray.sum())


CROPS = {"chandelier": (1080, 470, 1450, 880), "doors": (120, 620, 500, 1040), "bookcase and catalog": (1230, 600, 1830, 1220), "mantel": (470, 660, 830, 1040)}


def view(a, crop, size):
    x0, y0, x1, y1 = (round(v * K) for v in crop)
    return Image.fromarray((a[y0:y1, x0:x1] * 255).round().astype("uint8")).resize(size, Image.LANCZOS)


def contact_row(theme, stage):
    """One stage on the sheets, by wallpaper: the whole room, then the trouble spots enlarged."""
    a, m, rows = room(theme, stage), wall_mask(stage), {}
    for c, color in WALLPAPERS.items():
        out, row = tinted(a, m, color), Image.new("RGB", (5 * 800, 830), (20, 20, 20))
        row.paste(view(out, (90, 110, 1840, 1250), (800, 521)), (0, 0))
        ImageDraw.Draw(row).text((10, 540), f"{theme}, {c}: {' + '.join(stage)}", fill="white", font_size=26)
        for i, crop in enumerate(CROPS.values()):
            w, h = crop[2] - crop[0], crop[3] - crop[1]
            scale = min(790 / w, 820 / h)
            row.paste(view(out, crop, (round(w * scale), round(h * scale))), ((i + 1) * 800, 0))
        rows[c] = row
    return rows


def leather_sheet(theme):
    a, leather, rug = room(theme, STAGES[0]), added("leather-booth"), added("tint-rug")
    sheet = Image.new("RGB", (3 * 1000, 1410), (20, 20, 20))
    for i, (leather_name, rug_name) in enumerate(zip(LEATHERS, [*RUGS, None])):
        out = tinted(a, leather, LEATHERS[leather_name])
        if rug_name:
            out = tinted(out, rug, RUGS[rug_name])
        for y, crop, size, label in ((0, (690, 820, 1240, 1160), (1000, 618), f"{theme}, {leather_name} leather"), (710, (530, 1320, 1330, 1820), (1000, 625), f"{theme}, {rug_name or 'original'} rug")):
            sheet.paste(view(out, crop, size), (i * 1000, y))
            ImageDraw.Draw(sheet).text((i * 1000 + 10, y + 635), label, fill="white", font_size=32)
    sheet.save(f"{DIR}masks-{theme}-leather-rugs.jpg", quality=90)


if __name__ == "__main__":
    old, export = "--old" in sys.argv, not {"--old", "--check"} & set(sys.argv)
    if export:
        for name, mask in masks().items():
            save(name, mask)
        names = ["paper-walls", *(f"paper-{p}{s}" for p in PIECES for s in ("", "-ruined")), "leather-booth", "tint-rug"]
        for n in names:
            print(f"{n:26}{os.path.getsize(f'{OUT}{n}.webp'):8} bytes  {Image.open(f'{OUT}{n}.webp').size}  {box_of(n)}")
        print("together", sum(os.path.getsize(f"{OUT}{n}.webp") for n in names), "bytes")
    paper = hall()
    with ProcessPoolExecutor(6) as pool:
        checks = [pool.submit(check, t, s, paper, old) for t in ("dark", "light") for s in STAGES]
        if export:
            rows = {t: [pool.submit(contact_row, t, s) for s in STAGES] for t in ("dark", "light")}
            leathers = [pool.submit(leather_sheet, t) for t in rows]
            for t, jobs in rows.items():
                sheets = {c: Image.new("RGB", (5 * 800, len(STAGES) * 830)) for c in WALLPAPERS}
                for i, job in enumerate(jobs):
                    for c, row in job.result().items():
                        sheets[c].paste(row, (0, i * 830))
                for c, sheet in sheets.items():
                    sheet.save(f"{DIR}masks-{t}-{c}.jpg", quality=90)
            for job in leathers:
                job.result()
        results = [job.result() for job in checks]
    for t, s, green, stray in results:
        print(f"{'FAIL' if green > limit(s) or stray else 'ok':5}{t:6}{' + '.join(s):46} still green {green:6}   colored outside the paper {stray:6}")
    sys.exit(any(green > limit(s) or stray for _, s, green, stray in results))
