"""Cloth and straps that lie on a body, whatever its shape: found with rays, not with formulas.

Everything here returns rows of points for Part.loft. The garment decides about folds and weights."""

import math

import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

FAR = 1.0


class Figure:
    """The surface of parts that are already built. Later layers are laid on it."""

    def __init__(self, *parts):
        self.trees = []
        for part in parts:
            self.add(part)

    def add(self, part):
        """Remembers the present shape of a part, so that it may be joined or changed afterwards."""
        copy = part.bm.copy()
        bmesh.ops.triangulate(copy, faces=copy.faces)
        self.trees.append(BVHTree.FromBMesh(copy))
        copy.free()

    def reach(self, origin, direction):
        """Distance from a point inside to the outermost surface in that direction, or None."""
        direction = Vector(direction).normalized()
        start = Vector(origin) + direction * FAR
        hits = [tree.ray_cast(start, -direction, FAR)[3] for tree in self.trees]
        hits = [FAR - distance for distance in hits if distance is not None]
        # Rounded, because the last bits may differ between processors.
        return round(max(hits), 5) if hits else None

    def covers(self, point, direction, depth=0.09):
        """Whether a surface lies within depth of a point in that direction, or just behind the point."""
        start = Vector(point) - Vector(direction) * 0.004
        return any(tree.ray_cast(start, direction, depth)[0] is not None for tree in self.trees)


def loop(figure, centre, up, *, half_width, across, columns, lift, tension=2):
    """A band around the body in the plane through centre whose normal is up: a belt when up is vertical,
    a sash when it leans. across has positions from -1 to 1 over the width. half_width(angle) and
    lift(angle, position) are in metres. Angles begin at the front (-Y) and go round towards the left (+X).
    tension is how many times hollows are bridged, as cloth and leather do. Returns one closed row per
    position."""
    centre, up = Vector(centre), Vector(up).normalized()
    front = Vector((0, -1, 0))
    front = (front - up * front.dot(up)).normalized()
    left = up.cross(front)
    rows = []
    for position in across:
        rays = []
        for index in range(columns):
            angle = math.tau * index / columns
            outwards = front * math.cos(angle) + left * math.sin(angle)
            origin = centre + up * position * half_width(angle)
            rays.append((angle, origin, outwards, figure.reach(origin, outwards)))
        distances = _taut(_bridge([distance for *_, distance in rays]), tension)
        rows.append([origin + outwards * (distance + lift(angle, position)) for (angle, origin, outwards, _), distance in zip(rays, distances)])
    return rows


def _bridge(distances):
    """Fills gaps, such as the opening at the neck, from both sides."""
    count = len(distances)
    known = [index for index, distance in enumerate(distances) if distance is not None]
    if not known:
        raise ValueError("The band misses the body")
    result = list(distances)
    for index in range(count):
        if result[index] is None:
            before = min(known, key=lambda k: (index - k) % count)
            after = min(known, key=lambda k: (k - index) % count)
            gone, left = (index - before) % count, (after - index) % count
            result[index] = (distances[before] * left + distances[after] * gone) / (gone + left)
    return result


def _taut(distances, times):
    """Outwards to the mean of the neighbours, never inwards: the band stays on top of what is below."""
    for _ in range(times):
        distances = [max(here, (distances[index - 1] + distances[(index + 1) % len(distances)]) / 2) for index, here in enumerate(distances)]
    return distances


def tuck(part, cover, *, margin, sink):
    """Makes room below the parts in cover, a Figure, so that part does not come through them when the limbs
    move: faces that lie well below are removed, and other covered points sink inwards. What is within margin
    of a visible place stays where it is. Call it after tint, which counts vertices."""
    bm = part.bm
    bm.normal_update()
    turns = [math.tau * index / 8 for index in range(8)]

    def is_covered(point, away):
        side = away.orthogonal().normalized()
        other = away.cross(side)
        around = [Vector(), *((side * math.cos(turn) + other * math.sin(turn)) * margin for turn in turns)]
        # Also straight outwards from the body, because folds and edges face other ways.
        level = Vector((point.x, point.y, 0)).normalized()
        return any(all(cover.covers(point + aside, direction) for aside in around) for direction in (away, level))

    covered = {vert for vert in bm.verts if is_covered(vert.co, vert.normal)}
    hidden = [face for face in bm.faces if covered.issuperset(face.verts) and is_covered(face.calc_center_median(), face.normal)]
    moves = [(vert, vert.normal * sink) for vert in bm.verts if vert in covered]
    for vert, move in moves:
        vert.co -= move
    bmesh.ops.delete(bm, geom=hidden, context="FACES")
    return part


def tint(part, folds, ridge, valley):
    """Paints the shade of folds. folds has, per vertex in the order of making, -1 in a valley to 1 on a
    ridge; ridge and valley are the color factors there."""
    _, layer = part._layers()
    part.bm.verts.ensure_lookup_table()
    for vert, value in zip(part.bm.verts, folds, strict=True):
        deep = min(1.0, max(0.0, (0.55 - value) / 1.55))
        vert[layer] = (*(high + (low - high) * deep for high, low in zip(ridge, valley)), 1)
    return part
