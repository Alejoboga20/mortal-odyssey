"""Greek building parts in the Doric manner: masonry, columns, mouldings, gables, tiled roofs, stairs.

Every function takes real sizes and adds to a Part, so the same column serves a miniature temple on
the exploration map and a ruin in combat. Hidden faces are left out: see `block`. Colors are linear
factors on the material of the part, as everywhere: finish.paint adds shade and light afterwards.
"""

import math
from itertools import product

from mathutils import Matrix, Vector

from .materials import swatch
from .shapes import COLOR_LAYER, Part, ring

WHITE = (1.0, 1.0, 1.0)
FLUTE_LIGHT = (1.23, 1.19, 1.11)
SIDES = {
    "left": (0, -1),
    "right": (0, 1),
    "front": (1, -1),
    "back": (1, 1),
    "bottom": (2, -1),
    "top": (2, 1),
}


# Color ----------------------------------------------------------------------------------------


def dyed(color, material):
    """The factor that turns a material into another swatch. Saves a material where both have about
    the same roughness and metalness. Colors cannot get brighter than the material."""
    return tuple(min(1.0, a / b) for a, b in zip(swatch(color), swatch(material)))


def times(*colors):
    return tuple(math.prod(channel) for channel in zip(*colors))


def vary(rng, spread=0.12, warmth=0.10):
    """No two stones or tiles are alike: a little darker, a little warmer."""
    light, warm = 1 - rng.random() * spread, rng.random() * warmth
    return (light, light * (1 - warm * 0.45), light * (1 - warm))


def color_new(part, start, color):
    """Colors the vertices that were added since there were `start` of them."""
    _, layer = part._layers()
    part.bm.verts.ensure_lookup_table()
    for vert in part.bm.verts[start:]:
        vert[layer] = (*(color(vert.co) if callable(color) else color), 1)


def multiply(part, factor):
    """factor(position) darkens what was painted before, such as dust near the ground."""
    _, layer = part._layers()
    for vert in part.bm.verts:
        vert[layer] = (*times(tuple(vert[layer])[:3], factor(vert.co)), 1)
    return part


# Pieces ---------------------------------------------------------------------------------------


def face(part, points, color=WHITE, *, material=None, towards=None):
    """One flat face with vertices of its own. With towards, it is turned to face that way."""
    index = 0 if material is None else part.slot(material)
    points = [Vector(point) for point in points]
    if towards is not None:
        normal = (points[1] - points[0]).cross(points[2] - points[0])
        if normal.dot(Vector(towards)) < 0:
            points.reverse()
    start = len(part.bm.verts)
    made = part.bm.faces.new([part.bm.verts.new(point) for point in points])
    made.material_index = index
    color_new(part, start, color)
    return made


def solid(part, rings, color=WHITE, *, material=None, caps=(True, True)):
    """A closed loft whose faces look outwards, whichever way the rings were written."""
    start = len(part.bm.verts)
    rows = part.loft([[Vector(p) for p in points] for points in rings], material=material, caps=caps)
    volume = 0.0
    middle = sum((Vector(p) for points in rings for p in points), Vector()) / sum(map(len, rings))
    for made in (each for row in rows for each in row):
        corners = [vert.co - middle for vert in made.verts]
        for a, b in zip(corners[1:], corners[2:]):
            volume += corners[0].dot(a.cross(b))
    if volume < 0:
        for made in (each for row in rows for each in row):
            made.normal_flip()
    color_new(part, start, color)
    return rows


def block(part, low, high, *, bevel=0.008, color=WHITE, open=(), joint=(), material=None):
    """A bevelled stone. `open` sides touch something else: no face, no bevel. `joint` sides meet the
    next stone: the bevel makes the groove, the face behind it is left out."""
    index = 0 if material is None else part.slot(material)
    state = {SIDES[name]: "open" for name in open} | {SIDES[name]: "joint" for name in joint}
    start = len(part.bm.verts)
    limits = (low, high)
    verts = {}

    def corner(signs, axis):
        """The corner as the face across an axis has it: inset along the two other axes."""
        key = (signs, axis)
        if key not in verts:
            point = []
            for each, sign in enumerate(signs):
                limit = limits[sign > 0][each]
                inset = each != axis and state.get((each, sign)) != "open"
                point.append(limit - sign * bevel if inset else limit)
            verts[key] = part.bm.verts.new(point)
        return verts[key]

    def add(corners, outwards):
        a, b, c = (corners[i].co for i in range(3))
        if (b - a).cross(c - a).dot(Vector(outwards)) < 0:
            corners.reverse()
        part.bm.faces.new(corners).material_index = index

    def signs_of(fixed, free):
        """Sign triples with some axes fixed, going round the free ones."""
        rounds = {1: ((-1,), (1,)), 2: ((-1, -1), (1, -1), (1, 1), (-1, 1))}[len(free)]
        for values in rounds:
            signs = [0, 0, 0]
            for axis, sign in fixed + list(zip(free, values)):
                signs[axis] = sign
            yield tuple(signs)

    for axis, sign in SIDES.values():
        if (axis, sign) in state:
            continue
        free = [each for each in range(3) if each != axis]
        outwards = [0, 0, 0]
        outwards[axis] = sign
        add([corner(signs, axis) for signs in signs_of([(axis, sign)], free)], outwards)
    if bevel:
        for (a, b), sa, sb in product(((0, 1), (0, 2), (1, 2)), (-1, 1), (-1, 1)):
            states = (state.get((a, sa)), state.get((b, sb)))
            if "open" in states or states == ("joint", "joint"):
                continue
            first, second = signs_of([(a, sa), (b, sb)], [3 - a - b])
            outwards = [0, 0, 0]
            outwards[a], outwards[b] = sa, sb
            add([corner(first, a), corner(second, a), corner(second, b), corner(first, b)], outwards)
        for signs in product((-1, 1), repeat=3):
            states = [state.get((axis, sign)) for axis, sign in enumerate(signs)]
            if "open" in states or states.count("joint") > 1:
                continue
            add([corner(signs, axis) for axis in range(3)], signs)
    color_new(part, start, color)
    return part


def cuts(low, high, count, rng, jitter=0.10):
    """Joints between stones, not quite evenly spaced."""
    step = (high - low) / count
    inner = [low + step * (i + rng.uniform(-jitter, jitter)) for i in range(1, count)]
    return [low, *inner, high]


def course(part, low, high, tread, counts, rng, *, bevel=0.010, color=WHITE, spread=0.12):
    """A ring of stones around a rectangle, open below and behind. Shows its outer side and a tread
    of that width on top. counts: stones along the front and back, and along each side."""
    (x0, y0, z0), (x1, y1, z1) = low, high
    hidden = ("bottom",)
    for name, ya, yb in (("front", y0, y0 + tread), ("back", y1 - tread, y1)):
        stops = cuts(x0, x1, counts[0], rng)
        inner = "back" if name == "front" else "front"
        for i, (a, b) in enumerate(zip(stops, stops[1:])):
            joint = [side for side, ends in (("left", i > 0), ("right", i < counts[0] - 1)) if ends]
            # At a corner the next stone lies behind this one.
            is_corner = i in (0, counts[0] - 1)
            sides = {"open": hidden, "joint": (*joint, inner)} if is_corner else {"open": (*hidden, inner), "joint": joint}
            block(part, (a, ya, z0), (b, yb, z1), bevel=bevel, **sides, color=times(color, vary(rng, spread)))
    for name, xa, xb in (("left", x0, x0 + tread), ("right", x1 - tread, x1)):
        stops = cuts(y0 + tread, y1 - tread, counts[1], rng)
        inner = "right" if name == "left" else "left"
        for a, b in zip(stops, stops[1:]):
            block(part, (xa, a, z0), (xb, b, z1), bevel=bevel, open=(*hidden, inner), joint=("front", "back"), color=times(color, vary(rng, spread)))
    return part


# Columns --------------------------------------------------------------------------------------


def fluted(centre, radius, flutes, depth=0.13):
    """A ring of hollows between sharp arrises, as Doric shafts have them. Three points per flute."""
    middle = Vector(centre)
    points = []
    for i in range(flutes):
        for share, scale in ((0.0, 1.0), (0.24, 1 - depth), (0.76, 1 - depth)):
            angle = math.tau * (i + share) / flutes
            points.append(middle + Vector((math.sin(angle), -math.cos(angle), 0)) * radius * scale)
    return points


def shaft(part, place, height, radius, *, taper=0.76, flutes=10, full=None, swelling=False, color=WHITE, top=False):
    """The shaft of a Doric column, which stands on the floor without a base. `height` is what is there;
    `full` the height it would have when complete. The swelling only shows on large columns."""
    full = full or height
    base = Vector(place)

    def at(z):
        t = z / full
        return radius * (1 - (1 - taper) * t + (0.05 * math.sin(math.pi * t) if swelling else 0))

    stops = [0, full * 0.45, height] if swelling and height > full * 0.6 else [0, height]
    rings = [fluted(base + Vector((0, 0, z)), at(z), flutes) for z in stops]
    # The wash in the flutes darkens the whole shaft. Paint above 1 uses the headroom of the material.
    solid(part, rings, times(color, FLUTE_LIGHT), caps=(False, top))
    return at(height)


def capital(part, place, radius, size, height, *, color=WHITE, sides=12, top=False):
    """The round cushion and the square slab on top of a shaft. `size` is the width of the slab."""
    base = Vector(place)
    slab = height * 0.48
    cushion = height - slab
    profile = ((0.0, radius * 1.03), (0.62, size * 0.46), (1.0, size * 0.485))
    rings = [ring(base + Vector((0, 0, cushion * z)), r, r, sides) for z, r in profile]
    solid(part, rings, color, caps=(False, False))
    half = size / 2
    low, high = base + Vector((-half, -half, cushion)), base + Vector((half, half, height))
    block(part, low, high, bevel=size * 0.045, open=() if top else ("top",), color=color)


def doric_column(part, place, height, radius, *, flutes=10, swelling=False, color=WHITE, top=False):
    """Complete, from the floor to the top of the slab. top: nothing lies on it."""
    crown = radius * 1.12
    narrow = shaft(part, place, height - crown, radius, flutes=flutes, swelling=swelling, color=color)
    capital(part, Vector(place) + Vector((0, 0, height - crown)), narrow, radius * 2.36, crown, color=color, top=top)
    return part


def broken_shaft(part, place, height, radius, rng, *, full, flutes=10, color=WHITE):
    """What is left of a column: the break slopes and is uneven."""
    base = Vector(place)
    lean = rng.uniform(0, math.tau)
    narrow = radius * (1 - 0.24 * height / full)
    top = []
    chips = [rng.uniform(-0.16, 0.16) for _ in range(flutes)]
    for i, p in enumerate(fluted(base, narrow, flutes)):
        out = p - base
        slope = math.cos(math.atan2(out.y, out.x) - lean) * 0.55 + 0.12 * math.cos(3 * math.atan2(out.y, out.x))
        top.append(p + Vector((0, 0, height + (slope + chips[(i + 1) // 3 % flutes]) * radius)))
    solid(part, [fluted(base, radius, flutes), top], times(color, FLUTE_LIGHT), caps=(False, False))
    middle = base + Vector((0.15 * radius, -0.1 * radius, height + radius * 0.10))
    for a, b in zip(top, top[1:] + top[:1]):
        face(part, (a, b, middle), times(color, vary(rng, 0.10)), towards=(0, 0, 1))
    return part


# Walls and openings ---------------------------------------------------------------------------


def wall_face(part, start, end, z0, heights, stones, rng, *, bevel=0.007, color=WHITE, relief=1):
    """Squared stones on one side of a wall, seen with `start` on the left. The lowest `relief` courses
    have grooves; the others only differ in color, which is enough behind columns."""
    a, b = Vector((*start, 0)), Vector((*end, 0))
    along = (b - a).normalized()
    out = Vector((along.y, -along.x, 0))
    length = (b - a).length
    turn = Matrix((along, -out, Vector((0, 0, 1)))).transposed().to_4x4()
    z = z0
    for level, height in enumerate(heights):
        shift = 0.5 if level % 2 else 0.0
        step = length / stones
        stops = [0.0, *(step * (i + shift) for i in range(0 if shift else 1, stones)), length]
        for left, right in zip(stops, stops[1:]):
            tone = times(color, vary(rng, 0.16, 0.12))
            if level < relief:
                stone = Part(part.materials[0])
                block(stone, (left, 0, z), (right, 0.03, z + height), bevel=bevel, open=("back",), joint=("left", "right", "bottom", "top"), color=tone)
                part.join(stone.move(Matrix.Translation(a) @ turn))
            else:
                corners = [a + along * x + Vector((0, 0, h)) for x, h in ((left, z), (right, z), (right, z + height), (left, z + height))]
                face(part, corners, tone, towards=out)
        z += height
    return part


def wall(part, start, end, z0, heights, stones, rng, *, thickness, bevel=0.008, color=WHITE, missing=()):
    """A free-standing wall of squared stones, seen from both sides and from above. missing: (course,
    index) of stones that are not there, which leaves a ragged top."""
    a, b = Vector((*start, 0)), Vector((*end, 0))
    along = (b - a).normalized()
    turn = Matrix((along, Vector((-along.y, along.x, 0)), Vector((0, 0, 1)))).transposed().to_4x4()
    length, z = (b - a).length, z0
    for level, height in enumerate(heights):
        shift = 0.5 if level % 2 else 0.0
        step = length / stones
        stops = [0.0, *(step * (i + shift) for i in range(0 if shift else 1, stones)), length]
        for index, (left, right) in enumerate(zip(stops, stops[1:])):
            if (level, index) in missing:
                continue
            stone = Part(part.materials[0])
            block(stone, (left, 0, z), (right, thickness, z + height), bevel=bevel, open=("bottom",), color=times(color, vary(rng, 0.16, 0.12)))
            part.join(stone.move(Matrix.Translation(a) @ turn))
        z += height
    return part


def door_frame(part, middle, width, height, *, border, depth, color=WHITE):
    """Two jambs that lean together and a lintel with ears. The opening faces -Y at `middle`."""
    x, y, z = middle
    lean = width * 0.05
    for side in (-1, 1):
        inner_low, inner_high = x + side * width / 2, x + side * (width / 2 - lean)
        rings = [
            [(inner, y, h), (inner, y - depth, h), (inner + side * border, y - depth, h), (inner + side * border, y, h)]
            for inner, h in ((inner_low, z), (inner_high, z + height))
        ]
        solid(part, rings, color, caps=(False, False))
    half = width / 2 + border * 1.45
    block(part, (x - half, y - depth * 1.25, z + height), (x + half, y, z + height + border * 1.15), bevel=border * 0.16, open=("back",), color=color)
    crown = half + border * 0.35
    top = z + height + border * 1.15
    block(part, (x - crown, y - depth * 1.9, top), (x + crown, y, top + border * 0.5), bevel=border * 0.14, open=("back",), color=color)
    return part


def stairs(part, low, high, count, rng, *, bevel=0.005, color=WHITE):
    """Steps that rise towards +Y between two corners. Open below and behind."""
    (x0, y0, z0), (x1, y1, z1) = low, high
    rise, run = (z1 - z0) / count, (y1 - y0) / count
    for i in range(count):
        y = y0 + run * i
        block(part, (x0, y, z0 + rise * i), (x1, y + run + (bevel if i < count - 1 else 0), z0 + rise * (i + 1)), bevel=bevel, open=("bottom", "back"), color=times(color, vary(rng, 0.10)))
        if i:
            # The side walls below the step.
            for x, out in ((x0, -1), (x1, 1)):
                face(part, ((x, y, z0), (x, y + run, z0), (x, y + run, z0 + rise * i), (x, y, z0 + rise * i)), color, towards=(out, 0, 0))
    return part


def pedestal(part, low, high, *, bevel=0.008, color=WHITE):
    """A block between a foot and a projecting top, for statues, braziers and offerings."""
    (x0, y0, z0), (x1, y1, z1) = low, high
    foot, cap = z0 + (z1 - z0) * 0.20, z1 - (z1 - z0) * 0.17
    inset = -(x1 - x0) * 0.10
    profile = ((0, z0), (0, foot - bevel), (-bevel, foot), (inset, foot), (inset, cap), (0, cap), (0, z1 - bevel), (-bevel, z1))
    return moulding(part, ((x0 + x1) / 2, (y0 + y1) / 2), ((x1 - x0) / 2, (y1 - y0) / 2), profile, color=color, caps=(False, True))


# Entablature ----------------------------------------------------------------------------------


def moulding(part, centre, half, profile, *, color=WHITE, caps=(False, False)):
    """A band around a rectangle. profile: (how far it stands out, height) from below."""
    cx, cy = centre
    rings = [
        [(cx + sx * (half[0] + out), cy + sy * (half[1] + out), z) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for out, z in profile
    ]
    solid(part, rings, color, caps=caps)
    return part


def triglyph(part, middle, width, height, depth, *, out, color=WHITE):
    """The grooved panel of a Doric frieze, whose back is at `middle` (its lower edge). out: (x, y)."""
    across = Vector((-out[1], out[0], 0))
    front = Vector((*out, 0))
    outline = ((-1, 0), (-0.92, 1), (-0.46, 1), (-0.31, 0.05), (-0.16, 1), (0.16, 1), (0.31, 0.05), (0.46, 1), (0.92, 1), (1, 0))
    rows = [[Vector(middle) + across * a * width / 2 + front * o * depth + Vector((0, 0, z)) for a, o in outline] for z in (0, height)]
    for i in range(len(outline) - 1):
        face(part, (rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]), color, towards=front)
    return part


def gable_band(part, half, eave, rise, below, above, y0, y1, *, bevel=0.0, color=WHITE):
    """A cornice that climbs from both eaves to the ridge. `below` and `above` are measured across the
    slope, from the line that joins eaves and ridge. y0 is its front side."""
    stretch = math.hypot(half, rise) / half
    low, high = below * stretch, above * stretch
    outwards = -1 if y0 < y1 else 1
    section = [(y1, low), (y0, low), (y0, high - bevel * stretch), (y0 - outwards * bevel, high), (y1, high)]
    if not bevel:
        section.pop(3)
    rings = [[(x, y, z + h) for y, h in section] for x, z in ((-half, eave), (0, eave + rise), (half, eave))]
    solid(part, rings, color)
    return part


# Roofs ----------------------------------------------------------------------------------------


def tiled_slope(part, eave, ridge, y0, y1, columns, rows, rng, *, tone, lift=0.013, cover=(0.030, 0.034)):
    """Flat pan tiles in overlapping rows, and raised cover tiles over their joints. eave and ridge
    are (x, z). tone(rng) gives the color of one tile. cover: half width and height."""
    foot, top = Vector((eave[0], 0, eave[1])), Vector((ridge[0], 0, ridge[1]))
    up = top - foot
    normal = Vector((-up.z, 0, up.x))
    if normal.z < 0:
        normal.negate()
    normal.normalize()
    side = Vector((0, 1, 0))
    width = (y1 - y0) / columns

    def at(y, v, n):
        return foot + up * v + side * y + normal * n

    for row in range(rows):
        v0, v1 = row / rows, (row + 1) / rows
        for column in range(columns):
            a, b = y0 + width * column, y0 + width * (column + 1)
            color = tone(rng)
            face(part, (at(a, v0, lift), at(b, v0, lift), at(b, v1, 0), at(a, v1, 0)), color, towards=normal)
            face(part, (at(a, v0, 0 if row else -lift), at(b, v0, 0 if row else -lift), at(b, v0, lift), at(a, v0, lift)), times(color, (0.7, 0.66, 0.62)), towards=-up)
        for column in range(1, columns):
            y = y0 + width * column
            color = times(tone(rng), (1.0, 0.98, 0.96))
            half, height = cover
            ends = []
            for v, size, base in ((v0, 1.0, lift), (v1, 0.84, 0.0)):
                ends.append([at(y + o * half * size, v, base + n * height * size) for o, n in ((-1, 0), (-0.52, 1), (0.52, 1), (1, 0))])
            low, high = ends
            for i in range(3):
                middle = side * (i - 1) + normal
                face(part, (low[i], low[i + 1], high[i + 1], high[i]), color, towards=middle)
            face(part, low, times(color, (0.72, 0.68, 0.64)), towards=-up)
    return part


def ridge_tiles(part, y0, y1, z, count, rng, *, tone, half=0.052, height=0.050):
    """Large cover tiles along the ridge, each a little over the next."""
    stops = [y0 + (y1 - y0) * i / count for i in range(count + 1)]
    for a, b in zip(stops, stops[1:]):
        color = tone(rng)
        ends = [
            [Vector((x * half * size, y, z + h * height * size)) for x, h in ((-1, -0.62), (-0.6, 0.55), (0, 1), (0.6, 0.55), (1, -0.62))]
            for y, size in ((a, 1.0), (b, 0.88))
        ]
        for i in range(4):
            face(part, (ends[0][i], ends[0][i + 1], ends[1][i + 1], ends[1][i]), color, towards=(i - 1.5, 0, 1))
        face(part, ends[0], times(color, (0.75, 0.7, 0.66)), towards=(0, -1, 0))
    return part


# Ornament -------------------------------------------------------------------------------------


def plate(part, outline, place, *, thickness, facing=(0, -1), bend=None, bevel=0.0, back=True, color=WHITE, material=None):
    """A cut-out: outline is (sideways, up) seen from the front. bend(sideways, up) moves a point
    back. facing is the horizontal direction (x, y) that the front looks to. A bevel makes the front
    narrower than the back, around the middle of the outline, which suits compact shapes. back: whether anybody sees it."""
    front = Vector((*facing, 0)).normalized()
    across = Vector((-front.y, front.x, 0))
    middle = (sum(p[0] for p in outline) / len(outline), sum(p[1] for p in outline) / len(outline))

    def at(point, depth, share=1.0):
        s, u = (m + (p - m) * share for p, m in zip(point, middle))
        behind = bend(s, u) if bend else 0.0
        return Vector(place) + across * s + Vector((0, 0, u)) + front * (depth - behind)

    share = 1 - bevel
    rings = [[at(p, 0) for p in outline], [at(p, thickness * (0.5 if bevel else 1)) for p in outline]]
    if bevel:
        rings.append([at(p, thickness, share) for p in outline])
    solid(part, rings, color, material=material, caps=(back, True))
    return part


def palmette(size):
    """Outline of an acroterion or antefix: a leaf on a narrow foot."""
    half = ((0.34, 0.0), (0.16, 0.16), (0.44, 0.34), (0.47, 0.56), (0.30, 0.86))
    points = [*half, (0, 1.10), *((-x, z) for x, z in reversed(half))]
    return [(x * size, z * size) for x, z in points]


def rod(part, start, end, radius, *, sides=5, color=WHITE, material=None, taper=1.0, caps=(True, True)):
    """A straight round bar in any direction."""
    a, b = Vector(start), Vector(end)
    turn = (b - a).to_track_quat("Z", "Y").to_matrix()
    rings = [[p + turn @ q for q in ring((0, 0, 0), r, r, sides)] for p, r in ((a, radius), (b, radius * taper))]
    solid(part, rings, color, material=material, caps=caps)
    return part
