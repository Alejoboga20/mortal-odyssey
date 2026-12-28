"""GR-03: a pointy-top hexagon of dry Mediterranean grassland. The origin is the middle of the
surface. See docs/art-direction/ART_FOUNDATION.md for the edge contract that makes tiles fit.

Parameters: seed decides about facets, tints and decoration, and about nothing in the game. path
lists the edges that a dirt path crosses, counted from east (0) counter-clockwise seen from above.
"""

import math
import random

from mathutils import Matrix, Vector, geometry
from mathutils.bvhtree import BVHTree

from pipeline import finish, scene
from pipeline.materials import preset, swatch
from pipeline.shapes import Part, ring, smoothstep

# A trace wider than the grid: neighbours overlap by less than a pixel, and no gap shows.
RADIUS = 1.0008
DEPTH = 0.4  # As DEFAULT_BOARD_LAYOUT.tileThickness.
RIM = 0.034  # Width of the bevel around the surface.
DROP = 0.020  # Its height. Enough to count tiles, too little to cut the landscape into blocks.
SURFACE_RADIUS = RADIUS - RIM * 2 / math.sqrt(3)
# Every tile divides its edges here, with or without a path, so vertices of neighbours coincide.
PATH_LOW, PATH_HIGH = 0.37, 0.63
# Nothing stands closer to the middle, where tokens do, or outside, where tiles meet.
CLEAR_RADIUS, DECORATION_LIMIT = 0.56, 0.86


def corner(index, radius):
    angle = math.radians(60 * index - 30)
    return Vector((math.cos(angle) * radius, math.sin(angle) * radius))


def outline(radius):
    """Corner, start and end of a possible path, for each edge."""
    points = []
    for edge in range(6):
        a, b = corner(edge, radius), corner(edge + 1, radius)
        points += [a, a.lerp(b, PATH_LOW), a.lerp(b, PATH_HIGH)]
    return points


def to_rim(point):
    """Distance from the edge of the surface."""
    sides = ((corner(i, 1) + corner(i + 1, 1)) / math.sqrt(3) for i in range(6))
    return SURFACE_RADIUS * math.sqrt(3) / 2 - max(point.dot(side) for side in sides)


def path_outline(edges, rim, rng):
    """Both sides of a path from one edge to another, slightly irregular. Its ends are exact."""
    first, second = edges
    start = (rim[first * 3 + 1], rim[first * 3 + 2])
    end = (rim[second * 3 + 1], rim[second * 3 + 2])
    # A slight meander.
    across = ((end[0] + end[1]) - (start[0] + start[1])).normalized()
    bend = Vector((-across.y, across.x)) * rng.choice((-1, 1)) * 0.085
    sides = []
    for a, b in ((start[1], end[0]), (start[0], end[1])):
        middle_a, middle_b = (start[0] + start[1]) / 2, (end[0] + end[1]) / 2
        # Leaves each edge at a right angle.
        pull_a, pull_b = a - middle_a * 0.55, b - middle_b * 0.55
        points = []
        for step in range(1, 6):
            t = step / 6
            u = 1 - t
            point = a * u**3 + pull_a * 3 * u * u * t + pull_b * 3 * u * t * t + b * t**3
            points.append(point + bend * math.sin(math.pi * t * 2) + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1))) * 0.034)
        sides.append([a, *points, b])
    return sides[0] + list(reversed(sides[1]))


def is_inside(point, polygon):
    inside = False
    for a, b in zip(polygon, polygon[1:] + polygon[:1]):
        if (a.y > point.y) != (b.y > point.y):
            if point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x:
                inside = not inside
    return inside


def crossings(path):
    """Indexes in an outline of the points where a path crosses the edge."""
    return {edge * 3 + side for edge in path for side in (1, 2)}


def distance(point, polygon):
    """To the nearest side of a polygon, or far away without one."""
    nearest = 9.0
    for a, b in zip(polygon, polygon[1:] + polygon[:1]):
        side = b - a
        t = min(1.0, max(0.0, (point - a).dot(side) / max(side.length_squared, 1e-9)))
        nearest = min(nearest, (point - a - side * t).length)
    return nearest


def blend(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


class Meadow:
    """Color and height of the ground: olive and dry grass, bare soil, and trodden edges of a path.
    Near the rim all tiles are alike, so that the landscape continues on the next one."""

    def __init__(self, rng, trail):
        def waves(low, high):
            return [
                (Vector((rng.uniform(-1, 1), rng.uniform(-1, 1))).normalized() * rng.uniform(low, high), rng.uniform(0, 6.28))
                for _ in range(4)
            ]

        self.dry_waves, self.soil_waves, self.hills = waves(2.2, 4.2), waves(4.0, 6.5), waves(3.0, 5.5)
        self.trail = trail
        self.olive, self.dry, self.earth, self.sand = map(swatch, ("olive-grass", "dry-grass", "earth", "sand"))

    @staticmethod
    def _sum(waves, point):
        return sum(math.sin(wave.dot(Vector((point.x, point.y))) + phase) for wave, phase in waves)

    def color(self, point, light=1.0):
        point = Vector((point.x, point.y))
        inland = smoothstep(0.0, 0.26, to_rim(point))
        dryness = 0.22 + 0.78 * smoothstep(-0.9, 1.9, self._sum(self.dry_waves, point))
        grass = blend(self.olive, self.dry, 0.50 + (dryness - 0.50) * inland)
        soil = 0.62 * smoothstep(0.9, 2.1, self._sum(self.soil_waves, point)) * inland
        beside = 0.55 * smoothstep(0.11, 0.0, distance(point, self.trail))
        ground = blend(grass, blend(self.earth, self.sand, 0.85), max(soil, beside))
        return tuple(min(1.0, 0.92 * c * (1 + (light - 1) * (0.35 + 0.65 * inland))) for c in ground)

    def height(self, point):
        """Flat in the middle for tokens, at the rim for neighbours, and on the path."""
        hill = 0.010 + 0.026 * smoothstep(-1.2, 1.8, self._sum(self.hills, point))
        hill *= smoothstep(0.40, 0.62, point.length) * smoothstep(0.0, 0.16, to_rim(point))
        if self.trail:
            hill *= 0.0 if is_inside(point, self.trail) else smoothstep(0.0, 0.14, distance(point, self.trail))
        return hill


def add_triangle(part, points, colors):
    """With vertices of its own, so that every facet keeps its color."""
    _, layer = part._layers()
    verts = []
    for point, color in zip(points, colors):
        vert = part.bm.verts.new(point)
        vert[layer] = (*color, 1)
        verts.append(vert)
    part.bm.faces.new(verts)


def surface(material, meadow, path, trail, rng):
    part = Part(material)
    outer, rim = outline(RADIUS), outline(SURFACE_RADIUS)

    points = [*rim, *trail]
    inner = []
    if trail:
        # Along the middle of the path, where it is worn.
        half = len(trail) // 2
        points += [(trail[i] + trail[-1 - i]) / 2 for i in range(1, half - 1)]
    for circle, count in ((0.27, 5), (0.50, 9), (0.70, 13)):
        turn = rng.uniform(0, 6.28)
        for index in range(count):
            angle = turn + math.tau * index / count + rng.uniform(-0.18, 0.18)
            inner.append(Vector((math.cos(angle), math.sin(angle))) * circle * rng.uniform(0.93, 1.07))
    # Not next to the path, where they would make slivers.
    points += [p for p in inner if all((p - q).length > 0.11 for q in trail) and not (trail and is_inside(p, trail))]
    edges = [(i, (i + 1) % 18) for i in range(18)]
    first = len(rim)
    edges += [(first + i, first + (i + 1) % len(trail)) for i in range(len(trail))]
    verts, _, faces, *_ = geometry.delaunay_2d_cdt(points, edges, [], 1, 1e-5)

    def is_side(point):
        return min((point - q).length for q in trail) < 1e-4

    side = blend(meadow.earth, meadow.sand, 0.30)
    worn = blend(meadow.earth, meadow.sand, 0.80)
    # One even color where a path leaves, or every border would show as a band across it.
    gate = blend(side, worn, 0.65)

    def path_color(point):
        if to_rim(point) < 1e-4:
            return gate
        return side if is_side(point) else worn

    for face in faces:
        corners = [verts[i] for i in face]
        centre = sum(corners, Vector((0, 0))) / 3
        light = rng.uniform(0.90, 1.08)
        if trail and is_inside(centre, trail):
            # Pale where feet go, earth along the grass. Even at the rim, where it goes on.
            even = 1 + (light - 1) * smoothstep(0.0, 0.2, to_rim(centre))
            colors = [tuple(min(1.0, c * even) for c in path_color(p)) for p in corners]
        else:
            colors = [meadow.color(p, light) for p in corners]
        add_triangle(part, [(p.x, p.y, meadow.height(p)) for p in corners], colors)

    # The bevel ends where a path crosses, so that nothing cuts the path.
    level = crossings(path)
    for i in range(18):
        j = (i + 1) % 18
        is_path = i in level and j in level
        quad = [(rim[i], 0.0), (outer[i], 0.0 if i in level else -DROP), (outer[j], 0.0 if j in level else -DROP), (rim[j], 0.0)]
        quad = [(p.x, p.y, z) for p, z in quad]
        colors = [gate if is_path else meadow.color(Vector(p), 0.97) for p in quad]
        for a, b, c in ((0, 1, 2), (0, 2, 3)):
            add_triangle(part, [quad[a], quad[b], quad[c]], [colors[a], colors[b], colors[c]])
    return part


def base(material, meadow, path, rng):
    """Turf hanging over earth, and a bevelled foot. The walls stand a little inside and below the
    surface: flush with it, they showed as a dotted line between two tiles."""
    part = Part(material)
    outer, foot = outline(RADIUS - 0.022), outline(RADIUS - 0.06)
    turf = [-DROP - rng.uniform(0.045, 0.10) for _ in outer]
    level = crossings(path)
    dark = tuple(c * 0.62 for c in meadow.earth)
    for i in range(18):
        j = (i + 1) % 18
        light = rng.uniform(0.9, 1.0)
        earth = tuple(c * light for c in meadow.earth)
        green = earth if i in level and j in level else tuple(c * 0.72 for c in meadow.color(Vector((*outer[i], 0))))
        bands = (
            (outer, lambda k: (0.0 if k in level else -DROP) - 0.008, outer, turf.__getitem__, green, green),
            (outer, turf.__getitem__, outer, lambda _: -DEPTH + 0.05, earth, dark),
            (outer, lambda _: -DEPTH + 0.05, foot, lambda _: -DEPTH, dark, dark),
        )
        for high, z_high, low, z_low, top, bottom in bands:
            quad = [(*high[i], z_high(i)), (*low[i], z_low(i)), (*low[j], z_low(j)), (*high[j], z_high(j))]
            colors = [top, bottom, bottom, top]
            for a, b, c in ((0, 1, 2), (0, 2, 3)):
                add_triangle(part, [quad[a], quad[b], quad[c]], [colors[a], colors[b], colors[c]])
    for i in range(1, 17):
        points = [(*foot[0], -DEPTH), (*foot[i + 1], -DEPTH), (*foot[i], -DEPTH)]
        add_triangle(part, points, [dark] * 3)
    return part


def tuft(part, place, color, rng, size):
    """A few bent blades. Each is a thin pyramid, visible from everywhere."""
    blades = rng.choice((5, 6))
    for index in range(blades):
        angle = math.tau * index / blades + rng.uniform(-0.4, 0.4)
        out = Vector((math.cos(angle), math.sin(angle), 0))
        side = Vector((-out.y, out.x, 0)) * 0.019 * size
        foot = place + out * 0.012 * size - Vector((0, 0, 0.004))
        height = rng.uniform(0.070, 0.125) * size
        tip = foot + out * height * rng.uniform(0.35, 0.75) + Vector((0, 0, height))
        light = rng.uniform(1.0, 1.25)
        low = tuple(c * 0.66 for c in color)
        high = tuple(min(1.0, c * light) for c in color)
        corners = [foot + side, foot - side, foot - out * 0.016 * size]
        for a, b in ((0, 1), (1, 2), (2, 0)):
            add_triangle(part, [corners[b], corners[a], tip], [low, low, high])


def shrub(part, place, color, rng, size):
    """Low scrub, as thyme or spurge: a few faceted cushions, darker below."""
    for index in range(3):
        angle = 2.1 * index + rng.uniform(-0.4, 0.4)
        width = size * (1.0, 0.76, 0.62)[index]
        middle = place + (Vector((math.cos(angle), math.sin(angle), 0)) * size * 0.85 if index else Vector())
        turn = rng.uniform(0, 6.28)
        rows = []
        for scale, z in ((0.80, -0.04), (1.0, 0.36), (0.62, 0.82)):
            rows.append(
                [
                    middle + Vector((math.cos(turn + math.tau * i / 6) * scale, math.sin(turn + math.tau * i / 6) * scale, z)) * width * rng.uniform(0.88, 1.12)
                    for i in range(6)
                ]
            )
        top = middle + Vector((0, 0, width * 0.98))
        tones = [tuple(min(1.0, c * light) for c in color) for light in (0.55, 0.92, 1.22, 1.35)]
        for level in (0, 1):
            for i in range(6):
                j = (i + 1) % 6
                low, high = rows[level], rows[level + 1]
                add_triangle(part, [low[i], low[j], high[j]], [tones[level], tones[level], tones[level + 1]])
                add_triangle(part, [low[i], high[j], high[i]], [tones[level], tones[level + 1], tones[level + 1]])
        for i in range(6):
            add_triangle(part, [rows[2][i], rows[2][(i + 1) % 6], top], [tones[2], tones[2], tones[3]])


def stone(part, place, rng, size, sides=6):
    """A bevelled limestone lump, wider than high, slightly sunk."""
    lump = Part(part.materials[0])
    count = sides
    radii = [size * rng.uniform(0.8, 1.15) for _ in range(count)]
    turn = rng.uniform(0, 6.28)
    rings = []
    for scale, z in ((1.0, -0.01), (1.04, 0.30), (0.62, 0.72)):
        rings.append(
            [
                Vector((math.cos(turn + math.tau * i / count) * radii[i] * scale, math.sin(turn + math.tau * i / count) * radii[i] * scale * 0.8, z * size * rng.uniform(0.9, 1.1)))
                for i in range(count)
            ]
        )
    lump.loft(rings, caps=(False, True))
    lump.move(Matrix.Translation(place))
    colour = swatch("limestone")
    lump.bm.normal_update()
    for face in lump.bm.faces:
        light = rng.uniform(0.84, 1.0) * (0.74 + 0.26 * max(0.0, face.normal.z))
        points = [vert.co.copy() for vert in face.verts]
        for i in range(1, len(points) - 1):
            add_triangle(part, [points[0], points[i], points[i + 1]], [tuple(c * light for c in colour)] * 3)
    lump.bm.free()


def pebble(part, place, rng, size):
    """Four sides and a flat top."""
    color = blend(swatch("limestone"), swatch("sand"), rng.uniform(0, 0.7))
    turn = rng.uniform(0, 6.28)
    rows = [
        [place + Vector((math.cos(turn + math.tau * i / 4) * scale, math.sin(turn + math.tau * i / 4) * scale * 0.75, z)) * size for i in range(4)]
        for scale, z in ((1.0, -0.1), (0.62, 0.55))
    ]
    for i in range(4):
        j = (i + 1) % 4
        shade = tuple(c * rng.uniform(0.7, 0.9) for c in color)
        add_triangle(part, [rows[0][i], rows[0][j], rows[1][j]], [shade] * 3)
        add_triangle(part, [rows[0][i], rows[1][j], rows[1][i]], [shade] * 3)
    for corners in ((0, 1, 2), (0, 2, 3)):
        add_triangle(part, [rows[1][i] for i in corners], [color] * 3)


def decorations(material, meadow, ground, trail, rng):
    """One group with a rock, a smaller one, and a few single plants. The rest stays empty for tokens
    and indicators."""
    part = Part(material)
    placed = []

    def is_free(point, clearance):
        if not CLEAR_RADIUS < point.length < DECORATION_LIMIT or to_rim(point) < 0.04 + clearance * 0.5:
            return False
        if trail and (is_inside(point, trail) or distance(point, trail) < clearance + 0.02):
            return False
        return all((point - other).length > clearance + room for other, room in placed)

    def find(clearance, near=None, reach=0.0):
        """A free place, anywhere or around a point, on the ground."""
        for _ in range(500):
            angle = rng.uniform(0, math.tau)
            direction = Vector((math.cos(angle), math.sin(angle)))
            if near is None:
                point = direction * rng.uniform(CLEAR_RADIUS, DECORATION_LIMIT)
            else:
                point = near.to_2d() + direction * rng.uniform(0.4, 1.0) * reach
            if is_free(point, clearance):
                placed.append((point, clearance))
                hit = ground.ray_cast(Vector((*point, 1)), Vector((0, 0, -1)))[0]
                return hit if hit else Vector((*point, 0))
        return None

    straw = blend(meadow.olive, meadow.dry, 0.75)
    green = blend(meadow.olive, meadow.dry, 0.25)
    # Aromatic scrub is greyer than grass.
    scrub = tuple(c * 0.78 for c in blend(meadow.olive, swatch("limestone"), 0.16))

    centre = find(0.090)
    if centre:
        stone(part, centre, rng, 0.098)
        for size, sides in ((0.058, 6), (0.036, 5)):
            if place := find(size * 0.8, centre, 0.19):
                stone(part, place, rng, size, sides)
        if place := find(0.060, centre, 0.24):
            shrub(part, place, scrub, rng, 0.062)
        if place := find(0.030, centre, 0.22):
            tuft(part, place, straw, rng, 1.15)
    second = find(0.085)
    if second:
        shrub(part, second, scrub, rng, 0.072)
        for color, size in ((straw, 1.2), (green, 0.9)):
            if place := find(0.030, second, 0.18):
                tuft(part, place, color, rng, size)
    for color, size in ((straw, 0.95), (green, 1.0), (straw, 0.75)):
        if place := find(0.05):
            tuft(part, place, color, rng, size)
    for _ in range(4):
        if place := find(0.022):
            pebble(part, place, rng, rng.uniform(0.017, 0.028))
    return part


def build(seed=1, path=()):
    rng = random.Random(seed)
    root = scene.add("plains")
    material = preset("painted-ground")
    trail = path_outline(path, outline(SURFACE_RADIUS), rng) if path else []
    meadow = Meadow(rng, trail)
    top = surface(material, meadow, path, trail, rng)
    ground = BVHTree.FromBMesh(top.bm)
    for name, part in (
        ("surface", top),
        ("base", base(material, meadow, path, rng)),
        ("decorations", decorations(material, meadow, ground, trail, rng)),
    ):
        scene.add(name, part.mesh(name, smooth_angle=0, weld=False), parent=root)
    finish.paint(reach=0.10, strength=0.7)
