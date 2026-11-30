"""Writes out/shotlist.md from the shot definitions + per-shot acting notes."""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from lustig.film import build  # noqa: E402

# id: (on screen, expression, body action, camera)
NOTES = {
    1: ("Lustig + Poisson on a moonlit rooftop, tower behind", "Lustig smug→talk→wink; Poisson neutral→greedy→joy",
        "Lustig flings his arm up at the tower like a salesman; Poisson's hands rise", "slow push-in, drift up"),
    2: ("Rusty girder; 'À VENDRE — FERRAILLE' tag", "—", "tag swings in on its string, slaps to a stop on 'scrap'",
        "tilt up the girder, punch-in on the tag"),
    3: ("Paris skyline, moon, tower, chimney smoke, birds", "—", "flag flutters, smoke rises, birds cross the moon",
        "crane down from the moon to the rooftops"),
    4: ("Lustig close-up", "neutral→smug (gold tooth glint)→wink", "two fingers to the hat brim", "push-in"),
    5: ("His hand + four calling cards", "—", "cards fan out one by one (Comte, Baron, Directeur, Capitaine)",
        "push-in with a slight roll"),
    6: ("Lustig behind a newspaper", "neutral→smug", "paper snaps up, eyes peek over the top", "push-in"),
    7: ("Newspaper front page", "—", "rust flakes; five gold coins drop onto 'une fortune'",
        "pan down headline→engraving→sub-head, punch-in on the coins"),
    8: ("Lustig close-up (reaction)", "neutral→smug→wink, gold glint", "paper drops away", "punch-in"),
    9: ("Forged letterhead on the table", "—", "hand slams the rubber stamp: OFFICIEL", "zoom-whip in, punch on impact"),
    10: ("Salon wide: five dealers + Poisson at the table; Lustig enters", "Lustig smug/talk; Poisson greedy",
         "Lustig sweeps in, arms wide; dealers bob", "track right along the table"),
    11: ("Brass plaque 'HÔTEL DE CRILLON' on stone", "—", "glint runs across the brass, smoke drifts", "push-in"),
    12: ("Lustig CU + Poisson's dome in the foreground", "whisper↔smug", "hand cupped to his mouth, folder raised",
         "slow push"),
    13: ("Salon wide: Lustig at the easel, dealers, Poisson", "Lustig talk→anger→smug; dealers shock",
         "Lustig jabs the tower drawing; the dealers jump", "punch-in on 'must sell'"),
    14: ("Poisson close-up", "greedy→smug→chomp", "licks lips, then bites his cigar in half; the end falls",
         "punch-in on 'bites'"),
    15: ("Poisson medium", "neutral→smug", "puffs his chest, chuckles, thumbs at the waistcoat", "push + slight roll"),
    16: ("Poisson's ringed fist + gold pocket watch", "—", "watch swings and flashes", "push-in"),
    17: ("Poisson + Lustig two-shot", "Poisson greedy/talk; Lustig smug→wink",
         "Poisson's hand shoots up like a schoolboy's; Lustig watches", "push-in"),
    18: ("Madame Poisson close-up", "neutral→suspect (magnified eye through the lorgnette)",
         "raises the gold lorgnette to her eye", "push-in"),
    19: ("Rat by the table leg", "—", "rat darts out from behind the leg, sniffs, whiskers twitch", "low push-in"),
    20: ("Lustig medium + Madame watching", "Lustig sorrow; Madame suspect→glare", "hand on heart, head sinks",
         "push-in"),
    21: ("Turned-out trouser pockets", "—", "pockets flop out empty; a moth flutters free", "push-in"),
    22: ("Lustig close-up", "whisper→smug (gold glint)", "rubs finger and thumb by his chin", "punch-in on 'a bribe'"),
    23: ("Poisson + Madame two-shot", "Poisson joy (big laugh); Madame suspect→smug",
         "Poisson rocks with laughter; Madame lowers the lorgnette", "punch-in"),
    24: ("Salon wide: Poisson, Madame, Lustig", "Poisson talk; Madame smug; Lustig sorrow→smug",
         "Poisson wags a knowing finger", "drift left, slight push"),
    25: ("Poisson close-up", "smug→talk→smug", "raises one knowing finger beside his face", "push-in"),
    26: ("Table two-shot", "Poisson smug/talk; Lustig neutral→smug", "Poisson shoves a fat stack of francs across",
         "track left with the money"),
    27: ("Under the table: two hands + envelope", "—", "fat hand passes the bribe to the thin hand; ring flashes",
         "zoom-whip in, small push"),
    28: ("Train compartment wide: Lustig seated, suitcase", "smug→joy (chuckle)→wink",
         "lounges by the window; poles and smoke whip past", "push-in with rail rattle"),
    29: ("Suitcase + Lustig above", "smug→joy, gold glint", "case snaps open on stacks of francs",
         "punch-in on the open"),
    30: ("Poisson + candlestick telephone", "neutral→anger→grief", "reaches for the phone… pulls the hand back",
         "push-in"),
    31: ("Poisson close-up + Madame behind", "Poisson grief; Madame glare", "head sinks, hand over his eyes", "slow push"),
    32: ("Paris rooftop wide at night", "smug→joy", "Lustig strides on and greets the tower", "track right"),
    33: ("Lustig + new buyer two-shot", "Lustig talk→wink; buyer shouting", "Lustig pitches the tower again",
         "punch-in on 'again'"),
    34: ("Daytime: buyer + gendarme", "buyer shouting; gendarme alarmed", "buyer runs in pointing; whistle blows",
         "punch-in on 'police'"),
    35: ("Lustig tiptoeing; gendarme in the background", "anger→smug", "tiptoes away, hand on his hat brim",
         "track left with him"),
    36: ("Prison cell, 1947: his top hat alone on the cot", "—", "dust drifts in the light shaft; a bird's shadow",
         "zoom-whip in, slow push to the hat"),
    37: ("Death certificate on the cell table + hat", "—", "—", "tilt down the page"),
    38: ("Certificate close-up", "—", "glint on the FILED stamp", "punch-in on 'Apprentice salesman', hold, fade"),
}


def main(out):
    shots = build()
    lines = ["# Shot list — He Sold the Eiffel Tower for Scrap", "",
             f"{len(shots)} shots, {shots[-1].t0 + shots[-1].dur:.1f} s at 30 fps, 1080×1920, timed to the voiceover's "
             "word timestamps. "
             "Every boundary is a whip (blur-whip inside a location, zoom-whip between locations), 4–6 frames, "
             "built into the shot files.", "",
             "| # | time | framing | captions | on screen | expression | action | camera |",
             "|---|---|---|---|---|---|---|---|"]
    for sh in shots:
        n = int(sh.id[1:])
        on, ex, ac, ca = NOTES[n]
        caps = " / ".join(c[2] for c in sh.captions)
        lines.append(f"| {sh.id} | {sh.t0:5.2f}–{sh.t0 + sh.dur:5.2f} | {sh.kind} | {caps} | {on} | {ex} | {ac} | {ca} |")
    with open(out, "w") as f:
        f.write("\n".join(lines) + "\n")
    print(out)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "lustig", "out", "shotlist.md"))
