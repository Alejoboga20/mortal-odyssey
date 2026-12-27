import { elevationToWorldY, hexKey, hexToWorld } from '@mortal-odyssey/game-core';

import { DIAGNOSTIC_BOARD_THEME, type BoardTheme } from '../theme.ts';
import type {
  ExplorationStatus,
  HexBoardView,
  HexCoordinate,
  HexTileView,
  TileExplorationView,
  WorldPoint,
} from '../types.ts';
import { DEFAULT_BOARD_LAYOUT, type BoardLayout } from './hex-layout.ts';

export interface BoardTile {
  readonly view: HexTileView;
  readonly status: ExplorationStatus;
  /** The centre of the visible surface, where overlays go. */
  readonly surface: WorldPoint;
}

/** The space that the board occupies. */
export interface BoardBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly minY: number;
  readonly maxY: number;
  /** Of a circle on the ground, around the middle, that contains every tile. */
  readonly radius: number;
}

/** A board view prepared for drawing. Replaceable: scene components know nothing else. */
export interface BoardModel {
  readonly tiles: readonly BoardTile[];
  readonly tilesByKey: ReadonlyMap<string, BoardTile>;
  readonly bounds: BoardBounds;
  readonly layout: BoardLayout;
  readonly theme: BoardTheme;
}

export interface BoardModelOptions {
  /** Without it every tile is visible. With it, tiles that it does not mention are unknown. */
  readonly exploration?: readonly TileExplorationView[] | undefined;
  /**
   * The extent of the whole board, for a view whose unknown tiles say nothing about themselves.
   * Without it the extent is measured, and changes when a higher tile is discovered.
   */
  readonly bounds?: BoardBounds | undefined;
  readonly layout?: BoardLayout;
  readonly theme?: BoardTheme;
}

export function createBoardModel(
  board: HexBoardView,
  {
    exploration,
    bounds,
    layout = DEFAULT_BOARD_LAYOUT,
    theme = DIAGNOSTIC_BOARD_THEME,
  }: BoardModelOptions = {},
): BoardModel {
  const statuses =
    exploration && new Map(exploration.map((each) => [hexKey(each.coordinate), each.status]));

  const tilesByKey = new Map<string, BoardTile>();
  for (const view of board.tiles) {
    const key = hexKey(view.coordinate);
    // Two tiles in one place would flicker. The first one counts.
    if (tilesByKey.has(key)) continue;
    const status = statuses ? (statuses.get(key) ?? 'unknown') : 'visible';
    // The height of an unknown tile would give away its terrain.
    const y = status === 'unknown' ? 0 : surfaceHeight(view, layout, theme);
    const { x, z } = hexToWorld(view.coordinate, layout.tileRadius);
    tilesByKey.set(key, { view, status, surface: { x, y, z } });
  }
  const tiles = [...tilesByKey.values()];
  return {
    tiles,
    tilesByKey,
    bounds: bounds ?? measureBounds(tiles, layout, theme),
    layout,
    theme,
  };
}

export const findTile = (model: BoardModel, coordinate: HexCoordinate): BoardTile | undefined =>
  model.tilesByKey.get(hexKey(coordinate));

/** Leaves out coordinates that are not on the board. */
export function findTiles(
  model: BoardModel,
  coordinates: readonly HexCoordinate[],
): readonly BoardTile[] {
  return coordinates.flatMap((coordinate) => findTile(model, coordinate) ?? []);
}

function surfaceHeight(view: HexTileView, layout: BoardLayout, theme: BoardTheme): number {
  const { surfaceOffset = 0 } = theme.terrain[view.terrainId] ?? theme.fallbackTerrain;
  return elevationToWorldY(view.elevation + surfaceOffset, layout.elevationStep);
}

/** Independent of exploration, so that discovering a tile does not move the camera. */
function measureBounds(
  tiles: readonly BoardTile[],
  layout: BoardLayout,
  theme: BoardTheme,
): BoardBounds {
  if (tiles.length === 0) {
    return { minX: 0, maxX: 0, minZ: 0, maxZ: 0, minY: 0, maxY: 0, radius: layout.tileRadius };
  }
  let [minX, maxX, minZ, maxZ] = [Infinity, -Infinity, Infinity, -Infinity];
  // Unknown tiles are drawn at height 0.
  let [minY, maxY] = [0, 0];
  for (const { view, surface } of tiles) {
    const y = surfaceHeight(view, layout, theme);
    minX = Math.min(minX, surface.x);
    maxX = Math.max(maxX, surface.x);
    minZ = Math.min(minZ, surface.z);
    maxZ = Math.max(maxZ, surface.z);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const [x, z] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  let radius = 0;
  for (const { surface } of tiles) {
    radius = Math.max(radius, Math.hypot(surface.x - x, surface.z - z));
  }
  return { minX, maxX, minZ, maxZ, minY, maxY, radius: radius + layout.tileRadius };
}
