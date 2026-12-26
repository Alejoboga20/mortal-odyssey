"""Neutral renders of an exported GLB, on the CPU. For inspection only: this is neither the
game's lighting nor its look."""

import math

import bpy
from mathutils import Vector

from . import scene

FIELD_OF_VIEW = math.radians(30)

# From the model towards the camera, in Blender's axes. The front of an asset faces -Y.
VIEWS = {
    "perspective": Vector((0.75, -1.2, 0.6)),
    "front": Vector((0, -1, 0)),
    "side": Vector((1, 0, 0)),
    "rear": Vector((0, 1, 0)),
}


def _aim(obj, direction):
    """Point an object's -Z, where cameras and lights look, against the direction."""
    obj.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()


def _link(name, data):
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _light():
    world = bpy.data.worlds.new("preview")
    world.use_nodes = True
    background = world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (0.35, 0.35, 0.35, 1)
    background.inputs["Strength"].default_value = 1.0
    bpy.context.scene.world = world
    # Front, right and above, with soft shadows.
    sun = bpy.data.lights.new("preview-sun", "SUN")
    sun.energy = 2.5
    sun.angle = math.radians(10)
    _aim(_link("preview-sun", sun), Vector((0.9, -0.7, 1.2)))


def _configure(resolution, samples):
    settings = bpy.context.scene
    settings.render.engine = "CYCLES"
    settings.cycles.device = "CPU"
    settings.cycles.samples = samples
    settings.cycles.seed = 0
    settings.cycles.use_denoising = True
    settings.render.resolution_x = resolution
    settings.render.resolution_y = resolution
    settings.render.resolution_percentage = 100
    settings.render.image_settings.file_format = "PNG"
    settings.render.image_settings.color_mode = "RGB"
    settings.render.image_settings.compression = 100
    settings.view_settings.view_transform = "Standard"
    # No date, host name or file path inside the images.
    for name in dir(settings.render):
        if name.startswith("use_stamp"):
            setattr(settings.render, name, False)


def render(glb, views, resolution, samples):
    """views maps the name of a view to the file to write."""
    scene.reset()
    bpy.ops.import_scene.gltf(filepath=glb)
    low, high = scene.bounds(bpy.context.scene.objects)
    centre = (low + high) / 2
    radius = max((high - low).length / 2, 1e-4)

    _light()
    _configure(resolution, samples)
    camera = bpy.data.cameras.new("preview-camera")
    camera.angle = FIELD_OF_VIEW
    distance = radius / math.sin(FIELD_OF_VIEW / 2) * 1.05
    camera.clip_start = distance / 100
    camera.clip_end = distance * 100
    camera_object = _link("preview-camera", camera)
    bpy.context.scene.camera = camera_object

    for view, path in views.items():
        direction = VIEWS[view].normalized()
        camera_object.location = centre + direction * distance
        _aim(camera_object, direction)
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
