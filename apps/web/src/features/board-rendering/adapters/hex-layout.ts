import { hexEquals, type HexCoordinate } from '@mortal-odyssey/game-core';

/** Sizes in world units. */
export interface BoardLayout {
  /** From the centre of a tile to a corner. */
  readonly tileRadius: number;
  /** Taken off every tile's radius, so that neighbours stay distinguishable. */
  readonly tileInset: number;
  /** How far the lowest tile reaches below its surface. */
  readonly tileThickness: number;
  /** Height of one unit of elevation. */
  readonly elevationStep: number;
}

export const DEFAULT_BOARD_LAYOUT: BoardLayout = {
  tileRadius: 1,
  tileInset: 0.03,
  tileThickness: 0.4,
  elevationStep: 0.35,
};

/** Like `hexEquals`, for tiles that may be missing, such as a selection. */
export const isSameHex = (a: HexCoordinate | null, b: HexCoordinate | null): boolean =>
  a === b || (a !== null && b !== null && hexEquals(a, b));
