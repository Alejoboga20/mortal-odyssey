"""Clips for people of words: a blow with a book, and a pause to think. Poses are described in
humanoid_clips.py, whose guard they begin and end with."""

import math

from .humanoid_clips import GUARD, _add, _between, _stepping, _with

# The book is heavier than a sword: it goes far back over the shoulder and pulls the body after it.
HEAVE = _with(
    GUARD,
    pelvis_move=(-0.02, 0.085, -0.060),
    pelvis_turn=(-5, 0, -24),
    spine=(-8, 0, -12),
    chest=(-12, 0, -14),
    neck=(6, 0, 16),
    head=(6, 0, 24),
    arm_l=(62, -4, -30, 46, 0, 0),
    arm_r=(150, 6, 14, 70, 14, 0),
    cloak_upper=(-4, 0, 8),
    cloak_lower=(-8, 0, 6),
    foot_l=(0.045, -0.13, 0.0, 0, 6),
)
SLAM = _with(
    GUARD,
    pelvis_move=(0.015, -0.135, -0.110),
    pelvis_turn=(14, 0, 14),
    spine=(12, 0, 8),
    chest=(16, 0, 12),
    neck=(-12, 0, -8),
    head=(-14, 0, -12),
    arm_l=(-30, 22, -8, 50, 0, 0),
    arm_r=(90, -10, -4, 12, -30, 0),
    cloak_upper=(8, 0, -6),
    cloak_lower=(10, 0, -8),
    foot_l=(0.05, -0.29, 0.0, 0, 4),
    foot_r=(0.055, 0.13, 0.0, 24, 24),
)
# The weight carries on after the argument has landed.
SETTLE = _with(
    SLAM,
    pelvis_move=(0.015, -0.130, -0.125),
    pelvis_turn=(16, 0, 16),
    chest=(20, 0, 14),
    head=(-20, 0, -12),
    arm_r=(72, -14, -8, 18, -24, 0),
    cloak_upper=(2, 0, -8),
    cloak_lower=(14, 0, -8),
)


def melee_tome(t):
    """A long wind-up, a fall that gathers speed, a moment of impact, and back to dignity."""
    keys = ((0.0, GUARD), (0.32, HEAVE), (0.42, HEAVE), (0.56, SLAM), (0.62, SETTLE), (0.70, SETTLE), (1.0, GUARD))
    pose = _between(keys, t, {0.56: lambda u: u**1.9, 0.62: lambda u: 1 - (1 - u) ** 2})
    return _stepping(pose, t, (0.40, 0.57), (0.72, 1.0))


PONDER = _with(
    GUARD,
    pelvis_move=(0.020, 0.010, -0.018),
    pelvis_turn=(0, 0, -6),
    spine=(3, 0, 2),
    chest=(4, 0, 4),
    neck=(5, 0, 2),
    head=(3, -7, 10),
    arm_l=(38.9, -17.5, -43.3, 130.8, -40, -49.1),
    arm_r=(-4, -8, 16, 46, 0, 0),
    cloak_upper=(4, 0, 2),
    foot_l=(0.030, -0.07, 0.0, 0, 14),
    foot_r=(0.035, 0.07, 0.0, 0, 22),
)


def ponder(t):
    """The left hand at the beard. Twice the length of a breath, with a nod when the thought arrives."""
    breath = math.sin(2 * math.tau * t)
    nod = max(0.0, math.sin(math.tau * t)) ** 3
    return _add(
        PONDER,
        pelvis_move=(0, 0, -0.004 + 0.004 * breath),
        chest=(-1.4 * breath, 0, 0),
        head=(4 * nod, 2 * math.sin(math.tau * t), 0),
        arm_l=(1.0 * breath - 2.0 * nod, 0, 0, 2.0 * nod, 0, 0),
        arm_r=(0.8 * breath, 1.0 * breath, 0, 0, 0, 0),
        cloak_upper=(0.8 * breath, 0, 0),
        cloak_lower=(1.6 * breath, 0, 0),
    )


CLIPS = (
    ("melee-tome", 0.9, melee_tome),
    ("idle-ponder", 4.8, ponder),
)


def add_all(humanoid):
    for name, seconds, pose_at in CLIPS:
        humanoid.clip(name, seconds, pose_at)
