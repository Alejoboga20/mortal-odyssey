"""Bodies sculpted as one surface: muscles are soft shapes that blend, and the result becomes a mesh with
few triangles. For anatomy that lofts cannot join well, such as creatures. See shapes.py for the rest.

A Field answers how far points are from the surface, negative inside. Everything is computed on fixed
grids with NumPy, which Blender includes, so the same field always gives the same mesh.
"""

import math

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Vector

from .shapes import Part


def ellipsoid(centre, radii, turn=(0, 0, 0)):
    """turn is in degrees around x, y and z."""
    centre, radii = np.array(centre, float), np.array(radii, float)
    rotation = np.array(Euler([math.radians(each) for each in turn]).to_matrix())

    def distance(points):
        local = (points - centre) @ rotation
        near = np.linalg.norm(local / radii, axis=1)
        slope = np.linalg.norm(local / radii**2, axis=1)
        return near * (near - 1) / np.maximum(slope, 1e-9)

    return distance


def limb(start, end, start_radius, end_radius):
    """A capsule whose radius changes from one end to the other."""
    start, end = np.array(start, float), np.array(end, float)
    axis = end - start

    def distance(points):
        along = np.clip((points - start) @ axis / (axis @ axis), 0, 1)
        nearest = start + along[:, None] * axis
        return np.linalg.norm(points - nearest, axis=1) - (start_radius + (end_radius - start_radius) * along)

    return distance


def _blend(a, b, softness):
    if softness <= 0:
        return np.minimum(a, b)
    near = np.maximum(softness - np.abs(a - b), 0) / softness
    return np.minimum(a, b) - near * near * softness / 4


class Field:
    """Shapes that are added or cut, in order. With mirror, shapes at +X also exist at -X."""

    def __init__(self, *, mirror=True):
        self.mirror = mirror
        self.steps = []

    def add(self, shape, softness=0.05):
        self.steps.append((1, shape, softness))
        return self

    def cut(self, shape, softness=0.03):
        self.steps.append((-1, shape, softness))
        return self

    def __call__(self, points):
        points = np.asarray(points, float)
        if self.mirror:
            points = np.column_stack((np.abs(points[:, 0]), points[:, 1], points[:, 2]))
        result = None
        for sign, shape, softness in self.steps:
            distance = shape(points)
            if result is None:
                result = distance
            elif sign > 0:
                result = _blend(result, distance, softness)
            else:
                result = -_blend(-result, distance, softness)
        return result

    def normals(self, points, step=1e-3):
        points = np.asarray(points, float)
        slopes = [self(points + step * axis) - self(points - step * axis) for axis in np.eye(3)]
        found = np.column_stack(slopes)
        return found / np.maximum(np.linalg.norm(found, axis=1), 1e-12)[:, None]

    def hollow(self, points, reach):
        """Per point: above 0 in creases, below 0 on bulges."""
        points = np.asarray(points, float)
        return 1 - self(points + self.normals(points) * reach) / reach

    def moved(self, matrix):
        return Moved(self, matrix)

    def hit(self, origin, direction, limit=3.0):
        """Where a ray from outside meets the surface, or None."""
        origin, direction = Vector(origin), Vector(direction).normalized()
        travelled = 0.0
        while travelled < limit:
            point = origin + direction * travelled
            distance = float(self(np.array([point]))[0])
            if distance < 5e-4:
                return point
            travelled += distance * 0.8
        return None


class Moved:
    """A field in other axes. The matrix leads from its axes to those of the result."""

    hit = Field.hit

    def __init__(self, field, matrix):
        self.field, self.rotation, self.origin = field, np.array(matrix.to_3x3()), np.array(matrix.translation)

    def local(self, points):
        return (np.asarray(points, float) - self.origin) @ self.rotation

    def __call__(self, points):
        return self.field(self.local(points))

    def normals(self, points):
        return self.field.normals(self.local(points)) @ self.rotation.T

    def hollow(self, points, reach):
        return self.field.hollow(self.local(points), reach)


def surface(field, low, high, cell):
    """Surface nets: vertices and quads. With a mirrored field only the half at +X, whose open border is
    exactly at x = 0."""
    low, high = np.array(low, float), np.array(high, float)
    if field.mirror:
        low[0] = -cell / 2
    counts = np.ceil((high - low) / cell).astype(int) + 1
    axes = [low[i] + cell * np.arange(counts[i]) for i in range(3)]
    grid = np.stack(np.meshgrid(*axes, indexing="ij"), axis=-1).reshape(-1, 3)
    values = np.concatenate([field(part) for part in np.array_split(grid, max(1, len(grid) // 200_000))]).reshape(counts)
    inside = values < 0

    shape = tuple(counts - 1)
    corners = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    part = lambda array, c: array[tuple(slice(c[a], c[a] + shape[a]) for a in range(3))]
    total = np.zeros((*shape, 3))
    hits = np.zeros(shape, int)
    for a in corners:
        for axis in range(3):
            if a[axis]:
                continue
            b = tuple(1 if i == axis else a[i] for i in range(3))
            va, vb = part(values, a), part(values, b)
            crosses = part(inside, a) != part(inside, b)
            share = np.where(crosses, va / np.where(crosses, va - vb, 1), 0)
            place = np.zeros((*shape, 3))
            place[...] = a
            place[..., axis] += share
            total += np.where(crosses[..., None], place, 0)
            hits += crosses
    active = hits > 0
    cells = np.argwhere(active)
    index = np.full(shape, -1)
    index[active] = np.arange(len(cells))
    points = low + (cells + total[active] / hits[active][:, None]) * cell

    quads = []
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        first = tuple(slice(0, -1) if i == axis else slice(None) for i in range(3))
        second = tuple(slice(1, None) if i == axis else slice(None) for i in range(3))
        for edge in np.argwhere(inside[first] != inside[second]):
            if not (1 <= edge[u] < counts[u] - 1 and 1 <= edge[v] < counts[v] - 1):
                continue
            around = []
            for du, dv in ((-1, -1), (0, -1), (0, 0), (-1, 0)):
                at = edge.copy()
                at[u] += du
                at[v] += dv
                around.append(index[tuple(at)])
            quads.append(around if inside[tuple(edge)] else around[::-1])

    # The average of crossings rounds everything off. This puts the vertices back on the surface.
    middle = cells[:, 0] == 0 if field.mirror else np.zeros(len(cells), bool)
    for _ in range(4):
        points -= field.normals(points) * np.clip(field(points), -cell, cell)[:, None]
        points[middle, 0] = 0
    return points, quads


def sculpt(field, material, low, high, cell, triangles):
    """A Part of about that many triangles, most of them where the surface bends."""
    points, quads = surface(field, low, high, cell)
    mesh = bpy.data.meshes.new("sculpt")
    mesh.from_pydata([tuple(point) for point in points], [], quads)
    obj = bpy.data.objects.new("sculpt", mesh)
    bpy.context.scene.collection.objects.link(obj)
    modifier = obj.modifiers.new("fewer", "DECIMATE")
    modifier.use_collapse_triangulate = True
    modifier.ratio = min(1.0, triangles / (2 if field.mirror else 1) / (2 * len(quads)))
    bpy.context.view_layer.update()
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    small = evaluated.to_mesh()
    part = Part(material)
    vertices = [part.bm.verts.new(vertex.co) for vertex in small.vertices]
    for polygon in small.polygons:
        part.bm.faces.new([vertices[i] for i in polygon.vertices])
    evaluated.to_mesh_clear()
    bpy.data.objects.remove(obj)
    bpy.data.meshes.remove(mesh)
    if field.mirror:
        for edge in part.bm.edges:
            if len(edge.link_faces) == 1 and max(vertex.co.x for vertex in edge.verts) < cell:
                for vertex in edge.verts:
                    vertex.co.x = 0
        part.join(part.mirrored())
        bmesh.ops.remove_doubles(part.bm, verts=part.bm.verts, dist=1e-6)
    return part


def shade(obj, normals, *, share=1.0):
    """Gives vertices the normals of the sculpted form, so that few triangles look as smooth as it. normals has
    a direction or None per vertex; without one, a corner keeps the normal it has."""
    mesh = obj.data
    result = []
    for loop, corner in zip(mesh.loops, mesh.corner_normals):
        wanted = normals[loop.vertex_index]
        own = corner.vector.copy()
        result.append(own if wanted is None else own.lerp(Vector(wanted), share).normalized())
    mesh.normals_split_custom_set(result)


def tint(part, colors):
    """Like Part.paint, for all vertices at once: colors(points) gives an RGB factor per point."""
    _, layer = part._layers()
    vertices = list(part.bm.verts)
    for vertex, color in zip(vertices, colors(np.array([vertex.co for vertex in vertices]))):
        vertex[layer] = (*(float(each) for each in color), 1)
    return part


def weigh(part, weights):
    """Like Part.weigh, for all vertices at once: weights(points) gives an array per bone."""
    found = weights(np.array([vertex.co for vertex in part.bm.verts]))
    each = iter([{name: float(values[i]) for name, values in found.items()} for i in range(len(part.bm.verts))])
    return part.weigh(lambda _: next(each))


def fade(low, high, values):
    """shapes.smoothstep for arrays. low may be the higher one."""
    share = np.clip((values - low) / (high - low), 0, 1)
    return share * share * (3 - 2 * share)
