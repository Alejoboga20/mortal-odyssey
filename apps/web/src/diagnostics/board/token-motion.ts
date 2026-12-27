import type { WorldPoint } from '../../features/board-rendering/index.ts';

/** Seconds per tile. */
const STEP_SECONDS = 0.16;
/** Height of the hop over the edge between two tiles. */
const HOP = 0.25;

export const motionSeconds = (points: readonly WorldPoint[]): number =>
  Math.max(0, points.length - 1) * STEP_SECONDS;

/** Where a token is on its way, `elapsed` seconds after it left. Undefined without points. */
export function pointOnWay(points: readonly WorldPoint[], elapsed: number): WorldPoint | undefined {
  const progress = elapsed / STEP_SECONDS;
  const index = Math.floor(progress);
  const [from, to] = [points[index], points[index + 1]];
  if (!from || !to) return points.at(-1);
  const fraction = progress - index;
  const mix = (a: number, b: number) => a + (b - a) * fraction;
  return {
    x: mix(from.x, to.x),
    y: mix(from.y, to.y) + Math.sin(fraction * Math.PI) * HOP,
    z: mix(from.z, to.z),
  };
}

/** Around the middle of a tile that several tokens share. Alone, a token is exactly in the middle. */
export function spreadOnTile(
  index: number,
  count: number,
): { readonly x: number; readonly z: number } {
  if (count <= 1) return { x: 0, z: 0 };
  const angle = (index / count) * 2 * Math.PI;
  return { x: Math.cos(angle) * 0.42, z: Math.sin(angle) * 0.42 };
}
