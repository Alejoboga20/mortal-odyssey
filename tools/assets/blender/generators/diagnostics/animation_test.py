"""Technical test asset: one looping animation on a neutral shape. Not game art."""

import math

import bpy

from pipeline import meshes, scene
from pipeline.materials import material

FRAMES_PER_SECOND = 24
LAST_FRAME = 48


def build():
    grey = material("neutral-grey", "#9a9a9a")
    green = material("flat-green", "#5c9a6a")

    settings = bpy.context.scene
    settings.render.fps = FRAMES_PER_SECOND
    settings.frame_start = 0
    settings.frame_end = LAST_FRAME

    root = scene.add("animation-test")
    pedestal = meshes.cylinder("pedestal", 0.5, 0.1, segments=8, material=grey)
    scene.add("pedestal", pedestal, parent=root)
    block = scene.add("block", meshes.box("block", (0.4, 0.4, 0.4), green), parent=root)

    # The last frame equals the first, so the clip loops without a jump.
    for frame, height in ((0, 0.3), (LAST_FRAME // 2, 0.6), (LAST_FRAME, 0.3)):
        block.location.z = height
        block.keyframe_insert("location", index=2, frame=frame)
        block.rotation_euler.z = math.tau * frame / LAST_FRAME
        block.keyframe_insert("rotation_euler", index=2, frame=frame)

    action = block.animation_data.action
    action.name = "turn-and-bob"
    for curve in action.fcurves:
        if curve.data_path == "rotation_euler":
            for point in curve.keyframe_points:
                point.interpolation = "LINEAR"
    settings.frame_set(0)
