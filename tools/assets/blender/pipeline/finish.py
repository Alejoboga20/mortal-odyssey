"""Finishes a model as miniatures are painted, through vertex colors: a dark wash in recesses, light
on sharp edges, and a little more light from above.

It is part of the model, needs no texture, and works with any light. Rays go in fixed
directions, so the result is the same every time.
"""

import math

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from . import scene
from .materials import HEADROOM, use_vertex_colors
from .shapes import COLOR_LAYER, smoothstep

RAYS = 64
# Presets whose color comes from the vertices alone.
UNLIT = {"painted-ground"}


def _directions():
    golden = math.pi * (3 - math.sqrt(5))
    for index in range(RAYS):
        z = 1 - (index + 0.5) * 2 / RAYS
        radius = math.sqrt(1 - z * z)
        yield Vector((math.cos(golden * index) * radius, math.sin(golden * index) * radius, z))


def _edge_light(mesh, low=32, high=62):
    """For each vertex 0 to 1: how sharp its sharpest convex edge is, in degrees between faces.
    Faces that only touch do not count, so weld parts that belong together."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    result = []
    for vertex in bm.verts:
        sharpest = max((edge.calc_face_angle_signed(0) for edge in vertex.link_edges if len(edge.link_faces) == 2), default=0)
        result.append(smoothstep(low, high, math.degrees(sharpest)))
    bm.free()
    return result


def paint(*, reach, strength=0.75, tint=(0.75, 0.6, 0.5), ground=False, edges=0.0, above=0.0, only=None):
    """reach is the distance beyond which nothing darkens. strength 1 makes a fully enclosed
    vertex tint-coloured black. ground adds a floor at height 0. edges, from 0 to 1, uses up the
    headroom of the materials on sharp edges. above darkens what faces down by that share. only names
    the objects to paint; the others still cast shade on them."""
    bpy.context.view_layer.update()
    vertices, polygons = [], []
    targets = [obj for obj in scene.asset_objects() if obj.type == "MESH"]
    for obj in targets:
        offset = len(vertices)
        vertices.extend(obj.matrix_world @ vertex.co for vertex in obj.data.vertices)
        polygons.extend([offset + i for i in polygon.vertices] for polygon in obj.data.polygons)
    if ground:
        offset = len(vertices)
        vertices.extend(Vector((x, y, 0)) for x, y in ((-9, -9), (9, -9), (9, 9), (-9, 9)))
        polygons.append([offset, offset + 1, offset + 2, offset + 3])
    tree = BVHTree.FromPolygons(vertices, polygons)
    directions = list(_directions())

    for obj in targets if only is None else only:
        colors = obj.data.color_attributes.get(COLOR_LAYER)
        if colors is None:
            continue
        rotation = obj.matrix_world.to_3x3()
        lights = _edge_light(obj.data) if edges else None
        # Materials of the ground are white and have no headroom: see materials.preset.
        neutral = 1.0 if all(each.name in UNLIT for each in obj.data.materials) else 1 / HEADROOM
        for vertex in obj.data.vertices:
            normal = (rotation @ vertex.normal).normalized()
            origin = obj.matrix_world @ vertex.co + normal * reach * 0.02
            total = hidden = 0.0
            for direction in directions:
                facing = direction.dot(normal)
                if facing <= 0.05:
                    continue
                total += facing
                _, _, _, distance = tree.ray_cast(origin, direction, reach)
                if distance is not None:
                    hidden += facing * (1 - distance / reach)
            # Steps of 1/64 hide the last bits, which may differ between processors.
            amount = round(64 * hidden / total) / 64 * strength if total else 0.0
            light = neutral * (1 - above * (1 - normal.z) / 2)
            if lights:
                light *= 1 + (HEADROOM - 1) * edges * lights[vertex.index]
            color = colors.data[vertex.index]
            color.color = (
                *(
                    min(1.0, channel * light) * (1 - amount) * (1 - amount * (1 - warm))
                    for channel, warm in zip(color.color[:3], tint)
                ),
                1,
            )
        obj.data.color_attributes.active_color = colors
        for each in obj.data.materials:
            use_vertex_colors(each, COLOR_LAYER)
