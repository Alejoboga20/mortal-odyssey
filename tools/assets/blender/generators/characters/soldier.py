"""GR-01: a hoplite, about 5.5 heads tall. Helmet, shield and weapons are assets of their own that
hang on sockets. The torso under the armour is not modelled, because nothing shows it yet."""

import math

import bmesh
from mathutils import Matrix, Vector

from pipeline import finish, humanoid_clips, scene
from pipeline.humanoid import Humanoid
from pipeline.materials import preset
from pipeline.shapes import Part, bump, interpolate, ring, smoothstep

HEAD = Vector((0, 0, 1.635))
# Heroic miniature: limbs, hands and feet are thicker than those of a person.
BULK, HAND, FOOT = 1.16, 1.18, 1.12
# A factor that turns leather into dark hair.
HAIR = (0.42, 0.36, 0.32)


def face_outwards(part):
    """For a closed shape whose rings run the other way round, which leaves its faces inside out."""
    bmesh.ops.recalc_face_normals(part.bm, faces=part.bm.faces)


def oval(centre, half_width, front, back, count, *, power=2.4, warp=None):
    """A horizontal ring whose front and back have different depths. Begins at the front."""
    points = []
    for point in ring((0, 0, 0), 1, 1, count, power=power):
        depth = front if point.y < 0 else back
        placed = Vector((centre[0] + point.x * half_width, centre[1] + point.y * depth, centre[2]))
        points.append(warp(placed) if warp else placed)
    return points


# Head ---------------------------------------------------------------------------------------

# Height from the middle of the head: half width, depth in front, depth behind.
SKULL = (
    (-0.166, (0.036, 0.098, -0.030)),
    (-0.142, (0.070, 0.119, 0.020)),
    (-0.100, (0.094, 0.121, 0.070)),
    (-0.045, (0.108, 0.119, 0.108)),
    (0.000, (0.113, 0.117, 0.122)),
    (0.040, (0.115, 0.122, 0.128)),
    (0.090, (0.110, 0.114, 0.124)),
    (0.135, (0.086, 0.086, 0.098)),
    (0.163, (0.042, 0.042, 0.050)),
)


def face_y(x, z, out=0.0):
    half_width, front, _ = interpolate(SKULL, z)
    inside = max(0.0, 1 - (abs(x) / half_width) ** 2.4)
    return -(front + out) * inside ** (1 / 2.4)


def head(skin, dark, white):
    part = Part(skin)

    def features(point):
        # Eye sockets, below a brow.
        x, z = abs(point.x), point.z
        if point.y < 0:
            point.y += 0.010 * bump(x, 0.046, 0.045) * bump(z, 0.0, 0.05)
        return point

    rings = [oval((0, 0, z), *size, 18, warp=features) for z, size in SKULL]
    part.loft(rings)

    nose = Part(skin)
    path = ((0, -0.112, 0.034), (0, -0.132, 0.006), (0, -0.155, -0.036), (0, -0.147, -0.056), (0, -0.112, -0.060))
    sizes = ((0.011, 0.007), (0.011, 0.010), (0.020, 0.013), (0.019, 0.010), (0.014, 0.004))
    nose.bar(path, [[(-w, -d), (w, -d), (w * 0.45, d), (-w * 0.45, d)] for w, d in sizes])
    part.join(nose)

    for sign in (-1, 1):
        ear = Part(skin)
        ear.loft(
            [
                [Vector((sign * x, y, z)) for y, z in ((-0.012, -0.045), (0.018, -0.030), (0.026, 0.020), (0.004, 0.032), (-0.012, 0.010))]
                for x in (0.104, 0.124)
            ]
        )
        face_outwards(ear)
        part.join(ear)

        def patch(material, outline, out):
            """A flat shape on the face."""
            shape = Part(material)
            shape.bm.faces.new(
                [shape.bm.verts.new((sign * x, face_y(x, z, out) + 0.008, z)) for x, z in outline]
            )
            return shape

        part.join(patch(white, ((0.024, -0.007), (0.040, -0.014), (0.060, -0.010), (0.070, 0.000), (0.056, 0.010), (0.036, 0.009)), 0.0035))
        part.join(patch(dark, ((0.036, -0.012), (0.052, -0.012), (0.055, 0.000), (0.050, 0.010), (0.038, 0.009), (0.034, -0.001)), 0.0055).paint((0.2, 0.18, 0.17)))
        brow = Part(dark)
        path = [(sign * x, face_y(x, z, 0.004), z) for x, z in ((0.012, 0.016), (0.046, 0.033), (0.078, 0.030))]
        brow.bar(path, [[(-h, -0.006), (h, -0.006), (h, 0.006), (-h, 0.006)] for h in (0.0105, 0.0095, 0.004)], side=(0, 0, 1))
        part.join(brow.paint(HAIR))
    return part


def beard(hair):
    """Around the jaw, in pointed locks, with a moustache."""
    angles = (-104, -80, -58, -38, -20, 0, 20, 38, 58, 80, 104)
    part = Part(hair)
    rows = []
    for row in range(4):
        points = []
        for index, angle in enumerate(angles):
            a = abs(angle)
            top = interpolate(((0, -0.066), (20, -0.072), (38, -0.092), (58, -0.078), (80, -0.045), (104, 0.0)), a)
            tip = -0.205 if index % 2 else -0.184
            bottom = interpolate(((0, tip), (58, tip + 0.028), (80, -0.125), (104, -0.075)), a)
            z = top + (bottom - top) * (0, 0.30, 0.68, 1)[row]
            half_width, front, back = interpolate(SKULL, max(z, -0.142))
            out = (0.004, 0.018, 0.018, 0.002)[row]
            r = math.radians(angle)
            depth = front if a < 90 else back
            points.append(Vector((math.sin(r) * (half_width + out), -math.cos(r) * (depth + out), z)))
        rows.append(points)
    part.loft(list(reversed(rows)), closed=False)
    lip = Part(hair)
    lip.bar(
        [(-0.046, -0.112, -0.098), (-0.022, -0.133, -0.076), (0, -0.138, -0.070), (0.022, -0.133, -0.076), (0.046, -0.112, -0.098)],
        [[(-h, -d), (h, -d), (h, d), (-h, d)] for h, d in ((0.004, 0.004), (0.012, 0.009), (0.009, 0.009), (0.012, 0.009), (0.004, 0.004))],
        side=(0, 0, 1),
    )
    return part.join(lip)


def cap_of_hair(hair):
    """Short, close to the skull so that every helmet fits over it."""
    count = 18
    part = Part(hair)
    rings = []
    for level, out in ((0.0, 0.002), (0.25, 0.010), (0.55, 0.012), (0.82, 0.012), (1.0, 0.010)):
        points = []
        for index in range(count):
            angle = math.tau * index / count
            behind = (1 - math.cos(angle)) / 2
            low = 0.082 - 0.030 * bump(angle % math.pi, math.pi / 2, 0.8) - 0.185 * smoothstep(0.45, 0.95, behind)
            low += 0.004 * (index % 2)
            z = low + (0.168 - low) * level
            half_width, front, back = interpolate(SKULL, z)
            depth = front if math.cos(angle) > 0 else back
            points.append(Vector((math.sin(angle) * (half_width + out), -math.cos(angle) * (depth + out), z)))
        rings.append(points)
    part.loft(rings, caps=(False, True))
    return part


# Torso --------------------------------------------------------------------------------------

CUIRASS = (
    (0.885, (0.172, 0.136, 0.128)),
    (0.915, (0.156, 0.122, 0.114)),
    (0.955, (0.143, 0.113, 0.104)),
    (0.985, (0.140, 0.110, 0.101)),
    (1.015, (0.141, 0.112, 0.101)),
    (1.040, (0.144, 0.114, 0.103)),
    (1.070, (0.150, 0.118, 0.107)),
    (1.097, (0.157, 0.122, 0.111)),
    (1.125, (0.166, 0.127, 0.116)),
    (1.152, (0.175, 0.131, 0.120)),
    (1.180, (0.190, 0.137, 0.125)),
    (1.215, (0.203, 0.143, 0.130)),
    (1.255, (0.208, 0.143, 0.133)),
    (1.300, (0.200, 0.129, 0.130)),
    (1.340, (0.166, 0.106, 0.118)),
    (1.372, (0.126, 0.086, 0.100)),
    (1.395, (0.094, 0.080, 0.084)),
)


def muscles(point):
    """Hammered into the bronze: chest, stomach, ribs and shoulder blades."""
    x, z = abs(point.x), point.z
    if point.y < 0:
        out = 0.050 * bump(x, 0.086, 0.082) * bump(z, 1.236, 0.082)
        out -= 0.020 * bump(x, 0.0, 0.036) * smoothstep(0.95, 1.02, z) * smoothstep(1.34, 1.27, z)
        out -= 0.024 * bump(x, 0.080, 0.095) * bump(z, 1.150, 0.030)
        for height in (1.100, 1.043, 0.986):
            out += 0.024 * bump(x, 0.040, 0.036) * bump(z, height, 0.032)
        out += 0.008 * bump(x, 0.105, 0.045) * bump(z, 1.085, 0.075)
        point.y -= out
        # The lower edge is curved: deepest in the middle.
        if z < 0.95:
            point.z -= 0.040 * bump(x, 0.0, 0.14) * smoothstep(0.95, 0.885, z)
    else:
        out = 0.020 * bump(x, 0.080, 0.080) * bump(z, 1.240, 0.095)
        out -= 0.012 * bump(x, 0.0, 0.040) * smoothstep(0.92, 1.0, z) * smoothstep(1.36, 1.25, z)
        point.y += out
    if z < 0.95:
        point.z += 0.030 * smoothstep(0.09, 0.17, x) * smoothstep(0.95, 0.885, z)
    return point


def patina(point):
    """The cuirass is redder and darker than the helmet. Oxide stays in the grooves between the
    muscles, whose tops are rubbed bright, so that the chest is readable from the board camera."""
    x, z = abs(point.x), point.z
    if point.y > 0:
        return (0.74, 0.56, 0.46)
    groove = bump(x, 0.0, 0.026) * smoothstep(0.93, 0.98, z) * smoothstep(1.33, 1.27, z)
    groove = max(groove, bump(x, 0.075, 0.110) * bump(z, 1.150, 0.034))
    for height in (1.071, 1.014):
        groove = max(groove, 0.8 * bump(x, 0.030, 0.062) * bump(z, height, 0.020))
    groove = max(groove, 0.8 * bump(x, 0.088, 0.022) * bump(z, 1.045, 0.090))
    high = bump(x, 0.086, 0.066) * bump(z, 1.250, 0.062)
    for height in (1.100, 1.043, 0.986):
        high = max(high, 0.6 * bump(x, 0.044, 0.030) * bump(z, height, 0.026))
    light = (0.80 + 0.48 * high) * (1 - 0.74 * groove)
    return (light, light * (0.78 + 0.16 * high), light * (0.64 + 0.24 * high))


def cuirass(bronze):
    part = Part(bronze)
    part.loft([oval((0, 0.004, z), *size, 24, warp=muscles) for z, size in CUIRASS], caps=(False, False))
    return part.paint(patina)


def trim(aged):
    """Rolled borders at the neck and around the lower edge."""
    part = Part(aged)
    hem = []
    for z, out in ((0.900, 0.004), (0.900, 0.014), (0.884, 0.015), (0.880, 0.004)):
        half_width, front, back = interpolate(CUIRASS, z)
        # The same curve as the edge that it covers, which muscles() bends.
        row = oval((0, 0.004, z), half_width, front, back, 22, warp=muscles)
        hem.append([p + Vector((p.x, p.y, 0)).normalized() * out for p in row])
    part.loft(list(reversed(hem)), caps=(False, False))
    collar = [oval((0, 0.004, z), 0.094 + r, 0.080 + r, 0.084 + r, 16) for z, r in ((1.380, 0.016), (1.398, 0.014), (1.408, 0.004), (1.400, -0.008))]
    part.loft(collar, caps=(False, False))
    return part


def belt(leather, aged):
    """A broad leather belt between two raised seams, closed by a round bronze plate."""
    part = Part(leather)
    rings = []
    for z, out in ((0.938, 0.003), (0.941, 0.016), (0.952, 0.011), (0.984, 0.011), (0.995, 0.016), (0.998, 0.003)):
        half_width, front, back = interpolate(CUIRASS, z)
        rings.append(oval((0, 0.004, z - 0.006), half_width + out, front + out + 0.004, back + out, 18))
    part.loft(rings, caps=(False, False))
    plate = Part(aged)
    plate.loft([ring((0, 0, z), r, r, 10) for z, r in ((0.0, 0.038), (0.012, 0.038), (0.016, 0.030), (0.012, 0.022), (0.022, 0.009))], caps=(False, True))
    plate.move(Matrix.Translation((0, -0.128, 0.962)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
    return part.join(plate)


def sash(red):
    """A red cloth, knotted around the belt at the right side."""
    part = Part(red)
    knot = Vector((-0.105, -0.108, 0.966))
    for x, length in ((-0.012, 0.150), (0.018, 0.115)):
        tail = Part(red)
        path = [knot + Vector((x * t * 1.6, -0.018 - 0.030 * t, -length * t)) for t in (0, 0.35, 0.7, 1)]
        tail.bar(path, [[(-w, -0.006), (w, -0.006), (w, 0.006), (-w, 0.006)] for w in (0.010, 0.017, 0.021, 0.024)])
        part.join(tail)
    lump = Part(red)
    lump.loft([ring(knot + Vector((0, -0.014, z)), r, r * 0.8, 8) for z, r in ((-0.022, 0.012), (-0.010, 0.026), (0.010, 0.026), (0.022, 0.012))])
    return part.join(lump)


def strip(leather, bronze, top, bottom, outwards, width, *, thickness=0.009, tip=0.14):
    """A hanging leather strip that ends in a bronze tab."""
    top, bottom, outwards = Vector(top), Vector(bottom), Vector(outwards).normalized()
    along = bottom - top
    side = along.cross(outwards).normalized()
    path = [top, top + along * (1 - tip) + outwards * 0.004, bottom]
    sections = [[(-w, -thickness / 2), (w, -thickness / 2), (w, thickness / 2), (-w, thickness / 2)] for w in (width * 0.9, width, width * 0.72)]
    part = Part(leather)
    rows = part.bar(path, sections, side=side)
    metal = part.slot(bronze)
    for face in (*rows[1], *rows[-1]):
        face.material_index = metal
    return part


def skirt_ring(z, count, pleat):
    size = interpolate(((0.575, (0.232, 0.205, 0.205)), (0.66, (0.222, 0.190, 0.190)), (0.80, (0.196, 0.160, 0.158)), (0.94, (0.148, 0.112, 0.106))), z)
    points = oval((0, 0.004, z), *size, count, power=2.1)
    for index, point in enumerate(points):
        out = Vector((point.x, point.y, 0)).normalized()
        point += out * (pleat if index % 2 else -pleat)
    return points


def skirt_weights(point):
    """Follows the legs more, the lower it is. The middle belongs to both."""
    down = 0.95 * smoothstep(0.93, 0.66, point.z)
    left = smoothstep(-0.075, 0.075, point.x)
    return {"pelvis": 1 - down, "upper_leg_l": down * left, "upper_leg_r": down * (1 - left)}


def tunic(linen, red):
    part = Part(linen)
    heights = ((0.94, 0.0), (0.80, 0.005), (0.68, 0.010), (0.612, 0.013), (0.582, 0.014))
    rows = part.loft([skirt_ring(z, 32, pleat) for z, pleat in heights], caps=(False, False))
    border = part.slot(red)
    for face in rows[3]:
        face.material_index = border
    return part


def war_skirt(leather, bronze):
    """Long strips with bronze tips, and a short row above that covers the gaps between them."""
    part = None
    count = 15
    for index in range(count):
        a = math.tau * (index + 0.5) / count
        out = Vector((math.sin(a), -math.cos(a), 0))
        places = []
        for z, more in ((0.925, 0.004), (0.695, 0.022)):
            half_width, front, back = interpolate(((0.66, (0.222, 0.190, 0.190)), (0.80, (0.196, 0.160, 0.158)), (0.94, (0.148, 0.112, 0.106))), z)
            places.append(Vector((out.x * (half_width + more), 0.004 + out.y * ((front if out.y < 0 else back) + more), z)))
        one = strip(leather, bronze, *places, out, 0.031)
        part = part.join(one) if part else one
    for index in range(count):
        a = math.tau * index / count
        out = Vector((math.sin(a), -math.cos(a), 0))
        rows = []
        for z, more, half in ((0.930, 0.012, 0.026), (0.835, 0.028, 0.030), (0.812, 0.030, 0.016)):
            half_width, front, back = interpolate(((0.80, (0.196, 0.160, 0.158)), (0.94, (0.148, 0.112, 0.106))), z)
            middle = Vector((out.x * (half_width + more), 0.004 + out.y * ((front if out.y < 0 else back) + more), z))
            side = Vector((-out.y, out.x, 0)) * half
            rows.append([middle - side, middle + side, middle + side - out * 0.012, middle - side - out * 0.012])
        short = Part(leather)
        short.loft(list(reversed(rows)), caps=(True, False))
        part.join(short.paint((0.80, 0.74, 0.70)))
    return part


# Limbs --------------------------------------------------------------------------------------


def round_section(across, outwards, count):
    return [(math.cos(math.tau * i / count) * across, math.sin(math.tau * i / count) * outwards) for i in range(count)]


def along_arm(body, t):
    """0 is the shoulder, 1 the elbow, 2 the wrist."""
    joints = [body.head(name) for name in ("upper_arm_l", "lower_arm_l", "hand_l")]
    index = min(1, max(0, int(t)))
    return joints[index].lerp(joints[index + 1], t - index)


def arm(body, skin, leather, aged):
    part = Part(skin)
    stops = ((-0.12, 0.050, 0.052), (0.06, 0.066, 0.068), (0.24, 0.072, 0.072), (0.45, 0.060, 0.063), (0.66, 0.058, 0.061), (0.88, 0.047, 0.049), (1.06, 0.048, 0.050), (1.28, 0.055, 0.056), (1.40, 0.053, 0.053))
    part.bar([along_arm(body, t) for t, *_ in stops], [round_section(a * BULK, b * BULK, 10) for _, a, b in stops], side=(0, 1, 0), caps=(True, False))
    # A leather bracer with bronze ends covers the rest of the forearm.
    guard = Part(leather)
    stops = ((1.30, 0.054, 0.055), (1.31, 0.063, 0.064), (1.37, 0.062, 0.063), (1.39, 0.057, 0.058), (1.80, 0.043, 0.045), (1.83, 0.047, 0.049), (1.93, 0.045, 0.047), (1.94, 0.034, 0.036))
    rows = guard.bar([along_arm(body, t) for t, *_ in stops], [round_section(a * BULK, b * BULK, 10) for _, a, b in stops], side=(0, 1, 0), caps=(False, False))
    metal = guard.slot(aged)
    for row in (0, 1, 2, 5, 6):
        for face in rows[row]:
            face.material_index = metal
    return part.join(guard)


def shoulder(body, bronze, aged):
    """A bronze cap over the upper end of the arm, with a dark border. Strips hang below it."""
    top, elbow = body.head("upper_arm_l"), body.head("lower_arm_l")
    axis = (elbow - top).normalized()
    front = Vector((0, -1, 0))
    up = axis.cross(front).normalized()
    up = up if up.z > 0 else -up
    rows = []
    for along, radius in ((-0.072, 0.030), (-0.050, 0.074), (-0.012, 0.099), (0.038, 0.108), (0.044, 0.113), (0.058, 0.112), (0.058, 0.102)):
        rows.append([top + axis * along + (up * math.cos(a) + front * math.sin(a)) * radius for a in (math.radians(-112 + 28 * i) for i in range(9))])
    part = Part(bronze)
    faces = part.loft(rows, closed=False)
    border = part.slot(aged)
    for row in faces[3:]:
        for face in row:
            face.material_index = border
    # Whichever way the loft went, the outside faces away from the arm.
    part.bm.normal_update()
    sample = faces[2][4]
    if sample.normal.dot(up) < 0:
        for face in part.bm.faces:
            face.normal_flip()
    return part


def fist(skin):
    """The right hand in the axes of its socket: the grip runs along Z with the thumb on top, the
    back of the hand faces -Y, and X points away from the wrist."""
    part = Part(skin)
    # Wrist, back of the hand, knuckles. Below them runs the grip, so it stays clear of y = 0.
    rings = []
    for x, low, high, half in ((-0.098, -0.034, 0.030, 0.033), (-0.066, -0.040, 0.026, 0.040), (-0.030, -0.046, -0.012, 0.050), (0.022, -0.049, -0.016, 0.051), (0.040, -0.040, -0.018, 0.047)):
        middle, depth = (low + high) / 2, (high - low) / 2
        rings.append([Vector((x, middle + b * depth, a * half)) for a, b in ((-1, -0.45), (-0.6, -1), (0.6, -1), (1, -0.45), (1, 0.45), (0.6, 1), (-0.6, 1), (-1, 0.45))])
    part.loft(rings)
    face_outwards(part)
    for index in range(4):
        z = -0.0375 + 0.025 * index
        size = (0.95, 1.0, 1.03, 0.98)[index]
        path = [(x * size, y * size, z) for x, y in ((0.026, -0.036), (0.052, -0.018), (0.050, 0.018), (0.022, 0.036), (-0.014, 0.028))]
        finger = Part(skin)
        finger.bar(path, [[(-w, -d), (w, -d), (w * 0.72, d), (-w * 0.72, d)] for w, d in ((0.0125, 0.012), (0.0125, 0.0125), (0.012, 0.012), (0.0115, 0.0115), (0.009, 0.008))], side=(0, 0, 1))
        part.join(finger)
    thumb = Part(skin)
    path = ((-0.060, 0.004, 0.030), (-0.026, 0.030, 0.050), (0.012, 0.046, 0.046), (0.036, 0.047, 0.026))
    thumb.bar(path, [round_section(a, b, 6) for a, b in ((0.017, 0.017), (0.0165, 0.016), (0.0145, 0.014), (0.009, 0.009))], side=(0, 0, 1))
    return part.join(thumb)


# Height: middle x, middle y, half width, half depth.
LEG = tuple(
    (z, (x, y, half_width * BULK, depth * BULK))
    for z, (x, y, half_width, depth) in (
        (0.085, (0.118, 0.014, 0.036, 0.039)),
        (0.130, (0.118, 0.014, 0.034, 0.038)),
        (0.220, (0.118, 0.018, 0.047, 0.052)),
        (0.310, (0.118, 0.022, 0.062, 0.068)),
        (0.375, (0.115, 0.012, 0.059, 0.064)),
        (0.440, (0.112, -0.004, 0.051, 0.054)),
        (0.500, (0.111, -0.008, 0.057, 0.060)),
        (0.580, (0.108, -0.002, 0.067, 0.071)),
        (0.690, (0.104, 0.004, 0.062, 0.066)),
    )
)


def leg(skin):
    part = Part(skin)
    part.loft([ring((x, y, z), a, b, 10, power=2.2) for z, (x, y, a, b) in LEG], caps=(True, False))
    return part


def greave(bronze, aged, leather):
    """Covers the shin, rises over the knee, and is open behind, where a strap holds it."""
    angles = (-128, -96, -64, -32, 0, 32, 64, 96, 128)
    part = Part(bronze)
    rows = []
    for step, t in enumerate((0, 0.05, 0.28, 0.55, 0.76, 0.90, 1.0)):
        points = []
        for angle in angles:
            a = math.radians(angle)
            top = 0.455 + 0.085 * math.cos(a / 2) ** 6
            z = 0.112 + (top - 0.112) * t
            x, y, half_width, depth = interpolate(LEG, z)
            out = 0.017 if step in (0, 6) else 0.010
            # A ridge along the shin, and a round knee.
            out += 0.006 * bump(angle, 0, 40) * smoothstep(0.42, 0.34, z)
            out += 0.016 * bump(angle, 0, 80) * bump(z, 0.487, 0.055)
            # Hammered like the leg below: a groove under the knee, and the calf at the sides.
            out -= 0.006 * bump(angle, 0, 100) * bump(z, 0.425, 0.035)
            out += 0.008 * bump(abs(angle), 78, 45) * bump(z, 0.310, 0.110)
            points.append(Vector((x + math.sin(a) * (half_width + out), y - math.cos(a) * (depth + out), z)))
        rows.append(points)
    faces = part.loft(rows, closed=False)
    border = part.slot(aged)
    for face in (*faces[0], *faces[-1]):
        face.material_index = border
    part.thicken(0.009)
    x, y, half_width, depth = interpolate(LEG, 0.335)
    band = Part(leather)
    path = [(x + math.sin(a) * (half_width + 0.013), y - math.cos(a) * (depth + 0.013), 0.335) for a in (math.radians(d) for d in (112, 146, 180, 214, 248))]
    band.bar(path, [[(-0.013, -0.003), (0.013, -0.003), (0.013, 0.003), (-0.013, 0.003)]] * 5, side=(0, 0, 1), caps=(False, False))
    # Older bronze than the armour above, rubbed bright along the shin.
    def worn(point):
        x, y, _, _ = interpolate(LEG, point.z)
        shin = bump(point.x, x, 0.034) if point.y < y else 0.0
        return (0.52 + 0.42 * shin, 0.37 + 0.38 * shin, 0.28 + 0.34 * shin)

    part.paint(worn)
    return part.join(band)


def foot(skin, leather):
    part = Part(skin)
    rings = []
    for y, half, height in ((0.066, 0.026, 0.066), (0.045, 0.038, 0.098), (0.0, 0.041, 0.112), (-0.050, 0.044, 0.084), (-0.105, 0.052, 0.060), (-0.150, 0.050, 0.048), (-0.178, 0.034, 0.038)):
        shift = 0.118 + 0.05 * (0.05 - y)
        rings.append([Vector((shift + a * half, y, 0.020 + b * (height - 0.020))) for a, b in ((-0.8, 0), (0.8, 0), (1, 0.4), (0.62, 1), (-0.62, 1), (-1, 0.4))])
    part.loft(rings)
    sole = Part(leather)
    outline = ((0.080, 0.022), (0.056, 0.044), (0.0, 0.046), (-0.060, 0.052), (-0.115, 0.061), (-0.160, 0.056), (-0.192, 0.030))
    shape = [(0.118 + 0.05 * (0.05 - y) + half, y) for y, half in outline] + [(0.118 + 0.05 * (0.05 - y) - half, y) for y, half in reversed(outline)]
    sole.loft([[Vector((x, y, z)) for x, y in shape] for z in (0.0, 0.024)])
    face_outwards(sole)
    part.join(sole.bevel(0.005, angle=60, where=lambda p: p.z > 0.012))
    for y, half, height, lean in ((-0.118, 0.056, 0.062, 0.0), (-0.052, 0.050, 0.090, 0.012), (0.012, 0.047, 0.118, 0.02)):
        middle = 0.118 + 0.05 * (0.05 - y)
        band = Part(leather)
        path = [(middle - half, y + lean, 0.016), (middle - half * 0.98, y + lean / 2, 0.018 + height * 0.42), (middle - half * 0.55, y, height), (middle + half * 0.55, y, height), (middle + half * 0.98, y + lean / 2, 0.018 + height * 0.42), (middle + half, y + lean, 0.016)]
        band.bar(path, [[(-0.011, -0.004), (0.011, -0.004), (0.011, 0.004), (-0.011, 0.004)]] * 6, side=(0, 1, 0), caps=(False, False))
        part.join(band)
    # Wider around the ankle, as long as before.
    middle = Matrix.Translation((0.118, 0, 0))
    return part.move(middle @ Matrix.Diagonal((FOOT, 1.06, 1, 1)) @ middle.inverted())


# Cloak --------------------------------------------------------------------------------------


def cloak(red):
    """Falls from both shoulders behind the back, in folds that open towards the hem."""
    columns, rows = 15, 11
    part = Part(red)
    grid = []
    for j in range(rows):
        v = j / (rows - 1)
        points = []
        for i in range(columns):
            u = 2 * i / (columns - 1) - 1
            edge = abs(u)
            # The shoulders carry it, then it hangs.
            hang = smoothstep(0.0, 0.22, v)
            half = 0.196 + 0.040 * hang + 0.085 * v
            x = u * half
            over = Vector((x, 0.122 - 0.180 * edge**2.2, 1.412 - 0.055 * edge**1.6))
            z = 1.36 - 0.93 * v - 0.035 * bump(u, 0, 1) * v
            # Deep folds beside shallow ones, and a hem that is not level.
            fold = (math.cos(u * math.pi * 3.5) + 0.45 * math.cos(u * math.pi * 1.7 + 1.1)) * (0.006 + 0.027 * v)
            z += 0.016 * math.cos(u * math.pi * 3.5 + 0.4) * v**3
            behind = Vector((x + 0.012 * math.sin(u * math.pi * 3.5) * v, 0.182 + 0.100 * v - 0.085 * edge**3 * (1 - 0.35 * v) + fold, z))
            points.append(over.lerp(behind, hang) if j else over)
        grid.append(points)
    part.loft(grid, closed=False)
    part.thicken(0.011)
    # A darker woven border along the hem.
    return part.paint(lambda p: (0.62, 0.55, 0.60) if p.z < 0.50 and p.y > 0.1 else (1, 1, 1))


def cloak_weights(point):
    low = smoothstep(1.02, 0.80, point.z)
    held = smoothstep(1.16, 1.33, point.z)
    return {"chest": held, "cloak_upper": (1 - held) * (1 - low), "cloak_lower": (1 - held) * low}


def scarf(red, bronze):
    """The gathered cloth around the neck, with a brooch on the right shoulder."""
    part = Part(red)
    half = ((0.176, 0.030, 1.352), (0.158, -0.058, 1.356), (0.108, -0.116, 1.352), (0.050, -0.142, 1.334))
    path = [*half, (0, -0.148, 1.326), *[(-x, y, z) for x, y, z in reversed(half)]]
    sections = []
    for index in range(len(path)):
        fat = (0.8, 1.0, 1.12, 1.0, 1.1, 1.0, 1.12, 1.0, 0.8)[index]
        sections.append([(a * 0.034 * fat, b * 0.021 * fat) for a, b in ((-1, -0.2), (-0.45, -1), (0.1, -0.7), (0.6, -1), (1, -0.1), (0.4, 0.9), (-0.5, 0.9))])
    part.bar(path, sections, side=(0, 0, 1))
    pin = Part(bronze)
    pin.loft([ring((0, 0, z), r, r, 10) for z, r in ((0.0, 0.034), (0.010, 0.036), (0.016, 0.029), (0.013, 0.020), (0.022, 0.010))])
    turn = Vector((-0.62, -0.72, 0.34)).to_track_quat("Z", "Y").to_matrix().to_4x4()
    pin.move(Matrix.Translation((-0.136, -0.104, 1.368)) @ turn)
    return part.join(pin)


def build():
    root = scene.add("character-soldier")
    body = Humanoid("humanoid-v1", root)
    skin, white = preset("skin-olive"), preset("linen")
    bronze, aged = preset("bronze"), preset("bronze-aged")
    red, leather = preset("soldier-red"), preset("soldier-leather")

    # Hair is leather that is painted darker: a person has at most six materials.
    beard_and_cap = beard(leather).join(cap_of_hair(leather)).paint(HAIR)
    skull = head(skin, leather, white).join(beard_and_cap)
    skull.move(Matrix.Translation(HEAD)).weigh({"head": 1.0})
    neck = Part(skin)
    neck.loft([oval((0, y, z), r, r, r, 12) for z, y, r in ((1.34, 0.012, 0.084), (1.41, 0.010, 0.068), (1.47, 0.004, 0.064), (1.53, 0.002, 0.066))], caps=(False, False))
    neck.weigh(body.chain("chest", "neck", "head", blend=0.03))
    limbs = skull.join(neck)

    left_arm = arm(body, skin, leather, aged).weigh(body.chain("upper_arm_l", "lower_arm_l", "hand_l", blend=0.045))
    right_hand = fist(skin).move(body.socket_matrix("socket_hand_r") @ Matrix.Scale(HAND, 4)).weigh({"hand_r": 1.0})
    left_leg = leg(skin).weigh(body.chain("upper_leg_l", "lower_leg_l", "foot_l", blend=0.05))
    left_foot = foot(skin, leather).weigh({"foot_l": 1.0})
    shin = greave(bronze, aged, leather).weigh({"lower_leg_l": 1.0})
    for part in (left_arm, right_hand, left_leg, left_foot):
        other = part.mirrored()
        limbs.join(part).join(other)
    body.wear("body", limbs, smooth_angle=42)

    torso = {"chest": 1.0}
    plate = cuirass(bronze).join(trim(aged))
    plate.weigh(body.chain("pelvis", "spine", "chest", blend=0.08))
    cap = shoulder(body, bronze, aged).weigh({"upper_arm_l": 0.65, "clavicle_l": 0.35})
    for part in (shin, cap):
        other = part.mirrored()
        plate.join(part).join(other)
    body.wear("armour", plate, smooth_angle=46)

    waist = belt(leather, aged).join(sash(red)).weigh(body.chain("pelvis", "spine", "chest", blend=0.08))
    cloth = tunic(white, red).weigh(skirt_weights)
    skirt = war_skirt(leather, bronze).weigh(skirt_weights)
    sleeve = None
    for index in range(6):
        a = math.radians(-100 + 40 * index)
        # Around the arm, from the shoulder plate.
        axis = (body.head("lower_arm_l") - body.head("upper_arm_l")).normalized()
        front = Vector((0, -1, 0))
        up = axis.cross(front).normalized()
        up = up if up.z > 0 else -up
        out = up * math.cos(a) + front * math.sin(a)
        start = body.head("upper_arm_l") + axis * -0.012
        one = strip(leather, bronze, start + out * 0.086, start + axis * 0.150 + out * 0.106, out, 0.030, tip=0.2)
        sleeve = sleeve.join(one) if sleeve else one
    sleeve.weigh(lambda p: {"upper_arm_l": 0.8, "clavicle_l": 0.2})
    other = sleeve.mirrored()
    body.wear("tunic", cloth.join(waist).join(skirt).join(sleeve).join(other), smooth_angle=36)

    wrap = scarf(red, aged).weigh(torso)
    body.wear("cloak", cloak(red).weigh(cloak_weights).join(wrap), smooth_angle=50)

    finish.paint(reach=0.12, strength=0.85, ground=True, edges=0.7, above=0.14)
    humanoid_clips.add_all(body)
