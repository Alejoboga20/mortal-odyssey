"""Supports GR-01: a thrusting spear, as an alternative to the xiphos. Same axes as every weapon:
the origin is the middle of the grip, the point is up (+Z), the flats face front and back."""

from mathutils import Vector

from pipeline import finish, scene
from pipeline.materials import preset
from pipeline.shapes import Part, ring

BUTT = -0.80
HEAD = 1.02

# Height above the socket, half width, half thickness.
LEAF = ((0.075, 0.013, 0.012), (0.115, 0.034, 0.010), (0.155, 0.040, 0.009), (0.235, 0.024, 0.007))


def build():
    root = scene.add("weapon-hoplite-spear")
    wood, bronze, leather = preset("dark-wood"), preset("bronze-polished"), preset("soldier-leather")

    shaft = Part(wood)
    shaft.loft([ring((0, 0, z), r, r, 8) for z, r in ((BUTT, 0.0145), (0, 0.0165), (HEAD, 0.0135))])
    scene.add("shaft", shaft.mesh("shaft", smooth_angle=50), parent=root)

    wrap = Part(leather)
    wrap.loft(
        [
            ring((0, 0, -0.10 + 0.02 * i), r, r, 8)
            for i, r in enumerate((0.0175, 0.0205, 0.018, 0.021, 0.0185, 0.0215, 0.0185, 0.021, 0.018, 0.0205, 0.0175))
        ],
        caps=(False, False),
    )
    scene.add("grip", wrap.mesh("grip", smooth_angle=50), parent=root)

    metal = Part(bronze)
    metal.loft([ring((0, 0, HEAD + z), r, r, 8) for z, r in ((-0.05, 0.019), (-0.03, 0.021), (0.08, 0.012))])
    rows = [
        [
            Vector((x, y, HEAD + z))
            for x, y in ((0, -t), (w, 0), (0, t), (-w, 0))
        ]
        for z, w, t in LEAF
    ]
    leaf = Part(bronze)
    leaf.loft(rows, caps=(True, False))
    tip = leaf.bm.verts.new((0, 0, HEAD + 0.315))
    leaf.bm.verts.ensure_lookup_table()
    last = leaf.bm.verts[-5:-1]
    for i in range(4):
        leaf.bm.faces.new((last[i], last[(i + 1) % 4], tip))
    # The spike at the other end.
    spike = Part(bronze)
    spike.loft(
        [
            ring((0, 0, BUTT + z), r, r, 8)
            for z, r in ((-0.10, 0.003), (-0.02, 0.018), (0.0, 0.021), (0.06, 0.019))
        ]
    )
    metal.join(leaf).join(spike)
    scene.add("fittings", metal.mesh("fittings", smooth_angle=30), parent=root)
    finish.paint(reach=0.05, strength=0.8, edges=0.8)
