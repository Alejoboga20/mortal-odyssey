# Board rendering

Draws a hexagonal board in 3D, with a camera, tile selection and overlays. It shows what it is given and
contains no rules: whether a tile can be reached, entered or seen is decided elsewhere. There is no gameplay.

**Rule:** the renderer never calculates paths, reachability, movement or vision.

![Board Sandbox](images/board-sandbox.png)

Everything visible is a technical placeholder, not the game's look: see [ART_DIRECTION.md](ART_DIRECTION.md).

## Board Sandbox

A development-only page that shows the renderer with fixed data. Production builds do not contain it.

1. Run `pnpm dev` and open `/board-sandbox`, locally <http://localhost:5173/board-sandbox>. No database is
   needed.
2. Click tiles, drag, scroll and right-drag. The mouse works at once.
3. To use the keyboard, press Enter; to use a controller, press A / Cross. The device takes a free player
   slot, as on the controllers page. It controls the board if its slot is the one under "Board controlled by".

The left panel chooses the fixture, the overlays and the controlling slot. The right one describes the selected
tile, the camera and the renderer.

| Fixture                 | Contents                                                                         |
| ----------------------- | -------------------------------------------------------------------------------- |
| Radius 4, mixed terrain | 61 tiles, every terrain, path, reachable and blocked tiles, exploration, markers |
| Large, irregular        | 213 tiles, holes and an island                                                   |
| Elevation steps         | 41 tiles at heights from -1 to 4, with a path across them                        |
| Stress test, radius 18  | 1027 tiles in a repeating pattern                                                |

They are drawings in `diagnostics/board/fixtures.ts`. Their paths and costs were written by hand.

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

`HexCoordinate`, `HexTileView`, `HexBoardView` and `ExplorationStatus` in `types.ts` are the provisional
contract. The renderer adds two views:

- `TileExplorationView`: `{ coordinate, status }`. Exploration is a separate list, so that it can change
  without the board.
- `ReachableTileView`: `{ coordinate, cost? }`, for whoever supplies reachable tiles.

What the renderer assumes:

- Any finite set of integer coordinates, also negative and not connected. If a coordinate is repeated, the first
  tile counts.
- Without exploration, every tile is visible. With it, tiles that it does not mention are unknown. Tiles absent
  from the board are not drawn.
- Terrain without a style in the theme gets a noticeable fallback color.
- Data is immutable: a change is a new object. Keep the identity of what did not change, because it decides what
  is rebuilt.

### Connecting game-core

1. Replace the four contract types in `types.ts` with the exports of `game-core`, if they are still equal.
2. Pass the engine's board view to `createBoardModel`. If hexagon mathematics is exported too, `hexToWorld`,
   `hexKey` and `HEX_NEIGHBORS` in `adapters/hex-layout.ts` can use it. Nothing else knows the formula.
3. Give the engine's path to `PathOverlay` and its reachable tiles to `ReachableOverlay`, as coordinates.
4. Replace the content of `diagnostics/board/fixtures.ts` with results of the engine.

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

| Effect                    | Action                     | Keyboard         | Controller (Xbox / PlayStation) |
| ------------------------- | -------------------------- | ---------------- | ------------------------------- |
| Move the cursor           | `NAVIGATE_*`, `NAVIGATION` | Arrow keys, WASD | Directional pad, left stick     |
| Pan                       | `SECONDARY` (analog)       | See below        | Right stick                     |
| Select, deselect          | `CONFIRM`, `CANCEL`        | Enter, Escape    | A / Cross, B / Circle           |
| Zoom in                   | `PRIMARY_ACTION`           | Space            | Right trigger, X / Square       |
| Zoom out                  | `SECONDARY_ACTION`         | F                | Left trigger, Y / Triangle      |
| Rotate by 60°             | `PREVIOUS_TAB`, `NEXT_TAB` | Q, E             | Bumpers                         |
| Focus selection or cursor | `PAUSE`                    | P                | View / Create                   |
| Reset the camera          | `MENU`                     | M                | Menu / Options                  |

- "Directions move: camera" makes the keyboard, directional pad and left stick pan instead of moving the cursor.
- Clicks on the board are claimed with `preventDefault`, so that they are not also `PRIMARY_ACTION`.
- While a field or checkbox of a panel has the focus, keys belong to it. Click the board to go on.

### One player at a time

Only the device of the chosen slot controls the board; those of other slots are ignored. Changing the slot
changes no assignment. This is a diagnostic choice, not a turn. The mouse always works, whoever has the slot.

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
contain hidden tiles, or must not say what they are. The sandbox deliberately shows the data of unknown tiles.

## Asset integration

`HexBoard` takes `decorations`: a component per terrain that receives its known tiles. The default ones are
primitive shapes. To use a GLB from the [asset pipeline](ASSET_PIPELINE.md):

1. Write a component that loads it with `loadModel` from `models/`, and shows nothing until then.
2. Draw its meshes with `Instances`, `placeOnTiles` and `explorationTints`, like
   `terrain/PlaceholderDecorations.tsx`. Passing `tiles` makes it selectable.
3. Dispose the model in the effect that loaded it, and pass `{ ...PLACEHOLDER_DECORATIONS, forest: YourForest }`.

No asset is used today, and nothing here changes the pipeline.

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

Measured on 2026-12-26 in headless Chromium with SwiftShader, on the CPU of the homelab (16 cores, no GPU used), with
a canvas of 640 × 720 pixels, quality `medium` and default overlays. This says nothing about real graphics hardware:

| Fixture                 | Tiles | Draw calls | Triangles | Frames per second |
| ----------------------- | ----- | ---------- | --------- | ----------------- |
| Radius 4, mixed terrain | 61    | 22         | 5,688     | 56                |
| Large, irregular        | 213   | 17         | 16,776    | 58                |
| Elevation steps         | 41    | 6          | 2,292     | 60                |
| Stress test, radius 18  | 1027  | 17         | 81,744    | 23                |

## Testing

| Test                                               | Covers                                                                                |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `pnpm --filter @mortal-odyssey/web test`           | Adapter, camera, cursor, instances, fixtures, and the page with simulated controllers |
| `pnpm --filter @mortal-odyssey/e2e test:e2e:board` | The sandbox in Chromium with software rendering, and without WebGL                    |

The second one starts only the frontend, on port 5275, and stores pictures in `e2e/test-results/board`. It needs the
contracts to be built, which `pnpm build` or `pnpm check` does. CI does not run it, like the other graphical tests.

### With a physical controller

Not done yet. On the computer with the controllers, in Chrome or Edge, over `localhost` or HTTPS
([why](INPUT_SYSTEM.md#secure-contexts)):

1. Open `/board-sandbox`, click the board and press A / Cross. "Active device" shows the controller.
2. Move the cursor with the directional pad and the left stick, in all six directions, also after rotating.
3. Hold a direction. The cursor repeats at a steady pace, and the camera follows it near the edge.
4. Pan with the right stick, zoom with the triggers, rotate with the bumpers. Let go: everything stops at once.
5. Select, focus, deselect and reset.
6. Join with a second controller. It does nothing until "Board controlled by" names its slot; then the first one
   does nothing. The controllers page still shows both assignments.
7. Press the right stick for full screen, and repeat some steps there and on the TV.

## Known limitations

- Checked only with software rendering and simulated controllers. Appearance and frame rate on real graphics
  hardware, high-density screens and TVs are unverified.
- Touch screens were not considered or tested.
- Overlays can be partly hidden behind mountains and trees.
- Boards are drawn whole, without levels of detail. Shadows get coarser as the board grows.
- The panels cannot be operated with a controller.
- The page is not linked from the diagnostics page yet.
