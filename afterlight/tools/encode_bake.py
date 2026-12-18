#!/usr/bin/env python3
"""Encode the raw float output of the GI baker for the browser.

lightmap.f32 (W*H*3 float, E/pi)      -> assets/bake/lightmap.png  (sqrt-RGBM, range 16)
probes.f32   (N*7 float: A rgb, D xyz, valid) -> assets/bake/probes.bin
     layout: N*4 uint8 (sqrt(A/4) rgb, valid) followed by N*4 uint8 (D/4+0.5 xyz, 0)
"""
import json, sys, os
import numpy as np
from PIL import Image

src, dst, scene = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(dst, exist_ok=True)
hdr = json.load(open(scene))
W, H = hdr['atlasW'], hdr['atlasH']
dims = hdr['probes']['dims']

lm = np.fromfile(os.path.join(src, 'lightmap.f32'), dtype=np.float32).reshape(H, W, 3)
lm = np.clip(np.nan_to_num(lm), 0, 16)
s = np.sqrt(lm / 16.0)                          # 0..1
m = np.clip(np.max(s, axis=2, keepdims=True), 1.0 / 255, 1.0)
m = np.ceil(m * 255) / 255
rgb = np.clip(np.round(s / m * 255), 0, 255)
img = np.concatenate([rgb, m * 255], axis=2).astype(np.uint8)
Image.fromarray(img, 'RGBA').save(os.path.join(dst, 'lightmap.png'), optimize=True)

# verify round trip
dec = ((img[..., :3] / 255.0) * (img[..., 3:4] / 255.0)) ** 2 * 16
err = np.abs(dec - lm)
print('lightmap', W, H, 'max', lm.max(), 'mean abs err', err.mean(), 'max rel err (>0.01)',
      (err / np.maximum(lm, 1e-3))[lm > 0.01].max() if (lm > 0.01).any() else 0)

pr = np.fromfile(os.path.join(src, 'probes.f32'), dtype=np.float32).reshape(-1, 7)
assert pr.shape[0] == dims[0] * dims[1] * dims[2], (pr.shape, dims)
A = np.clip(np.nan_to_num(pr[:, :3]), 0, 4)
D = np.clip(np.nan_to_num(pr[:, 3:6]), -2, 2)
a8 = np.concatenate([np.round(np.sqrt(A / 4.0) * 255), np.round(np.clip(pr[:, 6:7], 0, 1) * 255)], axis=1)
d8 = np.concatenate([np.round((D / 4.0 + 0.5) * 255), np.zeros((len(pr), 1))], axis=1)
blob = np.concatenate([a8, d8], axis=0).clip(0, 255).astype(np.uint8)
blob.tofile(os.path.join(dst, 'probes.bin'))
json.dump({'atlas': [W, H], 'lmRange': 16, 'probes': hdr['probes'], 'probeRange': 4, 'dRange': 4},
          open(os.path.join(dst, 'bake.json'), 'w'))
print('probes', dims, 'A max', A.max(), 'bytes', blob.nbytes)
