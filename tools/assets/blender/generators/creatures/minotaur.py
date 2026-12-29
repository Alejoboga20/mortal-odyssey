"""GR-06: the Minotaur, 1.6 times as tall as a person and three times as broad. The body, the head and the hands
are sculpted as blended muscles (pipeline/sculpt.py); horns, hooves, fur and equipment are built on their
surface. The axe is an asset of its own. See docs/art-direction/GR-06-MINOTAUR.md."""

import math
import random

import bmesh
import numpy as np
from mathutils import Matrix, Vector

from pipeline import finish, minotaur_clips, scene
from pipeline.creature import HoofedBiped
from pipeline.materials import preset
from pipeline.sculpt import Field, ellipsoid, fade, limb, sculpt, shade, tint, weigh
from pipeline.shapes import Part, bump, interpolate, ring, smoothstep

SKULL = Vector((0, -0.44, 2.58))
# The face looks down at people.
FACE = Matrix.Translation(SKULL) @ Matrix.Rotation(math.radians(34), 4, "X")


def face_outwards(part):
    """For closed shapes whose rings run the other way round, which leaves their faces inside out."""
    bmesh.ops.recalc_face_normals(part.bm, faces=part.bm.faces)


def face(x, y, z):
    """A place in the axes of the face: -Y is towards the nose."""
    return FACE @ Vector((x, y, z))


# Anatomy ------------------------------------------------------------------------------------


def torso_field():
    field = Field()
    field.add(ellipsoid((0, 0.05, 1.27), (0.35, 0.27, 0.21)))
    field.add(ellipsoid((0, 0.0, 1.50), (0.335, 0.275, 0.26)), 0.10)
    field.add(ellipsoid((0, 0.02, 1.95), (0.50, 0.37, 0.40)), 0.12)
    # Hump and trapezius: the highest point of the back carries the head in front of it.
    field.add(ellipsoid((0, 0.17, 2.32), (0.36, 0.29, 0.27), (-20, 0, 0)), 0.14)
    field.add(limb((0.12, 0.05, 2.44), (0.60, 0.02, 2.33), 0.175, 0.13), 0.10)
    # Back: wide lats that taper to the waist, shoulder blades, and the furrow of the spine.
    field.add(ellipsoid((0.37, 0.13, 1.92), (0.18, 0.20, 0.35), (0, 14, 0)), 0.07)
    field.add(ellipsoid((0.25, 0.32, 2.16), (0.18, 0.11, 0.20), (0, 20, 0)), 0.07)
    field.add(limb((0.085, 0.20, 1.36), (0.11, 0.27, 1.86), 0.095, 0.115), 0.09)
    # Chest, stomach and flanks.
    field.add(ellipsoid((0.250, -0.245, 2.10), (0.285, 0.135, 0.205), (-10, -8, -20)), 0.045)
    for height, width, depth in ((1.79, 0.105, -0.262), (1.635, 0.100, -0.250), (1.485, 0.092, -0.235)):
        field.add(ellipsoid((0.090, depth, height), (width, 0.066, 0.086)), 0.035)
    for step in range(3):
        field.add(ellipsoid((0.335 - 0.012 * step, -0.140 + 0.015 * step, 1.835 - 0.105 * step), (0.075, 0.13, 0.050), (0, 26, 25)), 0.05)
    field.add(ellipsoid((0.27, -0.05, 1.47), (0.100, 0.190, 0.17)), 0.07)
    # Neck: as wide as the head, rising from the hump.
    field.add(limb((0, 0.00, 2.34), (0, -0.33, 2.50), 0.28, 0.20), 0.10)
    field.add(limb((0.10, -0.12, 2.20), (0.10, -0.36, 2.40), 0.09, 0.085), 0.06)
    return field


def arm_axes(body):
    shoulder, elbow, wrist = (body.head(name) for name in ("upper_arm_l", "lower_arm_l", "hand_l"))
    upper = elbow - shoulder
    out = Vector((-upper.z, 0, upper.x)).normalized()
    along = lambda t: shoulder.lerp(elbow, t) if t <= 1 else elbow.lerp(wrist, t - 1)
    return along, out, Vector((0, -1, 0))


def arm_field(body):
    along, out, front = arm_axes(body)
    field = Field()
    field.add(limb(along(0.0), along(1.0), 0.150, 0.112))
    # Deltoid in three heads, biceps, triceps.
    field.add(limb(along(-0.02) + out * 0.070, along(0.42) + out * 0.070, 0.185, 0.080), 0.035)
    field.add(limb(along(0.0) + front * 0.105, along(0.36) + front * 0.065, 0.142, 0.070), 0.024)
    field.add(limb(along(0.0) - front * 0.105, along(0.34) - front * 0.065, 0.142, 0.070), 0.024)
    field.add(limb(along(0.46) + front * 0.078 - out * 0.01, along(0.80) + front * 0.056, 0.122, 0.082), 0.03)
    field.add(limb(along(0.36) - front * 0.080 - out * 0.01, along(0.72) - front * 0.066, 0.118, 0.078), 0.03)
    field.add(ellipsoid(along(1.0) - front * 0.070, (0.072, 0.055, 0.075)), 0.04)
    # Forearm: heavy below the elbow, with two muscles that cross to the wrist.
    field.add(limb(along(1.04), along(2.0), 0.130, 0.090), 0.05)
    field.add(limb(along(0.96) + out * 0.080, along(1.52) + out * 0.035, 0.098, 0.074), 0.035)
    field.add(limb(along(1.14) - out * 0.060 + front * 0.01, along(1.55) - out * 0.032, 0.094, 0.068), 0.035)
    return field


def leg_field(body):
    hip, knee, hock, fetlock = (body.head(f"{name}_l") for name in ("upper_leg", "lower_leg", "foot", "toe"))
    field = Field()
    field.add(limb(hip + Vector((0.02, 0.02, 0.0)), knee, 0.215, 0.135))
    field.add(limb(hip + Vector((0.03, -0.09, -0.06)), knee + Vector((0.0, -0.01, 0.06)), 0.165, 0.112), 0.05)
    field.add(limb(hip + Vector((0.08, 0.0, -0.05)), knee + Vector((0.05, 0.03, 0.10)), 0.160, 0.085), 0.04)
    field.add(ellipsoid(hip + Vector((-0.005, 0.17, -0.02)), (0.185, 0.165, 0.190)), 0.05)
    field.add(ellipsoid(knee + Vector((0, -0.035, 0.0)), (0.078, 0.062, 0.085)), 0.04)
    # The calf bulges high and becomes a tendon that ends at the point of the hock.
    field.add(limb(knee, hock, 0.138, 0.084), 0.05)
    field.add(limb(knee.lerp(hock, 0.18) + Vector((0.01, 0.060, 0.02)), knee.lerp(hock, 0.62) + Vector((0, 0.045, 0.01)), 0.125, 0.078), 0.04)
    field.add(ellipsoid(hock + Vector((0, 0.030, 0.020)), (0.080, 0.080, 0.095)), 0.04)
    field.add(limb(hock, fetlock, 0.092, 0.086), 0.04)
    field.add(ellipsoid(fetlock + Vector((0, 0.0, -0.01)), (0.104, 0.108, 0.080)), 0.04)
    field.add(limb(fetlock, fetlock + Vector((0.002, -0.045, -0.08)), 0.080, 0.090), 0.04)
    return field


def together(torso, arm, leg):
    field = Field()
    field.add(torso)
    field.add(arm, 0.075)
    field.add(leg, 0.06)
    return field


def head_field():
    """In the axes of the face: long skull, brow over deep eyes, broad muzzle."""
    field = Field()
    field.add(ellipsoid((0, 0.03, -0.01), (0.175, 0.200, 0.165)))
    field.add(ellipsoid((0, -0.10, 0.055), (0.140, 0.170, 0.100)), 0.06)
    # The roots of the horns are part of the skull.
    field.add(limb((0.08, 0.01, 0.08), (0.170, 0.02, 0.105), 0.100, 0.098), 0.05)
    # The nose: narrow below the eyes, then the broad muzzle.
    field.add(limb((0, -0.16, 0.010), (0, -0.40, -0.020), 0.112, 0.100), 0.05)
    field.add(ellipsoid((0, -0.455, -0.045), (0.150, 0.105, 0.108)), 0.05)
    field.add(ellipsoid((0.078, -0.500, -0.010), (0.062, 0.058, 0.058)), 0.03)
    # Cheeks, jaw and chin.
    field.add(ellipsoid((0.105, -0.080, -0.100), (0.078, 0.150, 0.115), (18, 0, 0)), 0.05)
    field.add(limb((0.040, -0.14, -0.170), (0.030, -0.42, -0.150), 0.070, 0.055), 0.05)
    field.add(limb((0.110, -0.10, -0.030), (0.080, -0.34, -0.055), 0.042, 0.026), 0.04)
    field.cut(limb((0, -0.56, -0.125), (0.150, -0.36, -0.098), 0.013, 0.011), 0.022)
    # Eyes lie deep under a heavy, angry brow.
    field.cut(ellipsoid((0.148, -0.205, 0.020), (0.050, 0.058, 0.036), (0, 0, 20)), 0.03)
    field.add(limb((0.060, -0.245, 0.055), (0.165, -0.130, 0.090), 0.034, 0.040), 0.025)
    field.cut(ellipsoid((0.086, -0.556, -0.004), (0.028, 0.034, 0.022), (0, 25, 20)), 0.016)
    return field


def hand_field(*, closed):
    """In the axes of the right socket, as every item: the grip runs along Z with the thumb on top, the back of the
    hand faces -Y, and X points away from the wrist."""
    field = Field(mirror=False)
    field.add(limb((-0.21, 0.0, 0), (-0.11, -0.025, 0), 0.082, 0.088))
    field.add(ellipsoid((-0.020, -0.062, 0), (0.125, 0.048, 0.122)), 0.05)
    for index in range(4):
        z = -0.090 + 0.060 * index
        size = (0.92, 1.0, 1.04, 0.98)[index]
        if closed:
            path = ((0.040, -0.072), (0.092, -0.040), (0.096, 0.026), (0.048, 0.066), (-0.015, 0.058))
        else:
            z *= 1.12
            path = ((0.050, -0.066), (0.130, -0.060), (0.190, -0.010), (0.200, 0.055))
        points = [(x * size, y, z + (0 if closed else (index - 1.5) * 0.10 * x)) for x, y in path]
        finger = Field(mirror=False)
        radii = (0.036, 0.034, 0.032, 0.030, 0.024)
        for i, (a, b) in enumerate(zip(points, points[1:])):
            finger.add(limb(a, b, radii[i], radii[i + 1]), 0.012)
        field.add(finger, 0.014)
    thumb = Field(mirror=False)
    path = ((-0.120, 0.010, 0.060), (-0.035, 0.060, 0.105), (0.045, 0.092, 0.085)) if closed else ((-0.120, 0.010, 0.070), (-0.050, 0.070, 0.130), (0.030, 0.120, 0.130))
    for (a, b), (ra, rb) in zip(zip(path, path[1:]), ((0.050, 0.040), (0.040, 0.027))):
        thumb.add(limb(a, b, ra, rb), 0.02)
    field.add(thumb, 0.02)
    return field


# Color --------------------------------------------------------------------------------------

# Vertex colors can only darken much, so the material has the palest tone of the hide, on muzzle and belly. All tints
# below are relative to the ordinary skin.
SKIN = (0.76, 0.66, 0.60)
HIDE, PALE, FUR, NOSE = (1.0, 1.0, 1.0), (1.60, 1.75, 1.80), (0.40, 0.31, 0.25), (0.10, 0.075, 0.07)


# The mane is dark with chestnut tips. The legs are lighter, and palest above the hooves, so that mane, legs and
# hooves stay apart from the board camera.
CHESTNUT, SHANK, FEATHER = (0.66, 0.50, 0.40), (0.62, 0.56, 0.50), (1.25, 1.30, 1.25)


def skin_tone(color):
    return tuple(a * b for a, b in zip(color, SKIN))


def mixed(a, b, share):
    return np.asarray(a) + (np.asarray(b) - np.asarray(a)) * share[:, None]


def hide_color(field):
    """Reddish on the back and the arms, paler in front, almost black towards the hooves. Creases are dark and
    bulges light, as after a wash and a dry brush."""

    def color(points):
        x, y, z = np.abs(points[:, 0]), points[:, 1], points[:, 2]
        base = np.tile(np.array(HIDE), (len(points), 1))
        front = fade(-0.05, -0.28, y) * fade(0.42, 0.22, x) * fade(1.2, 1.4, z) * fade(2.4, 2.1, z)
        base = mixed(base, PALE, 0.42 * front)
        base = mixed(base, (0.50, 0.40, 0.34), 0.85 * fade(0.1, 0.35, y) * fade(1.5, 1.9, z))
        # Under the mane, so that no bare skin shows between its locks when the head goes up.
        base = mixed(base, FUR, 0.9 * fade(2.12, 2.26, z) * fade(0.46, 0.34, x) * fade(-0.34, -0.22, y))
        base = mixed(base, SHANK, 0.94 * fade(1.22, 0.86, z) * fade(0.75, 0.6, x))
        base = mixed(base, (0.42, 0.33, 0.28), fade(1.55, 1.15, z) * fade(0.85, 0.95, x))
        hollow = field.hollow(points, 0.06)
        dark, light = fade(0.03, 0.55, hollow), fade(0.0, -0.10, hollow)
        return base * (1 - 0.72 * dark)[:, None] * (1 + 0.20 * light)[:, None] * SKIN

    return color


def head_color(field):
    def color(points):
        local = field.local(points)
        x, y, z = np.abs(local[:, 0]), local[:, 1], local[:, 2]
        base = np.tile(np.array((0.62, 0.52, 0.46)), (len(points), 1))
        base = mixed(base, FUR, 0.65 * fade(-0.10, 0.06, y))
        # A pale ring around a dark nose, as cattle have.
        base = mixed(base, PALE, 0.75 * fade(-0.26, -0.40, y))
        base = mixed(base, NOSE, fade(-0.475, -0.520, y) * fade(-0.085, -0.060, z))
        # Dark around the eyes.
        near = np.linalg.norm((local - np.array((0, -0.205, 0.02))) * np.array((0, 1, 1.4)), axis=1)
        base = mixed(base, FUR, 0.75 * fade(0.085, 0.035, near) * fade(0.07, 0.10, x))
        dark = fade(0.12, 0.8, field.hollow(points, 0.035))
        return base * (1 - 0.75 * dark)[:, None] * SKIN

    return color


# Weights ------------------------------------------------------------------------------------


def chain(body, names, points, blend):
    """Humanoid.chain for arrays, as a list of arrays per bone."""
    weights = body.chain(*names, blend=blend)
    found = [weights(Vector(point)) for point in points]
    return {name: np.array([each.get(name, 0.0) for each in found]) for name in names}


def skin_weights(body, torso, arm, leg):
    """Every point belongs to torso, arm or leg by how close it is to each, and there to the bones of a chain."""

    def weights(points):
        apart = torso(points)
        in_arm = fade(-0.09, 0.10, apart - arm(points)) * (np.abs(points[:, 0]) > 0.3)
        in_leg = fade(-0.10, 0.12, apart - leg(points)) * fade(1.42, 1.10, points[:, 2])
        result = {}
        rest = (1 - in_arm) * (1 - in_leg)
        for name, share in chain(body, ("pelvis", "spine", "chest", "neck", "head"), points, 0.10).items():
            result[name] = share * rest
        # The shoulder itself moves a little with the arm.
        near = np.minimum(1, 0.8 * fade(0.42, 0.10, np.linalg.norm(np.abs(points[:, :1]) - 0.5, axis=1)) * fade(1.85, 2.15, points[:, 2])) * rest
        for side, sign in (("l", 1), ("r", -1)):
            mine = points[:, 0] * sign > 0
            taken = near * mine * 0.5
            result[f"clavicle_{side}"] = taken
            result["chest"] = result["chest"] - np.minimum(taken, result["chest"])
            for names, share, blend in (
                (("upper_arm", "lower_arm", "hand"), in_arm, 0.07),
                (("upper_leg", "lower_leg", "foot", "toe"), in_leg * (1 - in_arm), 0.055),
            ):
                for name, each in chain(body, [f"{name}_{side}" for name in names], points, blend).items():
                    result[name] = each * share * mine
        return result

    return weights


# Horns, hooves, eyes ------------------------------------------------------------------------


def curve(points, steps):
    """A smooth line through points (Catmull-Rom)."""
    points = [Vector(p) for p in points]
    points = [points[0] * 2 - points[1], *points, points[-1] * 2 - points[-2]]
    result = []
    for i in range(1, len(points) - 2):
        a, b, c, d = points[i - 1 : i + 3]
        for step in range(steps):
            t = step / steps
            result.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    return [*result, points[-2]]


HORN = ((0.070, 0.02, 0.085), (0.290, 0.02, 0.110), (0.540, 0.00, 0.190), (0.720, -0.03, 0.390), (0.735, -0.06, 0.640))


def horn(ivory):
    """Out, forwards and up, with rings of growth at the root and a dark point."""
    part = Part(ivory)
    path = curve([face(*p) for p in HORN], 3)
    count, sections, shades = len(path) - 1, [], []
    for i in range(len(path)):
        t = i / count
        radius = 0.112 * (1 - t) ** 0.72 + 0.006
        ridge = (1.06 if i % 2 == 0 else 0.93) if t < 0.62 else 1.0
        sections.append([(math.cos(math.tau * k / 9) * radius * ridge, math.sin(math.tau * k / 9) * radius * ridge * 0.88) for k in range(9)])
        shade_ = interpolate(((0.0, 0.42), (0.18, 0.80), (0.45, 1.15), (0.72, 1.0), (0.88, 0.42), (1.0, 0.22)), t)
        shades.append(shade_ * (1.0 if ridge >= 1 else 0.72))
    part.bar(path, sections, side=(0, 1, 0), caps=(False, True))
    _, layer = part._layers()
    part.bm.verts.ensure_lookup_table()
    for index, vertex in enumerate(part.bm.verts):
        s = shades[index // 9]
        vertex[layer] = (s, s * (0.90 + 0.08 * min(1, s)), s * (0.80 + 0.16 * min(1, s)), 1)
    return part


def ear(hide):
    """A leaf that droops outwards below the horn."""
    part = Part(hide)
    path = [face(*p) for p in ((0.150, 0.06, 0.020), (0.235, 0.075, 0.015), (0.330, 0.07, -0.020), (0.415, 0.05, -0.075))]
    back = (face(0, 0.4, 0.1) - face(0, 0, 0)).normalized()
    rings = []
    for point, half, depth in zip(path, (0.030, 0.068, 0.058, 0.006), (0.024, 0.030, 0.018, 0.005)):
        up = (face(0.1, 0, 1) - face(0, 0, 0)).normalized()
        # Hollow in front, rounded behind.
        rings.append([point + up * a * half + back * b * depth for a, b in ((-1, 0), (-0.5, 0.45), (0.5, 0.45), (1, 0), (0.45, 1.3), (-0.45, 1.3))])
    part.loft(rings)
    face_outwards(part)
    part.bm.verts.ensure_lookup_table()
    _, layer = part._layers()
    for index, vertex in enumerate(part.bm.verts):
        inner = index % 6 in (1, 2)
        vertex[layer] = (*skin_tone((0.42, 0.24, 0.19) if inner else (0.30, 0.23, 0.20)), 1)
    return part


def eye(ivory):
    part = Part(ivory)
    centre = face(0.112, -0.212, 0.022)
    outwards = (face(0.62, -0.72, 0.10) - face(0, 0, 0)).normalized()
    turn = outwards.to_track_quat("Z", "Y").to_matrix().to_4x4()
    for radius, low, color in ((0.034, 0.0, (1.0, 0.50, 0.08)), (0.0175, 0.0175, (0.03, 0.02, 0.02))):
        ball = Part(ivory)
        ball.loft([ring((0, 0, low + z), r, r, 8) for z, r in ((0.0, radius), (radius * 0.55, radius * 0.8), (radius * 0.85, radius * 0.35))], caps=(False, True))
        part.join(ball.move(Matrix.Translation(centre) @ turn).paint(color))
    return part


def hoof(ivory, body):
    """Cloven: two toes with a gap in front, wider on the ground than above."""
    part = Part(ivory)
    middle = body.head("toe_l")
    for sign in (-1, 1):
        rings = []
        for z, reach, back, half in ((0.0, -0.215, 0.100, 0.066), (0.030, -0.205, 0.100, 0.064), (0.120, -0.120, 0.080, 0.054), (0.165, -0.070, 0.060, 0.044)):
            x = middle.x + sign * (half + 0.007)
            y = middle.y
            outline = ((-0.30 * sign, 0.98), (0.55 * sign, 0.86), (1.0 * sign, 0.45), (0.95 * sign, -0.55), (0.40 * sign, -1.0), (-0.9 * sign, -0.9), (-0.92 * sign, 0.45))
            length, centre = (back - reach) / 2, (back + reach) / 2
            points = [Vector((x + a * half, y + centre - b * length, z)) for a, b in outline]
            rings.append(points if sign > 0 else points[::-1])
        toe = Part(ivory)
        toe.loft(rings)
        part.join(toe)
    part.bevel(0.008, angle=55, where=lambda p: p.z < 0.02)
    return part.paint(lambda p: tuple(c * (0.75 + 1.6 * bump(p.z, 0.0, 0.09)) for c in (0.24, 0.185, 0.14)))


# Fur ----------------------------------------------------------------------------------------


class Fur:
    """Carved locks that overlap like roof tiles: wedges with a ridge, dark at the root and lighter at the tip. They
    lie on a surface, and need no back because nothing shows it."""

    def __init__(self, hide, seed, tones=(FUR, CHESTNUT)):
        self.part, self.random, self.tones = Part(hide), random.Random(seed), tones

    def lock(self, root, normal, flow, length, half, *, lift=0.35, tone=1.0):
        normal = Vector(normal).normalized()
        flow = Vector(flow)
        flow = (flow - normal * flow.dot(normal)).normalized()
        side = flow.cross(normal)
        pick = self.random.uniform
        length *= pick(0.82, 1.2)
        flow = (flow + side * pick(-0.22, 0.22)).normalized()
        bend = side * pick(-0.12, 0.12) * length
        rows = []
        for t, wide, high in ((-0.10, 0.75, 0.0), (0.42, 1.0, 0.55), (0.78, 0.62, 0.5)):
            middle = Vector(root) + flow * length * t + normal * high * half * lift + bend * t * t
            rows.append([middle - side * half * wide - normal * half * 0.25, middle + normal * half * 0.42 * (1 if t > 0 else 0.3), middle + side * half * wide - normal * half * 0.25])
        tip = Vector(root) + flow * length + normal * half * lift * 0.2 + bend
        bm = self.part.bm
        _, layer = self.part._layers()
        root_tone, tip_tone = (Vector(skin_tone(each)) for each in self.tones)
        shades = ((0.0, 0.0, 0.0), (0.15, 0.45, 0.15), (0.50, 0.85, 0.50))
        tone *= pick(0.8, 1.2)
        made = []
        for row, light in zip(rows, shades):
            made.append([])
            for point, each in zip(row, light):
                vertex = bm.verts.new(point)
                vertex[layer] = (*(root_tone.lerp(tip_tone, each) * tone * (0.55 if each == 0 else 1)), 1)
                made[-1].append(vertex)
        end = bm.verts.new(tip)
        end[layer] = (*(tip_tone * tone), 1)
        for low, high in zip(made, made[1:]):
            for i in range(2):
                bm.faces.new((low[i + 1], low[i], high[i], high[i + 1]))
        for i in range(2):
            bm.faces.new((made[-1][i + 1], made[-1][i], end))


def around(field, centre, outwards, reach=0.9):
    """The surface seen from a point inside, and its normal."""
    outwards = Vector(outwards).normalized()
    found = field.hit(Vector(centre) + outwards * reach, -outwards)
    if found is None:
        raise ValueError(f"Nothing at {tuple(centre)} towards {tuple(outwards)}")
    return found, Vector(field.normals(np.array([found]))[0])


def mane(hide, field):
    """From between the horns over the neck and the hump, down the spine, and a beard of fur on the throat."""
    fur = Fur(hide, 6)
    # Rows: a point inside, the direction that is up there, the reach to both sides in degrees, locks, length.
    rows = (
        ((0, 0.10, 1.62), (0, 1, 0.05), 9, 1, 0.20),
        ((0, 0.10, 1.75), (0, 1, 0.05), 12, 2, 0.21),
        ((0, 0.08, 1.90), (0, 1, 0.12), 17, 3, 0.23),
        ((0, 0.06, 2.04), (0, 1, 0.30), 28, 4, 0.25),
        ((0, 0.04, 2.14), (0, 1, 0.60), 44, 6, 0.26),
        ((0, 0.00, 2.22), (0, 0.8, 1.0), 62, 8, 0.27),
        ((0, -0.05, 2.28), (0, 0.45, 1.0), 82, 10, 0.27),
        ((0, -0.13, 2.34), (0, 0.30, 1.0), 104, 11, 0.26),
        ((0, -0.21, 2.40), (0, 0.32, 1.0), 122, 12, 0.24),
        ((0, -0.29, 2.46), (0, 0.45, 1.0), 118, 11, 0.23),
    )
    back = Vector((0, 0.75, -0.55))
    for index, (centre, up, spread, count, length) in enumerate(rows):
        up = Vector(up).normalized()
        axis = Vector((1, 0, 0)).cross(up).normalized()
        for i in range(count):
            share = 0.0 if count == 1 else 2 * i / (count - 1) - 1
            if index % 2 and count > 2:
                share = share * (1 - 0.5 / count)
            angle = math.radians(share * spread + fur.random.uniform(-3, 3))
            outwards = Matrix.Rotation(angle, 3, axis) @ up
            place, normal = around(field, centre, outwards)
            if abs(place.x) > 0.60 and place.z > 2.1:
                continue  # On the shoulder: it would sink in when the arm moves.
            flow = back if index > 3 else Vector((0, 0.05, -1))
            flow = flow + Vector((place.x * 0.5, 0, -abs(place.x) * 2.2))
            fur.lock(place, normal, flow, length, 0.078)
    return fur.part


def beard(hide, field):
    """Under the throat and between the breasts."""
    fur = Fur(hide, 11)
    for z, spread, count, length in ((1.93, 0.05, 2, 0.17), (2.02, 0.10, 3, 0.19), (2.12, 0.17, 5, 0.20), (2.22, 0.23, 6, 0.20)):
        for i in range(count):
            x = spread * (2 * i / (count - 1) - 1)
            place = field.hit((x, -1.2, z), (0, 1, 0))
            normal = field.normals(np.array([place]))[0]
            fur.lock(place, normal, (-x * 1.2, -0.1, -1), length, 0.060)
    return fur.part


def forelock(hide, placed):
    """The tuft between the horns and a goatee on the chin."""
    fur = Fur(hide, 3)
    down = face(0, -1, 0) - face(0, 0, 0)
    for y, count, spread, length in ((0.17, 4, 0.10, 0.19), (0.10, 4, 0.10, 0.20), (0.02, 4, 0.085, 0.20), (-0.05, 3, 0.055, 0.19)):
        for i in range(count):
            x = spread * (2 * i / (count - 1) - 1)
            start = face(x, y, 0.6)
            place = placed.hit(start, face(0, 0, 0) - face(0, 0, 1))
            normal = placed.normals(np.array([place]))[0]
            fur.lock(place, normal, down + Vector((x * 3, 0, 0)), length, 0.052, lift=0.6)
    for x, y in ((-0.045, -0.30), (0.045, -0.30), (0.0, -0.36), (-0.03, -0.40), (0.03, -0.40)):
        place = placed.hit(face(x, y, -0.6), face(0, 0, 1) - face(0, 0, 0))
        fur.lock(place, Vector((x, -0.7, -0.2)), (0, 0.15, -1), 0.17, 0.036, lift=0.2)
    return fur.part


def feathers(hide, field, body):
    """Shaggy lower legs: hair falls over the hooves, and hangs from hock and calf."""
    fur = Fur(hide, 21, (FUR, SHANK))
    pale = Fur(hide, 22, (SHANK, FEATHER))
    knee, hock, fetlock = (body.head(f"{name}_l") for name in ("lower_leg", "foot", "toe"))
    rows = (
        (knee + Vector((0.02, 0.05, 0.13)), range(-90, 151, 60), 0.23, 0.080),
        (knee + Vector((0, 0.02, 0.0)), range(-150, 180, 60), 0.21, 0.074),
        (knee.lerp(hock, 0.30), range(-150, 151, 60), 0.20, 0.070),
        (knee.lerp(hock, 0.72), range(-150, 180, 60), 0.19, 0.062),
        (hock.lerp(fetlock, 0.30), range(-180, 180, 60), 0.18, 0.058),
        (hock.lerp(fetlock, 0.78), range(-150, 180, 45), 0.155, 0.056),
    )
    for index, (centre, angles, length, half) in enumerate(rows):
        for degrees in angles:
            a = math.radians(degrees + 30 * (index % 2))
            outwards = Vector((math.sin(a), math.cos(a), 0))
            place, normal = around(field, centre, outwards, 0.24)
            (pale if index == len(rows) - 1 else fur).lock(place, normal, outwards * 0.25 + Vector((0, 0.1, -1)), length, half)
    return fur.part.join(pale.part)


def tail(hide):
    part = Part(hide)
    path = curve([(0, 0.24, 1.34), (0, 0.40, 1.20), (0, 0.47, 0.96), (0, 0.50, 0.72)], 2)
    radii = [0.060 + (0.026 - 0.060) * i / (len(path) - 1) for i in range(len(path))]
    part.bar(path, [[(math.cos(math.tau * k / 6) * r, math.sin(math.tau * k / 6) * r) for k in range(6)] for r in radii], caps=(False, False))
    part.paint(skin_tone((0.24, 0.18, 0.15)))
    tuft = Fur(hide, 5)
    for i in range(7):
        a = math.tau * i / 7
        outwards = Vector((math.sin(a), math.cos(a), 0))
        tuft.lock(Vector((0, 0.50, 0.76)) + outwards * 0.02, outwards, outwards * 0.25 + Vector((0, 0, -1)), 0.30, 0.050, lift=0.9)
    return part.join(tuft.part)


# Equipment ----------------------------------------------------------------------------------

RECT = ((-1, -0.5), (1, -0.5), (1, 0.5), (-1, 0.5))
POLISHED, OLD, OXIDE = (1.15, 1.10, 1.0), (0.62, 0.47, 0.36), (0.30, 0.20, 0.14)


def waist(field, z, out, count=22):
    """A level ring around the body."""
    points = []
    for i in range(count):
        a = math.tau * i / count
        outwards = Vector((math.sin(a), -math.cos(a), 0))
        points.append(around(field, (0, 0.03, z), outwards)[0] + outwards * out)
    # Leather bridges hollows instead of following them.
    return [(points[i - 1] + points[i] * 2 + points[(i + 1) % count]) / 4 + (points[i] - Vector((0, 0.03, z))).normalized() * 0.006 for i in range(count)]


def disc(material, centre, towards, profile, count=12):
    """A round plate that faces somewhere: (height, radius, tint) from the back to the middle."""
    part = Part(material)
    part.loft([ring((0, 0, height), radius, radius, count) for height, radius, _ in profile], caps=(False, True))
    _, layer = part._layers()
    part.bm.verts.ensure_lookup_table()
    for index, vertex in enumerate(part.bm.verts):
        vertex[layer] = (*profile[index // count][2], 1)
    turn = Vector(towards).to_track_quat("Z", "Y").to_matrix().to_4x4()
    return part.move(Matrix.Translation(centre) @ turn)


PLATE = ((0.0, 1.0, OXIDE), (0.10, 1.0, OLD), (0.17, 0.90, POLISHED), (0.10, 0.78, OXIDE), (0.15, 0.50, OLD), (0.18, 0.40, OXIDE), (0.42, 0.24, POLISHED))


def plate(material, centre, towards, radius):
    return disc(material, centre, towards, [(height * radius, share * radius, color) for height, share, color in PLATE])


def belt(field, leather, bronze):
    part = Part(leather)
    rows = [waist(field, z, out) for z, out in ((1.285, 0.0), (1.285, 0.044), (1.303, 0.050), (1.313, 0.038), (1.402, 0.036), (1.412, 0.046), (1.432, 0.040), (1.432, 0.0))]
    faces = part.loft(rows, caps=(False, False))
    metal = part.slot(bronze)
    for row in (0, 1, 5, 6):
        for each in faces[row]:
            each.material_index = metal
    part.paint(lambda p: OLD if not 1.311 < p.z < 1.404 else (0.85, 0.85, 0.85))
    front = around(field, (0, 0.03, 1.36), (0, -1, 0))[0]
    return part.join(plate(bronze, front + Vector((0, -0.022, 0)), (0, -1, 0.05), 0.125))


def cloth(red, field, front):
    """A rough strip of wool with a dark border and a torn hem."""
    part = Part(red)
    sign = -1 if front else 1
    top, bottom, columns, rows = 1.33, (0.74 if front else 0.70), 9, 6
    torn = (0.0, 0.055, 0.015, 0.075, 0.02, 0.06, 0.0, 0.07, 0.03)
    grid = []
    for j in range(rows):
        v = j / (rows - 1)
        z = top + (bottom - top) * v
        points = []
        for i in range(columns):
            u = 2 * i / (columns - 1) - 1
            x = u * (0.235 + 0.045 * v)
            on = around(field, (x, 0.03, max(z, 1.16)), (0, sign, 0))[0].y
            fold = 0.020 * math.cos(u * math.pi * 2.6 + (0.4 if front else 1.9)) * (0.25 + v)
            y = on + sign * (0.034 + 0.075 * v + fold - 0.05 * abs(u) ** 2 * v)
            points.append(Vector((x, y, z + (torn[i] if front else torn[-1 - i]) * smoothstep(0.55, 1.0, v))))
        grid.append(points if front else points[::-1])
    part.loft(grid[::-1], closed=False)
    part.thicken(0.014)
    middle = 0.235
    return part.paint(lambda p: (0.36, 0.26, 0.24) if p.z < bottom + 0.09 or abs(p.x) > middle + 0.012 else (0.80, 0.72, 0.72))


def strips(field, leather, bronze):
    """Three leather strips on each hip, with bronze ends."""
    part = None
    for index, degrees in enumerate((62, 90, 118)):
        a = math.radians(degrees)
        outwards = Vector((math.sin(a), -math.cos(a), 0))
        side = Vector((math.cos(a), math.sin(a), 0))
        length = (0.36, 0.42, 0.36)[index]
        path = []
        for t in (0, 0.45, 0.82, 1.0):
            place = around(field, (0.03, 0.03, 1.33 - length * t), outwards)[0]
            path.append(place + outwards * (0.036 + 0.014 * t))
        one = Part(leather)
        rows = one.bar(path, [[(x * w, y * 0.022) for x, y in RECT] for w in (0.066, 0.072, 0.070, 0.050)], side=side)
        metal = one.slot(bronze)
        for each in (*rows[2], *rows[-1]):
            each.material_index = metal
        low = path[2].z + 0.004
        one.paint(lambda p, low=low: (0.95, 0.80, 0.62) if p.z < low else (0.8, 0.8, 0.8))
        part = part.join(one) if part else one
    return part


def harness(field, leather, bronze):
    """Two straps that cross on the breast and on the back, under a bronze plate."""
    part = Part(leather)
    # Over a shoulder, across the middle and to the other flank: a point inside, and the direction out of it.
    stations = [
        (0.0, (0.30, 0.03, 2.20, 0.12, 0.0, 1.0)),
        (0.25, (0.24, 0.0, 2.18, 0.10, 1.0, 0.55)),
        (0.5, (0.0, 0.03, 1.99, 0.0, 1.0, 0.0)),
        (0.78, (-0.08, 0.03, 1.72, -0.75, 0.8, 0.0)),
        (1.0, (-0.05, 0.03, 1.56, -1.0, 0.0, 0.0)),
    ]
    for sign in (-1, 1):
        for front in (True, False):
            path = []
            for step in range(11):
                x, y, z, out_x, out_y, out_z = interpolate(stations, step / 10)
                outwards = Vector((out_x * sign, out_y * (-1 if front else 1), out_z)).normalized()
                path.append(around(field, (x * sign, y, z), outwards)[0] + outwards * 0.014)
            # Leather bridges hollows instead of following them.
            path = [path[0], *[(a + b * 2 + c) / 4 for a, b, c in zip(path, path[1:], path[2:])], path[-1]]
            for point in path:
                sunk = 0.016 - float(field(np.array([point]))[0])
                if sunk > 0:
                    point += Vector(field.normals(np.array([point]))[0]) * sunk
            facing = [Vector(field.normals(np.array([p]))[0]) for p in path]
            rings = []
            for i, point in enumerate(path):
                tangent = (path[min(i + 1, 10)] - path[max(i - 1, 0)]).normalized()
                normal = (facing[i] - tangent * facing[i].dot(tangent)).normalized()
                across = tangent.cross(normal)
                rings.append([point + across * a * 0.048 + normal * b * 0.026 for a, b in RECT])
            part.loft(rings, caps=(True, True))
    face_outwards(part)
    part.paint(lambda p: (0.85, 0.85, 0.85))
    front = field.hit((0, -1.3, 1.99), (0, 1, 0))
    back = field.hit((0, 1.3, 1.99), (0, -1, 0))
    part.join(plate(bronze, front + Vector((0, -0.050, 0)), (0, -1, 0.10), 0.115))
    return part.join(plate(bronze, back + Vector((0, 0.045, 0)), (0, 1, 0.05), 0.085))


def bracer(body, field, bronze):
    """A heavy cuff with three raised bands, hammered to the forearm."""
    along, out, front = arm_axes(body)
    axis = (along(2.0) - along(1.0)).normalized()
    front = (front - axis * front.dot(axis)).normalized()
    out = axis.cross(front)
    part = Part(bronze)
    rows, colors = [], []
    for t, raised, color in ((1.34, 0.002, OXIDE), (1.34, 0.034, OLD), (1.385, 0.036, POLISHED), (1.40, 0.016, OXIDE), (1.56, 0.014, OLD), (1.57, 0.026, POLISHED), (1.615, 0.026, POLISHED), (1.625, 0.013, OXIDE), (1.81, 0.012, OLD), (1.82, 0.030, OLD), (1.87, 0.030, POLISHED), (1.87, 0.0, OXIDE)):
        points = []
        for k in range(10):
            a = math.tau * k / 10
            outwards = front * math.cos(a) + out * math.sin(a)
            place, _ = around(field, along(t), outwards, 0.30)
            points.append(place + outwards * raised)
        rows.append(points)
        colors.append(color)
    part.loft(rows, caps=(False, False))
    _, layer = part._layers()
    part.bm.verts.ensure_lookup_table()
    for index, vertex in enumerate(part.bm.verts):
        vertex[layer] = (*colors[index // 10], 1)
    return part


def pauldron(body, field, bronze):
    """Three plates over the left shoulder. The right one, which swings the axe, is bare."""
    along, out, front = arm_axes(body)
    axis = (along(1.0) - along(0.0)).normalized()
    out = (out - axis * out.dot(axis)).normalized()
    part = Part(bronze)
    for start, end, lift in ((0.27, 0.52, 0.034), (0.10, 0.34, 0.048), (-0.20, 0.17, 0.074)):
        rows, colors = [], []
        for t, raised, color in ((0.0, -0.01, OLD), (0.35, 0.0, (0.80, 0.68, 0.56)), (0.78, 0.004, (0.80, 0.68, 0.56)), (0.80, 0.016, POLISHED), (1.0, 0.018, POLISHED), (1.0, -0.006, OXIDE)):
            points = []
            for k in range(11):
                a = math.radians(-105 + 21 * k)
                outwards = out * math.cos(a) + front * math.sin(a)
                centre = along(start + (end - start) * t)
                place, _ = around(field, centre, outwards, 0.55)
                points.append(place + outwards * (lift + raised))
            rows.append(points)
            colors.append(color)
        lame = Part(bronze)
        faces = lame.loft(rows, closed=False)
        lame.bm.normal_update()
        if faces[1][5].normal.dot(out) < 0:
            for each in lame.bm.faces:
                each.normal_flip()
        _, layer = lame._layers()
        lame.bm.verts.ensure_lookup_table()
        for index, vertex in enumerate(lame.bm.verts):
            vertex[layer] = (*colors[index // 11], 1)
        part.join(lame)
    return part


def nose_ring(bronze):
    part = Part(bronze)
    count, sides = 12, 5
    rings = []
    for i in range(count + 1):
        a = math.radians(24 + 312 * i / count)
        middle = Vector((math.sin(a), 0, math.cos(a))) * 0.062
        outwards = middle.normalized()
        rings.append([middle + (outwards * math.cos(math.tau * k / sides) + Vector((0, 1, 0)) * math.sin(math.tau * k / sides)) * 0.013 for k in range(sides)])
    part.loft(rings)
    face_outwards(part)
    place = face(0, -0.555, -0.045)
    return part.move(Matrix.Translation(place + Vector((0, -0.012, -0.055))) @ Matrix.Rotation(math.radians(-8), 4, "X")).paint((1.25, 1.15, 0.95))


def horn_band(bronze):
    """A cuff around each horn."""
    path = curve([face(*p) for p in HORN], 3)
    part = Part(bronze)
    middle, axis = path[4], (path[5] - path[3]).normalized()
    side = Vector((0, 1, 0))
    side = (side - axis * side.dot(axis)).normalized()
    other = axis.cross(side)
    rows = []
    for along, radius in ((-0.034, 0.070), (-0.034, 0.101), (-0.018, 0.105), (0.018, 0.101), (0.034, 0.096), (0.034, 0.066)):
        rows.append([middle + axis * along + (side * math.cos(math.tau * k / 9) + other * math.sin(math.tau * k / 9)) * radius for k in range(9)])
    part.loft(rows, caps=(False, False))
    return part.paint(OLD)


# Assembly -----------------------------------------------------------------------------------


def build():
    root = scene.add("creature-minotaur")
    body = HoofedBiped("minotaur-v1", root)
    hide, ivory = preset("minotaur-hide"), preset("horn-ivory")

    torso, arm, leg = torso_field(), arm_field(body), leg_field(body)
    whole = together(torso, arm, leg)
    lookup = {}

    def remember(part, field):
        points = [tuple(vertex.co) for vertex in part.bm.verts]
        for point, normal in zip(points, field.normals(np.array(points))):
            lookup[tuple(round(c, 5) for c in point)] = normal
        return part

    skin = sculpt(whole, hide, (0, -0.80, -0.10), (1.45, 0.80, 2.90), 0.022, 3500)
    skin = remember(skin, whole)
    weigh(tint(skin, hide_color(whole)), skin_weights(body, torso, arm, leg))

    skull = head_field()
    placed = skull.moved(FACE)
    head = sculpt(skull, hide, (0, -0.65, -0.32), (0.34, 0.30, 0.28), 0.0115, 1450).move(FACE)
    head = remember(head, placed)
    tint(head, head_color(placed)).weigh({"head": 1.0})
    skin.join(head)

    for side, closed in (("r", True), ("l", False)):
        field = hand_field(closed=closed)
        hand = sculpt(field, hide, (-0.32, -0.16, -0.20), (0.27, 0.18, 0.20), 0.010, 360)
        matrix = body.socket_matrix("socket_hand_r")
        larger = Matrix.Scale(1.12, 4)
        normals = field.normals(np.array([vertex.co for vertex in hand.bm.verts])) @ np.array(matrix.to_3x3()).T
        hand.move(matrix @ larger)
        for vertex, normal in zip(hand.bm.verts, normals):
            lookup[tuple(round(c, 5) for c in vertex.co)] = normal
        hand.paint(skin_tone((0.40, 0.31, 0.26))).weigh({"hand_r": 1.0})
        if side == "l":
            for key, normal in list(lookup.items()):
                if key[0] < -0.9 and key[2] < 1.4:
                    lookup.setdefault((-key[0], *key[1:]), normal * np.array((-1, 1, 1)))
            hand = hand.mirrored()
        skin.join(hand)

    for part, bone in ((horn(ivory), "head"), (ear(hide), "head"), (eye(ivory), "head"), (hoof(ivory, body), "toe_l")):
        part.weigh({bone: 1.0})
        other = part.mirrored()
        skin.join(part).join(other)

    along_neck = body.chain("chest", "neck", "head", blend=0.12)
    skin.join(mane(hide, torso).weigh(body.chain("pelvis", "spine", "chest", "neck", "head", blend=0.10)))
    skin.join(beard(hide, torso).weigh(along_neck))
    skin.join(forelock(hide, placed).weigh({"head": 1.0}))
    shaggy = feathers(hide, whole, body).weigh(body.chain("upper_leg_l", "lower_leg_l", "foot_l", "toe_l", blend=0.055))
    other = shaggy.mirrored()
    skin.join(shaggy).join(other)
    skin.join(tail(hide).weigh(body.chain("pelvis", "tail_upper", "tail_lower", blend=0.06)))
    wearer = body.wear("body", skin, smooth_angle=40)

    bronze, leather, red = preset("bronze"), preset("soldier-leather"), preset("soldier-red")
    trunk = body.chain("pelvis", "spine", "chest", blend=0.10)
    gear = harness(torso, leather, bronze).weigh(trunk)
    gear.join(belt(whole, leather, bronze).weigh({"pelvis": 0.8, "spine": 0.2}))
    for front, bone in ((True, "cloth_front"), (False, "cloth_back")):
        def hangs(point, bone=bone):
            down = smoothstep(1.30, 1.14, point.z)
            return {"pelvis": 1 - down, bone: down}

        gear.join(cloth(red, whole, front).weigh(hangs))
    hips = strips(whole, leather, bronze).weigh(lambda p: {"pelvis": 1 - 0.75 * smoothstep(1.30, 1.05, p.z), "upper_leg_l": 0.75 * smoothstep(1.30, 1.05, p.z)})
    cuff = bracer(body, arm, bronze).weigh({"lower_arm_l": 1.0})
    band = horn_band(bronze).weigh({"head": 1.0})
    for part in (hips, cuff, band):
        other = part.mirrored()
        gear.join(part).join(other)
    gear.join(pauldron(body, whole, bronze).weigh({"upper_arm_l": 0.6, "clavicle_l": 0.4}))
    gear.join(nose_ring(bronze).weigh({"head": 1.0}))
    body.wear("equipment", gear, smooth_angle=38)
    normals = [lookup.get(tuple(round(c, 5) for c in vertex.co)) for vertex in wearer.data.vertices]
    finish.paint(reach=0.22, strength=0.7, ground=True, edges=0.6, above=0.16)
    shade(wearer, normals)
    minotaur_clips.add_all(body)
