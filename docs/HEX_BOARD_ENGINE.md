# Hexagonal board engine

The logical board: coordinates, tiles, movement costs, routes and exploration. It lives in
`packages/game-core/src/board`, is plain TypeScript without dependencies, and gives the same results
in the browser and on the server.

It answers where something could move, what a route costs, which tiles are near and what has been
discovered. It does not know who moves, why, or how many movement points they have. It contains no
rendering and no game rules.

Import everything from `@mortal-odyssey/game-core`. The files inside `board/` are internal.

## Coordinates

Hexagons are **pointy-top**. This is a technical convention, not an artistic decision.

- **Axial** `{ q, r }`, integers: the canonical form, and the only one that is serialized. `q` grows to
  the east and `r` to the south-east.
- **Cube** `{ x, y, z }` with `x + y + z = 0`: `x = q`, `z = r`, `y = -q - r`. Only for calculations.
- **Identifier** (`HexKey`): `"q,r"`, for example `"3,-1"`, made by `hexKey`. `parseHexKey` accepts
  exactly that form and returns `undefined` for anything else. A tile has no other identifier.
- **Canonical order** (`compareHexes`): by `r`, then by `q`.

Directions are numbered counter-clockwise seen from above, starting at the east. The opposite of `d` is
`(d + 3) % 6`.

| Index | Direction  | `q` | `r` |
| ----- | ---------- | --- | --- |
| 0     | east       | +1  | 0   |
| 1     | north-east | +1  | -1  |
| 2     | north-west | 0   | -1  |
| 3     | west       | -1  | 0   |
| 4     | south-west | -1  | +1  |
| 5     | south-east | 0   | +1  |

Every function has a fixed output order. `hexNeighbors` and `hexRing` follow the directions from the
east; `hexesInRadius`, `hexParallelogram`, `hexRectangle` and boards use the canonical order. `hexLine`
runs from start to end, and is the same line in both directions.

### World space

Axes as in glTF and Three.js: Y is up and the ground is X/Z. `hexSize` is the distance from the
**centre to a corner**, which is also the length of a side. Coordinate (0, 0) is at the origin.

```text
x = hexSize · √3 · (q + r / 2)
z = hexSize · 3/2 · r

r = z / (hexSize · 3/2)
q = x / (hexSize · √3) − r / 2      then round to the nearest hexagon (roundHex)
```

Neighbouring centres are `hexSize · √3` apart. North is −Z. `hexToWorld` and `worldToHex` implement
this; `elevationToWorldY(elevation, step)` multiplies, for renderers that map elevation linearly.

## Board

```ts
import {
  createHexBoard,
  getHexTile,
  hexesInRadius,
  updateHexTiles,
} from '@mortal-odyssey/game-core';

const board = createHexBoard(
  hexesInRadius({ q: 0, r: 0 }, 3).map((coordinate) => ({
    coordinate,
    terrainId: 'grass',
    elevation: 0,
    traversable: true,
    movementCost: 1,
  })),
);
const changed = updateHexTiles(board, [{ coordinate: { q: 1, r: 0 }, traversable: false }]);
getHexTile(changed, { q: 1, r: 0 })?.traversable; // false. `board` has not changed.
```

A board is any finite set of tiles: holes, separate islands and negative coordinates are normal.
`HexBoard` is immutable and holds a `Map` for lookup in constant time.

| Field          | Meaning                                                                        |
| -------------- | ------------------------------------------------------------------------------ |
| `terrainId`    | Any non-empty string. The engine attaches no meaning to it                     |
| `elevation`    | Any finite number. No effect on movement, unless a policy reads it             |
| `traversable`  | Whether the tile can be entered by default                                     |
| `movementCost` | Cost of **entering** the tile. Finite, 0 or more. Kept while not `traversable` |

Creating or updating a board throws a `RangeError` for duplicate coordinates and invalid values.

**Changes.** `updateHexTiles` returns a new board. It copies the lookup table once per call and shares
unchanged tiles, so pass related updates together. It cannot add tiles: for that, call
`createHexBoard([...board.tiles.values(), ...added])`.

**Queries.** `hasHexTile`, `tilesAt`, `neighborTiles`, `tilesInRadius`, `tilesOnRing`, `tilesOnLine`,
`tileDistance`, `isBoundaryTile` and `boundaryTiles` (a tile with a missing neighbour, so edges of holes
count), `hexBounds` and `isWithinBounds` (ranges of `q` and `r`, which may include missing tiles).

These are **geometric**: they ignore obstacles. A tile at distance 1 may be unreachable. Ask
`findPath` or `findReachableTiles` about movement.

**Serialization.** `serializeHexBoard` gives JSON-compatible data with a `version`, and the same text for
the same tiles. `deserializeHexBoard` accepts unknown data and validates all of it. Never put a
`HexBoard` itself in JSON: a `Map` becomes `{}`.

## Movement

### Traversal policies

A policy decides about one step between two adjacent tiles. It returns the cost, or `null` when the step
is blocked.

```ts
import { defaultTraversalPolicy, findPath, type TraversalPolicy } from '@mortal-odyssey/game-core';

// An example of the mechanism, not a game rule.
const policyFor = (entity: { maximumClimb: number }): TraversalPolicy => {
  return (step) =>
    step.to.elevation - step.from.elevation > entity.maximumClimb
      ? null
      : defaultTraversalPolicy(step);
};
const result = findPath(board, start, target, { policy: policyFor(entity) });
```

- Without a policy, `defaultTraversalPolicy` applies: `traversable` tiles, at their `movementCost`.
- A policy **replaces** the default. It can therefore open what a tile forbids, such as a crossing over
  water. Call the default from it to keep the values of the tiles.
- It receives both tiles, so it can block or open a transition without changing either tile, in one
  direction or both.
- Whatever depends on the moving entity belongs in a closure.
- Policies are functions and cannot be serialized. Store the state that they read, and build them from it.
- During a search, a policy must always give the same answer for the same step.

### Paths

`findPath(board, start, target, options?)` returns
`{ found: true, path, cost }` or `{ found: false, reason }`, where the reason is `start-not-on-board`,
`target-not-on-board` or `unreachable`. Malformed coordinates count as not on the board.

- The path **includes the start**, which costs nothing. If start and target are equal, the path is that
  one tile and the cost is 0.
- Whether the starting tile can be entered is irrelevant: something is already there.
- The cost is always the lowest possible.
- **Algorithm:** A*, estimating the rest as geometric distance × cheapest step, which never exceeds the
  real cost. The cheapest step comes from the board. With a custom policy it is unknown, so the search
  falls back to Dijkstra's algorithm. Pass `minimumStepCost` to use A* anyway; a policy that then returns
  less causes a `RangeError` instead of a wrong path.
- **Ties:** the same board, arguments and policy always give the same path, whatever order the tiles were
  created in. Which of several equally cheap paths it is has no meaning. `findPath` and
  `findReachableTiles` may choose different ones with the same cost.

### Movement budgets

`findReachableTiles(board, start, budget, options?)` runs one Dijkstra search and returns
`{ coordinate, cost, previous }` for every tile that costs `budget` or less, the start included, ordered
by cost. `pathToReachableTile(reachable, target)` rebuilds a path without searching again. A budget of
`Infinity` gives everything connected to the start. The caller decides the budget.

Prefer integer costs and budgets. Fractions work, but add up with the usual rounding errors:
`0.1 + 0.2` exceeds a budget of `0.3`.

## Exploration

`ExplorationState` records what **one observer** knows, apart from the board. Whether an observer is a
character, a player or the whole party is not decided here: keep one state or several, and combine them
with `mergeExplorations`.

| Status       | Meaning                            |
| ------------ | ---------------------------------- |
| `unknown`    | Never discovered. Not stored       |
| `discovered` | Discovered before, not visible now |
| `visible`    | Visible now                        |

```ts
let known = createExploration();
known = discoverRadius(known, board, position, 2); // unknown → discovered
known = setVisibleTiles(known, board, hexesInRadius(position, 1)); // the rest: visible → discovered
const view = toExploredHexBoardView(board, known);
```

- `setVisibleTiles` replaces the visible set. With several characters, pass all their tiles together.
- Nothing becomes unknown again. Coordinates without a tile are ignored.
- The state is plain JSON-compatible data. Read untrusted data with `deserializeExploration`.

**Do not leak through routes.** `findPath` on the full board uses tiles that the player has not
discovered. To plan with what is known, build a board from the filtered view:
`createHexBoard(toExploredHexBoardView(board, known).tiles)`.

## Rendering integration contract

The [board renderer](BOARD_RENDERING.md) uses these types. It needs only this data, and none of the engine:

```ts
interface HexBoardView {
  readonly tiles: readonly HexTileView[];
}
interface HexTileView {
  readonly coordinate: HexCoordinate;
  readonly terrainId: TerrainId; // string
  readonly elevation: number;
  readonly traversable: boolean;
  readonly movementCost: number;
}
```

- `toHexBoardView(board)` projects everything. `toExploredHexBoardView(board, exploration)` projects only
  what is not unknown and adds `explorationStatus` (`discovered` or `visible`) to each tile. Its result is
  assignable to `HexBoardView`.
- Unknown tiles are **absent**, not marked, so that a client cannot learn that they exist.
  To draw fog, add their coordinates without data, as `projectBoard` does in the
  [sandbox](INTERACTIVE_BOARD_SANDBOX.md#board-and-renderer).
- `tiles` has no duplicates and is in canonical order. Index it by `hexKey(coordinate)`, not by position:
  positions change when tiles are discovered.
- `terrainId` is an open set. Draw a fallback for identifiers that are not recognized.
- `elevation` has no unit. The renderer chooses the height of one step.
- `traversable` and `movementCost` are defaults that a policy may override. Show routes from `findPath` or
  `findReachableTiles`, not from these fields.
- Reproduce positions with the formulas in [World space](#world-space), or call `hexToWorld`.

`createUniformFixture`, `createWeightedFixture`, `createObstacleFixture`, `createIrregularFixture`,
`createDisconnectedFixture` and `createOpenableRouteFixture` provide boards for tests and development.
They are technical: their shapes, terrains and costs set no precedent.

## Decisions

- **Immutable boards and pure functions.** States can be compared, kept and replayed, at the price of one
  copy of the lookup table per update.
- **A function as traversal policy, not a rule format.** No rules are defined yet, so any format would be
  invented.
- **Exceptions for invalid data, results for expected outcomes.** An unreachable target is normal; a
  negative cost is a bug or bad input.

## Performance

`pnpm --filter @mortal-odyssey/game-core exec vitest bench --run --reporter=verbose` measures searches and updates on boards
of 331 and 2791 tiles. It is not part of `pnpm check`, and there are no performance targets.

## Known limitations

- A discovered tile that is not visible shows its **current** values in the view, not those last seen.
  Remembering them needs a product decision.
- No line-of-sight obstruction: the caller chooses which tiles are visible.
- Tiles have no occupants or custom metadata. Key other state by `HexKey`.
- No hexagonal rotation or reflection, and one level per coordinate: a tunnel under a tile cannot be a
  second tile.

## Future integration

Nothing here is implemented. Turn and dice systems would supply the budget; professions and structures
would supply policies; the server would validate a requested move with `findPath` or
`findReachableTiles`. Sending a board or a view over the network needs a Zod schema in `contracts`.
