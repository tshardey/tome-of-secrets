"""The Soaking in Nature in the Cursed Tome: ivy along the top of the walls. No AI here; export_cursed_tome.py saves what this cuts.

  python <checkout>/scripts/heart-art/ivy_cursed_tome.py            # plan-ivy.png and style-ivy.png, for `ivy-1` in prompts.py

Run from the main checkout's root, after an export of the room (the plan shows its gramophone). Needs numpy, pillow and opencv-python-headless.
The plan is the finished room with magenta walls, so the ivy comes back in the room's view, in its place, and on a color that can be keyed.
"""
import json

import cv2
import numpy as np
from PIL import Image, ImageDraw

from cut_cursed_tome import N, cold_room, low, pic, wall
from finish_cursed_tome import DIR
from ruin_cursed_tome import ART

PART = (90, 104, 1958, 904)  # of the room; 21:9
PINK = (255, 0, 255)
S = 2
TONE = .86  # darker than it was drawn, and a little grayer: the room is gloomy
# The lower edge of the carved frieze on each stretch of wall.
EDGES = [((131, 649), (686, 333)), ((726, 312), (1024, 150)), ((1024, 150), (1318, 309)), ((1360, 340), (1914, 651))]
# Where strands hang down: x, and how far below the frieze they reach.
STRANDS = [(150, 190), (186, 90), (236, 40), (500, 70), (612, 90), (652, 220), (674, 130), (742, 95), (800, 50), (868, 60), (996, 70), (1030, 125), (1052, 80), (1180, 60), (1255, 50), (1304, 95),
           (1376, 135), (1545, 75), (1572, 130), (1604, 60), (1850, 60), (1893, 150)]
WALL_SPOT = (265, 568, 467, 866)  # the free space of `wall-1`
HOLES = [(518, 528, 590, 602), (1628, 626, 1690, 702)]  # that the ruin has
GRAMOPHONE = (1656, 573, 1784, 789)


def edge(x):
    for (x0, y0), (x1, y1) in EDGES:
        if x0 <= x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)


def lowest(x):
    """How far down a leaf may reach here, so that the free places stay free."""
    for x0, y0, x1, _ in (WALL_SPOT, GRAMOPHONE):
        if x0 - 16 <= x <= x1 + 16:
            return y0 - 8
    return 900


def leaves():
    """The sketch: x, y and size of each leaf."""
    rng = np.random.default_rng(4)
    out = []
    for (x0, _), (x1, _) in EDGES:
        for x in np.arange(x0 + 8, x1 - 6, 11):
            for _ in range(2):
                out.append((x + rng.normal(0, 4), edge(x) - 6 + abs(rng.normal(0, 17)), rng.uniform(9, 14)))
    for x, far in STRANDS:
        for y in np.arange(12, far, 17):
            out.append((x + 7 * np.sin(y / 21 + x) + rng.normal(0, 2), edge(x) + y, 13 - 6 * y / far))
    return [(x, min(y, lowest(x) - r), r) for x, y, r in out]


def sketched(ivy=True):
    """The finished room with magenta walls, with or without the sketch of the ivy."""
    room = pic("restored")
    stone = wall(cold_room(room, pic("ruined")), False)[..., None]
    im = Image.fromarray((room * (1 - stone) + np.float32(PINK) * stone).round().astype("uint8"))
    d = ImageDraw.Draw(im)
    for x0, y0, x1, y1 in HOLES:
        d.rectangle((x0, y0, x1, y1), fill=(38, 38, 44))
    d.rectangle(WALL_SPOT, fill=(120, 116, 110), outline=(20, 18, 18), width=5)
    if ivy:
        with open(ART + "cursed-tome/room.json", encoding="utf8") as f:
            x, y, w, h = (round(v / 100 * N) for v in json.load(f)["room"]["figures"]["gramophone"])
        thing = Image.open(ART + "cursed-tome/export/gramophone.webp").convert("RGBA").resize((w, h), Image.LANCZOS)
        im.paste(thing, (x, y), thing)
        for x, far in STRANDS:
            d.line([(x + 7 * np.sin(y / 21 + x), edge(x) + y) for y in range(0, far, 6)], fill=(60, 48, 34), width=4)
        for x, y, r in leaves():
            d.regular_polygon((x, y, r), 5, rotation=int(x * 7) % 72, fill=(62, 92, 52), outline=(16, 20, 14))
    return im.crop(PART)


def plan():
    im = sketched()
    im.resize((im.width * 3 // 2, im.height * 3 // 2), Image.LANCZOS).save(DIR + "plan-ivy.png")
    Image.open(ART + "source/plants/plants-1.png").convert("RGB").crop((780, 1030, 1010, 1505)).save(DIR + "style-ivy.png")  # one strand of the Heart's ivy


def ivy():
    """The ivy at one px for one room px, and its shadow on the wall at half a px; their corner lies at PART. Cut at S px."""
    size = ((PART[2] - PART[0]) * S, (PART[3] - PART[1]) * S)
    fig = np.asarray(Image.open(DIR + "ivy-1.png").convert("RGB").resize(size, Image.LANCZOS), np.float32)
    bare = np.asarray(sketched(ivy=False).resize(size, Image.LANCZOS), np.float32)
    near = np.zeros(size[::-1], "uint8")
    for x, y, r in leaves():
        cv2.circle(near, (round((x - PART[0]) * S), round((y - PART[1]) * S)), round((r + 17) * S), 1, -1)
    for x, far in STRANDS:  # the curled tips
        cv2.circle(near, (round((x - PART[0]) * S), round((edge(x) + far - PART[1]) * S)), 52 * S, 1, -1)
    pinkness = lambda a: (np.minimum(a[..., 0], a[..., 2]) - a[..., 1]) / 255
    for x0, y0, x1, y1 in (WALL_SPOT, GRAMOPHONE):  # the plan's own panel and gramophone are no ivy
        near[(y0 - PART[1]) * S:(y1 - PART[1]) * S, (x0 - PART[0]) * S:(x1 - PART[0]) * S] = 0
    # On the magenta wall the color says what is ivy; on the wood, what differs from the room without it.
    key = 1 - np.clip((pinkness(fig) - .12) / .58, 0, 1)
    on_wall = cv2.erode((pinkness(bare) > .9).astype("uint8"), np.ones((7, 7), "uint8")) > 0
    green = low(fig[..., 1] - np.maximum(fig[..., 0] * .93, fig[..., 2]), 1) - low(bare[..., 1] - np.maximum(bare[..., 0] * .93, bare[..., 2]), 1)
    leaf = ((np.abs(low(fig, 1.2) - low(bare, 1.2)).max(2) > 26) & (green > 3)).astype("uint8")
    leaf = cv2.morphologyEx(leaf, cv2.MORPH_CLOSE, np.ones((5, 5), "uint8"))
    leaf = cv2.dilate(leaf, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))  # with its ink
    alpha = np.where(on_wall, key, low(leaf.astype(np.float32), .8) * key) * near
    count, lab, stats, _ = cv2.connectedComponentsWithStats((alpha > .3).astype("uint8"))
    small = np.flatnonzero(stats[:, 4] < 90 * S * S)
    alpha[np.isin(lab, small[small > 0])] = 0
    rgb = (fig - (1 - key[..., None]) * np.float32(PINK)) / np.maximum(key[..., None], .05)
    for c in (0, 2):  # no pink left in a leaf's edge; a withered leaf may be red, never blue
        rgb[..., c] = np.where(rgb[..., 2] > rgb[..., 1] + 4, np.minimum(rgb[..., c], rgb[..., 1] + 4), rgb[..., c])
    rgb = (rgb * .88 + rgb.mean(2, keepdims=True) * .12) * TONE
    shade = np.roll(alpha, (9 * S, 7 * S), (0, 1))  # the light comes from the upper left
    shade = np.maximum(low(shade, 4 * S) * .42, low(alpha, 2 * S) * .22)
    # Saved as fine as the room's layers; the shadow is soft, so half of that is enough.
    small = lambda im, by: cv2.resize(im, None, fx=1 / by, fy=1 / by, interpolation=cv2.INTER_AREA)
    a = small(alpha, S)
    return small(rgb.clip(0, 255) * alpha[..., None], S) / np.maximum(a, 1e-3)[..., None], a, small(shade, S * 2)


if __name__ == "__main__":
    plan()
