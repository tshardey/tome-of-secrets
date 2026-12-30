"""The Cursed Tome's finished room: the picked concept with two close-ups drawn again (round 22). No AI here.

  python <checkout>/scripts/heart-art/finish_cursed_tome.py plans     # plan-right.png and plan-left.png, to draw over
  python <checkout>/scripts/heart-art/finish_cursed_tome.py join      # restored.png, from concept.png, right-1.png and left-1.png
  python <checkout>/scripts/heart-art/finish_cursed_tome.py measure   # restored.png's hexagon against the Heart's, or another picture's

Run from the main checkout's root. Needs numpy, pillow and opencv-python-headless.
All pictures lie in source/cursed-tome/; concept.png there is the concept without the bird stand.
"""
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SOURCE = ".superpowers/heart-of-the-library/source/"
DIR = SOURCE + "cursed-tome/"
RIGHT = (1250, 700, 1950, 1400)  # the two close-ups, in room px
LEFT = (425, 1090, 1185, 1850)
# The statue with its staff, without plinth and candles. Traced in RIGHT, seen at 1400 px (2 px are 1 room px).
FIGURE = [(198, 222), (215, 228), (248, 270), (245, 300), (214, 322), (216, 380), (214, 560), (226, 580), (280, 570), (285, 515), (318, 450), (318, 400), (290, 325), (345, 275), (410, 300), (462, 330), (425, 410),
          (440, 480), (480, 540), (490, 640), (462, 770), (500, 930), (527, 985), (500, 1012), (440, 1046), (404, 1040), (400, 1020), (372, 975), (340, 1000), (338, 975), (318, 935), (300, 985), (300, 1018),
          (246, 1000), (262, 950), (282, 760), (240, 752), (218, 740), (216, 1004), (196, 1004), (194, 600), (182, 590), (182, 560), (196, 552), (192, 322), (160, 300), (160, 265)]
PLINTH_CANDLES = [(296, 935), (346, 935), (350, 1000), (376, 970), (400, 1010), (425, 1080), (400, 1165), (380, 1165), (345, 1085), (298, 1068)]


def mask(size, *polys, soft=1.0):
    m = Image.new("L", size)
    for p in polys:
        ImageDraw.Draw(m).polygon(p, fill=255)
    return m.filter(ImageFilter.GaussianBlur(soft)) if soft else m


def cut(im, poly, soft=1.0):
    out = im.convert("RGBA")
    out.putalpha(mask(im.size, poly, soft=soft))
    return out


def lay(out, piece, dx=0, dy=0):
    """piece, as large as out, moved by dx, dy."""
    moved = Image.new("RGBA", out.size)
    moved.paste(piece, (dx, dy))
    out.alpha_composite(moved)


def plan_right(room):
    """The statue at 90 percent, its staff clear of the pilaster; shelf candles further back; a third skull on the bookcase."""
    im = room.crop(RIGHT).resize((1400, 1400), Image.BICUBIC)
    hard = mask(im.size, FIGURE, soft=0)
    hole = np.asarray(hard.filter(ImageFilter.MaxFilter(9))) > 0
    a = np.asarray(im).copy()
    for y in range(210, 850):  # the pilaster's own rows, carried down over the staff
        xs = np.where(hole[y, 130:222])[0] + 130
        a[y, xs] = a[80 + (y - 210) % 100, xs]
    hole[210:850, 130:222] = False
    out = Image.fromarray(cv2.inpaint(a, hole.astype("uint8") * 255, 9, cv2.INPAINT_TELEA)).convert("RGBA")
    d = ImageDraw.Draw(out)
    for line in (((222, 260), (480, 372)), ((222, 372), (560, 545)), ((222, 500), (560, 672)), ((222, 625), (560, 800)), ((222, 755), (560, 925))):
        d.line(line, fill=(62, 60, 64), width=4)
    box, s = (150, 215, 535, 1055), .9
    fig = cut(im, FIGURE).crop(box)
    fig = fig.resize((round(fig.width * s), round(fig.height * s)), Image.BICUBIC)
    out.alpha_composite(fig, (round(268 - (205 - box[0]) * s), round(1012 - (1004 - box[1]) * s)))  # the staff's foot, from (205, 1004) to (268, 1012)
    lay(out, cut(im, PLINTH_CANDLES, 2))
    # The shelf candles: board and back of the case as flat shapes, the candles 24 px higher, without their hanging wax.
    d.polygon([(842, 650), (955, 705), (955, 800), (842, 745)], fill=(34, 26, 27, 255))
    d.polygon([(842, 745), (955, 800), (955, 826), (842, 771)], fill=(74, 56, 52, 255))
    d.polygon([(842, 771), (955, 826), (955, 846), (842, 791)], fill=(52, 38, 36, 255))
    d.polygon([(842, 792), (955, 847), (955, 872), (842, 850)], fill=(34, 26, 27, 255))
    lay(out, cut(im, [(867, 668), (889, 668), (895, 768), (895, 782), (853, 782), (859, 728)]), 0, -24)
    lay(out, cut(im, [(913, 704), (937, 704), (949, 800), (953, 806), (897, 806), (907, 758)]), 0, -24)
    skull = im.crop((1085, 330, 1210, 455)).convert("RGBA")
    m = Image.new("L", skull.size)
    ImageDraw.Draw(m).ellipse((8, 6, 122, 95), fill=255)
    ImageDraw.Draw(m).polygon([(8, 60), (60, 80), (100, 95), (60, 122), (12, 118)], fill=255)
    skull.putalpha(m)
    out.alpha_composite(skull.resize((112, 112), Image.BICUBIC), (905, 222))
    lay(out, cut(im, [(975, 230), (1022, 230), (1036, 385), (975, 385)]), 22, -6)
    lay(out, cut(im, [(1050, 265), (1092, 265), (1098, 425), (1036, 425)]), 12, 0)
    return out.convert("RGB")


def plan_left(room):
    """The tea table's things painted over: the floor from the tiles beside it, the top as one flat ellipse."""
    a = np.asarray(room).copy()
    # Candle and glow above the table, from the floor one tile step up and to the left (about 100, 56 px).
    glow = np.asarray(mask(room.size, [(775, 1385), (858, 1385), (880, 1420), (880, 1448), (775, 1465)], soft=3), float)[..., None] / 255
    a = a * (1 - glow) + np.roll(a, (56, 100), (0, 1)) * glow
    out = Image.fromarray(a.round().astype("uint8"))
    ImageDraw.Draw(out).ellipse((776, 1441, 896, 1502), fill=(66, 45, 39))
    return out.crop(LEFT)


# The room's outer outline, corner by corner, about where it lies in every room (room px).
HEXAGON = [(1024, 24), (1959, 546), (1959, 1495), (1024, 2034), (88, 1495), (88, 546)]
CORNERS = ["top", "upper right", "lower right", "bottom", "lower left", "upper left"]


def outline(im, reach=14):
    """The six corners of the outer ink line. Each side is a line fitted to the darkest ink across it; the corners are where they meet."""
    g = cv2.GaussianBlur(np.asarray(im.convert("L"), np.float32), (0, 0), 1)
    sides = []
    for p, q in zip(HEXAGON, HEXAGON[1:] + HEXAGON[:1]):
        p, q = np.array(p, float), np.array(q, float)
        along = (q - p) / np.hypot(*(q - p))
        out = np.array([along[1], -along[0]])  # away from the room
        t, r = np.linspace(.06, .94, 300), np.arange(-reach, reach + .01, .25)
        at = (p + (q - p) * t[:, None])[:, None] + out * r[:, None]
        ink = cv2.remap(g, at[..., 0].astype(np.float32), at[..., 1].astype(np.float32), cv2.INTER_LINEAR)
        fall = np.diff(ink, axis=1)  # from the ink out to the lighter background: the steepest rise
        off = r[fall.argmax(1)] + .125
        keep = np.ones(len(t), bool)
        for _ in range(6):  # a straight line through them, without what a chain or grain misleads
            fit = np.polyfit(t[keep], off[keep], 1)
            keep = np.abs(off - np.polyval(fit, t)) < .75
        assert keep.mean() > .5, ("no clear outline", p, q, keep.mean())
        sides.append([a + (b - a) * u + out * np.polyval(fit, u) for a, b, u in ((p, q, 0), (p, q, 1))])
    cross = lambda a, b: a[0] * b[1] - a[1] * b[0]
    corners = []
    for (a, b), (c, d) in zip(sides[-1:] + sides[:-1], sides):
        corners.append(a + (b - a) * cross(c - a, d - c) / cross(b - a, d - c))
    return np.array(corners)


def measure(name):
    heart, room = (outline(Image.open(p).convert("RGB")) for p in (SOURCE + "hall-fireplace-clean.png", DIR + name))
    for corner, h, r in zip(CORNERS, heart, room):
        print(f"{corner:12} Heart {h[0]:7.1f} {h[1]:7.1f}   here {r[0]:7.1f} {r[1]:7.1f}   moved {r[0] - h[0]:+.2f} {r[1] - h[1]:+.2f} px")
    worst = np.hypot(*(room - heart).T).max()
    print(f"{name}: the hexagon's corners lie at most {worst:.2f} px from the Heart's")
    return worst


# What is laid back from each close-up, in room px. Everything else stays the concept's own pixels.
BACK_RIGHT = [(1318, 790), (1545, 790), (1560, 740), (1700, 740), (1893, 860), (1893, 1330), (1690, 1290), (1575, 1235), (1555, 1300), (1470, 1345), (1310, 1290), (1310, 1200), (1318, 1160)]
BACK_TABLE = [(745, 1425), (770, 1345), (870, 1345), (900, 1440), (902, 1480), (885, 1512), (890, 1615), (780, 1615), (785, 1530), (765, 1480)]
BACK_STACKS = [(440, 1640), (440, 1540), (470, 1450), (560, 1450), (600, 1540), (640, 1590), (690, 1650), (690, 1700), (620, 1745), (520, 1690)]
# In the close-ups, seen at 1932 px (times 2048 / 1932 are their px).
STAFF = [(309, 490), (330, 448), (369, 433), (408, 448), (428, 490), (412, 535), (384, 552), (384, 830), (404, 850), (404, 886), (384, 905), (385, 1396), (370, 1404), (354, 1396), (354, 560), (326, 535)]
HAND = [(336, 838), (398, 834), (406, 880), (392, 902), (340, 896)]
TABLE_TOP = (888, 900, 1198, 1054)
STEP = (99, -58)  # one floor tile to the upper right, in room px
STAINS = [([(660, 1300), (760, 1235), (815, 1275), (720, 1350)], STEP), ([(1105, 1270), (1160, 1255), (1200, 1290), (1190, 1318), (1110, 1310)], (99, 58))]


def join(room):
    """The two close-ups laid back into the concept, and small repairs in code."""
    k = 2048 / 1932
    big = lambda pts: [(x * k, y * k) for x, y in pts]
    right, left = (Image.open(f"{DIR}{n}.png").convert("RGB") for n in ("right-1", "left-1"))
    # The staff came out as gray as the wall: darker iron, its lights kept.
    m = np.asarray(mask(right.size, big(STAFF), soft=1), float) / 255 * (1 - np.asarray(mask(right.size, big(HAND), soft=1), float) / 255)
    a = np.asarray(right, float)
    yy, xx = np.mgrid[:2048, :2048] / k
    ring = np.hypot(xx - 368.5, yy - 494)
    inside = np.clip((36 - ring) / 2, 0, 1)  # the hole in the ring
    a *= 1 - .52 * (m * (1 - inside))[..., None]
    right = Image.fromarray(a.round().astype("uint8"))
    a = np.asarray(left).copy()
    # A small gold mark on a book cover looks like a digit.
    x0, y0, x1, y1 = [round(v * k) for v in (566, 1380, 602, 1402)]
    hole = np.zeros(a.shape[:2], "uint8")
    hole[y0:y1, x0:x1] = ((a[y0:y1, x0:x1, 0].astype(int) - a[y0:y1, x0:x1, 2]) > 22) * 255
    hole = cv2.dilate(hole, np.ones((5, 5), "uint8"))
    a = cv2.inpaint(a, hole, 5, cv2.INPAINT_TELEA).astype(float)
    top = Image.new("L", left.size)
    ImageDraw.Draw(top).ellipse([v * k for v in TABLE_TOP], fill=255)
    top = np.asarray(top.filter(ImageFilter.GaussianBlur(1)), float)[..., None] / 255
    a *= 1 - top * (1 - np.array([.74, .78, .84]))  # as dark as the wood around it
    left = Image.fromarray(a.round().astype("uint8"))
    out = np.asarray(room, float)
    for close, box, shapes in ((right, RIGHT, [BACK_RIGHT]), (left, LEFT, [BACK_TABLE, BACK_STACKS])):
        w = box[2] - box[0]
        small = Image.new("RGB", room.size)
        small.paste(close.resize((w, w), Image.LANCZOS), box[:2])
        part = np.asarray(mask(room.size, *shapes, soft=3), float)[..., None] / 255
        out = out * (1 - part) + np.asarray(small, float) * part
    for stain, (dx, dy) in STAINS:
        part = np.asarray(mask(room.size, stain, soft=5), float)[..., None] / 255
        copy = np.roll(out, (-dy, -dx), (0, 1))
        low = lambda im: cv2.GaussianBlur(im, (0, 0), 45)
        out = out * (1 - part) + copy * np.clip(low(out) / low(copy), .85, 1.18) * part
    return Image.fromarray(out.round().clip(0, 255).astype("uint8"))


def check_close_ups(room):
    """How far each close-up moved from the picture it was drawn over, on things it had to keep."""
    g = lambda im: cv2.GaussianBlur(np.asarray(im.convert("L"), np.float32), (0, 0), 1)
    here = g(room)
    for name, box, parts in (("right-1", RIGHT, {"window": (1410, 720, 1510, 840), "cupboards": (1600, 1230, 1850, 1390), "raven skull": (1680, 950, 1760, 1030), "plinth": (1320, 1240, 1540, 1330)}),
                             ("left-1", LEFT, {"chair": (930, 1320, 1130, 1630), "rug's edge": (760, 1620, 1000, 1735), "cabinet foot": (500, 1230, 740, 1300), "skull": (565, 1580, 635, 1650)})):
        w = box[2] - box[0]
        full = np.zeros_like(here)
        full[box[1]:box[3], box[0]:box[2]] = g(Image.open(f"{DIR}{name}.png").convert("RGB").resize((w, w), Image.LANCZOS))
        for part, (x0, y0, x1, y1) in parts.items():
            r = cv2.matchTemplate(full[y0 - 6:y1 + 6, x0 - 6:x1 + 6], here[y0:y1, x0:x1], cv2.TM_CCOEFF_NORMED)
            _, best, _, (x, y) = cv2.minMaxLoc(r)
            light = full[y0:y1, x0:x1].mean() / here[y0:y1, x0:x1].mean()
            print(f"{name} {part:13} moved {x - 6:+d} {y - 6:+d} px, match {best:.3f}, light x {light:.3f}")


if __name__ == "__main__":
    if sys.argv[1:] == ["plans"]:
        concept = Image.open(DIR + "concept.png").convert("RGB")
        for side, plan in (("right", plan_right), ("left", plan_left)):
            plan(concept).resize((2048, 2048), Image.LANCZOS).save(f"{DIR}plan-{side}.png")
    elif sys.argv[1:] == ["join"]:
        concept = Image.open(DIR + "concept.png").convert("RGB")
        check_close_ups(concept)
        join(concept).save(DIR + "restored.png")
    elif sys.argv[1:2] == ["measure"]:
        sys.exit(int(measure((sys.argv[2:] or ["restored.png"])[0]) > 2))
    else:
        sys.exit(__doc__)
