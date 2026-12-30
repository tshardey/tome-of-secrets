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
from ruin_cursed_tome import CHAIR, GLASS, KEEPER, V, lay_back

OUT = DIR + "tries/"
# The raven keeper, traced in keeper-1's own px (2048 for 540 room px). Plinth and candles are the warden's, so the foot is cut loosely there.
STAFF = [(268, 297), (280, 245), (315, 206), (358, 195), (400, 206), (436, 245), (449, 297), (436, 350), (405, 392), (384, 405), (382, 430), (380, 462), (373, 470), (374, 1545), (330, 1545), (330, 860), (310, 840), (306, 785), (318, 766), (331, 762), (331, 470), (322, 455), (330, 430), (320, 405), (300, 385), (278, 350)]
BODY = [(535, 508), (720, 520), (722, 560), (735, 600), (752, 640), (746, 664), (775, 688), (800, 700), (900, 900), (930, 935), (930, 985), (915, 1010), (882, 1013), (850, 1000), (842, 1000), (836, 1060), (825, 1110), (815, 1170), (822, 1272), (848, 1400), (902, 1498), (870, 1545), (830, 1580),
        (760, 1615), (640, 1615), (620, 1700), (500, 1700), (395, 1640), (395, 1560), (425, 1480), (430, 1400), (462, 1395), (475, 1230), (494, 1048), (440, 1108), (405, 1122), (386, 1090), (374, 1000), (372, 860), (372, 764), (392, 775), (405, 808), (445, 815), (470, 780), (488, 745), (482, 712), (500, 685), (505, 655), (528, 615), (533, 560)]
RAVEN = [(722, 558), (760, 515), (795, 499), (806, 478), (850, 460), (888, 472), (918, 498), (942, 550), (957, 590), (987, 620), (1008, 680), (1023, 750), (1037, 830), (1044, 885), (1043, 930), (1059, 1010), (1030, 985), (1034, 1060), (1022, 1114), (1000, 1102), (985, 1092), (960, 1062), (945, 1010), (936, 912), (900, 940), (775, 930),
         (775, 895), (850, 862), (846, 830), (800, 760), (776, 700), (778, 640), (799, 600), (797, 562)]
CROWN = [(535, 520), (532, 450), (521, 390), (529, 338), (546, 332), (560, 310), (579, 310), (590, 328), (597, 296), (615, 303), (638, 283), (656, 330), (662, 365), (690, 312), (706, 335), (713, 350), (727, 348), (744, 343), (757, 365), (766, 376), (778, 380), (772, 420), (752, 465), (736, 505), (722, 535)]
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


def keeper(room, back=None):
    """The raven keeper cut tight and laid over the warden. The crown widens upwards, so that it hides the warden's branches."""
    close = np.asarray(Image.open(DIR + "keeper-1.png").convert("RGB"), np.float32)
    one = lambda *p: np.asarray(mask((2048, 2048), *p, soft=1.5), np.float32) / 255
    yy, xx = np.mgrid[:2048, :2048].astype(np.float32)
    wide = 1 + .36 * np.clip((510 - yy) / 110, 0, 1)
    crown = cv2.remap(np.dstack([close, one(CROWN)]), 630 + (xx - 630) / wide, yy, cv2.INTER_LINEAR)
    front = one(STAFF, BODY, RAVEN)
    alpha = front + crown[..., 3] * (1 - front)
    rgb = close * front[..., None] + crown[..., :3] * (crown[..., 3] * (1 - front))[..., None]
    w = KEEPER[2] - KEEPER[0]
    small = cv2.resize(np.dstack([rgb, alpha * 255]), (w, w), interpolation=cv2.INTER_AREA)
    out = np.asarray(room, float).copy()
    part = out[KEEPER[1]:KEEPER[3], KEEPER[0]:KEEPER[2]]
    part[:] = part * (1 - small[..., 3:] / 255) + small[..., :3]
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
    worst = max(worst, moved("keeper-1", KEEPER, {"plinth": (1320, 1240, 1545, 1330), "bookcase": (1580, 880, 1810, 1330), "pillar foot": (1300, 1100, 1360, 1180)}, room),
                moved("glass-1", GLASS, {"window frame": (1396, 560, 1424, 790), "sconce": (1290, 640, 1345, 730), "skull": (1600, 770, 1680, 830)}, room),
                moved("reader-1", CHAIR, {"table": (775, 1440, 900, 1610), "rug": (1140, 1430, 1300, 1720), "chair's foot": (935, 1585, 968, 1630)}, room))
    keeper(room).save(OUT + "keeper.png")
    glass(room).save(OUT + "glass.png")
    reader(furnished(room)).save(OUT + "furnished.png")
    furnished(ruin, floor=True).save(OUT + "furnished-ruined.png")
    step(room, ruin, *REPAIR).save(OUT + "step-repair.png")
    step(room, ruin, *VAULT).save(OUT + "step-vault.png")
    step(ruin, room, *VAULT, *REPAIR).save(OUT + "step-shell.png")
    print("largest shift", worst, "px")
    a, b = (np.asarray(Image.open(DIR + n).convert("L"), float) for n in ("ruined.png", "cluttered.png"))
    for spot, (x, y, w, h) in SPOTS.items():  # what clutter lies where a player's piece stands
        part = np.abs(b - a)[y:y + h, x:x + w]
        print(f"{spot}: {100 * (part > 14).mean():.1f} percent of its space has clutter")
    sys.exit(int(worst > 1))
