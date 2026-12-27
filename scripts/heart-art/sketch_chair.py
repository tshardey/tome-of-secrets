"""Sketch the armchair as solid blocks at a chosen angle, for the model to draw over (round 13 in prompts.py). No AI.

Run from the repository root (needs numpy and pillow):
  python scripts/heart-art/sketch_chair.py          # chair-closeup.png, chair-swatch.png and chair-plan-30/45/60.png in source/
The close-up is the 800 px square at (500, 900) of the hall, with every other prop in place. It shows more floor than the
reading view does, so a whole chair fits.
"""
import math
import numpy as np
from PIL import Image, ImageDraw

import export_nook_props as props

CROP = (500, 900, 800)
CENTER = (877, 1458)          # middle of the chair's footprint, in hall pixels
FACES = 54                    # the straight-on chair faces this many degrees below screen-right; the round table is at about -10
TILT = math.radians(32)       # the room's camera looks down by this much, from the slope of the rug's edges
UNIT = 1.1 * 975 / 1932       # sizes below were read off the 130% chair in the 1932px reading view; 1.1 makes up for its flared back and arms
W, D, H, SEAT, ARM, LEG = 340, 330, 480, 215, 320, 45
GREEN, SEAT_GREEN, WOOD, CREAM = (70, 120, 78), (112, 160, 108), (92, 56, 36), (232, 216, 184)
# (front/back from, to; left/right from, to; low, high; color). Front is +; the sitter's left is +.
BLOCKS = [(-D / 2, D / 2, -W / 2, W / 2, LEG, SEAT - 50, GREEN), (-D / 2 + 70, D / 2 + 8, -W / 2 + 62, W / 2 - 62, SEAT - 50, SEAT, SEAT_GREEN),
          (-D / 2, D / 2 - 15, -W / 2, -W / 2 + 62, LEG, ARM, GREEN), (-D / 2, D / 2 - 15, W / 2 - 62, W / 2, LEG, ARM, GREEN),
          (-D / 2 - 10, -D / 2 + 70, -W / 2, W / 2, LEG, H, GREEN),
          (-D / 2 + 70, -D / 2 + 150, -W / 2, -W / 2 + 40, ARM, H - 20, GREEN), (-D / 2 + 70, -D / 2 + 150, W / 2 - 40, W / 2, ARM, H - 20, GREEN),
          (-D / 2 + 72, -D / 2 + 105, -75, 75, SEAT, SEAT + 135, CREAM)]
BLOCKS += [(a, a + 28, b, b + 28, 0, LEG, WOOD) for a in (-D / 2, D / 2 - 32) for b in (-W / 2 + 4, W / 2 - 32)]


def draw(im, turn):
    """Every block's faces, nearest on top (a depth value per pixel)."""
    n, k = im.width, im.width / CROP[2]
    facing = math.radians(FACES - turn)
    front, left = np.array([math.cos(facing), math.sin(facing)]), np.array([math.sin(facing), -math.cos(facing)])
    rgb, near = np.asarray(im.convert("RGB")).copy(), np.full((n, n), -1e9)
    yy, xx = np.mgrid[:n, :n]
    for f0, f1, l0, l1, z0, z1, color in BLOCKS:
        corner = {}
        for i, f in enumerate((f0, f1)):
            for j, l in enumerate((l0, l1)):
                for m, z in enumerate((z0, z1)):
                    x, y = f * front + l * left
                    corner[i, j, m] = ((CENTER[0] - CROP[0] + x * UNIT) * k, (CENTER[1] - CROP[1] + (y * math.sin(TILT) - z * math.cos(TILT)) * UNIT) * k, y * math.cos(TILT) + z * math.sin(TILT))
        for axis, shade in ((0, .82), (1, .62), (2, 1)):
            for side in (0, 1):
                quad = [corner[tuple(np.insert(p, axis, side))] for p in ((0, 0), (0, 1), (1, 1), (1, 0))]
                a = np.array([[x, y, 1] for x, y, _ in quad[:3]])
                if abs(np.linalg.det(a)) < 1:
                    continue
                depth = np.tensordot(np.linalg.solve(a, [q[2] for q in quad[:3]]), np.stack([xx, yy, np.ones_like(xx)]), 1)
                mask, ink = Image.new("L", (n, n)), Image.new("L", (n, n))
                points = [q[:2] for q in quad]
                ImageDraw.Draw(mask).polygon(points, fill=1)
                ImageDraw.Draw(ink).line(points + points[:2], fill=1, width=5)
                top = (np.asarray(mask) > 0) & (depth > near + .01)
                near[top] = depth[top]
                rgb[top] = np.where((np.asarray(ink) > 0)[top][:, None], 20, np.array(color) * shade)
    return Image.fromarray(rgb)


def closeup():
    crop, props.CROP = props.CROP, CROP
    im = props.view(Image.open(props.DIR + "hall-fireplace-clean.png"))
    im = props.lay(im, props.shadows_first({**props.EXISTING, **props.KEPT}))
    props.CROP = crop
    return im


if __name__ == "__main__":
    im = closeup()
    im.save(props.DIR + "chair-closeup.png")
    chair = Image.open(props.OUT + "clouds-chair-130.webp").convert("RGBA")
    # Only its materials: shown the whole chair, the model copies the old angle and ignores the blocks.
    w, h = chair.size
    chair.convert("RGB").crop((round(w * .2), round(h * .16), round(w * .74), round(h * .56))).resize((1024, round(1024 * .4 * h / (.54 * w))), Image.LANCZOS).save(props.DIR + "chair-swatch.png")
    for turn in (30, 45, 60):
        draw(im, turn).save(f"{props.DIR}chair-plan-{turn}.png")
