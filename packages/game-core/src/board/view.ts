/*
 * The boundary with rendering: plain data that a client can draw without the engine.
 * Provisional. See docs/HEX_BOARD_ENGINE.md#rendering-integration-contract.
 */
import { type HexBoard, type HexTile, type TerrainId } from './board.js';
import { type HexCoordinate } from './coordinates.js';
import { explorationStatus, type ExplorationState, type ExplorationStatus } from './exploration.js';

export interface HexTileView {
  readonly coordinate: HexCoordinate;
  readonly terrainId: TerrainId;
  readonly elevation: number;
  readonly traversable: boolean;
  readonly movementCost: number;
}

export interface HexBoardView {
  readonly tiles: readonly HexTileView[];
}

export interface ExploredHexTileView extends HexTileView {
  readonly explorationStatus: Exclude<ExplorationStatus, 'unknown'>;
}

/** Can be used wherever a `HexBoardView` is expected. */
export interface ExploredHexBoardView extends HexBoardView {
  readonly tiles: readonly ExploredHexTileView[];
}

/** The whole board, unfiltered. Not for players once exploration matters. */
export function toHexBoardView(board: HexBoard): HexBoardView {
  return { tiles: Array.from(board.tiles.values(), toTileView) };
}

/** Only what an observer has discovered. Unknown tiles are absent, not marked. */
export function toExploredHexBoardView(
  board: HexBoard,
  exploration: ExplorationState,
): ExploredHexBoardView {
  const tiles: ExploredHexTileView[] = [];
  for (const tile of board.tiles.values()) {
    const status = explorationStatus(exploration, tile.coordinate);
    if (status !== 'unknown') tiles.push({ ...toTileView(tile), explorationStatus: status });
  }
  return { tiles };
}

/** Lists the fields, so that one added to `HexTile` later is not published by accident. */
function toTileView(tile: HexTile): HexTileView {
  return {
    coordinate: { q: tile.coordinate.q, r: tile.coordinate.r },
    terrainId: tile.terrainId,
    elevation: tile.elevation,
    traversable: tile.traversable,
    movementCost: tile.movementCost,
  };
}
