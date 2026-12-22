#!/usr/bin/env python3
"""Pack the raw float output of the light baker for the browser.

lightmap.f32 (W*H*3, irradiance/pi)  -> lightmap.webp     detail: sqrt(value / coarse / 4)
                                     -> light.b64.txt     gzip of: coarse map, half float RGBA (CW*CH*4)
probes.f32   (N*7: A rgb, D xyz, ok)                      probe colour, half float RGBA (N*4)
                                                          probe direction, uint8 RGBA (N*4)
The coarse map carries the wide brightness range, so the 8 bit image only has to hold
small variations and dark corners stay free of banding and colour blotches.
"""
import base64, gzip, json, os, sys
import numpy as np
from PIL import Image

src, dst, scene = sys.argv[1:4]; os.makedirs(dst, exist_ok=True)
hdr = json.load(open(scene)); W, H = hdr['atlasW'], hdr['atlasH']; dims = hdr['probes']['dims']
lm = np.clip(np.nan_to_num(np.fromfile(os.path.join(src, 'lightmap.f32'), dtype=np.float32).reshape(H, W, 3)), 0, 60)
CW, CH = W // 16, max(1, round(H / 16)); used = lm.max(2) > 0; f = np.maximum(lm, 2e-4)

def up(c):  # bilinear, exactly as the texture unit will do it
    y = (np.arange(H) + 0.5) / H * CH - 0.5; x = (np.arange(W) + 0.5) / W * CW - 0.5
    y0 = np.floor(y).astype(int); x0 = np.floor(x).astype(int); ty = (y - y0)[:, None, None]; tx = (x - x0)[None, :, None]
    cy = lambda i: np.clip(i, 0, CH - 1); cx = lambda i: np.clip(i, 0, CW - 1)
    a = c[cy(y0)][:, cx(x0)] * (1 - tx) + c[cy(y0)][:, cx(x0 + 1)] * tx; b = c[cy(y0 + 1)][:, cx(x0)] * (1 - tx) + c[cy(y0 + 1)][:, cx(x0 + 1)] * tx
    return a * (1 - ty) + b * ty

yi = np.minimum((np.arange(H) * CH) // H, CH - 1); xi = np.minimum((np.arange(W) * CW) // W, CW - 1); cell = (yi[:, None] * CW + xi[None, :])[used]
cnt = np.bincount(cell, minlength=CW * CH); C = np.zeros((CH, CW, 3)); top = np.zeros((CH, CW))
for k in range(3): C[..., k] = np.where(cnt > 0, np.exp(np.bincount(cell, np.log(f[..., k][used]), CW * CH) / np.maximum(cnt, 1)), 0).reshape(CH, CW)
np.maximum.at(top.reshape(-1), cell, lm.max(2)[used]); lum = np.maximum(C.max(2), 1e-9); C *= np.maximum(1, top / 2.6 / lum)[..., None]
empty = (cnt == 0).reshape(CH, CW)
for _ in range(4):  # grow into empty cells
    P = np.pad(C, ((1, 1), (1, 1), (0, 0))); M = np.pad(~empty, 1).astype(float); s = sum(P[1 + a:CH + 1 + a, 1 + b:CW + 1 + b] * M[1 + a:CH + 1 + a, 1 + b:CW + 1 + b][..., None] for a in (-1, 0, 1) for b in (-1, 0, 1)); n = sum(M[1 + a:CH + 1 + a, 1 + b:CW + 1 + b] for a in (-1, 0, 1) for b in (-1, 0, 1)); g = empty & (n > 0); C[g] = s[g] / n[g][:, None]; empty = empty & ~g
C = np.maximum(C, 1e-4).astype(np.float16); U = up(C.astype(np.float32)); r = np.clip(lm / U / 4, 0, 1); r[~used] = 0.25
rng = np.random.default_rng(1); enc = np.clip(np.floor(np.sqrt(r) * 255 + rng.random((H, W, 1))), 0, 255).astype(np.uint8)
out = os.path.join(dst, 'lightmap.webp'); Image.fromarray(enc, 'RGB').save(out, quality=92, method=5)
dec = (np.asarray(Image.open(out).convert('RGB')) / 255.0) ** 2 * 4 * U; rel = (np.abs(dec - lm).mean(2) / np.maximum(lm.mean(2), 1e-4))[used]
print('lightmap', W, H, 'coarse', CW, CH, 'max %.2f mean %.4f' % (lm.max(), lm[used].mean()), 'relative error mean %.3f p99 %.3f' % (rel.mean(), np.percentile(rel, 99)), os.path.getsize(out) // 1024, 'KB')

pr = np.fromfile(os.path.join(src, 'probes.f32'), dtype=np.float32).reshape(-1, 7); assert len(pr) == dims[0] * dims[1] * dims[2]
A = np.concatenate([np.clip(np.nan_to_num(pr[:, :3]), 0, 60), np.ones((len(pr), 1))], 1).astype(np.float16)
D = np.concatenate([np.round((np.clip(np.nan_to_num(pr[:, 3:6]), -2, 2) / 4 + 0.5) * 255), np.zeros((len(pr), 1))], 1).clip(0, 255).astype(np.uint8)
A.view(np.uint16)[:] &= 0xFFF0  # the last bits are noise; dropping them helps the compressor
blob = np.concatenate([C, np.ones((CH, CW, 1), np.float16)], 2).tobytes() + A.tobytes() + D.tobytes()
open(os.path.join(dst, 'light.b64.txt'), 'wb').write(base64.b64encode(gzip.compress(blob, 9, mtime=0)))
json.dump({'file': 'lightmap.webp', 'atlas': [W, H], 'coarse': [CW, CH], 'probes': hdr['probes']}, open(os.path.join(dst, 'bake.json'), 'w'))
print('probes', dims, 'max', A[:, :3].max(), 'KB', os.path.getsize(os.path.join(dst, 'light.b64.txt')) // 1024)
