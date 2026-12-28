"""Draw a plain block plan of the whole library from above, for Gemini to draw over (no AI, no cost).

Every room is its own closed shape with wall around it, so a finished map can be cut into one piece per room.
Units: the map is 100 wide and 75 high (4:3). Names and wings come from assets/data, only the shapes are here.
Run from the main checkout's root (it writes to .superpowers/heart-of-the-library/map/):
  python <checkout>/scripts/heart-art/sketch_map.py           # stops at the first file that is already there
  python <checkout>/scripts/heart-art/sketch_map.py --again   # replaces them; map-ring-rooms.json is what ring_map.py starts from
Writes map-plan.png (what the model sees, no text), the same plan as thin lines (map-plan-lines.png) and with empty rooms
(map-plan-empty.png) for styles that the colored blocks would push toward painting, map-plan-labels.png (for people), map-walls.png (white where wall
should be, for measuring) and map-rooms.json (each room's outline, in percent of the picture's width and height).

Round 2 puts the rooms in one building with hallways, in three layouts (LAYOUTS). For each it writes map-<layout>-plan.png,
map-<layout>-labels.png and map-<layout>-rooms.json, which also holds the hallways and doors. It stops if rooms overlap, if a
door does not join two spaces, or if a room cannot be reached from the Heart.
"""
import json
import sys
from math import cos, pi, sin
from pathlib import Path

import numpy as np
from PIL import Image, ImageColor, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(".superpowers/heart-of-the-library/map")
W, H = 2400, 1800
SS = 2                       # drawn at twice the size, then shrunk
K = W * SS / 100             # pixels per unit
WALL = 0.95                  # wall thickness around a room, in units


def target(name):
    """Where a file goes. Stops rather than replace one, unless called with --again."""
    if (OUT / name).exists() and "--again" not in sys.argv:
        sys.exit(f"{name} exists; add --again to replace it")
    return OUT / name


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
    def __init__(self, fill=GROUND, high=H):
        self.high = high
        self.img = Image.new("RGB", (W * SS, high * SS), fill)
        self.d = ImageDraw.Draw(self.img)
        self.lines = False                       # True: outlines only, no filled blocks

    def save(self, name):
        small = self.img.resize((W, self.high), Image.LANCZOS)
        small.save(target(name))
        return small

    def room(self, number):
        """Called before each room's furniture is drawn."""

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
    p.room("heart")
    # Heart: round desk on a rug, grand stair at the top, bookcases on the slanted walls, armchairs
    p.disc(50, 37.5, 7, CLOTH); p.disc(50, 37.5, 3.6, WOOD); p.disc(50, 37.5, 2.2, FLOORS["6"])
    for i in range(6):
        p.box(41.6 + i * 0.7, 27.6, 0.7, 5, PALE if i % 2 else GOLD)
    for x, y, s in ((38.4, 28, 1), (61.6, 28, -1), (38.4, 46, -1), (61.6, 46, 1)):
        p.poly([(x - 2, y + 1.6 * s), (x + 1.6, y - 2 * s), (x + 2.4, y - 1.2 * s), (x - 1.2, y + 2.4 * s)], WOOD)
    for x, y in ((40, 43), (42.5, 45), (57.5, 45), (60, 43), (58.5, 29.5), (61.3, 33)):
        p.disc(x, y, 0.95, CLOTH)
    p.room("5")
    # 5 Riddle: a maze
    for r, gap in ((0, 28.5), (2, 24.8)):
        x0, y0, x1, y1 = 22 + r, 7 + r, 30.5 - r, 18 - r
        p.line([(gap - 0.9, y1), (x0, y1), (x0, y0), (x1, y0), (x1, y1), (gap + 0.9, y1)], STONE, 0.6)
    for a, b in (((22, 12.5), (24, 12.5)), ((28.5, 10.5), (30.5, 10.5)), ((26.2, 16), (26.2, 18)), ((26.2, 9), (26.2, 11))):
        p.line([a, b], STONE, 0.6)
    p.box(26.2, 13.2, 1.1, 1.3, GOLD)
    p.room("8")
    # 8 Study: writing desk, chair, papers, bookcases
    p.box(38.8, 12.8, 5.4, 2.8, WOOD); p.box(38, 12.8, 1.2, 1.5, PALE); p.disc(40.6, 12.4, 0.45, GOLD); p.disc(38.8, 15.6, 0.95, CLOTH)
    p.box(38.8, 6.4, 9, 1.4, DARK); p.box(34.4, 17, 1.2, 3.6, DARK)
    p.room("10")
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
    p.room("13")
    # 13 Alcove: busts round the curve, reading table with scrolls
    for a in (-75, -45, -15, 15, 45, 75):
        p.disc(69.7 + 6.1 * cos(a * pi / 180), 12.5 + 5.7 * sin(a * pi / 180), 0.75, PALE)
    p.disc(70, 12.5, 2.5, WOOD); p.box(69.6, 12, 2, 0.5, PALE); p.box(70.4, 13, 2, 0.5, PALE)
    p.room("3")
    # 3 Garden: fountain, trees, paths
    p.line([(82, 21), (88.5, 13.5), (94, 9)], PALE, 1.1)
    p.disc(88.5, 13.5, 2.9, PALE); p.disc(88.5, 13.5, 2.3, WATER); p.disc(88.5, 13.5, 0.6, PALE)
    for x, y, r in ((82.6, 9, 1.7), (94.2, 17.6, 1.8), (88.3, 6.9, 1.4), (82, 15.5, 1.4), (90.3, 19.6, 1.5), (94.8, 12.3, 1.2)):
        p.disc(x, y, r, GREEN)
    p.room("14")
    # 14 Ballroom: polished dance floor with a star, chandelier in the middle
    p.box(74.9, 30.5, 13, 9.8, GOLD); p.box(74.9, 30.5, 11.8, 8.6, "#dcaa8f")
    p.poly([(74.9 + (3.6 if i % 2 == 0 else 1.5) * cos(i * pi / 8), 30.5 + (3.6 if i % 2 == 0 else 1.5) * sin(i * pi / 8)) for i in range(16)], CLOTH)
    p.disc(74.9, 30.5, 1.2, GOLD)
    p.room("16")
    # 16 Stage: boards with a red curtain behind, footlights, seats
    p.poly([(87.2, 25), (96.4, 25), (96.4, 30.6)] + arc(91.8, 30.6, 4.6, 1.6, 0, 180, 14), WOOD)
    p.box(91.8, 25.5, 9.2, 1.1, RED); p.box(87.6, 27.5, 0.9, 4, RED); p.box(96, 27.5, 0.9, 4, RED)
    for x in (90.4, 92, 93.6, 95.2):
        p.box(x, 33.6, 1, 0.8, CLOTH); p.box(x, 35.1, 1, 0.8, CLOTH)
    p.room("15")
    # 15 Tearoom: small round tables with chairs, a counter
    for x, y in ((70.7, 41.5), (76.5, 43.6), (71.3, 46.6), (82, 41.4), (81.6, 46.7), (87, 44.1)):
        for a in (0, 120, 240):
            p.disc(x + 1.75 * cos(a * pi / 180), y + 1.75 * sin(a * pi / 180), 0.62, CLOTH)
        p.disc(x, y, 1.25, PALE); p.disc(x, y, 0.35, GOLD)
    p.room("6")
    # 6 Observatory: big telescope on a star floor
    p.disc(11.6, 27.8, 6.6, "#22304f"); p.disc(11.6, 27.8, 4.9, "#2c3f66")
    p.poly([(8.2, 32.4), (6.6, 30.8), (13.6, 22.6), (16, 25)], GOLD); p.disc(10.8, 28.4, 1.5, DARK)
    p.room("17")
    # 17 Laboratory: benches with glass
    p.box(27.5, 24.4, 10.4, 1.7, WOOD); p.box(32.3, 29.5, 1.6, 7, WOOD); p.box(26, 29.7, 5, 2.2, WOOD)
    for x, y, c in ((24, 24.4, WATER), (26, 24.4, RED), (28.5, 24.4, "#7fd07a"), (30.6, 24.4, WATER), (32.3, 27.6, GOLD), (32.3, 30, WATER), (25, 29.7, "#7fd07a"), (27, 29.7, WATER)):
        p.disc(x, y, 0.55, c)
    p.room("18")
    # 18 Clockwork: meshed gears and a clock face
    for x, y, r, c in ((26, 42.6, 4, GOLD), (20.9, 40, 1.9, "#b87333"), (30.6, 38.9, 1.9, "#b87333"), (21.4, 46.8, 1.8, GOLD), (30.9, 47, 1.7, GOLD)):
        n = max(8, int(r * 5))
        p.poly([(x + (r if i % 4 < 2 else r * 0.83) * cos(i * pi / (2 * n)), y + (r if i % 4 < 2 else r * 0.83) * sin(i * pi / (2 * n))) for i in range(4 * n)], c)
        p.disc(x, y, r * 0.5, PALE if r > 3 else DARK)
    p.line([(26, 42.6), (26, 41.1)], INK, 0.3); p.line([(26, 42.6), (27.2, 43.1)], INK, 0.3)
    p.room("19")
    # 19 Astral Archives: star map on a night floor, curved shelves
    p.disc(9.8, 44.6, 5.2, "#2a1f55"); p.disc(9.8, 44.6, 3.4, "#46358a"); p.disc(9.8, 44.6, 0.9, PALE)
    for a in range(0, 360, 45):
        p.disc(9.8 + 3.4 * cos(a * pi / 180), 44.6 + 3.4 * sin(a * pi / 180), 0.4, GOLD)
    p.room("2")
    # 2 Pools
    p.disc(9.4, 57.6, 3.4, WATER, 2.3); p.disc(8.2, 63.4, 2.4, WATER, 1.8); p.disc(9.8, 68.5, 3.8, WATER, 2.1)
    p.room("9")
    # 9 Endless Corridor: doors along both sides, long runner
    p.box(32.9, 56, 28.5, 1.7, "#5a3f86")
    for i, c in enumerate((CLOTH, "#2f6f73", GOLD, "#5a3f86", GREEN, CLOTH, "#2f6f73", GOLD)):
        x = 19.6 + i * 3.8
        if abs(x - 43.5) > 1.8:
            p.box(x, 53.2, 1.8, 0.9, c)
        if min(abs(x - 25), abs(x - 41)) > 1.8:
            p.box(x, 58.7, 1.8, 0.9, c)
    p.room("20")
    # 20 Apothecary: counter ring of bottles, herbs
    p.disc(25, 67, 2.5, WOOD, 1.7); p.disc(24.3, 66.8, 0.6, PALE); p.disc(25.9, 67.2, 0.5, "#7fd07a")
    for a, c in ((0, GREEN), (35, WATER), (70, RED), (110, GOLD), (145, GREEN), (180, "#9370db"), (215, GREEN), (325, RED)):
        p.disc(25 + 5.7 * cos(a * pi / 180), 66.6 + 4.7 * sin(a * pi / 180), 0.75, c)
    p.room("21")
    # 21 Throne Room: dais with a throne, carpet, crystals
    p.box(41, 64.6, 2.4, 7, "#5a3f86"); p.disc(41, 69, 3.6, PALE, 2.6); p.box(41, 69.4, 2.1, 2.1, GOLD); p.box(41, 69.2, 1.2, 1.3, "#5a3f86")
    for x, y in ((36, 63.6), (46.3, 63.6), (36, 69.6), (46.3, 69.6)):
        p.poly([(x, y - 1.2), (x + 0.8, y), (x, y + 1.2), (x - 0.8, y)], "#b9a4ea")
    p.room("1")
    # 1 Hall of Whispers: two rows of pillars, dark runner
    p.box(63.3, 56, 21, 1.7, "#3c2b33")
    for i in range(6):
        for y in (54, 57.9):
            p.disc(54 + i * 3.7, y, 0.7, PALE)
    p.room("7")
    # 7 Neglected Archives: rows of shelves
    for i in range(5):
        p.box(79.6 + i * 3.7, 55 if i % 2 else 55.4, 1.5, 4.8, DARK)
        p.box(81.3 + i * 3.7, 58.6, 0.9, 0.7, PALE)
    p.room("4")
    # 4 Cursed Tome: chained book on a round plinth
    for a in (45, 135, 225, 315):
        p.line([(57.9, 66.6), (57.9 + 6 * cos(a * pi / 180), 66.6 + 5 * sin(a * pi / 180))], INK, 0.4)
    p.disc(57.9, 66.6, 2.9, STONE); p.box(57.9, 66.6, 3.4, 2.4, RED); p.line([(57.9, 65.5), (57.9, 67.7)], INK, 0.25)
    p.room("11")
    # 11 Shroud's Heart: a black, many-armed hole in the floor
    p.poly([(72.5 + (4.9 if i % 2 == 0 else 2) * cos(i * pi / 9), 66.7 + (4.3 if i % 2 == 0 else 1.8) * sin(i * pi / 9)) for i in range(18)], "#120d14")
    p.disc(72.5, 66.7, 1.1, RED)
    p.room("12")
    # 12 Mimic's Lair: a toothed chest, with furniture round it
    p.box(89.2, 67.6, 4.6, 3, WOOD); p.box(89.2, 67.6, 4.6, 0.9, RED)
    for i in range(5):
        p.poly([(87.4 + i * 0.9, 67.1), (88 + i * 0.9, 67.1), (87.7 + i * 0.9, 67.8)], PALE, None)
    p.box(83, 65, 1.6, 3.6, DARK); p.box(95.2, 69, 1.6, 3.6, DARK); p.disc(84, 70.2, 0.9, CLOTH); p.disc(94.3, 64.3, 0.9, CLOTH)


# Round 2. Rooms and hallways are given by the middle of their walls, so two neighbors that name the same line share one wall.
# Doors are (x, y, way) as above; stairs are doors to the outside.
THIN = 1.1                   # a wall between two rooms
OUTER = 0.95                 # what the outer wall adds to half of that
NAVY, HALL, RUNNER = "#141b2a", "#8b8273", "#6a5a4c"
WING_FLOORS = {**FLOORS, "1": "#7c8a5c", "5": "#5d5a63", "6": "#e2b263"}         # greener Archives, so no two wings are both brown

LAYOUTS = {
    # A hallway from end to end, through the Heart. Two side halls go up to the Archives.
    "spine": {
        "aspect": "16:9", "tall": 56.25,
        "rooms": {
            "heart": rect(36, 17, 64, 42.5, 5.5),
            "5": rect(31, 3.5, 40, 17), "8": rect(40, 3.5, 49, 17), "10": rect(49, 3, 60.5, 17),
            "13": [(60.5, 17)] + arc(64.75, 7.5, 4.25, 4.5, 180, 360, 24) + [(69, 17)],
            "6": arc(10.6, 28, 7.6, 7.6), "19": rect(5.5, 8, 18, 20, 3.5), "17": rect(18, 3.5, 31, 12.5), "18": rect(18, 12.5, 31, 25.5),
            "16": rect(69, 3.5, 83, 13), "14": rect(69, 13, 83, 25.5), "15": rect(83, 14.5, 97, 25.5),
            "3": [(83, 4.5), (90, 3), (96, 5), (97, 9), (97, 14.5), (83, 14.5)],
            "20": rect(16.5, 30.5, 26.5, 42.5, 3), "21": rect(26.5, 30.5, 36, 42.5), "9": rect(16.5, 42.5, 46, 51),
            "2": [(4.5, 38.5), (9, 37.3), (16.5, 38.5), (16.5, 51), (11, 52.5), (5, 51.5), (3, 47.5), (4.2, 44), (3, 41)],
            "4": rect(64, 30.5, 75, 42.5, 2.5), "11": rect(75, 30.5, 86, 42.5, 2), "12": rect(86, 30.5, 97, 42.5),
            "1": rect(54, 42.5, 77, 51), "7": rect(77, 42.5, 97, 51),
        },
        "halls": [(18.2, 25.5, 36, 30.5), (64, 25.5, 97, 30.5), (31, 17, 36, 30.5), (64, 17, 69, 30.5), (46, 42.5, 54, 53)],
        "doors": [(36, 28, "v"), (64, 28, "v"), (50, 42.5, "h"), (54.75, 17, "h"), (18.2, 28, "v"), (25, 25.5, "h"), (24.5, 12.5, "h"), (18, 14.8, "v"),
                  (33.5, 17, "h"), (40, 10, "v"), (49, 10, "v"), (60.5, 12, "v"), (66.5, 17, "h"), (69, 20, "v"), (76, 13, "h"), (83, 20, "v"),
                  (90, 25.5, "h"), (90, 14.5, "h"), (21.5, 30.5, "h"), (31, 30.5, "h"), (31, 42.5, "h"), (46, 46.7, "v"), (16.5, 46.7, "v"),
                  (69.5, 30.5, "h"), (80.5, 30.5, "h"), (91.5, 30.5, "h"), (54, 46.7, "v"), (77, 46.7, "v"), (91.5, 42.5, "h")],
        "stairs": [(97, 28, "v"), (50, 53, "h")],
    },
    # A hallway all round the Heart, with an entrance hall from below and one side hall in the Spire.
    "ring": {
        "aspect": "4:3", "tall": 75,
        "rooms": {
            "heart": rect(35, 25, 65, 49, 5.5),
            "5": rect(22, 5, 35, 20), "8": rect(35, 5, 46, 20), "10": rect(46, 3.5, 63, 20), "13": [(63, 5)] + arc(69.5, 12.5, 7, 7.5, -90, 90, 24) + [(63, 20)],
            "6": arc(11.2, 28.2, 7.8, 7.8), "17": rect(19, 20, 30, 36), "18": rect(16, 40.5, 30, 54, 1.8), "19": rect(3, 40.5, 16, 53.5, 3.8),
            "14": rect(70, 20, 85, 34.5), "16": rect(85, 21, 97, 34.5), "15": rect(70, 34.5, 83, 54),
            "3": [(83, 34.5), (95, 34.5), (97, 39), (96, 45), (97, 50), (94, 54), (83, 54)],
            "9": rect(17.5, 54, 46.5, 61.5), "20": rect(17.5, 61.5, 32, 71.5, 3.2), "21": rect(32, 61.5, 46.5, 72),
            "2": [(5, 55.5), (10, 54.5), (17.5, 55), (17.5, 66), (16, 70), (11, 72), (5.5, 71), (3, 66), (4.4, 61.5), (3, 58)],
            "1": rect(53.5, 54, 74, 61.5), "7": rect(74, 54, 97, 61.5), "4": rect(53.5, 61.5, 66, 72, 2.6), "11": rect(66, 61.5, 79.5, 72, 2.2), "12": rect(79.5, 61.5, 97, 72),
        },
        "halls": [(30, 20, 70, 25), (30, 49, 70, 54), (30, 20, 35, 54), (65, 20, 70, 54), (7, 36, 35, 40.5), (46.5, 49, 53.5, 72)],
        "doors": [(50, 25, "h"), (50, 49, "h"), (35, 37, "v"), (65, 37, "v"), (32.5, 20, "h"), (35, 12.5, "v"), (40.5, 20, "h"), (54.5, 20, "h"), (63, 12.5, "v"),
                  (66.5, 20, "h"), (30, 28, "v"), (19, 28.2, "v"), (11.2, 36, "h"), (23, 40.5, "h"), (9.8, 40.5, "h"), (16, 47, "v"),
                  (70, 27, "v"), (85, 28, "v"), (76.5, 34.5, "h"), (70, 44, "v"), (83, 44, "v"), (38, 54, "h"), (17.5, 57.8, "v"), (24.7, 61.5, "h"), (39.2, 61.5, "h"),
                  (62, 54, "h"), (74, 57.8, "v"), (59.7, 61.5, "h"), (70, 61.5, "h"), (88, 61.5, "h")],
        "stairs": [(50, 72, "h")],
    },
    # Rooms wall to wall, most of them touching the Heart or a neighbor, and three short halls.
    "compact": {
        "aspect": "4:3", "tall": 75,
        "rooms": {
            "heart": rect(34, 23, 66, 47, 2),
            "5": rect(25.5, 5, 38.5, 23), "8": rect(38.5, 5, 48.5, 23), "10": rect(48.5, 3.2, 64, 23), "13": [(64, 23)] + arc(70, 11, 6, 7, 180, 360, 24) + [(76, 23)],
            "6": arc(15, 13.7, 10.5, 10.5), "17": rect(3, 24.2, 18.5, 36), "18": rect(18.5, 24.2, 34, 42), "19": rect(3, 36, 18.5, 47, 3),
            "3": [(76, 6), (83, 4.2), (91, 5.5), (95.5, 9), (97, 15), (97, 23), (76, 23)], "14": rect(66, 23, 83, 37), "16": rect(83, 23, 97, 37), "15": rect(71, 37, 97, 47),
            "2": [(3, 47), (17, 47), (17, 64), (15.5, 68.5), (10, 71), (5, 69.5), (3, 64.5), (4.3, 59), (3, 53.5)],
            "9": rect(17, 47, 45, 54.5), "20": rect(17, 54.5, 32, 69.5, 3.2), "21": rect(32, 54.5, 48, 71),
            "1": rect(51, 47, 73, 54.5), "7": rect(73, 47, 97, 54.5), "4": rect(48, 54.5, 62.5, 71, 3), "11": rect(62.5, 54.5, 79, 71, 2.5), "12": rect(79, 54.5, 97, 70),
        },
        "halls": [(18.5, 42, 34, 47), (66, 37, 71, 47), (45, 47, 51, 54.5)],
        "doors": [(43.5, 23, "h"), (56, 23, "h"), (38.5, 14, "v"), (64, 16, "v"), (15, 24.2, "h"), (18.5, 30, "v"), (18.5, 40.6, "v"), (26, 42, "h"), (34, 43.7, "v"), (26, 47, "h"),
                  (66, 30, "v"), (66, 41, "v"), (68.5, 37, "h"), (71, 42, "v"), (83, 30, "v"), (79.5, 23, "h"), (68.5, 47, "h"),
                  (48, 47, "h"), (45, 50.7, "v"), (51, 50.7, "v"), (17, 50.7, "v"), (24.5, 54.5, "h"), (40, 54.5, "h"), (73, 50.7, "v"), (56, 54.5, "h"), (69, 54.5, "h"), (88, 54.5, "h")],
        "stairs": [],
    },
}
TURNED = {("spine", "13"), ("compact", "13"), ("ring", "15")}       # furniture turned a quarter: the Alcove's round end is up here, the Tearoom is tall


def inset(pts, by):
    """The polygon with every side moved inward by `by`."""
    pts = [p for i, p in enumerate(pts) if abs(p[0] - pts[i - 1][0]) + abs(p[1] - pts[i - 1][1]) > 1e-6]
    n = len(pts)
    turn = 1 if sum(pts[i - 1][0] * pts[i][1] - pts[i][0] * pts[i - 1][1] for i in range(n)) > 0 else -1
    normals = []
    for i in range(n):                                               # side i runs from point i to i + 1
        (a, b), (c, d) = pts[i], pts[(i + 1) % n]
        size = ((c - a) ** 2 + (d - b) ** 2) ** 0.5
        normals.append((-(d - b) / size * turn, (c - a) / size * turn))
    out = []
    for i, (x, y) in enumerate(pts):
        (a, b), (c, d) = normals[i - 1], normals[i]
        k = by / (1 + a * c + b * d)
        out.append((x + (a + c) * k, y + (b + d) * k))
    return out


class Placed(Plan):
    """Draws round 1's furniture in new rooms: places stretch with the room, objects keep their proportions."""
    def __init__(self, floors, turned, **kw):
        super().__init__(**kw)
        self.floors, self.turned = floors, turned

    def room(self, number):
        def box(shape):
            xs, ys = zip(*shape)
            return (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, max(xs) - min(xs), max(ys) - min(ys)
        self.src, self.dst, self.up = box({"heart": HEART, **ROOMS}[number]), box(self.floors[number]), number in self.turned
        w, h = self.src[2:] if not self.up else self.src[3:1:-1]
        self.sx, self.sy = self.dst[2] / w, self.dst[3] / h
        self.s = min(self.sx, self.sy, 1.4)

    def at(self, x, y):
        x, y = x - self.src[0], y - self.src[1]
        if self.up:
            x, y = y, -x
        return self.dst[0] + x * self.sx, self.dst[1] + y * self.sy

    def poly(self, pts, fill, line=INK, w=0.16):
        cx, cy = ((min(c) + max(c)) / 2 for c in zip(*pts))
        x, y = self.at(cx, cy)
        super().poly([(x + (a - cx) * self.s, y + (b - cy) * self.s) for a, b in pts], fill, line, w)

    def box(self, x, y, w, h, c):
        x, y = self.at(x, y)
        wide, high = w > 0.45 * self.src[2], h > 0.45 * self.src[3]
        if self.up:
            w, h, wide, high = h, w, high, wide
        w, h = w * (self.sx if wide else self.s), h * (self.sy if high else self.s)
        super().poly(rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2), c)

    def disc(self, x, y, r, c, ry=None):
        x, y = self.at(x, y)
        super().poly(arc(x, y, r * self.s, (ry or r) * self.s), c)

    def line(self, pts, c, w=0.4):
        super().line([self.at(x, y) for x, y in pts], c, w)

    def fill_pockets(self):
        """Ground shut in between walls becomes wall. Worked out at an eighth of the size, which is plenty."""
        small = self.img.resize((self.img.width // 8, self.img.height // 8), Image.NEAREST)
        stone = ImageColor.getrgb(STONE)
        mask = Image.fromarray((np.array(small) == stone).all(axis=2).astype(np.uint8) * 255).copy()       # a copy, as floodfill cannot change a read-only image
        ImageDraw.floodfill(mask, (0, 0), 128)                      # what the outside reaches
        self.img.paste(stone, None, mask.point(lambda v: 255 if v == 0 else 0).filter(ImageFilter.MaxFilter(3)).resize(self.img.size, Image.NEAREST))


def check_layout(name, floors, halls, layout):
    """Stop on overlaps, doors to nowhere, rooms that cannot be reached, and rooms under 6% of the width."""
    k, size = 10, (1000, round(layout["tall"] * 10))
    used, spaces = Image.new("I", size, 0), {}
    names = ["-", *floors, "hall"]
    for i, shape in enumerate(list(floors.values()) + halls, 1):
        one = Image.new("1", size)
        ImageDraw.Draw(one).polygon([(x * k, y * k) for x, y in shape], fill=1)
        i = min(i, len(names) - 1)
        over = {v for _, v in Image.composite(used, Image.new("I", size, 0), one).convert("L").getcolors()} - {0}
        if over - ({i} if names[i] == "hall" else set()):
            raise SystemExit(f"{name}: {names[i]} overlaps {[names[v] for v in over]}")
        used.paste(i, None, one)
    links = {n: set() for n in names}
    for x, y, way in layout["doors"]:
        reach = THIN / 2 + 0.5
        a, b = (names[used.getpixel((round((x + dx) * k), round((y + dy) * k)))] for dx, dy in
                (((0, -reach), (0, reach)) if way == "h" else ((-reach, 0), (reach, 0))))
        if a == b or "-" in (a, b):
            raise SystemExit(f"{name}: the door at {x}, {y} joins {a} and {b}")
        links[a].add(b); links[b].add(a)
    seen, todo = set(), ["heart"]
    while todo:
        n = todo.pop()
        if n not in seen:
            seen.add(n); todo += links[n]
    if set(floors) - seen:
        raise SystemExit(f"{name}: no way to {set(floors) - seen}")
    for n, shape in floors.items():
        if min(max(c) - min(c) for c in zip(*shape)) < 6:
            raise SystemExit(f"{name}: {n} is under 6% of the width")


def draw_layout(name, wings, about):
    layout = LAYOUTS[name]
    if set(layout["rooms"]) != set(about):
        raise SystemExit(f"{name}: the rooms drawn here are not the rooms in assets/data")
    tall = layout["tall"]
    floors = {n: inset(shape, THIN / 2) for n, shape in layout["rooms"].items()}
    halls = [inset(rect(*h), THIN / 2) for h in layout["halls"]]
    check_layout(name, floors, halls, layout)

    p = Placed(floors, {n for where, n in TURNED if where == name}, fill=NAVY, high=round(tall * W / 100))
    cells = list(layout["rooms"].values()) + [rect(*h) for h in layout["halls"]]
    for by, color in ((OUTER + 0.18, INK), (OUTER, STONE)):
        for cell in cells:
            p.grow(cell, by, color)
    p.fill_pockets()
    for hall in halls:
        Plan.poly(p, hall, HALL, None)
    for x0, y0, x1, y1 in layout["halls"]:                       # a runner along the middle of each hall
        x, y, across = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 > y1 - y0
        ends = ((x0 + 1.75, y), (x1 - 1.75, y)) if across else ((x, y0 + 1.75), (x, y1 - 1.75))
        Plan.line(p, ends, RUNNER, 1.5)
    for n, shape in floors.items():
        Plan.poly(p, shape, FLOOR_OF.get(n, WING_FLOORS[about[n][0]]), None)
    for x, y, way in layout["doors"]:
        w, h = (2.6, THIN + 0.3) if way == "h" else (THIN + 0.3, 2.6)
        Plan.poly(p, rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2), "#c08a4a")
    for x, y, way in layout["stairs"]:
        for i in range(4):
            a, w, h = i * 0.7 - 0.6, *((4, 0.7) if way == "h" else (0.7, 4))
            cx, cy = (x, y + a) if way == "h" else (x + a, y)
            Plan.poly(p, rect(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2), PALE)
    furnish(p)
    label(p.save(f"map-{name}-plan.png"), [(floors[n], about[n][1]) for n in floors]).save(target(f"map-{name}-labels.png"))

    def percent(shape):
        return [[round(x, 2), round(y / tall * 100, 2)] for x, y in shape]
    rooms = [{"id": n, "name": about[n][1], "wing": wings[about[n][0]]["id"], "polygon": percent(shape)} for n, shape in floors.items()]
    out = {"aspect": layout["aspect"], "rooms": rooms, "halls": [percent(h) for h in halls],
           "doors": [{"at": percent([(x, y)])[0], "way": way} for x, y, way in layout["doors"]]}
    target(f"map-{name}-rooms.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    print(f"\n{name}, {layout['aspect']}")
    report(rooms, tall)

def library():
    """The Heart's wing, and each room's wing and name."""
    data = json.loads((ROOT / "assets/data/dungeonRooms.json").read_text(encoding="utf-8"))
    wings = json.loads((ROOT / "assets/data/wings.json").read_text(encoding="utf-8"))
    wing_of = {room: number for number, wing in wings.items() for room in wing["rooms"]}
    if set(ROOMS) != set(data) or set(ROOMS) != set(wing_of):
        raise SystemExit("the rooms drawn here are not the rooms in assets/data")
    heart_wing = next(number for number, wing in wings.items() if wing.get("special"))
    return wings, {"heart": (heart_wing, wings[heart_wing]["name"]), **{n: (wing_of[n], data[n]["name"]) for n in ROOMS}}


def label(img, shapes):
    d = ImageDraw.Draw(img)
    font = ImageFont.load_default(30)
    for shape, name in shapes:
        x, y = ((min(c) + max(c)) / 2 * W / 100 for c in zip(*shape))
        d.multiline_text((x, y), name.replace("The ", "").replace(" ", "\n"), font=font, fill="white", stroke_width=5, stroke_fill="black", anchor="mm", align="center")
    return img


def report(rooms, tall):
    """The size of each room, smallest first."""
    sizes = [(r["name"], *((max(c) - min(c)) for c in zip(*r["polygon"]))) for r in rooms]
    for name, w, h in sorted(sizes, key=lambda z: min(z[1], z[2] * tall / 100)):
        print(f"{name:24} {w:5.1f} x {h * tall / 100:4.1f}  % of the width")


def main():
    wings, about = library()
    shapes = [(n, s, *about[n]) for n, s in {"heart": HEART, **ROOMS}.items()]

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
    walls.img.resize((W, H), Image.LANCZOS).convert("L").save(target("map-walls.png"))
    rooms_only().save("map-plan-empty.png")
    lines = rooms_only("#f3ead6", INK, "#f3ead6", lambda c: "#" + "".join(f"{(int(c[i:i + 2], 16) + 3 * int(q, 16)) // 4:02x}" for i, q in ((1, "f3"), (3, "ea"), (5, "d6"))))
    lines.lines = True
    furnish(lines)
    lines.save("map-plan-lines.png")
    plan = rooms_only()
    furnish(plan)
    small = plan.save("map-plan.png")

    label(small, [(shape, name) for _, shape, _, name in shapes])
    small.save(target("map-plan-labels.png"))

    rooms = [{"id": number, "name": name, "wing": wings[wing]["id"],
              "polygon": [[round(x, 2), round(y / 0.75, 2)] for x, y in shape]} for number, shape, wing, name in shapes]
    target("map-rooms.json").write_text(json.dumps({"aspect": "4:3", "rooms": rooms}, indent=1), encoding="utf-8")
    report(rooms, 75)
    for name in LAYOUTS:
        draw_layout(name, wings, about)


if __name__ == "__main__":
    main()
