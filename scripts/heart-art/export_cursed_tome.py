"""The Cursed Tome in layers and masks: the files of assets/images/cursed-tome/v1/, and the JSON of the room. No AI here.

  python <checkout>/scripts/heart-art/export_cursed_tome.py            # cursed-tome/export/, and cursed-tome/room.json
  python <checkout>/scripts/heart-art/export_cursed_tome.py 1.30       # the same with the angel's stone so many times lighter

Run from the main checkout's root, after ruin_cursed_tome.py. Needs numpy, pillow and opencv-python-headless.
What is under the colors (`stack`) has every candle out. Flames and candlelight are layers of their own over the colors.
"""
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from cut_cursed_tome import BOOKCASE, CABINET, CROWN, DOOR, FLAMES, N, OWNS, ROBE, SCONCE, SCONCE_RIGHT, SIZE, STAFF, VAULT, WINDOW, black_wick, changed, cold_room, dim, grown, low, pic, soft, wall
from finish_cursed_tome import DIR, HEXAGON, mask
from ivy_cursed_tome import PART as IVY, ivy
from ruin_cursed_tome import ART, CANDLES, CHAIR, GLASS, HEAPS, STATUE, V, WEB_BOXES
from ruin_cursed_tome import low as low64
from try_cursed_tome import ON_FLOOR, THINGS, WINDOW as GLASS_PART, angel_layers, keyed

OUT = ART + "cursed-tome/export/"
PIECES = ART + "cursed-tome/pieces/"
ANGEL = 1.5  # how many times lighter the angel's stone is than it was drawn; its ink stays
WALL_COLORS = {"tome-walls-light-grey": "#867d74", "tome-walls-dark-grey": "#4a4a4a", "tome-walls-red": "#7a3730", "tome-walls-wine": "#4d3131"}
TONES = {"deep": "#4f3024", "umber": "#6f4530", "brown": "#8f5c3e", "tan": "#ad774f", "honey": "#c9946a", "fair": "#e6b996"}  # the Heart's
STACK = ["ruined", "shell", "window", "cabinet", "bookcase", "statue", "chair", "vault", "full", "window-stained"]
OVER = ["statue-angel", "clutter", "glow", "glow-furniture"]
REPAIRED = ["window", "cabinet", "bookcase", "statue", "chair"]
# Only these change the outline of the wall: its holes, the cabinet's open door, the statue's staff.
MASKED = ["shell", "cabinet", "statue"]
OVERLAP = 12  # px of the room; at 390 px a px on the screen is five of them
PALE_STROKE = (1332, 672, 1341, 730)  # beside the right sconce's plate, on the wood of the pillar
FLOOR_STACK = [(425, 1470), (560, 1470), (700, 1600), (700, 1740), (600, 1745), (425, 1640)]

# The reader in reader-1.png, seen at 1000 px: a loose outline (the exact edge comes from the comparison), and the skin.
READER = [(432, 196), (478, 188), (520, 200), (545, 250), (548, 300), (560, 330), (556, 352), (585, 380), (612, 382), (614, 420), (606, 450), (645, 505), (640, 528), (612, 524), (640, 600), (636, 622), (612, 640), (604, 656), (604, 690), (624, 735), (622, 754), (592, 760), (594, 774), (570, 784), (530, 772), (514, 740), (508, 672),
          (490, 662), (440, 652), (408, 636), (414, 575), (388, 578), (358, 550), (360, 520), (372, 440), (368, 400), (394, 345), (384, 320), (412, 290), (430, 250)]
FACE = [(470, 262), (500, 246), (528, 268), (532, 296), (520, 316), (498, 318), (478, 300)]
HANDS = [[(436, 428), (504, 430), (506, 462), (482, 472), (446, 470)], [(566, 414), (604, 414), (606, 448), (574, 456)]]


def rows():
    return np.arange(N, dtype=np.float32)[:, None]


def over(under, layer):
    rgb, a = layer
    return under * (1 - a[..., None]) + rgb * a[..., None]


def light(lit, dark):
    """What light adds, as a color and the least opacity that gives it (as in export_atmospheres.py)."""
    gain = np.clip(lit - dark, 0, None)
    alpha = np.clip((gain / (256 - dark)).max(2) * 1.1, 0, 1)
    return np.clip(dark + gain / np.maximum(alpha, .02)[..., None], 0, 255), alpha


def repairs(room, ruin, cold):
    """The layers under the colors. Each holds what its step changes and nothing else, so it meets the ruin where both are alike."""
    new = changed(cold, ruin)
    vault = soft(*OWNS["vault"], by=.8)
    own = {name: grown(*OWNS[name], by=5) * (1 - vault) for name in REPAIRED}
    own["cabinet"] *= 1 - own["statue"]
    own["chair"] *= 1 - own["statue"]
    whole = {"window": soft(WINDOW, by=.8), "cabinet": soft(CABINET, by=.8), "bookcase": soft(BOOKCASE, by=.8), "statue": soft(ROBE, STAFF, by=.8), "chair": own["chair"]}
    out = {name: (cold, np.maximum(new, whole[name]) * own[name]) for name in REPAIRED}
    fine = np.abs(low(cold, .8) - low(ruin, .8)).max(2)  # hairline cracks are too thin for `changed`
    _, lab, stats, _ = cv2.connectedComponentsWithStats((low(fine, .8) > 5).astype("uint8"))
    long = np.maximum(stats[:, 2], stats[:, 3]) >= 14
    long[0] = False
    new = np.maximum(new, low(cv2.dilate(long[lab].astype("uint8"), np.ones((9, 9), "uint8")).astype(np.float32), 1.5))
    rest = 1 - np.maximum.reduce([*own.values(), vault, grown(FLOOR_STACK, by=1)])
    inside = soft([(1024 + (x - 1024) * .985, 1024 + (y - 1024) * .985) for x, y in HEXAGON], by=2)
    out["shell"] = (cold, np.maximum(new, soft(DOOR, by=.8)) * rest * inside)
    out["vault"] = (room, vault)
    return out


def no_rim(im, walls):
    """The wall right up to the ink of the sconces and the crown, and no pale rim painted around them: on red stone both would show."""
    gray, near = im.mean(2), grown(SCONCE, SCONCE_RIGHT, CROWN, by=9, blur=0.5) > .5
    wall_like, reached = near & (gray > 95), (walls > .5).astype("uint8")
    for _ in range(12):  # from the wall inwards, stopped by ink
        reached |= (cv2.dilate(reached, np.ones((3, 3), "uint8")) > 0) & wall_like
    walls = np.maximum(walls, cv2.GaussianBlur((reached * near).astype(np.float32), (0, 0), .7) * near)
    far = walls * ~near * (gray > 70)
    most = low(gray * far, 14) / (low(far, 14) + .001) * 1.03
    band = grown(SCONCE, SCONCE_RIGHT, CROWN, by=9, blur=2) * walls * (low(far, 14) > .02)
    im = im * (1 - band * (1 - np.clip(most / np.maximum(gray, 1), 0, 1)))[..., None]
    x0, y0, x1, y1 = PALE_STROKE
    part = im[y0:y1, x0:x1]
    im[y0:y1, x0:x1] = part * np.clip(72 / np.maximum(part.mean(2), 1), 0, 1)[..., None]
    return im, walls


def stained(room, ruin):
    small = Image.new("RGB", SIZE)
    small.paste(Image.open(DIR + "glass-1.png").convert("RGB").resize((GLASS[2] - GLASS[0],) * 2, Image.LANCZOS), GLASS[:2])
    return np.asarray(small, np.float32) * dim(room, ruin), soft(GLASS_PART, by=2)


def lighter(rgb, times):
    """Lighter stone, dark ink: the gain grows from none at ink to all of it at the stone's own gray, and bends off before white."""
    gray = rgb.mean(2, keepdims=True)
    u = np.clip((gray - 26) / 44, 0, 1)
    out = rgb * (1 + (times - 1) * u * u * (3 - 2 * u))
    return np.where(out > 175, 175 + 60 * np.tanh((out - 175) / 60), out)


def angel(room, ruin, cold, times=ANGEL):
    """The bought statue with its shadow on the wall, over the warden. The two candles before it are out, like the warden's."""
    fig, shade = angel_layers(Image.fromarray(room.astype("uint8")))
    x0, y0, x1, y1 = STATUE
    a, rgb = np.zeros(SIZE, np.float32), np.zeros((N, N, 3), np.float32)
    a[y0:y1, x0:x1] = fig[..., 3]
    rgb[y0:y1, x0:x1] = fig[..., :3] / np.maximum(fig[..., 3:], .02)
    rgb *= dim(room, ruin)
    yy, xx = np.mgrid[:N, :N].astype(np.float32)
    flames = FLAMES["glow-furniture"][7:9]
    for x, y, _ in flames:  # drawn in candlelight: gray again near the flames
        near = np.exp(-(((xx - x) / 26) ** 2 + ((yy - y + 8) / 30) ** 2))[..., None]
        rgb += (rgb.mean(2, keepdims=True) * .88 - rgb) * near * .8
    for x, y, high in flames:  # the robe where the flame was
        x0, y0, x1, y1 = x - 40, y - 60, x + 40, y + 12
        flame = np.zeros(SIZE, "uint8")
        cv2.ellipse(flame, (x, y - high // 2 + 2), (5, high // 2 + 2), 0, 0, 360, 255, -1)
        rgb[y0:y1, x0:x1] = cv2.inpaint(rgb[y0:y1, x0:x1].clip(0, 255).astype("uint8"), flame[y0:y1, x0:x1], 5, cv2.INPAINT_TELEA)
    rgb = lighter(rgb, times)
    for x, y, _ in flames:
        black_wick(rgb, x, y)
    shadow = np.zeros(SIZE, np.float32)
    shadow[STATUE[1]:STATUE[3], STATUE[0]:STATUE[2]] = shade
    alpha = a + shadow * (1 - a)
    rgb = rgb * (a / np.maximum(alpha, 1e-4))[..., None]
    candle = np.maximum(soft(CANDLES[0], by=.7) * (rows() > 1187), soft(CANDLES[1], by=.7) * (rows() > 1212))
    return rgb * (1 - candle[..., None]) + cold * candle[..., None], np.maximum(alpha, candle)


def clutter(ruin):
    """The heaps where they differ from the ruin, and the webs as pale threads."""
    full, webs = pic("cluttered"), pic("webs-1")
    heaps = soft(*[[(x * V, y * V) for x, y in p] for p in HEAPS], by=3) * changed(full, ruin, least=7, faint=4, grow=5)
    more = webs.mean(2) - ruin.mean(2)
    more -= low64(more, 40)
    more = low(more, .7)  # smooth threads
    zone = soft(*[[(x0 * V, y0 * V), (x1 * V, y0 * V), (x1 * V, y1 * V), (x0 * V, y1 * V)] for x0, y0, x1, y1 in WEB_BOXES], by=2)
    thread = np.clip((more - 6) / 42, 0, .85) * zone * (1 - heaps)
    alpha = np.maximum(heaps, thread)
    part = (thread / np.maximum(thread + heaps, 1e-4))[..., None]
    return full * (1 - part) + np.array([206, 207, 204], np.float32) * part, alpha


def glows(room, cold):
    """Candlelight outside the vault's own picture, shared out between the vault's candles and those on the furniture."""
    yy, xx = np.mgrid[:N, :N].astype(np.float32)
    blob = lambda x, y, s: np.exp(-((xx - x) ** 2 + (yy - y) ** 2) / (2 * s * s))
    open_ = 1 - grown(*OWNS["vault"], by=1, blur=1)
    even = lambda im, s: low(im * open_[..., None], s) / (low(open_, s) + .01)[..., None]
    wide_lit, wide_dark = even(room, 9), even(cold, 9)
    wide_lit = wide_dark + np.clip(wide_lit - wide_dark - 2.5, 0, None)
    reach = {"glow": blob(1024, 1080, 210) + blob(742, 640, 95) + blob(1303, 640, 95), "glow-furniture": sum(blob(x, y - 14, 42) for x, y, _ in FLAMES["glow-furniture"])}
    near_rgb, bright = light(room, cold)
    out = {}
    for name, flames in FLAMES.items():
        share = reach[name] / (sum(reach.values()) + .02) * open_
        rgb, alpha = light(wide_dark + (wide_lit - wide_dark) * share[..., None], wide_dark)
        close, flame = np.zeros(SIZE, np.float32), np.zeros(SIZE, np.float32)
        for x, y, high in flames:
            here = np.s_[y - 90:y + 70, x - 70:x + 70]
            close[here] = np.maximum(close[here], np.exp(-(((xx[here] - x) / 15) ** 2 + ((yy[here] - y + high * .3) / 22) ** 2) ** 2))
            tip = Image.new("L", (140, 160))
            ImageDraw.Draw(tip).polygon([(70 + dx, 90 + dy) for dx, dy in ((0, -high - 2), (4, -high * .55), (5, -high * .25), (2, -1), (-2, -1), (-5, -high * .25), (-4, -high * .55))], fill=255)
            flame[here] = np.maximum(flame[here], np.asarray(tip.filter(ImageFilter.GaussianBlur(1)), np.float32) / 255)
        flame *= np.clip((room[..., 0] - 105) / 60, 0, 1)
        near = bright * close
        total = np.maximum(alpha, near)
        rgb = np.where((near > alpha)[..., None], near_rgb, rgb)
        out[name] = (rgb * (1 - flame[..., None]) + room * flame[..., None], np.maximum(total, flame) * open_)
    return out


def stone_masks(whole, broken, layers):
    """`stone-walls` is wall whatever has been repaired. Each piece adds the rest, once for the ruin and once for the repaired picture."""
    near = cv2.dilate((np.maximum.reduce([layers[p][1] for p in MASKED]) > .02).astype("uint8"), np.ones((25, 25), "uint8"))
    whole = np.where(near > 0, whole, broken)
    always = np.minimum(whole, broken)
    out = {"stone-walls": always}
    for piece in MASKED:
        mine = layers[piece][1] > .02
        mine = cv2.dilate(mine.astype("uint8"), np.ones((21, 21), "uint8")) > 0
        for others in MASKED:  # each px belongs to one piece: the one that covers it most
            if others != piece:
                mine &= ~((layers[others][1] > layers[piece][1]) & (layers[others][1] > .02))
        for name, target in ((f"stone-{piece}", whole), (f"stone-{piece}-ruined", broken)):
            add = (target - always) / np.maximum(1 - always, .02) * mine
            add = np.where(add > .06, add, 0)
            # The browser scales and places each mask on its own, so they must overlap where both are wall, or a line shows between them.
            around = cv2.dilate((add > .5).astype("uint8"), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * OVERLAP + 1,) * 2)) > 0
            out[name] = np.where(around & (target > .98), 1, add)
    return out


def stone_colors(cold, wall_part):
    """What the two flat colors must be for lit stone to take on each wall color."""
    lit = float(np.percentile(cold.mean(2)[wall_part > .95], 75))
    out = {}
    for name, color in WALL_COLORS.items():
        g = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)]) / lit
        code = lambda v: "#" + "".join(f"{round(float(c) * 255):02x}" for c in v)
        out[name] = {"swatch": color, "stone": {"dodge": code(1 - 1 / np.maximum(g, 1)), "multiply": code(np.minimum(g, 1))}}
    return out, lit


def painted(under, part, stone):
    """As the page paints a stone color: color-dodge, then multiply, each cut by the mask."""
    m = part[..., None]
    rgb = lambda c: np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
    dodged = np.minimum(under / np.maximum(1 - rgb(stone["dodge"]), 1e-3), 255)
    under = under * (1 - m) + dodged * m
    return under * (1 - m) + under * rgb(stone["multiply"]) * m


def showing(done, bought=()):
    """The layers that a room with these steps done shows, as in the plan's table."""
    d, r, v = (s in done for s in ("declutter", "repair", "seal"))
    names = {"ruined"} | ({"shell"} if d else set()) | (set(REPAIRED) if r else set()) | ({"vault"} if v else set()) | ({"full"} if d and r and v else set())
    names |= {"clutter"} if not d else set()
    names |= ({"glow"} if v else set()) | ({"glow-furniture"} if v and r else set())
    return names | ({b for b in bought} if r else set())


def together(layers, masks, done, stone=None, bought=()):
    """One picture of the room, stacked as the page stacks it."""
    names = showing(done, bought)
    out = np.zeros((N, N, 3), np.float32)
    for name in STACK:
        if name in names:
            out = over(out, layers[name])
    if stone:
        part = np.zeros(SIZE, np.float32)
        for name in ["stone-walls"] + [f"stone-{p}" + ("" if p in names else "-ruined") for p in MASKED]:
            part = part + masks[name] * (1 - part)
        out = painted(out, part, stone)
    for name in OVER:
        if name in names:
            out = over(out, layers[name])
    return out


def build(times=ANGEL):
    room, ruin = pic("restored"), pic("ruined")
    cold = cold_room(room, ruin)
    with ThreadPoolExecutor(2) as pool:
        walls = list(pool.map(wall, (cold, ruin), (False, True)))
    (cold, whole), (ruin, broken) = no_rim(cold, walls[0]), no_rim(ruin, walls[1])
    walls = whole, broken
    layers = {"ruined": (ruin, np.ones(SIZE, np.float32))} | repairs(room, ruin, cold)
    done = ruin
    for name in ["shell", *REPAIRED, "vault"]:
        done = over(done, layers[name])
    layers["full"] = (done, np.ones(SIZE, np.float32))
    with ThreadPoolExecutor(4) as pool:
        jobs = [pool.submit(stained, room, ruin), pool.submit(angel, room, ruin, cold, times), pool.submit(clutter, ruin),
                pool.submit(glows, room, over(cold, layers["vault"])), pool.submit(stone_masks, *walls, dict(layers))]
        layers["window-stained"], layers["statue-angel"], layers["clutter"], light_layers, masks = (j.result() for j in jobs)
    layers |= light_layers
    return layers, masks, *stone_colors(done, masks["stone-walls"])


def box_of(alpha, least=.012):
    ys, xs = np.where(alpha > least)
    x0, y0, x1, y1 = max(int(xs.min()) - 2, 0), max(int(ys.min()) - 2, 0), min(int(xs.max()) + 3, N), min(int(ys.max()) + 3, N)
    return x0, y0, x1, y1


def percent(box):
    x0, y0, x1, y1 = box
    return [round(v / N * 100, 3) for v in (x0, y0, x1 - x0, y1 - y0)]


def save(name, rgb, alpha, quality=86, to=None):
    box = box_of(alpha)
    x0, y0, x1, y1 = box
    a = np.where(alpha > .012, alpha, 0)
    im = Image.fromarray(np.dstack([rgb.clip(0, 255), a.clip(0, 1) * 255]).round().astype("uint8")[y0:y1, x0:x1])
    im.save(f"{to or OUT}{name}.webp", quality=quality, method=6, alpha_quality=90)
    return percent(box)


def cutout(name, rgb, alpha, origin, scale, quality=86, to=None, edge=90):
    """A figure drawn larger than the room: `scale` of its px are one room px, and its corner lies at `origin`."""
    x0, y0, x1, y1 = box_of(alpha)
    x1, y1 = min(x1, alpha.shape[1]), min(y1, alpha.shape[0])
    a = np.where(alpha > .012, alpha, 0)
    im = Image.fromarray(np.dstack([rgb.clip(0, 255), a.clip(0, 1) * 255]).round().astype("uint8")[y0:y1, x0:x1])
    im.save(f"{to or OUT}{name}.webp", quality=quality, method=6, alpha_quality=edge)
    return [round(v / N * 100, 3) for v in (origin[0] + x0 / scale, origin[1] + y0 / scale, (x1 - x0) / scale, (y1 - y0) / scale)]


def filled(m, at):
    """The piece of a mask that holds the point, with its holes closed."""
    _, lab = cv2.connectedComponents(m.astype("uint8"))
    edges, _ = cv2.findContours((lab == lab[at[1], at[0]]).astype("uint8"), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    return cv2.drawContours(np.zeros(m.shape, "uint8"), edges, -1, 1, -1)


def reader_parts(room):
    """The reader, the shadow and the skin, at two px for one room px. Whatever differs from the empty chair is the reader."""
    w, k = 2 * (CHAIR[2] - CHAIR[0]), 1.2
    size = lambda im: np.asarray(im.resize((w, w), Image.LANCZOS), np.float32)
    fig = size(Image.open(DIR + "reader-1.png").convert("RGB"))
    base = size(Image.fromarray(room.astype("uint8")).crop(CHAIR))
    shape = lambda polys, by=0: np.asarray(mask((w, w), *[[(x * k, y * k) for x, y in p] for p in polys], soft=by), np.float32) / 255
    diff = np.abs(low(fig, 1.2) - low(base, 1.2)).max(2)
    raw = ((diff > 20) & (shape([READER]) > 0)).astype("uint8")
    raw = cv2.morphologyEx(raw, cv2.MORPH_CLOSE, np.ones((7, 7), "uint8"))
    m = filled(raw, (round(500 * k), round(560 * k)))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    # The edge runs through the ink, so a soft px of it brings no chair along.
    alpha = low((low(m.astype(np.float32), 1.5) > .5).astype(np.float32), .8)
    dark = np.clip(1 - (low(fig.mean(2), 5) + 5) / (low(base.mean(2), 5) + 5), 0, .5)
    near = low(cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))).astype(np.float32), 9)
    lum = fig @ np.array([.3, .59, .11], np.float32)
    warm = np.clip((fig[..., 0] / (fig[..., 2] + 1) - 1.25) / .15, 0, 1)
    face, hands = shape([FACE]), shape(HANDS)
    skin = warm * (face * np.clip((lum - 45) / 25, 0, 1) + hands * np.clip((lum - 95) / 25, 0, 1)) * alpha
    skin = low(cv2.medianBlur((skin.clip(0, 1) * 255).astype("uint8"), 3).astype(np.float32) / 255, .7)
    ref = np.percentile(lum[(hands > 0) & (skin > .8)], 80)
    return fig, alpha, np.where(m > 0, .3, dark) * near, skin, lum / ref


def figures(room):
    places = {}
    fig, alpha, shade, skin, level = reader_parts(room)
    places["reader"] = cutout("reader", fig, alpha, CHAIR, 2)
    places["reader-shadow"] = cutout("reader-shadow", np.zeros_like(fig), shade, CHAIR, 2, quality=60)
    for tone, color in TONES.items():  # as in export_figures.py: shadows lose blue and green first, so they stay warm
        c = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
        rgb = c * (np.clip(level, 0, 1.12) ** .85)[..., None] ** np.array([.9, 1.08, 1.2], np.float32)
        places[f"skin-{tone}"] = cutout(f"skin-{tone}", rgb, skin, CHAIR, 2)
    return places


RISE = {"brazier": 12, "candle": 8, "cup": 7}  # how far the near edge of the foot lies below its middle


def thing_parts(name):
    """A fixed thing and its shadow on one canvas, two px for one room px, with the canvas's corner in the room."""
    file, part, high, (x, y) = THINGS[name]
    s, pad = 2, 170 if name == "brazier" else 40
    fig = keyed(file, part)
    fig = fig.resize((round(fig.width * high * s / fig.height), high * s), Image.LANCZOS)
    w, h = fig.width + 2 * pad * s, fig.height + 2 * pad * s
    a = np.zeros((h, w, 4), np.float32)
    a[pad * s:pad * s + fig.height, pad * s:pad * s + fig.width] = np.asarray(fig, np.float32)
    rgb, alpha = a[..., :3], a[..., 3] / 255
    shade = np.zeros((h, w), np.float32)
    fx, fy = w / 2, (pad + high - RISE.get(name, 0)) * s  # the foot on this canvas
    if name == "gramophone":  # on the wall, to the lower right
        shade = np.roll(alpha, (12 * s, 9 * s), (0, 1)) * .42
    else:
        cv2.ellipse(shade, (round(fx + fig.width * .04), round(fy + fig.width * .015)), (round(fig.width * .46), round(fig.width * .185)), 0, 0, 360, .43, -1)
    shade = low(shade, (5 if high > 100 else 2.5) * s)
    if name == "brazier":  # and warm light on the floor around it, not on the frame of the room
        yy, xx = np.mgrid[:h, :w].astype(np.float32) / s
        rx, ry = xx + x - fx / s, yy + y - fy / s
        floor = np.clip((1995 - np.abs(rx - 1024) * .572 - ry) / 6, 0, 1)
        glow = np.exp(-(((rx - x) / 72) ** 2 + ((ry - y + 14) / 46) ** 2)) * floor * .26
        out = alpha + glow * (1 - alpha)
        rgb = (rgb * alpha[..., None] + np.array([255, 150, 62], np.float32) * (glow * (1 - alpha))[..., None]) / np.maximum(out, 1e-4)[..., None]
        alpha = out
    return rgb, alpha, shade, (x - fx / s, y - fy / s), s


def things():
    places = {}
    for name in THINGS:
        rgb, alpha, shade, (ox, oy), s = thing_parts(name)
        file = "tea" if name == "cup" else name
        for part, picture in ((file, (rgb, alpha)), (file + "-shadow", (np.zeros_like(rgb), shade))):
            places[part] = cutout(part, *picture, (ox, oy), s, quality=60 if "shadow" in part else 86)
            if name in ON_FLOOR:  # the same file, lying lower until the furniture is repaired
                dx, dy = (a - b for a, b in zip(ON_FLOOR[name], THINGS[name][3]))
                left, top, width, height = places[part]
                there = part.replace(file, file + "-floor", 1)
                places[there] = [round(left + dx / N * 100, 3), round(top + dy / N * 100, 3), width, height]
    rgb, alpha, shade = ivy()
    places["nature"] = cutout("nature", rgb, alpha, IVY, 1, quality=76, edge=60)
    places["nature-shadow"] = cutout("nature-shadow", np.zeros((*shade.shape, 3), np.float32), shade, IVY, .5, quality=60, edge=60)
    return places


# The Heart's cleaning things for a floor spot: picture, shadow, how the shadow lies to it (room px), size in the room, and the foot in the picture.
FLOOR_PIECES = {
    "the-excavation": (ART + "hall-v2/excavation.webp", ART + "hall-v2/excavation-shadow.webp", (253 / 135.5, 35.102 - 35.678, 47.302 - 47.799), .85, (.60, .86)),
}


def floor_pieces():
    """Piece and shadow in one box, exactly twice as large as shown, as displayPieces.json wants them."""
    os.makedirs(PIECES, exist_ok=True)
    out = {}
    for name, (file, shadow, (per, dx, dy), size, (fx, fy)) in FLOOR_PIECES.items():
        fig, shade = (Image.open(f).convert("RGBA") for f in (file, shadow))
        k = 2 * size / per  # saved px for one px of the picture
        sx, sy = round(dx / 100 * N * size * 2), round(dy / 100 * N * size * 2)
        grow = lambda im: im.convert("RGBa").resize((round(im.width * k), round(im.height * k)), Image.LANCZOS).convert("RGBA")
        fig, shade = grow(fig), grow(shade)
        left, top = max(-sx, 0), max(-sy, 0)
        w, h = max(left + fig.width, left + sx + shade.width), max(top + fig.height, top + sy + shade.height)
        w, h = w + w % 2, h + h % 2
        for part, im, at in ((name, fig, (left, top)), (name + "-shadow", shade, (left + sx, top + sy))):
            canvas = Image.new("RGBA", (w, h))
            canvas.paste(im, at)
            canvas.save(f"{PIECES}{part}.webp", quality=86, method=6)
        out[name] = {"buff": name, "kind": "floor", "size": [w // 2, h // 2], "foot": [round((left + fx * fig.width) / 2, 1), round((top + fy * fig.height) / 2, 1)]}
    return out


DECLUTTER, REPAIR, SEAL = "declutter-cursed-tome", "repair-cursed-tome", "seal-cursed-vault"
WALLS, STATUES, WINDOWS = "tome-walls", "tome-statue", "tome-window"
SPOTS = [("floor-1", "Beside the chair", (1264, 1518), (208, 211)), ("floor-2", "Behind the tea table", (684, 1454), (170, 237)), ("floor-3", "Before the bookcase", (1505, 1579), (223, 253)),
         ("floor-4", "Before the rug", (822, 1815), (223, 229)), ("wall-1", "Above the door", (366, 717), (201, 297))]
# What a step's button points at, in room px.
FLOOR = [(131, 1482), (500, 1272), (786, 1126), (1263, 1126), (1914, 1481), (1024, 1996)]
RIGHT_SIDE = [(1364, 850), (1395, 845), (1500, 868), (1556, 820), (1571, 772), (1640, 766), (1750, 815), (1850, 868), (1888, 938), (1884, 1462), (1825, 1500), (1560, 1350), (1433, 1345), (1314, 1275), (1314, 1195), (1364, 1168)]


def view(points):
    return " ".join(f"{x / 3.2:.1f},{y / 3.2:.1f}" for x, y in points)


def lit_place(name, floor=False):
    """Where a thing's fire, steam or horn is, in the 640 units of the scene."""
    x, y = ON_FLOOR[name] if floor else THINGS[name][3]
    dx, dy = {"brazier": (0, -148), "candle": (0, -48), "cup": (2, -38), "gramophone": (-66, -172)}[name]
    return [round((x + dx) / 3.2), round((y + dy) / 3.2)]


def room_json(boxes, places, mask_box):
    """assets/data/cursedTomeRoom.json as Task 4 needs it."""
    reader = [{"id": "reader", "files": ["reader-shadow", "reader"]}]
    for tone in TONES:
        reader.append({"id": f"skin-{tone}", "files": [f"skin-{tone}"], "needs": "reader", "skin": tone} | ({} if tone == "brown" else {"standIn": "skin-brown"}))
    pair = lambda name, buff, **more: {"id": name, "files": [f"{name}-shadow", name], "buff": buff} | more
    spot = lambda name: {"id": name, "spot": True}
    before, after = {"shows": {"none": [REPAIR]}}, {"shows": {"all": [REPAIR]}}
    ember = lambda at, rx, ry: {"embers": [[*at, rx, ry]]}
    return {
        "key": "4", "section": "cursed-tome", "name": "The Cursed Tome", "themes": ["dark"], "imageBase": "assets/images/cursed-tome/v1/",
        "stack": STACK, "over": OVER,
        "shows": {"shell": {"all": [DECLUTTER]}} | {name: {"all": [REPAIR]} for name in REPAIRED} | {
            "vault": {"all": [SEAL]}, "full": {"atLeast": 3}, "window-stained": {"all": [REPAIR], "choice": [WINDOWS, "tome-window-stained"]},
            "statue-angel": {"all": [REPAIR], "choice": [STATUES, "tome-statue-angel"]}, "clutter": {"none": [DECLUTTER]}, "glow": {"all": [SEAL]}, "glow-furniture": {"all": [SEAL, REPAIR]}},
        "layers": boxes, "figures": places, "sameFile": {name: name.replace("-floor", "") for name in places if "-floor" in name},
        "objects": [pair("nature", "the-soaking-in-nature"), spot("wall-1"), pair("gramophone", "the-soundscape-spire"), spot("floor-2"), *reader, pair("candle", "the-candlight-study", **after), pair("tea", "the-herbalists-nook", **after), spot("floor-1"),
                    *({"id": f"{n}-floor", "files": [f"{n}-floor-shadow", f"{n}-floor"], "buff": b} | before for n, b in (("candle", "the-candlight-study"), ("tea", "the-herbalists-nook"))),
                    spot("floor-3"), pair("brazier", "the-cozy-hearth"), spot("floor-4")],
        "tints": {WALLS: {"blend": "stone", "always": "stone-walls", "maskPrefix": "stone-", "pieces": MASKED}}, "masks": {"stone-walls": mask_box},
        "effects": {"brazier": {"embers": [[*lit_place("brazier"), 22, 20]]}, "candle": ember(lit_place("candle"), 14, 14), "candle-floor": ember(lit_place("candle", True), 14, 14),
                    "tea": {"steam": lit_place("cup")}, "tea-floor": {"steam": lit_place("cup", True)}, "gramophone": {"notes": lit_place("gramophone"), "scale": .8}},
        "glows": {"vault": [320, 338, 52]},
        "cameras": {"room": [320, 320, 1], "reading": [320, 400, 1.7], "chamber": [320, 380, 1.3], "vault": [320, 232, 2.2]}, "readingCamera": "reading", "lights": None, "without": ["head-in-the-clouds"],
        "spots": [{"id": i, "kind": i.split("-")[0], "name": name, "foot": list(foot), "scale": 1, "flip": i == "floor-2", "free": list(free)} for i, name, foot, free in SPOTS],
        "palette": {"accent": "#c98a7c", "edge": "#b07468", "panel": "#211f20", "border": "#4a4a4a", "text": "#d8d2c8", "bright": "#efe7da", "muted": "#aaa29a", "back": "#10151d"},
        "projects": {DECLUTTER: {"camera": "chamber", "pin": [325, 578], "outline": view(FLOOR)}, REPAIR: {"camera": "chamber", "pin": [505, 372], "outline": view(RIGHT_SIDE)},
                     SEAL: {"camera": "vault", "pin": [320, 150], "outline": view(VAULT[::3])}},
    }


def decor_json(colors):
    """The room's three groups for decorConfig.js."""
    names = {"tome-walls-light-grey": "Light grey", "tome-walls-dark-grey": "Dark grey", "tome-walls-red": "Red", "tome-walls-wine": "Wine"}
    needs = {"room": "4", "swaps": True, "camera": "chamber", "needs": {"project": REPAIR}}
    return [{"id": WALLS, "room": "4", "name": "Stone", "original": {"name": "Painted stone", "swatch": "#6b6258"}, "items": [{"id": i, "name": names[i], "price": 60} | c for i, c in colors.items()]},
            {"id": STATUES, "name": "Statue"} | needs | {"lockedText": "Repair the furniture to choose the statue.", "original": {"name": "The hooded warden", "swatch": "#4a4a4a"},
                                                         "items": [{"id": "tome-statue-angel", "name": "The weeping angel", "price": 80, "swatch": "#8f8d86"}]},
            {"id": WINDOWS, "name": "Window"} | needs | {"lockedText": "Repair the furniture to choose the window.", "original": {"name": "Leaded glass", "swatch": "#9fb4c0"},
                                                         "items": [{"id": "tome-window-stained", "name": "Stained glass", "price": 80, "swatch": "#8e2b3a"}]}]


def flicker(layers):
    """How far `full` as saved lies from the three steps laid over one another as saved: what blinks when it appears."""
    size = lambda name: np.asarray(Image.open(f"{OUT}dark-{name}.webp").convert("RGBA"), np.float32)
    out = size("ruined")[..., :3]
    for name in ["shell", *REPAIRED, "vault"]:
        x, y = (round(v / 100 * N) for v in layers[name][:2])
        part = size(name)
        h, w = part.shape[:2]
        a = part[..., 3:] / 255
        out[y:y + h, x:x + w] = out[y:y + h, x:x + w] * (1 - a) + part[..., :3] * a
    d = np.abs(low(out, 1) - low(size("full")[..., :3], 1)).max(2)
    return float(d.mean()), float(np.percentile(d, 99.9)), float(d.max())


BUDGETS = {"ruined and full": (["dark-ruined", "dark-full"], 1200), "other layers": ([f"dark-{n}" for n in (STACK + OVER) if n not in ("ruined", "full")], 700), "masks": (["stone-*"], 200),
           "reader and skins": (["reader*", "skin-*"], 120), "fixed things": (["brazier*", "gramophone*", "candle*", "tea*", "nature*"], 160)}


def sizes():
    import glob
    total, good = 0, True
    for name, (files, most) in BUDGETS.items():
        kb = sum(os.path.getsize(f) for pattern in files for f in glob.glob(f"{OUT}{pattern}.webp")) / 1024
        total, good = total + kb, good and kb <= most
        print(f"{name:18} {kb:6.0f} KB of {most}")
    pieces = sum(os.path.getsize(f) for f in glob.glob(PIECES + "*.webp")) / 1024
    print(f"{'together':18} {total:6.0f} KB of 2458, {len(glob.glob(OUT + '*.webp'))} files; the floor piece {pieces:.0f} KB of 120")
    return good and total <= 2458 and pieces <= 120


def export(times=ANGEL):
    """All files, and cursed-tome/room.json: `room` is the room's data file, `decor` its groups, `pieces` one entry for displayPieces.json."""
    os.makedirs(OUT, exist_ok=True)
    layers, masks, colors, lit = build(times)
    with ThreadPoolExecutor(4) as pool:
        for name in ("ruined", "full"):
            pool.submit(Image.fromarray(layers[name][0].clip(0, 255).round().astype("uint8")).save, f"{OUT}dark-{name}.webp", quality=89, method=6)
        jobs = {name: pool.submit(save, f"dark-{name}", *layer, 80 if name == "clutter" else 86) for name, layer in layers.items() if name not in ("ruined", "full")}
    boxes = {name: job.result() for name, job in jobs.items()}
    mask_box = percent(box_of(masks["stone-walls"]))
    for name, m in masks.items():  # a piece's two masks lie in the box of its layer
        left, top, width, height = (round(v / 100 * N) for v in (mask_box if name == "stone-walls" else boxes[name.split("-")[1]]))
        a = (m[top:top + height, left:left + width].clip(0, 1) * 255).round().astype("uint8")
        Image.fromarray(np.dstack([np.zeros((*a.shape, 3), "uint8"), a])).save(f"{OUT}{name}.webp", quality=50, method=6, alpha_quality=80)
    places = figures(pic("restored")) | things()
    data = {"room": room_json(boxes, places, mask_box), "decor": decor_json(colors), "pieces": floor_pieces(), "lit": round(lit, 1)}
    with open(ART + "cursed-tome/room.json", "w", encoding="utf8", newline="\n") as f:
        json.dump(data, f, indent=1)
    return layers, masks, colors, data


if __name__ == "__main__":
    if len(sys.argv) > 2:
        sys.exit(__doc__)
    *_, data = export(float(sys.argv[1]) if sys.argv[1:] else ANGEL)
    print(json.dumps(data))
    mean, most, worst = flicker(data["room"]["layers"])
    print(f"full against the three steps: {mean:.2f} on average, {most:.1f} at 99.9 percent, {worst:.0f} at most, of 255")
    sys.exit(int(not sizes()))
