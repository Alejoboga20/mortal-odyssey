"""GR-08: a neck amphora with a painted band. Stands on the ground at the origin; the handles are
at the sides (X)."""

import math

from mathutils import Vector

from pipeline import finish, scene
from pipeline.materials import preset
from pipeline.shapes import Part, bump, ring, smoothstep

SIDES = 16

# Height, radius. Three turned pieces that sink into each other, so that each has the points where its
# curve needs them.
FOOT = ((0.000, 0.069), (0.020, 0.077), (0.052, 0.040))
BODY = (
    (0.040, 0.046),
    (0.088, 0.090),
    (0.175, 0.145),
    (0.262, 0.181),
    (0.335, 0.189),
    (0.388, 0.176),
    (0.429, 0.145),
    (0.456, 0.102),
    (0.480, 0.054),
)
# The mouth goes back down inside, which gives the lip its thickness.
NECK = ((0.462, 0.064), (0.572, 0.050), (0.594, 0.082), (0.618, 0.087), (0.622, 0.067), (0.575, 0.040))
# Rows of the body, counted from below.
STEM_ROW, RAYS_ROW, BAND_ROW, TONGUES_ROW, THROAT_ROW = 0, 1, 3, 6, 7


def cut(part, faces, dark, *, up):
    """Paints a row of triangles that point up, or down: two faces make one."""
    for index, face in enumerate(faces):
        a, b, c, d = face.verts
        part.bm.faces.remove(face)
        if up:
            painted, plain = ((a, b, c), (a, c, d)) if index % 2 == 0 else ((a, b, d), (b, c, d))
        else:
            painted, plain = ((b, c, d), (a, b, d)) if index % 2 == 0 else ((a, c, d), (a, b, c))
        part.bm.faces.new(painted).material_index = dark
        part.bm.faces.new(plain).material_index = 0


def tongues(part, faces, dark):
    """Paints a narrow triangle that hangs from the upper edge of each face."""
    for face in faces:
        a, b, c, d = face.verts
        part.bm.faces.remove(face)
        tip = part.bm.verts.new((a.co + b.co) / 2)
        part.bm.faces.new((tip, c, d)).material_index = dark
        for plain in ((a, tip, d), (tip, b, c)):
            part.bm.faces.new(plain).material_index = 0


def fired(point):
    """Uneven firing: paler on the shoulder, redder below, and one side stood closer to the fire."""
    angle = math.atan2(point.y, point.x)
    light = 0.78 + 0.20 * smoothstep(0.05, 0.45, point.z) + 0.05 * math.sin(angle * 2 + 9 * point.z)
    flame = 0.16 * bump(angle, -1.9, 1.3) * bump(point.z, 0.20, 0.20)
    return (light * (1 - flame * 0.6), light * (1 - flame * 1.5), light * (1 - flame * 1.6))


def vessel(clay, slip):
    part = Part(clay)
    dark = part.slot(slip)
    foot = part.loft([ring((0, 0, z), r, r, 12) for z, r in FOOT], caps=(True, False))
    body = part.loft([ring((0, 0, z), r, r, SIDES) for z, r in BODY], caps=(False, False))
    neck = part.loft([ring((0, 0, z), r, r, SIDES) for z, r in NECK], caps=(False, True))
    for row in (*foot, body[STEM_ROW], body[BAND_ROW], body[THROAT_ROW], neck[1], neck[2], neck[3], neck[-1]):
        for face in row:
            face.material_index = dark
    # As on Greek vases: long rays grow from the foot, and tongues hang from the neck.
    cut(part, body[RAYS_ROW], dark, up=True)
    tongues(part, body[TONGUES_ROW], dark)
    return part


def handle(clay):
    """A strap that leaves the neck, rises, and falls to the shoulder in one round sweep."""
    a, b, c, d = (Vector(p) for p in ((0.040, 0, 0.540), (0.112, 0, 0.622), (0.196, 0, 0.520), (0.134, 0, 0.408)))
    part = Part(clay)
    path, sections = [], []
    for index in range(7):
        t = index / 6
        path.append(a * (1 - t) ** 3 + b * 3 * t * (1 - t) ** 2 + c * 3 * t * t * (1 - t) + d * t**3)
        # Pressed onto the vessel at both ends.
        width = 0.017 + 0.010 * (2 * t - 1) ** 4
        sections.append([(-width, -0.008), (width, -0.008), (width * 0.62, 0.009), (-width * 0.62, 0.009)])
    part.bar(path, sections, side=(0, 1, 0), caps=(False, False))
    return part


def build():
    root = scene.add("item-amphora")
    clay, slip = preset("terracotta"), preset("black-slip")
    right = handle(clay)
    left = right.mirrored()
    body = vessel(clay, slip).join(right).join(left).paint(fired)
    scene.add("vessel", body.mesh("vessel", smooth_angle=48), parent=root)
    finish.paint(reach=0.14, strength=0.8, ground=True, edges=0.5, above=0.10)
