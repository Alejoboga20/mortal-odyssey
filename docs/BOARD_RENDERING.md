# Board rendering

Draws a hexagonal board in 3D, with a camera, tile selection and overlays. It shows what it is given and
contains no rules: whether a tile can be reached, entered or seen is decided elsewhere. There is no gameplay.

**Rule:** the renderer never calculates paths, reachability, movement or vision.

![Board Sandbox](images/board-integration-start.png)

Everything visible is a technical placeholder, not the game's look: see the
[Art Direction Document](art-direction/ART_DIRECTION_DOCUMENT.md).

## Board Sandbox

The renderer is demonstrated by the [Interactive Board Sandbox](INTERACTIVE_BOARD_SANDBOX.md), a development-only
page at `/board-sandbox`. Its boards, paths, reachable tiles and exploration come from `game-core`. The left panel chooses
the board and the overlays. The right one describes the selected tile, the camera and the renderer.

| Fixture                 | Contents                                                      |
| ----------------------- | ------------------------------------------------------------- |
| Integration, two banks  | 86 tiles, every terrain, a river to cross, 3D models. Default |
| Radius 4, mixed terrain | 61 tiles, every terrain                                       |
| Large, irregular        | 213 tiles, holes and an island                                |
| Elevation steps         | 41 tiles at heights from -1 to 4                              |
| Stress test, radius 18  | 1027 tiles in a repeating pattern                             |

They are drawings in `diagnostics/board/fixtures.ts`.

## Architecture

```mermaid
flowchart TD
  view["Board view, exploration<br/>plain data"] --> adapter["createBoardModel"]
  adapter --> board["HexBoard"]
  board --> terrain["Terrain<br/>and decorations"]
  board --> overlays["Overlays"]
  rig["BoardCameraRig"] --> camera["BoardCamera"]
  mouse["BoardPointerControls"] --> rig
  controls["Input actions<br/>(sandbox)"] --> rig
```

| In `features/board-rendering` | Responsibility                                                     |
| ----------------------------- | ------------------------------------------------------------------ |
| `types.ts`                    | The contract                                                       |
| `adapters/`                   | Coordinates to world positions; `createBoardModel`                 |
| `theme.ts`                    | Every color and material setting                                   |
| `terrain/`                    | Tiles, decorations, shared geometry and materials                  |
| `camera/`                     | The camera's state, its application to the scene, mouse navigation |
| `interaction/`                | Cursor steps between neighbours                                    |
| `overlays/`                   | Highlights, path, labels                                           |
| `components/`                 | `HexBoard`, `BoardLights`                                          |

`index.ts` exports what works without a scene, `scene.ts` the components. Import `scene.ts` only from lazily
loaded scenes, because it brings Three.js along.

```tsx
const rig = new BoardCameraRig(); // outside the component, or in a ref

const model = useMemo(() => createBoardModel(board, { exploration }), [board, exploration]);
<SceneCanvas>
  <BoardCamera rig={rig} bounds={model.bounds} />
  <BoardPointerControls rig={rig} />
  <BoardLights bounds={model.bounds} />
  <HexBoard model={model} onHover={setHovered} onSelect={setSelected}>
    <ReachableOverlay coordinates={reachable} />
    <PathOverlay path={path} />
    <SelectionOverlay coordinate={selected} />
  </HexBoard>
</SceneCanvas>;
```

## Board integration contract

`HexCoordinate`, `HexTileView`, `HexBoardView`, `TerrainId` and `ExplorationStatus` are types of
[`game-core`](HEX_BOARD_ENGINE.md#rendering-integration-contract), and so are `hexKey`, `HEX_DIRECTIONS` and `hexToWorld`.
The renderer adds two views:

- `TileExplorationView`: `{ coordinate, status }`. Exploration is a separate list, so that it can change
  without the board.
- `ReachableTileView`: `{ coordinate, cost? }`, for whoever supplies reachable tiles.

What the renderer assumes:

- Any finite set of integer coordinates, also negative and not connected. If a coordinate is repeated, the first
  tile counts.
- Without exploration, every tile is visible. With it, tiles that it does not mention are unknown. Tiles absent
  from the board are not drawn.
- `bounds` is the extent of the whole board. Supply it when the view hides the height of unknown tiles, or the camera
  is framed again when a higher tile is discovered.
- Terrain without a style in the theme gets a noticeable fallback color.
- Data is immutable: a change is a new object. Keep the identity of what did not change, because it decides what
  is rebuilt.

### With game-core

`toHexBoardView(board)` can be passed to `createBoardModel` as it is. `toExploredHexBoardView` leaves out unknown tiles, so
they would not be drawn at all. `createExploredBoardModel` draws them as fog
without their data. Paths of `findPath` go to `PathOverlay`, and coordinates of `findReachableTiles` to
`ReachableOverlay`.

## Coordinates

Pointy-top hexagons with axial coordinates. `q` grows to the east and `r` to the south-east. Y is up, X points
east, Z south. With the distance from the centre to a corner as `size`:

```ts
x = size * Math.sqrt(3) * (q + r / 2);
z = size * 1.5 * r;
```

`BoardLayout` holds the tile radius, inset, thickness and the height of one unit of elevation. A surface is at
`elevation * elevationStep`, plus an offset per terrain that lowers water a little. All tiles reach down to the
same depth, so slopes have no gaps.

## Camera

Orthographic. `BoardCameraRig` holds a target on the board, a rotation (azimuth), a tilt (elevation) and a zoom.
Zoom 1 frames the whole board at any rotation and in any window; zoom 2 shows half of it. Resizing therefore
keeps the framing.

| Method                             | Effect                                   |
| ---------------------------------- | ---------------------------------------- |
| `pan(pixels)`, `orbit(turn, tilt)` | At once, for dragging and sticks         |
| `zoomBy(factor)`, `rotateStep(±1)` | With a short transition                  |
| `focus(point)`                     | Centres a point. Rotation and zoom stay  |
| `keepInView(point)`                | Moves only if the point is near the edge |
| `reset()`                          | Back to the framed board                 |

`new BoardCameraRig(config)` accepts any part of `BoardCameraConfig`: initial angles and zoom, zoom, tilt and
rotation limits, the rotation step (60°), the margin around the board for panning, and how fast transitions end.
The default tilt of 45° is a diagnostic choice; the final angle is an art direction decision. Transitions do not
depend on the frame rate and have no inertia.

## Controls

The camera's mouse navigation belongs to the renderer:

| Mouse                    | Effect                             |
| ------------------------ | ---------------------------------- |
| Click                    | Select; beside the board, deselect |
| Drag                     | Pan                                |
| Wheel, pinch             | Zoom                               |
| Right drag, Shift + drag | Rotate and tilt                    |

Keys and controllers are bound by the sandbox only, in `diagnostics/board/board-controls.ts`, to existing semantic
actions. They are not gameplay bindings, and `input/bindings.ts` did not change.

| Effect               | Action                     | Keyboard         | Controller (Xbox / PlayStation) |
| -------------------- | -------------------------- | ---------------- | ------------------------------- |
| Move the cursor      | `NAVIGATE_*`, `NAVIGATION` | Arrow keys, WASD | Directional pad, left stick     |
| Pan                  | `SECONDARY` (analog)       | See below        | Right stick                     |
| Select, deselect     | `CONFIRM`, `CANCEL`        | Enter, Escape    | A / Cross, B / Circle           |
| Confirm the movement | `CONFIRM` when selected    | Enter            | A / Cross                       |
| Zoom in              | `PRIMARY_ACTION`           | Space            | Right trigger, X / Square       |
| Zoom out             | `SECONDARY_ACTION`         | F                | Left trigger, Y / Triangle      |
| Rotate by 60°        | `PREVIOUS_TAB`, `NEXT_TAB` | Q, E             | Bumpers                         |
| Next own character   | `PAUSE`                    | P                | View / Create                   |
| Reset the camera     | `MENU`                     | M                | Menu / Options                  |

- "Directions move: camera" makes the keyboard, directional pad and left stick pan instead of moving the cursor.
- Clicks on the board are claimed with `preventDefault`, so that they are not also `PRIMARY_ACTION`.
- While a field or checkbox of a panel has the focus, keys belong to it. Click the board to go on.

### One player at a time

Only the device of the player who owns the active character controls the board. The active character follows the
turn. See [whose input counts](INTERACTIVE_BOARD_SANDBOX.md#whose-input-counts), also for the mouse.

### Cursor steps

The direction is taken as seen on the screen, with the camera's current rotation, and the closest of the six
neighbours is chosen. With the camera at 0° or any step of 60°:

| Direction   | Neighbour                                                                                                         |
| ----------- | ----------------------------------------------------------------------------------------------------------------- |
| Left, right | West, east                                                                                                        |
| Diagonal    | North-east, north-west, south-west, south-east                                                                    |
| Up, down    | Between two neighbours: steps alternate, so the cursor zigzags straight on, and the opposite direction leads back |

- If the closest neighbour is not on the board, the next one within 45° is taken. Otherwise the cursor stays. It
  does not jump over gaps, so an island can only be reached with the mouse.
- The first press shows the cursor: on the selected tile, or in the middle of the view.
- Pressing two directions one after the other makes two steps. The stick is better for diagonals.
- The camera follows the cursor near the edge of the view.

## Tile interaction

`HexBoard` reports `onHover` and `onSelect` with a coordinate or null. It keeps no selection. Each instance knows
its tile (`resolveTile`), and trees and mountains count as part of theirs. A drag of more than 4 pixels is not a
click.

## Overlays

All go inside `HexBoard`. Coordinates that are not on the board are ignored, and an empty list or null clears the
overlay.

| Component          | Property                                       | Shape, besides its color                         |
| ------------------ | ---------------------------------------------- | ------------------------------------------------ |
| `HoverOverlay`     | `coordinate`                                   | Thin outline                                     |
| `SelectionOverlay` | `coordinate`                                   | Thick outline                                    |
| `CursorOverlay`    | `coordinate`                                   | Thin outline and a pointer above                 |
| `ReachableOverlay` | `coordinates`                                  | Filled hexagon                                   |
| `BlockedOverlay`   | `coordinates`                                  | Cross                                            |
| `PathOverlay`      | `path`, in order                               | Line, disc at the start, flag at the destination |
| `MarkerOverlay`    | `coordinates`                                  | Diamond                                          |
| `TileLabels`       | `labels`: `{ coordinate, text }`, and `offset` | Text facing the camera                           |

Movement costs are `TileLabels` with supplied numbers. Each flat overlay has its own height (`overlays/layers.ts`)
and a polygon offset, so none of them flickers. `useBoard()` gives new overlays the model and shared resources.

## Exploration

| Status       | Presentation                                                         |
| ------------ | -------------------------------------------------------------------- |
| `unknown`    | A plain dark tile at height 0, without terrain, height or decoration |
| `discovered` | Darkened                                                             |
| `visible`    | Normal                                                               |

This only hides things from view. Whatever the browser receives can be read there, so a player's view must not
contain hidden tiles, or must not say what they are. The sandbox does the latter, except in its debug view.

## Asset integration

`HexBoard` takes `decorations`: a component per terrain that receives its known tiles. The default ones are
primitive shapes. To use a GLB from the [asset pipeline](ASSET_PIPELINE.md):

1. Write a component that loads it with `loadModel` from `models/`, and shows nothing until then.
2. Draw its meshes with `Instances`, `placeOnTiles` and `explorationTints`, like
   `terrain/PlaceholderDecorations.tsx`. Passing `tiles` makes it selectable.
3. Dispose the model in the effect that loaded it, and pass `{ ...PLACEHOLDER_DECORATIONS, forest: YourForest }`.

`diagnostics/board/SandboxModels.tsx` does this for single tiles, with assets of the registry.

For a board made of models only, pass `terrain` to `HexBoard`, for example `ModelTiles`. It replaces the prisms and
decorations. The [Golden Scene](art-direction/GOLDEN_REFERENCE_SCENE.md) does this, and also shows the clouds
(`FogOfWar`), the fading of scenery in front of characters (`BoardEffects`), `TokenIndicator` and `ContactShading`.
Uneven models need a larger `overlayDepthBias` in the theme, or their mounds cut holes into overlays.

## Resources and performance

- `HexBoard` creates one set of geometries and materials, shared by everything inside, and disposes it when it
  unmounts. `Instances` are `primitive` elements, because React Three Fiber would otherwise dispose the shared
  resources with each of them.
- There is one draw call per terrain, decoration part and overlay, plus one each for shadows. All labels share one
  texture and one geometry.
- Hovering and selecting move one small mesh. Moving the camera renders nothing in React. A new board or new
  exploration rebuilds the instances.
- The pixel ratio, render scale and shadows follow the [graphics settings](DISPLAY_SYSTEM.md#graphics).

The panel shows real values: `renderer.info` of the previous frame, which includes shadows, and frames counted over
half a second. They are no budget.

Measurements are in
[INTERACTIVE_BOARD_SANDBOX.md](INTERACTIVE_BOARD_SANDBOX.md#performance).

## Testing

| Test                                               | Covers                                                                                |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `pnpm --filter @mortal-odyssey/web test`           | Adapter, camera, cursor, instances, fixtures, and the page with simulated controllers |
| `pnpm --filter @mortal-odyssey/e2e test:e2e:board` | The sandbox in Chromium with software rendering, and without WebGL                    |

The second one starts only the frontend, on port 5275, and stores pictures in `e2e/test-results/board`. It needs the
contracts and `game-core` to be built, which `pnpm build` or `pnpm check` does. CI does not run it, like the other graphical tests.

### With a physical controller

Not done yet. On the computer with the controllers, in Chrome or Edge, over `localhost` or HTTPS
([why](INPUT_SYSTEM.md#secure-contexts)):

1. Open `/board-sandbox`, click the board and press A / Cross. "Active device" shows the controller.
2. Move the cursor with the directional pad and the left stick, in all six directions, also after rotating.
3. Hold a direction. The cursor repeats at a steady pace, and the camera follows it near the edge.
4. Pan with the right stick, zoom with the triggers, rotate with the bumpers. Let go: everything stops at once.
5. Select, deselect, change the character and reset.
6. Continue with several players: [manual verification](INTERACTIVE_BOARD_SANDBOX.md#manual-verification).
7. Press the right stick for full screen, and repeat some steps there and on the TV.

## Known limitations

- Checked only with software rendering and simulated controllers. Appearance and frame rate on real graphics
  hardware, high-density screens and TVs are unverified.
- Touch screens were not considered or tested.
- Overlays can be partly hidden behind mountains and trees.
- Boards are drawn whole, without levels of detail. Shadows get coarser as the board grows.
- The panels cannot be operated with a controller.
