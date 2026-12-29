"""Single components of the temple's architecture at the size of a place where people walk: a column, a
broken one, a wall, stairs and a pedestal, next to each other. Each node stands on the ground at an
origin of its own, so it can be taken out and used alone. Front is -Y."""

import random

from pipeline import finish, scene
from pipeline.architecture import (
    broken_shaft,
    doric_column,
    multiply,
    pedestal,
    stairs,
    times,
    vary,
    wall,
)
from pipeline.materials import preset
from pipeline.shapes import Part, smoothstep

QUARRY = (0.90, 0.84, 0.75)
OCHRE = (0.93, 0.80, 0.62)
IVORY = (0.99, 0.965, 0.92)
COLUMN = (3.0, 0.32)  # Height and radius.


def dusty(point):
    clean = smoothstep(-0.05, 0.45, point.z)
    return (0.82 + 0.18 * clean, 0.75 + 0.25 * clean, 0.66 + 0.34 * clean)


def build():
    rng = random.Random(8)
    root = scene.add("doric-kit")
    marble, limestone = preset("marble"), preset("limestone")
    height, radius = COLUMN

    column = Part(marble)
    doric_column(column, (0, 0, 0), height, radius, flutes=12, swelling=True, color=IVORY, top=True)
    broken = Part(marble)
    broken_shaft(broken, (0, 0, 0), 1.15, radius, rng, full=height * 0.88, flutes=12, color=times(IVORY, vary(rng, 0.05)))
    section = Part(limestone)
    wall(section, (-1.0, -0.2), (1.0, -0.2), 0, (0.5, 0.36, 0.36, 0.36), 3, rng, thickness=0.4, bevel=0.022, color=OCHRE, missing={(3, 3), (3, 2), (2, 2)})
    steps = Part(limestone)
    stairs(steps, (-0.8, -0.6, 0), (0.8, 0.6, 0.72), 4, rng, bevel=0.022, color=QUARRY)
    # Closed behind, because it can stand alone.
    stand = Part(marble)
    pedestal(stand, (-0.36, -0.36, 0), (0.36, 0.36, 0.9), bevel=0.026, color=IVORY)

    for name, part, x, angle in (
        ("column", column, -3.15, 14),
        ("column-broken", broken, -2.1, 14),
        ("wall-section", section, -0.45, 32),
        ("stairs", steps, 1.65, 32),
        ("pedestal", stand, 3.1, 32),
    ):
        multiply(part, dusty)
        scene.add(name, part.mesh(name, smooth_angle=angle, weld=False), parent=root, location=(x, 0, 0))
    finish.paint(reach=0.6, strength=0.7, ground=True, edges=0.85, above=0.08)
