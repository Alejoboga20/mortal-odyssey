"""Primitive meshes with real sizes in metres. Unless stated otherwise the origin is at the
centre of the bottom face, so an object stands on whatever its location is."""

import bmesh
import bpy
from mathutils import Matrix, Vector


def _finish(name, geometry, material, smooth):
    mesh = bpy.data.meshes.new(name)
    geometry.to_mesh(mesh)
    geometry.free()
    if material is not None:
        mesh.materials.append(material)
    if smooth:
        mesh.shade_smooth()
    else:
        mesh.shade_flat()
    return mesh


def box(name, size, material=None):
    width, depth, height = size
    geometry = bmesh.new()
    bmesh.ops.create_cube(
        geometry,
        size=1,
        matrix=Matrix.Translation((0, 0, height / 2))
        @ Matrix.Diagonal((width, depth, height, 1)),
    )
    return _finish(name, geometry, material, False)


def cylinder(name, bottom_radius, height, *, top_radius=None, segments=12, material=None, smooth=False):
    """A cylinder, a truncated cone, or a cone when top_radius is 0."""
    geometry = bmesh.new()
    bmesh.ops.create_cone(
        geometry,
        cap_ends=True,
        segments=segments,
        radius1=bottom_radius,
        radius2=bottom_radius if top_radius is None else top_radius,
        depth=height,
        matrix=Matrix.Translation((0, 0, height / 2)),
    )
    return _finish(name, geometry, material, smooth)


def icosphere(name, radius, *, subdivisions=1, material=None, smooth=False):
    """Centred on its origin."""
    geometry = bmesh.new()
    bmesh.ops.create_icosphere(geometry, subdivisions=subdivisions, radius=radius)
    return _finish(name, geometry, material, smooth)


def assign_material(mesh, material, is_selected):
    """Give a second material to the faces for which is_selected(normal, centre) is true."""
    mesh.materials.append(material)
    index = len(mesh.materials) - 1
    for polygon in mesh.polygons:
        if is_selected(Vector(polygon.normal), Vector(polygon.center)):
            polygon.material_index = index
