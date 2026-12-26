/*
 * TECHNICAL FIXTURES for tests and rendering development. Not game content: the shapes, terrain
 * identifiers and costs are arbitrary and set no precedent.
 */
import { createHexBoard, type HexBoard, type HexTile, type HexTileUpdate } from './board.js';
import {
  hexesInRadius,
  hexParallelogram,
  hexRectangle,
  type HexCoordinate,
} from './coordinates.js';

type TileValues = Omit<HexTile, 'coordinate'>;

const GRASS: TileValues = { terrainId: 'grass', elevation: 0, traversable: true, movementCost: 1 };
const FOREST: TileValues = { ...GRASS, terrainId: 'forest', movementCost: 2 };
const MOUNTAIN: TileValues = { ...GRASS, terrainId: 'mountain', elevation: 2, movementCost: 5 };
const COAST: TileValues = { ...GRASS, terrainId: 'coast' };
const WATER: TileValues = { ...GRASS, terrainId: 'water', elevation: -1, traversable: false };

function fill(
  coordinates: readonly HexCoordinate[],
  valuesAt: (coordinate: HexCoordinate) => TileValues,
): HexBoard {
  return createHexBoard(coordinates.map((coordinate) => ({ coordinate, ...valuesAt(coordinate) })));
}

/** Hexagon of radius 3 around (0, 0) where every step costs 1. */
export function createUniformFixture(): HexBoard {
  return fill(hexesInRadius({ q: 0, r: 0 }, 3), () => GRASS);
}

/**
 * Parallelogram from (0, 0) to (6, 4). A ridge at q = 3 costs 5 to cross, except through a forest at
 * (3, 4) that costs 2.
 */
export function createWeightedFixture(): HexBoard {
  return fill(hexParallelogram({ q: 0, r: 0 }, { q: 6, r: 4 }), ({ q, r }) => {
    if (q !== 3) return GRASS;
    return r === 4 ? FOREST : MOUNTAIN;
  });
}

/** Rectangle of 7 columns and 5 rows. Impassable water at q = 3, except at (3, 0). */
export function createObstacleFixture(): HexBoard {
  return fill(hexRectangle(7, 5), ({ q, r }) => {
    if (q === 3 && r > 0) return WATER;
    return q === 2 || q === 4 ? COAST : GRASS;
  });
}

/** Hexagon of radius 3 around (-2, 1) with a hole in the middle and pieces of its edge missing. */
export function createIrregularFixture(): HexBoard {
  const missing = new Set(['-2,1', '-1,1', '1,1', '1,0', '-5,4', '-2,-2']);
  return fill(
    hexesInRadius({ q: -2, r: 1 }, 3).filter(
      ({ q, r }) => !missing.has(`${String(q)},${String(r)}`),
    ),
    () => GRASS,
  );
}

/** Two hexagons of radius 1, around (0, 0) and (5, 0), with nothing between them. */
export function createDisconnectedFixture(): HexBoard {
  return fill(
    [...hexesInRadius({ q: 0, r: 0 }, 1), ...hexesInRadius({ q: 5, r: 0 }, 1)],
    () => GRASS,
  );
}

/**
 * Parallelogram from (0, 0) to (6, 2) cut in two by water at q = 3. Applying `opening` with
 * `updateHexTiles` makes (3, 1) traversable and connects both sides.
 */
export function createOpenableRouteFixture(): {
  readonly board: HexBoard;
  readonly opening: readonly HexTileUpdate[];
} {
  return {
    board: fill(hexParallelogram({ q: 0, r: 0 }, { q: 6, r: 2 }), ({ q }) =>
      q === 3 ? WATER : GRASS,
    ),
    opening: [{ coordinate: { q: 3, r: 1 }, traversable: true }],
  };
}
