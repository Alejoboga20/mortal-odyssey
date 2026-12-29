"""Mediterranean trees for props and tiles: a gnarled olive and a slender cypress.

Both add facets with painted colors to a Part, so that a tile full of trees still needs one material:
"painted-ground". Sizes are those of the exploration board, where a tile has a radius of 1 and a token is
1.1 tall. Everything that varies comes from the random.Random that is passed in.
"""

import math

from mathutils import Vector

from .materials import swatch
from .shapes import interpolate, smoothstep

UP = Vector((0, 0, 1))


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def shade(color, light):
    return tuple(min(1.0, c * light) for c in color)


def tones():
    """Named derivations of the shared palette. Leaves of olives are greyer than grass, and those of
    cypresses much darker, so both stand out from the ground."""
    olive = swatch("olive-grass")
    dust = mix(swatch("silver"), swatch("limestone"), 0.55)
    return {
        "olive-leaf": shade(mix(olive, dust, 0.04), 0.68),
        "olive-silver": shade(mix(olive, dust, 0.17), 1.06),
        "olive-bark": shade(mix(swatch("dark-wood"), swatch("limestone"), 0.24), 0.95),
        "cypress-leaf": tuple(c * f for c, f in zip(olive, (0.44, 0.50, 0.66))),
        "cypress-tip": tuple(c * f for c, f in zip(olive, (0.78, 0.80, 0.92))),
        "cypress-bark": shade(swatch("dark-wood"), 1.15),
    }


def facet(part, points, colors, out=None):
    """A triangle with vertices of its own, so that it keeps its colors. With out it faces that way:
    finish.paint takes a face that looks into its own tree for the bottom of a hole."""
    if out is not None and (points[1] - points[0]).cross(points[2] - points[0]).dot(out) < 0:
        points, colors = [points[0], points[2], points[1]], [colors[0], colors[2], colors[1]]
    _, layer = part._layers()
    verts = []
    for point, color in zip(points, colors):
        vert = part.bm.verts.new(point)
        vert[layer] = (*color, 1)
        verts.append(vert)
    part.bm.faces.new(verts)


def skin(part, rows, colors, rng, *, low=None, high=None, variation=0.08):
    """Facets between rings of equally many points, closed by a tip on either side. colors has a color
    per ring, preceded and followed by those of the tips."""
    count = len(rows[0])

    def add(points, tints):
        light = rng.uniform(1 - variation, 1 + variation)
        facet(part, points, [shade(tint, light) for tint in tints])

    for i in range(count):
        j = (i + 1) % count
        if low is not None:
            add([rows[0][j], rows[0][i], low], [colors[1], colors[1], colors[0]])
        for level in range(len(rows) - 1):
            a, b, c, d = rows[level][i], rows[level][j], rows[level + 1][j], rows[level + 1][i]
            below, over = colors[level + 1], colors[level + 2]
            # The shorter diagonal, so that dents stay soft.
            if (a - c).length < (b - d).length:
                add([a, b, c], [below, below, over])
                add([a, c, d], [below, over, over])
            else:
                add([a, b, d], [below, below, over])
                add([b, c, d], [below, over, over])
        if high is not None:
            add([rows[-1][i], rows[-1][j], high], [colors[-2], colors[-2], colors[-1]])


def limb(part, path, radii, sides, colors, rng, *, twist=0.0, ribs=0.0):
    """Wood along a path. ribs makes every other corner stand out, and twist turns them on the way."""
    rows = []
    for index, point in enumerate(path):
        before, after = path[max(0, index - 1)], path[min(len(path) - 1, index + 1)]
        tangent = (after - before).normalized()
        across = Vector((1, 0, 0)) - tangent * tangent.x
        across.normalize()
        outwards = tangent.cross(across)
        row = []
        for side in range(sides):
            angle = math.tau * side / sides + twist * index
            radius = radii[index] * (1 + (ribs if side % 2 else -ribs) + rng.uniform(-0.06, 0.06))
            row.append(point + (across * math.cos(angle) + outwards * math.sin(angle)) * radius)
        rows.append(row)
    skin(part, rows, [colors[0], *colors, colors[-1]], rng)


def sprig(part, foot, direction, length, width, low, high):
    """A pointed bunch of leaves that breaks an outline."""
    along = direction.normalized()
    across = along.cross(UP if abs(along.z) < 0.9 else Vector((1, 0, 0))).normalized()
    over = across.cross(along)
    tip = foot + along * length
    corners = [foot + (across * math.cos(a) + over * math.sin(a)) * width for a in (0.5, 2.6, 4.7)]
    for i in range(3):
        middle = (corners[i] + corners[(i + 1) % 3]) / 2
        facet(part, [corners[i], corners[(i + 1) % 3], tip], [low, low, high], middle - foot)


def leaves(part, foot, out, length, low, high):
    """A bunch of leaves as a folded kite that lies on a cushion and points outwards and down."""
    out = out.normalized()
    hang = (Vector((out.x, out.y, 0)) * 0.75 - UP * 0.45 + out * 0.25).normalized()
    side = hang.cross(out).normalized() * length * 0.34
    middle = foot + hang * length * 0.42 + out * length * 0.12
    tip = foot + hang * length + out * length * 0.02
    facet(part, [foot, middle - side, tip], [low, high, high], out)
    facet(part, [foot, tip, middle + side], [low, high, high], out)


def cushion(part, centre, radius, height, leaf, silver, rng, *, light=1.0, sides=8, bunches=7):
    """Leaves of one branch: a domed cushion, silvery where the sun falls and dark below. Every other
    corner of its widest ring hangs out as a bunch of leaves, so its outline is ragged and not round."""
    turn = rng.uniform(0, math.tau)
    # Longer than wide, in a direction of its own.
    along, stretch = rng.uniform(0, math.pi), rng.uniform(1.04, 1.16)
    rows = []
    for level, (scale, z) in enumerate(((0.58, -0.40), (1.0, -0.12), (0.72, 0.46))):
        row = []
        for i in range(sides):
            angle = turn + math.tau * (i + (0.5 if level == 2 else 0.0)) / sides + rng.uniform(-0.08, 0.08)
            reach, rise = radius * scale * rng.uniform(0.91, 1.09), z + rng.uniform(-0.08, 0.08)
            if level == 1:
                reach *= 1.13 if i % 2 else 0.86
                rise += -0.16 if i % 2 else 0.14
            reach *= stretch if abs(math.cos(angle - along)) > 0.7 else 1 / stretch
            row.append(centre + Vector((math.cos(angle) * reach, math.sin(angle) * reach, height * rise)))
        rows.append(row)
    dark = shade(leaf, 0.42 * light)
    colors = [dark, dark, shade(leaf, 0.84 * light), shade(mix(leaf, silver, 0.60), 1.02 * light), shade(silver, 1.12 * light)]
    top = centre + Vector((rng.uniform(-0.15, 0.15) * radius, rng.uniform(-0.15, 0.15) * radius, height * 0.80))
    skin(part, rows, colors, rng, low=centre - UP * height * 0.46, high=top, variation=0.10)
    for index in range(bunches):
        # From the top down in a spiral, a little in front of the surface.
        rise = 0.95 - 0.60 * (index + 0.5) / bunches
        angle = turn + index * 2.4 + rng.uniform(-0.25, 0.25)
        flat = math.sqrt(1 - rise * rise)
        out = Vector((math.cos(angle) * flat, math.sin(angle) * flat, rise))
        foot = centre + Vector((out.x * radius * 0.84, out.y * radius * 0.84, out.z * height * 0.68))
        tone = shade(mix(leaf, silver, rng.uniform(0.55, 1.0)), rng.uniform(1.02, 1.22) * light)
        leaves(part, foot, out, radius * rng.uniform(0.40, 0.52), shade(tone, 0.80), tone)


def olive_tree(part, place, rng, *, height=0.72, spread=0.25, bend=1.0, turn=None, silver=0.5):
    """A short twisted trunk that forks into three limbs, each with its own cushions of leaves.

    height and spread (the radius of the crown) are in units of the tile. bend scales how crooked the
    trunk is, turn rotates the tree, and silver moves its leaves from green (0) to grey (1).
    """
    palette = tones()
    leaf = mix(palette["olive-leaf"], palette["olive-silver"], 0.30 * silver)
    pale = mix(palette["olive-leaf"], palette["olive-silver"], 0.55 + 0.45 * silver)
    bark = palette["olive-bark"]
    turn = rng.uniform(0, math.tau) if turn is None else turn

    def around(angle, distance, z):
        return place + Vector((math.cos(turn + angle) * distance, math.sin(turn + angle) * distance, z))

    lean = 0.055 * bend * height / 0.72
    fork = 0.29 * height
    trunk = [
        around(0.0, 0.0, -0.012),
        around(0.4, lean * 0.25, 0.10 * height),
        around(2.4, lean * 0.60, 0.21 * height),
        around(1.6, lean * 0.55, fork),
    ]
    girth = 0.050 * height / 0.72
    radii = [girth * 1.55, girth * 0.98, girth * 0.82, girth * 0.92]
    wood = [shade(bark, light) for light in (0.62, 0.90, 1.05, 0.90)]
    limb(part, trunk, radii, 6, wood, rng, twist=0.42, ribs=0.15)

    first = rng.uniform(-0.3, 0.3)
    for index in range(3):
        angle = first + math.tau * index / 3 + rng.uniform(-0.30, 0.30)
        reach = spread * (0.56, 0.52, 0.46)[index]
        level = height * ((0.60, 0.68, 0.55)[index] + rng.uniform(-0.03, 0.03))
        end = around(angle, reach, level)
        elbow = trunk[-1].lerp(end, 0.5) + Vector((0, 0, -0.035 * height)) + (around(angle, 0.03, 0) - place)
        start = trunk[-1] - UP * girth * 0.5
        limb(part, [start, elbow, end], [girth * 0.62, girth * 0.46, girth * 0.26], 4, wood[1:], rng, twist=0.3)
        radius = spread * (0.70, 0.64, 0.60)[index]
        cushion(part, end, radius, radius * 0.86, leaf, pale, rng, light=(1.0, 1.06, 0.92)[index])
        # A smaller one between two branches, so that the crown is broad but no circle.
        beside = around(angle + math.tau / 6 + rng.uniform(-0.2, 0.2), spread * rng.uniform(0.60, 0.74), level - height * rng.uniform(0.0, 0.05))
        cushion(part, beside, radius * 0.62, radius * 0.56, leaf, pale, rng, light=0.94, sides=6, bunches=3)
    crown = around(rng.uniform(0, math.tau), spread * 0.14, height * 0.81)
    cushion(part, crown, spread * 0.56, height * 0.20, leaf, pale, rng, light=1.10)


CYPRESS_PROFILE = ((0.0, 0.30), (0.07, 0.78), (0.24, 1.0), (0.46, 0.90), (0.66, 0.66), (0.84, 0.36))


def cypress_tree(part, place, rng, *, height=1.0, girth=0.090, sway=1.0, turn=None):
    """A slender flame of dark leaves on a short trunk. Ridges wind around it and pointed bunches of
    leaves overlap upwards, so that it is no cone.

    height and girth (the radius of the widest part) are in units of the tile. sway scales how much
    the tree bends.
    """
    palette = tones()
    leaf, tip, bark = palette["cypress-leaf"], palette["cypress-tip"], palette["cypress-bark"]
    turn = rng.uniform(0, math.tau) if turn is None else turn
    bow = Vector((math.cos(turn), math.sin(turn), 0)) * 0.030 * sway * height
    foot = 0.075 * height
    crown = height - foot

    def axis(t):
        return place + bow * math.sin(math.pi * t * 0.9) + UP * (foot + crown * t)

    trunk = [place - UP * 0.012, place + UP * foot * 1.5]
    limb(part, trunk, [girth * 0.42, girth * 0.28], 5, [shade(bark, 0.7), bark], rng)

    sides = 7
    ridges = [rng.uniform(0.86, 1.16) for _ in range(sides)]
    rows, colors = [], [shade(leaf, 0.45)]
    for index, (t, width) in enumerate(CYPRESS_PROFILE):
        row = []
        for i in range(sides):
            angle = turn + math.tau * (i + 0.5 * index) / sides
            reach = girth * width * ridges[(i + index // 2) % sides] * rng.uniform(0.93, 1.07)
            row.append(axis(t + rng.uniform(-0.012, 0.012)) + Vector((math.cos(angle), math.sin(angle), 0)) * reach)
        rows.append(row)
        colors.append(shade(mix(leaf, tip, 0.50 * smoothstep(0.1, 1.0, t)), 0.62 + 0.42 * smoothstep(0.0, 0.35, t)))
    colors.append(shade(tip, 1.05))
    skin(part, rows, colors, rng, low=axis(-0.01), high=axis(1.0), variation=0.12)

    # Bunches in a spiral. Each follows the outline and ends a little outside it.
    count = 11
    for index in range(count):
        t = 0.04 + 0.62 * index / (count - 1)
        until = t + rng.uniform(0.16, 0.21)
        angle = turn + index * 2.4 + rng.uniform(-0.3, 0.3)
        out = Vector((math.cos(angle), math.sin(angle), 0))
        start = axis(t) + out * girth * interpolate(CYPRESS_PROFILE, t) * 0.80
        end = axis(until) + out * girth * (interpolate(CYPRESS_PROFILE, until) + 0.20)
        sprig(part, start, end - start, (end - start).length, girth * 0.36, shade(leaf, 0.85), shade(tip, rng.uniform(1.0, 1.2)))
