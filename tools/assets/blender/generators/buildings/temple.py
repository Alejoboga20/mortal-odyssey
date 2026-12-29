"""GR-05: a small Doric temple with one common structure and exchangeable ornaments. It stands on
the ground, the origin is the middle of its footprint, and the entrance looks to the front (-Y).

Sizes are those of an exploration miniature next to a person of 1.80 m, not of a real temple. See
docs/art-direction/TEMPLE.md.

Parameters: ornament is "plain", "zeus" or "ares" and only changes the nodes under `ornaments`.
stage is "complete" or "unfinished", a demonstration of what construction could look like.
"""

import math
import random

from mathutils import Matrix, Vector

from pipeline import finish, scene
from pipeline.architecture import (
    block,
    course,
    door_frame,
    doric_column,
    face,
    gable_band,
    moulding,
    multiply,
    pedestal,
    plate,
    ridge_tiles,
    rod,
    shaft,
    stairs,
    tiled_slope,
    times,
    triglyph,
    vary,
    wall,
    wall_face,
)
from pipeline.materials import preset
from pipeline.shapes import Part, smoothstep

from . import temple_ornaments

# Footprint: fits on one tile when the front looks at an edge of the hexagon.
HALF_WIDTH, HALF_DEPTH = 0.86, 1.16
STEP = 0.10
FLOOR = 3 * STEP
TREAD = 0.06
# The stairs project in front of the steps, so the colonnade stands a little back.
STEPS_FRONT = -1.06
MIDDLE = 0.05
COLUMN_X = (-0.61, -0.225, 0.225, 0.61)
COLUMN_Y = tuple(MIDDLE + 0.43 * i for i in (-2, -1, 0, 1, 2))
COLUMN_HEIGHT, COLUMN_RADIUS = 1.0, 0.105
BEAM = FLOOR + COLUMN_HEIGHT
# Half size of the architrave.
BEAM_X, BEAM_Y = 0.695, 0.945
FRIEZE_LOW, FRIEZE_HIGH = BEAM + 0.135, BEAM + 0.262
EAVE_X, EAVE = 0.795, BEAM + 0.362
RISE = 0.355
PANS = 10  # Flat tiles side by side.
ROOF_FRONT, ROOF_BACK = MIDDLE - BEAM_Y - 0.10, MIDDLE + BEAM_Y + 0.10
# The room behind the columns.
ROOM_X, ROOM_FRONT, ROOM_BACK = 0.37, -0.43, 0.68
DOOR_WIDTH, DOOR_HEIGHT = 0.27, 0.60
STAIR = 0.26
PLINTH = (0.275, 0.445)
PLINTH_FRONT = -1.14

# Warm natural tones on the shared materials. Darker and yellower than the decorated marble.
QUARRY = (0.86, 0.80, 0.71)
OCHRE = (0.93, 0.80, 0.62)
IVORY = (0.99, 0.965, 0.92)
FINISH = {"reach": 0.24, "strength": 0.72, "ground": True, "edges": 0.85, "above": 0.08}


def tile_tone(rng):
    """Fired clay: most tiles alike, a few paler or darker."""
    # Above 1 uses the headroom of the material, because the wash between the covers takes light away.
    light = rng.choice((0.96, 1.06, 1.12, 1.12, 1.20, 1.20))
    return times((light, light, light), vary(rng, 0.06, 0.16))


def dusty(point):
    """Earth that the rain splashes against the lowest stones."""
    clean = smoothstep(-0.02, 0.17, point.z)
    return (0.80 + 0.20 * clean, 0.72 + 0.28 * clean, 0.62 + 0.38 * clean)


def foundation(rng):
    """Three steps of squared limestone, a flight of stairs, and a plinth on either side of it."""
    part = Part(preset("limestone"))
    for level in range(3):
        front = STEPS_FRONT + TREAD * level
        side, back = HALF_WIDTH - TREAD * level, HALF_DEPTH - TREAD * level
        tone = times(QUARRY, (0.93 + 0.035 * level,) * 3)
        course(part, (-side, front, STEP * level), (side, back, STEP * (level + 1)), 0.16, ((4, 5), (3, 4), (4, 4))[level], rng, bevel=(0.016, 0.012, 0.011)[level], color=tone)
    front, back = STEPS_FRONT + TREAD * 2 + 0.16, HALF_DEPTH - TREAD * 2 - 0.16
    side = HALF_WIDTH - TREAD * 2 - 0.16
    # The floor, in slabs that follow the columns. It reaches under the bevels of the outer stones.
    front, back, side = front - 0.012, back + 0.012, side + 0.012
    stops = (front, -0.44, 0.02, 0.45, back)
    for a, b in zip(stops, stops[1:]):
        for x0, x1 in ((-side, 0), (0, side)):
            face(part, ((x0, a, FLOOR - 0.001), (x1, a, FLOOR - 0.001), (x1, b, FLOOR - 0.001), (x0, b, FLOOR - 0.001)), times(QUARRY, vary(rng)), towards=(0, 0, 1))
    stairs(part, (-STAIR, -HALF_DEPTH, 0), (STAIR, STEPS_FRONT + TREAD * 2 + 0.03, FLOOR + 0.002), 6, rng, color=(0.95, 0.90, 0.82))
    return multiply(part, dusty)


def plinths(rng):
    part = Part(preset("marble"))
    for x in (-1, 1):
        x0, x1 = sorted((x * PLINTH[0], x * PLINTH[1]))
        pedestal(part, (x0, PLINTH_FRONT, 0), (x1, PLINTH_FRONT + 0.17, FLOOR + 0.04), color=times(IVORY, vary(rng, 0.05)))
    return multiply(part, dusty)


def column_places():
    for x in COLUMN_X:
        for y in COLUMN_Y:
            if x in (COLUMN_X[0], COLUMN_X[-1]) or y in (COLUMN_Y[0], COLUMN_Y[-1]):
                yield x, y


def columns(rng):
    part = Part(preset("marble"))
    for x, y in column_places():
        doric_column(part, (x, y, FLOOR), COLUMN_HEIGHT, COLUMN_RADIUS, color=times(IVORY, vary(rng, 0.05, 0.08)))
    return part


def room_walls(rng, heights):
    """Plastered in ochre, so that pale columns stand out before it."""
    part = Part(preset("limestone"))
    corners = ((-ROOM_X, ROOM_FRONT), (ROOM_X, ROOM_FRONT), (ROOM_X, ROOM_BACK), (-ROOM_X, ROOM_BACK))
    for i, stones in enumerate((2, 3, 2, 3)):
        wall_face(part, corners[i], corners[(i + 1) % 4], FLOOR, heights, stones, rng, color=OCHRE)
    return part


def door(part):
    """Two leaves of dark wood with bronze nails, set back in a marble frame."""
    marble, wood, bronze = preset("marble"), preset("dark-wood"), preset("bronze")
    y = ROOM_FRONT
    frame = Part(marble)
    door_frame(frame, (0, y, FLOOR), DOOR_WIDTH, DOOR_HEIGHT, border=0.050, depth=0.050, color=IVORY)
    part.join(frame)
    leaves = Part(wood)
    for side in (-1, 1):
        x0, x1 = sorted((side * 0.003, side * DOOR_WIDTH / 2))
        for low, high in ((0.012, 0.27), (0.285, DOOR_HEIGHT)):
            block(leaves, (x0, y - 0.018, FLOOR + low), (x1, y, FLOOR + high), bevel=0.010, open=("back",))
    part.join(leaves)
    nails = Part(bronze)
    for side in (-1, 1):
        for height in (0.075, 0.205, 0.35, 0.53):
            for x in (0.035, 0.098):
                size = 0.0095
                middle = Vector((side * x, y - 0.018, FLOOR + height))
                tip = middle + Vector((0, -size * 0.9, 0))
                rim = [middle + Vector((sx * size, 0, sz * size)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                for a, b in zip(rim, rim[1:] + rim[:1]):
                    face(nails, (a, b, tip), towards=(a + b) / 2 - middle + Vector((0, -size, 0)))
    part.join(nails)


def entablature(rng):
    marble = preset("marble")
    part = Part(marble)
    centre, half = (0, MIDDLE), (BEAM_X, BEAM_Y)
    z = BEAM + 0.115
    # One long stone from column to column, with the joints above their middles.
    for sign, name, behind in ((-1, "front", "back"), (1, "back", "front")):
        stops = (-BEAM_X, *COLUMN_X[1:-1], BEAM_X)
        y0, y1 = sorted((MIDDLE + sign * BEAM_Y, MIDDLE + sign * (BEAM_Y - 0.17)))
        for i, (a, b) in enumerate(zip(stops, stops[1:])):
            joint = [side for side, inner in (("left", i > 0), ("right", i < 2)) if inner]
            block(part, (a, y0, BEAM), (b, y1, z), bevel=0.007, open=("top", behind), joint=joint, color=times(IVORY, vary(rng, 0.06)))
    for sign, inner in ((-1, "right"), (1, "left")):
        stops = (MIDDLE - BEAM_Y + 0.17, *COLUMN_Y[1:-1], MIDDLE + BEAM_Y - 0.17)
        x0, x1 = sorted((sign * BEAM_X, sign * (BEAM_X - 0.17)))
        for a, b in zip(stops, stops[1:]):
            block(part, (x0, a, BEAM), (x1, b, z), bevel=0.007, open=("top", inner), joint=("front", "back"), color=times(IVORY, vary(rng, 0.06)))
    # The ceiling, seen between the columns from close by.
    x, y = BEAM_X - 0.1, BEAM_Y - 0.1
    face(part, ((-x, MIDDLE - y, BEAM + 0.05), (x, MIDDLE - y, BEAM + 0.05), (x, MIDDLE + y, BEAM + 0.05), (-x, MIDDLE + y, BEAM + 0.05)), (0.6, 0.52, 0.42), towards=(0, 0, -1))
    moulding(part, centre, half, ((0.0, z), (0.016, z), (0.016, FRIEZE_LOW), (0.0, FRIEZE_LOW)), color=IVORY)
    # The ground of the frieze is a warmer stone, so that the grooved panels read from afar.
    moulding(part, centre, half, ((-0.004, FRIEZE_LOW), (-0.004, FRIEZE_HIGH)), color=(0.80, 0.68, 0.53))
    moulding(
        part,
        centre,
        half,
        ((0.012, FRIEZE_HIGH - 0.012), (0.030, FRIEZE_HIGH + 0.012), (0.088, FRIEZE_HIGH + 0.022), (0.088, FRIEZE_HIGH + 0.066), (0.100, FRIEZE_HIGH + 0.076), (0.100, EAVE)),
        color=IVORY,
        caps=(False, True),
    )
    height = FRIEZE_HIGH - FRIEZE_LOW
    for (x, y), out in frieze_places(is_panel=True):
        triglyph(part, (x, y, FRIEZE_LOW), 0.092, height, 0.020, out=out, color=IVORY)
    return part


def frieze_places(*, is_panel):
    """Middles of the grooved panels, or of the square fields between them, with their direction."""
    def along(stops):
        both = sorted([*stops, *((a + b) / 2 for a, b in zip(stops, stops[1:]))])
        return both if is_panel else [(a + b) / 2 for a, b in zip(both, both[1:])]

    # The outermost panels stand at the corners rather than above the middle of a column.
    edge = 0.054
    xs = along((-BEAM_X + edge, *COLUMN_X[1:-1], BEAM_X - edge))
    ys = along((MIDDLE - BEAM_Y + edge, *COLUMN_Y[1:-1], MIDDLE + BEAM_Y - edge))
    for sign in (-1, 1):
        for x in xs:
            yield (x, MIDDLE + sign * BEAM_Y), (0, sign)
        for y in ys:
            yield (sign * BEAM_X, y), (sign, 0)


def roof(rng):
    marble, clay = preset("marble"), preset("terracotta")
    part = Part(marble)
    for sign, edge in ((-1, ROOF_FRONT), (1, ROOF_BACK)):
        wall = MIDDLE + sign * (BEAM_Y - 0.03)
        # The field of the gable lies deep in its frame.
        face(part, ((-EAVE_X, wall, EAVE), (EAVE_X, wall, EAVE), (0, wall, EAVE + RISE)), times(IVORY, (1.0, 0.93, 0.84)), towards=(0, sign, 0))
        gable_band(part, EAVE_X, EAVE, RISE, -0.050, 0.004, edge - sign * 0.012, wall - sign * 0.02, bevel=0.007, color=IVORY)
        gable_band(part, EAVE_X + 0.012, EAVE, RISE, 0.004, 0.040, edge + sign * 0.012, edge - sign * 0.075, bevel=0.010, color=IVORY)
    tiles = Part(clay)
    y0, y1 = ROOF_FRONT + 0.05, ROOF_BACK - 0.05
    for side in (-1, 1):
        tiled_slope(tiles, (side * (EAVE_X + 0.020), EAVE + 0.006), (0, EAVE + RISE + 0.006), y0, y1, PANS, 4, rng, tone=tile_tone, cover=(0.035, 0.038))
        # An upright leaf closes every row of cover tiles.
        width = (y1 - y0) / PANS
        for i in range(1, PANS):
            leaf = [(x * 0.064, z * 0.082) for x, z in ((-0.52, 0), (0.52, 0), (0.60, 0.55), (0, 1.0), (-0.60, 0.55))]
            place = (side * (EAVE_X + 0.012), y0 + width * i, EAVE - 0.002)
            plate(part, leaf, place, thickness=0.018, facing=(side, 0), color=IVORY)
    ridge_tiles(tiles, y0, y1, EAVE + RISE + 0.022, 7, rng, tone=tile_tone)
    # Small bases that carry the ornaments on the gables.
    for sign, edge in ((-1, ROOF_FRONT), (1, ROOF_BACK)):
        for x, z in ((-EAVE_X + 0.045, EAVE + 0.03), (EAVE_X - 0.045, EAVE + 0.03), (0, EAVE + RISE + 0.01)):
            a, b = sorted((edge - sign * 0.002, edge - sign * 0.112))
            block(part, (x - 0.052, a, z), (x + 0.052, b, z + 0.058), bevel=0, open=("bottom",), color=IVORY)
    return part.join(tiles)


# Where ornaments go. Every variant uses the same places.
PLACES = temple_ornaments.Places(
    gable=((0, ROOF_FRONT + 0.065), (0, ROOF_BACK - 0.065)),
    gable_wall=(MIDDLE - BEAM_Y + 0.03, MIDDLE + BEAM_Y - 0.03),
    gable_height=EAVE,
    gable_size=(EAVE_X, RISE),
    apex=EAVE + RISE + 0.066,
    corner_x=EAVE_X - 0.045,
    corner=EAVE + 0.086,
    plinth=((PLINTH[0] + PLINTH[1]) / 2, PLINTH_FRONT + 0.085, FLOOR + 0.04),
    beam=(BEAM_X, MIDDLE - BEAM_Y, MIDDLE + BEAM_Y, BEAM, BEAM + 0.115),
    bays_x=((COLUMN_X[0] + COLUMN_X[1]) / 2, (COLUMN_X[2] + COLUMN_X[3]) / 2),
    fields=tuple(frieze_places(is_panel=False)),
    field_heights=(FRIEZE_LOW, FRIEZE_HIGH),
    slope=(EAVE_X + 0.020, EAVE + 0.006, RISE, MIDDLE),
)


def complete(root, ornament, rng):
    structure = scene.add("structure", parent=root)
    walls = room_walls(rng, (0.27, 0.185, 0.185, 0.185, 0.225))
    door(walls)
    for name, part, angle in (
        ("foundation", foundation(rng).join(plinths(rng)), 32),
        ("columns", columns(rng), 14),
        ("room", walls, 32),
        ("entablature", entablature(rng), 32),
        ("roof", roof(rng), 32),
    ):
        scene.add(name, part.mesh(name, smooth_angle=angle, weld=False), parent=structure)
    # Shaded before there are ornaments, or the structure would differ between variants.
    finish.paint(**FINISH)
    ornaments = scene.add("ornaments", parent=root)
    parts = temple_ornaments.STYLES[ornament](PLACES).items()
    finish.paint(**FINISH, only=[scene.add(name, part.mesh(name, smooth_angle=32, weld=False), parent=ornaments) for name, part in parts])


def unfinished(root, rng):
    """A demonstration of what building could look like: the same foundation, and the components of
    the finished temple in different states. It defines no stages of the game."""
    marble, limestone, wood = preset("marble"), preset("limestone"), preset("dark-wood")
    structure = scene.add("structure", parent=root)
    base = foundation(rng)
    scene.add("foundation", base.mesh("foundation", smooth_angle=32, weld=False), parent=structure)

    # The rear is furthest. In front there are only the first drums.
    left, inner_left, inner_right, right = COLUMN_X
    y0, y1, y2, y3, y4 = COLUMN_Y
    complete_at = {(left, y4), (inner_left, y4), (inner_right, y4), (right, y4), (left, y3), (left, y2), (right, y3)}
    drums = {(left, y1): 0.66, (left, y0): 0.36, (right, y2): 0.62, (right, y1): 0.34, (inner_left, y0): 0.17}
    part = Part(marble)
    for x, y in column_places():
        tone = times(IVORY, vary(rng, 0.05, 0.08))
        if (x, y) in complete_at:
            doric_column(part, (x, y, FLOOR), COLUMN_HEIGHT, COLUMN_RADIUS, color=tone, top=True)
        elif (x, y) in drums:
            z = 0.0
            # Drums are shorter than a shaft, and their joints show.
            while z < drums[x, y] - 0.01:
                step = min(0.18, drums[x, y] - z)
                radius = COLUMN_RADIUS * (1 - 0.24 * z / 0.88)
                shaft(part, (x, y, FLOOR + z), step - 0.006, radius, taper=0.985, color=times(tone, vary(rng, 0.10)), top=True)
                z += step
    # The first beams lie on the rear columns.
    for a, b in ((left - 0.085, inner_left), (inner_left, inner_right)):
        block(part, (a, y4 - 0.085, BEAM), (b, y4 + 0.085, BEAM + 0.115), bevel=0.008, color=times(IVORY, vary(rng, 0.06)))
    scene.add("columns", part.mesh("columns", smooth_angle=14, weld=False), parent=structure)

    # Walls grow from the back to the front, with a gap for the door.
    room = Part(limestone)
    heights, thick = (0.20, 0.15, 0.15, 0.15), 0.09
    wall(room, (ROOM_X, ROOM_BACK), (-ROOM_X, ROOM_BACK), FLOOR, heights, 3, rng, thickness=-thick, color=OCHRE)
    wall(room, (-ROOM_X, ROOM_BACK - thick), (-ROOM_X, ROOM_FRONT), FLOOR, heights[:3], 4, rng, thickness=thick, color=OCHRE, missing={(2, 3), (2, 4), (1, 4)})
    wall(room, (ROOM_X, ROOM_FRONT), (ROOM_X, ROOM_BACK - thick), FLOOR, heights[:3], 4, rng, thickness=thick, color=OCHRE, missing={(2, 0), (2, 1), (2, 2), (1, 0)})
    scene.add("room", room.mesh("room", smooth_angle=32, weld=False), parent=structure)

    site = scene.add("site", parent=root)
    scaffold = Part(wood)
    pale = (1.0, 0.95, 0.86)
    # Around the column that is growing on the right.
    xs, ys = (right - 0.15, right + 0.16), (y1 - 0.18, y2 + 0.19)
    for x in xs:
        for y in ys:
            foot = FLOOR if x < right else 2 * STEP
            rod(scaffold, (x, y, foot), (x, y, FLOOR + 0.98), 0.016, sides=5, color=pale)
    for z in (FLOOR + 0.42, FLOOR + 0.80):
        for x in xs:
            rod(scaffold, (x, ys[0] - 0.05, z), (x, ys[1] + 0.05, z), 0.013, sides=4, color=pale)
        for y in ys:
            rod(scaffold, (xs[0] - 0.05, y, z + 0.022), (xs[1] + 0.05, y, z + 0.022), 0.013, sides=4, color=pale)
    rod(scaffold, (xs[1] + 0.014, ys[0], FLOOR + 0.02), (xs[1] + 0.014, ys[1], FLOOR + 0.80), 0.011, sides=4, color=pale)
    for i in range(2):
        x = xs[1] - 0.095 * (i + 1) + 0.03
        block(scaffold, (x, ys[0] - 0.07, FLOOR + 0.835), (x + 0.086, ys[1] + 0.07, FLOOR + 0.857), bevel=0.004, color=times((1, 0.96, 0.9), vary(rng, 0.2)))
    # A hoist over the front: two legs, a stay, and a drum on a rope.
    head = Vector((0.05, y0 + 0.10, FLOOR + 1.02))
    for x in (-0.12, 0.34):
        rod(scaffold, (x, y0 + 0.30, FLOOR), head, 0.020, sides=5, color=pale)
    rod(scaffold, (0.0, y0 + 0.265, FLOOR + 0.30), (0.235, y0 + 0.245, FLOOR + 0.30), 0.013, sides=4, color=pale)
    rope = (1.0, 1.0, 1.0)
    fibre = Part(limestone)
    rod(fibre, head, (head.x, head.y - 0.02, FLOOR + 0.575), 0.007, sides=4, color=times(rope, (0.78, 0.66, 0.48)))
    rod(fibre, head, (0.06, ROOM_FRONT + 0.48, FLOOR + 0.01), 0.006, sides=4, color=times(rope, (0.78, 0.66, 0.48)))
    scaffold.join(fibre)
    stones = Part(marble)
    middle = Vector((head.x, head.y - 0.02, FLOOR + 0.40))
    shaft(stones, middle, 0.15, 0.094, taper=0.985, color=IVORY, top=True)
    for side in (-1, 1):
        rod(scaffold, middle + Vector((side * 0.088, 0, 0.10)), middle + Vector((0, 0, 0.215)), 0.006, sides=4, material=limestone, color=(0.78, 0.66, 0.48))
    # Waiting on the floor: squared stones, and a drum on its side.
    for low, high in (((-0.52, -0.74, 0), (-0.30, -0.60, 0.085)), ((-0.53, -0.585, 0), (-0.32, -0.45, 0.085)), ((-0.50, -0.68, 0.085), (-0.29, -0.54, 0.165))):
        lift = Vector((0, 0, FLOOR))
        block(scaffold, Vector(low) + lift, Vector(high) + lift, bevel=0.009, color=times(OCHRE, vary(rng, 0.14)), material=limestone)
    drum = Part(marble)
    shaft(drum, (0, 0, -0.08), 0.16, 0.098, taper=0.985, color=IVORY, top=True)
    stones.join(drum.move(Matrix.Translation((0.46, y0 + 0.02, FLOOR + 0.092)) @ Matrix.Rotation(0.5, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X")))
    scaffold.join(stones)
    scene.add("scaffolding", scaffold.mesh("scaffolding", smooth_angle=32, weld=False), parent=site)


def build(ornament="plain", stage="complete"):
    # The seed is cosmetic: the tint of each stone and tile. All variants share it.
    rng = random.Random(5)
    root = scene.add("temple")
    if stage == "complete":
        complete(root, ornament, rng)
    elif stage == "unfinished":
        unfinished(root, rng)
        finish.paint(**FINISH)
    else:
        raise ValueError(f'Unknown stage "{stage}"')
