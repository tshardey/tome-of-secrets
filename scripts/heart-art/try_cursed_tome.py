"""The Cursed Tome's choices, reader and fixed things on their places, to judge them. No AI here; the final cut is the export's.

  python <checkout>/scripts/heart-art/try_cursed_tome.py            # the checks, and tries/*.png

Run from the main checkout's root, after ruin_cursed_tome.py. Needs numpy, pillow and opencv-python-headless.
"""
import os
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from finish_cursed_tome import DIR, mask
from ruin_cursed_tome import CANDLES, CHAIR, GLASS, STATUE, V, lay_back

OUT = DIR + "tries/"
# The weeping angel, traced loosely in angel-2 as seen at 1932 px; angel_cut finds the ink outline inside.
ANGEL = [(236, 830), (240, 560), (262, 440), (300, 360), (360, 280), (430, 240), (500, 230), (548, 250), (566, 290), (564, 350), (590, 352), (590, 290), (608, 258), (660, 238), (720, 244), (800, 290), (860, 370), (905, 480), (930, 590), (940, 830), (926, 900), (908, 1090), (888, 1280), (868, 1412), (856, 1422),
         (836, 1450), (815, 1482), (730, 1506), (640, 1530), (575, 1520), (577, 1476), (540, 1466), (500, 1470), (468, 1460), (466, 1395), (440, 1385), (410, 1360), (375, 1396), (350, 1440), (316, 1470), (298, 1462), (290, 1290), (270, 1080), (258, 960), (249, 850)]
# The figure in front of the left wing, and the gap between the hands, where nose and mouth showed.
FRONT = [(566, 356), (520, 372), (492, 405), (480, 450), (476, 540), (456, 610), (455, 640), (436, 670), (425, 730), (412, 780), (415, 850), (436, 925), (475, 942), (482, 960), (460, 1100), (450, 1240), (436, 1300), (440, 1600), (1000, 1600), (1000, 200), (595, 200), (590, 356)]
HANDS_GAP = [(555, 503), (564, 499), (579, 502), (576, 512), (572, 523), (576, 562), (577, 621), (564, 621), (560, 562), (562, 525), (559, 511)]
# The left wing's outer edge as (y, x) after growing, around the warden's ring, and its tip's inner edge, over the foot of the staff.
WING_OUT = [(168, 420), (180, 378), (190, 346), (205, 316), (225, 283), (250, 264), (280, 256), (340, 254), (420, 250), (830, 247)]
TIP_IN = [(1395, 374), (1440, 370), (1460, 362), (1470, 340)]
NOTCH = [(530, 262), (548, 256), (562, 270), (578, 274), (592, 278), (625, 300), (625, 420), (470, 640), (462, 640), (470, 430), (500, 330)]  # dark stone between the wings, behind the head
PILASTER = [(225, 846), (253, 846), (257, 940), (262, 1006), (225, 1006)]  # its ink runs into the wing's
# What the angel must hide, in room px: the warden's ring, staff, fist, crown and robe.
WARDEN = [[(1384, 857), (1398, 862), (1404, 877), (1398, 891), (1384, 897), (1370, 891), (1364, 877), (1370, 862)], [(1378, 895), (1390, 895), (1390, 1208), (1378, 1208)], [(1375, 1020), (1396, 1020), (1396, 1046), (1378, 1046)],
          [(1427, 910), (1438, 905), (1452, 896), (1466, 906), (1485, 905), (1502, 917), (1490, 950), (1442, 950)], [(1440, 955), (1468, 955), (1475, 985), (1510, 1010), (1515, 1075), (1500, 1110), (1512, 1170), (1526, 1197), (1505, 1213), (1474, 1222), (1450, 1216), (1420, 1180), (1424, 1030), (1435, 985)]]
WING_TOP, WING_FIRM = (238, 170), 640  # the crest rises from the first to the second; below the last row nothing rises
WALL_SHADOW = [(700, 230), (1012, 330), (1012, 1420), (870, 1400)]
# Fixed things: picture, what part of it, height in room px, and where its foot stands. The plan's brazier place lies on the frame; the floor ends at y 1820 here.
THINGS = {
    "brazier": ("brazier-1", None, 212, (1335, 1768)),
    "gramophone": ("gramophone-1", None, 214, (1738, 788)),
    "candle": ("candle-cup-1", (0, 0, 1010, 2048), 66, (812, 1477)),
    "cup": ("candle-cup-1", (1010, 0, 2048, 2048), 50, (866, 1484)),
}
ON_FLOOR = {"candle": (1182, 1560), "cup": (1243, 1570)}  # before the furniture is repaired
# Free space of the room's spots: left, top, width, height.
SPOTS = {"floor-1": (1160, 1307, 208, 211), "floor-2": (599, 1217, 170, 237), "floor-3": (1394, 1326, 223, 253), "floor-4": (710, 1586, 223, 229), "wall-1": (266, 568, 201, 297)}
WINDOW = [(1402, 560), (1430, 500), (1462, 462), (1495, 500), (1520, 560), (1522, 852), (1402, 788)]


def keyed(name, part):
    """A thing on magenta as RGBA, cropped to what is seen."""
    im = Image.open(f"{DIR}{name}.png").convert("RGB")
    a = np.asarray(im.crop(part) if part else im, float)
    ground = np.median(a[:30].reshape(-1, 3), 0)
    k = (np.minimum(a[..., 0], a[..., 2]) - a[..., 1]) / (min(ground[0], ground[2]) - ground[1])
    alpha = 1 - np.clip((k - .12) / .58, 0, 1)
    near = cv2.dilate((k > .5).astype("uint8"), np.ones((13, 13))) > 0
    alpha[~near] = 1
    n, lab, stats, _ = cv2.connectedComponentsWithStats((alpha > .3).astype("uint8"))
    for i in range(1, n):
        if stats[i, 4] < 400:
            alpha[lab == i] = 0
    f = (a - (1 - alpha[..., None]) * ground) / np.maximum(alpha[..., None], .05)
    pink = (near | (f.min(2) > 130)) & (np.minimum(f[..., 0], f[..., 2]) > f[..., 1] + 6)  # also inside pale steam
    for c in (0, 2):
        f[..., c] = np.where(pink, np.minimum(f[..., c], f[..., 1] + 6), f[..., c])
    out = Image.fromarray(np.dstack([f.clip(0, 255), alpha * 255]).round().astype("uint8"))
    return out.crop(out.getchannel("A").point(lambda v: 255 * (v > 40)).getbbox())


def stand(room, thing, spot=None, dim=1.0):
    """A thing with its soft shadow on the room; spot is the middle of its foot, or the lowest point of the shelf."""
    name, part, high, foot = THINGS[thing]
    x, y = spot or foot
    fig = keyed(name, part)
    fig = fig.resize((max(1, round(fig.width * high / fig.height)), high), Image.LANCZOS)
    shadow = Image.new("L", room.size)
    d = ImageDraw.Draw(shadow)
    w = fig.width
    if thing == "gramophone":  # on the wall, to the lower right
        shadow.paste(fig.getchannel("A").point(lambda v: v * .42), (x - w // 2 + 9, y - high + 12))
    else:
        d.ellipse((x - w * .42, y - w * .17, x + w * .5, y + w * .2), fill=110)
    shadow = shadow.filter(ImageFilter.GaussianBlur(5 if high > 100 else 2.5))
    out = Image.composite(Image.new("RGB", room.size, (12, 11, 16)), room, shadow).convert("RGBA")
    if thing == "brazier":  # warm light on the floor around it
        yy, xx = np.mgrid[:2048, :2048]
        floor = np.clip((1995 - np.abs(xx - 1024) * .572 - yy) / 6, 0, 1)[..., None]  # not on the room's frame
        glow = floor * np.exp(-(((xx - x) / 150.) ** 2 + ((yy - y + 20) / 95.) ** 2))[..., None] * np.array([52, 26, 6.])
        out = Image.fromarray((np.asarray(out.convert("RGB"), float) + glow).clip(0, 255).astype("uint8")).convert("RGBA")
    rise = {"brazier": 12, "candle": 8, "cup": 7}.get(thing, 0)  # the foot's near edge lies below its middle
    out.alpha_composite(fig, (round(x - w / 2), round(y - high + rise)))
    return out.convert("RGB")


def along_ink(gray, loose, reach=(-12, 26), half=3.5):
    """A loosely traced closed outline (px) pulled onto the ink line near it, then moved out by half the line's width."""
    p = np.asarray(loose, np.float32)
    step = np.linalg.norm(np.roll(p, -1, 0) - p, axis=1)
    at = np.arange(0, step.sum(), 2)
    walk = np.concatenate([[0], np.cumsum(step)])
    line = np.stack([np.interp(at, walk, np.append(p[:, i], p[0, i])) for i in (0, 1)], 1)
    way = cv2.GaussianBlur(np.roll(line, -4, 0) - np.roll(line, 4, 0), (1, 0), sigmaX=.1, sigmaY=4, borderType=cv2.BORDER_REPLICATE)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    turn = np.sign(np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]))
    inward = np.stack([-way[:, 1], way[:, 0]], 1) * turn
    off = np.arange(*reach, dtype=np.float32)
    pts = line[:, None] + inward[:, None] * off[None, :, None]
    cost = cv2.remap(cv2.GaussianBlur(gray, (0, 0), 2), pts[..., 0].astype(np.float32), pts[..., 1].astype(np.float32), cv2.INTER_LINEAR) + np.abs(off) * .8
    total, back = cost.copy(), np.zeros(cost.shape, int)
    for i in range(1, len(cost)):  # the darkest path that shifts by one px at most from step to step
        near = np.stack([np.roll(total[i - 1], s) + (abs(s) * 2) for s in (-1, 0, 1)])
        near[0, -1] = near[2, 0] = 1e9
        back[i], total[i] = near.argmin(0), cost[i] + near.min(0)
    j = int(total[-1].argmin())
    path = np.zeros(len(cost), int)
    for i in range(len(cost) - 1, -1, -1):
        path[i] = j
        j -= back[i, j] - 1
    found = off[path] - half
    return line + inward * cv2.GaussianBlur(found[:, None], (1, 0), sigmaX=.1, sigmaY=1.5, borderType=cv2.BORDER_REPLICATE)


def angel_cut():
    """angel-2 without its wall, as RGBA at 2048 px for the close-up, cut along the outside of its ink line."""
    im = Image.open(DIR + "angel-2.png").convert("RGB")
    big = lambda pts: [(x * V, y * V) for x, y in pts]
    edge = along_ink(np.asarray(im.convert("L"), np.float32), big(ANGEL))
    ImageDraw.Draw(im).polygon(big(HANDS_GAP), fill=(25, 24, 24))
    cut = np.asarray(mask(im.size, [tuple(p) for p in edge.tolist()], soft=1.2), np.float32) / 255
    cut *= 1 - np.asarray(mask(im.size, big(PILASTER), soft=1.2), np.float32) / 255
    return np.dstack([np.asarray(im, np.float32), cut])


def grown_wing(fig):
    """The left wing alone, its crest raised and widened so that it covers the warden's ring."""
    front = np.asarray(mask((2048, 2048), [(x * V, y * V) for x, y in FRONT], soft=0)) > 128
    alpha = np.where(front, 0, fig[..., 3])
    top, new, firm = (v * V for v in (*WING_TOP, WING_FIRM))
    y, x = np.mgrid[:2048, :2048].astype(np.float32)
    s = (firm - y) / (firm - new)  # 0 at the firm row, 1 at the crest; eased, so that no feather bends
    y = np.where(y < firm, y + (top - new) * s * s * (3 - 2 * s).clip(0, 3), y).astype(np.float32)
    wing = cv2.remap(np.dstack([fig[..., :3], alpha]).astype(np.float32), x, y, cv2.INTER_LINEAR)
    for row in range(2048):
        inside = np.flatnonzero(wing[row, :, 3] > .5)
        if len(inside) < 12:
            wing[row, :, 3] = 0
            continue
        a, b = inside[0], inside[-1]
        left = min(a, np.interp(row, *np.array(WING_OUT).T * V)) if row < 830 * V else a
        right = max(b, np.interp(row, *np.array(TIP_IN).T * V)) if row > TIP_IN[0][0] * V else b
        x[row] = a + (x[row] - left) * (b - a) / max(right - left, 1)
    return cv2.remap(wing, x, np.mgrid[:2048, :2048][0].astype(np.float32), cv2.INTER_LINEAR)


def angel_layers(room):
    """The angel as premultiplied RGBA and the shadow it adds to the wall, both in the close-up's room px."""
    fig, close = angel_cut(), np.asarray(room.crop(STATUE).resize((2048, 2048), Image.LANCZOS).convert("L"), np.float32)
    wing = grown_wing(fig)
    front = fig[..., 3] * np.asarray(mask((2048, 2048), [(x * V, y * V) for x, y in FRONT], soft=1), np.float32) / 255
    low_wing = fig[..., 3] * (1 - front)
    low_wing[:round(WING_FIRM * V)] = 0
    rgb, alpha = np.zeros((2048, 2048, 3), np.float32), np.zeros((2048, 2048), np.float32)
    notch = np.asarray(mask((2048, 2048), [(x * V, y * V) for x, y in NOTCH], soft=1.2), np.float32) / 255
    dark = np.full_like(rgb, (52, 50, 47))
    for color, m in ((dark, notch), (wing[..., :3], wing[..., 3]), (fig[..., :3], low_wing * (wing[..., 3] < .5)), (fig[..., :3], front)):  # from back to front
        rgb, alpha = rgb * (1 - m[..., None]) + color * m[..., None], alpha * (1 - m) + m
    drawn = np.asarray(Image.open(DIR + "angel-2.png").convert("L"), np.float32)
    ratio = cv2.GaussianBlur(drawn, (0, 0), 5) / cv2.GaussianBlur(close, (0, 0), 5)
    wall = np.asarray(mask((2048, 2048), [(x * V, y * V) for x, y in WALL_SHADOW], soft=4), np.float32) / 255
    w = STATUE[2] - STATUE[0]
    shadow = cv2.GaussianBlur(np.clip(1.0 - ratio - .03, 0, .3), (0, 0), 3) * wall
    small = lambda v: cv2.resize(v, (w, w), interpolation=cv2.INTER_AREA)
    return small(np.dstack([rgb, alpha])), small(shadow)


def angel(room):
    """The weeping angel laid over the warden, with its own shadow on the wall. The candles in front are the warden's."""
    fig, shadow = angel_layers(room)
    out = np.asarray(room, np.float32).copy()
    part = out[STATUE[1]:STATUE[3], STATUE[0]:STATUE[2]]
    candles = part.copy()
    part *= 1 - shadow[..., None]
    part[:] = part * (1 - fig[..., 3:]) + fig[..., :3]
    m = np.asarray(mask(room.size, *CANDLES, soft=.7), np.float32)[STATUE[1]:STATUE[3], STATUE[0]:STATUE[2], None] / 255
    part[:] = part * (1 - m) + candles * m
    return Image.fromarray(out.round().clip(0, 255).astype("uint8"))


def glass(room):
    return lay_back(room, Image.open(DIR + "glass-1.png").convert("RGB"), GLASS, WINDOW, soft=2)


def reader(room):
    seat = [(1000, 1290), (1050, 1290), (1118, 1420), (1130, 1500), (1120, 1560), (1106, 1650), (1050, 1662), (1020, 1640), (960, 1580), (925, 1530), (938, 1420), (950, 1350), (975, 1300)]
    return lay_back(room, Image.open(DIR + "reader-1.png").convert("RGB"), CHAIR, seat, soft=4)


# Which repair owns what, roughly and seen at 1932 px: only to see the steps. The export cuts them properly.
VAULT = [[(738, 1050), (775, 1000), (768, 575), (830, 400), (966, 283), (1105, 400), (1164, 575), (1155, 1000), (1196, 1045), (1162, 1112), (770, 1112)], [(655, 585), (722, 585), (722, 695), (655, 695)], [(1208, 585), (1264, 585), (1264, 695), (1208, 695)]]
REPAIR = [[(462, 800), (480, 750), (650, 675), (715, 725), (748, 780), (744, 1000), (735, 1150), (700, 1145), (530, 1232), (470, 1215)],
          [(1470, 725), (1500, 700), (1600, 720), (1760, 830), (1785, 880), (1785, 1360), (1720, 1415), (1640, 1340), (1560, 1340), (1475, 1280)],
          [(1285, 800), (1440, 800), (1460, 1130), (1465, 1200), (1350, 1265), (1205, 1270), (1205, 1220), (1060, 1200), (1060, 1160), (1225, 1100), (1290, 1085)], [(1320, 425), (1440, 425), (1440, 812), (1320, 745)],
          [(685, 1480), (690, 1360), (780, 1335), (870, 1335), (880, 1235), (960, 1225), (1055, 1240), (1062, 1330), (1180, 1370), (1240, 1440), (1240, 1540), (1160, 1610), (970, 1645), (790, 1610), (700, 1540)]]


def step(room, ruin, *owned):
    """The ruin with these parts from the finished room."""
    out = ruin.copy()
    out.paste(room, (0, 0), mask(room.size, *[[(x * V, y * V) for x, y in p] for p in owned], soft=3))
    return out


def furnished(room, floor=False):
    """The four fixed things on their places."""
    for thing in ("gramophone", "candle", "cup", "brazier"):
        room = stand(room, thing, ON_FLOOR.get(thing) if floor else None)
    return room


def moved(name, box, parts, here):
    """How far a close-up moved from the picture it was drawn over, on things it had to keep."""
    g = lambda im: cv2.GaussianBlur(np.asarray(im.convert("L"), np.float32), (0, 0), 1)
    w = box[2] - box[0]
    full = np.zeros((2048, 2048), np.float32)
    full[box[1]:box[3], box[0]:box[2]] = g(Image.open(f"{DIR}{name}.png").resize((w, w), Image.LANCZOS))
    return shifts(full, g(here), parts, name)


def shifts(full, here, parts, name):
    worst = 0
    for part, (x0, y0, x1, y1) in parts.items():
        r = cv2.matchTemplate(full[y0 - 6:y1 + 6, x0 - 6:x1 + 6], here[y0:y1, x0:x1], cv2.TM_CCOEFF_NORMED)
        _, best, _, (x, y) = cv2.minMaxLoc(r)
        worst = max(worst, abs(x - 6), abs(y - 6))
        print(f"{name:14} {part:14} moved {x - 6:+d} {y - 6:+d} px, match {best:.3f}")
    return worst


if __name__ == "__main__":
    if sys.argv[1:]:
        sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True)
    room, ruin = (Image.open(DIR + n).convert("RGB") for n in ("restored.png", "ruined.png"))
    g = lambda im: cv2.GaussianBlur(np.asarray(im.convert("L"), np.float32), (0, 0), 1)
    worst = shifts(g(ruin), g(room), {"door": (240, 920, 450, 1410), "left pillar": (680, 260, 735, 640), "right pillar": (1310, 260, 1370, 640), "arch": (830, 320, 1220, 620),
                                      "case": (930, 620, 1120, 760), "window frame": (1400, 460, 1530, 860), "cabinet side": (500, 850, 560, 1290), "bookcase": (1560, 780, 1890, 960),
                                      "plinth": (1320, 1240, 1545, 1335), "chair feet": (935, 1540, 1110, 1630), "skull on stack": (565, 1580, 635, 1650)}, "ruined")
    worst = max(worst, moved("angel-2", STATUE, {"plinth": (1320, 1240, 1545, 1330), "bookcase": (1580, 880, 1810, 1330), "pillar foot": (1300, 1100, 1360, 1180)}, room),
                moved("glass-1", GLASS, {"window frame": (1396, 560, 1424, 790), "sconce": (1290, 640, 1345, 730), "skull": (1600, 770, 1680, 830)}, room),
                moved("reader-1", CHAIR, {"table": (775, 1440, 900, 1610), "rug": (1140, 1430, 1300, 1720), "chair's foot": (935, 1585, 968, 1630)}, room))
    angel(room).save(OUT + "angel.png")
    glass(room).save(OUT + "glass.png")
    reader(furnished(room)).save(OUT + "furnished.png")
    furnished(ruin, floor=True).save(OUT + "furnished-ruined.png")
    step(room, ruin, *REPAIR).save(OUT + "step-repair.png")
    step(room, ruin, *VAULT).save(OUT + "step-vault.png")
    step(ruin, room, *VAULT, *REPAIR).save(OUT + "step-shell.png")
    print("largest shift", worst, "px")
    here = np.asarray(mask(room.size, *WARDEN, soft=0))[STATUE[1]:STATUE[3], STATUE[0]:STATUE[2]] > 128
    here &= np.asarray(mask(room.size, *CANDLES, soft=0))[STATUE[1]:STATUE[3], STATUE[0]:STATUE[2]] < 128
    bare = 100 * (angel_layers(room)[0][..., 3][here] < .95).mean()
    print(f"angel: {bare:.2f} percent of the warden stays uncovered")
    a, b = (np.asarray(Image.open(DIR + n).convert("L"), float) for n in ("ruined.png", "cluttered.png"))
    for spot, (x, y, w, h) in SPOTS.items():  # what clutter lies where a player's piece stands
        part = np.abs(b - a)[y:y + h, x:x + w]
        print(f"{spot}: {100 * (part > 14).mean():.1f} percent of its space has clutter")
    sys.exit(int(worst > 1 or bare > .5))
