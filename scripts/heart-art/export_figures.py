"""Cut the reader and both cats out of booth-reader-reading.png and booth-cat-awake-2.png into the hall layers.

Both are edits of booth-closeup-dark.png, so whatever differs from it is the figure.
Run from the repository root (needs numpy and pillow):
  python scripts/heart-art/export_figures.py
"""
import json
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

DIR = ".superpowers/heart-of-the-library/source/"
OUT = ".superpowers/heart-of-the-library/hall/"
N, K = 2048, 2048 / 1932  # shapes were read off a 1932px view
CROP = (650, 640, 750)    # where the close-up sits in the 2048px hall
SIZE = 1400               # saved close-up width; sharp at the booth zoom

# Loose outlines; the exact edge comes from the comparison.
READER = [(780, 640), (835, 628), (885, 645), (915, 690), (922, 775), (940, 800), (945, 870), (1000, 885), (1025, 900), (1010, 980), (1040, 1040), (1058, 1070),
          (1040, 1100), (1055, 1205), (1040, 1222), (995, 1225), (990, 1262), (978, 1275), (978, 1338), (935, 1362), (875, 1362), (868, 1300), (840, 1280), (735, 1262), (728, 1160),
          (658, 1150), (655, 1110), (680, 960), (690, 880), (712, 850), (698, 820), (735, 775), (752, 710)]
CAT = [(1112, 1010), (1150, 1012), (1185, 982), (1210, 1000), (1260, 985), (1310, 1015), (1328, 1060), (1318, 1100), (1270, 1115), (1180, 1110), (1130, 1085)]
AWAKE = [(1122, 1000), (1128, 958), (1165, 975), (1202, 958), (1210, 990), (1260, 985), (1312, 1015), (1326, 1060), (1318, 1095), (1270, 1112), (1190, 1112), (1135, 1092), (1128, 1050)]
FACE = [(806, 772), (822, 735), (850, 712), (893, 715), (893, 775), (866, 800), (858, 822), (838, 815), (812, 790)]
# The boots are as brown as the wood behind them, so they are traced by hand down to the table and book edges.
BOOTS = [(849, 1252), (851, 1286), (859, 1291), (866, 1305), (876, 1324), (878, 1337), (878, 1348), (882, 1353), (881, 1360), (905, 1357), (935, 1351), (940, 1353), (947, 1346), (972, 1337), (962, 1317), (971, 1300), (974, 1279), (969, 1267), (982, 1264), (988, 1235), (996, 1237), (1022, 1223), (1046, 1204), (1027, 1185), (931, 1193)]
TOE = [(940, 1353), (947, 1346), (972, 1337), (977, 1345), (978, 1354), (942, 1354)]  # hidden by the books, which are gone while the booth is still broken
HANDS = [[(768, 975), (790, 955), (865, 970), (868, 1000), (820, 1024), (775, 1015)], [(948, 955), (990, 932), (1008, 950), (1000, 990), (965, 1002), (948, 988)]]
ATMOS = {
    "hearth": ([[(142, 1015), (150, 992), (172, 984), (200, 988), (250, 1038), (270, 1075), (272, 1160), (300, 1150), (405, 1195), (404, 1222), (391, 1234), (392, 1288), (398, 1300), (396, 1385), (412, 1400), (410, 1440), (418, 1480),
                 (405, 1493), (390, 1470), (385, 1442), (252, 1490), (244, 1560), (235, 1576), (218, 1572), (214, 1540), (204, 1496), (134, 1458), (128, 1490), (112, 1508), (104, 1500), (114, 1465), (113, 1430), (122, 1415), (118, 1258),
                 (105, 1240), (110, 1220), (205, 1180), (203, 1110), (185, 1070), (155, 1047), (143, 1040)],
                [(14, 1562), (22, 1535), (38, 1520), (38, 1502), (52, 1494), (132, 1496), (180, 1530), (187, 1556), (206, 1582), (200, 1602), (150, 1618), (130, 1636), (105, 1638), (15, 1584)]], []),
    "candle": ([[(710, 385), (722, 410), (724, 470), (729, 485), (722, 502), (739, 525), (735, 541), (710, 546), (686, 538), (687, 522), (703, 505), (694, 485), (697, 425), (703, 405)],
                [(760, 330), (775, 358), (777, 380), (778, 455), (783, 470), (768, 492), (785, 512), (775, 523), (745, 523), (734, 512), (752, 490), (737, 465), (743, 378), (748, 355)],
                [(813, 405), (826, 430), (832, 455), (834, 492), (850, 487), (862, 500), (852, 516), (843, 526), (820, 539), (790, 534), (777, 515), (795, 505), (794, 450), (803, 430)],
                [(1113, 403), (1125, 430), (1132, 450), (1133, 498), (1149, 512), (1145, 526), (1115, 534), (1085, 526), (1079, 512), (1096, 498), (1095, 450), (1103, 430)],
                [(1162, 334), (1176, 360), (1181, 378), (1180, 455), (1191, 466), (1176, 490), (1193, 498), (1185, 513), (1140, 509), (1138, 498), (1152, 488), (1141, 465), (1144, 378), (1152, 358)],
                [(1209, 405), (1221, 430), (1228, 455), (1231, 502), (1246, 504), (1256, 515), (1248, 531), (1235, 539), (1208, 546), (1178, 536), (1171, 522), (1190, 510), (1189, 455), (1200, 430)]], []),
    "tea": ([[(998, 1421), (1012, 1434), (1030, 1450), (1050, 1437), (1061, 1455), (1053, 1476), (1036, 1486), (1022, 1503), (990, 1509), (967, 1499), (954, 1475), (939, 1445), (948, 1437), (965, 1452), (975, 1440), (989, 1431)],
             [(871, 1490), (885, 1483), (918, 1491), (935, 1480), (965, 1484), (965, 1493), (927, 1505), (906, 1521), (898, 1513), (880, 1503)]], []),
    "music": ([[(1462, 1150), (1490, 1138), (1525, 1135), (1548, 1154), (1559, 1185), (1557, 1215), (1580, 1243), (1612, 1261), (1629, 1290), (1626, 1325), (1646, 1345), (1642, 1385), (1669, 1400), (1671, 1418), (1668, 1437), (1640, 1463),
                (1572, 1485), (1563, 1500), (1566, 1545), (1573, 1580), (1566, 1600), (1600, 1624), (1636, 1632), (1638, 1649), (1612, 1651), (1585, 1637), (1600, 1675), (1617, 1700), (1610, 1719), (1590, 1713), (1569, 1670), (1550, 1650),
                (1531, 1647), (1510, 1677), (1478, 1698), (1454, 1693), (1457, 1677), (1485, 1660), (1505, 1625), (1535, 1600), (1527, 1575), (1534, 1540), (1530, 1486), (1465, 1467), (1434, 1437), (1429, 1410), (1450, 1392), (1447, 1378),
                (1461, 1365), (1459, 1340), (1495, 1318), (1489, 1302), (1455, 1291), (1439, 1250), (1437, 1200)]], [[(1548, 1277), (1562, 1262), (1596, 1288), (1592, 1306), (1545, 1306), (1525, 1300)]]),
}
TONES = {"deep": "#4f3024", "umber": "#6f4530", "brown": "#8f5c3e", "tan": "#ad774f", "honey": "#c9946a", "fair": "#e6b996"}


def pic(name):
    return np.asarray(Image.open(f"{DIR}{name}.png").convert("RGB"), np.float32)


def shape(*polys):
    im = Image.new("L", (N, N), 0)
    for p in polys:
        ImageDraw.Draw(im).polygon([(x * K, y * K) for x, y in p], fill=255)
    return np.asarray(im) > 0


def filt(m, *filters):
    im = Image.fromarray((np.clip(m, 0, 1) * 255).astype("uint8"))
    for f in filters:
        im = im.filter(f)
    return np.asarray(im, np.float32) / 255


def solid(mask, seed):
    """The piece containing seed, with its holes filled."""
    im = Image.fromarray(mask.astype("uint8") * 255).copy()
    ImageDraw.floodfill(im, tuple(int(v * K) for v in seed), 128)
    piece = Image.fromarray((np.asarray(im) == 128).astype("uint8") * 255).copy()
    ImageDraw.floodfill(piece, (0, 0), 128)
    return np.asarray(piece) != 128


def save(name, rgb, alpha):
    im = Image.fromarray(np.dstack([rgb.clip(0, 255), alpha * 255]).round().astype("uint8"), "RGBA").resize((SIZE, SIZE), Image.LANCZOS)
    box = im.getchannel("A").point(lambda v: 255 if v > 2 else 0).getbbox()
    im.crop(box).save(f"{OUT}{name}.webp", quality=88, method=4)
    x0, y0, x1, y1 = [v / SIZE * CROP[2] for v in box]
    return [round(v / N * 100, 3) for v in (CROP[0] + x0, CROP[1] + y0, x1 - x0, y1 - y0)]


reading, awake, base = pic("booth-reader-reading"), pic("booth-cat-awake-2"), pic("booth-closeup-dark")
# The awake cat came with a gold tag that the sleeping one doesn't have: paint coat over it.
yy, xx = np.mgrid[:N, :N]
tag = filt(np.hypot(xx - 1232, yy - 1112) < 9, ImageFilter.GaussianBlur(1))[..., None]
awake = awake * (1 - tag) + np.median(awake[1126:1136, 1226:1240], (0, 1)) * tag
places, masks = {}, {}
for name, fig, poly, seed in (("reader", reading, READER, (850, 1100)), ("cat", reading, CAT, (1260, 1050)), ("cat-awake", awake, AWAKE, (1260, 1050))):
    diff = np.abs(np.dstack([filt(fig[..., c] / 255, ImageFilter.GaussianBlur(2)) - filt(base[..., c] / 255, ImageFilter.GaussianBlur(2)) for c in range(3)])).max(2)
    raw = (diff > .11) & shape(poly)
    m = filt(raw, ImageFilter.MaxFilter(9), ImageFilter.MinFilter(9)) > .5
    m = solid(m, seed)
    # Trim what still shows of the booth: red leather around the reader, brown blanket under the cat.
    R, G, B = [filt(fig[..., c] / 255, ImageFilter.GaussianBlur(1.5)) for c in range(3)]
    booth = ((R > 1.6 * G) & (B > .62 * G)) if name == "reader" else (R > 1.12 * B) & (np.arange(N)[:, None] > 1062 * K)  # below the ears, which are pink
    rim = m & (filt(m, *[ImageFilter.MinFilter(15)] * 3) < .5) & ~shape(*HANDS, FACE)
    m = solid(m & ~(rim & booth), seed)
    m = filt(m, ImageFilter.MinFilter(11), ImageFilter.MaxFilter(11), ImageFilter.GaussianBlur(3)) > .5
    if name == "reader":
        m = m | shape(BOOTS)
    masks[name] = m
    places[name] = save(name, fig, filt(m, ImageFilter.GaussianBlur(1.2)))
    # Shadow on whatever is behind: only darkness, so it works on any leather color and theme.
    dark = np.clip(1 - (filt(fig.mean(2) / 255, ImageFilter.GaussianBlur(7)) + .02) / (filt(base.mean(2) / 255, ImageFilter.GaussianBlur(7)) + .02), 0, .5)
    near = filt(m, ImageFilter.MaxFilter(31), ImageFilter.GaussianBlur(12))
    places[name + "-shadow"] = save(name + "-shadow", np.zeros_like(fig), np.where(m, .3, dark) * near)

toe = Image.new("RGB", (N, N), "#5a3827")
ImageDraw.Draw(toe).line([(x * K, y * K) for x, y in TOE[2:5]], fill="#1b1210", width=7)
places["reader-toe"] = save("reader-toe", np.asarray(toe, np.float32), filt(shape(TOE), ImageFilter.GaussianBlur(1)))
# The four atmospheres are traced by hand; the comparison only settles the last few pixels of each edge.
fig = pic("booth-atmospheres")
diff = np.abs(np.dstack([filt(fig[..., c] / 255, ImageFilter.GaussianBlur(2)) - filt(base[..., c] / 255, ImageFilter.GaussianBlur(2)) for c in range(3)])).max(2)
for name, (polys, holes) in ATMOS.items():
    whole = shape(*polys) & ~(shape(*holes) if holes else np.zeros((N, N), bool))
    core, loose = filt(whole, ImageFilter.MinFilter(13)) > .5, filt(whole, ImageFilter.MaxFilter(9)) > .5
    m = filt(core | (loose & (diff > .1)), ImageFilter.MaxFilter(5), ImageFilter.MinFilter(5), ImageFilter.GaussianBlur(3)) > .5
    places[name] = save(name, fig, filt(m, ImageFilter.GaussianBlur(1.2)))
    dark = np.clip(1 - (filt(fig.mean(2) / 255, ImageFilter.GaussianBlur(7)) + .02) / (filt(base.mean(2) / 255, ImageFilter.GaussianBlur(7)) + .02), 0, .5)
    near = filt(m, ImageFilter.MaxFilter(41), ImageFilter.GaussianBlur(14))
    places[name + "-shadow"] = save(name + "-shadow", np.zeros_like(fig), np.where(m, .3, dark) * near)

fig = reading
r, g, b = fig[..., 0], fig[..., 1], fig[..., 2]
lum = fig @ np.array([.3, .59, .11], np.float32)
warm = np.clip((r / (b + 1) - 1.3) / .15, 0, 1)
face, hands = shape(FACE), shape(*HANDS)
skin = warm * (face * np.clip((lum - 45) / 25, 0, 1) + hands * np.clip((lum - 95) / 25, 0, 1)) * masks["reader"]
skin = filt(skin, ImageFilter.MedianFilter(5), ImageFilter.GaussianBlur(1))
ref = np.percentile(lum[hands & (skin > .8)], 80)
print("skin pixels: face", int((skin * face).sum()), "hands", int((skin * hands).sum()), "light level", round(float(ref)))
for tone, color in TONES.items():
    c = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
    shade = np.clip(lum / ref, 0, 1.12) ** .85
    # Shadows lose blue and green first, so they stay warm instead of going gray.
    places["skin"] = save("skin-" + tone, c * shade[..., None] ** np.array([.9, 1.08, 1.2], np.float32), skin)
print(json.dumps(places))

# Check sheet: every atmosphere over a plain color and in both rooms.
sheet = Image.new("RGB", (2100, 700))
for i, back in enumerate((Image.new("RGB", (N, N), "#4fae7a"), Image.open(DIR + "academia-dark-grand.png").convert("RGB"), Image.open(DIR + "grand-light.png").convert("RGB"))):
    im = back.resize((4096, 4096), Image.LANCZOS)
    for n in [k + e for k in ATMOS for e in ("-shadow", "")]:
        p = Image.open(f"{OUT}{n}.webp"); x, y, w, h = [round(v / 100 * 4096) for v in places[n]]
        p = p.resize((w, h), Image.LANCZOS); im.paste(p, (x, y), p)
    sheet.paste(im.crop((1300, 1280, 2800, 2780)).resize((700, 700), Image.LANCZOS), (i * 700, 0))
sheet.save(DIR + "test-atmospheres.png")
