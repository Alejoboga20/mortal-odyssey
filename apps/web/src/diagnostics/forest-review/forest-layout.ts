import {
  createExploration,
  createHexBoard,
  discoverRadius,
  explorationStatus,
  findPath,
  findReachableTiles,
  hexesInRadius,
  hexKey,
  setVisibleTiles,
  toHexBoardView,
  type HexCoordinate,
} from '@mortal-odyssey/game-core';

import { createBoardModel, type BoardModel } from '../../features/board-rendering/index.ts';

/*
 * A strip of woodland across plains: a fixture to judge tiles next to each other, not a map of the
 * game. Written down, not random. Costs, sight and budget are diagnostic, and only feed the overlays.
 */

const PLAINS = ['terrain-plains-002', 'terrain-plains-004'] as const;
const FOREST = ['terrain-forest-002', 'terrain-forest-004'] as const;
/** Edges that a path crosses, before turning the tile. As `parameters.path` in the registry. */
export const TILE_PATHS: Readonly<Record<string, readonly number[]>> = {
  'terrain-plains-001': [0, 3],
  [PLAINS[0]]: [],
  'terrain-plains-003': [0, 2],
  [PLAINS[1]]: [],
  'terrain-forest-001': [0, 3],
  [FOREST[0]]: [],
  'terrain-forest-003': [0, 2],
  [FOREST[1]]: [],
};

export interface TilePlacement {
  readonly coordinate: HexCoordinate;
  readonly assetId: string;
  /** Sixths of a full turn, counter-clockwise seen from above. */
  readonly turns: number;
}

const place = (q: number, r: number, assetId: string, turns: number): TilePlacement => ({
  coordinate: { q, r },
  assetId,
  turns,
});

/** From the plains in the west, through the wood past the soldier, to the plains in the north-east. */
const WRITTEN: readonly TilePlacement[] = [
  place(-3, 1, 'terrain-plains-001', 0),
  place(-2, 1, 'terrain-forest-001', 3),
  place(-1, 1, 'terrain-forest-003', 1),
  place(0, 0, 'terrain-forest-001', 1),
  place(1, -1, 'terrain-forest-003', 4),
  place(2, -1, 'terrain-plains-003', 1),
  place(3, -2, 'terrain-plains-001', 4),
  // The wood on both sides of the path.
  place(0, -2, FOREST[1], 1),
  place(1, -2, FOREST[0], 2),
  place(-1, 0, FOREST[0], 0),
  place(0, -1, FOREST[1], 4),
  place(1, 0, FOREST[1], 0),
  place(0, 1, FOREST[0], 5),
  place(-1, 2, FOREST[1], 5),
  place(-2, 2, FOREST[0], 3),
  place(1, 1, FOREST[0], 1),
];

export const TILES: readonly TilePlacement[] = hexesInRadius({ q: 0, r: 0 }, 3).map(
  (coordinate) =>
    WRITTEN.find((tile) => hexKey(tile.coordinate) === hexKey(coordinate)) ?? {
      coordinate,
      assetId: PLAINS[(((coordinate.q + coordinate.r * 2) % 3) + 3) % 3 === 0 ? 0 : 1],
      turns: (((coordinate.q * 2 + coordinate.r * 3) % 6) + 6) % 6,
    },
);

export const isForest = ({ assetId }: TilePlacement) => assetId.startsWith('terrain-forest-');

export const SOLDIER_TILE: HexCoordinate = { q: 0, r: 0 };
const DESTINATION: HexCoordinate = { q: 2, r: -1 };
const BUDGET = 3;

const board = createHexBoard(
  TILES.map((tile) => ({
    coordinate: tile.coordinate,
    terrainId: isForest(tile) ? 'forest' : 'plains',
    elevation: 0,
    traversable: true,
    movementCost: isForest(tile) ? 2 : 1,
  })),
);

const whole = createBoardModel(toHexBoardView(board));

/** Visible around the soldier, discovered a step further, and unknown beyond. */
function partlyExplored(): BoardModel {
  const seen = hexesInRadius(SOLDIER_TILE, 1);
  const exploration = setVisibleTiles(
    discoverRadius(createExploration(), board, SOLDIER_TILE, 2),
    board,
    seen,
  );
  return createBoardModel(toHexBoardView(board), {
    exploration: TILES.map(({ coordinate }) => ({
      coordinate,
      status: explorationStatus(exploration, coordinate),
    })),
    bounds: whole.bounds,
  });
}

export const BOARDS = { visible: whole, fog: partlyExplored() } as const;

/** What the movement overlays show. All of it comes from the board engine. */
export const MOVEMENT = {
  reachable: findReachableTiles(board, SOLDIER_TILE, BUDGET).map(({ coordinate }) => coordinate),
  path: ((result) => (result.found ? result.path : []))(findPath(board, SOLDIER_TILE, DESTINATION)),
};
