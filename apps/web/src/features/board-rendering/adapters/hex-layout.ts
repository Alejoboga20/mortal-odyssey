import type { HexCoordinate } from '../types.ts';

const SQRT_3 = Math.sqrt(3);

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

/** Counter-clockwise seen from above, starting at the east. */
export const HEX_NEIGHBORS: readonly HexCoordinate[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export const hexKey = ({ q, r }: HexCoordinate): string => `${q},${r}`;

export const isSameHex = (a: HexCoordinate | null, b: HexCoordinate | null): boolean =>
  a === b || (a !== null && b !== null && a.q === b.q && a.r === b.r);

/** The centre of a tile on the ground plane. */
export function hexToWorld({ q, r }: HexCoordinate, tileRadius: number): { x: number; z: number } {
  return { x: tileRadius * SQRT_3 * (q + r / 2), z: tileRadius * 1.5 * r };
}
