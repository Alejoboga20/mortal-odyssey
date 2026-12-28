"""Supports GR-01: a Corinthian helmet with a horsehair crest. The origin is the middle of the
head, the face looks forward (-Y)."""

import math

from mathutils import Vector

from pipeline import finish, scene
from pipeline.materials import preset
from pipeline.shapes import Part, bump, interpolate, smoothstep

RADIUS_X, RADIUS_Y, TOP = 0.150, 0.170, 0.205

# Degrees from the front. The nose guard ends at the second, the openings begin at the third.
COLUMNS = (0, 6, 11.5, 24, 38, 51, 70, 92, 115, 138, 160, 180)
NOSE, SLIT, EYE_END = 6, 11.5, 51

# Heights at each angle, from the bottom row to the brow.
BOTTOM = ((0, -0.20), (11.5, -0.222), (24, -0.226), (38, -0.202), (51, -0.172), (70, -0.138), (92, -0.130), (115, -0.152), (138, -0.176), (180, -0.188))
MIDDLE = ((0, -0.086), (6, -0.080), (11.5, -0.112), (51, -0.10), (180, -0.10))
EYE_LOW = ((0, -0.030), (11.5, -0.050), (24, -0.052), (38, -0.036), (51, 0.004), (70, -0.020), (180, -0.030))
# The brow falls towards the nose, which gives the empty helmet a stern look.
EYE_HIGH = ((0, 0.018), (11.5, 0.014), (24, 0.027), (38, 0.034), (51, 0.020), (70, 0.030), (180, 0.030))
BROW = ((0, 0.066), (11.5, 0.054), (24, 0.060), (38, 0.066), (51, 0.064), (180, 0.070))
DOME = (0.118, 0.160, 0.190)


def heights(angle):
    low = [interpolate(stops, angle) for stops in (BOTTOM, MIDDLE, EYE_LOW, EYE_HIGH, BROW)]
    return [*low, *DOME]


def shell_point(angle, z, row):
    a = math.radians(angle)
    front = smoothstep(75, 20, angle)
    if z > 0.03:
        t = (z - 0.03) / (TOP - 0.03)
        width = math.sqrt(max(0.0, 1 - t**2.3))
    else:
        width = 1.0
    # The jaw narrows, the neck guard flares, the brow and the nose stand out.
    width -= 0.09 * smoothstep(-0.05, -0.2, z) * smoothstep(120, 70, angle)
    flare = 0.056 * smoothstep(-0.10, -0.18, z) * smoothstep(85, 150, angle)
    ridge = 0.017 * bump(z, 0.050, 0.045) * smoothstep(80, 45, angle)
    nose = 0.020 * smoothstep(0.05, -0.08, z) * smoothstep(9, 0, angle) if row <= 3 else 0.0
    beak = 0.022 * smoothstep(-0.05, -0.2, z) * front
    x = math.sin(a) * (RADIUS_X * width + flare + ridge)
    y = -math.cos(a) * (RADIUS_Y * width + flare + ridge) - nose - beak
    return Vector((x, y, z))


def is_open(angle_low, angle_high, row):
    """Eyes, the gaps beside the nose guard, and the slit below it."""
    if row <= 2 and NOSE <= angle_low and angle_high <= SLIT:
        return True
    if row == 0 and angle_high <= NOSE:
        return True
    return row == 2 and SLIT <= angle_low and angle_high <= EYE_END


def shell(bronze, aged):
    angles = [-a for a in reversed(COLUMNS[1:-1])] + list(COLUMNS)
    part = Part(bronze)
    grid = [
        [part.bm.verts.new(shell_mirrored(angle, row)) for angle in angles]
        for row in range(5 + len(DOME))
    ]
    crown = part.bm.verts.new((0, 0.004, TOP))
    count = len(angles)
    for row in range(len(grid) - 1):
        for i in range(count):
            j = (i + 1) % count
            low, high = sorted((abs(angles[i]), abs(angles[j])))
            if not is_open(low, high, row):
                part.bm.faces.new((grid[row][i], grid[row][j], grid[row + 1][j], grid[row + 1][i]))
    for i in range(count):
        part.bm.faces.new((grid[-1][i], grid[-1][(i + 1) % count], crown))
    loose = [vert for vert in part.bm.verts if not vert.link_faces]
    for vert in loose:
        part.bm.verts.remove(vert)
    part.thicken(0.013)
    # Nobody sees the lining of the dome.
    part.bm.normal_update()
    part.remove(
        face
        for face in part.bm.faces
        if (centre := face.calc_center_median()).z > 0.075 and face.normal.dot(centre) < 0
    )
    # A darker border runs around the openings and the lower edge.
    return part.bevel(0.0065, angle=62, where=lambda p: p.z < 0.07, material=aged)


def shell_mirrored(angle, row):
    point = shell_point(abs(angle), heights(abs(angle))[row], row)
    return Vector((math.copysign(point.x, angle) if angle else 0.0, point.y, point.z))


# Degrees from the front over the crown to the neck, height of the hair above the helmet.
CREST = tuple(
    (36 + 9.5 * i, height * 1.22)
    for i, height in enumerate(
        (0.040, 0.078, 0.099, 0.112, 0.120, 0.124, 0.124, 0.121, 0.115, 0.108, 0.100, 0.092, 0.084, 0.076, 0.066, 0.052, 0.024)
    )
)


def over_the_top(degrees, height):
    a = math.radians(degrees)
    y, z = -math.cos(a), math.sin(a)
    # Follows the dome, then hangs behind it.
    base = Vector((0, y * (RADIUS_Y + 0.004), 0.03 + z * (TOP - 0.03 + 0.002)))
    outwards = Vector((0, y / RADIUS_Y, z / (TOP - 0.03))).normalized()
    if degrees > 150:
        base.y += 0.012 * (degrees - 150) / 40
    return base + outwards * height


def crest(aged, red):
    hair = Part(red)
    rings = []
    for index, (degrees, height) in enumerate(CREST):
        # Locks: every second section is shorter and thinner.
        lock = 1.0 if index % 2 else 0.93
        width = 0.021 * (1.0 if index % 2 else 0.80)
        ring = []
        for x, h in ((-0.013, 0.010), (-width, height * 0.55), (-width * 0.55, height * lock), (width * 0.55, height * lock), (width, height * 0.55), (0.013, 0.010)):
            point = over_the_top(degrees, h)
            ring.append(Vector((x, point.y, point.z)))
        rings.append(ring)
    hair.loft(rings)
    # Lighter tips, and a dark line between the locks.
    shades = [1.0 if index % 2 else 0.62 for index in range(len(CREST))]

    def shade(point):
        degrees = math.degrees(math.atan2((point.z - 0.03) / (TOP - 0.03), -point.y / RADIUS_Y)) % 360
        index = min(range(len(CREST)), key=lambda i: abs(CREST[i][0] - degrees))
        away = Vector((0, point.y / RADIUS_Y, (point.z - 0.03) / (TOP - 0.03))).length - 1
        return (shades[index] * (0.6 + 0.4 * smoothstep(0.1, 0.6, away)),) * 3

    hair.paint(shade)

    rail = Part(aged)
    rings = []
    for degrees, _ in CREST[::2]:
        low, high = over_the_top(degrees, -0.006), over_the_top(degrees, 0.017)
        rings.append([Vector((x, p.y, p.z)) for x, p in ((-0.019, low), (-0.015, high), (0.015, high), (0.019, low))])
    rail.loft(rings)
    return hair, rail


def build():
    root = scene.add("helmet-corinthian")
    bronze, aged, red = preset("bronze-polished"), preset("bronze-aged"), preset("soldier-red")
    hair, rail = crest(aged, red)
    # Warmer than a blade: polished, but worn every day.
    metal = shell(bronze, aged).paint((1.0, 0.86, 0.66)).join(rail)
    scene.add("shell", metal.mesh("shell", smooth_angle=38), parent=root)
    scene.add("crest", hair.mesh("crest", smooth_angle=24), parent=root)
    finish.paint(reach=0.10, strength=0.85, edges=0.8)
