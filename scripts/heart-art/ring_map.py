"""Finish the Ring layout of the library map: the steps between the generated pictures (no AI, no cost).

Run from the main checkout's root, in this order. Everything is read from and written to .superpowers/heart-of-the-library/map/,
and no step overwrites a picture unless it is called with --again.
  python <checkout>/scripts/heart-art/ring_map.py walls   map-ring-2.png -> map-ring-3.png: extra doors and windows closed, Tearoom calmer;
                                                          and map-ring-3-heart.png and -shadow.png, cut out and enlarged
  (generate map-ring-heart-gold and map-ring-shadow-tidy from them, heart_round_16 in prompts.py)
  python <checkout>/scripts/heart-art/ring_map.py gold    -> map-ring-4.png, THE restored map; and map-ring-4-<wing>.png, each wing enlarged
  (generate map-ring-<wing>-ruined from those)
  python <checkout>/scripts/heart-art/ring_map.py ruin    -> map-ring-ruined.png, THE ruined map; prints how far each room's walls had moved
  python <checkout>/scripts/heart-art/ring_map.py hallcut -> map-ring-4-halls.png and map-ring-ruined-halls-look.png, the hallways enlarged
  (generate map-ring-halls-ruined from them, heart_round_17)
  python <checkout>/scripts/heart-art/ring_map.py halls   -> map-ring-ruined-2.png, the ruined map with ruined hallways, THE one the export uses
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
    "halls": (140, 440, 1690, 1680),            # 5:4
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
# Where two pieces of hallway meet: a torn line from wall to wall, in px, placed by hand. The first two stay below the light of the
# corner lamps. The teeth are large, up to 40 px, because on a phone the whole map shows a sixth of that.
TEARS = {
    "north-west": [(713.6, 600), (722, 606), (729, 598), (737, 613), (742, 609), (751, 624), (758, 607), (765, 612), (772, 594), (778, 598), (786, 581), (793, 590), (799, 583), (804.8, 588)],
    "north-east": [(1531.2, 586), (1538, 579), (1546, 592), (1552, 588), (1560, 607), (1567, 600), (1575, 621), (1581, 611), (1589, 617), (1597, 601), (1603, 608), (1611, 597), (1622.4, 603)],
    "west-south": [(713.6, 1168), (719, 1159), (727, 1164), (733, 1178), (741, 1182), (747, 1173), (755, 1175), (763, 1158), (768, 1161), (776, 1143), (785, 1146), (791, 1134), (804.8, 1139)],
    "east-south": [(1531.2, 1139), (1538, 1147), (1547, 1135), (1553, 1151), (1561, 1146), (1569, 1169), (1576, 1160), (1584, 1178), (1591, 1167), (1598, 1172), (1606, 1156), (1613, 1163), (1622.4, 1154)],
    "south-west-entrance": [(1088, 1157.5), (1093, 1166), (1101, 1169), (1097, 1176), (1118, 1187), (1121, 1194), (1110, 1199), (1113, 1206), (1104, 1213), (1084, 1220), (1089, 1228), (1079, 1235), (1085, 1243), (1083, 1248.6)],
    "south-east-entrance": [(1246, 1157.5), (1237, 1164), (1250, 1173), (1241, 1180), (1229, 1188), (1236, 1195), (1219, 1204), (1230, 1212), (1225, 1219), (1243, 1227), (1236, 1233), (1251, 1241), (1245, 1248.6)],
}


def torn(name, back=False):
    """A tear's points, from left to right or from top to bottom; `back`: the other way."""
    return TEARS[name][::-1] if back else TEARS[name]


# The hallway in six pieces, each with the wing it follows, in px. Two pieces that touch have the same tear in their outlines, so there
# is no gap between them and nothing belongs to both. The entrance ends around the outdoor steps, which look the same in every state.
HALLS = {
    "hall-north": ("scholarly-archives", [(713.6, 480), (1622.4, 480), *torn("north-east", back=True), (1531.2, 571), (804.8, 571), *torn("north-west", back=True)]),
    "hall-east": ("hearts-gallery", [*torn("north-east"), *torn("east-south", back=True)]),
    "hall-west": ("innovation-spire", [*torn("north-west"), *torn("west-south", back=True), (713.6, 933.3), (176.4, 933.3), (176.4, 853.7), (713.6, 853.7)]),
    "hall-south-west": ("enchanted-realm", [*torn("west-south"), (804.8, 1157.5), *torn("south-west-entrance"), (713.6, 1248.6)]),
    "hall-south-east": ("shadow-quarter", [(1531.2, 1157.5), *torn("east-south"), (1622.4, 1248.6), *torn("south-east-entrance", back=True)]),
    "hall-entrance": ("heart-of-library", [*torn("south-east-entrance"), (1237, 1248.6), (1237, 1669), (1224.5, 1669), (1224.5, 1655), (1111.5, 1655), (1111.5, 1669), (1099, 1669),
                                           (1099, 1248.6), *torn("south-west-entrance", back=True)]),
}
LAMPS = [(863, 492), (1341, 556), (725, 559), (725, 820), (725, 1081), (1610, 559), (1610, 929), (1015, 1167), (1319, 1167), (1110, 1412), (1225, 1412)]
FADE = 2.5   # px a hallway piece reaches past a tear, fading out over its neighbor: more would blur the teeth


def read(name):
    im = cv2.imread(str(MAP / name))
    if im is None:
        sys.exit(f"missing {name}")
    return im


def write(name, im):
    if (MAP / name).exists() and "--again" not in sys.argv:
        sys.exit(f"{name} exists; add --again to replace it")
    if not cv2.imwrite(str(MAP / name), im):
        sys.exit(f"could not write {name}")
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


def halls(soft=1.0):
    """The hallway pieces as masks from 0 to 1, with the hallway's side of every doorway, and the whole hallway's mask.

    A piece is solid up to its cuts and fades out past them, on the neighbor's side. Two pieces in one state therefore leave no line
    between them, and in two states the piece that lies on top fades into the other."""
    data = rooms()
    own = {}
    for name, (_, polygon) in HALLS.items():
        own[name] = m = np.zeros((SIZE[1], SIZE[0]), np.uint8)
        cv2.fillPoly(m, [np.round(np.array(polygon) * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
        for door in data["doors"]:
            for space, step, (x0, y0, x1, y1) in zip(joins(door, data), (-20, 20), doorways(door)):
                x, y = door["at"][0] * SIZE[0] / 100, door["at"][1] * SIZE[1] / 100
                x, y = (x, y + step) if door["way"] == "h" else (x + step, y)
                if space == "hall" and cv2.pointPolygonTest(np.array(polygon, np.float32), (x, y), False) > 0:
                    box = np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])
                    cv2.fillPoly(m, [np.round(box * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
    whole = cv2.GaussianBlur(np.max(list(own.values()), axis=0), (0, 0), soft).astype(np.float32) / 255
    # Every px belongs to the nearest piece; how far a px lies from a piece's own ones sets the fade.
    away = np.array([cv2.distanceTransform((m < 128).astype(np.uint8), cv2.DIST_L2, 5) for m in own.values()])
    nearest = away.argmin(axis=0)
    pieces = {}
    for n, name in enumerate(own):
        past = cv2.distanceTransform((nearest != n).astype(np.uint8), cv2.DIST_L2, 5)
        pieces[name] = whole * np.clip(1 - past / FADE, 0, 1)
    return pieces, whole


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


def cut(im, wing, name, by=2.4):
    x0, y0, x1, y1 = CROPS[wing]
    write(name, cv2.resize(im[y0:y1, x0:x1], None, fx=by, fy=by, interpolation=cv2.INTER_LANCZOS4))


def grey(im):
    return cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)


def fit(new, im, wing, floors=None):
    """A generated wing (or the hallway, with its floor as `floors`), shrunk to its crop and moved so that its walls lie on the map's walls."""
    x0, y0, x1, y1 = CROPS[wing]
    here = im[y0:y1, x0:x1]
    new = cv2.resize(new, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)
    floors = [floor(r) for r in WINGS[wing]] if floors is None else floors
    walls = 1 - np.max(floors, axis=0)[y0:y1, x0:x1]
    near = np.max([cv2.dilate(f, np.ones((53, 53))) for f in floors], axis=0)[y0:y1, x0:x1]
    mask = ((walls > .99) & (near > .5)).astype(np.uint8)
    warp = np.eye(2, 3, dtype=np.float32)
    _, warp = cv2.findTransformECC(grey(here), grey(new), warp, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), mask, 5)
    moved = cv2.warpAffine(new, warp, (x1 - x0, y1 - y0), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    return new, moved


def shift(a, b, room, wing, m=None):
    """How far a room's walls lie apart in two crops (px), and the share of wall edges of a that b has within 2 px."""
    x0, y0, x1, y1 = CROPS[wing]
    m = (floor(room) if m is None else m)[y0:y1, x0:x1]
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
    for wing in WINGS:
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


def hallcut():
    cut(read("map-ring-4.png"), "halls", "map-ring-4-halls.png", 1.6)
    cut(read("map-ring-ruined.png"), "halls", "map-ring-ruined-halls-look.png", 1.6)


def quiet(new, whole):
    """The generated hallway, finished: an invented lamp removed, the last warm light by the lamps gone, darker than the ruined rooms."""
    # A twelfth lamp, in the side hall, where the restored map has none: the stones 170 px to its left over it.
    mask = np.zeros(new.shape[:2], np.float32)
    mask[856:877, 604:628] = 1
    new = blend(new, np.roll(new, 170, axis=1), cv2.GaussianBlur(mask, (0, 0), 1))
    f = new.astype(np.float32)
    yy, xx = np.mgrid[:SIZE[1], :SIZE[0]]
    near = np.max([np.exp(-((xx - x) ** 2 + (yy - y) ** 2) / (2 * 48 ** 2)) for x, y in LAMPS], axis=0).astype(np.float32)
    stone = (whole > .99) & (f[..., 0] < f[..., 2])     # not the blue runner
    gain = f[stone & (near < .05)].mean(axis=0) / f[stone & (near > .6)].mean(axis=0)
    f *= 1 - near[..., None] * (1 - np.minimum(gain, 1.05))
    return np.clip(f * .78, 0, 255).astype(np.uint8)


def ruinhalls():
    im, out = read("map-ring-4.png"), read("map-ring-ruined.png")
    x0, y0, x1, y1 = CROPS["halls"]
    here = im[y0:y1, x0:x1]
    pieces, whole = halls()
    raw, moved = fit(read(newest("map-ring-halls-ruined")), im, "halls", [whole])
    new = im.copy()
    new[y0:y1, x0:x1] = moved
    out = blend(out, quiet(new, whole), whole)
    for name, m in [("the whole hallway", whole), *pieces.items()]:
        (s0, _), (s1, kept) = shift(here, raw, None, "halls", m), shift(here, moved, None, "halls", m)
        a, b = (float(grey(i)[m > .99].mean()) for i in (im, out))
        print(f"{name:18} walls off {s0:5.2f} px, fitted {s1:5.2f} px, edges kept {kept:6.1%}, lightness {a:4.0f} -> {b:.0f}")
    write("map-ring-ruined-2.png", out)


if __name__ == "__main__":
    {"walls": walls, "gold": gold, "ruin": ruin, "hallcut": hallcut, "halls": ruinhalls}[sys.argv[1]]()
