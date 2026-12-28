"""GR-07: a leaf-bladed Greek short sword. The origin is the middle of the grip, the blade points
up (+Z), its edges point to the sides (X) and its flats to the front and back.

Larger than a real one, with dark hollows between bright edges, so that it is readable on pale grass
from the board camera."""

import math

from mathutils import Vector

from pipeline import finish, scene
from pipeline.materials import preset
from pipeline.shapes import Part, ring

GRIP = 0.062  # Half of its length.
GUARD_TOP = GRIP + 0.040

# Height above the guard, half width, half thickness at the ridge.
BLADE = (
    (-0.014, 0.040, 0.0150),
    (0.048, 0.0375, 0.0150),
    (0.160, 0.0340, 0.0145),
    (0.280, 0.0430, 0.0140),
    (0.390, 0.0580, 0.0135),
    (0.465, 0.0620, 0.0125),
    (0.545, 0.0525, 0.0110),
    (0.625, 0.0285, 0.0080),
)
TIP = 0.695
GROUND = 0.0175  # Width of the sharpened bevel, the same along the whole blade.
# Factors of the metal's color: oxide stays in the hollows, the whetstone keeps the edges bright.
RIDGE, HOLLOW, FLAT, EDGE = (0.74, 0.56, 0.42), (0.40, 0.25, 0.16), (0.50, 0.33, 0.22), (1.3, 1.3, 1.3)


def blade(metal):
    """Around it: a ridge, a hollow beside it, a flat that rises to a shoulder, a ground edge."""
    part = Part(metal)
    _, layer = part._layers()
    rows = []
    for height, width, thickness in BLADE:
        shoulder = max(width - GROUND, width * 0.55)
        hollow = shoulder * 0.42
        half = ((0, -thickness, RIDGE), (hollow, -thickness * 0.46, HOLLOW), (shoulder, -thickness * 0.50, FLAT), (width, 0, EDGE))
        # Half a turn gives the other side.
        around = (*half, *[(x, -y, light) for x, y, light in reversed(half[:3])])
        around = (*around, *[(-x, -y, light) for x, y, light in ((h[0], h[1], h[2]) for h in half[1:])], *[(-x, y, light) for x, y, light in reversed(half[1:3])])
        row = []
        for x, y, light in around:
            vert = part.bm.verts.new((x, y, GUARD_TOP + height))
            vert[layer] = (*light, 1)
            row.append(vert)
        rows.append(row)
    count = len(rows[0])
    for low, high in zip(rows, rows[1:]):
        for i in range(count):
            j = (i + 1) % count
            part.bm.faces.new((low[i], low[j], high[j], high[i]))
    tip = part.bm.verts.new((0, 0, GUARD_TOP + TIP))
    tip[layer] = (*EDGE, 1)
    for i in range(count):
        part.bm.faces.new((rows[-1][i], rows[-1][(i + 1) % count], tip))
    return part


def guard(metal):
    """A boat: thick in the middle, with ends that rise towards the blade."""
    path = [(x, 0, GRIP + 0.018 + 0.017 * (abs(x) / 0.080) ** 2) for x in (-0.086, -0.066, -0.030, 0.030, 0.066, 0.086)]
    sizes = ((0.008, 0.010), (0.0165, 0.0165), (0.026, 0.0195), (0.026, 0.0195), (0.0165, 0.0165), (0.008, 0.010))
    section = ((-1, -0.55), (-0.55, -1), (0.55, -1), (1, -0.55), (1, 0.55), (0.55, 1), (-0.55, 1), (-1, 0.55))
    part = Part(metal)
    part.bar(path, [[(a * w, b * h) for a, b in section] for w, h in sizes], side=(0, 1, 0))
    return part


def grip(leather):
    """A leather cord, wound around a handle that is thickest in the middle."""
    part = Part(leather)
    turns, sides = 7, 8
    rings = []
    for index in range(turns * 2 + 1):
        t = index / (turns * 2)
        radius = (0.0195 + 0.0045 * math.sin(math.pi * t)) * (0.84 if index % 2 == 0 else 1.0)
        points = ring((0, 0, -GRIP + 2 * GRIP * t), radius, radius * 0.84, sides)
        # Each turn climbs to one side, as a wound cord does.
        rings.append([p + Vector((0, 0, p.x * 0.28)) for p in points])
    part.loft(rings, caps=(False, False))
    rows = part.bm.verts
    _, layer = part._layers()
    rows.ensure_lookup_table()
    for index, vert in enumerate(rows):
        shade = 0.55 if (index // sides) % 2 == 0 else 1.1
        vert[layer] = (shade, shade, shade, 1)
    return part


def pommel(metal):
    """A lens-shaped button that is riveted to the handle, with a collar."""
    part = Part(metal)
    profile = ((-0.054, 0.010), (-0.050, 0.017), (-0.041, 0.034), (-0.027, 0.041), (-0.014, 0.033), (-0.007, 0.020), (0.004, 0.024))
    part.loft([ring((0, 0, -GRIP + z), r, r * 0.78, 12) for z, r in profile])
    return part


def build():
    root = scene.add("weapon-bronze-xiphos")
    bright, aged, leather = preset("bronze-polished"), preset("bronze-aged"), preset("soldier-leather")
    scene.add("blade", blade(bright).mesh("blade", smooth_angle=8), parent=root)
    collar = Part(aged)
    collar.loft([ring((0, 0, GRIP + z), a, b, 12) for z, a, b in ((-0.004, 0.023, 0.019), (0.004, 0.026, 0.021))], caps=(False, False))
    hilt = guard(aged).join(pommel(aged)).join(collar)
    scene.add("hilt", hilt.mesh("hilt", smooth_angle=34), parent=root)
    scene.add("grip", grip(leather).mesh("grip", smooth_angle=28), parent=root)
    finish.paint(reach=0.05, strength=0.8, edges=0.8)
