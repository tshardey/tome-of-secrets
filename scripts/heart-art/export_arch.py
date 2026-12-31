"""Give the Heart's doors back the edge of their stone arch, and cut the picture set hall-v3/. No AI.

  python <checkout>/scripts/heart-art/export_arch.py            pictures, layers and masks into hall-v3/, then the check
  python <checkout>/scripts/heart-art/export_arch.py --overwrite  the same, also over files in hall-v3/ that it did not make
  python <checkout>/scripts/heart-art/export_arch.py --check    only the check; writes nothing
  python <checkout>/scripts/heart-art/export_arch.py --old      check hall-v2/, where the arch is cut; it must fail

Run from the main checkout's root (needs numpy, pillow and opencv-python-headless). When the doors were made smaller and
slid along the wall, the outline they were cut out with (OBJECTS["doors"] in export_hall.py) ran through the right side of
the arch, so its outer stone and its ink were left behind. The finished rooms still have them where the doors stood before
the slide, so the strip is taken from there. The ruined room was drawn with a whole arch, but the layers and masks were
cut with the same outline; here they get a wider one.

Reads source/ and hall-v2/; writes hall-v3/ and source/arch/, and changes no other folder. It runs last: hall/, then
hall-v2/ (export_gallery_wall.py, export_plants.py --take), then hall-v3/. source/arch/made.json holds the SHA-256 of
every file it wrote, so that it can stop rather than replace one that was changed or added since.
"""
import hashlib
import json
import os
import shutil
import sys
from concurrent.futures import ProcessPoolExecutor

import cv2
import numpy as np
from PIL import Image

import export_gallery_wall as G
import export_hall as H
import export_masks as M

OLD, NEW, WHOLE = G.ART + "hall-v2/", G.ART + "hall-v3/", G.ART + "source/arch/"
MADE = WHOLE + "made.json"
N, K = H.N, H.K
BEFORE_THE_SLIDE = {"dark": "academia-dark-grand", "light": "grand-light"}

# The outside of the arch's ink, from its top to the right capital, in px of the 1932 px view. Read off the doors before the slide.
EDGE = [(312.9, 651), (330, 650.8), (351.4, 654), (365, 656.5), (379.6, 661.5), (392.2, 668.5), (403, 675), (411.5, 681), (428.1, 694.7), (437, 705), (447.2, 718.5), (456, 734.1), (464.5, 749), (469.5, 763),
        (473.7, 778.5), (477.5, 796), (479.7, 810), (481, 821.5), (485.5, 834), (485.5, 838), (480, 868)]
CUT = H.OBJECTS["doors"]             # the old outline: [4] is the top, [8] the lowest point on the right
MIDDLE = (300, 880)                  # of the doors


def outward(points, by):
    out = []
    for x, y in points:
        dx, dy = x - MIDDLE[0], y - MIDDLE[1]
        r = np.hypot(dx, dy)
        out.append((x + dx / r * by, y + dy / r * by))
    return out


# Wide enough that the soft edge of a layer (3 px) lies on the paper, but not past the right of the doors' box in heartRoom.json.
WIDE = [*CUT[:5], *((min(x, CUT[8][0]), y) for x, y in outward(EDGE[3:-2], 5)), *CUT[8:]]
ARCH = [*M.ARCH[:13], *EDGE[1:-1], *M.ARCH[20:]]   # for the finished room's masks; M.ARCH itself fits the ruined arch, which is a little narrower


def strip():
    """The part of the arch that was left behind, 0 to 1. It reaches 5 px into the stone that is there, where both are the same."""
    whole = H.shape([MIDDLE, *EDGE]) > .5
    cut = cv2.erode((H.shape(CUT) > .5).astype(np.uint8), np.ones((11, 11))) > 0
    return cv2.GaussianBlur((whole & ~cut).astype(np.float32), (0, 0), .7)


def slid(name):
    """The older room, moved so that its doors lie where they are now: as CUT's own formula in export_hall.py."""
    m = np.float32([[1 / .9, 0, (243 - 150 / .9) * K], [0, 1 / .9, (1340 - 1393.7 / .9) * K]])
    return cv2.warpAffine(H.pic(name), m, (N, N), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP)


def pictures(theme):
    """The four pictures of hall-v2/ and what they become."""
    old = {k: np.asarray(Image.open(f"{G.BARE}{theme}-{k}-bare.png").convert("RGB"), np.float32) for k in ("full", "rundown", "unlit", "dusty")}
    arch, m = slid(BEFORE_THE_SLIDE[theme]), strip()[..., None]
    # The two rooms are lit a little differently: measured on the stone beside the strip, which both have.
    beside = (cv2.erode((H.shape(CUT) > .5).astype(np.uint8), np.ones((9, 9))) * (H.shape([MIDDLE, *EDGE]) > .5)).astype(np.float32)
    mean = lambda a: cv2.GaussianBlur(a * beside[..., None], (0, 0), 12) / (cv2.GaussianBlur(beside, (0, 0), 12)[..., None] + 1e-6)
    arch = arch * (mean(old["full"]) / np.maximum(mean(arch), 1)).clip(.7, 1.4)
    new = dict(old, full=old["full"] + (arch - old["full"]) * m)
    new["dusty"] = old["dusty"] + (new["full"] - old["full"]) * (old["dusty"] / np.maximum(old["full"], 1)).clip(0, 1.5)
    return old, {k: a.clip(0, 255).round() for k, a in new.items()}


def layers(p, outline):
    H.OBJECTS["doors"] = outline
    out = G.layers(p, H.FIREPLACE[1:])
    x, y, w, h = M.corners(M.ROOM["layers"]["doors"])
    inside = np.zeros((N, N), np.float32)
    inside[y:y + h, x:x + w] = 1      # the wider outline adds one row on top, at 1 percent: not worth another box
    rgb, alpha = out["doors"]
    return out | {"doors": (rgb, alpha * inside)}


def cut(theme):
    """Write the layers of one theme that change; the others stay the copies they are."""
    H.OUT, changed = NEW, []
    old, new = pictures(theme)
    for k in ("full", "dusty"):
        Image.fromarray(new[k].astype("uint8")).save(f"{WHOLE}{theme}-{k}.png")
    before = layers(old, CUT)
    for name, (rgb, alpha) in layers(new, WIDE).items():
        rgb0, alpha0 = before[name]
        byte = lambda a: 255 if a is None else (a * 255).round()
        seen = np.maximum(byte(alpha), byte(alpha0))
        if np.abs(byte(alpha) - byte(alpha0)).max() > 0 or (np.abs(rgb - rgb0).max(-1) * (seen > 0)).max() >= 1:
            place = H.save(f"{theme}-{name}", rgb, alpha)
            if place and place[name] != M.ROOM["layers"][name]:
                raise SystemExit(f"{theme}-{name} has another box, {place[name]}: heartRoom.json would have to change")
            changed.append(f"{theme}-{name}")
    return changed


def work_on_whole_arch():
    """Let export_masks.py work on hall-v3/. It changes that module, so it needs a process of its own."""
    bare_walls = G.bare_walls

    def with_arch():
        bare_walls()
        bare = M.pic
        M.pic = lambda name: H.pic("arch/dark-full") if name == G.DARK["full"] else bare(name)
    G.NEW, G.bare_walls = NEW, with_arch
    finished = M.finished_paper

    def finished_paper(inside):
        standing = M.STANDING
        M.STANDING = [ARCH if p is M.ARCH else p for p in standing]
        try:
            return finished(inside)
        finally:
            M.STANDING = standing
    M.finished_paper = finished_paper


def masks(new):
    """Every mask, 0 to 255, for hall-v3/ or as hall-v2/ has them."""
    if new:
        work_on_whole_arch()
    return G.masks(True)


def cut_masks():
    """Write the masks that change; the others stay the copies they are."""
    with ProcessPoolExecutor(2, max_tasks_per_child=1) as pool:
        new, old = pool.map(masks, (True, False))
    M.OUT, changed = NEW, []
    for name, m in new.items():
        x, y, w, h = M.corners(M.box_of(name))
        if (m != old[name])[y:y + h, x:x + w].any():
            M.save(name, m / 255)
            changed.append(name)
    return changed


# ---- What this script made ----

def hashes():
    if not os.path.isdir(NEW):
        return {}
    return {n: hashlib.sha256(open(NEW + n, "rb").read()).hexdigest() for n in sorted(os.listdir(NEW))}


def stop_before_foreign_files():
    """Without a record, as after a run that was broken off, every file counts as foreign."""
    made = json.load(open(MADE, encoding="utf8")) if os.path.exists(MADE) else {}
    foreign = [n for n, sha in hashes().items() if made.get(n) != sha]
    if foreign:
        raise SystemExit(f"Stopped, nothing written. {len(foreign)} files in {NEW} were not made by this script, or were changed since: "
                         f"{', '.join(foreign[:8])}{', ...' if len(foreign) > 8 else ''}\n"
                         "Make the change in hall-v2/ and run this again, or give --overwrite to replace them.")


# ---- The check ----

def check_arch(job):
    """At one stage: is the strip the stone it should be, and does a wall color stay off it?"""
    theme, stage, folder = job
    M.OUT = folder
    core = cv2.erode((strip() > .9).astype(np.uint8), np.ones((3, 3))) > 0
    room = M.room(theme, stage) * 255
    if "doors" in stage:
        want = pictures(theme)[1]["full"]
    else:                                 # the ruined doors, which were drawn whole
        want = np.asarray(Image.open(f"{G.BARE}{theme}-rundown-bare.png").convert("RGB"), np.float32)
        core &= H.shape(M.ARCH) > .5      # the ruined arch is a little narrower than the finished one
    off = np.abs(cv2.blur(room, (3, 3)) - cv2.blur(want, (3, 3))).max(-1)[core]
    tint = M.wall_mask(stage)[core]
    # A layer's edge is soft, so a few pixels may differ; the strip as a whole may not.
    ok = (off > 40).mean() < .02 and (tint > .5).mean() < .02
    return [(ok, f"{theme} {' + '.join(stage):46} stone missing {(off > 40).mean():6.1%}   colored with the wall {(tint > .5).mean():6.1%}")]


def far_from_arch(by):
    return cv2.dilate(((strip() > 0) | (H.shape(WIDE) != H.shape(CUT))).astype(np.uint8), np.ones((2 * by + 1,) * 2)) == 0


def check_pictures(theme):
    """Away from the arch not one pixel of the pictures may change."""
    out = []
    for kind in ("full", "dusty"):
        old, new = (np.asarray(Image.open(f), np.int16) for f in (f"{G.BARE}{theme}-{kind}-bare.png", f"{WHOLE}{theme}-{kind}.png"))
        worst = (np.abs(new - old).max(-1) * far_from_arch(4)).max()
        out.append((worst == 0, f"{theme}-{kind}.png: difference {worst} away from the arch"))
    return out


def check_files():
    """The files are WebP, so a changed one is compressed anew: away from the arch it may differ only by that noise."""
    out, names = [], sorted(os.listdir(OLD))
    out.append((sorted(os.listdir(NEW)) == names, f"{len(names)} files, the same as in hall-v2"))
    total = sum(os.path.getsize(NEW + n) for n in names)
    out.append((total <= 5_000_000, f"{total:,} bytes of 5,000,000"))
    far = far_from_arch(20)       # a layer's soft edge reaches this far
    for n in names:
        if open(OLD + n, "rb").read() == open(NEW + n, "rb").read():
            continue
        p, q = G.read(OLD + n), G.read(NEW + n)
        box = M.box_of(n[:-5]) if n.startswith("paper-") else M.BOXES.get(n[:-5].split("-", 1)[1], [0, 0, 100, 100])
        x, y, w, h = M.corners(box)
        ok, note = p.shape == q.shape, "ANOTHER SIZE"
        if ok:
            here = far[y:y + h, x:x + w][:p.shape[0], :p.shape[1]]
            diff = np.abs(p - q)
            alpha = (diff[..., 3] * here).max()
            color = diff[..., :3].max(-1)[here & (np.maximum(p[..., 3], q[..., 3]) > 0)]
            mean, most = (0, 0) if n.startswith("paper-") else (color.mean(), np.percentile(color, 99.9))
            ok = mean < 3 and most <= 15 and alpha == 0
            note = f"away from the arch: color {mean:.2f} on average, {most:.0f} at most in 99.9%; opacity {alpha}"
        out.append((ok, f"changed {n:28} {os.path.getsize(OLD + n):8,} -> {os.path.getsize(NEW + n):8,} bytes   {note}"))
    return out


def check_colors(job):
    work_on_whole_arch()
    return G.check_colors(job)


if __name__ == "__main__":
    old = "--old" in sys.argv
    if not old and "--check" not in sys.argv:
        if "--overwrite" not in sys.argv:
            stop_before_foreign_files()
        os.makedirs(NEW, exist_ok=True); os.makedirs(WHOLE, exist_ok=True)
        for n in os.listdir(OLD):
            shutil.copy2(OLD + n, NEW + n)
        with ProcessPoolExecutor(2) as pool:
            print("layers that change:", list(pool.map(cut, ("dark", "light"))))
        print("masks that change:", cut_masks())
        with open(MADE, "w", encoding="utf8", newline="\n") as record:
            json.dump(hashes(), record, indent=1)
    stages = [(t, s) for t in ("dark", "light") for s in M.STAGES]
    with ProcessPoolExecutor(5) as pool, ProcessPoolExecutor(5, max_tasks_per_child=1) as own:
        jobs = [pool.submit(check_arch, (*s, OLD if old else NEW)) for s in stages]
        if not old:
            jobs += [pool.submit(check_pictures, t) for t in ("dark", "light")] + [pool.submit(check_files)]
            jobs += [own.submit(check_colors, s) for s in stages]
        results = [line for job in jobs for line in job.result()]
    for ok, text in results:
        print("ok  " if ok else "FAIL", text)
    sys.exit(not all(ok for ok, _ in results))
