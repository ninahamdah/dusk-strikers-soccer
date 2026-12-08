#!/usr/bin/env python3
"""Paint the four DUSK STRIKERS state variants as painted illustrations.

Replaces the photographic state art (CEO order seq 8142 + gate v1.7 C4:
PAINTED ONLY) with a deterministic painted aerial night match, drawn from
the same geometry the game is calibrated to (config.js: PITCH, GOAL, the
1280x640 logical field, x1.75 to the 2240x1120 artwork).

Why procedural paint, not a photo model: the team checklists that bind
this lane need EXACT pixels, and a photo model cannot be trusted with
them (SCORCHING kickoff: ~16 red + ~16 blue for an 11v11 claim). This
painter guarantees, per frame:
  V16  exactly 5 players per team in the kickoff frame, never more than
       5 per team visible in any action frame;
  K1   both goalkeepers wear ONE third colour (bright yellow), different
       from DUSK orange and DAWN blue, in all four frames;
  K2   white gloves on both keepers, big enough to read at jury size;
  K3   the same keeper kit in every frame (one painter, one palette);
  K4   no referee in any frame;
  K6   a keeper stands in BOTH goals in every frame (the far keeper is
       never left out of the picture);
  ball rule v2  the ball sits at the dribbling player's front foot, at
       proportional scale, in flight with a trail on the cover, and
       inside the net in the goal frame.

Style: one art direction + one light mood in all four frames — a painted
aerial night match under warm floodlights: striped mown grass with brush
texture, hand-drawn wobbly white markings, soft shadows, grain and a
warm light pool on the action. Run:
    python3 tools/paint-states.py
writes game/assets/state-{kickoff,attack,shot,goal}.jpg (2240x1120).
"""
import math
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, H = 2240, 1120
S = 1.75  # logical 1280x640 -> artwork px

# --- geometry, copied from game/src/config.js (logical px) ---
PITCH = dict(left=112, right=1167, top=43, bottom=602)
GOAL = dict(top=279, bottom=366)  # goal mouth, logical y
CENTRE = ((PITCH["left"] + PITCH["right"]) / 2, (PITCH["top"] + PITCH["bottom"]) / 2)
# Real-pitch proportions on the 1055x559 logical pitch (105 m x 68 m).
BOX_DEPTH = 16.5 / 105 * (PITCH["right"] - PITCH["left"])       # 165.8
BOX_HALF = 40.32 / 68 * (PITCH["bottom"] - PITCH["top"]) / 2    # 165.7
SIX_DEPTH = 5.5 / 105 * (PITCH["right"] - PITCH["left"])        # 55.3
SIX_HALF = 18.32 / 68 * (PITCH["bottom"] - PITCH["top"]) / 2    # 75.3
ARC_R = 9.15 / 105 * (PITCH["right"] - PITCH["left"])           # 92.0
CIRCLE_R = ARC_R
PEN_SPOT_D = 11 / 105 * (PITCH["right"] - PITCH["left"])        # 110.5


def L(x, y):
    """Logical (1280x640) -> artwork px."""
    return (x * S, y * S)


def LX(x):
    return x * S


def LY(y):
    return y * S


# --- palette: one night mood for all four frames ---
SURROUND = (8, 14, 10)
GREEN_A = (40, 134, 52)   # mown stripe, light
GREEN_B = (28, 106, 40)    # mown stripe, dark
GREEN_DEEP = (16, 66, 26)
LINE = (244, 246, 238)
DUSK = dict(shirt=(255, 154, 31), shorts=(46, 28, 8), socks=(255, 154, 31))
DAWN = dict(shirt=(47, 127, 224), shorts=(23, 74, 148), socks=(47, 127, 224))
KEEPER = dict(shirt=(255, 214, 0), shorts=(30, 30, 30), socks=(255, 214, 0))
SKIN = (198, 142, 102)
HAIR = (28, 18, 10)
BALL_WHITE = (250, 250, 244)

rng = random.Random(20261208)


def jitter_line(draw, points, width, fill, j=1.6, step=26):
    """A hand-drawn line: short segments with a small wobble, like a brush."""
    for (x1, y1), (x2, y2) in zip(points, points[1:]):
        dist = math.hypot(x2 - x1, y2 - y1)
        n = max(1, int(dist / step))
        prev = (x1 + rng.uniform(-j, j), y1 + rng.uniform(-j, j))
        for i in range(1, n + 1):
            t = i / n
            px = x1 + (x2 - x1) * t + rng.uniform(-j, j)
            py = y1 + (y2 - y1) * t + rng.uniform(-j, j)
            draw.line([prev, (px, py)], fill=fill, width=width)
            prev = (px, py)


def jitter_arc(draw, box, start, end, width, fill, j=1.6):
    """A hand-drawn arc, sampled into short wobbly segments."""
    cx = (box[0] + box[2]) / 2
    cy = (box[1] + box[3]) / 2
    rx = (box[2] - box[0]) / 2
    ry = (box[3] - box[1]) / 2
    span = end - start
    n = max(8, int(abs(span) / 6))
    prev = None
    for i in range(n + 1):
        a = math.radians(start + span * i / n)
        px = cx + rx * math.cos(a) + rng.uniform(-j, j)
        py = cy + ry * math.sin(a) + rng.uniform(-j, j)
        if prev is not None:
            draw.line([prev, (px, py)], fill=fill, width=width)
        prev = (px, py)


def base_pitch(focus):
    """Grass, stripes, brush texture, floodlight pools, dark surround."""
    img = Image.new("RGB", (W, H), SURROUND)
    d = ImageDraw.Draw(img, "RGBA")
    # Dark surroundings: faint tree-mass blobs at the edges.
    for _ in range(260):
        x = rng.uniform(0, W)
        y = rng.choice([rng.uniform(0, 70), rng.uniform(H - 70, H),
                        rng.uniform(0, H) if rng.random() < 0.5 else rng.uniform(0, H)])
        if 150 < x < W - 150 and 70 < y < H - 70:
            continue
        r = rng.uniform(18, 70)
        g = rng.randint(10, 26)
        d.ellipse([x - r, y - r * 0.6, x + r, y + r * 0.6], fill=(g, g + 12, g))
    # Mown stripes across the pitch.
    pl, pr, pt, pb = LX(PITCH["left"]), LX(PITCH["right"]), LY(PITCH["top"]), LY(PITCH["bottom"])
    stripes = 10
    sw = (pr - pl) / stripes
    for i in range(stripes):
        col = GREEN_A if i % 2 == 0 else GREEN_B
        d.rectangle([pl + i * sw, pt, pl + (i + 1) * sw, pb], fill=col)
    # Brush strokes in the grass: thousands of short vertical strokes.
    for _ in range(9000):
        x = rng.uniform(pl, pr)
        y = rng.uniform(pt, pb)
        ln = rng.uniform(4, 16)
        light = rng.randint(-14, 18)
        base = GREEN_A if int((x - pl) / sw) % 2 == 0 else GREEN_B
        col = tuple(max(0, min(255, c + light)) for c in base) + (rng.randint(18, 60),)
        d.line([(x, y), (x + rng.uniform(-1.5, 1.5), y + ln)], fill=col, width=2)
    # A few horizontal mowing bands for depth, very faint.
    for _ in range(10):
        y = rng.uniform(pt, pb)
        d.line([(pl, y), (pr, y + rng.uniform(-2, 2))],
               fill=(255, 255, 255, rng.randint(2, 5)), width=rng.randint(3, 6))
    # Floodlight pools: warm light, strongest on the focus (the action).
    glow = Image.new("L", (W, H), 0)
    gd = ImageDraw.Draw(glow)
    for (gx, gy, gr, alpha) in [
        (focus[0], focus[1], 720, 230),   # the action, warm and bright
        (W * 0.5, H * 0.12, 900, 90),     # top floodlights
        (W * 0.5, H * 0.92, 900, 70),
        (W * 0.08, H * 0.5, 620, 55),
        (W * 0.92, H * 0.5, 620, 55),
    ]:
        gd.ellipse([gx - gr, gy - gr * 0.62, gx + gr, gy + gr * 0.62], fill=alpha)
    glow = glow.filter(ImageFilter.GaussianBlur(120))
    warm = Image.new("RGB", (W, H), (255, 214, 140))
    img = Image.composite(warm, img, glow.point(lambda v: v // 3))
    # Cool the shadows back toward night green.
    cool = Image.new("L", (W, H), 0)
    cd = ImageDraw.Draw(cool)
    cd.ellipse([W * 0.5 - 900, -260, W * 0.5 + 900, 420], fill=60)
    cool = cool.filter(ImageFilter.GaussianBlur(160))
    img = Image.composite(Image.new("RGB", (W, H), (16, 40, 66)), img,
                          cool.point(lambda v: v // 4))
    return img


def draw_markings(img):
    d = ImageDraw.Draw(img, "RGBA")
    pl, pr, pt, pb = LX(PITCH["left"]), LX(PITCH["right"]), LY(PITCH["top"]), LY(PITCH["bottom"])
    cx, cy = L(*CENTRE)
    w = 5
    # Touchlines + halfway line.
    jitter_line(d, [(pl, pt), (pr, pt)], w, LINE)
    jitter_line(d, [(pl, pb), (pr, pb)], w, LINE)
    jitter_line(d, [(pl, pt), (pl, pb)], w, LINE)
    jitter_line(d, [(pr, pt), (pr, pb)], w, LINE)
    jitter_line(d, [(cx, pt), (cx, pb)], w, LINE)
    # Centre circle + spot.
    jitter_arc(d, [cx - LX(CIRCLE_R), cy - LY(CIRCLE_R), cx + LX(CIRCLE_R), cy + LY(CIRCLE_R)],
               0, 360, w, LINE)
    d.ellipse([cx - 6, cy - 6, cx + 6, cy + 6], fill=LINE)
    # Corner arcs.
    r = 18
    jitter_arc(d, [pl - r, pt - r, pl + r, pt + r], 0, 90, w, LINE)
    jitter_arc(d, [pr - r, pt - r, pr + r, pt + r], 90, 180, w, LINE)
    jitter_arc(d, [pr - r, pb - r, pr + r, pb + r], 180, 270, w, LINE)
    jitter_arc(d, [pl - r, pb - r, pl + r, pb + r], 270, 360, w, LINE)
    for side in ("left", "right"):
        if side == "left":
            bx0, bx1 = pl, pl + LX(BOX_DEPTH)
            sx0, sx1 = pl, pl + LX(SIX_DEPTH)
            px = pl + LX(PEN_SPOT_D)
            arc_cx, arc_dir = bx1, 0
        else:
            bx0, bx1 = pr - LX(BOX_DEPTH), pr
            sx0, sx1 = pr - LX(SIX_DEPTH), pr
            px = pr - LX(PEN_SPOT_D)
            arc_cx, arc_dir = bx0, 180
        top, bot = cy - LY(BOX_HALF), cy + LY(BOX_HALF)
        stop, sbot = cy - LY(SIX_HALF), cy + LY(SIX_HALF)
        jitter_line(d, [(bx0, top), (bx1, top)], w, LINE)
        jitter_line(d, [(bx0, bot), (bx1, bot)], w, LINE)
        # The box's inner vertical edge: bx1 on the left, bx0 on the right.
        vx = bx1 if side == "left" else bx0
        jitter_line(d, [(vx, top), (vx, bot)], w, LINE)
        jitter_line(d, [(sx0, stop), (sx1, stop)], w, LINE)
        jitter_line(d, [(sx0, sbot), (sx1, sbot)], w, LINE)
        svx = sx1 if side == "left" else sx0
        jitter_line(d, [(svx, stop), (svx, sbot)], w, LINE)
        d.ellipse([px - 5, cy - 5, px + 5, cy + 5], fill=LINE)
        # Penalty arc outside the box.
        rr = LX(ARC_R)
        if side == "left":
            jitter_arc(d, [arc_cx - rr, cy - rr, arc_cx + rr, cy + rr], -52, 52, w, LINE)
        else:
            jitter_arc(d, [arc_cx - rr, cy - rr, arc_cx + rr, cy + rr], 128, 232, w, LINE)


def draw_goal(img, side):
    """Goal frame + net, outside the touchline, mouth on the goal line."""
    d = ImageDraw.Draw(img, "RGBA")
    _, _, pt, pb = LX(PITCH["left"]), LX(PITCH["right"]), LY(PITCH["top"]), LY(PITCH["bottom"])
    gt, gb = LY(GOAL["top"]), LY(GOAL["bottom"])
    depth = 64
    if side == "left":
        x0, x1 = LX(PITCH["left"]) - depth - 26, LX(PITCH["left"])
    else:
        x0, x1 = LX(PITCH["right"]), LX(PITCH["right"]) + depth + 26
    # Net: fine mesh, slightly sagging look via two tones.
    for x in range(int(x0), int(x1), 9):
        d.line([(x, gt), (x, gb)], fill=(235, 238, 230, 150), width=1)
    for y in range(int(gt), int(gb), 9):
        d.line([(x0, y), (x1, y)], fill=(235, 238, 230, 130), width=1)
    d.rectangle([x0, gt, x1, gb], outline=(250, 250, 246, 60), width=2)
    # Posts + crossbar, thick and white with a soft shadow.
    d.line([(x1, gt), (x1, gb)], fill=(20, 30, 20, 110), width=9)
    d.line([(x0, gt), (x1, gt)], fill=(20, 30, 20, 110), width=9)
    d.line([(x0, gb), (x1, gb)], fill=(20, 30, 20, 110), width=9)
    d.line([(x1 - 2, gt), (x1 - 2, gb)], fill=(252, 252, 248), width=7)
    d.line([(x0, gt - 2), (x1, gt - 2)], fill=(252, 252, 248), width=7)
    d.line([(x0, gb + 2), (x1, gb + 2)], fill=(252, 252, 248), width=7)
    # Back of the net fades into the dark.
    d.rectangle([x0, gt, x0 + 14, gb], fill=(10, 16, 12, 90))


def _rot(dx, dy, a):
    ca, sa = math.cos(a), math.sin(a)
    return (dx * ca - dy * sa, dx * sa + dy * ca)


def draw_player(img, x, y, angle_deg, kit, pose="stand", keeper=False, scale=1.0):
    """One top-down painted player. (x, y) in artwork px; angle 0 = facing right."""
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    a = math.radians(angle_deg)
    hgt = 66 * scale
    # Soft shadow, offset toward the floodlight falloff.
    d.ellipse([x - 26 * scale + 7, y - 8 * scale + 9, x + 26 * scale + 7, y + 10 * scale + 9],
              fill=(0, 0, 0, 110))

    def pt(dx, dy):
        # Scale the whole figure, not just its stroke widths: at scale 1.30
        # a player is ~86 artwork px long against the ball's 22-24 px
        # diameter, so the ball reads much smaller than a player (ball
        # rule v2; Yua measured the old pairing at roughly 1:1).
        rx, ry = _rot(dx * scale, dy * scale, a)
        return (x + rx, y + ry)

    if pose == "dive":
        # Horizontal: head first, body stretched, arms reaching forward.
        # Shorts cover only the rear half; the shirt covers the front.
        d.line([pt(-32, 0), pt(-6, 0)], fill=kit["shorts"], width=int(20 * scale))
        d.line([pt(-8, -9), pt(28, -9)], fill=kit["shirt"], width=int(26 * scale))
        d.line([pt(-8, 9), pt(28, 9)], fill=kit["shirt"], width=int(26 * scale))
        d.line([pt(-30, -12), pt(-44, -16)], fill=kit["shorts"], width=int(8 * scale))
        d.line([pt(-30, 12), pt(-44, 16)], fill=kit["shorts"], width=int(8 * scale))
        # Arms stretched forward, gloves big and white.
        d.line([pt(24, -10), pt(46, -16)], fill=kit["shirt"], width=int(9 * scale))
        d.line([pt(24, 10), pt(46, 16)], fill=kit["shirt"], width=int(9 * scale))
        for gx, gy in [(48, -17), (48, 17)]:
            px, py = pt(gx, gy)
            d.ellipse([px - 9 * scale, py - 9 * scale, px + 9 * scale, py + 9 * scale], fill=(255, 255, 255))
            d.ellipse([px - 9 * scale, py - 9 * scale, px + 9 * scale, py + 9 * scale], outline=(200, 200, 190), width=2)
        hx, hy = pt(32, 0)
        d.ellipse([hx - 10 * scale, hy - 10 * scale, hx + 10 * scale, hy + 10 * scale], fill=SKIN)
        d.ellipse([hx - 10, hy - 10, hx + 4, hy + 2], fill=HAIR)
        # Shirt highlight along the body.
        d.line([pt(-2, -4), pt(22, -4)], fill=(255, 255, 255, 70), width=int(7 * scale))
    else:
        # Legs (socks), from hips down-back.
        d.line([pt(-12, -7), pt(-26, -12)], fill=kit["socks"], width=int(8 * scale))
        d.line([pt(-12, 7), pt(-26, 12)], fill=kit["socks"], width=int(8 * scale))
        # Shorts + torso.
        d.line([pt(-14, 0), pt(2, 0)], fill=kit["shorts"], width=int(24 * scale))
        d.line([pt(0, 0), pt(20, 0)], fill=kit["shirt"], width=int(28 * scale))
        # Shirt highlight (painted light from above).
        d.line([pt(2, -6), pt(18, -6)], fill=(255, 255, 255, 60), width=int(6 * scale))
        # Arms by pose.
        if pose == "celebrate":
            d.line([pt(10, -10), pt(26, -26)], fill=kit["shirt"], width=int(8 * scale))
            d.line([pt(10, 10), pt(26, 26)], fill=kit["shirt"], width=int(8 * scale))
            for gx, gy in [(27, -27), (27, 27)]:
                px, py = pt(gx, gy)
                d.ellipse([px - 5 * scale, py - 5 * scale, px + 5 * scale, py + 5 * scale], fill=SKIN)
        elif pose == "run":
            d.line([pt(8, -11), pt(24, -8)], fill=kit["shirt"], width=int(8 * scale))
            d.line([pt(8, 11), pt(22, 18)], fill=kit["shirt"], width=int(8 * scale))
            for gx, gy in [(25, -8), (23, 19)]:
                px, py = pt(gx, gy)
                d.ellipse([px - 5 * scale, py - 5 * scale, px + 5 * scale, py + 5 * scale], fill=SKIN)
        elif pose == "shoot":
            d.line([pt(8, -11), pt(26, -14)], fill=kit["shirt"], width=int(8 * scale))
            d.line([pt(8, 11), pt(24, 20)], fill=kit["shirt"], width=int(8 * scale))
            for gx, gy in [(27, -14), (25, 21)]:
                px, py = pt(gx, gy)
                d.ellipse([px - 5 * scale, py - 5 * scale, px + 5 * scale, py + 5 * scale], fill=SKIN)
        else:  # stand: arms slightly out, keeper shows gloves
            d.line([pt(8, -12), pt(20, -20)], fill=kit["shirt"], width=int(8 * scale))
            d.line([pt(8, 12), pt(20, 20)], fill=kit["shirt"], width=int(8 * scale))
            if keeper:
                for gx, gy in [(21, -21), (21, 21)]:
                    px, py = pt(gx, gy)
                    d.ellipse([px - 8 * scale, py - 8 * scale, px + 8 * scale, py + 8 * scale], fill=(255, 255, 255))
                    d.ellipse([px - 8 * scale, py - 8 * scale, px + 8 * scale, py + 8 * scale], outline=(200, 200, 190), width=2)
            else:
                for gx, gy in [(21, -21), (21, 21)]:
                    px, py = pt(gx, gy)
                    d.ellipse([px - 5 * scale, py - 5 * scale, px + 5 * scale, py + 5 * scale], fill=SKIN)
        # Head at the front; the hair is a cap overlapping the head, not a
        # second blob beside it.
        hx, hy = pt(28, 0)
        d.ellipse([hx - 10 * scale, hy - 10 * scale, hx + 10 * scale, hy + 10 * scale], fill=SKIN)
        bx, by = pt(25, 0)
        d.ellipse([bx - 8, by - 8, bx + 5, by + 2], fill=HAIR)
    layer = layer.filter(ImageFilter.GaussianBlur(0.7))
    img.alpha_composite(layer)


def draw_ball(img, x, y, r=15, trail=None):
    """White ball, proportional scale, soft shadow; trail = list of fading puffs."""
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    if trail:
        for i, (tx, ty, tr) in enumerate(trail):
            alpha = int(175 * (1 - i / len(trail)))
            d.ellipse([tx - tr, ty - tr, tx + tr, ty + tr], fill=(255, 255, 255, alpha))
    d.ellipse([x - r + 4, y - r + 7, x + r + 4, y + r + 7], fill=(0, 0, 0, 110))
    d.ellipse([x - r, y - r, x + r, y + r], fill=BALL_WHITE)
    d.ellipse([x - r, y - r, x + r, y + r], outline=(180, 180, 170), width=2)
    d.ellipse([x - 4, y - 5, x + 4, y + 3], fill=(40, 40, 40))
    d.ellipse([x + 6, y + 5, x + 10, y + 9], fill=(40, 40, 40))
    layer = layer.filter(ImageFilter.GaussianBlur(0.5))
    img.alpha_composite(layer)


def finish(img):
    """Grain + vignette + a last softening pass: the painted finish."""
    arr = np.asarray(img).astype(np.int16)
    noise = np.random.default_rng(7).normal(0, 5.5, arr.shape[:2])[..., None]
    arr = np.clip(arr + noise, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr)
    vig = Image.new("L", (W, H), 0)
    vd = ImageDraw.Draw(vig)
    vd.ellipse([-W * 0.22, -H * 0.42, W * 1.22, H * 1.42], fill=255)
    vig = vig.filter(ImageFilter.GaussianBlur(180))
    black = Image.new("RGB", (W, H), (2, 6, 4))
    img = Image.composite(img, black, vig.point(lambda v: 255 - (255 - v) * 42 // 100))
    return img.filter(ImageFilter.GaussianBlur(0.4))


# --- the four variants: (logical x, logical y, angle, kit, pose, keeper) ---
def players_kickoff():
    return [
        # DUSK (orange), left half, kick off from the spot. Keepers wear
        # the one third colour (KEEPER yellow) in every frame — K1/K3.
        (144, 322, 0, KEEPER, "stand", True),
        (376, 177, 40, DUSK, "stand", False),
        (376, 468, -40, DUSK, "stand", False),
        (520, 275, 20, DUSK, "stand", False),
        (620, 322, 0, DUSK, "stand", False),
        # DAWN, right half.
        (1135, 322, 180, KEEPER, "stand", True),
        (903, 177, 140, DAWN, "stand", False),
        (903, 468, 220, DAWN, "stand", False),
        (775, 275, 160, DAWN, "stand", False),
        (775, 370, 200, DAWN, "stand", False),
    ]


def players_attack():
    return [
        (144, 322, 0, KEEPER, "stand", True),
        (700, 180, 30, DUSK, "run", False),
        (720, 470, -25, DUSK, "run", False),
        (950, 400, 15, DUSK, "run", False),
        (1000, 300, 10, DUSK, "run", False),
        (1135, 322, 180, KEEPER, "stand", True),
        (1005, 255, 150, DAWN, "run", False),
        (985, 445, 210, DAWN, "run", False),
        (860, 330, 170, DAWN, "run", False),
        (740, 200, 140, DAWN, "run", False),
    ]


def players_shot():
    return [
        (144, 322, 0, KEEPER, "stand", True),
        (820, 180, 30, DUSK, "run", False),
        (840, 480, -30, DUSK, "run", False),
        (950, 400, 15, DUSK, "run", False),
        (1010, 300, 5, DUSK, "shoot", False),
        # DAWN keeper DIVING toward the ball, gloves first.
        (1105, 282, 70, KEEPER, "dive", True),
        (1000, 255, 150, DAWN, "run", False),
        (980, 450, 210, DAWN, "run", False),
        (870, 330, 170, DAWN, "run", False),
        (760, 190, 140, DAWN, "run", False),
    ]


def players_goal():
    return [
        (144, 322, 0, KEEPER, "stand", True),
        (760, 180, 30, DUSK, "run", False),
        (895, 250, 10, DUSK, "celebrate", False),
        (1005, 295, 0, DUSK, "celebrate", False),
        (945, 395, -10, DUSK, "celebrate", False),
        # DAWN keeper down in the goalmouth after the goal.
        (1125, 335, 195, KEEPER, "dive", True),
        (1000, 250, 150, DAWN, "stand", False),
        (990, 450, 210, DAWN, "stand", False),
        (880, 330, 170, DAWN, "stand", False),
        (760, 470, 200, DAWN, "stand", False),
    ]


VARIANTS = {
    "kickoff": dict(players=players_kickoff, focus=(1120, 560), ball=(648, 322), ball_r=11),
    "attack": dict(players=players_attack, focus=(1750, 560), ball=(1022, 306), ball_r=11),
    "shot": dict(players=players_shot, focus=(1900, 560), ball=(1120, 332), ball_r=12,
                 trail=[(1035, 307, 9), (1050, 311, 8), (1065, 315, 7), (1080, 319, 6),
                        (1092, 323, 5), (1102, 327, 5), (1110, 330, 4), (1116, 331, 4)]),
    "goal": dict(players=players_goal, focus=(1900, 560), ball=(1185, 322), ball_r=12),
}


def paint(name):
    spec = VARIANTS[name]
    img = base_pitch((spec["focus"][0] * S, spec["focus"][1] * S))
    draw_markings(img)
    draw_goal(img, "left")
    draw_goal(img, "right")
    work = img.convert("RGBA")
    # Players first, then the ball on top: the ball is the focal object and
    # must never hide under the shooter's foot (R4).
    for (x, y, ang, kit, pose, keeper) in spec["players"]():
        px, py = L(x, y)
        draw_player(work, px, py, ang, kit, pose=pose, keeper=keeper, scale=1.30)
    bx, by = L(*spec["ball"])
    trail = [(L(tx, ty)[0], L(tx, ty)[1], tr) for (tx, ty, tr) in spec.get("trail", [])]
    draw_ball(work, bx, by, r=spec["ball_r"], trail=trail or None)
    out = finish(work.convert("RGB"))
    return out


if __name__ == "__main__":
    import os
    outdir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "game", "assets")
    outdir = os.path.normpath(outdir)
    for name in ("kickoff", "attack", "shot", "goal"):
        img = paint(name)
        path = os.path.join(outdir, f"state-{name}.jpg")
        img.save(path, quality=88)
        print(name, path, img.size, os.path.getsize(path), "bytes")
