import { isRecord, tilesAt, tilesInRadius, type HexBoard, type HexTile } from './board.js';
import { hexKey, parseHexKey, type HexCoordinate, type HexKey } from './coordinates.js';

/**
 * - `unknown`: never discovered.
 * - `discovered`: discovered before, not visible now.
 * - `visible`: visible now.
 */
export type ExplorationStatus = 'unknown' | 'discovered' | 'visible';

/**
 * What one observer knows. Who that is (a character, a player or the party) is up to the caller.
 * Plain JSON-compatible data, separate from the board. Tiles that are not listed are unknown.
 */
export type ExplorationState = Readonly<Record<HexKey, Exclude<ExplorationStatus, 'unknown'>>>;

/** A state where every tile is unknown. */
export function createExploration(): ExplorationState {
  return {};
}

export function explorationStatus(
  exploration: ExplorationState,
  coordinate: HexCoordinate,
): ExplorationStatus {
  return exploration[hexKey(coordinate)] ?? 'unknown';
}

/** Marks unknown tiles as discovered. Coordinates without a tile are ignored. */
export function discoverTiles(
  exploration: ExplorationState,
  board: HexBoard,
  coordinates: Iterable<HexCoordinate>,
): ExplorationState {
  return discover(exploration, tilesAt(board, coordinates));
}

/** Marks unknown tiles at a geometric distance of `radius` or less as discovered. */
export function discoverRadius(
  exploration: ExplorationState,
  board: HexBoard,
  center: HexCoordinate,
  radius: number,
): ExplorationState {
  return discover(exploration, tilesInRadius(board, center, radius));
}

/**
 * Makes exactly these tiles visible. Tiles that were visible before and are not listed become
 * discovered; nothing becomes unknown again. Coordinates without a tile are ignored.
 */
export function setVisibleTiles(
  exploration: ExplorationState,
  board: HexBoard,
  coordinates: Iterable<HexCoordinate>,
): ExplorationState {
  const next: Record<HexKey, 'discovered' | 'visible'> = {};
  for (const key of Object.keys(exploration)) next[key] = 'discovered';
  for (const tile of tilesAt(board, coordinates)) next[hexKey(tile.coordinate)] = 'visible';
  return next;
}

/** Everything that any of the observers knows. A tile that one of them sees is visible. */
export function mergeExplorations(explorations: Iterable<ExplorationState>): ExplorationState {
  const merged: Record<HexKey, 'discovered' | 'visible'> = {};
  for (const exploration of explorations) {
    for (const [key, status] of Object.entries(exploration)) {
      if (merged[key] !== 'visible') merged[key] = status;
    }
  }
  return merged;
}

/**
 * Restores a state from parsed JSON, which is not trusted.
 *
 * @throws RangeError when a key is not a coordinate or a status is not valid.
 */
export function deserializeExploration(data: unknown): ExplorationState {
  if (!isRecord(data)) throw new RangeError('Invalid exploration data: expected an object');
  const exploration: Record<HexKey, 'discovered' | 'visible'> = {};
  for (const [key, status] of Object.entries(data)) {
    if (!parseHexKey(key)) throw new RangeError(`Invalid tile identifier ${JSON.stringify(key)}`);
    if (status !== 'discovered' && status !== 'visible') {
      throw new RangeError(`Invalid exploration status at ${key}`);
    }
    exploration[key] = status;
  }
  return exploration;
}

function discover(exploration: ExplorationState, tiles: readonly HexTile[]): ExplorationState {
  const next = { ...exploration };
  for (const tile of tiles) next[hexKey(tile.coordinate)] ??= 'discovered';
  return next;
}
