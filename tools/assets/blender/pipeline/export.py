"""Statistics, .blend files and GLB export."""

import bpy

from . import scene


def statistics():
    """Counts in Blender's terms, with modifiers applied. Exported counts differ: glTF splits
    vertices where normals, UVs or materials change."""
    objects = scene.asset_objects()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    totals = {"objectCount": len(objects), "vertexCount": 0, "polygonCount": 0, "triangleCount": 0}
    materials = set()
    for obj in objects:
        if obj.type != "MESH":
            continue
        mesh = obj.evaluated_get(depsgraph).data
        mesh.calc_loop_triangles()
        totals["vertexCount"] += len(mesh.vertices)
        totals["polygonCount"] += len(mesh.polygons)
        totals["triangleCount"] += len(mesh.loop_triangles)
        materials.update(slot.material.name for slot in obj.material_slots if slot.material)
    return {**totals, "materialCount": len(materials)}


def check_conventions():
    for obj in scene.asset_objects():
        if any(abs(component - 1) > 1e-6 for component in obj.scale):
            raise RuntimeError(f'"{obj.name}" has a scale of {tuple(obj.scale)}. Apply it to the mesh')


def save_blend(path):
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)


def export_glb(path):
    """Export the asset collection only, so no camera, light or helper is included.

    The exporter converts Blender's Z up to glTF's Y up. Nothing else may convert again.
    """
    exported = set(scene.asset_objects())
    # Objects created since the last update are not in the view layer yet, and would be left out.
    bpy.context.view_layer.update()
    for obj in bpy.context.view_layer.objects:
        obj.select_set(obj in exported)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_cameras=False,
        export_lights=False,
        export_animations=True,
        # One clip per action, named after it.
        export_animation_mode="ACTIONS",
    )
