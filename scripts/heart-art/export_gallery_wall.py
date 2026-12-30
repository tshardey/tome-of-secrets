"""Take the mirror and the four frames off the Heart's walls, and cut the picture set hall-v2/. No AI.

  python <checkout>/scripts/heart-art/export_gallery_wall.py            pictures, layers and masks into hall-v2/, then the check
  python <checkout>/scripts/heart-art/export_gallery_wall.py --check    only the check; writes nothing

Run from the main checkout's root (needs numpy, pillow and opencv-python-headless). grand-dark-shell.png is the same hall
with bare walls, and its wallpaper lies exactly where the finished rooms have theirs. So the paper behind a frame is taken
from there and toned, spot by spot, like the paper around the frame. Every pixel outside the five places stays the same.

Reads source/ and hall/; writes hall-v2/ and source/gallery/, and changes no other folder.
"""
import os
import shutil
import sys
from concurrent.futures import ProcessPoolExecutor

import cv2
import numpy as np
from PIL import Image

import export_hall as H
import export_masks as M

ART = ".superpowers/heart-of-the-library/"
OLD, NEW, BARE = ART + "hall/", ART + "hall-v2/", ART + "source/gallery/"
N, K = H.N, H.K

# ---- What comes off, and what stands in front of it. Points in px of the room (2048), unless they come from export_masks.py ----

LEFT_WALL, RIGHT_PRINT = [M.MIRROR, *M.FRAMES[:3]], M.FRAMES[3]
BEADS = [(1442.3, 855.4), (1438.3, 866.2), (1432.3, 874.8), (1426.5, 882.9), (1420.9, 886.5), (1410.9, 893.1), (1400, 898.3)], [(1461.1, 850.8), (1468, 856.6), (1476.6, 858.5), (1483.8, 854.2), (1489.8, 844.1), (1493.4, 834), (1496.6, 821.7), (1499.7, 807.4), (1502.6, 797.1)], [(1452.6, 851.7), (1452.6, 862.3)]
DROPS = [(1452, 866, 895.5, 6.6), (1502, 811.5, 838.5, 5.9)]             # x, top, foot, half width
CHAIN = [(1410, 780), (1444, 824)]
STUB = [(1385, 841), (1410, 838), (1427, 834.5), (1428.5, 838), (1427, 840.5), (1431, 843), (1432, 847), (1435.5, 850.5), (1412, 860), (1385, 866)]   # the broken ring of the ruined lamp


RING_TOP = [(1404, 822), (1433, 822), (1433, 833), (1425, 835.5), (1411, 840), (1404, 841.5)]   # just above the ring, where the frame shows past its outline
BUST_EDGE = [(585, 925), (606, 925), (603, 960), (594, 990), (585, 990)]
BUST_SHADOW = [(566, 972), (606, 972), (606, 1040), (566, 1040)]   # cast on the wall by mirror and bust together, so it goes with the mirror
DARK = {"full": "hall-fireplace-clean", "rundown": "hall-fireplace-rundown", "unlit": "grand-dark-rundown"}


def area(*polys):
    return H.shape(*polys) > .5


def px(points):
    return [(x / K, y / K) for x, y in points]


def grown(m, left, up, right, down):
    """A shape made larger by so many px on each side."""
    k = np.ones((up + down + 1, left + right + 1), np.uint8)
    return cv2.dilate(m.astype(np.uint8), k, anchor=(right, down)) > 0


def places(kind):
    """Where the wall is made new: the frames, their ink and the shadows they cast."""
    right = grown(area(RIGHT_PRINT), 11, 5, 13, 10)
    return right if kind == "unlit" else right | grown(area(*LEFT_WALL[1:]), 14, 5, 6, 12) | grown(area(M.MIRROR), 14, 5, 8, 34) | area(px(BUST_SHADOW))   # the older picture has the doors at the left, and only its chandelier is used


def not_golden(name, limit):
    """1 where a picture is grey, 0 where it is as yellow as a frame or a print."""
    q = cv2.GaussianBlur(H.pic(name), (0, 0), .5)
    return ((limit + 6 - (q[..., 0] - q[..., 2])) / 12).clip(0, 1)


def lamp_in_front():
    """The chandelier's parts that hang in front of the print."""
    m = np.zeros((N, N), np.uint8)
    line = lambda pts, w: cv2.polylines(m, [np.int32(np.array(pts) * 16)], False, 255, w, cv2.LINE_AA, 4)
    dot = lambda x, y, rx, ry: cv2.ellipse(m, (round(x * 16), round(y * 16)), (round(rx * 16), round(ry * 16)), 0, 0, 360, 255, -1, cv2.LINE_AA, 4)
    for row in BEADS:
        line(row, 2)
        for x, y in row:
            dot(x, y, 4.4, 4.6)
    for x, top, foot, w in DROPS:
        dot(x, foot - 1.4 * w, w, 1.4 * w)
        cv2.fillPoly(m, [np.int32(np.array([(x, top), (x + w * .93, foot - 1.9 * w), (x - w * .93, foot - 1.9 * w)]) * 16)], 255, cv2.LINE_AA, 4)
    line([(1452.4, 842), (1452.4, 866)], 3)
    m = (m * not_golden(DARK["unlit"], 28)).astype(np.uint8)   # without candlelight the crystals are plain grey, and they hang in the same place
    line([(1452.6, 854), (1452.6, 861)], 2)   # the link above the middle drop
    line(CHAIN, 8)
    solid = M.ring(*M.RINGS[1]) | M.oval(*M.LOW_CUPS[5]) | area([(1362, 750), (1377, 750), (1377, 784), (1362, 784)])
    solid &= ~area(px(RING_TOP))
    return np.maximum(m / 255, cv2.GaussianBlur(grown(solid, 1, 0, 1, 1).astype(np.float32), (0, 0), .6))


def in_front(kind):
    """What stays as it is within those places, 0 to 1."""
    if kind == "rundown":
        return cv2.GaussianBlur((area(px(STUB), M.RUINED_MANTEL) & ~area(px(RING_TOP))).astype(np.float32), (0, 0), .6)
    lamp = lamp_in_front()
    if kind == "unlit":
        return lamp
    gold = area(px(BUST_EDGE)) & (not_golden(DARK["full"], 36) < .5)   # the mirror's frame behind the bust's left edge
    mantel = grown(area(M.MANTEL, M.BUST, *M.MANTEL_CANDLES), 1, 1, 1, 1) & ~gold
    return np.maximum(lamp, cv2.GaussianBlur(mantel.astype(np.float32), (0, 0), .6))


def bare(picture, shell, kind):
    """The picture with paper where the frames were."""
    where = places(kind)
    q = cv2.GaussianBlur(H.pic(DARK.get(kind, DARK["full"])), (0, 0), 2)   # the light pictures line up with the dark ones, whose paper is easier to tell
    green = (q[..., 1] > q[..., 0] * 1.04) & (q[..., 1] > q[..., 2] * 1.02)   # no wood, no plaster, no candlelight
    paper = cv2.erode((M.hall() & ~where & green & ~area(*M.STANDING)).astype(np.float32), np.ones((7, 7)))
    if kind != "rundown":
        paper *= ~grown(lamp_in_front() > .1, 10, 10, 10, 10)   # between ring and crystals the paper lies in the frame's shadow
    out = picture.copy()
    soft = cv2.GaussianBlur(where.astype(np.float32), (0, 0), 1.5) * where
    mix = (soft * 2 - 1).clip(0, 1) * (1 - in_front(kind))
    _, which, spots, _ = cv2.connectedComponentsWithStats(cv2.dilate(where.astype(np.uint8), np.ones((9, 9))))
    for i, (x, y, w, h, _) in enumerate(spots[1:], 1):
        pad = 100
        box = np.s_[max(y - pad, 0):y + h + pad, max(x - pad, 0):x + w + pad]
        near = paper[box]
        mean = lambda a, r: cv2.GaussianBlur(a * near, (0, 0), r) / (cv2.GaussianBlur(near, (0, 0), r) + 1e-6)
        for c in range(3):
            s, p = shell[box][..., c], picture[box][..., c]
            ms, mp = mean(s, 60), mean(p, 60)
            slope = ((mean(s * p, 60) - ms * mp + 4) / (mean(s * s, 60) - ms * ms + 4)).clip(.5, 2.2)   # how strong the pattern is
            tone = spread(mean(p - slope * s, 4), near > .5)
            out[box][..., c] += ((slope * s + tone).clip(0, 255) - p) * (mix * (which == i))[box]
    return out


def spread(a, known):
    """Carry the values at the edge of the known pixels smoothly across the unknown ones, so that no step is left."""
    small = lambda m: cv2.resize(m.astype(np.float32), None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA)
    share = small(known)
    fixed = share > .3
    value = np.where(fixed, small(a * known) / np.maximum(share, 1e-3), 0).astype(np.float32)
    weight = fixed.astype(np.float32)
    first = sum(cv2.GaussianBlur(value * weight, (0, 0), r) * g for r, g in ((3, 1), (12, .01), (40, 1e-4)))
    total = sum(cv2.GaussianBlur(weight, (0, 0), r) * g for r, g in ((3, 1), (12, .01), (40, 1e-4)))
    now = np.where(fixed, value, first / (total + 1e-9)).astype(np.float32)
    cross = np.float32([[0, .25, 0], [.25, 0, .25], [0, .25, 0]])
    for _ in range(4000):
        now = np.where(fixed, value, cv2.filter2D(now, -1, cross, borderType=cv2.BORDER_REPLICATE))
    return cv2.GaussianBlur(cv2.resize(now, a.shape[::-1], interpolation=cv2.INTER_CUBIC), (0, 0), 2)


# ---- The layers, as export_hall.py cuts them ----

def sources(theme):
    """Finished, ruined and unlit room, and the finished one under a ruined room's dust: as in export_hall.theme()."""
    dark, run, unlit = H.pic("hall-fireplace-clean"), H.pic("hall-fireplace-rundown"), H.pic("grand-dark-rundown")
    full = dark
    if theme == "light":
        full = H.mend_floor(H.pic("hall-fireplace-light"))
        shift = np.clip((H.blur(full, 24) + 6) / (H.blur(dark, 24) + 6), .6, 2.6)
        run, unlit = (np.clip(a * (.25 + .75 * shift), 0, 255) for a in (run, unlit))
    dusty = np.clip(full * np.clip((H.blur(run, 40) + 4) / (H.blur(full, 40) + 4), .3, 1.5), 0, 255)
    return {"full": full, "rundown": run, "unlit": unlit, "dusty": dusty}


def layers(p, fireplace):
    """Every layer of one theme: name -> (colors, opacity or None)."""
    out = {"full": (p["full"], None), "rundown": (p["rundown"], None)}
    for o in ("doors", "catalog", "bookcase", "chandelier"):
        out[o] = p["full"], H.soft(H.shape(H.OBJECTS[o]), 3 if o != "chandelier" else 9)
    out["unlit"] = p["unlit"], out["chandelier"][1]
    for o, parts in (("hearth", ("hearth",)), ("nook", ("booth", "table")), ("desk", ("desk",))):
        shapes = lambda f: H.soft(H.shape(*(f if o == "hearth" else [H.OBJECTS[q] for q in parts])), 2)
        wide = np.maximum(shapes(H.FIREPLACE), H.soft(H.shape(*[H.AROUND[q] for q in parts if q in H.AROUND]), 9))
        if o == "hearth":
            wide = wide * (1 - H.soft(H.shape(H.OBJECTS["doors"]), 3))
        out[o] = p["dusty"] + (p["full"] - p["dusty"]) * shapes(fireplace)[..., None], wide
        out[o + "clean"] = p["full"], wide
    taken = np.maximum(H.shape(*H.OBJECTS.values(), *H.FIREPLACE), H.shape(*H.AROUND.values()))
    floor = H.shape(H.FLOOR)
    out["floor"] = p["full"], H.soft(floor * (1 - taken), 3)
    out["walls"] = p["full"], H.soft(H.shape(H.HALL) * (1 - floor) * (1 - taken), 3)
    return out


def cut(theme):
    """Write the layers of one theme that change, copy the others."""
    H.OUT = NEW
    old = sources(theme)
    shell = H.pic("grand-dark-shell")
    new = {k: bare(a, shell, k) for k, a in old.items()}
    for k, a in new.items():
        Image.fromarray(a.clip(0, 255).round().astype("uint8")).save(f"{BARE}{theme}-{k}-bare.png")
    before, after, changed = layers(old, H.FIREPLACE), layers(new, H.FIREPLACE[1:]), []   # [0] is the mirror
    for name, (rgb, alpha) in after.items():
        seen = 1 if alpha is None else (alpha > .004)[..., None]
        if (np.abs(rgb.round() - before[name][0].round()) * seen).max() >= 1:
            H.save(f"{theme}-{name}", rgb, alpha)
            changed.append(f"{theme}-{name}")
        else:
            shutil.copy2(f"{OLD}{theme}-{name}.webp", f"{NEW}{theme}-{name}.webp")
    return changed


# ---- The masks for Decorate, as export_masks.py makes them ----

def bare_walls():
    """Let export_masks.py work on the new pictures. Worker processes import it anew, so every job calls this first."""
    M.OUT = NEW
    M.STANDING = [p for p in M.STANDING if p is not M.MIRROR and not any(p is f for f in M.FRAMES)]
    M.pic = lambda name: H.pic({DARK["full"]: "gallery/dark-full-bare", DARK["rundown"]: "gallery/dark-rundown-bare"}.get(name, name))


def masks(new):
    """Every mask, 0 to 255: from the new pictures, or from the old ones."""
    if new:
        bare_walls()
        finished, ruined = M.finished_paper, M.ruined_paper   # they know the crystals before the print only as part of it
        def lamp(kind):
            m = (in_front(kind) > .35) & places(kind) & ~M.clearly_green(M.pic(DARK[kind]), 1.08)
            return cv2.medianBlur(m.astype(np.uint8), 3) > 0   # plainer outlines keep the file small
        M.finished_paper = lambda inside: finished(inside) & ~lamp("full")
        by_stub = grown(area(px(STUB)), 8, 14, 8, 4) & M.clearly_green(M.pic(DARK["rundown"]), 1.08)   # paper that the old outlines take for the ring
        M.ruined_paper = lambda inside: np.where(by_stub, 1, ruined(inside)) * ~lamp("rundown")
    else:
        M.OUT = OLD
    return {n: (m * 255).round().astype(np.uint8) for n, m in M.masks().items()}


def cut_masks(pool):
    """Write the masks that change, copy the others."""
    new, old = pool.map(masks, (True, False))
    M.OUT, changed = NEW, []
    for name, m in new.items():
        x, y, w, h = M.corners(M.box_of(name))
        if (m != old[name])[y:y + h, x:x + w].any():
            M.save(name, m / 255)
            changed.append(name)
        else:
            shutil.copy2(f"{OLD}{name}.webp", f"{NEW}{name}.webp")
    return changed


# ---- The whole folder, and its check ----

GONE = ["painting", "music", "wanderer"]   # now display pieces that players place; cat, moth and gnome keep their own places too


def files():
    """Every file the page loads: heart/v2 has these and no others."""
    layers = [f"{t}-{n}" for t in ("dark", "light") for n in ("full", "rundown", *M.ROOM["layers"])]
    figures = [n for n in M.ROOM["figures"] if n.removesuffix("-shadow") not in GONE]
    masks = ["paper-walls", *(f"paper-{p}{e}" for p in M.PIECES for e in ("", "-ruined")), "leather-booth", "tint-rug"]
    return [n + ".webp" for n in (*layers, *figures, *masks)]


def read(path):
    return np.asarray(Image.open(path).convert("RGBA"), np.int16)


def check_pictures(theme):
    """Largest difference outside the five places: must be 0 in the pictures. Files are WebP, so there it is only small."""
    out = []
    for kind, old in sources(theme).items():
        new = np.asarray(Image.open(f"{BARE}{theme}-{kind}-bare.png"), np.int16)
        far = np.abs(new - old.clip(0, 255).round().astype(np.int16)).max(-1) * ~places(kind)
        out.append((far.max() == 0, f"{theme}-{kind}-bare.png: difference {far.max()} outside the places"))
    return out


def check_files():
    out, names = [], files()
    there = sorted(os.listdir(NEW))
    out.append((there == sorted(names), f"{len(there)} files, {len(names)} wanted; {sorted(set(there) ^ set(names))}"))
    total = sum(os.path.getsize(NEW + n) for n in there)
    out.append((total <= 5_000_000, f"{total:,} bytes of 5,000,000"))
    same = lambda a, b: open(a, "rb").read() == open(b, "rb").read()
    for n in ("clouds", "clouds-shadow"):
        out.append((same(f"{NEW}{n}.webp", f"{OLD}clouds-angled-d{n.removeprefix('clouds')}.webp"), f"{n} is the armchair the maintainer chose"))
    for n in there:
        if same(NEW + n, OLD + n):
            continue
        if n in ("nature.webp", "nature-shadow.webp"):                  # put there by export_plants.py --take
            hanging = f"{ART}source/plants/both/{n}"
            out.append((os.path.exists(hanging) and same(NEW + n, hanging), f"{n} is the hanging plants, {os.path.getsize(NEW + n):,} bytes"))
            continue
        a, b = os.path.getsize(NEW + n), os.path.getsize(OLD + n)
        p, q = read(NEW + n), read(OLD + n)
        ok = p.shape == q.shape and a <= b * 1.05
        note = ""
        if ok and not n.startswith("paper-"):
            ok = (p[..., 3] == q[..., 3]).all()
            note = ", same shape and opacity" if ok else ", ANOTHER OPACITY"
        out.append((ok, f"changed {n:28} {b:8,} -> {a:8,} bytes ({a / b - 1:+.1%}){note}"))
    return out


def check_colors(job):
    bare_walls()
    theme, stage = job
    _, _, green, stray = M.check(theme, stage, M.hall(), False)
    return [(green <= M.limit(stage) and not stray, f"{theme} {' + '.join(stage):46} still green {green:5}   colored outside the paper {stray}")]


if __name__ == "__main__":
    with ProcessPoolExecutor(6) as pool:
        if "--check" not in sys.argv:
            os.makedirs(NEW, exist_ok=True); os.makedirs(BARE, exist_ok=True)
            for n in files():
                shutil.copy2(OLD + n, NEW + n)
            print("layers that change:", list(pool.map(cut, ("dark", "light"))))
            print("masks that change:", cut_masks(pool))
        jobs = [pool.submit(check_pictures, t) for t in ("dark", "light")] + [pool.submit(check_files)]
        jobs += [pool.submit(check_colors, (t, s)) for t in ("dark", "light") for s in M.STAGES]
        results = [line for job in jobs for line in job.result()]
    for ok, text in results:
        print("ok  " if ok else "FAIL", text)
    sys.exit(not all(ok for ok, _ in results))
