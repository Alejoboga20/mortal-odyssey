import type { DeadZone } from './config.ts';
import type { Vector2 } from './types.ts';

export function applyDeadZone(value: number, { inner, outer }: DeadZone): number {
  return Math.min(Math.max((value - inner) / (outer - inner), 0), 1);
}

/**
 * Applies the dead zone to the distance from the center, not to each axis, so that
 * directions are preserved and diagonals do not snap to an axis.
 */
export function applyRadialDeadZone({ x, y }: Vector2, zone: DeadZone): Vector2 {
  const length = Math.hypot(x, y);
  const scaled = applyDeadZone(length, zone);
  return scaled === 0 ? { x: 0, y: 0 } : { x: (x / length) * scaled, y: (y / length) * scaled };
}
