"""Design sheet: locked palette, cast lineup, expression heads, hands, sets, props."""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from PIL import Image, ImageDraw, ImageFont  # noqa: E402

from kit.rig import Sc, T, draw_part, part  # noqa: E402
from kit.svg import Svg  # noqa: E402
from kit.finish import Finisher  # noqa: E402
from lustig import cast as CS, props as PR, palette as C  # noqa: E402
from lustig.film import SETS  # noqa: E402
from lustig.rigs import rig  # noqa: E402
from kit.engine import Shot, Camera, render_frame  # noqa: E402

W = 2400
BG = (241, 235, 244)
INKC = (23, 11, 8)
FB = os.path.join(ROOT, "fonts", "Fredoka-Bold.ttf")
FS = os.path.join(ROOT, "fonts", "Fredoka-SemiBold.ttf")


def font(p, s):
    return ImageFont.truetype(p, s)


def drawing(fn, scale=1.0):
    s = Svg()
    fn(s)
    p, _ = s.render(scale=scale)
    return Image.open(p).convert("RGBA")


def fit(im, w, h):
    im = im.copy()
    im.thumbnail((w, h), Image.LANCZOS)
    return im


def hexrgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def main(out):
    rows = []
    # ---------------- cast lineup (assembled rigs, same scale) -----------------
    lineup = Image.new("RGBA", (W, 1180), BG + (255,))
    cam = Sc(0.48)
    rig("lustig").draw(lineup, dict(x=600, y=1440, parts={"head": {"v": "smug"}, "uarm_f": {"rot": -40},
                                                          "farm_f": {"rot": -30}, "hand_f": {"v": "palm"},
                                                          "uarm_n": {"rot": 10}, "farm_n": {"rot": -60},
                                                          "hand_n": {"v": "flat"}}), cam)
    rig("poisson").draw(lineup, dict(x=1640, y=2000, parts={"head": {"v": "joy"}, "uarm_n": {"rot": 30},
                                                            "farm_n": {"rot": 60}, "hand_n": {"v": "flat"},
                                                            "uarm_f": {"rot": -30}, "farm_f": {"rot": -60},
                                                            "hand_f": {"v": "flat"}}), cam)
    rig("madame").draw(lineup, dict(x=2620, y=2016, parts={"head": {"v": "suspect+lorg"}, "uarm_n": {"rot": 150},
                                                           "farm_n": {"rot": 70}, "hand_n": {"v": "pinch"},
                                                           "uarm_f": {"rot": -10}, "farm_f": {"rot": -30},
                                                           "hand_f": {"v": "flat"}}), cam)
    for i, lk in enumerate(CS.EXTRA_LOOKS):
        p = part(("sheet_dealer", lk), lambda svg, l=lk: CS.dealer(svg, l, "neutral"), scale=2.0)
        draw_part(lineup, p, cam @ T(3330 + (i % 3) * 560, 980 + (i // 3) * 760) @ Sc(0.62))
    draw_part(lineup, part(("sheet_gendarme",), lambda s: CS.gendarme(s, "whistle"), scale=2.0),
              cam @ T(4500, 2300) @ Sc(0.72))
    draw_part(lineup, part(("sheet_buyer2",), lambda s: CS.buyer2(s, "shout"), scale=2.0),
              cam @ T(4120, 2300) @ Sc(0.72))
    rows.append(("CAST — the thin one, the huge one, the short one (same scale), plus extras with fewer marks", lineup))

    # ---------------- expression heads ------------------------------------------
    def heads(fn, names, cell, sc):
        im = Image.new("RGBA", (W, cell[1] + 50), BG + (255,))
        d = ImageDraw.Draw(im)
        n = len(names)
        cw = W // n
        for i, e in enumerate(names):
            h = fit(drawing(lambda s, e=e: fn(s, e), scale=sc), cw - 10, cell[1])
            im.alpha_composite(h, (i * cw + (cw - h.width) // 2, cell[1] - h.height))
            d.text((i * cw + cw // 2, cell[1] + 24), e.replace("+lorg", " + lorgnette"), font=font(FS, 26), fill=INKC,
                   anchor="mm")
        return im
    rows.append(("VICTOR LUSTIG — top hat, waxed moustache, hooked nose, gold tooth, cheek scar",
                 heads(CS.lustig_head, ["neutral", "blink", "talk", "smug", "anger", "shock", "sorrow", "whisper",
                                        "joy", "wink"], (240, 420), 0.9)))
    rows.append(("ANDRÉ POISSON — bald dome, walrus moustache, giant jowls and chins",
                 heads(CS.poisson_head, ["neutral", "blink", "talk", "joy", "smug", "shock", "anger", "grief",
                                         "greedy", "chomp"], (240, 300), 0.9)))
    rows.append(("MADAME POISSON — cloche + plume, needle nose, lorgnette, fox stole",
                 heads(lambda s, e: CS.madame_head(s, e.replace("+lorg", ""), lorgnette="+lorg" in e),
                       ["neutral", "blink", "suspect", "sniff", "shock", "smug", "talk", "glare", "suspect+lorg"],
                       (260, 360), 0.9)))

    # ---------------- hands ---------------------------------------------------------
    hands = Image.new("RGBA", (W, 330), BG + (255,))
    d = ImageDraw.Draw(hands)
    poses = ["open", "flat", "palm", "fist", "point", "grip", "rub", "pinch"]
    cw = W // len(poses)
    for i, ps in enumerate(poses):
        for j, (lit, who) in enumerate(((True, "L"), (False, "P"))):
            if who == "L":
                im = drawing(lambda s, p=ps: CS.lustig_hand(s, p, "near"), scale=1.6)
            else:
                im = drawing(lambda s, p=ps: CS.poisson_hand(s, p, "far"), scale=1.6)
            im = fit(im, cw // 2 - 6, 260)
            hands.alpha_composite(im, (i * cw + j * (cw // 2) + 3, 262 - im.height))
        d.text((i * cw + cw // 2, 300), ps, font=font(FS, 26), fill=INKC, anchor="mm")
    rows.append(("HANDS — Lustig's lit hand (thin, pinky ring) / Poisson's hand in shade (fat, signet ring)", hands))

    # ---------------- sets (finished frames at the reference camera) -----------------
    fin = Finisher()
    sets_row = Image.new("RGBA", (W, 900), BG + (255,))
    d = ImageDraw.Draw(sets_row)
    names = [("paris_night", "Paris rooftops — night"), ("paris_day", "Paris rooftops — day"),
             ("salon", "Hôtel de Crillon salon"), ("train", "Train compartment"), ("cell", "Prison cell, 1947")]
    cw = W // len(names)
    for i, (sn, label) in enumerate(names):
        S = SETS[sn]
        cam_ = Camera(S.cam_ref[0], S.cam_ref[1], S.z_ref * 1.05, drift=(0, 0))
        sh = Shot("SET", 1.0, S, cam_)
        sh.setname = sn
        img = render_frame(sh, 10, fin, caption=False)
        th = fit(img, cw - 16, 820)
        sets_row.alpha_composite(th.convert("RGBA"), (i * cw + (cw - th.width) // 2, 0))
        d.text((i * cw + cw // 2, 860), label, font=font(FS, 28), fill=INKC, anchor="mm")
    rows.append(("SETS — built in depth layers (sky / far / mid / near / front) for parallax", sets_row))

    # ---------------- props ------------------------------------------------------------
    props = [(PR.sale_tag, "sale tag"), (lambda s: PR.calling_card(s, 0), "calling card"), (PR.newspaper, "newspaper"),
             (PR.letterhead, "forged letterhead"), (PR.rubber_stamp, "stamp"), (PR.folder, "folder"),
             (PR.easel, "easel"), (lambda s: PR.cigar(s, "whole"), "cigar"), (PR.pocket_watch, "watch"),
             (lambda s: PR.rat(s, "peek"), "rat"), (PR.pockets, "empty pockets"), (PR.note_stack, "francs"),
             (PR.envelope, "bribe"), (lambda s: PR.suitcase(s, "open"), "suitcase"), (PR.telephone, "telephone"),
             (PR.certificate, "certificate"), (PR.top_hat, "top hat")]
    pr = Image.new("RGBA", (W, 2 * 300 + 40), BG + (255,))
    d = ImageDraw.Draw(pr)
    per = 9
    cw = W // per
    for i, (fn, label) in enumerate(props):
        r, c = divmod(i, per)
        im = fit(drawing(fn, scale=0.6), cw - 20, 230)
        pr.alpha_composite(im, (c * cw + (cw - im.width) // 2, r * 320 + 240 - im.height))
        d.text((c * cw + cw // 2, r * 320 + 268), label, font=font(FS, 24), fill=INKC, anchor="mm")
    rows.append(("PROPS — every noun in the script gets a drawing", pr))

    # ---------------- assemble ------------------------------------------------------------
    head_h = 330
    H = head_h + sum(im.height + 90 for _, im in rows) + 40
    sheet = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(sheet)
    d.text((60, 50), "HE SOLD THE EIFFEL TOWER FOR SCRAP — design sheet", font=font(FB, 64), fill=INKC)
    d.text((60, 130), "Locked palette (5 hues, each with its lit/shade tones; skin has exactly three) + ink",
           font=font(FS, 30), fill=INKC)
    x = 60
    for sw in C.SWATCHES:
        name, cols = sw[0], sw[1:]
        for k, col in enumerate(cols):
            d.rectangle([x + k * 84, 190, x + k * 84 + 76, 266], fill=hexrgb(col), outline=INKC, width=3)
            d.text((x + k * 84 + 38, 284), col, font=font(FS, 17), fill=INKC, anchor="mm")
        d.text((x, 304), name, font=font(FB, 22), fill=INKC)
        x += len(cols) * 84 + 40
    for k, (nm, col) in enumerate((("ink", "#170b08"), ("fine ink", "#4d140a"))):
        d.rectangle([x + k * 84, 190, x + k * 84 + 76, 266], fill=hexrgb(col), outline=INKC, width=3)
        d.text((x + k * 84 + 38, 284), col, font=font(FS, 17), fill=INKC, anchor="mm")
        d.text((x + k * 84, 304), nm, font=font(FB, 20), fill=INKC)
    y = head_h
    for title, im in rows:
        d.text((60, y + 20), title, font=font(FB, 34), fill=INKC)
        d.line([(60, y + 70), (W - 60, y + 70)], fill=INKC, width=3)
        sheet.paste(im.convert("RGB"), (0, y + 86))
        y += im.height + 90
    sheet.save(out)
    print(out, sheet.size)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "lustig", "out", "design_sheet.png"))
