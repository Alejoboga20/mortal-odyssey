"""Technical test asset: several primitives, materials and shadings. Not game art."""

from pipeline import meshes, scene
from pipeline.materials import material


def build():
    grey = material("neutral-grey", "#9a9a9a")
    blue = material("flat-blue", "#4878b0")
    orange = material("smooth-orange", "#d08040", roughness=0.4)
    marker = material("front-marker", "#c03030")

    root = scene.add("geometry-test")
    scene.add("slab", meshes.box("slab", (2.0, 1.2, 0.1), grey), parent=root)

    # One mesh with two materials.
    cube = meshes.box("cube", (0.5, 0.5, 0.5), blue)
    meshes.assign_material(cube, grey, lambda normal, _: normal.z > 0.5)
    scene.add("cube", cube, parent=root, location=(-0.6, 0.15, 0.1))

    cone = meshes.cylinder("cone", 0.3, 0.8, top_radius=0, segments=8, material=blue)
    scene.add("cone", cone, parent=root, location=(0, 0.15, 0.1))

    ball = meshes.icosphere("ball", 0.28, subdivisions=2, material=orange, smooth=True)
    scene.add("ball", ball, parent=root, location=(0.6, 0.15, 0.38))

    # Shows, and lets tests check, which side is the front.
    arrow = meshes.cylinder("front-marker", 0.12, 0.25, top_radius=0, segments=4, material=marker)
    scene.add("front-marker", arrow, parent=root, location=(0, -0.45, 0.22), rotation=(1.5707963268, 0, 0))
