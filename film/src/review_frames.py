"""Automated QC over every final frame + contact sheets for visual review.

Checks per frame: NaN/empty, mean level, isolated hot pixels (fireflies),
temporal flicker inside shots (global and local-tile luminance jumps).
usage: python review_frames.py FINAL_DIR OUT_DIR
"""
import sys, os, json
import numpy as np
import cv2

CUTS = [1, 97, 217, 289, 385, 481]
# frames where large brightness change is intended (glow bloom, fades, title write-on)
INTENDED = set(range(1, 24)) | set(range(338, 368)) | set(range(448, 553)) | set(range(165, 200))


def load(path):
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    return None if im is None else (im.astype(np.float32) / (65535.0 if im.dtype == np.uint16 else 255.0))[..., ::-1]


def hot_pixels(img):
    lum = img @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    med = cv2.medianBlur((lum * 255).astype(np.uint8), 5).astype(np.float32) / 255
    out = (lum - med > 0.35) & (lum > 0.5)
    # isolated only: dilate check
    n = cv2.filter2D(out.astype(np.float32), -1, np.ones((3, 3), np.float32))
    return int(np.sum(out & (n <= 2)))


def main(fdir, odir):
    os.makedirs(odir, exist_ok=True)
    frames = sorted(int(f[:4]) for f in os.listdir(fdir) if f.endswith('.png'))
    report = {'missing': [], 'nan': [], 'hot': {}, 'flicker': [], 'mean': {}}
    expected = list(range(1, 553))
    report['missing'] = [f for f in expected if f not in frames]
    prev = None; prev_tiles = None
    for f in frames:
        img = load(os.path.join(fdir, f'{f:04d}.png'))
        if img is None or not np.isfinite(img).all():
            report['nan'].append(f); prev = None; continue
        lum = img @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        report['mean'][f] = float(lum.mean())
        h = hot_pixels(img)
        if h > 0:
            report['hot'][f] = h
        tiles = cv2.resize(lum, (48, 20), interpolation=cv2.INTER_AREA)
        if prev is not None and f not in CUTS and f not in INTENDED:
            g = abs(float(lum.mean()) - prev)
            loc = float(np.percentile(np.abs(tiles - prev_tiles), 99))
            if g > 0.012 or loc > 0.06:
                report['flicker'].append((f, round(g, 4), round(loc, 4)))
        prev = float(lum.mean()); prev_tiles = tiles
    json.dump(report, open(os.path.join(odir, 'qc_report.json'), 'w'), indent=1)
    print('missing', report['missing'][:20], 'nan', report['nan'])
    print('hot-pixel frames', len(report['hot']), sorted(report['hot'].items(), key=lambda x: -x[1])[:10])
    print('flicker candidates', len(report['flicker']), report['flicker'][:20])
    # contact sheets: 40 frames per sheet at 480x201
    for s0 in range(0, len(frames), 40):
        chunk = frames[s0:s0 + 40]
        ims = []
        for f in chunk:
            im = cv2.imread(os.path.join(fdir, f'{f:04d}.png'), cv2.IMREAD_UNCHANGED)
            im = (cv2.resize(im, (480, 201), interpolation=cv2.INTER_AREA) / 257).astype(np.uint8)
            cv2.putText(im, str(f), (4, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 255, 255), 1)
            ims.append(im)
        while len(ims) % 5:
            ims.append(np.zeros_like(ims[0]))
        rows = [np.concatenate(ims[i:i + 5], 1) for i in range(0, len(ims), 5)]
        cv2.imwrite(os.path.join(odir, f'sheet_{chunk[0]:04d}.png'), np.concatenate(rows, 0))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
