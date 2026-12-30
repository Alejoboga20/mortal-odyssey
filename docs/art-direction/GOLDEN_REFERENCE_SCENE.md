# GR-09: the Golden Reference Scene

All approved references together in the real renderer: an exploration board and a place at combat scale. The
[Art Direction Document](ART_DIRECTION_DOCUMENT.md) decides how things look, and [ART_FOUNDATION.md](ART_FOUNDATION.md)
holds what all models share.

**Status:** the product owner approved GR-09 on 2026-12-30: both scenes show the intended Premium Low Poly + Tabletop
Miniatures look, and no major artistic refinement is needed for this milestone. The background stays provisional. Mass
production of assets has not started, and its scope comes from the MVP and First Campaign Design documents.

Nothing here is a game rule: the map, the positions and what can be seen are fixtures.

![The exploration board, with its fog](../images/golden-scene-exploration.png)

## Reproduce

```bash
pnpm dev   # then /golden-scene, in development only

# Pictures, to tools/assets/output/golden-scene/ (not committed)
pnpm --filter @mortal-odyssey/e2e exec playwright test --config playwright.assets.config.ts "golden-scene\.spec"
# Numbers, to performance.json in the same folder. Run nothing else beside it
GOLDEN_PERFORMANCE=1 pnpm --filter @mortal-odyssey/e2e exec playwright test \
  --config playwright.assets.config.ts --workers=1 "golden-scene\.spec" --grep measures
```

The panel on the left chooses the mode, camera, atmosphere, fog, place of the soldier, temple, party, selected
character, occlusion, overlays, animation and equipment, and shows what the renderer measured.

## Approved assets

| Reference | In the scene                                                         |
| --------- | -------------------------------------------------------------------- |
| GR-01     | Soldier, with Corinthian helmet, round shield and spear              |
| GR-02     | Philosopher with his tome. The young one only with the party of four |
| GR-03     | Plains tiles with their paths                                        |
| GR-04     | Forest tiles, and single olives and cypresses                        |
| GR-05     | Temple: base, Zeus, Ares and unfinished. Doric kit as ruins          |
| GR-06     | Minotaur and his axe                                                 |
| GR-07     | Bronze sword, for the soldier and the philosopher                    |
| GR-08     | Amphoras                                                             |

Every GLB is used as it is. The scene only sets shadows, shares equal materials between files, and adds the effects of
the board to copies of them. A test refuses assets that are not approved.

## Architecture

| File                                             | Responsibility                                                  |
| ------------------------------------------------ | --------------------------------------------------------------- |
| `diagnostics/golden-scene/`                      | The page: layouts, figures, camera views, panel                 |
| `diagnostics/golden-scene/drawn.ts`              | From placements to what is drawn. Leaves out what is unknown    |
| `board-rendering/adapters/explored-board.ts`     | Board model from the filtered view of `game-core`               |
| `board-rendering/atmosphere/`                    | Exploration as a map of the ground, clouds, shadow of the board |
| `board-rendering/occlusion/`                     | Which characters must stay in view                              |
| `board-rendering/overlays/`                      | `TokenIndicator`, `ContactShading`                              |
| `board-rendering/terrain/ModelTiles.tsx`         | Tiles made of GLB files, one draw call per mesh                 |
| `board-rendering/context-scale.ts`               | Sizes on the map and in combat                                  |
| `scenes/lighting/atmospheres.ts`, `Backdrop.tsx` | Light, fog colors and background                                |
| `models/share-materials.ts`                      | One material for equal ones of different files                  |

Paths are below `apps/web/src/`, and `board-rendering` is in `features/`.

## Lighting and background

`ATMOSPHERES` changes light, fog and background together, never a model.

- `mediterranean-day` is the default, with the values in which all models were approved: a warm sun from the front
  right, and generated surroundings that light the shadows and give metal something to mirror. No character has a light
  of its own.
- `divine-storm` is a visual fixture. When a god is displeased is a decision of the game.
- The offset of shadows now follows the size of their texels. Before, large boards shadowed themselves in a fine
  hatching. This also changes the review pages, slightly.
- Soft discs below characters keep them on the ground. There is no post-processing.
- The background is a quiet gradient without a horizon, with a soft shadow below the board. **It is provisional**: the
  Art Direction Document does not decide it.

## Two scales

![The place at combat scale](../images/golden-scene-combat.png)

| Relative to the file | People, creatures | Temple | Doric kit | Trees | Props |
| -------------------- | ----------------- | ------ | --------- | ----- | ----- |
| Exploration          | 0.62              | 0.62   | 0.32      | 1     | 0.7   |
| Combat               | 0.62              | -      | 0.62      | 3.4   | 0.62  |

People keep their size on a tile, and their surroundings change. On the map a temple is a landmark on one tile. In
combat a column towers over everyone. Trees were made at the size of the map, so at 3.4 their facets are
large: enough for this gate, but see the recommendations.

## Camera

The orthographic board camera, turned by -20° as in the other reviews. Six views: exploration overview, active
character, character inspection, architecture, combat overview and creature comparison. Four use the 45° of the board.
Inspection (30°) and comparison (32°) are lower than the 40° to 55° for play, and are only for looking at models.

## Fog of war

| Status       | Presentation                                              |
| ------------ | --------------------------------------------------------- |
| `unknown`    | Equal blank slabs below a sheet of slowly drifting clouds |
| `discovered` | Paler and darker, still readable                          |
| `visible`    | Normal, with a little mist at the border to the unknown   |

- **Nothing hidden is drawn.** Unknown tiles arrive as coordinates only, from `toExploredHexBoardView`. Terrain, props,
  buildings and figures on them are left out before anything reaches the renderer, so no shadow, reflection, label or
  pointer can betray them. Clouds only decorate that.
- A figure other than the party is shown only on tiles that are visible now.
- A small texture holds the exploration, and the materials of the board read it. A change is a soft transition without
  new materials. The clouds are one mesh and one draw call.
- Low graphics quality keeps the slabs without the clouds, which conceals as much. People who prefer less motion get
  clouds that stand still.
- Tested: exchanging a hidden temple and disarming the hidden Minotaur gives the same picture, pixel for pixel.

The Board Sandbox keeps its flat diagnostic fog.

## Occlusion

![A character behind the temple and its trees, before and after](../images/golden-scene-occlusion.png)

Scenery fades where it is between the camera and a character: 90 % for the selected one, 60 % for others.

- The shader of trees and buildings knows an upright capsule around each shown character, at most eight. Only the
  part in front of it fades. The rest of the same tree, and every other instance, stays solid.
- Faded parts cover a share of the samples of a pixel (alpha to coverage). There is no sorting, no second material and no
  draw call.
- It reads positions and changes uniforms. Boards, figures and materials stay as they are.
- Only characters that are drawn get a capsule, so it cannot point at a hidden one.

**Limits.** It needs antialiasing: without it nothing fades. With four samples there are few steps, so soft borders
look slightly grainy. Shadows of faded parts stay. Characters do not fade for each other.

## Equipment and animation

Sockets and clips are those of the models. The soldier carries sword or spear, with or without shield and helmet. The
philosopher carries tome or sword, and the Minotaur his axe. The panel plays idle, walk, attack, gesture and hit. A
model without a clip for an action stands in `idle`. The clip of an attack follows what is in the right hand.

## Terrain

- The road continues over every border without a gap, also between plains and forest. A test checks all of them.
- Some plains tiles are drawn without plants and stones. This breaks the repetition and leaves calm places.
- Tiles have one height here. The approved tiles have no slopes, so heights were not judged.
- Repetition is still visible from far: there are few variants, and the pale patches repeat.

## Performance

### On a graphics card

Measured by the main session on 2026-12-30 on an Apple M5, in Chromium with Metal, at 1920 × 1080 with the development build. The
screen limits it to 60 pictures per second, so the real reserve is unknown. There were no console errors.

| Workload                                                 | Median  | 95th percentile | Draw calls | Triangles |
| -------------------------------------------------------- | ------- | --------------- | ---------- | --------- |
| Exploration without fog                                  | 16.7 ms | at most 16.8 ms | 195        | 205,459   |
| Four heroes and the Minotaur walking, with fog and storm | 16.7 ms | at most 16.8 ms | 273        | 233,353   |
| Combat, the same party attacking                         | 16.7 ms | at most 16.8 ms | 211        | 139,663   |

**The target PC and a TV are untested.**

### Without a graphics card

**Software rendering, not the target PC.** Measured on 2026-12-30 on an AMD Ryzen 7 PRO 6850H (16 threads) in headless
Chromium with SwiftShader, which draws on the CPU, at 1920 × 1080 with the default graphics settings and the development build. The frame
times only compare the workloads with each other: each is the middle of a few pictures in one second, so differences
below about 100 ms mean nothing. The counts do not depend on the hardware.

| Workload                               | Frame time | Draw calls | Triangles | Materials | Textures | Shadow casters | Skinned meshes |
| -------------------------------------- | ---------- | ---------- | --------- | --------- | -------- | -------------- | -------------- |
| Exploration, no fog                    | 411 ms     | 195        | 205,459   | 30        | 38       | 93             | 31             |
| Exploration, with fog                  | 296 ms     | 171        | 151,051   | 28        | 33       | 81             | 26             |
| Occlusion on, no fog                   | 375 ms     | 195        | 205,459   | 30        | 38       | 93             | 31             |
| Five animated figures, no fog          | 383 ms     | 271        | 238,929   | 34        | 63       | 129            | 56             |
| Combat, five figures, occlusion on     | 303 ms     | 211        | 139,663   | 31        | 63       | 99             | 56             |
| Fog, occlusion, overlays, five figures | 366 ms     | 274        | 233,413   | 37        | 63       | 129            | 56             |

- Draw calls and triangles include shadows. The models loaded in about 0.2 s from the same machine.
- Fog reduced the work here, because unknown tiles are not drawn. Occlusion adds no draw call.
- **Characters cost most draw calls.** A figure and its equipment consist of many skinned meshes, each drawn twice
  because of shadows. The two extra characters add 76 draw calls, and 25 textures for their bones.
- Terrain and props are instanced, so their draw calls depend on the kinds of models, not on the number of tiles.

## Acceptance criteria

Each criterion of the milestone, and what shows it. `golden-scene.test.ts` and `golden-scene.spec.ts` are the unit and
browser tests of the scene.

| Criterion                                | Evidence                                                                                |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| All eight references are integrated      | A unit test finds GR-01 to GR-08 in the scene, all of them approved                     |
| Cohesive identity of the exploration     | Approval of the product owner                                                           |
| Combat scale is available                | The mode `combat`, with the same files at the scales of `CONTEXT_SCALES`                |
| Consistent shared lighting               | One atmosphere for everything. No light belongs to a character                          |
| Fog of war is demonstrated               | Three stages, with all three states of exploration                                      |
| Hidden information stays concealed       | Unit tests of what is drawn, and equal pictures when something hidden changes           |
| Occlusion is demonstrated                | Pictures with and without it, in the wood and behind the temple                         |
| Animations and equipment work            | A unit test finds every clip in its model. Pictures of each exchange and clip           |
| Temple variants are available            | Four different pictures, and Zeus under the storm                                       |
| Terrain is continuous                    | A unit test checks the road over every border                                           |
| Runtime evidence, performance documented | [Performance](#performance)                                                             |
| Existing systems are unaffected          | The suites of the Board Sandbox and of all review pages. Every GLB regenerates the same |
| No unauthorized rules                    | `game-core` and `game-content` are unchanged                                            |

## Known limitations

- The target PC, a TV and physical controllers are untested. The committed pictures come from software rendering.
- The clouds look cut along the hexagons in places, most clearly at the lower right of "at the wood".
- A thin dotted line shows where the road crosses some tile borders. It is at the edges of the approved tiles, so this
  scene does not hide it.
- Overlays of reachable tiles are pale on this ground.
- The capitals of the Doric kit look heavy as single columns.
- Water, mountains, slopes and settlements do not exist yet, so the look of a full board is not proven.

## Future improvements

Recorded by the product owner with the approval. They are not part of this milestone:

- More intentional composition of combat environments.
- More diversity of terrain and biomes.
- Greater variation of color in the environment.
- A refined presentation of the background.
- Selection indicators that belong to the upcoming UI/UX Design System.

## Character customization

The product owner decided on 2026-12-30 to defer cosmetic customization beyond the MVP. Each profession uses its iconic
default appearance. The modular characters and their dynamic equipment stay as they are, and no further cosmetic variants
are made. The young philosopher exists already and remains.

## Recommended standards for production assets

Proposals for the product owner, not decisions:

1. Keep one material per surface with equal values in all files, so that they can be shared.
2. Keep trees, ground, decorations and buildings as separate named nodes. The scene removes and fades by them.
3. Make trees twice: for the map, and with more detail for combat.
4. Make at least six plains and six forest variants before large boards, some of them bare.
5. Judge every asset here as well, in both modes, with the overview camera first.
6. Keep people at 0.62 on a tile, and set other sizes in `CONTEXT_SCALES`, never in a file.
7. Join the meshes of a character that share a material, if the rig allows it. This saves the most draw calls.
8. Measure the six workloads on the target PC before deciding any budget.
