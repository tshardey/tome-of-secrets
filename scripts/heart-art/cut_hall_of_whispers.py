"""The Hall of Whispers' finished room, from the concept of round 3, and its spots tried on. No AI here.

  python <checkout>/scripts/heart-art/cut_hall_of_whispers.py plan      # keeper-plan.png, the close-up to edit for `keeper-1`
  python <checkout>/scripts/heart-art/cut_hall_of_whispers.py finish    # restored.png, from concept.png and keeper-1.png
  python <checkout>/scripts/heart-art/cut_hall_of_whispers.py spots     # how large the wall pieces can be, and whether all fit at SPOTS

Run from the main checkout's root. Needs numpy, pillow and opencv-python-headless.
All pictures lie in source/hall-of-whispers/; concept.png there is the concept rounds' h3-restored.png.
"""
import json
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

DIR = ".superpowers/heart-of-the-library/source/hall-of-whispers/"
W, H = 2720, 1530

# The left end wall's stones, in room px. The right end wall is its mirror image, so it is mended as a flipped picture.
SLOPE = .583           # joints rise this much for each px to the right
ROW, BLOCK = 57.22, 98  # a course's height and a block's width
FIRST = (100, 468)     # a point on the joint above course 0
JOINT = (135, 184)     # an upright joint of the even courses, and of the odd ones
WALL = (100, 512)      # from the ink of the outer edge to the corner
PORTRAITS = [[(128, 474), (252, 402), (252, 604), (128, 664)], [(356, 344), (480, 272), (480, 472), (356, 530)]]  # frames and their shadows
ARCH = [(190, 1060), (190, 760), (212, 690), (250, 610), (290, 565), (306, 556), (330, 566), (362, 600), (386, 648), (402, 680), (402, 980)]
CORNICE = 398          # under it lies its shadow: this height at x = 100


def shape(size, poly, soft=0):
    m = Image.new("L", size)
    ImageDraw.Draw(m).polygon([tuple(p) for p in poly], fill=255)
    return np.asarray(m.filter(ImageFilter.GaussianBlur(soft)) if soft else m, np.float32) / 255


def blur(a, s):
    return cv2.GaussianBlur(a, (0, 0), s)


def bare_wall(a):
    """The left end wall without its two portraits: every block a frame touched is laid again from a whole block of the same wall."""
    full, a = a, a[:1100, :540]  # all of the wall
    size = a.shape[1::-1]
    yy, xx = np.mgrid[:size[1], :size[0]].astype(np.float32)
    level = yy + SLOPE * (xx - FIRST[0])
    course = np.floor((level - FIRST[1]) / ROW).astype(int)
    joint = np.where(course % 2 == 0, *JOINT)
    block = np.floor((xx - joint) / BLOCK).astype(int)
    wall = (xx >= WALL[0]) & (xx < WALL[1]) & (level > CORNICE) & (level < 1000)
    frames = sum(shape(size, p) for p in PORTRAITS) > 0
    arch = cv2.dilate(shape(size, ARCH), np.ones((17, 17)))  # with its ink
    clean = (wall & ~frames & (arch == 0)).astype(np.float32)
    tone = blur(a * clean[..., None], 26) / np.maximum(blur(clean, 26), 1e-3)[..., None]  # the wall's light, without its joints
    flat = a / np.maximum(tone, 1)
    out, used = a.copy(), {}
    damaged = sorted({(c, b) for c, b in zip(course[frames & wall], block[frames & wall])})
    offsets = [(c, b) for c in range(-1, 9) for b in range(-1, 5)]
    for c, b in damaged:
        here = (course == c) & (block == b) & wall
        need = here & frames
        best = None
        for c2, b2 in offsets:
            dx = (JOINT[c2 % 2] + b2 * BLOCK) - (JOINT[c % 2] + b * BLOCK)
            dy = (c2 - c) * ROW - SLOPE * dx
            move = np.float32([[1, 0, dx], [0, 1, dy]])  # where each px comes from
            take = lambda im: cv2.warpAffine(im, move, size, flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP)
            ok = take(clean)
            if need.sum() and ok[need].min() < .98:
                continue
            new = take(flat)
            keep = here & ~frames & (ok > .98)
            wrong = np.abs(blur(new, 1) - blur(flat, 1))[keep].mean() if keep.sum() > 200 else .08
            wrong += .03 * used.get((c2, b2), 0)  # the same stone twice side by side would show
            if best is None or wrong < best[0]:
                best = wrong, (c2, b2), new, ok
        assert best, ("no whole block to copy for", c, b)
        wrong, source, new, ok = best
        used[source] = used.get(source, 0) + 1
        print(f"  course {c}, block {b}: from course {source[0]}, block {source[1]}, differs {wrong:.3f}")
        # A block mostly hidden is laid whole, so that its seams fall into the joints; otherwise only the hidden part.
        whole = need.sum() > .35 * here.sum()
        part = (here & (ok > .98) if whole else need).astype(np.float32)
        soft = blur(part, 1.2 if whole else 2.5)
        soft = np.where(need, np.maximum(soft, blur(need.astype(np.float32), .1)), soft) * (cv2.dilate(here.astype("uint8"), np.ones((3, 3))) > 0) * wall
        soft = soft[..., None] * (ok > .98)[..., None]
        out = out * (1 - soft) + np.clip(new * tone, 0, 255) * soft
    full = full.copy()
    full[:1100, :540] = out
    return full


# On the long wall: a short second joint above mirror 5, and its ticks in the courses above.
STRAY = [([(2016, 230), (2033, 230), (2033, 265), (2030, 268), (2026, 266), (2022, 261), (2016, 256)], -46), ([(2019, 146), (2031, 146), (2031, 151), (2019, 151)], -30), ([(2019, 163), (2031, 163), (2031, 168), (2019, 168)], -30)]


def mend_joints(a):
    out = a.copy()
    for poly, dx in STRAY:
        soft = shape((W, H), poly, 1)[..., None]
        out = out * (1 - soft) + np.roll(a, -dx, 1) * soft
    return out


KEEPER = (1640, 480, 2040, 880)  # the close-up, 400 px wide
ARM = [(1776, 668), (1816, 662), (1846, 668), (1850, 700), (1848, 818), (1776, 818)]  # what is laid back from it, in room px


def lay_arm(a):
    """The keeper's arm and keys from the close-up. Everything around them must lie where it was."""
    close = Image.open(DIR + "keeper-1.png").convert("RGB").resize((KEEPER[2] - KEEPER[0],) * 2, Image.LANCZOS)
    new = a.copy()
    new[KEEPER[1]:KEEPER[3], KEEPER[0]:KEEPER[2]] = np.asarray(close, np.float32)
    gray = lambda im: blur(im.mean(2), 1)
    for part, (x0, y0, x1, y1) in {"her head": (1822, 575, 1880, 635), "mirror 4's foot": (1735, 760, 1782, 812), "plinth": (1790, 830, 1910, 878)}.items():
        r = cv2.matchTemplate(gray(new)[y0 - 6:y1 + 6, x0 - 6:x1 + 6], gray(a)[y0:y1, x0:x1], cv2.TM_CCOEFF_NORMED)
        _, best, _, (x, y) = cv2.minMaxLoc(r)
        print(f"keeper-1, {part}: moved {x - 6:+d} {y - 6:+d} px, match {best:.3f}")
        assert (x, y) == (6, 6), "the close-up moved"
    soft = shape((W, H), ARM, 1.5)[..., None]
    return a * (1 - soft) + new * soft


def finish(concept):
    a = np.asarray(concept, np.float32)
    for name in ("left", "right"):
        print(name, "end wall")
        a = bare_wall(a)[:, ::-1].copy()  # after the second turn it is the right way round again
    return Image.fromarray(lay_arm(mend_joints(a)).round().clip(0, 255).astype("uint8"))


# The spots, in room px: a floor piece's foot, or the middle of a wall piece. The right wall's lie mirrored.
WALL_SCALE, FLOOR_SCALE = .75, .7
SPOTS = {
    "altar": (1361, 811), "floor-1": (634, 950), "floor-2": (2070, 950), "floor-3": (348, 1140), "floor-4": (2376, 1140),
    "wall-1": (200, 500), "wall-2": (405, 385), "wall-3": (W - 1 - 405, 385), "wall-4": (W - 1 - 200, 500),
    "bench-1": (712, 1180), "bench-2": (1262, 1180), "bench-3": (1457, 1180), "bench-4": (2007, 1180),  # at the benches' ends, on the flagstones
}
# Free space for a piece, width and height: a wall spot's around its middle; a standing piece's from a fifth of the width below its foot.
FREE = {"altar": (180, 130), "floor-1": (170, 170), "floor-2": (170, 170), "floor-3": (190, 190), "floor-4": (190, 190), **{f"wall-{i}": (176, 230) for i in range(1, 5)}, **{f"bench-{i}": (120, 160) for i in range(1, 5)}}


def free_box(spot):
    (x, y), (w, h) = SPOTS[spot], FREE[spot]
    return (x - w / 2, y - h / 2, x + w / 2, y + h / 2) if spot.startswith("wall") else (x - w / 2, y - h, x + w / 2, y + w / 5)


PIECES = ".superpowers/heart-of-the-library/pieces/export/"
WALL_PIECES = ["gilded-painting", "detectives-magnifying-glass", "warding-candle", "cloak-of-the-story-weaver", "the-revelers-mask"]
GAP = 8  # px of bare stone a wall piece keeps on every side


def solid(name, scale):
    """A piece's drawn px at this scale, without its glow, and its foot in them. The files hold two px for one."""
    meta = json.load(open(PIECES + "pieces.json"))[name]
    al = Image.open(f"{PIECES}{name}.webp").convert("RGBA").getchannel("A").resize([round(v * scale) for v in meta["size"]], Image.LANCZOS)
    return np.asarray(al) > 140, [v * scale for v in meta["foot"]]


def left_wall():
    """Bare stone of the left end wall: below the cornice's shadow, beside the arch, before the corner."""
    yy, xx = np.mgrid[:H, :W]
    level = yy + SLOPE * (xx - FIRST[0])
    return (xx >= WALL[0]) & (xx < WALL[1]) & (level > CORNICE + 4) & (level < 1000) & (cv2.dilate(shape((W, H), ARCH), np.ones((3, 3))) == 0)


def places(scale):
    """For every foot position on the left wall: whether all five pieces fit there with GAP px of stone around them."""
    blocked = cv2.dilate((~left_wall()).astype("uint8"), np.ones((2 * GAP + 1,) * 2))[:900, :700].astype(np.float32)
    fits = np.ones(blocked.shape, bool)
    for name in WALL_PIECES:
        m, foot = solid(name, scale)
        r = cv2.filter2D(blocked, cv2.CV_32F, m.astype(np.float32), anchor=(round(foot[0]), round(foot[1])), borderType=cv2.BORDER_CONSTANT)
        room = np.zeros_like(fits)  # the piece may not reach over the picture's edge either
        room[round(foot[1]):900 - m.shape[0], round(foot[0]):700 - m.shape[1]] = True
        fits &= (r < .5) & room
    return fits


def spots():
    for scale in np.arange(1, .55, -.05):
        fits = places(scale)
        outer, inner = fits[:, :280], fits[:, 330:]
        line = [f"{n}: x {xs.min() + o}-{xs.max() + o}, y {ys.min()}-{ys.max()}" if len(xs) else f"{n}: none"
                for n, part, o in (("outer", outer, 0), ("inner", inner, 330)) for ys, xs in [np.where(part)]]
        print(f"scale {scale:.2f}  " + "   ".join(line))
    fits, bad = places(WALL_SCALE), 0
    for name in ("wall-1", "wall-2"):
        x, y = SPOTS[name]
        bad += not fits[y, x]
        print(name, "holds all five pieces" if fits[y, x] else "DOES NOT HOLD ALL FIVE", f"at scale {WALL_SCALE}")
    at = lambda spot, piece: cv2.warpAffine((s := solid(piece, WALL_SCALE))[0].astype("uint8"), np.float32([[1, 0, SPOTS[spot][0] - s[1][0]], [0, 1, SPOTS[spot][1] - s[1][1]]]), (700, 900))
    near = min((cv2.distanceTransform(1 - at("wall-1", p), cv2.DIST_L2, 5)[at("wall-2", q) > 0].min(), p, q) for p in WALL_PIECES for q in WALL_PIECES)
    print(f"closest neighbors: {near[1]} and {near[2]}, {near[0]:.0f} px apart")
    return bad


if __name__ == "__main__":
    concept = Image.open(DIR + "concept.png").convert("RGB")
    assert concept.size == (W, H)
    if sys.argv[1:] == ["plan"]:
        concept.crop(KEEPER).resize((2048, 2048), Image.LANCZOS).save(DIR + "keeper-plan.png")
    elif sys.argv[1:] == ["finish"]:
        finish(concept).save(DIR + "restored.png")
    elif sys.argv[1:] == ["spots"]:
        sys.exit(spots())
    else:
        sys.exit(__doc__)
