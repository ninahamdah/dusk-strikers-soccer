#!/usr/bin/env python3
"""Verify the painted state variants against the team checklists (V16, K1,
K2, K6, ball rule v2) by sampling the rendered pixels at every position
the painter was told to draw: each listed player must show its kit shirt
colour, each keeper must show yellow + white gloves, the ball must show
white. Exits 1 on any failure. Run: python3 tools/verify-states.py"""
import importlib.util
import sys

import numpy as np
from PIL import Image

spec = importlib.util.spec_from_file_location(
    "paint_states", "tools/paint-states.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

VARIANTS, DUSK, BLUE, KEEPER, L = (
    mod.VARIANTS, mod.DUSK, mod.BLUE, mod.KEEPER, mod.L)


def near(im, x, y, rgb, tol=75, r=26):
    xi, yi = int(x), int(y)
    patch = im[max(0, yi - r):yi + r, max(0, xi - r):xi + r].astype(int)
    d = np.abs(patch - np.array(rgb)).sum(axis=2)
    return int((d < tol).sum())


def main():
    failures = 0
    for name, spec_v in VARIANTS.items():
        im = np.asarray(Image.open(f"game/assets/state-{name}.jpg").convert("RGB"))
        counts = {"DUSK": 0, "BLUE": 0, "KEEPER": 0}
        print(f"--- {name} ---")
        for (x, y, ang, kit, pose, keeper) in spec_v["players"]():
            px, py = L(x, y)
            kname = "KEEPER" if kit is KEEPER else ("DUSK" if kit is DUSK else "BLUE")
            counts[kname] += 1
            n = near(im, px, py, kit["shirt"])
            ok = n > 120
            if keeper:
                g = near(im, px, py, (255, 255, 255), tol=60, r=34)
                ok = ok and g > 40
                print(f"  {'OK ' if ok else 'FAIL'} {kname:6s} {pose:9s} ({x},{y})"
                      f" shirt-px={n} white-px={g}")
            else:
                print(f"  {'OK ' if ok else 'FAIL'} {kname:6s} {pose:9s} ({x},{y}) shirt-px={n}")
            failures += 0 if ok else 1
        total = sum(counts.values())
        v16 = counts["DUSK"] == 5 and counts["BLUE"] == 5 and counts["KEEPER"] == 0
        # KEEPER entries are the two goalkeepers (one per team): 5 per team
        # means 4 outfield + 1 keeper each side.
        v16 = counts["DUSK"] == 4 and counts["BLUE"] == 4 and counts["KEEPER"] == 2
        print(f"  counts DUSK={counts['DUSK']} BLUE={counts['BLUE']} KEEPER={counts['KEEPER']}"
              f" total={total} V16={'PASS' if v16 and total == 10 else 'FAIL'}")
        failures += 0 if (v16 and total == 10) else 1
        bx, by = L(*spec_v["ball"])
        nb = near(im, bx, by, (250, 250, 244), tol=60, r=20)
        ok = nb > 150
        print(f"  ball {spec_v['ball']}: white-px={nb} {'OK' if ok else 'FAIL'}")
        failures += 0 if ok else 1
    print("FAILURES:", failures)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
