import { roundHex, type HexCoordinate } from './coordinates.js';

/** A point on the ground plane. Axes as in glTF and Three.js: Y is up, so the ground is X/Z. */
export interface WorldPosition {
  readonly x: number;
  readonly z: number;
}

const SQRT_3 = Math.sqrt(3);

/**
 * The centre of a hexagon. Coordinate (0, 0) is at the origin.
 *
 * @param hexSize Distance from the centre to a corner, which is also the length of a side.
 */
export function hexToWorld({ q, r }: HexCoordinate, hexSize: number): WorldPosition {
  assertHexSize(hexSize);
  return { x: hexSize * SQRT_3 * (q + r / 2), z: hexSize * 1.5 * r };
}

/** The hexagon that contains a point. The inverse of `hexToWorld`. */
export function worldToHex({ x, z }: WorldPosition, hexSize: number): HexCoordinate {
  assertHexSize(hexSize);
  const r = z / (hexSize * 1.5);
  return roundHex({ q: x / (hexSize * SQRT_3) - r / 2, r });
}

/**
 * The height (world Y) of an elevation, for a renderer that maps elevation linearly.
 *
 * @param elevationStep World height of one unit of elevation.
 */
export function elevationToWorldY(elevation: number, elevationStep: number): number {
  return elevation * elevationStep;
}

function assertHexSize(hexSize: number): void {
  if (!Number.isFinite(hexSize) || hexSize <= 0) {
    throw new RangeError(`Invalid hex size ${String(hexSize)}: expected a positive number`);
  }
}
