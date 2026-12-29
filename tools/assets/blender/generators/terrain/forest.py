"""GR-04: open Mediterranean woodland on the hexagon of the plains.

Ground, rim, sides and paths are those of terrain/plains, so both kinds of tile fit in any turn. This
module only changes the soil under trees and what stands on it. See
docs/art-direction/FOREST_TILES.md.

Parameters: seed and path as in terrain/plains. groves lists groups of trees: a direction in degrees
(counter-clockwise from the east, seen from above) and the kinds in it, the most important one first.
The composition is written down, and the seed decides about the details.
"""

import math
import random

from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from generators.terrain import plains
from pipeline import finish, scene
from pipeline.materials import preset, swatch
from pipeline.shapes import Part, smoothstep
from pipeline.vegetation import cypress_tree, mix, olive_tree, shade

# No crown comes closer to the middle, where a token stands, or leaves the tile.
STANDING_RADIUS = 0.45
GROVE_DISTANCE = 0.70
# How far from the middle of its group a tree may stand.
REACH = 0.55
# Radius that a kind of tree needs, and its height. Tokens are 1.1 tall.
KINDS = {"olive": ((0.205, 0.230), (0.66, 0.78)), "cypress": ((0.080, 0.092), (0.84, 1.02))}
# Trunks and plants keep this distance from the edge of a path.
VERGE = 0.06


def heading(degrees):
    angle = math.radians(degrees)
    return Vector((math.cos(angle), math.sin(angle)))


def off_path(point, trail):
    """Distance from a path. Negative on it."""
    if not trail:
        return 9.0
    away = plains.distance(point, trail)
    return -away if plains.is_inside(point, trail) else away


class Tree:
    def __init__(self, kind, rng):
        self.kind = kind
        widths, heights = KINDS[kind]
        self.radius, self.height = rng.uniform(*widths), rng.uniform(*heights)
        self.place = None

    def fits(self, point, others, trail):
        return (
            point.length - self.radius >= STANDING_RADIUS
            and plains.to_rim(point) >= self.radius - 0.02
            # A crown may hang over the edge of a path, but not over its middle.
            and off_path(point, trail) >= max(VERGE, self.radius * 0.62)
            # Crowns of a group touch, trunks do not.
            and all((point - each.place).length > (self.radius + each.radius) * 0.80 for each in others)
        )


def plant(groves, trail, rng):
    """Finds the place closest to the middle of its grove for each tree."""
    trees = []
    for degrees, kinds in groves:
        middle = heading(degrees) * GROVE_DISTANCE
        for kind in kinds:
            tree = Tree(kind, rng)
            best = None
            for _ in range(3000):
                point = middle + heading(rng.uniform(0, 360)) * rng.uniform(0.0, REACH)
                if (best is None or (point - middle).length < (best - middle).length) and tree.fits(point, trees, trail):
                    best = point
            if best is None:
                raise ValueError(f"There is no room for the {kind} at {degrees} degrees")
            tree.place = best
            trees.append(tree)
    return trees


class Woodland(plains.Meadow):
    """The ground of the plains, with darker soil and dry leaves under the trees."""

    def __init__(self, rng, trail, trees):
        super().__init__(rng, trail)
        self.trees = trees
        self.litter = shade(mix(self.earth, self.olive, 0.25), 0.72)
        self.moss = shade(self.olive, 0.80)

    def shelter(self, point):
        """1 under trees, 0 in the open."""
        point = Vector((point.x, point.y))
        return max((smoothstep(tree.radius + 0.22, tree.radius * 0.55, (point - tree.place).length) for tree in self.trees), default=0.0)

    def color(self, point, light=1.0):
        open_ground = super().color(point, light)
        # The rim stays as on every other tile, so that the landscape continues.
        inland = smoothstep(0.0, 0.15, plains.to_rim(Vector((point.x, point.y))))
        shelter = self.shelter(point)
        ground = mix(open_ground, shade(self.moss, light), 0.38 * inland)
        return mix(ground, shade(self.litter, light), 0.92 * shelter * inland)


class Undergrowth:
    """Plants and stones on the free ground."""

    def __init__(self, part, meadow, ground, trail, trees, rng):
        self.part, self.meadow, self.ground, self.trail, self.rng = part, meadow, ground, trail, rng
        self.taken = [(tree.place, 0.075 if tree.kind == "olive" else 0.06) for tree in trees]

    def on_ground(self, point):
        hit = self.ground.ray_cast(Vector((*point, 1)), Vector((0, 0, -1)))[0]
        return hit if hit else Vector((*point, 0))

    def find(self, room, near, reach):
        for _ in range(400):
            point = near + heading(self.rng.uniform(0, 360)) * self.rng.uniform(0.3, 1.0) * reach
            if (
                plains.CLEAR_RADIUS < point.length
                and plains.to_rim(point) > 0.03 + room * 0.6
                and off_path(point, self.trail) > room + 0.02
                and all((point - other).length > room + size for other, size in self.taken)
            ):
                self.taken.append((point, room))
                return self.on_ground(point)
        return None

    def add(self, make, room, near, reach, *args):
        if place := self.find(room, near, reach):
            make(self.part, place, *args)


def undergrowth(material, meadow, ground, trail, trees, groves, rng):
    part = Part(material)
    floor = Undergrowth(part, meadow, ground, trail, trees, rng)
    straw = mix(meadow.olive, meadow.dry, 0.75)
    green = mix(meadow.olive, meadow.dry, 0.20)
    scrub = shade(mix(meadow.olive, swatch("limestone"), 0.16), 0.74)
    for index, (degrees, _) in enumerate(groves):
        near = heading(degrees) * GROVE_DISTANCE
        if index == 0:
            floor.add(plains.stone, 0.085, near, 0.40, rng, 0.088)
            floor.add(plains.stone, 0.045, near, 0.42, rng, 0.050, 5)
        else:
            floor.add(plains.stone, 0.055, near, 0.36, rng, 0.062, 5)
        floor.add(plains.shrub, 0.060, near, 0.42, scrub, rng, 0.060)
        floor.add(plains.tuft, 0.030, near, 0.36, straw, rng, 1.05)
        floor.add(plains.tuft, 0.028, near, 0.42, green, rng, 0.85)
    middle = Vector((0, 0))
    floor.add(plains.tuft, 0.05, middle, 0.86, straw, rng, 0.95)
    for _ in range(3):
        floor.add(plains.pebble, 0.022, middle, 0.86, rng, rng.uniform(0.017, 0.026))
    return part


def overhang(points):
    """How far to move a tree so that it stays over its own tile: two may meet at an edge."""
    move = Vector((0, 0))
    limit = plains.RADIUS * math.sqrt(3) / 2 - 0.004
    for edge in range(6):
        side = heading(60 * edge)
        beyond = max((point + move).dot(side) for point in points) - limit
        if beyond > 0:
            move -= side * beyond
    return move


def forest(material, ground, trees, rng):
    part = Part(material)

    def height(point):
        return ground.ray_cast(Vector((*point, 1)), Vector((0, 0, -1)))[0].z

    for tree in trees:
        alone = Part(material)
        root = Vector((*tree.place, height(tree.place)))
        if tree.kind == "olive":
            olive_tree(alone, root, rng, height=tree.height, spread=tree.radius * 0.90, silver=rng.uniform(0.25, 0.85))
        else:
            cypress_tree(alone, root, rng, height=tree.height, girth=tree.radius, sway=rng.uniform(0.3, 1.0))
        move = overhang([vert.co.to_2d() for vert in alone.bm.verts])
        part.join(alone.move(Matrix.Translation((*move, height(tree.place + move) - root.z))))
    return part


def build(seed=1, path=(), groves=()):
    rng = random.Random(seed)
    root = scene.add("forest")
    material = preset("painted-ground")
    trail = plains.path_outline(path, plains.outline(plains.SURFACE_RADIUS), rng) if path else []
    trees = plant(groves, trail, rng)
    meadow = Woodland(rng, trail, trees)
    top = plains.surface(material, meadow, path, trail, rng)
    ground = BVHTree.FromBMesh(top.bm)
    for name, part in (
        ("surface", top),
        ("base", plains.base(material, meadow, path, rng)),
        ("decorations", undergrowth(material, meadow, ground, trail, trees, groves, rng)),
        ("trees", forest(material, ground, trees, rng)),
    ):
        scene.add(name, part.mesh(name, smooth_angle=0, weld=False), parent=root)
    finish.paint(reach=0.10, strength=0.7)
