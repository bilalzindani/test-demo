"""Pack the baked guns for the page.   python -I pack_guns.py <bake dir> <out dir>
Frame in the file: x right, y up, z back (so the muzzle points down -z), origin at the trigger, metres."""
import sys, os, json, gzip, base64
import numpy as np
from PIL import Image
SRC, OUT = sys.argv[1:3]; os.makedirs(OUT, exist_ok=True); PARTS = ['body', 'mag', 'bolt', 'trigger', 'barrels', 'glass']; blob = []; off = 0
def put(a):
    global off
    b = a.tobytes(); pad = (4 - off % 4) % 4; blob.append(b'\0' * pad + b); o = off + pad; off = o + len(b); return o
# hands: r = palm on the grip, l = palm under the fore-end; eye = height of the sight line; all (right, up, forward) in metres
META = {
 'pistol':  dict(grip=[0, -.032, -.062], left=[-.010, -.040, -.052], eye=.0560, muzzle=[0, .036, .124], eject=[.014, .040, .00], butt=-.10, hold='pistol', slide=-.030),
 'm1911':   dict(grip=[0, -.035, -.092], left=[-.010, -.042, -.080], eye=.0565, muzzle=[0, .044, .094], eject=[.010, .046, -.03], butt=-.12, hold='pistol', slide=-.042),
 'smg':     dict(grip=[0, -.050, -.092], left=[0, -.050, .085], eye=.0885, muzzle=[0, .050, .346], eject=[.020, .052, .11], butt=-.343, hold='mag', slide=-.055),
 'shotgun': dict(grip=[0, .004, -.105], left=[0, .018, .210], eye=.0735, muzzle=[.0126, .049, .709], eject=[0, .055, .05], butt=-.37, hold='stock', slide=0),
 'akm':     dict(grip=[0, -.050, -.082], left=[0, .018, .275], eye=.0975, muzzle=[0, .034, .582], eject=[.015, .050, .05], butt=-.345, hold='rifle', slide=-.070),
 'l1a1':    dict(grip=[0, -.045, -.090], left=[0, .040, .250], eye=.1070, muzzle=[0, .055, .770], eject=[.015, .060, .10], butt=-.37, hold='rifle', slide=-.060),
 'rifle':   dict(grip=[0, .002, -.100], left=[0, .026, .290], eye=.0960, muzzle=[0, .062, .886], eject=[.012, .060, .05], butt=-.347, hold='stock', slide=-.075),
}
out = {}
for g, m in META.items():
    z = np.load(f'{SRC}/{g}.npz'); L = []
    for l in range(3):
        P, N, U, K, F = (z[f'{k}{l}'] for k in 'PNUKF'); P = np.column_stack([P[:, 0], P[:, 2], -P[:, 1]]); N = np.column_stack([N[:, 0], N[:, 2], -N[:, 1]]); fk = K[F[:, 0]]; o = np.argsort(fk, kind='stable'); F = F[o]; fk = fk[o]
        lo, hi = P.min(0), P.max(0); q = np.zeros((len(P), 4), np.uint16); q[:, :3] = np.round((P - lo) / (hi - lo) * 65535); n = np.zeros((len(P), 4), np.int8); n[:, :3] = np.round(N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9) * 127)
        parts = {PARTS[k]: [int(np.argmax(fk == k)) * 3, int((fk == k).sum()) * 3] for k in np.unique(fk)}; L.append(dict(n=len(P), t=int(F.size), lo=lo.round(5).tolist(), hi=hi.round(5).tolist(), p=put(q), nr=put(n), uv=put(np.round(np.clip(U, 0, 1) * 65535).astype(np.uint16)), ix=put(F.astype(np.uint16)), parts=parts))
    out[g] = dict(lods=L, **{k: ([v[0], v[1], -v[2]] if isinstance(v, list) else v) for k, v in m.items()}, box={PARTS[k]: [np.column_stack([z['P0'][:, 0], z['P0'][:, 2], -z['P0'][:, 1]])[z['K0'] == k].min(0).round(4).tolist(), np.column_stack([z['P0'][:, 0], z['P0'][:, 2], -z['P0'][:, 1]])[z['K0'] == k].max(0).round(4).tolist()] for k in np.unique(z['K0'])})
    for s in 'an': Image.open(f'{SRC}/{g}_{s}.png').save(f'{OUT}/{g}_{s}.webp', quality=86 if s == 'a' else 88, method=5, exact=True)
    print(g, [(l['n'], l['t'] // 3) for l in L], [os.path.getsize(f'{OUT}/{g}_{s}.webp') // 1024 for s in 'an'])
raw = b''.join(blob); open(f'{OUT}/guns.b64.txt', 'wb').write(base64.b64encode(gzip.compress(raw, 9, mtime=0))); json.dump(out, open(f'{OUT}/guns.json', 'w')); print(len(raw), os.path.getsize(f'{OUT}/guns.b64.txt'))
