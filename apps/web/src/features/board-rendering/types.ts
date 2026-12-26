/*
 * The contract with whoever knows the board: plain, serializable data. The renderer shows it
 * and decides nothing. Provisional until game-core provides these types: see
 * docs/BOARD_RENDERING.md#board-integration-contract.
 */

/** Axial coordinate of a pointy-top hexagon: `q` grows to the east, `r` to the south-east. */
export interface HexCoordinate {
  readonly q: number;
  readonly r: number;
}

export type TerrainId = string;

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

export type ExplorationStatus = 'unknown' | 'discovered' | 'visible';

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
