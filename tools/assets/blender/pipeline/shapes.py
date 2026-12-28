"""Shapes with designed profiles: lofts, bent bars, bevels, and painting on vertices.

A Part collects geometry before it becomes a mesh. Compared with meshes.py, which has plain
primitives, it can be bevelled, mirrored, joined, painted and weighted for a skeleton.
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Vector

COLOR_LAYER = "Color"


def ring(centre, radius_x, radius_y, count, *, power=2.0, start=0.0):
    """Horizontal superellipse: power 2 is an ellipse, higher is boxier. Begins at the front (-Y)
    and goes round towards +X."""
    points = []
    for index in range(count):
        angle = start + math.tau * index / count
        x, y = math.sin(angle), -math.cos(angle)
        points.append(
            Vector(centre)
            + Vector(
                (
                    math.copysign(abs(x) ** (2 / power), x) * radius_x,
                    math.copysign(abs(y) ** (2 / power), y) * radius_y,
                    0,
                )
            )
        )
    return points


def smoothstep(low, high, value):
    t = min(1.0, max(0.0, (value - low) / (high - low)))
    return t * t * (3 - 2 * t)


def bump(value, centre, width):
    """1 at the centre, falling smoothly to 0 at a distance of width."""
    t = abs(value - centre) / width
    return 0.0 if t >= 1 else (1 - t * t) ** 2


def interpolate(stops, value):
    """Piecewise linear through sorted (position, value) pairs. Values may be tuples."""
    if value <= stops[0][0]:
        return stops[0][1]
    for (p0, v0), (p1, v1) in zip(stops, stops[1:]):
        if value <= p1:
            t = (value - p0) / (p1 - p0)
            if isinstance(v0, tuple):
                return tuple(a + (b - a) * t for a, b in zip(v0, v1))
            return v0 + (v1 - v0) * t
    return stops[-1][1]


class Part:
    def __init__(self, material):
        self.bm = bmesh.new()
        self.materials = [material]
        self.groups = []

    # Building -------------------------------------------------------------------------------

    def slot(self, material):
        if material not in self.materials:
            self.materials.append(material)
        return self.materials.index(material)

    def loft(self, rings, *, closed=True, caps=(True, True), material=None):
        """Faces between consecutive rings of equally many points. Returns them, row by row."""
        index = 0 if material is None else self.slot(material)
        rows = [[self.bm.verts.new(point) for point in points] for points in rings]
        faces = []
        for low, high in zip(rows, rows[1:]):
            count = len(low)
            row = []
            for i in range(count if closed else count - 1):
                j = (i + 1) % count
                row.append(self.bm.faces.new((low[i], low[j], high[j], high[i])))
            faces.append(row)
        if closed and caps[0]:
            faces.append([self.bm.faces.new(list(reversed(rows[0])))])
        if closed and caps[1]:
            faces.append([self.bm.faces.new(rows[-1])])
        for row in faces:
            for face in row:
                face.material_index = index
        return faces

    def bar(self, path, sections, *, side=(1, 0, 0), material=None, caps=(True, True)):
        """Sweeps a cross-section along a path. sections has, per point of the path, a list of
        (sideways, outwards) offsets. side is the direction that stays sideways."""
        points = [Vector(point) for point in path]
        rings = []
        for index, point in enumerate(points):
            before = points[max(0, index - 1)]
            after = points[min(len(points) - 1, index + 1)]
            tangent = (after - before).normalized()
            across = Vector(side)
            across = (across - tangent * across.dot(tangent)).normalized()
            outwards = tangent.cross(across)
            rings.append([point + across * a + outwards * b for a, b in sections[index]])
        return self.loft(rings, material=material, caps=caps)

    def remove(self, faces):
        bmesh.ops.delete(self.bm, geom=list(faces), context="FACES")

    def thicken(self, thickness):
        """Turns an open surface into a shell. Positive goes inwards, against the normals."""
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        bmesh.ops.solidify(self.bm, geom=self.bm.faces, thickness=thickness)
        self._rebuild()

    def bevel(self, width, *, angle=35, segments=1, where=None, material=None):
        """Bevels edges sharper than an angle in degrees, optionally only where(middle) is true. With a
        material, the new faces become a border."""
        self.bm.normal_update()
        limit = math.radians(angle)
        edges = [
            edge
            for edge in self.bm.edges
            if len(edge.link_faces) == 2
            and edge.calc_face_angle(0) > limit
            and (where is None or where((edge.verts[0].co + edge.verts[1].co) / 2))
        ]
        if edges:
            bevelled = bmesh.ops.bevel(
                self.bm,
                geom=edges,
                offset=width,
                segments=segments,
                profile=0.7,
                affect="EDGES",
                clamp_overlap=True,
            )
            if material is not None:
                index = self.slot(material)
                for face in bevelled["faces"]:
                    face.material_index = index
            self._rebuild()
        return self

    def _rebuild(self):
        """Bevels and shells add edges and faces in an order that depends on memory addresses, but vertices in a
        fixed one. Without this, the same generator would give a different file each time."""
        self._layers()
        old, new = self.bm, bmesh.new()
        old.verts.index_update()
        faces = []
        for face in old.faces:
            corners = [vert.index for vert in face.verts]
            first = corners.index(min(corners))
            faces.append((corners[first:] + corners[:first], face.material_index))
        layers = old.verts.layers.deform.verify(), old.verts.layers.float_color[COLOR_LAYER]
        self.bm = new
        mine = self._layers()
        verts = []
        for vert in old.verts:
            copy = new.verts.new(vert.co)
            for group, weight in vert[layers[0]].items():
                copy[mine[0]][group] = weight
            copy[mine[1]] = vert[layers[1]]
            verts.append(copy)
        for corners, material_index in sorted(faces):
            new.faces.new([verts[i] for i in corners]).material_index = material_index
        old.free()

    def move(self, matrix):
        self.bm.transform(matrix)
        if matrix.determinant() < 0:
            bmesh.ops.reverse_faces(self.bm, faces=self.bm.faces)
        return self

    def join(self, other):
        """Adds another part, which is used up."""
        slots = [self.slot(material) for material in other.materials]
        for name in other.groups:
            if name not in self.groups:
                self.groups.append(name)
        mine, theirs = self._layers(), other._layers()
        copies = {}
        for vert in other.bm.verts:
            copy = copies[vert] = self.bm.verts.new(vert.co)
            for group, weight in vert[theirs[0]].items():
                copy[mine[0]][self.groups.index(other.groups[group])] = weight
            copy[mine[1]] = vert[theirs[1]]
        for face in other.bm.faces:
            copy = self.bm.faces.new([copies[vert] for vert in face.verts])
            copy.material_index = slots[face.material_index]
            copy.smooth = face.smooth
        other.bm.free()
        return self

    def copy(self):
        result = Part(self.materials[0])
        result.materials = list(self.materials)
        result.groups = list(self.groups)
        result.bm.free()
        result.bm = self.bm.copy()
        return result

    def mirrored(self):
        """A copy for the other side of the body. Weights change sides too: _l becomes _r."""
        swap = {"_l": "_r", "_r": "_l"}
        result = self.copy()
        result.move(Matrix.Diagonal((-1, 1, 1, 1)))
        result.groups = [name[:-2] + swap.get(name[-2:], name[-2:]) for name in self.groups]
        return result

    # Vertices -------------------------------------------------------------------------------

    def _layers(self):
        """The weight and color layers. Colors are stored as they are multiplied: linear."""
        deform = self.bm.verts.layers.deform.verify()
        color = self.bm.verts.layers.float_color.get(COLOR_LAYER)
        if color is None:
            color = self.bm.verts.layers.float_color.new(COLOR_LAYER)
            for vert in self.bm.verts:
                vert[color] = (1, 1, 1, 1)
            deform = self.bm.verts.layers.deform.verify()
        return deform, color

    def weigh(self, weights):
        """weights(position) gives {bone: weight}. At most four count, and they are normalized."""
        deform, _ = self._layers()
        for vert in self.bm.verts:
            found = weights(vert.co) if callable(weights) else weights
            strongest = sorted(found.items(), key=lambda each: -each[1])[:4]
            strongest = [(name, weight) for name, weight in strongest if weight > 0.01]
            total = sum(weight for _, weight in strongest)
            vert[deform].clear()
            for name, weight in strongest:
                if name not in self.groups:
                    self.groups.append(name)
                vert[deform][self.groups.index(name)] = weight / total
        return self

    def paint(self, color):
        """color(position) gives a linear RGB factor that multiplies the material's color."""
        _, layer = self._layers()
        for vert in self.bm.verts:
            vert[layer] = (*(color(vert.co) if callable(color) else color), 1)
        return self

    # Result ---------------------------------------------------------------------------------

    def mesh(self, name, *, smooth_angle=32, weld=True):
        """Smooth across edges flatter than smooth_angle, hard elsewhere. 0 gives facets.
        Without welding, faces that share no vertices keep a color each."""
        self._layers()
        if weld:
            bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-6)
        mesh = bpy.data.meshes.new(name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for material in self.materials:
            mesh.materials.append(material)
        if smooth_angle:
            mesh.shade_smooth()
            mesh.set_sharp_from_angle(angle=math.radians(smooth_angle))
        else:
            mesh.shade_flat()
        return mesh


def add_groups(obj, part_groups):
    """Vertex groups in the order that Part.weigh used. Call it on the object of the mesh."""
    for name in part_groups:
        obj.vertex_groups.new(name=name)
