"""Old-cartoon finish pass for a whole composed frame (captions go on after)."""
from __future__ import annotations

import numpy as np
from PIL import Image, ImageFilter

W, H = 1080, 1920


class Finisher:
    def __init__(self, seed=7, w=W, h=H):
        self.w, self.h = w, h
        rng = np.random.default_rng(seed)
        # slow mottling fields (low frequency), cross-faded over time
        self.mottle = []
        for k in range(4):
            small = rng.normal(0, 1, (h // 48 + 2, w // 48 + 2)).astype(np.float32)
            im = Image.fromarray(((small - small.min()) / (np.ptp(small) + 1e-6) * 255).astype(np.uint8))
            im = im.resize((w, h), Image.BICUBIC).filter(ImageFilter.GaussianBlur(30))
            a = np.asarray(im, np.float32) / 255.0
            self.mottle.append((a - a.mean()) / (a.std() + 1e-6))
        # grain bank (brightness only)
        self.grain = [rng.normal(0, 1, (h, w)).astype(np.float32) for _ in range(6)]
        # vignette
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        r = np.sqrt(((xx - w / 2) / (w * 0.62)) ** 2 + ((yy - h / 2) / (h * 0.62)) ** 2)
        self.vig = (1.0 - 0.22 * np.clip(r - 0.35, 0, 1) ** 1.6).astype(np.float32)[..., None]
        self.lift = np.array([30, 17, 12], np.float32)   # blacks lift to deep brown
        self.warm = np.array([1.035, 1.0, 0.945], np.float32)

    def __call__(self, img: Image.Image, t: float, frame: int) -> Image.Image:
        img = img.convert("RGB")
        # 1. soften the ink ~1 px, 2. unsharp (r5, 60%) -> faint pale rim on strokes
        img = img.filter(ImageFilter.GaussianBlur(0.75))
        img = img.filter(ImageFilter.UnsharpMask(radius=5, percent=60, threshold=0))
        # 3. colour channels blurred more than brightness, shifted 2 px off-register
        ycc = img.convert("YCbCr")
        y, cb, cr = ycc.split()
        cb = cb.filter(ImageFilter.GaussianBlur(2.4)).transform(cb.size, Image.AFFINE, (1, 0, -2, 0, 1, -1))
        cr = cr.filter(ImageFilter.GaussianBlur(2.4)).transform(cr.size, Image.AFFINE, (1, 0, 2, 0, 1, 1))
        img = Image.merge("YCbCr", (y, cb, cr)).convert("RGB")
        a = np.asarray(img, np.float32)
        # 4. slow slight mottling of flat fills
        ph = t / 3.5
        i0 = int(ph) % len(self.mottle)
        i1 = (i0 + 1) % len(self.mottle)
        f = ph - int(ph)
        f = f * f * (3 - 2 * f)
        m = self.mottle[i0] * (1 - f) + self.mottle[i1] * f
        a *= (1.0 + 0.028 * m)[..., None]
        # 5. gentle bloom
        lum = a.mean(axis=2)
        bright = np.clip(lum - 190, 0, None)
        if bright.max() > 0:
            bi = Image.fromarray(np.clip(bright * 3, 0, 255).astype(np.uint8)).resize((self.w // 4, self.h // 4),
                                                                                         Image.BILINEAR)
            bi = bi.filter(ImageFilter.GaussianBlur(10)).resize((self.w, self.h), Image.BILINEAR)
            b = np.asarray(bi, np.float32)[..., None] / 255.0
            a = a + (255 - a) * b * 0.22
        # 6. warm tone + lifted blacks + vignette
        a = a * self.warm
        a = self.lift + a * (1 - self.lift / 255.0)
        a = a * self.vig
        # 7. fine grain in brightness only
        g = self.grain[frame % len(self.grain)]
        a += (g * 3.4)[..., None]
        return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
