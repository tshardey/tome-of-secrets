"""Plans for four wall pieces of Task A4: what lies flat on the left wall, the lantern's bracket and the chart's cord. No AI.

  python <checkout>/scripts/heart-art/sketch_pieces.py                 # all, from the main checkout's root
  python <checkout>/scripts/heart-art/sketch_pieces.py medallion2      # only this one

Writes source/pieces/plan-<name>.png; stops if it is already there. The lantern needs lantern-1.png, chart2 needs chart-1.png.
Each is drawn as if seen from the front and then slanted: along the left wall, lines rise to the right at 30 degrees.
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

SOURCE = Path(".superpowers/heart-of-the-library/source/pieces")
SIZE = 2048
MAGENTA = (255, 0, 255)


def card(name):
    """The card's picture with its plain ground (transparent, or one flat color) taken away."""
    a = np.asarray(Image.open(SOURCE / f"cards/{name}.png").convert("RGBA")).copy()
    if a[4, 4, 3] > 250:
        rgb, mask = a[..., :3].copy(), np.zeros((SIZE + 2, SIZE + 2), np.uint8)
        for corner in ((2, 2), (SIZE - 3, 2), (2, SIZE - 3), (SIZE - 3, SIZE - 3)):
            cv2.floodFill(rgb, mask, corner, 0, (6,) * 3, (6,) * 3, 4 | (255 << 8) | cv2.FLOODFILL_MASK_ONLY)
        a[..., 3] = np.where(mask[1:-1, 1:-1] > 0, 0, 255)
    return a


def lay(ground, rgba, m):
    """rgba, moved by the 2 x 3 matrix or 3 x 3 perspective m, over ground."""
    if m.shape[0] == 2:
        m = np.vstack([m, [0, 0, 1]])
    p = rgba.astype("float32")
    p[..., :3] *= p[..., 3:] / 255
    p = cv2.warpPerspective(p, m.astype("float32"), ground.shape[1::-1], flags=cv2.INTER_AREA)
    return p[..., :3] + ground * (1 - p[..., 3:] / 255)


def turned(scale, degrees, at, to):
    """Scale and turn around the point `at` of the card, which then lies on `to`."""
    m = cv2.getRotationMatrix2D(at, degrees, scale)
    m[:, 2] += np.array(to) - np.array(at)
    return m


def on_wall(front):
    """The front view (SIZE x SIZE, middle in the middle) as it looks on the left wall."""
    c, s, mid = np.cos(np.pi / 6), np.sin(np.pi / 6), SIZE / 2
    m = np.float32([[c, 0, mid * (1 - c)], [-s, 1, mid * s]])
    return cv2.warpAffine(front.astype("float32"), m, (SIZE, SIZE), flags=cv2.INTER_AREA, borderValue=MAGENTA)


def empty():
    return np.full((SIZE, SIZE, 3), MAGENTA, "float32")


def chart():
    corners = np.float32([(31, 138), (396, 57), (478, 338), (88, 438)]) * SIZE / 500          # of the sheet on its card
    w, h = 1330, 940
    x, y = (SIZE - w) / 2, (SIZE - h) / 2 + 30
    m = cv2.getPerspectiveTransform(corners, np.float32([(x, y), (x + w, y), (x + w, y + h), (x, y + h)]))
    f = lay(empty(), card("star-navigators-chart"), m)
    f[int(y + h):] = f[:int(y)] = MAGENTA                                                       # the sheet's blue shadow
    f[:, int(x + w):] = f[:, :int(x)] = MAGENTA
    for at in (y - 22, y + h - 22):
        cv2.rectangle(f, (int(x - 45), int(at)), (int(x + w + 45), int(at + 50)), (74, 48, 34), -1)
    return f


def key():
    f = empty()
    cv2.rectangle(f, (664, 330), (1384, 1718), (74, 48, 34), -1)
    cv2.rectangle(f, (714, 380), (1334, 1668), (52, 34, 26), -1)
    return lay(f, card("key-of-the-archive"), turned(.70, -63, (252 * SIZE / 500, 255 * SIZE / 500), (1024, 1040)))


def medallion():
    f = empty()
    cv2.rectangle(f, (960, 230), (1088, 560), (62, 88, 104), -1)
    cv2.circle(f, (1024, 235), 50, (150, 110, 60), -1)
    return lay(f, card("literary-medallion"), turned(.92, 0, (1024, 1070), (1024, 1130)))


def medallion_framed():
    """Without a frame around it, a round thing on a slanted wall looks tilted."""
    f = empty()
    cv2.rectangle(f, (424, 340), (1624, 1708), (150, 116, 62), -1)
    cv2.rectangle(f, (504, 420), (1544, 1628), (92, 30, 38), -1)
    cv2.rectangle(f, (924, 470), (1124, 760), (62, 88, 104), -1)
    for x in (900, 1148):
        cv2.fillPoly(f, [np.int32([(x - 90, 1200), (x + 90, 1200), (x + 90, 1570), (x, 1500), (x - 90, 1570)])], (62, 88, 104))
    for r, color in ((400, (104, 76, 44)), (290, (226, 214, 186))):
        cv2.circle(f, (1024, 1040), r, color, -1)
    cv2.fillPoly(f, [np.int32([(804, 960), (1024, 1000), (1244, 960), (1244, 1150), (1024, 1190), (804, 1150)])], (34, 48, 66))
    cv2.fillPoly(f, [np.int32([(828, 940), (1014, 978), (1014, 1160), (828, 1122)])], (244, 236, 214))
    cv2.fillPoly(f, [np.int32([(1220, 940), (1034, 978), (1034, 1160), (1220, 1122)])], (244, 236, 214))
    return f


def lantern():
    """lantern-1's lantern, smaller, on a bracket that comes out of the wall. Not slanted afterwards."""
    u = SIZE / 640
    a = np.asarray(Image.open(SOURCE / "lantern-1.png").convert("RGB")).astype("float32")
    yy, xx = np.mgrid[:SIZE, :SIZE] / u
    pink = np.minimum(a[..., 0], a[..., 2]) - a[..., 1] > 90
    own = (xx > 155) & (yy > 97) & ((xx > 222) | (yy > 180)) & ((xx > 300) | (yy > 125)) & ~pink
    f = empty()
    iron, at = (44, 42, 44), lambda *pts: [np.int32([(x * u, y * u) for x, y in pts])]
    cv2.fillPoly(f, at((160, 62), (204, 37), (204, 205), (160, 230)), iron)                     # the plate, flat on the wall
    cv2.fillPoly(f, at((182, 66), (340, 157), (340, 174), (182, 83)), iron)                     # the arm, straight out of it
    cv2.polylines(f, at((182, 170), (215, 172), (245, 150), (262, 122)), False, iron, int(10 * u))
    return lay(f, np.dstack([a, own * 255.]), turned(.85, 0, (320 * u, 97 * u), (331 * u, 166 * u)))


def chart_on_cord():
    """chart-1 with a cord from both ends of its upper rod to one nail. Not slanted afterwards: the nail is straight above the rod's middle."""
    f = np.asarray(Image.open(SOURCE / "chart-1.png").convert("RGB")).copy()
    left, right, nail = (446, 912), (1596, 252), (1021, 118)
    for color, wide in (((24, 18, 14), 24), ((168, 134, 88), 13)):
        cv2.polylines(f, [np.int32([left, nail, right])], False, color, wide, cv2.LINE_AA)
        for x, y in (left, right):
            cv2.ellipse(f, (x, y), (15, 34), -30, 0, 360, color, wide - 6, cv2.LINE_AA)
    cv2.circle(f, nail, 34, (24, 18, 14), -1, cv2.LINE_AA)
    cv2.circle(f, nail, 25, (150, 110, 60), -1, cv2.LINE_AA)
    return f.astype("float32")


if __name__ == "__main__":
    flat = {"chart": chart, "key": key, "medallion": medallion, "medallion2": medallion_framed}
    drawn = {"lantern": lantern, "chart2": chart_on_cord}
    for name in sys.argv[1:] or [*flat, *drawn]:
        path = SOURCE / f"plan-{name}.png"
        if path.exists():
            sys.exit(f"{path} is already there")
        picture = on_wall(flat[name]()) if name in flat else drawn[name]()
        Image.fromarray(picture.round().clip(0, 255).astype("uint8")).save(path)
        print(path)
