"""Supports GR-01: the hoplite's bowl-shaped shield. The origin is where the left hand holds it:
the grip runs up (+Z), the face looks forward (-Y), and the forearm lies behind it towards +X."""

import math

from mathutils import Matrix

from pipeline import finish, scene
from pipeline.materials import preset
from pipeline.shapes import Part, ring

SIDES = 32
# The middle of the shield lies before the wrist, not before the fist.
CENTRE = (0.10, -0.062, 0)
# Factors that turn the red into the brown of hide, and of darker straps.
HIDE, STRAP = (0.62, 0.85, 0.75), (0.36, 0.62, 0.55)

# Radius, height of the front, from behind the rim to the middle of the boss.
FRONT = (
    (0.398, -0.014),
    (0.412, 0.000),
    (0.412, 0.018),
    (0.400, 0.030),
    (0.368, 0.031),
    (0.354, 0.018),
    (0.318, 0.042),
    (0.150, 0.107),
    (0.108, 0.117),
    (0.100, 0.130),
    (0.078, 0.137),
    (0.036, 0.158),
)
BACK = ((0.398, -0.014), (0.356, -0.004), (0.300, 0.030), (0.170, 0.078))
FIELD_ROW, RAYS_ROW, SUN_ROW = 5, 6, 7


def bowl(bronze, red, ivory):
    """A bronze rim and boss, and between them a painted sun with sixteen rays."""
    front = Part(bronze)
    rows = front.loft([ring((0, 0, h), r, r, SIDES) for r, h in FRONT], caps=(False, True))
    field, sun = front.slot(red), front.slot(ivory)
    for face in rows[FIELD_ROW]:
        face.material_index = field
    for face in rows[SUN_ROW]:
        face.material_index = sun
    # Two neighbouring faces make one ray, whose point is on the outer ring.
    for index, face in enumerate(rows[RAYS_ROW]):
        a, b, c, d = face.verts
        front.bm.faces.remove(face)
        ray, rest = ((a, c, d), (a, b, c)) if index % 2 else ((b, c, d), (a, b, d))
        front.bm.faces.new(ray).material_index = sun
        front.bm.faces.new(rest).material_index = field

    # Inside, dark red leather. Paint keeps it from needing a material of its own.
    back = Part(red)
    back.loft([ring((0, 0, h), r, r, SIDES) for r, h in BACK], caps=(False, True))
    for face in back.bm.faces:
        face.normal_flip()
    back.paint(HIDE)
    # Drawn facing up, turned to face forward.
    return front.join(back).move(Matrix.Rotation(math.pi / 2, 4, "X"))


def strap(material, x, reach, width, bulge):
    """A loop on the back, from top to bottom."""
    path = [(x, 0.0, -reach), (x, bulge * 0.8, -reach * 0.72), (x, bulge, 0), (x, bulge * 0.8, reach * 0.72), (x, 0.0, reach)]
    section = [(-width, -0.005), (width, -0.005), (width, 0.005), (-width, 0.005)]
    part = Part(material)
    part.bar(path, [section] * len(path), caps=(False, False))
    return part.paint(STRAP)


def build():
    root = scene.add("shield-round-bronze")
    bronze, red, ivory = preset("bronze"), preset("soldier-red"), preset("linen")
    shell = bowl(bronze, red, ivory)
    # Drawn from the middle of the shield, whose back is a hollow. The hand and the forearm are
    # behind it, at y = -CENTRE.y. One loop goes around the forearm, the other is the grip.
    hollow = Matrix.Translation((0, -0.066, 0))
    arm = -CENTRE[1]
    shell.join(strap(red, 0.06, 0.092, 0.030, 0.066 + arm + 0.070).move(hollow))
    shell.join(strap(red, -CENTRE[0], 0.105, 0.011, 0.066 + arm).move(hollow))
    grip = Part(red)
    grip.loft([ring((-CENTRE[0], arm, z), 0.016, 0.016, 6) for z in (-0.062, 0.062)])
    shell.join(grip.paint(STRAP))
    shell.move(Matrix.Translation(CENTRE))
    scene.add("shield", shell.mesh("shield", smooth_angle=26), parent=root)
    finish.paint(reach=0.09, strength=0.8, edges=0.9)
