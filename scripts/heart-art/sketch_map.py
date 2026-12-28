"""Draw a plain block plan of the whole library from above, for Gemini to draw over (no AI, no cost).

Every room is its own closed shape with wall around it, so a finished map can be cut into one piece per room.
Units: the map is 100 wide and 75 high (4:3). Names and wings come from assets/data, only the shapes are here.
Run from the main checkout's root (it writes to .superpowers/heart-of-the-library/map/):
  python <checkout>/scripts/heart-art/sketch_map.py
Writes map-plan.png (what the model sees, no text), the same plan as thin lines (map-plan-lines.png) and with empty rooms
(map-plan-empty.png) for styles that the colored blocks would push toward painting, map-plan-labels.png (for people), map-walls.png (white where wall
should be, for measuring) and map-rooms.json (each room's outline, in percent of the picture's width and height).
"""
import json
from math import cos, pi, sin
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(".superpowers/heart-of-the-library/map")
W, H = 2400, 1800
SS = 2                       # drawn at twice the size, then shrunk
K = W * SS / 100             # pixels per unit
WALL = 0.95                  # wall thickness around a room, in units


def rect(x0, y0, x1, y1, cut=0):
    """A rectangle, with its corners cut off by `cut`."""
    if not cut:
        return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    c = cut
    return [(x0 + c, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c), (x1 - c, y1), (x0 + c, y1), (x0, y1 - c), (x0, y0 + c)]


def arc(cx, cy, rx, ry, a0=0, a1=360, n=40):
    return [(cx + rx * cos((a0 + (a1 - a0) * i / n) * pi / 180), cy + ry * sin((a0 + (a1 - a0) * i / n) * pi / 180))
            for i in range(n + (abs(a1 - a0) < 360))]


HEART = rect(35.5, 24, 64.5, 50, 6)
ROOMS = {
    # The Scholarly Archives, along the top
    "5": rect(20.5, 5.5, 32, 19.5),
    "8": rect(33.6, 5.5, 44, 19.5),
    "10": rect(45.6, 3.2, 62.4, 21.3),
    "13": [(64, 5.5)] + arc(70.4, 12.5, 6.5, 7, -90, 90, 24) + [(64, 19.5)],
    # Heart's Gallery, on the right
    "3": [(82, 6.5), (89, 5), (95.5, 7.5), (97, 14), (95, 20), (88, 22), (81, 21.5), (79.8, 13)],
    "14": rect(66.8, 24, 83, 37),
    "16": [(84.7, 24.3), (97, 24.3), (97, 36.8)] + arc(91, 30.5, 6.3, 6.3, 90, 180, 16),
    "15": rect(66.8, 38.7, 90, 49.6, 1.6),
    # The Innovation Spire, on the left
    "6": arc(11.6, 27.8, 8.5, 8.5),
    "17": rect(21.8, 23.5, 33.3, 34.4),
    "18": rect(18, 36.1, 33.3, 49.8, 1.8),
    "19": arc(9.8, 44.6, 6.6, 6.4, 22.5, 382.5, 8),
    # The Enchanted Realm, bottom left
    "2": [(6, 53.8), (11, 53.2), (15, 55.5), (15.8, 60), (14.2, 64), (15.6, 68), (13, 71.6), (7, 72), (3.4, 69), (3, 64), (4.6, 60), (3.4, 56.6)],
    "9": rect(17.5, 52.7, 48.3, 59.2),
    "20": arc(25, 66.6, 6.8, 5.8),
    "21": [(35, 60.9), (48.3, 60.9), (48.3, 72.3), (35, 72.3), (33.4, 69.5), (33.4, 63.7)],
    # The Shadow Quarter, bottom right
    "1": rect(51.6, 52.7, 75, 59.2),
    "7": rect(76.6, 52, 97, 60.4),
    "4": rect(51.6, 60.9, 64.2, 72.3, 3),
    "11": [(67.5, 60.9), (77, 60.9), (79.4, 64), (78.6, 69.5), (75.5, 72.3), (69, 72.3), (65.9, 69), (66, 63.5)],
    "12": rect(81.2, 62.1, 97, 72.3, 1.2),
}
# Doors: middle, and whether the opening runs across ("h") or down ("v"). The five to the Heart are short passages.
DOORS = [(32.8, 13, "v"), (44.8, 13, "v"), (63.2, 13, "v"), (81.9, 22.8, "h"), (83.85, 28, "v"), (75, 37.85, "h"),
         (20.95, 28.5, "v"), (27.5, 35.25, "h"), (17.2, 44.3, "v"), (16.6, 57, "v"), (25, 60, "h"), (41, 60.05, "h"),
         (75.8, 56, "v"), (58, 60.05, "h"), (71.8, 60.05, "h"), (89, 61.25, "h")]
PASSAGES = [(52, 22.6, "h"), (34.4, 43, "v"), (65.65, 32, "v"), (43.5, 51.3, "h"), (56.5, 51.3, "h")]

FLOORS = {"1": "#b98d5e", "2": "#c98a86", "3": "#6f86a3", "4": "#8f7bb0", "5": "#6d6870", "6": "#d8a860"}
FLOOR_OF = {"3": "#7f9f63", "2": "#5fa79a", "11": "#4a444e", "12": "#7d5450"}      # rooms whose floor is its own thing
GROUND, STONE, INK = "#e6d6b4", "#4b3a30", "#1f1712"
WOOD, DARK, CLOTH, GOLD, PALE, GREEN, WATER, RED = "#7a4b2a", "#3b2618", "#8e2f36", "#d9a93f", "#efe6d2", "#3f6b3a", "#66c7d4", "#c2262b"


class Plan:
    def __init__(self, fill=GROUND):
        self.img = Image.new("RGB", (W * SS, H * SS), fill)
        self.d = ImageDraw.Draw(self.img)
        self.lines = False                       # True: outlines only, no filled blocks

    def save(self, name):
        small = self.img.resize((W, H), Image.LANCZOS)
        small.save(OUT / name)
        return small

    def poly(self, pts, fill, line=INK, w=0.16):
        p = [(x * K, y * K) for x, y in pts]
        if not self.lines:
            self.d.polygon(p, fill=fill)
        if line:
            self.d.line(p + p[:2], fill=line, width=max(1, round(w * K / (2 if self.lines else 1))), joint="curve")

    def grow(self, pts, by, fill):
        """The shape with a border of `by` units outside it."""
        p = [(x * K, y * K) for x, y in pts]
        self.d.line(p + p[:2], fill=fill, width=round(2 * by * K), joint="curve")
        self.d.polygon(p, fill=fill)

    def box(self, x, y, w, h, c):
        """A rectangle given by its middle."""
        self.poly(rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2), c)

    def disc(self, x, y, r, c, ry=None):
        self.poly(arc(x, y, r, ry or r), c)

    def line(self, pts, c, w=0.4):
        self.d.line([(x * K, y * K) for x, y in pts], fill=c, width=round(w * K), joint="curve")


def openings(p, fill):
    for doors, deep in ((DOORS, 1.5), (PASSAGES, 3.4)):
        for x, y, way in doors:
            a, b = (2.4, deep) if way == "h" else (deep, 2.4)
            p.d.rectangle([(x - a / 2) * K, (y - b / 2) * K, (x + a / 2) * K, (y + b / 2) * K], fill=fill)


def furnish(p):
    """The one or two things that say what each room is, as flat blocks seen from above."""
    # Heart: round desk on a rug, grand stair at the top, bookcases on the slanted walls, armchairs
    p.disc(50, 37.5, 7, CLOTH); p.disc(50, 37.5, 3.6, WOOD); p.disc(50, 37.5, 2.2, FLOORS["6"])
    for i in range(6):
        p.box(41.6 + i * 0.7, 27.6, 0.7, 5, PALE if i % 2 else GOLD)
    for x, y, s in ((38.4, 28, 1), (61.6, 28, -1), (38.4, 46, -1), (61.6, 46, 1)):
        p.poly([(x - 2, y + 1.6 * s), (x + 1.6, y - 2 * s), (x + 2.4, y - 1.2 * s), (x - 1.2, y + 2.4 * s)], WOOD)
    for x, y in ((40, 43), (42.5, 45), (57.5, 45), (60, 43), (58.5, 29.5), (61.3, 33)):
        p.disc(x, y, 0.95, CLOTH)
    # 5 Riddle: a maze
    for r, gap in ((0, 28.5), (2, 24.8)):
        x0, y0, x1, y1 = 22 + r, 7 + r, 30.5 - r, 18 - r
        p.line([(gap - 0.9, y1), (x0, y1), (x0, y0), (x1, y0), (x1, y1), (gap + 0.9, y1)], STONE, 0.6)
    for a, b in (((22, 12.5), (24, 12.5)), ((28.5, 10.5), (30.5, 10.5)), ((26.2, 16), (26.2, 18)), ((26.2, 9), (26.2, 11))):
        p.line([a, b], STONE, 0.6)
    p.box(26.2, 13.2, 1.1, 1.3, GOLD)
    # 8 Study: writing desk, chair, papers, bookcases
    p.box(38.8, 12.8, 5.4, 2.8, WOOD); p.box(38, 12.8, 1.2, 1.5, PALE); p.disc(40.6, 12.4, 0.45, GOLD); p.disc(38.8, 15.6, 0.95, CLOTH)
    p.box(38.8, 6.4, 9, 1.4, DARK); p.box(34.4, 17, 1.2, 3.6, DARK)
    # 10 Gallery: gilt frames all round the walls, statues, bench, runner
    p.box(54, 12.5, 3, 15, CLOTH)
    for y in (6.2, 10, 16.2, 19.2):
        p.box(46.3, y, 0.9, 2.3, GOLD); p.box(61.7, y, 0.9, 2.3, GOLD)
    for x in (48.6, 52.2, 55.8, 59.4):
        p.box(x, 3.9, 2.6, 0.9, GOLD)
    for x in (49.8, 58.2):
        for y in (8, 17):
            p.box(x, y, 1.7, 1.7, STONE); p.disc(x, y, 0.65, PALE)
        p.box(x, 12.5, 1.2, 3.2, WOOD)
    # 13 Alcove: busts round the curve, reading table with scrolls
    for a in (-75, -45, -15, 15, 45, 75):
        p.disc(69.7 + 6.1 * cos(a * pi / 180), 12.5 + 5.7 * sin(a * pi / 180), 0.75, PALE)
    p.disc(70, 12.5, 2.5, WOOD); p.box(69.6, 12, 2, 0.5, PALE); p.box(70.4, 13, 2, 0.5, PALE)
    # 3 Garden: fountain, trees, paths
    p.line([(82, 21), (88.5, 13.5), (94, 9)], PALE, 1.1)
    p.disc(88.5, 13.5, 2.9, PALE); p.disc(88.5, 13.5, 2.3, WATER); p.disc(88.5, 13.5, 0.6, PALE)
    for x, y, r in ((82.6, 9, 1.7), (94.2, 17.6, 1.8), (88.3, 6.9, 1.4), (82, 15.5, 1.4), (90.3, 19.6, 1.5), (94.8, 12.3, 1.2)):
        p.disc(x, y, r, GREEN)
    # 14 Ballroom: polished dance floor with a star, chandelier in the middle
    p.box(74.9, 30.5, 13, 9.8, GOLD); p.box(74.9, 30.5, 11.8, 8.6, "#dcaa8f")
    p.poly([(74.9 + (3.6 if i % 2 == 0 else 1.5) * cos(i * pi / 8), 30.5 + (3.6 if i % 2 == 0 else 1.5) * sin(i * pi / 8)) for i in range(16)], CLOTH)
    p.disc(74.9, 30.5, 1.2, GOLD)
    # 16 Stage: boards with a red curtain behind, footlights, seats
    p.poly([(87.2, 25), (96.4, 25), (96.4, 30.6)] + arc(91.8, 30.6, 4.6, 1.6, 0, 180, 14), WOOD)
    p.box(91.8, 25.5, 9.2, 1.1, RED); p.box(87.6, 27.5, 0.9, 4, RED); p.box(96, 27.5, 0.9, 4, RED)
    for x in (90.4, 92, 93.6, 95.2):
        p.box(x, 33.6, 1, 0.8, CLOTH); p.box(x, 35.1, 1, 0.8, CLOTH)
    # 15 Tearoom: small round tables with chairs, a counter
    for x, y in ((70.7, 41.5), (76.5, 43.6), (71.3, 46.6), (82, 41.4), (81.6, 46.7), (87, 44.1)):
        for a in (0, 120, 240):
            p.disc(x + 1.75 * cos(a * pi / 180), y + 1.75 * sin(a * pi / 180), 0.62, CLOTH)
        p.disc(x, y, 1.25, PALE); p.disc(x, y, 0.35, GOLD)
    # 6 Observatory: big telescope on a star floor
    p.disc(11.6, 27.8, 6.6, "#22304f"); p.disc(11.6, 27.8, 4.9, "#2c3f66")
    p.poly([(8.2, 32.4), (6.6, 30.8), (13.6, 22.6), (16, 25)], GOLD); p.disc(10.8, 28.4, 1.5, DARK)
    # 17 Laboratory: benches with glass
    p.box(27.5, 24.4, 10.4, 1.7, WOOD); p.box(32.3, 29.5, 1.6, 7, WOOD); p.box(26, 29.7, 5, 2.2, WOOD)
    for x, y, c in ((24, 24.4, WATER), (26, 24.4, RED), (28.5, 24.4, "#7fd07a"), (30.6, 24.4, WATER), (32.3, 27.6, GOLD), (32.3, 30, WATER), (25, 29.7, "#7fd07a"), (27, 29.7, WATER)):
        p.disc(x, y, 0.55, c)
    # 18 Clockwork: meshed gears and a clock face
    for x, y, r, c in ((26, 42.6, 4, GOLD), (20.9, 40, 1.9, "#b87333"), (30.6, 38.9, 1.9, "#b87333"), (21.4, 46.8, 1.8, GOLD), (30.9, 47, 1.7, GOLD)):
        n = max(8, int(r * 5))
        p.poly([(x + (r if i % 4 < 2 else r * 0.83) * cos(i * pi / (2 * n)), y + (r if i % 4 < 2 else r * 0.83) * sin(i * pi / (2 * n))) for i in range(4 * n)], c)
        p.disc(x, y, r * 0.5, PALE if r > 3 else DARK)
    p.line([(26, 42.6), (26, 41.1)], INK, 0.3); p.line([(26, 42.6), (27.2, 43.1)], INK, 0.3)
    # 19 Astral Archives: star map on a night floor, curved shelves
    p.disc(9.8, 44.6, 5.2, "#2a1f55"); p.disc(9.8, 44.6, 3.4, "#46358a"); p.disc(9.8, 44.6, 0.9, PALE)
    for a in range(0, 360, 45):
        p.disc(9.8 + 3.4 * cos(a * pi / 180), 44.6 + 3.4 * sin(a * pi / 180), 0.4, GOLD)
    # 2 Pools
    p.disc(9.4, 57.6, 3.4, WATER, 2.3); p.disc(8.2, 63.4, 2.4, WATER, 1.8); p.disc(9.8, 68.5, 3.8, WATER, 2.1)
    # 9 Endless Corridor: doors along both sides, long runner
    p.box(32.9, 56, 28.5, 1.7, "#5a3f86")
    for i, c in enumerate((CLOTH, "#2f6f73", GOLD, "#5a3f86", GREEN, CLOTH, "#2f6f73", GOLD)):
        x = 19.6 + i * 3.8
        if abs(x - 43.5) > 1.8:
            p.box(x, 53.2, 1.8, 0.9, c)
        if min(abs(x - 25), abs(x - 41)) > 1.8:
            p.box(x, 58.7, 1.8, 0.9, c)
    # 20 Apothecary: counter ring of bottles, herbs
    p.disc(25, 67, 2.5, WOOD, 1.7); p.disc(24.3, 66.8, 0.6, PALE); p.disc(25.9, 67.2, 0.5, "#7fd07a")
    for a, c in ((0, GREEN), (35, WATER), (70, RED), (110, GOLD), (145, GREEN), (180, "#9370db"), (215, GREEN), (325, RED)):
        p.disc(25 + 5.7 * cos(a * pi / 180), 66.6 + 4.7 * sin(a * pi / 180), 0.75, c)
    # 21 Throne Room: dais with a throne, carpet, crystals
    p.box(41, 64.6, 2.4, 7, "#5a3f86"); p.disc(41, 69, 3.6, PALE, 2.6); p.box(41, 69.4, 2.1, 2.1, GOLD); p.box(41, 69.2, 1.2, 1.3, "#5a3f86")
    for x, y in ((36, 63.6), (46.3, 63.6), (36, 69.6), (46.3, 69.6)):
        p.poly([(x, y - 1.2), (x + 0.8, y), (x, y + 1.2), (x - 0.8, y)], "#b9a4ea")
    # 1 Hall of Whispers: two rows of pillars, dark runner
    p.box(63.3, 56, 21, 1.7, "#3c2b33")
    for i in range(6):
        for y in (54, 57.9):
            p.disc(54 + i * 3.7, y, 0.7, PALE)
    # 7 Neglected Archives: rows of shelves
    for i in range(5):
        p.box(79.6 + i * 3.7, 55 if i % 2 else 55.4, 1.5, 4.8, DARK)
        p.box(81.3 + i * 3.7, 58.6, 0.9, 0.7, PALE)
    # 4 Cursed Tome: chained book on a round plinth
    for a in (45, 135, 225, 315):
        p.line([(57.9, 66.6), (57.9 + 6 * cos(a * pi / 180), 66.6 + 5 * sin(a * pi / 180))], INK, 0.4)
    p.disc(57.9, 66.6, 2.9, STONE); p.box(57.9, 66.6, 3.4, 2.4, RED); p.line([(57.9, 65.5), (57.9, 67.7)], INK, 0.25)
    # 11 Shroud's Heart: a black, many-armed hole in the floor
    p.poly([(72.5 + (4.9 if i % 2 == 0 else 2) * cos(i * pi / 9), 66.7 + (4.3 if i % 2 == 0 else 1.8) * sin(i * pi / 9)) for i in range(18)], "#120d14")
    p.disc(72.5, 66.7, 1.1, RED)
    # 12 Mimic's Lair: a toothed chest, with furniture round it
    p.box(89.2, 67.6, 4.6, 3, WOOD); p.box(89.2, 67.6, 4.6, 0.9, RED)
    for i in range(5):
        p.poly([(87.4 + i * 0.9, 67.1), (88 + i * 0.9, 67.1), (87.7 + i * 0.9, 67.8)], PALE, None)
    p.box(83, 65, 1.6, 3.6, DARK); p.box(95.2, 69, 1.6, 3.6, DARK); p.disc(84, 70.2, 0.9, CLOTH); p.disc(94.3, 64.3, 0.9, CLOTH)


def main():
    data = json.loads((ROOT / "assets/data/dungeonRooms.json").read_text(encoding="utf-8"))
    wings = json.loads((ROOT / "assets/data/wings.json").read_text(encoding="utf-8"))
    wing_of = {room: number for number, wing in wings.items() for room in wing["rooms"]}
    if set(ROOMS) != set(data) or set(ROOMS) != set(wing_of):
        raise SystemExit("the rooms drawn here are not the rooms in assets/data")
    heart_wing = next(number for number, wing in wings.items() if wing.get("special"))
    shapes = [("heart", HEART, heart_wing, wings[heart_wing]["name"])] + [(n, s, wing_of[n], data[n]["name"]) for n, s in ROOMS.items()]

    def rooms_only(ground=GROUND, wall=STONE, door="#a98f6d", tint=lambda c: c):
        plan = Plan(ground)
        for _, shape, _, _ in shapes:
            plan.grow(shape, WALL + 0.18, INK)
        for _, shape, _, _ in shapes:
            plan.grow(shape, WALL, wall)
        openings(plan, door)
        for number, shape, wing, _ in shapes:
            plan.poly(shape, tint(FLOOR_OF.get(number, FLOORS[wing])), None)
        return plan

    walls = Plan(fill="black")
    for _, shape, _, _ in shapes:
        walls.grow(shape, WALL, "white")
    openings(walls, "black")
    for _, shape, _, _ in shapes:
        walls.poly(shape, "black", None)

    OUT.mkdir(parents=True, exist_ok=True)
    walls.img.resize((W, H), Image.LANCZOS).convert("L").save(OUT / "map-walls.png")
    rooms_only().save("map-plan-empty.png")
    lines = rooms_only("#f3ead6", INK, "#f3ead6", lambda c: "#" + "".join(f"{(int(c[i:i + 2], 16) + 3 * int(q, 16)) // 4:02x}" for i, q in ((1, "f3"), (3, "ea"), (5, "d6"))))
    lines.lines = True
    furnish(lines)
    lines.save("map-plan-lines.png")
    plan = rooms_only()
    furnish(plan)
    small = plan.save("map-plan.png")

    d = ImageDraw.Draw(small)
    font = ImageFont.load_default(30)
    for _, shape, _, name in shapes:
        x = (min(a for a, _ in shape) + max(a for a, _ in shape)) / 2 * W / 100
        y = (min(b for _, b in shape) + max(b for _, b in shape)) / 2 * W / 100
        d.multiline_text((x, y), name.replace("The ", "").replace(" ", "\n"), font=font, fill="white", stroke_width=5, stroke_fill="black", anchor="mm", align="center")
    small.save(OUT / "map-plan-labels.png")

    rooms = [{"id": number, "name": name, "wing": wings[wing]["id"],
              "polygon": [[round(x, 2), round(y / 0.75, 2)] for x, y in shape]} for number, shape, wing, name in shapes]
    (OUT / "map-rooms.json").write_text(json.dumps({"aspect": "4:3", "rooms": rooms}, indent=1), encoding="utf-8")
    for r in sorted(rooms, key=lambda r: min(max(p[0] for p in r["polygon"]) - min(p[0] for p in r["polygon"]), 1000)):
        xs, ys = [p[0] for p in r["polygon"]], [p[1] * 0.75 for p in r["polygon"]]
        print(f'{r["name"]:24} {max(xs) - min(xs):5.1f} x {max(ys) - min(ys):4.1f}  % of the width')


if __name__ == "__main__":
    main()
