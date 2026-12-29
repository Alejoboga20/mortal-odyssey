"""Supports GR-06: a labrys, the double axe of Crete, at the size of the Minotaur. Same axes as every weapon: the
origin is the middle of the grip, the head is up (+Z), its edges point to the sides (X) and its flats face front
and back.

The bronze follows the xiphos: dark flats between bright, ground edges."""

import math

from mathutils import Matrix, Vector

from pipeline import finish, scene
from pipeline.materials import preset
from pipeline.shapes import Part, ring

BUTT, HEAD, TOP = -0.78, 0.98, 1.20
SPAN = 0.43  # From the shaft to the middle of an edge.
OXIDE, FLAT, WORN, EDGE = (0.34, 0.21, 0.13), (0.42, 0.27, 0.18), (0.72, 0.54, 0.40), (1.3, 1.3, 1.3)

# Along the blade: share of the way to the edge, half thickness, color.
STATIONS = ((0.0, 0.050, WORN), (0.26, 0.032, FLAT), (0.62, 0.021, FLAT), (0.655, 0.014, OXIDE), (0.70, 0.022, WORN), (0.83, 0.017, WORN), (1.0, 0.0, EDGE))
# Across it, from the upper horn of the blade to the lower one: height at the shaft, x and height at the edge.
RAYS = ((0.085, 0.265, 0.345), (0.060, 0.365, 0.235), (0.030, 0.415, 0.115), (0.0, SPAN, 0.0), (-0.030, 0.415, -0.115), (-0.060, 0.365, -0.235), (-0.085, 0.265, -0.345))
# Old damage: how much of the edge is missing there.
NICKS = {1: {4: 0.022}, -1: {2: 0.018}}


def blade(metal, sign):
    part = Part(metal)
    _, layer = part._layers()
    sides = []
    for facing in (-1, 1):
        rows = []
        for ray, (low, x, high) in enumerate(RAYS):
            row = []
            missing = NICKS[sign].get(ray, 0.0)
            for t, half, color in STATIONS:
                # The outline sweeps outwards late, which gives the waist of a labrys.
                z = low + (high - low) * t**1.9
                along = 0.030 + (x - 0.030 - missing * (t == 1.0)) * t
                # Thinner towards the horns.
                thick = half * (1 - 0.35 * abs(ray - 3) / 3 * t)
                if t == 1.0 and facing == 1:
                    row.append(sides[0][ray][-1])
                    continue
                vertex = part.bm.verts.new((along * sign, thick * facing, HEAD + z))
                vertex[layer] = (*color, 1)
                row.append(vertex)
            rows.append(row)
        sides.append(rows)
        for a, b in zip(rows, rows[1:]):
            for i in range(len(STATIONS) - 1):
                corners = (a[i], a[i + 1], b[i + 1], b[i])
                part.bm.faces.new(corners if facing * sign > 0 else corners[::-1])
    # The narrow faces along the upper and the lower outline.
    front, back = sides
    for ray, flip in ((0, 1), (len(RAYS) - 1, -1)):
        for i in range(len(STATIONS) - 1):
            corners = [front[ray][i], front[ray][i + 1], back[ray][i + 1], back[ray][i]]
            corners = [corner for k, corner in enumerate(corners) if corner not in corners[:k]]
            part.bm.faces.new(corners if flip * sign > 0 else corners[::-1])
    return part


def rings(material, profile, sides, colors=None):
    part = Part(material)
    part.loft([ring((0, 0, z), r, r, sides) for z, r in profile])
    if colors:
        _, layer = part._layers()
        part.bm.verts.ensure_lookup_table()
        for index, vertex in enumerate(part.bm.verts):
            vertex[layer] = (*colors[index // sides], 1)
    return part


def rosette(metal, facing):
    """The one ornament: a flower of eight petals over the socket."""
    part = Part(metal)
    _, layer = part._layers()
    outline = []
    for i in range(16):
        a = math.tau * i / 16
        outline.append((0.074 if i % 2 == 0 else 0.052, a))
    base = [part.bm.verts.new((r * math.cos(a), r * math.sin(a), 0.0)) for r, a in outline]
    top = [part.bm.verts.new((r * 0.92 * math.cos(a), r * 0.92 * math.sin(a), 0.018 if i % 2 == 0 else 0.010)) for i, (r, a) in enumerate(outline)]
    middle = part.bm.verts.new((0, 0, 0.032))
    for i in range(16):
        j = (i + 1) % 16
        part.bm.faces.new((base[i], base[j], top[j], top[i]))
        part.bm.faces.new((top[i], top[j], middle))
    for i, vertex in enumerate(top):
        vertex[layer] = (*(EDGE if i % 2 == 0 else OXIDE), 1)
    for vertex in base:
        vertex[layer] = (*OXIDE, 1)
    turn = Matrix.Rotation(math.radians(90 if facing < 0 else -90), 4, "X")
    return part.move(Matrix.Translation((0, 0.050 * facing, HEAD)) @ turn)


def build():
    root = scene.add("weapon-minotaur-axe")
    wood, bronze, leather = preset("dark-wood"), preset("bronze-polished"), preset("soldier-leather")

    # A trunk that was barely smoothed: slightly bent, thicker at the ends.
    shaft = Part(wood)
    profile = ((BUTT, 0.036), (-0.45, 0.031), (0.0, 0.034), (0.42, 0.032), (0.78, 0.036), (TOP, 0.034))
    shaft.loft([[p + Vector((0.006 * math.sin(z * 4.0), 0, 0)) for p in ring((0, 0, z), r, r, 8)] for z, r in profile])
    scene.add("shaft", shaft.mesh("shaft", smooth_angle=30), parent=root)

    turns = 6
    wrap = Part(leather)
    wrap.loft(
        [
            [p + Vector((0, 0, p.x * 0.30)) for p in ring((0, 0, -0.25 + 0.5 * i / (turns * 2)), r, r, 8)]
            for i, r in ((i, 0.037 if i % 2 == 0 else 0.043) for i in range(turns * 2 + 1))
        ],
        caps=(False, False),
    )
    _, layer = wrap._layers()
    wrap.bm.verts.ensure_lookup_table()
    for index, vertex in enumerate(wrap.bm.verts):
        shade = 0.55 if (index // 8) % 2 == 0 else 1.1
        vertex[layer] = (shade, shade, shade, 1)
    scene.add("grip", wrap.mesh("grip", smooth_angle=30), parent=root)

    head = blade(bronze, 1).join(blade(bronze, -1))
    socket = ((HEAD - 0.170, 0.040), (HEAD - 0.165, 0.052), (HEAD - 0.130, 0.052), (HEAD - 0.120, 0.044), (HEAD - 0.085, 0.052), (HEAD + 0.085, 0.052), (HEAD + 0.120, 0.044), (HEAD + 0.130, 0.054), (HEAD + 0.165, 0.054), (HEAD + 0.180, 0.042), (TOP + 0.085, 0.003))
    head.join(rings(bronze, socket, 9, (OXIDE, WORN, WORN, OXIDE, FLAT, FLAT, OXIDE, WORN, WORN, FLAT, EDGE)))
    head.join(rosette(bronze, -1)).join(rosette(bronze, 1))
    end = ((BUTT - 0.055, 0.012), (BUTT - 0.045, 0.034), (BUTT - 0.010, 0.046), (BUTT + 0.025, 0.044), (BUTT + 0.030, 0.037))
    head.join(rings(bronze, end, 8, (FLAT, FLAT, WORN, WORN, OXIDE)))
    scene.add("head", head.mesh("head", smooth_angle=24), parent=root)
    finish.paint(reach=0.09, strength=0.8, edges=0.8)
