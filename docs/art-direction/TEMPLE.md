# Temple

GR-05, the first building: a small Doric temple, variants for Zeus and Ares, an unfinished one, and the
architectural parts they are made of. [ART_FOUNDATION.md](ART_FOUNDATION.md) explains what all models
share, and the [Art Direction Document](ART_DIRECTION_DOCUMENT.md) decides how things look.

**Status:** the product owner approved the base temple, `building-temple-base`, on 2026-12-28. It is the
**quality benchmark for future buildings**: proportions, columns, terracotta roof, separation of materials and
the look of a handmade miniature. Its model does not change without another decision. The variants for Zeus and Ares,
the unfinished temple and the kit were approved on 2026-12-29. Nothing here is a rule of the game: no costs,
stages, blessings or wrath.

```bash
pnpm assets:generate --category buildings       # .blend, GLB, preview, report
pnpm assets:preview building-temple-zeus --views all
pnpm --filter @mortal-odyssey/e2e test:e2e:assets temple-review  # pictures in the real renderer
pnpm dev                                        # then open /temple-review
```

| Path                                                  | Contents                                            |
| ----------------------------------------------------- | --------------------------------------------------- |
| `tools/assets/blender/pipeline/architecture.py`       | Reusable parts, in any size                         |
| `tools/assets/blender/generators/buildings/temple.py` | The structure, and the unfinished demonstration     |
| `.../generators/buildings/temple_ornaments.py`        | `plain`, `zeus`, `ares`: ornaments and nothing else |
| `.../generators/buildings/doric_kit.py`               | Single components at walking size                   |
| `apps/web/src/diagnostics/temple-review/`             | `/temple-review`, in development only               |

## One structure, exchangeable ornaments

```text
temple
├ structure    foundation, columns, room, entablature, roof    the same in every variant
└ ornaments    ornament-gable, ornament-roof, ornament-entrance, ...    of one deity
```

A variant is a parameter of one generator (`"ornament": "zeus"`), as a path is for the plains tiles, and a
GLB of its own. The game has one temple at a time, so sharing the structure at runtime would save nothing;
replacing a temple means loading another file at the same place. The structure is generated and shaded before
its ornaments exist, so its vertices, colors and materials are equal in all variants, which
`tools/assets/tests/temple.test.ts` checks. Hiding the node `ornaments` leaves the bare building.

`Places` in `temple_ornaments.py` names where ornaments go: gables, ridge, slopes, corners, plinths, spaces
between columns, frieze. **Another deity** is one function that takes these places and returns parts, an
entry in `STYLES`, and a definition. The structure does not change.

|                   | Plain                 | Zeus                                                 | Ares                                                                |
| ----------------- | --------------------- | ---------------------------------------------------- | ------------------------------------------------------------------- |
| Gables            | Stone disc            | Gold thunderbolt on blue                             | Shield and crossed spears on red                                    |
| Slopes            | -                     | Blue cloth over the ridge, a gold bolt on each slope | Red cloth over the ridge, a shield and crossed spears on each slope |
| Ridge and corners | Marble leaves         | Gold eagle in front, bolts behind and at the corners | Trophies on the ridge, spears at the corners                        |
| Banners           | -                     | Blue with a bolt, front and rear                     | Red with a spear, front and rear                                    |
| Entrance          | Unlit bronze braziers | The same                                             | Shields and spears                                                  |
| Frieze            | Stone                 | Blue fields                                          | Red fields                                                          |

From the board camera a temple is mostly roof, so the cloths on it carry the identity: they show from above and
from every facing. They are linen, painted, without glow or effects.

The shields and spears of Ares use the profile of the approved shield and the blade of the approved spear,
with fewer sides. They are decoration, not equipment.

| Accent             | On the cloth in the exported model | Closest color of the document |
| ------------------ | ---------------------------------- | ----------------------------- |
| Zeus, blue         | `#3F7A94`                          | Aegean `#427F98`              |
| Ares, red          | `#95443A`                          | Soldier `#98483D`             |
| Both, ivory border | `#D7C9AA`                          | Limestone `#D7C9AC`           |

These are the colors before light. In the renderer the sun makes surfaces that face it, such as the roof, brighter.

The accent colors are painted on limestone with vertex colors (`dyed`), so they need no material. Changing
only a color means generating a variant.

## Construction

`"stage": "unfinished"` shows the same foundation with columns made of drums, growing walls, scaffolding and a
hoist, from the same functions as the finished temple. It proves that the parts can do it. How many stages the
game has, and what they cost, stays open.

## Size and place

| Property  | Value                                                                                |
| --------- | ------------------------------------------------------------------------------------ |
| Origin    | Middle of the footprint, on the ground. The entrance looks to the front (+Z in glTF) |
| Footprint | 1.72 × 2.32 m, stairs included. The same for every variant                           |
| Height    | 2.05 m to the ridge, 2.26 to 2.50 m with ornaments: 1.26 to 1.39 times a person      |
| On a map  | Scale 0.62, as the soldier: 1.07 × 1.44, up to 1.55 high, on a tile of radius 1      |

These are the sizes of a miniature next to a person of 1.80 m, not of a building. The document asks for 1.2
to 2 times a person. **Provisional**, because the game has not decided them:

- A temple covers **one tile**.
- Its front looks at an **edge** of the tile, 30° from the axes, plus any number of sixths of a turn. Looking at a
  corner it does not fit. `temple-layout.test.ts` checks that every variant fits.
- The tile under it is drawn **without its node `decorations`**, or plants grow through the steps.

## Reusable parts

`architecture.py`: `block`, `course`, `wall`, `wall_face`, `stairs`, `pedestal`, `door_frame`, `shaft`, `capital`,
`doric_column`, `broken_shaft`, `moulding`, `triglyph`, `gable_band`, `tiled_slope`, `ridge_tiles`, `plate`, `palmette`
and `rod`. They take sizes in metres and add to a `Part`. `block` leaves out faces that touch something else
(`open`) and makes only the groove towards the next stone (`joint`).

`architecture-doric-kit` has a column, a broken one, a wall, stairs and a pedestal at the size of a place where people
walk: a column is 3 m tall. Each node stands on the ground at an origin of its own. It is a sample for later combat
places, not a catalog.

`finish.paint` has a new argument, `only`: which objects to paint, while the others still cast shade.

## Measured

| Asset                        | Triangles | Vertices | Materials | Draw calls | File     | Size, x × y × z in m |
| ---------------------------- | --------- | -------- | --------- | ---------- | -------- | -------------------- |
| `building-temple-base`       | 6603      | 12841    | 5         | 14         | 514.1 kB | 1.72 × 2.2645 × 2.32 |
| `building-temple-zeus`       | 7653      | 14929    | 6         | 17         | 598.1 kB | 1.72 × 2.4448 × 2.32 |
| `building-temple-ares`       | 7957      | 16039    | 5         | 20         | 641.5 kB | 1.72 × 2.5035 × 2.32 |
| `building-temple-unfinished` | 4984      | 9854     | 3         | 6          | 390.3 kB | 1.72 × 1.415 × 2.32  |
| `architecture-doric-kit`     | 824       | 1656     | 2         | 5          | 69.3 kB  | 6.9876 × 3 × 1.2     |

- The document gives a temple 2,000 to 5,000 triangles and at most 8,000. All stay below the limit and
  above the target; the structure alone has 5,823.
- Zeus has **6 materials**, the document's target for buildings is 2 to 5: gold comes on top of the five of the
  structure. Its definition says so in `budgets`.
- `isWithinTarget` in the validation reports compares with an ordinary building (2,500), the row of the
  category in `budgets.ts`.

The whole scene of `/temple-review`: 19 tiles, the soldier with equipment, shadows included.

| Shown      | Draw calls | Triangles |
| ---------- | ---------- | --------- |
| Base       | 92         | 54,894    |
| Zeus       | 98         | 56,994    |
| Ares       | 104        | 57,602    |
| Unfinished | 76         | 51,656    |
| Comparison | 166        | 84,534    |

`temple-review.spec.ts` measures them again and writes `metrics.json` next to its pictures. The page also shows
frames per second and the graphics device; the frame rate on a TV and on the target PC is untested.

![Temples on the board](../images/temple-review-board.png)

## Known limitations

- The room behind the columns is closed and has no inside.
- The ceiling and the backs of some stones are missing where no camera of the game sees them.
- Ornaments cast no baked shade on the structure, only real shadows.
- Columns, tiles and stones are merged into one mesh per node, which saves draw calls and costs file size.
- Changes in `temple_ornaments.py` and `architecture.py` do not mark assets as outdated, as with everything in
  `pipeline/`. `pnpm test:blender` notices.
