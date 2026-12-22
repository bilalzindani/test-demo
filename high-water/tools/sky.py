# Sky photograph (Poly Haven, CC0) -> the upper half as an 8-bit image with a wide range, plus the numbers the shaders and the light baker need.
import sys, json, numpy as np
from PIL import Image
def read_hdr(p):
    f = open(p, 'rb'); 
    while True:
        l = f.readline()
        if l.strip() == b'': break
    h, w = [int(q) for q in f.readline().split()[1::2]]; d = np.frombuffer(f.read(), np.uint8); out = np.empty((h, w, 4), np.uint8); i = 0
    for y in range(h):
        i += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(d[i]); i += 1
                if n > 128: out[y, x:x + n - 128, c] = d[i]; i += 1; x += n - 128
                else: out[y, x:x + n, c] = d[i:i + n]; i += n; x += n
    e = out[..., 3].astype(np.int32); return out[..., :3] * np.ldexp(1.0, e - 136)[..., None]
src, out = sys.argv[1:3]; I = read_hdr(src).astype(np.float64); h, w = I.shape[:2]; L = I @ [0.2126, 0.7152, 0.0722]; y, x = np.unravel_index(np.argmax(L), L.shape)
el = 90 - (y + .5) / h * 180; az = (x + .5) / w * 2 * np.pi; print('size', w, h, 'sun el', round(el, 2), 'az', round(az, 4), 'peak', L.max())
th = (np.arange(h) + .5) / h * np.pi; dom = (np.sin(th) * np.pi / h * 2 * np.pi / w)[:, None]
ph = (np.arange(w) + .5) / w * 2 * np.pi; D = np.stack([np.sin(th)[:, None] * np.cos(ph), np.repeat(np.cos(th)[:, None], w, 1), np.sin(th)[:, None] * np.sin(ph)], -1); sd = D[y, x]
near = (D @ sd) > np.cos(np.radians(4)); base = np.median(I[(D @ sd > np.cos(np.radians(7))) & ~near], 0); cap = np.minimum(I, np.maximum(base * 2.2, 0)); sunE = ((I - cap) * near[..., None] * dom[..., None]).sum((0, 1)); J = np.where(near[..., None], cap, I)
# the photograph's sun is very low: open the sky up near the horizon so that it stands where the game's light comes from
WANT = 18.0; q = np.log(el / 90) / np.log(WANT / 90); src_el = 90 * (np.clip(90 - np.degrees(th), 0, 90) / 90) ** q; ry = np.clip((90 - src_el) / 180 * h - .5, 0, h - 1.001); y0 = ry.astype(int); f = (ry - y0)[:, None, None]; J = np.where((th < np.pi / 2)[:, None, None], J[y0] * (1 - f) + J[y0 + 1] * f, J); el = WANT
up = D[..., 1] > 0; E = (J * up[..., None] * D[..., 1:2] * dom[..., None]).sum((0, 1)) / np.pi; print('sun irradiance/pi', sunE / np.pi, 'sky up E/pi', E, 'max sky', J[up].max())
k = float(sys.argv[3]) if len(sys.argv) > 3 else 0.43 / E[1]; J *= k; E *= k; rng = 8.0; gam = 2.6
u = J[:h // 2]; e = np.clip(u / rng, 0, 1) ** (1 / gam); Image.fromarray((e * 255 + .5).astype(np.uint8)).resize((4096, 1024), Image.LANCZOS).save(out + '/sky.webp', quality=88, method=6)
low = np.array([Image.fromarray(u[..., c].astype(np.float32)).resize((128, 32), Image.BOX) for c in range(3)]).transpose(1, 2, 0).astype('<f4'); open(out + '/sky_low.f32', 'wb').write(low.tobytes())
print('scale', k, 'E', E, 'azimuth', az, 'horizon', u[-4:].mean((0, 1)), 'sunE scaled', sunE * k / np.pi); json.dump({'up': E.round(4).tolist(), 'azimuth': round(float(az), 5), 'elevation': round(float(el), 2), 'range': rng, 'gamma': gam, 'horizon': u[-4:].mean((0, 1)).round(4).tolist()}, open(out + '/sky.json', 'w'))
