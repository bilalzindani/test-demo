"""Contact sheet: one still per shot, pulled from the encoded shot files."""
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from PIL import Image, ImageDraw, ImageFont  # noqa: E402
from lustig.film import build  # noqa: E402

OUT = os.path.join(ROOT, "lustig", "out")


def main(out, cols=8, frac=0.6):
    shots = build()
    tw, th, lab, pad = 270, 480, 64, 14
    rows = (len(shots) + cols - 1) // cols
    G = Image.new("RGB", (cols * (tw + pad) + pad, rows * (th + lab + pad) + pad + 90), (30, 17, 12))
    d = ImageDraw.Draw(G)
    fb = ImageFont.truetype(os.path.join(ROOT, "fonts", "Fredoka-Bold.ttf"), 22)
    fs = ImageFont.truetype(os.path.join(ROOT, "fonts", "Fredoka-SemiBold.ttf"), 15)
    ft = ImageFont.truetype(os.path.join(ROOT, "fonts", "Fredoka-Bold.ttf"), 44)
    d.text((pad, 22), "HE SOLD THE EIFFEL TOWER FOR SCRAP — contact sheet (one still per shot)", font=ft,
           fill=(255, 226, 26))
    tmp = os.path.join(OUT, "shots", "_still.png")
    for i, sh in enumerate(shots):
        r, c = divmod(i, cols)
        x, y = pad + c * (tw + pad), 90 + pad + r * (th + lab + pad)
        f = int(sh.nframes * frac)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", os.path.join(OUT, "shots", f"{sh.id}.mp4"),
                        "-vf", f"select=eq(n\\,{f})", "-vsync", "0", "-frames:v", "1", tmp], check=True)
        G.paste(Image.open(tmp).resize((tw, th), Image.LANCZOS), (x, y))
        d.text((x, y + th + 4), f"{sh.id}  {sh.kind}  {sh.dur:.1f}s", font=fb, fill=(255, 226, 26))
        d.text((x, y + th + 32), " / ".join(cc[2] for cc in sh.captions)[:40], font=fs, fill=(230, 220, 236))
    os.remove(tmp)
    G.save(out, optimize=True)
    print(out, G.size)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(OUT, "contact_sheet.png"))
