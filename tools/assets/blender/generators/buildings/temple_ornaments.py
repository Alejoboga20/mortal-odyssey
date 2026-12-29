"""What tells one temple from another: ornaments for the structure of temple.py. Every style gets the
same places, returns parts by node name, and knows nothing about rules of the game."""

import math
from typing import NamedTuple

from mathutils import Matrix, Vector

from generators.armor.round_shield import FRONT as SHIELD_PROFILE
from generators.weapons.hoplite_spear import LEAF
from pipeline.architecture import (
    dyed,
    face,
    palmette,
    plate,
    rod,
    solid,
    times,
)
from pipeline.materials import preset
from pipeline.shapes import Part, ring

IVORY = (0.99, 0.965, 0.92)


class Places(NamedTuple):
    gable: tuple  # Middle of the ornament bases on both gables: (x, y).
    gable_wall: tuple  # y of both gable fields.
    gable_height: float
    gable_size: tuple  # Half width and rise.
    apex: float
    corner_x: float
    corner: float
    plinth: tuple  # Top of the right plinth.
    beam: tuple  # Half width, front, back, bottom and top of the architrave.
    bays_x: tuple  # Middles of the outer spaces between the front columns.
    fields: tuple  # Frieze fields: middle and direction.
    field_heights: tuple
    slope: tuple  # The tiled roof: half width, height of the eaves, rise, and its middle (y).


def frieze(part, places, color):
    """Painted fields between the grooved panels."""
    low, high = places.field_heights
    for (x, y), out in places.fields:
        across = Vector((-out[1], out[0], 0))
        middle = Vector((x, y, 0)) + Vector((*out, 0)) * 0.003
        corners = [middle + across * a + Vector((0, 0, z)) for a, z in ((-0.056, low + 0.006), (0.056, low + 0.006), (0.056, high - 0.014), (-0.056, high - 0.014))]
        face(part, corners, color, towards=(*out, 0))


def gable_fields(part, places, color):
    """The painted ground of both gables."""
    half, rise = places.gable_size
    for sign, y in zip((-1, 1), places.gable_wall):
        z = places.gable_height
        face(part, ((-half * 0.95, y + sign * 0.006, z), (half * 0.95, y + sign * 0.006, z), (0, y + sign * 0.006, z + rise * 0.95)), color, towards=(0, sign, 0))


def gable_middles(places):
    """Where an emblem hangs, with its direction."""
    for sign, y in zip((-1, 1), places.gable_wall):
        yield Vector((0, y + sign * 0.006, places.gable_height + places.gable_size[1] * 0.40)), sign


def corners(places):
    for sign, (_, y) in zip((-1, 1), places.gable):
        for side in (-1, 1):
            yield Vector((side * places.corner_x, y, places.corner)), sign


def plinth_tops(places):
    x, y, z = places.plinth
    for side in (-1, 1):
        yield Vector((side * x, y, z)), side


def brazier(part, place, material, coals):
    """A bronze bowl on three legs, unlit."""
    for i in range(3):
        angle = math.tau * i / 3 + math.pi / 6
        out = Vector((math.cos(angle), math.sin(angle), 0))
        rod(part, place + out * 0.050, place + out * 0.034 + Vector((0, 0, 0.115)), 0.0085, sides=4, material=material, caps=(False, False))
    profile = ((0.095, 0.022), (0.112, 0.050), (0.158, 0.068), (0.150, 0.052))
    solid(part, [ring(place + Vector((0, 0, z)), r, r, 9) for z, r in profile], material=material, caps=(True, False))
    heap = [ring(place + Vector((0, 0, z)), r, r, 5) for z, r in ((0.146, 0.054), (0.166, 0.024))]
    solid(part, heap, (0.42, 0.36, 0.34), material=coals, caps=(False, True))


def banner(part, middle, *, width, drop, out, cloth, border, thickness=0.010):
    """Hanging linen with a border and a pointed end. The rod is separate. Bulges a little."""
    front = Vector((*out, 0))
    across = Vector((-out[1], out[0], 0))
    xs = (-0.5, -0.36, 0.0, 0.36, 0.5)
    zs = (0.0, 0.09, 0.50, 0.80, 0.90)

    def at(x, z, back):
        point = 0.13 * (1 - 2 * abs(x)) if z >= 0.80 else 0.0
        wave = 0.016 * math.sin(z * 5.2) * (1 - 0.6 * abs(x)) + 0.005 * math.cos(x * 12)
        return Vector(middle) + across * x * width - Vector((0, 0, (z + point * (1 if z > 0.85 else 0.9)) * drop)) + front * (wave - back)

    for i in range(4):
        for j in range(4):
            is_border = i in (0, 3) or j in (0, 3)
            for back in (0.0, thickness):
                quad = (at(xs[i], zs[j], back), at(xs[i + 1], zs[j], back), at(xs[i + 1], zs[j + 1], back), at(xs[i], zs[j + 1], back))
                face(part, quad, border if is_border else cloth, towards=front * (-1 if back else 1))
    for j in range(4):
        for x, sign in ((-0.5, -1), (0.5, 1)):
            face(part, (at(x, zs[j], 0), at(x, zs[j + 1], 0), at(x, zs[j + 1], thickness), at(x, zs[j], thickness)), border, towards=across * sign)
    for i in range(4):
        face(part, (at(xs[i], 0.90, 0), at(xs[i + 1], 0.90, 0), at(xs[i + 1], 0.90, thickness), at(xs[i], 0.90, thickness)), border, towards=(0, 0, -1))


def banners(places, cloth, border, metal, tone=(1, 1, 1)):
    """Two in front and two behind, on rods below the architrave. Returns their middles too."""
    linen = Part(preset("limestone"))
    _, front, back, _, top = places.beam
    spots = []
    for sign, wall in ((-1, front), (1, back)):
        for x in places.bays_x:
            place = Vector((x, wall + sign * 0.034, top - 0.024))
            rod(linen, place - Vector((0.165, 0, 0)), place + Vector((0.165, 0, 0)), 0.0115, material=metal, color=tone)
            banner(linen, place + Vector((0, sign * 0.004, 0)), width=0.285, drop=0.70, out=(0, sign), cloth=cloth, border=border)
            spots.append((place + Vector((0, sign * 0.018, -0.33)), sign))
    return linen, spots


# Above the cover tiles.
CLOTH_HEIGHT = 0.060


def on_slopes(places, share):
    """For both slopes, the matrix that lays a thing on the cloth: what stood upright and looked to the
    front (-Y) then lies with its top towards the ridge. share: 0 at the eaves, 1 at the ridge."""
    half, eave, rise, middle = places.slope
    for side in (-1, 1):
        up = Vector((-side * half, 0, rise)).normalized()
        normal = Vector((side * rise, 0, half)).normalized()
        place = Vector((side * half * (1 - share), middle, eave + rise * share)) + normal * (CLOTH_HEIGHT + 0.002)
        across = (-normal).cross(up)
        yield Matrix.Translation(place) @ Matrix((across, -normal, up)).transposed().to_4x4()


def roof_cloth(part, places, cloth, border, *, width=0.98, reach=0.80, hem=0.075):
    """A cloth over the ridge that hangs down both slopes: the color of the god, seen from above."""
    half, eave, rise, middle = places.slope
    slant = math.hypot(half, rise) / half
    thickness = Vector((0, 0, 0.016))

    def at(x, y):
        bump = 0.026 * max(0.0, 1 - abs(x) / 0.075)  # Over the ridge tiles.
        return Vector((x, y, eave + rise * (1 - abs(x) / half) + CLOTH_HEIGHT * slant + bump))

    end = half * reach
    xs = (-end, -end + hem, -0.075, 0.0, 0.075, end - hem, end)
    ys = [middle + y for y in (-width / 2, -width / 2 + hem, width / 2 - hem, width / 2)]
    for i, (a, b) in enumerate(zip(xs, xs[1:])):
        for j, (c, d) in enumerate(zip(ys, ys[1:])):
            is_border = i in (0, 5) or j in (0, 2)
            face(part, (at(a, c), at(b, c), at(b, d), at(a, d)), border if is_border else cloth, towards=(0, 0, 1))
        for y, sign in ((ys[0], -1), (ys[-1], 1)):
            face(part, (at(a, y), at(b, y), at(b, y) - thickness, at(a, y) - thickness), border, towards=(0, sign, 0))
    for x, sign in ((xs[0], -1), (xs[-1], 1)):
        face(part, (at(x, ys[0]), at(x, ys[-1]), at(x, ys[-1]) - thickness, at(x, ys[0]) - thickness), border, towards=(sign, 0, 0))


# Plain ----------------------------------------------------------------------------------------


def plain_style(places):
    """No god yet: marble leaves on the roof, a round shield of stone in the gable, unlit bowls."""
    leaves = Part(preset("marble"))
    for sign, (x, y) in zip((-1, 1), places.gable):
        plate(leaves, palmette(0.165), (x, y - sign * 0.014, places.apex), thickness=0.028, facing=(0, sign), bevel=0.14, color=IVORY)
    for place, sign in corners(places):
        plate(leaves, palmette(0.115), place - Vector((0, sign * 0.012, 0)), thickness=0.024, facing=(0, sign), bevel=0.14, color=IVORY)
    emblem = Part(preset("marble"))
    for place, sign in gable_middles(places):
        rings = []
        for out, r in ((0.0, 0.104), (0.024, 0.098), (0.012, 0.078), (0.018, 0.036), (0.036, 0.018)):
            rings.append([place + Vector((p.x, sign * out, p.y)) for p in ring((0, 0, 0), r, r, 12)])
        solid(emblem, rings, IVORY, caps=(False, True))
    bowls = Part(preset("bronze"))
    for place, _ in plinth_tops(places):
        brazier(bowls, place, preset("bronze"), preset("dark-wood"))
    return {"ornament-roof": leaves, "ornament-gable": emblem, "ornament-entrance": bowls}


# Zeus -----------------------------------------------------------------------------------------

# On gold, the color of the shared bronze.
BRONZE_ON_GOLD = dyed("bronze", "gold")


def zigzag(size):
    """Outline of a falling bolt, with its middle at the origin."""
    points = ((0.12, 0.50), (-0.24, -0.06), (-0.03, -0.04), (-0.15, -0.50), (0.25, 0.10), (0.04, 0.08), (0.34, 0.50))
    return [(x * size, z * size) for x, z in points]


def thunderbolt(part, middle, size, sign, material):
    """The weapon of Zeus as on Greek coins: a bundle with a long point and two jagged ones on
    either side."""
    front = Vector((0, sign, 0))

    def bar(points, widths, depth):
        rings = []
        for index, (x, z) in enumerate(points):
            before, after = points[max(0, index - 1)], points[min(len(points) - 1, index + 1)]
            along = Vector((after[0] - before[0], 0, after[1] - before[1])).normalized()
            across = Vector((-along.z, 0, along.x))
            centre = middle + Vector((x, 0, z)) * size + front * depth
            w = widths[index] * size
            rings.append([centre + across * w, centre + front * w * 0.8, centre - across * w, centre - front * w * 0.8])
        solid(part, rings, material=material)

    for side in (-1, 1):
        bar([(side * x, 0) for x in (0.02, 0.14, 0.24, 0.50)], (0.032, 0.056, 0.040, 0.004), 0.020)
        for up in (-1, 1):
            path = [(0.05, 0.02), (0.15, 0.105), (0.23, 0.060), (0.42, 0.120)]
            bar([(side * x, up * z) for x, z in path], (0.026, 0.032, 0.030, 0.003), 0.014)
    solid(
        part,
        [[middle + Vector((x * size, 0, 0)) + front * 0.020 + Vector((0, p.x, p.y)) for p in ring((0, 0, 0), r * size, r * size, 8)] for x, r in ((-0.045, 0.050), (-0.030, 0.072), (0.030, 0.072), (0.045, 0.050))],
        material=material,
    )


WING = (
    (0.020, 0.115), (0.060, 0.175), (0.120, 0.235), (0.200, 0.265), (0.262, 0.250), (0.236, 0.205),
    (0.246, 0.170), (0.205, 0.152), (0.206, 0.112), (0.160, 0.112), (0.152, 0.072), (0.105, 0.082), (0.040, 0.060),
)


def eagle(part, place, size, sign, *, material=None):
    """Perched, wings raised, looking ahead."""
    base = Vector(place)

    def at(x, y, z):
        return base + Vector((x, sign * -y, z)) * size

    # Height, how far back, half width, half depth: from the tail to the crown of the head.
    body = ((0.030, 0.030, 0.026, 0.024), (0.080, 0.006, 0.052, 0.046), (0.150, -0.010, 0.056, 0.050), (0.205, -0.004, 0.034, 0.034), (0.238, -0.012, 0.034, 0.038), (0.268, -0.006, 0.016, 0.018))
    solid(part, [[at(p.x, p.y, z) for p in ring((0, y, 0), w, d, 7)] for z, y, w, d in body], material=material)
    rim = [at(x, -0.040, z) for x, z in ((-0.014, 0.236), (0.0, 0.226), (0.014, 0.236), (0.0, 0.252))]
    solid(part, [rim, [at(x * 0.1, -0.088, 0.224) for x in (-0.01, 0, 0.01, 0)]], material=material)
    for side in (-1, 1):
        wing = [(side * x * size, z * size) for x, z in WING]
        plate(part, wing, at(0, 0.020, 0), thickness=0.022 * size, facing=(0, sign), bend=lambda s, u: abs(s) * 0.34, bevel=0.10, material=material)
        rod(part, at(side * 0.022, -0.004, 0.0), at(side * 0.024, 0.0, 0.075), 0.013 * size, sides=5, material=material)
    tail = [(x * size, z * size) for x, z in ((-0.030, 0.075), (0.030, 0.075), (0.062, -0.035), (0.0, -0.052), (-0.062, -0.035))]
    plate(part, tail, at(0, 0.052, 0.035), thickness=0.014 * size, facing=(0, sign), bend=lambda s, u: -u * 0.4, material=material)


def zeus(places):
    """Lightning, an eagle on the ridge, gold, and a muted Aegean blue."""
    gold = preset("gold")
    blue = times(dyed("aegean", "limestone"), (0.92, 0.92, 0.95))
    pale = times(dyed("linen", "limestone"), (1, 1, 0.98))
    paint = Part(preset("limestone"))
    frieze(paint, places, blue)
    gable_fields(paint, places, blue)
    for place, sign in gable_middles(places):
        thunderbolt(paint, place - Vector((0, 0, 0.012)), 0.72, sign, gold)

    crown = Part(gold)
    (_, front), (_, back) = places.gable
    eagle(crown, (0, front, places.apex), 1.35, -1)
    plate(crown, zigzag(0.32), (0, back + 0.014, places.apex + 0.156), thickness=0.034, facing=(0, 1), bevel=0.12)
    for place, sign in corners(places):
        # Diagonal at the corners, to be seen from the front and from the side.
        out = Vector((math.copysign(1, place.x), sign, 0)).normalized()
        plate(crown, zigzag(0.27), place + Vector((0, 0, 0.130)) - out * 0.015, thickness=0.030, facing=out[:2], bevel=0.12)

    cloth, spots = banners(places, blue, pale, gold, BRONZE_ON_GOLD)
    for spot, sign in spots:
        plate(cloth, zigzag(0.32), spot, thickness=0.010, facing=(0, sign), color=dyed("gold", "limestone"))
    roof_cloth(cloth, places, blue, pale)
    for lay in on_slopes(places, 0.55):
        bolt = Part(gold)
        plate(bolt, zigzag(0.60), (0, 0, 0), thickness=0.034, back=False, bevel=0.12)
        cloth.join(bolt.move(lay))
    bowls = Part(preset("bronze"))
    for place, _ in plinth_tops(places):
        brazier(bowls, place, preset("bronze"), preset("dark-wood"))
    return {"ornament-gable": paint, "ornament-roof": crown, "ornament-banners": cloth, "ornament-entrance": bowls}


# Ares -----------------------------------------------------------------------------------------


def votive_shield(part, middle, radius, front, *, sides, red, ivory, bronze, tilt=0.0):
    """The approved round shield as a decoration: its profile and its sun, with fewer sides."""
    scale = radius / SHIELD_PROFILE[1][0]
    rows = [SHIELD_PROFILE[i] for i in ((1, 3, 5, 7, 9, 11) if sides >= 14 else (1, 6, 8, 11))]
    outer = 2 if sides >= 14 else 1
    front = Vector(front).normalized()
    turn = front.to_track_quat("Z", "Y").to_matrix() @ Matrix.Rotation(tilt, 3, "Z")
    rings = [[Vector(middle) + turn @ Vector((p.x, p.y, h * scale)) for p in ring((0, 0, 0), r * scale, r * scale, sides)] for r, h in rows]
    for i, (low, high) in enumerate(zip(rings, rings[1:])):
        for j in range(sides):
            k = (j + 1) % sides
            quad = (low[j], low[k], high[k], high[j])
            if i == outer:
                # Two neighbouring faces make one ray of the sun.
                ray, rest = ((quad[0], quad[2], quad[3]), (quad[0], quad[1], quad[2])) if j % 2 else ((quad[1], quad[2], quad[3]), (quad[0], quad[1], quad[3]))
                face(part, ray, ivory, material=preset("limestone"), towards=front)
                face(part, rest, red, material=preset("limestone"), towards=front)
            else:
                outwards = front * 0.4 + ((low[j] + low[k]) / 2 - Vector(middle)) * (1 if i < outer else 0.2)
                face(part, quad, material=bronze, towards=outwards)
    face(part, rings[-1], material=bronze, towards=front)


def votive_spear(part, foot, tip, thickness, *, wood, bronze, facing, color=(1, 1, 1)):
    """The approved spear, thicker, as it has to be at this size."""
    foot, tip = Vector(foot), Vector(tip)
    along = (tip - foot).normalized()
    leaf = thickness * 13
    neck = tip - along * leaf
    rod(part, foot, neck, thickness, sides=5, material=wood, color=color, caps=(False, False))
    front = (Vector(facing) - along * Vector(facing).dot(along)).normalized()
    across = along.cross(front)
    rings = [[neck + along * (z - 0.04) / 0.275 * leaf + across * w * 1.15 / 0.275 * leaf * a + front * t * 1.9 / 0.275 * leaf * b for a, b in ((0, -1), (1, 0), (0, 1), (-1, 0))] for z, w, t in (LEAF[0], LEAF[2])]
    rings.append([tip + (across * a + front * b) * thickness * 0.08 for a, b in ((0, -1), (1, 0), (0, 1), (-1, 0))])
    solid(part, rings, color, material=bronze)


def ares(places):
    """Shields and spears, bronze, and a deep muted red."""
    bronze, wood = preset("bronze"), preset("dark-wood")
    red = times(dyed("soldier-red", "limestone"), (0.98, 0.92, 0.92))
    ivory = dyed("linen", "limestone")
    shield = {"red": red, "ivory": ivory, "bronze": bronze}
    paint = Part(preset("limestone"))
    frieze(paint, places, red)
    gable_fields(paint, places, red)
    for place, sign in gable_middles(places):
        for side in (-1, 1):
            votive_spear(paint, place + Vector((side * 0.34, sign * 0.012, -0.115)), place + Vector((-side * 0.30, sign * 0.012, 0.085)), 0.0105, wood=bronze, bronze=bronze, facing=(0, sign, 0))
        votive_shield(paint, place + Vector((0, sign * 0.020, 0)), 0.122, (0, sign, 0), sides=14, **shield)

    trophies = Part(bronze)
    for sign, (_, y) in zip((-1, 1), places.gable):
        for side in (-1, 1):
            votive_spear(trophies, (side * 0.085, y, places.apex), (-side * 0.165, y, places.apex + 0.42), 0.013, wood=wood, bronze=bronze, facing=(0, sign, 0))
        votive_shield(trophies, (0, y + sign * 0.026, places.apex + 0.145), 0.142, (0, sign, 0.12), sides=12, **shield)
    for place, sign in corners(places):
        votive_spear(trophies, place, place + Vector((0, 0, 0.30)), 0.016, wood=wood, bronze=bronze, facing=(0, sign, 0))

    cloth, spots = banners(places, red, ivory, bronze)
    linen = preset("limestone")
    for spot, sign in spots:
        votive_spear(cloth, spot - Vector((0, 0, 0.20)), spot + Vector((0, 0, 0.22)), 0.0115, wood=linen, bronze=linen, facing=(0, sign, 0), color=ivory)
    # A trophy on each slope, as large as the roof allows.
    roof_cloth(cloth, places, red, ivory)
    for lay in on_slopes(places, 0.52):
        trophy = Part(bronze)
        for side in (-1, 1):
            votive_spear(trophy, (side * 0.40, -0.012, -0.28), (-side * 0.46, -0.012, 0.33), 0.018, wood=bronze, bronze=bronze, facing=(0, -1, 0))
        votive_shield(trophy, (0, -0.030, 0), 0.235, (0, -1, 0), sides=14, **shield)
        cloth.join(trophy.move(lay))

    guards = Part(bronze)
    for place, side in plinth_tops(places):
        votive_spear(guards, place + Vector((side * 0.030, 0.042, 0)), place + Vector((side * 0.030, 0.050, 0.62)), 0.0115, wood=wood, bronze=bronze, facing=(0, -1, 0))
        votive_shield(guards, place + Vector((-side * 0.004, -0.018, 0.112)), 0.112, (0, -1, 0.26), sides=12, **shield)
    return {"ornament-gable": paint, "ornament-roof": trophies, "ornament-banners": cloth, "ornament-entrance": guards}


STYLES = {"plain": plain_style, "zeus": zeus, "ares": ares}
