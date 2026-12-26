"""Technical test asset: hierarchy, scale and ground placement of a static model. It is a
plain column, not a precedent for the game's architecture."""

from pipeline import meshes, scene
from pipeline.materials import material


def build():
    light = material("light-stone", "#cfcac0")
    dark = material("dark-stone", "#a39d92")

    root = scene.add("column")

    base = scene.add("base", parent=root)
    scene.add("plinth", meshes.box("plinth", (0.9, 0.9, 0.15), dark), parent=base)
    torus = meshes.cylinder("base-ring", 0.42, 0.12, top_radius=0.36, segments=12, material=light)
    scene.add("base-ring", torus, parent=base, location=(0, 0, 0.15))

    shaft = meshes.cylinder("shaft", 0.33, 2.3, top_radius=0.27, segments=12, material=light)
    scene.add("shaft", shaft, parent=root, location=(0, 0, 0.27))

    capital = scene.add("capital", parent=root, location=(0, 0, 2.57))
    flare = meshes.cylinder("capital-ring", 0.27, 0.18, top_radius=0.42, segments=12, material=light)
    scene.add("capital-ring", flare, parent=capital)
    scene.add(
        "abacus",
        meshes.box("abacus", (0.9, 0.9, 0.15), dark),
        parent=capital,
        location=(0, 0, 0.18),
    )
