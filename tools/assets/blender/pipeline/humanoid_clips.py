"""Shared clips of the humanoid: idle, walk, a cut for swords and a thrust for spears.

A pose has, in degrees and metres:
- pelvis_move (x, y, z), pelvis_turn, spine, chest, neck, head, cloak_*: pitch, roll, yaw
- arm_l, arm_r: forward, outwards, twist outwards, elbow, wrist, roll of the forearm
- foot_l, foot_r: outwards, backwards, up, heel lift, turned outwards. From the rest pose. up is the
  height of the lowest point of the sole, however much the heel is lifted

Clips stay in place: the game moves the character. Hands hold sockets, so any item of the same
kind works with them.
"""

import math

from .humanoid import mix
from .shapes import smoothstep

GUARD = {
    "pelvis_move": (0.0, 0.0, -0.035),
    "pelvis_turn": (2, 0, -9),
    "spine": (2, 0, -2),
    "chest": (3, 0, -2),
    "neck": (-2, 0, 4),
    "head": (-3, 0, 8),
    "arm_l": (-8, 8, 6, 74, 0, 0),
    # The blade stands up, so that it is not foreshortened from the camera of the board, and the
    # lower end of a spear stays beside the leg.
    "arm_r": (3.6, -6, 24.7, 74.5, 1, -27),
    "cloak_upper": (4, 0, 4),
    "cloak_lower": (-2, 0, 0),
    "foot_l": (0.045, -0.13, 0.0, 0, 6),
    "foot_r": (0.055, 0.13, 0.0, 0, 30),
}


def _with(pose, **changes):
    return {**pose, **changes}


def _add(pose, **changes):
    result = dict(pose)
    for key, change in changes.items():
        result[key] = tuple(a + b for a, b in zip(pose[key], change))
    return result


def idle(t):
    """Breathing with weight on both feet."""
    wave = math.sin(math.tau * t)
    late = math.sin(math.tau * (t - 0.12))
    return _add(
        GUARD,
        pelvis_move=(0.004 * late, 0, -0.006 + 0.006 * wave),
        spine=(0.8 * wave, 0, 0),
        chest=(-1.8 * wave, 0, 0.8 * late),
        head=(1.2 * late, 0, -1.5 * wave),
        arm_l=(1.5 * late, 1.2 * wave, 0, -2 * late, 0, 0),
        arm_r=(1.2 * late, 1.5 * wave, 0, 2.5 * late, 1.5 * late, 0),
        cloak_upper=(0.8 * wave, 0, 1.0 * late),
        cloak_lower=(2.2 * late, 0, 1.5 * wave),
    )


STRIDE = 0.23  # Half of what a foot travels on the ground.
STANCE = 0.58  # Share of the cycle that a foot stands.


def _step(t):
    """backwards, up, heel lift, at that moment of the foot's own cycle."""
    t %= 1.0
    if t < STANCE:
        u = t / STANCE
        # Constant speed while on the ground. The heel leaves it at the end.
        return -STRIDE + 2 * STRIDE * u, 0.0, 26 * smoothstep(0.72, 1.0, u) - 10 * smoothstep(0.14, 0.0, u)
    u = (t - STANCE) / (1 - STANCE)
    eased = u * u * (3 - 2 * u)
    lift = 0.085 * math.sin(math.pi * u) ** 1.2
    return STRIDE - 2 * STRIDE * eased, lift, 26 * smoothstep(0.55, 0.0, u) - 10 * smoothstep(0.6, 1.0, u)


def walk(t):
    """Two steps, in place. Left heel first."""
    swing = math.cos(math.tau * t)
    # Lowest when both feet are on the ground.
    bounce = -math.cos(2 * math.tau * (t - 0.05))
    feet = {}
    for side, phase in (("l", 0.0), ("r", 0.5)):
        back, up, heel = _step(t + phase)
        feet[f"foot_{side}"] = (0.0, back, up, heel, 7)
    return {
        "pelvis_move": (0.012 * math.sin(math.tau * t), -0.01, -0.030 + 0.012 * bounce),
        "pelvis_turn": (4, 2 * math.sin(math.tau * t), -7 * swing),
        "spine": (2, -1 * math.sin(math.tau * t), 5 * swing),
        "chest": (2, 0, 7 * swing),
        "neck": (-2, 0, -2 * swing),
        "head": (-4 + 0.8 * bounce, 0, -3 * swing),
        "arm_l": (-2 - 10 * swing, 2, -2, 70 - 4 * swing, 0, 0),
        "arm_r": (4 + 26 * swing, -14, 4, 44 + 14 * swing, -8, 0),
        "cloak_upper": (9 + 2.5 * bounce, 1.5 * math.sin(math.tau * t), 3 * swing),
        "cloak_lower": (9 - 5 * math.cos(2 * math.tau * (t - 0.18)), 0, 3 * math.cos(math.tau * (t - 0.12))),
        **feet,
    }


WIND_UP = _with(
    GUARD,
    pelvis_move=(-0.02, 0.055, -0.050),
    pelvis_turn=(-2, 0, -26),
    spine=(-4, 0, -12),
    chest=(-6, 0, -16),
    neck=(0, 0, 18),
    head=(0, 0, 26),
    arm_l=(40, -8, -34, 70, 0, 0),
    arm_r=(118, 14, 26, 92, 12, 0),
    cloak_upper=(-1, 0, 8),
    cloak_lower=(-6, 0, 6),
)
STRIKE = _with(
    GUARD,
    pelvis_move=(0.015, -0.115, -0.085),
    pelvis_turn=(9, 0, 14),
    spine=(8, 0, 10),
    chest=(10, 0, 16),
    neck=(-8, 0, -10),
    head=(-10, 0, -16),
    arm_l=(-14, 4, -8, 84, 0, 0),
    arm_r=(70, -16, -6, 14, -58, 0),
    cloak_upper=(20, 0, -8),
    cloak_lower=(16, 0, -10),
    foot_l=(0.05, -0.27, 0.0, 0, 4),
    foot_r=(0.055, 0.13, 0.0, 24, 24),
)
FOLLOW = _with(
    STRIKE,
    pelvis_turn=(10, 0, 20),
    chest=(12, 0, 22),
    head=(-10, 0, -22),
    arm_r=(50, -36, -28, 24, -50, 0),
    cloak_upper=(14, 0, -14),
    cloak_lower=(22, 0, -12),
)


def melee_attack(t):
    """Anticipation, a fast cut from above with a step forward, follow-through, recovery."""
    keys = ((0.0, GUARD), (0.30, WIND_UP), (0.38, WIND_UP), (0.52, STRIKE), (0.64, FOLLOW), (1.0, GUARD))
    # The cut speeds up until it hits.
    pose = _between(keys, t, {0.52: lambda u: u**1.7, 0.64: lambda u: 1 - (1 - u) ** 1.6})
    return _stepping(pose, t, (0.36, 0.54), (0.68, 1.0))


def _between(keys, t, easing):
    """The pose at a moment. easing has, by the time of the key that it leads to, how to get there.
    Everything else eases in and out."""
    for (start, before), (end, after) in zip(keys, keys[1:]):
        if t <= end:
            u = (t - start) / (end - start)
            return mix(before, after, easing.get(end, lambda u: u * u * (3 - 2 * u))(u))
    return keys[-1][1]


def _stepping(pose, t, *steps):
    """The front foot leaves the ground while it steps, between the moments of each pair."""
    x, back, up, heel, yaw = pose["foot_l"]
    for start, end in steps:
        third = (end - start) / 3
        up += 0.045 * smoothstep(start, start + third, t) * smoothstep(end, end - third, t)
    return {**pose, "foot_l": (x, back, up, heel, yaw)}


# The fist holds the shaft across the forearm. These arms keep it level and beside the body, from
# behind the hip to far in front of it: three points of one straight line.
DRAWN = _with(
    GUARD,
    pelvis_move=(-0.02, 0.05, -0.055),
    pelvis_turn=(0, 0, -20),
    spine=(0, 0, -9),
    chest=(2, 0, -13),
    neck=(0, 0, 14),
    head=(0, 0, 22),
    arm_l=(20, 0, -14, 74, 0, 0),
    arm_r=(-27, 10, -10, 90, -44, 17),
    cloak_upper=(0, 0, 8),
    cloak_lower=(-4, 0, 6),
)
THRUST = _with(
    GUARD,
    pelvis_move=(0.01, -0.15, -0.11),
    pelvis_turn=(10, 0, 16),
    spine=(10, 0, 10),
    chest=(12, 0, 14),
    neck=(-12, 0, -12),
    head=(-14, 0, -18),
    arm_l=(-14, 4, -8, 84, 0, 0),
    arm_r=(16, 32, 30, 57.5, -62, -50),
    # Behind the turning back, away from the shaft.
    cloak_upper=(18, 0, -18),
    cloak_lower=(16, 0, -14),
    foot_l=(0.05, -0.30, 0.0, 0, 4),
    foot_r=(0.055, 0.13, 0.0, 26, 30),
)
PASSING = _with(mix(DRAWN, THRUST, 0.5), arm_r=(-7.7, 4.4, 6.4, 88, -61, -20.6))
# On the way back the point rises in front of the body instead of swinging out to the side.
LIFTED = _with(mix(THRUST, GUARD, 0.5), arm_r=(6, 15, 27, 73.5, -32.5, -37))


def melee_thrust(t):
    """Anticipation, a fast thrust along the line of the shaft with a step forward, recovery."""
    keys = ((0.0, GUARD), (0.28, DRAWN), (0.36, DRAWN), (0.45, PASSING), (0.52, THRUST), (0.60, THRUST), (0.80, LIFTED), (1.0, GUARD))
    easing = {
        0.45: lambda u: u**1.5,
        0.52: lambda u: 1 - (1 - u) ** 1.3,
        0.80: lambda u: u**1.6,
        1.0: lambda u: 1 - (1 - u) ** 1.6,
    }
    pose = _between(keys, t, easing)
    return _stepping(pose, t, (0.36, 0.54), (0.66, 0.98))


CLIPS = (
    ("idle", 2.4, idle),
    ("walk", 0.8, walk),
    ("melee-attack", 0.7, melee_attack),
    ("melee-thrust", 0.8, melee_thrust),
)


def add_all(humanoid):
    for name, seconds, pose_at in CLIPS:
        humanoid.clip(name, seconds, pose_at)
