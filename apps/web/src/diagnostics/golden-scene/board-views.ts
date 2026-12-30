import {
  createHexBoard,
  findPath,
  findReachableTiles,
  hexKey,
  toHexBoardView,
  type ExplorationState,
  type HexBoard,
  type HexCoordinate,
} from '@mortal-odyssey/game-core';

import {
  createBoardModel,
  createExploredBoardModel,
  DIAGNOSTIC_BOARD_THEME,
  findTile,
  type BoardModel,
  type BoardTheme,
} from '../../features/board-rendering/index.ts';
import type { FigurePlacement } from './placement.ts';

/** Colors of indicators on painted ground. Provisional, like all of them. */
export const GOLDEN_THEME: BoardTheme = {
  ...DIAGNOSTIC_BOARD_THEME,
  overlayDepthBias: 9000,
  overlays: {
    ...DIAGNOSTIC_BOARD_THEME.overlays,
    hover: { color: '#fffaf0', opacity: 0.65 },
    selection: { color: '#ffd76a', opacity: 1 },
    reachable: { color: '#d8ecee', opacity: 0.32 },
    path: { color: '#f3e6c4', opacity: 0.95 },
    pathStart: { color: '#f3e6c4', opacity: 0.95 },
    destination: { color: '#ffd76a', opacity: 1 },
  },
};

/** What is drawn. With an exploration it holds nothing about unknown tiles but their place. */
export const viewBoard = (board: HexBoard, exploration: ExplorationState | null): BoardModel =>
  exploration
    ? createExploredBoardModel(board, exploration, { theme: GOLDEN_THEME })
    : createBoardModel(toHexBoardView(board), { theme: GOLDEN_THEME });

/** Creatures and people are only where someone sees them now. Remembered tiles show none. */
export const visibleFigures = (
  model: BoardModel,
  placements: readonly FigurePlacement[],
): readonly FigurePlacement[] =>
  placements.filter(({ coordinate }) => findTile(model, coordinate)?.status === 'visible');

/** Diagnostic, to show the overlays. The game decides movement elsewhere. */
const BUDGET = 3;

/** From the board as the model shows it, so that no route gives away an unknown tile. */
export function movementFrom(
  model: BoardModel,
  from: HexCoordinate,
  occupied: readonly HexCoordinate[],
  destination: HexCoordinate | null,
) {
  const taken = new Set(occupied.map(hexKey));
  const known = createHexBoard(
    model.tiles
      .filter(({ status }) => status !== 'unknown')
      .map(({ view }) => ({
        coordinate: view.coordinate,
        terrainId: view.terrainId,
        elevation: view.elevation,
        traversable: view.traversable && !taken.has(hexKey(view.coordinate)),
        movementCost: view.movementCost,
      })),
  );
  const reachable = findReachableTiles(known, from, BUDGET).map(({ coordinate }) => coordinate);
  const isReachable = destination && reachable.some((each) => hexKey(each) === hexKey(destination));
  const route = isReachable ? findPath(known, from, destination) : null;
  return { reachable, path: route?.found ? route.path : [] };
}
