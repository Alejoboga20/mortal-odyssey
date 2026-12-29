"""Reference clips of the Minotaur: idle, walk, a cleave with the axe, a hit that it takes, and the moment before
a charge. See creature.py for what a pose contains.

Everything is slower and leans further than in the clips of people, because weight shows in how long it takes to
start and to stop. Clips stay in place and show nothing but movement: what an attack does is up to the game.
"""

import math

from .humanoid import mix
from .shapes import smoothstep

GUARD = {
    "pelvis_move": (0.0, 0.03, -0.075),
    "pelvis_turn": (8, 0, -8),
    "spine": (5, 0, -2),
    "chest": (5, 0, -3),
    "neck": (-19, 0, 5),
    "head": (-26, 0, 7),
    # The left hand is open and ready to grab. The right one carries the axe away from the horns, leaning back, so
    # that the board camera sees the flat of the blades and not an edge.
    "arm_l": (14, 6, 8, 44, 8, 0),
    "arm_r": (29, -7, 77, 85, -11, -30),
    "tail_upper": (-12, 14, 4),
    "tail_lower": (10, -12, 6),
    "cloth_front": (-8, 0, 0),
    "cloth_back": (-4, 0, 0),
    "foot_l": (0.12, -0.20, 0.0, 0, 8, 0),
    "foot_r": (0.13, 0.17, 0.0, 0, 30, 0),
}


def _with(pose, **changes):
    return {**pose, **changes}


def _add(pose, **changes):
    result = dict(pose)
    for key, change in changes.items():
        result[key] = tuple(a + b for a, b in zip(pose[key], change))
    return result


def _between(keys, t, easing):
    """The pose at a moment. easing has, by the time of the key that it leads to, how to get there. Everything else
    eases in and out."""
    for (start, before), (end, after) in zip(keys, keys[1:]):
        if t <= end:
            u = (t - start) / (end - start)
            return mix(before, after, easing.get(end, lambda u: u * u * (3 - 2 * u))(u))
    return keys[-1][1]


def _lifted(pose, foot, t, height, *steps):
    """That foot leaves the ground between the moments of each pair."""
    x, back, up, heel, yaw, lean = pose[foot]
    for start, end in steps:
        third = (end - start) / 3
        air = smoothstep(start, start + third, t) * smoothstep(end, end - third, t)
        up += height * air
        lean += 18 * air
    return {**pose, foot: (x, back, up, heel, yaw, lean)}


def idle(t):
    """Heavy breath: the chest fills and lifts shoulders, arms and head, which follow late."""
    wave = math.sin(math.tau * t)
    late = math.sin(math.tau * (t - 0.13))
    return _add(
        GUARD,
        pelvis_move=(0.012 * late, 0, -0.012 + 0.012 * wave),
        pelvis_turn=(0, 0.6 * late, 0),
        spine=(-1.2 * wave, 0, 0),
        chest=(-3.6 * wave, 0, 1.2 * late),
        neck=(1.8 * wave, 0, 0),
        head=(2.6 * late, 0, -2.5 * wave),
        arm_l=(2.0 * late, 3.0 * wave, 0, 3 * late, 4 * late, 0),
        arm_r=(1.5 * late, 2.6 * wave, 0, 3 * late, 1.5 * late, 0),
        tail_upper=(2 * late, 0, 7 * wave),
        tail_lower=(3 * wave, 0, 12 * late),
        cloth_front=(1.5 * late, 0, 0),
        cloth_back=(1.5 * wave, 0, 0),
    )


STRIDE = 0.34  # Half of what a hoof travels on the ground.
STANCE = 0.62  # Share of the cycle that it stands.


def _step(t):
    """backwards, up, heel lift and lean, at that moment of the foot's own cycle."""
    t %= 1.0
    if t < STANCE:
        u = t / STANCE
        return -STRIDE + 2 * STRIDE * u, 0.0, 30 * smoothstep(0.74, 1.0, u), -14 + 34 * u
    u = (t - STANCE) / (1 - STANCE)
    eased = u * u * (3 - 2 * u)
    lift = 0.17 * math.sin(math.pi * u) ** 1.15
    heel = 30 * smoothstep(0.75, 0.0, u)
    return STRIDE - 2 * STRIDE * eased, lift, heel, 20 - 34 * eased + 26 * math.sin(math.pi * u)


def walk(t):
    """Two steps, in place. The whole body falls onto each hoof and rolls over it."""
    swing = math.cos(math.tau * t)
    side = math.sin(math.tau * t)
    # Lowest shortly after a hoof lands.
    drop = -math.cos(2 * math.tau * (t - 0.09))
    feet = {}
    for name, phase in (("l", 0.0), ("r", 0.5)):
        back, up, heel, lean = _step(t + phase)
        feet[f"foot_{name}"] = (0.05, back, up, heel, 10, lean)
    return {
        "pelvis_move": (0.050 * side, 0.0, -0.085 + 0.022 * drop),
        "pelvis_turn": (10, -3.5 * side, -9 * swing),
        "spine": (5, 3 * side, 5 * swing),
        "chest": (6 - 1.5 * drop, 3 * side, 10 * swing),
        "neck": (-18, -1 * side, -3 * swing),
        "head": (-24 + 3.0 * math.cos(2 * math.tau * (t - 0.02)), -1.5 * side, -4 * swing),
        "arm_l": (8 - 20 * swing, 4 + 2 * drop, 4, 38 - 8 * swing, 6, 0),
        "arm_r": (29 + 9 * swing, -7 + 2 * drop, 77, 85 + 5 * swing, -11, -30),
        "tail_upper": (-14 + 3 * drop, 10 * side, 10 * side),
        "tail_lower": (4 - 4 * drop, 0, 16 * math.sin(math.tau * (t - 0.12))),
        "cloth_front": (-13 - 7 * math.cos(2 * math.tau * (t - 0.05)), 0, 3 * swing),
        "cloth_back": (2 + 6 * math.cos(2 * math.tau * (t - 0.12)), 0, 3 * swing),
        **feet,
    }


WIND_UP = _with(
    GUARD,
    pelvis_move=(-0.05, 0.12, -0.060),
    pelvis_turn=(-4, 0, -26),
    spine=(-6, 0, -12),
    chest=(-10, 0, -16),
    neck=(4, 0, 18),
    head=(6, 0, 24),
    arm_l=(48, 0, -10, 52, 0, 0),
    arm_r=(90, 13, -14, 56, -35, -12),
    tail_upper=(4, 0, -10),
    tail_lower=(10, 0, -14),
    cloth_front=(-2, 0, 0),
    cloth_back=(-10, 0, 0),
)
STRIKE = _with(
    GUARD,
    pelvis_move=(0.03, -0.20, -0.180),
    pelvis_turn=(18, 0, 12),
    spine=(12, 0, 9),
    chest=(14, 0, 14),
    neck=(-14, 0, -8),
    head=(-14, 0, -12),
    arm_l=(-26, 16, 0, 60, 0, 0),
    arm_r=(91, 13, -16, 4, -60, -68),
    tail_upper=(-34, 0, 8),
    tail_lower=(-18, 0, 10),
    cloth_front=(-26, 0, 0),
    cloth_back=(18, 0, 0),
    foot_l=(0.12, -0.44, 0.0, 0, 6, -6),
    foot_r=(0.13, 0.17, 0.0, 14, 24, 10),
)
FOLLOW = _with(
    STRIKE,
    pelvis_move=(0.05, -0.20, -0.200),
    pelvis_turn=(20, 0, 18),
    chest=(17, 0, 20),
    head=(-14, 0, -18),
    arm_r=(68, -19, -17, 28, -46, -5),
    tail_upper=(-22, 0, 14),
    tail_lower=(-26, 0, 18),
    cloth_front=(-16, 0, 0),
    cloth_back=(24, 0, 0),
)
# On the way back the axe is dragged up beside the leg.
HEAVE = _with(mix(FOLLOW, GUARD, 0.5), arm_r=(45, 2, 43, 51, -33, -26))


LOWER_BODY = ("pelvis_move", "pelvis_turn", "foot_l", "foot_r")


def melee_attack(t):
    """The axe goes up and stops, then body and blade fall together into a long step. Hips and hooves lead and the
    axe follows, which also keeps the hooves on the ground between two keys."""
    ends = ((0.65, FOLLOW), (0.83, HEAVE), (1.0, GUARD))
    easing = {0.55: lambda u: u**1.8, 0.65: lambda u: 1 - (1 - u) ** 1.8, 0.83: lambda u: u * u * (2 - u), 1.0: lambda u: 1 - (1 - u) ** 1.7}
    pose = _between(((0.0, GUARD), (0.32, WIND_UP), (0.42, WIND_UP), (0.55, STRIKE), *ends), t, easing)
    lower = _between(((0.0, GUARD), (0.30, WIND_UP), (0.36, WIND_UP), (0.56, STRIKE), *ends), t, {})
    pose = {**pose, **{key: lower[key] for key in LOWER_BODY}}
    return _lifted(pose, "foot_l", t, 0.10, (0.36, 0.56), (0.68, 0.98))


STRUCK = _with(
    GUARD,
    pelvis_move=(0.02, 0.10, -0.110),
    pelvis_turn=(-2, 3, -14),
    spine=(-6, 3, -7),
    chest=(-13, 4, -12),
    neck=(-8, 0, -8),
    head=(-16, 6, -14),
    arm_l=(26, 24, 16, 62, 20, 0),
    arm_r=(40, -4, 70, 52, -14, -10),
    tail_upper=(-24, 0, -8),
    tail_lower=(-14, 0, -16),
    cloth_front=(-20, 0, 0),
    cloth_back=(-2, 0, 0),
)


def receive_hit(t):
    """The upper body gives way, the hooves do not. It is back at once."""
    keys = ((0.0, GUARD), (0.28, STRUCK), (0.42, STRUCK), (1.0, GUARD))
    return _between(keys, t, {0.28: lambda u: 1 - (1 - u) ** 2.2})


LOWERED = _with(
    GUARD,
    pelvis_move=(0.02, 0.09, -0.175),
    pelvis_turn=(20, 0, -4),
    spine=(12, 0, -2),
    chest=(12, 0, 0),
    neck=(4, 0, 2),
    head=(10, 0, 2),
    arm_l=(-30, 16, 8, 56, 4, 0),
    arm_r=(13, 6, 78, 62, -26, -72),
    tail_upper=(-40, 0, 6),
    tail_lower=(-24, 0, 10),
    cloth_front=(-28, 0, 0),
    cloth_back=(18, 0, 0),
)
BRACED = _add(LOWERED, pelvis_move=(0, -0.05, -0.03), chest=(4, 0, 0), arm_l=(-8, 4, 0, 6, 0, 0), arm_r=(-6, 4, 0, 6, 0, 0))


def charge_ready(t):
    """Horns down, two scrapes of the right hoof, a last snort. The run itself is not part of it."""
    keys = ((0.0, GUARD), (0.22, LOWERED), (0.72, LOWERED), (0.82, BRACED), (0.88, BRACED), (1.0, GUARD))
    pose = _between(keys, t, {})
    x, back, up, heel, yaw, lean = pose["foot_r"]
    for start in (0.22, 0.47):
        # Up and forwards, down, then backwards along the ground.
        u = (t - start) / 0.25
        if not 0 <= u <= 1:
            continue
        forwards = smoothstep(0.0, 0.42, u) * smoothstep(1.0, 0.55, u)
        air = smoothstep(0.0, 0.25, u) * smoothstep(0.52, 0.36, u)
        back -= 0.24 * forwards
        up += 0.17 * air
        lean += 24 * air - 6 * forwards
        heel += 14 * air
        jolt = smoothstep(0.52, 0.70, u) * smoothstep(1.0, 0.75, u)
        pose = _add(pose, chest=(4 * jolt, 0, 2 * jolt), head=(5 * jolt, 0, -3 * jolt), tail_lower=(-14 * jolt, 0, 10 * jolt))
    return {**pose, "foot_r": (x, back, up, heel, yaw, lean)}


CLIPS = (
    ("idle", 3.0, idle),
    ("walk", 1.2, walk),
    ("melee-attack", 0.9, melee_attack),
    ("receive-hit", 0.4, receive_hit),
    ("charge-ready", 1.8, charge_ready),
)


def add_all(creature):
    for name, seconds, pose_at in CLIPS:
        creature.clip(name, seconds, pose_at)
