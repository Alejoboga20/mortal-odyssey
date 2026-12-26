"""Scene set-up and object hierarchy."""

import bpy
from mathutils import Vector

# Only what is inside this collection is exported.
ASSET_COLLECTION = "asset"


def reset():
    """Start from an empty scene in metres, with an empty asset collection."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.collection.children.link(bpy.data.collections.new(ASSET_COLLECTION))


def asset_objects():
    collection = bpy.data.collections.get(ASSET_COLLECTION)
    if collection is None or not collection.all_objects:
        raise RuntimeError(f'The scene has no objects in a collection named "{ASSET_COLLECTION}"')
    return list(collection.all_objects)


def add(name, data=None, *, parent=None, location=(0, 0, 0), rotation=(0, 0, 0)):
    """Add an object to the asset. Without data it is an empty, useful to group others.

    There is no scale on purpose: give the mesh its real size, so that exported nodes have a
    scale of 1.
    """
    obj = bpy.data.objects.new(name, data)
    if obj.name != name:
        raise ValueError(f'Duplicate object name "{name}"')
    obj.parent = parent
    obj.location = location
    obj.rotation_euler = rotation
    bpy.data.collections[ASSET_COLLECTION].objects.link(obj)
    return obj


def bounds(objects):
    """World-space (minimum, maximum) of the evaluated meshes."""
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    points = []
    for obj in objects:
        if obj.type != "MESH":
            continue
        evaluated = obj.evaluated_get(depsgraph)
        points.extend(evaluated.matrix_world @ v.co for v in evaluated.data.vertices)
    if not points:
        raise RuntimeError("There is no geometry")
    return (
        Vector(min(p[axis] for p in points) for axis in range(3)),
        Vector(max(p[axis] for p in points) for axis in range(3)),
    )
