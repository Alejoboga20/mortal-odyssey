/*
 * The contract with whoever knows the board: plain, serializable data. The renderer shows it
 * and decides nothing. The board's own types come from game-core: see
 * docs/BOARD_RENDERING.md#board-integration-contract.
 */
import type { ExplorationStatus, HexCoordinate } from '@mortal-odyssey/game-core';

export type {
  ExplorationStatus,
  HexBoardView,
  HexCoordinate,
  HexTileView,
  TerrainId,
} from '@mortal-odyssey/game-core';

export interface TileExplorationView {
  readonly coordinate: HexCoordinate;
  readonly status: ExplorationStatus;
}

export interface ReachableTileView {
  readonly coordinate: HexCoordinate;
  /** Only shown, never calculated. */
  readonly cost?: number;
}

/** A point in the scene. Y is up, X points east and Z south. */
export interface WorldPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Any two-dimensional direction on the screen: x = right, y = up. */
export interface ScreenVector {
  readonly x: number;
  readonly y: number;
}
