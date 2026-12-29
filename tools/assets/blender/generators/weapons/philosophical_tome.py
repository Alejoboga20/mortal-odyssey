"""The philosopher's weapon: a tome far too large to read in bed. Its spine runs on below the book as a
wrapped handle. The origin is the middle of that grip, the book stands above it (+Z), its covers face the
two ways of a blow (X), and it reaches outwards from the back of the hand (-Y)."""

import math

from mathutils import Matrix, Vector

from pipeline import finish, scene
from pipeline.materials import preset
from pipeline.shapes import Part, ring

GRIP = 0.062  # Half of its length, as on the xiphos.
BOTTOM, TOP = 0.086, 0.620
SPINE, FORE_EDGE = 0.004, -0.392
HALF = 0.074  # Half of its thickness, over the covers.
BOARD = 0.016
MIDDLE = Vector((0, (SPINE + FORE_EDGE) / 2, (BOTTOM + TOP) / 2))
# Factors that turn linen into the blue of the philosopher's cloak, and shade the leather.
BLUE = (0.17, 0.32, 0.62)
DARK, WORN, FIELD = (0.34, 0.27, 0.23), (0.80, 0.68, 0.58), (0.66, 0.53, 0.44)


def slab(material, low, high):
    part = Part(material)
    part.loft([[Vector((x, y, z)) for x, y in ((low[0], low[1]), (high[0], low[1]), (high[0], high[1]), (low[0], high[1]))] for z in (low[2], high[2])])
    return part


def cover(leather):
    """The front board. Its field lies lower than its border, so that the light draws a frame."""
    inner, outer = HALF - BOARD, HALF

    def frame(x, inset):
        return [Vector((x, y, z)) for y, z in ((SPINE - inset, BOTTOM + inset), (SPINE - inset, TOP - inset), (FORE_EDGE + inset, TOP - inset), (FORE_EDGE + inset, BOTTOM + inset))]

    part = Part(leather)
    part.loft([frame(inner, 0.0), frame(outer - 0.005, 0.0), frame(outer, 0.006), frame(outer, 0.034), frame(outer - 0.006, 0.040), frame(outer - 0.006, 0.052), frame(outer - 0.001, 0.058)])

    def tan(point):
        inset = min(SPINE - point.y, point.y - FORE_EDGE, point.z - BOTTOM, TOP - point.z)
        return DARK if 0.036 < inset < 0.055 else FIELD if inset > 0.055 else WORN

    return part.paint(tan)


def fitting(bronze, y, z, towards_y, towards_z):
    """A corner of the front cover: a plate that is folded around both edges."""
    size, thick = 0.082, 0.005
    outside, inside = HALF + thick, HALF - BOARD - 0.002
    corner = Vector((0, y - towards_y * thick, z - towards_z * thick))
    outline = ((0, 0), (size, 0), (size * 0.86, size * 0.20), (size * 0.40, size * 0.40), (size * 0.20, size * 0.86), (0, size))
    part = Part(bronze)

    def row(x, shrink=0.0):
        return [corner + Vector((x, towards_y * max(shrink, a - shrink), towards_z * max(shrink, b - shrink))) for a, b in outline]

    part.loft([row(inside), row(outside - 0.003), row(outside, 0.004)], caps=(False, True))
    rivet = Part(bronze)
    middle = corner + Vector((outside, towards_y * size * 0.27, towards_z * size * 0.27))
    rivet.loft([ring((0, 0, h), r, r, 5) for h, r in ((-0.001, 0.012), (0.006, 0.007))], caps=(False, True))
    rivet.move(Matrix.Translation(middle) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
    return part.join(rivet)


def boss(bronze):
    """A lozenge with a round boss: geometry, without letters or symbols."""
    part = Part(bronze)

    def lozenge(x, half_y, half_z):
        return [Vector((x, MIDDLE.y + a * half_y, MIDDLE.z + b * half_z)) for a, b in ((0, -1), (-1, 0), (0, 1), (1, 0))]

    part.loft([lozenge(HALF - 0.003, 0.092, 0.132), lozenge(HALF + 0.004, 0.090, 0.129), lozenge(HALF + 0.004, 0.072, 0.104), lozenge(HALF - 0.003, 0.070, 0.101)], caps=(False, False))
    dome = Part(bronze)
    dome.loft([ring((0, 0, h), r, r, 8) for h, r in ((-0.003, 0.045), (0.008, 0.041), (0.010, 0.030), (0.024, 0.013))], caps=(False, True))
    dome.move(Matrix.Translation((HALF, MIDDLE.y, MIDDLE.z)) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
    return part.join(dome)


def spine(leather, bronze):
    """Rounded, with raised bands over the cords, and bronze at both ends."""
    part = Part(leather)
    levels = [(BOTTOM - 0.004, 0.0), (BOTTOM + 0.034, 0.0)]
    for index in range(3):
        z = BOTTOM + (TOP - BOTTOM) * (index + 1) / 4
        levels += [(z - 0.017, 0.0), (z - 0.010, 0.009), (z + 0.010, 0.009), (z + 0.017, 0.0)]
    levels += [(TOP - 0.034, 0.0), (TOP + 0.004, 0.0)]
    rows = []
    for index, (z, out) in enumerate(levels):
        out += 0.005 if index in (0, 1, len(levels) - 2, len(levels) - 1) else 0.0
        rows.append([Vector((math.sin(a) * (HALF + out), SPINE - 0.012 + math.cos(a) * (0.040 + out) + 0.004, z)) for a in (math.radians(-90 + 36 * i) for i in range(6))])
    # Open towards the pages, where nobody sees it.
    faces = part.loft(rows, closed=False)
    part.paint(WORN)
    for row in (rows[0], list(reversed(rows[-1]))):
        faces.append([part.bm.faces.new([part.bm.verts.new(point) for point in row])])
    metal = part.slot(bronze)
    for row in (faces[0], *faces[-3:]):
        for face in row:
            face.material_index = metal
    return part


def pages(paper):
    """The block. Its layers are painted, and its fore-edge is hollow as in a rounded book."""
    half, columns = HALF - BOARD + 0.001, 7
    low, high, front = BOTTOM + 0.014, TOP - 0.014, FORE_EDGE + 0.018
    part = Part(paper)
    _, layer = part._layers()
    rows = []
    for y, z in ((SPINE, low), (None, low), (None, high), (SPINE, high)):
        row = []
        for index in range(columns):
            u = 2 * index / (columns - 1) - 1
            shade = 0.62 if index % 2 else 1.0
            vert = part.bm.verts.new((u * half, front + 0.016 * (1 - u * u) if y is None else y, z))
            vert[layer] = (shade, shade * 0.96, shade * 0.88, 1)
            row.append(vert)
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for i in range(columns - 1):
            part.bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    return part


def ribbon(paper):
    """Marks the place in the argument."""
    part = Part(paper)
    path = [(0.012, -0.120, TOP - 0.016), (0.014, -0.150, TOP + 0.012), (0.020, -0.200, TOP + 0.016), (0.030, -0.262, TOP - 0.002), (0.034, -0.300, TOP + 0.010)]
    part.bar(path, [[(-w, -0.002), (w, -0.002), (w, 0.002), (-w, 0.002)] for w in (0.012, 0.013, 0.014, 0.015, 0.017)])
    return part.paint(BLUE)


def strap(leather, bronze):
    """Closes the book around the fore-edge."""
    part = None
    for share in (0.27, 0.73):
        z = BOTTOM + (TOP - BOTTOM) * share
        out = HALF + 0.005
        path = [(-out, FORE_EDGE + 0.066, z), (-out, FORE_EDGE - 0.002, z), (-out * 0.72, FORE_EDGE - 0.011, z), (out * 0.72, FORE_EDGE - 0.011, z), (out, FORE_EDGE - 0.002, z), (out, FORE_EDGE + 0.066, z)]
        band = Part(leather)
        band.bar(path, [[(-0.017, -0.003), (0.017, -0.003), (0.017, 0.003), (-0.017, 0.003)]] * 6, side=(0, 0, 1), caps=(False, False))
        band.paint((0.55, 0.47, 0.42))
        buckle = slab(bronze, (out - 0.002, FORE_EDGE + 0.030, z - 0.024), (out + 0.007, FORE_EDGE + 0.060, z + 0.024))
        band.join(buckle)
        part = part.join(band) if part else band
    return part


def handle(leather, bronze):
    """Wound with a flat cord, whose turns climb to one side."""
    part = Part(leather)
    turns, sides, rings = 5, 7, []
    for index in range(turns * 2 + 1):
        t = index / (turns * 2)
        radius = (0.0210 + 0.0040 * math.sin(math.pi * t)) * (0.84 if index % 2 == 0 else 1.0)
        rings.append([p + Vector((0, 0, p.x * 0.3)) for p in ring((0, 0, -GRIP + 2 * GRIP * t), radius, radius * 0.9, sides)])
    part.loft(rings, caps=(False, False))
    _, layer = part._layers()
    part.bm.verts.ensure_lookup_table()
    for index, vert in enumerate(part.bm.verts):
        vert[layer] = (*[0.42 if (index // sides) % 2 == 0 else 0.85] * 3, 1)
    metal = Part(bronze)
    metal.loft([ring((0, 0, z), r, r * 0.92, 8) for z, r in ((GRIP - 0.006, 0.024), (GRIP + 0.002, 0.031), (BOTTOM + 0.002, 0.040))], caps=(False, False))
    end = Part(bronze)
    end.loft([ring((0, 0, -GRIP + z), r, r, 8) for z, r in ((-0.040, 0.014), (-0.030, 0.031), (-0.014, 0.034), (0.002, 0.022))])
    return part.join(metal).join(end)


def build():
    root = scene.add("weapon-philosophical-tome")
    leather, paper, bronze = preset("leather"), preset("linen"), preset("bronze")
    binding = spine(leather, bronze).join(strap(leather, bronze))
    front = cover(leather).join(boss(bronze))
    for y, side in ((FORE_EDGE, 1), (SPINE, -1)):
        for z, up in ((BOTTOM, 1), (TOP, -1)):
            if side > 0:
                front.join(fitting(bronze, y, z, side, up))
    back = front.copy().move(Matrix.Diagonal((-1, 1, 1, 1)))
    scene.add("covers", front.join(back).join(binding).mesh("covers", smooth_angle=34), parent=root)
    scene.add("pages", pages(paper).join(ribbon(paper)).mesh("pages", smooth_angle=20), parent=root)
    scene.add("grip", handle(leather, bronze).mesh("grip", smooth_angle=30), parent=root)
    finish.paint(reach=0.07, strength=0.8, edges=0.8)
