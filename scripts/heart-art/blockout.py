"""Draw a plain, to-scale plan of the Heart room for Gemini to follow (no AI, no cost).

Gemini keeps whatever layout its first picture shows, so this controls room size, furniture scale and placement.
Units are meters: a 9 x 9 room with 8 m walls and human-sized furniture. Run from the repository root:
  python scripts/heart-art/blockout.py
"""
from math import cos, pi, sin
from PIL import Image, ImageDraw

W, S = 2000, 112
img = Image.new("RGB", (W, W), "#1c2430")
d = ImageDraw.Draw(img)


def P(x, y, z=0):
    return (W / 2 + (x - y) * .866 * S, 48 + (8 + (x + y) * .5 - z) * S)


def poly(pts, fill):
    p = [P(*q) for q in pts]
    d.polygon(p, fill=fill); d.line(p + [p[0]], fill="#111111", width=5, joint="curve")


def shade(c, k):
    return "#" + "".join(f"{min(255, int(int(c[i:i + 2], 16) * k)):02x}" for i in (1, 3, 5))


def box(x, y, z, w, dp, h, c):
    poly([(x, y + dp, z), (x + w, y + dp, z), (x + w, y + dp, z + h), (x, y + dp, z + h)], shade(c, .8))
    poly([(x + w, y, z), (x + w, y + dp, z), (x + w, y + dp, z + h), (x + w, y, z + h)], shade(c, .6))
    poly([(x, y, z + h), (x + w, y, z + h), (x + w, y + dp, z + h), (x, y + dp, z + h)], c)


def drum(x, y, z, r, h, c):
    ring = [(x + r * cos(a * pi / 24), y + r * sin(a * pi / 24)) for a in range(48)]
    poly([(a, b, z) for a, b in ring], shade(c, .6))
    for i in range(48):
        (a, b), (e, f) = ring[i], ring[(i + 1) % 48]
        if a + b + e + f > 2 * (x + y):
            d.polygon([P(a, b, z), P(e, f, z), P(e, f, z + h), P(a, b, z + h)], fill=shade(c, .7))
    poly([(a, b, z + h) for a, b in ring], c)


# Room: floor, walls, waist-high paneling, crown molding.
poly([(0, 0), (9, 0), (9, 9), (0, 9)], "#8a5a38")
poly([(0, 0, 0), (0, 9, 0), (0, 9, 8), (0, 0, 8)], "#3f6b52")
poly([(0, 0, 0), (9, 0, 0), (9, 0, 8), (0, 0, 8)], "#4a7a5e")
for z0, z1, c in ((0, 1.5, "#6b4630"), (7.4, 8, "#6b4630")):
    poly([(0, 0, z0), (0, 9, z0), (0, 9, z1), (0, 0, z1)], shade(c, .9))
    poly([(0, 0, z0), (9, 0, z0), (9, 0, z1), (0, 0, z1)], c)

# Grand double doors, left wall.
m, r, h = 5.7, 1.75, 4.1
arch = [(0, m + r, 0), (0, m + r, h)] + [(0, m + r * cos(a * pi / 16), h + 1.9 * sin(a * pi / 16)) for a in range(17)] + [(0, m - r, 0)]
poly(arch, "#b5793f")
d.line([P(0, m, 0), P(0, m, h + 1.9)], fill="#111111", width=5)

# Very tall window across the back corner.
win = [(1.05, 0, 2.3), (0, 1.05, 2.3), (0, 1.05, 5.8), (0, 0, 7.1), (1.05, 0, 5.8)]
p = [P(*q) for q in win]; d.polygon(p, fill="#7fa6cf"); d.line(p + [p[0]], fill="#111111", width=5)

# Rug, then the curved booth with its table in front.
poly([(3.7, 4.7, 0), (8.1, 4.7, 0), (8.1, 7.9, 0), (3.7, 7.9, 0)], "#7c2c3a")
C = 2.65


def arc(rad):
    return [(C + rad * cos(pi + a * pi / 2 / 20), C + rad * sin(pi + a * pi / 2 / 20)) for a in range(21)]


back = [(.1, C)] + arc(2.35) + [(C, .1)]
seat, front = arc(2.35), arc(1.45)
poly([(x, y, 1.45) for x, y in [(0, C), *arc(2.4), (C, 0), (0, 0)]], "#6b4630")
for i in range(20):
    (a, b), (e, f) = seat[i], seat[i + 1]
    d.polygon([P(a, b, .45), P(e, f, .45), P(e, f, 1.45), P(a, b, 1.45)], fill="#b23b46")
poly([(x, y, .45) for x, y in seat + front[::-1]], "#d1505c")
for i in range(20):
    (a, b), (e, f) = front[i], front[i + 1]
    d.polygon([P(a, b, 0), P(e, f, 0), P(e, f, .45), P(a, b, .45)], fill="#6b4630")
box(.05, C, 0, 1.25, .16, 1, "#7d5238"); box(C, .05, 0, .16, 1.25, 1, "#7d5238")
drum(2.75, 2.75, 0, .1, .7, "#7d5238"); drum(2.75, 2.75, .7, .5, .06, "#c99a62")

# Card catalog, then the towering bookcase with a clear gap between them.
box(3.35, 0, 0, 1.7, .5, 1.45, "#c08a4e")
box(5.75, 0, 0, 2.9, .5, 5.6, "#9a6238")
for i in range(1, 7):
    d.line([P(5.85, .5, i * .8), P(8.55, .5, i * .8)], fill="#2a1a10", width=6)
for x in (7.3, 7.75):
    d.line([P(x, 1.35, 0), P(x, .55, 4.4)], fill="#e0b070", width=8)

# Librarian's desk.
box(5.6, 2.55, 0, 2.2, 1, .8, "#c98a52")

# Grand chandelier: over 2 m wide, hanging from far above.
x, y = 5.8, 2.7
d.line([(P(x, y)[0], 0), P(x, y, 7.4)], fill="#e0ad4f", width=6)
for z, r in ((6.9, .6), (6, 1.2)):
    ring = [P(x + r * cos(a * pi / 24), y + r * sin(a * pi / 24), z) for a in range(49)]
    d.line(ring, fill="#111111", width=20); d.line(ring, fill="#e0ad4f", width=12)
    for a in range(0, 48, 6):
        q = ring[a]; d.rectangle([q[0] - 6, q[1] - 34, q[0] + 6, q[1]], fill="#fff3dc", outline="#111111")
        d.line([q, P(x, y, z + .9)], fill="#e0ad4f", width=4)

img.save(".superpowers/heart-of-the-library/source/blockout-grand.png")
