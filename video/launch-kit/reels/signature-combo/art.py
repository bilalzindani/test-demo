#!/usr/bin/env python3
"""Turn the brand's photos into artwork for the 3D reel.

  python3 -I reels/signature-combo/art.py <box.jpg> <box-print.jpg> <film-mockup.jpg> <montserrat.ttf>

Writes to public/projects/signature-combo/art/ (git-ignored: it is the client's artwork):
  logo.json            the crowned S, SIGNATURE and Combo as polygons, for extruding
  film.png  film_orm.png   the black screen film with its gold print, and its roughness (G) / metalness (B)
  box.png   box_orm.png    the box's face, flattened from the photo, and its foil map
Needs numpy, opencv-python-headless, scipy and pillow.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.interpolate import splev, splprep
from scipy.ndimage import gaussian_filter1d

BOX, PRINT, FILM, FONT = sys.argv[1:5]
OUT = Path(__file__).resolve().parents[2] / "public/projects/signature-combo/art"
OUT.mkdir(parents=True, exist_ok=True)


def flatten(path, corners, w, h):
    """The box face lies on its side in the photos: square it up so the name reads left to right."""
    dst = np.float32([[w, 0], [w, h], [0, h], [0, 0]])
    m = cv2.getPerspectiveTransform(np.float32(corners), dst)
    return cv2.warpPerspective(cv2.imread(path), m, (w, h), flags=cv2.INTER_LANCZOS4)


def outlines(mask, scale, origin, min_area, smooth, eps=0.4):
    cs, hier = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    out = []
    for i, c in enumerate(cs):
        if cv2.contourArea(c) < min_area:
            continue
        p = c[:, 0, :].astype(float)
        s = min(smooth, len(p) / 40)
        p = np.stack([gaussian_filter1d(p[:, k], s, mode="wrap") for k in (0, 1)], 1)
        p = cv2.approxPolyDP(p.astype(np.float32).reshape(-1, 1, 2), eps, True)[:, 0, :]
        out.append({"pts": p / scale + np.array(origin, float), "hole": int(hier[0][i][3]) >= 0, "area": cv2.contourArea(c) / scale**2})
    return out


def dark_ink(img, unit, box, up, blur, smooth, min_area):
    """Trace dark print on light paper; `unit` is the image's pixels per 1080-wide frame unit."""
    x0, y0, x1, y1 = box
    c = cv2.resize(img[y0 * unit : y1 * unit, x0 * unit : x1 * unit], None, fx=up, fy=up, interpolation=cv2.INTER_CUBIC)
    g = cv2.cvtColor(c, cv2.COLOR_BGR2LAB)[..., 0].astype(np.float32)
    bg = cv2.GaussianBlur(cv2.morphologyEx(g, cv2.MORPH_CLOSE, np.ones((91, 91))), (0, 0), 30)
    d = cv2.GaussianBlur(np.clip(bg - g, 0, 255), (0, 0), blur)
    t = cv2.threshold(d.astype(np.uint8), 0, 255, cv2.THRESH_OTSU)[0]
    return outlines((d > t).astype(np.uint8) * 255, unit * up, (x0, y0), min_area, smooth)


def gold_ink(img, box, up, thr, blur, smooth, min_area):
    x0, y0, x1, y1 = box
    c = cv2.resize(img[y0:y1, x0:x1], None, fx=up, fy=up, interpolation=cv2.INTER_CUBIC)
    v = cv2.GaussianBlur(c.max(2).astype(np.float32), (0, 0), blur)
    return outlines((v > thr).astype(np.uint8) * 255, up, (x0 - 462, y0 - 239), min_area, smooth)


def letters(ps, n=9, min_area=150):
    """The n letters left to right, each with its own holes."""
    outer = sorted([p for p in ps if not p["hole"] and p["area"] > min_area and np.ptp(p["pts"][:, 1]) > 38], key=lambda p: p["pts"][:, 0].min())
    assert len(outer) == n, len(outer)
    res = []
    for o in outer:
        holes = [h["pts"] for h in ps if h["hole"] and h["area"] > 3 and cv2.pointPolygonTest(o["pts"].astype(np.float32).reshape(-1, 1, 2), tuple(map(float, h["pts"].mean(0))), False) > 0]
        res.append([o["pts"], *holes])
    return res


def bbox(polys):
    a = np.concatenate(polys)
    return a.min(0), a.max(0)


def refit(polys, lo, hi, shear=0.0):
    """Shear, then stretch into a box."""
    q = [np.stack([p[:, 0] - shear * p[:, 1], p[:, 1]], 1) for p in polys]
    a, b = bbox(q)
    return [(p - a) / (b - a) * (np.array(hi) - lo) + lo for p in q]


# ── the crowned S, outlined from the box print by hand (units: 1/10 of a frame unit, origin 478,34) ──
# runs of points between corners; each run is a smooth curve
S_RUNS = [
    [(1008, 490), (1022, 570), (1030, 700), (1027, 800), (1012, 834)],
    [(1012, 834), (994, 815), (972, 740), (905, 625), (825, 562), (720, 526), (610, 516), (515, 542), (450, 602), (428, 680), (452, 752), (515, 815), (605, 862), (720, 905), (850, 950), (960, 996), (1052, 1062), (1112, 1146), (1143, 1240), (1144, 1345), (1112, 1452), (1040, 1552), (930, 1630), (800, 1680), (645, 1700), (500, 1694), (400, 1668), (310, 1625), (245, 1588), (195, 1574), (165, 1580), (146, 1598)],
    [(146, 1598), (148, 1545), (124, 1460), (110, 1370), (118, 1290), (146, 1222), (193, 1178)],
    [(193, 1178), (206, 1255), (234, 1340), (284, 1430), (360, 1508), (455, 1562), (560, 1588), (660, 1590), (755, 1562), (818, 1500), (836, 1420), (808, 1346), (750, 1290), (660, 1245), (560, 1205), (455, 1163), (340, 1105), (240, 1036), (170, 955), (135, 868), (133, 780), (160, 695), (205, 625), (265, 562), (350, 505), (455, 465), (560, 446), (660, 444), (760, 460), (850, 487), (915, 512), (960, 534)],
    [(960, 534), (988, 527), (1008, 490)],
]
CROWN_RUNS = [
    [(430, 436), (416, 370), (394, 318), (364, 268)],
    [(364, 268), (400, 300), (436, 318), (474, 312)],
    [(474, 312), (478, 280), (474, 252)],
    [(484, 250), (500, 285), (530, 306), (556, 296), (580, 262), (600, 205), (610, 148)],
    [(630, 148), (640, 205), (660, 262), (684, 296), (710, 306), (740, 285), (756, 250)],
    [(766, 252), (762, 280), (766, 312)],
    [(766, 312), (804, 318), (840, 300), (876, 268)],
    [(876, 268), (846, 318), (824, 370), (810, 436)],
    [(810, 436), (740, 412), (620, 400), (500, 412), (430, 436)],
]
BALLS = [(352, 244, 23), (478, 238, 15), (620, 122, 28), (762, 238, 15), (888, 244, 23)]


def runs(rs, step=9.0):
    pts = []
    for r in rs:
        r = np.array(r, float)
        if len(r) < 3:
            pts.append(r[:-1])
            continue
        n = max(4, int(np.linalg.norm(np.diff(r, axis=0), axis=1).sum() / step))
        tck, _ = splprep(r.T, s=len(r) * 2.0, k=min(3, len(r) - 1))
        c = np.stack(splev(np.linspace(0, 1, n), tck), 1)
        c[0], c[-1] = r[0], r[-1]
        pts.append(c[:-1])
    return np.concatenate(pts) / 10 + np.array([478, 34.0])


mark = {
    "s": [runs(S_RUNS)],
    "crown": [runs(CROWN_RUNS)],
    "balls": [[478 + x / 10, 34 + y / 10, r / 10] for x, y, r in BALLS],
}

# ── the lettering: S I G N A T from the finished box, U R E from the unfoiled print (no glare) ──
box = flatten(BOX, [[172, 338], [748, 392], [697, 1472], [85, 1440]], 2160, 1140)
proof = flatten(PRINT, [[290, 612], [662, 680], [590, 1392], [193, 1410]], 3240, 1710)
la = letters(dark_ink(box, 2, (268, 218, 812, 286), 3, 4, 5, 300))
lb = letters(dark_ink(proof, 3, (258, 205, 800, 300), 2, 3, 5, 400))
name = la[:6]
for i in (6, 7, 8):
    lo, hi = bbox(la[i])
    ref_lo, ref_hi = bbox(la[5])
    name.append(refit(lb[i], np.array([lo[0], ref_lo[1]]), np.array([hi[0], ref_hi[1]])))
script = [p for p in dark_ink(box, 2, (318, 270, 768, 366), 3, 4, 4, 300)]
rules = sorted([p["pts"] for p in script if not p["hole"] and np.ptp(p["pts"][:, 0]) > 50 and np.ptp(p["pts"][:, 1]) < 9], key=lambda p: p[:, 0].min())
combo = [p for p in script if p["area"] > 1.5 and p["pts"][:, 0].min() > 408 and p["pts"][:, 0].max() < 676 and p["pts"][:, 1].max() > 288]
words = [p["pts"] for p in combo if not p["hole"]]
cholds = [p["pts"] for p in combo if p["hole"]]


def poly(ps):
    return [np.round(p, 3).tolist() for p in ps]


logo = {
    "mark": {"s": poly(mark["s"]), "crown": poly(mark["crown"]), "balls": mark["balls"]},
    "signature": [poly(l) for l in name],
    "combo": {"outer": poly(words), "holes": poly(cholds)},
    "rules": poly(rules),
}
(OUT / "logo.json").write_text(json.dumps(logo))


# ── drawing ──
def fill(img, polys, val, k, origin=(0, 0)):
    for p in polys:
        cv2.fillPoly(img, [np.int32((np.array(p) - origin) * k * 16)], val, lineType=cv2.LINE_AA, shift=4)


def lettering(mask, text, xy, size, weight, track=0.0, anchor="l", spacing=0):
    """Set small print in Montserrat: the photos are too coarse to trace it."""
    f = ImageFont.truetype(FONT, size)
    f.set_variation_by_axes([weight])
    im = Image.fromarray(mask)
    d = ImageDraw.Draw(im)
    for n, line in enumerate(text.split("\n")):
        w = sum(f.getlength(c) + track * size for c in line) - track * size
        x = xy[0] - (w / 2 if anchor == "m" else 0)
        for c in line:
            d.text((x, xy[1] + n * spacing), c, fill=255, font=f, anchor="ls")
            x += f.getlength(c) + track * size
    return np.array(im)


# ── the film: 354 x 792 in the mockup, 5x here ──
K = 5
fw, fh = 354 * K, 792 * K
mock = cv2.imread(FILM)
ink = np.zeros((fh, fw), np.uint8)
fm = gold_ink(mock, (600, 322, 700, 430), 12, 62, 6, 12, 400)
fs = gold_ink(mock, (495, 432, 785, 474), 12, 70, 4, 9, 250)
fc = gold_ink(mock, (498, 468, 778, 526), 12, 58, 4, 9, 250)
ch = gold_ink(mock, (560, 872, 722, 960), 12, 62, 3, 5, 120)
ic = gold_ink(mock, (592, 605, 630, 780), 12, 70, 3, 3, 60)
for ps in (fm, ch, ic):  # largest first, so an icon drawn inside its ring survives the ring's hole
    for p in sorted(ps, key=lambda p: -p["area"]):
        fill(ink, [p["pts"]], 0 if p["hole"] else 255, K)
lo, hi = bbox([p["pts"] for p in fs])
flat_name = refit([p for l in name for p in l], lo, hi, shear=0.22)
n = 0
for l in name:
    fill(ink, [flat_name[n]], 255, K)
    fill(ink, flat_name[n + 1 : n + len(l)], 0, K)
    n += len(l)
big = max((p for p in fc if not p["hole"]), key=lambda p: p["area"])["pts"]
lo, hi = bbox([big])
allc = refit(words + cholds, lo, hi, shear=0.0)
fill(ink, allc[: len(words)], 255, K)
fill(ink, allc[len(words) :], 0, K)
for a, b in ((44, 95), (252, 303)):
    cv2.rectangle(ink, (a * K, int(255.6 * K)), (b * K, int(257.2 * K)), 255, -1)
ink = lettering(ink, "MOBILE LCD & TOUCH PANELS", (176 * K, 310 * K), int(13.6 * K), 500, 0.115, "m")
for y, s in ((387, "Scratch\nResistant"), (431, "Anti\nFingerprint"), (476, "Smooth\nTouch"), (523, "Bubble\nFree")):
    ink = lettering(ink, s, (171 * K, y * K), int(9.6 * K), 600, 0.03, "l", int(11 * K))
    cv2.rectangle(ink, (171 * K, int((y - 12) * K)), (183 * K, int((y - 10.6) * K)), 255, -1)
for x, s in ((84, "QUALITY"), (177, "TRUST"), (266, "ALWAYS")):
    ink = lettering(ink, s, (x * K, 615 * K), int(11.4 * K), 600, 0.13, "m")
for x in (135, 217):
    cv2.rectangle(ink, (int(x * K), 602 * K), (int((x + 1.4) * K), 619 * K), 255, -1)
cv2.rectangle(ink, (50 * K, int(620.6 * K)), (304 * K, 622 * K), 255, -1)
a = ink.astype(np.float32)[..., None] / 255
yy, xx = np.mgrid[0:fh, 0:fw].astype(np.float32)
g = (0.5 + 0.5 * np.sin((xx * 0.8 + yy * 0.6) / fw * 9.0))[..., None]
gold = np.array([70, 158, 222], np.float32) * (1 - g) + np.array([120, 205, 250], np.float32) * g  # BGR
black = np.full((fh, fw, 3), (9, 8, 8), np.float32)
cv2.imwrite(str(OUT / "film.png"), (black * (1 - a) + gold * a).astype(np.uint8))
orm = np.zeros((fh, fw, 3), np.float32)  # BGR: B metalness, G roughness
orm[..., 0] = a[..., 0] * 255
orm[..., 1] = (0.16 * (1 - a[..., 0]) + 0.27 * a[..., 0]) * 255
cv2.imwrite(str(OUT / "film_orm.png"), orm.astype(np.uint8))
cv2.imwrite(str(OUT / "film_ink.png"), cv2.merge([ink] * 3 + [ink]))

# ── the box face: the photo itself, evened out, with its foil found by colour ──
face = box[10:-10, 10:-14].astype(np.float32)
h, w = face.shape[:2]
lab = cv2.cvtColor(face.astype(np.uint8), cv2.COLOR_BGR2LAB).astype(np.float32)
hsv = cv2.cvtColor(face.astype(np.uint8), cv2.COLOR_BGR2HSV).astype(np.float32)
paper = (lab[..., 0] > 190) & (hsv[..., 1] < 34)
lum = np.where(paper, lab[..., 0], np.nan)
sm = cv2.resize(np.nan_to_num(lum), (w // 20, h // 20), interpolation=cv2.INTER_AREA)
wt = cv2.resize(paper.astype(np.float32), (w // 20, h // 20), interpolation=cv2.INTER_AREA)
base = cv2.GaussianBlur(sm, (0, 0), 9) / np.maximum(1e-3, cv2.GaussianBlur(wt, (0, 0), 9))
gain = np.clip(236 / np.maximum(120, cv2.resize(base, (w, h), interpolation=cv2.INTER_CUBIC)), 0.9, 1.25)[..., None]
face = np.clip(face * gain * np.array([0.955, 0.99, 1.015]), 0, 255)
foil = np.clip((lab[..., 2] - 128 - 16) / 16, 0, 1)  # yellow enough to be gold
let = np.zeros((h, w), np.uint8)
org = np.array([5, 5])
for l in name:
    fill(let, l[:1], 255, 2, org), fill(let, l[1:], 0, 2, org)
fill(let, words, 255, 2, org), fill(let, cholds, 0, 2, org), fill(let, rules, 255, 2, org)
fill(let, mark["s"] + mark["crown"], 255, 2, org)
# the photo caught the lettering's foil reflecting a dark room: give it back its gold, the 3D lights do the rest
name_ink = np.zeros((h, w), np.uint8)
for l in name:
    fill(name_ink, l[:1], 255, 2, org), fill(name_ink, l[1:], 0, 2, org)
fill(name_ink, words, 255, 2, org), fill(name_ink, cholds, 0, 2, org), fill(name_ink, rules, 255, 2, org)
mark_ink = np.zeros((h, w), np.uint8)
fill(mark_ink, mark["s"] + mark["crown"], 255, 2, org)
k = (0.86 * name_ink.astype(np.float32) + 0.35 * mark_ink)[..., None] / 255
face = face * (1 - k) + np.array([52, 138, 205], np.float32) * k
foil = cv2.GaussianBlur(np.maximum(foil, let.astype(np.float32) / 255), (0, 0), 0.8)
orm = np.zeros((h, w, 3), np.float32)
orm[..., 0] = foil * 235
orm[..., 2] = foil * 255  # R: where the holographic (iridescent) foil is
orm[..., 1] = (0.5 * (1 - foil) + 0.24 * foil) * 255
cv2.imwrite(str(OUT / "box.png"), face.astype(np.uint8))
cv2.imwrite(str(OUT / "box_orm.png"), orm.astype(np.uint8))

# ── the broken phone's screen for the opening: a lock screen with a dead patch and stuck lines ──
pw, ph = 720, 1611
yy, xx = np.mgrid[0:ph, 0:pw].astype(np.float32)
u, v = xx / pw, yy / ph
wall = np.zeros((ph, pw, 3), np.float32) + np.array([90, 22, 30], np.float32)
for cx, cy, r, c in ((0.15, 0.12, 0.55, (250, 90, 40)), (0.95, 0.35, 0.6, (190, 40, 240)), (0.2, 0.62, 0.5, (240, 190, 20)), (0.8, 0.9, 0.55, (70, 90, 255)), (0.5, 0.42, 0.3, (255, 120, 160))):
    g = np.exp(-(((u - cx) / r) ** 2 + ((v - cy) * 1.6 / r) ** 2) * 1.6)[..., None]
    wall = wall * (1 - g) + np.array(c, np.float32) * g
im = np.zeros((ph, pw), np.uint8)
im = lettering(im, "9:41", (pw / 2, 610), 210, 600, -0.02, "m")
im = lettering(im, "Thursday, 31 December", (pw / 2, 400), 38, 600, 0.0, "m")
wall = wall * (1 - im[..., None] / 255.0) + 255 * (im[..., None] / 255.0)
for x, c, t in ((0.71, (120, 255, 60), 4), (0.735, (255, 80, 255), 3), (0.86, (255, 255, 120), 3), (0.34, (90, 90, 255), 2)):
    wall[:, int(x * pw) : int(x * pw) + t] = c
rng = np.random.default_rng(4)
blot = np.zeros((ph, pw), np.uint8)
ix, iy = int((0.5 + 0.12) * pw), int((0.5 - 0.34 * 354 / 792) * ph)
cv2.fillPoly(blot, [np.int32([(ix + np.cos(a) * r, iy + np.sin(a) * r * 1.15) for a, r in zip(np.linspace(0, 2 * np.pi, 40, endpoint=False), 62 + 34 * rng.random(40))])], 255)
blot = cv2.GaussianBlur(blot, (0, 0), 7)[..., None] / 255.0
wall = wall * (1 - blot) + np.array([26, 6, 14]) * blot
cv2.circle(wall, (pw // 2, 44), 15, (0, 0, 0), -1, cv2.LINE_AA)
cv2.imwrite(str(OUT / "wall.png"), np.clip(wall, 0, 255).astype(np.uint8))

if "--preview" in sys.argv:
    p = np.zeros((1140, 2160, 3), np.uint8)
    for l in name:
        fill(p, l[:1], (110, 190, 240), 2), fill(p, l[1:], (0, 0, 0), 2)
    fill(p, words, (110, 190, 240), 2), fill(p, cholds, (0, 0, 0), 2), fill(p, rules, (110, 190, 240), 2)
    fill(p, mark["s"] + mark["crown"], (110, 190, 240), 2)
    for x, y, r in mark["balls"]:
        cv2.circle(p, (int(x * 2), int(y * 2)), int(r * 2), (110, 190, 240), -1, cv2.LINE_AA)
    film = cv2.resize((black * (1 - a) + gold * a).astype(np.uint8), (0, 0), fx=0.36, fy=0.36, interpolation=cv2.INTER_AREA)
    left = np.vstack([p[60:760, 500:1660], cv2.resize(face.astype(np.uint8), (1160, 610), interpolation=cv2.INTER_AREA)])
    H_ = max(left.shape[0], film.shape[0])
    pad = lambda i: np.vstack([i, np.zeros((H_ - i.shape[0], i.shape[1], 3), np.uint8)])
    cv2.imwrite(sys.argv[sys.argv.index("--preview") + 1], np.hstack([pad(left), pad(film)]))
print("art →", OUT)
