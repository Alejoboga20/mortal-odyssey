"""GR-02: a philosopher, who argues with a tome. Same skeleton, height and bulk as the soldier, whose hands,
legs and sandals are used as they are. Face, hair and clothing are made here: a pleated linen chiton, a
blue himation over the left shoulder and around the hips, and a leather belt that holds both.

The body under the clothing is not modelled. Clothing is laid on what is below it: see pipeline/drapery.py."""

import math

import bmesh
from mathutils import Matrix, Vector

from generators.characters.soldier import BULK, HAND, HEAD, SKULL, along_arm, cloak_weights, fist, foot, leg, oval, round_section
from generators.characters.soldier import beard as short_beard
from generators.characters.soldier import cap_of_hair
from pipeline import finish, humanoid_clips, humanoid_scholar_clips, scene
from pipeline.drapery import Figure, loop, tint, tuck
from pipeline.hair import lock
from pipeline.humanoid import Humanoid
from pipeline.materials import preset
from pipeline.shapes import Part, bump, interpolate, ring, smoothstep

# Factors that turn linen into hair, from the root to the tip of a lock: the philosopher has no material
# of their own for it, because a person has at most six.
GREY = ((0.20, 0.19, 0.21), (0.70, 0.71, 0.80))
BROWN = ((0.045, 0.034, 0.030), (0.17, 0.125, 0.105))
EYE = (0.10, 0.08, 0.075)
# Factors on the ridge and at the bottom of a fold, by fabric. The blue is sun-bleached wool.
FOLDS = {
    "linen": ((1.0, 1.0, 1.0), (0.52, 0.46, 0.38)),
    "philosopher-blue": ((0.94, 0.87, 0.77), (0.38, 0.38, 0.40)),
}


def shaded(colors, t):
    return tuple(a + (b - a) * t for a, b in zip(*colors))


# Head ---------------------------------------------------------------------------------------

# The soldier's skull below the brow, and a rounder dome above it, because no cap of hair covers this one.
BALD = (
    *[(z, size) for z, size in SKULL if z <= 0.040],
    (0.066, (0.1135, 0.1200, 0.1270)),
    (0.092, (0.1080, 0.1130, 0.1220)),
    (0.116, (0.0970, 0.1010, 0.1110)),
    (0.137, (0.0800, 0.0830, 0.0930)),
    (0.154, (0.0560, 0.0580, 0.0660)),
    (0.165, (0.0260, 0.0270, 0.0320)),
)


def face_y(x, z, out=0.0):
    half_width, front, _ = interpolate(BALD, z)
    inside = max(0.0, 1 - (abs(x) / half_width) ** 2.4)
    return -(front + out) * inside ** (1 / 2.4)


def head(skin, linen, leather, hair):
    """Bigger nose and eyes than under a helmet, a high forehead, and one brow that doubts everything."""

    def features(point):
        x, z = abs(point.x), point.z
        if point.y < 0:
            # Eye sockets.
            point.y += 0.012 * bump(x, 0.048, 0.044) * bump(z, 0.000, 0.045)
            # Brow ridge and cheekbones.
            point.y -= 0.007 * bump(z, 0.048, 0.035) * bump(x, 0.035, 0.085)
            point.y -= 0.008 * bump(x, 0.072, 0.040) * bump(z, -0.048, 0.035)
        return point

    part = Part(skin)
    part.loft([oval((0, 0, z), *interpolate(BALD, z), 20, warp=features) for z in sorted({0.020, *(z for z, _ in BALD)})])

    nose = Part(skin)
    path = ((0, -0.110, 0.040), (0, -0.134, 0.010), (0, -0.160, -0.026), (0, -0.166, -0.046), (0, -0.146, -0.064), (0, -0.112, -0.062))
    sizes = ((0.012, 0.007), (0.012, 0.011), (0.022, 0.015), (0.026, 0.017), (0.022, 0.010), (0.014, 0.004))
    nose.bar(path, [[(-w, -d * 0.6), (-w * 0.5, -d), (w * 0.5, -d), (w, -d * 0.6), (w * 0.7, d), (-w * 0.7, d)] for w, d in sizes])
    part.join(nose)
    # Wine and sun: a painted blush on the nose and the cheeks.
    def blush(point):
        amount = max(bump((point - Vector((0, -0.165, -0.045))).length, 0, 0.060), 0.7 * bump((Vector((abs(point.x), point.y, point.z)) - Vector((0.070, -0.090, -0.045))).length, 0, 0.055))
        return tuple(1 - amount * (1 - channel) for channel in (0.98, 0.70, 0.62))

    part.paint(blush)

    lip = Part(skin)
    lip.bar([(x, y, z) for x, y, z in ((-0.030, -0.112, -0.092), (-0.014, -0.128, -0.096), (0.014, -0.128, -0.096), (0.030, -0.112, -0.090))], [[(-h, 0), (0, -h), (h, 0), (0, h)] for h in (0.004, 0.009, 0.009, 0.004)], side=(0, 0, 1))
    part.join(lip.paint((0.78, 0.52, 0.46)))

    for sign in (-1, 1):
        ear = Part(skin)
        ear.loft([[Vector((sign * x, y, z)) for y, z in ((-0.012, -0.050), (0.018, -0.036), (0.034, 0.018), (0.012, 0.038), (-0.012, 0.014))] for x in (0.104, 0.126)])
        part.join(outwards(ear))

        def on_eye(x, z, out):
            surface = features(Vector((x, face_y(x, z), z)))
            return Vector((sign * x, surface.y - out, z))

        def disc(material, middle, outline, out, bulge, color):
            """A flat fan on the face, with its middle further out."""
            shape = Part(material)
            hub = shape.bm.verts.new(on_eye(*middle, out + bulge))
            rim = [shape.bm.verts.new(on_eye(x, z, out)) for x, z in outline]
            for one, other in zip(rim, rim[1:] + rim[:1]):
                shape.bm.faces.new((hub, other, one) if sign > 0 else (hub, one, other))
            return shape.paint(color)

        above = ((0.019, -0.005), (0.031, 0.009), (0.047, 0.0155), (0.063, 0.012), (0.078, -0.001))
        below = ((0.063, -0.0125), (0.047, -0.0165), (0.031, -0.0130))
        middle = (0.047, -0.001)
        part.join(disc(linen, middle, (*above, *below), 0.0015, 0.0035, (1.5, 1.6, 1.9)))
        iris = [(middle[0] + 0.0135 * math.sin(math.tau * i / 8), middle[1] + 0.0140 * math.cos(math.tau * i / 8)) for i in range(8)]
        part.join(disc(leather, middle, iris, 0.0050, 0.0015, EYE))
        part.join(disc(linen, (0.0435, 0.0055), ((0.0405, 0.0055), (0.0435, 0.0090), (0.0465, 0.0055), (0.0435, 0.0020)), 0.0075, 0.0, (2.0, 2.0, 2.4)))
        for outline, sizes in ((above, (0.003, 0.0070, 0.0085, 0.0075, 0.003)), ((above[-1], *below, above[0]), (0.002, 0.0045, 0.0055, 0.0045, 0.002))):
            lid = Part(skin)
            lid.bar([on_eye(x, z, 0.002) for x, z in outline], [[(-h, 0), (0, -h), (h, 0), (0, h)] for h in sizes], side=(0, 0, 1))
            part.join(lid)
        # Bushy, and the left one rises.
        lift = 0.020 if sign > 0 else 0.0
        inner = 0.010 if sign > 0 else 0.002
        outline = ((0.011, 0.034 + inner), (0.036, 0.043 + lift * 0.8), (0.066, 0.049 + lift), (0.094, 0.034 + lift * 0.7), (0.108, 0.022 + lift * 0.6))
        brow = [(sign * x, face_y(min(x, 0.100), z, 0.006) - 0.004, z) for x, z in outline]
        part.join(lock(linen, brow, (0.010, 0.0175, 0.0165, 0.012, 0.003), side=(0, 0, 1), depth=0.75, shades=(shaded(hair, 0.35), shaded(hair, 0.85))))
    return part


def on_face(angle, z, out):
    """A point around the skull at a height, with the angle from the front in degrees."""
    half_width, front, back = interpolate(BALD, z)
    a = math.radians(angle)
    depth = front if math.cos(a) > 0 else back
    return Vector((math.sin(a) * (half_width + out), -math.cos(a) * (max(depth, 0.06) + out), z))


def long_beard(linen, hair):
    """Carved in two layers of locks that meet below the chin, under a moustache with a will of its own."""
    part = short_beard(linen).paint(shaded(hair, 0.15))
    for index, angle in enumerate((-98, -78, -59, -40, -20, 0, 20, 40, 59, 78, 98)):
        a = abs(angle)
        top = interpolate(((0, -0.118), (40, -0.108), (59, -0.082), (78, -0.044), (98, 0.004)), a)
        length = interpolate(((0, 0.200), (20, 0.182), (40, 0.150), (59, 0.118), (78, 0.092), (98, 0.080)), a)
        root = on_face(angle, top, 0.006)
        turn = 0.010 * (1 if index % 2 else -1)
        path = []
        for t, out, inwards in ((0.0, 0.0, 1.0), (0.30, 0.020, 1.0), (0.66, 0.022, 0.86), (1.0, 0.012, 0.62)):
            away = Vector((root.x, root.y, 0)).normalized()
            place = root + away * out - Vector((0, 0, length * t))
            place.x = place.x * inwards + turn * smoothstep(0.4, 1.0, t)
            place.y -= 0.012 * t * bump(a, 0, 70)
            path.append(place)
        across = (math.cos(math.radians(angle)), math.sin(math.radians(angle)), 0)
        part.join(lock(linen, path, (0.022, 0.029, 0.023, 0.003), side=across, depth=0.62, shades=hair))
    for index, angle in enumerate((-30, -10, 10, 30)):
        side = 1 if angle > 0 else -1
        root = on_face(angle, -0.112, 0.010)
        path = [root, root + Vector((0.004 * side, -0.018, -0.034)), root + Vector((-0.001 * side, -0.020, -0.080)), root + Vector((0.010 * side, -0.014, -0.122 - 0.012 * (index % 2)))]
        part.join(lock(linen, path, (0.012, 0.022, 0.018, 0.003), side=(1, 0, 0), depth=0.7, shades=(shaded(hair, 0.4), shaded(hair, 1.0))))
    for sign in (-1, 1):
        path = [(sign * x, y, z) for x, y, z in ((0.002, -0.140, -0.068), (0.026, -0.148, -0.074), (0.054, -0.134, -0.096), (0.074, -0.124, -0.128), (0.092, -0.124, -0.134))]
        part.join(lock(linen, path, (0.009, 0.0155, 0.0150, 0.0100, 0.002), side=(0, 0, 1), depth=0.8, shades=(shaded(hair, 0.55), shaded(hair, 1.0))))
    return part


def wreath_of_hair(linen, hair):
    """What is left of it: from temple to temple around the back, longer than is practical."""
    part = Part(linen)
    angles = [78 + 17 * index for index in range(13)]
    rows = []
    for t, out in ((0.0, 0.012), (0.35, 0.018), (0.75, 0.014), (1.0, 0.000)):
        row = []
        for angle in angles:
            behind = bump(angle, 180, 110)
            low, high = 0.000 - 0.110 * behind, 0.066 + 0.008 * behind
            row.append(on_face(angle, low + (high - low) * t, out))
        rows.append(row)
    part.loft(rows, closed=False)
    part.paint(shaded(hair, 0.2))
    for index, angle in enumerate(80 + 20 * i for i in range(11)):
        behind = bump(angle, 180, 110)
        flick = 0.014 * (1 if index % 2 else -0.3)
        root = on_face(angle, 0.058 + 0.008 * behind, 0.004)
        away = Vector((root.x, root.y, 0)).normalized()
        across = Vector((-away.y, away.x, 0))
        length = 0.095 + 0.090 * behind
        path = [root, root + away * 0.022 + Vector((0, 0, -length * 0.25)), root + away * 0.026 + across * flick * 0.5 + Vector((0, 0, -length * 0.68)), root + away * 0.042 + across * flick + Vector((0, 0, -length))]
        part.join(lock(linen, path, (0.014, 0.027, 0.024, 0.003), side=across, depth=0.55, shades=hair))
    for sign in (-1, 1):
        # Tufts above the ears, which no comb has ever convinced.
        for start, reach, back, drop in ((0.056, 0.044, 0.042, 0.006), (0.034, 0.052, 0.026, -0.016), (0.010, 0.040, 0.040, -0.034)):
            path = [(sign * 0.102, -0.004, start), (sign * (0.114 + reach * 0.55), back * 0.35, start + 0.010 + drop * 0.2), (sign * (0.114 + reach * 0.9), back * 0.8, start + drop * 0.7), (sign * (0.114 + reach), back * 1.3, start + drop - 0.012)]
            part.join(lock(linen, path, (0.016, 0.021, 0.016, 0.002), side=(0, 0.3, 1), depth=0.75, shades=hair))
    return part


# Clothing -----------------------------------------------------------------------------------

BELT = 0.972
# Height: half width, front, back. Loose linen: a paunch, and cloth that hangs over the belt.
CHEST = (
    (0.965, (0.150, 0.132, 0.112)),
    (0.992, (0.158, 0.146, 0.118)),
    (1.012, (0.174, 0.168, 0.132)),
    (1.050, (0.178, 0.172, 0.136)),
    (1.110, (0.180, 0.164, 0.136)),
    (1.180, (0.188, 0.152, 0.136)),
    (1.250, (0.198, 0.144, 0.138)),
    (1.310, (0.194, 0.128, 0.134)),
    (1.352, (0.166, 0.106, 0.122)),
    (1.386, (0.120, 0.088, 0.104)),
)
SKIRT = (
    (0.285, (0.236, 0.206, 0.226)),
    (0.420, (0.226, 0.198, 0.214)),
    (0.600, (0.214, 0.188, 0.200)),
    (0.800, (0.196, 0.170, 0.172)),
    (0.900, (0.172, 0.150, 0.140)),
    (0.965, (0.150, 0.132, 0.112)),
)


def fold(angle, count, seed=0.0):
    """-1 to 1 around the body. Deep folds beside shallow ones, as cloth falls."""
    wave = math.cos(count * angle + 0.7 * math.sin(2 * angle + seed) + seed)
    return wave * (0.84 + 0.16 * math.sin(3 * angle + 1.7 * seed + 0.6))


def around(centre_y, size, count, displace):
    """A horizontal ring that is displaced outwards by displace(angle)."""
    points = oval((0, centre_y, 0), *size, count, power=2.25)
    for index, point in enumerate(points):
        angle = math.tau * index / count
        away = Vector((point.x, point.y - centre_y, 0)).normalized()
        point += away * displace(angle)
    return points


def lifted(points, z):
    for index, point in enumerate(points):
        point.z = z(index) if callable(z) else z
    return points


def chiton_top(linen):
    """Gathered by the belt, with a wide neck that sags in front."""
    part, count = Part(linen), 36
    rows, folds = [], []
    for z, size in CHEST:
        depth = 0.0050 + 0.0050 * bump(z, 1.0, 0.13)
        points = around(0.004, size, count, lambda a, d=depth: d * fold(a, 9, 0.4))
        folds += [fold(math.tau * i / count, 9, 0.4) for i in range(count)]
        for point in lifted(points, z):
            if point.y < 0:
                # The neck hangs in one deep curve.
                sag = bump(point.x, 0, 0.125) * smoothstep(1.25, 1.386, z)
                point.z -= 0.105 * sag
                point.y -= 0.034 * sag
        rows.append(points)
    part.loft(rows, caps=(False, False))
    return tint(part, folds, *FOLDS[part.materials[0].name])


def chest(skin):
    """What the wide neck shows. Behind, it stays well below the cloth."""
    part = Part(skin)
    rows = []
    for z, size in ((1.235, (0.100, 0.112, 0.070)), (1.318, (0.132, 0.106, 0.080)), (1.358, (0.118, 0.090, 0.080)), (1.392, (0.090, 0.078, 0.080))):
        rows.append(oval((0, 0.006, z), *size, 14))
    part.loft(rows, caps=(False, False))
    return part


def neck(skin):
    part = Part(skin)
    part.loft([oval((0, y, z), r, r, r, 12) for z, y, r in ((1.35, 0.012, 0.086), (1.41, 0.010, 0.068), (1.47, 0.004, 0.064), (1.53, 0.002, 0.066))], caps=(False, False))
    return part


def sleeve(body, linen, bronze):
    """The upper corner of the chiton falls over the arm, pinned along the top with small buttons."""
    top, elbow = body.head("upper_arm_l"), body.head("lower_arm_l")
    axis = (elbow - top).normalized()
    front = Vector((0, -1, 0))
    up = axis.cross(front).normalized()
    up = up if up.z > 0 else -up
    part, count = Part(linen), 16
    rows, folds = [], []
    # From inside the trunk along the collarbone, then down the arm: middle, direction, radius, how far
    # the lower side hangs, depth of the folds.
    inwards = Vector((1, 0, -0.12)).normalized()
    stations = [(Vector((x, 0.010, z)), inwards.lerp(axis, turn).normalized(), radius, 0.0, depth) for x, z, turn, radius, depth in ((0.096, 1.344, 0.0, 0.034, 0.0), (0.134, 1.338, 0.0, 0.056, 0.0), (0.170, 1.328, 0.25, 0.081, 0.003))]
    stations += [(top + axis * along, axis, radius, hang, depth) for along, radius, hang, depth in ((0.018, 0.101, 0.0, 0.004), (0.080, 0.108, 0.012, 0.007), (0.150, 0.119, 0.030, 0.011))]
    for middle, direction, radius, hang, depth in stations:
        above = front.cross(direction).normalized()
        above = above if above.z > 0 else -above
        for index in range(count):
            a = math.tau * index / count
            value = fold(a, 5, 0.9)
            below = (1 - math.cos(a)) / 2
            folds.append(value if depth else 0.3)
            out = above * math.cos(a) + front * math.sin(a)
            rows.append(middle + direction * hang * below + out * (radius + depth * value + hang * below))
    part.loft([rows[i : i + count] for i in range(0, len(rows), count)], caps=(True, False))
    tint(part, folds, *FOLDS[part.materials[0].name])
    for along, radius in ((0.030, 0.106), (0.104, 0.112)):
        button = Part(bronze)
        button.loft([ring((0, 0, h), r, r, 7) for h, r in ((-0.004, 0.016), (0.006, 0.013))], caps=(False, True))
        button.move(Matrix.Translation(top + axis * along + up * radius) @ up.to_track_quat("Z", "Y").to_matrix().to_4x4())
        part.join(button)
    return part


def pleats(angle, z):
    """How far the folds of the long skirt stand out."""
    return (0.005 + 0.024 * smoothstep(0.96, 0.35, z)) * fold(angle, 11)


def skirt(linen, border):
    """Down to the shins, in long folds."""
    part, count = Part(linen), 44
    rows, folds = [], []
    for z in (0.965, 0.880, 0.740, 0.560, 0.400, 0.318, 0.288):
        down = smoothstep(0.96, 0.35, z)
        points = around(0.004, interpolate(SKIRT, z), count, lambda a, z=z: pleats(a, z))
        folds += [fold(math.tau * i / count, 11) for i in range(count)]
        rows.append(lifted(points, lambda i, z=z, d=down: z + 0.012 * d * fold(math.tau * i / count, 5, 1.0)))
    faces = part.loft(rows, caps=(False, False))
    index = part.slot(border)
    for face in faces[-1]:
        face.material_index = index
    return tint(part, folds, *FOLDS[part.materials[0].name])


def skirt_weights(point):
    """Hips, then thighs, then shins. Between the legs the cloth belongs to both."""
    down = 0.96 * smoothstep(0.95, 0.66, point.z)
    shin = 0.80 * smoothstep(0.60, 0.36, point.z)
    left = smoothstep(-0.095, 0.095, point.x)
    result = {"pelvis": 1 - down}
    for side, share in (("l", left), ("r", 1 - left)):
        result[f"upper_leg_{side}"] = down * share * (1 - shin)
        result[f"lower_leg_{side}"] = down * share * shin
    return result


# Where the himation is open in front, over the right leg: angles from the front towards the left.
OPEN_FROM, OPEN_TO = math.radians(-14), math.radians(-52)


def wrap(blue):
    """The himation around the hips: open over the right leg, longest behind the left one."""
    part, columns = Part(blue), 40
    start, turn = OPEN_FROM, math.tau - (OPEN_FROM - OPEN_TO)
    rows, folds = [], []
    for v in (0.0, 0.14, 0.36, 0.62, 0.86, 1.0):
        row = []
        for index in range(columns):
            u = index / (columns - 1)
            angle = start + turn * u
            low = 0.475 + 0.085 * math.cos(angle - math.radians(215)) + 0.075 * bump(u, 1.0, 0.30) + 0.045 * bump(u, 0.0, 0.12)
            z = 0.975 + (low - 0.975) * v
            size = interpolate(SKIRT, z)
            down = smoothstep(0.96, 0.45, z)
            shape = oval((0, 0.004, 0), *size, 360, power=2.25)
            point = shape[round(math.degrees(angle)) % 360].copy()
            away = Vector((point.x, point.y, 0)).normalized()
            # Folds lean, because the cloth is pulled up towards the left hip.
            value = fold(angle + 0.55 * v, 9, 2.1)
            folds.append(value)
            out = 0.016 + 0.028 * down + (0.005 + 0.019 * down) * value - 0.030 * bump(u, 1.0, 0.09) * down
            # Never below the folds of the chiton, nor below one between two columns.
            point += away * max(out, max(pleats(angle + aside, z) for aside in (-0.08, 0, 0.08)) + 0.015)
            point.z = z + 0.012 * v * value
            row.append(point)
        rows.append(row)
    part.loft(rows, closed=False)
    tint(part, folds, *FOLDS[part.materials[0].name]).thicken(0.010)
    return part


def sash(figure, blue):
    """The himation across the chest: from the right hip over the left shoulder and back. Its folds follow
    the edges, as cloth that is pulled."""
    right, left = Vector((-0.150, 0, 1.035)), Vector((0.128, 0, 1.385))
    along = (left - right).normalized()
    up = Vector((-along.z, 0, along.x))
    columns = 38
    across = (-1.0, -0.90, -0.66, -0.44, -0.22, 0.0, 0.22, 0.44, 0.66, 0.90, 1.0)

    def half_width(angle):
        # Gathered at the hip, spread over the shoulder.
        return 0.060 + 0.052 * smoothstep(-0.5, 1.0, math.sin(angle))

    def ridge(angle, position):
        return math.cos(position * 7.1 + 0.8 * math.sin(angle * 2))

    def lift(angle, position):
        return 0.008 + smoothstep(1.0, 0.86, abs(position)) * (0.013 + 0.0085 * ridge(angle, position))

    part = Part(blue)
    part.loft(loop(figure, (right + left) / 2, up, half_width=half_width, across=across, columns=columns, lift=lift, tension=3), caps=(False, False))
    return tint(part, [ridge(math.tau * i / columns, position) for position in across for i in range(columns)], *FOLDS[part.materials[0].name])


def fall(figure, blue):
    """The end of the himation, thrown over the left shoulder: it hangs down the back."""
    columns, rows = 14, 9
    part, grid, folds = Part(blue), [], []
    upwards = Vector((0, 0.45, 1)).normalized()
    for j in range(rows):
        v = j / (rows - 1)
        points = []
        for i in range(columns):
            u = i / (columns - 1)
            hang = smoothstep(0.0, 0.24, v)
            inside = Vector((0.050 + 0.140 * u, 0.0, 1.250))
            over = inside + upwards * ((figure.reach(inside, upwards) or 0.14) + 0.007)
            value = math.cos(u * math.pi * 5.6 + 0.6)
            folds.append(value)
            ripple = value * (0.007 + 0.024 * v)
            x = -0.030 - 0.045 * v + (0.225 + 0.105 * v) * u
            behind = Vector((x, 0.168 + 0.092 * v - 0.050 * abs(2 * u - 0.9) ** 3 * (1 - 0.4 * v) + ripple, 1.360 - (0.70 + 0.12 * u) * v + 0.014 * v * value))
            points.append(over.lerp(behind, hang) if j else over)
        grid.append(points)
    part.loft(grid, closed=False)
    tint(part, folds, *FOLDS[part.materials[0].name]).thicken(0.011)
    return part


def belt(figure, leather, bronze):
    """Lies over everything that it holds."""
    profile = {-1.0: 0.002, -0.8: 0.012, 0.0: 0.010, 0.8: 0.012, 1.0: 0.002}
    rows = loop(figure, (0, 0.004, BELT), (0, 0, 1), half_width=lambda _: 0.025, across=tuple(profile), columns=22, lift=lambda _, position: profile[position], tension=4)
    part = Part(leather)
    part.loft(rows, caps=(False, False))
    front = min(point.y for point in rows[2])
    buckle = Part(bronze)
    buckle.loft([ring((0, 0, h), r, r * 0.9, 10) for h, r in ((-0.006, 0.040), (0.008, 0.040), (0.011, 0.032), (0.005, 0.022), (0.013, 0.008))], caps=(False, True))
    buckle.move(Matrix.Translation((0.0, front - 0.001, BELT)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
    # The loose end of the strap hangs beside it.
    end = Part(leather)
    path = [(0.030, front - 0.006, BELT), (0.052, front - 0.016, BELT - 0.030), (0.058, front - 0.024, BELT - 0.100), (0.056, front - 0.030, BELT - 0.150)]
    end.bar(path, [[(-w, -0.004), (w, -0.004), (w, 0.004), (-w, 0.004)] for w in (0.014, 0.015, 0.016, 0.009)])
    return part.join(buckle).join(end)


def scrolls(linen, leather, border):
    """Two rolled scrolls behind the belt at the left hip, always at hand."""
    part = None
    for x, y, lean, turn, length, radius in ((0.128, -0.140, 14, -12, 0.300, 0.0270), (0.176, -0.098, 24, -2, 0.250, 0.0235)):
        roll = Part(linen)
        half = length / 2
        rings = [ring((0, 0, z), r, r, 9) for z, r in ((-half + 0.014, radius * 0.45), (-half, radius), (half, radius), (half - 0.014, radius * 0.45))]
        roll.loft(rings)
        roll.paint((0.92, 0.84, 0.70))
        rod = Part(leather)
        rod.loft([ring((0, 0, z), r, r, 6) for z, r in ((-half - 0.024, 0.010), (-half - 0.008, 0.010), (half + 0.008, 0.010), (half + 0.024, 0.010))])
        band = Part(border)
        band.loft([ring((0, 0, z), radius + 0.003, radius + 0.003, 9) for z in (half * 0.30, half * 0.52)], caps=(False, False))
        roll.join(rod).join(band)
        roll.move(Matrix.Translation((x, y, BELT + 0.030)) @ Matrix.Rotation(math.radians(lean), 4, "Y") @ Matrix.Rotation(math.radians(turn), 4, "X"))
        part = part.join(roll) if part else roll
    return part


def brooch(figure, bronze):
    """Pins the himation to the chiton below the left collarbone."""
    origin, away = Vector((0.098, 0, 1.300)), Vector((0.18, -1, 0.25)).normalized()
    part = Part(bronze)
    part.loft([ring((0, 0, h), r, r, 9) for h, r in ((-0.006, 0.031), (0.008, 0.031), (0.012, 0.024), (0.008, 0.016), (0.015, 0.007))], caps=(False, True))
    place = origin + away * (figure.reach(origin, away) + 0.002)
    return part.move(Matrix.Translation(place) @ away.to_track_quat("Z", "Y").to_matrix().to_4x4())


def arm(body, skin, leather):
    part = Part(skin)
    stops = ((0.10, 0.038, 0.038), (0.34, 0.054, 0.056), (0.50, 0.058, 0.061), (0.66, 0.055, 0.058), (0.88, 0.046, 0.049), (1.04, 0.047, 0.051), (1.26, 0.053, 0.055), (1.50, 0.048, 0.049), (1.72, 0.0385, 0.040), (1.86, 0.0315, 0.0315), (1.92, 0.020, 0.020))
    part.bar([along_arm(body, t) for t, *_ in stops], [round_section(a * BULK, b * BULK, 10) for _, a, b in stops], side=(0, 1, 0), caps=(False, False))
    # A cord around the wrist, where the hand begins.
    cord = Part(leather)
    stops = ((1.78, 0.034), (1.79, 0.0415), (1.89, 0.0405), (1.90, 0.032))
    cord.bar([along_arm(body, t) for t, _ in stops], [round_section(r * BULK, r * BULK, 9) for _, r in stops], side=(0, 1, 0), caps=(False, False))
    return part.join(cord.paint((0.70, 0.60, 0.52)))


def outwards(part):
    """Turns the faces of closed shapes outwards. The result does not depend on how they were turned before."""
    bm = part.bm
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # That makes each shape agree with itself, but may turn all of it inwards: then its volume is negative.
    waiting, faces = set(bm.faces), list(bm.faces)
    inwards = set()
    for first in faces:
        if first not in waiting:
            continue
        shape, edge = [first], [first]
        waiting.discard(first)
        while edge:
            near = {other for side in edge.pop().edges for other in side.link_faces} & waiting
            waiting -= near
            shape += near
            edge += near
        corners = [[vert.co for vert in face.verts] for face in shape]
        volume = sum(c[0].dot(c[k].cross(c[k + 1])) for c in corners for k in range(1, len(c) - 1))
        if volume < 0:
            inwards.update(shape)
    # Made again from the same corner on, because the corner decides how a face is cut into triangles.
    made = []
    for face in faces:
        verts = list(face.verts)[:: -1 if face in inwards else 1]
        start = min(range(len(verts)), key=lambda k: tuple(round(value, 5) for value in verts[k].co))
        made.append((verts[start:] + verts[:start], face.material_index))
    bmesh.ops.delete(bm, geom=faces, context="FACES_ONLY")
    for verts, material in made:
        bm.faces.new(verts).material_index = material
    return part


def hand(body, skin):
    """The soldier's fist. Without a bracer its back is in view, so its faces must look outwards. This holds
    whether or not the soldier's generator already takes care of it."""
    return outwards(fist(skin)).move(body.socket_matrix("socket_hand_r") @ Matrix.Scale(HAND, 4))


# Assembly -----------------------------------------------------------------------------------


def build(*, robe="linen", cloak="philosopher-blue", hair="grey", style="long"):
    """robe and cloak are presets. hair is "grey" or "brown", style "long" (bald, long beard) or "short"."""
    root = scene.add("character-philosopher")
    body = Humanoid("humanoid-v1", root)
    skin, linen, leather, bronze = preset("skin-olive"), preset("linen"), preset("leather"), preset("bronze-aged")
    inner, outer = preset(robe), preset(cloak)
    shades = {"grey": GREY, "brown": BROWN}[hair]

    skull = head(skin, linen, leather, shades)
    if style == "long":
        skull.join(long_beard(linen, shades)).join(wreath_of_hair(linen, shades))
    else:
        skull.join(short_beard(linen).join(cap_of_hair(linen)).paint(shaded(shades, 0.5)))
    skull.move(Matrix.Translation(HEAD)).weigh({"head": 1.0})
    limbs = skull.join(neck(skin).weigh(body.chain("chest", "neck", "head", blend=0.03)))
    shoulder, axis = body.head("upper_arm_l"), (body.head("lower_arm_l") - body.head("upper_arm_l")).normalized()
    trunk = body.chain("pelvis", "spine", "chest", blend=0.08)

    def draped(point):
        """The trunk, and near a shoulder the arm that lifts the cloth."""
        result = trunk(point)
        side = "l" if point.x > 0 else "r"
        near = Vector((abs(point.x), point.y, point.z)) - shoulder
        share = smoothstep(-0.110, 0.040, near.dot(axis)) * smoothstep(1.10, 1.24, point.z)
        result = {name: weight * (1 - share) for name, weight in result.items()}
        return {**result, f"upper_arm_{side}": share * (0.6 + 0.4 * share), f"clavicle_{side}": share * 0.4 * (1 - share)}

    top = chiton_top(inner)
    left_sleeve = sleeve(body, inner, bronze)
    right_sleeve = left_sleeve.mirrored()
    lower = skirt(inner, outer)
    figure = Figure(top, left_sleeve, right_sleeve, lower, chest(skin))
    band = sash(figure, outer)
    figure.add(band)
    pin = brooch(figure, bronze)
    # What stays covered is left out, so that nothing comes through the cloth when he swings.
    limbs.join(tuck(chest(skin), Figure(top, left_sleeve, right_sleeve, band), margin=0.006, sink=0.010).weigh({"chest": 1.0}))
    left_arm = arm(body, skin, leather).weigh(body.chain("upper_arm_l", "lower_arm_l", "hand_l", blend=0.045))
    right_hand = hand(body, skin).weigh({"hand_r": 1.0})
    left_leg = leg(skin).weigh(body.chain("upper_leg_l", "lower_leg_l", "foot_l", blend=0.05))
    left_foot = foot(skin, leather).weigh({"foot_l": 1.0})
    for part in (left_arm, right_hand, left_leg, left_foot):
        other = part.mirrored()
        limbs.join(part).join(other)
    body.wear("body", limbs, smooth_angle=42)

    hips = wrap(outer)
    figure.add(hips)
    strap = belt(figure, leather, bronze)
    top = tuck(top.join(left_sleeve).join(right_sleeve), Figure(band, strap), margin=0.010, sink=0.012).weigh(draped)
    lower = tuck(lower, Figure(hips, strap), margin=0.012, sink=0.008).weigh(skirt_weights)
    body.wear("chiton", top.join(lower), smooth_angle=30)

    strap.join(scrolls(linen, leather, outer))
    # What hangs below the belt gives way to the thighs, as the cloth under it does.
    strap.weigh(lambda p: skirt_weights(p) if p.z < 0.94 else trunk(p))
    hips.weigh(skirt_weights)
    band.join(pin).weigh(draped)
    back = fall(figure, outer).weigh(cloak_weights)
    body.wear("himation", band.join(hips).join(back), smooth_angle=30)
    body.wear("belt", strap, smooth_angle=36)

    finish.paint(reach=0.12, strength=0.85, ground=True, edges=0.55, above=0.14)
    humanoid_clips.add_all(body)
    humanoid_scholar_clips.add_all(body)
