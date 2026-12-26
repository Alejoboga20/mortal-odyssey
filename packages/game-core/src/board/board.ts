import {
  compareHexes,
  hexCoordinate,
  hexDistance,
  hexesInRadius,
  hexKey,
  hexLine,
  hexNeighbors,
  hexRing,
  type HexCoordinate,
  type HexKey,
} from './coordinates.js';

/** An open identifier: the engine attaches no meaning to any value. */
export type TerrainId = string;

export interface HexTile {
  readonly coordinate: HexCoordinate;
  readonly terrainId: TerrainId;
  /** Any finite number. It does not affect movement unless a traversal policy reads it. */
  readonly elevation: number;
  /** Whether the tile can be entered when no traversal policy says otherwise. */
  readonly traversable: boolean;
  /** Cost of entering the tile: finite and not negative. Integers keep sums exact. */
  readonly movementCost: number;
}

/**
 * A finite board of any shape. Immutable: changes return a new board. It holds a Map, so store or
 * send `serializeHexBoard(board)` instead.
 */
export interface HexBoard {
  /** In canonical order (`compareHexes`), whatever order the tiles were given in. */
  readonly tiles: ReadonlyMap<HexKey, HexTile>;
  /** The lowest `movementCost` of any tile, or 0 without tiles. */
  readonly minimumMovementCost: number;
}

export const HEX_BOARD_DATA_VERSION = 1;

/** The JSON-compatible form of a board. */
export interface HexBoardData {
  readonly version: typeof HEX_BOARD_DATA_VERSION;
  readonly tiles: readonly HexTile[];
}

/** New values for an existing tile. Whatever is left out keeps its value. */
export type HexTileUpdate = Pick<HexTile, 'coordinate'> & Partial<Omit<HexTile, 'coordinate'>>;

/** The smallest axial ranges that contain every tile. */
export interface HexBounds {
  readonly minQ: number;
  readonly maxQ: number;
  readonly minR: number;
  readonly maxR: number;
}

/** @throws RangeError when a tile is invalid or two tiles share a coordinate. */
export function createHexBoard(tiles: Iterable<HexTile>): HexBoard {
  const sorted = Array.from(tiles, validTile).sort((a, b) =>
    compareHexes(a.coordinate, b.coordinate),
  );
  const byKey = new Map<HexKey, HexTile>();
  for (const tile of sorted) {
    const key = hexKey(tile.coordinate);
    if (byKey.has(key)) throw new RangeError(`Duplicate tile at ${key}`);
    byKey.set(key, tile);
  }
  return boardOf(byKey);
}

/**
 * Applies the updates in order and returns the new board. The given board does not change.
 *
 * @throws RangeError when a tile does not exist or a new value is invalid. Nothing is applied then.
 */
export function updateHexTiles(board: HexBoard, updates: Iterable<HexTileUpdate>): HexBoard {
  const tiles = new Map(board.tiles);
  for (const update of updates) {
    const key = hexKey(update.coordinate);
    const tile = tiles.get(key);
    if (!tile) throw new RangeError(`Cannot update ${key}: there is no tile`);
    // Replacing a value keeps its position in the Map, and with it the canonical order.
    tiles.set(key, validTile({ ...tile, ...update }));
  }
  return boardOf(tiles);
}

export function serializeHexBoard(board: HexBoard): HexBoardData {
  return { version: HEX_BOARD_DATA_VERSION, tiles: Array.from(board.tiles.values(), copyTile) };
}

/**
 * Restores a board from parsed JSON, which is not trusted.
 *
 * @throws RangeError when the data is not a valid board of a supported version.
 */
export function deserializeHexBoard(data: unknown): HexBoard {
  if (!isRecord(data) || !Array.isArray(data.tiles)) {
    throw new RangeError('Invalid board data: expected an object with a list of tiles');
  }
  if (data.version !== HEX_BOARD_DATA_VERSION) {
    throw new RangeError(`Unsupported board data version ${JSON.stringify(data.version)}`);
  }
  // createHexBoard checks every field of every tile.
  return createHexBoard(data.tiles as HexTile[]);
}

export function getHexTile(board: HexBoard, coordinate: HexCoordinate): HexTile | undefined {
  return board.tiles.get(hexKey(coordinate));
}

export function hasHexTile(board: HexBoard, coordinate: HexCoordinate): boolean {
  return board.tiles.has(hexKey(coordinate));
}

/** The existing tiles among the given coordinates, in the given order. */
export function tilesAt(board: HexBoard, coordinates: Iterable<HexCoordinate>): HexTile[] {
  const result: HexTile[] = [];
  for (const coordinate of coordinates) {
    const tile = getHexTile(board, coordinate);
    if (tile) result.push(tile);
  }
  return result;
}

/** Adjacent tiles in the order of `HEX_DIRECTIONS`, whether or not they can be entered. */
export function neighborTiles(board: HexBoard, coordinate: HexCoordinate): HexTile[] {
  return tilesAt(board, hexNeighbors(coordinate));
}

/** Tiles at a geometric distance of `radius` or less, in canonical order. */
export function tilesInRadius(board: HexBoard, center: HexCoordinate, radius: number): HexTile[] {
  const area = 3 * radius * (radius + 1) + 1;
  if (Number.isSafeInteger(radius) && radius > 0 && area > board.tiles.size) {
    // Checking every tile is cheaper than enumerating an area larger than the board.
    return [...board.tiles.values()].filter(
      (tile) => hexDistance(tile.coordinate, center) <= radius,
    );
  }
  return tilesAt(board, hexesInRadius(center, radius));
}

/** Tiles at a geometric distance of exactly `radius`, in the order of `hexRing`. */
export function tilesOnRing(board: HexBoard, center: HexCoordinate, radius: number): HexTile[] {
  return tilesAt(board, hexRing(center, radius));
}

/** Tiles on the line between two coordinates, in the order of `hexLine`. Gaps are left out. */
export function tilesOnLine(board: HexBoard, from: HexCoordinate, to: HexCoordinate): HexTile[] {
  return tilesAt(board, hexLine(from, to));
}

/** Geometric distance between two tiles, or undefined unless both exist. Ignores obstacles. */
export function tileDistance(
  board: HexBoard,
  a: HexCoordinate,
  b: HexCoordinate,
): number | undefined {
  return hasHexTile(board, a) && hasHexTile(board, b) ? hexDistance(a, b) : undefined;
}

/** Whether a tile exists and at least one of its six neighbours does not. Holes count. */
export function isBoundaryTile(board: HexBoard, coordinate: HexCoordinate): boolean {
  return hasHexTile(board, coordinate) && neighborTiles(board, coordinate).length < 6;
}

export function boundaryTiles(board: HexBoard): HexTile[] {
  return [...board.tiles.values()].filter((tile) => isBoundaryTile(board, tile.coordinate));
}

/** Undefined when the board has no tiles. */
export function hexBounds(board: HexBoard): HexBounds | undefined {
  let bounds: HexBounds | undefined;
  for (const { coordinate } of board.tiles.values()) {
    const { q, r } = coordinate;
    bounds = {
      minQ: Math.min(bounds?.minQ ?? q, q),
      maxQ: Math.max(bounds?.maxQ ?? q, q),
      minR: Math.min(bounds?.minR ?? r, r),
      maxR: Math.max(bounds?.maxR ?? r, r),
    };
  }
  return bounds;
}

/** Whether the coordinate is inside the ranges. A tile may still be missing: see `hasHexTile`. */
export function isWithinBounds(bounds: HexBounds, { q, r }: HexCoordinate): boolean {
  return q >= bounds.minQ && q <= bounds.maxQ && r >= bounds.minR && r <= bounds.maxR;
}

/** A copy with only the fields of a tile. */
export function copyTile(tile: HexTile): HexTile {
  return {
    coordinate: { q: tile.coordinate.q, r: tile.coordinate.r },
    terrainId: tile.terrainId,
    elevation: tile.elevation,
    traversable: tile.traversable,
    movementCost: tile.movementCost,
  };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function boardOf(tiles: ReadonlyMap<HexKey, HexTile>): HexBoard {
  let minimum = Infinity;
  for (const tile of tiles.values()) minimum = Math.min(minimum, tile.movementCost);
  return { tiles, minimumMovementCost: tiles.size === 0 ? 0 : minimum };
}

/** Returns a checked copy. The input may come from JSON, so its type is not trusted. */
function validTile(tile: unknown): HexTile {
  if (!isRecord(tile) || !isRecord(tile.coordinate)) {
    throw new RangeError('Invalid tile: expected an object with a coordinate');
  }
  const coordinate = hexCoordinate(tile.coordinate.q as number, tile.coordinate.r as number);
  const { terrainId, elevation, traversable, movementCost } = tile;
  const fail = (field: string, expected: string): never => {
    throw new RangeError(`Invalid ${field} at ${hexKey(coordinate)}: expected ${expected}`);
  };

  if (typeof terrainId !== 'string' || terrainId.trim() === '') {
    return fail('terrainId', 'a non-empty string');
  }
  if (typeof elevation !== 'number' || !Number.isFinite(elevation)) {
    return fail('elevation', 'a finite number');
  }
  if (typeof traversable !== 'boolean') return fail('traversable', 'a boolean');
  if (typeof movementCost !== 'number' || !Number.isFinite(movementCost) || movementCost < 0) {
    return fail('movementCost', 'a finite number that is not negative');
  }
  // Adding 0 turns -0, which JSON cannot represent, into 0.
  return {
    coordinate,
    terrainId,
    elevation: elevation + 0,
    traversable,
    movementCost: movementCost + 0,
  };
}
