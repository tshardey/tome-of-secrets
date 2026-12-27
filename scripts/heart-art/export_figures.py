"""Cut the reader and both cats out of booth-reader-reading.png and booth-cat-awake-2.png into the hall layers.

Both are edits of booth-closeup-dark.png, so whatever differs from it is the figure.
Run from the repository root (needs numpy and pillow):
  python scripts/heart-art/export_figures.py
"""
import json
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

DIR = ".superpowers/heart-of-the-library/source/"
OUT = ".superpowers/heart-of-the-library/hall/"
N, K = 2048, 2048 / 1932  # shapes were read off a 1932px view
CROP = (650, 640, 750)    # where the close-up sits in the 2048px hall
SIZE = 1400               # saved close-up width; sharp at the booth zoom

# Loose outlines; the exact edge comes from the comparison.
READER = [(780, 640), (835, 628), (885, 645), (915, 690), (922, 775), (940, 800), (945, 870), (1000, 885), (1025, 900), (1010, 980), (1040, 1040), (1058, 1070),
          (1040, 1100), (1055, 1205), (1040, 1222), (995, 1225), (990, 1262), (978, 1275), (978, 1338), (935, 1362), (875, 1362), (868, 1300), (840, 1280), (735, 1262), (728, 1160),
          (658, 1150), (655, 1110), (680, 960), (690, 880), (712, 850), (698, 820), (735, 775), (752, 710)]
CAT = [(1112, 1010), (1150, 1012), (1185, 982), (1210, 1000), (1260, 985), (1310, 1015), (1328, 1060), (1318, 1100), (1270, 1115), (1180, 1110), (1130, 1085)]
AWAKE = [(1122, 1000), (1128, 958), (1165, 975), (1202, 958), (1210, 990), (1260, 985), (1312, 1015), (1326, 1060), (1318, 1095), (1270, 1112), (1190, 1112), (1135, 1092), (1128, 1050)]
FACE = [(806, 772), (822, 735), (850, 712), (893, 715), (893, 775), (866, 800), (858, 822), (838, 815), (812, 790)]
# The boots are as brown as the wood behind them, so they are traced by hand down to the table and book edges.
BOOTS = [(849, 1252), (851, 1286), (859, 1291), (866, 1305), (876, 1324), (878, 1337), (878, 1348), (882, 1353), (881, 1360), (905, 1357), (935, 1351), (940, 1353), (947, 1346), (972, 1337), (962, 1317), (971, 1300), (974, 1279), (969, 1267), (982, 1264), (988, 1235), (996, 1237), (1022, 1223), (1046, 1204), (1027, 1185), (931, 1193)]
TOE = [(940, 1353), (947, 1346), (972, 1337), (977, 1345), (978, 1354), (942, 1354)]  # hidden by the books, which are gone while the booth is still broken
HANDS = [[(768, 975), (790, 955), (865, 970), (868, 1000), (820, 1024), (775, 1015)], [(948, 955), (990, 932), (1008, 950), (1000, 990), (965, 1002), (948, 988)]]
TONES = {"deep": "#4f3024", "umber": "#6f4530", "brown": "#8f5c3e", "tan": "#ad774f", "honey": "#c9946a", "fair": "#e6b996"}


def pic(name):
    return np.asarray(Image.open(f"{DIR}{name}.png").convert("RGB"), np.float32)


def shape(*polys):
    im = Image.new("L", (N, N), 0)
    for p in polys:
        ImageDraw.Draw(im).polygon([(x * K, y * K) for x, y in p], fill=255)
    return np.asarray(im) > 0


def filt(m, *filters):
    im = Image.fromarray((np.clip(m, 0, 1) * 255).astype("uint8"))
    for f in filters:
        im = im.filter(f)
    return np.asarray(im, np.float32) / 255


def solid(mask, seed):
    """The piece containing seed, with its holes filled."""
    im = Image.fromarray(mask.astype("uint8") * 255).copy()
    ImageDraw.floodfill(im, tuple(int(v * K) for v in seed), 128)
    piece = Image.fromarray((np.asarray(im) == 128).astype("uint8") * 255).copy()
    ImageDraw.floodfill(piece, (0, 0), 128)
    return np.asarray(piece) != 128


def save(name, rgb, alpha):
    im = Image.fromarray(np.dstack([rgb.clip(0, 255), alpha * 255]).round().astype("uint8"), "RGBA").resize((SIZE, SIZE), Image.LANCZOS)
    box = im.getchannel("A").point(lambda v: 255 if v > 2 else 0).getbbox()
    im.crop(box).save(f"{OUT}{name}.webp", quality=88, method=4)
    x0, y0, x1, y1 = [v / SIZE * CROP[2] for v in box]
    return [round(v / N * 100, 3) for v in (CROP[0] + x0, CROP[1] + y0, x1 - x0, y1 - y0)]


reading, awake, base = pic("booth-reader-reading"), pic("booth-cat-awake-2"), pic("booth-closeup-dark")
# The awake cat came with a gold tag that the sleeping one doesn't have: paint coat over it.
yy, xx = np.mgrid[:N, :N]
tag = filt(np.hypot(xx - 1232, yy - 1112) < 9, ImageFilter.GaussianBlur(1))[..., None]
awake = awake * (1 - tag) + np.median(awake[1126:1136, 1226:1240], (0, 1)) * tag
places, masks = {}, {}
for name, fig, poly, seed in (("reader", reading, READER, (850, 1100)), ("cat", reading, CAT, (1260, 1050)), ("cat-awake", awake, AWAKE, (1260, 1050))):
    diff = np.abs(np.dstack([filt(fig[..., c] / 255, ImageFilter.GaussianBlur(2)) - filt(base[..., c] / 255, ImageFilter.GaussianBlur(2)) for c in range(3)])).max(2)
    raw = (diff > .11) & shape(poly)
    m = filt(raw, ImageFilter.MaxFilter(9), ImageFilter.MinFilter(9)) > .5
    m = solid(m, seed)
    # Trim what still shows of the booth: red leather around the reader, brown blanket under the cat.
    R, G, B = [filt(fig[..., c] / 255, ImageFilter.GaussianBlur(1.5)) for c in range(3)]
    booth = ((R > 1.6 * G) & (B > .62 * G)) if name == "reader" else (R > 1.12 * B) & (np.arange(N)[:, None] > 1062 * K)  # below the ears, which are pink
    rim = m & (filt(m, *[ImageFilter.MinFilter(15)] * 3) < .5) & ~shape(*HANDS, FACE)
    m = solid(m & ~(rim & booth), seed)
    m = filt(m, ImageFilter.MinFilter(11), ImageFilter.MaxFilter(11), ImageFilter.GaussianBlur(3)) > .5
    if name == "reader":
        m = m | shape(BOOTS)
    masks[name] = m
    places[name] = save(name, fig, filt(m, ImageFilter.GaussianBlur(1.2)))
    # Shadow on whatever is behind: only darkness, so it works on any leather color and theme.
    dark = np.clip(1 - (filt(fig.mean(2) / 255, ImageFilter.GaussianBlur(7)) + .02) / (filt(base.mean(2) / 255, ImageFilter.GaussianBlur(7)) + .02), 0, .5)
    near = filt(m, ImageFilter.MaxFilter(31), ImageFilter.GaussianBlur(12))
    places[name + "-shadow"] = save(name + "-shadow", np.zeros_like(fig), np.where(m, .3, dark) * near)

toe = Image.new("RGB", (N, N), "#5a3827")
ImageDraw.Draw(toe).line([(x * K, y * K) for x, y in TOE[2:5]], fill="#1b1210", width=7)
places["reader-toe"] = save("reader-toe", np.asarray(toe, np.float32), filt(shape(TOE), ImageFilter.GaussianBlur(1)))
fig = reading
r, g, b = fig[..., 0], fig[..., 1], fig[..., 2]
lum = fig @ np.array([.3, .59, .11], np.float32)
warm = np.clip((r / (b + 1) - 1.3) / .15, 0, 1)
face, hands = shape(FACE), shape(*HANDS)
skin = warm * (face * np.clip((lum - 45) / 25, 0, 1) + hands * np.clip((lum - 95) / 25, 0, 1)) * masks["reader"]
skin = filt(skin, ImageFilter.MedianFilter(5), ImageFilter.GaussianBlur(1))
ref = np.percentile(lum[hands & (skin > .8)], 80)
print("skin pixels: face", int((skin * face).sum()), "hands", int((skin * hands).sum()), "light level", round(float(ref)))
for tone, color in TONES.items():
    c = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
    shade = np.clip(lum / ref, 0, 1.12) ** .85
    # Shadows lose blue and green first, so they stay warm instead of going gray.
    places["skin"] = save("skin-" + tone, c * shade[..., None] ** np.array([.9, 1.08, 1.2], np.float32), skin)
print(json.dumps(places))
