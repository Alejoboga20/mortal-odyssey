import { HEX_NEIGHBORS, hexKey, hexToWorld } from '../adapters/hex-layout.ts';
import type { BoardModel } from '../adapters/board-model.ts';
import type { HexCoordinate, ScreenVector } from '../types.ts';

const DEGREES = Math.PI / 180;
/** Two neighbours whose angles to the direction differ less than this are equally good. */
const TIE_TOLERANCE = 20 * DEGREES;
/** Neighbours further away from the direction are never chosen. */
const MAX_DEVIATION = 45 * DEGREES;

const DIRECTIONS = HEX_NEIGHBORS.map((offset) => {
  const { x, z } = hexToWorld(offset, 1);
  const length = Math.hypot(x, z);
  return { offset, x: x / length, z: z / length };
});

/**
 * The neighbour that lies in a direction on the screen, for a camera with this azimuth. Returns
 * `from` itself at the edge of the board.
 *
 * Six neighbours cannot match four directions. Where a direction points between two of them,
 * such as "up" with the default camera, successive steps alternate, so the cursor moves
 * straight on and the opposite direction leads back. See docs/BOARD_RENDERING.md.
 */
export function stepCursor(
  from: HexCoordinate,
  direction: ScreenVector,
  azimuth: number,
  hasTile: (coordinate: HexCoordinate) => boolean,
): HexCoordinate {
  const length = Math.hypot(direction.x, direction.y);
  if (length === 0) return from;
  const [right, up] = [direction.x / length, direction.y / length];
  const x = right * Math.cos(azimuth) - up * Math.sin(azimuth);
  const z = -right * Math.sin(azimuth) - up * Math.cos(azimuth);

  const candidates = DIRECTIONS.map((each) => ({
    ...each,
    deviation: Math.acos(Math.min(1, Math.max(-1, each.x * x + each.z * z))),
  }))
    .filter(({ deviation }) => deviation <= MAX_DEVIATION)
    .sort((a, b) => a.deviation - b.deviation);

  const [first, second] = candidates;
  if (first && second && second.deviation - first.deviation < TIE_TOLERANCE) {
    // Lanes run along the line between both neighbours, half a tile apart. Even ones step
    // to one side and odd ones back.
    let [acrossX, acrossZ] = [-(first.z + second.z), first.x + second.x];
    const width = Math.hypot(acrossX, acrossZ) * (Math.sqrt(3) / 2);
    // The same side for a direction and its opposite.
    if (acrossX < -1e-6 || (Math.abs(acrossX) <= 1e-6 && acrossZ < 0)) {
      [acrossX, acrossZ] = [-acrossX, -acrossZ];
    }
    const position = hexToWorld(from, 1);
    const lane = Math.round((position.x * acrossX + position.z * acrossZ) / width);
    const side = lane % 2 === 0 ? 1 : -1;
    if ((first.x * acrossX + first.z * acrossZ) * side < 0) {
      [candidates[0], candidates[1]] = [second, first];
    }
  }

  for (const { offset } of candidates) {
    const next = { q: from.q + offset.q, r: from.r + offset.r };
    if (hasTile(next)) return next;
  }
  return from;
}

/** Where a cursor appears: the tile closest to a point on the ground. */
export function closestTile(
  model: BoardModel,
  point: { readonly x: number; readonly z: number },
): HexCoordinate | null {
  let closest: HexCoordinate | null = null;
  let shortest = Infinity;
  for (const { view, surface } of model.tiles) {
    const distance = Math.hypot(surface.x - point.x, surface.z - point.z);
    if (distance < shortest) [closest, shortest] = [view.coordinate, distance];
  }
  return closest;
}

export const hasTile =
  (model: BoardModel) =>
  (coordinate: HexCoordinate): boolean =>
    model.tilesByKey.has(hexKey(coordinate));
