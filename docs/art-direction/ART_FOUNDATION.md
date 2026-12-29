# Art foundation

What all models share, and the four references of the first quality gate: GR-01 soldier, GR-03 plains
tile, GR-07 bronze xiphos and GR-08 amphora. The [Art Direction Document](ART_DIRECTION_DOCUMENT.md)
decides how things look; this page explains how the repository makes and checks them. Commands and files
of the pipeline are in [ASSET_PIPELINE.md](../ASSET_PIPELINE.md). Buildings are in [TEMPLE.md](TEMPLE.md), all approved (GR-05).

Bronze has three tones on the soldier, so that the parts read from the board camera: a polished helmet, a
redder cuirass with oxide painted into its grooves, and dark greaves. The blade is dark between bright
edges, because pale metal disappears on dry grass.

**Status:** the product owner approved the first quality gate on 2026-12-28: the soldier with helmet,
shield, xiphos and spear, the amphora and the four plains tiles. They are the benchmark for later assets. A new
asset starts as `pending`: passing the checks is not artistic approval.

The first creature has its own page: [GR-06, the Minotaur](GR-06-MINOTAUR.md).

## Commands

```bash
pnpm assets:doctor                                        # Blender 4.5 LTS, made with 4.5.18
pnpm assets:generate character-soldier helmet-corinthian shield-round-bronze \
  weapon-bronze-xiphos weapon-hoplite-spear item-amphora  # .blend, GLB, preview, icon, report
pnpm assets:generate --category terrain                   # the four plains tiles
pnpm assets:preview character-soldier --views all         # front, side, rear and gameplay
pnpm assets:check                                         # validates everything, needs no Blender
pnpm test:blender                                         # proves that generators reproduce the GLBs
pnpm --filter @mortal-odyssey/e2e test:e2e:assets art-review  # pictures of the review scene
```

Items are always generated before the characters that carry them. Changing the generator of an item makes
the preview of its bearer outdated, which `assets:check` reports.

## Where things are

| Path                                              | Contents                                                     |
| ------------------------------------------------- | ------------------------------------------------------------ |
| `tools/assets/blender/pipeline/shapes.py`         | `Part`: lofts, swept bars, bevels, mirroring, weights, paint |
| `tools/assets/blender/pipeline/materials.py`      | `PRESETS`, `preset(name)`, `swatch(name)`                    |
| `tools/assets/blender/pipeline/finish.py`         | `paint(...)`: wash, edge light and shade in vertex colors    |
| `tools/assets/blender/pipeline/humanoid.py`       | `Humanoid`: skeleton, sockets, skinning, posing, clips       |
| `tools/assets/blender/pipeline/humanoid_clips.py` | `idle`, `walk`, `melee-attack`, `melee-thrust`               |
| `tools/assets/blender/pipeline/preview.py`        | The studio: lights, floor, views, icons                      |
| `tools/assets/blender/rigs/humanoid-v1.json`      | The skeleton and sockets, also read by validation            |
| `tools/assets/blender/generators/`                | One module per asset, or per family of assets                |
| `tools/assets/src/{budgets,rig,png}.ts`           | Limits, rig checks, icon checks                              |

## Shapes and shading

A generator builds each material zone as a `Part` and finishes it with `part.mesh(name)`. Edges flatter
than `smooth_angle` (32°) are smooth and others hard; `smooth_angle=0` gives facets, as terrain uses. Bevels
are selective: `part.bevel(width, angle=..., where=...)`, and with `material=` they become a border, as on
the helmet. Nothing depends on the order of sets or on an
unseeded random number, so the same input gives the same GLB. Blender's own bevel and
solidify order their faces by memory address, so `Part` rebuilds the mesh after both.

`finish.paint` does what a painter does to a miniature, in vertex colors: a warm wash in creases, light on
sharp edges (`edges=`) and more light above than below (`above=`). Vertex colors can only darken, so
`preset` makes the material 1.3 times brighter (`HEADROOM`) and unlit vertices compensate for it; a lit edge
uses the difference. There are no textures. glTF carries the colors as `COLOR_0`; the exporter only writes them when
the material uses them, which `use_vertex_colors` arranges.

## Materials

`preset(name)` gives the values of the document's palette. Every asset with the same preset gets the same
color, metalness and roughness, which a test checks in the GLB files. These values are derived or
provisional, because the document has none: `bronze-polished` (blades), `bronze-aged` (borders, fittings),
`black-slip`, `skin-olive`, `hair-dark`, and the
metalness and roughness of all presets. `painted-ground` is white and carries swatches in its vertex colors,
so that a tile needs one material.

## Coordinates and origins

Blender has +Z up and the front at −Y; glTF and Three.js have +Y up and the front at +Z. Blender's exporter
converts once. The left side of a character is +X in both. Nothing is corrected in React.

| Kind      | `placement` | Origin                            |
| --------- | ----------- | --------------------------------- |
| Character | `ground`    | On the ground, between the feet   |
| Prop      | `ground`    | Where it stands                   |
| Tile      | `surface`   | Middle of the top                 |
| Held item | `grip`      | Middle of the grip                |
| Helmet    | `grip`      | Middle of the head, `socket_head` |

Validation measures them in the exported file. `landmarks` name a part and its middle, which reveals an
item that points the wrong way although its size is right.

### Scale

Models have their real size: the soldier is 1.80 m tall. A context may enlarge or reduce whole objects, as
the review scene does with `TOKEN_SCALE` (0.62, on tiles with a radius of 1). That is a choice of the
context, never a repair of an export.

## Rig: humanoid-v1

```text
root
└ pelvis
  ├ spine ─ chest ─┬ neck ─ head
  │                ├ clavicle_l/_r ─ upper_arm ─ lower_arm ─ hand
  │                └ cloak_upper ─ cloak_lower
  └ upper_leg_l/_r ─ lower_leg ─ foot
```

22 bones. The rest pose has the arms lowered at 30° from the body, palms inwards. A model that breaks the
hierarchy, the rest pose or a socket fails validation. Changes that move bones need a new file,
`humanoid-v2.json`, because clothing and clips depend on them.

| Socket             | Bone   | Item's up (+Z in Blender)   | Item's front (−Y in Blender)  |
| ------------------ | ------ | --------------------------- | ----------------------------- |
| `socket_hand_r`    | hand_r | Out of the fist, thumb side | Back of the hand              |
| `socket_hand_l`    | hand_l | Out of the fist, thumb side | Back of the hand              |
| `socket_head`      | head   | Up                          | Forwards                      |
| `socket_back`      | chest  | Up                          | Backwards, away from the body |
| `socket_hip_l/_r`  | pelvis | Up                          | Outwards                      |
| `socket_fx_head`   | head   | Up                          | Forwards                      |
| `socket_fx_center` | chest  | Up                          | Forwards                      |
| `socket_fx_ground` | root   | Up                          | Forwards                      |

An item is modelled in the axes of its socket and attached without position, rotation or scale:
`attachToSocket(character, 'socket_hand_r', item)` in `apps/web/src/models/equipment.ts`.

**Skinning:** at most four bones per vertex, normalized, given by a function of the position
(`Humanoid.chain` mixes neighbours around a joint). Skinned meshes are roots beside the armature, as glTF
recommends.

**Clips:** 30 frames per second, in place. `idle` (2.4 s) and `walk` (0.8 s) loop; `melee-attack` (0.7 s,
a cut for swords) and `melee-thrust` (0.8 s, for spears) start and end in the pose of `idle` and hit at 52 %.
In the thrust the shaft stays level beside the body, and the hand follows its line. They are the subset for this gate, not the full
list of the document. The body under armour and clothing is not modelled, so other armour needs its own
body parts. Composing garments at runtime stays open.

A pose places each foot by the lowest point of its sole. The foot has no toe joint, so it turns around the
tip of the sole when the heel rises and around the back of the sole when the toes do. `Humanoid` measures
those points on what the character wears, so clips have to be added after the clothing. In `walk` a standing
foot moves at a constant 0.99 m/s: a character that moves at that speed (times its scale) does not slide.
`tools/assets/tests/faces.test.ts` checks that every closed piece of every model faces outwards.
`tools/assets/tests/clips.test.ts` checks contact with the ground in every clip, sliding, the direction of the
thrust, and that the shaft misses body, shield and ground.

## Tiles

`terrain/plains` takes `seed` (facets, tints, decoration) and `path` (the edges that a path crosses).
Edges count from 0 in the east, counter-clockwise seen from above, as `HEX_DIRECTIONS` in `game-core`.

- Pointy-top, radius 1, 0.4 deep, like the board's default layout.
- The rim is 0.020 lower than the middle, on every edge of every tile, so tiles fit in any turn. Its bevel
  gives the visible joint between tiles.
- A path crosses an edge between 37 % and 63 % of its length. There the bevel ends and the path stays level,
  in one color, so that no groove cuts it. Edges with a path only match edges with a path.
- Color, light and height fade to common values towards the rim, so the landscape continues.
- The middle is flat for tokens. Mounds of up to 0.036 rise beyond 0.4, and decoration stands on them.
- One group with a rock, a smaller group and a few single plants: the rest is deliberately empty.
- The surface is 0.08 % wider than the grid and the walls stand 0.022 inside, or they show as
  dotted lines between tiles.
- Decoration stays 0.56 from the middle, where tokens stand, and inside the edge.
- The seed is cosmetic. It has nothing to do with the game's random numbers.

Each tile has the nodes `surface`, `base` and `decorations`. Forest tiles build on this one: see
[FOREST_TILES.md](FOREST_TILES.md).

## Definitions

Fields beyond those in [ASSET_PIPELINE.md](../ASSET_PIPELINE.md#creating-an-asset):

| Field                | Meaning                                                                  |
| -------------------- | ------------------------------------------------------------------------ |
| `parameters`         | Given to `build()`. Part of the generator's hash                         |
| `expected.rig`       | File in `blender/rigs` that skeleton and sockets must match              |
| `expected.landmarks` | `node` and where its middle is, in glTF axes. Tolerance 5 cm             |
| `attachment`         | Socket that holds the item                                               |
| `equipment`          | Default items by socket. Shown in previews and counted in `equipped`     |
| `preview`            | `clip` and `seconds` of the pose in previews                             |
| `icon`               | `direction` towards the camera, in Blender's axes, and `roll` in degrees |
| `review`             | `reference` and `status`: `pending` until the product owner decides      |

Metadata describes files. It holds no statistics or rules of the game.

## Previews and icons

Previews are 512 × 512, from the exported GLB, with a warm key light, soft fill, cool rim light and a floor
that takes the contact shadow. `gameplay` is orthographic, from above, like the board.

Icons are 256 × 256 PNG with transparency, orthographic, the same materials and lights, 7 % margin and no
frame or label. Long items are turned by 45°. Validation decodes the image: size, transparency, a clear
border, and that it is not empty.

## Validation and budgets

Besides [the usual checks](../ASSET_PIPELINE.md#validation): origin, landmarks, bones, rest pose, sockets,
clips that move only the skeleton, icons, and equipment that fits its socket. `<id>.validation.json` records
the results with the versions of the validator and Three.js. The tests damage real models to prove that
the checks fail when they should.

Limits per category are in `tools/assets/src/budgets.ts`: the "initial upper targets" of the document. Two
are ours: helmets and shields (1,200 triangles), and a whole tile (750), because the document only limits
its base (300) and each stone or bush.

Measured in the exported files:

| Asset                  | Reference | Triangles | Vertices | Materials | File     | Size, x × y × z in m     |
| ---------------------- | --------- | --------- | -------- | --------- | -------- | ------------------------ |
| `character-soldier`    | GR-01     | 6884      | 6961     | 6         | 533.0 kB | 1.1751 × 1.803 × 0.5314  |
| `helmet-corinthian`    | GR-01     | 1034      | 949      | 3         | 43.6 kB  | 0.2998 × 0.5827 × 0.4426 |
| `item-amphora`         | GR-08     | 600       | 588      | 2         | 27.0 kB  | 0.378 × 0.622 × 0.378    |
| `shield-round-bronze`  | GR-01     | 1040      | 940      | 3         | 43.2 kB  | 0.824 × 0.824 × 0.295    |
| `terrain-plains-001`   | GR-03     | 645       | 1935     | 1         | 76.3 kB  | 1.7334 × 0.549 × 2.0016  |
| `terrain-plains-002`   | GR-03     | 622       | 1866     | 1         | 73.7 kB  | 1.7334 × 0.5486 × 2.0016 |
| `terrain-plains-003`   | GR-03     | 642       | 1926     | 1         | 76.0 kB  | 1.7334 × 0.5418 × 2.0016 |
| `terrain-plains-004`   | GR-03     | 625       | 1875     | 1         | 74.1 kB  | 1.7334 × 0.541 × 2.0016  |
| `weapon-bronze-xiphos` | GR-07     | 684       | 954      | 3         | 41.7 kB  | 0.1795 × 0.913 × 0.064   |
| `weapon-hoplite-spear` | GR-01     | 338       | 306      | 3         | 16.3 kB  | 0.08 × 2.235 × 0.043     |

- **The soldier with helmet, xiphos and shield has 9,642 triangles** in 23 draw calls: above the target
  of 7,000, below the limit of 10,000.
- The xiphos (target 600) is above target and below its limit. The amphora (target 300) uses its whole limit
  of 600: the round handles and shoulder need it.
- Surface and base of a tile are 230 to 250 triangles. The rest is decoration.

## Review scene

```bash
pnpm dev   # then open /art-review, or "Art review" on the start page
```

A development-only fixture with the exported files in the real renderer: 19 plains tiles with a path, the
soldier, an amphora and a moving selection indicator, under the board's orthographic camera. The panel
changes clip, moment, weapon (with a button that plays its attack), shield, helmet and framing, and shows what the renderer measured. It has no
rules, and is not the integrated golden scene (GR-09). Files: `apps/web/src/diagnostics/art-review/`.

`DioramaLights` and `ReflectionEnvironment` in `apps/web/src/scenes/lighting/` are a candidate for the
document's Mediterranean day. Metal needs the reflections; they are generated, not downloaded. There is no
flat ambient light: the environment fills the shadows. `TrueColors` selects Khronos' neutral tone mapping
while such a scene is open, because the default, ACES, bleaches grass and turns red cloth pink. The Board
Sandbox keeps the default.

![Review scene](../images/art-review-board.png)

## Known limitations

- Between two keys of an attack the back foot sinks up to 4 mm (at real size) into the ground.
- `melee-attack` with the spear, or `melee-thrust` with the sword, plays but is not made for it.
- The shield hides much of the body from some angles.
- The amphora shows corners in its outline close up.
- Equipment budgets are tight: 358 triangles remain below the limit of the equipped soldier.

## Differences from the Art Direction Document

| Document                              | Here                                     | Reason                                             |
| ------------------------------------- | ---------------------------------------- | -------------------------------------------------- |
| Example identifiers in snake_case     | kebab-case, `weapon-bronze-xiphos`       | The registry already demands it. **Open decision** |
| One folder per asset, `metadata.json` | The existing folders and `manifest.json` | The document asks to reconcile with the repository |
| WebP previews where supported         | PNG                                      | The existing tools only handle PNG                 |
| Socket axes, rest pose                | As above                                 | The document leaves them open. Provisional         |
| Human materials 3 to 6                | Soldier 6, and each item brings its own  | Items are separate files. Sharing is not built yet |

An identifier is written in the definition, its file name, the `equipment` that names it and
`review-layout.ts`. Renaming means changing those, moving the files and running `pnpm assets:generate`.
