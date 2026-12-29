# GR-06: the Minotaur

The first creature: `creature-minotaur` and its separate axe `weapon-minotaur-axe`. What all models share is in [ART_FOUNDATION.md](ART_FOUNDATION.md), and the
[Art Direction Document](ART_DIRECTION_DOCUMENT.md) decides how things look.

**Status:** the product owner approved both on 2026-12-29. Nothing here is a game rule:
there are no statistics, damage, charge rules or occupied tiles.

![From the board camera, before and after the feedback of the product owner](../images/art-minotaur-before-after.png)

## Commands

```bash
pnpm assets:generate weapon-minotaur-axe creature-minotaur  # the axe first: the preview shows it
pnpm assets:preview creature-minotaur --views all
pnpm --filter @mortal-odyssey/asset-tools test minotaur     # contact with the ground, axe and horns
pnpm test:blender                                           # reproduces every GLB. Needs Blender
pnpm --filter @mortal-odyssey/e2e test:e2e:assets creature-review  # pictures of the review page
pnpm dev                                                    # then /creature-review
```

The pictures of the review page go to `tools/assets/output/creature-review/`, which is not committed.

## Design

- **A bull at first sight from above.** The horns open wide and turn up, so their curve is an outline for the
  board camera. The head is up in `idle` and `walk`. A pale muzzle, a dark nose and amber eyes mark the face.
- **Weight on top.** Shoulders, chest and hump are broad over narrow hooves. The legs are those of a bull,
  with a hock and a hoof.
- **Tones that separate the parts.** The mane is dark with chestnut tips, the legs are lighter, the hair over
  the hooves is paler still, and the hooves are horn.
- **Fur is sculpted**, as on a miniature: thick single locks in rows, no cards and no transparency.
- **Little equipment**, which leaves the body visible: one bronze pauldron, bracers, crossed straps with a
  disc, a belt with a red cloth, bands on the horns and a nose ring. All of it is part of the body.
- In `idle` the axe leans away from the horns, with the flat of its blades towards the board camera.

## Scale

Metres at real size. The origin is on the ground between the hooves, and the front is +Z in glTF.

| Measure                               | Metres              | Next to the soldier (1.80) |
| ------------------------------------- | ------------------- | -------------------------- |
| Top of the head and its hair, at rest | 2.83                | 1.57 ×                     |
| Tips of the horns, at rest            | 3.08                | 1.71 ×                     |
| Tips of the horns, start of `idle`    | 3.14                | 1.74 ×                     |
| Exported size, x × y × z              | 2.66 × 3.08 × 1.47  |                            |
| Area of the hooves in `idle`, x × z   | 1.27 × 0.71         |                            |
| Axe                                   | 0.86 × 2.16 × 0.164 |                            |

**On the board.** The review scenes draw models at 0.62 on tiles with a radius of 1. At real size such a tile is
1.40 m from its centre to a side, and the centre of its neighbour is 2.79 m away. The hooves and the
selection ring stay on one tile. The left hand and the axe do not: the furthest point of the axe is this far
from the centre.

| Clip   | `idle` | `walk` | `receive-hit` | `charge-ready` | `melee-attack` |
| ------ | ------ | ------ | ------------- | -------------- | -------------- |
| Metres | 2.01   | 1.98   | 2.23          | 2.42           | 3.40           |

So the axe hangs over the neighbouring tile, and in front of a figure that stands behind it on that side. The
attack passes the centre of the next tile. Whether the Minotaur occupies one tile or more is an open decision,
and this overlap must not be read as an answer.

## Rig: minotaur-v1

```text
root
└ pelvis
  ├ spine ─ chest ─┬ neck ─ head
  │                └ clavicle_l/_r ─ upper_arm ─ lower_arm ─ hand
  ├ upper_leg_l/_r ─ lower_leg ─ foot ─ toe
  ├ tail_upper ─ tail_lower
  ├ cloth_front
  └ cloth_back
```

26 bones, in `tools/assets/blender/rigs/minotaur-v1.json`.

- **Shared with `humanoid-v1`:** names, parents and axes of all bones except the cloak, and all nine sockets
  with the same names, parents and directions. An item of the soldier fits the same socket.
- **Its own:** proportions, `toe` (the hoof), the tail and the cloth. It has no cloak bones.
- **Clips are not interchangeable** between the two rigs: positions differ, and so do the joints of the legs.
- The rest pose has the arms lowered, palms inwards. A vertex has at most four weights, which add up to 1.

`HoofedBiped` in `pipeline/creature.py` extends `Humanoid`: it solves a leg with three segments, and places the hoof
by the lowest point of its sole.

## Clips

30 frames per second, in place.

| Clip           | Seconds | What happens                                                                        |
| -------------- | ------- | ----------------------------------------------------------------------------------- |
| `idle`         | 3.0     | Heavy breath. Loops                                                                 |
| `walk`         | 1.2     | Two heavy steps. A standing hoof moves at a constant 0.91 m/s. Loops                |
| `melee-attack` | 0.9     | Overhead cut with a step forwards. The blow lands at 55 %                           |
| `receive-hit`  | 0.4     | Thrown back, stays on its hooves                                                    |
| `charge-ready` | 1.8     | Horns down, two scrapes of a hoof. Only the threat: there is no run and no gameplay |

The last three start and end in the pose of `idle`. `tools/assets/tests/minotaur.test.ts` checks that hooves neither
sink in nor slide, that the axe misses body, horns and ground, that the horns miss shoulders, arms and back,
and that an edge of the axe leads where it is fastest. It samples 49 moments of each clip.

## Geometry and materials

| Asset                 | Triangles | Vertices | Meshes | Materials | File     |
| --------------------- | --------- | -------- | ------ | --------- | -------- |
| `creature-minotaur`   | 11,334    | 9,759    | 5      | 5         | 786.7 kB |
| `weapon-minotaur-axe` | 982       | 1,249    | 3      | 3         | 54.1 kB  |

With the axe it has 12,316 triangles: above the target of 12,000, below the limit of 20,000. The new category
`creatures` in `budgets.ts` holds these numbers and a limit of 6 materials.

`minotaur-hide` and `horn-ivory` are new presets. Leather, bronze and red cloth are those of the soldier. Skin and fur share
one material and differ in vertex colors.

## Reusable parts

| File in `tools/assets/blender/pipeline` | For                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------ |
| `sculpt.py`                             | Organic bodies: smooth unions of volumes, a mesh within a triangle count, wash |
| `creature.py`                           | Any creature that stands on two hooves                                         |
| `minotaur_clips.py`                     | Only the Minotaur: the poses belong to its proportions                         |

## Review page

`/creature-review`, in development only, shows the Minotaur with the soldier (GR-01) on the plains tiles. It
changes arrangement, facing, framing, clip, moment, axe and ground indicators. It has no rules. Files:
`apps/web/src/diagnostics/creature-review/`.

![Among six soldiers](../images/art-minotaur-surrounded.png)

## Known limitations

- The equipped creature is 316 triangles above its target.
- From some facings the axe covers part of a figure on the neighbouring tile.
- Seen from the axe side, the blades are narrow in `idle`: they face forwards and back.
- Pauldron, belt and cloth are part of the body and cannot be exchanged.
- Close up the fur is faceted, on purpose.
