"""GR-04: one cypress tree, as it stands on the forest tiles. The origin is where the trunk meets the ground.

Parameters: seed decides about every detail. The others are those of vegetation.cypress_tree.
"""

import random

from mathutils import Vector

from pipeline import finish, scene
from pipeline.materials import preset
from pipeline.shapes import Part
from pipeline.vegetation import cypress_tree


def build(seed=1, **shape):
    part = Part(preset("painted-ground"))
    cypress_tree(part, Vector(), random.Random(seed), **shape)
    # Roots that would vanish in the soil of a tile end at the ground here.
    for vert in part.bm.verts:
        vert.co.z = max(0.0, vert.co.z)
    root = scene.add("cypress-tree")
    scene.add("tree", part.mesh("tree", smooth_angle=0, weld=False), parent=root)
    finish.paint(reach=0.12, strength=0.8, ground=True)
