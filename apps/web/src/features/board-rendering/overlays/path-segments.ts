import { Matrix4, Quaternion, Vector3 } from 'three';

import type { WorldPoint } from '../types.ts';

const WIDTH = 0.16;
const HEIGHT = 0.05;
const UP = new Vector3(0, 1, 0);

/**
 * Placements of a unit box that draw a line through the points, in order. Each step runs flat
 * to the edge of its tile, up or down there, and flat again, so it never cuts through a slope.
 */
export function pathSegments(
  points: readonly WorldPoint[],
  tileRadius: number,
  lift: number,
): Matrix4[] {
  const [width, height] = [WIDTH * tileRadius, HEIGHT * tileRadius];
  const placements: Matrix4[] = [];
  for (const [index, to] of points.entries()) {
    const from = points[index - 1];
    if (!from) continue;
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    if (length === 0) continue;
    const direction = new Vector3((to.x - from.x) / length, 0, (to.z - from.z) / length);
    const rotation = new Quaternion().setFromAxisAngle(UP, Math.atan2(direction.x, direction.z));
    const box = (distance: number, y: number, size: Vector3) => {
      const center = new Vector3(from.x, y + lift, from.z).addScaledVector(direction, distance);
      placements.push(new Matrix4().compose(center, rotation, size));
    };

    // Half a width longer, so that corners have no notch.
    const half = new Vector3(width, height, length / 2 + width / 2);
    box(length / 4 - width / 4, from.y, half);
    box((length * 3) / 4 + width / 4, to.y, half);
    const climb = to.y - from.y;
    if (climb !== 0) {
      // On the side of the lower tile, in front of the higher one's wall.
      const offset = (climb > 0 ? -1 : 1) * (width / 2);
      box(
        length / 2 + offset,
        (from.y + to.y) / 2,
        new Vector3(width, Math.abs(climb) + height, width),
      );
    }
  }
  return placements;
}
