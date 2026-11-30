"""Rig specs for the leads (hierarchy, pivots, draw order)."""
from kit.rig import Rig
from . import cast as CS


def _arm(prefix, uarm, farm, hand, shoulder, L_upper, L_fore, side, default_pose="relaxed"):
    return {
        f"uarm_{side}": dict(fn=lambda svg, v: uarm(svg, "near" if side == "n" else "far"), parent="body",
                             at=shoulder, default="x"),
        f"farm_{side}": dict(fn=lambda svg, v: farm(svg, "near" if side == "n" else "far"), parent=f"uarm_{side}",
                             at=(0, L_upper), default="x"),
        f"hand_{side}": dict(fn=lambda svg, v: hand(svg, v, "near" if side == "n" else "far"), parent=f"farm_{side}",
                             at=(0, L_fore), default="open"),
    }


def lustig_spec():
    parts = {
        "body": dict(fn=lambda svg, v: CS.lustig_body(svg, v), default="stand"),
        "head": dict(fn=lambda svg, v: CS.lustig_head(svg, v), parent="body", at=(0, -572), default="neutral"),
        "collar": dict(fn=lambda svg, v: CS.lustig_collar(svg), parent="body", at=(0, -566), default="x"),
    }
    parts.update(_arm("L", CS.lustig_uarm, CS.lustig_farm, CS.lustig_hand, (-112, -515), 250, 232, "n"))
    parts.update(_arm("L", CS.lustig_uarm, CS.lustig_farm, CS.lustig_hand, (112, -515), 250, 232, "f"))
    order = ["uarm_f", "farm_f", "hand_f", "body", "head", "collar", "uarm_n", "farm_n", "hand_n"]
    return dict(parts=parts, order=order)


def poisson_spec():
    parts = {
        "body": dict(fn=lambda svg, v: CS.poisson_body(svg, v), default="stand"),
        "collar": dict(fn=lambda svg, v: CS.poisson_collar(svg), parent="body", at=(0, -566), default="x"),
        "head": dict(fn=lambda svg, v: CS.poisson_head(svg, v), parent="body", at=(10, -540), default="neutral"),
    }
    parts.update(_arm("P", CS.poisson_uarm, CS.poisson_farm, CS.poisson_hand, (262, -470), 210, 196, "n"))
    parts.update(_arm("P", CS.poisson_uarm, CS.poisson_farm, CS.poisson_hand, (-262, -470), 210, 196, "f"))
    order = ["uarm_f", "farm_f", "hand_f", "body", "collar", "head", "uarm_n", "farm_n", "hand_n"]
    return dict(parts=parts, order=order)


def madame_spec():
    parts = {
        "body": dict(fn=lambda svg, v: CS.madame_body(svg, v), default="stand"),
        "head": dict(fn=lambda svg, v: (CS.madame_head(svg, v.replace("+lorg", ""), lorgnette="+lorg" in v)),
                     parent="body", at=(0, -318), default="neutral"),
        "stole": dict(fn=lambda svg, v: CS.madame_stole(svg), parent="body", at=(0, -330), default="x"),
    }
    parts.update(_arm("M", CS.madame_uarm, CS.madame_farm, CS.madame_hand, (128, -290), 158, 140, "n"))
    parts.update(_arm("M", CS.madame_uarm, CS.madame_farm, CS.madame_hand, (-128, -290), 158, 140, "f"))
    order = ["uarm_f", "farm_f", "hand_f", "body", "head", "stole", "uarm_n", "farm_n", "hand_n"]
    return dict(parts=parts, order=order)


_RIGS = {}


def rig(name, lw=1.0):
    k = (name, lw)
    if k not in _RIGS:
        spec = {"lustig": lustig_spec, "poisson": poisson_spec, "madame": madame_spec}[name]()
        _RIGS[k] = Rig(name, spec, lw)
    return _RIGS[k]
