"""Finish the Ring layout of the library map: the steps between the generated pictures (no AI, no cost).

Run from the main checkout's root, in this order. Everything is read from and written to .superpowers/heart-of-the-library/map/,
and no step overwrites a picture unless it is called with --again.
  python <checkout>/scripts/heart-art/ring_map.py walls   map-ring-2.png -> map-ring-3.png: extra doors and windows closed, Tearoom calmer;
                                                          and map-ring-3-heart.png and -shadow.png, cut out and enlarged
  (generate map-ring-heart-gold and map-ring-shadow-tidy from them, heart_round_16 in prompts.py)
  python <checkout>/scripts/heart-art/ring_map.py gold    -> map-ring-4.png, THE restored map; and map-ring-4-<wing>.png, each wing enlarged
  (generate map-ring-<wing>-ruined from those)
  python <checkout>/scripts/heart-art/ring_map.py ruin    -> map-ring-ruined.png, THE ruined map; prints how far each room's walls had moved
Also writes map-ring-rooms-2.json: the plan's rooms, with the doors where they are drawn and three rooms traced by hand.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

MAP = Path(".superpowers/heart-of-the-library/map")
SIZE = (2336, 1752)

# x0, y0, x1, y1 of map-ring-2.png and the wing's shape for the generator. A crop has some neighbor around it, so walls stay walls.
CROPS = {
    "heart": (718, 522, 1618, 1197),            # 4:3
    "archives": (482, 46, 1828, 623),       # 21:9
    "gallery": (1626, 444, 2298, 1284),         # 4:5
    "spire": (42, 444, 714, 1284),              # 4:5
    "enchanted": (36, 1243, 1128, 1711),        # 21:9
    "shadow": (1212, 1243, 2304, 1711),         # 21:9
}
WINGS = {
    "heart": ["heart"], "archives": ["5", "8", "10", "13"], "gallery": ["3", "14", "15", "16"], "spire": ["6", "17", "18", "19"],
    "enchanted": ["2", "9", "20", "21"], "shadow": ["1", "4", "7", "11", "12"],
}
# Three doors of the Heart are drawn elsewhere than in the plan; moving them back would put them behind bookcases. The fourth is 3 px off.
# Place in the plan: place in the picture, in px.
MOVED = {(1168, 584): (1213, 580), (818, 864): (817, 990), (1518, 864): (1519, 762), (916, 1437): (919, 1437)}
# Rooms whose drawn walls are not where the plan has them, traced by hand, in px. The rest fit.
# The Pools: the outer edge of the rock, just inside its ink line, then up along the wall to the corridor.
TRACED = {
    "heart": [(967, 592), (1373, 592), (1507, 713), (1507, 1013), (1372, 1133), (966, 1133), (830, 1013), (830, 715)],
    "3": [(1952, 818), (2214, 818), (2256, 913), (2235, 1048), (2256, 1166), (2192, 1249), (1952, 1249)],
    "2": [(397, 1267), (151, 1267), (120, 1276), (104, 1284), (95, 1299), (85, 1318), (73, 1335), (55, 1354), (56, 1372), (66, 1392), (70, 1417), (84, 1435),
         (84, 1463), (78, 1484), (64, 1504), (55, 1521), (55, 1547), (60, 1567), (74, 1586), (95, 1599), (99, 1623), (105, 1640), (107, 1656), (123, 1673),
         (150, 1680), (184, 1678), (208, 1690), (228, 1699), (262, 1700), (292, 1685), (312, 1671), (346, 1660), (372, 1655), (390, 1639), (395, 1626), (401, 1613),
         (397, 1601)],
}


def read(name):
    im = cv2.imread(str(MAP / name))
    if im is None:
        sys.exit(f"missing {name}")
    return im


def write(name, im):
    if (MAP / name).exists() and "--again" not in sys.argv:
        sys.exit(f"{name} exists; add --again to replace it")
    cv2.imwrite(str(MAP / name), im)
    print("wrote", name)


def rooms():
    data = json.loads((MAP / "map-ring-rooms.json").read_text(encoding="utf-8"))
    w, h = SIZE
    for room in data["rooms"]:
        if room["id"] in TRACED:
            room["polygon"] = [[round(x * 100 / w, 2), round(y * 100 / h, 2)] for x, y in TRACED[room["id"]]]
    moved = 0
    for door in data["doors"]:
        x, y = door["at"][0] * w / 100, door["at"][1] * h / 100
        for plan, drawn in MOVED.items():
            if abs(plan[0] - x) < 4 and abs(plan[1] - y) < 4:
                door["at"] = [round(drawn[0] * 100 / w, 2), round(drawn[1] * 100 / h, 2)]
                moved += 1
    assert moved == len(MOVED), moved
    return data


def doorways(door):
    """The floor on each side of a door's leaf, as two boxes in px. All doors are drawn alike: 56 px wide, in a 24 px wall."""
    x, y = door["at"][0] * SIZE[0] / 100, door["at"][1] * SIZE[1] / 100
    # Up to the ink of the leaf and the posts, or a line of the other state's floor shows beside them.
    if door["way"] == "h":
        return (x - 29, y - 15, x + 29, y - 5), (x - 29, y + 5, x + 29, y + 15)
    return (x - 15, y - 29, x - 5, y + 29), (x + 5, y - 29, x + 15, y + 29)


def outline(polygon):
    return np.array([(x * SIZE[0] / 100, y * SIZE[1] / 100) for x, y in polygon], np.float32)


def joins(door, data):
    """The two spaces a door joins, in the order of doorways(): a room's id, or "hall"."""
    x, y = door["at"][0] * SIZE[0] / 100, door["at"][1] * SIZE[1] / 100
    dx, dy = (0, 20) if door["way"] == "h" else (20, 0)
    return [next((r["id"] for r in data["rooms"] if cv2.pointPolygonTest(outline(r["polygon"]), (x + s * dx, y + s * dy), False) > 0), "hall") for s in (-1, 1)]


def floor(room, soft=1.0):
    """A room's floor with its side of every doorway, as a mask from 0 to 1 with a soft edge."""
    data = rooms()
    m = np.zeros((SIZE[1], SIZE[0]), np.uint8)
    polygon = next(r["polygon"] for r in data["rooms"] if r["id"] == room)
    cv2.fillPoly(m, [np.round(outline(polygon) * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
    for door in data["doors"]:
        for space, (x0, y0, x1, y1) in zip(joins(door, data), doorways(door)):
            if space == room:
                box = np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])
                cv2.fillPoly(m, [np.round(box * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
    return cv2.GaussianBlur(m, (0, 0), soft).astype(np.float32) / 255


def blend(under, over, mask):
    return np.round(under * (1 - mask[..., None]) + over * mask[..., None]).astype(np.uint8)


def mirror(n, length):
    """0..length-1 and back, n long: repeats a short piece of wall without a visible joint."""
    i = np.arange(n) % (2 * length)
    return np.where(i < length, i, 2 * length - 1 - i)


def walls():
    im = read("map-ring-2.png")
    # Wall that runs across: columns of whole wall over an opening (y0, y1, first and last column to fill, columns to copy).
    for y0, y1, a, b, s, e in ((1131, 1159, 972, 1058, 1060, 1126), (1131, 1159, 1276, 1360, 1211, 1275), (1247, 1275, 1952, 2024, 2026, 2096)):
        im[y0:y1, a:b] = im[y0:y1, s:e][:, mirror(b - a, e - s)]
    # Wall that runs down: rows instead (x0, x1, first and last row to fill, rows to copy).
    for x0, x1, a, b, s, e in ((1071, 1101, 1306, 1388, 1278, 1306), (1234, 1262, 1306, 1388, 1278, 1306)):
        im[a:b, x0:x1] = im[s:e, x0:x1][mirror(b - a, e - s)]
    # The observatory's two windows: turn a whole piece of its round wall over each.
    cx, cy = 262.0, 659.0
    yy, xx = np.mgrid[440:880, 40:460].astype(np.float32)
    r, t = np.hypot(xx - cx, yy - cy), np.degrees(np.arctan2(yy - cy, xx - cx))
    for middle, turn in ((-90, -24), (180, 24)):
        away = np.abs((t - middle + 180) % 360 - 180)
        mask = np.clip((11 - away) / .6, 0, 1) * np.clip(r - 170, 0, 1) * np.clip(212 - r, 0, 1)
        s = np.radians(t + turn)
        turned = cv2.remap(im, (cx + r * np.cos(s)).astype(np.float32), (cy + r * np.sin(s)).astype(np.float32), cv2.INTER_CUBIC)
        im[440:880, 40:460] = blend(im[440:880, 40:460], turned, mask)
    # The garden path ended at the closed door: a second flower bush, copied from the one beside it, over its last stones.
    bush = np.array([(2029, 1249), (2030, 1232), (2035, 1217), (2048, 1206), (2060, 1204), (2072, 1209), (2085, 1206), (2097, 1211), (2101, 1225), (2101, 1249)])
    mask, there = np.zeros(im.shape[:2], np.uint8), np.zeros(im.shape[:2], np.uint8)
    cv2.fillPoly(mask, [bush - (64, 0)], 255, cv2.LINE_AA)
    cv2.fillPoly(there, [bush], 255, cv2.LINE_AA)
    mask = np.minimum(mask, 255 - there).astype(np.float32) / 255
    im = blend(im, np.roll(im, -64, axis=1), mask)
    # The Tearoom outshone the Heart: darker, and dusty rose rather than pink.
    f = im.astype(np.float32)
    grey = f.mean(axis=2, keepdims=True)
    calm = (grey + (f - grey) * .92) * np.array([.74, .72, .78], np.float32)
    im = blend(im, calm, floor("15"))
    write("map-ring-3.png", im)
    for wing in ("heart", "shadow"):
        cut(im, wing, f"map-ring-3-{wing}.png")
    text = json.dumps(rooms(), ensure_ascii=False)
    (MAP / "map-ring-rooms-2.json").write_text(text, encoding="utf-8")


def cut(im, wing, name):
    x0, y0, x1, y1 = CROPS[wing]
    write(name, cv2.resize(im[y0:y1, x0:x1], None, fx=2.4, fy=2.4, interpolation=cv2.INTER_LANCZOS4))


def grey(im):
    return cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)


def fit(new, im, wing):
    """A generated wing, shrunk to its crop and moved so that its walls lie on the map's walls."""
    x0, y0, x1, y1 = CROPS[wing]
    here = im[y0:y1, x0:x1]
    new = cv2.resize(new, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)
    walls = 1 - np.max([floor(r) for r in WINGS[wing]], axis=0)[y0:y1, x0:x1]
    near = np.max([cv2.dilate(floor(r), np.ones((53, 53))) for r in WINGS[wing]], axis=0)[y0:y1, x0:x1]
    mask = ((walls > .99) & (near > .5)).astype(np.uint8)
    warp = np.eye(2, 3, dtype=np.float32)
    _, warp = cv2.findTransformECC(grey(here), grey(new), warp, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), mask, 5)
    moved = cv2.warpAffine(new, warp, (x1 - x0, y1 - y0), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    return new, moved


def shift(a, b, room, wing):
    """How far a room's walls lie apart in two crops (px), and the share of wall edges of a that b has within 2 px."""
    x0, y0, x1, y1 = CROPS[wing]
    m = floor(room)[y0:y1, x0:x1]
    band = (cv2.dilate(m, np.ones((57, 57))) > .5) & (cv2.erode(m, np.ones((5, 5))) < .5)
    x, y, w, h = cv2.boundingRect(band.astype(np.uint8))
    ea, eb = cv2.Canny(grey(a), 60, 160), cv2.Canny(grey(b), 60, 160)
    pa, pb = [(cv2.GaussianBlur(e, (0, 0), 1) * band)[y:y + h, x:x + w].astype(np.float32) for e in (ea, eb)]
    (dx, dy), _ = cv2.phaseCorrelate(pa, pb)
    # Only the ink and brass right at the floor count for the edges: farther out lie other rooms' walls.
    line = (cv2.dilate(m, np.ones((21, 21))) > .5) & (m < .5)
    kept = (cv2.dilate(eb, np.ones((5, 5), np.uint8)) > 0)[line & (ea > 0)].mean()
    return float(np.hypot(dx, dy)), float(kept)


def light(im, room):
    return float(grey(im)[floor(room) > .99].mean())


def gold():
    im = read("map-ring-3.png")
    names = {r["id"]: r["name"] for r in rooms()["rooms"]}
    for wing, picture in (("heart", "map-ring-heart-gold"), ("shadow", "map-ring-shadow-tidy")):
        im = paste(im, im, wing, newest(picture), names)
    # Candlelight: the Heart lifted and a little more golden, the Ballroom a little lower, so the Heart is the brightest room.
    glow = 255 * (im / 255.0) ** .76 * np.array([.88, 1.0, 1.04])
    im = blend(im, np.clip(glow, 0, 255), floor("heart"))
    im = blend(im, im * .92, floor("14"))
    write("map-ring-4.png", im)
    print("lightness:", ", ".join(f"{names[r]} {v:.0f}" for v, r in sorted(((light(im, r), r) for r in names), reverse=True)))
    for wing in CROPS:
        cut(im, wing, f"map-ring-4-{wing}.png")


def newest(name):
    """name.png, or its last corrected try: name-2.png, name-3.png."""
    return next(f"{name}{n}.png" for n in ("-4", "-3", "-2", "") if (MAP / f"{name}{n}.png").exists())


def paste(out, im, wing, picture, names):
    """The rooms of a generated wing onto `out`, inside their outlines; prints how far its walls lay from those of `im`."""
    x0, y0, x1, y1 = CROPS[wing]
    here = im[y0:y1, x0:x1]
    raw, moved = fit(read(picture), im, wing)
    whole = im.copy()
    whole[y0:y1, x0:x1] = moved
    for r in WINGS[wing]:
        out = blend(out, whole, floor(r))
        (s0, _), (s1, kept) = shift(here, raw, r, wing), shift(here, moved, r, wing)
        print(f"{names[r]:26} walls off {s0:5.2f} px, fitted {s1:5.2f} px, edges kept {kept:6.1%}, lightness {light(im, r):4.0f} -> {light(out, r):.0f}")
    return out


def ruin():
    im = read("map-ring-4.png")
    out = im.copy()
    names = {r["id"]: r["name"] for r in rooms()["rooms"]}
    for wing in WINGS:
        out = paste(out, im, wing, newest(f"map-ring-{wing}-ruined"), names)
    write("map-ring-ruined.png", out)


if __name__ == "__main__":
    {"walls": walls, "gold": gold, "ruin": ruin}[sys.argv[1]]()
