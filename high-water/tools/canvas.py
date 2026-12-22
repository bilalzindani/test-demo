"""The webbing canvas of the vests and packs, from Poly Haven's "Rough Linen" (CC0): dye taken out so each piece can have its own colour.
usage: python tools/canvas.py <folder with rough_linen_{diff,nor_gl,rough,ao}_1k.jpg> <output folder>"""
import sys, os, numpy as np
from PIL import Image
D, OUT = sys.argv[1:3]; N = 512
im = lambda k, m: np.asarray(Image.open(os.path.join(D, f'rough_linen_{k}_1k.jpg')).convert(m).resize((N, N), Image.LANCZOS)).astype(np.float64) / 255
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4); srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
L = lin(im('diff', 'RGB')) @ [0.2126, 0.7152, 0.0722]; L *= im('ao', 'L') ** 0.8; L = np.clip(0.5 * (L / L.mean()) ** 1.2, 0, 1)
a = np.dstack([srgb(L)] * 3 + [np.ones((N, N))]); Image.fromarray((a * 255 + 0.5).astype(np.uint8), 'RGBA').convert('RGB').save(f'{OUT}/canvas_a.webp', quality=84, method=6)
n = im('nor_gl', 'RGB'); q = np.dstack([n[..., 0], n[..., 1], np.clip(im('rough', 'L') * 0.4 + 0.55, 0, 0.97), np.full((N, N), 0.5)]); Image.fromarray((q * 255 + 0.5).astype(np.uint8), 'RGBA').save(f'{OUT}/canvas_n.webp', quality=88, method=6, exact=True)
