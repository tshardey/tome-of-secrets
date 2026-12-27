"""Cut the turned armchairs out of chair-turned-30/45/60.png (round 13 in prompts.py) into hall/clouds-angled-*.webp.

Each is an edit of chair-closeup.png (sketch_chair.py), so whatever differs from that is the chair or its shadow.
Run from the repository root (needs numpy and pillow); prints positions:
  python scripts/heart-art/export_chair.py
"""
import json
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageFilter

from export_nook_props import DIR, OUT, N, filt, pic, pieces, shape
from sketch_chair import CROP

SIZE = 1494  # saved close-up width: the same sharpness as the other props
# Just outside each chair, read off a 1932px view. Named after the sketch; the drawn turn came out smaller (see CANDIDATES).
OUTLINES = {
    30: [(568, 848), (600, 812), (650, 765), (705, 738), (770, 727), (828, 723), (850, 712), (900, 707), (950, 722), (980, 750), (986, 800), (978, 872), (1048, 868), (1048, 900), (1110, 908), (1160, 928), (1198, 955), (1202, 995), (1186, 1055), (1222, 1095),
         (1224, 1215), (1212, 1230), (1214, 1315), (1170, 1318), (1165, 1250), (1024, 1396), (1014, 1415), (1012, 1515), (962, 1515), (946, 1427), (700, 1348), (685, 1412), (640, 1412), (650, 1320), (628, 1130)],
    45: [(590, 885), (604, 855), (622, 800), (660, 760), (715, 736), (772, 722), (800, 712), (845, 704), (895, 712), (922, 735), (928, 780), (920, 895), (1010, 866), (1020, 915), (1115, 920), (1152, 940), (1160, 985), (1150, 1040), (1190, 1075), (1192, 1200),
         (1180, 1215), (1185, 1288), (1145, 1288), (1148, 1266), (1092, 1398), (1085, 1497), (1040, 1494), (1023, 1406), (738, 1369), (718, 1444), (672, 1444), (685, 1350)],
    60: [(636, 900), (634, 810), (650, 755), (690, 722), (770, 700), (820, 708), (846, 735), (853, 790), (850, 870), (905, 875), (960, 840), (972, 885), (1072, 879), (1090, 900), (1092, 970), (1130, 1015), (1158, 1070), (1175, 1200), (1166, 1255),
         (1162, 1360), (1148, 1392), (1152, 1470), (1095, 1468), (1088, 1392), (775, 1394), (752, 1475), (712, 1475), (728, 1385), (690, 1180)],
}
FERRULE = [(1175, 1268), (1197, 1268), (1194, 1292), (1180, 1290)]  # the 30 sketch's far leg, brass on a floor of the same color
# name: (sketch, scale, where the middle of its bottom edge goes, in hall pixels). The turn is from the straight-on chair, measured on
# the drawing. The scale makes up for what the model drew too small, against the block model of the straight-on 130% chair.
CANDIDATES = {
    "clouds-angled-a": (30, 1.09, (872, 1530)),   # turned about 20 degrees
    "clouds-angled-b": (45, 1.06, (868, 1522)),   # about 37 degrees
    "clouds-angled-c": (45, 1.06, (908, 1522)),   # the same drawing, nearer the table
    "clouds-angled-d": (60, 1.03, (880, 1515)),   # about 52 degrees; the chosen one, copied to clouds.webp
}


def cut(turn, fig, base):
    f, b = [np.dstack([filt(p[..., c] / 255, ImageFilter.GaussianBlur(1.2)) for c in range(3)]) for p in (fig, base)]
    dim = (f * b).sum(2) / ((b * b).sum(2) + 1e-4)   # how much darker or lighter the old pixel became
    other = np.abs(f - b * dim[..., None]).max(2)    # what darkening alone cannot explain
    m = (np.abs(f - b).max(2) > .06) & ((other > .05) | (dim < .4) | (dim > 1.3)) & shape(OUTLINES[turn])
    m = filt(m, ImageFilter.MaxFilter(5), ImageFilter.MinFilter(5)) > .5
    if turn == 30:
        m |= shape(FERRULE)
    m = ~pieces(~m, 6000)
    m = filt(m, ImageFilter.MinFilter(9), ImageFilter.MaxFilter(9)) > .5   # plank lines are thinner than any part of the chair
    return filt(pieces(m, 3000), ImageFilter.GaussianBlur(1.5)) > .5


def save(name, rgb, alpha):
    """Returns the cut-out's box in hall pixels, where it was drawn."""
    im = Image.fromarray(np.dstack([rgb.clip(0, 255), alpha * 255]).round().astype("uint8"), "RGBA").resize((SIZE, SIZE), Image.LANCZOS)
    box = im.getchannel("A").point(lambda v: 255 if v > 2 else 0).getbbox()
    im.crop(box).save(f"{OUT}{name}.webp", quality=88, method=4)
    return [c + v / SIZE * CROP[2] for c, v in zip((CROP[0], CROP[1]) * 2, box)]


def export(name):
    turn, scale, (x, y) = CANDIDATES[name]
    fig, base = pic(f"chair-turned-{turn}"), pic("chair-closeup")
    m = cut(turn, fig, base)
    chair = save(name, fig, filt(m, ImageFilter.GaussianBlur(1)))
    # Shadow on whatever is behind: only darkness, so it works on any color and theme. It reaches further than the small props'.
    dark = np.clip(1 - (filt(fig.mean(2) / 255, ImageFilter.GaussianBlur(7)) + .02) / (filt(base.mean(2) / 255, ImageFilter.GaussianBlur(7)) + .02), 0, .5)
    small = Image.fromarray((m * 255).astype("uint8")).resize((N // 8, N // 8), Image.BOX).filter(ImageFilter.MaxFilter(15)).filter(ImageFilter.GaussianBlur(3))
    near = np.asarray(small.resize((N, N), Image.BICUBIC), np.float32) / 255
    shadow = save(name + "-shadow", np.zeros_like(fig), np.where(m, .3, dark) * near)
    foot = ((chair[0] + chair[2]) / 2, chair[3])
    places = {}
    for key, (x0, y0, x1, y1) in ((name, chair), (name + "-shadow", shadow)):
        places[key] = [round(v / N * 100, 3) for v in (x + (x0 - foot[0]) * scale, y + (y0 - foot[1]) * scale, (x1 - x0) * scale, (y1 - y0) * scale)]
    return places


if __name__ == "__main__":
    places = {}
    with ProcessPoolExecutor(4) as pool:
        for made in pool.map(export, CANDIDATES):
            places |= made
    print(json.dumps(places))
