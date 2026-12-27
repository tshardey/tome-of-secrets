"""Turn the grand hall pictures into layers for the Heart of the Library.

The rundown and restored pictures line up exactly, so a repair is a soft-edged patch of the restored
picture laid over the rundown one. Run from the repository root (needs numpy and pillow):
  python scripts/heart-art/export_hall.py
Prints each layer's position as percentages of the room picture.
"""
import json
import os
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

DIR = ".superpowers/heart-of-the-library/source/"
OUT = ".superpowers/heart-of-the-library/hall/"
N = 2048
K = N / 1932  # shapes were read off a 1932px view

FLOOR = [(122, 1398), (690, 1100), (820, 1015), (1112, 1015), (1240, 1100), (1810, 1398), (966, 1886)]
HALL = [(966, 15), (1853, 508), (1853, 1416), (966, 1925), (78, 1416), (78, 508)]
OBJECTS = {
    # The doors were made 10% smaller and slid along the wall to make room for the fireplace.
    "doors": [(150 + .9 * (x - 243), 1393.7 + .9 * (y - 1340)) for x, y in [(238, 885), (255, 760), (300, 640), (360, 560), (430, 510), (510, 540), (570, 610), (608, 710), (618, 745)]] + [(486, 1212), (442, 1229), (428, 1225), (203, 1350), (200, 1367), (163, 1388), (148, 1390)],
    "catalog": [(1216, 960), (1275, 905), (1330, 930), (1445, 1015), (1445, 1190), (1390, 1228), (1228, 1145), (1218, 1080)],
    "bookcase": [(1436, 650), (1508, 602), (1797, 765), (1792, 1395), (1728, 1430), (1600, 1375), (1590, 1418), (1500, 1375), (1522, 1325), (1446, 1282)],
    "booth": [(712, 900), (820, 832), (1112, 832), (1222, 900), (1220, 1085), (1115, 1147), (1035, 1090), (900, 1090), (820, 1147), (712, 1085)],
    "table": [(893, 1125), (930, 1080), (1000, 1080), (1040, 1125), (1030, 1160), (985, 1180), (1012, 1258), (918, 1258), (945, 1180), (900, 1160)],
    "desk": [(1138, 1300), (1180, 1238), (1250, 1238), (1475, 1380), (1468, 1510), (1365, 1572), (1290, 1535), (1140, 1440)],
    "chandelier": [(1240, 215), (1275, 215), (1275, 480), (1345, 550), (1430, 670), (1430, 760), (1385, 850), (1257, 878), (1130, 860), (1070, 770), (1070, 665), (1170, 550), (1240, 480)],
}
# Floor around a repaired object that must also change (broken pieces, or its shadow).
# The fireplace, traced off fireplace-closeup.png, which is a 600px square of the hall seen at 1932px.
CLOSE = lambda pts: [(380 / K + x * 600 / N, 760 / K + y * 600 / N) for x, y in pts]
FIREPLACE = [CLOSE(p) for p in (
    [(470, 430), (490, 320), (510, 200), (560, 90), (590, 10), (650, -50), (710, -95), (770, -60), (850, 20), (890, 90), (905, 190), (932, 260), (910, 350), (890, 450), (870, 550), (800, 620), (700, 732), (640, 712), (580, 692), (530, 640), (510, 560), (480, 470)],
    [(720, 590), (770, 572), (815, 590), (832, 650), (826, 720), (850, 780), (845, 850), (700, 900), (735, 830), (665, 790), (700, 740), (710, 650)],
    [(838, 690), (860, 660), (890, 640), (965, 670), (968, 590), (955, 575), (970, 560), (970, 435), (985, 425), (1000, 440), (1000, 570), (1012, 590), (1003, 700), (1035, 760), (900, 850), (838, 820)],
    [(495, 690), (510, 675), (524, 690), (527, 812), (545, 825), (530, 900), (550, 890), (630, 850), (712, 885), (726, 940), (560, 1020), (465, 1010), (495, 950), (478, 822), (495, 810)],
    [(400, 990), (480, 950), (1000, 695), (1130, 755), (1130, 810), (1112, 850), (1115, 1000), (1095, 1130), (1110, 1300), (1118, 1375), (1335, 1485), (697, 1845), (415, 1685), (425, 1090), (402, 1050)])]
GLASS = [((500 + x / 4) / K, (700 + y / 4) / K) for x, y in [(195, 640), (235, 440), (325, 325), (430, 285), (525, 320), (585, 450), (590, 580), (550, 770), (490, 910), (395, 1040), (300, 1025), (215, 880)]]
FIREBOX = CLOSE([(655, 1590), (650, 1330), (690, 1210), (780, 1130), (860, 1140), (920, 1230), (930, 1500), (800, 1600)])
AROUND = {"hearth": [(484, 1200), (462, 1245), (560, 1280), (650, 1268), (770, 1205), (800, 1140), (760, 1108), (704, 1085), (700, 925), (655, 895), (645, 690), (560, 675), (492, 700), (486, 960)],
          "desk": [(1120, 1290), (1260, 1225), (1545, 1440), (1540, 1500), (1420, 1600), (1260, 1590), (1120, 1455)],
          "table": [(880, 1190), (1055, 1190), (1050, 1275), (885, 1275)]}
RUG = [(555, 1530), (870, 1350), (1305, 1605), (985, 1800)]


def pic(name):
    return np.asarray(Image.open(f"{DIR}{name}.png").convert("RGB"), np.float32)


def blur(a, r):
    chans = [np.asarray(Image.fromarray(a[..., c].clip(0, 255).astype("uint8")).filter(ImageFilter.GaussianBlur(r)), np.float32) for c in range(3)]
    return np.dstack(chans)


def shape(*polys):
    m = Image.new("L", (N, N), 0)
    for p in polys:
        ImageDraw.Draw(m).polygon([(x * K, y * K) for x, y in p], fill=255)
    return np.asarray(m, np.float32) / 255


def soft(m, r):
    return np.asarray(Image.fromarray((m * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255


def save(name, rgb, alpha=None, quality=86):
    a = rgb.clip(0, 255).round().astype("uint8")
    if alpha is None:
        Image.fromarray(a).save(f"{OUT}{name}.webp", quality=quality, method=4)
        return {}
    al = (alpha * 255).round().astype("uint8")
    ys, xs = np.nonzero(al.max(1) > 2)[0], np.nonzero(al.max(0) > 2)[0]
    y0, y1, x0, x1 = ys[0], ys[-1] + 1, xs[0], xs[-1] + 1
    Image.fromarray(np.dstack([a, al])[y0:y1, x0:x1], "RGBA").save(f"{OUT}{name}.webp", quality=quality, method=4)
    return {name.split("-", 1)[1]: [round(float(v) / N * 100, 3) for v in (x0, y0, x1 - x0, y1 - y0)]}


def mend_floor(a):
    """The sketch left broken planks along the foot of the doors. Continue each plank up to the door by mirroring what is below."""
    yy, xx = np.mgrid[:N, :N]
    ys = 1220 + (723 - .6286 * ((xx - 120) * 3 - 305)) / 3
    src = np.clip(np.round(2 * ys - yy), 0, N - 1).astype(int)
    foot = [(285, 642), (1003, 236), (1012, 240), (1045, 246), (1105, 227), (1128, 222), (1128, 250), (285, 760)]
    m = soft(shape([((120 + x / 3) / K, (1220 + y / 3) / K) for x, y in foot]), .01) * (yy < ys)
    return a * (1 - m[..., None]) + a[src, xx] * m[..., None]


def theme(name):
    dark, run, unlit = pic("hall-fireplace-clean"), pic("hall-fireplace-rundown"), pic("grand-dark-rundown")
    full = dark
    if name == "light":
        full = mend_floor(pic("hall-fireplace-light"))
        shift = np.clip((blur(full, 24) + 6) / (blur(dark, 24) + 6), .6, 2.6)
        run = np.clip(run * (.25 + .75 * shift), 0, 255)
        unlit = np.clip(unlit * (.25 + .75 * shift), 0, 255)
    places = {}
    save(f"{name}-full", full); save(f"{name}-rundown", run)
    dusty = np.clip(full * np.clip((blur(run, 40) + 4) / (blur(full, 40) + 4), .3, 1.5), 0, 255)
    for o in ("doors", "catalog", "bookcase", "chandelier"):
        places |= save(f"{name}-{o}", full, soft(shape(OBJECTS[o]), 3 if o != "chandelier" else 9))
    # The older run-down picture has the chandelier whole but unlit: the step between wreck and candlelight.
    places |= save(f"{name}-unlit", unlit, soft(shape(OBJECTS["chandelier"]), 9))
    # Booth and desk stand on open floor: dusty floor around them until the floor itself is clean.
    for o, parts in (("hearth", ("hearth",)), ("nook", ("booth", "table")), ("desk", ("desk",))):
        tight = soft(shape(*(FIREPLACE if o == "hearth" else [OBJECTS[p] for p in parts])), 2)
        wide = np.maximum(tight, soft(shape(*[AROUND[p] for p in parts if p in AROUND]), 9))
        if o == "hearth":  # the doors belong to their own repair
            wide = wide * (1 - soft(shape(OBJECTS["doors"]), 3))
        places |= save(f"{name}-{o}", dusty + (full - dusty) * tight[..., None], wide)
        places |= save(f"{name}-{o}clean", full, wide)
    taken = np.maximum(shape(*OBJECTS.values(), *FIREPLACE), shape(*AROUND.values()))
    floor = shape(FLOOR)
    places |= save(f"{name}-floor", full, soft(floor * (1 - taken), 3))
    places |= save(f"{name}-walls", full, soft(shape(HALL) * (1 - floor) * (1 - taken), 3))
    if name == "dark":
        # Only what the fire changed, cut from the close-up. The firebox is the same in both themes.
        x, y, w = 380, 760, 600
        lit, cold = [np.asarray(Image.open(f"{DIR}{n}.png").convert("RGB"), np.float32) for n in ("fireplace-lit", "fireplace-closeup")]
        box = Image.new("L", (N, N), 0)
        ImageDraw.Draw(box).polygon([((px * K - x) * N / w, (py * K - y) * N / w) for px, py in FIREBOX], fill=255)
        change = soft(np.clip(np.abs(blur(lit, 4) - blur(cold, 4)).max(2) / 22 - .25, 0, 1), 5) * soft(np.asarray(box, np.float32) / 255, 10)
        im = Image.fromarray(np.dstack([lit, change * 255]).round().astype("uint8"), "RGBA").resize((1400, 1400), Image.LANCZOS)
        cut = im.getchannel("A").point(lambda v: 255 if v > 3 else 0).getbbox()
        im.crop(cut).save(f"{OUT}fire.webp", quality=88, method=4)
        places["fire"] = [round(v / N * 100, 3) for v in (x + cut[0] * w / 1400, y + cut[1] * w / 1400, (cut[2] - cut[0]) * w / 1400, (cut[3] - cut[1]) * w / 1400)]
    return places


def tints():
    """Where wallpaper, booth leather and rug color are, as masks for the shop's tints."""
    d = pic("hall-fireplace-clean"); r, g, b = d[..., 0], d[..., 1], d[..., 2]
    green = np.clip((1.14 - r / (g + 1)) / .1, 0, 1) * shape([(124, 606), (966, 142), (1809, 606), (1809, 1400), (124, 1400)]) * (1 - shape(FLOOR))
    green *= 1 - shape(OBJECTS["catalog"], OBJECTS["bookcase"], OBJECTS["booth"], GLASS, FIREPLACE[4])
    # Wallpaper shows around the doors, the mirror frame and the things on the mantel, so there only clearly green pixels count.
    green *= np.maximum(1 - shape(OBJECTS["doors"], *FIREPLACE[:4]), np.clip((g - r - 10) / 8, 0, 1))
    window = [(838, 370), (900, 240), (966, 198), (1032, 240), (1094, 370), (1094, 822), (838, 822)]
    frames = [[(697, 634), (807, 576), (807, 702), (697, 762)], [(748, 756), (815, 717), (815, 776), (748, 814)], [(692, 782), (741, 758), (741, 834), (692, 856)], [(1325, 750), (1435, 800), (1435, 960), (1325, 910)]]
    green *= 1 - shape(window, *frames)
    # Oxblood leather and brown wood are both reddish, but in leather blue is nearly as strong as green.
    red = np.clip((r / (g + 1) - 1.2) / .15, 0, 1) * np.clip((b / (g + 1) - .74) / .1, 0, 1)
    red = np.asarray(Image.fromarray((red * 255).astype("uint8")).filter(ImageFilter.MedianFilter(7)), np.float32) / 255
    out = {}
    for n, m in (("walls", soft(green, .8)), ("booth", soft(red * shape(OBJECTS["booth"]), .8)), ("rug", soft(np.clip((r - 1.5 * g - 4) / 16, 0, 1) * shape(RUG), .8))):
        im = np.zeros((N, N, 3), np.float32)
        out |= save(f"tint-{n}", im, m); print("tint", n, "covers", round(float(m.mean()) * 100, 1), "% of the picture")
    return {"tint-" + k: v for k, v in out.items()}


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    with ProcessPoolExecutor(3) as pool:
        jobs = [pool.submit(theme, "dark"), pool.submit(theme, "light"), pool.submit(tints)]
        places = jobs[0].result() | jobs[2].result(); jobs[1].result()
    print(json.dumps(places))
    for t in ("dark", "light", "tint"):
        print(t, "KB:", round(sum(os.path.getsize(OUT + f) for f in os.listdir(OUT) if f.startswith(t)) / 1024))

    # Check sheet: every stage of the left wall, both themes.
    def put(base, layers):
        im = Image.open(OUT + base + ".webp").convert("RGB")
        for l in layers:
            p = Image.open(f"{OUT}{l}.webp").convert("RGBA"); x, y, w, h = [round(v / 100 * N) for v in places[l.split("-", 1)[-1]]]
            p = p.resize((w, h), Image.LANCZOS); im.paste(p, (x, y), p)
        return im
    sheet = Image.new("RGB", (2400, 1240))
    for r, t in enumerate(("dark", "light")):
        for i, ls in enumerate(([], ["hearth", "nook"], ["doors"], ["floor", "walls", "doors", "catalog", "bookcase", "hearth", "hearthclean", "nook", "nookclean", "fire"])):
            sheet.paste(put(t + "-rundown", [l if l == "fire" else f"{t}-{l}" for l in ls]).crop((120, 640, 1020, 1570)).resize((600, 620), Image.LANCZOS), (i * 600, r * 620))
    sheet.save(DIR + "test-hall-layers.png")
    d = np.asarray(Image.open(OUT + "tint-walls.webp").getchannel("A").resize((875, 654)))
    Image.fromarray(d).save(DIR + "test-tint.png")
