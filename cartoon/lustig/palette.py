"""Locked palette for 'The Man Who Sold the Eiffel Tower'.

Five hues: cobalt (blue), salmon (the one skin tone for the whole cast),
lilac (pale), gold and red (accents).  Each hue has a lit and a shade tone;
skin has exactly three (base, shade where something throws shade, light where
fat or bone catches it).  Ink colours live in kit.ink.
"""
COBALT = "#2f4c9e"
COBALT_SH = "#1f2f6b"
COBALT_DK = "#161d45"      # midnight cloth / deep night
COBALT_LT = "#4f6cc0"      # lit cobalt

SKIN = "#ef8a6c"           # salmon
SKIN_SH = "#c95b4f"
SKIN_LT = "#ffb69c"

LILAC = "#ddd1e8"          # pale: shirts, paper, moon, eye whites
LILAC_SH = "#aa9cc8"
LILAC_LT = "#f4eef8"

GOLD = "#e8ae3e"
GOLD_SH = "#b07928"
GOLD_LT = "#ffdb7e"

RED = "#b5332e"
RED_SH = "#7e2023"
RED_LT = "#d9594a"

NOIR = "#211519"           # black cloth (hat, lapels) — warm near-ink
NOIR_LT = "#3a3150"        # sheen on black cloth (cobalt cast)

# night exterior: lit = pink/salmon, shadow = cobalt
NIGHT_SKY = "#2a3f88"
NIGHT_LIT = "#f39a8a"
NIGHT_LIT2 = "#e07a78"
NIGHT_SH = "#22336f"
NIGHT_SH2 = "#1a2656"
MOON = "#f1e9f4"

# day exterior: pale blue sky, warm sun, blue-violet shadow
DAY_SKY = "#aebde8"
DAY_LIT = "#f6c79a"
DAY_LIT2 = "#efb07f"
DAY_SH = "#7d7cc0"
DAY_SH2 = "#6a67ad"

SWATCHES = [
    ("Cobalt", COBALT, COBALT_SH),
    ("Salmon skin", SKIN, SKIN_SH, SKIN_LT),
    ("Lilac", LILAC, LILAC_SH),
    ("Gold", GOLD, GOLD_SH),
    ("Red", RED, RED_SH),
]
