# Forest tiles

GR-04 of the [Art Direction Document](ART_DIRECTION_DOCUMENT.md): open Mediterranean woodland on the hexagon
of the approved plains, and the two trees that it is made of. Tiles, materials and the pipeline work as
described in [ART_FOUNDATION.md](ART_FOUNDATION.md); this page only covers what is different.

**Status:** the product owner approved the art of the four tiles and both trees on 2026-12-28. The approval does not
cover the [triangle limit](#budget), which stays provisional.

![Forest review](../images/forest-review-board.png)

## Commands

```bash
pnpm assets:generate terrain-forest-001 terrain-forest-002 terrain-forest-003 terrain-forest-004 \
  prop-olive-tree-001 prop-cypress-tree-001
pnpm --filter @mortal-odyssey/e2e test:e2e:assets forest-review   # pictures of the review scene
pnpm dev   # then open /forest-review, or "Forest review" on the start page
```

The browser tests need the packages to be built: `pnpm build` or `pnpm check` does it.

## Assets

| Asset                   | Contents                                           | Triangles | Vertices | Materials | File     | Size, x × y × z          |
| ----------------------- | -------------------------------------------------- | --------- | -------- | --------- | -------- | ------------------------ |
| `terrain-forest-001`    | Straight path, east to west. 3 olives, 3 cypresses | 2515      | 7545     | 1         | 290.3 kB | 1.7334 × 1.3887 × 2.0016 |
| `terrain-forest-002`    | No path. Olive grove and a pair of cypresses       | 2490      | 7470     | 1         | 287.5 kB | 1.7334 × 1.4101 × 2.0016 |
| `terrain-forest-003`    | Bent path, east to north-west                      | 2517      | 7551     | 1         | 289.7 kB | 1.7334 × 1.4196 × 2.0016 |
| `terrain-forest-004`    | No path. Stand of cypresses                        | 1901      | 5703     | 1         | 220.3 kB | 1.7334 × 1.4417 × 2.0016 |
| `prop-olive-tree-001`   | One olive                                          | 458       | 1374     | 1         | 53.4 kB  | 0.4611 × 0.679 × 0.5458  |
| `prop-cypress-tree-001` | One cypress                                        | 127       | 381      | 1         | 15.6 kB  | 0.2011 × 1 × 0.1931      |

The numbers follow those of the plains: 001 straight, 002 open, 003 bent, 004 open.

## Generators

| File in `tools/assets/blender`    | Contents                                                                |
| --------------------------------- | ----------------------------------------------------------------------- |
| `pipeline/vegetation.py`          | `olive_tree(...)` and `cypress_tree(...)`, which add a tree to a `Part` |
| `generators/vegetation/*_tree.py` | One tree as an asset of its own                                         |
| `generators/terrain/forest.py`    | The tile. Ground, rim, sides and paths are those of `plains.py`         |

`forest.py` imports `plains.py` and changes nothing in it. A change to `plains.py` or `vegetation.py` therefore
changes forest tiles too, but does not mark them as outdated: generate them again.

Parameters of a tile, besides `seed` and `path`:

```json
"groves": [[90, ["olive", "cypress", "cypress"]], [330, ["olive"]]]
```

Each grove has a direction in degrees, counter-clockwise from the east, and the kinds of its trees. The composition
is written down on purpose; the seed only finds the places closest to it and shapes each tree. A grove without room
fails instead of being left out. The seed is cosmetic and has nothing to do with the game's random numbers.

Trees take `height`, `turn`, and `spread`, `bend`, `silver` (olive) or `girth`, `sway` (cypress). They have the size of the
exploration board, where a tile has a radius of 1, so a standalone tree matches those on the tiles at scale 1. This
differs from characters and items, which have their real size.

## Rules of a tile

- Edges, rim, path crossings, height and the colors at the rim are those of the plains.
- Trees stand in groups near the corners. The rest stays open, and the middle is free for a token: nothing below 0.2
  comes closer than 0.45, and no crown comes closer than 0.3.
- Trunks and plants stand beside the path, never on it. Crowns, and the tip of a leaf, may hang over its edge: the most
  that anything low does on the committed tiles is 0.012.
- Everything stays above its own tile, so that crowns of neighbours never cross and a tree tells nothing about an
  unknown tile.
- Olives are about 0.6 and cypresses 0.75 to 0.9 times as tall as a token, within the 0.5 to 1.2 of the document.
- Leaves are derivations of `olive-grass`, bark of `dark-wood`. They are vertex colors of `painted-ground`, so no preset
  was added.

`tools/assets/tests/forest.test.ts` measures edges, clearances, the limits of the tile and the height of the tallest tree in
the exported files, and `art-foundation.test.ts` the edges of all tiles. That trunks and plants stand beside the path is
enforced by the generator, which refuses other places, and not by a test.

## Budget

The category limit of 750 triangles covers a tile with a few stones and bushes. A forest has up to six trees, for
which the document allows 150 to 500 each, so these definitions set `maxTriangles` to 2600. **This limit is
provisional**: the document has none for a whole forest tile. Surface and base stay below 300, and each tree below
its target. Trees have a category of their own, `vegetation`.

A tile has four meshes (`surface`, `base`, `decorations`, `trees`) with one material. As with the plains, each variant
is drawn with instances: one call per mesh and variant, and one more for its shadow, however many tiles there are.
Trees are part of the tile, not placed at runtime. Placing them would save geometry memory, but the renderer has no
way yet to read placements from an asset.

## Review scene

`/forest-review` is development only: 37 tiles, 16 of them forest, with a path through straight and bent tiles of both
kinds. The panel frames the board, the soldier, a transition or a comparison, turns the camera, and shows movement overlays
and the three states of exploration. Overlays, tints and unknown tiles are those of the board renderer; paths and
reachable tiles come from `game-core`, with diagnostic costs. It is not GR-09. Files:
`apps/web/src/diagnostics/forest-review/`.

### Measured

| Where                                  | Frames per second | Draw calls | Triangles |
| -------------------------------------- | ----------------- | ---------- | --------- |
| Apple M5, whole board with the soldier | 60                | 104        | 109,038   |

Without console errors. Shadows are included. TV and target PC are untested.

## Known limitations

- A tree in front of a token can hide its feet and a part of the selection ring. Turning the camera helps.
- `ReachableOverlay` lies 0.01 above the surface, below the mounds of the ground (up to 0.036), so its border looks
  ragged. The plains have the same problem.
- `HexBoard` draws its own prisms and cannot use tiles of the pipeline yet. The review scene places them itself.
- Discovered tiles become very dark with the diagnostic tint `#6f6f78`, and cypresses almost black.
- With two open variants, repetition shows in large forests. Turns hide some of it.

## Future integration improvements

Noted by the product owner with the approval. None of them is part of GR-04 or implemented:

- **Fog of war:** an atmospheric presentation instead of the diagnostic tints and dark prisms.
- **Light and dense woodland:** an optional visual difference between them. It would not decide any rule.
- **Visibility of characters:** when vegetation stands between a character and the gameplay camera.
- **Contrast between terrains:** to be looked at again when there are more biomes.
