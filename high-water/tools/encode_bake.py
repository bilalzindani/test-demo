#!/usr/bin/env python3
"""Pack the raw float output of the light baker for the browser.   encode_bake.py <baker in> <baker out> <assets/bake>

lightmap.f32  -> lightmap.webp   detail: sqrt(value / coarse / 4);  the coarse map carries the wide brightness range
ground.f32    -> ground.webp     sqrt(value / scale), one texel a metre
probes.f32    -> light.b64.txt   gzip of: coarse map | air colour | brick colour | brick table | air direction | brick direction
"""
import base64, gzip, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

inp, src, dst = sys.argv[1:4]; os.makedirs(dst, exist_ok=True); hdr = json.load(open(os.path.join(inp, 'scene.json'))); W, H = hdr['atlas']; rd = lambda p, t=np.float32: np.fromfile(p, dtype=t)
lm = np.clip(np.nan_to_num(rd(os.path.join(src, 'lightmap.f32')).reshape(H, W, 3)), 0, 60); CW, CH = W // 16, max(1, round(H / 16)); used = lm.max(2) > 0; f = np.maximum(lm, 2e-4)
def up(c):
    y = (np.arange(H) + 0.5) / H * CH - 0.5; x = (np.arange(W) + 0.5) / W * CW - 0.5; y0 = np.floor(y).astype(int); x0 = np.floor(x).astype(int); ty = (y - y0)[:, None, None]; tx = (x - x0)[None, :, None]; cy = lambda i: np.clip(i, 0, CH - 1); cx = lambda i: np.clip(i, 0, CW - 1)
    a = c[cy(y0)][:, cx(x0)] * (1 - tx) + c[cy(y0)][:, cx(x0 + 1)] * tx; b = c[cy(y0 + 1)][:, cx(x0)] * (1 - tx) + c[cy(y0 + 1)][:, cx(x0 + 1)] * tx; return a * (1 - ty) + b * ty
yi = np.minimum((np.arange(H) * CH) // H, CH - 1); xi = np.minimum((np.arange(W) * CW) // W, CW - 1); cell = (yi[:, None] * CW + xi[None, :])[used]; cnt = np.bincount(cell, minlength=CW * CH); C = np.zeros((CH, CW, 3)); top = np.zeros((CH, CW))
for k in range(3): C[..., k] = np.where(cnt > 0, np.exp(np.bincount(cell, np.log(f[..., k][used]), CW * CH) / np.maximum(cnt, 1)), 0).reshape(CH, CW)
np.maximum.at(top.reshape(-1), cell, lm.max(2)[used]); lum = np.maximum(C.max(2), 1e-9); C *= np.maximum(1, top / 2.6 / lum)[..., None]; empty = (cnt == 0).reshape(CH, CW)
for _ in range(4):
    P = np.pad(C, ((1, 1), (1, 1), (0, 0))); M = np.pad(~empty, 1).astype(float); o9 = [(a, b) for a in (0, 1, 2) for b in (0, 1, 2)]; s = sum(P[a:CH + a, b:CW + b] * M[a:CH + a, b:CW + b][..., None] for a, b in o9); n = sum(M[a:CH + a, b:CW + b] for a, b in o9); g = empty & (n > 0); C[g] = s[g] / n[g][:, None]; empty = empty & ~g
C = np.maximum(C, 1e-4).astype(np.float16); U = up(C.astype(np.float32)); r = np.clip(lm / U / 4, 0, 1); r[~used] = 0.25; rng = np.random.default_rng(1); enc = np.clip(np.floor(np.sqrt(r) * 255 + rng.random((H, W, 1))), 0, 255).astype(np.uint8)
out = os.path.join(dst, 'lightmap.webp'); Image.fromarray(enc, 'RGB').save(out, quality=88, method=5); print('light map', W, H, 'max %.2f mean %.4f' % (lm.max(), lm[used].mean()), os.path.getsize(out) // 1024, 'KB')

# the ground: soften only where the difference is within the noise
N = hdr['ground']; g = rd(os.path.join(src, 'ground.f32')).reshape(N, N, 4); bad = g[..., 0] < 0; g = np.nan_to_num(g)
idx = nd.distance_transform_edt(bad, return_distances=False, return_indices=True); g = g[idx[0], idx[1]]; col, var = g[..., :3].copy(), nd.uniform_filter(g[..., 3], 3); Y = lambda c: c @ np.array([0.2126, 0.7152, 0.0722])
for it in range(3):
    st = 1 << it; l0 = Y(col); sig = 2.0 * np.sqrt(var) + 0.004 + 0.01 * l0; acc = np.zeros_like(col); ws = np.zeros((N, N)); k5 = [1, 4, 6, 4, 1]
    for a in range(-2, 3):
        for b in range(-2, 3): q = np.roll(col, (a * st, b * st), (0, 1)); w = k5[a + 2] * k5[b + 2] * np.exp(-np.abs(Y(q) - l0) / sig); acc += q * w[..., None]; ws += w
    col = acc / ws[..., None]; var = var * 0.35
scale = float(np.percentile(col, 99.95)); e = np.sqrt(np.clip(col / scale, 0, 1)) * 255 + rng.random((N, N, 1)); out = os.path.join(dst, 'ground.webp'); Image.fromarray(np.clip(np.floor(e), 0, 255).astype(np.uint8), 'RGB').save(out, quality=94, method=5); print('ground scale %.2f mean %.3f' % (scale, col.mean()), os.path.getsize(out) // 1024, 'KB')

nx, nz, ny, step = hdr['air']; F = hdr['fine']; pr = np.nan_to_num(rd(os.path.join(src, 'probes.f32')).reshape(-1, 7)); na = nx * nz * ny; air = pr[:na].reshape(ny, nz, nx, 7).copy(); fine = pr[na:].reshape(F['n'], F['layers'], 9, 9, 7).copy()
def fill(v, axes, it):  # empty probes take the mean of their neighbours
    for _ in range(it):
        ok = v[..., 6] > 0
        if ok.all(): break
        s = np.zeros_like(v); n = np.zeros(ok.shape)
        for ax in axes:
            for d in (-1, 1):
                q = np.roll(v, d, ax); m = np.roll(ok, d, ax); sl = [slice(None)] * ok.ndim; sl[ax] = 0 if d == 1 else -1; m = m.copy(); m[tuple(sl)] = False; s += q * m[..., None]; n += m
        g = ~ok & (n > 0); v[g] = s[g] / n[g][:, None]; v[g, 6] = 1
    return v
air = fill(air, (1, 2, 0), 8); fine = fill(fine, (1, 2, 3), 12); print('air holes', (air[..., 6] <= 0).sum(), 'brick holes', (fine[..., 6] <= 0).sum())
sm = lambda v, s: np.stack([nd.gaussian_filter(v[..., k], s) for k in range(6)], -1); air[..., :6] = air[..., :6] * 0.4 + sm(air, (0, 0.8, 0.8)) * 0.6
# neighbouring bricks share their border, so no seam shows
tab = rd(os.path.join(inp, 'brick.f32')).reshape(80, 80, 4); V = np.zeros((F['layers'], F['bh'] * 9, F['bw'] * 9, 7), np.float32)
for n in range(F['n']): b, a = divmod(n, F['bw']); V[:, b * 9:b * 9 + 9, a * 9:a * 9 + 9] = fine[n]
def pack(v):
    A = np.concatenate([np.clip(v[..., :3], 0, 60), np.ones(v.shape[:-1] + (1,), np.float32)], -1).astype(np.float16); A.view(np.uint16)[...] = (A.view(np.uint16) + 8) & 0xFFF0; D = np.concatenate([np.round((np.clip(v[..., 3:6], -2, 2) / 4 + 0.5) * 255), np.zeros(v.shape[:-1] + (1,))], -1).clip(0, 255).astype(np.uint8); return A.tobytes(), D.tobytes()
A1, D1 = pack(air); A2, D2 = pack(V); blob = np.concatenate([C, np.ones((CH, CW, 1), np.float16)], 2).tobytes() + A1 + A2 + tab.tobytes() + D1 + D2; open(os.path.join(dst, 'light.b64.txt'), 'wb').write(base64.b64encode(gzip.compress(blob, 9, mtime=0)))
json.dump({'atlas': [W, H], 'coarse': [CW, CH], 'air': [nx, nz, ny, step], 'fine': [F['bw'] * 9, F['bh'] * 9, F['layers'], F['bw'], F['bh']], 'ground': scale}, open(os.path.join(dst, 'bake.json'), 'w')); print('probes KB', os.path.getsize(os.path.join(dst, 'light.b64.txt')) // 1024)
