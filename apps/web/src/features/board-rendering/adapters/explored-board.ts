import {
  hexKey,
  toExploredHexBoardView,
  toHexBoardView,
  type ExplorationState,
  type HexBoard,
  type HexTileView,
} from '@mortal-odyssey/game-core';

import { createBoardModel, type BoardModel, type BoardModelOptions } from './board-model.ts';

/** Stands in for a tile that an observer does not know. It says nothing except where it is. */
const CONCEALED: Omit<HexTileView, 'coordinate'> = {
  terrainId: 'unknown',
  elevation: 0,
  traversable: false,
  movementCost: 0,
};

/**
 * What an observer may see of a board. game-core leaves out unknown tiles, and the renderer covers them
 * with fog, so they come back here as coordinates without data. The outline and the extent of the board
 * are therefore not secret.
 */
export function createExploredBoardModel(
  board: HexBoard,
  exploration: ExplorationState,
  options: Omit<BoardModelOptions, 'exploration' | 'bounds'> = {},
): BoardModel {
  const whole = createBoardModel(toHexBoardView(board), options);
  const { tiles } = toExploredHexBoardView(board, exploration);
  const known = new Set(tiles.map(({ coordinate }) => hexKey(coordinate)));
  const concealed = whole.tiles
    .filter(({ view }) => !known.has(hexKey(view.coordinate)))
    .map(({ view }) => ({ ...CONCEALED, coordinate: view.coordinate }));
  return createBoardModel(
    { tiles: [...tiles, ...concealed] },
    {
      ...options,
      exploration: tiles.map(({ coordinate, explorationStatus }) => ({
        coordinate,
        status: explorationStatus,
      })),
      bounds: whole.bounds,
    },
  );
}
